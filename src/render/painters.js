/**
 * Proceduralnie rysowane grafiki (Canvas 2D, w rozdzielczości ART_SCALE=2 -> kafel 128x64).
 * Kafle łączące się z sąsiadami (drogi, tory, linie, brzegi wody) muszą być geometrycznie precyzyjne,
 * więc rysujemy je w kodzie. Budynki i drzewa mają tu tylko wersje zapasowe – właściwe grafiki to PNG z Codexa.
 *
 * Każdy sprite: { name, canvas, oy } – oy = ile pikseli obrazu wystaje NAD górny wierzchołek rombu podstawy.
 */
import { hash2, createRng } from '../core/rng.js';
import { vehicleSprites } from './vehicleArt.js';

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

// ---------- woda i brzegi ----------
// Woda = kafel bazowy + nakładane kawałki brzegu (4 krawędzie, 4 wklęsłe i 4 wypukłe narożniki).
// Kawałki są ciągłe na granicach kafli, a zaokrąglone narożniki łagodzą "schodki" izometrii.

const WATER = '#3f9fe3';
const SAND = '#eedc9a';
const SHALLOW = '#8fd6f6';

function paintWaterBase(variant) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  groundDiamond(ctx, WATER);
  ctx.save();
  clipDiamond(ctx);
  const rng = createRng(300 + variant * 17);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.5;
  for (let k = 0; k < 3; k++) {
    const p = pt(1, 0, 0.15 + rng() * 0.7, 0.15 + rng() * 0.7);
    ctx.beginPath();
    ctx.moveTo(p[0] - 7, p[1]);
    ctx.quadraticCurveTo(p[0] - 3.5, p[1] - 3, p[0], p[1]);
    ctx.quadraticCurveTo(p[0] + 3.5, p[1] + 3, p[0] + 7, p[1]);
    ctx.stroke();
  }
  ctx.restore();
  return { canvas, oy: 0 };
}

// odległość linii piasku od krawędzi, falująca; okres dzieli 1, więc pasuje do sąsiednich kafli
function shoreDepth(t) {
  return 0.17 + 0.03 * Math.sin(t * Math.PI * 4);
}

// krawędź k (0=N,1=E,2=S,3=W): (t, d) -> (a, b), d = odległość od krawędzi
function edgePoint(k, t, d) {
  if (k === 0) return [t, d];
  if (k === 1) return [1 - d, t];
  if (k === 2) return [t, 1 - d];
  return [d, t];
}

function pathAB(ctx, pts) {
  ctx.beginPath();
  pts.forEach((q, i) => {
    const p = pt(1, 0, q[0], q[1]);
    if (i === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  });
}

function paintShoreEdge(k) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  ctx.save();
  clipDiamond(ctx);
  const N = 24;
  const band = (d0, d1) => {
    const pts = [];
    for (let i = 0; i <= N; i++) pts.push(edgePoint(k, i / N, d0(i / N)));
    for (let i = N; i >= 0; i--) pts.push(edgePoint(k, i / N, d1(i / N)));
    return pts;
  };
  ctx.globalAlpha = 0.55;
  pathAB(ctx, band(() => 0, (t) => shoreDepth(t) + 0.15));
  ctx.fillStyle = SHALLOW;
  ctx.fill();
  ctx.globalAlpha = 1;
  pathAB(ctx, band(() => -0.02, shoreDepth));
  ctx.fillStyle = SAND;
  ctx.fill();
  const foam = [];
  for (let i = 0; i <= N; i++) foam.push(edgePoint(k, i / N, shoreDepth(i / N) + 0.015));
  pathAB(ctx, foam);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  return { canvas, oy: 0 };
}

const CORNERS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [0, 0],
]; // NE, SE, SW, NW (wierzchołki prawy, dolny, lewy, górny)

function quarterDisc(k, r) {
  const [ca, cb] = CORNERS[k];
  const pts = [[ca, cb]];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const ang = (i / N) * (Math.PI / 2);
    const da = Math.cos(ang) * r;
    const db = Math.sin(ang) * r;
    pts.push([ca === 0 ? da : 1 - da, cb === 0 ? db : 1 - db]);
  }
  return pts;
}

