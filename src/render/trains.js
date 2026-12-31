import { NET } from '../config/constants.js';
import { railPath } from '../sim/rail.js';
import { onScreen } from './vehicles.js';
import { stepDir, cellLength, cellPath, isDiagonalRail } from './roadShape.js';

const SPEED = 2.2; // pola na sekundę
const SPACING = 0.92; // odstęp wagonów (pola)
const STOP_TIME = 2.5; // s postoju na dworcu
const CARS = 4; // lokomotywa, 2 wagony, lokomotywa (pociąg wahadłowy – zawraca bez manewrów)
const GATE_AHEAD = 3.2; // tyle pól przed pociągiem zamykają się rogatki
const GATE_BEHIND = 0.75;
const GATE_SPEED = 2.4; // zamknięcie w ok. 0,4 s
const READY_TIME = 0.6; // s od zajęcia toru do odjazdu (zdążą opaść rogatki)
const RETRY = 0.25; // s – co tyle stojący pociąg sprawdza, czy droga jest wolna
const PATIENCE = 2; // s czekania na wolny tor, potem pociąg próbuje w drugą stronę
const HALF_CAR = 0.5; // wagon wystaje tyle poza swój środek
const CLEARANCE = 1; // wolny tor wymagany przed i za pociągiem
const EPS = 0.001;

/**
 * Pociągi jeżdżą tam i z powrotem między dworcami i zatrzymują się na dworcach po drodze.
 * Wpływ kolei na miasto liczy symulacja (sim/rail.js), pociągi są jego widocznym znakiem.
 * Położenie to odległość wzdłuż torów (łuki i skosy są krótsze niż pole), więc wagony trzymają równe odstępy na zakrętach.
 *
 * Kilka pociągów na jednym torze: pociąg rusza z dworca dopiero wtedy, gdy cały odcinek do następnego dworca
 * jest wolny, i zajmuje go do końca przejazdu. Gdy droga jest zajęta, czeka chwilę i zawraca. Zatrzymuje się tylko
 * na dworcach, więc nigdy nie utknie w środku toru naprzeciwko innego pociągu.
 */
export class Trains {
  constructor(game, camera) {
    this.game = game;
    this.camera = camera;
    this.trains = [];
    this.signature = '';
    this.onSound = null;
    this.onSmoke = null; // (rx, ry) – kłąb z komina lokomotywy
    this.crossingCooldown = 0;
    this.spacing = SPACING; // styl grafik może mieć krótsze wagony
    this.maxCars = CARS;
    this.chords = false; // styl z torami, w których każdy zakręt to odcinek 45°
    this.wagons = ['wagon'];
    this.closed = {}; // przejazdy (indeks pola), przed którymi auta muszą stać
    this.gates = {}; // położenie rogatek: 0 = otwarte, 1 = zamknięte
  }

  rebuild() {
    const c = this.game.city;
    const rail = this.game.rail;
    this.trains = [];
    this.closed = {};
    if (!rail) return;
    // dworce każdego kawałka torów (dworzec między dwoma torami należy do obu)
    const groups = {};
    for (const st of rail.stations) {
      if (!st.active) continue;
      const own = {};
      for (const r of st.rails) if (c.net[r] & NET.RAIL) (own[rail.comp[r]] = own[rail.comp[r]] || []).push(r);
      for (const k in own) (groups[k] = groups[k] || []).push(own[k]);
    }
    for (const k in groups) if (groups[k].length >= 2) this.addTrains(groups[k]);
  }

