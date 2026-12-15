"""Prepare maps for a reference-driven relief: cutout colour + depth from silhouette.

The depth is a distance transform of the alpha mask: 0 at the edge, rising to the
middle of each limb/head, so the relief has rounded edges and real thickness.

Run:  .venv/bin/python scripts/09_relief_maps.py
Out:  rive-mascot/public/relief/color.png, depth.png, meta.json
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "reference" / "tpose.png"
OUT = ROOT / "web-mascot" / "public" / "relief"
SIZE = 900


def cutout(image):
    rgb = np.asarray(image).astype(np.int16)
    height, width, _ = rgb.shape
    canvas = image.copy()
    for seed in [(0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1), (width // 2, 0)]:
        ImageDraw.floodfill(canvas, seed, (255, 0, 255), thresh=55)
    filled = np.asarray(canvas).astype(np.int16)
    magenta = np.abs(filled - np.array([255, 0, 255])).sum(axis=2) < 45
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    neutral = (np.abs(r - g) < 18) & (np.abs(g - b) < 18)
    lum = (r + g + b) / 3.0
    backdrop = neutral & (lum > 70) & (lum < 205)
    alpha = Image.fromarray((((~magenta) & (~backdrop)) * 255).astype(np.uint8), "L")
    alpha = alpha.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7))
    return alpha


def main():
    image = Image.open(SRC).convert("RGB")
    width, height = image.size
    # the Qwen mark sits in the bottom-right corner: drop it before anything else
    image = image.crop((0, 0, int(width * 0.90), int(height * 0.965)))
    alpha = cutout(image)

    rgba = image.convert("RGBA")
    rgba.putalpha(alpha)
    box = alpha.getbbox()
    pad = 6
    box = (max(0, box[0] - pad), max(0, box[1] - pad),
           min(rgba.width, box[2] + pad), min(rgba.height, box[3] + pad))
    rgba = rgba.crop(box)

    # downsample to a web-friendly size, keep aspect
    scale = SIZE / max(rgba.size)
    size = (round(rgba.width * scale), round(rgba.height * scale))
    rgba = rgba.resize(size, Image.LANCZOS)

    # ---- depth: iterative erosion = distance to the silhouette edge
    mask = np.asarray(rgba)[:, :, 3] > 128
    current = mask.copy()
    dist = np.zeros(mask.shape, dtype=np.float32)
    for _ in range(160):
        eroded = np.array(Image.fromarray((current * 255).astype(np.uint8), "L")
                          .filter(ImageFilter.MinFilter(3))) > 128
        if not eroded.any():
            break
        dist[current] += 1.0
        current = eroded
    dist = dist / max(1.0, dist.max())
    dist = dist ** 0.6
    depth_img = Image.fromarray((dist * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(6))

    OUT.mkdir(parents=True, exist_ok=True)
    rgba.save(OUT / "color.png")
    depth_img.save(OUT / "depth.png")
    (OUT / "meta.json").write_text(json.dumps({"width": size[0], "height": size[1], "aspect": size[0] / size[1]}))
    print("relief maps", size, "aspect", round(size[0] / size[1], 3), "max dist", round(float(dist.max()), 2))


if __name__ == "__main__":
    main()
