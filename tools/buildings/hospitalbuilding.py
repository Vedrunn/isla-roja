# The Hospital Universitario General Calixto García, in Vedado. After what is recorded of the real one: a campus of masonry
# pavilions on a rise by the University, brick walls under flat concrete roofs, the fronts finished in the warm cream of Capellanía
# limestone and its stone-dust stucco, the outside columns of the same stone left rough. Here: a rusticated retaining wall along the
# street with the great stair cut into it and a ramp for the ambulances, an iron fence on stone piers, a forecourt, the entrance pavilion
# behind a portico of six giant columns under a pediment, two two-storey wings with arcades and galleries, a rear pavilion, and between
# them a garden court with a fountain and the general's bust. One walks in: up the stair, through the hall, round the court.
# Frame: x along the front from its left end, the front wall on y = 0 facing -y, the lot back to y = LB, z up from the terrace floor
# (the pavement is below, about WALK(x)). build() returns the mesh builders, the length, the height for the weathering and the solids
# [x0, x1, y0, y1, height or None: all of it].
import math, random
from geo import V, MB, Frame, box, prism, lathe, sweep, arch_outline, ring, offset_outline
import parts as P
import ornament as orn
import hangar13 as H
from hangar13 import bx, beam3, cyl, face, reveal
import building19 as B

ID, NAME = 'hospitalbuilding', 'Hospital Calixto García'
LA, LB = 62.0, 66.5
ORIGIN = (32.0, 29.0)          # model x = lot x + 32, model y = 29 - lot z (the lot's frame: nmworld.js findSite)
HEIGHT = 15.0
LOD = H.LOD
KEYS = H.KEYS
WALK = lambda x: -2.43 + 0.019 * (x - 29.0)     # the pavement along the front (measured on the lot)
STAIR = (23.0, 35.0)                            # the great stair, between these
NSTEP, RISER, TREAD = 16, 0.153, 0.36
PARAPET = 0.75                                  # the walls either side of it, over the terrace
STAIR_Y = NSTEP * TREAD                         # where it arrives on the terrace
RAMP = (56.4, 60.9)                             # the ambulances' ramp
RAMP_Y = 14.0
RAMP_Z = WALK(58.6)
FOOT = -4.2                                     # the foundations go down to here
WINGS = ((3.0, 13.0), (45.0, 55.0))             # the two wings (x), gallery included
WY0, WY1 = 19.0, 61.0
GAL = 2.7                                       # a gallery's depth
EN = (14.0, 44.0, 16.5, 28.0)                   # the entrance pavilion
HALL = (26.6, 31.4)                             # the way through it
PY = 13.3                                       # the portico's columns' line
REAR = (13.6, 44.4, 53.0, 62.5)                 # the rear pavilion (its arcade on 53.0)
F1, F2 = 5.0, 9.8                               # the entrance pavilion's upper floor, its roof
W1, W2 = 4.4, 8.6                               # the wings'
LIGHTS, INDOOR = [], []
LAWNS = [(15.0, 27.2, 30.0, 39.2), (30.8, 43.0, 30.0, 39.2), (15.0, 27.2, 42.8, 50.6), (30.8, 43.0, 42.8, 50.6),
         (2.0, 21.0, 7.6, 11.8), (37.0, 53.0, 7.6, 11.8)]
# royal palms and bushes [kind, x, y, scale]: the game's own (nmworld.js plants them)
PLANTS = [('palm', 18.0, 9.7, 0.95), ('palm', 9.0, 9.7, 1.05), ('palm', 40.0, 9.7, 0.95), ('palm', 49.0, 9.7, 1.05),
          ('palm', 17.0, 32.2, 0.9), ('palm', 41.0, 32.2, 0.9), ('palm', 17.0, 48.4, 1.0), ('palm', 41.0, 48.4, 1.0),
          ('palm', 1.7, 25.0, 0.9), ('palm', 1.7, 45.0, 1.0), ('palm', 58.8, 41.0, 1.0), ('palm', 58.8, 52.0, 0.9),
          ('bush', 4.0, 9.0, 0.7), ('bush', 14.0, 9.4, 0.6), ('bush', 45.0, 9.4, 0.6), ('bush', 52.0, 9.0, 0.7),
          ('bush', 20.0, 36.0, 0.6), ('bush', 38.0, 36.0, 0.6), ('bush', 24.0, 47.0, 0.55), ('bush', 34.0, 47.0, 0.55)]

FRONT = lambda y: Frame((0, y, 0), (1, 0, 0), (0, -1, 0))          # a face on the plane y, looking at the street
BACK = lambda y: Frame((LA, y, 0), (-1, 0, 0), (0, 1, 0))          # and looking away from it (u = LA - x)
LEFT = lambda x: Frame((x, LB, 0), (0, -1, 0), (-1, 0, 0))         # looking -x (u = LB - y)
RIGHT = lambda x: Frame((x, 0, 0), (0, 1, 0), (1, 0, 0))           # looking +x (u = y)


def far():
    return LOD['far']


# ------------------------------------------------------------------ pieces
def column(mb, x, y, z0, z1, r, rough=True, mat='stone_r'):
    """A stone column: square plinth, a moulded base, the shaft swelling a little and narrowing (in drums, their joints showing), a
    plain capital under a square slab."""
    F = Frame((x, y, 0), (1, 0, 0), (0, 1, 0))
    if LOD['box']:
        lathe(mb, F, [(r, z0), (r * 0.86, z1)], 6, mat, cap=False)
        return
    seg = 10 if far() else 16
    box(mb, F, -r * 1.35, r * 1.35, -r * 1.35, r * 1.35, z0, z0 + 0.16, 'trim')
    h = z1 - z0
    cap = min(0.55, r * 1.1)
    a, b = z0 + 0.16 + r * 0.45, z1 - cap
    lathe(mb, F, [(r * 1.22, z0 + 0.16), (r * 1.26, z0 + 0.16 + r * 0.15), (r * 1.06, z0 + 0.16 + r * 0.3), (r, a)], seg, 'trim', cap=False)
    prof = [(r, a)]
    n = max(2, int((b - a) / 0.75))
    for i in range(1, n + 1):
        t = i / n
        rr = r * (1 + 0.035 * math.sin(math.pi * min(1.0, t * 1.5)) - 0.15 * t * t)
        z = a + (b - a) * t
        if rough and not far() and i < n:
            prof += [(rr, z - 0.018), (rr - 0.022, z), (rr, z + 0.018)]
        else:
            prof.append((rr, z))
    lathe(mb, F, prof, seg, mat, cap=False)
    rt = prof[-1][0]
    lathe(mb, F, [(rt, b), (rt + r * 0.16, b + cap * 0.12), (rt + r * 0.04, b + cap * 0.22), (rt, b + cap * 0.5), (rt + r * 0.34, b + cap * 0.72)], seg, 'trim', cap=False)
    box(mb, F, -r * 1.3, r * 1.3, -r * 1.3, r * 1.3, z1 - cap * 0.28, z1, 'trim')


CORNICE = [(0.0, 0.0), (0.06, 0.0), (0.06, 0.09), (0.11, 0.11), (0.14, 0.17), (0.34, 0.19), (0.34, 0.3), (0.37, 0.31), (0.42, 0.4), (0.42, 0.44), (0.0, 0.47)]
BAND = [(0.0, 0.0), (0.05, 0.0), (0.05, 0.06), (0.1, 0.09), (0.1, 0.19), (0.0, 0.22)]


def band(mb, x0, x1, y0, y1, z, prof=CORNICE, mat='trim', k=1.0):
    """A moulding all round a block."""
    if LOD['box']:
        return
    pr = [(w * k, zz * k) for w, zz in prof]
    if far():
        pr = [pr[0], (pr[-2][0], pr[1][1]), pr[-2], pr[-1]]
    sweep(mb, [(x0, y0), (x0, y1), (x1, y1), (x1, y0)], pr, mat, z0=z, closed=True)


