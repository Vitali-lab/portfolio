"""Animation pass v2: relaxed arms, proper key poses per clip, contact sheets.

Run:  blender -b -P scripts/15_animations_v2.py
Out:  exports/mascot_rigged.glb, renders/anim_*.png, renders/_frames/*
"""
import math
import os

import bpy
from mathutils import Quaternion, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCENES = os.path.join(ROOT, "scenes")
EXPORTS = os.path.join(ROOT, "exports")
RENDERS = os.path.join(ROOT, "renders")
FRAMES = os.path.join(RENDERS, "_frames")
os.makedirs(FRAMES, exist_ok=True)
FPS = 30
RENDER_SHEETS = "--sheets" in os.sys.argv

bpy.ops.wm.open_mainfile(filepath=os.path.join(SCENES, "mascot_rig.blend"))
scene = bpy.context.scene
scene.render.fps = FPS
rig = bpy.data.objects["Rig"]
arm = rig.data
mesh = bpy.data.objects["Mascot"]

for pb in rig.pose.bones:
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)

ANIMATED = ["hips", "spine", "chest", "neck", "head",
            "shoulder.L", "upper_arm.L", "forearm.L", "hand.L", "fingers.L",
            "shoulder.R", "upper_arm.R", "forearm.R", "hand.R", "fingers.R",
            "thigh.L", "shin.L", "foot.L", "thigh.R", "shin.R", "foot.R"]
HIPS_REST = arm.bones["hips"].matrix_local.to_3x3()


def local_quat(name, rx, ry, rz):
    rest = arm.bones[name].matrix_local.to_3x3()
    world = (Quaternion((1, 0, 0), math.radians(rx))
             @ Quaternion((0, 1, 0), math.radians(ry))
             @ Quaternion((0, 0, 1), math.radians(rz)))
    return (rest.inverted() @ world.to_matrix() @ rest).to_quaternion()


def key_pose(frame, pose):
    loc = Vector(pose.get("_loc", (0, 0, 0)))
    for name in ANIMATED:
        pb = rig.pose.bones[name]
        rx, ry, rz = pose.get(name, (0, 0, 0))
        pb.rotation_quaternion = local_quat(name, rx, ry, rz)
        pb.keyframe_insert("rotation_quaternion", frame=frame)
    hips = rig.pose.bones["hips"]
    hips.location = HIPS_REST.inverted() @ loc
    hips.keyframe_insert("location", frame=frame)
    hs = float(pose.get("_hs", 1.0))
    for side in ("L", "R"):
        hand = rig.pose.bones[f"hand.{side}"]
        hand.scale = (hs, 1.0, 1.0)
        hand.keyframe_insert("scale", frame=frame)


def merge(*parts):
    out = {}
    for p in parts:
        out.update(p)
    return out


def arm_pose(side, shoulder=10.0, up_ry=70.5, up_rx=-4.0, fore=12.0, hand=5.0, up_rz=0.0, fore_ry=0.0, fore_twist=0.0, hand_ry=0.0, fingers=0.0):
    """Relaxed arm helper. fore>0 bends the elbow forward; up_rx<0 swings the arm forward."""
    s = 1 if side == "L" else -1
    return {
        f"shoulder.{side}": (0, s * shoulder, 0),
        f"upper_arm.{side}": (up_rx, s * up_ry, s * up_rz),
        f"forearm.{side}": (-s * fore_twist, s * fore_ry, -s * fore),
        f"hand.{side}": (0, s * hand_ry, -s * hand),
        f"fingers.{side}": (0, -s * fingers, 0),
    }


def leg(side, thigh=0.0, shin=0.0, foot=0.0, thigh_ry=0.0):
    return {f"thigh.{side}": (thigh, thigh_ry, 0), f"shin.{side}": (shin, 0, 0),
            f"foot.{side}": (foot, 0, 0)}


def base(arms=True):
    d = {
        "hips": (0, 0, 0), "_loc": (0, 0, 0),
        "spine": (2, 0, 0), "chest": (0, 0, 0), "neck": (0, 0, 0), "head": (0, 0, 0),
    }
    d.update(leg("L") | leg("R"))
    if arms:
        d.update(arm_pose("L") | arm_pose("R"))
    return d


def P(*overrides):
    d = base()
    for o in overrides:
        d.update(o)
    return d


def action_fcurves(action):
    if hasattr(action, "fcurves"):
        try:
            if len(action.fcurves):
                return list(action.fcurves)
        except Exception:
            pass
    curves = []
    for layer in action.layers:
        for strip in layer.strips:
            for slot in action.slots:
                bag = strip.channelbag(slot)
                if bag is not None:
                    curves.extend(bag.fcurves)
    return curves


BLINKS = {}


def key_blinks(name):
    for f, hold in BLINKS.get(name, []):
        for side in ("L", "R"):
            pb = rig.pose.bones.get(f"lid.{side}")
            if pb is None:
                continue
            for fr, val in ((f - 7, 0.002), (f - 1, 0.002), (f + 1, 1.0), (f + 2 + hold, 0.002), (f + 9, 0.002)):
                pb.scale = (1.0, val, 1.0)
                pb.keyframe_insert("scale", frame=fr)


def build_action(name, keys, loop=True):
    if rig.animation_data is None:
        rig.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data.action = action
    for frame, pose in keys:
        key_pose(frame, pose)
    key_blinks(name)
    curves = action_fcurves(action)
    for fc in curves:
        is_lid = "lid." in fc.data_path
        if is_lid:
            # eyelids: plain linear ramps, no cycles and no auto-handle overshoot
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
            fc.update()
            continue
        if loop:
            fc.modifiers.new("CYCLES")
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            # looping clips use cyclic-aware auto handles: no stop-and-go at the seam
            kind = "AUTO" if loop else "AUTO_CLAMPED"
            kp.handle_left_type = kp.handle_right_type = kind
        fc.update()
    print(f"  fcurves {len(curves)}, loop={loop}")
    rig.animation_data.action = None
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 0, action)
    track.mute = True
    print(f"action {name}: {len(keys)} keys, {keys[0][0]}..{keys[-1][0]}")
    return action


# ============================================================ IDLE (loop, 120f)
def idle_pose(t):
    """t in [0,1): breathing, soft weight shift, arms hanging close to the body."""
    ph = 2 * math.pi * t
    br = math.sin(ph)                     # breath
    sw = math.sin(ph)                     # weight shift, same period
    lag = math.sin(ph - 0.7)              # head lags the body
    return P(
        {"spine": (2.2 + 1.4 * br, 0.9 * sw, 0.4 * sw),
         "chest": (-1.1 * br, 0.5 * sw, 0),
         "neck": (0.4 * lag, 0, 0),
         "head": (0.8 - 1.3 * br + 0.6 * lag, 1.2 * sw, -2.2 * sw),
         "hips": (0, 1.1 * sw, 0.5 * sw),
         "_loc": (0.004 * sw, 0, 0.006 * br + 0.002)},
        arm_pose("L", shoulder=10 + 0.8 * br, up_ry=70.5 + 1.6 * br + 0.8 * sw, up_rx=-4, fore=13 + 2.5 * br, hand=5 + 2 * lag),
        arm_pose("R", shoulder=10 + 0.8 * br, up_ry=70.5 + 1.6 * br - 0.8 * sw, up_rx=-4, fore=13 + 2.5 * br, hand=5 + 2 * lag),
    )


IDLE = [(f, idle_pose(f / 120.0)) for f in range(0, 121, 8)]


# ============================================================ WALK v3 (loop, 32f)
def walk_pose(kind, s):
    """s=+1: left foot forward. Phases: contact / down / pass / up."""
    front, back = ("L", "R") if s > 0 else ("R", "L")
    tw = -s
    if kind == "contact":
        legs = leg(front, -26, 6, 26) | leg(back, 16, 8, -20)
        arms = arm_pose(back, shoulder=8, up_ry=68, up_rx=-58, fore=36, hand=8) | arm_pose(front, shoulder=8, up_ry=68, up_rx=54, fore=24, hand=6)
        torso = {"hips": (0, -2.5 * s, 8 * tw), "spine": (9, 3.5 * s, -8 * tw), "chest": (2.5, 0.5 * s, -5 * tw),
                 "neck": (1, 0, 1.5 * tw), "head": (-4.5, -2.0 * s, 3.5 * tw), "_loc": (0, 0, -0.006)}
    elif kind == "down":
        legs = leg(front, -12, 30, -14) | leg(back, 18, 14, -26)
        arms = arm_pose(back, shoulder=8, up_ry=68, up_rx=-60, fore=38, hand=8) | arm_pose(front, shoulder=8, up_ry=68, up_rx=56, fore=22, hand=6)
        torso = {"hips": (0, -3.0 * s, 4 * tw), "spine": (10, 3.5 * s, -4 * tw), "chest": (3, 0.5 * s, -3 * tw),
                 "neck": (0, 0, 0.5 * tw), "head": (-5.0, -1.5 * s, 2.0 * tw), "_loc": (0, 0, -0.028)}
    elif kind == "pass":
        legs = leg(front, 0, 5, -5) | leg(back, -30, 42, -12)
        arms = arm_pose(back, shoulder=8, up_ry=70, up_rx=-6, fore=22, hand=6) | arm_pose(front, shoulder=8, up_ry=70, up_rx=6, fore=22, hand=6)
        torso = {"hips": (0, 2.0 * s, 0), "spine": (4.5, -1.5 * s, 0), "chest": (1, -0.5 * s, 0),
                 "neck": (0, 0, 0), "head": (-1, 0.8 * s, 0), "_loc": (0, 0, 0.004)}
    else:  # up: heel lifts, body highest
        legs = leg(front, 6, 4, -2) | leg(back, -22, 24, 0)
        arms = arm_pose(back, shoulder=8, up_ry=69, up_rx=4, fore=24, hand=6) | arm_pose(front, shoulder=8, up_ry=71, up_rx=-4, fore=20, hand=6)
        torso = {"hips": (0, -1.0 * s, -2 * tw), "spine": (4.5, 1.0 * s, 1.5 * tw), "chest": (1, 0, 1 * tw),
                 "neck": (0, 0, 0), "head": (1.0, -0.6 * s, -1 * tw), "_loc": (0, 0, 0.022)}
    return P(legs, torso, arms)


