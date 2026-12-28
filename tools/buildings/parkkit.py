# The park kit: what stands in Havana's parks in 1970, modelled piece by piece (src/parks.js lays them out and merges each park into one mesh).
# Two benches (iron and slats; granite), the globe lamp, the glorieta, two fountains, the Marti monument and bust, the Plaza Central's obelisk,
# urns, low balustrades and piers, domino tables, a welded-pipe playground, a coffee kiosk, a hoarding, hedges, flower beds, kerbs, a bin.
# Frame of a piece: metres, x to its right, its front faces -y, z up from the ground at its foot. L is the detail level: 0 near, 1 far, 2 box.
# Each piece's function fills a Kit: k.mb (geometry by material), k.solid (what stops you), k.pad (what you stand on), k.bulb (its lamps).
import math, random
import bpy
from mathutils import Vector, noise
from geo import V, MB, Frame, box, prism, lathe, ring

MATS = ['stone', 'paint', 'timber', 'leaf', 'globe', 'plaster', 'plain', 'water', 'sign']
F0 = Frame((0, 0, 0), (1, 0, 0), (0, 1, 0))      # x along, y back, z up
STONE, STONE_D, GRANITE, MARBLE = (0.56, 0.52, 0.43), (0.4, 0.365, 0.3), (0.42, 0.4, 0.37), (0.74, 0.72, 0.66)
IRON, IRON_G, BRONZE, CREAM = (0.022, 0.026, 0.026), (0.03, 0.1, 0.065), (0.085, 0.075, 0.045), (0.72, 0.63, 0.42)
WOOD, WOOD_D, SOIL, LEAF, LEAF_D = (0.3, 0.15, 0.065), (0.16, 0.08, 0.04), (0.07, 0.045, 0.028), (0.5, 0.62, 0.36), (0.32, 0.45, 0.25)
RED, BLUE, YELLOW, WHITE, TIN = (0.46, 0.035, 0.025), (0.04, 0.17, 0.33), (0.62, 0.38, 0.05), (0.72, 0.7, 0.64), (0.3, 0.075, 0.045)
TAU = 2 * math.pi


