# Building 04 "El Malecon" (the user's "Building 03"; the game id building03 is a collaborator's corner building): three attached sea-front houses after the user's photo,
# heavily weathered.
#   A  cream, three storeys: portal of two arches on a Corinthian column, tall arched
#      windows with red glazed casements, carved arch hoods, small attic storey.
#   B  grey stone, half ruined: portal of two big rusticated arches, a long balcony with
#      a broken stone balustrade, tall flat-headed windows under segmental pediments,
#      a cornice with a fallen section and a crumbling parapet, black crust.
#   C  wide two-storey house: raised ground floor with steps, stained-glass lunettes in
#      the mezzanine, four tall arched windows on single stone balconies, laundry,
#      broken cornice and parapet with a fig tree growing out of it.
# Bunting strung across all three fronts (as in the photo), overhead cables.
# Street along x, fronts on y = 0 facing -y, houses extend to +y.
# Frame of each front: u = 0 at the house's RIGHT end (x1) as seen from the street.
import math, random
from geo import V, MB, Frame, box, prism, lathe, sweep, resample, bulge, offset_path, arch_outline, arch_top, ring, offset_outline
import parts as P
import ornament as orn
from building import _inset
import building02 as B2
from building02 import mkF, op_, top_of, keystone, hood_cornice, hood_seg, balcony, reja, dentils, downpipe, laundry, plant, holed, plinth, SILL, CORN_M, FRIEZE_MOULD

KEYS = B2.KEYS
DEPTH = 14.0
ROW = (('A', 0.0, 8.4), ('B', 8.4, 16.8), ('C', 16.8, 32.4))

ENT_CORN = P.prof((0, 0), (0.05, 0), (0.05, 0.06), (0.09, 0.1), (0.09, 0.16),
                  P.quarter((0.09, 0.16), (0.24, 0.29), 4, False), (0.3, 0.3), (0.3, 0.38), (0, 0.38))
HOOD_ARCH = [(0.0, 0.0), (0.0, 0.05), (0.04, 0.07), (0.11, 0.07), (0.13, 0.1), (0.19, 0.1), (0.21, 0.13),
             (0.27, 0.13), (0.3, 0.08), (0.33, 0.04), (0.33, 0.0)]


def mbs(h):
    mb = {k: MB(h + '_' + k) for k in KEYS}
    return mb, [mb[k] for k in KEYS]


# ------------------------------------------------------------------ small parts
def soffit(mb, F, op, w0, w1, mat):
    """Underside of an arch between two wall faces (no floor strip at the springing)."""
    ol = arch_outline(op['u0'], op['u1'], op['zs'], op['zs'], op.get('kind', 'round'), op.get('rise'))
    arc = ol[2:]
    pts = []
    for u, z in arc:
        pts += [F(u, w0, z), F(u, w1, z)]
    mb.add(pts, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(len(arc) - 1)], mat)


def arch_band(mb, F, cu, zs, R, profile, mat, a0=-0.12, a1=math.pi + 0.12, n=28):
    """Moulding swept round a semicircle: profile [(d radial out, w proud)]."""
    rings = []
    for d, w in profile:
        rings.append([F(cu + (R + d) * math.cos(a0 + (a1 - a0) * k / n), w, zs + (R + d) * math.sin(a0 + (a1 - a0) * k / n))
                      for k in range(n + 1)])
    pts = [p for r in rings for p in r]
    m = n + 1
    faces = [(j * m + k, j * m + k + 1, (j + 1) * m + k + 1, (j + 1) * m + k) for j in range(len(profile) - 1) for k in range(n)]
    mb.add(pts, faces, mat)


def column(S, O, F, u, w, z0, z1, r=0.21):
    """Free-standing Corinthian column: square plinth, Attic base, shaft with entasis,
    bell capital with carved leaves on all four faces, abacus."""
    sc = r / 0.235
    box(S, F, u - 0.36 * sc, u + 0.36 * sc, w - 0.36 * sc, w + 0.36 * sc, z0, z0 + 0.24, 'stone')
    lathe(S, F.sub(u, w, z0 + 0.24), P.COLUMN_BASE, 22, 'stone', scale=sc)
    zb = z0 + 0.24 + 0.34 * sc
    cap_h = 0.62
    zt = z1 - cap_h
    H = zt - zb
    prof_ = [(0.0, 0.0)]
    for i in range(15):
        t = i / 14
        k = max(0.0, (t - 0.3) / 0.7)
        prof_.append((r * (1 - 0.13 * k ** 1.4), H * t))
    prof_.append((0.0, H))
    lathe(S, F.sub(u, w, zb), prof_, 22, 'stone')
    # astragal
    lathe(S, F.sub(u, w, zt - 0.06), [(r * 0.87, 0), (r * 0.87 + 0.03, 0.015), (r * 0.87 + 0.03, 0.045), (r * 0.87, 0.06)], 22, 'stone', cap=False)
    # bell
    lathe(S, F.sub(u, w, zt), [(r * 0.87, 0.0), (r * 0.9, 0.08), (r * 1.08, 0.3), (r * 1.32, 0.46), (0.0, 0.46)], 22, 'stone')
    # abacus with concave sides approximated by a slightly smaller core and corner horns
    hw = r * 1.55
    box(S, F, u - hw, u + hw, w - hw, w + hw, zt + 0.46, z1 - 0.04, 'stone')
    box(S, F, u - hw - 0.02, u + hw + 0.02, w - hw - 0.02, w + hw + 0.02, z1 - 0.04, z1, 'stone')
    # carved leaves on the four faces
    c = F(u, w, 0)
    for k in range(4):
        a = math.pi / 2 * k
        X = F.X * math.cos(a) + F.N * math.sin(a)
        N = -F.X * math.sin(a) + F.N * math.cos(a)
        Fk = Frame(c, X, N)
        hm = orn.capital(r * 2.5, 0.44, 0.01)
        orn.emit(O, Fk, hm, 'orn', 0.0, zt + 0.02, w0=r * 0.95, depth=1.0)


def glazed_leaf(WD, G, F, hu, z0, lw, lh, side, ang, mat, rnd, rows=4, panel=0.55, broken=0.0):
    """Glazed casement leaf (puerta-ventana): stiles, rails, bottom panel, glass panes, muntins."""
    X = F.X * math.cos(ang) * side - F.N * math.sin(ang)
    N = F.N * math.cos(ang) + F.X * side * math.sin(ang)
    L = Frame(F(hu, -0.2, z0), X, N)
    t, st = 0.025, 0.065
    box(WD, L, 0, st, -t, t, 0, lh, mat)
    box(WD, L, lw - st, lw, -t, t, 0, lh, mat)
    box(WD, L, st, lw - st, -t, t, 0, 0.12, mat)
    box(WD, L, st, lw - st, -t, t, lh - 0.08, lh, mat)
    g0 = 0.12
    if panel:
        box(WD, L, st, lw - st, -t * 0.6, t * 0.6, 0.12, panel, mat)
        box(WD, L, st, lw - st, -t, t, panel, panel + 0.06, mat)
        box(WD, L, st + 0.05, lw - st - 0.05, t * 0.6, t * 0.6 + 0.014, 0.18, panel - 0.06, mat)
        g0 = panel + 0.06
    g1 = lh - 0.08
    for r in range(rows):
        za, zb = g0 + (g1 - g0) * r / rows, g0 + (g1 - g0) * (r + 1) / rows
        for ua, ub in ((st, lw / 2), (lw / 2, lw - st)):
            if rnd.random() < broken:
                continue          # pane gone
            G.add([L(ua, 0, za), L(ub, 0, za), L(ub, 0, zb), L(ua, 0, zb)], [(0, 1, 2, 3)],
                  'glass2' if rnd.random() < 0.35 else 'glass')
        if r:
            box(WD, L, st, lw - st, -0.013, 0.013, za - 0.013, za + 0.013, mat)
    box(WD, L, lw / 2 - 0.013, lw / 2 + 0.013, -0.013, 0.013, g0, g1, mat)
    box(WD, L, lw - 0.11, lw - 0.095, t, t + 0.03, lh * 0.45, lh * 0.53, 'iron')


