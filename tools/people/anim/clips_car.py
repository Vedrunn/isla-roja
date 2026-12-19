"""Cars: pulling a driver out, getting in, getting out. Frame: the driver's seat (the ground under his hips), x out of the car's left side, z forward.
The measures are the '57 sedan's; the game lays hands on the real car (door handle, wheel, collar) with the clips' curves."""
import math
from mathutils import Vector, Quaternion
from kit import Actor, Track, SGN, NM, ss, lerp, clamp
from skel import E, D

SEAT_Y = 0.61
HINGE, DLEN, DMAX = Vector((.617, 0, .96)), 1.22, 1.2
WHEEL, WR, WU = Vector((0, 1.014, .398)), .193, Vector((0, .887, .462))
INNER, OUTER = -.265, -.03                                    # the door's inner face, from its hinge line
FLOOR = .155                                    # the floor of the car above the road, where the soles rest


def rim(a):                                     # a point of the wheel's rim, a degrees up from his left (0) to the top (90)
    return WHEEL + Vector((math.cos(a * D) * WR, 0, 0)) + WU * (math.sin(a * D) * WR)


def door_pt(angle, along, y, out=0.0):          # a point of the door: `along` from the hinge, `out` from its skin
    c, s = math.cos(angle), math.sin(angle)
    return HINGE + Vector((out * c + along * s, y, out * s - along * c))


def tie(a, side, target, keys, n=None, e=None):
    """Tie a hand to something that moves: target(t) -> point; keys: [(t, weight)]. n / e: palm normal / finger direction (functions of t or fixed)."""
    w = Track(); [w.add(t, k) for t, k in keys]
    f = lambda q, t: Vector(q(t)) if callable(q) else Vector(q)

    def hook(t, v):
        k = clamp(w.at(t)[0], 0, 1)
        if k <= 0: return
        # (the first tie of the moment sets the place, a second one that comes in blends from there)
        was = v['ik' + side][0]
        v['hand' + side] = list(f(target, t)) if was <= 0 else list(Vector(v['hand' + side]).lerp(f(target, t), k))
        v['ik' + side] = [max(was, k)]
        if n is not None: v['n' + side] = list(f(n, t)) if was <= 0 else list(Vector(v['n' + side]).lerp(f(n, t), k))
        if e is not None:
            v['e' + side] = list(f(e, t)) if was <= 0 else list(Vector(v['e' + side]).lerp(f(e, t), k)); v['ori' + side] = [max(v['ori' + side][0], k)]
    a.hook.append(hook); return a


def joints(sk, baked, fps=30):
    """Joint positions of a baked actor as a function of time (with his size, about the hips)."""
    P = []
    for f in baked:
        _, p = sk.fk(f['q'], f['hips'], 21); h = Vector(f['hips']); P.append([h + (x - h) * f['k'] for x in p])

    def at(name, t, off=(0, 0, 0)):
        x = clamp(t * fps, 0, len(P) - 1); i = min(int(x), len(P) - 2); j = sk.idx[name]
        return P[i][j].lerp(P[i + 1][j], x - i) + Vector(off)
    return at


def about(yaw, v): return E(0, yaw, 0) @ Vector(v)


# ---------------------------------------------------------------- the man at the wheel (21-bone people)
SEATED = dict(hips=(0, SEAT_Y, 0), hr=(0, 0, 0), lean=-4, bend=0, turn=0, look=(-4, 0, 0), fk=1, legL=(83, 3, 0, 43), legR=(83, 3, 0, 43),
              armL=(49, 5, -7, 32), armR=(49, 5, -7, 32), k=.95, f='wheel')


def scared(sk):
    """He has seen what is coming: shrunk back against the seat, away from the door, a hand up in front of his face, trembling."""
    a = Actor(sk, 'vic_scared', 2.4, loop=True); a.alive = 1.4
    a.key(0, **SEATED)
    a.key(0, hips=(-.05, SEAT_Y, -.01), lean=-9, bend=9, turn=24, look=(2, 66, 6), armL=(74, 34, -24, 98), armR=(66, 12, 22, 92), clL=(12, 6), clR=(10, 6),
          legL=(86, 0, 0, 52), legR=(88, 4, 0, 56), wrL=(-28, 0, 10))
    a.key(1.2, armL=(79, 30, -24, 102), look=(5, 72, 8), bend=11, lean=-11); a.key(2.4, armL=(74, 34, -24, 98), look=(2, 66, 6), bend=9, lean=-9)

    def shake(t, v):
        s = math.sin(2 * math.pi * 10 * t / 1.2)
        for i, c in (('armL', 1.4), ('armR', -1.2)): v[i][0] += s * c; v[i][3] += s * c
        v['look'][0] += s * .5
    a.hook.append(shake); return a


def get_up(a, t, x, z, yaw):
    """From face down at (x, z): hands under the chest, a knee, a foot, up. Returns when he stands."""
    s, c = math.sin(yaw * D), math.cos(yaw * D); at = lambda f, l=0: (x + s * f + c * l, z + c * f - s * l)
    h = lambda f, y: (at(f)[0], y, at(f)[1])
    a.key(t, turn=0, bend=0)
    a.key(t + .40, hips=h(-.02, .16), hr=(88, yaw, 0), lean=-6, look=(40, yaw, 0), lookw=1, armL=(62, 30, 0, 118), armR=(60, 30, 0, 118), f='flat', legR=(50, 22, 0, 84), legL=(0, 10, 0, 14), sink=.4, wr=(-60, 0, 0))
    a.key(t + .80, hips=h(-.14, .42), hr=(62, yaw, 0), lean=6, look=(10, yaw, 0), armL=(86, 14, 0, 20), armR=(86, 24, 0, 22), legR=(66, 22, 0, 112), legL=(42, 6, 0, 88), sink=0, footL=(-30, 0, 0), footR=(0, 0, 0))
    for side, f in (('L', -.62), ('R', .02)):
        px, pz = at(f, SGN[side] * .11); a.key(t + .7, **{'plant' + side: (px, pz, yaw), 'pitch' + side: 0, 'lift' + side: 0})
    a.key(t + .86, fk=1); a.key(t + 1.08, fk=0)
    a.key(t + .9, pitchL=44)
    a.key(t + 1.18, hips=h(-.20, .60), hr=(30, yaw, 0), lean=32, look=(4, yaw, 0), armL=(50, 12, 0, 40), armR=(58, 14, 0, 44), wr=(0, 0, 0), f='relax')
    px, pz = at(.10, .11); a.step('L', t + 1.26, t + 1.56, px, pz, yaw, lift=.1, heel=46)
    a.key(t + 1.52, hips=h(0, .84), hr=(14, yaw, 0), lean=24, look=(0, yaw, 0), armL=(26, 14, 0, 44), armR=(10, 16, 0, 40))
    a.key(t + 1.98, hips=h(.04, a.sk.rest[0].y - .015), hr=(0, yaw, 0), lean=4, look=(0, yaw, 0), armL=(4, 8, 0, 18), armR=(2, 8, 0, 18))
    return t + 1.98


