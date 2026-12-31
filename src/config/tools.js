// Narzędzia gracza pogrupowane w kategorie paska narzędzi.
//  mode: line  – przeciąganie trasy (L-kształt), jak w Transport Tycoon
//        rect  – zaznaczanie prostokąta
//        place – stawianie budynku (duch podąża za palcem)
//        pan   – przesuwanie mapy + podgląd pola po stuknięciu
export const COSTS = {
  road: 10,
  roadBridge: 60,
  rail: 20,
  railBridge: 80,
  wire: 5,
  wireWater: 15,
  zone: 10,
  tree: 5,
  water: 30,
  fill: 30,
  clear: 2,
  bulldozeBuilding: 5,
};

export const TOOLS = {
  pan: { id: 'pan', mode: 'pan', icon: 'hand' },
  road: { id: 'road', mode: 'line', icon: 'road', net: 1, label: 'Droga' },
  rail: { id: 'rail', mode: 'line', icon: 'rail', net: 2, label: 'Tory' },
  wire: { id: 'wire', mode: 'line', icon: 'wire', net: 4, label: 'Prąd' },
  station: { id: 'station', mode: 'place', icon: 'sprite:station', building: 'station' },
  zoneR: { id: 'zoneR', mode: 'rect', icon: 'zoneR', zone: 1, label: 'Domy' },
  zoneC: { id: 'zoneC', mode: 'rect', icon: 'zoneC', zone: 2, label: 'Sklepy' },
  zoneI: { id: 'zoneI', mode: 'rect', icon: 'zoneI', zone: 3, label: 'Fabryki' },
  wind: { id: 'wind', mode: 'place', icon: 'sprite:wind', building: 'wind' },
  solar: { id: 'solar', mode: 'place', icon: 'sprite:solar', building: 'solar' },
  coal: { id: 'coal', mode: 'place', icon: 'sprite:coal_plant', building: 'coal_plant' },
  police: { id: 'police', mode: 'place', icon: 'sprite:police', building: 'police' },
  fire: { id: 'fire', mode: 'place', icon: 'sprite:fire', building: 'fire' },
  school: { id: 'school', mode: 'place', icon: 'sprite:school', building: 'school' },
  hospital: { id: 'hospital', mode: 'place', icon: 'sprite:hospital', building: 'hospital' },
  tree: { id: 'tree', mode: 'rect', icon: 'sprite:tree_a', label: 'Drzewa' },
  park: { id: 'park', mode: 'place', icon: 'sprite:park', building: 'park' },
  playground: { id: 'playground', mode: 'place', icon: 'sprite:playground', building: 'playground' },
  water: { id: 'water', mode: 'rect', icon: 'water', label: 'Woda' },
  stadium: { id: 'stadium', mode: 'place', icon: 'sprite:stadium', building: 'stadium' },
  port: { id: 'port', mode: 'place', icon: 'sprite:port', building: 'port' },
  airport: { id: 'airport', mode: 'place', icon: 'sprite:airport', building: 'airport' },
  bulldoze: { id: 'bulldoze', mode: 'rect', icon: 'bulldozer', label: 'Burzenie' },
};

export const CATEGORIES = [
  { id: 'pan', icon: 'hand', tools: ['pan'] },
  { id: 'roads', icon: 'road', tools: ['road', 'rail', 'station', 'wire'] },
  { id: 'zones', icon: 'zones', tools: ['zoneR', 'zoneC', 'zoneI'] },
  { id: 'power', icon: 'power', tools: ['wind', 'solar', 'coal'] },
  { id: 'services', icon: 'services', tools: ['police', 'fire', 'school', 'hospital'] },
  { id: 'nature', icon: 'nature', tools: ['tree', 'park', 'playground', 'water'] },
  { id: 'special', icon: 'special', tools: ['stadium', 'port', 'airport'] },
  { id: 'bulldoze', icon: 'bulldozer', tools: ['bulldoze'] },
];
