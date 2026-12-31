import { NET, TERRAIN } from '../config/constants.js';
import { forEachStationCell } from './rail.js';

const ACCESS_RANGE = 3;

// access[i] = 1, jeśli pole jest najwyżej 3 pola od drogi (dojazd dla stref)
// albo w zasięgu działającego dworca (rail – wynik computeRail; same tory dojazdu nie dają).
export function computeAccess(c, rail) {
  const n = c.w * c.h;
  const dist = new Uint8Array(n).fill(255);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    if (c.net[i] & NET.ROAD) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++];
    const d = dist[i];
    if (d >= ACCESS_RANGE) continue;
    const x = i % c.w;
    const y = (i - x) / c.w;
    if (x > 0) visit(i - 1);
    if (x < c.w - 1) visit(i + 1);
    if (y > 0) visit(i - c.w);
    if (y < c.h - 1) visit(i + c.w);
    function visit(j) {
      if (dist[j] > d + 1) {
        dist[j] = d + 1;
        queue[tail++] = j;
      }
    }
  }
  for (let i = 0; i < n; i++) c.access[i] = dist[i] <= ACCESS_RANGE ? 1 : 0;
  if (rail) forEachStationCell(c, rail, (i) => (c.access[i] = 1));
}

// Odległość od wody (0..4) – woda podnosi wartość terenu.
export function computeWaterDistance(c) {
  const n = c.w * c.h;
  const dist = new Uint8Array(n).fill(9);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    if (c.terrain[i] === TERRAIN.WATER) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++];
    const d = dist[i];
    if (d >= 4) continue;
    const x = i % c.w;
    const y = (i - x) / c.w;
    const nb = [x > 0 ? i - 1 : -1, x < c.w - 1 ? i + 1 : -1, y > 0 ? i - c.w : -1, y < c.h - 1 ? i + c.w : -1];
    for (let k = 0; k < 4; k++) {
      const j = nb[k];
      if (j >= 0 && dist[j] > d + 1) {
        dist[j] = d + 1;
        queue[tail++] = j;
      }
    }
  }
  return dist;
}
