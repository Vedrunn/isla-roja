# Architectural parts: wall cells with openings, joinery (louvred persianas,
# mediopunto fanlights, panelled doors), balustrades, iron railings, consoles,
# pilasters, moldings.
import math, random
from geo import (V, MB, Frame, box, prism, lathe, sweep, path_frames, resample, bulge,
                 arch_outline, arch_top, offset_outline, ring, outline_profile_frame, offset_path)
import ornament as orn

ROOM_U = None   # (lo, hi): keep the rooms behind openings inside this range of u (set per house by building02)
LOD = {'far': False, 'game': False}   # game: lighter balusters, brackets and ironwork   # far LOD: flat shutter leaves, solid balustrade panels, no ironwork scrolls


def quad(mb, F, u0, u1, z0, z1, mat, w=0.0):
    mb.add([F(u0, w, z0), F(u1, w, z0), F(u1, w, z1), F(u0, w, z1)], [(0, 1, 2, 3)], mat)


def bar(mb, F, a, b, wd, w0, w1, mat):
    """Box from point a to b (u,z) in the facade plane, `wd` wide, w0..w1 deep."""
    a, b = V(a), V(b)
    d = (b - a)
    L = d.length
    if L < 1e-6:
        return
    d /= L
    p = V((-d.y, d.x)) * (wd / 2)
    pts = [a - p, b - p, b + p, a + p]
    P = [F(q.x, w, q.y) for w in (w0, w1) for q in pts]
    faces = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    mb.add(P, faces, mat)


def tube(mb, pts3, r, mat, sides=6, caps=True):
    """Round bar along a 3D polyline."""
    P = []
    n = len(pts3)
    prev = None
    for i in range(n):
        p = V(pts3[i])
        if i == 0:
            t = (V(pts3[1]) - p)
        elif i == n - 1:
            t = (p - V(pts3[i - 1]))
        else:
            t = (V(pts3[i + 1]) - V(pts3[i - 1]))
        t.normalize()
        if prev is None:
            ref = V((0, 0, 1)) if abs(t.z) < 0.9 else V((1, 0, 0))
            a = t.cross(ref).normalized()
        else:
            a = (prev - t * prev.dot(t)).normalized()
        b = t.cross(a)
        prev = a
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            P.append(p + (a * math.cos(ang) + b * math.sin(ang)) * r)
    faces = []
    for i in range(n - 1):
        for k in range(sides):
            k1 = (k + 1) % sides
            faces.append((i * sides + k, i * sides + k1, (i + 1) * sides + k1, (i + 1) * sides + k))
    if caps:
        faces.append(tuple(reversed(range(sides))))
        faces.append(tuple(range((n - 1) * sides, n * sides)))
    mb.add(P, faces, mat)


# ------------------------------------------------------------ profiles
def ogee(p0, p1, n=6, rev=False):
    """S-curve between two (w,z) points (cyma recta)."""
    out = []
    for i in range(1, n + 1):
        t = i / n
        s = (1 - math.cos(math.pi * t)) / 2
        if rev:
            out.append((p0[0] + (p1[0] - p0[0]) * s, p0[1] + (p1[1] - p0[1]) * t))
        else:
            out.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * s))
    return out


def quarter(p0, p1, n=5, convex=True):
    out = []
    for i in range(1, n + 1):
        a = math.pi / 2 * i / n
        if convex:   # ovolo: goes out first then up
            out.append((p0[0] + (p1[0] - p0[0]) * math.sin(a), p0[1] + (p1[1] - p0[1]) * (1 - math.cos(a))))
        else:        # cove: goes up first then out
            out.append((p0[0] + (p1[0] - p0[0]) * (1 - math.cos(a)), p0[1] + (p1[1] - p0[1]) * math.sin(a)))
    return out


def prof(*parts):
    pts = []
    for p in parts:
        if isinstance(p, tuple):
            pts.append(p)
        else:
            pts.extend(p)
    return pts


BELT = prof((0, 0), (0.07, 0.0), (0.07, 0.05), quarter((0.07, 0.05), (0.12, 0.1), 4, False),
            (0.15, 0.1), (0.15, 0.17), quarter((0.15, 0.17), (0.2, 0.22), 4, True), (0.2, 0.26), (0, 0.26))

