import { TILE_W, TILE_H } from '../config/constants.js';

const HW = TILE_W / 2;
const HH = TILE_H / 2;

// 8 kierunków w obróconym widoku (rx, ry) -> sprite bazowy i odbicie lustrzane.
// Bazowe: n, ne, e, se, s; pozostałe to ich odbicia (tools/make_vehicle_templates.py).
const OCT = [
  ['se', false], // (1, 0)
  ['s', false], // (1, 1)
  ['se', true], // (0, 1)
  ['e', true], // (-1, 1)
  ['ne', true], // (-1, 0)
  ['n', false], // (-1, -1)
  ['ne', false], // (0, -1)
  ['e', false], // (1, -1)
];

/** Kierunek ruchu w obróconym widoku -> { dir, flip } (kwantyzacja do 8 kierunków). */
export function octant(drx, dry) {
  const k = ((Math.round(Math.atan2(dry, drx) / (Math.PI / 4)) % 8) + 8) % 8;
  return OCT[k];
}

/** Rysuje pojazd: środek sprite'a w punkcie (rx, ry) obróconego widoku, `lift` = wysokość nad ziemią (j. świata). */
export function drawVehicle(buf, S, kind, drx, dry, rx, ry, lift, color, scale) {
  let o = octant(drx, dry);
  // wagon jest symetryczny: jeden sprite na oś (ne = odbite se)
  if (kind === 'wagon' && o[0] === 'ne') o = ['se', !o[1]];
  const s = S['veh_' + kind + '_' + o[0]];
  if (!s) return;
  const k = scale || 1;
  const w = s.w * k;
  const h = s.h * k;
  const sx = (rx - ry) * HW;
  const sy = (rx + ry) * HH - (lift || 0);
  buf.sprite(s, sx - w / 2, sy - h / 2, w, h, color, o[1]);
}

/** Czy punkt świata (ciągły) jest na ekranie – dźwięki tylko dla tego, co widać. */
export function onScreen(camera, rx, ry) {
  const sx = (rx - ry) * HW;
  const sy = (rx + ry) * HH;
  const v = camera.screenToView(sx, sy);
  return v[0] > -40 && v[1] > -40 && v[0] < camera.viewW + 40 && v[1] < camera.viewH + 40;
}

/** Środek pola świata w obróconym widoku. */
export function cellRot(camera, c, i) {
  const x = i % c.w;
  return camera.toRotF(x + 0.5, (i - x) / c.w + 0.5);
}
