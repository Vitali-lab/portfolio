#!/usr/bin/env python3
"""Character (hero/NPC/enemy/boss) pixel sprites and dialogue portraits."""
from __future__ import annotations

import math
import random

from PIL import Image, ImageDraw

from common import (OUTLINE, INK, WHITE, CREAM, GOLD, GOLD_HI, GOLD_LO, TEAL, TEAL_DK, CYAN,
                    CYAN_DK, PINK, PURPLE, VIOLET, VIOLET_DK, RED, RED_DK, GREEN, GREEN_MID,
                    GREEN_DK, GREEN_LIME, BROWN, BROWN_DK, BROWN_HI, SKIN, SKIN_HI, SKIN_LO,
                    HAIR, HAIR_HI, HAIR_DK, canvas, save, rr, ell, poly, dot, OUT, DOCS)


def hero_frame(direction: str, step: int) -> Image.Image:
    img = canvas(24, 32)
    d = ImageDraw.Draw(img)
    bob = 1 if step else 0
    # back/left/right hair base silhouette
    hair_pts = {
        "down": [(4, 12), (3, 8), (5, 6), (7, 3), (10, 2), (13, 1), (16, 2), (19, 4), (21, 7), (20, 11), (18, 9), (16, 7), (13, 6), (10, 7), (8, 9), (6, 12)],
        "up": [(3, 13), (2, 8), (5, 5), (8, 2), (12, 1), (16, 2), (20, 5), (22, 8), (21, 14), (18, 18), (6, 18), (4, 16)],
        "left": [(7, 14), (5, 10), (6, 6), (9, 3), (13, 2), (17, 4), (19, 8), (17, 12), (14, 10), (11, 8), (9, 10), (9, 14)],
        "right": [(17, 14), (19, 10), (18, 6), (15, 3), (11, 2), (7, 4), (5, 8), (7, 12), (10, 10), (13, 8), (15, 10), (15, 14)],
    }
    # legs / shoes
    if direction in ("down", "up"):
        lx = 8 - step
        rx = 13 + step
        rr(d, (lx, 25, lx + 3, 29), (56, 62, 82, 255), 1)
        rr(d, (rx, 25, rx + 3, 29), (56, 62, 82, 255), 1)
        rr(d, (lx - 1, 28, lx + 4, 31), (242, 238, 226, 255), 1)
        rr(d, (rx - 1, 28, rx + 4, 31), (242, 238, 226, 255), 1)
        dot(img, lx + 2, 29, TEAL)
        dot(img, rx + 2, 29, TEAL)
    else:
        front = 8 + step
        back = 13 - step
        rr(d, (front, 25, front + 3, 29), (56, 62, 82, 255), 1)
        rr(d, (back, 25, back + 3, 29), (46, 50, 68, 255), 1)
        if direction == "left":
            rr(d, (front - 2, 28, front + 3, 31), (242, 238, 226, 255), 1)
            rr(d, (back - 1, 28, back + 3, 31), (222, 216, 204, 255), 1)
        else:
            rr(d, (front - 1, 28, front + 4, 31), (242, 238, 226, 255), 1)
            rr(d, (back - 1, 28, back + 3, 31), (222, 216, 204, 255), 1)

    # torso (dark teal tee)
    rr(d, (7, 17 + bob, 16, 25), TEAL_DK, 2, OUTLINE, 1)
    d.rectangle((8, 18 + bob, 15, 24), fill=(38, 154, 138, 255))
    d.line((9, 18 + bob, 14, 18 + bob), fill=(84, 214, 188, 255))
    # sleeves / arms
    swing = 1 if step else 0
    if direction in ("down", "up"):
        rr(d, (4, 18 + bob + swing, 7, 23 + bob), TEAL_DK, 1)
        rr(d, (16, 18 + bob - swing, 19, 23 + bob), TEAL_DK, 1)
        ell(d, (4, 23 + bob + swing, 6, 25 + bob + swing), SKIN, OUTLINE)
        ell(d, (17, 23 + bob - swing, 19, 25 + bob - swing), SKIN, OUTLINE)
    elif direction == "left":
        rr(d, (8, 18 + bob, 12, 24 + bob), TEAL_DK, 1)
        ell(d, (5 + swing, 21 + bob, 8 + swing, 24 + bob), SKIN, OUTLINE)
    else:
        rr(d, (12, 18 + bob, 16, 24 + bob), TEAL_DK, 1)
        ell(d, (16 - swing, 21 + bob, 19 - swing, 24 + bob), SKIN, OUTLINE)

    # head base
    if direction == "up":
        ell(d, (5, 5 + bob, 19, 18 + bob), HAIR, OUTLINE, 1)
        poly(d, [(7, 10 + bob), (10, 6 + bob), (13, 9 + bob), (16, 5 + bob), (19, 10 + bob), (18, 16 + bob), (7, 17 + bob)], HAIR, None)
        d.arc((8, 8 + bob, 16, 17 + bob), 20, 160, fill=HAIR_HI, width=2)
        d.line((12, 6 + bob, 12, 16 + bob), fill=HAIR_DK)
        for x, y in ((9, 9), (14, 8), (16, 12), (10, 13)):
            dot(img, x, y + bob, HAIR_HI)
    else:
        ell(d, (6, 6 + bob, 18, 18 + bob), SKIN, OUTLINE, 1)
        # ear
        if direction == "left":
            ell(d, (15, 12 + bob, 18, 15 + bob), SKIN_LO, OUTLINE, 1)
        elif direction == "right":
            ell(d, (6, 12 + bob, 9, 15 + bob), SKIN_LO, OUTLINE, 1)
        # underside cheek highlight
        d.arc((8, 12 + bob, 16, 17 + bob), 20, 150, fill=SKIN_HI, width=1)
        # eyes
        if direction == "down":
            ell(d, (8, 11 + bob, 10, 15 + bob), INK, None, 0)
            ell(d, (14, 11 + bob, 16, 15 + bob), INK, None, 0)
            dot(img, 9, 12 + bob, WHITE)
            dot(img, 15, 12 + bob, WHITE)
            d.point((8, 14 + bob), fill=(255, 255, 255, 120))
        elif direction == "left":
            ell(d, (6, 11 + bob, 8, 15 + bob), INK, None, 0)
            dot(img, 6, 12 + bob, WHITE)
            d.line((11, 12 + bob, 11, 14 + bob), fill=SKIN_LO)
        else:
            ell(d, (16, 11 + bob, 18, 15 + bob), INK, None, 0)
            dot(img, 17, 12 + bob, WHITE)
            d.line((13, 12 + bob, 13, 14 + bob), fill=SKIN_LO)
        # hair top / fringe
        pts = hair_pts[direction]
        shifted = [(x, y + (bob if direction in ("down", "left", "right") else 0)) for x, y in pts]
        poly(d, shifted, HAIR, OUTLINE)
        # inner hair highlights
        if direction == "down":
            for pts2, col in ((((8, 8 + bob), (10, 5 + bob), (12, 5 + bob), (10, 8 + bob)), HAIR_HI),
                              (((13, 5 + bob), (16, 5 + bob), (18, 8 + bob), (15, 7 + bob)), HAIR_HI),
                              (((9, 9 + bob), (11, 7 + bob), (12, 8 + bob), (10, 10 + bob)), HAIR_DK)):
                poly(d, list(pts2), col, None)
            d.line((11, 4 + bob, 13, 2 + bob), fill=HAIR_HI)
            d.line((15, 4 + bob, 17, 3 + bob), fill=HAIR_DK)
        elif direction == "left":
            poly(d, [(8, 8 + bob), (11, 4 + bob), (13, 5 + bob), (10, 9 + bob)], HAIR_HI, None)
            poly(d, [(13, 4 + bob), (16, 5 + bob), (18, 8 + bob), (15, 7 + bob)], HAIR_HI, None)
            d.line((8, 9 + bob, 9, 13 + bob), fill=HAIR_DK)
        else:
            poly(d, [(13, 8 + bob), (15, 4 + bob), (17, 5 + bob), (14, 9 + bob)], HAIR_HI, None)
            poly(d, [(8, 4 + bob), (11, 5 + bob), (7, 8 + bob), (6, 7 + bob)], HAIR_HI, None)
            d.line((16, 9 + bob, 15, 13 + bob), fill=HAIR_DK)
        # cowlick tufts
        d.point((12, 1 + bob), fill=HAIR_HI)
        d.point((11, 2 + bob), fill=HAIR)
    return img