# ============================================================ WALK 2/3: two natural walks (calm and brisk)
def natural_walk(kind, s, stride=22.0, swing=30.0, lean=5.0, bounce=0.012, foot_up=14.0, foot_back=0.0, elbow=26.0, sway=2.0):
    front, back = ("L", "R") if s > 0 else ("R", "L")
    tw = -s
    if kind == "contact":
        legs = leg(front, -stride, 6, stride + 6) | leg(back, stride * 0.6, 8, -(stride * 0.6 + 8) + 4)
        arms = arm_pose(back, shoulder=8, up_ry=69, up_rx=-swing, fore=elbow, hand=8) | arm_pose(front, shoulder=8, up_ry=69, up_rx=swing, fore=elbow - 10, hand=6)
        torso = {"hips": (0, -sway * s, 5 * tw), "spine": (lean, sway * 1.4 * s, -4 * tw), "chest": (1, 0.5 * s, -3 * tw),
                 "neck": (0, 0, tw * 0.6), "head": (-1.5, -sway * 0.6 * s, 1.5 * tw), "_loc": (0, 0, -bounce * 0.4)}
    elif kind == "down":
        legs = leg(front, -stride * 0.45, 24, stride * 0.45 - 22) | leg(back, stride * 0.7, 14, -(stride * 0.7 + 14) + 4)
        arms = arm_pose(back, shoulder=8, up_ry=69, up_rx=-swing - 2, fore=elbow + 2, hand=8) | arm_pose(front, shoulder=8, up_ry=69, up_rx=swing + 2, fore=elbow - 8, hand=6)
        torso = {"hips": (0, -sway * 1.3 * s, 3.5 * tw), "spine": (lean + 2, sway * 1.8 * s, -3 * tw), "chest": (1.5, 0.5 * s, -2 * tw),
                 "neck": (0, 0, tw * 0.4), "head": (-2.5, -sway * 0.8 * s, 1 * tw), "_loc": (0, 0, -bounce)}
    elif kind == "pass":
        legs = leg(front, 0, 5, -5) | leg(back, -stride * 1.3, 42, stride * 1.3 - 42)
        arms = arm_pose(back, shoulder=8, up_ry=70, up_rx=-4, fore=elbow - 4, hand=6) | arm_pose(front, shoulder=8, up_ry=70, up_rx=4, fore=elbow - 4, hand=6)
        torso = {"hips": (0, sway * 0.8 * s, 0), "spine": (lean, -sway * 0.6 * s, 0), "chest": (1, 0, 0),
                 "neck": (0, 0, 0), "head": (-1, sway * 0.3 * s, 0), "_loc": (0, 0, 0.0)}
    else:
        legs = leg(front, stride * 0.22, 4, 2 - stride * 0.22) | leg(back, -stride * 0.8, 22, 0)
        arms = arm_pose(back, shoulder=8, up_ry=69, up_rx=4, fore=elbow - 2, hand=6) | arm_pose(front, shoulder=8, up_ry=70, up_rx=-4, fore=elbow - 6, hand=6)
        torso = {"hips": (0, -sway * 0.5 * s, -1.5 * tw), "spine": (lean, sway * 0.7 * s, 1.2 * tw), "chest": (1, 0, 1 * tw),
                 "neck": (0, 0, 0), "head": (-1, -sway * 0.3 * s, -1 * tw), "_loc": (0, 0, bounce)}
    return P(legs, torso, arms)


_KINDS = ["contact", "down", "pass", "up"]

_KINDS = ["contact", "down", "pass", "up"]
# Walk: ordinary walk, 32 frames (shared natural template -> soft, toy-like, no robot snap)
WALK = []
for i, f in enumerate((0, 4, 8, 12, 16, 20, 24, 28)):
    _s = 1 if i < 4 else -1
    WALK.append((f, natural_walk(_KINDS[i % 4], _s, stride=22, swing=34, lean=5, bounce=0.015, elbow=28, sway=2.2)))
WALK.append((32, natural_walk("contact", 1, stride=22, swing=34, lean=5, bounce=0.015, elbow=28, sway=2.2)))




# Walk2: slow slouchy shuffle — 48 frames, tiny 10-degree steps, arms almost still
W2 = dict(stride=10, swing=8, lean=8, bounce=0.006, elbow=16, sway=2.0)
WALK2 = [(f, natural_walk(_KINDS[i % 4], 1 if i < 4 else -1, **W2)) for i, f in enumerate((0, 6, 12, 18, 24, 30, 36, 42))] + [(48, natural_walk("contact", 1, **W2))]

# Walk3: brisk march — 22 frames, long 38-degree stride, high knees, big 66-degree arm swing, bounce
W3 = dict(stride=38, swing=66, lean=11, bounce=0.030, elbow=52, sway=3.2)
WALK3 = [(f, natural_walk(_KINDS[i % 4], 1 if i < 4 else -1, **W3)) for i, f in enumerate((0, 3, 5, 8, 11, 14, 16, 19))] + [(22, natural_walk("contact", 1, **W3))]


# ============================================================= RUN v3 (loop, 20f)
def run_pose(kind, s):
    front, back = ("L", "R") if s > 0 else ("R", "L")
    tw = -s
    lean = {"spine": (30, 0, -3 * tw), "chest": (10, 0, -3 * tw), "neck": (-12, 0, 0), "head": (-16, 0, 2 * tw)}
    if kind == "contact":
        legs = leg(front, -32, 30, 16) | leg(back, 24, 76, -30)
        hips = {"hips": (8, 0, 6 * tw), "_loc": (0, 0, -0.01)}
        arms = arm_pose(back, shoulder=8, up_ry=62, up_rx=-82, fore=110, hand=8) | arm_pose(front, shoulder=8, up_ry=62, up_rx=56, fore=94, hand=8)
    elif kind == "recoil":
        legs = leg(front, -16, 44, -4) | leg(back, 12, 94, -28)
        hips = {"hips": (9, 2 * s, 4 * tw), "_loc": (0, 0, -0.028)}
        arms = arm_pose(back, shoulder=8, up_ry=62, up_rx=-74, fore=112, hand=8) | arm_pose(front, shoulder=8, up_ry=62, up_rx=50, fore=96, hand=8)
    elif kind == "push":
        legs = leg(front, 8, 12, -38) | leg(back, -26, 86, -6)
        hips = {"hips": (8, 1 * s, 0), "_loc": (0, 0, 0.012)}
        arms = arm_pose(back, shoulder=8, up_ry=63, up_rx=-36, fore=112, hand=8) | arm_pose(front, shoulder=8, up_ry=63, up_rx=28, fore=108, hand=8)
    else:  # flight: both feet off the ground
        legs = leg(front, 26, 88, -32) | leg(back, -48, 46, 0)
        hips = {"hips": (8, 0, -4 * tw), "_loc": (0, 0, 0.075)}
        arms = arm_pose(back, shoulder=8, up_ry=63, up_rx=44, fore=96, hand=8) | arm_pose(front, shoulder=8, up_ry=62, up_rx=-70, fore=108, hand=8)
    return P(legs, hips, lean, arms)


RUN = [(0, run_pose("contact", 1)), (2, run_pose("recoil", 1)), (5, run_pose("push", 1)),
       (8, run_pose("flight", 1)), (10, run_pose("contact", -1)), (12, run_pose("recoil", -1)),
       (15, run_pose("push", -1)), (18, run_pose("flight", -1)), (20, run_pose("contact", 1))]


# ============================================================ JUMP v3 (one-shot, 66f)
J0 = base()
J_DIP = P(leg("L", -10, 22, -6) | leg("R", -10, 22, -6),
          {"hips": (2, 0, 0), "_loc": (0, 0, -0.015), "spine": (8, 0, 0), "chest": (2, 0, 0), "head": (-4, 0, 0)},
          arm_pose("L", shoulder=6, up_ry=66, up_rx=14, fore=16) | arm_pose("R", shoulder=6, up_ry=66, up_rx=14, fore=16))
J_ANT = P(leg("L", -34, 104, -30) | leg("R", -34, 104, -30),
          {"hips": (4, 0, 0), "_loc": (0, 0, -0.10), "spine": (26, 0, 0), "chest": (8, 0, 0), "head": (-16, 0, 0)},
          arm_pose("L", shoulder=2, up_ry=64, up_rx=34, fore=68, hand=10, up_rz=-10) | arm_pose("R", shoulder=2, up_ry=64, up_rx=34, fore=68, hand=10, up_rz=-10))
J_SWING = P(leg("L", -18, 62, -20) | leg("R", -18, 62, -20),
            {"hips": (2, 0, 0), "_loc": (0, 0, -0.04), "spine": (16, 0, 0), "chest": (4, 0, 0), "head": (-8, 0, 0)},
            arm_pose("L", up_ry=58, up_rx=8, fore=18) | arm_pose("R", up_ry=58, up_rx=8, fore=18))
J_TAKEOFF = P(leg("L", 4, 2, -34) | leg("R", 4, 2, -34),
              {"hips": (0, 0, 0), "_loc": (0, 0, 0.03), "spine": (-6, 0, 0), "chest": (-2, 0, 0), "head": (-2, 0, 0)},
              arm_pose("L", shoulder=-6, up_ry=50, up_rx=-96, fore=20, hand=2) | arm_pose("R", shoulder=-6, up_ry=50, up_rx=-96, fore=20, hand=2))
J_RISE = P(leg("L", -8, 18, -22) | leg("R", -8, 18, -22),
           {"hips": (-2, 0, 0), "_loc": (0, 0, 0.20), "spine": (2, 0, 0), "head": (-4, 0, 0)},
           arm_pose("L", shoulder=-10, up_ry=44, up_rx=-150, fore=16, hand=2) | arm_pose("R", shoulder=-10, up_ry=44, up_rx=-150, fore=16, hand=2))
J_APEX = P(leg("L", -42, 80, 8) | leg("R", -42, 80, 8),
           {"hips": (4, 0, 0), "_loc": (0, 0, 0.30), "spine": (9, 0, 0), "chest": (2, 0, 0), "head": (-6, 0, 0)},
           arm_pose("L", shoulder=-12, up_ry=38, up_rx=-138, fore=28, hand=4) | arm_pose("R", shoulder=-12, up_ry=38, up_rx=-138, fore=28, hand=4))
J_FALL = P(leg("L", -14, 26, 4) | leg("R", -14, 26, 4),
           {"hips": (2, 0, 0), "_loc": (0, 0, 0.14), "spine": (6, 0, 0), "head": (4, 0, 0)},
           arm_pose("L", shoulder=-4, up_ry=52, up_rx=-60, fore=22, hand=4) | arm_pose("R", shoulder=-4, up_ry=52, up_rx=-60, fore=22, hand=4))
J_TOUCH = P(leg("L", -26, 56, 8) | leg("R", -26, 56, 8),
            {"hips": (2, 0, 0), "_loc": (0, 0, 0.01), "spine": (12, 0, 0), "head": (2, 0, 0)},
            arm_pose("L", shoulder=2, up_ry=58, up_rx=-104, fore=12, hand=4) | arm_pose("R", shoulder=2, up_ry=58, up_rx=-104, fore=12, hand=4))
J_SQUASH = P(leg("L", -40, 114, -34) | leg("R", -40, 114, -34),
             {"hips": (6, 0, 0), "_loc": (0, 0, -0.125), "spine": (34, 0, 0), "chest": (10, 0, 0), "head": (-16, 0, 0)},
             arm_pose("L", shoulder=4, up_ry=58, up_rx=-82, fore=28, hand=6) | arm_pose("R", shoulder=4, up_ry=58, up_rx=-82, fore=28, hand=6))
J_REB = P(leg("L", -12, 24, -6) | leg("R", -12, 24, -6),
          {"hips": (1, 0, 0), "_loc": (0, 0, -0.012), "spine": (6, 0, 0), "head": (-2, 0, 0)},
          arm_pose("L", up_ry=68, up_rx=4, fore=16) | arm_pose("R", up_ry=68, up_rx=4, fore=16))
