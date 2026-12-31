// Pojazdy i dworzec stylu Bajkowego: małe modele 3D (bryły SDF) renderowane do PNG we wszystkich kierunkach.
//   node tools/render_toys.mjs [nazwa...]        -> public/assets/sprites/veh_*.png, station.png
// Bez zależności. Jeden model = identyczny pojazd w każdym kierunku, więc nic nie "skacze" przy skręcie.
//
// Układ modelu: f = przód, r = prawo, z = góra; jednostka = bok kafla. Rzut 2:1 (kamera 30° nad horyzontem),
// środek pojazdu na ziemi wypada w środku obrazka – tak samo jak w src/render/vehicleArt.js i vehicles.js.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const OUT = new URL('../public/assets/sprites/', import.meta.url);
const PX = 64 * Math.SQRT2; // pikseli atlasu na jednostkę w płaszczyźnie ekranu
const SS = 4; // nadpróbkowanie
const S2 = Math.SQRT1_2;
const DIRS = { n: [-S2, -S2], ne: [0, -1], e: [S2, -S2], se: [1, 0], s: [S2, S2] };

// ---------- matematyka i bryły ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const len2 = (a, b) => Math.sqrt(a * a + b * b);
const len3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);
const hex = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255);

const box = (c, h, rad = 0.01) => (f, r, z) => {
  const x = Math.abs(f - c[0]) - h[0] + rad, y = Math.abs(r - c[1]) - h[1] + rad, w = Math.abs(z - c[2]) - h[2] + rad;
  return len3(Math.max(x, 0), Math.max(y, 0), Math.max(w, 0)) + Math.min(Math.max(x, y, w), 0) - rad;
};
const ellipsoid = (c, e) => (f, r, z) => {
  const x = (f - c[0]) / e[0], y = (r - c[1]) / e[1], w = (z - c[2]) / e[2];
  const k0 = len3(x, y, w), k1 = len3(x / e[0], y / e[1], w / e[2]);
  return k1 < 1e-9 ? -Math.min(...e) : (k0 * (k0 - 1)) / k1;
};
// stożek zaokrąglony: promień od r1 (w a) do r2 (w b)
const cone = (a, b, r1, r2) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  return (f, r, z) => {
    const p = [f - a[0], r - a[1], z - a[2]];
    const t = clamp((p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / L, 0, 1);
    return (len3(p[0] - d[0] * t, p[1] - d[1] * t, p[2] - d[2] * t) - mix(r1, r2, t)) * 0.9;
  };
};
// walec: oś 'f' | 'r' | 'z'
const cyl = (axis, c, half, rad, round = 0.006) => (f, r, z) => {
  const x = f - c[0], y = r - c[1], w = z - c[2];
  const al = axis === 'f' ? x : axis === 'r' ? y : w;
  const q = axis === 'f' ? len2(y, w) : axis === 'r' ? len2(x, w) : len2(x, y);
  const a = q - rad + round, b = Math.abs(al) - half + round;
  return Math.min(Math.max(a, b), 0) + len2(Math.max(a, 0), Math.max(b, 0)) - round;
};
const mirrorR = (sdf) => (f, r, z) => sdf(f, Math.abs(r), z);
// skrzydło: skośne i zwężane ku końcowi. s = odległość od kadłuba, h = grubość w poprzek, x = wzdłuż
const fin = (x, s, h, o) => {
  const t = clamp((s - o.s0) / (o.s1 - o.s0), 0, 1);
  const cx = o.x0 - o.sweep * t, half = mix(o.c0, o.c1, t);
  const a = Math.abs(x - cx) - half, b = Math.max(o.s0 - s, s - o.s1), c = Math.abs(h) - mix(o.th, o.th * 0.6, t);
  const m = Math.max(a, b, c);
  return (m > 0 ? len3(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) : m) * 0.72 - 0.006;
};

// ---------- modele: lista { sdf, col: kolor | (f,r,z,n)->kolor, spec, g: grupa obrysu } ----------
const C = {
  white: hex('#fbfcff'), blue: hex('#2b6be4'), sky: hex('#53b9ff'), navy: hex('#27406f'), red: hex('#ea3b33'), cream: hex('#fff1cf'),
  yellow: hex('#ffcb2e'), gold: hex('#f7b52c'), dark: hex('#3c4054'), grey: hex('#a9b3c4'), light: hex('#dfe6f0'), green: hex('#37a857'),
  orange: hex('#ff8f2c'), pink: hex('#ff7fb2'), purple: hex('#9a4fd6'), wood: hex('#b9793f'), glass: hex('#8fdcff'), pave: hex('#cfcabd'), brick: hex('#e8a05c'),
};

