"""The silent kill with the machete, two men on one clock (src/takedown.js plays it): Calvin comes up out of his crouch behind a man who has not seen him, shuts his mouth with
the left hand and pulls the head back, lays the edge against the right side of the throat and draws the blade back past his own shoulder, then goes down with the man, lays him
on the ground and is in his crouch again, behind the head. Frame: the ground under the standing man, who looks along +z; x to the left.
The blade is laid on the skin, never through it: in the cut its edge line touches the neck (NECK: where, about the neck's joint), and only slides along itself."""
import math
from mathutils import Quaternion, Vector
from kit import _shape, Actor, Track, SGN, clamp, lerp, ss
from skel import E
from clips_blade import Smooth, TS, TC

FPS = 60
DUR = 3.2                                            # both clips
GRAB, SET, HIT, OUT, DOWN, LET, FREE = .40, .80, .92, 1.10, 2.28, 2.42, 2.86      # the hand shuts the mouth; the edge lies on the throat; it bites; it is clear; he lies; the hand lets go; Calvin may move
START, END = -1.12, -1.62                             # where Calvin stands (his crouch's own spot) when it begins and when it is over
HAND = _shape((-.30, -.04, -.02), (.13, .22, .14), (.14, .24, .15), (.17, .27, .17), (.20, .31, .19))                         # (the hand that shuts a mouth)
CROUCH = dict(hr=(14, -14, 0), lean=20, turn=8, look=(0, 0, 0), pitchR=34, pitchL=0, kneeL=10, kneeR=12, armL=(44, 12, -10, 62), armR=(26, 14, -10, 62), f='loose')     # (clips_move.py crouch)
SOFT = ['hips', 'hr', 'lean', 'bend', 'turn', 'look']


def soften(a, names=SOFT):
    for c in names: a.tr[c].__class__ = Smooth


def joints(sk, baked, fps):
    """Where a joint of a baked actor is, and how it is turned, as functions of time: at(name, t, offset in the bone's own frame), turn(name, t)."""
    B = [sk.fk(f['q'], f['hips'], 21) for f in baked]

    def ix(t): x = clamp(t * fps, 0, len(B) - 1); i = min(int(x), len(B) - 2); return i, x - i
    def turn(n, t): i, u = ix(t); j = sk.idx[n]; return B[i][0][j].slerp(B[i + 1][0][j], u)
    def at(n, t, off=(0, 0, 0)): i, u = ix(t); j = sk.idx[n]; return B[i][1][j].lerp(B[i + 1][1][j], u) + turn(n, t) @ Vector(off)
    return at, turn


