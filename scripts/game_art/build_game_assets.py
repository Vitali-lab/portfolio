#!/usr/bin/env python3
"""Export compact WebP copies of the art pack into viewer/game/assets."""

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "assets" / "game"
OUT = ROOT / "viewer" / "game" / "assets"

VITALY = {
    "vitaly-1-closed.png": "closed.webp",
    "vitaly-2-half.png": "half.webp",
    "vitaly-3-open.png": "open.webp",
}
ENEMIES = ["bug", "merge-conflict", "memory-leak", "null"]
FOOD = [
    "js", "ts", "html", "css", "gpt", "claude", "gemini", "deepseek",
    "opencode", "cursor", "codex", "docker", "blender", "react", "vite",
    "tailwind", "three", "gsap", "node", "python", "git", "figma", "next",
    "supabase",
]


def export(src: Path, dest: Path, size: int, quality: int) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    img = Image.open(src).convert("RGBA").resize((size, size), Image.LANCZOS)
    img.save(dest, format="WEBP", quality=quality, method=6)


def main() -> None:
    for src_name, dest_name in VITALY.items():
        export(SRC / "vitaly" / src_name, OUT / "vitaly" / dest_name, 256, 90)
    for enemy in ENEMIES:
        export(SRC / "enemies" / f"{enemy}.png", OUT / "enemies" / f"{enemy}.webp", 256, 90)
    for food in FOOD:
        export(SRC / "food" / f"{food}.png", OUT / "food" / f"{food}.webp", 128, 88)

    files = sorted(OUT.rglob("*.webp"))
    total = sum(p.stat().st_size for p in files)
    print(f"game assets: {len(files)} webp, {total / 1024:.0f} KB in {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