def casement(WD, G, IN, F, op, rnd, mat='wood', angs=None, transom=None, rows=4, broken=0.0, curtain=True, panel=0.55):
    """Glazed window joinery for any opening: frame, transom, fanlight, two glazed leaves."""
    ou0, ou1, oz0, zs = op['u0'], op['u1'], op['z0'], op['zs']
    kind, rise = op.get('kind', 'round'), op.get('rise')
    ol = arch_outline(ou0, ou1, oz0, zs, kind, rise)
    fw = 0.075
    inner = offset_outline(ol, -fw)
    ring(WD, F, ol, inner, -0.26, -0.14, mat)
    tz = zs if transom is None else transom
    box(WD, F, ou0 + fw, ou1 - fw, -0.25, -0.15, tz - 0.05, tz + 0.04, mat)
    cu = (ou0 + ou1) / 2
    R = (ou1 - ou0) / 2 - fw
    w = -0.2
    if kind == 'round':
        pts = [(cu, zs + 0.04)] + [(cu + R * math.cos(math.pi * k / 24), zs + 0.04 + R * math.sin(math.pi * k / 24)) for k in range(25)]
        G.add([F(u, w, z) for u, z in pts], [tuple(range(len(pts)))], 'glass')
        r0 = R * 0.32
        for i in range(1, 6):
            a = math.pi * i / 6
            P.bar(WD, F, (cu + r0 * math.cos(a), zs + 0.04 + r0 * math.sin(a)), (cu + R * math.cos(a), zs + 0.04 + R * math.sin(a)), 0.03, w - 0.02, w + 0.02, mat)
        arc = [(cu + r0 * math.cos(math.pi * k / 12), zs + 0.04 + r0 * math.sin(math.pi * k / 12)) for k in range(13)]
        for k in range(12):
            P.bar(WD, F, arc[k], arc[k + 1], 0.03, w - 0.02, w + 0.02, mat)
    elif kind == 'seg':
        top = [p for p in inner if p[1] >= zs - 1e-4]
        top.sort(key=lambda p: p[0])
        G.add([F(u, w, z) for u, z in [(top[0][0], zs + 0.04), (top[-1][0], zs + 0.04)] + top[::-1]], [tuple(range(len(top) + 2))], 'glass')
    if transom is not None:
        # fixed upper light between the transom and the head: four panes
        u0_, u1_ = ou0 + fw, ou1 - fw
        G.add([F(u0_, w, tz + 0.04), F(u1_, w, tz + 0.04), F(u1_, w, zs), F(u0_, w, zs)], [(0, 1, 2, 3)], 'glass')
        for k in range(1, 4):
            uu = u0_ + (u1_ - u0_) * k / 4
            box(WD, F, uu - 0.014, uu + 0.014, w - 0.015, w + 0.015, tz + 0.04, zs, mat)
    lz0 = oz0 + 0.03
    lh = tz - 0.05 - lz0
    lw = (ou1 - ou0 - 2 * fw) / 2
    if angs is None:
        s = rnd.random()
        angs = (0.0, 0.0) if s < 0.45 else ((0.0, math.radians(rnd.uniform(60, 100))) if s < 0.75 else
                                             (math.radians(rnd.uniform(50, 95)), math.radians(rnd.uniform(60, 105))))
    glazed_leaf(WD, G, F, ou0 + fw, lz0, lw, lh, +1, angs[0], mat, rnd, rows, panel=panel, broken=broken)
    glazed_leaf(WD, G, F, ou1 - fw, lz0, lw, lh, -1, angs[1], mat, rnd, rows, panel=panel, broken=broken)
    if curtain and (angs[0] > 0 or angs[1] > 0):
        n = 14
        pts = [(ou0 + fw + (ou1 - ou0 - 2 * fw) * i / n, -0.6 - 0.05 * math.sin(i * 1.3 + rnd.random())) for i in range(n + 1)]
        Pc = [F(u, ww, z) for z in (lz0 + 0.1, tz - 0.1) for u, ww in pts]
        IN.add(Pc, [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)], 'curtain')


def lunette(WD, G, F, op, rnd, state='glass'):
    """Half-round mezzanine window: stained glass (mediopunto), iron sunburst or boarded."""
    ou0, ou1, zs = op['u0'], op['u1'], op['zs']
    ol = arch_outline(ou0, ou1, op['z0'], zs, 'round')
    inner = offset_outline(ol, -0.07)
    ring(WD, F, ol, inner, -0.26, -0.14, 'wood')
    cu, R = (ou0 + ou1) / 2, (ou1 - ou0) / 2 - 0.07
    box(WD, F, ou0 + 0.07, ou1 - 0.07, -0.25, -0.15, op['z0'] + 0.0, zs + 0.03, 'wood')
    if state == 'glass':
        P.mediopunto(WD, G, F, cu, zs + 0.03, R)
    elif state == 'iron':
        pts = [(cu, zs + 0.03)] + [(cu + R * math.cos(math.pi * k / 24), zs + 0.03 + R * math.sin(math.pi * k / 24)) for k in range(25)]
        G.add([F(u, -0.24, z) for u, z in pts], [tuple(range(len(pts)))], 'glass2')
        for i in range(1, 10):
            a = math.pi * i / 10
            P.bar(WD, F, (cu + 0.14 * math.cos(a), zs + 0.03 + 0.14 * math.sin(a)), (cu + R * math.cos(a), zs + 0.03 + R * math.sin(a)), 0.02, -0.22, -0.19, 'iron')
        for rr in (0.14, R * 0.6):
            arc = [(cu + rr * math.cos(math.pi * k / 16), zs + 0.03 + rr * math.sin(math.pi * k / 16)) for k in range(17)]
            for k in range(16):
                P.bar(WD, F, arc[k], arc[k + 1], 0.022, -0.22, -0.19, 'iron')
    else:   # boarded: stained glass gone, rough planks nailed across
        pts = [(cu, zs + 0.03)] + [(cu + R * math.cos(math.pi * k / 16), zs + 0.03 + R * math.sin(math.pi * k / 16)) for k in range(17)]
        G.add([F(u, -0.3, z) for u, z in pts], [tuple(range(len(pts)))], 'interior')
        z = zs + 0.08
        while z < zs + R:
            hw = math.sqrt(max(0.0, (R + 0.05) ** 2 - (z - zs) ** 2))
            tilt = rnd.uniform(-0.04, 0.04)
            P.bar(WD, F, (cu - hw, z - tilt), (cu + hw, z + tilt), 0.16, -0.12, -0.09, 'planks')
            z += 0.19


def reja_seg(I, F, op, w=0.05, step=0.12):
    """Window grille for a segmental-headed opening: square bars up to the head, three rails."""
    ol = arch_outline(op['u0'], op['u1'], op['z0'], op['zs'], 'seg', op.get('rise'))
    head = sorted([p for p in ol if p[1] >= op['zs'] - 1e-4], key=lambda p: p[0])
    u0, u1, z0, zs = op['u0'], op['u1'], op['z0'], op['zs']
    n = max(2, int(round((u1 - u0) / step)))
    for k in range(1, n):
        u = u0 + (u1 - u0) * k / n
        P.tube(I, [F(u, w, z0 + 0.02), F(u, w, P._arc_z(head, u) - 0.03)], 0.011, 'iron', 4)
        for z in (z0 + 0.12, zs - 0.05):
            P.tube(I, [F(u, w, z - 0.03), F(u, w, z + 0.03)], 0.017, 'iron', 4)
    for z in (z0 + 0.12, zs - 0.05, (z0 + zs) / 2):
        P.tube(I, [F(u0 + 0.02, w, z), F(u1 - 0.02, w, z)], 0.012, 'iron', 4)
    P.tube(I, [F(u, w, z - 0.03) for u, z in head], 0.012, 'iron', 4, caps=False)


