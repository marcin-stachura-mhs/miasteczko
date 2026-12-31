// Miasto pokazowe -> src/config/demoCity.js (zwykły zapis gry, wczytywany przy pierwszym uruchomieniu).
//   node tools/make_demo.mjs          zapisuje plik
//   node tools/make_demo.mjs --map    dodatkowo wypisuje mapę i liczby
// Plan miasta jest niżej w planCity(). Wszystko stawia Editor, czyli obowiązują te same zasady co gracza,
// a domy, sklepy i fabryki rosną w prawdziwej symulacji - dlatego po wczytaniu miasto rozwija się dalej samo.
import { writeFileSync } from 'node:fs';
import { Game } from '../src/game.js';
import { City } from '../src/world/city.js';
import { valueNoise } from '../src/world/worldgen.js';
import { rect } from '../src/world/paths.js';
import { createRng } from '../src/core/rng.js';
import { serialize } from '../src/save/serialize.js';
import { BUILDINGS } from '../src/config/buildings.js';
import { MAP_SIZES, MILESTONES, NET, TERRAIN, ZONE } from '../src/config/constants.js';
import { TASKS } from '../src/config/tasks.js';

const SEED = 1989;
// Tyle miesięcy miasto rośnie, zanim je zapiszemy. Celowo nie do końca: po ok. 200 miesiącach rozwój staje,
// a tak przez pierwsze minuty gry widać, jak przybywa domów (z ok. 12 do 18 tys. mieszkańców).
const MONTHS = 36;
const SIZE = MAP_SIZES.M;
const { R, C, I } = ZONE;

const rng = createRng(SEED);
const game = new Game();
const city = new City(SIZE, SIZE);
const at = (x, y) => city.idx(x, y);

// ---------- narzędzia ----------

function apply(plan, what) {
  const bad = plan.cells.filter((q) => !q.ok).map((q) => `${q.i % SIZE},${Math.floor(q.i / SIZE)}`);
  if (bad.length || plan.ok === false) throw new Error(`${what}: niedozwolone pola ${bad.join(' ')} (${plan.reason || 'zajęte'})`);
  game.editor.apply(plan, game);
}

// łamana przez kolejne punkty; odcinek na skos to schodki, które gra wygładza w ukos
function line(type, ...points) {
  let [x, y] = points[0];
  const cells = [at(x, y)];
  for (const [tx, ty] of points.slice(1)) {
    let alongX = Math.abs(tx - x) >= Math.abs(ty - y);
    const diagonal = tx !== x && ty !== y;
    while (x !== tx || y !== ty) {
      if ((alongX && x !== tx) || y === ty) x += Math.sign(tx - x);
      else y += Math.sign(ty - y);
      if (diagonal) alongX = !alongX;
      cells.push(at(x, y));
    }
  }
  apply(game.editor.planNet(cells, type), `trasa ${points.join(' -> ')}`);
}
const road = (...points) => line(NET.ROAD, ...points);
const rail = (...points) => line(NET.RAIL, ...points);
const put = (key, x, y) => apply(game.editor.planBuilding(x, y, key), `${key} ${x},${y}`);
const free = (x, y) => city.isBuildable(at(x, y)) && !city.zone[at(x, y)];
// strefa na wolnych polach prostokąta (parki i budynki postawione wcześniej zostają)
const zone = (z, x0, y0, x1, y1) => {
  const cells = rect(x0, y0, x1, y1).filter(([x, y]) => free(x, y)).map(([x, y]) => at(x, y));
  apply(game.editor.planZone(cells, z), `strefa ${x0},${y0}`);
};
const trees = (x0, y0, x1, y1, chance = 1) => {
  const cells = rect(x0, y0, x1, y1).filter(([x, y]) => free(x, y) && rng.chance(chance)).map(([x, y]) => at(x, y));
  apply(game.editor.planTrees(cells, rng), `drzewa ${x0},${y0}`);
};

// ---------- teren ----------

const riverTop = (x) => Math.round(37.5 + 1.5 * Math.sin(x / 7) - Math.max(0, (x - 46) * 0.3));

function terrain() {
  const water = (x, y) => {
    if (city.inBounds(x, y)) city.terrain[at(x, y)] = TERRAIN.WATER;
  };
  for (let x = 0; x < SIZE; x++) for (let k = 0; k < 4; k++) water(x, riverTop(x) + k);
  // jezioro na północnym zachodzie
  for (const [x, y] of rect(5, 4, 17, 15)) if (Math.hypot((x - 11) / 1.25, y - 9) < 3.4) water(x, y);
}

function forests() {
  const noise = valueNoise(SIZE, rng, 6);
  for (const [x, y] of rect(0, 0, SIZE - 1, SIZE - 1)) {
    if (!free(x, y)) continue;
    const edge = Math.max(Math.abs(x - SIZE / 2), Math.abs(y - SIZE / 2)) / (SIZE / 2);
    const n = noise(x, y) * 0.7 + edge * 0.45;
    if (rng.chance(n > 0.68 ? 0.85 : n > 0.5 ? 0.14 : 0.03)) trees(x, y, x, y);
  }
}

