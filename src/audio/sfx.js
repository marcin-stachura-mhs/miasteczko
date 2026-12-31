import { audioContext, masterNode } from './audio.js';
import { Samples } from './samples.js';

/**
 * Efekty dźwiękowe: nagrania z OpenSFX (samples.js), a gdy ich brak – miękkie dźwięki syntezowane w locie.
 */
export class Sfx {
  constructor() {
    this.enabled = true;
    this.noise = null;
    this.samples = new Samples();
  }

  /** Nagranie `name`; jeśli nie jest wczytane – fallback (dźwięk syntezowany). */
  sample(name, vol, fallback, minGap) {
    if (!this.out()) return;
    if (!this.samples.play(name, vol, minGap) && fallback) fallback.call(this);
  }

  /** Pojazdy na ekranie: pociąg, przejazd, statek, samolot. */
  vehicle(name) {
    const vol = { train: 0.45, crossing: 0.25, ship: 0.4, plane_takeoff: 0.35, plane_land: 0.5 }[name];
    this.sample(name, vol, null, name === 'crossing' ? 3 : 1.5);
  }

  out() {
    if (!this.enabled) return null;
    const c = audioContext();
    if (!c || c.state === 'suspended') return null;
    return c;
  }

  tone(freq, dur, type, vol, when, slideTo) {
    const c = this.out();
    if (!c) return;
    const t = c.currentTime + (when || 0);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(masterNode());
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noiseBurst(dur, vol, freq) {
    const c = this.out();
    if (!c) return;
    if (!this.noise) {
      const len = c.sampleRate * 0.5;
      this.noise = c.createBuffer(1, len, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq || 900;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(masterNode());
    s.start(t);
    s.stop(t + dur + 0.05);
  }

  click() {
    this.tone(880, 0.06, 'sine', 0.12);
  }
  build() {
    this.sample('build', 0.7, function () {
      this.tone(523, 0.12, 'triangle', 0.2);
      this.tone(784, 0.16, 'triangle', 0.16, 0.06);
    });
  }
  road() {
    this.sample('build', 0.6, function () {
      this.noiseBurst(0.12, 0.18, 1400);
      this.tone(330, 0.08, 'triangle', 0.1);
    });
  }
  rail() {
    this.sample('build_rail', 0.7, this.road);
  }
  bridge() {
    this.sample('bridge', 0.45, this.road);
  }
  water() {
    this.sample('water', 0.6, this.zone);
  }
  zone() {
    this.tone(660, 0.1, 'sine', 0.15);
    this.tone(990, 0.12, 'sine', 0.1, 0.05);
  }
  bulldoze() {
    this.sample('bulldoze', 0.45, function () {
      this.noiseBurst(0.35, 0.3, 500);
      this.tone(120, 0.25, 'square', 0.06, 0, 60);
    });
  }
  error() {
    this.tone(220, 0.15, 'square', 0.08);
    this.tone(165, 0.22, 'square', 0.08, 0.12);
  }
  undo() {
    this.tone(700, 0.1, 'sine', 0.12, 0, 400);
  }
  grow() {
    this.tone(1318, 0.15, 'sine', 0.05);
  }
  alarm() {
    for (let k = 0; k < 3; k++) {
      this.tone(880, 0.18, 'triangle', 0.12, k * 0.4);
      this.tone(660, 0.18, 'triangle', 0.12, k * 0.4 + 0.2);
    }
  }
  fanfare() {
    const notes = [523, 659, 784, 1046, 784, 1046];
    notes.forEach((f, k) => this.tone(f, 0.25, 'triangle', 0.18, k * 0.12));
    this.sample('applause', 0.35);
  }
  goodNews() {
    this.sample('good_year', 0.6, this.fanfare);
  }
}
