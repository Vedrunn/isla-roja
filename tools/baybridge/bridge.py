# Puente de la Bahía (Isla Roja): the bay bridge rebuilt as a 1930s concrete arch bridge (the user's references: a tied truss arch over
# the water like image 3, massive piers with round stepped cutwater drums, plaques and crests like image 2, open-spandrel deck arches,
# a pierced lattice balustrade, globe lamps, obelisk pylons at the ends).
# Local frame (metres): X = s along the bridge from its end A, Y = -l (l = the game's lateral axis), Z = world height.
# The road's top follows the game's deck exactly: Zd(s) = y0 + (y1 - y0) s / L. Ground from grid.json (sampled in the game).
import json, math, os
from geo import MB, Frame, box, lathe, prism

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'grid.json')))
L, Y0, Y1 = D['L'], D['y0'], D['y1']
WATER = D['water']
T0, T1 = 24.0, L - 14.0              # where the structure begins and ends (nmworld.js s0 / L - s1)
P1, P2 = 64.0, 250.0                 # the two main piers, the through arch between them
APPROACH = [44.0, 274.0, 296.0, 318.0, 340.0]   # the smaller piers
HW = 9.5                             # half the carriageway (the game's asphalt)
KERB, EDGE, BAL = 9.62, 14.6, 14.15  # sidewalk from the kerb, the cornice's top edge, the balustrade's centre
RIB = 11.75                          # the arch ribs' centre lines (outside the cars' parapet line at 10.7)
RISE = 38.0
F = Frame((0, 0, 0), (1, 0, 0), (0, 1, 0))
LOD = {'far': False, 'road': True}   # far: the game's distant level (no lattice bars, a dark panel instead); road: the render's own asphalt


def Zd(s):
    return Y0 + (Y1 - Y0) * s / L


def ground(s, y):
    l = -y
    gi = min(max((s - D['s0']) / D['step'], 0), len(D['g']) - 1.001)
    gj = min(max((l - D['l0']) / D['step'], 0), len(D['g'][0]) - 1.001)
    i, j = int(gi), int(gj)
    ti, tj = gi - i, gj - j
    g = D['g']
    a = g[i][j] * (1 - tj) + g[i][j + 1] * tj
    b = g[i + 1][j] * (1 - tj) + g[i + 1][j + 1] * tj
    return a * (1 - ti) + b * ti


def gmin(s0, s1, y0, y1, st=1.5):
    m = 1e9
    s = s0
    while s <= s1 + 1e-6:
        y = y0
        while y <= y1 + 1e-6:
            m = min(m, ground(s, y))
            y += st
        s += st
    return m


# ---------------------------------------------------------------- primitives
def V3(a):
    return tuple(float(x) for x in a)


def beam(mb, p, q, w, h, mat, up=(0, 0, 1)):
    """A square-ended member from p to q: w across (horizontal), h in the plane of p-q and up."""
    import mathutils
    P, Q = mathutils.Vector(p), mathutils.Vector(q)
    d = (Q - P)
    if d.length < 1e-6:
        return
    d.normalize()
    u = mathutils.Vector(up)
    e1 = d.cross(u)
    if e1.length < 1e-4:
        e1 = d.cross(mathutils.Vector((0, 1, 0)))
    e1.normalize()
    e2 = e1.cross(d).normalized()
    C = []
    for E in (P, Q):
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            C.append(V3(E + e1 * (a * w / 2) + e2 * (b * h / 2)))
    mb.add(C, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], mat)


def rod(mb, p, q, r, mat, seg=8):
    import mathutils
    P, Q = mathutils.Vector(p), mathutils.Vector(q)
    d = (Q - P).normalized()
    e1 = d.cross(mathutils.Vector((0, 0, 1)))
    if e1.length < 1e-4:
        e1 = mathutils.Vector((1, 0, 0))
    e1.normalize()
    e2 = d.cross(e1).normalized()
    C = []
    for E in (P, Q):
        for k in range(seg):
            a = 2 * math.pi * k / seg
            C.append(V3(E + (e1 * math.cos(a) + e2 * math.sin(a)) * r))
    faces = [(k, (k + 1) % seg, seg + (k + 1) % seg, seg + k) for k in range(seg)]
    mb.add(C, faces, mat)


def plan_prism(mb, outline, z0, z1, mat, caps=True):
    """A plan outline [(s, y)] extruded from z0 to z1."""
    n = len(outline)
    P = [(x, y, z0) for x, y in outline] + [(x, y, z1) for x, y in outline]
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    if caps:
        faces.append(tuple(range(n - 1, -1, -1)))
        faces.append(tuple(range(n, 2 * n)))
    mb.add(P, faces, mat)


def chamfer_rect(s0, s1, y0, y1, c):
    return [(s0 + c, y0), (s1 - c, y0), (s1, y0 + c), (s1, y1 - c), (s1 - c, y1), (s0 + c, y1), (s0, y1 - c), (s0, y0 + c)]


