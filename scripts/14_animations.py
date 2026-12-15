"""Author animation clips for the rigged mascot and export a GLB with all of them.

Run:  blender -b -P scripts/14_animations.py
Out:  exports/mascot_rigged.glb, scenes/mascot_animated.blend
"""
import math
import os

import bpy
from mathutils import Quaternion, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCENES = os.path.join(ROOT, "scenes")
EXPORTS = os.path.join(ROOT, "exports")
FPS = 30

bpy.ops.wm.open_mainfile(filepath=os.path.join(SCENES, "mascot_rig.blend"))
scene = bpy.context.scene
scene.render.fps = FPS
rig = bpy.data.objects["Rig"]
arm = rig.data
mesh = bpy.data.objects["Mascot"]

# drop the test pose from the rig script
for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)

ANIMATED = ["hips", "spine", "chest", "neck", "head",
            "shoulder.L", "upper_arm.L", "forearm.L", "hand.L",
            "shoulder.R", "upper_arm.R", "forearm.R", "hand.R",
            "thigh.L", "shin.L", "foot.L", "thigh.R", "shin.R", "foot.R"]


def local_quat(name, rx, ry, rz):
    rest = arm.bones[name].matrix_local.to_3x3()
    world = (Quaternion((1, 0, 0), math.radians(rx))
             @ Quaternion((0, 1, 0), math.radians(ry))
             @ Quaternion((0, 0, 1), math.radians(rz)))
    return (rest.inverted() @ world.to_matrix() @ rest).to_quaternion()


HIPS_REST = arm.bones["hips"].matrix_local.to_3x3()


def key_pose(frame, pose):
    loc = Vector(pose.get("_loc", (0, 0, 0)))
    for name in ANIMATED:
        pb = rig.pose.bones[name]
        rx, ry, rz = pose.get(name, (0, 0, 0))
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = local_quat(name, rx, ry, rz)
        pb.keyframe_insert("rotation_quaternion", frame=frame)
    hips = rig.pose.bones["hips"]
    hips.location = HIPS_REST.inverted() @ loc
    hips.keyframe_insert("location", frame=frame)


def merge(*parts):
    out = {}
    for part in parts:
        out.update(part)
    return out


ARMS_DOWN = {
    "upper_arm.L": (0, 70, 0), "upper_arm.R": (0, -70, 0),
    "forearm.L": (0, 10, 0), "forearm.R": (0, -10, 0),
}


def build_action(name, keys, loop=True):
    if rig.animation_data is None:
        rig.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data.action = action
    for frame, pose in keys:
        key_pose(frame, pose)
    for fc in action.fcurves if hasattr(action, "fcurves") else []:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
    rig.animation_data.action = None
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 0, action)
    strip.name = name
    track.mute = True
    print(f"action {name}: {len(keys)} keys, frames {keys[0][0]}..{keys[-1][0]}")
    return action


# ----------------------------------------------------------------------- clips
IDLE_A = merge(ARMS_DOWN, {"spine": (2, 0, 0)})
IDLE_B = merge(ARMS_DOWN, {"spine": (4, 0, 0.6), "chest": (-1, 0, 0), "head": (1.5, 0, 2.5),
                           "upper_arm.L": (0, 67, 0), "upper_arm.R": (0, -67, 0),
                           "_loc": (0, 0, 0.008)})
IDLE_C = merge(ARMS_DOWN, {"spine": (2, 0, 0), "head": (2.5, 0, 0), "_loc": (0, 0, 0.002)})
IDLE_D = merge(ARMS_DOWN, {"spine": (0.5, 0, -0.6), "head": (1, 0, -2.5),
                           "upper_arm.L": (0, 72, 0), "upper_arm.R": (0, -72, 0),
                           "_loc": (0, 0, 0.008)})
IDLE = [(0, IDLE_A), (22, IDLE_B), (45, IDLE_C), (68, IDLE_D), (90, IDLE_A)]


