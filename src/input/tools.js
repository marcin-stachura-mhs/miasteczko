import { TOOLS } from '../config/tools.js';
import { BUILDING_BY_KEY } from '../config/buildings.js';
import { lPath, rect } from '../world/paths.js';

/**
 * Zamienia gesty na operacje edytora.
 *  1) przeciąganie/stuknięcie -> podgląd (zielone/czerwone pola, duch budynku, koszt),
 *  2) puszczenie palca -> plan "czeka" na decyzję: przyciski ✓ / ✗ przy podglądzie,
 *  3) ✓ wykonuje plan (przeliczony od nowa, bo miasto mogło się zmienić), ✗ anuluje.
 * Nowe dotknięcie zamiast ✓/✗ zaczyna nowy podgląd (np. przesuwa ducha budynku).
 * Zdarzenia: 'toolPreview', 'pending' {ok, afford, cost, reason} | null, 'built', 'buildFailed', 'inspect'
 */
export class ToolController {
  constructor(game, camera, renderer) {
    this.game = game;
    this.camera = camera;
    this.renderer = renderer;
    this.tool = TOOLS.pan;
    this.drag = null;
    this.pending = null;
  }

  setTool(id) {
    this.tool = TOOLS[id];
    this.cancel();
    this.game.events.emit('toolChanged', id);
  }

  isPanTool() {
    return this.tool.mode === 'pan';
  }

  cell(px, py) {
    return this.camera.pickCell(px, py, true);
  }

  start(px, py) {
    this.clearPending(false);
    const a = this.cell(px, py);
    this.drag = { a, b: a, xFirst: null };
    this.update(px, py);
  }

  move(px, py) {
    if (!this.drag) return;
    const b = this.cell(px, py);
    const d = this.drag;
    // kierunek L-trasy ustalany przy pierwszym ruchu poza pole startowe
    if (d.xFirst === null && (b[0] !== d.a[0] || b[1] !== d.a[1])) {
      d.xFirst = Math.abs(b[0] - d.a[0]) >= Math.abs(b[1] - d.a[1]);
    }
    if (b[0] === d.a[0] && b[1] === d.a[1]) d.xFirst = null;
    // budynek: duch podąża za palcem (punkt startu = aktualna pozycja)
    if (this.tool.mode === 'place') d.a = b;
    d.b = b;
    this.update(px, py);
  }

  end(px, py) {
    if (!this.drag) return;
    this.move(px, py);
    const d = this.drag;
    this.drag = null;
    this.game.events.emit('toolPreview', null);
    if (!d.plan.cells.length && !d.plan.ghost) {
      this.clearPreview();
      return;
    }
    this.pending = { a: d.a, b: d.b, xFirst: d.xFirst, plan: d.plan, anchor: this.anchorOf(d.plan, d.b) };
    this.emitPending();
  }

  cancel() {
    this.drag = null;
    this.clearPending(true);
  }

  tap(px, py) {
    if (this.tool.mode === 'pan') {
      const cell = this.camera.pickCell(px, py, false);
      if (cell) this.game.events.emit('inspect', { x: cell[0], y: cell[1], px, py });
      return;
    }
    this.start(px, py);
    this.end(px, py);
  }

  hover(px, py) {
    if (this.drag || this.pending) return;
    const cell = this.camera.pickCell(px, py, false);
    this.renderer.cursor = cell;
    if (cell && this.tool.mode === 'place') {
      const plan = this.planFor(cell, cell);
      this.renderer.preview = { cells: [], ghost: plan.ghost };
    } else {
      this.renderer.preview = null;
    }
  }

  // ---------- potwierdzanie ----------

  confirm() {
    const p = this.pending;
    if (!p) return;
    const plan = this.planFor(p.a, p.b, p.xFirst);
    this.clearPending(true);
    this.commit(plan);
  }

  clearPending(clearPreview) {
    if (!this.pending) {
      if (clearPreview) this.clearPreview();
      return;
    }
    this.pending = null;
    this.game.events.emit('pending', null);
    if (clearPreview) this.clearPreview();
  }

  emitPending() {
    const plan = this.pending.plan;
    const afford = this.game.canAfford(plan.cost);
    const anyOk = plan.ok !== false && plan.ops.length > 0;
    this.game.events.emit('pending', { ok: anyOk && afford, afford, cost: plan.cost, reason: plan.reason });
  }

  // punkt świata, przy którym pokazujemy przyciski ✓/✗
  anchorOf(plan, b) {
    if (plan.ghost) return [plan.ghost.x + plan.ghost.size / 2, plan.ghost.y + plan.ghost.size / 2];
    return [b[0] + 0.5, b[1] + 0.5];
  }

  // ---------- planowanie ----------

  update(px, py) {
    const d = this.drag;
    const plan = this.planFor(d.a, d.b, d.xFirst);
    d.plan = plan;
    const ok = plan.ok !== false && this.game.canAfford(plan.cost);
    this.renderer.preview = { cells: plan.cells, ghost: plan.ghost, ok };
    this.game.events.emit('toolPreview', {
      cost: plan.cost,
      ok,
      afford: this.game.canAfford(plan.cost),
      reason: plan.reason,
      px,
      py,
    });
  }

  planFor(a, b, xFirst) {
    const t = this.tool;
    const g = this.game;
    const ed = g.editor;
    const c = g.city;
    const toIdx = (cells) => cells.map(([x, y]) => c.idx(x, y));
    switch (t.mode) {
      case 'line':
        return ed.planNet(toIdx(lPath(a[0], a[1], b[0], b[1], xFirst !== false)), t.net);
      case 'rect': {
        const cells = toIdx(rect(a[0], a[1], b[0], b[1]));
        if (t.zone) return ed.planZone(cells, t.zone);
        if (t.id === 'tree') return ed.planTrees(cells, g.rng);
        if (t.id === 'water') return ed.planWater(cells);
        return ed.planBulldoze(cells);
      }
      case 'place': {
        const def = BUILDING_BY_KEY[t.building];
        // palec wskazuje środek budynku
        const off = Math.floor((def.size - 1) / 2);
        const x = Math.max(0, Math.min(c.w - def.size, b[0] - off));
        const y = Math.max(0, Math.min(c.h - def.size, b[1] - off));
        const plan = ed.planBuilding(x, y, t.building);
        plan.ghost = { name: def.key, x, y, size: def.size, ok: plan.ok && g.canAfford(plan.cost) };
        return plan;
      }
      default:
        return { cells: [], cost: 0, ops: [] };
    }
  }

  clearPreview() {
    this.renderer.preview = null;
    this.game.events.emit('toolPreview', null);
  }

  commit(plan) {
    const g = this.game;
    if (!plan || !plan.ops.length || plan.ok === false) {
      if (plan && plan.cells.length) g.events.emit('buildFailed', { reason: plan.reason || 'blocked' });
      return;
    }
    if (!g.canAfford(plan.cost)) {
      g.events.emit('buildFailed', { reason: 'money' });
      return;
    }
    g.editor.apply(plan, g);
    g.sim.refresh();
    g.events.emit('built', { kind: plan.kind, tool: this.tool.id, cells: plan.cells });
  }
}