function plane() {
  const zc = 0.21;
  return { size: 1.75, parts: [
    { g: 1, spec: 0.5, sdf: (f, r, z) => Math.min(cone([-0.12, 0, zc], [0.44, 0, zc], 0.135, 0.125)(f, r, z), cone([-0.12, 0, zc], [-0.66, 0, zc + 0.055], 0.135, 0.04)(f, r, z)),
      col: (f, r, z) => {
        if (f > 0.455 && z > zc + 0.028 && z < zc + 0.092) return C.navy; // kabina
        if (f > 0.4 && f <= 0.455 && z > zc + 0.03 && z < zc + 0.085 && Math.abs(r) > 0.07) return C.navy;
        const w = (f + 0.44) / 0.088;
        if (f > -0.42 && f < 0.34 && Math.abs(z - zc - 0.042) < 0.022 && w - Math.floor(w) < 0.58) return C.sky;
        if (Math.abs(z - zc + 0.02) < 0.022) return C.blue; // pasek
        return z < zc - 0.075 ? C.light : C.white;
      } },
    { g: 2, spec: 0.25, sdf: (f, r, z) => fin(f, Math.abs(r), z - 0.165 - Math.abs(r) * 0.07, { x0: 0.06, s0: 0.05, s1: 0.72, sweep: 0.3, c0: 0.165, c1: 0.06, th: 0.02 }),
      col: (f, r) => (Math.abs(r) > 0.6 ? C.blue : f - 0.06 + (Math.abs(r) - 0.05) * 0.45 < -0.085 ? C.light : C.white) },
    { g: 3, spec: 0.2, sdf: (f, r, z) => fin(f, Math.abs(r), z - 0.285, { x0: -0.55, s0: 0.02, s1: 0.28, sweep: 0.13, c0: 0.085, c1: 0.04, th: 0.014 }), col: (f, r) => (Math.abs(r) > 0.22 ? C.blue : C.white) },
    { g: 4, spec: 0.3, sdf: (f, r, z) => fin(f, z, r, { x0: -0.5, s0: 0.26, s1: 0.58, sweep: 0.17, c0: 0.12, c1: 0.06, th: 0.018 }), col: (f, r, z) => (z > 0.43 && z < 0.475 ? C.yellow : C.blue) },
    { g: 5, spec: 0.5, sdf: mirrorR(cone([0.02, 0.31, 0.112], [0.17, 0.31, 0.112], 0.05, 0.058)), col: (f) => (f > 0.196 ? C.dark : f > 0.165 ? C.grey : C.white) },
    { g: 6, sdf: (f, r, z) => Math.min(cyl('r', [0.34, 0, 0.035], 0.018, 0.035)(f, r, z), cyl('r', [-0.1, 0.11, 0.035], 0.02, 0.037)(f, Math.abs(r), z)), col: C.dark },
  ] };
}

