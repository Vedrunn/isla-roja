"""On his feet: standing, walking, striding, running, sideways, backwards, crouched, jumping and coming down. The walks are made in place: the clip goes
round in one stride (phase 0: the left foot comes down; 0.5: the right), and while a foot is on the ground it goes back exactly as fast as he goes
forward, so nothing slides. The game goes round them by the way he has gone (meta 'stride': metres a cycle) and blends neighbours at the same phase."""
import math
from mathutils import Vector
from kit import Actor, SGN, ss, lerp, clamp
from skel import E, D

TAU = 2 * math.pi


def herm(u, a, va, b, vb):      # from a to b over u 0..1, leaving with speed va and arriving with vb (per unit of u)
    return (2 * u ** 3 - 3 * u * u + 1) * a + (u ** 3 - 2 * u * u + u) * va + (3 * u * u - 2 * u ** 3) * b + (u ** 3 - u * u) * vb


def bump(u, at, w0, w1):        # 0..1..0, top at `at`, w0 wide before and w1 after
    x = (u - at) / (w0 if u < at else w1); return 0 if abs(x) >= 1 else (math.cos(math.pi * x) + 1) / 2


def gait(sk, name, speed, T, duty, *, way=0, hip=0, toes=None, y=.945, bob=.02, low=0.0, lean=4, width=.085, reach=.5, strike=-18, heel=44, kick=1.15, lift=.06, when=.3,
         hipyaw=8, chest=9, list_=3.5, sway=.02, arm=30, armc=2, elbow=(22, 50), out=7, armtw=0, f='relax', look=0, knee=6, back=False, tiptoe=0.0, pitchh=4, hang=None, lag=.06, clsw=4):
    """One stride at `speed` (m/s) in T seconds, each foot down for `duty` of it. way: which way he goes relative to where he faces (degrees, to his left);
    hip, toes: how far pelvis and feet are turned that way. low: the phase (of a step) at which the hips are lowest."""
    a = Actor(sk, name, T, loop=True); a.alive = .35; S = speed * T; toes = hip if toes is None else toes
    a.meta.update(stride=round(S, 4), speed=speed)
    dirn = Vector((math.sin(way * D), 0, math.cos(way * D)))
    if hang: a.key(0, **hang)

    def foot(p, s):
        """(distance along the way, pitch, lift, toe) of a foot at its own phase p (0: it comes down)."""
        z0 = S * duty * reach; z1 = z0 - S * duty
        if p < duty:
            u = p / duty; z = z0 - S * p
            if back: pitch = lerp(16, 0, ss(u, 0, .3)) - 10 * ss(u, .8, 1)
            else: pitch = strike * (1 - ss(u, 0, .22)) + heel * ss(u, .48 if tiptoe == 0 else .2, 1.06) + tiptoe * (1 - ss(u, .5, 1))
            return z, pitch, 0, 0
        u = (p - duty) / (1 - duty); v = -S * (1 - duty)
        z = herm(u, z1, v, z0, v * .9)
        if back: pitch = lerp(-10, 16, ss(u, .1, .8)) + 14 * bump(u, .45, .4, .4)
        else:
            e = heel * ss(1, .48 if tiptoe == 0 else .2, 1.06)
            pitch = herm(min(1, u / .22), e, heel * .5, heel * kick, 0) if u < .22 else lerp(heel * kick, strike + tiptoe, ss(u, .22, .92))
        return z, pitch, lift * bump(u, when, when, 1 - when) + .012 * math.sin(math.pi * u), -8 * bump(u, .7, .4, .3)

    def hook(t, v):
        p = t / T
        for s, ph in (('L', p), ('R', (p + .5) % 1)):
            z, pitch, up, toe = foot(ph, s); sg = SGN[s]
            base = E(0, hip, 0) @ Vector((sg * width, 0, 0)); c = base + dirn * z
            v['plant' + s] = [c.x, c.z, toes + sg * 6]; v['pitch' + s] = [pitch]; v['lift' + s] = [up]; v['toe' + s] = [toe]; v['knee' + s] = [knee]
        c1, s1 = math.cos(TAU * p), math.sin(TAU * p); c2 = math.cos(2 * TAU * (p - low))
        sd = E(0, hip, 0) @ Vector((sway * math.sin(TAU * p - .25), 0, 0)); fw = dirn * (.008 * math.sin(2 * TAU * p))
        v['hips'] = [v['hips'][0] + sd.x + fw.x, y - bob * c2, v['hips'][2] + sd.z + fw.z]
        cs = math.cos(way * D); hy = hipyaw * (cs if abs(cs) > .3 else .45)
        lx, lz = lean * math.cos(way * D), lean * math.sin(way * D)
        v['hr'] = [pitchh * cs + (1.2 if bob else 0) * c2, hip - hy * c1, list_ * s1]
        v['lean'] = [v['lean'][0] + lx + 1.5 * math.cos(2 * TAU * (p - low - .05))]; v['bend'] = [v['bend'][0] - lz * .6 - list_ * .75 * s1]
        v['turn'] = [v['turn'][0] - hip + (hy + chest * (cs if abs(cs) > .3 else .4)) * math.cos(TAU * (p - .02))]
        v['look'] = [v['look'][0] + look, v['look'][1] * .6, v['look'][2]]
        if not hang:
            for s, sg in (('L', -1), ('R', 1)):      # (the arm goes with the other leg, a little late, the elbow later still)
                q = math.cos(TAU * (p - lag)) * sg; e = .5 + .5 * math.cos(TAU * (p - lag - .05)) * sg; n = v['arm' + s]
                v['arm' + s] = [armc + arm * q + n[0] * .3, out + 2.5 * (1 - q) * .5 - (3 * e if arm > 25 else 0), armtw - (arm * .14) * max(0, q), lerp(elbow[0], elbow[1], e)]
                v['cl' + s] = [0, clsw * q]
    a.hook.append(hook)
    if not hang: a.key(0, f=f)
    for s, t in (('L', 0), ('R', T / 2)): a.event(t, 'foot', side=s)
    return a


