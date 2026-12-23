"""Two men in one clip, against each other: does any part of one go into the other, or the machete into either? And contact sheets of both, with the real blade.
    blender -b --factory-startup -P pair_check.py -- <out dir> <bodies dir> check <body> [step] [size]        every `step`th frame (SPAN=t0,t1: only those seconds), worst places first
    blender -b --factory-startup -P pair_check.py -- <out dir> <bodies dir> sheet <body> <view> <t0> <t1> <n> [size] [cx,cy,cz] [cols]  (several: +)
The first kill, or with CLIP=B, C or D in the environment one of clips_stealth2.py.
bodies: the game's own people as body_<look>.bin (u32 vertices, u32 indices, f32 position 3, colour 3, bone index 4, weight 4, u32 index), written out of person.js."""
import sys, os, time, struct; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import skel, stage, clips_stealth as cs, clips_stealth2 as cs2
from clips_blade import TS, TC

args = sys.argv[sys.argv.index('--') + 1:]; out, bodies, mode = args[:3]; cal, ppl = skel.calvin(), skel.people()


def body(look):
    b = open(os.path.join(bodies, f'body_{look}.bin'), 'rb').read(); n, m = (int(x) for x in np.frombuffer(b, '<u4', 2)); o = 8; r = {}
    for k, c in (('pos', 3), ('col', 3), ('si', 4), ('sw', 4)): r[k] = np.frombuffer(b, '<f4', n * c, o).reshape(n, c).astype(float); o += n * c * 4
    r['si'] = r['si'].astype(int); r['idx'] = np.frombuffer(b, '<u4', m, o).reshape(-1, 3).astype(int); return r


def skin(sk, d, L, hips):
    R, P = sk.fk(L, hips); M = np.array([r.to_matrix() for r in R]); T = np.array([tuple(p) for p in P]); H = np.array([tuple(p) for p in sk.rest]); v = np.zeros_like(d['pos'])
    for k in range(4): b = d['si'][:, k]; v += d['sw'][:, k:k + 1] * (np.einsum('nij,nj->ni', M[b], d['pos'] - H[b]) + T[b])
    return v, R, P


def machete():
    b = open(os.path.join(skel.REPO, 'assets', 'guns', 'machete.bin'), 'rb').read(); nv, ni, ng = struct.unpack('<III', b[4:16]); o = 16 + ng * 12
    p = np.frombuffer(b, '<f4', nv * 3, o).reshape(-1, 3); i = np.frombuffer(b, '<u4', ni, o + nv * 32).reshape(-1, 3).astype(int)
    u, inv = np.unique(np.round(p, 4), axis=0, return_inverse=True); return u.astype(float), inv.reshape(-1)[i]


V, C = body(args[3]), stage.read_pbin(1); MV, MI = machete(); S = float(os.environ.get('SCALE', 1))
grip = cal.extra['grip']; GR = Vector(grip['R'] if isinstance(grip, dict) else grip[-1])
_k = 'STEALTH_Takedown' + ('_' + os.environ['CLIP'] if os.environ.get('CLIP') else ''); _c = {a.name: a for a in (cs2 if os.environ.get('CLIP') else cs).build(cal, ppl)}; vic, kil = _c[_k + '_Victim'], _c[_k]; DUR = kil.dur


def frame(t):
    vic.now = kil.now = t; L, h, f, _ = vic.solve(t); v, _, _ = skin(ppl, V, L, h)
    L, h, f, _ = kil.solve(t); L['jaw'] = skel.E(); c, R, P = skin(cal, C, cal.follow(L, f), h); i = cal.idx['RightHand']; q = R[i]
    B, G, N = q @ Vector((0, -TS, TC)), q @ Vector((0, TC, TS)), q @ Vector((-1, 0, 0)); o = P[i] + q @ GR; X = (MV - np.array((-4.2, -.35, 0))) * .01       # (weaponrig.js BladeRig: the blade, its spine, its side)
    return v, c, np.array(o) + X[:, :1] * np.array(B) + X[:, 1:2] * np.array(G) + X[:, 2:] * np.array(N)


DIRS = [Vector(x).normalized() for x in ((1, .1, .2), (-1, .2, .1), (.1, 1, -.2), (.2, -1, .1), (-.1, .2, 1), (.2, .1, -1))]


