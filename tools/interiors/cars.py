"""The cabins themselves, one description per car. Nothing here is shared but the parts in kit.py and fittings.py: every dashboard, seat, door and wheel has its own drawing."""
import math
import numpy as np
from kit import V, basis, fillet, smooth, spline, unit
from fittings import *

BUILD, OPEN, SHELL = {}, ('taxi', 'cabrio'), {'police': 'sedan'}
DOORS = {'sedan': dict(x0=0.5, zf=.92, zr=-.30, y0=.40, top=1.45), 'police': dict(x0=0.5, zf=.92, zr=-.30, y0=.40, top=1.45), 'coupe': dict(x0=0.5, zf=.87, zr=-.455, y0=.36, top=1.38), 'cabrio': dict(x0=0.5, zf=.88, zr=-.44, y0=.36, top=1.30),
         'taxi': dict(x0=0.5, zf=.88, zr=-.44, y0=.36, top=1.30), 'muscle': dict(x0=0.5, zf=.67, zr=-.49, y0=.33, top=1.20), 'volga': dict(x0=0.65, zf=.80, zr=-.12, y0=.45, top=1.58), 'm715': dict(x0=.6, zf=.885, zr=-.085, y0=.74, top=2.2), 'chevy': dict(x0=0.6, zf=.93, zr=-.125, y0=.33, top=1.58)}
CH, IV, BK, RB = ('chrome', 'chrome'), ('plastic', 'knob'), ('plastic', 'black'), ('rubber', 'rubber')


def car(f):
    BUILD[f.__name__] = f
    return f


def both(f):
    for s in (1, -1):
        f(s)


@car
def sedan(C):
    """The four-door of 1957: a hood over three dials, a fluted aluminium band right across, a bench of cloth between vinyl bolsters."""
    foot = lambda x: C.shell.foot(min(abs(x), 0.8)) or (1.069, 0.70)
    D = DOORS['sedan']
    # ---- floor and what is on it
    S = floor(C, 0.80, [(-0.62, 0.60), (-0.64, 0.462, .05), (0.60, 0.452, .1), (0.80, 0.462, .10), (0.985, 0.66, .04), (0.995, 1.00)], tunnel=(0.085, 0.15), mats=(('carpet', 'carpet'), ('liner', 'under')), split=4)
    mat(C, S, 0.17, 0.70, S.at(0.28), S.at(0.80)); mat(C, S, -0.70, -0.17, S.at(0.28), S.at(0.80)); mat(C, S, 0.19, 0.66, S.at(-0.60), S.at(-0.36)); mat(C, S, -0.66, -0.19, S.at(-0.60), S.at(-0.36))
    both(lambda s: sill(C, s, -1.02, 0.94, 0.80, 0.915, 0.462))
    # ---- dashboard
    LIP, TOP = 0.805, 1.036

    def sec(x):
        f, k = foot(x), smooth(0.62, 0.80, abs(x))
        z = -0.045 * k
        return [(0.95, 0.83), (0.70 + z, 0.80, .01), (0.672 + z, LIP, .015), (0.655 + z, 0.868, .012), (0.664 + z, 0.878, .003), (0.676 + z, 0.978, .003), (0.640 + z, 0.990, .012), (0.660 + z, TOP - 0.006, .028), (min(0.80, f[1] - 0.03), min(TOP + 0.012, f[0] - 0.012), .05), (f[1] + 0.03, f[0] - 0.006)]
    dash(C, np.unique(np.concatenate([np.linspace(-0.80, 0.80, C.seg(26, 10) + 1), [-0.7, 0.7]])), dash_top(C, sec), [('plastic', 'under'), ('paint', 'dash'), ('paint', 'dash'), ('chrome', 'chrome'), ('brushed', 'metal'), ('paint', 'dash'), ('pad', 'pad'), ('pad', 'pad'), ('pad', 'pad')])
    if C.lod == 0:                                                        # the flutes of the band
        for i in range(9):
            y = 0.887 + i * 0.0105
            for a, b in ((-0.785, -0.695), (-0.305, 0.215), (0.625, 0.785)):
                q = [C.face(x, y)[0] + V(0, 0, -0.0006) for x in np.linspace(a, b, 12 if a == -0.305 else 3)]
                C.tube(q, 0.0032, ('brushed', 'metal'), sides=5, caps=False)
    for y in (0.873, 0.982):
        C.tube([C.face(x, y)[0] for x in np.linspace(-0.79, 0.79, C.seg(20, 8))], 0.0038, CH, sides=6, caps=False)
    # the hood over the dials: the big one in the middle stands higher
    n = unit(V(0, 0.16, -1))
    o = spline([(-0.205, -0.050), (-0.200, 0.018), (-0.158, 0.048), (-0.108, 0.058), (-0.066, 0.092), (0, 0.106), (0.066, 0.092), (0.108, 0.058), (0.158, 0.048), (0.200, 0.018), (0.205, -0.050), (0.150, -0.066), (0, -0.070), (-0.150, -0.066)], C.seg(64, 24), closed=True)
    at = pod(C, V(0.42, 0.962, 0.612), n, o, 0.12, [('paint', 'dash'), CH, ('brushed', 'metal')], lip=0.009, sink=0.026, grow=0.012)
    C.dial('sedan_speed', at(0, 0.014, 0.003), n, 0.071, bezel=0.007, value=0, moves='speed')
    C.dial('sedan_temp', at(-0.134, -0.006, 0.003), n, 0.038, bezel=0.005, value=0.42)
    C.dial('sedan_fuel', at(0.134, -0.006, 0.003), n, 0.038, bezel=0.005, value=0.3, moves='fuel')
    for a, m in ((-0.085, 'knob'), (0.085, 'red')):
        C.dome(at(a, 0.040), n, 0.0045, 0.003, ('plastic', m), seg=10)
    # knobs
    for x, y, l in ((0.705, 0.932, 'l_lights'), (0.180, 0.932, 'l_wiper'), (0.085, 0.838, 'l_lighter')):
        p, m = C.face(x, y)
        C.knob(p, m, mat=IV if l != 'l_lighter' else BK, label=l, below=0.024)
    p, m = C.face(0.695, 0.838); C.knob(p, m, r=0.010, long=0.022, mat=BK, label='l_brake', below=0.024)
    p, m = C.face(0.205, 0.838)                                             # the ignition, its key in it
    C.lathe([(0.016, 0), (0.016, 0.004), (0.012, 0.007), (0, 0.007)], p, m, CH, seg=16)
    C.box(p + m * 0.018, (0.003, 0.022, 0.024), ('brushed', 'metal'), r=0.001); C.tube(np.stack([p[0] + 0.011 * np.cos(np.linspace(0, 6.28, 14)), p[1] - 0.022 + 0.011 * np.sin(np.linspace(0, 6.28, 14)), np.full(14, p[2] - 0.024)], 1), 0.0012, CH, sides=4) if not C.lod else None
    # the middle: radio, clock over it, heater, ashtray
    p, m = C.face(0.0, 0.925)
    rot = np.array(basis(m))
    C.box(p + m * 0.004, (0.262, 0.074, 0.014), CH, r=0.004, rot=rot); C.picture('sedan_radio', p + m * 0.0115, m, 0.170, 0.036, slot='lit')
    for s, x in ((1, -0.107), (-1, 0.107)):
        C.knob(p + m * 0.011 + V(x, 0, 0), m, r=0.0135, long=0.013, stem=0.004, mat=IV); C.lathe([(0.018, 0), (0.0185, 0.004), (0.0145, 0.006)], p + m * 0.011 + V(x, 0, 0), m, CH, seg=16)
    for i in range(5):
        C.box(p + m * 0.013 + rot[1] * -0.026 + V((i - 2) * 0.030, 0, 0), (0.024, 0.010, 0.010), IV, r=0.002, rot=rot)
    p, m = C.face(-0.0, 0.838)
    rot = np.array(basis(m)); C.box(p + m * 0.002 + V(-0.065, 0, 0), (0.118, 0.048, 0.008), CH, r=0.003, rot=rot); C.picture('sedan_heat', p + m * 0.007 + V(-0.065, 0, 0), m, 0.108, 0.038)
    for dx, dy in ((-0.082, 0.004), (-0.040, -0.0115)):
        C.box(p + m * 0.011 + V(dx, dy, 0), (0.007, 0.010, 0.014), IV, r=0.002, rot=rot)
    p, m = C.face(-0.225, 0.928); C.dial('sedan_clock', p + m * 0.002, m, 0.034, bezel=0.006)
    # the glove box
    p, m = C.face(-0.50, 0.926); lid(C, p + m * 0.001, m, 0.36, 0.086, ('paint', 'dash'), corner=0.008); C.text('Deluxe', p + m * 0.0045 + V(0.0, -0.012, 0), m, 0.050, CH, slant=0.1)
    p, m = C.face(-0.30, 0.838); ashtray(C, p, m, 0.11, 0.036)
    # speaker in the top
    z = foot(0)[1] - 0.13; h, m = C.hit((0, 1.2, z), (0, -1, 0)); speaker(C, h, m, 0.24, 0.085, ('mesh', 'pad'), CH, up=(0, 0, 1))
    # ---- wheel, column, pedals
    H = Helm(C)
    H.rim(); H.hub([(0.0, -0.035), (0.034, -0.034), (0.037, -0.020), (0.036, 0.000), (0.047, 0.004), (0.049, 0.010), (0.043, 0.016), (0.034, 0.020), (0.026, 0.0225), (0.024, 0.021), (0.022, 0.0225), (0, 0.026)], [('plastic', 'wheel'), CH, ('plastic', 'accent')], cells=[0, 0, 0, 1, 1, 1, 0, 1, 1, 1, 2])
    for a in (8, 172):
        H.spoke(a, 0.034, H.R - 0.004, 0.0, -0.002, 0.021, 0.013, 0.42)
    H.ring(0.112, 0.012, a0=180, a1=360)
    for a in (198, 270, 342):
        H.spoke(a, 0.044, 0.112, 0.010, 0.012, 0.0055, 0.004, 0.6, CH, n=4)
    H.column(0.44); H.stalk(1, 0.075, 0.135, 0.012, 0.012); H.stalk(-1, 0.105, 0.165, 0.055, 0.015, kr=0.013, kl=0.034)
    pad_pedal(C, V(0.42, 0.632, 0.862), 0.085, 0.062, arm_top=V(0.42, 0.83, 0.93)); pad_pedal(C, V(0.555, 0.632, 0.862), 0.062, 0.062, arm_top=V(0.55, 0.83, 0.93)); gas_pedal(C, V(0.278, 0.482, 0.795), V(0.272, 0.60, 0.925))
    # ---- seats
    base = 0.708
    def bench(z0, z1, y, low, back, x, sag, rake=0.09, rear=False):
        """cushion from z0 (front) to z1, its top at y; the back rises from z1 to height `back`."""
        mt = ('stripe', 'insert')
        t = C.cushion([(z1 - 0.02, low), (z0, low, .02), (z0 + 0.012, y - 0.03, .045), (z0 - 0.10, y + 0.004, .10), (z1 + 0.02, y - 0.035, .05), (z1 - 0.05, y - 0.05)], -x, x, end=0.045, crown=0.006,
                      zones=[dict(s=(0.20, -0.02), x=(-x + 0.13, x - 0.13), mat=mt, w=0.085, deep=0.007, pipe='piping')], sag=sag)
        b = C.cushion([(z1 + 0.02, y - 0.10), (z1 + 0.005, y - 0.02, .03), (z1 - rake, back - 0.02, .055), (z1 - rake - 0.105, back - 0.03, .05), (z1 - rake - 0.06, y - 0.22)], -x, x, end=0.05, crown=0.006,
                      zones=[dict(s=(0.10, 0.455 if not rear else 0.42), x=(-x + 0.13, x - 0.13), mat=mt, w=0.085, deep=0.007, pipe='piping'), dict(s=(0.60, 1.2), mat=('vinyl', 'card'))], sag=[(q[0], 0.24, q[2] * 0.6, q[3]) for q in sag])
        for xx in (-0.09, 0.09) if rear else ():
            pass
        return t, b
    bench(0.295, -0.155, base + 0.008, 0.53, 1.105, 0.775, [(0.42, 0.34, 0.010, 0.15), (-0.42, 0.34, 0.006, 0.15)])
    C.box(V(0, 0.505, 0.06), (1.42, 0.05, 0.42), BK, r=0.01)
    if not C.lod:                                                          # a robe cord behind the front seat, two ashtrays' worth of travelling comfort
        C.tube(spline([(-0.56, 0.93, -0.352), (-0.30, 0.905, -0.375), (0, 0.90, -0.378), (0.30, 0.905, -0.375), (0.56, 0.93, -0.352)], 24), 0.007, ('cloth', 'piping'), sides=6)
    bench(-0.45, -0.93, 0.715, 0.46, 1.075, 0.785, [(0.38, 0.36, 0.006, 0.15), (-0.38, 0.36, 0.006, 0.15)], rake=0.075, rear=True)
    side = lambda z: (C.shell.side(1.085, z, 1, 0, False) or 0.40) - 0.004
    shelf(C, 1.062, -0.95, 0.80, lambda x: C.shell.foot(min(abs(x), 0.56), False, .5), w=lambda z: 0.80 if z > -1.0 else float(np.interp(z, [-1.2, -1.0], [0.60, 0.80])))
    both(lambda s: speaker(C, V(s * 0.46, 1.064, -1.06), V(0, 1, 0), 0.17, 0.11, ('mesh', 'card2'), CH, up=(0, 0, 1)) if s > 0 else None)
    if not C.lod:
        C.picture('paper', V(-0.32, 1.064, -1.06), V(0.02, 1, 0), 0.26, up=(0.3, 0, 1), lift=0.004, bend=0.004)
    # ---- doors and sides
    X = lambda y, z: 0.800 + 0.016 * smooth(1.05, 0.72, y) - 0.004 * smooth(0.6, 0.48, y)
    cv = [0.475, lambda f: 0.62 + 0.0 * f, lambda f: 0.795 + 0.035 * f, lambda f: 0.925 + 0.02 * f, 1.052]
    bands = [dict(mat=('carpet', 'carpet'), n=2), dict(mat=('vinyl', 'card'), puff=0.006), dict(mat=('stripe', 'insert'), w=0.085, deep=0.006, n=5), dict(mat=('vinyl', 'card'), puff=0.004)]
    strips = [(1, 0.0045, CH), (2, 0.006, CH, 1.4), (3, 0.0045, CH)]
    front = (D['zr'] + 0.012, D['zf'] - 0.012)

    def garnish(s, a, b, part):
        C.part = part
        z = np.linspace(a, b, C.seg(14, 4) + 1)
        P = []
        for zz in z:
            o = min(C.shell.side(1.075, zz, 1, 0.4, True) or 0.86, 0.90)
            P.append([V(s * 0.799, 1.048, zz), V(s * 0.796, 1.060, zz), V(s * 0.803, 1.068, zz), V(s * max(o + 0.004, 0.81), 1.070, zz)])
        C.grid(np.array(P), ('paint', 'garnish'), toward=V(0, 2.5, 0))
        C.part = 'body'

    def door(s, a, b, part, rear=False):
        C.part = part
        at = C.card(s, lambda y: a, lambda y: b, X, cv, bands, strips=strips)
        C.part = part
        L = b - a
        p, m = at(0.47 if not rear else 0.40, 0.86); armrest(C, s, a + L * (0.28 if not rear else 0.22), a + L * (0.62 if not rear else 0.60), 0.815, X(0.815, 0), base=CH, ash=rear)
        p, m = at(0.74 if not rear else 0.86, 0.965); handle(C, p, m, a=(180 if s > 0 else 0) if not rear else (180 if s > 0 else 0), mat=CH)
        p, m = at(0.80 if not rear else 0.80, 0.745); crank(C, p, m, a=(215 if s > 0 else -35), knob=IV)
        C.lathe([(0.006, 0), (0.0065, 0.018), (0.005, 0.024), (0, 0.025)], V(s * 0.812, 1.068, a + 0.09), V(0, 1, 0), IV, seg=10)
        garnish(s, a, b, part)
        C.part = 'body'
    door(1, *front, 'door'); door(-1, *front, 'body')
    both(lambda s: door(s, -0.955, D['zr'] - 0.012, 'body', True))
    for s in (1, -1):
        pt = 'door' if s > 0 else 'body'
        if s > 0:
            shut(C, s, D['zr'] + 0.003, -1, D['y0'] + 0.01, 1.045, lambda y, z: X(y, z) + 0.004, 'door', latch=0.80); shut(C, s, D['zf'] - 0.003, 1, D['y0'] + 0.01, 1.045, lambda y, z: X(y, z) + 0.004, 'door')
            shut(C, s, D['zr'] - 0.004, 1, 0.42, 1.045, lambda y, z: X(y, z) + 0.004, 'body'); shut(C, s, D['zf'] + 0.004, -1, 0.42, 1.045, lambda y, z: X(y, z) + 0.004, 'body')
        # the kick panel ahead of the door
        C.card(s, lambda y: D['zf'] + 0.010, lambda y: 0.99, X, [0.47, 0.98], [dict(mat=('vinyl', 'card'), n=3)], nz=4)
    quarter(C, -1.13, -0.957, 0.70, 1.052, 0.797)
    # ---- overhead
    glasshouse(C, 1.055, D, soft=lambda m: m[:, 2] < -0.50); bows(C, (0.42, 0.14, -0.14, -0.42, -0.66), 0.58)
    r = C.shell.roof(0.40, 0.60) or 1.5
    visor(C, 1, 0.16, 0.60, 0.645, r - 0.034, tuck='permit'); visor(C, -1, 0.16, 0.60, 0.645, r - 0.034)
    y = C.shell.roof(0, 0.62); mirror(C, V(0, y - 0.085, 0.60), 0.215, 0.054, arm=V(0, y - 0.012, 0.665)); lamp(C, V(0, (C.shell.roof(0, -0.1)) - 0.010, -0.1), V(0, -1, 0))
    both(lambda s: windlace(C, s, [(0.808, 1.06, -0.30), (0.758, 1.20, -0.30), (0.705, 1.36, -0.30)], part='body'))
    C.meta['trims'] = [dict(seat='#c9bfa4', insert='#8f9c94', piping='#ded5bd', carpet='#4a4a44', liner='#c4bda8', wheel='#d8d0b8', dash='paint1', pad='#3c4644', knob='#e2d8bc', card='#c9bfa4', card2='#5b6660', accent='#7d2a22', garnish='paint1'),
                       dict(seat='#1e1d1c', insert='#a9a08c', piping='#c9c0a8', carpet='#2c2926', liner='#b9b29d', wheel='#1a1a1a', dash='paint1', pad='#1c1c1c', knob='#e2d8bc', card='#23211f', card2='#3a3733', accent='#a03325', garnish='paint1'),
                       dict(seat='#5a2320', insert='#b39f86', piping='#cbb89c', carpet='#3a1f1b', liner='#c2b69c', wheel='#d9ceb2', dash='paint1', pad='#3b1c19', knob='#dfd2b2', card='#64302a', card2='#54302b', accent='#c9a24a', garnish='paint1')]