def build_hero():
    order = [("down", 0), ("down", 1), ("up", 0), ("up", 1), ("left", 0), ("left", 1), ("right", 0), ("right", 1)]
    sheet = canvas(24 * len(order), 32)
    for i, (direction, step) in enumerate(order):
        sheet.alpha_composite(hero_frame(direction, step), (i * 24, 0))
    save(sheet, "sprites", "hero")
    return sheet


def npc_bit():
    img = canvas(24, 32)
    d = ImageDraw.Draw(img)
    # translucent slime body
    body = Image.new("RGBA", (24, 32), (0, 0, 0, 0))
    bd = ImageDraw.Draw(body)
    poly(bd, [(12, 8), (19, 15), (20, 24), (16, 30), (8, 30), (4, 24), (5, 15)], (64, 190, 224, 190), OUTLINE)
    poly(bd, [(12, 11), (16, 16), (17, 23), (14, 27), (10, 27), (7, 23), (8, 16)], (104, 222, 244, 200))
    d.line((12, 9, 12, 13), fill=(220, 250, 255, 255))
    # glow core
    ell(d, (10, 21, 14, 25), (255, 238, 130, 255), None, 0)
    ell(d, (11, 22, 13, 24), WHITE, None, 0)
    # eyes
    ell(d, (8, 15, 10, 19), INK, None, 0)
    ell(d, (14, 15, 16, 19), INK, None, 0)
    dot(img, 8, 16, WHITE)
    dot(img, 14, 16, WHITE)
    # mouth
    d.arc((10, 19, 14, 22), 20, 160, fill=INK)
    # drips / sparkles
    for x, y in ((3, 22), (21, 20), (6, 12), (18, 11)):
        dot(img, x, y, CYAN)
    return Image.alpha_composite(body, img)