CROWN = prof((0, 0), (0.08, 0), (0.08, 0.1), (0.1, 0.12), (0.1, 0.24), (0.13, 0.27), (0.13, 0.3), (0.03, 0.3),
             (0.03, 0.78),
             quarter((0.03, 0.78), (0.2, 0.88), 5, True), (0.22, 0.9), (0.22, 1.0),
             ogee((0.22, 1.0), (0.34, 1.07), 5), (0.34, 1.08), (0.88, 1.1), (0.88, 1.28),
             (0.9, 1.3), ogee((0.9, 1.3), (1.0, 1.42), 6, rev=True), (1.0, 1.46), (0.0, 1.46))

SLAB_EDGE = prof((-0.05, 0.0), (0.03, 0.0), (0.03, -0.04), quarter((0.03, -0.04), (0.0, -0.08), 3, True),
                 (0.0, -0.13), ogee((0.0, -0.13), (-0.1, -0.24), 5, rev=True), (-0.14, -0.26), (-0.3, -0.26))

BALUSTER = [(0.0, 0), (0.07, 0), (0.07, 0.045), (0.058, 0.055), (0.058, 0.075), (0.047, 0.09), (0.052, 0.12),
            (0.075, 0.19), (0.082, 0.24), (0.074, 0.3), (0.05, 0.37), (0.034, 0.42), (0.03, 0.45), (0.036, 0.47),
            (0.054, 0.49), (0.054, 0.515), (0.068, 0.53), (0.068, 0.56), (0.0, 0.56)]

BALUSTER_G = [(0.0, 0), (0.07, 0), (0.07, 0.05), (0.05, 0.09), (0.078, 0.2), (0.08, 0.25), (0.05, 0.37), (0.031, 0.44),
              (0.054, 0.49), (0.068, 0.53), (0.068, 0.56), (0.0, 0.56)]

URN = [(0, 0), (0.17, 0), (0.17, 0.06), (0.1, 0.09), (0.07, 0.15), (0.1, 0.2), (0.2, 0.3), (0.23, 0.4), (0.2, 0.5),
       (0.14, 0.56), (0.17, 0.6), (0.17, 0.64), (0.09, 0.66), (0.06, 0.72), (0.08, 0.78), (0.04, 0.85), (0.012, 0.92),
       (0, 0.93)]

FINIAL = [(0, 0), (0.3, 0), (0.3, 0.12), (0.2, 0.18), (0.14, 0.3), (0.2, 0.4), (0.33, 0.55), (0.36, 0.7), (0.3, 0.85),
          (0.18, 0.95), (0.1, 1.0), (0.12, 1.05), (0.2, 1.15), (0.22, 1.3), (0.18, 1.42), (0.1, 1.5), (0.04, 1.62),
          (0.05, 1.7), (0.02, 1.95), (0, 2.0)]

COLUMN_BASE = [(0, 0), (0.32, 0), (0.32, 0.08), (0.3, 0.1), quarter((0.3, 0.1), (0.27, 0.18), 3, True)[-1], (0.26, 0.2),
               (0.25, 0.22), (0.28, 0.26), (0.28, 0.3), (0.24, 0.34)]


