"""Make the Hunyuan 3.1 mascot web-ready: decimate, shrink textures, export GLB.

Run:  blender -b -P scripts/12_optimize_hunyuan.py
Out:  exports/mascot_web.glb, renders/web_{front,three_quarter,back}.png
"""
import math
import os

import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "exports", "hunyuan_raw.glb")
RENDERS = os.path.join(ROOT, "renders")

import sys
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
TARGET_TRIS = int(argv[0]) if len(argv) > 0 else 70_000
TEXTURE_SIZE = int(argv[1]) if len(argv) > 1 else 1024
IMAGE_FORMAT = argv[2] if len(argv) > 2 else "JPEG"
TAG = argv[3] if len(argv) > 3 else "web"
OUT_GLB = os.path.join(ROOT, "exports", f"mascot_{TAG}.glb")

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
obj = meshes[0]
bpy.context.view_layer.objects.active = obj
obj.select_set(True)

# ---------------------------------------------------------------- normalise size
bpy.context.view_layer.update()
corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
low = min(c.z for c in corners)
high = max(c.z for c in corners)
scale = 1.0 / (high - low)
obj.scale = (obj.scale[0] * scale, obj.scale[1] * scale, obj.scale[2] * scale)
obj.location.z -= low * scale
obj.location.x = 0
obj.location.y = 0
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

before = sum(len(p.vertices) - 2 for p in obj.data.polygons)
ratio = TARGET_TRIS / before
dec = obj.modifiers.new("Decimate", "DECIMATE")
dec.decimate_type = "COLLAPSE"
dec.ratio = ratio
dec.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier=dec.name)
after = sum(len(p.vertices) - 2 for p in obj.data.polygons)
print(f"tris {before} -> {after}")

# ------------------------------------------------------------ shrink textures
for img in bpy.data.images:
    if img.size[0] > TEXTURE_SIZE:
        img.scale(TEXTURE_SIZE, TEXTURE_SIZE)
        img.pack()
        print("resized", img.name, "->", tuple(img.size))

# ------------------------------------------------------------------- export GLB
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_image_format=IMAGE_FORMAT,
    export_jpeg_quality=92,
    export_image_quality=92,
    export_yup=True,
)
print("exported", OUT_GLB, round(os.path.getsize(OUT_GLB) / 1e6, 2), "MB")

# ------------------------------------------------------------ verification renders
world = bpy.data.worlds.new("World")
bpy.context.scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.16, 0.16, 0.165, 1)
bg.inputs["Strength"].default_value = 0.6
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
try:
    scene.view_settings.view_transform = "AgX"
except TypeError:
    pass

target = Vector((0, 0, 0.5))
for name, angle in (("front", 0), ("three_quarter", -35), ("back", 180)):
    theta = math.radians(angle)
    cam.location = (2.75 * math.sin(theta), -2.75 * math.cos(theta), 0.5)
    cam.rotation_euler = (target - Vector(cam.location)).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(RENDERS, f"{TAG}_{name}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", name)
