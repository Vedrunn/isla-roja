"""The crumple in Calvin's clothes: Blender's cloth solver on the shirt and the trousers, in the game's rest pose (arms hanging).
(the commands, in order, are at the top of hero_export.py; `look` renders what came out)
How: a real shirt is cut bigger than the man in it, and what is too much buckles. So each garment gets a pattern (the solver's rest shape) that is longer
and wider than the garment as it is drawn, by amounts painted along the limbs: sleeves pushed up, the shirt pulled out over the belt, cloth to spare at the
knees and above the boots. The solver then folds the surplus against the body and the boots. Only there: a shirt all over
wrinkles looks like paper, so the shoulders, the chest and the thighs stay nearly smooth and the cloth is stiff enough to fold broadly. Nothing here touches weights or the skeleton.
"""
import bpy, sys, math, time
import numpy as np
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, r"D:\CLAUDE\work\blender-realistic-man")
from char_common import fbm, smoothstep as ss
T0 = time.time()


def log(*a):
    print("[%6.1fs]" % (time.time() - T0), *a, flush=True)


def units(V):
    return V / np.maximum(np.linalg.norm(V, axis=1, keepdims=True), 1e-12)


def tri_normals(P, T):
    N = np.zeros_like(P); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for k in range(3):
        np.add.at(N, T[:, k], fn)
    return units(N)


def edges_of(T):
    E = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1)
    return np.unique(E, axis=0, return_inverse=True, return_counts=True)


def subdivide(T, *attrs):
    """Every triangle into four; every attribute (per vertex) at the new vertices the mean of the edge's two ends."""
    E, inv, _ = edges_of(T); n = len(attrs[0]); k = len(T); inv = inv.ravel()
    ab, bc, ca = n + inv[:k], n + inv[k:2 * k], n + inv[2 * k:]
    a, b, c = T.T
    T2 = np.concatenate([np.stack(t, 1) for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])
    return (T2,) + tuple(np.concatenate([A, 0.5 * (A[E[:, 0]] + A[E[:, 1]])]) for A in attrs)


def boundary(T):
    E, _, c = edges_of(T)
    return np.unique(E[c == 1])


class Clothes:
    """What hero_export.py --clothes-out wrote."""
    def __init__(self, path):
        z = np.load(path); self.names = [str(n) for n in z["names"]]; self.mats = [str(m) for m in z["mats"]]
        self.body = (z["body_P"], z["body_T"])
        self.J = {str(n): p for n, p in zip(z["joint_names"], z["joints"])}
        self.P = {n: z["P%d" % i] for i, n in enumerate(self.names)}
        self.T = {n: z["T%d" % i] for i, n in enumerate(self.names)}
        self.W = {n: z["W%d" % i] for i, n in enumerate(self.names) if "W%d" % i in z}


def grow(s, knots, rate):
    """The length gained from the first knot to s where the cloth is cut longer by `rate` (per metre, linear between knots)."""
    x = np.linspace(knots[0], knots[-1], 400); y = np.interp(x, knots, rate)
    c = np.concatenate([[0], np.cumsum(0.5 * (y[1:] + y[:-1]) * np.diff(x))])
    return np.interp(s, x, c)


def dist_to(P, pts):
    from mathutils.kdtree import KDTree
    kd = KDTree(len(pts))
    for i, p in enumerate(pts):
        kd.insert(Vector(p), i)
    kd.balance()
    return np.array([kd.find(Vector(p))[2] for p in P])