// wklęsły narożnik: obie sąsiednie krawędzie to ląd – zaokrąglenie wnętrza zatoczki
function paintShoreInner(k) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  ctx.save();
  clipDiamond(ctx);
  pathAB(ctx, quarterDisc(k, 0.34));
  ctx.fillStyle = SAND;
  ctx.fill();
  const arc = quarterDisc(k, 0.35).slice(1);
  pathAB(ctx, arc);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  return { canvas, oy: 0 };
}

// wypukły narożnik: ląd tylko po przekątnej – mały cypelek piasku
function paintShoreOuter(k) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  ctx.save();
  clipDiamond(ctx);
  ctx.globalAlpha = 0.55;
  pathAB(ctx, quarterDisc(k, 0.36));
  ctx.fillStyle = SHALLOW;
  ctx.fill();
  ctx.globalAlpha = 1;
  pathAB(ctx, quarterDisc(k, 0.2));
  ctx.fillStyle = SAND;
  ctx.fill();
  pathAB(ctx, quarterDisc(k, 0.21).slice(1));
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  return { canvas, oy: 0 };
}

// Brzeg po przekątnej: kafel z lądem na dwóch sąsiednich krawędziach (narożnik k) w połowie zarasta trawą,
// więc schodki rzeki układają się w prostą linię zamiast "ząbków".
// tip = sąsiedni kafel wody, którego linia dotyka tylko wierzchołkiem k (ciągłość piasku między kolejnymi skosami).
function paintShoreDiagonal(k, tip) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  const [ca, cb] = CORNERS[k];
  const ua = ca ? -1 : 1;
  const ub = cb ? -1 : 1;
  const from = tip ? -0.5 : 0;
  // t = położenie wzdłuż linii brzegu, d = odległość w głąb wody
  const at = (t, d) => {
    const e = d * Math.SQRT1_2;
    return tip ? [ca + ua * (e - t), cb + ub * (e + t)] : [ca + ua * (1 - t + e), cb + ub * (t + e)];
  };
  // okres 1 i najwęziej na styku kafli – pasuje do shoreDepth na prostych brzegach
  const depth = (t) => 0.165 - 0.034 * Math.cos(t * Math.PI * 2);
  const N = 30;
  const curve = (fn) => {
    const pts = [];
    for (let i = 0; i <= N; i++) pts.push(at(from + i / N, fn(from + i / N)));
    return pts;
  };
  const back = [at(from + 1.1, -1), at(from - 0.1, -1)];
  ctx.save();
  clipDiamond(ctx);
  ctx.globalAlpha = 0.55;
  pathAB(ctx, curve((t) => depth(t) + 0.11).concat(back));
  ctx.fillStyle = SHALLOW;
  ctx.fill();
  ctx.globalAlpha = 1;
  pathAB(ctx, curve(depth).concat(back));
  ctx.fillStyle = SAND;
  ctx.fill();
  pathAB(ctx, curve((t) => depth(t) + 0.015));
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (!tip) {
    pathAB(ctx, curve(() => 0).concat(back));
    ctx.fillStyle = GRASS;
    ctx.fill();
    ctx.clip();
    speckle(ctx, 41 + k * 5, ['#82cf63', '#68b350', '#8fd46e', '#5fa847'], 30, 3);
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

// narożnik kafla, przy którym stykają się dwa sąsiednie ramiona (bity masek: N=1, E=2, S=4, W=8)
const ROAD_TURNS = [
  [3, [1, 0]],
  [6, [1, 1]],
  [12, [0, 1]],
  [9, [0, 0]],
];

// łuk wokół punktu k (lokalne współrzędne kafla) od kierunku u1 do u2, promień r -> lista punktów
function arcPts(k, u1, u2, r, steps) {
  const out = [];
  for (let j = 0; j <= steps; j++) {
    const f = (j / steps) * Math.PI * 0.5;
    const c = Math.cos(f);
    const s = Math.sin(f);
    out.push([k[0] + r * (c * u1[0] + s * u2[0]), k[1] + r * (c * u1[1] + s * u2[1])]);
  }
  return out;
}

// wektory jednostkowe od narożnika k w głąb kafla (wzdłuż obu jego krawędzi)
function cornerAxes(k) {
  return [[k[0] ? -1 : 1, 0], [0, k[1] ? -1 : 1]];
}

// zakręt: ćwiartka pierścienia wokół narożnika kafla, środek drogi w połowie krawędzi (promień 0.5)
function curveBand(ctx, k, w, color) {
  const [u1, u2] = cornerAxes(k);
  const outer = arcPts(k, u1, u2, 0.5 + w, 16);
  const inner = arcPts(k, u1, u2, 0.5 - w, 16).reverse();
  poly(ctx, 1, 0, outer.concat(inner), color);
}

// ukośny odcinek (schodki zakrętów): od połowy jednej krawędzi do połowy drugiej, na krawędziach tej samej
// szerokości co prosta droga, więc styka się bez szwów z prostymi, łukami i kolejnymi odcinkami ukośnymi
function diagonalBand(ctx, k, w, color) {
  const [u1, u2] = cornerAxes(k);
  const at = (u, r) => [k[0] + r * u[0], k[1] + r * u[1]];
  poly(ctx, 1, 0, [at(u1, 0.5 - w), at(u1, 0.5 + w), at(u2, 0.5 + w), at(u2, 0.5 - w)], color);
}

function paintRoadDiagonal(mask) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  const k = ROAD_TURNS.filter((t) => t[0] === mask)[0][1];
  diagonalBand(ctx, k, 0.36, '#cfcabd');
  diagonalBand(ctx, k, 0.29, '#5d6270');
  const [u1, u2] = cornerAxes(k);
  ctx.strokeStyle = '#f5f1e3';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 5]);
  line(ctx, [k[0] + 0.5 * u1[0], k[1] + 0.5 * u1[1]], [k[0] + 0.5 * u2[0], k[1] + 0.5 * u2[1]]);
  ctx.setLineDash([]);
  return { canvas, oy: 0 };
}

