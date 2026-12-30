// Wymiary kafla w "jednostkach świata" (piksele CSS przy zoomie 1). Rzut izometryczny 2:1.
export const TILE_W = 64;
export const TILE_H = 32;
// Grafiki w atlasie są w 2x rozdzielczości (ostre na ekranach retina i przy przybliżeniu).
export const ART_SCALE = 2;

export const TERRAIN = { LAND: 0, WATER: 1 };

// Sieci jako flagi bitowe – na jednym polu może być np. droga + linia energetyczna.
export const NET = { ROAD: 1, RAIL: 2, WIRE: 4 };

export const ZONE = { NONE: 0, R: 1, C: 2, I: 3 };
export const ZONE_KEYS = ['', 'R', 'C', 'I'];

// Kierunki w świecie (bity masek połączeń): N=y-1, E=x+1, S=y+1, W=x-1
export const DIRS = [
  { bit: 1, dx: 0, dy: -1 },
  { bit: 2, dx: 1, dy: 0 },
  { bit: 4, dx: 0, dy: 1 },
  { bit: 8, dx: -1, dy: 0 },
];

export const MAP_SIZES = { S: 48, M: 64, L: 96 };

// Długość miesiąca gry w sekundach rzeczywistych dla każdej prędkości.
export const SPEEDS = [0, 2.0, 0.7];

export const MILESTONES = [
  { pop: 50, key: 'osada' },
  { pop: 300, key: 'wioska' },
  { pop: 1000, key: 'miasteczko' },
  { pop: 4000, key: 'miasto' },
  { pop: 12000, key: 'duze_miasto' },
  { pop: 40000, key: 'metropolia' },
];
