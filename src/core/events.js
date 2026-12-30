// Minimalny emiter zdarzeń – moduły komunikują się przez niego zamiast trzymać referencje do siebie nawzajem.
export class Emitter {
  constructor() {
    this._handlers = {};
  }

  on(name, fn) {
    (this._handlers[name] || (this._handlers[name] = [])).push(fn);
    return () => this.off(name, fn);
  }

  off(name, fn) {
    const list = this._handlers[name];
    if (list) this._handlers[name] = list.filter((h) => h !== fn);
  }

  emit(name, payload) {
    const list = this._handlers[name];
    if (!list) return;
    for (let i = 0; i < list.length; i++) list[i](payload);
  }
}
