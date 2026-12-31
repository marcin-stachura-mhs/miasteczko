import { BUILDING_BY_KEY } from '../config/buildings.js';
import { packColor } from './gl.js';
import { drawVehicle, onScreen } from './vehicles.js';

// Pas startowy na grafice lotniska (działka 4x4, układ obróconego widoku, grafika nieodbita): oś pasa od
// punktu a do b, [rx, ry]. Pomierzone na public/assets/sprites/airport.png – po zmianie grafiki zmierzyć ponownie.
// Styl grafik może podać własny pas w meta.json.
export const RUNWAY = { a: [0.21, 0.98], b: [3.53, 0.59] };

const CRUISE = 3.2; // pola na sekundę w powietrzu
const ALT = 95; // wysokość przelotowa (jednostki świata)
const APPROACH = 16; // długość podejścia do lądowania (pola)
const SHADOW = packColor(0, 0, 0, 0.22);
const PLANE_SCALE = 1;
const TURN_TIME = 0.3; // s na każde 45° przy zawracaniu na pasie

/**
 * Samoloty lądują na lotnisku i z niego startują. Lot odbywa się w 8 kierunkach (osie i przekątne).
 * Cykl: podejście wzdłuż pasa ze zniżaniem -> dobieg -> postój -> zawrócenie na pasie -> rozbieg i start
 * -> wznoszenie -> skręt o 45° -> odlot za mapę -> przerwa.
 * Liczone w układzie obróconego widoku, bo tak leży pas na grafice; po obrocie widoku lot zaczyna się od nowa.
 */
export class Planes {
  constructor(game, camera) {
    this.game = game;
    this.camera = camera;
    this.planes = [];
    this.key = '';
    this.onSound = null;
    this.runway = RUNWAY; // styl grafik może mieć pas w innym miejscu
    this.scale = PLANE_SCALE;
  }

  // pasy wszystkich lotnisk w obróconym widoku: { a: [rx, ry], b: [rx, ry] } (a -> b wzdłuż pasa)
  runways() {
    const c = this.game.city;
    const cam = this.camera;
    const id = BUILDING_BY_KEY.airport.id;
    const size = BUILDING_BY_KEY.airport.size;
    const out = [];
    for (let i = 0; i < c.w * c.h; i++) {
      if (c.bld[i] !== id) continue;
      const x = i % c.w;
      const y = (i - x) / c.w;
      // narożnik działki w obróconym widoku = minimum z czterech narożników
      const corners = [cam.toRotF(x, y), cam.toRotF(x + size, y), cam.toRotF(x, y + size), cam.toRotF(x + size, y + size)];
      const ax = Math.min.apply(null, corners.map((p) => p[0]));
      const ay = Math.min.apply(null, corners.map((p) => p[1]));
      // budynki są odbijane lustrzanie przy nieparzystym obrocie: pas przechodzi wtedy na oś ry
      const { a, b } = this.runway;
      if (cam.rot % 2 === 0) out.push({ a: [ax + a[0], ay + a[1]], b: [ax + b[0], ay + b[1]] });
      else out.push({ a: [ax + a[1], ay + a[0]], b: [ax + b[1], ay + b[0]] });
    }
    return out;
  }

  update(dt) {
    const g = this.game;
    const c = g.city;
    if (!c) return;
    if (c.version !== this.seenVersion || this.camera.rot !== this.seenRot || this.city !== c) {
      this.seenVersion = c.version;
      this.seenRot = this.camera.rot;
      const rws = this.runways();
      const key = this.camera.rot + ':' + rws.map((r) => r.a.join(',')).join(';');
      if (key !== this.key || this.city !== c) {
        this.key = key;
        this.city = c;
        this.planes = rws.map((rw, k) => ({ rw, phase: 'gap', t: 2 + k * 5 }));
      }
    }
    if (g.speed === 0) return;
    const k = g.speed === 2 ? 1.8 : 1;
    for (const p of this.planes) this.step(p, dt * k);
  }

