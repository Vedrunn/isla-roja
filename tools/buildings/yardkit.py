# The big things of the hangars' yard and halls (hangar13.py): ISO shipping containers (20 and 40 ft: corrugated sides and ends, corner
# posts and castings, the door end with its locking bars, cams, hinges and handles; shut, or a leaf swung open on the goods inside),
# builders' skips heaped with rubbish, wooden cable drums, steel pallet racking. Each draws into the mesh builders it is given and returns
# its footprint [x0, x1, y0, y1] (the caller makes it a solid). far: the far level (a box or two each).
#
# Materials (export13.py MAT): box_* the containers' and skips' painted steel (material 12, the container map: corrugated steel, rust run
# down from the top rail, grime along the foot, patched paint), box_in their insides, rust (castings), zinc (the bars), timber_dk (the
# floor), rack_b / rack_o (the racking's blue frames and orange beams), timber (pallets, drums), rubble (a skip's load).
import math
from geo import V, Frame, box, lathe

CW, CH = 2.438, 2.6                     # an ISO container's width and height (8 ft by 8 ft 6 in: 2.59 m, the map's tile 2.6 m)
CLEN = {20: 6.058, 40: 12.192}
CAST = (0.178, 0.162, 0.118)           # a corner casting along, across, up


def frame_at(x, y, z, ang):
    ca, sa = math.cos(ang), math.sin(ang)
    return Frame((x, y, z), (ca, sa, 0), (-sa, ca, 0))


def footprint(x, y, hl, hw, ang, pad=0.0):
    ca, sa = abs(math.cos(ang)), abs(math.sin(ang))
    ex, ey = hl * ca + hw * sa + pad, hl * sa + hw * ca + pad
    return (x - ex, x + ex, y - ey, y + ey)


def quad(mb, a, b, c, d, mat):
    mb.add([a, b, c, d], [(0, 1, 2, 3)], mat)


def corrugated(mb, F, a0, a1, z0, z1, w, depth, pitch, mat, sign=1):
    """A corrugated steel sheet in frame F: along u from a0 to a1, up from z0 to z1, its ridges at w and its troughs depth in from it
    (sign: which way is out). The trapezoid of a container's side: a flat ridge, a slope, a flat trough, a slope."""
    n = max(1, round((a1 - a0) / pitch))
    p = (a1 - a0) / n
    us, ws = [], []
    for k in range(n):
        u = a0 + k * p
        for f, d in ((0.0, 0.0), (0.27, 0.0), (0.5, depth), (0.77, depth)):
            us.append(u + f * p); ws.append(w - sign * d)
    us.append(a1); ws.append(w)
    P = [F(u, ww, z0) for u, ww in zip(us, ws)] + [F(u, ww, z1) for u, ww in zip(us, ws)]
    m = len(us)
    mb.add(P, [(i, i + 1, m + i + 1, m + i) for i in range(m - 1)], mat)


FLOOR = 0.04     # an open container's floor (the goods stand on it)


def walls(x, y, ang, size=20, doors=(0.0, 0.0)):
    """What of a container stops one (as (cx, cy, half length, half width, angle) boxes): shut, the whole of it; open, its two sides
    and its far end, 0.12 m thick, and each leaf where it stands, so the inside is open to walk into."""
    L, W = CLEN[size], CW
    hl, hw = L / 2, W / 2
    F = frame_at(x, y, 0, ang)
    if not any(d > 0.3 for d in doors):
        return [(x, y, hl, hw, ang)]
    out = []
    for sw in (-1, 1):
        c = F(0.0, sw * (hw - 0.06), 0)
        out.append((c.x, c.y, hl, 0.06, ang))
    c = F(-hl + 0.07, 0.0, 0)
    out.append((c.x, c.y, 0.07, hw, ang))
    lw = hw - 0.16
    for k, sw in enumerate((-1, 1)):
        th = doors[k] if k < len(doors) else 0.0
        X = F.N * (-sw * math.cos(th)) + F.X * math.sin(th)
        N = F.X * math.cos(th) + F.N * (sw * math.sin(th))
        h0 = F(hl + 0.012, sw * (hw - 0.16), 0)
        c = h0 + X * (lw / 2) + N * 0.03
        out.append((c.x, c.y, lw / 2 + 0.02, 0.06, math.atan2(X.y, X.x)))
    return out


