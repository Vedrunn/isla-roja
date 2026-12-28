"""Stage 3 (Blender): put Calvin together. blender -b --factory-startup -P build.py -- <repo> <work dir>
Keeps the old model's body, clothes, skeleton and skin weights; swaps in the parts of parts.py, gives everything its place in the texture maps, bakes the ambient occlusion
and writes four levels of detail to <repo>/assets/people/calvin.pbin.gz. Also <work>/boots.npz for paint_gear.py. Source: assets/people/calvin.pbin.b64."""
import bpy, sys, os, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pbin, parts
from parts import unit, normals, box, Mesh, tube, crease
from tex import ss, srgb, fbm
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
REPO, WORK = sys.argv[-2:]; t0 = time.time(); say = lambda *a: print("[%5.1f]" % (time.time() - t0), *a, flush=True)
j, L = pbin.read(REPO + "/assets/people/calvin.pbin.b64"); names = j["bones"]; old = [m["name"] for m in j["materials"]]; O = L[0]; z = np.load(WORK + "/skin.npz")
OP, OT, OM = O["position"].astype(float), O["tri"], O["mat"]; SW = O["skinWeight"] / 255.
of = lambda n, d=O: np.nonzero(d["mat"] == old.index(n))[0]


def tree(P):
    k = KDTree(len(P)); [k.insert(Vector(p), i) for i, p in enumerate(P)]; k.balance(); return k
near = lambda k, Q: np.array([k.find(Vector(q))[1] for q in Q])
def weights_from(ids): return O["skinIndex"][ids], SW[ids]
def comps(ids):
    T = OT[np.isin(OT[:, 0], ids)]; key = np.unique(np.round(OP, 5), axis=0, return_inverse=True)[1].ravel(); lab = np.arange(key.max() + 1); K = key[T]
    while True:
        m = lab[K].min(1); q = lab.copy(); [np.minimum.at(q, K[:, k], m) for k in range(3)]
        if (q == lab).all(): break
        lab = q
    l = lab[key[ids]]; return [ids[l == u] for u in np.unique(l)]
def sub(ids):
    r = -np.ones(len(OP), int); r[ids] = np.arange(len(ids)); T = OT[np.isin(OT, ids).all(1)]; return OP[ids], r[T]


def decimate(P, T, UV, tris):
    """Blender's collapse, the layout kept. Returns positions, triangles, layout per corner."""
    me = bpy.data.meshes.new("d"); me.from_pydata(P.tolist(), [], T.tolist()); me.uv_layers.new(name="u").data.foreach_set("uv", UV.astype(np.float32).ravel()); ob = bpy.data.objects.new("d", me); bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new("d", 'DECIMATE'); m.ratio = tris / len(T); ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); em = ev.to_mesh(); em.calc_loop_triangles()
    co = np.empty(len(em.vertices) * 3, np.float32); em.vertices.foreach_get("co", co); t = np.empty(len(em.loop_triangles) * 3, np.int32); em.loop_triangles.foreach_get("vertices", t); lp = t.copy(); em.loop_triangles.foreach_get("loops", lp); uv = np.empty(len(em.loops) * 2, np.float32); em.uv_layers[0].data.foreach_get("uv", uv)
    ev.to_mesh_clear(); bpy.data.objects.remove(ob); return co.reshape(-1, 3).astype(float), t.reshape(-1, 3), uv.reshape(-1, 2)[lp].reshape(-1, 3, 2).astype(float)
def split(P, T, UV, N, tag):    # a vertex for each place in the layout
    k = np.concatenate([T.reshape(-1, 1), np.round(UV.reshape(-1, 2) * 65535).astype(int), np.repeat(tag, 3)[:, None]], 1); u, inv = np.unique(k, axis=0, return_inverse=True); return P[u[:, 0]], inv.reshape(-1, 3), u[:, 1:3] / 65535, N[u[:, 0]], u[:, 3], u[:, 0]


MATS = [("cloth_shirt", [.9, 0, 0, 0], [18, 0, 0, 0]), ("cloth_trousers", [.9, 0, 0, 0], [19, 0, 0, 0]), ("head", [.5, 0, 0, 0], [20, 0, 0, 1]), ("head_mid", [.5, .45, 0, 0], [20, 0, 0, 1]), ("head_thin", [.5, 1, 0, 0], [20, 0, 0, 1]), ("arms", [.5, 0, 0, 0], [20, 0, 0, 2]), ("arms_thin", [.5, .3, 0, 0], [20, 0, 0, 2]),
        ("hair", [.5, 0, 0, 0], [21, 0, 0, 2]), ("leather", [.5, 0, 0, 0], [22, 0, 0, 2]), ("metal", [.35, 0, .75, 0], [23, 0, 0, 2]), ("eye", [.1, 0, 0, 0], [24, 0, 0, 2]), ("dial", [.1, 0, 0, 0], [25, 0, 0, 2]), ("lash", [.6, 0, 0, 0], [22, 0, 0, 2])]
MI = {m[0]: i for i, m in enumerate(MATS)}; ALIAS = dict(shirt="cloth_shirt", trousers="cloth_trousers"); LODS = [[] for _ in range(4)]
def put(level, P, T, UV, N, mat, w, ao=None): LODS[level].append(dict(P=np.asarray(P, float), T=np.asarray(T, int), UV=np.asarray(UV, float), N=np.asarray(N, float), mat=np.full(len(P), MI[mat]) if isinstance(mat, str) else mat, si=w[0], sw=w[1], ao=ao))