  // pociągi jednego kawałka torów; stations = pola torów przy kolejnych dworcach
  addTrains(stations) {
    const c = this.game.city;
    const at = {}; // pole torów -> numer dworca
    stations.forEach((rails, k) => rails.forEach((r) => (at[r] = k)));
    const routes = [];
    for (let a = 0; a < stations.length; a++) {
      for (let b = a + 1; b < stations.length; b++) {
        const path = railPath(c, stations[a], stations[b]);
        if (path && path.length >= 2) routes.push(path);
      }
    }
    if (!routes.length) return;
    routes.sort((p, q) => q.length - p.length);
    const served = {};
    const added = [];
    // dwa pociągi zawsze się rozminą; trzy potrafią się nawzajem zablokować (sprawdzone na losowych sieciach)
    const wanted = stations.length >= 4 ? 2 : 1;
    while (added.length < wanted) {
      // najdłuższa trasa, a dla kolejnych pociągów ta z największą liczbą dworców, do których nic nie jeździ
      let best = routes[0];
      let most = 0;
      for (const path of routes) {
        const fresh = {};
        for (const i of path) if (at[i] !== undefined && !served[at[i]]) fresh[at[i]] = true;
        const count = added.length ? Object.keys(fresh).length : 0;
        if (count > most) {
          most = count;
          best = path;
        }
      }
      const t = this.placeTrain(best, at, added.length, this.maxCars);
      if (!t) break;
      added.push(t);
      for (const i of best) if (at[i] !== undefined) served[at[i]] = true;
    }
    // sam na dużej sieci: dłuższy pociąg
    if (added.length === 1 && stations.length >= 4) {
      this.trains.pop();
      this.placeTrain(routes[0], at, 0, this.maxCars + 2);
    }
  }

  // stawia pociąg przy dworcu na wolnym torze; null, gdy nie ma miejsca, żeby wszystkie pociągi mogły jeździć
  placeTrain(path, at, n, maxCars) {
    const t = this.makeTrain(path, at, n, maxCars);
    const ends = t.stops.length - 1;
    const order = n % 2 ? [ends, 0] : [0, ends];
    for (let k = 1; k < ends; k++) order.push(k);
    this.trains.push(t);
    for (const k of order) {
      for (const dir of [1, -1]) {
        // ostatni wagon przy dworcu, czoło w stronę jazdy
        t.dir = dir;
        t.s = t.stops[k] + dir * t.len;
        if (t.s < -EPS || t.s > t.route.length + EPS) continue;
        if (this.isFree(t, t.s) && this.trains.every((o) => this.canLeave(o))) return t;
      }
    }
    this.trains.pop();
    return null;
  }

  // geometria trasy: dla każdego pola kierunek wjazdu/wyjazdu, długość i odległość początku (0 = środek pierwszego pola)
  makeRoute(path) {
    const c = this.game.city;
    const last = path.length - 1;
    const cells = [];
    let d = -0.5;
    for (let k = 0; k <= last; k++) {
      const din = k > 0 ? stepDir(c.w, path[k - 1], path[k]) : stepDir(c.w, path[0], path[1]);
      const dout = k < last ? stepDir(c.w, path[k], path[k + 1]) : din;
      const x = path[k] % c.w;
      const y = (path[k] - x) / c.w;
      const straight = this.chords || isDiagonalRail(c, x, y);
      // sprite'y takich stylów liczą skos jako pół pola (jak w grze, z której pochodzą)
      const len = this.chords && (din[0] !== dout[0] || din[1] !== dout[1]) ? 0.5 : cellLength(din, dout, straight);
      cells.push({ i: path[k], x: x + 0.5, y: y + 0.5, din, dout, straight, len, d });
      d += len;
    }
    return { cells, length: cells[last].d + cells[last].len / 2 };
  }

  makeTrain(path, at, n, maxCars) {
    const route = this.makeRoute(path);
    // przystanki: oba końce trasy i dworce po drodze
    const stops = [0];
    let prev = 0;
    for (let k = 1; k < path.length; k++) {
      if (at[path[k]] === undefined) continue;
      const d = route.cells[k].d + route.cells[k].len / 2;
      if (prev < k - 1 && d < route.length - 1.5) stops.push(d);
      prev = k;
    }
    stops.push(route.length);
    // na krótkiej trasie krótszy skład, żeby pociąg miał gdzie jechać
    const cars = Math.max(2, Math.min(maxCars, Math.floor((route.length * 0.6) / this.spacing) + 1));
    return {
      route,
      stops,
      crossings: this.crossingsOf(route),
      cars,
      len: (cars - 1) * this.spacing,
      dir: 1,
      s: 0, // położenie czoła
      goal: null, // przystanek, do którego pociąg ma zajęty tor (null = stoi)
      wait: 1 + n * 3,
      blocked: 0,
      honked: -1,
      smoke: 0,
    };
  }

