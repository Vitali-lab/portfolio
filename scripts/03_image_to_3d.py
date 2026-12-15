"""Image -> 3D through a free Hugging Face Space (TRELLIS, MIT weights, ZeroGPU).

No API key: the Space runs on Hugging Face's free GPU quota.
Run:  .venv/bin/python scripts/03_image_to_3d.py reference/front_crop.png
Out:  exports/trellis_raw.glb
"""
import shutil
import sys
from pathlib import Path

from gradio_client import Client, handle_file

ROOT = Path(__file__).resolve().parent.parent
SPACE = "trellis-community/TRELLIS"
OUT = ROOT / "exports" / "trellis_raw.glb"

source = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "reference" / "front_crop.png")
if not source.exists():
    raise SystemExit(f"missing input image: {source}")

client = Client(SPACE, verbose=True)
print("connected to", SPACE)

video, gaussian, glb = client.predict(
    image=handle_file(str(source)),
    multiimages=[],
    seed=0,
    ss_guidance_strength=7.5,
    ss_sampling_steps=12,
    slat_guidance_strength=3.0,
    slat_sampling_steps=12,
    multiimage_algo="stochastic",
    mesh_simplify=0.95,
    texture_size=1024,
    api_name="/generate_and_extract_glb",
)

print("video:", video)
print("glb:", glb)
if not glb:
    raise SystemExit("space returned no glb")

OUT.parent.mkdir(parents=True, exist_ok=True)
shutil.copy(glb if isinstance(glb, str) else glb.get("path"), OUT)
print("saved", OUT, OUT.stat().st_size, "bytes")