def wave_pose(fore, hand=0.0):
    return merge(ARMS_DOWN, {
        "upper_arm.L": (0, -48, 0), "forearm.L": (0, fore, 0), "hand.L": (0, hand, 0),
        "head": (0, -7, 9), "spine": (0, -3, 0), "chest": (0, -2, 0),
    })


WAVE = [(0, ARMS_DOWN), (8, wave_pose(-35)), (16, wave_pose(-70, 10)), (24, wave_pose(-42, -12)),
        (32, wave_pose(-72, 10)), (40, wave_pose(-42, -12)), (48, wave_pose(-70, 8)),
        (56, wave_pose(-38)), (72, merge(ARMS_DOWN, {"head": (0, 0, 0)}))]


def walk_contact(side):
    """side=+1: left leg forward."""
    l, r = (side, -side)
    return merge(ARMS_DOWN, {
        "thigh.L": (-26 * l, 0, 0), "shin.L": (6 if l > 0 else 26, 0, 0), "foot.L": (10 * l, 0, 0),
        "thigh.R": (-26 * r, 0, 0), "shin.R": (6 if r > 0 else 26, 0, 0), "foot.R": (10 * r, 0, 0),
        "upper_arm.L": (-18 * r, 68, 0), "upper_arm.R": (-18 * l, -68, 0),
        "forearm.L": (-14 if r > 0 else -4, 12, 0), "forearm.R": (-14 if l > 0 else -4, -12, 0),
        "spine": (4, 0, 0), "hips": (0, 0, 3 * l), "head": (-2, 0, -2 * l),
    })


def walk_pass(side):
    """side=+1: weight on the left leg, right knee passing."""
    return merge(ARMS_DOWN, {
        "thigh.L": (2 * side, 0, 0), "shin.L": (4, 0, 0),
        "thigh.R": (-8 * side, 0, 0), "shin.R": (46 if side > 0 else 8, 0, 0),
        "thigh.L" if side > 0 else "thigh.R": (-4 if side > 0 else -8, 0, 0),
        "upper_arm.L": (0, 69, 0), "upper_arm.R": (0, -69, 0),
        "forearm.L": (0, 16, 0), "forearm.R": (0, -16, 0),
        "spine": (4, 0, 0), "_loc": (0, 0, 0.014),
    })


WALK = [(0, walk_contact(1)), (8, walk_pass(1)), (16, walk_contact(-1)), (24, walk_pass(-1)), (32, walk_contact(1))]


def run_pose(side):
    l, r = (side, -side)
    return merge({
        "thigh.L": (-46 * l, 0, 0), "shin.L": (18 if l > 0 else 78, 0, 0), "foot.L": (12 * l, 0, 0),
        "thigh.R": (-46 * r, 0, 0), "shin.R": (18 if r > 0 else 78, 0, 0), "foot.R": (12 * r, 0, 0),
        "upper_arm.L": (-42 * r, 62, 0), "upper_arm.R": (-42 * l, -62, 0),
        "forearm.L": (-70, 10, 0), "forearm.R": (-70, -10, 0),
        "spine": (14, 0, 0), "chest": (4, 0, 0), "head": (-8, 0, 0), "_loc": (0, 0, 0.02),
    })


def run_air():
    return merge({
        "thigh.L": (-10, 0, 0), "shin.L": (30, 0, 0), "thigh.R": (10, 0, 0), "shin.R": (60, 0, 0),
        "upper_arm.L": (0, 60, 0), "upper_arm.R": (0, -60, 0),
        "forearm.L": (-70, 10, 0), "forearm.R": (-70, -10, 0),
        "spine": (14, 0, 0), "head": (-8, 0, 0), "_loc": (0, 0, 0.05),
    })


RUN = [(0, run_pose(1)), (5, run_air()), (10, run_pose(-1)), (15, run_air()), (20, run_pose(1))]


