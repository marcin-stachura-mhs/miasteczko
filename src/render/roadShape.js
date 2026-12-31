import { NET, DIRS } from '../config/constants.js';

/**
 * Kształt drogi na zakręcie (bity masek: N=1, E=2, S=4, W=8).
 * Zwykły zakręt rysujemy łukiem. Gdy zakręty idą "schodkami" (sąsiad za ramieniem to zakręt w przeciwną
 * stronę), rysujemy prosty odcinek pod kątem 45° – kolejne odcinki układają się w jedną ukośną drogę.
 */
export const TURN_MASKS = [3, 6, 12, 9];

export function isTurn(mask) {
  return mask === 3 || mask === 6 || mask === 12 || mask === 9;
}

// zakręt w przeciwną stronę: 3 (N+E) <-> 12 (S+W), 6 (E+S) <-> 9 (W+N)
function opposite(mask) {
  return ((mask << 2) | (mask >> 2)) & 15;
}

// czy zakręt na polu (x, y) jest częścią ukośnej drogi (w świecie, przed obrotem widoku)
export function isDiagonalRoad(c, x, y) {
  const m = c.netMask(x, y, NET.ROAD);
  if (!isTurn(m)) return false;
  const want = opposite(m);
  for (const d of DIRS) {
    if (!(m & d.bit)) continue;
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (c.inBounds(nx, ny) && c.netMask(nx, ny, NET.ROAD) === want) return true;
  }
  return false;
}
