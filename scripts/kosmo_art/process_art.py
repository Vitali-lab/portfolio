#!/usr/bin/env python3
"""Turn raw Gemini sprites (white background) into game-ready transparent PNGs/webp."""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "assets" / "kosmo" / "source"
OUT_SPRITES = ROOT / "viewer" / "kosmo" / "assets" / "sprites"
OUT_SPRITES_PACK = ROOT / "assets" / "kosmo" / "sprites"
OUT_BG = ROOT / "viewer" / "kosmo" / "assets" / "bg"
OUT_BG_PACK = ROOT / "assets" / "kosmo" / "backgrounds"
for d in (OUT_SPRITES, OUT_SPRITES_PACK, OUT_BG, OUT_BG_PACK):
    d.mkdir(parents=True, exist_ok=True)


def remove_white_bg(img: Image.Image, thresh: int = 232, neutral: int = 24) -> Image.Image:
    img = img.convert("RGBA")
    arr = np.array(img)
    rgb = arr[:, :, :3].astype(np.int16)
    mn = rgb.min(axis=2)
    mx = rgb.max(axis=2)
    near_white = (mn >= thresh) & ((mx - mn) <= neutral)
    mask = Image.fromarray(np.where(near_white, 255, 0).astype(np.uint8), "L")
    # Pad by 1px white border so border flood fill always starts outside the sprite.
    padded = Image.new("L", (mask.width + 2, mask.height + 2), 255)
    padded.paste(mask, (1, 1))
    ImageDraw.floodfill(padded, (0, 0), 128, thresh=0)
    bg = np.array(padded)[1:-1, 1:-1] == 128
    out = arr.copy()
    out[bg, 3] = 0
    # Soften 1px edge halo: light neutral pixels adjacent to bg get partial alpha.
    alpha = out[:, :, 3].astype(np.float32)
    bg_mask = bg.copy()
    # dilate bg by 1 pixel
    dil = bg_mask.copy()
    dil[1:, :] |= bg_mask[:-1, :]
    dil[:-1, :] |= bg_mask[1:, :]
    dil[:, 1:] |= bg_mask[:, :-1]
    dil[:, :-1] |= bg_mask[:, 1:]
    edge = dil & ~bg_mask
    light_edge = edge & (mn > 200)
    # soften light fringe pixels that touch background
    out[light_edge, 3] = 140
    out[bg_mask, 3] = 0
    return Image.fromarray(out, "RGBA")


