"""Segment the reference figure into material layers and trace each one to a clean path.

Why: a plain colour trace gives one flat mosaic that cannot be rigged. Splitting by
colour gives separate skin / hair / shirt / pants / shoe / eye shapes - the parts a
Rive puppet needs.

Run:  .venv/bin/python scripts/05_segment.py
Out:  rive-mascot/art/mascot.svg   (one <path> per material, back to front)
"""
import io
import re
from pathlib import Path

import numpy as np
import vtracer
from PIL import ImageChops
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "reference" / "sheet.png"
OUT_SVG = ROOT / "rive-mascot" / "art" / "mascot.svg"
UPSCALE = 3
COLORS = 11
MAGENTA = (255, 0, 255)


def cutout(path):
    """Front figure, upscaled, backdrop removed by fitting a smooth surface to it."""
    from PIL import ImageFilter, ImageOps

    sheet = Image.open(path).convert("RGB")
    figure = sheet.crop((14, 6, 286, 584))                 # top-left front view
    figure = figure.resize((figure.width * UPSCALE, figure.height * UPSCALE), Image.LANCZOS)

    arr = np.asarray(figure).astype(np.float32)
    height, width, _ = arr.shape
    ys, xs = np.mgrid[0:height, 0:width].astype(np.float32)
    nx, ny = xs / width, ys / height

    border = 26
    ring = np.zeros((height, width), dtype=bool)
    ring[:border, :] = True
    ring[-border:, :] = True
    ring[:, :border] = True
    ring[:, -border:] = True

    # fit a quadratic surface to the backdrop: a studio gradient is close to one
    design = np.stack([
        np.ones_like(nx), nx, ny, nx * nx, ny * ny, nx * ny
    ], axis=-1)[ring]
    basis = np.stack([np.ones_like(nx), nx, ny, nx * nx, ny * ny, nx * ny], axis=-1)
    selected = ring
    predicted = np.zeros_like(arr)
    for _ in range(3):                       # trimmed fit: drop anything figure-coloured
        for channel in range(3):
            coeffs, *_ = np.linalg.lstsq(basis[selected], arr[selected][:, channel], rcond=None)
            predicted[..., channel] = basis @ coeffs
        residual = np.linalg.norm(arr - predicted, axis=2)
        selected = ring | (residual < 10)    # only near-backdrop pixels refine the model

    residual = np.linalg.norm(arr - predicted, axis=2)

    # A pixel that merely looks like the backdrop is not background: the eye
    # highlights and the white print look the same. Only what is connected to
    # the frame edge is backdrop, so flood it from the corners.
    bg_like = Image.fromarray(((residual < 30) * 255).astype(np.uint8), mode="L")
    for seed in ((0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1)):
        ImageDraw.floodfill(bg_like, seed, 0, thresh=6)
    background = np.array(bg_like) > 128

    mask = Image.fromarray(((~background) * 255).astype(np.uint8), mode="L")
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(5))

    # a coarse lasso around the figure; anything outside it is backdrop, whatever
    # its colour, which kills the leftover band from the neighbouring view
    lasso = Image.new("L", (width, height), 0)
    outline = [
        (0.09, 0.010), (0.45, 0.004), (0.75, 0.010), (0.90, 0.070),
        (0.975, 0.190), (0.985, 0.330), (0.945, 0.430), (0.880, 0.500),
        (0.855, 0.600), (0.875, 0.720), (0.895, 0.840), (0.900, 0.950),
        (0.850, 0.998), (0.560, 1.0), (0.260, 0.995), (0.190, 0.950),
        (0.180, 0.840), (0.190, 0.720), (0.210, 0.600), (0.180, 0.500),
        (0.110, 0.430), (0.070, 0.330), (0.075, 0.190), (0.150, 0.070),
    ]
    ImageDraw.Draw(lasso).polygon(
        [(int(x * width), int(y * height)) for x, y in outline], fill=255
    )
    lasso = lasso.filter(ImageFilter.MaxFilter(25))
    mask = ImageChops.multiply(mask, lasso)

    # close pinholes (eye highlights, seams) so no backdrop shows through the figure
    holes = ImageOps.invert(mask)
    ImageDraw.floodfill(holes, (0, 0), 0, thresh=6)
    mask = ImageChops.lighter(mask, holes)

    keep = np.array(mask) > 128
    out = arr.copy()
    out[~keep] = MAGENTA
    return Image.fromarray(out.astype(np.uint8))


def quantize(image, colors):
    quant = image.quantize(colors=colors, method=Image.MEDIANCUT, dither=Image.NONE)
    palette = quant.getpalette()[: colors * 3]
    rgb = np.array(quant, dtype=np.uint8)
    out = {}
    for index in range(colors):
        mask = (rgb == index)
        area = int(mask.sum())
        if area < 400:
            continue
        pixels = np.asarray(image)[mask]
        color = tuple(int(v) for v in pixels.mean(axis=0))
        out[index] = (mask, area, color)
    return out


