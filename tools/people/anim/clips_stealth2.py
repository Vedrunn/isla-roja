"""Three more silent kills with the machete (clips_stealth.py is the first, and says how these are made: two men on one clock, the ground under the standing man, x to
the left). src/takedown.js picks between the four.
    B  the legs   he stays low and draws the edge across the man's calves; as he drops to his knees a hand shuts his mouth, the blade comes down beside the neck, and he is laid on his side
    C  the pull   a hand on the mouth hauls him back off his feet and onto the ground; the throat, kneeling at his head
    D  the blow   one strong cut from above into the neck; caught by the collar he is let down on his face, Calvin going along on his right
As in the first, the edge is laid on them, never through them (`touch`), and Calvin begins and ends exactly in his crouch."""
import math
import numpy as np
from mathutils import Vector
from kit import Actor, Track, ss, SGN, NM
from skel import euler, D as RAD
from clips_blade import Smooth, TS, TC
from clips_stealth import FPS, HAND, CROUCH, EDGE, SOFT, soften, joints

V = Vector
START = -1.18                                        # where Calvin stands when it begins (a hand further back than in the first: some stop with a leg behind them, and his blade points at it)
ARM = dict(armL=(-2, 5, 0, 10), armR=(-2, 5, 0, 10))
STAND = dict(hips=(0, .945, 0), knee=6, **ARM)
TOP = V((-.009, .050, .138))                         # the middle of the palm on a mouth (from the joint of the head)


class Felled(Actor):
    """He who falls. On his knees he is still up on his toes; they turn over, little by little, during `flop` (the kit lays the feet of legs led by their joints on the ground at once)."""
    flop = None

    def _ground(self, L, hips, v):
        keep = {n: L[n].copy() for n in ('LeftFoot', 'RightFoot')}; hips = super()._ground(L, hips, v)
        if self.flop and self.now < self.flop[1]:
            for n, q in keep.items(): L[n] = q.slerp(L[n], ss(self.now, *self.flop))
        return hips


def standing(sk, name, dur, face, upto):
    """The other man, who has noticed nothing until `upto`."""
    a = Felled(sk, name, dur, fps=FPS); a.alive = .5; a.meta['face'] = face
    a.key(0, look=(2, 0, 0), **STAND); a.key(upto, look=(1, 2, 0), lean=0, hr=(0, 0, 0), turn=0, bend=0, cl=(0, 0), f='relax', lay=0, sink=0, pitch=0, fk=0, **STAND)
    return a


KNEE = .066                                          # how high the joint of a knee is that rests on the ground


def kneel(sk, z, pitch=72):
    """He is down on his knees (they at z), still up on the balls of his feet: the hips, the feet. (He gets there with his feet on the ground all the way: they slide back and roll over.)"""
    o, th, sh = sk.off[sk.idx['LeftThigh']], sk.off[sk.idx['LeftShin']].length, sk.off[sk.idx['LeftFoot']].length; p = math.radians(pitch); c, s = math.cos(p), math.sin(p)
    y = sk.ankle_h * c + sk.ball_z * s; back = math.sqrt(sh * sh - (y - KNEE) ** 2); f = z - back - sk.ball_z - (sk.ankle_h * s - sk.ball_z * c)
    return dict(hips=(0, KNEE + th * .998 - o.y, z - o.z), plantL=(sk.foot_x, f, 0), plantR=(-sk.foot_x, f, 0), pitch=pitch, knee=0)


def loosen(a, t, d=.10):
    """From t on the legs go by their joints, not by where the feet stand: from just the pose they are in at t, so nothing jumps."""
    a.now = t; L, _, _, _ = a.solve(t)
    for s in 'LR':
        g, q, (x, y, z), (u, v, w) = SGN[s], L[NM[s] + 'Shin'], *(tuple(c / RAD for c in euler(L[NM[s] + b])) for b in ('Thigh', 'Foot')); k = math.degrees(2 * math.atan2(abs(q.x), abs(q.w)))       # (a knee may bend past 90)
        for u_ in (t - .2, t): a._set(u_, 'leg' + s, (-x, g * z, g * y, k)); a._set(u_, 'foot' + s, (u, g * v, g * w))
        a._set(t, 'fk' + s, 0); a._set(t + d, 'fk' + s, 1); a._set(t, 'toe' + s, 0); a._set(t + d, 'toe' + s, -56)


def near(p, a, b):
    """How far the points p are from the line a-b."""
    d = b - a; u = np.clip(((p - a) @ d) / max(d @ d, 1e-9), 0, 1); return np.linalg.norm(p - (a + u[..., None] * d), axis=-1)


HIS = [('Hips', 'Chest', .155), ('Chest', 'Neck', .125), ('Head', 'Head', .118), ('LeftThigh', 'LeftShin', .085), ('RightThigh', 'RightShin', .085)]
THEIRS = HIS[:2] + [('Head', 'Head', .150)] + HIS[3:] + [('LeftUpperArm', 'LeftForearm', .065), ('RightUpperArm', 'RightForearm', .050), ('LeftForearm', 'LeftHand', .040), ('RightForearm', 'RightHand', .040)]