def boarded(WD, F, op, rnd):
    """Window closed with grey weathered planks and a few nails."""
    u0, u1, z0 = op['u0'] - 0.05, op['u1'] + 0.05, op['z0'] - 0.04
    top = top_of(op) + 0.04
    WD.add([F(u0 + 0.05, -0.32, z0), F(u1 - 0.05, -0.32, z0), F(u1 - 0.05, -0.32, top), F(u0 + 0.05, -0.32, top)], [(0, 1, 2, 3)], 'interior')
    u = u0
    while u < u1 - 0.05:
        wd = rnd.uniform(0.14, 0.22)
        zt = top - rnd.uniform(0.0, 0.25)
        P.bar(WD, F, (u + wd / 2, z0 + rnd.uniform(0, 0.08)), (u + wd / 2 + rnd.uniform(-0.03, 0.03), zt), wd - 0.012, 0.01, 0.035, 'planks')
        u += wd
    for z in (z0 + 0.4, top - 0.45):
        P.bar(WD, F, (u0 - 0.04, z + rnd.uniform(-0.05, 0.05)), (u1 + 0.04, z + rnd.uniform(-0.05, 0.05)), 0.15, 0.035, 0.06, 'planks')


def balustrade(S, path, z0, h, rnd, posts=(), step=0.2, clear=0.26, post_w=0.36, missing=0.0, mat='stone'):
    """Stone balustrade like P.baluster_run, but balusters can be missing (ruin)."""
    sweep(S, path, [(-0.13, 0), (0.13, 0), (0.13, 0.1), (0.11, 0.12), (-0.11, 0.12), (-0.13, 0.1), (-0.13, 0)], mat, z0=z0)
    rt = z0 + h
    rail = [(-0.15, -0.11), (-0.12, -0.11), (-0.12, -0.08), (0.12, -0.08), (0.12, -0.11), (0.15, -0.11), (0.15, -0.05),
            (0.16, -0.035), (0.16, 0.0), (-0.16, 0.0), (-0.16, -0.035), (-0.15, -0.05), (-0.15, -0.11)]
    sweep(S, path, rail, mat, z0=rt)
    pts, tot = resample(path, 0.02)

    def at(s):
        i = min(len(pts) - 1, max(0, int(round(s / tot * (len(pts) - 1)))))
        return pts[i]
    post_s = sorted(set(list(posts) + [0.0, tot]))
    for s in post_s:
        p, d, n = at(s)
        F = Frame((p.x, p.y, 0), (d.x, d.y, 0), (n.x, n.y, 0))
        hw = post_w / 2
        box(S, F, -hw - 0.03, hw + 0.03, -hw - 0.03, hw + 0.03, z0, z0 + 0.15, mat)
        box(S, F, -hw, hw, -hw, hw, z0 + 0.15, rt - 0.11, mat)
        box(S, F, -hw - 0.035, hw + 0.035, -hw - 0.035, hw + 0.035, rt - 0.11, rt + 0.02, mat)
    bh = h - 0.12 - 0.11
    sc = bh / 0.56
    for a, b in zip(post_s[:-1], post_s[1:]):
        L = b - a - 2 * clear
        if L < 0.1:
            continue
        n = max(1, int(round(L / step)))
        for i in range(n + 1):
            if rnd.random() < missing:
                if rnd.random() < 0.4:   # a broken stump left on the plinth
                    s = a + clear + L * i / n
                    p, d, nn = at(s)
                    F = Frame((p.x, p.y, 0), (d.x, d.y, 0), (nn.x, nn.y, 0))
                    lathe(S, F, [(r, hh * sc) for r, hh in P.BALUSTER[:6]] + [(0.0, P.BALUSTER[5][1] * sc)], 10, mat, z=z0 + 0.12)
                continue
            s = a + clear + L * i / n
            p, d, nn = at(s)
            F = Frame((p.x, p.y, 0), (d.x, d.y, 0), (nn.x, nn.y, 0))
            lathe(S, F, [(r, hh * sc) for r, hh in P.BALUSTER], 10, mat, z=z0 + 0.12)
    return tot


def stone_balcony(S, O, f, a, b, z, proj, rnd, cons_u, thick=0.26, missing=0.0, h=0.95, cw=0.22, cd=0.55, ch=0.6, leaf=True):
    wl = [f.xy(a), f.xy(b)]
    fr = [f.xy(a, proj), f.xy(b, proj)]
    P.slab(S, wl, fr, z, 'floor', 'stone', thick=thick)
    path = [f.xy(a + 0.14, 0.0), f.xy(a + 0.14, proj - 0.15), f.xy(b - 0.14, proj - 0.15), f.xy(b - 0.14, 0.0)]
    s1 = proj - 0.15
    s2 = s1 + (b - a - 0.28)
    balustrade(S, path, z, h, rnd, posts=[s1, s2], missing=missing)
    for u in cons_u:
        P.console(S, O if leaf else None, f.xy(u), (f.d.x, f.d.y), (f.n.x, f.n.y), z - thick, width=cw, depth=cd, height=ch, leaf=leaf)


def brick_patch(S, F, u, z, rx, rz, rnd, w=0.0):
    """Plaster fallen off: an irregular patch of bare brick with a raised broken-plaster rim."""
    n = 28
    ph = [rnd.random() * 6.283 for _ in range(4)]
    rad = [1.0 + 0.2 * math.sin(2 * a + ph[0]) + 0.13 * math.sin(3 * a + ph[1]) + 0.07 * math.sin(5 * a + ph[2])
           + 0.04 * math.sin(9 * a + ph[3]) + rnd.uniform(-0.025, 0.025)
           for a in [2 * math.pi * k / n for k in range(n)]]
    inner = [(u + rx * rad[k] * math.cos(2 * math.pi * k / n), z + rz * rad[k] * math.sin(2 * math.pi * k / n)) for k in range(n)]
    outer = [(u + (rx * rad[k] + rnd.uniform(0.03, 0.09)) * math.cos(2 * math.pi * k / n),
              z + (rz * rad[k] + rnd.uniform(0.03, 0.09)) * math.sin(2 * math.pi * k / n)) for k in range(n)]
    S.add([F(uu, w + 0.002, zz) for uu, zz in inner], [tuple(range(n))], 'brick')
    pts = [F(uu, w + 0.002, zz) for uu, zz in inner] + [F(uu, w + 0.022, zz) for uu, zz in inner] + [F(uu, w + 0.004, zz) for uu, zz in outer]
    faces = []
    for k in range(n):
        j = (k + 1) % n
        faces.append((k, j, n + j, n + k))                 # broken edge of the plaster
        faces.append((n + k, n + j, 2 * n + j, 2 * n + k))  # plaster sloping back to the wall
    S.add(pts, faces, 'wall')


def rubble_edge(S, F, u0, u1, z0, z1, w0, w1, rnd):
    """Brick core exposed where a cornice or parapet broke off: ragged courses."""
    z = z0
    while z < z1 - 0.02:
        hgt = 0.075
        u = u0 + rnd.uniform(-0.05, 0.05)
        while u < u1:
            ln = rnd.uniform(0.18, 0.26)
            wout = w1 - rnd.uniform(0.0, (w1 - w0) * 0.8)
            box(S, F, u + 0.005, min(u + ln, u1) - 0.005, w0, wout, z + 0.006, z + hgt, 'brick')
            u += ln
        z += hgt + 0.012


