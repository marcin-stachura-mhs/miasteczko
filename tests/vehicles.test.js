// Testy ruchu pojazdów (bez przeglądarki): geometria zakrętów, auta, pociągi i przejazdy
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { City } from '../src/world/city.js';
import { NET, DIRS } from '../src/config/constants.js';
import { createRng } from '../src/core/rng.js';
import { cellPath, cellLength } from '../src/render/roadShape.js';
import { Traffic, STOP } from '../src/render/traffic.js';
import { Trains } from '../src/render/trains.js';
import { computeRail } from '../src/sim/rail.js';
import { BUILDING_BY_KEY } from '../src/config/buildings.js';

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} != ${b}`);
const camera = { rot: 0, toRotF: (x, y) => [x, y] };

test('cellPath: zaczyna i kończy na środkach krawędzi, a kierunek zgadza się z ruchem', () => {
  for (const a of DIRS) {
    for (const b of DIRS) {
      const din = [a.dx, a.dy];
      const dout = [b.dx, b.dy];
      if (din[0] === -dout[0] && din[1] === -dout[1]) continue;
      for (const straight of [false, true]) {
        const s = cellPath(din, dout, 0, straight);
        const e = cellPath(din, dout, 1, straight);
        near(s[0], -din[0] / 2, 'wjazd x');
        near(s[1], -din[1] / 2, 'wjazd y');
        near(e[0], dout[0] / 2, 'wyjazd x');
        near(e[1], dout[1] / 2, 'wyjazd y');
        let len = 0;
        let prev = s;
        for (let k = 1; k <= 400; k++) {
          const p = cellPath(din, dout, k / 400, straight);
          const step = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
          len += step;
          assert.ok(((p[0] - prev[0]) * p[2] + (p[1] - prev[1]) * p[3]) / step > 0.99, 'kierunek jazdy');
          prev = p;
        }
        assert.ok(Math.abs(len - cellLength(din, dout, straight)) < 1e-3, 'długość odcinka');
      }
    }
  }
});

// siatka ulic 13x13 co 4 pola z linią kolejową w poprzek i ślepą uliczką
function town() {
  const c = new City(16, 16);
  for (let k = 0; k <= 12; k += 4) for (let j = 0; j <= 12; j++) {
    c.net[c.idx(j, k)] |= NET.ROAD;
    c.net[c.idx(k, j)] |= NET.ROAD;
  }
  for (let x = 0; x < 16; x++) c.net[c.idx(x, 6)] |= NET.RAIL;
  for (let x = 13; x < 16; x++) c.net[c.idx(x, 4)] |= NET.ROAD;
  c.netVersion = 1;
  return c;
}

test('auta: nie nakładają się, nie wjeżdżają na zamknięty przejazd i nigdy nie stają na zawsze', (t) => {
  const rng = createRng(7);
  t.mock.method(Math, 'random', () => rng()); // powtarzalny przebieg
  const c = town();
  const traffic = new Traffic({ city: c, speed: 1, rail: null, population: () => 750 }, camera);
  const seen = new Map(); // auto -> ostatnie miejsce i krok, w którym się ruszyło
  let overlaps = 0;
  let longest = 0;
  let crossed = 0;
  const steps = 30 * 240;
  for (let step = 0; step < steps; step++) {
    // przejazdy zamknięte przez 5 s z każdych 15 s
    traffic.closed = {};
    if (step % 450 < 150) for (const x of [0, 4, 8, 12]) traffic.closed[c.idx(x, 6)] = true;
    const before = new Map(traffic.cars.map((car) => [car, { to: car.to, t: car.t }]));
    traffic.update(1 / 30);
    for (const [car, was] of before) {
      const entered = was.t <= STOP && (car.to !== was.to || car.t > STOP);
      if (!entered || !(c.net[was.to] & NET.RAIL)) continue;
      assert.ok(!traffic.closed[was.to], 'auto wjechało pod szlaban');
      crossed++;
    }
    if (step < 300) continue; // auta rozjeżdżają się po starcie
    const pos = traffic.cars.map((car) => traffic.carPos(car));
    pos.forEach((p, i) => {
      const last = seen.get(traffic.cars[i]);
      if (!last || Math.hypot(last.x - p[0], last.y - p[1]) > 0.02) seen.set(traffic.cars[i], { x: p[0], y: p[1], step });
      else longest = Math.max(longest, (step - last.step) / 30);
      for (let j = i + 1; j < pos.length; j++) if (Math.hypot(p[0] - pos[j][0], p[1] - pos[j][1]) < 0.16) overlaps++;
    });
  }
  assert.equal(traffic.cars.length, 25);
  assert.ok(crossed > 20, `przez tory przejechało tylko ${crossed} aut`);
  assert.ok(overlaps < steps * 0.01, `auta nakładały się przez ${overlaps} klatek z ${steps}`);
  assert.ok(longest < 15, `auto stało ${longest} s`);
});

function station(c, x, y) {
  c.bld[c.idx(x, y)] = BUILDING_BY_KEY.station.id;
}

test('pociąg: równe odstępy wagonów na zakrętach, rogatki zamknięte zawsze, gdy pociąg jest na przejeździe', () => {
  const c = new City(16, 16);
  for (let x = 0; x <= 8; x++) c.net[c.idx(x, 3)] |= NET.RAIL;
  for (let k = 0; k < 4; k++) {
    c.net[c.idx(8 + k, 4 + k)] |= NET.RAIL;
    c.net[c.idx(9 + k, 4 + k)] |= NET.RAIL;
  }
  for (let y = 8; y < 14; y++) c.net[c.idx(12, y)] |= NET.RAIL;
  for (let y = 1; y < 6; y++) c.net[c.idx(5, y)] |= NET.ROAD;
  c.netVersion = 1;
  station(c, 0, 2);
  station(c, 13, 13);
  const trains = new Trains({ city: c, speed: 1, rail: computeRail(c) }, camera);
  const crossing = c.idx(5, 3);
  let passed = 0;
  for (let step = 0; step < 30 * 90; step++) {
    trains.update(1 / 30);
    const cars = [];
    trains.collect(cars);
    assert.equal(cars.length, 4);
    for (let k = 1; k < cars.length; k++) {
      const d = Math.hypot(cars[k].rx - cars[k - 1].rx, cars[k].ry - cars[k - 1].ry);
      assert.ok(d > 0.8 && d < 0.93, `odstęp wagonów ${d}`);
    }
    if (cars.some((v) => Math.floor(v.rx) === 5 && Math.floor(v.ry) === 3)) {
      passed++;
      assert.ok(trains.closed[crossing], 'przejazd zamknięty');
      assert.equal(trains.gates[crossing], 1);
    }
  }
  assert.ok(passed > 0, 'pociąg minął przejazd');
});

// Jedzie `seconds` i zwraca: najmniejszy odstęp między wagonami różnych pociągów, liczbę przystanków
// odwiedzonych przez każdy pociąg i najdłuższy postój.
function ride(trains, seconds) {
  let gap = Infinity;
  let longest = 0;
  const visited = trains.trains.map(() => ({}));
  const idle = trains.trains.map(() => 0);
  for (let step = 0; step < seconds * 20; step++) {
    const before = trains.trains.map((t) => t.s);
    trains.update(0.05);
    const cars = trains.trains.map((t) => {
      const out = [];
      for (let k = 0; k < t.cars; k++) out.push(trains.at(t, t.s - t.dir * k * trains.spacing));
      return out;
    });
    trains.trains.forEach((t, a) => {
      idle[a] = t.s === before[a] || t.goal === null ? idle[a] + 0.05 : 0;
      longest = Math.max(longest, idle[a]);
      if (t.goal === null) visited[a][t.s.toFixed(2) + (t.dir > 0 ? '>' : '<')] = true;
      for (let b = a + 1; b < cars.length; b++) {
        for (const p of cars[a]) for (const q of cars[b]) gap = Math.min(gap, Math.hypot(p.rx - q.rx, p.ry - q.ry));
      }
    });
  }
  return { gap, longest, visited: visited.map((v) => Object.keys(v).length) };
}

test('pociągi: dwa na jednym torze czekają i zawracają, ale nigdy na siebie nie wjeżdżają', () => {
  const c = new City(32, 8);
  for (let x = 0; x < 32; x++) c.net[c.idx(x, 3)] |= NET.RAIL;
  for (const x of [0, 10, 20, 31]) station(c, x, 2);
  c.netVersion = 1;
  const trains = new Trains({ city: c, speed: 1, rail: computeRail(c) }, camera);
  trains.update(0.01);
  assert.equal(trains.trains.length, 2);
  const r = ride(trains, 600);
  assert.ok(r.gap > 0.95, `najmniejszy odstęp ${r.gap}`);
  assert.ok(r.longest < 30, `pociąg stał ${r.longest} s`);
  for (const n of r.visited) assert.ok(n >= 3, `pociąg odwiedził ${n} miejsc`);
});

test('pociągi: na ciasnym torze zostaje jeden, a budowa dróg nie cofa go na start', () => {
  const c = new City(20, 8);
  for (let x = 0; x < 8; x++) c.net[c.idx(x, 3)] |= NET.RAIL;
  for (const x of [0, 2, 4, 7]) station(c, x, 2);
  c.netVersion = 1;
  const trains = new Trains({ city: c, speed: 1, rail: computeRail(c) }, camera);
  trains.update(0.01);
  ride(trains, 20);
  assert.equal(trains.trains.length, 1);
  const train = trains.trains[0];
  c.net[c.idx(3, 3)] |= NET.ROAD;
  c.netVersion++;
  trains.update(0.01);
  assert.equal(trains.trains[0], train);
  assert.equal(train.crossings.length, 1);
});

test('pociągi: losowe sieci z rozgałęzieniami i pętlami – bez kolizji i bez zakleszczeń', () => {
  let several = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rng = createRng(seed);
    const at = (n) => Math.floor(rng() * n);
    const c = new City(32, 32);
    const lay = (x, y) => (c.net[c.idx(x, y)] |= NET.RAIL);
    // kilka linii w kształcie L, każda zaczyna się na poprzedniej
    let [x, y] = [at(32), at(32)];
    const cells = [];
    for (let k = 0; k < 4 + at(4); k++) {
      const [tx, ty] = [at(32), at(32)];
      while (x !== tx) lay((x += Math.sign(tx - x)), y), cells.push([x, y]);
      while (y !== ty) lay(x, (y += Math.sign(ty - y))), cells.push([x, y]);
      if (cells.length) [x, y] = cells[at(cells.length)];
    }
    for (let k = 0; k < 40 && computeRail(c).stations.length < 4 + (seed % 6); k++) {
      const [sx, sy] = cells[at(cells.length)];
      const nx = sx + (rng() < 0.5 ? 1 : -1);
      if (c.inBounds(nx, sy) && !c.net[c.idx(nx, sy)]) station(c, nx, sy);
    }
    c.netVersion = 1;
    for (const chords of [false, true]) {
      const trains = new Trains({ city: c, speed: 1, rail: computeRail(c) }, camera);
      trains.chords = chords;
      if (chords) [trains.spacing, trains.maxCars] = [0.5, 6]; // jak w stylu Klasycznym
      trains.update(0.01);
      if (!trains.trains.length) continue;
      if (trains.trains.length > 1) several++;
      const r = ride(trains, 300);
      assert.ok(r.gap > 0.95, `sieć ${seed}: odstęp ${r.gap}`);
      assert.ok(r.longest < 60, `sieć ${seed}: pociąg stał ${r.longest} s`);
      for (const n of r.visited) assert.ok(n >= 2, `sieć ${seed}: pociąg nie jeździ`);
    }
  }
  assert.ok(several > 40, `za mało sieci z kilkoma pociągami: ${several}`);
});