# ------------------------------------------------------------ walls
def wall_cell(mb, F, u0, u1, z0, z1, op, mat, rev_mat='reveal', depth=0.42, room=True, room_mb=None):
    """Wall rectangle with an opening `op` = dict(u0,u1,z0,zs,kind,rise)."""
    if op is None:
        quad(mb, F, u0, u1, z0, z1, mat)
        return None
    ou0, ou1, oz0, zs = op['u0'], op['u1'], op['z0'], op['zs']
    kind, rise = op.get('kind', 'round'), op.get('rise')
    ol = arch_outline(ou0, ou1, oz0, zs, kind, rise)
    quad(mb, F, u0, ou0, z0, z1, mat)
    quad(mb, F, ou1, u1, z0, z1, mat)
    if oz0 > z0 + 1e-4:
        quad(mb, F, ou0, ou1, z0, oz0, mat)
    arch = ol[2:]  # (ou1,zs) .. arch .. (ou0,zs)
    P = []
    for u, z in arch:
        P.append(F(u, 0, z))
        P.append(F(u, 0, z1))
    faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(arch) - 1)]
    mb.add(P, faces, mat)
    prism(mb, F, ol, -depth, 0.0, rev_mat, caps=False)
    if room:
        rm = room_mb or mb
        top = arch_top(ou0, ou1, zs, kind, rise)
        rb = (ou0 - 0.8, ou1 + 0.8, oz0 - 0.02, max(top + 0.6, z1 - 0.05))
        u_a, u_b, z_a, z_b = rb
        if ROOM_U:
            u_a, u_b = max(u_a, ROOM_U[0]), min(u_b, ROOM_U[1])
        wa, wb = -depth - 0.001, -depth - 3.6
        P = [F(u, w, z) for z in (z_a, z_b) for w in (wa, wb) for u in (u_a, u_b)]
        faces = [(0, 1, 3, 2), (4, 6, 7, 5), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        rm.add(P, faces, 'interior')
        # back wall of the room, a bit of light picture/plaster variation
        rm.add([F(u_a, wa, z_a), F(u_b, wa, z_a), F(u_b, wa, ou0 * 0 + oz0 + 0.001), F(u_a, wa, oz0 + 0.001)], [(0, 1, 2, 3)], 'interior')
        # the wall around the opening seen from inside (fill between reveal and room box front)
        o_in = [(u_a, z_a), (u_b, z_a), (u_b, z_b), (u_a, z_b)]
        _ring_rect(rm, F, o_in, ol, wa, 'interior')
    return ol


def _ring_rect(mb, F, rect, ol, w, mat):
    (ua, za), (ub, _), (_, zb), _ = rect
    ou0 = min(p[0] for p in ol); ou1 = max(p[0] for p in ol)
    oz0 = min(p[1] for p in ol); top = max(p[1] for p in ol)
    quad(mb, F, ua, ou0, za, zb, mat, w)
    quad(mb, F, ou1, ub, za, zb, mat, w)
    zs = ol[2][1]
    arch = ol[2:]
    P = []
    for u, z in arch:
        P.append(F(u, w, z)); P.append(F(u, w, zb))
    mb.add(P, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(arch) - 1)], mat)


# ------------------------------------------------------------ joinery
SG_OUT = ['sg_red', 'sg_blue', 'sg_amber', 'sg_green', 'sg_blue', 'sg_red', 'sg_amber', 'sg_green']
SG_IN = ['sg_amber', 'sg_clear', 'sg_amber', 'sg_clear']


def louvre_leaf(mb, F, hu, z0, lw, lh, side, ang, mat='wood', glass_mb=None):
    """One persiana leaf. Hinge at u=hu on the jamb; `side` +1 leaf extends to +u.
    ang: 0 closed, >0 opened inward (towards -N) in radians."""
    X = F.X * math.cos(ang) * side - F.N * math.sin(ang)
    N = F.N * math.cos(ang) + F.X * side * math.sin(ang)
    o = F(hu, -0.19, z0)
    L = Frame(o, X, N)
    t = 0.022
    st = 0.065
    if LOD['far']:
        box(mb, L, 0, lw, -t, t, 0, lh, mat)
        return
    # stiles and rails
    box(mb, L, 0, st, -t, t, 0, lh, mat)
    box(mb, L, lw - st, lw, -t, t, 0, lh, mat)
    box(mb, L, st, lw - st, -t, t, 0, 0.17, mat)
    box(mb, L, st, lw - st, -t, t, lh - 0.08, lh, mat)
    mid = lh * 0.42
    box(mb, L, st, lw - st, -t, t, mid - 0.04, mid + 0.04, mat)
    # louvres, tilted 38 degrees
    tl = math.radians(38)
    cN, cZ = L.N * math.cos(tl) + L.Z * math.sin(tl), -L.N * math.sin(tl) + L.Z * math.cos(tl)
    for (za, zb) in ((0.17, mid - 0.04), (mid + 0.04, lh - 0.08)):
        n = int((zb - za) / (0.062 if LOD['game'] else 0.052))
        for i in range(n):
            zc = za + (i + 0.5) * (zb - za) / n
            c = L(0, 0, zc)
            P = []
            for hd in (-0.026, 0.026):
                for ht in (-0.0055, 0.0055):
                    for u in (st, lw - st):
                        P.append(c + L.X * u + cN * hd + cZ * ht)
            mb.add(P, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6)], mat)
    # small iron handle
    box(mb, L, lw - 0.1, lw - 0.085, t, t + 0.025, lh * 0.45, lh * 0.52, 'iron')