def container(M, x, y, z, ang, size=20, mat='box_r', doors=(0.0, 0.0), far=False, inside=None):
    """An ISO container standing at (x, y) on z (0, or the top of the one under it: z = CH), its length along ang, its doors at its +u
    end. doors: how far each leaf is swung open (radians: 0 shut, about 1.6 straight out, up to 4.5 back against the side), the leaf on
    the -w side first. inside(F, L): fills it (where a leaf is open). Returns its footprint."""
    I, WD = M['iron'], M['wood']
    L, W, H = CLEN[size], CW, CH
    F = frame_at(x, y, z, ang)
    hl, hw = L / 2, W / 2
    if far:
        box(I, F, -hl, hl, -hw, hw, 0.0, H, mat)
        return footprint(x, y, hl, hw, ang)
    cu, cw, cz = CAST
    # the corner posts (between the castings), the castings and their holes (a dark quad on each outer face)
    for su in (-1, 1):
        for sw in (-1, 1):
            u0, u1 = sorted((su * hl, su * (hl - 0.16)))
            w0, w1 = sorted((sw * hw, sw * (hw - 0.16)))
            box(I, F, u0, u1, w0, w1, cz, H - cz, mat)
            for zz0, zz1 in ((0.0, cz), (H - cz, H)):
                cu0, cu1 = sorted((su * hl, su * (hl - cu)))
                cw0, cw1 = sorted((sw * hw, sw * (hw - cw)))
                box(I, F, cu0, cu1, cw0, cw1, zz0, zz1, 'rust')
                zm, uc, wc = (zz0 + zz1) / 2, su * (hl - cu / 2), sw * (hw - cw / 2)
                e = 0.004
                quad(I, F(uc - 0.05, sw * (hw + e), zm - 0.03), F(uc + 0.05, sw * (hw + e), zm - 0.03),
                     F(uc + 0.05, sw * (hw + e), zm + 0.03), F(uc - 0.05, sw * (hw + e), zm + 0.03), 'paint_k')
                quad(I, F(su * (hl + e), wc - 0.04, zm - 0.03), F(su * (hl + e), wc + 0.04, zm - 0.03),
                     F(su * (hl + e), wc + 0.04, zm + 0.03), F(su * (hl + e), wc - 0.04, zm + 0.03), 'paint_k')
    # the side rails, top and bottom; the fork pockets of a 20 ft; the sides, corrugated
    for sw in (-1, 1):
        w0, w1 = sorted((sw * (hw + 0.004), sw * (hw - 0.12)))
        box(I, F, -hl + cu, hl - cu, w0, w1, 0.0, 0.16, mat)
        w0, w1 = sorted((sw * (hw + 0.004), sw * (hw - 0.07)))
        box(I, F, -hl + cu, hl - cu, w0, w1, H - 0.1, H, mat)
        if size == 20:
            for uc in (-1.025, 1.025):
                e = sw * (hw + 0.006)
                quad(I, F(uc - 0.18, e, 0.025), F(uc + 0.18, e, 0.025), F(uc + 0.18, e, 0.135), F(uc - 0.18, e, 0.135), 'paint_k')
        corrugated(I, F, -hl + 0.16, hl - 0.16, 0.16, H - 0.1, sw * (hw - 0.004), 0.036, 0.278, mat, sign=sw)
    # the closed end (-u): its rails, its sheet corrugated across
    Fe = Frame(F(-hl, 0, 0), F.N, -F.X)
    box(I, F, -hl, -hl + 0.12, -hw + cw, hw - cw, 0.0, 0.16, mat)
    box(I, F, -hl, -hl + 0.1, -hw + cw, hw - cw, H - 0.1, H, mat)
    corrugated(I, Fe, -hw + 0.16, hw - 0.16, 0.16, H - 0.1, 0.004, 0.045, 0.36, mat)
    # the roof: a sheet between the top rails (a little sunk), a dent or two in it from the stacking
    box(I, F, -hl + 0.1, hl - 0.1, -hw + 0.07, hw - 0.07, H - 0.03, H - 0.012, mat)
    # the door end (+u): the sill, the header, two leaves on their hinges. Open, its floor is laid low and the sill flush with it, so one
    # walks in over it (no step: the game's people do not climb), as on a container set down on sleepers sunk in the paving
    opened = any(d > 0.3 for d in doors)
    fz = FLOOR if opened else 0.16
    box(I, F, hl - 0.2, hl, -hw + cw, hw - cw, 0.0, fz + 0.012 if opened else 0.2, mat)
    box(I, F, hl - 0.24, hl, -hw + cw, hw - cw, H - 0.26, H, mat)
    lw, dz0, dz1 = hw - 0.16, 0.2, H - 0.26
    pts = [F(su * hl, sw * hw, 0) for su in (-1, 1) for sw in (-1, 1)]
    for k, sw in enumerate((-1, 1)):
        th = doors[k] if k < len(doors) else 0.0
        X = F.N * (-sw * math.cos(th)) + F.X * math.sin(th)        # from the hinge to the leaf's free edge
        N = F.X * math.cos(th) + F.N * (sw * math.sin(th))         # out of its face
        Fd = Frame(F(hl + 0.012, sw * (hw - 0.16), 0), X, N)
        leaf(I, Fd, lw, dz0, dz1, mat, sw)
        pts += [Fd(lw, 0.12, 0), Fd(lw, -0.05, 0), Fd(0, 0.12, 0)]
        for zh in (0.45, 1.05, 1.65, 2.2):                           # the hinges on the post
            box(I, F, hl - 0.02, hl + 0.05, sw * (hw - 0.05) - 0.03, sw * (hw - 0.05) + 0.03, zh - 0.06, zh + 0.06, 'rust')
    if any(d > 0.3 for d in doors):
        # inside: the plank floor, the walls and the roof seen from within (grimy), the dark at the far end
        box(WD, F, -hl + 0.12, hl - 0.2, -hw + 0.05, hw - 0.05, fz - 0.025, fz, 'timber_dk')
        for sw in (-1, 1):
            quad(I, F(-hl + 0.12, sw * (hw - 0.05), fz), F(hl - 0.2, sw * (hw - 0.05), fz),
                 F(hl - 0.2, sw * (hw - 0.05), H - 0.1), F(-hl + 0.12, sw * (hw - 0.05), H - 0.1), 'box_in')
        quad(I, F(-hl + 0.12, -hw + 0.05, H - 0.1), F(hl - 0.2, -hw + 0.05, H - 0.1), F(hl - 0.2, hw - 0.05, H - 0.1),
             F(-hl + 0.12, hw - 0.05, H - 0.1), 'box_in')
        quad(I, F(-hl + 0.12, -hw + 0.05, fz), F(-hl + 0.12, hw - 0.05, fz), F(-hl + 0.12, hw - 0.05, H - 0.1),
             F(-hl + 0.12, -hw + 0.05, H - 0.1), 'box_in')
        if inside:
            inside(F, L)
    return (min(p.x for p in pts), max(p.x for p in pts), min(p.y for p in pts), max(p.y for p in pts))