J_SETTLE = P(leg("L", -2, 4, 0) | leg("R", -2, 4, 0),
             {"hips": (0, 0, 0), "_loc": (0, 0, 0.004), "spine": (-1, 0, 0), "head": (1, 0, 0)},
             arm_pose("L", up_ry=72, up_rx=-6, fore=11) | arm_pose("R", up_ry=72, up_rx=-6, fore=11))
JUMP = [(0, J0), (6, J_DIP), (12, J_ANT), (14, J_ANT), (18, J_SWING), (21, J_TAKEOFF), (26, J_RISE),
        (32, J_APEX), (37, J_FALL), (40, J_TOUCH), (44, J_SQUASH), (46, J_SQUASH), (53, J_REB), (60, J_SETTLE), (68, J0)]


# ============================================================ WAVE v3 (one-shot, 72f)
def wave_pose(up_rz, up_ry, fore_ry, fore_twist, hand_ry, tilt=1.0, bounce=0.0, fingers=0.0, shoulder=-8.0):
    """Arm reaches forward toward the viewer; elbow bend via fore_ry lifts the forearm,
    which turns the palm flat to the camera. fore_twist swings the forearm side to side."""
    return P(
        {"spine": (2, -2.2 * tilt, 0), "chest": (-0.5, -1.4 * tilt, 0),
         "head": (1.0, -4.5 * tilt, 4.0 * tilt), "hips": (0, -1.2 * tilt, 0),
         "_loc": (-0.005 * tilt, 0, bounce)},
        arm_pose("L", shoulder=shoulder * tilt, up_ry=up_ry, up_rx=0, up_rz=up_rz, fore=0,
                 fore_twist=fore_twist, fore_ry=fore_ry, hand=0, hand_ry=hand_ry, fingers=fingers),
        arm_pose("R", shoulder=10, up_ry=70.5, up_rx=-4, fore=13, hand=5),
        {"_hs": 1.0},
    )


WAVE = [(0, base()),
        (5, merge(arm_pose("L", up_ry=60, up_rz=-20, fore=14), arm_pose("R", up_ry=70.5, fore=13), {"spine": (3, -0.5, 0)})),
        (9, wave_pose(-54, 16, -42, 0, 0, tilt=0.6, bounce=0.004, fingers=18)),
        (14, wave_pose(-82, 8, -76, -28, -18, tilt=1.0, bounce=0.006, fingers=38)),
        (20, wave_pose(-82, 8, -68, 28, 18, tilt=1.06, fingers=38)),
        (26, wave_pose(-82, 8, -76, -28, -18, tilt=1.0, fingers=38)),
        (32, wave_pose(-82, 8, -68, 28, 18, tilt=1.06, fingers=38)),
        (38, wave_pose(-82, 8, -76, -28, -18, tilt=1.05, fingers=38)),
        (44, wave_pose(-82, 8, -72, 10, 6, tilt=1.02, fingers=30)),
        (50, wave_pose(-54, 16, -42, 0, 0, tilt=0.6, bounce=0.003, fingers=18)),
        (56, merge(arm_pose("L", up_ry=62, up_rz=-16, fore=14), arm_pose("R", up_ry=70.5, fore=13), {"spine": (2.5, 0, 0)})),
        (62, base()),
        (72, base())]


# ============================================================ FALL v3 (one-shot, 72f)
def lying(hips_rx=-90, z=-0.160, y=0.13, arms=20, arm_rx=4, fore=12, hand=6,
          leg_l=(-12, 14, 0), leg_r=(-8, 10, 0), head_rx=-6, spine_rx=2):
    return P(
        {"hips": (hips_rx, 0, 0), "_loc": (0, y, z), "spine": (spine_rx, 0, 0), "head": (head_rx, 0, 0)},
        leg("L", *leg_l) | leg("R", *leg_r),
        arm_pose("L", shoulder=0, up_ry=arms, up_rx=arm_rx, fore=fore, hand=hand)
        | arm_pose("R", shoulder=0, up_ry=arms, up_rx=arm_rx, fore=fore, hand=hand),
    )


F_SLIP = P(leg("L", -24, 10, 10) | leg("R", 6, 8, -4),
           {"hips": (-10, 0, 0), "_loc": (0, 0.01, -0.01), "spine": (-8, 0, 0), "head": (8, 0, 0)},
           arm_pose("L", shoulder=2, up_ry=46, up_rx=-70, fore=24, hand=4)
           | arm_pose("R", shoulder=2, up_ry=46, up_rx=-56, fore=20, hand=4))
F_AIR1 = P(leg("L", -44, 26, 12) | leg("R", -22, 20, 8),
           {"hips": (-38, 0, 0), "_loc": (0, 0.05, 0.035), "spine": (-10, 0, 0), "head": (12, 0, 0)},
           arm_pose("L", shoulder=-4, up_ry=40, up_rx=-130, fore=28, hand=4)
           | arm_pose("R", shoulder=-4, up_ry=40, up_rx=-118, fore=24, hand=4))
F_AIR2 = P(leg("L", -52, 34, 10) | leg("R", -32, 26, 8),
           {"hips": (-68, 0, 0), "_loc": (0, 0.10, 0.0), "spine": (-6, 0, 0), "head": (16, 0, 0)},
           arm_pose("L", shoulder=-6, up_ry=32, up_rx=-110, fore=22, hand=4)
           | arm_pose("R", shoulder=-6, up_ry=32, up_rx=-100, fore=20, hand=4))
F_HIT = lying(-90, -0.160, 0.13, arms=28, arm_rx=10, fore=10, leg_l=(-34, 34, 4), leg_r=(-26, 28, 4), head_rx=10, spine_rx=4)
F_BOUNCE = lying(-85, -0.125, 0.13, arms=18, arm_rx=-22, fore=20, leg_l=(-44, 48, 8), leg_r=(-34, 38, 6), head_rx=-20, spine_rx=-2)
F_SET1 = lying(-89, -0.158, 0.13, arms=22, arm_rx=0, fore=14, leg_l=(-20, 24, 0), leg_r=(-14, 18, 0), head_rx=-8, spine_rx=2)
F_LIMB = lying(-90, -0.160, 0.13, arms=18, arm_rx=6, fore=12, leg_l=(-16, 18, 0), leg_r=(-10, 12, 0), head_rx=-10, spine_rx=2)
F_REST = lying(-90, -0.160, 0.13, arms=20, arm_rx=4, fore=12, leg_l=(-12, 14, 0), leg_r=(-8, 10, 0), head_rx=-6, spine_rx=2)
F_REST2 = lying(-90, -0.160, 0.13, arms=21, arm_rx=4, fore=12, leg_l=(-11, 13, 0), leg_r=(-7, 9, 0), head_rx=-5, spine_rx=2)
F_LIFT = lying(-87, -0.156, 0.13, arms=34, arm_rx=20, fore=44, leg_l=(-18, 22, 0), leg_r=(-12, 16, 0), head_rx=18, spine_rx=-4)
F_PROP = P(leg("L", -52, 72, 10) | leg("R", -44, 62, 8),
           {"hips": (-68, 0, 0), "_loc": (0, 0.10, -0.125), "spine": (14, 0, 0), "head": (14, 0, 0)},
           arm_pose("L", shoulder=0, up_ry=46, up_rx=34, fore=50, hand=6) | arm_pose("R", shoulder=0, up_ry=46, up_rx=34, fore=50, hand=6))
F_SIT = P(leg("L", -80, 22, 12) | leg("R", -74, 18, 10),
          {"hips": (-28, 0, 0), "_loc": (0, 0.04, -0.085), "spine": (24, 0, 0), "head": (2, 0, 0)},
          arm_pose("L", shoulder=4, up_ry=62, up_rx=-30, fore=32, hand=6) | arm_pose("R", shoulder=4, up_ry=62, up_rx=-30, fore=32, hand=6))
F_CROUCH = P(leg("L", -34, 104, -30) | leg("R", -34, 104, -30),
             {"hips": (4, 0, 0), "_loc": (0, 0, -0.10), "spine": (26, 0, 0), "chest": (6, 0, 0), "head": (-14, 0, 0)},
             arm_pose("L", up_ry=62, up_rx=-24, fore=32, hand=6) | arm_pose("R", up_ry=62, up_rx=-24, fore=32, hand=6))
F_RISE = P(leg("L", -12, 26, -6) | leg("R", -12, 26, -6),
           {"hips": (1, 0, 0), "_loc": (0, 0, -0.015), "spine": (7, 0, 0), "head": (-2, 0, 0)},
           arm_pose("L", up_ry=68, up_rx=-6, fore=16) | arm_pose("R", up_ry=68, up_rx=-6, fore=16))
FALL = [(0, base()), (5, F_SLIP), (11, F_AIR1), (17, F_AIR2), (23, F_HIT), (28, F_BOUNCE), (34, F_SET1),
        (40, F_LIMB), (48, F_REST), (57, F_REST2), (64, F_LIFT), (72, F_PROP), (82, F_SIT),
        (92, F_CROUCH), (100, F_RISE), (108, base())]



# ============================================================ DROP (one-shot, 96f): falls from above, lands, gets up, shakes off
D0 = P(leg("L", -6, 18, -10) | leg("R", 6, 22, -8),
       {"hips": (-6, 0, 0), "_loc": (0, 0, 0.62), "spine": (-4, 0, 0), "head": (6, 0, 0)},
       arm_pose("L", shoulder=-8, up_ry=44, up_rx=-140, fore=24, hand=4) | arm_pose("R", shoulder=-8, up_ry=44, up_rx=-140, fore=24, hand=4))
D_FALL1 = P(leg("L", -18, 28, -12) | leg("R", 14, 34, -10),
            {"hips": (-4, 0, 0), "_loc": (0, 0, 0.47), "spine": (-8, 0, 0), "head": (8, 0, 0)},
            arm_pose("L", shoulder=-10, up_ry=34, up_rx=-152, fore=16, hand=2) | arm_pose("R", shoulder=-10, up_ry=34, up_rx=-152, fore=16, hand=2))
D_FALL2 = P(leg("L", -12, 24, -8) | leg("R", 8, 28, -8),
            {"hips": (0, 0, 0), "_loc": (0, 0, 0.30), "spine": (-4, 0, 0), "head": (4, 0, 0)},
            arm_pose("L", shoulder=-6, up_ry=46, up_rx=-110, fore=24, hand=4) | arm_pose("R", shoulder=-6, up_ry=46, up_rx=-110, fore=24, hand=4))
# Feet stay FLAT on the floor: foot rotation cancels hips + thigh + shin
# (otherwise the shoe tips onto its toe, ground clamp lifts the whole body and it looks like tiptoeing).
D_PRELAND = P(leg("L", -14, 20, -6) | leg("R", -14, 20, -6),
              {"hips": (2, 0, 0), "_loc": (0, 0, 0.12), "spine": (6, 0, 0), "head": (0, 0, 0)},
              arm_pose("L", up_ry=56, up_rx=-50, fore=22, hand=4) | arm_pose("R", up_ry=56, up_rx=-50, fore=22, hand=4))
