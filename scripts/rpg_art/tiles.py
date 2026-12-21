#!/usr/bin/env python3
"""16x16 ground/surface tiles for «За пределами кода»."""
from __future__ import annotations

import random

from PIL import Image, ImageDraw

from common import (OUTLINE, WHITE, CREAM, GOLD, GOLD_HI, GOLD_LO, TEAL, CYAN, PINK, PURPLE,
                    VIOLET, VIOLET_DK, RED, RED_DK, GREEN, GREEN_MID, GREEN_DK, GREEN_LIME,
                    BROWN, BROWN_DK, BROWN_HI, canvas, save, rr, ell, dot, dither)


def speckle(img, base, colors, seed, density=0.18, box=(0, 0, 16, 16)):
    r = random.Random(seed)
    x0, y0, x1, y1 = box
    for y in range(y0, y1):
        for x in range(x0, x1):
            if r.random() < density:
                img.putpixel((x, y), colors[r.randrange(len(colors))])


def grass(seed, base, dark, light, flowers=False, tall=False):
    img = canvas(16, 16)
    img.paste(base, (0, 0, 16, 16))
    r = random.Random(seed)
    for _ in range(18):
        x, y = r.randrange(16), r.randrange(16)
        dot(img, x, y, dark if r.random() < 0.55 else light)
    for x, y in ((3, 4), (10, 2), (7, 11), (13, 9)):
        img.putpixel((x, y), dark)
        img.putpixel((x, y - 1), light)
    if tall:
        for x, y in ((2, 12), (5, 8), (11, 12), (14, 4)):
            img.putpixel((x, y), GREEN_DK)
            img.putpixel((x, y - 1), GREEN_DK)
            img.putpixel((x - 1, y - 1), light)
            img.putpixel((x + 1, y - 1), light)
    if flowers:
        for x, y, c in ((4, 4, WHITE), (11, 7, GOLD_HI), (7, 13, PINK), (13, 2, WHITE)):
            dot(img, x, y, CREAM)
            dot(img, x, y - 1, c)
            dot(img, x - 1, y, c)
            dot(img, x + 1, y, c)
            dot(img, x, y + 1, dark)
    return img


def path(seed, base, dark, light):
    img = canvas(16, 16)
    img.paste(base, (0, 0, 16, 16))
    r = random.Random(seed)
    for _ in range(16):
        dot(img, r.randrange(16), r.randrange(16), dark if r.random() < 0.5 else light)
    for x, y in ((2, 3), (11, 1), (7, 9), (13, 12), (4, 13)):
        img.putpixel((x, y), dark)
        img.putpixel((x + 1, y), light)
    return img


def water(phase):
    img = canvas(16, 16)
    base = (36, 114, 178, 255)
    img.paste(base, (0, 0, 16, 16))
    speckle(img, base, [(28, 92, 154, 255), (56, 146, 206, 255)], 50 + phase, 0.25)
    r = random.Random(70 + phase)
    for y in range(2 + phase, 16, 5):
        x = (phase * 3 + y * 2) % 12
        img.putpixel((x, y), (146, 224, 255, 255))
        img.putpixel((x + 1, y), (202, 242, 255, 255))
        img.putpixel((x + 2, y), (146, 224, 255, 255))
        if r.random() < 0.7:
            img.putpixel(((x + 8) % 15, y + 2), (146, 224, 255, 255))
    return img


def bridge():
    img = canvas(16, 16)
    img.paste((116, 72, 46, 255), (0, 0, 16, 16))
    for y in (0, 5, 10, 15):
        for x in range(16):
            img.putpixel((x, y), (68, 40, 30, 255))
    for x in (2, 9):
        for y in range(3, 5):
            dot(img, x, y, BROWN_HI)
            dot(img, x + 1, y + 2, BROWN)
    for x in (0, 15):
        for y in range(16):
            dot(img, x, y, (60, 36, 28, 255))
    return img


def tile_base(base, dark, light, seed, density=0.2):
    img = canvas(16, 16)
    img.paste(base, (0, 0, 16, 16))
    speckle(img, base, [dark, light], seed, density)
    return img


