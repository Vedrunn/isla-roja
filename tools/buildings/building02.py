# Building 02 "La Fila": three attached Centro Habana town houses after the user's
# street photo. A = arched house (banded base, rejas, mediopunto windows, triangular
# pediments), B = shop house (arched shop fronts with painted sign tympana, fluted
# pilasters, tall fanlit windows, balustraded parapet with a crest), C = four-storey
# house over a portal (arcade on rusticated piers, beamed ceiling, cement tiles,
# lanterns, continuous iron balconies with laundry, big cornice, attic).
# Street along x, fronts on y = 0 facing -y, houses extend to +y.
import math, random
from geo import V, MB, Frame, box, prism, lathe, sweep, resample, bulge, offset_path, arch_outline, arch_top, ring
import parts as P
import ornament as orn
from building import Facade, _inset

KEYS = ('walls', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior', 'ground', 'cloth')
DEPTH = 14.0
ROW = (('A', 0.0, 8.4), ('B', 8.4, 18.6), ('C', 18.6, 29.4))
TILE_QUADS = False

HOOD = [(0, 0), (0.12, 0), (0.12, 0.05), (0.2, 0.1), (0.25, 0.1), (0.25, 0.16), (0, 0.16)]
CORN_M = P.prof((0, 0), (0.06, 0), (0.06, 0.08), (0.08, 0.1), (0.08, 0.17),
                P.quarter((0.08, 0.17), (0.2, 0.28), 4, False), (0.22, 0.28), (0.22, 0.36),
                (0.5, 0.38), (0.5, 0.5), (0.52, 0.52), P.ogee((0.52, 0.52), (0.6, 0.62), 5, rev=True), (0.6, 0.66), (0, 0.66))
PLINTH = [(0, 0), (0.09, 0), (0.09, 0.5), (0.06, 0.54), (0.06, 0.6), (0, 0.6)]
SILL = [(0, 0), (0.1, 0), (0.1, 0.06), (0.06, 0.1), (0, 0.1)]


def mkF(x0, x1):
    return Facade('h', (x1, 0.0), (x0, 0.0), [])


def fxy(F, u, w=0.0):
    p = F(u, w, 0)
    return (p.x, p.y)


def holed(mb, F, u0, u1, z0, z1, op, mat):
    """Wall rectangle with an arched hole and no reveal (back faces of screens)."""
    ol = arch_outline(op['u0'], op['u1'], op['z0'], op['zs'], op.get('kind', 'round'), op.get('rise'))
    P.quad(mb, F, u0, op['u0'], z0, z1, mat)
    P.quad(mb, F, op['u1'], u1, z0, z1, mat)
    if op['z0'] > z0 + 1e-4:
        P.quad(mb, F, op['u0'], op['u1'], z0, op['z0'], mat)
    arch = ol[2:]
    pts = []
    for u, z in arch:
        pts += [F(u, 0, z), F(u, 0, z1)]
    mb.add(pts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(arch) - 1)], mat)


def plinth(S, F, L, ops):
    edges = [0.0]
    for op in sorted(ops, key=lambda o: o['u0']):
        if op['z0'] < 0.3:
            edges += [op['u0'], op['u1']]
    edges.append(L)
    for a, b in zip(edges[0::2], edges[1::2]):
        if b - a > 0.05:
            sweep(S, [fxy(F, a), fxy(F, b)], PLINTH, 'stone')


def op_(cu, w, z0, zs, kind='round', rise=None):
    return dict(u0=cu - w / 2, u1=cu + w / 2, z0=z0, zs=zs, kind=kind, rise=rise)


def top_of(op):
    return arch_top(op['u0'], op['u1'], op['zs'], op['kind'], op.get('rise'))


def keystone(O, F, op, W=0.3, H=0.42, w0=0.075):
    cu = (op['u0'] + op['u1']) / 2
    orn.emit(O, F, orn.keystone(W, H), 'orn', cu, top_of(op) - 0.02, w0=w0, depth=1.0)


def hood_cornice(S, f, op, ext=0.3, cons=True):
    hu0, hu1 = op['u0'] - ext, op['u1'] + ext
    zc = top_of(op) + 0.3
    if cons:
        for su in (hu0 + 0.08, hu1 - 0.08):
            P.console(S, None, f.xy(su), (f.d.x, f.d.y), (f.n.x, f.n.y), zc, width=0.13, depth=0.2, height=0.4, leaf=False)
    sweep(S, [f.xy(hu0), f.xy(hu1)], HOOD, 'stone', z0=zc)
    return hu0, hu1, zc + 0.16


def hood_tri(S, O, f, op, ext=0.3, rise=0.42):
    hu0, hu1, zb = hood_cornice(S, f, op, ext)
    cu = (op['u0'] + op['u1']) / 2
    a, b, c = (hu0 + 0.04, zb), (hu1 - 0.04, zb), (cu, zb + rise)
    prism(S, f.F, [a, b, c], 0.0, 0.18, 'stone')
    for p, q in ((a, c), (c, b)):
        P.bar(S, f.F, p, q, 0.09, 0.0, 0.24, 'stone')
        P.bar(S, f.F, (p[0], p[1] + 0.05), (q[0], q[1] + 0.05), 0.04, 0.0, 0.27, 'stone')
    orn.emit(O, f.F, orn.rosette(0.1), 'orn', cu, zb + 0.06, w0=0.18, depth=0.8)


def hood_seg(S, O, f, op, ext=0.32, rise=0.26):
    hu0, hu1, zb = hood_cornice(S, f, op, ext)
    cu = (op['u0'] + op['u1']) / 2
    pts = [(hu0 + 0.05 + (hu1 - hu0 - 0.1) * k / 16, zb + rise * math.sin(math.pi * k / 16)) for k in range(17)]
    prism(S, f.F, [(hu0 + 0.05, zb), (hu1 - 0.05, zb)] + pts[::-1], 0.0, 0.2, 'stone')
    for k in range(16):
        P.bar(S, f.F, pts[k], pts[k + 1], 0.07, 0.0, 0.25, 'stone')
    hm = orn.HM(0.5, 0.24, 0.01)
    hm.shell(0, 0.0, 0.22, flutes=9, k=0.7)
    hm.blur(1)
    orn.emit(O, f.F, hm, 'orn', cu, zb + 0.01, w0=0.2, depth=0.6)