def humanoid(skin, hair, hair_hi, shirt, shirt_hi, pants, acc=None, hair_style="short", beard=None, hat=None, scale=1.0):
    skin_hi = tuple(min(255, c + 24) for c in skin[:3]) + (255,)
    img = canvas(24, 32)
    d = ImageDraw.Draw(img)
    # legs
    rr(d, (8, 25, 11, 29), pants, 1)
    rr(d, (13, 25, 16, 29), pants, 1)
    rr(d, (7, 28, 11, 31), (56, 46, 48, 255), 1)
    rr(d, (13, 28, 17, 31), (56, 46, 48, 255), 1)
    # torso
    rr(d, (6, 17, 17, 26), shirt, 2, OUTLINE, 1)
    d.rectangle((8, 18, 15, 25), fill=shirt_hi)
    # arms
    rr(d, (3, 18, 6, 24), shirt, 1, OUTLINE, 1)
    rr(d, (17, 18, 20, 24), shirt, 1, OUTLINE, 1)
    ell(d, (3, 23, 6, 26), skin, OUTLINE, 1)
    ell(d, (17, 23, 20, 26), skin, OUTLINE, 1)
    # head
    ell(d, (5, 4, 18, 17), skin, OUTLINE, 1)
    d.arc((7, 9, 16, 16), 20, 150, fill=skin_hi, width=1)
    # eyes
    ell(d, (8, 10, 10, 13), INK, None, 0)
    ell(d, (13, 10, 15, 13), INK, None, 0)
    dot(img, 8, 10, WHITE)
    dot(img, 13, 10, WHITE)
    # mouth / beard
    if beard:
        poly(d, [(7, 13), (16, 13), (17, 18), (13, 21), (11, 21), (7, 18)], beard, OUTLINE)
        d.line((11, 16, 13, 16), fill=INK)
    else:
        d.line((10, 15, 13, 15), fill=(120, 74, 44, 255))
    # hair
    if hair_style == "bald":
        d.arc((7, 4, 16, 11), 200, 340, fill=skin_hi)
    elif hair_style == "long":
        poly(d, [(4, 12), (5, 5), (9, 2), (14, 2), (18, 5), (19, 13), (17, 18), (15, 10), (12, 7), (8, 9), (6, 18)], hair, OUTLINE)
        d.line((8, 5, 11, 4), fill=hair_hi)
        d.line((13, 4, 16, 6), fill=hair_hi)
    elif hair_style == "spiky":
        poly(d, [(5, 8), (6, 4), (9, 3), (10, 1), (13, 3), (16, 1), (17, 4), (20, 7), (18, 9), (15, 6), (12, 8), (9, 6), (6, 10)], hair, OUTLINE)
        d.line((9, 4, 12, 3), fill=hair_hi)
        d.line((14, 3, 16, 5), fill=hair_hi)
    elif hair_style == "grey":
        poly(d, [(5, 9), (6, 5), (10, 3), (15, 3), (19, 6), (18, 10), (16, 7), (12, 6), (8, 7), (6, 11)], hair, OUTLINE)
        d.line((8, 5, 12, 4), fill=hair_hi)
        d.line((14, 4, 17, 6), fill=hair_hi)
    else:
        poly(d, [(5, 9), (6, 5), (9, 3), (14, 3), (18, 5), (19, 9), (17, 8), (15, 6), (12, 7), (9, 6), (7, 9)], hair, OUTLINE)
        d.line((8, 5, 12, 4), fill=hair_hi)
        d.line((14, 4, 16, 6), fill=hair_hi)
    if hat:
        rr(d, (5, 2, 18, 6), hat, 2, OUTLINE, 1)
        d.line((4, 6, 19, 6), fill=OUTLINE)
        d.line((7, 3, 13, 3), fill=hair_hi)
    if acc == "staff":
        d.line((20, 9, 20, 30), fill=(132, 86, 52, 255), width=2)
        ell(d, (18, 6, 22, 10), CYAN, OUTLINE, 1)
    elif acc == "bottle":
        d.rectangle((1, 20, 4, 25), fill=(232, 94, 134, 255), outline=OUTLINE)
        d.point((2, 21), fill=WHITE)
        d.point((2, 19), fill=CREAM)
    elif acc == "hammer":
        d.line((19, 19, 22, 25), fill=(120, 78, 48, 255), width=2)
        rr(d, (18, 16, 24, 20), (160, 168, 184, 255), 1, OUTLINE, 1)
    elif acc == "tablet":
        rr(d, (1, 18, 8, 25), (176, 186, 208, 255), 1, OUTLINE, 1)
        d.rectangle((2, 19, 7, 23), fill=(94, 230, 255, 255))
    elif acc == "phone":
        rr(d, (19, 20, 23, 26), (28, 32, 52, 255), 1, OUTLINE, 1)
        d.point((21, 21), fill=CYAN)
    elif acc == "glass":
        ell(d, (18, 18, 24, 24), (150, 224, 255, 120), GOLD, 1)
        d.line((23, 24, 24, 26), fill=GOLD_LO, width=2)
    elif acc == "tie":
        d.line((11, 17, 12, 25), fill=RED, width=2)
        d.line((8, 17, 11, 19), fill=WHITE)
        d.line((16, 17, 13, 19), fill=WHITE)
    if acc == "glasses":
        d.rectangle((7, 10, 11, 13), outline=GOLD, width=1)
        d.rectangle((12, 10, 16, 13), outline=GOLD, width=1)
        d.line((11, 11, 12, 11), fill=GOLD)
    return img


