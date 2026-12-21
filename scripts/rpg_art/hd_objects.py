#!/usr/bin/env python3
"""2x HD object art: Scale2x upscale of existing props + new lively-world props at 2x."""
from __future__ import annotations

import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "viewer" / "coderia" / "assets" / "objects"
SRC1X = ROOT / "docs" / "coderia" / "art-backup-1x" / "objects"

OUTL = (26, 22, 44, 255)


def scale2x(img: Image.Image) -> Image.Image:
    a = np.array(img.convert("RGBA"))
    h, w, _ = a.shape
    out = np.zeros((h * 2, w * 2, 4), dtype=np.uint8)
    def px(x, y):
        return a[max(0, min(h - 1, y)), max(0, min(w - 1, x))]
    for y in range(h):
        for x in range(w):
            P = a[y, x]
            A = px(x, y - 1); B = px(x + 1, y); C = px(x - 1, y); D = px(x, y + 1)
            if np.array_equal(C, A) and not np.array_equal(C, D) and not np.array_equal(A, B):
                E0 = A
            else:
                E0 = P
            if np.array_equal(A, B) and not np.array_equal(A, C) and not np.array_equal(B, D):
                E1 = B
            else:
                E1 = P
            if np.array_equal(D, C) and not np.array_equal(D, B) and not np.array_equal(C, A):
                E2 = C
            else:
                E2 = P
            if np.array_equal(B, D) and not np.array_equal(B, A) and not np.array_equal(D, C):
                E3 = D
            else:
                E3 = P
            out[y * 2, x * 2] = E0
            out[y * 2, x * 2 + 1] = E1
            out[y * 2 + 1, x * 2] = E2
            out[y * 2 + 1, x * 2 + 1] = E3
    return Image.fromarray(out, "RGBA")


def canvas(w, h):
    return Image.new("RGBA", (w, h), (0, 0, 0, 0))


def rr(d, box, fill, radius=3, outline=OUTL, width=2):
    d.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def grad_rect(img, box, top, bottom):
    x0, y0, x1, y1 = box
    h = max(1, y1 - y0)
    a = np.array(img)
    for y in range(y0, y1 + 1):
        t = (y - y0) / h
        col = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,)
        for c in range(4):
            a[y, x0:x1 + 1, c] = col[c]
    img.paste(Image.fromarray(a, "RGBA"))


def glass(img, box, top, bottom):
    grad_rect(img, box, top, bottom)


def prop_coffee_machine():
    img = canvas(48, 68)
    d = ImageDraw.Draw(img)
    grad_rect(img, (6, 4, 42, 64), (96, 110, 146), (52, 62, 100))
    rr(d, (4, 3, 44, 64), None, 4, OUTL, 2)
    rr(d, (9, 8, 39, 22), (36, 46, 82), 3, (20, 24, 48), 2)
    d.ellipse((13, 11, 19, 17), fill=(255, 150, 70, 255))
    d.ellipse((22, 11, 28, 17), fill=(96, 230, 255, 255))
    d.rectangle((32, 12, 36, 13), fill=(140, 240, 170, 255))
    d.rectangle((32, 15, 35, 16), fill=(140, 240, 170, 255))
    rr(d, (15, 27, 33, 33), (214, 222, 238), 2, (80, 92, 124), 2)
    d.rectangle((18, 30, 21, 32), fill=(72, 84, 118, 255))
    d.rectangle((25, 30, 28, 32), fill=(72, 84, 118, 255))
    # spout & cup area
    d.rectangle((21, 33, 27, 38), fill=(58, 68, 104, 255))
    d.rectangle((22, 38, 26, 41), fill=(120, 140, 180, 255))
    rr(d, (14, 46, 34, 62), (32, 40, 72), 3, (20, 24, 48), 2)
    d.rectangle((18, 52, 30, 54), fill=(104, 118, 154, 255))
    # mug
    rr(d, (19, 49, 29, 60), (255, 248, 236), 2, (70, 52, 44), 2)
    d.arc((28, 51, 35, 58), 270, 90, fill=(255, 248, 236, 255), width=2)
    d.rectangle((21, 51, 27, 52), fill=(128, 78, 44, 255))
    d.point((22, 56), fill=(240, 196, 196, 255))
    return img


