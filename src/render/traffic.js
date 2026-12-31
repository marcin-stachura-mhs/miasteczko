import { NET, DIRS } from '../config/constants.js';
import { stepDir, cellPath, isDiagonalRoad } from './roadShape.js';

export const CAR_KINDS = 6; // veh_car0..veh_car5
const SPEED = 1.4; // pola na sekundę
const LANE = 0.16; // odsunięcie prawego pasa od osi drogi
const LANE_DIAGONAL = 0.11; // ukośna droga jest węższa
const GAP = 0.46; // odstęp między autami jadącymi za sobą (pola)
export const STOP = 0.28; // miejsce zatrzymania przed następnym polem (t w połowie drogi = granica pól)
const PATIENCE = 3; // s – po tylu auto rusza mimo zatoru, żeby miasto nigdy się nie zakleszczyło

/**
 * Ozdobny ruch uliczny: auta jeżdżą losowo po drogach. Liczba aut rośnie z liczbą mieszkańców.
 * Nie wpływa na symulację – to czysto wizualna "żywość" miasta. Auta trzymają odstęp, ustępują sobie
 * na skrzyżowaniach i czekają przed zamkniętym przejazdem kolejowym.
 */
export class Traffic {
  constructor(game, camera) {
    this.game = game;
    this.camera = camera;
    this.cars = [];
    this.roads = [];
    this.roadsVersion = -1;
    // ukośne drogi ze schodków są tylko w grafikach rysowanych kodem; renderer wyłącza to dla stylu z własnymi drogami
    this.styleCurves = true;
    this.closed = {}; // zamknięte przejazdy (Trains.closed)
  }

  refreshRoads() {
    const c = this.game.city;
    this.roads = [];
    for (let i = 0; i < c.w * c.h; i++) if (c.net[i] & NET.ROAD) this.roads.push(i);
    this.roadsVersion = c.netVersion;
    this.cars = this.cars.filter((car) => c.net[car.to] & NET.ROAD && c.net[car.from] & NET.ROAD);
    for (const car of this.cars) {
      if (!(c.net[car.prev] & NET.ROAD)) car.prev = car.from;
      if (!(c.net[car.next] & NET.ROAD) || car.next === car.to) car.next = this.choose(car.to, car.from);
    }
  }

  update(dt) {
    const g = this.game;
    const c = g.city;
    if (!c) return;
    if (c.netVersion !== this.roadsVersion || this.city !== c) {
      if (this.city !== c) this.cars = [];
      this.city = c;
      this.refreshRoads();
    }
    // kolej zabiera część ludzi z aut: każdy działający dworzec to mniej samochodów
    const rail = g.rail ? Math.min(g.rail.active, 4) : 0;
    const cars = Math.floor((g.population() / 30) * (1 - rail * 0.12));
    const wanted = this.roads.length < 2 ? 0 : Math.min(90, cars, this.roads.length >> 1);
    while (this.cars.length < wanted) this.spawn();
    if (this.cars.length > wanted) this.cars.length = wanted;
    if (g.speed === 0) return;
    const scaled = dt * (g.speed === 2 ? 1.8 : 1);
    this.segments = this.bySegment();
    for (const car of this.cars) this.drive(car, scaled);
  }

  // auta pogrupowane według odcinka "z pola -> na pole" (żeby szybko znaleźć auto z przodu)
  bySegment() {
    const map = new Map();
    for (const car of this.cars) {
      const key = this.segment(car.from, car.to);
      const list = map.get(key);
      if (list) list.push(car);
      else map.set(key, [car]);
    }
    return map;
  }

  segment(a, b) {
    return a * 16384 + b;
  }

  drive(car, dt) {
    let t = car.t + dt * SPEED;
    let held = false; // stoi przez zamknięty przejazd (także w kolejce za innym autem)
    let blocked = false;
    // auto z przodu: na tym samym odcinku albo na początku następnego
    const patient = car.wait < PATIENCE;
    const follow = (o, ahead) => {
      if (o === car || ahead <= 0 || ahead - (t - car.t) >= GAP) return;
      if (!patient && !o.held) return;
      t = Math.min(t, Math.max(car.t, car.t + ahead - GAP));
      blocked = true;
      if (o.held) held = true;
    };
    for (const o of this.segments.get(this.segment(car.from, car.to)) || []) follow(o, o.t - car.t);
    for (const o of this.segments.get(this.segment(car.to, car.next)) || []) follow(o, 1 - car.t + o.t);
    // wjazd na następne pole: przejazd kolejowy albo zajęte skrzyżowanie
    if (car.t <= STOP && t > STOP) {
      if (this.closed[car.to]) held = true;
      if (held || (patient && this.busy(car))) {
        t = STOP;
        blocked = true;
      }
    }
    car.held = held;
    car.wait = blocked && t - car.t < dt * 0.2 ? car.wait + dt : t > STOP && car.t <= STOP ? 0 : car.wait;
    if (!blocked) car.wait = 0;
    car.t = t;
    while (car.t >= 1) {
      car.t -= 1;
      this.advance(car);
    }
  }