# ============================================================================================ the patterns: (rest shape, pin weights)
def shirt_pattern(C, P, T, W):
    J = C.J; names = list(J)
    arm_ix = [i for i, n in enumerate(names) if n.startswith(("upperarm", "lowerarm", "wrist", "metacarpal", "finger"))]
    arm = np.clip(W[:, arm_ix].sum(1), 0, 1)
    x, y, z = P.T
    R = P.copy()
    belt = C.P["Belt"][:, 2]; b_hi = belt.max()
    # the body of the shirt: long above the belt (it is pulled out a little and falls over it) and wide there, easing off to the chest
    th = np.arctan2(x, -y)
    uneven = 1 + 0.5 * fbm(np.stack([np.sin(th), np.cos(th), 0 * z], 1), 1.3, 2, seed=5)
    k = np.array([b_hi - 0.01, b_hi + 0.03, b_hi + 0.10, b_hi + 0.20, 1.31, 1.40])
    dz = grow(z, k, [0.0, 0.20, 0.12, 0.03, 0.0, 0.0]) * uneven
    top = float(grow(np.array([1.4]), k, [0.0, 0.20, 0.12, 0.03, 0.0, 0.0])[0])
    R[:, 2] += dz * (1 - arm) + top * arm
    wide = np.interp(z, [b_hi - 0.01, b_hi + 0.03, b_hi + 0.14, 1.28, 1.40, 1.47], [0.0, 0.05, 0.04, 0.015, 0.0, 0.0]) * (1 - arm)
    cy = np.median(y[(z > 1.0) & (arm < 0.1)])
    R[:, 0] += x * wide; R[:, 1] += (y - cy) * wide
    # the sleeves: pushed up, so a good deal too long between the armpit and the roll of the cuff, most of all in the crook of the elbow
    bnd = boundary(T)
    for S, sg in (("L", 1), ("R", -1)):
        A, E, H = J["upperarm01." + S], J["lowerarm01." + S], J["wrist." + S]
        m = arm * (x * sg > 0)
        L1 = np.linalg.norm(E - A); u1 = (E - A) / L1; u2 = (H - E) / np.linalg.norm(H - E)
        s = np.where((P - A) @ u1 < L1, (P - A) @ u1, L1 + (P - E) @ u2)
        cuff = np.median(s[[i for i in bnd if m[i] > 0.7 and s[i] > 0.15]]) - 0.056
        g = grow(s, [0.02, 0.09, L1 - 0.07, L1, cuff - 0.01, cuff + 0.004], [0.0, 0.0, 0.10, 0.24, 0.20, 0.0] if sg > 0 else [0.0, 0.0, 0.08, 0.27, 0.22, 0.0])
        ax = A + np.clip(s, 0, L1)[:, None] * u1 + np.clip(s - L1, 0, None)[:, None] * u2
        wide = np.interp(s, [0.05, 0.14, L1, cuff - 0.01, cuff], [0, 0.0, 0.03, 0.03, 0])
        R += (m * g)[:, None] * u1 + (P - ax) * (m * wide)[:, None]
        C.cuff = getattr(C, "cuff", {}); C.cuff[S] = (A, E, H, cuff)
    # pins: tucked under the belt, the neckline and the open front, the buttons, the rolled cuffs (stiff: four layers of cloth)
    pin = ss(b_hi + 0.018, b_hi - 0.002, z)
    hem = np.array([i for i in bnd if z[i] > 1.2 and arm[i] < 0.3])
    pin = np.maximum(pin, ss(0.035, 0.008, dist_to(P, P[hem])))
    pin = np.maximum(pin, 0.9 * ss(0.03, 0.01, dist_to(P, np.array([C.P[n].mean(0) for n in C.names if n.startswith("Button.0")]))))
    pin = np.maximum(pin, 0.30 * ss(1.20, 1.28, z) * (1 - arm))          # (a shirt hangs from the shoulders: what is too long at the belt must not push the chest up)
    collar = C.P["Collar"]
    pin = np.maximum(pin, 0.8 * ss(0.04, 0.01, dist_to(P, collar[collar[:, 2] > 1.44])))
    for S, sg in (("L", 1), ("R", -1)):
        A, E, H, cuff = C.cuff[S]; L1 = np.linalg.norm(E - A); u1 = (E - A) / L1; u2 = (H - E) / np.linalg.norm(H - E)
        s = np.where((P - A) @ u1 < L1, (P - A) @ u1, L1 + (P - E) @ u2)
        pin = np.maximum(pin, 0.9 * ss(cuff - 0.006, cuff + 0.006, s) * (arm > 0.6) * (x * sg > 0))
    return R, pin


