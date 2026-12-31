import { NET, DIRS } from '../config/constants.js';

/**
 * Kształt drogi i torów na zakręcie – wspólny dla rysowania i dla ruchu pojazdów (bity masek: N=1, E=2, S=4, W=8).
 * Zwykły zakręt to łuk. Gdy zakręty idą "schodkami" (sąsiad za ramieniem to zakręt w przeciwną stronę),
 * powstaje prosty odcinek pod kątem 45° – kolejne odcinki układają się w jedną ukośną linię.
 */
export function isTurn(mask) {
  return mask === 3 || mask === 6 || mask === 12 || mask === 9;
}

// zakręt w przeciwną stronę: 3 (N+E) <-> 12 (S+W), 6 (E+S) <-> 9 (W+N)
function opposite(mask) {
  return ((mask << 2) | (mask >> 2)) & 15;
}

/** Czy zakręt na polu (x, y) jest częścią ukośnej drogi / ukośnych torów (w świecie, przed obrotem widoku). */
export function isDiagonal(c, x, y, type) {
  const m = c.netMask(x, y, type);
  if (!isTurn(m)) return false;
  const want = opposite(m);
  for (const d of DIRS) {
    if (!(m & d.bit)) continue;
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (c.inBounds(nx, ny) && c.net[c.idx(nx, ny)] & type && c.netMask(nx, ny, type) === want) return true;
  }
  return false;
}

/** Kierunek (dx, dy) z pola a do sąsiedniego pola b; [0, 0] dla tego samego pola. */
export function stepDir(w, a, b) {
  const ax = a % w;
  const bx = b % w;
  return [bx - ax, (b - bx) / w - (a - ax) / w];
}

/** Długość przejazdu przez pole (w polach): prosto 1, łuk ćwiartki, cięciwa 45°. */
export function cellLength(din, dout, straight) {
  if (din[0] === dout[0] && din[1] === dout[1]) return 1;
  if (din[0] === -dout[0] && din[1] === -dout[1]) return 1;
  return straight ? Math.SQRT1_2 : Math.PI / 4;
}

/**
 * Przejazd przez pole od połowy krawędzi wjazdu do połowy krawędzi wyjazdu.
 * din / dout – kierunek wjazdu i wyjazdu, u = 0..1, straight = ukośny odcinek zamiast łuku.
 * Wynik: [x, y, tx, ty] – przesunięcie od środka pola i jednostkowy kierunek jazdy.
 */
export function cellPath(din, dout, u, straight) {
  const turning = din[0] !== dout[0] || din[1] !== dout[1];
  const back = turning && din[0] === -dout[0] && din[1] === -dout[1];
  if (!turning) return [(u - 0.5) * din[0], (u - 0.5) * din[1], din[0], din[1]];
  if (back) {
    // koniec trasy: do środka pola i z powrotem
    return u < 0.5 ? [(u - 0.5) * din[0], (u - 0.5) * din[1], din[0], din[1]] : [(u - 0.5) * dout[0], (u - 0.5) * dout[1], dout[0], dout[1]];
  }
  if (straight) {
    const k = Math.SQRT1_2;
    return [0.5 * (u * dout[0] - (1 - u) * din[0]), 0.5 * (u * dout[1] - (1 - u) * din[1]), (din[0] + dout[0]) * k, (din[1] + dout[1]) * k];
  }
  // ćwiartka okręgu o promieniu 0.5 wokół narożnika pola między wjazdem a wyjazdem
  const a = (u * Math.PI) / 2;
  const cs = Math.cos(a);
  const sn = Math.sin(a);
  return [
    0.5 * (dout[0] - din[0]) - 0.5 * cs * dout[0] + 0.5 * sn * din[0],
    0.5 * (dout[1] - din[1]) - 0.5 * cs * dout[1] + 0.5 * sn * din[1],
    cs * din[0] + sn * dout[0],
    cs * din[1] + sn * dout[1],
  ];
}

export const isDiagonalRoad = (c, x, y) => isDiagonal(c, x, y, NET.ROAD);
export const isDiagonalRail = (c, x, y) => isDiagonal(c, x, y, NET.RAIL);