# ============================================================ skin
skinV = of("skin"); kskin = tree(OP[skinV]); wskin = lambda Q: weights_from(skinV[near(kskin, Q)])
zP, zT, zUV, lay = z["P"], z["T"], z["UV"], z["layer"]; zN = normals(zP, zT)
for lv, tris in enumerate((None, 5400, 2100, 900)):
    U = zUV.copy(); U[lay == 2, :, 0] += 2
    P, T, U = (zP, zT, U) if tris is None else decimate(zP, zT, U, tris)
    b = U[:, :, 0].mean(1) > 1.4; U[b, :, 0] -= 2; U = np.clip(U, 0, 1); P2, T2, U2, N2, tg, src = split(P, T, U, normals(P, T), b.astype(int))
    ax = np.abs(P2[:, 0]); ear = (ax > .0755) & (P2[:, 1] > 1.57) & (P2[:, 1] < 1.652); mid = ((ax > .071) & (P2[:, 1] > 1.57) & (P2[:, 1] < 1.652)) | ((ax < .019) & (P2[:, 2] > .147) & (np.abs(P2[:, 1] - 1.588) < .014))
    mat = np.where(tg == 1, np.where(P2[:, 1] < .82, MI["arms_thin"], MI["arms"]), np.where(ear, MI["head_thin"], np.where(mid, MI["head_mid"], MI["head"]))); put(lv, P2, T2, U2, N2, mat, wskin(P2))
say("skin", [len(l[0]["T"]) for l in LODS])
bs = BVHTree.FromPolygons(zP.tolist(), zT.tolist()); sN = zN.copy(); nb = np.concatenate([zT[:, [0, 1]], zT[:, [1, 2]], zT[:, [2, 0]]])
for _ in range(12): q = sN.copy(); np.add.at(q, nb[:, 0], sN[nb[:, 1]]); np.add.at(q, nb[:, 1], sN[nb[:, 0]]); sN = unit(q)
def closest(p, NN=sN): c, _, i, _ = bs.find_nearest(Vector(p)); c = np.array(c); t = zT[i]; w = 1 / (np.linalg.norm(zP[t] - c, axis=1) + 1e-5); return c, unit((NN[t] * w[:, None]).sum(0))

# ============================================================ clothes: as they were, only the belt loops go
loops = [c for c in comps(of("trousers")) if len(c) < 400]; gone = np.concatenate(loops); say("belt loops", len(loops), [OP[c].mean(0).round(3).tolist() for c in loops])
def ease_armpits(D, ids, T, reach=.15):
    """Under the arms two neighbours of the shirt hung one on the chest and the other on the upper arm, and the triangle between them was pulled out to a strip whenever he
    raised it. The change from the one to the other is spread over the cloth there: a hand's breadth on either side, measured along the shirt."""
    P = D["position"][ids].astype(float); _, w = np.unique(np.round(P, 5), axis=0, return_inverse=True); w = w.ravel(); n = w.max() + 1; Q = np.zeros((n, 3)); Q[w] = P
    W = np.zeros((n, len(names))); one = np.zeros(n, int); one[w] = np.arange(len(ids)); [np.add.at(W, (np.arange(n), D["skinIndex"][ids][one][:, k]), D["skinWeight"][ids][one][:, k] / 255.) for k in range(4)]; W /= W.sum(1, keepdims=True)
    e = np.unique(np.sort(np.concatenate([w[T][:, [0, 1]], w[T][:, [1, 2]], w[T][:, [2, 0]]]), 1), axis=0); e = e[e[:, 0] != e[:, 1]]; ln = np.linalg.norm(Q[e[:, 0]] - Q[e[:, 1]], axis=1) + 1e-4
    isarm = np.array([("Arm" in b or "arm" in b) for b in names]); a = W[:, isarm].sum(1); jump = (np.abs(a[e[:, 0]] - a[e[:, 1]]) > .3) & (np.abs(Q[e[:, 0], 0]) < .2) & (Q[e[:, 0], 1] < 1.30); d = np.full(n, 9.); d[e[jump].ravel()] = 0
    for _ in range(200):
        q = d.copy(); np.minimum.at(q, e[:, 0], d[e[:, 1]] + ln); np.minimum.at(q, e[:, 1], d[e[:, 0]] + ln)
        if (q == d).all(): break
        d = q
    m = ss(reach, .3 * reach, d)[:, None]; f_ = np.concatenate([e[:, 0], e[:, 1]]); t_ = np.concatenate([e[:, 1], e[:, 0]]); c = np.concatenate([1 / ln, 1 / ln]); q = (m[f_, 0] > 0); f_, t_, c = f_[q], t_[q], c[q]; o = np.argsort(f_, kind="stable"); f_, t_, c = f_[o], t_[o], c[o]
    who, st = np.unique(f_, return_index=True); use = np.nonzero(W[np.union1d(who, t_)].any(0))[0]; A = W[:, use].astype(np.float32); A0, mw, c = A[who].copy(), m[who].astype(np.float32), (c / np.repeat(np.add.reduceat(c, st), np.diff(np.append(st, len(c)))))[:, None].astype(np.float32)
    for _ in range(600): A[who] = A0 * (1 - mw) + (.5 * A[who] + .5 * np.add.reduceat(A[t_] * c, st, axis=0)) * mw      # (only the places and the bones it concerns)
    W[:, use] = A
    si = np.argsort(-W, 1)[:, :4]; sw = np.take_along_axis(W, si, 1); sw /= sw.sum(1, keepdims=True); a2 = W[:, isarm].sum(1)
    say("armpits: %d of %d places eased, biggest step between neighbours %.2f -> %.2f" % ((m > 0).sum(), n, np.abs(a[e[:, 0]] - a[e[:, 1]])[(d[e] < .02).any(1)].max(initial=0), np.abs(a2[e[:, 0]] - a2[e[:, 1]])[(d[e] < .02).any(1)].max(initial=0))); return si[w], sw[w]
