"""The machete: standing ready with it, three light cuts and the strong one. The arm is led by the blade: for every moment of a cut the keys say where the hand is,
which way the blade points and which way its edge goes, and all of it runs along curves without corners (C2), so the point draws one clean arc. The body goes first
(hips, then chest), the hand after it, the blade last. Each cut ends where the next one winds up (slash low on the left, backslash high on the right), so
that one click after another is one movement (melee.js MOVES: `chain`, where the next clip is entered). Moments of the blow: melee.js MOVES, len x hit."""
import math
from mathutils import Quaternion, Vector
from kit import Actor, Track
from clips_fight import G

TILT = .42; TS, TC = math.sin(TILT), math.cos(TILT)      # how the machete lies in the fist (src/weaponrig.js BladeRig)
TAU = 2 * math.pi


class Smooth(Track):
    """Keys joined by a natural cubic spline: position, speed and acceleration all go on through every key."""
    def _slopes(self):
        k, n = self.k, len(self.k); d = len(k[0][1]); self.M = [[0.0] * n for _ in range(d)]; self._m = True
        if n < 3: return
        h = [k[i + 1][0] - k[i][0] for i in range(n - 1)]
        for c in range(d):
            y = [a[1][c] for a in k]; cp, dp = [0.0] * n, [0.0] * n; M = self.M[c]
            for i in range(1, n - 1):
                r = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1]); w = 2 * (h[i - 1] + h[i]) - h[i - 1] * cp[i - 1]
                cp[i] = h[i] / w; dp[i] = (r - h[i - 1] * dp[i - 1]) / w
            for i in range(n - 2, 0, -1): M[i] = dp[i] - cp[i] * M[i + 1]

    def at(self, t):
        k = self.k
        if t <= k[0][0]: return list(k[0][1])
        if t >= k[-1][0]: return list(k[-1][1])
        if self._m is None: self._slopes()
        i = 0
        while t >= k[i + 1][0]: i += 1
        h = k[i + 1][0] - k[i][0]; a = (k[i + 1][0] - t) / h; b = 1 - a
        return [a * p + b * q + ((a ** 3 - a) * M[i] + (b ** 3 - b) * M[i + 1]) * h * h / 6 for p, q, M in zip(k[i][1], k[i + 1][1], self.M)]


SOFT = ['hips', 'hr', 'lean', 'bend', 'turn', 'look', 'handL', 'clR', 'clL']
# The free arm. As the blade goes through he pulls it in: the hand open in front of the left side of the chest, the elbow hanging down by the ribs, never winged out
# or thrown back behind him. Its hand rides on the chest (kit.py ride: where it is, is given for the chest as it stands in the ready stance), so the arm keeps
# its shape while the trunk whips round; only winding up does it reach out at the other man (free=0: a place in the clip's frame). POLE_L: its elbow, down.
POLE_L, TUCK = (.35, -1, -.05), (.05, 1.23, .30)
# ready: the left foot ahead, the machete up at the right hip with its point at the other man, the left hand open out in front
HR, BR, GR_ = (-.235, 1.14, .25), (.16, .62, .77), (.05, -.78, .62)
R = {**G, 'hips': (0, .900, -.02), 'hr': (3, -26, 0), 'lean': 8, 'turn': -8, 'look': (4, 0, 0), 'fR': 'grip', 'fL': ('open', 'loose', .55), 'handL': (.10, 1.26, .41), 'rideL': 1, 'oriL': 0, 'wrL': (0, -14, 0),
     'poleR': (0.41, -0.9, -0.16), 'poleL': POLE_L, 'clL': (0, 6), 'clR': (0, 0)}