def victim_a(sk):
    """Hauled out by the collar and slung round: he claws at the wheel, loses it, comes over the sill, stumbles two steps and goes down on his hands."""
    a = Actor(sk, 'vic_a', 5.5); a.alive = .6
    a.key(0, **SEATED)
    a.key(0, hips=(-.05, SEAT_Y, -.01), lean=-9, bend=9, turn=24, look=(2, 66, 6), armL=(74, 34, -24, 98), armR=(50, 6, -6, 34), clL=(12, 6))
    a.key(.5, lean=-9, bend=10, turn=26, look=(0, 70, 4), armL=(80, 30, -24, 100))
    a.key(.72, lean=-14, bend=17, turn=34, look=(4, 80, 10), hips=(-.09, SEAT_Y, -.01), armL=(92, 26, -20, 92))            # the door flies open
    a.key(.95, lean=-13, bend=16, turn=34, look=(0, 80, 8), hips=(-.09, SEAT_Y, 0), armL=(88, 20, -14, 84), hr=(0, 0, 0), legL=(86, 2, 0, 48), legR=(86, 3, 0, 46))
    # taken by the collar: the trunk goes, the head is left behind
    a.key(1.08, lean=2, bend=2, turn=30, look=(-14, 66, 18), hips=(-.05, SEAT_Y + .01, 0))
    a.key(1.24, lean=10, bend=-25, turn=34, look=(2, 78, 4), hips=(.07, SEAT_Y + .02, .01), hr=(0, 6, -5), armL=(72, 24, 0, 84))
    a.key(1.42, lean=2, bend=-12, turn=28, look=(8, 74, 4), hips=(.03, SEAT_Y, .02), hr=(0, 4, -2), legL=(86, 8, 0, 50), legR=(86, 4, 0, 46))   # he pulls back: his hand has the wheel
    # the second pull: the hand is torn off the wheel, he comes across the seat and out
    a.key(1.54, lean=8, bend=-20, turn=32, look=(0, 70, 12), hips=(.07, SEAT_Y + .02, .01), hr=(2, 10, -6), armR=(62, 4, 10, 16))
    a.key(1.72, lean=26, bend=-20, turn=22, look=(6, 84, 10), hips=(.36, SEAT_Y + .10, -.02), hr=(6, 42, -14), armL=(70, 30, 0, 70), armR=(84, 8, 18, 22), legL=(88, 20, 0, 62), legR=(92, 6, 0, 58), k=.97)
    a.key(1.90, lean=34, bend=-12, turn=10, look=(14, 100, 4), hips=(.74, SEAT_Y + .15, -.10), hr=(16, 78, -8), armL=(64, 34, 0, 62), armR=(40, 44, 0, 40), legL=(58, 12, 0, 44), legR=(88, 6, 0, 78), k=1, f='splay')
    a.key(2.06, lean=36, bend=-4, turn=0, look=(22, 120, 0), hips=(1.05, .70, -.28), hr=(22, 112, 0), armL=(58, 42, 0, 54), armR=(30, 58, 0, 34), legL=(62, 8, 0, 64), legR=(36, 6, 0, 56))
    # on his feet for two steps, bent double, slung round
    a.key(2.02, fk=1); a.key(2.14, fk=0)
    a.key(0, plantL=(1.18, -.46, 120), plantR=(1.02, -.42, 112))
    a.key(2.24, hips=(1.36, .73, -.68), hr=(20, 138, 4), lean=40, look=(18, 150, 0), armL=(60, 46, 0, 50), armR=(22, 66, 0, 30), turn=4)
    a.step('R', 2.10, 2.28, 1.46, -.92, 140, lift=.10); a.step('L', 2.28, 2.48, 1.98, -1.10, 128, lift=.12)
    a.key(2.42, hips=(1.80, .72, -1.02), hr=(34, 130, 6), lean=32, look=(4, 130, 0), armL=(86, 40, 0, 34), armR=(70, 46, 0, 30), legL=(40, 6, 0, 60), legR=(0, 8, 0, 40))
    # let go of, the feet do not keep up: down he goes, arms out
    a.key(2.50, fk=0); a.key(2.62, fk=1)
    a.key(2.60, hips=(2.28, .60, -1.36), hr=(58, 126, 2), lean=14, look=(22, 126, 0), armL=(118, 26, 0, 22), armR=(112, 24, 0, 26), wr=(-50, 0, 0), legL=(10, 6, 0, 30), legR=(36, 8, 0, 48), foot=(30, 0, 0))
    a.key(2.78, hips=(2.62, .30, -1.62), hr=(82, 124, 0), lean=-4, look=(48, 124, 0), armL=(138, 34, 0, 52), armR=(134, 36, 0, 58), legL=(-2, 10, 0, 24), legR=(16, 10, 0, 40), hard=True)
    a.key(2.92, hips=(2.82, .145, -1.76), hr=(90, 123, 3), lean=-8, look=(64, 118, 0), armL=(140, 48, 0, 92), armR=(136, 52, 0, 96), legL=(-4, 12, 0, 22), legR=(2, 12, 0, 18), sink=.6, hard=True)
    a.key(3.15, hips=(2.96, .13, -1.86), hr=(91, 122, 2), lean=-2, look=(86, 80, 0), lookw=.6, armL=(142, 62, 0, 104), armR=(120, 68, 0, 84), legL=(-4, 14, 0, 10), legR=(14, 18, 0, 34), sink=1, f='limp', wr=(0, 0, 0))
    a.key(3.5, hips=(2.98, .13, -1.87), hr=(90, 122, 0), armR=(112, 66, 0, 92), legR=(20, 20, 0, 46), look=(86, 80, 0), lookw=.6)
    a.event(1.04, 'grab').event(2.42, 'release').event(2.84, 'land').event(3.5, 'lie')
    a.meta['up'] = [3.5, get_up(a, 3.5, 2.98, -1.87, 122)]
    tie(a, 'R', lambda t: rim(155), [(0, 1), (1.50, 1), (1.62, 0)])       # (his right hand on the wheel until it is torn off)
    at = joints(sk, a.bake())                                             # (and the left at the wrist of the hand that has him)
    tie(a, 'L', lambda t: at('Neck', t) + Vector((.16, -.07, .05)), [(1.08, 0), (1.24, .8), (1.9, .75), (2.12, 0)])
    return a


