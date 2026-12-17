#!/usr/bin/env python3
"""Compose the 24 food badges from real brand logos (logo-src/) on candy tiles."""

from dataclasses import dataclass
from pathlib import Path
import re

import cairosvg
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "game" / "food"
LOGO_SRC = OUT / "logo-src"
SVG_OUT = OUT / "svg"
SIZE = 256
COLS = 6
INK = "#2b1c12"


@dataclass(frozen=True)
class Food:
    id: str
    logo: str
    tile: str | tuple[str, str]
    size: int = 156
    fill_tile: bool = False
    current: str | None = None
    replace: tuple[tuple[str, str], ...] = ()
    dx: int = 0
    dy: int = 0


FOODS = [
    Food("js", "js.svg", "#F0DB4F", fill_tile=True),
    Food("ts", "ts.svg", "#007ACC", fill_tile=True),
    Food("html", "html.svg", ("#FFF8F3", "#FFEDE4"), size=158),
    Food("css", "css.svg", ("#F2F9FF", "#E1F0FD"), size=156),
    Food("gpt", "gpt.svg", ("#19B58D", "#0C8F6E"), size=150, current="#FFFFFF"),
    Food("claude", "claude.svg", ("#E28B6B", "#C9633F"), size=158, replace=(("#d97757", "#FFF7EE"),)),
    Food("gemini", "gemini.svg", ("#FFFFFF", "#F1F5FF"), size=160),
    Food("deepseek", "deepseek.svg", ("#F6F9FF", "#E6EEFF"), size=164),
    Food("opencode", "opencode.svg", ("#1B212B", "#0B0E13"), size=142, current="#FFFFFF"),
    Food("cursor", "cursor.svg", ("#262A35", "#0A0B0F"), size=146, current="#FFFFFF"),
    Food("codex", "codex.svg", ("#1B2029", "#0C1016"), size=154),
    Food("docker", "docker.svg", ("#F5FBFF", "#E3F3FF"), size=190),
    Food("blender", "blender.svg", ("#FFF9F2", "#FFEDDD"), size=152),
    Food("react", "react.svg", ("#252932", "#15181E"), size=166),
    Food("vite", "vite.svg", ("#F6F4FF", "#EAE4FF"), size=160),
    Food("tailwind", "tailwind.svg", ("#1C2633", "#0D131D"), size=164),
    Food("three", "three.svg", ("#F8FAFC", "#EAEEF5"), size=158),
    Food("gsap", "gsap.svg", ("#151C17", "#090C0A"), size=166),
    Food("node", "node.svg", ("#F4FAEF", "#E4F3DA"), size=160),
    Food("python", "python.svg", ("#F5F9FF", "#E8F1FB"), size=154),
    Food("git", "git.svg", ("#FFF6F1", "#FFE7DD"), size=158),
    Food("figma", "figma.svg", ("#25272B", "#111214"), size=142),
    Food("next", "next.svg", ("#F8F9FB", "#EAEDF2"), size=156),
    Food("supabase", "supabase.svg", ("#151C1A", "#0A0E0D"), size=160),
]

PRESENTATION_ATTRS = (
    "fill",
    "fill-rule",
    "clip-rule",
    "stroke",
    "stroke-width",
    "stroke-linecap",
    "stroke-linejoin",
    "opacity",
)


