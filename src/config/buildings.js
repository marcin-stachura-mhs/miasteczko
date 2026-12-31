// Definicje budynków stawianych przez gracza. id jest zapisywane w stanie gry – nie zmieniać istniejących!
//  supply   – ile "jednostek prądu" daje elektrownia
//  use      – ile prądu zużywa budynek
//  pollution – emisja zanieczyszczeń (rozmywana na mapie)
//  police/fire – promień ochrony
//  value    – wpływ na wartość terenu (siła, promień)
//  boost    – odblokowuje większy popyt dla strefy (jak stadion/port/lotnisko w klasyku)
//  station  – dworzec kolejowy (zasięg dojazdu i wartości terenu, gdy jest połączony z innym)
export const BUILDINGS = [
  null,
  { id: 1, key: 'police', size: 2, cost: 500, upkeep: 20, use: 2, police: 12 },
  { id: 2, key: 'fire', size: 2, cost: 500, upkeep: 20, use: 2, fire: 12 },
  { id: 3, key: 'school', size: 2, cost: 600, upkeep: 15, use: 2, value: [30, 8] },
  { id: 4, key: 'hospital', size: 2, cost: 600, upkeep: 15, use: 2, value: [20, 10] },
  { id: 5, key: 'park', size: 1, cost: 20, upkeep: 0, use: 0, value: [20, 4], pollution: -12 },
  { id: 6, key: 'playground', size: 2, cost: 150, upkeep: 1, use: 0, value: [30, 5], pollution: -10 },
  { id: 7, key: 'wind', size: 1, cost: 300, upkeep: 2, supply: 40 },
  { id: 8, key: 'solar', size: 2, cost: 1500, upkeep: 5, supply: 150 },
  { id: 9, key: 'coal_plant', size: 3, cost: 3000, upkeep: 30, supply: 500, pollution: 120 },
  { id: 10, key: 'stadium', size: 3, cost: 3000, upkeep: 20, use: 4, value: [10, 8], boost: 'R' },
  { id: 11, key: 'port', size: 3, cost: 4000, upkeep: 20, use: 3, pollution: 30, boost: 'I', needsWater: true },
  { id: 12, key: 'airport', size: 4, cost: 8000, upkeep: 40, use: 4, pollution: 40, boost: 'C' },
  // dworzec: działa, gdy tory łączą go z innym dworcem (sim/rail.js)
  { id: 13, key: 'station', size: 2, cost: 800, upkeep: 10, use: 1, station: true },
];

export const BUILDING_BY_KEY = {};
for (let i = 1; i < BUILDINGS.length; i++) BUILDING_BY_KEY[BUILDINGS[i].key] = BUILDINGS[i];

export function spriteForBuilding(def) {
  return def.key;
}