def victim_b(sk):
    """Hit in the face, dazed, dragged out head first: hands down for the road, the legs coming after him over the sill, and a stretch on his front."""
    a = Actor(sk, 'vic_b', 5.7); a.alive = .6
    a.key(0, **SEATED)
    a.key(0, hips=(-.05, SEAT_Y, -.01), lean=-9, bend=9, turn=24, look=(2, 66, 6), armL=(74, 34, -24, 98), armR=(50, 6, -6, 34), clL=(12, 6))
    a.key(.5, bend=10, turn=26, look=(0, 70, 4), armL=(80, 30, -24, 100)); a.key(.72, lean=-14, bend=15, turn=34, look=(4, 80, 8), hips=(-.08, SEAT_Y, -.01), armL=(80, 34, -10, 84))
    a.key(1.02, lean=-13, bend=13, turn=34, look=(0, 78, 4), hips=(-.07, SEAT_Y, 0), armL=(64, 44, 0, 84), legL=(86, 2, 0, 48), legR=(86, 3, 0, 46), hard=True)
    a.key(1.10, lean=-18, bend=20, turn=22, look=(-26, 40, 26), hips=(-.12, SEAT_Y, 0), armL=(46, 50, 0, 70), armR=(40, 12, 0, 30), hard=True)             # the head goes back
    a.key(1.34, lean=-4, bend=2, turn=20, look=(26, 46, 22), hips=(-.05, SEAT_Y - .01, .01), armL=(34, 26, 0, 56), armR=(34, 10, 0, 40), f='limp')          # and comes forward again, loose
    a.key(1.52, lean=6, bend=-14, turn=26, look=(16, 56, 8), hips=(.0, SEAT_Y, .01), hr=(0, 4, -3), legL=(86, 4, 0, 50), legR=(86, 3, 0, 48))
    a.key(1.74, lean=24, bend=-22, turn=18, look=(22, 70, 10), hips=(.28, SEAT_Y + .08, 0), hr=(10, 44, -20), armL=(56, 34, 0, 60), armR=(60, 16, 0, 40), legL=(84, 16, 0, 62), legR=(90, 6, 0, 60), k=.97, f='open')
    a.key(1.96, lean=24, bend=-8, turn=4, look=(40, 88, 0), hips=(.74, .74, -.06), hr=(42, 72, -16), armL=(96, 30, 0, 34), armR=(92, 24, 0, 40), legL=(50, 10, 0, 50), legR=(70, 4, 0, 70), k=1, f='splay')
    a.key(2.18, lean=10, bend=0, turn=0, look=(50, 92, 0), hips=(1.16, .60, -.12), hr=(66, 86, -6), armL=(124, 28, 0, 44), armR=(120, 26, 0, 50), legL=(18, 8, 0, 24), legR=(34, 4, 0, 46), wr=(-40, 0, 0))
    a.key(2.40, lean=-4, look=(60, 94, 0), hips=(1.46, .24, -.16), hr=(84, 91, 0), armL=(140, 40, 0, 84), armR=(134, 42, 0, 88), legL=(0, 8, 0, 8), legR=(8, 6, 0, 26), sink=.5, hard=True)
    a.key(2.56, lean=-5, look=(62, 98, 0), hips=(1.66, .15, -.26), hr=(88, 98, 0), armL=(128, 50, 0, 92), armR=(146, 44, 0, 70), legL=(0, 12, 0, 12), legR=(2, 10, 0, 14), sink=1, wr=(0, 0, 0))
    a.key(2.80, hips=(1.98, .14, -.46), hr=(89, 108, 4), look=(60, 112, 10), armL=(96, 58, 0, 84), armR=(158, 36, 0, 40), legL=(4, 14, 0, 20), legR=(-2, 12, 0, 8))
    a.key(3.04, hips=(2.28, .14, -.66), hr=(89, 114, 2), look=(62, 116, 6), lean=-4, legL=(0, 14, 0, 10), legR=(6, 14, 0, 18), hard=True)
    a.key(3.20, hips=(2.32, .13, -.68), hr=(90, 115, 0), lean=0, look=(86, 70, 0), lookw=.6, armL=(120, 62, 0, 96), armR=(136, 56, 0, 92), f='limp', legR=(14, 18, 0, 34))
    a.key(3.65, hips=(2.32, .13, -.68), hr=(90, 115, 0), legR=(16, 18, 0, 38), look=(84, 72, 0))
    a.event(1.03, 'hit').event(1.46, 'grab').event(2.40, 'land').event(3.02, 'release').event(3.65, 'lie')
    a.meta['up'] = [3.65, get_up(a, 3.65, 2.32, -.68, 115)]
    tie(a, 'R', lambda t: rim(155), [(0, 1), (1.02, 1), (1.12, 0)])
    return a


def victim_dead(sk):
    """A dead weight: folded over the wheel, dragged out backwards by the armpits, heels catching on the sill, and let down on the road."""
    a = Actor(sk, 'vic_dead', 4.7); a.alive = 0
    a.key(0, **SEATED); a.key(0, hips=(0, SEAT_Y - .03, .08), lean=36, look=(50, 8, 6), lookw=.75, armL=(26, 8, 0, 40), armR=(30, 8, 0, 44), f='limp')
    a.lag = {'look': (1.6, .35), 'arm': (1.9, .38)}
    a.key(1.0, lean=36, bend=0, turn=0, hips=(0, SEAT_Y - .03, .08), hr=(0, 0, 0), look=(50, 8, 6), k=.95, armL=(26, 8, 0, 40), armR=(30, 8, 0, 44), legL=(83, 3, 0, 43), legR=(83, 3, 0, 43))
    a.key(1.35, lean=8, bend=-14, turn=22, hips=(.02, SEAT_Y - .02, .02), look=(34, 26, -26), armL=(18, 10, 0, 30), armR=(22, 6, 0, 34))
    a.key(1.75, lean=-4, bend=-18, turn=10, hips=(.24, SEAT_Y + .06, -.04), hr=(-8, -24, -14), look=(26, -20, -34), armL=(6, 26, 0, 30), armR=(8, 22, 0, 26), legL=(80, 14, 0, 46), legR=(84, 4, 0, 50), k=.97)
    a.key(2.15, lean=6, bend=-6, turn=0, hips=(.70, SEAT_Y + .04, -.22), hr=(-34, -62, -4), look=(16, -66, -30), armL=(-6, 40, 0, 26), armR=(0, 36, 0, 22), legL=(54, 12, 0, 30), legR=(60, 6, 0, 36), k=1)
    a.key(2.6, lean=10, bend=0, hips=(1.12, .46, -.50), hr=(-44, -58, 0), look=(14, -58, 28), legL=(34, 10, 0, 18), legR=(44, 4, 0, 34))
    a.key(3.1, lean=10, hips=(1.56, .36, -.88), hr=(-50, -54, 0), look=(12, -54, -28), legL=(26, 12, 0, 12), legR=(34, 4, 0, 30))
    a.key(3.7, lean=8, hips=(2.00, .26, -1.26), hr=(-58, -52, 0), look=(8, -52, 24), lookw=.75, legL=(18, 12, 0, 10), legR=(26, 8, 0, 26), armL=(-6, 40, 0, 26), armR=(0, 36, 0, 22))
    a.key(3.92, lean=0, hips=(2.05, .14, -1.30), hr=(-84, -51, 0), look=(-60, -60, 20), lookw=.5, legL=(2, 14, 0, 4), legR=(8, 12, 0, 12), armL=(-4, 48, 0, 18), armR=(10, 40, 0, 30), sink=1, hard=True)
    a.key(4.2, hips=(2.05, .13, -1.30), hr=(-89, -51, 0), look=(-72, -90, 24), armL=(-2, 56, 0, 24), armR=(6, 48, 0, 36), legR=(4, 16, 0, 10)); a.key(4.7, look=(-72, -94, 26))
    a.event(1.1, 'grab').event(3.85, 'release').event(3.9, 'land').event(4.5, 'lie')
    return a


