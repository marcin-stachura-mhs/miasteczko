import { NET, ZONE } from './constants.js';
import { BUILDINGS } from './buildings.js';
import { computeRail } from '../sim/rail.js';

// Zadania-samouczek: pokazywane po jednym; "hint" = kategoria paska narzędzi, którą podświetlamy.
export const TASKS = [
  { icon: 'road', text: 'Zbuduj drogę', hint: 'roads', check: (s) => s.roads >= 6 },
  { icon: 'zoneR', text: 'Obok drogi zaznacz domy', hint: 'zones', check: (s) => s.zone[ZONE.R] >= 6 },
  { icon: 'power', text: 'Postaw elektrownię', hint: 'power', check: (s) => s.plants >= 1 },
  { icon: 'power', text: 'Doprowadź prąd do domów', hint: 'roads', check: (s) => s.poweredR >= 1 },
  { icon: 'person', text: 'Poczekaj na 20 mieszkańców', check: (s) => s.pop >= 20 },
  { icon: 'zoneC', text: 'Zaznacz miejsce na sklepy', hint: 'zones', check: (s) => s.zone[ZONE.C] >= 4 },
  { icon: 'zoneI', text: 'Zaznacz fabryki – z dala od domów', hint: 'zones', check: (s) => s.zone[ZONE.I] >= 4 },
  { icon: 'nature', text: 'Postaw park albo plac zabaw', hint: 'nature', check: (s) => s.has.park || s.has.playground },
  { icon: 'person', text: 'Miasto ma 100 mieszkańców', check: (s) => s.pop >= 100 },
  { icon: 'services', text: 'Zbuduj szkołę', hint: 'services', check: (s) => s.has.school },
  { icon: 'fireIcon', text: 'Zbuduj straż pożarną', hint: 'services', check: (s) => s.has.fire },
  { icon: 'zoneR', text: 'Domek urośnie w większy dom', check: (s) => s.maxLevel[ZONE.R] >= 2 },
  { icon: 'services', text: 'Zbuduj policję', hint: 'services', check: (s) => s.has.police },
  { icon: 'zoneR', text: 'Wyrośnie blok! (parki, szkoła, woda)', hint: 'nature', check: (s) => s.maxLevel[ZONE.R] >= 3 },
  { icon: 'person', text: 'Miasto ma 1000 mieszkańców', check: (s) => s.pop >= 1000 },
  { icon: 'special', text: 'Zbuduj stadion', hint: 'special', check: (s) => s.has.stadium },
  { icon: 'person', text: 'Miasto ma 3000 mieszkańców', check: (s) => s.pop >= 3000 },
  { icon: 'special', text: 'Zbuduj lotnisko', hint: 'special', check: (s) => s.has.airport },
  { icon: 'rail', text: 'Połącz torami dwa dworce', hint: 'roads', check: (s) => s.railStations >= 2 },
];

/** Zbiera liczby potrzebne do sprawdzania zadań. */
export function taskStats(c, population) {
  const s = { roads: 0, zone: [0, 0, 0, 0], maxLevel: [0, 0, 0, 0], plants: 0, poweredR: 0, pop: population, has: {} };
  const n = c.w * c.h;
  for (let i = 0; i < n; i++) {
    if (c.net[i] & NET.ROAD) s.roads++;
    const z = c.zone[i];
    if (z) {
      s.zone[z]++;
      if (c.level[i] > s.maxLevel[z]) s.maxLevel[z] = c.level[i];
      if (z === ZONE.R && c.powered[i]) s.poweredR++;
    }
    const def = c.bld[i] ? BUILDINGS[c.bld[i]] : null;
    if (def) {
      s.has[def.key] = true;
      if (def.supply) s.plants++;
    }
  }
  s.railStations = s.has.station ? computeRail(c).active : 0;
  return s;
}
