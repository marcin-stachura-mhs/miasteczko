#!/usr/bin/env python3
"""Generuje surowe grafiki przez Codex CLI (wbudowane generowanie obrazów).

Użycie:
  python3 tools/codex_gen.py res1_a res1_b ...      # nowe grafiki wg art/sprites.json
  python3 tools/codex_gen.py --all                   # wszystkie brakujące w art/raw
  python3 tools/codex_gen.py --fix res1_a "dach ma być niebieski"
      # poprawka istniejącej grafiki: Codex dostaje obecny plik art/raw/res1_a.png jako referencję

  python3 tools/codex_gen.py --iso-missing         # dogeneruj wszystko, czego brak w art/raw_iso
  python3 tools/codex_gen.py --iso res1_a ...      # rysowanie NA szablonie izometrii (art/templates)
      # Codex dostaje: szablon z liniami perspektywy + obecną grafikę (art/raw) jako wzór treści.
      # Wynik trafia do art/raw_iso/<nazwa>.png (process_sprites.py woli raw_iso od raw).

Zawsze dołączany jest art/reference/style_ref.png jako wzorzec stylu (poza trybem --iso).
"""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, "art")
RAW = os.path.join(ART, "raw")
RAW_ISO = os.path.join(ART, "raw_iso")
TEMPLATES = os.path.join(ART, "templates")
STYLE_REF = os.path.join(ART, "reference", "style_ref.png")


def load_spec():
    with open(os.path.join(ART, "sprites.json")) as f:
        return json.load(f)


def sprite_line(s, spec):
    n = s["size"]
    plate = s.get("plate", True)
    lot = (f"Ground lot: {n}x{n} tiles. {spec['plateRule']}" if plate
           else "No ground lot at all: the object stands directly on the ground, only the object itself is visible.")
    return f"- {s['name']}.png — {s['desc']}. {lot}"


def template_for(s):
    if not s.get("plate", True):
        return "tree"
    if s["size"] == 1 and s.get("tall"):
        return "size1_tall"
    return "size%d" % s["size"]


ISO_RULES = """GEOMETRY – the most important part, follow it exactly:
- Strict 2:1 dimetric isometric projection, orthographic: NO perspective, NO vanishing points, parallel edges stay parallel, every vertical edge is perfectly vertical.
- The thick magenta diamond in the first image is the exact footprint of the object. Its ground lot fills that diamond exactly: the lot's left, right, top and bottom corners lie on the diamond's corners. The lot is perfectly flat with no thickness.
- Walls rise vertically along the magenta vertical lines. All horizontal edges (walls, roof eaves, ridges, windows, doors, fences) follow the thin magenta guide lines: slope 1:2 (26.565 degrees), in both directions. The left and the right wall are seen at exactly the same angle – the camera looks along the diagonal of the diamond.
- The thin magenta box shows how a box of that height looks in this projection; the object may be lower or taller than the box.
- Keep the canvas size and the position/scale of the diamond unchanged.
- Small buildings occupy about 65-75% of the lot; the rest of the lot (garden, pavement, yard) stays visible around them, so neighbouring buildings never touch. Only tall towers and big plants may fill the lot.
OUTPUT: remove every magenta line from the result, fully transparent background (real alpha), nothing outside the object."""


def generate_iso(names, workers=4):
    """Każda grafika to osobne wywołanie Codexa; kilka naraz w wątkach."""
    from concurrent.futures import ThreadPoolExecutor

    os.makedirs(RAW_ISO, exist_ok=True)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        codes = list(pool.map(generate_iso_one, names))
    return 1 if any(codes) else 0


