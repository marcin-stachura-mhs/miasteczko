// Każda ikona użyta w kodzie musi mieć plik PNG (inaczej dziecko zobaczy pusty przycisk)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { ICONS, icon } from '../src/ui/icons.js';
import { CATEGORIES, TOOLS } from '../src/config/tools.js';
import { TASKS } from '../src/config/tasks.js';
import { GUIDE } from '../src/config/help.js';

const FLAT = ['share', 'addHome'];
const known = (name) => ICONS.indexOf(name) >= 0 || FLAT.indexOf(name) >= 0;

test('ikony: lista zgadza się z plikami w public/assets/ui', () => {
  const files = readdirSync('public/assets/ui').filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4));
  assert.deepEqual(files.sort(), ICONS.slice().sort());
});

test('ikony: wszystkie nazwy użyte w narzędziach, zadaniach, poradniku i oknach istnieją', () => {
  const used = [];
  for (const t of Object.values(TOOLS)) if (t.icon.indexOf('sprite:') !== 0) used.push(t.icon);
  for (const list of [CATEGORIES, TASKS, GUIDE]) for (const x of list) used.push(x.icon);
  for (const file of ['src/main.js', 'src/ui/hud.js', 'src/ui/dialogs.js', 'src/ui/updater.js']) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(?<![.\w])(?:icon|bigButton|toggle|btn)\((?:\w+, )?(?:'(?:btn[^']*)', )?'(\w+)'(?! \+)/g)) used.push(m[1]);
    for (const m of src.matchAll(/icon: '(\w+)'(?! \+)/g)) used.push(m[1]);
  }
  assert.ok(used.length > 60, 'wzorzec przestał znajdować ikony: ' + used.length);
  for (const name of used) assert.ok(known(name), 'nieznana ikona: ' + name);
});

test('ikony: obrazek ma ścieżkę względną i rozmiar, a ikony Safari zostają w SVG', () => {
  const html = icon('coin', 26);
  const src = html.match(/src="([^"]+)"/)[1];
  assert.ok(existsSync('public/' + src));
  assert.match(html, /width="26" height="26"/);
  assert.match(icon('share'), /^<svg/);
});