class Kit:
    def __init__(self, L):
        self.L, self.mb, self.solid, self.pad, self.bulb, self.signs = L, {}, [], [], [], []

    def m(self, mat, col):
        """The builder for a material and a colour (each colour its own list: the exporter turns it into vertex colour)."""
        return self.mb.setdefault((mat, tuple(col)), MB(f'{mat}'))

    def seg(self, n):
        return max(5, int(round(n * [1, 0.55, 0.34][self.L])))

    def box(self, mat, col, x0, x1, y0, y1, z0, z1, F=F0):
        box(self.m(mat, col), F, x0, x1, y0, y1, z0, z1, mat)

    def lathe(self, mat, col, prof, seg, x=0, y=0, z=0, cap=True, phase=0.0):
        n = self.seg(seg)
        if self.L == 2 and len(prof) > 5:
            keep = sorted({0, len(prof) - 1, max(range(len(prof)), key=lambda i: prof[i][0]), len(prof) // 3, 2 * len(prof) // 3})
            prof = [prof[i] for i in keep]
        P = [(x + math.cos(phase + TAU * k / n) * r, y + math.sin(phase + TAU * k / n) * r, z + h) for r, h in prof for k in range(n)]
        f = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(prof) - 1) for k in range(n)]
        if cap:
            f += [tuple(reversed(range(n))), tuple(range((len(prof) - 1) * n, len(prof) * n))]
        self.m(mat, col).add(P, f, mat)

    def poly(self, mat, col, prof, n, x=0, y=0, z=0, phase=None):
        """As lathe, with n sides whatever the level (an octagon stays one)."""
        phase = math.pi / n if phase is None else phase
        P = [(x + math.cos(phase + TAU * k / n) * r, y + math.sin(phase + TAU * k / n) * r, z + h) for r, h in prof for k in range(n)]
        f = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(prof) - 1) for k in range(n)]
        f += [tuple(reversed(range(n))), tuple(range((len(prof) - 1) * n, len(prof) * n))]
        self.m(mat, col).add(P, f, mat)

    def tube(self, mat, col, pts, r, seg=8, closed=False):
        """A round bar along points; r a number or one for each point."""
        n = max(3, self.seg(seg)) if self.L < 2 else 3
        pts = [Vector(p) for p in pts]
        P, m = [], len(pts)
        for i, p in enumerate(pts):
            a, b = pts[i - 1] if i or closed else p, pts[(i + 1) % m] if i < m - 1 or closed else p
            t = (b - a).normalized()
            u = t.cross(Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))).normalized()
            w = u.cross(t)
            rr = r[i] if isinstance(r, (list, tuple)) else r
            P += [tuple(p + (u * math.cos(TAU * k / n) + w * math.sin(TAU * k / n)) * rr) for k in range(n)]
        f = [(i * n + k, i * n + (k + 1) % n, ((i + 1) % m) * n + (k + 1) % n, ((i + 1) % m) * n + k) for i in range(m if closed else m - 1) for k in range(n)]
        if not closed:
            f += [tuple(reversed(range(n))), tuple(range((m - 1) * n, m * n))]
        self.m(mat, col).add(P, f, mat)

    def stop(self, x0, x1, y0, y1, h, a=0.0):
        self.solid.append([(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, a, h])

    def stand(self, cx, cy, hx, hy, z, a=0.0):
        self.pad.append([cx, cy, hx, hy, a, z])


def spiral(cx, z, r0, r1, a0, turns, n, y):
    return [(cx + math.cos(a0 + turns * TAU * i / n) * (r0 + (r1 - r0) * i / n), y, z + math.sin(a0 + turns * TAU * i / n) * (r0 + (r1 - r0) * i / n)) for i in range(n + 1)]


# ---------------------------------------------------------------- seats and lamps
def bench(k):
    """Cast-iron ends with scrolls, painted slats: the bench of every Cuban park."""
    L = k.L
    prof = [(-0.3, 0.45), (-0.1, 0.435), (0.08, 0.425), (0.2, 0.46), (0.25, 0.62), (0.3, 0.78), (0.345, 0.93)]      # (y, z) seat to back
    slats = prof if L < 2 else [(-0.12, 0.44), (0.27, 0.7)]
    for i, (y, z) in enumerate(slats):
        if L == 2:
            k.box('timber', WOOD, -0.9, 0.9, *((-0.32, 0.18) if i == 0 else (0.22, 0.3)), *((0.42, 0.46) if i == 0 else (0.5, 0.95)))
            continue
        back = i >= 4
        a = math.atan2(0.15, 0.05) if back else 0
        w, t = (0.062 if back else 0.075), 0.018
        dy, dz = (math.cos(a) * w, math.sin(a) * w) if back else (w, 0)
        ny, nz = -dz / w * t, dy / w * t
        P = [(x, y + s * dy + q * ny, z + s * dz + q * nz) for x in (-0.92, 0.92) for s, q in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        k.m('timber', WOOD).add(P, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'timber')
    for x in (-0.78, 0.78):
        if L == 2:
            k.box('paint', IRON_G, x - 0.03, x + 0.03, -0.28, 0.25, 0, 0.42)
            continue
        k.tube('paint', IRON_G, [(x, -0.34, 0.02), (x, -0.27, 0.14), (x, -0.24, 0.3), (x, -0.28, 0.41), (x, -0.1, 0.405), (x, 0.1, 0.395), (x, 0.23, 0.45), (x, 0.3, 0.7), (x, 0.39, 0.98)], 0.021, 7)
        k.tube('paint', IRON_G, [(x, 0.36, 0.02), (x, 0.26, 0.15), (x, 0.17, 0.28), (x, 0.1, 0.395)], 0.021, 7)
        k.tube('paint', IRON_G, [(x, -0.29, 0.44), (x, -0.33, 0.56), (x, -0.27, 0.665), (x, -0.1, 0.68), (x, 0.12, 0.67), (x, 0.28, 0.69)], 0.019, 7)      # the arm
        if L == 0:
            for cy, cz, r, a0, tr in ((-0.05, 0.27, 0.1, 0, 1.5), (-0.22, 0.6, 0.055, 2.2, 1.2)):
                k.tube('paint', IRON_G, [(x, cy + math.cos(a0 + tr * TAU * i / 16) * r * (1 - 0.75 * i / 16), cz + math.sin(a0 + tr * TAU * i / 16) * r * (1 - 0.75 * i / 16)) for i in range(17)], 0.011, 5)
            for fy in (-0.34, 0.36):
                k.lathe('paint', IRON_G, [(0.05, 0), (0.05, 0.015), (0.025, 0.035)], 8, x, fy)
    k.stop(-0.95, 0.95, -0.34, 0.38, 0.95)


def bench_stone(k):
    """The heavy granite bench with scrolled ends, as along the Prado."""
    L = k.L
    k.box('stone', GRANITE, -0.95, 0.95, -0.26, 0.26, 0.4, 0.5)
    if L == 0:
        k.box('stone', GRANITE, -0.98, 0.98, -0.285, 0.285, 0.425, 0.48)
    for s in (-1, 1):
        prof = [(-0.2, 0), (0.2, 0), (0.2, 0.06), (0.13, 0.12), (0.12, 0.28), (0.2, 0.36), (0.2, 0.4), (-0.2, 0.4), (-0.2, 0.36), (-0.12, 0.28), (-0.13, 0.12), (-0.2, 0.06)]
        if L == 2:
            prof = [(-0.18, 0), (0.18, 0), (0.18, 0.4), (-0.18, 0.4)]
        fr = Frame((s * 0.68, 0, 0), (0, 1, 0), (1, 0, 0))
        prism(k.m('stone', GRANITE), fr, prof, -0.1, 0.1, 'stone')
    k.stop(-0.98, 0.98, -0.28, 0.28, 0.5)


def lamp(k):
    """Cast-iron post, fluted, with an arm either side: three opal globes."""
    L = k.L
    k.poly('stone', STONE_D, [(0.34, -0.5), (0.34, 0.12), (0.29, 0.16)], 8)
    if L == 2:
        k.lathe('paint', IRON_G, [(0.2, 0.16), (0.07, 0.8), (0.045, 3.3)], 15)
    else:
        k.lathe('paint', IRON_G, [(0.23, 0.16), (0.23, 0.24), (0.17, 0.3), (0.15, 0.55), (0.18, 0.62), (0.18, 0.68), (0.1, 0.78), (0.075, 0.95), (0.07, 1.05)], 14)
        n = 12 if L == 0 else 6
        P, f = [], []
        for z, r in ((1.0, 0.07), (2.95, 0.05)):
            P += [(math.cos(TAU * i / (2 * n)) * r * (1 if i % 2 else 0.82), math.sin(TAU * i / (2 * n)) * r * (1 if i % 2 else 0.82), z) for i in range(2 * n)]
        f = [(i, (i + 1) % (2 * n), 2 * n + (i + 1) % (2 * n), 2 * n + i) for i in range(2 * n)]
        k.m('paint', IRON_G).add(P, f, 'paint')
        k.lathe('paint', IRON_G, [(0.05, 2.9), (0.09, 2.95), (0.1, 3.02), (0.06, 3.08), (0.045, 3.3), (0.1, 3.36), (0.12, 3.4), (0.05, 3.42)], 12)
    for s in (-1, 1):
        arm = [(0, 0, 2.86), (s * 0.18, 0, 2.78), (s * 0.4, 0, 2.8), (s * 0.52, 0, 2.93), (s * 0.52, 0, 3.02)]
        k.tube('paint', IRON_G, arm if L < 2 else [arm[0], arm[2], arm[4]], 0.022, 7)
        if L == 0:
            k.tube('paint', IRON_G, spiral(s * 0.26, 2.94, 0.11, 0.03, -math.pi / 2, s * 1.4, 18, 0), 0.01, 5)
        k.lathe('paint', IRON_G, [(0.04, 0), (0.1, 0.05), (0.11, 0.07)], 10, s * 0.52, 0, 3.0)
    for x, z, r in ((0, 3.6, 0.2), (-0.52, 3.23, 0.165), (0.52, 3.23, 0.165)):
        n = [8, 5, 3][L]
        k.lathe('globe', WHITE, [(max(0.03, math.sin(math.pi * i / n)) * r, -math.cos(math.pi * i / n) * r) for i in range(n + 1)], [16, 14, 15][L], x, 0, z)
        if L == 0:
            k.lathe('paint', IRON_G, [(0.045, 0), (0.03, 0.03), (0.008, 0.09)], 8, x, 0, z + r - 0.01)
    k.bulb.append([0, 0, 3.45])
    k.stop(-0.3, 0.3, -0.3, 0.3, 3.6)


# ---------------------------------------------------------------- the glorieta
GR, GZ = 4.3, 0.9        # its base: corner radius and height


def glorieta(k):
    """The bandstand: an octagonal masonry base with steps, cast-iron columns and lacework, a bell roof of painted tin and a lantern on it."""
    L, S = k.L, 8
    ap = GR * math.cos(math.pi / S)
    k.poly('stone', STONE_D, [(GR + 0.12, -1.6), (GR + 0.12, 0.2), (GR + 0.04, 0.24)], S)
    k.poly('plaster', CREAM, [(GR, 0.2), (GR, 0.74)], S)
    k.poly('stone', STONE, [(GR, 0.72), (GR + 0.1, 0.76), (GR + 0.12, 0.84), (GR + 0.12, GZ - 0.012), (0.01, GZ - 0.012)], S)
    ang = lambda i: math.pi / S + TAU * i / S
    corner = lambda i, r: (math.cos(ang(i)) * r, math.sin(ang(i)) * r)
    front = 5                                   # side 5: between the corners 5 and 6, facing -y
    # the floor: hydraulic tiles in rings of two colours
    if L < 2:
        for j, (r0, r1, col) in enumerate(((0.0, 0.9, RED), (0.9, 1.1, WHITE), (1.1, 2.6, YELLOW), (2.6, 2.85, RED), (2.85, 3.75, (0.5, 0.46, 0.38)))):
            for i in range(S):
                a, b = corner(i, r0), corner(i, r1)
                c, d = corner(i + 1, r1), corner(i + 1, r0)
                k.m('stone', tuple(c * 0.62 for c in col)).add([(*a, GZ + 0.002), (*b, GZ + 0.002), (*c, GZ + 0.002), (*d, GZ + 0.002), (0, 0, GZ - 0.02)], [(0, 1, 2, 3)] if r0 else [(4, 1, 2)], 'stone')
    # panels on the base
    if L == 0:
        for i in range(S):
            if i == front:
                continue
            (ax, ay), (bx_, by) = corner(i, GR), corner(i + 1, GR)
            t = V((bx_ - ax, by - ay, 0)); W = t.length; t.normalize()
            fr = Frame((ax, ay, 0), t, (t.y, -t.x, 0))
            o = [(0.3, 0.32), (W - 0.3, 0.32), (W - 0.3, 0.64), (0.3, 0.64)]
            q = [(0.36, 0.38), (W - 0.36, 0.38), (W - 0.36, 0.58), (0.36, 0.58)]
            ring(k.m('stone', STONE), fr, o, q, 0, 0.03, 'stone')
    # the steps, with their cheeks
    n, w = 5, 1.25
    for i in range(n):
        y1 = -ap - 0.3 * (n - i)
        z = GZ * (i + 1) / (n + 1)
        k.box('stone', STONE, -w, w, y1, -ap + 0.05, z - GZ / (n + 1) - (1.4 if i == 0 else 0), z)
        k.stand(0, y1 + 0.15, w, 0.15, z)
    for s in (-1, 1):
        x0, x1 = sorted((s * w, s * (w + 0.32)))
        k.box('stone', STONE, x0, x1, -ap - 0.3 * n - 0.1, -ap + 0.02, -1.4, 0.42)
        k.box('stone', STONE, x0, x1, -ap - 0.75, -ap + 0.02, 0.42, 0.86)
        k.stop(x0, x1, -ap - 0.3 * n - 0.1, -ap, 0.9)
        if L < 2:
            urn_shape(k, (x0 + x1) / 2, -ap - 0.3 * n + 0.1, 0.42, 0.55)
    for a in (0.0, math.pi / 4):
        k.stand(0, 0, ap, GR * math.sin(math.pi / S), GZ, a)
        k.stand(0, 0, GR * math.sin(math.pi / S), ap, GZ, a)
    # columns, rails, lace
    R, top = 3.95, GZ + 3.0
    for i in range(S):
        x, y = corner(i, R)
        if L == 2:
            k.lathe('paint', IRON_G, [(0.07, GZ), (0.055, top)], 9, x, y)
        else:
            k.poly('paint', IRON_G, [(0.13, GZ), (0.13, GZ + 0.45), (0.1, GZ + 0.5)], 8, x, y)
            k.lathe('paint', IRON_G, [(0.075, GZ + 0.5), (0.055, GZ + 0.62), (0.05, top - 0.5), (0.075, top - 0.45), (0.05, top - 0.4), (0.06, top - 0.2), (0.13, top - 0.08), (0.13, top)], 10, x, y)
        k.solid.append([x, y, 0.14, 0.14, 0, top])
        (ax, ay), (bx_, by) = (x, y), corner(i + 1, R)
        t = V((bx_ - ax, by - ay, 0)); W = t.length; t.normalize()
        fr = Frame((ax, ay, 0), t, (t.y, -t.x, 0))
        P = lambda u, z, o=0.0: tuple(fr(u, o, z))
        k.box('paint', IRON_G, -0.06, W + 0.06, -0.06, 0.06, top, top + 0.16, fr)
        if L < 2:      # brackets and the pierced valance under the beam
            for s, u0 in ((1, 0.05), (-1, W - 0.05)):
                k.tube('paint', IRON_G, [P(u0, top - 0.75), P(u0 + s * 0.12, top - 0.42), P(u0 + s * 0.36, top - 0.16), P(u0 + s * 0.75, top - 0.02)], 0.018, 5)
                if L == 0:
                    k.tube('paint', IRON_G, [P(u0 + s * (0.17 + math.cos(1.5 * TAU * j / 14) * 0.13 * (1 - 0.7 * j / 14)), top - 0.17 + math.sin(1.5 * TAU * j / 14) * 0.13 * (1 - 0.7 * j / 14)) for j in range(15)], 0.01, 4)
            k.box('paint', IRON_G, 0.05, W - 0.05, -0.012, 0.012, top - 0.3, top - 0.275, fr)
            for j in range(1, 14 if L == 0 else 6):
                u = W * j / (14 if L == 0 else 6)
                k.box('paint', IRON_G, u - 0.009, u + 0.009, -0.009, 0.009, top - 0.29, top, fr)
        if i != front:
            k.box('paint', IRON_G, 0.05, W - 0.05, -0.035, 0.035, GZ + 0.92, GZ + 0.98, fr)
            k.box('paint', IRON_G, 0.05, W - 0.05, -0.02, 0.02, GZ + 0.1, GZ + 0.14, fr)
            m = [19, 9, 0][L]
            for j in range(1, m):
                u = W * j / m
                k.box('paint', IRON_G, u - 0.011, u + 0.011, -0.011, 0.011, GZ + 0.12, GZ + 0.93, fr)
                if L == 0 and j % 2:
                    k.lathe('paint', IRON_G, [(0.01, -0.05), (0.032, 0), (0.01, 0.05)], 6, *P(u, 0)[:2], GZ + 0.55)
            c = fr(W / 2, 0, 0)
            k.solid.append([c.x, c.y, W / 2, 0.09, math.atan2(t.y, t.x), GZ + 1.0])
    # the roof: a bell of tin on eight sides, its hips ribbed, a scalloped eave; the ceiling boarded
    z0 = top + 0.16
    prof = [(GR + 0.42, z0 - 0.02), (GR + 0.44, z0 + 0.05), (3.6, z0 + 0.42), (2.7, z0 + 0.8), (1.9, z0 + 1.2), (1.25, z0 + 1.62), (0.95, z0 + 1.95)]
    k.poly('paint', TIN, prof if L < 2 else [prof[1], prof[3], prof[6]], S)
    k.poly('timber', (0.42, 0.45, 0.4), [(GR + 0.36, z0 - 0.03), (GR + 0.36, z0 - 0.008)], S)
    if L < 2:
        for i in range(S):
            k.tube('paint', tuple(c * 0.8 for c in TIN), [(*corner(i, r), z + 0.01) for r, z in prof[1:]], 0.035, 5)
            (ax, ay), (bx_, by) = corner(i, GR + 0.42), corner(i + 1, GR + 0.42)
            t = V((bx_ - ax, by - ay, 0)); W = t.length; t.normalize()
            fr = Frame((ax, ay, 0), t, (t.y, -t.x, 0))
            m = 16 if L == 0 else 7
            o = [(W, z0 + 0.02)] + [(0, z0 + 0.02)]
            for j in range(m):
                o += [(W * j / m, z0 - 0.09), (W * (j + 0.5) / m, z0 - 0.19)]
            o += [(W, z0 - 0.09)]
            prism(k.m('paint', CREAM), fr, o[1:] + [o[0]], -0.012, 0.012, 'paint')
            if L == 0:
                for j in range(1, 4):         # the standing seams of the tin
                    pts = []
                    for r, z in prof[1:]:
                        a, b = V(corner(i, r)), V(corner(i + 1, r)); q = a.lerp(b, j / 4)
                        pts.append((q.x, q.y, z + 0.004))
                    k.tube('paint', TIN, pts, 0.014, 3)
    zl = z0 + 1.95
    k.poly('paint', CREAM, [(0.98, zl - 0.02), (0.98, zl + 0.06), (0.8, zl + 0.08)], S)
    if L < 2:
        for i in range(S):
            x, y = corner(i, 0.74)
            k.box('paint', IRON_G, x - 0.03, x + 0.03, y - 0.03, y + 0.03, zl + 0.05, zl + 0.62)
        k.poly('timber', WOOD_D, [(0.62, zl + 0.05), (0.62, zl + 0.6)], S)
    else:
        k.poly('timber', WOOD_D, [(0.72, zl + 0.05), (0.72, zl + 0.6)], S)
    k.poly('paint', TIN, [(1.0, zl + 0.6), (1.0, zl + 0.66), (0.55, zl + 0.9), (0.2, zl + 1.2), (0.05, zl + 1.5)], S)
    k.lathe('paint', YELLOW, [(0.03, 0), (0.1, 0.08), (0.03, 0.18), (0.02, 0.5), (0.004, 0.75)], 8, 0, 0, zl + 1.48)
    k.bulb.append([0, 0, top - 0.25])
    if L < 2:
        k.lathe('globe', WHITE, [(0.03, -0.17), (0.12, -0.11), (0.17, 0), (0.12, 0.11), (0.04, 0.17)], 12, 0, 0, top - 0.25)
        k.tube('paint', IRON, [(0, 0, top - 0.1), (0, 0, z0 - 0.02)], 0.012, 4)


# ---------------------------------------------------------------- water
def _fall(k, r0, z0, r1, z1):
    """A thin curtain of water from a lip to the bowl below, curving out."""
    k.lathe('water', (0.82, 0.88, 0.9), [(r0 + (r1 - r0) * math.sqrt(t), z0 + (z1 - z0) * t) for t in (0, 0.12, 0.35, 0.65, 1)], 28, cap=False)


def _disc(k, r, z, col=(0.05, 0.13, 0.13)):
    n = k.seg(30)
    k.m('water', col).add([(math.cos(TAU * i / n) * r, math.sin(TAU * i / n) * r, z) for i in range(n)], [tuple(range(n))], 'water')


def fountain(k):
    """The two-tiered fountain in its round basin."""
    L = k.L
    k.lathe('stone', STONE_D, [(3.75, -0.9), (3.75, 0.1), (3.68, 0.14)], 40)
    k.stand(0, 0, 2.6, 2.6, 0.14); k.stand(0, 0, 2.6, 2.6, 0.14, math.pi / 4); k.stand(0, 0, 3.4, 1.4, 0.14); k.stand(0, 0, 1.4, 3.4, 0.14)
    k.lathe('stone', STONE, [(3.05, 0.12), (3.12, 0.2), (3.0, 0.28), (2.98, 0.5), (3.08, 0.56), (3.2, 0.62), (3.2, 0.7), (3.12, 0.74), (2.82, 0.74), (2.76, 0.7), (2.74, 0.3), (0.1, 0.28)], 44)
    _disc(k, 2.76, 0.6)
    k.poly('stone', STONE, [(0.72, 0.28), (0.72, 0.75), (0.62, 0.82)], 8)
    k.lathe('stone', STONE, [(0.45, 0.8), (0.34, 0.95), (0.26, 1.2), (0.24, 1.45), (0.36, 1.6), (0.7, 1.72), (1.2, 1.84), (1.5, 2.0), (1.56, 2.08), (1.5, 2.1), (1.4, 2.05), (0.9, 1.92), (0.24, 1.88)], 32)
    _disc(k, 1.44, 2.07)
    k.lathe('stone', STONE, [(0.24, 1.88), (0.2, 2.2), (0.15, 2.5), (0.22, 2.62), (0.5, 2.72), (0.74, 2.84), (0.78, 2.9), (0.72, 2.91), (0.4, 2.84), (0.12, 2.82)], 24)
    _disc(k, 0.72, 2.89)
    k.lathe('stone', STONE, [(0.13, 2.82), (0.09, 3.0), (0.13, 3.08), (0.19, 3.18), (0.19, 3.32), (0.1, 3.48), (0.02, 3.56)], 14)
    if L == 0:
        for i in range(16):        # gadroons under the lower bowl
            a = TAU * i / 16
            k.tube('stone', STONE, [(math.cos(a) * r, math.sin(a) * r, z) for r, z in ((0.4, 1.6), (0.78, 1.715), (1.2, 1.82), (1.46, 1.96))], [0.03, 0.05, 0.07, 0.03], 6)
        for i in range(8):         # leaves on the shaft
            a = TAU * i / 8
            k.tube('stone', STONE, [(math.cos(a) * r, math.sin(a) * r, z) for r, z in ((0.4, 0.84), (0.33, 1.05), (0.33, 1.24), (0.4, 1.34))], [0.09, 0.075, 0.05, 0.02], 6)
    if L < 2:
        _fall(k, 0.78, 2.9, 1.02, 2.08); _fall(k, 1.56, 2.08, 1.95, 0.61)
    for a in (0, math.pi / 4):
        k.solid.append([0, 0, 2.95, 1.25, a, 0.74]); k.solid.append([0, 0, 1.25, 2.95, a, 0.74])
    k.stop(-0.6, 0.6, -0.6, 0.6, 3.4)


def fountain_small(k):
    """A low basin with a bowl on a baluster, as at the corners of the Parque Central."""
    k.lathe('stone', MARBLE, [(1.95, -0.9), (1.95, 0.1), (1.8, 0.12), (1.78, 0.42), (1.88, 0.48), (1.9, 0.56), (1.82, 0.6), (1.6, 0.6), (1.56, 0.55), (1.54, 0.2), (0.1, 0.2)], 32)
    _disc(k, 1.57, 0.46)
    k.lathe('stone', MARBLE, [(0.36, 0.2), (0.36, 0.5), (0.22, 0.6), (0.17, 0.8), (0.24, 1.0), (0.15, 1.1), (0.3, 1.18), (0.66, 1.28), (0.84, 1.4), (0.86, 1.46), (0.8, 1.47), (0.5, 1.4), (0.1, 1.38)], 22)
    _disc(k, 0.79, 1.45)
    k.lathe('stone', MARBLE, [(0.1, 1.38), (0.07, 1.6), (0.12, 1.68), (0.08, 1.8), (0.02, 1.86)], 10)
    if k.L < 2:
        _fall(k, 0.86, 1.46, 1.1, 0.47)
        k.tube('water', (0.85, 0.9, 0.92), [(0, 0, 1.8), (0, 0, 2.2), (0, 0, 2.45)], [0.02, 0.035, 0.012], 6)
    for a in (0, math.pi / 4):
        k.solid.append([0, 0, 1.75, 0.75, a, 0.6]); k.solid.append([0, 0, 0.75, 1.75, a, 0.6])


# ---------------------------------------------------------------- sculpture
def sculpt(k, mat, col, build, voxel, scale, at, tris):
    """Rough solids run together into one carved surface (voxel remesh, smoothed, thinned to `tris`): figures that read as marble, not as balls."""
    mb = MB('sculpt'); build(mb)
    me = bpy.data.meshes.new('sculpt'); me.from_pydata(mb.v, [], mb.f); me.update()
    ob = bpy.data.objects.new('sculpt', me); bpy.context.scene.collection.objects.link(ob)
    r = ob.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel
    s = ob.modifiers.new('s', 'SMOOTH'); s.factor = 0.5; s.iterations = 4
    d = ob.modifiers.new('d', 'DECIMATE')
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    full = len(ob.evaluated_get(dg).data.polygons) * 2
    d.ratio = min(1.0, tris * 2.0 / max(1, full)) if full > tris else 1.0
    dg.update(); ev = ob.evaluated_get(dg).to_mesh()
    d.ratio *= tris / max(1, sum(len(p.vertices) - 2 for p in ev.polygons)); d.ratio = min(1.0, d.ratio)
    dg.update(); ev = ob.evaluated_get(dg).to_mesh()
    k.m(mat, col).add([(at[0] + v.co.x * scale, at[1] + v.co.y * scale, at[2] + v.co.z * scale) for v in ev.vertices], [tuple(p.vertices) for p in ev.polygons], mat)
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)


def _ball(mb, c, r, n=14):
    m = n // 2
    rx, ry, rz = r if isinstance(r, tuple) else (r, r, r)
    P = [(c[0] + math.sin(math.pi * (j + 0.02) / (m + 0.04)) * math.cos(TAU * i / n) * rx, c[1] + math.sin(math.pi * (j + 0.02) / (m + 0.04)) * math.sin(TAU * i / n) * ry, c[2] - math.cos(math.pi * (j + 0.02) / (m + 0.04)) * rz) for j in range(m + 1) for i in range(n)]
    mb.add(P, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(m) for i in range(n)] + [tuple(reversed(range(n))), tuple(range(m * n, (m + 1) * n))], 's')


