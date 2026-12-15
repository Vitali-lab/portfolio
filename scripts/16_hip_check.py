"""Close-up check of the waist during leg swings.

Run:  blender -b -P scripts/16_hip_check.py
Out:  renders/hip_<clip>_<frame>.png
"""
import math
import os

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RENDERS = os.path.join(ROOT, "renders")

bpy.ops.wm.open_mainfile(filepath=os.path.join(ROOT, "scenes", "mascot_animated.blend"))
scene = bpy.context.scene
rig = bpy.data.objects["Rig"]
if rig.animation_data is None:
    rig.animation_data_create()
for track in rig.animation_data.nla_tracks:
    track.mute = True

cam = bpy.data.objects["Cam"]
cam.data.lens = 100
target = Vector((0.0, 0.0, 0.30))
cam.location = (0.55, -1.15, 0.42)
cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()

scene.render.resolution_x, scene.render.resolution_y = 640, 520
scene.render.image_settings.file_format = "PNG"

CHECKS = [("Walk", [0, 4, 16, 20]), ("Run", [0, 2, 12, 14]), ("Jump", [7, 11, 45]), ("Dance", [0, 12, 24])]
for clip, frames in CHECKS:
    act = bpy.data.actions.get(clip)
    if act is None:
        print("missing action", clip)
        continue
    rig.animation_data.action = act
    try:
        if act.slots:
            rig.animation_data.action_slot = act.slots[0]
    except Exception as exc:
        print("slot", exc)
    for fr in frames:
        scene.frame_set(fr)
        scene.render.filepath = os.path.join(RENDERS, f"hip_{clip}_{fr:02d}.png")
        bpy.ops.render.render(write_still=True)
        print("rendered", clip, fr)
