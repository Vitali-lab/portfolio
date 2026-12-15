"""Head v2 — a parametric head with clean quad topology.

Instead of fusing blobs and voxel-remeshing them (which gave lumps), the skull
is one UV-sphere whose radius is a smooth function of the direction: cheeks,
jaw, chin, brow, eye sockets and nose are Gaussian bumps on that function.

Run:  blender -b -P scripts/10_head.py
Out:  scenes/chibi_head_v2.blend, renders/h2_{front,three_quarter,side}.png
"""
import math
import os

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RENDERS = os.path.join(ROOT, "renders")
SCENES = os.path.join(ROOT, "scenes")

HEAD_CENTER = Vector((0.0, 0.0, 0.805))
RX, RY, RZ = 0.186, 0.176, 0.196

# ------------------------------------------------------------------ clean scene
bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name, rgb, roughness=0.5, subsurface=0.0, specular=0.5):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if subsurface:
        for key in ("Subsurface Weight", "Subsurface"):
            if key in bsdf.inputs:
                bsdf.inputs[key].default_value = subsurface
                break
    mat.diffuse_color = (*rgb, 1.0)
    return mat


skin = make_material("Skin", (0.78, 0.41, 0.22), roughness=0.46, subsurface=0.10)
eye_mat = make_material("Eye", (0.008, 0.008, 0.01), roughness=0.06, specular=0.8)
hair = make_material("Hair", (0.30, 0.16, 0.075), roughness=0.42)
mouth_mat = make_material("Mouth", (0.24, 0.085, 0.07), roughness=0.6)


def bump(d, direction, sigma, amp):
    """Smooth radial bump centred on a unit direction."""
    target = Vector(direction).normalized()
    cosang = max(-1.0, min(1.0, d.dot(target)))
    ang = math.acos(cosang)
    return amp * math.exp(-((ang / sigma) ** 2))


# ------------------------------------------------------------------ head shape
def head_point(d):
    """d: unit direction on the sphere -> point on the skull surface."""
    r = 1.0
    # cheeks: full, low and to the sides
    r += bump(d, (0.50, -0.52, -0.30), 0.42, 0.075)
    r += bump(d, (-0.50, -0.52, -0.30), 42 * math.pi / 180, 0.075)
    # jaw corners give the face its wide chibi base
    r += bump(d, (0.68, -0.10, -0.48), 0.45, 0.060)
    r += bump(d, (-0.68, -0.10, -0.48), 0.45, 0.060)
    # chin
    r += bump(d, (0.0, -0.42, -0.88), 0.30, 0.035)
    # brow ridge
    r += bump(d, (0.0, -0.72, 0.30), 0.34, 0.022)
    # occiput
    r += bump(d, (0.0, 0.72, 0.15), 0.60, 0.035)
    # eye sockets
    r -= bump(d, (0.40, -0.78, 0.04), 0.32, 0.085)
    r -= bump(d, (-0.40, -0.78, 0.04), 0.32, 0.085)
    # nose
    r += bump(d, (0.0, -0.93, -0.10), 0.085, 0.050)
    # smile hollow under the nose
    r -= bump(d, (0.0, -0.82, -0.42), 0.10, 0.014)

    p = Vector((d.x * RX * r, d.y * RY * r, d.z * RZ * r))
    if d.y < 0:                      # flatten the face plane a little
        p.y *= 0.94
    return HEAD_CENTER + p


bpy.ops.mesh.primitive_uv_sphere_add(segments=72, ring_count=48, radius=1.0, location=(0, 0, 0))
head = bpy.context.active_object
head.name = "Head"
for vert in head.data.vertices:
    vert.co = head_point(vert.co.normalized())
head.data.update()
for poly in head.data.polygons:
    poly.use_smooth = True
head.data.materials.append(skin)

# -------------------------------------------------------------- face features
EYE_X, EYE_Z = 0.072, 0.728


def surface(x, z):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    hit, loc, normal, _i, _o, _m = bpy.context.scene.ray_cast(
        depsgraph, Vector((x, -0.9, z)), Vector((0, 1, 0)))
    if not hit:
        raise RuntimeError(f"no hit at {x} {z}")
    return loc, normal


bpy.context.view_layer.update()

