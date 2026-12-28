"""Keyframing kit: an actor has controls (hips, lean, look, feet on the ground, hands by joint angles or by IK, the shape of the fingers), each keyed on its own
times and joined by smooth splines; solve() turns them into bone turns. All angles are in degrees, positions in metres, in the frame of the clip (y up,
z forward, x to the left). What it looks after by itself: the feet roll over heel and ball and the toes bend, the head keeps looking where it is told
however the body moves, the shoulder blades go up with the arms, the roll of the hand is shared with the forearm, and nothing sinks into the ground."""
import math, random
from mathutils import Vector, Quaternion
from skel import E, euler, D

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
clamp = lambda v, a, b: a if v < a else b if v > b else v
lerp = lambda a, b, t: a + (b - a) * t


def ss(t, a=0.0, b=1.0):
    t = clamp((t - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- splines
class Track:
    """Keys (t, vector, hard) joined by monotone cubics: never past a key; a hard key is a corner (a blow, a landing)."""
    def __init__(self): self.k = []

    def add(self, t, v, hard=False):
        v = [float(x) for x in (v if hasattr(v, '__len__') else (v,))]
        self.k = [k for k in self.k if abs(k[0] - t) > 1e-6] + [(t, v, hard)]
        self.k.sort(key=lambda a: a[0]); self._m = None

    def _slopes(self):
        k, n, m = self.k, len(self.k), []
        for i in range(n):
            L, R = [], []
            for c in range(len(k[0][1])):
                d0 = (k[i][1][c] - k[i - 1][1][c]) / (k[i][0] - k[i - 1][0]) if i else None
                d1 = (k[i + 1][1][c] - k[i][1][c]) / (k[i + 1][0] - k[i][0]) if i < n - 1 else None
                if d0 is None or d1 is None: l = r = 0.0
                elif k[i][2]: l, r = d0, d1
                elif d0 * d1 <= 0: l = r = 0.0
                else:
                    h0, h1 = k[i][0] - k[i - 1][0], k[i + 1][0] - k[i][0]
                    w0, w1 = 2 * h1 + h0, h1 + 2 * h0
                    l = r = (w0 + w1) / (w0 / d0 + w1 / d1)
                L.append(l); R.append(r)
            m.append((L, R))
        self._m = m

    def at(self, t):
        k = self.k
        if t <= k[0][0]: return list(k[0][1])
        if t >= k[-1][0]: return list(k[-1][1])
        if self._m is None: self._slopes()
        i = 0
        while t >= k[i + 1][0]: i += 1
        h = k[i + 1][0] - k[i][0]; u = (t - k[i][0]) / h; u2 = u * u; u3 = u2 * u
        a, b, c, d = 2 * u3 - 3 * u2 + 1, (u3 - 2 * u2 + u) * h, 3 * u2 - 2 * u3, (u3 - u2) * h
        return [a * p + b * r + c * q + d * l for p, q, r, l in zip(k[i][1], k[i + 1][1], self._m[i][1], self._m[i + 1][0])]


# ---------------------------------------------------------------- hands
def _shape(thumb, idx, mid=None, ring=None, little=None):
    return [*thumb, *idx, *(mid or idx), *(ring or mid or idx), *(little or ring or mid or idx)]


SHAPES = {   # bend of each joint (radians): thumb, index, middle, ring, little
    'relax': _shape((.04, .12, .1), (.24, .4, .26), (.27, .44, .28), (.3, .48, .3), (.33, .52, .32)),
    'loose': _shape((.08, .2, .15), (.42, .62, .36), (.5, .7, .4), (.55, .75, .42), (.58, .78, .44)),       # a running man's half closed hand
    'open': _shape((-.05, .02, .02), (.06, .1, .06), (.05, .1, .06), (.07, .12, .08), (.1, .14, .1)),
    'splay': _shape((-.2, -.05, 0), (-.08, .08, .05), (-.1, .06, .05), (-.08, .1, .06), (-.04, .12, .08)),  # thrown up, taking the ground
    'claw': _shape((.1, .3, .3), (.35, .9, .6), (.38, .95, .6), (.4, .95, .6), (.42, .95, .6)),
    'grip': _shape((.12, .3, .3), (.657, 1.24, .75), (.93, 1.45, .37), (.78, 1.4, .57), (.52, .9, .75)),
    'hook': _shape((.05, .15, .1), (.5, 1.25, .7), (.55, 1.3, .7), (.6, 1.3, .7), (.6, 1.3, .7)),           # fingers through a door handle
    'fist': _shape((.0, 1.3, 1.09), (1.4, 1.65, 1.0)),
    'wheel': _shape((.1, .2, .15), (.75, 1.1, .6), (.85, 1.15, .6), (.88, 1.15, .6), (.85, 1.1, .6)),
    'flat': _shape((.0, .08, .05), (.12, .16, .1)),
    'point': _shape((.25, .5, .4), (.05, .08, .05), (1.2, 1.5, .9), (1.3, 1.5, .9), (1.3, 1.5, .9)),
    'limp': _shape((.1, .2, .16), (.34, .55, .34), (.4, .6, .36), (.45, .66, .38), (.5, .7, .4)),
}


def shape(s):
    if isinstance(s, str): return SHAPES[s]
    if isinstance(s, tuple) and isinstance(s[0], str): return [lerp(a, b, s[2]) for a, b in zip(SHAPES[s[0]], SHAPES[s[1]])]
    return list(s)


# ---------------------------------------------------------------- controls
DEF = dict(hips=(0, None, 0), hr=(0, 0, 0), spin=0, lean=0, bend=0, turn=0, look=(0, 0, 0), lookw=1, k=1, jaw=0, ground=1, sink=0, lay=0)
SIDE = dict(arm=(-2, 5, 0, 12), ik=0, ride=0, hand=(0, 0, 0), e=(0, -1, 0), n=(1, 0, 0), ori=0, wr=(0, 0, 0), pole=(1, -1, -0.2), cl=(0, 0), f=SHAPES['relax'],
            plant=None, pitch=0, rollf=0, lift=0, toe=0, knee=8, fk=0, leg=(0, 4, 0, 4), foot=(0, 0, 0))
SGN = {'L': 1, 'R': -1}
NM = {'L': 'Left', 'R': 'Right'}


class Actor:
    def __init__(self, sk, name, dur, loop=False, fps=30):
        self.sk, self.name, self.dur, self.loop, self.fps = sk, name, dur, loop, fps
        self.tr, self.lag, self.events, self.curves, self.meta = {}, {}, [], {}, {}
        self.hook = []          # functions (t, values) that may change the sampled controls (a hand on a thing that moves)
        self.alive = 1.0        # how much the small restless movements show
        self.seed = sum(map(ord, name)); self.ride_ref = None
        for c, v in DEF.items():
            if c == 'hips': v = (0, sk.rest[0].y - 0.012, 0)
            self._set(0, c, v)
        for s in 'LR':
            for c, v in SIDE.items():
                if c == 'plant': v = (SGN[s] * sk.foot_x, 0, 0)
                self._set(0, c + s, v)
        self.keyed = set()

    def _set(self, t, c, v, hard=False):
        if c[:-1] == 'f' and c[-1] in 'LR': v = shape(v)
        tr = self.tr.setdefault(c, Track())
        if hasattr(v, '__len__') and tr.k and len(v) < len(tr.k[0][1]): v = list(v) + list(tr.k[0][1][len(v):])
        tr.add(t, v, hard)

    def key(self, t, hard=False, **c):
        """Key the named controls at time t. xL / xR are one side's; plain x of a sided control sets both."""
        if 'f' in c and 'lay' not in c: c['lay'] = 1 if c['f'] == 'limp' and c.get('sink') == 1 else 0      # (limp on the ground: the arms and the feet lie on it)
        if c.get('lay'):      # (only as he comes down on it: in the air they fly)
            b = [k for k in self.tr['lay'].k if k[0] < t]
            if b and b[-1][1][0] < 0.5: self._set(max(b[-1][0], t - 0.12), 'lay', 0, False)
        for n, v in c.items():
            if v is None: continue
            for m in ([n] if n in self.tr else [n + 'L', n + 'R']):
                assert m in self.tr, f"{self.name}: no control {m}"
                if m not in self.keyed and t > 0 and len(self.tr[m].k) == 1 and n not in ('hips',): pass
                self.keyed.add(m); self._set(t, m, v, hard)
        return self

    def hold(self, t, *names):
        """Keep the named controls (all the keyed ones, if none) as they are at t: a key with their present value."""
        for n in (names or list(self.keyed)):
            for m in ([n] if n in self.tr else [n + 'L', n + 'R']):
                self.tr[m].add(t, self.tr[m].at(t))
        return self

    def step(self, s, t0, t1, x, z, yaw=0, lift=0.07, heel=28, strike=-14, hard=False):
        """One step: the foot of side s leaves the ground at t0 (peeling off over the ball), swings and is put down at (x, z) at t1 (heel first)."""
        P, d = self.tr['plant' + s], t1 - t0
        a = P.at(t0); P.add(t0, a); P.add(t1, (x, z, yaw), hard)
        L, K, T = self.tr['lift' + s], self.tr['pitch' + s], self.tr['toe' + s]
        L.add(t0, (0,)); L.add(t0 + d * 0.42, (lift,)); L.add(t1 - d * 0.12, (lift * 0.22,)); L.add(t1, (0,), True)
        K.add(t0 - min(0.16, d * 0.5), (0,)); K.add(t0 + d * 0.06, (heel,)); K.add(t0 + d * 0.45, (heel * 0.35,)); K.add(t1 - d * 0.1, (strike,)); K.add(t1, (strike * 0.75,)); K.add(t1 + min(0.12, d * 0.3), (0,))
        return self

    def event(self, t, name, **kw): self.events.append(dict(t=round(t, 3), e=name, **kw)); return self

    def curve(self, name, keys):
        """A number the game reads along the clip (how much a hand is tied to a thing, how far a door is open)."""
        tr = self.curves.setdefault(name, Track())
        for k in keys: tr.add(k[0], k[1], len(k) > 2 and k[2])
        return self

    # ---------------------------------------------------------------- the solve
    def sample(self, t):
        v = {}
        for c, tr in self.tr.items():
            lag = self.lag.get(c) or self.lag.get(c[:-1]) if c[-1:] in 'LR' else self.lag.get(c)
            v[c] = tr.at(t) if not lag else self._lagged(c, t, lag)
        if self.alive: self._breathe(t, v)
        for h in self.hook: h(t, v)
        self._clear_feet(t, v)
        return v

    FOOT_CLEAR = 0.2       # (how near the swinging foot may come to the standing one: closer, and the shins and the feet go through each other)

    def _clear_feet(self, t, v):
        """A foot in the air goes round the other one, not through it: pushed off its straight path, across the way it travels, away from the other
        foot, as far as it is short of FOOT_CLEAR; the push fades as it comes down, so it lands where it was put."""
        for s, o in (('L', 'R'), ('R', 'L')):
            lift = v['lift' + s][0]
            if lift < 0.002 or v['fk' + s][0] > 0.5 or v['fk' + o][0] > 0.5: continue
            x, z, yaw = v['plant' + s]; ox, oz = v['plant' + o][0], v['plant' + o][1]
            dx, dz = x - ox, z - oz; d = math.hypot(dx, dz)
            if d >= self.FOOT_CLEAR: continue
            P = self.tr['plant' + s]; a, b = P.at(max(0, t - 0.03)), P.at(min(self.dur, t + 0.03)); vx, vz = b[0] - a[0], b[1] - a[1]
            nx, nz = -vz, vx; n = math.hypot(nx, nz)
            if n < 1e-5: nx, nz, n = dx, dz, max(d, 1e-5)
            nx, nz = nx / n, nz / n
            if nx * dx + nz * dz < 0: nx, nz = -nx, -nz
            push = (self.FOOT_CLEAR - d) * clamp(lift / 0.025, 0, 1)
            v['plant' + s] = [x + nx * push, z + nz * push, yaw]

    def _lagged(self, c, t, lag):
        """Follow-through: the control swings after its key track like a weight on a spring (lag: frequency in Hz, damping)."""
        cache = self.__dict__.setdefault('_lag', {})
        if c not in cache:
            f, ze = lag; w = 2 * math.pi * f; h = 1 / 240; tr = self.tr[c]; n = int(self.dur / h) + 2
            pre = int((self.dur if self.loop else 0) / h)
            x = tr.at(0); vel = [0.0] * len(x); out = []
            for i in range(-pre, n):
                tt = i * h; y = tr.at(tt % self.dur if self.loop else max(0, tt)); y2 = tr.at((tt + h) % self.dur if self.loop else max(0, tt + h))
                for j in range(len(x)):
                    yd = clamp((y2[j] - y[j]) / h, -4000, 4000)
                    vel[j] += h * (w * w * (y[j] - x[j]) + 2 * ze * w * (0.55 * yd - vel[j])); x[j] += h * vel[j]
                if i >= 0: out.append(list(x))
            cache[c] = (h, out)
        h, out = cache[c]; i = t / h; a = min(int(i), len(out) - 1); b = min(a + 1, len(out) - 1); u = i - int(i)
        return [lerp(p, q, u) for p, q in zip(out[a], out[b])]

    def _noise(self, t, i, rate=1.0):
        w = 2 * math.pi / self.dur if self.loop else 2 * math.pi / 4
        base = max(1, round(self.dur * 0.3 * rate)) if self.loop else rate * 1.2
        p = (self.seed * 7 + i * 13) % 17
        return 0.5 * math.sin(w * base * t + p) + 0.3 * math.sin(w * base * 2 * t + p * 2.3) + 0.2 * math.sin(w * base * 3 * t + p * 3.1)

    def _breathe(self, t, v):
        a = self.alive; n = self._noise
        v['hips'][0] += 0.003 * a * n(t, 1); v['hips'][2] += 0.003 * a * n(t, 2)
        v['look'][0] += 0.8 * a * n(t, 3); v['look'][1] += 1.1 * a * n(t, 4); v['bend'][0] += 0.5 * a * n(t, 5); v['lean'][0] += 0.5 * a * n(t, 6)
        for i, s in enumerate('LR'):
            for j, g in enumerate((0.9, 0.7, 0.8, 1.1)): v['arm' + s][j] += g * a * n(t, 7 + i * 4 + j, 1.3)

    def solve(self, t):
        sk, v = self.sk, self.sample(t)
        L, hips = {}, Vector(v['hips'])
        L['Hips'] = E(*v['hr']) @ E(0, v['spin'][0], 0)       # (spin: about the body's own long axis: a roll along the road)
        lean, bend, turn = v['lean'][0], v['bend'][0], v['turn'][0]
        L['Spine'] = E(lean * 0.48, turn * 0.42, bend * 0.5); L['Chest'] = E(lean * 0.52, turn * 0.58, bend * 0.5)
        # the head: what it looks at is in the clip's frame; neck and head share the way there, as far as a neck goes
        chest = L['Hips'] @ L['Spine'] @ L['Chest']
        rel = chest.inverted() @ E(*v['look'])
        x, y, z = euler(rel); w = v['lookw'][0]
        x, y, z = clamp(x / D, -62, 55) * w, clamp(y / D, -82, 82) * w, clamp(z / D, -35, 35) * w
        if w < 1: x += v['look'][0] * (1 - w); y += v['look'][1] * (1 - w); z += v['look'][2] * (1 - w)      # (lookw 0: turns from the chest)
        q = E(x, y, z); L['Neck'] = Quaternion().slerp(q, 0.4); L['Head'] = L['Neck'].inverted() @ q
        for s in 'LR':
            self._leg(L, hips, v, s)
        for s in 'LR':
            self._arm(L, hips, v, s)
        if v['ground'][0] > 0.01: hips = self._ground(L, hips, v)
        fingers = {s: v['f' + s] for s in 'LR'}
        return L, hips, fingers, v

    def foot_world(self, v, s):
        """Where the ankle is and how the foot is turned, from the plant (a spot on the ground), the roll over heel or ball, and the lift."""
        sk = self.sk; x, z, yaw = v['plant' + s]; pitch, roll, lift = v['pitch' + s][0], v['rollf' + s][0], v['lift' + s][0]
        q0 = E(0, yaw, 0); q = E(pitch, yaw, SGN[s] * roll)
        piv = Vector((0, 0, sk.ball_z if pitch > 0 else sk.heel_z))       # (the spot is the one under the ankle)
        ank = Vector((x, 0, z)) + q0 @ piv + q @ (Vector((0, sk.ankle_h, 0)) - piv) + Vector((0, lift, 0))
        return ank, q

    def _leg(self, L, hips, v, s):
        sk, N, sg = self.sk, NM[s], SGN[s]
        fk = v['fk' + s][0]; q = {}
        if fk < 0.999:
            ank, fq = self.foot_world(v, s)
            yaw = v['plant' + s][2]; hy = euler(L['Hips'])[1] / D
            pole = E(0, lerp(hy, yaw, 0.6) + sg * v['knee' + s][0], 0) @ Vector((0, 0.15, 1))
            a, b, miss = self._two(L, hips, 'Hips', N + 'Thigh', N + 'Shin', N + 'Foot', ank, pole, knee=True)
            q['T'], q['S'] = a, b; P = L['Hips'] @ a @ b
            q['F'] = P.inverted() @ fq
            self.miss = max(getattr(self, 'miss', 0), miss)
            if miss > 0.004: self.misses = getattr(self, 'misses', []) + [(round(self.now, 2), s, round(miss, 3))]
        if fk > 0.001:
            f, o, tw, kn = v['leg' + s]; a = E(-f, sg * tw, sg * o); b = E(kn, 0, 0); c = E(v['foot' + s][0], sg * v['foot' + s][1], sg * v['foot' + s][2])
            q = {'T': a, 'S': b, 'F': c} if not q else {'T': q['T'].slerp(a, fk), 'S': q['S'].slerp(b, fk), 'F': q['F'].slerp(c, fk)}
        L[N + 'Thigh'], L[N + 'Shin'], L[N + 'Foot'] = q['T'], q['S'], q['F']
        down = v['pitch' + s][0]; flat = ss(v['lift' + s][0], 0.13, 0.0) * (1 - fk)
        L[N + 'ToeBase'] = E(clamp(-down, -56, 0) * flat + v['toe' + s][0], 0, 0)

    def _two(self, L, hips, par, u, l, e, target, pole, knee=False):
        """Two-bone IK: local turns of u and l so that e reaches target, the middle joint towards pole. The limb's hinge stays a hinge: the upper bone takes the roll."""
        sk = self.sk; R, P = sk.fk(L, hips, 21); ip = sk.idx[par]; iu, il, ie = sk.idx[u], sk.idx[l], sk.idx[e]
        A = P[ip] + R[ip] @ sk.off[iu]; o1, o2 = sk.off[il], sk.off[ie]; l1, l2 = o1.length, o2.length
        t = Vector(target) - A; d = t.length; far = (l1 + l2) * (0.9985 if knee else 0.998)
        miss = max(0, d - far); d = clamp(d, abs(l1 - l2) + 0.02, far); dirn = t.normalized()
        x = (l1 * l1 - l2 * l2 + d * d) / (2 * d); h = math.sqrt(max(0, l1 * l1 - x * x))
        p = Vector(pole); p = p - dirn * p.dot(dirn)
        if p.length < 1e-4: p = (R[ip] @ Z) - dirn * (R[ip] @ Z).dot(dirn)
        p.normalize()
        mid = A + dirn * x + p * h; end = A + dirn * d
        # the plane of the bend: the hinge axis is the limb's own x axis, so both bones are turned as frames (bone direction, hinge), not just aimed
        hinge = dirn.cross(p).normalized()        # (axis the shin bends about: +x for a knee that points forward)
        if knee: hinge = -hinge
        def frame(a, b): a = a.normalized(); b = (b - a * b.dot(a)).normalized(); c = a.cross(b); return a, b, c
        def turn(o, d1, hx):
            a, b, c = frame(o, X); a2, b2, c2 = frame(d1, hx)
            from mathutils import Matrix
            M0 = Matrix((a, b, c)).transposed(); M1 = Matrix((a2, b2, c2)).transposed()
            return (M1 @ M0.inverted()).to_quaternion()
        hx = hinge
        q1 = turn(o1, mid - A, hx); q2 = turn(o2, end - mid, hx)
        return R[ip].inverted() @ q1, q1.inverted() @ q2, miss

    FIST_BEND = 8       # (degrees a closed fist may stand off the line of the forearm: a punch lands on a straight wrist)

    def _fist(self, f):
        """How much of a fist the fingers make (not a grip round something): 0..1. Only the main character's: the other man is left as he is."""
        if self.sk.name != 'calvin': return 0
        return 1 - ss(max(abs(a - b) for a, b in zip(f[3:], SHAPES['fist'][3:])), .12, .55)

    def _straight(self, q, s, k):
        """The hand's turn on the forearm, q, with the knuckles brought into line with the forearm; the way the palm faces stays."""
        sk = self.sk; ax = sk.off[sk.idx[NM[s] + 'Hand']].normalized(); i, hd = sk.idx['finger3-1.' + s], Vector((0, 0, 0))
        while sk.names[i] != NM[s] + 'Hand': hd = hd + sk.off[i]; i = sk.parent[i]
        d = (q @ hd).normalized(); a = ax.angle(d); lim = self.FIST_BEND * D
        if a <= lim: return q
        return q.slerp(Quaternion(d.cross(ax).normalized(), a - lim) @ q, k)

    def _arm(self, L, hips, v, s):
        sk, N, sg = self.sk, NM[s], SGN[s]
        f, o, tw, el = v['arm' + s]; up, fw = v['cl' + s]
        ik = v['ik' + s][0]
        # the shoulder blade goes up and forward with the arm
        def clav(q):
            d = q @ Vector((0, -1, 0)); return up + 16 * ss(d.y, -0.35, 0.9) , fw + 12 * ss(d.z, 0.2, 1.0) - 8 * ss(-d.z, 0.2, 1)
        a = E(-f, sg * tw, sg * o); u, w = clav(a)
        C = N + 'Shoulder'; L[C] = E(0, -sg * w, sg * u)
        qa, qb = a, E(-el, 0, 0)
        hw = None; fist = self._fist(v['f' + s])
        if v['ori' + s][0] > 0.001 or ik > 0.001:
            e, n = Vector(v['e' + s]).normalized(), Vector(v['n' + s]); n = Vector((n.x, n.y, n.z)); n = (n - e * n.dot(e)).normalized()
            from mathutils import Matrix
            e0, n0 = Vector((0, -1, 0)), Vector((-sg, 0, 0))
            M0 = Matrix((e0, n0, e0.cross(n0))).transposed(); M1 = Matrix((e, n, e.cross(n))).transposed()
            hw = (M1 @ M0.inverted()).to_quaternion()
        if ik > 0.001:
            tgt = Vector(v['hand' + s])
            rw = v['ride' + s][0]
            if rw > 0.001 and self.ride_ref:      # (ride: the target turns with the chest, from where it sits in the stance self.ride_ref; a guard hand keeps
                ref = self.ride_ref               #  to the chin as the trunk winds up and throws the other one, and the trunk never turns into it)
                R0 = E(*ref['hr']) @ E(ref['lean'] * 0.48, ref['turn'] * 0.42, ref['bend'] * 0.5) @ E(ref['lean'] * 0.52, ref['turn'] * 0.58, ref['bend'] * 0.5)
                q = (L['Hips'] @ L['Spine'] @ L['Chest']) @ R0.inverted()
                tgt = tgt.lerp(Vector(v['hips']) + q @ (tgt - Vector(ref['hips'])), rw)    # (and goes where the hips go)
            mid = tgt; palm = Vector((0, -sk.palm, 0)); on = v['ori' + s][0] > 0.5
            if on: tgt = mid - hw @ palm       # (the target is the middle of the palm)
            px, py, pz = v['pole' + s]; pole = (L['Hips'] @ L['Spine'] @ L['Chest']) @ Vector((sg * px, py, pz))
            best = None
            for _ in range(2):      # (the shoulder blade follows the arm, the arm hangs on the shoulder blade)
                qa2, qb2, miss = self._two(L, hips, C, N + 'UpperArm', N + 'Forearm', N + 'Hand', tgt, pole)
                u2, w2 = clav(L[C] @ qa2); extra = min(miss, 0.07) / 0.07
                L[C] = E(0, -sg * (lerp(w, w2, ik) + 14 * extra * ik), sg * lerp(u, u2, ik))
            qa2, qb2, miss = self._two(L, hips, C, N + 'UpperArm', N + 'Forearm', N + 'Hand', tgt, pole)
            for _ in range(5 if on and fist > 0.001 else 0):      # (a fist follows the forearm, and the forearm goes where the fist then has to be)
                W = L['Hips'] @ L['Spine'] @ L['Chest'] @ L[C] @ qa2 @ qb2; tgt = mid - (W @ self._straight(W.inverted() @ hw, s, fist)) @ palm
                qa2, qb2, miss = self._two(L, hips, C, N + 'UpperArm', N + 'Forearm', N + 'Hand', tgt, pole)
            if ik > 0.9: self.reach = getattr(self, 'reach', []) + ([(round(self.now, 2), s, round(miss, 3))] if miss > 0.015 else [])
            qa = qa.slerp(qa2, ik); qb = qb.slerp(qb2, ik)
        L[N + 'UpperArm'], L[N + 'Forearm'] = qa, qb
        wf, wd, wt = v['wr' + s]; qh = E(0, 0, 0)
        qh = Quaternion((0, 1, 0), sg * wt * D) @ Quaternion((1, 0, 0), -wd * D) @ Quaternion((0, 0, 1), -sg * wf * D)    # flex towards the palm, up towards the thumb, roll
        ow = v['ori' + s][0]
        if ow > 0.001:
            W = L['Hips'] @ L['Spine'] @ L['Chest'] @ L[C] @ qa @ qb
            qh = qh.slerp(W.inverted() @ hw, ow)
        if fist > 0.001: qh = self._straight(qh, s, fist)
        # roll of the hand: part of it belongs to the forearm (the two bones of it cross), and no wrist bends past what a wrist can
        ax = sk.off[sk.idx[N + 'Hand']].normalized(); d = Vector((qh.x, qh.y, qh.z)).dot(ax)
        ang = 2 * math.atan2(d, qh.w); ang = (ang + math.pi) % (2 * math.pi) - math.pi
        roll = Quaternion(ax, ang * 0.45); L[N + 'Forearm'] = qb @ roll
        qh = roll.inverted() @ qh
        tw2 = Quaternion(ax, ang * 0.55); swing = qh @ tw2.inverted(); lim = 72 * D
        if swing.w < 0: swing.negate()
        if swing.angle > lim: swing = Quaternion(swing.axis, lim)
        L[N + 'Hand'] = swing @ tw2

    # ---------------------------------------------------------------- the ground
    BODY = [('Hips', (0, -0.02, 0), .125), ('Spine', (0, 0.05, 0), .115), ('Chest', (0, 0.08, 0.0), .125), ('Neck', (0, 0.03, 0), .07), ('Head', (0, 0.08, 0.03), .105),
            ('LeftUpperArm', (0, 0, 0), .07), ('RightUpperArm', (0, 0, 0), .07), ('LeftThigh', (0, -.06, 0), .09), ('RightThigh', (0, -.06, 0), .09)]
    LIMB = [('UpperArm', 'Forearm', .045), ('Forearm', 'Hand', .035), ('Thigh', 'Shin', .062), ('Shin', 'Foot', .05)]

    def low(self, L, hips):
        R, P = self.sk.fk(L, hips, 21); m = 9
        for b, o, r in self.BODY: i = self.sk.idx[b]; m = min(m, (P[i] + R[i] @ Vector(o)).y - r)
        return m

    def _ground(self, L, hips, v):
        """Trunk and head: the whole body is lifted out of the ground (or, with `sink`, laid down onto it). Then every limb that would go through it is laid on it."""
        sk = self.sk; k = v['ground'][0]; m = self.low(L, hips)
        if m < 0: hips = hips + Vector((0, -m * k, 0))
        elif v['sink'][0] > 0: hips = hips - Vector((0, m * v['sink'][0], 0))
        lay = v['lay'][0]
        if (lay < 0.01 and hips.y > 0.62 and v['fkL'][0] < 0.01 and v['fkR'][0] < 0.01 and L_min(self, L, hips) > 0): return hips
        for s in 'LR':
            N = NM[s]
            for a, b, r in self.LIMB:
                if a in ('Thigh', 'Shin') and v['fk' + s][0] < 0.5: continue
                R, P = sk.fk(L, hips, 21); i, j = sk.idx[N + a], sk.idx[N + b]
                up = P[j].y - r
                if up >= 0 and (lay < 0.01 or a == 'Thigh' or up < 0.004): continue
                d = P[j] - P[i]; h = clamp(r - P[i].y + (up * (1 - lay) if up > 0 else 0), -d.length * 0.999, d.length * 0.999); flat = Vector((d.x, 0, d.z))
                if flat.length < 1e-4: flat = R[0] @ Vector((SGN[s], 0, 0)); flat.y = 0
                new = flat.normalized() * math.sqrt(d.length ** 2 - h * h) + Vector((0, h, 0))
                dq = d.rotation_difference(new); W = dq @ R[i]; p = sk.parent[i]
                old = L[N + a]; L[N + a] = R[p].inverted() @ W
            # the hand and the foot lie on it too
            for a, tip, r in (('Hand', Vector((0, -.15, 0)), .018), ('Foot', Vector((0, -.04, .2)), .02)):
                if a == 'Foot' and v['fk' + s][0] < 0.5: continue
                R, P = sk.fk(L, hips, 21); i = sk.idx[N + a]; d = R[i] @ tip; y = P[i].y + d.y
                if y >= r and (lay < 0.01 or a == 'Foot'): continue
                h = clamp(r - P[i].y + (max(0, y - r) * (1 - lay)), -d.length * .999, d.length * .999); flat = Vector((d.x, 0, d.z))
                if flat.length < 1e-4: flat = R[sk.parent[i]] @ Vector((0, -1, 0)); flat.y = 0
                if flat.length < 1e-4: flat = Vector((0, 0, 1))
                new = flat.normalized() * math.sqrt(d.length ** 2 - h * h) + Vector((0, h, 0))
                L[N + a] = R[sk.parent[i]].inverted() @ (d.rotation_difference(new) @ R[i])
        return hips

    def bake(self):
        """Every frame: (local turns by bone name, hips, fingers {L, R}, jaw, k). A loop's last frame is its first."""
        n = max(1, round(self.dur * self.fps)); out = []
        for i in range(n + 1):
            t = min(self.dur, i / self.fps) if not self.loop else (i % n) * self.dur / n
            if not self.loop and i == n: t = self.dur
            self.now = t; L, h, f, v = self.solve(t)
            out.append(dict(q={b: q.copy() for b, q in L.items()}, hips=tuple(h), f=f, jaw=v['jaw'][0], k=v['k'][0]))
        return out


def L_min(a, L, hips):
    R, P = a.sk.fk(L, hips, 21); return min(P[a.sk.idx[NM[s] + b]].y - r for s in 'LR' for b, r in (('Forearm', .045), ('Hand', .12)))
