# Building 06 "Los Arcos": a two-storey shop house in bare golden sandstone ashlar, after the user's photo (an old stone
# warehouse turned shops). Ground floor: five round arches (an open arched shop door,
# a wide shop window, the main door, two arched windows) with radial voussoirs, carved keystones, moulded imposts and
# jamb stones, flat pilasters with carved panels, a stone plinth; dark varnished joinery with radial fanlights and big
# panes of glass, and behind them two furnished 1970 shops: a bodega (counter, shelves of jars, bottles and tins, sacks,
# scale, enamel lamps, fan) and a watchmaker-jeweller (maroon walls, an inner arch, glass cases, clocks, a workshop).
# A string course; an upper floor of small deep windows with iron bars and stone surrounds; a moulded eaves cornice on
# block modillions all round; a low hipped roof of canal tiles. Iron cramps and hooks in the wall, an old bicycle hung
# over the main door, a wall lantern on a scroll bracket, an enamel street plate, an overhead wire.
# Street along x, front on y = 0 facing -y, the house extends to +y. x runs left to right as seen from the street;
# the facade frame (building02.mkF) runs u = L - x.
import math, random
from geo import V, MB, Frame, box, prism, lathe, sweep, arch_outline, offset_outline, ring, outline_profile_frame
import parts as P
import ornament as orn
import building02 as B2

KEYS = ('walls', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior', 'props', 'roof', 'cloth')
L = 16.8
DEPTH = 12.0
STR_Z = 4.75                 # string course (top of the ground floor)
STR_H = 0.3
CZ = 8.6                     # cornice
CORN = P.prof((0, 0), (0.05, 0), (0.05, 0.06), P.quarter((0.05, 0.06), (0.17, 0.18), 4, False), (0.2, 0.18), (0.2, 0.22),
              (0.52, 0.24), (0.52, 0.44), (0.55, 0.46), P.ogee((0.55, 0.46), (0.63, 0.58), 5, rev=True), (0.63, 0.62), (0, 0.62))
EAVE = CZ + 0.62
STRING = [(0, 0), (0.04, 0.0), (0.05, 0.05), (0.11, 0.12), (0.16, 0.14), (0.16, 0.25), (0.13, 0.28), (0.13, 0.3), (0, 0.3)]
PLINTH_H = 0.5
VW = 0.42                    # voussoir ring width
REV_GF, REV_UP = 0.6, 0.5    # wall thickness (reveal depth)
BACK = 6.8                   # the shops' back wall (y)
FLOOR = 0.14

# ground-floor openings, left to right: x centre, width, sill, springing; shop A = the bodega, B = the watchmaker
OPS = [dict(x=1.75, w=1.8, z0=FLOOR, zs=2.7, kind='door', shop='A', open=True),
       dict(x=5.25, w=2.7, z0=0.82, zs=2.95, kind='win', shop='A'),
       dict(x=8.95, w=1.9, z0=FLOOR, zs=2.75, kind='door', shop='B', open=84),
       dict(x=11.95, w=1.6, z0=0.9, zs=2.75, kind='win', shop='B'),
       dict(x=14.75, w=1.6, z0=0.9, zs=2.75, kind='win', shop='B')]
PIERS = [(0.0, 0.42), (3.1, 3.44), (7.08, 7.52), (10.36, 10.7), (L - 0.5, L)]       # ground-floor pilasters (x from, x to)
UPW = [(2.1, 1.0, 6.05, 1.32), (6.4, 0.78, 6.5, 1.02), (10.55, 0.78, 6.5, 1.02), (14.3, 0.78, 6.42, 1.05)]   # x, w, sill, height
UP_PIERS = [(0.0, 0.42), (8.0, 8.42), (L - 0.5, L)]
SHOPS = {'A': (0.42, 7.08), 'B': (7.52, L - 0.3)}
LAMPS = []                   # the shops' lamps (x, y, z, radius, power): the renders light them, the game bake shades from them
WF = Frame((0, 0, 0), (1, 0, 0), (0, 1, 0))     # world frame (x, y, z)


def U(x):
    return L - x


def opd(o):
    """The opening in facade coordinates."""
    return dict(u0=U(o['x'] + o['w'] / 2), u1=U(o['x'] - o['w'] / 2), z0=o['z0'], zs=o['zs'], kind='round')


def bx(mb, F, x0, x1, w0, w1, z0, z1, mat):
    box(mb, F, U(x1), U(x0), w0, w1, z0, z1, mat)


def cblock(mb, F, outline, w0, w1, ch, mat):
    """A cut stone: outline (u, z) CCW in the wall plane, from w0 to w1, its front arrises chamfered by ch."""
    n = len(outline)
    inner = offset_outline(outline, -ch)
    Pp = [F(u, w0, z) for u, z in outline] + [F(u, w1 - ch, z) for u, z in outline] + [F(u, w1, z) for u, z in inner]
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
        faces.append((n + i, n + j, 2 * n + j, 2 * n + i))
    faces.append(tuple(range(2 * n, 3 * n)))
    mb.add(Pp, faces, mat)


def rect(u0, u1, z0, z1):
    return [(u0, z0), (u1, z0), (u1, z1), (u0, z1)]


# ------------------------------------------------------------------ the stones of an arch
def arch_stones(S, O, F, o, rnd, carve=True):
    op = opd(o)
    cu = (op['u0'] + op['u1']) / 2
    R = (op['u1'] - op['u0']) / 2
    zs = op['zs']
    Ro = R + VW
    n = int(round(math.pi * (R + VW / 2) / 0.3))
    n += 1 - n % 2
    gap = 0.006
    seg = 3 if P.LOD['far'] else 4
    for k in range(n):
        a0, a1 = math.pi * k / n, math.pi * (k + 1) / n
        key = k == n // 2
        ro = Ro + (0.14 if key else 0.0)
        g0, g1 = a0 + gap / R, a1 - gap / R
        go0, go1 = a0 + gap / ro, a1 - gap / ro
        inner = [(cu + R * math.cos(g0 + (g1 - g0) * t / seg), zs + R * math.sin(g0 + (g1 - g0) * t / seg)) for t in range(seg + 1)]
        outer = [(cu + ro * math.cos(go0 + (go1 - go0) * t / seg), zs + ro * math.sin(go0 + (go1 - go0) * t / seg)) for t in range(seg + 1)]
        if key:   # the keystone: wider at the top, square-topped
            hw = abs(outer[-1][0] - outer[0][0]) / 2
            outline = inner + [(cu - hw * 1.25, zs + ro), (cu + hw * 1.25, zs + ro)]
        else:
            outline = inner + outer[::-1]
        # CCW in (u, z): inner arc runs with the angle (u decreasing), outer back: that is clockwise; reverse it
        outline = outline[::-1]
        cblock(S, F, outline, -0.002, 0.1 if key else 0.035, 0.012, 'stone')
        if key and carve:
            orn.emit(O, F, orn.keystone(0.3, 0.42), 'orn', cu, zs + R + 0.02, w0=0.1, depth=0.9)
    # thin moulding round the extrados
    arc = [(cu + Ro * math.cos(math.pi * t / 24), zs + Ro * math.sin(math.pi * t / 24)) for t in range(25)]
    arc = arc[::-1]
    outline_profile_frame(S, F, arc, [(0.0, 0.0), (0.0, 0.03), (0.025, 0.045), (0.05, 0.03), (0.05, 0.0)], 'stone', closed=False)
    # imposts: a moulded block each side at the springing
    for uu0, uu1 in ((op['u0'] - 0.3, op['u0']), (op['u1'], op['u1'] + 0.3)):
        box(S, F, uu0, uu1, 0.0, 0.05, zs - 0.24, zs - 0.08, 'stone')
        box(S, F, uu0 - (0.04 if uu0 < op['u0'] else 0), uu1 + (0.04 if uu1 > op['u1'] else 0), 0.0, 0.085, zs - 0.08, zs, 'stone')
        box(S, F, uu0, uu1, 0.0, 0.065, zs - 0.11, zs - 0.08, 'stone')
    # jamb stones, long and short in turn, up to the impost
    z = op['z0'] if op['z0'] > 0.3 else PLINTH_H + 0.02
    i = 0
    while z < zs - 0.3:
        h = min(rnd.uniform(0.36, 0.46), zs - 0.24 - z)
        if h < 0.12:
            break
        wl = 0.42 if i % 2 == 0 else 0.26
        for side in (0, 1):
            if side == 0:
                outl = rect(op['u0'] - wl, op['u0'], z + 0.004, z + h - 0.004)
            else:
                outl = rect(op['u1'], op['u1'] + wl, z + 0.004, z + h - 0.004)
            cblock(S, F, outl, -0.002, 0.022, 0.01, 'stone')
        z += h
        i += 1
    return op


def pier(S, O, F, x0, x1, z0, z1, rnd, panel=None, cap=True):
    """Flat pilaster of stacked stones with a base and a cap; panel: carving near the top ('palm' or 'rose')."""
    u0, u1 = U(x1), U(x0)
    bx(S, F, x0 - 0.03, x1 + 0.03, 0.0, 0.09, z0, z0 + 0.22, 'stone')
    z = z0 + 0.22
    top = z1 - (0.26 if cap else 0.0)
    while z < top - 0.05:
        h = min(rnd.uniform(0.38, 0.5), top - z)
        if top - (z + h) < 0.15:
            h = top - z
        cblock(S, F, rect(u0, u1, z + 0.004, z + h - 0.004), 0.0, 0.055, 0.012, 'stone')
        z += h
    if cap:
        bx(S, F, x0 - 0.02, x1 + 0.02, 0.0, 0.08, top, top + 0.1, 'stone')
        bx(S, F, x0 - 0.05, x1 + 0.05, 0.0, 0.11, top + 0.1, z1, 'stone')
    if panel and not P.LOD['far']:
        wd = x1 - x0
        if panel == 'palm':
            hm = orn.HM(wd * 0.86, 0.5, 0.01)
            for i in range(5):
                hm.leaf(0, 0.04, math.pi / 2 + (i - 2) * 0.36, 0.42, 0.05, curl=0.25 * (i - 2), k=0.75)
            hm.blob(0, 0.05, 0.05, k=1.0)
            hm.blur(1)
            orn.emit(O, F, hm, 'orn', (u0 + u1) / 2, top - 0.68, w0=0.055, depth=0.9)
        else:
            orn.emit(O, F, orn.rosette(min(0.16, wd * 0.42)), 'orn', (u0 + u1) / 2, top - 0.5, w0=0.055, depth=0.9)


# ------------------------------------------------------------------ joinery
def fanlight(WD, G, F, cu, zs, R, w=-0.22, glass='sglass'):
    """Radial wooden fanlight: hub, spokes, the arched frame; glass in the sectors."""
    seg = 18
    pts = [(cu, zs)] + [(cu + R * math.cos(math.pi * k / seg), zs + R * math.sin(math.pi * k / seg)) for k in range(seg + 1)]
    G.add([F(u, w, z) for u, z in pts], [tuple(range(len(pts)))], glass)
    rh = R * 0.28
    for k in range(1, 4):
        a = math.pi * k / 4
        P.bar(WD, F, (cu + rh * math.cos(a), zs + rh * math.sin(a)), (cu + R * math.cos(a), zs + R * math.sin(a)), 0.045, w - 0.025, w + 0.025, 'wood')
    hub = [(cu + rh * math.cos(math.pi * k / 10), zs + rh * math.sin(math.pi * k / 10)) for k in range(11)]
    for p, q in zip(hub[:-1], hub[1:]):
        P.bar(WD, F, p, q, 0.04, w - 0.025, w + 0.025, 'wood')


def frame_ring(WD, F, op, fw, w0, w1, mat='wood'):
    ol = arch_outline(op['u0'], op['u1'], op['z0'], op['zs'], 'round')
    ring(WD, F, ol, offset_outline(ol, -fw), w0, w1, mat)
    return ol


def shop_door(WD, G, F, op, rnd, open_=False):
    fw = 0.09
    frame_ring(WD, F, op, fw, -0.32, -0.16)
    cu = (op['u0'] + op['u1']) / 2
    zs = op['zs']
    R = (op['u1'] - op['u0']) / 2 - fw
    box(WD, F, op['u0'] + fw, op['u1'] - fw, -0.3, -0.16, zs - 0.07, zs + 0.05, 'wood')
    fanlight(WD, G, F, cu, zs + 0.05, R, w=-0.24)
    lw = (op['u1'] - op['u0'] - 2 * fw) / 2
    lz0, lh = op['z0'] + 0.01, zs - 0.07 - op['z0'] - 0.01
    for side, hu in ((+1, op['u0'] + fw), (-1, op['u1'] - fw)):
        # (open: True, each leaf at its own chance angle; a number, both at that angle, which leaves the chances after it as they were)
        ang = 0.0 if not open_ else math.radians(rnd.uniform(70, 88) if open_ is True else open_)
        X = F.X * math.cos(ang) * side - F.N * math.sin(ang)
        N = F.N * math.cos(ang) + F.X * side * math.sin(ang)
        Lf = Frame(F(hu, -0.25, lz0), X, N)
        st, t = 0.1, 0.03
        box(WD, Lf, 0, st, -t, t, 0, lh, 'wood')
        box(WD, Lf, lw - st, lw, -t, t, 0, lh, 'wood')
        box(WD, Lf, st, lw - st, -t, t, 0, 0.2, 'wood')
        zr = lh * 0.36
        box(WD, Lf, st, lw - st, -t, t, zr, zr + 0.12, 'wood')
        box(WD, Lf, st, lw - st, -t, t, lh - 0.1, lh, 'wood')
        # lower raised panel, upper glass with one glazing bar
        box(WD, Lf, st, lw - st, -0.012, 0.012, 0.2, zr, 'wood')
        box(WD, Lf, st + 0.05, lw - st - 0.05, 0.012, 0.03, 0.26, zr - 0.06, 'wood')
        G.add([Lf(st, 0, zr + 0.12), Lf(lw - st, 0, zr + 0.12), Lf(lw - st, 0, lh - 0.1), Lf(st, 0, lh - 0.1)], [(0, 1, 2, 3)], 'sglass')
        zb = (zr + 0.12 + lh - 0.1) / 2
        box(WD, Lf, st, lw - st, -0.018, 0.018, zb - 0.02, zb + 0.02, 'wood')
        box(WD, Lf, lw - 0.16, lw - 0.13, t, t + 0.05, lh * 0.42, lh * 0.47, 'brass')
    # stone step
    box(WD, F, op['u0'] - 0.1, op['u1'] + 0.1, -0.3, 0.32, 0.0, FLOOR, 'stepstone')


def shop_window(WD, G, F, op, rnd):
    fw = 0.08
    frame_ring(WD, F, op, fw, -0.3, -0.16)
    cu = (op['u0'] + op['u1']) / 2
    zs = op['zs']
    R = (op['u1'] - op['u0']) / 2 - fw
    box(WD, F, op['u0'] + fw, op['u1'] - fw, -0.29, -0.17, zs - 0.06, zs + 0.05, 'wood')
    fanlight(WD, G, F, cu, zs + 0.05, R, w=-0.23)
    a, b = op['u0'] + fw, op['u1'] - fw
    z0 = op['z0']
    # glazed sash: a frame, one big pane (two on the wide window), a bottom rail
    box(WD, F, a, b, -0.27, -0.19, z0, z0 + 0.14, 'wood')
    n = 2 if b - a > 2.0 else 1
    for i in range(1, n):
        uu = a + (b - a) * i / n
        box(WD, F, uu - 0.045, uu + 0.045, -0.27, -0.19, z0 + 0.14, zs - 0.06, 'wood')
    G.add([F(a, -0.23, z0 + 0.14), F(b, -0.23, z0 + 0.14), F(b, -0.23, zs - 0.06), F(a, -0.23, zs - 0.06)], [(0, 1, 2, 3)], 'sglass')
    # inner sill board
    box(WD, F, a - 0.05, b + 0.05, -REV_GF - 0.12, -0.27, z0 - 0.05, z0, 'wood')


def board_shutters(WD, I, F, op):
    """Two blue-grey board-and-batten shutter leaves folded back flat against the wall beside the opening."""
    H = op['zs'] + 0.25 - op['z0']
    lw = (op['u1'] - op['u0']) / 2 + 0.06
    for side, (ua, ub) in ((-1, (op['u0'] - 0.47 - lw, op['u0'] - 0.47)), (1, (op['u1'] + 0.47, op['u1'] + 0.47 + lw))):
        z0 = op['z0'] + 0.02
        box(WD, F, ua, ub, 0.03, 0.065, z0, z0 + H, 'shutter')
        nb = 5
        for k in range(1, nb):
            uu = ua + (ub - ua) * k / nb
            box(WD, F, uu - 0.006, uu + 0.006, 0.064, 0.068, z0 + 0.02, z0 + H - 0.02, 'shutter_d')
        for zz in (0.25, H * 0.5, H - 0.25):
            box(WD, F, ua + 0.04, ub - 0.04, 0.065, 0.09, z0 + zz - 0.07, z0 + zz + 0.07, 'shutter')
        # strap hinges and the hook holding the leaf back
        for zz in (0.3, H - 0.3):
            box(I, F, ua + 0.05, ub - 0.05, 0.09, 0.1, z0 + zz - 0.025, z0 + zz + 0.025, 'iron')
        uh = ua - 0.06 if side < 0 else ub + 0.06
        P.tube(I, [F(uh, 0.0, z0 + H * 0.55), F(uh, 0.08, z0 + H * 0.55), F(uh + (0.08 if side < 0 else -0.08), 0.08, z0 + H * 0.55)], 0.008, 'iron', 4)


def upper_window(W, S, WD, G, I, IN, F, x, w, z0, h, rnd, k):
    u0, u1 = U(x + w / 2), U(x - w / 2)
    op = dict(u0=u0, u1=u1, z0=z0, zs=z0 + h, kind='flat')
    # stone surround: a lintel, jambs, a projecting sill
    cblock(S, F, rect(u0 - 0.2, u1 + 0.2, z0 + h, z0 + h + 0.3), -0.002, 0.04, 0.012, 'stone')
    for a, b in ((u0 - 0.17, u0), (u1, u1 + 0.17)):
        cblock(S, F, rect(a, b, z0 + 0.004, z0 + h - 0.004), -0.002, 0.03, 0.01, 'stone')
    box(S, F, u0 - 0.24, u1 + 0.24, 0.0, 0.12, z0 - 0.12, z0, 'stone')
    box(S, F, u0 - 0.2, u1 + 0.2, 0.0, 0.08, z0 - 0.17, z0 - 0.12, 'stone')
    # square iron bars set in the reveal
    nv = max(3, int(round(w / 0.14)))
    for i in range(1, nv):
        uu = u0 + w * i / nv
        box(I, F, uu - 0.011, uu + 0.011, -0.09, -0.068, z0, z0 + h, 'iron')
    for zz in (z0 + 0.2, z0 + h * 0.5, z0 + h - 0.2):
        box(I, F, u0, u1, -0.085, -0.073, zz - 0.016, zz + 0.016, 'iron')
    # inner casement: glass and one leaf ajar, a curtain
    fw = 0.06
    ring(WD, F, rect(u0, u1, z0, z0 + h), offset_outline(rect(u0, u1, z0, z0 + h), -fw), -0.34, -0.26, 'wood')
    lw = (w - 2 * fw) / 2
    for side, hu, ang in ((1, u0 + fw, 0.0), (-1, u1 - fw, math.radians(rnd.choice((0, 0, 35, 70))))):
        X = F.X * math.cos(ang) * side - F.N * math.sin(ang)
        N = F.N * math.cos(ang) + F.X * side * math.sin(ang)
        Lf = Frame(F(hu, -0.3, z0 + fw), X, N)
        lh = h - 2 * fw
        for a_, b_, c_, d_ in ((0, 0.05, 0, lh), (lw - 0.05, lw, 0, lh), (0.05, lw - 0.05, 0, 0.06), (0.05, lw - 0.05, lh - 0.06, lh),
                               (0.05, lw - 0.05, lh / 2 - 0.02, lh / 2 + 0.02)):
            box(WD, Lf, a_, b_, -0.02, 0.02, c_, d_, 'wood')
        G.add([Lf(0.05, 0, 0.06), Lf(lw - 0.05, 0, 0.06), Lf(lw - 0.05, 0, lh - 0.06), Lf(0.05, 0, lh - 0.06)], [(0, 1, 2, 3)], 'glass')
    if k % 2 == 0:
        n = 10
        pts = [(u0 + fw + (w - 2 * fw) * i / n, -0.5 - 0.04 * math.sin(i * 1.7 + rnd.random())) for i in range(n + 1)]
        Pp = [F(u, ww, z) for z in (z0 + 0.1, z0 + h - 0.08) for u, ww in pts]
        IN.add(Pp, [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)], 'curtain')
    return op


