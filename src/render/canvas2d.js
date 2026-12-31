import { TILE_W, TILE_H } from '../config/constants.js';

/**
 * Zapasowe rysowanie bez WebGL (iPhone 4s z iOS 7): ten sam interfejs co GLBackend, ale na zwykłym Canvas 2D.
 * Warstwy statyczne (teren, drogi, budynki) są malowane raz do kwadratów CHUNK x CHUNK i potem tylko przeklejane;
 * po zmianie w mieście malują się na nowo jedynie kwadraty, w których coś się zmieniło (signature);
 * co klatkę rysują się wyłącznie pojazdy, dym i podgląd narzędzia.
 */
const CHUNK = 256; // piksele płótna
const ZOOM_SETTLE = 150; // ms bez zmiany skali, po których malujemy kwadraty na nowo (w trakcie szczypania rozciągamy stare)
const MAX_TINTS = 24;

const nowMs = () => new Date().getTime();

export class CanvasBackend {
  constructor(canvas, atlas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    if (!this.ctx) throw new Error('Brak WebGL i Canvas 2D');
    this.isCanvas = true;
    this.levels = [atlas.canvas]; // kolejne połówki atlasu – zamiast mipmap
    this.tints = {};
    this.tintCount = 0;
    this.pool = []; // wolne płótna kwadratów
    this.alphaValue = 1;
    this.scale = 1;
    this.ox = 0;
    this.oy = 0;
    this.scaleChanged = 0;
  }

  buffer(capacity, dynamic) {
    return new SpriteList(this, dynamic);
  }

  begin(camera, clear) {
    const { ctx, canvas } = this;
    const scale = (camera.zoom * canvas.width) / camera.viewW;
    if (Math.abs(scale - this.scale) > 1e-6) {
      this.scale = scale;
      this.scaleChanged = nowMs();
    }
    // całe piksele: kwadraty trafiają w siatkę ekranu i nie rozmywają się przy przesuwaniu
    this.ox = Math.round(canvas.width / 2 - camera.cx * scale);
    this.oy = Math.round(canvas.height / 2 - camera.cy * scale);
    this.alphaValue = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgb(' + clear.map((v) => Math.round(v * 255)).join(',') + ')';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  setAlpha(a) {
    this.alphaValue = a;
  }

  // ---------- płynny obrót: zdjęcie płaskich warstw obracane jednym przekształceniem ----------

  startFlat(camera, layers) {
    const ratio = Math.min(1, this.canvas.width / camera.viewW);
    const scale = camera.zoom * ratio;
    // przy obrocie w ekran wchodzi wszystko z koła opisanego na widoku (pionowo spłaszczonego 2:1)
    const r = Math.sqrt((camera.viewW * camera.viewW) / 4 + camera.viewH * camera.viewH) * ratio;
    const c = makeCanvas(Math.ceil(r * 2), Math.ceil(r));
    const ctx = c.getContext('2d');
    for (const layer of layers) layer.paint(ctx, c.width, c.height, scale, c.width / 2 - camera.cx * scale, c.height / 2 - camera.cy * scale, 1);
    this.flat = { canvas: c, k: this.canvas.width / camera.viewW / ratio };
  }

  drawFlat(phi) {
    const f = this.flat;
    if (!f) return;
    const cs = Math.cos(phi) * f.k;
    const sn = Math.sin(phi) * f.k;
    const squash = TILE_W / TILE_H;
    this.ctx.setTransform(cs, sn / squash, -sn * squash, cs, this.canvas.width / 2, this.canvas.height / 2);
    this.ctx.drawImage(f.canvas, -f.canvas.width / 2, -f.canvas.height / 2);
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  endFlat() {
    this.flat = null;
  }

  // ---------- grafiki ----------

  // atlas zmniejszony 2^k razy (bez tego oddalone miasto byłoby poszarpane)
  level(k) {
    while (this.levels.length <= k) {
      const src = this.levels[this.levels.length - 1];
      const c = makeCanvas(src.width / 2, src.height / 2);
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      this.levels.push(c);
    }
    return this.levels[k];
  }

  // kopia grafiki przemnożona przez kolor (podgląd: zielony = można, czerwony = nie można)
  tinted(s, r, g, b) {
    const p = s.px;
    const key = p.x + ',' + p.y + ',' + r + ',' + g + ',' + b;
    if (this.tints[key]) return this.tints[key];
    if (++this.tintCount > MAX_TINTS) {
      this.tints = {};
      this.tintCount = 1;
    }
    const c = makeCanvas(p.w, p.h);
    const ctx = c.getContext('2d');
    ctx.drawImage(this.levels[0], p.x, p.y, p.w, p.h, 0, 0, p.w, p.h);
    const img = ctx.getImageData(0, 0, p.w, p.h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = (d[i] * r) / 255;
      d[i + 1] = (d[i + 1] * g) / 255;
      d[i + 2] = (d[i + 2] * b) / 255;
    }
    ctx.putImageData(img, 0, 0);
    this.tints[key] = c;
    return c;
  }

  takeCanvas() {
    const c = this.pool.pop();
    if (!c) return makeCanvas(CHUNK, CHUNK);
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, CHUNK, CHUNK);
    return c;
  }

