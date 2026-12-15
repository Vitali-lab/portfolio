"""Import an AI-generated GLB into a clean scene and render a turnaround.

Run:  blender -b -P scripts/04_import_ai.py -- exports/ai_instantmesh.glb
Out:  renders/ai_{front,three_quarter,side}.png, scenes/ai_import.blend
"""
import math
import os
import sys

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RENDERS = os.path.join(ROOT, "renders")
SCENES = os.path.join(ROOT, "scenes")

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
glb = argv[0] if argv else os.path.join(ROOT, "exports", "ai_instantmesh.glb")
glb = os.path.abspath(glb)
tag = os.path.splitext(os.path.basename(glb))[0]

# ------------------------------------------------------------------ clean scene
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
imported = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not imported:
    raise SystemExit("no meshes in the glb")

# ------------------------------------------------------------- fit to 1 metre tall
bpy.context.view_layer.update()
lowest = min((o.matrix_world @ Vector(c)).z for o in imported for c in o.bound_box)
highest = max((o.matrix_world @ Vector(c)).z for o in imported for c in o.bound_box)
height = highest - lowest
scale = 1.0 / height if height else 1.0
for obj in imported:
    obj.scale = (obj.scale[0] * scale, obj.scale[1] * scale, obj.scale[2] * scale)
    obj.location.z -= lowest * scale

bpy.context.view_layer.update()
tris = 0
for obj in imported:
    obj.data.calc_loop_triangles()
    tris += len(obj.data.loop_triangles)
print(f"imported {len(imported)} meshes, {tris} tris, {len(bpy.data.images)} images")
for img in bpy.data.images:
    print(f"  image {img.name}: {img.size[0]}x{img.size[1]} packed={bool(img.packed_file)}")

# --------------------------------------------------------------------- lighting
world = bpy.data.worlds.new("World")
bpy.context.scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.16, 0.16, 0.165, 1)
bg.inputs["Strength"].default_value = 0.6

bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
floor = bpy.context.active_object
floor_mat = bpy.data.materials.new("Floor")
floor_mat.use_nodes = True
floor_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.32, 0.32, 0.33, 1)
floor.data.materials.append(floor_mat)


def add_area(name, loc, power, size):
    data = bpy.data.lights.new(name, type="AREA")
    data.energy = power
    data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = (Vector((0, 0, 0.55)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


add_area("Key", (-1.6, -1.8, 1.9), 160, 2.0)
add_area("Fill", (1.9, -1.5, 0.9), 55, 2.5)
add_area("Rim", (0.7, 1.9, 1.7), 110, 1.5)

# ----------------------------------------------------------------------- camera
cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 85
cam = bpy.data.objects.new("Cam", cam_data)
bpy.context.scene.collection.objects.link(cam)
bpy.context.scene.camera = cam

scene = bpy.context.scene
for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
    try:
        scene.render.engine = engine
        break
    except TypeError:
        continue
scene.render.resolution_x = 640
scene.render.resolution_y = 860
scene.render.image_settings.file_format = "PNG"
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass

target = Vector((0, 0, 0.5))
dist = 2.75
for name, angle in (("front", 0), ("three_quarter", -35), ("side", -90), ("back", 180)):
    theta = math.radians(angle)
    cam.location = (target.x + dist * math.sin(theta), target.y - dist * math.cos(theta), 0.5)
    cam.rotation_euler = (target - Vector(cam.location)).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(RENDERS, f"{tag}_{name}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", name)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, "ai_import.blend"))
print("saved", os.path.join(SCENES, "ai_import.blend"))