@car
def coupe(C):
    """The hardtop of 1955: two equal fans under one roll of padding, the dials in the left one and the loudspeaker in the right, and a panel of little squares between them."""
    foot = lambda x: C.shell.foot(min(abs(x), 0.8)) or (1.069, 0.70)
    D = DOORS['coupe']
    S = floor(C, 0.80, [(-0.50, 0.58), (-0.52, 0.462, .05), (0.60, 0.452, .1), (0.80, 0.462, .10), (0.985, 0.66, .04), (0.995, 1.00)], tunnel=(0.09, 0.16), mats=(('carpet', 'carpet'), ('liner', 'under')), split=4)
    mat(C, S, 0.20, 0.66, S.at(0.30), S.at(0.80), swap=False)
    both(lambda s: sill(C, s, -0.50, 0.90, 0.80, 0.915, 0.462))

    def sec(x):
        k = smooth(0.62, 0.80, abs(x))
        z = -0.05 * k
        b = 0.018 * (np.exp(-((x - 0.42) / 0.19) ** 4) + np.exp(-((x + 0.42) / 0.19) ** 4))        # the two bubbles
        f = foot(x)
        return [(0.95, 0.84), (0.72 + z, 0.795, .01), (0.690 + z, 0.792, .012), (0.668 + z - b, 0.858, .022), (0.690 + z - b * 0.5, 0.925, .012), (0.690 + z - b, 0.985, .010), (0.646 + z - b * 1.4, 0.998 + b * 0.5, .016), (0.668 + z - b, 1.030 + b, .026), (0.80 + z * 1.4, 1.046, .05), (f[1] + 0.03, f[0] - 0.006)]
    dash(C, np.linspace(-0.80, 0.80, C.seg(36, 12) + 1), dash_top(C, sec, first=6), [('plastic', 'under'), ('paint', 'dash'), ('paint', 'dash'), ('paint', 'dash'), ('paint', 'dash'), ('paint', 'dash'), ('pad', 'pad'), ('pad', 'pad'), ('pad', 'pad')])
    n = unit(V(0, 0.20, -1))
    a = np.radians(np.linspace(0, 180, C.seg(30, 12)))

    def fan(r, k=1.0, lo=-0.030, c=0.022):
        q, _ = fillet([(r, lo, c), (r, 0.001, 0)], 3)
        return np.concatenate([np.stack([r * np.cos(a), r * k * np.sin(a)], 1), [(-r, lo + c), (-r + c * 0.3, lo + c * 0.3), (-r + c, lo), (r - c, lo), (r - c * 0.3, lo + c * 0.3), (r, lo + c)]])
    # left: the dials. right: the loudspeaker behind the same fan
    at = pod(C, V(0.42, 0.932, 0.602), n, fan(0.158, 0.80), 0.12, [('paint', 'dash'), CH, ('paint', 'dash')], lip=0.008, sink=0.024, grow=0.010)
    r = 0.112
    q = np.concatenate([np.stack([np.cos(a), np.sin(a)], 1), [(-1, -0.075), (1, -0.075)]]) * r
    C.add([at(x, y - 0.006, 0.002) for x, y in q], [(0, i, i + 1) for i in range(1, len(q) - 1)], ('dial', 'lit'), C.uv('coupe_speed', q[:, 0] / r * 0.885, -0.854 + q[:, 1] / r * 1.77), N=np.broadcast_to(n, (len(q), 3)), toward=at(0, 0) + n)
    C.tube([at(x * 1.02, y * 1.02 - 0.006, 0.003) for x, y in q], 0.0028, CH, sides=6, closed=True)
    C.needle(at(0, -0.006, 0.005), n, (0, 1, 0), r * 0.90, (-78, 78, 110), 0, 'speed', wide=0.0026)
    for x, nm, v, mv in ((-0.126, 'coupe_temp', 0.5, None), (0.126, 'coupe_fuel', 0.6, 'fuel')):
        C.dial(nm, at(x * 0.98, -0.002, 0.002), n, 0.0195, bezel=0.003, deep=0.005, value=v, moves=mv, needle_mat=('plastic', 'black'))
    at = pod(C, V(-0.42, 0.932, 0.602), n, fan(0.158, 0.80), 0.12, [('paint', 'dash'), CH, ('mesh', 'metal')], lip=0.008, sink=0.016, grow=0.010)
    if not C.lod:
        for i in range(9):
            t = math.radians(20 + i * 17.5); C.tube([at(0.03 * math.cos(t), 0.024 * math.sin(t), 0.004), at(0.145 * math.cos(t), 0.114 * math.sin(t), 0.004)], 0.0022, CH, sides=5)
    C.dome(at(0, -0.004, 0.0), n, 0.020, 0.010, CH, seg=18)
    # between them the panel of squares, a clock at its middle
    p, m = C.face(0, 0.948)
    w = np.linspace(-0.248, 0.248, C.seg(14, 5))
    top, bot = [C.face(x, 0.978)[0] - V(0, 0, .0015) for x in w], [C.face(x, 0.912)[0] - V(0, 0, .0015) for x in w]
    C.grid(np.stack([bot, top], 1), ('mesh', 'metal'), toward=V(0, 1.1, 0)); C.tube(bot, 0.003, CH, sides=5); C.tube(top, 0.003, CH, sides=5)
    C.dial('coupe_clock', p + m * 0.003 + V(-0.165, 0, 0), m, 0.026, bezel=0.005, deep=0.007)
    radio(C, p + m * 0.002 + V(0.02, 0, 0), m, 'coupe_radio', w=0.236, h=0.056, scale=(0.150, 0.028), keys=0)
    C.text('Especial', C.face(-0.70, 0.945)[0] - V(0, 0, .001), C.face(-0.70, 0.945)[1], 0.032, CH, slant=0.1)
    knobs(C, (0.635, 0.905, 'l_lights', 'knob'), (0.205, 0.868, 'l_wiper', 'knob'), (0.105, 0.868, 'l_lighter', 'black'), (0.695, 0.868, 'l_vent', 'knob')); ignition(C, 0.250, 0.905)
    p, m = C.face(-0.02, 0.848); slides(C, p, m, 'coupe_heat', w=0.105, h=0.036); p, m = C.face(-0.19, 0.850); ashtray(C, p, m, 0.105, 0.036, ('paint', 'dash'))
    p, m = C.face(-0.50, 0.848); lid(C, p, m, 0.30, 0.066, ('paint', 'dash'), corner=0.016)
    # ---- the wheel: two spokes, half a ring for the horn, a shield in the middle
    H = Helm(C)
    H.rim(); H.hub([(0.0, -0.035), (0.032, -0.034), (0.038, -0.018), (0.052, -0.006), (0.055, 0.002), (0.050, 0.009), (0.030, 0.013), (0.0285, 0.0155), (0.024, 0.019), (0, 0.022)], [('plastic', 'wheel'), CH, ('plastic', 'accent')], cells=[0, 0, 0, 0, 0, 0, 1, 1, 2])
    for q in (-6, 186):
        H.spoke(q, 0.040, H.R - 0.004, -0.004, -0.003, 0.024, 0.015, 0.45); H.spoke(q, 0.050, 0.150, 0.010, 0.006, 0.004, 0.003, 0.7, CH, n=5)
    H.ring(0.128, 0.010, a0=186, a1=354, tube=0.004)
    for q in (225, 315):
        H.spoke(q, 0.045, 0.128, 0.006, 0.010, 0.005, 0.004, 0.6, CH, n=4)
    H.column(0.44, mat=('paint', 'dash')); H.stalk(1, 0.080, 0.125, 0.018, 0.010, kr=0.008, kl=0.040); H.stalk(-1, 0.110, 0.160, 0.060, 0.012, kr=0.014, kl=0.028)
    pad_pedal(C, V(0.42, 0.632, 0.862), 0.075, 0.070, arm_top=V(0.42, 0.83, 0.93), corner=0.030); pad_pedal(C, V(0.555, 0.632, 0.862), 0.075, 0.070, arm_top=V(0.55, 0.83, 0.93), corner=0.030); gas_pedal(C, V(0.278, 0.482, 0.795), V(0.272, 0.60, 0.925), w=0.050)
    C.tube([(0.67, 0.80, 0.72), (0.67, 0.782, 0.60)], 0.006, CH, sides=6); C.box(V(0.67, 0.780, 0.592), (0.085, 0.016, 0.018), BK, r=0.006)
    # ---- seats: the front one split so that people can get in the back, square quilting
    q = ('cloth', 'insert')
    for x0, x1, sg in ((-0.035, 0.775, [(0.42, 0.34, 0.012, 0.15)]), (-0.775, -0.040, [(-0.42, 0.34, 0.005, 0.15)])):
        C.cushion([(-0.175, 0.53), (0.300, 0.53, .02), (0.312, 0.672, .05), (0.20, 0.705, .10), (-0.135, 0.665, .05), (-0.205, 0.655)], x0, x1, end=0.045, crown=0.008, zones=[dict(s=(0.21, -0.02), x=(x0 + 0.10, x1 - 0.10), mat=q, w=0.118, deep=0.009, pipe='piping')], sag=sg)
        C.cushion([(-0.135, 0.60), (-0.150, 0.68, .03), (-0.245, 1.055, .06), (-0.345, 1.04, .05), (-0.300, 0.48)], x0, x1, end=0.050, crown=0.008, taper=lambda t: 1 - 0.05 * smooth(0.25, 0.42, t),
                  zones=[dict(s=(0.10, 0.375), x=(x0 + 0.10, x1 - 0.10), mat=q, w=0.118, deep=0.009, pipe='piping'), dict(s=(0.58, 1.2), mat=('vinyl', 'card'))], sag=[(sg[0][0], 0.24, 0.006, 0.15)])
        C.lathe([(0.030, 0), (0.030, 0.004), (0.018, 0.010), (0, 0.011)], V(x1 - 0.001 if x1 > 0 else x0 + 0.001, 0.575, -0.215), V(1 if x1 > 0 else -1, 0, 0), CH, seg=14)
    C.box(V(0, 0.505, 0.06), (1.42, 0.05, 0.42), BK, r=0.01)
    bench(C, 0.755, -0.36, -0.79, 0.685, 0.45, 1.035, q, 0.118, rake=0.09, thick=0.09, deep=0.009)
    shelf(C, 1.055, -0.90, 0.80, lambda x: C.shell.foot(min(abs(x), 0.56), False, .4), w=lambda z: float(np.interp(z, [-1.06, -0.90], [0.62, 0.79])), nz=3)
    speaker(C, V(0, 1.058, -0.965), V(0, 1, 0), 0.24, 0.09, ('mesh', 'card2'), CH, up=(0, 0, 1))
    # ---- doors: a light flash that sweeps down towards the back
    X = lambda y, z: 0.800 + 0.016 * smooth(1.05, 0.72, y) - 0.004 * smooth(0.6, 0.48, y)
    up, dn = lambda f: 0.690 + 0.150 * smooth(0.05, 0.95, f), lambda f: 0.915 + 0.045 * smooth(0.2, 1.0, f)
    front = dict(cv=[0.475, 0.565, up, dn, 1.045], bands=[dict(mat=('carpet', 'carpet'), n=2), dict(mat=('vinyl', 'card'), puff=0.006), dict(mat=('cloth', 'seat'), puff=0.010), dict(mat=('vinyl', 'card'), puff=0.004)], strips=[(1, 0.004, CH), (2, 0.0055, CH, 1.5), (3, 0.0055, CH, 1.5)],
                 arm=dict(f=(0.18, 0.50), y=0.808, out=0.066, h=0.050, base=CH, mat=('vinyl', 'seat')), handle=(0.80, 0.985, 180), crank=(0.70, 0.760, 235, dict(knob=IV)))
    rear = dict(z=(-0.592, D['zr'] - 0.014), nz=4, cv=[0.475, 0.69, 0.915, 1.045], bands=[dict(mat=('vinyl', 'card'), puff=0.004), dict(mat=('cloth', 'seat'), puff=0.010), dict(mat=('vinyl', 'card'), puff=0.004)], strips=[(1, 0.0055, CH, 1.5), (2, 0.0055, CH, 1.5)], arm=dict(f=(0.10, 0.75), y=0.78, out=0.050, h=0.045, mat=('vinyl', 'seat'), ash=True), crank=(0.82, 0.86, 250, dict(knob=IV, long=0.080)))
    sides(C, D, X, (0.475, 1.045), front, rear, kick=(0.99, 0.98))
    quarter(C, -1.04, -0.902, 0.70, 1.045, 0.797)
    # ---- overhead
    glasshouse(C, 1.055, D, soft=lambda m: m[:, 2] < -0.45); bows(C, (0.40, 0.14, -0.14, -0.40), 0.52, mat=CH, r=0.0045, drop=0.009)
    r = C.shell.roof(0.40, 0.58) or 1.44
    visor(C, 1, 0.10, 0.58, 0.625, r - 0.030, drop=0.15); visor(C, -1, 0.10, 0.58, 0.625, r - 0.030, drop=0.15)
    y = C.shell.roof(0, 0.60) or 1.47; mirror(C, V(0, y - 0.080, 0.59), 0.19, 0.058, arm=V(0, y - 0.010, 0.650), corner=0.028)
    both(lambda s: lamp(C, V(s * 0.60, (C.shell.roof(0.60, -0.42) or 1.42) - 0.012, -0.42), unit(V(-s * 0.4, -1, 0)), w=0.075, d=0.045))
    C.meta['trims'] = [dict(seat='#d9d0b6', insert='#5f9692', piping='#e6dfc8', carpet='#2f4b4a', liner='#d2cab4', wheel='#dcd4bb', dash='paint1', pad='#2f5a58', knob='#e8dfc6', card='#5f9692', card2='#355f5d', accent='#b3352a', garnish='paint2'),
                       dict(seat='#26221f', insert='#c9bc9b', piping='#d8ccae', carpet='#35302a', liner='#c9c0a8', wheel='#d6cbad', dash='paint1', pad='#26231f', knob='#e2d8bc', card='#c9bc9b', card2='#4a443a', accent='#c39b3f', garnish='paint1'),
                       dict(seat='#d8cdb2', insert='#8a3a30', piping='#e0d6bd', carpet='#4a1f1b', liner='#cfc4aa', wheel='#e0d6bd', dash='paint1', pad='#5a221d', knob='#e6dcc2', card='#8a3a30', card2='#5a2a24', accent='#d8b04a', garnish='paint1')]


