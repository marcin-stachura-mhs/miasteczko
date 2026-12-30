/**
 * Proceduralnie rysowane grafiki (Canvas 2D, w rozdzielczości ART_SCALE=2 -> kafel 128x64).
 * Kafle łączące się z sąsiadami (drogi, tory, linie, brzegi wody) muszą być geometrycznie precyzyjne,
 * więc rysujemy je w kodzie. Budynki i drzewa mają tu tylko wersje zapasowe – właściwe grafiki to PNG z Codexa.
 *
 * Każdy sprite: { name, canvas, oy } – oy = ile pikseli obrazu wystaje NAD górny wierzchołek rombu podstawy.
 */
import { hash2, createRng } from '../core/rng.js';

const TW = 128;
const TH = 64;

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  return { canvas, ctx: canvas.getContext('2d') };
}

// punkt (a,b) w lokalnych współrzędnych kafla (0..n) -> piksele obrazu; z = wysokość w pikselach
function pt(n, top, a, b, z) {
  return [n * 64 + (a - b) * 64, top + (a + b) * 32 - (z || 0)];
}

function poly(ctx, n, top, pts, fill) {
  ctx.beginPath();
  for (let k = 0; k < pts.length; k++) {
    const p = pt(n, top, pts[k][0], pts[k][1], pts[k][2]);
    if (k === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
}

// romb lekko powiększony, żeby nie było szczelin między kaflami
function groundDiamond(ctx, color, top) {
  const t = top || 0;
  ctx.beginPath();
  ctx.moveTo(64, t - 1.5);
  ctx.lineTo(TW + 3, t + 32);
  ctx.lineTo(64, t + TH + 1.5);
  ctx.lineTo(-3, t + 32);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function clipDiamond(ctx) {
  ctx.beginPath();
  ctx.moveTo(64, -1);
  ctx.lineTo(TW + 2, 32);
  ctx.lineTo(64, TH + 1);
  ctx.lineTo(-2, 32);
  ctx.closePath();
  ctx.clip();
}

function speckle(ctx, seed, colors, count, size) {
  const rng = createRng(seed);
  for (let k = 0; k < count; k++) {
    const a = rng();
    const b = rng();
    const p = pt(1, 0, a, b);
    ctx.fillStyle = colors[k % colors.length];
    ctx.fillRect(p[0], p[1], size, size * 0.6);
  }
}

// ---------- teren ----------

const GRASS = '#74c35a';

function paintGrass(variant) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  groundDiamond(ctx, GRASS);
  ctx.save();
  clipDiamond(ctx);
  speckle(ctx, 11 + variant * 7, ['#82cf63', '#68b350', '#8fd46e', '#5fa847'], 26 + variant * 6, 3);
  if (variant === 2) speckle(ctx, 99, ['#ffe066', '#ffffff', '#ff9ec7'], 5, 3);
  ctx.restore();
  return { canvas, oy: 0 };
}

// maska: bity N,E,S,W (w obróconym widoku) – ustawiony bit = sąsiad jest wodą
function paintWater(mask, frame) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  groundDiamond(ctx, '#3f9fe3');
  ctx.save();
  clipDiamond(ctx);
  speckle(ctx, 300 + frame * 13, ['#6cc0f5', '#5ab3ef'], 10, 5);
  const sand = '#e9d9a0';
  const shore = 0.16;
  const edges = [
    [1, [[0, 0], [1, 0], [1, shore], [0, shore]]],
    [2, [[1, 0], [1, 1], [1 - shore, 1], [1 - shore, 0]]],
    [4, [[0, 1], [1, 1], [1, 1 - shore], [0, 1 - shore]]],
    [8, [[0, 0], [0, 1], [shore, 1], [shore, 0]]],
  ];
  // przy brzegu: jaśniejsza płycizna, potem pasek piasku
  for (const [bit, pts] of edges) {
    if (mask & bit) continue;
    const shallow = pts.map(([a, b]) => [
      a === 1 - shore ? 1 - shore * 1.8 : a === shore ? shore * 1.8 : a,
      b === 1 - shore ? 1 - shore * 1.8 : b === shore ? shore * 1.8 : b,
    ]);
    ctx.globalAlpha = 0.35;
    poly(ctx, 1, 0, shallow, '#9ad8f7');
    ctx.globalAlpha = 1;
    poly(ctx, 1, 0, pts, sand);
  }
  ctx.restore();
  return { canvas, oy: 0 };
}

// ramiona drogi/torów od środka kafla do krawędzi
function arms(mask) {
  const list = [];
  if (mask & 1) list.push([0.5, 0, 'b']); // N: b 0..0.5
  if (mask & 2) list.push([1, 0.5, 'a']); // E: a 0.5..1
  if (mask & 4) list.push([0.5, 1, 'b']); // S
  if (mask & 8) list.push([0, 0.5, 'a']); // W
  return list;
}

function band(ctx, mask, w, color) {
  const lo = 0.5 - w;
  const hi = 0.5 + w;
  const m = mask === 0 ? 5 : mask; // samotny kawałek rysujemy jako odcinek
  if (m & 1) poly(ctx, 1, 0, [[lo, 0], [hi, 0], [hi, hi], [lo, hi]], color);
  if (m & 4) poly(ctx, 1, 0, [[lo, lo], [hi, lo], [hi, 1], [lo, 1]], color);
  if (m & 2) poly(ctx, 1, 0, [[lo, lo], [1, lo], [1, hi], [lo, hi]], color);
  if (m & 8) poly(ctx, 1, 0, [[0, lo], [hi, lo], [hi, hi], [0, hi]], color);
  poly(ctx, 1, 0, [[lo, lo], [hi, lo], [hi, hi], [lo, hi]], color);
}

function paintRoad(mask, bridge) {
  const { canvas, ctx } = makeCanvas(TW, TH + (bridge ? 10 : 0));
  if (bridge) {
    // cień i filary mostu
    ctx.globalAlpha = 0.25;
    band(ctx, mask, 0.36, '#0b3a5c');
    ctx.globalAlpha = 1;
  }
  band(ctx, mask, 0.36, bridge ? '#b9a58a' : '#cfcabd');
  band(ctx, mask, 0.29, '#5d6270');
  // linia środkowa
  ctx.strokeStyle = '#f5f1e3';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 5]);
  const straightNS = (mask & 5) && !(mask & 10);
  const straightEW = (mask & 10) && !(mask & 5);
  const lines = [];
  if (straightNS || mask === 0) lines.push([[0.5, 0], [0.5, 1]]);
  if (straightEW) lines.push([[0, 0.5], [1, 0.5]]);
  for (const [p0, p1] of lines) {
    const a = pt(1, 0, p0[0], p0[1]);
    const b = pt(1, 0, p1[0], p1[1]);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (bridge) {
    ctx.strokeStyle = '#8a6d4a';
    ctx.lineWidth = 2;
    for (const [side] of [[0.5 - 0.36], [0.5 + 0.36]]) {
      if (straightEW || (mask & 10 && !(mask & 5))) {
        line(ctx, [0, side], [1, side], 5);
      } else {
        line(ctx, [side, 0], [side, 1], 5);
      }
    }
  }
  return { canvas, oy: 0 };
}

