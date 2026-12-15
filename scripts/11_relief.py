"""Reference-driven relief: the T-pose render becomes a textured 3D relief.

color.png is the texture; depth.png (distance to the silhouette edge) pushes the
mesh along the view axis, so the figure has rounded volume and real shading but
stays pixel-identical to the reference from the front.

Run:  blender -b -P scripts/11_relief.py
Out:  scenes/mascot_relief.blend, renders/relief_{front,three_quarter,side}.png,
      exports/mascot_relief.glb
"""
import json
import math
import os

import bpy
import numpy as np
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAPS = os.path.join(ROOT, "web-mascot", "public", "relief")
RENDERS = os.path.join(ROOT, "renders")
SCENES = os.path.join(ROOT, "scenes")
EXPORTS = os.path.join(ROOT, "exports")

HEIGHT = 1.0            # world height of the figure
DEPTH = 0.17            # max relief thickness
GRID_H = 230
ALPHA_CUT = 0.10

meta = json.loads(open(os.path.join(MAPS, "meta.json")).read())
W_WORLD = HEIGHT * meta["aspect"]

bpy.ops.wm.read_factory_settings(use_empty=True)

color_img = bpy.data.images.load(os.path.join(MAPS, "color.png"))
depth_img = bpy.data.images.load(os.path.join(MAPS, "depth.png"))
depth_img.colorspace_settings.name = "Non-Color"

pw, ph = color_img.size
grid_w = round(GRID_H * pw / ph)

# sample the maps into numpy: pixel row 0 is the top of the image
color_px = np.array(color_img.pixels[:], dtype=np.float32).reshape(ph, pw, 4)[::-1]
depth_px = np.array(depth_img.pixels[:], dtype=np.float32).reshape(ph, pw, 4)[::-1, :, 0]


def sample(arr, u, v):
    """u,v in 0..1, v=0 at the top."""
    x = min(pw - 1, max(0, int(round(u * (pw - 1)))))
    y = min(ph - 1, max(0, int(round(v * (ph - 1)))))
    return arr[y, x]


verts, uvs, faces = [], [], []
for j in range(grid_w + 1):
    for i in range(grid_w + 1):
        u, v = i / grid_w, j / grid_w
        z = float(sample(depth_px, u, v)) * DEPTH
        verts.append(((u - 0.5) * W_WORLD, z, (0.5 - v) * HEIGHT))
        uvs.append((u, 1.0 - v))

stride = grid_w + 1
for j in range(grid_w):
    for i in range(grid_w):
        us = [(i + di) / grid_w for di in (0, 1, 1, 0)]
        vs = [(j + dj) / grid_w for dj in (0, 0, 1, 1)]
        alpha = [sample(color_px, u, v)[3] for u, v in zip(us, vs)]
        if max(alpha) < ALPHA_CUT:
            continue
        a = j * stride + i
        b, c, d = a + 1, a + stride + 1, a + stride
        faces.append((a, d, c, b))

mesh = bpy.data.meshes.new("ReliefMesh")
mesh.from_pydata(verts, [], faces)
uv_layer = mesh.uv_layers.new(name="UVMap")
for loop in mesh.loops:
    uv_layer.data[loop.index].uv = uvs[loop.vertex_index]
mesh.update()
obj = bpy.data.objects.new("MascotRelief", mesh)
bpy.context.scene.collection.objects.link(obj)
for poly in mesh.polygons:
    poly.use_smooth = True

# ------------------------------------------------------------------- material
mat = bpy.data.materials.new("MascotRelief")
mat.use_nodes = True
nodes, links = mat.node_tree.nodes, mat.node_tree.links
bsdf = nodes["Principled BSDF"]
tex = nodes.new("ShaderNodeTexImage")
tex.image = color_img
tex.interpolation = "Cubic"
tex.extension = "CLIP"
links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
bsdf.inputs["Roughness"].default_value = 0.55
if "Specular IOR Level" in bsdf.inputs:
    bsdf.inputs["Specular IOR Level"].default_value = 0.35
try:
    mat.surface_render_method = "DITHERED"
except AttributeError:
    pass
mesh.materials.append(mat)

# ------------------------------------------------------------------ lighting
world = bpy.data.worlds.new("World")
bpy.context.scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.06, 0.07, 0.09, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.7


def add_area(name, loc, power, size):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.size = size
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


add_area("Key", (-1.4, -2.0, 1.8), 55, 1.8)
add_area("Fill", (1.8, -1.4, 0.2), 18, 2.4)
add_area("Rim", (0.8, 1.8, 1.2), 30, 1.2)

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
scene.render.resolution_x, scene.render.resolution_y = 640, 800
scene.render.image_settings.file_format = "PNG"
try:
    scene.view_settings.view_transform = "Standard"
except TypeError:
    pass


def shot(name, angle_deg, dist=2.6):
    theta = math.radians(angle_deg)
    cam.location = (dist * math.sin(theta), -dist * math.cos(theta), 0.05)
    cam.rotation_euler = (Vector((0, 0, 0)) - Vector(cam.location)).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(RENDERS, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", name)


shot("relief_front", 0)
shot("relief_three_quarter", -38)
shot("relief_side", -75)

print("relief verts", len(verts), "quads", len(faces), "aspect", round(meta["aspect"], 3))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, "mascot_relief.blend"))

# ------------------------------------------------------------------ GLB export
os.makedirs(EXPORTS, exist_ok=True)
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
bpy.ops.export_scene.gltf(
    filepath=os.path.join(EXPORTS, "mascot_relief.glb"),
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
)
print("exported", os.path.join(EXPORTS, "mascot_relief.glb"))