def build_npcs():
    out = {}
    out["npc_bit"] = npc_bit()
    out["npc_edward"] = humanoid((226, 186, 142, 255), (206, 208, 214, 255), (244, 244, 248, 255), (58, 116, 86, 255), (84, 154, 108, 255), (72, 68, 82, 255), acc="staff", hair_style="long", beard=(218, 220, 226, 255))
    out["npc_boris"] = humanoid((238, 196, 150, 255), (120, 74, 46, 255), (176, 112, 68, 255), (118, 72, 158, 255), (156, 100, 204, 255), (80, 62, 82, 255), acc="bottle", hair_style="short", beard=(120, 74, 46, 255))
    out["npc_gregor"] = humanoid((214, 162, 118, 255), (96, 56, 42, 255), (150, 90, 62, 255), (126, 126, 142, 255), (162, 164, 182, 255), (62, 52, 58, 255), acc="hammer", hair_style="bald", beard=(132, 76, 48, 255))
    out["npc_artem"] = humanoid((240, 200, 158, 255), (64, 48, 48, 255), (110, 82, 72, 255), (54, 102, 176, 255), (86, 142, 214, 255), (48, 52, 72, 255), acc="tablet", hair_style="short")
    out["npc_maxim"] = humanoid((246, 204, 162, 255), (192, 120, 58, 255), (236, 168, 92, 255), (232, 132, 44, 255), (255, 170, 78, 255), (64, 68, 92, 255), acc="phone", hair_style="spiky")
    out["npc_igor"] = humanoid((236, 194, 152, 255), (72, 62, 74, 255), (122, 108, 120, 255), (192, 62, 76, 255), (228, 90, 102, 255), (52, 56, 74, 255), acc="glass", hair_style="short")
    out["npc_director"] = humanoid((226, 190, 152, 255), (198, 200, 210, 255), (240, 242, 248, 255), (42, 46, 68, 255), (72, 78, 108, 255), (34, 38, 56, 255), acc="tie", hair_style="grey")
    # glasses overlay on director
    img = out["npc_director"]
    d = ImageDraw.Draw(img)
    d.rectangle((7, 10, 11, 13), outline=GOLD, width=1)
    d.rectangle((12, 10, 16, 13), outline=GOLD, width=1)
    d.line((11, 11, 12, 11), fill=GOLD)
    out["npc_villager1"] = humanoid((234, 192, 148, 255), (148, 88, 48, 255), (204, 132, 74, 255), (88, 152, 96, 255), (124, 188, 124, 255), (88, 70, 62, 255), hair_style="long")
    out["npc_villager2"] = humanoid((220, 174, 128, 255), (48, 40, 48, 255), (86, 74, 84, 255), (188, 154, 78, 255), (232, 198, 110, 255), (74, 68, 86, 255), hair_style="short", hat=(168, 112, 66, 255))
    for name, img in out.items():
        save(img, "sprites", name)
    return len(out)


def slime(c1, c2, c3, eyes=True, eye_count=2):
    img = canvas(24, 24)
    d = ImageDraw.Draw(img)
    ell(d, (3, 9, 21, 22), c1, OUTLINE, 1)
    ell(d, (6, 12, 18, 21), c2, None, 0)
    ell(d, (8, 6, 16, 14), c1, OUTLINE, 1)
    d.arc((6, 10, 16, 20), 200, 320, fill=WHITE, width=1)
    if eyes:
        for i in range(eye_count):
            ex = 8 + i * 5
            ell(d, (ex, 12, ex + 2, 15), INK, None, 0)
            dot(img, ex, 12, WHITE)
    d.line((10, 18, 14, 18), fill=c3)
    for x, y in ((4, 18), (20, 15), (12, 8)):
        dot(img, x, y, c3)
    return img


def enemy_bugslime():
    img = slime((126, 88, 188, 255), (164, 122, 224, 255), GREEN_LIME, eye_count=2)
    d = ImageDraw.Draw(img)
    for x, y in ((6, 13), (17, 18), (12, 21), (15, 10)):
        d.rectangle((x, y, x + 2, y + 1), fill=GREEN_LIME)
    d.line((9, 6, 7, 2), fill=OUTLINE)
    d.line((15, 6, 17, 2), fill=OUTLINE)
    dot(img, 7, 2, GREEN_LIME)
    dot(img, 17, 2, GREEN_LIME)
    return img