def office_floor(seed, base, dark, light, carpet=False):
    img = canvas(16, 16)
    img.paste(base, (0, 0, 16, 16))
    for y in (0, 8):
        for x in range(16):
            img.putpixel((x, y), dark)
    for x in (0, 8):
        for y in range(16):
            img.putpixel((x, y), dark)
    if carpet:
        for y in range(2, 15, 4):
            for x in range(2, 15, 4):
                img.putpixel((x, y), light)
                img.putpixel((x + 1, y + 1), dark)
    else:
        speckle(img, base, [light], seed, 0.06)
    img.putpixel((3, 3), light)
    return img


def mine_floor(seed, base, dark, light):
    img = canvas(16, 16)
    img.paste(base, (0, 0, 16, 16))
    speckle(img, base, [dark, light], seed, 0.24)
    r = random.Random(seed)
    for _ in range(3):
        x, y = r.randrange(2, 12), r.randrange(2, 13)
        img.putpixel((x, y), (22, 18, 30, 255))
        img.putpixel((x + 1, y), (22, 18, 30, 255))
        img.putpixel((x, y + 1), light)
    return img


def rail():
    img = mine_floor(13, (55, 48, 66, 255), (38, 33, 48, 255), (76, 67, 88, 255))
    for y in (2, 10):
        for x in range(16):
            img.putpixel((x, y), (169, 180, 192, 255))
            img.putpixel((x, y + 1), (92, 102, 118, 255))
    for x in range(2, 16, 7):
        for y in range(1, 14):
            img.putpixel((x, y), (120, 78, 48, 255))
    return img


def lab_floor(seed, base, dark, light, glow=(60, 200, 220, 255)):
    img = canvas(16, 16)
    img.paste(base, (0, 0, 16, 16))
    for y in (0, 15):
        for x in range(16):
            img.putpixel((x, y), dark)
    for x in (0, 15):
        for y in range(16):
            img.putpixel((x, y), dark)
    # inset plate
    for x in range(3, 13):
        img.putpixel((x, 3), light)
        img.putpixel((x, 12), dark)
    for y in range(3, 13):
        img.putpixel((3, y), light)
        img.putpixel((12, y), dark)
        img.putpixel((4, y), glow if y in (7, 8) else base)
    speckle(img, base, [light], seed, 0.05)
    return img


