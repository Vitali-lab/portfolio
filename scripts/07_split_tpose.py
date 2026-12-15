"""Split the T-pose render into puppet parts for a web rig.

Parts: head, upper arm L/R, forearm+hand L/R, body (torso + legs + shoes).
Every part keeps the reference pixels, so the mascot stays identical to the art.

Run:  .venv/bin/python scripts/07_split_tpose.py
Out:  web-mascot/public/parts/*.png
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "reference" / "tpose.png"
OUT = ROOT / "web-mascot" / "public" / "parts"


def cut_out(image):
    """Alpha for a figure on a smooth studio backdrop."""
    rgb = np.asarray(image.convert("RGB")).astype(np.int16)
    height, width, _ = rgb.shape
    canvas = image.convert("RGB").copy()
    seeds = [(0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1),
             (width // 2, 0), (0, height // 2), (width - 1, height // 2)]
    for seed in seeds:
        ImageDraw.floodfill(canvas, seed, (255, 0, 255), thresh=45)

    filled = np.asarray(canvas).astype(np.int16)
    magenta = np.abs(filled - np.array([255, 0, 255])).sum(axis=2) < 45

    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    neutral = (np.abs(r - g) < 16) & (np.abs(g - b) < 16)
    lum = (r + g + b) / 3.0
    backdrop = neutral & (lum > 90) & (lum < 215)

    alpha = Image.fromarray((((~magenta) & (~backdrop)) * 255).astype(np.uint8), mode="L")

    # thin seams (sleeve edge, sole line) can split the figure; close them first
    alpha = alpha.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7))

    # keep the character blob only
    probe = alpha.point(lambda v: 255 if v > 128 else 0)
    ImageDraw.floodfill(probe, (width // 2, int(height * 0.3)), 128, thresh=0)
    main = np.array(probe) == 128
    alpha = ImageChops.multiply(alpha, Image.fromarray((main * 255).astype(np.uint8), "L"))

    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    alpha = alpha.filter(ImageFilter.GaussianBlur(1.0))
    return alpha


def rect_mask(size, box):
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).rectangle(box, fill=255)
    return mask.filter(ImageFilter.GaussianBlur(2))


def main():
    image = Image.open(SRC).convert("RGB")
    # drop the generator watermark in the bottom-right corner
    w, h = image.size
    image = image.crop((0, 0, int(w * 0.965), int(h * 0.965)))

    alpha = cut_out(image)
    figure = image.convert("RGBA")
    figure.putalpha(alpha)
    width, height = figure.size

    OUT.mkdir(parents=True, exist_ok=True)

    boxes = {
        # name: (left, top, right, bottom) in fractions of the canvas
        "head": (0.0, 0.0, 1.0, 0.50),
        "arm_upper_l": (0.225, 0.495, 0.345, 0.595),
        "arm_fore_l": (0.128, 0.495, 0.238, 0.595),
        "arm_upper_r": (0.655, 0.495, 0.775, 0.595),
        "arm_fore_r": (0.762, 0.495, 0.872, 0.595),
    }

    # the body is a T cut-out: the torso column plus everything below the sleeves,
    # so the T-pose arms do not stay baked in underneath the rigged ones
    body_mask = rect_mask((width, height), (
        int(0.305 * width), int(0.40 * height), int(0.695 * width), int(0.62 * height)
    ))
    body_mask = ImageChops.lighter(body_mask, rect_mask((width, height), (
        int(0.22 * width), int(0.56 * height), int(0.78 * width), height
    )))
    # and the arm band itself belongs to the rigged arm parts, not the body
    arms = ImageChops.lighter(
        rect_mask((width, height), (0, int(0.485 * height), int(0.332 * width), int(0.605 * height))),
        rect_mask((width, height), (int(0.668 * width), int(0.485 * height), width, int(0.605 * height))),
    )
    body_mask = ImageChops.subtract(body_mask, arms)
    body_alpha = ImageChops.multiply(alpha, body_mask)
    body_box = (int(0.20 * width), int(0.40 * height), int(0.80 * width), height)
    body = figure.crop(body_box)
    body.putalpha(body_alpha.crop(body_box))
    body.save(OUT / "body.png")
    print(f"body         {body.size}  x={body_box[0]} y={body_box[1]}")

    for name, (x0, y0, x1, y1) in boxes.items():
        if name == "body":
            continue
        box = (int(x0 * width), int(y0 * height), int(x1 * width), int(y1 * height))
        part_alpha = ImageChops.multiply(alpha, rect_mask((width, height), box))
        part = figure.crop(box)
        part.putalpha(part_alpha.crop(box))
        part.save(OUT / f"{name}.png")
        print(f"{name:12s} {part.size}  x={box[0]} y={box[1]}")

    meta = {"width": width, "height": height}
    (OUT / "meta.txt").write_text(repr(meta))
    print("canvas", width, height)


if __name__ == "__main__":
    main()
