// Cienka warstwa nad WebGL 1: jeden shader do kolorowanych sprite'ów i wsadowe rysowanie czworokątów.

const VERT = `
attribute vec2 a_pos;
attribute vec2 a_uv;
attribute vec4 a_color;
uniform vec4 u_view;
varying vec2 v_uv;
varying vec4 v_color;
void main() {
  gl_Position = vec4(a_pos * u_view.xy + u_view.zw, 0.0, 1.0);
  v_uv = a_uv;
  v_color = a_color;
}`;

// Płaska siatka do płynnego obrotu: pozycje w obróconych współrzędnych pól, obrót wokół punktu i rzut izometryczny w shaderze.
const VERT_FLAT = `
attribute vec2 a_pos;
attribute vec2 a_uv;
attribute vec4 a_color;
uniform vec4 u_view;
uniform vec4 u_rot; // cos, sin, środek obrotu x, y
varying vec2 v_uv;
varying vec4 v_color;
void main() {
  vec2 p = a_pos - u_rot.zw;
  p = vec2(p.x * u_rot.x - p.y * u_rot.y, p.x * u_rot.y + p.y * u_rot.x) + u_rot.zw;
  vec2 s = vec2((p.x - p.y) * 32.0, (p.x + p.y) * 16.0);
  gl_Position = vec4(s * u_view.xy + u_view.zw, 0.0, 1.0);
  v_uv = a_uv;
  v_color = a_color;
}`;

const FRAG = `
precision mediump float;
uniform sampler2D u_tex;
uniform float u_alpha;
varying vec2 v_uv;
varying vec4 v_color;
void main() {
  gl_FragColor = texture2D(u_tex, v_uv) * v_color * u_alpha;
}`;

const MAX_QUADS = 16383; // limit indeksów Uint16 w WebGL1
const FLOATS_PER_VERT = 5; // x, y, u, v, kolor (4 bajty)

/**
 * Rysowanie przez WebGL. Ten sam interfejs ma CanvasBackend (canvas2d.js) dla urządzeń bez WebGL:
 * buffer, begin, setAlpha, startFlat/drawFlat/endFlat (płynny obrót) i bufory z reset/sprite/upload/draw.
 */
export class GLBackend {
  /** Zwraca null, gdy przeglądarka nie ma WebGL. */
  static create(canvas, atlas) {
    const ctx = createGL(canvas);
    return ctx ? new GLBackend(canvas, ctx, atlas) : null;
  }

  constructor(canvas, ctx, atlas) {
    this.canvas = canvas;
    this.ctx = ctx;
    this.gl = ctx.gl;
    this.texture = uploadTexture(this.gl, atlas.canvas);
    this.view = null;
  }

  buffer(capacity, dynamic) {
    return new QuadBuffer(this.ctx, capacity, dynamic);
  }

  begin(camera, clear) {
    const gl = this.gl;
    const P = this.ctx.programs.sprite;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(clear[0], clear[1], clear[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    this.view = camera.viewUniform();
    gl.useProgram(P.prog);
    gl.uniform4fv(P.view, this.view);
    gl.uniform1f(P.alpha, 1);
  }

  setAlpha(a) {
    this.gl.uniform1f(this.ctx.programs.sprite.alpha, a);
  }

  // siatka obrotu (mesh) powstaje w rendererze, tu tylko rysowanie obracane w shaderze
  drawFlat(phi, pivot, mesh) {
    const gl = this.gl;
    const P = this.ctx.programs.flat;
    gl.useProgram(P.prog);
    gl.uniform4fv(P.view, this.view);
    gl.uniform4f(P.rot, Math.cos(phi), Math.sin(phi), pivot[0], pivot[1]);
    mesh.draw();
  }

  endFlat() {}
}

function createGL(canvas) {
  const opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: true };
  const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
  if (!gl) return null;
  // stałe lokalizacje atrybutów -> te same bufory działają z oboma programami
  const loc = { pos: 0, uv: 1, color: 2 };
  const programs = {};
  for (const [name, vs] of [
    ['sprite', VERT],
    ['flat', VERT_FLAT],
  ]) {
    const prog = program(gl, vs, FRAG);
    programs[name] = {
      prog,
      view: gl.getUniformLocation(prog, 'u_view'),
      rot: gl.getUniformLocation(prog, 'u_rot'),
      alpha: gl.getUniformLocation(prog, 'u_alpha'),
    };
    gl.useProgram(prog);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_tex'), 0);
    gl.uniform1f(programs[name].alpha, 1);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.DEPTH_TEST);

  // wspólny bufor indeksów dla wszystkich partii
  const idx = new Uint16Array(MAX_QUADS * 6);
  for (let q = 0, v = 0; q < MAX_QUADS; q++, v += 4) {
    idx.set([v, v + 1, v + 2, v, v + 2, v + 3], q * 6);
  }
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  return { gl, loc, programs };
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'a_pos');
  gl.bindAttribLocation(p, 1, 'a_uv');
  gl.bindAttribLocation(p, 2, 'a_color');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

function uploadTexture(gl, canvas) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

// kolor RGBA (0..1) -> uint32 z premultiplikacją alfa (little endian: ABGR)
export function packColor(r, g, b, a) {
  return (((a * 255) << 24) | ((b * a * 255) << 16) | ((g * a * 255) << 8) | (r * a * 255)) >>> 0;
}
export const WHITE = packColor(1, 1, 1, 1);

/**
 * Bufor czworokątów. Dane rosną w CPU; upload() dzieli je na partie po MAX_QUADS.
 * dynamic=true -> bufor przepisywany co klatkę (podgląd, auta, ogień).
 */
class QuadBuffer {
  constructor(ctx, capacity, dynamic) {
    this.gl = ctx.gl;
    this.loc = ctx.loc;
    this.dynamic = !!dynamic;
    this.alloc(capacity);
    this.count = 0;
    this.pages = [];
  }