for lv, D in enumerate(L):
    for nm in ("shirt", "trousers"):
        ids = np.nonzero(D["mat"] == old.index(nm))[0]
        if lv == 0 and nm == "trousers": ids = np.setdiff1d(ids, gone)
        r = -np.ones(len(D["mat"]), int); r[ids] = np.arange(len(ids)); T = r[D["tri"][np.isin(D["tri"], ids).all(1)]]; n = D["normal"][ids, :3] / 127.; put(lv, D["position"][ids], T, D["uv"][ids] / 65535, unit(n), ALIAS[nm], ease_armpits(D, ids, T) if nm == "shirt" else (D["skinIndex"][ids], D["skinWeight"][ids] / 255.))

# ============================================================ boots and soles: the left ones, and their mirror image
FLIP = np.array([names.index(n[:-2] + (".R" if n.endswith(".L") else ".L")) if n[-2:] in (".L", ".R") else names.index(n.replace("Left", "@").replace("Right", "Left").replace("@", "Right")) for n in names])
def both(lv, P, T, UV, N, mat, w):
    put(lv, P, T, UV, N, mat, w); put(lv, P * [-1, 1, 1], T[:, ::-1], UV, N * [-1, 1, 1], mat, (FLIP[w[0]], w[1]))
bl = np.array([i for i in of("boots") if OP[i, 0] > 0]); P, T = sub(bl); u, inv = np.unique(np.round(P, 6), axis=0, return_inverse=True); T = inv.ravel()[T]; P = u; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
cx = np.array([np.median(P[np.abs(P[:, 2] - q) < .012][:, 0]) for q in P[:, 2]]); me = bpy.data.meshes.new("b"); me.from_pydata(P.tolist(), [], T.tolist()); ob = bpy.data.objects.new("b", me); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True); me.uv_layers.new(name="u")
# cut it up the back: a path of edges from the sole to the top, as near the middle as can be
import heapq
E = {}; 
for e in me.edges: a, b = e.vertices; E.setdefault(a, []).append((b, e.index)); E.setdefault(b, []).append((a, e.index))
mx = np.median(P[P[:, 2] < -.02][:, 0]); st = min(range(len(P)), key=lambda i: abs(P[i, 0] - mx) * 3 + P[i, 1] + max(0, P[i, 2] + .03) * 9); en = min(range(len(P)), key=lambda i: abs(P[i, 0] - mx) * 3 + (P[:, 1].max() - P[i, 1]) * 2 + max(0, P[i, 2] + .02) * 5); D_, pv, hq = {st: 0}, {}, [(0, st)]
while hq:
    d, a = heapq.heappop(hq)
    if a == en: break
    if d > D_[a]: continue
    for b, ei in E[a]:
        c = d + np.linalg.norm(P[a] - P[b]) * (1 + 60 * abs(P[b, 0] - mx) + 30 * max(0, P[b, 2] + .015))
        if c < D_.get(b, 9e9): D_[b] = c; pv[b] = (a, ei); heapq.heappush(hq, (c, b))
a = en
while a != st: a, ei = pv[a]; me.edges[ei].use_seam = True
fc = P[T].mean(1); vampT = (fc[:, 2] > .098 + .22 * (fc[:, 1] - .06)) & (fc[:, 1] < .088); own = {}      # the toe is a piece of its own, cut where its seam is: in one piece it would lie squeezed
for i, t in enumerate(T.tolist()):
    for k in range(3): own.setdefault(tuple(sorted((t[k], t[(k + 1) % 3]))), []).append(vampT[i])
