"""Powiększanie pixel-artu OpenGFX x2 (64 px -> 128 px na pole, tyle oczekuje gra).

Metody:
  nearest   – podwojenie pikseli (trawa, płyty: bez szwów na styku pól)
  xbr       – filtr xBR z ffmpeg: wygładza schodki, zostawia faktury (małe domy, drzewa)
  esr_video – Real-ESRGAN realesr-animevideov3 x2: wyraźniej, z detalami (kamienice, wieżowce)
  esr_anime – Real-ESRGAN realesrgan-x4plus-anime x4 -> x2: gładko, "malowane" (duże budynki, pojazdy)

Real-ESRGAN: program realesrgan-ncnn-vulkan (https://github.com/xinntao/Real-ESRGAN, wydanie v0.2.5.0)
z katalogiem models obok; ścieżka do katalogu w argumencie esrgan_dir. Bez niego metody esr_* -> xbr.
"""
import os
import subprocess
import tempfile

from PIL import Image, ImageFilter


def _dilate_rgb(im):
    """Kolory przezroczystych pikseli = kolory sąsiadów, żeby filtr nie wciągał tła na krawędzie."""
    a = im.getchannel("A")
    filled = Image.new("RGB", im.size, (0, 0, 0))
    filled.paste(im.convert("RGB"), mask=a)
    m = a.copy()
    for _ in range(4):
        grown = filled.filter(ImageFilter.MaxFilter(3))
        filled = Image.composite(filled, grown, m)
        m = m.filter(ImageFilter.MaxFilter(3))
    return filled


def _hard_alpha(im, keep_soft):
    if keep_soft:
        return im
    a = im.getchannel("A").point(lambda v: 255 if v >= 128 else 0)
    im.putalpha(a)
    return im


def _xbr(im):
    with tempfile.TemporaryDirectory() as t:
        outs = []
        for k, src_im in enumerate((_dilate_rgb(im), im.getchannel("A").convert("RGB"))):
            src = os.path.join(t, "%d.png" % k)
            dst = os.path.join(t, "%d_o.png" % k)
            src_im.save(src)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vf", "xbr=2", dst], check=True)
            outs.append(Image.open(dst).convert("RGB"))
        out = outs[0].convert("RGBA")
        out.putalpha(outs[1].convert("L"))
        return out


def _esrgan(im, esrgan_dir, model, scale):
    with tempfile.TemporaryDirectory() as t:
        src = os.path.join(t, "in.png")
        dst = os.path.join(t, "out.png")
        im.save(src)
        subprocess.run(
            [os.path.join(esrgan_dir, "realesrgan-ncnn-vulkan"), "-i", src, "-o", dst, "-n", model, "-s", str(scale),
             "-m", os.path.join(esrgan_dir, "models")],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        return Image.open(dst).convert("RGBA")


def upscale2(im, method, esrgan_dir=None, soft_edges=False):
    """Obraz 1x (RGBA) -> dokładnie 2x. soft_edges: wygładzone (półprzezroczyste) krawędzie zamiast schodków."""
    W, H = im.width * 2, im.height * 2
    if method.startswith("esr_") and not esrgan_dir:
        method = "xbr"
    if method == "nearest":
        return im.resize((W, H), Image.NEAREST)
    if method == "xbr":
        out = _xbr(im)
    elif method == "esr_video":
        out = _esrgan(im, esrgan_dir, "realesr-animevideov3", 2)
    elif method == "esr_anime":
        out = _esrgan(im, esrgan_dir, "realesrgan-x4plus-anime", 4)
    else:
        raise ValueError(method)
    if out.size != (W, H):
        out = out.resize((W, H), Image.LANCZOS)
    return _hard_alpha(out, soft_edges)