def prop_whiteboard():
    img = canvas(116, 80)
    d = ImageDraw.Draw(img)
    rr(d, (4, 4, 111, 66), (188, 196, 214), 4, OUTL, 2)
    rr(d, (8, 8, 107, 61), (250, 252, 255), 2, (120, 132, 160), 2)
    # notes and diagram
    for x, y, col in ((14, 14, (255, 224, 102)), (32, 14, (255, 154, 180)), (50, 14, (126, 230, 200))):
        d.rectangle((x, y, x + 13, y + 13), fill=col, outline=(70, 60, 80, 255))
        d.line((x + 2, y + 4, x + 10, y + 4), fill=(90, 80, 100, 255))
        d.line((x + 2, y + 7, x + 8, y + 7), fill=(90, 80, 100, 255))
    # growth chart + boxes
    d.line((74, 50, 74, 18), fill=(90, 110, 160, 255)); d.line((74, 50, 102, 50), fill=(90, 110, 160, 255))
    d.line((77, 44, 83, 36, 89, 39, 96, 25, 101, 22), fill=(255, 120, 96, 255), width=2)
    d.rectangle((14, 34, 48, 52), outline=(96, 150, 236, 255), width=2)
    d.line((20, 40, 42, 40), fill=(96, 150, 236, 255)); d.line((20, 46, 36, 46), fill=(96, 150, 236, 255))
    # tray + markers
    rr(d, (36, 60, 80, 67), (140, 150, 174), 2, OUTL, 2)
    d.rectangle((42, 62, 52, 64), fill=(255, 110, 110, 255))
    d.rectangle((56, 62, 64, 64), fill=(100, 200, 255, 255))
    d.rectangle((67, 62, 74, 64), fill=(150, 240, 150, 255))
    rr(d, (10, 66, 20, 77), (120, 132, 158), 2, OUTL, 2)
    rr(d, (96, 66, 106, 77), (120, 132, 158), 2, OUTL, 2)
    return img


def prop_office_window():
    img = canvas(116, 100)
    d = ImageDraw.Draw(img)
    # outer frame
    rr(d, (4, 4, 111, 95), (206, 214, 230), 4, OUTL, 2)
    # sky gradient sunset
    grad_rect(img, (10, 10, 105, 86), (255, 190, 120), (120, 160, 230))
    d = ImageDraw.Draw(img)
    # sun & clouds
    d.ellipse((68, 22, 90, 44), fill=(255, 240, 170, 255))
    for cx, cy, s in ((26, 26, 1.0), (50, 38, 0.8), (82, 54, 0.7)):
        for k in range(3):
            d.ellipse((cx - 12 * s + k * 8 * s, cy - 4 * s, cx - 2 * s + k * 8 * s, cy + 4 * s + 2), fill=(255, 238, 232, 255))
    # city skyline
    rng = random.Random(5)
    x = 12
    while x < 104:
        bw = rng.randint(7, 13); bh = rng.randint(16, 40)
        col = rng.choice([(62, 74, 128), (74, 88, 146), (50, 62, 112), (88, 96, 160)])
        d.rectangle((x, 87 - bh, x + bw, 88), fill=col + (255,) if len(col) == 3 else col, outline=(38, 46, 84, 255))
        for wy in range(87 - bh + 4, 84, 5):
            for wx in range(x + 2, x + bw - 1, 3):
                if rng.random() < 0.65:
                    d.rectangle((wx, wy, wx + 1, wy + 1), fill=rng.choice([(255, 226, 130, 255), (150, 230, 255, 255)]))
        x += bw + rng.randint(1, 3)
    # mullions
    d.rectangle((56, 10, 60, 88), fill=(206, 214, 230, 255), outline=(96, 106, 138, 255))
    d.rectangle((10, 46, 105, 50), fill=(206, 214, 230, 255), outline=(96, 106, 138, 255))
    d.rectangle((10, 86, 105, 89), fill=(240, 244, 252, 255), outline=(120, 132, 160, 255))
    # reflection streaks
    d.line((18, 14, 34, 14), fill=(255, 244, 214, 255))
    d.line((18, 18, 26, 18), fill=(255, 244, 214, 255))
    return img