function ship() {
  const half = (f, z) => { // połowa szerokości kadłuba: ostry dziób, lekko zwężona rufa, burty rozchylone ku górze
    const bow = clamp((f - 0.05) / 0.53, 0, 1), st = clamp((-f - 0.38) / 0.17, 0, 1);
    return 0.2 * (1 - bow ** 2.3) * (1 - 0.32 * st ** 2) * (0.84 + z * 1.1);
  };
  const deck = (f) => 0.135 + 0.075 * smooth(0.12, 0.58, f) + 0.02 * smooth(-0.3, -0.52, f);
  return { size: 1.5, foam: true, parts: [
    { g: 1, spec: 0.35, sdf: (f, r, z) => Math.max((Math.abs(r) - half(f, z)) * 0.62, z - deck(f), -0.06 - z, -0.52 - f, f - 0.575) * 0.9,
      col: (f, r, z, n) => {
        const d = deck(f);
        if (n[2] > 0.7) return half(f, z) - Math.abs(r) < 0.026 || f < -0.49 ? C.white : C.wood;
        return z > d - 0.032 ? C.white : z < 0.045 ? C.navy : C.red;
      } },
    { g: 2, spec: 0.25, sdf: box([-0.13, 0, 0.22], [0.2, 0.115, 0.09], 0.02),
      col: (f, r, z, n) => { if (n[2] > 0.6) return C.light; const u = (Math.abs(n[0]) > 0.6 ? r + 0.4 : f + 0.4) / 0.082; return Math.abs(z - 0.235) < 0.026 && Math.abs(u - Math.floor(u) - 0.5) < 0.3 ? C.sky : C.white; } },
    { g: 3, spec: 0.25, sdf: box([-0.04, 0, 0.355], [0.1, 0.095, 0.052], 0.016),
      col: (f, r, z, n) => { if (n[2] > 0.6) return C.blue; const u = (Math.abs(n[0]) > 0.6 ? r + 0.4 : f + 0.4) / 0.07; return Math.abs(z - 0.36) < 0.023 && Math.abs(u - Math.floor(u) - 0.5) < 0.34 ? C.navy : C.white; } },
    { g: 3, sdf: box([-0.035, 0, 0.415], [0.122, 0.112, 0.014], 0.01), col: C.blue },
    { g: 4, spec: 0.3, sdf: cyl('z', [-0.235, 0, 0.39], 0.105, 0.052, 0.012), col: (f, r, z) => (z > 0.46 ? C.dark : z > 0.405 ? C.white : C.yellow) },
    { g: 5, sdf: (f, r, z) => { const q = len2(len2(f + 0.3, z - 0.215) - 0.032, Math.abs(r) - 0.125); return q - 0.013; }, col: (f, r, z) => (Math.abs(Math.sin(Math.atan2(z - 0.215, f + 0.3) * 2)) > 0.72 ? C.white : C.orange) },
    { g: 6, sdf: cone([0.3, 0, 0.17], [0.3, 0, 0.42], 0.011, 0.009), col: C.dark },
    { g: 7, sdf: (f, r, z) => Math.max(Math.abs(r) - 0.008, Math.abs(z - 0.385) - 0.032 * (1 - clamp((0.3 - f) / 0.13, 0, 1)), f - 0.3, 0.17 - f) * 0.7, col: C.yellow },
  ] };
}

const wheels = (list, rad, w, z = rad) => ({ g: 9, sdf: (f, r, zz) => { let d = 9; const s = cyl('r', [0, w, z], 0.018, rad); for (const x of list) d = Math.min(d, s(f - x, Math.abs(r), zz)); return d; } });

function loco() {
  return { size: 1.5, shadow: 0.3, parts: [
    { ...wheels([-0.29, -0.13, 0.05, 0.22], 0.076, 0.112), col: (f, r, z) => { let q = 9; for (const x of [-0.29, -0.13, 0.05, 0.22]) q = Math.min(q, len2(f - x, z - 0.076)); return q < 0.02 ? C.gold : q < 0.054 ? C.red : C.dark; } },
    { g: 1, sdf: box([0, 0, 0.115], [0.405, 0.1, 0.026], 0.01), col: C.dark },
    { g: 2, spec: 0.55, sdf: cyl('f', [0.11, 0, 0.25], 0.255, 0.112, 0.014), col: (f, r, z) => {
      if (f > 0.27) return f > 0.352 && len2(r, z - 0.25) < 0.075 ? C.grey : C.dark; // dymnica
      return Math.abs(f - 0.255) < 0.012 || Math.abs(f - 0.12) < 0.01 || Math.abs(f + 0.02) < 0.01 ? C.gold : C.blue; } },
    { g: 3, spec: 0.2, sdf: box([-0.26, 0, 0.285], [0.125, 0.128, 0.155], 0.014), col: (f, r, z, n) => {
      if (n[2] > 0.6) return C.red;
      const u = Math.abs(n[0]) > 0.6 ? (Math.abs(r) - 0.06) / 0.036 : (f + 0.26) / 0.068;
      return Math.abs(u) < 1 && Math.abs(z - 0.345) < 0.045 ? C.glass : Math.abs(z - 0.225) < 0.011 ? C.gold : C.blue; } },
    { g: 4, spec: 0.25, sdf: (f, r, z) => (len3(Math.max(Math.abs(f + 0.26) - 0.155, 0), 0, Math.max(0, len2(r, z - 0.29) - 0.18, 0.425 - z)) + Math.min(0, Math.max(len2(r, z - 0.29) - 0.18, 0.425 - z, Math.abs(f + 0.26) - 0.155))) * 0.95 - 0.006, col: C.red },
    { g: 5, spec: 0.4, sdf: (f, r, z) => Math.min(cone([0.275, 0, 0.35], [0.275, 0, 0.475], 0.034, 0.046)(f, r, z), cyl('z', [0.275, 0, 0.5], 0.016, 0.062)(f, r, z)), col: (f, r, z) => (z > 0.48 ? C.gold : C.dark) },
    { g: 6, spec: 0.7, sdf: ellipsoid([0.06, 0, 0.365], [0.052, 0.05, 0.052]), col: C.gold },
    { g: 7, sdf: (f, r, z) => Math.min(box([0.4, 0, 0.095], [0.018, 0.115, 0.034], 0.01)(f, r, z), box([-0.41, 0, 0.1], [0.012, 0.1, 0.026], 0.008)(f, r, z)), col: C.red },
    { g: 8, spec: 0.6, sdf: ellipsoid([0.36, 0, 0.365], [0.028, 0.032, 0.032]), col: (f) => (f > 0.365 ? C.yellow : C.gold) },
  ] };
}