def _limb(mb, a, b, r0, r1, n=12):
    a, b = Vector(a), Vector(b); t = (b - a).normalized()
    u = t.cross(Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))).normalized(); w = u.cross(t)
    P = [tuple(p + (u * math.cos(TAU * i / n) + w * math.sin(TAU * i / n)) * r) for p, r in ((a, r0), (b, r1)) for i in range(n)]
    mb.add(P, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(reversed(range(n))), tuple(range(n, 2 * n))], 's')
    _ball(mb, a, r0, 10); _ball(mb, b, r1, 10)


def _head(mb, x, y, z, s=1.0):
    """Marti's: the high broad forehead, hair swept back, deep brows, the full moustache. The face looks to -y."""
    b = lambda dx, dy, dz, r: _ball(mb, (x + dx * s, y + dy * s, z + dz * s), tuple(v * s for v in r))
    b(0, 0.012, 0.045, (0.082, 0.1, 0.092)); b(0, -0.014, -0.035, (0.075, 0.08, 0.082)); b(0, -0.046, -0.092, (0.044, 0.04, 0.032))
    b(0, 0.05, 0.055, (0.09, 0.08, 0.082)); b(-0.066, 0.04, 0.02, (0.024, 0.045, 0.055)); b(0.066, 0.04, 0.02, (0.024, 0.045, 0.055))      # the hair, thick at the temples
    b(0, -0.076, 0.022, (0.058, 0.02, 0.014))                    # the brow
    b(0, -0.1, -0.018, (0.014, 0.024, 0.03)); b(0, -0.086, 0.008, (0.011, 0.02, 0.03))        # the nose
    for e in (-1, 1):
        b(e * 0.024, -0.084, -0.052, (0.03, 0.018, 0.012)); b(e * 0.05, -0.07, -0.062, (0.016, 0.016, 0.014))      # the moustache
        b(e * 0.082, 0.012, -0.012, (0.012, 0.02, 0.032)); b(e * 0.045, -0.06, -0.025, (0.022, 0.02, 0.02))
    b(0, -0.078, -0.078, (0.022, 0.014, 0.008))