def elbows(a, s, at, guide, fps=30, N=40):
    """Where an elbow goes while the hand goes its way: of all the ways round the line from shoulder to hand the cheapest over the whole clip (one that turns slowly, hangs down
    and out as an elbow does, bends no wrist too far and keeps the arm out of both men), near the poles the keys give. Returns the poles, frame by frame."""
    sk, sg, side = a.sk, SGN[s], NM[s]; n = round(a.dur * fps); ix = sk.idx; l1, l2 = sk.off[ix[side + 'Forearm']].length, sk.off[ix[side + 'Hand']].length; P_, C_, W_ = [], [], []; arr = lambda v: np.array(tuple(v))
    for i in range(n + 1):
        t = a.now = i / fps; L, h, _, v = a.solve(t); R, P = sk.fk(L, h, 21); A, H = arr(P[ix[side + 'UpperArm']]), arr(P[ix[side + 'Hand']]); ch = R[ix['Chest']]
        d = H - A; q = np.linalg.norm(d); d /= q; x = (l1 * l1 - l2 * l2 + q * q) / (2 * q); r = math.sqrt(max(1e-6, l1 * l1 - x * x)); u = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (0, 0, 1)); u /= np.linalg.norm(u); w = np.cross(d, u)
        g = np.linspace(0, 2 * math.pi, N, endpoint=False); p = np.cos(g)[:, None] * u + np.sin(g)[:, None] * w; want = arr(ch @ V((sg * guide(t)[0], *guide(t)[1:]))); want -= d * (want @ d); m = np.linalg.norm(want); want = want / max(m, 1e-6)
        if i in (0, n): p[0] = want; c = np.full(N, 1e6); c[0] = 0
        else:
            E = A + d * x + p * r; hang = arr((ch @ V((sg * .7, -.7, -.25))).normalized()); c = .5 * (1 - p @ hang) + .35 * min(1, m * 1.5) * (1 - p @ want); f = (H - E) / l2
            e, nn = arr(V(v['e' + s]).normalized()), arr(V(v['n' + s])); nn -= e * (nn @ e); nn /= np.linalg.norm(nn); bend = np.degrees(np.arccos(np.clip(f @ e, -1, 1))); c += np.clip((bend - 40) / 30, 0, None) ** 2 * 1.2
            hinge = np.cross(np.broadcast_to(d, p.shape), p); k = nn - f * (f @ nn)[:, None]; k /= np.maximum(np.linalg.norm(k, axis=1), 1e-6)[:, None]; tw = np.degrees(np.arccos(np.clip(-sg * (k * hinge).sum(1), -1, 1))); c += np.clip((tw - 75) / 30, 0, None) ** 2 * .6
            pts = np.stack([A + (E - A) * .75, E, E + (H - E) * .33, E + (H - E) * .66], 1); tj = lambda z: arr(at(z, t))
            for caps, J in ((HIS, lambda z: arr(P[ix[z]])), (THEIRS, tj)):
                for b0, b1, rr in caps:
                    q0, q1 = J(b0), J(b1); q1 = q1 + ((0, .09, 0) if b0 == b1 and J is not tj else 0); c += (np.clip(rr + .048 - near(pts, q0, q1), 0, None) * 45).sum(1) ** 1.3
        P_.append(p); C_.append(c); W_.append(ch)
    best, back = C_[0].copy(), []
    for i in range(1, n + 1):
        ang = np.arccos(np.clip(P_[i - 1] @ P_[i].T, -1, 1)); tot = best[:, None] + 14 * ang ** 2 + 60 * np.clip(ang - .35, 0, None); j = tot.argmin(0); back.append(j); best = tot[j, np.arange(N)] + C_[i]
    j = int(best.argmin()); way = [P_[n][j]]
    for i in range(n - 1, -1, -1): j = back[i][j]; way.append(P_[i][j])
    way = np.array(way[::-1]); ks = np.exp(-.5 * (np.arange(-6, 7) / 2.2) ** 2); ks /= ks.sum(); full = np.pad(way, ((6, 6), (0, 0)), 'edge'); sm = np.array([(full[i:i + 13] * ks[:, None]).sum(0) for i in range(n + 1)]); e = np.minimum(1, np.minimum(np.arange(n + 1), n - np.arange(n + 1)) / 5)[:, None]; sm = way * (1 - e) + sm * e
    tr = Smooth()
    for i in range(n + 1): v = (W_[i].inverted() @ V(sm[i])).normalized(); tr.add(i / fps, (sg * v.x, v.y, v.z))
    return tr


class Calvin:
    """Calvin's half: his body by the kit's controls, his hands by curves without corners, from the crouch (at START) and back to it (at `end`: x, z)."""
    def __init__(self, sk, name, dur, end, vic):
        a = self.a = Actor(sk, name, dur, fps=FPS); a.alive = .4; self.sk, self.dur, self.end = sk, dur, end; self.at, self.turn = vic
        a.key(0, **self.crouch((0, START))); L, h, _, _ = a.solve(0); R, P = sk.fk(L, h, 21)
        (rl, pl), (rr, pr) = ((R[sk.idx[n]], P[sk.idx[n]]) for n in ('LeftHand', 'RightHand')); elbow = lambda s: (P[sk.idx[s + 'Forearm']] - (P[sk.idx[s + 'UpperArm']] + P[sk.idx[s + 'Hand']]) / 2).normalized() * 1.2
        el, er = elbow('Left'), elbow('Right'); self.pl, self.pr = pl + rl @ V((0, -sk.palm, 0)), pr + rr @ V((0, -sk.palm, 0))
        self.L0, self.R0 = (rl @ V((0, -1, 0)), rl @ V((-1, 0, 0)), tuple(el)), (rr @ V((0, -TS, TC)), rr @ V((0, -TC, -TS)), (-er[0], er[1], er[2]))
        self.l, self.r = [Smooth() for _ in range(4)], [Smooth() for _ in range(4)]
        for t in (-.07, 0): self.left(t, self.pl, *self.L0); self.blade(t, self.pr, *self.R0)
        a.key(0, fR='loose'); a.key(.1, fR='grip')

    def crouch(self, at): x, z = at; return dict(hips=(x, .575, z - .05), plantL=(x + .13, z + .20, 8), plantR=(x - .13, z - .22, -14), **CROUCH)
    def left(self, t, p, e, n, pole):
        """The left hand: the middle of its palm, where its fingers point, where the palm looks, the elbow."""
        for tr, v in zip(self.l, (p, V(e).normalized(), V(n).normalized(), pole)): tr.add(t, tuple(v))
    def blade(self, t, p, b, g, pole):
        for tr, v in zip(self.r, (p, V(b).normalized(), V(g).normalized(), pole)): tr.add(t, tuple(v))
    def touch(self, t, p, b, g, s, pole, off=0.0):
        """The edge, s metres from the grip, lies on the point p (`off` clear of it)."""
        b = V(b).normalized(); g = V(g); g = (g - b * g.dot(b)).normalized(); self.blade(t, V(p) - b * s - g * (EDGE + off), b, g, pole)

    def cut(self, on, *keys):
        """The edge on (or near) a spot that moves: keys (t, blade, edge, metres from the grip, clear of it, elbow). Frame by frame and never past a key, so it stops at the skin."""
        tr = [Track() for _ in range(5)]
        for t, *v in keys: [x.add(t, y) for x, y in zip(tr, v)]
        t, end = keys[0][0], keys[-1][0]
        while t < end + .001: b, g, m, off, pole = (x.at(t) for x in tr); self.touch(t, on(t), b, g, m[0], tuple(pole), off[0]); t += 1 / 60

    def body(self):
        """Where he himself is: at(joint, t, offset) and turn(joint, t), once his body is keyed. (His hands are not in it.)"""
        a = self.a; keep = a.fps; a.fps = 30; hold = {c: a.tr[c].__class__ for c in SOFT}; soften(a); r = joints(self.sk, a.bake(), 30); a.fps = keep
        for c, k in hold.items(): a.tr[c].__class__ = k; a.tr[c]._m = None
        return r

    def rest(self, t, t2=None):
        """From t on he is in his crouch again."""
        a, d = self.a, V((self.end[0], 0, self.end[1] - START)); c = {k: v for k, v in self.crouch(self.end).items() if not k.startswith('plant')}
        a.key(t, clL=(0, 0), clR=(0, 0), **c); a.key(self.dur, clL=(0, 0), clR=(0, 0), **c)
        for u in (t2 or t, self.dur): self.left(u, self.pl + d, *self.L0); self.blade(u, self.pr + d, *self.R0)
        a.key(self.dur, fR='grip')

    def done(self, root, hold, low, feet, free, ball=(), **ev):
        a = self.a; soften(a)
        for s, ts in ball: a.tr['pitch' + s].k = [k for k in a.tr['pitch' + s].k if k[1][0] or not any(abs(k[0] - t) < .02 for t in ts)]    # (a step sets the foot flat before and after itself; not where he stays up on the ball of it)

        def hands(t, v):
            p, e, n, pole = (V(x.at(t)) for x in self.l); v['handL'], v['eL'], v['nL'], v['poleL'], v['ikL'], v['oriL'] = p, tuple(e), tuple(n), tuple(pole), [1], [1]
            p, B, G, pole = (V(x.at(t)) for x in self.r); B.normalize(); G = (G - B * G.dot(B)).normalized(); e = B * TS + G * TC; th = B * TC - G * TS
            v['handR'], v['eR'], v['nR'], v['poleR'], v['ikR'], v['oriR'] = p, tuple(e), tuple(th.cross(e)), tuple(pole), [1], [1]
        a.hook.append(hands); way = {s: elbows(a, s, self.at, tr[3].at) for s, tr in (('L', self.l), ('R', self.r))}
        a.hook.append(lambda t, v: v.update(poleL=way['L'].at(t), poleR=way['R'].at(t)))
        a.curve('rootz', [(t, z) for t, x, z in root]).curve('rootx', [(t, x) for t, x, z in root]).curve('hold', hold).curve('low', low)
        for t in feet: a.event(t, 'foot', s=.3)
        for n, t in ev.items(): a.event(t, n)
        a.event(free, 'free'); a.events.sort(key=lambda e: e['t']); return a

    def mouth(self, t0, t1, pole, then=None, dt=1 / 60):
        """The palm on the mouth, frame by frame. then: (from, to, spot, fingers, palm), and between those times it goes round to another place on the head."""
        t = t0; u0, u1, p, e, n = then or (9, 10, TOP, TOP, TOP)
        while t < t1 + .001:
            j = ss(t, u0, u1); q = lambda v, w: self.turn('Head', t) @ V(v).lerp(V(w), j); self.left(t, self.at('Head', t, TOP.lerp(V(p), j) + V((.050, 0, .012)) * (4 * j * (1 - j))), q((-.96, .16, -.10), e), q((.05, .05, -1), n), pole(t)); t += dt