def enemy_glitchbug():
    img = canvas(24, 24)
    d = ImageDraw.Draw(img)
    ell(d, (5, 7, 19, 20), (54, 92, 196, 255), OUTLINE, 2)
    d.arc((7, 9, 17, 18), 190, 330, fill=(118, 176, 255, 255), width=2)
    d.line((12, 8, 12, 20), fill=(28, 42, 108, 255))
    for x, y in ((1, 10), (1, 15), (22, 10), (22, 15), (4, 21), (19, 21)):
        d.line((12, 15, x, y), fill=OUTLINE)
    ell(d, (9, 4, 15, 9), (96, 74, 168, 255), OUTLINE, 1)
    dot(img, 10, 6, PINK)
    dot(img, 14, 6, CYAN)
    d.line((12, 4, 10, 1), fill=OUTLINE)
    d.line((12, 4, 14, 1), fill=OUTLINE)
    dot(img, 10, 1, PINK)
    dot(img, 14, 1, CYAN)
    return img


def enemy_pixel():
    img = canvas(24, 24)
    d = ImageDraw.Draw(img)
    r = random.Random(5)
    for _ in range(10):
        x, y = r.randrange(2, 20), r.randrange(2, 20)
        if abs(x - 12) + abs(y - 12) < 10:
            d.rectangle((x, y, x + r.choice((1, 2, 3)), y + r.choice((1, 2))), fill=r.choice([RED, RED_DK, INK, PINK]))
    d.rectangle((6, 6, 17, 17), fill=RED, outline=OUTLINE, width=2)
    d.rectangle((8, 9, 10, 13), fill=WHITE)
    d.rectangle((13, 9, 15, 13), fill=WHITE)
    d.point((9, 10), fill=INK)
    d.point((14, 10), fill=INK)
    d.line((9, 15, 14, 15), fill=INK)
    d.point((4, 3), fill=PINK)
    d.point((19, 19), fill=RED)
    d.point((18, 3), fill=RED)
    return img


def enemy_wisp():
    img = canvas(24, 24)
    d = ImageDraw.Draw(img)
    ell(d, (5, 6, 19, 20), (52, 36, 96, 255), OUTLINE, 1)
    ell(d, (8, 9, 16, 17), (94, 62, 168, 255), None, 0)
    ell(d, (10, 11, 14, 15), (255, 224, 130, 255), None, 0)
    ell(d, (9, 10, 11, 12), WHITE, None, 0)
    ell(d, (13, 10, 15, 12), WHITE, None, 0)
    d.polygon([(5, 18), (2, 22), (7, 21)], fill=PINK, outline=OUTLINE)
    d.polygon([(19, 18), (22, 22), (17, 21)], fill=CYAN, outline=OUTLINE)
    for x, y, c in ((3, 8, PURPLE), (21, 7, PINK), (12, 3, CYAN), (18, 21, WHITE)):
        d.point((x, y), fill=c)
    return img


def enemy_wolf():
    img = canvas(24, 24)
    d = ImageDraw.Draw(img)
    ell(d, (4, 10, 21, 21), (118, 128, 148, 255), OUTLINE, 1)
    ell(d, (2, 5, 12, 14), (146, 156, 174, 255), OUTLINE, 1)
    ell(d, (14, 12, 22, 20), (92, 100, 122, 255), None, 0)
    poly(d, [(3, 6), (4, 1), (7, 5)], (118, 128, 148, 255), OUTLINE)
    poly(d, [(7, 5), (10, 1), (10, 7)], (118, 128, 148, 255), OUTLINE)
    ell(d, (4, 7, 5, 9), INK, None, 0)
    dot(img, 4, 8, CYAN)
    d.rectangle((1, 10, 3, 12), fill=INK)
    d.line((15, 21, 14, 23), fill=OUTLINE, width=2)
    d.line((19, 20, 20, 23), fill=OUTLINE, width=2)
    d.line((21, 14, 23, 11), fill=(118, 128, 148, 255), width=2)
    return img


def enemy_bat():
    img = canvas(24, 24)
    d = ImageDraw.Draw(img)
    poly(d, [(2, 6), (8, 9), (9, 14), (4, 12), (1, 16)], (86, 54, 142, 255), OUTLINE)
    poly(d, [(22, 6), (16, 9), (15, 14), (20, 12), (23, 16)], (86, 54, 142, 255), OUTLINE)
    ell(d, (8, 7, 16, 18), (132, 88, 196, 255), OUTLINE, 1)
    poly(d, [(8, 8), (9, 3), (11, 8)], (132, 88, 196, 255), OUTLINE)
    poly(d, [(13, 8), (15, 3), (16, 8)], (132, 88, 196, 255), OUTLINE)
    dot(img, 10, 11, PINK)
    dot(img, 14, 11, PINK)
    d.line((11, 14, 13, 14), fill=INK)
    d.point((5, 9), fill=(150, 108, 214, 255))
    d.point((19, 9), fill=(150, 108, 214, 255))
    return img