def wall_stone(seed=3):
    img = canvas(16, 16)
    img.paste((92, 94, 112, 255), (0, 0, 16, 16))
    r = random.Random(seed)
    for y in range(0, 16, 5):
        for x in range(16):
            img.putpixel((x, y), (48, 46, 64, 255))
        off = 0 if (y // 5) % 2 == 0 else 8
        for x in range(off, 16, 8):
            for yy in range(y, min(16, y + 5)):
                img.putpixel((x, yy), (48, 46, 64, 255))
        for x in range(16):
            if x % 8 != off and r.random() < 0.25 and y + 1 < 16:
                img.putpixel((x, y + 1), (122, 124, 142, 255))
    return img


def wall_dark():
    img = canvas(16, 16)
    img.paste((30, 34, 58, 255), (0, 0, 16, 16))
    for y in range(0, 16, 4):
        for x in range(16):
            img.putpixel((x, y), (18, 21, 38, 255))
    for x in range(0, 16, 8):
        for y in range(1, 16, 4):
            img.putpixel((x + 2, y), (76, 94, 132, 255))
    return img


def lab_wall():
    img = canvas(16, 16)
    img.paste((38, 34, 66, 255), (0, 0, 16, 16))
    for y in (0, 15):
        for x in range(16):
            img.putpixel((x, y), (20, 18, 42, 255))
    for x in (0, 15):
        for y in range(16):
            img.putpixel((x, y), (20, 18, 42, 255))
    for x in (3, 12):
        for y in range(2, 14):
            img.putpixel((x, y), (62, 52, 104, 255))
    for x in range(5, 11):
        img.putpixel((x, 7), (78, 220, 230, 255))
        img.putpixel((x, 8), (48, 148, 180, 255))
    img.putpixel((7, 7), (220, 255, 255, 255))
    return img


def barrier():
    img = canvas(16, 16)
    img.paste((18, 12, 34, 255), (0, 0, 16, 16))
    r = random.Random(5)
    for y in range(16):
        for x in range(16):
            if (x + y) % 3 == 0:
                img.putpixel((x, y), (70, 34, 112, 255))
            if r.random() < 0.18:
                img.putpixel((x, y), PINK)
            if r.random() < 0.06:
                img.putpixel((x, y), CYAN)
    for y in (2, 8, 13):
        for x in range(1, 15, 5):
            img.putpixel((x, y), (200, 143, 255, 255))
            img.putpixel((x + 1, y), PINK)
    return img


def fence():
    img = canvas(16, 16)
    for x in (2, 7, 12):
        for y in range(3, 15):
            img.putpixel((x, y), BROWN)
            img.putpixel((x + 1, y), BROWN_DK)
        img.putpixel((x, 3), BROWN_HI)
    for y in (6, 11):
        for x in range(0, 16):
            img.putpixel((x, y), BROWN_HI if y == 6 else BROWN)
            img.putpixel((x, y + 1), BROWN_DK)
    return img


def build():
    tiles = {
        "grass": grass(1, (108, 190, 86, 255), (67, 148, 72, 255), (178, 226, 104, 255)),
        "grass2": grass(2, (101, 181, 82, 255), (62, 140, 69, 255), (168, 220, 100, 255), tall=True),
        "grass_flower": grass(3, (108, 190, 86, 255), (67, 148, 72, 255), (178, 226, 104, 255), flowers=True),
        "village": grass(4, (132, 204, 92, 255), (85, 162, 72, 255), (196, 236, 122, 255)),
        "village2": grass(5, (124, 196, 88, 255), (80, 154, 72, 255), (188, 230, 116, 255), flowers=True),
        "forest": grass(6, (58, 137, 84, 255), (34, 93, 64, 255), (102, 177, 102, 255)),
        "forest2": grass(7, (51, 126, 78, 255), (29, 82, 58, 255), (90, 164, 92, 255), tall=True),
        "deep": grass(8, (42, 104, 76, 255), (25, 66, 58, 255), (86, 145, 100, 255)),
        "deep2": grass(9, (38, 96, 72, 255), (22, 58, 52, 255), (78, 136, 92, 255), tall=True),
        "corrupt": grass(10, (72, 66, 108, 255), (44, 38, 78, 255), (121, 96, 160, 255)),
        "corrupt2": grass(11, (64, 56, 100, 255), (38, 32, 70, 255), (150, 92, 180, 255), tall=True),
        "path": path(20, (204, 166, 104, 255), (158, 118, 70, 255), (234, 202, 136, 255)),
        "path2": path(21, (194, 156, 98, 255), (148, 110, 66, 255), (226, 194, 128, 255)),
        "water0": water(0),
        "water1": water(1),
        "bridge": bridge(),
        "office_floor": office_floor(30, (96, 108, 134, 255), (72, 82, 108, 255), (132, 146, 170, 255)),
        "office_floor2": office_floor(31, (90, 102, 128, 255), (68, 78, 102, 255), (126, 140, 164, 255)),
        "office_carpet": office_floor(32, (64, 82, 114, 255), (48, 62, 92, 255), (92, 118, 152, 255), carpet=True),
        "wall_stone": wall_stone(),
        "wall_dark": wall_dark(),
        "lab_wall": lab_wall(),
        "mine_floor": mine_floor(40, (62, 54, 72, 255), (42, 36, 54, 255), (88, 78, 100, 255)),
        "mine_floor2": mine_floor(41, (56, 48, 66, 255), (38, 32, 50, 255), (80, 70, 92, 255)),
        "rail": rail(),
        "lab_floor": lab_floor(50, (48, 54, 92, 255), (28, 30, 58, 255), (82, 94, 140, 255)),
        "lab_floor2": lab_floor(51, (44, 48, 84, 255), (24, 26, 52, 255), (76, 86, 130, 255), (164, 112, 255, 255)),
        "crystal_floor": lab_floor(52, (62, 52, 108, 255), (34, 28, 70, 255), (108, 86, 170, 255), (94, 230, 255, 255)),
        "arena_floor": lab_floor(53, (44, 34, 82, 255), (24, 18, 52, 255), (86, 62, 144, 255), (255, 107, 154, 255)),
        "arena_floor2": lab_floor(54, (38, 30, 74, 255), (20, 16, 46, 255), (78, 56, 132, 255), (164, 121, 255, 255)),
        "void": tile_base((16, 13, 34, 255), (8, 6, 20, 255), (44, 28, 78, 255), 60, 0.2),
        "void2": tile_base((12, 10, 28, 255), (5, 4, 16, 255), (64, 40, 106, 255), 61, 0.16),
        "barrier": barrier(),
        "fence": fence(),
    }
    for name, img in tiles.items():
        save(img, "tiles", name)
    return len(tiles)


if __name__ == "__main__":
    print("tiles:", build())
