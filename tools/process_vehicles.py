#!/usr/bin/env python3
"""Pojazdy z Codexa (art/raw_vehicles/<pojazd>_<kierunek>.png) -> public/assets/sprites/veh_<pojazd>_<kierunek>.png.

Szablony (tools/make_vehicle_templates.py) mają środek pojazdu w środku płótna 1024x1024, a romb kafla
o szerokości `tile` px. Tu: usunięcie resztek magenty, skala do 128 px na kafel (ART_SCALE = 2) i przycięcie
SYMETRYCZNIE wokół środka – gra rysuje sprite środkiem w punkcie pojazdu (src/render/vehicles.js).

Użycie: python3 tools/process_vehicles.py [plane ship ...]
"""
import json
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from process_sprites import clean_alpha, remove_guides  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "art", "raw_vehicles")
META = os.path.join(ROOT, "art", "templates", "vehicles.json")
OUT = os.path.join(ROOT, "public", "assets", "sprites")
TILE = 128


def process(name, d, tile):
    src = os.path.join(RAW, "%s_%s.png" % (name, d))
    if not os.path.exists(src):
        print("  brak", name, d)
        return
    im = Image.open(src).convert("RGBA")
    if im.size != (1024, 1024):
        print("  %s_%s: płótno %s zamiast 1024x1024 – pomijam" % (name, d, im.size))
        return
    im = clean_alpha(remove_guides(im))
    k = TILE / tile
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    bbox = im.getchannel("A").getbbox()
    if not bbox:
        print("  %s_%s: pusty obraz" % (name, d))
        return
    cx, cy = im.width / 2, im.height / 2
    ext = max(cx - bbox[0], bbox[2] - cx, cy - bbox[1], bbox[3] - cy) + 2
    box = (round(cx - ext), round(cy - ext), round(cx + ext), round(cy + ext))
    out = im.crop(box)
    out.save(os.path.join(OUT, "veh_%s_%s.png" % (name, d)), optimize=True)
    print("  veh_%s_%-3s %dx%d" % (name, d, out.width, out.height))


def main():
    meta = json.load(open(META))
    only = set(sys.argv[1:])
    for name, m in meta.items():
        if only and name not in only:
            continue
        for d in m["dirs"]:
            process(name, d, m["tile"])


if __name__ == "__main__":
    main()