# ---------------------------------------------------------------- Calvin
READY = dict(lean=2, bend=0, turn=0, f='relax')


def open_door(a, t0=0.0, slow=1.0):
    """From the road beside the door (hips 1.5, -.34) to the door standing open: the left hand takes the handle, the weight goes back and the door comes with it."""
    T = lambda t: t0 + t * slow
    a.key(t0, hips=(1.50, .945, -.34), hr=(0, -90, 0), look=(8, -84, 0), plantL=(1.46, -.20, -86), plantR=(1.54, -.47, -100), armL=(4, 7, 0, 18), armR=(2, 7, 0, 18), **READY)
    a.step('L', T(.04), T(.27), 1.20, -.26, -84, lift=.06)
    a.key(T(.16), hips=(1.36, .925, -.38), lean=10, look=(20, -70, 0), armL=(34, 12, 0, 40), armR=(-10, 12, 0, 26))
    a.key(T(.30), hips=(1.20, .885, -.42), hr=(5, -86, 0), lean=20, turn=-10, look=(26, -62, 0), armR=(-16, 16, 0, 34), fL='claw')
    a.key(T(.36), fL='hook', lean=19, turn=-12, hips=(1.20, .88, -.42), armL=(48, 20, 0, 30))
    a.key(T(.50), hips=(1.33, .875, -.47), hr=(0, -80, 0), lean=4, turn=14, look=(16, -72, 0), armR=(14, 18, 0, 48))      # back, the shoulder opens, the arm is only a rope
    a.key(T(.64), hips=(1.36, .91, -.47), hr=(0, -78, 0), lean=4, turn=22, look=(10, -86, 0), armL=(52, 66, 0, 30), armR=(22, 14, 0, 62), fL='open')
    a.step('R', T(.42), T(.62), 1.58, -.62, -96, lift=.05)
    a.curve('door', [(0, 0), (T(.37), 0), (T(.47), .28, True), (T(.60), .98), (T(.72), DMAX), (a.dur, DMAX)]); d = a.curves['door']
    grip = [(T(.14), 0), (T(.29), 1), (T(.49), 1), (T(.60), 0)]
    tie(a, 'L', lambda t: door_pt(d.at(t)[0], DLEN - .13, .89, OUTER), grip, n=lambda t: about(-d.at(t)[0] / D, (-.55, .1, -.8)), e=lambda t: about(-d.at(t)[0] / D, (-.75, -.3, .55)))
    a.curve('handleL', grip + [(a.dur, 0)]); a.event(T(.36), 'open')
    return T(.64)


def jack_a(sk, vic):
    """Takes the driver by the collar, pulls, is held off, pulls again with his whole weight, slings him round and lets go."""
    a = Actor(sk, 'jack_a', 3.45); open_door(a); a.lag = {'look': (3.2, .7)}
    J = lambda t: vic('Neck', t)
    # in under the roof: a long step to the sill, the right hand at his collar
    a.step('R', .66, .90, .98, -.44, -82, lift=.09)              # (to his right of the left foot: the legs never cross)
    a.key(.80, hips=(1.16, .86, -.28), hr=(8, -86, 0), lean=24, turn=20, look=(18, -88, 0), armR=(40, 24, 0, 92), fR='splay', armL=(40, 50, 0, 46))
    a.key(.97, hips=(.95, .79, -.13), hr=(16, -84, 0), lean=38, turn=26, look=(16, -86, 0), clR=(4, 16), fR='claw')
    a.key(1.05, fR='fist', hips=(.93, .785, -.12)); a.key(1.10, hips=(.94, .78, -.12), lean=38)
    # first pull
    a.key(1.26, hips=(1.06, .775, -.16), hr=(10, -84, 0), lean=26, turn=12, look=(18, -84, 0), clR=(6, 6), armL=(56, 30, 0, 60))
    a.key(1.42, hips=(.99, .765, -.14), hr=(14, -84, 0), lean=34, turn=20, look=(18, -86, 0), clR=(2, 14), fL='claw')                                # it does not go: the left hand comes too
    a.step('L', 1.14, 1.34, 1.36, .06, -70, lift=.05)
    a.key(1.52, hips=(.98, .74, -.12), hr=(14, -84, 0), lean=34, turn=14, look=(16, -86, 0), clL=(2, 14), fL='fist')                                # sits down into his legs
    # the second: the legs drive, back and back
    a.step('R', 1.56, 1.74, 1.50, -.30, -100, lift=.08)
    a.key(1.70, hips=(1.22, .79, -.18), hr=(-2, -88, 0), lean=12, turn=4, look=(26, -88, 0), clR=(4, 2), clL=(4, 2))
    a.step('L', 1.74, 1.94, 1.74, -.02, -112, lift=.08)
    a.key(1.90, hips=(1.52, .83, -.18), hr=(-6, -104, 0), lean=6, turn=8, look=(32, -112, 0))
    # and round: he turns on the left foot, the other man goes by in front of him
    a.step('R', 1.96, 2.16, 1.92, -.44, -176, lift=.06)
    a.key(2.08, hips=(1.74, .85, -.28), hr=(0, -134, 3), lean=12, turn=12, look=(34, -158, 0))
    a.key(2.26, hips=(1.80, .84, -.46), hr=(4, -180, 4), lean=18, turn=6, look=(28, -206, 0))
    a.step('L', 2.20, 2.40, 1.74, -.72, -214, lift=.07)
    a.key(2.42, hips=(1.80, .85, -.56), hr=(8, -216, 0), lean=26, turn=4, look=(20, -228, 0), clR=(0, 18), clL=(0, 16), armL=(84, 20, 0, 12), armR=(86, 18, 0, 10), f='splay')   # the shove
    a.key(2.60, hips=(1.82, .87, -.58), hr=(6, -220, 0), lean=20, turn=6, look=(24, -232, 0), clR=(0, 4), clL=(0, 4), armL=(58, 20, 0, 30), armR=(54, 18, 0, 34), f='open')
    # watches him go down, shakes out the hand, and back to the door
    a.key(2.86, hips=(1.76, .915, -.53), hr=(0, -216, 0), lean=6, turn=0, look=(26, -230, 0), armL=(14, 14, 0, 40), armR=(26, 12, 0, 62), fL='relax', fR='open')
    a.step('L', 2.86, 3.08, 1.56, -.50, -124, lift=.05); a.step('R', 3.06, 3.28, 1.50, -.72, -104, lift=.06)
    a.key(3.10, hips=(1.70, .93, -.48), hr=(0, -138, 0), look=(12, -150, 0), lean=5, turn=12, armR=(16, 10, 0, 44), fR='relax')
    a.step('L', 3.24, 3.42, 1.42, -.37, -96, lift=.05)
    a.key(3.45, hips=(1.47, .94, -.56), hr=(0, -98, 0), look=(14, -80, 0), lean=5, turn=0, armL=(12, 12, 0, 26), armR=(4, 8, 0, 24))
    right = [(.82, 0), (1.02, 1), (2.36, 1), (2.46, 0)]; left = [(1.36, 0), (1.52, 1), (2.36, 1), (2.46, 0)]

    def toward(t):
        d = Vector(J(t)) - Vector(a.tr['hips'].at(t)); d.y -= .18; return d.normalized()
    yaw = lambda t: a.tr['hr'].at(t)[1]
    a.key(.96, poleR=(1, -.4, -.6)); a.key(2.40, poleR=(1, -.4, -.6)); a.key(2.60, poleR=(1, -1, -.2))         # (pulling: the elbow back past his side)
    tie(a, 'R', lambda t: J(t) + Vector((0, -.045, 0)) - toward(t) * .085 + about(yaw(t), (-.11, 0, 0)), right, n=(0, -1, 0), e=toward)
    tie(a, 'L', lambda t: J(t) + Vector((0, -.10, 0)) - toward(t) * .07 + about(yaw(t), (.13, 0, 0)), left, n=lambda t: about(yaw(t), (-.6, -.7, 0)), e=toward)
    a.curve('collarR', right + [(a.dur, 0)]); a.curve('collarL', left + [(a.dur, 0)])
    for t, x in ((.27, .5), (.62, .4), (.90, .7), (1.74, .8), (1.94, .8), (2.16, .8), (2.40, 1), (3.08, .4), (3.28, .4), (3.42, .4)): a.event(t, 'foot', s=x)
    a.event(1.04, 'grab').event(1.26, 'tug').event(2.42, 'release').event(3.3, 'free')
    return a


