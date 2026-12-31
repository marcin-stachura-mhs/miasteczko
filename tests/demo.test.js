// Miasto pokazowe (src/config/demoCity.js): ma działać od razu po wczytaniu i dalej się rozwijać.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import demoCity from '../src/config/demoCity.js';
import { Game } from '../src/game.js';
import { Storage, DEMO } from '../src/save/storage.js';
import { Camera } from '../src/render/camera.js';
import { Trains } from '../src/render/trains.js';
import { findRiver } from '../src/render/ships.js';
import { BUILDINGS } from '../src/config/buildings.js';
import { MAP_SIZES, MILESTONES } from '../src/config/constants.js';
import { TASKS, taskStats } from '../src/config/tasks.js';

function loadDemo() {
  const game = new Game();
  game.load(new Storage(game).load(DEMO));
  return game;
}

test('demo: średnia mapa, duże miasto, wszystko ma prąd i dojazd', () => {
  const game = loadDemo();
  const c = game.city;
  assert.equal(c.w, MAP_SIZES.M);
  assert.equal(game.name, DEMO);
  assert.equal(game.population(), demoCity.population, 'liczba na karcie zapisu zgadza się z miastem');
  assert.ok(game.population() > 10000);
  assert.equal(game.stats.unpowered + game.stats.noAccess, 0);
  assert.equal(game.power.short, false);
  for (let i = 0; i < c.w * c.h; i++) {
    const def = BUILDINGS[c.bld[i]];
    if (def && def.use) assert.equal(c.powered[i], 1, `${def.key} ma prąd`);
  }
});

test('demo: jest wszystko, co gra potrafi pokazać', () => {
  const game = loadDemo();
  const built = new Set(Array.from(game.city.bld));
  for (const def of BUILDINGS) if (def) assert.ok(built.has(def.id), `jest ${def.key}`);
  // zadania samouczka są już spełnione, a świętowanie nie zasłoni miasta zaraz po starcie
  const stats = taskStats(game.city, game.population());
  for (const task of TASKS) assert.ok(task.check(stats), task.text);
  assert.equal(game.taskIndex, TASKS.length);
  assert.equal(game.milestone, MILESTONES.filter((m) => game.population() >= m.pop).length);
  // ruch: statki na rzece i dwa pociągi
  assert.ok(findRiver(game.city));
  const camera = new Camera();
  camera.setMap(game.city.w, game.city.h);
  const trains = new Trains(game, camera);
  trains.update(0.02);
  assert.equal(trains.trains.length, 2);
});

test('demo: miasto rośnie dalej i nie brakuje mu prądu', () => {
  const game = loadDemo();
  const start = game.population();
  for (let m = 0; m < 24; m++) game.sim.step();
  assert.ok(game.population() > start * 1.15, `po 2 latach ${start} -> ${game.population()}`);
  for (let m = 0; m < 20 * 12; m++) game.sim.step();
  assert.equal(game.power.short, false);
  // wczytanie drugi raz daje znowu to samo miasto
  assert.equal(loadDemo().population(), start);
});