def weeds(CL, p, rnd, size=0.6, n=90, droop=0.0, tree=False):
    """Clump of weeds / a young fig growing out of a crack."""
    c = V(p)
    if tree:   # a few thin woody stems first
        for k in range(5):
            a = rnd.random() * 6.283
            tip = c + V((math.cos(a) * size * 0.35, math.sin(a) * size * 0.35 - 0.15, size * rnd.uniform(0.6, 1.0)))
            pts = [c.lerp(tip, t) + V((0, 0, -0.08 * math.sin(math.pi * t))) for t in (0, 0.33, 0.66, 1)]
            P.tube(CL, pts, 0.022 * (1 if k else 1.6), 'bark', 5)
    for k in range(n):
        a = rnd.random() * 6.283
        r = rnd.random() ** 0.6 * size * 0.45
        h = rnd.uniform(0.05, 1.0) * size
        if tree:
            h = size * rnd.uniform(0.45, 1.05)
            r = rnd.random() ** 0.5 * size * 0.5
        q = c + V((math.cos(a) * r, math.sin(a) * r - (0.1 if tree else 0.0), h - droop * r))
        d = V((math.cos(a + rnd.uniform(-0.8, 0.8)), math.sin(a + rnd.uniform(-0.8, 0.8)), rnd.uniform(-0.4, 0.8)))
        d.normalize()
        sd = d.cross(V((0, 0, 1)))
        if sd.length < 1e-3:
            sd = V((1, 0, 0))
        sd.normalize()
        ln = rnd.uniform(0.08, 0.17) * (1.3 if tree else 1.0)
        wd = rnd.uniform(0.03, 0.06) * (1.3 if tree else 1.0)
        quad = [q, q + d * ln * 0.5 + sd * wd, q + d * ln, q + d * ln * 0.5 - sd * wd]
        CL.add(quad, [(0, 1, 2, 3)], ('leafg', 'leafg2', 'grass')[k % 3])
    if P.LOD['far']:
        return
    if not tree:   # grass blades
        for k in range(n // 2):
            a = rnd.random() * 6.283
            r = rnd.random() * size * 0.35
            b = c + V((math.cos(a) * r, math.sin(a) * r, 0))
            tip = b + V((rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), rnd.uniform(0.12, 0.35) * size / 0.6))
            sd = V((math.cos(a + 1.57), math.sin(a + 1.57), 0)) * 0.008
            CL.add([b - sd, b + sd, tip], [(0, 1, 2)], 'grass')


def crown_loop(S, x0, x1, cornice, cz, exposed=(True, True), frieze_z=None):
    """Cornice round the exposed sides and the back (the front is done per house so it can break)."""
    ext = max(w for w, z in cornice)
    path = ([(x0, 0.0)] if exposed[0] else []) + [(x0, DEPTH), (x1, DEPTH)] + ([(x1, 0.0)] if exposed[1] else [])   # flush with the front: the row butts cleanly against a neighbour
    sweep(S, path, cornice, 'stone', z0=cz)
    if frieze_z is not None:
        sweep(S, path, FRIEZE_MOULD, 'stone', z0=frieze_z)


def parapet(S, path, z0, h, thick=0.3, mat='wall', coping=True):
    sweep(S, path, [(-thick, 0), (0.0, 0), (0.0, h), (-thick, h), (-thick, 0)], mat, z0=z0)
    if coping:
        sweep(S, path, [(-thick - 0.04, 0), (0.05, 0), (0.05, 0.05), (0.03, 0.08), (-thick - 0.04, 0.08), (-thick - 0.04, 0)], 'stone', z0=z0 + h)


def side_parapets(S, x0, x1, z0, h, exposed):
    if exposed[0]:
        parapet(S, [(x0, 0.0), (x0, DEPTH)], z0, h)
    parapet(S, [(x0, DEPTH), (x1, DEPTH)], z0, h)
    if exposed[1]:
        parapet(S, [(x1, DEPTH), (x1, 0.0)], z0, h)


def broken_front(S, f, rnd, cornice, cz, ptop, gaps, p_breaks, ext_l=0.0, ext_r=0.0):
    """Front cornice in pieces (gaps = fallen sections, brick core showing) and a parapet
    that has crumbled in places (p_breaks = (u0, u1, height left))."""
    L = f.L
    ext = max(w for w, z in cornice)
    edges = [-ext_r] + [v for g in gaps for v in g] + [L + ext_l]
    ch = max(z for w, z in cornice)
    for a, b in zip(edges[0::2], edges[1::2]):
        sweep(S, [f.xy(a), f.xy(b)], cornice, 'stone', z0=cz)
    for a, b in gaps:
        # brick core where the moulding fell, ragged
        rubble_edge(S, f.F, a, b, cz, cz + ch * rnd.uniform(0.55, 0.9), 0.0, 0.22, rnd)
        # a few loose pieces of the moulding still hanging at the ends
        for ua, ub in ((a, a + 0.12), (b - 0.12, b)):
            box(S, f.F, ua, ub, 0.0, ext * 0.55, cz + 0.12, cz + ch * 0.7, 'stone')
    # parapet: sound stretches with coping; broken ones are a ragged brick stub
    ph = ptop - (cz + ch)
    z0 = cz + ch
    cuts = sorted(p_breaks)
    edges = [0.0] + [v for c in cuts for v in c[:2]] + [L]
    for a, b in zip(edges[0::2], edges[1::2]):
        if b - a > 0.05:
            parapet(S, [f.xy(a), f.xy(b)], z0, ph)
    for a, b, left in cuts:
        u = a
        while u < b - 0.02:
            ln = rnd.uniform(0.16, 0.3)
            hh = max(0.06, left * ph * rnd.uniform(0.5, 1.15))
            box(S, f.F, u, min(u + ln, b), -0.3, rnd.uniform(-0.05, 0.0), z0, z0 + hh, 'brick')
            u += ln
        # rubble lying on the roof behind
        for k in range(5):
            uu = rnd.uniform(a, b)
            box(S, f.F, uu, uu + rnd.uniform(0.12, 0.25), -0.9 - rnd.uniform(0, 0.6), -0.75, z0, z0 + rnd.uniform(0.06, 0.12), 'brick')


def bunting(CL, I, pts, rnd, spacing=0.3, fw=0.24, fh=0.3):
    """String of little triangular pennants (photo), sagging between its attach points."""
    line = []
    for (x0, y0, z0), (x1, y1, z1) in zip(pts[:-1], pts[1:]):
        d = math.hypot(x1 - x0, y1 - y0)
        sag = 0.06 * d
        n = max(4, int(d / 0.25))
        for k in range(n):
            t = k / n
            line.append(V((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t - sag * math.sin(math.pi * t))))
    line.append(V(pts[-1]))
    P.tube(CL, line, 0.0045, 'cloth_w', 3, caps=False)
    cols = ['flag_r', 'flag_y', 'flag_b', 'flag_g', 'flag_w', 'flag_p', 'flag_o']
    # pennants every `spacing` along the polyline
    acc = 0.0
    for a, b in zip(line[:-1], line[1:]):
        seg = (b - a).length
        s = spacing - acc
        while s <= seg:
            p = a.lerp(b, s / seg)
            d = (b - a).normalized()
            yaw = rnd.uniform(-0.5, 0.5)
            side = V((d.x * math.cos(yaw) - d.y * math.sin(yaw), d.x * math.sin(yaw) + d.y * math.cos(yaw), d.z))
            side.normalize()
            out = V((-side.y, side.x, 0)) * rnd.uniform(-0.05, 0.05)
            tip = p - V((0, 0, fh)) + out + side * rnd.uniform(-0.03, 0.03)
            m = rnd.choice(cols)
            q0, q1 = p - side * fw / 2, p + side * fw / 2
            mid = ((q0 + q1) / 2 + tip) / 2 + out * 0.6
            CL.add([q0, q1, mid, tip], [(0, 1, 2), (1, 3, 2), (3, 0, 2)], m)
            s += spacing
        acc = seg - (s - spacing)


def cables(I, xs, z, w):
    for zz, ww in ((z, w), (z - 0.15, w + 0.08)):
        for xa, xb in zip(xs[:-1], xs[1:]):
            pts = [(xa + (xb - xa) * k / 16, -ww, zz - 0.18 * math.sin(math.pi * k / 16)) for k in range(17)]
            P.tube(I, pts, 0.007, 'iron', 4, caps=False)
    for x in xs:
        P.tube(I, [(x, 0.0, z + 0.05), (x, -w - 0.12, z + 0.05)], 0.014, 'iron', 4)
        for zz, ww in ((z, w), (z - 0.15, w + 0.08)):
            P.tube(I, [(x, -ww, zz + 0.04), (x, -ww, z + 0.05)], 0.008, 'iron', 4)
            lathe(I, Frame((x, -ww, 0), (1, 0, 0), (0, 1, 0)), [(0.0, zz - 0.01), (0.025, zz), (0.03, zz + 0.04), (0.0, zz + 0.06)], 8, 'insul')


