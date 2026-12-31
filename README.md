# Simple City Simulator

Darmowa, prosta gra w budowanie miasta, zrobiona z myślą o dzieciach i ekranach dotykowych
(tablety, telefony). Zamiast tekstu są ikony, a pieniądze, katastrofy i kłopoty można wyłączyć.
Działa w przeglądarce (WebGL 1) od iPada 4 (iOS 10.3) po współczesne iPhone'y. Dla iOS 7–9 (np. iPhone 4s)
build dokłada osobną, uproszczoną technicznie wersję tej samej gry.

Gra jest inspirowana klasycznym SimCity z 1989 roku. Nie jest związana z Electronic Arts ani Maxis;
SimCity jest znakiem towarowym Electronic Arts. Styl „Bajkowy” ma własne grafiki, styl „Klasyczny”
używa grafik OpenGFX (GPL v2), a dźwięki pochodzą z OpenSFX (CC BY-SA 3.0) – oba zestawy z projektu OpenTTD.

Wcześniej gra nazywała się „Miasteczko”; adres strony, klucze zapisów i format plików JSON zostały bez zmian,
żeby nie zgubić zapisanych miast.

**Zagraj:** https://marcin-stachura-mhs.github.io/miasteczko/ – na iPhonie/iPadzie „Udostępnij → Do ekranu początkowego”.
Każdy push do `main` buduje i publikuje grę automatycznie (`.github/workflows/pages.yml`); gra sama wykryje nową wersję.

## Uruchomienie

```bash
npm install
npm run dev      # serwer z podglądem na żywo: http://localhost:5173 (adres w sieci lokalnej wypisuje się w konsoli – otwórz go na iPadzie)
npm run build    # gotowa gra w dist/ (statyczne pliki – wystarczy wrzucić na GitHub Pages / dowolny hosting)
npm run preview  # build produkcyjny + serwer :4173 – test trybu offline i aktualizacji (także na iPadzie w sieci lokalnej)
npm test         # testy logiki (symulacja, edytor, zapis) i ruchu pojazdów
```

## Offline i aktualizacje (PWA)

- **Service Worker** (`src/pwa/sw.template.js`) działa na iOS 11.3+, Androidzie i komputerach; wymaga **https** albo localhost. Pobiera wszystkie pliki gry z paskiem postępu.
- **AppCache** (`offline.appcache`) obsługuje iPada 4, bo iOS 10 nie ma Service Workera. Działa też po zwykłym http w sieci lokalnej.
- Build nadaje wersję (skrót plików), widoczną na dole menu. Gra sprawdza nową wersję przy starcie, co 30 minut i po powrocie do aplikacji.
- Gdy wyjdzie nowa wersja, panel pokazuje trzy kroki: **Pobieranie → Instalacja → Restart**. Przed restartem gra robi autozapis.
- **Pełny ekran**: przycisk w menu. Na iPhonie (brak Fullscreen API) pojawia się instrukcja „Do ekranu początkowego”; gra uruchomiona z ikonki działa na pełnym ekranie i offline.
- `npm run dev` celowo nie używa trybu offline, żeby nie trzymać starych plików.

Na iPadzie: otwórz stronę w Safari → „Udostępnij” → „Dodaj do ekranu początkowego”. Gra uruchomi się wtedy na pełnym ekranie.

## Sterowanie