def lin(*k):
    """A pole that goes along with time: keys (t, x, y, z)."""
    tr = Smooth(); [tr.add(x[0], x[1:]) for x in k]; return lambda t: tuple(tr.at(t))


# ---------------------------------------------------------------- B: the legs
class B:
    DUR, CUT, GRAB, HIT, DOWN, LET, FREE, END = 3.1, .37, .74, 1.04, 2.04, 2.16, 2.66, (-.86, -.82)
    KZ = .10                                         # where his knees come down

    @classmethod
    def victim(c, sk):
        a = standing(sk, 'STEALTH_Takedown_B_Victim', c.DUR, 'side', c.CUT); a.flop = (1.10, 1.60); K = kneel(sk, c.KZ); f = K['plantL'][1]; hy = K['hips'][1]
        # his calves are cut: the legs go from under him, straight down onto his knees
        a.key(.36, plantL=(sk.foot_x, 0, 0), plantR=(-sk.foot_x, 0, 0)); a.key(.48, hips=(0, .912, .03), hr=(3, 0, 0), lean=4, look=(-6, 4, 0), cl=(8, 4), armL=(24, 26, 0, 40), armR=(20, 28, 0, 36), f='splay', pitch=16)
        a.key(.61, hips=(0, .71, .075), hr=(4, 0, 0), lean=6, look=(-4, 6, 0), armL=(40, 30, 0, 54), armR=(34, 34, 0, 50), pitch=48, plantL=(sk.foot_x, f * .62, 0), plantR=(-sk.foot_x, f * .62, 0))
        a.key(c.GRAB, hr=(0, 0, 0), lean=2, look=(-6, 10, 0), clL=(9, 6), clR=(4, 4), armL=(50, 22, -6, 84), armR=(34, 32, 0, 60), f='claw', **K); loosen(a, c.GRAB)
        # held: the head pulled back and over to the left, one hand at the arm that holds him
        x, z = 0, K['hips'][2]
        a.key(.90, hips=(.005, hy, z - .012), hr=(-3, 3, 0), lean=-5, turn=4, look=(-20, 22, -10), armL=(62, 20, -8, 104), armR=(26, 24, 0, 60))
        a.key(c.HIT, hips=(.005, hy - .002, z - .012), hr=(-3, 3, 0), lean=-5, turn=4, look=(-20, 22, -12), armL=(62, 20, -8, 104), armR=(28, 26, 0, 58))
        a.key(1.14, hips=(.005, hy - .006, z - .012), hr=(-3, 3, -1), lean=-6, turn=2, look=(-22, 20, -8), cl=(10, 4), armL=(54, 24, -6, 92), armR=(20, 32, 0, 44), f='splay', toe=-50)
        # over on his right side, about his knees
        a.key(1.38, hips=(-.03, hy - .012, z), hr=(0, 2, 8), lean=-2, turn=0, look=(-14, 14, 6), cl=(3, 2), armL=(40, 12, 0, 70), armR=(30, 10, 0, 40), f='limp', lay=0, sink=0, leg=(6, 6, 0, 98), foot=(0, 0, 0), toe=-34)
        a.key(1.64, hips=(-.16, .425, z), hr=(2, 0, 32), lean=4, bend=0, look=(-4, 8, 36), cl=(0, 0), armL=(34, 4, 0, 54), armR=(52, 4, 0, 40), leg=(14, 6, 0, 90), foot=(20, 0, 0), toe=-8)
        a.key(1.88, hips=(-.315, .265, z), hr=(2, 0, 66), lean=8, look=(0, 6, 70), armL=(40, -2, 0, 46), armR=(76, 2, 0, 44), leg=(20, 4, 0, 84), foot=(36, 0, 0), toe=0)
        a.key(c.DOWN, hips=(-.36, .165, z), hr=(0, 0, 86), lean=10, look=(4, 4, 92), sink=.3, armL=(46, -4, 0, 40), armR=(88, 2, 0, 46), leg=(24, 2, 0, 80), foot=(40, 0, 0))
        a.key(2.4, hips=(-.36, .16, z), hr=(0, 8, 88), look=(8, 14, 94), sink=.6, armL=(50, -6, 0, 34), armR=(90, 2, 0, 50), legL=(34, 0, 0, 78), legR=(22, 2, 0, 70)); a.key(c.DUR, look=(9, 16, 94))
        soften(a, SOFT[1:]); a.event(c.HIT, 'hit').event(c.DOWN, 'land', s=.2).event(2.5, 'lie'); return a

    @classmethod
    def killer(c, sk, vic):
        k = Calvin(sk, 'STEALTH_Takedown_B', c.DUR, c.END, vic); a, at = k.a, k.at
        # in low, the left foot out beside him; up behind him as he goes down; then back round his feet and along to the right with him
        a.step('L', .02, .20, .34, -.56, 10, lift=.05, heel=24, strike=2); a.step('R', .18, .36, -.26, -.94, -22, lift=.05, heel=26, strike=20)
        a.key(.18, hips=(.02, .55, -.96), hr=(20, -6, 0), lean=32, turn=4, look=(4, 0, 0), pitchR=26)
        a.key(c.CUT - .02, hips=(-.04, .50, -.78), hr=(28, 4, 0), lean=46, turn=12, look=(2, 0, 0), kneeL=14, clR=(0, 14), pitchR=30); a.key(.455, hips=(-.13, .515, -.74), hr=(27, -8, -4), lean=42, bend=8, turn=-14, look=(-4, 0, 0), clR=(0, 6)); a.key(.35, bend=0)
        a.key(c.GRAB, hips=(-.02, .73, -.535), hr=(12, -6, 0), lean=17, bend=0, turn=-10, look=(12, 4, 0), clL=(4, 16), clR=(4, 0), pitchR=22)
        a.key(.90, hips=(-.03, .775, -.555), hr=(10, -10, 0), lean=12, turn=-16, look=(16, 6, 0), clR=(12, 0), pitchR=20)
        a.key(c.HIT, hips=(-.03, .755, -.545), hr=(9, -6, 0), lean=12, turn=-7, look=(20, 4, 0), clR=(4, 12), pitchR=24); a.key(1.20, hips=(-.06, .76, -.555), hr=(11, -8, 0), lean=16, turn=-15, look=(18, 4, 0), clR=(4, -4), pitchR=18)
        a.step('L', 1.18, 1.38, -.02, -.86, 6, lift=.06, heel=18, strike=8); a.step('R', 1.34, 1.54, -.74, -.62, -14, lift=.05, heel=22, strike=6); a.step('L', 1.52, 1.72, -.46, -.82, 4, lift=.05, heel=20, strike=10); a.step('R', 1.70, 1.89, -1.10, -.56, -14, lift=.05, heel=16, strike=6); a.step('L', 1.88, 2.06, -.74, -.76, 6, lift=.04, heel=22, strike=12)
        a.key(1.40, hips=(-.22, .73, -.575), hr=(12, -6, 0), lean=20, turn=-10, look=(22, 0, 0), clL=(4, 18)); a.key(1.64, hips=(-.50, .63, -.60), hr=(17, -6, 0), lean=32, turn=-10, look=(30, -4, 0), clL=(2, 18))
        a.key(1.88, hips=(-.79, .50, -.62), hr=(24, -4, 0), lean=43, turn=-8, look=(38, -4, 0)); a.key(c.DOWN + .02, hips=(-.89, .455, -.60), hr=(26, -4, 0), lean=49, turn=-8, look=(42, -4, 0), pitchL=20, clL=(0, 18)); a.key(c.LET, hips=(-.90, .46, -.605), hr=(26, -5, 0), lean=47, turn=-6, look=(40, -4, 0))
        ex, ez = c.END; a.step('R', 2.20, 2.44, ex - .13, ez - .22, -14, lift=.04, heel=20, strike=30); a.step('L', 2.42, 2.62, ex + .13, ez + .20, 8, lift=.04, heel=20, strike=6)
        a.key(2.48, hips=(ex, .55, ez + .04), hr=(18, -12, 0), lean=28, turn=4, look=(16, 0, 0)); k.rest(2.78, 2.80); me, _ = k.body()
        # the blade: round low from the right, across both calves and drawn out; up over the shoulder, down beside the neck, back out of it
        r, l = (at(n + 'Shin', c.CUT - .02, (0, -.17, -.083)) for n in ('Right', 'Left')); X = l - r; X.y = 0; X.z -= .022; Q = (0, 0, 1)
        k.blade(.16, (-.45, .50, -.82), (.35, -.05, .94), (-.3, -.9, -.1), (.7, -1, -.4)); k.blade(.27, (-.39, .37, -.52), (.98, .0, .20), (-.20, -.05, .98), (.8, -.8, -.4))
        k.cut(lambda t: r + V((0, 0, min(0, at('RightShin', t, (0, -.17, -.083)).z - r.z))), (.32, X, Q, .10, .055, (.9, -.7, -.3)), (.355, X, Q, .15, .014, (.9, -.7, -.3)), (.39, X, Q, .26, .016, (.9, -.7, -.3)), (.42, X, Q, .39, .030, (.9, -.7, -.4)), (.455, X, Q, .52, .100, (.9, -.7, -.4)))
        k.blade(.58, (-.62, .66, -.70), (.02, .40, .92), (-.2, -.6, .6), (.9, -.7, -.4)); k.blade(.72, me('Chest', .72, (-.40, .02, .06)), (-.15, .86, .48), (.2, -.4, .85), (1, -.5, -.3)); k.blade(.88, me('Chest', .88, (-.33, .26, .08)), (.10, .90, .30), (.40, -.30, .85), (1, .0, -.1))
        N = lambda t: at('Neck', t) + V((-.070, .034, .006)); b, g = (.50, -.10, .86), (.80, -.34, -.30)
        k.cut(N, (.97, (.40, .25, .88), (.75, -.62, .1), .24, .11, (1, 0, -.1)), (1.01, (.47, .02, .88), (.80, -.45, -.2), .26, .030, (1, -.1, -.2)), (c.HIT, b, g, .27, .003, (1, -.1, -.2)), (1.10, b, g, .31, .004, (1, -.1, -.3)), (1.18, b, g, .43, .018, (1, -.1, -.6)))
        k.blade(1.32, me('Chest', 1.32, (-.42, -.08, .06)), (-.10, .10, .97), (.3, -.9, .2), (1, -.3, -.7)); k.blade(1.60, me('Chest', 1.60, (-.40, -.10, .10)), (-.62, .20, .76), (.1, -.95, .3), (1, -.5, -.5)); k.blade(1.9, me('Chest', 1.9, (-.38, .02, .14)), (-.86, .15, .48), (.1, -.95, .2), (1, -.6, -.3)); k.blade(c.LET, me('Chest', c.LET, (-.38, .02, .14)), (-.70, .05, .70), (0, -1, 0), (1, -.6, -.3))
        k.blade(2.48, me('Chest', 2.48, (-.32, -.28, .16)), (-.10, .15, .97), (0, -1, .1), (1, -.6, -.3))
        # the left hand: low beside him, then up round his shoulder and onto the mouth
        k.left(.18, (.26, .86, -.52), (.0, .0, 1), (-.6, -.8, 0), (1, -.4, -.2)); k.left(.40, (.34, .98, -.30), (0, .4, .9), (-.95, -.2, .1), (1, -.3, -.2)); k.left(.59, (.28, 1.29, .075), (-.35, .30, .88), (-.80, 0, -.60), (1, .2, -.1))
        k.mouth(c.GRAB, c.LET, lin((.7, 1, .3, 0), (1.1, 1, .2, -.1), (1.5, 1, .4, 0), (2.02, 1, .5, .1), (2.2, 1, .4, .1)), then=(1.30, 1.72, (.113, .045, .052), (-.28, .10, .95), (-.95, 0, -.30)))
        k.left(c.LET + .16, at('Head', c.LET + .16, (.22, .06, .04)) + V((.03, 0, -.14)), (-.1, -.3, .95), (-.1, -1, -.1), (1, .2, .1)); k.left(2.54, (ex + .19, .82, ez + .50), (-.2, -.1, 1), (-.7, -.7, 0), (1, -.2, 0))
        a.key(0, fL='loose'); a.key(.2, fL='open'); a.key(c.GRAB - .08, fL='open'); a.key(c.GRAB + .04, fL=HAND); a.key(c.LET, fL=HAND); a.key(2.44, fL='relax'); a.key(2.78, fL='loose')
        return k.done([(0, 0, START), (.18, .02, -.94), (c.CUT, -.04, -.78), (c.GRAB, -.02, -.55), (1.20, -.05, -.56), (1.64, -.50, -.62), (c.DOWN, -.88, -.62), (2.48, ex, ez + .04), (2.78, *c.END), (c.DUR, *c.END)],
                      [(0, 0), (.46, 0), (c.GRAB, 1), (c.LET, 1), (2.52, 0), (c.DUR, 0)], [(0, 1), (.40, 1), (.90, .35), (1.3, .4), (1.9, 1), (c.DUR, 1)], (.20, .36, 1.38, 1.54, 1.72, 1.89, 2.44), c.FREE,
                      ball=(('R', (.10, .414, 1.26)), ('L', (1.774, 2.114, 2.32))), slash=c.CUT, grab=c.GRAB, hit=c.HIT, down=c.DOWN, release=c.LET)


