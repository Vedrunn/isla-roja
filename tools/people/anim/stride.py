"""(Not used any more: his walk and run come from recordings of real people now, mocap.py.) How a man's legs really go: the angles of thigh, knee and foot through one stride as they are measured in gait laboratories (walking, walking fast, running),
put onto Calvin's legs. From them come the way of each foot through the air and the height of the hips over the leg that carries him (he vaults over it when he
walks and sinks into it when he runs); on the ground the foot is tied down and goes back exactly as fast as he goes forward. Phase 0: the foot lands."""
import math
import numpy as np
from mathutils import Vector
from kit import Actor, SGN, ss, clamp, lerp
from skel import D, E

TAU, N = 2 * math.pi, 240


class Loop:
    """A periodic cubic spline through (percent of the stride, value)."""
    def __init__(self, keys):
        x = np.array([k[0] / 100 for k in keys]); y = np.array([k[1] for k in keys], float); n = len(x); h = np.diff(np.append(x, x[0] + 1)); d = np.diff(np.append(y, y[0])) / h
        A, b = np.zeros((n, n)), np.zeros(n)
        for i in range(n): p = i - 1; A[i, p] += h[p]; A[i, i] += 2 * (h[p] + h[i]); A[i, (i + 1) % n] += h[i]; b[i] = 6 * (d[i] - d[p])
        self.x, self.y, self.h, self.d, self.m = x, y, h, d, np.linalg.solve(A, b)

    def __call__(self, p):
        p = p % 1; i = int(np.searchsorted(self.x, p, 'right')) - 1
        if i < 0: i = len(self.x) - 1; p += 1
        u = p - self.x[i]; h = self.h[i]; a, b = self.m[i], self.m[(i + 1) % len(self.x)]
        return self.y[i] + u * (self.d[i] - h * (2 * a + b) / 6) + u * u * a / 2 + u ** 3 * (b - a) / (6 * h)


def ends_off(u, a, va, b, vb):      # a correction over u 0..1: starts at a with speed va, ends at b with vb; both die away at once, so nothing is thrown far off its way
    k = 5; w = 1 - u; return w ** 4 * (1 + 4 * u) * a + u ** 4 * (1 + 4 * w) * b + va * u * (1 - u) ** k - vb * (1 - u) * u ** k


# thigh: from the vertical, forward +; knee: bend; foot: from the ground, toes down + (degrees, at percent of the stride)
WALK = dict(thigh=[(0, 23), (8, 21), (20, 9), (30, -1), (40, -11), (50, -18), (56, -14), (62, -3), (70, 12), (80, 24), (88, 27), (95, 25)],
            knee=[(0, 4), (6, 11), (14, 17), (22, 14), (32, 7), (41, 5), (49, 11), (56, 25), (62, 43), (69, 58), (73, 59), (80, 47), (88, 22), (95, 4)],
            foot=[(0, -19), (4, -11), (9, -1), (14, 0), (30, 0), (37, 2), (44, 8), (52, 24), (58, 44), (63, 55), (70, 43), (78, 17), (87, -8), (94, -18)])
BRISK = dict(thigh=[(0, 27), (8, 25), (20, 12), (30, -1), (40, -14), (49, -22), (55, -19), (61, -6), (70, 14), (79, 29), (87, 33), (95, 30)],
             knee=[(0, 6), (6, 15), (13, 22), (21, 18), (31, 10), (39, 7), (46, 12), (53, 27), (60, 48), (67, 64), (72, 66), (79, 53), (87, 25), (94, 6)],
             foot=[(0, -23), (4, -13), (8.5, -1), (13, 0), (28, 0), (35, 2), (42, 9), (49, 25), (55, 47), (61, 62), (68, 52), (77, 20), (86, -9), (93, -22)])
RUN = dict(thigh=[(0, 33), (8, 24), (17, 7), (25, -13), (31, -25), (38, -27), (46, -13), (55, 12), (64, 37), (73, 53), (80, 55), (88, 48), (95, 38)],
           knee=[(0, 17), (6, 31), (13, 40), (20, 32), (28, 19), (34, 19), (41, 42), (49, 78), (57, 102), (63, 108), (70, 101), (78, 78), (86, 45), (93, 20), (97, 14)],
           foot=[(0, -9), (4, -2), (8, 0), (13, 2), (19, 18), (25, 42), (30, 62), (38, 82), (48, 96), (58, 88), (68, 58), (78, 22), (87, -6), (95, -13)])


