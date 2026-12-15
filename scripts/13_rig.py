"""Rig the Hunyuan mascot: armature + automatic weights + a test pose render.

Run:  blender -b -P scripts/13_rig.py
Out:  scenes/mascot_rig.blend, renders/rig_test_{front,three_quarter}.png
"""
import math
import os

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import sys
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SRC = os.path.join(ROOT, argv[0]) if argv else os.path.join(ROOT, "exports", "mascot_mid.glb")
RENDERS = os.path.join(ROOT, "renders")
SCENES = os.path.join(ROOT, "scenes")

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
mesh = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
mesh.name = "Mascot"
bpy.context.view_layer.update()

# ------------------------------------------------------------------- armature
arm = bpy.data.armatures.new("Armature")
rig = bpy.data.objects.new("Rig", arm)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")

# name: (head, tail, parent, connected)
BONES = {
    "hips": ((0, 0, 0.30), (0, 0, 0.36), None, False),
    "spine": ((0, 0, 0.36), (0, 0, 0.46), "hips", True),
    "chest": ((0, 0, 0.46), (0, 0, 0.54), "spine", True),
    "neck": ((0, 0, 0.54), (0, 0, 0.60), "chest", True),
    "head": ((0, 0, 0.60), (0, 0, 0.95), "neck", True),
}
for side, sx in (("L", 1), ("R", -1)):
    BONES[f"shoulder.{side}"] = ((sx * 0.045, 0, 0.485), (sx * 0.15, 0, 0.438), "chest", False)
    BONES[f"upper_arm.{side}"] = ((sx * 0.15, 0, 0.435), (sx * 0.286, 0, 0.432), f"shoulder.{side}", True)
    BONES[f"forearm.{side}"] = ((sx * 0.286, 0, 0.432), (sx * 0.372, 0, 0.431), f"upper_arm.{side}", True)
    BONES[f"hand.{side}"] = ((sx * 0.372, 0, 0.431), (sx * 0.425, 0, 0.430), f"forearm.{side}", True)
    BONES[f"thigh.{side}"] = ((sx * 0.072, 0, 0.235), (sx * 0.075, 0, 0.155), "hips", False)
    BONES[f"shin.{side}"] = ((sx * 0.075, 0, 0.155), (sx * 0.075, 0, 0.07), f"thigh.{side}", True)
    BONES[f"foot.{side}"] = ((sx * 0.075, 0, 0.07), (sx * 0.075, -0.11, 0.02), f"shin.{side}", True)

for name, (head, tail, parent, connected) in BONES.items():
    eb = arm.edit_bones.new(name)
    eb.head = head
    eb.tail = tail
    if parent:
        eb.parent = arm.edit_bones[parent]
        eb.use_connect = connected

bpy.ops.object.mode_set(mode="OBJECT")
print("bones", len(arm.bones))

# ------------------------------------------------------------- clean the mesh
bpy.ops.object.select_all(action="DESELECT")
mesh.select_set(True)
bpy.context.view_layer.objects.active = mesh
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=0.0004)
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.object.mode_set(mode="OBJECT")

# ------------------------------------------------------------ rule-based weights
# Heat weighting gave up on the decimated mesh, so weights come from the T-pose
# geometry itself: smooth hat functions along each limb chain.
import numpy as np