function wagon(body, band) {
  return () => ({ size: 1.4, shadow: 0.3, dirs: ['se', 'e', 's'], parts: [
    { ...wheels([-0.29, -0.17, 0.17, 0.29], 0.058, 0.105), col: (f, r, z) => { let q = 9; for (const x of [-0.29, -0.17, 0.17, 0.29]) q = Math.min(q, len2(f - x, z - 0.058)); return q < 0.026 ? C.grey : C.dark; } },
    { g: 1, sdf: box([0, 0, 0.105], [0.4, 0.09, 0.022], 0.01), col: C.dark },
    { g: 2, spec: 0.25, sdf: box([0, 0, 0.25], [0.375, 0.126, 0.13], 0.02), col: (f, r, z, n) => {
      if (Math.abs(n[0]) > 0.6) return Math.abs(r) < 0.04 && z > 0.16 && z < 0.34 ? C.dark : Math.abs(Math.abs(r) - 0.08) < 0.024 && Math.abs(z - 0.29) < 0.035 ? C.glass : body;
      const u = (f + 0.36) / 0.12, q = Math.abs(u - Math.floor(u) - 0.5);
      if (Math.abs(z - 0.29) < 0.043 && q < 0.35) return C.glass;
      return Math.abs(z - 0.205) < 0.018 ? band : body; } },
    { g: 3, spec: 0.3, sdf: (f, r, z) => Math.max(len2(r, (z - 0.31) * 1.25) - 0.143, 0.365 - z, Math.abs(f) - 0.395) * 0.8 - 0.004, col: C.light },
  ] });
}

function car(body, kind) {
  return () => {
    const van = kind === 'van', bus = kind === 'bus';
    const L = bus ? 0.23 : 0.185, top = van || bus ? 0.205 : 0.168;
    const cab = van || bus ? [-0.012, L - 0.03] : [-0.025, 0.105];
    const parts = [
      { ...wheels([-L * 0.6, L * 0.6], 0.036, 0.078), col: (f, r, z) => (Math.min(len2(f + L * 0.6, z - 0.036), len2(f - L * 0.6, z - 0.036)) < 0.017 ? C.light : C.dark) },
      { g: 1, spec: 0.45, sdf: box([0, 0, 0.075], [L, 0.092, 0.042], 0.024), col: (f, r, z) => {
        if (f > L - 0.02 && Math.abs(Math.abs(r) - 0.057) < 0.022 && Math.abs(z - 0.085) < 0.016) return C.yellow;
        if (f < -L + 0.02 && Math.abs(Math.abs(r) - 0.06) < 0.02 && Math.abs(z - 0.085) < 0.014) return C.red;
        if (z < 0.052) return C.dark;
        if (van && Math.abs(z - 0.092) < 0.012) return C.pink;
        return body; } },
      { g: 1, spec: 0.35, sdf: (f, r, z) => box([cab[0], 0, 0.12], [cab[1] - Math.max(0, z - 0.11) * 0.55, 0.08 - Math.max(0, z - 0.11) * 0.28, top - 0.12], 0.018)(f, r, z) * 0.85,
        col: (f, r, z, n) => {
          if (n[2] > 0.72 || z > top - 0.013 || z < 0.112) return body;
          if (van && f < 0.02) return Math.abs(f + 0.07) < 0.05 && Math.abs(n[1]) > 0.5 ? C.pink : body;
          if (bus && Math.abs(n[1]) > 0.5) { const u = (f + 0.4) / 0.075; return Math.abs(u - Math.floor(u) - 0.5) < 0.38 ? C.glass : body; }
          return Math.abs(n[1]) > 0.5 && Math.abs(f - cab[0]) < 0.011 ? body : C.glass; } },
    ];
    if (kind === 'taxi') parts.push({ g: 3, sdf: box([-0.025, 0, 0.182], [0.018, 0.04, 0.014], 0.006), col: C.dark });
    if (van) parts.push({ g: 3, sdf: cone([-0.06, 0, 0.2], [-0.06, 0, 0.235], 0.012, 0.026), col: C.gold }, { g: 4, spec: 0.4, sdf: ellipsoid([-0.06, 0, 0.27], [0.034, 0.034, 0.03]), col: C.pink });
    return { size: 0.62, shadow: 0.32, line: 1.15, parts };
  };
}