def stand(extra=None):
    return merge(ARMS_DOWN, extra or {})


CROUCH = merge({
    "thigh.L": (-48, 0, 0), "thigh.R": (-48, 0, 0), "shin.L": (86, 0, 0), "shin.R": (86, 0, 0),
    "foot.L": (-36, 0, 0), "foot.R": (-36, 0, 0), "spine": (18, 0, 0), "head": (-10, 0, 0),
    "upper_arm.L": (42, 66, 0), "upper_arm.R": (42, -66, 0),
    "forearm.L": (-10, 12, 0), "forearm.R": (-10, -12, 0), "_loc": (0, 0, -0.085),
})
LAUNCH = merge({
    "thigh.L": (-6, 0, 0), "thigh.R": (-6, 0, 0), "shin.L": (4, 0, 0), "shin.R": (4, 0, 0),
    "foot.L": (28, 0, 0), "foot.R": (28, 0, 0), "spine": (-4, 0, 0), "head": (4, 0, 0),
    "upper_arm.L": (0, -120, 0), "upper_arm.R": (0, 120, 0),
    "forearm.L": (0, -10, 0), "forearm.R": (0, 10, 0), "_loc": (0, 0, 0.16),
})
APEX = merge({
    "thigh.L": (-38, 0, 0), "thigh.R": (-38, 0, 0), "shin.L": (72, 0, 0), "shin.R": (72, 0, 0),
    "foot.L": (20, 0, 0), "foot.R": (20, 0, 0), "spine": (6, 0, 0), "head": (-2, 0, 0),
    "upper_arm.L": (0, -150, 0), "upper_arm.R": (0, 150, 0),
    "forearm.L": (0, -15, 0), "forearm.R": (0, 15, 0), "_loc": (0, 0, 0.30),
})
FALLING = merge({
    "thigh.L": (-14, 0, 0), "thigh.R": (-14, 0, 0), "shin.L": (24, 0, 0), "shin.R": (24, 0, 0),
    "foot.L": (14, 0, 0), "foot.R": (14, 0, 0), "spine": (8, 0, 0),
    "upper_arm.L": (0, -60, 0), "upper_arm.R": (0, 60, 0),
    "forearm.L": (0, -20, 0), "forearm.R": (0, 20, 0), "_loc": (0, 0, 0.10),
})
LAND = merge({
    "thigh.L": (-46, 0, 0), "thigh.R": (-46, 0, 0), "shin.L": (82, 0, 0), "shin.R": (82, 0, 0),
    "foot.L": (-34, 0, 0), "foot.R": (-34, 0, 0), "spine": (16, 0, 0), "head": (-8, 0, 0),
    "upper_arm.L": (-34, 62, 0), "upper_arm.R": (-34, -62, 0),
    "forearm.L": (-24, 12, 0), "forearm.R": (-24, -12, 0), "_loc": (0, 0, -0.075),
})
JUMP = [(0, stand()), (8, CROUCH), (14, LAUNCH), (24, APEX), (32, FALLING), (38, LAND),
        (44, merge(LAND, {"_loc": (0, 0, -0.05), "spine": (8, 0, 0)})), (56, stand())]

# fall: rotates the whole body around the hips bone and lands on the back
FALL_1 = stand({"spine": (-10, 0, 0), "head": (6, 0, 0), "upper_arm.L": (0, 20, 0), "upper_arm.R": (0, -20, 0),
                "forearm.L": (0, -30, 0), "forearm.R": (0, 30, 0), "_loc": (0, 0.02, 0.02)})
FALL_2 = {"hips": (-40, 0, 0), "spine": (-6, 0, 0), "head": (10, 0, 0),
          "upper_arm.L": (0, -10, 0), "upper_arm.R": (0, 10, 0),
          "forearm.L": (0, -20, 0), "forearm.R": (0, 20, 0),
          "thigh.L": (-30, 0, 0), "thigh.R": (-22, 0, 0), "shin.L": (40, 0, 0), "shin.R": (34, 0, 0),
          "_loc": (0, 0.06, -0.05)}