for side in (-1, 1):
    tag = "L" if side > 0 else "R"
    hit, _normal = surface(side * EYE_X, EYE_Z)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.0485,
                                         location=(side * EYE_X, hit.y + 0.026, EYE_Z))
    eye = bpy.context.active_object
    eye.name = f"Eye.{tag}"
    eye.scale = (1.0, 0.56, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for poly in eye.data.polygons:
        poly.use_smooth = True
    eye.data.materials.append(eye_mat)

# ears
for side in (-1, 1):
    tag = "L" if side > 0 else "R"
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.047,
                                         location=(side * 0.181, 0.006, 0.746))
    ear = bpy.context.active_object
    ear.name = f"Ear.{tag}"
    ear.scale = (0.30, 0.95, 1.12)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for vert in ear.data.vertices:
        # dish the outer face so it reads as an ear, not a coin
        local = vert.co
        d = (local - Vector((side * 0.010, 0, 0))).length
        if d < 0.036:
            local.x += side * 0.012 * (1 - d / 0.036) ** 1.6
    ear.data.update()
    for poly in ear.data.polygons:
        poly.use_smooth = True
    ear.data.materials.append(skin)

# eyebrows: tapered arcs sitting on the brow ridge
for side in (-1, 1):
    tag = "L" if side > 0 else "R"
    curve = bpy.data.curves.new(f"Brow.{tag}", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 0.0076
    curve.bevel_resolution = 4
    curve.use_fill_caps = True
    spline = curve.splines.new("BEZIER")
    xs = (-0.044, -0.020, 0.004, 0.026, 0.042)
    zs = (0.765, 0.771, 0.773, 0.771, 0.765)
    radii = (0.42, 0.92, 1.0, 0.90, 0.40)
    spline.bezier_points.add(len(xs) - 1)
    for i, point in enumerate(spline.bezier_points):
        hit, _n = surface(side * (EYE_X + xs[i]) - side * 0.004, zs[i])
        point.co = hit + Vector((0, -0.003, 0))
        point.handle_left_type = "AUTO"
        point.handle_right_type = "AUTO"
        point.radius = radii[i]
    obj = bpy.data.objects.new(f"Brow.{tag}", curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(hair)

# mouth: thin smile line following the surface
curve = bpy.data.curves.new("Mouth", "CURVE")
curve.dimensions = "3D"
curve.bevel_depth = 0.0028
curve.bevel_resolution = 3
curve.use_fill_caps = True
spline = curve.splines.new("BEZIER")
us = (-1.0, -0.55, 0.0, 0.55, 1.0)
spline.bezier_points.add(len(us) - 1)
for i, u in enumerate(us):
    x = 0.031 * u
    z = 0.662 + 0.010 * (u * u)
    hit, _n = surface(x, z)
    point = spline.bezier_points[i]
    point.co = hit + Vector((0, -0.001, 0))
    point.handle_left_type = "AUTO"
    point.handle_right_type = "AUTO"
    point.radius = 1.0 - 0.5 * u * u
mouth = bpy.data.objects.new("Mouth", curve)
bpy.context.scene.collection.objects.link(mouth)
bpy.context.view_layer.objects.active = mouth
mouth.select_set(True)
bpy.ops.object.convert(target="MESH")
mouth = bpy.context.active_object
mouth.data.materials.append(mouth_mat)


# ------------------------------------------------------------------------ hair
# clay-style locks: tapered curves laid on the scalp along a flow field
HAIR_R = 1.045          # how far the locks sit above the skull


def hair_point(theta, phi, lift=0.0):
    """theta: azimuth (0 = front, +-pi = back), phi: elevation (pi/2 = crown)."""
    d = Vector((math.sin(theta) * math.cos(phi), -math.cos(theta) * math.cos(phi), math.sin(phi)))
    p = head_point(d.normalized())
    return HEAD_CENTER + (p - HEAD_CENTER) * (HAIR_R + lift)


def hairline(theta):
    """Lowest elevation a lock may start at: high on the forehead, low at the nape."""
    front = math.cos(theta)                 # 1 at the face, -1 at the back
    return 0.30 * max(front, 0.0) + 0.02 * min(front, 0.0) - 0.34 * max(-front, 0.0)


def make_lock(name, theta0, phi0, dtheta, dphi, thickness, curl):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = thickness
    curve.bevel_resolution = 3
    curve.use_fill_caps = True
    spline = curve.splines.new("BEZIER")
    steps = [0.0, 0.38, 0.72, 1.0]
    radii = [0.75, 1.0, 0.80, 0.30]
    lifts = [0.0, 0.008, 0.012, 0.016 + curl * 0.4]
    spline.bezier_points.add(len(steps) - 1)
    for i, t in enumerate(steps):
        theta = theta0 + dtheta * t
        phi = phi0 + dphi * t
        point = spline.bezier_points[i]
        point.co = hair_point(theta, phi, lifts[i])
        point.handle_left_type = "AUTO"
        point.handle_right_type = "AUTO"
        point.radius = radii[i]
    obj = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(hair)
    return obj


import random
rng = random.Random(7)
count = 0
rows = [0.08, 0.24, 0.42, 0.62, 0.84, 1.08, 1.30]
for row_index, row in enumerate(rows):
    n = 7 + row_index * 2
    for k in range(n):
        theta = -math.pi + (k + (0.5 if row_index % 2 else 0.0)) * (2 * math.pi / n)
        theta += rng.uniform(-0.08, 0.08)
        boundary = hairline(theta)
        phi = boundary + row * (math.pi / 2 - boundary) + rng.uniform(-0.03, 0.03)
        phi = min(phi, math.pi / 2 - 0.04)
        # flow: away from the parting down the middle, downward to the hairline
        side = 1 if math.sin(theta) >= 0 else -1
        dtheta = side * rng.uniform(0.10, 0.26)
        dphi = -rng.uniform(0.42, 0.58)
        thickness = rng.uniform(0.026, 0.034)
        curl = rng.uniform(-0.04, 0.04)
        make_lock(f"Lock_{count:03d}", theta, phi, dtheta, dphi, thickness, curl)
        count += 1
print("hair locks", count)

# crown cap: closes the parting so no scalp shows between the top locks
bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, radius=1.0, location=(0, 0, 0))
cap = bpy.context.active_object
cap.name = "HairCap"
for vert in cap.data.vertices:
    d = vert.co.normalized()
    p = head_point(d)
    theta = math.atan2(d.x, -d.y)
    phi = math.asin(max(-1.0, min(1.0, d.z)))
    lift = 0.012 if phi > hairline(theta) + 0.03 else -0.08
    vert.co = HEAD_CENTER + (p - HEAD_CENTER) * (1.0 + lift)
cap.data.update()
for poly in cap.data.polygons:
    poly.use_smooth = True
cap.data.materials.append(hair)

# ------------------------------------------------------------------ scene setup
world = bpy.data.worlds.new("World")
bpy.context.scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.16, 0.16, 0.165, 1)
bg.inputs["Strength"].default_value = 0.6


