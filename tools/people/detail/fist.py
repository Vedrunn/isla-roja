"""Calvin's clenched fist (Blender): blender -b --factory-startup -P fist.py -- <repo> <out.json>
Bends every finger joint of his left hand until the fingertip lies on the palm and the fingers lie side by side, then locks the thumb across the index and middle finger; nothing may sink
into anything else by more than flesh gives. Solved against his own skin. Writes the turns of the 15 joints (x y z w, thumb to little finger) for src/fistjoints.js; the right hand is the mirror image."""
import sys, os, json, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pbin
from mathutils.bvhtree import BVHTree
REPO, OUT = sys.argv[-2:]; GIVE = float(os.environ.get("GIVE", ".006")); FLAT = float(os.environ.get("FLAT", "3e3")); t0 = time.time(); rng = np.random.default_rng(4)
src = open(REPO + "/src/herobones.js", encoding="utf8").read(); rig, _ = json.JSONDecoder().raw_decode(src[src.index("CALVIN_RIG = ") + 13:])
B = rig["bones"]; par = [b[1] for b in B]; off = np.array([b[2:5] for b in B], float); fin = rig["hands"]["L"]; HAND = 8
rest = np.zeros((len(B), 3))
for i in range(len(B)): rest[i] = off[i] + (rest[par[i]] if par[i] >= 0 else 0)
j, L = pbin.read(REPO + "/assets/people/calvin.pbin.gz"); O = L[0]; name = [m["name"] for m in j["materials"]]
order = [next(i for i, b in enumerate(B) if b[0] == n) for n in j["bones"]] if isinstance(j["bones"][0], str) else list(range(len(B)))
P0 = O["position"].astype(float); W = np.zeros((len(P0), len(B))); [np.add.at(W, (np.arange(len(P0)), np.array(order)[O["skinIndex"][:, k]]), O["skinWeight"][:, k] / 255.) for k in range(4)]
arms = np.isin(O["mat"], [i for i, n in enumerate(name) if n.startswith("arms")]); inhand = [HAND] + [i for i in range(35, 54)]
v = np.nonzero(arms & (W[:, inhand].sum(1) > .5))[0]; q = np.round(P0[v], 5); u, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.ravel(); first = np.zeros(len(u), int); first[inv] = v
m_ = -np.ones(len(P0), int); m_[v] = inv; T = m_[O["tri"][np.isin(O["tri"], v).all(1)]]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
P = u - rest[HAND]; W = W[first]; W[:, HAND] += 1 - W[:, inhand].sum(1); J = rest - rest[HAND]; J[HAND] = 0
seg = [[f["bones"][k] for k in range(3)] for f in fin]; allseg = sum(seg, []); wf = [W[:, s].sum(1) for s in seg]; palmW = 1 - W[:, allseg].sum(1)
fe = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); print("hand", len(P), len(T), "[%.1f]" % (time.time() - t0), flush=True)


def rot(r):
    a = np.linalg.norm(r)
    if a < 1e-9: return np.eye(3)
    x, y, z = r / a; K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K
def chain(f, rs):      # where the three bones of finger f are: (R, joint) each
    R, p, out, last = np.eye(3), None, [], None
    for k in range(3):
        b = seg[f][k]; p = J[b] if k == 0 else p + R @ (J[b] - J[last]); R = R @ rot(rs[k]); out.append((R, p)); last = b
    return out
def pose(rs_all, ids=None):
    ids = np.arange(len(P)) if ids is None else ids; out = P[ids] * palmW[ids][:, None]
    for f, rs in rs_all.items():
        for k, (R, p) in enumerate(chain(f, rs)): w = W[ids, seg[f][k]]; h = w > 0; out[h] += w[h][:, None] * ((P[ids][h] - J[seg[f][k]]) @ R.T + p)
    rest_ = [f for f in range(5) if f not in rs_all]
    for f in rest_: w = wf[f][ids]; out += w[:, None] * P[ids]
    return out
