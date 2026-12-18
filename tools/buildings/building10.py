# Buildings 10, 11 and 12: three ruined Havana town houses after the user's photo of a crumbling arcaded street front.
# Each is its own row model (herobuildings.js MODELS), so the street fronts can butt them together as in the photo or mix them with
# El Malecon and the rest:
#   building10 "Las Columnas"   the slim house on the left: a portal of two round arches on a slender Tuscan column, two floors of tall
#                               arched windows (persianas, broken glass, boards), a narrow balcony with a rusted railing and a broken end,
#                               a thin canopy cornice on brackets, a crumbling parapet, a stair hut and a water tank on the roof
#   building11 "La Baranda"     the middle house: a deep portal of two big arches on rusticated piers, a stone balcony on three big
#                               consoles with a pierced lattice balustrade (one panel gone), tall flat-headed windows (one braced shut
#                               with an X of planks), quoins, an attic, a cornice that has lost a stretch, and the plaster gone to the
#                               brick over its top corner
#   building12 "La Derrumbada"  the house on the right, half fallen in: its front stands to the cornice over the arch and steps down in
#                               broken brick courses to the other end; behind it the floors and roof are gone and the old rooms show
#                               their painted walls; the arch is propped with timber shores; a white door, a barred window, rubble
# Street along x, fronts on y = 0 facing -y, houses extend to +y (DEPTH). Each house is built alone, from x = 0 to its width.
# Frame of the front (building02.mkF): u = 0 at the house's right end (x = L) as seen from the street, w outward (-y), z up.
# Plaster that has fallen shows real brick: material 'brickt' (the game draws it with the brick texture, export10.py makes it).
import math, random
from geo import V, MB, Frame, box, prism, lathe, sweep, resample, arch_outline, arch_top, ring, offset_outline
import parts as P
import ornament as orn
import building02 as B2
import building04 as B4
from building02 import mkF, op_, top_of, SILL, CORN_M, FRIEZE_MOULD

KEYS = B2.KEYS
DEPTH = 14.0
WIDTH = {'building10': 7.6, 'building11': 10.4, 'building12': 8.8}
CABLE_Z, CABLE_W = 5.05, 0.3          # the overhead cables run at the same height on all three, so they carry on from house to house
WF = Frame((0, 0, 0), (1, 0, 0), (0, 1, 0))   # world frame: WF(x, y, z) = (x, y, z)


def mbs(h):
    mb = {k: MB(h + '_' + k) for k in KEYS}
    return mb, [mb[k] for k in KEYS]


# ------------------------------------------------------------------ the openings: brick patches and cracks keep off them
# Every opening cut in a wall (wall_cell, holed: wrapped in build) is kept here with its frame, grown by the room its surround, sill and
# hood take; a patch of fallen plaster or a crack never reaches into one (the user caught a brick patch drawn across a window).
OPEN = []
M_SIDE, M_BELOW, M_ABOVE = 0.36, 0.24, 0.66


def keep_clear(F, u0, u1, z0, z1):
    OPEN.append((F, u0, u1, z0, z1))


def _record(F, op):
    top = arch_top(op['u0'], op['u1'], op['zs'], op.get('kind', 'round'), op.get('rise'))
    keep_clear(F, op['u0'] - M_SIDE, op['u1'] + M_SIDE, op['z0'] - M_BELOW, top + M_ABOVE)


def _blocked(F, pts):
    """Does the outline pts [(u, z)] reach into an opening of frame F (its bounding box against the opening's)?"""
    a0, a1 = min(p[0] for p in pts), max(p[0] for p in pts)
    b0, b1 = min(p[1] for p in pts), max(p[1] for p in pts)
    return any(G is F and a0 < u1 and a1 > u0 and b0 < z1 and b1 > z0 for G, u0, u1, z0, z1 in OPEN)


def _inside(F, u, z):
    return any(G is F and u0 < u < u1 and z0 < z < z1 for G, u0, u1, z0, z1 in OPEN)


# ------------------------------------------------------------------ ruin helpers
PENDING = []      # patches and cracks wait until the house's openings are all cut (build draws them last)


def spall(*a, **k):
    PENDING.append((_spall, a, k))


def crack(*a, **k):
    PENDING.append((_crack, a, k))


def _spall(S, F, u, z, rx, rz, rnd, w=0.0, n=26, mat='brickt'):
    """Plaster fallen off in an irregular patch: brick showing, a raised broken edge of render round it. Where it would reach into an
    opening it is made smaller until it clears it, and left out if it cannot."""
    if P.LOD['far'] and max(rx, rz) < 0.3:
        return
    ph = [rnd.random() * 6.283 for _ in range(5)]
    rad = [1.0 + 0.22 * math.sin(2 * a + ph[0]) + 0.14 * math.sin(3 * a + ph[1]) + 0.08 * math.sin(5 * a + ph[2])
           + 0.05 * math.sin(9 * a + ph[3]) + 0.03 * math.sin(13 * a + ph[4]) + rnd.uniform(-0.03, 0.03)
           for a in [2 * math.pi * k / n for k in range(n)]]
    ca = [(math.cos(2 * math.pi * k / n), math.sin(2 * math.pi * k / n)) for k in range(n)]
    rim = [(rnd.uniform(0.03, 0.1), rnd.uniform(0.03, 0.1)) for k in range(n)]
    for _ in range(12):
        inner = [(u + rx * rad[k] * c, z + rz * rad[k] * s) for k, (c, s) in enumerate(ca)]
        outer = [(u + (rx * rad[k] + rim[k][0]) * c, z + (rz * rad[k] + rim[k][1]) * s) for k, (c, s) in enumerate(ca)]
        if not _blocked(F, outer):
            break
        rx, rz = rx * 0.86, rz * 0.86
    else:
        return
    if max(rx, rz) < 0.1:
        return
    S.add([F(uu, w + 0.006, zz) for uu, zz in inner], [tuple(range(n))], mat)
    pts = [F(uu, w + 0.006, zz) for uu, zz in inner] + [F(uu, w + 0.024, zz) for uu, zz in inner] + [F(uu, w + 0.008, zz) for uu, zz in outer]
    faces = []
    for k in range(n):
        j = (k + 1) % n
        faces.append((k, j, n + j, n + k))                  # the broken edge of the render (its section, paler)
        faces.append((n + k, n + j, 2 * n + j, 2 * n + k))   # the render sloping back down to the wall
    S.add(pts[:2 * n], faces[0::2], 'plaster')
    S.add(pts, faces[1::2], 'wall')


def _crack(S, F, u, z, length, rnd, w=0.0, ang=-math.pi / 2, width=0.02):
    """A crack in the render: a thin dark zigzag strip, tapering."""
    if P.LOD['far']:
        return
    if _inside(F, u, z):
        return
    pts = [(u, z)]
    a, s = ang, 0.0
    while s < length:
        a = ang + rnd.uniform(-0.65, 0.65)
        st = rnd.uniform(0.09, 0.22)
        q = (pts[-1][0] + math.cos(a) * st, pts[-1][1] + math.sin(a) * st)
        if _inside(F, *q):
            break           # the crack stops at the surround of an opening
        pts.append(q)
        s += st
    for i in range(len(pts) - 1):
        (a0, b0), (a1, b1) = pts[i], pts[i + 1]
        d = V((a1 - a0, b1 - b0)).normalized()
        nn = V((-d.y, d.x))
        w0 = width * (1 - 0.75 * i / len(pts)) / 2
        w1 = width * (1 - 0.75 * (i + 1) / len(pts)) / 2
        q = [(a0 - nn.x * w0, b0 - nn.y * w0), (a1 - nn.x * w1, b1 - nn.y * w1), (a1 + nn.x * w1, b1 + nn.y * w1), (a0 + nn.x * w0, b0 + nn.y * w0)]
        S.add([F(uu, w + 0.005, zz) for uu, zz in q], [(0, 1, 2, 3)], 'crack')


def beam(mb, p0, p1, wd, ht, mat, roll=0.0):
    """A squared timber (or any bar) from p0 to p1."""
    p0, p1 = V(p0), V(p1)
    X = p1 - p0
    L = X.length
    if L < 1e-4:
        return
    X /= L
    N = V((0, 0, 1)).cross(X)
    if N.length < 1e-3:
        N = V((1, 0, 0))
    N.normalize()
    Z = X.cross(N)
    if roll:
        N, Z = N * math.cos(roll) + Z * math.sin(roll), -N * math.sin(roll) + Z * math.cos(roll)
    box(mb, Frame(p0, X, N, Z), 0, L, -wd / 2, wd / 2, -ht / 2, ht / 2, mat)