def mediopunto(mbw, mbg, F, cu, zs, R, w=-0.19):
    """Semicircular stained-glass fanlight: 8 outer + 4 inner sectors, wooden muntins."""
    rm = R * 0.45
    seg = 6
    for i in range(8):
        a0, a1 = math.pi * i / 8, math.pi * (i + 1) / 8
        outer = [(cu + R * math.cos(a0 + (a1 - a0) * k / seg), zs + R * math.sin(a0 + (a1 - a0) * k / seg)) for k in range(seg + 1)]
        inner = [(cu + rm * math.cos(a0 + (a1 - a0) * k / seg), zs + rm * math.sin(a0 + (a1 - a0) * k / seg)) for k in range(seg + 1)]
        pts = outer + inner[::-1]
        mbg.add([F(u, w, z) for u, z in pts], [tuple(range(len(pts)))], SG_OUT[i])
    for i in range(4):
        a0, a1 = math.pi * i / 4, math.pi * (i + 1) / 4
        pts = [(cu, zs)] + [(cu + rm * math.cos(a0 + (a1 - a0) * k / seg), zs + rm * math.sin(a0 + (a1 - a0) * k / seg)) for k in range(seg + 1)]
        mbg.add([F(u, w, z) for u, z in pts], [tuple(range(len(pts)))], SG_IN[i])
    for i in range(1, 8):
        a = math.pi * i / 8
        r0 = rm if i % 2 else 0
        bar(mbw, F, (cu + r0 * math.cos(a), zs + r0 * math.sin(a)), (cu + R * math.cos(a), zs + R * math.sin(a)), 0.03, w - 0.02, w + 0.02, 'wood')
    arc = [(cu + rm * math.cos(math.pi * k / 24), zs + rm * math.sin(math.pi * k / 24)) for k in range(25)]
    for k in range(24):
        bar(mbw, F, arc[k], arc[k + 1], 0.03, w - 0.02, w + 0.02, 'wood')


def seg_fanlight(mbw, mbg, F, ol_in, zs, w=-0.19):
    """Segmental-arch fanlight: glass in 4 coloured panes with vertical muntins."""
    top = [p for p in ol_in if p[1] >= zs - 1e-4]
    top.sort(key=lambda p: p[0])
    u0, u1 = top[0][0], top[-1][0]
    cols = ['sg_blue', 'sg_amber', 'sg_red', 'sg_amber', 'sg_blue']
    n = 5
    for i in range(n):
        a, b = u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n
        arc = [p for p in top if a - 1e-6 <= p[0] <= b + 1e-6]
        pts = [(a, zs)] + [(a, _arc_z(top, a))] + arc + [(b, _arc_z(top, b)), (b, zs)]
        mbg.add([F(u, w, z) for u, z in pts], [tuple(range(len(pts)))], cols[i % len(cols)])
        if i:
            bar(mbw, F, (a, zs), (a, _arc_z(top, a)), 0.03, w - 0.02, w + 0.02, 'wood')


def _arc_z(top, u):
    for i in range(len(top) - 1):
        (a, za), (b, zb) = top[i], top[i + 1]
        if a <= u <= b:
            t = (u - a) / (b - a) if b > a else 0
            return za + (zb - za) * t
    return top[-1][1]


def window_joinery(mbw, mbg, mbi, F, op, rnd, curtain=True, leaf_mat='wood'):
    ou0, ou1, oz0, zs = op['u0'], op['u1'], op['z0'], op['zs']
    kind, rise = op.get('kind', 'round'), op.get('rise')
    ol = arch_outline(ou0, ou1, oz0, zs, kind, rise)
    fw = 0.075
    inner = offset_outline(ol, -fw)
    ring(mbw, F, ol, inner, -0.25, -0.14, leaf_mat)
    box(mbw, F, ou0 + fw, ou1 - fw, -0.24, -0.15, zs - 0.045, zs + 0.035, leaf_mat)
    R = (ou1 - ou0) / 2 - fw
    cu = (ou0 + ou1) / 2
    if kind == 'round':
        mediopunto(mbw, mbg, F, cu, zs + 0.035, R)
    elif kind == 'seg':
        seg_fanlight(mbw, mbg, F, inner, zs + 0.035)
    # leaves
    lz0 = oz0 + 0.04
    lh = zs - 0.045 - lz0
    lw = (ou1 - ou0 - 2 * fw) / 2
    st = rnd.random()
    if st < 0.55:
        a0 = a1 = 0.0
    elif st < 0.8:
        a0, a1 = 0.0, math.radians(rnd.uniform(70, 105))
    else:
        a0, a1 = math.radians(rnd.uniform(60, 100)), math.radians(rnd.uniform(70, 110))
    louvre_leaf(mbw, F, ou0 + fw, lz0, lw, lh, +1, a0, leaf_mat)
    louvre_leaf(mbw, F.__class__(F.o, F.X, F.N), ou1 - fw, lz0, lw, lh, -1, a1, leaf_mat)
    if (a0 > 0 or a1 > 0):
        # glazed inner doors, pushed fully open, and a lace curtain
        if curtain:
            cz0, cz1 = lz0 + 0.1, zs - 0.1
            pts = []
            n = 14
            for i in range(n + 1):
                u = ou0 + fw + (ou1 - ou0 - 2 * fw) * i / n
                pts.append((u, -0.55 - 0.05 * math.sin(i * 1.3 + rnd.random())))
            P = [F(u, w, z) for z in (cz0, cz1) for u, w in pts]
            mbi.add(P, [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)], 'curtain')