# what the arms and the trunk do when he goes crouched (a gun's own pose goes over it in the game)
def idle(sk):
    """Standing: the weight on the right leg, then over to the left, breathing, the head never quite still."""
    a = Actor(sk, 'idle', 9, loop=True); a.alive = .8
    A = dict(hips=(-.028, .937, 0), hr=(-1, 3, -2.2), lean=2, bend=1.6, turn=-3, look=(1, 2, 0), armL=(1, 7, -6, 17), armR=(-3, 8, -8, 14), clL=(0, 0), clR=(-2, 0), kneeL=14, kneeR=7)
    a.key(0, **A); a.key(0, plantL=(.125, .045, 14), plantR=(-.095, -.015, -9), fL='relax', fR='relax')
    a.key(3.4, **A); a.key(1.8, look=(0, 11, 1)); a.key(3.0, look=(1, -4, 0))
    B = dict(hips=(.026, .936, .006), hr=(-1, -4, 2.2), lean=1, bend=-1.6, turn=4, look=(1, -3, 0), armL=(-3, 8, -8, 15), armR=(2, 7, -6, 19), clL=(-2, 0), clR=(0, 0), kneeL=7, kneeR=15)
    a.key(4.4, **B); a.key(7.9, **B); a.key(6.0, look=(-1, -16, -1)); a.key(7.0, look=(2, -2, 0)); a.key(9, **A)

    def breathe(t, v):
        b = math.sin(TAU * t / 4.5 - 1.2); v['lean'][0] -= .9 * b
        for s in 'LR': v['cl' + s][0] += 1.6 * b; v['arm' + s][1] += .7 * b
        v['hips'][1] += .0015 * b
    a.hook.append(breathe); return a


def base(a, t, **c):
    c = {**dict(hips=(-.028, .937, 0), hr=(-1, 3, -2.2), lean=2, bend=1.6, turn=-3, look=(1, 2, 0), armL=(1, 7, -6, 17), armR=(-3, 8, -8, 14), clL=(0, 0), clR=(-2, 0), kneeL=14, kneeR=7, f='relax', wr=(0, 0, 0)), **c}
    a.key(t, **c)


def stand(sk, name, dur):
    a = Actor(sk, name, dur); a.alive = .8; base(a, 0); a.key(0, plantL=(.125, .045, 14), plantR=(-.095, -.015, -9)); base(a, dur); return a


