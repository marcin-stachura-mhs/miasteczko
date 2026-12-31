import { TRAFFIC_JAM_POP } from '../sim/zones.js';
import { el, formatNumber } from '../core/util.js';
import { icon } from './icons.js';
import { MAP_SIZES, ZONE } from '../config/constants.js';
import { BUILDINGS } from '../config/buildings.js';
import { ZONE_CAPACITY, LEVEL_LAND_VALUE, zoneSprite } from '../config/zones.js';
import { SLOTS, DEMO } from '../save/storage.js';
import { minimapDataUrl } from './minimap.js';
import demoCity from '../config/demoCity.js';
import { TOOL_INFO, GUIDE } from '../config/help.js';
import { TOOLS } from '../config/tools.js';
import { offlineState } from '../pwa/offline.js';

const MILESTONE_NAMES = {
  osada: 'Osada',
  wioska: 'Wioska',
  miasteczko: 'Miasteczko',
  miasto: 'Miasto',
  duze_miasto: 'Duże miasto',
  metropolia: 'Metropolia',
};

/**
 * Okna: menu, nowe miasto, zapisy, eksport/import, dymek informacji o polu, świętowanie kamieni milowych.
 * Wszystko oparte na ikonach + jednym krótkim słowie (dziecko dopiero uczy się czytać).
 */
export class Dialogs {
  constructor(root, game, actions, thumbs) {
    this.root = root;
    this.game = game;
    this.actions = actions;
    this.thumbs = thumbs;
    this.layer = el('div', 'modal-layer hidden', root);
    this.bubble = el('div', 'panel bubble', root);
  }

  open(build, opts) {
    this.layer.innerHTML = '';
    this.layer.className = 'modal-layer';
    const box = el('div', 'modal' + (opts && opts.wide ? ' wide' : ''), this.layer);
    const close = el('button', 'modal-close', box);
    close.innerHTML = icon('close', 40);
    close.addEventListener('click', () => this.close());
    build(box);
    this.actions.setPaused(true);
  }

  close() {
    this.layer.className = 'modal-layer hidden';
    this.layer.innerHTML = '';
    this.actions.setPaused(false);
  }

  isOpen() {
    return this.layer.className.indexOf('hidden') < 0;
  }

  // ---------- menu ----------

  menu() {
    const g = this.game;
    this.open((box) => {
      title(box, 'Menu');
      const grid = el('div', 'grid', box);
      bigButton(grid, 'play', 'Graj', () => this.close());
      bigButton(grid, 'newCity', 'Nowe', () => this.newCity());
      bigButton(grid, 'save', 'Zapisz', () => this.slots('save'));
      bigButton(grid, 'load', 'Wczytaj', () => this.slots('load'));
      bigButton(grid, 'exportFile', 'Eksport', () => this.exportDialog());
      bigButton(grid, 'importFile', 'Import', () => this.importDialog());
      if (!isStandalone()) bigButton(grid, 'fullscreen', 'Pełny ekran', () => this.actions.toggleFullscreen());
      bigButton(grid, 'star', 'O grze', () => this.about());

      // styl grafiki: bajkowy (domyślny) albo klasyczny (OpenGFX); zmiana = zapis i ponowne uruchomienie
      title(box, 'Styl grafiki', true);
      const styles = el('div', 'style-row', box);
      styleButton(styles, 'Bajkowy', 'assets/sprites/', !g.prefs.classic, () => this.actions.setPref('classic', false));
      styleButton(styles, 'Klasyczny', 'assets/classic/', !!g.prefs.classic, () => this.actions.setPref('classic', true));

      title(box, 'Ustawienia', true);
      const toggles = el('div', 'grid', box);
      toggle(toggles, 'sound', 'Dźwięk', g.prefs.sound, (v) => this.actions.setPref('sound', v));
      toggle(toggles, 'music', 'Muzyka', g.prefs.music, (v) => this.actions.setPref('music', v));
      toggle(toggles, 'coin', 'Pieniądze', g.settings.budget, (v) => {
        g.setSetting('budget', v);
        this.menu();
      });
      toggle(toggles, 'tornado', 'Katastrofy', g.settings.disasters, (v) => g.setSetting('disasters', v));
      toggle(toggles, 'problems', 'Kłopoty', g.settings.problems, (v) => g.setSetting('problems', v));

      if (g.settings.budget) {
        const row = el('div', 'tax-row', box);
        row.innerHTML = icon('tax', 40);
        const minus = el('button', 'round', row);
        minus.innerHTML = icon('minus', 34);
        const val = el('span', 'tax-val', row);
        const plus = el('button', 'round', row);
        plus.innerHTML = icon('plus', 34);
        const upd = () => (val.textContent = g.taxRate + '%');
        upd();
        minus.addEventListener('click', () => {
          g.taxRate = Math.max(0, g.taxRate - 1);
          upd();
        });
        plus.addEventListener('click', () => {
          g.taxRate = Math.min(20, g.taxRate + 1);
          upd();
        });
        const b = g.lastBudget;
        if (b && (b.income || b.expense)) {
          const info = el('div', 'budget-info', box);
          info.innerHTML =
            '<span class="plus">+' + formatNumber(b.income) + '</span> <span class="minus">−' + formatNumber(b.expense) + '</span> / mies.';
        }
      }
      const off = { ready: 'offline ✓', downloading: 'pobieram do offline…', error: 'offline: błąd', unsupported: 'offline niedostępny', off: 'offline wyłączony (dev)' };
      el('div', 'version', box).textContent =
        'Simple City Simulator · wersja ' + (typeof __VERSION__ !== 'undefined' ? __VERSION__ : 'dev') + ' · ' +
        (off[offlineState.status] || '') + (offlineState.detail ? ' (' + offlineState.detail + ')' : '');
      el('div', 'version', box).textContent =
        'Dźwięki: OpenSFX (OpenTTD), CC BY-SA 3.0' + (g.prefs.classic ? ' · Grafiki klasyczne: OpenGFX (OpenTTD), GPL v2' : '');
    });
  }