def balcony(S, I, O, f, a, b, z, proj, thick, cons_u, cw=0.2, cd=0.5, ch=0.45, leaf=False, bulge_=0.0, rail_h=1.0):
    wl = [f.xy(a), f.xy(b)]
    fr = [f.xy(a, proj), f.xy(b, proj)]
    if bulge_:
        fr = bulge(fr[0], fr[1], bulge_, 12)
    P.slab(S, wl, fr, z, 'floor', 'stone', thick=thick)
    P.iron_railing(I, _inset([wl[0]] + fr + [wl[1]], 0.06), z, rail_h)
    for u in cons_u:
        P.console(S, O if leaf else None, f.xy(u), (f.d.x, f.d.y), (f.n.x, f.n.y), z - thick,
                  width=cw, depth=cd, height=ch, leaf=leaf)
    return wl, fr


def reja(I, F, op, w=0.04, step=0.12):
    """Window grille: square bars, two rails, radial bars in the arch."""
    u0, u1, z0, zs = op['u0'], op['u1'], op['z0'], op['zs']
    cu, R = (u0 + u1) / 2, (u1 - u0) / 2 - 0.03
    n = max(2, int(round((u1 - u0) / step)))
    for k in range(1, n):
        u = u0 + (u1 - u0) * k / n
        P.tube(I, [F(u, w, z0 + 0.02), F(u, w, zs)], 0.011, 'iron', 4)
    for z in (z0 + 0.12, zs - 0.05, (z0 + zs) / 2):
        P.tube(I, [F(u0 + 0.02, w, z), F(u1 - 0.02, w, z)], 0.012, 'iron', 4)
    arc = [F(cu + R * math.cos(math.pi * k / 20), w, zs + R * math.sin(math.pi * k / 20)) for k in range(21)]
    P.tube(I, arc, 0.012, 'iron', 4, caps=False)
    for k in range(1, 6):
        a = math.pi * k / 6
        P.tube(I, [F(cu + 0.12 * math.cos(a), w, zs + 0.12 * math.sin(a)), F(cu + R * math.cos(a), w, zs + R * math.sin(a))], 0.009, 'iron', 4)
    arc = [F(cu + 0.12 * math.cos(math.pi * k / 10), w, zs + 0.12 * math.sin(math.pi * k / 10)) for k in range(11)]
    P.tube(I, arc, 0.01, 'iron', 4, caps=False)
    # little spear tips on the rail ends are hidden in the reveal; collars on bars
    for k in range(1, n):
        u = u0 + (u1 - u0) * k / n
        for z in (z0 + 0.12, zs - 0.05):
            P.tube(I, [F(u, w, z - 0.03), F(u, w, z + 0.03)], 0.017, 'iron', 4)


def dentils(S, f, z0, z1, ext, a=0.05, b=None, step=0.12, wd=0.07):
    b = f.L - 0.05 if b is None else b
    n = int((b - a) / step)
    for k in range(n):
        u = a + step * (k + 0.5)
        box(S, f.F, u - wd / 2, u + wd / 2, 0.0, ext, z0, z1, 'stone')


def rinceaux(O, f, us, z, h, rnd, gap=0.32):
    edges = [0.0] + list(us) + [f.L]
    for a, b in zip(edges[:-1], edges[1:]):
        a2 = a + (gap if a in us else 0.08)
        b2 = b - (gap if b in us else 0.08)
        if b2 - a2 < 0.4:
            continue
        hm = orn.rinceau(b2 - a2, h, 0.012, period=0.6, phase=rnd.random() * 6)
        orn.emit(O, f.F, hm, 'orn', (a2 + b2) / 2, z, w0=0.02, depth=0.5)


def mass(W, S, x0, x1, H, roof_z):
    """Side walls and back wall (painted like the front), and the flat roof (azotea)."""
    for x in (x0, x1):
        W.add([(x, 0, 0), (x, DEPTH, 0), (x, DEPTH, H), (x, 0, H)], [(0, 1, 2, 3)], 'wall')
    W.add([(x0, DEPTH, 0), (x1, DEPTH, 0), (x1, DEPTH, H), (x0, DEPTH, H)], [(0, 1, 2, 3)], 'wall')
    S.add([(x0, 0.05, roof_z), (x1, 0.05, roof_z), (x1, DEPTH, roof_z), (x0, DEPTH, roof_z)], [(0, 1, 2, 3)], 'roof')


FRIEZE_MOULD = [(0, 0), (0.05, 0), (0.05, 0.06), (0.03, 0.08), (0, 0.08)]