def _marti(mb):
    """The figure: 1.8 m, in his long frock coat, his right arm raised to the people. The face to -y."""
    for x, y in ((-0.1, 0.02), (0.11, -0.07)):
        _limb(mb, (x, y, 0.92), (x * 1.05, y - 0.01, 0.5), 0.1, 0.075); _limb(mb, (x * 1.05, y - 0.01, 0.5), (x * 1.1, y + 0.02, 0.09), 0.075, 0.055)
        _ball(mb, (x * 1.12, y - 0.06, 0.04), (0.052, 0.13, 0.045))
    n, rows = 40, [(0.48, 0.235, 0.215), (0.62, 0.225, 0.2), (0.8, 0.205, 0.175), (0.98, 0.18, 0.145), (1.08, 0.172, 0.135), (1.25, 0.2, 0.148), (1.4, 0.215, 0.145), (1.48, 0.18, 0.12), (1.53, 0.09, 0.08)]
    P = []
    for z, rx, ry in rows:           # the coat, its skirts in folds and open down the front
        for i in range(n):
            a = TAU * i / n; f = max(0.0, (1.0 - z) / 0.5)
            r = 1 + 0.06 * f * math.sin(a * 9 + 1.3) - 0.22 * f * max(0.0, 1 - abs(((a - 1.5 * math.pi + math.pi) % TAU) - math.pi) / 0.3)
            P.append((math.cos(a) * rx * r, 0.01 + math.sin(a) * ry * r, z))
    mb.add(P, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(rows) - 1) for i in range(n)] + [tuple(reversed(range(n))), tuple(range((len(rows) - 1) * n, len(rows) * n))], 's')
    for e in (-1, 1):
        _limb(mb, (e * 0.03, -0.142, 1.12), (e * 0.085, -0.125, 1.46), 0.018, 0.028, 8)       # the lapels
    _ball(mb, (0, -0.1, 1.515), (0.05, 0.03, 0.025))                                      # the bow tie
    _limb(mb, (0, 0.01, 1.48), (0, 0, 1.6), 0.062, 0.055); _head(mb, 0, -0.005, 1.7, 1.08)
    _limb(mb, (-0.2, 0.01, 1.42), (-0.4, -0.13, 1.55), 0.078, 0.062); _limb(mb, (-0.4, -0.13, 1.55), (-0.5, -0.34, 1.82), 0.06, 0.044)      # the raised arm
    _ball(mb, (-0.515, -0.385, 1.875), (0.036, 0.03, 0.05))
    for i in range(4):
        _limb(mb, (-0.54 + i * 0.018, -0.39, 1.9), (-0.565 + i * 0.024, -0.43 - 0.006 * i, 1.965 + 0.008 * i), 0.012, 0.009, 6)
    _limb(mb, (0.2, 0.01, 1.42), (0.27, 0.03, 1.13), 0.078, 0.06); _limb(mb, (0.27, 0.03, 1.13), (0.19, -0.14, 0.99), 0.058, 0.042)
    _ball(mb, (0.165, -0.175, 0.985), (0.042, 0.04, 0.042)); _limb(mb, (0.12, -0.2, 0.96), (0.24, -0.15, 1.02), 0.028, 0.028, 8)     # a rolled paper in his hand
    _limb(mb, (0.16, 0.16, 0.0), (0.14, 0.12, 0.6), 0.12, 0.09)                    # the support behind him