def fifty7(C, taxi=False):
    """The open car of 1957. The private one is a show piece: engine-turned metal behind a wide hooded scale. The taxi began the same and has worked ever since."""
    foot = lambda x: C.shell.foot(min(abs(x), 0.8)) or (1.069, 0.72)
    D = DOORS[C.model]
    fm = (('rubber', 'carpet'), ('liner', 'under')) if taxi else (('carpet', 'carpet'), ('liner', 'under'))
    S = floor(C, 0.80, [(-0.50, 0.58), (-0.52, 0.462, .05), (0.60, 0.452, .1), (0.80, 0.462, .10), (0.985, 0.66, .04), (0.995, 1.00)], tunnel=(0.085, 0.15), mats=fm, split=4)
    if not taxi:
        both(lambda s: mat(C, S, 0.18 * s, 0.68 * s, S.at(0.30), S.at(0.80), swap=False))
    else:
        mat(C, S, 0.19, 0.66, S.at(0.32), S.at(0.72), m=('carpet', 'accent')); mat(C, S, -0.62, -0.20, S.at(0.30), S.at(0.76), m=('rubber', 'rubber'))
    both(lambda s: sill(C, s, -0.49, 0.91, 0.80, 0.915, 0.462))
    flat = 1.034 if taxi else 1.040

    def sec(x):
        k = smooth(0.60, 0.80, abs(x))
        z, f = -0.055 * k, foot(x)
        return [(0.95, 0.84), (0.72 + z, 0.80, .01), (0.690 + z, 0.798, .014), (0.652 + z, 0.852, .016), (0.690 + z, 0.872, .008), (0.702 + z, 0.968, .006), (0.632 + z, 0.985, .014), (0.640 + z, flat - 0.010, .022), (0.80 + z * 1.3, flat, .05), (f[1] + 0.03, f[0] - 0.006)]
    pan = ('paint', 'dash') if taxi else ('turned', 'metal')
    dash(C, np.linspace(-0.80, 0.80, C.seg(30, 10) + 1), dash_top(C, sec, first=6, most=0.03, wide=6), [('plastic', 'under'), ('paint', 'dash'), ('paint', 'dash'), CH, pan, ('paint', 'dash'), ('paint', 'dash') if taxi else ('pad', 'pad'), ('pad', 'pad'), ('pad', 'pad')])
    bar(C, 0.860, (-0.785, 0.785), 0.0045, lift=0.001)
    if not taxi:
        bar(C, 0.990, (-0.785, 0.785), 0.0045, lift=0.001)
    # the wide pod of the speedometer, four small dials let into its lower edge
    n = unit(V(0, 0.18, -1))
    o, _ = fillet([(-0.175, -0.062, .03), (0.175, -0.062, .03), (0.200, 0.020, .03), (0.150, 0.070, .05), (-0.150, 0.070, .05), (-0.200, 0.020, .03)], C.seg(5, 2), True)
    at = pod(C, V(0.42, 0.955, 0.600), n, o, 0.12, [('paint', 'dash') if taxi else ('pad', 'pad'), CH, ('plastic', 'black')], lip=0.009, sink=0.026, grow=0.012)
    if taxi:            # the wide scale broke long ago: a dial from another car, and two bought gauges in a tin bracket
        C.dial('sedan_speed', at(0, 0.006, 0.003), n, 0.055, bezel=0.006, value=0, moves='speed', needle_mat=('plastic', 'red'))
        C.dial('cabrio_fuel', at(0.112, 0.004, 0.003), n, 0.034, bezel=0.005, value=0.25, moves='fuel', needle_mat=IV); C.dial('cabrio_temp', at(-0.112, 0.004, 0.003), n, 0.034, bezel=0.005, value=0.62, needle_mat=IV)
    else:
        C.picture('cabrio_speed', at(0, 0.016, 0.001), n, 0.186, slot='lit'); C.bez(at(0, 0.016, 0.002), n, 0.190, 0.096, r=0.003, corner=0.012)
        C.needle(at(0, 0.016 - 0.0465 * (640 - 192) / 192, 0.004), n, (0, 1, 0), 0.140, (-34, 34, 120), 0, 'speed', wide=0.0016, tail=-0.62, hub=0.0002, mat=('plastic', 'accent'))
        for i, (k, v) in enumerate((('oil', 0.6), ('amp', 0.55))):
            C.dial('cabrio_' + k, at(-0.126 - i * 0.0, 0.032 - i * 0.052, 0.002), n, 0.0215, bezel=0.003, deep=0.005, value=v, needle_mat=IV)
        for i, (k, v) in enumerate((('temp', 0.45), ('fuel', 0.7))):
            C.dial('cabrio_' + k, at(0.126, 0.032 - i * 0.052, 0.002), n, 0.0215, bezel=0.003, deep=0.005, value=v, moves='fuel' if k == 'fuel' else None, needle_mat=IV)
    # the middle
    p, m = C.face(0.0, 0.922)
    if taxi:
        C.plate(ellipse(0.105, 0.032, 24, 5), p, m, BK, thick=0.002)                   # where the radio was
        C.picture('virgin', p + m * 0.004 + V(0.045, 0.0, 0), m, 0.046); C.picture('photo', p + m * 0.004 + V(-0.045, 0.0, 0), unit(m + V(0.05, 0, 0)), 0.044)
        # the meter, bolted under the dashboard, its flag up
        q, rot = V(-0.075, 0.752, 0.585), np.array(basis(V(0.30, 0.22, -1)))
        C.box(q, (0.172, 0.118, 0.11), ('paint', 'black'), r=0.010, rot=rot); C.picture('meter', q + rot[2] * 0.0555, rot[2], 0.158, 0.1015, slot='lit'); C.bez(q + rot[2] * 0.056, rot[2], 0.164, 0.108, r=0.003, corner=0.006)
        C.box(q + rot[1] * 0.066 - rot[2] * 0.02, (0.05, 0.03, 0.04), ('brushed', 'metal'), r=0.004, rot=rot)
        a = q + rot[0] * 0.090 + rot[1] * 0.02
        C.tube([a, a + rot[0] * 0.016, a + rot[0] * 0.022 + rot[1] * 0.075], 0.0045, CH, sides=7); f = a + rot[0] * 0.022 + rot[1] * 0.092
        C.box(f, (0.088, 0.036, 0.004), ('paint', 'red'), r=0.002, rot=rot); C.picture('libre', f + rot[2] * 0.0022, rot[2], 0.084, 0.032)
        q, rot = V(0.215, 0.772, 0.655), np.array(basis(V(0.0, 0.15, -1)))
        C.box(q, (0.150, 0.068, 0.004), ('brushed', 'metal'), r=0.002, rot=rot); C.dial('extra_oil', q + rot[2] * 0.004 + rot[0] * -0.036, rot[2], 0.026, bezel=0.004, value=0.4, needle_mat=BK); C.dial('extra_amp', q + rot[2] * 0.004 + rot[0] * 0.036, rot[2], 0.026, bezel=0.004, value=0.55, needle_mat=BK)
        p, m = C.face(-0.50, 0.922); lid(C, p, m, 0.34, 0.082, ('paint', 'garnish'), corner=0.010); C.picture('tariff', p + m * 0.005 + V(-0.02, -0.002, 0), unit(m), 0.055, up=(1, 0, 0))
        # a little fan with rubber blades for the driver
        b = V(0.20, 1.030, 0.735); C.lathe([(0.030, 0), (0.030, 0.006), (0.010, 0.014), (0.007, 0.060), (0, 0.060)], b, V(0, 1, 0), CH, seg=16)
        fn = unit(V(0.35, 0.05, -1)); h = b + V(0, 0.085, 0); C.lathe([(0.0, -0.040), (0.020, -0.036), (0.024, -0.010), (0.020, 0.010), (0.008, 0.014), (0.006, 0.030), (0, 0.032)], h, fn, ('paint', 'knob'), seg=16)
        rt, u, _ = basis(fn)
        for i in range(4):
            t = i * math.pi / 2 + 0.4; d = rt * math.cos(t) + u * math.sin(t); e = -rt * math.sin(t) + u * math.cos(t)
            C.grid(np.array([[h + fn * (0.022 + s * 0.007) + d * r + e * s * w for s in (-1, 0, 1)] for r, w in ((0.006, 0.005), (0.030, 0.016), (0.050, 0.018), (0.058, 0.010))]), ('rubber', 'red'), toward=h + fn * 3)
            C.grid(np.array([[h + fn * (0.0215 + s * 0.007) + d * r + e * s * w for s in (-1, 0, 1)] for r, w in ((0.006, 0.005), (0.030, 0.016), (0.050, 0.018), (0.058, 0.010))]), ('rubber', 'red'), toward=h - fn * 3)
    else:
        for i in range(11 if not C.lod else 5):                    # the loudspeaker behind upright bars
            x = -0.105 + 0.21 * i / (10 if not C.lod else 4); C.box(p + V(x, 0.0, -0.006), (0.007, 0.072, 0.014), CH, r=0.0025)
        C.plate(ellipse(0.120, 0.040, 20, 6), p, m, BK, thick=0.001)
        p, m = C.face(-0.235, 0.922); C.dial('cabrio_clock', p + m * 0.002, m, 0.034, bezel=0.007, deep=0.012)
        p, m = C.face(-0.0, 0.828); radio(C, p + m * 0.002, m, 'cabrio_radio', w=0.222, h=0.046, scale=(0.140, 0.026), keys=0, kr=0.012)
        p, m = C.face(-0.54, 0.920); lid(C, p, m, 0.30, 0.080, ('turned', 'metal'), corner=0.012); C.text('Star', p + m * 0.0045 + V(0, -0.010, 0), m, 0.056, ('chrome', 'accent'), slant=0.15)
        p, m = C.face(-0.24, 0.828); slides(C, p, m, 'cabrio_heat', w=0.098, h=0.034)
    knobs(C, (0.665, 0.925, 'l_lights', 'knob'), (0.205, 0.925, 'l_wiper', 'knob' if not taxi else 'red'), (0.705, 0.830, 'l_vent', 'knob'), *([(0.150, 0.828, 'l_lighter', 'black')] if not taxi else [(-0.235, 0.922, 'l_choke', 'black')])); ignition(C, 0.255, 0.830 if not taxi else 0.925)
    if not taxi:
        p, m = C.face(-0.40, 0.828); ashtray(C, p, m, 0.10, 0.034)
    # ---- the wheel
    H = Helm(C)
    H.rim()
    if taxi:            # a plain one off a truck, wound with cord where the hands lie
        H.hub([(0.0, -0.035), (0.030, -0.034), (0.034, -0.012), (0.036, 0.004), (0.030, 0.012), (0.024, 0.013), (0.022, 0.017), (0, 0.020)], [('plastic', 'wheel'), CH, ('plastic', 'red')], cells=[0, 0, 0, 0, 1, 1, 2])
        for q in (90 + 8, 210, 330):
            H.spoke(q, 0.028, H.R - 0.004, -0.004, 0.0, 0.013, 0.010, 0.55)
    else:
        H.hub([(0.0, -0.035), (0.034, -0.034), (0.040, -0.014), (0.050, 0.000), (0.052, 0.008), (0.042, 0.016), (0.024, 0.0185), (0.022, 0.017), (0.019, 0.021), (0, 0.025)], [('plastic', 'wheel'), CH, ('plastic', 'accent')], cells=[0, 0, 1, 1, 1, 0, 1, 1, 2])
        for q in (0, 180, 270):
            for d in (-5, 5):
                H.spoke(q + d, 0.040, H.R - 0.004, 0.000, -0.002, 0.0062, 0.0058, 0.8, CH, n=6)
        H.ring(0.118, 0.012, a0=196, a1=344, tube=0.004); H.spoke(228, 0.044, 0.118, 0.010, 0.012, 0.004, 0.0035, 0.8, CH, n=4); H.spoke(312, 0.044, 0.118, 0.010, 0.012, 0.004, 0.0035, 0.8, CH, n=4)
    H.column(0.44, mat=('paint', 'dash')); H.stalk(1, 0.078, 0.130, 0.014, 0.010, kr=0.009, kl=0.030); H.stalk(-1, 0.108, 0.165, 0.058, 0.014, kr=0.014, kl=0.030, knob=IV if not taxi else ('plastic', 'accent'))
    pad_pedal(C, V(0.42, 0.628, 0.908), 0.095 if not taxi else 0.075, 0.058, tilt=0.75, arm_top=V(0.42, 0.83, 0.955))
    if taxi:
        pad_pedal(C, V(0.555, 0.628, 0.908), 0.062, 0.062, tilt=0.75, arm_top=V(0.55, 0.83, 0.955))
    gas_pedal(C, V(0.278, 0.482, 0.795), V(0.272, 0.60, 0.925))
    # ---- seats
    if taxi:
        mt = ('vinyl', 'insert')
        bench(C, 0.775, 0.295, -0.155, 0.713, 0.53, 1.055, mt, 0.110, sag=[(0.42, 0.34, 0.020, 0.16), (-0.42, 0.34, 0.012, 0.16)], deep=0.008, rolls=0.10)
        bench(C, 0.672, -0.36, -0.80, 0.700, 0.45, 1.040, mt, 0.110, rake=0.08, sag=[(0.38, 0.34, 0.014, 0.16), (-0.38, 0.34, 0.014, 0.16)], deep=0.008, rolls=0.10)
        if not C.lod:                                             # mended with tape and with what there was
            for x, z, w, d, sl, t in ((-0.20, 0.10, 0.10, 0.07, 'black', 0.2), (0.17, 0.20, 0.07, 0.10, 'accent', -0.3), (-0.55, -0.55, 0.12, 0.07, 'black', 0.1)):
                q = []
                for a in np.linspace(-1, 1, 6):
                    r = []
                    for b in np.linspace(-1, 1, 6):
                        X0, Z0 = x + a * w / 2 * math.cos(t) - b * d / 2 * math.sin(t), z + a * w / 2 * math.sin(t) + b * d / 2 * math.cos(t); r.append(C.hit((X0, 1.0, Z0), (0, -1, 0))[0] + V(0, 0.0014, 0))
                    q.append(r)
                C.grid(np.array(q), ('vinyl', sl), toward=V(x, 3, z))
            q = [[C.hit((x, 1.0, z), (0, -1, 0))[0] + V(0, 0.004, 0) for z in np.linspace(-0.10, 0.24, 12)] for x in np.linspace(0.24, 0.62, 14)]       # a towel where he sits
            C.grid(np.array(q), ('stripe', 'knob'), toward=V(0.4, 3, 0))
    else:
        mt = ('vinyl', 'insert')
        bench(C, 0.775, 0.295, -0.155, 0.714, 0.53, 1.050, mt, 0.052, sag=[(0.42, 0.34, 0.008, 0.15)], deep=0.005, rolls=0.11, panel=(0.23, -0.02, 0.10, 0.36))
        bench(C, 0.672, -0.36, -0.80, 0.700, 0.45, 1.040, mt, 0.052, rake=0.08, deep=0.005, rolls=0.11, panel=(0.23, -0.02, 0.10, 0.36))
        C.cushion([(-0.62, 0.70), (-0.42, 0.70, .02), (-0.415, 0.785, .03), (-0.70, 0.80, .02), (-0.76, 0.72)], -0.11, 0.11, end=0.025, zones=[dict(s=(0.18, 0.45), x=(-0.07, 0.07), mat=mt, w=0.05, deep=0.004, pipe='piping')])
    C.box(V(0, 0.505, 0.06), (1.42, 0.05, 0.42), BK, r=0.01)
    # ---- behind the seats: the folded hood under its cover, buttoned down
    ph = np.linspace(-1, 1, C.seg(22, 8) + 1)
    rows = []
    for z, h, k in ((-0.885, 1.000, 0.93), (-0.895, 1.030, 0.95), (-0.94, 1.054, 0.97), (-1.05, 1.070, 0.985), (-1.20, 1.074, 1), (-1.33, 1.068, 0.99), (-1.42, 1.052, 0.96), (-1.475, 1.036, 0.90)):
        w = min((C.shell.side(1.02, z, 1, 0, False) or 0.86) - 0.012, 0.86) * k
        rows.append([V(x * w, h - 0.040 * abs(x) ** 5 + (0.004 * math.sin(x * 23) * math.sin(z * 40) if taxi else 0.0025 * math.sin(x * 9)), z) for x in ph])
    C.grid(np.array(rows), ('canvas' if taxi else 'vinyl', 'liner'), toward=V(0, 3, -1.2))
    if not C.lod:
        r = np.array(rows)
        for i in range(0, len(ph), 2):
            C.dome(r[-2][i] + V(0, 0.001, 0), V(0, 1, -0.2), 0.0065, 0.003, CH, seg=8)
        C.tube(r[1] + V(0, 0.003, 0), 0.004, ('vinyl', 'piping'), sides=5); C.tube(r[-1], 0.004, ('vinyl', 'piping'), sides=5)
    # ---- doors
    X = lambda y, z: 0.800 + 0.016 * smooth(1.03, 0.72, y) - 0.004 * smooth(0.6, 0.48, y)
    if taxi:                                                    # (the backs of the papers stuck to the windscreen)
        C.picture('permit', V(-0.470, 1.2675, 0.738), unit(V(0, -0.19, -1)), 0.100, 0.155); C.picture('paper', V(0.695, 1.122, 0.752), V(0, 0, -1), 0.204, 0.092)
        front = dict(cv=[0.475, 0.70, 1.030], bands=[dict(mat=('vinyl', 'card2'), puff=0.003), dict(mat=('vinyl', 'card'), w=0.110, deep=0.005, n=6)], strips=[(1, 0.005, CH)], arm=dict(f=(0.20, 0.55), y=0.795, out=0.055, h=0.045, mat=('vinyl', 'black')), handle=(0.78, 0.965, 180), crank=(0.70, 0.775, 235, dict(knob=('plastic', 'red'))))
        rear = dict(z=(-0.592, D['zr'] - 0.014), nz=4, cv=[0.475, 0.70, 1.030], bands=[dict(mat=('vinyl', 'card2'), puff=0.003), dict(mat=('vinyl', 'card'), w=0.110, deep=0.005, n=6)], strips=[(1, 0.005, CH)])
    else:
        v = lambda f: 0.80 + 0.13 * np.abs(np.asarray(f) - 0.45) ** 1.3
        front = dict(cv=[0.475, 0.575, v, lambda f: v(f) + 0.055, 1.030], bands=[dict(mat=('carpet', 'carpet'), n=2), dict(mat=('vinyl', 'insert'), w=0.052, deep=0.004, n=5), dict(mat=('turned', 'metal'), n=2), dict(mat=('vinyl', 'card'), puff=0.006)], strips=[(1, 0.004, CH), (2, 0.005, CH), (3, 0.005, CH)],
                     arm=dict(f=(0.22, 0.56), y=0.775, out=0.066, h=0.050, mat=('vinyl', 'seat'), base=CH), handle=(0.80, 0.965, 180), crank=(0.76, 0.715, 235, dict(knob=IV)))
        rear = dict(z=(-0.592, D['zr'] - 0.014), nz=4, cv=[0.475, 0.70, v(0.0), v(0.0) + 0.055, 1.030], bands=[dict(mat=('vinyl', 'insert'), w=0.052, deep=0.004, n=4), dict(mat=('vinyl', 'card')), dict(mat=('turned', 'metal'), n=1), dict(mat=('vinyl', 'card'), puff=0.006)], strips=[(1, 0.004, CH), (2, 0.005, CH), (3, 0.005, CH)], arm=dict(f=(0.10, 0.75), y=0.76, out=0.045, h=0.042, mat=('vinyl', 'seat'), ash=True))
    sides(C, D, X, (0.475, 1.030), front, rear, kick=(0.99, 0.98))
    # ---- the windscreen frame from inside, visors, mirror
    for s in (1, -1):                                           # beside the back seat: the padded wells the hood folds into, a roll along their edge
        C.box(V(s * 0.742, 0.733, -0.930), (0.130, 0.546, 0.670), ('vinyl', 'card'), r=0.014)
        C.tube(spline([(s * 0.684, 1.014, -1.300), (s * 0.684, 1.013, -0.90), (s * 0.684, 1.014, -0.640), (s * 0.700, 1.016, -0.606), (s * 0.740, 1.022, -0.600), (s * 0.830, 1.034, -0.600)], C.seg(16, 6)), 0.0125, ('vinyl', 'seat'), sides=C.seg(9, 5))
    top = max(p[1] for p in C.shell.glow if p[2] > 0.3)
    z = float(np.median([p[2] for p in C.shell.glow if p[1] > top - 0.02 and p[2] > 0.3]))
    for s in (1, -1):
        visor(C, s, 0.14, 0.56, z - 0.022, top - 0.004, drop=0.12, lean=0.9, mat=('vinyl', 'seat' if not taxi else 'black'))
    mirror(C, V(0, top - 0.055, z - 0.055), 0.20, 0.050, arm=V(0, top - 0.004, z - 0.012), corner=0.022)
    if taxi:
        rosary(C, V(0.0, top - 0.078, z - 0.062))
        C.meta['trims'] = [dict(seat='#1d1b19', insert='#242220', piping='#d9a920', carpet='#3a3733', liner='#24211d', wheel='#171615', dash='#e0a60c', pad='#26241f', knob='#e0d6b8', card='#2a2724', card2='#1f1d1b', accent='#2f6fa8', garnish='#1c1b1a')]
    else:
        C.meta['trims'] = [dict(seat='#e4dcc6', insert='#8e2b24', piping='#efe8d4', carpet='#5a1c18', liner='#e4dcc6', wheel='#e6ddc4', dash='paint1', pad='#6e231d', knob='#efe6cd', card='#8e2b24', card2='#5a1c18', accent='#d8a93a', garnish='paint1'),
                           dict(seat='#e4dcc6', insert='#2f6b72', piping='#efe8d4', carpet='#234b50', liner='#e4dcc6', wheel='#e6ddc4', dash='paint1', pad='#24474b', knob='#efe6cd', card='#2f6b72', card2='#234b50', accent='#d8a93a', garnish='paint1'),
                           dict(seat='#26231f', insert='#d8ccb0', piping='#e4d9bf', carpet='#2d2a26', liner='#26231f', wheel='#e0d6bc', dash='paint1', pad='#26231f', knob='#efe6cd', card='#26231f', card2='#d8ccb0', accent='#d8a93a', garnish='paint1')]


