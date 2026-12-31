#!/usr/bin/env python3
"""Styl graficzny "Klasyczny" z OpenGFX (grafiki OpenTTD, GPL v2) -> public/assets/classic/.

Źródła (nie trzymamy ich w repozytorium):
  OpenGFX 8.0:        https://github.com/OpenTTD/OpenGFX (tag 8.0) – PNG i definicje sprite'ów (.pnml)
  OpenTTD town_land.h: https://github.com/OpenTTD/OpenTTD/blob/master/src/table/town_land.h
                       – jak złożyć dom z gruntu i budynku (przesunięcia)

Użycie:
  python3 tools/opengfx/build_style.py --opengfx ŚCIEŻKA/OpenGFX-8.0 --town-land ŚCIEŻKA/town_land.h \
      [--esrgan ŚCIEŻKA/realesrgan-ncnn-vulkan-macos]   # katalog z programem i models (bez niego: xbr)

Powiększanie x2 jest mieszane (upscale.py): duże budynki i pojazdy – Real-ESRGAN anime, kamienice i wieżowce –
Real-ESRGAN animevideo, małe domy i drzewa – xBR, trawa – podwojone piksele (bez szwów między polami).

Wynik: PNG o tych samych nazwach co grafiki gry (public/assets/sprites), skalowane x2 bez wygładzania,
manifest.json (lista) i meta.json (pas startowy, pociąg, kominy). Czego tu nie ma, gra bierze ze stylu domyślnego.
"""
import argparse
import json
import os
import shutil
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compose  # noqa: E402
import houses  # noqa: E402
from pnml import Pnml  # noqa: E402
from upscale import upscale2  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "public", "assets", "classic")

CONCRETE = 1420
APRON = 2634

# ---------- przepisy ----------
# Dom z OpenTTD: ("house", id_domu, wariant_koloru). Warstwy: (sprite, kafel_x, kafel_y, dx, dy).
ZONES = {
    "res1_a": ("house", 24, 0),
    "res1_b": ("house", 24, 2),
    "res1_c": ("house", 26, 1),
    "res1_d": ("house", 26, 2),
    "res1_e": ("house", 25, 0),
    "res1_f": ("house", 6, 0),
    "res2_a": ("house", 27, 0),
    "res2_b": ("house", 27, 2),
    "res2_c": ("house", 2, 0),
    "res2_d": ("house", 29, 0),
    "res2_e": ("house", 29, 2),
    "res3_a": ("house", 0, 0),
    "res3_b": ("house", 1, 0),
    "res3_c": ("house", 28, 2),
    "res3_d": ("house", 4, 0),
    "com1_a": ("house", 14, 0),
    "com1_b": ("house", 13, 0),
    "com1_c": ("house", 39, 0),
    "com1_d": ("house", 31, 0),
    "com2_a": ("house", 15, 0),
    "com2_b": ("house", 16, 0),
    "com2_c": ("house", 19, 0),
    "com2_d": ("house", 1, 2),
    "com3_a": ("house", 17, 0),
    "com3_b": ("house", 28, 0),
    "com3_c": ("house", 30, 0),
    "com3_d": ("house", 36, 0),
    "ind1_a": ("layers", 1, [(CONCRETE, 0, 0, 0, 0), (2063, 0, 0, 0, 0)]),
    "ind1_b": ("layers", 1, [(CONCRETE, 0, 0, 0, 0), (2066, 0, 0, 0, 0)]),
    "ind1_c": ("house", 18, 0),
    "ind1_d": ("layers", 1, [(CONCRETE, 0, 0, 0, 0), (2069, 0, 0, 0, 0)]),
    "ind2_a": ("layers", 1, [(CONCRETE, 0, 0, 0, 0), (2152, 0, 0, 0, 0)]),
    "ind2_b": ("layers", 1, [(CONCRETE, 0, 0, 0, 0), (2190, 0, 0, 0, 0)]),
    "ind2_c": ("layers", 1, [(CONCRETE, 0, 0, 0, 0), (2151, 0, 0, 0, 0)]),
    "ind2_d": ("layers", 1, [(CONCRETE, 0, 0, 0, 0), (2171, 0, 0, 0, 0)]),
    "ind3_a": ("layers", 1, [(CONCRETE, 0, 0, 0, 0), (2050, 0, 0, 0, 0)], [2050]),
    "ind3_b": ("layers", 1, [(CONCRETE, 0, 0, 0, 0), (2169, 0, 0, 0, 0)], [2169]),
    "ind3_c": ("layers", 1, [(CONCRETE, 0, 0, 0, 0), (2193, 0, 0, 0, 0)], [2193]),
}