def smoothstep(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def hat(z, centers):
    """Piecewise-linear partition of unity over sorted centres."""
    out = np.zeros((len(z), len(centers)), dtype=np.float32)
    for k, c in enumerate(centers):
        if k == 0:
            out[:, k] = np.where(z <= c, 1.0, np.clip(1 - (z - c) / (centers[1] - c), 0, 1))
        elif k == len(centers) - 1:
            out[:, k] = np.where(z >= c, 1.0, np.clip(1 - (c - z) / (c - centers[k - 1]), 0, 1))
        else:
            left = np.clip((z - centers[k - 1]) / (c - centers[k - 1]), 0, 1)
            right = np.clip(1 - (z - c) / (centers[k + 1] - c), 0, 1)
            out[:, k] = np.where(z < c, left, right)
    return out


coords = np.array([v.co[:] for v in mesh.data.vertices], dtype=np.float32)
X, Y, Z = coords[:, 0], coords[:, 1], coords[:, 2]
AX = np.abs(X)
is_left = X >= 0

# torso chain: hips -> spine -> chest -> neck -> head
torso_names = ["hips", "spine", "chest", "neck", "head"]
torso_hat = hat(Z, [0.30, 0.41, 0.50, 0.57, 0.63])
# arm chain along |x|
arm_names = ["shoulder", "upper_arm", "forearm", "hand"]
arm_hat = hat(AX, [0.115, 0.205, 0.33, 0.40])
# leg chain along z
leg_names = ["thigh", "shin", "foot"]
leg_hat = hat(-Z, [-0.175, -0.105, -0.03])        # z centres: 0.175 thigh, 0.105 shin, 0.03 foot

w_head = smoothstep((Z - 0.565) / 0.065)
w_arm = smoothstep((AX - 0.112) / 0.045) * smoothstep((Z - 0.355) / 0.035) * (1.0 - smoothstep((Z - 0.50) / 0.03)) * (1 - w_head)
w_leg = 1 - smoothstep((Z - 0.165) / 0.06)
rigid_shoe = 1.0 - smoothstep((Z - 0.085) / 0.035)   # sneaker is rigid on the foot bone
w_leg = w_leg * (1 - w_arm) * (1 - w_head)
w_torso = np.clip(1 - w_head - w_arm - w_leg, 0, 1)

weights = {}
for k, name in enumerate(torso_names):
    weights[name] = torso_hat[:, k] * w_torso
weights["head"] = weights["head"] + w_head
for k, name in enumerate(arm_names):
    weights[name + ".L"] = arm_hat[:, k] * w_arm * is_left
    weights[name + ".R"] = arm_hat[:, k] * w_arm * (~is_left)
# blend left/right across the crotch seam so the inner thighs do not tear apart
leg_l = smoothstep((X + 0.035) / 0.07)
for k, name in enumerate(leg_names):
    weights[name + ".L"] = leg_hat[:, k] * w_leg * leg_l
    weights[name + ".R"] = leg_hat[:, k] * w_leg * (1.0 - leg_l)

# the shirt and the waistband stay on the hips: legs only start below z ~0.22

for side, share in (("L", leg_l), ("R", 1.0 - leg_l)):
    extra = rigid_shoe * w_leg * share
    weights[f"foot.{side}"] = weights[f"foot.{side}"] + extra
    for nm in (f"thigh.{side}", f"shin.{side}"):
        weights[nm] = weights[nm] * (1.0 - rigid_shoe)

for g in list(mesh.vertex_groups):
    mesh.vertex_groups.remove(g)
groups = {name: mesh.vertex_groups.new(name=name) for name in BONES}

names = list(weights.keys())
matrix = np.stack([weights[n] for n in names], axis=1)
# keep the four strongest influences per vertex and normalise to 1
order = np.argsort(-matrix, axis=1)[:, :4]
for vi in range(len(coords)):
    idx = order[vi]
    vals = matrix[vi, idx]
    vals = vals / max(1e-8, vals.sum())
    for k, j in enumerate(idx):
        if vals[k] > 0.004:
            groups[names[j]].add([vi], float(vals[k]), "REPLACE")

mod = mesh.modifiers.new("Armature", "ARMATURE")
mod.object = rig
mesh.parent = rig

used = {}
for v in mesh.data.vertices:
    for g in v.groups:
        if g.weight > 0.01:
            used[g.group] = used.get(g.group, 0) + 1
empty = [g.name for g in mesh.vertex_groups if used.get(g.index, 0) == 0]
print("weighted groups", len(used), "of", len(mesh.vertex_groups), "empty:", empty)

# --------------------------------------------------------------- test pose
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="POSE")
from mathutils import Quaternion


def turn(name, rx=0.0, ry=0.0, rz=0.0):
    """Rotate a bone by armature-space angles (degrees): X = pitch, Y = roll, Z = yaw."""
    pb = rig.pose.bones[name]
    rest = arm.bones[name].matrix_local.to_3x3()
    world = (Quaternion((1, 0, 0), math.radians(rx))
             @ Quaternion((0, 1, 0), math.radians(ry))
             @ Quaternion((0, 0, 1), math.radians(rz)))
    local = rest.inverted() @ world.to_matrix() @ rest
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = local.to_quaternion()


turn("upper_arm.L", ry=68)
turn("upper_arm.R", ry=-68)
turn("forearm.L", ry=10)
turn("forearm.R", ry=-10)
turn("head", rz=22, rx=6)
turn("thigh.L", rx=-32)
turn("shin.L", rx=42)
bpy.ops.object.mode_set(mode="OBJECT")
bpy.context.view_layer.update()

# ------------------------------------------------------------------- render
world = bpy.data.worlds.new("World")
bpy.context.scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.16, 0.16, 0.165, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
floor = bpy.context.active_object
fm = bpy.data.materials.new("Floor")
fm.use_nodes = True
fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.32, 0.32, 0.33, 1)
floor.data.materials.append(fm)


def add_area(name, loc, power, size):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.size = size
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 0.55)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


add_area("Key", (-1.6, -1.8, 1.9), 160, 2.0)
add_area("Fill", (1.9, -1.5, 0.9), 55, 2.5)
add_area("Rim", (0.7, 1.9, 1.7), 110, 1.5)

cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 85
cam = bpy.data.objects.new("Cam", cam_data)
bpy.context.scene.collection.objects.link(cam)
bpy.context.scene.camera = cam
scene = bpy.context.scene
for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
    try:
        scene.render.engine = engine
        break
    except TypeError:
        continue
scene.render.resolution_x, scene.render.resolution_y = 640, 860
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "AgX"

for name, angle in (("rig_test_front", 0), ("rig_test_three_quarter", -35)):
    theta = math.radians(angle)
    cam.location = (2.75 * math.sin(theta), -2.75 * math.cos(theta), 0.5)
    cam.rotation_euler = (Vector((0, 0, 0.5)) - Vector(cam.location)).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(RENDERS, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", name)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, "mascot_rig.blend"))
print("saved")