@car
def cabrio(C):
    fifty7(C)


@car
def taxi(C):
    fifty7(C, True)


@car
def muscle(C):
    """The two-door of 1969: black, low, two round dials under brows of their own, a console with its lever between high-backed buckets."""
    foot = lambda x: C.shell.foot(min(abs(x), 0.74), lo=0.3) or (0.899, 0.766)
    D = DOORS['muscle']
    S = floor(C, 0.765, [(-0.60, 0.52), (-0.62, 0.430, .05), (0.36, 0.420, .1), (0.56, 0.430, .10), (0.815, 0.70, .04), (0.825, 0.86)], tunnel=(0.13, 0.155), mats=(('carpet', 'carpet'), ('carpet', 'carpet')), split=4)
    both(lambda s: mat(C, S, 0.20 * s, 0.62 * s, S.at(0.10), S.at(0.58)))
    both(lambda s: sill(C, s, -0.52, 0.70, 0.765, 0.895, 0.425))

    def sec(x):
        k, f = smooth(0.56, 0.76, abs(x)), foot(x)
        z = -0.035 * k
        dr = smooth(0.04, 0.12, x) * (1 - smooth(0.60, 0.66, x))                        # the driver's half stands forward
        return [(0.78, 0.70), (0.585 + z, 0.655, .01), (0.548 + z, 0.650, .015), (0.520 + z - 0.012 * dr, 0.735, .020), (0.535 + z - 0.020 * dr, 0.835, .012), (0.490 + z - 0.022 * dr, 0.858 + 0.010 * dr, .020), (0.520 + z, 0.885, .030), (min(0.74, f[1] - 0.05), 0.893, .05), (f[1] + 0.004, f[0] - 0.006)]
    dash(C, np.linspace(-0.76, 0.76, C.seg(34, 12) + 1), dash_top(C, sec, first=6, gap=0.006, wide=8, rise=0.024), [('plastic', 'under'), ('pad', 'pad'), ('pad', 'pad'), ('pad', 'pad'), ('pad', 'pad'), ('pad', 'pad'), ('pad', 'pad'), ('pad', 'pad')])
    n = unit(V(0, 0.26, -1))
    for x, nm, mv in ((0.468, 'muscle_speed', 'speed'), (0.285, 'muscle_tach', 'rpm')):            # two pods, each with its brow
        o = ellipse(0.080, 0.078, C.seg(40, 14), 2.6)
        at = pod(C, V(x, 0.838, 0.462), n, o, 0.09, [('pad', 'pad'), ('plastic', 'black'), ('wood', 'wood')], lip=0.007, sink=0.030, grow=0.008)
        C.dial(nm, at(0, 0, 0.003), n, 0.059, bezel=0.006, deep=0.012, value=0, moves=mv, needle_mat=('plastic', 'accent'))
    p, m = C.face(0.376, 0.738)
    for i, (k, v, mv) in enumerate((('fuel', 0.55, 'fuel'), ('temp', 0.5, None), ('amp', 0.55, None), ('oil', 0.6, None))):                       # four small ones in a row under them
        p, m = C.face(0.560 - i * 0.122, 0.725)
        C.dial('muscle_' + k, p + m * 0.002, m, 0.0245, bezel=0.004, deep=0.008, value=v, moves=mv, needle_mat=('plastic', 'accent'))
    # the middle stack: radio and heater in a panel of wood
    p, m = C.face(0.0, 0.765); rot = np.array(basis(m))
    o, _ = fillet([(-0.115, -0.088, .012), (0.115, -0.088, .012), (0.115, 0.070, .012), (-0.115, 0.070, .012)], C.seg(3, 1), True)
    C.plate(o, p, m, ('wood', 'wood'), thick=0.004, bevel=0.0015); C.bez(p + m * 0.004 - rot[1] * 0.009, m, 0.230, 0.158, r=0.0022, corner=0.012)
    radio(C, p + m * 0.004 + rot[1] * 0.034, m, 'muscle_radio', w=0.200, h=0.050, scale=(0.122, 0.024), keys=5, knob=('chrome', 'chrome'), kr=0.011, off=0.005)
    slides(C, p + m * 0.004 - rot[1] * 0.040, m, 'muscle_heat', w=0.170, h=0.056, at=((-0.030, 0.011), (0.048, -0.013)), knob=('chrome', 'chrome'), frame=False)
    # the passenger's side: the glove box, a strip of wood, the clock
    q, r = C.face(-0.44, 0.750); lid(C, q, r, 0.36, 0.098, ('pad', 'pad'), corner=0.014)
    xs = np.linspace(-0.735, -0.135, C.seg(12, 5)); C.grid(np.stack([[C.face(x, 0.812)[0] - V(0, 0, .002) for x in xs], [C.face(x, 0.832)[0] - V(0, 0, .002) for x in xs]], 1), ('wood', 'wood'), toward=V(-0.4, 0.8, 0), swap=False)
    for y in (0.811, 0.833):
        bar(C, y, (-0.735, -0.135), 0.0018, lift=0.001)
    q, r = C.face(-0.18, 0.745); C.dial('muscle_clock', q + r * 0.002, r, 0.030, bezel=0.005) if False else None
    C.text('Super Sport', C.face(-0.55, 0.785)[0] + C.face(-0.55, 0.785)[1] * 0.0005, C.face(-0.55, 0.785)[1], 0.024, CH, slant=0.15, font='C:/Windows/Fonts/segoescb.ttf')
    knobs(C, (0.640, 0.800, 'l_lights', 'black'), (0.640, 0.740, 'l_wiper', 'black'), (0.158, 0.700, 'l_lighter', 'black'), r=0) if False else knobs(C, (0.640, 0.800, 'l_lights', 'black'), (0.640, 0.735, 'l_wiper', 'black')); ignition(C, 0.150, 0.800)
    for x, y in ((0.720, 0.780), (-0.70, 0.780)):                                                              # round air vents at the ends
        q, r = C.face(x if x < 0 else 0.700, y); C.lathe([(0.026, 0), (0.026, 0.006), (0.022, 0.009), (0.020, 0.003), (0, 0.003)], q, r, [CH, BK], seg=20, cells=np.broadcast_to(np.array([0, 0, 0, 1])[None], (C.seg(20, 6), 4)))
        for k in (-1, 0, 1) if not C.lod else ():
            C.box(q + r * 0.006 + V(0, k * 0.011, 0), (0.038, 0.002, 0.008), BK, r=0.0008)
    # ---- the console
    N = C.seg(16, 6) + 1
    zz = np.linspace(-0.40, 0.50, N)
    top = lambda z: float(np.interp(z, [-0.40, -0.14, -0.05, 0.22, 0.50], [0.640, 0.640, 0.585, 0.575, 0.690]))
    P = []
    for z in zz:
        y, w = top(z), 0.098 - 0.012 * smooth(0.1, 0.5, z)
        P.append([V(-w - 0.008, 0.45, z), V(-w, y - 0.020, z), V(-w + 0.004, y - 0.006, z), V(-w + 0.016, y, z), V(w - 0.016, y, z), V(w - 0.004, y - 0.006, z), V(w, y - 0.020, z), V(w + 0.008, 0.45, z)])
    mid = (zz[1:] + zz[:-1]) / 2
    cl = np.zeros((N - 1, 7), int); cl[(mid > -0.05) & (mid < 0.44), 3] = 1
    C.grid(np.array(P), [('vinyl', 'seat'), ('wood', 'wood')], away=V(0, 0.45, 0.05), cells=cl)
    C.fan(np.array(P)[0], V(0, 0, -1), ('vinyl', 'seat'))
    for s in (-1, 1):
        C.tube([V(s * (0.098 - 0.012 * smooth(0.1, 0.5, z) - 0.014), top(z) + 0.001, z) for z in np.linspace(-0.05, 0.44, C.seg(10, 4))], 0.0025, CH, sides=5)
    b = V(0.0, top(0.12), 0.12)                                                                                # lever: boot, chrome stick, ball
    C.lathe([(0.052, 0.0), (0.050, 0.006), (0.040, 0.018), (0.034, 0.024), (0.022, 0.044), (0.012, 0.055), (0.009, 0.058)], b, unit(V(0, 1, -0.12)), ('rubber', 'rubber'), seg=22)
    C.bez(b + V(0, 0.003, 0), V(0, 1, 0), 0.112, 0.120, r=0.003, corner=0.02, up=(0, 0, 1))
    e = b + V(0.004, 0.185, -0.055); C.tube(spline([b + V(0, 0.05, -0.006), b + V(0.001, 0.11, -0.020), e], C.seg(8, 3)), 0.0062, CH, sides=8); d = unit(e - b - V(0, 0.05, 0))
    t = np.linspace(-1.25, np.pi / 2, C.seg(9, 5)); C.lathe([(0.0215 * math.cos(a), 0.0215 * math.sin(a)) for a in t], e + d * 0.018, d, ('plastic', 'knob'), seg=18); C.picture('knob4', e + d * 0.0385, d, 0.020, up=(0, 0, 1)) if not C.lod else None
    C.box(V(0, 0.641, -0.27), (0.150, 0.010, 0.22), ('vinyl', 'seat'), r=0.004); C.box(V(0, 0.648, -0.170), (0.05, 0.008, 0.012), CH, r=0.002)
    ashtray(C, V(0, top(0.36) + 0.002, 0.36), unit(V(0, 1, -0.38)), 0.10, 0.045, ('brushed', 'metal'), up=(0, 0, 1))
    if not C.lod:
        C.box(V(-0.030, top(-0.0) + 0.010, 0.00), (0.056, 0.022, 0.086), ('paint', 'print'), r=0.002); C.picture('cigs', V(-0.030, top(0.0) + 0.0215, 0.00), V(0, 1, 0), 0.054, 0.084, up=(0, 0, 1))
        C.box(V(0.036, top(-0.0) + 0.006, 0.020), (0.036, 0.012, 0.052), ('paint', 'print'), r=0.001); C.picture('matches', V(0.036, top(0.0) + 0.0125, 0.020), V(0, 1, 0), 0.034, 0.050, up=(0.1, 0, 1))
    # ---- the wheel: wood on three drilled spokes
    H = Helm(C)
    H.rim(('wood', 'wood')); H.hub([(0.0, -0.034), (0.030, -0.033), (0.034, -0.010), (0.044, 0.000), (0.046, 0.006), (0.040, 0.014), (0.030, 0.0165), (0.028, 0.0155), (0.022, 0.019), (0, 0.022)], [BK, ('brushed', 'metal'), ('plastic', 'accent')], cells=[0, 0, 0, 1, 1, 0, 0, 1, 2])
    for q in (0, 180, 270):
        H.spoke(q, 0.038, H.R - 0.006, 0.000, -0.002, 0.0175, 0.0135, 0.14, ('brushed', 'metal'), n=6)
        for k in (0.075, 0.103, 0.129) if not C.lod else ():
            C.part = 'wheel'; C.lathe([(0.0062 - 0.012 * (k - 0.075), 0.0), (0, 0.0005)], H.at(q, k, 0.0028), H.n, ('plastic', 'under'), seg=12); C.part = 'body'
    H.column(0.30, r0=0.028, r1=0.040, mat=('plastic', 'black'), collar=False); H.stalk(1, 0.060, 0.125, 0.012, 0.012, mat=BK, knob=BK, kr=0.006, kl=0.034, r=0.0045)
    pad_pedal(C, V(0.385, 0.590, 0.665), 0.070, 0.052, arm_top=V(0.385, 0.70, 0.74)); pad_pedal(C, V(0.505, 0.590, 0.665), 0.058, 0.052, arm_top=V(0.505, 0.70, 0.74)); gas_pedal(C, V(0.236, 0.462, 0.605), V(0.232, 0.565, 0.715), w=0.046)
    # ---- buckets and the little bench behind
    mt = ('vinyl', 'insert')
    for s in (1, -1):
        c = 0.38 * s
        C.cushion([(-0.27, 0.47), (0.150, 0.47, .02), (0.170, 0.595, .05), (0.08, 0.648, .08), (-0.205, 0.605, .05), (-0.275, 0.590)], c - 0.245, c + 0.245, end=0.050, crown=0.0, zones=[dict(s=(0.18, -0.02), x=(c - 0.150, c + 0.150), mat=mt, w=0.050, deep=0.005, pipe='seat')], sag=[(c, 0.36, 0.010, 0.13)])
        C.cushion([(-0.215, 0.54), (-0.230, 0.62, .03), (-0.325, 0.97, .20), (-0.368, 1.120, .05), (-0.435, 1.105, .04), (-0.375, 0.80, .1), (-0.345, 0.45)], c - 0.240, c + 0.240, end=0.048, crown=0.0, taper=lambda t: 1 - 0.34 * smooth(0.26, 0.42, t) + 0.34 * smooth(0.56, 0.72, t),
                  zones=[dict(s=(0.10, 0.40), x=(c - 0.150, c + 0.150), mat=mt, w=0.050, deep=0.005, pipe='seat'), dict(s=(0.72, 1.4), mat=('plastic', 'black'))], sag=[(c, 0.22, 0.008, 0.12)])
        C.box(V(c, 0.448, -0.06), (0.36, 0.05, 0.34), BK, r=0.008)
        for k in (-1, 1) if not C.lod else ():
            C.box(V(c + k * 0.15, 0.434, -0.05), (0.022, 0.020, 0.42), ('brushed', 'metal'), r=0.003)
        # a lap belt lies across the seat: it had them from the factory
        if not C.lod:
            for k, z1 in ((1, 0.02), (-1, -0.03)):
                q = [C.hit((x, 0.95, z), (0, -1, 0))[0] + V(0, 0.0015, 0) for x, z in zip(np.linspace(c + k * 0.20, c + k * 0.045, 9), np.linspace(-0.17, z1, 9))]
                q = np.array(q); w = V(0, 0, 0.022); C.grid(np.stack([q - w, q + w], 1), ('canvas', 'black'), toward=V(c, 3, 0))
                C.box(q[-1] + V(-k * 0.016, 0.006, 0), (0.044, 0.012, 0.050), CH, r=0.003)
    bench(C, 0.700, -0.62, -1.02, 0.585, 0.42, 0.925, mt, 0.050, rake=0.10, deep=0.005, thick=0.08, rolls=0.10)
    shelf(C, 0.935, -1.16, 0.74, lambda x: C.shell.foot(min(abs(x), 0.60), False, .9), mat=('canvas', 'black'), w=lambda z: 0.735)
    both(lambda s: speaker(C, V(s * 0.38, 0.944, -1.30), V(0, 1, 0), 0.22, 0.14, ('mesh', 'black'), None, up=(0, 0, 1)))
    # ---- doors: moulded, a long rest that runs up into the pull
    X = lambda y, z: 0.726 + 0.050 * smooth(0.90, 0.62, y)
    lo, hi = lambda f: 0.575 + 0.085 * smooth(0.35, 1.0, f), lambda f: 0.735 + 0.055 * smooth(0.35, 1.0, f)
    front = dict(cv=[0.430, 0.520, lo, hi, 0.905], bands=[dict(mat=('carpet', 'carpet'), n=2), dict(mat=('vinyl', 'card'), puff=0.003), dict(mat=('vinyl', 'insert'), w=0.022, dir='s', rolls=6, deep=0.004), dict(mat=('vinyl', 'card'), puff=0.008)], strips=[(1, 0.003, CH), (2, 0.003, CH), (3, 0.003, CH)],
                 arm=dict(f=(0.12, 0.62), y=0.700, out=0.060, h=0.044, mat=('vinyl', 'card'), scoop=0.012), handle=(0.74, 0.815, 180, dict(long=0.085, plate=0.016)), crank=(0.72, 0.625, 230, dict(knob=BK, long=0.085, plate=0.020)))
    rear = dict(z=(-0.93, D['zr'] - 0.014), nz=10, cv=[0.430, 0.60, 0.750, 0.905], bands=[dict(mat=('vinyl', 'card'), puff=0.003), dict(mat=('vinyl', 'insert'), w=0.022, dir='s', rolls=6, deep=0.004), dict(mat=('vinyl', 'card'), puff=0.008)], strips=[(1, 0.003, CH), (2, 0.003, CH)])
    sides(C, D, X, (0.430, 0.905), front, rear, kick=(0.80, 0.80), floor_y=0.42, latch=0.70, lock=BK, jamb=('paint', 'paint1'))
    quarter(C, -1.24, -0.932, 0.46, 0.905, 0.726)
    # ---- overhead
    glasshouse(C, 0.93, D, z=(-1.7, 1.0), soft=lambda m: m[:, 2] < -0.50); bows(C, (0.05, -0.25, -0.52), 0.50)
    surround(C, r=0.012, mat=('pad', 'pad'), sides=False, top=False, foot=True, inn=0.022, flat=(1.8, 0.7))
    r = C.shell.roof(0.36, 0.13) or 1.27
    visor(C, 1, 0.09, 0.50, 0.175, r - 0.018, drop=0.13); visor(C, -1, 0.09, 0.50, 0.175, r - 0.018, drop=0.13)
    y = C.shell.roof(0, 0.14) or 1.30; mirror(C, V(0, y - 0.062, 0.215), 0.215, 0.050, arm=V(0, y - 0.010, 0.235), back=BK, corner=0.012); lamp(C, V(0, C.shell.roof(0, -0.18) - 0.010, -0.18), V(0, -1, 0), w=0.085, d=0.065)
    C.meta['trims'] = [dict(seat='#1b1b1b', insert='#1f1f1f', piping='#1b1b1b', carpet='#201f1e', liner='#6e675c', wheel='#1b1b1b', wood='#7a4a26', dash='#1a1a1a', pad='#1b1b1b', knob='#1a1a1a', card='#1c1c1c', card2='#222120', accent='#d8622a', garnish='paint1'),
                       dict(seat='#1c1b1a', insert='#8c7a5e', piping='#1b1b1b', carpet='#2a2622', liner='#776f62', wheel='#1b1b1b', wood='#83522c', dash='#1a1a1a', pad='#1c1b1a', knob='#1a1a1a', card='#1f1d1b', card2='#222120', accent='#e0e0d8', garnish='paint1')]


