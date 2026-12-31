"""Mini-parser definicji sprite'ów OpenGFX (sprites/base/*.pnml).

Obsługuje to, czego używa base graphics OpenGFX:
  template nazwa(a, b) { [x, y, w, h, xoff, yoff(, flagi)] ... nazwa2(...) ... }
  base_graphics nazwa(pierwszy_id, "plik.png") { [ ... ] | szablon(args) | recolour_sprite { ... } ... }
Każdy wpis w base_graphics zajmuje kolejny numer sprite'a (jak w OpenTTD).
Wynik: { id: {file, x, y, w, h, xoff, yoff} } (recolour_sprite -> None).
"""
import glob
import os
import re


def _strip_comments(s):
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    return re.sub(r"//[^\n]*", "", s)


def _block(s, i):
    """s[i] == '{' -> (treść, indeks za '}')"""
    depth = 0
    for j in range(i, len(s)):
        if s[j] == "{":
            depth += 1
        elif s[j] == "}":
            depth -= 1
            if depth == 0:
                return s[i + 1 : j], j + 1
    raise ValueError("niedomknięty blok")


def _items(body):
    """Podział treści bloku na wpisy: ('sprite', '...'), ('call', nazwa, 'args'), ('recolour', None)."""
    out = []
    i = 0
    n = len(body)
    while i < n:
        c = body[i]
        if c.isspace() or c == ",":
            i += 1
            continue
        if c == "[":
            j = body.index("]", i)
            out.append(("sprite", body[i + 1 : j]))
            i = j + 1
            continue
        m = re.match(r"([A-Za-z_][A-Za-z_0-9]*)\s*", body[i:])
        if not m:
            i += 1
            continue
        name = m.group(1)
        k = i + m.end()
        if name == "recolour_sprite":
            _, k = _block(body, body.index("{", k))
            out.append(("recolour", None))
            i = k
            continue
        if k < n and body[k] == "(":
            depth = 0
            for j in range(k, n):
                if body[j] == "(":
                    depth += 1
                elif body[j] == ")":
                    depth -= 1
                    if depth == 0:
                        break
            out.append(("call", name, body[k + 1 : j]))
            i = j + 1
            continue
        i = k
    return out


def _eval(expr, env):
    expr = expr.strip()
    if not expr:
        return 0
    expr = re.sub(r"\b0+(\d)", r"\1", expr)  # 080 -> 80 (w pnml to dziesiętne)
    return int(eval(expr, {"__builtins__": {}}, env))


def _split_args(s):
    parts, depth, cur = [], 0, ""
    for ch in s:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(cur)
            cur = ""
        else:
            cur += ch
    if cur.strip():
        parts.append(cur)
    return parts


class Pnml:
    def __init__(self, root):
        self.root = root
        self.templates = {}
        self.sprites = {}
        files = sorted(glob.glob(os.path.join(root, "sprites", "base", "*.pnml")))
        texts = [_strip_comments(open(f, encoding="utf-8", errors="replace").read()) for f in files]
        tpls = sorted(glob.glob(os.path.join(root, "sprites", "templates", "*.*nml")))
        for t in [_strip_comments(open(f, encoding="utf-8", errors="replace").read()) for f in tpls] + texts:
            self._read_templates(t)
        for t in texts:
            self._read_graphics(t)

    def _read_templates(self, s):
        for m in re.finditer(r"\btemplate\s+([A-Za-z_0-9]+)\s*\(([^)]*)\)\s*\{", s):
            body, _ = _block(s, m.end() - 1)
            params = [p.strip() for p in m.group(2).split(",") if p.strip()]
            self.templates[m.group(1)] = (params, body)

    def _expand(self, body, env, depth=0):
        out = []
        for it in _items(body):
            if it[0] == "sprite":
                vals = [v for v in _split_args(it[1])]
                nums = []
                for v in vals:
                    v = v.strip()
                    if re.match(r"^[A-Z_]+$", v):  # flagi (ANIM, NOCROP...)
                        continue
                    try:
                        nums.append(_eval(v, env))
                    except Exception:
                        nums = []
                        break
                out.append(nums[:6] if len(nums) >= 6 else None)
            elif it[0] == "recolour":
                out.append(None)
            else:
                name, args = it[1], it[2]
                if name not in self.templates or depth > 8:
                    out.append(None)
                    continue
                params, tbody = self.templates[name]
                try:
                    vals = [_eval(a, env) for a in _split_args(args)]
                except Exception:
                    out.append(None)
                    continue
                sub = dict(env)
                sub.update(zip(params, vals))
                out.extend(self._expand(tbody, sub, depth + 1))
        return out

    def _read_graphics(self, s):
        for m in re.finditer(r"\bbase_graphics\s+[A-Za-z_0-9]*\s*\(\s*(\d+)\s*(?:,\s*\"([^\"]+)\")?\s*\)\s*\{", s):
            first = int(m.group(1))
            png = m.group(2)
            body, _ = _block(s, m.end() - 1)
            for k, e in enumerate(self._expand(body, {})):
                if e is None or png is None:
                    self.sprites.setdefault(first + k, None)
                    continue
                x, y, w, h, xo, yo = e
                self.sprites[first + k] = {"file": png, "x": x, "y": y, "w": w, "h": h, "xoff": xo, "yoff": yo}
