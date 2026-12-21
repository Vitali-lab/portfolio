#!/usr/bin/env python3
"""Process Gemini-generated sprite sheets into chroma-keyed game sprites.

Input: docs/coderia/gemini/{heroes_v1,npcs_v1,enemies_v1,boss_v1,portraits_v1,keyart_v1}.png
Output: viewer/coderia/assets/gemini/...
Also writes a preview contact sheet to docs/coderia/gemini/processed-preview.png
"""
from __future__ import annotations

from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "docs" / "coderia" / "gemini"
OUT = ROOT / "viewer" / "coderia" / "assets" / "gemini"


def chroma_key(img: Image.Image) -> Image.Image:
    """Remove outer connected magenta background + despill edge fringe."""
    rgb = np.array(img.convert("RGB"), dtype=np.int16)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    magenta = (r > 175) & (b > 165) & (g < 120) & (np.abs(r - b) < 70) & ((r - g) > 80) & ((b - g) > 70)
    h, w = magenta.shape
    bg = np.zeros((h, w), dtype=bool)
    stack: list[tuple[int, int]] = []
    for x in range(w):
        if magenta[0, x]:
            bg[0, x] = True
            stack.append((0, x))
        if magenta[h - 1, x]:
            bg[h - 1, x] = True
            stack.append((h - 1, x))
    for y in range(h):
        if magenta[y, 0]:
            bg[y, 0] = True
            stack.append((y, 0))
        if magenta[y, w - 1]:
            bg[y, w - 1] = True
            stack.append((y, w - 1))
    while stack:
        y, x = stack.pop()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and not bg[ny, nx] and magenta[ny, nx]:
                bg[ny, nx] = True
                stack.append((ny, nx))

    alpha = np.where(bg, 0, 255).astype(np.uint8)
    rgba = np.dstack([rgb.astype(np.uint8), alpha])
    # Remove faint magenta fringe around edges: pixels adjacent to bg that look pinkish.
    # Only touch pixels close to background.
    near_bg = np.zeros((h, w), dtype=bool)
    near_bg[1:, :] |= bg[:-1, :]
    near_bg[:-1, :] |= bg[1:, :]
    near_bg[:, 1:] |= bg[:, :-1]
    near_bg[:, :-1] |= bg[:, 1:]
    fringe = near_bg & ~bg & (r > 140) & (b > 130) & (g < 150) & (((r + b) / 2 - g) > 45)
    # Make fringe translucent and pull its color away from magenta toward green channel.
    rgba[fringe, 0] = np.minimum(rgba[fringe, 0], (g[fringe] + 40).astype(np.uint8))
    rgba[fringe, 2] = np.minimum(rgba[fringe, 2], (g[fringe] + 40).astype(np.uint8))
    rgba[fringe, 3] = 255
    # Second pass: hard-remove any residual magenta-ish pixels connected to bg after despill.
    return Image.fromarray(rgba, "RGBA")


def bbox_of_content(img: Image.Image, min_area: int = 24) -> tuple[int, int, int, int]:
    """Bounding box of all non-transparent connected components with area >= min_area."""
    a = np.array(img)
    alpha = a[..., 3] > 0
    h, w = alpha.shape
    seen = np.zeros_like(alpha, dtype=bool)
    boxes: list[tuple[int, int, int, int, int]] = []
    for y in range(h):
        for x in range(w):
            if not alpha[y, x] or seen[y, x]:
                continue
            stack = [(y, x)]
            seen[y, x] = True
            minx = maxx = x
            miny = maxy = y
            area = 0
            while stack:
                cy, cx = stack.pop()
                area += 1
                if cx < minx: minx = cx
                if cx > maxx: maxx = cx
                if cy < miny: miny = cy
                if cy > maxy: maxy = cy
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w and alpha[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            boxes.append((minx, miny, maxx + 1, maxy + 1, area))
    boxes = [b for b in boxes if b[4] >= min_area]
    if not boxes:
        return (0, 0, w, h)
    return (min(b[0] for b in boxes), min(b[1] for b in boxes),
            max(b[2] for b in boxes), max(b[3] for b in boxes))


def split_cells(img: Image.Image, rows: int, cols: int) -> list[list[Image.Image]]:
    w, h = img.size
    cw, ch = w / cols, h / rows
    cells = []
    for r in range(rows):
        row = []
        for c in range(cols):
            box = (round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch))
            row.append(img.crop(box))
        cells.append(row)
    return cells


def scaled(crop: Image.Image, factor: float) -> Image.Image:
    nw = max(1, round(crop.width * factor))
    nh = max(1, round(crop.height * factor))
    return crop.resize((nw, nh), Image.Resampling.NEAREST)