# Which way the right elbow points along each cut (seconds, pole), and how far the edge is turned about the blade to spare the wrist (degrees): worked out so that the
# forearm is never twisted further than a forearm goes (about 140 degrees with the shoulder's share) and nothing in the arm flips over.
ELBOW = {
    'slash': [(0, (0.41, -0.9, -0.16), 0), (0.083, (0.41, -0.81, 0.42), 0), (0.165, (0.37, -0.65, 0.67), 0), (0.2, (0.14, -0.72, 0.68), 0), (0.24, (-0.02, -0.65, 0.76), 20), (0.27, (0.16, -0.61, 0.77), 30), (0.3, (0.35, -0.67, 0.65), 30), (0.33, (0.38, -0.82, 0.43), 20), (0.36, (0.54, -0.84, 0.04), 10), (0.465, (0.64, -0.76, -0.12), 0), (0.675, (0.76, -0.64, 0.1), 0), (1, (0.41, -0.9, -0.16), 0)],
    'backslash': [(0, (0.41, -0.9, -0.16), 0), (0.065, (0.56, -0.83, 0), 0), (0.13, (0.58, -0.78, 0.25), 0), (0.205, (0.47, -0.72, 0.52), 0), (0.265, (0.35, -0.7, 0.63), 0), (0.33, (0.43, -0.61, 0.67), 10), (0.44, (0.48, -0.61, 0.63), 10), (0.66, (0.39, -0.92, 0.07), 0), (1, (0.41, -0.9, -0.16), 0)],
    'chop': [(0, (0.41, -0.9, -0.16), 0), (0.095, (0.41, -0.74, 0.54), 0), (0.19, (0.42, -0.36, 0.83), 0), (0.275, (0.46, -0.07, 0.89), 10), (0.34, (0.84, 0.11, 0.54), 20), (0.41, (0.9, -0.16, 0.41), 20), (0.52, (0.76, -0.65, 0.09), 10), (0.78, (0.78, -0.63, -0.01), 0), (1.15, (0.41, -0.9, -0.16), 0)],
    'heavy': [(0, (0.41, -0.9, -0.16), 0), (0.16, (0.42, -0.88, 0.2), 0), (0.34, (-0.11, -0.91, 0.4), 0), (0.44, (0.42, -0.47, 0.78), 0), (0.505, (0.33, -0.28, 0.9), 15), (0.56, (0.85, -0.37, 0.37), 30), (0.615, (0.68, -0.71, -0.17), 15), (0.72, (0.65, -0.76, -0.03), 0), (0.86, (0.64, -0.76, 0.1), 0), (1.14, (0.73, -0.65, 0.22), 0), (1.55, (0.41, -0.9, -0.16), 0)],
}


class Cut:
    """One clip with the machete. at(t, hand, blade, edge, **controls)."""
    def __init__(self, sk, name, dur, loop=False):
        a = self.a = Actor(sk, name, dur, loop=loop, fps=60); a.alive = .5; a.ride_ref = {k: R[k] for k in ('hips', 'hr', 'lean', 'turn')} | {'bend': 0}; a.key(0, **R)
        self.h, self.b, self.g = Smooth(), Smooth(), Smooth(); self.blade(0, HR, BR, GR_)
        if not loop: a.key(dur, **R); self.blade(dur, HR, BR, GR_)
        for c in SOFT:
            for m in ([c] if c in a.tr else []): a.tr[m].__class__ = Smooth
        self.el = Smooth(); [self.el.add(t, (*q, w)) for t, q, w in ELBOW.get(name, [(0, R['poleR'], 0)])]
        a.hook.append(self.hand)

    def blade(self, t, h, b, g):
        self.h.add(t, h); self.b.add(t, tuple(Vector(b).normalized())); self.g.add(t, tuple(Vector(g).normalized())); return self

    def at(self, t, h=None, b=None, g=None, **c):
        if h: self.blade(t, h, b, g)
        if c: self.a.key(t, **c)
        return self

    def hand(self, t, v):
        b = Vector(self.b.at(t)).normalized(); g = Vector(self.g.at(t)); g = (g - b * g.dot(b)).normalized(); *v['poleR'], w = self.el.at(t); g = Quaternion(b, math.radians(w)) @ g
        e = b * TS + g * TC; th = b * TC - g * TS
        v['handR'] = self.h.at(t); v['eR'] = tuple(e); v['nR'] = tuple(th.cross(e)); v['ikR'] = [1]; v['oriR'] = [1]


def ready(sk):
    c = Cut(sk, 'blade_guard', 2.4, loop=True); c.a.alive = .6

    def h(t, v):       # the weight goes from foot to foot, the point of the blade never quite still
        p = TAU * t / 2.4
        v['hips'][0] += .012 * math.sin(p); v['hips'][1] += .006 * math.sin(2 * p); v['hips'][2] += .008 * math.cos(p); v['turn'][0] += 1.8 * math.sin(p + .7); v['lean'][0] += .8 * math.sin(2 * p + .4)
        v['handL'][0] += .012 * math.sin(p + 1.1); v['handL'][1] += .012 * math.sin(2 * p + .6)
        v['handR'][1] += .010 * math.sin(2 * p - .5); v['handR'][2] += .010 * math.sin(p - .4); v['eR'] = tuple(Vector(v['eR']) + Vector((.05 * math.sin(p - .9), .04 * math.sin(2 * p - 1.1), 0)))
    c.a.hook.append(h); return c.a


