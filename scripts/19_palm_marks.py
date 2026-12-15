"""Palm marks: a small dot on the centre of each palm, skinned to the hand bone.

Lets you see at a glance which way the palm faces in every animation frame.

Run:  blender -b -P scripts/19_palm_marks.py   (after 18_blink.py, before 15_animations_v2.py)
"""
import math
import os

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCENES = os.path.join(ROOT, "scenes")
BLEND = os.path.join(SCENES, "mascot_rig.blend")

bpy.ops.wm.open_mainfile(filepath=BLEND)
mascot = bpy.data.objects["Mascot"]
rig = bpy.data.objects["Rig"]

if bpy.data.materials.get("PalmMark") is not None:
    raise SystemExit("palm marks already present")

mat = bpy.data.materials.new("PalmMark")
mat.use_nodes = True
tree = mat.node_tree
tree.nodes.clear()
out = tree.nodes.new("ShaderNodeOutputMaterial")
bsdf = tree.nodes.new("ShaderNodeBsdfPrincipled")
bsdf.inputs["Base Color"].default_value = (0.62, 0.16, 0.08, 1.0)
bsdf.inputs["Roughness"].default_value = 0.55
tree.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

# T-pose hand: bone along +X at z~0.431, palm faces down -> mark sits on the underside
MARKS = {"L": (0.398, -0.004, 0.4140), "R": (-0.398, -0.004, 0.4140)}

added = []
for side, (x, y, z) in MARKS.items():
    mesh = bpy.data.meshes.new(f"PalmMark.{side}")
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=10, radius=0.0085)
    for v in bm.verts:
        v.co = Vector((v.co.x * 1.0, v.co.y * 1.0, v.co.z * 0.35))
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new(f"PalmMark.{side}", mesh)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = (x, y, z)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for poly in ob.data.polygons:
        poly.use_smooth = True
    vg = ob.vertex_groups.new(name=f"hand.{side}")
    vg.add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
    mod = ob.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    ob.parent = rig
    ob.data.materials.append(mat)
    added.append(ob)

bpy.ops.object.select_all(action="DESELECT")
for ob in added:
    ob.select_set(True)
mascot.select_set(True)
bpy.context.view_layer.objects.active = mascot
bpy.ops.object.join()
print("palm marks joined; materials:", [m.name for m in mascot.data.materials])
bpy.ops.wm.save_as_mainfile(filepath=BLEND)
print("saved", BLEND)
