"""Step 2 of the hero export: the realistic Calvin, on MakeHuman's 137-bone skeleton, into the game.
blender -b hero_rigged.blend --python-exit-code 1 -P hero_export.py -- <repo dir> [<debug .blend>]

What it does, in order:
  1. reads every part of the character in its A pose (world space) with MPFB's weights (the clothes get the body's, nearest first)
  2. paints the vertex colours from the Blender materials and the baked wear masks (sweat, grime, stains), eyebrows from the strands
  3. builds a hair shell from the 120 000 strands (the game cannot draw strands)
  4. poses the skeleton into the game's rest pose (rig.js: arms hanging, palms to the thighs, legs straight, feet forward)
     and scales it to the game's size (hips at 0.96 m), then bakes ambient occlusion
  5. decimates four levels of detail and writes assets/people/calvin.pbin.b64 (version 2: 137 bones) and src/herobones.js
     (the skeleton: the game's 21 bones first, then the other 116, with the rules that make them follow; see src/herorig.js)

What it needs (none of it is in this repo):
  - Blender 5.3 with the MPFB extension (Blender's own startup: --factory-startup leaves MPFB out)
  - the character, D:\\CLAUDE\\work\\blender-realistic-man\\character_final.blend, and char_common.py beside it (noise, smoothstep)
The whole run, from this folder (tools/people), about six minutes (E = blender -b ...\\game\\hero_rigged.blend --python-exit-code 1 -P hero_export.py --):
  blender -b ...\\character_final.blend --python-exit-code 1 -P hero_rig.py -- ...\\game\\hero_rigged.blend
  E <repo dir> --clothes-out clothes_in.npz                                    (the clothes in the game's rest pose)
  blender -b --python-exit-code 1 -P hero_cloth.py -- sim shirt clothes_in.npz shirt.npz          (Blender's cloth solver; the same for trousers, side by side)
  blender -b --python-exit-code 1 -P hero_clothmap.py -- clothes_in.npz shirt.npz trousers.npz clothes_out.npz
  E <repo dir> --clothes clothes_out.npz [...\\game\\hero_lod0.blend]          (the model, its skeleton and assets/people/calvin_cloth.webp)
  blender -b ...\\game\\hero_lod0.blend --python-exit-code 1 -P hero_preview.py -- <png dir>        (optional: a look at level 0)
"""
import bpy, sys, os, math, json, gzip, base64, struct, time
import numpy as np
from mathutils import Vector, Matrix
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree

sys.path.insert(0, r"D:\CLAUDE\work\blender-realistic-man")
from char_common import fbm, smoothstep as ss

args = sys.argv[sys.argv.index("--") + 1:]


def option(name):
    if name not in args:
        return None
    i = args.index(name); v = args[i + 1]; del args[i:i + 2]
    return v


CLOTHES_OUT = option("--clothes-out")      # write the clothes in the game's rest pose for hero_cloth.py, and stop
CLOTHES_IN = option("--clothes")           # the crumpled clothes hero_cloth.py made of them
REPO = args[0]
DEBUG_BLEND = args[1] if len(args) > 1 else None
T0 = time.time()


def log(*a):
    print("[%6.1fs]" % (time.time() - T0), *a, flush=True)


def n01(P, scale, octaves=4, seed=0):
    return 0.5 + 0.5 * fbm(P, scale, octaves, seed)


def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-12)


def units(V):
    return V / np.maximum(np.linalg.norm(V, axis=1, keepdims=True), 1e-12)


def mix(a, b, t):
    t = np.clip(t, 0, 1)
    t = t[:, None] if np.ndim(t) == 1 else t
    return a + (np.asarray(b) - a) * t


def axis_angle(axis, ang):
    return np.array(Matrix.Rotation(float(ang), 3, Vector(unit(axis))))


def rot_between(a, c):
    return np.array(Vector(unit(a)).rotation_difference(Vector(unit(c))).to_matrix())


def twist_angle(M, axis):
    q = Matrix(M.tolist()).to_quaternion()
    a = math.atan2(q.x * axis[0] + q.y * axis[1] + q.z * axis[2], q.w) * 2
    return (a + math.pi) % (2 * math.pi) - math.pi


def g2b(v):    # game (x, y up, z forward) -> Blender (x, y back, z up)
    return np.array([v[0], -v[2], v[1]], float)


def b2g(P):    # Blender -> game, any shape (..., 3)
    P = np.asarray(P)
    return np.stack([P[..., 0], P[..., 2], -P[..., 1]], -1)


scene = bpy.context.scene
rig = bpy.data.objects["Hero"]
body = bpy.data.objects["Body"]
RW = Matrix(rig.matrix_world)

# ============================================================================================ the skeleton
rb = rig.data.bones
MB = [b.name for b in rb]
MI = {n: i for i, n in enumerate(MB)}
NB = len(MB)
H0 = np.array([tuple(RW @ b.head_local) for b in rb])
T0_ = np.array([tuple(RW @ b.tail_local) for b in rb])
PAR = [MI[b.parent.name] if b.parent else -1 for b in rb]
ORDER, seen = [], set()
while len(ORDER) < NB:
    for i in range(NB):
        if i not in seen and (PAR[i] < 0 or PAR[i] in seen):
            ORDER.append(i); seen.add(i)

# the game's 21 bones (rig.js, in its order) and the MakeHuman bone each one is
DRIVERS = [("Hips", "root"), ("Spine", "spine03"), ("Chest", "spine01"), ("Neck", "neck01"), ("Head", "head"),
           ("LeftShoulder", "clavicle.L"), ("LeftUpperArm", "upperarm01.L"), ("LeftForearm", "lowerarm01.L"), ("LeftHand", "wrist.L"),
           ("RightShoulder", "clavicle.R"), ("RightUpperArm", "upperarm01.R"), ("RightForearm", "lowerarm01.R"), ("RightHand", "wrist.R"),
           ("LeftThigh", "upperleg01.L"), ("LeftShin", "lowerleg01.L"), ("LeftFoot", "foot.L"), ("LeftToeBase", "toe1-1.L"),
           ("RightThigh", "upperleg01.R"), ("RightShin", "lowerleg01.R"), ("RightFoot", "foot.R"), ("RightToeBase", "toe1-1.R")]
GAME_PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19]
DRIVEN = {m: i for i, (_, m) in enumerate(DRIVERS)}
EXTRAS = [i for i in ORDER if MB[i] not in DRIVEN]
FINAL = {}                                  # MakeHuman bone index -> index in the game's skeleton
for i, (_, m) in enumerate(DRIVERS):
    FINAL[MI[m]] = i
for k, i in enumerate(EXTRAS):
    FINAL[i] = 21 + k
NAMES = [g for g, _ in DRIVERS] + [MB[i] for i in EXTRAS]
assert len(NAMES) == NB == 137, len(NAMES)
log("skeleton:", NB, "bones,", len(EXTRAS), "follow the game's 21")

# local rotations (in the parent's frame, rest = identity) and forward kinematics in world space
Lr = [np.eye(3) for _ in range(NB)]


def fk():
    R, h = [None] * NB, [None] * NB
    for b in ORDER:
        p = PAR[b]
        if p < 0:
            R[b] = Lr[b].copy(); h[b] = H0[b].copy()
        else:
            h[b] = R[p] @ (H0[b] - H0[p]) + h[p]
            R[b] = R[p] @ Lr[b]
    return R, h


def parent_rot(b, R):
    return R[PAR[b]] if PAR[b] >= 0 else np.eye(3)


def rotate(b, M):
    """Turn bone b (and all below it) by the world rotation M about its posed head."""
    R, _ = fk(); Rp = parent_rot(b, R)
    Lr[b] = Rp.T @ M @ Rp @ Lr[b]