  // O grze: skąd pomysł, czyje grafiki i dźwięki (dla dorosłych – dziecko i tak klika ikonki)
  about() {
    this.open((box) => {
      title(box, 'Simple City Simulator');
      [
        'Darmowa, prosta gra w budowanie miasta na tablety i telefony. Ma być przyjazna dla dzieci: zamiast tekstu są ikony, a pieniądze, katastrofy i kłopoty można wyłączyć.',
        'Gra jest inspirowana klasycznym SimCity z 1989 roku. Nie jest związana z Electronic Arts ani Maxis. SimCity jest znakiem towarowym Electronic Arts.',
        'Styl „Bajkowy” ma własne grafiki. Styl „Klasyczny” używa grafik OpenGFX (GPL v2), a dźwięki pochodzą z OpenSFX (CC BY-SA 3.0). Oba zestawy są z projektu OpenTTD.',
      ].forEach((text) => (el('p', 'info-lead', box).textContent = text));
      const grid = el('div', 'grid', box);
      bigButton(grid, 'menu', 'Menu', () => this.menu());
      bigButton(grid, 'play', 'Graj', () => this.close());
    });
  }

  // iPhone/iPad bez Fullscreen API: pełny ekran i gra offline przez "Do ekranu początkowego"
  installHelp() {
    this.open((box) => {
      title(box, 'Pełny ekran');
      el('p', 'info-lead', box).textContent = 'Dodaj grę do ekranu początkowego – uruchomi się na pełnym ekranie i zadziała bez internetu.';
      const steps = el('div', 'guide', box);
      [
        ['share', 'Stuknij przycisk Udostępnij w Safari.'],
        ['addHome', 'Wybierz „Do ekranu początkowego” i stuknij „Dodaj”.'],
        ['star', 'Uruchamiaj grę z nowej ikonki „Simple City”.'],
      ].forEach(([ic, text], k) => {
        el('div', 'guide-step', steps).innerHTML = '<span class="num">' + (k + 1) + '</span>' + icon(ic, 36) + '<span>' + text + '</span>';
      });
    });
  }

