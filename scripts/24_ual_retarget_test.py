"""Trial retarget of Quaternius UAL Standard clips onto the mascot rig (audit artifact).

Run: Blender -b -P scripts/24_ual_retarget_test.py

Outputs contact sheets to renders/ual_test_*.png and a test blend in /tmp/ual_test.blend.
Result was evaluated visually and rejected for production on this chibi rig (see
docs/ANIMATION_SYSTEM.md). Kept as a reproducible reference / starting point for Mixamo FBX
retargeting once a logged-in export is available.
"""
import json
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_GLTF = os.path.join(ROOT, "assets", "ual", "ual_standard.gltf")
OUT_DIR = os.path.join(ROOT, "renders")
FRAMES_DIR = "/tmp/ual_frames"
MAP_PATH = "/tmp/ual_map.json"

sys.path.insert(0, os.path.join(ROOT, ".opencode", "skills", "blender-animation", "scripts"))
import retarget  # noqa: E402

bpy.ops.wm.open_mainfile(filepath=os.path.join(ROOT, "scenes", "mascot_rig.blend"))
scene = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=SRC_GLTF)
src = bpy.data.objects["Rig.001"]
tgt = bpy.data.objects["Rig"]
if src.animation_data:
    for track in src.animation_data.nla_tracks:
        track.mute = True
for o in bpy.data.objects:
    if o.name in ("Mannequin", "Икосфера"):
        o.hide_render = True

mapres = retarget.run(source=src.name, target=tgt.name, show_map=True)
json.dump(mapres["map"], open(MAP_PATH, "w"))
print("MAP", len(mapres["map"]), "missing", mapres["unmapped_key_parts"])


def do_clip(name, actname):
    act = bpy.data.actions[actname]
    src.animation_data.action = act
    try:
        src.animation_data.action_slot = act.slots[0]
    except Exception:
        pass
    f0, f1 = (int(act.frame_range[0]), int(act.frame_range[1]))
    res = retarget.run(source=src.name, target=tgt.name, map=MAP_PATH, frames=(f0, f1), name=name)
    print("RETARGET", name, res)
    return f0, f1


CLIPS = [("UAL_Idle", "Idle_Loop"), ("UAL_Talk", "Idle_Talking_Loop"), ("UAL_Land", "Jump_Land")]
RANGES = {name: do_clip(name, actname) for name, actname in CLIPS}

scene.render.resolution_x, scene.render.resolution_y = 300, 380
scene.render.image_settings.file_format = "PNG"
cam = bpy.data.objects["Cam"]
cam.location = (0.9, -2.55, 0.62)
cam.rotation_euler = (Vector((0, 0, 0.48)) - cam.location).to_track_quat("-Z", "Y").to_euler()
os.makedirs(FRAMES_DIR, exist_ok=True)
for name, _ in CLIPS:
    act = bpy.data.actions[f"Rig|{name}"]
    tgt.animation_data.action = act
    try:
        tgt.animation_data.action_slot = act.slots[0]
    except Exception:
        pass
    f0, f1 = RANGES[name]
    samples = [round(f0 + (f1 - f0) * i / 7) for i in range(8)]
    for i, frame in enumerate(samples):
        scene.frame_set(frame)
        scene.render.filepath = os.path.join(FRAMES_DIR, f"{name}_{i}.png")
        bpy.ops.render.render(write_still=True)
    print("rendered", name, samples, "->", FRAMES_DIR)

bpy.ops.wm.save_as_mainfile(filepath="/tmp/ual_test.blend")
print("frames are in", FRAMES_DIR, "(assemble sheets with PIL outside Blender)")