D_HIT = P(leg("L", -22, 48, -29) | leg("R", -22, 48, -29),
          {"hips": (3, 0, 0), "_loc": (0, 0, -0.018), "spine": (14, 0, 0), "head": (-6, 0, 0)},
          arm_pose("L", up_ry=58, up_rx=-30, fore=26, hand=4) | arm_pose("R", up_ry=58, up_rx=-30, fore=26, hand=4))
D_SQUASH = P(leg("L", -36, 108, -76) | leg("R", -36, 108, -76),
             {"hips": (4, 0, 0), "_loc": (0, 0, -0.082), "spine": (28, 0, 0), "chest": (8, 0, 0), "head": (-16, 0, 0)},
             arm_pose("L", up_ry=60, up_rx=-10, fore=38, hand=6) | arm_pose("R", up_ry=60, up_rx=-10, fore=38, hand=6))
D_UP = P(leg("L", -12, 24, -13) | leg("R", -12, 24, -13),
         {"hips": (1, 0, 0), "_loc": (0, 0, -0.008), "spine": (8, 0, 0), "head": (-2, 0, 0)},
         arm_pose("L", up_ry=68, up_rx=0, fore=16) | arm_pose("R", up_ry=68, up_rx=0, fore=16))


def shake(sign, amount=1.0):
    return P(
        {"spine": (2, 7 * sign * amount, 2 * sign), "chest": (0, 4 * sign * amount, 0),
         "neck": (0, 4 * sign * amount, 0), "head": (0.5, 8 * sign * amount, 28 * sign * amount),
         "hips": (0, 5 * sign * amount, 0), "_loc": (0.025 * sign * amount, 0, 0)},
        arm_pose("L", shoulder=2, up_ry=46 - 8 * sign * amount, up_rx=-8, fore=30, hand=10)
        | arm_pose("R", shoulder=2, up_ry=46 + 8 * sign * amount, up_rx=-8, fore=30, hand=10),
    )


D_BRUSH_L1 = P({"spine": (8, 2, 5), "chest": (2, 0, 3), "head": (15, -2, 8)},
               arm_pose("L", shoulder=2, up_ry=34, up_rx=-52, up_rz=-24, fore=106, hand=-18)
               | arm_pose("R", shoulder=10, up_ry=68, up_rx=-4, fore=14, hand=5))
D_BRUSH_L2 = P({"spine": (7, -1, -3), "chest": (2, 0, -2), "head": (13, 0, -4)},
               arm_pose("L", shoulder=4, up_ry=42, up_rx=-46, up_rz=-2, fore=92, hand=-8)
               | arm_pose("R", shoulder=10, up_ry=68, up_rx=-4, fore=14, hand=5))
D_BRUSH_R1 = P({"spine": (8, -2, -5), "chest": (2, 0, -3), "head": (15, 2, -8)},
               arm_pose("R", shoulder=2, up_ry=34, up_rx=-52, up_rz=-24, fore=106, hand=-18)
               | arm_pose("L", shoulder=10, up_ry=68, up_rx=-4, fore=14, hand=5))
D_BRUSH_R2 = P({"spine": (7, 1, 3), "chest": (2, 0, 2), "head": (13, 0, 4)},
               arm_pose("R", shoulder=4, up_ry=42, up_rx=-46, up_rz=-2, fore=92, hand=-8)
               | arm_pose("L", shoulder=10, up_ry=68, up_rx=-4, fore=14, hand=5))
D_CALM = base()
DROP = [(0, D0), (5, D_FALL1), (10, D_FALL2), (15, D_PRELAND), (18, D_HIT), (22, D_SQUASH), (29, D_UP),
        (35, D_CALM), (39, shake(1)), (43, shake(-1)), (47, shake(1, 0.75)), (51, shake(-1, 0.75)),
        (56, D_CALM), (60, D_BRUSH_L1), (64, D_BRUSH_L2), (68, D_BRUSH_L1), (72, D_BRUSH_R1),
        (76, D_BRUSH_R2), (80, D_BRUSH_R1), (85, D_CALM), (95, D_CALM), (104, D_CALM)]


# ============================================================ HERODROP (one-shot, 102f): hero page
# Root motion is INSIDE the clip (one source of truth): frames 0..24 are a gravity fall
# from above the camera frustum down to the floor, then squash, recover, shake off, brush.
HERO_H = 2.25
HERO_FALL_F = 24
HERO_LAND_Z = -0.018  # matches D_HIT crouch: legs bent, soles flat on the floor


def _fall_key(frame, pose):
    k = frame / HERO_FALL_F
    z = HERO_LAND_Z + (HERO_H - HERO_LAND_Z) * (1.0 - k * k)
    p = dict(pose)
    p["_loc"] = (0.0, 0.0, z)
    return p


def grounded(pose):
    """Mark a key pose to be planted exactly on y=0 (can lower or lift hips)."""
    p = dict(pose)
    p["_ground"] = True
    return p


HERO_AIR_UP = P(leg("L", -18, 28, -12) | leg("R", 14, 34, -10),
                {"hips": (-4, 0, 0), "spine": (-8, 0, 0), "head": (8, 0, 0)},
                arm_pose("L", shoulder=-10, up_ry=32, up_rx=-154, fore=14, hand=2)
                | arm_pose("R", shoulder=-10, up_ry=32, up_rx=-154, fore=14, hand=2))
HERO_AIR_FLAIL = P(leg("L", -16, 30, -8) | leg("R", 12, 32, -8),
                  {"hips": (-2, 0, 0), "spine": (-6, 0, 0), "head": (6, 0, 0)},
                  arm_pose("L", shoulder=-9, up_ry=38, up_rx=-144, fore=18, hand=3)
                  | arm_pose("R", shoulder=-9, up_ry=38, up_rx=-144, fore=18, hand=3))
HERO_AIR_OPEN = P(leg("L", -14, 26, -6) | leg("R", 10, 28, -6),
                  {"hips": (0, 0, 0), "spine": (-3, 0, 0), "head": (3, 0, 0)},
                  arm_pose("L", shoulder=-6, up_ry=46, up_rx=-112, fore=22, hand=4)
                  | arm_pose("R", shoulder=-6, up_ry=46, up_rx=-112, fore=22, hand=4))
HERO_DROP = [
    (0, _fall_key(0, HERO_AIR_UP)),
    (4, _fall_key(4, HERO_AIR_FLAIL)),
    (8, _fall_key(8, HERO_AIR_FLAIL)),
    (12, _fall_key(12, HERO_AIR_OPEN)),
    (16, _fall_key(16, D_PRELAND)),
    (20, _fall_key(20, D_PRELAND)),
    (22, _fall_key(22, D_PRELAND)),
    (24, grounded(_fall_key(24, D_HIT))),
    (28, grounded(D_SQUASH)), (35, grounded(D_UP)), (41, grounded(D_CALM)),
    (45, grounded(shake(1))), (49, grounded(shake(-1))),
    (53, grounded(shake(1, 0.75))), (57, grounded(shake(-1, 0.75))),
    (62, grounded(D_CALM)),
    (66, grounded(D_BRUSH_L1)), (70, grounded(D_BRUSH_L2)), (74, grounded(D_BRUSH_L1)),
    (78, grounded(D_BRUSH_R1)), (82, grounded(D_BRUSH_R2)), (86, grounded(D_BRUSH_R1)),
    (91, grounded(D_CALM)), (102, grounded(D_CALM)),
]


# ============================================================ SITDROP (one-shot, 80f): drops from above, lands on the butt facing the camera, gets up
def _sit_arms(up_rx, up_ry, fore, hand=6):
    return arm_pose("L", shoulder=4, up_ry=up_ry, up_rx=up_rx, fore=fore, hand=hand) | arm_pose("R", shoulder=4, up_ry=up_ry, up_rx=up_rx, fore=fore, hand=hand)


S_AIR = P(leg("L", -35, 40, 6) | leg("R", -32, 44, 6),
          {"hips": (-8, 0, 0), "_loc": (0, 0, 1.15), "spine": (-4, 0, 0), "head": (6, 0, 0)},
          _sit_arms(-140, 40, 24, 4))
S_AIR2 = P(leg("L", -55, 30, 8) | leg("R", -52, 34, 8),
           {"hips": (-10, 0, 0), "_loc": (0, 0, 0.85), "spine": (-2, 0, 0), "head": (6, 0, 0)},
           _sit_arms(-128, 40, 26, 4))
S_AIR3 = P(leg("L", -70, 24, 10) | leg("R", -68, 26, 10),
           {"hips": (-12, 0, 0), "_loc": (0, 0, 0.50), "spine": (0, 0, 0), "head": (4, 0, 0)},
           _sit_arms(-100, 44, 30, 4))
S_PRELAND = P(leg("L", -78, 20, 10) | leg("R", -76, 22, 10),
              {"hips": (-12, 0, 0), "_loc": (0, 0, 0.16), "spine": (4, 0, 0), "head": (0, 0, 0)},
              _sit_arms(-60, 48, 24, 4))
S_HIT = P(leg("L", -82, 18, 10) | leg("R", -80, 20, 10),
          {"hips": (-14, 0, 0), "_loc": (0, 0, -0.14), "spine": (6, 0, 0), "head": (4, 0, 0)},
          _sit_arms(-36, 50, 26, 6))
S_BOUNCE = P(leg("L", -86, 24, 10) | leg("R", -84, 26, 10),
             {"hips": (-8, 0, 0), "_loc": (0, 0, -0.115), "spine": (-2, 0, 0), "head": (-6, 0, 0)},
             _sit_arms(-10, 54, 24, 6))
S_SIT = P(leg("L", -86, 14, 8) | leg("R", -84, 16, 8),
          {"hips": (-12, 0, 0), "_loc": (0, 0, -0.172), "spine": (2, 0, 0), "head": (0, 0, 0)},
          _sit_arms(16, 58, 22, 6))
S_LEAN = P(leg("L", -74, 58, -14) | leg("R", -72, 56, -12),
           {"hips": (-18, 0, 0), "_loc": (0, 0, -0.12), "spine": (30, 0, 0), "head": (6, 0, 0)},
           _sit_arms(-40, 54, 40, 6))
S_PUSH = P(leg("L", -40, 96, -30) | leg("R", -38, 94, -28),
           {"hips": (2, 0, 0), "_loc": (0, 0, -0.07), "spine": (22, 0, 0), "head": (-6, 0, 0)},
           _sit_arms(-26, 58, 30, 6))
S_CROUCH = P(leg("L", -34, 104, -30) | leg("R", -34, 104, -30),
             {"hips": (4, 0, 0), "_loc": (0, 0, -0.09), "spine": (24, 0, 0), "chest": (6, 0, 0), "head": (-12, 0, 0)},
             _sit_arms(-20, 60, 30, 6))
S_UP = P(leg("L", -12, 24, -6) | leg("R", -12, 24, -6),
         {"hips": (1, 0, 0), "_loc": (0, 0, -0.012), "spine": (8, 0, 0), "head": (-2, 0, 0)},
         arm_pose("L", up_ry=68, up_rx=0, fore=16) | arm_pose("R", up_ry=68, up_rx=0, fore=16))
