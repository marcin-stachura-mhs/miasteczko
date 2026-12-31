// Zapasowe sprite'y pojazdów rysowane kodem (gdy brak PNG z Codexa w public/assets/sprites).
// Geometria = ta sama co w tools/make_vehicle_templates.py: bryły w układzie pojazdu (przód f, prawo r, góra z;
// jednostka = bok kafla), rzut 2:1. Środek pojazdu wypada w środku obrazka (tak samo przycina process_vehicles.py).

const TILE_PX = 128; // szerokość rombu kafla w pikselach atlasu (ART_SCALE = 2)
const Z = 0.6124;
const S2 = Math.sqrt(0.5);

export const VEHICLE_DIRS = {
  n: [-S2, -S2],
  ne: [0, -1],
  e: [S2, -S2],
  se: [1, 0],
  s: [S2, S2],
};

// bryły: [f0, f1, r0, r1, z0, z1, kolor]
export const VEHICLES = {
  plane: {
    dirs: ['e', 'n', 'ne', 'se', 's'],
    boxes: [
      [-0.8, 0.8, -0.085, 0.085, 0.0, 0.17, '#f4f7fb'],
      [-0.16, 0.16, -0.78, 0.78, 0.04, 0.07, '#d7dee8'],
      [-0.8, -0.62, -0.28, 0.28, 0.13, 0.16, '#d7dee8'],
      [-0.8, -0.6, -0.015, 0.015, 0.17, 0.42, '#2f6fd6'],
    ],
  },
  ship: {
    dirs: ['se', 'n', 'ne', 'e', 's'],
    boxes: [
      [-0.48, 0.48, -0.17, 0.17, 0.0, 0.12, '#d9443a'],
      [-0.32, 0.06, -0.13, 0.13, 0.12, 0.3, '#f6f6f2'],
    ],
  },
  loco: { dirs: ['se', 'n', 'ne', 'e', 's'], boxes: [[-0.42, 0.42, -0.14, 0.14, 0.03, 0.36, '#e0412f']], nose: '#ffd23f' },
  wagon: { dirs: ['se', 'e', 's'], boxes: [[-0.42, 0.42, -0.14, 0.14, 0.03, 0.33, '#3f9e4d']] },
};
['#e53935', '#1e88e5', '#fdd835', '#43a047', '#ffffff', '#8e24aa'].forEach((color, k) => {
  VEHICLES['car' + k] = {
    dirs: ['se', 'n', 'ne', 'e', 's'],
    boxes: [
      [-0.18, 0.18, -0.09, 0.09, 0.02, 0.11, color],
      [-0.12, 0.07, -0.075, 0.075, 0.11, 0.17, '#9fd3f2'],
    ],
  };
});

function shade(hex, k) {
  const v = parseInt(hex.slice(1), 16);
  const ch = (s) => Math.max(0, Math.min(255, Math.round(((v >> s) & 255) * k)));
  return 'rgb(' + ch(16) + ',' + ch(8) + ',' + ch(0) + ')';
}

function project(vec, f, r, z) {
  const fx = vec[0];
  const fy = vec[1];
  const wx = f * fx - r * fy;
  const wy = f * fy + r * fx;
  return [((wx - wy) * TILE_PX) / 2, ((wx + wy) * TILE_PX) / 4 - z * Z * TILE_PX];
}

/** Lista { name, make } do atlasu: veh_<pojazd>_<kierunek>. */
export function vehicleSprites(makeCanvas) {
  const list = [];
  for (const name in VEHICLES) {
    for (const d of VEHICLES[name].dirs) list.push({ name: 'veh_' + name + '_' + d, make: () => paintVehicle(makeCanvas, name, d) });
  }
  return list;
}

function paintVehicle(makeCanvas, name, d) {
  const spec = VEHICLES[name];
  const vec = VEHICLE_DIRS[d];
  // ściany widoczne z kamery (kamera patrzy z kierunku świata (+1,+1) i z góry)
  const faces = [];
  for (const b of spec.boxes) {
    const [f0, f1, r0, r1, z0, z1, col] = b;
    const P = (f, r, z) => project(vec, f, r, z);
    const depth = (f0 + f1) / 2;
    const center = project(vec, depth, (r0 + r1) / 2, 0);
    const key = center[1] + (z0 + z1) * 4;
    // normalne boków w świecie: ±f, ±r
    const sides = [
      { n: [vec[0], vec[1]], pts: [P(f1, r0, z0), P(f1, r1, z0), P(f1, r1, z1), P(f1, r0, z1)], nose: true },
      { n: [-vec[0], -vec[1]], pts: [P(f0, r0, z0), P(f0, r1, z0), P(f0, r1, z1), P(f0, r0, z1)] },
      { n: [-vec[1], vec[0]], pts: [P(f0, r1, z0), P(f1, r1, z0), P(f1, r1, z1), P(f0, r1, z1)] },
      { n: [vec[1], -vec[0]], pts: [P(f0, r0, z0), P(f1, r0, z0), P(f1, r0, z1), P(f0, r0, z1)] },
    ];
    for (const s of sides) {
      const facing = s.n[0] + s.n[1];
      if (facing <= 0.01) continue;
      // światło z lewej góry ekranu: ściany zwrócone w lewo-dół (+y świata) jaśniejsze
      const light = 0.62 + 0.28 * (s.n[1] - s.n[0] + 1) / 2;
      const c = s.nose && spec.nose ? spec.nose : col;
      faces.push({ key, pts: s.pts, fill: shade(c, light) });
    }
    faces.push({ key: key + 0.5, pts: [P(f0, r0, z1), P(f1, r0, z1), P(f1, r1, z1), P(f0, r1, z1)], fill: shade(col, 1.06) });
  }
  faces.sort((a, b) => a.key - b.key);
  let ext = 4;
  for (const fc of faces) for (const p of fc.pts) ext = Math.max(ext, Math.abs(p[0]) + 3, Math.abs(p[1]) + 3);
  const size = Math.ceil(ext * 2);
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.translate(size / 2, size / 2);
  ctx.lineJoin = 'round';
  for (const fc of faces) {
    ctx.beginPath();
    fc.pts.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.fillStyle = fc.fill;
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,40,60,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  return { canvas, oy: 0 };
}