// ---------- plan miasta ----------

function planCity() {
  // śródmieście: siatka ulic nad rzeką
  for (const x of [20, 26, 38, 44]) road([x, 15], [x, 33]);
  for (const y of [15, 21, 27, 33]) road([20, y], [44, y]);
  // aleja przez całe miasto, z mostem
  road([32, 7], [32, 57]);
  // północne osiedle
  road([26, 15], [26, 9], [38, 9], [38, 15]);
  // zachód: ulica łukiem wokół jeziora
  road([20, 15], [16, 15], [9, 22], [9, 27], [20, 27]);
  road([14, 21], [20, 21]);
  road([14, 21], [14, 33], [20, 33]);
  // południe: domki za rzeką, drugi most
  road([14, 33], [14, 51], [38, 51], [38, 45], [14, 45]);
  for (const x of [20, 26]) road([x, 45], [x, 57]);
  road([20, 57], [32, 57]);
  // wschód: lotnisko, osiedle i droga przez most do fabryk
  road([44, 15], [57, 15], [57, 57]);
  road([44, 27], [57, 27]);
  road([44, 21], [57, 21]);
  road([51, 27], [51, 15]);
  // dzielnica fabryk
  road([51, 45], [62, 45]);
  road([51, 45], [51, 57], [62, 57]);
  road([51, 51], [62, 51]);
  road([53, 45], [53, 44]);
  // droga przez las z domków do fabryk (przecina tory)
  road([38, 51], [51, 51]);
  road([38, 45], [44, 45], [44, 51]);

  // kolej: zachód - centrum - lotnisko / fabryki
  rail([5, 17], [5, 28], [11, 34], [47, 34]);
  rail([47, 11], [47, 53]);
  // dworce przy samych torach i przy drodze (stąd mają prąd)
  put('station', 6, 24);
  road([9, 24], [7, 24]);
  put('station', 33, 35);
  put('station', 48, 12);
  road([48, 15], [48, 13]);
  put('station', 48, 48);
  road([51, 48], [49, 48]);

  // prąd
  put('coal_plant', 58, 58);
  put('coal_plant', 53, 58);
  road([38, 9], [42, 9], [42, 3]);
  for (const y of [3, 6]) for (const x of [40, 43]) put('solar', x, y);
  for (const [x, y] of [[34, 5], [30, 5], [28, 7], [36, 7], [46, 7], [46, 4]]) put('wind', x, y);

  // centrum: park nad rzeką, stadion, urzędy
  put('playground', 27, 28);
  for (const [x, y] of [[30, 28], [31, 30], [28, 31], [30, 32]]) put('park', x, y);
  trees(27, 28, 31, 32, 0.45);
  put('stadium', 41, 30);
  trees(39, 28, 43, 32, 0.5);
  put('hospital', 42, 22);
  put('school', 21, 25);
  put('police', 36, 19);
  put('fire', 27, 19);
  // zieleń między biurowcami: bez niej wartość terenu nie wystarcza na wieżowce
  for (const [x, y] of [[35, 24], [33, 26], [37, 22], [29, 24], [27, 26], [31, 22], [33, 31], [37, 29]]) put('park', x, y);
  put('park', 23, 18);
  put('park', 35, 30);
  put('park', 41, 18);
  for (const x of [22, 24, 29, 35, 37]) put('park', x, 35);
  zone(C, 27, 22, 31, 26);
  zone(C, 33, 22, 37, 26);
  zone(C, 33, 28, 37, 32);
  zone(R, 39, 22, 43, 26);
  zone(R, 21, 22, 25, 26);
  zone(R, 21, 16, 25, 20);
  zone(R, 27, 16, 31, 20);
  zone(R, 33, 16, 37, 20);
  zone(R, 39, 16, 43, 20);
  zone(C, 21, 28, 25, 29);
  zone(R, 21, 30, 25, 32);

  // północ i zachód: niższa zabudowa z zielenią
  put('playground', 29, 11);
  put('park', 35, 12);
  zone(R, 27, 10, 28, 14);
  zone(R, 29, 13, 31, 14);
  zone(R, 33, 10, 34, 14);
  zone(R, 36, 10, 37, 14);
  zone(C, 35, 14, 35, 14);
  put('park', 17, 18);
  put('park', 12, 24);
  zone(R, 15, 18, 19, 20);
  zone(R, 15, 22, 19, 23);
  zone(R, 15, 25, 19, 26);
  zone(R, 10, 22, 11, 26);
  zone(C, 12, 26, 13, 26);
  zone(R, 15, 28, 16, 32);
  zone(C, 18, 28, 19, 32);

  // domki za rzeką
  put('school', 27, 46);
  put('playground', 22, 47);
  put('fire', 36, 52);
  for (const [x, y] of [[17, 48], [35, 48], [23, 54], [29, 54]]) put('park', x, y);
  zone(R, 15, 46, 16, 50);
  zone(R, 18, 46, 19, 50);
  zone(R, 21, 49, 25, 50);
  zone(R, 21, 46, 21, 48);
  zone(R, 24, 46, 25, 48);
  zone(C, 29, 46, 31, 47);
  zone(R, 27, 48, 31, 50);
  zone(C, 33, 46, 34, 47);
  zone(R, 36, 46, 37, 50);
  zone(R, 33, 49, 34, 50);
  // centrum handlowe na skraju osiedla
  for (const [x, y] of [[41, 48], [39, 50], [43, 46]]) put('park', x, y);
  zone(C, 39, 46, 43, 50);
  zone(R, 21, 52, 25, 53);
  zone(R, 27, 52, 31, 53);
  zone(R, 21, 55, 22, 56);
  zone(R, 27, 55, 28, 56);

  // wschód
  put('airport', 52, 11);
  put('police', 52, 25);
  put('park', 54, 18);
  put('park', 54, 23);
  zone(C, 48, 16, 50, 17);
  zone(R, 52, 16, 56, 20);
  zone(R, 52, 22, 56, 24);
  zone(C, 54, 25, 56, 26);
  zone(R, 48, 23, 50, 26);
  zone(R, 58, 16, 59, 26);

  // fabryki z portem
  put('port', 53, 41);
  put('fire', 49, 55);
  for (const [x, y] of [[54, 48], [60, 48], [54, 54], [60, 54]]) put('park', x, y);
  zone(I, 51, 58, 52, 60);
  zone(I, 56, 58, 57, 60);
  zone(I, 61, 58, 62, 60);
  zone(I, 52, 46, 56, 50);
  zone(I, 58, 46, 62, 50);
  zone(I, 52, 52, 56, 56);
  zone(I, 58, 52, 62, 56);

  // zieleń nad wodą i pas lasu między domkami a fabrykami
  for (let x = 0; x < SIZE; x++) {
    trees(x, riverTop(x) - 1, x, riverTop(x) - 1, 0.35);
    trees(x, riverTop(x) + 4, x, riverTop(x) + 5, 0.4);
  }
  trees(39, 52, 46, 58, 0.55);
  trees(44, 42, 46, 50, 0.7);
}