def trousers_pattern(C, P, T, W):
    x, y, z = P.T; J = C.J; R = P.copy()
    knee, crotch = J["lowerleg01.L"][2], 0.80
    hem = z.min()
    # down the leg: a little to spare in the thigh, more at the knee (bagged out by years of sitting), most above the boots
    kn = [-0.97, -0.90, -crotch, -(knee + 0.12), -(knee + 0.02), -(knee - 0.06), -(knee - 0.16), -(hem + 0.17), -(hem + 0.05), -hem]
    leg = [0.0, 0.02, 0.08, 0.02, 0.24, 0.24, 0.02, 0.06, 0.30, 0.06]
    R[:, 2] -= grow(-z, kn, leg) * np.where(x > 0, 1.0, 1.1)
    wide = np.interp(z, [hem, knee - 0.1, knee, crotch - 0.05, 0.9, 0.96], [0.01, 0.01, 0.02, 0.015, 0.01, 0.0])
    for S, sg in (("L", 1), ("R", -1)):
        m = (x * sg > 0) * ss(crotch + 0.06, crotch - 0.02, z)
        a = np.stack([np.interp(z, [J["foot." + S][2], knee, J["upperleg01." + S][2]], [J[n + "." + S][i] for n in ("foot", "lowerleg01", "upperleg01")]) for i in (0, 1)], 1)
        R[:, :2] += (P[:, :2] - a) * (wide * m)[:, None]
    m = 1 - ss(crotch + 0.06, crotch - 0.02, z)
    R[:, 0] += x * wide * m; R[:, 1] += y * wide * m
    pin = ss(0.925, 0.945, z)
    bnd = boundary(T); low = bnd[z[bnd] < hem + 0.05]
    pin = np.maximum(pin, 0.75 * ss(0.022, 0.006, dist_to(P, P[low])))
    return R, pin


# MakeHuman's man has no behind at all: his back goes straight from the belt into the thighs. A little roundness, no more: how much further out the trousers
# sit (mm), by the height and the distance from the middle. The fullest point ends up 8 mm outside the belt, and it runs out gently into the thigh.
SEAT_Z = [0.75, 0.77, 0.79, 0.81, 0.83, 0.85, 0.87, 0.89, 0.91, 0.93, 0.95]
SEAT_X = [0.0, 0.04, 0.08, 0.13, 0.17]
SEAT = np.array([[0, 5, 14, 26, 38, 45, 39, 28, 16, 6, 2], [4, 10, 18, 27, 34, 36, 33, 23, 12, 6, 1], [3, 7, 12, 18, 24, 28, 27, 22, 13, 5, 1],
                 [0, 1, 3, 6, 9, 11, 11, 9, 5, 2, 0], [0, 0, 0, 1, 1, 2, 2, 2, 1, 0, 0]], float) / 1000


