#!/usr/bin/env python3
"""Surowe grafiki z Codexa (art/raw) -> sprite'y gry (public/assets/sprites).

- czyści półprzezroczyste "brudy" alfy i przycina do zawartości,
- skaluje do szerokości N*128 px (N = rozmiar podstawy; 128 px = kafel w 2x),
- dół obrazu = dolny wierzchołek rombu podstawy (tak zakłada renderer),
- drzewa (plate=false) ustawia pniem na środku kafla.
Dodatkowo tworzy ikonę aplikacji public/assets/icon-180.png.

Użycie: python3 tools/process_sprites.py [nazwa ...]
"""
import json
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "art", "raw")
OUT = os.path.join(ROOT, "public", "assets", "sprites")
TILE = 128  # szerokość kafla w pikselach atlasu (ART_SCALE = 2)
MAX_H = {1: 360, 2: 420, 3: 480, 4: 560}  # bezpiecznik rozmiaru atlasu


def clean_alpha(im):
    r, g, b, a = im.split()
    a = a.point(lambda v: 0 if v < 40 else (255 if v > 220 else v))
    return Image.merge("RGBA", (r, g, b, a))


def process(spec):
    name = spec["name"]
    src = os.path.join(RAW, name + ".png")
    if not os.path.exists(src):
        print("  brak", name)
        return False
    im = clean_alpha(Image.open(src).convert("RGBA"))
    im = im.crop(im.getchannel("A").getbbox())
    n = spec["size"]
    if spec.get("plate", True):
        w = n * TILE
        h = max(1, round(im.height * w / im.width))
        if h > MAX_H[n]:
            h = MAX_H[n]
            w2 = round(im.width * h / im.height)
            scaled = im.resize((w2, h), Image.LANCZOS)
            out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            out.alpha_composite(scaled, ((w - w2) // 2, 0))
        else:
            out = im.resize((w, h), Image.LANCZOS)
    else:
        # drzewo: ok. 80% szerokości kafla, pień na środku rombu
        tw = round(TILE * (0.9 if name == "tree_c" else 0.78))
        th = round(im.height * tw / im.width)
        tree = im.resize((tw, th), Image.LANCZOS)
        base = 26  # odległość środka kafla od dołu obrazu (32 px) minus trochę na cień pnia
        out = Image.new("RGBA", (TILE, th + base), (0, 0, 0, 0))
        out.alpha_composite(tree, ((TILE - tw) // 2, 0))
    out.save(os.path.join(OUT, name + ".png"), optimize=True)
    print("  %-12s %dx%d" % (name, out.width, out.height))
    return True


def app_icon():
    house = os.path.join(OUT, "res1_a.png")
    if not os.path.exists(house):
        return
    size = 180
    bg = Image.new("RGBA", (size, size), (120, 200, 95, 255))
    sky = Image.new("RGBA", (size, size // 2), (140, 205, 245, 255))
    bg.alpha_composite(sky, (0, 0))
    im = Image.open(house).convert("RGBA")
    im.thumbnail((150, 150), Image.LANCZOS)
    bg.alpha_composite(im, ((size - im.width) // 2, size - im.height - 12))
    bg.convert("RGB").save(os.path.join(ROOT, "public", "assets", "icon-180.png"), optimize=True)
    print("  ikona aplikacji")


def main():
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(ROOT, "art", "sprites.json")) as f:
        sprites = json.load(f)["sprites"]
    only = set(sys.argv[1:])
    for s in sprites:
        if not only or s["name"] in only:
            process(s)
    app_icon()


if __name__ == "__main__":
    main()
