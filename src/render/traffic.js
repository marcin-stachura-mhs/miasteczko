import { NET, DIRS, TILE_W, TILE_H } from '../config/constants.js';
import { CAR_COLORS, CAR_ANCHOR } from './painters.js';
import { ART_SCALE } from '../config/constants.js';

const HW = TILE_W / 2;
const HH = TILE_H / 2;
const SPEED = 1.4; // pola na sekundę

/**
 * Ozdobny ruch uliczny: auta jeżdżą losowo po drogach. Liczba aut rośnie z liczbą mieszkańców.
 * Nie wpływa na symulację – to czysto wizualna "żywość" miasta.
 */
export class Traffic {
  constructor(game, camera) {
    this.game = game;
    this.camera = camera;
    this.cars = [];
    this.roads = [];
    this.roadsVersion = -1;
  }

  refreshRoads() {
    const c = this.game.city;
    this.roads = [];
    for (let i = 0; i < c.w * c.h; i++) if (c.net[i] & NET.ROAD) this.roads.push(i);
    this.roadsVersion = c.netVersion;
    this.cars = this.cars.filter((car) => c.net[car.to] & NET.ROAD && c.net[car.from] & NET.ROAD);
  }

  update(dt) {
    const g = this.game;
    const c = g.city;
    if (!c) return;
    if (c.netVersion !== this.roadsVersion || this.city !== c) {
      this.city = c;
      this.refreshRoads();
    }
    // kolej zabiera część ludzi z aut: każdy działający dworzec to mniej samochodów
    const rail = g.rail ? Math.min(g.rail.active, 4) : 0;
    const cars = Math.floor((g.population() / 30) * (1 - rail * 0.12));
    const wanted = this.roads.length < 2 ? 0 : Math.min(90, cars, this.roads.length >> 1);
    while (this.cars.length < wanted) this.spawn();
    if (this.cars.length > wanted) this.cars.length = wanted;
    if (g.speed === 0) return;
    const step = dt * SPEED * (g.speed === 2 ? 1.8 : 1);
    for (const car of this.cars) {
      car.t += step;
      while (car.t >= 1) {
        car.t -= 1;
        this.advance(car);
      }
    }
  }

  spawn() {
    const c = this.game.city;
    const i = this.roads[Math.floor(Math.random() * this.roads.length)];
    const car = { from: i, to: i, t: Math.random(), color: Math.floor(Math.random() * CAR_COLORS.length), dir: 0 };
    this.advance(car);
    this.cars.push(car);
    return c;
  }

  advance(car) {
    const c = this.game.city;
    const x = car.to % c.w;
    const y = (car.to - x) / c.w;
    const options = [];
    let back = -1;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d].dx;
      const ny = y + DIRS[d].dy;
      if (!c.inBounds(nx, ny)) continue;
      const j = c.idx(nx, ny);
      if (!(c.net[j] & NET.ROAD)) continue;
      if (j === car.from) back = d;
      else options.push(d);
    }
    let d;
    if (options.length) d = options[Math.floor(Math.random() * options.length)];
    else if (back >= 0) d = back;
    else {
      car.from = car.to;
      return;
    }
    car.from = car.to;
    car.to = c.idx(x + DIRS[d].dx, y + DIRS[d].dy);
    car.dir = d;
  }

  draw(buf, S) {
    const c = this.game.city;
    const cam = this.camera;
    for (const car of this.cars) {
      const fx = car.from % c.w;
      const fy = (car.from - fx) / c.w;
      const tx = car.to % c.w;
      const ty = (car.to - tx) / c.w;
      // prawy pas: przesunięcie prostopadłe do kierunku jazdy
      const dx = tx - fx;
      const dy = ty - fy;
      const wx = fx + dx * car.t + 0.5 - dy * 0.16;
      const wy = fy + dy * car.t + 0.5 + dx * 0.16;
      const [rx, ry] = cam.toRotF(wx, wy);
      const sx = (rx - ry) * HW;
      const sy = (rx + ry) * HH;
      // oś ruchu w obróconym widoku
      const r0 = cam.toRotF(fx, fy);
      const r1 = cam.toRotF(tx, ty);
      const alongA = Math.abs(r1[0] - r0[0]) > Math.abs(r1[1] - r0[1]);
      const s = S['car_' + car.color + (alongA ? '_a' : '_b')];
      buf.sprite(s, sx - CAR_ANCHOR[0] / ART_SCALE, sy - CAR_ANCHOR[1] / ART_SCALE, s.w, s.h);
    }
  }
}
