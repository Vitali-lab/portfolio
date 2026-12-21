#!/usr/bin/env python3
"""Environment and prop pixel art for «За пределами кода»."""
from __future__ import annotations

import math
import random

from PIL import Image, ImageDraw

from common import (OUTLINE, INK, WHITE, CREAM, GOLD, GOLD_HI, GOLD_LO, TEAL, TEAL_DK, CYAN,
                    CYAN_DK, PINK, PURPLE, VIOLET, VIOLET_DK, RED, RED_DK, GREEN, GREEN_MID,
                    GREEN_DK, GREEN_LIME, BROWN, BROWN_DK, BROWN_HI, canvas, save, rr, ell, poly,
                    dot, dither, OUT, DOCS)


def tree(seed=1, corrupt=False, pine=False, scale=1.0):
    w, h = (32, 46) if not pine else (28, 50)
    img = canvas(w, h)
    d = ImageDraw.Draw(img)
    if corrupt:
        c_dark, c_mid, c_hi, c_edge = (44, 28, 78, 255), (92, 54, 146, 255), (166, 108, 224, 255), (28, 18, 54, 255)
    else:
        c_dark, c_mid, c_hi, c_edge = (28, 78, 58, 255), (52, 132, 78, 255), (116, 190, 96, 255), (22, 48, 48, 255)
    # trunk
    tw = 6 if not pine else 5
    tx = w // 2 - tw // 2
    rr(d, (tx, h - 15, tx + tw - 1, h - 2), (104, 64, 44, 255) if not corrupt else (66, 42, 74, 255), 1)
    for y in range(h - 13, h - 3, 3):
        d.line((tx + 1, y, tx + tw - 2, y), fill=(72, 42, 34, 255) if not corrupt else (42, 26, 52, 255))
    d.point((tx + 1, h - 4), fill=(164, 108, 64, 255))
    # roots
    d.point((tx - 2, h - 2), fill=c_edge)
    d.point((tx + tw + 1, h - 2), fill=c_edge)
    if pine:
        for i, (yy, half) in enumerate(((6, 5), (14, 8), (23, 11), (33, 13))):
            poly(d, [(w // 2, yy), (w // 2 - half, yy + 14), (w // 2 + half, yy + 14)], c_mid, c_edge)
            d.line((w // 2, yy + 1, w // 2 - 2, yy + 9), fill=c_hi)
            for x in range(w // 2 - half + 3, w // 2 + half - 2, 4):
                d.point((x, yy + 12), fill=c_dark)
    else:
        # chunky canopy clusters
        blobs = [(9, 1, 13, 12), (19, 4, 12, 12), (3, 11, 13, 12), (15, 13, 14, 13), (7, 21, 15, 12)]
        for bx, by, bw, bh in blobs:
            ell(d, (bx, by, bx + bw, by + bh), c_mid, c_edge, 2)
        # shadow + highlights
        for bx, by, bw, bh in blobs:
            d.arc((bx + 2, by + 2, bx + bw - 2, by + bh - 2), 195, 330, fill=c_hi, width=2)
            d.arc((bx + 3, by + 5, bx + bw - 3, by + bh - 2), 20, 140, fill=c_dark, width=2)
        for _ in range(18):
            r = random.Random(seed * 31 + _)
            x, y = r.randrange(5, w - 5), r.randrange(6, 34)
            if img.getpixel((x, y))[3]:
                dot(img, x, y, c_dark if r.random() < 0.5 else c_hi)
    if corrupt:
        r = random.Random(seed + 44)
        for _ in range(16):
            x, y = r.randrange(w), r.randrange(4, h - 10)
            if red_pixel := img.getpixel((x, y))[3]:
                col = r.choice([PINK, CYAN, (255, 223, 106, 255), (255, 255, 255, 255)])
                dot(img, x, y, col)
                if r.random() < 0.35:
                    dot(img, x + r.randint(2, 5), y - r.randint(1, 3), col)
    return img


def bush(corrupt=False, seed=2):
    img = canvas(18, 14)
    d = ImageDraw.Draw(img)
    c = ((82, 50, 138, 255), (132, 84, 196, 255), (198, 142, 240, 255)) if corrupt else ((38, 104, 64, 255), (74, 158, 86, 255), (140, 206, 106, 255))
    edge = (28, 18, 54, 255) if corrupt else (22, 52, 42, 255)
    ell(d, (1, 3, 12, 12), c[1], edge, 1)
    ell(d, (6, 2, 17, 12), c[1], edge, 1)
    ell(d, (4, 5, 14, 13), c[0], edge, 1)
    d.arc((4, 3, 12, 9), 190, 330, fill=c[2], width=1)
    d.point((10, 4), fill=c[2])
    d.point((2, 6), fill=c[2])
    if corrupt:
        for x, y in ((8, 9), (15, 8), (11, 2)):
            dot(img, x, y, PINK if x % 2 else CYAN)
    return img


def rock(corrupt=False, seed=3):
    img = canvas(18, 14)
    d = ImageDraw.Draw(img)
    body = (96, 70, 140, 255) if corrupt else (132, 134, 148, 255)
    hi = (176, 132, 226, 255) if corrupt else (188, 192, 204, 255)
    lo = (54, 38, 92, 255) if corrupt else (78, 80, 98, 255)
    poly(d, [(2, 12), (4, 5), (8, 2), (13, 3), (16, 8), (15, 12)], body, OUTLINE)
    poly(d, [(5, 6), (8, 3), (12, 4), (9, 7)], hi)
    poly(d, [(9, 8), (15, 9), (14, 11), (6, 11)], lo)
    d.line((3, 12, 15, 12), fill=(42, 36, 56, 255))
    if corrupt:
        for x, y in ((7, 8), (12, 6), (10, 10)):
            dot(img, x, y, PINK if x % 2 else CYAN)
    return img


def house_base(w, h, wall_c, roof_c, roof_dk, roof_hi, seed=1, door_c=(92, 56, 40, 255), window_c=(255, 220, 120, 255)):
    img = canvas(w, h)
    d = ImageDraw.Draw(img)
    # body
    rr(d, (4, 24, w - 5, h - 4), wall_c, 2, OUTLINE, 2)
    # plaster / stone speckles
    r = random.Random(seed)
    for _ in range(w):
        x, y = r.randrange(8, w - 8), r.randrange(30, h - 8)
        dot(img, x, y, (255, 255, 255, 30) if r.random() < 0.5 else (20, 20, 40, 50))
    # roof (overhang)
    rr(d, (1, 5, w - 2, 30), roof_c, 3, OUTLINE, 2)
    # shingles
    for y in range(9, 29, 4):
        d.line((4, y, w - 5, y), fill=roof_dk)
        for x in range(5 + (y // 4 % 2) * 3, w - 5, 7):
            d.line((x, y, x, min(y + 3, 28)), fill=roof_dk)
            d.point((x + 1, y + 1), fill=roof_hi)
    # gable trim
    d.line((2, 29, w - 3, 29), fill=roof_hi)
    d.line((2, 30, w - 3, 30), fill=OUTLINE)
    # door
    dx = w // 2 - 5
    rr(d, (dx, h - 18, dx + 10, h - 4), door_c, 1, OUTLINE, 1)
    d.rectangle((dx + 2, h - 16, dx + 8, h - 5), outline=(60, 36, 28, 255))
    dot(img, dx + 8, h - 11, GOLD_HI)
    # windows
    for wx in (9, w - 19):
        if wx < dx - 4 or wx > dx + 14:
            rr(d, (wx, 35, wx + 9, 44), window_c, 1, OUTLINE, 1)
            d.line((wx + 4, 36, wx + 4, 43), fill=OUTLINE)
            d.line((wx + 1, 39, wx + 8, 39), fill=OUTLINE)
            d.point((wx + 2, 37), fill=WHITE)
    # flower box
    if w >= 56:
        for fx in (10, w - 18):
            d.line((fx - 1, 45, fx + 9, 45), fill=(70, 44, 32, 255))
            for i, col in enumerate((PINK, GOLD, WHITE)):
                dot(img, fx + 1 + i * 3, 44, col)
    # stones at bottom
    d.line((5, h - 4, w - 6, h - 4), fill=(40, 34, 56, 255))
    return img, d


def house_elder():
    img, d = house_base(64, 58, (158, 146, 122, 255), (74, 84, 112, 255), (44, 50, 78, 255), (118, 132, 160, 255), 5)
    # emblem: leaf / logic rune above door
    cx = 32
    d.rectangle((cx - 5, 21, cx + 4, 27), fill=(27, 21, 38, 255), outline=(118, 132, 160, 255))
    d.line((cx, 22, cx, 26), fill=GREEN_LIME)
    d.line((cx - 2, 23, cx + 2, 25), fill=GREEN_LIME)
    d.line((cx + 2, 23, cx - 2, 25), fill=GREEN_LIME)
    img = _stone_accents(img, 5)
    return img


def _stone_accents(img, seed=1):
    r = random.Random(seed)
    d = ImageDraw.Draw(img)
    for _ in range(26):
        x, y = r.randrange(6, img.width - 6), r.randrange(32, img.height - 7)
        if img.getpixel((x, y))[3] and img.getpixel((x, y))[:3] not in ((92, 56, 40),):
            d.point((x, y), fill=(88, 84, 100, 90))
    return img


def shop_boris():
    img = canvas(60, 50)
    d = ImageDraw.Draw(img)
    # wooden stall
    rr(d, (5, 25, 54, 46), (126, 84, 52, 255), 2, OUTLINE, 2)
    for x in range(9, 52, 7):
        d.line((x, 27, x, 45), fill=(94, 60, 40, 255))
    # counter
    rr(d, (2, 31, 57, 37), (168, 116, 68, 255), 1, OUTLINE, 2)
    d.line((4, 32, 55, 32), fill=BROWN_HI)
    # awning stripes
    for i in range(7):
        x0 = 2 + i * 8
        col = (132, 76, 202, 255) if i % 2 == 0 else (232, 216, 255, 255)
        poly(d, [(x0, 8), (x0 + 8, 8), (x0 + 7, 24), (x0 + 1, 24)], col, OUTLINE)
        d.point((x0 + 2, 10), fill=WHITE)
    # sign board
    rr(d, (19, 1, 42, 9), (54, 38, 80, 255), 1, OUTLINE, 1)
    # potion motif
    ell(d, (27, 3, 34, 8), (196, 108, 255, 255), None, 0)
    d.rectangle((29, 1, 32, 3), fill=WHITE)
    # bottles on counter
    for bx, col in ((11, CYAN), (17, PINK), (42, GOLD), (48, GREEN_LIME)):
        d.rectangle((bx, 27, bx + 2, 32), fill=col, outline=OUTLINE)
        d.point((bx + 1, 28), fill=WHITE)
        d.point((bx + 1, 26), fill=CREAM)
    # crate at right
    rr(d, (50, 38, 59, 47), (98, 64, 42, 255), 1, OUTLINE, 1)
    d.line((50, 42, 59, 42), fill=BROWN_DK)
    return img


def workshop_gregor():
    img, d = house_base(66, 54, (104, 98, 112, 255), (112, 62, 48, 255), (70, 36, 34, 255), (168, 102, 70, 255), 7)
    # chimney + smoke/sparks
    rr(d, (46, 1, 55, 18), (88, 82, 98, 255), 1, OUTLINE, 1)
    d.rectangle((48, 4, 53, 5), fill=(56, 50, 68, 255))
    # big warm forge window instead of normal
    rr(d, (9, 33, 24, 46), (255, 160, 64, 255), 1, OUTLINE, 2)
    d.rectangle((12, 36, 21, 44), fill=(255, 214, 110, 255))
    d.line((13, 38, 15, 44), fill=(255, 248, 200, 255))
    d.line((18, 36, 16, 41), fill=(255, 248, 200, 255))
    # anvil emblem
    d.rectangle((52, 35, 61, 41), fill=(30, 30, 44, 255), outline=(160, 168, 184, 255))
    poly(d, [(53, 35), (62, 35), (59, 38), (56, 38), (56, 41), (59, 41), (59, 43), (53, 43)], (168, 176, 192, 255), OUTLINE)
    # sparks
    for x, y in ((28, 23), (41, 26), (31, 18), (44, 21)):
        dot(img, x, y, GOLD_HI)
    return _stone_accents(img, 7)


def tavern():
    img, d = house_base(74, 58, (142, 110, 80, 255), (96, 58, 50, 255), (58, 34, 36, 255), (154, 92, 70, 255), 9, window_c=(255, 206, 104, 255))
    # timber beams
    for x in (8, 24, 48, 65):
        d.line((x, 33, x, 53), fill=(78, 48, 38, 255))
    d.line((6, 34, 68, 34), fill=(78, 48, 38, 255))
    d.line((6, 50, 68, 50), fill=(78, 48, 38, 255))
    # hanging mug sign
    d.line((37, 31, 37, 35), fill=OUTLINE)
    rr(d, (30, 35, 44, 44), (48, 34, 54, 255), 1, OUTLINE, 1)
    d.rectangle((34, 38, 39, 42), fill=GOLD)
    d.arc((39, 38, 43, 42), -90, 90, fill=GOLD)
    d.point((34, 37), fill=WHITE)
    return img


def house_small(seed=11):
    img, d = house_base(50, 46, (168, 156, 132, 255), (86, 72, 112, 255) if seed % 2 else (102, 74, 62, 255), (52, 42, 76, 255) if seed % 2 else (64, 42, 42, 255), (132, 116, 160, 255) if seed % 2 else (156, 112, 90, 255), seed)
    return _stone_accents(img, seed)


def well():
    img = canvas(26, 30)
    d = ImageDraw.Draw(img)
    # roof posts
    for x in (4, 20):
        d.line((x, 5, x, 24), fill=(92, 58, 42, 255), width=2)
    # roof
    poly(d, [(1, 8), (13, 1), (25, 8)], (72, 86, 114, 255), OUTLINE)
    d.line((3, 7, 13, 2), fill=(118, 134, 160, 255))
    d.line((3, 9, 23, 9), fill=OUTLINE)
    # stone ring
    ell(d, (2, 16, 24, 29), (136, 138, 152, 255), OUTLINE, 2)
    ell(d, (6, 18, 20, 25), (28, 34, 56, 255), OUTLINE, 1)
    ell(d, (8, 20, 18, 24), (48, 146, 206, 255), None, 0)
    d.arc((8, 22, 18, 27), 20, 160, fill=(146, 224, 255, 255))
    for x, y in ((3, 22), (21, 21), (5, 26), (19, 27), (12, 28), (12, 17)):
        dot(img, x, y, (80, 82, 98, 255))
    # rope
    d.line((13, 10, 13, 14), fill=CREAM)
    d.rectangle((11, 14, 15, 17), fill=(110, 74, 48, 255), outline=OUTLINE)
    return img


def sign():
    img = canvas(16, 22)
    d = ImageDraw.Draw(img)
    d.rectangle((7, 10, 8, 20), fill=(88, 56, 40, 255), outline=OUTLINE)
    rr(d, (1, 2, 14, 12), (170, 118, 72, 255), 1, OUTLINE, 1)
    d.line((3, 5, 11, 5), fill=(92, 58, 42, 255))
    d.line((3, 8, 9, 8), fill=(92, 58, 42, 255))
    d.point((12, 5), fill=GOLD)
    d.line((2, 19, 6, 19), fill=(54, 42, 36, 255))
    return img


def terminal(seed=1, on=False, w=22, h=28):
    img = canvas(w, h)
    d = ImageDraw.Draw(img)
    # pedestal
    rr(d, (3, h - 8, w - 4, h - 2), (58, 64, 92, 255), 1, OUTLINE, 1)
    rr(d, (4, 6, w - 5, h - 8), (38, 42, 68, 255), 2, OUTLINE, 2)
    screen = (36, 232, 206, 255) if on else (26, 110, 112, 255)
    rr(d, (6, 8, w - 7, h - 13), (10, 22, 32, 255), 1, OUTLINE, 1)
    for y in range(10, h - 14, 3):
        for x in range(8, w - 9, 3):
            if (x + y + seed) % 4 != 0:
                d.point((x, y), fill=screen)
    d.line((8, 11, w - 12, 11), fill=screen)
    d.line((9, 14, w - 13, 14), fill=screen)
    if on:
        glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        gd.ellipse((1, 2, w - 2, h - 8), fill=(54, 230, 200, 32))
        img = Image.alpha_composite(glow, img)
        d = ImageDraw.Draw(img)
        for x, y in ((w - 4, 9), (4, 12), (w - 5, 16)):
            dot(img, x, y, screen)
    # keys
    for x in range(8, w - 10, 3):
        dot(img, x, h - 5, (150, 160, 190, 255))
    return img


def portal(frame=0):
    img = canvas(36, 52)
    d = ImageDraw.Draw(img)
    cx, cy = 18, 27
    for rad, col in ((16, (36, 16, 74, 255)), (13, VIOLET), (10, (92, 214, 232, 255)), (7, CYAN), (4, WHITE)):
        rx = rad
        ry = int(rad * 1.42)
        d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=col, outline=OUTLINE if rad == 16 else None, width=2)
    # swirl pixels
    r = random.Random(100 + frame)
    for _ in range(28):
        a = r.random() * 6.283
        rr_ = r.uniform(2, 12)
        x = int(cx + math.cos(a) * rr_ * 0.9)
        y = int(cy + math.sin(a) * rr_ * 1.35)
        if 0 <= x < 36 and 0 <= y < 52:
            dot(img, x, y, r.choice([PINK, PURPLE, CYAN, WHITE, GOLD]))
    # floating fragments
    for fx, fy, c in ((2, 8, PINK), (32, 14, CYAN), (4, 41, PURPLE), (31, 42, GOLD)):
        d.rectangle((fx, fy, fx + 2, fy + 1), fill=c)
    return img


def pillar():
    img = canvas(18, 34)
    d = ImageDraw.Draw(img)
    rr(d, (3, 3, 14, 30), (120, 122, 142, 255), 1, OUTLINE, 2)
    rr(d, (1, 27, 16, 32), (86, 88, 108, 255), 1, OUTLINE, 1)
    rr(d, (2, 1, 15, 5), (146, 148, 168, 255), 1, OUTLINE, 1)
    # rune inset
    rr(d, (6, 9, 11, 23), (36, 34, 62, 255), 1, OUTLINE, 1)
    d.line((6, 12, 5, 12), fill=OUTLINE)
    for y in (11, 16, 21):
        d.point((8, y), fill=(120, 122, 142, 255))
    for x, y in ((2, 6), (15, 10), (4, 24), (13, 22)):
        dot(img, x, y, (78, 80, 100, 255))
    return img


def lever(on=False):
    img = canvas(18, 20)
    d = ImageDraw.Draw(img)
    rr(d, (3, 12, 14, 18), (82, 86, 108, 255), 1, OUTLINE, 1)
    d.rectangle((8, 12, 9, 14), fill=(150, 160, 180, 255))
    if on:
        d.line((9, 13, 13, 4), fill=(178, 188, 204, 255), width=2)
        ell(d, (10, 1, 15, 5), RED, OUTLINE, 1)
        dot(img, 12, 2, (255, 190, 190, 255))
        for x, y in ((4, 6), (3, 10), (15, 12)):
            dot(img, x, y, (94, 230, 255, 255))
    else:
        d.line((9, 13, 5, 4), fill=(178, 188, 204, 255), width=2)
        ell(d, (3, 1, 8, 5), (108, 122, 140, 255), OUTLINE, 1)
    return img


def chest(open_=False):
    img = canvas(22, 20)
    d = ImageDraw.Draw(img)
    rr(d, (2, 8, 19, 17), (126, 82, 48, 255), 1, OUTLINE, 2)
    d.rectangle((4, 10, 17, 16), fill=(94, 58, 40, 255), outline=(62, 38, 30, 255))
    d.line((3, 12, 18, 12), fill=GOLD_LO)
    d.rectangle((9, 11, 12, 14), fill=GOLD, outline=OUTLINE)
    if open_:
        poly(d, [(2, 8), (4, 2), (17, 2), (19, 8)], (156, 112, 64, 255), OUTLINE)
        d.line((5, 4, 16, 4), fill=GOLD_LO)
        for x in range(5, 17, 2):
            dot(img, x, 7, GOLD_HI)
        for x, y, c in ((5, 14, CYAN), (16, 14, GOLD), (8, 6, WHITE)):
            dot(img, x, y, c)
    else:
        poly(d, [(2, 8), (4, 3), (17, 3), (19, 8)], (156, 112, 64, 255), OUTLINE)
        d.line((5, 5, 16, 5), fill=GOLD_LO)
    return img


def fragment():
    img = canvas(22, 22)
    d = ImageDraw.Draw(img)
    glow = Image.new("RGBA", (22, 22), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((1, 1, 20, 20), fill=(94, 230, 255, 64))
    img = Image.alpha_composite(glow, img)
    d = ImageDraw.Draw(img)
    poly(d, [(11, 2), (18, 8), (15, 17), (8, 19), (4, 10)], CYAN, OUTLINE)
    poly(d, [(11, 4), (15, 9), (11, 15), (7, 10)], WHITE)
    poly(d, [(11, 6), (13, 10), (11, 13), (9, 10)], PURPLE)
    for x, y in ((3, 4), (19, 12), (6, 19), (16, 3)):
        dot(img, x, y, GOLD_HI)
    return img


def desk(w=34, h=22, monitor=False, director=False, seed=1):
    img = canvas(w + (16 if director else 0), h)
    d = ImageDraw.Draw(img)
    if director:
        w2 = w + 16
        rr(d, (1, 8, w2 - 2, h - 2), (72, 52, 46, 255), 2, OUTLINE, 2)
        d.rectangle((4, 10, w2 - 5, h - 4), fill=(96, 68, 54, 255), outline=(52, 36, 36, 255))
        d.line((7, 12, w2 - 8, 12), fill=(142, 100, 72, 255))
        # dual monitors
        for mx in (8, w2 - 28):
            rr(d, (mx, 1, mx + 20, 14), (32, 36, 56, 255), 1, OUTLINE, 1)
            d.rectangle((mx + 2, 3, mx + 18, 11), fill=(14, 24, 36, 255))
            d.line((mx + 4, 5, mx + 14, 5), fill=(84, 230, 206, 255))
            d.line((mx + 4, 8, mx + 10, 8), fill=(255, 108, 160, 255))
        # keyboard
        rr(d, (w2 // 2 - 10, 15, w2 // 2 + 10, 19), (170, 178, 196, 255), 1, OUTLINE, 1)
        for x in range(w2 // 2 - 8, w2 // 2 + 9, 3):
            dot(img, x, 17, (90, 98, 120, 255))
        # name plate
        rr(d, (w2 // 2 - 12, 20, w2 // 2 + 12, 24), (214, 178, 92, 255), 1, OUTLINE, 1)
        d.line((w2 // 2 - 8, 22, w2 // 2 + 8, 22), fill=(86, 58, 30, 255))
        return img
    rr(d, (1, 8, w - 2, h - 2), (128, 112, 102, 255), 2, OUTLINE, 2)
    d.rectangle((4, 10, w - 5, h - 4), fill=(154, 136, 122, 255), outline=(86, 72, 72, 255))
    d.line((6, 12, w - 7, 12), fill=(196, 178, 158, 255))
    # drawers
    rr(d, (w - 12, 13, w - 5, h - 4), (102, 86, 80, 255), 1, OUTLINE, 1)
    d.line((w - 10, 15, w - 7, 15), fill=GOLD_LO)
    if monitor:
        rr(d, (w // 2 - 8, 0, w // 2 + 9, 13), (34, 38, 58, 255), 1, OUTLINE, 1)
        d.rectangle((w // 2 - 6, 2, w // 2 + 7, 10), fill=(12, 26, 36, 255))
        cols = ((94, 230, 255, 255), (255, 108, 160, 255), (255, 220, 110, 255))
        for i, y in enumerate((4, 6, 8)):
            d.line((w // 2 - 4, y, w // 2 + 2 + (i * 2) % 4, y), fill=cols[(i + seed) % 3])
        d.rectangle((w // 2 - 3, 12, w // 2 + 4, 13), fill=(92, 98, 120, 255))
    # keyboard / mouse
    rr(d, (6, 14, 18, 17), (180, 188, 206, 255), 1, OUTLINE, 1)
    for x in range(7, 18, 3):
        dot(img, x, 15, (92, 98, 120, 255))
    ell(d, (21, 14, 24, 17), (188, 196, 214, 255), OUTLINE, 1)
    return img


def server():
    img = canvas(18, 30)
    d = ImageDraw.Draw(img)
    rr(d, (2, 1, 15, 28), (42, 46, 72, 255), 1, OUTLINE, 2)
    for y in range(4, 26, 4):
        d.rectangle((4, y, 13, y + 2), fill=(22, 26, 44, 255))
        d.point((5 + (y // 4) % 3, y + 1), fill=CYAN if y % 8 else PINK)
        d.line((10, y + 1, 12, y + 1), fill=(78, 94, 126, 255))
    d.line((4, 27, 13, 27), fill=(20, 22, 38, 255))
    return img


def printer():
    img = canvas(22, 20)
    d = ImageDraw.Draw(img)
    rr(d, (2, 5, 19, 17), (150, 156, 172, 255), 2, OUTLINE, 2)
    rr(d, (5, 1, 16, 7), (222, 224, 226, 255), 1, OUTLINE, 1)
    d.line((7, 2, 14, 2), fill=(150, 156, 172, 255))
    d.rectangle((5, 10, 16, 19), fill=WHITE, outline=OUTLINE)
    for y in (12, 14, 16):
        d.line((7, y, 14, y), fill=(130, 136, 154, 255))
    d.point((17, 8), fill=GREEN_LIME)
    d.point((4, 8), fill=PINK)
    return img


def plant():
    img = canvas(18, 28)
    d = ImageDraw.Draw(img)
    rr(d, (5, 18, 12, 26), (142, 86, 58, 255), 1, OUTLINE, 1)
    d.line((4, 18, 13, 18), fill=(170, 108, 70, 255))
    for pts, col in ((((9, 18), (4, 9), (2, 12), (6, 18)), GREEN_MID), (((9, 18), (12, 5), (16, 8), (12, 18)), GREEN_MID), (((9, 18), (8, 2), (11, 4), (11, 18)), GREEN), (((9, 18), (14, 12), (16, 16), (11, 19)), GREEN_DK), (((9, 18), (3, 13), (3, 17), (7, 19)), GREEN_DK)):
        poly(d, list(pts), col, OUTLINE)
    d.line((9, 17, 9, 7), fill=GREEN_LIME)
    return img


def office_chair():
    img = canvas(18, 20)
    d = ImageDraw.Draw(img)
    rr(d, (3, 1, 14, 11), (56, 76, 112, 255), 2, OUTLINE, 1)
    d.line((5, 3, 12, 3), fill=(94, 122, 164, 255))
    rr(d, (2, 10, 15, 15), (72, 98, 138, 255), 1, OUTLINE, 1)
    d.line((9, 15, 9, 18), fill=(60, 64, 84, 255), width=2)
    d.line((4, 18, 14, 18), fill=(60, 64, 84, 255), width=2)
    return img


def bookshelf():
    img = canvas(30, 32)
    d = ImageDraw.Draw(img)
    rr(d, (1, 1, 28, 30), (102, 68, 48, 255), 1, OUTLINE, 2)
    for row, y in enumerate((4, 13, 22)):
        d.rectangle((3, y, 26, y + 7), fill=(54, 36, 36, 255))
        x = 4
        cols = [RED, TEAL, GOLD, PURPLE, CYAN, GREEN, PINK, (226, 196, 150, 255)]
        rr_ = random.Random(row * 7 + 3)
        while x < 24:
            w = rr_.choice((2, 2, 3))
            h = rr_.choice((5, 6, 7))
            col = rr_.choice(cols)
            d.rectangle((x, y + 7 - h, x + w - 1, y + 6), fill=col, outline=OUTLINE)
            d.point((x, y + 7 - h), fill=WHITE)
            x += w + 1
    return img


def couch():
    img = canvas(44, 24)
    d = ImageDraw.Draw(img)
    rr(d, (2, 5, 41, 21), (72, 92, 132, 255), 3, OUTLINE, 2)
    rr(d, (5, 8, 38, 16), (96, 120, 164, 255), 2, OUTLINE, 1)
    d.line((21, 9, 21, 15), fill=(60, 78, 116, 255))
    rr(d, (1, 9, 8, 22), (82, 104, 146, 255), 2, OUTLINE, 2)
    rr(d, (35, 9, 42, 22), (82, 104, 146, 255), 2, OUTLINE, 2)
    d.line((10, 19, 33, 19), fill=(52, 68, 104, 255))
    return img


def small_item(name):
    img = canvas(14, 14)
    d = ImageDraw.Draw(img)
    if name == "mug":
        rr(d, (3, 4, 10, 11), (222, 224, 230, 255), 1, OUTLINE, 1)
        d.arc((8, 5, 13, 10), -80, 80, fill=OUTLINE)
        d.line((4, 6, 9, 6), fill=(120, 128, 150, 255))
        d.line((6, 2, 5, 3), fill=(180, 190, 210, 255))
        d.line((8, 1, 7, 3), fill=(180, 190, 210, 255))
    elif name == "dino":
        d.rectangle((3, 7, 10, 11), fill=(94, 196, 122, 255), outline=OUTLINE)
        d.rectangle((8, 3, 11, 8), fill=(94, 196, 122, 255), outline=OUTLINE)
        d.point((10, 4), fill=WHITE)
        d.line((3, 7, 1, 5), fill=OUTLINE)
        d.line((5, 11, 4, 13), fill=OUTLINE)
        d.line((8, 11, 9, 13), fill=OUTLINE)
    elif name == "note":
        poly(d, [(2, 2), (11, 2), (12, 11), (3, 12)], (255, 240, 148, 255), OUTLINE)
        for y in (5, 7, 9):
            d.line((4, y, 9, y), fill=(130, 106, 70, 255))
        d.point((10, 2), fill=RED)
    elif name == "usb":
        rr(d, (4, 5, 10, 12), (188, 198, 220, 255), 1, OUTLINE, 1)
        d.rectangle((5, 2, 9, 5), fill=(228, 232, 240, 255), outline=OUTLINE)
        d.rectangle((4, 6, 10, 8), fill=RED)
        d.point((7, 10), fill=CYAN)
    elif name == "book":
        rr(d, (2, 3, 12, 11), (64, 116, 206, 255), 1, OUTLINE, 1)
        d.line((3, 5, 3, 9), fill=(220, 228, 244, 255))
        d.line((5, 6, 10, 6), fill=GOLD_HI)
        d.line((5, 8, 8, 8), fill=WHITE)
    elif name == "folder":
        poly(d, [(1, 4), (6, 4), (8, 6), (13, 6), (13, 12), (1, 12)], (224, 164, 66, 255), OUTLINE)
        d.line((3, 8, 9, 8), fill=(255, 240, 180, 255))
    elif name == "file":
        poly(d, [(3, 2), (9, 2), (12, 5), (12, 12), (3, 12)], WHITE, OUTLINE)
        d.line((5, 6, 10, 6), fill=(120, 128, 150, 255))
        d.line((5, 8, 10, 8), fill=(120, 128, 150, 255))
        d.line((5, 10, 8, 10), fill=(120, 128, 150, 255))
    elif name == "shard":
        poly(d, [(7, 1), (11, 6), (9, 12), (4, 10), (3, 5)], (96, 220, 255, 255), OUTLINE)
        d.line((7, 3, 8, 8), fill=WHITE)
    elif name == "potion":
        rr(d, (5, 2, 8, 5), (232, 234, 240, 255), 1, OUTLINE, 1)
        ell(d, (3, 5, 10, 12), (232, 94, 134, 255), OUTLINE, 1)
        d.rectangle((5, 7, 8, 9), fill=(255, 180, 190, 255))
        d.point((4, 9), fill=GOLD_HI)
    elif name == "herb":
        glow = Image.new("RGBA", (14, 14), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        gd.ellipse((1, 1, 12, 12), fill=(140, 255, 170, 70))
        img = Image.alpha_composite(glow, img)
        d = ImageDraw.Draw(img)
        d.line((7, 12, 7, 5), fill=(54, 138, 86, 255))
        poly(d, [(7, 6), (3, 4), (2, 7), (7, 9)], (146, 230, 112, 255), OUTLINE)
        poly(d, [(7, 8), (11, 5), (12, 8), (7, 10)], (112, 206, 96, 255), OUTLINE)
        dot(img, 4, 2, (214, 255, 190, 255))
        dot(img, 11, 2, (214, 255, 190, 255))
    elif name == "gear":
        for a in range(8):
            ang = a * math.pi / 4
            gx = int(7 + math.cos(ang) * 5)
            gy = int(7 + math.sin(ang) * 5)
            d.rectangle((gx - 1, gy - 1, gx + 1, gy + 1), fill=(184, 192, 208, 255), outline=OUTLINE)
        ell(d, (3, 3, 10, 10), (206, 214, 228, 255), OUTLINE, 1)
        ell(d, (5, 5, 8, 8), (72, 78, 98, 255), OUTLINE, 1)
        dot(img, 5, 4, WHITE)
    elif name == "key":
        ell(d, (1, 4, 7, 10), None, None, 0)
        d.ellipse((2, 5, 7, 10), outline=GOLD, width=2)
        d.line((7, 7, 13, 7), fill=GOLD, width=2)
        d.line((10, 7, 10, 10), fill=GOLD, width=1)
        d.line((12, 7, 12, 9), fill=GOLD, width=1)
        dot(img, 4, 6, GOLD_HI)
    elif name == "relic":
        poly(d, [(7, 1), (12, 5), (10, 12), (4, 11), (2, 5)], (255, 107, 154, 255), OUTLINE)
        poly(d, [(7, 3), (10, 6), (8, 10), (5, 9), (4, 6)], (255, 220, 238, 255))
        d.line((7, 4, 7, 9), fill=WHITE)
    return img


def minecart():
    img = canvas(26, 20)
    d = ImageDraw.Draw(img)
    poly(d, [(2, 6), (23, 6), (20, 15), (5, 15)], (112, 118, 138, 255), OUTLINE)
    for x in (6, 12, 18):
        d.line((x, 7, x - 1, 14), fill=(72, 78, 98, 255))
    d.line((3, 8, 22, 8), fill=(156, 164, 184, 255))
    for cx in (7, 19):
        ell(d, (cx - 3, 13, cx + 3, 19), (50, 52, 68, 255), OUTLINE, 1)
        d.point((cx, 16), fill=(150, 160, 180, 255))
    # crystal cargo
    poly(d, [(9, 6), (12, 1), (15, 6)], CYAN, OUTLINE)
    poly(d, [(14, 6), (17, 2), (19, 6)], PURPLE, OUTLINE)
    return img


def crystal(glow=False, corrupt=False):
    img = canvas(20, 28)
    d = ImageDraw.Draw(img)
    c1 = (255, 112, 176, 255) if corrupt else CYAN
    c2 = (255, 206, 238, 255) if corrupt else WHITE
    c3 = (156, 64, 126, 255) if corrupt else CYAN_DK
    poly(d, [(10, 2), (16, 12), (13, 25), (6, 24), (3, 11)], c1, OUTLINE)
    poly(d, [(10, 4), (13, 12), (10, 22), (6, 12)], c2)
    poly(d, [(13, 12), (16, 12), (13, 24), (10, 22)], c3)
    d.line((8, 16, 8, 21), fill=WHITE)
    # base rocks
    ell(d, (2, 22, 18, 28), (72, 62, 98, 255), OUTLINE, 1)
    for x, y in ((5, 23), (14, 25), (9, 24)):
        dot(img, x, y, c3)
    if glow:
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(layer)
        gd.ellipse((0, 2, 20, 26), fill=(*c1[:3], 42))
        img = Image.alpha_composite(layer, img)
    return img


def lab_console():
    img = canvas(26, 24)
    d = ImageDraw.Draw(img)
    rr(d, (2, 6, 23, 21), (52, 58, 92, 255), 2, OUTLINE, 2)
    rr(d, (4, 1, 21, 14), (26, 30, 54, 255), 2, OUTLINE, 2)
    d.rectangle((6, 3, 19, 11), fill=(10, 20, 34, 255))
    for i, y in enumerate((5, 7, 9)):
        d.line((8, y, 8 + 4 + i * 2, y), fill=(94, 230, 255, 255) if i != 1 else (255, 108, 160, 255))
    for x in range(6, 20, 3):
        d.point((x, 17), fill=(164, 121, 255, 255))
    d.line((20, 19, 22, 19), fill=CYAN)
    d.point((4, 19), fill=GREEN_LIME)
    return img


def lab_pod(glow=False, broken=False):
    img = canvas(28, 40)
    d = ImageDraw.Draw(img)
    rr(d, (3, 10, 24, 37), (64, 70, 108, 255), 3, OUTLINE, 2)
    rr(d, (5, 12, 22, 33), (20, 32, 54, 255), 2, OUTLINE, 2)
    if not broken:
        rr(d, (7, 14, 20, 31), (38, 142, 170, 255), 2, OUTLINE, 1)
        c = CYAN if not glow else WHITE
        d.ellipse((10, 18, 17, 27), fill=c)
        d.arc((8, 15, 19, 24), 200, 330, fill=WHITE)
    else:
        rr(d, (7, 20, 20, 31), (8, 10, 22, 255), 2, OUTLINE, 1)
        for x, y in ((8, 15), (13, 17), (18, 14), (11, 23), (17, 25)):
            d.rectangle((x, y, x + 2, y + 1), fill=PINK if x % 2 else CYAN)
    rr(d, (1, 36, 26, 39), (42, 44, 72, 255), 1, OUTLINE, 1)
    rr(d, (6, 2, 21, 11), (54, 60, 96, 255), 2, OUTLINE, 2)
    d.line((10, 6, 17, 6), fill=(94, 230, 255, 255))
    return img


def memory_rift():
    img = canvas(28, 36)
    d = ImageDraw.Draw(img)
    d.ellipse((2, 2, 25, 34), fill=(20, 14, 42, 255), outline=OUTLINE, width=2)
    for i, (rx, ry, col) in enumerate(((10, 15, VIOLET), (7, 11, PURPLE), (4, 7, PINK), (2, 3, WHITE))):
        d.ellipse((14 - rx, 18 - ry, 14 + rx, 18 + ry), fill=col)
    for x, y, c in ((2, 8, CYAN), (25, 14, PINK), (4, 28, PURPLE), (23, 29, GOLD), (13, 1, CYAN)):
        d.rectangle((x, y, x + 2, y + 1), fill=c)
    return img


def mine_entrance():
    img = canvas(60, 52)
    d = ImageDraw.Draw(img)
    # rock mound
    poly(d, [(2, 50), (6, 28), (16, 12), (30, 4), (44, 12), (54, 28), (58, 50)], (74, 68, 96, 255), OUTLINE)
    poly(d, [(9, 49), (13, 31), (22, 19), (30, 13), (38, 19), (47, 31), (51, 49)], (96, 88, 122, 255), OUTLINE)
    # dark opening
    ell(d, (17, 21, 43, 52), (16, 12, 28, 255), OUTLINE, 2)
    rr(d, (20, 25, 40, 51), (10, 8, 22, 255), 3, (52, 44, 70, 255), 2)
    # wooden support beams
    for x in (17, 39):
        rr(d, (x, 21, x + 4, 50), (118, 78, 48, 255), 1, OUTLINE, 1)
        d.line((x + 1, 23, x + 1, 48), fill=BROWN_HI)
    rr(d, (14, 18, 46, 24), (138, 92, 56, 255), 1, OUTLINE, 2)
    d.line((17, 20, 42, 20), fill=BROWN_HI)
    # rails coming out
    for x in (24, 36):
        d.line((x, 42, x, 51), fill=(176, 186, 202, 255), width=1)
    # lantern + crystals
    rr(d, (30, 27, 34, 33), (255, 212, 96, 255), 1, OUTLINE, 1)
    dot(img, 32, 29, WHITE)
    for x, y, c in ((11, 34, CYAN), (48, 30, PURPLE), (8, 43, PINK), (52, 42, CYAN), (23, 9, GREEN_LIME)):
        poly(d, [(x, y + 5), (x + 2, y), (x + 5, y + 4), (x + 3, y + 7)], c, OUTLINE)
    for _ in range(12):
        r = random.Random(120 + _)
        x, y = r.randrange(8, 52), r.randrange(6, 48)
        if img.getpixel((x, y))[3]:
            dot(img, x, y, (60, 54, 86, 255) if _ % 2 else (124, 114, 156, 255))
    return img


def lab_window():
    img = canvas(32, 20)
    d = ImageDraw.Draw(img)
    rr(d, (1, 1, 30, 18), (34, 40, 66, 255), 2, OUTLINE, 2)
    d.rectangle((3, 3, 28, 16), fill=(26, 52, 88, 255))
    for y in range(4, 16, 3):
        d.line((4, y, 26, y), fill=(56, 96, 146, 255) if y % 2 else (38, 72, 118, 255))
    for x, y in ((8, 6), (20, 9), (13, 13), (24, 5)):
        dot(img, x, y, GOLD_HI)
    d.line((16, 3, 16, 16), fill=OUTLINE)
    d.line((3, 9, 28, 9), fill=OUTLINE)
    d.line((3, 9, 9, 8), fill=(120, 156, 204, 255))
    return img


def build():
    objs = {
        "tree": tree(1),
        "tree2": tree(2, pine=True),
        "tree_corrupt": tree(3, corrupt=True),
        "tree_corrupt2": tree(4, corrupt=True, pine=True),
        "bush": bush(False, 2),
        "bush_corrupt": bush(True, 5),
        "rock": rock(False, 3),
        "rock_corrupt": rock(True, 6),
        "house_elder": house_elder(),
        "shop_boris": shop_boris(),
        "workshop_gregor": workshop_gregor(),
        "mine_entrance": mine_entrance(),
        "lab_window": lab_window(),
        "tavern": tavern(),
        "house_small0": house_small(11),
        "house_small1": house_small(12),
        "well": well(),
        "sign": sign(),
        "terminal": terminal(1, False),
        "terminal_on": terminal(2, True),
        "portal0": portal(0),
        "portal1": portal(1),
        "portal2": portal(2),
        "pillar": pillar(),
        "lever_off": lever(False),
        "lever_on": lever(True),
        "chest": chest(False),
        "chest_open": chest(True),
        "fragment": fragment(),
        "desk0": desk(34, 22, False, False, 1),
        "desk1": desk(34, 22, False, False, 2),
        "desk_monitor": desk(36, 24, True, False, 1),
        "desk_director": desk(42, 26, True, True, 1),
        "server": server(),
        "printer": printer(),
        "plant": plant(),
        "office_chair": office_chair(),
        "bookshelf": bookshelf(),
        "couch": couch(),
        "minecart": minecart(),
        "crystal": crystal(False, False),
        "crystal_glow": crystal(True, False),
        "crystal_corrupt": crystal(True, True),
        "lab_console": lab_console(),
        "lab_pod": lab_pod(False, False),
        "lab_pod_glow": lab_pod(True, False),
        "lab_pod_broken": lab_pod(False, True),
        "memory_rift": memory_rift(),
    }
    for name in ("mug", "dino", "note", "usb", "book", "folder", "file", "shard", "potion", "herb", "gear", "key", "relic"):
        objs[f"item_{name}"] = small_item(name)
    for name, img in objs.items():
        save(img, "objects", name)
    return len(objs)


def build_preview():
    names = ["tree", "tree2", "tree_corrupt", "house_elder", "shop_boris", "workshop_gregor", "tavern", "well",
             "portal0", "pillar", "terminal_on", "desk_monitor", "desk_director", "server", "bookshelf", "lab_pod_glow",
             "memory_rift", "crystal_glow", "chest_open", "fragment", "item_mug", "item_dino", "item_usb", "item_book"]
    cell_w, cell_h, cols = 90, 80, 6
    rows = (len(names) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (18, 20, 36, 255))
    for i, name in enumerate(names):
        im = Image.open(OUT / "objects" / f"{name}.png")
        x = (i % cols) * cell_w + (cell_w - im.width) // 2
        y = (i // cols) * cell_h + (cell_h - im.height) // 2
        sheet.alpha_composite(im, (x, y))
    sheet = sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST)
    dest = DOCS / "art-objects-preview.png"
    sheet.save(dest)
    return dest


if __name__ == "__main__":
    print("objects:", build())
    print("preview:", build_preview())