def victim(sk):
    """He stands there; a hand shuts his mouth. He grabs at the arm, goes stiff, his knees give, and he is let down on his back."""
    a = Actor(sk, 'STEALTH_Takedown_Victim', DUR, fps=FPS); a.alive = .5
    arm = dict(armL=(-2, 5, 0, 10), armR=(-2, 5, 0, 10))
    a.key(0, hips=(0, .945, 0), look=(2, 0, 0), knee=6, **arm)
    a.key(GRAB - .03, hips=(0, .945, 0), look=(1, 2, 0), lean=0, hr=(0, 0, 0), turn=0, bend=0, cl=(0, 0), f='relax', lay=0, sink=0, **arm)
    # taken: the head goes back, the shoulders come up, the hands fly to the arm
    a.key(.52, hips=(.005, .940, -.012), hr=(-1, 3, 0), lean=-3, look=(-12, 14, 3), cl=(9, 6), armL=(38, 26, 0, 74), armR=(34, 28, 0, 66), f='splay')
    a.key(.66, hips=(.01, .928, -.028), hr=(-2, 4, 0), lean=-4, look=(-21, 24, 6), clL=(10, 6), clR=(3, 4), armL=(60, 20, -8, 104), armR=(40, 26, 0, 80), f='claw')
    a.key(SET, hips=(.01, .922, -.034), hr=(-2, 4, 0), lean=-4, turn=3, look=(-24, 27, 7), clL=(8, 6), clR=(0, 2), armL=(60, 22, -8, 104), armR=(30, 24, 0, 66))
    a.key(HIT, hips=(.01, .920, -.034), hr=(-2, 4, 0), lean=-4, turn=3, look=(-24, 27, 7), armR=(26, 26, 0, 58))
    a.key(1.04, hips=(.01, .918, -.034), hr=(-2, 4, 0), lean=-5, turn=2, look=(-25, 26, 7), clL=(9, 4), clR=(2, 2), armL=(56, 24, -6, 94), armR=(22, 30, 0, 46), f='splay')       # (stiff)
    # the strength goes out of him
    a.key(1.32, hips=(.01, .82, -.09), hr=(-8, 3, 0), lean=-5, look=(-30, 20, 6), cl=(4, 2), armL=(44, 14, 0, 78), armR=(14, 16, 0, 34), f='limp', lay=0, sink=0)
    a.key(1.62, hips=(.01, .58, -.16), hr=(-22, 2, 0), lean=0, turn=0, look=(-42, 14, 5), cl=(0, 0), armL=(24, 14, 0, 40), armR=(8, 16, 0, 22))
    a.key(1.92, sink=0, hips=(.01, .31, -.19), hr=(-46, 2, 0), lean=5, look=(-58, 10, 4), armL=(20, 20, 0, 30), armR=(10, 22, 0, 24))
    a.key(DOWN, hips=(.01, .135, -.20), hr=(-84, 2, 0), lean=3, look=(-80, 8, 3), armL=(8, 26, 0, 24), armR=(4, 30, 0, 26))
    a.key(2.5, hips=(.01, .130, -.20), hr=(-88, 2, 0), lean=0, look=(-86, 14, 0), sink=.6, armL=(2, 30, 0, 26), armR=(0, 34, 0, 30))
    a.key(2.8, look=(-84, 26, 0), armL=(0, 32, 0, 24), armR=(0, 36, 0, 28))
    # his heels: dragged a little, then the legs fall out
    a.key(GRAB, pitch=0); a.key(.62, pitchL=8, pitchR=12); a.key(1.04, pitchL=10, pitchR=14); a.key(1.4, pitch=0, plantL=(.11, 0, 6), plantR=(-.11, 0, -6), knee=8)
    a.key(1.7, plantL=(.13, .08, 10), plantR=(-.13, .05, -8), knee=12); a.key(2.05, plantL=(.17, .30, 14), plantR=(-.16, .24, -12), pitchL=-8, pitchR=-4, knee=14)
    a.key(2.3, plantL=(.19, .46, 20), plantR=(-.17, .34, -16), pitchL=-14, pitchR=0, fk=0, legL=(26, 11, 0, 42), legR=(40, 10, 0, 66), foot=(20, 0, 0)); a.key(2.72, fk=1, legL=(3, 12, 6, 6), legR=(12, 13, 10, 24), foot=(28, 8, 0))
    soften(a)
    a.event(DOWN, 'land', s=.22).event(HIT, 'hit').event(2.8, 'lie'); a.meta['face'] = 'back'
    return a


# where the blade goes. NECK: the edge's touching point about the neck's joint; B0, G0: the way the blade points and its edge goes while it lies there
NECK, B0, G0 = Vector((-.067, .046, .0255)), Vector((.70, -.19, .70)).normalized(), Vector((.70, 0, -.70)).normalized()
BACK = -.175                                         # how far behind the chest's joint the fist lies under him
EDGE = .0235                                         # from the middle of the grip's line to the edge