  step(p, dt) {
    switch (p.phase) {
      case 'gap':
        p.t -= dt;
        if (p.t <= 0) this.startApproach(p);
        break;
      case 'approach': {
        // prosto wzdłuż pasa, równo opadając do przyziemienia
        this.move(p, CRUISE, dt);
        const left = dist(p.pos, p.touch);
        p.alt = ALT * Math.min(1, left / APPROACH);
        if (dot(sub(p.touch, p.pos), p.dir) <= 0) {
          p.pos = p.touch.slice();
          p.alt = 0;
          p.phase = 'roll';
          p.speed = CRUISE;
          this.sound(p, 'plane_land');
        }
        break;
      }
      case 'roll': {
        p.speed = Math.max(0.35, p.speed - dt * 1.6);
        this.move(p, p.speed, dt);
        if (dot(sub(p.stop, p.pos), p.dir) <= 0) {
          p.pos = p.stop.slice();
          p.phase = 'wait';
          p.t = 3;
        }
        break;
      }
      case 'wait':
        p.t -= dt;
        if (p.t <= 0) {
          // obrót w miejscu co 45° i start w przeciwną stronę
          p.phase = 'turn';
          p.t = TURN_TIME;
          p.back = [-p.dir[0], -p.dir[1]];
          p.steps = 0;
        }
        break;
      case 'turn':
        p.t -= dt;
        if (p.t > 0) break;
        p.t = TURN_TIME;
        p.steps++;
        if (p.steps < 4) p.dir = turn45(p.dir, 1);
        else {
          p.dir = p.back;
          p.phase = 'takeoff';
          p.speed = 0.3;
          p.run = 0;
          this.sound(p, 'plane_takeoff');
        }
        break;
      case 'takeoff': {
        p.speed = Math.min(CRUISE, p.speed + dt * 1.5);
        this.move(p, p.speed, dt);
        p.run += p.speed * dt;
        if (p.run > 2.2) p.alt = Math.min(ALT, (p.run - 2.2) * 13);
        if (p.alt >= ALT * 0.7 && !p.turned) {
          // skręt o 45° w losową stronę -> lot po przekątnej
          p.turned = true;
          p.dir = turn45(p.dir, Math.random() < 0.5 ? 1 : -1);
        }
        if (p.turned && this.outside(p.pos)) {
          p.phase = 'gap';
          p.t = 6 + Math.random() * 10;
        }
        break;
      }
    }
  }

  startApproach(p) {
    const rw = p.rw;
    // lądujemy raz z jednej, raz z drugiej strony pasa
    const fwd = Math.random() < 0.5;
    const from = fwd ? rw.a : rw.b;
    const to = fwd ? rw.b : rw.a;
    const dir = norm(sub(to, from));
    p.dir = dir;
    p.touch = add(from, mul(dir, 0.3));
    p.stop = add(to, mul(dir, -0.7));
    p.pos = add(from, mul(dir, -APPROACH));
    p.alt = ALT;
    p.turned = false;
    p.phase = 'approach';
  }

  move(p, speed, dt) {
    p.pos = add(p.pos, mul(p.dir, speed * dt));
  }

  outside(pos) {
    const [rw, rh] = this.camera.rotDims();
    const m = 6;
    return pos[0] < -m || pos[1] < -m || pos[0] > rw + m || pos[1] > rh + m;
  }

  sound(p, name) {
    if (this.onSound && onScreen(this.camera, p.pos[0], p.pos[1])) this.onSound(name);
  }

  draw(buf, S) {
    for (const p of this.planes) {
      if (p.phase === 'gap') continue;
      const [rx, ry] = p.pos;
      // cień na ziemi, potem samolot nad nim
      if (p.alt > 0) drawVehicle(buf, S, 'plane', p.dir[0], p.dir[1], rx, ry, 0, SHADOW, this.scale * 0.9);
      drawVehicle(buf, S, 'plane', p.dir[0], p.dir[1], rx, ry, p.alt, undefined, this.scale);
    }
  }
}

const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const turn45 = (d, s) => norm([d[0] - s * d[1], d[1] + s * d[0]]);
const norm = (a) => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
};
