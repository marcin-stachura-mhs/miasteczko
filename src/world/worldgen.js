import { City } from './city.js';
import { TERRAIN } from '../config/constants.js';
import { createRng } from '../core/rng.js';

// Prosty generator terenu: rzeka, kilka jezior i lasy. Środek mapy zostaje wolny na start.
export function generateCity(size, seed) {
  const city = new City(size, size);
  const rng = createRng(seed);
  const noise = valueNoise(size, rng, 6);

  carveRiver(city, rng);
  const lakes = 1 + rng.int(3);
  for (let k = 0; k < lakes; k++) {
    blob(city, rng, 2 + rng.int(4), (i) => (city.terrain[i] = TERRAIN.WATER));
  }

  // lasy tam, gdzie szum jest wysoki
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = city.idx(x, y);
      if (city.terrain[i] !== TERRAIN.LAND) continue;
      const centerDist = Math.hypot(x - size / 2, y - size / 2) / (size / 2);
      const n = noise(x, y) * 0.8 + centerDist * 0.35;
      if (n > 0.66 && rng.chance(0.8)) city.tree[i] = 1 + rng.int(3);
      else if (n > 0.5 && rng.chance(0.1)) city.tree[i] = 1 + rng.int(3);
    }
  }
  city.touch(true);
  return city;
}

function carveRiver(city, rng) {
  const s = city.w;
  const vertical = rng.chance(0.5);
  let pos = Math.floor(s * (0.15 + rng() * 0.2)) * (rng.chance(0.5) ? 1 : -1);
  if (pos < 0) pos = s + pos;
  let width = 2 + rng.int(2);
  for (let t = 0; t < s; t++) {
    for (let k = 0; k < width; k++) {
      const a = Math.max(0, Math.min(s - 1, pos + k));
      const i = vertical ? city.idx(a, t) : city.idx(t, a);
      city.terrain[i] = TERRAIN.WATER;
    }
    // rzadkie skręty = dłuższe proste odcinki i mniej "schodków" na brzegu
    if (rng.chance(0.16)) pos += rng.chance(0.5) ? 1 : -1;
    if (rng.chance(0.1)) width = Math.max(2, Math.min(4, width + (rng.chance(0.5) ? 1 : -1)));
    pos = Math.max(1, Math.min(s - 5, pos));
  }
}

function blob(city, rng, radius, fn) {
  const s = city.w;
  // jeziora z dala od centrum
  let cx;
  let cy;
  do {
    cx = 4 + rng.int(s - 8);
    cy = 4 + rng.int(s - 8);
  } while (Math.hypot(cx - s / 2, cy - s / 2) < s * 0.22);
  for (let y = cy - radius - 1; y <= cy + radius + 1; y++) {
    for (let x = cx - radius - 1; x <= cx + radius + 1; x++) {
      if (!city.inBounds(x, y)) continue;
      const d = Math.hypot(x - cx, y - cy) + rng() * 1.2;
      if (d < radius) fn(city.idx(x, y));
    }
  }
}

// Szum wartości z interpolacją – wystarczający do rozmieszczenia lasów.
export function valueNoise(size, rng, cell) {
  const g = Math.ceil(size / cell) + 2;
  const grid = new Float32Array(g * g);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  const smooth = (t) => t * t * (3 - 2 * t);
  return function (x, y) {
    const fx = x / cell;
    const fy = y / cell;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = smooth(fx - x0);
    const ty = smooth(fy - y0);
    const v = (xx, yy) => grid[yy * g + xx];
    const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * tx;
    const b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
}
