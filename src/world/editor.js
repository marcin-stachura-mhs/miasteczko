import { TERRAIN, NET } from '../config/constants.js';
import { BUILDINGS, BUILDING_BY_KEY } from '../config/buildings.js';
import { COSTS } from '../config/tools.js';
import { SAVED_LAYERS } from './city.js';

/**
 * Wszystkie zmiany mapy wykonywane przez gracza przechodzą przez Editor:
 *  1) plan*()  – "na sucho": które pola się zmienią, które są zablokowane i ile to kosztuje (podgląd na żywo),
 *  2) apply()  – wykonanie planu z zapisem do historii (cofnij).
 * Plan: { cells: [{ i, ok }], cost, ops: [fn], kind }
 */
export class Editor {
  constructor(city) {
    this.city = city;
    this.history = [];
    this.maxHistory = 30;
  }

  setCity(city) {
    this.city = city;
    this.history.length = 0;
  }

  // ---------- planowanie ----------

  /** cellList musi być uporządkowana wzdłuż trasy (mosty sprawdzamy na kolejnych polach). */
  planNet(cellList, type) {
    const c = this.city;
    const plan = newPlan('net');
    const bridgeOk = type === NET.WIRE ? null : bridgeValidity(c, cellList);
    for (let n = 0; n < cellList.length; n++) {
      const i = cellList[n];
      if (bridgeOk && !bridgeOk[n]) {
        plan.cells.push({ i, ok: false });
        plan.reason = 'bridge';
        continue;
      }
      if (c.net[i] & type) continue;
      // strefy same przewodzą prąd – linia nad nimi nie jest potrzebna i nie powinna ich kasować
      if (type === NET.WIRE && c.zone[i]) continue;
      let ok = c.anchor[i] < 0 && c.fire[i] === 0 && !(c.zone[i] && c.level[i] > 0);
      if (ok && type !== NET.WIRE && !crossingOk(c, cellList, n, type)) {
        ok = false;
        plan.reason = 'crossing';
      }
      let cost = 0;
      if (c.isWater(i)) {
        cost = type === NET.ROAD ? COSTS.roadBridge : type === NET.RAIL ? COSTS.railBridge : COSTS.wireWater;
      } else {
        cost = type === NET.ROAD ? COSTS.road : type === NET.RAIL ? COSTS.rail : COSTS.wire;
        if (c.tree[i] || c.rubble[i]) cost += COSTS.clear;
      }
      plan.cells.push({ i, ok });
      if (!ok) continue;
      plan.cost += cost;
      plan.ops.push(() => {
        c.tree[i] = 0;
        c.rubble[i] = 0;
        c.zone[i] = 0;
        c.level[i] = 0;
        c.net[i] |= type;
      });
    }
    return plan;
  }

  planZone(cellList, zone) {
    const c = this.city;
    const plan = newPlan('zone');
    for (const i of cellList) {
      if (c.zone[i] === zone) continue;
      const ok = c.isBuildable(i);
      plan.cells.push({ i, ok });
      if (!ok) continue;
      plan.cost += COSTS.zone + (c.tree[i] || c.rubble[i] ? COSTS.clear : 0);
      plan.ops.push(() => {
        c.tree[i] = 0;
        c.rubble[i] = 0;
        c.zone[i] = zone;
        c.level[i] = 0;
      });
    }
    return plan;
  }

  planTrees(cellList, rng) {
    const c = this.city;
    const plan = newPlan('tree');
    for (const i of cellList) {
      if (c.tree[i]) continue;
      const ok = c.isBuildable(i) && c.zone[i] === 0 && c.rubble[i] === 0;
      plan.cells.push({ i, ok });
      if (!ok) continue;
      plan.cost += COSTS.tree;
      const variant = 1 + rng.int(3);
      plan.ops.push(() => {
        c.tree[i] = variant;
      });
    }
    return plan;
  }