def chunk(GR, p, rnd, mat, s=1.0):
    """One piece of rubble: a brick, a lump of render or of stone, tipped at random."""
    a = rnd.uniform(0, 6.283)
    X = V((math.cos(a), math.sin(a), rnd.uniform(-0.45, 0.45))).normalized()
    N = V((0, 0, 1)).cross(X).normalized()
    N = (N + V((0, 0, rnd.uniform(-0.4, 0.4)))).normalized()
    Z = X.cross(N).normalized()
    N = Z.cross(X).normalized()
    if mat == 'brickt':
        hx, hy, hz = 0.135 * s, 0.065 * s, 0.035 * s
        if rnd.random() < 0.5:
            hx *= rnd.uniform(0.45, 0.8)    # half bricks
    else:
        hx, hy, hz = (rnd.uniform(0.05, 0.17) * s for _ in range(3))
    box(GR, Frame(V(p), X, N, Z), -hx, hx, -hy, hy, -hz * 0.6, hz * 1.4, mat)


def mound(GR, cx, cy, z0, rx, ry, h, rnd, n=40, mat='rubble'):
    """A heap of rubble: an uneven dome of broken render and dust with bricks and lumps strewn over it."""
    na, nr = 14, 4
    ph = [rnd.random() * 6.283 for _ in range(3)]
    jit = [1.0 + 0.16 * math.sin(3 * a + ph[0]) + 0.1 * math.sin(5 * a + ph[1]) + 0.06 * math.sin(7 * a + ph[2])
           for a in [2 * math.pi * k / na for k in range(na)]]
    pts = [(cx, cy, z0 + h)]
    for i in range(1, nr + 1):
        r = i / nr
        for k in range(na):
            a = 2 * math.pi * k / na
            hz = 0.0 if i == nr else h * (1 - r ** 1.7) + rnd.uniform(-0.05, 0.05) * h
            pts.append((cx + math.cos(a) * r * rx * jit[k], cy + math.sin(a) * r * ry * jit[k], z0 + max(0.0, hz) + 0.01))
    faces = [(0, 1 + k, 1 + (k + 1) % na) for k in range(na)]
    for i in range(nr - 1):
        for k in range(na):
            a0, a1 = 1 + i * na + k, 1 + i * na + (k + 1) % na
            faces.append((a0, a0 + na, a1 + na, a1))
    GR.add(pts, faces, mat)
    if P.LOD['far']:
        n //= 4
    for k in range(n):
        a = rnd.uniform(0, 6.283)
        r = math.sqrt(rnd.random()) * 1.05
        x, y = cx + math.cos(a) * r * rx, cy + math.sin(a) * r * ry
        zz = z0 + h * max(0.0, 1 - min(1.0, r) ** 1.7)
        m = rnd.choice(('brickt', 'brickt', 'brickt', 'plaster', 'rubble', 'stone'))
        chunk(GR, (x, y, zz), rnd, m, s=rnd.uniform(0.8, 1.2))


def tuscan(S, F, u, w, z0, z1, r=0.17):
    """A slender Tuscan column on a square plinth: torus base, shaft with entasis, necking, echinus, abacus."""
    box(S, F, u - 0.27, u + 0.27, w - 0.27, w + 0.27, z0, z0 + 0.22, 'stone')
    base = [(r + 0.08, 0.0), (r + 0.09, 0.02), (r + 0.09, 0.07), (r + 0.06, 0.1), (r + 0.03, 0.11), (r + 0.01, 0.13), (r, 0.15)]
    lathe(S, F.sub(u, w, z0 + 0.22), base + [(0.0, 0.15)], 18, 'stone')
    zb, zt = z0 + 0.37, z1 - 0.3
    H = zt - zb
    prof_ = [(0.0, 0.0)] + [(r * (1 - 0.12 * max(0.0, (i / 12 - 0.33) / 0.67) ** 1.3), H * i / 12) for i in range(13)] + [(0.0, H)]
    lathe(S, F.sub(u, w, zb), prof_, 18, 'stone')
    rn = r * 0.88
    cap = [(rn, 0.0), (rn + 0.025, 0.01), (rn + 0.025, 0.04), (rn, 0.05), (rn, 0.12), (rn + 0.02, 0.13),
           (r * 1.12, 0.17), (r * 1.3, 0.2), (0.0, 0.2)]
    lathe(S, F.sub(u, w, zt - 0.02), cap, 18, 'stone')
    a = r * 1.45
    box(S, F, u - a, u + a, w - a, w + a, z1 - 0.12, z1, 'stone')


def rail_ruin(I, f, a, b, z, proj, rnd, gap=None, h=0.95, step=0.13):
    """A plain iron balcony railing gone to rust: rails, square bars, a stretch with the bars gone and the top rail sagging into it."""
    wr = proj - 0.07
    path = [(a + 0.05, 0.02), (a + 0.05, wr), (b - 0.05, wr), (b - 0.05, 0.02)]

    def sag(u):
        if not gap:
            return 0.0
        g0, g1 = gap
        if g0 - 0.4 < u < g1 + 0.4:
            t = (u - (g0 - 0.4)) / (g1 - g0 + 0.8)
            return 0.22 * math.sin(math.pi * t)
        return 0.0
    for zz, r in ((z + h, 0.022), (z + 0.1, 0.014), (z + h - 0.15, 0.01)):
        line = []
        for (ua, wa), (ub, wb) in zip(path[:-1], path[1:]):
            n = max(1, int(abs(ub - ua) / 0.25) + int(abs(wb - wa) / 0.25))
            for k in range(n):
                t = k / n
                uu, ww = ua + (ub - ua) * t, wa + (wb - wa) * t
                line.append(f.F(uu, ww, zz - (sag(uu) if zz > z + 0.5 else 0.0)))
        line.append(f.F(path[-1][0], path[-1][1], zz))
        P.tube(I, line, r, 'rustiron', 4, caps=False)
    pts, tot = resample([f.xy(u, w) for u, w in path], step if not P.LOD['far'] else 0.5)
    for p, d, n in pts:
        # u of this point along the front (f.xy(u, w) = (L - u, -w))
        uu = f.L - p.x
        if gap and gap[0] < uu < gap[1] and abs(-p.y - wr) < 0.02:
            if rnd.random() < 0.75:
                continue
        top = z + h - (sag(uu) if abs(-p.y - wr) < 0.02 else 0.0)
        P.tube(I, [(p.x, p.y, z + 0.1), (p.x, p.y, top)], 0.009 if not P.LOD['far'] else 0.014, 'rustiron', 4, caps=False)


