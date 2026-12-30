export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Format liczb dla dzieci: 12 500 -> "12,5 tys."
export function formatNumber(n) {
  n = Math.round(n);
  const sign = n < 0 ? '-' : '';
  n = Math.abs(n);
  if (n >= 1000000) return sign + trim(n / 1000000) + ' mln';
  if (n >= 10000) return sign + trim(n / 1000) + ' tys.';
  return sign + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function trim(v) {
  return (Math.round(v * 10) / 10).toString().replace('.', ',');
}

export function el(tag, className, parent) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (parent) parent.appendChild(e);
  return e;
}

export function now() {
  return window.performance && performance.now ? performance.now() : Date.now();
}
