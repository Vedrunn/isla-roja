"""Stage 1 (Blender): lay Calvin's skin out flat for the texture maps. blender -b --factory-startup -P skin_uv.py -- <repo> <work dir>
Reads assets/people/calvin.pbin.b64 (the model as hero_export.py left it) and writes <work>/skin.npz: the welded skin of level 0, its triangles and a layout per corner.
The head, neck and chest are one chart, cut down the back of the head under the hair; each arm is two (back and palm), and the right arm uses the left one's."""
import bpy, bmesh, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pbin
REPO, WORK = sys.argv[-2:]
j, L = pbin.read(REPO + "/assets/people/calvin.pbin.b64"); d = L[0]
sel = d["mat"] == 0
t = d["tri"][sel[d["tri"][:, 0]]]
# weld (hero_export split nothing in the skin, but be sure), drop the toes and ankles that boots and trousers hide
u, inv = np.unique(np.round(d["position"], 6), axis=0, return_inverse=True); first = np.full(len(u), -1); idx = np.nonzero(sel)[0]
first[inv[idx][::-1]] = idx[::-1]
t = first[inv[t]]
t = t[(d["position"][t][:, :, 1] > 0.6).all(1)]
used, tt = np.unique(t, return_inverse=True); tt = tt.reshape(-1, 3); P = d["position"][used].astype(float)
par = np.arange(len(P))
for _ in range(400):                                    # connected parts, by spreading the smallest index
    q = par.copy(); m = par[tt].min(1)
    for k in range(3): np.minimum.at(q, tt[:, k], m)
    if (q == par).all(): break
    par = q
part = np.full(len(P), -1); ids, cnt = np.unique(par, return_counts=True)
for i in ids[np.argsort(-cnt)][:3]:
    c = P[par == i].mean(0); part[par == i] = 0 if abs(c[0]) < .05 else (1 if c[0] > 0 else 2)
keep = (part[tt] >= 0).all(1); tt = tt[keep]
used2, tt = np.unique(tt, return_inverse=True); tt = tt.reshape(-1, 3); used, P, part = used[used2], P[used2], part[used2]
print("skin", len(P), len(tt), [int((part == k).sum()) for k in range(3)])


def unwrap(Q, T, seam, it=40, how='MINIMUM_STRETCH'):
    me = bpy.data.meshes.new("x"); me.from_pydata(Q.tolist(), [], T.tolist())
    ob = bpy.data.objects.new("x", me); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    me.uv_layers.new(name="u")
    for e in me.edges:
        if seam(*e.vertices): e.use_seam = True
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method=how, fill_holes=True, iterations=it, margin=0.0)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 3, 2).astype(float)
    ob.select_set(False)
    return uv


UV = np.zeros((len(tt), 3, 2)); chart = np.full(len(tt), -1); fp = part[tt[:, 0]]
# ---- the head: a copy squeezed towards the face, so that the face gets more of the picture than the scalp and the chest
f = np.nonzero(fp == 0)[0]; loc, T0 = np.unique(tt[f], return_inverse=True); T0 = T0.reshape(-1, 3); Q = P[loc]
c = np.array([0, 1.605, 0.12]); r = np.linalg.norm(Q - c, axis=1, keepdims=True); Qs = c + (Q - c) / (1 + np.maximum(0, r - 0.075) / 0.40)
mid = (np.abs(Q[:, 0]) < 2e-4) & (((Q[:, 1] > 1.52) & (Q[:, 2] < 0.075)))
# the insides of the mouth and of the eye sockets, which are seldom seen, are little charts of their own: found by how little of the outside each face sees
from mathutils.bvhtree import BVHTree
from mathutils import Vector
ec = np.array([[s * .0285, 1.6225, .1235] for s in (1, -1)])
bvh = BVHTree.FromPolygons([tuple(v) for v in Q], T0.tolist()); n0 = np.cross(Q[T0[:, 1]] - Q[T0[:, 0]], Q[T0[:, 2]] - Q[T0[:, 0]]); n0 /= np.maximum(np.linalg.norm(n0, axis=1, keepdims=True), 1e-12)
c0 = Q[T0].mean(1); near = (np.linalg.norm(c0[:, None] - ec[None], axis=2).min(1) < .028) | ((np.abs(c0[:, 0]) < .045) & (np.abs(c0[:, 1] - 1.555) < .05) & (c0[:, 2] > .03))
op = np.ones(len(T0)); dirs = [(np.sqrt((k + .5) / 48), k * 2.399963) for k in range(48)]
for i in np.nonzero(near)[0]:
    qn = Vector(n0[i]).to_track_quat('Z', 'Y'); o = Vector(c0[i] + n0[i] * 2e-4); free = 0
    for rr, ph in dirs:
        dv = qn @ Vector((rr * np.cos(ph), rr * np.sin(ph), np.sqrt(1 - rr * rr))); h = bvh.ray_cast(o, dv, .3)
        free += h[0] is None and not any(np.linalg.norm(np.cross(np.array(dv), e - c0[i])) < .0145 and np.dot(np.array(dv), e - c0[i]) > 0 for e in ec)
    op[i] = free / 48