SITDROP = [(0, S_AIR), (4, S_AIR2), (8, S_AIR3), (11, S_PRELAND), (14, S_HIT), (18, S_BOUNCE), (24, S_SIT),
           (32, S_SIT), (38, S_LEAN), (46, S_PUSH), (52, S_CROUCH), (60, S_UP), (68, base()), (80, base())]


# ============================================================ DANCE (loop, 96f = 8 beats)
def dance_beat(side, height=0.0):
    """side=+1: weight and arm pump on the character's left (+X)."""
    s = side
    return P(
        {"hips": (0, 6.5 * s, 4 * s), "_loc": (0.022 * s, 0, -0.03 + height),
         "spine": (3, -4.5 * s, -3 * s), "chest": (0, -3.5 * s, -2 * s),
         "head": (1, 5 * s, -5 * s)},
        arm_pose("L" if s > 0 else "R", shoulder=-10, up_ry=-52, up_rx=-4, fore=14, hand=14),
        arm_pose("R" if s > 0 else "L", shoulder=10, up_ry=68, up_rx=0, fore=20, hand=6),
        leg("L", -14 - 8 * (s < 0), 26 + 10 * (s < 0), -8, thigh_ry=2 * s)
        | leg("R", -14 - 8 * (s > 0), 26 + 10 * (s > 0), -8, thigh_ry=2 * s),
    )


def dance_up(side):
    return P(
        {"hips": (0, 2.5 * side, 1.5 * side), "_loc": (0.008 * side, 0, 0.03),
         "spine": (1, -1.5 * side, -1 * side), "head": (-2, 1.5 * side, -1.5 * side)},
        arm_pose("L", shoulder=-4, up_ry=-26 if side > 0 else 68, up_rx=-16 if side > 0 else -2, fore=30 if side > 0 else 20, hand=8),
        arm_pose("R", shoulder=-4, up_ry=-26 if side < 0 else 68, up_rx=-16 if side < 0 else -2, fore=30 if side < 0 else 20, hand=8),
        leg("L", -4, 14, -4, thigh_ry=1 * side) | leg("R", -4, 14, -4, thigh_ry=1 * side),
    )


def _d_pose(up_l, up_r, fore, crouch, dz, spine_x=2.0, twist=0.0):
    return P(
        {"spine": (spine_x, 0, 2.5 * twist), "chest": (spine_x * 0.3, 0, 1.5 * twist),
         "head": (-spine_x * 0.4, 0, -2.0 * twist), "hips": (0, 0, 3.0 * twist), "_loc": (0, 0, dz)},
        leg("L", -crouch, crouch * 2.2, -crouch * 0.6) | leg("R", -crouch, crouch * 2.2, -crouch * 0.6),
        arm_pose("L", shoulder=-8, up_ry=up_l, up_rx=-10, fore=fore, hand=10)
        | arm_pose("R", shoulder=-8, up_ry=up_r, up_rx=-10, fore=fore, hand=10),
    )


def _disco(side, twist=0.0, crouch=16, dz=0.0):
    """Lean and point diagonally up-out with the arm on `side`, other hand on the hip."""
    up, hip = ("L", "R") if side > 0 else ("R", "L")
    return P(
        {"hips": (0, 8.0 * side, 6.0 * twist), "spine": (-3, -6.0 * side, -4.0 * twist),
         "chest": (-1, -2.5 * side, -2.0 * twist), "head": (-3, 5.0 * side, -4.0 * twist), "_loc": (0.02 * side, 0, dz)},
        leg("L", -crouch - 6 * (side < 0), 2.2 * (crouch + 6 * (side < 0)), -0.6 * crouch)
        | leg("R", -crouch - 6 * (side > 0), 2.2 * (crouch + 6 * (side > 0)), -0.6 * crouch),
        arm_pose(up, shoulder=-10, up_ry=-42, up_rx=-16, fore=8, hand=12, fore_twist=-8)
        | arm_pose(hip, shoulder=8, up_ry=62, up_rx=4, fore=78, hand=8),
    )


def _bounce(up_ry, fore, up_rx, crouch, dz, spine_x=2.0, up_rz=0.0):
    return P(
        {"spine": (spine_x, 0, 0), "chest": (spine_x * 0.3, 0, 0), "head": (-spine_x * 0.4, 0, 0), "_loc": (0, 0, dz)},
        leg("L", -crouch, 2.2 * crouch, -0.6 * crouch) | leg("R", -crouch, 2.2 * crouch, -0.6 * crouch),
        arm_pose("L", shoulder=6, up_ry=up_ry, up_rx=up_rx, fore=fore, hand=8, up_rz=up_rz)
        | arm_pose("R", shoulder=6, up_ry=up_ry, up_rx=up_rx, fore=fore, hand=8, up_rz=up_rz),
    )


D_TWIST = P(
    {"hips": (0, 4, 14), "spine": (6, -4, -12), "chest": (2, 0, -6), "head": (0, 3, 10), "_loc": (0.02, 0, -0.03)},
    leg("L", -22, 48, -14) | leg("R", -16, 36, -10),
    arm_pose("L", shoulder=2, up_ry=52, up_rx=-8, fore=34, up_rz=-34, hand=8)
    | arm_pose("R", shoulder=2, up_ry=58, up_rx=-4, fore=40, up_rz=-34, hand=8),
)
D_BOW = P(
    {"spine": (26, 0, 0), "chest": (8, 0, 0), "head": (-14, 0, 0), "_loc": (0, 0, -0.075)},
    leg("L", -38, 86, -30) | leg("R", -38, 86, -30),
    arm_pose("L", shoulder=4, up_ry=62, up_rx=34, fore=30, hand=6)
    | arm_pose("R", shoulder=4, up_ry=62, up_rx=34, fore=30, hand=6),
)
D_KICK = P(
    {"hips": (-4, 3, -6), "spine": (-8, -2, 5), "chest": (-3, 0, 3), "head": (-6, 2, -4), "_loc": (0, 0, 0.01)},
    leg("L", -54, 66, 10) | leg("R", 4, 6, 0),
    arm_pose("L", shoulder=2, up_ry=24, up_rx=8, fore=30, hand=8)
    | arm_pose("R", shoulder=2, up_ry=24, up_rx=8, fore=30, hand=8),
)
D_VEE = P(
    {"spine": (-6, 0, 0), "chest": (-2, 0, 0), "head": (-6, 0, 0), "_loc": (0, 0, 0.032)},
    leg("L", -4, 8, 8) | leg("R", -4, 8, 8),
    arm_pose("L", shoulder=-8, up_ry=-34, up_rx=-6, fore=4, hand=12, fore_twist=-8)
    | arm_pose("R", shoulder=-8, up_ry=-34, up_rx=-6, fore=4, hand=12, fore_twist=-8),
)
DANCE = [
    (0,  _disco(1, twist=1.0, crouch=14)),
    (12, _bounce(60, 96, -34, 34, -0.055, 12.0)),
    (24, _disco(-1, twist=-1.0, crouch=14)),
    (36, D_VEE),
    (48, D_TWIST),
    (60, D_BOW),
    (72, D_KICK),
    (84, _bounce(14, 18, -8, 24, -0.035, 6.0)),
    (96, _disco(1, twist=1.0, crouch=14)),
]


# ============================================================ HERO SYSTEM v2 (named clips)
# Idle_Breathing / Idle_Friendly are seamless loops.
def idle_friendly_pose(t):
    ph = 2 * math.pi * t
    br = math.sin(ph)
    sway = math.sin(ph + 0.55)
    tilt = math.sin(2 * ph + 0.4)
    return P(
        {"spine": (2.0 + 1.2 * br, 1.7 * sway, 0.8 * sway),
         "chest": (-1.0 * br, 0.9 * sway, 0),
         "neck": (0.5 * math.sin(ph - 0.55), 0, 0),
         "head": (0.8 - 1.1 * br, 2.2 * sway + 1.3 * tilt, -3.0 * sway),
         "hips": (0, 1.5 * sway, 0.6 * sway),
         "_loc": (0.006 * sway, 0, 0.005 * br + 0.002)},
        arm_pose("L", shoulder=10 + 1.2 * br, up_ry=68.5 + 1.8 * br + 1.2 * sway,
                 up_rx=-4 - 1.5 * sway, fore=15 + 3 * br + 2 * sway,
                 hand=5 + 2 * math.sin(ph - 0.8)),
        arm_pose("R", shoulder=10 + 1.2 * br, up_ry=68.5 + 1.8 * br - 1.2 * sway,
                 up_rx=-4 + 1.5 * sway, fore=15 + 3 * br - 2 * sway,
                 hand=5 + 2 * math.sin(ph - 0.8)),
    )


IDLE_FRIENDLY = [(f, idle_friendly_pose(f / 120.0)) for f in range(0, 121, 6)]


def _at_z(pose, z):
    p = dict(pose)
    p["_loc"] = (0.0, 0.0, z)
    return p


# In-place fall + landing + squash. Vertical fall is driven by characterRoot in Three.js;
# landing contact is at frame 24 (0.8 s), the clip ends crouched in D_SQUASH.
FL_AIR1 = P(leg("L", -18, 28, -12) | leg("R", 14, 34, -10),
            {"hips": (-4, 0, 0), "_loc": (0, 0, 0), "spine": (-8, 0, 0), "head": (8, 0, 0)},
            arm_pose("L", shoulder=-10, up_ry=32, up_rx=-154, fore=14, hand=2)
            | arm_pose("R", shoulder=-10, up_ry=32, up_rx=-154, fore=14, hand=2))
FL_AIR2 = P(leg("L", -16, 30, -8) | leg("R", 12, 32, -8),
            {"hips": (-2, 0, 0), "_loc": (0, 0, 0), "spine": (-6, 0, 0), "head": (6, 0, 0)},
            arm_pose("L", shoulder=-9, up_ry=38, up_rx=-144, fore=18, hand=3)
            | arm_pose("R", shoulder=-9, up_ry=38, up_rx=-144, fore=18, hand=3))
FL_AIR3 = P(leg("L", -14, 26, -6) | leg("R", 10, 28, -6),
            {"hips": (0, 0, 0), "_loc": (0, 0, 0), "spine": (-3, 0, 0), "head": (3, 0, 0)},
            arm_pose("L", shoulder=-6, up_ry=46, up_rx=-112, fore=22, hand=4)
            | arm_pose("R", shoulder=-6, up_ry=46, up_rx=-112, fore=22, hand=4))
FALL_LANDING = [
    (0, FL_AIR1), (5, FL_AIR2), (10, FL_AIR3),
    (16, _at_z(D_PRELAND, 0.0)), (20, _at_z(D_PRELAND, 0.0)),
    (24, grounded(D_HIT)), (28, grounded(D_SQUASH)), (32, grounded(D_SQUASH)),
]

# Get up from the landing squat with a weight shift and a small balance overshoot.
G_SHIFT = P(leg("L", -24, 72, -49) | leg("R", -24, 72, -49),
            {"hips": (2, 0, 0), "_loc": (0.01, 0, -0.04), "spine": (18, -3, 2),
             "chest": (4, -2, 0), "head": (-8, 2, -2)},
            arm_pose("L", shoulder=2, up_ry=62, up_rx=-26, fore=40, hand=6, fingers=12)
            | arm_pose("R", shoulder=2, up_ry=60, up_rx=-18, fore=46, hand=6, fingers=10))