def marti(k):
    """The monument of the Parque Central: steps, a great pedestal with figures in relief, Marti in white marble."""
    L = k.L
    for i, (w, h) in enumerate(((3.7, 0.2), (3.25, 0.4), (2.8, 0.6))):
        k.box('stone', MARBLE, -w, w, -w, w, h - 0.2 - (1.8 if i == 0 else 0), h)
    k.stand(0, 0, 2.8, 2.8, 0.6); k.stand(0, 0, 3.25, 3.25, 0.4); k.stand(0, 0, 3.7, 3.7, 0.2)
    k.poly('stone', MARBLE, [(2.6, 0.6), (2.6, 0.95), (2.45, 1.05), (2.3, 1.12), (2.22, 1.3)], 4)
    k.poly('stone', MARBLE, [(2.12, 1.28), (2.05, 4.3), (2.2, 4.4), (2.36, 4.5), (2.5, 4.62), (2.5, 4.8), (2.1, 4.9), (1.6, 5.0), (1.55, 5.7), (1.68, 5.8), (1.68, 5.95), (0.2, 6.0)], 4)
    for s in range(4):
        a = s * math.pi / 2
        fr = Frame((0, 0, 0), (math.cos(a), math.sin(a), 0), (math.sin(a), -math.cos(a), 0))
        if L < 2:
            o, q = [(-1.2, 1.5), (1.2, 1.5), (1.2, 4.0), (-1.2, 4.0)], [(-1.1, 1.6), (1.1, 1.6), (1.1, 3.9), (-1.1, 3.9)]
            ring(k.m('stone', MARBLE), fr, o, q, 1.4, 1.55, 'stone')
        if L == 0:                   # the procession in relief: figures striding, palms between them
            rnd = random.Random(7 + s)
            for j in range(6):
                u, h = -0.88 + j * 0.35, 1.45 + rnd.random() * 0.2
                def fig(mb, u=u, h=h, j=j):
                    P = lambda x, z, o=0.0: tuple(fr(u + x, 1.47 + o, 1.65 + z * h))
                    st = 0.07 if j % 2 else 0.04
                    _limb(mb, P(-st, 0.02), P(-0.02, 0.5), 0.04, 0.06, 8); _limb(mb, P(st, 0.02), P(0.02, 0.5), 0.04, 0.06, 8)
                    _limb(mb, P(0, 0.48), P(0.01, 0.8), 0.085, 0.1, 8); _ball(mb, P(0.015, 0.97, 0.02), 0.075, 10)
                    _limb(mb, P(0.09, 0.8), P(0.15 if j % 3 else 0.17, 0.62 if j % 3 else 1.05), 0.035, 0.028, 6); _limb(mb, P(-0.09, 0.8), P(-0.12, 0.52), 0.035, 0.028, 6)
                sculpt(k, 'stone', MARBLE, fig, 0.03, 1.0, (0, 0, 0), 420)
    if L < 2:                        # the bronze wreath on the front, the palm under it
        k.tube('plain', BRONZE, [(math.cos(TAU * i / 20) * 0.34, -1.12, 5.35 + math.sin(TAU * i / 20) * 0.26) for i in range(20)], 0.045, 6, closed=True)
    sculpt(k, 'stone', MARBLE, _marti, [0.016, 0.03, 0.05][L], 1.75, (0, 0, 5.98), [9000, 2200, 420][L])
    k.stop(-1.85, 1.85, -1.85, 1.85, 6.0)


def bust(k):
    """The bust of Marti that every park and school yard has: white, on a plain pillar, a bed of stones at its foot."""
    L = k.L
    k.box('stone', STONE_D, -0.75, 0.75, -0.75, 0.75, -0.8, 0.15)
    k.box('plaster', WHITE, -0.4, 0.4, -0.36, 0.36, 0.15, 0.32)
    k.poly('plaster', WHITE, [(0.42, 0.3), (0.36, 1.4), (0.42, 1.44), (0.44, 1.52), (0.3, 1.56)], 4)
    if L < 2:
        k.box('plain', BRONZE, -0.17, 0.17, -0.295, -0.2, 0.85, 1.12)
    def b(mb):
        _ball(mb, (0, 0.01, 0.12), (0.2, 0.115, 0.13)); _ball(mb, (-0.13, 0.01, 0.13), (0.1, 0.09, 0.09)); _ball(mb, (0.13, 0.01, 0.13), (0.1, 0.09, 0.09))
        _limb(mb, (0, 0.02, 0.0), (0, 0.02, -0.03), 0.09, 0.1); _limb(mb, (0, 0.015, 0.18), (0, 0.012, 0.33), 0.078, 0.064); _head(mb, 0, -0.008, 0.385, 1.12)
        for e in (-1, 1):
            _limb(mb, (e * 0.05, 0.02, 0.25), (e * 0.17, 0.015, 0.185), 0.05, 0.055)       # the slope of the shoulders
            _limb(mb, (e * 0.02, -0.104, 0.07), (e * 0.07, -0.058, 0.225), 0.016, 0.02, 8)   # the lapels, flat on the chest
        _ball(mb, (0, -0.066, 0.235), (0.045, 0.022, 0.018))
    sculpt(k, 'plaster', WHITE, b, [0.0085, 0.016, 0.03][L], 1.35, (0, 0, 1.66), [6500, 1200, 220][L])
    k.stop(-0.55, 0.55, -0.55, 0.55, 2.4)


def obelisk(k):
    """The monument of the Plaza Central: three steps, a pedestal with bronze reliefs, the shaft, the star."""
    L = k.L
    for i, r in enumerate((8.0, 7.55, 7.1)):
        k.poly('stone', STONE if i % 2 else STONE_D, [(r, 0.18 * i - (2.6 if i == 0 else 0)), (r, 0.18 * (i + 1) - 0.03), (r - 0.03, 0.18 * (i + 1)), (0.02, 0.18 * (i + 1))], 16)
    for i, r in ((2, 7.1), (1, 7.55), (0, 8.0)):
        c, s = r * math.cos(math.pi / 16), r * math.sin(math.pi / 16) * 1.02
        for j in range(8):
            k.stand(0, 0, c, s, 0.18 * (i + 1), j * math.pi / 8)
        k.stand(0, 0, r * 0.8, r * 0.52, 0.18 * (i + 1)); k.stand(0, 0, r * 0.52, r * 0.8, 0.18 * (i + 1)); k.stand(0, 0, r * 0.68, r * 0.68, 0.18 * (i + 1))
    q = math.sqrt(2)
    k.poly('stone', STONE_D, [(3.1 * q, 0.54), (3.1 * q, 1.0), (2.95 * q, 1.1)], 4)
    k.poly('stone', STONE, [(2.6 * q, 1.08), (2.6 * q, 1.3), (2.4 * q, 1.42), (2.4 * q, 3.7), (2.52 * q, 3.8), (2.75 * q, 3.92), (2.75 * q, 4.12), (2.3 * q, 4.25), (1.9 * q, 4.4), (1.9 * q, 4.9), (1.75 * q, 5.0)], 4)
    z, r = 5.0, 1.42
    courses = [14, 5, 1][L]
    for i in range(courses):          # the shaft in courses, each a hair in at its joint
        a, b = i / courses, (i + 1) / courses
        r0, r1 = 1.42 - 0.52 * a, 1.42 - 0.52 * b
        z0, z1 = z + 20 * a, z + 20 * b
        k.poly('stone', STONE if L else tuple(c * (0.95 + 0.1 * ((i * 7) % 5) / 5) for c in STONE), [(r0 * q - 0.02, z0), (r0 * q, z0 + 0.025), (r1 * q, z1 - 0.025), (r1 * q - 0.02, z1)] if L == 0 else [(r0 * q, z0), (r1 * q, z1)], 4)
    k.poly('stone', MARBLE, [(0.9 * q, 25), (0.02, 26.9)], 4)
    def star(y, zc, R, d):
        o = [(math.sin(TAU * i / 10) * (R if i % 2 == 0 else R * 0.4), zc + math.cos(TAU * i / 10) * (R if i % 2 == 0 else R * 0.4)) for i in range(10)]
        for s in (-1, 1):
            P = [(x, y, z) for x, z in o] + [(0, y + s * d, zc)]
            k.m('plain', (0.4, 0.26, 0.06)).add(P, [(i, (i + 1) % 10, 10) for i in range(10)], 'plain')
    star(0, 27.7, 0.95, 0.2)
    for s in range(4):
        a = s * math.pi / 2
        fr = Frame((0, 0, 0), (math.cos(a), math.sin(a), 0), (math.sin(a), -math.cos(a), 0))
        if L < 2:
            k.box('plain', BRONZE, -1.6, 1.6, 2.38, 2.45, 1.75, 3.4, fr)
            ring(k.m('stone', STONE_D), fr, [(-1.78, 1.57), (1.78, 1.57), (1.78, 3.58), (-1.78, 3.58)], [(-1.6, 1.75), (1.6, 1.75), (1.6, 3.4), (-1.6, 3.4)], 2.38, 2.5, 'stone')
        if L == 0:                      # cane cutters in bronze: the zafra
            for j in range(5):
                u = -1.2 + j * 0.6
                def fig(mb, u=u, j=j):
                    P = lambda x, z, o=0.0: tuple(fr(u + x, 2.45 + o, 1.82 + z * 1.3))
                    _limb(mb, P(-0.12, 0), P(-0.02, 0.5), 0.045, 0.065, 8); _limb(mb, P(0.12, 0), P(0.02, 0.5), 0.045, 0.065, 8)
                    _limb(mb, P(0, 0.48), P(0.05, 0.82), 0.09, 0.105, 8); _ball(mb, P(0.09, 1.0, 0.02), 0.075, 10); _limb(mb, P(-0.03, 1.05), P(0.21, 1.05), 0.022, 0.022, 6)
                    _limb(mb, P(0.12, 0.82), P(0.27, 0.95 if j % 2 else 0.55), 0.04, 0.032, 6); _limb(mb, P(0.27, 0.95 if j % 2 else 0.55), P(0.33, 1.2 if j % 2 else 0.3), 0.03, 0.02, 6)
                sculpt(k, 'plain', BRONZE, fig, 0.032, 1.0, (0, 0, 0), 420)
    for i in range(8):                  # bollards and chains round the lowest step
        a, b = math.pi / 8 + TAU * i / 8, math.pi / 8 + TAU * (i + 1) / 8
        x, y = math.cos(a) * 5.6, math.sin(a) * 5.6
        k.lathe('paint', IRON, [(0.14, 0.54), (0.14, 0.62), (0.09, 0.68), (0.08, 1.2), (0.13, 1.26), (0.13, 1.32), (0.03, 1.42)], 10, x, y)
        k.solid.append([x, y, 0.15, 0.15, 0, 1.4])
        if L < 2 and i % 2:      # (every other gap stays open to walk through)
            x1, y1 = math.cos(b) * 5.6, math.sin(b) * 5.6
            k.tube('paint', IRON, [(x + (x1 - x) * t, y + (y1 - y) * t, 1.18 - 0.35 * 4 * t * (1 - t)) for t in (0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.88, 1)], 0.022, 5)
    k.stop(-3.1, 3.1, -3.1, 3.1, 4.1); k.stop(-1.5, 1.5, -1.5, 1.5, 26)