def set_abs(b, Rt):
    """Give bone b the world rotation Rt (from its rest orientation)."""
    R, _ = fk()
    Lr[b] = parent_rot(b, R).T @ Rt


def aim(b, end, target):
    R, h = fk()
    rotate(b, rot_between(h[end] - h[b], target))


# ============================================================================================ reading the parts
dg = bpy.context.evaluated_depsgraph_get()
OFF = {'SUBSURF', 'SOLIDIFY', 'BEVEL', 'WEIGHTED_NORMAL'}


def grab(ob):
    """Evaluated mesh of an object (without subdivision, thickness or bevels), world space: P, tri, attributes."""
    saved = []
    for m in getattr(ob, "modifiers", []):
        if m.type in OFF:
            saved.append((m, m.show_viewport)); m.show_viewport = False
    bpy.context.view_layer.update()
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    n = len(me.vertices)
    co = np.empty(n * 3, np.float32); me.vertices.foreach_get("co", co)
    mw = np.array(ob.matrix_world)
    P = co.reshape(n, 3).astype(float) @ mw[:3, :3].T + mw[:3, 3]
    me.calc_loop_triangles()
    tri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get("vertices", tri)
    ex = {}
    for name in ("oid", "wear"):
        a = me.attributes.get(name)
        if a is None or a.domain != 'POINT':
            continue
        if a.data_type == 'INT':
            buf = np.empty(n, np.int32); a.data.foreach_get("value", buf)
        else:
            buf = np.empty(n * 4, np.float32); a.data.foreach_get("color", buf); buf = buf.reshape(n, 4)
        ex[name] = buf
    ev.to_mesh_clear()
    for m, v in saved:
        m.show_viewport = v
    return P, tri.reshape(-1, 3), ex


def tri_normals(P, tri):
    N = np.zeros_like(P)
    fn = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
    for k in range(3):
        np.add.at(N, tri[:, k], fn)
    return units(N)


def mat_color(name, fallback):
    m = bpy.data.materials.get(name)
    if m is not None and m.use_nodes:
        for nd in m.node_tree.nodes:
            if nd.type == 'BSDF_PRINCIPLED':
                s = nd.inputs['Base Color']
                if not s.is_linked:
                    return np.array(s.default_value[:3])
    if m is not None and tuple(m.diffuse_color[:3]) != (0.8, 0.8, 0.8):
        return np.array(m.diffuse_color[:3])
    return np.array(fallback, float)


# ---- the body: weights from its vertex groups, through the mask (an index attribute survives it)
me = body.data
oid = me.attributes.get("oid") or me.attributes.new("oid", 'INT', 'POINT')
oid.data.foreach_set("value", np.arange(len(me.vertices), dtype=np.int32))
W0 = np.zeros((len(me.vertices), NB), np.float32)
gi = {g.index: MI[g.name] for g in body.vertex_groups if g.name in MI}
gm = {g.index: g.name for g in body.vertex_groups if g.name in ("Stubble", "Hair_Scalp", "lips")}
MASKS0 = {k: np.zeros(len(me.vertices), np.float32) for k in ("Stubble", "Hair_Scalp", "lips")}
for v in me.vertices:
    for e in v.groups:
        k = gi.get(e.group)
        if k is not None:
            W0[v.index, k] = e.weight
        elif e.group in gm:
            MASKS0[gm[e.group]][v.index] = e.weight
BP, BT, ex = grab(body)
BO = ex["oid"]
BW = W0[BO]
BW /= np.maximum(BW.sum(1, keepdims=True), 1e-6)
BMASK = {k: v[BO] for k, v in MASKS0.items()}
BN = tri_normals(BP, BT)
log("body", len(BP), "verts,", len(BT), "tris")

kd_body = KDTree(len(BP))
for i, p in enumerate(BP):
    kd_body.insert(Vector(p), i)
kd_body.balance()


def transfer(P, k=6):
    W = np.zeros((len(P), NB), np.float32)
    for i, p in enumerate(P):
        hits = kd_body.find_n(Vector(p), k)
        ws = np.array([1.0 / (d + 0.004) ** 2 for (_, _, d) in hits])
        W[i] = (BW[[j for (_, j, _) in hits]] * ws[:, None]).sum(0) / ws.sum()
    return W / np.maximum(W.sum(1, keepdims=True), 1e-6)


def rigid(P, k=8):
    """A small hard part: every vertex moves as the body does at its middle."""
    w = transfer(P.mean(0, keepdims=True), k)[0]
    return np.repeat(w[None], len(P), 0)


def one_bone(n, name):
    W = np.zeros((n, NB), np.float32); W[:, MI[name]] = 1.0
    return W


PARTS = []   # dict(name, mat, P, T, W, C (linear rgb), lods: ratio per level, None = left out)


def add(name, mat, P, T, W, C, lods):
    PARTS.append(dict(name=name, mat=mat, P=P, T=T, W=W, C=C, lods=lods))


# ============================================================================================ colours (linear, from the Blender materials)
LM = {k: np.array(v) for k, v in scene["landmarks"].items() if not k.startswith("eye-radius")}


def cloth(P, base, var, wear=None, layers=(), scuff=0.0):
    c = mix(base * (1 - var), base * (1 + var), n01(P, 6.0, 4, seed=101))
    if wear is not None and layers:
        brk = n01(P, 45.0, 4, seed=102)
        for ch, mode, colr, amt in layers:
            bk = 0.6 if mode == "stain" else 0.25
            m = np.clip(brk * bk + wear[:, ch] - bk / 2, 0, 1)
            colr = np.asarray(colr)
            if mode == "stain":
                rim = np.clip(ss(0.28, 0.42, m) - ss(0.45, 0.62, m), 0, 1)
                f = np.clip(rim * 0.9 + ss(0.35, 0.55, m), 0, 1) * amt
                c = c * (1 - f[:, None] + f[:, None] * colr)
            elif mode == "mul":
                f = m * amt
                c = c * (1 - f[:, None] + f[:, None] * colr)
            else:
                c = mix(c, colr, m * amt)
    if scuff:
        f = ss(0.6, 0.75, n01(P, 22.0, 4, seed=103)) * scuff
        c = mix(c, np.minimum(1, base * 1.5 + np.array([0.02, 0.017, 0.014])), f)
    return c


SHIRT = dict(base=np.array([0.36, 0.31, 0.21]), var=0.08,
             layers=[(0, 'mul', (0.80, 0.63, 0.36), 0.85), (1, 'mix', (0.10, 0.083, 0.06), 0.45), (2, 'stain', (0.58, 0.42, 0.27), 0.9)])
PANTS = dict(base=np.array([0.015, 0.027, 0.012]), var=0.12,
             layers=[(0, 'mix', (0.045, 0.055, 0.035), 0.45), (1, 'mix', (0.09, 0.078, 0.058), 0.5), (2, 'stain', (0.42, 0.42, 0.38), 0.75)])
BELT = np.array([0.065, 0.032, 0.015])
BOOT = np.array([0.07, 0.037, 0.018])
HAIR = np.array([0.030, 0.021, 0.015])
BROW = np.array([0.028, 0.020, 0.015])


def strand_points(name, every=1):
    ob = bpy.data.objects.get(name)
    if ob is None:
        return np.zeros((0, 3))
    a = ob.data.attributes["position"]
    buf = np.empty(len(a.data) * 3, np.float32); a.data.foreach_get("vector", buf)
    mw = np.array(ob.matrix_world)
    P = buf.reshape(-1, 3)[::every].astype(float)
    return P @ mw[:3, :3].T + mw[:3, 3]


