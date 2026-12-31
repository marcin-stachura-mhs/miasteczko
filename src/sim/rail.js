import { NET, DIRS } from '../config/constants.js';
import { BUILDINGS } from '../config/buildings.js';

export const STATION_RANGE = 7; // zasięg działającego dworca (pola od środka)

/**
 * Sieć kolejowa: dworce, spójne kawałki torów i to, które dworce działają.
 * Dworzec działa, gdy tory przy nim łączą się z torami przy innym dworcu.
 * Wynik (nie jest zapisywany – zawsze da się go policzyć z mapy):
 *   { stations: [{ anchor, x, y, size, rails: [i...], comp, active }], comp: Int32Array, active }
 */
export function computeRail(c) {
  const n = c.w * c.h;
  const comp = new Int32Array(n).fill(-1);
  const queue = new Int32Array(n);
  let comps = 0;
  for (let s = 0; s < n; s++) {
    if (comp[s] >= 0 || !(c.net[s] & NET.RAIL)) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = s;
    comp[s] = comps;
    while (head < tail) {
      const i = queue[head++];
      const x = i % c.w;
      const y = (i - x) / c.w;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d].dx;
        const ny = y + DIRS[d].dy;
        if (!c.inBounds(nx, ny)) continue;
        const j = c.idx(nx, ny);
        if (comp[j] < 0 && c.net[j] & NET.RAIL) {
          comp[j] = comps;
          queue[tail++] = j;
        }
      }
    }
    comps++;
  }

  const stations = [];
  for (let i = 0; i < n; i++) {
    const def = c.bld[i] ? BUILDINGS[c.bld[i]] : null;
    if (!def || !def.station) continue;
    const x = i % c.w;
    const y = (i - x) / c.w;
    stations.push({ anchor: i, x, y, size: def.size, rails: stationRails(c, x, y, def.size), comp: -1, active: false });
  }
  // ile dworców dotyka każdego kawałka torów
  const perComp = new Int32Array(comps);
  for (const st of stations) {
    const seen = {};
    for (const r of st.rails) {
      if (seen[comp[r]]) continue;
      seen[comp[r]] = true;
      perComp[comp[r]]++;
    }
  }
  let active = 0;
  for (const st of stations) {
    for (const r of st.rails) {
      if (perComp[comp[r]] >= 2) {
        st.active = true;
        st.comp = comp[r];
        break;
      }
    }
    if (st.active) active++;
  }
  return { stations, comp, active };
}

// pola torów stykające się bokiem z działką dworca
function stationRails(c, x, y, size) {
  const out = [];
  for (let k = 0; k < size; k++) {
    const around = [
      [x + k, y - 1],
      [x + k, y + size],
      [x - 1, y + k],
      [x + size, y + k],
    ];
    for (const [ax, ay] of around) {
      if (!c.inBounds(ax, ay)) continue;
      const j = c.idx(ax, ay);
      if (c.net[j] & NET.RAIL) out.push(j);
    }
  }
  return out;
}

/** Najkrótsza droga po torach z dowolnego pola `from` do dowolnego pola `to` (lista indeksów) albo null. */
export function railPath(c, from, to) {
  const n = c.w * c.h;
  const prev = new Int32Array(n).fill(-2);
  const goal = {};
  for (const t of to) goal[t] = true;
  const queue = [];
  for (const f of from) {
    if (prev[f] !== -2) continue;
    prev[f] = -1;
    queue.push(f);
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    if (goal[i]) {
      const path = [];
      for (let k = i; k !== -1; k = prev[k]) path.push(k);
      return path.reverse();
    }
    const x = i % c.w;
    const y = (i - x) / c.w;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d].dx;
      const ny = y + DIRS[d].dy;
      if (!c.inBounds(nx, ny)) continue;
      const j = c.idx(nx, ny);
      if (prev[j] === -2 && c.net[j] & NET.RAIL) {
        prev[j] = i;
        queue.push(j);
      }
    }
  }
  return null;
}

/** Pola w zasięgu działających dworców: wywołuje fn(i, siła 0..1). */
export function forEachStationCell(c, rail, fn) {
  for (const st of rail.stations) {
    if (!st.active) continue;
    const cx = st.x + (st.size - 1) / 2;
    const cy = st.y + (st.size - 1) / 2;
    const r = STATION_RANGE;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(c.h - 1, Math.ceil(cy + r)); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(c.w - 1, Math.ceil(cx + r)); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r) fn(c.idx(x, y), 1 - d / (r + 1));
      }
    }
  }
}
