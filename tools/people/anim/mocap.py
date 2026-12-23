"""A man's real walk and run on Calvin. The recordings (CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu; BVH by B. Hahne) are cut into strides, the
strides of one man at one speed laid over each other (left foot down at 0, right foot at 0.5) and their mean taken, and that goes onto Calvin's bones: every bone
points where the man's did, his hips rise, sway and turn as the man's did. Only the feet are corrected: while one is down it stays on one spot of the ground."""
import json, math, os
import numpy as np
from mathutils import Vector, Quaternion, Matrix
from kit import Actor, SGN, NM, shape, ss, clamp, lerp
from skel import E, D, euler
from bvh import Take, smooth

TAKES = os.environ.get('MOCAP', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mocap'))
N = 240                                 # places in one stride
PH = np.arange(N) / N
SIDES = (('L', 'Left'), ('R', 'Right'))
unit = lambda a: a / np.linalg.norm(a, axis=-1, keepdims=True)


def ring(x, s):                         # smooth something that goes round
    k = int(4 * s) + 1; g = np.exp(-.5 * (np.arange(-k, k + 1) / s) ** 2); g /= g.sum(); x = np.asarray(x, float); one = x.ndim == 1; x = x[:, None] if one else x
    y = sum(w * np.roll(x, -j, 0) for j, w in zip(range(-k, k + 1), g)); return y[:, 0] if one else y


def ortho(M):                           # the nearest turns to means of turns
    u, _, v = np.linalg.svd(M); d = np.sign(np.linalg.det(u @ v)); u = u.copy(); u[..., :, 2] *= d[..., None]; return u @ v


def landings(t, side):
    """The frames at which a foot lands: just after it has come farthest ahead, when its way forward has dropped below the man's own speed (the heights are no
    use: the floor of the recordings drifts by centimetres)."""
    z = t.P[side + 'Foot'][:, 2]; v = smooth(np.gradient(z), 1.2); h = float(np.mean(np.gradient(t.P['Hips'][:, 2]))); h *= .75 if h * t.fps < 2.4 else .4; out = []
    for s in t.strikes(side):
        i = int(round(s))
        while i < t.n - 1 and v[i] > h: i += 1
        if 0 < i < t.n - 1: out.append(i - (h - v[i]) / max(1e-6, v[i - 1] - v[i]) if v[i - 1] > v[i] else float(i))
    return out


def strides(names):
    """The mean stride of these takes: arrays over PH, left foot down at 0, right foot at 0.5."""
    got, info = [], []
    for name in names:
        t = Take(os.path.join(TAKES, name + '.bvh')); ev = sorted([(x, 'L') for x in landings(t, 'Left')] + [(x, 'R') for x in landings(t, 'Right')])
        for (a, s), (m, o), (b, s2) in zip(ev, ev[1:], ev[2:]):
            if s != s2 or o == s or a < 3 or b > t.n - 3: continue
            p0 = 0 if s == 'L' else .5; u = (PH - p0) % 1             # this stride's own share for each place of ours, the other foot's landing at the half
            f = np.where(u < .5, a + (m - a) * u * 2, m + (b - m) * (u - .5) * 2)
            x = np.arange(t.n); g = lambda A: np.stack([np.interp(f, x, A[:, j]) for j in range(A.shape[1])], 1); at = lambda A, i: np.array([np.interp(i, x, A[:, j]) for j in range(A.shape[1])])
            T = (b - a) / t.fps; go = (at(t.P['Hips'], b) - at(t.P['Hips'], a)); S = go[2]; ground = min(np.percentile(t.P[k + 'ToeBase'][:, 1], 3) for k in ('Left', 'Right'))
            rec = {}
            base = at(t.P['Hips'], a) * [1, 0, 1] + [0, ground, 0]
            for k, A in t.P.items():
                y = g(A) - base - np.outer(u, go * [1, 0, 1]); gap = at(A, b) - at(A, a) - go * [1, 0, 1]; rec['P', k] = y - np.outer(u - .5, gap)
            for k, A in t.R.items():
                q = A.reshape(t.n, 9); rec['R', k] = g(q) - np.outer(u - .5, at(q, b) - at(q, a))
            leg = sum(np.linalg.norm(t.P[c][0] - t.P[p][0]) for p, c in (('LeftUpLeg', 'LeftLeg'), ('LeftLeg', 'LeftFoot'))); got.append(rec); info.append((T, S / T, (m - a) / (b - a), leg))
    m = {}
    for key in got[0]:
        A = ring(np.mean([r[key] for r in got], 0), 1.3); m[key] = A if key[0] == 'P' else ortho(A.reshape(N, 3, 3))
    return m, np.mean([i[0] for i in info]), np.mean([i[1] for i in info]), info[0][3], info


def hinge(up, d1, d2, sign):
    """The axis a knee or an elbow bends about, in the world: fixed in the upper bone, found where the joint is well bent (a straight one shows none)."""
    c = np.cross(d1, d2) * sign; loc = np.einsum('nji,nj->i', up, c * np.linalg.norm(c, axis=1, keepdims=True)); return np.einsum('nij,j->ni', up, unit(loc))


TOE = .085                              # from the joint of the toes to their tip
def bent(p): return p if p < 36 else 36 + .3 * (p - 36)      # how far the toes bend as the foot comes up by p; the rest of it rolls on over their tip


def straight(q, flat, keep=.35):          # a foot's turn: all of its pitch, a third of how it splays and tips in the air (the markers on a shoe make too much of that)
    r = flat.inverted() @ q; r = -r if r.w < 0 else r; t = Quaternion((r.w, r.x, 0, 0)).normalized(); return flat @ t.slerp(r, keep)


def Q(m): return Matrix([list(r) for r in m]).to_quaternion()


class Clip:
    """What stage.py wants of a clip, with its frames ready made."""
    def __init__(self, sk, name, T, frames, meta, fps):
        self.sk, self.name, self.dur, self.loop, self.fps, self.frames, self.meta = sk, name, T, True, fps, frames, meta; self.events, self.curves, self.misses, self.reach = [], {}, [], []
        for s, t in (('L', 0), ('R', T / 2)): self.events.append(dict(t=round(t, 3), e='foot', side=s))
    def bake(self): return self.frames


def gait(sk, name, takes, *, speed=None, T=None, f=('limp', 'loose', .5), out=0, elbow=0, lean=None, head=3, keep=1.0, duty=None, armk=1.0, drop=0.0, spread=0.0, wrist=1.0, width=.058, clear=.178, ahead=0.0):
    """One stride of these takes on Calvin. speed, T: what it is made to be (else the man's own, for legs as long as Calvin's). out, elbow: degrees added to how far
    the arms stand off and bend. keep: how much of the difference between his left and his right stays."""
    m, T0, v0, leg, info = strides(takes); P = lambda k: m['P', k]; R = lambda k: m['R', k]; act = Actor(sk, name, 1)
    k = (sk.L_thigh + sk.L_shin) / leg; T = T or T0 * math.sqrt(k); speed = speed or v0 * k * T0 / T; S = speed * T; a = S / (v0 * T0 * k)      # a: his steps, longer than the man's by
    # ---------------- the trunk and the head
    yaw = lambda M: np.arctan2(M[:, 0, 2], M[:, 2, 2])
    def level(M, pitch):              # turns about the mean: none of it to one side, bent forward by `pitch`
        e = np.array([euler(Q(x)) for x in M]) / D; e -= e.mean(0) * [1, 1, 1]; e[:, 0] += pitch; return e
    mean = lambda M: float(np.mean([euler(Q(x))[0] for x in M]) / D)
    trunk = P('Neck') - P('Hips'); tilt = float(np.degrees(np.mean(np.arctan2(trunk[:, 2], trunk[:, 1])))); own = sk.rest[sk.idx['Neck']] - sk.rest[0]; rest = math.degrees(math.atan2(own.z, own.y))
    lean = tilt - rest if lean is None else lean
    hip, che, hd = level(R('Hips'), lean * .45 + 1), level(R('Spine1'), lean), level(R('Head'), head)
    # ---------------- how each foot is turned: as the man's, from the way it stands when it is flat on the ground (pitch: down +; near the ground no roll)
    foot = {}
    for s, side in SIDES:
        M = R(side + 'Foot'); at = (PH - (0 if s == 'L' else .5)) % 1; mid = (at > .16) & (at < .30) if speed < 2.6 else (at > .07) & (at < .13)
        fl = ortho(np.mean(M[mid], 0)[None])[0]; v = unit(P(side + 'ToeBase') - P(side + 'Foot'))[mid].mean(0); y0 = math.degrees(math.atan2(v[0], v[2])); y0 = SGN[s] * clamp(SGN[s] * y0, 2, 9)
        fq = [straight(Q(x @ fl.T) @ E(0, y0, 0), E(0, y0, 0)) for x in M]; fw = np.array([tuple(q @ Vector((0, 0, 1))) for q in fq]); foot[s] = [-np.degrees(np.arcsin(fw[:, 1])), np.degrees(np.arctan2(fw[:, 0], fw[:, 2])), at, fq]
    # ---------------- where the ankles are from the hips
    up = P('Hips')[:, 1] * k; way = P('Hips')[:, 2]; way = (way - way.mean()) * k; side_ = P('Hips')[:, 0]; side_ = (side_ - side_.mean()) * k; ank = {}
    for s, side in SIDES:
        d = (P(side + 'Foot') - P(side + 'UpLeg')) * k; l = np.hypot(d[:, 1], d[:, 2]); t = np.arctan2(d[:, 2], -d[:, 1]) * a; d[:, 1], d[:, 2] = -l * np.cos(t), l * np.sin(t); ank[s] = d   # (longer steps: the leg swings wider, the knee bends as it did)
    frames = []; hips = np.stack([side_, up, way], 1); L0 = []
    for i in range(N):
        L = {'Hips': E(*hip[i])}; W = E(*che[i]); L['Spine'] = Quaternion().slerp(L['Hips'].inverted() @ W, .5); L['Chest'] = (L['Hips'] @ L['Spine']).inverted() @ W
        q = W.inverted() @ E(*hd[i]); L['Neck'] = Quaternion().slerp(q, .4); L['Head'] = L['Neck'].inverted() @ q; L0.append(L)
    J = {s: np.array([tuple(L0[i]['Hips'] @ sk.off[sk.idx[n + 'Thigh']]) for i in range(N)]) for s, n in SIDES}
    A = {s: hips + J[s] + ank[s] + np.array([SGN[s] * spread, 0, 0]) for s in 'LR'}
    # ---------------- on the ground: where the foot has to be (rolling over heel and ball on one spot that goes back at his speed)
    def rolled(s, i, x, z):
        pitch, y = foot[s][0][i], foot[s][1][i]; v = {'plant' + s: (x, z, y), 'pitch' + s: (pitch,), 'rollf' + s: (0,), 'lift' + s: (0,)}; p, q = act.foot_world(v, s); t = max(0, pitch - bent(pitch)) * D; return np.array(tuple(p + E(0, y, 0) @ Vector((0, TOE * math.sin(t), TOE * (1 - math.cos(t)))))), q
    if duty is None:                  # how long a foot is down: until its toes leave the ground
        dd = []
        for s, side in SIDES:
            o = np.argsort(foot[s][2]); z = (P(side + 'ToeBase')[:, 2] + v0 * T0 * PH)[o]; v = ring(np.gradient(z), 2) * N / T0; j = int(.2 * N)
            while j < N - 1 and v[j] < (.32 if v0 < 2.4 else .16) * v0: j += 1
            dd.append(j / N)
        duty = float(np.mean(dd))
    for s in 'LR':
        pit, y, at, fq = foot[s]; foot[s].append([q.slerp(E(p_, y_, 0), 1 - ss(u, duty, duty + .08) * ss(1 - u, 0, .06)) for q, p_, y_, u in zip(fq, pit, y, at)])
    plant, want = {}, {}
    for s in 'LR':
        at = foot[s][2]; on = np.nonzero(at < duty)[0]; x0 = np.mean([A[s][i][0] - rolled(s, i, 0, 0)[0][0] for i in on]); z0 = np.mean([A[s][i][2] - rolled(s, i, 0, -S * at[i])[0][2] for i in on]) + ahead
        x0 = SGN[s] * max(width, SGN[s] * x0); plant[s] = (x0, z0); want[s] = np.array([rolled(s, i, x0, z0 - S * at[i])[0] if at[i] < duty else (0, 0, 0) for i in range(N)])
    gap = np.mean([want[s][i][1] - A[s][i][1] for s in 'LR' for i in range(N) if foot[s][2][i] < duty]); hips[:, 1] += gap - drop
    for s in 'LR': A[s][:, 1] += gap - drop
    stats = []
    for s in 'LR':                    # in the air: the man's own way, the correction going from what it was as the foot left to what it will be as it lands
        at = foot[s][2]; o = np.argsort(at); n = int(np.sum(at < duty)); c = (want[s] - A[s])[o]; e = 5; c0, c1 = c[n - 1], c[0]; v0_, v1_ = (c[n - 1] - c[n - 1 - e]) / e, (c[e] - c[0]) / e; M_ = N - n + 1
        for j in range(n, N):
            u = (j - n + 1) / M_; w = 1 - u; c[j] = w ** 3 * (1 + 3 * u + 6 * u * u) * c0 + u ** 3 * (1 + 3 * w + 6 * w * w) * c1 + (.6 * v0_ * M_ * u * w ** 5 - .3 * v1_ * M_ * w * u ** 5)
        stats.append([round(float(x), 3) for x in np.abs(c[:n]).max(0)]); back = np.empty_like(c); back[o] = c; A[s] = A[s] + back
        # clear of the ground, toe and heel
        for i in range(N):
            if at[i] < duty: continue
            q = foot[s][4][i]; low = min((q @ Vector((0, -sk.ankle_h, z))).y for z in (sk.ball_z + .05, sk.heel_z)) + A[s][i][1]; need = .012 * math.sin(math.pi * (at[i] - duty) / (1 - duty)); A[s][i][1] += max(0, need - low)
        A[s] = np.where((at < duty)[:, None], A[s], ring(A[s], 1.5))
    for s, o in (('L', 'R'), ('R', 'L')):      # past the standing leg, not through it: a little way round
        at = foot[s][2]; d = A[s] - A[o]; near = np.array([clear * (1 - ss(abs(z), .30, .55)) for z in d[:, 2]]); push = np.maximum(0, near - SGN[s] * d[:, 0]) * np.array([ss(u, duty, duty + .06) * ss(1 - u, 0, .06) for u in at])
        A[s][:, 0] += SGN[s] * ring(push, 4) * (at >= duty)
    far = (sk.L_thigh + sk.L_shin) * .9965
    for s in 'LR':                             # a leg in the air never reaches farther than it is long: the foot comes in (softly), the hips keep their way
        at = foot[s][2]; j = hips + J[s]; d = A[s] - j; l = np.linalg.norm(d, axis=1); lim = far - .004; x = (l - lim) / .010; cut = .010 * np.where(x > 25, x, np.log1p(np.exp(np.clip(x, -40, 25)))); e = np.array([ss(u, duty, duty + .05) * ss(1 - u, 0, .05) for u in at]); A[s] -= d * (cut * e / l)[:, None]
    # never out of reach: the hips come down where a leg would be too long
    over = np.zeros(N)
    for s in 'LR':
        j = hips + J[s]; d = A[s] - j; h = np.hypot(d[:, 0], d[:, 2]); over = np.maximum(over, np.where((foot[s][2] < duty + .03) | (foot[s][2] > .97), j[:, 1] - A[s][:, 1] - np.sqrt(np.maximum(.1, far * far - h * h)), 0))
    dip = ring(np.maximum(0, over), 7); dip *= max(1, float(np.max(np.maximum(0, over) / np.maximum(1e-6, dip)))) if over.max() > 0 else 1; dip = np.minimum(dip, .05); hips[:, 1] -= dip
    # ---------------- arms, legs: the bones along the man's
    limb = {}
    for s, side in SIDES:
        kx = hinge(R(side + 'UpLeg'), P(side + 'Leg') - P(side + 'UpLeg'), P(side + 'Foot') - P(side + 'Leg'), 1); d1, d2 = unit(P(side + 'ForeArm') - P(side + 'Arm')), unit(P(side + 'Hand') - P(side + 'ForeArm')); limb[s] = (kx, d1, d2, hinge(R(side + 'Arm'), d1, d2, -1))
    cl = {}
    for s, side in SIDES:
        e = np.array([euler(Q(x.T @ y)) for x, y in zip(R('Spine1'), R(side + 'Shoulder'))]) / D; cl[s] = e - e.mean(0)
    def turn(o, d, hx):
        fr = lambda a, b: (lambda a, b: np.stack([a, b, np.cross(a, b)], 1))(unit(a), unit(b - unit(a) * np.dot(b, unit(a)))); return Q(fr(np.array(d), np.array(hx)) @ fr(np.array(tuple(o)), np.array((1., 0, 0))).T)
    fps = 60; n = max(1, round(T * fps)); full = []
    bendE = []
    for i in range(N):
        L = L0[i]; h = Vector(hips[i]); W = L['Hips'] @ L['Spine'] @ L['Chest']
        for s, side in SIDES:
            kx, d1, d2, ex = (x[i] for x in limb[s]); Nm = NM[s]; dn = unit(A[s][i] - (hips[i] + J[s][i])); pole = np.cross(dn, kx); pole = unit(pole); pole[0] = clamp(pole[0], -.30, .30)
            qa, qb, miss = act._two(L, h, 'Hips', Nm + 'Thigh', Nm + 'Shin', Nm + 'Foot', Vector(A[s][i]), Vector(pole), knee=True); L[Nm + 'Thigh'], L[Nm + 'Shin'] = qa, qb
            pitch, y, at = foot[s][0][i], foot[s][1][i], foot[s][2][i]; L[Nm + 'Foot'] = (L['Hips'] @ qa @ qb).inverted() @ foot[s][4][i]
            u = max(0, (at - duty) / (1 - duty)); L[Nm + 'ToeBase'] = E(-bent(max(0, pitch)) * (1 - ss(u, 0, .30)) - 6 * math.sin(math.pi * u) ** 2, 0, 0)
            sg = SGN[s]; c = cl[s][i]; L[Nm + 'Shoulder'] = E(0, clamp(c[1], -9, 9), clamp(c[2], -7, 7) - sg * 2); C = W @ L[Nm + 'Shoulder']
            o = Quaternion((0, 0, 1), sg * out * D); d1, d2, ex = (np.array(tuple(o @ Vector(x))) for x in (d1, d2, ex))
            if elbow: d2 = np.array(tuple(Quaternion(Vector(ex), -elbow * D) @ Vector(d2)))
            q1 = turn(sk.off[sk.idx[Nm + 'Forearm']], d1, ex); q2 = turn(sk.off[sk.idx[Nm + 'Hand']], d2, ex); L[Nm + 'UpperArm'] = C.inverted() @ q1; L[Nm + 'Forearm'] = q1.inverted() @ q2
            bendE.append((s, math.degrees(math.acos(clamp(float(np.dot(unit(d1), unit(d2))), -1, 1)))))
        full.append(L)
    # the hands hang on behind the swing of the forearm (the recordings have no wrists worth using): a weight on a spring, bent and spread
    for s, side in SIDES:
        ang = np.unwrap(np.arctan2(limb[s][2][:, 2], -limb[s][2][:, 1])); w0, ze = 2 * math.pi * 2.6, .5; h = T / N; x, v = ang[0], 0.0; got = np.zeros(N)
        for r in range(4 * N):
            j = r % N; x_ = ang[j]; v += h * (w0 * w0 * (x_ - x) + 2 * ze * w0 * ((ang[(j + 1) % N] - ang[j - 1]) / (2 * h) * .35 - v)); x += h * v; got[j] = x - x_
        got = np.clip(np.degrees(ring(got - got.mean(), 2)) * wrist, -22, 22)
        for i in range(N): full[i][NM[s] + 'Hand'] = E(-got[i], 0, -SGN[s] * 6)
    fg = {s: shape(f) for s in 'LR'}
    def frame(p):
        x = p * N; i = int(x) % N; j = (i + 1) % N; u = x - int(x); return dict(q={b: full[i][b].slerp(full[j][b], u) for b in full[i]}, hips=tuple(hips[i] * (1 - u) + hips[j] * u), f=fg, jaw=0, k=1)
    fr = [frame((i % n) / n) for i in range(n + 1)]; T = n / fps; speed = S / T
    eb = {s: [round(x) for x in (min(b for q, b in bendE if q == s), max(b for q, b in bendE if q == s))] for s in 'LR'}
    print(f"MOCAP {name}: {len(info)} strides {[tuple(round(x, 2) for x in i) for i in info]}, the man {T0:.3f} s {v0:.2f} m/s (right foot at {np.mean([i[2] for i in info]):.3f}), Calvin {T:.3f} s {speed:.2f} m/s stride {S:.2f} (steps x{a:.2f}) duty {duty:.2f} lean {lean:.1f} hips {hips[:, 1].min():.3f}..{hips[:, 1].max():.3f} dip {dip.max():.3f} foot fix {stats} plant {[tuple(round(x, 3) for x in plant[s]) for s in 'LR']} elbows {eb} feet {[[round(float(x)) for x in (foot[s][0].min(), foot[s][0].max())] for s in 'LR']}")
    return Clip(sk, name, T, fr, dict(stride=round(S, 4), speed=round(speed, 3), duty=round(duty, 3)), fps)


def walks(sk):
    """Walking, walking briskly (one man) and running (another): what the game goes round as he moves ahead."""
    return [gait(sk, 'walk', ['07_01', '07_02'], lean=1, out=4),
            gait(sk, 'stride', ['07_12'], lean=2.5, out=7, speed=2.0),
            gait(sk, 'run', ['16_45', '16_46'], speed=5.6, T=.60, duty=.27, clear=.19, ahead=-.02, drop=.008, lean=12, elbow=-9, out=8, f=('loose', 'grip', .3))]