// dworzec 1x1: przód (peron z zegarem) w stronę ry+ (lewa-dolna krawędź rombu)
function station() {
  const roof = (c, h, rise, ov) => (f, r, z) => { // dach dwuspadowy wzdłuż f
    const y = Math.abs(r - c[1]), slope = rise / (h[1] + ov), nl = 1 / len2(1, slope);
    const top = (z - (c[2] + rise - y * slope)) * nl;
    return Math.max(top, -(top + 0.035), Math.abs(f - c[0]) - h[0] - ov, y - h[1] - ov) - 0.004;
  };
  const gable = (c, h, rise) => (f, r, z) => { const y = Math.abs(r - c[1]), s = rise / h[1], nl = 1 / len2(1, s); return Math.max(y - h[1], Math.abs(f - c[0]) - h[0], (z - (c[2] + rise - y * s)) * nl, -z); };
  const win = (u, z, zc) => Math.abs(u) < 0.036 && z > zc - 0.05 && z < zc + 0.05;
  return { tile: true, height: 128, shadow: 0, parts: [
    { g: 1, sdf: box([0, 0, 0.0], [0.47, 0.47, 0.012], 0.005), col: (f, r) => { const a = (f + 1) / 0.157, b = (r + 1) / 0.157; return a - Math.floor(a) < 0.07 || b - Math.floor(b) < 0.07 ? hex('#b9b3a4') : C.pave; } },
    { g: 2, sdf: box([0, 0.36, 0.03], [0.46, 0.095, 0.03], 0.008), col: (f, r, z, n) => (n[2] > 0.6 ? (r > 0.42 ? C.yellow : hex('#e3dccb')) : C.grey) }, // peron
    { g: 3, spec: 0.1, sdf: gable([0, -0.07, 0.3], [0.33, 0.2], 0.17), col: (f, r, z, n) => {
      if (z < 0.06) return hex('#b86d45');
      if (n[1] > 0.6) { const u = Math.abs(Math.abs(f) - 0.2); if (win(u, z, 0.19)) return C.glass; if (win(u * 0.8, z, 0.19)) return C.white; if (Math.abs(f) < 0.055 && z < 0.24) return C.blue; if (Math.abs(f) < 0.072 && z < 0.258) return C.white; }
      if (n[0] > 0.6) { const u = Math.abs(Math.abs(r + 0.07) - 0.09); if (win(u, z, 0.19)) return C.glass; if (win(u * 0.8, z, 0.19)) return C.white; }
      return C.cream; } },
    { g: 4, spec: 0.12, sdf: roof([0, -0.07, 0.3], [0.33, 0.2], 0.185, 0.05), col: (f, r, z) => { const u = (f + 1) / 0.06; return u - Math.floor(u) < 0.16 ? hex('#c92f2a') : C.red; } },
    // wieżyczka z zegarem
    { g: 5, spec: 0.1, sdf: box([0, 0.07, 0.36], [0.095, 0.095, 0.2], 0.008), col: (f, r, z, n) => {
      if (n[1] > 0.6 || n[0] > 0.6) { const u = n[1] > 0.6 ? f : r - 0.07; const q = len2(u, z - 0.475); if (q < 0.062) { if (Math.abs(u) < 0.008 && z > 0.47 && z < 0.52) return C.dark; if (Math.abs(z - 0.475) < 0.008 && u > -0.004 && u < 0.036) return C.dark; return C.white; } if (q < 0.075) return C.navy; }
      return z < 0.3 && Math.abs(f) < 0.055 && n[1] > 0.6 && z < 0.24 ? C.blue : C.cream; } },
    { g: 6, spec: 0.2, sdf: (f, r, z) => { const q = Math.max(Math.abs(f), Math.abs(r - 0.07)), t = (z - 0.56) / 0.17; return Math.max(q - 0.125 * (1 - t), -(z - 0.555)) * 0.7; }, col: C.blue },
    { g: 7, spec: 0.6, sdf: ellipsoid([0, 0.07, 0.745], [0.022, 0.022, 0.022]), col: C.gold },
    // wiata peronu
    { g: 8, spec: 0.2, sdf: (f, r, z) => box([0, 0.33, 0.265 - (r - 0.33) * 0.16], [0.44, 0.105, 0.012], 0.006)(f, r, z) * 0.95, col: (f) => { const u = (f + 1) / 0.11; return Math.floor(u) % 2 ? C.white : C.blue; } },
    { g: 9, sdf: (f, r, z) => Math.min(cyl('z', [0.38, 0.4, 0.15], 0.11, 0.012)(Math.abs(f), r, z), 9), col: C.navy },
    // ławka, walizki, krzaczki
    { g: 10, sdf: box([0.24, 0.35, 0.09], [0.07, 0.022, 0.012], 0.005), col: C.wood },
    { g: 11, sdf: box([-0.23, 0.36, 0.095], [0.035, 0.022, 0.034], 0.008), col: C.orange },
    { g: 12, sdf: (f, r, z) => Math.min(ellipsoid([0.4, -0.14, 0.05], [0.06, 0.1, 0.07])(f, r, z), ellipsoid([0.4, 0.09, 0.045], [0.055, 0.06, 0.055])(f, r, z), ellipsoid([-0.4, -0.02, 0.05], [0.055, 0.12, 0.07])(f, r, z)), col: (f, r, z) => (Math.sin(f * 90 + r * 60) * Math.sin(r * 110 - z * 80) > 0.55 ? C.pink : hex('#58b43a')) },
  ] };
}