for e in me.edges:
    if len(set(own.get(tuple(sorted(e.vertices)), []))) > 1: e.use_seam = True
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=True, margin=.01); bpy.ops.object.mode_set(mode='OBJECT'); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2).astype(float)
bpy.data.objects.remove(ob); uv = uv.reshape(-1, 3, 2); BUV = np.zeros_like(uv); bb = parts.BOX["boots"]
for sel, (x0, y0, x1, y1) in ((~vampT, (bb[0], bb[1], bb[2], bb[1] + .222)), (vampT, (bb[0], bb[1] + .234, bb[2], bb[3]))):
    q = uv[sel].reshape(-1, 2); q = q - q.mean(0); _, _, Vt = np.linalg.svd(q[::3], full_matrices=False); Vt = Vt if np.linalg.det(Vt) > 0 else Vt * [[1], [-1]]; q = q @ Vt.T; lo, hi = q.min(0), q.max(0); k = min((x1 - x0) / (hi - lo)[0], (y1 - y0) / (hi - lo)[1]); q = (q - (lo + hi) / 2) * k + [(x0 + x1) / 2, (y0 + y1) / 2]; BUV[sel] = q.reshape(-1, 3, 2)
    a3 = np.linalg.norm(np.cross(P[T[sel]][:, 1] - P[T[sel]][:, 0], P[T[sel]][:, 2] - P[T[sel]][:, 0]), axis=1); e_ = BUV[sel]; a2 = np.abs(np.cross(np.pad(e_[:, 1] - e_[:, 0], ((0, 0), (0, 1))), np.pad(e_[:, 2] - e_[:, 0], ((0, 0), (0, 1))))[:, 2]); say("boot piece: texels a mm", np.percentile(np.sqrt(a2 / np.maximum(a3, 1e-12)) * 2.048, (10, 50, 90)).round(2))
np.savez(WORK + "/boots.npz", P=P, T=T, UV=BUV)
wb = tree(OP[bl])
for lv, tris in enumerate((None, 1380, 516, 215)):
    p, t, q = (P, T, BUV) if tris is None else decimate(P, T, BUV, tris); p2, t2, u2, n2, _, _ = split(p, t, np.clip(q, 0, 1), normals(p, t), np.zeros(len(t), int)); both(lv, p2, t2, u2, n2, "leather", weights_from(bl[near(wb, p2)]))
sl = np.array([i for i in of("sole") if OP[i, 0] > 0]); P, T = sub(sl); u, inv = np.unique(np.round(P, 6), axis=0, return_inverse=True); T = inv.ravel()[T]; P = u.copy(); T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; ks = tree(OP[sl])
P[:, 1] += np.where(P[:, 1] < .010, .0085 * ss(.006, .016, P[:, 2]) * ss(.080, .062, P[:, 2]), 0)      # the arch, which leaves a heel
for lv, tris in enumerate((None, 344, 136, 50)):
    p, t = (P, T) if tris is None else decimate(P, T, np.zeros((len(T), 3, 2)), tris)[:2]; f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); fu = unit(f); m = p[t].mean(1); c = np.array([.1165, 0, .09]); under = fu[:, 1] < -.55
    a = np.arctan2(p[t][:, :, 0] - c[0], (p[t][:, :, 2] - c[2]) * .45) / (2 * np.pi) + .5; a = np.where(a - a.mean(1, keepdims=True) < -.4, a + 1, np.where(a - a.mean(1, keepdims=True) > .4, a - 1, a)); a = np.clip(a, 0, 1)
    side = box("sole", np.stack([a, p[t][:, :, 1] / .030], -1), .01); tread = box("tread", np.stack([(p[t][:, :, 0] - .05) / .13, (p[t][:, :, 2] + .05) / .285], -1), .02); q = np.where(under[:, None, None], tread, side)
    idx, t2, n2 = crease(p, t, 50); q2 = np.zeros((len(t2), 3, 2)); p3, t3, u3, _, _, s3 = split(p[idx], t2, q, n2, under.astype(int)); both(lv, p3, t3, u3, n2[s3], "leather", weights_from(sl[near(ks, p3)]))
say("boots")

# ============================================================ the belt
band = OP[np.concatenate([of("shirt"), np.setdiff1d(of("trousers"), gone)])]; band = band[(band[:, 1] > .944) & (band[:, 1] < .990) & (np.abs(band[:, 0]) < .2)]; Y = .9665; c0 = np.array([0, Y, band[:, 2].mean()]); a = np.arctan2(band[:, 0], band[:, 2] - c0[2]); r = np.hypot(band[:, 0], band[:, 2] - c0[2])
A = np.linspace(-np.pi, np.pi, 181)[:-1]; dA = np.abs((a[None] - A[:, None] + np.pi) % (2 * np.pi) - np.pi); R = np.array([r[d < .05].max() for d in dA]); f = np.fft.rfft(R); f[11:] = 0; S_ = np.fft.irfft(f, 180); R = S_ + max(0, np.percentile(R - S_, 96)) + .0008; say("belt radius %.3f..%.3f" % (R.min(), R.max())); rad = lambda t: np.interp((np.asarray(t) + np.pi) % (2 * np.pi) - np.pi, np.r_[A, np.pi], np.r_[R, R[0]])
at = lambda t, o, y=0: c0 + np.stack([np.sin(t) * (rad(t) + o), np.full(np.shape(t), y, float), np.cos(t) * (rad(t) + o)], -1); wbelt = of("belt"); wbelt = wbelt[np.abs(OP[wbelt, 0]) < .2]; kb = tree(OP[wbelt]); H = .0192
aw = np.arctan2(OP[wbelt][:, 0], OP[wbelt][:, 2] - c0[2]); DW = np.zeros((len(wbelt), len(names))); [np.add.at(DW, (np.arange(len(wbelt)), O["skinIndex"][wbelt][:, k]), SW[wbelt][:, k]) for k in range(4)]
def around(Q):     # the belt bends as one band: every point of it goes by its place round the waist, not by whichever old point happens to lie nearest
    Q = np.asarray(Q); t = np.arctan2(Q[:, 0], Q[:, 2] - c0[2]); d = np.abs((t[:, None] - aw[None] + np.pi) % (2 * np.pi) - np.pi); k = np.exp(-(d / .09) ** 2) + 1e-9; M_ = k @ DW / k.sum(1, keepdims=True); i = np.argsort(-M_, 1)[:, :4]; w = np.take_along_axis(M_, i, 1); return i, w / w.sum(1, keepdims=True)
