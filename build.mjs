// Build gry: jeden plik game.js (IIFE) zgodny z Safari 10 (iPad 4 / iOS 10.3)
// i osobno game.legacy.js/.css dla iOS 7-9 (tools/legacy.mjs) - index.html wczytuje jedną z tych wersji.
//   node build.mjs build    -> dist/ (zminifikowane, z obsługą offline: sw.js + offline.appcache)
//   node build.mjs dev      -> serwer na http://0.0.0.0:5173 z przebudową przy zmianach (bez trybu offline)
//   node build.mjs preview  -> build + serwer statyczny na http://0.0.0.0:4173 (test offline/aktualizacji na iPadzie)
import * as esbuild from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join, extname, relative, resolve } from 'node:path';
import { legacyCss, legacyJs } from './tools/legacy.mjs';

const mode = process.argv[2] || 'build';
const outdir = 'dist';
const dev = mode === 'dev';
const version = sourceVersion();

rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir, { recursive: true });
cpSync('public', outdir, { recursive: true });
writeSpriteManifest();

const options = {
  entryPoints: ['src/main.js'],
  bundle: true,
  outfile: `${outdir}/game.js`,
  format: 'iife',
  target: ['safari10.1'],
  // iPad 4 = iOS 10.3 = Safari 10.1. Safari 10 obsługuje let/const i destrukturyzację w zwykłych formach;
  // esbuild odrzuca je tylko przez skrajne przypadki z testów zgodności (TDZ, zamykanie iteratorów).
  supported: { 'const-and-let': true, destructuring: true },
  minify: !dev,
  sourcemap: dev,
  define: { __DEV__: String(dev), __VERSION__: JSON.stringify(version) },
  logLevel: 'info',
};

if (dev) {
  // stara wersja przebudowuje się w tle, nie wstrzymując zwykłej
  const legacy = { name: 'legacy', setup: (b) => b.onEnd(() => void writeLegacy().catch((e) => console.error('wersja iOS 7:', e.message))) };
  const ctx = await esbuild.context({ ...options, plugins: [legacy] });
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: outdir, port: 5173, host: '0.0.0.0' });
  printUrls(port);
} else {
  await Promise.all([esbuild.build(options), writeLegacy()]);
  writeOfflineFiles();
  console.log(`  wersja ${version}`);
  if (mode === 'preview') serveStatic(4173);
}

// Wersja dla iOS 7-9: ES5 + CSS bez zmiennych
async function writeLegacy() {
  const [js, css] = await Promise.all([legacyJs(options), legacyCss(options)]);
  writeFileSync(`${outdir}/game.legacy.js`, js);
  writeFileSync(`${outdir}/game.legacy.css`, css);
}

// Wersja = skrót zawartości źródeł i zasobów: zmienia się tylko, gdy coś się naprawdę zmieniło.
function sourceVersion() {
  const h = createHash('sha1');
  for (const dir of ['src', 'public']) for (const f of listFiles(dir)) h.update(f).update(readFileSync(f));
  h.update(readFileSync('tools/legacy.mjs'));
  return h.digest('hex').slice(0, 10);
}

function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p));
    else if (!name.startsWith('.')) out.push(p);
  }
  return out;
}

// Lista dostępnych sprite'ów PNG – gra ładuje tylko te, które istnieją; resztę rysuje proceduralnie.
function writeSpriteManifest() {
  const dir = 'public/assets/sprites';
  const names = existsSync(dir)
    ? readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort()
    : [];
  mkdirSync(`${outdir}/assets/sprites`, { recursive: true });
  writeFileSync(`${outdir}/assets/sprites/manifest.json`, JSON.stringify({ sprites: names }));
}

// Tryb offline: Service Worker (nowe przeglądarki) + AppCache (iOS 10 na iPadzie 4 nie ma Service Workera).
function writeOfflineFiles() {
  const skip = new Set(['sw.js', 'offline.appcache']);
  const files = listFiles(outdir)
    .map((f) => relative(outdir, f).split('\\').join('/'))
    .filter((f) => !skip.has(f) && !f.endsWith('.map'))
    .map((f) => [f, statSync(join(outdir, f)).size]);

  const sw = readFileSync('src/pwa/sw.template.js', 'utf8')
    .replace('%VERSION%', version)
    // przeglądarka z Service Workerem nigdy nie użyje wersji dla iOS 7-9
    .replace('%FILES%', JSON.stringify(files.filter((f) => f[0].indexOf('game.legacy.') !== 0)));
  writeFileSync(`${outdir}/sw.js`, sw);

  const appcache = ['CACHE MANIFEST', `# wersja ${version}`, ...files.map((f) => f[0]), '', 'NETWORK:', '*', ''].join('\n');
  writeFileSync(`${outdir}/offline.appcache`, appcache);

  const indexPath = `${outdir}/index.html`;
  const html = readFileSync(indexPath, 'utf8').replace('<html lang="pl">', '<html lang="pl" manifest="offline.appcache">');
  writeFileSync(indexPath, html);
}

function serveStatic(port) {
  const root = resolve(outdir);
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.appcache': 'text/cache-manifest',
    '.png': 'image/png',
  };
  createServer((req, res) => {
    let path = decodeURIComponent(req.url.split('?')[0]);
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve(root, '.' + path);
    if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end('404');
      return;
    }
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(readFileSync(file));
  }).listen(port, '0.0.0.0', () => printUrls(port));
}

function printUrls(port) {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  iPad/iPhone: http://${a.address}:${port}/`);
    }
  }
  console.log(`  lokalnie:    http://localhost:${port}/`);
}