  newCity() {
    const choice = { size: 'M', budget: false, disasters: false, problems: false };
    this.open((box) => {
      title(box, 'Nowe miasto');
      const sizes = el('div', 'grid', box);
      const sizeBtns = {};
      ['S', 'M', 'L'].forEach((k) => {
        sizeBtns[k] = bigButton(sizes, 'size' + k, { S: 'Małe', M: 'Średnie', L: 'Duże' }[k], () => {
          choice.size = k;
          for (const s in sizeBtns) sizeBtns[s].classList.toggle('active', s === k);
        });
      });
      sizeBtns.M.classList.add('active');
      const opts = el('div', 'grid', box);
      toggle(opts, 'coin', 'Pieniądze', choice.budget, (v) => (choice.budget = v));
      toggle(opts, 'tornado', 'Katastrofy', choice.disasters, (v) => (choice.disasters = v));
      toggle(opts, 'problems', 'Kłopoty', choice.problems, (v) => (choice.problems = v));
      const go = el('button', 'go-btn', box);
      go.innerHTML = icon('play', 44) + '<span>Start</span>';
      go.addEventListener('click', () => {
        this.close();
        this.actions.newCity({
          size: MAP_SIZES[choice.size],
          settings: { budget: choice.budget, disasters: choice.disasters, problems: choice.problems },
        });
      });
    });
  }

  slots(mode) {
    const storage = this.actions.storage;
    this.open(
      (box) => {
        title(box, mode === 'save' ? 'Zapisz' : 'Wczytaj');
        const grid = el('div', 'slots', box);
        for (const slot of mode === 'load' ? SLOTS.concat(DEMO) : SLOTS) {
          if (mode === 'save' && slot === 'auto') continue;
          const demo = slot === DEMO;
          const info = demo ? { population: demoCity.population, year: demoCity.year, thumbnail: minimapDataUrl(storage.load(DEMO).city, 96) } : storage.info(slot);
          const card = el('button', 'slot' + (info ? '' : ' empty'), grid);
          if (slot === 'auto') card.classList.add('auto');
          if (info) {
            card.innerHTML =
              '<img src="' + (info.thumbnail || '') + '" alt="">' +
              '<div class="slot-info">' + icon('person', 20) + formatNumber(info.population || 0) +
              '<br><small>Rok ' + info.year + '</small></div>';
          } else {
            card.innerHTML = icon(mode === 'save' ? 'save' : 'load', 40);
          }
          if (demo || slot === 'auto') card.insertAdjacentHTML('beforeend', '<span class="badge">' + slot + '</span>');
          card.addEventListener('click', () => {
            // nadpisanie zapisu i wczytanie demo (zastępuje obecne miasto) wymagają drugiego stuknięcia
            if (info && (mode === 'save' || demo) && !card.classList.contains('ask')) {
              card.classList.add('ask');
              card.insertAdjacentHTML('beforeend', '<span class="confirm-icon">' + icon('check', 44) + '</span>');
              return;
            }
            if (mode === 'save') {
              const ok = this.actions.save(slot);
              this.close();
              this.actions.toast(icon(ok ? 'check' : 'close', 36));
            } else if (info) {
              this.close();
              this.actions.load(slot);
            }
          });
        }
      },
      { wide: true }
    );
  }