def leaf(I, Fd, lw, z0, z1, mat, sw):
    """A container door leaf in its own frame (u from the hinge to its free edge, w out of its face): the plate with its four pressed
    ribs, the two locking bars with their guides, cams in the keepers top and bottom, the handles in their retainers, the seal."""
    box(I, Fd, 0.0, lw, -0.04, 0.0, z0, z1, mat)
    for zr in (0.62, 1.12, 1.62, 2.12):
        box(I, Fd, 0.06, lw - 0.06, 0.0, 0.022, zr - 0.05, zr + 0.05, mat)
    box(I, Fd, lw - 0.012, lw, -0.045, 0.004, z0, z1, 'rubber')       # the seal along its free edge
    for ub in (lw * 0.28, lw * 0.78):
        box(I, Fd, ub - 0.017, ub + 0.017, 0.05, 0.084, z0 + 0.02, z1 - 0.02, 'zinc')        # the bar
        for zg in (z0 + 0.25, 0.95, 1.95, z1 - 0.25):
            box(I, Fd, ub - 0.035, ub + 0.035, 0.0, 0.09, zg - 0.03, zg + 0.03, 'zinc')     # its guides
        for zc in (z0 + 0.03, z1 - 0.03):
            box(I, Fd, ub - 0.05, ub + 0.05, 0.0, 0.1, zc - 0.05, zc + 0.05, 'rust')        # the cam in its keeper
        box(I, Fd, ub, ub + 0.34 * (1 if ub < lw / 2 else -1) * 1.0, 0.085, 0.11, 1.18, 1.22, 'zinc')   # the handle, down
        hx = ub + 0.3 * (1 if ub < lw / 2 else -1)
        box(I, Fd, min(hx, hx + 0.05) - 0.025, max(hx, hx + 0.05) - 0.025, 0.0, 0.12, 1.12, 1.28, 'rust')   # its retainer


