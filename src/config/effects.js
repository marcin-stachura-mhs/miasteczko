// Kominy: skąd leci animowany dym. Współrzędne jako ułamek szerokości/wysokości sprite'a
// (pomierzone na przetworzonych grafikach w public/assets/sprites, już po "oddechu" działki).
// Po wymianie grafiki trzeba je poprawić. Fabryki dymią tylko, gdy mają prąd.
export const SMOKE = {
  coal_plant: [
    [0.575, 0.08],
    [0.757, 0.175],
    [0.272, 0.2],
  ],
  ind2_a: [[0.731, 0.175]],
  ind3_a: [
    [0.622, 0.175],
    [0.71, 0.24],
  ],
  ind3_b: [[0.688, 0.175]],
};
