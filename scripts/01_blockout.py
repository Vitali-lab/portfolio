"""Stage 1 — blockout of the chibi mascot (v2).

Proportions measured from the reference sheet:
  shoes 0.00-0.09 | pants 0.09-0.32 | shirt 0.32-0.61 | head 0.61-1.00
Run:  blender -b -P scripts/01_blockout.py
Out:  renders/blockout_{front,three_quarter,side,back}.png, scenes/chibi_blockout.blend
Front of the character faces -Y.
"""
import math
import os

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RENDERS = os.path.join(ROOT, "renders")
SCENES = os.path.join(ROOT, "scenes")
for folder in (RENDERS, SCENES):
    os.makedirs(folder, exist_ok=True)

H = 1.0
HEAD_Z = 0.805          # head center
HEAD_R = 0.195          # head radius -> 0.39 tall, 2.5 heads per body


# ------------------------------------------------------------------- helpers
def reset_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras):
        for datablock in list(block):
            if datablock.users == 0:
                block.remove(datablock)


def make_material(name, rgb, roughness=0.5, subsurface=0.0, metallic=0.0):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if subsurface:
        for key in ("Subsurface Weight", "Subsurface"):
            if key in bsdf.inputs:
                bsdf.inputs[key].default_value = subsurface
                break
    mat.diffuse_color = (*rgb, 1.0)
    return mat


def _finish(obj, mat, smooth=True, angle=40.0):
    if mat:
        obj.data.materials.append(mat)
    if not smooth:
        return obj
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    except (AttributeError, TypeError, RuntimeError):
        try:
            bpy.ops.object.shade_smooth()
        except RuntimeError:
            pass
    return obj


def sphere(name, loc, radius, mat=None, scale=(1, 1, 1), segments=32, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments, ring_count=rings, radius=radius, location=loc
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(obj, mat)


def cylinder(name, loc, radius, depth, mat=None, axis="Z", vertex_count=24):
    rotation = (0, 0, 0)
    if axis == "X":
        rotation = (0, math.radians(90), 0)
    elif axis == "Y":
        rotation = (math.radians(90), 0, 0)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertex_count, radius=radius, depth=depth, location=loc, rotation=rotation
    )
    obj = bpy.context.active_object
    obj.name = name
    return _finish(obj, mat)


def box(name, loc, size, mat=None, bevel=0.0, segments=3):
    """size = full X/Y/Z dimensions in metres."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size                      # base cube is 1x1x1
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(30)
    return _finish(obj, mat, smooth=bool(bevel))


def head_surface_y(z, radius=HEAD_R, center_z=HEAD_Z, y_scale=0.95, offset=0.0):
    """Y of the skull surface at height z on the face side (-Y). Lets features sit on the skin."""
    dz = min(abs(z - center_z), radius * 0.99)
    return -math.sqrt(radius ** 2 - dz ** 2) * y_scale + offset


def hair_cap(name, center, radius, mat, hairline_front, hairline_back, scale=(1.04, 1.0, 1.03)):
    """Skull shell trimmed by a slanted plane: high over the forehead, low at the nape."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=radius, location=center)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    p1 = Vector(hairline_front)
    p2 = Vector(hairline_back)
    direction = p2 - p1
    normal = Vector((0.0, -direction.z, direction.y)).normalized()   # points up and back

    import bmesh
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # clean straight hairline (deleting verts leaves a stair-stepped rim)
    local_co = obj.matrix_world.inverted() @ p1
    bmesh.ops.bisect_plane(
        bm,
        geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
        plane_co=local_co,
        plane_no=normal,
        clear_inner=True,
    )
    bm.to_mesh(obj.data)
    bm.free()

    shell = obj.modifiers.new("Solidify", "SOLIDIFY")
    shell.thickness = 0.014
    shell.offset = 0.0
    return _finish(obj, mat)


# ------------------------------------------------------------------ materials
reset_scene()

skin = make_material("Skin", (0.68, 0.40, 0.25), roughness=0.5, subsurface=0.12)
hair = make_material("Hair", (0.30, 0.16, 0.075), roughness=0.4)
shirt = make_material("Shirt", (0.022, 0.085, 0.058), roughness=0.7)
pants = make_material("Pants", (0.035, 0.035, 0.04), roughness=0.85)
shoe = make_material("Shoe", (0.82, 0.82, 0.82), roughness=0.45)
eye = make_material("Eye", (0.006, 0.006, 0.008), roughness=0.08)
ground = make_material("Ground", (0.30, 0.30, 0.31), roughness=0.9)

# ------------------------------------------------------------------- the body
# head: slightly narrower than deep is wrong for chibi -- keep near-spherical
sphere("Head", (0, 0, HEAD_Z), HEAD_R, skin, scale=(0.98, 0.95, 1.0))
sphere("Jaw", (0, -0.012, 0.705), 0.118, skin, scale=(1.0, 0.94, 0.82))

for side in (-1, 1):
    tag = "L" if side > 0 else "R"
    sphere(f"Ear.{tag}", (side * 0.188, 0.006, 0.752), 0.045, skin, scale=(0.42, 1.0, 1.12))
    sphere(f"Eye.{tag}", (side * 0.070, head_surface_y(0.722) + 0.030, 0.722), 0.0572, eye,
           scale=(1.0, 0.55, 1.05))
    box(f"Brow.{tag}", (side * 0.072, head_surface_y(0.782) + 0.003, 0.782),
        (0.05, 0.014, 0.013), hair, bevel=0.005)

