"""Generate a skinned-mesh Rive rig for the mascot from the T-pose render.

One image, a triangulated mesh, a bone chain and per-vertex weights: the image
bends at the elbow and the neck instead of pivoting as rigid cut-outs.

Run:  .venv/bin/python scripts/08_rive_rig.py
Out:  rive-rig/art/mascot.png, rive-rig/rig.rml
"""
import base64
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "reference" / "tpose.png"
PROJECT = ROOT / "rive-rig"
ART = PROJECT / "art"

# landmarks in the source canvas (1976x1976, cropped 3.5% for the watermark)
LM = {
    "hips": (988, 1330),
    "neck": (988, 905),
    "head_top": (988, 180),
    "shoulder_l": (690, 1070),
    "elbow_l": (462, 1076),
    "hand_l": (300, 1076),
    "shoulder_r": (1286, 1070),
    "elbow_r": (1514, 1076),
    "hand_r": (1676, 1076),
    "knee_l": (860, 1580),
    "foot_l": (830, 1860),
    "knee_r": (1116, 1580),
    "foot_r": (1146, 1860),
}

ARTBOARD_W = 640
ARTBOARD_H = 760
GRID_X = 20
GRID_Y = 26


# ------------------------------------------------------------------ image prep
def mascot_image():
    image = Image.open(SRC).convert("RGB")
    w, h = image.size
    image = image.crop((0, 0, int(w * 0.965), int(h * 0.965)))

    rgb = np.asarray(image).astype(np.int16)
    canvas = image.copy()
    H, W = rgb.shape[:2]
    for seed in [(0, 0), (W - 1, 0), (0, H - 1), (W - 1, H - 1), (W // 2, 0)]:
        ImageDraw.floodfill(canvas, seed, (255, 0, 255), thresh=55)
    filled = np.asarray(canvas).astype(np.int16)
    magenta = np.abs(filled - np.array([255, 0, 255])).sum(axis=2) < 45

    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    neutral = (np.abs(r - g) < 18) & (np.abs(g - b) < 18)
    lum = (r + g + b) / 3.0
    backdrop = neutral & (lum > 70) & (lum < 205)

    alpha = Image.fromarray((((~magenta) & (~backdrop)) * 255).astype(np.uint8), "L")
    from PIL import ImageFilter
    alpha = alpha.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7))

    rgba = image.convert("RGBA")
    rgba.putalpha(alpha)

    box = alpha.getbbox()
    pad = 8
    box = (max(0, box[0] - pad), max(0, box[1] - pad),
           min(rgba.width, box[2] + pad), min(rgba.height, box[3] + pad))
    return rgba.crop(box), box


# ----------------------------------------------------------------------- bones
def bone_chain(scale, offset):
    """name -> (parent, origin_xy, tip_xy, absolute_angle_deg) in artboard space."""
    def at(key):
        x, y = LM[key]
        return (offset[0] + x * scale, offset[1] + y * scale)

    hips, neck, top = at("hips"), at("neck"), at("head_top")
    bones = {}

    def add(name, parent, origin, tip):
        dx, dy = tip[0] - origin[0], tip[1] - origin[1]
        length = math.hypot(dx, dy)
        angle = math.degrees(math.atan2(dy, dx))
        bones[name] = {"parent": parent, "origin": origin, "length": length,
                       "angle": angle, "abs_angle": angle}

    add("hips", None, hips, (hips[0], hips[1] - 2))
    add("spine", "hips", (hips[0], hips[1] - 2), neck)
    add("head", "spine", neck, top)

    for side in ("l", "r"):
        add(f"clav_{side}", "spine", neck, at(f"shoulder_{side}"))
        add(f"upper_{side}", f"clav_{side}", at(f"shoulder_{side}"), at(f"elbow_{side}"))
        add(f"fore_{side}", f"upper_{side}", at(f"elbow_{side}"), at(f"hand_{side}"))
        add(f"thigh_{side}", "hips", hips, at(f"knee_{side}"))
        add(f"shin_{side}", f"thigh_{side}", at(f"knee_{side}"), at(f"foot_{side}"))

    # relative rotation for the RML, and a stable id per bone
    order = ["hips", "spine", "head", "clav_l", "upper_l", "fore_l",
             "clav_r", "upper_r", "fore_r", "thigh_l", "shin_l", "thigh_r", "shin_r"]
    for index, name in enumerate(order):
        bone = bones[name]
        parent = bone["parent"]
        parent_abs = bones[parent]["abs_angle"] if parent else 0.0
        bone["rotation"] = bone["abs_angle"] - parent_abs
        bone["id"] = f"0:{100 + index}"
    return bones, order


