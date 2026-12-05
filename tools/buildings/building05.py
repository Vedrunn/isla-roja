# Building 05 "La Celeste": a 4½-storey Centro Habana palace after the user's photo
# (they called it "Building 04"; building04 is already El Malecón in the game).
# Cream walls with celeste (pale blue) trim and white carvings. Ground floor: a portal
# of five round arches on piers with ribbed pilasters standing on oxblood pedestals,
# cartouche keystones, beaded archivolts; behind it a cream wall with doors and grilled
# windows, beamed ceiling, cement tiles, lanterns. Then a triglyph frieze and cornice,
# three floors of tall louvred French doors (pointed pediments with shells, then
# segmental hoods, then cornice hoods with swags) between ribbed pilasters, iron
# balconies, a big modillion cornice over a blue frieze, a half-storey attic with
# small shuttered windows, and a balustraded parapet with a central crest.
# Street along x, front on y = 0 facing -y, the house extends to +y.
import math, random
from geo import V, MB, Frame, box, prism, lathe, sweep, arch_outline, arch_top, offset_outline, ring
import parts as P
import ornament as orn
import building02 as B2

KEYS = ('walls', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior', 'ground', 'cloth', 'roof')
NBAY = 5
BW = 4.4
L = NBAY * BW            # 22 m frontage
DEPTH = 16.0
SC, AD, CZ = 0.7, 3.8, 5.45          # arcade screen thickness, depth to the back wall, ceiling
ARCH_W, ARCH_ZS = 2.9, 3.7           # portal arches (top at 5.15)
GF_TOP = 6.8
FLOORS = [(6.8, 11.4), (11.4, 15.6), (15.6, 19.5)]
ENT = 19.5                           # main entablature
CORN_Z = 20.3
BIG_CORN = [(w * 1.3, z * 1.3) for w, z in B2.CORN_M]          # 0.86 high, 0.78 out
ATT0 = CORN_Z + 0.858                                          # attic (the half storey)
ATT1 = 23.2
ATT_CORN = [(w * 0.55, z * 0.55) for w, z in B2.CORN_M]       # 0.36 high
RZ = ATT1 + 0.363                                              # roof / parapet base

GFC = P.prof((0, 0), (0.05, 0), (0.05, 0.06), P.quarter((0.05, 0.06), (0.2, 0.2), 4, False), (0.22, 0.2),
             (0.22, 0.26), (0.46, 0.28), (0.46, 0.4), (0.49, 0.42), (0.49, 0.5), (0, 0.5))
ARCH_M = [(0, 0), (0.05, 0), (0.05, 0.07), (0.08, 0.09), (0.08, 0.15), (0, 0.15)]
BEAD = [(0.19, 0.0), (0.19, 0.025), (0.205, 0.04), (0.225, 0.04), (0.24, 0.025), (0.24, 0.0)]
PARAPET = [(-0.25, 0), (0, 0), (0, 0.92), (0.05, 0.95), (0.05, 1.06), (-0.3, 1.06), (-0.3, 0.95), (-0.25, 0.92), (-0.25, 0)]

op_ = B2.op_
top_of = B2.top_of


# ------------------------------------------------------------------ parts
def rib_pilaster(S, O, F, u, z0, z1, wd=0.62, proj=0.12, cap_h=0.5, capital=True, step=0.078):
    """Celeste pilaster with white ribs (the photo's striped pilasters), Corinthian-ish capital."""
    hw = wd / 2
    box(S, F, u - hw - 0.06, u + hw + 0.06, 0, proj + 0.06, z0, z0 + 0.14, 'stone')
    box(S, F, u - hw - 0.03, u + hw + 0.03, 0, proj + 0.03, z0 + 0.14, z0 + 0.22, 'orn')
    top = z1 - (cap_h if capital else 0.14)
    box(S, F, u - hw, u + hw, 0, proj, z0 + 0.22, top, 'stone')
    if not P.LOD['far']:
        n = max(3, int(round((wd - 0.12) / step)))
        for i in range(n):
            uu = u - hw + 0.06 + (wd - 0.12) * (i + 0.5) / n
            box(S, F, uu - 0.012, uu + 0.012, proj, proj + 0.016, z0 + 0.36, top - 0.14, 'orn')
        for zz in (z0 + 0.3, top - 0.08):
            box(S, F, u - hw + 0.04, u + hw - 0.04, proj, proj + 0.016, zz - 0.018, zz + 0.018, 'orn')
    if capital:
        box(S, F, u - hw, u + hw, 0, proj, top, z1 - 0.1, 'stone')
        orn.emit(O, F, orn.capital(wd + 0.06, cap_h - 0.1, 0.01), 'orn', u, top, w0=proj, depth=1.0)
        box(S, F, u - hw - 0.07, u + hw + 0.07, 0, proj + 0.07, z1 - 0.1, z1, 'stone')
    else:
        box(S, F, u - hw - 0.04, u + hw + 0.04, 0, proj + 0.04, top, top + 0.06, 'orn')
        box(S, F, u - hw - 0.06, u + hw + 0.06, 0, proj + 0.06, top + 0.06, z1, 'stone')


def grille(I, F, u0, u1, z0, z1, w, step=0.11, band=True):
    """Iron reja: frame, square bars, rails and a band of rings."""
    n = max(2, int(round((u1 - u0) / step)))
    P.tube(I, [F(u0, w, z0), F(u1, w, z0), F(u1, w, z1), F(u0, w, z1), F(u0, w, z0)], 0.016, 'iron', 4, caps=False)
    for k in range(1, n):
        u = u0 + (u1 - u0) * k / n
        P.tube(I, [F(u, w, z0), F(u, w, z1)], 0.0105, 'iron', 4)
    rails = [z0 + 0.12, z1 - 0.1]
    if band:
        zb0 = z0 + (z1 - z0) * 0.68
        zb1 = zb0 + 0.2
        rails += [zb0, zb1]
        r = min(0.06, (u1 - u0) / n * 0.46)
        for k in range(n):
            uc = u0 + (u1 - u0) * (k + 0.5) / n
            circ = [F(uc + r * math.cos(2 * math.pi * j / 12), w, (zb0 + zb1) / 2 + r * math.sin(2 * math.pi * j / 12)) for j in range(13)]
            P.tube(I, circ, 0.006, 'iron', 3, caps=False)
    for z in rails:
        P.tube(I, [F(u0, w, z), F(u1, w, z)], 0.012, 'iron', 4)
    # spear tips on top for the street windows
    return n


def tall_door(WD, G, IN, I, F, op, rnd, mode, transom=0.62):
    """Tall flat-headed French door: frame, transom (coloured glass or fixed louvres),
    two persiana leaves; modes closed / half / open / reja (open leaves behind an iron gate)."""
    u0, u1, z0, zt = op['u0'], op['u1'], op['z0'], op['zs']
    ol = arch_outline(u0, u1, z0, zt, 'flat')
    fw = 0.08
    ring(WD, F, ol, offset_outline(ol, -fw), -0.25, -0.14, 'wood')
    a, b = u0 + fw, u1 - fw
    tz = zt - transom if transom else zt - fw
    if transom:
        box(WD, F, a, b, -0.24, -0.15, tz - 0.05, tz + 0.04, 'wood')
        if rnd.random() < 0.6:
            cols = rnd.sample(['sg_blue', 'sg_amber', 'sg_red', 'sg_green'], 2)
            n = 3
            for i in range(n):
                ua, ub = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
                G.add([F(ua, -0.19, tz + 0.04), F(ub, -0.19, tz + 0.04), F(ub, -0.19, zt - fw), F(ua, -0.19, zt - fw)],
                      [(0, 1, 2, 3)], 'sg_clear' if i == 1 else cols[i // 2])
                if i:
                    P.bar(WD, F, (ua, tz + 0.04), (ua, zt - fw), 0.035, -0.21, -0.17, 'wood')
            P.bar(WD, F, (a, (tz + zt) / 2), (b, (tz + zt) / 2), 0.03, -0.21, -0.17, 'wood')
        else:
            k = max(3, int((zt - fw - tz - 0.04) / 0.065))
            tl = math.radians(35)
            for i in range(k):
                zc = tz + 0.04 + (i + 0.5) * (zt - fw - tz - 0.04) / k
                pts = [F(u, -0.19 + hd * math.cos(tl), zc + hd * math.sin(tl) + ht) for hd in (-0.03, 0.03) for ht in (-0.006, 0.006) for u in (a, b)]
                WD.add(pts, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6)], 'wood')
    lz0 = z0 + 0.03
    lh = (tz - 0.05 if transom else zt - fw) - lz0
    lw = (b - a) / 2
    if mode == 'closed':
        a0 = a1 = 0.0
    elif mode == 'half':
        a0, a1 = 0.0, math.radians(rnd.uniform(80, 105))
    else:
        a0, a1 = math.radians(rnd.uniform(85, 105)), math.radians(rnd.uniform(80, 100))
    P.louvre_leaf(WD, F, a, lz0, lw, lh, +1, a0)
    P.louvre_leaf(WD, F, b, lz0, lw, lh, -1, a1)
    if a0 > 0 or a1 > 0:
        cz0, cz1 = lz0 + 0.1, lz0 + lh - 0.05
        pts = []
        n = 14
        for i in range(n + 1):
            u = a + (b - a) * i / n
            pts.append((u, -0.6 - 0.05 * math.sin(i * 1.3 + rnd.random())))
        Pp = [F(u, w, z) for z in (cz0, cz1) for u, w in pts]
        IN.add(Pp, [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)], 'curtain')
    if mode == 'reja':
        grille(I, F, a + 0.02, b - 0.02, lz0, lz0 + lh, -0.08)