def lot(n, ground=CONCRETE):
    return [(ground, x, y, 0, 0) for y in range(n) for x in range(n)]


BUILDINGS = {
    "park": ("house", 11, 0),
    "playground": ("layers", 2, "PLAYGROUND"),
    "station": ("layers", 1, [(APRON, 0, 0, 0, 0), (1073, 0, 0, 0, 0)]),
    # elektrownia 3x3: chłodnie z tyłu, budynek z kominem, transformatory
    "coal_plant": ("layers", 3, lot(3) + [
        (2047, 0, 0, 0, 0), (2046, 1, 0, 0, 0), (2054, 2, 0, 0, 0),
        (2050, 0, 1, 0, 0), (2049, 1, 1, 0, 0), (2053, 2, 1, 0, 0),
        (2052, 1, 2, 0, 0),
    ], [2050]),
    # lotnisko 4x4: pas startowy wzdłuż przedniej-lewej krawędzi (rząd y=3), pusty
    "airport": ("layers", 4, lot(4, APRON) + [
        (2649, 0, 3, 0, 0), (2645, 1, 3, 0, 0), (2646, 2, 3, 0, 0), (2649, 3, 3, 0, 0),
        (2651, 3, 0, 0, 0), (2650, 1, 0, 0, 0), (2653, 0, 1, 0, 0), (2655, 2, 1, 0, 0),
    ]),
    # trawa (płaski kafel terenu OpenGFX) – trzy nazwy wariantów trawy w grze
    "grass_0": ("layers", 1, [(3981, 0, 0, 0, 0)]),
    "grass_1": ("layers", 1, [(3981, 0, 0, 0, 0)]),
    "grass_2": ("layers", 1, [(3981, 0, 0, 0, 0)]),
    # drzewa: kilka drzew na polu, jak w OpenTTD
    "tree_a": ("layers", 1, [(1607, 0, 0, 4, 4), (1606, 0, 0, 11, 5), (1607, 0, 0, 6, 11)]),
    "tree_b": ("layers", 1, [(1593, 0, 0, 4, 5), (1592, 0, 0, 11, 4), (1593, 0, 0, 8, 11)]),
    "tree_c": ("layers", 1, [(1579, 0, 0, 5, 4), (1580, 0, 0, 11, 7), (1579, 0, 0, 5, 11)]),
}

# Pojazdy: kierunki n, ne, e, se, s = widoki OpenTTD 0..4
VEHICLES = {
    "plane": {"n": 3749, "ne": 3750, "e": 3751, "se": 3752, "s": 3753},  # Darwin 300
    "ship": {"n": 3685, "ne": 3686, "e": 3687, "se": 3688, "s": 3689},  # prom pasażerski
    "loco": {"ne": 2942, "se": 2944},  # SH 125
    "wagon": {"se": 2736},  # wagon pasażerski
}

META = {
    "runway": {"off": 3.5, "from": 0.15, "to": 3.85},
    "trainSpacing": 0.5,
    "trainCars": 6,
    "planeScale": 1.0,
}