# ---------------------------------------------------------------- green things, edges
def urn_shape(k, x, y, z, s):
    k.lathe('stone', STONE, [(0.32 * s, 0), (0.32 * s, 0.08 * s), (0.16 * s, 0.16 * s), (0.14 * s, 0.26 * s), (0.36 * s, 0.42 * s), (0.5 * s, 0.66 * s), (0.54 * s, 0.86 * s), (0.62 * s, 0.92 * s), (0.6 * s, 0.98 * s), (0.48 * s, 0.96 * s), (0.3 * s, 0.86 * s)], 16, x, y, z)
    agave(k, x, y, z + 0.86 * s, 0.85 * s)


def agave(k, x, y, z, s):
    rnd = random.Random(int(x * 31 + y * 17) + 5)
    n = [22, 12, 6][k.L]
    for i in range(n):
        a, e = i * 2.39996, 0.25 + 1.1 * i / n
        ln, w = s * (0.95 - 0.25 * i / n) * (0.9 + 0.2 * rnd.random()), 0.075 * s
        d, t = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        up = Vector((0, 0, 1)); o = Vector((x, y, z))
        P = []
        for q, ww in ((0.02, 0.8), (0.35, 1.15), (0.7, 0.7), (1.0, 0.02)):
            c = o + d * (ln * q * math.cos(e)) + up * (ln * (q * math.sin(e) - 0.18 * q * q * math.cos(e)))
            P += [tuple(c - t * w * ww), tuple(c - up * 0.018 * s), tuple(c + t * w * ww), tuple(c + up * 0.006 * s)]
        f = [(j * 4 + i2, j * 4 + (i2 + 1) % 4, (j + 1) * 4 + (i2 + 1) % 4, (j + 1) * 4 + i2) for j in range(3) for i2 in range(4)]
        g = 0.85 + 0.3 * rnd.random()
        k.m('plain', (0.1 * g, 0.19 * g, 0.11 * g)).add(P, f, 'plain') if k.L == 0 else k.m('plain', (0.1, 0.19, 0.11)).add(P, f, 'plain')


def urn(k):
    k.box('stone', STONE_D, -0.42, 0.42, -0.42, 0.42, -0.5, 0.12); k.box('stone', STONE, -0.34, 0.34, -0.34, 0.34, 0.12, 0.62); k.box('stone', STONE, -0.4, 0.4, -0.4, 0.4, 0.62, 0.7)
    urn_shape(k, 0, 0, 0.7, 0.95)
    k.stop(-0.42, 0.42, -0.42, 0.42, 1.6)


def hedge(k):
    """A metre and a half of clipped hedge (croton and myrtle), set end to end and draped over the ground."""
    nx, nr = [(9, 10), (3, 6), (1, 4)][k.L]
    P = []
    for i in range(nx + 1):
        x = -0.75 + 1.5 * i / nx
        for j in range(nr + 1):
            t = j / nr
            a = math.pi * (1 - t)
            c, s = math.cos(a), math.sin(a)
            y, z = 0.33 * math.copysign(abs(c) ** 0.45, c), 0.72 * abs(s) ** 0.42
            if k.L == 0:                       # (periodic along x: the ends meet the next one's)
                th = TAU * i / nx
                q = Vector((math.cos(th) * 0.8, math.sin(th) * 0.8, t * 5)); d = noise.noise(q * 2.3) * 0.07 + noise.noise(q * 5.1) * 0.05
                y *= 1 + d * 1.6; z *= 1 + d
            P.append((x, y, z - 0.03))
    m = nr + 1
    f = [(i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1) for i in range(nx) for j in range(nr)] + [tuple(range(m)), tuple(reversed(range(nx * m, nx * m + m)))]
    k.m('leaf', LEAF).add(P, f, 'leaf')
    if k.L == 0:                          # sprigs that break the outline
        rnd = random.Random(3)
        for _ in range(26):
            x, a = rnd.uniform(-0.72, 0.72), rnd.uniform(0.3, math.pi - 0.3)
            y, z = 0.33 * math.copysign(abs(math.cos(a)) ** 0.45, math.cos(a)), 0.7 * abs(math.sin(a)) ** 0.42
            d = Vector((rnd.uniform(-0.4, 0.4), math.cos(a), math.sin(a) + 0.3)).normalized(); o = Vector((x, y, z)); t = d.cross(Vector((1, 0.3, 0))).normalized()
            k.m('leaf', (0.7, 0.78, 0.4)).add([tuple(o - t * 0.05), tuple(o + d * 0.06 + t * 0.055), tuple(o + d * 0.15), tuple(o + d * 0.05 - t * 0.06), tuple(o - d * 0.03)], [(0, 1, 2), (0, 2, 3), (4, 2, 1), (4, 3, 2)], 'leaf')
    k.stop(-0.75, 0.75, -0.3, 0.3, 0.7)


def _flowers(k, cols, seed):
    """A square metre and a half of bedding: a low mound of leaves, full of flowers."""
    L, rnd = k.L, random.Random(seed)
    n = [8, 4, 2][L]
    P = [(-0.75 + 1.5 * i / n, -0.75 + 1.5 * j / n, (0.2 if 0 < i < n and 0 < j < n else 0.12) + (noise.noise(Vector((i * 1.7, j * 1.3, seed))) * 0.07 if 0 < i < n and 0 < j < n else 0)) for i in range(n + 1) for j in range(n + 1)]
    m = n + 1
    P += [(x, y, -0.05) for x, y in ((-0.75, -0.75), (0.75, -0.75), (0.75, 0.75), (-0.75, 0.75))]
    f = [(i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1) for i in range(n) for j in range(n)]
    f += [tuple([m * m] + [i * m for i in range(n + 1)] + [m * m + 1]), tuple([m * m + 1] + [n * m + j for j in range(n + 1)] + [m * m + 2]), tuple([m * m + 2] + [i * m + n for i in range(n, -1, -1)] + [m * m + 3]), tuple([m * m + 3] + [j for j in range(n, -1, -1)] + [m * m])]
    k.m('leaf', LEAF_D).add(P, f, 'leaf')
    for _ in range([95, 34, 10][L]):
        x, y, h, s = rnd.uniform(-0.68, 0.68), rnd.uniform(-0.68, 0.68), rnd.uniform(0.24, 0.38), rnd.uniform(0.04, 0.062) * [1, 1.7, 3.2][L]
        a, tl = rnd.uniform(0, TAU), rnd.uniform(-0.3, 0.3)
        pts = [(x + math.cos(a + TAU * i / 5) * s, y + math.sin(a + TAU * i / 5) * s, h + math.cos(a + TAU * i / 5) * s * tl + 0.012) for i in range(5)] + [(x, y, h - 0.02)]
        k.m('plain', cols[rnd.randrange(len(cols))]).add(pts, [(i, (i + 1) % 5, 5) for i in range(5)] + [(4, 3, 2, 1, 0)][:1], 'plain')


