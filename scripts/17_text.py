"""Crisp chest print: a shirt-coloured panel + real text geometry projected on the chest.

The Hunyuan texture atlas is a mosaic of thousands of tiny UV islands, so the
blurry print cannot be repainted in texture space. Instead the old print is
covered by a thin cloth-coloured panel conforming to the chest, and sharp text
meshes sit on top of it. Everything is skinned to the same rig and joined into
the mascot mesh.

Run:  blender -b -P scripts/17_text.py   (after 13_rig.py, before 15_animations_v2.py)
"""
import math
import os

import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCENES = os.path.join(ROOT, "scenes")
RENDERS = os.path.join(ROOT, "renders")
BLEND = os.path.join(SCENES, "mascot_rig.blend")
FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"

bpy.ops.wm.open_mainfile(filepath=BLEND)
mascot = bpy.data.objects["Mascot"]
rig = bpy.data.objects["Rig"]

# shirt teal sampled from the base colour texture (sRGB 16, 95, 94 -> linear)
SHIRT = (0.0052, 0.1144, 0.1119, 1.0)
WHITE = (0.86, 0.86, 0.84, 1.0)


def srgb_to_linear(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def make_mat(name, rgba, rough):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    out = tree.nodes.new("ShaderNodeOutputMaterial")
    bsdf = tree.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = rough
    tree.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


mat_panel = make_mat("ShirtPanel", SHIRT, 0.78)
mat_text = make_mat("PrintWhite", WHITE, 0.55)


def project(ob, offset):
    sw = ob.modifiers.new("Shrinkwrap", "SHRINKWRAP")
    sw.target = mascot
    sw.wrap_method = "PROJECT"
    if hasattr(sw, "project_axis"):
        try:
            sw.project_axis = "Y"
        except Exception:
            pass
    for attr, value in (("use_project_x", False), ("use_project_y", True), ("use_project_z", False),
                        ("use_negative_direction", False), ("use_positive_direction", True)):
        if hasattr(sw, attr):
            try:
                setattr(sw, attr, value)
            except Exception:
                pass
    sw.offset = offset
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=sw.name)


def bind_to_rig(ob):
    for vg in mascot.vertex_groups:
        ob.vertex_groups.new(name=vg.name)
    dt = ob.modifiers.new("DT", "DATA_TRANSFER")
    dt.object = mascot
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    dt.layers_vgroup_select_src = "ALL"
    dt.layers_vgroup_select_dst = "NAME"
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=dt.name)
    arm = ob.modifiers.new("Armature", "ARMATURE")
    arm.object = rig
    ob.parent = rig


# ------------------------------------------------------------------ chest panel
# covers the old blurry print: x +-0.105, z 0.30..0.425, hugging the chest
top, bottom, half_w = 0.432, 0.314, 0.097
bpy.ops.mesh.primitive_grid_add(x_subdivisions=44, y_subdivisions=24, size=1.0, location=(0, -0.30, (top + bottom) / 2))
panel = bpy.context.active_object
panel.name = "ChestPanel"
panel.rotation_euler = (math.radians(90), 0, 0)     # lie in XZ, facing -Y
panel.scale = (2 * half_w, top - bottom, 1)
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
project(panel, 0.0036)
panel.data.materials.append(mat_panel)
bind_to_rig(panel)

# ------------------------------------------------------------------- text lines
font = bpy.data.fonts.load(FONT_BOLD)


def text_mesh(name, body, width, center_z, offset, spacing=1.0):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.font = font
    cu.size = 0.1
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.space_character = spacing
    cu.resolution_u = 6
    ob = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(ob)
    ob.rotation_euler = (math.radians(90), 0, 0)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    ob = bpy.context.active_object
    # dense enough that the shrinkwrapped letters follow the chest curvature
    sub = ob.modifiers.new("Subd", "SUBSURF")
    sub.subdivision_type = "SIMPLE"
    sub.levels = 2
    bpy.ops.object.modifier_apply(modifier=sub.name)
    # scale to the target width from its real bounding box
    xs = [v.co.x for v in ob.data.vertices]
    cur_w = max(xs) - min(xs)
    s = width / cur_w
    ob.scale = (s, s, s)
    ob.location = (0, -0.30, center_z)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    project(ob, offset)
    ob.data.materials.append(mat_text)
    bind_to_rig(ob)
    return ob


t1 = text_mesh("PrintEmirates", "Emirates", 0.184, 0.393, 0.0056)
t2 = text_mesh("PrintFlyBetter", "FLY BETTER", 0.108, 0.350, 0.0056, spacing=1.05)

# ------------------------------------------------------------ join into mascot
bpy.ops.object.select_all(action="DESELECT")
for ob in (t1, t2, panel):
    ob.select_set(True)
mascot.select_set(True)
bpy.context.view_layer.objects.active = mascot
bpy.ops.object.join()
print("joined, mascot materials:", [m.name for m in mascot.data.materials], "tris:", sum(len(p.vertices) - 2 for p in mascot.data.polygons))

bpy.ops.wm.save_as_mainfile(filepath=BLEND)
print("saved", BLEND)