// ---------- budowa i rozwój ----------

game.load({ city, seed: SEED, money: 20000, taxRate: 7, year: 1, month: 0, taskIndex: TASKS.length, name: 'demo' });
terrain();
planCity();
forests();
for (let m = 0; m < MONTHS; m++) game.sim.step();
game.sim.refresh();
const faults = [];
for (const [x, y] of rect(0, 0, SIZE - 1, SIZE - 1)) {
  const i = at(x, y);
  const def = BUILDINGS[city.bld[i]];
  if ((city.zone[i] || (def && def.use)) && !city.powered[i]) faults.push(`${x},${y} bez prądu`);
  if (city.zone[i] && !city.access[i]) faults.push(`${x},${y} bez dojazdu`);
}
if (faults.length) throw new Error(faults.join('; '));
game.milestone = MILESTONES.filter((m) => game.population() >= m.pop).length;

const { savedAt, ...data } = serialize(game);
const file = new URL('../src/config/demoCity.js', import.meta.url);
writeFileSync(file, `// Miasto pokazowe. Plik generowany przez tools/make_demo.mjs - nie edytować ręcznie.\nexport default ${JSON.stringify(data, null, 2)};\n`);

if (process.argv.includes('--map')) {
  const letters = [' ', 'P', 'F', 'S', 'H', 'p', 'b', 'w', 's', 'E', 'O', 'M', 'L', 'D'];
  for (let y = 0; y < SIZE; y++) {
    let row = '';
    for (let x = 0; x < SIZE; x++) {
      const i = at(x, y);
      const n = city.net[i];
      if (n) row += n & 1 ? (n & 2 ? '+' : city.isWater(i) ? '|' : '.') : '#';
      else if (city.anchor[i] >= 0) row += letters[city.bld[city.anchor[i]]];
      else if (city.zone[i]) row += ['', '_123', '_456', '_789'][city.zone[i]][city.level[i]];
      else row += city.isWater(i) ? '~' : city.tree[i] ? '^' : ' ';
    }
    console.log(String(y).padStart(2), row);
  }
  const levels = [1, 2, 3].map((z) => [0, 1, 2, 3].map((l) => city.zone.filter((v, i) => v === z && city.level[i] === l).length));
  console.log({ pop: game.population(), stats: game.stats, power: game.power, demand: game.demand, levels, year: game.year, bytes: JSON.stringify(data).length });
}