def roof(M, x0, x1, y0, y1, z, ph=0.85, front_balusters=False):
    """A flat roof behind a parapet with its coping; `front_balusters`: a balustrade along the street side instead."""
    W, G = M['walls'], M['ground']
    bx(G, x0 + 0.3, x1 - 0.3, y0 + 0.3, y1 - 0.3, z - 0.1, z + 0.04, 'roof')
    sides = [(x0, x0 + 0.3, y0 + 0.3, y1 - 0.3), (x1 - 0.3, x1, y0 + 0.3, y1 - 0.3), (x0, x1, y1 - 0.3, y1)]
    if not front_balusters:
        sides.append((x0, x1, y0, y0 + 0.3))
    for a, b, c, d in sides:
        bx(W, a, b, c, d, z - 0.1, z + ph, 'wall')
        bx(M['stone'], a - 0.05, b + 0.05, c - 0.05, d + 0.05, z + ph, z + ph + 0.1, 'trim')
    if front_balusters:
        if LOD['box']:
            bx(W, x0, x1, y0, y0 + 0.3, z - 0.1, z + ph, 'wall')
        else:
            P.baluster_run(M['stone'], [(x0 + 0.2, y0 + 0.17), (x1 - 0.2, y0 + 0.17)], z, ph, 'trim', posts=[i * 4.2 for i in range(1, int((x1 - x0) / 4.2))], step=0.34, seg=6)


def tank(M, x, y, z, rnd):
    """A water tank on the roof, on its little stand."""
    if LOD['box']:
        bx(M['walls'], x - 0.7, x + 0.7, y - 0.7, y + 0.7, z, z + 1.7, 'tank')
        return
    for dx in (-0.55, 0.55):
        for dy in (-0.55, 0.55):
            bx(M['walls'], x + dx - 0.08, x + dx + 0.08, y + dy - 0.08, y + dy + 0.08, z, z + 0.5, 'wall')
    cyl(M['walls'], (x, y), 0.78, z + 0.5, z + 1.7 + rnd.random() * 0.2, 'tank', 8 if far() else 14)
    cyl(M['walls'], (x, y), 0.25, z + 1.7, z + 1.98, 'tank', 8)


def window(M, F, u, z0, w, h, rnd, kind='flat', lit=True, depth=0.35, open_=None):
    """A louvred window in its stone surround: two persianas (mostly shut against the sun), a fanlight over an arched one."""
    if kind == 'round':
        ol = arch_outline(u - w / 2, u + w / 2, z0, z0 + h, 'round', n=8 if far() else 12)
    elif kind == 'seg':
        ol = arch_outline(u - w / 2, u + w / 2, z0, z0 + h, 'seg', 0.18, n=8)
    else:
        ol = arch_outline(u - w / 2, u + w / 2, z0, z0 + h, 'flat')
    u0, u1, zs, zt = u - w / 2, u + w / 2, z0 + h, max(p[1] for p in ol)
    reveal(M['walls'], F, ol, depth, 'rv')
    room = 'room' if lit else 'shadow'
    P.quad(M['interior'], F, u0 - 0.02, u1 + 0.02, z0 - 0.02, zt + 0.02, room, w=-depth + 0.01)
    if LOD['box']:
        P.quad(M['wood'], F, u0, u1, z0, zs, 'shut_g', w=-0.2)
        return ol
    B.surround(M['stone'], F, ol, wd=0.16, out=0.05)
    box(M['stone'], F, u0 - 0.24, u1 + 0.24, -0.06, 0.13, z0 - 0.12, z0, 'trim')
    fw = 0.06
    ring(M['wood'], F, ol, offset_outline(ol, -fw), -0.27, -0.2, 'sash')
    if zt > zs + 0.1:
        box(M['wood'], F, u0 + fw, u1 - fw, -0.26, -0.19, zs - 0.04, zs + 0.04, 'sash')
        top = [p for p in offset_outline(ol, -fw) if p[1] >= zs - 0.07]
        if len(top) > 2:
            M['glass'].add([F(a, -0.24, b) for a, b in top], [tuple(range(len(top)))], 'fanglass')
    lw, lh = (w - 2 * fw) / 2, zs - z0 - 0.08
    st = rnd.random() if open_ is None else open_
    a0 = math.radians(rnd.uniform(65, 100)) if st > 0.62 else 0.0
    a1 = math.radians(rnd.uniform(65, 100)) if st > 0.78 else 0.0
    for side, hu, ang in ((+1, u0 + fw, a0), (-1, u1 - fw, a1)):
        if ang:
            P.quad(M['glass'], F, min(hu, hu + side * lw), max(hu, hu + side * lw), z0 + 0.04, z0 + 0.04 + lh, 'pane', w=-0.25)
            if not far():
                for zz in (z0 + 0.04 + lh * 0.5,):
                    box(M['wood'], F, min(hu, hu + side * lw), max(hu, hu + side * lw), -0.25, -0.225, zz - 0.02, zz + 0.02, 'sash')
        if far():
            if not ang:
                P.quad(M['wood'], F, min(hu, hu + side * lw), max(hu, hu + side * lw), z0, zs, 'shut_g', w=-0.19)
        else:
            B.leaf(M['wood'], F, hu, z0 + 0.04, lw, lh, side, ang, slats=F.N.y < 0.5)   # (no slats on the faces turned from the street)
    return ol


def door(M, F, u, z0, w, h, rnd, kind='round', open_=True, depth=0.45, mat='door'):
    """A tall double door in a stone surround, its leaves folded back inside (open) or shut."""
    if kind == 'round':
        ol = arch_outline(u - w / 2, u + w / 2, z0, z0 + h, 'round', n=8 if far() else 12)
    else:
        ol = arch_outline(u - w / 2, u + w / 2, z0, z0 + h, 'flat')
    u0, u1, zs, zt = u - w / 2, u + w / 2, z0 + h, max(p[1] for p in ol)
    reveal(M['walls'], F, ol, depth, 'rv')
    if not open_:
        P.quad(M['interior'], F, u0 - 0.02, u1 + 0.02, z0, zt + 0.02, 'shadow', w=-depth + 0.01)
    if not LOD['box']:
        B.surround(M['stone'], F, ol, wd=0.22, out=0.07)
    fw = 0.08
    if zt > zs + 0.1 and not LOD['box']:
        box(M['wood'], F, u0, u1, -0.3, -0.2, zs - 0.06, zs + 0.06, mat)
        top = [p for p in offset_outline(ol, -fw) if p[1] >= zs - 0.07]
        if len(top) > 2:
            M['glass'].add([F(a, -0.26, b) for a, b in top], [tuple(range(len(top)))], 'fanglass')
            ring(M['wood'], F, ol, offset_outline(ol, -fw), -0.3, -0.22, mat)
            if not far():
                for k in range(1, 6):
                    a = math.pi * k / 6
                    P.bar(M['iron'], F, (u, zs + 0.06), (u + math.cos(a) * (w / 2 - fw), zs + 0.06 + math.sin(a) * (w / 2 - fw)), 0.022, -0.25, -0.22, 'iron')
    lw = (w - 2 * fw) / 2
    for side, hu in ((+1, u0 + fw), (-1, u1 - fw)):
        ang = math.radians(rnd.uniform(80, 92)) if open_ else 0.0
        X = F.X * math.cos(ang) * side - F.N * math.sin(ang)
        N = F.N * math.cos(ang) + F.X * side * math.sin(ang)
        Lf = Frame(F(hu, -0.3, z0), X, N)
        box(M['wood'], Lf, 0, lw, -0.035, 0.035, 0, zs - z0 - 0.07, mat)
        if not far():
            for za, zb in ((0.18, h * 0.3), (h * 0.36, h * 0.68), (h * 0.73, h - 0.25)):
                box(M['wood'], Lf, 0.09, lw - 0.09, -0.055, 0.055, za, zb, mat)
    return ol


def wall(M, F, u0, u1, z0, z1, holes, mat='wall'):
    """A wall face with its openings (the outlines the window and door calls gave)."""
    face(M['walls'], F, u0, u1, z0, z1, mat, holes)