def pediment_pointed(S, O, W, f, op, rise=0.5, finial=True):
    """The photo's window head: cornice hood on consoles, a pointed gable with convex
    sides, cream tympanum with a white shell and leaves, celeste rakes, a small finial."""
    hu0, hu1, zb = B2.hood_cornice(S, f, op, ext=0.28)
    cu = (op['u0'] + op['u1']) / 2
    a, b = hu0 + 0.05, hu1 - 0.05
    half = (b - a) / 2
    N = 12
    zf = lambda t: zb + rise * (1 - (1 - t) ** 1.6)
    right = [(b - half * (k / N), zf(k / N)) for k in range(N + 1)]
    left = [(a + half * (k / N), zf(k / N)) for k in range(N)]
    outline = [(a, zb)] + right + left[::-1][:-1]
    prism(W, f.F, outline, 0.0, 0.14, 'wall')
    for side in (right, left + [right[-1]]):
        for p, q in zip(side[:-1], side[1:]):
            P.bar(S, f.F, p, q, 0.09, 0.0, 0.22, 'stone')
            P.bar(S, f.F, (p[0], p[1] + 0.055), (q[0], q[1] + 0.055), 0.035, 0.0, 0.25, 'orn')
    hm = orn.HM(min(0.9, half * 1.3), rise * 0.78, 0.01)
    hm.shell(0, 0.0, rise * 0.55, flutes=11, k=0.75)
    for sgn in (-1, 1):
        hm.leaf(sgn * rise * 0.5, 0.02, math.pi / 2 - sgn * 1.1, rise * 0.45, rise * 0.08, curl=0.5 * sgn, k=0.7)
    hm.blur(1)
    orn.emit(O, f.F, hm, 'orn', cu, zb + 0.02, w0=0.14, depth=0.8)
    if finial:
        lathe(S, f.F.sub(cu, 0.1, zb + rise - 0.02), P.FINIAL, 12, 'orn', scale=0.16)
    # little scroll "ears" at both ends of the gable
    for uu in (a + 0.02, b - 0.02):
        orn.emit(O, f.F, orn.rosette(0.07), 'orn', uu, zb, w0=0.2, depth=0.8)


