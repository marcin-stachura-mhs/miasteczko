import './ui/ui.css';
import { Game } from './game.js';
import { Camera } from './render/camera.js';
import { Renderer } from './render/renderer.js';
import { buildAtlas, thumbnail } from './render/atlas.js';
import { ToolController } from './input/tools.js';
import { Gestures } from './input/gestures.js';
import { Hud } from './ui/hud.js';
import { Dialogs } from './ui/dialogs.js';
import { icon, preloadIcons } from './ui/icons.js';
import { minimapDataUrl } from './ui/minimap.js';
import { Storage, DEMO } from './save/storage.js';
import { Sfx } from './audio/sfx.js';
import { Music } from './audio/music.js';
import { unlockAudio } from './audio/audio.js';
import { now } from './core/util.js';
import { TASKS, taskStats } from './config/tasks.js';
import { UpdateOverlay } from './ui/updater.js';
import { setupOffline } from './pwa/offline.js';

// Punkt startowy: składa moduły w całość i uruchamia pętlę gry.
function boot() {
  const root = document.getElementById('app');
  const canvas = document.getElementById('gl');
  const game = new Game();
  const storage = new Storage(game);
  Object.assign(game.prefs, storage.prefs());

  preventPageScroll();

  const icons = preloadIcons();
  buildAtlas(game.prefs.classic ? 'classic' : null)
    .then((atlas) => icons.then(() => atlas))
    .then((atlas) => start(root, canvas, game, storage, atlas))
    .catch((e) => {
      // po starcie ekranu ładowania już nie ma – wtedy błąd pokazuje panel z index.html
      const loading = document.getElementById('loading');
      if (loading) loading.innerHTML = '<div style="color:#fff;font:bold 20px sans-serif;padding:20px;text-align:center">Ups! ' + (e && e.message) + '</div>';
      throw e;
    });
}