def outline(u, z0, w, h, kind):
    if kind == 'round':
        return arch_outline(u - w / 2, u + w / 2, z0, z0 + h, 'round', n=8 if far() else 12)
    if kind == 'seg':
        return arch_outline(u - w / 2, u + w / 2, z0, z0 + h, 'seg', 0.18, n=8)
    return arch_outline(u - w / 2, u + w / 2, z0, z0 + h, 'flat')


def pierced(M, F, u0, u1, z0, z1, items, rnd, mat='wall'):
    """A wall and everything in it: items = (what 'w' or 'd', u, z0, w, h, kind, open)."""
    wall(M, F, u0, u1, z0, z1, [outline(u, a, w, h, k) for _, u, a, w, h, k, _o in items], mat)
    for what, u, a, w, h, k, o in items:
        if what == 'w':
            window(M, F, u, a, w, h, rnd, kind=k, lit=rnd.random() < 0.62, open_=o)
        else:
            door(M, F, u, a, w, h, rnd, kind=k, open_=bool(o))


def text(M, F, u, z, s, cap, mat='ink', width=None):
    if not LOD['box']:
        B.text(M['iron'], F, u, z, s, cap, mat, width=width, depth=0.035)


def cross(M, F, u, z, r, w=0.06):
    """A red cross on a white roundel."""
    seg = 10 if far() else 24
    M['iron'].add([F(u + math.cos(2 * math.pi * k / seg) * r, w, z + math.sin(2 * math.pi * k / seg) * r) for k in range(seg)], [tuple(range(seg))], 'enamel_w')
    a, b = r * 0.24, r * 0.72
    for x0, x1, y0, y1 in ((-a, a, -b, b), (-b, -a, -a, a), (a, b, -a, a)):
        P.quad(M['iron'], F, u + x0, u + x1, z + y0, z + y1, 'cross_r', w=w + 0.012)


def lamp_post(M, x, y, z0, h=3.4, light=True):
    """A cast-iron lamp post with a glass globe."""
    if light:
        LIGHTS.append((x, y, z0 + h + 0.18))
    if LOD['box']:
        return
    F = Frame((x, y, z0), (1, 0, 0), (0, 1, 0))
    seg = 6 if far() else 10
    shaft = [(0.2, 0), (0.2, 0.14), (0.11, 0.3), (0.07, 0.55), (0.055, h - 0.2)] if h > 1.5 else [(0.17, 0), (0.17, 0.07), (0.07, 0.16), (0.045, h - 0.2)]
    lathe(M['iron'], F, shaft + [(0.09, h - 0.12), (0.04, h)], seg, 'iron')
    lathe(M['glass'], F, [(0.0, h), (0.14, h + 0.04), (0.2, h + 0.18), (0.15, h + 0.33), (0.0, h + 0.38)], seg, 'lampglass')
    lathe(M['iron'], F, [(0.11, h + 0.34), (0.04, h + 0.42), (0.0, h + 0.5)], seg, 'iron')


# ------------------------------------------------------------------ the terrace: its walls, the stair, the ramp, the fence
def rustic(M, F, u0, u1, z0, z1, rnd):
    """A wall of big stones, their faces standing out of the joints."""
    if u1 - u0 < 0.05 or z1 - z0 < 0.05:
        return
    P.quad(M['walls'], F, u0, u1, z0, z1, 'joint')
    if LOD['box']:
        P.quad(M['walls'], F, u0, u1, z0, z1, 'stone_r', w=0.02)
        return
    z, row = z1, 0
    while z > z0 + 0.05:
        a = max(z0, z - 0.52)
        u = u0
        first = True
        while u < u1 - 0.05:
            w = (0.62 if first and row % 2 else 1.3) * (1.0 if far() else rnd.uniform(0.85, 1.15))
            if far():
                w = 4.0
            b = min(u1, u + w)
            if u1 - b < 0.3:
                b = u1
            P.rblock(M['walls'], F, u + 0.008, b - 0.008, a + 0.008, z - 0.008, 0.075, 0.035, 'stone_r' if rnd.random() < 0.7 else 'stone_r2')
            u = b
            first = False
        z = a
        row += 1


def pier(M, x, y, z0, h=1.55, lamp=False):
    """A stone pier of the fence, its moulded cap; `lamp`: a globe on it."""
    bx(M['walls'], x - 0.3, x + 0.3, y - 0.3, y + 0.3, z0, z0 + h, 'stone_r')
    if not LOD['box']:
        bx(M['stone'], x - 0.37, x + 0.37, y - 0.37, y + 0.37, z0, z0 + 0.14, 'trim')
        bx(M['stone'], x - 0.38, x + 0.38, y - 0.38, y + 0.38, z0 + h, z0 + h + 0.12, 'trim')
        F = Frame((x, y, z0 + h + 0.12), (1, 0, 0), (0, 1, 0))
        lathe(M['stone'], F, [(0.24, 0), (0.12, 0.1), (0.0, 0.16)], 4, 'trim')
    if lamp:
        lamp_post(M, x, y, z0 + h + 0.2, h=0.55)


def fence(M, p0, p1, z, piers=True):
    """An iron fence on a low kerb, from p0 to p1, a stone pier every few metres."""
    a, b = V((p0[0], p0[1], 0)), V((p1[0], p1[1], 0))
    L = (b - a).length
    d = (b - a) / L
    n = V((-d.y, d.x, 0))
    F = Frame((a.x, a.y, 0), d, n)
    box(M['stone'], F, 0, L, -0.17, 0.17, z, z + 0.2, 'trim')
    k = max(1, round(L / 4.6))
    if piers:
        for i in range(k + 1):
            q = a + d * (L * i / k)
            pier(M, q.x, q.y, z)
    if LOD['box']:
        return
    for zz in (z + 0.36, z + 1.28):
        box(M['iron'], F, 0, L, -0.018, 0.018, zz - 0.022, zz + 0.022, 'iron')
    step = 0.6 if far() else 0.19
    front = a.y < 1.0 and b.y < 1.0
    m = int(L / step)
    for i in range(1, m):
        u = L * i / m
        box(M['iron'], F, u - 0.011, u + 0.011, -0.011, 0.011, z + 0.2, z + 1.46, 'iron')
        if not far() and front:
            lathe(M['iron'], Frame(F(u, 0, z + 1.46), (1, 0, 0), (0, 1, 0)), [(0.026, 0), (0.0, 0.1)], 4, 'iron', cap=False)


def lantern(M, F, u, z):
    B.lantern(M, F, u, z, blue=False)
    LIGHTS.extend(B.LIGHTS); B.LIGHTS.clear()


def globe(M, x, y, z, ceil):
    """A glass globe hung from a ceiling at `ceil`."""
    LIGHTS.append((x, y, z))
    if LOD['box']:
        return
    beam3(M['iron'], (x, y, ceil), (x, y, z + 0.18), 0.016, 0.016, 'brass')
    lathe(M['glass'], Frame((x, y, z), (1, 0, 0), (0, 1, 0)), [(0.0, -0.17), (0.12, -0.15), (0.19, -0.05), (0.18, 0.07), (0.08, 0.18)], 6 if far() else 10, 'lampglass')


def paving(M, x0, x1, y0, y1, z, rnd, mats=('pave_a', 'pave_b', 'pave_c'), s=2.0):
    """Stone slabs, each its own tone."""
    G = M['ground']
    if far():
        s = 8.0
    nx, ny = max(1, round((x1 - x0) / s)), max(1, round((y1 - y0) / s))
    for i in range(nx):
        for j in range(ny):
            a, b = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
            c, d = y0 + (y1 - y0) * j / ny, y0 + (y1 - y0) * (j + 1) / ny
            G.add([(a, c, z), (b, c, z), (b, d, z), (a, d, z)], [(0, 1, 2, 3)], rnd.choice(mats))