def jack_dead(sk, vic):
    """A dead man is heavy: in with both arms, under the armpits, and out backwards in short steps, let down on the road, a hand to the small of the back."""
    a = Actor(sk, 'jack_dead', 4.75); open_door(a); a.lag = {'look': (3, .7)}
    a.key(.78, hips=(1.30, .92, -.38), hr=(0, -84, 0), lean=8, turn=6, look=(18, -80, 0), armL=(30, 30, 0, 30), armR=(26, 26, 0, 44))       # a look at him
    a.step('R', .74, .98, 1.02, -.44, -76, lift=.08); a.step('L', .96, 1.12, 1.06, .16, -88, lift=.06)
    a.key(1.14, hips=(.98, .77, -.06), hr=(20, -84, 0), lean=36, turn=0, look=(22, -84, 0), f='splay', cl=(0, 14))
    a.key(1.30, hips=(.96, .73, -.06), hr=(20, -86, 0), lean=34, look=(24, -86, 0), f='claw'); a.key(1.4, f='grip')
    a.step('R', 1.42, 1.66, 1.36, -.30, -78, lift=.04)
    a.key(1.75, hips=(1.10, .75, -.14), hr=(10, -84, 0), lean=28, look=(34, -84, 0), cl=(2, 6)); a.key(1.4, knee=8); a.key(2.0, knee=30); a.key(3.1, knee=30); a.key(3.35, knee=48); a.key(3.7, knee=58); a.key(3.95, knee=58); a.key(4.3, knee=8)
    a.step('L', 1.72, 1.96, 1.46, -.02, -76, lift=.04)
    a.key(2.10, hips=(1.42, .80, -.20), hr=(6, -76, 0), lean=36, look=(38, -76, 0))
    a.step('R', 2.04, 2.30, 1.88, -.80, -62, lift=.04); a.step('L', 2.36, 2.62, 2.06, -.50, -58, lift=.04)
    a.key(2.6, hips=(1.92, .81, -.70), hr=(8, -62, 0), lean=44, look=(44, -60, 0))
    a.key(3.5, hips=(2.54, .78, -1.40), lean=48); a.step('R', 2.70, 2.94, 2.26, -1.32, -56, lift=.04); a.step('L', 2.98, 3.22, 2.50, -1.02, -54, lift=.04); a.step('R', 3.26, 3.48, 2.58, -1.84, -52, lift=.04); a.step('L', 3.50, 3.70, 2.84, -1.50, -52, lift=.04)
    a.key(3.1, hips=(2.28, .81, -1.10), hr=(12, -56, 0), lean=48, look=(48, -54, 0))
    a.key(3.75, hips=(2.68, .60, -1.66), hr=(24, -53, 0), lean=48, look=(54, -52, 0), cl=(0, 10)); a.key(3.88, f='grip')                       # lets him down
    a.key(4.00, hips=(2.70, .62, -1.67), hr=(22, -53, 0), lean=42, look=(50, -52, 0), f='open', arm=(58, 30, 0, 28))
    a.key(4.40, hips=(2.70, .90, -1.66), hr=(2, -54, 0), lean=10, look=(38, -58, 0), armL=(6, 10, 0, 20), armR=(-34, 22, 20, 74), f='relax')   # up again, a hand to his back
    a.key(4.65, hips=(2.71, .93, -1.66), hr=(-2, -54, 0), lean=-5, look=(24, -60, 0), armR=(-38, 22, 22, 80)); a.key(4.75, hips=(2.71, .935, -1.65), look=(14, -62, 0), lean=-2)
    yaw = lambda t: a.tr['hr'].at(t)[1]
    for s, o in (('R', 'RightUpperArm'), ('L', 'LeftUpperArm')):      # (behind him, under his arms: the right hand under the man's right arm)
        k = [(1.0, 0), (1.32, 1), (3.86, 1), (4.00, 0)]; sg = SGN[s]
        tie(a, s, lambda t, o=o: vic(o, t, (0, -.09, 0)).lerp(vic('Chest', t), -.30), k, n=lambda t, sg=sg: about(yaw(t), (-sg * .7, .6, 0)), e=lambda t: about(yaw(t), (0, -.35, 1)))
        a.curve('arm' + s, k + [(a.dur, 0)])
    for t in (.27, .62, .98, 1.12, 1.66, 1.96, 2.3, 2.62, 2.94, 3.22, 3.48, 3.7): a.event(t, 'foot', s=.5)
    a.event(1.32, 'grab').event(3.86, 'release').event(4.7, 'free')
    return a