def prop_water_cooler():
    img = canvas(44, 78)
    d = ImageDraw.Draw(img)
    grad_rect(img, (4, 8, 40, 74), (226, 234, 246), (168, 182, 204))
    rr(d, (4, 8, 40, 74), None, 4, OUTL, 2)
    rr(d, (11, 3, 33, 26), (128, 212, 250), 6, OUTL, 2)
    d.ellipse((14, 7, 22, 15), fill=(210, 246, 255, 255))
    d.rectangle((14, 22, 30, 27), fill=(166, 232, 255, 255), outline=OUTL)
    d.rectangle((12, 32, 17, 38), fill=(255, 110, 100, 255))
    d.rectangle((27, 32, 32, 38), fill=(110, 170, 255, 255))
    d.rectangle((14, 45, 30, 54), fill=(224, 236, 244, 255), outline=(120, 134, 158, 255))
    d.ellipse((19, 47, 25, 52), fill=(140, 160, 190, 255))
    d.rectangle((14, 62, 30, 74), fill=(190, 202, 220, 255), outline=(120, 134, 158, 255))
    for x in range(16, 29, 3):
        d.line((x, 64, x, 72), fill=(124, 138, 164, 255))
    return img


def prop_filing_cabinet():
    img = canvas(52, 72)
    d = ImageDraw.Draw(img)
    grad_rect(img, (5, 4, 47, 69), (126, 148, 190), (84, 102, 146))
    rr(d, (4, 3, 47, 70), None, 3, OUTL, 2)
    for i, y in enumerate((8, 28, 48)):
        rr(d, (9, y, 42, y + 16), (154, 176, 214), 2, (64, 80, 122), 2)
        d.rectangle((19, y + 6, 32, y + 9), fill=(244, 236, 210, 255), outline=(92, 80, 70, 255))
        d.rectangle((22, y + 11, 29, y + 12), fill=(190, 200, 222, 255))
    # folders on top
    d.polygon([(10, 4), (14, 0), (40, 0), (44, 4)], fill=(250, 216, 120, 255), outline=OUTL)
    d.line((16, 2, 38, 2), fill=(255, 238, 174, 255))
    return img


