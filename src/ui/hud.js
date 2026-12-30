import { el, formatNumber } from '../core/util.js';
import { icon } from './icons.js';
import { CATEGORIES, TOOLS, COSTS } from '../config/tools.js';
import { BUILDING_BY_KEY } from '../config/buildings.js';
import { TOOL_INFO } from '../config/help.js';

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
    game.events.on('toolChanged', (id) => {
      this.markTool(id);
      this.showToolCard(id);
    });
    game.events.on('pending', (p) => this.showPending(p));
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
    this.compass = el('div', 'round compass', side);
    this.compass.innerHTML =
      '<svg width="46" height="46" viewBox="-23 -23 46 46"><ellipse rx="20" ry="11" fill="#e8f5e9" stroke="#9ccc65" stroke-width="2"/>' +
      '<g class="needle"><path d="M0 -3 L18 0 L0 3 Z" fill="#e53935"/><path d="M0 -3 L-18 0 L0 3 Z" fill="#90a4ae"/></g>' +
      '<text class="nlabel" font-size="9" font-weight="900" fill="#c62828" text-anchor="middle" dy="3">N</text>' +
      '<text class="slabel" font-size="9" font-weight="900" fill="#455a64" text-anchor="middle" dy="3">S</text></svg>';
    this.needle = this.compass.querySelector('.needle');
    this.nLabel = this.compass.querySelector('.nlabel');
    this.sLabel = this.compass.querySelector('.slabel');
    button(side, 'round', 'rotL', () => this.actions.rotate(-1));
    button(side, 'round', 'rotR', () => this.actions.rotate(1));
    button(side, 'round small-hide', 'zoomIn', () => this.actions.zoom(1.25));
    button(side, 'round small-hide', 'zoomOut', () => this.actions.zoom(0.8));

    this.undoBtn = button(this.root, 'round undo', 'undo', () => this.actions.undo());

    this.taskBox = el('div', 'task hidden', this.root);

    const bottom = el('div', 'hud-bottom', this.root);
    this.card = el('div', 'tool-card hidden', bottom);
    this.subbar = el('div', 'toolbar sub hidden', bottom);
    this.toolbar = el('div', 'toolbar main', bottom);
    this.catButtons = {};
    for (const cat of CATEGORIES) {
      const b = button(this.toolbar, 'tool-btn', cat.icon, () => this.pickCategory(cat));
      this.catButtons[cat.id] = b;
    }

    this.costTag = el('div', 'cost-tag hidden', this.root);
    this.confirmBox = el('div', 'confirm hidden', this.root);
    this.confirmNo = el('button', 'confirm-btn no', this.confirmBox);
    this.confirmNo.innerHTML = icon('close', 52);
    this.confirmInfo = el('div', 'confirm-info', this.confirmBox);
    this.confirmYes = el('button', 'confirm-btn yes', this.confirmBox);
    this.confirmYes.innerHTML = icon('check', 52);
    this.confirmNo.addEventListener('click', () => this.actions.cancelBuild());
    this.confirmYes.addEventListener('click', () => {
      if (!this.confirmYes.classList.contains('disabled')) this.actions.confirmBuild();
    });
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

// ---------- karta narzędzia, potwierdzanie, zadania, kompas ----------

Hud.prototype.showToolCard = function (id) {
  const info = TOOL_INFO[id];
  const t = TOOLS[id];
  if (!info || id === 'pan') {
    this.card.className = 'tool-card hidden';
    return;
  }
  const pic = t.icon.indexOf('sprite:') === 0 ? '<img src="' + this.thumbs(t.icon.slice(7)) + '" alt="">' : icon(t.icon, 44);
  const chips = [];
  const def = t.building ? BUILDING_BY_KEY[t.building] : null;
  if (this.game.settings.budget) {
    const price = toolPrice(t);
    if (price) chips.push(icon('coin', 18) + formatNumber(price));
  }
  if (def && def.supply) chips.push(icon('power', 18) + '+' + def.supply);
  if (def && def.pollution > 0) chips.push('<span class="smog">☁</span>');
  if (t.id === 'zoneI') chips.push('<span class="smog">☁</span>');
  this.card.innerHTML =
    '<div class="card-pic">' + pic + '</div><div class="card-text"><b>' + info.name + '</b><span>' + info.desc + '</span>' +
    (chips.length ? '<div class="chips">' + chips.map((c) => '<i>' + c + '</i>').join('') + '</div>' : '') +
    '</div>';
  const help = el('button', 'card-help', this.card);
  help.textContent = '?';
  help.addEventListener('click', () => this.actions.openHelp(id));
  this.card.className = 'tool-card';
};

