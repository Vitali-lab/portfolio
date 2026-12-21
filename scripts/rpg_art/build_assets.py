#!/usr/bin/env python3
"""Build all original pixel art for «За пределами кода» (viewer/coderia)."""
from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import objects  # noqa: E402
import sprites  # noqa: E402
import tiles  # noqa: E402
from common import DOCS, OUT  # noqa: E402

if __name__ == "__main__":
    DOCS.mkdir(parents=True, exist_ok=True)
    print("tiles:", tiles.build())
    print("objects:", objects.build())
    print("sprites:", sprites.build_all())
    total = sum(1 for _ in OUT.rglob("*.png"))
    print(f"total png: {total} in {OUT.relative_to(OUT.parents[2])}")
