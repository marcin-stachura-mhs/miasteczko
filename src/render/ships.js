import { TERRAIN, DIRS, TILE_W, TILE_H } from '../config/constants.js';
import { packColor } from './gl.js';
import { BUILDING_BY_KEY } from '../config/buildings.js';
import { drawVehicle, onScreen } from './vehicles.js';

const SPEED = 0.75; // pola na sekundę
const WAKE = 7; // smugi śladu na wodzie
const HW = TILE_W / 2;
const HH = TILE_H / 2;

/**
 * Statki płyną rzeką od brzegu mapy do brzegu, środkiem nurtu. Z portem pływają dwa.
 * Trasa: najtańsza droga po wodzie (pola przy brzegu są "drogie"), wygładzona, żeby łódka nie skakała.
 */
export class Ships {
  constructor(game, camera) {
    this.game = game;
    this.camera = camera;
    this.ships = [];
    this.route = null;
    this.signature = '';
    this.onSound = null;
  }

  rebuild() {
    const c = this.game.city;
    this.route = findRiver(c);
    this.ships = [];
    if (!this.route) return;
    let port = false;
    const portId = BUILDING_BY_KEY.port.id;
    for (let i = 0; i < c.w * c.h; i++) if (c.bld[i] === portId) port = true;
    const count = port ? 2 : 1;
    for (let k = 0; k < count; k++) {
      this.ships.push({ s: k ? this.route.length * 0.55 : this.route.length * 0.15, dir: k ? -1 : 1, wait: 0, hornAt: -1 });
    }
  }

  update(dt) {
    const g = this.game;
    const c = g.city;
    if (!c) return;
    let sig = this.signature;
    if (c.version !== this.seenVersion || this.city !== c) {
      this.seenVersion = c.version;
      sig = c.netVersion + '/' + c.w + '/' + countBuildings(c);
    }
    if (sig !== this.signature || this.city !== c) {
      this.signature = sig;
      this.city = c;
      this.rebuild();
    }
    if (g.speed === 0 || !this.route) return;
    const k = g.speed === 2 ? 1.8 : 1;
    const len = this.route.length - 1;
    for (const sh of this.ships) {
      if (sh.wait > 0) {
        sh.wait -= dt * k;
        if (sh.wait <= 0) this.horn(sh);
        continue;
      }
      sh.s += sh.dir * SPEED * dt * k;
      // w połowie drogi łódka czasem trąbi (gdy ją widać)
      if (sh.hornAt < 0 && Math.abs(sh.s - len / 2) < 0.5) {
        sh.hornAt = 1;
        this.horn(sh);
      }
      if (sh.s >= len || sh.s <= 0) {
        // za brzegiem mapy: chwila przerwy i powrót w drugą stronę
        sh.s = Math.max(0, Math.min(len, sh.s));
        sh.dir = -sh.dir;
        sh.wait = 4 + Math.random() * 8;
        sh.hornAt = -1;
      }
    }
  }

  horn(sh) {
    if (!this.onSound) return;
    const p = this.at(sh.s);
    if (onScreen(this.camera, p[0], p[1])) this.onSound('ship');
  }

  // punkt trasy w obróconym widoku
  at(s) {
    const r = this.route;
    const last = r.length - 1;
    const p = Math.max(0, Math.min(last, s));
    const k = Math.min(last - 1, Math.floor(p));
    const f = p - k;
    const x = r[k][0] + (r[k + 1][0] - r[k][0]) * f;
    const y = r[k][1] + (r[k + 1][1] - r[k][1]) * f;
    return this.camera.toRotF(x, y);
  }

  draw(buf, S, time) {
    if (!this.route) return;
    for (const sh of this.ships) {
      if (sh.wait > 0) continue; // za mapą
      // ślad na wodzie: rozszerzające się i blednące smugi za rufą
      for (let k = WAKE; k >= 1; k--) {
        const w = this.at(sh.s - sh.dir * (0.42 + k * 0.2));
        const f = k / WAKE;
        const size = 9 + f * 17;
        const sx = (w[0] - w[1]) * HW;
        const sy = (w[0] + w[1]) * HH;
        buf.sprite(S.puff, sx - size / 2, sy - size / 4, size, size / 2, packColor(1, 1, 1, 0.42 * (1 - f)));
      }
      const p = this.at(sh.s);
      const q = this.at(sh.s + sh.dir * 0.9);
      drawVehicle(buf, S, 'ship', q[0] - p[0], q[1] - p[1], p[0], p[1], Math.sin((time || 0) * 2.2) * 0.7);
    }
  }
}