# ---------- woda i brzegi (OpenGFX: rzeki z extra-plus-rivers.pnml) ----------
# Nasze kawałki brzegu (src/render/renderer.js terrainNames): shore_e<k> – ląd przy krawędzi k,
# shore_i<k> – zatoczka (ląd przy krawędziach k i k+1), shore_o<k> – cypelek (ląd tylko po przekątnej).
# Krawędzie k w widoku: 0 = prawa-górna (NE w OpenTTD), 1 = prawa-dolna (SE), 2 = lewa-dolna (SW), 3 = lewa-górna (NW).
WF = "sprites/png/terrain/waterfeatures/"
BANKS = ["riverbank_temperate_ne", "riverbank_temperate_se", "riverbank_temperate_sw", "riverbank_temperate_nw"]
# narożnik między krawędzią k i k+1: 0 = prawy wierzchołek, 1 = dolny, 2 = lewy, 3 = górny
CORNER_VERTEX = [(64, 15), (32, 31), (0, 15), (32, 0)]


def flat_tile(file):
    return {"file": WF + file + ".gimp.png", "x": 1, "y": 1, "w": 64, "h": 31, "xoff": -31, "yoff": 0}


def water_sprites(gfx):
    """Obrazy 1x (64x32) dla wody i brzegów stylu klasycznego."""
    def tile(spr):
        return compose.fill_bottom_row(compose.building(gfx, {1: spr}, 1, [(1, 0, 0, 0, 0)], scale=1))

    out = {}
    water = tile(flat_tile("river_water"))
    out["water_0"] = water
    out["water_1"] = water
    for k, bank in enumerate(BANKS):
        out["shore_e%d" % k] = tile(flat_tile(bank))
    # narożniki: z kafla "małych narożników" kanału zostawiamy tylko kawałek przy danym wierzchołku
    corners = tile(flat_tile("canaldike_temperate_smallcorners"))
    for k, (vx, vy) in enumerate(CORNER_VERTEX):
        piece = corners.copy()
        px = piece.load()
        for y in range(piece.height):
            for x in range(piece.width):
                # współrzędne w rombie (wierzchołek górny kafla na y=H-32)
                ty = y - (piece.height - 32)
                near = min(range(4), key=lambda j: (x - CORNER_VERTEX[j][0]) ** 2 + ((ty - CORNER_VERTEX[j][1]) * 2) ** 2)
                if near != k:
                    px[x, y] = (0, 0, 0, 0)
        out["shore_o%d" % k] = piece
        out["shore_i%d" % k] = piece  # zatoczkę tworzą dwie skarpy; narożnik domyka styk
    return out


# ---------- drogi, tory, przejazdy, mosty ----------
# Maska połączeń w widoku (jak road_<m>/rail_<m> w grze): N=1 (prawa-górna krawędź), E=2 (prawa-dolna),
# S=4 (lewa-dolna), W=8 (lewa-górna). Kawałki rozpoznane na powiększonych płytkach OpenGFX.
ROAD_CITY = {  # drogi miejskie (z chodnikiem), 1313-1323
    0: 1313, 1: 1314, 2: 1313, 3: 1322, 4: 1314, 5: 1314, 6: 1323, 7: 1319,
    8: 1313, 9: 1321, 10: 1313, 11: 1316, 12: 1320, 13: 1317, 14: 1318, 15: 1315,
}
# nakładki torów bez gruntu (1005-1010): X = "/", Y = "\", łuki przy wierzchołkach
TRACK = {"x": 1005, "y": 1006, "upper": 1007, "lower": 1008, "right": 1009, "left": 1010}
CROSSING = {10: 1374, 5: 1375}  # przejazd miejski (z chodnikiem): klucz = maska drogi (1374: droga W-E, tory N-S)


def rail_tracks(m):
    n, e, s, w = m & 1, m & 2, m & 4, m & 8
    out = []
    if n and s:
        out.append("x")
    if w and e:
        out.append("y")
    if not (n and s and w and e):
        for (a, b), t in (((w, n), "upper"), ((s, e), "lower"), ((n, e), "right"), ((w, s), "left")):
            if a and b:
                out.append(t)
    if not out:  # ślepy koniec / pojedynczy kawałek: prosty tor w osi połączenia
        out.append("y" if (w or e) else "x")
    return out


