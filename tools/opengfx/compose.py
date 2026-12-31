"""Składanie sprite'ów OpenGFX w obrazki dla gry.

Budynki: płótno szerokości n*64 (n = rozmiar działki), dół = dolny wierzchołek rombu działki
(tak jak w grze: public/assets/sprites, potem x2 -> 128 px na pole).
Warstwa = (id_sprite'a, kafel_x, kafel_y, dx, dy) – kafel w układzie działki, dx/dy w jednostkach OpenTTD (16 na pole).
Pojazdy: punkt pojazdu w środku płótna.
"""
import os

from PIL import Image

_cache = {}


def sheet(root, path):
    if path not in _cache:
        im = Image.open(os.path.join(root, path))
        if im.mode == "P":
            # maska z samych indeksów palety (indeks 0 = przezroczysty), nie z jasności koloru
            mask = Image.frombytes("L", im.size, im.tobytes()).point(lambda v: 0 if v == 0 else 255)
            rgba = im.convert("RGBA")
            rgba.putalpha(mask)
        else:
            rgba = im.convert("RGBA")
        _cache[path] = rgba
    return _cache[path]


def cut(root, spr):
    im = sheet(root, spr["file"])
    return im.crop((spr["x"], spr["y"], spr["x"] + spr["w"], spr["y"] + spr["h"]))


def remap(dx, dy, dz=0):
    """Jednostki świata OpenTTD -> piksele ekranu (oś x OpenTTD w lewo-dół, y w prawo-dół)."""
    return (dy - dx) * 2, dx + dy - dz


def building(root, sprites, n, layers, scale=2):
    """layers: [(id, tx, ty, dx, dy)] -> obraz RGBA szer. n*64*scale, dół = dolny wierzchołek działki."""
    placed = []
    for sid, tx, ty, dx, dy in layers:
        spr = sprites.get(sid)
        if not spr:
            continue
        # górny wierzchołek kafla (tx, ty) względem górnego wierzchołka działki; x OpenTTD = nasze ty
        ox = (tx - ty) * 32
        oy = (tx + ty) * 16
        rx, ry = remap(dx, dy)
        placed.append((cut(root, spr), ox + rx + spr["xoff"], oy + ry + spr["yoff"]))
    if not placed:
        return None
    top = min(y for _, _, y in placed)
    W = n * 64
    diamond_h = n * 32
    H = max(diamond_h, diamond_h - top) if top < 0 else diamond_h
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    origin_x = W // 2
    origin_y = H - diamond_h  # górny wierzchołek działki
    for im, x, y in placed:
        canvas.alpha_composite(im, (origin_x + x, origin_y + y)) if origin_x + x >= 0 and origin_y + y >= 0 else _paste(canvas, im, origin_x + x, origin_y + y)
    return canvas.resize((W * scale, H * scale), Image.NEAREST)


def _paste(canvas, im, x, y):
    # alpha_composite nie przyjmuje ujemnych pozycji – przycinamy ręcznie
    sx, sy = max(0, -x), max(0, -y)
    part = im.crop((sx, sy, im.width, im.height))
    canvas.alpha_composite(part, (max(0, x), max(0, y)))


def vehicle(root, spr, scale=2, center_on_body=False):
    """Sprite pojazdu -> płótno z punktem pojazdu w środku.
    center_on_body: środek = środek obrazka pojazdu (statki OpenTTD mają punkt przy dziobie)."""
    im = cut(root, spr)
    if center_on_body:
        spr = dict(spr, xoff=-(spr["w"] // 2), yoff=-(spr["h"] // 2))
    ex = max(abs(spr["xoff"]), abs(spr["xoff"] + spr["w"])) + 1
    ey = max(abs(spr["yoff"]), abs(spr["yoff"] + spr["h"])) + 1
    e = max(ex, ey)
    canvas = Image.new("RGBA", (2 * e, 2 * e), (0, 0, 0, 0))
    canvas.alpha_composite(im, (e + spr["xoff"], e + spr["yoff"]))
    return canvas.resize((canvas.width * scale, canvas.height * scale), Image.NEAREST)