// zaokrąglony krawężnik na skrzyżowaniu: wypełnia kąt wklęsły między ramionami łukiem wokół narożnika kafla
function fillet(ctx, k, w, color) {
  const [u1, u2] = cornerAxes(k);
  const r = 0.5 - w;
  const corner = [0.5 + (k[0] ? w : -w), 0.5 + (k[1] ? w : -w)];
  poly(ctx, 1, 0, [corner].concat(arcPts(k, u1, u2, r, 10)), color);
}

function paintRoad(mask) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  const turn = ROAD_TURNS.filter((t) => t[0] === mask)[0];
  ctx.strokeStyle = '#f5f1e3';
  ctx.lineWidth = 1.6;
  if (turn) {
    // płynny zakręt zamiast dwóch odcinków pod kątem prostym
    const k = turn[1];
    curveBand(ctx, k, 0.36, '#cfcabd');
    curveBand(ctx, k, 0.29, '#5d6270');
    const [u1, u2] = cornerAxes(k);
    const mid = arcPts(k, u1, u2, 0.5, 16).map((p) => pt(1, 0, p[0], p[1]));
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    mid.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
    ctx.setLineDash([]);
    return { canvas, oy: 0 };
  }
  if (mask === 1 || mask === 2 || mask === 4 || mask === 8) {
    // koniec drogi: okrągły placyk, na którym auta zawracają
    const e = arms(mask)[0];
    const seg = (w) => (e[2] === 'b' ? [[0.5 - w, e[1]], [0.5 + w, e[1]], [0.5 + w, 0.5], [0.5 - w, 0.5]] : [[e[0], 0.5 - w], [e[0], 0.5 + w], [0.5, 0.5 + w], [0.5, 0.5 - w]]);
    const disc = (r) => {
      const pts = [];
      for (let j = 0; j < 32; j++) pts.push([0.5 + r * Math.cos((j * Math.PI) / 16), 0.5 + r * Math.sin((j * Math.PI) / 16)]);
      return pts;
    };
    for (const [w, r, color] of [[0.36, 0.42, '#cfcabd'], [0.29, 0.35, '#5d6270']]) {
      poly(ctx, 1, 0, seg(w), color);
      poly(ctx, 1, 0, disc(r), color);
    }
    poly(ctx, 1, 0, disc(0.07), '#7fcf64');
    return { canvas, oy: 0 };
  }
  band(ctx, mask, 0.36, '#cfcabd');
  // skrzyżowania na 3 i 4 drogi: zaokrąglone narożniki chodnika i jezdni
  const fillets = ROAD_TURNS.filter((t) => (mask & t[0]) === t[0] && (mask & ~t[0]));
  for (const t of fillets) fillet(ctx, t[1], 0.36, '#cfcabd');
  band(ctx, mask, 0.29, '#5d6270');
  for (const t of fillets) fillet(ctx, t[1], 0.29, '#5d6270');
  // linia środkowa
  ctx.setLineDash([5, 5]);
  const straightNS = (mask & 5) && !(mask & 10);
  const straightEW = (mask & 10) && !(mask & 5);
  const lines = [];
  if (straightNS || mask === 0) lines.push([[0.5, 0], [0.5, 1]]);
  if (straightEW) lines.push([[0, 0.5], [1, 0.5]]);
  for (const [p0, p1] of lines) line(ctx, p0, p1);
  ctx.setLineDash([]);
  return { canvas, oy: 0 };
}