def skip(M, x, y, ang, mat='box_y', far=False, rnd=None):
    """A builders' skip (3.6 m along its top, 2.6 along its floor, 1.7 m wide, 1.15 high), its ribs and lifting lugs, heaped with rubbish:
    rubble, planks and broken boards sticking out."""
    I, S, WD = M['iron'], M['stone'], M['wood']
    F = frame_at(x, y, 0, ang)
    a, b, hw, h = 1.3, 1.8, 0.85, 1.15
    prof = [(-a, 0.08), (a, 0.08), (b, h), (-b, h)]
    for sw in (-1, 1):                                       # the sides (trapezoids) and the sloping ends
        w = sw * hw
        quad(I, F(prof[0][0], w, prof[0][1]), F(prof[1][0], w, prof[1][1]), F(prof[2][0], w, prof[2][1]), F(prof[3][0], w, prof[3][1]), mat)
    for (u0, z0), (u1, z1) in (((-a, 0.08), (-b, h)), ((a, 0.08), (b, h))):
        quad(I, F(u0, -hw, z0), F(u0, hw, z0), F(u1, hw, z1), F(u1, -hw, z1), mat)
    quad(I, F(-a, -hw, 0.08), F(a, -hw, 0.08), F(a, hw, 0.08), F(-a, hw, 0.08), mat)
    if far:
        return footprint(x, y, b, hw, ang)
    box(I, F, -b - 0.03, b + 0.03, -hw - 0.04, hw + 0.04, h - 0.07, h, mat)          # the rim
    for u in (-1.0, -0.33, 0.33, 1.0):                                               # the ribs down the sides (channels)
        for sw in (-1, 1):
            w0, w1 = sorted((sw * hw, sw * (hw + 0.06)))
            box(I, F, u - 0.05, u + 0.05, w0, w1, 0.08, h - 0.07, mat)
    for sw in (-1, 1):                                                               # the runners, the lugs
        box(I, F, -a, a, sw * 0.6 - 0.08, sw * 0.6 + 0.08, 0.0, 0.08, 'rust')
        for su in (-1, 1):
            box(I, F, su * (a + 0.15) - 0.06, su * (a + 0.15) + 0.06, sw * (hw + 0.04), sw * (hw + 0.12), 0.5, 0.75, 'rust')
    # the load: a heap of rubble a little proud of the rim, boards sticking up out of it
    if rnd:
        n, pts = 14, []
        for i in range(n):
            t = 2 * math.pi * i / n
            r = 1.0 + 0.08 * math.sin(3 * t + rnd.uniform(0, 6))
            pts.append(F(math.cos(t) * (b - 0.06) * r * 0.97, math.sin(t) * (hw - 0.05) * r * 0.95, h - 0.12))
        top = F(rnd.uniform(-0.4, 0.4), rnd.uniform(-0.2, 0.2), h + rnd.uniform(0.2, 0.45))
        S.add(pts + [top], [(i, (i + 1) % n, n) for i in range(n)], 'rubble')
        for k in range(rnd.randint(3, 5)):
            u, w = rnd.uniform(-1.2, 1.2), rnd.uniform(-0.5, 0.5)
            g, tl = rnd.uniform(-0.9, 0.9), rnd.uniform(0.25, 0.6)              # turned, and tipped up out of the heap
            Xp = (F.X * math.cos(g) + F.N * math.sin(g)) * math.cos(tl) + F.Z * math.sin(tl)
            Np = F.N * math.cos(g) - F.X * math.sin(g)
            Fp = Frame(F(u, w, h - 0.15), Xp, Np, Xp.cross(Np).normalized() * -1 if Xp.cross(Np).z < 0 else Xp.cross(Np).normalized())
            box(WD, Fp, -0.6, 0.6, -0.06, 0.06, 0.0, 0.025, 'timber' if k % 2 else 'timber_dk')
    return footprint(x, y, b + 0.12, hw + 0.12, ang)


