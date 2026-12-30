import { TILE_W, TILE_H, NET, TERRAIN } from '../config/constants.js';
import { BUILDINGS } from '../config/buildings.js';
import { zoneSprite } from '../config/zones.js';
import { createGL, uploadTexture, QuadBuffer, packColor, WHITE } from './gl.js';
import { hash2 } from '../core/rng.js';
import { Traffic } from './traffic.js';

const HW = TILE_W / 2;
const HH = TILE_H / 2;
const TREE_SPRITES = ['tree_a', 'tree_b', 'tree_c'];

const OK_COLOR = packColor(0.3, 1, 0.45, 0.5);
const BAD_COLOR = packColor(1, 0.25, 0.2, 0.55);
const GHOST_OK = packColor(1, 1, 1, 0.75);
const GHOST_BAD = packColor(1, 0.5, 0.5, 0.6);
const CURSOR_COLOR = packColor(1, 1, 1, 0.35);

/**
 * Rysuje miasto w 3 warstwach:
 *  ground  – statyczna siatka: teren, drogi, strefy (przebudowa tylko po zmianie mapy/obrotu)
 *  dynamic – auta (pod budynkami, żeby budynki je zasłaniały)
 *  objects – statyczna: budynki i drzewa posortowane od tyłu do przodu
 *  overlay – co klatkę: ogień, ikony braku prądu, podgląd narzędzia, iskierki
 */
export class Renderer {
  constructor(canvas, game, camera, atlas) {
    this.canvas = canvas;
    this.game = game;
    this.camera = camera;
    this.atlas = atlas;
    this.sprites = atlas.sprites;
    this.ctx = createGL(canvas);
    this.gl = this.ctx.gl;
    this.texture = uploadTexture(this.gl, atlas.canvas);
    this.ground = new QuadBuffer(this.ctx, 8192, false);
    this.objects = new QuadBuffer(this.ctx, 4096, false);
    this.cars = new QuadBuffer(this.ctx, 256, true);
    this.overlay = new QuadBuffer(this.ctx, 1024, true);
    this.builtVersion = -1;
    this.builtRot = -1;
    this.builtCity = null;
    this.preview = null; // { cells:[{i,ok}], ghost:{name,x,y,size,ok} }
    this.cursor = null;
    this.warnings = []; // [{i, icon}]
    this.effects = []; // iskierki
    this.time = 0;
    this.pixelRatio = 1;
    this.traffic = new Traffic(game, camera);
    this.clear = [0.42, 0.72, 0.33];
  }

  resize(cssW, cssH, pixelRatio) {
    this.pixelRatio = pixelRatio;
    this.canvas.width = Math.round(cssW * pixelRatio);
    this.canvas.height = Math.round(cssH * pixelRatio);
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.camera.setViewport(cssW, cssH);
  }

  invalidate() {
    this.builtVersion = -1;
  }

  // ---------- statyczne warstwy ----------