  exportDialog() {
    const json = this.actions.storage.exportJson();
    const fileName = 'miasteczko-' + new Date().toISOString().slice(0, 10) + '.json';
    const canDownload = 'download' in document.createElement('a') && window.Blob && window.URL && URL.createObjectURL;
    this.open((box) => {
      title(box, 'Eksport');
      if (canDownload) {
        const b = el('button', 'go-btn', box);
        b.innerHTML = icon('exportFile', 40) + '<span>Pobierz plik</span>';
        b.addEventListener('click', () => {
          const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
          }, 1000);
        });
      }
      // starsze iOS nie pobierają plików – zostaje skopiowanie tekstu
      const ta = el('textarea', 'json-box', box);
      ta.value = json;
      ta.readOnly = true;
      const copy = el('button', 'go-btn secondary', box);
      copy.innerHTML = icon('check', 32) + '<span>Kopiuj</span>';
      copy.addEventListener('click', () => {
        ta.focus();
        ta.setSelectionRange(0, ta.value.length);
        try {
          document.execCommand('copy');
        } catch (e) {
          /* użytkownik skopiuje ręcznie */
        }
      });
    });
  }

  importDialog() {
    this.open((box) => {
      title(box, 'Import');
      const input = el('input', 'file-input', box);
      input.type = 'file';
      input.accept = '.json,application/json,text/plain';
      const pick = el('button', 'go-btn', box);
      pick.innerHTML = icon('importFile', 40) + '<span>Wybierz plik</span>';
      pick.addEventListener('click', () => input.click());
      input.addEventListener('change', () => {
        const f = input.files && input.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => this.tryImport(r.result);
        r.readAsText(f);
      });
      const ta = el('textarea', 'json-box', box);
      ta.placeholder = '{ ... }';
      const go = el('button', 'go-btn secondary', box);
      go.innerHTML = icon('check', 32) + '<span>Wczytaj tekst</span>';
      go.addEventListener('click', () => this.tryImport(ta.value));
    });
  }

  tryImport(text) {
    try {
      const state = this.actions.storage.importJson(text);
      this.close();
      this.actions.loadState(state);
    } catch (e) {
      this.actions.error();
      this.actions.toast(icon('close', 36) + '<span>' + (e.message || 'Błąd') + '</span>');
    }
  }

  // ---------- wyjaśnienie wskaźników górnego paska ----------

  info(kind) {
    const g = this.game;
    const st = g.stats || { residents: 0, cJobs: 0, iJobs: 0, boosts: {} };
    this.open((box) => {
      if (kind === 'rci') {
        title(box, 'Kto chce przyjechać?');
        const p = el('p', 'info-lead', box);
        p.textContent = 'Słupki pokazują, czego miasto teraz potrzebuje. Im wyższy słupek, tym więcej chętnych.';
        const d = g.demand || { R: 0, C: 0, I: 0 };
        const rows = [
          ['zoneR', 'Domy', d.R, 'Ludzie chcą się wprowadzić – zaznacz więcej domów.', 'Brakuje pracy – dodaj sklepy albo fabryki.', '#36b24a'],
          ['zoneC', 'Sklepy', d.C, 'Sklepy chcą się otworzyć – zaznacz miejsce na sklepy.', 'Za mało mieszkańców dla sklepów – dodaj domy.', '#2f8ff0'],
          ['zoneI', 'Fabryki', d.I, 'Fabryki chcą się otworzyć – zaznacz fabryki.', 'Za mało ludzi do pracy – dodaj domy.', '#f2a516'],
        ];
        for (const [ic, name, v, up, down, color] of rows) {
          const r = el('div', 'demand-row', box);
          const pct = Math.round(Math.max(0, v) * 100);
          r.innerHTML =
            '<div class="demand-icon">' + icon(ic, 40) + '</div><div class="demand-body"><b>' + name + ' – ' + demandWord(v) + '</b>' +
            '<div class="demand-track"><div style="width:' + pct + '%;background:' + color + '"></div></div>' +
            '<span>' + (v > 0.05 ? up : v < -0.05 ? down : 'Jest w sam raz.') + '</span></div>';
        }
        const needs = [];
        if (st.residents > 2500 && !st.boosts.R) needs.push('stadionu (więcej domów)');
        if (st.cJobs > 900 && !st.boosts.C) needs.push('lotniska (więcej sklepów)');
        if (st.iJobs > 900 && !st.boosts.I) needs.push('portu (więcej fabryk)');
        if (st.residents > TRAFFIC_JAM_POP && !st.railStations) needs.push('kolei – są korki (połącz torami dwa dworce)');
        if (needs.length) el('p', 'info-note', box).textContent = 'Miasto potrzebuje ' + needs.join(', ') + '!';
        if (st.railStations) {
          el('p', 'info-lead', box).textContent =
            'Pociąg jeździ! Przy dworcach domy, sklepy i fabryki rosną szybciej i łatwiej o bloki, a na drogach jest mniej aut.';
        }
      } else if (kind === 'money') {
        title(box, 'Pieniądze');
        if (!g.settings.budget) {
          el('p', 'info-lead', box).textContent =
            'Tryb zabawy: pieniądze się nie kończą, możesz budować do woli. Prawdziwe pieniądze włączysz w menu (Pieniądze).';
        } else {
          const b = g.lastBudget || { income: 0, expense: 0 };
          infoRows(box, [
            ['coin', 'W kasie', formatNumber(g.money)],
            ['plus', 'Podatki co miesiąc', '+' + formatNumber(b.income)],
            ['minus', 'Utrzymanie co miesiąc', '−' + formatNumber(b.expense)],
            ['tax', 'Podatek', g.taxRate + '%'],
          ]);
          el('p', 'info-note', box).textContent = 'Wyższy podatek daje więcej pieniędzy, ale mniej ludzi chce się wprowadzić.';
        }
      } else if (kind === 'pop') {
        title(box, 'Mieszkańcy');
        const pw = g.power || { supply: 0, used: 0 };
        infoRows(box, [
          ['person', 'Mieszkańcy', formatNumber(st.residents)],
          ['zoneC', 'Praca w sklepach', formatNumber(st.cJobs)],
          ['zoneI', 'Praca w fabrykach', formatNumber(st.iJobs)],
          ['power', 'Prąd: zużyty / dostępny', formatNumber(pw.used) + ' / ' + formatNumber(pw.supply)],
        ]);
        if (st.unpowered) el('p', 'info-note', box).textContent = 'Bez prądu: ' + st.unpowered + ' działek. Postaw elektrownię albo połącz je drogą.';
      } else {
        title(box, 'Czas');
        el('p', 'info-lead', box).textContent =
          'Rok ' + g.year + ', miesiąc ' + (g.month + 1) + '. Kółko pokazuje, ile minęło z bieżącego roku. ' +
          'Przyciski w prawym górnym rogu: pauza, zwykła prędkość i szybko.';
      }
    });
  }

  // ---------- pomoc ----------

  help(toolId) {
    const info = TOOL_INFO[toolId];
    const t = TOOLS[toolId];
    this.open((box) => {
      if (info) {
        const head = el('div', 'help-head', box);
        const pic = t.icon.indexOf('sprite:') === 0 ? '<img src="' + this.thumbs(t.icon.slice(7)) + '" alt="">' : icon(t.icon, 64);
        head.innerHTML = '<div class="help-pic">' + pic + '</div><div><div class="modal-title">' + info.name + '</div><p>' + info.desc + '</p></div>';
        if (info.help && info.help.length) {
          const ul = el('ul', 'help-list', box);
          ul.innerHTML = info.help.map((h) => '<li>' + h + '</li>').join('');
        }
      }
      title(box, 'Jak grać', true);
      const steps = el('div', 'guide', box);
      GUIDE.forEach((g, k) => {
        const row = el('div', 'guide-step', steps);
        row.innerHTML = '<span class="num">' + (k + 1) + '</span>' + icon(g.icon, 36) + '<span>' + g.text + '</span>';
      });
    });
  }

  // ---------- dymek z informacją o polu ----------

  inspect(x, y, px, py) {
    const c = this.game.city;
    const i = c.idx(x, y);
    const parts = [];
    let thumb = null;
    const a = c.anchor[i];
    if (a >= 0) {
      const def = BUILDINGS[c.bld[a]];
      thumb = def.key;
      if (def.supply) parts.push(icon('power', 22) + '<b>' + def.supply + '</b>');
      if (def.use) parts.push(status('power', c.powered[a]));
      // dworzec: czy jeździ do niego pociąg
      if (def.station) parts.push(status('rail', c.railCov[a]));
    } else if (c.zone[i]) {
      const z = c.zone[i];
      if (c.level[i]) thumb = zoneSprite(z, c.level[i], c.variant[i]);
      parts.push(icon(['', 'zoneR', 'zoneC', 'zoneI'][z], 24));
      const cap = ZONE_CAPACITY[z][c.level[i]];
      if (cap) parts.push(icon(z === ZONE.R ? 'person' : 'coin', 22) + '<b>' + cap + '</b>');
      parts.push(status('power', c.powered[i]));
      parts.push(status('road', c.access[i]));
      if (c.railCov[i]) parts.push(icon('rail', 22)); // dworzec w pobliżu – szybszy rozwój
      parts.push(stars(c.landValue[i]));
    } else if (c.tree[i]) {
      thumb = 'tree_a';
    } else if (c.isWater(i)) {
      parts.push(icon('water', 28));
    } else if (c.net[i]) {
      parts.push(icon(c.net[i] & 1 ? 'road' : c.net[i] & 2 ? 'rail' : 'wire', 28));
    } else {
      parts.push(stars(c.landValue[i]));
    }
    if (this.game.settings.problems && (c.pollution[i] > 60 || c.crime[i] > 60)) {
      if (c.pollution[i] > 60) parts.push(icon('smoke', 22));
      if (c.crime[i] > 60) parts.push(icon('problems', 22));
    }
    const b = this.bubble;
    b.innerHTML = (thumb ? '<img src="' + this.thumbs(thumb) + '" alt="">' : '') + '<div class="row">' + parts.join('') + '</div>';
    b.classList.add('show');
    const w = this.root.clientWidth;
    b.style.left = Math.max(90, Math.min(w - 90, px)) + 'px';
    b.style.top = Math.max(80, py - 20) + 'px';
    clearTimeout(this.bubbleTimer);
    this.bubbleTimer = setTimeout(() => this.hideBubble(), 3500);
  }

  hideBubble() {
    this.bubble.classList.remove('show');
  }

  // ---------- kamienie milowe ----------

  celebrate(milestone) {
    const layer = el('div', 'celebrate', this.root);
    layer.innerHTML = '<div class="celebrate-box">' + icon('star', 90) + '<div class="celebrate-title">' + MILESTONE_NAMES[milestone.key] + '!</div></div>';
    const colors = ['#ff5252', '#ffd740', '#69f0ae', '#40c4ff', '#e040fb', '#ff6e40'];
    for (let k = 0; k < 40; k++) {
      const p = el('i', 'confetti', layer);
      p.style.left = Math.random() * 100 + '%';
      p.style.background = colors[k % colors.length];
      p.style.animationDelay = Math.random() * 0.8 + 's';
      p.style.animationDuration = 1.8 + Math.random() * 1.5 + 's';
    }
    layer.addEventListener('click', () => layer.parentNode && layer.parentNode.removeChild(layer));
    setTimeout(() => layer.parentNode && layer.parentNode.removeChild(layer), 4200);
  }
}