def lantern(I, G, Fl, z_top, z_hang):
    P.tube(I, [Fl(0, 0, z_top), Fl(0, 0, z_hang)], 0.012, 'iron', 4)
    lathe(I, Fl, [(0.0, z_hang), (0.18, z_hang - 0.08), (0.2, z_hang - 0.13), (0.0, z_hang - 0.13)], 12, 'iron')
    lathe(G, Fl, [(0.16, z_hang - 0.13), (0.13, z_hang - 0.43), (0.06, z_hang - 0.49), (0.0, z_hang - 0.49)], 12, 'lampglass')
    lathe(I, Fl, [(0.07, z_hang - 0.47), (0.06, z_hang - 0.53), (0.02, z_hang - 0.59), (0.0, z_hang - 0.61)], 8, 'iron')


# ------------------------------------------------------------------ ground floor portal
def portal(mb, f, rnd):
    W, S, O, WD, G, I, IN, GR = (mb[k] for k in ('walls', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior', 'ground'))
    bays = [(i * BW, (i + 1) * BW) for i in range(NBAY)]
    cus = [(a + b) / 2 for a, b in bays]
    ops = [op_(cu, ARCH_W, 0.0, ARCH_ZS) for cu in cus]
    for (u0, u1), op in zip(bays, ops):
        P.wall_cell(W, f.F, u0, u1, 0.0, 5.75, op, 'wall', depth=SC, room=False)
    Fb = Frame(f.F(L, -SC, 0), -f.F.X, -f.F.N)
    for (u0, u1), op in zip(bays, ops):
        B2.holed(W, Fb, L - u1, L - u0, 0.0, CZ, dict(op, u0=L - op['u1'], u1=L - op['u0']), 'wall')
    # arches: celeste archivolt, a row of white rosettes, cartouche keystone, impost blocks
    for i, op in enumerate(ops):
        cu = (op['u0'] + op['u1']) / 2
        R = ARCH_W / 2
        P.surround(S, f.F, op, P.ARCHIVOLT)
        P.surround(S, f.F, op, [(0.27, 0.0), (0.27, 0.03), (0.3, 0.05), (0.33, 0.03), (0.33, 0.0)], mat='orn')
        for k in range(1, 12):
            if k == 6:
                continue
            a = math.pi * k / 12
            uu, zz = cu + (R + 0.13) * math.cos(a), ARCH_ZS + (R + 0.13) * math.sin(a)
            orn.emit(O, f.F, orn.rosette(0.055), 'orn', uu, zz - 0.055, w0=0.08, depth=0.8)
        orn.emit(O, f.F, orn.cartouche(0.8, 0.85, crest=True, seed=i), 'orn', cu, top_of(op) - 0.2, w0=0.08, depth=1.5)
        for uu0, uu1 in ((op['u0'] - 0.3, op['u0']), (op['u1'], op['u1'] + 0.3)):
            box(S, f.F, max(uu0, 0.0), min(uu1, L), 0.0, 0.07, ARCH_ZS - 0.18, ARCH_ZS, 'stone')
            box(S, f.F, max(uu0, 0.0), min(uu1, L), 0.0, 0.1, ARCH_ZS - 0.05, ARCH_ZS, 'orn')
    # piers: oxblood pedestals, ribbed pilasters
    piers = [(0.0, ops[0]['u0'])] + [(ops[i]['u1'], ops[i + 1]['u0']) for i in range(NBAY - 1)] + [(ops[-1]['u1'], L)]
    for a, b in piers:
        c = (a + b) / 2
        wd = 0.8 if b - a > 1.0 else 0.5
        box(S, f.F, a, b, 0.0, 0.2, 0.0, 0.95, 'red')
        box(S, f.F, a - 0.0, b + 0.0, 0.0, 0.24, 0.95, 1.05, 'stone')
        box(S, f.F, a, b, 0.0, 0.26, 1.05, 1.1, 'orn')
        box(S, f.F, a, b, -SC - 0.06, -SC, 0.0, 0.95, 'red')             # pedestal also on the arcade side
        rib_pilaster(S, O, f.F, c, 1.1, 5.6, wd=wd, proj=0.14, cap_h=0.55)
    # entablature over the portal: architrave, celeste frieze with white triglyph blocks, cornice
    sweep(S, [f.xy(0), f.xy(L)], ARCH_M, 'stone', z0=5.6)
    P.quad(S, f.F, 0, L, 5.75, 6.3, 'stone', w=0.0)
    P.quad(W, f.F, 0, L, 6.3, GF_TOP, 'wall')
    u = 0.25
    while u < L - 0.1:
        if min(abs(u - cu) for cu in cus) > 0.5:
            for d in (-0.05, 0.0, 0.05):
                box(S, f.F, u + d - 0.014, u + d + 0.014, 0.0, 0.035, 5.82, 6.24, 'orn')
            box(S, f.F, u - 0.09, u + 0.09, 0.0, 0.04, 6.2, 6.26, 'orn')
        u += 0.44
    # ---- inside the portal
    W.add([f.F(0, -SC, CZ), f.F(L, -SC, CZ), f.F(L, -AD, CZ), f.F(0, -AD, CZ)], [(0, 1, 2, 3)], 'reveal')
    box(WD, f.F, 0.0, L, -SC - 0.25, -SC, CZ - 0.3, CZ, 'wood2')
    box(WD, f.F, 0.0, L, -AD, -AD + 0.22, CZ - 0.25, CZ, 'wood2')
    u = 0.3
    while u < L - 0.2:
        box(WD, f.F, u - 0.07, u + 0.07, -AD + 0.22, -SC - 0.25, CZ - 0.2, CZ, 'wood2')
        u += 0.6
    GR.add([f.F(0, 0.0, 0.004), f.F(L, 0.0, 0.004), f.F(L, -AD, 0.004), f.F(0, -AD, 0.004)], [(0, 1, 2, 3)], 'ctile')
    for uu in (0.0, L):
        W.add([f.F(uu, -SC, 0), f.F(uu, -AD, 0), f.F(uu, -AD, CZ), f.F(uu, -SC, CZ)], [(0, 1, 2, 3)], 'wall')
    Fr = Frame(f.F(0, -AD, 0), f.F.X, f.F.N)
    kinds = ['win', 'door', 'main', 'win', 'door']
    edges = [0.0]
    for i, ((u0, u1), kd) in enumerate(zip(bays, kinds)):
        cu = (u0 + u1) / 2
        op = {'win': op_(cu, 1.3, 0.95, 2.9, 'flat'), 'door': op_(cu, 1.5, 0.08, 3.05, 'flat'),
              'main': op_(cu, 1.95, 0.08, 3.45, 'flat')}[kd]
        P.wall_cell(W, Fr, u0, u1, 0.0, CZ, op, 'wall', room_mb=IN, depth=0.4)
        P.surround(S, Fr, op, P.ARCHITRAVE)
        P.surround(S, Fr, op, BEAD, mat='orn')
        if kd == 'win':
            tall_door(WD, G, IN, I, Fr, op, rnd, 'half' if i == 0 else 'closed', transom=0)
            grille(I, Fr, op['u0'] + 0.02, op['u1'] - 0.02, op['z0'] + 0.02, op['zs'] - 0.02, 0.06)
            sweep(S, [Fr.o + Fr.X * (op['u0'] - 0.18), Fr.o + Fr.X * (op['u1'] + 0.18)], B2.SILL, 'stone', z0=op['z0'] - 0.1)
        else:
            P.door_joinery(WD, G, Fr, op, rnd, open_=(i == 1))
            box(S, Fr, op['u0'] - 0.12, op['u1'] + 0.12, 0.0, 0.3, 0.0, 0.08, 'stone')
            edges += [op['u0'] - 0.12, op['u1'] + 0.12]
        # hood over each back-wall opening
        box(S, Fr, op['u0'] - 0.3, op['u1'] + 0.3, 0.0, 0.16, op['zs'] + 0.24, op['zs'] + 0.32, 'stone')
        box(S, Fr, op['u0'] - 0.25, op['u1'] + 0.25, 0.0, 0.1, op['zs'] + 0.2, op['zs'] + 0.24, 'orn')
        if kd == 'main':
            orn.emit(O, Fr, orn.cartouche(1.2, 0.6, crest=False), 'orn', cu, op['zs'] + 0.34, w0=0.0, depth=1.2)
            # hand-painted CDR board beside the entrance (1970)
            box(WD, Fr, cu + 1.25, cu + 1.75, 0.0, 0.03, 1.95, 2.3, 'sign2')
            for k in range(4):
                uu = cu + 1.33 + k * 0.11
                box(WD, Fr, uu - 0.025, uu + 0.025, 0.03, 0.036, 2.06, 2.22, 'stone')
        lantern(I, G, Frame(f.F(cu, -(SC + AD) / 2, 0), (1, 0, 0), (0, 1, 0)), CZ - 0.2, 4.35)
    edges.append(L)
    for a, b in zip(edges[0::2], edges[1::2]):
        if b - a > 0.05:
            box(S, Fr, a, b, 0.0, 0.04, 0.0, 0.55, 'red')


# ------------------------------------------------------------------ upper floors
MODES = {1: ['reja', 'closed', 'open', 'half', 'closed'],
         2: ['half', 'closed', 'closed', 'open', 'reja'],
         3: ['closed', 'open', 'closed', 'closed', 'half']}
OPEN = {1: (1.7, 3.2), 2: (1.6, 2.95), 3: (1.5, 2.65)}


def upper(mb, f, rnd, k, z0, z1):
    W, S, O, WD, G, I, IN, CL = (mb[k_] for k_ in ('walls', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior', 'cloth'))
    ow, oh = OPEN[k]
    pils = [0.38] + [BW * i for i in range(1, NBAY)] + [L - 0.38]
    for i in range(NBAY):
        u0, u1 = i * BW, (i + 1) * BW
        cu = (u0 + u1) / 2
        op = op_(cu, ow, z0 + 0.1, z0 + 0.1 + oh, 'flat')
        P.wall_cell(W, f.F, u0, u1, z0, z1, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        P.surround(S, f.F, op, BEAD, mat='orn')
        tall_door(WD, G, IN, I, f.F, op, rnd, MODES[k][i])
        if k == 1:
            pediment_pointed(S, O, W, f, op, rise=0.5, finial=False)
        elif k == 2:
            B2.hood_seg(S, O, f, op, ext=0.3, rise=0.28)
        else:
            B2.hood_cornice(S, f, op, ext=0.26)
            orn.emit(O, f.F, orn.swag_panel(ow - 0.1, 0.24), 'orn', cu, top_of(op) + 0.03, w0=0.0, depth=0.8)
        # small white rosettes in the wall either side of the head
        for su in (op['u0'] - 0.6, op['u1'] + 0.6):
            orn.emit(O, f.F, orn.rosette(0.1), 'orn', su, op['zs'] - 0.25, w0=0.0, depth=0.7)
    ztop = z1 - 0.24 if k < 3 else ENT
    for j, u in enumerate(pils):
        rib_pilaster(S, O, f.F, u, z0 + 0.02, ztop, wd=0.56 if j in (0, NBAY) else 0.62, proj=0.12,
                     cap_h=0.5 if k < 3 else 0.55)
    # balconies: two continuous ones, then single ones
    if k == 1:
        B2.balcony(S, I, O, f, 0.08, L - 0.08, z0 + 0.06, 0.85, 0.12, [])
        for u in (1.1, 3.4, 9.4, 14.0, 20.6):
            B2.plant(CL, f.F, u, 0.45, z0 + 0.06, rnd)
        B2.plant(CL, f.F, 6.6, 0.55, z0 + 0.06, rnd, big=1.2)
        # a red cloth thrown over the rail, as in the photo
        B2.laundry(CL, I, f, 16.0, 18.6, z0 + 0.06, 0.85, random.Random(5))
    elif k == 2:
        cons = [(i + 0.5) * BW + s * 1.55 for i in range(NBAY) for s in (-1, 1)]
        B2.balcony(S, I, O, f, 0.08, L - 0.08, z0 + 0.06, 0.8, 0.28, cons, cw=0.26, cd=0.72, ch=0.62, leaf=True)
        B2.laundry(CL, I, f, 4.6, 12.8, z0 + 0.06, 0.8, rnd)
        B2.plant(CL, f.F, 19.6, 0.45, z0 + 0.06, rnd)
    else:
        for i in range(NBAY):
            cu = (i + 0.5) * BW
            B2.balcony(S, I, O, f, cu - 1.25, cu + 1.25, z0 + 0.06, 0.55, 0.22, [cu - 1.05, cu + 1.05],
                       cw=0.16, cd=0.45, ch=0.42, bulge_=0.3 if i == 2 else 0.0)
        B2.plant(CL, f.F, 2.9, 0.3, z0 + 0.06, rnd, big=0.8, hang=True)


# ------------------------------------------------------------------ crown, attic, parapet
def crown(mb, f, rnd):
    W, S, O, WD, G, I, IN = (mb[k] for k in ('walls', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior'))
    pils = [0.38] + [BW * i for i in range(1, NBAY)] + [L - 0.38]
    # main entablature: architrave, celeste frieze with white triglyphs and rosettes, modillion cornice
    P.quad(S, f.F, 0, L, ENT + 0.12, CORN_Z, 'stone')
    P.quad(W, f.F, 0, L, ENT, ENT + 0.12, 'wall')
    P.quad(W, f.F, 0, L, CORN_Z, ATT0, 'wall')
    u = 0.3
    while u < L - 0.1:
        if min(abs(u - p) for p in pils) > 0.42:
            for d in (-0.06, 0.0, 0.06):
                box(S, f.F, u + d - 0.016, u + d + 0.016, 0.0, 0.03, ENT + 0.2, CORN_Z - 0.08, 'orn')
        u += 0.55
    for p in pils:
        orn.emit(O, f.F, orn.rosette(0.2), 'orn', p, ENT + 0.17, w0=0.0, depth=0.8)
    uu = 0.33
    while uu < L - 0.2:
        P.console(S, None, f.xy(uu, 0.02), (f.d.x, f.d.y), (f.n.x, f.n.y), CORN_Z + 0.494, width=0.16, depth=0.6, height=0.26)
        uu += 0.66
    # attic: small shuttered windows between short ribbed pilasters
    for i in range(NBAY):
        u0, u1 = i * BW, (i + 1) * BW
        cu = (u0 + u1) / 2
        op = op_(cu, 1.2, ATT0 + 0.42, ATT0 + 1.6, 'flat')
        P.wall_cell(W, f.F, u0, u1, ATT0, ATT1, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        P.surround(S, f.F, op, BEAD, mat='orn')
        tall_door(WD, G, IN, I, f.F, op, rnd, 'half' if i == 3 else 'closed', transom=0)
        sweep(S, [f.xy(op['u0'] - 0.2), f.xy(op['u1'] + 0.2)], B2.SILL, 'stone', z0=op['z0'] - 0.1)
        for sgn in (-1, 1):
            orn.emit(O, f.F, orn.rosette(0.09), 'orn', cu + sgn * 1.15, ATT0 + 0.95, w0=0.0, depth=0.7)
    for j, u in enumerate(pils):
        rib_pilaster(S, O, f.F, u, ATT0 + 0.02, ATT1, wd=0.5 if j in (0, NBAY) else 0.56, proj=0.1, capital=False)
    # parapet: balustrade in two runs with a crest over the middle bay
    o = 0.16
    a, b = 2 * BW - 0.15, 3 * BW + 0.15
    P.baluster_run(S, [f.xy(-o, o), f.xy(a, o)], RZ, 1.0, 'stone', posts=[BW + o], post_w=0.44, urns={0.0, BW + o})
    P.baluster_run(S, [f.xy(L + o, o), f.xy(b, o)], RZ, 1.0, 'stone', posts=[L + o - 4 * BW], post_w=0.44,
                   urns={0.0, L + o - 4 * BW})
    cu = L / 2
    box(S, f.F, a - 0.05, b + 0.05, -0.2, 0.36, RZ, RZ + 0.18, 'stone')
    box(S, f.F, a, b, -0.2, 0.26, RZ + 0.18, RZ + 1.3, 'wall')
    for su in (a + 0.2, b - 0.2):
        box(S, f.F, su - 0.22, su + 0.22, 0.26, 0.34, RZ + 0.18, RZ + 1.3, 'stone')
        for d in (-0.08, 0.0, 0.08):
            box(S, f.F, su + d - 0.014, su + d + 0.014, 0.34, 0.355, RZ + 0.3, RZ + 1.18, 'orn')
    sweep(S, [f.xy(a - 0.05), f.xy(b + 0.05)], [(0, 0), (0.08, 0), (0.08, 0.06), (0.14, 0.12), (0.14, 0.2), (0, 0.2)],
          'stone', z0=RZ + 1.3, wofs=0.3)
    orn.emit(O, f.F, orn.cartouche(2.2, 1.0, crest=False, seed=3), 'orn', cu, RZ + 0.23, w0=0.26, depth=1.6)
    zb = RZ + 1.5
    pts = [(a + 0.1 + (b - a - 0.2) * k / 24, zb + 0.85 * math.sin(math.pi * k / 24)) for k in range(25)]
    prism(S, f.F, [(a + 0.1, zb), (b - 0.1, zb)] + pts[::-1], -0.1, 0.24, 'wall')
    for k in range(24):
        P.bar(S, f.F, pts[k], pts[k + 1], 0.12, -0.1, 0.32, 'stone')
        P.bar(S, f.F, (pts[k][0], pts[k][1] + 0.07), (pts[k + 1][0], pts[k + 1][1] + 0.07), 0.035, -0.1, 0.35, 'orn')
    hm = orn.HM(1.1, 0.55, 0.01)
    hm.shell(0, 0.0, 0.5, flutes=13, k=0.7)
    hm.blur(1)
    orn.emit(O, f.F, hm, 'orn', cu, zb + 0.02, w0=0.24, depth=0.8)
    lathe(S, f.F.sub(cu, 0.1, zb + 0.9), P.FINIAL, 18, 'orn', scale=0.55)
    for su in (a + 0.1, b - 0.1):
        lathe(S, f.F.sub(su, 0.1, zb), P.URN, 14, 'orn', scale=0.8)


def all_round(mb):
    """Cornices wrap round the sides and back; exposed side walls get belt courses, the
    blue frieze band and corner strips; solid parapet on the sides and back."""
    W, S = mb['walls'], mb['stone']
    loop = [(L, 0.0), (0.0, 0.0), (0.0, DEPTH), (L, DEPTH)]
    sweep(S, loop, GFC, 'stone', z0=6.3, closed=True)
    sweep(S, loop, B2.FRIEZE_MOULD, 'stone', z0=ENT, closed=True)
    sweep(S, loop, BIG_CORN, 'stone', z0=CORN_Z, closed=True)
    sweep(S, loop, ATT_CORN, 'stone', z0=ATT1, closed=True)
    sides = [Frame((0, 0, 0), (0, 1, 0), (-1, 0, 0)), Frame((L, DEPTH, 0), (0, -1, 0), (1, 0, 0))]
    back = Frame((0, DEPTH, 0), (1, 0, 0), (0, 1, 0))
    for F, ln in ((sides[0], DEPTH), (sides[1], DEPTH), (back, L)):
        P.quad(S, F, 0.0, ln, ENT + 0.12, CORN_Z, 'stone', w=0.004)
        P.quad(S, F, 0.0, ln, 5.75, 6.3, 'stone', w=0.004)
        for z0, z1 in FLOORS[1:]:
            sweep(S, [F(0, 0, 0)[:2], F(ln, 0, 0)[:2]], P.BELT, 'stone', z0=z0 - 0.38)
        for u in (0.0, ln - 0.55):
            box(S, F, u, u + 0.55, 0.0, 0.06, 0.0, ENT + 0.12, 'stone')
            box(S, F, u, u + 0.55, 0.0, 0.08, 0.0, 0.95, 'red')
    sweep(S, [(0.0, 0.0), (0.0, DEPTH), (L, DEPTH), (L, 0.0)], PARAPET, 'stone', z0=RZ)


def roof(mb):
    """Azotea clutter: two water tanks on a plinth, the stair house, a TV aerial."""
    S, WD, I = mb['roof'], mb['wood'], mb['iron']
    for x, y in ((3.6, 12.6), (6.0, 12.6)):
        Fp = Frame((x, y, RZ), (1, 0, 0), (0, 1, 0))
        box(S, Fp, -1.0, 1.0, -1.0, 1.0, 0.0, 0.5, 'tank')
        lathe(S, Fp, [(0.0, 0.5), (0.85, 0.5), (0.87, 0.56), (0.87, 2.0), (0.9, 2.04), (0.9, 2.12), (0.6, 2.2), (0.0, 2.22)], 24, 'tank')
        P.tube(I, [Fp(0.85, 0, 1.9), Fp(1.3, 0, 1.9), Fp(1.3, 0, 0.05)], 0.03, 'iron', 6)
    Fs = Frame((14.5, 9.0, RZ), (1, 0, 0), (0, -1, 0))
    box(S, Fs, 0.0, 3.2, -2.6, 0.0, 0.0, 2.5, 'wall')
    box(S, Fs, -0.08, 3.28, -2.68, 0.08, 2.5, 2.65, 'stone')
    box(WD, Fs, 1.0, 1.9, 0.0, 0.04, 0.05, 2.1, 'door')
    Fa = Frame((9.5, 6.0, RZ), (1, 0, 0), (0, 1, 0))
    P.tube(I, [Fa(0, 0, 0), Fa(0, 0, 4.2)], 0.025, 'iron', 6)
    for k, (zz, hw) in enumerate(((3.4, 0.9), (3.75, 0.7), (4.05, 0.5))):
        P.tube(I, [Fa(-hw, 0, zz), Fa(hw, 0, zz)], 0.01, 'iron', 4)
    for ang in (0.0, 2.1, 4.2):
        P.tube(I, [Fa(0, 0, 2.6), Fa(2.0 * math.cos(ang), 2.0 * math.sin(ang), 0.0)], 0.004, 'iron', 3, caps=False)


def build(seed=21):
    rnd = random.Random(seed)
    B2.DEPTH = DEPTH
    mb = {k: MB('E_' + k) for k in KEYS}
    f = B2.mkF(0.0, L)
    P.ROOM_U = (0.12, L - 0.12)
    portal(mb, f, rnd)
    for k, (z0, z1) in enumerate(FLOORS, 1):
        upper(mb, f, rnd, k, z0, z1)
    crown(mb, f, rnd)
    P.ROOM_U = None
    all_round(mb)
    B2.mass(mb['walls'], mb['roof'], 0.0, L, RZ, RZ)
    roof(mb)
    B2.downpipe(mb['iron'], f, L - 0.06, RZ)
    wires(mb["iron"], f)
    return mb, RZ + 2.6


def wires(I, f):
    """Overhead cables along the portal front, sagging between brackets on the piers."""
    us = [-3.0, 0.375] + [BW * i for i in range(1, NBAY)] + [L - 0.375, L + 3.0]
    for zz, ww in ((6.02, 0.34), (5.9, 0.44)):
        for ua, ub in zip(us[:-1], us[1:]):
            pts = [f.F(ua + (ub - ua) * k / 16, ww, zz - 0.18 * math.sin(math.pi * k / 16)) for k in range(17)]
            P.tube(I, pts, 0.007, 'iron', 4, caps=False)
    for u in us[1:-1]:
        P.tube(I, [f.F(u, 0.0, 6.08), f.F(u, 0.5, 6.08)], 0.014, 'iron', 4)
        for ww, zz in ((0.34, 6.02), (0.44, 5.9)):
            P.tube(I, [f.F(u, ww, zz + 0.05), f.F(u, ww, 6.08)], 0.008, 'iron', 4)
            lathe(I, Frame(f.F(u, ww, 0), (1, 0, 0), (0, 1, 0)), [(0.0, zz - 0.01), (0.025, zz), (0.03, zz + 0.04), (0.0, zz + 0.06)], 8, 'insul')