// pomost mostu wzdłuż osi b (NS) albo a (EW) – z cieniem na wodzie i filarem
function paintBridgeDeck(alongB) {
  const { canvas, ctx } = makeCanvas(TW, TH + 16);
  const w = 0.4;
  const rect = alongB
    ? [[0.5 - w, 0], [0.5 + w, 0], [0.5 + w, 1], [0.5 - w, 1]]
    : [[0, 0.5 - w], [1, 0.5 - w], [1, 0.5 + w], [0, 0.5 + w]];
  // cień na wodzie
  ctx.save();
  ctx.translate(0, 9);
  ctx.globalAlpha = 0.3;
  poly(ctx, 1, 0, rect, '#0b3a5c');
  ctx.restore();
  // filar pod środkiem
  const c = pt(1, 0, 0.5, 0.5);
  ctx.fillStyle = '#9e9688';
  ctx.fillRect(c[0] - 9, c[1], 18, 14);
  ctx.fillStyle = '#7d766a';
  ctx.fillRect(c[0], c[1], 9, 14);
  // deski
  poly(ctx, 1, 0, rect, '#c9a26b');
  ctx.strokeStyle = '#a8814e';
  ctx.lineWidth = 1;
  for (let k = 1; k < 10; k++) {
    const t = k / 10;
    if (alongB) line(ctx, [0.5 - w, t], [0.5 + w, t]);
    else line(ctx, [t, 0.5 - w], [t, 0.5 + w]);
  }
  return { canvas, oy: 0 };
}

const RAIL_H = 16;

function paintBridgeRails(alongB) {
  const { canvas, ctx } = makeCanvas(TW, TH + RAIL_H);
  const top = RAIL_H;
  const w = 0.4;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.2;
  for (const side of [0.5 - w, 0.5 + w]) {
    const p0 = alongB ? [side, 0] : [0, side];
    const p1 = alongB ? [side, 1] : [1, side];
    const a = pt(1, top, p0[0], p0[1], 8);
    const b = pt(1, top, p1[0], p1[1], 8);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const q = alongB ? [side, t] : [t, side];
      const g = pt(1, top, q[0], q[1], 0);
      const h = pt(1, top, q[0], q[1], 8);
      ctx.beginPath();
      ctx.moveTo(g[0], g[1]);
      ctx.lineTo(h[0], h[1]);
      ctx.stroke();
    }
  }
  return { canvas, oy: top };
}