def watch(sk):
    """Looks at his watch (it is on the left wrist), shakes the sleeve off it first, and then up the street."""
    a = stand(sk, 'idle_watch', 4.6); a.lag = {'look': (3, .8)}
    a.key(.15, armL=(1, 7, -6, 17), look=(1, 2, 0), fL='relax'); a.key(.5, armL=(34, 18, -8, 70), look=(12, 8, 0)); a.key(.62, armL=(40, 12, -16, 84)); a.key(.75, armL=(37, 15, -12, 78))
    a.key(1.0, armL=(50, 16, -36, 100), look=(30, 16, 6), wrL=(6, 0, 30), lean=5, turn=-6, fL='loose', clL=(2, 6)); a.key(1.9, armL=(51, 16, -37, 102), look=(31, 17, 6), wrL=(6, 0, 30), lean=5, turn=-6, fL='loose', clL=(2, 6))
    a.key(2.35, look=(-2, 34, 0), armL=(40, 9, -26, 84), lean=2, turn=0); a.key(2.8, armL=(3, 8, -6, 20), wrL=(0, 0, 0), look=(-3, 42, 0), fL='relax', clL=(0, 0)); a.key(3.3, look=(-2, 38, -1), armL=(1, 7, -6, 16)); a.key(4.0, look=(0, 6, 0))
    return a


def look_round(sk):
    """Over one shoulder, then over the other, the body following the eyes."""
    a = stand(sk, 'idle_look', 5.2); a.lag = {'look': (2.8, .8)}
    a.key(.2, look=(1, 2, 0)); a.key(.75, look=(-2, 62, 2), turn=8, hr=(-1, 10, -2.2), bend=2); a.key(1.7, look=(-1, 70, 3), turn=14, hr=(-1, 13, -2), armR=(6, 8, -6, 20), armL=(-6, 9, -4, 14))
    a.key(2.5, look=(0, -20, 0), turn=-6, hr=(-1, -2, 0), hips=(0, .938, 0)); a.key(3.0, look=(-2, -58, -2), turn=-16, hr=(-1, -9, 1.8), hips=(.02, .937, 0), bend=-1, armL=(7, 8, -6, 22), armR=(-6, 9, -4, 14)); a.key(3.9, look=(1, -64, -3), turn=-18, hr=(-1, -10, 2), hips=(.022, .937, 0), bend=-1)
    return a


def stretch(sk):
    """Rolls his shoulders and works the stiffness out of his neck, a hand up to it."""
    a = stand(sk, 'idle_neck', 4.8); a.lag = {'look': (2.8, .8)}
    a.key(.2, armR=(-3, 8, -8, 14), clR=(-2, 0), fR='relax', clL=(0, 0)); a.key(.8, armR=(96, 40, 10, 112), look=(12, -6, -10), lean=4, clR=(12, 4), fR='open')
    a.key(1.2, armR=(112, 52, 16, 132), look=(20, -10, -16), clR=(16, 0), fR=('relax', 'claw', .5), bend=3); a.key(1.6, armR=(108, 50, 16, 128), look=(22, 6, -20)); a.key(2.0, armR=(113, 53, 16, 133), look=(14, 14, 14)); a.key(2.35, armR=(110, 50, 16, 130), look=(-8, 8, 16), lean=0)
    w = [(.75, 0), (1.15, 1), (2.4, 1), (2.8, 0)]
    for t, k in w: a.key(t, ikR=k)
    a.key(0, oriR=0, poleR=(1.2, .15, .25)); a.key(.75, oriR=0); a.key(1.15, oriR=.8); a.key(2.4, oriR=.8); a.key(2.8, oriR=0)
    a.key(.75, handR=(-.16, 1.50, .10), eR=(.5, .8, -.2), nR=(.5, 0, -.9)); a.key(1.0, handR=(-.18, 1.62, -.05)); a.key(1.2, handR=(-.07, 1.53, -.165), eR=(.85, .35, -.4), nR=(.45, -.1, .9)); a.key(1.6, handR=(-.06, 1.50, -.17)); a.key(2.0, handR=(-.075, 1.55, -.178)); a.key(2.35, handR=(-.07, 1.515, -.18), eR=(.85, .35, -.4), nR=(.45, -.1, .9)); a.key(2.58, handR=(-.21, 1.54, -.09)); a.key(2.8, handR=(-.24, 1.40, .12), eR=(.3, .9, .1), nR=(.6, 0, -.6))      # (out to the side first, off the neck)
    a.key(2.9, armR=(50, 26, 0, 70), look=(0, 0, 4), clR=(6, 0), fR='relax'); a.key(3.3, armR=(0, 10, -8, 18), clL=(13, -6), clR=(13, -6), lean=-1); a.key(3.7, clL=(2, -10), clR=(0, -10), lean=1); a.key(4.1, clL=(-2, 2), clR=(-3, 0), look=(1, 2, 0))
    return a


