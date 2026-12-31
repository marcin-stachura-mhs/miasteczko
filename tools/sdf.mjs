// Wspólny silnik małych modeli 3D (bryły SDF) dla render_toys.mjs (pojazdy) i render_icons.mjs (ikony interfejsu).
import { deflateSync } from 'node:zlib';

// ---------- matematyka i bryły ----------
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const len2 = (a, b) => Math.sqrt(a * a + b * b);
export const len3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);
export const hex = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255);

export const box = (c, h, rad = 0.01) => (f, r, z) => {
  const x = Math.abs(f - c[0]) - h[0] + rad, y = Math.abs(r - c[1]) - h[1] + rad, w = Math.abs(z - c[2]) - h[2] + rad;
  return len3(Math.max(x, 0), Math.max(y, 0), Math.max(w, 0)) + Math.min(Math.max(x, y, w), 0) - rad;
};
export const ellipsoid = (c, e) => (f, r, z) => {
  const x = (f - c[0]) / e[0], y = (r - c[1]) / e[1], w = (z - c[2]) / e[2];
  const k0 = len3(x, y, w), k1 = len3(x / e[0], y / e[1], w / e[2]);
  return k1 < 1e-9 ? -Math.min(...e) : (k0 * (k0 - 1)) / k1;
};
// stożek zaokrąglony: promień od r1 (w a) do r2 (w b)
export const cone = (a, b, r1, r2) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  return (f, r, z) => {
    const p = [f - a[0], r - a[1], z - a[2]];
    const t = clamp((p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / L, 0, 1);
    return (len3(p[0] - d[0] * t, p[1] - d[1] * t, p[2] - d[2] * t) - mix(r1, r2, t)) * 0.9;
  };
};
// walec: oś 'f' | 'r' | 'z'
export const cyl = (axis, c, half, rad, round = 0.006) => (f, r, z) => {
  const x = f - c[0], y = r - c[1], w = z - c[2];
  const al = axis === 'f' ? x : axis === 'r' ? y : w;
  const q = axis === 'f' ? len2(y, w) : axis === 'r' ? len2(x, w) : len2(x, y);
  const a = q - rad + round, b = Math.abs(al) - half + round;
  return Math.min(Math.max(a, b), 0) + len2(Math.max(a, 0), Math.max(b, 0)) - round;
};
export const norm = (v) => { const l = len3(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

// ---------- kolory zabawek ----------
export const INK = hex('#2a2745'); // obrys
export const C = {
  white: hex('#fbfcff'), blue: hex('#2b6be4'), sky: hex('#53b9ff'), navy: hex('#27406f'), red: hex('#ea3b33'), cream: hex('#fff1cf'),
  yellow: hex('#ffcb2e'), gold: hex('#f7b52c'), dark: hex('#3c4054'), grey: hex('#a9b3c4'), light: hex('#dfe6f0'), green: hex('#37a857'),
  orange: hex('#ff8f2c'), pink: hex('#ff7fb2'), purple: hex('#9a4fd6'), wood: hex('#b9793f'), glass: hex('#8fdcff'), pave: hex('#cfcabd'), brick: hex('#e8a05c'),
};

/**
 * Obrys i zmniejszenie obrazu: { col (RGBA 0..1), dep (głębokość), grp (grupa części), w, h } w nadpróbkowaniu SS -> bajty RGBA.
 * line = grubość obrysu w pikselach wyniku; near/far = skok głębokości, od którego krawędź wewnątrz modelu dostaje linię.
 */
export function finish({ col, dep, grp, w, h }, SS, line, near = 0.004, far = 0.09) {
  const W = w / SS, H = h / SS;
  // obrys: piksel dalszy obok bliższej części (albo tło obok pojazdu) dostaje ciemną linię
  const rad = line * SS;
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
      if (!full && ((grp[j] !== grp[i] && dep[j] < dep[i] + near) || dep[j] < dep[i] - far)) { inner = true; break; }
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
  return px;
}

export function png({ w, h, px }) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 1; for (let x = 0; x < w * 4; x++) raw[y * (w * 4 + 1) + 1 + x] = (px[y * w * 4 + x] - (x >= 4 ? px[y * w * 4 + x - 4] : 0)) & 255; }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(data.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
