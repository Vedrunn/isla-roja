"""Step 3 of Calvin's clothes (see hero_cloth.py): put the crumpled shirt and trousers together, lay them out flat, and draw what is too fine for the mesh.
blender -b --python-exit-code 1 -P hero_clothmap.py -- clothes_in.npz sim_shirt.npz sim_trousers.npz clothes_out.npz
  - the collar, the lapels, the loops and the buttons go along with the shirt and trousers under them
  - every garment is cut into charts (front, back, half sleeves, half legs) and unwrapped with the grain of the cloth upright
hero_export.py decimates the result and calls bake() here: the map holds, per texel, the folds the decimated mesh has lost, the seams with their
stitching, a few soft creases (R, G: the normal in the surface's frame) and how deep in a fold it lies (B).
"""
import bpy, sys, os, math
import numpy as np
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hero_cloth import Clothes, units, tri_normals, edges_of, boundary, mesh_object, dist_to, fbm, ss, log

SIZE = 2048


def follow(P, src, dst, k=6):
    """Where P goes when the cloth under it goes from src to dst."""
    kd = KDTree(len(src))
    for i, p in enumerate(src):
        kd.insert(Vector(p), i)
    kd.balance(); out = np.empty_like(P); D = dst - src
    for i, p in enumerate(P):
        h = kd.find_n(Vector(p), k); w = np.array([1 / (d + 0.003) ** 2 for _, _, d in h])
        out[i] = p + (D[[j for _, j, _ in h]] * w[:, None]).sum(0) / w.sum()
    return out


def lift(P, bvh, gap, only=None):
    """Keep a patch outside the cloth it lies on."""
    n = 0
    for i, p in enumerate(P):
        loc, nor, _, d = bvh.find_nearest(Vector(p))
        if loc is None or d > 0.03 or (only is not None and not only[i]):
            continue
        s = (Vector(p) - loc).dot(nor)
        if s < gap:
            P[i] = p + np.array(nor) * (gap - s); n += 1
    return n


def smooth(P, T, rounds, k=0.5):
    E, _, c = edges_of(T); cnt = np.maximum(np.bincount(E.ravel(), minlength=len(P)), 1)[:, None]
    for _ in range(rounds):
        S = np.zeros_like(P); np.add.at(S, E[:, 0], P[E[:, 1]]); np.add.at(S, E[:, 1], P[E[:, 0]]); P = P + (S / cnt - P) * k
    return P


def bridge(Q, lo, hi, w=0.026):
    """The small of the back: the garment as modelled dips into a slit down the middle. Cloth goes straight across."""
    x, y, z = Q.T; near = np.nonzero((y > 0.02) & (np.abs(x) < 0.05))[0]; kd = KDTree(len(near))
    for k, i in enumerate(near):
        kd.insert(Vector((x[i], 0, z[i])), k)
    kd.balance(); out = Q.copy()
    def at(a, b):
        h = kd.find_n(Vector((a, 0, b)), 6); return np.mean([y[near[k]] for _, k, _ in h])
    for i in np.nonzero((np.abs(x) < w) & (y > 0.0) & (z > lo - 0.02) & (z < hi + 0.02))[0]:
        u = (x[i] + w) / (2 * w); s = at(-w, z[i]) * (1 - u) + at(w, z[i]) * u + 0.0015 * (1 - (x[i] / w) ** 2)
        k = ss(lo - 0.02, lo, z[i]) * ss(hi + 0.02, hi, z[i]) * ss(1.0, 0.7, abs(x[i]) / w)
        out[i, 1] = y[i] + max(0.0, s - y[i]) * k
    return out