def stride(sk, name, speed, T, duty, data, *, width=.07, toes=6, clear=.016, ahead=0.0, sink=0.0, swing=1.0, yaw=7, list_=4, tilt=4, sway=.02, chest=6, lean=3, nod=1.4, arm=(-6, 22), elbow=((0, 22), (10, 18)), out=(5, 2), tw=(0, 0),
           f=('limp', 'loose', .5), clav=4, trail=7, palm=(0, 0), give=2, knee=5, bob=.03, soft=9, arc=.012):
    """One stride at `speed` (m/s) in T seconds, each foot down for `duty` of it. arm: the middle and the half width of the swing of the upper arm; elbow: its bend
    through the stride of the foot on the same side, (percent, degrees) (an arm goes with the other leg). out, tw, palm: how far the arm stands off the body, how far it
    is turned out and how far the hand is turned, behind him and in front of him. trail: how far the hand hangs back behind the arm's swing; give: how far the shoulders,
    the back and the arms give as a foot lands. soft: the least bend of the knee. arc: how far the foot in the air swings out round the other leg."""
    a = Actor(sk, name, T, loop=True, fps=60); a.alive = 0; S = speed * T; a.meta.update(stride=round(S, 4), speed=speed, duty=duty)
    th, kn, ft = Loop(data['thigh']), Loop(data['knee']), Loop(data['foot']); l1, l2, P = sk.L_thigh, sk.L_shin, np.arange(N) / N

    def pelvis(p):         # how far it is turned: (forward, round, over) in degrees, and where it is to the side and ahead
        w2 = lambda at: math.cos(2 * TAU * (p - at))
        return (tilt + 1.1 * w2(.04), -yaw * math.cos(TAU * (p - .01)), list_ * math.cos(TAU * (p - .15)) + .12 * list_ * math.cos(3 * TAU * (p - .1))), sway * math.cos(TAU * (p - .28)), .006 * math.sin(2 * TAU * p)
    def joint(p):          # the left hip joint from the place of the hips
        q, x, z = pelvis(p); o = E(*q) @ sk.off[sk.idx['LeftThigh']]; return x + o.x, o.y, z + o.z
    Jt = [joint(p) for p in P]; J = lambda p: Jt[int(round(p % 1 * N)) % N]
    bent = lambda k: math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * math.cos(k * D))       # from hip to ankle with the knee bent by k

    def off(pitch):        # the ankle from the spot of the plant when the foot is rolled over heel or ball
        c, s = math.cos(pitch * D), math.sin(pitch * D); pz = sk.ball_z if pitch > 0 else sk.heel_z; y, z = sk.ankle_h, -pz
        return pz + z * c + y * s, y * c - z * s
    def leg(p):            # the ankle from the hip joint
        t, k = th(p) * D * swing, kn(p) * D; return l1 * math.sin(t) + l2 * math.sin(t - k), -l1 * math.cos(t) - l2 * math.cos(t - k)
    G = [p for p in P if p < duty]; mid = float(np.mean([joint(p)[2] + leg(p)[0] - off(ft(p))[0] + S * p for p in G])) + ahead            # where the foot comes down ahead of the hips
    # ---- the hips over the leg that stands: as high as its knee wants them, never higher than it reaches (up and down twice a stride by `bob` either way)
    def hips(z0):
        want, top, X = [], [], []
        for p in G:
            oz, oy = off(ft(p)); jx, jy, jz = J(p); z = z0 - S * p + oz - jz; h2 = z * z + (jx - width) ** 2; d, m = bent(kn(p)), bent(soft)
            want.append(oy + math.sqrt(max(.2, d * d - h2)) - jy); top.append(oy + math.sqrt(max(.2, m * m - h2)) - jy); X.append([1, math.cos(2 * TAU * p), math.sin(2 * TAU * p)])
        X, want, top = np.array(X), np.array(want), np.array(top); c = np.linalg.lstsq(X, want, rcond=None)[0]; r = math.hypot(c[1], c[2]); c[1] *= bob / r; c[2] *= bob / r
        c[0] = float(np.mean(want - X[:, 1:] @ c[1:])); c[0] -= max(0, float(np.max(X @ c - top))) + sink; return c
    z0 = max((mid + .005 * i for i in range(-12, 9)), key=lambda z: hips(z)[0] - 4 * (z - mid) ** 2); c = hips(z0)
    height = lambda p: float(np.dot(c, [1, math.cos(2 * TAU * p), math.sin(2 * TAU * p)]))
    # ---- the foot in the air: the way the leg takes it, bent at both ends to leave and meet the ground at the ground's own speed
    e, F = 1e-3, lambda p: (joint(p)[2] + leg(p)[0] - off(ft(p))[0], height(p) + joint(p)[1] + leg(p)[1] - off(ft(p))[1]); n = 1 - duty
    def ends(q, z, v): a0, a1 = F(q), F(q + (e if v else -e)); return (z - a0[0], -S - (a1[0] - a0[0]) / (e if v else -e), -a0[1], -(a1[1] - a0[1]) / (e if v else -e))
    A, B = ends(duty, z0 - S * duty, True), ends(1, z0, False)
    def air(p):
        u = (p - duty) / n; z, y = F(p); z += ends_off(u, A[0], A[1] * n, B[0], B[1] * n); y += ends_off(u, A[2], A[3] * n, B[2], B[3] * n)
        # the knee stays as soft as it should be: too long a way from the hip and the foot comes in
        oz, oy = off(ft(p)); _, jy, jz = joint(p); dz, dy = z + oz - jz, y + oy - height(p) - jy; d = math.hypot(dz, dy); t = (d - bent(max(soft + 1, .8 * kn(p)))) / .009
        k = ss(u, 0, .14) * ss(1 - u, 0, .10) * .009 * (math.log1p(math.exp(t)) if t < 30 else t) / d; return z - dz * k, y - dy * k
    def low(p):            # the lowest of toe and heel
        z, y = air(p); oz, oy = off(ft(p)); q = ft(p) * D; return y + oy + min(-sk.ankle_h * math.cos(q) + v * math.sin(-q) for v in (sk.ball_z + .06, sk.heel_z))
    more = max(0, max((clear - low(duty + n * u)) / math.sin(math.pi * u) ** 2 for u in (.3 + .5 * i / 40 for i in range(41))))
    a.note = dict(z0=round(z0, 3), moved=round(z0 - mid, 3), hips=(round(min(height(p) for p in P), 3), round(max(height(p) for p in P), 3)), more=round(more, 3), ends=[round(x, 3) for x in (*A, *B)])

    def foot(p):
        if p < duty: return z0 - S * p, 0, ft(p)
        z, y = air(p); return z, max(0, y + more * math.sin(math.pi * (p - duty) / n) ** 2), ft(p)
    el = Loop(elbow)

    def hook(t, v):
        p = t / T; c1 = math.cos(TAU * p); w2 = lambda at: math.cos(2 * TAU * (p - at))
        for s, q in (('L', p), ('R', (p + .5) % 1)):
            z, up, pitch = foot(q); sg = SGN[s]; u = max(0, (q - duty) / n)
            v['plant' + s] = [sg * (width + arc * math.sin(math.pi * u)), z, sg * toes]; v['pitch' + s] = [pitch]; v['lift' + s] = [up]; v['toe' + s] = [-7 * math.sin(math.pi * u) ** 2]; v['knee' + s] = [knee]
            # the arm goes with the other leg: the shoulder first, then the upper arm, the elbow after it and the hand last (no two arms swing quite the same)
            r = s == 'R'; k = arm[1] * (1.06 if r else .95); wave = lambda lag, dip: -math.cos(TAU * (q - lag)) + dip * math.cos(2 * TAU * (q - .1))
            x = wave(.035, .10); fw = clamp((x + 1) / 2, 0, 1); go = math.sin(TAU * (q - .075)); hit = w2(.085)      # (go: how fast it swings, hit: 1 just after a foot has landed, at both of them)
            v['arm' + s] = [arm[0] + k * x + .5 * give * hit, lerp(*out, fw), lerp(*tw, fw), el(q) * (.97 if r else 1.04) + 1.4 * give * w2(.13)]
            v['cl' + s] = [-1.5 - .9 * give * hit - 1.5 * math.cos(TAU * (q - .12)), clav * wave(.005, 0)]
            v['wr' + s] = [5 + .5 * trail * math.cos(TAU * (q - .2)), -trail * go - .8 * give * w2(.16), lerp(*palm, fw)]
        q, x, z = pelvis(p); hy, li = q[1], q[2]; v['hips'] = [x, height(p), z]; v['hr'] = list(q); cy = chest * math.cos(TAU * (p - .045))
        v['lean'] = [lean - tilt * .5 + (nod + .5 * give) * w2(.09)]; v['bend'] = [-li * .8 + (.8 + .5 * give) * math.cos(TAU * (p - .22))]; v['turn'] = [cy - hy]
        v['look'] = [.45 * give * w2(.16), .3 * cy, (.4 + .25 * give) * math.cos(TAU * (p - .27))]
    a.hook.append(hook); a.key(0, f=f)
    for s, t in (('L', 0), ('R', T / 2)): a.event(t, 'foot', side=s)
    return a


