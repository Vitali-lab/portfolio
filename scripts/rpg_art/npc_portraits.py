#!/usr/bin/env python3
"""Square dialogue portraits for palette-variant NPCs, cropped from the Gemini NPC sprites."""
from __future__ import annotations

from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
GEM = ROOT / "viewer" / "coderia" / "assets" / "gemini"

SPECS = {
    "sonya": ("npcs/npc_sonya.png", (86, 74, 174), (30, 34, 84)),
    "nika": ("npcs/npc_nika.png", (104, 178, 118), (28, 48, 66)),
    "marta": ("npcs/npc_marta.png", (168, 124, 214), (42, 30, 76)),
}


def make(name, src_rel, top_rgb, bot_rgb):
    src = Image.open(GEM / src_rel).convert("RGBA")
    # find opaque content bbox
    bbox = src.getbbox()
    x0, y0, x1, y1 = bbox
    w = x1 - x0
    # crop head + shoulders
    crop_h = min(src.height, int(w * 1.02))
    cx = (x0 + x1) // 2
    crop = src.crop((max(0, cx - w // 2), y0, min(src.width, cx + w // 2), y0 + crop_h))
    size = 136
    # background radial gradient
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    d = np.sqrt(((xx - 68) / 86) ** 2 + ((yy - 62) / 86) ** 2)
    d = np.clip(d, 0, 1)[..., None]
    arr = np.zeros((size, size, 4), dtype=np.float32)
    for c in range(3):
        arr[..., c] = top_rgb[c] * (1 - d[..., 0]) + bot_rgb[c] * d[..., 0]
    arr[..., 3] = 255
    bg = Image.fromarray(arr.astype(np.uint8), "RGBA")
    # subtle sparkles
    from PIL import ImageDraw
    dr = ImageDraw.Draw(bg)
    for x, y in ((18, 22), (116, 30), (24, 104), (118, 108), (104, 72)):
        dr.ellipse((x - 2, y - 2, x + 2, y + 2), fill=(255, 246, 200, 90))
    # scale character to fit portrait
    ch = 124
    cw = round(crop.width * ch / crop.height)
    char = crop.resize((cw, ch), Image.Resampling.LANCZOS)
    px = (size - cw) // 2
    py = size - ch + 2
    bg.alpha_composite(char, (px, py))
    bg.save(GEM / "portraits" / f"portrait_{name}.png")


if __name__ == "__main__":
    for n, (rel, top, bot) in SPECS.items():
        make(n, rel, top, bot)
    # preview
    p = Image.new("RGBA", (3 * 146, 146), (24, 32, 56, 255))
    for i, n in enumerate(SPECS):
        p.alpha_composite(Image.open(GEM / "portraits" / f"portrait_{n}.png"), (i * 146 + 5, 5))
    p.save(ROOT / "docs" / "coderia" / "npc-portraits-preview.png")
    print("npc portraits done")