def lattice_balustrade(S, path, z0, h, rnd, post_every=1.5, gone=(), mat='stone'):
    """Stone balustrade of pierced lattice panels (a diamond trellis of stone bars) between square posts; panels listed in `gone` have
    fallen out, leaving the rail broken over them and a rusty pipe lashed across."""
    sweep(S, path, [(-0.13, 0), (0.13, 0), (0.13, 0.1), (0.11, 0.12), (-0.11, 0.12), (-0.13, 0.1), (-0.13, 0)], mat, z0=z0)
    rail = [(-0.15, -0.11), (-0.12, -0.11), (-0.12, -0.08), (0.12, -0.08), (0.12, -0.11), (0.15, -0.11), (0.15, -0.05),
            (0.16, -0.035), (0.16, 0.0), (-0.16, 0.0), (-0.16, -0.035), (-0.15, -0.05), (-0.15, -0.11)]
    rt = z0 + h
    # posts: every corner, and along each straight stretch about every `post_every`
    panels = []
    for (ax, ay), (bx, by) in zip(path[:-1], path[1:]):
        A, B = V((ax, ay, 0)), V((bx, by, 0))
        L = (B - A).length
        d = (B - A) / L
        n = V((-d.y, d.x, 0))
        F = Frame(A, d, n)
        k = max(1, int(round(L / post_every)))
        ss = [L * i / k for i in range(k + 1)]
        for s in ss:
            box(S, F, s - 0.19, s + 0.19, -0.19, 0.19, z0, z0 + 0.14, mat)
            box(S, F, s - 0.15, s + 0.15, -0.15, 0.15, z0 + 0.14, rt - 0.1, mat)
            box(S, F, s - 0.19, s + 0.19, -0.19, 0.19, rt - 0.1, rt + 0.03, mat)
        for s0, s1 in zip(ss[:-1], ss[1:]):
            panels.append((F, s0 + 0.15, s1 - 0.15))
    # the rail: over each panel (so a gone panel can leave its rail broken)
    for i, (F, s0, s1) in enumerate(panels):
        if i in gone:
            stub = 0.25
            for a_, b_ in ((s0 - 0.15, s0 + stub), (s1 - stub, s1 + 0.15)):
                sweep(S, [(F(a_, 0, 0).x, F(a_, 0, 0).y), (F(b_, 0, 0).x, F(b_, 0, 0).y)], rail, mat, z0=rt)
            P.tube(S, [F(s0 - 0.1, 0.0, rt - 0.25), F((s0 + s1) / 2, 0.02, rt - 0.33), F(s1 + 0.1, 0.0, rt - 0.27)], 0.022, 'rustiron', 5)
            continue
        sweep(S, [(F(s0 - 0.15, 0, 0).x, F(s0 - 0.15, 0, 0).y), (F(s1 + 0.15, 0, 0).x, F(s1 + 0.15, 0, 0).y)], rail, mat, z0=rt)
        za, zb = z0 + 0.12, rt - 0.11
        if P.LOD['far']:
            box(S, F, s0, s1, -0.035, 0.035, za, zb, mat)
            continue
        # frame of the panel and the diamond trellis inside it
        for uu in (s0 + 0.03, s1 - 0.03):
            P.bar(S, F, (uu, za), (uu, zb), 0.06, -0.05, 0.05, mat)
        P.bar(S, F, (s0, za + 0.03), (s1, za + 0.03), 0.06, -0.05, 0.05, mat)
        P.bar(S, F, (s0, zb - 0.03), (s1, zb - 0.03), 0.06, -0.05, 0.05, mat)
        H = zb - za
        sp = H / 2.0
        c = s0 - H
        while c < s1 + H:
            for sg in (1, -1):
                # line u = c + sg * (z - za) clipped to [s0, s1]
                z_a, z_b = za, zb
                u_a, u_b = c, c + sg * H
                lo, hi = 0.0, 1.0
                for uu, du in ((u_a, u_b - u_a),):
                    if abs(du) > 1e-9:
                        t0, t1 = (s0 - uu) / du, (s1 - uu) / du
                        lo, hi = max(lo, min(t0, t1)), min(hi, max(t0, t1))
                if hi - lo > 0.02:
                    pa = (u_a + (u_b - u_a) * lo, z_a + (z_b - z_a) * lo)
                    pb = (u_a + (u_b - u_a) * hi, z_a + (z_b - z_a) * hi)
                    P.bar(S, F, pa, pb, 0.045, -0.04, 0.04, mat)
            c += sp


def xbrace(WD, F, op, rnd):
    """A window braced shut: two planks nailed across it in an X, and one along."""
    u0, u1, z0, z1 = op['u0'] - 0.08, op['u1'] + 0.08, op['z0'] + 0.05, top_of(op) - 0.05
    P.bar(WD, F, (u0, z0 + 0.25), (u1, z1 - 0.25), 0.2, 0.02, 0.05, 'planks')
    P.bar(WD, F, (u1, z0 + 0.35), (u0, z1 - 0.15), 0.18, 0.05, 0.08, 'planks')
    zm = z0 + (z1 - z0) * 0.38
    P.bar(WD, F, (u0 - 0.05, zm), (u1 + 0.05, zm + rnd.uniform(-0.04, 0.04)), 0.17, 0.08, 0.105, 'planks')


def parapet_broken(S, f, rnd, z0, ph, breaks, a=0.0, b=None, thick=0.3):
    """The front parapet in sound stretches with their coping, and broken ones: a ragged brick stub, rubble on the roof behind."""
    b = f.L if b is None else b
    cuts = sorted(breaks)
    edges = [a] + [v for c in cuts for v in c[:2]] + [b]
    for ea, eb in zip(edges[0::2], edges[1::2]):
        if eb - ea > 0.05:
            B4.parapet(S, [f.xy(ea), f.xy(eb)], z0, ph, thick=thick)
    for ca, cb, left in cuts:
        u = ca
        while u < cb - 0.02:
            ln = rnd.uniform(0.14, 0.28)
            hh = max(0.06, left * ph * rnd.uniform(0.4, 1.2))
            box(S, f.F, u, min(u + ln, cb), -thick, rnd.uniform(-0.05, 0.0), z0, z0 + hh, 'brickt')
            u += ln
        for k in range(6):
            uu = rnd.uniform(ca, cb)
            chunk(S, f.F(uu, -thick - rnd.uniform(0.2, 1.2), z0 + 0.05), rnd, rnd.choice(('brickt', 'brickt', 'plaster')))


def quoins(S, f, z0, z1, rnd, ends=(True, True), missing=0.0):
    """Rusticated quoins up the house's corners: long and short blocks in turn."""
    k = 0
    z = z0
    while z + 0.44 <= z1:
        wq = 0.72 if k % 2 == 0 else 0.46
        for e, (ua, ub) in zip(ends, ((0.03, wq), (f.L - wq, f.L - 0.03))):
            if e and rnd.random() >= missing:
                P.rblock(S, f.F, ua, ub, z, z + 0.42, 0.06, 0.022, 'rust')
        z += 0.46
        k += 1


def roof_hut(W, S, WD, I, CL, x0, x1, y0, y1, z, rnd, door_u=None):
    """A stair hut on the azotea: plastered walls, a door, a flat roof with a lip."""
    hh = 2.35
    for (ax, ay), (bx, by) in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        W.add([(ax, ay, z), (bx, by, z), (bx, by, z + hh), (ax, ay, z + hh)], [(0, 1, 2, 3)], 'wall')
    S.add([(x0 - 0.12, y0 - 0.12, z + hh), (x1 + 0.12, y0 - 0.12, z + hh), (x1 + 0.12, y1 + 0.12, z + hh), (x0 - 0.12, y1 + 0.12, z + hh)],
          [(0, 1, 2, 3)], 'roof')
    box(S, WF, x0 - 0.12, x1 + 0.12, y0 - 0.12, y1 + 0.12, z + hh - 0.14, z + hh + 0.02, 'stone')
    # the door, on the street side
    du = (x0 + x1) / 2 if door_u is None else door_u
    box(WD, WF, du - 0.42, du + 0.42, y0 - 0.04, y0 + 0.01, z, z + 2.0, 'door')
    box(WD, WF, du - 0.5, du + 0.5, y0 - 0.06, y0 + 0.0, z + 2.0, z + 2.08, 'door')
    for k in range(5):
        xx = du - 0.36 + 0.18 * k
        box(WD, WF, xx - 0.07, xx + 0.07, y0 - 0.06, y0 - 0.035, z + 0.05, z + 1.95, 'planks')


def water_tank(I, x, y, z, rnd, r=0.55, h=1.0):
    """A fibre-cement water tank on an iron stand."""
    for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        P.tube(I, [(x + dx * r * 0.65, y + dy * r * 0.65, z), (x + dx * r * 0.65, y + dy * r * 0.65, z + 0.55)], 0.025, 'rustiron', 4)
    lathe(I, WF.sub(x, y, z + 0.55), [(0, 0), (r, 0), (r, h), (r * 1.03, h + 0.04), (r * 0.9, h + 0.09), (0.0, h + 0.12)], 16, 'tank')


def antenna(I, x, y, z, rnd):
    """A 1960s TV aerial on a guyed mast."""
    if P.LOD['far']:
        return
    top = z + 3.2
    P.tube(I, [(x, y, z), (x, y, top)], 0.02, 'iron', 4)
    a = rnd.uniform(0, 3.14)
    d = V((math.cos(a), math.sin(a), 0))
    n = V((-d.y, d.x, 0))
    P.tube(I, [V((x, y, top - 0.15)) - d * 0.9, V((x, y, top - 0.15)) + d * 0.9], 0.012, 'iron', 4)
    for k in range(6):
        c = V((x, y, top - 0.15)) + d * (-0.75 + 0.3 * k)
        ln = 0.55 - 0.06 * k
        P.tube(I, [c - n * ln, c + n * ln], 0.007, 'iron', 3)
    for k in range(3):
        g = 2.1 * k + 0.4
        P.tube(I, [(x, y, top - 0.6), (x + math.cos(g) * 1.4, y + math.sin(g) * 1.4, z + 0.02)], 0.004, 'iron', 3, caps=False)


