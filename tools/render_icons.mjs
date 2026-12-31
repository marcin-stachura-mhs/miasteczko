// Ikony interfejsu: zabawkowe modele 3D (tools/sdf.mjs) renderowane do public/assets/ui/<nazwa>.png.
//   node tools/render_icons.mjs [nazwa | 'początek*'...]
// Układ modelu: x = w prawo, y = w górę, z = do patrzącego; model mieści się mniej więcej w kostce -1..1,
// a skrypt sam go kadruje. yaw/pitch = obrót kamery w stopniach (domyślnie lekko z góry i z boku).
import { mkdirSync, writeFileSync } from 'node:fs';
import { C, box, clamp, cone, cyl, ellipsoid, finish, hex, len2, len3, mix, norm, png, smooth } from './sdf.mjs';

const OUT = new URL('../public/assets/ui/', import.meta.url);
const SIZE = 128; // piksele obrazka (na ekranie do 56 jednostek CSS); model.size = wyjątek
const SS = 3;
const LINE = 3 / 128; // obrys jako część boku obrazka

// ---------- kształty 2D i wyciąganie w głąb ----------
const circle = (cx, cy, r) => (x, y) => len2(x - cx, y - cy) - r;
const rect = (cx, cy, hx, hy, r = 0.05) => (x, y) => {
  const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r;
  return len2(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
};
const seg = (ax, ay, bx, by, r) => (x, y) => {
  const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return len2(x - ax - dx * t, y - ay - dy * t) - r;
};
// wielokąt zaokrąglony o r (na zewnątrz)
const poly = (pts, r = 0) => (x, y) => {
  let d = Infinity, inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[j];
    const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1);
    d = Math.min(d, len2(x - ax - (bx - ax) * t, y - ay - (by - ay) * t));
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return (inside ? -d : d) - r;
};
// łuk o promieniu R i połowie grubości w, od kąta a0 do a1 (stopnie, przeciwnie do zegara)
const arc = (cx, cy, R, w, a0, a1) => {
  const A = (a0 * Math.PI) / 180, B = (a1 * Math.PI) / 180, T = Math.PI * 2;
  return (x, y) => {
    const u = x - cx, v = y - cy;
    const t = (((Math.atan2(v, u) - A) % T) + T) % T;
    if (t <= B - A) return Math.abs(len2(u, v) - R) - w;
    return Math.min(len2(u - R * Math.cos(A), v - R * Math.sin(A)), len2(u - R * Math.cos(B), v - R * Math.sin(B))) - w;
  };
};
const any = (...s) => (x, y, z) => { let d = Infinity; for (const f of s) d = Math.min(d, f(x, y, z)); return d; };
const minus = (a, b) => (x, y, z) => Math.max(a(x, y, z), -b(x, y, z));
const soft = (k, ...s) => (x, y, z) => s.map((f) => f(x, y, z)).reduce((a, b) => { const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h); });
const ext = (s, z0, h, bev = 0.07) => (x, y, z) => {
  const a = s(x, y) + bev, b = Math.abs(z - z0) - h + bev;
  return Math.min(Math.max(a, b), 0) + len2(Math.max(a, 0), Math.max(b, 0)) - bev;
};
const at = (dx, dy, dz, k, f) => (x, y, z) => f((x - dx) / k, (y - dy) / k, (z - dz) / k) * k;
const starPts = (cx, cy, R, r) => Array.from({ length: 10 }, (_, k) => { const a = Math.PI / 2 + (k * Math.PI) / 5, q = k % 2 ? r : R; return [cx + q * Math.cos(a), cy + q * Math.sin(a)]; });

// ---------- kolory ----------
const K = {
  grass: hex('#74c84f'), soil: hex('#a9744a'), road: hex('#5d6270'), curb: hex('#d6d1c4'), steel: hex('#dfe6f0'), skin: hex('#ffd3a3'), hair: hex('#8a4f2a'),
  teal: hex('#22b8a6'), violet: hex('#8b5cf0'), indigo: hex('#5b6fe0'), slate: hex('#4a5a7d'), leaf: hex('#4fb848'), water: hex('#2f9df0'), paper: hex('#ffffff'), lilac: hex('#b9c4e6'),
};
const part = (g, sdf, col, spec = 0.35) => ({ g, sdf, col, spec });
const faced = (front, side) => (x, y, z, n) => (n[2] > 0.55 ? front : side);
const shade = (c, k) => c.map((v) => v * k);