function line(ctx, p0, p1, z) {
  const a = pt(1, 0, p0[0], p0[1], z || 0);
  const b = pt(1, 0, p1[0], p1[1], z || 0);
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

const BALLAST = '#a89a86';
const SLEEPER = '#6b4a2e';
const STEEL = '#dfe5ec';
const GAUGE = 0.105; // szyny po obu stronach osi toru
const SLEEPER_W = 0.185;

// Tor jako krzywa: at(u, off) = punkt w miejscu u (0..1) odsunięty o off od osi.
const straightTrack = (axis, from, to) => (u, off) => (axis === 'b' ? [0.5 + off, from + (to - from) * u] : [from + (to - from) * u, 0.5 + off]);
function curveTrack(k, diagonal) {
  const [u1, u2] = cornerAxes(k);
  return (u, off) => {
    const r = 0.5 + off;
    const c = diagonal ? 1 - u : Math.cos((u * Math.PI) / 2);
    const n = diagonal ? u : Math.sin((u * Math.PI) / 2);
    return [k[0] + r * (c * u1[0] + n * u2[0]), k[1] + r * (c * u1[1] + n * u2[1])];
  };
}

function trackBed(ctx, at) {
  const pts = [];
  for (let j = 0; j <= 16; j++) pts.push(at(j / 16, 0.24));
  for (let j = 16; j >= 0; j--) pts.push(at(j / 16, -0.24));
  poly(ctx, 1, 0, pts, BALLAST);
}

function trackSleepers(ctx, at, n) {
  ctx.strokeStyle = SLEEPER;
  ctx.lineWidth = 3;
  for (let j = 0; j < n; j++) line(ctx, at((j + 0.5) / n, -SLEEPER_W), at((j + 0.5) / n, SLEEPER_W));
}

function trackRails(ctx, at) {
  for (const [color, width] of [['#7d8794', 3], [STEEL, 1.6]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const off of [-GAUGE, GAUGE]) {
      ctx.beginPath();
      for (let j = 0; j <= 16; j++) {
        const q = at(j / 16, off);
        const p = pt(1, 0, q[0], q[1]);
        if (j) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      }
      ctx.stroke();
    }
  }
}

function paintRail(mask, diagonal) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  const turn = ROAD_TURNS.filter((t) => t[0] === mask)[0];
  const list = []; // [tor, liczba podkładów]
  if (turn) list.push([curveTrack(turn[1], diagonal), diagonal ? 6 : 7]);
  else {
    const stub = { 1: ['b', 0, 0.9], 4: ['b', 1, 0.1], 2: ['a', 1, 0.1], 8: ['a', 0, 0.9] }[mask];
    if (stub) list.push([straightTrack(stub[0], stub[1], stub[2]), 7]);
    else {
      if (mask === 0 || mask & 5) list.push([straightTrack('b', mask && !(mask & 1) ? 0.5 : 0, mask && !(mask & 4) ? 0.5 : 1), (mask & 5) === 5 || !mask ? 8 : 4]);
      if (mask & 10) list.push([straightTrack('a', mask & 8 ? 0 : 0.5, mask & 2 ? 1 : 0.5), (mask & 10) === 10 ? 8 : 4]);
      // rozjazdy: łuki między ramionami
      for (const t of ROAD_TURNS) if ((mask & t[0]) === t[0]) list.push([curveTrack(t[1], false), 0]);
    }
  }
  for (const [at] of list) trackBed(ctx, at);
  for (const [at, n] of list) trackSleepers(ctx, at, n);
  for (const [at] of list) trackRails(ctx, at);
  if (list.length === 1 && (mask === 1 || mask === 2 || mask === 4 || mask === 8)) {
    // kozioł oporowy na końcu toru
    const at = list[0][0];
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#3c4054';
    line(ctx, at(1, -0.2), at(1, 0.2));
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = '#ea3b33';
    line(ctx, at(1, -0.18), at(1, 0.18));
    ctx.strokeStyle = '#ffffff';
    line(ctx, at(1, -0.06), at(1, 0.06));
  }
  return { canvas, oy: 0 };
}

// przejazd kolejowy: maska drogi (10 = droga wzdłuż a, tory wzdłuż b; 5 = odwrotnie)
function paintCrossing(roadMask) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  const road = straightTrack(roadMask === 10 ? 'a' : 'b', 0, 1);
  const rail = straightTrack(roadMask === 10 ? 'b' : 'a', 0, 1);
  const quad = (at, u0, u1, o0, o1, color) => poly(ctx, 1, 0, [at(u0, o0), at(u1, o0), at(u1, o1), at(u0, o1)], color);
  trackBed(ctx, rail);
  trackSleepers(ctx, rail, 8);
  quad(road, 0, 1, -0.36, 0.36, '#cfcabd');
  quad(road, 0, 1, -0.29, 0.29, '#5d6270');
  // drewniany pomost między szynami i obok nich
  quad(road, 0.28, 0.72, -0.33, 0.33, '#b98a56');
  ctx.strokeStyle = '#946a3d';
  ctx.lineWidth = 1;
  for (let j = 0; j <= 7; j++) line(ctx, road(0.28 + (0.44 * j) / 7, -0.33), road(0.28 + (0.44 * j) / 7, 0.33));
  trackRails(ctx, rail);
  // linie zatrzymania na prawym pasie z obu stron
  const right = roadMask === 10 ? 1 : -1;
  quad(road, 0.13, 0.18, 0.03 * right, 0.27 * right, '#ffffff');
  quad(road, 0.82, 0.87, -0.03 * right, -0.27 * right, '#ffffff');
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