def walled(T, p):
    """Is it really inside? A brim or a hem is a sheet with one side: near its back is not in the body. Inside, the walls are seen from behind in most directions."""
    n = 0
    for d in DIRS: q, m, _, _ = T.ray_cast(p, d); n += q is not None and m.dot(d) > 0
    return n >= 4


def inside(pts, vb, tri, far=.07):
    """How deep each point lies under the surface of a body (0: outside)."""
    T = BVHTree.FromPolygons(vb.tolist(), tri.tolist()); lo, hi = vb.min(0) - .01, vb.max(0) + .01; d = np.zeros(len(pts)); at = np.zeros(len(pts), int)
    for i in np.nonzero(((pts > lo) & (pts < hi)).all(1))[0]:
        p = Vector(pts[i]); q, n, f, dist = T.find_nearest(p, far)
        if q is not None and (p - q).dot(n) < 0 and dist > .004 and walled(T, p): d[i], at[i] = dist, tri[f][0]
    return d, at


def names(sk, d):
    """Each vertex by the limb it is on (the first 21 bones), fingers and face with their hand and head."""
    def up(i):
        while i >= 21: i = sk.parent[i]
        return sk.names[i]
    m = d['si'][np.arange(len(d['si'])), d['sw'].argmax(1)]; n = {i: up(i) for i in set(m.tolist())}; return [n[i] for i in m.tolist()]