// ---------- klocki sceny ----------
const slab = (h, col = K.grass) => part(1, box([0, -0.12, 0], [h, 0.12, h], 0.05), (x, y, z, n) => (n[1] > 0.55 ? (typeof col === 'function' ? col(x, z) : col) : y > -0.07 ? K.grass : K.soil), 0.1);
// domek: przód ze szczytem w stronę z; x, z = środek, s = skala
function house(g, X, Z, s, roof, wall = C.cream) {
  const walls = ext(poly([[-0.42, 0], [0.42, 0], [0.42, 0.52], [0, 0.94], [-0.42, 0.52]]), 0, 0.36, 0.02);
  const top = ext(any(seg(-0.56, 0.46, 0, 1.02, 0.075), seg(0.56, 0.46, 0, 1.02, 0.075)), 0, 0.46, 0.04);
  return [
    part(g, at(X, 0, Z, s, walls), (x, y, z, n) => {
      const u = (x - X) / s, v = y / s, w = (z - Z) / s;
      if (n[2] > 0.6) { if (Math.abs(u) < 0.14 && v < 0.42) return roof; if (Math.abs(len2(u, v - 0.62)) < 0.1) return C.glass; }
      if (Math.abs(n[0]) > 0.6 && Math.abs(w) < 0.17 && v > 0.16 && v < 0.42) return C.glass;
      return wall;
    }, 0.1),
    part(g + 1, at(X, 0, Z, s, top), roof, 0.25),
  ];
}
// blok / sklep: prostopadłościan z oknami
function block(g, X, Z, hx, hy, hz, wall, roof, step = 0.26) {
  const win = (a, b) => { const u = a / step, v = (b - 0.12) / step; return Math.abs(u - Math.round(u)) < 0.29 && Math.abs(v - Math.floor(v) - 0.5) < 0.27 && v > 0; };
  return [
    part(g, box([X, hy, Z], [hx, hy, hz], 0.03), (x, y, z, n) => {
      if (n[1] > 0.6) return roof;
      const a = Math.abs(n[2]) > 0.6 ? x - X : z - Z, lim = Math.abs(n[2]) > 0.6 ? hx : hz;
      return Math.abs(a) < lim - 0.06 && y < 2 * hy - 0.08 && win(a, y) ? C.glass : wall;
    }, 0.2),
    part(g + 1, box([X, 2 * hy, Z], [hx + 0.04, 0.045, hz + 0.04], 0.03), roof, 0.2),
  ];
}
const awning = (g, X, Y, Z, w, a, b) => part(g, (x, y, z) => box([X, Y - (z - Z) * 0.55, Z], [w, 0.05, 0.17], 0.03)(x, y, z) * 0.85, (x) => (Math.floor((x - X) / 0.17 + 100) % 2 ? a : b), 0.2);
const factory = (g, X, Z, s, col) => [
  part(g, at(X, 0, Z, s, ext(poly([[-0.6, 0], [0.6, 0], [0.6, 0.75], [0.2, 0.45], [0.2, 0.75], [-0.2, 0.45], [-0.2, 0.75], [-0.6, 0.45]]), 0, 0.4, 0.02)), (x, y, z, n) => {
    const u = (x - X) / s, v = y / s;
    if (n[1] > 0.45) return shade(col, 0.82);
    if (n[2] > 0.6 && v > 0.12 && v < 0.33) { const q = (u + 0.6) / 0.3; if (Math.abs(q - Math.floor(q) - 0.5) < 0.3) return C.glass; }
    return col;
  }, 0.15),
  part(g + 1, at(X, 0, Z, s, cyl('y', [0.4, 0.75, -0.18], 0.62, 0.12, 0.02)), (x, y) => (y / s > 1.18 ? C.white : C.red), 0.3),
];
// walec wzdłuż y (sdf.mjs ma osie f, r, z = x, y, z)
function cylY(c, half, rad, round = 0.02) { return cyl('r', c, half, rad, round); }
const pine = (g, X, Z, s) => [part(g, any(cone([X, 0.3 * s, Z], [X, 1.25 * s, Z], 0.34 * s, 0.03)), K.leaf, 0.15), part(g + 1, cylY([X, 0.1 * s, Z], 0.14 * s, 0.09 * s), C.wood, 0)];

// ---------- tarcze i strzałki ----------
const ISO = { yaw: 45, pitch: 30 };
const disc = (col) => part(1, cyl('z', [0, 0, 0], 0.2, 0.9, 0.09), col, 0.45);
const relief = (s, col = K.paper, g = 2, z = 0.22) => part(g, ext(s, z, 0.1, 0.05), col, 0.2);
const chunk = (s, col, h = 0.2, bev = 0.08) => part(1, ext(s, 0, h, bev), faced(col, shade(col, 0.9)), 0.45);
const arrowUp = (y0, k = 1, dir = 1) => poly([[-0.2 * k, y0], [0.2 * k, y0], [0.2 * k, y0 + 0.5 * k * dir], [0.5 * k, y0 + 0.5 * k * dir], [0, y0 + 1.05 * k * dir], [-0.5 * k, y0 + 0.5 * k * dir], [-0.2 * k, y0 + 0.5 * k * dir]], 0.05);
const turn = (sign) => (x, y) => any(arc(0, -0.05, 0.62, 0.17, 175, 440), poly([[0.12, 0.98], [0.12, 0.16], [-0.5, 0.57]], 0.06))(x * sign, y);
const crateWalls = (y0) => minus(box([0, y0, 0], [0.62, 0.4, 0.62], 0.05), box([0, y0 + 0.2, 0], [0.52, 0.45, 0.52], 0.03));
const crate = (col) => part(1, crateWalls(-0.5), (x, y, z, n) => {
  if (n[1] > 0.6) return y > -0.3 ? shade(col, 1.12) : shade(col, 0.6);
  return y > -0.42 && y < -0.32 && Math.max(Math.abs(x), Math.abs(z)) > 0.6 ? K.paper : col;
}, 0.1);