# ------------------------------------------------------------------ the facade
def facade(mb, f, rnd):
    W, S, O, WD, G, I, IN = (mb[k] for k in ('walls', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior'))
    F = f.F
    # ground floor: one wall cell per opening, split half-way between openings
    edges = [0.0] + [(OPS[i]['x'] + OPS[i + 1]['x']) / 2 for i in range(len(OPS) - 1)] + [L]
    gops = []
    for i, o in enumerate(OPS):
        op = opd(o)
        P.wall_cell(W, F, U(edges[i + 1]), U(edges[i]), 0.0, STR_Z, op, 'wall', depth=REV_GF, room=False)
        gops.append(op)
        arch_stones(S, O, F, o, rnd)
        if o['kind'] == 'door':
            shop_door(WD, G, F, op, rnd, open_=o.get('open'))
        else:
            shop_window(WD, G, F, op, rnd)
        if o.get('shutters'):
            board_shutters(WD, I, F, op)
    # plinth: a course of big dressed stones, broken by the doors
    cuts = sorted((U(o['x'] + o['w'] / 2), U(o['x'] - o['w'] / 2)) for o in OPS if o['kind'] == 'door')
    spans, a = [], 0.0
    for c0, c1 in cuts:
        spans.append((a, c0)); a = c1
    spans.append((a, L))
    for a, b in spans:
        u = a
        while u < b - 0.05:
            wl = min(rnd.uniform(0.7, 1.3), b - u)
            if b - (u + wl) < 0.3:
                wl = b - u
            cblock(S, F, rect(u + 0.004, u + wl - 0.004, 0.0, PLINTH_H), -0.002, 0.07, 0.02, 'plinth')
            u += wl
        box(S, F, a, b, 0.0, 0.1, PLINTH_H, PLINTH_H + 0.05, 'plinth')
    # ground-floor pilasters with carved panels near the top
    for j, (x0, x1) in enumerate(PIERS):
        pier(S, O, F, x0, x1, PLINTH_H + 0.05, STR_Z, rnd, panel='palm' if j % 2 else 'rose')
    # string course all round
    # upper floor
    up_edges = [0.0] + [(UPW[i][0] + UPW[i + 1][0]) / 2 for i in range(len(UPW) - 1)] + [L]
    for i, (x, w, z0, h) in enumerate(UPW):
        u0, u1 = U(x + w / 2), U(x - w / 2)
        op = dict(u0=u0, u1=u1, z0=z0, zs=z0 + h, kind='flat')
        P.wall_cell(W, F, U(up_edges[i + 1]), U(up_edges[i]), STR_Z, EAVE, op, 'wall', depth=REV_UP, room_mb=IN)
        upper_window(W, S, WD, G, I, IN, F, x, w, z0, h, rnd, i)
    for x0, x1 in UP_PIERS:
        pier(S, O, F, x0, x1, STR_Z + STR_H, CZ, rnd, panel=None)
    # frieze band under the cornice, with block modillions
    box(S, F, 0.0, L, 0.0, 0.03, CZ - 0.32, CZ, 'stone')
    return gops


def all_round(mb):
    S, W = mb['stone'], mb['walls']
    loop = [(L, 0.0), (0.0, 0.0), (0.0, DEPTH), (L, DEPTH)]
    sweep(S, loop, STRING, 'stone', z0=STR_Z, closed=True)
    sweep(S, loop, CORN, 'stone', z0=CZ, closed=True)
    # modillions under the corona, every 0.55 m round the house
    sides = [(0.0, 0.0), (0.0, DEPTH), (L, DEPTH), (L, 0.0), (0.0, 0.0)]
    from geo import resample
    pts, tot = resample(sides, 0.55)
    for p, d, n in pts[:-1]:
        if min(abs(p.y), abs(p.y - DEPTH)) < 0.2 and min(abs(p.x), abs(p.x - L)) < 0.2:
            continue
        Fm = Frame((p.x, p.y, 0), (d.x, d.y, 0), (-n.x, -n.y, 0))
        box(S, Fm, -0.07, 0.07, 0.0, 0.45, CZ + 0.24 - 0.15, CZ + 0.24, 'stone')
    # walls of the sides and back (plain ashlar; the game puts windows on bare walls itself)
    for x in (0.0, L):
        W.add([(x, 0, 0), (x, DEPTH, 0), (x, DEPTH, EAVE), (x, 0, EAVE)], [(0, 1, 2, 3)], 'wall')
    W.add([(0, DEPTH, 0), (L, DEPTH, 0), (L, DEPTH, EAVE), (0, DEPTH, EAVE)], [(0, 1, 2, 3)], 'wall')
    # plinth course on the sides and back
    sweep(S, [(0.0, 0.0), (0.0, DEPTH), (L, DEPTH), (L, 0.0)], [(0, 0), (0.06, 0), (0.06, PLINTH_H), (0.02, PLINTH_H + 0.04), (0, PLINTH_H + 0.04)], 'plinth', z0=0.0)


# ------------------------------------------------------------------ roof: low hip of canal tiles
def roof(mb, tiles=True):
    R = mb['roof']
    o = 0.32
    a0, a1, b0, b1 = -o, L + o, -o, DEPTH + o
    z0 = EAVE - 0.02
    pitch = math.tan(math.radians(19))
    hd = (b1 - b0) / 2
    zr = z0 + hd * pitch
    r0, r1 = a0 + hd, a1 - hd
    # the four planes
    R.add([(a0, b0, z0), (a1, b0, z0), (r1, b0 + hd, zr), (r0, b0 + hd, zr)], [(0, 1, 2, 3)], 'teja2')
    R.add([(a1, b1, z0), (a0, b1, z0), (r0, b1 - hd, zr), (r1, b1 - hd, zr)], [(0, 1, 2, 3)], 'teja2')
    R.add([(a0, b1, z0), (a0, b0, z0), (r0, b0 + hd, zr)], [(0, 1, 2)], 'teja2')
    R.add([(a1, b0, z0), (a1, b1, z0), (r1, b1 - hd, zr)], [(0, 1, 2)], 'teja2')
    rt = 0.075
    lift = rt * 0.45
    if tiles:
        step = 0.27
        # front and back slopes: rows down the fall line
        x = a0 + step / 2
        while x < a1:
            ln = min(hd, x - a0, a1 - x) - 0.04
            if ln > 0.1:
                for yb, sg in ((b0, 1), (b1, -1)):
                    p0 = (x, yb, z0 + lift)
                    p1 = (x, yb + sg * ln, z0 + ln * pitch + lift)
                    P.tube(R, [p0, p1], rt, 'teja', 6)
            x += step
        y = b0 + step / 2
        while y < b1:
            ln = min(hd, y - b0, b1 - y) - 0.04
            if ln > 0.1:
                for xb, sg in ((a0, 1), (a1, -1)):
                    P.tube(R, [(xb, y, z0 + lift), (xb + sg * ln, y, z0 + ln * pitch + lift)], rt, 'teja', 6)
            y += step
    # ridge and hips
    P.tube(R, [(r0, b0 + hd, zr + 0.06), (r1, b0 + hd, zr + 0.06)], 0.11, 'teja', 8)
    for (xa, ya), (xr, yr) in (((a0, b0), (r0, b0 + hd)), ((a0, b1), (r0, b0 + hd)), ((a1, b0), (r1, b0 + hd)), ((a1, b1), (r1, b0 + hd))):
        P.tube(R, [(xa, ya, z0 + 0.06), (xr, yr, zr + 0.06)], 0.1, 'teja', 8)
    return zr


# ------------------------------------------------------------------ the shops inside
def shell(IN, F, x0, x1, y0, y1, z0, z1, wall, ops):
    """A room's box (one piece, so the game lights it as a room at night) and the inside of the front wall round its openings."""
    # the box without its front face (the openings look into it): floor, ceiling, back, two ends, as one piece
    Pp = [F(U(x), -y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]
    IN.add(Pp, [(0, 1, 3, 2), (4, 6, 7, 5), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], wall)
    segs = sorted(ops, key=lambda o: o['u0'])
    ua, ub = U(x1), U(x0)
    cuts = [ua] + [(segs[i]['u1'] + segs[i + 1]['u0']) / 2 for i in range(len(segs) - 1)] + [ub]
    for i, op in enumerate(segs):
        ol = arch_outline(op['u0'], op['u1'], op['z0'], op['zs'], 'round')
        P._ring_rect(IN, F, [(cuts[i], z0), (cuts[i + 1], z0), (cuts[i + 1], z1), (cuts[i], z1)], ol, -y0 + 0.001, wall)
        if op['z0'] > z0 + 0.01:          # the wall under a window
            P.quad(IN, F, op['u0'], op['u1'], z0, op['z0'], wall, -y0 + 0.001)


def floor_tiles(IN, F, x0, x1, y0, y1, z, ma, mb_, s=0.3):
    if P.LOD['far']:
        bx(IN, F, x0, x1, -y1, -y0, z - 0.01, z, ma)
        return
    nx, ny = int((x1 - x0) / s) + 1, int((y1 - y0) / s) + 1
    for i in range(nx):
        for j in range(ny):
            xa, xb = x0 + i * s, min(x1, x0 + (i + 1) * s)
            ya, yb = y0 + j * s, min(y1, y0 + (j + 1) * s)
            if xb - xa < 0.01 or yb - ya < 0.01:
                continue
            IN.add([F(U(xa), -ya, z), F(U(xb), -ya, z), F(U(xb), -yb, z), F(U(xa), -yb, z)], [(0, 1, 2, 3)], ma if (i + j) % 2 else mb_)


def pendant(PR, x, y, ztop, zl, shade='i_enamel', globe=False, power=1.0):
    Fp = Frame((x, y, 0), (1, 0, 0), (0, 1, 0))
    LAMPS.append((x, y, zl + 0.02 if globe else zl - 0.07, 0.05 if globe else 0.03, power * (0.45 if globe else 1.0)))
    P.tube(PR, [Fp(0, 0, ztop), Fp(0, 0, zl + 0.2)], 0.006, 'iron', 4)
    if globe:
        lathe(PR, Fp, [(0.0, zl - 0.12), (0.1, zl - 0.07), (0.13, zl + 0.03), (0.1, zl + 0.12), (0.03, zl + 0.17), (0.0, zl + 0.17)], 14, 'lampglass')
        lathe(PR, Fp, [(0.04, zl + 0.16), (0.05, zl + 0.2), (0.0, zl + 0.22)], 8, 'brass')
    else:
        lathe(PR, Fp, [(0.04, zl + 0.2), (0.06, zl + 0.15), (0.24, zl + 0.0), (0.27, zl - 0.04), (0.0, zl + 0.01)], 16, shade)
        lathe(PR, Fp, [(0.0, zl - 0.02), (0.05, zl - 0.02), (0.055, zl - 0.08), (0.0, zl - 0.11)], 10, 'lampglass')


def jar_row(PR, rnd, x0, x1, y, z, depth=0.3, kinds=('jar', 'bottle', 'tin', 'box')):
    x = x0 + 0.04
    while x < x1 - 0.06:
        k = rnd.choice(kinds)
        yy = y + rnd.uniform(-depth * 0.25, depth * 0.25)
        Fp = Frame((x, yy, z), (1, 0, 0), (0, 1, 0))
        if k == 'jar':
            r, h = rnd.uniform(0.045, 0.065), rnd.uniform(0.14, 0.22)
            lathe(PR, Fp, [(0, 0), (r, 0), (r, h * 0.85), (r * 0.7, h * 0.9), (r * 0.7, h), (0, h)], 8, rnd.choice(('i_jar_a', 'i_jar_b', 'i_jar_c')))
            lathe(PR, Fp, [(r * 0.75, h), (r * 0.75, h + 0.025), (0, h + 0.025)], 8, rnd.choice(('i_tin_r', 'brass')))
            x += 2 * r + 0.02
        elif k == 'bottle':
            r, h = rnd.uniform(0.035, 0.045), rnd.uniform(0.24, 0.32)
            lathe(PR, Fp, [(0, 0), (r, 0), (r, h * 0.6), (r * 0.35, h * 0.78), (r * 0.3, h), (0, h)], 8, rnd.choice(('i_bot_g', 'i_bot_b', 'i_bot_g', 'i_bot_c')))
            x += 2 * r + 0.015
        elif k == 'tin':
            r, h = rnd.uniform(0.04, 0.055), rnd.uniform(0.1, 0.14)
            m = rnd.choice(('i_tin_r', 'i_tin_y', 'i_tin_b', 'i_tin_w'))
            for s in range(rnd.choice((1, 1, 2))):
                lathe(PR, Fp, [(0, s * h), (r, s * h), (r, (s + 1) * h - 0.003), (0, (s + 1) * h - 0.003)], 8, m)
            x += 2 * r + 0.015
        else:
            w, d, h = rnd.uniform(0.12, 0.22), rnd.uniform(0.1, 0.2), rnd.uniform(0.08, 0.2)
            box(PR, Fp, 0, w, -d / 2, d / 2, 0, h, rnd.choice(('i_box_a', 'i_box_b', 'i_box_c')))
            x += w + 0.02


def bodega(mb, F, rnd, gops):
    IN, PR, WD, I, G = mb['interior'], mb['props'], mb['wood'], mb['iron'], mb['glass']
    x0, x1 = SHOPS['A']
    y0, y1, z0, z1 = REV_GF, BACK, FLOOR, STR_Z - 0.25
    ops = [gops[0], gops[1]]
    shell(IN, F, x0, x1, y0, y1, z0, z1, 'i_wall_g', ops)
    floor_tiles(IN, F, x0, x1, y0, y1, z0 + 0.003, 'i_tile_a', 'i_tile_b')
    if P.LOD['far']:
        return
    # dado
    bx(IN, F, x0, x1, -y1 + 0.005, -y1 + 0.02, z0, z0 + 1.1, 'i_dado')
    for xx in (x0, x1):
        sg = 1 if xx == x0 else -1
        Fs = Frame((xx + sg * 0.01, 0, 0), (0, 1, 0), (sg, 0, 0))
        box(IN, Fs, y0, y1, 0.0, 0.01, z0, z0 + 1.1, 'i_dado')
    # beams
    for k in range(5):
        xx = x0 + 0.5 + k * (x1 - x0 - 1.0) / 4
        bx(PR, F, xx - 0.09, xx + 0.09, -y1, -y0, z1 - 0.22, z1, 'wood2')
    # back shelving: uprights, six shelves of goods
    sx0, sx1 = x0 + 0.25, x1 - 0.25
    bx(PR, F, sx0, sx1, -y1 + 0.005, -y1 + 0.03, z0 + 0.1, z0 + 3.3, 'i_wood')
    for k in range(6):
        xx = sx0 + k * (sx1 - sx0) / 5
        bx(PR, F, xx - 0.03, xx + 0.03, -y1, -y1 + 0.38, z0, z0 + 3.35, 'i_wood')
    for j in range(7):
        zz = z0 + 0.35 + j * 0.48
        bx(PR, F, sx0, sx1, -y1, -y1 + 0.38, zz - 0.025, zz, 'i_wood')
        if j < 6:
            jar_row(PR, rnd, sx0, sx1, y1 - 0.2, zz, 0.25)
    # the counter
    cx0, cx1, cy = x0 + 0.9, x1 - 0.7, 3.6
    bx(PR, F, cx0, cx1, -cy - 0.55, -cy, z0, z0 + 0.95, 'i_wood')
    bx(PR, F, cx0 - 0.04, cx1 + 0.04, -cy - 0.6, -cy + 0.04, z0 + 0.95, z0 + 1.0, 'i_wood_top')
    n = int((cx1 - cx0) / 0.7)
    for k in range(n):
        xa = cx0 + 0.08 + k * (cx1 - cx0 - 0.08) / n
        bx(PR, F, xa, xa + (cx1 - cx0 - 0.08) / n - 0.08, -cy + 0.0, -cy + 0.02, z0 + 0.15, z0 + 0.82, 'i_wood2')
    bx(PR, F, cx0, cx1, -cy + 0.0, -cy + 0.06, z0, z0 + 0.1, 'i_dado')
    # on the counter: a scale, glass jars of sweets, a till, paper
    Fs = Frame((cx0 + 0.8, cy + 0.25, z0 + 1.0), (-1, 0, 0), (0, -1, 0))
    box(PR, Fs, -0.18, 0.18, -0.12, 0.12, 0.0, 0.08, 'i_enamel')
    lathe(PR, Fs.sub(0.0, 0.0, 0.08), [(0.0, 0.0), (0.03, 0.0), (0.03, 0.18), (0.0, 0.18)], 8, 'i_enamel')
    lathe(PR, Fs.sub(0.0, 0.0, 0.26), [(0.0, 0.0), (0.16, 0.0), (0.17, 0.03), (0.0, 0.04)], 14, 'brass')
    lathe(PR, Fs.sub(0.0, -0.02, 0.24), [(0.0, -0.12), (0.12, -0.12), (0.13, 0.0), (0.0, 0.01)], 14, 'i_clockface')
    for k in range(4):
        xx = cx0 + 1.6 + k * 0.3
        Fj = Frame((xx, cy + 0.25, z0 + 1.0), (1, 0, 0), (0, 1, 0))
        lathe(G, Fj, [(0, 0), (0.09, 0), (0.1, 0.05), (0.1, 0.22), (0.06, 0.26), (0.06, 0.29), (0, 0.29)], 12, 'sglass')
        lathe(PR, Fj, [(0, 0.005), (0.085, 0.005), (0.085, 0.12), (0, 0.12)], 10, rnd.choice(('i_tin_r', 'i_tin_y', 'i_box_b')))
        lathe(PR, Fj, [(0.065, 0.29), (0.065, 0.31), (0, 0.32)], 10, 'brass')
    Ft = Frame((cx1 - 0.6, cy + 0.28, z0 + 1.0), (1, 0, 0), (0, 1, 0))
    box(PR, Ft, 0.0, 0.36, -0.2, 0.2, 0.0, 0.18, 'i_till')
    box(PR, Ft, 0.04, 0.32, -0.2, 0.05, 0.18, 0.3, 'i_till')
    # sacks of rice and beans
    # (the left end of the counter is left clear: the player goes behind it there; src/shops.js has the same places)
    for k, (xx, yy) in enumerate(((x0 + 0.45, 2.0), (x1 - 0.5, 2.4), (x1 - 1.1, 2.1), (x1 - 0.45, 1.7))):
        Fk = Frame((xx, yy, z0), (1, 0, 0), (0, 1, 0))
        lathe(PR, Fk, [(0.0, 0.0), (0.24, 0.0), (0.3, 0.12), (0.3, 0.45), (0.25, 0.62), (0.16, 0.7), (0.17, 0.74), (0.0, 0.74)], 12, 'i_sack', sx=1.1, sy=0.85)
    # behind the shop window: a stepped display of tins and jars
    wop = gops[1]
    wx0, wx1 = U(wop['u1']) + 0.15, U(wop['u0']) - 0.15
    for s in range(3):
        bx(PR, F, wx0, wx1, -(y0 + 0.95 - s * 0.25), -(y0 + 0.08), wop['z0'] - 0.05, wop['z0'] + s * 0.2, 'i_cloth')
        jar_row(PR, rnd, wx0, wx1, y0 + 0.82 - s * 0.25, wop['z0'] + s * 0.2, 0.1, ('tin', 'jar', 'tin', 'bottle'))
    # a price board and a painted poster
    Fs = Frame((x0 + 0.012, 0, 0), (0, 1, 0), (1, 0, 0))
    box(PR, Fs, 1.8, 2.7, 0.0, 0.02, 1.7, 2.4, 'i_wood')
    box(PR, Fs, 1.84, 2.66, 0.02, 0.025, 1.74, 2.36, 'i_chalk')
    Fs = Frame((x1 - 0.012, 0, 0), (0, -1, 0), (-1, 0, 0))
    box(PR, Fs, -5.0, -4.2, 0.0, 0.012, 1.6, 2.6, 'i_poster')
    box(PR, Fs, -4.95, -4.25, 0.012, 0.016, 2.25, 2.5, 'i_tin_w')
    # lamps and a ceiling fan
    for xx in (x0 + 1.8, x0 + 4.6):
        pendant(PR, xx, 3.0, z1 - 0.22, 2.75)
    Ff = Frame((x0 + 3.3, 2.2, 0), (1, 0, 0), (0, 1, 0))
    P.tube(PR, [Ff(0, 0, z1 - 0.22), Ff(0, 0, z1 - 0.62)], 0.012, 'iron', 6)
    lathe(PR, Ff, [(0.0, z1 - 0.75), (0.1, z1 - 0.72), (0.11, z1 - 0.64), (0.03, z1 - 0.6), (0.0, z1 - 0.6)], 12, 'i_enamel')
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.4
        d = V((math.cos(a), math.sin(a), 0)); nrm = V((-d.y, d.x, 0))
        c = V((x0 + 3.3, 2.2, z1 - 0.68))
        q = [c + d * 0.08 + nrm * 0.06, c + d * 0.75 + nrm * 0.08, c + d * 0.75 - nrm * 0.08, c + d * 0.08 - nrm * 0.06]
        PR.add([tuple(p) for p in q], [(0, 1, 2, 3)], 'i_wood')
    # an open back door to the yard: a dark doorway in the back wall
    bx(IN, F, x0 + 2.6, x0 + 3.5, -y1 + 0.01, -y1 + 0.03, z0, z0 + 2.3, 'i_dark')
    bodega_more(mb, rnd, x0, x1, y0, y1, z0, z1)


def relojeria(mb, F, rnd, gops):
    IN, PR, WD, I, G = mb['interior'], mb['props'], mb['wood'], mb['iron'], mb['glass']
    x0, x1 = SHOPS['B']
    y0, y1, z0, z1 = REV_GF, BACK, FLOOR, STR_Z - 0.25
    shell(IN, F, x0, x1, y0, y1, z0, z1, 'i_wall_r', gops[2:])
    floor_tiles(IN, F, x0, x1, y0, y1, z0 + 0.003, 'i_tile_w', 'i_tile_k', s=0.25)
    if P.LOD['far']:
        return
    # the inner arch: a cross wall at y = 4.3 with a round arch into the workshop
    Fc = Frame(F(0, -4.3, 0), F.X, F.N)
    xa = (x0 + x1) / 2 + 0.6
    opc = dict(u0=U(xa + 1.25), u1=U(xa - 1.25), z0=z0, zs=2.6, kind='round')
    P.wall_cell(IN, Fc, U(x1), U(x0), z0, z1, opc, 'i_wall_r', rev_mat='i_cream', depth=0.35, room=False)
    P.surround(PR, Fc, opc, [(0.0, 0.0), (0.0, 0.03), (0.08, 0.03), (0.1, 0.0)], mat='i_cream')
    # dado rail and skirting
    for xx in (x0, x1):
        sg = 1 if xx == x0 else -1
        Fs = Frame((xx + sg * 0.01, 0, 0), (0, 1, 0), (sg, 0, 0))
        box(PR, Fs, y0, 4.3, 0.0, 0.02, z0, z0 + 0.18, 'i_wood')
        box(PR, Fs, y0, 4.3, 0.0, 0.025, z0 + 1.0, z0 + 1.05, 'i_wood')
    # glass display cases near the windows and a long glass-topped counter
    for cx in (11.95, 14.75):
        Fk = Frame((cx, 1.55, z0), (1, 0, 0), (0, 1, 0))
        box(PR, Fk, -0.75, 0.75, -0.3, 0.3, 0.0, 0.85, 'i_wood')
        box(PR, Fk, -0.78, 0.78, -0.33, 0.33, 0.85, 0.89, 'i_wood')
        box(G, Fk, -0.74, 0.74, -0.29, 0.29, 0.89, 1.2, 'sglass')
        box(PR, Fk, -0.76, 0.76, -0.31, 0.31, 1.2, 1.22, 'brass')
        box(PR, Fk, -0.7, 0.7, -0.25, 0.25, 0.89, 0.9, 'i_velvet')
        for k in range(9):
            xx, yy = -0.6 + 0.15 * k, rnd.uniform(-0.15, 0.15)
            if k % 3 == 0:
                lathe(PR, Frame(Fk(xx, yy, 0.9), Fk.X, Fk.N), [(0, 0), (0.035, 0), (0.035, 0.012), (0, 0.014)], 10, 'i_gold')
            else:
                box(PR, Fk, xx - 0.04, xx + 0.04, yy - 0.03, yy + 0.03, 0.9, 0.93, rnd.choice(('i_gold', 'i_velvet2', 'i_gold')))
    cx0, cx1, cy = x0 + 1.0, x1 - 0.8, 3.3
    bx(PR, F, cx0, cx1, -cy - 0.5, -cy, z0, z0 + 0.88, 'i_wood')
    bx(PR, F, cx0 - 0.03, cx1 + 0.03, -cy - 0.53, -cy + 0.03, z0 + 0.88, z0 + 0.92, 'i_wood')
    bx(G, F, cx0, cx1, -cy - 0.5, -cy, z0 + 0.92, z0 + 1.08, 'sglass')
    bx(PR, F, cx0, cx1, -cy - 0.5, -cy, z0 + 1.08, z0 + 1.1, 'i_glasstop')
    for k in range(int((cx1 - cx0) / 0.6)):
        xx = cx0 + 0.15 + k * 0.6
        bx(PR, F, xx, xx + 0.42, -cy + 0.0, -cy + 0.02, z0 + 0.12, z0 + 0.78, 'i_wood2')
    # wall clocks on the side walls and the cross wall, a tall case clock
    def clock(Fw, u, z, r, w0=0.0):
        Fc_ = Frame(Fw(u, w0, z), Fw.X, Fw.Z, Fw.N)
        lathe(PR, Fc_, [(0.0, 0.0), (r, 0.0), (r * 1.08, 0.02), (r * 1.08, 0.05), (r, 0.06), (0.0, 0.06)], 16, 'i_wood')
        lathe(PR, Fc_, [(0.0, 0.061), (r * 0.9, 0.061), (0.0, 0.062)], 16, 'i_clockface')
        a = rnd.uniform(0, 6.28)
        for ln, ww in ((r * 0.55, 0.012), (r * 0.8, 0.008)):
            q0 = Fw(u, w0 + 0.065, z); q1 = Fw(u + ln * math.cos(a), w0 + 0.065, z + ln * math.sin(a))
            P.tube(PR, [q0, q1], ww / 2, 'iron', 3)
            a += rnd.uniform(1, 3)
    Fl = Frame((x0 + 0.012, 0, 0), (0, 1, 0), (1, 0, 0))
    Fr = Frame((x1 - 0.012, 0, 0), (0, -1, 0), (-1, 0, 0))
    for k in range(5):
        clock(Fl, 1.3 + k * 0.55, 2.0 + 0.35 * (k % 2), rnd.uniform(0.12, 0.2))
        clock(Fr, -(1.3 + k * 0.55), 2.1 - 0.3 * (k % 2), rnd.uniform(0.12, 0.2))
    Fcw = Frame(Fc(0, 0.001, 0), Fc.X, Fc.N)
    for k, xx in enumerate((x0 + 0.6, x0 + 1.3, x1 - 0.7, x1 - 1.4)):
        clock(Fcw, U(xx), 2.4 + 0.3 * (k % 2), rnd.uniform(0.14, 0.22))
    Ft = Frame((x1 - 0.45, 3.9, z0), (1, 0, 0), (0, 1, 0))
    box(PR, Ft, -0.25, 0.25, -0.15, 0.15, 0.0, 2.1, 'i_wood2')
    box(PR, Ft, -0.28, 0.28, -0.18, 0.18, 2.1, 2.2, 'i_wood2')
    lathe(PR, Frame(Ft(0, -0.16, 1.75), Ft.X, (0, 0, -1), (0, 1, 0)), [(0.0, 0.0), (0.18, 0.0), (0.0, 0.01)], 16, 'i_clockface')
    box(G, Ft, -0.18, 0.18, -0.16, -0.15, 0.3, 1.5, 'sglass')
    P.tube(PR, [Ft(0, -0.1, 1.55), Ft(0, -0.1, 0.55)], 0.006, 'brass', 4)
    lathe(PR, Frame(Ft(0, -0.1, 0.55), Ft.X, (0, 0, -1), (0, 1, 0)), [(0.0, -0.01), (0.07, -0.01), (0.07, 0.01), (0.0, 0.01)], 12, 'brass')
    # the workshop through the arch: a bench under a lamp, a stool, shelves of boxes
    bx(PR, F, x0 + 1.2, x0 + 3.6, -y1 + 0.02, -y1 + 0.7, z0 + 0.85, z0 + 0.9, 'i_wood')
    for xx in (x0 + 1.25, x0 + 3.5):
        bx(PR, F, xx, xx + 0.06, -y1 + 0.05, -y1 + 0.65, z0, z0 + 0.85, 'i_wood')
    pendant(PR, x0 + 2.4, y1 - 0.4, z1, 1.85)
    for j in range(3):
        bx(PR, F, x1 - 3.4, x1 - 0.4, -y1 + 0.02, -y1 + 0.3, z0 + 1.2 + j * 0.45, z0 + 1.23 + j * 0.45, 'i_wood')
        jar_row(PR, rnd, x1 - 3.35, x1 - 0.45, y1 - 0.16, z0 + 1.23 + j * 0.45, 0.1, ('box', 'box', 'tin'))
    # the light: a brass chandelier with three globes, a ceiling rose
    cxl = (x0 + x1) / 2
    for dx in (-2.4, 2.2):
        Fc2 = Frame((cxl + dx, 2.4, 0), (1, 0, 0), (0, 1, 0))
        P.tube(PR, [Fc2(0, 0, z1), Fc2(0, 0, 3.05)], 0.008, 'brass', 4)
        for k in range(3):
            a = 2 * math.pi * k / 3
            P.tube(PR, [Fc2(0, 0, 3.05), Fc2(0.3 * math.cos(a), 0.3 * math.sin(a), 2.95)], 0.01, 'brass', 4)
            pendant(PR, cxl + dx + 0.3 * math.cos(a), 2.4 + 0.3 * math.sin(a), 2.95, 2.82, globe=True)
        lathe(PR, Fc2, [(0.0, z1 - 0.02), (0.25, z1 - 0.02), (0.25, z1), (0.0, z1)], 16, 'i_cream')
    reloj_more(mb, rnd, x0, x1, y0, y1, z0, z1, xa)



# ------------------------------------------------------------------ the shops' finer furnishing (all in the props: never a room)
def ceiling_boards(PR, x0, x1, y0, y1, z, w=0.14, mats=('i_ceil_a', 'i_ceil_b')):
    """Boards seen from below (quads facing down), alternately shaded."""
    k, x = 0, x0
    while x < x1 - 0.01:
        xb = min(x1, x + w)
        PR.add([(x, y0, z), (x, y1, z), (xb - 0.008, y1, z), (xb - 0.008, y0, z)], [(0, 1, 2, 3)], mats[k % len(mats)])
        x, k = xb, k + 1


def cornice_in(PR, x0, x1, y0, y1, z1, mat, h=0.14, d=0.09):
    """A plaster cornice round a room's ceiling: two steps along the four walls."""
    for (hh, dd) in ((h, d * 0.5), (h * 0.55, d)):
        box(PR, WF, x0, x1, y1 - dd, y1, z1 - hh, z1, mat)
        box(PR, WF, x0, x1, y0, y0 + dd, z1 - hh, z1, mat)
        box(PR, WF, x0, x0 + dd, y0, y1, z1 - hh, z1, mat)
        box(PR, WF, x1 - dd, x1, y0, y1, z1 - hh, z1, mat)


def wclock(PR, Fw, u, z, r, rnd, case='i_wood', face='i_clockface'):
    Fc = Frame(Fw(u, 0.0, z), Fw.X, Fw.Z, Fw.N)
    lathe(PR, Fc, [(0.0, 0.0), (r, 0.0), (r * 1.1, 0.02), (r * 1.1, 0.05), (r, 0.06), (0.0, 0.06)], 16, case)
    lathe(PR, Fc, [(0.0, 0.061), (r * 0.88, 0.061), (0.0, 0.062)], 16, face)
    a = rnd.uniform(0, 6.28)
    for ln, ww in ((r * 0.5, 0.012), (r * 0.78, 0.007)):
        P.tube(PR, [Fw(u, 0.066, z), Fw(u + ln * math.cos(a), 0.066, z + ln * math.sin(a))], ww / 2, 'iron', 3)
        a += rnd.uniform(1, 3)


def chair(PR, x, y, rot, mat='i_wood2'):
    """A bentwood cafe chair."""
    c, s = math.cos(rot), math.sin(rot)
    Fc = Frame((x, y, 0), (c, s, 0), (-s, c, 0))
    z0 = FLOOR
    lathe(PR, Fc, [(0.0, z0 + 0.44), (0.2, z0 + 0.44), (0.21, z0 + 0.47), (0.0, z0 + 0.47)], 14, mat)
    for a in (0.6, 2.5, 3.8, 5.7):
        P.tube(PR, [Fc(0.17 * math.cos(a), 0.17 * math.sin(a), z0 + 0.44), Fc(0.23 * math.cos(a), 0.23 * math.sin(a), z0)], 0.012, mat, 5)
    lathe(PR, Fc.sub(0, 0, z0 + 0.18), [(0.17, 0.0), (0.18, 0.0), (0.18, 0.015), (0.17, 0.015)], 14, mat, cap=False)
    back = [Fc(0.18 * math.cos(a), 0.18 * math.sin(a), z0 + 0.47 + 0.5 * math.sin((a - 3.6) / 2.5 * math.pi))
            for a in [3.6 + 2.5 * i / 10 for i in range(11)]]
    P.tube(PR, back, 0.011, mat, 5)
    P.tube(PR, [Fc(0.0, -0.18, z0 + 0.47), Fc(0.0, -0.19, z0 + 0.88)], 0.009, mat, 4)


def barrel(PR, x, y, h=0.8, r=0.3):
    Fb = Frame((x, y, FLOOR), (1, 0, 0), (0, 1, 0))
    lathe(PR, Fb, [(0.0, 0.0), (r * 0.86, 0.0), (r, h * 0.3), (r * 1.02, h * 0.5), (r, h * 0.7), (r * 0.86, h), (0.0, h)], 14, 'i_crate')
    for t in (0.1, 0.32, 0.68, 0.9):
        rr = r * (0.86 + 0.16 * math.sin(math.pi * t)) + 0.006
        lathe(PR, Fb.sub(0, 0, h * t), [(rr, -0.02), (rr, 0.02)], 14, 'iron', cap=False)


def crate(PR, x, y, z, w=0.5, d=0.35, h=0.3, rot=0.0):
    c, s = math.cos(rot), math.sin(rot)
    Fk = Frame((x, y, z), (c, s, 0), (-s, c, 0))
    for k in range(3):
        zz = h * k / 3
        box(PR, Fk, -w / 2, w / 2, -d / 2, d / 2, zz, zz + h / 3 - 0.02, 'i_crate')
    for u in (-w / 2, w / 2 - 0.03):
        box(PR, Fk, u, u + 0.03, -d / 2 - 0.005, d / 2 + 0.005, 0, h, 'i_wood')


def garlic(PR, x, y, ztop, n=9, mat='i_garlic', r=0.035):
    P.tube(PR, [(x, y, ztop), (x, y, ztop - 0.1 - n * 0.055)], 0.004, 'i_straw', 3)
    for k in range(n):
        for side in (-1, 1):
            Fg = Frame((x + side * r * 0.8, y + 0.01 * side, ztop - 0.12 - k * 0.055), (1, 0, 0), (0, 1, 0))
            lathe(PR, Fg, [(0.0, -r), (r, -r * 0.2), (r * 0.55, r * 0.75), (0.0, r * 1.2)], 5, mat)


def plantains(PR, x, y, ztop, rnd):
    P.tube(PR, [(x, y, ztop), (x, y, ztop - 0.25), (x + 0.02, y, ztop - 0.75)], 0.025, 'i_straw', 6)
    for k in range(14):
        a = k * 2.4
        zz = ztop - 0.32 - (k // 4) * 0.12
        d = V((math.cos(a), math.sin(a), 0))
        b = V((x, y, zz))
        pts = [tuple(b + d * 0.03), tuple(b + d * 0.12 + V((0, 0, 0.04))), tuple(b + d * 0.19 + V((0, 0, 0.14))), tuple(b + d * 0.2 + V((0, 0, 0.24)))]
        P.tube(PR, pts, 0.018, rnd.choice(('i_plantain', 'i_plantain', 'i_plantain2')), 5)


def onion_bag(PR, x, y, ztop, rnd):
    P.tube(PR, [(x, y, ztop), (x, y, ztop - 0.18)], 0.004, 'i_straw', 3)
    for k in range(11):
        a = k * 2.1
        rr = 0.06 * (1 - (k / 11) * 0.5)
        Fo = Frame((x + rr * math.cos(a), y + rr * math.sin(a), ztop - 0.24 - k * 0.025), (1, 0, 0), (0, 1, 0))
        r = rnd.uniform(0.035, 0.045)
        lathe(PR, Fo, [(0.0, -r), (r, -r * 0.1), (0.0, r * 1.1)], 5, rnd.choice(('i_onion', 'i_onion', 'i_garlic')))


def bodega_more(mb, rnd, x0, x1, y0, y1, z0, z1):
    IN, PR, G = mb['interior'], mb['props'], mb['glass']
    # the ceiling between the beams: painted boards; a plaster cornice; a dado rail on the side walls
    ceiling_boards(PR, x0, x1, y0, y1, z1 - 0.004)
    cornice_in(PR, x0, x1, y0, y1, z1 - 0.004, 'i_cream', h=0.12, d=0.07)
    for xx, sg in ((x0, 1), (x1, -1)):
        box(PR, WF, min(xx, xx + sg * 0.04), max(xx, xx + sg * 0.04), y0, y1, z0 + 1.1, z0 + 1.15, 'i_wood')
        box(PR, WF, min(xx, xx + sg * 0.03), max(xx, xx + sg * 0.03), y0, y1, z0, z0 + 0.14, 'i_wood2')
    # a painted sign board over the shelves
    sx0, sx1 = x0 + 0.25, x1 - 0.25
    box(PR, WF, sx0 + 0.6, sx1 - 0.6, y1 - 0.06, y1 - 0.02, z0 + 3.5, z0 + 3.95, 'i_sign')
    box(PR, WF, sx0 + 0.7, sx1 - 0.7, y1 - 0.065, y1 - 0.06, z0 + 3.6, z0 + 3.85, 'i_sign2')
    for k in range(14):                   # the letters, as gold dabs
        xx = sx0 + 0.95 + k * (sx1 - sx0 - 1.9) / 13
        box(PR, WF, xx - 0.07, xx + 0.07, y1 - 0.07, y1 - 0.065, z0 + 3.64, z0 + 3.81, 'i_gold')
    # price tickets along the shelf edges
    for j in range(7):
        zz = z0 + 0.35 + j * 0.48
        x = sx0 + rnd.uniform(0.1, 0.3)
        while x < sx1 - 0.12:
            yy = y1 - 0.385
            PR.add([(x, yy, zz - 0.05), (x + 0.07, yy, zz - 0.05), (x + 0.07, yy, zz - 0.002), (x, yy, zz - 0.002)], [(0, 1, 2, 3)], 'i_paper')
            x += rnd.uniform(0.25, 0.55)
    # behind the counter: barrels, crates of bottles, a ladder against the shelves, a stool
    barrel(PR, x0 + 0.4, 6.05, 0.85, 0.3)
    barrel(PR, x0 + 1.05, 6.1, 0.75, 0.27)
    crate(PR, x1 - 1.0, 5.3, z0, rot=0.1)
    crate(PR, x1 - 1.0, 5.3, z0 + 0.3, rot=-0.05)
    crate(PR, x1 - 1.55, 5.45, z0, rot=0.3)
    for k in range(5):
        Fb = Frame((x1 - 1.18 + (k % 3) * 0.12, 5.25 + (k // 3) * 0.1, z0 + 0.6), (1, 0, 0), (0, 1, 0))
        lathe(PR, Fb, [(0, 0), (0.035, 0), (0.035, 0.18), (0.012, 0.25), (0.012, 0.3), (0, 0.3)], 8, rnd.choice(('i_bot_g', 'i_bot_b', 'i_bot_c')))
    lx = x0 + 3.9
    for dx in (-0.22, 0.22):
        P.tube(PR, [(lx + dx, 5.6, z0), (lx + dx, y1 - 0.42, z0 + 3.2)], 0.022, 'i_wood', 5)
    for k in range(10):
        t = (k + 0.7) / 11
        yy, zz = 5.6 + (y1 - 0.42 - 5.6) * t, z0 + 3.2 * t
        P.tube(PR, [(lx - 0.22, yy, zz), (lx + 0.22, yy, zz)], 0.013, 'i_wood', 5)
    Fs = Frame((x0 + 2.4, 4.5, z0), (1, 0, 0), (0, 1, 0))
    lathe(PR, Fs, [(0.0, 0.62), (0.17, 0.62), (0.17, 0.66), (0.0, 0.66)], 12, 'i_wood2')
    for a in (0.4, 2.0, 3.6, 5.2):
        P.tube(PR, [Fs(0.12 * math.cos(a), 0.12 * math.sin(a), 0.62), Fs(0.18 * math.cos(a), 0.18 * math.sin(a), 0.0)], 0.014, 'i_wood2', 4)
    # on the counter: a coffee grinder, a ledger, a roll of wrapping paper, paper cones
    cx0, cx1, cy = x0 + 0.9, x1 - 0.7, 3.6
    zt = z0 + 1.0
    Fg = Frame((cx0 + 0.35, cy + 0.3, zt), (1, 0, 0), (0, 1, 0))
    box(PR, Fg, -0.09, 0.09, -0.09, 0.09, 0.0, 0.17, 'i_wood2')
    lathe(PR, Fg.sub(0, 0, 0.17), [(0.0, 0.0), (0.07, 0.0), (0.09, 0.06), (0.06, 0.09), (0.0, 0.1)], 10, 'iron')
    P.tube(PR, [Fg(0, 0, 0.27), Fg(0, 0, 0.3), Fg(0.12, 0, 0.3), Fg(0.12, 0, 0.34)], 0.006, 'iron', 4)
    Fl = Frame((cx0 + 2.9, cy + 0.25, zt), (math.cos(0.3), math.sin(0.3), 0), (-math.sin(0.3), math.cos(0.3), 0))
    box(PR, Fl, -0.17, 0.17, -0.12, 0.12, 0.0, 0.025, 'i_paper')
    box(PR, Fl, -0.18, 0.18, -0.13, 0.13, -0.004, 0.0, 'i_tin_r')
    Fr = Frame((cx1 - 0.25, cy + 0.42, zt + 0.12), (0, 1, 0), (-1, 0, 0), (1, 0, 0))
    lathe(PR, Fr.sub(0, 0, -0.25), [(0.0, 0.0), (0.09, 0.0), (0.09, 0.5), (0.0, 0.5)], 12, 'i_paper')
    for dx in (-0.27, 0.27):
        box(PR, WF, cx1 - 0.27 + dx - 0.01, cx1 - 0.27 + dx + 0.01, cy + 0.36, cy + 0.48, zt, zt + 0.14, 'iron')
    for k in range(4):
        Fp = Frame((cx0 + 2.4 + k * 0.06, cy + 0.15, zt), (1, 0, 0), (0, 1, 0))
        lathe(PR, Fp, [(0.0, 0.0), (0.005, 0.0), (0.05, 0.2), (0.0, 0.2)], 8, 'i_paper')
    # a brass foot rail along the counter front
    P.tube(PR, [(cx0 + 0.1, cy - 0.1, z0 + 0.14), (cx1 - 0.1, cy - 0.1, z0 + 0.14)], 0.018, 'brass', 8)
    for xx in (cx0 + 0.2, (cx0 + cx1) / 2, cx1 - 0.2):
        P.tube(PR, [(xx, cy - 0.1, z0 + 0.14), (xx, cy, z0 + 0.16)], 0.01, 'brass', 4)
    # goods hanging from the beams in front of the counter: garlic, plantains, onions, sausages
    beams = [x0 + 0.5 + k * (x1 - x0 - 1.0) / 4 for k in range(5)]
    zb = z1 - 0.22
    garlic(PR, beams[1], 1.6, zb, 10)
    garlic(PR, beams[1], 2.1, zb, 8)
    plantains(PR, beams[2], 1.35, zb, rnd)
    onion_bag(PR, beams[3], 1.55, zb, rnd)
    onion_bag(PR, beams[3], 2.05, zb, rnd)
    garlic(PR, beams[3], 2.5, zb, 9)
    for k in range(4):
        yy = 2.9 + k * 0.13
        P.tube(PR, [(beams[1], yy, zb), (beams[1], yy, zb - 0.12), (beams[1] + 0.01, yy, zb - 0.55 - 0.05 * (k % 2))], 0.028, 'i_sausage', 6)
    # a chair by the door, a broom, a doormat
    chair(PR, x0 + 2.95, 1.25, 2.6)
    P.tube(PR, [(x0 + 0.08, 1.05, z0 + 0.25), (x0 + 0.2, 1.1, z0 + 1.45)], 0.012, 'i_wood', 5)
    box(PR, Frame((x0 + 0.06, 1.05, z0 + 0.12), (0, 0, 1), (0, 1, 0), (1, 0, 0)), -0.12, 0.12, -0.12, 0.12, 0.0, 0.05, 'i_straw')
    box(PR, WF, 1.2, 2.3, y0 + 0.05, y0 + 0.65, z0 + 0.003, z0 + 0.015, 'i_sack')
    # open sacks: beans and rice heaped in their mouths, a brass scoop
    for (xx, yy), m in (((x1 - 0.5, 2.4), 'i_beans'), ((x1 - 1.1, 2.1), 'i_rice')):
        lathe(PR, Frame((xx, yy, z0), (1, 0, 0), (0, 1, 0)), [(0.0, 0.79), (0.2, 0.71), (0.24, 0.7), (0.0, 0.69)], 12, m, sx=1.1, sy=0.85)
    lathe(PR, Frame((x1 - 1.1, 2.1, z0 + 0.8), (1, 0, 0), (0, 1, 0)), [(0.0, 0.0), (0.05, 0.0), (0.05, 0.07), (0.0, 0.07)], 8, 'brass')
    # the side walls: a clock, a calendar, a framed picture
    Fl = Frame((x0 + 0.012, 0, 0), (0, 1, 0), (1, 0, 0))
    wclock(PR, Fl, 3.4, 2.75, 0.17, rnd)
    box(PR, Fl, 4.3, 4.75, 0.0, 0.006, 1.6, 2.2, 'i_paper')
    box(PR, Fl, 4.3, 4.75, 0.006, 0.008, 2.05, 2.2, 'i_poster')
    for r_ in range(4):
        for c_ in range(5):
            box(PR, Fl, 4.33 + c_ * 0.08, 4.38 + c_ * 0.08, 0.006, 0.0075, 1.66 + r_ * 0.09, 1.7 + r_ * 0.09, 'i_ink')
    Fr = Frame((x1 - 0.012, 0, 0), (0, -1, 0), (-1, 0, 0))
    box(PR, Fr, -2.4, -1.6, 0.0, 0.04, 2.0, 2.6, 'i_gold')
    box(PR, Fr, -2.34, -1.66, 0.04, 0.045, 2.06, 2.54, 'i_pic')
    box(PR, Fr, -2.34, -1.66, 0.045, 0.047, 2.06, 2.22, 'i_pic2')
    # a bare bulb over the window display
    wl = (OPS[1]['x'], y0 + 0.55)
    P.tube(PR, [(wl[0], wl[1], z1), (wl[0], wl[1], z1 - 0.95)], 0.005, 'iron', 4)
    pendant(PR, wl[0], wl[1], z1 - 0.95, z1 - 1.08, globe=True, power=1.3)


def reloj_more(mb, rnd, x0, x1, y0, y1, z0, z1, xa):
    IN, PR, G = mb['interior'], mb['props'], mb['glass']
    yc = 4.3                                                   # the cross wall
    # a coffered plaster ceiling and cornice in the front room; boards over the workshop
    cornice_in(PR, x0, x1, y0, yc - 0.18, z1 - 0.004, 'i_cream', h=0.18, d=0.1)
    nx = 8
    for k in range(1, nx):
        xx = x0 + (x1 - x0) * k / nx
        box(PR, WF, xx - 0.04, xx + 0.04, y0, yc - 0.18, z1 - 0.06, z1 - 0.004, 'i_cream')
    for yy in (1.6, 2.6, 3.5):
        box(PR, WF, x0, x1, yy - 0.04, yy + 0.04, z1 - 0.06, z1 - 0.004, 'i_cream')
    ceiling_boards(PR, x0, x1, yc + 0.18, y1, z1 - 0.004, mats=('i_ceil_a', 'i_ceil_b'))
    # panelled wainscot under the dado rail on both side walls
    for xx, sg in ((x0, 1), (x1, -1)):
        y = y0 + 0.25
        while y < yc - 0.6:
            a, b = min(xx, xx + sg * 0.028), max(xx, xx + sg * 0.028)
            box(PR, WF, a, b, y, y + 0.52, z0 + 0.3, z0 + 0.92, 'i_wood2')
            a, b = min(xx, xx + sg * 0.04), max(xx, xx + sg * 0.04)
            box(PR, WF, a, b, y + 0.07, y + 0.45, z0 + 0.37, z0 + 0.85, 'i_wood')
            y += 0.6
    # a gilt mirror on the cross wall
    yf = yc - 0.18 - 0.012
    box(PR, WF, 9.35, 10.65, yf - 0.04, yf, z0 + 1.25, z0 + 2.35, 'i_gold')
    box(PR, WF, 9.43, 10.57, yf - 0.045, yf - 0.04, z0 + 1.33, z0 + 2.27, 'i_mirror')
    # a second tall case clock in the corner, regulator clocks on the cross wall
    Ft = Frame((x0 + 0.35, 3.95, z0), (1, 0, 0), (0, 1, 0))
    box(PR, Ft, -0.22, 0.22, -0.14, 0.14, 0.0, 1.95, 'i_wood')
    box(PR, Ft, -0.25, 0.25, -0.17, 0.17, 1.95, 2.05, 'i_wood')
    lathe(PR, Frame(Ft(0, -0.15, 1.65), Ft.X, (0, 0, -1), (0, 1, 0)), [(0.0, 0.0), (0.16, 0.0), (0.0, 0.01)], 16, 'i_clockface')
    box(G, Ft, -0.16, 0.16, -0.15, -0.14, 0.3, 1.4, 'sglass')
    P.tube(PR, [Ft(0, -0.1, 1.45), Ft(0, -0.1, 0.6)], 0.006, 'brass', 4)
    lathe(PR, Frame(Ft(0, -0.1, 0.6), Ft.X, (0, 0, -1), (0, 1, 0)), [(0.0, -0.01), (0.065, -0.01), (0.065, 0.01), (0.0, 0.01)], 12, 'brass')
    for xx in (14.6, 15.55):
        Fq = Frame((xx, yf, z0 + 1.2), (1, 0, 0), (0, -1, 0))
        box(PR, Fq, -0.17, 0.17, 0.0, 0.1, 0.0, 0.85, 'i_wood2')
        lathe(PR, Frame(Fq(0, 0.1, 0.68), Fq.X, (0, 0, 1), Fq.N), [(0.0, 0.0), (0.12, 0.0), (0.0, 0.006)], 14, 'i_clockface')
        P.tube(PR, [Fq(0, 0.06, 0.52), Fq(0, 0.06, 0.14)], 0.004, 'brass', 4)
        lathe(PR, Frame(Fq(0, 0.06, 0.13), Fq.X, (0, 0, 1), Fq.N), [(0.0, -0.006), (0.05, -0.006), (0.05, 0.006), (0.0, 0.006)], 10, 'brass')
        box(G, Fq, -0.13, 0.13, 0.1, 0.105, 0.06, 0.56, 'sglass')
    # the counter: a brass cash register, velvet pads of watches, a loupe, glass domes over carriage clocks, a desk lamp
    cx0, cx1, cy = x0 + 1.0, x1 - 0.8, 3.3
    zt = z0 + 1.1
    Fr = Frame((cx1 - 0.6, cy + 0.27, zt), (1, 0, 0), (0, 1, 0))
    box(PR, Fr, -0.22, 0.22, -0.2, 0.2, 0.0, 0.12, 'i_gold')
    PR.add([Fr(-0.22, -0.2, 0.12), Fr(0.22, -0.2, 0.12), Fr(0.22, 0.12, 0.3), Fr(-0.22, 0.12, 0.3)], [(0, 1, 2, 3)], 'i_gold')
    box(PR, Fr, -0.22, 0.22, 0.12, 0.2, 0.12, 0.3, 'i_gold')
    box(PR, Fr, -0.15, 0.15, 0.13, 0.19, 0.3, 0.42, 'i_gold')
    box(PR, Fr, -0.11, 0.11, 0.125, 0.13, 0.33, 0.39, 'i_clockface')
    for r_ in range(4):
        for c_ in range(6):
            t = (r_ + 0.5) / 4
            p = Fr(-0.18 + c_ * 0.072, -0.2 + 0.32 * t, 0.12 + 0.18 * t)
            lathe(PR, Frame(p, (1, 0, 0), (0, 1, 0)), [(0.0, 0.0), (0.011, 0.0), (0.011, 0.02), (0.0, 0.024)], 4, 'i_tin_w')
    for k, xx in enumerate((cx0 + 0.6, cx0 + 1.6, cx0 + 3.2)):
        Fv = Frame((xx, cy + 0.25, zt), (1, 0, 0), (0, 1, 0))
        box(PR, Fv, -0.25, 0.25, -0.15, 0.15, 0.0, 0.025, 'i_velvet' if k != 1 else 'i_velvet2')
        for j in range(8):
            u, w = -0.18 + (j % 4) * 0.12, -0.06 + (j // 4) * 0.12
            lathe(PR, Frame(Fv(u, w, 0.025), (1, 0, 0), (0, 1, 0)), [(0.0, 0.0), (0.03, 0.0), (0.032, 0.008), (0.0, 0.012)], 10,
                  rnd.choice(('i_gold', 'i_silver')))
    Fd = Frame((cx0 + 2.4, cy + 0.25, zt), (1, 0, 0), (0, 1, 0))
    for dx in (-0.2, 0.2):
        F2 = Fd.sub(dx, 0, 0)
        lathe(PR, F2, [(0.0, 0.0), (0.1, 0.0), (0.1, 0.03), (0.0, 0.03)], 12, 'i_wood2')
        box(PR, F2, -0.04, 0.04, -0.025, 0.025, 0.03, 0.14, 'brass')
        lathe(PR, Frame(F2(0, -0.026, 0.1), F2.X, (0, 0, 1), (0, -1, 0)), [(0.0, 0.0), (0.03, 0.0), (0.0, 0.002)], 10, 'i_clockface')
        lathe(G, F2, [(0.0, 0.03), (0.09, 0.03), (0.09, 0.17), (0.06, 0.21), (0.0, 0.22)], 12, 'sglass')
    Fm = Frame((cx0 + 4.2, cy + 0.2, zt), (1, 0, 0), (0, 1, 0))
    lathe(PR, Fm, [(0.0, 0.0), (0.035, 0.0), (0.03, 0.04), (0.018, 0.05), (0.0, 0.05)], 10, 'iron')
    Fk = Frame((cx0 + 0.15, cy + 0.32, zt), (1, 0, 0), (0, 1, 0))      # a green-shaded desk lamp
    lathe(PR, Fk, [(0.0, 0.0), (0.08, 0.0), (0.08, 0.02), (0.02, 0.03), (0.0, 0.03)], 12, 'brass')
    P.tube(PR, [Fk(0, 0, 0.03), Fk(0, 0, 0.32), Fk(0.12, 0, 0.36)], 0.009, 'brass', 5)
    lathe(PR, Frame(Fk(0.16, 0, 0.36), (1, 0, 0), (0, 1, 0)), [(0.0, 0.07), (0.05, 0.06), (0.14, -0.01), (0.15, -0.04), (0.0, -0.02)], 14, 'i_shade_g')
    LAMPS.append((cx0 + 0.31, cy + 0.32, zt + 0.3, 0.03, 0.22))
    # chairs for the customers and a rug in front of the counter
    chair(PR, 10.0, 2.65, 0.2)
    chair(PR, 16.05, 1.15, -0.3)
    box(PR, WF, 9.2, 14.8, 2.05, 3.05, z0 + 0.003, z0 + 0.012, 'i_rug2')
    box(PR, WF, 9.3, 14.7, 2.15, 2.95, z0 + 0.012, z0 + 0.014, 'i_rug')
    for k in range(9):
        xx = 9.6 + k * 0.6
        box(PR, WF, xx - 0.12, xx + 0.12, 2.42, 2.68, z0 + 0.014, z0 + 0.016, 'i_rug2')
    # the workshop through the arch: a cabinet of little drawers, a stool, a magnifier lamp, tools on a board, movements
    Fc = Frame((xa - 0.6, y1 - 0.2, z0), (1, 0, 0), (0, -1, 0))
    box(PR, Fc, 0.0, 1.2, -0.18, 0.18, 0.0, 1.35, 'i_wood')
    for r_ in range(7):
        for c_ in range(5):
            u0, zz = 0.05 + c_ * 0.225, 0.08 + r_ * 0.18
            box(PR, Fc, u0, u0 + 0.205, 0.18, 0.19, zz, zz + 0.16, 'i_wood2')
            box(PR, Fc, u0 + 0.085, u0 + 0.12, 0.19, 0.2, zz + 0.07, zz + 0.09, 'brass')
            box(PR, Fc, u0 + 0.06, u0 + 0.145, 0.19, 0.192, zz + 0.1, zz + 0.13, 'i_paper')
    Fs = Frame((x0 + 2.4, y1 - 1.1, z0), (1, 0, 0), (0, 1, 0))
    lathe(PR, Fs, [(0.0, 0.66), (0.16, 0.66), (0.16, 0.7), (0.0, 0.7)], 12, 'i_wood2')
    for a in (0.3, 1.9, 3.5, 5.1):
        P.tube(PR, [Fs(0.11 * math.cos(a), 0.11 * math.sin(a), 0.66), Fs(0.17 * math.cos(a), 0.17 * math.sin(a), 0.0)], 0.013, 'i_wood2', 4)
    zb = z0 + 0.9
    Fm = Frame((x0 + 1.6, y1 - 0.45, zb), (1, 0, 0), (0, 1, 0))
    lathe(PR, Fm, [(0.0, 0.0), (0.07, 0.0), (0.07, 0.03), (0.0, 0.03)], 10, 'iron')
    P.tube(PR, [Fm(0, 0, 0.03), Fm(0, 0, 0.4), Fm(0.25, -0.05, 0.5), Fm(0.4, -0.15, 0.38)], 0.008, 'iron', 4)
    lathe(PR, Frame(Fm(0.4, -0.15, 0.36), (1, 0, 0), (0, 1, 0)), [(0.0, 0.06), (0.04, 0.05), (0.09, 0.0), (0.0, 0.01)], 12, 'i_enamel')
    LAMPS.append((x0 + 2.0, y1 - 0.6, zb + 0.34, 0.03, 0.3))
    box(PR, WF, x0 + 1.25, x0 + 3.55, y1 - 0.03, y1 - 0.01, zb + 0.45, zb + 1.15, 'i_wood')
    for k in range(16):
        xx = x0 + 1.35 + k * 0.14
        ln = 0.18 + 0.1 * ((k * 7) % 3)
        P.tube(PR, [(xx, y1 - 0.04, zb + 1.05), (xx, y1 - 0.04, zb + 1.05 - ln)], 0.006 + 0.004 * (k % 2), rnd.choice(('iron', 'i_wood2', 'brass')), 4)
    for k in range(7):
        Fq = Frame((x0 + 1.5 + k * 0.28 + rnd.uniform(-0.05, 0.05), y1 - 0.3 + rnd.uniform(-0.1, 0.1), zb + 0.05), (1, 0, 0), (0, 1, 0))
        lathe(PR, Fq, [(0.0, 0.0), (0.045, 0.0), (0.045, 0.012), (0.0, 0.015)], 10, rnd.choice(('brass', 'i_gold', 'i_silver')))
    # the display cases: a second, stepped tray of watches and rings
    for cx in (11.95, 14.75):
        Fk = Frame((cx, 1.55, z0), (1, 0, 0), (0, 1, 0))
        box(PR, Fk, -0.55, 0.55, 0.0, 0.2, 0.9, 1.0, 'i_velvet2')
        for k in range(7):
            lathe(PR, Frame(Fk(-0.45 + k * 0.15, 0.1, 1.0), (1, 0, 0), (0, 1, 0)), [(0.0, 0.0), (0.028, 0.0), (0.03, 0.008), (0.0, 0.011)], 10,
                  rnd.choice(('i_gold', 'i_silver')))


def upstairs_floor(mb, F):
    """The upper floor's front rooms: a floor slab line seen through the bars (the room boxes come from wall_cell)."""
    pass


# ------------------------------------------------------------------ dressing: iron, the bicycle, the lantern, the plate, wire
def cramps(I, F, rnd):
    spots = [(0.9, 5.4), (2.9, 7.95), (4.0, 5.15), (5.3, 8.05), (6.2, 5.2), (7.6, 7.9), (9.0, 8.1), (9.7, 5.25), (11.6, 5.3),
             (12.4, 7.95), (13.4, 5.2), (15.0, 8.0), (15.8, 5.3), (3.6, 7.0), (12.0, 7.2), (1.1, 4.35), (8.3, 4.4), (13.2, 4.25),
             (16.2, 6.8), (6.9, 6.9)]
    for x, z in spots:
        u = U(x)
        k = rnd.random()
        if k < 0.4:     # a bent spike
            P.tube(I, [F(u, -0.02, z), F(u, 0.1, z), F(u, 0.12, z + 0.08)], 0.011, 'rust', 4)
        elif k < 0.75:  # a straight pin sticking out, slightly down
            P.tube(I, [F(u, -0.02, z), F(u, 0.14, z - 0.04)], 0.012, 'rust', 4)
        else:           # an old cramp plate with a ring
            box(I, F, u - 0.06, u + 0.06, 0.0, 0.012, z - 0.03, z + 0.03, 'rust')
            ring_pts = [F(u + 0.045 * math.cos(2 * math.pi * t / 10), 0.04, z - 0.05 + 0.045 * math.sin(2 * math.pi * t / 10)) for t in range(11)]
            P.tube(I, ring_pts, 0.006, 'rust', 4, caps=False)


def bicycle(I, F, u, z, tilt=-0.42):
    """An old roadster (1950s, 28-inch wheels) hung on two hooks over the main door."""
    c, s = math.cos(tilt), math.sin(tilt)
    Xb = -F.X * c - F.Z * s        # front wheel to the right (as seen from the street) and down by `tilt`
    Zb = -F.X * s + F.Z * c
    B = Frame(F(u, 0.32, z), Xb, F.N, Zb)
    rw = 0.34
    far = P.LOD['far']
    seg = 16 if far else 28
    side = 0.05
    for hx in (0.0, 1.08):
        for r_, t_, m in ((rw, 0.016, 'rubber'), (rw - 0.025, 0.01, 'rust')):
            P.tube(I, [B(hx + r_ * math.cos(2 * math.pi * k / seg), 0, r_ * math.sin(2 * math.pi * k / seg)) for k in range(seg + 1)], t_, m, 5 if not far else 4, caps=False)
        lathe(I, Frame(B(hx, -0.05, 0), Xb, Zb, F.N), [(0.0, 0.0), (0.03, 0.0), (0.02, 0.1), (0.0, 0.1)], 8, 'rust')
        if not far:
            for k in range(18):
                a = 2 * math.pi * k / 18
                P.tube(I, [B(hx, (k % 2 - 0.5) * 0.06, 0), B(hx + (rw - 0.03) * math.cos(a), 0, (rw - 0.03) * math.sin(a))], 0.0025, 'iron', 3, caps=False)
        # mudguard
        ga = [B(hx + (rw + 0.04) * math.cos(a), 0, (rw + 0.04) * math.sin(a)) for a in [math.pi * (0.1 + 0.8 * k / 12) for k in range(13)]]
        P.tube(I, ga, 0.02, 'rust', 4, caps=False)
    bb, st, ht0, ht1 = (0.46, -0.03), (0.33, 0.55), (0.98, 0.33), (0.94, 0.5)
    T = lambda p, w=0.0: B(p[0], w, p[1])
    for a_, b_ in ((bb, st), (st, ht1), (bb, ht0), (ht0, ht1)):
        P.tube(I, [T(a_), T(b_)], 0.016, 'rust', 6)
    for w in (-side, side):
        P.tube(I, [T(bb), T((0.0, 0.0), w)], 0.01, 'rust', 5)
        P.tube(I, [T((0.32, 0.5)), T((0.0, 0.0), w)], 0.009, 'rust', 5)
        P.tube(I, [T(ht0), T((1.06, 0.12), w * 0.8), T((1.08, 0.0), w)], 0.011, 'rust', 5)
    # bars, stem, grips, saddle on its springs, a rear rack, crank and chainring
    P.tube(I, [T(ht1), T((0.96, 0.62))], 0.012, 'rust', 5)
    for w in (-0.28, 0.28):
        P.tube(I, [T((0.96, 0.62)), T((0.9, 0.64), w * 0.6), T((0.8, 0.62), w)], 0.011, 'rust', 5)
        P.tube(I, [T((0.8, 0.62), w), T((0.72, 0.61), w)], 0.017, 'rubber', 6)
    P.tube(I, [T(st), T((0.31, 0.65))], 0.012, 'rust', 5)
    box(I, Frame(T((0.31, 0.66)), Xb, F.N, Zb), -0.14, 0.11, -0.09, 0.09, 0.0, 0.06, 'leather')
    for w in (-0.06, 0.06):
        P.tube(I, [T((0.2, 0.62), w), T((0.24, 0.66), w)], 0.008, 'rust', 4)
    for w in (-0.07, 0.07):
        P.tube(I, [T((0.3, 0.48), w), T((-0.22, 0.42), w), T((-0.22, 0.4), w), T((0.0, 0.0), w)], 0.007, 'rust', 4)
    for k in range(4):
        P.tube(I, [T((-0.2 + k * 0.1, 0.42), -0.07), T((-0.2 + k * 0.1, 0.43), 0.07)], 0.006, 'rust', 4)
    P.tube(I, [B(bb[0] + 0.1 * math.cos(2 * math.pi * k / 16), 0.07, bb[1] + 0.1 * math.sin(2 * math.pi * k / 16)) for k in range(17)], 0.008, 'rust', 4, caps=False)
    P.tube(I, [B(bb[0], 0.08, bb[1]), B(bb[0] + 0.12, 0.08, bb[1] - 0.12), B(bb[0] + 0.12, 0.16, bb[1] - 0.12)], 0.01, 'rust', 4)
    P.tube(I, [B(bb[0], -0.08, bb[1]), B(bb[0] - 0.12, -0.08, bb[1] + 0.12), B(bb[0] - 0.12, -0.16, bb[1] + 0.12)], 0.01, 'rust', 4)
    # the hooks it hangs on
    for hx in (0.06, 1.04):
        p = B(hx, 0, rw + 0.02)
        P.tube(I, [p - F.N * 0.33, p, p + Zb * 0.06 + F.N * 0.02], 0.012, 'rust', 4)


def lantern(I, G, F, u, z, out=0.75):
    """A cast-iron wall lantern on a scrolled bracket, standing off the corner."""
    P.tube(I, [F(u, 0.0, z), F(u, out, z)], 0.02, 'iron', 6)
    P.tube(I, [F(u, 0.0, z - 0.35), F(u, out * 0.55, z - 0.02)], 0.014, 'iron', 6)
    sp = [F(u, 0.25 + 0.12 * (1 - t) * math.cos(6 * t), z - 0.15 + 0.12 * (1 - t) * math.sin(6 * t)) for t in [k / 14 for k in range(15)]]
    P.tube(I, sp, 0.008, 'iron', 4, caps=False)
    Fl = Frame(F(u, out, 0), F.X, F.N)
    P.tube(I, [Fl(0, 0, z), Fl(0, 0, z - 0.06)], 0.012, 'iron', 4)
    lathe(I, Fl, [(0.0, z - 0.06), (0.06, z - 0.07), (0.16, z - 0.16), (0.17, z - 0.19), (0.0, z - 0.19)], 8, 'iron')
    lathe(G, Fl, [(0.15, z - 0.19), (0.12, z - 0.5), (0.0, z - 0.5)], 8, 'lampglass')
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        P.tube(I, [Fl(0.16 * math.cos(a), 0.16 * math.sin(a), z - 0.19), Fl(0.125 * math.cos(a), 0.125 * math.sin(a), z - 0.5)], 0.007, 'iron', 4)
    lathe(I, Fl, [(0.13, z - 0.5), (0.1, z - 0.55), (0.03, z - 0.6), (0.0, z - 0.62)], 8, 'iron')


def plate(I, F, u, z):
    """Enamel street-name plate: deep blue with a white border."""
    box(I, F, u - 0.34, u + 0.34, 0.0, 0.012, z - 0.13, z + 0.13, 'enamel_w')
    box(I, F, u - 0.31, u + 0.31, 0.012, 0.016, z - 0.1, z + 0.1, 'enamel_b')
    for k in range(7):
        box(I, F, u - 0.24 + k * 0.075, u - 0.21 + k * 0.075, 0.016, 0.018, z - 0.03, z + 0.03, 'enamel_w')


def wire(I, F):
    pts = [F(U(-1.0) + 0.0, 0.18, 8.0)]
    xs = [-1.0, 4.5, 9.6, L + 1.0]
    zs = [8.15, 7.95, 8.1, 8.25]
    out = []
    for i in range(len(xs) - 1):
        for k in range(12):
            t = k / 12
            x = xs[i] + (xs[i + 1] - xs[i]) * t
            out.append(F(U(x), 0.18, zs[i] + (zs[i + 1] - zs[i]) * t - 0.16 * math.sin(math.pi * t)))
    out.append(F(U(xs[-1]), 0.18, zs[-1]))
    P.tube(I, out, 0.006, 'iron', 4, caps=False)
    for x, zz in zip(xs[1:-1], zs[1:-1]):
        P.tube(I, [F(U(x), 0.0, zz + 0.05), F(U(x), 0.2, zz + 0.05)], 0.01, 'iron', 4)
        lathe(I, Frame(F(U(x), 0.18, 0), F.X, F.N), [(0.0, zz - 0.01), (0.025, zz), (0.03, zz + 0.04), (0.0, zz + 0.06)], 8, 'insul')


def build(seed=6, interiors=True):
    rnd = random.Random(seed)
    LAMPS.clear()
    B2.DEPTH = DEPTH
    mb = {k: MB('S6_' + k) for k in KEYS}
    f = B2.mkF(0.0, L)
    P.ROOM_U = (0.15, L - 0.15)
    gops = facade(mb, f, rnd)
    P.ROOM_U = None
    all_round(mb)
    top = roof(mb)
    if interiors:
        bodega(mb, f.F, random.Random(seed + 1), gops)
        relojeria(mb, f.F, random.Random(seed + 2), gops)
    I = mb['iron']
    cramps(I, f.F, random.Random(seed + 3))
    bicycle(I, f.F, U(8.45), 6.3, tilt=0.45)
    lantern(I, mb['glass'], f.F, U(L - 0.25), 6.55, out=0.62)
    plate(I, f.F, U(L - 1.15), 4.15)
    wire(I, f.F)
    return mb, top