def tree(Q, keep): t = T[keep]; return BVHTree.FromPolygons(Q.tolist(), t.tolist())
def signed(tr, Q, far=.03):
    o = np.full(len(Q), far)
    for i, p in enumerate(Q.tolist()):
        c, n, _, d = tr.find_nearest(p, far)
        if c is not None: o[i] = d if (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2] >= 0 else -d
    return o
def search(cost, x, s, n, tries=1):
    best = (cost(x), x)
    for _ in range(tries):
        c, y, sg = *((cost(x), x) if _ == 0 else (lambda z: (cost(z), z))(x + rng.normal(size=len(x)) * s * 2)), 1.
        for i in range(n):
            z = y + rng.normal(size=len(y)) * s * sg * (rng.random(len(y)) < .6); cz = cost(z)
            if cz < c: c, y, sg = cz, z, min(1.5, sg * 1.25)
            else: sg = max(.03, sg * .975)
        if c < best[0]: best = (c, y)
    return best
pick = lambda m, n: (lambda i: i if len(i) <= n else rng.choice(i, n, replace=False))(np.nonzero(m)[0])
faces = lambda m: m[T].all(1)
pen = lambda d, ok: np.clip(-d - ok, 0, .02)

ax = [np.array(f["axis"], float) for f in fin]; pn = np.cross(ax[2], [0, -1, 0]); pn /= np.linalg.norm(pn)   # (out of the palm or the back: the axis a finger spreads about)
palm = tree(P, faces(palmW > .6)); done = {}
def rs_of(f, x): return [ax[f] * x[0] + pn * x[3] + np.array([0, -1, 0]) * x[4], ax[f] * x[1], ax[f] * x[2]]
CURL = np.array([1.42, 1.52, .35])      # the knuckle square, the middle bone flat on the palm, the tip in line with it (his finger bones are short for his palm: a tip bent further goes into it)
LEAN = {1: (.05, .26), 2: (0, .16), 3: (0, .04), 4: (0, -.06)}      # the fingers lean together as they close, the index and little finger most
CURLS = {1: np.array([float(v) for v in os.environ.get('INDEX', '1.35,1.4,.45').split(',')])}
def finger(f, sides, x0, n, tries):
    a = pick((W[:, seg[f][2]] > .6), 60); b = pick((W[:, seg[f][1]] > .7), 40); c = pick((W[:, seg[f][0]] > .8), 40); al = np.concatenate([a, b, c]); m = len(a) + len(b)
    tr = [tree(pose({g: done[g]}), faces(wf[g] > .5)) for g in sides]
    def cost(x):
        Q = pose({f: rs_of(f, x)}, al); d = signed(palm, Q[:m]); e = 1.5e6 * (np.clip(-d - GIVE, 0, .02) ** 2).mean() * 30
        for t in tr: s = signed(t, Q, .012); e += 4e6 * (pen(s, .0006) ** 2).sum() + 1.5e6 * max(0, np.sort(s)[:8].mean()) ** 2
        return e + 2 * (((x[:3] - CURLS.get(f, CURL)) / [.06, .07, .15]) ** 2).sum() + 1.5 * (((x[3:] - LEAN[f]) / [.05, .06]) ** 2).sum()
    e, x = search(cost, x0, np.array([.05, .05, .08, .03, .05]), n, tries); done[f] = rs_of(f, x); return x, e
X = {}
for again, todo in ((0, ((2, []), (1, [2]), (3, [2]), (4, [3]))), (1, ((2, [1, 3]), (1, [2]), (3, [2, 4]), (4, [3])))):
    for f, s in todo: X[f], e = finger(f, s, X[f] if again else np.array([*CURLS.get(f, CURL), *LEAN[f]]), 300, 1 if again else 2); print("again " if again else "finger", f, X[f].round(2), round(e, 2), "[%.1f]" % (time.time() - t0), flush=True)

