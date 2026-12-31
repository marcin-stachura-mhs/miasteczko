import test from 'node:test';
import assert from 'node:assert/strict';
import { CanvasBackend } from '../src/render/canvas2d.js';

// udawane płótno: zapisuje tylko wywołania drawImage
function fakeCanvas(w, h) {
  const c = { width: w, height: h, draws: 0 };
  const noop = () => {};
  c.ctx = { setTransform: noop, clearRect: noop, fillRect: noop, drawImage: () => c.draws++ };
  c.getContext = () => c.ctx;
  return c;
}

function setup() {
  const made = [];
  globalThis.document = { createElement: () => (made.push(fakeCanvas(0, 0)), made[made.length - 1]) };
  const screen = fakeCanvas(512, 512);
  const backend = new CanvasBackend(screen, { canvas: fakeCanvas(2048, 2048) });
  const camera = { zoom: 1, cx: 256, cy: 256, viewW: 512, viewH: 512 };
  const s = { px: { x: 0, y: 0, w: 64, h: 64 }, w: 64, h: 64 };
  const list = backend.buffer(16, false);
  const fill = (points) => {
    list.reset();
    for (const [x, y] of points) list.sprite(s, x, y, 64, 64);
    list.upload();
  };
  const frame = () => {
    const before = made.reduce((n, c) => n + c.draws, 0);
    backend.begin(camera, [0, 0, 0]);
    list.draw();
    return made.reduce((n, c) => n + c.draws, 0) - before; // ile sprite'ów domalowano do kwadratów
  };
  return { camera, fill, frame, list };
}

test('canvas 2D: bez zmian w mieście nic nie jest malowane od nowa', () => {
  const { fill, frame } = setup();
  fill([[10, 10], [300, 10], [300, 300]]);
  assert.equal(frame(), 3);
  assert.equal(frame(), 0);
  fill([[10, 10], [300, 10], [300, 300]]);
  assert.equal(frame(), 0);
});

test('canvas 2D: zmiana odświeża tylko swój kwadrat, także pusty', () => {
  const { fill, frame } = setup();
  fill([[10, 10], [300, 300]]);
  frame();
  fill([[10, 10], [300, 300], [310, 300]]);
  assert.equal(frame(), 2);
  fill([[10, 10], [300, 300], [310, 300], [300, 10]]); // dotąd pusty kwadrat
  assert.equal(frame(), 1);
});

test('canvas 2D: obraz na granicy trafia do obu kwadratów', () => {
  const { fill, frame, list } = setup();
  fill([[230, 10]]);
  assert.equal(frame(), 2);
  assert.equal(Object.keys(list.chunks).filter((k) => list.chunks[k].canvas).length, 2);
});