def belt(lv):
    m, n = Mesh(), (72, 40, 24, 16)[lv]; sec = [(-1, 0), (-1, .0024), (-.93, .0034), (0, .0038), (.93, .0034), (1, .0024), (1, 0)] if lv == 0 else [(-1, 0), (-.97, .0034), (.97, .0034), (1, 0)]
    def strap(m, th, o, u0, u1, h=None):
        h = np.full(len(th), H) if h is None else h; P = np.array([[at(t, o + b, a_ * h[i]) for a_, b in sec] for i, t in enumerate(th)]); U = np.array([[[u0 + (u1 - u0) * i / (len(th) - 1), .5 + .5 * a_ * h[i] / H] for a_, b in sec] for i in range(len(th))]); m.grid(P, box("belt", U, .004), flip=True)
    strap(m, np.linspace(0, 2 * np.pi, n + 1), 0, .14, 1.0)
    if lv < 2: th = -np.linspace(-.02, .92, 16 if lv == 0 else 7); h = H * np.interp(np.abs(th), [0, .80, .87, .92], [.97, .97, .72, .20]); strap(m, th[::-1], .0040, .0, .14, h[::-1])
    p = m.done(mat="leather", deg=60); put(lv, p["P"], p["T"], p["UV"], p["N"], "leather", around(p["P"]))
    if lv < 2:
        m = Mesh(); k = 40 if lv == 0 else 12; q = np.linspace(0, 2 * np.pi, k + 1)[:-1]; sg = lambda v, e: np.sign(v) * np.abs(v) ** e; X = sg(np.sin(q), .28) * .0245; yy = sg(np.cos(q), .28) * .0245; path = np.array([at(x / .15, .0060 + .0016 * (1 - (x / .0245) ** 2), y) for x, y in zip(X, yy)])
        sw = lambda uv: box("metal", np.mod(uv * [1.9, .5], 1) * .96 + .02); tube(m, path, .00235, 8 if lv == 0 else 4, sw, up=[0, 0, 1], closed=True); tube(m, [at(.012 / .15, .0056, y) for y in np.linspace(-.0235, .0235, 3)], .0018, 6 if lv == 0 else 3, sw, up=[0, 0, 1]); tube(m, [at(t / .15, o, 0) for t, o in ((.014, .0056), (.010, .0080), (-.006, .0084), (-.022, .0090), (-.0265, .0086))], [.0016, .0018, .0017, .0016, .0008], 6 if lv == 0 else 3, sw, up=[0, 1, 0]); p = m.done(mat="metal", deg=50); w = weights_from(np.repeat(wbelt[near(kb, [at(0., 0.)])], len(p["P"]))); put(lv, p["P"], p["T"], p["UV"], p["N"], "metal", w)
        m = Mesh()
        for t in (.42, -.42, 1.25, -1.25, 2.25, -2.25, np.pi):
            o = .0078 if t == -.42 else .0040; hw = .0052 / .15; ys = [-.0265, -.0235, -.0205, 0, .0205, .0235, .0262]; oo = [-.0065, .0002, o, o + .0003, o, .0002, -.0065]; q = lambda e, i, d: at(t + e * hw, oo[i] + d, ys[i]); P = np.array([[q(-1, i, -.0002), q(-1, i, .0010), q(0, i, .0015), q(1, i, .0010), q(1, i, -.0002)] for i in range(7)]); m.grid(P, np.array([[[.105 + .004 * e, .36 + .028 * i / 6] for e in (-1, -.8, 0, .8, 1)] for i in range(7)]))
        p = m.done(mat="t", deg=60); put(lv, p["P"], p["T"], p["UV"], p["N"], "cloth_trousers", around(p["P"]))
for lv in range(4): belt(lv)

# ============================================================ laces: crossed cords between the eyelets
lc = OP[[i for i in of("lace") if OP[i, 0] > 0]]; m = Mesh(); front = BVHTree.FromPolygons(np.load(WORK + "/boots.npz")["P"].tolist(), np.load(WORK + "/boots.npz")["T"].tolist()); EYE = []
rows = [(.088, .103, .1275), (.103, .1035, .1290), (.119, .1045, .1305), (.136, .1060, .1325), (.153, .1075, .1345), (.170, .1090, .1365)]
def on(x, y): h = front.ray_cast(Vector((x, y, .24)), Vector((0, 0, -1))); return np.array(h[0]) + np.array(h[1]) * .0013 if h[0] is not None else None
sw = lambda uv: box("lace", np.mod(uv * [2.2, 1], 1) * .96 + .02)
rows = [(y, .1165 + (y - .09) * .06 - w, .1165 + (y - .09) * .06 + w) for y, w in ((.0905, .0125), (.1035, .0130), (.1185, .0135), (.135, .0135), (.152, .0135), (.169, .0135))]
for k in range(len(rows)):
    y, a, b = rows[k]; EYE += [on(a, y), on(b, y)]
    for s in ((0, 1) if k + 1 < len(rows) else ()):
        y2, a2, b2 = rows[k + 1]; p, q = ((a, y), (b2, y2)) if s == 0 else ((b, y), (a2, y2)); path = [on(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) for t in np.linspace(0, 1, 6)]; path = [w + np.array([0, .3, 1.]) * (.0013 if s else 0) * np.sin(np.pi * i / 5) + np.array([0, 0, .0006]) for i, w in enumerate(path)]; tube(m, path, .00175, 4, sw, up=[0, .3, 1])
    if k == 0: tube(m, [on(a + (b - a) * t, y) + [0, 0, .0004] for t in np.linspace(0, 1, 5)], .00135, 4, sw, up=[0, .3, 1])
