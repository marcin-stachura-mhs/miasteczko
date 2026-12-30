import { el, formatNumber } from '../core/util.js';
import { icon } from './icons.js';
import { MAP_SIZES, ZONE } from '../config/constants.js';
import { BUILDINGS } from '../config/buildings.js';
import { ZONE_CAPACITY, LEVEL_LAND_VALUE, zoneSprite } from '../config/zones.js';
import { SLOTS } from '../save/storage.js';
import { TOOL_INFO, GUIDE } from '../config/help.js';
import { TOOLS } from '../config/tools.js';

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
    this.bubble = el('div', 'bubble hidden', root);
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
    });
  }

  newCity(firstRun) {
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
    if (firstRun) this.layer.querySelector('.modal-close').style.display = 'none';
  }

  slots(mode) {
    const storage = this.actions.storage;
    this.open(
      (box) => {
        title(box, mode === 'save' ? 'Zapisz' : 'Wczytaj');
        const grid = el('div', 'slots', box);
        for (const slot of SLOTS) {
          if (mode === 'save' && slot === 'auto') continue;
          const info = storage.info(slot);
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
          if (slot === 'auto') card.insertAdjacentHTML('beforeend', '<span class="badge">auto</span>');
          card.addEventListener('click', () => {
            if (mode === 'save') {
              if (info && !card.classList.contains('confirm')) {
                card.classList.add('confirm');
                card.insertAdjacentHTML('beforeend', '<span class="confirm-icon">' + icon('check', 44) + '</span>');
                return;
              }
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
    } else if (c.zone[i]) {
      const z = c.zone[i];
      if (c.level[i]) thumb = zoneSprite(z, c.level[i], c.variant[i]);
      parts.push(icon(['', 'zoneR', 'zoneC', 'zoneI'][z], 24));
      const cap = ZONE_CAPACITY[z][c.level[i]];
      if (cap) parts.push(icon(z === ZONE.R ? 'person' : 'coin', 22) + '<b>' + cap + '</b>');
      parts.push(status('power', c.powered[i]));
      parts.push(status('road', c.access[i]));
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
      if (c.pollution[i] > 60) parts.push('<span class="smog">☁</span>');
      if (c.crime[i] > 60) parts.push(icon('problems', 22));
    }
    const b = this.bubble;
    b.innerHTML = (thumb ? '<img src="' + this.thumbs(thumb) + '" alt="">' : '') + '<div class="row">' + parts.join('') + '</div>';
    b.className = 'bubble';
    const w = this.root.clientWidth;
    b.style.left = Math.max(90, Math.min(w - 90, px)) + 'px';
    b.style.top = Math.max(80, py - 20) + 'px';
    clearTimeout(this.bubbleTimer);
    this.bubbleTimer = setTimeout(() => this.hideBubble(), 3500);
  }

  hideBubble() {
    this.bubble.className = 'bubble hidden';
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
  return '<span class="status ' + (ok ? 'ok' : 'bad') + '">' + icon(kind === 'power' ? 'power' : 'road', 22) + '</span>';
}

function stars(v) {
  const n = v >= LEVEL_LAND_VALUE[3] ? 3 : v >= LEVEL_LAND_VALUE[2] ? 2 : 1;
  let s = '<span class="stars">';
  for (let k = 0; k < 3; k++) s += '<span class="' + (k < n ? 'on' : '') + '">' + icon('star', 18) + '</span>';
  return s + '</span>';
}