def flowers_red(k): _flowers(k, [(0.6, 0.03, 0.03), (0.7, 0.09, 0.03), (0.66, 0.3, 0.03)], 11)
def flowers_mix(k): _flowers(k, [(0.72, 0.68, 0.6), (0.6, 0.09, 0.27), (0.7, 0.45, 0.05), (0.33, 0.08, 0.4)], 23)


def kerb(k):
    """A metre of the low stone edge between a walk and the lawn."""
    prof = [(-0.09, -0.35), (0.09, -0.35), (0.09, 0.15), (0.065, 0.18), (-0.065, 0.18), (-0.09, 0.15)] if k.L == 0 else [(-0.09, -0.35), (0.09, -0.35), (0.09, 0.18), (-0.09, 0.18)]
    prism(k.m('stone', STONE), Frame((0, 0, 0), (0, 1, 0), (1, 0, 0)), prof, -0.495, 0.495, 'stone')


def wall(k):
    """Two metres of low balustrade: plinth, turned balusters, a rail broad enough to sit on."""
    L = k.L
    k.box('stone', STONE_D, -1, 1, -0.17, 0.17, -0.7, 0.16); k.box('stone', STONE, -1, 1, -0.18, 0.18, 0.62, 0.72)
    if L == 2:
        k.box('stone', tuple(c * 0.62 for c in STONE), -1, 1, -0.06, 0.06, 0.16, 0.62)
    else:
        for i in range(7):
            k.lathe('stone', STONE, [(0.07, 0.16), (0.07, 0.2), (0.045, 0.22), (0.078, 0.33), (0.07, 0.4), (0.04, 0.52), (0.045, 0.56), (0.07, 0.58), (0.07, 0.62)] if L == 0 else [(0.06, 0.16), (0.075, 0.34), (0.045, 0.54), (0.065, 0.62)], 9, -0.86 + i * 0.2867, 0)
    k.stop(-1, 1, -0.18, 0.18, 0.72)


def pier(k):
    """The gate pier at a way in, a stone ball on its head."""
    k.box('stone', STONE_D, -0.3, 0.3, -0.3, 0.3, -0.7, 0.22); k.box('stone', STONE, -0.24, 0.24, -0.24, 0.24, 0.22, 1.2)
    k.box('stone', STONE, -0.31, 0.31, -0.31, 0.31, 1.2, 1.3); k.box('stone', STONE, -0.24, 0.24, -0.24, 0.24, 1.3, 1.36)
    if k.L == 0:
        for s in range(4):
            fr = Frame((0, 0, 0), (math.cos(s * math.pi / 2), math.sin(s * math.pi / 2), 0), (math.sin(s * math.pi / 2), -math.cos(s * math.pi / 2), 0))
            ring(k.m('stone', STONE), fr, [(-0.18, 0.32), (0.18, 0.32), (0.18, 1.1), (-0.18, 1.1)], [(-0.14, 0.36), (0.14, 0.36), (0.14, 1.06), (-0.14, 1.06)], 0.23, 0.26, 'stone')
    n = [8, 5, 3][k.L]
    k.lathe('stone', STONE, [(0.1, 0), (0.07, 0.05)] + [(max(0.02, math.sin(math.pi * i / n)) * 0.2, 0.24 - math.cos(math.pi * i / n) * 0.2) for i in range(1, n + 1)], 14, 0, 0, 1.36)
    k.stop(-0.3, 0.3, -0.3, 0.3, 1.8)


# ---------------------------------------------------------------- the life of the park
def domino(k):
    """A cement table with a tiled top and four stools, a game of dominoes left on it."""
    L = k.L
    k.poly('plaster', (0.5, 0.48, 0.43), [(0.24, -0.3), (0.24, 0.06), (0.15, 0.12), (0.14, 0.66), (0.24, 0.72)], 8)
    k.box('plaster', (0.55, 0.53, 0.47), -0.46, 0.46, -0.46, 0.46, 0.71, 0.79); k.box('paint', (0.05, 0.2, 0.15), -0.38, 0.38, -0.38, 0.38, 0.785, 0.795)
    for a in range(4):
        x, y = math.cos(a * math.pi / 2) * 0.88, math.sin(a * math.pi / 2) * 0.88
        k.lathe('plaster', (0.5, 0.48, 0.43), [(0.16, -0.3), (0.16, 0.05), (0.11, 0.1), (0.11, 0.38), (0.19, 0.42), (0.19, 0.48), (0.17, 0.5)], 12, x, y)
        k.solid.append([x, y, 0.18, 0.18, 0, 0.5])
    if L == 0:
        rnd = random.Random(4); x, y, d = -0.25, 0.05, 0
        for i in range(13):
            fr = Frame((x, y, 0), (1, 0, 0), (0, 1, 0)) if i % 5 else Frame((x, y, 0), (0, 1, 0), (-1, 0, 0))
            k.box('plain', (0.68, 0.65, 0.55), -0.024, 0.024, -0.012, 0.012, 0.795, 0.806, fr)
            x += 0.05 if i < 9 else 0; y -= 0 if i < 9 else 0.05
        for s in range(4):
            for i in range(5):
                a = s * math.pi / 2; u = -0.09 + i * 0.03
                k.box('plain', (0.68, 0.65, 0.55), u - 0.012, u + 0.012, 0.3, 0.311, 0.795, 0.843, Frame((0, 0, 0), (math.cos(a), math.sin(a), 0), (-math.sin(a), math.cos(a), 0)))
    k.stop(-0.46, 0.46, -0.46, 0.46, 0.8)


def swings(k):
    """Welded pipe, two swings: the playground INDER put in every quarter."""
    for x in (-1.9, 1.9):
        for s in (-1, 1):
            k.tube('paint', BLUE, [(x, s * 0.95, -0.2), (x, 0, 2.4)], 0.035, 8)
            k.solid.append([x, s * 0.6, 0.06, 0.4, 0, 2.2])
        k.tube('paint', BLUE, [(x, -0.55, 0.95), (x, 0.55, 0.95)], 0.025, 6)
    k.tube('paint', RED, [(-2.05, 0, 2.4), (2.05, 0, 2.4)], 0.04, 8)
    for i, (x, a) in enumerate(((-0.8, 0.06), (0.8, -0.1))):
        y, z = math.sin(a) * 1.85, 2.4 - math.cos(a) * 1.85
        k.box('timber', WOOD, x - 0.27, x + 0.27, y - 0.1, y + 0.1, z - 0.02, z + 0.02)
        if k.L < 2:
            for e in (-0.24, 0.24):
                k.tube('paint', IRON, [(x + e, 0, 2.38), (x + e, y, z)], 0.01, 4)


def slide(k):
    """The slide: a ladder, a platform, a chute of sheet steel polished by trousers."""
    for x in (-0.28, 0.28):
        k.tube('paint', RED, [(x, 1.55, -0.2), (x, 0.95, 1.75), (x, 0.9, 2.45), (x, 0.4, 2.45), (x, 0.3, 1.8)], 0.025, 7)
        k.tube('paint', RED, [(x, 0.32, -0.2), (x, 0.32, 1.72)], 0.028, 7)
    for i in range([7, 7, 0][k.L]):
        t = (i + 1) / 8
        k.tube('paint', RED, [(-0.28, 1.5 - 0.55 * t, 1.74 * t), (0.28, 1.5 - 0.55 * t, 1.74 * t)], 0.018, 5)
    k.box('paint', YELLOW, -0.3, 0.3, 0.3, 0.96, 1.7, 1.75)
    path = [(0.32, 1.74), (0.0, 1.62), (-0.5, 1.25), (-1.4, 0.55), (-1.75, 0.36), (-2.15, 0.3)]
    if k.L == 2:
        path = [path[0], path[3], path[5]]
    P = []
    for y, z in path:
        P += [(-0.27, y, z + 0.14), (-0.27, y, z), (0.27, y, z), (0.27, y, z + 0.14), (0.3, y, z + 0.14), (0.3, y, z - 0.03), (-0.3, y, z - 0.03), (-0.3, y, z + 0.14)]
    k.m('paint', (0.36, 0.37, 0.36)).add(P, [(i * 8 + j, i * 8 + (j + 1) % 8, (i + 1) * 8 + (j + 1) % 8, (i + 1) * 8 + j) for i in range(len(path) - 1) for j in range(8)] + [tuple(range(8)), tuple(reversed(range((len(path) - 1) * 8, len(path) * 8)))], 'paint')
    k.tube('paint', RED, [(-0.25, -1.75, -0.2), (-0.25, -1.75, 0.34), (0.25, -1.75, 0.34), (0.25, -1.75, -0.2)], 0.025, 6)
    k.stop(-0.32, 0.32, -2.15, 1.5, 2.2)


