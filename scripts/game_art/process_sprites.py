#!/usr/bin/env python3
"""Cut the generated art sheets into transparent 512px game sprites.

Sources live in assets/game/source, results in assets/game/{vitaly,enemies}.
The raw sheets are drawn on pure white, so the background is flood-filled
and the anti-aliased rim is unmixed from white instead of being hard-cut.
"""

from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "assets" / "game" / "source"
OUT = ROOT / "assets" / "game"

CANVAS = 512
WHITE_MIN = 228
WHITE_SPREAD = 30
HOLE_MIN_AREA = 1500
HOLE_ASPECT = (0.8, 1.25)

VITALY_SCALE = 1.24
VITALY_LEFT = 50
VITALY_BASELINE = 480
VITALY_FRAMES = [
    ("vitaly-1-closed.png", 0),
    ("vitaly-2-half.png", 1),
    ("vitaly-3-open.png", 2),
]

ENEMY_SCALE = 1.2
ENEMY_BASELINE_Y = 468
ENEMY_SOURCE_BASELINE = 560
ENEMY_NAMES = ["bug.png", "merge-conflict.png", "memory-leak.png", "null.png"]


def shift(mask: np.ndarray, dy: int, dx: int, fill=False) -> np.ndarray:
    h, w = mask.shape
    out = np.full_like(mask, fill)
    ys = slice(max(dy, 0), min(h + dy, h))
    xs = slice(max(dx, 0), min(w + dx, w))
    ysrc = slice(max(-dy, 0), min(h - dy, h))
    xsrc = slice(max(-dx, 0), min(w - dx, w))
    out[ys, xs] = mask[ysrc, xsrc]
    return out


def border_flood(candidate: np.ndarray) -> np.ndarray:
    """Return pixels of `candidate` that are 4-connected to the image border."""
    h, w = candidate.shape
    bg = np.zeros((h, w), dtype=bool)
    queue: deque[tuple[int, int]] = deque()

    def push(y: int, x: int) -> None:
        if candidate[y, x] and not bg[y, x]:
            bg[y, x] = True
            queue.append((y, x))

    for x in range(w):
        push(0, x)
        push(h - 1, x)
    for y in range(1, h - 1):
        push(y, 0)
        push(y, w - 1)

    while queue:
        y, x = queue.popleft()
        if y > 0:
            push(y - 1, x)
        if y + 1 < h:
            push(y + 1, x)
        if x > 0:
            push(y, x - 1)
        if x + 1 < w:
            push(y, x + 1)
    return bg


def near_white_mask(rgb: np.ndarray, lo_min: float, spread_max: float) -> np.ndarray:
    lo = rgb.min(axis=-1)
    return (lo >= lo_min) & (rgb.max(axis=-1) - lo <= spread_max)