def killer(sk, vic):
    at, turn = vic
    a = Actor(sk, 'STEALTH_Takedown', DUR, fps=FPS); a.alive = .4
    Z = lambda z0, d: dict(hips=(0, .575, z0 - .05), plantL=(.13, z0 + .20, 8), plantR=(-.13, z0 - .22, -14), **CROUCH) | d
    a.key(0, **Z(START, {}))
    # up and in, two quick steps on the balls of his feet
    a.step('R', .03, .22, -.20, -.80, -22, lift=.06, heel=26, strike=4); a.step('L', .20, .40, .20, -.37, 4, lift=.05, heel=24, strike=2)
    a.key(.20, hips=(-.01, .69, -.82), hr=(13, -6, 0), lean=18, turn=2, look=(-4, 0, 0), armL=(70, 22, 0, 70), fL='open')
    a.key(GRAB, hips=(-.03, .852, -.465), hr=(4, 0, 0), lean=5, turn=-5, look=(3, 0, 0), knee=12, clL=(6, 16), pitchR=22)
    a.key(.60, hips=(-.05, .835, -.46), hr=(2, 4, 0), lean=4, turn=0, look=(6, -6, 4), pitchR=16)
    a.key(SET, hips=(-.065, .826, -.465), hr=(0, 6, 0), lean=2, turn=6, look=(10, -10, 5), clR=(10, 6), pitchR=12)
    a.key(HIT, hips=(-.065, .826, -.468), hr=(0, 4, 0), lean=2, turn=2, look=(10, -10, 5))
    a.key(OUT, hips=(-.05, .828, -.495), hr=(0, -4, 0), lean=3, turn=-10, look=(10, -6, 4), clR=(6, -8), pitchR=10)
    # down with him, back and back, a hand under the jaw all the way
    a.step('L', 1.16, 1.38, .24, -.80, 6, lift=.045, heel=14, strike=10); a.step('R', 1.38, 1.62, -.25, -1.42, -20, lift=.05, heel=14, strike=16); a.step('L', 1.64, 1.90, .25, -1.22, 10, lift=.045, heel=14, strike=10)
    a.key(1.34, hips=(0, .83, -.71), hr=(4, -4, 0), lean=8, turn=-10, look=(12, -4, 2), clR=(0, 0))
    a.key(1.62, hips=(.05, .71, -1.07), hr=(12, -4, 0), lean=22, turn=-10, look=(18, 0, 0), clL=(4, 18))
    a.key(1.92, hips=(.05, .57, -1.33), hr=(20, -4, 0), lean=36, turn=-10, look=(36, 0, 0), pitchR=26)
    a.key(DOWN, hips=(.03, .475, -1.40), hr=(28, -6, 0), lean=46, turn=-10, look=(42, 0, 0), pitchR=34, clL=(0, 16))
    a.key(LET, hips=(.02, .48, -1.415), hr=(27, -6, 0), lean=44, turn=-8, look=(40, 0, 0))
    a.step('R', 2.44, 2.66, -.13, END - .22, -14, lift=.03, heel=30, strike=30); a.step('L', 2.62, 2.82, .13, END + .20, 8, lift=.03, heel=12, strike=6)
    a.key(2.70, hips=(0, .55, END + .03), hr=(17, -10, 0), lean=26, turn=5, look=(14, 0, 0), clL=(0, 0), armL=(56, 14, -6, 66), fL='relax')
    a.key(2.95, **{k: v for k, v in Z(END, {}).items() if not k.startswith('plant')}); a.key(DUR, **Z(END, {}), clL=(0, 0), clR=(0, 0))
    soften(a)
    # (a step sets the foot flat before and after itself; where he stays up on the ball of the foot it must not)
    for s, ts in (('R', (-.07, .28, 1.69, 2.33, 2.73)), ('L', ())): a.tr['pitch' + s].k = [k for k in a.tr['pitch' + s].k if k[1][0] or not any(abs(k[0] - t) < .02 for t in ts)]
    # where his hands and the blade are in the crouch: both ways start and end there
    L, h, _, _ = a.solve(0); R, P = sk.fk(L, h, 21); away = Vector((0, 0, END - START)); (rl, pl), (rr, pr) = ((R[sk.idx[n]], P[sk.idx[n]]) for n in ('LeftHand', 'RightHand'))
    crL, crR = (rl @ Vector((0, -1, 0)), rl @ Vector((-1, 0, 0))), (rr @ Vector((0, -TS, TC)), rr @ Vector((0, -TC, -TS)))
    pl, pr = pl + rl @ Vector((0, -sk.palm, 0)), pr + rr @ Vector((0, -sk.palm, 0))       # (a hand is led by the middle of its palm)
    elbow = lambda s: tuple((P[sk.idx[s + 'Forearm']] - (P[sk.idx[s + 'UpperArm']] + P[sk.idx[s + 'Hand']]) / 2).normalized() * 1.2); eL, eR = elbow('Left'), elbow('Right'); eL, eR = (eL[0], *eL[1:]), (-eR[0], *eR[1:])

    # the left hand: wide round his left shoulder, onto his mouth from the front, and off it upwards
    j = lambda t: ss(t, 1.15, 1.55)         # (then, when he is quiet, round to the jaw)
    mouth = lambda t, off=0.0: at('Head', t, Vector((-.004, .050, .132 + off)).lerp(Vector((.062, .030, .104 + off)), j(t)) + Vector((.012, 0, .040)) * ss(t, 2.08, 2.32)); q = lambda t, v, w: turn('Head', t) @ Vector(v).lerp(Vector(w), j(t))
    a.key(0, poleL=eL); a.key(2.98, poleL=eL); a.key(GRAB, poleL=(1, .6, 0)); a.key(.8, poleL=(1, .1, -.1)); a.key(1.3, poleL=(1, -.2, 0)); a.key(1.62, poleL=(1, .3, 0)); a.key(DOWN, poleL=(1, .3, -.2)); a.key(GRAB - .08, fL='open'); a.key(GRAB + .04, fL=HAND); a.key(LET, fL=HAND)
    way = Smooth(); fw = Smooth(); nw = Smooth()
    for t in (-.07, 0): way.add(t, tuple(pl)); fw.add(t, tuple(crL[0])); nw.add(t, tuple(crL[1]))
    for t, p, e, n in ((.13, (.29, .92, -.66), (.05, .3, 1), (-1, 0, .1)), (.24, (.36, 1.34, -.26), (0, .6, .8), (-1, 0, 0)), (.33, (.30, 1.58, .06), (-.55, .45, .55), (-.75, 0, -.65))): way.add(t, p); fw.add(t, e); nw.add(t, n)
    t = GRAB
    while t < LET + .001: way.add(t, tuple(mouth(t))); fw.add(t, tuple(q(t, (-.96, .16, -.10), (-.80, .20, .50)))); nw.add(t, tuple(q(t, (.05, .05, -1), (-.52, .05, -.85)))); t += 1 / 60
    way.add(LET + .14, tuple(mouth(LET + .14, .13) + Vector((.03, 0, .02)))); fw.add(LET + .14, (-.7, -.2, .5)); nw.add(LET + .14, (.05, -1, .1))
    way.add(LET + .32, (.17, .74, -1.04)); fw.add(LET + .32, (-.2, .1, 1)); nw.add(LET + .32, (-.7, -.7, 0))
    for t in (LET + .56, DUR): way.add(t, tuple(pl + away)); fw.add(t, tuple(crL[0])); nw.add(t, tuple(crL[1]))
    def left(t, v): v['handL'] = way.at(t); v['eL'] = fw.at(t); v['nL'] = nw.at(t); v['ikL'] = [1]; v['oriL'] = [1]
    a.hook.append(left)

    # the machete
    h, b, g, el = Smooth(), Smooth(), Smooth(), Smooth()
    def blade(t, p, bd, gd, pole): h.add(t, tuple(p)); b.add(t, tuple(Vector(bd).normalized())); g.add(t, tuple(Vector(gd).normalized())); el.add(t, pole)
    def on(t, s, off=0.0): return at('Neck', t) + NECK - B0 * s - G0 * (EDGE + off)     # (the edge s metres from the grip lies on the neck, `off` clear of it)
    blade(-.07, pr, *crR, eR); blade(0, pr, *crR, eR); blade(.20, (-.46, .92, -.66), (-.34, .66, .66), (-.1, -.6, .75), (.4, -1, -.6))
    blade(GRAB, (-.50, 1.25, -.46), (-.16, .86, .48), (.35, -.45, .80), (.35, -1, -.5)); blade(.62, at('Neck', .62) + Vector((-.30, .16, -.05)), (.14, .50, .85), (.80, -.50, .15), (1, -.1, 0))
    blade(SET - .06, on(SET - .06, .22, .02), B0, G0, (1, .15, 0)); blade(SET, on(SET, .22), B0, G0, (1, .15, 0)); blade(HIT, on(HIT, .27), B0, G0, (1, .10, -.2)); blade(1.0, on(1.0, .38), B0, G0, (1, 0, -.5)); blade(1.06, on(1.06, .46, .004), B0, G0, (1, -.1, -.7))
    blade(1.16, on(1.16, .52, .10), (.30, -.05, .95), (.86, -.35, -.36), (1, -.3, -.8))
    # the fist with the machete goes under his shoulder and takes the weight, the blade out to the side; then out from under him
    blade(1.32, (-.52, 1.22, -.62), (-.55, .10, .83), (.75, -.35, .56), (1, -.5, -.5)); t = 1.46
    while t < 1.80: blade(t, at('Chest', t, (-.15, .10, BACK)), (-.93, .10, .35), (.35, .25, .90), (.8, -.8, -.4)); t += .06
    blade(2.04, (-.46, .56, -1.02), (-.80, .05, .60), (.3, -.8, .5), (.9, -.6, -.4)); blade(LET, (-.45, .56, -1.30), (-.50, 0, .86), (0, -1, 0), (.9, -.5, -.4)); blade(2.96, pr + away, *crR, eR); blade(DUR, pr + away, *crR, eR)
    a.key(0, fR='loose'); a.key(.1, fR='grip'); a.key(2.8, fR='grip')

    def hand(t, v):
        B = Vector(b.at(t)).normalized(); G = Vector(g.at(t)); G = (G - B * G.dot(B)).normalized(); e = B * TS + G * TC; th = B * TC - G * TS
        v['handR'] = h.at(t); v['eR'] = tuple(e); v['nR'] = tuple(th.cross(e)); v['poleR'] = el.at(t); v['ikR'] = [1]; v['oriR'] = [1]
    a.hook.append(hand)

    # what the game reads: where he stands (the hips' way over the ground, off the ground of the clip), how much his height goes with the other man's neck, how upright he is
    root = [(0, START), (.20, -.78), (GRAB, -.45), (OUT, -.45), (1.62, -1.0), (DOWN, -1.42), (2.70, END + .02), (2.95, END), (DUR, END)]
    a.curve('rootz', root).curve('rootx', [(0, 0), (DUR, 0)])
    a.curve('hold', [(0, 0), (.16, 0), (GRAB, 1), (LET, 1), (2.8, 0), (DUR, 0)]).curve('low', [(0, 1), (GRAB, .12), (1.2, .1), (DOWN, 1), (DUR, 1)])
    for t, s in ((.22, .3), (.40, .3), (1.44, .3), (1.70, .3), (1.98, .3)): a.event(t, 'foot', s=s)
    a.event(GRAB, 'grab').event(HIT, 'hit').event(DOWN, 'down').event(LET, 'release').event(FREE, 'free')
    return a


def build(cal, ppl):
    v = victim(ppl); return [v, killer(cal, joints(ppl, v.bake(), FPS))]