@car
def volga(C):
    """The Soviet saloon: a painted steel dashboard with a wide clear scale, ivory everywhere, a chrome ring for the horn, seats like a sofa."""
    foot = lambda x: (lambda f: f if f and f[1] < 1.3 and f[0] > 1.0 else (1.120, 0.905))(C.shell.foot(min(abs(x), 0.60), lo=0.6))
    D = DOORS['volga']
    S = floor(C, 0.80, [(-0.50, 0.50), (-0.52, 0.362, .05), (0.70, 0.348, .1), (0.92, 0.356, .10), (1.115, 0.60, .04), (1.125, 1.12)], tunnel=(0.10, 0.15), mats=(('rubber', 'carpet'), ('liner', 'under')), split=4)
    both(lambda s: mat(C, S, 0.18 * s, 0.70 * s, S.at(0.50), S.at(0.94), swap=False, m=('carpet', 'accent'))); mat(C, S, -0.70, 0.70, S.at(-0.48), S.at(-0.16), swap=False, m=('carpet', 'accent'))
    both(lambda s: sill(C, s, -0.80, 0.82, 0.80, 0.865, 0.362))

    def sec(x):
        k, f = smooth(0.60, 0.80, abs(x)), foot(x)
        z = -0.045 * k
        return [(1.06, 0.95), (0.955 + z, 0.925, .01), (0.918 + z, 0.920, .020), (0.892 + z, 0.985, .03), (0.900 + z, 1.105, .03), (0.906 + z, min(1.150, f[0] - 0.014), .040), (0.97 + z, min(1.176, f[0] - 0.010), .05), (f[1] + 0.03, f[0] - 0.004)]
    dash(C, np.linspace(-0.80, 0.80, C.seg(28, 10) + 1), dash_top(C, sec, first=5, gap=0.006), [('plastic', 'under'), ('paint', 'dash'), ('paint', 'dash'), ('paint', 'dash'), ('paint', 'dash'), ('paint', 'dash'), ('paint', 'pad')])
    bar(C, 0.968, (-0.785, 0.785), 0.0042, lift=0.001)
    # the instruments: the half round scale under its hood, four little ones in a row below it
    n = unit(V(0, 0.22, -1))
    a = np.radians(np.linspace(0, 180, C.seg(28, 12)))
    o = np.concatenate([np.stack([0.180 * np.cos(a), 0.012 + 0.098 * np.sin(a) ** 0.8], 1), [(-0.180, -0.050), (-0.165, -0.068), (0.165, -0.068), (0.180, -0.050)]])
    at = pod(C, V(0.408, 1.078, 0.868), n, o, 0.10, [('paint', 'dash'), CH, ('paint', 'garnish')], lip=0.008, sink=0.020, grow=0.012)
    r, q = 0.095, np.concatenate([np.stack([np.cos(a), np.sin(a)], 1), [(-1.0, -0.10), (1.0, -0.10)]]) * 0.095
    C.add([at(x, y, 0.003) for x, y in q], [(0, i, i + 1) for i in range(1, len(q) - 1)], ('dial', 'lit'), C.uv('volga_speed', q[:, 0] / r * 0.90, -0.815 + q[:, 1] / r * 1.76), N=np.broadcast_to(n, (len(q), 3)), toward=at(0, 0) + n)
    C.tube([at(x * 1.02, y * 1.02, 0.004) for x, y in q], 0.0032, CH, sides=6, closed=True); C.needle(at(0, 0.0, 0.006), n, (0, 1, 0), r * 0.92, (-84, 84, 140), 0, 'speed', wide=0.0024)
    for i, (k, v, mv) in enumerate((('amp', 0.55, None), ('oil', 0.6, None), ('temp', 0.6, None), ('fuel', 0.6, 'fuel'))):
        C.dial('volga_' + k, at((-0.129, -0.129, 0.129, 0.129)[i], (0.022, -0.032, -0.032, 0.022)[i], 0.002), n, 0.0215, bezel=0.003, deep=0.005, value=v, moves=mv)
    # the middle: loudspeaker over the radio, clock on the lid
    p, m = C.face(0.0, 1.085); speaker(C, p, m, 0.225, 0.088, ('mesh', 'garnish'), CH, bars=0, r=0.004)
    if not C.lod:
        for i in range(-3, 4):
            C.tube([p + m * 0.003 + V(i * 0.030, -0.040, 0), p + m * 0.003 + V(i * 0.030, 0.040, 0)], 0.0022, CH, sides=5)
    p, m = C.face(0.0, 1.004); radio(C, p + m * 0.001, m, 'volga_radio', w=0.232, h=0.048, scale=(0.142, 0.027), keys=0, kr=0.013)
    p, m = C.face(-0.43, 1.055); lid(C, p, m, 0.37, 0.125, ('paint', 'dash'), corner=0.030); C.dial('volga_clock', p + m * 0.0045 + V(0.0, 0.0, 0), m, 0.036, bezel=0.006)
    C.text('Волга', C.face(-0.70, 1.055)[0], C.face(-0.70, 1.055)[1], 0.034, CH, slant=0.1)
    knobs(C, (0.665, 1.050, 'l_svet', 'knob', 0.013), (0.665, 0.995, 'l_stekl', 'knob', 0.013), (0.175, 0.945, 'l_podsos', 'knob'), (0.085, 0.945, 'l_pechka', 'knob'), (-0.085, 0.945, 'l_prik', 'black')); ignition(C, 0.185, 1.045)
    p, m = C.face(-0.245, 0.945); ashtray(C, p, m, 0.10, 0.034, ('paint', 'dash'))
    C.tube([(0.69, 0.93, 0.98), (0.69, 0.905, 0.855)], 0.006, CH, sides=6); C.lathe([(0.010, 0), (0.015, 0.008), (0.012, 0.022), (0, 0.024)], V(0.69, 0.904, 0.852), V(0, -0.2, -1), IV, seg=12)       # the hand brake's pull
    # ---- the wheel: ivory, two spokes, the chrome ring all the way round
    H = Helm(C)
    H.rim(); H.hub([(0.0, -0.035), (0.034, -0.034), (0.040, -0.012), (0.048, 0.002), (0.046, 0.010), (0.034, 0.017), (0.0325, 0.0165), (0.0305, 0.021), (0.022, 0.025), (0, 0.027)], [('plastic', 'wheel'), CH, ('plastic', 'red')], cells=[0, 0, 0, 0, 0, 1, 1, 1, 2])
    for q in (-14, 194):
        H.spoke(q, 0.036, H.R - 0.004, -0.004, -0.002, 0.018, 0.013, 0.5)
    H.ring(0.126, 0.012, tube=0.0042)
    for q in (0, 90, 180, 270):
        H.spoke(q, 0.044, 0.126, 0.008, 0.012, 0.0045, 0.0038, 0.7, CH, n=4)
    H.column(0.36, r0=0.029, r1=0.029, mat=('paint', 'garnish')); H.stalk(1, 0.070, 0.105, 0.010, 0.010, kr=0.009, kl=0.018); H.stalk(-1, 0.095, 0.150, 0.045, 0.015, kr=0.015, kl=0.026)
    for x in (0.408, 0.535):
        pad_pedal(C, V(x, 0.530, 0.985), 0.066, 0.056, arm_top=V(x, 0.92, 1.07), corner=0.024, trim=False)
    gas_pedal(C, V(0.266, 0.372, 0.905), V(0.262, 0.485, 1.040), w=0.048)
    # ---- seats
    q = ('stripe', 'insert')
    C.box(V(0, 0.405, 0.27), (1.40, 0.10, 0.44), ('paint', 'dash'), r=0.01)
    for x0, x1 in ((-0.770, 0.770),):
        C.cushion([(0.02, 0.45), (0.560, 0.45, .02), (0.578, 0.600, .06), (0.44, 0.655, .12), (0.110, 0.600, .05), (0.04, 0.585)], x0, x1, end=0.055, crown=0.010, base=('vinyl', 'seat'), zones=[dict(s=(0.17, -0.02), x=(x0 + 0.09, x1 - 0.09), mat=q, w=0.150, deep=0.012, pipe='piping')], sag=[(0.41, 0.36, 0.014, 0.17), (-0.41, 0.36, 0.008, 0.17)])
        C.cushion([(0.11, 0.55), (0.100, 0.62, .03), (0.010, 1.030, .07), (-0.095, 1.015, .06), (-0.070, 0.46)], x0, x1, end=0.060, crown=0.010, base=('vinyl', 'seat'), zones=[dict(s=(0.10, 0.415), x=(x0 + 0.09, x1 - 0.09), mat=q, w=0.150, deep=0.012, pipe='piping'), dict(s=(0.62, 1.3), mat=('vinyl', 'card'))], sag=[(0.41, 0.24, 0.008, 0.17)])
    if not C.lod:
        C.tube(spline([(-0.50, 0.90, -0.095), (-0.25, 0.880, -0.125), (0, 0.875, -0.130), (0.25, 0.880, -0.125), (0.50, 0.90, -0.095)], 20), 0.009, CH, sides=8)
    C.cushion([(-1.00, 0.42), (-0.46, 0.42, .02), (-0.445, 0.575, .06), (-0.58, 0.630, .12), (-0.93, 0.580, .05), (-1.00, 0.565)], -0.795, 0.795, end=0.055, crown=0.010, zones=[dict(s=(0.17, -0.02), x=(-0.69, 0.69), mat=q, w=0.150, deep=0.012, pipe='piping')], sag=[(0.4, 0.36, 0.008, 0.17), (-0.4, 0.36, 0.008, 0.17)])
    C.cushion([(-0.92, 0.53), (-0.930, 0.60, .03), (-1.045, 1.055, .07), (-1.135, 1.050, .05), (-1.10, 0.55)], -0.785, 0.785, end=0.060, crown=0.010, zones=[dict(s=(0.10, 0.460), x=(-0.65, 0.65), mat=q, w=0.150, deep=0.012, pipe='piping')])
    C.cushion([(-0.93, 0.66), (-0.72, 0.66, .02), (-0.71, 0.745, .03), (-0.96, 0.775, .02), (-1.0, 0.70)], -0.10, 0.10, end=0.030, crown=0.004)
    shelf(C, 1.074, -1.08, 0.79, lambda x: C.shell.foot(min(abs(x), 0.64), False, .9), w=lambda z: float(np.interp(z, [-1.45, -1.1], [0.66, 0.745])))
    if not C.lod:
        C.picture('map', V(0.30, 1.091, -1.25), V(0.02, 1, 0), 0.24, up=(-0.2, 0, 1), lift=0.004, bend=0.004)
    # ---- doors
    X = lambda y, z: 0.798 + 0.018 * smooth(1.05, 0.75, y) - 0.03 * smooth(0.50, 0.38, y)
    bn = [dict(mat=('vinyl', 'card'), puff=0.003), dict(mat=('vinyl', 'card'), puff=0.010), dict(mat=('stripe', 'insert'), puff=0.010), dict(mat=('paint', 'dash'), n=2)]
    cv, st = [0.375, 0.520, 0.800, 0.985, 1.078], [(1, 0.004, ('vinyl', 'piping')), (2, 0.0055, CH, 1.4), (3, 0.0045, CH)]
    front = dict(cv=cv, bands=bn, strips=st, arm=dict(f=(0.26, 0.64), y=0.770, out=0.060, h=0.055, mat=('vinyl', 'seat')), handle=(0.76, 0.895, 180, dict(long=0.095)), crank=(0.76, 0.690, 215, dict(knob=IV, long=0.085)))
    rear = dict(z=(-0.915, D['zr'] - 0.014), cv=cv, bands=bn, strips=st, arm=dict(f=(0.30, 0.68), y=0.760, out=0.055, h=0.055, mat=('vinyl', 'seat'), ash=True), handle=(0.86, 0.895, 180, dict(long=0.095)), crank=(0.86, 0.690, 215, dict(knob=IV, long=0.085)))
    sides(C, D, X, (0.375, 1.078), front, rear, kick=(1.12, 0.98), floor_y=0.36, latch=0.80)
    both(lambda s: [C.box(V(s * 0.780, 0.610, -0.965), (0.215, 0.160, 0.270), ('vinyl', 'seat'), r=0.022), C.box(V(s * 0.812, 0.70, -1.000), (0.080, 0.22, 0.160), ('vinyl', 'card'), r=0.012)])           # padded over the wheel
    # the side over the rear wheel, behind the back door
    both(lambda s: C.card(s, lambda y: -1.10, lambda y: -0.925, lambda y, z: 0.795, [0.62, 1.078], [dict(mat=('vinyl', 'card'), n=3)], nz=3))
    # ---- overhead
    glasshouse(C, 1.10, D, z=(-1.75, 1.2), soft=lambda m: m[:, 2] < -0.95); bows(C, (0.42, 0.18, -0.08, -0.36, -0.64, -0.90), 0.55)
    surround(C, r=0.013, mat=('paint', 'garnish'), hi=0.05)
    r = C.shell.roof(0.40, 0.50) or 1.59
    visor(C, 1, 0.12, 0.56, 0.555, r - 0.032, drop=0.14, mat=('canvas', 'liner'), tuck='permit'); visor(C, -1, 0.12, 0.56, 0.555, r - 0.032, drop=0.14, mat=('canvas', 'liner'))
    y = C.shell.roof(0, 0.60) or 1.60; mirror(C, V(0, y - 0.085, 0.575), 0.185, 0.056, arm=V(0, y - 0.012, 0.630), corner=0.026); lamp(C, V(0, C.shell.roof(0, -0.10) - 0.010, -0.10), V(0, -1, 0), w=0.105, d=0.060, h=0.022)
    both(lambda s: [C.tube(spline([(s * 0.655, 1.485, z + 0.075), (s * 0.632, 1.462, z + 0.03), (s * 0.632, 1.462, z - 0.03), (s * 0.655, 1.485, z - 0.075)], 8), 0.007, ('plastic', 'knob'), sides=7) for z in ((0.05, -0.55) if s < 0 else (-0.55,))])
    C.meta['trims'] = [dict(seat='#8a7f6a', insert='#9a8a6c', piping='#cbbf9f', carpet='#3b3833', liner='#cdc4ad', wheel='#dcd2b4', dash='paint1', pad='paint1', knob='#e6dcbe', card='#8f8673', card2='#6d6555', accent='#7a3a2e', garnish='#d6ccb0'),
                       dict(seat='#5d6a6a', insert='#8b9490', piping='#c9c4b0', carpet='#33383a', liner='#c6c0ad', wheel='#dcd2b4', dash='paint1', pad='paint1', knob='#e6dcbe', card='#67736f', card2='#4c5654', accent='#5b2f2a', garnish='#d6ccb0'),
                       dict(seat='#6e3a2f', insert='#a3785a', piping='#cbb48e', carpet='#3a2b25', liner='#cdc4ad', wheel='#dcd2b4', dash='paint1', pad='paint1', knob='#e6dcbe', card='#7a4438', card2='#55332a', accent='#3f5a5c', garnish='#d6ccb0')]