function start(root, canvas, game, storage, atlas) {
  const camera = new Camera();
  const renderer = new Renderer(canvas, game, camera, atlas);
  const tools = new ToolController(game, camera, renderer);
  const sfx = new Sfx();
  const music = new Music();
  sfx.enabled = game.prefs.sound;
  renderer.setVehicleSound((name) => sfx.vehicle(name));
  let paused = false;

  const thumbCache = {};
  const thumbs = (name) => thumbCache[name] || (thumbCache[name] = thumbnail(atlas, name, 112));

  const actions = {
    storage,
    click: () => sfx.click(),
    error: () => sfx.error(),
    setTool: (id) => tools.setTool(id),
    undo: () => {
      if (game.editor.undo(game)) {
        game.sim.refresh();
        sfx.undo();
        hud.refresh();
        renderer.updateWarnings();
      }
    },
    rotate: (dir) => {
      tools.cancel();
      if (renderer.startRotation(dir)) sfx.click();
    },
    confirmBuild: () => tools.confirm(),
    cancelBuild: () => {
      tools.cancel();
      sfx.click();
    },
    toggleFullscreen: () => {
      const d = document.documentElement;
      const req = d.requestFullscreen || d.webkitRequestFullscreen;
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (document.fullscreenElement || document.webkitFullscreenElement) exit.call(document);
      else if (req) {
        dialogs.close();
        req.call(d);
      } else dialogs.installHelp();
    },
    openInfo: (kind) => {
      sfx.click();
      dialogs.info(kind);
    },
    openHelp: (toolId) => {
      sfx.click();
      dialogs.help(toolId);
    },
    zoom: (f) => camera.zoomAt(f, camera.viewW / 2, camera.viewH / 2),
    setSpeed: (s) => {
      game.speed = s;
      sfx.click();
    },
    setPaused: (p) => {
      paused = p;
    },
    openMenu: () => {
      sfx.click();
      dialogs.menu();
    },
    newCity: (opts) => {
      game.newCity(opts);
      autosave();
    },
    save: (slot) => storage.save(slot, minimapDataUrl(game.city, 96)),
    load: (slot) => {
      try {
        const st = storage.load(slot);
        if (st) game.load(st);
      } catch (e) {
        sfx.error();
      }
    },
    loadState: (st) => game.load(st),
    setPref: (key, value) => {
      game.prefs[key] = value;
      storage.savePrefs(game.prefs);
      if (key === 'sound') sfx.enabled = value;
      // styl grafiki: zapis gry i ponowne uruchomienie z nowym atlasem
      if (key === 'classic') {
        autosave();
        setTimeout(() => location.reload(), 50);
      }
      if (key === 'music') music.setEnabled(value);
    },
    toast: (html) => hud.showToast(html),
  };

  const hud = new Hud(root, game, actions, thumbs);
  const dialogs = new Dialogs(root, game, actions, thumbs);

  new Gestures(canvas, {
    isPanTool: () => tools.isPanTool(),
    toolStart: (x, y) => {
      dialogs.hideBubble();
      tools.start(x, y);
    },
    toolMove: (x, y) => tools.move(x, y),
    toolEnd: (x, y) => tools.end(x, y),
    toolCancel: () => tools.cancel(),
    tap: (x, y) => {
      dialogs.hideBubble();
      tools.tap(x, y);
    },
    pan: (dx, dy) => {
      dialogs.hideBubble();
      camera.pan(dx, dy);
    },
    zoom: (f, x, y) => camera.zoomAt(f, x, y),
    hover: (x, y) => tools.hover(x, y),
  });

  // ---------- reakcje na zdarzenia gry ----------
  const ev = game.events;
  // ---------- zadania-samouczek ----------
  const checkTasks = () => {
    if (!game.city || game.taskIndex >= TASKS.length) return;
    const st = taskStats(game.city, game.population());
    let done = false;
    while (game.taskIndex < TASKS.length && TASKS[game.taskIndex].check(st)) {
      game.taskIndex++;
      done = true;
    }
    if (done) {
      sfx.fanfare();
      hud.taskDone();
      setTimeout(showTask, 1400);
    }
  };
  const showTask = () => {
    if (game.name === DEMO) hud.showInvite(() => dialogs.newCity());
    else hud.showTask(TASKS[game.taskIndex], game.taskIndex + 1, TASKS.length);
  };
  ev.on('cityChanged', showTask);
  ev.on('month', checkTasks);
  ev.on('built', () => {
    // pierwsza własna budowa w mieście pokazowym: odtąd to miasto gracza, zaproszenie znika
    if (game.name === DEMO) {
      game.name = '';
      showTask();
    }
    setTimeout(checkTasks, 50);
  });

  ev.on('cityChanged', () => {
    camera.setMap(game.city.w, game.city.h);
    const [w, h] = [window.innerWidth, window.innerHeight];
    // na ekranie iPhone'a 4s mniejsze pola, żeby było widać kawałek miasta
    camera.zoom = Math.max(w, h) <= 480 ? 0.65 : w < 600 ? 0.8 : 1;
    camera.centerOn(game.city.w / 2, game.city.h / 2);
    renderer.invalidate();
    renderer.updateWarnings();
    hud.refresh();
  });
  ev.on('month', () => {
    renderer.updateWarnings();
    hud.refresh();
  });
  ev.on('year', () => autosave());
  ev.on('built', (e) => {
    const overWater = e.cells.some((cell) => game.city.isWater(cell.i));
    if (e.kind === 'net' && overWater && e.tool !== 'wire') sfx.bridge();
    else if (e.kind === 'net') e.tool === 'rail' ? sfx.rail() : sfx.road();
    else if (e.kind === 'water') sfx.water();
    else if (e.kind === 'zone') sfx.zone();
    else if (e.kind === 'bulldoze') sfx.bulldoze();
    else sfx.build();
    renderer.updateWarnings();
    hud.refresh();
  });
  ev.on('buildFailed', (e) => {
    sfx.error();
    if (e.reason === 'money') hud.showToast(icon('coin', 32) + icon('close', 28), null, 1800);
    if (e.reason === 'water') hud.showToast(icon('water', 32) + icon('close', 28), null, 1800);
    if (e.reason === 'crossing') hud.showToast(icon('rail', 32) + icon('road', 32) + icon('close', 28), null, 1800);
  });
  ev.on('grow', (cells) => {
    renderer.addSparkles(cells);
    sfx.grow();
  });
  ev.on('milestone', (m) => {
    sfx.fanfare();
    dialogs.celebrate(m);
  });
  ev.on('disaster', (d) => {
    sfx.alarm();
    const x = d.i != null ? d.i % game.city.w : d.x;
    const y = d.i != null ? Math.floor(d.i / game.city.w) : d.y;
    hud.showToast(icon(d.type === 'fire' ? 'fireIcon' : 'tornado', 36) + icon('eye', 32), () => camera.centerOn(x + 0.5, y + 0.5), 6000);
  });
  ev.on('inspect', (e) => dialogs.inspect(e.x, e.y, e.px, e.py));

  function autosave() {
    if (game.city) storage.save('auto', minimapDataUrl(game.city, 96));
  }
  window.addEventListener('pagehide', autosave);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) autosave();
  });

  // ---------- dźwięk (iOS wymaga gestu) ----------
  const unlock = () => {
    unlockAudio();
    sfx.samples.load();
    if (game.prefs.music) music.setEnabled(true);
    window.removeEventListener('touchend', unlock);
    window.removeEventListener('mouseup', unlock);
  };
  window.addEventListener('touchend', unlock);
  window.addEventListener('mouseup', unlock);

  // ---------- rozmiar ekranu i jakość ----------
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const resize = () => {
    renderer.resize(window.innerWidth, window.innerHeight, pixelRatio);
    camera.clampPosition();
  };
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 300));
  resize();

  // ---------- start: autozapis albo miasto pokazowe ----------
  let loaded = false;
  try {
    const st = storage.load('auto');
    if (st) {
      game.load(st);
      loaded = true;
    }
  } catch (e) {
    loaded = false;
  }
  if (!loaded) game.load(storage.load(DEMO));
  // gra bez internetu + aktualizacje z paskami postępu (przed restartem autozapis)
  setupOffline(new UpdateOverlay(root), autosave);

  const loading = document.getElementById('loading');
  loading.parentNode.removeChild(loading);

  // ---------- pętla ----------
  let last = now();
  let perfFrames = 0;
  const slowPath = renderer.backend.isCanvas; // bez WebGL (iPhone 4s): decyzja o rozdzielczości szybciej
  const perfWindow = slowPath ? 90 : 240;
  let perfTime = 0;
  const loop = () => {
    const t = now();
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    if (!paused) game.sim.update(dt);
    renderer.frame(paused ? 0 : dt);
    const nv = renderer.northVector();
    hud.setCompass(nv[0], nv[1]);
    if (tools.pending) {
      const a = tools.pending.anchor;
      const sp = camera.worldToScreen(a[0], a[1]);
      const vp = camera.screenToView(sp[0], sp[1]);
      hud.positionConfirm(vp[0], vp[1]);
    }
    // automatyczne obniżenie rozdzielczości na wolnych urządzeniach (np. iPad 4)
    if (pixelRatio > 1 && perfFrames < perfWindow) {
      perfFrames++;
      perfTime += dt;
      if (perfFrames === perfWindow && perfTime / perfWindow > (slowPath ? 0.045 : 0.03)) {
        pixelRatio = 1;
        resize();
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  if (typeof __DEV__ !== 'undefined' && __DEV__) window.__game = { game, camera, renderer, tools };
}

// Blokuje przewijanie/odbijanie strony na iOS poza przewijanymi panelami.
function preventPageScroll() {
  document.addEventListener(
    'touchmove',
    (e) => {
      let n = e.target;
      while (n && n !== document.body) {
        if (n.classList && (n.classList.contains('toolbar') || n.classList.contains('modal') || n.tagName === 'TEXTAREA')) return;
        n = n.parentNode;
      }
      e.preventDefault();
    },
    { passive: false }
  );
}

boot();