def density(P, pts, radius):
    """How many of the points lie within `radius` of each of P."""
    if not len(pts):
        return np.zeros(len(P))
    kd = KDTree(len(pts))
    for i, p in enumerate(pts):
        kd.insert(Vector(p), i)
    kd.balance()
    return np.array([len(kd.find_range(Vector(p), radius)) for p in P], float)


def skin_colour(P, masks, brows, lashes):
    c = mix(np.array([0.29, 0.16, 0.105]), np.array([0.42, 0.25, 0.17]), n01(P, 9.0, 5, seed=111))
    c = mix(c, np.array([0.42, 0.15, 0.11]), 0.18 * 0.35 * 2 * n01(P, 3.0, 3, seed=112))
    c = mix(c, np.array([0.16, 0.105, 0.075]), 0.45 * masks["Stubble"])
    c = mix(c, np.array([0.05, 0.035, 0.025]), 0.85 * masks["Hair_Scalp"])
    c = mix(c, np.array([0.36, 0.14, 0.12]), 0.5 * masks["lips"])
    c = mix(c, BROW, 0.9 * ss(1.0, 7.0, brows))
    c = c * (1 - 0.45 * ss(0.5, 3.0, lashes))[:, None]
    return c


# ============================================================================================ 1. the parts in the A pose
brow_pts = strand_points("Eyebrows", 2)
lash_pts = strand_points("Eyelashes", 1)
BCOL = skin_colour(BP, BMASK, density(BP, brow_pts, 0.0035), density(BP, lash_pts, 0.0025))
log("skin painted (brow points %d, lash points %d)" % (len(brow_pts), len(lash_pts)))

# ---- clothes and shoes
CLOTH = [("Shirt", "shirt"), ("Collar", "shirt"), ("Lapel.L", "shirt"), ("Lapel.R", "shirt"),
         ("Pants", "trousers")] + [("Belt_Loop.%d" % i, "trousers") for i in range(7)] + \
        [("Belt", "belt"), ("Belt_Tip", "belt"), ("Boot.L", "boots"), ("Boot.R", "boots"), ("Boot_Sole.L", "sole"), ("Boot_Sole.R", "sole")]
COVER = []      # (P, T) of what hides the skin
SOLE_C = mat_color("Boot_Sole", (0.02, 0.018, 0.016))
for name, mat in CLOTH:
    ob = bpy.data.objects.get(name)
    if ob is None:
        log("  (no %s)" % name); continue
    P, T, ex = grab(ob)
    if name in ("Collar", "Lapel.L", "Belt_Tip"):      # (modelled inside out: the game drew them almost black)
        T = T[:, ::-1]
    wear = ex.get("wear")
    if mat == "shirt":
        C = cloth(P, SHIRT["base"], SHIRT["var"], wear, SHIRT["layers"])
        lods = [0.5, 0.16, 0.06, 0.025] if name == "Shirt" else [0.7, 0.3, 0.12, None]
    elif mat == "trousers":
        C = cloth(P, PANTS["base"], PANTS["var"], wear, PANTS["layers"])
        lods = [0.55, 0.18, 0.07, 0.03] if name == "Pants" else [1.0, None, None, None]
    elif mat == "belt":
        C = cloth(P, BELT, 0.2, scuff=0.6); lods = [1.0, 0.4, 0.2, None if name == "Belt_Tip" else 0.1]
    elif mat == "boots":
        C = cloth(P, BOOT, 0.25, scuff=0.7); lods = [0.5, 0.16, 0.06, 0.025]
    else:
        C = cloth(P, SOLE_C, 0.1); lods = [0.6, 0.2, 0.08, 0.03]
    add(name, mat, P, T, transfer(P), C, lods)
    if name not in ("Belt_Tip",) and not name.startswith("Belt_Loop"):
        COVER.append((P, T))
log("clothes:", sum(len(p["P"]) for p in PARTS), "verts")

# ---- laces (curves with a bevel: their evaluated mesh)
for name in ("Laces.L", "Laces.R"):
    ob = bpy.data.objects.get(name)
    if ob is None:
        continue
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    m = ev.to_mesh()
    if m is not None and len(m.vertices):
        n = len(m.vertices)
        co = np.empty(n * 3, np.float32); m.vertices.foreach_get("co", co)
        mw = np.array(ob.matrix_world)
        P = co.reshape(n, 3).astype(float) @ mw[:3, :3].T + mw[:3, 3]
        m.calc_loop_triangles()
        T = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get("vertices", T)
        add(name, "lace", P, T.reshape(-1, 3), transfer(P, 4), cloth(P, np.array([0.07, 0.05, 0.032]), 0.15), [0.35, None, None, None])
    ev.to_mesh_clear()

# ---- small hard parts
METAL = mat_color("Metal_Brushed", (0.55, 0.52, 0.48))
RIGID = [("Button.00", "button"), ("Button.01", "button"), ("Button.02", "button"), ("Button.Open", "button"),
         ("Belt_Buckle", "metal"), ("Watch_Strap", "belt"), ("Watch_Case", "metal"), ("Watch_Bezel", "metal"), ("Watch_Dial", "dial"),
         ("DogTag", "metal"), ("DogTag_Ring", "metal"), ("DogTag_Chain", "metal")]
for name, kind in RIGID:
    ob = bpy.data.objects.get(name)
    if ob is None:
        continue
    P, T, _ = grab(ob)
    W = transfer(P, 4) if name == "DogTag_Chain" else rigid(P)
    if name.startswith("Watch"):           # the watch rides on the forearm, not the hand
        W = one_bone(len(P), "lowerarm02.L")
    if kind == "button":
        C = np.tile(mat_color("Button", (0.6, 0.55, 0.45)), (len(P), 1)); mat = "button"
    elif kind == "dial":
        C = np.tile(mat_color("Watch_Dial", (0.75, 0.72, 0.62)), (len(P), 1)); mat = "metal"
    elif kind == "belt":
        C = cloth(P, mat_color("Watch_Strap", (0.05, 0.03, 0.017)), 0.15); mat = "belt"
    else:
        C = np.tile(mat_color("Metal_Buckle" if name == "Belt_Buckle" else "Metal_Brushed", METAL), (len(P), 1)); mat = "metal"
    lods = [1.0, 0.5, None, None] if not name.startswith(("Watch_Bezel", "DogTag_Chain")) else [0.5, 0.2, None, None]
    add(name, mat, P, T, W, C, lods)