ed = {}
for i, tr in enumerate(T0):
    for a, b in ((0, 1), (1, 2), (2, 0)): ed.setdefault((min(tr[a], tr[b]), max(tr[a], tr[b])), []).append(i)
nb0 = [[] for _ in T0]
for v in ed.values():
    if len(v) == 2: nb0[v[0]].append(v[1]); nb0[v[1]].append(v[0])
inn = near & (op < .045)
for _ in range(12): inn = near & np.array([sum(inn[k]) + .5 * inn[i] > (len(k) + .5) / 2 for i, k in enumerate(nb0)])
lab0 = -np.ones(len(T0), int); k = 0; big = []
for i in range(len(T0)):
    if lab0[i] >= 0: continue
    st = [i]; lab0[i] = k; mem = []
    while st:
        x = st.pop(); mem.append(x)
        for y in nb0[x]:
            if lab0[y] < 0 and inn[y] == inn[x]: lab0[y] = k; st.append(y)
    if len(mem) < 60: inn[mem] = ~inn[mem]
    elif inn[i]: big.append(np.array(mem))
    k += 1
big = sorted(big, key=len, reverse=True)[:3]; inn[:] = False
for q in big: inn[q] = True
print("insides:", [(len(q), c0[q].mean(0).round(3).tolist()) for q in big])
# the neck and the chest are a chart too, parted from the head under the jaw
low = c0[:, 1] < 1.518 - 0.10 * np.clip(0.10 - c0[:, 2], 0, 0.12) * 0
for ch, m in ((0, np.nonzero(~inn & ~low)[0]), (8, np.nonzero(~inn & low)[0])):
    l2, T2 = np.unique(T0[m], return_inverse=True)
    UV[f[m]] = unwrap(Qs[l2] * 10, T2.reshape(-1, 3), lambda a, b: mid[l2[a]] and mid[l2[b]], how='ANGLE_BASED'); chart[f[m]] = ch
for k, q in enumerate(big):
    l2, T2 = np.unique(T0[q], return_inverse=True); UV[f[q]] = unwrap(Q[l2] * 10, T2.reshape(-1, 3), lambda a, b: False); chart[f[q]] = 5 + k
# ---- the left arm, back and palm
f = np.nonzero(fp == 1)[0]; loc, T1 = np.unique(tt[f], return_inverse=True); T1 = T1.reshape(-1, 3); Q = P[loc]
n = np.cross(Q[T1[:, 1]] - Q[T1[:, 0]], Q[T1[:, 2]] - Q[T1[:, 0]]); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
cen = Q[T1].mean(1); score = n[:, 0] + 0.25 * n[:, 2] * 0
E = {}
for i, tr in enumerate(T1):
    for a, b in ((0, 1), (1, 2), (2, 0)): E.setdefault(tuple(sorted((tr[a], tr[b]))), []).append(i)
