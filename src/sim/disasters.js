import { BUILDINGS } from '../config/buildings.js';

const FIRE_BURN_MONTHS = 5;

/**
 * Pożary (zawsze się rozprzestrzeniają, gdy już wybuchną) i tornada (tylko z włączonymi katastrofami).
 * Straż pożarna w zasięgu szybko gasi ogień.
 */
export class Disasters {
  constructor(game) {
    this.game = game;
    this.tornado = null; // { path: [[x,y]...], t, hit }
  }

  monthly(rng) {
    const { city: c, settings } = this.game;
    const n = c.w * c.h;
    let changed = false;
    if (settings.disasters) {
      // samozapłon
      for (let k = 0; k < 3; k++) {
        const i = rng.int(n);
        if (flammable(c, i) && rng.chance(0.06 * (1 - c.fireCov[i] / 255))) {
          c.fire[i] = 1;
          changed = true;
          this.game.events.emit('disaster', { type: 'fire', i });
        }
      }
      if (!this.tornado && rng.chance(1 / 240)) this.startTornado(rng);
    }
    // rozwój istniejących pożarów
    const burning = [];
    for (let i = 0; i < n; i++) if (c.fire[i]) burning.push(i);
    for (const i of burning) {
      changed = true;
      if (c.fireCov[i] > 40 && rng.chance(0.25 + c.fireCov[i] / 400)) {
        c.fire[i] = 0;
        continue;
      }
      c.fire[i]++;
      const x = i % c.w;
      const y = (i - x) / c.w;
      const nb = [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ];
      for (const [nx, ny] of nb) {
        if (!c.inBounds(nx, ny)) continue;
        const j = c.idx(nx, ny);
        if (!c.fire[j] && flammable(c, j) && rng.chance(0.18 * (1 - c.fireCov[j] / 255))) c.fire[j] = 1;
      }
      if (c.fire[i] > FIRE_BURN_MONTHS) destroy(c, i);
    }
    if (changed) c.touch(true);
  }

  startTornado(rng) {
    const c = this.game.city;
    let x = rng.int(c.w);
    let y = rng.int(c.h);
    const path = [];
    let dx = rng.chance(0.5) ? 1 : -1;
    let dy = rng.chance(0.5) ? 1 : -1;
    for (let k = 0; k < 18; k++) {
      path.push([x, y]);
      if (rng.chance(0.5)) x += dx;
      else y += dy;
      if (rng.chance(0.15)) dx = -dx;
      x = Math.max(0, Math.min(c.w - 1, x));
      y = Math.max(0, Math.min(c.h - 1, y));
    }
    this.tornado = { path, t: 0, hit: -1 };
    this.game.events.emit('disaster', { type: 'tornado', x: path[0][0], y: path[0][1] });
  }

  // animacja tornada w czasie rzeczywistym; niszczy pola, przez które przechodzi
  update(dt) {
    const t = this.tornado;
    if (!t) return;
    if (this.game.speed === 0) return;
    t.t += dt * 1.6;
    const step = Math.floor(t.t);
    if (step >= t.path.length) {
      this.tornado = null;
      return;
    }
    if (step !== t.hit) {
      t.hit = step;
      const c = this.game.city;
      const [x, y] = t.path[step];
      const i = c.idx(x, y);
      if (c.level[i] || c.anchor[i] >= 0 || c.net[i] || c.tree[i]) {
        destroy(c, i);
        c.touch(true);
      }
    }
  }

  position() {
    const t = this.tornado;
    if (!t) return null;
    const k = Math.min(t.path.length - 1, Math.floor(t.t));
    const k2 = Math.min(t.path.length - 1, k + 1);
    const f = t.t - Math.floor(t.t);
    return {
      x: t.path[k][0] + (t.path[k2][0] - t.path[k][0]) * f,
      y: t.path[k][1] + (t.path[k2][1] - t.path[k][1]) * f,
    };
  }
}

function flammable(c, i) {
  return c.level[i] > 0 || c.anchor[i] >= 0 || c.tree[i] > 0;
}

// Zamienia pole (lub cały budynek) w gruz. Strefa zostaje – po uprzątnięciu znowu urośnie.
function destroy(c, i) {
  const a = c.anchor[i];
  if (a >= 0) {
    const def = BUILDINGS[c.bld[a]];
    const ax = a % c.w;
    const ay = (a - ax) / c.w;
    c.bld[a] = 0;
    for (let dy = 0; dy < def.size; dy++) {
      for (let dx = 0; dx < def.size; dx++) {
        const j = c.idx(ax + dx, ay + dy);
        c.anchor[j] = -1;
        c.fire[j] = 0;
        c.rubble[j] = 1;
      }
    }
    return;
  }
  c.fire[i] = 0;
  c.level[i] = 0;
  c.tree[i] = 0;
  c.net[i] = 0;
  if (!c.isWater(i)) c.rubble[i] = 1;
}