def seat(P, T):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; mid = -0.01
    zs, xs = np.linspace(0.74, 0.96, 45), np.linspace(0, 0.18, 37); out = np.zeros((len(xs), len(zs)))
    for i, a in enumerate(xs):
        for j, b in enumerate(zs):
            m = (np.abs(x - a) < 0.012) & (np.abs(z - b) < 0.012) & (y > mid); out[i, j] = y[m].max() if m.any() else 0.02
    grid = np.array([np.interp(zs, SEAT_Z, r, left=0, right=0) for r in SEAT]); grid = np.array([np.interp(xs, SEAT_X, c) for c in grid.T]).T
    for _ in range(6):          # (no corners)
        for g in (grid, out):
            p = np.pad(g, 1, mode="edge"); p[0] = p[2]; g[:] = (p[1:-1, 1:-1] * 2 + p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 6
    def at(g):
        i, j = np.clip(x / 0.005, 0, 35.999), np.clip((z - 0.74) / 0.005, 0, 43.999); a, b = i.astype(int), j.astype(int); u, v = i - a, j - b
        return (g[a, b] * (1 - u) + g[a + 1, b] * u) * (1 - v) + (g[a, b + 1] * (1 - u) + g[a + 1, b + 1] * u) * v
    Q = P.copy(); Q[:, 1] += at(grid) * np.clip((y - mid) / np.maximum(at(out) - mid, 0.02), 0, 1.1) * ((z > 0.74) & (z < 0.96))
    R = relax(Q, T, 10); w = (ss(0.74, 0.77, z) * ss(0.95, 0.93, z) * ss(0.0, 0.02, y))[:, None]
    return Q + (R - Q) * w


# ============================================================================================ the solver
def mesh_object(name, P, T, quads=False):
    me = bpy.data.meshes.new(name); me.from_pydata(P.tolist(), [], T.tolist())
    if quads:       # (the solver bends across edges: the diagonals of quads would give it a grain)
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.join_triangles(bm, faces=bm.faces[:], angle_face_threshold=math.radians(40), angle_shape_threshold=math.radians(50))
        bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


def collider(name, P, T, outer=0.002):
    ob = mesh_object(name, P, T); ob.modifiers.new("c", 'COLLISION')
    ob.collision.thickness_outer = outer; ob.collision.thickness_inner = 0.02; ob.collision.cloth_friction = 12
    return ob


def simulate(name, P, T, R, pin, frames, bend, quality=8, stiff=25.0, mass=0.18, selfc=False, gap=0.0025, gravity=1.0):
    ob = mesh_object(name, P, T, quads=True)
    ob.shape_key_add(name="Basis"); k = ob.shape_key_add(name="pattern"); k.value = 0
    k.data.foreach_set("co", R.astype(np.float32).ravel())
    vg = ob.vertex_groups.new(name="pin")
    q = np.round(np.clip(pin, 0, 1) * 50) / 50
    for v in np.unique(q):
        if v > 0:
            vg.add(np.nonzero(q == v)[0].tolist(), float(v), 'REPLACE')
    md = ob.modifiers.new("cloth", 'CLOTH'); s, c = md.settings, md.collision_settings
    s.quality = quality; s.mass = mass; s.air_damping = 3.0
    s.tension_stiffness = s.compression_stiffness = stiff; s.shear_stiffness = stiff * 0.4; s.bending_stiffness = bend
    s.tension_damping = s.compression_damping = 10; s.shear_damping = 8; s.bending_damping = 1.0
    s.vertex_group_mass = "pin"; s.pin_stiffness = 1.0; s.rest_shape_key = k
    c.use_collision = True; c.distance_min = gap; c.collision_quality = 2; c.friction = 8
    c.use_self_collision = selfc; c.self_distance_min = 0.002
    s.effector_weights.gravity = gravity
    md.point_cache.frame_start = 1; md.point_cache.frame_end = frames
    sc = bpy.context.scene; sc.frame_start = 1; sc.frame_end = frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    co = np.empty(len(P) * 3, np.float32); ev.data.vertices.foreach_get("co", co); co = co.reshape(-1, 3).astype(float)
    bpy.data.objects.remove(ob)
    d = np.linalg.norm(co - P, axis=1)
    log("%s: %d verts, %d frames, moved %.1f mm on average, %.1f at most" % (name, len(P), frames, 1000 * d.mean(), 1000 * d.max()))
    assert np.isfinite(co).all()
    return co


def relax(P, T, rounds):
    """Taubin smoothing: small ripples go, the big folds and the girth stay. Open edges hold still."""
    E, _, c = edges_of(T); cnt = np.bincount(E.ravel(), minlength=len(P))[:, None]; free = np.ones((len(P), 1)); free[np.unique(E[c == 1])] = 0
    for _ in range(rounds):
        for k in (0.5, -0.52):
            S = np.zeros_like(P); np.add.at(S, E[:, 0], P[E[:, 1]]); np.add.at(S, E[:, 1], P[E[:, 0]])
            P = P + (S / np.maximum(cnt, 1) - P) * k * free
    return P


def iron(P, T, body, keep=None):
    """The garment as drawn had ripples of its own (a formula's, all alike): iron them out, and straighten the ragged open edges, before it is crumpled."""
    E, _, c = edges_of(T); n = len(P); cnt = np.bincount(E.ravel(), minlength=n)[:, None]
    B = E[c == 1]; bc = np.bincount(B.ravel(), minlength=n)[:, None]; free = (bc == 0).astype(float)
    def mean(A, e, k):
        S = np.zeros_like(A); np.add.at(S, e[:, 0], A[e[:, 1]]); np.add.at(S, e[:, 1], A[e[:, 0]]); return S / np.maximum(k, 1)
    Q = P.copy()
    for _ in range(60):
        for k in (0.5, -0.51):
            Q = Q + (mean(Q, E, cnt) - Q) * k * free + (mean(Q, B, bc) - Q) * k * (bc == 2)
    if keep is not None:
        Q = Q + (P - Q) * keep[:, None]
    N = tri_normals(Q, T); bvh = BVHTree.FromPolygons([Vector(p) for p in body[0]], body[1].tolist())
    for i, q in enumerate(Q):           # (back out to 4 mm off the skin where the ironing went in)
        loc, nor, _, d = bvh.find_nearest(Vector(q))
        s = (Vector(q) - loc).dot(nor)
        if d < 0.03 and s < 0.004:
            Q[i] = np.array(loc + nor * 0.004)
    return Q


def unknot(P, T, rounds=25):
    """Where the cloth was crushed into a knot (the armpits, the crotch) the faces round a vertex point every way: smooth those places only."""
    E, _, _ = edges_of(T); cnt = np.bincount(E.ravel(), minlength=len(P))[:, None]
    def mean(A):
        S = np.zeros_like(A); np.add.at(S, E[:, 0], A[E[:, 1]]); np.add.at(S, E[:, 1], A[E[:, 0]]); return S / np.maximum(cnt, 1)
    for _ in range(rounds):
        fn = units(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])); N = np.zeros_like(P)
        for k in range(3):
            np.add.at(N, T[:, k], fn)
        tight = np.linalg.norm(N, axis=1, keepdims=True) / np.maximum(np.bincount(T.ravel(), minlength=len(P))[:, None], 1)      # 1: flat
        m = np.clip((0.93 - tight) / 0.2, 0, 1); m = np.maximum(m, mean(m)) * 0.6
        P = P + (mean(P) - P) * m
    return P


