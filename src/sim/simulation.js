import { SPEEDS, MILESTONES } from '../config/constants.js';
import { computeAccess, computeWaterDistance } from './network.js';
import { computePower } from './power.js';
import { computeOverlays } from './overlays.js';
import { census, computeDemand, growZones } from './zones.js';
import { monthlyBudget } from './budget.js';
import { Disasters } from './disasters.js';
import { computeRail, forEachStationCell } from './rail.js';

/**
 * Główna pętla symulacji: co "miesiąc" przelicza sieci, wpływy, popyt, rozwój stref i finanse.
 * Wyniki trafiają do game.stats; zdarzenia ('month', 'grow', 'milestone') idą przez game.events.
 */
export class Simulation {
  constructor(game) {
    this.game = game;
    this.disasters = new Disasters(game);
    this.acc = 0;
    this.reset();
  }

  reset() {
    this.lastNetVersion = -1;
    this.waterDist = null;
    this.acc = 0;
    this.disasters.tornado = null;
  }

  update(dt) {
    const g = this.game;
    this.disasters.update(dt);
    const len = SPEEDS[g.speed];
    if (!len) return;
    this.acc += dt;
    if (this.acc >= len) {
      this.acc = Math.min(this.acc - len, len);
      this.step();
    }
  }

  // Przelicza wszystko bez upływu czasu (np. po wczytaniu gry lub budowie).
  refresh() {
    const g = this.game;
    const c = g.city;
    if (c.netVersion !== this.lastNetVersion) {
      this.waterDist = computeWaterDistance(c);
      this.lastNetVersion = c.netVersion;
    }
    // kolej i dojazd za każdym razem: dworzec to budynek, jego postawienie nie zmienia sieci
    g.rail = computeRail(c);
    c.railCov.fill(0);
    forEachStationCell(c, g.rail, (i) => (c.railCov[i] = 1));
    computeAccess(c, g.rail);
    g.power = computePower(c);
    computeOverlays(c, this.waterDist, g.settings.problems, g.rail);
    g.stats = census(c);
    g.stats.railStations = g.rail.active;
    g.demand = computeDemand(g.stats, g.taxRate, g.settings.budget);
  }

  step() {
    const g = this.game;
    const c = g.city;
    this.refresh();
    const grown = growZones(c, g.demand, g.settings, g.rng);
    if (grown.length) g.events.emit('grow', grown);
    this.disasters.monthly(g.rng);

    if (g.settings.budget) {
      const b = monthlyBudget(c, g.stats, g.taxRate);
      g.money += b.income - b.expense;
      g.lastBudget = b;
    }

    g.month++;
    if (g.month >= 12) {
      g.month = 0;
      g.year++;
      g.events.emit('year', g.year);
    }
    this.checkMilestones();
    g.events.emit('month');
  }

  checkMilestones() {
    const g = this.game;
    const pop = g.stats.residents;
    for (let k = MILESTONES.length - 1; k >= 0; k--) {
      if (pop >= MILESTONES[k].pop) {
        if (k + 1 > g.milestone) {
          g.milestone = k + 1;
          g.events.emit('milestone', MILESTONES[k]);
        }
        break;
      }
    }
  }
}
