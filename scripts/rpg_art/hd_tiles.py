#!/usr/bin/env python3
"""High-resolution (32x32) painterly-pixel ground and wall tiles for «За пределами кода».

Brighter, richer and more detailed than the original 16x16 set: soft noise gradients,
grass blades, pebbles, panel seams, glowing strips, sparkles. No characters here.
"""
from __future__ import annotations

import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "viewer" / "coderia" / "assets" / "tiles"
S = 32


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def vnoise(seed, cells=4, size=S):
    rng = np.random.default_rng(seed)
    g = rng.random((cells + 1, cells + 1))
    g[-1, :] = g[0, :]
    g[:, -1] = g[:, 0]
    ys = np.linspace(0, cells, size, endpoint=False)
    xs = np.linspace(0, cells, size, endpoint=False)
    y0 = ys.astype(int); x0 = xs.astype(int)
    fy = (ys - y0)[:, None]; fx = (xs - x0)[None, :]
    fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx)
    a = g[y0][:, x0]; b = g[y0][:, x0 + 1]
    c = g[y0 + 1][:, x0]; d = g[y0 + 1][:, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def gradient_noise(seed, base, dark, light, amount=0.55, cells=5):
    n = vnoise(seed, cells)
    n2 = vnoise(seed + 91, 11)
    v = (n * 0.72 + n2 * 0.28 - 0.5) * 2.0
    arr = np.zeros((S, S, 4), dtype=np.float32)
    for c in range(3):
        col = np.where(v < 0, base[c] + (dark[c] - base[c]) * np.clip(-v * amount, 0, 1), base[c] + (light[c] - base[c]) * np.clip(v * amount, 0, 1))
        arr[..., c] = col
    arr[..., 3] = 255
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")


def dabs(d, rng, palette, n, x0=0, y0=0, x1=S, y1=S, size=(1, 2)):
    for _ in range(n):
        x = rng.randrange(x0, x1); y = rng.randrange(y0, y1)
        w = rng.randint(size[0], size[1]); h = rng.randint(size[0], size[1])
        col = rng.choice(palette)
        d.rounded_rectangle((x, y, x + w - 1, y + h - 1), radius=1 if w > 1 else 0, fill=col)


def blades(d, rng, palette, n, length=(3, 6)):
    for _ in range(n):
        x = rng.randrange(1, S - 1); y = rng.randrange(4, S - 1)
        h = rng.randint(*length)
        col = rng.choice(palette)
        lean = rng.choice((-1, 0, 0, 1))
        d.point((x, y), fill=col)
        for k in range(1, h):
            xx = x + (lean if k > h // 2 else 0)
            d.point((max(0, min(S - 1, xx)), y - k), fill=col)
        d.point((x - 1, y), fill=palette[0])


def flower(d, x, y, petal, center=(255, 222, 96, 255), stem=(58, 132, 68, 255)):
    d.line((x, y + 1, x, y + 5), fill=stem)
    d.point((x - 1, y + 3), fill=(86, 168, 86, 255))
    for dx, dy in ((0, -2), (-2, 0), (2, 0), (0, 2), (-1, -1), (1, -1), (-1, 1), (1, 1)):
        d.point((x + dx, y + dy), fill=petal)
    d.point((x, y), fill=center)


def grass_tile(seed, base, dark, light, tall=False, flowers=False, speck=None, flower_cols=None):
    img = gradient_noise(seed, base, dark, light, amount=0.42, cells=4)
    d = ImageDraw.Draw(img)
    rng = random.Random(seed * 7 + 3)
    dabs(d, rng, [dark + (255,), light + (255,), base + (255,)], 26, size=(1, 2))
    blades(d, rng, [dark + (255,), light + (255,), lerp(base, light, 0.5) + (255,)], 16 if not tall else 24, (3, 5) if not tall else (5, 8))
    if flowers:
        cols = flower_cols or [(255, 250, 240, 255), (255, 146, 196, 255), (255, 214, 92, 255)]
        spots = [(6, 9), (22, 14), (12, 24), (27, 5), (18, 27)]
        rng.shuffle(spots)
        for i, (fx, fy) in enumerate(spots[:4]):
            flower(d, fx, fy, cols[i % len(cols)])
    if speck:
        for _ in range(5):
            x, y = rng.randrange(S), rng.randrange(S)
            d.rectangle((x, y, x + rng.choice((1, 2, 3)), y + rng.choice((0, 1))), fill=rng.choice(speck))
    return img


def path_tile(seed, base, dark, light):
    img = gradient_noise(seed, base, dark, light, amount=0.34, cells=5)
    d = ImageDraw.Draw(img)
    rng = random.Random(seed + 17)
    dabs(d, rng, [dark + (255,), light + (255,)], 34, size=(1, 2))
    # pebbles with highlight & shadow
    for _ in range(7):
        x, y = rng.randrange(2, 27), rng.randrange(2, 27)
        rw, rh = rng.choice((2, 3)), rng.choice((1, 2))
        col = rng.choice([(198, 190, 178, 255), (186, 154, 118, 255), (230, 210, 176, 255)])
        d.ellipse((x, y, x + rw + 1, y + rh + 1), fill=col, outline=lerp(base, dark, 0.65) + (255,))
        d.point((x + 1, y + 1), fill=(255, 246, 224, 255))
    for _ in range(4):
        x, y = rng.randrange(2, 26), rng.randrange(2, 26)
        d.line((x, y, x + rng.randint(3, 6), y + rng.choice((-1, 0, 1))), fill=lerp(base, dark, 0.5) + (255,))
    # tiny grass sprigs at spots
    for x, y in ((3, 27), (28, 4)):
        d.line((x, y, x, y - 3), fill=(96, 168, 84, 255))
        d.line((x + 1, y, x + 2, y - 2), fill=(130, 200, 96, 255))
    return img


def water_tile(phase):
    n = vnoise(20 + phase, 5); n2 = vnoise(40 + phase, 9)
    arr = np.zeros((S, S, 4), dtype=np.float32)
    v = (n * 0.6 + n2 * 0.4)
    for c, (b0, b1) in enumerate(zip((46, 138, 206), (78, 190, 236))):
        arr[..., c] = b0 + (b1 - b0) * v
    arr[..., 3] = 255
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    d = ImageDraw.Draw(img)
    rng = random.Random(77 + phase)
    for _ in range(5):
        x, y = rng.randrange(-4, 24), rng.randrange(3, 29)
        w = rng.randint(7, 13)
        d.arc((x, y, x + w, y + 4), 200, 340, fill=(176, 238, 255, 255), width=1)
        d.arc((x + 2, y + 1, x + w - 2, y + 4), 200, 330, fill=(120, 214, 248, 255), width=1)
    for _ in range(6):
        x, y = rng.randrange(2, 29), rng.randrange(2, 29)
        d.point((x, y), fill=(224, 250, 255, 255))
        if rng.random() < 0.5: d.point((x + 1, y), fill=(164, 232, 255, 255))
    return img


def bridge_tile():
    img = gradient_noise(31, (178, 122, 74), (120, 76, 46), (224, 170, 112), amount=0.3, cells=3)
    d = ImageDraw.Draw(img)
    rng = random.Random(9)
    for y in (0, 8, 16, 24):
        d.line((0, y, S - 1, y), fill=(88, 52, 32, 255))
        d.line((0, y + 1, S - 1, y + 1), fill=(200, 146, 92, 255))
    for _ in range(18):
        x, y = rng.randrange(0, 26), rng.randrange(1, 31)
        if y % 8 not in (0,):
            d.line((x, y, x + rng.randint(2, 6), y), fill=(140, 90, 54, 255))
    for x in (4, 20):
        for y in (3, 11, 19, 27):
            d.rectangle((x, y, x + 1, y + 1), fill=(74, 54, 44, 255))
            d.point((x, y), fill=(230, 214, 190, 255))
    d.rectangle((0, 0, S - 1, 1), fill=(96, 58, 34, 255))
    d.rectangle((0, S - 2, S - 1, S - 1), fill=(96, 58, 34, 255))
    return img


def office_floor(seed, base, dark, light, carpet=False):
    img = gradient_noise(seed, base, dark, light, amount=0.16, cells=3)
    d = ImageDraw.Draw(img)
    rng = random.Random(seed)
    if carpet:
        # woven carpet base + geometric diamonds
        d.rectangle((0, 0, S - 1, S - 1), outline=dark + (255,))
        basec = base
        pat = lerp(base, light, 0.55) + (255,)
        pat2 = lerp(base, dark, 0.45) + (255,)
        for cy in (8, 24):
            for cx in (8, 24):
                d.polygon([(cx, cy - 6), (cx + 6, cy), (cx, cy + 6), (cx - 6, cy)], outline=pat)
                d.polygon([(cx, cy - 3), (cx + 3, cy), (cx, cy + 3), (cx - 3, cy)], fill=pat2, outline=pat)
                d.point((cx, cy), fill=(255, 214, 104, 255))
        d.rectangle((0, 0, S - 1, S - 1), outline=(56, 70, 118, 255))
        d.rectangle((2, 2, S - 3, S - 3), outline=lerp(base, light, 0.7) + (255,))
        return img
    # soft carpet tiles with beveled seams
    dabs(d, rng, [light + (255,), dark + (255,), base + (255,)], 90, size=(1, 1))
    d.line((0, 0, S - 1, 0), fill=dark + (255,))
    d.line((0, 0, 0, S - 1), fill=dark + (255,))
    d.line((0, 1, S - 2, 1), fill=light + (255,))
    d.line((1, 0, 1, S - 2), fill=light + (255,))
    d.line((0, S - 1, S - 1, S - 1), fill=light + (255,))
    d.line((S - 1, 0, S - 1, S - 1), fill=light + (255,))
    # subtle fabric weave
    for y in range(2, S - 1, 4):
        for x in range(2 + (y // 4 % 2) * 2, S - 2, 4):
            d.point((x, y), fill=lerp(base, light, 0.45) + (255,))
    return img


def wall_stone():
    img = gradient_noise(5, (138, 138, 158), (112, 112, 136), (172, 172, 192), amount=0.25, cells=4)
    d = ImageDraw.Draw(img)
    mortar = (78, 74, 100, 255)
    hi = (194, 194, 212, 255)
    for row, y in enumerate((0, 11, 22)):
        d.line((0, y, S - 1, y), fill=mortar, width=2)
        d.line((0, y + 2, S - 1, y + 2), fill=hi)
        off = 0 if row % 2 == 0 else 11
        for x in (off, off + 16):
            d.line((x % S, y, x % S, min(S - 1, y + 11)), fill=mortar, width=2)
    rng = random.Random(8)
    for _ in range(10):
        x, y = rng.randrange(2, 29), rng.randrange(2, 29)
        if y % 11 not in (0, 1, 2):
            d.point((x, y), fill=(158, 158, 178, 255))
    # moss specks
    for x, y in ((4, 18), (5, 19), (24, 30), (25, 29), (28, 8)):
        d.point((x, y), fill=(104, 156, 98, 255))
    d.line((0, S - 1, S - 1, S - 1), fill=(62, 58, 84, 255))
    return img


def wall_dark():
    img = gradient_noise(6, (64, 80, 134), (46, 58, 104), (94, 114, 170), amount=0.22, cells=3)
    d = ImageDraw.Draw(img)
    # office wall panels: warm fabric with vertical slats
    for x in (0, 10, 21):
        d.line((x, 0, x, S - 1), fill=(40, 52, 92, 255))
        d.line((x + 1, 0, x + 1, S - 1), fill=(106, 128, 184, 255))
    for y in (0, S - 1):
        d.line((0, y, S - 1, y), fill=(34, 44, 82, 255))
    for y in range(3, S - 2, 5):
        for x in range(2, S - 2, 6):
            d.point((x + (y // 5 % 2) * 2, y), fill=(82, 102, 158, 255))
    # warm lamp reflection top-left
    d.rectangle((3, 2, 8, 3), fill=(122, 144, 196, 255))
    return img


def lab_wall():
    img = gradient_noise(7, (44, 70, 112), (30, 50, 88), (66, 98, 146), amount=0.2, cells=3)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, S - 1, S - 1), outline=(22, 36, 68, 255), width=2)
    d.rectangle((3, 3, S - 4, S - 4), outline=(72, 104, 150, 255))
    d.rectangle((7, 13, S - 8, 17), fill=(24, 40, 74, 255))
    d.rectangle((8, 14, S - 9, 16), fill=(86, 226, 240, 255))
    d.line((9, 14, S - 10, 14), fill=(190, 250, 255, 255))
    for x, y in ((4, 4), (S - 5, 4), (4, S - 5), (S - 5, S - 5)):
        d.rectangle((x, y, x + 1, y + 1), fill=(140, 168, 206, 255))
    return img


def mine_floor(seed, base, dark, light):
    img = gradient_noise(seed, base, dark, light, amount=0.4, cells=4)
    d = ImageDraw.Draw(img)
    rng = random.Random(seed)
    dabs(d, rng, [dark + (255,), light + (255,)], 28, size=(1, 2))
    for _ in range(4):
        x, y = rng.randrange(2, 25), rng.randrange(2, 25)
        w, h = rng.randint(3, 6), rng.randint(2, 4)
        col = rng.choice([(124, 108, 128, 255), (104, 92, 114, 255), (148, 132, 150, 255)])
        d.rounded_rectangle((x, y, x + w, y + h), radius=1, fill=col, outline=lerp(base, dark, 0.7) + (255,))
        d.line((x + 1, y + 1, x + w - 1, y + 1), fill=(178, 164, 184, 255))
    for _ in range(3):
        x, y = rng.randrange(3, 24), rng.randrange(3, 26)
        d.line((x, y, x + rng.randint(3, 5), y + rng.choice((1, 2))), fill=(50, 40, 60, 255))
    return img


def rail_tile():
    img = mine_floor(13, (86, 72, 92), (58, 46, 68), (118, 104, 122))
    d = ImageDraw.Draw(img)
    # sleepers
    for x in (2, 13, 24):
        d.rectangle((x, 3, x + 5, S - 4), fill=(112, 74, 46, 255), outline=(70, 44, 28, 255))
        d.line((x + 1, 5, x + 1, S - 6), fill=(154, 108, 68, 255))
        d.point((x + 3, 6), fill=(72, 52, 38, 255))
        d.point((x + 3, S - 6), fill=(72, 52, 38, 255))
    for y in (7, 21):
        d.rectangle((0, y, S - 1, y + 2), fill=(176, 190, 206, 255))
        d.line((0, y, S - 1, y), fill=(226, 236, 246, 255))
        d.line((0, y + 2, S - 1, y + 2), fill=(94, 104, 122, 255))
    return img


def lab_floor(seed, base, dark, light, glow=(96, 226, 242), variant=0):
    img = gradient_noise(seed, base, dark, light, amount=0.18, cells=3)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, S - 1, S - 1), outline=dark + (255,), width=2)
    d.rectangle((2, 2, S - 3, S - 3), outline=light + (255,))
    d.rectangle((5, 5, S - 6, S - 6), outline=lerp(base, dark, 0.4) + (255,))
    if variant == 0:
        # glowing floor strip
        d.rectangle((12, 7, 19, 24), fill=lerp(base, dark, 0.45) + (255,))
        d.rectangle((14, 8, 17, 23), fill=glow + (255,))
        d.line((15, 9, 15, 22), fill=lerp(glow, (255, 255, 255), 0.65) + (255,))
    elif variant == 1:
        # X-shaped vents with glow dots
        d.line((8, 8, 23, 23), fill=lerp(base, dark, 0.4) + (255,))
        d.line((23, 8, 8, 23), fill=lerp(base, dark, 0.4) + (255,))
        for x, y in ((8, 8), (23, 8), (8, 23), (23, 23)):
            d.rectangle((x - 1, y - 1, x + 1, y + 1), fill=glow + (255,))
            d.point((x, y), fill=(240, 255, 255, 255))
    else:
        # crystal veins branching from corners
        rng = random.Random(seed)
        for _ in range(3):
            x, y = rng.randrange(6, 26), rng.randrange(6, 26)
            for k in range(rng.randint(4, 7)):
                col = lerp(glow, (255, 255, 255), 0.3) + (255,)
                d.point((x, y), fill=col)
                x += rng.choice((-1, 0, 1, 1)); y += rng.choice((-1, 0, 1))
                x = max(3, min(28, x)); y = max(3, min(28, y))
    dabs(d, random.Random(seed + 5), [light + (255,)], 18, x0=3, y0=3, x1=29, y1=29, size=(1, 1))
    return img


def void_tile(seed, base, dark, light, stars=True, accent=(190, 130, 255)):
    img = gradient_noise(seed, base, dark, light, amount=0.5, cells=3)
    d = ImageDraw.Draw(img)
    rng = random.Random(seed + 4)
    for _ in range(6):
        x, y = rng.randrange(1, 30), rng.randrange(1, 30)
        r = rng.choice((1, 2, 3))
        d.ellipse((x - r, y - r, x + r, y + r), fill=lerp(base, accent, 0.25) + (255,))
    if stars:
        for _ in range(7):
            x, y = rng.randrange(1, 31), rng.randrange(1, 31)
            d.point((x, y), fill=rng.choice([(255, 255, 255, 255), (190, 230, 255, 255), (255, 214, 240, 255)]))
    return img


def barrier_tile():
    img = gradient_noise(51, (52, 32, 96), (34, 20, 66), (86, 52, 142), amount=0.35, cells=4)
    d = ImageDraw.Draw(img)
    rng = random.Random(15)
    pal = [(255, 107, 203, 255), (110, 231, 255, 255), (164, 121, 255, 255), (255, 214, 100, 255)]
    for _ in range(7):
        x = rng.randrange(0, 30); y = rng.randrange(0, 31)
        w = rng.randint(4, 14); h = rng.choice((1, 2, 3))
        d.rectangle((x, y, min(S - 1, x + w), y + h), fill=rng.choice(pal))
    for y in range(2, S, 5):
        d.line((0, y, S - 1, y), fill=(28, 16, 58, 255))
    for x, y in ((3, 4), (14, 9), (25, 14), (7, 20), (19, 25), (28, 27)):
        d.point((x, y), fill=(255, 255, 255, 255))
    d.rectangle((0, 0, S - 1, S - 1), outline=(32, 18, 62, 255))
    return img


def fence_tile():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for x in (3, 15, 27):
        d.rounded_rectangle((x, 4, x + 4, 29), radius=1, fill=(186, 132, 78, 255), outline=(96, 58, 34, 255))
        d.line((x + 1, 6, x + 1, 27), fill=(238, 190, 126, 255))
        d.rectangle((x - 1, 3, x + 5, 5), fill=(214, 162, 102, 255), outline=(96, 58, 34, 255))
    for y, col in ((10, (204, 148, 90, 255)), (21, (182, 126, 74, 255))):
        d.rectangle((0, y, S - 1, y + 4), fill=col, outline=(96, 58, 34, 255))
        d.line((1, y + 1, S - 2, y + 1), fill=(246, 204, 144, 255))
        d.line((1, y + 3, S - 2, y + 3), fill=(140, 92, 54, 255))
    return img


def build():
    tiles = {
        "grass": grass_tile(1, (118, 204, 92), (76, 160, 74), (190, 238, 116)),
        "grass2": grass_tile(2, (112, 196, 88), (72, 152, 72), (180, 232, 110), tall=True),
        "grass_flower": grass_tile(3, (118, 204, 92), (76, 160, 74), (190, 238, 116), flowers=True),
        "village": grass_tile(4, (142, 216, 96), (94, 176, 76), (208, 244, 128)),
        "village2": grass_tile(5, (134, 208, 92), (88, 168, 74), (200, 238, 122), flowers=True),
        "forest": grass_tile(6, (64, 152, 100), (38, 106, 78), (122, 198, 118)),
        "forest2": grass_tile(7, (58, 142, 94), (34, 96, 72), (110, 186, 110), tall=True),
        "deep": grass_tile(8, (52, 130, 92), (30, 84, 68), (104, 176, 114)),
        "deep2": grass_tile(9, (48, 122, 88), (26, 76, 64), (98, 168, 110), tall=True),
        "corrupt": grass_tile(10, (98, 76, 146), (62, 46, 104), (160, 116, 208), speck=[(255, 107, 203, 255), (110, 231, 255, 255)]),
        "corrupt2": grass_tile(11, (88, 66, 136), (54, 40, 94), (178, 116, 220), tall=True, speck=[(255, 107, 203, 255), (255, 214, 100, 255)]),
        "path": path_tile(20, (226, 190, 128), (180, 140, 90), (250, 224, 166)),
        "path2": path_tile(21, (216, 178, 118), (168, 128, 84), (242, 212, 154)),
        "water0": water_tile(0),
        "water1": water_tile(1),
        "bridge": bridge_tile(),
        "office_floor": office_floor(30, (196, 206, 226), (168, 180, 206), (230, 236, 250)),
        "office_floor2": office_floor(31, (188, 198, 220), (160, 172, 200), (224, 230, 246)),
        "office_carpet": office_floor(32, (76, 112, 172), (52, 76, 132), (120, 164, 224), carpet=True),
        "wall_stone": wall_stone(),
        "wall_dark": wall_dark(),
        "lab_wall": lab_wall(),
        "mine_floor": mine_floor(40, (96, 82, 100), (66, 54, 76), (130, 114, 134)),
        "mine_floor2": mine_floor(41, (88, 74, 94), (58, 46, 70), (120, 104, 124)),
        "rail": rail_tile(),
        "lab_floor": lab_floor(50, (86, 112, 142), (50, 66, 100), (134, 166, 198), (92, 226, 244), 0),
        "lab_floor2": lab_floor(51, (78, 100, 130), (44, 60, 92), (122, 154, 188), (178, 126, 255), 1),
        "crystal_floor": lab_floor(52, (94, 76, 150), (54, 42, 102), (148, 122, 214), (122, 240, 255), 2),
        "arena_floor": lab_floor(53, (86, 62, 138), (48, 34, 94), (140, 104, 206), (255, 118, 200), 1),
        "arena_floor2": lab_floor(54, (76, 56, 126), (42, 30, 86), (126, 92, 192), (170, 136, 255), 2),
        "void": void_tile(60, (26, 24, 60), (14, 12, 38), (54, 38, 98), True, (190, 130, 255)),
        "void2": void_tile(61, (22, 20, 54), (10, 8, 32), (46, 42, 86), True, (110, 220, 255)),
        "barrier": barrier_tile(),
        "fence": fence_tile(),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    for name, img in tiles.items():
        img.save(OUT / f"{name}.png")
    # preview contact sheet
    names = list(tiles.keys())
    cols = 9
    rows = (len(names) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * 68, rows * 84), (24, 28, 46))
    dr = ImageDraw.Draw(sheet)
    for i, n in enumerate(names):
        x = (i % cols) * 68 + 2; y = (i // cols) * 84 + 2
        sheet.paste(tiles[n], (x, y), tiles[n])
        dr.text((x, y + 66), n[:11], fill=(230, 236, 255))
    out = ROOT / "docs" / "coderia" / "hd-tiles-preview.png"
    sheet.save(out)
    print("hd tiles:", len(tiles), "->", out)
    return len(tiles)


if __name__ == "__main__":
    build()