def band_mask(size, along_b, w=0.4, extra_h=0):
    """Maska pasa mostu (jak paintBridgeDeck w grze): a albo b w [0.5-w, 0.5+w]."""
    from PIL import ImageDraw

    W, H = size
    pt = lambda a, b: (W / 2 + (a - b) * W / 2, (a + b) * (H - extra_h) / 2)
    poly = ([pt(0.5 - w, 0), pt(0.5 + w, 0), pt(0.5 + w, 1), pt(0.5 - w, 1)] if along_b
            else [pt(0, 0.5 - w), pt(1, 0.5 - w), pt(1, 0.5 + w), pt(0, 0.5 + w)])
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).polygon(poly, fill=255)
    return m


def net_sprites(gfx, sprites):
    """Obrazy 1x: road_<m>, rail_<m>, xing_<m>, bridge_road_a/b, bridge_deck_a/b."""
    tile = lambda layers: compose.fill_bottom_row(compose.building(gfx, sprites, 1, layers, scale=1))
    out = {}
    for m in range(16):
        out["road_%d" % m] = tile([(ROAD_CITY[m], 0, 0, 0, 0)])
        out["rail_%d" % m] = compose.building(gfx, sprites, 1, [(TRACK[t], 0, 0, 0, 0) for t in rail_tracks(m)], scale=1)
    for m, sid in CROSSING.items():
        out["xing_%d" % m] = tile([(sid, 0, 0, 0, 0)])
    for axis, road in (("a", 1313), ("b", 1314)):
        along_b = axis == "b"
        r = tile([(road, 0, 0, 0, 0)])
        r.putalpha(Image.composite(r.getchannel("A"), Image.new("L", r.size, 0), band_mask(r.size, along_b, 0.33)))
        out["bridge_road_" + axis] = r
        # pomost: beton z płyty lotniska w pasie, pod spodem cień na wodzie (8 px niżej)
        deck = Image.new("RGBA", (64, 40), (0, 0, 0, 0))
        conc = tile([(APRON, 0, 0, 0, 0)])
        shadow = Image.new("RGBA", conc.size, (11, 40, 70, 90))
        shadow.putalpha(band_mask(conc.size, along_b, 0.4).point(lambda v: v * 90 // 255))
        deck.alpha_composite(shadow, (0, 5))
        top = conc.copy()
        top.putalpha(band_mask(conc.size, along_b, 0.4))
        deck.alpha_composite(top, (0, 0))
        out["bridge_deck_" + axis] = deck
    return out


def method_for(name):
    """Sposób powiększania grafiki (porównanie metod: README, sekcja Styl Klasyczny)."""
    if name.startswith(("grass_", "water_", "shore_", "road_", "rail_", "xing_", "bridge_")):
        return "nearest"
    if name.startswith("veh_") or name in ("airport", "coal_plant"):
        return "esr_anime"
    if name[:4] in ("res3", "com2", "com3"):
        return "esr_video"
    return "xbr"  # małe domy, przemysł, drzewa, park, dworzec


def house_layers(tiles, hid, variant):
    e = houses.finished(tiles, hid, variant)
    layers = []
    if isinstance(e["ground"], int):
        layers.append((e["ground"], 0, 0, 0, 0))
    if isinstance(e["bld"], int):
        layers.append((e["bld"], 0, 0, e["dx"], e["dy"]))
    return layers


def resolve(recipe, tiles):
    kind = recipe[0]
    if kind == "house":
        return 1, house_layers(tiles, recipe[1], recipe[2]), []
    n, layers = recipe[1], recipe[2]
    if layers == "PLAYGROUND":
        layers = [(t[0], x, y, t[3], t[4]) for (x, y), hid in (((0, 0), 11), ((1, 0), 12), ((0, 1), 12), ((1, 1), 10))
                  for t in house_layers(tiles, hid, 0)]
    return n, layers, recipe[3] if len(recipe) > 3 else []


def chimney_tops(gfx, sprites, n, layers, chimney_ids, image):
    """Wylot komina: najwyższy nieprzezroczysty piksel warstwy-komina, jako ułamek obrazka."""
    out = []
    for sid, tx, ty, dx, dy in layers:
        if sid not in chimney_ids:
            continue
        spr = sprites[sid]
        im = compose.cut(gfx, spr)
        a = im.getchannel("A")
        best = None
        for y in range(im.height):
            row = [x for x in range(im.width) if a.getpixel((x, y)) > 128]
            if row:
                best = (sum(row) / len(row), y)
                break
        if not best:
            continue
        # pozycja w obrazku 1x (jak compose.building), potem ułamki
        top = min(min((sprites[s]["yoff"] + (a2 + b2) * 16 + compose.remap(d1, d2)[1]) for s, a2, b2, d1, d2 in layers if sprites.get(s)), 0)
        H = n * 32 - top
        ox = n * 32 - 1 + (tx - ty) * 32 + compose.remap(dx, dy)[0] + spr["xoff"] + best[0]
        oy = (H - n * 32) + (tx + ty) * 16 + compose.remap(dx, dy)[1] + spr["yoff"] + best[1] + 2
        out.append([round(ox / (n * 64), 3), round(oy / H, 3)])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--opengfx", required=True)
    ap.add_argument("--town-land", required=True)
    ap.add_argument("--esrgan", default=None, help="katalog realesrgan-ncnn-vulkan (z podkatalogiem models)")
    args = ap.parse_args()
    if not args.esrgan:
        print("uwaga: bez --esrgan duże budynki i pojazdy będą powiększone filtrem xbr")
    gfx = args.opengfx
    sprites = Pnml(gfx).sprites
    tiles, _ = houses.parse(args.town_land)
    os.makedirs(OUT, exist_ok=True)
    names = []
    smoke = {}
    for name, recipe in list(ZONES.items()) + list(BUILDINGS.items()):
        n, layers, chim = resolve(recipe, tiles)
        im = compose.building(gfx, sprites, n, layers, scale=1)
        if im is None:
            print("  pomijam", name)
            continue
        if name.startswith("grass_"):
            im = compose.fill_bottom_row(im)
        im = upscale2(im, method_for(name), args.esrgan, soft_edges=True)
        if name.startswith("grass_"):
            im = compose.bleed(im)
        im.save(os.path.join(OUT, name + ".png"), optimize=True)
        names.append(name)
        if chim:
            smoke[name] = chimney_tops(gfx, sprites, n, layers, chim, im)
        print("  %-11s %dx%d  %s" % (name, im.width, im.height, method_for(name)))
    for name, im in water_sprites(gfx).items():
        im = compose.bleed(upscale2(im, "nearest"))
        im.save(os.path.join(OUT, name + ".png"), optimize=True)
        names.append(name)
    for name, im in net_sprites(gfx, sprites).items():
        im = upscale2(im, "nearest")
        if name.startswith(("road_", "xing_")):
            im = compose.bleed(im, 1)
        im.save(os.path.join(OUT, name + ".png"), optimize=True)
        names.append(name)
    for kind, dirs in VEHICLES.items():
        for d, sid in dirs.items():
            name = "veh_%s_%s" % (kind, d)
            im = compose.vehicle(gfx, sprites[sid], scale=1, center_on_body=(kind == "ship"))
            im = upscale2(im, method_for(name), args.esrgan, soft_edges=True)
            im.save(os.path.join(OUT, name + ".png"), optimize=True)
            names.append(name)
    meta = dict(META, smoke=smoke)
    json.dump({"sprites": sorted(names)}, open(os.path.join(OUT, "manifest.json"), "w"))
    json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"), indent=1)
    # licencja i autorzy OpenGFX
    shutil.copy(os.path.join(gfx, "LICENSE"), os.path.join(OUT, "LICENSE-OpenGFX-GPLv2.txt"))
    authors = os.path.join(gfx, "docs", "authoroverview.csv")
    if os.path.exists(authors):
        shutil.copy(authors, os.path.join(OUT, "OpenGFX-authors.csv"))
    print("zapisano %d grafik do %s" % (len(names), OUT))


if __name__ == "__main__":
    main()