  release(chunk) {
    if (chunk.canvas && this.pool.length < 32) this.pool.push(chunk.canvas);
  }
}

/** Lista sprite'ów w kolejności rysowania; odpowiednik QuadBuffer. */
class SpriteList {
  constructor(backend, dynamic) {
    this.backend = backend;
    this.dynamic = !!dynamic;
    this.count = 0;
    this.items = []; // powtórnie używane obiekty, żeby nie śmiecić co klatkę
    this.chunks = {};
    this.chunkScale = 0;
  }

  reset() {
    this.count = 0;
  }

  sprite(s, x, y, w, h, color, flip) {
    let it = this.items[this.count];
    if (!it) it = this.items[this.count] = { s: null, x: 0, y: 0, w: 0, h: 0, color: 0, flip: false };
    it.s = s;
    it.x = x;
    it.y = y;
    it.w = w;
    it.h = h;
    it.color = color === undefined ? 0xffffffff : color;
    it.flip = !!flip;
    this.count++;
  }

  upload() {
    if (this.dynamic) return;
    for (const key in this.chunks) {
      const c = this.chunks[key];
      if (this.signature(c.cx, c.cy, this.chunkScale) === c.sig) continue;
      this.backend.release(c);
      delete this.chunks[key];
    }
  }

  draw() {
    const b = this.backend;
    if (this.dynamic) this.paint(b.ctx, b.canvas.width, b.canvas.height, b.scale, b.ox, b.oy, b.alphaValue);
    else this.drawChunks();
  }

  // ---------- kwadraty pamięci podręcznej ----------

  dropChunks() {
    for (const key in this.chunks) this.backend.release(this.chunks[key]);
    this.chunks = {};
    this.chunkScale = 0;
  }