def place(crop: Image.Image, canvas_w: int, canvas_h: int, bottom_pad: int = 3, align: str = "center") -> Image.Image:
    canvas = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    x = (canvas_w - crop.width) // 2
    y = canvas_h - bottom_pad - crop.height
    if align == "bottom":
        y = canvas_h - bottom_pad - crop.height
    canvas.alpha_composite(crop, (max(0, x), max(0, y)))
    return canvas


def process_sheet(img: Image.Image, rows: int, cols: int, target_h: int, canvas: tuple[int, int],
                  fit: str = "height", common_scale: bool = True) -> list[list[Image.Image]]:
    keyed = chroma_key(img)
    cells = split_cells(keyed, rows, cols)
    crops: list[list[Image.Image]] = []
    for row in cells:
        crow = []
        for cell in row:
            box = bbox_of_content(cell)
            crow.append(cell.crop(box))
        crops.append(crow)
    if fit == "height":
        measure = max(c.height for row in crops for c in row)
        factor = target_h / measure
    else:  # fit max dimension
        measure = max(max(c.width, c.height) for row in crops for c in row)
        factor = target_h / measure
    out = []
    for row in crops:
        orow = []
        for crop in row:
            f = factor if common_scale else factor
            s = scaled(crop, f)
            # If max dimension exceeds target (width), shrink further.
            if fit != "height" and max(s.width, s.height) > target_h + 1:
                f2 = target_h / max(s.width, s.height)
                s = scaled(s, f2)
            if s.width > canvas[0] - 2 or s.height > canvas[1] - 2:
                f2 = min((canvas[0] - 2) / s.width, (canvas[1] - 2) / s.height)
                s = scaled(s, f2)
            orow.append(place(s, canvas[0], canvas[1]))
        out.append(orow)
    return out