p = m.done(mat="lace", deg=100); both(0, p["P"], p["T"], p["UV"], p["N"], "leather", weights_from(bl[near(wb, p["P"])])); np.savez(WORK + "/eyelets.npz", P=np.array(EYE)); say("belt, laces")

# ============================================================ small things
sN2 = zN
def chest(x, y): h = bs.ray_cast(Vector((x, y, .3)), Vector((0, 0, -1))); return (np.array(h[0]), closest(h[0])[1]) if h[0] is not None else (np.array([x, y, .1]), np.array([0, 0, 1.]))
metal = comps(of("metal")); case = [c for c in metal if OP[c, 0].mean() > .2]; C0 = np.concatenate([OP[c] for c in case]).mean(0); tag = np.concatenate([c for c in metal if OP[c, 1].mean() > 1.2]); say("old watch at", C0.round(4), "tag", OP[tag].mean(0).round(3))
arm = zP[(zP[:, 0] > .15) & (np.abs(zP[:, 1] - C0[1]) < .012)]; wr = np.array([(arm[:, 0].min() + arm[:, 0].max()) / 2, C0[1] - .0025, (arm[:, 2].min() + arm[:, 2].max()) / 2]); up_ = zP[(zP[:, 0] > .15) & (np.abs(zP[:, 1] - C0[1] - .05) < .012)]; hand = unit(wr - np.array([(up_[:, 0].min() + up_[:, 0].max()) / 2, C0[1] + .05, (up_[:, 2].min() + up_[:, 2].max()) / 2]))
under = np.array([i for i in skinV if (O["skinIndex"][i] == names.index("lowerarm02.L")).any() and SW[i][O["skinIndex"][i] == names.index("lowerarm02.L")].sum() > 0]); ku = tree(OP[under])
for lv in (0, 1):
    WP = parts.watch(bs, C0 + [0, -.0025, 0], wr, hand, lv); clear = [min((q - c) @ n_ for q in p["P"] for c, n_ in (closest(q),)) * 1e3 for p in WP]; say("watch: how far its parts stand off the skin at the least, mm", dict(zip([p["mat"] + str(i) for i, p in enumerate(WP)], np.round(clear, 2).tolist())))
    for p in WP:
        q = p.get("rigid"); w = weights_from(under[near(ku, p["P"])] if q is None else np.repeat(under[near(ku, [q])], len(p["P"]))); put(lv, p["P"], p["T"], p["UV"], p["N"], p["mat"], w)
    for p in parts.tags(chest, closest, lv):
        w = weights_from(np.repeat(skinV[near(kskin, [p["rigid"] - [0, 0, .003]])], len(p["P"]))) if p.get("rigid") is not None else wskin(p["P"]); put(lv, p["P"], p["T"], p["UV"], p["N"], p["mat"], w)
for lv in (0, 1):
    D = L[lv]; ids = np.nonzero(D["mat"] == old.index("button"))[0]; r = -np.ones(len(D["mat"]), int); r[ids] = np.arange(len(ids)); T = r[D["tri"][np.isin(D["tri"], ids).all(1)]]; P = D["position"][ids].astype(float); lab = np.round((P[:, 1] - 1.0) / .02).astype(int); U = np.zeros((len(P), 2)); c = [P[(np.abs(P[:, 1] - y) < .012)].mean(0) for y in P[:, 1]]; c = np.array(c); d = P - c; U = .5 + d[:, :2] / .0125; put(lv, P, T, box("button", U, .02), unit(D["normal"][ids, :3] / 127.), "leather", (D["skinIndex"][ids], D["skinWeight"][ids] / 255.))