// rogatka przy przejeździe: słupek ze światłami i ramię w stronę f, uniesione o kąt a
function gate(a, lamps) {
  return () => {
    const cs = Math.cos(a), sn = Math.sin(a);
    return { size: 1.3, shadow: 0.25, line: 1.1, dirs: ['ne', 'se'], parts: [
      { g: 1, sdf: cyl('z', [0, 0, 0.13], 0.13, 0.02), col: (f, r, z) => (Math.floor(z / 0.045) % 2 ? C.white : C.dark) },
      { g: 1, sdf: box([-0.03, 0, 0.12], [0.045, 0.03, 0.035], 0.01), col: C.dark },
      { g: 2, sdf: (f, r, z) => { const x = f * cs + (z - 0.13) * sn, y = -f * sn + (z - 0.13) * cs; return box([0.21, 0, 0], [0.2, 0.014, 0.019], 0.006)(x, r, y); },
        col: (f, r, z) => (Math.floor((f * cs + (z - 0.13) * sn) / 0.075) % 2 ? C.white : C.red) },
      { g: 3, sdf: box([0, 0, 0.29], [0.075, 0.075, 0.034], 0.014), col: C.dark },
      { g: 3, spec: 0.5, sdf: (f, r, z) => Math.min(...[[0.045, 0.045], [-0.045, 0.045], [0.045, -0.045], [-0.045, -0.045]].map(([x, y]) => len3(f - x * 1.35, r - y * 1.35, z - 0.29) - 0.03)), col: lamps ? hex('#ff3b2e') : hex('#8e2a2a') },
    ] };
  };
}