def load_logo(food: Food) -> tuple[str, tuple[float, float, float, float]]:
    raw = (LOGO_SRC / food.logo).read_text(encoding="utf-8")
    raw = re.sub(r"<title>.*?</title>", "", raw, flags=re.S)
    open_tag = re.search(r"<svg\b[^>]*>", raw, flags=re.S)
    if not open_tag:
        raise ValueError(f"{food.logo}: no <svg> tag")
    tag = open_tag.group(0)
    vb_match = re.search(r'viewBox="([^"]+)"', tag)
    if not vb_match:
        raise ValueError(f"{food.logo}: no viewBox")
    x, y, w, h = (float(v) for v in re.split(r"[\s,]+", vb_match.group(1).strip()))

    attrs = dict(re.findall(r'([:\w-]+)="([^"]*)"', tag))
    keep = {k: attrs[k] for k in PRESENTATION_ATTRS if k in attrs and attrs[k] != "none"}
    if keep.get("fill") == "currentColor" and food.current:
        keep["fill"] = food.current

    inner = raw[open_tag.end() : raw.rfind("</svg>")].strip()
    for old in sorted(set(re.findall(r'id="([^"]+)"', inner)), key=len, reverse=True):
        new = "lg-" + old
        inner = inner.replace(f'id="{old}"', f'id="{new}"')
        inner = inner.replace(f"url(#{old})", f"url(#{new})")
        inner = inner.replace(f'href="#{old}"', f'href="#{new}"')

    for src, dst in food.replace:
        inner = re.sub(re.escape(src), dst, inner, flags=re.I)
        for key, value in list(keep.items()):
            if value.lower() == src.lower():
                keep[key] = dst

    if food.current or "currentColor" in inner:
        color = food.current or "#000000"
        inner = re.sub(r"currentColor", color, inner, flags=re.I)

    if keep:
        attr_str = " ".join(f'{key}="{value}"' for key, value in keep.items())
        inner = f"<g {attr_str}>{inner}</g>"
    return inner, (x, y, w, h)


def hex_to_rgb(color: str) -> tuple[int, int, int]:
    color = color.lstrip("#")
    return int(color[0:2], 16), int(color[2:4], 16), int(color[4:6], 16)


def mix(color: str, target: str, amount: float) -> str:
    r, g, b = hex_to_rgb(color)
    tr, tg, tb = hex_to_rgb(target)
    return "#{:02x}{:02x}{:02x}".format(
        round(r + (tr - r) * amount), round(g + (tg - g) * amount), round(b + (tb - b) * amount)
    )


def svg_for(food: Food) -> str:
    top, bottom = food.tile if isinstance(food.tile, tuple) else (
        mix(food.tile, "#ffffff", 0.1),
        mix(food.tile, "#000000", 0.1),
    )
    inner, (vx, vy, vw, vh) = load_logo(food)
    scale = (230.0 if food.fill_tile else float(food.size)) / max(vw, vh)
    cx, cy = 128 + food.dx, 128 + food.dy
    tx, ty = -vx - vw / 2.0, -vy - vh / 2.0
    logo = (
        f'<g transform="translate({cx} {cy}) scale({scale:.5f}) '
        f'translate({tx:.4f} {ty:.4f})">{inner}</g>'
    )

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="{top}"/>
      <stop offset="1" stop-color="{bottom}"/>
    </linearGradient>
    <linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.22"/>
      <stop offset="0.4" stop-color="#ffffff" stop-opacity="0.03"/>
      <stop offset="0.41" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="clip"><rect x="18" y="18" width="220" height="220" rx="52"/></clipPath>
  </defs>
  <rect x="18" y="18" width="220" height="220" rx="52" fill="url(#bg)"/>
  <g clip-path="url(#clip)">
    {logo}
    <rect x="18" y="18" width="220" height="220" rx="52" fill="url(#gloss)"/>
  </g>
  <rect x="27" y="27" width="202" height="202" rx="44" fill="none" stroke="#ffffff" stroke-opacity="0.3" stroke-width="4"/>
  <rect x="18" y="18" width="220" height="220" rx="52" fill="none" stroke="{INK}" stroke-width="6"/>
</svg>
'''


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    SVG_OUT.mkdir(parents=True, exist_ok=True)

    icons: dict[str, Image.Image] = {}
    for food in FOODS:
        svg = svg_for(food)
        (SVG_OUT / f"{food.id}.svg").write_text(svg, encoding="utf-8")
        png_path = OUT / f"{food.id}.png"
        cairosvg.svg2png(
            bytestring=svg.encode("utf-8"),
            write_to=str(png_path),
            output_width=SIZE,
            output_height=SIZE,
        )
        icons[food.id] = Image.open(png_path).convert("RGBA")

    rows = (len(FOODS) + COLS - 1) // COLS
    sheet = Image.new("RGBA", (COLS * SIZE, rows * SIZE), (0, 0, 0, 0))
    for i, food in enumerate(FOODS):
        sheet.alpha_composite(icons[food.id], ((i % COLS) * SIZE, (i // COLS) * SIZE))
    sheet.save(OUT / "food-sheet.png", optimize=True)
    print(f"Food: {len(FOODS)} badges from real logos, sheet {sheet.size[0]}x{sheet.size[1]}")


if __name__ == "__main__":
    main()
