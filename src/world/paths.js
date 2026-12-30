// Wyznaczanie pól dla narzędzi przeciąganych.

/**
 * Trasa w kształcie litery L z punktu a do b (jak w Transport Tycoon: jedno przeciągnięcie zamiast klikania pól).
 * xFirst – czy najpierw iść w poziomie (ustalane z pierwszego ruchu palca).
 */
export function lPath(ax, ay, bx, by, xFirst) {
  const cells = [];
  const sx = Math.sign(bx - ax);
  const sy = Math.sign(by - ay);
  let x = ax;
  let y = ay;
  cells.push([x, y]);
  if (xFirst) {
    while (x !== bx) cells.push([(x += sx), y]);
    while (y !== by) cells.push([x, (y += sy)]);
  } else {
    while (y !== by) cells.push([x, (y += sy)]);
    while (x !== bx) cells.push([(x += sx), y]);
  }
  return cells;
}

export function rect(ax, ay, bx, by) {
  const cells = [];
  const x0 = Math.min(ax, bx);
  const x1 = Math.max(ax, bx);
  const y0 = Math.min(ay, by);
  const y1 = Math.max(ay, by);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells.push([x, y]);
  return cells;
}