  rebuild() {
    const c = this.game.city;
    const cam = this.camera;
    const S = this.sprites;
    const g = this.ground;
    g.reset();
    const objs = [];
    const [rw, rh] = cam.rotDims();

    for (let ry = 0; ry < rh; ry++) {
      for (let rx = 0; rx < rw; rx++) {
        const [x, y] = cam.fromRot(rx, ry);
        const i = c.idx(x, y);
        const sx = (rx - ry) * HW - HW;
        const sy = (rx + ry) * HH;
        const net = c.net[i];

        // teren
        if (c.terrain[i] === TERRAIN.WATER) {
          tile(g, S['water_' + this.rotMask(c.waterMask(x, y))], sx, sy);
        } else if (c.rubble[i]) {
          tile(g, S.rubble, sx, sy);
        } else if (c.zone[i] && c.anchor[i] < 0) {
          tile(g, S['zone_' + c.zone[i]], sx, sy);
        } else {
          tile(g, S['grass_' + (hash2(x, y) % 3)], sx, sy);
        }

        // sieci
        const water = c.terrain[i] === TERRAIN.WATER;
        if (net & NET.ROAD) tile(g, S[(water ? 'bridge_' : 'road_') + this.rotMask(c.netMask(x, y, NET.ROAD))], sx, sy);
        if (net & NET.RAIL) tile(g, S['rail_' + this.rotMask(c.netMask(x, y, NET.RAIL))], sx, sy);

        // obiekty (sortowane później)
        if (c.bld[i]) {
          const def = BUILDINGS[c.bld[i]];
          objs.push(this.buildingObject(def.key, x, y, def.size));
        } else if (c.zone[i] && c.level[i] && c.anchor[i] < 0) {
          objs.push(this.cellObject(zoneSprite(c.zone[i], c.level[i], c.variant[i]), rx, ry, hash2(x, y) & 1));
        } else if (c.tree[i] && !net) {
          objs.push(this.cellObject(TREE_SPRITES[(c.tree[i] - 1) % 3], rx, ry, hash2(y, x) & 1));
        }
      }
    }
    // linie energetyczne na wierzchu dróg (słupy wystają ponad teren)
    for (let ry = 0; ry < rh; ry++) {
      for (let rx = 0; rx < rw; rx++) {
        const [x, y] = cam.fromRot(rx, ry);
        const i = c.idx(x, y);
        if (!(c.net[i] & NET.WIRE)) continue;
        const s = S['wire_' + this.rotMask(c.netMask(x, y, NET.WIRE))];
        g.sprite(s, (rx - ry) * HW - HW, (rx + ry) * HH - s.oy, s.w, s.h);
      }
    }
    g.upload();

    objs.sort((a, b) => a.key - b.key);
    const o = this.objects;
    o.reset();
    for (const ob of objs) {
      const s = S[ob.name];
      if (!s) continue;
      o.sprite(s, ob.x, ob.y, s.w, s.h, WHITE, ob.flip);
    }
    o.upload();

    this.builtVersion = c.version;
    this.builtRot = cam.rot;
    this.builtCity = c;
  }

  rotMask(m) {
    const r = this.camera.rot;
    return ((m << r) | (m >> (4 - r))) & 15;
  }

  // obiekt 1x1: dolny wierzchołek sprite'a = dolny wierzchołek rombu
  cellObject(name, rx, ry, flipSeed) {
    const s = this.sprites[name];
    const flip = (this.camera.rot % 2 === 1) !== !!flipSeed;
    return {
      name,
      key: (rx + ry) * 2,
      x: (rx - ry) * HW - s.w / 2,
      y: (rx + ry) * HH + TILE_H - s.h,
      flip,
    };
  }

  buildingObject(name, x, y, size) {
    const cam = this.camera;
    const s = this.sprites[name];
    // narożniki podstawy w obróconym układzie
    const a = cam.toRot(x, y);
    const b = cam.toRot(x + size - 1, y + size - 1);
    const rx0 = Math.min(a[0], b[0]);
    const rx1 = Math.max(a[0], b[0]);
    const ry0 = Math.min(a[1], b[1]);
    const ry1 = Math.max(a[1], b[1]);
    const bottomX = (rx1 - ry1) * HW;
    const bottomY = (rx1 + ry1) * HH + TILE_H;
    return {
      name,
      key: rx0 + rx1 + ry0 + ry1,
      x: bottomX - s.w / 2,
      y: bottomY - s.h,
      flip: cam.rot % 2 === 1,
    };
  }

  // ---------- klatka ----------

