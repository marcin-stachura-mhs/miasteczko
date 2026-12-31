"""Domy z OpenTTD (src/table/town_land.h): jak złożyć dom z gruntu i budynku.

_town_draw_tile_data: 16 wpisów na dom (4 warianty kolorów x 4 etapy budowy), wpis:
  M(grunt, paleta, budynek, paleta, dx, dy, sx, sy, sz, ...) – dx, dy = przesunięcie budynku w jednostkach
  świata OpenTTD (16 na pole).
_original_house_specs: populacja, nazwa, rozmiar (BuildingFlag::Size1x1...), strefy klimatu.
"""
import re

SYMBOLS = {
    "SPR_FLAT_BARE_LAND": None,  # goły grunt -> w grze pod domem jest nasza działka
    "SPR_FLAT_GRASS_TILE": 3981,
    "SPR_CONCRETE_GROUND": 1420,
}


def _num(tok):
    tok = tok.strip()
    if tok.startswith("0x"):
        return int(tok, 16)
    if re.match(r"^-?\d+$", tok):
        return int(tok)
    return SYMBOLS.get(tok, "?" + tok)


def parse(path):
    src = open(path, encoding="utf-8").read()
    start = src.index("_town_draw_tile_data[] = {")
    end = src.index("};", start)
    tiles = []
    for m in re.finditer(r"^\s*M\(([^)]*)\)", src[start:end], flags=re.M):
        a = [x.strip() for x in m.group(1).split(",")]
        tiles.append({"ground": _num(a[0]), "gpal": a[1], "bld": _num(a[2]), "bpal": a[3], "dx": int(a[4]), "dy": int(a[5]), "sz": int(a[8])})

    s2 = src.index("_original_house_specs[] = {")
    e2 = src.index("};", s2)
    specs = []
    for m in re.finditer(r"MS\((.*?)\),\s*//\s*([0-9A-Fa-f]+)", src[s2:e2], flags=re.S):
        body = m.group(1)
        head = [x.strip() for x in body.split(",")]
        name = next((h for h in head if h.startswith("STR_TOWN_BUILDING_NAME_")), "?")
        size = re.search(r"BuildingFlag::(Size\w+)", body)
        specs.append({
            "id": int(m.group(2), 16),
            "pop": int(head[2]),
            "name": name.replace("STR_TOWN_BUILDING_NAME_", ""),
            "size": size.group(1) if size else "?",
            "temperate": "ClimateTemperate" in body,
        })
    return tiles, specs


def finished(tiles, house, variant=0):
    """Wpis gotowego domu (etap 3) dla wariantu koloru 0..3."""
    return tiles[house * 16 + variant * 4 + 3]