def keep_center_component(img: Image.Image, alpha_thresh: int = 20) -> Image.Image:
    """Keep only the connected alpha component containing the image center (drops Qwen watermark etc.)."""
    arr = np.array(img.convert("RGBA"))
    mask = (arr[:, :, 3] > alpha_thresh).astype(np.uint8) * 255
    # find a seed inside the main object near the center
    h, w = mask.shape
    cy, cx = h // 2, w // 2
    if mask[cy, cx] == 0:
        found = None
        for rad in range(0, max(h, w), 8):
            ys = slice(max(0, cy - rad), min(h, cy + rad + 1))
            xs = slice(max(0, cx - rad), min(w, cx + rad + 1))
            sub = mask[ys, xs]
            yy, xx = np.where(sub > 0)
            if len(xx):
                found = (ys.start + yy[len(yy) // 2], xs.start + xx[len(xx) // 2])
                break
        if not found:
            return img
        cy, cx = found
    m = Image.fromarray(mask, "L").copy()
    ImageDraw.floodfill(m, (int(cx), int(cy)), 128, thresh=0)
    keep = np.array(m) == 128
    out = arr.copy()
    out[~keep, 3] = 0
    return Image.fromarray(out, "RGBA")


def trim(img: Image.Image, pad: int = 6, alpha_thresh: int = 12) -> Image.Image:
    arr = np.array(img)
    ys, xs = np.where(arr[:, :, 3] > alpha_thresh)
    if len(xs) == 0:
        return img
    x0, x1 = max(0, xs.min() - pad), min(img.width, xs.max() + 1 + pad)
    y0, y1 = max(0, ys.min() - pad), min(img.height, ys.max() + 1 + pad)
    return img.crop((x0, y0, x1, y1))


def fit(img: Image.Image, max_dim: int) -> Image.Image:
    scale = min(1.0, max_dim / max(img.size))
    if scale >= 1.0:
        return img
    return img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS)


def save_sprite(img: Image.Image, name: str, max_dim: int, single: bool = True):
    if single:
        img = keep_center_component(img)
    clean = fit(trim(img), max_dim)
    for out in (OUT_SPRITES, OUT_SPRITES_PACK):
        clean.save(out / f"{name}.png", optimize=True)
    print(f"sprite {name}: {clean.size}")


def split_enemies():
    raw = Image.open(SRC / "enemies-raw.png")
    clean = remove_white_bg(raw)
    arr = np.array(clean)
    ink = (arr[:, :, 3] > 20).sum(axis=0)
    # find contiguous spans where ink exists; merge tiny gaps < 6px
    spans = []
    in_span = False
    start = 0
    for x, v in enumerate(ink):
        if v > 0 and not in_span:
            start = x
            in_span = True
        elif v == 0 and in_span:
            spans.append([start, x])
            in_span = False
    if in_span:
        spans.append([start, len(ink)])
    merged = []
    for s in spans:
        if merged and s[0] - merged[-1][1] < 8:
            merged[-1][1] = s[1]
        else:
            merged.append(s)
    merged = [s for s in merged if s[1] - s[0] > 24]
    print("enemy spans:", merged, len(merged))
    names = ["bug", "glitch404", "merge", "leak", "null", "overflow"]
    assert len(merged) == len(names), f"expected {len(names)} enemy spans, got {len(merged)}"
    for (x0, x1), name in zip(merged, names):
        col = clean.crop((max(0, x0 - 4), 0, min(clean.width, x1 + 4), clean.height))
        save_sprite(col, name, 128, single=False)


def patch_watermark(im: Image.Image) -> Image.Image:
    """Cover the Qwen watermark in the bottom-right corner with a feathered clone patch."""
    arr = np.array(im.convert("RGB"))
    h, w = arr.shape[:2]
    x0 = int(w * 0.865)
    y0 = int(h * 0.895)
    rw = w - x0
    dx = int(w * 0.17)
    if x0 - dx < 0 or rw <= 0:
        return im
    src = arr[y0:h, x0 - dx:x0 - dx + rw].astype(np.float32).copy()
    dst = arr[y0:h, x0:w].astype(np.float32)
    bh, bw = src.shape[:2]
    feather = np.ones((bh, bw), dtype=np.float32)
    f = 18
    for i in range(min(f, bh)):
        feather[i, :] *= i / f
    for j in range(min(f, bw)):
        feather[:, j] *= j / f
    feather3 = feather[:, :, None]
    blended = dst * (1 - feather3) + src * feather3
    out = arr.copy()
    out[y0:h, x0:w] = np.clip(blended, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGB")


def process_bgs():
    # raw bg files saved as <scene>-raw.png in source
    for scene in ("volcano", "megalith", "ocean", "core"):
        candidates = list(SRC.glob(f"bg-{scene}*"))
        candidates = [c for c in candidates if c.suffix.lower() in (".png", ".jpg", ".jpeg")]
        if not candidates:
            continue
        im = Image.open(candidates[0]).convert("RGB")
        im = patch_watermark(im)
        # resize to 1600x900 (crop to 16:9 first)
        target = 16 / 9
        w, h = im.size
        if w / h > target:
            nw = int(h * target)
            im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
        else:
            nh = int(w / target)
            im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
        im = im.resize((1600, 900), Image.LANCZOS)
        for out in (OUT_BG, OUT_BG_PACK):
            im.save(out / f"{scene}.webp", "WEBP", quality=88, method=6)
            im.save(out / f"{scene}.jpg", "JPEG", quality=88, optimize=True, progressive=True)
        print(f"bg {scene}: {im.size}")


def main():
    args = sys.argv[1:]
    which = set(args) if args else {"all"}
    def want(k):
        return "all" in which or k in which
    if want("ship") and (SRC / "ship-raw.png").exists():
        save_sprite(remove_white_bg(Image.open(SRC / "ship-raw.png")), "ship", 300)
    if want("vito") and (SRC / "vito-raw.png").exists():
        vito = remove_white_bg(Image.open(SRC / "vito-raw.png"))
        save_sprite(vito, "vito", 460)
        # head crop for buttons/options maybe
        v = trim(vito)
        head = v.crop((0, 0, v.width, int(v.height * 0.46)))
        save_sprite(head, "vito-head", 160)
    if want("enemies") and (SRC / "enemies-raw.png").exists():
        split_enemies()
    for boss in ("core", "hydra", "nullbrain"):
        if want(boss) and (SRC / f"boss-{boss}-raw.png").exists():
            save_sprite(remove_white_bg(Image.open(SRC / f"boss-{boss}-raw.png")), f"boss-{boss}", 460)
    if "bg" in which or "all" in which:
        process_bgs()


if __name__ == "__main__":
    main()