G_RISE = P(leg("L", -14, 32, -18) | leg("R", -14, 32, -18),
           {"hips": (0, 0, 0), "_loc": (0, 0, -0.01), "spine": (8, 2, -1),
            "chest": (1, 1, 0), "head": (4, -1, 2)},
           arm_pose("L", up_ry=66, up_rx=2, fore=18, fingers=4)
           | arm_pose("R", up_ry=66, up_rx=2, fore=18, fingers=4))
G_OVER = P(leg("L", 2, 4, -5) | leg("R", 2, 4, -5),
           {"hips": (-1, 0, 0), "_loc": (0, 0, 0.006), "spine": (-1.5, 0, 0),
            "head": (-3, 0, 0)},
           arm_pose("L", up_ry=69, up_rx=-6, fore=14, hand=4)
           | arm_pose("R", up_ry=69, up_rx=-6, fore=14, hand=4))
G_SETTLE = P(leg("L", 0, 3, -2) | leg("R", 0, 3, -2),
             {"hips": (0, 0, 0), "_loc": (0, 0, 0.002), "spine": (2.5, 0, 0),
              "head": (0.5, 0, 0)},
             arm_pose("L", up_ry=70.5, up_rx=-4, fore=13, hand=5)
             | arm_pose("R", up_ry=70.5, up_rx=-4, fore=13, hand=5))
GET_UP = [
    (0, grounded(D_SQUASH)), (5, grounded(D_SQUASH)),
    (13, grounded(G_SHIFT)), (20, grounded(G_RISE)),
    (27, grounded(G_OVER)), (35, grounded(G_SETTLE)),
    (43, grounded(D_CALM)),
]

# Shake off + brush the T-shirt; starts and ends in the neutral base pose.
DUST_OFF = [
    (0, grounded(D_CALM)), (4, grounded(shake(1))), (8, grounded(shake(-1))),
    (12, grounded(shake(1, 0.75))), (16, grounded(shake(-1, 0.75))),
    (22, grounded(D_CALM)),
    (26, grounded(D_BRUSH_L1)), (30, grounded(D_BRUSH_L2)), (34, grounded(D_BRUSH_L1)),
    (38, grounded(D_BRUSH_R1)), (42, grounded(D_BRUSH_R2)), (46, grounded(D_BRUSH_R1)),
    (52, grounded(D_CALM)), (60, grounded(D_CALM)),
]

# Refined wave: slower two-beat greeting, wrist lag, body counter-sway, soft return.
WAVE_GREETING = [
    (0, base()),
    (6, merge(arm_pose("L", up_ry=60, up_rz=-22, fore=16, hand=4),
              arm_pose("R", up_ry=70.5, fore=13),
              {"spine": (2.6, -0.8, 0), "head": (0.5, -1.5, 1.5), "_loc": (0, 0, 0.003)})),
    (11, wave_pose(-66, 14, -54, -4, 2, tilt=0.72, bounce=0.004, fingers=22)),
    (16, wave_pose(-84, 6, -78, -26, -16, tilt=1.0, bounce=0.006, fingers=38)),
    (23, wave_pose(-84, 6, -70, 26, 16, tilt=1.04, bounce=0.002, fingers=38)),
    (30, wave_pose(-84, 6, -77, -22, -12, tilt=1.0, bounce=0.005, fingers=38)),
    (37, wave_pose(-84, 6, -73, 16, 8, tilt=1.02, bounce=0.002, fingers=34)),
    (44, wave_pose(-84, 6, -75, -8, -4, tilt=0.98, bounce=0.004, fingers=30)),
    (52, wave_pose(-66, 12, -54, 0, 4, tilt=0.69, bounce=0.003, fingers=24)),
    (60, merge(arm_pose("L", up_ry=62, up_rz=-16, fore=16, hand=4),
               arm_pose("R", up_ry=70.5, fore=13),
               {"spine": (2.4, -0.4, 0), "head": (0.2, -0.8, 0.8)})),
    (68, base()), (78, base()),
]


# Conversation gestures v2: elbows stay close to the body, hands work in the
# chest/waist zone with relaxed fingers and soft wrist lead — no stiff outstretched arms.
def talk_body(sway=0.0, nod=0.0, bounce=0.0, lean=0.0):
    return {
        "hips": (0, 1.2 * sway, 0.4 * sway), "_loc": (0.006 * sway, 0, bounce),
        "spine": (2.4 + 0.8 * nod, 1.6 * sway, 1.1 * lean),
        "chest": (0.4 * nod, 0.8 * sway, 0.6 * lean),
        "neck": (0.5 * nod, 0, 0),
        "head": (1.2 * nod - 0.6 * abs(sway), -1.8 * sway, 2.5 * lean),
    }


T1_HALF = merge(arm_pose("R", shoulder=4, up_ry=48, up_rx=12, up_rz=-72, fore=24, hand=6),
                arm_pose("L", up_ry=69, up_rx=-5, fore=16),
                {"spine": (2.5, 0.5, 0.2), "_loc": (0.002, 0, 0.002), "head": (1.0, -1.0, 1.0)})
T1_A = P(talk_body(sway=0.7, nod=-0.4, bounce=0.003, lean=0.4),
         arm_pose("R", shoulder=2, up_ry=22, up_rx=18, up_rz=-108, fore=26,
                  fore_twist=10, hand=12, hand_ry=8, fingers=4),
         arm_pose("L", shoulder=9, up_ry=68, up_rx=-6, fore=20, hand=6))
T1_B = P(talk_body(sway=0.9, nod=0.3, bounce=0.001, lean=0.7),
         arm_pose("R", shoulder=2, up_ry=30, up_rx=24, up_rz=-96, fore=34,
                  fore_twist=-6, hand=8, hand_ry=-2, fingers=8),
         arm_pose("L", shoulder=9, up_ry=67, up_rx=-4, fore=18, hand=6))
T1_C = P(talk_body(sway=0.6, nod=0.1, bounce=0.004, lean=0.5),
         arm_pose("R", shoulder=2, up_ry=25, up_rx=20, up_rz=-102, fore=30,
                  fore_twist=4, hand=10, hand_ry=4, fingers=6),
         arm_pose("L", shoulder=9, up_ry=68, up_rx=-5, fore=19, hand=6))
TALK1 = [(0, base()), (8, T1_HALF), (17, T1_A), (28, T1_B), (39, T1_C),
         (50, T1_B), (61, T1_A), (72, T1_HALF), (84, base())]

T2_HALF = merge(arm_pose("L", shoulder=4, up_ry=48, up_rx=12, up_rz=-72, fore=24, hand=6),
                arm_pose("R", up_ry=69, up_rx=-5, fore=16),
                {"spine": (2.5, -0.5, -0.2), "_loc": (-0.002, 0, 0.002), "head": (1.0, 1.0, -1.0)})
T2_A = P(talk_body(sway=-0.7, nod=-0.4, bounce=0.003, lean=-0.4),
         arm_pose("L", shoulder=2, up_ry=24, up_rx=18, up_rz=-106, fore=28,
                  fore_twist=-10, hand=12, hand_ry=-8, fingers=4),
         arm_pose("R", shoulder=9, up_ry=68, up_rx=-6, fore=20, hand=6))
T2_B = P(talk_body(sway=-0.9, nod=0.3, bounce=0.001, lean=-0.7),
         arm_pose("L", shoulder=2, up_ry=32, up_rx=24, up_rz=-94, fore=36,
                  fore_twist=6, hand=8, hand_ry=2, fingers=8),
         arm_pose("R", shoulder=9, up_ry=67, up_rx=-4, fore=18, hand=6))
T2_C = P(talk_body(sway=-0.6, nod=0.1, bounce=0.004, lean=-0.5),
         arm_pose("L", shoulder=2, up_ry=27, up_rx=20, up_rz=-101, fore=31,
                  fore_twist=-4, hand=10, hand_ry=-4, fingers=6),
         arm_pose("R", shoulder=9, up_ry=68, up_rx=-5, fore=19, hand=6))
TALK2 = [(0, base()), (8, T2_HALF), (18, T2_A), (29, T2_B), (40, T2_C),
         (51, T2_B), (62, T2_A), (74, T2_HALF), (86, base())]

T3_HALF = merge(arm_pose("L", up_ry=58, up_rx=10, up_rz=-52, fore=24, hand=6),
                arm_pose("R", up_ry=58, up_rx=8, up_rz=-52, fore=22, hand=6),
                {"spine": (2.5, 0.1, 0), "_loc": (0, 0, 0.002)})
T3_A = P(talk_body(sway=0.1, nod=0.5, bounce=0.004, lean=0.1),
         arm_pose("L", shoulder=2, up_ry=42, up_rx=22, up_rz=-100, fore=30, hand=10, fingers=4),
         arm_pose("R", shoulder=2, up_ry=30, up_rx=20, up_rz=-106, fore=26, hand=8, fingers=4))
T3_B = P(talk_body(sway=0.3, nod=0.0, bounce=0.002, lean=0.35),
         arm_pose("L", shoulder=2, up_ry=34, up_rx=24, up_rz=-94, fore=40, hand=16, fingers=8),
         arm_pose("R", shoulder=2, up_ry=22, up_rx=22, up_rz=-100, fore=36, hand=14, fingers=8))
TALK3 = [(0, base()), (9, T3_HALF), (18, T3_A), (29, T3_B), (40, T3_A),
         (51, T3_B), (62, T3_A), (74, T3_HALF), (88, base())]


# ------------------------------------------------------------ DEVTOOLS BUTTON GAG
# Reaches behind the right hip (back pocket), pulls out the red button, presents it,
# presses it with the left hand, then stows it back into the same back pocket.
PB_POCKET = P({"hips": (2, 0, -2), "spine": (5, 1, -10), "chest": (1, 0, -6),
               "head": (3, 0, -16)},
              arm_pose("R", shoulder=4, up_ry=78, up_rx=95, up_rz=-25, fore=118,
                       fore_ry=-30, hand=-8),
              arm_pose("L"))
PB_DIG = P({"hips": (2, 0, -2), "spine": (6, 1, -11), "chest": (1, 0, -6),
            "head": (4, 0, -18)},
           arm_pose("R", shoulder=4, up_ry=76, up_rx=90, up_rz=-25, fore=124,
                    fore_ry=-34, hand=-8),
           arm_pose("L"))
PB_HOLD = P({"spine": (4, 0, 2), "chest": (1, 0, 1), "neck": (1, 0, 0),
             "head": (4, 0, 0)},
            arm_pose("R", shoulder=2, up_ry=30, up_rx=30, up_rz=-110, fore=20, hand=-10, fingers=4),
            arm_pose("L"))
PB_PULL = P({"spine": (4, 0, -4), "chest": (1, 0, -2), "head": (2, 0, -6)},
            arm_pose("R", shoulder=4, up_ry=52, up_rx=70, up_rz=-70, fore=70,
                     fore_ry=-10, hand=-8),
            arm_pose("L"))
