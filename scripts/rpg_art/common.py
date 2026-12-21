#!/usr/bin/env python3
"""Shared palette + tiny pixel helpers for the original «За пределами кода» art pack."""
from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "viewer" / "coderia" / "assets"
DOCS = ROOT / "docs" / "coderia"

OUTLINE = (27, 21, 38, 255)
INK = (34, 28, 52, 255)
WHITE = (250, 250, 242, 255)
CREAM = (255, 241, 200, 255)
GOLD = (255, 204, 77, 255)
GOLD_HI = (255, 232, 150, 255)
GOLD_LO = (214, 142, 42, 255)
TEAL = (45, 190, 168, 255)
TEAL_DK = (24, 108, 104, 255)
CYAN = (94, 230, 255, 255)
CYAN_DK = (38, 132, 170, 255)
PINK = (255, 107, 154, 255)
PURPLE = (164, 121, 255, 255)
VIOLET = (96, 62, 168, 255)
VIOLET_DK = (56, 34, 110, 255)
RED = (239, 83, 96, 255)
RED_DK = (150, 42, 66, 255)
GREEN = (111, 196, 78, 255)
GREEN_MID = (63, 154, 76, 255)
GREEN_DK = (40, 105, 62, 255)
GREEN_LIME = (161, 223, 92, 255)
BROWN = (150, 92, 54, 255)
BROWN_DK = (92, 55, 40, 255)
BROWN_HI = (213, 151, 88, 255)
SKIN = (255, 210, 74, 255)
SKIN_HI = (255, 235, 148, 255)
SKIN_LO = (211, 148, 43, 255)
HAIR = (171, 94, 44, 255)
HAIR_HI = (232, 161, 82, 255)
HAIR_DK = (110, 57, 33, 255)

rng = random.Random(417)


def canvas(w: int, h: int) -> Image.Image:
    return Image.new("RGBA", (w, h), (0, 0, 0, 0))


def rr(d: ImageDraw.ImageDraw, box, fill, radius: int = 2, outline=None, width: int = 1):
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline or OUTLINE, width=width)


def ell(d: ImageDraw.ImageDraw, box, fill, outline=None, width: int = 1):
    d.ellipse(box, fill=fill, outline=outline or OUTLINE, width=width)


def poly(d: ImageDraw.ImageDraw, pts, fill, outline=None):
    d.polygon(pts, fill=fill, outline=outline or OUTLINE)


def shade(d: ImageDraw.ImageDraw, img: Image.Image, x: int, y: int, color, count: int = 3):
    for i in range(count):
        px = x + i
        if 0 <= px < img.width and 0 <= y < img.height:
            img.putpixel((px, y), color)


def dither(img: Image.Image, box, color, seed: int = 1, density: float = 0.18):
    r = random.Random(seed)
    x0, y0, x1, y1 = box
    for y in range(y0, y1):
        for x in range(x0, x1):
            if 0 <= x < img.width and 0 <= y < img.height and r.random() < density:
                img.putpixel((x, y), color)


def dot(img: Image.Image, x: int, y: int, color):
    if 0 <= x < img.width and 0 <= y < img.height:
        img.putpixel((x, y), color)


def save(img: Image.Image, folder: str, name: str):
    dest = OUT / folder / f"{name}.png"
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, optimize=True)
    return dest