def enclosed_round_white(rgb: np.ndarray, fg: np.ndarray) -> np.ndarray:
    """Find large round pure-white holes cut into the character (Null's void)."""
    pure = near_white_mask(rgb, 244.0, 14.0) & fg
    h, w = pure.shape
    seen = np.zeros((h, w), dtype=bool)
    holes = np.zeros((h, w), dtype=bool)
    ys, xs = np.where(pure)
    for y, x in zip(ys, xs):
        if seen[y, x]:
            continue
        queue: deque[tuple[int, int]] = deque([(int(y), int(x))])
        seen[y, x] = True
        points: list[tuple[int, int]] = []
        while queue:
            cy, cx = queue.popleft()
            points.append((cy, cx))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < h and 0 <= nx < w and pure[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    queue.append((ny, nx))
        if len(points) < HOLE_MIN_AREA:
            continue
        pys = [p[0] for p in points]
        pxs = [p[1] for p in points]
        bw = max(pxs) - min(pxs) + 1
        bh = max(pys) - min(pys) + 1
        aspect = bw / bh
        if HOLE_ASPECT[0] <= aspect <= HOLE_ASPECT[1]:
            holes[pys, pxs] = True
    return holes


def matte_white(rgb: np.ndarray, cutout_round_holes: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """Convert a white-background RGB image to straight-alpha RGBA."""
    h, w, _ = rgb.shape
    near_white = near_white_mask(rgb, WHITE_MIN, WHITE_SPREAD)
    bg = border_flood(near_white)
    if cutout_round_holes:
        bg |= enclosed_round_white(rgb, ~bg)
    fg = ~bg

    core = fg.copy()
    for _ in range(2):
        eroded = core.copy()
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy or dx:
                    eroded &= shift(core, dy, dx, fill=False)
        core = eroded

    edge = fg & ~core
    nearest = np.zeros((h, w, 3), dtype=np.float32)
    assigned = core.copy()

    offsets = sorted(
        ((dy, dx) for dy in range(-5, 6) for dx in range(-5, 6) if dy or dx),
        key=lambda d: d[0] * d[0] + d[1] * d[1],
    )
    for dy, dx in offsets:
        if not edge.any():
            break
        src_core = shift(core, dy, dx, fill=False)
        take = edge & ~assigned & src_core
        if not take.any():
            continue
        shifted_rgb = np.zeros_like(rgb)
        shifted_rgb[:] = np.stack(
            [shift(rgb[..., c], dy, dx, fill=255.0) for c in range(3)], axis=-1
        )
        nearest[take] = shifted_rgb[take]
        assigned |= take

    rgba = np.zeros((h, w, 4), dtype=np.float32)
    rgba[..., :3] = rgb
    rgba[..., 3] = np.where(fg, 255.0, 0.0)

    take = edge & assigned
    if take.any():
        c = rgb[take]
        f = nearest[take]
        fw = 255.0 - f
        cw = 255.0 - c
        alpha = np.sum(cw * fw, axis=-1) / np.maximum(np.sum(fw * fw, axis=-1), 1.0)
        alpha = np.clip(alpha, 0.0, 1.0) * 255.0
        rgba[take, :3] = f
        rgba[take, 3] = np.where(alpha < 8.0, 0.0, alpha)

    leftover = edge & ~assigned
    if leftover.any():
        c = rgb[leftover]
        alpha = np.clip((255.0 - c.min(axis=-1)) / 200.0, 0.0, 1.0) * 255.0
        rgba[leftover, :3] = c
        rgba[leftover, 3] = np.where(alpha < 8.0, 0.0, alpha)

    return rgba, fg


def split_segments(fg: np.ndarray, min_gap: int = 10, min_width: int = 40) -> list[tuple[int, int, int, int]]:
    cols = np.flatnonzero(fg.any(axis=0))
    runs: list[list[int]] = []
    for x in cols:
        if runs and x - runs[-1][1] <= min_gap:
            runs[-1][1] = int(x)
        else:
            runs.append([int(x), int(x)])
    boxes = []
    for x0, x1 in runs:
        if x1 - x0 + 1 < min_width:
            continue
        rows = np.flatnonzero(fg[:, x0 : x1 + 1].any(axis=1))
        boxes.append((x0, int(rows[0]), x1, int(rows[-1])))
    return boxes


def resize_rgba(rgba: np.ndarray, scale: float) -> np.ndarray:
    h, w = rgba.shape[:2]
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    arr = rgba.astype(np.float32) / 255.0
    alpha = arr[..., 3]
    premult = arr[..., :3] * alpha[..., None]

    def channel(data: np.ndarray) -> np.ndarray:
        im = Image.fromarray(np.ascontiguousarray(data, dtype=np.float32), mode="F")
        return np.asarray(im.resize((nw, nh), Image.LANCZOS), dtype=np.float32)

    a = np.clip(channel(alpha), 0.0, 1.0)
    pm = np.stack([np.clip(channel(premult[..., c]), 0.0, 1.0) for c in range(3)], axis=-1)
    rgb = np.where(a[..., None] > 1e-4, pm / np.maximum(a[..., None], 1e-4), 0.0)
    out = np.concatenate([np.clip(rgb, 0.0, 1.0), a[..., None]], axis=-1)
    return np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8)


def bleed_transparent(rgb_out: np.ndarray, alpha: np.ndarray, passes: int = 8) -> np.ndarray:
    """Fill RGB under fully transparent pixels with nearby sprite color.

    Keeps bilinear sampling in canvas/WebGL from pulling a white or black rim
    into the sprite edge when the texture uses straight alpha.
    """
    color = rgb_out.astype(np.float32).copy()
    known = alpha > 0
    for _ in range(passes):
        acc = np.zeros_like(color)
        count = np.zeros_like(alpha, dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if not (dy or dx):
                    continue
                k = shift(known, dy, dx, fill=False)
                if not k.any():
                    continue
                acc += np.stack([shift(color[..., c], dy, dx, fill=0.0) * k for c in range(3)], axis=-1)
                count += k
        grow = ~known & (count > 0)
        if not grow.any():
            break
        color[grow] = acc[grow] / count[grow][:, None]
        known |= grow
    return np.clip(color + 0.5, 0, 255).astype(np.uint8)


def to_canvas(rgba: np.ndarray, x: int, y: int) -> np.ndarray:
    canvas = np.zeros((CANVAS, CANVAS, 4), dtype=np.float32)
    h, w = rgba.shape[:2]
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(CANVAS, x + w), min(CANVAS, y + h)
    if x1 <= x0 or y1 <= y0:
        raise ValueError(f"sprite at ({x}, {y}) falls outside the {CANVAS}px canvas")
    canvas[y0:y1, x0:x1] = rgba[y0 - y : y1 - y, x0 - x : x1 - x]
    out = np.clip(canvas + 0.5, 0, 255).astype(np.uint8)
    rgb = bleed_transparent(out[..., :3], out[..., 3])
    return np.dstack([rgb, out[..., 3]])


def save_sheet(frames: list[np.ndarray], path: Path) -> None:
    sheet = np.zeros((CANVAS, CANVAS * len(frames), 4), dtype=np.uint8)
    for i, frame in enumerate(frames):
        sheet[:, i * CANVAS : (i + 1) * CANVAS] = frame
    Image.fromarray(sheet, mode="RGBA").save(path, optimize=True)


def process_vitaly() -> None:
    raw = Image.open(SRC / "vitaly-frames-raw.png").convert("RGB")
    rgb = np.asarray(raw, dtype=np.float32)
    rgba, fg = matte_white(rgb)
    boxes = split_segments(fg)
    if len(boxes) != 3:
        raise RuntimeError(f"expected 3 Vitaly frames, found {len(boxes)}: {boxes}")

    frames: dict[int, np.ndarray] = {}
    for index, (x0, y0, x1, y1) in enumerate(boxes):
        crop_rgba = rgba[y0 : y1 + 1, x0 : x1 + 1]
        scaled = resize_rgba(crop_rgba, VITALY_SCALE)
        paste_y = round(VITALY_BASELINE - (y1 - y0 + 1) * VITALY_SCALE)
        frames[index] = to_canvas(scaled, VITALY_LEFT, paste_y)

    vitaly_dir = OUT / "vitaly"
    vitaly_dir.mkdir(parents=True, exist_ok=True)
    saved: dict[int, np.ndarray] = {}
    for filename, frame_index in VITALY_FRAMES:
        img = frames[frame_index]
        saved[frame_index] = img
        Image.fromarray(img, mode="RGBA").save(vitaly_dir / filename, optimize=True)

    closed, half, open_ = saved[0], saved[1], saved[2]
    chomp = [closed, half, open_, half]
    save_sheet(chomp, vitaly_dir / "vitaly-chomp-sheet.png")
    chomp_frames = [Image.fromarray(frame, mode="RGBA") for frame in chomp]
    chomp_frames[0].save(
        vitaly_dir / "vitaly-chomp.webp",
        save_all=True,
        append_images=chomp_frames[1:],
        duration=110,
        loop=0,
        quality=92,
        method=6,
    )
    print(f"Vitaly: {len(saved)} unique frames + 4-frame chomp sheet + animated WebP")


def process_enemies() -> None:
    raw = Image.open(SRC / "enemies-lineup-raw.png").convert("RGB")
    rgb = np.asarray(raw, dtype=np.float32)
    rgba, fg = matte_white(rgb, cutout_round_holes=True)
    boxes = split_segments(fg)
    if len(boxes) != 4:
        raise RuntimeError(f"expected 4 enemies, found {len(boxes)}: {boxes}")

    enemies_dir = OUT / "enemies"
    enemies_dir.mkdir(parents=True, exist_ok=True)
    frames: list[np.ndarray] = []
    for filename, (x0, y0, x1, y1) in zip(ENEMY_NAMES, boxes):
        band = fg[470:546, x0 : x1 + 1]
        xs = np.flatnonzero(band.any(axis=0))
        center = x0 + (xs[0] + xs[-1]) / 2.0
        crop_rgba = rgba[y0 : y1 + 1, x0 : x1 + 1]
        scaled = resize_rgba(crop_rgba, ENEMY_SCALE)
        paste_x = round(CANVAS / 2 - (center - x0) * ENEMY_SCALE)
        paste_y = round(ENEMY_BASELINE_Y - (ENEMY_SOURCE_BASELINE - y0) * ENEMY_SCALE)
        frame = to_canvas(scaled, paste_x, paste_y)
        frames.append(frame)
        Image.fromarray(frame, mode="RGBA").save(enemies_dir / filename, optimize=True)

    save_sheet(frames, enemies_dir / "enemies-sheet.png")
    print(f"Enemies: {len(frames)} sprites + sheet")


def main() -> None:
    process_vitaly()
    process_enemies()


if __name__ == "__main__":
    main()