def door_joinery(mbw, mbg, F, op, rnd, open_=False):
    """Ground floor portón: panelled double doors, iron sunburst fanlight."""
    ou0, ou1, oz0, zs = op['u0'], op['u1'], op['z0'], op['zs']
    kind = op.get('kind', 'round')
    ol = arch_outline(ou0, ou1, oz0, zs, kind, op.get('rise'))
    fw = 0.1
    inner = offset_outline(ol, -fw)
    ring(mbw, F, ol, inner, -0.3, -0.16, 'door')
    box(mbw, F, ou0 + fw, ou1 - fw, -0.29, -0.17, zs - 0.06, zs + 0.06, 'door')
    R = (ou1 - ou0) / 2 - fw
    cu = (ou0 + ou1) / 2
    if kind == 'round' and LOD['far']:
        pts = [(cu, zs + 0.06)] + [(cu + R * math.cos(math.pi * k / 12), zs + 0.06 + R * math.sin(math.pi * k / 12)) for k in range(13)]
        mbg.add([F(u, -0.24, z) for u, z in pts], [tuple(range(len(pts)))], 'glass')
    elif kind == 'round':
        # dark glass + iron sunburst
        pts = [(cu, zs + 0.06)] + [(cu + R * math.cos(math.pi * k / 24), zs + 0.06 + R * math.sin(math.pi * k / 24)) for k in range(25)]
        mbg.add([F(u, -0.24, z) for u, z in pts], [tuple(range(len(pts)))], 'glass')
        for i in range(1, 12):
            a = math.pi * i / 12
            bar(mbw, F, (cu + 0.18 * math.cos(a), zs + 0.06 + 0.18 * math.sin(a)), (cu + R * math.cos(a), zs + 0.06 + R * math.sin(a)), 0.018, -0.23, -0.2, 'iron')
        for rr in (0.18, R * 0.62):
            arc = [(cu + rr * math.cos(math.pi * k / 20), zs + 0.06 + rr * math.sin(math.pi * k / 20)) for k in range(21)]
            for k in range(20):
                bar(mbw, F, arc[k], arc[k + 1], 0.022, -0.23, -0.2, 'iron')
        # little scrolls between the rays
        for i in range(6):
            a = math.pi * (i + 0.5) / 6
            c = (cu + R * 0.8 * math.cos(a), zs + 0.06 + R * 0.8 * math.sin(a))
            NK = 5 if LOD['game'] else 10
            sp = [(c[0] + 0.07 * (1 - t) * math.cos(a + 5 * t), c[1] + 0.07 * (1 - t) * math.sin(a + 5 * t)) for t in [k / NK for k in range(NK + 1)]]
            for k in range(NK):
                bar(mbw, F, sp[k], sp[k + 1], 0.014, -0.225, -0.205, 'iron')
    # door leaves with raised panels
    lw = (ou1 - ou0 - 2 * fw) / 2
    lz0 = oz0
    lh = zs - 0.06 - lz0
    for side, hu in ((+1, ou0 + fw), (-1, ou1 - fw)):
        ang = math.radians(rnd.uniform(75, 95)) if open_ else 0.0
        X = F.X * math.cos(ang) * side - F.N * math.sin(ang)
        N = F.N * math.cos(ang) + F.X * side * math.sin(ang)
        L = Frame(F(hu, -0.23, lz0), X, N)
        box(mbw, L, 0, lw, -0.03, 0.03, 0, lh, 'door')
        # raised panels: 3 tall rows
        rows = [(0.15, lh * 0.3), (lh * 0.35, lh * 0.68), (lh * 0.73, lh - 0.15)]
        for za, zb in rows:
            box(mbw, L, 0.12, lw - 0.12, 0.03, 0.045, za, zb, 'door')
            box(mbw, L, 0.18, lw - 0.18, 0.045, 0.062, za + 0.06, zb - 0.06, 'door')
        box(mbw, L, lw - 0.16, lw - 0.13, 0.03, 0.08, lh * 0.45, lh * 0.5, 'iron')
        for kz in (0.25, 0.75):
            lathe(mbw, L, [(0, 0), (0.025, 0), (0.03, 0.01), (0, 0.025)], 8, 'iron', u=lw * 0.5, w=0.045, z=lh * kz)


