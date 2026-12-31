import { ZONE } from '../config/constants.js';
import { ZONE_CAPACITY, ZONE_SPRITES, LEVEL_LAND_VALUE } from '../config/zones.js';
import { BUILDINGS } from '../config/buildings.js';
import { clamp } from '../core/util.js';

export const TRAFFIC_JAM_POP = 1500; // od tylu mieszkańców bez kolei robią się korki
const RAIL_GROWTH = 1.6; // szybszy rozwój przy działającym dworcu
const RAIL_VALUE_BONUS = 15; // o tyle niższy próg wartości terenu dla większych budynków

// Spis: ilu mieszkańców i miejsc pracy ma miasto.
export function census(c) {
  const s = { residents: 0, cJobs: 0, iJobs: 0, zones: 0, unpowered: 0, noAccess: 0, boosts: {} };
  const n = c.w * c.h;
  for (let i = 0; i < n; i++) {
    const z = c.zone[i];
    if (z) {
      s.zones++;
      const lvl = c.level[i];
      const cap = ZONE_CAPACITY[z][lvl];
      if (z === ZONE.R) s.residents += cap;
      else if (z === ZONE.C) s.cJobs += cap;
      else s.iJobs += cap;
      if (!c.powered[i]) s.unpowered++;
      if (!c.access[i]) s.noAccess++;
    }
    const def = c.bld[i] ? BUILDINGS[c.bld[i]] : null;
    if (def && def.boost) s.boosts[def.boost] = true;
  }
  return s;
}

/** Popyt na strefy w zakresie -1..1 (słupki R/C/I w interfejsie). */
export function computeDemand(stats, taxRate, budgetOn) {
  const res = stats.residents;
  const jobs = stats.cJobs + stats.iJobs;
  // Sprzężenie zwrotne > 1 (1.3 * (0.4 + 0.5) ≈ 1.17): miasto rośnie, dopóki są wolne strefy.
  // Przy zerowym sprzężeniu popyt utykał w miejscu mimo pustych działek.
  let r = (jobs * 1.3 + 40) / (res + 15) - 1;
  let cDem = (res * 0.4 + 20) / (stats.cJobs + 12) - 1;
  let iDem = (res * 0.5 + 30) / (stats.iJobs + 15) - 1;
  if (budgetOn) {
    const t = (taxRate - 7) * 0.06;
    r -= t;
    cDem -= t;
    iDem -= t;
  }
  // działająca kolej przyciąga mieszkańców, sklepy i fabryki (towary)
  const rail = Math.min(stats.railStations || 0, 4);
  r += rail * 0.05;
  cDem += rail * 0.04;
  iDem += rail * 0.03;
  // duże miasto bez kolei się korkuje: mało kto chce się wprowadzić
  if (res > TRAFFIC_JAM_POP && !rail) {
    r = Math.min(r, 0.1);
    cDem = Math.min(cDem, 0.1);
  }
  // duże miasto potrzebuje stadionu, portu i lotniska (jak w klasyku)
  if (res > 2500 && !stats.boosts.R) r = Math.min(r, 0.05);
  if (stats.iJobs > 900 && !stats.boosts.I) iDem = Math.min(iDem, 0.05);
  if (stats.cJobs > 900 && !stats.boosts.C) cDem = Math.min(cDem, 0.05);
  return { R: clamp(r, -1, 1), C: clamp(cDem, -1, 1), I: clamp(iDem, -1, 1) };
}

/**
 * Rozwój i upadek zabudowy. Zwraca listę pól, które urosły (do efektu iskierek).
 * settings.problems=false (tryb dla dzieci) -> budynki nigdy nie podupadają.
 */
export function growZones(c, demand, settings, rng) {
  const grown = [];
  const n = c.w * c.h;
  const demandFor = [0, demand.R, demand.C, demand.I];
  for (let i = 0; i < n; i++) {
    const z = c.zone[i];
    if (!z || c.fire[i]) continue;
    const lvl = c.level[i];
    const d = demandFor[z];
    const ok = c.access[i] && c.powered[i];
    if (ok) {
      if (c.rubble[i] && rng.chance(0.1)) c.rubble[i] = 0; // odbudowa po katastrofie
      if (c.rubble[i]) continue;
      if (d <= 0 || lvl >= 3) {
        if (settings.problems && d < -0.4 && lvl > 0 && rng.chance(0.03 * -d)) setLevel(c, i, lvl - 1, rng);
        continue;
      }
      if (settings.problems && z === ZONE.R && c.pollution[i] > 140) continue;
      const nextLvl = lvl + 1;
      // dworzec w pobliżu: łatwiej o bloki (niższy próg wartości terenu) i szybszy rozwój
      const rail = c.railCov[i];
      if (c.landValue[i] < LEVEL_LAND_VALUE[nextLvl] - (rail ? RAIL_VALUE_BONUS : 0)) continue;
      // awans nie zależy tylko od popytu – ładna okolica rośnie, nawet gdy popyt jest mały
      let p = lvl === 0 ? 0.22 * d + 0.03 : lvl === 1 ? 0.04 + 0.06 * d : 0.03 + 0.05 * d;
      if (rail) p *= RAIL_GROWTH;
      if (rng.chance(p)) {
        setLevel(c, i, nextLvl, rng);
        grown.push(i);
      }
    } else if (settings.problems && lvl > 0 && rng.chance(0.04)) {
      setLevel(c, i, lvl - 1, rng);
    }
  }
  if (grown.length) c.touch(false);
  return grown;
}

function setLevel(c, i, lvl, rng) {
  c.level[i] = lvl;
  if (lvl > 0) c.variant[i] = rng.int(ZONE_SPRITES[c.zone[i]][lvl - 1].length);
  c.touch(false);
}
