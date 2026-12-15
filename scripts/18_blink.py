"""Blinking: eyelid shells with their own bones, skinned into the mascot mesh.

Each eyelid is a slightly larger skin-coloured ellipsoid over the eye, bound to
a short 'lid.L' / 'lid.R' bone whose head sits at the top of the eye. Scaling
that bone along its length (0.03..1.0) opens or closes the lid, and because it
is a bone it travels with every animation clip in the same action.

Run:  blender -b -P scripts/18_blink.py   (after 17_text.py, before 15_animations_v2.py)
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCENES = os.path.join(ROOT, "scenes")
BLEND = os.path.join(SCENES, "mascot_rig.blend")
TEX = os.path.join(ROOT, "reference", "tex_raw_1.png")

bpy.ops.wm.open_mainfile(filepath=BLEND)
mascot = bpy.data.objects["Mascot"]
rig = bpy.data.objects["Rig"]
arm = rig.data

EYE_X = 0.071
EYE_Z = 0.728
EYE_R = 0.052


def skin_color():
    """Mean skin tone from the base colour texture (linear floats)."""
    img = bpy.data.images.load(TEX)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)[::37, :3]
    r, g, b = px[:, 0], px[:, 1], px[:, 2]
    mask = (r > 0.62) & (r < 0.95) & (g > 0.30) & (g < 0.62) & (b > 0.15) & (b < 0.46) & (r > g) & (g > b)
    mean = px[mask].mean(axis=0)
    return (float(mean[0]), float(mean[1]), float(mean[2]), 1.0)


SKIN = skin_color()
print("skin colour (linear)", [round(c, 3) for c in SKIN[:3]])

mat = bpy.data.materials.new("EyelidSkin")
mat.use_nodes = True
tree = mat.node_tree
tree.nodes.clear()
out = tree.nodes.new("ShaderNodeOutputMaterial")
bsdf = tree.nodes.new("ShaderNodeBsdfPrincipled")
bsdf.inputs["Base Color"].default_value = SKIN
bsdf.inputs["Roughness"].default_value = 0.5
tree.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

# eye centres measured from a rest-pose orthographic render (x, z, radius in model units)
EYES = {"L": (0.1108, 0.6636, 0.0435), "R": (-0.1108, 0.6762, 0.0435)}


def eye_centres():
    """Add the depth of each eye from the rest mesh: front surface + 0.8 radius."""
    mesh = mascot.data
    co = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    out = {}
    for side, (ex, ez, rad) in EYES.items():
        d2 = (co[:, 0] - ex) ** 2 + (co[:, 2] - ez) ** 2
        near = co[(d2 < (rad * 1.15) ** 2) & (co[:, 1] < 0.0)]
        y_front = float(np.percentile(near[:, 1], 2))
        out[side] = (ex, y_front + rad * 0.62, ez, rad)
    return out


eyes = eye_centres()
print("eyes", {k: [round(float(v), 4) for v in vals] for k, vals in eyes.items()})

# ------------------------------------------------------------------ lid bones
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
for side in ("L", "R"):
    cx, cy, cz, rad = eyes[side]
    eb = arm.edit_bones.new(f"lid.{side}")
    eb.head = (cx, cy, cz + rad * 1.06 + 0.010)
    eb.tail = (cx, cy, cz - rad * 1.06)
    eb.parent = arm.edit_bones["head"]
    eb.use_deform = True
bpy.ops.object.mode_set(mode="OBJECT")

# ---------------------------------------------------------------- lid meshes
lids = []
for side in ("L", "R"):
    cx, cy, cz, rad = eyes[side]
    mesh = bpy.data.meshes.new(f"Lid.{side}")
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=18, radius=rad * 1.0)
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new(f"Lid.{side}", mesh)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = (cx, cy, cz)
    ob.scale = (1.17, 0.95, 1.22)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for poly in ob.data.polygons:
        poly.use_smooth = True
    vg = ob.vertex_groups.new(name=f"lid.{side}")
    vg.add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
    mod = ob.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    ob.parent = rig
    ob.data.materials.append(mat)
    lids.append(ob)


bpy.ops.object.select_all(action="DESELECT")
for ob in lids:
    ob.select_set(True)
mascot.select_set(True)
bpy.context.view_layer.objects.active = mascot
bpy.ops.object.join()
print("lids joined; materials:", [m.name for m in mascot.data.materials])

bpy.ops.wm.save_as_mainfile(filepath=BLEND)
print("saved", BLEND)