def portal_inside(W, WD, GR, IN, G, I, f, L, SC, AD, CZ, rnd, doors):
    """Inside a portal: plaster ceiling with beams, cement tiles, end walls, back wall with doors."""
    W.add([f.F(0, -SC, CZ), f.F(L, -SC, CZ), f.F(L, -AD, CZ), f.F(0, -AD, CZ)], [(0, 1, 2, 3)], 'reveal')
    box(WD, f.F, 0.0, L, -SC - 0.25, -SC, CZ - 0.3, CZ, 'wood2')
    u = 0.3
    while u < L - 0.2:
        box(WD, f.F, u - 0.06, u + 0.06, -AD, -SC - 0.25, CZ - 0.19, CZ, 'wood2')
        u += 0.55
    GR.add([f.F(0, 0.0, 0.004), f.F(L, 0.0, 0.004), f.F(L, -AD, 0.004), f.F(0, -AD, 0.004)], [(0, 1, 2, 3)], 'ctile')
    for uu in (0.0, L):
        W.add([f.F(uu, -SC, 0), f.F(uu, -AD, 0), f.F(uu, -AD, CZ), f.F(uu, -SC, CZ)], [(0, 1, 2, 3)], 'wall')
    Fr = Frame(f.F(0, -AD, 0), f.F.X, f.F.N)
    n = len(doors)
    bw = L / n
    for i, (kind, op) in enumerate(doors):
        u0, u1 = i * bw, (i + 1) * bw
        P.wall_cell(W, Fr, u0, u1, 0.0, CZ, op, 'wall', room_mb=IN, depth=0.4)
        P.surround(WD, Fr, op, P.ARCHITRAVE, mat='stone')
        if kind == 'door':
            P.door_joinery(WD, G, Fr, op, rnd, open_=False)
        elif kind == 'open':
            P.door_joinery(WD, G, Fr, op, rnd, open_=True)
        else:
            P.window_joinery(WD, G, IN, Fr, op, rnd, curtain=True)
            reja(I, Fr, op)
    plinth(WD, Fr, L, [op for k, op in doors])
    return Fr