- **1 palec**: wybrane narzędzie. Drogi, tory i linie przeciąga się jednym ruchem (trasa w kształcie litery L, jak w Transport Tycoon). Strefy, drzewa, wodę i burzenie zaznacza się prostokątem. Budynek stawia się stuknięciem albo przeciągnięciem „ducha”.
- **✓ / ✗**: każdą budowę trzeba zatwierdzić. Nowe dotknięcie zamiast ✓ przesuwa podgląd.
- **Karta narzędzia**: pokazuje, co jest wybrane, wraz z krótkim opisem. Przycisk „?” otwiera pomoc i poradnik „Jak grać”.
- **Zadania**: samouczek w lewym górnym rogu (19 kroków). Oko podświetla właściwy przycisk.
- **2 palce**: przesuwanie i przybliżanie mapy.
- **Rączka**: przesuwanie jednym palcem, a stuknięcie pokazuje informacje o polu.
- **↶**: cofnięcie ostatniej budowy (z refundacją pieniędzy).
- **⟲ / ⟳**: płynny obrót widoku o 90°, żeby zajrzeć za wysokie budynki. Budynki znikają na czas obrotu, a kompas pokazuje północ (N) i południe (S).
- **Mosty**: tylko proste, z brzegu na brzeg (do 12 pól). Linie prądu mogą iść nad wodą dowolnie.
- **Kolej**: tory same nie dają dojazdu. Dworzec zajmuje 1 pole i stoi tuż przy torach; dwa dworce połączone torami uruchamiają pociąg (lokomotywa z obu stron, więc zawraca bez manewrów), a od czterech dworców jeżdżą dwa. Pociąg rusza dopiero, gdy ma wolny tor do następnego dworca; gdy droga jest zajęta, czeka albo zawraca, więc pociągi nigdy się nie zderzają. Wokół działającego dworca (7 pól) strefy mają dojazd, wyższą wartość terenu, rosną 1,6× szybciej i łatwiej o bloki (próg wartości niższy o 15). Kolej podnosi popyt, zmniejsza liczbę aut i spaliny z dróg. Miasto powyżej 1500 mieszkańców bez kolei się korkuje (popyt na domy i sklepy prawie znika). Droga może przeciąć tory tylko prosto w poprzek.
- **Ruch**: auta trzymają odstęp, ustępują sobie na skrzyżowaniach, zawracają na końcu drogi i czekają przed przejazdem kolejowym, gdy zbliża się pociąg. Zakręty ułożone w schodki wygładzają się w ukośną drogę, tory albo brzeg rzeki. Statki płyną środkiem rzeki od brzegu do brzegu mapy (z portem są dwa), samoloty lądują na lotnisku i startują z niego, lecąc w 8 kierunkach.
- **Domy → bloki**: poziom 2 wymaga wartości terenu 60 (★★), poziom 3 wymaga 115 (★★★). Wartość podnoszą parki, plac zabaw, szkoła, szpital i woda, a obniża ją dym z fabryk.

## Tryb dla dzieci

W „Nowym mieście” i w menu są trzy przełączniki:

- **Pieniądze**: wyłączone oznacza nieskończony budżet, bez podatków i kosztów.
- **Katastrofy**: pożary i tornada.
- **Kłopoty**: przestępczość, wpływ zanieczyszczeń i podupadanie budynków.

Domyślnie wszystkie trzy są wyłączone.

Uproszczenie względem klasyka: drogi przewodzą prąd, więc linie energetyczne są potrzebne tylko przez pusty teren.

## Zapis

- Autozapis co rok gry i przy zamknięciu karty, do tego 4 sloty w `localStorage`.
- **Eksport/Import** do pliku JSON. Na iOS 10 nie da się pobrać pliku, więc jest też pole tekstowe z przyciskiem „Kopiuj” i wklejaniem przy imporcie.

## Miasto pokazowe

Przy pierwszym uruchomieniu (bez autozapisu) gra otwiera gotowe miasto na średniej mapie: ok. 12 tys. mieszkańców, wszystkie
budynki, pociągi, statki i samolot. Karta „Zbuduj własne miasto” prowadzi do okna nowego miasta, a pierwsza własna budowa
sprawia, że demo staje się zwykłym miastem gracza. Później demo jest w menu **Wczytaj** (ostatnia karta, dwa stuknięcia,
bo zastępuje obecne miasto).

Miasto jest zwykłym zapisem gry w `src/config/demoCity.js`. Plan (ulice, tory, budynki, strefy) jest w `tools/make_demo.mjs`:
stawia go `Editor`, więc obowiązują zasady gracza, a potem 36 miesięcy rozwija je prawdziwa symulacja. Generator zgłosi błąd,
gdy coś jest niedozwolone albo nie ma prądu lub dojazdu.

```bash
node tools/make_demo.mjs --map   # zapisuje demo i wypisuje mapę oraz liczby
```

## Struktura kodu

```
src/
  config/   stałe, definicje budynków, stref i narzędzi (tu dodaje się nowe rzeczy)
  core/     zdarzenia, RNG, drobne narzędzia
  world/    stan mapy (City), generator terenu, Editor (plan → wykonanie → cofnij), trasy L/prostokąty
  sim/      symulacja: dojazd, prąd, wpływy (zanieczyszczenia, policja, wartość terenu), strefy, budżet, katastrofy
  render/   WebGL (gl.js) albo Canvas 2D (canvas2d.js): atlas, warstwy, kamera izometryczna z obrotem, ruch aut, proceduralne kafle
  input/    gesty (touch + mysz, bez Pointer Events – iOS 10) i kontroler narzędzi
  ui/       HUD, okna, ikony SVG, style
  audio/    efekty syntezowane w WebAudio + generatywna, spokojna muzyczka
  save/     serializacja (RLE + base64) i localStorage
  legacy/   zamienniki brakujących funkcji i dodatkowe style dla iOS 7–9
```

Moduły komunikują się przez `game.events`, a symulacja nie wie nic o renderowaniu ani o UI.