function line(ctx, p0, p1, z) {
  const a = pt(1, 0, p0[0], p0[1], z);
  const b = pt(1, 0, p1[0], p1[1], z);
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

function paintRail(mask, bridge) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  band(ctx, mask, 0.24, bridge ? '#9c8468' : '#a89a86');
  const m = mask === 0 ? 5 : mask;
  ctx.strokeStyle = '#6b4a2e';
  ctx.lineWidth = 3;
  const sleepers = 5;
  for (const [ea, eb, axis] of arms(m)) {
    for (let k = 0; k < sleepers; k++) {
      const t = 0.08 + (k / sleepers) * 0.42;
      if (axis === 'b') {
        const b = eb === 0 ? 0.5 - t : 0.5 + t;
        line(ctx, [0.32, b], [0.68, b]);
      } else {
        const a = ea === 0 ? 0.5 - t : 0.5 + t;
        line(ctx, [a, 0.32], [a, 0.68]);
      }
    }
  }
  ctx.strokeStyle = '#d6dde6';
  ctx.lineWidth = 1.8;
  for (const [ea, eb, axis] of arms(m)) {
    for (const off of [0.41, 0.59]) {
      if (axis === 'b') line(ctx, [off, eb], [off, 0.5]);
      else line(ctx, [ea, off], [0.5, off]);
    }
  }
  return { canvas, oy: 0 };
}