# ============================================================================================ the charts
def charts_of(name, C, P, T):
    """A chart number per triangle."""
    c = P[T].mean(1); x, y, z = c.T
    if name == "Shirt":
        J = C.J; W = C.W["Shirt"]; names = list(J)
        arm_ix = [i for i, n in enumerate(names) if n.startswith(("upperarm", "lowerarm", "wrist", "metacarpal", "finger"))]
        a = C.W2[name][:, arm_ix].sum(1)[T].mean(1) > 0.5
        out = np.where(y < np.interp(z, [0.9, 1.3, 1.5], [0.02, 0.02, 0.0]), 0, 1)
        for S, sg, base in (("L", 1, 2), ("R", -1, 4)):
            A, E, H = J["upperarm01." + S], J["lowerarm01." + S], J["wrist." + S]
            ya = np.interp(-z, [-A[2], -E[2], -H[2]], [A[1], E[1], H[1]])
            m = a & (x * sg > 0); out[m] = base + (y[m] > ya[m])
        return out
    if name == "Pants":
        side = np.where(x > 0, 0, 2); J = C.J
        ya = np.interp(z, [J["foot.L"][2], J["lowerleg01.L"][2], J["upperleg01.L"][2], 0.95], [J["foot.L"][1] + 0.01, J["lowerleg01.L"][1], J["upperleg01.L"][1], 0.01])
        return side + (y > ya)
    return np.zeros(len(T), int)


def tidy_charts(T, ch, rounds=12):
    """No islands and no ragged edges: every triangle goes with most of its neighbours, and every chart is one piece."""
    E, inv, _ = edges_of(T); inv = inv.ravel(); k = len(T); of = [[] for _ in E]
    for t in range(k):
        for j in range(3):
            of[inv[t + j * k]].append(t)
    nb = [[u for j in range(3) for u in of[inv[t + j * k]] if u != t] for t in range(k)]
    for _ in range(rounds):
        new = ch.copy()
        for t in range(k):
            v = [ch[u] for u in nb[t]]
            if v and v.count(ch[t]) < len(v) / 2:
                new[t] = max(set(v), key=v.count)
        if (new == ch).all():
            break
        ch = new
    for _ in range(4):
        seen = -np.ones(k, int); comps = []
        for t in range(k):
            if seen[t] < 0:
                st, m = [t], []; seen[t] = len(comps)
                while st:
                    u = st.pop(); m.append(u)
                    for v in nb[u]:
                        if seen[v] < 0 and ch[v] == ch[u]:
                            seen[v] = seen[u]; st.append(v)
                comps.append(m)
        big = {}
        for i, m in enumerate(comps):
            if len(m) > len(comps[big.get(ch[m[0]], i)]) or ch[m[0]] not in big:
                big[ch[m[0]]] = i
        lost = [m for i, m in enumerate(comps) if big[ch[m[0]]] != i]
        if not lost:
            break
        for m in lost:
            s = [ch[v] for u in m for v in nb[u] if ch[v] != ch[u]]
            if s:
                ch[m] = max(set(s), key=s.count)
    return ch


def unwrap(P, T, ch):
    """uv per corner (triangles, 3, 2) in metres, each chart on its own, upright; and the charts' sizes."""
    ob = mesh_object("uw", P, T); me = ob.data; me.uv_layers.new(name="uv")
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    for e in bm.edges:
        e.seam = bool(len(e.link_faces) == 2 and ch[e.link_faces[0].index] != ch[e.link_faces[1].index])
    bm.to_mesh(me); bm.free()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0.0); bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(len(T) * 6, np.float32); me.uv_layers["uv"].data.foreach_get("uv", uv); uv = uv.reshape(-1, 3, 2).astype(float)
    bpy.data.objects.remove(ob)
    size = {}
    X = P[T]; area3 = 0.5 * np.linalg.norm(np.cross(X[:, 1] - X[:, 0], X[:, 2] - X[:, 0]), axis=1)
    for c in np.unique(ch):
        m = ch == c; u = uv[m]
        d1, d2 = u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]; a2 = 0.5 * (d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0])
        u = u * math.sqrt(area3[m].sum() / np.abs(a2).sum())
        q = u.reshape(-1, 2); zc = X[m].reshape(-1, 3)[:, 2]; g = np.linalg.lstsq(np.c_[q, np.ones(len(q))], zc, rcond=None)[0][:2]
        g /= np.linalg.norm(g); q = np.stack([q @ [g[1], -g[0]], q @ g], 1)
        q -= q.min(0); size[c] = q.max(0); uv[m] = q.reshape(-1, 3, 2)
    return uv, size


