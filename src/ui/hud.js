import { el, formatNumber } from '../core/util.js';
import { icon } from './icons.js';
import { CATEGORIES, TOOLS, COSTS } from '../config/tools.js';
import { BUILDING_BY_KEY } from '../config/buildings.js';

/**
 * Stały interfejs na ekranie: górny pasek (pieniądze, mieszkańcy, rok, popyt, prędkość, menu),
 * dolny pasek narzędzi z kategoriami, przyciski cofnij/obróć oraz "metka" z kosztem przy palcu.
 * actions – funkcje z main.js (setTool, undo, rotate, setSpeed, openMenu, zoom).
 */
export class Hud {
  constructor(root, game, actions, thumbs) {
    this.root = root;
    this.game = game;
    this.actions = actions;
    this.thumbs = thumbs;
    this.category = null;
    this.toolId = 'pan';
    this.build();
    game.events.on('month', () => this.refresh());
    game.events.on('settings', () => {
      this.refresh();
      this.renderSubbar();
    });
    game.events.on('toolPreview', (p) => this.showCost(p));
    game.events.on('toolChanged', (id) => this.markTool(id));
  }

  build() {
    const top = el('div', 'hud-top', this.root);

    this.moneyPill = el('div', 'pill money', top);
    this.moneyPill.innerHTML = icon('coin', 28) + '<span class="val"></span>';
    this.moneyVal = this.moneyPill.querySelector('.val');

    this.popPill = el('div', 'pill pop', top);
    this.popPill.innerHTML = icon('person', 28) + '<span class="val"></span>';
    this.popVal = this.popPill.querySelector('.val');

    const rci = el('div', 'pill rci', top);
    this.rciBars = ['zoneR', 'zoneC', 'zoneI'].map((name) => {
      const col = el('div', 'rci-col', rci);
      const track = el('div', 'rci-track', col);
      const bar = el('div', 'rci-bar ' + name, track);
      col.insertAdjacentHTML('beforeend', icon(name, 18));
      return bar;
    });

    this.datePill = el('div', 'pill date', top);

    const right = el('div', 'hud-right', this.root);
    this.speedBtn = button(right, 'round', 'play', () => {
      const next = (this.game.speed + 1) % 3;
      this.actions.setSpeed(next);
      this.refresh();
    });
    button(right, 'round', 'menu', () => this.actions.openMenu());

    const side = el('div', 'hud-side', this.root);
    button(side, 'round', 'rotL', () => this.actions.rotate(-1));
    button(side, 'round', 'rotR', () => this.actions.rotate(1));
    button(side, 'round small-hide', 'zoomIn', () => this.actions.zoom(1.25));
    button(side, 'round small-hide', 'zoomOut', () => this.actions.zoom(0.8));

    this.undoBtn = button(this.root, 'round undo', 'undo', () => this.actions.undo());

    const bottom = el('div', 'hud-bottom', this.root);
    this.subbar = el('div', 'toolbar sub hidden', bottom);
    this.toolbar = el('div', 'toolbar main', bottom);
    this.catButtons = {};
    for (const cat of CATEGORIES) {
      const b = button(this.toolbar, 'tool-btn', cat.icon, () => this.pickCategory(cat));
      this.catButtons[cat.id] = b;
    }

    this.costTag = el('div', 'cost-tag hidden', this.root);
    this.toast = el('div', 'toast hidden', this.root);
    this.markTool('pan');
    this.refresh();
  }

  pickCategory(cat) {
    this.actions.click();
    if (cat.tools.length === 1) {
      this.category = null;
      this.subbar.className = 'toolbar sub hidden';
      this.actions.setTool(cat.tools[0]);
      return;
    }
    if (this.category === cat) {
      this.category = null;
      this.subbar.className = 'toolbar sub hidden';
      return;
    }
    this.category = cat;
    this.renderSubbar();
    // od razu wybierz pierwsze narzędzie kategorii, jeśli aktywne narzędzie jest spoza niej
    if (cat.tools.indexOf(this.toolId) < 0) this.actions.setTool(cat.tools[0]);
  }