def cables_house(I, f, rnd, z=CABLE_Z, w=CABLE_W):
    """The overhead cables along the front from end to end (they meet the next house's at its wall), a bracket with insulators."""
    L = f.L
    for zz, ww in ((z, w), (z - 0.15, w + 0.08)):
        pts = [f.F(L * k / 16, ww, zz - 0.12 * math.sin(math.pi * k / 16)) for k in range(17)]
        P.tube(I, pts, 0.007, 'iron', 4, caps=False)
    um = L * 0.5 + rnd.uniform(-0.6, 0.6)
    P.tube(I, [f.F(um, 0.0, z + 0.05), f.F(um, w + 0.2, z + 0.05)], 0.014, 'iron', 4)


def ghost_wall(W, S, F, u0, u1, z0, z1, mat, rnd, spalls=4, w=0.0):
    """The inside face of a wall laid bare: an old room's paint, the plaster fallen to brick in patches."""
    P.quad(W, F, u0, u1, z0, z1, mat, w)
    for k in range(spalls):
        rx, rz = rnd.uniform(0.25, 0.8), rnd.uniform(0.2, 0.6)
        u = rnd.uniform(u0 + rx + 0.1, u1 - rx - 0.1)
        z = rnd.uniform(z0 + rz + 0.1, z1 - rz - 0.1)
        spall(S, F, u, z, rx, rz, rnd, w=w)