def slash(sk):
    """From over the right shoulder down across to the left hip."""
    c = Cut(sk, 'slash', 1.0)
    c.at(0.165, (-.37, 1.56, .06), (-.25, .86, -.42), (-.5, .15, .75), hips=(-.015, .895, -.05), hr=(2, -40, 0), lean=4, turn=-24, look=(4, 2, 0), handL=(.12, 1.36, .44), rideL=0, clR=(8, -8), pitchR=12)
    c.at(0.24, (-.31, 1.52, .33), (-.72, .60, .25), (.55, -.35, .72), hr=(4, -18, 0), hips=(-.01, .885, .02), turn=-6, lean=9)
    c.at(0.3, (-.08, 1.35, .60), (-.12, .16, .98), (.80, -.58, .12), hips=(.01, .872, .07), hr=(6, 2, 0), turn=14, lean=15, look=(6, 0, 0), handL=(.06, 1.26, .34), rideL=1, clR=(2, 14), pitchR=34, plantR=(-.125, -.21, -30))
    c.at(0.36, (.15, 1.12, .50), (.72, -.26, .64), (.62, -.50, -.60), hr=(6, 12, 0), turn=27, lean=18, handL=TUCK)
    c.at(0.465, (.27, .95, .28), (.93, -.30, -.18), (.0, -.55, -.83), hips=(.02, .872, .07), hr=(6, 16, 0), turn=33, lean=18, look=(6, 0, 0), handL=TUCK, clR=(2, 18), pitchR=38, plantR=(-.125, -.21, -24))
    c.at(0.675, (-.02, 1.02, .40), (.62, .45, .64), (.35, -.75, .1), hips=(.01, .888, .02), hr=(4, -8, 0), turn=10, lean=11, handL=(.07, 1.25, .36), pitchR=24, plantR=(-.125, -.21, -38))
    return c.a.event(.3, 'hit')


def backslash(sk):
    """Back again, from the left hip up across and out to the right: the arm unrolls from the shoulder, the blade last."""
    c = Cut(sk, 'backslash', 1.0)
    c.at(.065, (.04, 1.17, .36), (.36, .88, .12), (.1, -.2, .95), handL=(.07, 1.25, .39))
    c.at(.13, (.24, 1.15, .27), (.45, .55, -.70), (.75, -.45, .25), hips=(.02, .878, .02), hr=(5, 8, 0), turn=30, lean=14, look=(5, -2, 0), handL=(.09, 1.19, .36), clR=(2, 18), pitchR=30, plantR=(-.125, -.21, -28))
    c.at(.205, (.13, 1.23, .46), (.92, .30, .22), (-.2, -.1, .97), hr=(5, -2, 0), turn=20, lean=13, handL=(.06, 1.18, .34))
    c.at(.265, (-.10, 1.31, .56), (.35, .14, .93), (-.93, 0, .36), hips=(0, .880, .05), hr=(4, -22, 0), turn=0, lean=11, look=(4, 0, 0), handL=(.07, 1.22, .37), clR=(2, 4), pitchR=22, plantR=(-.125, -.21, -42))
    c.at(.33, (-.36, 1.39, .41), (-.22, .36, .90), (-.95, .15, -.28), hr=(3, -36, 0), turn=-18, lean=8, handL=(.08, 1.26, .39))
    c.at(.44, (-.48, 1.45, .15), (-.50, .80, .22), (-.80, -.52, .0), hips=(-.015, .886, .01), hr=(2, -44, 0), turn=-27, lean=6, look=(4, 0, 0), handL=(.09, 1.28, .43), clR=(4, -10), pitchR=12, plantR=(-.125, -.21, -50))
    c.at(.66, (-.36, 1.28, .19), (-.10, .85, .50), (-.25, -.5, .82), hips=(0, .895, -.01), hr=(3, -32, 0), turn=-14, lean=7)
    return c.a.event(.265, 'hit')


def chop(sk):
    """Over the head and straight down."""
    c = Cut(sk, 'chop', 1.15)
    c.at(.095, (-.21, 1.50, .16), (.06, .97, .12), (.0, -.12, .98))
    c.at(.19, (-.17, 1.83, .02), (-.05, .40, -.90), (-.02, .90, .42), hips=(-.01, .925, -.05), hr=(-3, -32, 0), lean=-5, turn=-14, look=(3, 2, 0), handL=(.12, 1.44, .42), rideL=0, clR=(18, 0), pitchR=20, pitchL=0)
    c.at(.275, (-.15, 1.83, .30), (-.05, .98, -.15), (.04, .15, .98), hips=(0, .905, .02), hr=(2, -18, 0), lean=4, turn=-4)
    c.at(.34, (-.07, 1.47, .60), (.0, .50, .86), (.04, -.86, .50), hips=(.01, .865, .09), hr=(7, -6, 0), lean=18, turn=9, look=(10, 0, 0), handL=(.06, 1.25, .33), rideL=1, clR=(4, 14), pitchR=36, plantR=(-.125, -.21, -34))
    c.at(.41, (.0, 1.13, .66), (.06, .10, .99), (.05, -.99, .10), hips=(.015, .842, .10), hr=(9, 0, 0), lean=26, turn=15, handL=TUCK)
    c.at(.52, (.05, .87, .46), (.16, -.48, .86), (.08, -.87, -.48), hips=(.015, .838, .10), hr=(9, 2, 0), lean=29, turn=18, look=(10, 0, 0), handL=TUCK, clR=(0, 16), pitchR=40, plantR=(-.125, -.21, -30))
    c.at(.78, (-.13, .96, .37), (.25, .16, .95), (.1, -.95, .16), hips=(.005, .88, .03), hr=(5, -14, 0), lean=15, turn=4, handL=(.07, 1.25, .36), pitchR=24, plantR=(-.125, -.21, -42))
    return c.a.event(.34, 'hit')