def enemy_robot():
    img = canvas(24, 24)
    d = ImageDraw.Draw(img)
    rr(d, (5, 8, 19, 20), (128, 110, 92, 255), 2, OUTLINE, 1)
    rr(d, (7, 3, 17, 10), (158, 140, 116, 255), 2, OUTLINE, 1)
    d.rectangle((9, 5, 15, 7), fill=(28, 34, 54, 255))
    dot(img, 10, 6, CYAN)
    dot(img, 14, 6, CYAN)
    d.line((5, 11, 2, 15), fill=OUTLINE, width=2)
    d.line((19, 11, 22, 15), fill=OUTLINE, width=2)
    d.rectangle((8, 12, 16, 14), fill=(78, 68, 62, 255), outline=OUTLINE)
    dot(img, 10, 13, RED)
    dot(img, 13, 13, GREEN_LIME)
    rr(d, (7, 20, 10, 23), (86, 76, 70, 255), 1)
    rr(d, (14, 20, 17, 23), (86, 76, 70, 255), 1)
    d.line((12, 3, 12, 1), fill=OUTLINE)
    dot(img, 12, 1, GOLD)
    return img


def enemy_golem():
    img = canvas(24, 24)
    d = ImageDraw.Draw(img)
    poly(d, [(6, 8), (12, 3), (18, 8), (20, 19), (15, 22), (9, 22), (4, 19)], (78, 86, 146, 255), OUTLINE)
    poly(d, [(9, 8), (12, 5), (15, 8), (14, 16), (10, 16)], (142, 108, 230, 255), None)
    d.line((12, 6, 12, 15), fill=WHITE)
    ell(d, (8, 11, 10, 13), CYAN, None, 0)
    ell(d, (14, 11, 16, 13), CYAN, None, 0)
    poly(d, [(4, 10), (1, 16), (5, 16)], (94, 102, 168, 255), OUTLINE)
    poly(d, [(20, 10), (23, 16), (19, 16)], (94, 102, 168, 255), OUTLINE)
    d.point((7, 20), fill=CYAN)
    d.point((16, 21), fill=PINK)
    return img


def boss_frame(phase: int):
    img = canvas(64, 64)
    d = ImageDraw.Draw(img)
    cx, cy = 32, 34
    r = random.Random(700 + phase)
    # tendrils
    for i in range(10):
        a = i * math.pi * 2 / 10 + phase * 0.5
        x1 = int(cx + math.cos(a) * 15)
        y1 = int(cy + math.sin(a) * 14)
        x2 = int(cx + math.cos(a + 0.3) * (24 + phase * 2))
        y2 = int(cy + math.sin(a + 0.3) * (22 + phase * 2))
        d.line((x1, y1, x2, y2), fill=(48, 28, 96, 255), width=4)
        d.line((x1, y1, x2, y2), fill=(104, 64, 188, 255), width=2)
        d.rectangle((x2 - 2, y2 - 2, x2 + 2, y2 + 2), fill=OUTLINE)
        d.rectangle((x2 - 1, y2 - 1, x2 + 1, y2 + 1), fill=r.choice([PINK, CYAN, PURPLE]))
    # body mass
    body = [(32, 8), (44, 11), (54, 20), (56, 34), (51, 47), (40, 55), (28, 54), (15, 48), (9, 35), (11, 21), (21, 11)]
    if phase == 1:
        body = [(32, 10), (43, 12), (52, 22), (54, 35), (48, 46), (38, 53), (27, 52), (17, 47), (10, 35), (12, 22), (21, 13)]
    elif phase == 2:
        body = [(32, 6), (40, 12), (50, 10), (54, 22), (58, 34), (51, 46), (44, 56), (32, 52), (22, 57), (15, 47), (8, 36), (11, 22), (15, 11), (25, 13)]
    poly(d, body, (40, 24, 84, 255), OUTLINE)
    inner = [(32, 13), (42, 17), (48, 26), (49, 37), (43, 46), (32, 50), (21, 46), (15, 37), (16, 26), (22, 17)]
    poly(d, inner, (66, 38, 128, 255), None)
    d.arc((17, 16, 47, 49), 200, 330, fill=(128, 86, 214, 255), width=3)
    d.arc((19, 20, 45, 47), 20, 140, fill=(28, 16, 64, 255), width=3)
    # cracks / glowing core
    core = (255, 107, 154, 255) if phase else (94, 230, 255, 255)
    if phase == 2:
        core = (255, 224, 130, 255)
    ell(d, (26, 27, 38, 39), core, OUTLINE, 2)
    ell(d, (29, 30, 35, 36), WHITE, None, 0)
    for i in range(6 + phase * 2):
        a = r.random() * 6.283
        rr_ = r.uniform(10, 20)
        x, y = int(cx + math.cos(a) * rr_), int(cy + math.sin(a) * rr_)
        d.line((cx, cy, x, y), fill=(*core[:3], 120), width=1)
        d.rectangle((x - 1, y - 1, x + 1, y + 1), fill=r.choice([CYAN, PINK, PURPLE, WHITE]))
    # eyes (multiple)
    eyes = [(20, 23), (41, 21), (25, 40), (39, 41), (31, 19)]
    for i, (ex, ey) in enumerate(eyes[: 2 + phase * 2]):
        ell(d, (ex, ey, ex + 5, ey + 5), INK, None, 0)
        ell(d, (ex + 1, ey + 1, ex + 3, ey + 3), (255, 232, 150, 255) if i % 2 == 0 else PINK, None, 0)
        dot(img, ex + 1, ey + 1, WHITE)
    # floating shards
    for _ in range(10 + phase * 6):
        x, y = r.randrange(2, 60), r.randrange(2, 60)
        if (x - 32) ** 2 + (y - 34) ** 2 > 20 ** 2:
            c = r.choice([CYAN, PINK, PURPLE, WHITE, GOLD])
            d.rectangle((x, y, x + r.choice((1, 2)), y + 1), fill=c)
    return img