def pack(sizes, gap=0.010):
    """Places for the rectangles (w, h in metres, all at one scale) in the smallest square, by the skyline method. Returns the places and the side."""
    order = sorted(range(len(sizes)), key=lambda i: -sizes[i][1]); side = 1.02 * math.sqrt(sum((w + gap) * (h + gap) for w, h in sizes))
    while True:
        sky = [(gap, gap, side - gap)]; at = [None] * len(sizes); ok = True       # (x, y, width) pieces; the corner at 0, 0 stays free
        for i in order:
            w, h = sizes[i][0] + gap, sizes[i][1] + gap; best = None
            for j in range(len(sky)):
                x = sky[j][0]
                if x + w > side:
                    break
                y, k, left = 0, j, w
                while left > 1e-9 and k < len(sky):
                    y = max(y, sky[k][1]); left -= sky[k][2]; k += 1
                if left <= 1e-9 and y + h <= side and (best is None or (y, x) < best[:2]):
                    best = (y, x)
            if best is None:
                ok = False; break
            y, x = best; at[i] = (x, y); new = []
            for a, b, c in sky:
                for p, q in ((a, min(a + c, x)), (max(a, x + w), a + c)):
                    if q - p > 1e-9:
                        new.append((p, b, q - p))
            new.append((x, y + h, w)); sky = sorted(new)
        if ok:
            return at, side
        side *= 1.01


def prepare(src, sim_shirt, sim_trousers, dst):
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    C = Clothes(src); out = {}; C.W2 = {}; V = {}
    for name, f in (("Shirt", sim_shirt), ("Pants", sim_trousers)):
        z = np.load(f); n = len(z["P"]); E = edges_of(z["T"])[0]
        assert len(z["P2"]) == n + len(E)
        C.W2[name] = np.concatenate([C.W[name], 0.5 * (C.W[name][E[:, 0]] + C.W[name][E[:, 1]])])
        V[name] = [z["P2"], bridge(z["Q2"], *((0.94, 1.12) if name == "Shirt" else (0.89, 1.0))), z["T2"]]
        out["edges_" + name] = E
    P0, Q, T = V["Shirt"]
    bvh = BVHTree.FromPolygons([Vector(q) for q in Q], T.tolist())
    for name, gap in (("Lapel.L", 0.0012), ("Lapel.R", 0.0012), ("Collar", 0.0030)):
        p = follow(C.P[name], P0, Q); t = C.T[name]
        only = None if name != "Collar" else (p[:, 2] < 1.515)
        for _ in range(3):
            n = lift(p, bvh, gap, only); p = smooth(p, t, 1, 0.25)
        n = lift(p, bvh, gap, only); V[name] = [C.P[name], p, t]
        log("%s: goes with the shirt, %d of %d lifted clear of it" % (name, n, len(p)))
    for i, name in enumerate(C.names):
        if name.startswith("Button"):
            p = C.P[name]; on = V["Shirt"]
            c = follow(p.mean(0, keepdims=True), on[0], on[1])[0]
            b = BVHTree.FromPolygons([Vector(q) for q in on[1]], on[2].tolist()); loc, nor, _, _ = b.find_nearest(Vector(c))
            q = p - p.mean(0) + c; s = min((Vector(v) - loc).dot(nor) for v in q); q = q + np.array(nor) * (0.0004 - s) if s < 0.0004 else q
            out["Q_" + name] = q; log("%s: moved %.1f mm" % (name, 1000 * np.linalg.norm(q - p, axis=1).mean()))
        elif name.startswith("Belt_Loop"):
            out["Q_" + name] = C.P[name]
    sizes, where, UV = [], [], {}
    for name, (p0, q, t) in V.items():
        # (unwrapped as the smooth garment: the folds would stretch the cloth's layout)
        flat = smooth(q, t, 30) if name in ("Shirt", "Pants") else q
        ch = tidy_charts(t, charts_of(name, C, flat, t)); uv, size = unwrap(flat, t, ch); UV[name] = (uv, ch)
        for c, s in size.items():
            sizes.append(s); where.append((name, c))
    at, side = pack(sizes)
    for (name, c), a in zip(where, at):
        uv, ch = UV[name]; uv[ch == c] += a
    log("%d charts on %.2f m of cloth, %.0f%% used, %.2f mm a texel" % (len(sizes), side, 100 * sum(w * h for w, h in sizes) / side ** 2, 1000 * side / SIZE))
    for name, (p0, q, t) in V.items():
        out["Q_" + name], out["P_" + name], out["T_" + name], out["UV_" + name] = q, p0, t, UV[name][0] / side
        assert 0 < out["UV_" + name].min() and out["UV_" + name].max() < 1
    np.savez_compressed(dst, side=side, **out); log("wrote", dst)