# ------------------------------------------------------------ balconies
def baluster_run(mb, path, z0, h, mat, posts=(), step=0.21, clear=0.27, rail_w=0.3, post_w=0.38, urns=(), seg=10):
    """Stone balustrade along a plan path: plinth, balusters, posts, rail."""
    sweep(mb, path, [(-0.14, 0), (0.14, 0), (0.14, 0.1), (0.12, 0.12), (-0.12, 0.12), (-0.14, 0.1), (-0.14, 0)], mat, z0=z0, wofs=0)
    rt = z0 + h
    rail = [(-0.16, -0.12), (-0.13, -0.12), (-0.13, -0.09), (0.13, -0.09), (0.13, -0.12), (0.16, -0.12), (0.16, -0.06),
            (0.17, -0.04), (0.17, 0.0), (-0.17, 0.0), (-0.17, -0.04), (-0.16, -0.06), (-0.16, -0.12)]
    sweep(mb, path, rail, mat, z0=rt)
    # posts
    pts, tot = resample(path, 0.02)
    def at(s):
        i = min(len(pts) - 1, max(0, int(round(s / tot * (len(pts) - 1)))))
        return pts[i]
    post_s = sorted(set(list(posts) + [0.0, tot]))
    for s in post_s:
        p, d, n = at(s)
        F = Frame((p.x, p.y, 0), (d.x, d.y, 0), (n.x, n.y, 0))
        hw = post_w / 2
        box(mb, F, -hw - 0.03, hw + 0.03, -hw - 0.03, hw + 0.03, z0, z0 + 0.16, mat)
        box(mb, F, -hw, hw, -hw, hw, z0 + 0.16, rt - 0.12, mat)
        box(mb, F, -hw + 0.04, hw - 0.04, hw - 0.005, hw + 0.012, z0 + 0.26, rt - 0.24, mat)
        box(mb, F, -hw - 0.04, hw + 0.04, -hw - 0.04, hw + 0.04, rt - 0.12, rt + 0.03, mat)
        if s in urns:
            lathe(mb, F, URN, 14, 'orn', z=rt + 0.03, scale=1.0)
    # balusters
    bh = h - 0.12 - 0.12
    if LOD['far']:
        sweep(mb, path, [(-0.07, 0), (0.07, 0), (0.07, bh), (-0.07, bh), (-0.07, 0)], mat, z0=z0 + 0.12)
        return tot
    sc = bh / 0.56
    for a, b in zip(post_s[:-1], post_s[1:]):
        L = b - a - 2 * clear
        if L < 0.1:
            continue
        n = max(1, int(round(L / step)))
        for i in range(n + 1):
            s = a + clear + L * i / n
            p, d, nn = at(s)
            F = Frame((p.x, p.y, 0), (d.x, d.y, 0), (nn.x, nn.y, 0))
            lathe(mb, F, BALUSTER, seg, mat, z=z0 + 0.12, scale=1.0, sx=1.0, sy=1.0) if False else \
                lathe(mb, F, [(r * 1.0, hh * sc) for r, hh in (BALUSTER_G if LOD['game'] else BALUSTER)], seg, mat, z=z0 + 0.12)
    return tot