function countBuildings(c) {
  let n = 0;
  for (let i = 0; i < c.w * c.h; i++) if (c.bld[i]) n += c.bld[i];
  return n;
}

/**
 * Najdłuższa trasa po wodzie między dwoma polami na brzegu mapy (lista punktów świata, wygładzona)
 * albo null, gdy rzeki nie ma.
 */
export function findRiver(c) {
  const n = c.w * c.h;
  const water = (i) => c.terrain[i] === TERRAIN.WATER;
  const edge = [];
  for (let x = 0; x < c.w; x++) edge.push(c.idx(x, 0), c.idx(x, c.h - 1));
  for (let y = 1; y < c.h - 1; y++) edge.push(c.idx(0, y), c.idx(c.w - 1, y));
  const edgeWater = edge.filter(water);
  if (edgeWater.length < 2) return null;
  // koszt pola: przy brzegu drożej -> łódka płynie środkiem rzeki
  const cost = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!water(i)) continue;
    const x = i % c.w;
    const y = (i - x) / c.w;
    let shore = 0;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d].dx;
      const ny = y + DIRS[d].dy;
      if (c.inBounds(nx, ny) && !water(c.idx(nx, ny))) shore++;
    }
    cost[i] = 1 + shore * 3;
  }
  const far = (from) => {
    const r = cheapest(c, cost, from);
    let best = -1;
    for (const e of edgeWater) if (r.dist[e] < 1e9 && (best < 0 || r.dist[e] > r.dist[best])) best = e;
    return { best, prev: r.prev, dist: r.dist };
  };
  // dwa przebiegi (przybliżona "średnica" rzeki)
  const a = far(edgeWater[0]).best;
  if (a < 0) return null;
  const res = far(a);
  if (res.best < 0 || res.best === a) return null;
  const cells = [];
  for (let k = res.best; k !== -1; k = res.prev[k]) cells.push(k);
  if (cells.length < 8) return null;
  const pts = cells.map((i) => [(i % c.w) + 0.5, Math.floor(i / c.w) + 0.5]);
  // wygładzenie (średnia ruchoma), końce wypchnięte za brzeg mapy, żeby łódka wpływała zza kadru
  const sm = pts.map((p, k) => {
    let sx = 0;
    let sy = 0;
    let m = 0;
    for (let j = Math.max(0, k - 2); j <= Math.min(pts.length - 1, k + 2); j++) {
      sx += pts[j][0];
      sy += pts[j][1];
      m++;
    }
    return [sx / m, sy / m];
  });
  const out = (p, q) => [p[0] + (p[0] - q[0]) * 2, p[1] + (p[1] - q[1]) * 2];
  return [out(sm[0], sm[1])].concat(sm, [out(sm[sm.length - 1], sm[sm.length - 2])]);
}

// Dijkstra z kolejką kubełkową (koszty 1..13)
function cheapest(c, cost, from) {
  const n = c.w * c.h;
  const dist = new Float64Array(n).fill(1e9);
  const prev = new Int32Array(n).fill(-1);
  const buckets = [[from]];
  dist[from] = 0;
  for (let d = 0; d < buckets.length; d++) {
    const b = buckets[d];
    if (!b) continue;
    for (let q = 0; q < b.length; q++) {
      const i = b[q];
      if (dist[i] !== d) continue;
      const x = i % c.w;
      const y = (i - x) / c.w;
      for (let k = 0; k < 4; k++) {
        const nx = x + DIRS[k].dx;
        const ny = y + DIRS[k].dy;
        if (!c.inBounds(nx, ny)) continue;
        const j = c.idx(nx, ny);
        if (!cost[j]) continue;
        const nd = d + cost[j];
        if (nd < dist[j]) {
          dist[j] = nd;
          prev[j] = i;
          (buckets[nd] = buckets[nd] || []).push(j);
        }
      }
    }
  }
  return { dist, prev };
}