const POLE_H = 44;

function paintWire(mask) {
  const { canvas, ctx } = makeCanvas(TW, TH + POLE_H);
  const top = POLE_H;
  const c = pt(1, top, 0.5, 0.5);
  // słup
  ctx.fillStyle = '#7a5434';
  ctx.fillRect(c[0] - 2, c[1] - POLE_H + 6, 4, POLE_H - 6);
  ctx.fillStyle = '#5c3d22';
  ctx.fillRect(c[0] - 12, c[1] - POLE_H + 8, 24, 3);
  // przewody do krawędzi
  ctx.strokeStyle = '#2b2b2b';
  ctx.lineWidth = 1.4;
  const ends = [];
  if (mask & 1) ends.push([0.5, 0]);
  if (mask & 2) ends.push([1, 0.5]);
  if (mask & 4) ends.push([0.5, 1]);
  if (mask & 8) ends.push([0, 0.5]);
  for (const [a, b] of ends) {
    const e = pt(1, top, a, b, POLE_H - 9);
    ctx.beginPath();
    ctx.moveTo(c[0], c[1] - POLE_H + 9);
    ctx.quadraticCurveTo((c[0] + e[0]) / 2, (c[1] - POLE_H + 9 + e[1]) / 2 + 4, e[0], e[1]);
    ctx.stroke();
  }
  return { canvas, oy: POLE_H };
}

const ZONE_COLORS = { 1: '#36b24a', 2: '#2f8ff0', 3: '#f2a516' };

function paintZoneLot(zone) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  groundDiamond(ctx, GRASS);
  ctx.save();
  clipDiamond(ctx);
  ctx.globalAlpha = 0.28;
  groundDiamond(ctx, ZONE_COLORS[zone]);
  ctx.globalAlpha = 1;
  ctx.restore();
  ctx.strokeStyle = ZONE_COLORS[zone];
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  poly(ctx, 1, 0, [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]]);
  ctx.stroke();
  ctx.setLineDash([]);
  // mały symbol strefy w środku
  const c = pt(1, 0, 0.5, 0.5);
  ctx.fillStyle = ZONE_COLORS[zone];
  ctx.globalAlpha = 0.9;
  if (zone === 1) {
    ctx.beginPath();
    ctx.moveTo(c[0], c[1] - 10);
    ctx.lineTo(c[0] + 9, c[1] - 2);
    ctx.lineTo(c[0] + 6, c[1] - 2);
    ctx.lineTo(c[0] + 6, c[1] + 6);
    ctx.lineTo(c[0] - 6, c[1] + 6);
    ctx.lineTo(c[0] - 6, c[1] - 2);
    ctx.lineTo(c[0] - 9, c[1] - 2);
    ctx.closePath();
    ctx.fill();
  } else if (zone === 2) {
    ctx.fillRect(c[0] - 8, c[1] - 6, 16, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(c[0] - 5, c[1] - 3, 10, 4);
  } else {
    ctx.fillRect(c[0] - 9, c[1] - 2, 18, 8);
    ctx.fillRect(c[0] + 3, c[1] - 12, 5, 10);
  }
  ctx.globalAlpha = 1;
  return { canvas, oy: 0 };
}

function paintRubble() {
  const { canvas, ctx } = makeCanvas(TW, TH);
  groundDiamond(ctx, '#a39b88');
  ctx.save();
  clipDiamond(ctx);
  speckle(ctx, 5, ['#7d7465', '#c4bba7', '#5e574b', '#8b5e3c'], 40, 6);
  ctx.restore();
  return { canvas, oy: 0 };
}

function paintPlate(n, color) {
  const { canvas, ctx } = makeCanvas(TW * n, TH * n);
  ctx.beginPath();
  ctx.moveTo(n * 64, -1);
  ctx.lineTo(n * 128 + 2, n * 32);
  ctx.lineTo(n * 64, n * 64 + 1);
  ctx.lineTo(-2, n * 32);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  return { canvas, oy: 0 };
}

function paintHighlight() {
  const { canvas, ctx } = makeCanvas(TW, TH);
  groundDiamond(ctx, '#ffffff');
  return { canvas, oy: 0 };
}

