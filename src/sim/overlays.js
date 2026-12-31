import { NET, ZONE } from '../config/constants.js';
import { BUILDINGS } from '../config/buildings.js';
import { ZONE_POLLUTION } from '../config/zones.js';
import { clamp } from '../core/util.js';
import { forEachStationCell } from './rail.js';

/**
 * Mapy wpływu liczone raz na miesiąc: zanieczyszczenie, zasięg policji/straży, przestępczość, wartość terenu.
 * waterDist – wynik computeWaterDistance (przeliczany tylko przy zmianach terenu), rail – wynik computeRail.
 */
export function computeOverlays(c, waterDist, problemsOn, rail) {
  const n = c.w * c.h;
  const src = new Float32Array(n);
  const value = new Float32Array(n);
  c.policeCov.fill(0);
  c.fireCov.fill(0);

  for (let i = 0; i < n; i++) {
    if (c.zone[i] && c.level[i]) src[i] += ZONE_POLLUTION[c.zone[i]][c.level[i]];
    if (c.net[i] & NET.ROAD) src[i] += c.railCov[i] ? 1 : 2; // przy dworcu mniej aut
    if (c.tree[i]) {
      src[i] -= 5;
      value[i] += 6;
    }
    const def = c.bld[i] ? BUILDINGS[c.bld[i]] : null;
    if (!def) continue;
    const x = i % c.w;
    const y = (i - x) / c.w;
    const cx = x + (def.size - 1) / 2;
    const cy = y + (def.size - 1) / 2;
    if (def.pollution) {
      const per = def.pollution / (def.size * def.size);
      for (let dy = 0; dy < def.size; dy++) for (let dx = 0; dx < def.size; dx++) src[c.idx(x + dx, y + dy)] += per;
    }
    const working = c.powered[i] || !def.use;
    if (working && def.police) stamp(c, c.policeCov, cx, cy, def.police, 255);
    if (working && def.fire) stamp(c, c.fireCov, cx, cy, def.fire, 255);
    if (def.value) stampAdd(c, value, cx, cy, def.value[1], def.value[0]);
  }

  // działający dworzec podnosi wartość terenu wokół siebie
  if (rail) forEachStationCell(c, rail, (i, k) => (value[i] += 30 * k));

  blur(c, src, 2);
  for (let i = 0; i < n; i++) c.pollution[i] = clamp(Math.round(src[i] * 3), 0, 255);

  for (let i = 0; i < n; i++) {
    let lv = 90 + value[i];
    const wd = waterDist[i];
    if (wd > 0 && wd <= 4) lv += (5 - wd) * 10;
    lv -= c.pollution[i] * 0.6;
    if (problemsOn) {
      const density = c.zone[i] === ZONE.R || c.zone[i] === ZONE.C ? c.level[i] : 0;
      const crime = density * 45 + (lv < 80 ? 40 : 0) - c.policeCov[i] * 0.6;
      c.crime[i] = clamp(Math.round(crime), 0, 255);
      lv -= c.crime[i] * 0.25;
    } else {
      c.crime[i] = 0;
    }
    c.landValue[i] = clamp(Math.round(lv), 0, 255);
  }
}

function stamp(c, layer, cx, cy, r, strength) {
  const r2 = r * r;
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(c.h - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(c.w - 1, Math.ceil(cx + r)); x++) {
      const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d2 > r2) continue;
      const v = Math.round(strength * (1 - (d2 / r2) * 0.5));
      const i = c.idx(x, y);
      if (layer[i] < v) layer[i] = v;
    }
  }
}

function stampAdd(c, layer, cx, cy, r, strength) {
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(c.h - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(c.w - 1, Math.ceil(cx + r)); x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r) layer[c.idx(x, y)] += strength * (1 - d / (r + 1));
    }
  }
}

// rozmycie pudełkowe 3x3 powtarzane `passes` razy
function blur(c, a, passes) {
  const tmp = new Float32Array(a.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < c.h; y++) {
      for (let x = 0; x < c.w; x++) {
        let sum = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= c.h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= c.w) continue;
            sum += a[yy * c.w + xx];
            cnt++;
          }
        }
        tmp[y * c.w + x] = sum / cnt;
      }
    }
    a.set(tmp);
  }
}
