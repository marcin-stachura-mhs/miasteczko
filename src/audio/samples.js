import { audioContext, masterNode } from './audio.js';

// Krótkie nagrania z OpenSFX (CC BY-SA 3.0, autorzy: public/assets/sounds/CREDITS.txt).
// AAC w .m4a – odtwarza je też Safari 10 na iPadzie 4.
export const SAMPLE_NAMES = [
  'train',
  'ship',
  'plane_takeoff',
  'plane_land',
  'build',
  'build_rail',
  'water',
  'bridge',
  'bulldoze',
  'applause',
  'good_year',
  'crossing',
];

/** Wczytuje nagrania dopiero po pierwszym dotyku (iOS i tak nie pozwoli wcześniej grać). */
export class Samples {
  constructor() {
    this.buffers = {};
    this.started = false;
    this.lastPlay = {};
  }

  load() {
    if (this.started) return;
    const c = audioContext();
    if (!c) return;
    this.started = true;
    for (const name of SAMPLE_NAMES) this.fetch(c, name, false);
  }

  /**
   * iOS 7 potrafi oddać z pamięci offline pustą odpowiedź, a decodeAudioData(null) rzuca tam wyjątek
   * (DOM Exception 12). Pustą pobieramy raz jeszcze, z pominięciem pamięci; bez nagrania gra dźwięk syntezowany.
   */
  fetch(c, name, again) {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', 'assets/sounds/' + name + '.m4a' + (again ? '?again=1' : ''));
    xhr.responseType = 'arraybuffer';
    xhr.onload = () => {
      if (xhr.status && xhr.status !== 200) return;
      const data = xhr.response;
      if (!data || !data.byteLength) {
        if (!again) this.fetch(c, name, true);
        return;
      }
      try {
        // Safari 10 zna tylko wersję z wywołaniami zwrotnymi
        const p = c.decodeAudioData(
          data,
          (buf) => (this.buffers[name] = buf),
          () => {}
        );
        if (p && p.catch) p.catch(() => {});
      } catch (e) {
        // uszkodzone nagranie: zostaje dźwięk syntezowany
      }
    };
    xhr.send();
  }

  /** true, jeśli zagrało (false -> wołający może zagrać dźwięk syntezowany). */
  play(name, vol, minGap) {
    const c = audioContext();
    const buf = this.buffers[name];
    if (!c || !buf || c.state === 'suspended') return false;
    const now = c.currentTime;
    if (minGap && this.lastPlay[name] && now - this.lastPlay[name] < minGap) return true;
    this.lastPlay[name] = now;
    const s = c.createBufferSource();
    s.buffer = buf;
    const g = c.createGain();
    g.gain.value = vol === undefined ? 0.6 : vol;
    s.connect(g);
    g.connect(masterNode());
    s.start ? s.start(0) : s.noteOn(0);
    return true;
  }
}