  alloc(capacity) {
    this.capacity = capacity;
    this.data = new ArrayBuffer(capacity * 4 * FLOATS_PER_VERT * 4);
    this.f32 = new Float32Array(this.data);
    this.u32 = new Uint32Array(this.data);
  }

  reset() {
    this.count = 0;
  }

  // sprite s rysowany w prostokącie (x,y,w,h) świata; flip = lustrzane odbicie w poziomie
  sprite(s, x, y, w, h, color, flip) {
    if (this.count >= this.capacity) this.grow();
    const u0 = flip ? s.u1 : s.u0;
    const u1 = flip ? s.u0 : s.u1;
    const o = this.count * 20;
    const f = this.f32;
    const c = color === undefined ? WHITE : color;
    f[o] = x;
    f[o + 1] = y;
    f[o + 2] = u0;
    f[o + 3] = s.v0;
    this.u32[o + 4] = c;
    f[o + 5] = x + w;
    f[o + 6] = y;
    f[o + 7] = u1;
    f[o + 8] = s.v0;
    this.u32[o + 9] = c;
    f[o + 10] = x + w;
    f[o + 11] = y + h;
    f[o + 12] = u1;
    f[o + 13] = s.v1;
    this.u32[o + 14] = c;
    f[o + 15] = x;
    f[o + 16] = y + h;
    f[o + 17] = u0;
    f[o + 18] = s.v1;
    this.u32[o + 19] = c;
    this.count++;
  }

  // czworokąt o dowolnych wierzchołkach: v = [x,y,u,v] x4 (kolejność jak w sprite)
  quad(v0, v1, v2, v3, color) {
    if (this.count >= this.capacity) this.grow();
    const o = this.count * 20;
    const f = this.f32;
    const c = color === undefined ? WHITE : color;
    const vs = [v0, v1, v2, v3];
    for (let k = 0; k < 4; k++) {
      const b = o + k * 5;
      f[b] = vs[k][0];
      f[b + 1] = vs[k][1];
      f[b + 2] = vs[k][2];
      f[b + 3] = vs[k][3];
      this.u32[b + 4] = c;
    }
    this.count++;
  }

  grow() {
    const old = new Uint8Array(this.data);
    this.alloc(this.capacity * 2);
    new Uint8Array(this.data).set(old);
  }

  upload() {
    const gl = this.gl;
    const needed = Math.ceil(this.count / MAX_QUADS);
    while (this.pages.length < needed) this.pages.push({ vbo: gl.createBuffer(), quads: 0, size: 0 });
    for (let p = 0; p < this.pages.length; p++) {
      const page = this.pages[p];
      const start = p * MAX_QUADS;
      page.quads = Math.max(0, Math.min(MAX_QUADS, this.count - start));
      if (!page.quads) continue;
      const bytes = new Uint8Array(this.data, start * 80, page.quads * 80);
      gl.bindBuffer(gl.ARRAY_BUFFER, page.vbo);
      if (page.size < bytes.byteLength) {
        page.size = this.dynamic ? MAX_QUADS * 80 : bytes.byteLength;
        gl.bufferData(gl.ARRAY_BUFFER, page.size, this.dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, bytes);
    }
  }

  draw() {
    const gl = this.gl;
    const loc = this.loc;
    for (const page of this.pages) {
      if (!page.quads) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, page.vbo);
      gl.enableVertexAttribArray(loc.pos);
      gl.enableVertexAttribArray(loc.uv);
      gl.enableVertexAttribArray(loc.color);
      gl.vertexAttribPointer(loc.pos, 2, gl.FLOAT, false, 20, 0);
      gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, 20, 8);
      gl.vertexAttribPointer(loc.color, 4, gl.UNSIGNED_BYTE, true, 20, 16);
      gl.drawElements(gl.TRIANGLES, page.quads * 6, gl.UNSIGNED_SHORT, 0);
    }
  }
}