# ======================================================================== building10 "Las Columnas"
def house_10(L, rnd):
    mb, (W, S, O, WD, G, I, IN, GR, CL) = mbs('building10')
    f = mkF(0.0, L)
    SC, AD, ZS, CZ, ZE = 0.45, 3.2, 3.55, 5.25, 5.85
    cm = L / 2
    ops = [dict(u0=0.5, u1=cm - 0.2, z0=ZS, zs=ZS, kind='round'), dict(u0=cm + 0.2, u1=L - 0.5, z0=ZS, zs=ZS, kind='round')]
    # ---- portal: two round arches on a slender Tuscan column and two end piers
    B2.holed(W, f.F, 0.0, cm, ZS, ZE, ops[0], 'wall')
    B2.holed(W, f.F, cm, L, ZS, ZE, ops[1], 'wall')
    Fb = Frame(f.F(L, -SC, 0), -f.F.X, -f.F.N)
    for (a, b), op in (((0.0, cm), ops[0]), ((cm, L), ops[1])):
        ob = dict(op, u0=L - op['u1'], u1=L - op['u0'])
        B2.holed(W, Fb, L - b, L - a, ZS, CZ, ob, 'wall')
        B4.soffit(W, f.F, op, 0.0, -SC, 'reveal')
        P.surround(S, f.F, dict(op, z0=ZS - 0.22), P.ARCHIVOLT)   # (a zero-height jamb made the moulding's corners spike out)
        B2.keystone(O, f.F, op, 0.3, 0.46, 0.08)
    for a, b in ((0.0, 0.5), (L - 0.5, L)):
        box(W, f.F, a, b, -SC, 0.0, 0.0, ZS, 'wall')
        box(S, f.F, a - 0.02, b + 0.02, -SC - 0.03, 0.07, 0.0, 0.42, 'stone')
        box(S, f.F, a - 0.04, b + 0.04, -SC - 0.04, 0.09, ZS - 0.2, ZS, 'stone')
    tuscan(S, f.F, cm, -SC / 2, 0.0, ZS, r=0.17)
    B4.portal_inside(W, WD, GR, IN, G, I, f, L, SC, AD, CZ, rnd,
                     [('door', op_(L / 4, 1.5, 0.08, 2.85)), ('win', op_(3 * L / 4, 1.3, 0.9, 2.75))])
    mound(GR, *f.xy(L - 0.9, -AD + 0.7), 0.0, 0.75, 0.55, 0.32, rnd, n=26)
    for k in range(7):
        chunk(GR, f.F(rnd.uniform(0.6, L - 0.6), -rnd.uniform(0.6, AD - 0.3), 0.03), rnd, rnd.choice(('brickt', 'plaster')))
    spall(S, f.F, 0.25, 1.4, 0.18, 0.5, rnd)
    spall(S, f.F, L - 0.25, 2.6, 0.17, 0.35, rnd)
    spall(S, f.F, 1.6, ZS + 1.85, 0.45, 0.22, rnd)
    crack(S, f.F, cm + 0.35, ZE - 0.1, 1.1, rnd)
    # entablature and a narrow balcony across the front, its left end broken off (the consoles there carry nothing)
    sweep(S, [f.xy(-0.02), f.xy(L + 0.02)], FRIEZE_MOULD, 'stone', z0=CZ + 0.02)
    sweep(S, [f.xy(-0.02), f.xy(L + 0.02)], P.BELT, 'stone', z0=ZE - 0.3)
    bend = L - 1.35
    P.slab(S, [f.xy(0.12), f.xy(bend)], [f.xy(0.12, 0.68), f.xy(bend, 0.68)], ZE, 'floor', 'stone', thick=0.18)
    P.slab(S, [f.xy(bend), f.xy(L - 0.12)], [f.xy(bend, 0.3), f.xy(L - 0.12, 0.22)], ZE, 'floor', 'stone', thick=0.18)
    B4.rubble_edge(S, f.F, bend - 0.02, bend + 0.02, ZE - 0.18, ZE, 0.3, 0.68, rnd)
    for u in (0.45, cm, L - 0.45):
        P.console(S, None, f.xy(u), (f.d.x, f.d.y), (f.n.x, f.n.y), ZE - 0.18, width=0.16, depth=0.55, height=0.48)
    rail_ruin(I, f, 0.12, bend, ZE, 0.68, rnd, gap=(1.9, 2.7))
    P.tube(I, [f.F(bend - 0.05, 0.62, ZE + 0.95), f.F(bend + 0.25, 0.7, ZE + 0.35), f.F(bend + 0.32, 0.78, ZE - 0.2)], 0.012, 'rustiron', 4)
    B2.plant(CL, f.F, 0.75, 0.35, ZE, rnd, big=0.8)
    B2.plant(CL, f.F, 3.0, 0.38, ZE, rnd, big=0.65, hang=True)
    # ---- F1: tall arched windows, arch hoods, keystones
    cus = [L / 4, 3 * L / 4]
    F1T = 9.75
    for (u0, u1), cu, i in zip(((0.0, cm), (cm, L)), cus, (0, 1)):
        op = op_(cu, 1.3, ZE + 0.05, 8.35)
        P.wall_cell(W, f.F, u0, u1, ZE, F1T, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        if i == 0:
            P.window_joinery(WD, G, IN, f.F, op, rnd, curtain=True)
        else:
            B4.casement(WD, G, IN, f.F, op, rnd, 'wood', rows=5, broken=0.45, angs=(0.0, math.radians(72)))
        B4.arch_band(S, f.F, cu, op['zs'], 0.86, B4.HOOD_ARCH[:8] + [(0.23, 0.0)], 'stone')
        B2.keystone(O, f.F, op, 0.28, 0.44, 0.1)
        for sg in (-1, 1):
            box(S, f.F, cu + sg * 0.98 - 0.13, cu + sg * 0.98 + 0.13, 0.0, 0.12, op['zs'] - 0.24, op['zs'] - 0.08, 'stone')
    spall(S, f.F, 1.0, 9.2, 0.32, 0.26, rnd)
    spall(S, f.F, L - 1.2, 6.7, 0.25, 0.42, rnd)
    crack(S, f.F, cus[1] + 0.75, 8.9, 1.4, rnd, ang=-1.9)
    quoins(S, f, ZE + 0.12, 13.1, rnd, missing=0.12)
    sweep(S, [f.xy(-0.02), f.xy(L + 0.02)], P.BELT, 'stone', z0=F1T - 0.1)
    # ---- F2: smaller arched windows, one boarded up, one gaping with a single leaf left
    F2T = 13.2
    for (u0, u1), cu, i in zip(((0.0, cm), (cm, L)), cus, (0, 1)):
        op = op_(cu, 1.2, F1T + 0.3, 12.0)
        P.wall_cell(W, f.F, u0, u1, F1T, F2T, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        sweep(S, [f.xy(op['u0'] - 0.16), f.xy(op['u1'] + 0.16)], SILL, 'stone', z0=op['z0'] - 0.1)
        if i == 1:
            B4.boarded(WD, f.F, op, rnd)
        else:
            P.louvre_leaf(WD, f.F, op['u0'] + 0.075, op['z0'] + 0.04, 0.525, op['zs'] - 0.085 - op['z0'], +1, math.radians(64), 'wood')
            ol = arch_outline(op['u0'], op['u1'], op['z0'], op['zs'])
            ring(WD, f.F, ol, offset_outline(ol, -0.075), -0.25, -0.14, 'wood')
        B2.keystone(O, f.F, op, 0.24, 0.36, 0.08)
    spall(S, f.F, cm, 11.6, 0.5, 0.75, rnd)
    spall(S, f.F, 0.6, 12.6, 0.3, 0.22, rnd)
    # ---- crown: a thin canopy cornice on brackets, a parapet broken in the middle, weeds
    cz = 13.45
    P.quad(W, f.F, 0, L, F2T, cz, 'wall')
    for u in (0.35, L * 0.37, L * 0.63, L - 0.35):
        P.console(S, None, f.xy(u), (f.d.x, f.d.y), (f.n.x, f.n.y), cz - 0.2, width=0.16, depth=0.62, height=0.5)
    P.slab(S, [f.xy(0.02), f.xy(L - 0.02)], [f.xy(0.02, 0.78), f.xy(L - 0.02, 0.78)], cz, 'roof', 'stone', thick=0.2)
    ph = 0.85
    parapet_broken(S, f, rnd, cz, ph, [(2.2, 3.5, 0.3)])
    B4.side_parapets(S, 0.0, L, cz, ph, (True, True))
    B4.weeds(CL, f.F(2.8, 0.45, cz + 0.02), rnd, size=0.5, n=70, droop=0.4)
    B4.weeds(CL, f.F(L - 0.8, 0.1, cz + ph + 0.06), rnd, size=0.3, n=30)
    B4.weeds(CL, f.F(1.1, 0.55, ZE + 0.01), rnd, size=0.28, n=24)
    B2.mass(W, S, 0.0, L, cz, cz)
    B2.downpipe(I, f, L - 0.08, cz)
    roof_hut(W, S, WD, I, CL, 0.5, 3.1, 9.6, 13.4, cz, rnd)
    water_tank(I, 5.6, 11.6, cz, rnd)
    antenna(I, 4.6, 7.0, cz, rnd)
    cables_house(I, f, rnd)
    return mb, f, cz + ph, cz, [(0.0, L, 0.0, DEPTH)]


# ======================================================================== building11 "La Baranda"
def house_11(L, rnd):
    mb, (W, S, O, WD, G, I, IN, GR, CL) = mbs('building11')
    f = mkF(0.0, L)
    SC, AD, ZS, CZ, ZE = 0.6, 3.6, 3.3, 5.45, 6.15
    cm = L / 2
    piers = [(0.0, 0.95), (cm - 0.5, cm + 0.5), (L - 0.95, L)]
    ops = [dict(u0=0.95, u1=cm - 0.5, z0=ZS, zs=ZS, kind='round'), dict(u0=cm + 0.5, u1=L - 0.95, z0=ZS, zs=ZS, kind='round')]
    B2.holed(W, f.F, 0.0, cm, ZS, ZE, ops[0], 'wall')
    B2.holed(W, f.F, cm, L, ZS, ZE, ops[1], 'wall')
    Fb = Frame(f.F(L, -SC, 0), -f.F.X, -f.F.N)
    for (a, b), op in (((0.0, cm), ops[0]), ((cm, L), ops[1])):
        ob = dict(op, u0=L - op['u1'], u1=L - op['u0'])
        B2.holed(W, Fb, L - b, L - a, ZS, CZ, ob, 'wall')
        B4.soffit(W, f.F, op, 0.0, -SC, 'reveal')
    for pi, (a, b) in enumerate(piers):
        box(W, f.F, a, b, -SC, 0.0, 0.0, ZS, 'rust')
        box(S, f.F, a - 0.02, b + 0.02, -SC - 0.06, 0.1, 0.0, 0.55, 'stone')
        for k in range(7):
            zb = 0.6 + k * 0.42
            zt = min(zb + 0.4, ZS - 0.24)
            if zt - zb < 0.15 or rnd.random() < 0.12:
                continue          # a block has spalled off
            P.rblock(S, f.F, a + 0.02, b - 0.02, zb + 0.02, zt, 0.06, 0.025, 'rust')
        box(S, f.F, a - 0.05, b + 0.05, -SC - 0.05, 0.13, ZS - 0.24, ZS, 'stone')      # impost
    spall(S, f.F, cm, 1.6, 0.34, 0.55, rnd, w=0.0)
    spall(S, f.F, L - 0.45, 2.4, 0.3, 0.4, rnd)
    for i, op in enumerate(ops):
        cu = (op['u0'] + op['u1']) / 2
        R0, zs = (op['u1'] - op['u0']) / 2, op['zs']
        nv = 13
        for k in range(nv):
            a0, a1 = math.pi * k / nv, math.pi * (k + 1) / nv
            r1 = R0 + (0.6 if k == nv // 2 else 0.44)
            pts = [(cu + math.cos(a) * r, zs + math.sin(a) * r) for a, r in ((a0 + 0.012, R0), (a1 - 0.012, R0), (a1 - 0.012, r1), (a0 + 0.012, r1))]
            if (i, k) in ((0, 9), (1, 3), (1, 4)):
                continue          # voussoirs have dropped out
            prism(S, f.F, pts, 0.0, 0.07 if k != nv // 2 else 0.15, 'rust')
    # a fallen voussoir and rubble in the portal
    chunk(GR, f.F(cm + 2.6, -1.4, 0.12), rnd, 'stone', s=2.2)
    mound(GR, *f.xy(cm + 3.4, -AD + 0.75), 0.0, 0.9, 0.6, 0.38, rnd, n=30)
    B4.portal_inside(W, WD, GR, IN, G, I, f, L, SC, AD, CZ, rnd,
                     [('open', op_(L / 4, 1.8, 0.08, 3.0, 'seg', 0.2)), ('door', op_(3 * L / 4, 1.8, 0.08, 3.0, 'seg', 0.2))])
    # entablature: a heavy belt cornice under the first floor
    sweep(S, [f.xy(-0.02), f.xy(L + 0.02)], FRIEZE_MOULD, 'stone', z0=CZ + 0.02)
    sweep(S, [f.xy(0.0), f.xy(L)], B4.ENT_CORN, 'stone', z0=ZE - 0.38)
    # ---- the stone balcony on three big consoles, lattice balustrade with a panel gone
    ba, bb, proj = cm + 0.15, L - 0.3, 1.0
    P.slab(S, [f.xy(ba), f.xy(bb)], [f.xy(ba, proj), f.xy(bb, proj)], ZE, 'floor', 'stone', thick=0.3)
    for u in (ba + 0.3, (ba + bb) / 2, bb - 0.3):
        P.console(S, O, f.xy(u), (f.d.x, f.d.y), (f.n.x, f.n.y), ZE - 0.3, width=0.3, depth=0.92, height=0.9, leaf=True)
    path = [f.xy(ba + 0.16, 0.0), f.xy(ba + 0.16, proj - 0.16), f.xy(bb - 0.16, proj - 0.16), f.xy(bb - 0.16, 0.0)]
    lattice_balustrade(S, path, ZE, 1.0, rnd, post_every=1.45, gone=(2,))
    B4.weeds(CL, f.F(bb - 1.0, 0.8, ZE + 0.02), rnd, size=0.35, n=40)
    # ---- F1: tall flat-headed windows with eared architraves and cornice hoods
    cus = [L / 4, 3 * L / 4]
    F1T = 10.55
    for (u0, u1), cu, i in zip(((0.0, cm), (cm, L)), cus, (0, 1)):
        op = op_(cu, 1.45, ZE + 0.08, 9.65, 'flat')
        P.wall_cell(W, f.F, u0, u1, ZE, F1T, op, 'wall', room_mb=IN)
        P.surround(S, f.F, op, P.ARCHITRAVE)
        for ua, ub in ((op['u0'] - 0.31, op['u0'] - 0.15), (op['u1'] + 0.15, op['u1'] + 0.31)):
            box(S, f.F, ua, ub, 0.0, 0.075, op['zs'] - 0.12, op['zs'] + 0.19, 'stone')
        B2.hood_cornice(S, f, op, ext=0.3, cons=True)
        if i == 1:
            # over the balcony: glass and leaves gone, braced shut with an X of planks
            ol = arch_outline(op['u0'], op['u1'], op['z0'], op['zs'], 'flat')
            ring(WD, f.F, ol, offset_outline(ol, -0.075), -0.25, -0.14, 'wood')
            P.louvre_leaf(WD, f.F, op['u0'] + 0.075, op['z0'] + 0.04, 0.65, op['zs'] - 0.12 - op['z0'], +1, math.radians(95), 'wood')
            xbrace(WD, f.F, op, rnd)
        else:
            P.window_joinery(WD, G, IN, f.F, op, rnd, curtain=False)
            B2.balcony(S, I, O, f, cu - 0.95, cu + 0.95, op['z0'], 0.38, 0.14, [cu - 0.7, cu + 0.7], cw=0.14, cd=0.3, ch=0.3, rail_h=0.9)
            sweep(S, [f.xy(op['u0'] - 0.2), f.xy(op['u1'] + 0.2)], SILL, 'stone', z0=op['z0'] - 0.1)
    quoins(S, f, ZE + 0.1, F1T - 0.1, rnd, missing=0.1)
    spall(S, f.F, 0.8, 11.35, 0.8, 0.75, rnd)       # the top corner gone to brick, as in the photo (clear of the window's hood)
    spall(S, f.F, 2.15, 8.6, 0.28, 0.55, rnd)
    spall(S, f.F, cm, 7.6, 0.3, 0.38, rnd)
    crack(S, f.F, cus[0] + 0.95, 9.0, 1.7, rnd, ang=-1.75)
    crack(S, f.F, cm - 0.2, ZE + 0.1, 0.9, rnd, ang=-1.3)
    # ---- attic and crown: frieze, sunk panels, a cornice that has lost a stretch, a crumbling parapet
    P.quad(W, f.F, 0, L, F1T, 11.7, 'wall')
    sweep(S, [f.xy(-0.02), f.xy(L + 0.02)], FRIEZE_MOULD, 'stone', z0=F1T - 0.05)
    for a, b in ((0.4, cm - 0.25), (cm + 0.25, L - 0.4)):
        box(S, f.F, a, b, 0.0, 0.035, F1T + 0.15, 11.55, 'stone')
        box(W, f.F, a + 0.1, b - 0.1, 0.035, 0.036, F1T + 0.25, 11.45, 'wall')
    cz = 11.7
    ch = max(z for w, z in CORN_M)
    B4.broken_front(S, f, rnd, CORN_M, cz, 13.2, gaps=[(0.55, 2.1)], p_breaks=[(0.0, 2.7, 0.2), (6.3, 7.5, 0.5)])
    B4.crown_loop(S, 0.0, L, CORN_M, cz, exposed=(True, True))
    pz = cz + ch
    B4.side_parapets(S, 0.0, L, pz, 13.2 - pz, (True, True))
    B4.weeds(CL, f.F(1.3, 0.25, pz - 0.05), rnd, size=0.55, n=100, droop=0.45)
    B4.weeds(CL, f.F(L - 1.0, -0.15, 13.2 + 0.06), rnd, size=0.32, n=30)
    B2.mass(W, S, 0.0, L, pz, pz)
    B2.downpipe(I, f, L - 0.1, pz)
    water_tank(I, L - 2.2, 11.0, pz, rnd, r=0.6, h=1.1)
    water_tank(I, L - 3.7, 11.0, pz, rnd, r=0.5, h=0.9)
    antenna(I, 3.2, 9.0, pz, rnd)
    cables_house(I, f, rnd)
    return mb, f, 13.2, pz, [(0.0, L, 0.0, DEPTH)]


# ======================================================================== building12 "La Derrumbada"
def house_12(L, rnd):
    mb, (W, S, O, WD, G, I, IN, GR, CL) = mbs('building12')
    f = mkF(0.0, L)
    T = 0.45                 # the front wall's thickness
    PW = 0.3                 # the party walls'
    FL, FLB = 5.1, 4.85      # the first floor's top and underside
    BW = 7.0                 # the back of the fallen part: the rooms behind it still stand under their roof
    RZ = 10.2                # their roof
    # ---- ground floor: a white door and a barred window at the right, the big propped arch at the left
    door = op_(1.55, 1.2, 0.08, 2.55, 'flat')
    win = op_(3.25, 0.78, 1.35, 2.35, 'flat')
    arch = dict(u0=4.45, u1=L - 0.55, z0=0.0, zs=2.75, kind='round')
    P.wall_cell(W, f.F, 0.0, 2.65, 0.0, FL, door, 'wall', depth=T, room=False)
    P.wall_cell(W, f.F, 2.65, 4.0, 0.0, FL, win, 'wall', depth=T, room=False)
    P.wall_cell(W, f.F, 4.0, L, 0.0, FL, arch, 'wall', depth=T, room=False)
    P.door_joinery(WD, G, f.F, door, rnd, open_=False)     # its leaves painted white (material 'door' of this house)
    P.surround(S, f.F, door, P.ARCHITRAVE)
    P.surround(S, f.F, win, P.ARCHITRAVE)
    # window grille: plain square bars and two rails
    for k in range(1, 6):
        u = win['u0'] + (win['u1'] - win['u0']) * k / 6
        P.tube(I, [f.F(u, 0.04, win['z0'] + 0.02), f.F(u, 0.04, win['zs'] - 0.02)], 0.011, 'rustiron', 4)
    for z in (win['z0'] + 0.15, win['zs'] - 0.15):
        P.tube(I, [f.F(win['u0'] + 0.02, 0.04, z), f.F(win['u1'] - 0.02, 0.04, z)], 0.012, 'rustiron', 4)
    sweep(S, [f.xy(win['u0'] - 0.15), f.xy(win['u1'] + 0.15)], SILL, 'stone', z0=win['z0'] - 0.1)
    G.add([f.F(win['u0'], -0.3, win['z0']), f.F(win['u1'], -0.3, win['z0']), f.F(win['u1'], -0.3, win['zs']), f.F(win['u0'], -0.3, win['zs'])],
          [(0, 1, 2, 3)], 'glass2')
    P.surround(S, f.F, arch, P.ARCHIVOLT)
    B2.keystone(O, f.F, arch, 0.3, 0.46, 0.08)
    for a, b in ((0.0, door['u0']), (door['u1'], arch['u0']), (arch['u1'], L)):
        box(S, f.F, a, b, 0.0, 0.08, 0.0, 0.5, 'stone')      # the plinth, stopping at the openings
    sweep(S, [f.xy(-0.01), f.xy(L + 0.01)], P.BELT, 'stone', z0=FL - 0.2)
    spall(S, f.F, 0.35, 3.6, 0.3, 0.75, rnd)
    spall(S, f.F, 2.9, 3.6, 0.45, 0.3, rnd)
    spall(S, f.F, 4.15, 1.2, 0.2, 0.6, rnd)
    crack(S, f.F, 3.9, 4.6, 1.6, rnd, ang=-1.2)
    # ---- the arch, propped: two posts on a sole plate, a head beam, a short post to the crown, raking braces, wedges
    cu = (arch['u0'] + arch['u1']) / 2
    R = (arch['u1'] - arch['u0']) / 2
    ws = -0.28
    hb = arch['zs'] + 0.9
    box(WD, f.F, arch['u0'] + 0.15, arch['u1'] - 0.15, ws - 0.12, ws + 0.12, 0.0, 0.1, 'timber')
    for uu in (arch['u0'] + 0.45, arch['u1'] - 0.45):
        box(WD, f.F, uu - 0.08, uu + 0.08, ws - 0.08, ws + 0.08, 0.1, hb - 0.16, 'timber')
        box(WD, f.F, uu - 0.12, uu + 0.12, ws - 0.1, ws + 0.1, 0.1, 0.22, 'timber')      # folding wedges
    box(WD, f.F, arch['u0'] + 0.25, arch['u1'] - 0.25, ws - 0.09, ws + 0.09, hb - 0.16, hb, 'timber')
    for uu in (cu - 0.55, cu, cu + 0.55):
        zt = arch['zs'] + math.sqrt(max(0.0, R * R - (uu - cu) ** 2)) - 0.02
        box(WD, f.F, uu - 0.07, uu + 0.07, ws - 0.07, ws + 0.07, hb, zt, 'timber')
    for sg in (-1, 1):
        a = (arch['u0'] + 0.45) if sg < 0 else (arch['u1'] - 0.45)
        P.bar(WD, f.F, (a, 0.25), (cu + sg * 0.25, hb - 0.2), 0.11, ws - 0.05, ws + 0.05, 'timber')
    # ---- the front's upper storey: a sound band over the belt, then brick columns one brick wide, each standing to its own height
    BAND = 6.0
    CW = 0.27                 # a brick and its joint
    COURSE = 0.0762
    ncol = int(round(L / CW))
    cw = L / ncol
    prof = [(0.0, 10.15), (0.55, 10.1), (0.9, 8.7), (1.6, 7.2), (2.5, 6.45), (3.4, 6.7), (4.3, 7.5), (5.1, 9.0), (5.7, 10.1), (L, 10.15)]

    def h_at(u):
        for (a, za), (b, zb) in zip(prof[:-1], prof[1:]):
            if a <= u <= b:
                return za + (zb - za) * (u - a) / (b - a)
        return prof[-1][1]
    wcol = (int(round(6.35 / cw)), int(round(7.45 / cw)))       # the upper window: columns k0 .. k1 - 1
    WIN_Z0, WIN_Z1 = BAND, 8.55
    heights, plast = [], []
    for k in range(ncol):
        u = (k + 0.5) * cw
        h = h_at(u)
        intact = h > 10.0
        if not intact:
            h += rnd.uniform(-0.3, 0.3)
        h = BAND + max(2, round((h - BAND) / COURSE)) * COURSE
        heights.append(h)
        plast.append(h - (rnd.uniform(0.04, 0.16) if intact else rnd.uniform(0.25, 0.8)))
    # smooth the plaster line a little so it reads as torn render, not as a bar chart
    plast = [min(heights[k], (plast[max(0, k - 1)] + 2 * plast[k] + plast[min(ncol - 1, k + 1)]) / 4) for k in range(ncol)]
    segs = []
    for k in range(ncol):
        if wcol[0] <= k < wcol[1]:
            segs.append([(WIN_Z1 + 0.15, heights[k])] if heights[k] > WIN_Z1 + 0.3 else [])
        else:
            segs.append([(BAND, heights[k])])
    # the band (belt to the column feet): front, back
    P.quad(W, f.F, 0.0, L, FL, BAND, 'wall')
    P.quad(W, f.F, 0.0, L, FL, BAND, 'ghost_p', w=-T)
    for k in range(ncol):
        u0, u1 = k * cw, (k + 1) * cw
        for za, zb in segs[k]:
            zp = max(za, min(zb, plast[k]))
            if zp > za:
                P.quad(W, f.F, u0, u1, za, zp, 'wall')
            if zb > zp:
                P.quad(W, f.F, u0, u1, zp, zb, 'brickt', w=-0.022)
                W.add([f.F(u0, -0.022, zp), f.F(u1, -0.022, zp), f.F(u1, 0.0, zp), f.F(u0, 0.0, zp)], [(0, 1, 2, 3)], 'plaster')
            zg = max(za, zb - rnd.uniform(0.25, 0.7))
            P.quad(W, f.F, u0, u1, za, zg, 'ghost_p', w=-T)
            P.quad(W, f.F, u0, u1, zg, zb, 'brickt', w=-T)
            W.add([f.F(u0, 0.0, zb), f.F(u1, 0.0, zb), f.F(u1, -T, zb), f.F(u0, -T, zb)], [(0, 1, 2, 3)], 'brickt')
            if za > BAND + 0.01:
                W.add([f.F(u0, 0.0, za), f.F(u1, 0.0, za), f.F(u1, -T, za), f.F(u0, -T, za)], [(0, 1, 2, 3)], 'brickt')
            # the sides where the next column does not cover: brick through the wall
            for nb, us in ((k - 1, u0), (k + 1, u1)):
                if nb < 0 or nb >= ncol:
                    continue
                cov = sorted(segs[nb])
                lo = za
                spans = []
                for ca, cb in cov:
                    if cb <= lo or ca >= zb:
                        continue
                    if ca > lo:
                        spans.append((lo, min(ca, zb)))
                    lo = max(lo, cb)
                if lo < zb:
                    spans.append((lo, zb))
                for sa, sb in spans:
                    if sb - sa < 0.005:
                        continue
                    W.add([f.F(us, 0.0, sa), f.F(us, -T, sa), f.F(us, -T, sb), f.F(us, 0.0, sb)], [(0, 1, 2, 3)], 'brickt')
                    # the render's torn edge where the plaster stands proud of the brick beside it
                    pa, pb = max(sa, min(sb, plast[nb])), max(sa, min(sb, plast[k]))
                    if pb > pa + 0.005:
                        W.add([f.F(us, 0.0, pa), f.F(us, -0.022, pa), f.F(us, -0.022, pb), f.F(us, 0.0, pb)], [(0, 1, 2, 3)], 'plaster')
    # the window in the standing part: sill, timber lintel, gaping onto the fallen rooms
    wu0, wu1 = wcol[0] * cw, wcol[1] * cw
    W.add([f.F(wu0, 0.06, BAND), f.F(wu1, 0.06, BAND), f.F(wu1, -T, BAND), f.F(wu0, -T, BAND)], [(0, 1, 2, 3)], 'brickt')
    sweep(S, [f.xy(wu0 - 0.12), f.xy(wu1 + 0.12)], SILL, 'stone', z0=BAND - 0.1)
    box(WD, f.F, wu0 - 0.2, wu1 + 0.2, -T + 0.03, -0.03, WIN_Z1, WIN_Z1 + 0.15, 'timber')
    box(S, f.F, wu0 - 0.14, wu1 + 0.14, 0.0, 0.07, WIN_Z1 + 0.15, WIN_Z1 + 0.32, 'stone')
    keep_clear(f.F, wu0 - M_SIDE, wu1 + M_SIDE, BAND - M_BELOW, WIN_Z1 + 0.32 + 0.3)
    ol = arch_outline(wu0, wu1, BAND, WIN_Z1, 'flat')
    ring(WD, f.F, ol, offset_outline(ol, -0.07), -0.3, -0.2, 'wood')
    # a stretch of cornice still on the sound part, broken off where the wall falls away
    cu0 = 5.75
    sweep(S, [f.xy(cu0), f.xy(L + 0.01)], P.CROWN, 'stone', z0=9.68)
    B4.rubble_edge(S, f.F, cu0 - 0.05, cu0 + 0.1, 9.68, 9.95, 0.0, 0.12, rnd)
    sweep(S, [f.xy(-0.01), f.xy(0.6)], P.CROWN, 'stone', z0=9.68)
    spall(S, f.F, 6.9, 9.42, 0.5, 0.22, rnd)
    spall(S, f.F, L - 0.5, 7.2, 0.25, 0.6, rnd)
    crack(S, f.F, 5.4, 8.8, 2.2, rnd, ang=-1.45)
    B4.weeds(CL, f.F(7.2, 0.0, heights[wcol[0] + 2] + 0.02), rnd, size=0.55, n=80, droop=0.3)
    B4.weeds(CL, f.F(3.0, -0.2, heights[int(3.0 / cw)] + 0.02), rnd, size=0.4, n=50)
    # ---- party walls: outside faces painted like the front; inside, in the fallen part, the old rooms' paint and brick
    for x, sg in ((0.0, 1), (L, -1)):
        xi = x + sg * PW
        W.add([(x, 0.0, 0.0), (x, DEPTH, 0.0), (x, DEPTH, RZ), (x, 0.0, RZ)], [(0, 1, 2, 3)], 'wall')
        Fi = Frame((xi, T, 0.0), (0, 1, 0), (sg, 0, 0)) if sg > 0 else Frame((xi, BW, 0.0), (0, -1, 0), (sg, 0, 0))
        WL = BW - T
        ghost_wall(W, S, Fi, 0.0, WL, 0.0, FLB, 'ghost_g', rnd, spalls=3)
        ghost_wall(W, S, Fi, 0.0, WL, FL, RZ, 'ghost_p', rnd, spalls=4)
        P.quad(W, Fi, 0.0, WL, FLB, FL, 'brickt')
        W.add([(x, T, RZ), (x, BW, RZ), (xi, BW, RZ), (xi, T, RZ)], [(0, 1, 2, 3)], 'brickt')       # the wall's broken top
        # the old floor's scar and the beam pockets of the fallen roof
        box(S, Fi, 0.0, WL, 0.0, 0.03, FL + 0.45, FL + 0.5, 'plaster')
        for k in range(int(WL / 0.55)):
            uu = 0.3 + k * 0.55
            if rnd.random() < 0.35:
                beam(WD, Fi(uu, 0.0, RZ - 0.25), Fi(uu, rnd.uniform(0.15, 0.6), RZ - 0.25 - rnd.uniform(0.0, 0.12)), 0.1, 0.18, 'timber')
            else:
                box(S, Fi, uu - 0.06, uu + 0.06, 0.0, 0.004, RZ - 0.34, RZ - 0.16, 'crack')
    # ---- the back of the fallen part: the rooms behind still stand; their front wall with doorways on both floors
    Fbk = Frame((L, BW, 0.0), (-1, 0, 0), (0, -1, 0))
    dop = op_(L * 0.3, 1.0, 0.0, 2.3, 'flat')
    dop2 = op_(L * 0.62, 1.0, FL, FL + 2.3, 'flat')
    P.ROOM_U = (PW + 0.05, L - PW - 0.05)
    P.wall_cell(W, Fbk, PW, L - PW, 0.0, FLB, dop, 'ghost_g', room_mb=IN, depth=0.25)
    P.quad(W, Fbk, PW, L - PW, FLB, FL, 'brickt')
    P.wall_cell(W, Fbk, PW, L - PW, FL, RZ, dop2, 'ghost_p', room_mb=IN, depth=0.25)
    P.ROOM_U = None
    # (seen through the propped arch from the street: kept plain, so no brick shows in the opening)
    keep_clear(Fbk, arch['u0'] - 0.6, arch['u1'] + 0.6, -1.0, arch['zs'] + (arch['u1'] - arch['u0']) / 2 + 1.2)
    for k in range(3):
        spall(S, Fbk, rnd.uniform(1.5, L - 1.5), rnd.uniform(FL + 2.8, RZ - 0.6), rnd.uniform(0.3, 0.7), rnd.uniform(0.25, 0.5), rnd)
    spall(S, Fbk, L * 0.68, 2.0, 0.6, 0.45, rnd)
    # the scar of a stair that climbed this wall, and a wash-basin left on it
    for k in range(12):
        z = 0.25 + k * 0.38
        uu = L * 0.55 - 0.3 * k
        if PW + 0.2 < uu < L - PW - 0.2:
            box(S, Fbk, uu - 0.3, uu, 0.0, 0.05, z - 0.02, z, 'plaster')
    lathe(WD, Fbk.sub(L * 0.84, 0.25, FL + 1.0), [(0, 0), (0.18, 0.02), (0.26, 0.18), (0.27, 0.2), (0.0, 0.2)], 12, 'tank', sy=0.6)
    # ---- the floors of the fallen part: the ground floor heaped with rubble, the first floor's slab half gone, joists hanging
    W.add([f.F(L - PW, -T, 0.01), f.F(PW, -T, 0.01), f.F(PW, -BW, 0.01), f.F(L - PW, -BW, 0.01)], [(0, 1, 2, 3)], 'rubble')
    # first floor: it still holds over the right half (by the door), fallen in over the arch, its broken edge and joist ends
    ue = 4.3
    for zz, m in ((FL, 'rubble'), (FLB, 'reveal')):
        W.add([f.F(PW, -T, zz), f.F(ue, -T, zz), f.F(ue - 0.7, -BW, zz), f.F(PW, -BW, zz)], [(0, 1, 2, 3)], m)
    W.add([f.F(ue, -T, FLB), f.F(ue, -T, FL), f.F(ue - 0.7, -BW, FL), f.F(ue - 0.7, -BW, FLB)], [(0, 1, 2, 3)], 'brickt')
    for k in range(10):
        t = (k + 0.5) / 10
        w_ = -T - (BW - T) * t
        ub = ue - 0.7 * t
        ln = rnd.uniform(0.1, 0.9)
        beam(WD, f.F(PW, w_, FLB - 0.1), f.F(ub + ln, w_ + rnd.uniform(-0.05, 0.05), FLB - 0.1 - (0.25 * ln if ln > 0.5 else 0.0)), 0.09, 0.16, 'timber')
    # the fallen joists: lying across the heap from the ground to the broken edge
    for k in range(4):
        w_ = -1.4 - k * 1.3 + rnd.uniform(-0.3, 0.3)
        beam(WD, f.F(ue + 0.2 + rnd.uniform(0, 0.4), w_, FLB - 0.2), f.F(L - PW - rnd.uniform(0.2, 1.0), w_ + rnd.uniform(-0.6, 0.6), 0.5 + rnd.uniform(0, 0.6)),
             0.1, 0.17, 'timber', roll=rnd.uniform(-0.3, 0.3))
    mound(GR, *f.xy(cu + 0.2, -3.6), 0.0, 2.1, 2.7, 1.35, rnd, n=90)
    mound(GR, *f.xy(2.2, -3.6), FL, 1.3, 2.1, 0.45, rnd, n=40)
    mound(GR, *f.xy(cu, -0.95), 0.0, 1.2, 0.5, 0.35, rnd, n=20)
    # inside the arch: the underside of the first floor, dark; the reveal of the arch is the wall's own (wall_cell)
    # ---- the rooms at the back: roof, parapets, the back wall
    W.add([(0.0, DEPTH, 0.0), (L, DEPTH, 0.0), (L, DEPTH, RZ), (0.0, DEPTH, RZ)], [(0, 1, 2, 3)], 'wall')
    S.add([(0.0, BW, RZ), (L, BW, RZ), (L, DEPTH, RZ), (0.0, DEPTH, RZ)], [(0, 1, 2, 3)], 'roof')
    ph = 0.75
    B4.parapet(S, [(L, BW), (0.0, BW)], RZ, ph)
    B4.parapet(S, [(0.0, BW), (0.0, DEPTH), (L, DEPTH), (L, BW)], RZ, ph)
    water_tank(I, L - 1.6, 11.6, RZ, rnd, r=0.5, h=0.95)
    antenna(I, 2.4, 12.5, RZ, rnd)
    B4.weeds(CL, (L - PW / 2, 4.0, RZ + 0.02), rnd, size=0.6, n=90, tree=True)
    B2.downpipe(I, f, 0.08, 9.7)
    cables_house(I, f, rnd)
    return mb, f, RZ + ph, RZ, [(0.0, L, BW, DEPTH)]


BUILD = {'building10': house_10, 'building11': house_11, 'building12': house_12}
SEEDS = {'building10': 71, 'building11': 83, 'building12': 97}


def build(hid):
    """One house: (mbs, f, top of the crown, roof height, the roof's rectangles [(x0, x1, y0, y1)] for the far box level)."""
    rnd = random.Random(SEEDS[hid])
    L = WIDTH[hid]
    P.ROOM_U = (0.12, L - 0.12)
    OPEN.clear(); PENDING.clear()
    wc0, ho0 = P.wall_cell, B2.holed

    def wall_cell(mb, F, u0, u1, z0, z1, op, mat, *a, **k):
        if op:
            _record(F, op)
        return wc0(mb, F, u0, u1, z0, z1, op, mat, *a, **k)

    def holed(mb, F, u0, u1, z0, z1, op, mat):
        _record(F, op)
        return ho0(mb, F, u0, u1, z0, z1, op, mat)
    P.wall_cell, B2.holed = wall_cell, holed
    try:
        out = BUILD[hid](L, rnd)
        for fn, a, k in PENDING:      # the patches and cracks, now every opening is known
            fn(*a, **k)
    finally:
        P.wall_cell, B2.holed = wc0, ho0
        P.ROOM_U = None
        PENDING.clear()
    return out