b = {names[i]: i for i in range(len(names))}; rim = {}; ch = z["chart"]; e = np.zeros(len(zP), bool); e[zT[(ch == 6) | (ch == 7)]] = True; o = np.zeros(len(zP), bool); o[zT[ch == 0]] = True; rim = zP[e & o]; rng = np.random.default_rng(3)
for side, s in (("L", 1), ("R", -1)):
    ev = OP[[i for i in of("eye") if OP[i, 0] * s > 0]]; C = np.array([(ev[:, 0].min() + ev[:, 0].max()) / 2, (ev[:, 1].min() + ev[:, 1].max()) / 2, ev[:, 2].max() - (ev[:, 0].max() - ev[:, 0].min()) / 2]); R_ = (ev[:, 0].max() - ev[:, 0].min()) / 2; al = O["color"][[i for i in of("eye") if OP[i, 0] * s > 0], :3].mean(1); g = ev[(al < 60)].mean(0) if (al < 60).any() else C + [0, 0, 1]; fwd = unit(g - C); say("eye", side, C.round(4), "r %.4f" % R_, "looks", fwd.round(3))
    for lv in range(4): p = parts.eye(C, R_, fwd, side, lv); n = len(p["P"]); put(lv, p["P"], p["T"], p["UV"], p["N"], "eye", (np.tile([[b["eye." + side], 0, 0, 0]], (n, 1)), np.tile([[1., 0, 0, 0]], (n, 1))))
    p = parts.lashes(rim[rim[:, 0] * s > 0], C, side, rng); put(0, p["P"], p["T"], p["UV"], p["N"], "lash", wskin(p["src"]), np.full((len(p["P"]), 3), .25))
hv = of("hair"); hp, ht = sub(hv); u, inv = np.unique(np.round(hp, 5), axis=0, return_inverse=True); K = inv.ravel()[ht]; K = K[(K[:, 0] != K[:, 1]) & (K[:, 1] != K[:, 2]) & (K[:, 0] != K[:, 2])]
lab = np.arange(len(u))
while True:
    m = lab[K].min(1); q = lab.copy(); [np.minimum.at(q, K[:, k], m) for k in range(3)]
    if (q == lab).all(): break
    lab = q
big = np.bincount(lab).argmax(); K = K[lab[K[:, 0]] == big]; i = np.unique(K); r = -np.ones(len(u), int); r[i] = np.arange(len(i)); hp, ht = u[i], r[K]         # the old hair's shell, whole
e = np.sort(np.concatenate([ht[:, [0, 1]], ht[:, [1, 2]], ht[:, [2, 0]]]), 1); ue, c = np.unique(e, axis=0, return_counts=True); rimv = hp[np.unique(ue[c == 1])]; ed = np.concatenate([np.sqrt(((q[:, None] - rimv[None]) ** 2).sum(-1).min(1)) for q in np.array_split(hp, 20)])
def smooth(v, n):
    for _ in range(n): a_, c_ = v.copy(), np.ones(len(v)); [np.add.at(a_, ue[:, x], v[ue[:, 1 - x]]) for x in (0, 1)]; [np.add.at(c_, ue[:, x], 1) for x in (0, 1)]; v = a_ / (c_[:, None] if v.ndim > 1 else c_)
    return v
cs = [closest(p) for p in hp]; g = np.array([np.linalg.norm(p - c) for p, (c, _) in zip(hp, cs)]); say("old hair: %d triangles, stands off %.1f..%.1f mm" % (len(ht), g.min() * 1e3, g.max() * 1e3)); taper = np.interp(hp[:, 1], [1.57, 1.60, 1.65, 1.69], [.0035, .0065, .0140, .05]); want = np.minimum(g, np.minimum(taper, .0020 + .50 * ed)); pull = smooth(np.maximum(0, g - want), 6)     # its edge gaped open over the right temple: drawn in to the skin, and the sides and the nape cut close
hp = hp + np.array([unit(c - p) for p, (c, _) in zip(hp, cs)]) * pull[:, None]; hp = smooth(hp, 2); hn = unit(smooth(normals(hp, ht), 8)); hb_ = BVHTree.FromPolygons(hp.tolist(), ht.tolist())
def shell(p): c, _, i, _ = hb_.find_nearest(Vector(p)); c = np.array(c); t = ht[i]; w = 1 / (np.linalg.norm(hp[t] - c, axis=1) + 1e-5); return c, unit((hn[t] * w[:, None]).sum(0))
e_ = ue[c == 1]; np.savez(WORK + "/hairline.npz", P=np.unique(np.round(np.concatenate([hp[e_[:, 0]] + (hp[e_[:, 1]] - hp[e_[:, 0]]) * q for q in np.linspace(0, 1, 6)]), 4), axis=0))      # (paint_skin.py lets short hairs run out over the skin from here)
bx = np.array(parts.BOX["hair"])
for lv, (step, segs, wide, under_) in enumerate(((.0084, 6, 1.12, 560), (.0112, 3, 1.65, 240))):
    p, t, _ = decimate(hp, ht, np.zeros((len(ht), 3, 2)), under_); nn = np.array([shell(q)[1] for q in p]); p = p - nn * .0016; U = np.stack([bx[0] + (bx[2] - bx[0]) * (.5 + p[:, 0] * 2.5), bx[3] - (bx[3] - bx[1]) * (.05 + .25 * ss(1.74, 1.6, p[:, 1]))], -1); put(lv, p, t, U, nn, "lash", wskin(p), np.full((len(p), 3), .5))
    p = parts.hair(hp, ht, shell, closest, np.random.default_rng(11), step, segs, wide); w = wskin(p["src"]); put(lv, p["P"], p["T"], p["UV"], p["N"], "hair", w, p["ao"])
for lv, k in ((2, 190), (3, 80)):       # far off: the shell alone
    p, t, _ = decimate(hp, ht, np.zeros((len(ht), 3, 2)), k); nn = np.array([shell(q)[1] for q in p]); U = np.stack([bx[0] + (bx[2] - bx[0]) * (.5 + p[:, 0] * 2.5), bx[3] - (bx[3] - bx[1]) * (.05 + .25 * ss(1.74, 1.6, p[:, 1]))], -1); put(lv, p, t, U, nn, "lash", wskin(p), np.full((len(p), 3), 1.))
