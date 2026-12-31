// Krótkie opisy narzędzi (karta po wybraniu) i dłuższa pomoc (przycisk "?").
// Zdania proste – czyta je dziecko, które dopiero zaczyna, albo rodzic na głos.
export const TOOL_INFO = {
  pan: {
    name: 'Rączka',
    desc: 'Przesuwaj mapę. Stuknij coś, żeby zobaczyć, co to jest.',
    help: ['Dwoma palcami też przesuniesz mapę i ją przybliżysz.', 'Stuknij dom: zobaczysz, czy ma prąd ⚡ i drogę.'],
  },
  road: {
    name: 'Droga',
    desc: 'Przeciągnij palcem od początku do końca drogi.',
    help: [
      'Domy, sklepy i fabryki muszą mieć drogę najdalej 3 pola od siebie.',
      'Drogą płynie też prąd.',
      'Przez rzekę zbudujesz most – tylko prosto, z brzegu na brzeg.',
    ],
  },
  rail: {
    name: 'Tory',
    desc: 'Połącz torami dwa dworce – pojedzie pociąg.',
    help: [
      'Same tory nie dają dojazdu. Pociąg jeździ między dworcami.',
      'Drogę możesz przeprowadzić w poprzek torów, ale nie wzdłuż nich.',
      'Most kolejowy też musi być prosty.',
    ],
  },
  station: {
    name: 'Dworzec',
    desc: 'Postaw tuż przy torach. Dwa dworce połączone torami = pociąg.',
    help: [
      'Dworzec zajmuje jedno pole i musi dotykać torów.',
      'Przy działającym dworcu domy, sklepy i fabryki mają dojazd, rosną szybciej i łatwiej o bloki.',
      'Kolej zabiera ludzi z aut: mniej korków i spalin.',
      'Duże miasto bez kolei się korkuje i przestaje rosnąć.',
    ],
  },
  wire: {
    short: 'Prąd',
    name: 'Linia prądu',
    desc: 'Prowadzi prąd z elektrowni przez pusty teren.',
    help: ['Drogi, domy i inne budynki same przekazują prąd dalej.', 'Linię potrzebujesz tylko tam, gdzie nic nie ma.'],
  },
  zoneR: {
    name: 'Domy',
    desc: 'Zaznacz miejsce na domy. Ludzie zbudują je sami.',
    help: [
      'Domy powstaną, gdy jest droga i prąd ⚡.',
      'Mieszkańcy potrzebują pracy w sklepach i fabrykach.',
      'Przy parkach, szkole i wodzie domy urosną w duże bloki.',
    ],
  },
  zoneC: {
    name: 'Sklepy',
    desc: 'Sklepy i biura dają pracę. Potrzebują mieszkańców.',
    help: ['Im więcej domów, tym więcej sklepów chce się otworzyć.'],
  },
  zoneI: {
    name: 'Fabryki',
    desc: 'Fabryki dają dużo pracy, ale dymią. Stawiaj je z dala od domów.',
    help: ['Dym sprawia, że okolica jest mniej ładna i domy nie rosną.'],
  },
  wind: { name: 'Wiatrak', desc: 'Mała elektrownia. Nie dymi.', help: ['Wystarczy na kilka domów.'] },
  solar: { short: 'Słońce', name: 'Panele słoneczne', desc: 'Czysty prąd ze słońca.', help: ['Wystarczy na małe osiedle.'] },
  coal: {
    short: 'Węgiel',
    name: 'Elektrownia węglowa',
    desc: 'Bardzo dużo prądu, ale też dużo dymu.',
    help: ['Postaw ją daleko od domów i połącz z miastem drogą albo linią prądu.'],
  },
  police: { name: 'Policja', desc: 'Pilnuje porządku w okolicy (duże koło).', help: ['Działa, gdy ma prąd.'] },
  fire: { short: 'Straż', name: 'Straż pożarna', desc: 'Szybko gasi pożary w okolicy.', help: ['Działa, gdy ma prąd.'] },
  school: {
    name: 'Szkoła',
    desc: 'Okolica staje się ładniejsza. Domy rosną w bloki.',
    help: ['Szkoła podnosi wartość terenu w dużym promieniu.'],
  },
  hospital: { short: 'Szpital', name: 'Szpital', desc: 'Ludzie chętniej mieszkają w pobliżu.', help: [] },
  tree: { name: 'Drzewa', desc: 'Czyszczą powietrze i upiększają okolicę.', help: ['Zaznacz prostokąt, a posadzisz las.'] },
  park: { name: 'Park', desc: 'Upiększa okolicę. Domy w pobliżu rosną.', help: [] },
  playground: { short: 'Plac zabaw', name: 'Plac zabaw', desc: 'Dzieci go uwielbiają! Okolica staje się ładniejsza.', help: [] },
  water: {
    name: 'Staw',
    desc: 'Wykop wodę. Domy nad wodą są więcej warte.',
    help: ['Wodę zasypiesz spychaczem.'],
  },
  stadium: { name: 'Stadion', desc: 'Duże miasto potrzebuje stadionu, żeby rosnąć.', help: ['Bez niego miasto zatrzyma się na ok. 2500 mieszkańców.'] },
  port: { name: 'Port', desc: 'Stawiaj nad wodą. Pomaga rosnąć fabrykom.', help: ['Musi dotykać wody.'] },
  airport: { name: 'Lotnisko', desc: 'Pomaga rosnąć sklepom i biurom.', help: [] },
  bulldoze: { short: 'Spychacz', name: 'Spychacz', desc: 'Usuwa to, co zaznaczysz. Zasypuje wodę.', help: ['Pomyłkę cofniesz fioletową strzałką.'] },
};

// Ogólny poradnik "Jak grać" (okno pomocy).
export const GUIDE = [
  { icon: 'road', text: 'Zbuduj drogę.' },
  { icon: 'zoneR', text: 'Obok drogi zaznacz domy.' },
  { icon: 'power', text: 'Postaw elektrownię blisko drogi.' },
  { icon: 'person', text: 'Ludzie się wprowadzą!' },
  { icon: 'zoneC', text: 'Dodaj sklepy i fabryki – tam ludzie pracują.' },
  { icon: 'nature', text: 'Parki, szkoła i woda zmieniają domki w bloki.' },
];
