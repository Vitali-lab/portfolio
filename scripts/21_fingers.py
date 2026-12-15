"""Finger bones: one finger-fan bone per hand, weighted to the finger part of the mesh.

Finds the hand extents on the rest mesh, splits palm / fingers at 55% of the hand
length and blends the weights across the split with a smoothstep. Rotating the
finger bone uncurls the fingers (open palm for the wave).

Run:  blender -b -P scripts/21_fingers.py   (after 20_extra_bones.py, before 15_animations_v2.py)
"""
import os

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLEND = os.path.join(ROOT, "scenes", "mascot_rig.blend")


def smoothstep(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


bpy.ops.wm.open_mainfile(filepath=BLEND)
rig = bpy.data.objects["Rig"]
arm = rig.data
mascot = bpy.data.objects["Mascot"]
mesh = mascot.data

co = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
mesh.vertices.foreach_get("co", co)
co = co.reshape(-1, 3)

info = {}
for side, sgn in (("L", 1.0), ("R", -1.0)):
    xs = co[:, 0] * sgn
    sel = (xs > 0.34) & (np.abs(co[:, 1]) < 0.08) & (co[:, 2] > 0.37) & (co[:, 2] < 0.50)
    pts = co[sel]
    x_ext = xs[sel]
    x0, x1 = float(np.percentile(x_ext, 1)), float(np.percentile(x_ext, 99.5))
    split = x0 + 0.52 * (x1 - x0)
    y_mid = float(np.mean(pts[:, 1]))
    z_mid = float(np.mean(pts[:, 2]))
    info[side] = dict(sgn=sgn, sel=sel, xs=xs, x0=x0, x1=x1, split=split, y=y_mid, z=z_mid)
    print(f"HAND {side}: x {x0:.4f}..{x1:.4f} split {split:.4f} y {y_mid:.4f} z {z_mid:.4f} verts {int(sel.sum())}")

# ------------------------------------------------------------------ bones
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
for side, d in info.items():
    name = f"fingers.{side}"
    if name in arm.edit_bones:
        continue
    eb = arm.edit_bones.new(name)
    s = d["sgn"]
    eb.head = (s * d["split"], d["y"], d["z"])
    eb.tail = (s * (d["x1"] + 0.008), d["y"], d["z"])
    eb.parent = arm.edit_bones[f"hand.{side}"]
    eb.use_connect = False
    eb.use_deform = True
bpy.ops.object.mode_set(mode="OBJECT")

# ---------------------------------------------------------------- weights
for side, d in info.items():
    hand_g = mascot.vertex_groups[f"hand.{side}"]
    fing_g = mascot.vertex_groups.get(f"fingers.{side}") or mascot.vertex_groups.new(name=f"fingers.{side}")
    moved = 0
    for vi in np.where(d["sel"])[0]:
        xs = float(d["xs"][vi])
        w_f = smoothstep((xs - (d["split"] - 0.004)) / 0.008)
        if w_f <= 0.0:
            continue
        # current hand weight (should be ~1 in the hand region)
        cur = 0.0
        for g in mesh.vertices[vi].groups:
            if g.group == hand_g.index:
                cur = g.weight
        if cur <= 0.0:
            continue
        fing_g.add([int(vi)], cur * w_f, "REPLACE")
        hand_g.add([int(vi)], cur * (1.0 - w_f), "REPLACE")
        moved += 1
    print(f"reweighted {moved} finger vertices on {side}")

print("bones now", len(arm.bones), [b.name for b in arm.bones if b.name.startswith(("palm", "toe", "fingers"))])
bpy.ops.wm.save_as_mainfile(filepath=BLEND)
print("saved", BLEND)