def jack_b(sk, vic):
    """One in the face to settle it, then both hands in his shirt: out head first over the sill, down on the road and along it by the collar."""
    a = Actor(sk, 'jack_b', 3.6); open_door(a); a.lag = {'look': (3.4, .75)}
    J = lambda t: vic('Neck', t)
    a.step('R', .66, .88, 1.02, -.46, -78, lift=.09)
    a.key(.84, hips=(1.18, .86, -.24), hr=(4, -86, 0), lean=20, turn=-24, look=(14, -88, 0), armR=(-32, 34, 0, 116), fR='fist', clR=(6, -8), armL=(62, 30, 0, 74), fL='open')
    a.key(.94, hips=(1.08, .82, -.18), hr=(10, -86, 0), lean=28, turn=-6, armR=(20, 30, 0, 118), hard=False)
    a.key(1.03, hips=(.95, .80, -.12), hr=(14, -86, 0), lean=34, turn=34, look=(14, -86, 4), armR=(84, 8, 0, 8), clR=(2, 20), hard=True)          # the fist goes in with the hip behind it
    a.key(1.22, hips=(1.02, .80, -.14), lean=26, turn=12, look=(14, -86, 0), armR=(52, 22, 0, 96), clR=(2, 6)); a.key(1.28, f='claw')
    a.step('L', 1.10, 1.28, 1.34, .06, -74, lift=.05)
    a.key(1.46, hips=(.95, .76, -.11), hr=(16, -86, 0), lean=36, turn=8, look=(18, -86, 0), cl=(2, 14), f='fist')
    a.key(1.72, hips=(1.18, .78, -.16), hr=(0, -87, 0), lean=14, turn=0, look=(26, -87, 0), cl=(4, 2))
    a.step('R', 1.52, 1.70, 1.52, -.38, -94, lift=.07); a.step('L', 1.72, 1.90, 1.82, -.06, -92, lift=.07)
    a.key(1.95, hips=(1.52, .82, -.22), hr=(4, -88, 0), lean=22, look=(40, -88, 0))
    a.step('R', 1.94, 2.12, 2.16, -.25, -90, lift=.07); a.step('L', 2.16, 2.34, 2.56, .01, -88, lift=.07)
    a.key(2.20, hips=(2.04, .74, -.12), hr=(12, -88, 0), lean=36, look=(54, -88, 0)); a.key(2.42, hips=(2.40, .63, -.14), hr=(20, -86, 0), lean=50, look=(60, -86, 0), armL=(66, 40, 0, 50))
    # along the road by the collar, one hand now, sideways and back
    a.step('R', 2.44, 2.64, 2.88, -.69, -80, lift=.05); a.step('L', 2.68, 2.88, 3.22, -.61, -70, lift=.05); a.step('R', 2.92, 3.10, 3.24, -1.11, -66, lift=.05)
    a.key(2.70, hips=(2.86, .64, -.55), hr=(18, -74, 0), lean=50, look=(54, -78, 0)); a.key(2.98, hips=(3.16, .63, -.86), hr=(18, -66, 0), lean=48, look=(56, -68, 0))
    a.key(3.10, f='open', hips=(3.20, .74, -.88), lean=32, look=(52, -68, 0), armR=(40, 12, 0, 24), armL=(30, 20, 0, 40))
    a.key(3.40, hips=(3.23, .92, -.88), hr=(0, -64, 0), lean=4, look=(30, -72, 0), armR=(20, 14, 0, 60), armL=(4, 10, 0, 22), f='relax'); a.key(3.6, hips=(3.22, .935, -.87), hr=(0, -62, 0), look=(10, -66, 0), lean=3, armR=(6, 8, 0, 28))
    hit = [(.94, 0), (1.03, 1, True), (1.07, 1, True), (1.18, 0)]
    tie(a, 'R', lambda t: vic('Head', 1.03 if t > 1.03 else t, (.11, .02, .06)), [(x[0], x[1]) for x in hit], n=(0, -1, 0), e=(-1, -.1, .1))

    def toward(t):
        d = Vector(J(t)) - Vector(a.tr['hips'].at(t)); d.y -= .10; return d.normalized()
    yaw = lambda t: a.tr['hr'].at(t)[1]
    right = [(1.26, 0), (1.44, 1), (3.00, 1), (3.10, 0)]; left = [(1.30, 0), (1.48, 1), (1.98, 1), (2.14, 0)]; a.key(1.9, kneeR=8); a.key(2.2, kneeR=-16); a.key(3.0, kneeR=-14); a.key(3.3, kneeR=8); a.key(2.16, armL=(50, 30, 0, 50))
    a.key(1.44, poleR=(1, -.4, -.6)); a.key(3.0, poleR=(1, -.4, -.6)); a.key(3.2, poleR=(1, -1, -.2))         # (dragging low: the elbow back and out, past his side, not into it)
    tie(a, 'R', lambda t: J(t) + Vector((0, -.045, 0)) - toward(t) * .085 + about(yaw(t), (-.21, 0, 0)), right, n=(0, -1, 0), e=toward)   # (the shoulder of the shirt: his hand clear of his own leg)
    tie(a, 'L', lambda t: J(t) + Vector((0, -.06, 0)) - toward(t) * .07 + about(yaw(t), (.10, 0, 0)), left, n=lambda t: about(yaw(t), (-.6, -.7, 0)), e=toward)
    a.curve('collarR', right + [(a.dur, 0)]); a.curve('collarL', left + [(a.dur, 0)])
    for t, x in ((.27, .5), (.62, .4), (.88, .8), (1.28, .4), (1.70, .7), (1.90, .7), (2.12, .7), (2.34, .7), (2.64, .6), (2.88, .6), (3.10, .5)): a.event(t, 'foot', s=x)
    a.event(1.03, 'punch').event(1.46, 'grab').event(1.6, 'tug').event(3.02, 'release').event(3.5, 'free')
    return a


DRIVE = dict(hips=(0, SEAT_Y - .01, .03), hr=(-9, 0, 0), lean=-3, bend=0, turn=0, look=(2, 0, 0), knee=9)
PEDAL = {'L': (.13, .60, 5), 'R': (-.10, .64, -6)}


def seated_feet(a, t, s='LR'):
    for x in s:
        px, pz, yw = PEDAL[x]; a.key(t, **{'plant' + x: (px, pz, yw), 'lift' + x: FLOOR, 'pitch' + x: -24 if x == 'R' else -16, 'toe' + x: 0})


def on_wheel(a, side, keys, deg=24):
    """A fist round the rim: the palm on its outer side, the fingers over the top towards the dash."""
    sg = SGN[side]; an = deg if side == 'L' else 180 - deg
    out = Vector((math.cos(an * D), 0, 0)) + WU * math.sin(an * D)
    tie(a, side, lambda t: rim(an) + out * .012 + Vector((0, 0, -.018)), keys, n=-out * .8 + Vector((0, -.15, .5)), e=Vector((-sg * .25, .30, .9)))
    a.curve('wheel' + side, keys + ([(a.dur, keys[-1][1])] if keys[-1][0] < a.dur else []))


def drive(sk):
    """At the wheel: easy in the seat, breathing, the eyes on the road and now and then to the side and the mirror."""
    a = Actor(sk, 'drive', 8, loop=True); a.alive = .6; a.key(0, f='wheel', **DRIVE); seated_feet(a, 0)
    for t, l, b, k in ((2.1, (2, 4, 0), .4, -2.6), (2.9, (1, 16, 1), .2, -2.4), (3.5, (2, 2, 0), 0, -3.2), (5.2, (-4, -22, 0), -.3, -2.6), (5.8, (2, 0, 0), 0, -3.2), (8, (2, 0, 0), 0, -3)): a.key(t, look=l, bend=b, lean=k)
    for s in 'LR': on_wheel(a, s, [(0, 1), (8, 1)])
    a.key(0, pole=(.55, -1, -.15))
    return a


