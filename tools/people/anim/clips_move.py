"""On his feet: standing, walking, striding, running, sideways, backwards, crouched, jumping and coming down. The walks are made in place: the clip goes
round in one stride (phase 0: the left foot comes down; 0.5: the right), and while a foot is on the ground it goes back exactly as fast as he goes
forward, so nothing slides. The game goes round them by the way he has gone (meta 'stride': metres a cycle) and blends neighbours at the same phase."""
import math
from mathutils import Vector
from kit import Actor, SGN, ss, lerp, clamp
from skel import E, D
from stride import walks

TAU = 2 * math.pi


def herm(u, a, va, b, vb):      # from a to b over u 0..1, leaving with speed va and arriving with vb (per unit of u)
    return (2 * u ** 3 - 3 * u * u + 1) * a + (u ** 3 - 2 * u * u + u) * va + (3 * u * u - 2 * u ** 3) * b + (u ** 3 - u * u) * vb


def bump(u, at, w0, w1):        # 0..1..0, top at `at`, w0 wide before and w1 after
    x = (u - at) / (w0 if u < at else w1); return 0 if abs(x) >= 1 else (math.cos(math.pi * x) + 1) / 2


def gait(sk, name, speed, T, duty, *, way=0, hip=0, toes=None, y=.945, bob=.02, low=0.0, lean=4, width=.085, reach=.5, strike=-18, heel=44, kick=1.15, lift=.06, when=.3,
         hipyaw=8, chest=9, list_=3.5, sway=.02, arm=30, armc=2, elbow=(22, 50), out=7, armtw=0, f='relax', look=0, knee=6, back=False, tiptoe=0.0, pitchh=4, hang=None, lag=.06, clsw=4):
    """One stride at `speed` (m/s) in T seconds, each foot down for `duty` of it. way: which way he goes relative to where he faces (degrees, to his left);
    hip, toes: how far pelvis and feet are turned that way. low: the phase (of a step) at which the hips are lowest."""
    a = Actor(sk, name, T, loop=True, fps=60); a.alive = .35; S = speed * T; toes = hip if toes is None else toes
    a.meta.update(stride=round(S, 4), speed=speed, duty=duty)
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


# Standing: the weight is on one leg, the knee of it straight and the hip over it pushed out and up; the other leg is slack, its foot a little ahead and turned
# out. The shoulders lean back over the leg that stands and the arms simply hang.
ON_R = dict(hips=(-.043, .9495, -.004), hr=(-1, 4, -3.6), lean=3, bend=3.0, turn=-5, look=(1, 2, 0), armL=(2, 11, -10, 15), armR=(-3, 9, -10, 11), clL=(-1, 0), clR=(-3, 0), wrL=(6, 0, 0), wrR=(4, 0, 0), kneeL=16, kneeR=3)
ON_L = dict(hips=(.043, .9495, .000), hr=(-1, -4, 3.6), lean=2.5, bend=-3.0, turn=5, look=(1, -3, 0), armL=(-3, 9, -10, 11), armR=(2, 11, -10, 16), clL=(-3, 0), clR=(-1, 0), wrL=(4, 0, 0), wrR=(6, 0, 0), kneeL=3, kneeR=16)
UNDER, OUT = (.088, -.018, 8), (.128, .062, 21)       # where a foot stands under him, and where the slack one does (left; the right one is its mirror image)
foot = lambda s, p: (SGN[s] * p[0], p[1], SGN[s] * p[2])