# ---- the waist. The belt bridges the hollow of the lower back, so its inner edge sat on spine weights and its outer edge on hip and thigh weights:
# turned or bent, it sheared into a shelf. The belt (loops, tip, buckle) moves as the trousers' waistband at the same angle round the body, and the
# tucked shirt is held by it, the way a belt holds a real one: from the belt down all the way, easing back to its own weights 8 cm above.
BYP = {p["name"]: p for p in PARTS}
if "Pants" in BYP and "Belt" in BYP:
    belt_z = BYP["Belt"]["P"][:, 2]
    b_lo, b_hi = float(belt_z.min()), float(belt_z.max())
    pp, pw = BYP["Pants"]["P"], BYP["Pants"]["W"]
    band = np.nonzero((pp[:, 2] > b_lo - 0.03) & (pp[:, 2] < b_hi + 0.01))[0]
    cx, cy = float(pp[band, 0].mean()), float(pp[band, 1].mean())

    def ang_key(P):   # by the angle round the waist and the height, not by the distance out from it
        a = np.arctan2(P[:, 1] - cy, P[:, 0] - cx)
        return np.stack([np.cos(a) * 0.15, np.sin(a) * 0.15, P[:, 2]], 1)
    kd_w = KDTree(len(band))
    for k, p in enumerate(ang_key(pp[band])):
        kd_w.insert(Vector(p), k)
    kd_w.balance()

    def waist_w(P, at=None):
        Q = ang_key(P)
        if at is not None:
            Q[:, 2] = at
        W = np.zeros((len(P), NB), np.float32)
        for i, q in enumerate(Q):
            hits = kd_w.find_n(Vector(q), 6)
            ws = np.array([1.0 / (d + 0.003) for (_, _, d) in hits])
            W[i] = (pw[band[[j for (_, j, _) in hits]]] * ws[:, None]).sum(0) / ws.sum()
        return W / np.maximum(W.sum(1, keepdims=True), 1e-6)

    # the belt as modelled stands off the back by up to 6 cm in a flat strip (the loose shirt hid it in Blender; tucked in, it shows): every
    # belt vertex further out than the trousers at its angle is pulled in to 6 mm outside them
    bp = BYP["Belt"]["P"]
    rad = lambda P: np.hypot(P[:, 0] - cx, P[:, 1] - cy)
    p_r = rad(pp[band])
    lim = np.array([max(p_r[j] for (_, j, _) in kd_w.find_n(Vector(q), 10)) for q in ang_key(bp)]) + 0.006
    r = rad(bp)
    far = r > lim + 0.004
    s = np.where(far, lim / np.maximum(r, 1e-6), 1.0)
    bp[:, 0] = cx + (bp[:, 0] - cx) * s
    bp[:, 1] = cy + (bp[:, 1] - cy) * s
    log("waist: %d belt vertices pulled in onto the waistband (up to %.0f mm)" % (far.sum(), 1000 * float((r - lim)[far].max()) if far.any() else 0))

    mid = 0.5 * (b_lo + b_hi)
    for p in PARTS:
        if p["name"].startswith("Belt"):
            p["W"] = waist_w(p["P"], mid)
    for p in PARTS:
        if p["mat"] == "shirt":
            k = ss(b_hi + 0.08, b_hi, p["P"][:, 2])[:, None]       # 1 at the belt and below, 0 from 8 cm above it
            if (k > 0).any():
                p["W"] = p["W"] * (1 - k) + waist_w(p["P"], mid) * k
    log("waist: belt %.3f..%.3f, belt and tucked shirt follow the waistband" % (b_lo, b_hi))

# ---- the armpits. The shirt hangs loose there, so its nearest skin is arm and chest at once: the sleeves kept a fifth of the chest's weights and
# the side of the shirt under the arm a third to a half of the arm's, and an arm that swung pulled a web of shirt out of the side with it.
# Which cloth is sleeve and which is body is worked out along the cloth itself: 1 on the sleeve past the armpit, 0 on the side of the body,
# the shoulder seam as it was, and in between the smooth (harmonic) blend over the shirt's own edges. The sleeve then moves with the arm's bones
# only, the body of the shirt with the body's only (the collarbone and the shoulder helper belong to both).
ARM_ONLY = ("upperarm01", "upperarm02", "lowerarm01", "lowerarm02", "wrist", "metacarpal", "finger")
SHARED = ("clavicle", "shoulder01")


def armpit_fix(p):
    P, T, W = p["P"], p["T"], p["W"].copy()
    nbr = [[] for _ in range(len(P))]
    for a, b, c in T:
        nbr[a] += (b, c); nbr[b] += (a, c); nbr[c] += (a, b)
    nbr = [np.unique(n).astype(int) if n else np.zeros(0, int) for n in nbr]
    changed = 0
    for side, sg in (("L", 1.0), ("R", -1.0)):
        arm = [i for n, i in MI.items() if n.endswith("." + side) and n.startswith(ARM_ONLY)]
        shared = [i for n, i in MI.items() if n.endswith("." + side) and n.startswith(SHARED)]
        if not arm:
            continue
        S, E, Wr = H0[MI["upperarm01." + side]], H0[MI["lowerarm01." + side]], H0[MI["wrist." + side]]
        Q = P.copy(); Q[:, 0] *= sg; S, E, Wr = S * [sg, 1, 1], E * [sg, 1, 1], Wr * [sg, 1, 1]   # (the right side mirrored onto the left)
        u = (E - S) / np.linalg.norm(E - S); L = np.linalg.norm(E - S)
        t = (Q - S) @ u
        def seg_d(A, B):
            d = B - A; k = np.clip(((Q - A) @ d) / (d @ d), 0, 1)
            return np.linalg.norm(Q - (A + k[:, None] * d), axis=1)
        r = np.minimum(seg_d(S, E), seg_d(E, Wr))
        dS = np.linalg.norm(Q - S, axis=1)
        a0 = W[:, arm].sum(1)
        near = dS < 0.45
        if not near.any():
            continue
        s = np.full(len(P), np.nan)
        s[(r < 0.11) & (t > 0.3 * L)] = 1.0                                         # the sleeve, past the armpit (its loose underside too)
        s[np.isnan(s) & (Q[:, 0] < S[0] - 0.07) & (Q[:, 2] < S[2] - 0.06)] = 0.0    # the side and the chest and back of the shirt
        top = np.isnan(s) & (Q[:, 2] > S[2] + 0.01)
        s[top] = a0[top]                                                              # over the shoulder: as it was
        s[np.isnan(s) & ~near] = 0.0
        free = np.nonzero(np.isnan(s))[0]
        s[free] = a0[free]
        deg = max(1, max((len(nbr[i]) for i in free), default=1))
        NB_ = np.array([np.pad(nbr[i], (0, deg - len(nbr[i])), constant_values=-1) if len(nbr[i]) else np.full(deg, i) for i in free])
        msk = NB_ >= 0; NB_[~msk] = 0; cnt_ = np.maximum(msk.sum(1), 1)
        for _ in range(400):                                                          # Jacobi: each free vertex the mean of its neighbours
            s[free] = (s[NB_] * msk).sum(1) / cnt_
        s[free] = ss(0.2, 0.8, s[free])                                               # (the change gathered at the armpit seam, not spread down the side)
        do = near & ~top
        armw = W[:, arm + shared]; torw = W.copy(); torw[:, arm] = 0
        sa, st_ = armw.sum(1), torw.sum(1)
        newW = np.zeros_like(W)
        A_ = np.zeros_like(W); A_[:, arm + shared] = armw / np.maximum(sa, 1e-6)[:, None]
        lack = sa < 0.05                                                              # a sleeve vertex with no arm weight at all: the upper arm
        A_[lack] = 0; A_[lack, MI["upperarm01." + side]] = 1.0
        B_ = torw / np.maximum(st_, 1e-6)[:, None]
        lack = st_ < 0.05
        B_[lack] = 0; B_[lack, MI["spine01"]] = 1.0
        newW = s[:, None] * A_ + (1 - s[:, None]) * B_
        W[do] = newW[do]
        changed += int(do.sum())
    p["W"] = W
    return changed


n_fixed = sum(armpit_fix(p) for p in PARTS if p["mat"] == "shirt")
log("armpits: %d shirt vertices split between sleeve and body" % n_fixed)