def walks(sk):
    return [stride(sk, 'walk', 1.45, 1.06, .61, WALK, arm=(-5, 19), elbow=((6, 12), (30, 17), (56, 31), (80, 20)), out=(4, 2), tw=(3, 4), palm=(-4, -18), f=('limp', 'loose', .7), yaw=5, chest=6, list_=3.6, sway=.022, lean=2, give=1.6, clear=.022, bob=.026),
            stride(sk, 'stride', 2.5, .71, .555, BRISK, arm=(-11, 27), elbow=((6, 17), (28, 22), (56, 38), (79, 27)), out=(5, 2), tw=(3, 4), palm=(-4, -24), yaw=9, chest=10, list_=4.6, sway=.017, lean=4, width=.062, toes=5, clav=7, trail=8, give=2.4, f=('loose', 'grip', .12), clear=.026, bob=.033, soft=12),
            stride(sk, 'run', 5.6, .61, .28, RUN, arm=(-16, 40), elbow=((4, 96), (26, 72), (54, 108), (78, 88)), yaw=9, chest=14, list_=4.5, tilt=8, sway=.010, lean=10, nod=2, width=.062, arc=.06, toes=3, out=(12, 7), tw=(4, -8), clav=9, trail=6, give=3.6, f=('loose', 'grip', .3), clear=.035, bob=.034, ahead=-.03, soft=17)]