def idle(sk):
    """Standing: the weight on the right leg, later over to the left and back (the slack foot comes in first, then he goes over onto it, then the other goes out),
    breathing, now and then a look somewhere, the head never quite still."""
    a = Actor(sk, 'idle', 16, loop=True); a.alive = .8; a.lag = {'arm': (1.1, .45), 'look': (2.6, .85)}
    a.key(0, **ON_R, f='relax', plantL=foot('L', OUT), plantR=foot('R', UNDER)); a.key(6.5, **ON_R); a.key(7.7, **ON_L); a.key(13.8, **ON_L); a.key(15.0, **ON_R); a.key(16, **ON_R, plantL=foot('L', OUT), plantR=foot('R', UNDER))
    for s, t0, p in (('L', 6.0, UNDER), ('R', 7.75, OUT), ('R', 13.3, UNDER), ('L', 15.05, OUT)): a.step(s, t0, t0 + .5, *foot(s, p), lift=.028, heel=15, strike=-3)
    for t, x in ((0, (1, 2, 0)), (1.9, (1, 2, 0)), (2.4, (-1, 24, 1)), (3.9, (0, 27, 1)), (4.4, (2, 6, 0)), (6.5, (5, 2, 0)), (7.7, (1, -3, 0)), (9.1, (1, -4, 0)), (9.6, (-1, -31, -1)), (11.3, (-1, -26, -1)), (11.8, (2, -2, 0)), (13.8, (4, -2, 0)), (15, (1, 2, 0))): a.key(t, look=x)

    def breathe(t, v):
        b = math.sin(TAU * t / 4); w = math.sin(TAU * t / 8 + 1)
        v['lean'][0] -= .8 * b; v['look'][0] -= .25 * b; v['hips'][1] += .001 * b - .001; v['hips'][2] += .004 * w; v['lean'][0] -= .25 * w; v['turn'][0] += .06 * v['look'][1]
        for s in 'LR': v['cl' + s][0] += 1.5 * b; v['arm' + s][1] += .6 * b
    a.hook.append(breathe); return a


def base(a, t, **c):
    a.key(t, **{**ON_R, 'f': 'relax', **c})


def stand(sk, name, dur):
    a = Actor(sk, name, dur); a.alive = .8; base(a, 0); a.key(0, plantL=foot('L', OUT), plantR=foot('R', UNDER)); base(a, dur); return a


def watch(sk):
    """Looks at his watch (it is on the left wrist), shakes the sleeve off it first, and then up the street."""
    a = stand(sk, 'idle_watch', 4.6); a.lag = {'look': (3, .8)}
    a.key(.15, armL=(1, 5, -10, 15), look=(1, 2, 0), fL='relax'); a.key(.5, armL=(20, 14, -10, 64), look=(12, 8, 0)); a.key(.62, armL=(25, 10, -18, 80)); a.key(.75, armL=(22, 12, -14, 74))
    a.key(1.0, armL=(27, 5, -38, 98), look=(34, 16, 6), wrL=(6, 0, 30), lean=5, turn=-6, fL='loose', clL=(2, 6)); a.key(1.9, armL=(28, 5, -39, 100), look=(35, 17, 6), wrL=(6, 0, 30), lean=5, turn=-6, fL='loose', clL=(2, 6))
    a.key(2.35, look=(-2, 34, 0), armL=(22, 8, -26, 76), lean=2, turn=0); a.key(2.8, armL=(3, 8, -6, 20), wrL=(0, 0, 0), look=(-3, 42, 0), fL='relax', clL=(0, 0)); a.key(3.3, look=(-2, 38, -1), armL=(1, 7, -6, 16)); a.key(4.0, look=(0, 6, 0))
    return a


def look_round(sk):
    """Over one shoulder, then over the other, the body following the eyes."""
    a = stand(sk, 'idle_look', 5.2); a.lag = {'look': (2.8, .8)}
    a.key(.2, look=(1, 2, 0)); a.key(.75, look=(-2, 62, 2), turn=8, hr=(-1, 10, -2.2), bend=2); a.key(1.7, look=(-1, 70, 3), turn=14, hr=(-1, 13, -2), armR=(6, 8, -6, 20), armL=(-6, 9, -4, 14))
    a.key(2.5, look=(0, -20, 0), turn=-6, hr=(-1, -2, 0), hips=(-.012, .947, 0)); a.key(3.0, look=(-2, -58, -2), turn=-16, hr=(-1, -9, 1.8), hips=(.004, .945, 0), bend=-1, armL=(7, 8, -6, 22), armR=(-6, 9, -4, 14)); a.key(3.9, look=(1, -64, -3), turn=-18, hr=(-1, -10, 2), hips=(.006, .945, 0), bend=-1)
    return a