def terrace(M, rnd, S):
    WL, ST = M['walls'], M['stone']
    s0, s1 = STAIR
    r0, r1 = RAMP
    # ---- the floor
    paving(M, 0.0, s0 - 0.5, 0.45, STAIR_Y, 0.0, rnd)
    paving(M, s1 + 0.5, r0 - 0.4, 0.45, STAIR_Y, 0.0, rnd)
    paving(M, r1 + 0.4, LA, 0.45, STAIR_Y, 0.0, rnd)
    paving(M, 0.0, r0 - 0.4, STAIR_Y, RAMP_Y, 0.0, rnd)
    paving(M, r1 + 0.4, LA, STAIR_Y, RAMP_Y, 0.0, rnd)
    paving(M, 0.0, LA, RAMP_Y, LB - 0.3, 0.0, rnd, s=2.4)
    # ---- the retaining walls: the front with its two openings, the sides, the back
    for a, b in ((0.0, s0 - 0.5), (s1 + 0.5, r0 - 0.4), (r1 + 0.4, LA)):
        rustic(M, FRONT(0.0), a, b, FOOT, -0.16, rnd)
        bx(ST, a - 0.02, b + 0.02, -0.16, 0.5, -0.16, 0.02, 'trim')
        S.append((a, b, 0.0, 0.5, 1.6))
    for x, F, u0, u1 in ((0.0, LEFT(0.0), 0.0, LB), (LA, RIGHT(LA), 0.0, LB)):
        rustic(M, F, u0, u1, FOOT, 0.0, rnd)
    rustic(M, BACK(LB), 0.0, LA, -1.4, 0.0, rnd)
    fence(M, (0.3, 0.3), (s0 - 0.8, 0.3), 0.0)
    fence(M, (s1 + 0.8, 0.3), (r0 - 0.7, 0.3), 0.0)
    fence(M, (r1 + 0.6, 0.3), (LA - 0.3, 0.3), 0.0, piers=False)
    pier(M, LA - 0.3, 0.3, 0.0)
    for x in (0.3, LA - 0.3):
        fence(M, (x, 0.3), (x, LB - 0.3), 0.0)
        S.append((x - 0.3, x + 0.3, 0.5, LB, 1.6))
    fence(M, (0.3, LB - 0.3), (LA - 0.3, LB - 0.3), 0.0)
    S.append((0.0, LA, LB - 0.6, LB, 1.6))
    # ---- the great stair: its treads and their noses, a wall either side of it from the pavement to a parapet over the terrace, an iron handrail up the middle
    for i in range(-2, NSTEP):
        z = -(NSTEP - 1 - i) * RISER
        a, b = i * TREAD, (i + 1) * TREAD
        P.quad(WL, FRONT(a), s0, s1, z - RISER - 0.02, z - 0.035, 'step_r')
        bx(ST, s0, s1, a - 0.035, b, z - 0.035, z, 'step')
    paving(M, s0 - 0.5, s1 + 0.5, STAIR_Y, STAIR_Y + 1.8, 0.004, rnd, s=1.5)
    for x0, x1, Fc, lo in ((s0 - 0.5, s0, RIGHT(s0), 0), (s1, s1 + 0.5, LEFT(s1), 1)):
        # (it holds the terrace up: a cheek that stepped down with the treads left the terrace's edge open above it)
        bx(WL, x0, x1, 0.0, STAIR_Y + 0.1, FOOT, PARAPET, 'stone_r')
        bx(ST, x0 - 0.06, x1 + 0.06, 0.0, STAIR_Y + 0.1, PARAPET, PARAPET + 0.11, 'trim')
        xc = (x0 + x1) / 2
        pier(M, xc, 0.0, WALK(xc) - 0.1, h=1.3 - WALK(xc) + 0.1, lamp=True)
        pier(M, xc, STAIR_Y + 0.35, 0.0, h=1.3, lamp=True)
        S.append((x0, x1, -0.3, STAIR_Y + 0.6, PARAPET + 0.11))
    mid = (s0 + s1) / 2
    beam3(M['iron'], (mid, 0.2, -NSTEP * RISER + 1.0), (mid, STAIR_Y - 0.1, 0.95), 0.06, 0.06, 'iron')
    for k in range(5):
        y = 0.2 + (STAIR_Y - 0.4) * k / 4
        z = -(NSTEP - 1 - int(y / TREAD)) * RISER
        bx(M['iron'], mid - 0.02, mid + 0.02, y - 0.02, y + 0.02, z - 0.05, -NSTEP * RISER + 1.0 + (y - 0.2) / (STAIR_Y - 0.3) * (NSTEP * RISER - 0.05), 'iron')
    S.append((mid - 0.05, mid + 0.05, 0.2, STAIR_Y - 0.2, 0.0))
    # ---- the ambulances' ramp: the slope, its two walls, the gate posts, the gate's leaves folded back
    n = 14
    for i in range(n):
        a, b = RAMP_Y * i / n, RAMP_Y * (i + 1) / n
        za, zb = RAMP_Z * (1 - i / n), RAMP_Z * (1 - (i + 1) / n)
        M['ground'].add([(r0, a, za), (r1, a, za), (r1, b, zb), (r0, b, zb)], [(0, 1, 2, 3)], 'drive' if i % 2 else 'drive2')
    M['ground'].add([(r0, -1.0, RAMP_Z), (r1, -1.0, RAMP_Z), (r1, 0.0, RAMP_Z), (r0, 0.0, RAMP_Z)], [(0, 1, 2, 3)], 'drive')
    for x0, x1, Fc in ((r0 - 0.4, r0, RIGHT(r0)), (r1, r1 + 0.4, LEFT(r1))):
        for k in range(4):
            a, b = k * RAMP_Y / 4, (k + 1) * RAMP_Y / 4
            top = 0.5                         # (level: it holds the terrace up beside the ramp)
            bx(WL, x0, x1, a, b, FOOT, top, 'stone_r')
            bx(ST, x0 - 0.05, x1 + 0.05, a, b + 0.03, top, top + 0.1, 'trim')
        xc = (x0 + x1) / 2
        pier(M, xc, 0.0, RAMP_Z - 0.1, h=2.4, lamp=True)
        S.append((x0, x1, -0.3, RAMP_Y, 1.4))
    if not LOD['box']:
        for hx, sg in ((r0 + 0.04, 1), (r1 - 0.04, -1)):
            for k in range(1, 15):
                y = k * 0.14
                bx(M['iron'], hx - 0.012, hx + 0.012, y - 0.012, y + 0.012, RAMP_Z + 0.1, RAMP_Z + 1.9, 'iron')
            for zz in (RAMP_Z + 0.25, RAMP_Z + 1.75):
                bx(M['iron'], hx - 0.02, hx + 0.02, 0.05, 2.05, zz - 0.025, zz + 0.025, 'iron')
    sF = FRONT(-0.02)
    box(M['wood'], sF, r1 + 0.55, LA - 0.05, 0.08, 0.13, -1.05, -0.35, 'sign_w')
    text(M, Frame((0, -0.15, 0), (1, 0, 0), (0, -1, 0)), (r1 + 0.55 + LA) / 2, -0.62, 'URGENCIAS', 0.15, 'cross_r', width=LA - r1 - 0.75)
    cross(M, Frame((0, -0.15, 0), (1, 0, 0), (0, -1, 0)), (r1 + 0.55 + LA) / 2, -0.82, 0.16, 0.02)
    # the hospital's name cut into the wall by the stair
    Fn = FRONT(-0.09)
    box(M['stone'], Fn, 6.0, 20.0, 0.0, 0.06, -1.5, -0.42, 'plaque')
    text(M, Frame((0, -0.155, 0), (1, 0, 0), (0, -1, 0)), 13.0, -0.83, 'HOSPITAL UNIVERSITARIO', 0.27, width=13.2)
    text(M, Frame((0, -0.155, 0), (1, 0, 0), (0, -1, 0)), 13.0, -1.3, '“GENERAL CALIXTO GARCÍA”', 0.3, width=13.2)


