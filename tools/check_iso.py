#!/usr/bin/env python3
"""Arkusz kontrolny izometrii: każdy sprite z nałożonym idealnym rombem podstawy 2:1 (czerwony)
i pionowymi krawędziami z narożników. Pozwala szybko wyłapać grafiki o złej perspektywie.

Użycie: python3 tools/check_iso.py [plik_wyjściowy.png]   (domyślnie art/iso_check.png)
"""
import json
import os
import sys

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRITES = os.path.join(ROOT, "public", "assets", "sprites")
TILE = 128


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "art", "iso_check.png")
    spec = json.load(open(os.path.join(ROOT, "art", "sprites.json")))["sprites"]
    cell = 300
    cols = 7
    rows = (len(spec) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cell, rows * cell), (70, 70, 70, 255))
    d = ImageDraw.Draw(sheet)
    for k, s in enumerate(spec):
        path = os.path.join(SPRITES, s["name"] + ".png")
        if not os.path.exists(path):
            continue
        im = Image.open(path).convert("RGBA")
        n = s["size"]
        sc = min((cell - 20) / im.width, (cell - 30) / im.height)
        im2 = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))))
        ox = (k % cols) * cell + (cell - im2.width) // 2
        oy = (k // cols) * cell + cell - 10 - im2.height
        sheet.alpha_composite(im2, (ox, oy))
        # romb podstawy: szerokość n kafli, wyśrodkowany, dół = dół obrazu
        w = n * TILE * sc
        h = w / 2
        cx = ox + im2.width / 2
        by = oy + im2.height
        pts = [(cx, by - h), (cx + w / 2, by - h / 2), (cx, by), (cx - w / 2, by - h / 2)]
        d.line(pts + [pts[0]], fill=(255, 0, 0, 255), width=2)
        for p in pts[1:]:
            d.line([p, (p[0], oy)], fill=(255, 80, 80, 120), width=1)
        d.text(((k % cols) * cell + 4, (k // cols) * cell + 4), s["name"], fill=(255, 255, 0, 255))
    sheet.save(out)
    print("zapisano", out)


if __name__ == "__main__":
    main()
