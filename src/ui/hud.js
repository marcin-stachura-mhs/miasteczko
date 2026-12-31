import { el, formatNumber } from '../core/util.js';
import { icon } from './icons.js';
import { CATEGORIES, TOOLS, COSTS } from '../config/tools.js';
import { BUILDING_BY_KEY } from '../config/buildings.js';
import { TOOL_INFO } from '../config/help.js';

/**
 * Stały interfejs. Wszystkie elementy to "panele" w jednym stylu (ui.css):
 *  - górny pasek: pieniądze | mieszkańcy | popyt R/C/I | rok,  po prawej: prędkość + menu
 *  - karta zadania pod górnym paskiem
 *  - boczna grupa: kompas, obrót, zoom
 *  - dolny dok: cofnij | kategorie;  nad nim wysuwana szuflada z narzędziami i opisem
 *  - ✓/✗ przy podglądzie budowy, metka kosztu przy palcu, komunikaty (toast)
 * actions – funkcje z main.js.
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
      this.renderDrawer();
    });
    game.events.on('toolPreview', (p) => this.showCost(p));
    game.events.on('toolChanged', (id) => this.onToolChanged(id));
    game.events.on('pending', (p) => this.showPending(p));
  }

  // ---------- budowa ----------

  build() {
    this.buildTopBar();
    this.buildSide();
    this.buildDock();
    this.taskBox = el('div', 'panel task', this.root);
    this.taskBox.addEventListener('click', () => (this.inviteTap ? this.inviteTap() : this.taskBox.classList.toggle('collapsed')));

    this.costTag = el('div', 'panel cost-tag', this.root);
    this.buildConfirm();
    this.toast = el('div', 'panel toast', this.root);
    this.markTool('pan');
    this.refresh();
  }

  buildTopBar() {
    const bar = el('div', 'panel topbar', this.root);
    this.money = el('div', 'seg money', bar);
    this.pop = el('div', 'seg pop', bar);
    this.pop.innerHTML = icon('person', 26) + '<b></b>';
    const rci = el('div', 'seg rci', bar);
    this.rciBars = ['zoneR', 'zoneC', 'zoneI'].map((name) => {
      const col = el('div', 'rci-col', rci);
      const track = el('div', 'rci-track', col);
      const fill = el('div', 'rci-bar ' + name, track);
      col.insertAdjacentHTML('beforeend', icon(name, 16));
      return fill;
    });
    this.date = el('div', 'seg date', bar);
    // każdy segment po stuknięciu wyjaśnia, co pokazuje
    [
      [this.money, 'money'],
      [this.pop, 'pop'],
      [rci, 'rci'],
      [this.date, 'date'],
    ].forEach(([seg, kind]) => {
      seg.classList.add('tappable');
      seg.addEventListener('click', () => this.actions.openInfo(kind));
    });

    const right = el('div', 'panel topbar-right', this.root);
    this.speedBtns = ['pause', 'play', 'fast'].map((name, s) => {
      const b = el('button', 'btn speed-btn', right);
      b.innerHTML = icon(name, 28);
      b.addEventListener('click', () => {
        // na telefonie widać tylko aktywny przycisk – stuknięcie przełącza dalej
        const next = s === this.game.speed ? (s + 1) % 3 : s;
        this.actions.setSpeed(next);
        this.refresh();
      });
      return b;
    });
    el('i', 'divider', right);
    btn(right, 'btn', 'menu', () => this.actions.openMenu());
  }

  buildSide() {
    const side = el('div', 'panel side', this.root);
    this.compass = el('div', 'btn compass', side);
    this.compass.innerHTML =
      '<svg width="40" height="40" viewBox="-20 -20 40 40"><ellipse cy="3" rx="18.5" ry="12" fill="#8a4f2a" stroke="#2a2745" stroke-width="1.5"/>' +
      '<ellipse rx="18.5" ry="12" fill="#f7b52c" stroke="#2a2745" stroke-width="1.5"/><ellipse rx="15" ry="9" fill="#fff"/>' +
      '<g class="needle" stroke="#2a2745" stroke-width="0.8" stroke-linejoin="round"><path d="M0 -3 L14 0 L0 3 Z" fill="#ea3b33"/><path d="M0 -3 L-14 0 L0 3 Z" fill="#a9b3c4"/><circle r="2" fill="#f7b52c"/></g>' +
      '<text class="nlabel" font-size="11" font-weight="900" fill="#c62828" stroke="#fff" stroke-width="2.5" paint-order="stroke" text-anchor="middle" dy="4">N</text></svg>';
    this.needle = this.compass.querySelector('.needle');
    this.nLabel = this.compass.querySelector('.nlabel');
    btn(side, 'btn', 'rotL', () => this.actions.rotate(-1));
    btn(side, 'btn', 'rotR', () => this.actions.rotate(1));
    el('i', 'divider h zoom-only', side);
    btn(side, 'btn zoom-only', 'zoomIn', () => this.actions.zoom(1.25));
    btn(side, 'btn zoom-only', 'zoomOut', () => this.actions.zoom(0.8));
  }

  buildDock() {
    const bottom = (this.bottom = el('div', 'bottom', this.root));
    this.drawer = el('div', 'panel drawer', bottom);
    const dock = el('div', 'panel dock', bottom);
    dock.style.setProperty('--dock-n', String(CATEGORIES.length + 1));
    this.undoBtn = btn(dock, 'btn dock-btn undo', 'undo', () => this.actions.undo());
    el('i', 'divider', dock);
    const cats = el('div', 'dock-cats', dock);
    this.catButtons = {};
    for (const cat of CATEGORIES) {
      this.catButtons[cat.id] = btn(cats, 'btn dock-btn', cat.icon, () => this.pickCategory(cat));
    }
  }

  buildConfirm() {
    this.confirmBox = el('div', 'panel confirm', this.root);
    this.confirmNo = el('button', 'confirm-btn no', this.confirmBox);
    this.confirmNo.innerHTML = icon('close', 48);
    this.confirmInfo = el('div', 'confirm-info', this.confirmBox);
    this.confirmYes = el('button', 'confirm-btn yes', this.confirmBox);
    this.confirmYes.innerHTML = icon('check', 48);
    this.confirmNo.addEventListener('click', () => this.actions.cancelBuild());
    this.confirmYes.addEventListener('click', () => {
      if (!this.confirmYes.classList.contains('disabled')) this.actions.confirmBuild();
    });
  }

  // ---------- kategorie i szuflada narzędzi ----------

  pickCategory(cat) {
    this.actions.click();
    if (cat.id === 'pan' || (this.category === cat && cat.tools.length > 1)) {
      // rączka albo drugie stuknięcie w tę samą kategorię: chowamy szufladę
      this.category = null;
      this.actions.setTool('pan');
      return;
    }
    this.category = cat;
    if (cat.tools.indexOf(this.toolId) < 0) this.actions.setTool(cat.tools[0]);
    else this.renderDrawer();
  }

  onToolChanged(id) {
    if (id === 'pan') this.category = null;
    else if (!this.category || this.category.tools.indexOf(id) < 0) {
      this.category = CATEGORIES.filter((c) => c.tools.indexOf(id) >= 0)[0] || null;
    }
    this.markTool(id);
    this.renderDrawer();
  }

  renderDrawer() {
    const cat = this.category;
    const d = this.drawer;
    if (!!cat !== d.classList.contains('open')) this.foldTask(!!cat);
    if (!cat) {
      d.classList.remove('open');
      this.toolButtons = null;
      return;
    }
    d.innerHTML = '';
    this.toolButtons = null;
    if (cat.tools.length > 1) {
      const row = el('div', 'drawer-tools', d);
      this.toolButtons = {};
      for (const id of cat.tools) {
        const t = TOOLS[id];
        const info = TOOL_INFO[id] || {};
        const b = el('button', 'tool', row);
        el('div', 'tool-pic', b).innerHTML = picture(t, this.thumbs, 36);
        el('span', 'tool-label', b).textContent = info.short || info.name || '';
        const price = toolPrice(t);
        if (this.game.settings.budget && price) el('i', 'price', b).textContent = formatNumber(price);
        b.addEventListener('click', () => {
          this.actions.click();
          this.actions.setTool(id);
        });
        this.toolButtons[id] = b;
      }
    }
    const info = TOOL_INFO[this.toolId];
    if (info) {
      const line = el('div', 'drawer-info', d);
      line.innerHTML =
        '<div class="info-text"><b>' + info.name + '</b><span>' + info.desc + '</span>' +
        chips(TOOLS[this.toolId], this.game.settings.budget) + '</div>';
      const help = el('button', 'btn help-btn', line);
      help.innerHTML = '<span>?</span>';
      help.addEventListener('click', () => this.actions.openHelp(this.toolId));
    }
    this.markTool(this.toolId);
    d.classList.add('open');
  }

  // na malutkim ekranie (iPhone 4s) karta zadania zwija się do gwiazdki na czas budowania; stuknięcie ją rozwija
  foldTask(on) {
    if (this.root.clientWidth <= 500 && this.root.clientHeight <= 500) this.taskBox.classList.toggle('collapsed', on);
  }

  markTool(id) {
    this.toolId = id;
    for (const cat of CATEGORIES) this.catButtons[cat.id].classList.toggle('active', cat.tools.indexOf(id) >= 0);
    if (this.toolButtons) {
      for (const k in this.toolButtons) this.toolButtons[k].classList.toggle('active', k === id);
    }
  }

  // ---------- górny pasek ----------

  refresh() {
    const g = this.game;
    if (!g.city) return;
    if (g.settings.budget) {
      setHtml(this.money, icon('coin', 26) + '<b>' + formatNumber(g.money) + '</b>');
      this.money.classList.toggle('negative', g.money < 0);
    } else {
      setHtml(this.money, icon('coin', 26) + icon('infinity', 28));
      this.money.classList.remove('negative');
    }
    this.pop.querySelector('b').textContent = formatNumber(g.population());
    this.date.innerHTML = monthRing(g.month) + '<b>' + g.year + '</b>';
    const d = g.demand || { R: 0, C: 0, I: 0 };
    [d.R, d.C, d.I].forEach((v, k) => {
      this.rciBars[k].style.height = Math.round(Math.max(0.06, v) * 100) + '%';
    });
    this.speedBtns.forEach((b, s) => b.classList.toggle('active', s === g.speed));
    this.undoBtn.classList.toggle('disabled', !g.editor.canUndo());
  }

  // ---------- koszt, potwierdzenie, komunikaty ----------

  showCost(p) {
    const tag = this.costTag;
    if (!p || (!p.cost && p.ok)) {
      tag.classList.remove('show');
      return;
    }
    let html;
    if (!p.ok && p.reason === 'water') html = icon('water', 24) + icon('close', 22);
    else if (!p.ok && p.reason === 'bridge') html = icon('road', 22) + icon('close', 22);
    else if (!p.ok && !p.afford) html = icon('coin', 22) + icon('close', 22);
    else if (!p.ok) html = icon('close', 24);
    else if (this.game.settings.budget) html = icon('coin', 22) + '<b>' + formatNumber(p.cost) + '</b>';
    else html = icon('check', 24);
    setHtml(tag, html);
    tag.classList.toggle('bad', !p.ok);
    tag.classList.add('show');
    tag.style.left = p.px + 'px';
    tag.style.top = p.py - 74 + 'px';
  }

  showPending(p) {
    this.pendingInfo = p;
    this.root.classList.toggle('pending', !!p);
    if (!p) {
      this.confirmBox.classList.remove('show');
      return;
    }
    this.confirmYes.classList.toggle('disabled', !p.ok);
    let info = '';
    if (!p.ok && p.reason === 'water') info = icon('water', 26);
    else if (!p.ok && p.reason === 'bridge') info = icon('water', 24) + icon('road', 22);
    else if (!p.afford) info = icon('coin', 24);
    else if (this.game.settings.budget && p.cost) info = icon('coin', 20) + '<b>' + formatNumber(p.cost) + '</b>';
    this.confirmInfo.innerHTML = info;
    this.confirmInfo.style.display = info ? '' : 'none';
    this.confirmBox.classList.add('show');
  }

  // co klatkę: przyciski ✓/✗ podążają za podglądem przy przesuwaniu mapy
  positionConfirm(x, y) {
    if (!this.pendingInfo) return;
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    const bw = this.confirmBox.offsetWidth || 150;
    const left = Math.max(8, Math.min(w - bw - 8, x - bw / 2));
    // nad szufladą narzędzi (na małym ekranie jest niższa)
    const low = Math.max(h - 230, this.bottom.offsetTop - this.confirmBox.offsetHeight - 8);
    const top = Math.max(70, Math.min(low, y - 120));
    this.confirmBox.style.left = left + 'px';
    this.confirmBox.style.top = top + 'px';
  }

  showToast(html, onTap, ms) {
    const t = this.toast;
    t.innerHTML = html;
    t.classList.add('show');
    t.onclick = () => {
      t.classList.remove('show');
      if (onTap) onTap();
    };
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), ms || 4000);
  }

  // ---------- zadania ----------

  showTask(task, index, total) {
    const box = this.taskBox;
    this.inviteTap = null;
    box.classList.remove('done');
    if (!task) {
      box.classList.remove('show');
      return;
    }
    box.innerHTML =
      '<div class="task-star">' + icon('star', 24) + '<small>' + index + '/' + total + '</small></div>' +
      '<div class="task-body">' + icon(task.icon, 26) + '<span>' + task.text + '</span></div>';
    if (task.hint) {
      const b = el('button', 'btn task-hint', box);
      b.innerHTML = icon('eye', 24);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.pulseCategory(task.hint);
      });
    }
    box.classList.add('show');
    this.foldTask(false); // nowe zadanie zawsze widać w całości
  }

  // miasto pokazowe: zamiast zadania zaproszenie do budowania własnego
  showInvite(onTap) {
    const box = this.taskBox;
    box.innerHTML =
      '<div class="task-star">' + icon('newCity', 30) + '</div><div class="task-body"><span>Zbuduj własne miasto</span></div>' +
      '<button class="btn task-hint">' + icon('play', 24) + '</button>';
    box.classList.remove('done');
    box.classList.add('show');
    this.inviteTap = onTap;
    this.foldTask(false);
  }

  taskDone() {
    this.taskBox.classList.add('done');
  }

  pulseCategory(catId) {
    const b = this.catButtons[catId];
    if (!b) return;
    b.classList.remove('pulse');
    void b.offsetWidth; // restart animacji
    b.classList.add('pulse');
    setTimeout(() => b.classList.remove('pulse'), 3000);
    const cat = CATEGORIES.filter((c) => c.id === catId)[0];
    if (cat && this.category !== cat) this.pickCategory(cat);
  }

  // ---------- kompas ----------

  // kierunek północy na ekranie (wektor) -> obrót igły
  setCompass(dx, dy) {
    const ang = Math.atan2(dy, dx);
    const key = Math.round(ang * 100);
    if (key === this.compassKey) return;
    this.compassKey = key;
    this.needle.setAttribute('transform', 'rotate(' + (ang * 180) / Math.PI + ')');
    this.nLabel.setAttribute('x', (Math.cos(ang) * 12).toFixed(1));
    this.nLabel.setAttribute('y', (Math.sin(ang) * 8).toFixed(1));
  }
}

// ---------- pomocnicze ----------

// podmienia zawartość tylko wtedy, gdy się zmieniła (inaczej obrazki ikon wczytywałyby się od nowa)
function setHtml(node, html) {
  if (node.lastHtml === html) return;
  node.lastHtml = html;
  node.innerHTML = html;
}

function btn(parent, cls, iconName, onClick) {
  const b = el('button', cls, parent);
  b.innerHTML = icon(iconName, 30);
  b.addEventListener('click', onClick);
  return b;
}

function picture(t, thumbs, size) {
  return t.icon.indexOf('sprite:') === 0 ? '<img src="' + thumbs(t.icon.slice(7)) + '" alt="">' : icon(t.icon, size);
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

function chips(t, budget) {
  const list = [];
  const def = t.building ? BUILDING_BY_KEY[t.building] : null;
  if (budget) {
    const price = toolPrice(t);
    if (price) list.push(icon('coin', 16) + formatNumber(price));
  }
  if (def && def.supply) list.push(icon('power', 16) + '+' + def.supply);
  if ((def && def.pollution > 0) || t.id === 'zoneI') list.push(icon('smoke', 18));
  return list.length ? '<div class="chips">' + list.map((c) => '<i>' + c + '</i>').join('') + '</div>' : '';
}

// pierścień postępu roku (12 miesięcy)
function monthRing(m) {
  const r = 10;
  const len = 2 * Math.PI * r;
  const done = ((m + 1) / 12) * len;
  return (
    '<svg width="26" height="26" viewBox="0 0 26 26" class="ring"><circle cx="13" cy="13" r="' + r +
    '" fill="none" stroke="#e3e8ec" stroke-width="4"/><circle cx="13" cy="13" r="' + r +
    '" fill="none" stroke="#66bb6a" stroke-width="4" stroke-linecap="round" stroke-dasharray="' + done.toFixed(1) + ' ' + len.toFixed(1) +
    '" transform="rotate(-90 13 13)"/></svg>'
  );
}