def heavy(sk):
    """The strong one: he winds up with his whole body, the blade drawn right back behind him and the left hand measuring the distance, then steps in and cuts
    through from the right shoulder to the left knee with all his weight."""
    c = Cut(sk, 'heavy', 1.55)
    # back and down on the right leg, the arm goes up and round behind him
    c.at(.16, (-.42, 1.30, .02), (-.50, .80, -.10), (-.3, -.2, .9), hips=(-.04, .870, -.09), hr=(1, -44, 2), lean=4, turn=-26, look=(5, 2, 0), handL=(.10, 1.23, .41), rideL=0, clR=(6, -8), pitchR=4, pitchL=4)
    c.at(.34, (-.42, 1.68, -.16), (.05, .44, -.90), (-.45, .80, .35), hips=(-.055, .862, -.125), hr=(-3, -56, 3), lean=-4, turn=-40, look=(5, 4, 0), handL=(.06, 1.20, .36), rideL=.12, clR=(14, -14), clL=(4, 16), pitchR=0, pitchL=10, liftL=0)
    c.at(.44, (-.40, 1.70, -.10), (-.10, .50, -.86), (-.50, .72, .45), hips=(-.04, .866, -.07), hr=(0, -48, 2), lean=0, turn=-38, handL=(.09, 1.30, .40), rideL=.24, liftL=.075, pitchL=-6, plantL=(.11, .26, -8))
    # the step comes down, the hips are already round; the hand, and after it the blade
    c.at(.505, (-.34, 1.64, .22), (-.66, .74, -.02), (.35, .25, .90), hips=(-.005, .860, .06), hr=(6, -22, 0), lean=8, turn=-18, look=(7, 0, 0), handL=(.13, 1.28, .46), rideL=.7, liftL=0, pitchL=0, plantL=(.12, .42, -4), pitchR=26)
    c.at(.56, (-.10, 1.36, .66), (-.22, .24, .95), (.72, -.68, .05), hips=(.02, .828, .16), hr=(9, 6, -2), lean=21, turn=14, look=(9, 0, 0), handL=(.01, 1.25, .32), rideL=1, clR=(4, 18), pitchR=44, plantR=(-.125, -.19, -22))
    c.at(.615, (.17, 1.00, .62), (.68, -.42, .60), (.55, -.62, -.55), hips=(.03, .806, .19), hr=(11, 20, -3), lean=29, turn=30, handL=TUCK)
    c.at(.72, (.33, .80, .34), (.86, -.42, -.28), (-.10, -.48, -.87), hips=(.035, .796, .19), hr=(12, 28, -3), lean=32, turn=38, look=(9, 0, 0), handL=TUCK, clR=(0, 20), pitchR=54, plantR=(-.12, -.18, -14))
    # he stays in it for a moment, then gathers himself
    c.at(.86, (.33, .82, .30), (.86, -.36, -.34), (-.10, -.55, -.82), hips=(.03, .806, .17), hr=(11, 24, -2), lean=29, turn=34, handL=TUCK, pitchR=52, plantR=(-.12, -.18, -16), plantL=(.12, .42, -4), liftL=0)
    c.at(1.14, (-.03, .98, .42), (.55, .30, .78), (.30, -.85, .1), hips=(.0, .868, .06), hr=(5, -8, 0), lean=15, turn=8, look=(5, 0, 0), handL=(.07, 1.25, .37), pitchR=26, plantR=(-.125, -.21, -40), liftL=.05, plantL=(.11, .31, -8), pitchL=10)
    c.at(1.28, liftL=0, pitchL=0, plantL=(.105, .20, -12), pitchR=16, plantR=(-.125, -.21, -50))
    return c.a.event(.505, 'foot', side='L').event(.56, 'hit')


def build(cal, ppl): return [ready(cal), slash(cal), backslash(cal), chop(cal), heavy(cal)]