def crouch(sk):
    """Down on the balls of his feet, the left foot ahead, the back long and the head up."""
    a = Actor(sk, 'crouch', 5, loop=True); a.alive = 1
    a.key(0, hips=(0, .575, -.05), hr=(14, -14, 0), lean=20, turn=8, look=(0, 0, 0), plantL=(.13, .20, 8), plantR=(-.13, -.22, -14), pitchR=34, pitchL=0, kneeL=10, kneeR=12, armL=(44, 12, -10, 62), armR=(26, 14, -10, 62), f='loose')

    def breathe(t, v):
        b = math.sin(TAU * t / 2.5); v['lean'][0] -= .8 * b; v['hips'][1] += .004 * math.sin(TAU * t / 5)
        for s in 'LR': v['cl' + s][0] += 1.4 * b
    a.hook.append(breathe); return a


def jump(sk):
    """In the air, from the push (0) to the ground coming up (0.74 s: the game reads it by how fast he is going up or down)."""
    a = Actor(sk, 'jump', .74); a.alive = 0; a.key(0, fk=1, ground=0)
    a.key(0, hips=(0, .985, 0), hr=(4, 0, 0), lean=6, look=(-4, 0, 0), legL=(-6, 4, 0, 6), legR=(26, 4, 0, 34), footL=(44, 0, 0), footR=(24, 0, 0), armL=(58, 16, 0, 62), armR=(38, 18, 0, 66), f='loose', cl=(10, 4))
    a.key(.16, hips=(0, .97, 0), lean=10, legL=(4, 5, 0, 44), legR=(60, 5, 0, 78), footL=(30, 0, 0), footR=(12, 0, 0), armL=(64, 34, 0, 58), armR=(30, 42, 0, 60), cl=(12, 2))
    a.key(.37, hips=(0, .95, 0), hr=(6, 0, 0), lean=14, look=(6, 0, 0), legL=(30, 6, 0, 72), legR=(66, 6, 0, 84), footL=(16, 0, 0), footR=(4, 0, 0), armL=(44, 50, 0, 46), armR=(24, 56, 0, 46), f='open')
    a.key(.58, hips=(0, .955, 0), lean=10, look=(14, 0, 0), legL=(34, 5, 0, 42), legR=(44, 5, 0, 46), footL=(10, 0, 0), footR=(6, 0, 0), armL=(26, 48, 0, 40), armR=(20, 50, 0, 40), cl=(6, 0))
    a.key(.74, hips=(0, .95, 0), hr=(4, 0, 0), lean=8, look=(16, 0, 0), legL=(24, 5, 0, 24), legR=(28, 5, 0, 28), footL=(8, 0, 0), footR=(6, 0, 0), armL=(18, 38, 0, 40), armR=(14, 40, 0, 40))
    return a


def fall(sk):
    """Too long in the air: the arms go round for balance, the legs tread."""
    a = Actor(sk, 'falling', .9, loop=True); a.alive = 0; a.key(0, fk=1, ground=0, hips=(0, .95, 0), hr=(6, 0, 0), lean=12, look=(24, 0, 0), f='splay')

    def h(t, v):
        p = TAU * t / .9
        for s, o in (('L', 0), ('R', 2.4)):
            v['arm' + s] = [46 + 40 * math.cos(p + o), 66 + 26 * math.sin(p + o), 0, 34 + 14 * math.cos(p + o)]; v['cl' + s] = [12, 4]
            v['leg' + s] = [34 + 20 * math.sin(p + o), 7, 0, 46 + 18 * math.cos(p + o)]; v['foot' + s] = [12, 0, 0]
        v['bend'][0] += 4 * math.sin(p)
    a.hook.append(h); return a


