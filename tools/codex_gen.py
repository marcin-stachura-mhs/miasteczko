#!/usr/bin/env python3
"""Generuje surowe grafiki przez Codex CLI (wbudowane generowanie obrazów).

Użycie:
  python3 tools/codex_gen.py res1_a res1_b ...      # nowe grafiki wg art/sprites.json
  python3 tools/codex_gen.py --all                   # wszystkie brakujące w art/raw
  python3 tools/codex_gen.py --fix res1_a "dach ma być niebieski"
      # poprawka istniejącej grafiki: Codex dostaje obecny plik art/raw/res1_a.png jako referencję

Zawsze dołączany jest art/reference/style_ref.png jako wzorzec stylu.
"""
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, "art")
RAW = os.path.join(ART, "raw")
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


def run_codex(prompt, images):
    # -i przyjmuje wiele plików, więc stoi przed innymi flagami; prompt idzie przez stdin.
    cmd = ["codex", "exec"]
    for img in images:
        cmd += ["-i", img]
    cmd += ["--skip-git-repo-check", "-s", "workspace-write", "-C", RAW]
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
    if args[0] == "--fix":
        sys.exit(fix(args[1], " ".join(args[2:])))
    if args[0] == "--all":
        spec = load_spec()
        args = [s["name"] for s in spec["sprites"]
                if not os.path.exists(os.path.join(RAW, s["name"] + ".png"))]
    sys.exit(generate(args))