def save_sheet_frames(frames: list[list[Image.Image]], names: list[list[str]], folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for row, nrow in zip(frames, names):
        for im, name in zip(row, nrow):
            im.save(folder / f"{name}.png")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)

    # Hero 8 frames: rows: down0 down1 up0 up1 / left0 left1 right0 right1
    hero = Image.open(SRC / "heroes_v1.png")
    hero_frames = process_sheet(hero, 2, 4, target_h=76, canvas=(64, 86), fit="height")
    save_sheet_frames(hero_frames, [
        ["hero_down_0", "hero_down_1", "hero_up_0", "hero_up_1"],
        ["hero_left_0", "hero_left_1", "hero_right_0", "hero_right_1"],
    ], OUT / "hero")

    # Second hero outfit (Coderia digital world) — Gemini sheet with attached references (v3)
    coderia_path = SRC / "heroes_coderia_v3.png"
    if not coderia_path.exists():
        coderia_path = SRC / "heroes_coderia_v2.png"
    if coderia_path.exists():
        coderia = Image.open(coderia_path)
        coderia_frames = process_sheet(coderia, 2, 4, target_h=76, canvas=(64, 86), fit="height")
        save_sheet_frames(coderia_frames, [
            ["hero_coderia_down_0", "hero_coderia_down_1", "hero_coderia_up_0", "hero_coderia_up_1"],
            ["hero_coderia_left_0", "hero_coderia_left_1", "hero_coderia_right_0", "hero_coderia_right_1"],
        ], OUT / "hero")

    # Gemini portrait for the Coderia outfit (generated with attached references) -> 136x136
    coderia_portrait_path = SRC / "portrait_hero_coderia_v3.png"
    if not coderia_portrait_path.exists():
        coderia_portrait_path = SRC / "portrait_hero_coderia_v2.png"
    if coderia_portrait_path.exists():
        cp = Image.open(coderia_portrait_path).convert("RGB")
        side = min(cp.size)
        left = (cp.width - side) // 2
        top = (cp.height - side) // 2
        cp = cp.crop((left, top, left + side, top + side)).resize((136, 136), Image.Resampling.LANCZOS)
        (OUT / "portraits").mkdir(parents=True, exist_ok=True)
        cp.save(OUT / "portraits" / "portrait_hero_coderia.png")

    # NPCs 10: row1 artem maxim igor director bit / row2 edward boris gregor mira foma
    npcs = Image.open(SRC / "npcs_v1.png")
    npc_frames = process_sheet(npcs, 2, 5, target_h=74, canvas=(64, 86), fit="height")
    npc_names = [
        ["npc_artem", "npc_maxim", "npc_igor", "npc_director", "npc_bit"],
        ["npc_edward", "npc_boris", "npc_gregor", "npc_mira", "npc_foma"],
    ]
    save_sheet_frames(npc_frames, npc_names, OUT / "npcs")
    # Re-save Bit a bit smaller (companion slime), bottom aligned on same canvas
    bit = npc_frames[0][4]
    bbox = bit.getbbox()
    if bbox:
        crop = bit.crop(bbox)
        nh = 46
        nw = round(crop.width * nh / crop.height)
        small = crop.resize((nw, nh), Image.Resampling.NEAREST)
        place(small, 64, 86).save(OUT / "npcs" / "npc_bit.png")

    # Enemies 6: row1 bugslime glitchbug pixel / row2 bat wisp crystalcrawler
    enemies = Image.open(SRC / "enemies_v1.png")
    enemy_frames = process_sheet(enemies, 2, 3, target_h=62, canvas=(76, 66), fit="max")
    enemy_names = [
        ["enemy_bugslime", "enemy_glitchbug", "enemy_pixel"],
        ["enemy_bat", "enemy_wisp", "enemy_crawler"],
    ]
    save_sheet_frames(enemy_frames, enemy_names, OUT / "enemies")

    # Boss 3 phases
    boss = Image.open(SRC / "boss_v1.png")
    boss_frames = process_sheet(boss, 1, 3, target_h=210, canvas=(250, 220), fit="max")
    save_sheet_frames(boss_frames, [["boss_phase_1", "boss_phase_2", "boss_phase_3"]], OUT / "boss")

    # Portraits 3x4
    portraits = Image.open(SRC / "portraits_v1.png")
    portrait_frames = process_sheet(portraits, 3, 4, target_h=132, canvas=(136, 136), fit="max")
    portrait_names = [
        ["portrait_hero", "portrait_artem", "portrait_maxim", "portrait_igor"],
        ["portrait_director", "portrait_edward", "portrait_boris", "portrait_gregor"],
        ["portrait_mira", "portrait_foma", "portrait_bit", "portrait_memory"],
    ]
    save_sheet_frames(portrait_frames, portrait_names, OUT / "portraits")

    # Key art (no chroma key) -> ui/keyart.webp (keep native 1344x756)
    ui_dir = OUT / "ui"
    ui_dir.mkdir(parents=True, exist_ok=True)
    keyart = Image.open(SRC / "keyart_v1.png").convert("RGB")
    keyart.save(ui_dir / "keyart.webp", "WEBP", quality=92, method=6)

    # App icon 256x256 from keyart center crop (hero + Bit)
    kw, kh = keyart.size
    side = 640
    cx, cy = kw // 2, int(kh * 0.56)
    icon = keyart.crop((cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2)).resize((256, 256), Image.Resampling.LANCZOS)
    icon.save(ui_dir / "icon.png")

    # Contact sheet preview
    preview = Image.new("RGBA", (1180, 860), (18, 20, 36, 255))
    x = 16
    for row in hero_frames:
        for fr in row:
            preview.alpha_composite(fr, (x, 14))
            x += 74
    y = 112
    x = 16
    for row in npc_frames:
        for fr in row:
            preview.alpha_composite(fr, (x, y))
            x += 74
        y += 92
        x = 16
    y = 310
    x = 16
    for row in enemy_frames:
        for fr in row:
            preview.alpha_composite(fr, (x, y))
            x += 88
        y += 72
        x = 16
    # boss row scaled 0.5 for preview
    x = 16
    for fr in boss_frames[0]:
        small = fr.resize((125, 110), Image.Resampling.NEAREST)
        preview.alpha_composite(small, (x, 470))
        x += 135
    # portraits
    x = 16
    y = 600
    for row in portrait_frames:
        for fr in row:
            small = fr.resize((64, 64), Image.Resampling.NEAREST)
            preview.alpha_composite(small, (x, y))
            x += 72
        y += 70
        x = 16
    # icon
    preview.alpha_composite(icon.convert("RGBA").resize((120, 120), Image.Resampling.LANCZOS), (1000, 470))
    preview.convert("RGB").save(SRC / "processed-preview.png")

    print("hero frames:", sum(len(r) for r in hero_frames))
    print("npc sprites:", sum(len(r) for r in npc_frames))
    print("enemy sprites:", sum(len(r) for r in enemy_frames))
    print("boss phases:", len(boss_frames[0]))
    print("portraits:", sum(len(r) for r in portrait_frames))
    print("keyart:", keyart.size, "icon:", icon.size)


if __name__ == "__main__":
    main()