def land(sk, name, deep, dur):
    """Down on the balls of his feet, the knees take it, and up again."""
    a = Actor(sk, name, dur); a.alive = .4; a.key(0, plantL=(.12, .06, 8), plantR=(-.12, -.05, -10))
    a.key(0, hips=(0, .925, 0), hr=(4, 0, 0), lean=8, look=(14, 0, 0), armL=(18, 38, 0, 40), armR=(14, 40, 0, 40), pitch=16, f='open', cl=(8, 0)); a.key(.05, pitch=0)
    a.key(.12 + .05 * deep, hips=(0, .925 - .20 - .20 * deep, -.05 - .04 * deep), hr=(10 + 8 * deep, 0, 0), lean=18 + 18 * deep, look=(12, 0, 0), armL=(26 + 24 * deep, 26, 0, 46), armR=(10 + 30 * deep, 30, 0, 50), cl=(-4, 4), hard=False)
    a.key(.24 + .16 * deep, hips=(0, .80 - .12 * deep, -.04), lean=16 + 10 * deep, armL=(30, 18, 0, 50), armR=(12, 20, 0, 46))
    a.key(dur, hips=(0, .937, 0), hr=(-1, 2, 0), lean=2, look=(1, 0, 0), armL=(1, 7, -6, 17), armR=(-3, 8, -8, 14), f='relax', cl=(0, 0)); a.event(0, 'foot', side='L'); return a


CR = dict(hang=dict(armL=(46, 12, -10, 64), armR=(26, 14, -10, 64), f='loose'), bob=.012, hipyaw=5, chest=4, list_=2, width=.11, look=0, knee=10, pitchh=14)


def build(cal, ppl):
    w = [idle(cal), watch(cal), look_round(cal), stretch(cal), crouch(cal), jump(cal), fall(cal), land(cal, 'land', 0, .5), land(cal, 'land_hard', 1, .95)]
    w.append(gait(cal, 'walk', 1.45, 1.04, .61, y=.932, bob=.018, low=.02, lean=3, arm=20, elbow=(14, 32), hipyaw=6, chest=7, reach=.46))
    w.append(gait(cal, 'stride', 2.5, .80, .54, y=.906, bob=.022, low=.03, lean=7, arm=34, armc=4, elbow=(26, 64), hipyaw=10, chest=11, list_=4, heel=52, strike=-22, width=.07, reach=.45, f='loose', lift=.075))
    w.append(gait(cal, 'run', 5.6, .66, .28, y=.872, bob=.036, low=.14, lean=13, arm=44, armc=-4, elbow=(74, 96), hipyaw=13, chest=13, list_=5, heel=56, strike=-6, kick=1.55, lift=.30, when=.36, width=.05, reach=.43, f='loose', out=12, armtw=-6, sway=.012, lag=.03, clsw=8, pitchh=6))
    w.append(gait(cal, 'back', 2.0, .80, .58, way=180, y=.905, bob=.015, low=.05, lean=-4, arm=14, elbow=(26, 40), back=True, hipyaw=6, chest=4, reach=.5, lift=.05, when=.5, width=.10, pitchh=-3))
    w.append(gait(cal, 'left', 2.2, .78, .56, way=90, hip=50, toes=50, y=.90, bob=.016, low=.04, lean=4, arm=12, elbow=(28, 44), hipyaw=8, width=.24, knee=10, reach=.5, strike=-8, heel=34, lift=.05))
    w.append(gait(cal, 'right', 2.2, .78, .56, way=-90, hip=-50, toes=-50, y=.90, bob=.016, low=.04, lean=4, arm=12, elbow=(28, 44), hipyaw=8, width=.24, knee=10, reach=.5, strike=-8, heel=34, lift=.05))
    w.append(gait(cal, 'cwalk', 1.4, .92, .62, y=.60, lean=20, heel=40, strike=-8, reach=.52, lift=.05, **CR))
    w.append(gait(cal, 'cback', 1.4, .92, .62, way=180, back=True, y=.60, lean=-20, reach=.5, lift=.05, when=.5, **{**CR, 'pitchh': -14}))
    for n, s in (('cleft', 1), ('cright', -1)): w.append(gait(cal, n, 1.4, .92, .6, way=90 * s, hip=48 * s, toes=48 * s, y=.60, lean=3, heel=30, strike=-4, reach=.5, lift=.05, **{**CR, 'width': .22}))
    for a in w:
        if a.name in ('cleft', 'cright'): a.key(0, lean=20)
    return w
