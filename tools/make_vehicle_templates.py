#!/usr/bin/env python3
"""Szablony izometrii dla pojazdów (samolot, statek, pociąg) – art/templates/veh_*.png.

Pojazd to zestaw prostopadłościanów w lokalnym układzie (przód f, prawo r, góra z; jednostka = bok kafla),
rzutowany dokładnie tak jak plansza gry: rzut 2:1 (kamera 30° nad ziemią), więc pionowy odcinek długości
jednego kafla ma na ekranie 0,612 szerokości rombu. Na szablonie są:
  - bryły pomocnicze (magenta) – Codex rysuje pojazd mieszczący się w nich,
  - gruba strzałka od dziobu – kierunek jazdy/lotu,
  - romb jednego kafla pod środkiem pojazdu (skala; dla samolotu cienki).
Środek pojazdu (punkt zaczepienia w grze) wypada zawsze w środku płótna.

Kierunki są podane jako wektor w świecie (x, y) planszy; na ekranie: +x = w prawo w dół, +y = w lewo w dół.
Gra używa 5 kierunków bazowych; pozostałe 3 to lustrzane odbicia (N, NE, E, SE, S -> NW, W, SW).
"""
import json
import math
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "art", "templates")
MAGENTA = (255, 0, 255, 255)
LIGHT = (255, 0, 255, 110)
CANVAS = 1024
Z = 0.6124  # wysokość 1 kafla na ekranie w stosunku do szerokości rombu (cos30° / sqrt2)

S2 = math.sqrt(0.5)
DIRS = {  # kierunek na ekranie -> wektor w świecie
    "n": (-S2, -S2),
    "ne": (0.0, -1.0),
    "e": (S2, -S2),
    "se": (1.0, 0.0),
    "s": (S2, S2),
}

# pojazd: szerokość rombu kafla w px szablonu, bryły (f0,f1, r0,r1, z0,z1), wysokość nad ziemią, kierunki
VEHICLES = {
    "plane": {
        "tile": 520,
        "alt": 0.0,
        "ground": False,
        "boxes": [
            (-0.8, 0.8, -0.085, 0.085, 0.0, 0.17),  # kadłub
            (-0.16, 0.16, -0.78, 0.78, 0.04, 0.07),  # skrzydła
            (-0.8, -0.62, -0.28, 0.28, 0.13, 0.16),  # statecznik poziomy
            (-0.8, -0.6, -0.015, 0.015, 0.17, 0.42),  # ster kierunku
        ],
        "dirs": ["e", "n", "ne", "se", "s"],
    },
    "ship": {
        "tile": 720,
        "alt": 0.0,
        "ground": True,
        "boxes": [
            (-0.48, 0.48, -0.17, 0.17, 0.0, 0.12),  # kadłub
            (-0.32, 0.06, -0.13, 0.13, 0.12, 0.30),  # nadbudówka
        ],
        "dirs": ["se", "n", "ne", "e", "s"],
    },
    "loco": {
        "tile": 760,
        "alt": 0.0,
        "ground": True,
        "boxes": [(-0.42, 0.42, -0.14, 0.14, 0.03, 0.36)],
        "dirs": ["se", "ne"],
    },
    "wagon": {
        "tile": 760,
        "alt": 0.0,
        "ground": True,
        "boxes": [(-0.42, 0.42, -0.14, 0.14, 0.03, 0.33)],
        "dirs": ["se"],
        "symmetric": True,
    },
}


def projector(tile, vec):
    fx, fy = vec
    rx, ry = -fy, fx  # prawo = obrót kierunku o 90° zgodnie ze wskazówkami (w układzie ekranu y w dół)
    cx = cy = CANVAS / 2

    def p(f, r, z):
        wx = f * fx + r * rx
        wy = f * fy + r * ry
        return (cx + (wx - wy) * tile / 2, cy + (wx + wy) * tile / 4 - z * Z * tile)

    return p


def draw(name, spec, dname):
    im = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    tile = spec["tile"]
    p = projector(tile, DIRS[dname])

    # cienkie linie 1:2 jak w szablonach budynków
    for k in range(-CANVAS * 2, CANVAS * 2, 80):
        d.line([(k, CANVAS), (k + 2 * CANVAS, 0)], fill=(255, 0, 255, 50), width=1)
        d.line([(k, 0), (k + 2 * CANVAS, CANVAS)], fill=(255, 0, 255, 50), width=1)

    # romb jednego kafla pod środkiem (kafel ustawiony wzdłuż osi świata, nie pojazdu)
    c = CANVAS / 2
    h = tile / 2
    diamond = [(c - h, c), (c, c - h / 2), (c + h, c), (c, c + h / 2), (c - h, c)]
    d.line(diamond, fill=MAGENTA if spec["ground"] else LIGHT, width=4 if spec["ground"] else 2)

    for f0, f1, r0, r1, z0, z1 in spec["boxes"]:
        pts = {(a, b, e): p(f, r, z) for a, f in enumerate((f0, f1)) for b, r in enumerate((r0, r1)) for e, z in enumerate((z0, z1))}
        for (a, b, e), q in pts.items():
            for na, nb, ne in ((1 - a, b, e), (a, 1 - b, e), (a, b, 1 - e)):
                if (na, nb, ne) > (a, b, e):
                    d.line([q, pts[(na, nb, ne)]], fill=MAGENTA, width=3)

    if not spec.get("symmetric"):
        # strzałka od dziobu do przodu, na wysokości środka kadłuba
        f1 = max(b[1] for b in spec["boxes"])
        zc = (spec["boxes"][0][4] + spec["boxes"][0][5]) / 2
        a0 = p(f1 + 0.05, 0, zc)
        a1 = p(f1 + 0.42, 0, zc)
        d.line([a0, a1], fill=MAGENTA, width=9)
        ang = math.atan2(a1[1] - a0[1], a1[0] - a0[0])
        for s in (0.5, -0.5):
            d.line([a1, (a1[0] - 40 * math.cos(ang + s), a1[1] - 40 * math.sin(ang + s))], fill=MAGENTA, width=9)

    path = os.path.join(OUT, "veh_%s_%s.png" % (name, dname))
    im.save(path)
    return path


def main():
    os.makedirs(OUT, exist_ok=True)
    meta = {}
    for name, spec in VEHICLES.items():
        for dname in spec["dirs"]:
            draw(name, spec, dname)
        meta[name] = {"tile": spec["tile"], "dirs": spec["dirs"], "canvas": CANVAS}
    with open(os.path.join(OUT, "vehicles.json"), "w") as f:
        json.dump(meta, f, indent=2)
    print("zapisano", ", ".join("%s(%d)" % (k, len(v["dirs"])) for k, v in meta.items()))


if __name__ == "__main__":
    main()
