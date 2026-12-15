"""Stage 2 — head and face.

Approach: fusing overlapping volumes with a voxel remesh gives an organic skull
instead of a stack of spheres. Facial features are then pushed in/out with a
distance falloff (no boolean booleans, topology stays clean) and every feature is
placed by raycasting the real surface, so nothing floats.

Run:  blender -b -P scripts/02_head.py
Out:  scenes/chibi_head.blend, renders/head_{front,three_quarter,side}.png,
      renders/body_{front,three_quarter}.png
"""
import math
import os

import bmesh
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RENDERS = os.path.join(ROOT, "renders")
SCENES = os.path.join(ROOT, "scenes")

HEAD_CENTER = Vector((0.0, 0.0, 0.805))
VOXEL = 0.0055

bpy.ops.wm.open_mainfile(filepath=os.path.join(SCENES, "chibi_blockout.blend"))

# --------------------------------------------------------------- clear old head
OLD_PREFIXES = ("Head", "Jaw", "Ear.", "Eye.", "Brow.", "Nose", "Mouth", "Hair")
for obj in list(bpy.data.objects):
    if obj.name.startswith(OLD_PREFIXES):
        bpy.data.objects.remove(obj, do_unlink=True)


def make_material(name, rgb, roughness=0.5, subsurface=0.0):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    node = mat.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = (*rgb, 1.0)
    node.inputs["Roughness"].default_value = roughness
    if subsurface:
        for key in ("Subsurface Weight", "Subsurface"):
            if key in node.inputs:
                node.inputs[key].default_value = subsurface
                break
    mat.diffuse_color = (*rgb, 1.0)
    return mat


skin = make_material("Skin", (0.68, 0.40, 0.25), roughness=0.5, subsurface=0.12)
hair = make_material("Hair", (0.30, 0.16, 0.075), roughness=0.4)
eye_mat = make_material("Eye", (0.006, 0.006, 0.008), roughness=0.08)
mouth_mat = make_material("Mouth", (0.18, 0.055, 0.05), roughness=0.6)