def prop_box_stack():
    img = canvas(64, 56)
    d = ImageDraw.Draw(img)
    def box(x0, y0, x1, y1, col):
        rr(d, (x0, y0, x1, y1), col, 2, OUTL, 2)
        d.line((x0 + 2, y0 + 5, x1 - 2, y0 + 5), fill=(160, 112, 68, 255))
        d.rectangle(((x0 + x1) // 2 - 4, y0 + 1, (x0 + x1) // 2 + 4, y0 + 8), fill=(232, 206, 160, 255), outline=(140, 100, 64, 255))
    box(3, 28, 35, 54, (214, 168, 112))
    box(32, 33, 61, 55, (198, 150, 96))
    box(18, 7, 48, 31, (226, 182, 126))
    return img


def prop_floor_lamp():
    img = canvas(36, 96)
    d = ImageDraw.Draw(img)
    d.rectangle((16, 10, 19, 92), fill=(92, 102, 134, 255), outline=OUTL)
    d.ellipse((8, 88, 27, 95), fill=(76, 86, 118, 255), outline=OUTL)
    d.polygon([(6, 10), (30, 10), (24, 1), (12, 1)], fill=(255, 222, 132, 255), outline=OUTL)
    d.polygon([(10, 9), (26, 9), (22, 3), (14, 3)], fill=(255, 244, 198, 255))
    d.rectangle((8, 10, 28, 13), fill=(240, 180, 84, 255), outline=OUTL)
    return img


def prop_bench():
    img = canvas(76, 46)
    d = ImageDraw.Draw(img)
    # backrest
    for y in (6, 15):
        rr(d, (6, y, 69, y + 7), (196, 140, 86), 2, OUTL, 2)
        d.line((10, y + 2, 65, y + 2), fill=(238, 190, 130, 255))
    # seat
    rr(d, (4, 24, 71, 32), (214, 158, 100), 2, OUTL, 2)
    d.line((8, 26, 67, 26), fill=(250, 208, 150, 255))
    # legs
    for x in (9, 62):
        d.rectangle((x, 32, x + 6, 44), fill=(84, 96, 130, 255), outline=OUTL)
    d.rectangle((10, 14, 12, 25), fill=(84, 96, 130, 255))
    d.rectangle((62, 14, 64, 25), fill=(84, 96, 130, 255))
    return img


def prop_street_lamp():
    img = canvas(40, 104)
    d = ImageDraw.Draw(img)
    d.rectangle((17, 22, 22, 100), fill=(72, 84, 122, 255), outline=OUTL, width=2)
    d.rectangle((18, 24, 19, 98), fill=(120, 138, 184, 255))
    d.ellipse((10, 94, 30, 102), fill=(62, 74, 110, 255), outline=OUTL, width=2)
    # lantern
    rr(d, (9, 8, 31, 28), (62, 74, 112), 5, OUTL, 2)
    rr(d, (12, 11, 28, 25), (255, 236, 160), 3, (150, 120, 60), 2)
    d.ellipse((16, 14, 24, 22), fill=(255, 252, 224, 255))
    d.rectangle((7, 4, 33, 9), fill=(86, 100, 142, 255), outline=OUTL, width=2)
    d.rectangle((18, 0, 21, 4), fill=(86, 100, 142, 255), outline=OUTL)
    return img


def prop_flowerbed():
    img = canvas(68, 44)
    d = ImageDraw.Draw(img)
    rr(d, (3, 24, 64, 40), (150, 104, 66), 3, OUTL, 2)
    d.line((5, 27, 62, 27), fill=(206, 158, 102, 255))
    for x in range(8, 62, 9):
        d.line((x, 29, x, 38), fill=(108, 72, 46, 255))
    rng = random.Random(3)
    cols = [(255, 120, 170), (255, 214, 96), (160, 170, 255), (255, 150, 96), (250, 250, 255)]
    for i, x in enumerate(range(10, 62, 9)):
        d.line((x, 24, x, 12), fill=(62, 150, 82, 255), width=2)
        d.line((x + 1, 20, x + 5, 16), fill=(96, 190, 100, 255), width=2)
        col = cols[i % len(cols)] + (255,)
        d.ellipse((x - 5, 5, x + 5, 15), fill=col, outline=OUTL)
        d.ellipse((x - 2, 8, x + 2, 12), fill=(255, 240, 160, 255))
    return img


def prop_notice_board():
    img = canvas(72, 68)
    d = ImageDraw.Draw(img)
    d.rectangle((32, 42, 37, 65), fill=(122, 84, 54, 255), outline=OUTL, width=2)
    rr(d, (5, 6, 66, 48), (150, 102, 62), 3, OUTL, 2)
    rr(d, (10, 11, 61, 43), (218, 176, 116), 2, (102, 70, 44), 2)
    # little roof
    d.polygon([(1, 8), (36, 0), (71, 8)], fill=(198, 84, 74, 255), outline=OUTL)
    d.line((8, 6, 36, 1), fill=(240, 126, 108, 255))
    for x, y, col in ((15, 15, (255, 248, 232)), (30, 13, (255, 228, 140)), (45, 16, (190, 232, 250)), (20, 29, (255, 200, 214)), (38, 29, (255, 248, 232))):
        d.rectangle((x, y, x + 11, y + 10), fill=col + (255,), outline=(96, 84, 80, 255))
        d.line((x + 2, y + 3, x + 8, y + 3), fill=(110, 96, 100, 255))
        d.line((x + 2, y + 6, x + 6, y + 6), fill=(110, 96, 100, 255))
        d.ellipse((x + 4, y - 2, x + 6, y), fill=(230, 80, 80, 255))
    return img


def prop_market_stall():
    img = canvas(108, 92)
    d = ImageDraw.Draw(img)
    # posts
    for x in (10, 92):
        d.rectangle((x, 28, x + 6, 88), fill=(140, 96, 60, 255), outline=OUTL, width=2)
    # counter
    rr(d, (6, 58, 101, 88), (178, 124, 76), 3, OUTL, 2)
    d.rectangle((9, 62, 98, 66), fill=(222, 170, 110, 255))
    d.rectangle((14, 72, 94, 82), fill=(146, 100, 62, 255), outline=(96, 64, 40, 255))
    # awning stripes
    cols = [(239, 96, 86, 255), (255, 246, 230, 255)]
    for i in range(9):
        x0 = 2 + i * 12
        d.polygon([(x0, 10), (x0 + 12, 10), (x0 + 14, 34), (x0 - 2, 34)], fill=cols[i % 2], outline=OUTL)
    d.rectangle((0, 6, 108, 12), fill=(150, 80, 70, 255), outline=OUTL)
    # scalloped edge
    for i in range(9):
        cx = 6 + i * 12
        d.pieslice((cx - 6, 31, cx + 6, 43), 0, 180, fill=cols[i % 2], outline=OUTL)
    # goods: bread, fruit, jars
    for i in range(3):
        d.ellipse((20 + i * 22, 48, 38 + i * 22, 60), fill=(240, 190, 104, 255), outline=OUTL)
        d.ellipse((24 + i * 22, 50, 34 + i * 22, 57), fill=(255, 214, 136, 255))
    for i, col in enumerate([(255, 120, 90), (255, 204, 84), (150, 214, 110)]):
        d.ellipse((16 + i * 14, 40, 28 + i * 14, 52), fill=col + (255,), outline=OUTL)
        d.point((20 + i * 14, 43), fill=(255, 255, 240, 255))
    return img


def prop_barrel():
    img = canvas(40, 48)
    d = ImageDraw.Draw(img)
    grad_rect(img, (5, 6, 35, 45), (196, 140, 86), (128, 84, 52))
    d.ellipse((5, 2, 35, 12), fill=(224, 172, 114), outline=OUTL, width=2)
    d.ellipse((10, 5, 30, 10), fill=(168, 116, 72, 255))
    rr(d, (4, 5, 35, 45), None, 7, OUTL, 2)
    for y in (14, 30):
        d.rectangle((4, y, 35, y + 4), fill=(104, 118, 146), outline=(50, 58, 80, 255))
        d.line((6, y + 1, 33, y + 1), fill=(164, 180, 210, 255))
    return img


def prop_crate():
    img = canvas(44, 44)
    d = ImageDraw.Draw(img)
    rr(d, (4, 8, 40, 42), (186, 134, 82), 2, OUTL, 2)
    d.rectangle((8, 13, 36, 37), fill=(160, 112, 68, 255), outline=(96, 64, 40, 255))
    d.line((8, 13, 36, 37), fill=(206, 154, 98, 255), width=2)
    d.line((36, 13, 8, 37), fill=(206, 154, 98, 255), width=2)
    d.line((6, 10, 38, 10), fill=(232, 188, 130, 255), width=2)
    # greens peeking
    for x, y in ((12, 7), (20, 5), (29, 7)):
        d.ellipse((x, y, x + 8, y + 7), fill=(112, 200, 96, 255), outline=OUTL)
        d.point((x + 2, y + 2), fill=(186, 240, 150, 255))
    return img


def prop_hay_bale():
    img = canvas(60, 44)
    d = ImageDraw.Draw(img)
    rr(d, (4, 8, 56, 42), (240, 200, 96), 4, OUTL, 2)
    rng = random.Random(6)
    for _ in range(28):
        x, y = rng.randrange(7, 49), rng.randrange(11, 39)
        d.line((x, y, x + rng.randint(2, 5), y + rng.choice((-1, 0, 1))), fill=rng.choice([(214, 168, 68, 255), (255, 226, 132, 255)]))
    for x in (16, 42):
        d.rectangle((x, 8, x + 4, 42), fill=(176, 88, 64, 255), outline=(104, 48, 36, 255))
    d.rectangle((6, 12, 54, 14), fill=(255, 232, 146, 255))
    return img


def prop_cat():
    img = canvas(40, 34)
    d = ImageDraw.Draw(img)
    # tail
    d.arc((24, 12, 39, 32), 280, 120, fill=OUTL, width=6)
    d.arc((25, 13, 37, 30), 280, 120, fill=(244, 150, 72, 255), width=3)
    # body
    d.ellipse((6, 14, 30, 32), fill=(246, 156, 76, 255), outline=OUTL, width=2)
    d.ellipse((12, 20, 26, 31), fill=(255, 224, 186, 255))
    # head
    d.ellipse((8, 4, 28, 22), fill=(248, 162, 82, 255), outline=OUTL, width=2)
    d.polygon([(9, 9), (11, 1), (17, 6)], fill=(248, 162, 82, 255), outline=OUTL)
    d.polygon([(27, 9), (25, 1), (19, 6)], fill=(248, 162, 82, 255), outline=OUTL)
    d.line((11, 4, 12, 7), fill=(255, 196, 150, 255))
    d.line((25, 4, 24, 7), fill=(255, 196, 150, 255))
    for x in (13, 22):
        d.ellipse((x - 2, 10, x + 2, 15), fill=(72, 190, 130, 255))
        d.rectangle((x, 11, x + 1, 13), fill=(26, 40, 40, 255))
        d.point((x, 11), fill=(255, 255, 255, 255))
    d.polygon([(17, 15), (19, 17), (17, 18), (15, 17)], fill=(240, 120, 130, 255))
    d.line((8, 15, 2, 13), fill=(120, 76, 46, 255))
    d.line((8, 17, 2, 19), fill=(120, 76, 46, 255))
    d.line((27, 15, 33, 13), fill=(120, 76, 46, 255))
    d.line((27, 17, 33, 19), fill=(120, 76, 46, 255))
    return img


def prop_chicken():
    img = canvas(30, 28)
    d = ImageDraw.Draw(img)
    d.ellipse((4, 9, 24, 26), fill=(252, 250, 244, 255), outline=OUTL, width=2)
    d.ellipse((14, 3, 27, 15), fill=(254, 252, 248, 255), outline=OUTL, width=2)
    d.polygon([(17, 4), (19, 0), (22, 4)], fill=(240, 96, 96, 255), outline=OUTL)
    d.polygon([(26, 8), (30, 10), (26, 12)], fill=(255, 190, 86, 255), outline=OUTL)
    d.ellipse((19, 7, 22, 10), fill=(40, 44, 60, 255))
    d.point((20, 8), fill=(255, 255, 255, 255))
    d.arc((8, 13, 20, 24), 200, 320, fill=(224, 220, 212, 255), width=2)
    d.line((11, 26, 11, 28), fill=(255, 190, 86, 255), width=2)
    d.line((18, 26, 18, 28), fill=(255, 190, 86, 255), width=2)
    return img


def prop_lantern_mine():
    img = canvas(36, 56)
    d = ImageDraw.Draw(img)
    d.rectangle((16, 22, 20, 54), fill=(86, 76, 88, 255), outline=OUTL, width=2)
    d.rectangle((8, 50, 28, 55), fill=(64, 56, 72, 255), outline=OUTL, width=2)
    rr(d, (10, 12, 26, 28), (58, 52, 72), 4, OUTL, 2)
    rr(d, (13, 14, 23, 25), (255, 212, 120), 2, (140, 100, 50), 2)
    d.ellipse((15, 16, 21, 23), fill=(255, 248, 200, 255))
    d.rectangle((9, 9, 27, 13), fill=(92, 84, 108), outline=OUTL, width=2)
    d.rectangle((16, 6, 20, 9), fill=(92, 84, 108), outline=OUTL, width=2)
    return img


def prop_mushrooms():
    img = canvas(34, 26)
    d = ImageDraw.Draw(img)
    for x, y, s, col in ((4, 10, 1.0, (232, 86, 86)), (17, 6, 1.25, (244, 106, 92)), (24, 14, 0.8, (232, 120, 100))):
        d.rectangle((x + 5 * s, y + 6 * s, x + 8 * s, y + 18 * s), fill=(250, 240, 220, 255), outline=OUTL)
        d.pieslice((x, y - 4 * s, x + 14 * s, y + 10 * s), 180, 360, fill=col + (255,), outline=OUTL, width=2)
        d.ellipse((x + 3 * s, y - 1 * s, x + 5 * s, y + 1 * s), fill=(255, 244, 224, 255))
        d.ellipse((x + 9 * s, y + 1 * s, x + 11 * s, y + 3 * s), fill=(255, 244, 224, 255))
    d.ellipse((2, 20, 14, 26), fill=(62, 140, 80, 255))
    d.ellipse((20, 20, 32, 26), fill=(76, 158, 88, 255))
    return img


def prop_log():
    img = canvas(66, 36)
    d = ImageDraw.Draw(img)
    grad_rect(img, (5, 10, 61, 32), (124, 88, 62), (86, 58, 44))
    rr(d, (4, 8, 62, 34), None, 8, OUTL, 2)
    d.ellipse((4, 11, 16, 32), fill=(196, 156, 106, 255), outline=OUTL, width=2)
    d.ellipse((7, 15, 13, 28), outline=(140, 100, 64, 255))
    for x in range(18, 58, 6):
        d.line((x, 13, x + 3, 29), fill=(104, 72, 50, 255))
        d.line((x + 1, 12, x + 2, 20), fill=(146, 108, 74, 255))
    d.arc((18, 6, 42, 20), 200, 330, fill=(104, 180, 96, 255), width=4)
    d.arc((38, 5, 58, 18), 210, 320, fill=(130, 204, 110, 255), width=3)
    return img


def prop_lab_tank():
    img = canvas(52, 84)
    d = ImageDraw.Draw(img)
    grad_rect(img, (8, 10, 44, 74), (92, 190, 220), (44, 106, 164))
    rr(d, (8, 10, 44, 74), None, 10, OUTL, 2)
    d.rectangle((11, 10, 41, 18), fill=(150, 226, 244, 255))
    d.rectangle((12, 62, 40, 72), fill=(58, 122, 178, 255))
    d.ellipse((20, 30, 32, 42), fill=(190, 246, 255, 255))
    d.ellipse((23, 33, 29, 39), fill=(255, 255, 255, 255))
    for y in (26, 46, 54):
        d.arc((15, y, 37, y + 12), 200, 340, fill=(192, 244, 255, 255), width=2)
    rr(d, (6, 4, 46, 12), (120, 134, 164), 3, OUTL, 2)
    rr(d, (6, 72, 46, 82), (120, 134, 164), 3, OUTL, 2)
    d.rectangle((14, 6, 20, 8), fill=(96, 238, 250, 255))
    d.rectangle((32, 6, 38, 8), fill=(255, 130, 190, 255))
    return img


PROPS = {
    "coffee_machine": prop_coffee_machine,
    "whiteboard": prop_whiteboard,
    "office_window": prop_office_window,
    "water_cooler": prop_water_cooler,
    "filing_cabinet": prop_filing_cabinet,
    "box_stack": prop_box_stack,
    "floor_lamp": prop_floor_lamp,
    "bench": prop_bench,
    "street_lamp": prop_street_lamp,
    "flowerbed": prop_flowerbed,
    "notice_board": prop_notice_board,
    "market_stall": prop_market_stall,
    "barrel": prop_barrel,
    "crate": prop_crate,
    "hay_bale": prop_hay_bale,
    "cat": prop_cat,
    "chicken": prop_chicken,
    "lantern_mine": prop_lantern_mine,
    "mushrooms": prop_mushrooms,
    "log": prop_log,
    "lab_tank": prop_lab_tank,
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    # 1) all original 1x props -> crisp 2x via Scale2x, replacing assets/objects
    count = 0
    for p in sorted(SRC1X.glob("*.png")):
        im = Image.open(p).convert("RGBA")
        scale2x(im).save(OUT / p.name)
        count += 1
    # 2) new high-detail props at 2x
    for name, fn in PROPS.items():
        fn().save(OUT / f"{name}.png")
    # preview sheet
    names = sorted(p.stem for p in OUT.glob("*.png"))
    cols = 10; cell = 96
    rows = (len(names) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * cell), (52, 66, 98))
    dr = ImageDraw.Draw(sheet)
    for i, n in enumerate(names):
        im = Image.open(OUT / f"{n}.png").convert("RGBA")
        im.thumbnail((cell - 8, cell - 20))
        x = (i % cols) * cell + (cell - im.width) // 2
        y = (i // cols) * cell + 4
        sheet.paste(im, (x, y), im)
        dr.text(((i % cols) * cell + 3, (i // cols) * cell + cell - 12), n[:14], fill=(236, 240, 255))
    out = ROOT / "docs" / "coderia" / "hd-objects-preview.png"
    sheet.save(out)
    print("objects upscaled:", count, "new:", len(PROPS), "->", out)


if __name__ == "__main__":
    main()
