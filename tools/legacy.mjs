// Wersja gry dla starego Safari (iPhone 4s / iOS 7 i wszystko przed iOS 10): te same źródła, inny zapis.
//  - JS:  esbuild skleja, Babel tłumaczy na ES5, esbuild minifikuje (i odrzuca, gdyby zostało coś nowszego)
//  - CSS: zmienne var(--x) wyliczone na stałe, flexbox/transform/animacje z przedrostkiem -webkit-
import * as esbuild from 'esbuild';
import { transformAsync } from '@babel/core';
import presetEnv from '@babel/preset-env';
import { readFileSync } from 'node:fs';

export async function legacyJs({ define, minify }) {
  const bundle = await esbuild.build({
    entryPoints: ['src/legacy/main.js'],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2020',
    loader: { '.css': 'empty' },
    define,
    logLevel: 'warning',
  });
  const es5 = await transformAsync(bundle.outputFiles[0].text, {
    babelrc: false,
    configFile: false,
    compact: false,
    sourceType: 'script',
    // w grze pętle for..of i destrukturyzacja chodzą tylko po tablicach (i TouchList), bez Symbol.iterator
    assumptions: { iterableIsArray: true, noDocumentAll: true, setClassMethods: true, noClassCalls: true },
    presets: [[presetEnv, { targets: { ios: '7' }, modules: false, exclude: ['transform-typeof-symbol'] }]],
  });
  const out = await esbuild.transform(es5.code, { target: 'es5', minify, legalComments: 'none' });
  return out.code;
}

export async function legacyCss({ minify }) {
  const css = lowerCss(readFileSync('src/ui/ui.css', 'utf8') + '\n' + readFileSync('src/legacy/legacy.css', 'utf8'));
  return minify ? (await esbuild.transform(css, { loader: 'css', minifyWhitespace: true, minifySyntax: false })).code : css;
}

// ---------- CSS ----------

const PREFIXED = /^(flex|flex-(direction|wrap|flow|grow|shrink|basis)|justify-content|align-(items|self|content)|order|transform|transform-origin|animation|animation-[a-z-]+)$/;
const UNSUPPORTED = /\b(env|min|max|clamp)\(/;

export function lowerCss(css) {
  const nodes = parse(css.replace(/\/\*[\s\S]*?\*\//g, ''));
  // zmienne z :root – podstawowe i nadpisane w kolejnych @media (każde węższe @media mieści się w poprzednich)
  const media = nodes.filter((n) => n.at && n.name.indexOf('@media') === 0);
  const env = [Object.assign({}, ...nodes.filter((n) => !n.at && n.name === ':root').map(varsOf))];
  for (const m of media) env.push(Object.assign({}, env[env.length - 1], ...m.children.filter((n) => n.name === ':root').map(varsOf)));

  const rule = (n, ctx) => {
    if (n.name === ':root') return '';
    const base = n.decls.filter(([p, v]) => p.indexOf('--') !== 0 && !UNSUPPORTED.test(v));
    let out = block(n.name, base.map(([p, v]) => [p, resolve(v, env[ctx])]));
    // gdzie zmienna zmienia się w @media, tam zaraz po regule trafia jej poprawiona kopia
    for (let k = ctx + 1; k < env.length; k++) {
      const changed = base.filter(([, v]) => resolve(v, env[k]) !== resolve(v, env[k - 1])).map(([p, v]) => [p, resolve(v, env[k])]);
      if (!changed.length) continue;
      const copy = block(n.name, changed);
      out += ctx ? '}\n' + media[k - 1].name + '{\n' + copy + '}\n' + media[ctx - 1].name + '{\n' : media[k - 1].name + '{\n' + copy + '}\n';
    }
    return out;
  };

  return nodes
    .map((n) => {
      if (!n.at) return rule(n, 0);
      if (n.name.indexOf('@media') === 0) {
        const ctx = media.indexOf(n) + 1;
        return n.name + '{\n' + n.children.map((c) => rule(c, ctx)).join('') + '}\n';
      }
      if (n.name.indexOf('@-webkit-keyframes') === 0) return ''; // powstaje z @keyframes
      if (n.name.indexOf('@keyframes') === 0) {
        const body = n.children.map((c) => block(c.name, c.decls.map(([p, v]) => [p, resolve(v, env[0])]))).join('');
        return n.name.replace('@', '@-webkit-') + '{\n' + body + '}\n' + n.name + '{\n' + body + '}\n';
      }
      throw new Error('Nieznana reguła CSS: ' + n.name);
    })
    .join('');
}

const varsOf = (n) => Object.fromEntries(n.decls.filter(([p]) => p.indexOf('--') === 0));

function block(selector, decls) {
  const out = [];
  for (const [p, v] of decls) {
    if (p.indexOf('-webkit-animation') === 0 || p.indexOf('-webkit-transform') === 0) continue; // dopisujemy sami
    if (p === 'display' && /^(inline-)?flex$/.test(v)) out.push([p, v.replace('flex', '-webkit-flex').replace('inline--webkit-flex', '-webkit-inline-flex')], [p, v]);
    // iOS 7 animuje tylko -webkit-transform; wersja z przedrostkiem musi być ostatnia
    else if (p === 'transition') out.push([p, v], ['-webkit-transition', v.replace(/\btransform\b/g, '-webkit-transform')]);
    else if (PREFIXED.test(p)) out.push(['-webkit-' + p, v], [p, v]);
    else out.push([p, v]);
  }
  return out.length ? selector + '{' + out.map(([p, v]) => p + ':' + v).join(';') + '}\n' : '';
}

function resolve(value, vars) {
  let v = value;
  for (let guard = 0; v.indexOf('var(') >= 0; guard++) {
    if (guard > 20) throw new Error('Zapętlona zmienna CSS: ' + value);
    v = v.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (_, name, fallback) => {
      const r = vars[name] !== undefined ? vars[name] : fallback;
      if (r === undefined) throw new Error('Nieznana zmienna CSS: ' + name);
      return r;
    });
  }
  // calc() z samych pikseli liczymy od razu
  return v.replace(/calc\(([^()%]*)\)/g, (all, expr) => {
    if (!/^[\d.px\s+*/-]+$/.test(expr)) return all;
    return Math.round(Function('return ' + expr.replace(/px/g, ''))() * 100) / 100 + 'px';
  });
}

// prosty parser: reguły, @media i @keyframes (bez średników i klamr w napisach poza content)
function parse(css) {
  const out = [];
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    const name = css.slice(i, open).trim().replace(/\s+/g, ' ');
    let depth = 1;
    let k = open + 1;
    for (; depth && k < css.length; k++) depth += css[k] === '{' ? 1 : css[k] === '}' ? -1 : 0;
    if (depth) throw new Error('Niezamknięta reguła CSS: ' + name);
    const body = css.slice(open + 1, k - 1);
    if (name[0] === '@') out.push({ at: true, name, children: parse(body) });
    else {
      const decls = body
        .split(';')
        .map((d) => d.trim())
        .filter(Boolean)
        .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]);
      out.push({ at: false, name, decls });
    }
    i = k;
  }
  return out;
}