const MODELS = {
  plane, ship, loco,
  gate0: gate(1.35, false), gate1: gate(0.65, true), gate2: gate(0, false), gate3: gate(0, true),
  wagon: wagon(C.green, C.cream),
  wagonb: wagon(C.yellow, C.orange),
  car0: car(C.red), car1: car(C.sky), car2: car(C.yellow, 'taxi'), car3: car(C.green, 'bus'), car4: car(C.white, 'van'), car5: car(C.purple),
  station,
};

// ---------- render ----------
const CAM = [Math.cos(Math.PI / 6) * S2, Math.cos(Math.PI / 6) * S2, 0.5]; // kierunek do kamery
const RIGHT = [S2, -S2, 0];
const UP = [-0.5 * S2, -0.5 * S2, Math.cos(Math.PI / 6)];
const norm = (v) => { const l = len3(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const LIGHT = norm([-0.62 * RIGHT[0] + 0.42 * S2, -0.62 * RIGHT[1] + 0.42 * S2, 0.86]);
const HALF = norm([LIGHT[0] + CAM[0], LIGHT[1] + CAM[1], LIGHT[2] + CAM[2]]);
const INK = hex('#2a2745');

function render(model, vec) {
  const W = model.tile ? 128 : Math.ceil((model.size * PX) / 2) * 2;
  const H = model.tile ? model.height : W;
  const ox = W / 2, oy = model.tile ? H - 32 : H / 2; // piksel punktu (0,0,0)
  const w = W * SS, h = H * SS;
  const toModel = (x, y, z) => [x * vec[0] + y * vec[1], -x * vec[1] + y * vec[0], z];
  const parts = model.parts;
  const dist = (p) => { let d = 9, k = -1; for (let i = 0; i < parts.length; i++) { const v = parts[i].sdf(p[0], p[1], p[2]); if (v < d) { d = v; k = i; } } return [d, k]; };
  const col = new Float32Array(w * h * 4), dep = new Float32Array(w * h).fill(1e9), grp = new Int16Array(w * h).fill(-1);
  const cam = toModel(...CAM), li = toModel(...LIGHT), ha = toModel(...HALF);
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const u = ((px + 0.5) / SS - ox) / PX, v = -((py + 0.5) / SS - oy) / PX;
    const base = toModel(RIGHT[0] * u + UP[0] * v, RIGHT[1] * u + UP[1] * v, UP[2] * v);
    let t = 1.6, hit = -1;
    let p = null;
    for (let s = 0; s < 110 && t > -1.6; s++) {
      p = [base[0] + cam[0] * t, base[1] + cam[1] * t, base[2] + cam[2] * t];
      if (p[2] < -0.02) break;
      const [d, k] = dist(p);
      if (d < 0.0012) { hit = k; break; }
      t -= Math.max(d, 0.001);
    }
    const q = (py * w + px) * 4;
    if (hit < 0) {
      // ziemia: cień pod kołami albo piana wokół kadłuba
      if (!model.shadow && !model.foam) continue;
      const tg = -base[2] / cam[2];
      const g = [base[0] + cam[0] * tg, base[1] + cam[1] * tg, 0];
      const d = dist([g[0], g[1], 0.012])[0];
      if (model.foam) {
        const wob = 0.012 * Math.sin(g[0] * 17 + 0.6) + 0.008 * Math.sin(g[1] * 23 + 1);
        const a = d < 0.034 + wob ? 0.92 : d < 0.08 + wob ? 0.42 : 0;
        if (a) { col[q] = 1; col[q + 1] = 1; col[q + 2] = 1; col[q + 3] = a; }
      } else {
        const a = model.shadow * (1 - smooth(0, 0.07, d));
        if (a > 0) { col[q] = 0.08; col[q + 1] = 0.08; col[q + 2] = 0.16; col[q + 3] = a; }
      }
      continue;
    }
    const e = 0.0016, P = parts[hit];
    const n = norm([P.sdf(p[0] + e, p[1], p[2]) - P.sdf(p[0] - e, p[1], p[2]), P.sdf(p[0], p[1] + e, p[2]) - P.sdf(p[0], p[1] - e, p[2]), P.sdf(p[0], p[1], p[2] + e) - P.sdf(p[0], p[1], p[2] - e)]);
    const c = typeof P.col === 'function' ? P.col(p[0], p[1], p[2], n) : P.col;
    const ndl = n[0] * li[0] + n[1] * li[1] + n[2] * li[2];
    // zasłonięcie otoczenia: ciemniej w zakamarkach
    let ao = 1;
    for (const s of [0.03, 0.08]) ao -= 0.24 * (1 - clamp(dist([p[0] + n[0] * s, p[1] + n[1] * s, p[2] + n[2] * s])[0] / s, 0, 1));
    const s = smooth(-0.35, 0.85, ndl) * ao;
    const sp = (P.spec || 0) * Math.pow(Math.max(0, n[0] * ha[0] + n[1] * ha[1] + n[2] * ha[2]), 38);
    const lo = [0.6, 0.6, 0.78], hi = [1.06, 1.045, 1.0];
    for (let k = 0; k < 3; k++) col[q + k] = clamp(c[k] * mix(lo[k], hi[k], s) + sp, 0, 1);
    col[q + 3] = 1;
    dep[py * w + px] = -t;
    grp[py * w + px] = P.g;
  }
  // obrys: piksel dalszy obok bliższej części (albo tło obok pojazdu) dostaje ciemną linię
  const rad = (model.line || 1.35) * SS;
  const ring = [];
  for (let a = 0; a < 16; a++) for (const k of [0.5, 1]) ring.push([Math.round(Math.cos((a * Math.PI) / 8) * rad * k), Math.round(Math.sin((a * Math.PI) / 8) * rad * k)]);
  const out = new Float32Array(col);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let outer = false, inner = false;
    for (const [dx, dy] of ring) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X;
      if (grp[j] < 0) continue;
      if (grp[i] < 0) { outer = true; break; }
      const full = dx * dx + dy * dy > rad * rad * 0.5;
      if (!full && ((grp[j] !== grp[i] && dep[j] < dep[i] + 0.004) || dep[j] < dep[i] - 0.09)) { inner = true; break; }
    }
    if (!outer && !inner) continue;
    const k = i * 4, a = outer ? 1 : 0.72;
    for (let c = 0; c < 3; c++) out[k + c] = mix(out[k + c], INK[c], a);
    out[k + 3] = 1;
  }
  // zmniejszenie z wagą alfy
  const px = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const k = ((y * SS + j) * w + x * SS + i) * 4, al = out[k + 3]; r += out[k] * al; g += out[k + 1] * al; b += out[k + 2] * al; a += al; }
    if (a <= 0) continue;
    const k = (y * W + x) * 4;
    px[k] = Math.round((r / a) * 255); px[k + 1] = Math.round((g / a) * 255); px[k + 2] = Math.round((b / a) * 255); px[k + 3] = Math.round((a / SS / SS) * 255);
  }
  return model.tile ? { w: W, h: H, px } : trim(W, H, px);
}