# ============================================================================================ the map
def raster(uv, T, attrs):
    """attrs (per corner, (n, 3, k)) over the texels that the triangles cover. Triangles of a size are done together, every texel of their boxes at once."""
    k = attrs.shape[2]; img = np.zeros((SIZE, SIZE, k), np.float32); on = np.zeros((SIZE, SIZE), bool)
    px = uv * SIZE - 0.5; lo = np.maximum(np.floor(px.min(1)), 0).astype(int); box = (np.ceil(px.max(1)).astype(int) - lo + 1).max(1)
    e1, e2 = px[:, 1] - px[:, 0], px[:, 2] - px[:, 0]; d = e1[:, 0] * e2[:, 1] - e2[:, 0] * e1[:, 1]; todo = np.abs(d) > 1e-9; last = 0
    for K in (4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 256, 512):
        ids = np.nonzero(todo & (box > last) & (box <= K))[0]; last = K; step = max(1, 4000000 // (K * K))
        oy, ox = (g.ravel() for g in np.mgrid[0:K, 0:K])
        for s in range(0, len(ids), step):
            i = ids[s:s + step]; X, Y = lo[i, 0:1] + ox, lo[i, 1:2] + oy; qx, qy = X - px[i, 0, 0:1], Y - px[i, 0, 1:2]
            w1 = (qx * e2[i, 1:2] - e2[i, 0:1] * qy) / d[i, None]; w2 = (e1[i, 0:1] * qy - qx * e1[i, 1:2]) / d[i, None]
            r, c = np.nonzero((w1 >= -1e-6) & (w2 >= -1e-6) & (w1 + w2 <= 1 + 1e-6) & (X < SIZE) & (Y < SIZE))
            w1, w2, x, y, j = w1[r, c][:, None], w2[r, c][:, None], X[r, c], Y[r, c], i[r]
            img[y, x] = attrs[j, 0] * (1 - w1 - w2) + attrs[j, 1] * w1 + attrs[j, 2] * w2; on[y, x] = True
    return img, on


NEAR = ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1))


def spread(img, on, rounds=8):
    """The charts' edges carried outwards, so that filtering does not pick up what is between them."""
    img = img.copy(); on = on.copy()
    for _ in range(rounds):
        p = np.pad(on, 1); g = np.zeros_like(on)
        for dy, dx in NEAR:
            g |= p[1 + dy:SIZE + 1 + dy, 1 + dx:SIZE + 1 + dx]
        y, x = np.nonzero(g & ~on); s = np.zeros((len(y), img.shape[2])); n = np.zeros((len(y), 1))
        for dy, dx in NEAR:
            v, u = np.clip(y + dy, 0, SIZE - 1), np.clip(x + dx, 0, SIZE - 1); o = on[v, u][:, None]; s += img[v, u] * o; n += o
        img[y, x] = s / np.maximum(n, 1); on[y, x] = True
    return img, on


