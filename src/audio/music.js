import { audioContext, masterNode } from './audio.js';

// Pentatonika C-dur – każda kombinacja nut brzmi przyjemnie.
const SCALE = [0, 2, 4, 7, 9];
const CHORDS = [
  [0, 4, 7], // C
  [9, 12, 16], // Am
  [5, 9, 12], // F
  [7, 11, 14], // G
];
const BPM = 76;

/**
 * Generatywna muzyczka "pozytywka": spokojne, losowe frazy z pentatoniki na tle cichych akordów,
 * z dłuższymi przerwami ciszy, żeby nie męczyła. Jeśli kiedyś dojdzie plik z muzyką (np. z Suno),
 * można go podpiąć w miejsce tej klasy.
 */
export class Music {
  constructor() {
    this.enabled = false;
    this.timer = null;
    this.nextTime = 0;
    this.beat = 0;
    this.bar = 0;
    this.phraseBars = 8;
    this.restBars = 0;
    this.gain = null;
  }

  setEnabled(on) {
    this.enabled = on;
    if (on) this.start();
    else this.stop();
  }

  start() {
    const c = audioContext();
    if (!c || this.timer) return;
    this.gain = c.createGain();
    this.gain.gain.value = 0.22;
    this.gain.connect(masterNode());
    this.nextTime = c.currentTime + 0.3;
    this.timer = setInterval(() => this.schedule(), 200);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.gain) {
      const c = audioContext();
      this.gain.gain.setTargetAtTime(0, c.currentTime, 0.3);
      const g = this.gain;
      setTimeout(() => g.disconnect(), 1500);
      this.gain = null;
    }
  }

  schedule() {
    const c = audioContext();
    if (!c || c.state === 'suspended') return;
    const beatLen = 60 / BPM / 2; // ósemki
    while (this.nextTime < c.currentTime + 0.6) {
      this.playStep(this.nextTime, beatLen);
      this.nextTime += beatLen;
      this.beat++;
      if (this.beat % 8 === 0) this.nextBar();
    }
  }

  nextBar() {
    this.bar++;
    if (this.restBars > 0) {
      this.restBars--;
      if (this.restBars === 0) this.bar = 0;
      return;
    }
    if (this.bar >= this.phraseBars) {
      // przerwa 4–10 taktów ciszy po każdej frazie
      this.restBars = 4 + Math.floor(Math.random() * 7);
      this.phraseBars = 8 + Math.floor(Math.random() * 3) * 4;
    }
  }

  playStep(t, beatLen) {
    if (this.restBars > 0) return;
    const step = this.beat % 8;
    const chord = CHORDS[Math.floor(this.bar / 2) % CHORDS.length];
    if (step === 0) {
      for (const n of chord) this.note(48 + n, t, beatLen * 7, 'sine', 0.05, 0.4);
    }
    const play = step % 2 === 0 ? Math.random() < 0.7 : Math.random() < 0.18;
    if (play) {
      const deg = SCALE[Math.floor(Math.random() * SCALE.length)];
      const oct = Math.random() < 0.3 ? 84 : 72;
      this.note(oct + deg, t, beatLen * 3, 'triangle', 0.09, 0.005);
      this.note(oct + deg + 12, t, beatLen * 1.5, 'sine', 0.025, 0.005);
    }
  }

  note(midi, t, dur, type, vol, attack) {
    const c = audioContext();
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.gain);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}
