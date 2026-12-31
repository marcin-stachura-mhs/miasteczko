import { TERRAIN, NET, DIRS } from '../config/constants.js';
import { BUILDINGS } from '../config/buildings.js';

// Warstwy zapisywane w pliku gry (wszystkie Uint8Array). Kolejność = format zapisu.
export const SAVED_LAYERS = ['terrain', 'tree', 'net', 'zone', 'level', 'variant', 'bld', 'fire', 'rubble'];
// Warstwy wyliczane przez symulację (nie zapisywane).
const DERIVED_LAYERS = ['powered', 'access', 'pollution', 'crime', 'landValue', 'policeCov', 'fireCov', 'railCov'];

/**
 * Stan mapy jako "struktura tablic" – szybkie i oszczędne na starym iPadzie.
 * Budynek wielopolowy: pole kotwicy (lewy górny róg) ma bld = id, wszystkie jego pola mają anchor = indeks kotwicy.
 */
export class City {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    const n = w * h;
    for (const name of SAVED_LAYERS) this[name] = new Uint8Array(n);
    for (const name of DERIVED_LAYERS) this[name] = new Uint8Array(n);
    this.anchor = new Int32Array(n).fill(-1);
    this.version = 0; // rośnie przy każdej zmianie widocznej na mapie
    this.netVersion = 0; // rośnie przy zmianach sieci (drogi/prąd) i budynków
  }

  idx(x, y) {
    return y * this.w + x;
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  isWater(i) {
    return this.terrain[i] === TERRAIN.WATER;
  }

  // Pole bez niczego "twardego" (drzewa, gruz i pusta strefa można automatycznie usunąć).
  isBuildable(i) {
    return (
      this.terrain[i] === TERRAIN.LAND &&
      this.net[i] === 0 &&
      this.anchor[i] < 0 &&
      this.fire[i] === 0 &&
      (this.zone[i] === 0 || this.level[i] === 0)
    );
  }

  hasRoad(i) {
    return (this.net[i] & NET.ROAD) !== 0;
  }

  buildingAt(i) {
    const a = this.anchor[i];
    return a >= 0 ? BUILDINGS[this.bld[a]] : null;
  }

  // Maska połączeń sieci danego typu (bity N,E,S,W). Budynki łączą się z liniami prądu.
  netMask(x, y, type) {
    let m = 0;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d].dx;
      const ny = y + DIRS[d].dy;
      if (!this.inBounds(nx, ny)) continue;
      const j = this.idx(nx, ny);
      if (this.net[j] & type) m |= DIRS[d].bit;
      else if (type === NET.WIRE && (this.anchor[j] >= 0 || this.level[j] > 0)) m |= DIRS[d].bit;
    }
    return m;
  }

  // 8 sąsiadów: bity 0-3 krawędzie N,E,S,W; bity 4-7 przekątne NE,SE,SW,NW (poza mapą = woda)
  waterMask8(x, y) {
    let m = this.waterMask(x, y);
    const diag = [
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
    ];
    for (let k = 0; k < 4; k++) {
      const nx = x + diag[k][0];
      const ny = y + diag[k][1];
      if (!this.inBounds(nx, ny) || this.terrain[this.idx(nx, ny)] === TERRAIN.WATER) m |= 16 << k;
    }
    return m;
  }

  waterMask(x, y) {
    let m = 0;
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d].dx;
      const ny = y + DIRS[d].dy;
      if (!this.inBounds(nx, ny) || this.terrain[this.idx(nx, ny)] === TERRAIN.WATER) m |= DIRS[d].bit;
    }
    return m;
  }

  // Odtwarza tablicę anchor na podstawie bld (po wczytaniu gry).
  rebuildAnchors() {
    this.anchor.fill(-1);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = this.idx(x, y);
        const def = BUILDINGS[this.bld[i]];
        if (!def) continue;
        for (let dy = 0; dy < def.size; dy++) {
          for (let dx = 0; dx < def.size; dx++) {
            if (this.inBounds(x + dx, y + dy)) this.anchor[this.idx(x + dx, y + dy)] = i;
          }
        }
      }
    }
  }

  touch(netChanged) {
    this.version++;
    if (netChanged) this.netVersion++;
  }
}
