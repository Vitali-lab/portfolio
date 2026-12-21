#!/usr/bin/env python3
"""Palette variants of Gemini-generated NPC sheets for extra villagers/staff.

Keeps the original Gemini faces/proportions; changes hair/clothes palettes and adds
a tiny pixel accessory where needed (straw hat for Nika).
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
NPC_DIR = ROOT / "viewer" / "coderia" / "assets" / "gemini" / "npcs"


def lum(rgb):
    return 0.3 * rgb[..., 0] + 0.59 * rgb[..., 1] + 0.11 * rgb[..., 2]


def map_ramp(arr, mask, pal, lo=None, hi=None):
    rgb = arr[..., :3].astype(np.float32)
    L = lum(rgb)
    vals = L[mask]
    if len(vals) == 0:
        return
    if lo is None: lo = float(np.percentile(vals, 3))
    if hi is None: hi = float(np.percentile(vals, 97))
    t = np.clip((L - lo) / max(1.0, hi - lo), 0, 1)
    cols = np.array(pal, dtype=np.float32)
    col = np.zeros_like(rgb)
    for i in range(len(pal) - 1):
        t0 = i / (len(pal) - 1)
        t1 = (i + 1) / (len(pal) - 1)
        m = (t >= t0) & (t <= t1 if i == len(pal) - 2 else t < t1)
        local = np.clip((t - t0) / max(1e-5, t1 - t0), 0, 1)
        for c in range(3):
            col[..., c] = np.where(m, cols[i, c] + (cols[i + 1, c] - cols[i, c]) * local, col[..., c])
    arr[..., :3][mask] = np.clip(col[mask], 0, 255).astype(np.uint8)


def make_sonya():
    img = Image.open(NPC_DIR / "npc_artem.png").convert("RGBA")
    arr = np.array(img)
    rgb = arr[..., :3].astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    a = arr[..., 3]
    yy, xx = np.mgrid[0:arr.shape[0], 0:arr.shape[1]]
    hair = (a > 120) & (yy < 46) & (r < 115) & (g < 120) & (b < 140)
    shirt = (a > 120) & (yy >= 44) & (yy < 72) & (b > r + 18) & (b > 85) & (g < 190)
    pants = (a > 120) & (yy >= 68) & (r > g + 8) & (g > b + 4) & (r > 120) & (r < 230)
    map_ramp(arr, hair, [(46, 32, 78), (94, 62, 164), (150, 108, 230), (206, 174, 255)])
    map_ramp(arr, shirt, [(130, 84, 22), (206, 144, 42), (244, 190, 82), (255, 228, 150)])
    map_ramp(arr, pants, [(38, 56, 100), (62, 92, 154), (96, 134, 204), (152, 186, 236)])
    out = Image.fromarray(arr, "RGBA")
    out.save(NPC_DIR / "npc_sonya.png")


def make_nika():
    img = Image.open(NPC_DIR / "npc_mira.png").convert("RGBA")
    arr = np.array(img)
    rgb = arr[..., :3].astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    a = arr[..., 3]
    yy, xx = np.mgrid[0:arr.shape[0], 0:arr.shape[1]]
    # hair: warm brown above shoulders, exclude bright skin
    hair = (a > 120) & (yy < 55) & (r > g + 16) & (g > b + 2) & (r > 70) & (r < 218) & ~((r > 228) & (g > 165))
    # dress/cloth: below y=48, avoid skin arms (bright warm) & outline
    skin = (r > 225) & (g > 160) & (b > 120)
    cloth = (a > 120) & (yy >= 44) & ~hair & ~skin & (r + g + b > 150)
    map_ramp(arr, hair, [(132, 54, 18), (206, 92, 28), (250, 142, 54), (255, 196, 120)])
    map_ramp(arr, cloth, [(54, 96, 54), (86, 148, 78), (142, 198, 104), (220, 238, 168)])
    out = Image.fromarray(arr, "RGBA")
    d = ImageDraw.Draw(out)
    # little straw hat
    d.ellipse((12, 6, 52, 22), fill=(238, 196, 86, 255), outline=(92, 60, 24, 255), width=2)
    d.ellipse((21, 1, 43, 15), fill=(250, 214, 112, 255), outline=(92, 60, 24, 255), width=2)
    d.line((17, 11, 47, 11), fill=(198, 66, 58, 255), width=2)
    d.line((24, 6, 38, 6), fill=(255, 236, 164, 255), width=1)
    out.save(NPC_DIR / "npc_nika.png")


def make_marta():
    img = Image.open(NPC_DIR / "npc_mira.png").convert("RGBA")
    arr = np.array(img)
    rgb = arr[..., :3].astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    a = arr[..., 3]
    yy, xx = np.mgrid[0:arr.shape[0], 0:arr.shape[1]]
    hair = (a > 120) & (yy < 55) & (r > g + 16) & (g > b + 2) & (r > 70) & (r < 218) & ~((r > 228) & (g > 165))
    skin = (r > 225) & (g > 160) & (b > 120)
    cloth = (a > 120) & (yy >= 44) & ~hair & ~skin & (r + g + b > 150)
    map_ramp(arr, hair, [(84, 44, 26), (140, 78, 44), (192, 116, 66), (232, 166, 112)])
    map_ramp(arr, cloth, [(96, 76, 156), (140, 114, 206), (188, 164, 240), (246, 236, 255)])
    out = Image.fromarray(arr, "RGBA")
    d = ImageDraw.Draw(out)
    # white baker kerchief on the head
    d.pieslice((17, 3, 47, 27), 180, 360, fill=(250, 244, 228, 255), outline=(92, 60, 40, 255), width=2)
    d.line((22, 10, 42, 10), fill=(224, 210, 190, 255), width=1)
    out.save(NPC_DIR / "npc_marta.png")


if __name__ == "__main__":
    make_sonya(); make_nika(); make_marta()
    # preview
    bg = Image.new("RGBA", (3 * 74, 94), (40, 52, 80, 255))
    for i, n in enumerate(["npc_sonya", "npc_nika", "npc_marta"]):
        bg.alpha_composite(Image.open(NPC_DIR / f"{n}.png"), (i * 74 + 5, 4))
    bg.save(ROOT / "docs" / "coderia" / "npc-variants-preview.png")
    print("npc variants written")
