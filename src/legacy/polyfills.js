// Funkcje, których nie ma Safari z iOS 7–9. Każda jest dokładana tylko wtedy, gdy brakuje jej w przeglądarce.

/** Minimalny Promise: then, catch, all, resolve, reject – tyle, ile używa gra. */
export class SmallPromise {
  constructor(run) {
    this.state = 0; // 0 = czeka, 1 = spełniony, 2 = odrzucony
    this.value = undefined;
    this.waiting = [];
    let done = false;
    const once = (fn) => (v) => {
      if (done) return;
      done = true;
      fn(v);
    };
    const reject = (e) => this.settle(2, e);
    const resolve = (v) => {
      if (v === this) return reject(new TypeError('Promise czeka na siebie'));
      let then;
      try {
        then = v && (typeof v === 'object' || typeof v === 'function') && v.then;
      } catch (e) {
        return reject(e);
      }
      if (typeof then !== 'function') return this.settle(1, v);
      let used = false;
      try {
        then.call(
          v,
          (x) => !used && ((used = true), resolve(x)),
          (e) => !used && ((used = true), reject(e))
        );
      } catch (e) {
        if (!used) reject(e);
      }
    };
    try {
      run(once(resolve), once(reject));
    } catch (e) {
      once(reject)(e);
    }
  }

  settle(state, value) {
    if (this.state) return;
    this.state = state;
    this.value = value;
    const list = this.waiting;
    this.waiting = [];
    for (let k = 0; k < list.length; k++) this.later(list[k]);
    if (state === 2 && !list.length) this.reportUnhandled();
  }

  // błąd, którego nikt nie obsłużył, ma trafić do window.onerror (panel błędów w index.html)
  reportUnhandled() {
    setTimeout(() => {
      if (!this.handled) throw this.value;
    }, 0);
  }

  later(job) {
    setTimeout(() => {
      const fn = this.state === 1 ? job.ok : job.bad;
      if (typeof fn !== 'function') return this.state === 1 ? job.resolve(this.value) : job.reject(this.value);
      let r;
      try {
        r = fn(this.value);
      } catch (e) {
        return job.reject(e);
      }
      job.resolve(r);
    }, 0);
  }

  then(ok, bad) {
    this.handled = true;
    return new SmallPromise((resolve, reject) => {
      const job = { ok, bad, resolve, reject };
      if (this.state) this.later(job);
      else this.waiting.push(job);
    });
  }

  catch(bad) {
    return this.then(undefined, bad);
  }

  static resolve(v) {
    return new SmallPromise((resolve) => resolve(v));
  }

  static reject(e) {
    return new SmallPromise((_, reject) => reject(e));
  }

  static all(list) {
    return new SmallPromise((resolve, reject) => {
      const out = new Array(list.length);
      let left = list.length;
      if (!left) resolve(out);
      for (let k = 0; k < list.length; k++) {
        SmallPromise.resolve(list[k]).then((v) => {
          out[k] = v;
          if (--left === 0) resolve(out);
        }, reject);
      }
    });
  }
}

/** Minimalna Map: get, set, has z kluczem liczbowym lub tekstowym (gra nie używa innych). */
export class SmallMap {
  constructor() {
    this.data = {};
  }

  get(key) {
    return this.data[typeof key + key];
  }

  set(key, value) {
    this.data[typeof key + key] = value;
    return this;
  }

  has(key) {
    return typeof key + key in this.data;
  }
}

export function assign(target) {
  for (let k = 1; k < arguments.length; k++) {
    const src = arguments[k];
    for (const key in src) if (Object.prototype.hasOwnProperty.call(src, key)) target[key] = src[key];
  }
  return target;
}

export function hypot() {
  let sum = 0;
  for (let k = 0; k < arguments.length; k++) sum += arguments[k] * arguments[k];
  return Math.sqrt(sum);
}

export function sign(x) {
  x = +x;
  return x > 0 ? 1 : x < 0 ? -1 : x;
}

export function imul(a, b) {
  const ah = (a >>> 16) & 0xffff;
  const al = a & 0xffff;
  const bh = (b >>> 16) & 0xffff;
  const bl = b & 0xffff;
  return (al * bl + (((ah * bl + al * bh) << 16) >>> 0)) | 0;
}

export function fill(v) {
  for (let k = 0; k < this.length; k++) this[k] = v;
  return this;
}

// ctx.ellipse(x, y, rx, ry, obrót, od, do) przez skalowane koło
export function ellipse(x, y, rx, ry, rot, a0, a1, ccw) {
  this.save();
  this.translate(x, y);
  this.rotate(rot);
  this.scale(rx, ry);
  this.arc(0, 0, 1, a0, a1, !!ccw);
  this.restore();
}

export function installPolyfills(w) {
  if (!w.Promise) w.Promise = SmallPromise;
  if (!w.Map) w.Map = SmallMap;
  if (!Object.assign) Object.assign = assign;
  if (!Math.hypot) Math.hypot = hypot;
  if (!Math.sign) Math.sign = sign;
  if (!Math.imul) Math.imul = imul;
  const arrays = ['Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array'];
  for (let k = 0; k < arrays.length; k++) {
    const T = w[arrays[k]];
    if (T && !T.prototype.fill) T.prototype.fill = fill;
  }
  const ctx2d = w.CanvasRenderingContext2D;
  if (ctx2d && !ctx2d.prototype.ellipse) ctx2d.prototype.ellipse = ellipse;
  // classList.toggle(nazwa, stan) – starsze Safari pomija drugi argument
  if (w.document) {
    const probe = w.document.createElement('i');
    probe.classList.toggle('a', false);
    if (probe.classList.contains('a')) {
      const proto = Object.getPrototypeOf(probe.classList);
      const plain = proto.toggle;
      proto.toggle = function (name, on) {
        if (arguments.length < 2) return plain.call(this, name);
        if (on) this.add(name);
        else this.remove(name);
        return !!on;
      };
    }
  }
}