# ---------------------------------------------------------------- C: the pull
class C:
    DUR, GRAB, DOWN, SET, HIT, OUT, LET, FREE, END = 3.1, .38, 1.10, 1.36, 1.48, 1.64, 2.26, 2.68, (0, -2.02)
    S = -.40                                         # (he comes to lie this much further back than in the first)

    @classmethod
    def victim(c, sk):
        a = standing(sk, 'STEALTH_Takedown_C_Victim', c.DUR, 'back', c.GRAB - .02); z = -.20 + c.S
        a.key(.48, hips=(.005, .935, -.045), hr=(-4, 3, 0), lean=-6, look=(-16, 14, 3), cl=(9, 6), armL=(44, 28, 0, 70), armR=(40, 34, 0, 56), f='splay', pitchL=-10, pitchR=-6)
        a.key(.62, hips=(.01, .86, -.19), hr=(-17, 3, 0), lean=-4, look=(-28, 16, 4), armL=(62, 24, -6, 98), armR=(58, 40, 0, 44), f='claw', pitchL=-22, pitchR=-16, knee=10)
        a.key(.80, hips=(.01, .62, -.41), hr=(-36, 2, 0), lean=4, look=(-44, 12, 4), armL=(66, 22, -8, 100), armR=(60, 44, 0, 30), pitchL=-12, pitchR=-10)
        a.key(.96, hips=(.01, .30, -.55), hr=(-58, 2, 0), lean=8, look=(-62, 10, 3), armL=(64, 22, -8, 96), armR=(38, 52, 0, 30), sink=0, pitch=0)
        a.key(c.DOWN, hips=(.01, .135, z), hr=(-82, 2, 0), lean=4, look=(-80, 8, 3), armL=(60, 22, -8, 92), armR=(24, 46, 0, 46), lay=0, plantL=(.14, -.06, 8), plantR=(-.13, .02, -8), knee=12)
        # on his back: both hands at the arm, the heels push at the ground
        a.key(1.24, hips=(.012, .150, z), hr=(-80, 4, 0), lean=0, look=(-84, 12, 0), armL=(68, 23, -8, 88), armR=(52, 26, 0, 88), pitchL=16); a.key(c.HIT, hips=(.01, .140, z), hr=(-82, 0, 0), look=(-86, 10, 0), armL=(63, 28, -8, 76), armR=(46, 32, 0, 70), pitchL=4, pitchR=14)
        a.key(1.60, hips=(.01, .165, z), hr=(-79, 0, 0), lean=-4, look=(-88, 8, 0), cl=(8, 0), armL=(56, 26, -4, 74), armR=(30, 38, 0, 50), f='splay', pitch=10)
        a.key(1.62, plantL=(.15, -.06, 8), plantR=(-.14, .02, -8)); a.key(1.92, plantL=(.18, .24, 16), plantR=(-.15, .06, -12), pitchL=-8, pitchR=0)
        a.key(1.90, hips=(.01, .132, z), hr=(-87, 0, 0), lean=0, look=(-86, 10, 0), cl=(0, 0), armL=(26, 28, 0, 40), armR=(10, 36, 0, 34), f='limp', lay=0, sink=.4, fk=0, legL=(22, 10, 0, 34), legR=(38, 9, 0, 66), foot=(20, 0, 0))
        a.key(2.24, look=(-84, 12, 0), sink=.6, armL=(4, 34, 0, 26), armR=(0, 38, 0, 30), fk=1, legL=(4, 12, 6, 8), legR=(26, 11, 8, 50), foot=(28, 6, 0)); a.key(2.6, hips=(.01, .130, z), look=(-82, 26, 0), armL=(0, 36, 0, 24), armR=(0, 40, 0, 28), legR=(16, 14, 12, 32)); a.key(c.DUR, legR=(15, 15, 14, 31))
        soften(a); a.tr['lay'].add(1.7, 0); a.tr['lay'].add(2.35, 1); a.event(c.DOWN, 'land', s=.35).event(c.HIT, 'hit').event(2.4, 'lie'); return a

    @classmethod
    def killer(c, sk, vic):
        k = Calvin(sk, 'STEALTH_Takedown_C', c.DUR, c.END, vic); a, at, S = k.a, k.at, c.S
        a.step('R', .02, .20, -.22, -.78, -22, lift=.06, heel=26, strike=4); a.step('L', .18, .36, .20, -.40, 4, lift=.05, heel=24, strike=2)
        a.key(.18, hips=(0, .69, -.84), hr=(13, -6, 0), lean=18, turn=2, look=(-4, 0, 0)); a.key(c.GRAB, hips=(-.01, .868, -.51), hr=(4, 0, 0), lean=5, turn=-8, look=(2, 0, 0), knee=8, clL=(14, 14), pitchR=26)
        # his weight goes back, and the man with it: three steps, lower with each, down on the right knee behind his head
        a.step('L', .46, .66, .25, -1.02, 10, lift=.05, heel=16, strike=12); a.step('R', .64, .86, -.27, -1.66, -22, lift=.05, heel=16, strike=16); a.step('L', .86, 1.08, .27, -1.58, 12, lift=.05, heel=14, strike=10)
        a.key(.52, hips=(-.02, .81, -.62), hr=(-6, 0, 0), lean=2, turn=-16, look=(8, 0, 8), clL=(6, 20)); a.key(.66, hips=(-.03, .77, -.94), hr=(-6, -2, 0), lean=6, turn=-16, look=(14, 0, 8), clL=(4, 20))
        a.key(.84, hips=(.0, .67, -1.44), hr=(2, -4, 0), lean=14, turn=-12, look=(26, 0, 4)); a.key(.97, hips=(.02, .56, -1.66), hr=(14, -4, 0), lean=30, turn=-10, look=(34, 0, 0)); a.key(c.DOWN, hips=(.04, .47, -1.36 + S), hr=(26, -4, 0), lean=44, turn=-6, look=(40, 0, 0), pitchR=34, clL=(0, 16))
        a.key(c.SET, hips=(.0, .46, -1.36 + S), hr=(27, 0, 0), lean=48, turn=6, look=(44, 0, 0), clR=(0, 14)); a.key(c.HIT, hips=(.0, .455, -1.355 + S), hr=(28, 0, 0), lean=49, turn=6, look=(44, 0, 0)); a.key(c.OUT, hips=(.02, .46, -1.37 + S), hr=(27, -4, 0), lean=46, turn=-8, look=(42, 0, 0), clR=(0, 0))
        a.key(c.LET, hips=(.02, .475, -1.41 + S), hr=(27, -6, 0), lean=44, turn=-8, look=(40, 0, 0))
        ez = c.END[1]; a.step('R', 2.30, 2.52, -.13, ez - .22, -14, lift=.03, heel=30, strike=30); a.step('L', 2.46, 2.66, .13, ez + .20, 8, lift=.03, heel=12, strike=6)
        a.key(2.54, hips=(0, .55, ez + .03), hr=(17, -10, 0), lean=26, turn=5, look=(14, 0, 0)); k.rest(2.80, 2.82)
        # the left hand, as in the first: wide round his shoulder onto the mouth
        k.left(.12, (.29, .92, -.68), (.05, .3, 1), (-1, 0, .1), (1, 0, 0)); k.left(.22, (.36, 1.34, -.28), (0, .6, .8), (-1, 0, 0), (1, .4, 0)); k.left(.31, (.30, 1.58, .06), (-.55, .45, .55), (-.75, 0, -.65), (1, .6, 0))
        k.mouth(c.GRAB, c.LET, lin((.38, 1, 1, 0), (.55, 1, .7, 0), (.8, 1, .1, 0), (1.1, 1, .3, -.2), (2.3, 1, .3, -.2)), then=(.60, 1.05, (.017, .043, .128), (-.90, .17, .11), (-.15, .05, -.95)))
        k.left(c.LET + .07, at('Head', c.LET + .07, V((.02, .045, .17))), (-.8, -.05, .4), (.05, -1, .1), (1, .3, -.1)); k.left(c.LET + .17, at('Head', c.LET + .17, V((.05, .06, .30))), (-.6, -.1, .7), (0, -1, .1), (1, .2, -.1)); k.left(c.LET + .32, (.19, .78, ez + .52), (-.2, .1, 1), (-.7, -.7, 0), (1, -.2, 0))
        a.key(0, fL='loose'); a.key(.2, fL='open'); a.key(c.GRAB - .08, fL='open'); a.key(c.GRAB + .04, fL=HAND); a.key(c.LET, fL=HAND); a.key(2.54, fL='relax'); a.key(2.80, fL='loose')
        # the machete stays out of it, wide on the right, until he is down; then over, onto the throat, and drawn out to the right
        k.blade(.20, (-.46, .84, -.76), (-.42, .40, .80), (-.1, -.85, .45), (.5, -1, -.6)); k.blade(c.GRAB, (-.60, .98, -.66), (-.66, .32, .68), (.1, -.9, .4), (.8, -.8, -.6)); me, _ = k.body(); k.blade(.66, me('Chest', .66, (-.42, -.18, .02)), (-.70, .40, .58), (.2, -.85, .5), (.8, -.8, -.6))
        k.blade(.92, me('Chest', .92, (-.40, -.10, .08)), (-.52, .62, .58), (.3, -.65, .7), (.9, -.7, -.5)); k.blade(1.10, me('Chest', 1.10, (-.42, .08, .18)), (.10, .78, .62), (.40, -.55, .72), (1, -.3, -.3))
        T = lambda t: at('Neck', t, V((-.012, .042, .067))); b, g = (.97, .10, .20), (.05, -.97, .20)
        k.cut(T, (1.28, (.95, .10, .25), g, .50, .055, (1, .1, -.2)), (1.39, b, g, .22, .008, (1, .1, -.1)), (c.HIT, b, g, .25, .002, (1, .1, -.1)), (1.56, b, g, .38, .003, (1, 0, -.3)), (c.OUT, b, g, .50, .025, (1, -.1, -.5)))
        k.blade(1.84, (-.66, .56, -1.52), (.30, .10, .95), (.1, -1, .1), (1, -.4, -.4)); k.blade(c.LET, (-.50, .56, -1.70), (-.35, 0, .93), (0, -1, 0), (.9, -.5, -.4))
        return k.done([(0, 0, START), (.18, 0, -.80), (c.GRAB, 0, -.48), (.52, 0, -.62), (.84, 0, -1.36), (c.DOWN, 0, -1.74), (c.LET, 0, -1.80), (2.54, 0, ez + .02), (2.80, 0, ez), (c.DUR, 0, ez)],
                      [(0, 0), (.14, 0), (c.GRAB, 1), (c.LET, 1), (2.62, 0), (c.DUR, 0)], [(0, 1), (c.GRAB, .12), (.55, .15), (c.DOWN, 1), (c.DUR, 1)], (.20, .36, .66, .86, 1.08), c.FREE,
                      ball=(('R', (-.07, .26, .94, 2.18, 2.59)),), grab=c.GRAB, hit=c.HIT, down=c.DOWN, release=c.LET)