def add_sphere(name, loc, radius, scale=(1, 1, 1), segments=32, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings,
                                         radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return obj


# ------------------------------------------------------------------ skull mass
# each piece is a volume of the face: cranium, cheeks, jaw, chin, brow, nose
parts = [
    add_sphere("p_cranium", HEAD_CENTER, 0.190, (1.00, 0.95, 1.02)),
    add_sphere("p_jaw", (0, -0.012, 0.702), 0.120, (1.03, 0.95, 0.82)),
    add_sphere("p_chin", (0, -0.088, 0.668), 0.044, (1.15, 0.88, 0.85)),
    add_sphere("p_brow", (0, -0.140, 0.780), 0.050, (1.65, 0.75, 0.55)),
    add_sphere("p_nose", (0, -0.158, 0.690), 0.022, (1.30, 0.90, 0.85)),
]
parts.append(add_sphere("p_cheek.L", (0.094, -0.070, 0.712), 0.078, (1.02, 0.90, 0.96)))
parts.append(add_sphere("p_cheek.R", (-0.094, -0.070, 0.712), 0.078, (1.02, 0.90, 0.96)))

bpy.ops.object.select_all(action="DESELECT")
for part in parts:
    part.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
head = bpy.context.active_object
head.name = "Head"

# voxel remesh melts the overlapping volumes into one skin, then a light smooth
remesh = head.modifiers.new("Remesh", "REMESH")
remesh.mode = "VOXEL"
remesh.voxel_size = VOXEL
remesh.use_smooth_shade = True
smooth = head.modifiers.new("Smooth", "SMOOTH")
smooth.factor = 0.45
smooth.iterations = 6
bpy.ops.object.convert(target="MESH")          # bakes the stack
head = bpy.context.active_object
head.data.materials.append(skin)
print(f"head: {len(head.data.vertices)} verts after remesh")

bpy.context.view_layer.update()


# ------------------------------------------------------------- shape operations
def push(center, radius, amount, falloff=2.0, direction=None):
    """Move vertices inside a spherical region along `direction` (default: inward to head center)."""
    if direction is None:
        direction = (HEAD_CENTER - Vector(center)).normalized()
    direction = Vector(direction).normalized()
    center = Vector(center)
    mesh = head.data
    hit = 0
    for vert in mesh.vertices:
        dist = (vert.co - center).length
        if dist < radius:
            weight = (1.0 - dist / radius) ** falloff
            vert.co += direction * (amount * weight)
            hit += 1
    return hit


def surface(x, z, offset=0.0):
    """Raycast the front of the face from -Y: returns a point on the actual surface."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    hit, loc, normal, _index, _obj, _mat = bpy.context.scene.ray_cast(
        depsgraph, Vector((x, -0.8, z)), Vector((0, 1, 0))
    )
    if not hit:
        raise RuntimeError(f"no surface hit at x={x} z={z}")
    return loc + normal * offset


# eye sockets: wide shallow dishes so the lenses sit in the face, not on it
EYE_X = 0.073
EYE_Z = 0.727
for side in (-1, 1):
    push(surface(side * EYE_X, EYE_Z), 0.078, 0.013, falloff=1.7, direction=(0, 1, 0))

# smile groove: a chain of shallow dents along an upward arc
for t in range(-4, 5):
    u = t / 4.0
    x = 0.021 * u
    z = 0.657 + 0.009 * (u * u)
    push(surface(x, z), 0.015, 0.0028, falloff=1.4, direction=(0, 1, 0))

# nostrils and philtrum: barely there, just enough to catch light
for side in (-1, 1):
    push(surface(side * 0.011, 0.679), 0.010, 0.003, falloff=1.5, direction=(0, 1, 0))
# corner-of-mouth dimples
for side in (-1, 1):
    push(surface(side * 0.026, 0.664), 0.012, 0.003, falloff=1.5, direction=(0, 1, 0))

head.data.update()

# ------------------------------------------------------------------------ eyes
for side in (-1, 1):
    tag = "L" if side > 0 else "R"
    socket = surface(side * EYE_X, EYE_Z)
    lens = add_sphere(f"Eye.{tag}", socket + Vector((0, 0.014, 0)), 0.0525,
                      (1.0, 0.55, 1.02), segments=48, rings=24)
    lens.data.materials.append(eye_mat)
    bpy.ops.object.shade_smooth()

# ------------------------------------------------------------------------ ears
for side in (-1, 1):
    tag = "L" if side > 0 else "R"
    ear = add_sphere(f"Ear.{tag}", (side * 0.186, 0.004, 0.750), 0.058,
                     (0.30, 1.05, 1.18), segments=32, rings=16)
    # inner ear dish
    bm = bmesh.new()
    bm.from_mesh(ear.data)
    center_local = ear.matrix_world.inverted() @ Vector((side * 0.206, 0.000, 0.752))
    for vert in bm.verts:
        dist = (vert.co - center_local).length
        if dist < 0.034:
            vert.co += Vector((side * 0.011, 0, 0)) * ((1 - dist / 0.034) ** 1.5)
    bm.to_mesh(ear.data)
    bm.free()
    ear.data.materials.append(skin)
    bpy.ops.object.shade_smooth()

# -------------------------------------------------------------------- eyebrows
def brow(side):
    """Tapered arc that follows the brow ridge."""
    tag = "L" if side > 0 else "R"
    curve = bpy.data.curves.new(f"Brow.{tag}", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 0.0062
    curve.bevel_resolution = 4
    spline = curve.splines.new("BEZIER")
    xs = (-0.044, -0.020, 0.004, 0.026, 0.042)
    zs = (0.766, 0.774, 0.776, 0.772, 0.764)
    radii = (0.35, 0.95, 1.0, 0.85, 0.30)
    spline.bezier_points.add(len(xs) - 1)
    for i, point in enumerate(spline.bezier_points):
        point.co = surface(side * (EYE_X + xs[i]) - side * 0.004, zs[i], offset=0.003)
        point.handle_left_type = "AUTO"
        point.handle_right_type = "AUTO"
        point.radius = radii[i]
    obj = bpy.data.objects.new(f"Brow.{tag}", curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    obj.data.materials.append(hair)
    bpy.ops.object.shade_smooth()
    return obj


brow(1)
brow(-1)


def mouth():
    curve = bpy.data.curves.new("Mouth", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 0.0026
    curve.bevel_resolution = 3
    spline = curve.splines.new("BEZIER")
    us = (-1.0, -0.55, 0.0, 0.55, 1.0)
    spline.bezier_points.add(len(us) - 1)
    for i, u in enumerate(us):
        x = 0.026 * u
        z = 0.658 + 0.008 * (u * u)
        point = spline.bezier_points[i]
        point.co = surface(x, z, offset=0.0012)
        point.handle_left_type = "AUTO"
        point.handle_right_type = "AUTO"
        point.radius = (1.0 - 0.55 * u * u)
    obj = bpy.data.objects.new("Mouth", curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    obj.data.materials.append(mouth_mat)
    bpy.ops.object.shade_smooth()
    return obj


mouth()

# ------------------------------------------------------------------------- hair
# a shell grown from the finished skull, so it fits the head exactly
hair_shell = head.copy()
hair_shell.data = head.data.copy()
hair_shell.name = "HairCap"
hair_shell.data.name = "HairCap"
bpy.context.scene.collection.objects.link(hair_shell)
hair_shell.data.materials.clear()
hair_shell.data.materials.append(hair)

# puff it out 6% from the skull centre, then give it thickness
local_center = hair_shell.matrix_world.inverted() @ HEAD_CENTER
for vert in hair_shell.data.vertices:
    vert.co = local_center + (vert.co - local_center) * 1.032

shell = hair_shell.modifiers.new("Solidify", "SOLIDIFY")
shell.thickness = 0.009
shell.offset = 1.0

bm = bmesh.new()
bm.from_mesh(hair_shell.data)
p1 = Vector((0, -0.185, 0.818))
p2 = Vector((0, 0.200, 0.705))
direction = p2 - p1
normal = Vector((0.0, -direction.z, direction.y)).normalized()
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                       plane_co=hair_shell.matrix_world.inverted() @ p1,
                       plane_no=normal, clear_inner=True)
bm.to_mesh(hair_shell.data)
bm.free()
bpy.context.view_layer.objects.active = hair_shell
bpy.ops.object.shade_smooth()

# -------------------------------------------------------------------- rendering
scene = bpy.context.scene
cam = bpy.data.objects["Cam"]


def shot(name, target, distance, height, lens=85, angle_deg=0.0, resolution=(760, 900)):
    scene.render.resolution_x, scene.render.resolution_y = resolution
    cam.data.lens = lens
    theta = math.radians(angle_deg)
    cam.location = (target[0] + distance * math.sin(theta),
                    target[1] - distance * math.cos(theta),
                    height)
    cam.rotation_euler = (Vector(target) - Vector(cam.location)).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(RENDERS, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", name)


shot("head_front", (0, 0, 0.80), 1.95, 0.80, lens=135, resolution=(760, 820))
shot("head_three_quarter", (0, 0, 0.80), 1.95, 0.82, lens=135, angle_deg=-35, resolution=(760, 820))
shot("head_side", (0, 0, 0.80), 1.95, 0.80, lens=135, angle_deg=-90, resolution=(760, 820))
shot("body_front", (0, 0, 0.50), 2.75, 0.50, resolution=(640, 860))
shot("body_three_quarter", (0, 0, 0.50), 2.75, 0.52, angle_deg=-35, resolution=(640, 860))

print("head tris:", sum(len(p.vertices) - 2 for p in head.data.polygons))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, "chibi_head.blend"))
print("saved", os.path.join(SCENES, "chibi_head.blend"))
