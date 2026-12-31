/**
 * Gra bez internetu i automatyczne aktualizacje.
 *  - Service Worker (iOS 11.3+, Android, komputery; wymaga https albo localhost),
 *  - AppCache – iPad 4 (iOS 10) nie ma Service Workera, ale ma AppCache (manifest w <html> dodaje build).
 * W obu przypadkach postęp trafia do UpdateOverlay, a przed restartem gra robi autozapis (beforeRestart).
 */
const CHECK_EVERY = 30 * 60 * 1000;

/** Stan trybu offline – pokazywany na dole menu (do sprawdzenia na urządzeniu). */
export const offlineState = { status: 'off', detail: '' };

function setState(status, detail) {
  offlineState.status = status;
  offlineState.detail = detail || '';
}
const APPCACHE_FLAG = 'miasteczko.offline';

export function setupOffline(overlay, beforeRestart) {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    // w trybie deweloperskim nic nie zapisujemy na stałe – i sprzątamy po ewentualnym buildzie produkcyjnym
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      navigator.serviceWorker.getRegistrations().then((list) => list.forEach((r) => r.unregister()));
    }
    return;
  }
  const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && secure) setupServiceWorker(overlay, beforeRestart);
  else if (window.applicationCache) setupAppCache(overlay, beforeRestart);
  else setState('unsupported', secure ? '' : 'wymaga https');
}

function setupServiceWorker(overlay, beforeRestart) {
  const sw = navigator.serviceWorker;
  const firstInstall = !sw.controller;
  let restarting = false;
  setState(sw.controller ? 'ready' : 'downloading');

  sw.addEventListener('message', (e) => {
    const m = e.data || {};
    if (m.type === 'progress' && m.phase === 'download') {
      overlay.open(firstInstall ? 'install' : 'update', m.version);
      overlay.step('download', m.loaded / m.total, megabytes(m.loaded) + ' / ' + megabytes(m.total));
    } else if (m.type === 'progress' && m.phase === 'install' && !firstInstall) {
      overlay.step('install', m.loaded / m.total);
    } else if (m.type === 'activated') {
      setState('ready');
      if (firstInstall) overlay.finish('Gotowe! Gra działa bez internetu');
    }
  });

  // nowa wersja pobrana -> autozapis -> aktywacja (instalacja) -> controllerchange -> restart
  const activate = (worker) => {
    overlay.open('update');
    overlay.step('download', 1);
    overlay.step('install', 0.15);
    beforeRestart();
    worker.postMessage('skipWaiting');
  };

  sw.addEventListener('controllerchange', () => {
    if (firstInstall || restarting) return;
    restarting = true;
    overlay.step('install', 1);
    overlay.restart(() => location.reload());
  });

  const onRegistered = (reg) => {
    if (reg.waiting && sw.controller) activate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && sw.controller) activate(worker);
      });
    });
    const check = () => reg.update().catch(() => {});
    setInterval(check, CHECK_EVERY);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) check();
    });
  };
  sw.register('sw.js').then(onRegistered, (err) => setState('error', String((err && err.message) || err).slice(0, 80)));
}

function setupAppCache(overlay, beforeRestart) {
  const ac = window.applicationCache;
  const hadOffline = safeGet(APPCACHE_FLAG);
  let downloading = false;

  ac.addEventListener('downloading', () => {
    downloading = true;
    overlay.open(hadOffline ? 'update' : 'install');
  });
  ac.addEventListener('progress', (e) => {
    if (!downloading) return;
    if (e.lengthComputable) overlay.step('download', e.loaded / e.total, e.loaded + ' / ' + e.total);
  });
  setState(hadOffline ? 'ready' : 'downloading');
  ac.addEventListener('cached', () => {
    setState('ready');
    safeSet(APPCACHE_FLAG, '1');
    overlay.finish('Gotowe! Gra działa bez internetu');
  });
  ac.addEventListener('noupdate', () => {
    setState('ready');
    safeSet(APPCACHE_FLAG, '1');
  });
  ac.addEventListener('updateready', () => {
    overlay.open('update');
    overlay.step('download', 1);
    overlay.step('install', 0.3);
    beforeRestart();
    try {
      ac.swapCache();
    } catch (err) {
      /* przeładowanie i tak wczyta nową wersję */
    }
    overlay.step('install', 1);
    safeSet(APPCACHE_FLAG, '1');
    overlay.restart(() => location.reload());
  });
  ac.addEventListener('error', () => {
    if (!hadOffline) setState('error', 'AppCache');
    if (downloading) overlay.hide(); // np. brak internetu w trakcie – spróbujemy przy następnym sprawdzeniu
    downloading = false;
  });
  setInterval(() => {
    try {
      ac.update();
    } catch (err) {
      /* brak pamięci podręcznej – nic do sprawdzenia */
    }
  }, CHECK_EVERY);
}

function megabytes(b) {
  return (b / 1048576).toFixed(1).replace('.', ',') + ' MB';
}

function safeGet(k) {
  try {
    return localStorage.getItem(k);
  } catch (e) {
    return null;
  }
}

function safeSet(k, v) {
  try {
    localStorage.setItem(k, v);
  } catch (e) {
    /* tryb prywatny */
  }
}
