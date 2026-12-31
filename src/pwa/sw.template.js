/* Service Worker Miasteczka – generowany przez build.mjs (podmienia VERSION i FILES).
 * install:  pobiera wszystkie pliki gry do pamięci podręcznej i raportuje postęp (bajty) do kart z grą,
 * activate: usuwa stare wersje (postęp instalacji) i przejmuje kontrolę,
 * fetch:    najpierw pamięć podręczna, potem sieć – gra działa bez internetu.
 * Przy aktualizacji nowa wersja czeka na wiadomość 'skipWaiting' od gry (gra najpierw robi autozapis).
 */
const VERSION = '%VERSION%';
const FILES = %FILES%; // [[adres, rozmiar w bajtach], ...]
const PREFIX = 'miasteczko-';
const CACHE = PREFIX + VERSION;
const TOTAL = FILES.reduce((sum, f) => sum + f[1], 0);

function broadcast(msg) {
  msg.version = VERSION;
  return self.clients
    .matchAll({ includeUncontrolled: true, type: 'window' })
    .then((list) => list.forEach((client) => client.postMessage(msg)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const queue = FILES.slice();
      let loaded = 0;
      let done = 0;
      const worker = async () => {
        while (queue.length) {
          const [url, size] = queue.shift();
          const res = await fetch(url, { cache: 'reload' });
          if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
          await cache.put(url, res);
          loaded += size;
          done++;
          broadcast({ type: 'progress', phase: 'download', loaded, total: TOTAL, files: done, count: FILES.length });
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      await broadcast({ type: 'downloaded' });
      // pierwsza instalacja: nie ma czego podmieniać – od razu aktywuj
      const keys = await caches.keys();
      if (!keys.some((k) => k.indexOf(PREFIX) === 0 && k !== CACHE)) self.skipWaiting();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((k) => k.indexOf(PREFIX) === 0 && k !== CACHE);
      const steps = old.length + 1;
      for (let i = 0; i < old.length; i++) {
        await caches.delete(old[i]);
        await broadcast({ type: 'progress', phase: 'install', loaded: i + 1, total: steps });
      }
      await self.clients.claim();
      await broadcast({ type: 'progress', phase: 'install', loaded: steps, total: steps });
      await broadcast({ type: 'activated' });
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      let hit = await cache.match(req, { ignoreSearch: true });
      if (!hit && req.mode === 'navigate') hit = await cache.match('index.html');
      return hit || fetch(req);
    })()
  );
});
