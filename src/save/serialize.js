import { City, SAVED_LAYERS } from '../world/city.js';

export const SAVE_FORMAT = 'miasteczko';
export const SAVE_VERSION = 1;

/** Stan gry -> zwykły obiekt JSON (warstwy mapy kompresowane RLE + base64). */
export function serialize(game) {
  const c = game.city;
  const layers = {};
  for (const name of SAVED_LAYERS) layers[name] = encodeLayer(c[name]);
  return {
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    name: game.name,
    w: c.w,
    h: c.h,
    seed: game.seed,
    rngState: game.rng.getState(),
    money: game.money,
    taxRate: game.taxRate,
    year: game.year,
    month: game.month,
    milestone: game.milestone,
    taskIndex: game.taskIndex || 0,
    settings: game.settings,
    population: game.population(),
    layers,
  };
}

/** Obiekt JSON -> stan dla game.load(). Rzuca błąd, jeśli plik nie pasuje. */
export function deserialize(data) {
  if (!data || data.format !== SAVE_FORMAT) throw new Error('To nie jest zapis Miasteczka');
  if (data.version > SAVE_VERSION) throw new Error('Zapis z nowszej wersji gry');
  const city = new City(data.w, data.h);
  for (const name of SAVED_LAYERS) {
    if (data.layers[name]) decodeLayer(data.layers[name], city[name]);
  }
  city.rebuildAnchors();
  city.touch(true);
  return {
    city,
    seed: data.seed,
    rngState: data.rngState,
    money: data.money,
    taxRate: data.taxRate,
    year: data.year,
    month: data.month,
    milestone: data.milestone,
    taskIndex: data.taskIndex || 0,
    settings: data.settings,
    name: data.name,
  };
}

// RLE: pary (długość 1..255, wartość)
export function encodeLayer(arr) {
  const out = [];
  let i = 0;
  while (i < arr.length) {
    const v = arr[i];
    let run = 1;
    while (i + run < arr.length && arr[i + run] === v && run < 255) run++;
    out.push(run, v);
    i += run;
  }
  let bin = '';
  const CHUNK = 8192;
  for (let k = 0; k < out.length; k += CHUNK) bin += String.fromCharCode.apply(null, out.slice(k, k + CHUNK));
  return btoa(bin);
}

export function decodeLayer(b64, target) {
  const bin = atob(b64);
  let p = 0;
  for (let k = 0; k + 1 < bin.length; k += 2) {
    const run = bin.charCodeAt(k);
    const v = bin.charCodeAt(k + 1);
    for (let r = 0; r < run && p < target.length; r++) target[p++] = v;
  }
}