if mode == 'check':
    step = int(args[4]) if len(args) > 4 else 4; nv, nc = names(ppl, V), names(cal, C); t0 = time.time(); bad = {}; t0_, t1_ = (float(x) for x in os.environ.get('SPAN', '0,99').split(',')); frames = range(round(t0_ * cs.FPS), round(min(t1_, DUR) * cs.FPS) + 1, step)
    for i in frames:
        t = i / cs.FPS; v, c, m = frame(t)
        near = lambda a, b: (a > b.min(0) - .05).all(1) & (a < b.max(0) + .05).all(1)
        for what, pts, nm, vb, tri in (('calvin in victim', c, nc, v, V['idx']), ('victim in calvin', v, nv, c, C['idx']), ('blade in victim', m, None, v, V['idx']), ('blade in calvin', m, None, c, C['idx'])):
            d, to = inside(pts, vb, tri); nb = nv if vb is v else nc; k = np.nonzero(d)[0]; by = {}
            for j in k: by.setdefault(nm[j] if nm else ('blade' if MV[j, 0] > 5 else 'handle'), []).append((d[j], nb[to[j]]))
            for b, q in by.items():
                if what == 'blade in calvin' and b == 'handle': continue
                w = max(q)[1]; q = np.array([x[0] for x in q]); vis = (q > .01).sum() >= 6 or (q > .025).sum() >= 3 or (b == 'blade' and q.max() > .006)
                if vis: bad.setdefault((what, b + ' > ' + w), []).append((round(t, 2), round(float(q.max()) * 1000), len(q)))
    print(f'CHECK {args[3]} {len(frames)} frames {time.time() - t0:.0f}s')
    for k, r in sorted(bad.items(), key=lambda x: -max(y[1] for y in x[1])): print(' ', *k, '| worst mm', max(y[1] for y in r), '| frames', len(r), '|', ' '.join(f'{a}:{b}' for a, b, _ in r[:: max(1, len(r) // 12)]))
    for a in (vic, kil):
        a.misses, a.reach = [], []
        for i in frames: a.now = i / cs.FPS; a.solve(a.now)
        print(' ', a.name, 'LEG SHORT', a.misses[:8], 'ARM SHORT', ' '.join(f'{t}{s}:{round(m * 1000)}' for t, s, m in a.reach[::2]))
elif mode == 'move':
    # each man for himself: his arms and blade against his own trunk, head and legs; feet that slide while they stand; joints that jerk; does it begin and end in the crouch
    import clips_move
    for sk, d, act in ((cal, C, kil), (ppl, V, vic)):
        nm = np.array(names(sk, d)); arms = np.isin(nm, [s + b for s in ('Left', 'Right') for b in ('Forearm', 'Hand')]); rest = ~np.isin(nm, [s + b for s in ('Left', 'Right') for b in ('Forearm', 'Hand', 'UpperArm', 'Shoulder')])
        tri = d['idx'][rest[d['idx']].all(1)]; k = np.nonzero(arms)[0]; bad = {}; P = []; F = []
        for i in range(0, round(DUR * cs.FPS) + 1):
            t = i / cs.FPS; act.now = t; L, h, f, v = act.solve(t); R, J = sk.fk(sk.follow(L, f) if sk is cal else L, h); P.append([tuple(x) for x in J[:21]]); F.append([v['lift' + s][0] < .002 and v['fk' + s][0] < .01 and abs(v['pitch' + s][0]) < 40 for s in 'LR'])
            if i % 3: continue
            pts, _, _ = skin(sk, d, sk.follow(L, f) if sk is cal else L, h); dd, to = inside(pts[k], pts, tri)
            for j in np.nonzero(dd > .01)[0]: bad.setdefault(nm[k[j]] + ' > ' + nm[to[j]], []).append((round(t, 2), round(dd[j] * 1000)))
        print('MOVE', act.name)
        for b, r in bad.items():
            by = {}; [by.setdefault(t, []).append(x) for t, x in r]; by = {t: x for t, x in by.items() if len(x) >= 6 or sum(y > 25 for y in x) >= 3}
            if by: print('  self', b, ' '.join(f'{t}:{max(x)}/{len(x)}' for t, x in by.items()))
        P = np.array(P); A = np.linalg.norm(P[2:] - 2 * P[1:-1] + P[:-2], axis=2) * cs.FPS ** 2; V1 = np.linalg.norm(np.diff(P, axis=0), axis=2) * cs.FPS
        for j in np.argsort(-A.max(0))[:6]: print('  joint', sk.names[j], 'peak accel m/s2', round(A[:, j].max()), 'at', round((A[:, j].argmax() + 1) / cs.FPS, 2), 'peak speed', round(V1[:, j].max(), 1), 'at', round(V1[:, j].argmax() / cs.FPS, 2))
        for q, s in enumerate(('Left', 'Right')):
            T = P[:, sk.idx[s + 'ToeBase']][:, [0, 2]]; st = np.array([F[i][q] and F[i + 1][q] for i in range(len(F) - 1)]); sl = np.linalg.norm(np.diff(T, axis=0), axis=1) * st; print('  foot', s, 'slides mm', round(sl.sum() * 1000), 'worst mm/frame', round(sl.max() * 1000, 1), 'at', round(sl.argmax() / cs.FPS, 2))
    c = [a for a in clips_move.build(cal, ppl) if a.name.lower().endswith('crouch') or 'rouch' in a.name]; print('  crouch clips', [x.name for x in c])
    end = getattr(cs2, os.environ['CLIP']).END if os.environ.get('CLIP') else (0, cs.END)
    for t, (x0, z) in ((0, (0, cs2.START if os.environ.get('CLIP') else cs.START)), (DUR, end)):
        c[0].now = 0; L0, h0, _, _ = c[0].solve(0); L1, h1, _, _ = kil.solve(t); _, a = cal.fk(L0, h0, 21); _, b = cal.fk(L1, h1, 21); print('  off the crouch at', t, 'mm', round(max((x + Vector((x0, 0, z)) - y).length for x, y in zip(a, b)) * 1000, 1))
else:
    stage.clean(); jobs = [[]]
    for x in args[4:]:
        if x == '+': jobs.append([])
        else: jobs[-1].append(x)
    for j in jobs:
        view, a, b, n = j[0], float(j[1]), float(j[2]), int(j[3]); size = float(j[4]) if len(j) > 4 else 2.0; ce = tuple(map(float, j[5].split(','))) if len(j) > 5 else (0, .9, -.4); cols = int(j[6]) if len(j) > 6 else 4
        cells = []
        for i in range(n):
            v, c, m = frame(a + (b - a) * i / max(1, n - 1)); cells.append([stage.floor(1.3, ce[2], ce[0]), (v, V['idx'], V['col']), (c, C['idx'], C['col']), (m, MI, (.75, .78, .82))])
        stage.sheet(os.path.join(out, f'{os.environ.get("CLIP", "")}{view}_{a:.2f}.jpg'), cells, tuple(map(float, view.split(','))) if ',' in view else view, size, ce, cols, px=int(os.environ.get('PX', 420)))