def seesaw(k):
    for x, a in ((-0.6, 0.2), (0.6, -0.17)):
        fr = Frame((x, 0, 0.62), (1, 0, 0), (0, math.cos(a), math.sin(a)), (0, -math.sin(a), math.cos(a)))
        k.box('timber', (0.14, 0.27, 0.3) if x < 0 else (0.42, 0.24, 0.05), -0.12, 0.12, -1.6, 1.6, -0.025, 0.025, fr)
        if k.L < 2:
            for s in (-1, 1):
                k.tube('paint', IRON, [tuple(fr(-0.13, s * 1.2, 0.02)), tuple(fr(-0.13, s * 1.2, 0.22)), tuple(fr(0.13, s * 1.2, 0.22)), tuple(fr(0.13, s * 1.2, 0.02))], 0.014, 5)
        k.stop(x - 0.12, x + 0.12, -1.55, 1.55, 0.7)
    k.tube('paint', BLUE, [(-1.0, 0, 0.58), (1.0, 0, 0.58)], 0.03, 7)
    for x in (-0.98, 0, 0.98):
        k.tube('paint', BLUE, [(x, -0.3, -0.2), (x, 0, 0.6), (x, 0.3, -0.2)], 0.028, 6)


def kiosk(k):
    """The coffee stand: a rendered counter under a tin roof, shutters propped up, cups, bottles and the coffee machine."""
    L, w, d = k.L, 1.7, 1.25
    k.box('stone', STONE_D, -w - 0.12, w + 0.12, -d - 0.12, d + 0.12, -0.8, 0.12)
    aqua = (0.2, 0.44, 0.42)
    for a in ((-w, w, -d, -d + 0.14), (-w, -w + 0.14, -d, d), (w - 0.14, w, -d, d)):
        k.box('plaster', aqua, *a, 0.12, 1.02)
        k.box('plaster', WHITE, a[0] - 0.012, a[1] + 0.012, a[2] - 0.012, a[3] + 0.012, 0.12, 0.34)
    k.box('plaster', aqua, -w, w, d - 0.14, d, 0.12, 2.5)
    k.box('timber', WOOD_D, -w - 0.12, w + 0.12, -d - 0.22, -d + 0.22, 1.02, 1.08)
    for s in (-1, 1):
        x0, x1 = sorted((s * (w + 0.1), s * (w - 0.2)))
        k.box('timber', WOOD_D, x0, x1, -d + 0.2, d, 1.02, 1.08)
        for y in (-d + 0.06, d - 0.06):
            k.box('timber', (0.6, 0.58, 0.5), s * (w - 0.06) - 0.06, s * (w - 0.06) + 0.06, y - 0.06, y + 0.06, 1.02, 2.5)
    k.box('timber', (0.6, 0.58, 0.5), -w, w, -d, -d + 0.12, 2.38, 2.52)
    e, ez = 0.55, 2.5
    P = [(-w - e, -d - e, ez), (w + e, -d - e, ez), (w + e, d + e, ez), (-w - e, d + e, ez), (-0.75, 0, ez + 0.75), (0.75, 0, ez + 0.75)] + [(-w - e, -d - e, ez - 0.06), (w + e, -d - e, ez - 0.06), (w + e, d + e, ez - 0.06), (-w - e, d + e, ez - 0.06)]
    k.m('paint', TIN).add(P, [(0, 1, 5, 4), (1, 2, 5), (2, 3, 4, 5), (3, 0, 4), (6, 7, 1, 0), (7, 8, 2, 1), (8, 9, 3, 2), (9, 6, 0, 3), (9, 8, 7, 6)], 'paint')
    if L == 0:
        for i in range(17):             # the ribs of the sheets, front and back
            x = -w - e + (2 * w + 2 * e) * i / 16
            t = 1.0 if abs(x) < 0.75 else max(0.02, (w + e - abs(x)) / (w + e - 0.75))
            for s in (-1, 1):
                k.tube('paint', TIN, [(x, s * (d + e), ez + 0.012), (x, s * (d + e) * (1 - t), ez + 0.75 * t + 0.012)], 0.017, 3)
    k.box('timber', WOOD_D, -1.36, 1.36, -d - e - 0.03, -d - e + 0.02, ez - 0.02, ez + 0.46)
    k.signs.append(([(-1.3, -d - e - 0.036, ez + 0.02), (1.3, -d - e - 0.036, ez + 0.02), (1.3, -d - e - 0.036, ez + 0.42), (-1.3, -d - e - 0.036, ez + 0.42)], (0.0, 0.25, 1.0, 0.4)))
    if L < 2:                            # behind the counter
        for z in (1.45, 1.85, 2.2):
            k.box('timber', WOOD, -w + 0.2, w - 0.2, d - 0.38, d - 0.14, z, z + 0.03)
        rnd = random.Random(9)
        for z in (1.48, 1.88):
            for i in range(20 if L == 0 else 7):
                col = [(0.05, 0.12, 0.05), (0.2, 0.09, 0.02), (0.5, 0.46, 0.36), (0.35, 0.03, 0.02)][rnd.randrange(4)]
                x = -1.4 + 2.8 * i / (19 if L == 0 else 6)
                k.lathe('plain', col, [(0.036, 0), (0.036, 0.15), (0.014, 0.2), (0.014, 0.26)], 7, x, d - 0.26, z)
        k.box('paint', (0.42, 0.42, 0.4), 0.55, 1.2, -d + 0.3, -d + 0.65, 1.08, 1.5); k.lathe('paint', (0.45, 0.45, 0.42), [(0.15, 0), (0.15, 0.3), (0.05, 0.42)], 12, 0.87, -d + 0.48, 1.5)
        k.box('timber', WOOD, 0.4, 1.35, -d + 0.2, -d + 0.8, 0.98, 1.09)
        for i in range(7):
            k.lathe('plain', WHITE, [(0.02, 0), (0.034, 0.05), (0.03, 0.052)], 8, -1.2 + i * 0.13, -d - 0.02 + 0.05 * (i % 2), 1.08)
        k.lathe('globe', WHITE, [(0.02, -0.08), (0.08, 0), (0.02, 0.08)], 10, 0, -0.2, 2.35)
    k.bulb.append([0, -0.4, 2.3])
    k.stop(-w - 0.1, w + 0.1, -d - 0.2, d + 0.05, 3.0)


def hoarding(k):
    """The painted hoarding of the ten million ton harvest, on timber legs."""
    for x in (-1.9, 1.9):
        k.box('timber', WOOD_D, x - 0.07, x + 0.07, 0.02, 0.14, -0.6, 3.5)
        k.tube('timber', WOOD_D, [(x, 0.1, 2.4), (x, 1.2, -0.1)], 0.045, 5)
        k.solid.append([x, 0.08, 0.1, 0.1, 0, 3.4])
    k.box('timber', (0.4, 0.38, 0.33), -2.4, 2.4, -0.03, 0.03, 1.05, 3.45)
    if k.L < 2:
        for a in ((-2.45, 2.45, 1.0, 1.08), (-2.45, 2.45, 3.42, 3.5), (-2.45, -2.37, 1.0, 3.5), (2.37, 2.45, 1.0, 3.5)):
            k.box('timber', WOOD_D, a[0], a[1], -0.05, 0.045, a[2], a[3])
    k.signs.append(([(-2.37, -0.036, 1.08), (2.37, -0.036, 1.08), (2.37, -0.036, 3.42), (-2.37, -0.036, 3.42)], (0.0, 0.5, 1.0, 1.0)))


def bin_(k):
    k.lathe('paint', IRON_G, [(0.17, 0.12), (0.22, 0.7), (0.235, 0.71), (0.235, 0.75), (0.2, 0.75), (0.15, 0.2)], 14)
    k.tube('paint', IRON, [(-0.3, 0, -0.2), (-0.3, 0, 0.85)], 0.022, 6); k.tube('paint', IRON, [(0.3, 0, -0.2), (0.3, 0, 0.85)], 0.022, 6); k.tube('paint', IRON, [(-0.3, 0, 0.6), (0.3, 0, 0.6)], 0.016, 5)
    k.stop(-0.3, 0.3, -0.22, 0.22, 0.8)


PIECES = [('bench', bench), ('benchStone', bench_stone), ('lamp', lamp), ('glorieta', glorieta), ('fountain', fountain), ('fountainSmall', fountain_small), ('marti', marti), ('bust', bust), ('obelisk', obelisk),
          ('urn', urn), ('hedge', hedge), ('flowersRed', flowers_red), ('flowersMix', flowers_mix), ('kerb', kerb), ('wall', wall), ('pier', pier), ('domino', domino), ('swings', swings), ('slide', slide),
          ('seesaw', seesaw), ('kiosk', kiosk), ('hoarding', hoarding), ('bin', bin_)]