def add_area(name, loc, power, size):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = (Vector((0, 0, 0.8)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


add_area("Key", (-1.2, -1.6, 1.9), 110, 1.6)
add_area("Fill", (1.6, -1.2, 1.2), 35, 2.2)
add_area("Rim", (0.6, 1.6, 1.7), 80, 1.4)

cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 135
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
scene.render.resolution_x, scene.render.resolution_y = 760, 760
scene.render.image_settings.file_format = "PNG"
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass


def shot(name, angle_deg, target=(0, 0, 0.80), distance=1.95):
    theta = math.radians(angle_deg)
    cam.location = (target[0] + distance * math.sin(theta),
                    target[1] - distance * math.cos(theta), target[2] + 0.04)
    cam.rotation_euler = (Vector(target) - Vector(cam.location)).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(RENDERS, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", name)


shot("h2_front", 0)
shot("h2_three_quarter", -35)
shot("h2_side", -90)

# ------------------------------------------------------------------ self-check
zmin = min((head.matrix_world @ v.co).z for v in head.data.vertices)
zmax = max((head.matrix_world @ v.co).z for v in head.data.vertices)
xmax = max((head.matrix_world @ v.co).x for v in head.data.vertices)
print(f"head height {zmax - zmin:.3f}, width {2 * xmax:.3f}, quads {len(head.data.polygons)}")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, "chibi_head_v2.blend"))
print("saved")