def segments(bones, order):
    out = []
    for name in order:
        bone = bones[name]
        origin = np.array(bone["origin"], dtype=float)
        angle = math.radians(bone["abs_angle"])
        tip = origin + np.array([math.cos(angle), math.sin(angle)]) * bone["length"]
        out.append((name, origin, tip))
    return out


def weights_for(point, segs):
    """Two nearest bone segments, inverse-distance blend, packed per the Skin spec."""
    scored = []
    for index, (_name, a, b) in enumerate(segs):
        ab = b - a
        denom = float(ab @ ab) or 1e-6
        t = float(np.clip(((point - a) @ ab) / denom, 0.0, 1.0))
        dist = float(np.linalg.norm(point - (a + ab * t)))
        scored.append((dist, index))
    scored.sort()
    near = scored[:2]
    if near[0][0] < 1e-3:
        pairs = [(near[0][1], 255)]
    else:
        inv = [(index, 1.0 / (dist ** 2 + 1e-6)) for dist, index in near]
        total = sum(value for _, value in inv)
        first = int(round(inv[0][1] / total * 255))
        second = 255 - first
        pairs = [(inv[0][0], first), (inv[1][0], second)] if second > 0 else [(inv[0][0], 255)]
    indices = 0
    values = 0
    for slot, (tendon, weight) in enumerate(pairs):
        indices |= (tendon + 1) << (8 * slot)
        values |= weight << (8 * slot)
    return indices, values


def encode_indices(flat):
    """varuint LEB128 of the triangle list, base64 as the Mesh attribute wants."""
    out = bytearray()
    for value in flat:
        while True:
            byte = value & 0x7F
            value >>= 7
            out.append(byte | (0x80 if value else 0))
            if not value:
                break
    return base64.b64encode(bytes(out)).decode()