  crossingsOf(route) {
    const net = this.game.city.net;
    return route.cells.filter((q) => net[q.i] & NET.ROAD).map((q) => ({ i: q.i, d: q.d + q.len / 2 }));
  }

  update(dt) {
    const g = this.game;
    const c = g.city;
    if (!c) return;
    if (this.city !== c || this.netVersion !== c.netVersion || this.rail !== g.rail) {
      const sig = this.railSignature();
      if (this.city !== c) this.gates = {};
      // budowa dróg i domów nie cofa pociągów na start – tylko odświeża przejazdy
      const same = this.city === c && sig === this.signature;
      this.city = c;
      this.netVersion = c.netVersion;
      this.rail = g.rail;
      this.signature = sig;
      if (same) for (const t of this.trains) t.crossings = this.crossingsOf(t.route);
      else this.rebuild();
    }
    if (g.speed === 0) return;
    const k = g.speed === 2 ? 1.8 : 1;
    this.crossingCooldown -= dt;
    for (const t of this.trains) this.step(t, dt * k);
    this.updateGates(dt * k);
  }

  // skrót układu torów i dworców
  railSignature() {
    const { city, rail } = this.game;
    if (!rail) return '';
    let h = 7;
    for (let i = 0; i < city.net.length; i++) if (city.net[i] & NET.RAIL) h = (h * 31 + i) | 0;
    return h + '/' + rail.stations.map((s) => s.anchor + ':' + s.rails.join('.') + (s.active ? 'a' : '')).join(',');
  }

  step(t, dt) {
    if (t.wait > 0) {
      t.wait -= dt;
      if (t.wait > 0) return;
      if (t.goal === null) {
        this.depart(t);
        return;
      }
      t.honked = -1;
      this.sound('train', this.at(t, t.s));
    }
    t.s += t.dir * SPEED * dt;
    if ((t.goal - t.s) * t.dir <= 0) {
      t.s = t.goal;
      t.goal = null;
      t.wait = STOP_TIME;
      return;
    }
    t.smoke -= dt;
    if (t.smoke <= 0 && this.onSmoke) {
      t.smoke = 0.22;
      const p = this.at(t, t.s);
      this.onSmoke(p.rx + p.drx * t.dir * 0.27, p.ry + p.dry * t.dir * 0.27);
    }
  }

  // ---------- pierwszeństwo na torach ----------

  // zajmuje tor do następnego dworca albo czeka; po dłuższym czekaniu zawraca
  depart(t) {
    if (this.nextStop(t) === null) turnBack(t);
    const goal = this.nextStop(t);
    if (goal !== null && this.isFree(t, goal)) {
      t.goal = goal;
      t.wait = READY_TIME;
      t.blocked = 0;
      return;
    }
    t.wait = RETRY;
    t.blocked += RETRY;
    if (t.blocked >= PATIENCE) {
      t.blocked = 0;
      turnBack(t);
    }
  }

  // najbliższy przystanek przed czołem albo null na końcu trasy
  nextStop(t) {
    let best = null;
    for (const d of t.stops) if ((d - t.s) * t.dir > EPS && (best === null || (d - best) * t.dir < 0)) best = d;
    return best;
  }

  // czy tor od ostatniego wagonu do punktu `goal` (z zapasem) nie jest zajęty przez inny pociąg
  isFree(t, goal) {
    const mine = {};
    for (const i of cellsBetween(t, goal, CLEARANCE)) mine[i] = true;
    return !this.trains.some((o) => o !== t && cellsBetween(o, o.goal === null ? o.s : o.goal, HALF_CAR).some((i) => mine[i]));
  }