def enter(sk):
    """Into the seat the way one gets into a low car: the door, a hand on it, the right leg over the sill, head down under the roof, down onto the seat, the other
    leg after, the door pulled shut, hands to the key and the wheel."""
    a = Actor(sk, 'enter', 3.0); open_door(a, slow=1.12); a.lag = {'look': (3.4, .75)}; a.alive = .6
    a.event(.80, 'in')
    a.key(.84, hips=(1.35, .92, -.36), hr=(0, -72, 0), lean=5, turn=8, look=(18, -70, 0), armL=(50, 44, 0, 34), armR=(8, 10, 0, 34))
    a.curves['door'] = d = Track()
    for k in ((0, 0), (.41, 0), (.53, .28, True), (.67, .98), (.81, DMAX), (2.02, DMAX), (2.10, DMAX - .06), (2.36, .18), (2.42, 0, True), (3.0, 0)): d.add(*k)
    a.hook.clear(); a.curves.pop('handleL')
    grip = [(.16, 0), (.33, 1), (.55, 1), (.68, 0)]
    tie(a, 'L', lambda t: door_pt(d.at(t)[0], DLEN - .13, .89, OUTER), grip, n=lambda t: about(-d.at(t)[0] / D, (-.55, .1, -.8)), e=lambda t: about(-d.at(t)[0] / D, (-.75, -.3, .55))); a.curve('handleL', grip + [(3.0, 0)])
    # the right leg goes in over the sill, he turns to face the road ahead
    a.key(.92, plantR=(1.58, -.62, -96), liftR=0, pitchR=0); a.key(1.00, pitchR=30, liftR=.03, plantR=(1.50, -.50, -84))
    a.key(1.16, plantR=(.98, .10, -38), liftR=.50, pitchR=20); a.key(1.30, plantR=(.34, .34, -14), liftR=.42, pitchR=0); a.key(1.48, plantR=(-.06, .60, -6), liftR=FLOOR, pitchR=-14)
    a.step('L', .76, .98, 1.10, .04, -48, lift=.06); a.key(1.50, plantL=(1.10, .04, -48), liftL=0, pitchL=0)
    a.key(1.06, hips=(1.18, .925, -.08), hr=(4, -52, -2), lean=12, bend=4, turn=6, look=(26, -46, 0), armR=(34, 16, 0, 44), fR='relax')
    a.key(1.24, hips=(.92, .875, -.03), hr=(6, -34, 6), lean=34, bend=12, turn=4, look=(30, -30, 6), armR=(40, 36, 0, 44), fR='open')
    a.key(1.44, hips=(.52, .755, -.02), hr=(2, -18, 10), lean=38, bend=10, turn=0, look=(30, -12, 8), armR=(40, 40, 0, 50))
    a.key(1.64, hips=(.16, SEAT_Y + .03, -.02), hr=(-2, -4, 5), lean=30, bend=3, look=(20, 4, 4)); a.key(1.74, hips=(.06, SEAT_Y - .035, 0), lean=20, hr=(-4, 6, 2), bend=0)
    a.key(1.92, hips=(.02, SEAT_Y - .005, .01), hr=(-8, 14, 0), lean=4, look=(14, 34, 0), turn=10)
    # the left leg after him
    a.key(1.58, plantL=(1.06, .06, -40), pitchL=40, liftL=.02); a.key(1.70, plantL=(.94, .12, -20), pitchL=40, liftL=.16); a.key(1.88, plantL=(.70, .22, 16), liftL=.44, pitchL=16); a.key(2.04, plantL=(.34, .48, 10), liftL=.36, pitchL=0)
    a.key(2.22, plantL=(.13, .60, 5), liftL=FLOOR, pitchL=-16)
    a.key(1.5, knee=8); a.key(1.88, kneeL=26); a.key(2.3, knee=9)
    # the door
    a.key(2.06, hips=(.05, SEAT_Y - .01, .02), hr=(-7, 16, -3), lean=8, bend=-12, turn=20, look=(16, 62, 0), clL=(0, 14), fL='hook')
    a.key(2.40, hips=(.01, SEAT_Y - .01, .03), hr=(-9, 4, 0), lean=-2, bend=0, turn=4, look=(10, 30, 0), clL=(0, 0))
    a.key(2.62, look=(16, -14, 0), turn=-4, hr=(-9, 0, 0), lean=-1); a.key(3.0, **DRIVE); seated_feet(a, 3.0, 'R')
    top = [(.86, 0), (1.10, 1), (1.28, 1), (1.50, 0)]        # (the left hand on the top of the door until he goes down)
    a.key(1.6, armL=(30, 30, 0, 50)); a.key(1.8, armL=(40, 34, 0, 44))
    tie(a, 'L', lambda t: door_pt(d.at(t)[0], .58, 1.02, -.03), top, n=(0, -1, .1), e=(.7, -.1, .75))
    pull = [(1.84, 0), (2.04, 1), (2.42, 1), (2.56, 0)]
    tie(a, 'L', lambda t: door_pt(d.at(t)[0], .70, .84, INNER), pull, n=lambda t: about(-d.at(t)[0] / D, (.5, 0, -.8)), e=lambda t: about(-d.at(t)[0] / D, (.9, -.1, .5)))
    on_wheel(a, 'L', [(0, 0), (2.50, 0), (2.76, 1), (3.0, 1)]); a.key(2.5, fL='open'); a.key(2.78, fL='wheel')
    tie(a, 'R', lambda t: rim(150), [(1.50, 0), (1.66, 1), (1.80, 1), (1.96, 0)], n=(.7, -.1, .5), e=(.25, .4, .85)); a.key(1.54, fR='wheel'); a.key(1.9, fR='relax')    # (holds on to the wheel as he goes down)
    tie(a, 'R', lambda t: (-.20, .93, .46), [(2.28, 0), (2.48, 1), (2.66, 1), (2.76, 0)], n=(.8, -.3, .2), e=(.15, .15, 1)); a.key(2.46, fR='point')                # (the key)
    on_wheel(a, 'R', [(0, 0), (2.70, 0), (2.92, 1), (3.0, 1)]); a.key(2.72, fR='open'); a.key(2.94, fR='wheel')
    a.key(1.1, pole=(.6, -1, -.5)); a.key(2.3, pole=(.55, -1, -.15))
    a.curve('doortopL', top + [(3.0, 0)]); a.curve('doorpullL', pull + [(3.0, 0)]); a.curve('seat', [(0, 0), (1.2, 0), (1.66, 1), (3.0, 1)])
    a.event(.98, 'foot', s=.4).event(1.72, 'sit').event(2.08, 'shut').event(2.44, 'control').event(2.56, 'start')
    return a