  drawChunks() {
    const b = this.backend;
    if (!this.count) return;
    if (this.chunkScale !== b.scale) {
      const k = b.scale / this.chunkScale;
      if (this.chunkScale && k > 0.7 && k < 1.5 && nowMs() - b.scaleChanged < ZOOM_SETTLE) return this.stretchChunks(k);
      this.dropChunks();
      this.chunkScale = b.scale;
    }
    const x0 = Math.floor(-b.ox / CHUNK);
    const y0 = Math.floor(-b.oy / CHUNK);
    const x1 = Math.floor((b.canvas.width - 1 - b.ox) / CHUNK);
    const y1 = Math.floor((b.canvas.height - 1 - b.oy) / CHUNK);
    b.ctx.globalAlpha = b.alphaValue;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const key = cx + ',' + cy;
        const chunk = this.chunks[key] || (this.chunks[key] = this.paintChunk(cx, cy));
        if (chunk.canvas) b.ctx.drawImage(chunk.canvas, cx * CHUNK + b.ox, cy * CHUNK + b.oy);
      }
    }
    b.ctx.globalAlpha = 1;
    // to, co odjechało daleko poza ekran, wraca do puli
    for (const key in this.chunks) {
      const c = this.chunks[key];
      if (c.cx >= x0 - 1 && c.cx <= x1 + 1 && c.cy >= y0 - 1 && c.cy <= y1 + 1) continue;
      b.release(c);
      delete this.chunks[key];
    }
  }

  // w trakcie zmiany zoomu: stare kwadraty rozciągnięte do nowej skali
  stretchChunks(k) {
    const b = this.backend;
    const size = CHUNK * k;
    b.ctx.globalAlpha = b.alphaValue;
    for (const key in this.chunks) {
      const c = this.chunks[key];
      if (!c.canvas) continue;
      const x = Math.floor(c.cx * size + b.ox);
      const y = Math.floor(c.cy * size + b.oy);
      b.ctx.drawImage(c.canvas, x, y, Math.ceil((c.cx + 1) * size + b.ox) - x, Math.ceil((c.cy + 1) * size + b.oy) - y);
    }
    b.ctx.globalAlpha = 1;
  }

  paintChunk(cx, cy) {
    const b = this.backend;
    const ox = -cx * CHUNK;
    const oy = -cy * CHUNK;
    const sig = this.signature(cx, cy, b.scale);
    if (!sig) return { canvas: null, cx, cy, sig };
    const canvas = b.takeCanvas();
    this.paint(canvas.getContext('2d'), CHUNK, CHUNK, b.scale, ox, oy, 1);
    return { canvas, cx, cy, sig };
  }

  /** Skrót zawartości kwadratu: które sprite'y i gdzie na nim leżą; 0 = pusty. */
  signature(cx, cy, scale) {
    const size = CHUNK / scale;
    const left = cx * size;
    const top = cy * size;
    const right = left + size;
    const bottom = top + size;
    let h = 0;
    for (let i = 0; i < this.count; i++) {
      const it = this.items[i];
      if (it.x >= right || it.y >= bottom || it.x + it.w <= left || it.y + it.h <= top) continue;
      h = ((h || 17) * 31 + it.s.px.x) | 0;
      h = (h * 31 + it.s.px.y) | 0;
      h = (h * 31 + it.x * 2 + (it.flip ? 1 : 0)) | 0;
      h = (h * 31 + it.y * 2) | 0 || 1;
    }
    return h;
  }

  // ---------- malowanie ----------

  /** Maluje sprite'y widoczne na płótnie w x h; punkt świata p trafia w p * scale + (ox, oy). */
  paint(ctx, w, h, scale, ox, oy, alpha) {
    const b = this.backend;
    const left = -ox / scale;
    const top = -oy / scale;
    const right = left + w / scale;
    const bottom = top + h / scale;
    let current = 1;
    ctx.globalAlpha = 1;
    for (let i = 0; i < this.count; i++) {
      const it = this.items[i];
      if (it.x >= right || it.y >= bottom || it.x + it.w <= left || it.y + it.h <= top) continue;
      const a = (it.color >>> 24) / 255;
      if (a * alpha <= 0.004) continue;
      if (a * alpha !== current) ctx.globalAlpha = current = a * alpha;
      let src = null;
      const p = it.s.px;
      let sx = p.x;
      let sy = p.y;
      let sw = p.w;
      let sh = p.h;
      if (it.color !== 0xffffffff) {
        // kolor jest wymnożony przez alfę (packColor)
        const r = Math.min(255, Math.round((it.color & 255) / a));
        const g = Math.min(255, Math.round(((it.color >>> 8) & 255) / a));
        const bl = Math.min(255, Math.round(((it.color >>> 16) & 255) / a));
        if (r < 250 || g < 250 || bl < 250) {
          src = b.tinted(it.s, r, g, bl);
          sx = 0;
          sy = 0;
        }
      }
      if (!src) {
        const ratio = (it.w * scale) / p.w;
        const lvl = ratio < 0.3 ? 2 : ratio < 0.6 ? 1 : 0;
        const f = 1 / (1 << lvl);
        src = b.level(lvl);
        sx *= f;
        sy *= f;
        sw *= f;
        sh *= f;
      }
      const dx = it.x * scale + ox;
      const dy = it.y * scale + oy;
      const dw = it.w * scale;
      const dh = it.h * scale;
      if (it.flip) {
        ctx.setTransform(-1, 0, 0, 1, dx + dw, dy);
        ctx.drawImage(src, sx, sy, sw, sh, 0, 0, dw, dh);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      } else ctx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
    }
    ctx.globalAlpha = 1;
  }
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