def build():
    image, box = mascot_image()
    ART.mkdir(parents=True, exist_ok=True)
    image.save(ART / "mascot.png")

    # fit the drawing into the artboard and centre it
    scale = min(ARTBOARD_W * 0.94 / image.width, ARTBOARD_H * 0.94 / image.height)
    draw_w, draw_h = image.width * scale, image.height * scale
    center_x = (ARTBOARD_W - draw_w) / 2
    center_y = (ARTBOARD_H - draw_h) / 2
    offset = (center_x - box[0] * scale, center_y - box[1] * scale)

    bones, order = bone_chain(scale, offset)
    segs = segments(bones, order)

    # ------------------------------------------------------------------- mesh
    verts = []
    for gy in range(GRID_Y + 1):
        for gx in range(GRID_X + 1):
            u, v = gx / GRID_X, gy / GRID_Y
            vx = -draw_w / 2 + u * draw_w
            vy = -draw_h / 2 + v * draw_h
            verts.append((vx, vy, u, v))

    tris = []
    stride = GRID_X + 1
    for gy in range(GRID_Y):
        for gx in range(GRID_X):
            a = gy * stride + gx
            b, c, d = a + 1, a + stride + 1, a + stride
            tris += [a, b, c, a, c, d]

    image_center = (center_x + draw_w / 2, center_y + draw_h / 2)
    mesh_rows = []
    for index, (vx, vy, u, v) in enumerate(verts):
        world = np.array([image_center[0] + vx, image_center[1] + vy])
        indices, values = weights_for(world, segs)
        mesh_rows.append(
            f'                <ContourMeshVertex x="{vx:.2f}" y="{vy:.2f}" '
            f'u="{u:.4f}" v="{v:.4f}" name="v{index}">\n'
            f'                    <Weight values="{values}" indices="{indices}"/>\n'
            f'                </ContourMeshVertex>'
        )

    tendons = []
    for name in order:
        bone = bones[name]
        angle = math.radians(bone["abs_angle"])
        xx, xy = math.cos(angle), math.sin(angle)
        yx, yy = -math.sin(angle), math.cos(angle)
        tendons.append(
            f'                <Tendon boneId="{bone["id"]}" xx="{xx:.6f}" xy="{xy:.6f}" '
            f'yx="{yx:.6f}" yy="{yy:.6f}" tx="{bone["origin"][0]:.3f}" '
            f'ty="{bone["origin"][1]:.3f}" name="t_{name}"/>'
        )

    bone_rows = []
    for name in order:
        bone = bones[name]
        tag = "RootBone" if bone["parent"] is None else "Bone"
        attrs = ""
        if tag == "RootBone":
            attrs = f' x="{bone["origin"][0]:.3f}" y="{bone["origin"][1]:.3f}"'
        bone_rows.append(
            f'        <{tag}{attrs} length="{bone["length"]:.3f}" '
            f'rotation="{math.radians(bone["rotation"]):.6f}" name="{name}" id="{bone["id"]}"/>'
        )
    # nest the chain: children go inside their parent's element
    children = {}
    for name in order:
        children.setdefault(bones[name]["parent"], []).append(name)
    for name in order:
        children.setdefault(name, [])

    def render_bone(name, depth):
        bone = bones[name]
        indent = "    " * depth
        attrs = f' x="{bone["origin"][0]:.3f}" y="{bone["origin"][1]:.3f}"' if bone["parent"] is None else ""
        head = (f'{indent}<{"RootBone" if bone["parent"] is None else "Bone"}{attrs} '
                f'length="{bone["length"]:.3f}" rotation="{math.radians(bone["rotation"]):.6f}" '
                f'name="{name}" id="{bone["id"]}"')
        kids = children[name]
        if not kids:
            return head + "/>"
        inner = "\n".join(render_bone(kid, depth + 1) for kid in kids)
        return f"{head}>\n{inner}\n{indent}</{'RootBone' if bone['parent'] is None else 'Bone'}>"

    bone_tree = "\n".join(render_bone(name, 2) for name in children[None])

    triangles = encode_indices(tris)

    rml = f'''<Rive version="1" kind="fragment">
    <Artboard width="{ARTBOARD_W}" height="{ARTBOARD_H}" name="Mascot" id="0:2">
        <Fill name="Background">
            <SolidColor colorValue="00000000" name="Color"/>
        </Fill>

        <Image x="{image_center[0]:.3f}" y="{image_center[1]:.3f}" assetId="0:60" name="Mascot" id="0:20">
            <Mesh triangleIndexBytes="{triangles}" name="Mesh" id="0:21">
{chr(10).join(mesh_rows)}

                <Skin tx="{image_center[0]:.3f}" ty="{image_center[1]:.3f}" name="Skin" id="0:22">
{chr(10).join(tendons)}
                </Skin>
            </Mesh>
        </Image>

{bone_tree}

{animation("Idle", "0:200", 180, {
    "spine": [(0, 0.0), (90, 0.014), (180, 0.0)],
    "head": [(0, 0.0), (90, -0.020), (180, 0.0)],
    "upper_l": [(0, 0.0), (90, 0.020), (180, 0.0)],
    "upper_r": [(0, 0.0), (90, -0.020), (180, 0.0)],
    "fore_l": [(0, 0.0), (90, 0.030), (180, 0.0)],
    "fore_r": [(0, 0.0), (90, -0.030), (180, 0.0)],
}, bones)}

{animation("Greet", "0:201", 96, {
    "upper_r": [(0, 0.0), (16, -1.25), (30, -1.10), (46, -1.28), (62, -1.10), (78, -1.26), (96, 0.0)],
    "fore_r": [(0, 0.0), (16, 0.30), (30, -0.10), (46, 0.34), (62, -0.12), (78, 0.30), (96, 0.0)],
    "clav_r": [(0, 0.0), (16, -0.10), (96, 0.0)],
    "head": [(0, 0.0), (16, 0.06), (48, 0.075), (96, 0.0)],
    "spine": [(0, 0.0), (16, -0.03), (48, -0.04), (96, 0.0)],
}, bones)}
    </Artboard>

    <ImageAsset file="art/mascot.png" name="mascot" id="0:60"/>
</Rive>
'''
    (PROJECT / "rig.rml").write_text(rml)
    print("wrote", PROJECT / "rig.rml", len(rml), "bytes")
    print("bones", len(order), "verts", len(verts), "tris", len(tris) // 3)


def animation(name, anim_id, duration, tracks, bones):
    rows = []
    for bone_name, keys in tracks.items():
        bone_id = bones[bone_name]["id"]
        frames = "\n".join(
            f'                        <KeyFrameDouble value="{value:.6f}" frame="{frame}"/>'
            for frame, value in keys
        )
        rows.append(f'''                <KeyedObject objectId="{bone_id}">
                    <KeyedProperty propertyKey="15">
{frames}
                    </KeyedProperty>
                </KeyedObject>''')
    body = "\n".join(rows)
    return f'''        <LinearAnimation duration="{duration}" loopType="1" name="{name}" id="{anim_id}">
{body}
        </LinearAnimation>'''


if __name__ == "__main__":
    build()