# ---- eyes: iris, pupil and sclera worked out from where each vertex looks
er = scene["landmarks"]["eye-radius-l"] * 0.985
for side in ("L", "R"):
    ob = bpy.data.objects.get("Eye." + side)
    if ob is None:
        continue
    P, T, _ = grab(ob)
    cen = H0[MI["eye." + side]]
    fwd = unit(T0_[MI["eye." + side]] - cen)
    v = P - cen
    along = v @ fwd
    lat = np.linalg.norm(v - along[:, None] * fwd, axis=1) / er
    iris = mix(np.array([0.03, 0.045, 0.055]), np.array([0.10, 0.135, 0.15]), n01(P, 60.0, 3, seed=121))
    C = np.tile(np.array([0.52, 0.47, 0.44]), (len(P), 1))
    front = along > 0
    C[front] = mix(iris[front], [0.52, 0.47, 0.44], ss(0.46, 0.53, lat[front]))
    C[front] = mix(C[front], [0.03, 0.035, 0.04], ss(0.40, 0.47, lat[front]) * ss(0.53, 0.47, lat[front]) * 0.6)
    C[front] = mix(C[front], [0.008, 0.008, 0.01], ss(0.20, 0.16, lat[front]))
    add("Eye." + side, "eye", P, T, one_bone(len(P), "eye." + side), C, [0.25, 0.08, 0.04, None])
log("small parts and eyes done")

# ---- the body: drop the skin that the clothes cover for good
cover_bvh = BVHTree.FromPolygons([Vector(p) for P_, _ in COVER for p in P_],
                                 [tuple(int(i) + off for i in t) for (P_, T_), off in zip(COVER, np.cumsum([0] + [len(c[0]) for c in COVER])[:-1]) for t in T_])
hidden = np.zeros(len(BP), bool)
for i, (p, n) in enumerate(zip(BP, BN)):
    hit = cover_bvh.ray_cast(Vector(p + n * 0.0005), Vector(n), 0.045)
    if hit[0] is not None:
        hidden[i] = True
    else:
        loc, _, _, d = cover_bvh.find_nearest(Vector(p), 0.004)
        hidden[i] = loc is not None
keep_t = ~hidden[BT].all(1)
log("skin: %d of %d triangles hidden under the clothes" % ((~keep_t).sum(), len(BT)))

# ============================================================================================ 2. the hair shell
# grown on a finer copy of the head (MakeHuman's scalp is coarse: hair is meant to go on top of it), two subdivisions
for m in body.modifiers:
    if m.type == 'SUBSURF':
        m.levels = 2
OFF.discard('SUBSURF')
FP, FT, _ = grab(body)
OFF.add('SUBSURF')
FN = tri_normals(FP, FT)
nearest_base = np.array([kd_body.find(Vector(p))[1] for p in FP])
FW, FSCALP = BW[nearest_base], BMASK["Hair_Scalp"][nearest_base]
HP = strand_points("Hair_Head", 3)
head_w = FW[:, MI["head"]] + FW[:, MI["neck03"]]
cand = np.nonzero((head_w > 0.5) & (FP[:, 2] > LM["l-eye"][2] - 0.08))[0]
kd_head = KDTree(len(cand))
for k, i in enumerate(cand):
    kd_head.insert(Vector(FP[i]), k)
kd_head.balance()
offs = [[] for _ in cand]
for p in HP:
    _, k, d = kd_head.find(Vector(p))
    if d < 0.07:
        o = float((p - FP[cand[k]]) @ FN[cand[k]])
        if -0.004 < o < 0.07:
            offs[k].append(o)
cnt = np.array([len(o) for o in offs], float)
hgt = np.array([np.percentile(o, 92) if len(o) >= 3 else 0.0 for o in offs])
# smooth both over the mesh (neighbours through the triangles)
loc_of = -np.ones(len(FP), int); loc_of[cand] = np.arange(len(cand))
nbr = [set() for _ in cand]
for t in FT:
    ks = [loc_of[i] for i in t]
    for a in ks:
        if a < 0:
            continue
        for b in ks:
            if b >= 0 and b != a:
                nbr[a].add(b)
nbr = [np.array(sorted(s), int) for s in nbr]
for _ in range(10):
    cnt = 0.5 * cnt + 0.5 * np.array([cnt[s].mean() if len(s) else c for c, s in zip(cnt, nbr)])
    hgt = 0.5 * hgt + 0.5 * np.array([hgt[s].mean() if len(s) else h for h, s in zip(hgt, nbr)])
scalp = FSCALP[cand]
ref = np.median(cnt[scalp > 0.5]) if (scalp > 0.5).any() else np.median(cnt[cnt > 0])
dens = np.clip(np.maximum(ss(0.08 * ref, 0.35 * ref, cnt), ss(0.3, 0.7, scalp)), 0, 1)
on = dens > 0.05
SP = FP[cand] + FN[cand] * (np.clip(hgt, 0, 0.06) * ss(0.05, 0.4, dens) + 0.0016)[:, None]
sh_t = np.array([[loc_of[i] for i in t] for t in FT if all(loc_of[i] >= 0 and on[loc_of[i]] for i in t)], int)
used = np.unique(sh_t)
remap = -np.ones(len(cand), int); remap[used] = np.arange(len(used))
SP_, ST_ = SP[used], remap[sh_t]
d_ = dens[used]
FCOL = BCOL[nearest_base[cand[used]]]
strands = n01(SP_ * np.array([1.0, 1.0, 0.25]), 160.0, 3, seed=131)       # lengthwise streaks (the shader adds finer ones)
hair_c = HAIR * (0.8 + 0.4 * strands)[:, None] * (0.9 + 0.2 * n01(SP_, 25.0, 3, seed=132))[:, None]
HC = mix(FCOL, hair_c, ss(0.05, 0.55, d_))
add("Hair", "hair", SP_, ST_, FW[cand[used]], HC, [0.5, 0.15, 0.06, 0.025])
log("hair shell: %d verts, %d tris (from %d strand points, scalp median %.0f per vertex)" % (len(SP_), len(ST_), len(HP), ref))

# the body itself, its hidden skin dropped (an unused vertex goes with it at the decimation)
bt = BT[keep_t]
usedb = np.unique(bt)
rb_ = -np.ones(len(BP), int); rb_[usedb] = np.arange(len(usedb))
add("Body", "skin", BP[usedb], rb_[bt], BW[usedb], BCOL[usedb], [1.0, 0.33, 0.13, 0.055])
log("parts:", len(PARTS), "verts:", sum(len(p["P"]) for p in PARTS))

# ============================================================================================ 3. the game's rest pose
for sg, S in ((1, "L"), (-1, "R")):
    def b(n):
        return MI["%s.%s" % (n, S)]
    # close the spread fingers on the middle one (the hand is drawn open in the A pose)
    R, h = fk()
    dmid = unit(h[b("finger3-2")] - h[b("finger3-1")])
    for f, frac in (("finger2", 0.6), ("finger4", 0.6), ("finger5", 0.65)):
        d = unit(h[b(f + "-2")] - h[b(f + "-1")])
        ang = math.acos(np.clip(d @ dmid, -1, 1))
        if ang > 1e-3:
            rotate(b(f + "-1"), axis_angle(np.cross(d, dmid), ang * frac))
    # the upper arm and the forearm along the game's (rig.js)
    UA, FA = g2b((0.03 * sg, -0.26, 0.02)), g2b((0.02 * sg, -0.24, 0.03))
    aim(b("upperarm01"), b("lowerarm01"), UA)
    aim(b("lowerarm01"), b("wrist"), FA)
    # the hand hangs with the fingers down and a little back, the palm to the thigh, the thumb forward (weaponrig.js: fingers -y, thumb +z)
    def frame(hh):
        mcp = np.mean([hh[b("finger%d-1" % k)] for k in (2, 3, 4, 5)], 0)
        Lx = unit(mcp - hh[b("wrist")])
        A = hh[b("finger2-1")] - hh[b("finger5-1")]
        A = unit(A - Lx * (A @ Lx))
        return np.stack([Lx, A, np.cross(Lx, A)], 1)
    F_rest = frame(H0)
    Lt = unit(g2b((0.06 * sg, -1.0, -0.19)))
    At = g2b((0, 0, 1.0)); At = unit(At - Lt * (At @ Lt))
    Ft = np.stack([Lt, At, np.cross(Lt, At)], 1)
    Rt = Ft @ F_rest.T
    R, h = fk()
    phi = twist_angle(Rt @ R[b("wrist")].T, unit(h[b("wrist")] - h[b("lowerarm01")]))
    # its roll is spread up the arm (the radius turns over the ulna), the rest is left to the wrist
    for n, k in (("upperarm02", 0.25), ("lowerarm01", 0.25), ("lowerarm02", 0.3)):
        R, h = fk()
        ax = unit(h[b("lowerarm01")] - h[b("upperarm01")]) if n == "upperarm02" else unit(h[b("wrist")] - h[b("lowerarm01")])
        rotate(b(n), axis_angle(ax, phi * k))
    aim(b("lowerarm01"), b("wrist"), FA)
    set_abs(b("wrist"), Rt)
    log("arm %s: hand roll %.0f deg spread up the arm" % (S, math.degrees(phi)))
    # legs straight down (the A pose stands them apart), feet pointing forward and flat
    aim(b("upperleg01"), b("lowerleg01"), g2b((0.01 * sg, -0.43, 0.01)))
    aim(b("lowerleg01"), b("foot"), g2b((0, -0.42, 0.01)))
    Rf = rot_between(H0[b("toe1-1")] - H0[b("foot")], g2b((0, -0.06, 0.12)))
    set_abs(b("foot"), Rf)
    set_abs(b("toe1-1"), Rf)

