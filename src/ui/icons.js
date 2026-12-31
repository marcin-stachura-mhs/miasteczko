// Ikony interfejsu dla dziecka, które dopiero uczy się czytać: małe zabawkowe modele 3D zapisane jako PNG
// (public/assets/ui, generuje je tools/render_icons.mjs).
export const ICONS = [
  'hand', 'road', 'rail', 'wire', 'zones', 'zoneR', 'zoneC', 'zoneI', 'power', 'services', 'nature', 'special',
  'bulldozer', 'water', 'menu', 'undo', 'rotL', 'rotR', 'pause', 'play', 'fast', 'coin', 'person', 'infinity',
  'save', 'load', 'newCity', 'exportFile', 'importFile', 'sound', 'music', 'fireIcon', 'tornado', 'problems',
  'close', 'check', 'minus', 'plus', 'star', 'eye', 'sizeS', 'sizeM', 'sizeL', 'tax', 'smoke', 'download',
  'gear', 'fullscreen', 'zoomIn', 'zoomOut',
];

// Te dwie naśladują prawdziwe przyciski Safari z instrukcji instalacji, więc zostają płaskie (SVG, viewBox 48x48).
const FLAT = {
  share: '<rect x="11" y="18" width="26" height="24" rx="4" fill="none" stroke="#1e88e5" stroke-width="3.5"/><path d="M24 6v22m-7-15 7-7 7 7" stroke="#1e88e5" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  addHome: '<rect x="8" y="8" width="32" height="32" rx="8" fill="#e8f5e9" stroke="#43a047" stroke-width="3"/><path d="M24 16v16M16 24h16" stroke="#43a047" stroke-width="4" stroke-linecap="round"/>',
};

export function icon(name, size) {
  const s = size || 32;
  if (FLAT[name]) return `<svg class="icon" width="${s}" height="${s}" viewBox="0 0 48 48" aria-hidden="true">${FLAT[name]}</svg>`;
  return `<img class="icon" src="assets/ui/${name}.png" width="${s}" height="${s}" alt="" draggable="false">`;
}

// Wczytuje wszystkie ikony przed pokazaniem interfejsu i trzyma je w pamięci, żeby później nie migały.
// Brak pojedynczego pliku nie zatrzymuje gry.
const loaded = [];
export function preloadIcons() {
  return Promise.all(
    ICONS.map(
      (name) =>
        new Promise((done) => {
          const img = new Image();
          img.onload = img.onerror = done;
          img.src = 'assets/ui/' + name + '.png';
          loaded.push(img);
        })
    )
  );
}