Hud.prototype.showPending = function (p) {
  this.pendingInfo = p;
  if (!p) {
    this.confirmBox.className = 'confirm hidden';
    return;
  }
  this.confirmBox.className = 'confirm';
  this.confirmYes.classList.toggle('disabled', !p.ok);
  let info = '';
  if (!p.ok && p.reason === 'water') info = icon('water', 26);
  else if (!p.ok && p.reason === 'bridge') info = icon('water', 26) + icon('road', 22);
  else if (!p.afford) info = icon('coin', 24);
  else if (this.game.settings.budget && p.cost) info = icon('coin', 20) + '<span>' + formatNumber(p.cost) + '</span>';
  this.confirmInfo.innerHTML = info;
  this.confirmInfo.style.display = info ? '' : 'none';
};

// wywoływane co klatkę: przyciski ✓/✗ podążają za podglądem przy przesuwaniu mapy
Hud.prototype.positionConfirm = function (x, y) {
  if (!this.pendingInfo) return;
  const w = this.root.clientWidth;
  const h = this.root.clientHeight;
  const bw = this.confirmBox.offsetWidth || 160;
  const left = Math.max(8, Math.min(w - bw - 8, x - bw / 2));
  const top = Math.max(70, Math.min(h - 200, y - 110));
  this.confirmBox.style.left = left + 'px';
  this.confirmBox.style.top = top + 'px';
};

Hud.prototype.showTask = function (task, index, total) {
  if (!task) {
    this.taskBox.className = 'task hidden';
    return;
  }
  this.taskBox.className = 'task';
  this.taskBox.innerHTML =
    '<div class="task-star">' + icon('star', 26) + '<small>' + index + '/' + total + '</small></div>' +
    '<div class="task-icon">' + icon(task.icon, 30) + '</div><div class="task-text">' + task.text + '</div>';
  if (task.hint) {
    const b = el('button', 'task-hint', this.taskBox);
    b.innerHTML = icon('eye', 26);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.pulseCategory(task.hint);
    });
  }
};

Hud.prototype.taskDone = function () {
  this.taskBox.classList.add('done');
};

Hud.prototype.pulseCategory = function (catId) {
  const b = this.catButtons[catId];
  if (!b) return;
  b.classList.remove('pulse');
  void b.offsetWidth;
  b.classList.add('pulse');
  setTimeout(() => b.classList.remove('pulse'), 3000);
  const cat = CATEGORIES.filter((c) => c.id === catId)[0];
  if (cat && cat.tools.length > 1 && this.category !== cat) this.pickCategory(cat);
};

// kierunek północy na ekranie (wektor) -> obrót igły kompasu
Hud.prototype.setCompass = function (dx, dy) {
  const ang = Math.atan2(dy, dx);
  const key = Math.round(ang * 100);
  if (key === this.compassKey) return;
  this.compassKey = key;
  const deg = (ang * 180) / Math.PI;
  this.needle.setAttribute('transform', 'rotate(' + deg + ')');
  this.nLabel.setAttribute('x', (Math.cos(ang) * 14).toFixed(1));
  this.nLabel.setAttribute('y', (Math.sin(ang) * 9).toFixed(1));
  this.sLabel.setAttribute('x', (-Math.cos(ang) * 14).toFixed(1));
  this.sLabel.setAttribute('y', (-Math.sin(ang) * 9).toFixed(1));
};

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