// Podłoże działki pod budynkiem – daje "oddech" między sąsiednimi budynkami.
//  1 domy: trawnik z jasnym krawężnikiem i kwiatkami, 2 sklepy: kostka brukowa, 3 fabryki: beton z żółtym pasem
function paintLot(zone) {
  const { canvas, ctx } = makeCanvas(TW, TH);
  const inner = (m) => [[m, m], [1 - m, m], [1 - m, 1 - m], [m, 1 - m]];
  groundDiamond(ctx, zone === 1 ? '#dcd5c4' : zone === 2 ? '#cfc7b6' : '#aaa59a');
  ctx.save();
  clipDiamond(ctx);
  if (zone === 1) {
    poly(ctx, 1, 0, inner(0.07), '#7ccb5f');
    speckle(ctx, 77, ['#8ed66f', '#6db851'], 18, 3);
    speckle(ctx, 78, ['#ffffff', '#ffd54f', '#f48fb1'], 6, 3);
  } else if (zone === 2) {
    poly(ctx, 1, 0, inner(0.05), '#e2dccd');
    ctx.strokeStyle = 'rgba(150,140,120,0.35)';
    ctx.lineWidth = 1;
    for (let k = 1; k < 8; k++) {
      line(ctx, [k / 8, 0], [k / 8, 1]);
      line(ctx, [0, k / 8], [1, k / 8]);
    }
  } else {
    poly(ctx, 1, 0, inner(0.05), '#bdb8ac');
    speckle(ctx, 79, ['#a39e92', '#8f8a7e'], 10, 6);
    ctx.strokeStyle = '#f2c230';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    poly(ctx, 1, 0, inner(0.1));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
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

function paintPuff() {
  const { canvas, ctx } = makeCanvas(48, 48);
  const g = ctx.createRadialGradient(24, 24, 2, 24, 24, 23);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.6, 'rgba(240,240,240,0.7)');
  g.addColorStop(1, 'rgba(230,230,230,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 48, 48);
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
  station: [1, 30, '#c9714a', '#5b6b7a', true, '#cfcabd'],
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


export function proceduralSprites() {
  const list = [];
  const add = (name, fn) => list.push({ name, make: fn });
  for (let v = 0; v < 3; v++) add('grass_' + v, () => paintGrass(v));
  for (let v = 0; v < 2; v++) add('water_' + v, () => paintWaterBase(v));
  for (let k = 0; k < 4; k++) {
    add('shore_e' + k, () => paintShoreEdge(k));
    add('shore_i' + k, () => paintShoreInner(k));
    add('shore_o' + k, () => paintShoreOuter(k));
    add('shore_d' + k, () => paintShoreDiagonal(k, false));
    add('shore_c' + k, () => paintShoreDiagonal(k, true));
  }
  add('bridge_deck_b', () => paintBridgeDeck(true));
  add('bridge_deck_a', () => paintBridgeDeck(false));
  add('bridge_rails_b', () => paintBridgeRails(true));
  add('bridge_rails_a', () => paintBridgeRails(false));
  add('puff', paintPuff);
  add('xing_10', () => paintCrossing(10));
  add('xing_5', () => paintCrossing(5));
  for (let m = 0; m < 16; m++) {
    add('road_' + m, () => paintRoad(m));
    if (ROAD_TURNS.some((t) => t[0] === m)) add('road_d' + m, () => paintRoadDiagonal(m));
    add('rail_' + m, () => paintRail(m, false));
    if (ROAD_TURNS.some((t) => t[0] === m)) add('rail_d' + m, () => paintRail(m, true));
    add('wire_' + m, () => paintWire(m));
  }
  for (let z = 1; z <= 3; z++) {
    add('zone_' + z, () => paintZoneLot(z));
    add('lot_' + z, () => paintLot(z));
  }
  add('rubble', paintRubble);
  add('hl', paintHighlight);
  add('white', paintSolid);
  for (let f = 0; f < 4; f++) add('fire_' + f, () => paintFire(f));
  add('icon_power', paintIconPower);
  add('icon_road', paintIconRoad);
  add('sparkle', paintSparkle);
  add('tornado', paintTornado);
  for (let n = 1; n <= 4; n++) add('plate_' + n, () => paintPlate(n, '#cfcabd'));
  for (const name of BUILDING_SPRITE_NAMES) add(name, () => paintBuildingFallback(name));
  for (const name of TREE_SPRITE_NAMES) add(name, () => paintTreeFallback(name));
  for (const v of vehicleSprites(makeCanvas)) list.push(v);
  return list;
}

export { hash2 };