  // czy stojący pociąg ma dokąd pojechać (w przód albo po zawróceniu)
  canLeave(t) {
    const { s, dir } = t;
    const free = () => {
      const goal = this.nextStop(t);
      return goal !== null && this.isFree(t, goal);
    };
    let ok = free();
    if (!ok) {
      turnBack(t);
      ok = free();
    }
    t.s = s;
    t.dir = dir;
    return ok;
  }

  updateGates(dt) {
    const closed = {};
    for (const t of this.trains) {
      const front = t.s * t.dir;
      // stojący pociąg nie zamyka przejazdu przed sobą, a jadący tylko do miejsca, w którym stanie
      const ahead = t.goal === null ? GATE_BEHIND : Math.min(GATE_AHEAD, t.goal * t.dir - front + GATE_BEHIND);
      for (const x of t.crossings) {
        const rel = x.d * t.dir - front; // > 0 przed czołem, < 0 pod pociągiem albo za nim
        if (rel > ahead || rel < -(t.len + GATE_BEHIND)) continue;
        closed[x.i] = true;
        if (rel > 0 && rel < 1.6 && t.honked !== x.i && this.crossingCooldown <= 0) {
          t.honked = x.i;
          if (this.sound('crossing', this.at(t, x.d))) this.crossingCooldown = 4;
        }
      }
    }
    this.closed = closed;
    for (const i in closed) if (this.gates[i] === undefined) this.gates[i] = 0;
    for (const i in this.gates) {
      this.gates[i] = clamp(this.gates[i] + (closed[i] ? 1 : -1) * GATE_SPEED * dt, 0, 1);
      if (!this.gates[i] && !closed[i]) delete this.gates[i];
    }
  }

  sound(name, p) {
    if (!this.onSound || !onScreen(this.camera, p.rx, p.ry)) return false;
    this.onSound(name);
    return true;
  }

  // punkt trasy (obrócony widok) i kierunek trasy w odległości s od początku
  at(t, s) {
    const cells = t.route.cells;
    const d = clamp(s, 0, t.route.length);
    let lo = 0;
    let hi = cells.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (cells[m].d <= d) lo = m;
      else hi = m - 1;
    }
    const q = cells[lo];
    const p = cellPath(q.din, q.dout, (d - q.d) / q.len, q.straight);
    const cam = this.camera;
    const a = cam.toRotF(q.x + p[0], q.y + p[1]);
    const b = cam.toRotF(q.x + p[0] + p[2], q.y + p[1] + p[3]);
    return { rx: a[0], ry: a[1], drx: b[0] - a[0], dry: b[1] - a[1] };
  }

  /** Dokłada wagony do listy rysowania (renderer sortuje pojazdy od tyłu do przodu). */
  collect(out) {
    for (const t of this.trains) {
      for (let k = 0; k < t.cars; k++) {
        const p = this.at(t, t.s - t.dir * k * this.spacing);
        const end = k === t.cars - 1;
        // kolejność wagonów w składzie nie zmienia się po zawróceniu
        const n = t.dir > 0 ? k : t.cars - 1 - k;
        const kind = k === 0 || end ? 'loco' : this.wagons[n % this.wagons.length];
        // lokomotywa na końcu patrzy do tyłu; kierunek trasy odwracamy wg kierunku jazdy
        const face = (end ? -1 : 1) * t.dir;
        out.push({ key: p.rx + p.ry, kind, rx: p.rx, ry: p.ry, drx: p.drx * face, dry: p.dry * face });
      }
    }
  }
}

// czołem staje się lokomotywa z drugiego końca składu
function turnBack(t) {
  t.s -= t.dir * t.len;
  t.dir = -t.dir;
}

// pola torów od ostatniego wagonu do punktu `to` przed czołem, powiększone o `margin` z obu stron
function cellsBetween(t, to, margin) {
  const tail = t.s - t.dir * t.len;
  const lo = Math.min(tail, to) - margin + EPS;
  const hi = Math.max(tail, to) + margin - EPS;
  return t.route.cells.filter((q) => q.d < hi && q.d + q.len > lo).map((q) => q.i);
}

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