# ------------------------------------------------------------------ the entrance pavilion and its portico
def entrance(M, rnd, S, air):
    WL, ST, I, G = M['walls'], M['stone'], M['iron'], M['ground']
    x0, x1, y0, y1 = EN
    hx0, hx1 = HALL
    front, back = FRONT(y0), BACK(y1)
    # ---- the street front: the hall's great door, two doors either side of it, windows out to the ends; a row upstairs
    doors = [(23.4, 2.0, 2.9), (34.6, 2.0, 2.9)]
    low = [('w', x, 0.95, 1.35, 2.55, 'round', None) for x in (15.9, 18.6, 21.0, 37.0, 39.4, 42.1)]
    low += [('d', 29.0, 0.0, 3.2, 3.3, 'round', 1)] + [('d', x, 0.0, w, h, 'round', 1 if x < 29 else 0) for x, w, h in doors]
    up = [('w', x, F1 + 0.75, 1.25, 2.6, 'flat', None) for x in (15.9, 18.6, 21.3, 36.7, 39.4, 42.1)]
    up += [('w', x, F1 + 0.55, 1.4, 2.55, 'round', None) for x in (23.9, 26.45, 29.0, 31.55, 34.1)]
    pierced(M, front, x0, x1, 0.0, F1, low, rnd)
    pierced(M, front, x0, x1, F1, F2, up, rnd)
    # ---- the back, on the court
    low = [('w', LA - x, 0.95, 1.3, 2.4, 'round', None) for x in (16.0, 19.2, 22.4, 35.6, 38.8, 42.0)] + [('d', LA - 29.0, 0.0, 3.2, 3.3, 'round', 1)]
    up = [('w', LA - x, F1 + 0.75, 1.2, 2.5, 'flat', None) for x in (16.0, 19.2, 22.4, 25.6, 29.0, 32.4, 35.6, 38.8, 42.0)]
    pierced(M, back, LA - x1, LA - x0, 0.0, F1, low, rnd)
    pierced(M, back, LA - x1, LA - x0, F1, F2, up, rnd)
    # ---- the ends
    for F, a, b in ((LEFT(x0), LB - y1, LB - y0), (RIGHT(x1), y0, y1)):
        c = (a + b) / 2
        pierced(M, F, a, b, 0.0, F1, [('w', c - 2.8, 0.95, 1.3, 2.4, 'round', None), ('w', c + 2.8, 0.95, 1.3, 2.4, 'round', None)], rnd)
        pierced(M, F, a, b, F1, F2, [('w', c + d, F1 + 0.75, 1.2, 2.5, 'flat', None) for d in (-2.8, 0.0, 2.8)], rnd)
    # plinth, the storey band, the cornice, the roof behind its balustrade
    if not LOD['box']:
        for a, b in ((x0, 22.2), (35.8, x1)):
            bx(ST, a - 0.06, b, y0 - 0.1, y0, 0.0, 0.55, 'plinth')
        for a, b in ((x0, 22.2), (35.8, x1)):
            for u in (a + 0.3, b - 0.3):       # pilasters at the corners of the flanks
                bx(ST, u - 0.3, u + 0.3, y0 - 0.09, y0, 0.55, F2, 'trim')
    band(ST, x0, x1, y0, y1, F1 - 0.22, BAND)
    band(ST, x0, x1, y0, y1, F2 - 0.1)
    roof(M, x0, x1, y0, y1, F2 + 0.4, ph=0.9, front_balusters=True)
    for x in (17.5, 40.5):
        tank(M, x, 24.0, F2 + 0.44, rnd)
    bx(WL, 27.0, 31.0, 23.0, 27.0, F2 + 0.3, F2 + 2.3, 'wall')
    bx(ST, 26.85, 31.15, 22.85, 27.15, F2 + 2.3, F2 + 2.45, 'trim')
    # ---- the portico: six giant columns, the entablature with the name, the pediment with the general's cartouche
    cols = (22.75, 25.25, 27.3, 30.7, 32.75, 35.25)
    zc = 8.55
    for x in cols:
        column(M['walls'], x, PY, 0.0, zc, 0.5)
        S.append((x - 0.55, x + 0.55, PY - 0.55, PY + 0.55, None))
    for x in (22.75, 35.25):                                         # pilasters answering the end columns
        bx(ST, x - 0.45, x + 0.45, y0 - 0.14, y0, 0.0, zc, 'trim')
    px0, px1 = 22.0, 36.0
    bx(ST, px0, px1, PY - 0.55, y0, zc, zc + 0.32, 'trim')           # architrave
    bx(WL, px0 + 0.04, px1 - 0.04, PY - 0.5, y0, zc + 0.32, zc + 1.35, 'wall')     # frieze
    band(ST, px0, px1, PY - 0.55, y0, zc + 1.35, CORNICE, k=1.1)
    ft = Frame((0, PY - 0.5, 0), (1, 0, 0), (0, -1, 0))
    text(M, ft, 29.0, zc + 0.9, 'HOSPITAL UNIVERSITARIO', 0.34, width=12.4)
    text(M, ft, 29.0, zc + 0.43, 'GENERAL CALIXTO GARCÍA', 0.36, width=12.4)
    zp, rise = zc + 1.85, 2.45
    tri = [(px0, zp), (px1, zp), (29.0, zp + rise)]
    prism(WL, FRONT(PY), tri, -(y0 - PY), 0.2, 'wall')
    if not LOD['box']:
        for a, b in (((px0 - 0.35, zp + 0.06), (29.0, zp + rise + 0.18)), ((29.0, zp + rise + 0.18), (px1 + 0.35, zp + 0.06))):
            P.bar(ST, FRONT(PY), a, b, 0.3, -(y0 - PY), 0.62, 'trim')
        bx(ST, px0 - 0.3, px1 + 0.3, PY - 1.0, PY - 0.2, zp - 0.02, zp + 0.14, 'trim')
    Fp = FRONT(PY - 0.2)
    if not far():
        hm = orn.cartouche(2.4, 1.7, 0.03, crest=True, seed=1896)
        orn.emit(M['orn'], Fp, hm, 'orn', 29.0, zp + 0.12, w0=0.0, depth=1.0)
    else:
        prism(ST, Fp, [(29.0 + math.cos(2 * math.pi * k / 12) * 0.85, zp + 0.95 + math.sin(2 * math.pi * k / 12) * 0.75) for k in range(12)], 0.0, 0.1, 'trim')
    for x in (29.0, px0 + 0.15, px1 - 0.15):                          # acroteria
        z = zp + rise + 0.3 if x == 29.0 else zp + 0.2
        if not LOD['box']:
            lathe(ST, Frame((x, PY - 0.3, z), (1, 0, 0), (0, 1, 0)), P.URN, 8 if far() else 14, 'trim')
    # the flag on its staff over the pediment
    bx(I, 28.97, 29.03, PY + 0.9, PY + 0.96, zp + rise, zp + rise + 3.3, 'iron')
    B.flag(M['cloth'], Frame((29.0, PY + 0.93, 0), (1, 0, 0), (0, -1, 0)), 0.05, zp + rise + 3.25, 2.3, 1.15, wave=0.14)
    # red crosses either side of the portico, lanterns by the door
    for x in (19.9, 38.1):
        cross(M, front, x, F1 - 0.75, 0.5)
    for x in (26.55, 31.45):
        lantern(M, front, x, 3.35)
    # ---- the hall through the pavilion: tiled, its walls and ceiling, the porter's desk, benches, globes
    B.tiles(G, hx0, hx1, y0 - 0.02, y1 + 0.02, 'tile_a', 'tile_d', s=0.6, z=0.012)
    ce = 4.55
    for F, a, b in ((Frame((hx0, y0 + 0.45, 0), (0, 1, 0), (1, 0, 0)), 0.0, y1 - y0 - 0.9), (Frame((hx1, y1 - 0.45, 0), (0, -1, 0), (-1, 0, 0)), 0.0, y1 - y0 - 0.9)):
        P.quad(M['interior'], F, a, b, 0.0, 1.5, 'dado')
        P.quad(M['interior'], F, a, b, 1.5, ce, 'plaster')
        if not far():
            box(M['wood'], F, a, b, 0.0, 0.04, 1.47, 1.55, 'oak')
            for u in (2.0, 7.6):
                B.panel_door(M, F, u, u + 1.1, 2.4)
    for yy, fc in ((y0 + 0.45, 1), (y1 - 0.45, -1)):                  # the front and back walls seen from inside, round the great doors
        F = Frame((hx1 if fc > 0 else hx0, yy, 0), (-fc, 0, 0), (0, fc, 0))
        face(M['interior'], F, 0.0, hx1 - hx0, 0.0, ce, 'plaster', [outline((hx1 - hx0) / 2, 0.0, 3.2, 3.3, 'round')])
    M['interior'].add([(hx0, y0 + 0.45, ce), (hx1, y0 + 0.45, ce), (hx1, y1 - 0.45, ce), (hx0, y1 - 0.45, ce)], [(0, 3, 2, 1)], 'plaster')
    if not far():
        bx(M['wood'], hx0 + 0.02, hx0 + 0.75, 20.6, 23.2, 0.0, 1.1, 'door')
        bx(M['wood'], hx0 + 0.02, hx0 + 0.85, 20.5, 23.3, 1.1, 1.16, 'oak')
        B.clutter(M, hx0 + 0.1, hx0 + 0.7, 20.8, 23.0, 1.16, rnd, 1)
    B.bench(M, hx1 - 0.6, hx1 - 0.05, 20.0, 23.6, S, 'x1')
    S.append((hx0, hx0 + 0.85, 20.5, 23.3, 1.2))
    for y in (19.6, 24.8):
        INDOOR.append((29.0, y, 3.7))
        globe(M, 29.0, y, 3.7, ce)
    # solids: the pavilion either side of the hall, its storey over it, the walls of the hall's two ends
    S.append((x0, hx0, y0, y1, None)); S.append((hx1, x1, y0, y1, None))
    air.append((hx0, hx1, y0, y1, 4.55, F2))


