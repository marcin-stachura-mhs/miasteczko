import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSync, traverse } from '@babel/core';
import { legacyJs, legacyCss, lowerCss } from '../tools/legacy.mjs';
import { SmallPromise, SmallMap, assign, hypot, sign, imul, fill } from '../src/legacy/polyfills.js';

// ---------- game.legacy.js ----------

// wszystko, czego gra może użyć z przeglądarki na iOS 7 (Map i Promise dokłada src/legacy/polyfills.js)
const KNOWN = `Array ArrayBuffer Blob Date Error FileReader Float32Array Float64Array Image Int32Array JSON Map Math Number Object
  Promise String Symbol TypeError URL Uint16Array Uint32Array Uint8Array XMLHttpRequest arguments atob btoa clearInterval clearTimeout
  document localStorage location navigator parseInt parseFloat performance requestAnimationFrame setInterval setTimeout window undefined`.split(/\s+/);
const TOO_NEW = `flat flatMap includes find findIndex startsWith endsWith repeat padStart padEnd replaceAll trimStart trimEnd from of
  values entries fromEntries closest matches append prepend replaceWith replaceChildren toBlob trunc log2 log10 cbrt fround finally
  allSettled race any roundRect subarrayCopy copyWithin`.split(/\s+/);

test('stara wersja jest w ES5 i używa tylko tego, co zna iOS 7', async () => {
  const code = await legacyJs({ define: { __DEV__: 'false', __VERSION__: '"test"' }, minify: false });
  const ast = parseSync(code, { sourceType: 'script', configFile: false, babelrc: false });
  const modern = {};
  const calls = {};
  let globals = [];
  traverse(ast, {
    Program(p) {
      p.scope.crawl();
      globals = Object.keys(p.scope.globals);
    },
    'ArrowFunctionExpression|Class|TemplateLiteral|SpreadElement|RestElement|ForOfStatement|AssignmentPattern|ObjectPattern|ArrayPattern|OptionalMemberExpression'(p) {
      modern[p.node.type] = true;
    },
    VariableDeclaration(p) {
      if (p.node.kind !== 'var') modern[p.node.kind] = true;
    },
    CallExpression(p) {
      const c = p.node.callee;
      if (c.type === 'MemberExpression' && !c.computed) calls[c.property.name] = true;
    },
  });
  assert.deepEqual(Object.keys(modern), []);
  assert.deepEqual(globals.filter((g) => !KNOWN.includes(g)), [], 'nowe API: dopisz zamiennik w src/legacy/polyfills.js albo zmień kod');
  assert.deepEqual(TOO_NEW.filter((m) => calls[m]), [], 'metody nieznane w iOS 7');
});

test('index.html sam wybiera wersję, a wykrywanie jest w ES5', () => {
  const html = readFileSync('public/index.html', 'utf8');
  for (const f of ['game.js', 'game.css', 'game.legacy.js', 'game.legacy.css']) assert.ok(html.includes("'" + f + "'"), f);
  // tło na wypadek pomyłki: składnia ES6 może wystąpić tylko w tekście dla new Function
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1].replace(/new Function\(.*\);/, ''));
  assert.equal(scripts.length, 3);
  for (const s of scripts) assert.doesNotMatch(s.replace(/\/\/.*$/gm, ''), /=>|`|\b(let|const|class)\b/);
});

// ---------- game.legacy.css ----------

test('CSS starej wersji: bez zmiennych i nowych funkcji, z przedrostkami -webkit-', async () => {
  const css = await legacyCss({ minify: false });
  assert.doesNotMatch(css, /var\(|--[a-z]|\benv\(|\bmin\(|\bmax\(|\bclamp\(/);
  assert.equal((css.match(/display:flex/g) || []).length, (css.match(/display:-webkit-flex/g) || []).length);
  for (const name of css.match(/@keyframes [\w-]+/g)) assert.ok(css.includes(name.replace('@', '@-webkit-')), name);
  assert.match(css, /-webkit-transition:[^;}]*-webkit-transform/);
});

test('zmienna CSS zmieniona w @media trafia do każdej reguły, która jej używa', () => {
  const css = lowerCss(`:root { --a: 10px; --b: var(--a); }
    .x { width: var(--a); height: calc(var(--b) + 2px); color: red; }
    @media (max-width: 400px) { :root { --a: 5px; } .y { width: var(--a); } }`).replace(/\s+/g, ' ');
  assert.equal(css.trim(), '.x{width:10px;height:12px;color:red} @media (max-width: 400px){ .x{width:5px;height:7px} } @media (max-width: 400px){ .y{width:5px} }');
});

// ---------- zamienniki brakujących funkcji ----------

test('zamienniki funkcji liczą tak samo jak wbudowane', () => {
  for (const [a, b] of [[3, 4], [-5, 12], [0, 0], [123456789, 987654321], [-1, 0xffffffff], [0x7fffffff, 0x7fffffff]]) {
    assert.equal(imul(a, b), Math.imul(a, b));
    assert.ok(Math.abs(hypot(a, b) - Math.hypot(a, b)) < 1e-6 * (1 + Math.hypot(a, b)));
    assert.equal(sign(a), Math.sign(a));
  }
  assert.deepEqual(assign({ a: 1 }, { b: 2 }, null, { a: 3 }), { a: 3, b: 2 });
  assert.deepEqual([...fill.call(new Uint8Array(3), 7)], [7, 7, 7]);
  const m = new SmallMap().set(5, 'a').set('5', 'b');
  assert.deepEqual([m.get(5), m.get('5'), m.get(6), m.has(5), m.has(6)], ['a', 'b', undefined, true, false]);
});

test('zastępczy Promise: łańcuch, błędy i all', async () => {
  const wait = (v, ms) => new SmallPromise((ok) => setTimeout(() => ok(v), ms));
  assert.deepEqual(await SmallPromise.all([wait(1, 5), 2, wait(3, 1)]), [1, 2, 3]);
  assert.deepEqual(await SmallPromise.all([]), []);
  assert.equal(await wait(2, 1).then((v) => wait(v * 10, 1)).then((v) => v + 1), 21);
  assert.equal(await SmallPromise.reject(new Error('x')).then(() => 'nie').catch((e) => e.message), 'x');
  assert.equal(await wait(1, 1).then(() => { throw new Error('y'); }).catch((e) => e.message), 'y');
  assert.equal(await SmallPromise.all([wait(1, 1), SmallPromise.reject('z')]).catch((e) => e), 'z');
});