  // czy na polu car.to stoi auto, z którym byśmy się zderzyli (skrzyżowania) albo które nie zjechało z torów
  busy(car) {
    const c = this.game.city;
    const at = car.to;
    const crossing = (c.net[at] & NET.RAIL) !== 0;
    const x = at % c.w;
    const junction = arms(c.netMask(x, (at - x) / c.w, NET.ROAD)) >= 3;
    if (!crossing && !junction) return false;
    const e = stepDir(c.w, car.from, at);
    const q = stepDir(c.w, at, car.next);
    for (const o of this.cars) {
      if (o === car) continue;
      let oe;
      let oq;
      if (o.to === at && o.t > STOP) {
        oe = stepDir(c.w, o.from, at);
        oq = stepDir(c.w, at, o.next);
      } else if (o.from === at && o.t < 0.72) {
        oe = stepDir(c.w, o.prev, at);
        oq = stepDir(c.w, at, o.to);
      } else continue;
      const same = oe[0] === e[0] && oe[1] === e[1];
      if (crossing) {
        if (same) return true;
        continue;
      }
      // jadące za sobą pilnują odstępu; naprzeciwko prosto też się miną
      if (same) continue;
      const opposite = oe[0] === -e[0] && oe[1] === -e[1];
      const straight = oe[0] === oq[0] && oe[1] === oq[1] && e[0] === q[0] && e[1] === q[1];
      if (!(opposite && straight)) return true;
    }
    return false;
  }

  spawn() {
    let from = 0;
    // wolny odcinek (kilka prób), żeby auta nie pojawiały się jedno na drugim
    for (let k = 0; k < 8; k++) {
      from = this.roads[Math.floor(Math.random() * this.roads.length)];
      if (!this.cars.some((o) => o.from === from || o.to === from)) break;
    }
    const to = this.choose(from, -1);
    this.cars.push({ prev: from, from, to, next: this.choose(to, from), t: Math.random() * STOP, kind: Math.floor(Math.random() * CAR_KINDS), wait: 0, held: false });
  }

  // następne pole: losowa droga obok, bez zawracania; w ślepej uliczce zawrót, samotne pole – postój
  choose(at, cameFrom) {
    const c = this.game.city;
    const x = at % c.w;
    const y = (at - x) / c.w;
    const options = [];
    let back = -1;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d].dx;
      const ny = y + DIRS[d].dy;
      if (!c.inBounds(nx, ny)) continue;
      const j = c.idx(nx, ny);
      if (!(c.net[j] & NET.ROAD)) continue;
      if (j === cameFrom) back = j;
      else options.push(j);
    }
    if (options.length) return options[Math.floor(Math.random() * options.length)];
    return back >= 0 ? back : at;
  }

  advance(car) {
    car.prev = car.from;
    car.from = car.to;
    car.to = car.next;
    car.next = this.choose(car.to, car.from);
  }

  /** Pozycja auta w świecie: [x, y, tx, ty] – punkt na prawym pasie i kierunek jazdy. */
  carPos(car) {
    const c = this.game.city;
    const w = c.w;
    const mid = stepDir(w, car.from, car.to);
    const first = car.t < 0.5;
    const tile = first ? car.from : car.to;
    const u = first ? car.t + 0.5 : car.t - 0.5;
    let din = first ? stepDir(w, car.prev, car.from) : mid;
    let dout = first ? mid : stepDir(w, car.to, car.next);
    if (!din[0] && !din[1]) din = dout;
    if (!dout[0] && !dout[1]) dout = din;
    const x = tile % w;
    const y = (tile - x) / w;
    if (!din[0] && !din[1]) return [x + 0.5, y + 0.5, 1, 0];
    if (din[0] === -dout[0] && din[1] === -dout[1]) {
      const p = uTurn(din, u);
      return [x + 0.5 + p[0], y + 0.5 + p[1], p[2], p[3]];
    }
    const turning = din[0] !== dout[0] || din[1] !== dout[1];
    const straight = turning && this.styleCurves && isDiagonalRoad(c, x, y);
    const p = cellPath(din, dout, u, straight);
    const lane = straight ? LANE_DIAGONAL : LANE;
    return [x + 0.5 + p[0] - p[3] * lane, y + 0.5 + p[1] + p[2] * lane, p[2], p[3]];
  }

  /** Dokłada auta do listy rysowania (renderer sortuje pojazdy od tyłu do przodu). */
  collect(out) {
    const cam = this.camera;
    for (const car of this.cars) {
      const [wx, wy, tx, ty] = this.carPos(car);
      const a = cam.toRotF(wx, wy);
      const b = cam.toRotF(wx + tx, wy + ty);
      out.push({ key: a[0] + a[1], kind: 'car' + car.kind, rx: a[0], ry: a[1], drx: b[0] - a[0], dry: b[1] - a[1] });
    }
  }
}

function arms(m) {
  return (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);
}

// zawracanie na końcu drogi: dojazd prawym pasem, półkole wokół środka placyku, powrót
function uTurn(d, u) {
  const r = [-d[1], d[0]]; // prawa strona względem kierunku wjazdu
  const at = (a, s) => [d[0] * a + r[0] * s, d[1] * a + r[1] * s];
  let p;
  let t;
  if (u < 1 / 3) {
    p = at(-0.5 + u * 1.5, LANE);
    t = d;
  } else if (u > 2 / 3) {
    p = at(-(u - 2 / 3) * 1.5, -LANE);
    t = [-d[0], -d[1]];
  } else {
    const a = (u * 3 - 1) * Math.PI;
    p = at(Math.sin(a) * LANE, Math.cos(a) * LANE);
    t = at(Math.cos(a), -Math.sin(a));
  }
  return [p[0], p[1], t[0], t[1]];
}