@car
def chevy(C):
    """The four-door of 1953: a tall painted dashboard with a round hooded dial, woodgrain, brown cloth; the oldest and most tired of them."""
    foot = lambda x: C.shell.foot(min(abs(x), 0.56), lo=0.3) or (1.247, 0.745)
    D = DOORS['chevy']
    S = floor(C, 0.82, [(-0.78, 0.56), (-0.80, 0.462, .05), (0.55, 0.455, .1), (0.72, 0.462, .10), (0.915, 0.66, .04), (0.925, 1.15)], tunnel=(0.075, 0.14), mats=(('rubber', 'carpet'), ('liner', 'under')), split=4)
    mat(C, S, 0.18, 0.70, S.at(0.24), S.at(0.72), m=('carpet', 'card2'), swap=False); mat(C, S, -0.70, -0.18, S.at(0.22), S.at(0.68), m=('carpet', 'card2'), swap=False); mat(C, S, -0.72, 0.72, S.at(-0.72), S.at(-0.36), m=('carpet', 'card2'), swap=False)
    both(lambda s: sill(C, s, -0.90, 0.92, 0.82, 0.925, 0.458))

    def sec(x):
        k, f = smooth(0.60, 0.82, abs(x)), foot(x)
        z = -0.05 * k
        t = 1.185 - 0.075 * smooth(0.55, 0.82, abs(x))
        return [(0.88, 0.90), (0.720 + z, 0.868, .01), (0.688 + z, 0.862, .018), (0.676 + z, 0.925, .015), (0.690 + z, 0.942, .006), (0.696 + z, t - 0.055, .010), (0.672 + z, t - 0.035, .018), (0.690 + z, t, .035), (0.752 + z, t + 0.020, .03), (0.80 + z * 1.6, f[0] - 0.012 - 0.09 * smooth(0.60, 0.82, abs(x)))]
    dash(C, np.linspace(-0.785, 0.785, C.seg(28, 10) + 1), dash_top(C, sec, first=7, gap=0.006), [('plastic', 'under'), ('paint', 'dash'), ('paint', 'dash'), CH, ('wood', 'wood'), CH, ('paint', 'dash'), ('paint', 'pad'), ('paint', 'pad')])
    n = unit(V(0, 0.24, -1))
    at = pod(C, V(0.44, 1.098, 0.655), n, ellipse(0.098, 0.094, C.seg(44, 16)), 0.085, [('paint', 'dash'), CH, ('paint', 'garnish')], lip=0.008, sink=0.020, grow=0.010)
    C.dial('chevy_speed', at(0, 0, 0.003), n, 0.073, bezel=0.007, deep=0.010, value=0, moves='speed', needle_mat=('plastic', 'red'))
    for x, y, k, v, mv in ((0.590, 1.095, 'fuel', 0.35, 'fuel'), (0.590, 1.028, 'temp', 0.7, None), (0.290, 1.095, 'amp', 0.5, None), (0.290, 1.028, 'oil', 0.45, None)):
        p, m = C.face(x, y); C.dial('chevy_' + k, p + m * 0.002, m, 0.0255, bezel=0.005, deep=0.008, value=v, moves=mv, needle_mat=IV)
    # the tall grille of the loudspeaker in the middle, radio in its foot, clock above the glove box
    p, m = C.face(0.0, 1.052); rot = np.array(basis(m))
    o = [(-0.115, -0.082), (0.115, -0.082), (0.100, 0.080), (-0.100, 0.080)]
    C.plate(fillet([(*q, .012) for q in o], C.seg(3, 1), True)[0], p, m, ('mesh', 'black'), thick=0.002, bevel=0.0008); C.tube([p + m * 0.002 + rot[0] * a + rot[1] * b for a, b in fillet([(*q, .012) for q in o], C.seg(3, 1), True)[0]], 0.0045, CH, sides=6, closed=True)
    for i in range(8 if not C.lod else 3):
        y = -0.028 + i * (0.0135 if not C.lod else 0.036); w = 0.104 - 0.012 * (y + 0.08) / 0.16; C.box(p + m * 0.005 + rot[1] * y, (w * 2 - 0.008, 0.006, 0.008), CH, r=0.002, rot=rot)
    radio(C, p + m * 0.001 - rot[1] * 0.057, m, 'chevy_radio', w=0.214, h=0.040, scale=(0.132, 0.025), keys=0, kr=0.012)
    p, m = C.face(-0.45, 1.040); lid(C, p, m, 0.36, 0.125, ('wood', 'wood'), corner=0.014); C.dial('chevy_clock', p + m * 0.004 + V(0.095, 0.004, 0), m, 0.033, bezel=0.006); C.text('Deluxe', p + m * 0.004 + V(-0.060, 0.010, 0), m, 0.042, CH, slant=0.1)
    knobs(C, (0.705, 0.905, 'l_lights', 'knob', 0.012), (0.625, 0.905, 'l_wiper', 'knob', 0.012), (0.220, 0.905, 'l_choke', 'knob', 0.012), (0.140, 0.905, 'l_thro', 'knob', 0.012), (0.060, 0.905, 'l_lighter', 'black')); ignition(C, 0.535, 0.905)
    p, m = C.face(-0.12, 0.905); ashtray(C, p, m, 0.105, 0.034); p, m = C.face(-0.36, 0.905); slides(C, p, m, 'coupe_heat', w=0.100, h=0.036)
    # an under-dash heater box: a round thing with a chrome boss, as they were sold then
    q = V(-0.30, 0.745, 0.800); C.lathe([(0.0, -0.07), (0.088, -0.07), (0.095, -0.05), (0.095, 0.045), (0.085, 0.060), (0.040, 0.064), (0.036, 0.072), (0, 0.075)], q, V(0, -0.1, -1), [('paint', 'garnish'), CH], seg=26, cells=np.broadcast_to(np.array([0, 0, 0, 0, 0, 1, 1])[None], (C.seg(26, 6), 7)))
    for i in range(10 if not C.lod else 0):
        t = i * math.pi / 5; C.box(q + V(0.063 * math.cos(t), 0.063 * math.sin(t), -0.0625), (0.036, 0.006, 0.006), CH, r=0.002, rot=np.array([[math.cos(t), math.sin(t), 0], [-math.sin(t), math.cos(t), 0], [0, 0, 1]]))
    # ---- the wheel: big, two spokes, bound with tape where it cracked
    H = Helm(C)
    H.rim(); H.hub([(0.0, -0.035), (0.032, -0.034), (0.040, -0.016), (0.046, 0.000), (0.044, 0.010), (0.030, 0.018), (0.0285, 0.017), (0.027, 0.022), (0.020, 0.025), (0, 0.0265)], [('plastic', 'wheel'), CH, ('plastic', 'accent')], cells=[0, 0, 0, 0, 0, 1, 1, 1, 2])
    for q in (12, 168):
        H.spoke(q, 0.036, H.R - 0.004, -0.004, -0.002, 0.022, 0.014, 0.5, bow=0.004)
    H.ring(0.132, 0.010, a0=192, a1=348, tube=0.0040); H.spoke(192, 0.042, 0.132, 0.006, 0.010, 0.0045, 0.004, 0.7, CH, n=4); H.spoke(348, 0.042, 0.132, 0.006, 0.010, 0.0045, 0.004, 0.7, CH, n=4)
    if not C.lod:
        C.part = 'wheel'; C.tube(H.at(np.linspace(62, 84, 8), H.R), 0.0153, ('canvas', 'black'), sides=10, caps=False); C.part = 'body'
    H.column(0.32, r0=0.028, r1=0.028, mat=('paint', 'dash')); H.stalk(-1, 0.075, 0.155, 0.040, 0.012, kr=0.014, kl=0.026); H.stalk(1, 0.055, 0.105, 0.010, 0.010, kr=0.008, kl=0.018)
    for x in (0.44, 0.565):
        C.lathe([(0.036, 0), (0.036, 0.006), (0.030, 0.010), (0, 0.010)], V(x, 0.615, 0.795), V(0, 0.52, -0.85), RB, seg=20); C.tube(spline([(x, 0.612, 0.800), (x, 0.55, 0.835), (x, 0.52, 0.86)], C.seg(5, 3)), 0.009, BK, sides=6)
    gas_pedal(C, V(0.300, 0.482, 0.680), V(0.296, 0.580, 0.815), w=0.050)
    # ---- seats
    q = ('cloth', 'insert')
    C.box(V(0, 0.480, 0.00), (1.44, 0.06, 0.40), BK, r=0.01)
    bench(C, 0.785, 0.250, -0.225, 0.585, 0.475, 1.040, q, 0.44, sag=[(0.44, 0.34, 0.016, 0.17), (-0.44, 0.34, 0.010, 0.17)], deep=0.010, rolls=0.03, rake=0.11, thick=0.10, panel=(0.13, -0.02, 0.10, 0.26), base=('cloth', 'seat'), backing=('cloth', 'card'))
    if not C.lod:
        C.tube(spline([(-0.56, 0.900, -0.435), (-0.30, 0.875, -0.462), (0, 0.870, -0.466), (0.30, 0.875, -0.462), (0.56, 0.900, -0.435)], 22), 0.007, ('cloth', 'piping'), sides=6)
        q2 = [[C.hit((x, 1.0, z), (0, -1, 0))[0] + V(0, 0.004, 0) for z in np.linspace(-0.12, 0.20, 10)] for x in np.linspace(0.26, 0.62, 12)]; C.grid(np.array(q2), ('stripe', 'accent'), toward=V(0.4, 3, 0))              # a folded blanket over the worst of it
    bench(C, 0.80, -0.80, -1.24, 0.600, 0.46, 1.120, q, 0.44, sag=[(0.42, 0.34, 0.012, 0.17), (-0.42, 0.34, 0.012, 0.17)], deep=0.010, rolls=0.03, rake=0.10, thick=0.09, panel=(0.13, -0.02, 0.10, 0.26), base=('cloth', 'seat'), backing=('cloth', 'card')) if False else None
    C.cushion([(-1.26, 0.47), (-0.80, 0.47, .02), (-0.785, 0.575, .05), (-0.90, 0.605, .10), (-1.20, 0.570, .05), (-1.27, 0.555)], -0.585, 0.585, end=0.050, crown=0.008, base=('cloth', 'seat'), zones=[dict(s=(0.13, -0.02), x=(-0.55, 0.55), mat=q, w=0.37, deep=0.010, pipe='piping')], sag=[(0.3, 0.34, 0.012, 0.16), (-0.3, 0.34, 0.012, 0.16)])
    both(lambda s: C.cushion([(-1.24, 0.47), (-0.86, 0.47, .02), (-0.845, 0.775, .05), (-1.24, 0.800, .04)], min(s * 0.585, s * 0.815), max(s * 0.585, s * 0.815), end=0.030, crown=0.004, base=('vinyl', 'card')))              # the padded humps over the wheels
    C.cushion([(-1.18, 0.52), (-1.190, 0.60, .03), (-1.300, 1.130, .07), (-1.395, 1.115, .05), (-1.36, 0.62)], -0.80, 0.80, end=0.055, crown=0.010, base=('cloth', 'seat'), zones=[dict(s=(0.10, 0.36), x=(-0.77, 0.77), mat=q, w=0.385, deep=0.010, pipe='piping')])
    shelf(C, 1.135, -1.34, 0.78, lambda x: (lambda f: (f[0] - 0.05, f[1]))(C.shell.foot(min(abs(x), 0.56), False, .8)), w=lambda z: 0.70, nz=3)
    # ---- doors
    X = lambda y, z: 0.826 + 0.006 * smooth(1.05, 0.75, y)
    wave = lambda f: 0.845 + 0.03 * np.asarray(f)
    bn = [dict(mat=('rubber', 'carpet'), n=2, swap=True), dict(mat=('vinyl', 'card'), puff=0.004), dict(mat=('cloth', 'insert'), puff=0.010), dict(mat=('wood', 'wood'), n=3)]
    cv, st = [0.470, 0.585, wave, 1.010, 1.090], [(1, 0.004, CH), (2, 0.005, ('vinyl', 'piping')), (3, 0.0045, CH)]
    front = dict(cv=cv, bands=bn, strips=st, arm=dict(f=(0.24, 0.52), y=0.800, out=0.060, h=0.056, mat=('cloth', 'seat')), handle=(0.74, 0.925, 180, dict(long=0.100)), crank=(0.66, 0.720, 215, dict(knob=IV)))
    rear = dict(z=(-0.900, D['zr'] - 0.014), cv=cv, bands=bn, strips=st, arm=dict(f=(0.26, 0.60), y=0.800, out=0.055, h=0.056, mat=('cloth', 'seat'), ash=True), handle=(0.84, 0.925, 180, dict(long=0.100)), crank=(0.76, 0.720, 215, dict(knob=IV)))
    sides(C, D, X, (0.470, 1.090), front, rear, kick=(0.92, 0.98), floor_y=0.455, latch=0.80, gar=('wood', 'wood'))
    both(lambda s: C.card(s, lambda y: -1.40, lambda y: -0.912, lambda y, z: 0.822, [0.74, 1.095], [dict(mat=('cloth', 'card'), n=3)], nz=5))
    # ---- overhead
    glasshouse(C, 1.10, D, z=(-1.75, 1.0), mat=('cloth', 'liner'), liner=('cloth', 'liner'), inner=True, skip=lambda q: (np.abs(q[:, 0]) > 0.60) & (q[:, 2] > 0.30) & (q[:, 1] < 1.44)); bows(C, (0.24, 0.0, -0.26, -0.52, -0.78), 0.56, mat=('cloth', 'liner'))
    surround(C, r=0.019, mat=('paint', 'garnish'), lo=0.0, hi=0.04, side=0.40); surround(C, front=False, r=0.016, mat=('paint', 'garnish'), foot=True)
    r = C.shell.roof(0.40, 0.34) or 1.57
    visor(C, 1, 0.12, 0.60, 0.395, r - 0.030, drop=0.15, mat=('cloth', 'liner'), tuck='photo'); visor(C, -1, 0.12, 0.60, 0.395, r - 0.030, drop=0.15, mat=('cloth', 'liner'))
    y = C.shell.roof(0, 0.42) or 1.57; mirror(C, V(0, y - 0.080, 0.440), 0.180, 0.052, arm=V(0, y - 0.012, 0.490), corner=0.025); lamp(C, V(0, C.shell.roof(0, -0.24) - 0.010, -0.24), V(0, -1, 0), w=0.100, d=0.100, h=0.024)
    C.meta['trims'] = [dict(seat='#6b5a45', insert='#8d7a5e', piping='#b9a782', carpet='#3a332b', liner='#a3957a', wheel='#c9bb95', wood='#6b4123', dash='paint1', pad='paint1', knob='#d9caa2', card='#75634c', card2='#4d4133', accent='#a03a2c', garnish='#8a7a5e'),
                       dict(seat='#5f6360', insert='#858a82', piping='#b8b49e', carpet='#35352f', liner='#a19a86', wheel='#c9bb95', wood='#5e3a22', dash='paint1', pad='paint1', knob='#d9caa2', card='#676b65', card2='#45473f', accent='#2f5f86', garnish='#7a7a6c'),
                       dict(seat='#6a3b33', insert='#94705a', piping='#c0a07c', carpet='#38271f', liner='#a6967b', wheel='#c9bb95', wood='#6b4123', dash='paint1', pad='paint1', knob='#d9caa2', card='#74453a', card2='#4a2f27', accent='#c39a45', garnish='#8a7a5e')]