function paintSolid() {
  const { canvas, ctx } = makeCanvas(8, 8);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 8, 8);
  return { canvas, oy: 0 };
}

// ---------- efekty ----------

function paintFire(frame) {
  const { canvas, ctx } = makeCanvas(TW, TH + 70);
  const top = 70;
  const rng = createRng(frame * 31 + 7);
  const flames = [
    ['#ff5a1f', 26, 52],
    ['#ff9a1f', 18, 40],
    ['#ffe14d', 10, 24],
  ];
  for (let f = 0; f < 3; f++) {
    const cx = 64 + (rng() - 0.5) * 30;
    const cy = top + 36 + (rng() - 0.5) * 10;
    for (const [color, w, h] of flames) {
      const hh = h * (0.8 + rng() * 0.5);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(cx - w / 2, cy);
      ctx.quadraticCurveTo(cx - w / 2, cy - hh * 0.6, cx + (rng() - 0.5) * 8, cy - hh);
      ctx.quadraticCurveTo(cx + w / 2, cy - hh * 0.6, cx + w / 2, cy);
      ctx.closePath();
      ctx.fill();
    }
  }
  return { canvas, oy: top };
}

function paintIconPower() {
  const { canvas, ctx } = makeCanvas(52, 52);
  ctx.fillStyle = '#e53935';
  ctx.beginPath();
  ctx.arc(26, 26, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffeb3b';
  ctx.beginPath();
  ctx.moveTo(29, 8);
  ctx.lineTo(14, 29);
  ctx.lineTo(25, 29);
  ctx.lineTo(21, 45);
  ctx.lineTo(38, 22);
  ctx.lineTo(27, 22);
  ctx.closePath();
  ctx.fill();
  return { canvas, oy: 0 };
}

function paintIconRoad() {
  const { canvas, ctx } = makeCanvas(52, 52);
  ctx.fillStyle = '#fb8c00';
  ctx.beginPath();
  ctx.arc(26, 26, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(12, 24, 28, 10);
  ctx.fillRect(16, 17, 18, 9);
  ctx.fillStyle = '#333';
  ctx.beginPath();
  ctx.arc(18, 36, 4, 0, Math.PI * 2);
  ctx.arc(34, 36, 4, 0, Math.PI * 2);
  ctx.fill();
  return { canvas, oy: 0 };
}

function paintSparkle() {
  const { canvas, ctx } = makeCanvas(32, 32);
  ctx.fillStyle = '#fff6a8';
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const r = k % 2 ? 5 : 15;
    const ang = (k / 8) * Math.PI * 2 - Math.PI / 2;
    const x = 16 + Math.cos(ang) * r;
    const y = 16 + Math.sin(ang) * r;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  return { canvas, oy: 0 };
}

function paintCar(color, axis) {
  const { canvas, ctx } = makeCanvas(40, 34);
  // mały prostopadłościan wzdłuż osi a lub b
  const L = 0.34;
  const W = 0.18;
  const box = axis === 'a' ? [L, W] : [W, L];
  const n = 0.5;
  const top = 6;
  const tr = (a, b, z) => {
    const p = pt(n, top, a, b, z);
    return [p[0] - 12, p[1]];
  };
  const a0 = 0.5 - box[0] / 2;
  const a1 = 0.5 + box[0] / 2;
  const b0 = 0.5 - box[1] / 2;
  const b1 = 0.5 + box[1] / 2;
  const h = 9;
  const face = (pts, col) => {
    ctx.beginPath();
    pts.forEach((p, k) => {
      const q = tr(p[0], p[1], p[2]);
      if (k === 0) ctx.moveTo(q[0], q[1]);
      else ctx.lineTo(q[0], q[1]);
    });
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
  };
  face([[a0, b1, 0], [a1, b1, 0], [a1, b1, h], [a0, b1, h]], shade(color, -0.25));
  face([[a1, b0, 0], [a1, b1, 0], [a1, b1, h], [a1, b0, h]], shade(color, -0.1));
  face([[a0, b0, h], [a1, b0, h], [a1, b1, h], [a0, b1, h]], color);
  // szyby
  const s = 0.25;
  const ia0 = axis === 'a' ? a0 + box[0] * s : a0;
  const ia1 = axis === 'a' ? a1 - box[0] * s : a1;
  const ib0 = axis === 'b' ? b0 + box[1] * s : b0;
  const ib1 = axis === 'b' ? b1 - box[1] * s : b1;
  face([[ia0, ib0, h + 0.5], [ia1, ib0, h + 0.5], [ia1, ib1, h + 0.5], [ia0, ib1, h + 0.5]], '#bfe6ff');
  return { canvas, oy: 0 };
}

function paintTornado() {
  const { canvas, ctx } = makeCanvas(90, 150);
  for (let k = 0; k < 14; k++) {
    const t = k / 13;
    const w = 12 + t * 60;
    const y = 140 - t * 130;
    ctx.fillStyle = k % 2 ? 'rgba(120,120,130,0.75)' : 'rgba(160,160,170,0.75)';
    ctx.beginPath();
    ctx.ellipse
      ? ctx.ellipse(45 + Math.sin(k) * 6, y, w / 2, 7, 0, 0, Math.PI * 2)
      : ctx.arc(45, y, w / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  return { canvas, oy: 0 };
}

// ---------- zapasowe budynki (gdy brak PNG) ----------

function shade(hex, amt) {
  const v = parseInt(hex.slice(1), 16);
  let r = (v >> 16) & 255;
  let g = (v >> 8) & 255;
  let b = v & 255;
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  r = f(r);
  g = f(g);
  b = f(b);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

// [rozmiar, wysokość ścian, kolor ścian, kolor dachu, dach spadzisty, kolor działki]
const FALLBACK = {
  res1_a: [1, 22, '#f4ead7', '#d9443b', true, GRASS],
  res1_b: [1, 20, '#f6d66b', '#3b7bd9', true, GRASS],
  res1_c: [1, 20, '#b07a4f', '#4c9a3f', true, GRASS],
  res2_a: [1, 38, '#f2e2c4', '#e07a2f', true, GRASS],
  res2_b: [1, 40, '#f3a9c4', '#6c5a8e', true, GRASS],
  res3_a: [1, 110, '#efe3c8', '#9a8f7a', false, '#cfcabd'],
  res3_b: [1, 125, '#a9d4f2', '#5f8a4f', false, '#cfcabd'],
  com1_a: [1, 24, '#fff3e0', '#d84b4b', false, '#cfcabd'],
  com1_b: [1, 24, '#ffc6dc', '#9b59b6', false, '#cfcabd'],
  com2_a: [1, 52, '#e8f3f1', '#1fa39a', false, '#cfcabd'],
  com2_b: [1, 28, '#f7f7f7', '#f08a24', false, '#cfcabd'],
  com3_a: [1, 160, '#5aa9e6', '#2c6fa8', false, '#b8b8b8'],
  com3_b: [1, 145, '#f4e5b5', '#c9a43a', false, '#b8b8b8'],
  ind1_a: [1, 24, '#b9c2c9', '#6f7a84', false, '#b5ad98'],
  ind1_b: [1, 22, '#c99a6b', '#7d5a3c', true, '#b5ad98'],
  ind2_a: [1, 34, '#b55a3c', '#6b4a3a', false, '#b5ad98'],
  ind2_b: [1, 36, '#f2c94c', '#8a8f96', false, '#b5ad98'],
  ind3_a: [1, 48, '#9aa3ab', '#f08a24', false, '#a39b88'],
  park: [1, 0, '', '', false, '#5fbf4f'],
  police: [2, 40, '#e8f0ff', '#2d5fbf', false, '#cfcabd'],
  fire: [2, 44, '#e04b3b', '#8a2a20', false, '#cfcabd'],
  school: [2, 42, '#ffd85e', '#c7553a', true, GRASS],
  hospital: [2, 64, '#ffffff', '#e0e6ee', false, '#cfcabd'],
  playground: [2, 0, '', '', false, '#5fbf4f'],
  wind: [1, 0, '', '', false, GRASS],
  solar: [2, 0, '', '', false, GRASS],
  coal_plant: [3, 60, '#a8573b', '#5b5b5b', false, '#8f897b'],
  stadium: [3, 34, '#e9e9e9', '#3fa34d', false, '#cfcabd'],
  port: [3, 20, '#d9d9d9', '#7a8a99', false, '#9aa3ab'],
  airport: [4, 30, '#eef3f7', '#8fb4cc', false, '#9aa3ab'],
};

export const BUILDING_SPRITE_NAMES = Object.keys(FALLBACK);
export const TREE_SPRITE_NAMES = ['tree_a', 'tree_b', 'tree_c'];

function paintBuildingFallback(name) {
  const [n, h, wall, roof, pitched, lot] = FALLBACK[name];
  const roofH = pitched ? 26 * n : 0;
  const extra = name === 'wind' ? 150 : name === 'coal_plant' ? 140 : h + roofH + 10;
  const top = extra;
  const { canvas, ctx } = makeCanvas(TW * n, TH * n + top);
  poly(ctx, n, top, [[0, 0], [n, 0], [n, n], [0, n]], lot);
  const face = (pts, col) => poly(ctx, n, top, pts, col);

  if (name === 'park' || name === 'playground') {
    const rng = createRng(name.length);
    for (let k = 0; k < 6 * n; k++) treeBlob(ctx, n, top, 0.15 + rng() * (n - 0.3), 0.15 + rng() * (n - 0.3), 14);
    if (name === 'park') face([[0.35, 0.35], [0.65, 0.35], [0.65, 0.65], [0.35, 0.65]], '#7fd0f5');
    return { canvas, oy: top };
  }
  if (name === 'wind') {
    const base = pt(1, top, 0.5, 0.5);
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(base[0] - 3, base[1] - 120, 6, 120);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    for (let k = 0; k < 3; k++) {
      const ang = (k / 3) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(base[0], base[1] - 120);
      ctx.lineTo(base[0] + Math.cos(ang) * 44, base[1] - 120 + Math.sin(ang) * 44);
      ctx.stroke();
    }
    return { canvas, oy: top };
  }
  if (name === 'solar') {
    for (let r = 0; r < 4; r++) {
      const b0 = 0.2 + r * 0.42;
      face([[0.2, b0, 6], [1.8, b0, 6], [1.8, b0 + 0.25, 0], [0.2, b0 + 0.25, 0]], '#2f5fb3');
    }
    return { canvas, oy: top };
  }

  const m = 0.12 * (n === 1 ? 1 : 0.6);
  const a0 = m;
  const a1 = n - m;
  const b0 = m;
  const b1 = n - m;
  face([[a0, b1, 0], [a1, b1, 0], [a1, b1, h], [a0, b1, h]], shade(wall, -0.22));
  face([[a1, b0, 0], [a1, b1, 0], [a1, b1, h], [a1, b0, h]], shade(wall, -0.06));
  // okna
  const floors = Math.max(1, Math.floor(h / 14));
  ctx.fillStyle = h > 90 ? '#d8f0ff' : '#7cc3f0';
  for (let f = 0; f < floors; f++) {
    const z0 = 5 + f * (h - 6) / floors;
    const z1 = z0 + Math.min(8, (h - 6) / floors - 4);
    const cols = 3 * n;
    for (let k = 0; k < cols; k++) {
      const t0 = a0 + ((k + 0.25) / cols) * (a1 - a0);
      const t1 = a0 + ((k + 0.75) / cols) * (a1 - a0);
      face([[t0, b1, z0], [t1, b1, z0], [t1, b1, z1], [t0, b1, z1]], ctx.fillStyle);
      const s0 = b0 + ((k + 0.25) / cols) * (b1 - b0);
      const s1 = b0 + ((k + 0.75) / cols) * (b1 - b0);
      face([[a1, s0, z0], [a1, s1, z0], [a1, s1, z1], [a1, s0, z1]], ctx.fillStyle);
    }
  }
  if (pitched) {
    const bm = (b0 + b1) / 2;
    const r = roofH;
    face([[a0, b0, h], [a1, b0, h], [a1, bm, h + r], [a0, bm, h + r]], shade(roof, -0.15));
    face([[a1, b0, h], [a1, b1, h], [a1, bm, h + r]], shade(wall, 0.05));
    face([[a0, b1, h], [a1, b1, h], [a1, bm, h + r], [a0, bm, h + r]], roof);
  } else {
    face([[a0, b0, h], [a1, b0, h], [a1, b1, h], [a0, b1, h]], roof);
  }
  if (name === 'coal_plant') {
    for (const [a, b] of [[0.7, 0.7], [1.5, 0.6]]) {
      const p = pt(n, top, a, b, h);
      ctx.fillStyle = '#9e9e9e';
      ctx.fillRect(p[0] - 9, p[1] - 70, 18, 70);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.arc(p[0], p[1] - 80, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (name === 'hospital' || name === 'fire' || name === 'police') {
    const p = pt(n, top, n / 2, n / 2, h);
    ctx.fillStyle = name === 'hospital' ? '#e53935' : name === 'police' ? '#1e88e5' : '#ffd54f';
    ctx.fillRect(p[0] - 12, p[1] - 4, 24, 8);
    ctx.fillRect(p[0] - 4, p[1] - 12, 8, 24);
  }
  return { canvas, oy: top };
}

function treeBlob(ctx, n, top, a, b, r) {
  const p = pt(n, top, a, b);
  ctx.fillStyle = '#7a5434';
  ctx.fillRect(p[0] - 2, p[1] - r, 4, r);
  ctx.fillStyle = '#3e9b3a';
  ctx.beginPath();
  ctx.arc(p[0], p[1] - r - r * 0.6, r * 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5cbf4a';
  ctx.beginPath();
  ctx.arc(p[0] - r * 0.3, p[1] - r - r * 0.8, r * 0.5, 0, Math.PI * 2);
  ctx.fill();
}

function paintTreeFallback(name) {
  const top = 80;
  const { canvas, ctx } = makeCanvas(TW, TH + top);
  if (name === 'tree_b') {
    const p = pt(1, top, 0.5, 0.5);
    ctx.fillStyle = '#6b4a2e';
    ctx.fillRect(p[0] - 3, p[1] - 14, 6, 14);
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = k % 2 ? '#2f7d3a' : '#276b31';
      ctx.beginPath();
      ctx.moveTo(p[0], p[1] - 80 + k * 18);
      ctx.lineTo(p[0] + 24 - k * 2, p[1] - 30 + k * 10);
      ctx.lineTo(p[0] - 24 + k * 2, p[1] - 30 + k * 10);
      ctx.closePath();
      ctx.fill();
    }
  } else if (name === 'tree_c') {
    treeBlob(ctx, 1, top, 0.35, 0.45, 16);
    treeBlob(ctx, 1, top, 0.65, 0.6, 20);
  } else {
    treeBlob(ctx, 1, top, 0.5, 0.5, 26);
  }
  return { canvas, oy: top };
}

// ---------- lista wszystkich sprite'ów proceduralnych ----------

export const CAR_COLORS = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#ffffff', '#8e24aa'];

export function proceduralSprites() {
  const list = [];
  const add = (name, fn) => list.push({ name, make: fn });
  for (let v = 0; v < 3; v++) add('grass_' + v, () => paintGrass(v));
  for (let m = 0; m < 16; m++) {
    add('water_' + m, () => paintWater(m, 0));
    add('road_' + m, () => paintRoad(m, false));
    add('bridge_' + m, () => paintRoad(m, true));
    add('rail_' + m, () => paintRail(m, false));
    add('wire_' + m, () => paintWire(m));
  }
  for (let z = 1; z <= 3; z++) add('zone_' + z, () => paintZoneLot(z));
  add('rubble', paintRubble);
  add('hl', paintHighlight);
  add('white', paintSolid);
  for (let f = 0; f < 4; f++) add('fire_' + f, () => paintFire(f));
  add('icon_power', paintIconPower);
  add('icon_road', paintIconRoad);
  add('sparkle', paintSparkle);
  add('tornado', paintTornado);
  for (let n = 1; n <= 4; n++) add('plate_' + n, () => paintPlate(n, '#cfcabd'));
  CAR_COLORS.forEach((col, k) => {
    add('car_' + k + '_a', () => paintCar(col, 'a'));
    add('car_' + k + '_b', () => paintCar(col, 'b'));
  });
  for (const name of BUILDING_SPRITE_NAMES) add(name, () => paintBuildingFallback(name));
  for (const name of TREE_SPRITE_NAMES) add(name, () => paintTreeFallback(name));
  return list;
}

export { hash2 };