R, h = fk()


def pose_points(P, W):
    out = np.zeros_like(P)
    for k in range(NB):
        w = W[:, k]
        nz = w > 1e-6
        if nz.any():
            out[nz] += w[nz, None] * ((P[nz] - H0[k]) @ R[k].T + h[k])
    return out


for p in PARTS:
    p["Q"] = pose_points(p["P"], p["W"])
soles = np.concatenate([p["Q"] for p in PARTS if p["mat"] == "sole"])
shift = -soles[:, 2].min()
SCALE = 0.96 / (h[MI["spine05"]][2] + shift)
log("rest pose: soles lifted %.4f m, scale %.4f" % (shift, SCALE))


def to_rest(Q):        # posed Blender world -> the game's rest pose (still Blender axes)
    return (Q + np.array([0, 0, shift])) * SCALE


for p in PARTS:
    p["Q"] = to_rest(p["Q"])
    g_ = b2g(p["Q"])
    log("   %-14s %6d verts  x %+.3f..%+.3f  y %.3f..%.3f  z %+.3f..%+.3f" % ((p["name"], len(g_)) + tuple(
        v for k in range(3) for v in (g_[:, k].min(), g_[:, k].max()))))
HR = to_rest(np.array(h))                                    # every MakeHuman joint in the game's rest pose (Blender axes)
TR = to_rest(np.array([R[k] @ (T0_[k] - H0[k]) + h[k] for k in range(NB)]))
G = b2g(HR); GT = b2g(TR)                                    # ... in game axes

if CLOTHES_OUT:
    out = dict(body_P=to_rest(pose_points(BP, BW)), body_T=BT, joints=HR, joint_names=np.array(MB), names=np.array([p["name"] for p in PARTS]),
               mats=np.array([p["mat"] for p in PARTS]))
    for k, p in enumerate(PARTS):
        out["P%d" % k], out["T%d" % k] = p["Q"], p["T"]
        if p["mat"] in ("shirt", "trousers"):
            out["W%d" % k] = p["W"]
    np.savez_compressed(CLOTHES_OUT, **out)
    log("wrote", CLOTHES_OUT); sys.exit(0)

if CLOTHES_IN:      # the clothes as Blender's cloth solver left them (hero_cloth.py, hero_clothmap.py), with their layout for the fold map
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import hero_clothmap
    CR = np.load(CLOTHES_IN)
    LODS_OF = {"Shirt": [0.20, 0.064, 0.019, 0.0065], "Pants": [0.23, 0.075, 0.023, 0.0075]}
    for p in PARTS:
        nm = p["name"]
        if "Q_" + nm not in CR:
            continue
        p["Q"] = CR["Q_" + nm]
        if "UV_" + nm in CR:
            p["T"], p["UV"] = CR["T_" + nm], CR["UV_" + nm]
        if nm in LODS_OF:                        # four times finer than it was: the new vertices are the middles of the old edges
            E = CR["edges_" + nm]
            p["W"], p["C"] = (np.concatenate([A, 0.5 * (A[E[:, 0]] + A[E[:, 1]])]) for A in (p["W"], p["C"]))
            p["lods"] = LODS_OF[nm]
        if nm == "Shirt":                        # (its tail, inside the trousers, came through them at the hips)
            keep = (p["Q"][p["T"]][:, :, 2] > BYP["Belt"]["Q"][:, 2].min() + 0.010).any(1)
            p["T"], p["UV"] = p["T"][keep], p["UV"][keep]
        assert len(p["Q"]) == len(p["W"]) == len(p["C"]), nm
    log("the crumpled clothes are in")

# ============================================================================================ 4. ambient occlusion on the whole figure
allQ = np.concatenate([p["Q"] for p in PARTS])
offs_ = np.cumsum([0] + [len(p["Q"]) for p in PARTS])
allT = np.concatenate([p["T"] + o for p, o in zip(PARTS, offs_[:-1])])
allN = tri_normals(allQ, allT)
bvh = BVHTree.FromPolygons([Vector(q) for q in allQ], [tuple(int(i) for i in t) for t in allT])
NR, DIST = 12, 0.12
dirs = []
for k in range(NR):
    u = (k + 0.5) / NR; r = math.sqrt(u); ph = k * 2.399963
    dirs.append(Vector((r * math.cos(ph), r * math.sin(ph), math.sqrt(1 - u))))
ao = np.ones(len(allQ))
for i, (q, n) in enumerate(zip(allQ, allN)):
    n = Vector(n)
    rq = n.to_track_quat('Z', 'Y'); o = Vector(q) + n * 0.002
    occ = 0.0
    for d in dirs:
        hit = bvh.ray_cast(o, rq @ d, DIST)
        if hit[0] is not None:
            occ += 1.0 - hit[3] / DIST * 0.6
    ao[i] = 1.0 - occ / NR
for p, a, b_ in zip(PARTS, offs_[:-1], offs_[1:]):
    k = ao[a:b_]
    if p["mat"] == "eye":
        k = 0.6 + 0.4 * k
    p["C"] = p["C"] * (0.42 + 0.58 * k)[:, None]
log("ambient occlusion over %d verts" % len(allQ))