// przycięcie symetrycznie względem środka (środek obrazka = środek pojazdu)
function trim(w, h, px) {
  let mx = 2, my = 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 2) { mx = Math.max(mx, Math.abs(x + 0.5 - w / 2) + 1); my = Math.max(my, Math.abs(y + 0.5 - h / 2) + 1); }
  const W = Math.min(w, Math.ceil(mx) * 2), H = Math.min(h, Math.ceil(my) * 2), out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) px.copy(out, y * W * 4, ((y + (h - H) / 2) * w + (w - W) / 2) * 4, ((y + (h - H) / 2) * w + (w - W) / 2 + W) * 4);
  return { w: W, h: H, px: out };
}

function png({ w, h, px }) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 1; for (let x = 0; x < w * 4; x++) raw[y * (w * 4 + 1) + 1 + x] = (px[y * w * 4 + x] - (x >= 4 ? px[y * w * 4 + x - 4] : 0)) & 255; }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(data.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const only = process.argv.slice(2);
for (const name in MODELS) {
  if (only.length && !only.some((o) => name.startsWith(o))) continue;
  const model = MODELS[name]();
  if (model.tile) {
    const img = render(model, [1, 0]);
    writeFileSync(new URL(name + '.png', OUT), png(img));
    console.log(name, img.w + 'x' + img.h);
    continue;
  }
  for (const d of model.dirs || Object.keys(DIRS)) {
    const img = render(model, DIRS[d]);
    writeFileSync(new URL('veh_' + name + '_' + d + '.png', OUT), png(img));
    console.log('veh_' + name + '_' + d, img.w + 'x' + img.h);
  }
}