def coarse(fn, P, m):
    """fn at every third texel of the mask m (P: the points of its texels, in order), and smoothly in between."""
    full = np.zeros((SIZE, SIZE, 3), np.float32); full[m] = P; S = full[1::3, 1::3]; on = m[1::3, 1::3]; H = np.zeros(on.shape); W = on.astype(float); H[on] = fn(S[on].astype(float))
    y, x = np.nonzero(m); fy, fx = np.clip((y - 1) / 3, 0, on.shape[0] - 1.001), np.clip((x - 1) / 3, 0, on.shape[1] - 1.001); j, i = fy.astype(int), fx.astype(int); v, u = fy - j, fx - i
    h = w = 0
    for dj, di, k in ((0, 0, (1 - v) * (1 - u)), (0, 1, (1 - v) * u), (1, 0, v * (1 - u)), (1, 1, v * u)):
        k = k * W[j + dj, i + di]; h = h + k * H[j + dj, i + di]; w = w + k
    return h / np.maximum(w, 1e-6)


def bump(d, w):
    return np.exp(-(d / w) ** 2)


def stitches(d, along, pitch=0.0034):
    """A row of thread: short raised dashes at distance d from its line."""
    f = (along / pitch) % 1.0
    return bump(d, 0.00075) * (ss(0.0, 0.18, f) * ss(0.86, 0.68, f))