# ======================================================================== house A
def house_a(x0, x1, rnd):
    mb, (W, S, O, WD, G, I, IN, GR, CL) = mbs('A')
    f = mkF(x0, x1)
    L = f.L
    SC, AD, ZS, CZ, ZE = 0.55, 3.8, 4.4, 6.45, 7.4
    cus = [2.1, 6.3]
    # ---- portal: two round arches on a free-standing column and two pilastered end piers
    ops = [dict(u0=0.6, u1=3.95, z0=ZS, zs=ZS, kind='round'), dict(u0=4.45, u1=7.8, z0=ZS, zs=ZS, kind='round')]
    holed(W, f.F, 0.0, 4.2, ZS, ZE, ops[0], 'wall')
    holed(W, f.F, 4.2, L, ZS, ZE, ops[1], 'wall')
    Fb = Frame(f.F(L, -SC, 0), -f.F.X, -f.F.N)
    for (a, b), op in (((0.0, 4.2), ops[0]), ((4.2, L), ops[1])):
        ob = dict(op, u0=L - op['u1'], u1=L - op['u0'])
        holed(W, Fb, L - b, L - a, ZS, CZ, ob, 'wall')
        soffit(W, f.F, op, 0.0, -SC, 'reveal')
        P.surround(S, f.F, op, P.ARCHIVOLT)
        keystone(O, f.F, op, 0.4, 0.58, 0.09)
    for a, b in ((0.0, 0.6), (7.8, L)):
        box(W, f.F, a, b, -SC, 0.0, 0.0, ZS, 'wall')
        box(S, f.F, a - 0.02, b + 0.02, -SC - 0.03, 0.08, 0.0, 0.5, 'stone')
        P.pilaster(S, O, f.F, (a + b) / 2, 0.5, ZS, wd=0.46, proj=0.08, capital=True, cap_h=0.5, fluted=True)
        box(S, f.F, a - 0.03, b + 0.03, -SC - 0.04, 0.16, ZS - 0.02, ZS + 0.12, 'stone')
    column(S, O, f.F, 4.2, -SC / 2, 0.0, ZS, r=0.21)
    # spandrel roundels
    for u in (0.3, 4.2, L - 0.3):
        orn.emit(O, f.F, orn.rosette(0.16), 'orn', u, ZS + 0.95, w0=0.0, depth=0.8)
    portal_inside(W, WD, GR, IN, G, I, f, L, SC, AD, CZ, rnd,
                  [('door', op_(2.1, 1.7, 0.08, 3.2)), ('win', op_(6.3, 1.4, 0.95, 3.0))])
    # entablature: architrave moulding, frieze with swags, dentils, cornice
    sweep(S, [f.xy(-0.02), f.xy(L + 0.02)], FRIEZE_MOULD, 'stone', z0=6.2)
    for cu in cus:
        orn.emit(O, f.F, orn.swag_panel(1.6, 0.34), 'orn', cu, 6.38, w0=0.0, depth=0.8)
    dentils(S, f, 6.9, 6.98, 0.12, a=0.0, b=L)
    sweep(S, [f.xy(-0.02), f.xy(L + 0.02)], ENT_CORN, 'stone', z0=7.02)
    # ---- F1 (7.4 - 14.4): tall arched French windows, carved arch hoods, balconettes
    ops1 = [op_(cu, 1.5, 7.75, 11.45) for cu in cus]
    for (u0, u1), op in zip(((0.0, 4.2), (4.2, L)), ops1):
        cu = (op['u0'] + op['u1']) / 2
        P.wall_cell(W, f.F, u0, u1, ZE, 14.4, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        casement(WD, G, IN, f.F, op, rnd, 'wood', transom=None, rows=5,
                 angs=(0.0, math.radians(80)) if cu < 3 else (0.0, 0.0))
        R = (op['u1'] - op['u0']) / 2 + 0.2
        arch_band(S, f.F, cu, op['zs'], R, HOOD_ARCH, 'stone')
        for sgn in (-1, 1):
            ua = cu + sgn * (R + 0.16)
            box(S, f.F, ua - 0.2, ua + 0.2, 0.0, 0.15, op['zs'] - 0.28, op['zs'] - 0.12, 'stone')
            P.console(S, None, f.xy(ua), (f.d.x, f.d.y), (f.n.x, f.n.y), op['zs'] - 0.28, width=0.14, depth=0.14, height=0.38)
        orn.emit(O, f.F, orn.cartouche(0.72, 0.62, crest=True), 'orn', cu, top_of(op) + 0.02, w0=0.13, depth=1.4)
        balcony(S, I, O, f, cu - 1.05, cu + 1.05, op['z0'], 0.5, 0.2, [cu - 0.85, cu + 0.85], cw=0.16, cd=0.42, ch=0.42)
    plant(CL, f.F, 2.75, 0.3, 7.75, rnd, big=0.9)
    plant(CL, f.F, 5.7, 0.32, 7.75, rnd, big=0.7, hang=True)
    for u in (0.3, L - 0.3):
        P.pilaster(S, O, f.F, u, ZE + 0.05, 14.2, wd=0.5, capital=True, cap_h=0.55, fluted=True)
    # middle: tall sunk panel with a rosette top and bottom
    box(S, f.F, 3.95, 4.45, 0.0, 0.05, 7.6, 13.9, 'stone')
    box(W, f.F, 4.03, 4.37, 0.05, 0.051, 7.68, 13.82, 'wall')
    for z in (8.2, 13.3):
        orn.emit(O, f.F, orn.rosette(0.13), 'orn', 4.2, z - 0.13, w0=0.05, depth=0.8)
    sweep(S, [f.xy(-0.02), f.xy(L + 0.02)], P.BELT, 'stone', z0=14.2)
    # ---- F2 (14.4 - 17.0): small attic storey, red casements, little cornice hoods
    ops2 = [op_(cu, 1.25, 14.85, 16.2, 'flat') for cu in cus]
    for (u0, u1), op in zip(((0.0, 4.2), (4.2, L)), ops2):
        P.wall_cell(W, f.F, u0, u1, 14.4, 17.0, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        casement(WD, G, IN, f.F, op, rnd, 'wood', rows=2, angs=(0.0, 0.0), panel=None)
        sweep(S, [f.xy(op['u0'] - 0.18), f.xy(op['u1'] + 0.18)], SILL, 'stone', z0=op['z0'] - 0.1)
        sweep(S, [f.xy(op['u0'] - 0.24), f.xy(op['u1'] + 0.24)], B2.HOOD, 'stone', z0=op['zs'] + 0.24)
    for u in (0.3, L - 0.3, 4.2):
        P.pilaster(S, O, f.F, u, 14.45, 16.95, wd=0.44, capital=False, fluted=False)
    # ---- crown: frieze, dentils, cornice, parapet with sunk panels
    P.quad(W, f.F, 0, L, 17.0, 18.2, 'wall')
    sweep(S, [f.xy(-0.02), f.xy(L + 0.02)], FRIEZE_MOULD, 'stone', z0=16.95)
    for cu in cus:
        orn.emit(O, f.F, orn.rinceau(2.6, 0.3, 0.012, period=0.55, phase=rnd.random() * 6), 'orn', cu, 17.06, w0=0.0, depth=0.5)
    dentils(S, f, 17.3, 17.38, 0.2, a=0.0, b=L)
    cz = 17.42
    ch = max(z for w, z in CORN_M)
    sweep(S, [f.xy(0.0), f.xy(L)], CORN_M, 'stone', z0=cz)
    crown_loop(S, x0, x1, CORN_M, cz, exposed=(True, True), frieze_z=17.0)
    pz = cz + ch
    parapet(S, [f.xy(0.0), f.xy(L)], pz, 0.85)
    side_parapets(S, x0, x1, pz, 0.85, (True, True))
    for u in (0.3, 4.2, L - 0.3):
        box(S, f.F, u - 0.24, u + 0.24, 0.0, 0.06, pz, pz + 0.85, 'stone')
    for a, b in ((0.54, 3.96), (4.44, L - 0.54)):
        box(S, f.F, a + 0.1, b - 0.1, 0.0, 0.03, pz + 0.12, pz + 0.7, 'stone')
        box(W, f.F, a + 0.18, b - 0.18, 0.03, 0.031, pz + 0.2, pz + 0.62, 'wall')
    weeds(CL, f.F(6.9, 0.35, pz + 0.85 + 0.06), rnd, size=0.35, n=40)
    weeds(CL, f.F(1.1, 0.4, cz + ch - 0.02), rnd, size=0.3, n=30)
    B2.mass(W, S, x0, x1, pz, pz)
    downpipe(I, f, L - 0.05, pz)
    return mb, f, pz + 0.85


# ======================================================================== house B
def house_b(x0, x1, rnd):
    mb, (W, S, O, WD, G, I, IN, GR, CL) = mbs('B')
    f = mkF(x0, x1)
    L = f.L
    SC, AD, ZS, CZ, ZE = 0.7, 3.4, 4.2, 6.1, 7.2
    cus = [2.275, 6.125]
    ops = [dict(u0=0.7, u1=3.85, z0=ZS, zs=ZS, kind='round'), dict(u0=4.55, u1=7.7, z0=ZS, zs=ZS, kind='round')]
    holed(W, f.F, 0.0, 4.2, ZS, ZE, ops[0], 'rust')
    holed(W, f.F, 4.2, L, ZS, ZE, ops[1], 'rust')
    Fb = Frame(f.F(L, -SC, 0), -f.F.X, -f.F.N)
    for (a, b), op in (((0.0, 4.2), ops[0]), ((4.2, L), ops[1])):
        ob = dict(op, u0=L - op['u1'], u1=L - op['u0'])
        holed(W, Fb, L - b, L - a, ZS, CZ, ob, 'rust')
        soffit(W, f.F, op, 0.0, -SC, 'reveal')
    piers = [(0.0, 0.7), (3.85, 4.55), (7.7, L)]
    for a, b in piers:
        box(W, f.F, a, b, -SC, 0.0, 0.0, ZS, 'rust')
        box(S, f.F, a - 0.02, b + 0.02, -SC - 0.06, 0.1, 0.0, 0.55, 'stone')
        box(S, f.F, a - 0.02, b + 0.02, -SC - 0.04, 0.07, 0.55, 0.62, 'stone')
        for k in range(8):
            zb = 0.62 + k * 0.44
            zt = min(zb + 0.42, ZS - 0.2)
            if zt - zb > 0.15:
                P.rblock(S, f.F, a + 0.02, b - 0.02, zb + 0.02, zt, 0.06, 0.025, 'rust')
        box(S, f.F, a - 0.04, b + 0.04, -SC - 0.04, 0.12, ZS - 0.2, ZS, 'stone')
    for i, op in enumerate(ops):
        cu = (op['u0'] + op['u1']) / 2
        R0, zs = (op['u1'] - op['u0']) / 2, op['zs']
        nv = 13
        for k in range(nv):
            a0, a1 = math.pi * k / nv, math.pi * (k + 1) / nv
            r1 = R0 + (0.55 if k == nv // 2 else 0.42)
            pts = [(cu + math.cos(a) * r, zs + math.sin(a) * r) for a, r in ((a0 + 0.012, R0), (a1 - 0.012, R0), (a1 - 0.012, r1), (a0 + 0.012, r1))]
            if i == 1 and k == 2:
                continue          # a voussoir has dropped out
            prism(S, f.F, pts, 0.0, 0.07 if k != nv // 2 else 0.14, 'rust')
        if i == 1:
            brick_patch(S, f.F, cu - R0 * 0.62, zs + R0 * 0.62, 0.3, 0.2, rnd)
        hm = orn.mascaron(0.56, 0.52) if i == 0 else orn.keystone(0.36, 0.52)
        orn.emit(O, f.F, hm, 'orn', cu, zs + R0 + 0.04, w0=0.14, depth=1.5)
    portal_inside(W, WD, GR, IN, G, I, f, L, SC, AD, CZ, rnd,
                  [('open', op_(2.1, 1.9, 0.08, 3.0, 'seg', 0.2)), ('door', op_(6.3, 1.9, 0.08, 3.0, 'seg', 0.2))])
    # entablature and the long balcony on big consoles with a broken stone balustrade
    sweep(S, [f.xy(0.0), f.xy(L)], FRIEZE_MOULD, 'stone', z0=6.15)
    P.quad(W, f.F, 0, L, ZE - 1.0, ZE, 'rust')
    for u in (0.35, 4.2, L - 0.35):
        P.console(S, O, f.xy(u), (f.d.x, f.d.y), (f.n.x, f.n.y), ZE - 0.3, width=0.3, depth=0.85, height=0.85, leaf=True)
    for u in (2.1, 6.3):
        P.console(S, None, f.xy(u), (f.d.x, f.d.y), (f.n.x, f.n.y), ZE - 0.3, width=0.22, depth=0.85, height=0.6)
    wl = [f.xy(0.04), f.xy(L - 0.04)]
    fr = [f.xy(0.04, 0.95), f.xy(L - 0.04, 0.95)]
    P.slab(S, wl, fr, ZE, 'floor', 'stone', thick=0.3)
    path = [f.xy(0.2, 0.0), f.xy(0.2, 0.8), f.xy(L - 0.2, 0.8), f.xy(L - 0.2, 0.0)]
    balustrade(S, path, ZE, 1.0, rnd, posts=[0.8, 0.8 + 4.0, 0.8 + (L - 0.4)], missing=0.16)
    weeds(CL, f.F(5.0, 0.75, ZE + 0.01), rnd, size=0.4, n=50)
    # ---- F1 (7.2 - 13.0): tall flat-headed windows under segmental pediments
    ops1 = [op_(cu, 1.6, 7.3, 11.5, 'flat') for cu in cus]
    for (u0, u1), op in zip(((0.0, 4.2), (4.2, L)), ops1):
        cu = (op['u0'] + op['u1']) / 2
        P.wall_cell(W, f.F, u0, u1, ZE, 13.0, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        # eared architrave: small crossettes at the top corners
        for ua, ub in ((op['u0'] - 0.31, op['u0'] - 0.15), (op['u1'] + 0.15, op['u1'] + 0.31)):
            box(S, f.F, ua, ub, 0.0, 0.075, op['zs'] - 0.12, op['zs'] + 0.19, 'stone')
        casement(WD, G, IN, f.F, op, rnd, 'wood', transom=10.5, rows=4, broken=0.12,
                 angs=(math.radians(85), math.radians(95)) if cu < 3 else (0.0, math.radians(40)))
        hood_seg(S, O, f, op)
        sweep(S, [f.xy(op['u0'] - 0.2), f.xy(op['u1'] + 0.2)], SILL, 'stone', z0=op['z0'] - 0.1)
    # rusticated quoins on the corners of the upper storey
    for k in range(11):
        zb = ZE + 0.15 + k * 0.5
        if zb + 0.46 > 12.95:
            break
        wq = 0.75 if k % 2 == 0 else 0.5
        P.rblock(S, f.F, 0.02, wq, zb, zb + 0.46, 0.06, 0.025, 'rust')
        P.rblock(S, f.F, L - wq, L - 0.02, zb, zb + 0.46, 0.06, 0.025, 'rust')
    orn.emit(O, f.F, orn.cartouche(0.95, 1.15, crest=True), 'orn', 4.2, 9.0, w0=0.0, depth=1.6)
    brick_patch(S, f.F, 1.0, 12.3, 0.35, 0.22, rnd)
    brick_patch(S, f.F, 7.4, 9.0, 0.22, 0.4, rnd)
    brick_patch(S, f.F, 3.3, 7.9, 0.4, 0.18, rnd)
    # ---- crown: frieze, dentils, cornice with a fallen stretch, crumbling parapet
    P.quad(W, f.F, 0, L, 13.0, 14.3, 'wall')
    sweep(S, [f.xy(0.0), f.xy(L)], FRIEZE_MOULD, 'stone', z0=12.95)
    for cu in cus:
        orn.emit(O, f.F, orn.swag_panel(1.8, 0.32), 'orn', cu, 13.06, w0=0.0, depth=0.8)
    dentils(S, f, 13.42, 13.5, 0.2, a=0.0, b=4.6)
    dentils(S, f, 13.42, 13.5, 0.2, a=6.0, b=L)
    cz = 13.55
    broken_front(S, f, rnd, CORN_M, cz, 15.0, gaps=[(4.75, 5.9)], p_breaks=[(2.6, 3.9, 0.35), (4.6, 6.3, 0.1)])
    crown_loop(S, x0, x1, CORN_M, cz, exposed=(False, False))
    pz = cz + max(z for w, z in CORN_M)
    side_parapets(S, x0, x1, pz, 15.0 - pz, (False, False))
    weeds(CL, f.F(5.3, 0.25, pz - 0.05), rnd, size=0.55, n=110, droop=0.4)
    weeds(CL, f.F(1.6, -0.15, 15.0 + 0.08), rnd, size=0.3, n=30)
    B2.mass(W, S, x0, x1, pz, pz)
    downpipe(I, f, 0.05, pz)
    return mb, f, 15.0


# ======================================================================== house C
def house_c(x0, x1, rnd):
    mb, (W, S, O, WD, G, I, IN, GR, CL) = mbs('C')
    f = mkF(x0, x1)
    L = f.L
    bw = L / 4
    bays = [(i * bw, (i + 1) * bw) for i in range(4)]
    cus = [(a + b) / 2 for a, b in bays]
    # ---- raised ground floor (0 - 4.8): plinth, doors on stone steps, grilled / boarded windows
    gkind = ['door', 'boarded', 'win', 'open']          # u = 0 is the right end
    ops = []
    for k, cu in zip(gkind, cus):
        if k in ('door', 'open'):
            ops.append(op_(cu, 1.7, 0.75, 3.75, 'seg', 0.16))
        else:
            ops.append(op_(cu, 1.5, 1.35, 3.6, 'seg', 0.14))
    for (u0, u1), op in zip(bays, ops):
        P.wall_cell(W, f.F, u0, u1, 0.0, 4.8, op, 'rust', room_mb=IN, depth=0.5)
    box(S, f.F, 0.0, L, 0.0, 0.1, 0.0, 0.72, 'stone')
    sweep(S, [f.xy(-0.01), f.xy(L + 0.01)], [(0, 0), (0.15, 0), (0.15, 0.05), (0.11, 0.09), (0, 0.09)], 'stone', z0=0.72)
    for k, op, cu in zip(gkind, ops, cus):
        P.surround(S, f.F, op, P.ARCHITRAVE)
        keystone(O, f.F, op, 0.26, 0.36, 0.06)
        if k in ('door', 'open'):
            P.door_joinery(WD, G, f.F, dict(op, kind='flat'), rnd, open_=(k == 'open'))
            ol = arch_outline(op['u0'], op['u1'], op['z0'], op['zs'], 'seg', op['rise'])
            head = sorted([p for p in offset_outline(ol, -0.1) if p[1] >= op['zs'] - 1e-4], key=lambda p: p[0])
            poly = [(head[0][0], op['zs'] + 0.06), (head[-1][0], op['zs'] + 0.06)] + [(u, max(z, op['zs'] + 0.065)) for u, z in head[::-1]]
            G.add([f.F(u, -0.24, z) for u, z in poly], [tuple(range(len(poly)))], 'glass2')
            ring(WD, f.F, ol, offset_outline(ol, -0.1), -0.3, -0.16, 'door')
            # three stone steps out onto the pavement
            for s in range(3):
                box(S, f.F, op['u0'] - 0.25 + 0.04 * s, op['u1'] + 0.25 - 0.04 * s, 0.1, 0.1 + 0.9 - 0.3 * s, 0.25 * s, 0.25 * (s + 1), 'stone')
        elif k == 'win':
            P.window_joinery(WD, G, IN, f.F, op, rnd, curtain=True)
            reja_seg(I, f.F, op)
            sweep(S, [f.xy(op['u0'] - 0.16), f.xy(op['u1'] + 0.16)], SILL, 'stone', z0=op['z0'] - 0.1)
        else:
            boarded(WD, f.F, op, rnd)
            sweep(S, [f.xy(op['u0'] - 0.16), f.xy(op['u1'] + 0.16)], SILL, 'stone', z0=op['z0'] - 0.1)
        if k in ('win', 'boarded'):
            # cellar vent below the window
            box(I, f.F, cu - 0.22, cu + 0.22, 0.1, 0.11, 0.25, 0.5, 'iron')
            for t in range(6):
                uu = cu - 0.2 + 0.08 * t
                box(I, f.F, uu - 0.01, uu + 0.01, 0.11, 0.13, 0.25, 0.5, 'iron')
    for (u0, u1) in bays[1:]:
        P.pilaster(S, O, f.F, u0, 0.72, 4.55, wd=0.42, capital=False, fluted=False)
    for u in (0.22, L - 0.22):
        P.pilaster(S, O, f.F, u, 0.72, 4.55, wd=0.42, capital=False, fluted=False)
    brick_patch(S, f.F, 9.2, 1.0, 0.5, 0.25, rnd)
    brick_patch(S, f.F, 13.2, 4.2, 0.35, 0.2, rnd)
    # ---- mezzanine (4.8 - 7.0): stained-glass lunettes
    sweep(S, [f.xy(-0.01), f.xy(L + 0.01)], P.BELT, 'stone', z0=4.6)
    lstate = ['glass', 'boarded', 'glass', 'iron']
    for (u0, u1), cu, st in zip(bays, cus, lstate):
        op = dict(u0=cu - 0.95, u1=cu + 0.95, z0=5.0, zs=5.12, kind='round')
        P.wall_cell(W, f.F, u0, u1, 4.8, 7.0, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHIVOLT)
        keystone(O, f.F, op, 0.3, 0.42, 0.08)
        lunette(WD, G, f.F, op, rnd, st)
        sweep(S, [f.xy(op['u0'] - 0.12), f.xy(op['u1'] + 0.12)], SILL, 'stone', z0=op['z0'] - 0.1)
    sweep(S, [f.xy(-0.01), f.xy(L + 0.01)], P.BELT, 'stone', z0=6.82)
    # ---- F1 (7.0 - 12.8): tall arched windows on single stone balconies
    ZB = 7.3
    styles = [('wood', 'louvre', None), ('wood', 'glazed', None), ('paint_b', 'glazed', 'laundry'), ('wood', 'louvre', 'gone')]
    for (u0, u1), cu, (mat, kind, extra) in zip(bays, cus, styles):
        op = op_(cu, 1.5, ZB + 0.04, 11.1)
        P.wall_cell(W, f.F, u0, u1, 7.0, 12.8, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        if kind == 'louvre':
            if extra == 'gone':   # one leaf has fallen off: only the left one, open
                P.louvre_leaf(WD, f.F, op['u0'] + 0.075, op['z0'] + 0.04, 0.675, op['zs'] - 0.085 - op['z0'], +1, math.radians(70), 'wood')
                ol = arch_outline(op['u0'], op['u1'], op['z0'], op['zs'])
                ring(WD, f.F, ol, offset_outline(ol, -0.075), -0.25, -0.14, 'wood')
                box(WD, f.F, op['u0'] + 0.075, op['u1'] - 0.075, -0.24, -0.15, op['zs'] - 0.045, op['zs'] + 0.035, 'wood')
                P.mediopunto(WD, G, f.F, cu, op['zs'] + 0.035, 0.675)
            else:
                P.window_joinery(WD, G, IN, f.F, op, rnd, curtain=False, leaf_mat=mat)
        else:
            casement(WD, G, IN, f.F, op, rnd, mat, rows=5, broken=0.05,
                     angs=(math.radians(88), math.radians(80)) if extra == 'laundry' else (0.0, math.radians(75)))
        if extra == 'laundry':
            # red and white washing hung on a line across the open window
            for k, (uu, col) in enumerate(((cu - 0.45, 'cloth_r'), (cu - 0.05, 'cloth_r'), (cu + 0.35, 'cloth_w'))):
                wd, dr = 0.34, rnd.uniform(0.45, 0.7)
                pts = [f.F(uu + wd * s, 0.0 + 0.02 * math.sin(s * 6 + k) * t, 10.4 - dr * t) for t in (0, 0.5, 1) for s in (0, 0.5, 1)]
                CL.add(pts, [(0, 1, 4, 3), (1, 2, 5, 4), (3, 4, 7, 6), (4, 5, 8, 7)], col)
            P.tube(I, [f.F(op['u0'] + 0.05, 0.0, 10.42), f.F(op['u1'] - 0.05, 0.0, 10.42)], 0.004, 'iron', 3)
        arch_band(S, f.F, cu, op['zs'], 0.95, HOOD_ARCH[:8] + [(0.23, 0.0)], 'stone')
        keystone(O, f.F, op, 0.32, 0.5, 0.1)
        stone_balcony(S, O, f, cu - 1.2, cu + 1.2, ZB, 0.75, rnd, [cu - 0.95, cu + 0.95], thick=0.24,
                      missing=0.08 if cu > 8 else 0.0, cw=0.2, cd=0.62, ch=0.62)
    laundry(CL, I, f, cus[1] - 1.0, cus[1] + 1.0, ZB, 0.75, rnd)
    plant(CL, f.F, cus[0] - 0.7, 0.4, ZB, rnd, big=0.9)
    plant(CL, f.F, cus[2] + 0.7, 0.4, ZB, rnd, big=0.8, hang=True)
    for u in [0.3] + [b for a, b in bays[:-1]] + [L - 0.3]:
        P.pilaster(S, O, f.F, u, 7.05, 12.6, wd=0.44, capital=True, cap_h=0.45, fluted=False)
    brick_patch(S, f.F, 2.0, 12.15, 0.45, 0.2, rnd)
    brick_patch(S, f.F, 9.5, 8.6, 0.3, 0.5, rnd)
    brick_patch(S, f.F, 14.6, 10.2, 0.25, 0.6, rnd)
    # ---- crown: frieze, dentils, cornice in pieces, parapet half collapsed at the right end
    P.quad(W, f.F, 0, L, 12.8, 14.1, 'wall')
    sweep(S, [f.xy(-0.01), f.xy(L + 0.01)], FRIEZE_MOULD, 'stone', z0=12.75)
    rinceaux = B2.rinceaux
    rinceaux(O, f, [b for a, b in bays[:-1]], 12.83, 0.34, rnd)
    for a, b in ((0.0, 1.8), (3.5, 10.4), (11.4, L)):
        dentils(S, f, 13.18, 13.26, 0.2, a=a, b=b)
    cz = 13.3
    broken_front(S, f, rnd, CORN_M, cz, 14.8, gaps=[(1.9, 3.4), (10.5, 11.3)],
                 p_breaks=[(0.0, 4.2, 0.15), (10.2, 11.6, 0.45)])
    crown_loop(S, x0, x1, CORN_M, cz, exposed=(False, True))
    pz = cz + max(z for w, z in CORN_M)
    side_parapets(S, x0, x1, pz, 14.8 - pz, (False, True))
    weeds(CL, f.F(7.6, 0.1, 14.8 + 0.05), rnd, size=2.0, n=420, tree=True)
    weeds(CL, f.F(2.6, 0.3, pz - 0.05), rnd, size=0.45, n=70, droop=0.5)
    weeds(CL, f.F(11.0, 0.3, pz - 0.05), rnd, size=0.35, n=50, droop=0.3)
    weeds(CL, f.F(cus[3], 0.62, ZB + 0.01), rnd, size=0.3, n=30)
    B2.mass(W, S, x0, x1, pz, pz)
    downpipe(I, f, 0.05, pz)
    downpipe(I, f, L - 0.05, pz)
    return mb, f, 14.8


def build(seed=21):
    rnd = random.Random(seed)
    out = []
    fns = {'A': house_a, 'B': house_b, 'C': house_c}
    for h, x0, x1 in ROW:
        P.ROOM_U = (0.12, x1 - x0 - 0.12)
        mb, f, top = fns[h](x0, x1, rnd)
        P.ROOM_U = None
        out.append((h, mb, top))
    ex = MB('row_extra')
    X0, X1 = ROW[0][1], ROW[-1][2]
    cables(ex, [X0 + 0.4, 8.4, 16.8, 24.6, X1 - 0.3], 4.95, 0.28)
    # bunting, as in the photo: across the portals, over the balconies, and up to house A's top
    bunting(ex, ex, [(0.3, -0.42, 6.75), (8.4, -1.02, 6.55), (16.6, -1.02, 6.6)], rnd)
    bunting(ex, ex, [(0.3, -0.62, 9.6), (8.4, -1.15, 9.35), (16.8, -1.15, 9.45), (24.6, -0.95, 9.3), (32.1, -0.95, 9.45)], rnd)
    bunting(ex, ex, [(17.0, -0.8, 6.5), (24.6, -0.8, 6.42), (32.1, -0.8, 6.55)], rnd)
    bunting(ex, ex, [(0.6, -0.55, 13.6), (8.2, -0.6, 13.2), (16.6, -0.75, 12.6)], rnd)
    return out, ex