def weakpoint():
    img = canvas(20, 20)
    d = ImageDraw.Draw(img)
    ell(d, (2, 2, 17, 17), (255, 107, 154, 80), None, 0)
    d.polygon([(10, 1), (13, 7), (19, 10), (13, 13), (10, 19), (7, 13), (1, 10), (7, 7)], fill=PINK, outline=OUTLINE)
    d.polygon([(10, 5), (12, 9), (15, 10), (12, 11), (10, 15), (8, 11), (5, 10), (8, 9)], fill=WHITE)
    ell(d, (8, 8, 12, 12), (255, 107, 154, 255), None, 0)
    return img


def build_enemies():
    out = {
        "enemy_bugslime": enemy_bugslime(),
        "enemy_glitchbug": enemy_glitchbug(),
        "enemy_pixel": enemy_pixel(),
        "enemy_wisp": enemy_wisp(),
        "enemy_wolf": enemy_wolf(),
        "enemy_bat": enemy_bat(),
        "enemy_robot": enemy_robot(),
        "enemy_golem": enemy_golem(),
        "boss_weakpoint": weakpoint(),
    }
    for name, img in out.items():
        save(img, "sprites", name)
    sheet = canvas(64 * 3, 64)
    for i in range(3):
        sheet.alpha_composite(boss_frame(i), (i * 64, 0))
    save(sheet, "sprites", "boss_memory")
    return len(out) + 1


def portrait_from(sprite: Image.Image, bg1, bg2, accent, crop=None):
    base = canvas(64, 64)
    d = ImageDraw.Draw(base)
    for y in range(64):
        t = y / 63
        col = tuple(int(bg1[i] * (1 - t) + bg2[i] * t) for i in range(3)) + (255,)
        d.line((0, y, 63, y), fill=col)
    # pixel sparkle grid
    r = random.Random(bg1[0] + accent[0])
    for _ in range(22):
        x, y = r.randrange(64), r.randrange(64)
        d.point((x, y), fill=(*accent[:3], 90))
    img = sprite.convert("RGBA")
    if img.width > 48:
        img = img.resize((48, int(img.height * 48 / img.width)), Image.NEAREST)
    if img.width < 48:
        img = img.resize((48, int(img.height * 48 / img.width)), Image.NEAREST)
    px = (64 - img.width) // 2
    py = 64 - img.height - 1
    base.alpha_composite(img, (px, max(0, py)))
    # frame corners
    d.rectangle((0, 0, 63, 63), outline=OUTLINE, width=2)
    d.line((2, 2, 10, 2), fill=accent)
    d.line((2, 2, 2, 10), fill=accent)
    d.line((61, 61, 53, 61), fill=accent)
    d.line((61, 61, 61, 53), fill=accent)
    return base