@car
def police(C):
    """The patrol car: the sedan's cheapest dashboard, and what the department bolted to it."""
    foot = lambda x: C.shell.foot(min(abs(x), 0.8)) or (1.069, 0.70)
    D = DOORS['police']
    S = floor(C, 0.80, [(-0.62, 0.60), (-0.64, 0.462, .05), (0.60, 0.452, .1), (0.80, 0.462, .10), (0.985, 0.66, .04), (0.995, 1.00)], tunnel=(0.085, 0.15), mats=(('rubber', 'rubber'), ('liner', 'under')), split=4)
    both(lambda s: sill(C, s, -1.02, 0.94, 0.80, 0.915, 0.462))

    def sec(x):
        k, f = smooth(0.62, 0.80, abs(x)), foot(x)
        z = -0.045 * k
        return [(0.95, 0.83), (0.70 + z, 0.798, .01), (0.668 + z, 0.798, .014), (0.655 + z, 0.850, .010), (0.672 + z, 0.862, .008), (0.672 + z, 0.992, .010), (0.645 + z, 1.000, .008), (0.650 + z, 1.030, .020), (min(0.80, f[1] - 0.03), min(1.048, f[0] - 0.012), .05), (f[1] + 0.03, f[0] - 0.006)]
    dash(C, np.linspace(-0.80, 0.80, C.seg(26, 10) + 1), dash_top(C, sec, first=6), [('plastic', 'under'), ('paint', 'dash'), ('paint', 'dash'), ('paint', 'dash'), ('paint', 'dash'), ('paint', 'dash'), ('pad', 'pad'), ('pad', 'pad'), ('pad', 'pad')])
    n = unit(V(0, 0.16, -1))
    o, _ = fillet([(-0.185, -0.060, .02), (0.185, -0.060, .02), (0.185, 0.050, .04), (0.085, 0.092, .05), (-0.085, 0.092, .05), (-0.185, 0.050, .04)], C.seg(5, 2), True)
    at = pod(C, V(0.42, 0.955, 0.615), n, o, 0.12, [('pad', 'pad'), ('plastic', 'black'), ('paint', 'dash')], lip=0.008, sink=0.024, grow=0.010)
    C.dial('police_speed', at(0, 0.012, 0.003), n, 0.070, bezel=0.006, value=0, moves='speed', needle_mat=IV)
    C.dial('sedan_temp', at(-0.125, -0.006, 0.003), n, 0.034, bezel=0.004, value=0.5, needle_mat=IV); C.dial('sedan_fuel', at(0.125, -0.006, 0.003), n, 0.034, bezel=0.004, value=0.6, moves='fuel', needle_mat=IV)
    knobs(C, (0.700, 0.930, 'l_lights', 'black'), (0.180, 0.945, 'l_wiper', 'black'), (0.695, 0.826, 'l_brake', 'black'), (0.180, 0.890, 'l_choke', 'black')); ignition(C, 0.205, 0.826)
    p, m = C.face(-0.47, 0.927); lid(C, p, m, 0.38, 0.094, ('paint', 'dash'), corner=0.010)
    p, m = C.face(-0.005, 0.930); C.plate(fillet([(-0.115, -0.036, .01), (0.115, -0.036, .01), (0.115, 0.036, .01), (-0.115, 0.036, .01)], C.seg(3, 1), True)[0], p, m, ('mesh', 'black'), thick=0.002)
    # the switches of the siren and the lamps, on a bracket under the dashboard
    q, rot = V(0.055, 0.768, 0.615), np.array(basis(V(0.12, 0.28, -1)))
    C.box(q, (0.215, 0.060, 0.050), ('paint', 'black'), r=0.004, rot=rot); C.picture('police_switch', q + rot[2] * 0.0255, rot[2], 0.206, 0.054)
    for i in range(4):
        c = q + rot[2] * 0.026 + rot[0] * ((i - 1.5) * 0.0515) - rot[1] * 0.004; C.lathe([(0.007, 0), (0.007, 0.004), (0.004, 0.005)], c, rot[2], CH, seg=10); e = 0.4 if i == 1 else -0.4
        C.tube([c + rot[2] * 0.003, c + rot[2] * 0.020 + rot[1] * e * 0.022], np.array([0.0022, 0.0038]), CH, sides=7)
    C.dome(q + rot[2] * 0.026 + rot[0] * 0.099 + rot[1] * 0.021, rot[2], 0.005, 0.004, ('plastic', 'red'), seg=10)
    # the radio telephone, its hand microphone hung at its side, the curled cord
    q, rot = V(-0.255, 0.722, 0.640), np.array(basis(V(0.30, 0.30, -1)))
    C.box(q, (0.300, 0.100, 0.200), ('paint', 'garnish'), r=0.006, rot=rot); C.picture('police_radio', q + rot[2] * 0.1005, rot[2], 0.290, 0.0906, slot='lit')
    for k in (-0.0675 + 0.081, 0.0605, 0.107 + 0.0):
        C.knob(q + rot[2] * 0.101 + rot[0] * k - rot[1] * 0.0105, rot[2], r=0.0125, long=0.010, stem=0.002, mat=BK, ring=False)
    for s in (-1, 1):
        C.box(q + rot[0] * s * 0.154 + rot[1] * 0.02, (0.004, 0.12, 0.03), ('brushed', 'metal'), r=0.001, rot=rot)
    h = q + rot[0] * -0.178 + rot[2] * 0.085 + rot[1] * 0.012
    C.box(h, (0.030, 0.082, 0.052), BK, r=0.010, rot=rot); C.box(h + rot[2] * 0.0265 + rot[1] * 0.012, (0.020, 0.034, 0.002), ('mesh', 'metal'), r=0.0008, rot=rot)
    if not C.lod:
        a, b = h - rot[1] * 0.042, q - rot[1] * 0.030 + rot[2] * 0.100 - rot[0] * 0.125
        path = spline([a, a + V(0, -0.06, -0.02), (a + b) / 2 + V(0, -0.115, -0.03), b + V(0, -0.05, -0.02), b], 150)
        t = np.linspace(0, 34 * 2 * np.pi, 150); k = np.minimum(1, np.minimum(np.arange(150), 149 - np.arange(150)) / 10)
        C.tube(path + (np.cos(t) * k)[:, None] * V(0, 0, 0.0065) + (np.sin(t) * k)[:, None] * V(0.0040, 0.0040, 0), 0.0021, BK, sides=4)
        # a clip board on the seat, the night's notes on it
    H = Helm(C)
    H.rim(); H.hub([(0.0, -0.035), (0.034, -0.034), (0.038, -0.016), (0.046, 0.000), (0.044, 0.010), (0.030, 0.015), (0.0285, 0.0145), (0.026, 0.019), (0, 0.022)], [('plastic', 'wheel'), CH, BK], cells=[0, 0, 0, 0, 0, 1, 1, 2])
    for a in (4, 176):
        H.spoke(a, 0.034, H.R - 0.004, -0.002, -0.002, 0.020, 0.014, 0.45)
    H.column(0.44, mat=('paint', 'dash'), collar=False); H.stalk(1, 0.075, 0.130, 0.012, 0.012, knob=BK); H.stalk(-1, 0.105, 0.160, 0.055, 0.015, kr=0.012, kl=0.030, knob=BK)
    pad_pedal(C, V(0.42, 0.632, 0.862), 0.085, 0.062, arm_top=V(0.42, 0.83, 0.93), trim=False); pad_pedal(C, V(0.555, 0.632, 0.862), 0.062, 0.062, arm_top=V(0.55, 0.83, 0.93), trim=False); gas_pedal(C, V(0.278, 0.482, 0.795), V(0.272, 0.60, 0.925))
    # ---- seats: heavy vinyl in plain broad rolls
    mt = ('vinyl', 'insert')
    bench(C, 0.775, 0.295, -0.155, 0.713, 0.53, 1.095, mt, 0.155, sag=[(0.42, 0.34, 0.016, 0.16), (-0.42, 0.34, 0.012, 0.16)], deep=0.009, rolls=0.05, pipe='piping'); C.box(V(0, 0.505, 0.06), (1.42, 0.05, 0.42), BK, r=0.01)
    bench(C, 0.785, -0.45, -0.93, 0.710, 0.46, 1.070, mt, 0.155, rake=0.075, deep=0.009, rolls=0.05, pipe='piping', sag=[(0.38, 0.34, 0.010, 0.16), (-0.38, 0.34, 0.010, 0.16)])
    if not C.lod:
        q, u = C.hit((-0.10, 1.0, 0.10), (0, -1, 0)); rot = np.array(basis(unit(V(0.0, 1, 0.02)), (0.25, 0, 1)))
        C.box(q + V(0, 0.010, 0), (0.200, 0.285, 0.005), ('wood', 'wood'), r=0.0015, rot=rot); C.box(q + V(0, 0.015, 0) + rot[1] * 0.128, (0.070, 0.020, 0.008), CH, r=0.003, rot=rot); C.picture('notes', q + V(0, 0.0130, 0) - rot[1] * 0.012, rot[2], 0.180, 0.240, up=rot[1], lift=0.0008)
        a = q + V(0.02, 0.0160, -0.06); C.tube([a, a + V(0.09, 0.0, 0.085)], 0.0035, ('plastic', 'accent'), sides=6)
        # a torch in clips under the glove box, and the cap on the shelf
        C.lathe([(0.0, 0), (0.014, 0.0), (0.014, 0.13), (0.021, 0.155), (0.021, 0.180), (0.018, 0.182), (0, 0.182)], V(-0.62, 0.786, 0.68), V(1, 0, 0), CH, seg=14)
    shelf(C, 1.062, -0.95, 0.80, lambda x: C.shell.foot(min(abs(x), 0.56), False, .5), w=lambda z: 0.80 if z > -1.0 else float(np.interp(z, [-1.2, -1.0], [0.60, 0.80])))
    if not C.lod:
        c = V(0.30, 1.066, -1.055); C.lathe([(0.088, 0.0), (0.090, 0.036), (0.125, 0.058), (0.128, 0.064), (0.110, 0.074), (0, 0.078)], c, V(0, 1, 0.05), ('cloth', 'card2'), seg=24, up=(0, 0, 1)); C.lathe([(0.0905, 0.004), (0.092, 0.006), (0.092, 0.026), (0.0905, 0.028)], c, V(0, 1, 0.05), BK, seg=24, up=(0, 0, 1))
        t = np.linspace(-0.9, 0.9, 11); C.grid(np.stack([[c + V(0.090 * math.sin(a), 0.010, 0.090 * math.cos(a)) for a in t], [c + V(0.098 * math.sin(a), -0.001, 0.055 + 0.098 * math.cos(a) * (1 if abs(a) < .6 else 0.9)) for a in t]], 1), BK, toward=c + V(0, 3, 0.1)); C.dome(c + V(0, 0.046, 0.108), unit(V(0, 0.3, 1)), 0.012, 0.004, ('chrome', 'accent'), seg=12)
    # ---- doors: plain board with one bright strip
    X = lambda y, z: 0.800 + 0.016 * smooth(1.05, 0.72, y) - 0.004 * smooth(0.6, 0.48, y)
    bn, cv, st = [dict(mat=('rubber', 'rubber'), n=2, swap=True), dict(mat=('vinyl', 'card'), puff=0.004), dict(mat=('vinyl', 'card2'), puff=0.004)], [0.475, 0.600, 0.900, 1.052], [(1, 0.003, CH), (2, 0.005, CH)]
    front = dict(cv=cv, bands=bn, strips=st, arm=dict(f=(0.28, 0.60), y=0.805, out=0.055, h=0.050, mat=('vinyl', 'black')), handle=(0.76, 0.955, 180), crank=(0.80, 0.730, 215, dict(knob=BK)))
    rear = dict(z=(-0.955, D['zr'] - 0.012), cv=cv, bands=bn, strips=st)                 # (nobody opens these from inside)
    sides(C, D, X, (0.475, 1.052), front, rear, kick=(0.99, 0.98), latch=0.80, lock=BK)
    for s in (1, -1):
        for y in (0.965, 0.76):
            C.lathe([(0.014, 0), (0.014, 0.003), (0.008, 0.006), (0, 0.006)], V(s * (X(y, 0) - 0.004), y, -0.78), V(-s, 0, 0), CH, seg=12)          # blanked off
    quarter(C, -1.13, -0.957, 0.70, 1.052, 0.797)
    # ---- overhead
    glasshouse(C, 1.055, D, soft=lambda m: m[:, 2] < -0.50); bows(C, (0.42, 0.14, -0.14, -0.42, -0.66), 0.58)
    r = C.shell.roof(0.40, 0.60) or 1.5
    visor(C, 1, 0.16, 0.60, 0.645, r - 0.034, tuck='notes', mat=('vinyl', 'card2')); visor(C, -1, 0.16, 0.60, 0.645, r - 0.034, mat=('vinyl', 'card2'))
    y = C.shell.roof(0, 0.62); mirror(C, V(0, y - 0.085, 0.60), 0.215, 0.054, arm=V(0, y - 0.012, 0.665), back=BK); lamp(C, V(0, C.shell.roof(0, -0.1) - 0.010, -0.1), V(0, -1, 0))
    # the handle of the spot lamp, through the windscreen's post
    C.tube(spline([(0.800, 1.100, 0.660), (0.765, 1.088, 0.625), (0.735, 1.070, 0.600)], 6), 0.007, CH, sides=7); C.lathe([(0.008, 0), (0.013, 0.010), (0.015, 0.050), (0.011, 0.070), (0, 0.072)], V(0.735, 1.070, 0.600), unit(V(-0.75, -0.35, -0.55)), BK, seg=12)
    C.meta['trims'] = [dict(seat='#1f2021', insert='#26282a', piping='#4a4e50', carpet='#26241f', liner='#b3b0a2', wheel='#161616', wood='#8a6238', dash='#5d6a70', pad='#1e1f20', knob='#e2d8bc', card='#4d575c', card2='#2b2e30', accent='#c9a24a', garnish='#5d6a70')]


