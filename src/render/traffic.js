import { NET, DIRS, TILE_W, TILE_H } from '../config/constants.js';
import { isDiagonalRoad } from './roadShape.js';
import { CAR_COLORS, CAR_ANCHOR } from './painters.js';
import { ART_SCALE } from '../config/constants.js';

const HW = TILE_W / 2;
const HH = TILE_H / 2;
const SPEED = 1.4; // pola na sekundę
// kąt jazdy co 45° (modulo 180°): 0 wzdłuż a, 1 przekątna a+b, 2 wzdłuż b, 3 przekątna a−b
const CAR_SUFFIX = ['_a', '_d1', '_b', '_d2'];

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
    // ukośne drogi ze schodków są tylko w grafikach rysowanych kodem; renderer wyłącza to dla stylu z własnymi drogami
    this.styleCurves = true;
  }

  refreshRoads() {
    const c = this.game.city;
    this.roads = [];
    for (let i = 0; i < c.w * c.h; i++) if (c.net[i] & NET.ROAD) this.roads.push(i);
    this.roadsVersion = c.netVersion;
    this.cars = this.cars.filter((car) => c.net[car.to] & NET.ROAD && c.net[car.from] & NET.ROAD);
    for (const car of this.cars) {
      if (!(c.net[car.prev] & NET.ROAD)) car.prev = car.from;
      if (!(c.net[car.next] & NET.ROAD)) car.next = this.choose(car.to, car.from);
    }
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
    const to = this.choose(i, -1);
    const car = { prev: i, from: i, to, next: this.choose(to, i), t: Math.random(), color: Math.floor(Math.random() * CAR_COLORS.length) };
    this.cars.push(car);
    return c;
  }

  // następne pole: losowa droga obok, bez zawracania; w ślepej uliczce zawrót, samotne pole – postój
  choose(at, cameFrom) {
    const c = this.game.city;
    const x = at % c.w;
    const y = (at - x) / c.w;
    const options = [];
    let back = -1;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d].dx;
      const ny = y + DIRS[d].dy;
      if (!c.inBounds(nx, ny)) continue;
      const j = c.idx(nx, ny);
      if (!(c.net[j] & NET.ROAD)) continue;
      if (j === cameFrom) back = j;
      else options.push(j);
    }
    if (options.length) return options[Math.floor(Math.random() * options.length)];
    return back >= 0 ? back : at;
  }

  advance(car) {
    car.prev = car.from;
    car.from = car.to;
    car.to = car.next;
    car.next = this.choose(car.to, car.from);
  }

  // kierunek a->b w polach (0 gdy to samo pole)
  step(a, b) {
    const w = this.game.city.w;
    const ax = a % w;
    const bx = b % w;
    return [bx - ax, (b - bx) / w - (a - ax) / w];
  }

  /**
   * Pozycja auta: w każdym polu jedzie krzywą Béziera od połowy krawędzi wjazdu, przez środek,
   * do połowy krawędzi wyjazdu – na zakrętach łukiem (jak narysowana droga), na prostych prosto.
   * Zwraca [x, y, tx, ty] – punkt na prawym pasie i kierunek jazdy.
   */
  carPos(car) {
    const w = this.game.city.w;
    let tile, din, dout, u;
    const mid = this.step(car.from, car.to);
    if (car.t < 0.5) {
      tile = car.from;
      dout = mid;
      din = this.step(car.prev, car.from);
      if (!din[0] && !din[1]) din = dout;
      u = car.t + 0.5;
    } else {
      tile = car.to;
      din = mid;
      dout = this.step(car.to, car.next);
      if (!dout[0] && !dout[1]) dout = din;
      u = car.t - 0.5;
    }
    const tileX = tile % w;
    const tileY = (tile - tileX) / w;
    const cx = tileX + 0.5;
    const cy = tileY + 0.5;
    const v = 1 - u;
    let x, y, tx, ty;
    const turning = din[0] !== dout[0] || din[1] !== dout[1];
    if (turning && din[0] + dout[0] !== 0 && this.styleCurves && isDiagonalRoad(this.game.city, tileX, tileY)) {
      // ukośny odcinek drogi: prosto od połowy krawędzi wjazdu do połowy krawędzi wyjazdu
      x = cx + 0.5 * (u * dout[0] - v * din[0]);
      y = cy + 0.5 * (u * dout[1] - v * din[1]);
      tx = din[0] + dout[0];
      ty = din[1] + dout[1];
    } else {
      // B(u) = v²·(C − din/2) + 2uv·C + u²·(C + dout/2)
      x = cx + 0.5 * (u * u * dout[0] - v * v * din[0]);
      y = cy + 0.5 * (u * u * dout[1] - v * v * din[1]);
      tx = v * din[0] + u * dout[0];
      ty = v * din[1] + u * dout[1];
    }
    if (Math.abs(tx) + Math.abs(ty) < 1e-3) {
      tx = dout[0];
      ty = dout[1];
    }
    const len = Math.sqrt(tx * tx + ty * ty) || 1;
    tx /= len;
    ty /= len;
    // prawy pas: przesunięcie prostopadłe do kierunku jazdy
    return [x - ty * 0.16, y + tx * 0.16, tx, ty];
  }

  draw(buf, S) {
    const cam = this.camera;
    for (const car of this.cars) {
      const [wx, wy, tx, ty] = this.carPos(car);
      const [rx, ry] = cam.toRotF(wx, wy);
      const sx = (rx - ry) * HW;
      const sy = (rx + ry) * HH;
      // kierunek jazdy w obróconym widoku -> jedna z 4 grafik (osie a, b i dwie przekątne); co 45°, skokowo
      const r1 = cam.toRotF(wx + tx, wy + ty);
      const oct = ((Math.round(Math.atan2(r1[1] - ry, r1[0] - rx) / (Math.PI / 4)) % 4) + 4) % 4;
      const s = S['car_' + car.color + CAR_SUFFIX[oct]] || S['car_' + car.color + (oct === 2 ? '_b' : '_a')];
      buf.sprite(s, sx - CAR_ANCHOR[0] / ART_SCALE, sy - CAR_ANCHOR[1] / ART_SCALE, s.w, s.h);
    }
  }
}