# ------------------------------------------------------------------ arcades and galleries
def arcade(M, F, u0, u1, n, z1, depth, rnd, rise_kind='round'):
    """A ground floor of arches on square piers (both faces and the soffits), from u0 to u1 in n bays."""
    bay = (u1 - u0) / n
    pw = 0.62
    holes = [arch_outline(u0 + i * bay + pw / 2, u0 + (i + 1) * bay - pw / 2, 0.0, z1 - 0.55 - (bay - pw) / 2, 'round', n=8 if far() else 12) for i in range(n)]
    face(M['walls'], F, u0, u1, 0.0, z1, 'wall', holes)
    Fi = Frame(F(0, -depth, 0), F.X, F.N)
    face(M['walls'], Fi, u0, u1, 0.0, z1, 'wall', holes)
    for ol in holes:
        pts = ol[1:] + ol[:1]
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            M['walls'].add([F(a[0], 0, a[1]), F(b[0], 0, b[1]), F(b[0], -depth, b[1]), F(a[0], -depth, a[1])], [(0, 1, 2, 3)], 'rv')
        if not LOD['box']:
            arch = ol[2:]
            for i in range(len(arch) - 1):
                (a, za), (b, zb) = arch[i], arch[i + 1]
                c = (ol[0][0] + ol[1][0]) / 2
                zs = ol[2][1]
                ka, kb = math.atan2(za - zs, a - c), math.atan2(zb - zs, b - c)
                r = (ol[1][0] - ol[0][0]) / 2
                q = [(c + math.cos(ka) * r, zs + math.sin(ka) * r), (c + math.cos(kb) * r, zs + math.sin(kb) * r),
                     (c + math.cos(kb) * (r + 0.24), zs + math.sin(kb) * (r + 0.24)), (c + math.cos(ka) * (r + 0.24), zs + math.sin(ka) * (r + 0.24))]
                M['stone'].add([F(u, 0.035, z) for u, z in q], [(0, 1, 2, 3)], 'trim')
    if not LOD['box']:
        for i in range(n + 1):
            u = min(max(u0 + i * bay, u0 + pw / 2), u1 - pw / 2)
            zs = z1 - 0.55 - (bay - pw) / 2
            box(M['stone'], F, u - pw / 2 - 0.05, u + pw / 2 + 0.05, -depth - 0.05, 0.08, zs - 0.16, zs, 'trim')
            box(M['walls'], F, u - pw / 2 - 0.03, u + pw / 2 + 0.03, 0.0, 0.08, 0.0, 0.8, 'stone_r')
    return bay, pw