sphere("Nose", (0, head_surface_y(0.686) + 0.002, 0.686), 0.018, skin, scale=(1.0, 0.6, 0.75))
box("Mouth", (0, head_surface_y(0.658) + 0.002, 0.658), (0.038, 0.010, 0.006),
    make_material("Mouth", (0.30, 0.12, 0.10), roughness=0.5), bevel=0.002)

# neck: hidden under the collar, just a connector
cylinder("Neck", (0, 0.004, 0.60), 0.052, 0.06, skin)

# torso / shirt
box("Torso", (0, 0, 0.462), (0.288, 0.198, 0.300), shirt, bevel=0.055)
for side in (-1, 1):
    tag = "L" if side > 0 else "R"
    sphere(f"Shoulder.{tag}", (side * 0.135, 0, 0.575), 0.055, shirt)
    # short sleeve over the upper arm
    cylinder(f"Sleeve.{tag}", (side * 0.148, 0, 0.535), 0.050, 0.10, shirt)
    cylinder(f"Arm.{tag}", (side * 0.152, 0.004, 0.435), 0.044, 0.17, skin)
    sphere(f"Hand.{tag}", (side * 0.146, 0.012, 0.350), 0.040, skin, scale=(1.0, 1.1, 1.2))

# hips / cargo pants
box("Hips", (0, 0, 0.295), (0.265, 0.185, 0.17), pants, bevel=0.05)
for side in (-1, 1):
    tag = "L" if side > 0 else "R"
    cylinder(f"Leg.{tag}", (side * 0.076, 0, 0.17), 0.062, 0.20, pants)
    box(f"Shoe.{tag}", (side * 0.076, -0.04, 0.047), (0.112, 0.235, 0.094), shoe, bevel=0.034)

# --------------------------------------------------------------- hair blockout
# real strands come in stage 3. The cap is a trimmed skull shell, so the hairline
# is a clean edge instead of two spheres grazing each other.
hair_cap("HairCap_blockout", (0, 0.008, HEAD_Z + 0.004), 0.203, hair,
         hairline_front=(0, -0.185, 0.818), hairline_back=(0, 0.20, 0.705),
         scale=(1.05, 1.06, 1.04))
# front sweep: clumps hanging over the hairline, not a beanie brim
for i, (x, y, z, r, sc) in enumerate((
    (-0.105, -0.150, 0.845, 0.070, (1.10, 0.95, 0.80)),
    (-0.020, -0.168, 0.838, 0.080, (1.15, 0.90, 0.85)),
    (0.075, -0.155, 0.852, 0.068, (1.05, 0.95, 0.85)),
    (0.135, -0.100, 0.870, 0.062, (0.90, 1.05, 0.90)),
)):
    sphere(f"HairFringe{i}_blockout", (x, y, z), r, hair, scale=sc, segments=32)

# ------------------------------------------------------------------- lighting
world = bpy.context.scene.world or bpy.data.worlds.new("World")
bpy.context.scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (0.16, 0.16, 0.165, 1.0)
bg.inputs["Strength"].default_value = 0.55

# backdrop
bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
floor = bpy.context.active_object
floor.name = "Floor"
floor.data.materials.append(ground)


def add_area(name, loc, power, size):
    light_data = bpy.data.lights.new(name, type="AREA")
    light_data.energy = power
    light_data.size = size
    obj = bpy.data.objects.new(name, light_data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = (Vector((0, 0, 0.55)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return obj


add_area("Key", (-1.6, -1.8, 1.9), 150, 2.0)
add_area("Fill", (1.9, -1.5, 0.9), 45, 2.5)
add_area("Rim", (0.7, 1.9, 1.7), 90, 1.5)

# --------------------------------------------------------------------- camera
cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 85
cam = bpy.data.objects.new("Cam", cam_data)
bpy.context.scene.collection.objects.link(cam)
bpy.context.scene.camera = cam

TARGET = Vector((0, 0, 0.50))
DIST = 2.75
VIEWS = {
    "front": (0.0, -1.0),
    "three_quarter": (-0.72, -0.86),
    "side": (-1.0, 0.0),
    "back": (0.0, 1.0),
}

# --------------------------------------------------------------------- render
scene = bpy.context.scene
for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
    try:
        scene.render.engine = engine
        break
    except TypeError:
        continue
if scene.render.engine.startswith("BLENDER_EEVEE"):
    try:
        scene.eevee.taa_render_samples = 48
    except AttributeError:
        pass
scene.render.resolution_x = 640
scene.render.resolution_y = 860
scene.render.image_settings.file_format = "PNG"
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass

for view, (dx, dy) in VIEWS.items():
    cam.location = (dx * DIST, dy * DIST, 0.50)
    cam.rotation_euler = (TARGET - Vector(cam.location)).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(RENDERS, f"blockout_{view}.png")
    bpy.ops.render.render(write_still=True)
    print(f"rendered {view}")

# ------------------------------------------------------------------ self-check
print("--- dimensions check ---")
for name in ("Head", "Torso", "Hips", "Shoe.L", "Eye.L"):
    obj = bpy.data.objects.get(name)
    if obj:
        dims = tuple(round(v, 3) for v in obj.dimensions)
        print(f"{name:10s} dims={dims} z={round(obj.location.z, 3)}")
head = bpy.data.objects["Head"]
print(f"head share of height: {round(head.dimensions.z / H, 3)} (target 0.39)")

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, "chibi_blockout.blend"))
print("saved", os.path.join(SCENES, "chibi_blockout.blend"))