def crown_all_round(S, x0, x1, cornice, cz, rz, rail_h, o, post_w, frieze_z=None, dent=None, modillions=None,
                    belts=(), strip_z=None):
    """The crown goes round the whole house, like the front: frieze moulding, cornice, dentils,
    modillions, and a balustrade on the sides and back with urns on the corner posts.
    Exposed side walls also get the belt courses and corner strips of the front."""
    loop = [(x1, 0.0), (x0, 0.0), (x0, DEPTH), (x1, DEPTH)]          # left of travel = outward
    sweep(S, loop, cornice, 'stone', z0=cz, closed=True)
    if frieze_z is not None:
        sweep(S, loop, FRIEZE_MOULD, 'stone', z0=frieze_z, closed=True)
    sides = [(x0, 0.0), (x0, DEPTH), (x1, DEPTH), (x1, 0.0)]
    if dent:
        z0, z1, ext, step = dent
        pts, tot = resample(sides, step)
        for p, d, n in pts:
            F = Frame((p.x, p.y, 0), (d.x, d.y, 0), (n.x, n.y, 0))
            if min(abs(p.y), abs(p.y - DEPTH)) > 0.08 or min(abs(p.x - x0), abs(p.x - x1)) > 0.08:
                box(S, F, -0.035, 0.035, 0.0, ext, z0, z1, 'stone')
    if modillions:
        zt, step = modillions
        pts, tot = resample(sides, step)
        for p, d, n in pts[1:-1]:
            if min(abs(p.y), abs(p.y - DEPTH)) < 0.25 and min(abs(p.x - x0), abs(p.x - x1)) < 0.25:
                continue
            P.console(S, None, (p.x + n.x * 0.33, p.y + n.y * 0.33), (d.x, d.y), (n.x, n.y), zt, width=0.14, depth=0.5, height=0.2)
    # balustrade on the sides and the back
    rail = [(x0 - o, -o), (x0 - o, DEPTH + o), (x1 + o, DEPTH + o), (x1 + o, -o)]
    c1 = DEPTH + 2 * o
    c2 = c1 + (x1 - x0) + 2 * o
    c3 = c2 + c1
    posts = [0.0, c1, c2, c3]
    for a, b in ((0.0, c1), (c1, c2), (c2, c3)):
        n = max(1, int(round((b - a) / 3.4)))
        posts += [a + (b - a) * k / n for k in range(1, n)]
    P.baluster_run(S, rail, rz, rail_h, 'stone', posts=posts, urns={0.0, c1, c2, c3}, post_w=post_w)
    # side walls: belt courses and corner strips like the front
    for path, Fs in (([(x0, 0.0), (x0, DEPTH)], Frame((x0, 0, 0), (0, 1, 0), (-1, 0, 0))),
                     ([(x1, DEPTH), (x1, 0.0)], Frame((x1, 0, 0), (0, 1, 0), (1, 0, 0)))):
        for z in belts:
            sweep(S, path, P.BELT, 'stone', z0=z)
        if strip_z:
            for u in (0.0, DEPTH - 0.5):
                box(S, Fs, u, u + 0.5, 0.0, 0.07, strip_z[0], strip_z[1], 'stone')


def downpipe(I, f, u, z1, w=0.13):
    P.tube(I, [f.F(u, w, 0.05), f.F(u, w, z1 - 0.3)], 0.055, 'iron', 8)
    lathe(I, f.F.sub(u, w, z1 - 0.32), [(0.055, 0), (0.12, 0.18), (0.14, 0.28), (0.0, 0.28)], 10, 'iron')
    P.tube(I, [f.F(u, w, z1 - 0.12), f.F(u, 0.0, z1 - 0.12)], 0.04, 'iron', 6)
    z = 1.2
    while z < z1 - 0.6:
        P.tube(I, [f.F(u, 0.0, z), f.F(u, w, z)], 0.012, 'iron', 4)
        lathe(I, f.F.sub(u, w, z - 0.04), [(0.065, 0), (0.065, 0.08)], 8, 'iron', cap=False)
        z += 2.2
    # shoe at the bottom
    P.tube(I, [f.F(u, w, 0.3), f.F(u, w + 0.12, 0.08)], 0.055, 'iron', 8)


