import { now } from '../core/util.js';

const DRAG_THRESHOLD = 8; // px zanim uznamy ruch za przeciąganie
const TOOL_DELAY = 90; // ms czekania na drugi palec, zanim zacznie się akcja narzędzia

/**
 * Obsługa dotyku i myszy (iOS 10 nie ma Pointer Events, więc osobno touch* i mouse*).
 *  - 1 palec: narzędzie (albo przesuwanie mapy, gdy aktywna "rączka")
 *  - 2 palce: przesuwanie + szczypanie (zoom); przerywa rozpoczętą akcję narzędzia
 *  - mysz: lewy = narzędzie, prawy/środkowy = przesuwanie, kółko = zoom
 * handlers: { isPanTool(), toolStart(px,py), toolMove(px,py), toolEnd(px,py), toolCancel(), tap(px,py),
 *             pan(dx,dy), zoom(factor,px,py), hover(px,py) }
 */
export class Gestures {
  constructor(el, handlers) {
    this.el = el;
    this.h = handlers;
    this.mode = 'idle'; // idle | pending | tool | pan | pinch
    this.touches = {};
    this.velocity = [0, 0];
    this.lastMoveT = 0;
    this.bind();
  }

  local(e) {
    const r = this.el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  bind() {
    const el = this.el;
    const opt = { passive: false };
    el.addEventListener('touchstart', (e) => this.onTouchStart(e), opt);
    el.addEventListener('touchmove', (e) => this.onTouchMove(e), opt);
    el.addEventListener('touchend', (e) => this.onTouchEnd(e), opt);
    el.addEventListener('touchcancel', (e) => this.onTouchEnd(e), opt);
    el.addEventListener('mousedown', (e) => this.onMouseDown(e));
    window.addEventListener('mousemove', (e) => this.onMouseMove(e));
    window.addEventListener('mouseup', (e) => this.onMouseUp(e));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => this.onWheel(e), opt);
    // blokada systemowego zoomu Safari
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  // ---------- dotyk ----------

  onTouchStart(e) {
    e.preventDefault();
    this.ignoreMouseUntil = now() + 800;
    for (const t of e.changedTouches) this.touches[t.identifier] = this.local(t);
    const ids = Object.keys(this.touches);
    if (ids.length === 1) {
      const p = this.touches[ids[0]];
      this.start = p;
      this.last = p;
      this.startT = now();
      this.velocity = [0, 0];
      this.mode = this.h.isPanTool() ? 'pan' : 'pending';
    } else if (ids.length >= 2) {
      if (this.mode === 'tool') this.h.toolCancel();
      this.mode = 'pinch';
      this.pinchRef = this.pinchState();
    }
  }

  onTouchMove(e) {
    e.preventDefault();
    for (const t of e.changedTouches) if (this.touches[t.identifier]) this.touches[t.identifier] = this.local(t);
    const ids = Object.keys(this.touches);
    if (this.mode === 'pinch' && ids.length >= 2) {
      const s = this.pinchState();
      const ref = this.pinchRef;
      this.h.pan(s.mx - ref.mx, s.my - ref.my);
      if (ref.dist > 0) this.h.zoom(s.dist / ref.dist, s.mx, s.my);
      this.pinchRef = s;
      return;
    }
    if (ids.length !== 1) return;
    const p = this.touches[ids[0]];
    this.singleMove(p);
  }

  onTouchEnd(e) {
    e.preventDefault();
    const ended = [];
    for (const t of e.changedTouches) {
      if (this.touches[t.identifier]) ended.push(this.local(t));
      delete this.touches[t.identifier];
    }
    const left = Object.keys(this.touches).length;
    if (this.mode === 'pinch') {
      if (left === 0) this.mode = 'idle';
      else if (left === 1) {
        // po szczypaniu jeden palec nie rozpoczyna już akcji narzędzia
        this.mode = 'pinch-rest';
      } else this.pinchRef = this.pinchState();
      return;
    }
    if (this.mode === 'pinch-rest') {
      if (left === 0) this.mode = 'idle';
      return;
    }
    if (left === 0) this.singleEnd(ended[0] || this.last);
  }

  pinchState() {
    const ids = Object.keys(this.touches);
    const a = this.touches[ids[0]];
    const b = this.touches[ids[1]];
    return { mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, dist: Math.hypot(a[0] - b[0], a[1] - b[1]) };
  }

  // ---------- wspólne dla 1 palca / myszy ----------

  singleMove(p) {
    const dx = p[0] - this.last[0];
    const dy = p[1] - this.last[1];
    if (this.mode === 'pan') {
      this.h.pan(dx, dy);
      const t = now();
      const dtm = Math.max(1, t - this.lastMoveT);
      this.velocity = [(dx / dtm) * 16, (dy / dtm) * 16];
      this.lastMoveT = t;
    } else if (this.mode === 'pending') {
      const moved = Math.hypot(p[0] - this.start[0], p[1] - this.start[1]);
      if (moved > DRAG_THRESHOLD || now() - this.startT > TOOL_DELAY) {
        this.mode = 'tool';
        this.h.toolStart(this.start[0], this.start[1]);
        this.h.toolMove(p[0], p[1]);
      }
    } else if (this.mode === 'tool') {
      this.h.toolMove(p[0], p[1]);
    }
    this.last = p;
  }

  singleEnd(p) {
    if (this.mode === 'pending') {
      this.h.tap(p[0], p[1]);
    } else if (this.mode === 'tool') {
      this.h.toolEnd(p[0], p[1]);
    } else if (this.mode === 'pan') {
      const moved = Math.hypot(p[0] - this.start[0], p[1] - this.start[1]);
      if (moved < DRAG_THRESHOLD) this.h.tap(p[0], p[1]);
      else this.startInertia();
    }
    this.mode = 'idle';
  }

  startInertia() {
    let [vx, vy] = this.velocity;
    if (now() - this.lastMoveT > 80) return;
    const tick = () => {
      if (this.mode !== 'idle' || Math.hypot(vx, vy) < 0.3) return;
      this.h.pan(vx, vy);
      vx *= 0.92;
      vy *= 0.92;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // ---------- mysz ----------

  onMouseDown(e) {
    if (this.ignoreMouseUntil && now() < this.ignoreMouseUntil) return;
    const p = this.local(e);
    this.start = p;
    this.last = p;
    this.startT = now();
    this.mouseDown = true;
    if (e.button !== 0 || this.h.isPanTool()) this.mode = 'pan';
    else this.mode = 'pending';
  }

  onMouseMove(e) {
    if (this.ignoreMouseUntil && now() < this.ignoreMouseUntil) return;
    const p = this.local(e);
    if (!this.mouseDown) {
      if (e.target === this.el) this.h.hover(p[0], p[1]);
      return;
    }
    if (this.mode === 'pending' && Math.hypot(p[0] - this.start[0], p[1] - this.start[1]) <= DRAG_THRESHOLD) return;
    this.singleMove(p);
  }

  onMouseUp(e) {
    if (!this.mouseDown) return;
    this.mouseDown = false;
    this.singleEnd(this.local(e));
  }

  onWheel(e) {
    e.preventDefault();
    const p = this.local(e);
    this.h.zoom(Math.pow(1.0015, -e.deltaY), p[0], p[1]);
  }
}