def sim(part, src, dst):
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    C = Clothes(src); name = {"shirt": "Shirt", "trousers": "Pants"}[part]
    P, T, W = C.P[name], C.T[name], C.W[name]
    src_P = P; keep = None
    if part == "shirt":                        # (the rolled cuffs stay as they were made)
        shirt_pattern(C, P, T, W); keep = np.zeros(len(P))
        for S, sg in (("L", 1), ("R", -1)):
            A, E, H, cuff = C.cuff[S]; L1 = np.linalg.norm(E - A); u2 = (H - E) / np.linalg.norm(H - E); s = L1 + (P - E) @ u2
            keep = np.maximum(keep, ss(cuff - 0.012, cuff - 0.002, s) * (P[:, 0] * sg > 0) * (np.linalg.norm(P - E, axis=1) < 0.2))
    P = iron(P, T, C.body, keep)
    if part == "trousers":
        P = seat(P, T)
        log('ironed: %.1f mm on average' % (1000 * np.linalg.norm(P - src_P, axis=1).mean()))
    R, pin = (shirt_pattern if part == "shirt" else trousers_pattern)(C, P, T, W)
    collider("body", *C.body)
    if part == "trousers":
        m = (P[T][:, :, 1].min(1) > 0.0) & (P[T][:, :, 2].min(1) > 0.765) & (P[T][:, :, 2].max(1) < 0.94)
        collider("glutes", P - tri_normals(P, T) * 0.007, T[m])
        for n in ("Boot.L", "Boot.R"):
            collider(n, C.P[n], C.T[n])
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]]])
    gain = np.linalg.norm(R[e[:, 0]] - R[e[:, 1]], axis=1) / np.maximum(np.linalg.norm(P[e[:, 0]] - P[e[:, 1]], axis=1), 1e-9)
    log("%s: pattern edges longer by %.1f%% on average, up to %.0f%%" % (name, 100 * (gain.mean() - 1), 100 * (np.percentile(gain, 99) - 1)))
    start = P + tri_normals(P, T) * (0.0020 * fbm(P, 11, 2, seed=40) * (1 - pin))[:, None]      # (the push that decides which way each fold goes)
    Q = simulate(name + "_big", start, T, R, pin, 42, bend=5.0 if part == "shirt" else 9.0, quality=6, gravity=0.6 if part == "shirt" else 0.15)
    Q = unknot(Q, T)
    T2, P2, Q2, pin2 = subdivide(T, src_P, Q, pin)
    mid = (ss(0.022, 0.008, np.abs(P2[:, 0])) * ss(0.0, 0.02, P2[:, 1]))[:, None]      # (the pinch down the middle of the back, where the two halves meet)
    for _ in range(4):
        Q2 = Q2 + (relax(Q2, T2, 25) - Q2) * mid
    Q2 = relax(Q2, T2, 12)                     # (the solver's mesh is coarser than this one: round its facets and its last small ripples off)
    np.savez_compressed(dst, P=P, T=T, Q=Q, pin=pin, P2=P2, T2=T2, Q2=Q2, pin2=pin2)
    log("wrote", dst)