def solid(mask):
    """Fill enclosed holes, then grow by a pixel so layers butt up against each other."""
    from PIL import ImageFilter, ImageOps

    layer = Image.fromarray((mask * 255).astype(np.uint8), mode="L")
    holes = ImageOps.invert(layer)
    ImageDraw.floodfill(holes, (0, 0), 0, thresh=8)
    layer = ImageChops.lighter(layer, holes) if False else layer
    layer = layer.filter(ImageFilter.MaxFilter(5))
    layer = layer.filter(ImageFilter.MinFilter(3))
    return np.array(layer) > 128


def trace_mask(mask, width, height):
    """Binary-trace one colour mask; returns SVG path data."""
    # vtracer's pixel entry point wants RGBA bytes
    rgba = np.zeros((height, width, 4), dtype=np.uint8)
    # vtracer's binary mode reads dark as the shape, so invert the mask
    value = ((~mask) * 255).astype(np.uint8)
    rgba[..., 0] = value
    rgba[..., 1] = value
    rgba[..., 2] = value
    rgba[..., 3] = 255
    cfg = vtracer.Config(
        clustering="binary", hierarchical="stacked", mode="spline",
        filter_speckle=max(12, int(width * height / 90000)),
        corner_threshold=75, length_threshold=4.0, splice_threshold=50,
        path_precision=2,
    )
    svg = vtracer.convert_pixels(rgba.tobytes(), width, height, cfg)
    if isinstance(svg, bytes):
        svg = svg.decode()
    return re.findall(r'<path[^>]*\sd="([^"]+)"', svg)


def main():
    canvas = cutout(SRC)
    width, height = canvas.size
    layers = quantize(canvas, COLORS)

    # background is whatever touches the border most: skip the magenta cluster
    kept = []
    for index, (mask, area, color) in layers.items():
        r, g, b = color
        if r > 150 and g < 120 and b > 120:      # leftover magenta
            continue
        kept.append((area, color, mask))

    def hugs_right_edge(mask, margin=30):
        strip = mask[:, -margin:]
        return strip.sum() > 0.55 * mask.sum()

    kept = [item for item in kept if not hugs_right_edge(item[2])]
    kept.sort(key=lambda item: -item[0])            # biggest area first = furthest back
    parts = []
    for area, color, mask in kept:
        mask = solid(mask)
        paths = trace_mask(mask, width, height)
        fill = "#%02X%02X%02X" % color
        for path in paths:
            parts.append(f'  <path fill="{fill}" d="{path}"/>')
        print(f"{fill}  area={area:7d}  paths={len(paths)}")

    # the reference kit carries Emirates / club branding: cover the chest print
    # and drop in our own badge instead
    shirt_pixels = np.asarray(canvas)[
        int(height * 0.50):int(height * 0.56), int(width * 0.50):int(width * 0.80)
    ].reshape(-1, 3)
    shirt_pixels = shirt_pixels[(shirt_pixels.sum(axis=1) < 260)]     # dark cloth only
    shirt = "#%02X%02X%02X" % tuple(int(v) for v in shirt_pixels.mean(axis=0))
    shirt_light = "#%02X%02X%02X" % tuple(int(min(255, v * 1.55)) for v in shirt_pixels.mean(axis=0))
    cx, cy = width * 0.645, height * 0.578
    pw, ph = width * 0.315, height * 0.082
    parts.append(
        f'  <rect x="{cx - pw / 2:.0f}" y="{cy - ph / 2:.0f}" width="{pw:.0f}" '
        f'height="{ph:.0f}" rx="{ph * 0.22:.0f}" fill="{shirt}" '
        f'stroke="{shirt_light}" stroke-width="{max(1, width * 0.0018):.0f}"/>'
    )
    badge_r = height * 0.016
    parts.append(
        f'  <circle cx="{cx:.0f}" cy="{cy:.0f}" r="{badge_r:.0f}" fill="#F2F2F2"/>'
    )
    parts.append(
        f'  <circle cx="{cx:.0f}" cy="{cy:.0f}" r="{badge_r * 0.72:.0f}" fill="#1E3A2B"/>'
    )
    star = []
    for i in range(10):
        angle = -1.5708 + i * 0.6283
        radius = badge_r * (0.5 if i % 2 else 0.26)
        star.append(f"{cx + radius * np.cos(angle):.1f},{cy + radius * np.sin(angle):.1f}")
    parts.append(f'  <polygon points="{" ".join(star)}" fill="#F2F2F2"/>')

    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" '
        f'width="{width}" height="{height}">\n' + "\n".join(parts) + "\n</svg>\n"
    )
    OUT_SVG.parent.mkdir(parents=True, exist_ok=True)
    OUT_SVG.write_text(svg)
    print("wrote", OUT_SVG, len(parts), "paths", OUT_SVG.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