PB_READY = P({"spine": (7, 0, 1), "chest": (2, 0, 0), "neck": (2, 0, 0),
              "head": (6, 0, 0)},
             arm_pose("R", shoulder=2, up_ry=30, up_rx=30, up_rz=-110, fore=20,
                      hand=-10, fingers=4),
             arm_pose("L", shoulder=2, up_ry=28, up_rx=10, up_rz=-117, fore=22, hand=12, fingers=4))
PB_PRESS = P({"spine": (11, 0, 1), "chest": (3, 0, 0), "neck": (2, 0, 0),
              "head": (11, 0, 0), "_loc": (0, 0, -0.004)},
             arm_pose("R", shoulder=2, up_ry=34, up_rx=32, up_rz=-110, fore=18,
                      hand=-10, fingers=4),
             arm_pose("L", shoulder=2, up_ry=34, up_rx=12, up_rz=-120, fore=26, hand=12, fingers=4))
PB_PRESS_HOLD = P({"spine": (10, 0, 1), "chest": (3, 0, 0), "neck": (2, 0, 0),
                   "head": (10, 0, 0), "_loc": (0, 0, -0.003)},
                  arm_pose("R", shoulder=2, up_ry=33, up_rx=31, up_rz=-110, fore=19,
                           hand=-10, fingers=4),
                  arm_pose("L", shoulder=2, up_ry=33, up_rx=11, up_rz=-119, fore=25,
                           hand=12, fingers=4))
PB_RELEASE = P({"spine": (6, 0, 1), "chest": (1, 0, 0), "head": (6, 0, 0)},
               arm_pose("R", shoulder=2, up_ry=30, up_rx=30, up_rz=-110, fore=20,
                        hand=-10, fingers=4),
               arm_pose("L", shoulder=4, up_ry=34, up_rx=2, up_rz=-112, fore=22,
                        hand=10, fingers=4))
PB_STOW_MID = P({"spine": (5, 0, -5), "chest": (1, 0, -3), "head": (3, 0, -8)},
                arm_pose("R", shoulder=4, up_ry=56, up_rx=58, up_rz=-70, fore=72,
                         fore_ry=-14, hand=-8),
                arm_pose("L", shoulder=6, up_ry=64, up_rx=-4, fore=18, hand=6))
PB_LEAVE = P({"spine": (4, 1, -6), "chest": (1, 0, -4), "head": (2, 0, -8)},
             arm_pose("R", shoulder=6, up_ry=68, up_rx=40, up_rz=-12, fore=44, hand=-4),
             arm_pose("L"))
PB_RETURN = P({"spine": (3, 0, -2), "chest": (0, 0, -1), "head": (1, 0, -2)},
              arm_pose("R", shoulder=8, up_ry=70, up_rx=8, up_rz=-2, fore=20, hand=2),
              arm_pose("L"))
BUTTON_GAG = [
    (0, grounded(base())),
    (8, grounded(merge(arm_pose("R", shoulder=6, up_ry=66, up_rx=42, up_rz=-10, fore=40, hand=-4),
                       arm_pose("L"), {"spine": (3, 1, -4), "head": (1, 0, -6)}))),
    (16, grounded(PB_POCKET)), (22, grounded(PB_DIG)),
    (30, grounded(PB_PULL)), (40, grounded(PB_HOLD)),
    (49, grounded(PB_READY)), (57, grounded(PB_PRESS)), (63, grounded(PB_PRESS_HOLD)),
    (70, grounded(PB_RELEASE)),
    (78, grounded(merge(arm_pose("R", shoulder=2, up_ry=30, up_rx=30, up_rz=-110, fore=20,
                                 hand=-10, fingers=4),
                        arm_pose("L", up_ry=60, up_rx=-4, fore=18),
                        {"spine": (4, 0, 0), "head": (4, 0, 0)}))),
    (86, grounded(PB_STOW_MID)), (94, grounded(PB_POCKET)), (100, grounded(PB_DIG)),
    (108, grounded(PB_LEAVE)), (116, grounded(PB_RETURN)),
    (126, grounded(base())), (134, grounded(base())),
]

# ============================================================ PHONE + SOFA (idle easter egg)
# Hand skeleton already present: hand.* -> fingers.* + palm.* (6 hand bones on 2 hands).
PHONE_R = arm_pose("R", shoulder=2, up_ry=30, up_rx=30, up_rz=-110, fore=20, hand=-10, fingers=4)
PHONE_L_REST = arm_pose("L", shoulder=2, up_ry=40, up_rx=30, up_rz=-100, fore=35, hand=8, fingers=4)
PHONE_L_TAP = arm_pose("L", shoulder=2, up_ry=30, up_rx=15, up_rz=-120, fore=20, hand=10, fingers=4)


def lerp_bone_pose(a, b, k):
    out = {}
    for key in set(a) | set(b):
        va = a.get(key, (0.0, 0.0, 0.0))
        vb = b.get(key, (0.0, 0.0, 0.0))
        out[key] = tuple(va[i] + (vb[i] - va[i]) * k for i in range(3))
    return out


def phone_hold_pose(t):
    ph = 2 * math.pi * t
    br = math.sin(ph)
    sw = math.sin(ph + 0.5)
    return P(
        {"spine": (4 + 0.9 * br, 1.2 * sw, 0.5 * sw), "chest": (2 + 0.4 * br, 0.7 * sw, 0),
         "neck": (4 + 0.5 * math.sin(ph - 0.4), 0, 0),
         "head": (14 - 1.2 * br, 1.2 * sw, 2 + 1.2 * sw),
         "hips": (0, 0.8 * sw, 0), "_loc": (0.004 * sw, 0, 0.003 * br + 0.002)},
        PHONE_R, PHONE_L_REST)


PHONE_STAND = phone_hold_pose(0.0)
PHONE_HOLD = [(f, phone_hold_pose(f / 90.0)) for f in range(0, 91, 6)]

PB_REACH_HALF = merge(arm_pose("R", shoulder=6, up_ry=66, up_rx=42, up_rz=-10, fore=40, hand=-4),
                      arm_pose("L"), {"spine": (3, 1, -4), "head": (1, 0, -6)})
PHONE_TAKE = [
    (0, grounded(base())), (8, grounded(PB_REACH_HALF)),
    (16, grounded(PB_POCKET)), (22, grounded(PB_DIG)),
    (30, grounded(PB_PULL)), (40, grounded(PHONE_STAND)),
    (48, grounded(PHONE_STAND)), (56, grounded(PHONE_STAND)),
]

SURP = P({"spine": (-2, 0, 3), "chest": (-1, 0, 2), "neck": (-4, 0, -4),
          "head": (-14, -5, 10), "_loc": (0, 0, 0.012)}, PHONE_R, PHONE_L_REST)
SURP2 = P({"spine": (1, -1, 2), "chest": (0, 0, 1), "neck": (-1, 0, -1),
           "head": (-8, -3, 6), "_loc": (0, 0, 0.004)}, PHONE_R, PHONE_L_REST)
PHONE_SURPRISE = [
    (0, grounded(PHONE_STAND)),
    (4, grounded(merge(PHONE_STAND, {"spine": (8, 1, 1), "head": (20, 0, 2), "_loc": (0, 0, 0.002)}))),
    (9, grounded(SURP)), (15, grounded(SURP2)),
    (22, grounded(PHONE_STAND)), (28, grounded(PHONE_STAND)),
]

# walking to the sofa while still holding the phone in the right hand
WALK_PHONE = [(f, merge(pose, PHONE_R)) for f, pose in WALK]

SIT_DZ = 0.150  # bigger mini-sofa (scale 0.44): cushion top 0.333 -> butt rests at 0.337, no clipping


def triangle_pulse(x, start, dur):
    if x < start or x > start + dur:
        return 0.0
    return math.sin(math.pi * (x - start) / dur) ** 2


def sit_phone_pose(t):
    ph = 2 * math.pi * t
    br = math.sin(ph)
    swing = math.sin(2 * ph)
    u = (t * 2.0) % 1.0
    tap = triangle_pulse(u, 0.06, 0.34)
    la = lerp_bone_pose(PHONE_L_REST, PHONE_L_TAP, tap)
    return P(
        {"hips": (-4 + 0.3 * br, 0.8 * swing, 0),
         "_loc": (0.002 * swing, 0, SIT_DZ + 0.002 * br),
         "spine": (6 + 0.6 * br, 0.8 * swing, 0),
         "chest": (2 + 0.25 * br, 0.4 * swing, 0),
         "neck": (2 + 0.5 * math.sin(ph - 0.5), 0, 0),
         "head": (8 - 0.9 * br + 1.0 * math.sin(2 * ph + 0.8), 1.2 * swing,
                  2 + 0.8 * math.sin(ph - 0.6))},
        leg("L", -80 + 3.0 * swing, 75 + 6.5 * swing, -4 + 1.5 * swing, thigh_ry=-5)
        | leg("R", -80 - 3.0 * swing, 75 - 6.5 * swing, -4 - 1.5 * swing, thigh_ry=5),
        PHONE_R, la)


SIT_HOLD = sit_phone_pose(0.0)
SIT_PHONE = [(f, sit_phone_pose(f / 90.0)) for f in range(0, 91, 3)]

# Hop backwards onto the sofa: crouch -> launch -> tucked flight -> land on the butt -> settle.
SD_PREP = P({"hips": (8, 0, 0), "_loc": (0, 0, -0.050), "spine": (18, 0, 0),
             "chest": (5, 0, 0), "neck": (4, 0, 0), "head": (12, 0, 0)},
            leg("L", -38, 72, -42, thigh_ry=-3) | leg("R", -38, 72, -42, thigh_ry=3),
            PHONE_R, PHONE_L_REST)
SD_LAUNCH = P({"hips": (2, 0, 0), "_loc": (0, 0, 0.018), "spine": (8, 0, 0),
               "chest": (3, 0, 0), "neck": (3, 0, 0), "head": (8, 0, 0)},
              leg("L", -16, 32, -18, thigh_ry=-2) | leg("R", -16, 32, -18, thigh_ry=2),
              PHONE_R, PHONE_L_REST)
SD_AIR = P({"hips": (-10, 0, 0), "_loc": (0, 0, 0.080), "spine": (6, 0, 0),
            "chest": (2, 0, 0), "neck": (3, 0, 0), "head": (10, 0, 0)},
           leg("L", -56, 78, -12, thigh_ry=-4) | leg("R", -56, 78, -12, thigh_ry=4),
           PHONE_R, PHONE_L_TAP)
SD_LAND = merge(SIT_HOLD, {"hips": (-5, 0, 0), "spine": (10, 0, 0), "chest": (3, 0, 0),
                           "neck": (2, 0, 0), "head": (6, 0, 0), "_loc": (0, 0, SIT_DZ - 0.002)})
PHONE_SIT_DOWN = [
    (0, grounded(PHONE_STAND)), (7, grounded(SD_PREP)),
    (12, SD_LAUNCH), (19, SD_AIR), (25, SD_LAND),
    (31, SIT_HOLD), (38, SIT_HOLD),
]

SU_LEAN = merge(SIT_HOLD, {"hips": (-4, 0, 0), "spine": (24, 0, 0),
                           "chest": (7, 0, 0), "head": (8, 0, 0)})