def sewing(name, P, J, edge):
    """Height (m) and darkness of seams and stitching at the points P (the garment as drawn, rest pose). edge: distance to its open edge."""
    x, y, z = P.T; h = np.zeros(len(P)); dark = np.zeros(len(P)); ax = np.abs(x)

    def seam(d, along, on, rows=(0.0032,), deep=0.00055, side=1):
        nonlocal h, dark
        h -= deep * bump(d, 0.0009) * on; dark += 0.30 * bump(d, 0.0011) * on
        for r in rows:
            s = stitches(d - r * side, along) * on; h += 0.00030 * s; dark -= 0.10 * s
            h -= 0.00016 * bump(d - r * side, 0.0018) * on; dark += 0.07 * bump(d - r * side, 0.0020) * on
    if name == "Shirt":
        arm_side = []
        for S, sg in (("L", 1), ("R", -1)):
            A, E = J["upperarm01." + S], J["lowerarm01." + S]; u = (E - A) / np.linalg.norm(E - A); s = (P - A) @ u
            r = np.linalg.norm(P - A - s[:, None] * u, axis=1); m = (x * sg > 0) & (r < 0.13)
            out = ss(ax * 0 + 0.0, 0.01, (x - A[0]) * sg + 0.045)
            seam(s - 0.012 - 0.35 * (A[0] * sg - ax), y, m * out * (z > 1.33))                                    # the armhole
        front = y < 0
        for d in (0.0145, ):                                                                        # the placket
            seam(ax - d, z, front * (z < 1.30) * (ax < 0.03), rows=(0.0028,), side=-1)
        yk = 1.405 - 0.012 * bump(x, 0.07)
        seam(z - yk, x, (y > 0.0) * (ax < 0.17), side=1)                                            # the yoke across the back
        seam(y - 0.018, z, (z < 1.27) * (ax > 0.09), rows=())                                       # the sides
    elif name == "Pants":
        for S, sg in (("L", 1), ("R", -1)):
            m = x * sg > 0; hip, kn, ft = J["upperleg01." + S], J["lowerleg01." + S], J["foot." + S]
            ay = np.interp(z, [ft[2], kn[2], hip[2], 0.95], [ft[1] + 0.01, kn[1], hip[1], 0.01]); cx = np.interp(z, [ft[2], kn[2], hip[2]], [ft[0], kn[0], hip[0]]) * sg
            seam(y - ay, z, m * (ax > cx), rows=(0.003,))                                          # the side of the leg, and the inside
            seam(y - ay, z, m * (ax < cx) * (z < 0.80), rows=(0.003, 0.0085))
            t = np.clip((ax - 0.085) / 0.07, 0, 1); pz = 0.925 - 0.075 * t ** 0.6                     # the front pockets
            on = m * (y < ay) * (ax > 0.083) * (z > 0.82); seam(z - pz, ax, on, rows=(0.004, 0.0095), side=-1, deep=0.0011)
            bx, w, top, bot = 0.079, 0.056, 0.882, 0.760                                             # the back pockets: a patch sewn on
            low = bot + 0.018 * np.clip(np.abs(ax - bx) / w, 0, 1); d = np.minimum(np.minimum(w - np.abs(ax - bx), top - z), (z - low) * 0.98)
            back = (y > ay) * m
            h += 0.0009 * ss(-0.0006, 0.0008, d) * back; dark += 0.35 * bump(d + 0.0006, 0.0011) * back
            al = np.where(np.abs(ax - bx) > w - 0.012, z, ax)
            for r in (0.0030, 0.0085):
                s = stitches(d - r, al) * back; h += 0.0003 * s; dark -= 0.1 * s
        fly = np.where(z > 0.83, 0.030, 0.030 - 0.030 * ss(0.83, 0.79, z)); f = (y < 0) * (z > 0.792) * (z < 0.935)
        for r in (0.0, 0.0055):
            s = stitches(x - fly + r, z) * f; h += 0.0003 * s; dark -= 0.08 * s
        h -= 0.0006 * bump(x, 0.0012) * f; dark += 0.35 * bump(x, 0.0014) * f
        seam(y * 0 + x, z, (y > 0.0) * (z > 0.80) * (z < 0.935), rows=(0.003, 0.0085))                  # the seat
        seam(z - 0.935, x, np.ones(len(P)), rows=(0.003,), side=-1)                                    # the waistband
    off = {"Shirt": 0.006, "Pants": 0.016}.get(name, 0.0045)
    along = np.where(np.abs(y) < 1, x + 0.7 * z + 0.7 * y, 0)
    s = stitches(edge - off, along); h += 0.0003 * s; dark -= 0.08 * s; h -= 0.00016 * bump(edge - off, 0.0018)
    h += 0.0005 * ss(off + 0.001, off - 0.001, edge); dark += 0.22 * ss(0.0016, 0.0, edge)
    return h, dark


def creases(P, amount):
    """The few soft lines that stay in cloth that has been sat in and slept in: crests of a warped noise, far apart."""
    h = np.zeros(len(P))
    for scale, high, seed in ((11.0, 0.0007, 61), (23.0, 0.00028, 62)):
        w = P + 0.018 * np.stack([fbm(P, scale * 0.8, 2, seed + 10 + i) for i in range(3)], 1)
        n = fbm(w * np.array([1.0, 1.0, 0.62]), scale, 2, seed)
        h += high * np.maximum(0, 1 - np.abs(n) / 0.16) ** 1.5 * ss(-0.05, 0.35, fbm(P, scale * 0.35, 2, seed + 5))
    return h * amount


