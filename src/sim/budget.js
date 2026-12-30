import { NET } from '../config/constants.js';
import { BUILDINGS } from '../config/buildings.js';

// Miesięczne finanse: podatki minus utrzymanie dróg i budynków.
export function monthlyBudget(c, stats, taxRate) {
  let roads = 0;
  let rails = 0;
  let upkeep = 0;
  const n = c.w * c.h;
  for (let i = 0; i < n; i++) {
    if (c.net[i] & NET.ROAD) roads++;
    if (c.net[i] & NET.RAIL) rails++;
    if (c.bld[i]) upkeep += BUILDINGS[c.bld[i]].upkeep;
  }
  const income = Math.round((stats.residents * 0.05 + (stats.cJobs + stats.iJobs) * 0.04) * taxRate);
  const expense = Math.round(roads * 0.3 + rails * 0.5 + upkeep);
  return { income, expense };
}