const face = (skin, sad) => (x, y, z) => {
  if (z < 0) return skin;
  const ex = Math.abs(x) - 0.3;
  if (len2(ex * 1.15, y - 0.17) < 0.115) return len2(Math.abs(x) - 0.27, y - 0.22) < 0.035 ? K.paper : C.dark;
  const m = sad ? len2(x, y + 0.62) : len2(x, y - 0.08);
  if (Math.abs(m - 0.34) < 0.05 && (sad ? y > -0.42 : y < -0.12)) return C.dark;
  return len2(ex - 0.2, (y + 0.1) * 1.3) < 0.11 ? mix3(skin, C.pink, 0.55) : skin;
};
const mix3 = (a, b, t) => a.map((v, k) => mix(v, b[k], t));
const lens = (...signs) => ({ yaw: -14, pitch: 8, parts: [
  part(1, ext(arc(-0.2, 0.2, 0.62, 0.13, 0, 359.9), 0, 0.15, 0.08), K.slate, 0.5),
  part(2, ext(circle(-0.2, 0.2, 0.56), 0, 0.05, 0.03), (x, y) => (Math.abs(len2(x + 0.2, y - 0.2) - 0.4) < 0.04 && x < -0.3 && y > 0.25 ? K.paper : hex('#c9efff')), 0.5),
  part(3, cone([0.33, -0.33, 0], [0.85, -0.85, 0], 0.13, 0.17), C.orange, 0.4),
  part(4, ext(any(...signs), 0.1, 0.09, 0.04), C.blue, 0.2),
] });
const PLUS = [seg(-0.5, 0.2, 0.1, 0.2, 0.1), seg(-0.2, -0.1, -0.2, 0.5, 0.1)];
const note = [seg(-0.38, -0.5, -0.38, 0.62, 0.09), seg(0.52, -0.35, 0.52, 0.78, 0.09), poly([[-0.4, 0.42], [0.54, 0.58], [0.54, 0.82], [-0.4, 0.66]], 0.06)];
const bolt = poly([[0.22, 1], [-0.55, -0.12], [-0.06, -0.12], [-0.25, -1], [0.55, 0.2], [0.08, 0.2]], 0.06);
const goldStar = (R) => poly(starPts(0, -0.04, R, R * 0.52), 0.09);