export function isStandalone() {
  return !!(navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches));
}

function demandWord(v) {
  if (v > 0.6) return 'bardzo dużo chętnych';
  if (v > 0.25) return 'dużo chętnych';
  if (v > 0.05) return 'trochę chętnych';
  if (v < -0.05) return 'nikt nie chce';
  return 'w sam raz';
}

function infoRows(box, rows) {
  const list = el('div', 'info-rows', box);
  for (const [ic, label, value] of rows) {
    el('div', 'info-row', list).innerHTML = icon(ic, 30) + '<span>' + label + '</span><b>' + value + '</b>';
  }
}

function title(box, text, small) {
  const h = el('div', small ? 'modal-title small' : 'modal-title', box);
  h.textContent = text;
}

function bigButton(parent, iconName, label, onClick) {
  const b = el('button', 'big-btn', parent);
  b.innerHTML = icon(iconName, 48) + '<span>' + label + '</span>';
  b.addEventListener('click', onClick);
  return b;
}

function styleButton(parent, label, dir, active, onPick) {
  const b = el('button', 'style-btn' + (active ? ' on' : ''), parent);
  b.innerHTML =
    '<span class="style-pics"><img src="' + dir + 'res1_a.png" alt=""><img src="' + dir + 'com3_c.png" alt=""></span>' +
    '<span class="style-label">' + label + '</span>';
  b.addEventListener('click', () => {
    if (!active) onPick();
  });
  return b;
}

function toggle(parent, iconName, label, value, onChange) {
  const b = el('button', 'big-btn toggle' + (value ? ' on' : ''), parent);
  b.innerHTML = icon(iconName, 44) + '<span>' + label + '</span><i class="switch"></i>';
  b.addEventListener('click', () => {
    value = !value;
    b.classList.toggle('on', value);
    onChange(value);
  });
  return b;
}

function status(kind, ok) {
  return '<span class="status ' + (ok ? 'ok' : 'bad') + '">' + icon(kind, 22) + '</span>';
}

function stars(v) {
  const n = v >= LEVEL_LAND_VALUE[3] ? 3 : v >= LEVEL_LAND_VALUE[2] ? 2 : 1;
  let s = '<span class="stars">';
  for (let k = 0; k < 3; k++) s += '<span class="' + (k < n ? 'on' : '') + '">' + icon('star', 18) + '</span>';
  return s + '</span>';
}