def stretch(sk):
    """Rolls his shoulders, one after the other, and works the stiffness out of his neck."""
    a = stand(sk, 'idle_neck', 4.8); a.lag = {'look': (2.4, .8), 'arm': (1.3, .45)}
    a.key(.3, look=(1, 2, 0), clL=(-1, 0), clR=(-3, 0)); a.key(.9, look=(10, -4, -20), bend=1.5); a.key(1.5, look=(17, 3, -9)); a.key(2.1, look=(9, 8, 19), bend=4); a.key(2.6, look=(-5, 3, 8)); a.key(3.1, look=(-1, 2, 0), bend=3)
    a.key(2.5, clL=(-1, 0), clR=(-3, 0), lean=3); a.key(2.85, clL=(7, 9), clR=(5, 8)); a.key(3.2, clL=(15, 0), clR=(13, 0), lean=1); a.key(3.6, clL=(6, -11), clR=(5, -11), lean=-1, armL=(-5, 8, -4, 18), armR=(-8, 9, -4, 16)); a.key(4.1, clL=(-3, -2), clR=(-5, -2), lean=3, armL=(1, 5, -10, 15), armR=(-4, 6, -10, 11))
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
    a.key(dur, hips=(0, .943, 0), hr=(-1, 2, 0), lean=3, look=(1, 0, 0), armL=(1, 5, -10, 15), armR=(-4, 6, -10, 11), f='relax', cl=(0, 0)); a.event(0, 'foot', side='L'); return a


CR = dict(hang=dict(armL=(46, 12, -10, 64), armR=(26, 14, -10, 64), f='loose'), bob=.012, hipyaw=5, chest=4, list_=2, width=.11, look=0, knee=10, pitchh=14)


def build(cal, ppl):
    w = [idle(cal), watch(cal), look_round(cal), stretch(cal), crouch(cal), jump(cal), fall(cal), land(cal, 'land', 0, .5), land(cal, 'land_hard', 1, .95)]
    w += walks(cal)
    w.append(gait(cal, 'back', 2.2, .66, .57, way=180, y=.888, bob=.011, low=.05, lean=-4, arm=14, elbow=(26, 40), back=True, hipyaw=6, chest=4, reach=.5, lift=.05, when=.5, width=.10, pitchh=-3))
    w.append(gait(cal, 'left', 2.2, .64, .56, way=90, hip=40, toes=46, y=.870, bob=.012, low=.04, lean=4, arm=12, out=17, elbow=(28, 44), hipyaw=8, width=.23, knee=10, reach=.5, strike=-8, heel=34, lift=.05))
    w.append(gait(cal, 'right', 2.2, .64, .56, way=-90, hip=-40, toes=-46, y=.870, bob=.012, low=.04, lean=4, arm=12, out=17, elbow=(28, 44), hipyaw=8, width=.23, knee=10, reach=.5, strike=-8, heel=34, lift=.05))
    w.append(gait(cal, 'cwalk', 1.4, .92, .62, y=.60, lean=20, heel=40, strike=-8, reach=.52, lift=.05, **CR))
    w.append(gait(cal, 'cback', 1.4, .92, .62, way=180, back=True, y=.60, lean=-20, reach=.5, lift=.05, when=.5, **{**CR, 'pitchh': -14}))
    for n, s in (('cleft', 1), ('cright', -1)): w.append(gait(cal, n, 1.4, .92, .6, way=90 * s, hip=48 * s, toes=48 * s, y=.60, lean=3, heel=30, strike=-4, reach=.5, lift=.05, **{**CR, 'width': .22}))
    for a in w:
        if a.name in ('cleft', 'cright'): a.key(0, lean=20)
    return w
