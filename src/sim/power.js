import { NET } from '../config/constants.js';
import { BUILDINGS } from '../config/buildings.js';

/**
 * Prąd płynie od elektrowni przez linie, drogi, budynki i strefy.
 * Każda spójna sieć sumuje moc swoich elektrowni i rozdziela ją w kolejności BFS od elektrowni.
 * Zwraca { supply, used, short } – do wyświetlenia w interfejsie.
 */
export function computePower(c) {
  const n = c.w * c.h;
  c.powered.fill(0);
  const seen = new Uint8Array(n);
  const order = new Int32Array(n);
  let totalSupply = 0;
  let totalUsed = 0;
  let shortage = false;

  for (let start = 0; start < n; start++) {
    const def = BUILDINGS[c.bld[start]];
    if (!def || !def.supply || seen[start]) continue;

    // 1) zbierz komponent przewodzący, zaczynając od pól elektrowni
    let head = 0;
    let tail = 0;
    seen[start] = 1;
    order[tail++] = start;
    let supply = 0;
    while (head < tail) {
      const i = order[head++];
      const anchorDef = c.bld[i] ? BUILDINGS[c.bld[i]] : null;
      if (anchorDef && anchorDef.supply) supply += anchorDef.supply;
      const x = i % c.w;
      const y = (i - x) / c.w;
      if (x > 0) tryAdd(i - 1);
      if (x < c.w - 1) tryAdd(i + 1);
      if (y > 0) tryAdd(i - c.w);
      if (y < c.h - 1) tryAdd(i + c.w);
    }
    function tryAdd(j) {
      if (seen[j] || !conducts(c, j)) return;
      seen[j] = 1;
      order[tail++] = j;
    }

    // 2) rozdziel moc
    let left = supply;
    for (let k = 0; k < tail; k++) {
      const i = order[k];
      const use = consumption(c, i);
      if (use === 0) {
        c.powered[i] = 1;
      } else if (left >= use) {
        left -= use;
        c.powered[i] = 1;
      } else {
        shortage = true;
      }
    }
    totalSupply += supply;
    totalUsed += supply - left;
  }

  // pola budynków dziedziczą zasilanie po kotwicy
  for (let i = 0; i < n; i++) {
    const a = c.anchor[i];
    if (a >= 0 && a !== i) c.powered[i] = c.powered[a];
  }
  return { supply: totalSupply, used: totalUsed, short: shortage };
}

// Uproszczenie względem klasyka: drogi też przewodzą prąd (kable pod jezdnią), więc dziecko nie musi
// przeciągać linii przez każdą ulicę. Linie są potrzebne tylko przez pusty teren.
function conducts(c, i) {
  return (c.net[i] & (NET.WIRE | NET.ROAD)) !== 0 || c.anchor[i] >= 0 || c.zone[i] !== 0;
}

function consumption(c, i) {
  if (c.zone[i]) return c.level[i];
  if (c.bld[i]) {
    const def = BUILDINGS[c.bld[i]];
    return def.use || 0;
  }
  return 0;
}
