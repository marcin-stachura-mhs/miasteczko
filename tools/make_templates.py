#!/usr/bin/env python3
"""Szablony izometrii 2:1 dla Codexa (art/templates).

Każdy szablon to przezroczyste płótno z magentowymi (#FF00FF) liniami:
  - romb podstawy (dokładnie 2:1, szerokość = 2 x wysokość),
  - pionowe krawędzie z narożników rombu,
  - "pudełko" pokazujące kąty ścian i dachu (krawędzie poziome biegną 2 px w bok na 1 px w górę),
  - cienkie linie pomocnicze pod kątem 26,565° w obu kierunkach.
Geometria trafia do art/templates/templates.json – process_sprites.py przycina obraz dokładnie do rombu.
"""
import json
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "art", "templates")
MAGENTA = (255, 0, 255, 255)
LIGHT = (255, 0, 255, 90)

# nazwa: (szerokość płótna, wysokość płótna, szerokość rombu, y dolnego wierzchołka, wysokość pudełka)
TEMPLATES = {
    "size1": (1024, 1024, 760, 990, 300),
    "size1_tall": (1024, 1536, 640, 1500, 900),
    "size2": (1024, 1024, 900, 1000, 260),
    "size3": (1024, 1024, 960, 1005, 220),
    "size4": (1024, 1024, 980, 1010, 140),
    "tree": (1024, 1024, 520, 960, 0),
}


def draw_template(name, cw, ch, dw, by, box_h):
    im = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx = cw // 2
    dh = dw // 2
    top = (cx, by - dh)
    right = (cx + dw // 2, by - dh // 2)
    bottom = (cx, by)
    left = (cx - dw // 2, by - dh // 2)

    # linie pomocnicze 26,565° (nachylenie 1:2) w obu kierunkach
    step = 80
    for k in range(-ch * 2, cw * 2, step):
        d.line([(k, ch), (k + 2 * ch, 0)], fill=LIGHT, width=1)
        d.line([(k, 0), (k + 2 * ch, ch)], fill=LIGHT, width=1)

    if box_h:
        # pudełko o wysokości box_h nad rombem
        up = lambda p: (p[0], p[1] - box_h)
        for p in (left, bottom, right, top):
            d.line([p, up(p)], fill=MAGENTA, width=3)
        d.line([up(left), up(top), up(right), up(bottom), up(left)], fill=MAGENTA, width=3)
    else:
        # drzewo: tylko pionowa oś pnia ze środka rombu
        c = (cx, by - dh // 2)
        d.line([c, (cx, 40)], fill=MAGENTA, width=3)

    d.line([left, top, right, bottom, left], fill=MAGENTA, width=5)
    im.save(os.path.join(OUT, name + ".png"))
    return {"canvas": [cw, ch], "diamondWidth": dw, "bottomY": by, "boxHeight": box_h}


def main():
    os.makedirs(OUT, exist_ok=True)
    meta = {name: draw_template(name, *args) for name, args in TEMPLATES.items()}
    with open(os.path.join(OUT, "templates.json"), "w") as f:
        json.dump(meta, f, indent=2)
    print("zapisano", ", ".join(meta))


if __name__ == "__main__":
    main()