nb = [[] for _ in T1]
for v in E.values():
    if len(v) == 2: nb[v[0]].append(v[1]); nb[v[1]].append(v[0])
s = score.copy()
for _ in range(12): s = 0.4 * score + 0.6 * np.array([np.mean(s[k]) if k else s[i] for i, k in enumerate(nb)])
side = s > 0
for _ in range(20):                                       # no saw teeth, no lone islands
    side = np.array([(sum(side[k]) + side[i] * 0.5) > (len(k) + .5) / 2 for i, k in enumerate(nb)])
lab = -np.ones(len(T1), int); k = 0
for i in range(len(T1)):
    if lab[i] >= 0: continue
    st = [i]; lab[i] = k; mem = []
    while st:
        x = st.pop(); mem.append(x)
        for y in nb[x]:
            if lab[y] < 0 and side[y] == side[x]: lab[y] = k; st.append(y)
    if len(mem) < 150: side[mem] = ~side[mem]
    k += 1
for val, ch in ((True, 1), (False, 2)):
    m = np.nonzero(side == val)[0]; l2, T2 = np.unique(T1[m], return_inverse=True)
    UV[f[m]] = unwrap(Q[l2] * 10, T2.reshape(-1, 3), lambda a, b: False); chart[f[m]] = ch
# ---- the right arm takes the mirrored left one's layout
g = np.nonzero(fp == 2)[0]
key = lambda T: {tuple(sorted(map(tuple, np.round(tr * 2000).astype(int)))): i for i, tr in enumerate(T)}
from mathutils.kdtree import KDTree
from mathutils import Vector
kd = KDTree(len(Q))
for i, q in enumerate(Q): kd.insert(Vector(q), i)
kd.balance(); worst = 0; tri_of = {tuple(sorted(tr)): i for i, tr in enumerate(T1.tolist())}; miss = 0; loose = []
for i in g:
    m = []
    for v in tt[i]:
        p = P[v] * [-1, 1, 1]; _, k, dist = kd.find(Vector(p)); worst = max(worst, dist); m.append(k)
    q = tri_of.get(tuple(sorted(m)))
    if q is None: miss += 1; loose.append((i, m)); continue
    order = [T1[q].tolist().index(x) for x in m]; UV[i] = UV[f[q]][order]; chart[i] = chart[f[q]] + 2
vuv = {}
for q in range(len(T1)):
    for a in range(3): vuv.setdefault((T1[q][a], bool(side[q])), UV[f[q]][a])
for i, m in loose:                                        # (the other diagonal of a quad)
    for val in (True, False):
        if all((x, val) in vuv for x in m): UV[i] = [vuv[(x, val)] for x in m]; chart[i] = (1 if val else 2) + 2; break
    else: UV[i] = [vuv.get((x, True), vuv.get((x, False))) for x in m]; chart[i] = 3
print("right arm: worst mirror %.2f mm, %d triangles on the other diagonal" % (worst * 1000, miss))


def orient(m, up, right):
    """Turn a chart so that `up` in space goes up in the picture, and not mirrored; its scale to 1 unit a metre."""
    A, B = P[tt[m]].reshape(-1, 3), UV[m].reshape(-1, 2); B0 = B - B.mean(0)
    k = np.linalg.lstsq(np.c_[A - A.mean(0)], B0, rcond=None)[0]; v = np.asarray(up, float) @ k; a = np.arctan2(v[0], v[1])
    R = np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]); B1 = B0 @ R
    h = np.asarray(right, float) @ (k @ R)
    if h[0] < 0: B1[:, 0] *= -1
    return B1


def place(ms, B, box):
    x0, y0, x1, y1 = box; lo, hi = B.min(0), B.max(0); s = min((x1 - x0) / (hi - lo)[0], (y1 - y0) / (hi - lo)[1])
    o = np.array([(x0 + x1) / 2, (y0 + y1) / 2]) - (lo + hi) / 2 * s; return B * s + o, s


