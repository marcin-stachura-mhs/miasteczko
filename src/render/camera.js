import { TILE_W, TILE_H } from '../config/constants.js';
import { clamp } from '../core/util.js';

const HW = TILE_W / 2;
const HH = TILE_H / 2;

/**
 * Kamera izometryczna z obrotem o 90° (rot 0..3), żeby zajrzeć za wysokie budynki.
 * Współrzędne: pole (x,y) świata -> obrócone (rx,ry) -> "ekran świata" (sx,sy) w jednostkach przy zoomie 1.
 */
export class Camera {
  constructor() {
    this.rot = 0;
    this.zoom = 1;
    this.cx = 0;
    this.cy = 0;
    this.viewW = 1;
    this.viewH = 1;
    this.mapW = 1;
    this.mapH = 1;
    this.minZoom = 0.3;
    this.maxZoom = 2.5;
  }

  setMap(w, h) {
    this.mapW = w;
    this.mapH = h;
  }

  setViewport(w, h) {
    this.viewW = w;
    this.viewH = h;
  }

  // obrócone wymiary mapy
  rotDims() {
    return this.rot % 2 === 0 ? [this.mapW, this.mapH] : [this.mapH, this.mapW];
  }

  toRot(x, y) {
    const w = this.mapW;
    const h = this.mapH;
    switch (this.rot) {
      case 1:
        return [h - 1 - y, x];
      case 2:
        return [w - 1 - x, h - 1 - y];
      case 3:
        return [y, w - 1 - x];
      default:
        return [x, y];
    }
  }

  fromRot(rx, ry) {
    const w = this.mapW;
    const h = this.mapH;
    switch (this.rot) {
      case 1:
        return [ry, h - 1 - rx];
      case 2:
        return [w - 1 - rx, h - 1 - ry];
      case 3:
        return [w - 1 - ry, rx];
      default:
        return [rx, ry];
    }
  }

  // ciągła wersja toRot dla punktów (np. środek pola = x+0.5)
  toRotF(x, y) {
    const w = this.mapW;
    const h = this.mapH;
    switch (this.rot) {
      case 1:
        return [h - y, x];
      case 2:
        return [w - x, h - y];
      case 3:
        return [y, w - x];
      default:
        return [x, y];
    }
  }

  fromRotF(rx, ry) {
    const w = this.mapW;
    const h = this.mapH;
    switch (this.rot) {
      case 1:
        return [ry, h - rx];
      case 2:
        return [w - rx, h - ry];
      case 3:
        return [w - ry, rx];
      default:
        return [rx, ry];
    }
  }

  // górny wierzchołek rombu pola o obróconych współrzędnych
  rotToScreen(rx, ry) {
    return [(rx - ry) * HW, (rx + ry) * HH];
  }

  screenToRotF(sx, sy) {
    return [(sy / HH + sx / HW) / 2, (sy / HH - sx / HW) / 2];
  }

  // punkt świata (ciągły) -> ekran świata
  worldToScreen(x, y) {
    const r = this.toRotF(x, y);
    return this.rotToScreen(r[0], r[1]);
  }

  // piksele CSS na płótnie -> ekran świata
  viewToScreen(px, py) {
    return [(px - this.viewW / 2) / this.zoom + this.cx, (py - this.viewH / 2) / this.zoom + this.cy];
  }

  screenToView(sx, sy) {
    return [(sx - this.cx) * this.zoom + this.viewW / 2, (sy - this.cy) * this.zoom + this.viewH / 2];
  }

  /** Pole mapy pod punktem płótna (lub null poza mapą). */
  pickCell(px, py, clampToMap) {
    const s = this.viewToScreen(px, py);
    const r = this.screenToRotF(s[0], s[1]);
    const w = this.fromRotF(r[0], r[1]);
    let x = Math.floor(w[0]);
    let y = Math.floor(w[1]);
    if (clampToMap) {
      x = clamp(x, 0, this.mapW - 1);
      y = clamp(y, 0, this.mapH - 1);
    } else if (x < 0 || y < 0 || x >= this.mapW || y >= this.mapH) {
      return null;
    }
    return [x, y];
  }

  centerOn(x, y) {
    const s = this.worldToScreen(x, y);
    this.cx = s[0];
    this.cy = s[1];
    this.clampPosition();
  }

  pan(dxPx, dyPx) {
    this.cx -= dxPx / this.zoom;
    this.cy -= dyPx / this.zoom;
    this.clampPosition();
  }

  zoomAt(factor, px, py) {
    const before = this.viewToScreen(px, py);
    this.zoom = clamp(this.zoom * factor, this.minZoom, this.maxZoom);
    const after = this.viewToScreen(px, py);
    this.cx += before[0] - after[0];
    this.cy += before[1] - after[1];
    this.clampPosition();
  }

  rotate(dir) {
    // zachowaj punkt świata w środku ekranu
    const r = this.screenToRotF(this.cx, this.cy);
    const w = this.fromRotF(r[0], r[1]);
    this.rot = (this.rot + dir + 4) % 4;
    this.centerOn(w[0], w[1]);
  }

  clampPosition() {
    const [rw, rh] = this.rotDims();
    const minX = -rh * HW;
    const maxX = rw * HW;
    const maxY = (rw + rh) * HH;
    this.cx = clamp(this.cx, minX, maxX);
    this.cy = clamp(this.cy, 0, maxY);
  }

  // uniform u_view: skala i przesunięcie do przestrzeni clip
  viewUniform() {
    const sx = (this.zoom * 2) / this.viewW;
    const sy = (-this.zoom * 2) / this.viewH;
    return [sx, sy, -this.cx * sx, -this.cy * sy];
  }
}
