// Build gry: jeden plik game.js (IIFE) zgodny z Safari 10 (iPad 4 / iOS 10.3).
//   node build.mjs build  -> dist/ (zminifikowane)
//   node build.mjs dev    -> serwer na http://0.0.0.0:5173 z przebudową przy zmianach
//                            (otwórz adres komputera w sieci lokalnej na iPadzie)
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

const mode = process.argv[2] || 'build';
const outdir = 'dist';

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
  minify: mode === 'build',
  sourcemap: mode === 'dev',
  define: { __DEV__: String(mode === 'dev') },
  logLevel: 'info',
};

if (mode === 'dev') {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: outdir, port: 5173, host: '0.0.0.0' });
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  iPad/iPhone: http://${a.address}:${port}/`);
    }
  }
  console.log(`  lokalnie:    http://localhost:${port}/`);
} else {
  await esbuild.build(options);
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