def iron_railing(mb, path, z0, h, rnd=None, step=0.115):
    """Wrought-iron balcony railing: rails, square bars, a band of C-scrolls."""
    tube(mb, [(x, y, z0 + 0.04) for x, y in path], 0.018, 'iron', 4)
    tube(mb, [(x, y, z0 + h) for x, y in path], 0.026, 'iron', 6)
    tube(mb, [(x, y, z0 + h - 0.16) for x, y in path], 0.012, 'iron', 4)
    tube(mb, [(x, y, z0 + 0.22) for x, y in path], 0.012, 'iron', 4)
    pts, tot = resample(path, step if not LOD['far'] else 0.6)
    for i, (p, d, n) in enumerate(pts):
        r = 0.02 if i in (0, len(pts) - 1) else 0.009
        if LOD['far']:
            tube(mb, [(p.x, p.y, z0 + 0.04), (p.x, p.y, z0 + h)], 0.015, 'iron', 3)
            continue
        tube(mb, [(p.x, p.y, z0 + 0.04), (p.x, p.y, z0 + h)], r, 'iron', 4, caps=not LOD['game'])
        if 0 < i < len(pts) - 1 and i % 2 == 1:
            # pair of C-scrolls between the two middle rails
            q0, d0 = p, d
            for sgn in (1, -1):
                zc = z0 + 0.22 + (h - 0.38) * (0.5 + sgn * 0.25)
                sp = []
                NS = 8 if LOD['game'] else 14
                for k in range(NS + 1):
                    t = k / NS
                    a = sgn * (math.pi * 0.5 + 4.2 * t)
                    rr = 0.055 * (1 - 0.7 * t)
                    off = math.cos(a) * rr
                    sp.append((q0.x + d0.x * off, q0.y + d0.y * off, zc + math.sin(a) * rr * sgn))
                tube(mb, sp, 0.007, 'iron', 3 if LOD['game'] else 4, caps=False)
    # finials on the end bars
    for p, d, n in (pts[0], pts[-1]):
        tube(mb, [(p.x, p.y, z0 + h), (p.x, p.y, z0 + h + 0.06)], 0.03, 'iron', 6)
    return tot


def slab(mb, wall_path, front_path, z_top, mat_top, mat_edge, thick=0.26):
    """Balcony slab: top polygon between wall line and front path, moulded front edge."""
    poly = list(front_path) + list(reversed(wall_path))
    P = [(x, y, z_top) for x, y in poly]
    mb.add(P, [tuple(range(len(P)))], mat_top)
    Pb = [(x, y, z_top - thick) for x, y in offset_path(front_path, -0.3)] + [(x, y, z_top - thick) for x, y in reversed(wall_path)]
    mb.add(Pb, [tuple(reversed(range(len(Pb))))], mat_edge)
    sweep(mb, front_path, SLAB_EDGE, mat_edge, z0=z_top)


CONSOLE = None


def console_outline(depth=0.62, height=0.58, n=10):
    """Side outline of an S-scroll console (w outward, z down from 0)."""
    pts = [(0.0, 0.0), (depth, 0.0), (depth, -0.05)]
    # top volute (front)
    cx, cz, r = depth - 0.08, -0.12, 0.075
    for i in range(n + 1):
        a = 0.0 - (math.pi * 1.25) * i / n
        rr = r * (1 - 0.25 * i / n)
        pts.append((cx + rr * math.cos(a), cz + rr * math.sin(a)))
    # long ogee down and back
    for i in range(1, n + 1):
        t = i / n
        pts.append((cx - r * 0.6 - (depth - 0.32) * t, cz - 0.05 - (height - 0.26) * (1 - math.cos(math.pi * t)) / 2 * 1.0 - 0.05 * t))
    # bottom volute (against wall)
    bx, bz, br = 0.13, -height + 0.1, 0.09
    a0 = math.atan2(pts[-1][1] - bz, pts[-1][0] - bx)
    for i in range(1, n + 1):
        a = a0 - math.pi * 1.1 * i / n
        pts.append((bx + br * math.cos(a), bz + br * math.sin(a)))
    pts.append((0.0, -height))
    return pts


