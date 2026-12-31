import { isTurn, isDiagonalRoad } from './roadShape.js';
import { TILE_W, TILE_H, NET, TERRAIN } from '../config/constants.js';
import { BUILDINGS } from '../config/buildings.js';
import { zoneSprite } from '../config/zones.js';
import { createGL, uploadTexture, QuadBuffer, packColor, WHITE } from './gl.js';
import { hash2 } from '../core/rng.js';
import { Traffic } from './traffic.js';
import { SMOKE } from '../config/effects.js';
import { Trains } from './trains.js';
import { Ships } from './ships.js';
import { Planes } from './planes.js';

const HW = TILE_W / 2;
const HH = TILE_H / 2;
const TREE_SPRITES = ['tree_a', 'tree_b', 'tree_c'];
// budynki stojące na trawie (pod resztą rysujemy kostkę)
const GREEN_LOTS = { park: true, playground: true, wind: true, solar: true };

const OK_COLOR = packColor(0.3, 1, 0.45, 0.5);
const BAD_COLOR = packColor(1, 0.25, 0.2, 0.55);
const GHOST_OK = packColor(1, 1, 1, 0.75);
const GHOST_BAD = packColor(1, 0.5, 0.5, 0.6);
const CURSOR_COLOR = packColor(1, 1, 1, 0.35);
const ROTATE_TIME = 0.5; // s
const FADE_IN_TIME = 0.3;
const MAX_PUFFS = 160;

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
    this.trains = new Trains(game, camera);
    this.ships = new Ships(game, camera);
    this.planes = new Planes(game, camera);
    // dane zależne od stylu grafik (public/assets/classic/meta.json)
    this.meta = atlas.meta || {};
    this.styleOwn = atlas.styleOwn || {};
    this.traffic.styleCurves = !this.styleOwn['road_3'];
    if (this.meta.runway) this.planes.runway = this.meta.runway;
    if (this.meta.planeScale) this.planes.scale = this.meta.planeScale;
    if (this.meta.trainSpacing) this.trains.spacing = this.meta.trainSpacing;
    if (this.meta.trainCars) this.trains.maxCars = this.meta.trainCars;
    this.flat = new QuadBuffer(this.ctx, 8192, false); // siatka do płynnego obrotu
    this.rotAnim = null; // { dir, t, pivot }
    this.fadeIn = 1;
    this.emitters = []; // kominy: { x, y, t }
    this.puffs = [];
    this.names = [];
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

  /** Dźwięki pojazdów widocznych na ekranie (pociąg, statek, samolot). */
  setVehicleSound(fn) {
    this.trains.onSound = fn;
    this.ships.onSound = fn;
    this.planes.onSound = fn;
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
    const oldEmitters = this.emitters;
    this.emitters = [];

    // najpierw cały teren (kafle mają zakładkę poza romb), dopiero potem drogi i tory –
    // inaczej zakładka trawy z następnego pola przykrywa końcówki dróg poprzedniego
    for (let ry = 0; ry < rh; ry++) {
      for (let rx = 0; rx < rw; rx++) {
        const [x, y] = cam.fromRot(rx, ry);
        this.terrainNames(x, y, c.idx(x, y), this.names);
        for (const name of this.names) tile(g, S[name], (rx - ry) * HW - HW, (rx + ry) * HH);
      }
    }

    for (let ry = 0; ry < rh; ry++) {
      for (let rx = 0; rx < rw; rx++) {
        const [x, y] = cam.fromRot(rx, ry);
        const i = c.idx(x, y);
        const sx = (rx - ry) * HW - HW;
        const sy = (rx + ry) * HH;
        const net = c.net[i];
        // na wodzie pod drogą pomost mostu, na wierzchu barierki
        const water = c.terrain[i] === TERRAIN.WATER;
        let bridgeAxis = null;
        if (water && net & (NET.ROAD | NET.RAIL)) {
          const m = this.rotMask(c.netMask(x, y, net & NET.ROAD ? NET.ROAD : NET.RAIL));
          bridgeAxis = m & 5 ? 'b' : 'a';
          tile(g, S['bridge_deck_' + bridgeAxis], sx, sy);
        }
        this.netNames(x, y, i, this.names);
        for (let k = 0; k < this.names.length; k++) {
          // na moście styl może mieć węższą jezdnię (bez chodników zakrywających wodę)
          if (bridgeAxis && this.names[k].indexOf('road_') === 0 && S['bridge_road_' + bridgeAxis]) this.names[k] = 'bridge_road_' + bridgeAxis;
          tile(g, S[this.names[k]], sx, sy);
        }
        if (bridgeAxis) {
          const r = S['bridge_rails_' + bridgeAxis];
          g.sprite(r, sx, sy - r.oy, r.w, r.h);
        }

        // obiekty (sortowane później)
        if (c.bld[i]) {
          const def = BUILDINGS[c.bld[i]];
          const ob = this.buildingObject(def.key, x, y, def.size);
          objs.push(ob);
          if (def.supply) this.addEmitters(ob);
        } else if (c.zone[i] && c.level[i] && c.anchor[i] < 0) {
          const ob = this.cellObject(this.zoneSpriteName(c.zone[i], c.level[i], c.variant[i]), rx, ry, hash2(x, y) & 1);
          objs.push(ob);
          if (c.powered[i]) this.addEmitters(ob);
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

    // zachowaj fazę dymu istniejących kominów, żeby nie "pykały" razem po przebudowie
    for (let k = 0; k < this.emitters.length && k < oldEmitters.length; k++) this.emitters[k].t = oldEmitters[k].t;
    this.builtVersion = c.version;
    this.builtRot = cam.rot;
    this.builtCity = c;
  }

  // Płaskie warstwy pola – wspólne dla zwykłego rysowania i siatki płynnego obrotu.
  terrainNames(x, y, i, out) {
    const c = this.game.city;
    out.length = 0;
    if (c.terrain[i] === TERRAIN.WATER) {
      // woda: kafel bazowy + kawałki brzegu (krawędzie, zatoczki, cypelki)
      out.push('water_' + (hash2(x, y) & 1));
      const m8 = c.waterMask8(x, y);
      const edges = this.rotMask(m8 & 15);
      const diag = this.rotMask(m8 >> 4);
      for (let k = 0; k < 4; k++) if (!(edges & (1 << k))) out.push('shore_e' + k);
      for (let k = 0; k < 4; k++) {
        const e1 = edges & (1 << k);
        const e2 = edges & (1 << ((k + 1) % 4));
        if (!e1 && !e2) out.push('shore_i' + k);
        else if (e1 && e2 && !(diag & (1 << k))) out.push('shore_o' + k);
      }
    } else if (c.rubble[i]) out.push('rubble');
    else if (c.zone[i] && c.anchor[i] < 0) out.push((c.level[i] ? 'lot_' : 'zone_') + c.zone[i]);
    else if (c.anchor[i] >= 0 && !GREEN_LOTS[BUILDINGS[c.bld[c.anchor[i]]].key]) out.push('lot_2');
    else out.push('grass_' + (hash2(x, y) % 3));
    return out;
  }

  netNames(x, y, i, out) {
    const c = this.game.city;
    out.length = 0;
    const road = c.net[i] & NET.ROAD ? this.rotMask(c.netMask(x, y, NET.ROAD)) : -1;
    // przejazd kolejowy: styl może mieć gotową płytkę z rogatkami (xing_<maska drogi>)
    if (road >= 0 && c.net[i] & NET.RAIL && this.sprites['xing_' + road]) {
      out.push('xing_' + road);
      return out;
    }
    // ukośna droga ze schodków zakrętów (tylko grafiki rysowane kodem – styl z własnymi drogami ma swoje zakręty)
    if (road >= 0 && !this.styleOwn['road_3'] && isTurn(road) && isDiagonalRoad(c, x, y)) out.push('road_d' + road);
    else if (road >= 0) out.push('road_' + road);
    if (c.net[i] & NET.RAIL) out.push('rail_' + this.rotMask(c.netMask(x, y, NET.RAIL)));
    return out;
  }

  // wariant bez grafiki w atlasie -> pierwszy wariant poziomu (który zawsze ma zapasową wersję)
  zoneSpriteName(zone, level, variant) {
    const name = zoneSprite(zone, level, variant);
    return this.sprites[name] ? name : zoneSprite(zone, level, 0);
  }

  addEmitters(ob) {
    // kominy: ze stylu, a dla grafik domyślnych z config/effects.js
    const own = this.meta.smoke && this.meta.smoke[ob.name];
    const list = own || (this.styleOwn[ob.name] ? null : SMOKE[ob.name]);
    if (!list) return;
    const s = this.sprites[ob.name];
    for (const [fx, fy] of list) {
      this.emitters.push({ x: ob.x + (ob.flip ? 1 - fx : fx) * s.w, y: ob.y + fy * s.h, t: Math.random() * 0.6 });
    }
  }

  // ---------- płynny obrót ----------

  /** Rozpoczyna animowany obrót o 90° (dir = +1 / -1). Budynki znikają na czas obrotu. */
  startRotation(dir) {
    if (this.rotAnim || !this.game.city) return false;
    const cam = this.camera;
    this.buildFlatMesh();
    this.rotAnim = { dir, t: 0, pivot: cam.screenToRotF(cam.cx, cam.cy) };
    return true;
  }

  isRotating() {
    return !!this.rotAnim;
  }

  // każdy romb kafla nakładamy na kwadrat pola w obróconych współrzędnych – obrót w shaderze
  buildFlatMesh() {
    const c = this.game.city;
    const cam = this.camera;
    const S = this.sprites;
    const f = this.flat;
    f.reset();
    const [rw, rh] = cam.rotDims();
    const layer = (name, rx, ry) => {
      const s = S[name];
      const vh = (32 / s.h) * (s.v1 - s.v0); // kafel 64 px wysokości w sprite'cie
      const um = (s.u0 + s.u1) / 2;
      const vm = s.v0 + vh / 2;
      f.quad([rx, ry, um, s.v0], [rx + 1, ry, s.u1, vm], [rx + 1, ry + 1, um, s.v0 + vh], [rx, ry + 1, s.u0, vm]);
    };
    for (let ry = 0; ry < rh; ry++) {
      for (let rx = 0; rx < rw; rx++) {
        const [x, y] = cam.fromRot(rx, ry);
        const i = c.idx(x, y);
        for (const name of this.terrainNames(x, y, i, this.names)) layer(name, rx, ry);
        for (const name of this.netNames(x, y, i, this.names)) layer(name, rx, ry);
      }
    }
    f.upload();
  }

  rotationAngle() {
    const a = this.rotAnim;
    if (!a) return 0;
    const t = Math.min(1, a.t / ROTATE_TIME);
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // ease in-out
    return a.dir * e * (Math.PI / 2);
  }

  /** Kierunek północy świata na ekranie (do kompasu), także w trakcie obrotu. */
  northVector() {
    const r = this.camera.rot;
    // (0,-1) obrócone o r*90° -> kierunek w obróconym układzie
    let dx = [0, 1, 0, -1][r];
    let dy = [-1, 0, 1, 0][r];
    const phi = this.rotationAngle();
    if (phi) {
      const cs = Math.cos(phi);
      const sn = Math.sin(phi);
      const nx = dx * cs - dy * sn;
      dy = dx * sn + dy * cs;
      dx = nx;
    }
    return [(dx - dy) * HW, (dx + dy) * HH];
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
    const gl = this.gl;
    const P = this.ctx.programs;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(this.clear[0], this.clear[1], this.clear[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    const view = this.camera.viewUniform();

    // w trakcie obrotu: tylko płaski teren obracany w shaderze
    if (this.rotAnim) {
      const a = this.rotAnim;
      a.t += Math.max(dt, 1 / 60);
      const phi = this.rotationAngle();
      gl.useProgram(P.flat.prog);
      gl.uniform4fv(P.flat.view, view);
      gl.uniform4f(P.flat.rot, Math.cos(phi), Math.sin(phi), a.pivot[0], a.pivot[1]);
      this.flat.draw();
      if (a.t >= ROTATE_TIME) {
        this.rotAnim = null;
        this.camera.rotate(a.dir);
        this.fadeIn = 0;
      }
      return;
    }

    if (c.version !== this.builtVersion || this.camera.rot !== this.builtRot || c !== this.builtCity) this.rebuild();
    gl.useProgram(P.sprite.prog);
    gl.uniform4fv(P.sprite.view, view);
    gl.uniform1f(P.sprite.alpha, 1);
    this.ground.draw();

    // po obrocie budynki i auta pojawiają się płynnie
    if (this.fadeIn < 1) this.fadeIn = Math.min(1, this.fadeIn + dt / FADE_IN_TIME + 0.001);
    gl.uniform1f(P.sprite.alpha, this.fadeIn);
    this.traffic.update(dt);
    this.trains.update(dt);
    this.ships.update(dt);
    this.planes.update(dt);
    this.cars.reset();
    this.ships.draw(this.cars, this.sprites);
    this.traffic.draw(this.cars, this.sprites);
    this.trains.draw(this.cars, this.sprites);
    this.cars.upload();
    this.cars.draw();
    this.objects.draw();
    this.buildOverlay(dt);
    this.overlay.upload();
    this.overlay.draw();
    gl.uniform1f(P.sprite.alpha, 1);
  }

  // dym z kominów: kłęby rosną, unoszą się, znoszone przez wiatr i bledną
  updateSmoke(dt) {
    const running = this.game.speed > 0;
    if (running) {
      for (const em of this.emitters) {
        em.t -= dt;
        if (em.t <= 0 && this.puffs.length < MAX_PUFFS) {
          em.t = 0.55 + Math.random() * 0.4;
          this.puffs.push({ x: em.x, y: em.y, t: 0, life: 2.4 + Math.random(), dx: 6 + Math.random() * 6 });
        }
      }
    }
    const o = this.overlay;
    const s = this.sprites.puff;
    for (let k = this.puffs.length - 1; k >= 0; k--) {
      const p = this.puffs[k];
      p.t += dt;
      const f = p.t / p.life;
      if (f >= 1) {
        this.puffs.splice(k, 1);
        continue;
      }
      const size = 5 + f * 18;
      const a = (f < 0.15 ? f / 0.15 : 1 - (f - 0.15) / 0.85) * 0.75;
      o.sprite(s, p.x + p.dx * f - size / 2, p.y - f * 34 - size / 2, size, size, packColor(1, 1, 1, a));
    }
  }

  buildOverlay(dt) {
    const c = this.game.city;
    const cam = this.camera;
    const S = this.sprites;
    const o = this.overlay;
    o.reset();
    this.updateSmoke(dt);
    // samoloty nad dachami
    this.planes.draw(o, S);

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

    // ikony problemów: spokojnie unoszą się i pulsują (bez migania)
    for (const wv of this.warnings) {
      const x = wv.i % c.w;
      const y = (wv.i - x) / c.w;
      const s = S[wv.icon];
      const p = cam.worldToScreen(x + wv.ox, y + wv.oy);
      const t = this.time * 3 + wv.phase;
      const size = 20 + Math.sin(t) * 1.5;
      const bob = Math.sin(t * 0.8) * 3;
      o.sprite(s, p[0] - size / 2, p[1] - wv.h - size + bob, size, size);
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

  /**
   * Ostrzeżenia (brak prądu / dojazdu) liczone raz na miesiąc. Sąsiadujące pola strefy z tym samym
   * problemem tworzą obszar – nad obszarem pokazujemy JEDNĄ ikonę (zamiast lasu migających ikonek).
   */
  updateWarnings() {
    const c = this.game.city;
    const n = c.w * c.h;
    const kind = new Uint8Array(n); // 1 = brak prądu, 2 = brak drogi
    const list = [];
    for (let i = 0; i < n; i++) {
      if (c.zone[i] && c.anchor[i] < 0) {
        if (!c.powered[i] && (c.level[i] > 0 || c.access[i])) kind[i] = 1;
        else if (!c.access[i]) kind[i] = 2;
      } else if (c.bld[i]) {
        const def = BUILDINGS[c.bld[i]];
        if (def.use && !c.powered[i]) list.push(this.warning(i, 'icon_power', def.size, def.size / 2, def.size / 2));
      }
    }
    const seen = new Uint8Array(n);
    const queue = new Int32Array(n);
    for (let start = 0; start < n && list.length < 80; start++) {
      if (!kind[start] || seen[start]) continue;
      const k = kind[start];
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      seen[start] = 1;
      let sx = 0;
      let sy = 0;
      while (head < tail) {
        const i = queue[head++];
        const x = i % c.w;
        const y = (i - x) / c.w;
        sx += x;
        sy += y;
        const nb = [x > 0 ? i - 1 : -1, x < c.w - 1 ? i + 1 : -1, y > 0 ? i - c.w : -1, y < c.h - 1 ? i + c.w : -1];
        for (const j of nb) {
          if (j >= 0 && !seen[j] && kind[j] === k) {
            seen[j] = 1;
            queue[tail++] = j;
          }
        }
      }
      // ikona nad polem obszaru najbliższym jego środka
      const mx = sx / tail;
      const my = sy / tail;
      let best = start;
      let bestD = 1e9;
      for (let q = 0; q < tail; q++) {
        const i = queue[q];
        const x = i % c.w;
        const d = (x - mx) * (x - mx) + ((i - x) / c.w - my) * ((i - x) / c.w - my);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      list.push(this.warning(best, k === 1 ? 'icon_power' : 'icon_road', 1, 0.5, 0.5));
    }
    this.warnings = list;
  }

  warning(i, icon, size, ox, oy) {
    const c = this.game.city;
    let h = 12;
    if (size > 1) h = 44;
    else if (c.level[i] >= 3) h = 80;
    else if (c.level[i] > 0) h = 30;
    return { i, icon, h, ox, oy, phase: (i % 7) * 0.9 };
  }
}

function tile(buf, s, x, y) {
  buf.sprite(s, x, y, s.w, s.h);
}
