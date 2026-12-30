import { NET, TERRAIN } from '../config/constants.js';

const ZONE_RGB = [null, [76, 175, 80], [33, 150, 243], [255, 179, 0]];

/** Mała mapa miasta jako dataURL – miniatura przy zapisach. */
export function minimapDataUrl(city, size) {
  const canvas = document.createElement('canvas');
  canvas.width = city.w;
  canvas.height = city.h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(city.w, city.h);
  const d = img.data;
  for (let i = 0; i < city.w * city.h; i++) {
    let rgb = [116, 195, 90];
    if (city.terrain[i] === TERRAIN.WATER) rgb = [63, 159, 227];
    else if (city.anchor[i] >= 0) rgb = [230, 80, 80];
    else if (city.zone[i]) {
      const z = ZONE_RGB[city.zone[i]];
      const k = city.level[i] ? 1 : 0.55;
      rgb = [z[0] * k + 116 * (1 - k), z[1] * k + 195 * (1 - k), z[2] * k + 90 * (1 - k)];
    } else if (city.tree[i]) rgb = [46, 125, 50];
    if (city.net[i] & (NET.ROAD | NET.RAIL)) rgb = [80, 80, 90];
    d[i * 4] = rgb[0];
    d[i * 4 + 1] = rgb[1];
    d[i * 4 + 2] = rgb[2];
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const o = out.getContext('2d');
  o.imageSmoothingEnabled = false;
  o.drawImage(canvas, 0, 0, size, size);
  return out.toDataURL('image/png');
}