def exit_(sk):
    """Out again: the handle, the shoulder to the door, the left leg out and down, a hand on the door, head under the roof, up, the other leg, and the door pushed to."""
    a = Actor(sk, 'exit', 2.75); a.alive = .6; a.lag = {'look': (3.4, .75)}
    a.key(0, f='wheel', **DRIVE); seated_feet(a, 0); a.key(0, pole=(.55, -1, -.15))
    on_wheel(a, 'L', [(0, 1), (.08, 1), (.22, 0)]); on_wheel(a, 'R', [(0, 1), (.78, 1), (.96, 0)])
    a.curve('door', [(0, 0), (.32, 0), (.46, .30), (.66, 1.0), (.8, DMAX), (2.08, DMAX), (2.20, DMAX - .12), (2.46, .25), (2.54, 0, True), (2.75, 0)]); d = a.curves['door']
    a.key(.20, look=(14, 52, 0), turn=10, lean=0, fL='claw'); a.key(.34, hr=(-9, 8, -2), turn=18, look=(16, 64, 0), bend=-5, hips=(.02, SEAT_Y - .01, .02))
    h = [(.10, 0), (.28, 1), (.46, 1), (.58, 0)]; a.key(.62, armL=(46, 24, 0, 40), armR=(40, 14, 0, 40)); a.key(.9, armL=(36, 38, 0, 50), armR=(30, 34, 0, 48))
    tie(a, 'L', lambda t: door_pt(d.at(t)[0], .72, .84, INNER), h, n=lambda t: about(-d.at(t)[0] / D, (.6, -.2, -.6)), e=lambda t: about(-d.at(t)[0] / D, (.9, 0, .5)))
    a.key(.54, hips=(.05, SEAT_Y, .01), hr=(-6, 24, -3), lean=8, turn=20, bend=-5, look=(18, 62, 0), clL=(0, 8), fL='open')
    # the left leg out
    a.key(.40, plantL=(.13, .60, 5), liftL=FLOOR, pitchL=-10, kneeL=9); a.key(.56, plantL=(.36, .46, 28), liftL=.36, pitchL=4, kneeL=20); a.key(.72, plantL=(.74, .24, 46), liftL=.40, pitchL=10)
    a.key(.90, plantL=(1.06, -.02, 44), liftL=.03, pitchL=-10); a.key(.94, liftL=0, pitchL=0, kneeL=10)
    a.key(.76, hips=(.14, SEAT_Y + .01, -.01), hr=(0, 42, -2), lean=22, turn=10, bend=-4, look=(22, 58, 0), clL=(4, 4))
    a.key(.96, hips=(.32, SEAT_Y + .04, -.05), hr=(8, 46, -4), lean=44, turn=0, bend=-8, look=(26, 50, -6))            # nose over the toes, ready to stand
    a.key(1.18, hips=(.66, .755, -.04), hr=(6, 44, -6), lean=46, bend=-8, look=(22, 46, -6), armR=(30, 38, 0, 50))
    a.key(1.42, hips=(1.00, .875, -.10), hr=(2, 38, -2), lean=26, bend=0, look=(10, 36, 0), armR=(30, 40, 0, 50), fR='relax', pole=(.6, -1, -.5))
    # the right one follows
    a.key(.60, plantR=(-.10, .64, -6), liftR=FLOOR, pitchR=-20); a.key(.78, plantR=(0, .52, 10), liftR=FLOOR + .05, pitchR=0); a.key(.92, plantR=(.14, .40, 24), liftR=FLOOR, pitchR=0)
    a.key(1.12, pitchR=14, plantR=(.14, .40, 24)); a.key(1.24, plantR=(.22, .36, 28), liftR=FLOOR + .10, pitchR=40); a.key(1.40, plantR=(.60, .22, 30), liftR=.44, pitchR=24)
    a.key(1.56, plantR=(.80, .14, 34), liftR=.20, pitchR=0); a.key(1.70, plantR=(.90, .08, 34), liftR=0, pitchR=0)
    a.key(1.66, hips=(1.04, .93, -.08), hr=(0, 32, 0), lean=8, look=(0, 30, 0), armR=(12, 26, 0, 30)); a.key(1.86, armR=(6, 12, 0, 22))
    top = [(.92, 0), (1.06, 1), (1.24, 1), (1.42, 0)]; a.key(1.5, armL=(26, 16, 0, 44)); a.key(.90, poleL=(1, .2, -.2)); a.key(1.50, poleL=(1, .2, -.2)); a.key(1.70, poleL=(.6, -1, -.5))
    tie(a, 'L', lambda t: door_pt(d.at(t)[0], .72, 1.02, -.05), top, n=(0, -1, .1), e=(.5, -.1, .8)); a.key(1.1, fL='flat')
    # clear of the door, and it is pushed shut
    a.step('L', 1.70, 1.90, 1.58, -.46, 20, lift=.05); a.step('R', 1.90, 2.08, 1.38, -.68, -10, lift=.05)
    a.key(1.94, hips=(1.42, .94, -.44), hr=(0, 24, 0), lean=4, look=(8, 18, 0), turn=0, armL=(20, 12, 0, 40), armR=(14, 10, 0, 34), fL='relax')
    a.key(2.20, hips=(1.52, .93, -.50), hr=(2, -8, 0), lean=8, turn=16, look=(12, -16, 0), fR='flat', armL=(0, 10, 0, 22)); a.key(2.44, hips=(1.46, .93, -.50), hr=(2, -26, 0), lean=12, turn=24, look=(14, -40, 0), clR=(0, 14))
    push = [(2.14, 0), (2.32, 1), (2.40, 1), (2.54, 0)]
    tie(a, 'R', lambda t: door_pt(d.at(t)[0], DLEN - .10, 1.0, OUTER), push, n=lambda t: about(-d.at(t)[0] / D, (-1, 0, .1)), e=lambda t: about(-d.at(t)[0] / D, (-.1, .9, -.4)))
    a.key(2.75, hips=(1.50, .945, -.50), hr=(0, -10, 0), lean=2, turn=0, look=(2, 0, 0), armL=(2, 6, 0, 16), armR=(6, 7, 0, 20), f='relax', clR=(0, 0))
    for n, k in (('doortopL', top), ('doorpullL', h), ('doorpushR', push)): a.curve(n, [(0, 0)] + k + [(2.75, 0)])
    a.curve('seat', [(0, 1), (.8, 1), (1.2, 0), (2.75, 0)])
    for t, s in ((.92, .7), (1.70, .6), (1.90, .4), (2.08, .4)): a.event(t, 'foot', s=s)
    a.event(.32, 'open').event(1.80, 'free').event(2.16, 'shut'); return a


def build(cal, ppl):
    va, vb, vd = victim_a(ppl), victim_b(ppl), victim_dead(ppl)
    return [scared(ppl), va, vb, vd, jack_a(cal, joints(ppl, va.bake())), jack_b(cal, joints(ppl, vb.bake())), jack_dead(cal, joints(ppl, vd.bake())), drive(cal), enter(cal), exit_(cal)]
