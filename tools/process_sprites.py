#!/usr/bin/env python3
"""Surowe grafiki z Codexa -> sprite'y gry (public/assets/sprites).

Źródła (w tej kolejności):
  art/raw_iso/<nazwa>.png – rysowane na szablonie izometrii: przycinamy DOKŁADNIE do rombu szablonu
                            (art/templates/templates.json), więc podstawa trafia idealnie w kafel,
  art/raw/<nazwa>.png     – starsze grafiki: przycięcie do zawartości i skalowanie szerokością.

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
RAW_ISO = os.path.join(ROOT, "art", "raw_iso")
TEMPLATES = os.path.join(ROOT, "art", "templates", "templates.json")
OUT = os.path.join(ROOT, "public", "assets", "sprites")
TILE = 128  # szerokość kafla w pikselach atlasu (ART_SCALE = 2)
MAX_H = {1: 360, 2: 420, 3: 480, 4: 560}  # bezpiecznik rozmiaru atlasu
TREE_SCALE = 0.6


def breathing_scale(spec):
    """Budynki stref są pomniejszane wokół środka działki, żeby sąsiednie nie sklejały się "szyba w szybę".
    Wolne miejsce wypełnia podłoże działki rysowane przez grę (trawnik / kostka / beton)."""
    name = spec["name"]
    if not spec.get("plate", True):
        return 1.0
    if name[:3] in ("res", "com", "ind"):
        return 0.86 if spec.get("tall") else 0.8
    if name in ("park", "playground", "solar", "wind"):
        return 1.0
    return 0.92


def breathe(out, spec):
    k = breathing_scale(spec)
    if k >= 1.0:
        return out
    w, h = out.size
    dh = spec["size"] * TILE / 2  # wysokość rombu podstawy
    nw, nh = max(1, round(w * k)), max(1, round(h * k))
    small = out.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    # środek rombu podstawy zostaje w tym samym miejscu
    ox = round(w / 2 - nw / 2)
    oy = round((h - dh / 2) - (nh - dh * k / 2))
    canvas.alpha_composite(small, (ox, oy))
    return canvas


def clean_alpha(im):
    r, g, b, a = im.split()
    a = a.point(lambda v: 0 if v < 40 else (255 if v > 220 else v))
    return Image.merge("RGBA", (r, g, b, a))


def remove_guides(im):
    """Usuwa resztki magentowych linii szablonu (#FF00FF)."""
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a and r > 200 and b > 200 and g < 60:
                px[x, y] = (0, 0, 0, 0)
    return im


def template_for(spec):
    if not spec.get("plate", True):
        return "tree"
    if spec["size"] == 1 and spec.get("tall"):
        return "size1_tall"
    return "size%d" % spec["size"]


def process_iso(spec, path, templates):
    """Przycięcie według rombu szablonu: dół obrazu = dolny wierzchołek rombu, środek = środek rombu."""
    im = remove_guides(clean_alpha(Image.open(path).convert("RGBA")))
    m = templates[template_for(spec)]
    cw, ch = m["canvas"]
    kx = im.width / cw
    ky = im.height / ch
    if abs(kx - ky) > 0.02:
        return None  # inne proporcje płótna – geometria szablonu nie pasuje
    dw = m["diamondWidth"] * kx
    by = round(m["bottomY"] * ky)
    cx = im.width / 2
    bbox = im.getchannel("A").getbbox()
    if not bbox:
        return None
    # symetrycznie wokół środka rombu; obiekt może lekko wystawać poza romb (np. korona drzewa)
    limit = dw / 2 * (1.9 if not spec.get("plate", True) else 1.15)
    half = min(limit, max(dw / 2, cx - bbox[0], bbox[2] - cx))
    crop = im.crop((round(cx - half), bbox[1], round(cx + half), by))
    k = spec["size"] * TILE / dw
    if not spec.get("plate", True):
        k *= TREE_SCALE  # drzewo z szablonu jest duże względem rombu – zmniejszamy, by pasowało do domków
    return crop.resize((max(1, round(crop.width * k)), max(1, round(crop.height * k))), Image.LANCZOS)


def process(spec, templates=None):
    name = spec["name"]
    iso = os.path.join(RAW_ISO, name + ".png")
    if templates and os.path.exists(iso):
        out = process_iso(spec, iso, templates)
        if out is not None:
            out = breathe(out, spec)
            out.save(os.path.join(OUT, name + ".png"), optimize=True)
            print("  %-12s %dx%d  (szablon)" % (name, out.width, out.height))
            return True
        print("  %-12s szablon nie pasuje – używam art/raw" % name)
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
    out = breathe(out, spec)
    out.save(os.path.join(OUT, name + ".png"), optimize=True)
    print("  %-12s %dx%d" % (name, out.width, out.height))
    return True


def app_icon():
    """Ikony aplikacji (ekran początkowy iOS 180 px, PWA 192/512 px) z domku res1_a – z surowej grafiki dla ostrości."""
    src = os.path.join(RAW_ISO, "res1_a.png")
    if not os.path.exists(src):
        src = os.path.join(OUT, "res1_a.png")
    if not os.path.exists(src):
        return
    house = clean_alpha(Image.open(src).convert("RGBA"))
    house = remove_guides(house).crop(house.getchannel("A").getbbox())
    for size in (180, 192, 512):
        bg = Image.new("RGBA", (size, size), (120, 200, 95, 255))
        sky = Image.new("RGBA", (size, size // 2), (140, 205, 245, 255))
        bg.alpha_composite(sky, (0, 0))
        im = house.copy()
        im.thumbnail((int(size * 0.8), int(size * 0.8)), Image.LANCZOS)
        bg.alpha_composite(im, ((size - im.width) // 2, size - im.height - size // 12))
        bg.convert("RGB").save(os.path.join(ROOT, "public", "assets", "icon-%d.png" % size), optimize=True)
    print("  ikony aplikacji 180/192/512")


def main():
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(ROOT, "art", "sprites.json")) as f:
        sprites = json.load(f)["sprites"]
    templates = json.load(open(TEMPLATES)) if os.path.exists(TEMPLATES) else None
    only = set(sys.argv[1:])
    for s in sprites:
        if not only or s["name"] in only:
            process(s, templates)
    app_icon()


if __name__ == "__main__":
    main()