const MODELS = {
  // ----- proste znaki -----
  play: { parts: [chunk(poly([[-0.5, 0.72], [-0.5, -0.72], [0.72, 0]], 0.17), C.green)] },
  pause: { parts: [chunk(any(rect(-0.42, 0, 0.26, 0.8, 0.12), rect(0.42, 0, 0.26, 0.8, 0.12)), C.orange)] },
  fast: { parts: [chunk(any(poly([[-0.85, 0.6], [-0.85, -0.6], [-0.1, 0]], 0.13), poly([[0.1, 0.6], [0.1, -0.6], [0.85, 0]], 0.13)), C.blue)] },
  menu: { parts: [chunk(any(rect(0, 0.58, 0.85, 0.17, 0.15), rect(0, 0, 0.85, 0.17, 0.15), rect(0, -0.58, 0.85, 0.17, 0.15)), K.slate)] },
  undo: { parts: [chunk(any(arc(0.2, -0.14, 0.48, 0.17, -90, 90), seg(-0.25, 0.34, 0.2, 0.34, 0.17), seg(-0.3, -0.62, 0.2, -0.62, 0.17), poly([[-0.3, 0.8], [-0.3, -0.12], [-0.9, 0.34]], 0.07)), K.violet)] },
  rotL: { parts: [chunk(turn(1), K.teal)] },
  rotR: { yaw: 14, parts: [chunk(turn(-1), K.teal)] },
  check: { parts: [disc(C.green), relief(any(seg(-0.42, -0.02, -0.12, -0.34, 0.13), seg(-0.12, -0.34, 0.44, 0.36, 0.13)))] },
  close: { parts: [disc(C.red), relief(any(seg(-0.36, -0.36, 0.36, 0.36, 0.14), seg(-0.36, 0.36, 0.36, -0.36, 0.14)))] },
  minus: { parts: [disc(K.indigo), relief(seg(-0.44, 0, 0.44, 0, 0.14))] },
  plus: { parts: [disc(K.indigo), relief(any(seg(-0.44, 0, 0.44, 0, 0.14), seg(0, -0.44, 0, 0.44, 0.14)))] },
  star: { size: 256, yaw: -14, parts: [part(1, ext(goldStar(0.9), 0, 0.24, 0.17), C.yellow, 0.7)] },
  zoomIn: lens(...PLUS),
  zoomOut: lens(PLUS[0]),
  gear: { yaw: -20, pitch: 12, parts: [part(1, minus(ext((x, y) => { const a = Math.atan2(y, x), q = Math.PI / 4, t = a - Math.round(a / q) * q, r = len2(x, y); return Math.min(r - 0.66, rect(0.76, 0, 0.18, 0.17, 0.06)(r * Math.cos(t), r * Math.sin(t))); }, 0, 0.2, 0.06), cyl('z', [0, 0, 0], 1, 0.27)), hex('#8fa1c4'), 0.5)] },
  fullscreen: { yaw: -16, pitch: 10, parts: [
    part(1, ext(rect(0, 0, 1, 0.74, 0.17), 0, 0.12, 0.06), (x, y, z, n) => (n[2] > 0.6 && rect(0, 0, 0.86, 0.6, 0.08)(x, y) < 0 ? C.sky : C.dark), 0.4),
    part(2, ext((x, y) => { const a = Math.abs(x), b = Math.abs(y); return any(seg(0.34, 0.16, 0.62, 0.37, 0.075), seg(0.36, 0.39, 0.64, 0.39, 0.075), seg(0.64, 0.14, 0.64, 0.39, 0.075))(a, b); }, 0.14, 0.07, 0.04), K.paper, 0.1)] },
  infinity: { yaw: -10, parts: [part(1, ext(any(arc(-0.5, 0, 0.38, 0.15, 0, 359.9), arc(0.5, 0, 0.38, 0.15, 0, 359.9)), 0, 0.18, 0.1), C.gold, 0.6)] },

  // ----- przedmioty -----
  power: { yaw: -22, parts: [part(1, ext(bolt, 0, 0.2, 0.07), faced(C.yellow, C.orange), 0.5)] },
  coin: { yaw: -26, pitch: 10, parts: [part(1, cyl('z', [0, 0, 0], 0.16, 0.9, 0.05), C.gold, 0.6), part(2, ext(arc(0, 0, 0.76, 0.1, 0, 359.9), 0.15, 0.08, 0.05), C.yellow, 0.6), part(3, ext(poly(starPts(0, -0.03, 0.4, 0.2), 0.07), 0.15, 0.09, 0.05), C.yellow, 0.6)] },
  tax: { yaw: -26, pitch: 10, parts: [part(1, cyl('z', [0, 0, 0], 0.16, 0.9, 0.05), C.gold, 0.6), part(2, ext(arc(0, 0, 0.78, 0.08, 0, 359.9), 0.15, 0.08, 0.05), C.yellow, 0.6), part(3, ext(any(seg(-0.28, -0.38, 0.28, 0.38, 0.08), circle(-0.3, 0.26, 0.17), circle(0.3, -0.26, 0.17)), 0.15, 0.09, 0.04), hex('#9a5b12'), 0.2)] },
  save: { yaw: -18, pitch: 12, parts: [
    part(1, ext(poly([[-0.76, 0.76], [0.52, 0.76], [0.76, 0.52], [0.76, -0.76], [-0.76, -0.76]], 0.08), 0, 0.14, 0.05), C.blue, 0.4),
    part(2, ext(rect(-0.06, 0.54, 0.42, 0.27, 0.04), 0.13, 0.07, 0.03), (x, y) => (Math.abs(x - 0.14) < 0.09 && Math.abs(y - 0.54) < 0.18 ? K.slate : K.steel), 0.5),
    part(3, ext(rect(0, -0.33, 0.56, 0.42, 0.05), 0.13, 0.06, 0.03), (x, y) => (Math.abs(x) < 0.4 && (Math.abs(y + 0.2) < 0.045 || Math.abs(y + 0.42) < 0.045) ? K.lilac : K.paper), 0.1)] },
  load: { yaw: -20, pitch: 16, parts: [
    part(1, ext(any(rect(0, -0.05, 0.9, 0.62, 0.1), rect(-0.5, 0.58, 0.38, 0.16, 0.08)), -0.2, 0.08, 0.04), hex('#e79a1c'), 0.2),
    part(2, ext(rect(0.05, 0.16, 0.72, 0.62, 0.05), -0.03, 0.06, 0.03), (x, y) => (Math.abs(x - 0.05) < 0.5 && Math.abs(y - 0.58) < 0.045 ? K.lilac : K.paper), 0.1),
    part(3, (x, y, z) => ext(rect(0, -0.2, 0.92, 0.5, 0.1), 0.2, 0.08, 0.05)(x, y, z - (y + 0.7) * 0.22) * 0.95, C.yellow, 0.35)] },
  exportFile: { yaw: 38, pitch: 24, parts: [crate(hex('#d89a5b')), part(2, (x, y, z) => { const a = Math.SQRT1_2; return ext(arrowUp(-0.3, 1.05), 0, 0.15, 0.06)((x + z) * a, y, (z - x) * a); }, C.green, 0.4)] },
  importFile: { yaw: 38, pitch: 24, parts: [crate(hex('#d89a5b')), part(2, (x, y, z) => { const a = Math.SQRT1_2; return ext(arrowUp(0.98, 1.05, -1), 0, 0.15, 0.06)((x + z) * a, y, (z - x) * a); }, C.blue, 0.4)] },
  download: { pitch: 14, parts: [part(1, ext(arrowUp(0.9, 1.25, -1), 0, 0.17, 0.07), C.blue, 0.4), part(2, ext(any(seg(-0.78, -0.4, -0.78, -0.78, 0.13), seg(-0.78, -0.78, 0.78, -0.78, 0.13), seg(0.78, -0.4, 0.78, -0.78, 0.13)), 0, 0.2, 0.08), K.slate, 0.4)] },
  sound: { yaw: -20, parts: [
    part(1, ext(poly([[-0.85, 0.26], [-0.5, 0.26], [-0.05, 0.68], [-0.05, -0.68], [-0.5, -0.26], [-0.85, -0.26]], 0.08), 0, 0.22, 0.08), (x) => (x < -0.5 ? K.slate : K.indigo), 0.45),
    part(2, ext(any(arc(-0.02, 0, 0.42, 0.085, -45, 45), arc(-0.02, 0, 0.76, 0.085, -48, 48)), 0, 0.12, 0.06), C.yellow, 0.4)] },
  music: { yaw: -16, parts: [
    part(1, ext(any(...note), 0, 0.12, 0.06), C.pink, 0.4),
    part(1, any(ellipsoid([-0.58, -0.56, 0], [0.31, 0.24, 0.2]), ellipsoid([0.32, -0.41, 0], [0.31, 0.24, 0.2])), C.pink, 0.5)] },
  eye: { yaw: 0, pitch: 4, parts: [
    part(1, ext((x, y) => Math.max(len2(x, y + 0.72), len2(x, y - 0.72)) - 1.28, 0, 0.16, 0.12), (x, y) => (Math.max(len2(x, y + 0.72), len2(x, y - 0.72)) > 1.2 ? C.blue : K.paper), 0.2),
    part(2, ellipsoid([0, 0, 0.13], [0.37, 0.37, 0.14]), (x, y) => (len2(x + 0.12, y - 0.13) < 0.09 ? K.paper : len2(x, y) < 0.19 ? C.dark : C.sky), 0.3)] },
  person: { yaw: 0, pitch: 6, parts: [
    part(1, (x, y, z) => Math.max(ellipsoid([0, -0.85, 0], [0.78, 0.72, 0.5])(x, y, z), -0.92 - y), (x, y, z) => (z > 0 && Math.abs(x) < 0.2 - (-0.13 - y) * 0.8 ? K.paper : C.blue), 0.25),
    part(2, ellipsoid([0, 0.34, 0], [0.52, 0.52, 0.5]), (x, y, z) => face(K.skin, false)(x / 0.62, (y - 0.3) / 0.62, z), 0.15),
    part(3, minus(ellipsoid([0, 0.42, -0.04], [0.6, 0.58, 0.56]), (x, y, z) => Math.max(y - 0.55 - x * 0.16, 0.1 - z)), K.hair, 0.3)] },
  problems: { yaw: 0, pitch: 4, parts: [
    part(1, ellipsoid([0, 0, 0], [0.9, 0.9, 0.8]), face(C.gold, true), 0.4),
    part(2, soft(0.1, ellipsoid([0.52, -0.3, 0.62], [0.14, 0.15, 0.12]), cone([0.52, -0.28, 0.62], [0.5, 0.02, 0.62], 0.1, 0.02)), C.sky, 0.7)] },
  hand: { yaw: -8, pitch: 6, parts: [
    part(1, soft(0.09, box([0.04, -0.2, 0], [0.45, 0.4, 0.17], 0.17), cone([-0.29, 0.05, 0], [-0.36, 0.62, 0], 0.15, 0.14), cone([-0.05, 0.1, 0], [-0.06, 0.8, 0], 0.15, 0.14), cone([0.19, 0.1, 0], [0.23, 0.72, 0], 0.15, 0.14), cone([0.4, 0.02, 0], [0.5, 0.48, 0], 0.14, 0.13), cone([-0.28, -0.35, 0.04], [-0.78, 0.04, 0.08], 0.17, 0.145)), K.skin, 0.2),
    part(2, box([0.04, -0.78, 0], [0.44, 0.17, 0.24], 0.1), C.blue, 0.35)] },
  water: { yaw: 0, pitch: 4, parts: [part(1, soft(0.25, ellipsoid([0, -0.28, 0], [0.62, 0.62, 0.5]), cone([0, -0.05, 0], [0, 0.88, 0], 0.4, 0.05)), (x, y, z) => (z > 0 && Math.abs(len2(x, y + 0.28) - 0.42) < 0.055 && x > 0.02 && y < -0.3 ? hex('#a8e2ff') : K.water), 0.9)] },
  fireIcon: { yaw: 0, pitch: 4, parts: [
    part(1, soft(0.16, cone([0, -0.42, 0], [0.08, 0.92, 0], 0.56, 0.04), cone([-0.36, -0.36, 0], [-0.62, 0.42, 0], 0.34, 0.04), cone([0.38, -0.4, 0], [0.62, 0.22, 0], 0.32, 0.04)), (x, y) => mix3(C.red, C.orange, smooth(0.5, -0.5, y)), 0.3),
    part(2, soft(0.1, cone([0, -0.52, 0.36], [0.03, 0.26, 0.3], 0.34, 0.03), cone([-0.2, -0.5, 0.34], [-0.3, -0.06, 0.32], 0.18, 0.03)), C.yellow, 0.3)] },
  tornado: { yaw: 0, pitch: 16, parts: [0, 1, 2, 3, 4].map((k) => part(k + 1, ellipsoid([[0, 0.12, -0.06, 0.1, -0.02][k], 0.72 - k * 0.38, 0], [[0.95, 0.74, 0.52, 0.34, 0.18][k], [0.2, 0.18, 0.17, 0.16, 0.18][k], [0.6, 0.5, 0.38, 0.27, 0.16][k]]), k % 2 ? K.steel : hex('#93a9cf'), 0.35)) },
  smoke: { yaw: -20, pitch: 8, parts: [
    part(1, (x, y, z) => cylY([-0.3, -0.62, 0], 0.36, 0.3 - (y + 0.62) * 0.12, 0.03)(x, y, z) * 0.95, (x, y) => (y > -0.42 ? C.white : C.red), 0.2),
    part(2, soft(0.06, ellipsoid([-0.26, 0.05, 0], [0.32, 0.28, 0.28]), ellipsoid([0.08, 0.4, 0], [0.42, 0.36, 0.34]), ellipsoid([0.5, 0.62, 0], [0.36, 0.3, 0.3]), ellipsoid([-0.24, 0.56, -0.05], [0.3, 0.26, 0.26])), hex('#b4bfd2'), 0.15)] },

  // ----- narzędzia i kategorie -----
  road: { ...ISO, pitch: 46, parts: [
    slab(0.85, (x) => (Math.abs(x) < 0.44 ? (Math.abs(x) > 0.37 ? K.curb : null) : K.grass)),
    part(3, box([0.19, 0.17, 0.16], [0.13, 0.1, 0.27], 0.05), C.red, 0.5),
    part(3, box([0.19, 0.31, 0.12], [0.11, 0.08, 0.15], 0.05), C.glass, 0.5),
    part(4, any(cyl('f', [0.19, 0.06, 0.32], 0.15, 0.075), cyl('f', [0.19, 0.06, 0], 0.15, 0.075)), C.dark, 0)] },
  rail: { ...ISO, pitch: 46, parts: [
    slab(0.85, (x) => (Math.abs(x) < 0.5 ? hex('#b9ab95') : K.grass)),
    part(2, (x, y, z) => { const q = z - clamp(Math.round(z / 0.34), -2, 2) * 0.34; return box([0, 0.03, 0], [0.45, 0.06, 0.085], 0.02)(x, y, q); }, C.wood, 0.05),
    part(3, (x, y, z) => box([0.26, 0.13, 0], [0.055, 0.06, 0.85], 0.02)(Math.abs(x), y, z), K.steel, 0.5)] },
  wire: { yaw: -24, pitch: 10, parts: [
    part(1, cylY([0, 0, 0], 0.98, 0.1), C.wood, 0.1),
    part(2, any(box([0, 0.66, 0], [0.72, 0.08, 0.09], 0.03), box([0, 0.3, 0], [0.5, 0.07, 0.08], 0.03)), C.wood, 0.1),
    part(3, any(...[-0.6, 0.6].map((x) => cylY([x, 0.82, 0], 0.09, 0.08)), ...[-0.4, 0.4].map((x) => cylY([x, 0.44, 0], 0.08, 0.07))), C.sky, 0.5),
    part(4, ext((x, y) => bolt((x - 0.42) / 0.52, (y + 0.42) / 0.52) * 0.52, 0.3, 0.12, 0.05), faced(C.yellow, C.orange), 0.4)] },
  zoneR: { yaw: -30, pitch: 18, parts: house(1, 0, 0, 1, hex('#36b24a')) },
  zoneC: { yaw: -30, pitch: 18, parts: [
    part(1, box([0, 0.42, 0], [0.68, 0.42, 0.45], 0.03), (x, y, z, n) => {
      if (n[2] > 0.6 && y > 0.08 && y < 0.5) return Math.abs(x + 0.24) < 0.3 ? C.glass : Math.abs(x - 0.4) < 0.15 ? K.paper : hex('#2f8ff0');
      return n[1] > 0.6 ? K.steel : hex('#2f8ff0'); }, 0.2),
    part(2, box([0, 0.9, 0], [0.74, 0.1, 0.5], 0.04), K.paper, 0.2),
    awning(3, 0, 0.62, 0.6, 0.74, C.red, K.paper)] },
  zoneI: { yaw: -30, pitch: 18, parts: [...factory(1, 0, 0, 1, hex('#f2a516')), part(4, any(ellipsoid([0.46, 1.52, -0.18], [0.17, 0.14, 0.14]), ellipsoid([0.66, 1.68, -0.18], [0.21, 0.17, 0.17])), K.steel, 0.1)] },
  zones: { yaw: -28, pitch: 18, parts: [...house(1, -0.98, 0.1, 0.92, hex('#36b24a')), ...block(4, -0.08, -0.12, 0.34, 0.72, 0.34, hex('#2f8ff0'), K.steel), ...factory(7, 0.92, 0.1, 0.8, hex('#f2a516'))] },
  services: { yaw: -16, pitch: 8, parts: [
    part(1, ext(poly([[0, 0.88], [0.62, 0.68], [0.62, 0], [0.38, -0.52], [0, -0.82], [-0.38, -0.52], [-0.62, 0], [-0.62, 0.68]], 0.12), 0, 0.17, 0.08), (x, y, z, n) => (n[2] > 0.6 && poly([[0, 0.88], [0.62, 0.68], [0.62, 0], [0.38, -0.52], [0, -0.82], [-0.38, -0.52], [-0.62, 0], [-0.62, 0.68]])(x, y) < -0.04 ? C.blue : C.gold), 0.4),
    part(2, ext(poly(starPts(-0.05, 0.16, 0.38, 0.19), 0.07), 0.18, 0.09, 0.05), C.yellow, 0.4),
    part(3, cyl('z', [0.46, -0.52, 0.28], 0.13, 0.46, 0.06), K.paper, 0.2),
    part(4, ext(any(rect(0.46, -0.52, 0.1, 0.29, 0.03), rect(0.46, -0.52, 0.29, 0.1, 0.03)), 0.42, 0.06, 0.03), C.red, 0.2)] },
  nature: { yaw: 0, pitch: 10, parts: [
    part(1, cone([0, -0.95, 0], [0, -0.2, 0], 0.19, 0.13), C.wood, 0.05),
    part(2, soft(0.05, ellipsoid([0, 0.42, 0], [0.55, 0.5, 0.5]), ellipsoid([-0.44, 0.06, 0.05], [0.44, 0.38, 0.4]), ellipsoid([0.44, 0.08, 0.05], [0.44, 0.38, 0.4])), (x, y, z) => ([[-0.5, 0.1], [0.12, 0.56], [0.52, 0.2], [-0.16, 0.2], [0.2, -0.04], [-0.28, 0.6]].some(([a, b]) => z > 0 && len2(x - a, y - b) < 0.095) ? C.pink : y > 0.45 ? hex('#6fd05a') : K.leaf), 0.25)] },
  special: { yaw: 20, pitch: 34, parts: [
    part(1, (x, y, z) => { const q = len2(x / 1.0, z / 0.78), top = 0.02 + smooth(0.52, 1, q) * 0.46; return Math.max((q - 1) * 0.7, (0.56 - q) * 0.7, y - top, -0.32 - y) * 0.8 - 0.02; }, (x, y, z, n) => {
      const q = len2(x, z / 0.78); if (q > 0.97) return Math.abs(y - 0.02) < 0.08 ? K.paper : C.blue; const a = Math.floor(((Math.atan2(z / 0.78, x) / Math.PI + 1) / 2) * 12); return n[1] < 0.2 ? K.steel : [C.red, C.yellow, C.sky][a % 3]; }, 0.15),
    part(2, (x, y, z) => Math.max((len2(x, z / 0.78) - 0.6) * 0.7, Math.abs(y + 0.24) - 0.05), (x, y, z) => (Math.abs(x) < 0.025 || Math.abs(len2(x, z) - 0.16) < 0.022 ? K.paper : K.leaf), 0),
    part(3, any(...[[-0.84, -0.62], [0.84, -0.62], [0.84, 0.62], [-0.84, 0.62]].map(([x, z]) => cylY([x, 0.25, z], 0.58, 0.045))), K.steel, 0.2),
    part(4, any(...[[-0.84, -0.62], [0.84, -0.62], [0.84, 0.62], [-0.84, 0.62]].map(([x, z]) => box([x, 0.9, z], [0.16, 0.1, 0.09], 0.04))), C.yellow, 0.4)] },
  bulldozer: { yaw: -38, pitch: 20, parts: [
    part(1, (x, y, z) => ext(rect(-0.06, -0.52, 0.8, 0.27, 0.26), 0.46, 0.17, 0.05)(x, y, Math.abs(z)), (x, y, z, n) => {
      if (Math.abs(n[2]) > 0.6) { for (const c of [-0.6, -0.06, 0.48]) { const q = len2(x - c, y + 0.52); if (q < 0.07) return C.yellow; if (q < 0.17) return C.grey; } return C.dark; }
      const u = x / 0.17; return u - Math.floor(u) < 0.45 ? hex('#5a6078') : C.dark; }, 0.1),
    part(2, box([0.02, -0.18, 0], [0.7, 0.2, 0.34], 0.06), C.gold, 0.35),
    part(2, box([0.36, 0.08, 0], [0.36, 0.17, 0.3], 0.07), (x, y, z, n) => (Math.abs(n[2]) > 0.6 && Math.abs(y - 0.08) < 0.08 && Math.abs(x - 0.36) < 0.2 ? C.dark : C.yellow), 0.4),
    part(3, box([-0.3, 0.38, 0], [0.3, 0.38, 0.32], 0.05), (x, y, z, n) => (y > 0.22 && y < 0.66 && (Math.abs(n[2]) > 0.6 ? Math.abs(x + 0.3) < 0.21 : Math.abs(z) < 0.23) ? C.glass : C.yellow), 0.4),
    part(4, box([-0.3, 0.8, 0], [0.38, 0.07, 0.4], 0.05), C.orange, 0.3),
    part(5, cylY([0.46, 0.38, 0.13], 0.18, 0.055), C.dark, 0.2),
    part(6, (x, y, z) => box([0.86, -0.46, 0.4], [0.24, 0.06, 0.05], 0.03)(x, y, Math.abs(z)), C.orange, 0.2),
    part(7, (x, y, z) => box([1.1, -0.36, 0], [0.07, 0.42, 0.74], 0.05)(x - 0.35 * (y + 0.36) ** 2, y, z) * 0.85, (x, y) => (y < -0.68 ? K.paper : C.red), 0.4)] },

  // ----- nowe miasto -----
  newCity: { ...ISO, parts: [slab(0.92), ...house(2, 0.36, 0.42, 0.62, C.red), ...block(5, -0.42, -0.4, 0.3, 0.62, 0.3, C.sky, K.paper, 0.22), ...pine(8, -0.55, 0.5, 0.5),
    part(11, (x, y, z) => { const a = Math.SQRT1_2; return ext(any(seg(-0.3, 0, 0.3, 0, 0.13), seg(0, -0.3, 0, 0.3, 0.13)), 0, 0.12, 0.06)((x - 0.62) * a + (z + 0.62) * a, y - 1.05, (z + 0.62) * a - (x - 0.62) * a); }, C.green, 0.4)] },
  sizeS: { ...ISO, scale: 40, parts: [slab(0.66), ...house(2, 0, 0, 0.88, C.red)] },
  sizeM: { ...ISO, scale: 40, parts: [slab(0.88), ...house(2, 0.36, 0.38, 0.62, C.red), ...house(5, -0.42, 0.42, 0.56, C.blue), ...house(8, 0.4, -0.44, 0.56, C.orange), ...block(11, -0.42, -0.4, 0.27, 0.5, 0.27, C.sky, K.paper, 0.2)] },
  sizeL: { ...ISO, scale: 40, parts: [slab(1.08), ...house(2, 0.62, 0.66, 0.5, C.red), ...house(5, -0.04, 0.7, 0.46, C.blue), ...house(8, 0.68, 0, 0.46, C.orange), ...block(11, -0.62, 0.4, 0.23, 0.42, 0.23, C.cream, C.red, 0.2), ...block(14, 0.32, -0.62, 0.23, 0.5, 0.23, C.gold, K.paper, 0.2), ...block(17, -0.34, -0.36, 0.28, 0.82, 0.28, C.sky, K.paper, 0.22), ...pine(20, 0.1, 0.12, 0.45)] },
};
// jezdnia z przerywaną linią (kolor zależy też od z, więc osobno)
{
  const base = MODELS.road.parts[0];
  const col = base.col;
  base.col = (x, y, z, n) => col(x, y, z, n) || (Math.abs(x) < 0.04 && (((z + 5) / 0.36) % 1) < 0.55 ? K.paper : K.road);
}