  renderSubbar() {
    const cat = this.category;
    if (!cat) return;
    this.subbar.innerHTML = '';
    this.subbar.className = 'toolbar sub';
    this.toolButtons = {};
    for (const id of cat.tools) {
      const t = TOOLS[id];
      const b = el('button', 'tool-btn sub-btn', this.subbar);
      if (t.icon.indexOf('sprite:') === 0) {
        b.innerHTML = '<img src="' + this.thumbs(t.icon.slice(7)) + '" alt="">';
      } else {
        b.innerHTML = icon(t.icon, 34);
      }
      const price = toolPrice(t);
      if (this.game.settings.budget && price) {
        const p = el('span', 'price', b);
        p.textContent = formatNumber(price);
      }
      b.addEventListener('click', () => {
        this.actions.click();
        this.actions.setTool(id);
      });
      this.toolButtons[id] = b;
    }
    this.markTool(this.toolId);
  }

  markTool(id) {
    this.toolId = id;
    for (const cat of CATEGORIES) {
      const active = cat.tools.indexOf(id) >= 0;
      this.catButtons[cat.id].classList.toggle('active', active);
    }
    if (this.toolButtons) {
      for (const k in this.toolButtons) this.toolButtons[k].classList.toggle('active', k === id);
    }
  }

  refresh() {
    const g = this.game;
    if (!g.city) return;
    if (g.settings.budget) {
      this.moneyPill.innerHTML = icon('coin', 28) + '<span class="val"></span>';
      this.moneyPill.querySelector('.val').textContent = formatNumber(g.money);
      this.moneyPill.classList.toggle('negative', g.money < 0);
    } else {
      this.moneyPill.innerHTML = icon('coin', 28) + icon('infinity', 30);
      this.moneyPill.classList.remove('negative');
    }
    this.popVal.textContent = formatNumber(g.population());
    this.datePill.innerHTML = '<span class="year">Rok ' + g.year + '</span><span class="months">' + monthDots(g.month) + '</span>';
    const d = g.demand || { R: 0, C: 0, I: 0 };
    [d.R, d.C, d.I].forEach((v, k) => {
      this.rciBars[k].style.height = Math.round(Math.max(0, v) * 100) + '%';
    });
    this.speedBtn.innerHTML = icon(['pause', 'play', 'fast'][g.speed], 34);
    this.undoBtn.classList.toggle('disabled', !g.editor.canUndo());
  }

  showCost(p) {
    const tag = this.costTag;
    if (!p || (!p.cost && p.ok)) {
      tag.className = 'cost-tag hidden';
      return;
    }
    tag.className = 'cost-tag' + (p.ok ? '' : ' bad');
    let html;
    if (!p.ok && p.reason === 'water') html = icon('water', 26) + icon('close', 22);
    else if (!p.ok && !p.afford) html = icon('coin', 24) + icon('close', 22);
    else if (!p.ok) html = icon('close', 26);
    else if (this.game.settings.budget) html = icon('coin', 22) + '<span>' + formatNumber(p.cost) + '</span>';
    else html = icon('check', 24);
    tag.innerHTML = html;
    // nad palcem, żeby go nie zasłaniał
    tag.style.left = p.px + 'px';
    tag.style.top = p.py - 70 + 'px';
  }

  showToast(html, onTap, ms) {
    const t = this.toast;
    t.innerHTML = html;
    t.className = 'toast';
    t.onclick = () => {
      t.className = 'toast hidden';
      if (onTap) onTap();
    };
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (t.className = 'toast hidden'), ms || 4000);
  }
}

function button(parent, cls, iconName, onClick) {
  const b = el('button', cls, parent);
  b.innerHTML = icon(iconName, 34);
  b.addEventListener('click', onClick);
  return b;
}

function toolPrice(t) {
  if (t.building) return BUILDING_BY_KEY[t.building].cost;
  if (t.net === 1) return COSTS.road;
  if (t.net === 2) return COSTS.rail;
  if (t.net === 4) return COSTS.wire;
  if (t.zone) return COSTS.zone;
  if (t.id === 'tree') return COSTS.tree;
  if (t.id === 'water') return COSTS.water;
  return 0;
}

function monthDots(m) {
  let s = '';
  for (let k = 0; k < 12; k++) s += '<i class="' + (k <= m ? 'on' : '') + '"></i>';
  return s;
}