@car
def m715(C):
    """The army's truck: a steel tub in olive drab. Gauges in one plate in the middle, data plates, canvas on tube frames, levers through the floor; nothing in it that is only there to please."""
    D = DOORS['m715']
    OD, CV, ST = ('paint', 'dash'), ('canvas', 'seat'), ('paint', 'black')
    S = floor(C, 0.985, [(-0.392, 1.52), (-0.386, 0.800, .02), (0.62, 0.800, .10), (0.925, 1.050, .04), (0.935, 1.32)], tunnel=(0.13, 0.13), mats=(OD,), split=None)
    both(lambda s: mat(C, S, 0.20 * s, 0.80 * s, S.at(-0.10), S.at(0.74)))
    if not C.lod:                                                # ribs pressed into the back wall, bolts along the floor
        for x in (-0.66, -0.33, 0.0, 0.33, 0.66):
            C.tube([(x, 0.86, -0.386), (x, 1.48, -0.386)], 0.014, OD, sides=6, flat=(1.6, 0.5), up=(0, 0, 1))
        for x in np.linspace(-0.88, 0.88, 9):
            C.dome(V(x, 1.505, -0.386), V(0, 0, 1), 0.008, 0.004, ('brushed', 'metal'), seg=6)
    both(lambda s: sill(C, s, -0.075, 0.875, 0.965, 1.045, 0.800))

    sec = lambda x: [(0.930, 1.300), (0.690, 1.262, .01), (0.655, 1.262, .012), (0.648, 1.300, .006), (0.660, 1.500, .012), (0.690, 1.528, .020), (0.80, 1.542, .03), (0.950, 1.546)]
    dash(C, np.linspace(-0.985, 0.985, C.seg(20, 8) + 1), sec, [('plastic', 'under'), OD, OD, OD, OD, OD, ('pad', 'black')], eye=(0, 2.4, -0.6))
    # the gauges: one black plate with five of them, screwed on
    p, m = C.face(0.115, 1.395); rot = np.array(basis(m))
    o = fillet([(-0.165, -0.082, .02), (0.165, -0.082, .02), (0.165, 0.082, .02), (-0.165, 0.082, .02)], C.seg(4, 1), True)[0]
    C.plate(o, p, m, ST, thick=0.005, bevel=0.002)
    f = lambda x, y: p + m * 0.006 + rot[0] * x + rot[1] * y
    C.dial('jeep_speed', f(0, 0), m, 0.066, bezel=0.006, value=0, moves='speed', rim=ST, needle_mat=IV)
    for x, y, k, v, mv in ((-0.118, 0.040, 'fuel', 0.7, 'fuel'), (-0.118, -0.040, 'temp', 0.45, None), (0.118, 0.040, 'oil', 0.6, None), (0.118, -0.040, 'amp', 0.55, None)):
        C.dial('jeep_' + k, f(x, y), m, 0.030, bezel=0.004, deep=0.007, value=v, moves=mv, rim=ST, needle_mat=IV)
    for x in (-0.152, 0.152):
        for y in (-0.069, 0.069):
            C.screw(f(x, y) - m * 0.001, m)
    # the switch for the lamps with its three levers, left of the wheel
    p, m = C.face(0.675, 1.40); rot = np.array(basis(m))
    C.box(p + m * 0.012, (0.105, 0.085, 0.024), ST, r=0.004, rot=rot)
    for x, y, a, l in ((-0.028, 0.012, 0.7, 0.030), (0.028, 0.012, 2.2, 0.030), (0.0, -0.020, 1.57, 0.040)):
        c = p + m * 0.024 + rot[0] * x + rot[1] * y; C.lathe([(0.011, 0), (0.011, 0.007), (0, 0.008)], c, m, ('brushed', 'metal'), seg=12)
        C.tube([c + m * 0.005, c + m * 0.012 + (rot[0] * math.cos(a) + rot[1] * math.sin(a)) * l], np.array([0.004, 0.006]), ST, sides=7)
    knobs(C, (0.345, 1.345, 'l_choke', 'black'), (0.345, 1.445, 'l_thro', 'black'), (-0.105, 1.445, 'l_wiper', 'black'), (-0.105, 1.345, 'l_vent', 'black'))
    p, m = C.face(0.790, 1.33); C.lathe([(0.016, 0), (0.016, 0.004), (0.010, 0.006), (0.008, 0.012), (0, 0.012)], p, m, ('brushed', 'metal'), seg=14); C.box(p + m * 0.020, (0.040, 0.010, 0.010), ('brushed', 'metal'), r=0.003)      # (no key: a lever)
    # what every army truck is told by: its plates
    for x, y, k, w, h in ((-0.40, 1.435, 'jeep_plate1', 0.150, 0.075), (-0.60, 1.435, 'jeep_plate2', 0.150, 0.075), (-0.80, 1.435, 'jeep_plate3', 0.150, 0.075)):
        p, m = C.face(x, y); rot = np.array(basis(m)); C.box(p + m * 0.001, (w + 0.006, h + 0.006, 0.003), ('brushed', 'metal'), r=0.001, rot=rot); C.picture(k, p + m * 0.0027, m, w, h)
        for a in (-1, 1):
            C.screw(p + m * 0.003 + rot[0] * a * (w / 2 - 0.006) + rot[1] * (h / 2 - 0.007), m, r=0.0028)
    C.tube(spline([(-0.32, 1.330, 0.655), (-0.32, 1.330, 0.612), (-0.36, 1.330, 0.600), (-0.60, 1.330, 0.600), (-0.84, 1.330, 0.600), (-0.88, 1.330, 0.612), (-0.88, 1.330, 0.655)], C.seg(24, 8)), 0.0095, ST, sides=C.seg(9, 5))      # the bar to hold on to
    # ---- the wheel
    H = Helm(C)
    H.rim(('plastic', 'wheel')); H.hub([(0.0, -0.036), (0.030, -0.035), (0.036, -0.014), (0.044, 0.000), (0.040, 0.010), (0.024, 0.014), (0.022, 0.013), (0.019, 0.020), (0, 0.022)], [BK, ('plastic', 'black')], cells=[0, 0, 0, 0, 0, 0, 1, 1])
    for q in (90, 210, 330):
        H.spoke(q, 0.034, H.R - 0.004, -0.004, -0.002, 0.0085, 0.0075, 0.9, ('plastic', 'wheel'), n=7, bow=-0.006)
    H.column(0.46, r0=0.024, r1=0.027, mat=OD, collar=False)
    C.box(V(0.42, 1.262, 0.640), (0.10, 0.030, 0.060), OD, r=0.006)
    H.stalk(1, 0.080, 0.110, 0.012, 0.010, mat=ST, knob=BK, r=0.0045, kr=0.008, kl=0.022)
    for x in (0.365, 0.505):
        pad_pedal(C, V(x, 0.980, 0.690), 0.072, 0.062, arm_top=V(x, 1.22, 0.86), trim=False)
    gas_pedal(C, V(0.262, 0.822, 0.600), V(0.258, 0.945, 0.735), w=0.050); C.lathe([(0.016, 0), (0.016, 0.018), (0.020, 0.020), (0.020, 0.028), (0, 0.030)], V(0.70, 0.880, 0.735), V(0, 0.8, -0.6), ('rubber', 'black'), seg=12)
    # ---- levers through the floor: the gears, high and low, the front axle
    def lever(x, z, dx, dz, top, r=0.0085, knob=0.020, k='knob4'):
        b = V(x, 0.930, z)
        C.lathe([(0.060, -0.004), (0.058, 0.006), (0.044, 0.020), (0.040, 0.030), (0.026, 0.050), (0.013, 0.064), (0.010, 0.068)], b, V(0, 1, 0), ('rubber', 'black'), seg=16)
        e = b + V(dx, top, dz); C.tube(spline([b + V(0, 0.05, 0), b + V(dx * 0.15, top * 0.5, dz * 0.25), e], C.seg(8, 3)), r, ST, sides=C.seg(8, 5)); d = unit(e - b - V(0, 0.1, 0))
        t = np.linspace(-1.2, np.pi / 2, C.seg(8, 4)); C.lathe([(knob * math.cos(a), knob * math.sin(a)) for a in t], e + d * knob * 0.8, d, BK, seg=14)
        if k and not C.lod:
            C.picture(k, e + d * (knob * 1.8 + 0.0005), d, knob * 0.95, up=(0, 0, 1))
    lever(0.02, 0.44, 0.06, -0.235, 0.50, knob=0.024); lever(-0.075, 0.33, -0.01, -0.12, 0.30, r=0.007, knob=0.017, k=None); lever(-0.005, 0.22, 0.02, -0.13, 0.28, r=0.007, knob=0.017, k=None)
    # the hand brake: a ratchet and a long lever beside the driver's knee
    C.box(V(0.135, 0.930, 0.10), (0.012, 0.13, 0.11), ('brushed', 'metal'), r=0.003); C.tube(spline([(0.145, 0.90, 0.10), (0.150, 1.10, 0.16), (0.152, 1.27, 0.225)], C.seg(6, 3)), 0.0085, ST, sides=C.seg(8, 5)); C.tube([(0.152, 1.225, 0.206), (0.153, 1.335, 0.250)], 0.0125, BK, sides=C.seg(9, 5))
    # ---- seats: canvas over a steel frame; one for him, a wider one for two
    for x0, x1 in ((0.170, 0.700), (-0.900, -0.110)):
        xm, w = (x0 + x1) / 2, x1 - x0
        C.box(V(xm, 0.955, -0.05), (w - 0.06, 0.29, 0.40), OD, r=0.012)                          # (a box under it: tools, the battery)
        if not C.lod:
            for k in (-1, 1):
                C.box(V(xm + k * w * 0.28, 0.985, 0.153), (0.030, 0.050, 0.008), ('brushed', 'metal'), r=0.002)
        C.cushion([(-0.285, 1.085), (0.165, 1.085, .02), (0.185, 1.155, .05), (0.12, 1.206, .06), (-0.215, 1.185, .05), (-0.285, 1.170)], x0, x1, end=0.040, crown=0.012, base=CV, zones=[dict(s=(0.09, -0.02), x=(x0 + 0.045, x1 - 0.045), mat=CV, w=(w - 0.09) / (2 if w > 0.6 else 1), deep=0.008, pipe='seat')], sag=[(xm if w < 0.6 else xm + 0.2, 0.36, 0.014, 0.15)])
        C.cushion([(-0.205, 1.215), (-0.215, 1.27, .03), (-0.262, 1.585, .05), (-0.318, 1.578, .04), (-0.300, 1.215)], x0 + 0.01, x1 - 0.01, end=0.040, crown=0.010, base=CV, zones=[dict(s=(0.05, 0.32), x=(x0 + 0.055, x1 - 0.055), mat=CV, w=(w - 0.11) / (2 if w > 0.6 else 1), deep=0.008, pipe='seat')], sag=[(xm, 0.17, 0.010, 0.15)])
        for k in ((x0 + 0.03, x1 - 0.03) if not C.lod else ()):
            C.tube(spline([(k, 1.09, -0.27), (k, 1.20, -0.315), (k, 1.50, -0.345)], 8), 0.012, ST, sides=7)
    if not C.lod:                                                 # what the last crew left: a map, a canteen on its hook, the extinguisher
        q, u = C.hit((-0.42, 1.7, 0.0), (0, -1, 0)); C.picture('map', q + V(0, 0.003, 0), V(0, 1, 0.03), 0.300, up=(0.3, 0, 1), lift=0.004, bend=0.003); C.picture('cigs', V(-0.70, 1.5495, 0.78), V(0, 1, 0), 0.054, 0.084, up=(0.4, 0, 1), lift=0.002)
        c = V(-0.935, 0.98, 0.70); C.lathe([(0.0, 0), (0.045, 0.0), (0.050, 0.010), (0.050, 0.215), (0.040, 0.245), (0.016, 0.262), (0.014, 0.285), (0, 0.287)], c, V(0, 1, 0), [('paint', 'accent'), ('brushed', 'metal')], seg=20, cells=np.broadcast_to(np.array([0, 0, 0, 0, 0, 1, 1])[None], (20, 7)))
        C.box(c + V(0, 0.295, -0.012), (0.018, 0.016, 0.060), BK, r=0.003)
        for y in (0.06, 0.19):
            C.tube(c + np.stack([0.052 * np.cos(np.linspace(0, 6.28, 16)), np.full(16, y), 0.052 * np.sin(np.linspace(0, 6.28, 16))], 1), 0.004, ('brushed', 'metal'), sides=5)
        c = V(-0.05, 1.36, -0.345); t = np.linspace(0, 2 * np.pi, 20, endpoint=False); C.lathe([(0.0, -0.030), (0.060, -0.028), (0.074, -0.010), (0.074, 0.010), (0.060, 0.028), (0, 0.030)], c, V(0, 0, 1), CV, seg=20); C.lathe([(0.020, 0), (0.020, 0.030), (0.012, 0.034), (0, 0.034)], c + V(0, 0.072, 0), V(0, 1, 0), BK, seg=12); C.tube(spline([c + V(-0.05, 0.05, 0.02), c + V(-0.03, 0.16, 0.0), c + V(0.03, 0.16, 0.0), c + V(0.05, 0.05, 0.02)], 12), 0.004, CV, sides=5, flat=(2.2, 0.6))
    # ---- doors: the pressing itself, its stiffeners, a strap instead of an arm rest
    X = lambda y, z: 0.990
    bn = [dict(mat=OD, puff=0.0, n=2), dict(mat=OD, puff=-0.012, n=4), dict(mat=OD, n=2)]
    front = dict(cv=[0.815, 0.930, 1.420, 1.535], bands=bn, strips=[(1, 0.005, OD), (2, 0.005, OD)], nz=12, handle=(0.18, 1.475, 0, dict(long=0.115, mat=ST)), crank=(0.52, 1.300, 215, dict(mat=ST, knob=BK, long=0.100)))
    sides(C, D, X, (0.815, 1.535), front, None, kick=(0.925, 1.535), floor_y=0.80, kick_mat=OD, gar=OD, latch=1.30, lock=None)
    both(lambda s: C.card(s, lambda y: -0.385, lambda y: -0.100, X, [0.815, 1.535], [dict(mat=OD, n=2)], nz=2)); both(lambda s: garnish(C, s, -0.385, -0.097, 0.990, 1.535, 'body', OD))
    for s in (1, -1):
        C.tube(spline([(s * 0.980, 1.385, 0.60), (s * 0.945, 1.360, 0.50), (s * 0.940, 1.352, 0.40), (s * 0.945, 1.360, 0.30), (s * 0.980, 1.385, 0.20)], C.seg(12, 5)), 0.012, ('canvas', 'seat'), sides=6, flat=(1.5, 0.35), up=(0, 1, 0))
        C.card(s, lambda y: 0.30, lambda y: 0.78, lambda y, z: 0.975, [0.90, 1.08], [dict(mat=('canvas', 'seat'), puff=0.010)], nz=4)                                                # the map pocket
    # ---- overhead: frames in paint, the canvas on its bows
    glasshouse(C, 1.545, None, mat=OD, liner=OD, z=(-0.5, 1.05), xmax=1.06, skip=lambda q: q[:, 1] > 2.14)
    R = lambda x, z: max(C.shell.roof(x, min(z, 0.76), 1.75) or 2.02, 1.99)   # (ahead of that the rays meet the frame of the windscreen)
    xs, zs = np.linspace(-0.97, 0.97, C.seg(16, 6) + 1), np.linspace(-0.405, 0.905, C.seg(16, 6) + 1)
    C.grid(np.array([[V(x, min(R(x, z) - 0.010, 2.080) - 0.004 * math.sin(z * 9) * math.cos(x * 5), z) for z in zs] for x in xs]), ('canvas', 'liner'), toward=V(0, 1, 0.2))
    for z in (-0.24, 0.33):
        C.tube(spline([(-0.955, 1.60, z), (-0.950, 1.92, z), (-0.90, 1.985, z), (0, 2.000, z), (0.90, 1.985, z), (0.950, 1.92, z), (0.955, 1.60, z)], C.seg(30, 10)), 0.0125, OD, sides=C.seg(8, 5))
        for x in (-0.6, 0.0, 0.6) if not C.lod else ():
            C.tube([(x - 0.012, 1.978, z - 0.018), (x + 0.012, 1.978, z + 0.018)], 0.0045, ('canvas', 'seat'), sides=5)
    for a, b, c, d in ((-0.97, 0.97, 1.54, 1.775), (-0.97, 0.97, 2.025, 2.09), (-0.97, -0.395, 1.775, 2.025), (0.395, 0.97, 1.775, 2.025)):               # the canvas behind them, round its window
        C.grid(np.array([[V(x, y, -0.404) for y in np.linspace(c, d, 3)] for x in np.linspace(a, b, C.seg(8, 3))]), ('canvas', 'liner'), toward=V(0, 1.6, 1))
    C.tube([(-0.395, 1.775, -0.402), (0.395, 1.775, -0.402), (0.395, 2.025, -0.402), (-0.395, 2.025, -0.402)], 0.008, ('canvas', 'seat'), sides=5, closed=True)
    for x in (0.47, -0.47):                                       # the wipers' motors over the windscreen
        C.box(V(x, 2.035, 0.850), (0.075, 0.055, 0.060), ST, r=0.008); C.lathe([(0.018, 0), (0.018, 0.040), (0.010, 0.046), (0, 0.046)], V(x - 0.036, 2.035, 0.850), V(-1, 0, 0), ('brushed', 'metal'), seg=12)
    C.meta['trims'] = [dict(seat='#8f8a64', insert='#8f8a64', piping='#77734f', carpet='#3a382f', liner='#b8a884', wheel='#171716', wood='#6b4123', dash='#7d8463', pad='#1e1f1c', knob='#1a1a19', card='#7d8463', card2='#4a4f38', accent='#9c2a1c', garnish='#7d8463')]