def wing(M, rnd, S, side):
    """A two-storey pavilion: its rooms along the outer side, an arcade and over it a gallery of columns along the court."""
    WL, ST, I, G = M['walls'], M['stone'], M['iron'], M['ground']
    x0, x1 = WINGS[side]
    inner = x1 if side == 0 else x0               # the court side
    d = 1 if side == 0 else -1
    wx = inner - d * GAL                          # the rooms' wall behind the gallery
    outer = x0 if side == 0 else x1
    y0, y1 = WY0, WY1
    n = 11
    bay = (y1 - y0 - 3.4) / n
    ys = y0 + 3.4                                 # (the head of the wing stands before the gallery)
    Fo = LEFT(outer) if side == 0 else RIGHT(outer)
    uy = (lambda y: LB - y) if side == 0 else (lambda y: y)
    Fc = RIGHT(wx) if side == 0 else LEFT(wx)
    uc = (lambda y: y) if side == 0 else (lambda y: LB - y)
    Fa = RIGHT(inner) if side == 0 else LEFT(inner)
    ua = (lambda y: y) if side == 0 else (lambda y: LB - y)
    span = lambda f, a, b: (min(f(a), f(b)), max(f(a), f(b)))
    # ---- the outer side: two rows of windows
    ys_o = [y0 + 2.0 + i * 3.45 for i in range(12)]
    pierced(M, Fo, *span(uy, y0, y1), 0.0, W1, [('w', uy(y), 1.0, 1.2, 2.3, 'seg', None) for y in ys_o], rnd)
    pierced(M, Fo, *span(uy, y0, y1), W1, W2, [('w', uy(y), W1 + 0.8, 1.15, 2.25, 'flat', None) for y in ys_o], rnd)
    # ---- behind the gallery: doors and windows turn about
    low, up = [], []
    for i in range(n):
        y = ys + (i + 0.5) * bay
        if i % 3 == 1:
            low.append(('d', uc(y), 0.0, 1.5, 3.0, 'flat', 0))
            up.append(('d', uc(y), W1, 1.35, 2.9, 'flat', 0))
        else:
            low.append(('w', uc(y), 1.0, 1.25, 2.2, 'flat', None))
            up.append(('w', uc(y), W1 + 0.75, 1.2, 2.3, 'flat', None))
    pierced(M, Fc, *span(uc, ys, y1), 0.0, W1, low, rnd)
    pierced(M, Fc, *span(uc, ys, y1), W1, W2, up, rnd)
    # ---- the arcade and the gallery floor, the upper columns, their railing, the roof over them
    a, b = span(ua, ys, y1)
    arcade(M, Fa, a, b, n, W1, 0.5, rnd)
    gx0, gx1 = min(wx, inner), max(wx, inner)
    paving(M, gx0, gx1, ys, y1, 0.02, rnd, ('tile_a', 'tile_c'), s=1.2)
    bx(G, gx0, gx1, ys, y1, W1 - 0.24, W1, 'floor_g')
    cx = inner - d * 0.3
    for i in range(n + 1):
        y = ys + i * bay
        y = min(max(y, ys + 0.3), y1 - 0.3)
        column(M['walls'], cx, y, W1, W2 - 0.55, 0.17, rough=True)
        S.append((inner - d * 0.6 if d > 0 else inner, inner if d > 0 else inner - d * 0.6, y - 0.32, y + 0.32, None))
    bx(WL, gx0, gx1, ys, y1, W2 - 0.55, W2 + 0.1, 'wall')
    if not LOD['box']:
        if far():
            bx(I, cx - 0.02, cx + 0.02, ys, y1, W1 + 0.95, W1 + 1.02, 'iron')
        else:
            P.iron_railing(I, [(cx, ys + 0.2), (cx, y1 - 0.2)], W1, 1.02, step=0.16)
        band(ST, x0, x1, y0, y1, W1 - 0.2, BAND)
        band(ST, x0, x1, y0, y1, W2 - 0.12, k=0.85)
    # ---- the two ends: the head towards the street (under its own little pediment), the back
    mid = (x0 + x1) / 2
    for F, u in ((FRONT(y0), lambda x: x), (BACK(y1), lambda x: LA - x)):
        aa, bb = span(u, x0, x1)
        xs = (mid - 2.9, mid, mid + 2.9)
        pierced(M, F, aa, bb, 0.0, W1, [('w', u(xs[0]), 1.0, 1.3, 2.3, 'round', None), ('d', u(xs[1]), 0.0, 1.8, 2.7, 'round', 0), ('w', u(xs[2]), 1.0, 1.3, 2.3, 'round', None)], rnd)
        pierced(M, F, aa, bb, W1, W2, [('w', u(x), W1 + 0.8, 1.2, 2.25, 'round' if x == mid else 'flat', None) for x in xs], rnd)
    # the head's two faces to the sides, before the gallery
    Fh = RIGHT(inner) if side == 0 else LEFT(inner)
    a, b = span(ua, y0, ys)
    pierced(M, Fh, a, b, 0.0, W1, [('w', ua((y0 + ys) / 2), 1.0, 1.2, 2.3, 'seg', None)], rnd)
    pierced(M, Fh, a, b, W1, W2, [('w', ua((y0 + ys) / 2), W1 + 0.8, 1.15, 2.25, 'flat', None)], rnd)
    face(M['walls'], Frame((gx1, ys, 0), (-1, 0, 0), (0, 1, 0)), 0.0, gx1 - gx0, 0.0, W2, 'wall')
    Fe = FRONT(y0)
    pz = W2 + 0.4
    prism(WL, Fe, [(x0 + 0.9, pz), (x1 - 0.9, pz), (mid, pz + 1.7)], -0.35, 0.02, 'wall')
    if not LOD['box']:
        for a_, b_ in (((x0 + 0.6, pz + 0.04), (mid, pz + 1.85)), ((mid, pz + 1.85), (x1 - 0.6, pz + 0.04))):
            P.bar(ST, Fe, a_, b_, 0.22, -0.4, 0.22, 'trim')
        for x in (x0 + 0.25, x1 - 0.25):
            bx(ST, x - 0.25, x + 0.25, y0 - 0.09, y0, 0.0, W2, 'trim')
        cross(M, Fe, mid, pz + 0.62, 0.42)
        name = 'SALA DE CIRUGÍA' if side == 0 else 'SALA DE MEDICINA'
        box(M['stone'], Fe, mid - 2.4, mid + 2.4, 0.0, 0.07, W1 - 0.12, W1 + 0.34, 'plaque')
        text(M, Frame((0, y0 - 0.07, 0), (1, 0, 0), (0, -1, 0)), mid, W1 + 0.01, name, 0.22, width=4.5)
    roof(M, x0, x1, y0, y1, W2 + 0.35, ph=0.75)
    for y in (27.0, 41.0, 54.0):
        tank(M, mid - d * 2.0, y + (2 if side else 0), W2 + 0.39, rnd)
    S.append((min(outer, wx), max(outer, wx), ys, y1, None))
    S.append((x0, x1, y0, ys, None))
    # the emergency entrance on the right wing's outer side, by the ramp
    if side == 1:
        F = RIGHT(outer)
        if not LOD['box']:
            bx(G, outer, outer + 2.1, 22.0, 28.0, 3.55, 3.75, 'floor_g')
            bx(ST, outer, outer + 2.16, 21.94, 28.06, 3.75, 3.86, 'trim')
            for y in (22.2, 27.8):
                bx(I, outer + 1.9, outer + 1.98, y - 0.04, y + 0.04, 0.0, 3.55, 'iron')
            box(M['wood'], F, 22.4, 27.6, 2.1, 2.16, 3.9, 4.5, 'sign_w')
            text(M, Frame((outer + 2.165, 0, 0), (0, 1, 0), (1, 0, 0)), 25.0, 4.05, 'CUERPO DE GUARDIA', 0.3, 'cross_r', width=4.9)
            cross(M, F, 29.3, 3.0, 0.45)
        S.append((outer + 1.85, outer + 2.05, 22.1, 22.3, None)); S.append((outer + 1.85, outer + 2.05, 27.7, 27.9, None))
        lantern(M, F, 21.4, 3.1)


def rear(M, rnd, S):
    """The one-storey pavilion closing the court, behind an arcade."""
    x0, x1, y0, y1 = REAR
    n = 9
    arcade(M, FRONT(y0), x0, x1, n, 4.6, 0.5, rnd)
    paving(M, x0, x1, y0, y0 + 2.6, 0.02, rnd, ('tile_a', 'tile_c'), s=1.2)
    bx(M['ground'], x0, x1, y0 + 0.5, y0 + 2.6, 4.36, 4.6, 'floor_g')
    bay = (x1 - x0) / n
    yw = y0 + 2.6
    items = []
    for i in range(n):
        x = x0 + (i + 0.5) * bay
        items.append(('d', x, 0.0, 1.6, 2.6, 'round', 0) if i % 4 == 0 else ('w', x, 0.95, 1.3, 2.0, 'round', None))
    pierced(M, FRONT(yw), x0, x1, 0.0, 4.6, items, rnd)
    pierced(M, BACK(y1), LA - x1, LA - x0, 0.0, 4.6, [('w', LA - (x0 + (i + 0.5) * bay), 1.0, 1.2, 2.2, 'seg', None) for i in range(n)], rnd)
    for F, a, b in ((LEFT(x0), LB - y1, LB - y0), (RIGHT(x1), y0, y1)):
        face(M['walls'], F, a, b, 0.0, 4.6, 'wall')
    band(M['stone'], x0, x1, y0, y1, 4.45, k=0.75)
    roof(M, x0, x1, y0, y1, 4.85, ph=0.7)
    for x in (20.0, 38.0):
        tank(M, x, 59.0, 4.9, rnd)
    for i in range(n + 1):
        x = min(max(x0 + i * bay, x0 + 0.31), x1 - 0.31)
        S.append((x - 0.34, x + 0.34, y0, y0 + 0.5, 4.6))
    S.append((x0, x1, yw, y1, 4.9))
    for x in (x0 + 5.0, 29.0, x1 - 5.0):
        globe(M, x, y0 + 1.5, 3.6, 4.36)


# ------------------------------------------------------------------ the court and the forecourt
def bust(M, x, y, S):
    """The general on his pedestal."""
    ST, I = M['stone'], M['iron']
    bx(ST, x - 0.9, x + 0.9, y - 0.9, y + 0.9, 0.0, 0.22, 'plinth')
    bx(ST, x - 0.45, x + 0.45, y - 0.45, y + 0.45, 0.22, 1.5, 'plaque')
    bx(ST, x - 0.55, x + 0.55, y - 0.55, y + 0.55, 1.5, 1.66, 'trim')
    S.append((x - 0.9, x + 0.9, y - 0.9, y + 0.9, 2.4))
    if LOD['box']:
        return
    F = Frame((x, y, 1.66), (1, 0, 0), (0, 1, 0))
    seg = 8 if far() else 14
    lathe(I, F, [(0.3, 0.0), (0.36, 0.12), (0.38, 0.28), (0.22, 0.4), (0.09, 0.45), (0.085, 0.54)], seg, 'bronze', sy=0.6)
    lathe(I, F, [(0.0, 0.5), (0.1, 0.54), (0.14, 0.66), (0.135, 0.76), (0.09, 0.85), (0.0, 0.88)], seg, 'bronze')
    if not far():
        bx(I, x - 0.1, x + 0.1, y - 0.19, y - 0.1, 2.21, 2.25, 'bronze')      # the moustache
        text(M, Frame((x, y - 0.455, 0), (1, 0, 0), (0, -1, 0)), 0.0, 1.0, 'CALIXTO GARCÍA', 0.085, width=0.82)
        text(M, Frame((x, y - 0.455, 0), (1, 0, 0), (0, -1, 0)), 0.0, 0.8, '1839 – 1898', 0.07)


