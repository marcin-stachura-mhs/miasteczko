import { ART_SCALE } from '../config/constants.js';
import { proceduralSprites } from './painters.js';

const ATLAS_SIZE = 2048; // potęga 2 -> mipmapy w WebGL1; iPad 4 obsługuje do 4096
const PAD = 2;

/**
 * Buduje atlas tekstur: sprite'y proceduralne + PNG z public/assets/sprites (PNG nadpisują proceduralne o tej samej nazwie).
 * Wynik: { canvas, sprites: { name: { u0,v0,u1,v1, w,h, oy } } } – w,h,oy w jednostkach świata.
 */
export function buildAtlas(style) {
  return loadStyle(style).then((st) => buildFrom(st));
}

/**
 * Styl "classic": grafiki z public/assets/classic (OpenGFX) zastępują domyślne o tych samych nazwach,
 * a meta.json niesie dane zależne od grafik (pas startowy, pociąg, kominy).
 */
function loadStyle(style) {
  const base = loadSpriteImages('assets/sprites/');
  if (style !== 'classic') return base.then((images) => ({ images, meta: {}, own: {} }));
  return Promise.all([base, loadSpriteImages('assets/classic/'), fetchJson('assets/classic/meta.json').catch(() => ({}))]).then(
    ([images, classic, meta]) => {
      const own = {};
      for (const name in classic) {
        images[name] = classic[name];
        own[name] = true;
      }
      return { images, meta: meta || {}, own };
    }
  );
}

function buildFrom(st) {
  const images = st.images;
  // PNG: szerokość = rozmiar*128, dół obrazu = dolny wierzchołek rombu podstawy
  const fromImage = (name, img) => {
    const n = Math.max(1, Math.round(img.width / 128));
    return { name, source: img, oy: img.height - n * 64 };
  };
  const procedural = proceduralSprites();
  const known = {};
  const entries = procedural.map((p) => {
    known[p.name] = true;
    const img = images[p.name];
    if (img) return fromImage(p.name, img);
    const s = p.make();
    return { name: p.name, source: s.canvas, oy: s.oy };
  });
  // PNG bez zapasowej wersji proceduralnej (np. dodatkowe warianty budynków)
  for (const name in images) if (!known[name]) entries.push(fromImage(name, images[name]));
  let scale = 1;
  let placement = null;
  while (!(placement = pack(entries, scale))) scale *= 0.85;
  const atlas = draw(entries, placement, scale);
  atlas.meta = st.meta;
  atlas.styleOwn = st.own; // nazwy grafik podmienionych przez styl
  return atlas;
}

function loadSpriteImages(dir) {
  return fetchJson(dir + 'manifest.json')
    .then((m) => (m && m.sprites) || [])
    .catch(() => [])
    .then((names) =>
      Promise.all(
        names.map(
          (name) =>
            new Promise((resolve) => {
              const img = new Image();
              img.onload = () => resolve([name, img]);
              img.onerror = () => resolve([name, null]);
              img.src = dir + name + '.png';
            })
        )
      )
    )
    .then((pairs) => {
      const map = {};
      for (const [name, img] of pairs) if (img) map[name] = img;
      return map;
    });
}

function fetchJson(url) {
  // XHR zamiast fetch – działa też z file:// w starszym Safari
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url);
    xhr.onload = () => {
      try {
        resolve(JSON.parse(xhr.responseText));
      } catch (e) {
        reject(e);
      }
    };
    xhr.onerror = reject;
    xhr.send();
  });
}

// pakowanie półkowe; zwraca null, jeśli się nie mieści
function pack(entries, scale) {
  const sorted = entries.slice().sort((a, b) => b.source.height - a.source.height);
  const out = {};
  let x = 0;
  let y = 0;
  let shelf = 0;
  for (const e of sorted) {
    const w = Math.ceil(e.source.width * scale) + PAD * 2;
    const h = Math.ceil(e.source.height * scale) + PAD * 2;
    if (x + w > ATLAS_SIZE) {
      x = 0;
      y += shelf;
      shelf = 0;
    }
    if (y + h > ATLAS_SIZE || w > ATLAS_SIZE) return null;
    out[e.name] = { x: x + PAD, y: y + PAD, w: w - PAD * 2, h: h - PAD * 2 };
    x += w;
    if (h > shelf) shelf = h;
  }
  return out;
}

function draw(entries, placement, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d');
  const sprites = {};
  for (const e of entries) {
    const p = placement[e.name];
    ctx.drawImage(e.source, p.x, p.y, p.w, p.h);
    // pół piksela marginesu w UV, żeby filtrowanie nie łapało sąsiadów
    sprites[e.name] = {
      u0: (p.x + 0.5) / ATLAS_SIZE,
      v0: (p.y + 0.5) / ATLAS_SIZE,
      u1: (p.x + p.w - 0.5) / ATLAS_SIZE,
      v1: (p.y + p.h - 0.5) / ATLAS_SIZE,
      w: e.source.width / ART_SCALE,
      h: e.source.height / ART_SCALE,
      oy: e.oy / ART_SCALE,
      px: p,
    };
  }
  return { canvas, sprites, scale };
}

/** Miniatura sprite'a jako dataURL (ikony w pasku narzędzi). */
export function thumbnail(atlas, name, size) {
  const s = atlas.sprites[name];
  if (!s) return '';
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const k = Math.min(size / s.px.w, size / s.px.h);
  const w = s.px.w * k;
  const h = s.px.h * k;
  ctx.drawImage(atlas.canvas, s.px.x, s.px.y, s.px.w, s.px.h, (size - w) / 2, size - h, w, h);
  return c.toDataURL();
}