SU_MID = P({"hips": (4, 0, 0), "_loc": (0, 0, 0.022), "spine": (18, 0, 0),
            "chest": (5, 0, 0), "neck": (4, 0, 0), "head": (8, 0, 0)},
           leg("L", -44, 74, -30, thigh_ry=-2) | leg("R", -44, 74, -30, thigh_ry=2),
           PHONE_R, PHONE_L_REST)
SU_CROUCH = P({"hips": (4, 0, 0), "_loc": (0, 0, -0.042), "spine": (12, 0, 0),
               "chest": (4, 0, 0), "neck": (3, 0, 0), "head": (8, 0, 0)},
              leg("L", -24, 54, -34) | leg("R", -24, 54, -34),
              PHONE_R, PHONE_L_REST)
PHONE_STAND_UP = [
    (0, SIT_HOLD), (7, SU_LEAN), (15, SU_MID),
    (24, grounded(SU_CROUCH)), (32, grounded(PHONE_STAND)), (40, grounded(PHONE_STAND)),
]


def phone_tap_key(k, spine_x=5.0, head_x=15.5, dz=0.004):
    return P({"spine": (spine_x, 0, 1), "chest": (2, 1, 0), "neck": (4, 0, 0),
              "head": (head_x, 0, 2), "_loc": (0, 0, dz)},
             PHONE_R, lerp_bone_pose(PHONE_L_REST, PHONE_L_TAP, k))


PHONE_BUTTON_TAP = [
    (0, grounded(phone_hold_pose(0))), (6, grounded(phone_tap_key(0.25, 5.5, 15.5))),
    (12, grounded(phone_tap_key(1.0, 6.5, 17.0))), (17, grounded(phone_tap_key(0.35, 5.0, 15.0))),
    (23, grounded(phone_tap_key(1.0, 6.5, 17.0))), (29, grounded(phone_tap_key(0.3, 5.0, 15.0))),
    (36, grounded(phone_hold_pose(0))), (44, grounded(phone_hold_pose(0))),
]

PUT_HALF = merge(PB_PULL, {"spine": (4, 0, -4), "chest": (1, 0, -2), "head": (2, 0, -6)})
PHONE_PUT_AWAY = [
    (0, grounded(phone_hold_pose(0))), (8, grounded(PUT_HALF)),
    (16, grounded(PB_POCKET)), (22, grounded(PB_DIG)),
    (30, grounded(PB_LEAVE)), (40, grounded(PB_RETURN)),
    (52, grounded(base())), (60, grounded(base())),
]

# Section-page suspended-agent "Floating Idle" pose (laid horizontally face-down by JS).
# Arms wide T-pose with relaxed elbows/open hands, legs apart, knees soft, pointed feet,
# head lifted and turned toward the viewer. Gentle organic sway with limb lag.
def mission_float_pose(t):
    ph = 2 * math.pi * t
    sw = math.sin(ph)
    sw2 = math.sin(2 * ph)
    lag = math.sin(ph - 0.55)
    lag2 = math.sin(2 * ph - 0.85)
    armL = arm_pose("L", shoulder=0 + 1.2 * sw, up_ry=6 + 2.4 * sw, up_rx=1.5 * sw2,
                    fore=12 + 2.6 * lag, hand=1.5 + 2.0 * sw2, fingers=7 + 2.0 * lag)
    armR = arm_pose("R", shoulder=0 + 1.2 * lag, up_ry=6 - 2.4 * lag, up_rx=1.5 * lag2,
                    fore=12 - 2.6 * sw, hand=1.5 - 2.0 * lag2, fingers=7 - 2.0 * sw)
    legs = (leg("L", 1.5 + 2.6 * sw, 10 + 3.0 * lag2, -12 + 2.5 * sw,
                thigh_ry=-(25 + 2.2 * sw))
            | leg("R", 1.5 - 2.6 * sw, 10 - 3.0 * lag2, -12 - 2.5 * lag,
                  thigh_ry=(25 - 2.2 * sw)))
    return P({"hips": (1.2 * sw, 1.2 * sw2, 0.8 * lag),
              "_loc": (0.003 * sw, 0.003 * lag2, 0.004 * sw2),
              "spine": (-2.0 + 0.9 * sw, 1.5 * lag2, 0.6 * lag),
              "chest": (0.4 * sw, 0.7 * lag, 0),
              "neck": (-1.5 + 0.6 * sw, 0.8 * lag2, 14 + 1.2 * lag),
              "head": (-8 + 1.4 * lag, 1.8 * sw2, 47 + 2.4 * lag2)},
             armL, armR, legs)


MISSION_FLOAT = [(f, mission_float_pose(f / 150.0)) for f in range(0, 151, 6)]

CLIPS = [("Idle", IDLE, True), ("Walk", WALK, True), ("Walk2", WALK2, True), ("Walk3", WALK3, True),
         ("Run", RUN, True), ("Jump", JUMP, False), ("Wave", WAVE, False), ("Dance", DANCE, True),
         ("Fall", FALL, False), ("Drop", DROP, False), ("HeroDrop", HERO_DROP, False), ("SitDrop", SITDROP, False),
         ("Idle_Breathing", IDLE, True), ("Idle_Friendly", IDLE_FRIENDLY, True),
         ("Fall_Landing", FALL_LANDING, False), ("Get_Up", GET_UP, False),
         ("Dust_Off", DUST_OFF, False), ("Wave_Greeting", WAVE_GREETING, False),
         ("Talk1", TALK1, False), ("Talk2", TALK2, False), ("Talk3", TALK3, False),
         ("ButtonGag", BUTTON_GAG, False),
         ("PhoneTake", PHONE_TAKE, False), ("PhoneHold", PHONE_HOLD, True),
         ("PhoneSurprise", PHONE_SURPRISE, False), ("WalkPhone", WALK_PHONE, True),
         ("SitDown", PHONE_SIT_DOWN, False), ("SitPhone", SIT_PHONE, True),
         ("StandUpPhone", PHONE_STAND_UP, False), ("PhoneButtonTap", PHONE_BUTTON_TAP, False),
         ("PhonePutAway", PHONE_PUT_AWAY, False), ("MissionFloat", MISSION_FLOAT, True)]
ACTIONS = {}
for name, keys, loop in CLIPS:
    ACTIONS[name] = build_action(name, keys, loop)

# ------------------------------------------------- ground clamp: feet never sink
import numpy as np


def mesh_min_z(where=False):
    scene = bpy.context.scene
    deps = bpy.context.evaluated_depsgraph_get()
    ev = mesh.evaluated_get(deps)
    me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    i = int(co[:, 2].argmin())
    min_z = float(co[i, 2])
    if where:
        pass
    ev.to_mesh_clear()
    return min_z


def clamp_to_ground():
    """Lift only the key poses (two passes to converge). No per-frame keys: they jittered the body."""
    scene = bpy.context.scene
    for name, keys, loop in CLIPS:
        act = ACTIONS[name]
        rig.animation_data.action = act
        try:
            if act.slots:
                rig.animation_data.action_slot = act.slots[0]
        except Exception:
            pass
        hips = rig.pose.bones["hips"]
        total = 0.0
        for _pass in range(2):
            corr = {}
            for f, _pose in keys:
                scene.frame_set(f)
                mz = mesh_min_z(where=(name == "Walk" and f == 4 and _pass == 0))
                # _ground poses are planted exactly on the floor (lower or lift);
                # all other keys are only lifted when they sink below it.
                corr[f] = -mz if _pose.get("_ground") else max(0.0, -mz)
            if _pass == 0:
                first_corr = dict(corr)
            if max(abs(v) for v in corr.values()) < 0.0015:
                break
            for f, _pose in keys:
                c = corr[f]
                if (_pose.get("_ground") and abs(c) > 1e-4) or c > 1e-4:
                    scene.frame_set(f)
                    hips.location = hips.location + HIPS_REST.inverted() @ Vector((0, 0, c))
                    hips.keyframe_insert("location", frame=f)
            total += max(abs(v) for v in corr.values())
        print(f"ground {name}: key lift max {total * 1000:.0f} mm", {f: round(v * 1000) for f, v in first_corr.items() if v > 0.015} if name in ("Walk", "Walk3") else "")
    rig.animation_data.action = None
    scene.frame_set(0)


clamp_to_ground()


def linearize_hero_fall():
    """Keep the gravity fall accelerating: linear hips location until the landing key."""
    act = ACTIONS["HeroDrop"]
    for fc in action_fcurves(act):
        if "hips" in fc.data_path and "location" in fc.data_path:
            for kp in fc.keyframe_points:
                if kp.co.x <= HERO_FALL_F:
                    kp.interpolation = "LINEAR"
            fc.update()


linearize_hero_fall()

# reset the rig to bind pose for export
for pb in rig.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
    if pb.name.startswith("lid."):
        pb.scale = (1.0, 0.002, 1.0)

bpy.ops.object.select_all(action="DESELECT")
mesh.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
OUT = os.path.join(EXPORTS, "mascot_rigged.glb")
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", use_selection=True, export_apply=False,
    export_image_format="WEBP", export_image_quality=92, export_yup=True,
    export_animations=True, export_animation_mode="ACTIONS", export_nla_strips=True,
    export_frame_range=False, export_force_sampling=True,
)
print("exported", OUT, round(os.path.getsize(OUT) / 1e6, 2), "MB")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SCENES, "mascot_animated.blend"))
print("saved blend")

# ----------------------------------------------------------- contact sheets
if RENDER_SHEETS:
    scene.render.resolution_x, scene.render.resolution_y = 300, 380
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    cam = bpy.data.objects["Cam"]
    cam.location = (0.9, -2.55, 0.62)
    cam.rotation_euler = (Vector((0, 0, 0.48)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    if rig.animation_data is None:
        rig.animation_data_create()
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    _only = set(filter(None, os.environ.get("SHEETS_ONLY", "").split(",")))
    for name, keys, _loop in CLIPS:
        if _only and name not in _only:
            continue
        if name in ("Jump", "Drop"):
            cam.location = (1.05, -4.3, 1.05)
            cam.rotation_euler = (Vector((0, 0, 0.82)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        elif name == "Jump":
            cam.location = (1.05, -3.25, 0.74)
            cam.rotation_euler = (Vector((0, 0, 0.62)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        elif name == "Fall":
            cam.location = (1.15, -3.0, 1.35)
            cam.rotation_euler = (Vector((0, 0.10, 0.26)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        else:
            cam.location = (0.9, -2.55, 0.62)
            cam.rotation_euler = (Vector((0, 0, 0.48)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        act = ACTIONS[name]
        rig.animation_data.action = act
        try:
            if act.slots:
                rig.animation_data.action_slot = act.slots[0]
        except Exception as exc:
            print("slot", exc)
        first, last = keys[0][0], keys[-1][0]
        samples = [round(first + (last - first) * i / 8) for i in range(8)]
        for i, fr in enumerate(samples):
            scene.frame_set(fr)
            scene.render.filepath = os.path.join(FRAMES, f"{name}_{i}.png")
            bpy.ops.render.render(write_still=True)
        print("sheet frames", name, samples)
    rig.animation_data.action = None
    scene.frame_set(0)