# ======================================================================== house A
def house_a(x0, x1, rnd):
    mb = {k: MB('A_' + k) for k in KEYS}
    W, S, O, WD, G, I, IN, GR, CL = (mb[k] for k in KEYS[:2] + ('orn', 'wood', 'glass', 'iron', 'interior', 'ground', 'cloth'))
    f = mkF(x0, x1)
    L = f.L
    bw = L / 3
    bays = [(i * bw, (i + 1) * bw) for i in range(3)]
    cus = [(a + b) / 2 for a, b in bays]
    # ground floor: banded stucco, door in the middle, grilled windows either side
    ops = [op_(cu, 1.7, 0.12, 2.95) if i == 1 else op_(cu, 1.42, 0.85, 2.95) for i, cu in enumerate(cus)]
    for (u0, u1), op in zip(bays, ops):
        P.wall_cell(W, f.F, u0, u1, 0.0, 4.6, op, 'rust', room_mb=IN, depth=0.5)
    plinth(S, f.F, L, ops)
    for i, op in enumerate(ops):
        P.surround(S, f.F, op, P.ARCHIVOLT)
        keystone(O, f.F, op, 0.34, 0.5, 0.08)
        if i == 1:
            P.door_joinery(WD, G, f.F, op, rnd, open_=False)
            # stone step
            box(S, f.F, op['u0'] - 0.1, op['u1'] + 0.1, 0.0, 0.28, 0.0, 0.12, 'stone')
        else:
            P.window_joinery(WD, G, IN, f.F, op, rnd, curtain=True)
            reja(I, f.F, op)
            sweep(S, [f.xy(op['u0'] - 0.16), f.xy(op['u1'] + 0.16)], SILL, 'stone', z0=op['z0'] - 0.1)
            for su in (op['u0'] + 0.1, op['u1'] - 0.1):
                P.console(S, None, f.xy(su), (f.d.x, f.d.y), (f.n.x, f.n.y), op['z0'] - 0.1, width=0.1, depth=0.1, height=0.22)
    # GF end strips (quoins)
    for u in (0.0, L - 0.42):
        for k in range(9):
            zb = 0.6 + k * 0.46
            P.rblock(S, f.F, u + 0.02, u + 0.4, zb + 0.02, min(zb + 0.44, 4.3), 0.05, 0.02, 'rust')
    # F1 (4.6 - 8.6): continuous balcony, round-headed windows with archivolts
    sweep(S, [f.xy(0), f.xy(L)], P.BELT, 'stone', z0=4.4)
    ops1 = [op_(cu, 1.3, 4.66, 6.95) for cu in cus]
    for (u0, u1), op in zip(bays, ops1):
        P.wall_cell(W, f.F, u0, u1, 4.6, 8.6, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        P.window_joinery(WD, G, IN, f.F, op, rnd)
        keystone(O, f.F, op)
        cu = (op['u0'] + op['u1']) / 2
        for su in [x for x in (op['u0'] - 0.42, op['u1'] + 0.42) if 0.7 < x < L - 0.7]:
            orn.emit(O, f.F, orn.rosette(0.11), 'orn', su, top_of(op) - 0.3, w0=0.0, depth=0.7)
    balcony(S, I, O, f, 0.08, L - 0.08, 4.66, 0.78, 0.3, [0.45, bw, 2 * bw, L - 0.45], cw=0.26, cd=0.7, ch=0.7, leaf=True)
    for u in (2.3, 3.3, 7.6):
        plant(CL, f.F, u, 0.42, 4.66, rnd)
    # F2 (8.6 - 12.4): single balconies, triangular pediments
    sweep(S, [f.xy(0), f.xy(L)], P.BELT, 'stone', z0=8.4)
    ops2 = [op_(cu, 1.24, 8.66, 10.9, 'seg', 0.15) for cu in cus]
    for (u0, u1), op in zip(bays, ops2):
        cu = (op['u0'] + op['u1']) / 2
        P.wall_cell(W, f.F, u0, u1, 8.6, 12.4, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        P.window_joinery(WD, G, IN, f.F, op, rnd)
        hood_tri(S, O, f, op)
        balcony(S, I, O, f, cu - 0.92, cu + 0.92, 8.66, 0.52, 0.2, [cu - 0.7, cu + 0.7], cw=0.16, cd=0.42, ch=0.4)
    for z0, z1 in ((4.66, 8.4), (8.66, 12.25)):
        for u in (0.25, L - 0.25):
            P.pilaster(S, O, f.F, u, z0, z1, wd=0.46, capital=False, fluted=False)
    # crown: frieze with rosettes, cornice, dentils, balustrade
    P.quad(W, f.F, 0, L, 12.4, 13.5, 'wall')
    for cu in cus:
        orn.emit(O, f.F, orn.swag_panel(1.4, 0.3), 'orn', cu, 12.5, w0=0.0, depth=0.8)
    for u in (0.25, L - 0.25, bw, 2 * bw):
        orn.emit(O, f.F, orn.rosette(0.13), 'orn', u, 12.5, w0=0.0, depth=0.8)
    dentils(S, f, 13.1, 13.18, 0.2)
    rz = 12.82 + 0.66
    o = 0.14
    P.baluster_run(S, [f.xy(-o, o), f.xy(L + o, o)], rz, 0.95, 'stone', posts=[bw + o, 2 * bw + o], post_w=0.4)
    crown_all_round(S, x0, x1, CORN_M, 12.82, rz, 0.95, o, 0.4, frieze_z=12.4, dent=(13.1, 13.18, 0.2, 0.12),
                    belts=(4.4, 8.4), strip_z=(4.66, 12.4))
    mass(W, S, x0, x1, rz, rz)
    downpipe(I, f, L - 0.05, rz)
    return mb, f, rz + 0.95


# ======================================================================== house B
def house_b(x0, x1, rnd):
    mb = {k: MB('B_' + k) for k in KEYS}
    W, S, O, WD, G, I, IN, GR, CL = (mb[k] for k in KEYS[:2] + ('orn', 'wood', 'glass', 'iron', 'interior', 'ground', 'cloth'))
    f = mkF(x0, x1)
    L = f.L
    bw = L / 3
    bays = [(i * bw, (i + 1) * bw) for i in range(3)]
    cus = [(a + b) / 2 for a, b in bays]
    pils = [0.27, bw, 2 * bw, L - 0.27]
    pils0 = [0.2, bw, 2 * bw, L - 0.2]
    # ground floor: three arched shop fronts with painted sign tympana
    ops = [op_(cu, 2.1, 0.12, 3.2) for cu in cus]
    for (u0, u1), op in zip(bays, ops):
        P.wall_cell(W, f.F, u0, u1, 0.0, 5.0, op, 'rust', room_mb=IN, depth=0.5)
    plinth(S, f.F, L, ops)
    for i, op in enumerate(ops):
        cu = (op['u0'] + op['u1']) / 2
        R = (op['u1'] - op['u0']) / 2
        P.surround(S, f.F, op, P.ARCHIVOLT)
        keystone(O, f.F, op, 0.36, 0.52, 0.08)
        flat = dict(op, kind='flat')
        P.door_joinery(WD, G, f.F, flat, rnd, open_=(i != 2))
        # sign board filling the arch head
        n = 24
        pts = [(cu + (R - 0.02) * math.cos(math.pi * k / n), op['zs'] + 0.06 + (R - 0.02) * math.sin(math.pi * k / n)) for k in range(n + 1)]
        WD.add([f.F(u, -0.2, z) for u, z in pts], [tuple(range(len(pts)))], 'sign2' if i == 1 else 'sign')
        rr = R - 0.12
        arc = [(cu + rr * math.cos(math.pi * k / n), op['zs'] + 0.06 + rr * math.sin(math.pi * k / n)) for k in range(n + 1)]
        for k in range(n):
            P.bar(WD, f.F, arc[k], arc[k + 1], 0.035, -0.2, -0.185, 'stone')
        # painted "lettering" band: a row of small raised strokes, reads as a name from the street
        for k in range(11):
            uu = cu - 0.62 + k * 0.124
            hgt = 0.16 if k % 4 else 0.2
            box(WD, f.F, uu - 0.025, uu + 0.025, -0.2, -0.188, op['zs'] + 0.38, op['zs'] + 0.38 + hgt, 'stone')
        # impost blocks
        for uu0, uu1 in ((op['u0'] - 0.2, op['u0']), (op['u1'], op['u1'] + 0.2)):
            box(S, f.F, uu0, uu1, 0, 0.07, op['zs'] - 0.14, op['zs'], 'stone')
    for u in pils0:
        P.pilaster(S, O, f.F, u, 0.6, 4.75, wd=0.38, capital=False, fluted=False)
    # F1 (5.0 - 9.8): tall windows with mediopunto fanlights over a continuous balcony
    sweep(S, [f.xy(0), f.xy(L)], P.BELT, 'stone', z0=4.8)
    ops1 = [op_(cu, 1.5, 5.06, 8.05) for cu in cus]
    for (u0, u1), op in zip(bays, ops1):
        P.wall_cell(W, f.F, u0, u1, 5.0, 9.8, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        P.window_joinery(WD, G, IN, f.F, op, rnd)
        keystone(O, f.F, op)
        cu = (op['u0'] + op['u1']) / 2
        orn.emit(O, f.F, orn.cartouche(1.5, 0.52, crest=False), 'orn', cu, top_of(op) + 0.12, w0=0.0, depth=1.6)
    for u in pils:
        P.pilaster(S, O, f.F, u, 5.06, 9.75, wd=0.5, capital=True, cap_h=0.52, fluted=True)
    balcony(S, I, O, f, 0.08, L - 0.08, 5.06, 0.85, 0.28, pils, cw=0.26, cd=0.75, ch=0.72, leaf=True)
    plant(CL, f.F, 2.55, 0.45, 5.06, rnd, big=1.2)
    plant(CL, f.F, 6.0, 0.6, 5.06, rnd, big=0.7, hang=True)
    # crown: rinceau frieze, cornice, dentils, balustrade with a crest over the middle bay
    P.quad(W, f.F, 0, L, 9.8, 11.0, 'wall')
    rinceaux(O, f, pils, 9.82, 0.38, rnd)
    dentils(S, f, 10.53, 10.61, 0.2)
    rz = 10.25 + 0.66
    o = 0.14
    P.baluster_run(S, [f.xy(-o, o), f.xy(L + o, o)], rz, 0.95, 'stone', posts=[bw + o, 2 * bw + o], post_w=0.42)
    crown_all_round(S, x0, x1, CORN_M, 10.25, rz, 0.95, o, 0.42, frieze_z=9.8, dent=(10.53, 10.61, 0.2, 0.12),
                    belts=(4.8,), strip_z=(5.06, 9.8))
    # crest: segmental pediment on the rail, cartouche, finial
    cu = L / 2
    zb = rz + 0.95 + 0.03
    a, b = bw + 0.25, 2 * bw - 0.25
    pts = [(a + (b - a) * k / 20, zb + 0.6 * math.sin(math.pi * k / 20)) for k in range(21)]
    prism(S, f.F, [(a, zb), (b, zb)] + pts[::-1], -0.05, 0.16, 'wall')
    for k in range(20):
        P.bar(S, f.F, pts[k], pts[k + 1], 0.1, -0.05, 0.22, 'stone')
    orn.emit(O, f.F, orn.cartouche(1.6, 0.55, crest=False), 'orn', cu, zb - 0.02, w0=0.16, depth=1.3)
    lathe(S, f.F.sub(cu, 0.06, zb + 0.62), P.FINIAL, 16, 'orn', scale=0.4)
    mass(W, S, x0, x1, rz, rz)
    return mb, f, rz + 0.95


# ======================================================================== house C
def house_c(x0, x1, rnd):
    mb = {k: MB('C_' + k) for k in KEYS}
    W, S, O, WD, G, I, IN, GR, CL = (mb[k] for k in KEYS[:2] + ('orn', 'wood', 'glass', 'iron', 'interior', 'ground', 'cloth'))
    f = mkF(x0, x1)
    L = f.L
    bw = L / 3
    bays = [(i * bw, (i + 1) * bw) for i in range(3)]
    cus = [(a + b) / 2 for a, b in bays]
    pils = [0.35, bw, 2 * bw, L - 0.35]
    AD = 4.0          # arcade depth (to the recessed shop wall)
    SC = 0.6          # thickness of the arcade screen
    CZ = 5.0          # arcade ceiling
    # ---- arcade screen: three round arches on rusticated piers
    ops = [op_(cu, 2.7, 0.0, 3.05) for cu in cus]
    for (u0, u1), op in zip(bays, ops):
        P.wall_cell(W, f.F, u0, u1, 0.0, 5.2, op, 'rust', depth=SC, room=False)
    Fb = Frame(f.F(L, -SC, 0), -f.F.X, -f.F.N)
    for (u0, u1), op in zip(bays, ops):
        ob = dict(op, u0=L - op['u1'], u1=L - op['u0'])
        holed(W, Fb, L - u1, L - u0, 0.0, CZ, ob, 'rust')
    for i, op in enumerate(ops):
        cu = (op['u0'] + op['u1']) / 2
        R0, zs = 1.35, op['zs']
        nv = 13
        for k in range(nv):
            a0, a1 = math.pi * k / nv, math.pi * (k + 1) / nv
            r1 = R0 + (0.5 if k == nv // 2 else 0.38)
            pts = [(cu + math.cos(a) * r, zs + math.sin(a) * r) for a, r in ((a0 + 0.012, R0), (a1 - 0.012, R0), (a1 - 0.012, r1), (a0 + 0.012, r1))]
            prism(S, f.F, pts, 0.0, 0.06 if k != nv // 2 else 0.13, 'rust')
        if i == 1:
            orn.emit(O, f.F, orn.mascaron(0.56, 0.5), 'orn', cu, zs + R0 + 0.04, w0=0.13, depth=1.5)
        else:
            orn.emit(O, f.F, orn.keystone(0.34, 0.48), 'orn', cu, zs + R0 + 0.04, w0=0.06, depth=1.1)
        # impost mouldings on the pier faces and returning into the arch
        for uu0, uu1 in ((op['u0'] - 0.45, op['u0']), (op['u1'], op['u1'] + 0.45)):
            box(S, f.F, max(uu0, 0.0), min(uu1, L), 0.0, 0.08, zs - 0.18, zs, 'stone')
            box(S, f.F, max(uu0, 0.0) - 0.0, min(uu1, L), -0.04, 0.1, zs - 0.05, zs, 'stone')
    # rusticated pier blocks below the springing, pier plinths
    piers = [(0.0, ops[0]['u0'])] + [(ops[i]['u1'], ops[i + 1]['u0']) for i in range(2)] + [(ops[2]['u1'], L)]
    for a, b in piers:
        box(S, f.F, a + 0.0, b - 0.0, 0.0, 0.1, 0.0, 0.55, 'stone')
        box(S, f.F, a - 0.0, b + 0.0, 0.0, 0.07, 0.55, 0.62, 'stone')
        for k in range(6):
            zb = 0.62 + k * 0.44
            zt = min(zb + 0.42, 3.05 - 0.2)
            if zt - zb > 0.15:
                P.rblock(S, f.F, a + 0.02, b - 0.02, zb + 0.02, zt, 0.05, 0.02, 'rust')
        # pier plinths also on the arcade side
        box(S, f.F, a + 0.0, b - 0.0, -SC - 0.08, -SC, 0.0, 0.55, 'stone')
    # ---- inside the portal: beamed ceiling, cement tiles, end walls, recessed shop wall
    W.add([f.F(0, -SC, CZ), f.F(L, -SC, CZ), f.F(L, -AD, CZ), f.F(0, -AD, CZ)], [(0, 1, 2, 3)], 'reveal')
    box(WD, f.F, 0.0, L, -SC - 0.25, -SC, CZ - 0.3, CZ, 'wood2')
    u = 0.3
    while u < L - 0.2:
        box(WD, f.F, u - 0.06, u + 0.06, -AD, -SC - 0.25, CZ - 0.19, CZ, 'wood2')
        u += 0.55
    if TILE_QUADS:   # game export: the cement tiles as coloured 20 cm quads (no procedural shader there)
        nu, nw = int(round(L / 0.2)), int(round(AD / 0.2))
        for i in range(nu):
            for j in range(nw):
                k = 'ctile_c' if (i % 4 == 1 and j % 4 == 1) or (i % 4 == 3 and j % 4 == 3) else ('ctile_a' if (i + j) % 2 else 'ctile_b')
                u0, u1, w0, w1 = L * i / nu, L * (i + 1) / nu, -AD * j / nw, -AD * (j + 1) / nw
                GR.add([f.F(u0, w0, 0.004), f.F(u1, w0, 0.004), f.F(u1, w1, 0.004), f.F(u0, w1, 0.004)], [(0, 1, 2, 3)], k)
    else:
        GR.add([f.F(0, 0.0, 0.004), f.F(L, 0.0, 0.004), f.F(L, -AD, 0.004), f.F(0, -AD, 0.004)], [(0, 1, 2, 3)], 'ctile')
    for uu in (0.0, L):
        W.add([f.F(uu, -SC, 0), f.F(uu, -AD, 0), f.F(uu, -AD, CZ), f.F(uu, -SC, CZ)], [(0, 1, 2, 3)], 'wall')
    Fr = Frame(f.F(0, -AD, 0), f.F.X, f.F.N)
    opr = [op_(cu, 1.9, 0.1, 2.85) for cu in cus]
    for i, ((u0, u1), op) in enumerate(zip(bays, opr)):
        P.wall_cell(W, Fr, u0, u1, 0.0, CZ, op, 'wall', room_mb=IN, depth=0.4)
        P.surround(S, Fr, op, P.ARCHITRAVE)
        P.door_joinery(WD, G, Fr, op, rnd, open_=(i == 1))
        cu = (op['u0'] + op['u1']) / 2
        # painted shop sign board above the door
        box(WD, Fr, cu - 1.0, cu + 1.0, 0.0, 0.05, 4.0, 4.5, 'sign' if i != 1 else 'sign2')
        P.bar(WD, Fr, (cu - 1.0, 4.0), (cu + 1.0, 4.0), 0.04, 0.0, 0.07, 'stone')
        P.bar(WD, Fr, (cu - 1.0, 4.5), (cu + 1.0, 4.5), 0.04, 0.0, 0.07, 'stone')
        for k in range(9):
            uu = cu - 0.6 + k * 0.15
            box(WD, Fr, uu - 0.03, uu + 0.03, 0.05, 0.06, 4.13, 4.13 + (0.22 if k % 3 else 0.26), 'stone')
        # hanging iron lantern in the middle of the bay
        Fl = Frame(f.F(cu, -(SC + AD) / 2, 0), (1, 0, 0), (0, 1, 0))
        P.tube(I, [Fl(0, 0, CZ - 0.19), Fl(0, 0, 4.25)], 0.012, 'iron', 4)
        lathe(I, Fl, [(0.0, 4.25), (0.18, 4.17), (0.2, 4.12), (0.0, 4.12)], 12, 'iron')
        lathe(G, Fl, [(0.16, 4.12), (0.13, 3.82), (0.06, 3.76), (0.0, 3.76)], 12, 'lampglass')
        lathe(I, Fl, [(0.07, 3.78), (0.06, 3.72), (0.02, 3.66), (0.0, 3.64)], 8, 'iron')
    plinth(S, Fr, L, opr)
    # ---- F1 (5.2 - 9.2): continuous balcony, segmental pediments
    sweep(S, [f.xy(0), f.xy(L)], P.BELT, 'stone', z0=5.0)
    ops1 = [op_(cu, 1.5, 5.26, 7.95, 'seg', 0.22) for cu in cus]
    for (u0, u1), op in zip(bays, ops1):
        P.wall_cell(W, f.F, u0, u1, 5.2, 9.2, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        P.window_joinery(WD, G, IN, f.F, op, rnd)
        hood_seg(S, O, f, op)
    for u in pils:
        P.pilaster(S, O, f.F, u, 5.26, 9.0, wd=0.48, capital=True, cap_h=0.5, fluted=True)
    balcony(S, I, O, f, 0.08, L - 0.08, 5.26, 0.9, 0.3, pils, cw=0.28, cd=0.8, ch=0.75, leaf=True)
    # ---- F2 (9.2 - 12.9): continuous balcony, round windows, laundry
    sweep(S, [f.xy(0), f.xy(L)], P.BELT, 'stone', z0=9.0)
    ops2 = [op_(cu, 1.4, 9.26, 11.55) for cu in cus]
    for (u0, u1), op in zip(bays, ops2):
        P.wall_cell(W, f.F, u0, u1, 9.2, 12.9, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        P.window_joinery(WD, G, IN, f.F, op, rnd)
        keystone(O, f.F, op)
    for u in pils:
        P.pilaster(S, O, f.F, u, 9.26, 12.7, wd=0.46, capital=False, fluted=False)
    balcony(S, I, O, f, 0.08, L - 0.08, 9.26, 0.72, 0.24, pils, cw=0.2, cd=0.6, ch=0.5)
    laundry(CL, I, f, 0.4, L - 0.4, 9.26, 0.72, rnd)
    for u in (0.75, 4.3, 9.9):
        plant(CL, f.F, u, 0.45, 5.26, rnd)
    plant(CL, f.F, 5.4, 0.3, 12.96, rnd, big=0.8, hang=True)
    # ---- F3 (12.9 - 16.4): single balconies (bowed in the middle), cornice hoods with swags
    sweep(S, [f.xy(0), f.xy(L)], P.BELT, 'stone', z0=12.7)
    ops3 = [op_(cu, 1.3, 12.96, 15.2, 'seg', 0.18) for cu in cus]
    for i, ((u0, u1), op) in enumerate(zip(bays, ops3)):
        cu = (op['u0'] + op['u1']) / 2
        P.wall_cell(W, f.F, u0, u1, 12.9, 16.4, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        P.window_joinery(WD, G, IN, f.F, op, rnd)
        hu0, hu1, zt = hood_cornice(S, f, op)
        orn.emit(O, f.F, orn.swag_panel(1.1, 0.26), 'orn', cu, top_of(op) + 0.02, w0=0.0, depth=0.8)
        balcony(S, I, O, f, cu - 1.0, cu + 1.0, 12.96, 0.5, 0.2, [cu - 0.75, cu + 0.75], cw=0.16, cd=0.42, ch=0.4,
                bulge_=0.3 if i == 1 else 0.0)
    for u in pils:
        P.pilaster(S, O, f.F, u, 12.96, 16.35, wd=0.44, capital=True, cap_h=0.42, fluted=False)
    # ---- crown: rinceau frieze, big cornice with modillions, balustrade, attic with cartouche
    TOP = 16.4
    P.quad(W, f.F, 0, L, TOP, TOP + 1.5, 'wall')
    rinceaux(O, f, pils, TOP + 0.03, 0.4, rnd)
    dentils(S, f, TOP + 0.4 + 0.9, TOP + 0.4 + 1.0, 0.3, step=0.115)
    uu = 0.31
    while uu < L - 0.2:
        P.console(S, None, f.xy(uu, 0.33), (f.d.x, f.d.y), (f.n.x, f.n.y), TOP + 0.4 + 1.08, width=0.14, depth=0.5, height=0.2)
        uu += 0.62
    rz = TOP + 0.4 + 1.46
    a, b = bw - 0.15, 2 * bw + 0.15
    o = 0.18
    P.baluster_run(S, [f.xy(-o, o), f.xy(a, o)], rz, 1.0, 'stone', posts=[], post_w=0.42)
    P.baluster_run(S, [f.xy(b, o), f.xy(L + o, o)], rz, 1.0, 'stone', posts=[], post_w=0.42)
    crown_all_round(S, x0, x1, P.CROWN, TOP + 0.4, rz, 1.0, o, 0.42, frieze_z=TOP,
                    dent=(TOP + 1.3, TOP + 1.4, 0.3, 0.115), modillions=(TOP + 0.4 + 1.08, 0.62),
                    belts=(5.0, 9.0, 12.7), strip_z=(5.26, TOP))
    # carved vine frieze on both side walls too
    for xs, X, N in ((x0, (0, 1, 0), (-1, 0, 0)), (x1, (0, -1, 0), (1, 0, 0))):
        Fs = Frame((xs, 0 if X[1] > 0 else DEPTH, 0), X, N)
        hm = orn.rinceau(DEPTH - 1.3, 0.4, 0.012, period=0.6, phase=rnd.random() * 6)
        orn.emit(O, Fs, hm, 'orn', DEPTH / 2, TOP + 0.03, w0=0.02, depth=0.5)
    # attic over the middle bay
    box(S, f.F, a - 0.05, b + 0.05, -0.2, 0.36, rz, rz + 0.18, 'stone')
    box(S, f.F, a, b, -0.2, 0.26, rz + 0.18, rz + 1.25, 'wall')
    for su in (a + 0.18, b - 0.18):
        box(S, f.F, su - 0.2, su + 0.2, 0.26, 0.34, rz + 0.18, rz + 1.25, 'stone')
    sweep(S, [f.xy(a - 0.05), f.xy(b + 0.05)], [(0, 0), (0.08, 0), (0.08, 0.06), (0.14, 0.12), (0.14, 0.2), (0, 0.2)], 'stone', z0=rz + 1.25, wofs=0.3)
    cu = L / 2
    orn.emit(O, f.F, orn.cartouche(2.0, 0.95, crest=False), 'orn', cu, rz + 0.22, w0=0.26, depth=1.6)
    zb = rz + 1.45
    pts = [(a + 0.1 + (b - a - 0.2) * k / 20, zb + 0.75 * math.sin(math.pi * k / 20)) for k in range(21)]
    prism(S, f.F, [(a + 0.1, zb), (b - 0.1, zb)] + pts[::-1], -0.1, 0.24, 'wall')
    for k in range(20):
        P.bar(S, f.F, pts[k], pts[k + 1], 0.12, -0.1, 0.32, 'stone')
    hm = orn.HM(1.0, 0.5, 0.01)
    hm.shell(0, 0.0, 0.46, flutes=11, k=0.7)
    hm.blur(1)
    orn.emit(O, f.F, hm, 'orn', cu, zb + 0.02, w0=0.24, depth=0.8)
    lathe(S, f.F.sub(cu, 0.1, zb + 0.8), P.FINIAL, 18, 'orn', scale=0.55)
    for su in (a + 0.1, b - 0.1):
        lathe(S, f.F.sub(su, 0.1, zb), P.URN, 14, 'orn', scale=0.8)
    mass(W, S, x0, x1, rz, rz)
    downpipe(I, f, 0.05, rz)
    return mb, f, rz + 1.0


def laundry(CL, I, f, a, b, z, proj, rnd):
    """Washing hung over the balcony rail, plus a line strung between two windows."""
    cols = ['cloth_w', 'cloth_w', 'cloth_r', 'cloth_b', 'cloth_y', 'cloth_p', 'cloth_g']
    wr = proj - 0.06
    zr = z + 1.0
    u = a
    while u < b - 0.4:
        wd = rnd.uniform(0.35, 0.85)
        if rnd.random() < 0.55 and u + wd < b:
            drop = rnd.uniform(0.35, 0.8)
            mat = rnd.choice(cols)
            nu, nz = 6, 5
            ph = rnd.random() * 6
            pts = []
            # front drop (street side) and short back drop over the rail
            for j in range(nz + 1):
                t = j / nz
                for i in range(nu + 1):
                    s = i / nu
                    wav = 0.025 * math.sin(s * 9 + ph) * t
                    pts.append(f.F(u + wd * s, wr + 0.05 + wav + 0.03 * t, zr + 0.03 - drop * t))
            faces = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i)
                     for j in range(nz) for i in range(nu)]
            CL.add(pts, faces, mat)
            back = [f.F(u + wd * s, wr - 0.04, zr + 0.03 - 0.25 * t) for t in (0, 1) for s in (0, 1)]
            CL.add(back, [(0, 1, 3, 2)], mat)
            top = [f.F(u + wd * s, w_, zr + 0.035) for w_ in (wr - 0.04, wr + 0.05) for s in (0, 1)]
            CL.add(top, [(0, 1, 3, 2)], mat)
        u += wd + rnd.uniform(0.08, 0.6)
    # a washing line across the balcony at head height with a few pieces
    la, lb = a + 0.6, b - 0.6
    line = [f.F(la + (lb - la) * k / 30, proj * 0.45, z + 2.15 - 0.12 * math.sin(math.pi * k / 30)) for k in range(31)]
    P.tube(I, line, 0.004, 'iron', 3, caps=False)
    for k in range(3, 28, 4):
        if rnd.random() < 0.6:
            continue
        t = k / 30
        uu = la + (lb - la) * t
        zz = z + 2.15 - 0.12 * math.sin(math.pi * t)
        wd = rnd.uniform(0.25, 0.5)
        dr = rnd.uniform(0.3, 0.6)
        mat = rnd.choice(cols)
        pts = [f.F(uu + wd * s, proj * 0.45 + 0.02 * math.sin(s * 7 + k) * tt, zz - dr * tt) for tt in (0, 0.5, 1) for s in (0, 0.5, 1)]
        CL.add(pts, [(0, 1, 4, 3), (1, 2, 5, 4), (3, 4, 7, 6), (4, 5, 8, 7)], mat)


def plant(CL, F, u, w, z, rnd, big=1.0, hang=False):
    """Potted plant on a balcony: terracotta pot and a clump of leaf cards (or a trailing one)."""
    s = big * rnd.uniform(0.8, 1.15)
    lathe(CL, F.sub(u, w, z), [(0, 0), (0.1, 0), (0.12, 0.02), (0.15, 0.26), (0.17, 0.27), (0.17, 0.31), (0.0, 0.31)], 12, 'terracotta', scale=s)
    c = F(u, w, z + 0.3 * s)
    for k in range((70 if not hang else 50) // (5 if P.LOD["far"] else 1)):
        a = rnd.random() * 6.283
        r = rnd.random() ** 0.6 * 0.28 * s
        h = rnd.uniform(0.0, 0.5) * s if not hang else -rnd.uniform(0.0, 0.9) * s
        p = c + V((math.cos(a) * r, math.sin(a) * r, h))
        if hang:
            p = c + V((math.cos(a) * r * 0.6, math.sin(a) * r * 0.6, h)) + F.N * 0.15
        d = V((math.cos(a + rnd.uniform(-0.6, 0.6)), math.sin(a + rnd.uniform(-0.6, 0.6)), rnd.uniform(-0.2, 0.9)))
        d.normalize()
        sd = d.cross(V((0, 0, 1)))
        if sd.length < 1e-3:
            sd = V((1, 0, 0))
        sd.normalize()
        ln, wd = rnd.uniform(0.1, 0.2) * s, rnd.uniform(0.035, 0.06) * s
        q = [p, p + d * ln * 0.5 + sd * wd, p + d * ln, p + d * ln * 0.5 - sd * wd]
        CL.add(q, [(0, 1, 2, 3)], 'leafg' if k % 3 else 'leafg2')


def wires(I, x0, x1):
    """Overhead cables along the fronts (telephone/electric), sagging between brackets."""
    xs = [x0 + 0.6, 7.0, 14.2, 21.0, 27.8, x1 - 0.3]
    for zz, ww in ((4.2, 0.28), (4.05, 0.36)):
        for xa, xb in zip(xs[:-1], xs[1:]):
            pts = [(xa + (xb - xa) * k / 16, -ww, zz - 0.16 * math.sin(math.pi * k / 16)) for k in range(17)]
            P.tube(I, pts, 0.007, 'iron', 4, caps=False)
    for x in xs:
        P.tube(I, [(x, 0.0, 4.25), (x, -0.4, 4.25)], 0.014, 'iron', 4)
        for ww, zz in ((0.28, 4.2), (0.36, 4.05)):
            P.tube(I, [(x, -ww, zz + 0.05), (x, -ww, 4.25)], 0.008, 'iron', 4)
            lathe(I, Frame((x, -ww, 0), (1, 0, 0), (0, 1, 0)), [(0.0, zz - 0.01), (0.025, zz), (0.03, zz + 0.04), (0.0, zz + 0.06)], 8, 'insul')


def build(seed=11):
    rnd = random.Random(seed)
    out = []
    fns = {'A': house_a, 'B': house_b, 'C': house_c}
    for h, x0, x1 in ROW:
        P.ROOM_U = (0.12, x1 - x0 - 0.12)   # rooms stay inside the house's own walls
        mb, f, top = fns[h](x0, x1, rnd)
        P.ROOM_U = None
        out.append((h, mb, top))
    ex = MB('row_iron')
    wires(ex, ROW[0][1], ROW[-1][2])
    return out, ex
