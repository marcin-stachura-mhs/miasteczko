import test from 'node:test';
import assert from 'node:assert/strict';
import { Samples, SAMPLE_NAMES } from '../src/audio/samples.js';

// gra tworzy AudioContext raz, więc atrapa jest wspólna, a testy podmieniają samo dekodowanie
let decode;
globalThis.window = {
  AudioContext: class {
    createGain() {
      return { gain: {}, connect() {} };
    }
    decodeAudioData(data, ok) {
      if (!data) throw new Error('SyntaxError: DOM Exception 12');
      decode(data, ok);
    }
  },
};

/** Udaje XHR starego Safari; `reply(url)` zwraca treść odpowiedzi (null = pusta). */
function load(reply, decoder) {
  const urls = [];
  decode = decoder || ((data, ok) => ok({ size: data.byteLength }));
  globalThis.XMLHttpRequest = class {
    open(method, url) {
      this.url = url;
    }
    send() {
      urls.push(this.url);
      this.status = 0;
      this.response = reply(this.url);
      this.onload();
    }
  };
  const samples = new Samples();
  samples.load();
  return { samples, urls };
}

test('pusta odpowiedź z pamięci offline: nagranie pobierane drugi raz, bez wyjątku', () => {
  const { samples, urls } = load((url) => (url.includes('?') ? new ArrayBuffer(8) : null));
  assert.equal(urls.length, SAMPLE_NAMES.length * 2);
  assert.deepEqual(Object.keys(samples.buffers).sort(), [...SAMPLE_NAMES].sort());
});

test('nagrania stale puste albo uszkodzone nie psują gry i nie zapętlają pobierania', () => {
  const empty = load(() => null);
  assert.equal(empty.urls.length, SAMPLE_NAMES.length * 2);
  assert.deepEqual(empty.samples.buffers, {});

  const broken = load(
    () => new ArrayBuffer(8),
    () => {
      throw new Error('uszkodzone');
    }
  );
  assert.equal(broken.urls.length, SAMPLE_NAMES.length);
  assert.deepEqual(broken.samples.buffers, {});
});