def console(mb, mbo, p, t, n, z_top, width=0.24, depth=0.62, height=0.58, mat="stone", leaf=False):
    """Console bracket at plan point p, facing outward n, under z_top."""
    F = Frame((p[0], p[1], z_top), (n[0], n[1], 0), (t[0], t[1], 0))
    ol = console_outline(depth, height, n=(3 if LOD['far'] else 5) if LOD['game'] else 10)
    prism(mb, F, ol, -width / 2, width / 2, mat)
    if LOD['game'] and (LOD['far'] or width < 0.2):
        return
    # side recessed panel lines: a thinner core proud of both sides gives the scroll edge
    core = [(w * 0.92, z * 0.92) for w, z in ol]
    prism(mb, F, core, -width / 2 - 0.012, width / 2 + 0.012, mat)
    if leaf and mbo is not None:
        # acanthus leaf on the front face, hanging from the top volute
        hm = orn.HM(width * 0.9, height * 0.75, 0.008)
        hm.leaf(0, height * 0.75, -math.pi / 2, height * 0.7, width * 0.22, k=0.8, lobes=4)
        hm.leaf(-width * 0.12, height * 0.72, -math.pi / 2 - 0.35, height * 0.5, width * 0.14, curl=0.4, k=0.7)
        hm.mirror()
        hm.blur(1)
        Ff = Frame((p[0], p[1], 0), (-t[0], -t[1], 0), (n[0], n[1], 0))
        # place on the sloping front: approximate by a plane at w = depth*0.55
        orn.emit(mbo, Ff, hm, 'orn', 0.0, z_top - height * 0.85, w0=depth * 0.5, depth=0.8)


def pilaster(mb, mbo, F, u, z0, z1, wd=0.52, proj=0.1, capital=True, cap_h=0.5, fluted=True):
    hw = wd / 2
    box(mb, F, u - hw - 0.05, u + hw + 0.05, 0, proj + 0.05, z0, z0 + 0.12, 'stone')
    box(mb, F, u - hw - 0.03, u + hw + 0.03, 0, proj + 0.03, z0 + 0.12, z0 + 0.2, 'stone')
    top = z1 - (cap_h if capital else 0.12)
    box(mb, F, u - hw, u + hw, 0, proj, z0 + 0.2, top, 'stone')
    if fluted and not LOD['far']:
        nf = 5
        for i in range(nf):
            uu = u - hw + 0.08 + (wd - 0.16) * (i + 0.5) / nf
            # flutes: shallow raised fillets between imaginary grooves
            box(mb, F, uu - 0.022, uu + 0.022, proj, proj + 0.012, z0 + 0.35, top - 0.15, 'stone')
    if capital:
        box(mb, F, u - hw, u + hw, 0, proj, top, z1 - 0.1, 'stone')
        hm = orn.capital(wd + 0.06, cap_h - 0.1, 0.01)
        orn.emit(mbo, F, hm, 'orn', u, top, w0=proj, depth=1.0)
        box(mb, F, u - hw - 0.07, u + hw + 0.07, 0, proj + 0.07, z1 - 0.1, z1, 'stone')
    else:
        box(mb, F, u - hw - 0.04, u + hw + 0.04, 0, proj + 0.04, top, top + 0.06, 'stone')
        box(mb, F, u - hw - 0.06, u + hw + 0.06, 0, proj + 0.06, top + 0.06, z1, 'stone')


def surround(mb, F, op, profile, skip_bottom=True, mat='stone'):
    ol = arch_outline(op['u0'], op['u1'], op['z0'], op['zs'], op.get('kind', 'round'), op.get('rise'))
    # rotate so the bottom edge (index 0->1) is the open seam
    outline_profile_frame(mb, F, ol[1:] + ol[:1], profile, mat, closed=not skip_bottom)


ARCHITRAVE = [(0.0, 0.0), (0.0, 0.045), (0.035, 0.05), (0.06, 0.05), (0.07, 0.075), (0.12, 0.075), (0.13, 0.06),
              (0.15, 0.06), (0.17, 0.03), (0.19, 0.0)]
ARCHIVOLT = [(0.0, 0.0), (0.0, 0.06), (0.03, 0.08), (0.18, 0.08), (0.2, 0.05), (0.24, 0.05), (0.26, 0.0)]


def rblock(mb, F, u0, u1, z0, z1, proj, ch, mat):
    """Rusticated block: back face on the wall, chamfered front face."""
    P = [F(u0, 0, z0), F(u1, 0, z0), F(u1, 0, z1), F(u0, 0, z1),
         F(u0 + ch, proj, z0 + ch), F(u1 - ch, proj, z0 + ch), F(u1 - ch, proj, z1 - ch), F(u0 + ch, proj, z1 - ch)]
    mb.add(P, [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat)