def taper(mb, cx, cy, z0, z1, h0, h1, mat):
    P = [(cx + a * h0, cy + b * h0, z0) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + \
        [(cx + a * h1, cy + b * h1, z1) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    mb.add(P, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], mat)


def along(mb, s0, s1, prof, mat, side, step=6.0):
    """A cross-section strip [(y, dz)] (y outward, mirrored by side) run along the deck from s0 to s1, following its slope."""
    n = max(1, int(math.ceil((s1 - s0) / step)))
    m = len(prof)
    P = []
    for i in range(n + 1):
        s = s0 + (s1 - s0) * i / n
        for y, dz in prof:
            P.append((s, side * y, Zd(s) + dz))
    faces = []
    for i in range(n):
        for k in range(m - 1):
            a = i * m + k
            faces.append((a, a + 1, a + m + 1, a + m))
    mb.add(P, faces, mat)


def sphere(mb, x, y, z, r, mat, seg=16):
    prof = [(r * math.sin(math.pi * k / 10), -r * math.cos(math.pi * k / 10)) for k in range(11)]
    prof[0] = (0.0, -r); prof[-1] = (0.0, r)
    lathe(mb, F, prof, seg, mat, u=x, w=y, z=z)


# ---------------------------------------------------------------- parts
def lamp_standard(M, x, y, z0, tall=5.4):
    """A 1930s cast-iron lamp standard: fluted base, slim column, collar, one opal globe."""
    lathe(M['iron'], F, [(0.3, 0), (0.3, 0.28), (0.24, 0.34), (0.2, 0.36), (0.2, 0.5), (0.15, 0.62), (0.13, 0.9), (0.15, 0.96),
                         (0.11, 1.02), (0.085, tall - 0.5), (0.12, tall - 0.42), (0.12, tall - 0.34), (0.075, tall - 0.28),
                         (0.075, tall - 0.12), (0.17, tall - 0.05), (0.17, tall)], 12, 'iron', u=x, w=y, z=z0)
    sphere(M['glass'], x, y, z0 + tall + 0.3, 0.3, 'globe')
    lathe(M['iron'], F, [(0.09, 0), (0.05, 0.06), (0.02, 0.18), (0.0, 0.2)], 8, 'iron', u=x, w=y, z=z0 + tall + 0.58)


def candelabra(M, x, y, z0):
    """The pier pylons' lamp: a bronze-dark column, four curled arms with globes, a fifth globe on top (image 2)."""
    lathe(M['iron'], F, [(0.42, 0), (0.42, 0.3), (0.32, 0.38), (0.26, 0.55), (0.18, 0.7), (0.15, 1.4), (0.2, 1.5), (0.13, 1.6),
                         (0.11, 3.6), (0.18, 3.7), (0.18, 3.82), (0.1, 3.9), (0.1, 4.25), (0.2, 4.3), (0.2, 4.4)], 14, 'iron', u=x, w=y, z=z0)
    for a in range(4):
        ang = math.pi / 4 + a * math.pi / 2
        dx, dy = math.cos(ang), math.sin(ang)
        pts = [(x + dx * 0.1, y + dy * 0.1, z0 + 3.0)]
        for k in range(1, 9):
            t = k / 8
            pts.append((x + dx * (0.1 + 0.85 * t), y + dy * (0.1 + 0.85 * t), z0 + 3.0 + 0.55 * math.sin(t * math.pi * 0.85) - 0.1 * t))
        for p, q in zip(pts, pts[1:]):
            rod(M['iron'], p, q, 0.045, 'iron', 6)
        ex, ey = x + dx * 0.95, y + dy * 0.95
        lathe(M['iron'], F, [(0.06, 0), (0.13, 0.12), (0.13, 0.18)], 8, 'iron', u=ex, w=ey, z=z0 + 3.1)
        sphere(M['glass'], ex, ey, z0 + 3.55, 0.26, 'globe')
    sphere(M['glass'], x, y, z0 + 4.75, 0.34, 'globe')
    lathe(M['iron'], F, [(0.09, 0), (0.05, 0.06), (0.02, 0.22), (0.0, 0.24)], 8, 'iron', u=x, w=y, z=z0 + 5.07)


def crest(mb, s, y, side, zc, mat, scale=1.0):
    """A shield in a round medallion on a face turned to +-y."""
    Fr = Frame((s, y, 0), (1, 0, 0), (0, side, 0))
    k = scale
    ring = [(math.cos(2 * math.pi * i / 24) * 1.15 * k, zc + math.sin(2 * math.pi * i / 24) * 1.15 * k) for i in range(24)]
    prism(mb, Fr, ring, 0.0, 0.12, mat)
    sh = [(-0.62 * k, zc + 0.78 * k), (0.62 * k, zc + 0.78 * k), (0.62 * k, zc + 0.05 * k), (0.42 * k, zc - 0.48 * k), (0.0, zc - 0.82 * k),
          (-0.42 * k, zc - 0.48 * k), (-0.62 * k, zc + 0.05 * k)]
    prism(mb, Fr, sh, 0.12, 0.3, mat)


def plaque(M, s, y, side, zc, w=2.8, h=1.7):
    Fr = Frame((s, y, 0), (1, 0, 0), (0, side, 0))
    box(M['bronze'], Fr, -w / 2 - 0.12, w / 2 + 0.12, 0.0, 0.06, zc - h / 2 - 0.12, zc + h / 2 + 0.12, 'bronze')
    box(M['bronze'], Fr, -w / 2, w / 2, 0.06, 0.1, zc - h / 2, zc + h / 2, 'bronze_d')
    for r in range(5):            # raised lines of lettering
        z = zc + h / 2 - 0.35 - r * 0.27
        ww = w * (0.8 if r == 0 else 0.62 - 0.05 * (r % 2))
        box(M['bronze'], Fr, -ww / 2, ww / 2, 0.1, 0.12, z - 0.05, z + 0.05, 'bronze')


def pier(M, s, half, wl, main):
    """A pier in the style of image 2. half: along-bridge half thickness; wl: lateral half length to the noses' centres."""
    top = Zd(s) - (2.6 if main else 1.0)
    fy0, fy1 = -wl - 4.5, wl + 4.5
    g = gmin(s - half - 2, s + half + 2, fy0, fy1)
    wet = g < WATER + 0.6
    zf = (g - 1.0)
    base = max(g + 0.6, WATER + 1.1) if wet else g + 0.6
    B = M['block']
    # footing, a stepped plinth round the whole pier
    plan_prism(B, chamfer_rect(s - half - 1.2, s + half + 1.2, -wl - 1.2, wl + 1.2, 1.0), zf, base, 'block')
    plan_prism(B, chamfer_rect(s - half - 0.6, s + half + 0.6, -wl - 0.6, wl + 0.6, 0.8), base, base + 0.7, 'block')
    z0 = base + 0.7
    # the shaft
    plan_prism(B, chamfer_rect(s - half, s + half, -wl, wl, 0.45), z0, top, 'block')
    # string courses
    for zc in ([z0 + 2.4, top - 5.5] if top - z0 > 9 else [z0 + 1.6]):
        if zc < top - 1:
            plan_prism(M['plain'], chamfer_rect(s - half - 0.22, s + half + 0.22, -wl - 0.22, wl + 0.22, 0.55), zc, zc + 0.45, 'plain')
    # the capital: stepped cornice under the deck
    plan_prism(M['plain'], chamfer_rect(s - half - 0.25, s + half + 0.25, -wl - 0.25, wl + 0.25, 0.55), top - 1.3, top - 0.85, 'plain')
    plan_prism(M['plain'], chamfer_rect(s - half - 0.5, s + half + 0.5, -wl - 0.5, wl + 0.5, 0.6), top - 0.85, top - 0.4, 'plain')
    plan_prism(M['plain'], chamfer_rect(s - half - 0.7, s + half + 0.7, -wl - 0.7, wl + 0.7, 0.7), top - 0.4, top, 'plain')
    # ribbed pilasters on the faces turned along the bridge (the arch springs here) and the deco fluting
    for side_s in (-1, 1):
        sf = s + side_s * half
        for yc in ([-wl + 1.2, -wl * 0.45, 0.0, wl * 0.45, wl - 1.2] if main else [-wl + 1.0, 0.0, wl - 1.0]):
            box(B, F, min(sf, sf + side_s * 0.28), max(sf, sf + side_s * 0.28), yc - 0.7, yc + 0.7, z0, top - 1.3, 'block')
            for k in (-1, 1):
                box(M['plain'], F, min(sf, sf + side_s * 0.36), max(sf, sf + side_s * 0.36), yc + k * 0.42 - 0.07, yc + k * 0.42 + 0.07,
                    z0 + 0.3, top - 1.5, 'plain')
    # each end: the round stepped drum and its cone (the cutwater), a plaque, a crest, grilles
    for side in (-1, 1):
        yn = side * wl
        r = half + 0.9
        zt = base + (2.8 if main else 2.0)
        lathe(B, F, [(r + 1.0, zf), (r + 1.0, base - 0.05), (r + 0.5, base), (r + 0.5, base + 0.7), (r, base + 0.75), (r, zt),
                     (r + 0.25, zt + 0.05), (r + 0.25, zt + 0.35), (r - 0.05, zt + 0.4), (half * 0.55, zt + 1.9), (half * 0.55, zt + 2.1),
                     (half * 0.4, zt + 2.2)], 40, 'block', u=s, w=yn, z=0)
        if main:
            plaque(M, s, yn, side, zt + 6.0)
            crest(M['plain'], s, side * (wl + 0.0), side, top - 4.2, 'plain', 1.0)
            # a recessed vertical panel either side of the plaque (art deco)
            for k in (-1, 1):
                box(B, F, s + k * half * 0.75 - 0.25, s + k * half * 0.75 + 0.25, yn, yn + side * 0.25, zt + 2.5, top - 1.6, 'block')
            for k in (-1, 1):
                Fr = Frame((s + k * 1.6, yn, 0), (1, 0, 0), (0, side, 0))
                box(M['iron'], Fr, -0.45, 0.45, 0.0, 0.05, zt + 2.35, zt + 2.95, 'grille')
                for b in range(5):
                    box(M['iron'], Fr, -0.45 + b * 0.2 + 0.04, -0.45 + b * 0.2 + 0.08, 0.05, 0.09, zt + 2.35, zt + 2.95, 'iron')
        else:
            crest(M['plain'], s, yn, side, top - 2.6, 'plain', 0.7)
    return top


def deck_arch(M, sA, sB, zs, zi):
    """A span between two supports: a segmental barrel arch (intrados crown at zi) under the deck, open spandrel columns when it is
    tall enough, else a solid spandrel wall; an archivolt band on the faces and a keystone."""
    B = M['block']
    w = sB - sA
    f = max(0.6, zi - zs)
    r = (w * w / 4 + f * f) / (2 * f)
    cs, cz = (sA + sB) / 2, zi - r
    a0 = math.atan2(zs - cz, sB - cs)
    n = 28
    angs = [a0 + (math.pi - 2 * a0) * i / n for i in range(n + 1)]
    d = 1.0
    In = [(cs + r * math.cos(a), cz + r * math.sin(a)) for a in angs]
    Ex = [(cs + (r + d) * math.cos(a), cz + (r + d) * math.sin(a)) for a in angs]
    YW = 13.9
    # the barrel: soffit, extrados and the two faces
    P = [(u, y, z) for u, z in In for y in (-YW, YW)] + [(u, y, z) for u, z in Ex for y in (-YW, YW)]
    m = 2 * (n + 1)
    faces = []
    for i in range(n):
        a, b = 2 * i, 2 * (i + 1)
        faces.append((a, a + 1, b + 1, b))               # soffit
        faces.append((m + b, m + b + 1, m + a + 1, m + a))   # extrados
        faces.append((a, b, m + b, m + a))               # face -y
        faces.append((a + 1, m + a + 1, m + b + 1, b + 1))   # face +y
    M['plain'].add(P, faces, 'plain')
    # archivolt: a band standing proud on each face, voussoir joints cut by the block texture; keystone
    for side in (-1, 1):
        y0, y1 = side * YW, side * (YW + 0.16)
        I2 = [(cs + (r - 0.05) * math.cos(a), cz + (r - 0.05) * math.sin(a)) for a in angs]
        E2 = [(cs + (r + d + 0.3) * math.cos(a), cz + (r + d + 0.3) * math.sin(a)) for a in angs]
        P = [(u, y0, z) for u, z in I2] + [(u, y0, z) for u, z in E2] + [(u, y1, z) for u, z in I2] + [(u, y1, z) for u, z in E2]
        k = n + 1
        fc = []
        for i in range(n):
            fc.append((2 * k + i, 2 * k + i + 1, 3 * k + i + 1, 3 * k + i))       # front
            fc.append((i, 2 * k + i, 2 * k + i + 1, i + 1))                       # intrados edge
            fc.append((k + i, k + i + 1, 3 * k + i + 1, 3 * k + i))               # extrados edge
        B.add(P, fc, 'block')
        ka = math.pi / 2
        kc = (cs, zi)
        Fr = Frame((cs, side * YW, 0), (1, 0, 0), (0, side, 0))
        prism(B, Fr, [(-0.55, zi - 0.12), (0.55, zi - 0.12), (0.75, zi + d + 0.5), (-0.75, zi + d + 0.5)], 0.0, 0.32, 'block')
    soffit = lambda s: Zd(s) - 1.0
    ext = lambda s: cz + math.sqrt(max(0.0, (r + d) ** 2 - (s - cs) ** 2))
    if f > 3.2:
        # open spandrel: columns on the arch, every 3.5 m out from the crown
        k = 1
        while True:
            for sg in (-1, 1):
                s = cs + sg * k * 3.5
                if s < sA + 1.0 or s > sB - 1.0:
                    continue
                zb = ext(s) - 0.2
                zt = soffit(s)
                if zt - zb < 0.9:
                    continue
                for yc in (-12.9, -5.2, 5.2, 12.9):
                    box(M['plain'], F, s - 0.42, s + 0.42, yc - 0.42, yc + 0.42, zb, zt - 0.3, 'plain')
                    box(M['plain'], F, s - 0.58, s + 0.58, yc - 0.58, yc + 0.58, zt - 0.3, zt, 'plain')
                    box(M['plain'], F, s - 0.55, s + 0.55, yc - 0.55, yc + 0.55, zb, zb + 0.35, 'plain')
            if cs + k * 3.5 > sB:
                break
            k += 1
    else:
        # solid spandrel walls on both faces, closing the arch up to the deck
        for side in (-1, 1):
            out = [(u, z) for u, z in Ex] + [(sB, soffit(sB) + 0.02), (sA, soffit(sA) + 0.02)]
            Fr = Frame((0, 0, 0), (1, 0, 0), (0, side, 0))
            prism(B, Fr, out[::-1], 13.4, YW, 'block')


def balustrade(M, s0, s1, side, posts_out):
    """The pierced lattice balustrade (image 2): plinth, square posts with caps, a moulded rail, diamond lattice between."""
    yc = side * BAL
    zb = 0.22
    along(M['plain'], s0, s1, [(BAL - 0.26, zb), (BAL - 0.26, zb + 0.26), (BAL - 0.2, zb + 0.3), (BAL + 0.2, zb + 0.3), (BAL + 0.26, zb + 0.26),
                               (BAL + 0.26, zb)], 'plain', side)
    rail = [(BAL - 0.17, 1.12), (BAL - 0.17, 1.2), (BAL - 0.2, 1.24), (BAL - 0.2, 1.3), (BAL - 0.14, 1.36), (BAL + 0.14, 1.36),
            (BAL + 0.2, 1.3), (BAL + 0.2, 1.24), (BAL + 0.17, 1.2), (BAL + 0.17, 1.12), (BAL - 0.17, 1.12)]
    along(M['plain'], s0, s1, rail, 'plain', side)
    n = max(1, int(round((s1 - s0) / 2.5)))
    st = (s1 - s0) / n
    for i in range(n + 1):
        s = s0 + i * st
        z = Zd(s)
        box(M['plain'], F, s - 0.21, s + 0.21, yc - 0.21, yc + 0.21, z + zb + 0.3, z + 1.12, 'plain')
        box(M['plain'], F, s - 0.27, s + 0.27, yc - 0.27, yc + 0.27, z + 1.36, z + 1.44, 'plain')
        lathe(M['plain'], F, [(0.2, 0), (0.2, 0.04), (0.12, 0.1), (0.05, 0.2), (0.0, 0.22)], 8, 'plain', u=s, w=yc, z=z + 1.44)
        posts_out.append((s, i))
        if i == n:
            break
        # the lattice: bars at 45 degrees both ways, 0.32 m apart, clipped to the panel
        a, b = s + 0.21, s + st - 0.21
        h0, h1 = zb + 0.3, 1.12
        H = h1 - h0
        sp = 0.32
        if LOD['far']:
            P = [(a, yc - 0.03, Zd(a) + h0), (b, yc - 0.03, Zd(b) + h0), (b, yc - 0.03, Zd(b) + h1), (a, yc - 0.03, Zd(a) + h1)]
            M['plain'].add(P + [(x, y + 0.06, z) for x, y, z in P], [(0, 1, 2, 3), (7, 6, 5, 4)], 'lattice')
            continue
        for dirn in (1, -1):
            c = a - H
            while c < b:
                # line: s = c + t, h = t (dirn 1) or s = c + t, h = H - t (dirn -1), t in [0, H]
                t0 = max(0.0, a - c)
                t1 = min(H, b - c)
                if t1 - t0 > 0.05:
                    p0 = (c + t0, yc, Zd(c + t0) + h0 + (t0 if dirn > 0 else H - t0))
                    p1 = (c + t1, yc, Zd(c + t1) + h0 + (t1 if dirn > 0 else H - t1))
                    beam(M['plain'], p0, p1, 0.07, 0.06, 'plain', up=(0, 1, 0))
                c += sp
        # a rosette at the panel's centre
        lathe(M['plain'], F, [(0.0, -0.05), (0.13, -0.05), (0.13, 0.05), (0.0, 0.05)], 10, 'plain', u=(a + b) / 2, w=yc, z=Zd((a + b) / 2) + h0 + H / 2)


def build():
    M = {k: MB('BR_' + k) for k in ('cast', 'plain', 'block', 'walk', 'kerb', 'iron', 'bronze', 'glass', 'asphalt', 'paint')}
    # ---------------- deck: slab, kerbs, sidewalks, cornice with consoles
    for s0 in [T0 + 6.0 * i for i in range(int((T1 - T0) / 6.0) + 1)]:
        s1 = min(T1, s0 + 6.0)
        if s1 - s0 < 0.05:
            continue
        P = [(s, y, Zd(s) + dz) for s in (s0, s1) for y in (-13.8, 13.8) for dz in (-1.0, -0.08)]
        # index = si*4 + yi*2 + zi
        M['cast'].add(P, [(0, 4, 6, 2), (1, 3, 7, 5), (0, 1, 5, 4), (2, 6, 7, 3)], 'cast')
    for side in (-1, 1):
        along(M['kerb'], T0, T1, [(HW - 0.1, -0.02), (HW, -0.02), (HW, 0.18), (HW + 0.05, 0.22), (KERB, 0.22)], 'kerb', side)
        along(M['walk'], T0, T1, [(KERB, 0.22), (BAL - 0.26, 0.22)], 'walk', side)
        along(M['plain'], T0, T1, [(BAL + 0.26, 0.22), (EDGE, 0.22), (EDGE, 0.12), (EDGE + 0.16, 0.06), (EDGE + 0.16, -0.18), (EDGE + 0.02, -0.26),
                                   (EDGE + 0.02, -0.48), (EDGE - 0.1, -0.56), (EDGE - 0.1, -1.15), (13.8, -1.15), (13.8, -1.0)], 'plain', side)
        # consoles under the cornice
        s = T0 + 0.9
        while s < T1 - 0.5:
            Fr = Frame((s, 0, Zd(s)), (0, side, 0), (1, 0, 0))
            prism(M['plain'], Fr, [(EDGE - 0.1, -0.56), (EDGE + 0.02, -0.56), (EDGE + 0.02, -0.7), (EDGE - 0.04, -1.05), (EDGE - 0.1, -1.12)], -0.14, 0.14, 'plain')
            s += 1.5
    # the asphalt and markings (render only: the game draws its own road)
    if LOD['road']:
        road(M)
    return finish(M)


def road(M):
    along(M['asphalt'], -60, L + 60, [(-HW - 0.1, -0.01), (HW + 0.1, -0.01)], 'asphalt', 1, step=4.0)
    for yy in (-0.12, 0.12):
        along(M['paint'], -60, L + 60, [(yy - 0.06, 0.0), (yy + 0.06, 0.0)], 'paint_y', 1, step=4.0)
    for yy in (-4.75, 4.75):
        s = -58
        while s < L + 58:
            along(M['paint'], s, s + 3.0, [(yy - 0.07, 0.0), (yy + 0.07, 0.0)], 'paint_w', 1, step=3.0)
            s += 9.0


def finish(M):
    # ---------------- main piers, their pylons, the through arch
    tops = {}
    for P in (P1, P2):
        tops[P] = pier(M, P, 4.0, 13.2, True)
    for s in APPROACH:
        tops[s] = pier(M, s, 2.2, 12.6, False)
    # under the main span: tie girders under the rib lines, floor beams at every hanger
    Sa, Sb = P1 + 3.2, P2 - 3.2
    for side in (-1, 1):
        along(M['cast'], P1 - 4.0, P2 + 4.0, [(RIB - 0.75, -1.0), (RIB - 0.75, -2.6), (RIB + 0.75, -2.6), (RIB + 0.75, -1.0)], 'cast', side)
    NP = 20
    for k in range(2 * NP + 1):
        s = Sa + (Sb - Sa) * k / (2 * NP)
        box(M['cast'], F, s - 0.35, s + 0.35, -RIB, RIB, Zd(s) - 2.2, Zd(s) - 1.0, 'cast')
    # pylons over the main piers, astride the rib lines (the arch springs from them), each with a candelabra
    for P in (P1, P2):
        for side in (-1, 1):
            y0, y1 = side * 10.45, side * 13.05
            ya, yb = min(y0, y1), max(y0, y1)
            z = Zd(P)
            B = M['block']
            box(B, F, P - 3.4, P + 3.4, ya - 0.15, yb + 0.15, z - 0.08, z + 1.0, 'block')
            box(B, F, P - 3.1, P + 3.1, ya, yb, z + 1.0, z + 7.4, 'block')
            for k in (-2, -1, 0, 1, 2):          # vertical deco fins on the outer face
                yo = yb if side > 0 else ya
                box(M['plain'], F, P + k * 1.15 - 0.16, P + k * 1.15 + 0.16, min(yo, yo + side * 0.18), max(yo, yo + side * 0.18), z + 1.4, z + 6.9, 'plain')
            # the road side: a bronze plaque in a sunk panel; the ends: three fins each
            yi = side * 10.45
            Fr = Frame((P, yi, 0), (1, 0, 0), (0, -side, 0))
            box(B, Fr, -1.9, 1.9, -0.0, 0.12, z + 2.6, z + 6.2, 'block')
            plaque(M, P, yi - side * 0.12, -side, z + 4.4, 2.6, 1.6)
            for se in (-1, 1):
                for yk in (-0.75, 0.0, 0.75):
                    yy_ = side * RIB + yk
                    box(M['plain'], F, min(P + se * 3.1, P + se * 3.28), max(P + se * 3.1, P + se * 3.28), yy_ - 0.14, yy_ + 0.14, z + 1.4, z + 6.9, 'plain')
            box(M['plain'], F, P - 3.35, P + 3.35, ya - 0.25, yb + 0.25, z + 7.4, z + 7.75, 'plain')
            box(M['plain'], F, P - 2.9, P + 2.9, ya + 0.05, yb - 0.05, z + 7.75, z + 8.35, 'plain')
            box(M['plain'], F, P - 2.2, P + 2.2, ya + 0.35, yb - 0.35, z + 8.35, z + 8.7, 'plain')
            crest(M['plain'], P, (yb + 0.18 if side > 0 else ya - 0.18), side, z + 4.2, 'plain', 0.95)
            candelabra(M, P, side * RIB, z + 8.7)

    def zlo(s):
        x = (2 * s - (Sa + Sb)) / (Sb - Sa)
        return Zd(s) + 1.1 + RISE * (1 - x * x)

    def zup(s):
        x = (2 * s - (Sa + Sb)) / (Sb - Sa)
        return zlo(s) + 2.3 + 2.7 * max(0.0, 1 - x * x) ** 0.8

    def chord(fn, hw, hd, side, n=80, s0=Sa, s1=Sb):
        pts = [(s0 + (s1 - s0) * i / n) for i in range(n + 1)]
        P = []
        for i, s in enumerate(pts):
            ds = 0.05
            t = (2 * ds, fn(s + ds) - fn(s - ds))
            tl = math.hypot(*t)
            ns, nz = -t[1] / tl, t[0] / tl
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                P.append((s + ns * b * hd, side * RIB + a * hw, fn(s) + nz * b * hd))
        faces = []
        for i in range(n):
            for k in range(4):
                a, b = i * 4 + k, i * 4 + (k + 1) % 4
                faces.append((a, b, b + 4, a + 4))
        faces.append((3, 2, 1, 0)); faces.append((n * 4, n * 4 + 1, n * 4 + 2, n * 4 + 3))
        M['plain'].add(P, faces, 'plain')

    for side in (-1, 1):
        chord(zlo, 0.75, 0.62, side)
        chord(zup, 0.65, 0.5, side, s0=Sa - 0.6, s1=Sb + 0.6)
        # the web: verticals at the panel points, diagonals between (falling towards the crown), mirrored at the centre
        for k in range(1, NP):
            s = Sa + (Sb - Sa) * k / NP
            beam(M['plain'], (s, side * RIB, zlo(s) + 0.5), (s, side * RIB, zup(s) - 0.4), 0.9, 0.42, 'plain', up=(1, 0, 0))
        for k in range(NP):
            sA_, sB_ = Sa + (Sb - Sa) * k / NP, Sa + (Sb - Sa) * (k + 1) / NP
            if k < NP // 2:
                p, q = (sA_, side * RIB, zup(sA_) - 0.4), (sB_, side * RIB, zlo(sB_) + 0.5)
            else:
                p, q = (sA_, side * RIB, zlo(sA_) + 0.5), (sB_, side * RIB, zup(sB_) - 0.4)
            beam(M['plain'], p, q, 0.8, 0.38, 'plain', up=(0, 1, 0))
        # the hangers: at every panel point and half way between, down to an anchor on the sidewalk
        for k in range(1, 2 * NP):
            s = Sa + (Sb - Sa) * k / (2 * NP)
            zt = zlo(s) - 0.6
            if zt - Zd(s) < 2.0:
                continue
            rod(M['iron'], (s, side * RIB, Zd(s) + 0.6), (s, side * RIB, zt), 0.11, 'steel', 8)
            box(M['plain'], F, s - 0.32, s + 0.32, side * RIB - 0.32, side * RIB + 0.32, Zd(s) + 0.2, Zd(s) + 0.65, 'plain')
            box(M['iron'], F, s - 0.12, s + 0.12, side * RIB - 0.2, side * RIB + 0.2, zt - 0.05, zt + 0.1, 'steel')
    # wind bracing between the two arches, high above the road: struts at the upper chord and X braces between them
    braced = [k for k in range(NP + 1) if zlo(Sa + (Sb - Sa) * k / NP) - Zd(Sa + (Sb - Sa) * k / NP) > 11.0]
    for k in braced:
        s = Sa + (Sb - Sa) * k / NP
        beam(M['plain'], (s, -RIB, zup(s) - 0.25), (s, RIB, zup(s) - 0.25), 0.55, 0.85, 'plain')
        beam(M['plain'], (s, -RIB, zlo(s) + 0.2), (s, RIB, zlo(s) + 0.2), 0.45, 0.6, 'plain')
    for k0, k1 in zip(braced, braced[1:]):
        sA_, sB_ = Sa + (Sb - Sa) * k0 / NP, Sa + (Sb - Sa) * k1 / NP
        for a, b in ((-1, 1), (1, -1)):
            beam(M['plain'], (sA_, a * RIB, zup(sA_) - 0.25), (sB_, b * RIB, zup(sB_) - 0.25), 0.35, 0.4, 'plain')
    # the portal at each end of the bracing: a deeper beam with a solid deco panel
    for k in (braced[0], braced[-1]):
        s = Sa + (Sb - Sa) * k / NP
        Fr = Frame((s, 0, 0), (0, 1, 0), (1, 0, 0))
        prism(M['plain'], Fr, [(-RIB, zlo(s)), (RIB, zlo(s)), (RIB, zup(s)), (-RIB, zup(s))], -0.25, 0.25, 'plain')

    # ---------------- approach spans: deck arches between the supports
    supports = [(T0, 'abut', 0.0), (44.0, 'pier', 2.2), (P1, 'main', 4.0), (P2, 'main', 4.0), (274.0, 'pier', 2.2), (296.0, 'pier', 2.2),
                (318.0, 'pier', 2.2), (340.0, 'pier', 2.2), (T1, 'abut', 0.0)]
    for (sa, ka, ha), (sb, kb, hb) in zip(supports, supports[1:]):
        if ka == 'main' and kb == 'main':
            continue
        A_, B_ = sa + ha, sb - hb
        g = min(gmin(A_, A_ + 2, -14, 14), gmin(B_ - 2, B_, -14, 14))
        zs = max(g + 0.4, WATER + 1.6)
        zi = Zd((A_ + B_) / 2) - 1.0 - 1.05
        deck_arch(M, A_, B_, zs, zi)
    # ---------------- abutments and the end pylons (obelisks with a globe, image 3)
    for s, sg in ((T0, -1), (T1, 1)):
        g = gmin(min(s, s + sg * 7), max(s, s + sg * 7), -15, 15)
        s0, s1 = (s - 7, s) if sg < 0 else (s, s + 7)
        if Zd(s) - 1.0 > g:
            box(M['block'], F, s0, s1, -14.5, 14.5, g - 1.0, Zd(s) - 1.0, 'block')
        box(M['plain'], F, s0, s1, -14.6, 14.6, Zd(s) - 1.15, Zd(s) - 0.85, 'plain')
        for side in (-1, 1):
            x, y, z = s + (0.2 if sg > 0 else 2.5), side * 15.6, Zd(s) + 0.22   # (end A's pair a little in: a street corner is close)
            zg = min(z, ground(x, y)) - 0.5
            B = M['block']
            box(B, F, x - 1.5, x + 1.5, y - 1.5, y + 1.5, zg, z + 0.6, 'block')
            box(M['plain'], F, x - 1.3, x + 1.3, y - 1.3, y + 1.3, z + 0.6, z + 0.9, 'plain')
            taper(B, x, y, z + 0.9, z + 7.2, 0.95, 0.7, 'block')
            for k in (-1, 1):                # fluting on two faces
                box(M['plain'], F, x - 0.12, x + 0.12, y + k * 0.86 - 0.08, y + k * 0.86 + 0.08, z + 1.6, z + 6.6, 'plain')
            box(M['plain'], F, x - 0.85, x + 0.85, y - 0.85, y + 0.85, z + 7.2, z + 7.5, 'plain')
            box(M['plain'], F, x - 0.6, x + 0.6, y - 0.6, y + 0.6, z + 7.5, z + 7.9, 'plain')
            crest(M['plain'], x, y + side * 0.85, side, z + 4.6, 'plain', 0.55)
            Fr = Frame((x, y, 0), (0, 1, 0), (sg, 0, 0))
            box(M['bronze'], Fr, -0.6, 0.6, 0.85, 0.93, z + 2.1, z + 3.1, 'bronze')
            lathe(M['iron'], F, [(0.35, 0), (0.35, 0.15), (0.2, 0.3), (0.14, 0.6), (0.24, 0.7), (0.24, 0.8)], 12, 'iron', u=x, w=y, z=z + 7.9)
            sphere(M['glass'], x, y, z + 9.15, 0.46, 'globe')
            lathe(M['iron'], F, [(0.1, 0), (0.05, 0.08), (0.02, 0.25), (0.0, 0.28)], 8, 'iron', u=x, w=y, z=z + 9.6)
    # ---------------- balustrades, with lamp standards on every eighth post (skipping the pylons)
    for side in (-1, 1):
        runs = [(T0 + 0.6, T1 - 0.6)]
        posts = []
        for s0, s1 in runs:
            balustrade(M, s0, s1, side, posts)
        for s, i in posts:
            if i % 8 == 4 and all(abs(s - P) > 6 for P in (P1, P2)):
                z = Zd(s)
                box(M['plain'], F, s - 0.32, s + 0.32, side * BAL - 0.32, side * BAL + 0.32, z + 1.44, z + 1.6, 'plain')
                lamp_standard(M, s, side * BAL, z + 1.6, 4.6)
    return M
