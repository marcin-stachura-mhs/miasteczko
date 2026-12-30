// Rozwój stref: poziom 1..3, każdy poziom ma kilka wariantów grafiki.
export const ZONE_SPRITES = {
  1: [['res1_a', 'res1_b', 'res1_c'], ['res2_a', 'res2_b'], ['res3_a', 'res3_b']],
  2: [['com1_a', 'com1_b'], ['com2_a', 'com2_b'], ['com3_a', 'com3_b']],
  3: [['ind1_a', 'ind1_b'], ['ind2_a', 'ind2_b'], ['ind3_a']],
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