  planWater(cellList) {
    const c = this.city;
    const plan = newPlan('water');
    for (const i of cellList) {
      if (c.isWater(i)) continue;
      const ok = c.isBuildable(i) && c.zone[i] === 0;
      plan.cells.push({ i, ok });
      if (!ok) continue;
      plan.cost += COSTS.water;
      plan.ops.push(() => {
        c.tree[i] = 0;
        c.rubble[i] = 0;
        c.terrain[i] = TERRAIN.WATER;
      });
    }
    return plan;
  }

  planBulldoze(cellList) {
    const c = this.city;
    const plan = newPlan('bulldoze');
    const doneAnchors = {};
    for (const i of cellList) {
      const a = c.anchor[i];
      if (a >= 0) {
        if (doneAnchors[a]) continue;
        doneAnchors[a] = true;
        const def = BUILDINGS[c.bld[a]];
        const cells = footprint(c, a, def.size);
        for (const j of cells) plan.cells.push({ i: j, ok: true });
        plan.cost += COSTS.bulldozeBuilding * cells.length;
        plan.ops.push(() => {
          c.bld[a] = 0;
          for (const j of cells) {
            c.anchor[j] = -1;
            c.fire[j] = 0;
            c.rubble[j] = 0;
          }
        });
        continue;
      }
      const hasStuff = c.net[i] || c.zone[i] || c.tree[i] || c.rubble[i] || c.fire[i];
      if (hasStuff) {
        plan.cells.push({ i, ok: true });
        plan.cost += c.level[i] ? COSTS.bulldozeBuilding : COSTS.clear;
        plan.ops.push(() => {
          c.net[i] = 0;
          c.zone[i] = 0;
          c.level[i] = 0;
          c.tree[i] = 0;
          c.rubble[i] = 0;
          c.fire[i] = 0;
        });
      } else if (c.isWater(i)) {
        plan.cells.push({ i, ok: true });
        plan.cost += COSTS.fill;
        plan.ops.push(() => {
          c.terrain[i] = TERRAIN.LAND;
        });
      }
    }
    return plan;
  }

  planBuilding(x, y, key) {
    const c = this.city;
    const def = BUILDING_BY_KEY[key];
    const plan = newPlan('building');
    plan.building = def;
    let allOk = true;
    let nearWater = false;
    const cells = [];
    for (let dy = 0; dy < def.size; dy++) {
      for (let dx = 0; dx < def.size; dx++) {
        const cx = x + dx;
        const cy = y + dy;
        if (!c.inBounds(cx, cy)) {
          allOk = false;
          continue;
        }
        const i = c.idx(cx, cy);
        const ok = c.isBuildable(i);
        if (!ok) allOk = false;
        cells.push(i);
        plan.cells.push({ i, ok });
      }
    }
    if (def.needsWater) {
      for (let k = -1; k <= def.size; k++) {
        const edge = [
          [x + k, y - 1],
          [x + k, y + def.size],
          [x - 1, y + k],
          [x + def.size, y + k],
        ];
        for (const [ex, ey] of edge) {
          if (c.inBounds(ex, ey) && c.isWater(c.idx(ex, ey))) nearWater = true;
        }
      }
      if (!nearWater) {
        allOk = false;
        for (const cell of plan.cells) cell.ok = false;
        plan.reason = 'water';
      }
    }
    plan.ok = allOk;
    if (!allOk) return plan;
    plan.cost = def.cost;
    const anchor = c.idx(x, y);
    plan.ops.push(() => {
      for (const i of cells) {
        c.tree[i] = 0;
        c.rubble[i] = 0;
        c.zone[i] = 0;
        c.level[i] = 0;
        c.anchor[i] = anchor;
      }
      c.bld[anchor] = def.id;
    });
    return plan;
  }

  // ---------- wykonanie i cofanie ----------