# the thumb: its pad on the middle bones of the index and middle finger, lying across them
Q = pose(done); fist = tree(Q, faces(wf[0] < .35)); c1, c2 = chain(1, done[1]), chain(2, done[2])
mid = lambda c, f: (c[1][1] + c[2][1]) / 2; m1, m2 = mid(c1, 1), mid(c2, 2); knuck = (chain(1, done[1])[0][1] - J[HAND]); outw = (m1 + m2) / 2 - np.mean([J[seg[1][0]], J[seg[2][0]], [0, 0, 0]], 0); 
a = pick(W[:, seg[0][2]] > .6, 90); b = pick(W[:, seg[0][1]] > .7, 60); al = np.concatenate([a, b]); tip = a[np.argmax(np.linalg.norm(P[a] - J[seg[0][2]], axis=1))]; tipL = P[tip] - J[seg[0][2]]; bone = tipL / np.linalg.norm(tipL)
padL = np.cross(ax[0], bone); padL /= np.linalg.norm(padL); across = (m2 - m1) / np.linalg.norm(m2 - m1)
def trs(x): return [np.array(x[0:3]), ax[0] * x[3] + np.array(x[4:6]) @ np.array([np.cross(ax[0], [0, 1, 0]), [0, 1, 0]]), ax[0] * x[6]]
def cost(x):
    rs = trs(x); ch = chain(0, rs); Q = pose({0: rs}, al); d = signed(fist, Q); R, p = ch[2]; t = p + R @ tipL; pad = p + R @ (tipL * .55); face = R @ padL
    n1 = fist.find_nearest(m1 + (m1 - J[seg[1][0]]) * .0 + 0, .05); aim = (m1 * .55 + m2 * .45); to = aim - pad; to /= np.linalg.norm(to) + 1e-9
    e = 4e6 * (pen(d, .0008) ** 2).sum() + 4e5 * max(0, d[:len(a)].min()) ** 2 + 1.5e6 * np.clip(np.sort(d[:len(a)])[:18].mean() - .0005, 0, 1) ** 2
    e += FLAT * np.clip(d[len(a):], 0, .03).mean() + FLAT * .5 * np.clip(d[:len(a)], 0, .03).mean() + 1.5e6 * max(0, np.sort(d[len(a):])[:12].mean() - .0005) ** 2 + 9 * (1 - face @ to) + 5 * (1 - (R @ bone) @ across) + 2.0e4 * max(0, np.linalg.norm(pad - aim) - .010) ** 2
    return e + 1.0 * (np.linalg.norm(x[:3]) / .9) ** 4 + 2 * (max(0, abs(x[3] - .5) - .6) / .15) ** 2 + 2 * (max(0, abs(x[6] - .6) - .6) / .15) ** 2 + 3 * (np.abs(x[4:6]) / .25 @ np.ones(2)) ** 2
best = min((search(cost, np.array([*(np.array([-.117, -.26, .613]) * k), .6, 0, 0, .7]), np.array([.14, .14, .14, .14, .05, .05, .14]), 900, 3) for k in (1, .5)), key=lambda t: t[0]); done[0] = trs(best[1]); print("thumb", best[1].round(2), round(best[0], 2), "[%.1f]" % (time.time() - t0), flush=True)
# how deep anything still lies in anything else (mm): each finger against the palm and every other finger, its own neighbourhood at the root left out
Q = pose(done); who = np.array([1 - sum(wf)] + wf).argmax(0); rep = {}
for f in range(5):
    pts = pick(W[:, seg[f][1]] + W[:, seg[f][2]] > .8, 300)
    for g in range(-1, 5):
        if g == f: continue
        d = signed(tree(Q, faces(palmW > .6) if g < 0 else faces(wf[g] > .6)), Q[pts]); rep["%s-%s" % ("TIMRL"[f], "p" if g < 0 else "TIMRL"[g])] = (round(d.min() * 1000, 2), int((d < -.001).sum()))
print("closest / deepest mm, points deeper than 1 mm:", rep)
def quat(r): a = np.linalg.norm(r); return [*(np.sin(a / 2) * r / a if a > 1e-9 else r * 0), np.cos(a / 2)]
json.dump([[round(float(c), 4) for c in quat(r)] for f in range(5) for r in done[f]], open(OUT, "w")); print("done [%.1f]" % (time.time() - t0))
