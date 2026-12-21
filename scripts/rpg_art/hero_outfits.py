#!/usr/bin/env python3
"""Derive alternate hero outfits from the Gemini-generated hero sheet and portrait.

Office outfit: dark teal zip hoodie + lanyard/badge (for the real office world).
Coderia outfit: bright amber/cream explorer jacket + teal scarf + satchel (digital world).
No new characters are drawn: every frame keeps the Gemini face/hair/proportions,
only the clothing palette and small outfit details are edited.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
GEM = ROOT / "viewer" / "coderia" / "assets" / "gemini"
HERO_DIR = GEM / "hero"
PORTRAIT_DIR = GEM / "portraits"


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def ramp(pal, t):
    t = max(0.0, min(1.0, t))
    if t < 0.5:
        return lerp(pal[0], pal[1], t / 0.5)
    if t < 0.8:
        return lerp(pal[1], pal[2], (t - 0.5) / 0.3)
    return lerp(pal[2], pal[3], (t - 0.8) / 0.2)


OFFICE_PAL = [(26, 64, 94), (38, 108, 132), (76, 168, 182), (148, 228, 232)]
CODERIA_PAL = [(126, 62, 22), (206, 118, 38), (250, 178, 64), (255, 236, 164)]


def teal_mask(rgb, alpha):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    return (alpha > 110) & (g > r + 20) & (g > 78) & (b > r + 8) & (g < 200) & (b > 70)


def lum(rgb):
    return 0.3 * rgb[..., 0] + 0.59 * rgb[..., 1] + 0.11 * rgb[..., 2]


def recolor_hero(img: Image.Image, dir_name: str, style: str) -> Image.Image:
    arr = np.array(img.convert("RGBA"))
    rgb = arr[..., :3].astype(np.float32)
    alpha = arr[..., 3]
    mask = teal_mask(rgb, alpha)
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return img.copy()
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    # White shirt print inside the torso box becomes clothing shading too.
    sub = rgb[y0:y1 + 1, x0:x1 + 1]
    sa = alpha[y0:y1 + 1, x0:x1 + 1]
    mx = sub.max(axis=2)
    mn = sub.min(axis=2)
    whitish = (sa > 110) & (mn > 135) & ((mx - mn) < 46)
    fill = np.zeros_like(mask)
    fill[y0:y1 + 1, x0:x1 + 1] = whitish
    mask = mask | fill
    # luminance range over the clothing mask
    L = lum(rgb)
    vals = L[mask]
    lo, hi = float(np.percentile(vals, 4)), float(np.percentile(vals, 98))
    pal = OFFICE_PAL if style == "office" else CODERIA_PAL
    t = np.clip((L - lo) / max(1.0, hi - lo), 0, 1)
    out = rgb.copy()
    # Apply ramp per-pixel (vectorized gradient)
    stops = [0.0, 0.5, 0.8, 1.0]
    cols = np.array(pal, dtype=np.float32)
    tt = np.clip(t, 0, 1)
    col = np.zeros_like(rgb)
    idx = np.zeros(t.shape, dtype=np.int32)
    idx[tt >= 0.5] = 1
    idx[tt >= 0.8] = 2
    seg_t = np.zeros_like(tt)
    for i in range(3):
        m = idx == i
        a0, a1 = stops[i], stops[i + 1]
        if i == 2:
            seg_t = np.where(m, (tt - 0.8) / 0.2, seg_t)
        elif i == 0:
            seg_t = np.where(m, tt / 0.5, seg_t)
        else:
            seg_t = np.where(m, (tt - 0.5) / 0.3, seg_t)
        for c in range(3):
            col[..., c] = np.where(m, cols[i, c] + (cols[i + 1, c] - cols[i, c]) * seg_t, col[..., c])
    out[mask] = col[mask]
    res = Image.fromarray(np.dstack([np.clip(out, 0, 255).astype(np.uint8), alpha]), "RGBA")
    d = ImageDraw.Draw(res)
    cx = (x0 + x1) // 2
    if style == "office":
        # zipper down the middle + collar line (only on front/back-ish views)
        if dir_name in ("down", "up"):
            for y in range(y0 + 2, y1 + 1):
                if mask[y, cx]:
                    d.point((cx, y), fill=(206, 232, 236))
            d.rectangle((cx - 1, y0 + 1, cx + 1, y0 + 3), fill=(44, 120, 140))
        if dir_name == "down":
            # orange lanyard + badge
            lx = cx - 4 if cx - 4 >= x0 else cx + 4
            d.line((cx - 3, y0, lx, y0 + 7), fill=(255, 150, 52))
            d.line((cx + 3, y0, lx + 2, y0 + 7), fill=(255, 150, 52))
            d.rectangle((lx - 1, y0 + 7, lx + 3, y0 + 11), fill=(255, 236, 200), outline=(60, 40, 20))
            d.point((lx + 1, y0 + 9), fill=(255, 150, 52))
        elif dir_name in ("left", "right"):
            bx = cx + (2 if dir_name == "right" else -2)
            d.rectangle((bx - 2, y0 + 7, bx + 1, y0 + 10), fill=(255, 236, 200), outline=(60, 40, 20))
            d.line((cx, y0, bx, y0 + 7), fill=(255, 150, 52))
    else:
        # teal scarf band across the top of the torso
        scarf_rows = range(y0, min(y0 + 3, y1 + 1))
        for y in scarf_rows:
            for x in range(x0, x1 + 1):
                if mask[y, x]:
                    d.point((x, y), fill=(54, 190, 186) if (x + y) % 3 else (146, 240, 228))
        if dir_name in ("down", "left", "right"):
            # cream lapels near the collar
            for x in range(max(x0, cx - 4), min(x1, cx + 4) + 1):
                for y in range(y0 + 2, min(y0 + 5, y1 + 1)):
                    if mask[y, x] and y < y0 + 4:
                        d.point((x, y), fill=(255, 244, 205))
            # glowing cyan diamond emblem on chest
            ey = y0 + 7
            for dx, dy in ((0, -2), (-1, -1), (1, -1), (-2, 0), (-1, 0), (0, 0), (1, 0), (2, 0), (0, 1), (-1, 1), (1, 1), (0, 2)):
                px, py = cx + dx, ey + dy
                if 0 <= py < res.height and 0 <= px < res.width and mask[py, px]:
                    d.point((px, py), fill=(132, 246, 255) if abs(dx) + abs(dy) <= 1 else (56, 182, 210))
            # brown satchel strap diagonal
            for k in range(0, x1 - x0 + 1):
                sx, sy = x0 + k, y0 + 4 + int(k * (y1 - y0 - 5) / max(1, (x1 - x0)))
                if 0 <= sy < res.height and 0 <= sx < res.width and mask[sy, sx]:
                    d.point((sx, sy), fill=(120, 78, 44))
        elif dir_name == "up":
            # backpack hint on the back
            bx0, bx1 = cx - 7, cx + 7
            by0, by1 = y0 + 4, min(y1 - 1, y0 + 15)
            d.rounded_rectangle((bx0, by0, bx1, by1), radius=2, fill=(150, 96, 52), outline=(86, 52, 30))
            d.rectangle((bx0 + 2, by0 + 2, bx1 - 2, by0 + 4), fill=(188, 128, 72))
            d.rectangle((cx - 1, by0 + 6, cx + 1, by0 + 9), fill=(255, 214, 96))
    return res


def recolor_portrait(style: str) -> None:
    src = Image.open(PORTRAIT_DIR / "portrait_hero.png").convert("RGBA")
    arr = np.array(src)
    rgb = arr[..., :3].astype(np.float32)
    alpha = arr[..., 3]
    mask = teal_mask(rgb, alpha)
    # keep only lower part (clothing)
    mask[:92, :] = False
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    L = lum(rgb)
    vals = L[mask]
    lo, hi = float(np.percentile(vals, 2)), float(np.percentile(vals, 99))
    t = np.clip((L - lo) / max(1.0, hi - lo), 0, 1)
    pal = OFFICE_PAL if style == "office" else CODERIA_PAL
    stops = [0.0, 0.5, 0.8, 1.0]
    cols = np.array(pal, dtype=np.float32)
    col = np.zeros_like(rgb)
    idx = np.zeros(t.shape, dtype=np.int32); idx[t >= 0.5] = 1; idx[t >= 0.8] = 2
    seg_t = np.zeros_like(t)
    for i in range(3):
        m = idx == i
        if i == 0: seg_t = np.where(m, t / 0.5, seg_t)
        elif i == 1: seg_t = np.where(m, (t - 0.5) / 0.3, seg_t)
        else: seg_t = np.where(m, (t - 0.8) / 0.2, seg_t)
        for c in range(3):
            col[..., c] = np.where(m, cols[i, c] + (cols[i + 1, c] - cols[i, c]) * seg_t, col[..., c])
    out = rgb.copy(); out[mask] = col[mask]
    res = Image.fromarray(np.dstack([np.clip(out, 0, 255).astype(np.uint8), alpha]), "RGBA")
    d = ImageDraw.Draw(res)
    # scarf band at the collar
    scarf_y = y0 + 2
    for x in range(x0 + 2, x1 - 1):
        if mask[scarf_y, x] or mask[scarf_y + 1, x]:
            for yy in range(scarf_y, scarf_y + 9):
                if yy < res.height and (mask[yy, x] or yy <= scarf_y + 3):
                    d.point((x, yy), fill=(54, 190, 186) if (x + yy) % 4 else (146, 240, 228))
    # cream collar edges
    for x in range(x0 + 4, x1 - 3):
        for yy in range(scarf_y + 9, scarf_y + 12):
            if mask[yy, x]:
                d.point((x, yy), fill=(255, 244, 205))
    # emblem
    cx = (x0 + x1) // 2 + 14
    ey = scarf_y + 17
    for dx, dy in ((0, -4), (-1, -3), (1, -3), (-2, -2), (-1, -2), (0, -2), (1, -2), (2, -2), (-3, -1), (-2, -1), (-1, -1), (0, -1), (1, -1), (2, -1), (3, -1), (-2, 0), (-1, 0), (0, 0), (1, 0), (2, 0), (-1, 1), (0, 1), (1, 1), (0, 2)):
        px, py = cx + dx, ey + dy
        if 0 <= py < res.height and 0 <= px < res.width:
            d.point((px, py), fill=(132, 246, 255) if abs(dx) + abs(dy) <= 2 else (56, 182, 210))
    suffix = "office" if style == "office" else "coderia"
    res.save(PORTRAIT_DIR / f"portrait_hero_{suffix}.png")


def main() -> None:
    for dir_name in ("down", "up", "left", "right"):
        for frame in (0, 1):
            src = Image.open(HERO_DIR / f"hero_{dir_name}_{frame}.png").convert("RGBA")
            for style in ("office",):
                out = recolor_hero(src, dir_name, style)
                out.save(HERO_DIR / f"hero_{style}_{dir_name}_{frame}.png")
    recolor_portrait("office")
    print("hero outfits: office frames written (coderia outfit comes from Gemini sheet)")


if __name__ == "__main__":
    main()