// ---------- render ----------
function render(model) {
  const size = model.size || SIZE, line = size * LINE;
  const yaw = ((model.yaw === undefined ? -18 : model.yaw) * Math.PI) / 180, pitch = ((model.pitch === undefined ? 10 : model.pitch) * Math.PI) / 180;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const U = [cy, 0, sy], V = [sy * sp, cp, -cy * sp], W = [-sy * cp, sp, cy * cp];
  const axis = (a, b, c) => [0, 1, 2].map((k) => a * U[k] + b * V[k] + c * W[k]);
  const light = norm(axis(-0.5, 0.72, 0.62)), half = norm([0, 1, 2].map((k) => light[k] + W[k]));
  const parts = model.parts;
  const dist = (p) => { let d = 9, k = -1; for (let i = 0; i < parts.length; i++) { const v = parts[i].sdf(p[0], p[1], p[2]); if (v < d) { d = v; k = i; } } return [d, k]; };
  const FAR = 3;
  const cast = (u, v, eps) => {
    let t = FAR;
    for (let s = 0; s < 160 && t > -FAR; s++) {
      const p = [0, 1, 2].map((k) => u * U[k] + v * V[k] + t * W[k]);
      const [d, k] = dist(p);
      if (d < eps) return { t, k, p };
      t -= Math.max(d * 0.9, eps);
    }
    return null;
  };
  // kadr: zgrubny obrys modelu
  let lo = [9, 9], hi = [-9, -9];
  const G = 0.045;
  for (let v = -2.2; v <= 2.2; v += G) for (let u = -2.2; u <= 2.2; u += G) if (cast(u, v, 0.02)) { lo = [Math.min(lo[0], u), Math.min(lo[1], v)]; hi = [Math.max(hi[0], u), Math.max(hi[1], v)]; }
  const room = size - 2 * line - 4;
  const px = model.scale || room / (Math.max(hi[0] - lo[0], hi[1] - lo[1]) + 2 * G);
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  const w = size * SS, h = w;
  const col = new Float32Array(w * h * 4), dep = new Float32Array(w * h).fill(1e9), grp = new Int16Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const hit = cast(((x + 0.5) / SS - size / 2) / px + mid[0], -((y + 0.5) / SS - size / 2) / px + mid[1], 0.0025);
    if (!hit) continue;
    const { p } = hit, P = parts[hit.k], e = 0.003;
    const n = norm([P.sdf(p[0] + e, p[1], p[2]) - P.sdf(p[0] - e, p[1], p[2]), P.sdf(p[0], p[1] + e, p[2]) - P.sdf(p[0], p[1] - e, p[2]), P.sdf(p[0], p[1], p[2] + e) - P.sdf(p[0], p[1], p[2] - e)]);
    const c = typeof P.col === 'function' ? P.col(p[0], p[1], p[2], n) : P.col;
    let ao = 1;
    for (const s of [0.06, 0.16]) ao -= 0.2 * (1 - clamp(dist([0, 1, 2].map((k) => p[k] + n[k] * s))[0] / s, 0, 1));
    const s = smooth(-0.4, 0.85, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) * ao;
    const sh = (P.spec || 0) * Math.pow(Math.max(0, n[0] * half[0] + n[1] * half[1] + n[2] * half[2]), 34);
    const dark = [0.6, 0.6, 0.78], lit = [1.06, 1.045, 1.0], q = (y * w + x) * 4;
    for (let k = 0; k < 3; k++) col[q + k] = clamp(c[k] * mix(dark[k], lit[k], s) + sh, 0, 1);
    col[q + 3] = 1;
    dep[y * w + x] = -hit.t;
    grp[y * w + x] = P.g;
  }
  return { w: size, h: size, px: finish({ col, dep, grp, w, h }, SS, line, 0.012, 0.22) };
}

mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
if (only[0] === '--list') console.log(Object.keys(MODELS).join('\n'));
else for (const name in MODELS) {
  if (only.length && !only.some((o) => name === o || (o.endsWith('*') && name.startsWith(o.slice(0, -1))))) continue;
  writeFileSync(new URL(name + '.png', OUT), png(render(MODELS[name])));
  console.log(name);
}