  frame(dt) {
    this.time += dt;
    const c = this.game.city;
    if (!c) return;
    if (c.version !== this.builtVersion || this.camera.rot !== this.builtRot || c !== this.builtCity) this.rebuild();

    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(this.clear[0], this.clear[1], this.clear[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4fv(this.ctx.loc.view, this.camera.viewUniform());
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);

    this.ground.draw();
    this.traffic.update(dt);
    this.cars.reset();
    this.traffic.draw(this.cars, this.sprites);
    this.cars.upload();
    this.cars.draw();
    this.objects.draw();
    this.buildOverlay();
    this.overlay.upload();
    this.overlay.draw();
  }

  buildOverlay() {
    const c = this.game.city;
    const cam = this.camera;
    const S = this.sprites;
    const o = this.overlay;
    o.reset();

    // ogień
    const frame = Math.floor(this.time * 8) % 4;
    const fire = S['fire_' + frame];
    const n = c.w * c.h;
    for (let i = 0; i < n; i++) {
      if (!c.fire[i]) continue;
      const x = i % c.w;
      const y = (i - x) / c.w;
      const [rx, ry] = cam.toRot(x, y);
      o.sprite(fire, (rx - ry) * HW - HW, (rx + ry) * HH - fire.oy, fire.w, fire.h);
    }

    // ikony problemów (mrugają)
    if (Math.floor(this.time * 2) % 2 === 0) {
      for (const wv of this.warnings) {
        const x = wv.i % c.w;
        const y = (wv.i - x) / c.w;
        const s = S[wv.icon];
        const p = cam.worldToScreen(x + wv.size / 2, y + wv.size / 2);
        const size = 18;
        o.sprite(s, p[0] - size / 2, p[1] - wv.h - size, size, size);
      }
    }

    // tornado
    const tp = this.game.sim.disasters.position();
    if (tp) {
      const s = S.tornado;
      const p = cam.worldToScreen(tp.x + 0.5, tp.y + 0.5);
      const wob = Math.sin(this.time * 20) * 3;
      o.sprite(s, p[0] - s.w / 2 + wob, p[1] - s.h + 6, s.w, s.h, packColor(1, 1, 1, 0.9));
    }

    // podgląd narzędzia
    const pv = this.preview;
    if (pv) {
      for (const cell of pv.cells) {
        const x = cell.i % c.w;
        const y = (cell.i - x) / c.w;
        const [rx, ry] = cam.toRot(x, y);
        o.sprite(S.hl, (rx - ry) * HW - HW, (rx + ry) * HH, TILE_W, TILE_H, cell.ok ? OK_COLOR : BAD_COLOR);
      }
      if (pv.ghost) {
        const gh = pv.ghost;
        const ob = this.buildingObject(gh.name, gh.x, gh.y, gh.size);
        const s = S[gh.name];
        o.sprite(s, ob.x, ob.y, s.w, s.h, gh.ok ? GHOST_OK : GHOST_BAD, ob.flip);
      }
    } else if (this.cursor) {
      const [rx, ry] = cam.toRot(this.cursor[0], this.cursor[1]);
      o.sprite(S.hl, (rx - ry) * HW - HW, (rx + ry) * HH, TILE_W, TILE_H, CURSOR_COLOR);
    }

    // iskierki rozwoju
    const sp = S.sparkle;
    for (let k = this.effects.length - 1; k >= 0; k--) {
      const e = this.effects[k];
      e.t += 1 / 60;
      if (e.t > 1) {
        this.effects.splice(k, 1);
        continue;
      }
      const p = cam.worldToScreen(e.x + 0.5, e.y + 0.5);
      const a = 1 - e.t;
      const size = 10 + e.t * 10;
      o.sprite(sp, p[0] - size / 2 + e.dx * e.t, p[1] - 20 - e.t * 40, size, size, packColor(1, 1, 1, a));
    }
  }

  addSparkles(cells) {
    const c = this.game.city;
    for (let k = 0; k < cells.length && this.effects.length < 60; k++) {
      const i = cells[k];
      const x = i % c.w;
      this.effects.push({ x, y: (i - x) / c.w, t: Math.random() * 0.3, dx: (Math.random() - 0.5) * 20 });
    }
  }

  /** Lista ostrzeżeń (brak prądu / dojazdu) – liczona raz na miesiąc. */
  updateWarnings() {
    const c = this.game.city;
    const list = [];
    const n = c.w * c.h;
    for (let i = 0; i < n && list.length < 300; i++) {
      if (c.zone[i] && c.anchor[i] < 0) {
        if (!c.powered[i] && (c.level[i] > 0 || c.access[i])) list.push(this.warning(i, 'icon_power', 1));
        else if (!c.access[i]) list.push(this.warning(i, 'icon_road', 1));
      } else if (c.bld[i]) {
        const def = BUILDINGS[c.bld[i]];
        if (def.use && !c.powered[i]) list.push(this.warning(i, 'icon_power', def.size));
      }
    }
    this.warnings = list;
  }

  warning(i, icon, size) {
    const c = this.game.city;
    let h = 10;
    if (size > 1) h = 40;
    else if (c.level[i] >= 3) h = 70;
    else if (c.level[i] > 0) h = 26;
    return { i, icon, size, h };
  }
}

function tile(buf, s, x, y) {
  buf.sprite(s, x, y, s.w, s.h);
}