def generate_iso_one(n):
    spec = load_spec()
    by_name = {s["name"]: s for s in spec["sprites"]}
    s = by_name[n]
    tpl = os.path.join(TEMPLATES, template_for(s) + ".png")
    current = os.path.join(RAW, n + ".png")
    images = [tpl] + ([current] if os.path.exists(current) else [])
    tree = not s.get("plate", True)
    prompt = (
        "Use your built-in image generation tool to create ONE game sprite by drawing it ON the first attached image "
        "(an isometric construction template with magenta guide lines).\n\n"
        + ISO_RULES
        + ("\nThis is a tree: no ground lot; the trunk stands on the centre of the diamond and follows the vertical magenta axis; "
           "the crown may be wider than the diamond." if tree else "")
        + f"\n\nCONTENT: {s['desc']}. No smoke, steam or clouds anywhere (the game animates smoke itself)."
        + ("\nThe second attached image is the current version of this sprite: keep its design, colours and details, "
           "but redraw it in the correct projection described above." if len(images) > 1 else "")
        + f"\n\nSTYLE: {spec['style']}\n\n"
        f"Save the PNG as {n}.png in the current directory (overwrite if it exists). Do not create or modify any other files.\n"
        "Work autonomously and never ask for approval: if the image tool returns a different canvas size, resize and align "
        "the result yourself with local Python/PIL so the diamond matches the template exactly (1024x1024), then save."
    )
    return run_codex(prompt, images, RAW_ISO)


def run_codex(prompt, images, cwd=None):
    # -i przyjmuje wiele plików, więc stoi przed innymi flagami; prompt idzie przez stdin.
    cmd = ["codex", "exec"]
    for img in images:
        cmd += ["-i", img]
    cmd += ["--skip-git-repo-check", "-s", "workspace-write", "-C", cwd or RAW]
    print("$", " ".join(cmd[:8]), "...", flush=True)
    return subprocess.run(cmd, input=prompt, text=True).returncode


def generate(names):
    spec = load_spec()
    by_name = {s["name"]: s for s in spec["sprites"]}
    missing = [n for n in names if n not in by_name]
    if missing:
        sys.exit(f"Nieznane nazwy: {missing}")
    lines = "\n".join(sprite_line(by_name[n], spec) for n in names)
    prompt = (
        "Use your built-in image generation tool. Create the following game sprites, ONE image per item, "
        "and save each PNG into the current directory under exactly the given file name. "
        "The attached image is a STYLE REFERENCE ONLY (rendering style, palette, lighting, level of detail) — "
        "do not copy its content, and do NOT copy its dirt/earth base: our lots are perfectly flat.\n\n"
        f"Common style: {spec['style']}\n\n"
        f"Items:\n{lines}\n\n"
        "Requirements: transparent PNG background (real alpha), whole object visible and not cropped, "
        "nothing else in the image. Do not write or modify any code or other files. "
        "When done, list the saved files."
    )
    return run_codex(prompt, [STYLE_REF])


def fix(name, change):
    spec = load_spec()
    s = next((x for x in spec["sprites"] if x["name"] == name), None)
    current = os.path.join(RAW, f"{name}.png")
    if s is None or not os.path.exists(current):
        sys.exit(f"Brak grafiki {name} do poprawienia")
    prompt = (
        "Use your built-in image generation tool to EDIT the attached first image (the current sprite "
        f"{name}.png). Keep everything the same (style, angle, framing, size of the lot) except this change: "
        f"{change}\n\n{sprite_line(s, spec)}\n\nThe second attached image is the overall style reference. "
        f"Save the result as {name}.png in the current directory, overwriting the old file. "
        "Transparent background. Do not modify anything else."
    )
    return run_codex(prompt, [current, STYLE_REF])


if __name__ == "__main__":
    os.makedirs(RAW, exist_ok=True)
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    if args[0] == "--iso-missing":
        # wszystko, czego jeszcze nie ma w art/raw_iso (np. po przerwie przez limit konta)
        spec = load_spec()
        todo = [s["name"] for s in spec["sprites"] if not os.path.exists(os.path.join(RAW_ISO, s["name"] + ".png"))]
        print("do zrobienia:", " ".join(todo) or "nic")
        sys.exit(generate_iso(todo) if todo else 0)
    if args[0] == "--iso":
        sys.exit(generate_iso(args[1:]))
    if args[0] == "--fix":
        sys.exit(fix(args[1], " ".join(args[2:])))
    if args[0] == "--all":
        spec = load_spec()
        args = [s["name"] for s in spec["sprites"]
                if not os.path.exists(os.path.join(RAW, s["name"] + ".png"))]
    sys.exit(generate(args))