### Zgodność z iPadem 4 (Safari 10.1)

- esbuild buduje jeden plik IIFE z targetem `safari10.1`.
- Bez Pointer Events, flex `gap`, `inset` i `Object.values`.
- WebGL 1 z indeksami Uint16, atlas 2048×2048.
- Na wolnych urządzeniach rozdzielczość renderowania spada automatycznie do 1×.

### Stare urządzenia: iOS 7–9 (iPhone 4s)

Te same źródła są budowane drugi raz (`tools/legacy.mjs`) do `game.legacy.js` i `game.legacy.css`. Krótki skrypt
w `index.html` sprawdza, czy przeglądarka zna składnię ES6, i wczytuje jedną z wersji, więc nowsze urządzenia
dostają dokładnie to, co wcześniej.

- **JS**: esbuild → Babel (ES5) → esbuild; brakujące funkcje (`Promise`, `Map`, `Object.assign`…) są w `src/legacy/polyfills.js`.
- **CSS**: zmienne `var()` wyliczone na stałe także w `@media`, przedrostki `-webkit-`, poprawki z `src/legacy/legacy.css`.
- **Rysowanie**: iOS 7 nie ma WebGL, więc działa Canvas 2D (`src/render/canvas2d.js`). Miasto jest podzielone na
  kwadraty 256×256, które maluje się raz, a potem tylko te, w których coś się zmieniło.
- **Test na komputerze**: `?stary=1` w adresie wymusza starą wersję i Canvas 2D. W `npm run dev` stara wersja też się przebudowuje.
- `tests/legacy.test.js` nie przepuści funkcji przeglądarki, których iOS 7 nie zna.
- **Certyfikat https**: GitHub Pages używa Let's Encrypt (ISRG Root X1), którego iOS przed wersją 10 nie zna, więc Safari pokaże
  ostrzeżenie. Bez ostrzeżenia działa sieć lokalna: `npm run preview` i adres `http://<ip komputera>:4173`.

## Grafiki (Codex)

- Kafle łączące się z sąsiadami (drogi, tory, linie, brzegi, strefy) są rysowane w kodzie: `src/render/painters.js`.
- Budynki i drzewa to PNG generowane przez Codex CLI:

Budynki są rysowane NA szablonach izometrii 2:1 (`art/templates`, generuje je `tools/make_templates.py`):
romb podstawy, pionowe krawędzie i linie pomocnicze pod kątem 26,565°. Dzięki temu wszystkie grafiki mają
ten sam rzut, a `process_sprites.py` przycina je dokładnie do rombu.

```bash
python3 tools/codex_gen.py --iso-missing        # dogeneruj wszystko, czego brak w art/raw_iso (na szablonach)
python3 tools/codex_gen.py --iso res1_a          # przerysuj na szablonie (obecna grafika = wzór treści)
python3 tools/check_iso.py                       # arkusz kontrolny art/iso_check.png – romby 2:1 na każdej grafice
python3 tools/codex_gen.py res1_a com2_b        # (stary tryb) nowe grafiki bez szablonu
python3 tools/codex_gen.py --fix res1_a "dach ma być niebieski"   # poprawka: Codex dostaje obecny plik jako referencję
npm run sprites                                  # art/raw → public/assets/sprites (przycięcie, skala, wyrównanie)
```

Brakujące PNG gra zastępuje automatycznie proceduralnymi budynkami zapasowymi.

### Ikony interfejsu

Ikony menu, pasków i okien to też małe modele 3D opisane w kodzie (`tools/render_icons.mjs`), z tym samym światłem
i obrysem co pojazdy (wspólny silnik: `tools/sdf.mjs`). Są wspólne dla obu stylów grafiki.

```bash
node tools/render_icons.mjs                 # wszystkie -> public/assets/ui
node tools/render_icons.mjs coin 'zone*'    # tylko wybrane
```

Nowa ikona: model w `MODELS`, nazwa na liście `ICONS` w `src/ui/icons.js`, potem `icon('nazwa', rozmiar)`.
Zgodność nazw z plikami pilnuje `tests/icons.test.js`.

### Pojazdy, rogatki i dworzec

Samolot, statek, parowóz, wagony, auta, rogatki i dworzec stylu Bajkowego to małe modele 3D opisane w kodzie
(`tools/render_toys.mjs`, bez zależności). Skrypt rzutuje je dokładnie tak jak planszę, więc każdy kierunek to ten sam
pojazd, z tym samym światłem i obrysem. Kierunki bazowe to N, NE, E, SE, S (wagony i rogatki mniej); resztę daje odbicie.