def build_portraits(hero_sheet):
    hero_down = hero_sheet.crop((0, 0, 24, 32))
    hs = {}
    for i, (name, spr, bg1, bg2, acc) in enumerate([
        ("hero", hero_down, (28, 42, 68), (14, 20, 38), GOLD),
        ("bit", npc_bit(), (22, 58, 76), (12, 28, 46), CYAN),
        ("edward", humanoid((226, 186, 142, 255), (206, 208, 214, 255), (244, 244, 248, 255), (58, 116, 86, 255), (84, 154, 108, 255), (72, 68, 82, 255), acc="staff", hair_style="long", beard=(218, 220, 226, 255)), (38, 64, 48), (18, 32, 30), GREEN_LIME),
        ("boris", humanoid((238, 196, 150, 255), (120, 74, 46, 255), (176, 112, 68, 255), (118, 72, 158, 255), (156, 100, 204, 255), (80, 62, 82, 255), acc="bottle", hair_style="short", beard=(120, 74, 46, 255)), (58, 34, 84), (28, 18, 50), PURPLE),
        ("gregor", humanoid((214, 162, 118, 255), (96, 56, 42, 255), (150, 90, 62, 255), (126, 126, 142, 255), (162, 164, 182, 255), (62, 52, 58, 255), acc="hammer", hair_style="bald", beard=(132, 76, 48, 255)), (70, 44, 34), (34, 22, 22), GOLD_LO),
        ("artem", humanoid((240, 200, 158, 255), (64, 48, 48, 255), (110, 82, 72, 255), (54, 102, 176, 255), (86, 142, 214, 255), (48, 52, 72, 255), acc="tablet", hair_style="short"), (28, 50, 88), (14, 24, 46), CYAN),
        ("maxim", humanoid((246, 204, 162, 255), (192, 120, 58, 255), (236, 168, 92, 255), (232, 132, 44, 255), (255, 170, 78, 255), (64, 68, 92, 255), acc="phone", hair_style="spiky"), (86, 52, 26), (42, 26, 20), GOLD),
        ("igor", humanoid((236, 194, 152, 255), (72, 62, 74, 255), (122, 108, 120, 255), (192, 62, 76, 255), (228, 90, 102, 255), (52, 56, 74, 255), acc="glass", hair_style="short"), (80, 32, 44), (38, 18, 30), PINK),
        ("director", Image.open(OUT / "sprites" / "npc_director.png"), (48, 48, 74), (20, 22, 40), GOLD_HI),
        ("memory", boss_frame(2), (48, 22, 86), (14, 8, 34), PINK),
        ("mira", Image.open(OUT / "sprites" / "npc_villager1.png"), (34, 62, 44), (16, 32, 28), GREEN),
        ("keeper", Image.open(OUT / "sprites" / "npc_villager2.png"), (72, 52, 30), (34, 24, 20), GOLD),
    ]):
        hs[name] = portrait_from(spr, bg1, bg2, acc)
    # System / unknown: glitch portrait
    sys_img = canvas(64, 64)
    d = ImageDraw.Draw(sys_img)
    d.rectangle((0, 0, 63, 63), fill=(10, 12, 26, 255), outline=OUTLINE, width=2)
    for y in range(4, 60, 3):
        col = CYAN if y % 9 == 0 else (54, 78, 128, 255)
        x0 = 6 + (y * 7) % 14
        d.line((x0, y, x0 + 14 + (y * 3) % 20, y), fill=col)
    d.rectangle((22, 20, 42, 44), fill=(18, 24, 44, 255), outline=CYAN)
    d.text((26, 28), ">_", fill=CYAN)
    for x, y, c in ((8, 8, PINK), (55, 12, PURPLE), (12, 52, CYAN), (52, 50, GOLD)):
        d.rectangle((x, y, x + 2, y + 2), fill=c)
    hs["system"] = sys_img
    for name, img in hs.items():
        save(img, "portraits", name)
    return len(hs)


def contact_sheet(hero_sheet):
    bg = Image.new("RGBA", (900, 560), (17, 20, 36, 255))
    x = 10
    for i in range(8):
        f = hero_sheet.crop((i * 24, 0, i * 24 + 24, 32)).resize((72, 96), Image.NEAREST)
        bg.alpha_composite(f, (x, 12))
        x += 76
    sprites = ["npc_bit", "npc_edward", "npc_boris", "npc_gregor", "npc_artem", "npc_maxim", "npc_igor", "npc_director", "npc_villager1", "npc_villager2"]
    for i, name in enumerate(sprites):
        im = Image.open(OUT / "sprites" / f"{name}.png").resize((72, 96), Image.NEAREST)
        bg.alpha_composite(im, (10 + i * 76, 122))
    enemies = ["enemy_bugslime", "enemy_glitchbug", "enemy_pixel", "enemy_wisp", "enemy_wolf", "enemy_bat", "enemy_robot", "enemy_golem", "boss_weakpoint"]
    for i, name in enumerate(enemies):
        im = Image.open(OUT / "sprites" / f"{name}.png").resize((72, 72), Image.NEAREST)
        bg.alpha_composite(im, (10 + i * 76, 232))
    boss = Image.open(OUT / "sprites" / "boss_memory.png")
    for i in range(3):
        b = boss.crop((i * 64, 0, i * 64 + 64, 64)).resize((128, 128), Image.NEAREST)
        bg.alpha_composite(b, (10 + i * 136, 318))
    for i, name in enumerate(["hero", "bit", "edward", "boris", "gregor", "artem", "maxim", "igor", "director", "memory"]):
        p = Image.open(OUT / "portraits" / f"{name}.png")
        bg.alpha_composite(p, (430 + (i % 5) * 70, 320 + (i // 5) * 70))
    dest = DOCS / "art-sprites-preview.png"
    bg.save(dest)
    return dest


def build_all():
    hero_sheet = build_hero()
    npcs = build_npcs()
    enemies = build_enemies()
    portraits = build_portraits(hero_sheet)
    return {"hero": 1, "npcs": npcs, "enemies": enemies, "portraits": portraits, "preview": contact_sheet(hero_sheet)}


if __name__ == "__main__":
    print(build_all())
