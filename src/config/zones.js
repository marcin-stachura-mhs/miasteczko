// Rozwój stref: poziom 1..3, każdy poziom ma kilka wariantów grafiki.
// Brakujące grafiki renderer zastępuje pierwszym wariantem poziomu (zob. Renderer.zoneSpriteName).
export const ZONE_SPRITES = {
  1: [
    ['res1_a', 'res1_b', 'res1_c', 'res1_d', 'res1_e', 'res1_f'],
    ['res2_a', 'res2_b', 'res2_c', 'res2_d', 'res2_e'],
    ['res3_a', 'res3_b', 'res3_c', 'res3_d'],
  ],
  2: [
    ['com1_a', 'com1_b', 'com1_c', 'com1_d'],
    ['com2_a', 'com2_b', 'com2_c', 'com2_d'],
    ['com3_a', 'com3_b', 'com3_c', 'com3_d'],
  ],
  3: [
    ['ind1_a', 'ind1_b', 'ind1_c', 'ind1_d'],
    ['ind2_a', 'ind2_b', 'ind2_c', 'ind2_d'],
    ['ind3_a', 'ind3_b', 'ind3_c'],
  ],
};

// Mieszkańcy (R) albo miejsca pracy (C, I) na poziom rozwoju.
export const ZONE_CAPACITY = {
  1: [0, 10, 35, 120],
  2: [0, 6, 20, 80],
  3: [0, 10, 30, 60],
};

export const ZONE_POLLUTION = {
  1: [0, 0, 0, 0],
  2: [0, 0, 2, 6],
  3: [0, 12, 26, 45],
};

// Minimalna wartość terenu (0..255) wymagana do awansu na dany poziom (gwiazdki w dymku informacji).
// Teren bazowo ma ~90; parki, szkoła, szpital i woda podnoszą, dym i przestępczość obniżają.
export const LEVEL_LAND_VALUE = [0, 0, 60, 115];

export function zoneSprite(zone, level, variant) {
  const variants = ZONE_SPRITES[zone][level - 1];
  return variants[variant % variants.length];
}
