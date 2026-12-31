// Testy logiki gry (bez przeglądarki): node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { City } from '../src/world/city.js';
import { Editor } from '../src/world/editor.js';
import { lPath, rect } from '../src/world/paths.js';
import { computePower } from '../src/sim/power.js';
import { computeAccess } from '../src/sim/network.js';
import { computeDemand } from '../src/sim/zones.js';
import { encodeLayer, decodeLayer, serialize, deserialize } from '../src/save/serialize.js';
import { createRng } from '../src/core/rng.js';
import { NET, ZONE, TERRAIN } from '../src/config/constants.js';

const fakeGame = (city) => ({ settings: { budget: true }, money: 100000, spend(c) { this.money -= c; } });

test('lPath: trasa w kształcie L, bez duplikatów, w obie strony', () => {
  const p = lPath(0, 0, 3, 2, true);
  assert.deepEqual(p, [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2]]);
  const q = lPath(3, 2, 0, 0, false);
  assert.equal(q.length, 6);
  assert.deepEqual(q[q.length - 1], [0, 0]);
  assert.equal(rect(2, 2, 0, 0).length, 9);
});

test('edytor: droga, strefa, budynek i cofanie z refundacją', () => {
  const c = new City(10, 10);
  const ed = new Editor(c);
  const g = fakeGame(c);
  ed.apply(ed.planNet([c.idx(0, 0), c.idx(1, 0)], NET.ROAD), g);
  assert.equal(c.net[c.idx(1, 0)], NET.ROAD);
  ed.apply(ed.planZone([c.idx(1, 1)], ZONE.R), g);
  assert.equal(c.zone[c.idx(1, 1)], ZONE.R);
  const plan = ed.planBuilding(4, 4, 'police');
  assert.equal(plan.ok, true);
  ed.apply(plan, g);
  assert.equal(c.anchor[c.idx(5, 5)], c.idx(4, 4));
  // budynek nie może nachodzić na inny
  assert.equal(ed.planBuilding(5, 5, 'police').ok, false);
  const before = g.money;
  ed.undo(g);
  assert.equal(c.anchor[c.idx(5, 5)], -1);
  assert.ok(g.money > before, 'cofnięcie zwraca pieniądze');
});

test('edytor: linia energetyczna nie kasuje strefy', () => {
  const c = new City(5, 5);
  const ed = new Editor(c);
  ed.apply(ed.planZone([c.idx(2, 2)], ZONE.C), null);
  const plan = ed.planNet([c.idx(1, 2), c.idx(2, 2), c.idx(3, 2)], NET.WIRE);
  ed.apply(plan, null);
  assert.equal(c.zone[c.idx(2, 2)], ZONE.C);
  assert.equal(c.net[c.idx(1, 2)], NET.WIRE);
});

test('port wymaga wody obok', () => {
  const c = new City(10, 10);
  const ed = new Editor(c);
  assert.equal(ed.planBuilding(2, 2, 'port').ok, false);
  c.terrain[c.idx(5, 3)] = TERRAIN.WATER;
  assert.equal(ed.planBuilding(2, 2, 'port').ok, true);
});

test('prąd płynie przez drogi i strefy, z limitem mocy elektrowni', () => {
  const c = new City(12, 3);
  const ed = new Editor(c);
  ed.apply(ed.planBuilding(0, 0, 'wind'), null); // 40 jednostek
  ed.apply(ed.planNet([c.idx(1, 0), c.idx(2, 0)], NET.ROAD), null);
  const zoneCells = [];
  for (let x = 3; x < 12; x++) zoneCells.push(c.idx(x, 0));
  ed.apply(ed.planZone(zoneCells, ZONE.R), null);
  for (const i of zoneCells) c.level[i] = 3; // 9 pól x 3 = 27
  let p = computePower(c);
  assert.equal(p.short, false);
  assert.equal(c.powered[c.idx(11, 0)], 1);
  for (let y = 1; y < 3; y++) for (let x = 3; x < 12; x++) {
    c.zone[c.idx(x, y)] = ZONE.R;
    c.level[c.idx(x, y)] = 3;
  }
  p = computePower(c);
  assert.equal(p.short, true, 'za mało prądu dla 27 pól');
});

test('dojazd: do 3 pól od drogi', () => {
  const c = new City(10, 1);
  c.net[0] = NET.ROAD;
  computeAccess(c);
  assert.equal(c.access[3], 1);
  assert.equal(c.access[4], 0);
});

test('popyt: puste miasto chce mieszkańców, wysokie podatki go obniżają', () => {
  const stats = { residents: 0, cJobs: 0, iJobs: 0, boosts: {} };
  assert.ok(computeDemand(stats, 7, true).R > 0.5);
  assert.ok(computeDemand(stats, 20, true).R < computeDemand(stats, 7, true).R);
});

test('zapis: RLE i pełny zapis/odczyt', () => {
  const a = new Uint8Array(1000);
  a.fill(7, 100, 900);
  a[5] = 3;
  const b = new Uint8Array(1000);
  decodeLayer(encodeLayer(a), b);
  assert.deepEqual(b, a);

  const c = new City(8, 8);
  const ed = new Editor(c);
  ed.apply(ed.planBuilding(1, 1, 'school'), null);
  c.zone[c.idx(6, 6)] = ZONE.I;
  c.level[c.idx(6, 6)] = 2;
  const game = {
    city: c, name: 'Test', seed: 42, rng: createRng(42), money: 1234, taxRate: 9, year: 3, month: 4,
    milestone: 1, settings: { budget: true, disasters: false, problems: true }, population: () => 0,
  };
  const json = JSON.parse(JSON.stringify(serialize(game)));
  const st = deserialize(json);
  assert.equal(st.city.anchor[st.city.idx(2, 2)], st.city.idx(1, 1));
  assert.equal(st.city.level[st.city.idx(6, 6)], 2);
  assert.equal(st.money, 1234);
  assert.equal(st.settings.problems, true);
  assert.throws(() => deserialize({ format: 'cos-innego' }));
});

