import { NET } from '../config/constants.js';
import { railPath } from '../sim/rail.js';
import { drawVehicle, onScreen, cellRot } from './vehicles.js';

const SPEED = 2.2; // pola na sekundę
const SPACING = 0.92; // odstęp wagonów (pola)
const STOP_TIME = 2.5; // s postoju na dworcu
const CARS = 4; // lokomotywa, 2 wagony, lokomotywa (pociąg wahadłowy – zawraca bez manewrów)

/**
 * Pociągi jeżdżą tam i z powrotem między najdalszymi dworcami każdego kawałka torów
 * i zatrzymują się na dworcach po drodze. Wpływ kolei na miasto liczy symulacja (sim/rail.js),
 * pociągi są jego widocznym znakiem.
 */
export class Trains {
  constructor(game, camera) {
    this.game = game;
    this.camera = camera;
    this.trains = [];
    this.signature = '';
    this.onSound = null;
    this.crossingCooldown = 0;
    this.spacing = SPACING; // styl grafik może mieć krótsze wagony
    this.maxCars = CARS;
  }

  rebuild() {
    const g = this.game;
    const c = g.city;
    const rail = g.rail;
    this.trains = [];
    if (!rail) return;
    const byComp = {};
    for (const st of rail.stations) if (st.active) (byComp[st.comp] = byComp[st.comp] || []).push(st);
    for (const k in byComp) {
      const list = byComp[k];
      // najdłuższa trasa między dworcami (dworców jest mało – sprawdzamy wszystkie pary)
      const routes = [];
      for (let a = 0; a < list.length; a++) {
        for (let b = a + 1; b < list.length; b++) {
          const p = railPath(c, list[a].rails, list[b].rails);
          if (p && p.length >= 2) routes.push(p);
        }
      }
      routes.sort((p, q) => q.length - p.length);
      const count = list.length >= 4 ? 2 : 1;
      for (let r = 0; r < Math.min(count, routes.length); r++) this.trains.push(this.makeTrain(routes[r], list, r));
    }
  }

  makeTrain(path, stations, n) {
    const c = this.game.city;
    const stopAt = {};
    for (const st of stations) for (const r of st.rails) stopAt[r] = true;
    const stops = [];
    for (let k = 0; k < path.length; k++) if (stopAt[path[k]] && (!stops.length || stops[stops.length - 1] < k - 1)) stops.push(k);
    const cars = Math.max(2, Math.min(this.maxCars, Math.floor((path.length - 1) / this.spacing) + 1));
    const len = (cars - 1) * this.spacing;
    const t = { path, stops, cars, dir: 1, s: Math.min(len, path.length - 1), wait: 1 + n * 3, lastCell: -1 };
    if (n % 2) {
      t.dir = -1;
      t.s = Math.max(0, path.length - 1 - len);
    }
    t.lastCell = path[Math.round(t.s)];
    return t;
  }

  update(dt) {
    const g = this.game;
    const c = g.city;
    if (!c) return;
    const rail = g.rail;
    const sig = rail ? rail.stations.map((s) => s.anchor + ':' + s.comp + (s.active ? 'a' : '')).join(',') + '/' + c.netVersion : '';
    if (sig !== this.signature || this.city !== c) {
      this.signature = sig;
      this.city = c;
      this.rebuild();
    }
    if (g.speed === 0) return;
    const k = g.speed === 2 ? 1.8 : 1;
    this.crossingCooldown -= dt;
    for (const t of this.trains) this.step(t, dt * k);
  }

  step(t, dt) {
    const last = t.path.length - 1;
    if (t.wait > 0) {
      t.wait -= dt;
      if (t.wait <= 0) this.sound('train', t.path[Math.round(t.s)]);
      return;
    }
    const prev = t.s;
    t.s += t.dir * SPEED * dt;
    // przystanek po drodze (czoło pociągu mija dworzec)
    for (const k of t.stops) {
      if (k > 0 && k < last && (prev - k) * (t.s - k) < 0) {
        t.s = k;
        t.wait = STOP_TIME;
        return;
      }
    }
    const cell = t.path[Math.round(t.s)];
    if (cell !== t.lastCell) {
      t.lastCell = cell;
      if (this.game.city.net[cell] & NET.ROAD && this.crossingCooldown <= 0 && this.sound('crossing', cell)) this.crossingCooldown = 4;
    }
    if (t.s >= last || t.s <= 0) {
      t.s = Math.max(0, Math.min(last, t.s));
      // koniec trasy: czołem staje się lokomotywa z drugiego końca
      const len = (t.cars - 1) * this.spacing;
      t.s = Math.max(0, Math.min(last, t.s - t.dir * len));
      t.dir = -t.dir;
      t.wait = STOP_TIME;
    }
  }

  sound(name, cell) {
    if (!this.onSound) return false;
    const r = cellRot(this.camera, this.game.city, cell);
    if (!onScreen(this.camera, r[0], r[1])) return false;
    this.onSound(name);
    return true;
  }

  // punkt trasy (obrócony widok) i kierunek jazdy w miejscu s
  at(t, s) {
    const c = this.game.city;
    const cam = this.camera;
    const last = t.path.length - 1;
    const p = Math.max(0, Math.min(last, s));
    const k = Math.min(last - 1, Math.floor(p));
    const a = cellRot(cam, c, t.path[k]);
    const b = cellRot(cam, c, t.path[k + 1]);
    const f = p - k;
    return { rx: a[0] + (b[0] - a[0]) * f, ry: a[1] + (b[1] - a[1]) * f, drx: b[0] - a[0], dry: b[1] - a[1] };
  }

  draw(buf, S) {
    const items = [];
    for (const t of this.trains) {
      for (let k = 0; k < t.cars; k++) {
        const p = this.at(t, t.s - t.dir * k * this.spacing);
        const kind = k === 0 || k === t.cars - 1 ? 'loco' : 'wagon';
        // lokomotywa na końcu patrzy do tyłu; kierunek trasy odwracamy wg kierunku jazdy
        const face = (k === t.cars - 1 ? -1 : 1) * t.dir;
        items.push({ kind, rx: p.rx, ry: p.ry, drx: p.drx * face, dry: p.dry * face });
      }
    }
    items.sort((a, b) => a.rx + a.ry - (b.rx + b.ry));
    for (const it of items) drawVehicle(buf, S, it.kind, it.drx, it.dry, it.rx, it.ry, 0);
  }
}