def cable_drum(M, x, y, ang, r=1.0, wd=1.1, lying=False, far=False, cable=0.7):
    """A wooden cable drum: two flanges of boards, the barrel between them, cable wound on it (cable: how full), bolts through the
    flanges. Standing on its rim (its axle across ang), or lying flat (lying)."""
    WD, I = M['wood'], M['iron']
    seg = 10 if far else 22
    if lying:
        F = Frame((x, y, 0), (math.cos(ang), math.sin(ang), 0), (-math.sin(ang), math.cos(ang), 0))
        base = 0.0
        Fa = Frame((x, y, base + wd / 2), F.X, F.N)            # its axle up
    else:
        F = frame_at(x, y, 0, ang)
        Fa = Frame(F(0, 0, r), F.X, F.Z, F.N)                  # its axle along N (across ang)
    t = 0.07
    for s in (-1, 1):
        z0 = s * wd / 2 - (t if s > 0 else 0)
        lathe(WD, Fa, [(0.0, z0), (r, z0), (r, z0 + t), (0.0, z0 + t)], seg, 'timber')
    rc = r * 0.42
    lathe(WD, Fa, [(rc, -wd / 2 + t), (rc, wd / 2 - t)], seg, 'timber_dk', cap=False)
    if cable > 0:
        rw = rc + (r * 0.92 - rc) * cable
        lathe(I, Fa, [(rw, -wd / 2 + t), (rw, wd / 2 - t)], seg, 'rubber', cap=False)
    if not far:
        for s in (-1, 1):                                       # bolts through the flanges, a ring of them
            for k in range(6):
                a = 2 * math.pi * k / 6
                c = Fa(math.cos(a) * r * 0.62, math.sin(a) * r * 0.62, s * (wd / 2 + 0.01))
                box(I, Frame(c, Fa.X, Fa.N, Fa.Z), -0.03, 0.03, -0.03, 0.03, -0.012, 0.012, 'rust')
    if lying:
        return footprint(x, y, r, r, 0)
    return footprint(x, y, r, wd / 2, ang)


def racking(M, x, y, ang, bays=2, levels=(0.0, 1.55, 3.1), far=False, depth=1.1, bay=2.7):
    """Steel pallet racking, its back to a wall: blue upright frames (two posts, braced between them, on base plates) every bay, orange
    beams front and back at each level above the floor. Along u from x, y (the first frame), depth along w. Returns its footprint and
    the shelves: [(F, u0, u1, z)] for the goods."""
    I = M['iron']
    F = frame_at(x, y, 0, ang)
    top = levels[-1] + 1.45
    shelves = []
    if far:
        box(I, F, 0.0, bays * bay, 0.0, depth, 0.0, top, 'rack_b')
    else:
        for k in range(bays + 1):
            u = k * bay
            for w in (0.0, depth - 0.08):
                box(I, F, u - 0.045, u + 0.045, w, w + 0.08, 0.0, top, 'rack_b')
                box(I, F, u - 0.08, u + 0.08, w - 0.03, w + 0.11, 0.0, 0.008, 'zinc')
            z = 0.25
            while z < top - 0.6:                                # the bracing: horizontals and diagonals, zigzag up the frame
                box(I, F, u - 0.02, u + 0.02, 0.08, depth - 0.08, z - 0.02, z + 0.02, 'rack_b')
                p0, p1 = F(u, 0.08, z), F(u, depth - 0.08, z + 0.6)
                d = (p1 - p0)
                ln = d.length
                Fb = Frame(p0, d.normalized(), F.X, d.normalized().cross(F.X).normalized() * -1)
                box(I, Fb, 0.0, ln, -0.015, 0.015, -0.015, 0.015, 'rack_b')
                z += 0.6
    for lv in levels:
        for k in range(bays):
            u0, u1 = k * bay + 0.045, (k + 1) * bay - 0.045
            if lv > 0 and not far:
                for w in (0.0, depth - 0.05):
                    box(I, F, u0, u1, w - 0.005, w + 0.055, lv - 0.12, lv, 'rack_o')
            shelves.append((F, u0, u1, lv, depth))
    return footprint(*F(bays * bay / 2, depth / 2, 0)[:2], bays * bay / 2 + 0.08, depth / 2 + 0.06, ang), shelves
