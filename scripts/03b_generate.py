"""Try free image->3D backends in order, keep whatever comes back as a GLB.

Run:  .venv/bin/python scripts/03b_generate.py reference/front_crop.png
"""
import shutil
import sys
import traceback
from pathlib import Path

from gradio_client import Client, handle_file

ROOT = Path(__file__).resolve().parent.parent
EXPORTS = ROOT / "exports"
EXPORTS.mkdir(exist_ok=True)
source = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "reference" / "front_crop.png")


def take_path(value):
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        return value.get("path") or value.get("video")
    return None


def try_hunyuan():
    client = Client("tencent/Hunyuan3D-2.1", verbose=False)
    result = client.predict(
        image=handle_file(str(source)),
        mv_image_front=None, mv_image_back=None, mv_image_left=None, mv_image_right=None,
        steps=30, guidance_scale=5.0, seed=1234, octree_resolution=256,
        check_box_rembg=True, num_chunks=8000, randomize_seed=False,
        api_name="/generation_all",
    )
    print("hunyuan raw:", result)
    for item in result:
        path = take_path(item)
        if path and path.endswith((".glb", ".obj")):
            return path
    return None


def try_sf3d():
    client = Client("stabilityai/stable-fast-3d", verbose=False)
    result = client.predict(
        input_image=handle_file(str(source)),
        foreground_ratio=0.85, remesh_option="None", vertex_count=-1, texture_size=1024,
        api_name="/run_button",
    )
    print("sf3d raw:", result)
    for item in result:
        path = take_path(item)
        if path and path.endswith((".glb", ".obj")):
            return path
    return None


BACKENDS = [("hunyuan21", try_hunyuan), ("sf3d", try_sf3d)]

for name, fn in BACKENDS:
    print(f"--- {name}")
    try:
        path = fn()
    except Exception:
        traceback.print_exc()
        continue
    if not path:
        print(f"{name}: no mesh in response")
        continue
    target = EXPORTS / f"ai_{name}{Path(path).suffix}"
    shutil.copy(path, target)
    print("saved", target, target.stat().st_size, "bytes")
    break
else:
    raise SystemExit("all backends failed")