def bake(data, J, lows, dst):
    """lows: {part: (positions, triangles, uv per corner)} of level 0, rest pose. Writes the map."""
    side = float(data["side"]); nx = np.zeros((SIZE, SIZE, 3)); ONE = np.zeros((SIZE, SIZE), bool); H = np.zeros((SIZE, SIZE)); B = np.full((SIZE, SIZE), 0.0); gone = 0
    for name, (LP, LT, LUV) in lows.items():
        Q, P0, T, uv = data["Q_" + name], data["P_" + name], data["T_" + name], data["UV_" + name]
        N = tri_normals(Q, T)
        # how deep in a fold: the smoothed cloth's height over the cloth, at two widths
        cav = sum(k * ((smooth(Q, T, r) - Q) * N).sum(1) for r, k in ((12, 1 / 0.0022), (60, 1 / 0.007))) if name in ("Shirt", "Pants") else np.zeros(len(Q))
        e = dist_to(P0, P0[boundary(T)])
        hi, on = raster(uv, T, np.concatenate([N, P0, cav[:, None], e[:, None]], 1)[T])
        # level 0's own normal and frame
        LN = tri_normals(LP, LT); X, U = LP[LT], LUV; e1, e2 = X[:, 1] - X[:, 0], X[:, 2] - X[:, 0]; d1, d2 = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]
        det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]; det = np.where(np.abs(det) < 1e-12, 1e-12, det)[:, None]
        tu = units((e1 * d2[:, 1:] - e2 * d1[:, 1:]) / det); tv = units((e2 * d1[:, :1] - e1 * d2[:, :1]) / det)
        lo, lon = raster(LUV, LT, np.concatenate([LN[LT], np.repeat(tu[:, None], 3, 1), np.repeat(tv[:, None], 3, 1), X], 2))
        m = on & lon; gone += (on & ~lon).sum()
        n = units(lo[m][:, :3].astype(float)); t = lo[m][:, 3:6]; t = units(t - n * (t * n).sum(1, keepdims=True)); b = lo[m][:, 6:9]; b = units(b - n * (b * n).sum(1, keepdims=True))
        h = units(hi[m][:, :3]); ts = np.stack([(h * t).sum(1), (h * b).sum(1), np.maximum((h * n).sum(1), 0.15)], 1)
        nx[m] = units(ts); ONE |= m
        p = hi[m][:, 3:6]; sh, dark = sewing(name, p, J, hi[m][:, 7])
        calm = 1.0 if name in ("Shirt",) else 0.8 if name == "Pants" else 0.5
        cr = coarse(lambda q: creases(q, calm), p, m); H[m] = sh + cr; c = hi[m][:, 6]
        B[m] = 0.45 * np.clip(c, -0.5, 1.4) + dark - cr * 160
        log("map: %s, folds over the mesh %.1f deg on average" % (name, np.degrees(np.arccos(np.clip(nx[m][:, 2], -1, 1))).mean()))
    log("map: %d texels of the cloth are outside level 0's layout" % gone)
    HS, _ = spread(H[..., None], ONE, 10); HS = HS[..., 0]; px = side / SIZE
    gx = (np.roll(HS, -1, 1) - np.roll(HS, 1, 1)) / (2 * px); gy = (np.roll(HS, -1, 0) - np.roll(HS, 1, 0)) / (2 * px)
    nx[~ONE] = (0, 0, 1); full = units(np.stack([nx[..., 0] - gx * nx[..., 2], nx[..., 1] - gy * nx[..., 2], nx[..., 2]], -1))
    out = np.concatenate([full * 0.5 + 0.5, np.clip(0.75 - 0.5 * B, 0, 1)[..., None]], -1)
    out, _ = spread(out, ONE, 12); rest = ~_
    out[rest] = (0.5, 0.5, 1, 0.75); rgb = np.stack([out[..., 0], out[..., 1], out[..., 3]], -1); rgb[:4, :4] = (0.5, 0.5, 0.75)
    im = bpy.data.images.new("clothmap", SIZE, SIZE, alpha=False); im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.concatenate([rgb, np.ones((SIZE, SIZE, 1))], -1).astype(np.float32).ravel())
    im.filepath_raw = dst; im.file_format = 'WEBP'; im.save(quality=100)          # (100: without loss)
    log("wrote", dst, os.path.getsize(dst))


if __name__ == "__main__":
    prepare(*sys.argv[sys.argv.index("--") + 1:][:4])