say("hair")

# ============================================================ how much of the sky each point of level 0 sees
P = np.concatenate([p["P"] for p in LODS[0]]); off = np.cumsum([0] + [len(p["P"]) for p in LODS[0]]); T = np.concatenate([p["T"] + o_ for p, o_ in zip(LODS[0], off)]); N = np.concatenate([p["N"] for p in LODS[0]]); M = np.concatenate([p["mat"] for p in LODS[0]])
solid = T[~np.isin(M[T[:, 0]], [MI["lash"], MI["hair"]])]; bvh = BVHTree.FromPolygons(P.tolist(), solid.tolist()); hb = LODS[0][-1]; hbv = BVHTree.FromPolygons(hb["P"].tolist(), hb["T"].tolist()); u, inv = np.unique(np.c_[np.round(P, 5), np.round(N, 1)], axis=0, return_inverse=True); inv = inv.ravel(); first = np.zeros(len(u), int); first[inv] = np.arange(len(P)); K = 28; ao = np.ones(len(u)); rays = [Vector((np.sqrt(k_) * np.cos(i * 2.399963), np.sqrt(k_) * np.sin(i * 2.399963), np.sqrt(1 - k_))) for i in range(K) for k_ in ((i + .5) / K,)]
for i, f in enumerate(first):
    if M[f] in (MI["hair"], MI["lash"]): continue
    n = Vector(N[f]); q = n.to_track_quat('Z', 'Y'); o_ = Vector(P[f]) + n * .0012; oc = 0; headed = P[f][1] > 1.53
    for r_ in rays:
        d = q @ r_; h = bvh.ray_cast(o_, d, .14)
        if h[0] is not None: oc += 1 - (h[3] / .14) ** .7
        elif headed and hbv.ray_cast(o_, d, .05)[0] is not None: oc += .55
    ao[i] = 1 - oc / K
A0 = ao[inv]; A0 = np.where(np.isin(M, [MI["dial"], MI["eye"]]), .35 + .65 * A0, A0); A0 = np.where((np.abs(P[:, 0]) > .2) & (P[:, 1] > .9) & (P[:, 1] < 1.0) & np.isin(M, [MI["arms"], MI["arms_thin"]]), .8 + .2 * A0, A0)   # (his hand moves: no shadow of the strap burnt into the wrist)
A0 = np.where((np.abs(P[:, 0]) < .2) & (P[:, 1] > .9) & (P[:, 1] < 1.08) & np.isin(M, [MI["leather"], MI["metal"]]), .6 + .4 * A0, A0); nbr = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); cl = np.isin(M, [0, 1])
for _ in range(2): s_, c_ = A0.copy(), np.ones(len(P)); np.add.at(s_, nbr[:, 0], A0[nbr[:, 1]]); np.add.at(c_, nbr[:, 0], 1); np.add.at(s_, nbr[:, 1], A0[nbr[:, 0]]); np.add.at(c_, nbr[:, 1], 1); A0 = np.where(cl, s_ / c_, A0)
say("ambient occlusion: %d points, mean %.2f" % (len(u), A0.mean())); kd = {}
for k in np.unique(M): i = np.nonzero(M == k)[0]; kd[k] = (tree(P[i]), A0[i])
out = []
for lv, ps in enumerate(LODS):
    ps = [p for p in ps if len(p["T"])]; o_ = np.cumsum([0] + [len(p["P"]) for p in ps]); C = []
    for p, a_ in zip(ps, off):
        if p["ao"] is not None: C.append(p["ao"]); continue
        c = A0[a_:a_ + len(p["P"])] if lv == 0 else np.array([kd[m][1][kd[m][0].find(Vector(q))[1]] if m in kd else 1. for q, m in zip(p["P"], p["mat"])]); C.append(np.repeat(c[:, None], 3, 1))
    cat = lambda k: np.concatenate([p[k] for p in ps]); d = dict(position=cat("P"), normal=cat("N"), color=srgb(np.concatenate(C)), mat=cat("mat"), skinIndex=cat("si"), skinWeight=cat("sw"), uv=cat("UV"), tri=np.concatenate([p["T"] + q for p, q in zip(ps, o_)])); out.append(d); say("level %d: %d vertices, %d triangles (was %d, %d)" % (lv, len(d["position"]), len(d["tri"]), len(L[lv]["position"]), len(L[lv]["tri"])))
    if lv == 0: print("   " + ", ".join("%s %d" % (MATS[k][0], (d["mat"][d["tri"][:, 0]] == k).sum()) for k in range(len(MATS))))
n = pbin.write(REPO + "/assets/people/calvin.pbin.gz", {**{k: v for k, v in j.items() if k != "lods"}, "fitted": True, "materials": [dict(name=a, surf=s, pat=p, c2=[0, 0, 0]) for a, s, p in MATS]}, out); say("written, %.2f MB unpacked, %.2f MB on disk" % (n / 1e6, os.path.getsize(REPO + "/assets/people/calvin.pbin.gz") / 1e6))
