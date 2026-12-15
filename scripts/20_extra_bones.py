"""Extra skeleton points: palm centre bones and toe bones (non-deforming markers).

They sit in the skeleton (visible in the skeleton overlay) and give future finger /
toe articulation a pivot without changing the current skin weights.

Run:  blender -b -P scripts/20_extra_bones.py   (after 13_rig.py, before 15_animations_v2.py)
"""
import os

import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLEND = os.path.join(ROOT, "scenes", "mascot_rig.blend")

bpy.ops.wm.open_mainfile(filepath=BLEND)
rig = bpy.data.objects["Rig"]
arm = rig.data

bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")

EXTRA = [
    # name, head, tail, parent
    ("palm.L", (0.398, 0.0, 0.425), (0.410, 0.0, 0.425), "hand.L"),
    ("palm.R", (-0.398, 0.0, 0.425), (-0.410, 0.0, 0.425), "hand.R"),
    ("toe.L", (0.075, -0.085, 0.030), (0.075, -0.140, 0.018), "foot.L"),
    ("toe.R", (-0.075, -0.085, 0.030), (-0.075, -0.140, 0.018), "foot.R"),
]
for name, head, tail, parent in EXTRA:
    if name in arm.edit_bones:
        continue
    eb = arm.edit_bones.new(name)
    eb.head = head
    eb.tail = tail
    eb.parent = arm.edit_bones[parent]
    eb.use_connect = False
    eb.use_deform = False

bpy.ops.object.mode_set(mode="OBJECT")
print("bones now", len(arm.bones), [b.name for b in arm.bones if b.name.startswith(("palm", "toe"))])
bpy.ops.wm.save_as_mainfile(filepath=BLEND)
print("saved", BLEND)
