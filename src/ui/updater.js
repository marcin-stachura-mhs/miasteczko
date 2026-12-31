import { el } from '../core/util.js';
import { icon } from './icons.js';

const STEPS = [
  { id: 'download', icon: 'download', label: 'Pobieranie' },
  { id: 'install', icon: 'gear', label: 'Instalacja' },
  { id: 'restart', icon: 'rotR', label: 'Restart' },
];

/**
 * Panel postępu trybu offline:
 *  - 'install' – pierwsze zapisanie gry do pracy bez internetu (tylko pobieranie),
 *  - 'update'  – nowa wersja: pobieranie -> instalacja -> restart na nowym kodzie.
 */
export class UpdateOverlay {
  constructor(root) {
    this.root = root;
    this.box = el('div', 'panel updater', root);
    this.active = false;
  }

  open(kind, version) {
    if (this.active && this.kind === kind) return;
    this.active = true;
    this.kind = kind;
    const steps = kind === 'update' ? STEPS : STEPS.slice(0, 1);
    this.box.innerHTML =
      '<div class="upd-head">' + icon(kind === 'update' ? 'star' : 'download', 30) +
      '<div><b>' + (kind === 'update' ? 'Nowa wersja gry!' : 'Zapisuję grę na urządzeniu') + '</b>' +
      '<small>' + (kind === 'update' ? 'Twoje miasto zostanie zapisane' : 'Potem zagrasz bez internetu') +
      (version ? ' · wersja ' + version : '') + '</small></div></div>';
    this.rows = {};
    for (const s of steps) {
      const row = el('div', 'upd-row', this.box);
      row.innerHTML =
        icon(s.icon, 22) + '<span class="upd-label">' + s.label + '</span><div class="upd-track"><div class="upd-fill"></div></div><span class="upd-pct">0%</span>';
      this.rows[s.id] = { row, fill: row.querySelector('.upd-fill'), pct: row.querySelector('.upd-pct') };
    }
    this.box.classList.add('show');
  }

  step(id, fraction, detail) {
    const r = this.rows && this.rows[id];
    if (!r) return;
    const p = Math.max(0, Math.min(1, fraction));
    r.fill.style.width = Math.round(p * 100) + '%';
    r.pct.textContent = detail || Math.round(p * 100) + '%';
    r.row.classList.toggle('done', p >= 1);
  }

  // animowany pasek restartu, potem przeładowanie strony na nowym kodzie
  restart(reload) {
    let t = 0;
    const tick = () => {
      t += 0.08;
      this.step('restart', t);
      if (t >= 1) setTimeout(reload, 150);
      else setTimeout(tick, 60);
    };
    tick();
  }

  finish(html) {
    this.box.innerHTML = '<div class="upd-head">' + icon('check', 30) + '<div><b>' + html + '</b></div></div>';
    setTimeout(() => this.hide(), 3500);
  }

  hide() {
    this.active = false;
    this.box.classList.remove('show');
  }
}