  /** Wykonuje plan; zwraca false, jeśli nie ma czego robić. */
  apply(plan, game) {
    if (!plan.ops.length || plan.ok === false) return false;
    const c = this.city;
    const touched = collectTouched(plan);
    const snapshot = SAVED_LAYERS.map((name) => touched.map((i) => c[name][i]));
    for (const op of plan.ops) op();
    if (game) game.spend(plan.cost);
    this.history.push({ touched, snapshot, cost: plan.cost });
    if (this.history.length > this.maxHistory) this.history.shift();
    c.touch(true);
    return true;
  }

  canUndo() {
    return this.history.length > 0;
  }

  undo(game) {
    const entry = this.history.pop();
    if (!entry) return false;
    const c = this.city;
    SAVED_LAYERS.forEach((name, k) => {
      const values = entry.snapshot[k];
      entry.touched.forEach((i, n) => (c[name][i] = values[n]));
    });
    c.rebuildAnchors();
    if (game) game.spend(-entry.cost);
    c.touch(true);
    return true;
  }
}

const MAX_BRIDGE = 12;

/**
 * Droga i tory mogą dzielić pole tylko jako prosty przejazd w poprzek (nie wzdłuż, nie na zakręcie, nie na moście).
 * Inaczej auta jeździłyby po torach.
 */
function crossingOk(c, cells, n, type) {
  const i = cells[n];
  const other = type === NET.ROAD ? NET.RAIL : NET.ROAD;
  if (!(c.net[i] & other)) return true;
  if (c.isWater(i)) return false;
  // oś nowej trasy w tym polu: wg sąsiednich pól trasy (0 = wschód-zachód, 1 = północ-południe)
  const axisTo = (j) => (Math.abs(j - i) === 1 ? 0 : 1);
  const axes = [];
  if (n > 0) axes.push(axisTo(cells[n - 1]));
  if (n < cells.length - 1) axes.push(axisTo(cells[n + 1]));
  if (!axes.length || (axes.length === 2 && axes[0] !== axes[1])) return false;
  const x = i % c.w;
  const y = (i - x) / c.w;
  const m = c.netMask(x, y, other); // bity N=1, E=2, S=4, W=8
  const otherAxis = m & 5 ? (m & 10 ? -1 : 1) : m & 10 ? 0 : axes[0] ^ 1;
  return otherAxis === (axes[0] ^ 1);
}

/**
 * Most (droga/tory na wodzie) jest dozwolony tylko jako prosty odcinek z lądu na ląd.
 * Zwraca tablicę 0/1 – czy dane pole trasy może zostać zbudowane.
 */
function bridgeValidity(c, cells) {
  const n = cells.length;
  const ok = new Uint8Array(n).fill(1);
  let k = 0;
  while (k < n) {
    if (!c.isWater(cells[k])) {
      k++;
      continue;
    }
    let e = k;
    while (e + 1 < n && c.isWater(cells[e + 1])) e++;
    let valid = k > 0 && e < n - 1 && e - k + 1 <= MAX_BRIDGE;
    if (valid) {
      const run = cells.slice(k - 1, e + 2);
      const xs = run.map((i) => i % c.w);
      const ys = run.map((i) => Math.floor(i / c.w));
      valid = xs.every((x) => x === xs[0]) || ys.every((y) => y === ys[0]);
    }
    if (!valid) for (let j = k; j <= e; j++) ok[j] = 0;
    k = e + 1;
  }
  return ok;
}

function newPlan(kind) {
  return { kind, cells: [], cost: 0, ops: [], ok: true };
}

function footprint(c, anchor, size) {
  const ax = anchor % c.w;
  const ay = (anchor - ax) / c.w;
  const cells = [];
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      if (c.inBounds(ax + dx, ay + dy)) cells.push(c.idx(ax + dx, ay + dy));
    }
  }
  return cells;
}

function collectTouched(plan) {
  const seen = {};
  const list = [];
  for (const cell of plan.cells) {
    if (!seen[cell.i]) {
      seen[cell.i] = true;
      list.push(cell.i);
    }
  }
  return list;
}