# ============================================================================================ a look at it
def look(src, parts, out, shots):
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    C = Clothes(src); done = {}
    for p in parts:
        z = np.load(p)
        if "side" in z:           # (the whole set, hero_clothmap.py's)
            done = {n: (z["Q_" + n], z["T_" + n] if "T_" + n in z else C.T[n]) for n in C.names if "Q_" + n in z}; break
        done["Shirt" if "shirt" in p else "Pants"] = (z["Q2"], z["T2"])
    for n in C.names:
        P, T = done.get(n, (C.P[n], C.T[n]))
        if n in ("Body",) or not len(T):
            continue
        ob = mesh_object(n, P, T); ob.data.shade_smooth(); ob.color = (0.62, 0.6, 0.56, 1) if C.mats[C.names.index(n)] == "shirt" else (0.42, 0.46, 0.40, 1)
    ob = mesh_object("bodyfull", *C.body); ob.data.shade_smooth(); ob.color = (0.6, 0.45, 0.38, 1)
    render(out, shots)


SHOTS = dict(collar=((-0.8, -4, 1.75), (0, 0, 1.40), 0.42, (1200, 1200)), collarL=((2.2, -4, 1.9), (0.04, 0, 1.40), 0.42, (1200, 1200)), front=((0, -4, 0.95), (0, 0, 0.88), 1.85, (900, 1500)), back=((0, 4, 0.95), (0, 0, 0.88), 1.85, (900, 1500)), seat=((1.6, 4, 1.0), (0, 0, 0.86), 0.62, (1200, 1200)), seatside=((4, 0.6, 0.9), (0, 0, 0.86), 0.62, (1200, 1200)),
             side=((4, -1.2, 0.95), (0, 0, 0.88), 1.85, (900, 1500)), torso=((-0.9, -4, 1.3), (0, 0, 1.22), 0.82, (1200, 1200)),
             sleeve=((4, -2, 1.3), (0.1, 0, 1.22), 0.62, (1200, 1200)), legs=((1.5, -4, 0.5), (0, 0, 0.36), 0.8, (1200, 1200)))


def render(out, shots):
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'; sh = sc.display.shading
    sh.light = 'STUDIO'; sh.studio_light = 'rim.sl' if False else sh.studio_light; sh.color_type = 'OBJECT'; sh.show_cavity = True; sh.cavity_type = 'WORLD'
    sh.show_shadows = True; sc.display.light_direction = (0.5, 0.45, 0.6); sh.shadow_intensity = 0.35
    sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'
    for s in shots:
        loc, at, size, res = SHOTS[s]
        cam.location = loc; cam.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); cam.data.ortho_scale = size
        sc.render.resolution_x, sc.render.resolution_y = res; sc.render.filepath = out + s + ".png"; bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]
    if a[0] == "sim":
        sim(*a[1:4])
    elif a[0] == "look":          # look clothes_in.npz out_prefix shot,shot [sim results]
        look(a[1], a[4:], a[2], a[3].split(","))
