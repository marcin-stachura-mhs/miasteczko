import { serialize, deserialize } from './serialize.js';
import demoCity from '../config/demoCity.js';

const PREFIX = 'miasteczko.';
export const SLOTS = ['auto', '1', '2', '3', '4'];
// Miasto pokazowe: dodatkowy „slot” tylko do odczytu; tak samo nazywa się wczytane miasto, póki gracz nic w nim nie zmieni
export const DEMO = 'demo';

/** Zapisy w localStorage: slot "auto" (autozapis) + 4 sloty gracza, każdy z miniaturką mapy. */
export class Storage {
  constructor(game) {
    this.game = game;
  }

  save(slot, thumbnail) {
    const data = serialize(this.game);
    data.thumbnail = thumbnail || '';
    try {
      localStorage.setItem(PREFIX + 'slot.' + slot, JSON.stringify(data));
      return true;
    } catch (e) {
      // Safari w trybie prywatnym lub brak miejsca
      return false;
    }
  }

  load(slot) {
    if (slot === DEMO) return deserialize(demoCity);
    const raw = safeGet(PREFIX + 'slot.' + slot);
    if (!raw) return null;
    return deserialize(JSON.parse(raw));
  }

  info(slot) {
    const raw = safeGet(PREFIX + 'slot.' + slot);
    if (!raw) return null;
    try {
      const d = JSON.parse(raw);
      return { slot, population: d.population, year: d.year, thumbnail: d.thumbnail, savedAt: d.savedAt };
    } catch (e) {
      return null;
    }
  }

  remove(slot) {
    try {
      localStorage.removeItem(PREFIX + 'slot.' + slot);
    } catch (e) {
      /* ignore */
    }
  }

  exportJson() {
    return JSON.stringify(serialize(this.game));
  }

  importJson(text) {
    return deserialize(JSON.parse(text));
  }

  prefs() {
    try {
      return JSON.parse(safeGet(PREFIX + 'prefs') || '{}');
    } catch (e) {
      return {};
    }
  }

  savePrefs(p) {
    try {
      localStorage.setItem(PREFIX + 'prefs', JSON.stringify(p));
    } catch (e) {
      /* ignore */
    }
  }
}

function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}