def fountain(M, x, y, S):
    ST = M['stone']
    F = Frame((x, y, 0), (1, 0, 0), (0, 1, 0))
    seg = 8 if far() else 20
    S.append((x - 1.6, x + 1.6, y - 1.6, y + 1.6, 0.6))
    lathe(ST, F, [(1.85, 0.0), (1.85, 0.16), (1.65, 0.2), (1.65, 0.5), (1.78, 0.56), (1.78, 0.64), (1.45, 0.64), (1.45, 0.2)], seg, 'trim', cap=False)
    M['glass'].add([F(math.cos(2 * math.pi * k / seg) * 1.46, math.sin(2 * math.pi * k / seg) * 1.46, 0.5) for k in range(seg)], [tuple(range(seg))], 'water')
    if not LOD['box']:
        lathe(ST, F, [(0.32, 0.2), (0.16, 0.55), (0.13, 1.1), (0.2, 1.22), (0.62, 1.4), (0.66, 1.48), (0.2, 1.46), (0.08, 1.7), (0.12, 1.82), (0.0, 2.0)], seg // 2 + 4, 'trim', cap=False)


def court(M, rnd, S):
    I, ST = M['iron'], M['stone']
    fountain(M, 29.0, 41.0, S)
    for x0, x1, y0, y1 in LAWNS:              # their stone edgings (the game lays the grass inside)
        for a, b, c, d in ((x0 - 0.16, x1 + 0.16, y0 - 0.16, y0), (x0 - 0.16, x1 + 0.16, y1, y1 + 0.16), (x0 - 0.16, x0, y0, y1), (x1, x1 + 0.16, y0, y1)):
            bx(ST, a, b, c, d, 0.0, 0.14, 'trim')
        M['ground'].add([(x0, y0, 0.02), (x1, y0, 0.02), (x1, y1, 0.02), (x0, y1, 0.02)], [(0, 1, 2, 3)], 'soil')
    for x, y in ((24.6, 37.6), (33.4, 37.6), (24.6, 44.4), (33.4, 44.4)):
        lamp_post(M, x, y, 0.0)
        S.append((x - 0.15, x + 0.15, y - 0.15, y + 0.15, 3.6))
    for x in (13.5, 44.5):
        lamp_post(M, x, 14.6, 0.0)
        S.append((x - 0.15, x + 0.15, 14.45, 14.75, 3.6))
    for x0, y0 in ((19.6, 40.1), (36.0, 40.1)):
        B.bench(M, x0, x0 + 2.4, y0, y0 + 0.55, S, 'y1')
    for x0 in (3.6, 50.0):
        B.bench(M, x0, x0 + 2.4, 13.6, 14.15, S, 'y1')
    bust(M, 29.0 + 9.5, 14.0, S)


def ambulance(M, x, y, S):
    """An ambulance of the 1950s waiting at the top of the ramp, nose to the street."""
    I, G, W = M['iron'], M['glass'], M['wood']
    S.append((x - 1.05, x + 1.05, y - 2.55, y + 2.55, 2.3))
    if LOD['box']:
        bx(W, x - 0.98, x + 0.98, y - 2.4, y + 2.4, 0.45, 2.2, 'amb_w')
        return
    side = Frame((x, y, 0), (0, 1, 0), (1, 0, 0))        # u along the car (nose at -u), w across
    body = [(-2.45, 0.55), (-2.38, 1.08), (-2.0, 1.2), (-1.12, 1.27), (-0.78, 1.95), (-0.5, 2.12), (0.1, 2.24), (1.9, 2.24), (2.3, 2.14), (2.45, 1.8), (2.48, 0.55)]
    arch = lambda c: [(c - 0.52, 0.5), (c - 0.44, 0.8), (c - 0.2, 0.94), (c + 0.2, 0.94), (c + 0.44, 0.8), (c + 0.52, 0.5)]
    low = body + arch(1.6)[::-1] + arch(-1.6)[::-1]
    prism(W, side, low, -0.9, 0.9, 'amb_w')
    for s in (-1, 1):
        Fs = Frame((x + s * 0.905, y, 0), (0, s, 0), (s, 0, 0))
        uu = (lambda a: a * s)
        win = lambda pts: G.add([Fs(uu(a), 0.008, b) for a, b in pts], [tuple(range(len(pts)))], 'carglass')
        win([(-0.86, 1.33), (-0.6, 1.9), (-0.06, 2.0), (-0.06, 1.33)])
        win([(0.06, 1.33), (0.06, 2.0), (0.9, 2.0), (0.9, 1.33)])
        box(W, Fs, min(uu(-2.3), uu(2.4)), max(uu(-2.3), uu(2.4)), 0.0, 0.015, 1.06, 1.17, 'cross_r')
        cross(M, Fs, uu(1.55), 1.62, 0.34, 0.012)
        text(M, Fs, uu(0.0), 0.72, 'AMBULANCIA', 0.17, 'cross_r', width=1.6)
        for c in (-1.6, 1.6):
            Fw = Frame((x + s * 0.93, y + c, 0.4), (0, 1, 0), (0, 0, 1), (s, 0, 0))
            seg = 8 if far() else 16
            lathe(I, Fw, [(0.0, -0.2), (0.34, -0.2), (0.41, -0.14), (0.41, 0.02), (0.36, 0.07), (0.23, 0.07)], seg, 'rubber', cap=False)
            lathe(I, Fw, [(0.23, 0.07), (0.2, 0.04), (0.12, 0.09), (0.0, 0.11)], seg, 'chrome', cap=False)
    front = Frame((x, y - 2.45, 0), (1, 0, 0), (0, -1, 0))
    W.add([front(a, 0.0, b) for a, b in ((-0.9, 0.55), (0.9, 0.55), (0.9, 1.08), (-0.9, 1.08))], [(0, 1, 2, 3)], 'amb_w')
    for k in range(5):
        box(I, front, -0.45, 0.45, 0.0, 0.05, 0.66 + k * 0.08, 0.695 + k * 0.08, 'chrome')
    for u in (-0.68, 0.68):
        lathe(G, Frame(front(u, 0.02, 0.9), (1, 0, 0), (0, 0, 1), (0, -1, 0)), [(0.13, 0.0), (0.09, 0.06), (0.0, 0.08)], 10, 'lampglass', cap=False)
    for yy, w in ((y - 2.56, 0.95), (y + 2.56, 0.95)):
        bx(I, x - w, x + w, yy - 0.07, yy + 0.07, 0.48, 0.66, 'chrome')
    G.add([(x - 0.78, y - 1.1, 1.33), (x + 0.78, y - 1.1, 1.33), (x + 0.72, y - 0.79, 1.93), (x - 0.72, y - 0.79, 1.93)], [(0, 1, 2, 3)], 'carglass')
    bx(W, x - 0.93, x + 0.93, y + 2.44, y + 2.47, 1.06, 1.17, 'cross_r')
    cross(M, Frame((x, y + 2.49, 0), (-1, 0, 0), (0, 1, 0)), 0.0, 1.6, 0.34, 0.012)
    cyl(I, (x, y - 0.35), 0.16, 2.14, 2.34, 'cross_r', 10)


def build(hid=ID):
    LIGHTS.clear(); INDOOR.clear(); B.LIGHTS.clear(); B.INDOOR.clear()
    rnd = random.Random(1896)
    M = {k: MB(hid + '_' + k) for k in KEYS}
    S, air = [], []
    terrace(M, rnd, S)
    entrance(M, rnd, S, air)
    wing(M, rnd, S, 0)
    wing(M, rnd, S, 1)
    rear(M, rnd, S)
    court(M, rnd, S)
    ambulance(M, 60.6, 33.0, S)          # (parked past the emergency door, clear of the ramp's head)
    globals()['AIR'] = air
    return M, LA, HEIGHT, S