# ============================================================================================ 5. levels of detail
MATS = [
    dict(name="skin",     surf=[0.58, 1.30, 0.0, 1.0], pat=[15, 0.0, 0.0, 0.0], c2=[0.30, 0.17, 0.10]),
    dict(name="shirt",    surf=[0.90, 0.90, 0.0, 0.0], pat=[17, 0.003, 0.0, 0.0], c2=[0.55, 0.50, 0.40]),
    dict(name="trousers", surf=[0.86, 1.00, 0.0, 0.0], pat=[8, 0.0035, 0.0, 0.0], c2=[0.05, 0.06, 0.04]),
    dict(name="belt",     surf=[0.50, 0.60, 0.0, 0.0], pat=[10, 0.006, 0.0, 0.0], c2=[0.03, 0.02, 0.01]),
    dict(name="boots",    surf=[0.55, 0.80, 0.0, 0.0], pat=[10, 0.008, 0.0, 0.0], c2=[0.05, 0.03, 0.02]),
    dict(name="hair",     surf=[0.42, 0.80, 0.0, 0.0], pat=[13, 0.0, 0.0, 0.0], c2=[0.02, 0.015, 0.01]),
    dict(name="eye",      surf=[0.12, 0.00, 0.0, 0.0], pat=[0, 0.0, 0.0, 0.0], c2=[0.9, 0.9, 0.9]),
    dict(name="metal",    surf=[0.35, 0.00, 0.85, 0.0], pat=[0, 0.0, 0.0, 0.0], c2=[0.4, 0.3, 0.1]),
    dict(name="sole",     surf=[0.85, 0.40, 0.0, 0.0], pat=[0, 0.0, 0.0, 0.0], c2=[0.02, 0.02, 0.02]),
    dict(name="button",   surf=[0.35, 0.20, 0.0, 0.0], pat=[0, 0.0, 0.0, 0.0], c2=[0.5, 0.5, 0.5]),
    dict(name="lace",     surf=[0.90, 0.60, 0.0, 0.0], pat=[0, 0.0, 0.0, 0.0], c2=[0.05, 0.04, 0.03]),
]
if CLOTHES_IN:      # patterns 18 and 19: the same weaves, along the cloth, with the fold map (peopleshader.js; the layout goes where the pattern's size was)
    MATS[1]["pat"], MATS[2]["pat"] = [18, 0.0, 0.0, 1.0], [19, 0.0, 0.0, 1.0]
MATI = {m["name"]: i for i, m in enumerate(MATS)}
FINAL_OF = np.array([FINAL[i] for i in range(NB)])


def top4(W):
    idx = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, idx, 1)
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-6)
    return FINAL_OF[idx].astype(np.uint8), w.astype(np.float32)


def decimated(p, ratio):
    """(positions, triangles, colours, source vertex of each, layout per corner) of a part at a ratio (Blender's collapse decimation)."""
    Q, T, C, UV = p["Q"], p["T"], p["C"], p.get("UV")
    if ratio >= 0.999:
        return Q, T, C, np.arange(len(Q)), UV
    m = bpy.data.meshes.new(p["name"] + "_lod")
    m.from_pydata([tuple(q) for q in Q], [], [tuple(int(i) for i in t) for t in T])
    ca = m.color_attributes.new("col", 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set("color", np.concatenate([C, np.ones((len(C), 1))], 1).astype(np.float32).ravel())
    if UV is not None:
        m.uv_layers.new(name="cloth").data.foreach_set("uv", UV.astype(np.float32).ravel())
    ob = bpy.data.objects.new(m.name, m)
    scene.collection.objects.link(ob)
    md = ob.modifiers.new("dec", 'DECIMATE'); md.ratio = ratio
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    em = ev.to_mesh()
    n = len(em.vertices)
    co = np.empty(n * 3, np.float32); em.vertices.foreach_get("co", co)
    em.calc_loop_triangles()
    tri = np.empty(len(em.loop_triangles) * 3, np.int32); em.loop_triangles.foreach_get("vertices", tri)
    col = np.empty(n * 4, np.float32); em.attributes["col"].data.foreach_get("color", col)
    if UV is not None:
        lp = np.empty(len(tri), np.int32); em.loop_triangles.foreach_get("loops", lp)
        uv = np.empty(len(em.loops) * 2, np.float32); em.uv_layers["cloth"].data.foreach_get("uv", uv); UV = uv.reshape(-1, 2)[lp].reshape(-1, 3, 2).astype(float)
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(m)
    co = co.reshape(n, 3).astype(float)
    kd = KDTree(len(Q))
    for i, q in enumerate(Q):
        kd.insert(Vector(q), i)
    kd.balance()
    src = np.array([kd.find(Vector(c))[1] for c in co])
    return co, tri.reshape(-1, 3), col.reshape(n, 4)[:, :3], src, UV


def split(T, UV):
    """A vertex for every place in the layout: (old vertex of each new one, triangles, layout per vertex)."""
    key = np.concatenate([T.reshape(-1, 1), np.round(UV.reshape(-1, 2) * 65535).astype(int)], 1)
    u, inv = np.unique(key, axis=0, return_inverse=True)
    return u[:, 0], inv.reshape(-1, 3), u[:, 1:]


LODS, LOWS = [], {}
for level in range(4):
    Ps, Ns, Ts, Cs, Ms, BIs, BWs, Us = [], [], [], [], [], [], [], []
    base = 0
    for p in PARTS:
        r = p["lods"][level]
        if r is None:
            continue
        Q, T, C, src, UV = decimated(p, r)
        if not len(T):
            continue
        bi, bw = top4(p["W"][src])
        N = tri_normals(Q, T); L2 = np.zeros((len(Q), 2), int)
        if UV is not None:
            if level == 0:
                LOWS[p["name"]] = (Q, T, UV)
            at, T, L2 = split(T, UV)
            Q, N, C, bi, bw = Q[at], N[at], C[at], bi[at], bw[at]
        Us.append(L2.astype("<u2"))
        Ps.append(b2g(Q)); Ns.append(b2g(N)); Ts.append(T + base); Cs.append(C)
        Ms.append(np.full(len(Q), MATI[p["mat"]], np.uint8)); BIs.append(bi); BWs.append(bw)
        base += len(Q)
    lod = tuple(np.concatenate(a) for a in (Ps, Ns, Ts, Cs, Ms, BIs, BWs, Us))
    assert len(lod[0]) < 65536, ("too many vertices", level, len(lod[0]))
    LODS.append(lod)
    log("level %d: %d verts, %d tris" % (level, len(lod[0]), len(lod[2])))

# ============================================================================================ 6. how the extra bones follow (src/herorig.js runs these)
GP = np.array([G[MI[m]] for _, m in DRIVERS] + [G[i] for i in EXTRAS])
GP[0] = [0.0, 0.96, 0.0]                     # (the game puts the hips at 0.96 m itself)
FPAR = [GAME_PARENT[i] for i in range(21)] + [FINAL[PAR[i]] for i in EXTRAS]
bones_js = []
for i, nm in enumerate(NAMES):
    pi = FPAR[i]
    off = GP[i] - (GP[pi] if pi >= 0 else 0)
    bones_js.append([nm, int(pi)] + [round(float(v), 5) for v in off])
F = {nm: i for i, nm in enumerate(NAMES)}


def gi_(name):
    return MI[name]


rules = []
for nm, src, k in (("spine05", "Spine", 1 / 3), ("spine04", "Spine", 1 / 3), ("spine02", "Chest", 0.5),
                   ("neck02", "Head", 1 / 3), ("neck03", "Head", 1 / 3)):
    rules.append(dict(bone=F[nm], kind="share", src=F[src], k=round(k, 4)))
for S, side in (("L", "Left"), ("R", "Right")):
    rules.append(dict(bone=F["shoulder01." + S], kind="share", src=F[side + "UpperArm"], k=0.25))
    rules.append(dict(bone=F["pelvis." + S], kind="share", src=F[side + "Thigh"], k=0.15))
    fa = unit(G[MI["wrist." + S]] - G[MI["lowerarm01." + S]])
    rules.append(dict(bone=F["lowerarm02." + S], kind="twist", src=F[side + "Hand"], k=0.5, axis=[round(float(v), 5) for v in fa]))
    sh = unit(G[MI["foot." + S]] - G[MI["lowerleg01." + S]])
    rules.append(dict(bone=F["lowerleg02." + S], kind="twist", src=F[side + "Foot"], k=0.5, axis=[round(float(v), 5) for v in sh]))

# fingers: each curls about its own hinge; the grip wraps them round a cylinder (a pistol's grip for the right hand, the fatter things the left
# one holds), with the angles of a chain of chords on a circle (gripHands in handgrip.js does the same with a smooth bend)
GRIP_R = {"R": 0.0225, "L": 0.029}
hands, grip_c = {}, {}
for S, sg in (("L", 1), ("R", -1)):
    wrist = G[MI["wrist." + S]]
    palm = np.array([-sg, 0.0, 0.0])
    fingers, centres = [], []
    for f in range(1, 6):
        j = [MI["finger%d-%d.%s" % (f, k, S)] for k in (1, 2, 3)]
        pts = [G[j[0]], G[j[1]], G[j[2]], GT[j[2]]]
        Ls = [np.linalg.norm(pts[k + 1] - pts[k]) for k in range(3)]
        d = unit(pts[1] - pts[0])
        n = unit(palm - d * (palm @ d))
        ax = unit(np.cross(d, n))
        if f == 1:      # the thumb: only a little, it lies along the grip
            grip, fist, relax = [0.12, 0.3, 0.3], [0.3, 0.55, 0.5], [0.04, 0.12, 0.1]
        else:
            def chords(Rr, cap):
                s = [math.asin(min(0.999, L / (2 * Rr))) for L in Ls]
                a = [s[0], s[0] + s[1], s[1] + s[2]]
                out, tot = [], 0.0
                for x in a:
                    x = max(0.0, min(x, cap - tot)); out.append(x); tot += x
                return out
            g = chords(GRIP_R[S], 2.75)
            grip = [g[0], min(g[1], 1.45), 0.0]
            grip[2] = max(0.25, min(0.75, 2.75 - grip[0] - grip[1]))    # (the last joint takes what the middle one could not)
            fist = [1.4, 1.65, 1.0]
            relax = [0.18 + 0.03 * f, 0.32 + 0.04 * f, 0.22 + 0.02 * f]
            centres.append(pts[0] + n * GRIP_R[S])
        fingers.append(dict(bones=[F[MB[x]] for x in j], axis=[round(float(v), 5) for v in ax],
                            grip=[round(a, 4) for a in grip], fist=[round(a, 4) for a in fist], relax=[round(a, 4) for a in relax]))
    hands[S] = fingers
    grip_c[S] = [round(float(v), 5) for v in (np.mean(centres, 0) - wrist)]

# eyelids: which way the upper lid turns to close (checked on its own vertices), eyes
lids = {}
body_part = next(p for p in PARTS if p["name"] == "Body")
for S in ("L", "R"):
    up, lo = MI["orbicularis03." + S], MI["orbicularis04." + S]
    w = body_part["W"][:, up]
    sel = w > 0.5
    c = G[up]
    pts = b2g(body_part["Q"][sel]) - c
    test = np.array(Matrix.Rotation(0.2, 3, 'X'))           # (game axes)
    dy = float(np.mean((pts @ test.T)[:, 1] - pts[:, 1])) if sel.any() else -1.0
    sgn = 1.0 if dy < 0 else -1.0
    lids[S] = dict(upper=F[MB[up]], lower=F[MB[lo]], eye=F["eye." + S], close=round(0.5 * sgn, 3), lowerClose=round(-0.12 * sgn, 3))
    log("lid %s: %d verts, closing turn %+.2f about x" % (S, int(sel.sum()), 0.5 * sgn))

HERO = dict(bones=bones_js, drivers=21, rules=rules, hands=hands, grip=grip_c, lids=lids, gripRadius=GRIP_R,
            eye=[round(float(v), 4) for v in G[MI["eye.L"]]])

# ============================================================================================ 7. write
def write_pbin(lods):
    blob = bytearray(); meta = []

    def put(arr):
        off = len(blob); b_ = arr.tobytes(); blob.extend(b_ + b"\0" * ((-len(b_)) % 4)); return off

    def srgb(c):
        c = np.clip(c, 0, 1)
        return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)

    for pos, nrm, tri, col, mats, bi, bw, lay in lods:
        n = len(pos)
        d = {"verts": int(n), "tris": int(len(tri)), "off": {}}
        d["off"]["position"] = put(pos.astype("<f4"))
        q = np.zeros((n, 4), np.int8); q[:, :3] = np.round(units(nrm) * 127).astype(np.int8)
        d["off"]["normal"] = put(q)
        c8 = np.zeros((n, 4), np.uint8); c8[:, :3] = np.round(srgb(col) * 255).astype(np.uint8); c8[:, 3] = 255
        d["off"]["color"] = put(c8)
        d["off"]["mat"] = put(mats.astype(np.uint8))
        d["off"]["skinIndex"] = put(bi.astype(np.uint8))
        w8 = np.round(bw * 255).astype(np.int32)
        fix = 255 - w8.sum(1)
        j = np.argmax(w8, 1)
        w8[np.arange(n), j] += fix
        d["off"]["skinWeight"] = put(w8.astype(np.uint8))
        if CLOTHES_IN:
            d["off"]["uv"] = put(lay)
        assert tri.max() < 65536
        d["off"]["index"] = put(tri.reshape(-1).astype("<u2"))
        meta.append(d)
    js = json.dumps({"rig": NB, "bones": NAMES, "hero": True, "materials": MATS, "lods": meta}, separators=(",", ":")).encode()
    js += b" " * ((-len(js)) % 4)
    return b"PEOP" + struct.pack("<II", 2, len(js)) + js + bytes(blob)


