"""Cut the reference figure into riggable raster parts: head and body, with alpha.

The traced-vector route kept smearing edges, so the mascot is built the way 2D
puppet rigs usually are: crisp raster parts that Rive transforms independently.

Run:  .venv/bin/python scripts/06_split_parts.py
Out:  rive-mascot/art/head.png, rive-mascot/art/body.png
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "reference" / "sheet.png"
ART = ROOT / "rive-mascot" / "art"
UPSCALE = 4


def figure_alpha(image):
    """Alpha from a corner flood fill plus two manual trims for the neighbouring view."""
    rgb = np.asarray(image.convert("RGB")).astype(np.int16)
    height, width, _ = rgb.shape
    canvas = image.convert("RGB").copy()
    seeds = [(0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1),
             (width // 2, 0), (0, height // 2), (width - 1, height // 2),
             (width // 4, 0), (3 * width // 4, 0)]
    for seed in seeds:
        ImageDraw.floodfill(canvas, seed, (255, 0, 255), thresh=55)

    filled = np.asarray(canvas).astype(np.int16)
    magenta = (np.abs(filled - np.array([255, 0, 255])).sum(axis=2) < 40)

    # the studio backdrop is neutral mid-grey; nothing on the character is, so
    # any such pixel left over is a flood-fill miss
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    neutral = (np.abs(r - g) < 18) & (np.abs(g - b) < 18)
    lum = (r + g + b) / 3.0
    backdrop = neutral & (lum > 70) & (lum < 205)
    alpha = Image.fromarray((((~magenta) & (~backdrop)) * 255).astype(np.uint8), mode="L")

    # trim the slivers of the neighbouring figure that sit at the outer edges
    trim = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(trim)
    draw.polygon([(0, 0), (int(width * 0.055), 0), (int(width * 0.055), height), (0, height)], fill=255)
    draw.polygon([(int(width * 0.945), 0), (width, 0), (width, height), (int(width * 0.945), height)], fill=255)
    draw.polygon([(int(width * 0.86), int(height * 0.42)), (width, int(height * 0.42)),
                  (width, height), (int(width * 0.86), height)], fill=255)
    alpha = ImageChops.subtract(alpha, trim)

    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    alpha = alpha.filter(ImageFilter.GaussianBlur(1.2))
    return alpha


def main():
    sheet = Image.open(SRC).convert("RGB")
    cell = sheet.crop((14, 6, 286, 584))
    cell = cell.resize((cell.width * UPSCALE, cell.height * UPSCALE), Image.LANCZOS)

    alpha = figure_alpha(cell)
    figure = cell.convert("RGBA")
    figure.putalpha(alpha)

    width, height = figure.size
    ART.mkdir(parents=True, exist_ok=True)

    # Each part gets its own mask: the head is an ellipse plus a neck stub, the body
    # starts at the shoulder line. Straight cuts would drag backdrop along.
    head_mask = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(head_mask)
    draw.ellipse([
        int(width * 0.02), int(height * 0.005),
        int(width * 0.98), int(height * 0.475),
    ], fill=255)
    draw.rectangle([int(width * 0.34), int(height * 0.36),
                    int(width * 0.66), int(height * 0.50)], fill=255)
    head_mask = head_mask.filter(ImageFilter.GaussianBlur(6))

    body_mask = Image.new("L", (width, height), 0)
    ImageDraw.Draw(body_mask).rectangle(
        [int(width * 0.03), int(height * 0.385), int(width * 0.97), height], fill=255
    )
    body_mask = body_mask.filter(ImageFilter.GaussianBlur(6))

    def keep_main_blob(mask, seed):
        """Drop islands that do not belong to the character (stray backdrop, neighbour)."""
        probe = mask.point(lambda v: 255 if v > 128 else 0)
        ImageDraw.floodfill(probe, seed, 128, thresh=0)
        main = np.array(probe) == 128
        return Image.fromarray((main * 255).astype(np.uint8), mode="L")

    head_mask = ImageChops.multiply(head_mask, keep_main_blob(alpha, (width // 2, int(height * 0.30))))
    body_mask = ImageChops.multiply(body_mask, keep_main_blob(alpha, (width // 2, int(height * 0.70))))

    neck = int(height * 0.47)
    head_alpha = ImageChops.multiply(alpha, head_mask).crop((0, 0, width, neck))
    body_alpha = ImageChops.multiply(alpha, body_mask).crop((0, int(height * 0.385), width, height))

    head = figure.crop((0, 0, width, neck))
    head.putalpha(head_alpha)
    body = figure.crop((0, int(height * 0.385), width, height))
    body.putalpha(body_alpha)

    head.save(ART / "head.png")
    body.save(ART / "body.png")
    figure.save(ART / "full.png")
    print("head", head.size, "body", body.size)
    print("neck split at", neck, "of", height)


if __name__ == "__main__":
    main()