test('most: tylko prosty, z lądu na ląd', () => {
  const c = new City(10, 10);
  const ed = new Editor(c);
  for (let x = 0; x < 10; x++) for (const y of [4, 5]) c.terrain[c.idx(x, y)] = TERRAIN.WATER; // rzeka w poprzek
  const col = (x, y0, y1) => {
    const cells = [];
    for (let y = y0; y <= y1; y++) cells.push(c.idx(x, y));
    return cells;
  };
  // prosto przez rzekę – OK
  const ok = ed.planNet(col(2, 3, 6), NET.ROAD);
  assert.ok(ok.cells.every((q) => q.ok));
  // kończy się na wodzie – woda zablokowana
  const end = ed.planNet(col(2, 3, 5), NET.ROAD);
  assert.equal(end.reason, 'bridge');
  assert.equal(end.cells.filter((q) => !q.ok).length, 2);
  // zakręt na wodzie (L) – zablokowany
  const turn = ed.planNet([c.idx(2, 3), c.idx(2, 4), c.idx(3, 4), c.idx(3, 5), c.idx(3, 6)], NET.ROAD);
  assert.equal(turn.reason, 'bridge');
  // linia prądu może iść nad wodą dowolnie
  const wire = ed.planNet(col(2, 3, 5), NET.WIRE);
  assert.ok(wire.cells.every((q) => q.ok));
});

test('przejazd kolejowy: droga w poprzek torów tak, wzdłuż i na zakręcie nie', () => {
  const c = new City(12, 12);
  const ed = new Editor(c);
  const g = fakeGame(c);
  const row = (y, x0, x1) => Array.from({ length: x1 - x0 + 1 }, (_, k) => c.idx(x0 + k, y));
  const col = (x, y0, y1) => Array.from({ length: y1 - y0 + 1 }, (_, k) => c.idx(x, y0 + k));
  ed.apply(ed.planNet(row(5, 1, 10), NET.RAIL), g);
  const across = ed.planNet(col(4, 2, 8), NET.ROAD);
  assert.ok(across.cells.every((q) => q.ok), 'prosto w poprzek');
  ed.apply(across, g);
  assert.equal(c.net[c.idx(4, 5)], NET.ROAD | NET.RAIL);
  const along = ed.planNet(row(5, 6, 9), NET.ROAD);
  assert.ok(along.cells.every((q) => !q.ok));
  assert.equal(along.reason, 'crossing');
  // zakręt drogi dokładnie na torach
  const bend = ed.planNet([c.idx(7, 4), c.idx(7, 5), c.idx(8, 5)], NET.ROAD);
  assert.equal(bend.cells.find((q) => q.i === c.idx(7, 5)).ok, false);
  // tory wzdłuż istniejącej drogi też nie
  const railAlong = ed.planNet(col(4, 1, 3), NET.RAIL);
  assert.ok(railAlong.cells.some((q) => !q.ok));
});

test('kolej: dworce połączone torami działają i dają dojazd w zasięgu', async () => {
  const { computeRail, railPath, STATION_RANGE } = await import('../src/sim/rail.js');
  const c = new City(30, 12);
  const ed = new Editor(c);
  const g = fakeGame(c);
  ed.apply(ed.planBuilding(1, 1, 'station'), g);
  ed.apply(ed.planBuilding(20, 1, 'station'), g);
  let rail = computeRail(c);
  assert.equal(rail.active, 0, 'bez torów dworce nie działają');
  const track = Array.from({ length: 18 }, (_, k) => c.idx(2 + k, 1));
  ed.apply(ed.planNet(track, NET.RAIL), g);
  rail = computeRail(c);
  assert.equal(rail.active, 2);
  const path = railPath(c, rail.stations[0].rails, rail.stations[1].rails);
  assert.equal(path.length, 18);
  // same tory nie dają dojazdu, działający dworzec – tak (w swoim zasięgu)
  computeAccess(c);
  assert.equal(c.access[c.idx(10, 8)], 0);
  computeAccess(c, rail);
  assert.equal(c.access[c.idx(2, 1 + STATION_RANGE - 1)], 1);
  assert.equal(c.access[c.idx(10, 8)], 0, 'środek trasy jest poza zasięgiem dworców');
});

test('kolej a rozwój: korki bez kolei, premia z dworcami', () => {
  const big = { residents: 3000, cJobs: 2000, iJobs: 2000, boosts: { R: true, C: true, I: true } };
  const noRail = computeDemand({ ...big, residents: 1600, cJobs: 1600, iJobs: 1600 }, 7, false);
  assert.ok(noRail.R <= 0.1 && noRail.C <= 0.1, 'duże miasto bez kolei – korki');
  const withRail = computeDemand({ ...big, residents: 1600, cJobs: 1600, iJobs: 1600, railStations: 2 }, 7, false);
  assert.ok(withRail.R > noRail.R);
});