# ---------------------------------------------------------------- D: the blow
class D:
    DUR, GRAB, HIT, KNEES, DOWN, LET, FREE, END = 3.0, .42, .62, 1.08, 1.86, 1.96, 2.50, (-.84, .72)
    KZ = .33                                         # where his knees come down

    @classmethod
    def fold(c, sk, p, th, up=0.0, y=0.0):
        """He goes over his knees: the trunk pitched by p, the thighs by th, the shins `up` off the ground (degrees)."""
        l, o = sk.off[sk.idx['LeftShin']].length, sk.off[sk.idx['LeftThigh']]; r, q = math.radians(th), math.radians(p)
        return dict(hips=(0, KNEE + l * math.cos(r) - o.y * math.cos(q) + y, c.KZ + l * math.sin(r) - o.y * math.sin(q)), hr=(p, 0, 0), leg=(p - th, 5, 0, 90 - th + up))

    @classmethod
    def victim(c, sk):
        a = standing(sk, 'STEALTH_Takedown_D_Victim', c.DUR, 'front', c.GRAB); a.flop = (1.12, 1.56); f = lambda *q, **w: c.fold(sk, *q, **w); K = kneel(sk, c.KZ); z = K['plantL'][1]; x = sk.foot_x
        a.key(.54, hips=(0, .943, -.008), look=(-3, 10, 0), cl=(6, 0), armL=(4, 12, 0, 22), armR=(4, 12, 0, 22)); a.key(c.HIT, hips=(0, .941, -.008), hr=(0, 0, 0), lean=0, look=(-3, 12, -2), cl=(8, 0), armL=(8, 14, 0, 28), armR=(6, 14, 0, 26), f='open', pitch=0, plantL=(x, 0, 0), plantR=(-x, 0, 0))
        # struck: a jolt through him, then there is nothing in him that would hold him up
        a.key(.72, hips=(.010, .915, .020), hr=(3, 2, -1), lean=4, look=(4, 10, -9), clL=(4, 0), clR=(10, 0), armL=(2, 22, 0, 40), armR=(-4, 24, 0, 44), f='splay', pitch=14)
        a.key(.90, hips=(.006, .72, .17), hr=(7, 1, 0), lean=10, look=(28, 6, -8), cl=(2, 0), armL=(6, 12, 0, 26), armR=(4, 12, 0, 26), f='limp', lay=0, sink=0, pitch=46, plantL=(x, z * .55, 0), plantR=(-x, z * .55, 0))
        a.key(c.KNEES, hr=(8, 0, 0), lean=14, look=(46, 4, -6), armL=(10, 8, 0, 14), armR=(8, 8, 0, 14), **K); loosen(a, c.KNEES)
        a.key(1.36, lean=16, look=(64, 4, -5), armL=(36, 10, 0, 12), armR=(38, 8, 0, 14), foot=(4, 0, 0), toe=-36, **f(30, 20, 9)); a.key(1.62, lean=12, look=(80, 6, -4), armL=(78, 18, 0, 30), armR=(84, 12, 0, 24), foot=(34, 0, 0), toe=-8, **f(60, 52, 3))
        a.key(c.DOWN, lean=2, look=(84, 34, 0), armL=(112, 34, 0, 60), armR=(124, 20, 0, 46), sink=.3, foot=(30, 0, 0), toe=0, **f(86, 86, 0, .05)); u = f(88, 88, 0, .05); u.pop('leg')
        a.key(2.2, lean=0, look=(86, 52, 0), armL=(116, 38, 0, 64), armR=(130, 22, 0, 50), sink=.7, legL=(0, 9, 0, 4), legR=(2, 7, 0, 8), foot=(26, 0, 0), **u); a.key(c.DUR, look=(86, 54, 0))
        a.tr['lay'].add(c.DOWN - .05, 0); a.tr['lay'].add(2.3, 1); soften(a, SOFT[1:]); a.event(c.HIT, 'hit').event(c.DOWN, 'land', s=.2).event(2.3, 'lie'); return a

    @classmethod
    def killer(c, sk, vic):
        k = Calvin(sk, 'STEALTH_Takedown_D', c.DUR, c.END, vic); a, at = k.a, k.at
        a.step('R', .02, .22, -.24, -.80, -28, lift=.06, heel=26, strike=4); a.step('L', .20, .42, .15, -.46, 4, lift=.05, heel=24, strike=2)
        a.key(.20, hips=(-.02, .70, -.84), hr=(12, -14, 0), lean=14, turn=-10, look=(-4, 0, 0)); a.key(.38, hips=(-.04, .865, -.62), hr=(2, -16, 0), lean=0, turn=-16, look=(4, 0, 0), knee=12, clL=(6, 14), clR=(14, -6), pitchR=18)
        a.key(.50, hips=(-.04, .87, -.58), hr=(2, -10, 0), lean=1, turn=-10, look=(6, 0, 0), clR=(16, 4)); a.key(c.HIT, hips=(-.05, .82, -.54), hr=(8, 6, 0), lean=12, turn=10, look=(12, 0, 0), clR=(6, 14), pitchR=30); a.key(.78, hips=(-.08, .81, -.54), hr=(8, 0, 0), lean=12, turn=-6, look=(16, 6, 0), clR=(2, 0))
        # with him, past his feet and along his right side, a fist in his collar
        a.step('R', .78, 1.00, -.48, -.26, -10, lift=.05, heel=22, strike=6); a.step('L', .98, 1.20, -.40, -.48, 6, lift=.06, heel=22, strike=8); a.step('R', 1.18, 1.42, -.66, .38, -8, lift=.06, heel=20, strike=6)
        a.step('L', 1.40, 1.62, -.56, .20, 8, lift=.05, heel=22, strike=10); a.step('R', 1.60, 1.82, -.78, .90, -8, lift=.05, heel=18, strike=6); a.step('L', 1.80, 1.98, -.60, .52, 10, lift=.04, heel=24, strike=20)
        a.key(.98, hips=(-.22, .80, -.36), hr=(8, 0, 0), lean=16, turn=0, look=(22, 14, 0)); a.key(1.18, hips=(-.36, .75, -.12), hr=(12, 6, 0), lean=22, turn=4, look=(28, 20, 0), clL=(2, 18))
        a.key(1.40, hips=(-.50, .68, .20), hr=(18, 10, 0), lean=30, turn=6, look=(36, 24, 0)); a.key(1.62, hips=(-.59, .58, .52), hr=(22, 12, 0), lean=40, turn=8, look=(44, 26, 0)); a.key(c.DOWN + .02, hips=(-.65, .47, .76), hr=(26, 12, 0), lean=50, turn=8, look=(50, 26, 0), pitchL=30, clL=(0, 18)); a.key(c.LET, hips=(-.66, .47, .765), hr=(26, 10, 0), lean=48, turn=8, look=(48, 22, 0))
        ex, ez = c.END; a.step('R', 2.02, 2.26, ex - .13, ez - .22, -14, lift=.04, heel=20, strike=30); a.step('L', 2.24, 2.46, ex + .13, ez + .20, 8, lift=.04, heel=24, strike=6)
        a.key(2.30, hips=(ex + .06, .54, ez + .0), hr=(18, -6, 0), lean=30, turn=6, look=(20, 6, 0)); k.rest(2.68, 2.70); me, _ = k.body()
        # the machete: back over the right shoulder, over and down into the right side of the neck, out of it backwards
        k.blade(.18, (-.46, .98, -.80), (-.30, .72, .62), (.0, -.6, .8), (.7, -1, -.3)); k.blade(.34, (-.42, 1.50, -.86), (-.10, .72, -.68), (.15, .70, .70), (1, -.2, 0)); k.blade(.46, (-.38, 1.74, -.74), (-.05, .55, -.83), (.25, .80, .53), (1, .3, .1)); k.blade(.55, (-.34, 1.80, -.52), (.05, .97, .20), (.40, -.18, .90), (1, .3, .2))
        N = lambda t: at('Neck', t) + V((-.090, .024, -.010)); b, g = (.08, -.20, .97), (.80, -.60, -.1)
        k.cut(N, (.585, (.10, .30, .95), (.80, -.60, .05), .28, .11, (1, .1, .1)), (.605, (.09, .0, .99), (.80, -.60, .0), .285, .036, (1, 0, .1)), (c.HIT, b, g, .29, .009, (1, -.1, .1)), (.64, b, g, .30, .020, (1, -.15, 0)), (.66, b, g, .315, .030, (1, -.2, 0)), (.76, (.36, -.10, .93), g, .42, .055, (1, -.3, -.4)))
        for t, o, b, g in ((.94, (-.42, -.02, .06), (-.35, .20, .91), (.2, -.9, .3)), (1.24, (-.42, -.10, .10), (-.62, .34, .70), (.2, -.85, .5)), (1.56, (-.40, -.06, .12), (-.72, .36, .60), (.2, -.85, .5)), (c.DOWN, (-.38, .02, .14), (-.72, .24, .64), (.1, -.93, .4)), (2.24, (-.33, -.20, .14), (-.25, .18, .95), (0, -.95, .25))): k.blade(t, me('Chest', t, o), b, g, (1, -.6, -.4))
        # the left hand: a fist in the collar at the nape, and with it all the way down
        P = lambda t: at('Neck', t, V((.020, .0, -.157)).lerp(V((-.010, -.050, -.162)), ss(t, .9, 1.4))); q = lambda t, v: k.turn('Chest', t) @ V(v)
        k.left(.16, (.27, .92, -.72), (.05, .4, .9), (-1, 0, .1), (1, -.3, 0)); k.left(.30, (.18, 1.34, -.46), (-.05, .5, .85), (-.6, -.7, .3), (1, 0, 0)); t = c.GRAB; pole = lin((.42, 1, -.4, 0), (1.1, 1, 0, 0), (1.86, 1, .2, .1), (2, 1, .2, .1))
        while t < c.LET + .001: j = ss(t, .8, 1.5); k.left(t, P(t), q(t, V((-.15, .45, .88)).lerp(V((.55, .30, .78)), j)), q(t, V((-.30, -.80, .52)).lerp(V((.10, -.75, .65)), j)), pole(t)); t += 1 / 60
        k.left(c.LET + .14, P(c.LET + .14) + V((-.06, .16, -.04)), (.3, -.2, .9), (-.1, -1, 0), (1, .1, 0)); k.left(2.42, (ex + .19, .82, ez + .50), (-.2, -.1, 1), (-.7, -.7, 0), (1, -.2, 0))
        a.key(0, fL='loose'); a.key(.2, fL='open'); a.key(c.GRAB - .06, fL='open'); a.key(c.GRAB + .06, fL='hook'); a.key(c.LET, fL='hook'); a.key(c.LET + .12, fL='open'); a.key(2.3, fL='relax'); a.key(2.68, fL='loose')
        return k.done([(0, 0, START), (.20, -.02, -.82), (c.GRAB, -.04, -.59), (.78, -.08, -.50), (.98, -.22, -.34), (1.40, -.50, .20), (1.62, -.59, .50), (c.DOWN, -.65, .74), (2.30, ex + .05, ez), (2.68, *c.END), (c.DUR, *c.END)],
                      [(0, 0), (.16, 0), (c.GRAB, 1), (c.LET, 1), (2.36, 0), (c.DUR, 0)], [(0, 1), (c.GRAB, .1), (.9, .15), (1.8, 1), (c.DUR, 1)], (.22, .42, 1.00, 1.20, 1.42, 1.62, 1.82), c.FREE,
                      ball=(('R', (.30, .70)), ('L', (2.02, 2.14))), grab=c.GRAB, hit=c.HIT, down=c.DOWN, release=c.LET)


def build(cal, ppl):
    out = []
    for c in (B, C, D): v = c.victim(ppl); out += [v, c.killer(cal, joints(ppl, v.bake(), FPS))]
    return out