```bash
node tools/render_toys.mjs              # wszystkie modele -> public/assets/sprites
node tools/render_toys.mjs plane car0   # tylko wybrane (początki nazw)
```

Kształt zakrętów (łuk albo odcinek 45°) opisuje `src/render/roadShape.js`; korzystają z niego i kafle, i ruch pojazdów
w obu stylach, dzięki czemu nic nie jedzie obok drogi. Gdy brakuje PNG, gra rysuje proste bryły z `src/render/vehicleArt.js`.
Starsza droga przez Codexa (`tools/make_vehicle_templates.py`, `tools/codex_gen.py --vehicles`, `tools/process_vehicles.py`)
nadal działa, ale nadpisuje te same pliki `veh_*.png`.

Pas startowy jest zmierzony na grafice lotniska (`RUNWAY` w `src/render/planes.js`) – po zmianie `airport.png` trzeba go zmierzyć ponownie.

## Styl „Klasyczny” (OpenGFX)

W menu, w sekcji **Styl grafiki**, są dwa przyciski z podglądem: **Bajkowy** (domyślny) i **Klasyczny**.
Klasyczny zamienia grafiki na pixel-art z [OpenGFX](https://github.com/OpenTTD/OpenGFX)
(otwarty zestaw grafik OpenTTD): domy, bloki, biura, fabryki, elektrownię, lotnisko, dworzec, drzewa, trawę,
wodę z trawiastymi skarpami rzecznymi (zamiast piasku), drogi miejskie z chodnikami, tory, przejazdy ze światłami,
mosty (wąska jezdnia na betonowym pomoście), samolot, prom, pociąg, autobusy i ciężarówki. Czego OpenGFX nie ma (policja, straż, szkoła, szpital, port, wiatraki, panele), zostaje w stylu domyślnym.
Gra zapisuje się i uruchamia ponownie z nowym atlasem. Miasto, trasy i zasady ruchu są w obu stylach te same – zmienia się tylko wygląd.

Pliki w `public/assets/classic` są pochodną OpenGFX i są udostępniane na licencji **GPL v2**
(`public/assets/classic/LICENSE-OpenGFX-GPLv2.txt`, autorzy: `OpenGFX-authors.csv`).
Domy są składane z gruntu i budynku według danych OpenTTD (`src/table/town_land.h`, GPL v2), czytanych tylko przy budowaniu.

```bash
# źródła (poza repozytorium): OpenGFX 8.0, town_land.h z OpenTTD, opcjonalnie Real-ESRGAN (ncnn, macOS)
python3 tools/opengfx/build_style.py --opengfx ~/src/OpenGFX-8.0 --town-land ~/src/town_land.h \
    --esrgan ~/src/realesrgan-ncnn-vulkan-macos   # dodaj np. --only shore_,veh_, żeby przebudować tylko część
```

Grafiki OpenGFX mają połowę naszej rozdzielczości, więc są powiększane x2 (`tools/opengfx/upscale.py`) metodą
dobraną do rodzaju grafiki (porównanie metod robiliśmy na kilkunastu budynkach):

| Grafiki | Metoda | Dlaczego |
|---|---|---|
| lotnisko, elektrownia, pojazdy | Real-ESRGAN `realesrgan-x4plus-anime` (x4, potem x2) | gładko, „malowane”, najlepiej na dużych kształtach |
| kamienice, biurowce, wieżowce | Real-ESRGAN `realesr-animevideov3` (x2) | wyraźniej, ale z detalami okien |
| małe domy, przemysł, drzewa, park, dworzec | xBR z ffmpeg (`-vf xbr=2`) | model rozmywa małe detale w plamy |
| trawa, woda, brzegi, drogi, tory, mosty | podwojenie pikseli (+ zakładka poza romb) | bez szwów na styku pól |

Krawędzie zostają miękkie (półprzezroczyste). Bez `--esrgan` zamiast Real-ESRGAN użyty jest xBR. Potrzebny jest ffmpeg.

Przepisy (który sprite OpenGFX, na którym polu, z jakim przesunięciem) są w `tools/opengfx/build_style.py`;
`meta.json` niesie pas startowy, długość pociągu, położenie kominów i kolor tła dla tego stylu.

## Dźwięki

Efekty budowy, pociągu, statku i samolotu pochodzą z [OpenSFX](https://www.openttd.org/downloads/opensfx-releases/latest)
(zestaw dźwięków OpenTTD), licencja [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
Pliki są przycięte i przekonwertowane do mono AAC; autorzy oryginałów: `public/assets/sounds/CREDITS.txt`.
Gdy nagranie się nie wczyta, gra gra dźwięk syntezowany. Muzyczka jest generowana w przeglądarce.