raw = write_pbin(LODS)
b64 = base64.b64encode(gzip.compress(raw, 9, mtime=0)).decode()
dest = os.path.join(REPO, "assets", "people", "calvin.pbin.b64")
with open(dest, "w", newline="\n") as f:
    f.write("\n".join(b64[i:i + 100] for i in range(0, len(b64), 100)) + "\n")
log("wrote", dest, len(raw), "bytes raw,", os.path.getsize(dest), "as text")

if CLOTHES_IN:
    hero_clothmap.bake(CR, {n: HR[i] for n, i in MI.items()}, LOWS, os.path.join(REPO, "assets", "people", "calvin_cloth.webp"))

js_path = os.path.join(REPO, "src", "herobones.js")
with open(js_path, "w", newline="\n") as f:
    f.write("// The realistic Calvin's skeleton: MakeHuman's \"default_no_toes\" rig, 137 bones (written by tools/people/hero_export.py: do not edit).\n")
    f.write("// bones: [name, parent, offset from the parent (m, rest pose; the character faces +z, his left is +x)]. The first 21 are the game's own\n")
    f.write("// (rig.js, same order and names, which the animation drives); the others follow them by `rules`, `hands` and `lids` (herorig.js).\n")
    f.write("export const CALVIN_RIG = " + json.dumps(HERO, separators=(",", ":")) + ";\n")
log("wrote", js_path)

if DEBUG_BLEND:
    # the finished level 0 as an object, for looking at
    pos, nrm, tri, col, mats, bi, bw, _ = LODS[0]
    m = bpy.data.meshes.new("Hero_LOD0")
    m.from_pydata([tuple(g2b(p)) for p in pos], [], [tuple(int(i) for i in t) for t in tri])
    ca = m.color_attributes.new("col", 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set("color", np.concatenate([col, np.ones((len(col), 1))], 1).astype(np.float32).ravel())
    ob = bpy.data.objects.new("Hero_LOD0", m)
    scene.collection.objects.link(ob)
    ob["joints"] = json.dumps({NAMES[i]: [round(float(v), 4) for v in GP[i]] for i in range(NB)})
    bpy.ops.wm.save_as_mainfile(filepath=DEBUG_BLEND)
    log("saved", DEBUG_BLEND)
print("JOINTS " + json.dumps({NAMES[i]: [round(float(v), 3) for v in GP[i]] for i in range(21)}))
print("HANDS " + json.dumps(dict(grip=grip_c, idx=hands["R"][2])))