# the head has a whole picture to itself (layer 1), magnified towards the middle of the face; the neck and the arms lie with the gear (layer 2)
m0 = np.nonzero(chart == 0)[0]; B = orient(m0, (0, 1, 0), (1, 0, 0)); A = P[tt[m0]].reshape(-1, 3)
c = B[np.argsort(np.linalg.norm(A - [0, 1.60, .15], axis=1))[:6]].mean(0); dv = B - c; R = np.linalg.norm(dv, axis=1).max(); K = 1.1
B = c + dv * ((1 + K) / (1 + K * np.linalg.norm(dv, axis=1) / R))[:, None]
UV[m0] = place(m0, B, (.004, .12, .996, .996))[0].reshape(-1, 3, 2)
m8 = np.nonzero(chart == 8)[0]; UV[m8] = place(m8, orient(m8, (0, 1, 0), (1, 0, 0)), (.37, .005, .705, .30))[0].reshape(-1, 3, 2)
A3 = np.linalg.norm(np.cross(P[tt[:, 1]] - P[tt[:, 0]], P[tt[:, 2]] - P[tt[:, 0]]), axis=1) / 2
for ch, box in ((1, (.715, .505, .995, .995)), (2, (.715, .005, .995, .495))):
    m = np.nonzero((chart == ch) | (chart == ch + 2))[0]; ml = np.nonzero(chart == ch)[0]
    A, Bm = P[tt[ml]].reshape(-1, 3), UV[ml].reshape(-1, 2); mu = Bm.mean(0)
    k = np.linalg.lstsq(A - A.mean(0), Bm - mu, rcond=None)[0]; v = np.array([0, 1., 0]) @ k; a = np.arctan2(v[0], v[1])
    R = np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]); BB = (UV[m].reshape(-1, 2) - mu) @ R
    lo, hi = BB.min(0), BB.max(0); UV[m] = place(m, BB, box)[0].reshape(-1, 3, 2)
for k in range(3):
    m = np.nonzero(chart == 5 + k)[0]
    if len(m): UV[m] = place(m, UV[m].reshape(-1, 2), (.01 + .1 * k, .01, .1 + .1 * k, .1))[0].reshape(-1, 3, 2)
e1, e2 = UV[:, 1] - UV[:, 0], UV[:, 2] - UV[:, 0]; A2 = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2
dens = np.sqrt(A2 / np.maximum(A3, 1e-12)) * 2048 / 1000
cen = P[tt].mean(1); face = (chart == 0) & (cen[:, 1] > 1.52) & (cen[:, 1] < 1.69) & (cen[:, 2] > .09)
for nm, m in (("face", face), ("head", chart == 0), ("neck", chart == 8), ("back of hand", chart == 1), ("palm", chart == 2)): print("%-13s texels per mm: p10 %.2f  median %.2f  p90 %.2f" % (nm, *np.percentile(dens[m], (10, 50, 90))))
sg = np.sign(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]); print("flipped in head:", int((sg[m0] != np.median(sg[m0])).sum()), "of", len(m0))
np.savez(WORK + "/skin.npz", used=used, P=P, T=tt, UV=UV, chart=chart, part=part, layer=np.where((chart == 0) | ((chart >= 5) & (chart < 8)), 1, 2))
# a picture of the layout
W = 1024; im = np.zeros((W, W, 3)); col = np.clip(dens / 6, 0, 1)
for i in range(len(tt)):
    for a in range(3):
        p, q = UV[i, a], UV[i, (a + 1) % 3]; k = np.linspace(0, 1, int(np.abs(p - q).max() * W) + 2)[:, None]; x = ((p + (q - p) * k) * (W - 1)).astype(int); im[x[:, 1], x[:, 0]] = (.3, .5, 1) if chart[i] not in (0, 5, 6, 7) else (.3 + .7 * col[i], .9 - .6 * col[i], .4)
I = bpy.data.images.new("l", W, W); I.pixels = np.dstack([im, np.ones((W, W))]).ravel(); I.filepath_raw = WORK + "/skin_layout.png"; I.file_format = 'PNG'; I.save()
