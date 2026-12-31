import { Emitter } from './core/events.js';
import { createRng } from './core/rng.js';
import { Editor } from './world/editor.js';
import { generateCity } from './world/worldgen.js';
import { Simulation } from './sim/simulation.js';

export const DEFAULT_SETTINGS = {
  budget: false, // false = nieskończone pieniądze (tryb zabawy)
  disasters: false,
  problems: false, // przestępczość, zanieczyszczenia i upadek budynków
};

/** Stan jednej rozgrywki + punkt wejścia dla wszystkich modułów. */
export class Game {
  constructor() {
    this.events = new Emitter();
    this.editor = new Editor(null);
    this.sim = new Simulation(this);
    this.speed = 1;
    this.prefs = { sound: true, music: true, classic: false };
  }

  newCity({ size, seed, settings }) {
    const s = seed == null ? Math.floor(Math.random() * 1e9) : seed;
    this.load({
      city: generateCity(size, s),
      seed: s,
      money: 20000,
      taxRate: 7,
      year: 1,
      month: 0,
      milestone: 0,
      taskIndex: 0,
      settings: Object.assign({}, DEFAULT_SETTINGS, settings),
      name: '',
    });
  }

  load(state) {
    this.city = state.city;
    this.seed = state.seed;
    this.rng = createRng(state.rngState || state.seed);
    this.money = state.money;
    this.taxRate = state.taxRate;
    this.year = state.year;
    this.month = state.month;
    this.milestone = state.milestone || 0;
    this.taskIndex = state.taskIndex || 0;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, state.settings);
    this.name = state.name || '';
    this.lastBudget = { income: 0, expense: 0 };
    this.editor.setCity(this.city);
    this.sim.reset();
    this.sim.refresh();
    this.events.emit('cityChanged');
    this.events.emit('month');
  }

  canAfford(cost) {
    return !this.settings.budget || cost <= 0 || this.money >= cost;
  }

  spend(cost) {
    if (this.settings.budget) this.money -= cost;
  }

  setSetting(key, value) {
    this.settings[key] = value;
    this.sim.refresh();
    this.events.emit('settings');
    this.events.emit('month');
  }

  population() {
    return this.stats ? this.stats.residents : 0;
  }
}