FALL_3 = {"hips": (-88, 0, 0), "head": (4, 0, 0),
          "upper_arm.L": (0, 55, 0), "upper_arm.R": (0, -55, 0),
          "forearm.L": (0, 20, 0), "forearm.R": (0, -20, 0),
          "thigh.L": (-18, 0, 0), "thigh.R": (-8, 0, 0), "shin.L": (26, 0, 0), "shin.R": (12, 0, 0),
          "_loc": (0, 0.12, -0.165)}
FALL_BOUNCE = {"hips": (-86, 0, 0), "head": (-6, 0, 0),
               "upper_arm.L": (0, 40, 0), "upper_arm.R": (0, -40, 0),
               "forearm.L": (0, 30, 0), "forearm.R": (0, -30, 0),
               "thigh.L": (-26, 0, 0), "thigh.R": (-16, 0, 0), "shin.L": (34, 0, 0), "shin.R": (22, 0, 0),
               "_loc": (0, 0.12, -0.135)}
FALL_SETTLE = {"hips": (-90, 0, 0),
               "upper_arm.L": (0, 60, 0), "upper_arm.R": (0, -60, 0),
               "forearm.L": (0, 16, 0), "forearm.R": (0, -16, 0),
               "thigh.L": (-12, 0, 0), "thigh.R": (-4, 0, 0), "shin.L": (16, 0, 0), "shin.R": (6, 0, 0),
               "_loc": (0, 0.12, -0.165)}
FALL = [(0, stand()), (6, FALL_1), (18, FALL_2), (30, FALL_3), (37, FALL_BOUNCE), (45, FALL_SETTLE),
        (60, FALL_SETTLE)]


def dance_pose(sway, arm_l, arm_r, bounce):
    return {
        "hips": (0, sway * 0.6, sway), "_loc": (0, 0, bounce),
        "spine": (2, -sway * 0.8, -sway * 0.5), "chest": (0, -sway * 0.4, 0),
        "head": (2, sway * 0.6, -sway * 1.2),
        "upper_arm.L": (0, arm_l, 0), "upper_arm.R": (0, -arm_r, 0),
        "forearm.L": (0, -40, 0), "forearm.R": (0, 40, 0),
        "thigh.L": (-10, 0, 0), "thigh.R": (-10, 0, 0),
        "shin.L": (18, 0, 0), "shin.R": (18, 0, 0),
        "foot.L": (-8, 0, 0), "foot.R": (-8, 0, 0),
    }


DANCE = [(0, dance_pose(8, -150, 70, 0.0)), (15, dance_pose(0, -110, 110, 0.03)),
         (30, dance_pose(-8, 70, -150, 0.0)), (45, dance_pose(0, 110, 110, 0.03)),
         (60, dance_pose(8, -150, 70, 0.0))]

for name, keys in (("Idle", IDLE), ("Wave", WAVE), ("Walk", WALK), ("Run", RUN),
                   ("Jump", JUMP), ("Fall", FALL), ("Dance", DANCE)):
    build_action(name, keys)

# reset the rig to rest for the bind pose
for pb in rig.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
bpy.context.view_layer.update()

# ---------------------------------------------------------------------- export
bpy.ops.object.select_all(action="DESELECT")
mesh.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
OUT = os.path.join(EXPORTS, "mascot_rigged.glb")
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=True,
    export_apply=False,
    export_image_format="WEBP",
    export_image_quality=92,
    export_yup=True,
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_nla_strips=True,
    export_frame_range=False,
    export_force_sampling=True,
)
print("exported", OUT, round(os.path.getsize(OUT) / 1e6, 2), "MB")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, "mascot_animated.blend"))
print("saved blend")
