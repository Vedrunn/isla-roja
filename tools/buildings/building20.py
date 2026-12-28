# Building 20: La Armería "El Cazador", the gun shop, after the user's two pictures: a low corner-of-the-street shop in Havana, its turquoise
# limewash fallen to cream and brown, ARMERIA in red letters on a long cream board under two weathered concrete ledges, wrought-iron
# gates folded back at its ends, tall panelled doors standing open between two shop windows full of guns; beside it a garden wall with
# bananas over it, a bicycle with a crate, a light pole. Inside, all of it to walk about in: the glass counter along the right with the
# gunsmith's mat on it, the pegboards of revolvers, shotguns and rifles behind it under the painted sign, the shelves of cartridges, the
# louvred window on the street, the workbench, the rack of rifles, two ceiling fans.
# Frame: x along the front from its left end, the front on y = 0 facing -y, the lot back to y = LB, z up from the floor. build() returns
# the mesh builders, and the solids [x0, x1, y0, y1, height or None: all of it].
import math, random
from geo import V, MB, Frame, prism, lathe, arch_outline, ring
from geo import box as plain_box
import parts as P
import hangar13 as H
from hangar13 import obox, beam3, cyl, face, reveal
import guns20 as GN
from textures20 import ATLAS, A, LABELS, WOOD
from building19 import star, flag, telephone

ID, NAME = 'building20', 'La Armería'
LA, LB = 18.0, 16.0          # the lot: the shop and its garden
W, D, T = 11.0, 9.0, 0.45    # the shop, its wall thickness
CEIL, ROOF = 4.5, 5.85
LW, DR, RW = (1.7, 3.62), (4.5, 6.5), (7.38, 9.3)     # the openings of the front: window, door, window
SILL, TRAN, HEAD = 0.72, 2.42, 3.06                   # a window's sill, its transom, the head of all three
CX0, CX1, CY0, CY1 = 8.05, 8.85, 1.2, 6.5             # the counter
HEIGHT = 6.4
LOD = H.LOD
LIGHTS, INDOOR = [], []
KEEPER = (9.45, 4.5, -1, 0)                            # where the gunsmith stands, and the way he looks
BUY = (7.35, 4.5)                                      # and the customer
AIR = [(0, W, 0, D, CEIL, ROOF), (DR[0], DR[1], 0, T, HEAD, CEIL)]

FT = Frame((0, 0, 0), (1, 0, 0), (0, -1, 0))           # outer faces: front, left, right, back (u to the right of who looks at them)
FL = Frame((0, D, 0), (0, -1, 0), (-1, 0, 0))
FR = Frame((W, 0, 0), (0, 1, 0), (1, 0, 0))
FB = Frame((W, D, 0), (-1, 0, 0), (0, 1, 0))
IT = Frame((W, T, 0), (-1, 0, 0), (0, 1, 0))           # and inner: u = W - x, y, D - y, x
IL = Frame((T, 0, 0), (0, 1, 0), (1, 0, 0))
IR = Frame((W - T, D, 0), (0, -1, 0), (-1, 0, 0))
IB = Frame((0, D - T, 0), (1, 0, 0), (0, -1, 0))
F0 = Frame((0, 0, 0), (1, 0, 0), (0, 0, 1), (0, 1, 0))  # the floor: u = x, z = y, w up
UP = Frame((0, 0, 0), (1, 0, 0), (0, 1, 0))


class MBX(MB):
    """A mesh builder that also keeps faces with places of their own on a map (their corners' u, v): the prints and the guns; and which
    faces were made together (a board's), so each board gets a piece of the wood of its own."""

    def __init__(self, name):
        super().__init__(name); self.uv, self.part, self.parts = {}, [], 0

    def add(self, verts, faces, mat):
        super().add(verts, faces, mat); self.parts += 1; self.part += [self.parts] * len(faces)

    def addu(self, verts, faces, mat, uvs):
        b = len(self.f); self.add(verts, faces, mat)
        for i, u in enumerate(uvs):
            self.uv[b + i] = u

    def printed(self, F, u0, u1, z0, z1, name, w=0.0, rect=None):
        """A piece of the atlas on frame F, upright for who looks at it from its w side (F.X to his right)."""
        x, y, wd, ht = rect or ATLAS[name]
        e = 1.5 if wd > 20 else 0.0
        a, b, c, d = (x + e) / A, (x + wd - e) / A, 1 - (y + ht - e) / A, 1 - (y + e) / A
        self.uv[len(self.f)] = [(a, c), (b, c), (b, d), (a, d)]
        P.quad(self, F, u0, u1, z0, z1, 'print', w=w)


def box(mb, F, u0, u1, w0, w1, z0, z1, mat):
    """A box; of wood and seen close, one whose edges are planed off, so they catch the light."""
    m = min(abs(u1 - u0), abs(w1 - w0), abs(z1 - z0))
    if LOD['far'] or not mb.name.endswith('_wood') or m < 0.011:
        return plain_box(mb, F, u0, u1, w0, w1, z0, z1, mat)
    c = min(0.0055, m * 0.24)
    u0, u1, w0, w1, z0, z1 = min(u0, u1), max(u0, u1), min(w0, w1), max(w0, w1), min(z0, z1), max(z0, z1)
    P_, ix = [], {}
    for a in (0, 1):
        for b in (0, 1):
            for d in (0, 1):
                full, ins = ((u0, u1)[a], (w0, w1)[b], (z0, z1)[d]), ((u0 + c, u1 - c)[a], (w0 + c, w1 - c)[b], (z0 + c, z1 - c)[d])
                for k in range(3):
                    ix[a, b, d, k] = len(P_); P_.append(F(*[full[q] if q == k else ins[q] for q in range(3)]))
    fs = []
    for k in range(3):
        i, j = [q for q in range(3) if q != k]
        for e in (0, 1):                                     # the six faces
            def at_(x, y):
                t = [0, 0, 0]; t[k], t[i], t[j] = e, x, y; return ix[(*t, k)]
            fs.append((at_(0, 0), at_(1, 0), at_(1, 1), at_(0, 1)))
        for x in (0, 1):                                     # the twelve edges: along k
            for y in (0, 1):
                def ed(z, q):
                    t = [0, 0, 0]; t[k], t[i], t[j] = z, x, y; return ix[(*t, q)]
                fs.append((ed(0, i), ed(1, i), ed(1, j), ed(0, j)))
    for a in (0, 1):
        for b in (0, 1):
            for d in (0, 1):
                fs.append((ix[a, b, d, 0], ix[a, b, d, 1], ix[a, b, d, 2]))
    mb.add(P_, fs, mat)


def bx(mb, x0, x1, y0, y1, z0, z1, mat):
    box(mb, Frame((0, 0, 0), (1, 0, 0), (0, 1, 0)), x0, x1, y0, y1, z0, z1, mat)


def smooth(pts, k=4):
    """A curve through the points (Catmull-Rom), k steps between two of them."""
    ps = [V(p) for p in pts]; out = []
    for i in range(len(ps) - 1):
        a, b, c, d = ps[max(0, i - 1)], ps[i], ps[i + 1], ps[min(len(ps) - 1, i + 2)]
        for j in range(k):
            t = j / k; out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [ps[-1]]


def strap(mb, pts, side, wd, th, mat, closed=False):
    """A flat strap along pts, wd wide along `side`, th thick."""
    ps, sd, n = [V(p) for p in pts], V(side).normalized(), len(pts); vs = []
    for i, p in enumerate(ps):
        a, b = (ps[i - 1] if i or closed else p), (ps[(i + 1) % n] if i < n - 1 or closed else p)
        nr = (b - a).cross(sd).normalized()
        vs += [p + sd * x * wd / 2 + nr * y * th / 2 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    fs = [(4 * i + k, 4 * i + (k + 1) % 4, 4 * ((i + 1) % n) + (k + 1) % 4, 4 * ((i + 1) % n) + k) for i in range(n if closed else n - 1) for k in range(4)]
    mb.add(vs, fs, mat)


def pbox(mb, F, u0, u1, w0, w1, z0, z1, name, rect=None, back=False):
    """A printed box: the whole print on its front (w1), its plain left edge drawn over the sides and the top."""
    x, y, wd, ht = ATLAS[name]
    mb.printed(F, u0, u1, z0, z1, name, w=w1)
    e = rect or (x + 6, y + ht // 2 - 6, 8, 8)
    S1 = Frame(F(u0, w0, 0), F.N, -F.X); S2 = Frame(F(u1, w1, 0), -F.N, F.X); T1 = Frame(F(0, w1, z1), F.X, F.Z, -F.N)
    dp = w1 - w0
    mb.printed(S1, 0, dp, z0, z1, name, rect=e); mb.printed(S2, 0, dp, z0, z1, name, rect=e); mb.printed(T1, u0, u1, 0, dp, name, rect=e)
    if back:
        mb.printed(Frame(F(u1, w0, 0), -F.X, -F.N), 0, u1 - u0, z0, z1, name, rect=e)


def at(x, y, z, a=0.0):
    """A frame on (x, y, z), its w side turned a from -y (the street)."""
    return Frame((x, y, z), (math.cos(a), math.sin(a), 0), (math.sin(a), -math.cos(a), 0))


def lying(c, a):
    """A frame flat on a table at c: u along a, z across it, w up."""
    X = V((math.cos(a), math.sin(a), 0))
    return Frame(c, X, (0, 0, 1), V((-X.y, X.x, 0)))


# ------------------------------------------------------------------ iron
def scroll(mb, F, cu, cz, r, turns, a0, sg, w, rad=0.0085, mat='iron', n=None):
    """A C-scroll: a spiral winding in from radius r."""
    n = n or max(8, int(turns * (15 if not LOD['far'] else 5)))
    pts = []
    for i in range(n + 1):
        t = i / n
        a = a0 + sg * turns * 2 * math.pi * t
        q = r * (1 - 0.8 * t)
        pts.append(F(cu + math.cos(a) * q, w, cz + math.sin(a) * q))
    P.tube(mb, pts, rad, mat, sides=5, caps=False)


def chain(mb, pts, mat='steel'):
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]; d = (b - a); L = d.length; d.normalize(); s = d.orthogonal().normalized(); s = s if i % 2 else d.cross(s)
        c = (a + b) / 2; P.tube(mb, [c + d * (L * 0.72 * math.cos(t)) + s * (0.011 * math.sin(t)) for t in [2 * math.pi * k / 8 for k in range(9)]], 0.0034, mat, sides=4, caps=False)


def gate(M, u0, u1, h, w, lock):
    """One of the wrought-iron gates of the front, folded back against the wall."""
    I = M['iron']
    box(I, FT, u0, u0 + 0.035, w - 0.018, w + 0.018, 0.06, h, 'iron'); box(I, FT, u1 - 0.035, u1, w - 0.018, w + 0.018, 0.06, h, 'iron')
    cu, L = (u0 + u1) / 2, u1 - u0
    levels = (0.1, 0.55, 1.12, 1.98, h - 0.42, h - 0.02)
    for z in levels:
        box(I, FT, u0, u1, w - 0.014, w + 0.014, z - 0.014, z + 0.014, 'iron')
    n = 9 if not LOD['far'] else 5
    for k in range(1, n):
        u = u0 + L * k / n
        box(I, FT, u - 0.008, u + 0.008, w - 0.008, w + 0.008, 0.1, h - 0.02, 'iron')
    for u in (u0 + 0.05, u1 - 0.05):                          # its hinges on the wall
        for z in (0.5, h - 0.5):
            box(I, FT, u - 0.02, u + 0.02, 0, w, z - 0.02, z + 0.02, 'iron')
    if LOD['far']:
        return
    # the scrolls: a pair to a bay along the top and the foot, a heart in the middle
    m = 4
    for z, s in ((h - 0.22, 0.13), (0.33, 0.14)):
        for k in range(m):
            c = u0 + L * (k + 0.5) / m
            for sg in (-1, 1):
                scroll(I, FT, c + sg * 0.075, z, 0.075, 1.35, math.pi / 2, -sg, w + 0.012)
                scroll(I, FT, c + sg * 0.075, z - s * 0.55, 0.055, 1.2, -math.pi / 2, sg, w + 0.012)
    for sg in (-1, 1):
        heart = [(0.0, 1.2), (sg * 0.2, 1.42), (sg * 0.33, 1.62), (sg * 0.3, 1.82), (sg * 0.17, 1.9), (sg * 0.05, 1.8), (sg * 0.03, 1.66), (sg * 0.11, 1.6)]
        P.tube(I, smooth([FT(cu + a, w + 0.014, z) for a, z in heart]), 0.0105, 'iron', sides=5)
        scroll(I, FT, cu + sg * 0.47, 1.36, 0.12, 1.4, math.pi, -sg, w + 0.014); scroll(I, FT, cu + sg * 0.47, 1.74, 0.12, 1.4, math.pi, sg, w + 0.014)
        for z in (0.72, 0.95):
            scroll(I, FT, cu + sg * 0.13, z, 0.11, 1.35, 0 if sg > 0 else math.pi, sg, w + 0.012); scroll(I, FT, cu + sg * 0.42, z, 0.1, 1.35, 0 if sg > 0 else math.pi, -sg, w + 0.012)
    P.tube(I, [FT(u0 + L * k / 16, w, h - 0.02 + 0.17 * math.sin(math.pi * k / 16)) for k in range(17)], 0.011, 'iron', sides=4)
    for sg in (-1, 1):
        scroll(I, FT, cu + sg * 0.16, h + 0.05, 0.075, 1.3, math.pi / 2, sg, w)
    # the lock box, its chain and padlock
    u = u1 - 0.17 if lock > 0 else u0 + 0.17
    box(I, FT, u - 0.14, u + 0.14, w + 0.005, w + 0.06, 1.18, 1.42, 'rustbox')
    lathe(I, Frame(FT(u, w + 0.06, 1.3), FT.X, FT.Z, FT.N), [(0.018, 0), (0.018, 0.008)], 8, 'brass')
    if lock > 0:
        chain(I, smooth([FT(u + 0.1, w + 0.05, 1.2), FT(u + 0.12, w + 0.07, 1.0), FT(u + 0.05, w + 0.07, 0.86), FT(u + 0.02, w + 0.06, 1.0)], 5))
        box(I, FT, u + 0.02, u + 0.09, w + 0.05, w + 0.08, 0.78, 0.86, 'brass')


# ------------------------------------------------------------------ joinery
def panelled(mb, L, wd, h, mat='door', th=0.045, panels=((0.12, 0.86), (0.98, 1.18), (1.3, 2.3), (2.42, 2.92))):
    """A tall door leaf on frame L: stiles, rails, raised panels on both its faces."""
    box(mb, L, 0, wd, -th / 2 + 0.012, th / 2 - 0.012, 0.02, h, mat)
    if LOD['far']:
        return
    st = 0.11
    for sg in (1, -1):
        a, b = (th / 2 - 0.012, th / 2) if sg > 0 else (-th / 2, -th / 2 + 0.012)
        box(mb, L, 0, st, a, b, 0.02, h, mat); box(mb, L, wd - st, wd, a, b, 0.02, h, mat)
        zs = [0.02] + [z for p in panels for z in p] + [h]
        for k in range(0, len(zs), 2):
            box(mb, L, st, wd - st, a, b, zs[k], zs[k + 1], mat)
        for za, zb in panels:                      # (each a pyramid's foot: bevelled edges round a raised field)
            e, w0, w1 = 0.045, (a if sg > 0 else b), (b if sg > 0 else a)
            q = [L(u, w, z) for w, g in ((w0, 0.012), (w1 - sg * 0.003, 0.012 + e)) for u, z in ((st + g, za + g), (wd - st - g, za + g), (wd - st - g, zb - g), (st + g, zb - g))]
            mb.add(q, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], mat)


def casing(mb, F, ol, out, wd, depth, mat):
    """A wooden frame set in an opening, `depth` back from the wall's face."""
    inner = [(ol[0][0] + wd, ol[0][1]), (ol[1][0] - wd, ol[1][1]), (ol[2][0] - wd, ol[2][1] - wd), (ol[3][0] + wd, ol[3][1] - wd)]
    ring(mb, F, ol, inner, -depth - 0.09, -depth + out, mat)


def persiana(mb, F, hu, z0, lw, lh, side, ang, mat='shut'):
    """A louvred leaf hinged on frame F at hu: slats as single tilted faces."""
    L = Frame(F(hu, 0.0, z0), F.X * math.cos(ang) * side + F.N * math.sin(ang), F.N * math.cos(ang) - F.X * side * math.sin(ang))
    if LOD['far']:
        box(mb, L, 0, lw, -0.018, 0.018, 0, lh, mat); return
    r = 0.07
    rails = [0.0, 0.16] + ([lh * 0.36, lh * 0.36 + 0.09] if lh > 1.4 else []) + [lh - 0.09, lh]
    for a, b in ((0, r), (lw - r, lw)):
        box(mb, L, a, b, -0.021, 0.021, 0, lh, mat)
    for k in range(0, len(rails), 2):
        box(mb, L, r, lw - r, -0.021, 0.021, rails[k], rails[k + 1], mat)
    for k in range(1, len(rails) - 1, 2):
        za, zb = rails[k], rails[k + 1]
        n = max(1, int((zb - za) / 0.062))
        for i in range(n):
            z = za + (i + 0.5) * (zb - za) / n
            mb.add([L(u, w, z + dz) for w, dz in ((-0.017, 0.032), (0.017, -0.032), (0.021, -0.026), (-0.013, 0.038)) for u in (r, lw - r)], [(0, 1, 3, 2), (4, 5, 7, 6), (2, 3, 5, 4)], mat)


# ------------------------------------------------------------------ the shell
def ledge(M, u0, u1, z, out, th, seg=0.35):
    """A slab over the street, a stepped moulding under it, its edge broken here and there."""
    G = M['walls']
    box(G, FT, u0, u1, -0.05, out, z, z + th, 'cast')
    if LOD['box']:
        return
    box(G, FT, u0 + 0.05, u1 - 0.05, 0, out * 0.72, z - 0.1, z, 'cast'); box(G, FT, u0 + 0.1, u1 - 0.1, 0, out * 0.46, z - 0.2, z - 0.1, 'cast'); box(G, FT, u0 + 0.14, u1 - 0.14, 0, out * 0.2, z - 0.32, z - 0.2, 'cast')
    box(G, FT, u0 - 0.03, u1 + 0.03, -0.05, out + 0.035, z + th - 0.05, z + th, 'cast')


def shell(M, rnd, S):
    WL, WD, I, G = M['walls'], M['wood'], M['iron'], M['ground']
    ow = [arch_outline(a, b, SILL, HEAD, 'flat') for a, b in (LW, RW)]
    od = arch_outline(DR[0], DR[1], 0.0, HEAD, 'flat')
    fl = lambda ol: sorted([[(W - ol[1][0], ol[0][1]), (W - ol[0][0], ol[1][1]), (W - ol[0][0], ol[2][1]), (W - ol[1][0], ol[3][1])]], key=lambda o: o[0][0])[0]
    face(WL, FT, 0, W, 0, ROOF, 'cal', [ow[0], od, ow[1]])
    for F, L in ((FL, D), (FR, D), (FB, W)):
        face(WL, F, 0, L, 0, ROOF - 0.25, 'cal' if F is not FB else 'render')
    face(WL, IT, T, W - T, 0, CEIL, 'cal_in', [fl(ow[0]), fl(od), fl(ow[1])])
    for F, a, b in ((IL, T, D - T), (IR, T, D - T), (IB, T, W - T)):
        face(WL, F, a, b, 0, CEIL, 'cal_in')
    for ol in (*ow, od):
        reveal(WL, FT, ol, T, 'cal_in')
    # the foot of the front: a worn render plinth
    for a, b in ((0, DR[0]), (DR[1], W)):
        box(WL, FT, a, b, 0, 0.035, 0, 0.3, 'render')
    # ---- the ceiling and the roof behind the parapet
    P.quad(WL, F0, T, W - T, T, D - T, 'ceil', w=CEIL)
    P.quad(WL, F0, 0.2, W - 0.2, 0.2, D - 0.2, 'roof', w=CEIL + 0.45)
    for F, a, b, z in ((FT, 0, W, ROOF), (FL, 0, D - 0.02, ROOF - 0.25), (FR, 0.02, D, ROOF - 0.25), (FB, 0, W, ROOF - 0.25)):
        box(WL, F, a, b, -0.25, 0.05, z - 0.02, z + 0.1, 'cast')
        P.quad(WL, Frame(F(b, -0.25, 0), -F.X, -F.N), 0, b - a, CEIL + 0.45, z, 'render')
    P.quad(WL, FL, D - 0.25, D, ROOF - 0.25, ROOF, 'cal'); P.quad(WL, FR, 0, 0.25, ROOF - 0.25, ROOF, 'cal')        # (the ends of the front's parapet, higher than the sides')
    # ---- the ledges over the sign, one a step lower than the other
    ledge(M, -0.12, 5.75, 5.06, 0.62, 0.2); ledge(M, 5.95, W + 0.12, 4.86, 0.56, 0.18)
    # ---- the sign
    m = M['walls'] if LOD['box'] else M['print']
    m.printed(FT, 1.5, 9.5, 3.34, 4.5, 'sign_big', w=0.1)
    box(WL, FT, 1.46, 9.54, 0.0, 0.092, 3.3, 4.54, 'signframe')
    if not LOD['box']:
        for a, b, c, d in ((1.44, 9.56, 3.28, 3.35), (1.44, 9.56, 4.49, 4.56), (1.44, 1.51, 3.35, 4.49), (9.49, 9.56, 3.35, 4.49)):
            box(WD, FT, a, b, 0.0, 0.125, c, d, 'signframe')
    # ---- the doors: two panelled leaves swung out to the street
    if not LOD['box']:
        casing(WD, FT, [(DR[0], 0), (DR[1], 0), (DR[1], HEAD), (DR[0], HEAD)], 0.0, 0.07, 0.03, 'door')
        for hu, sg, ang in ((DR[0] + 0.02, 1, math.radians(142)), (DR[1] - 0.02, -1, math.radians(150))):
            L = Frame(FT(hu, 0.03, 0), FT.X * math.cos(ang) * sg + FT.N * math.sin(ang), FT.N * math.cos(ang) - FT.X * sg * math.sin(ang))
            panelled(WD, L, 0.93, HEAD - 0.05)
            # (the face the street sees is the leaf's inside, its -N one)
            B = Frame(L(0.93, -0.026, 0), -L.X, -L.N)
            if not LOD['far']:
                PR = M['print']
                if sg < 0:
                    box(I, B, 0.34, 0.60, 0.0, 0.018, 1.32, 2.36, 'thermo'); PR.printed(Frame(L(0, -0.026, 0), L.X, -L.N), 0.335, 0.585, 1.325, 2.355, 'thermo', w=0.021)
                else:
                    PR.printed(B, 0.33, 0.61, 1.5, 1.9, 'notice', w=0.006)
                for z in (0.35, 1.4, 2.6):
                    box(I, L, -0.02, 0.03, -0.035, 0.035, z, z + 0.11, 'iron')
                box(I, B, 0.03, 0.09, 0, 0.02, 1.0, 1.2, 'iron'); lathe(I, Frame(B(0.06, 0.02, 1.13), B.X, B.Z, B.N), [(0.012, 0), (0.012, 0.03), (0.027, 0.04), (0.027, 0.06), (0, 0.07)], 8, 'brass')
            S.append((DR[0] - 0.76, DR[0], -0.42, 0, HEAD) if sg > 0 else (DR[1], DR[1] + 0.8, -0.38, 0, HEAD))
        box(WL, FT, DR[0] - 0.05, DR[1] + 0.05, -T, 0.16, -0.12, 0.012, 'step')
    # ---- the windows: a wooden frame, a transom of old glass, one pane under it
    for (a, b), ol in ((LW, ow[0]), (RW, ow[1])):
        if LOD['box']:
            P.quad(M['interior'], FT, a, b, SILL, HEAD, 'shadow', w=-0.2); continue
        box(WD, FT, a - 0.07, b + 0.07, -0.06, 0.07, SILL - 0.09, SILL, 'door')
        casing(WD, FT, ol, 0.0, 0.075, 0.08, 'door')
        box(WD, FT, a, b, -0.17, -0.06, TRAN - 0.045, TRAN + 0.045, 'door'); box(WD, FT, a, b, -0.17, -0.06, SILL, SILL + 0.07, 'door')
        c = (a + b) / 2
        box(WD, FT, c - 0.03, c + 0.03, -0.16, -0.07, TRAN, HEAD - 0.05, 'door')
        P.quad(M['glass'], FT, a + 0.06, b - 0.06, SILL + 0.06, TRAN - 0.04, 'pane', w=-0.115)
        for x0, x1 in ((a + 0.06, c - 0.03), (c + 0.03, b - 0.06)):
            P.quad(M['glass'], FT, x0, x1, TRAN + 0.04, HEAD - 0.06, 'pane_d', w=-0.115)
    # ---- the gates and what hangs on the front: the cables on their insulators, the meter, a drain
    if not LOD['box']:
        gate(M, 0.12, 1.42, 3.05, 0.11, 1); gate(M, 9.62, 10.9, 3.05, 0.11, -1)
    S += [(0.1, 1.45, -0.18, 0, 3.0), (9.6, 10.9, -0.18, 0, 3.0)]
    if not LOD['far']:
        for z, sag, r in ((4.66, 0.05, 0.011), (4.72, 0.09, 0.008)):
            pts = [(0.35 + k * 1.02, z - (sag * (k % 2))) for k in range(11)]
            P.tube(I, [FT(u, 0.05 + 0.02 * (k % 2), zz) for k, (u, zz) in enumerate(pts)], r, 'cable', sides=4)
        P.tube(I, [FT(0.35, 0.05, 4.66), FT(0.33, 0.06, 5.0), FT(0.2, 0.05, ROOF)], 0.011, 'cable', sides=4)
        box(I, FT, 10.42, 10.72, 0, 0.13, 3.5, 3.95, 'meter'); P.tube(I, [FT(10.57, 0.06, 3.95), FT(10.57, 0.06, 4.7)], 0.014, 'cable', sides=5)
        box(I, FT, 10.35, 10.85, 0, 0.06, 4.62, 4.68, 'iron')
        for u in (10.42, 10.6, 10.78):
            lathe(I, Frame(FT(u, 0.09, 4.66), FT.X, FT.N), [(0.03, 0), (0.035, 0.04), (0.02, 0.06), (0.03, 0.09), (0, 0.1)], 8, 'enamel_w')
    if not LOD['box']:                     # the blue tank on the roof
        lathe(I, Frame((8.8, 7.2, CEIL + 0.45), (1, 0, 0), (0, 1, 0)), [(0.62, 0), (0.66, 0.25), (0.62, 0.5), (0.66, 0.75), (0.62, 1.0), (0.5, 1.12), (0.2, 1.18), (0.2, 1.26), (0, 1.27)], 16, 'tank')
    # ---- the solids of the walls
    S += [(0, DR[0], 0, T, None), (DR[1], W, 0, T, None), (0, T, T, D - T, None), (W - T, W, T, D - T, None), (0, W, D - T, D, None)]
    # ---- the floor: old cement tiles laid square (textures20.py floor())
    if LOD['far']:
        P.quad(G, F0, 0, W, 0, D, 'floor'); return
    P.quad(G, F0, T, W - T, T, D - T, 'floor')
    P2 = M['tiles']
    P.quad(P2, F0, DR[0], DR[1], 0.0, T, 'step', w=0.014)


# ------------------------------------------------------------------ things
def carton(M, F, u, w, z, wd, dp, ht, k, back=False):
    pbox(M['print'], F, u, u + wd, w, w + dp, z, z + ht, f'box{k % LABELS}', back=back)


def row_of_cartons(M, F, u0, u1, w0, w1, z, top, rnd, kinds=None, full=1):
    """A shelf filled with cartridge cartons in stacks, a gap here and there."""
    if LOD['far']:
        box(M['wood'], F, u0 + 0.03, u1 - 0.05, w0, w1 - 0.05, z, z + (top - z) * 0.62, rnd.choice(('kraft', 'crate'))); return
    u = u0 + 0.02
    while u < u1 - 0.12:
        k = rnd.choice(kinds) if kinds else rnd.randrange(LABELS)
        wd, ht = rnd.choice(((0.15, 0.085), (0.18, 0.11), (0.13, 0.075), (0.21, 0.12)))
        if u + wd > u1 - 0.01:
            wd, ht = 0.12, 0.075
            if u + wd > u1 - 0.005:
                break
        if rnd.random() < 0.05:
            u += wd * 0.6; continue
        n = max(1, min(rnd.randint(full, 6), int((top - z - 0.02) / ht)))
        for i in range(n):
            q = rnd.uniform(-0.006, 0.006)
            carton(M, F, u + q, w0 + 0.03, z + i * ht, wd, (w1 - w0) - 0.06 + rnd.uniform(-0.03, 0.02), ht - 0.002, k)
        u += wd + rnd.uniform(0.004, 0.02)


def cartridge(mb, x, y, z, h, r, lead=True):
    F = Frame((x, y, z), (1, 0, 0), (0, 1, 0))
    lathe(mb, F, [(r * 1.08, 0), (r * 1.08, h * 0.05), (r, h * 0.07), (r, h * 0.62), (r * 0.7, h * 0.7), (r * 0.7, h * 0.76)], 7, 'brass', cap=False)
    lathe(mb, F, [(r * 0.68, h * 0.76), (r * 0.55, h * 0.9), (0, h)], 7, 'copper2' if lead else 'brass', cap=False)


def can(M, x, y, z, r, h, mat, spout=False):
    F = Frame((x, y, z), (1, 0, 0), (0, 1, 0))
    prof = [(r, 0), (r, h * 0.78), (r * 0.35, h * 0.88), (r * 0.3, h * 0.96)]
    lathe(M['iron'], F, prof, 9, mat, cap=False); lathe(M['iron'], F, [(r * 0.34, h * 0.94), (r * 0.34, h)], 7, 'steel')
    lathe(M['iron'], F, [(r * 1.01, h * 0.22), (r * 1.01, h * 0.5)], 9, 'paperw', cap=False)
    if spout:
        beam3(M['iron'], (x, y, z + h), (x + r, y, z + h * 1.35), 0.006, 0.006, 'steel')


def framed(M, F, u, z, wd, ht, name, mat='frame', tilt=0.0):
    c, s = math.cos(tilt), math.sin(tilt)
    Q = Frame(F(u, 0, z), F.X * c + F.Z * s, F.N, F.Z * c - F.X * s)
    if mat:
        box(M['wood'], Q, -wd / 2 - 0.03, wd / 2 + 0.03, 0.002, 0.024, -ht / 2 - 0.03, ht / 2 + 0.03, mat)
        for a, b, c_, d in ((-1, 1, 1, 1), (-1, 1, -1, -1)):
            box(M['wood'], Q, -wd / 2 - 0.03, wd / 2 + 0.03, 0.024, 0.036, (ht / 2 if c_ > 0 else -ht / 2 - 0.03), (ht / 2 + 0.03 if c_ > 0 else -ht / 2), mat)
        for a in (-wd / 2 - 0.03, wd / 2):
            box(M['wood'], Q, a, a + 0.03, 0.024, 0.036, -ht / 2, ht / 2, mat)
    M['print'].printed(Q, -wd / 2, wd / 2, -ht / 2, ht / 2, name, w=0.026 if mat else 0.004)


def holster(M, F, u, z, s=1.0, col='leather'):
    """A belt holster: the pouch narrowing to its toe, its lip cut away for the trigger, the loop behind, a strap over it."""
    C, Q = M['cloth'], F.sub(u, 0.036, z)
    GN.loft(C, Q, [(-0.006 * s, 0.0, 0.052 * s, 0.021), (-0.004 * s, -0.045 * s, 0.058 * s, 0.023), (0.002 * s, -0.09 * s, 0.054 * s, 0.022), (0.004 * s, -0.13 * s, 0.038 * s, 0.018), (0.002 * s, -0.2 * s, 0.027 * s, 0.015), (0.0, -0.262 * s, 0.022 * s, 0.013), (0.0, -0.27 * s, 0.012 * s, 0.008)], col, 14, sq=2.5)
    prism(C, Q, [(a * s, b * s) for a, b in ((-0.052, -0.12), (0.05, -0.1), (0.055, 0.0), (0.03, 0.055), (-0.045, 0.06), (-0.056, 0.0))], -0.032, -0.024, col)
    strap(C, smooth([Q(-0.058 * s, 0.0, -0.012), Q(-0.04 * s, 0.027, -0.006), Q(0.0, 0.03, 0.0), Q(0.045 * s, 0.024, 0.004), Q(0.055 * s, -0.004, 0.006)], 3), (0, 0, 1), 0.02, 0.004, 'leather_d')
    lathe(M['iron'], Frame(Q(0.0, 0.031, 0.0), Q.X, Q.Z, Q.N), [(0.007, 0), (0.006, 0.004), (0, 0.006)], 8, 'brass')
    P.tube(M['iron'], [F(u, 0.0, z + 0.075), F(u, 0.022, z + 0.072), F(u, 0.03, z + 0.045)], 0.003, 'steel', sides=4)


def hook(M, F, u, z):
    P.tube(M['iron'], [F(u, 0.0, z), F(u, 0.05, z - 0.004), F(u, 0.055, z + 0.014)], 0.0028, 'steel', sides=4, caps=False)


def pegboard(M, F, u0, u1, z0, z1):
    M['print'].printed(F, u0, u1, z0, z1, 'peg', w=0.028)
    for a, b, c, d in ((u0 - 0.035, u1 + 0.035, z0 - 0.035, z0), (u0 - 0.035, u1 + 0.035, z1, z1 + 0.035), (u0 - 0.035, u0, z0, z1), (u1, u1 + 0.035, z0, z1)):
        box(M['wood'], F, a, b, 0, 0.042, c, d, 'pegframe')


def crate(M, F, u0, u1, w0, w1, z0, z1, name):
    x, y, wd, ht = ATLAS[name]
    pbox(M['print'], F, u0, u1, w0, w1, z0, z1, name, rect=(x + 60, y + ht // 2 - 14, 40, 28), back=True)
    if not LOD['far']:
        for a in (u0, u1 - 0.035):
            box(M['wood'], F, a, a + 0.035, w1, w1 + 0.012, z0, z1, 'crate')


# ------------------------------------------------------------------ the shop windows
def display_left(M, rnd, S):
    """The left window, as the street sees it: long guns across a pegboard, two revolvers, a hunting waistcoat, cartons on the shelf."""
    WD, I = M['wood'], M['iron']
    a, b, yb = LW[0] - 0.1, LW[1] + 0.1, 1.12
    S.append((a, b, T, yb + 0.05, 3.1))
    box(WD, UP, a, b, T, yb, SILL - 0.08, SILL - 0.02, 'shelf')
    if LOD['far']:
        bx(WD, a, b, yb, yb + 0.03, 0, HEAD, 'pegplain'); box(WD, UP, a + 0.1, b - 0.1, T + 0.05, yb - 0.1, SILL, SILL + 0.15, 'kraft'); return
    bx(WD, a, b, yb, yb + 0.03, 0, HEAD + 0.05, 'back')
    # its back, to the room: three tall panels in a frame, with a cornice, and the hunting season's bill pinned to the middle one
    yf, w3 = yb + 0.03, (b - a) / 3
    for k in range(4):
        x = a + k * w3; bx(WD, max(a, x - 0.05), min(b, x + 0.05), yf, yf + 0.022, 0.0, HEAD + 0.05, 'shelf')
    for z0, z1 in ((0.0, 0.16), (1.02, 1.12), (HEAD - 0.07, HEAD + 0.05)):
        for k in range(3):
            bx(WD, a + k * w3 + 0.05, a + (k + 1) * w3 - 0.05, yf, yf + 0.02, z0, z1, 'shelf')
    bx(WD, a - 0.03, b + 0.03, yf - 0.02, yf + 0.06, HEAD + 0.05, HEAD + 0.1, 'shelf')
    M['print'].printed(Frame(((a + b) / 2, yf + 0.004, 0), (-1, 0, 0), (0, 1, 0)), -0.19, 0.19, 1.45, 2.0, 'notice')
    for x in (a, b - 0.05):
        bx(WD, x, x + 0.05, T, yb + 0.03, 0, HEAD + 0.05, 'back')
    B = Frame((0, yb, 0), (1, 0, 0), (0, -1, 0))
    k = (HEAD - SILL) / 1.225
    x, y, wd, ht = ATLAS['peg']
    M['print'].printed(B, a + 0.05, b - 0.05, 1.0, HEAD, 'peg', w=0.004, rect=(x, y, wd - 20, ht))
    for z, name, u, fl in ((2.72, 'kar98k', 2.2, 0), (2.42, 'shotgun', 2.28, 0), (2.14, 'remington', 2.16, 0), (1.86, 'shotgun', 2.28, 0), (1.6, 'kar98k', 2.2, 0)):
        F = B.sub(u, 0.05, z)
        if name == 'shotgun':
            GN.shotgun(M['guns'], F, s=1.1)
        else:
            GN.put(M['guns'], F, name, 1300, s=1.1)
        for q in (-0.12, 0.42):
            hook(M, B, u + q, z - 0.03)
    GN.revolver(M['guns'], B.sub(2.2, 0.045, 1.33), 'bluing', 'grip', 11, s=1.35); GN.revolver(M['guns'], B.sub(2.7, 0.045, 1.33), 'nickel', 'grip', 15, s=1.35)
    # the waistcoat on its hanger
    V0 = B.sub(3.42, 0.09, 1.35)
    pts, fs = [], []; q_ = 28
    ol = [(0.0, .205, .085), (.05, .21, .088), (.18, .205, .085), (.34, .195, .078), (.46, .2, .08), (.56, .205, .08), (.62, .17, .076), (.7, .148, .07), (.78, .145, .062), (.84, .13, .05), (.875, .085, .034), (.885, .06, .024)]
    for z, h, d_ in ol:
        for q in range(q_):
            t = 2 * math.pi * q / q_; fold = 1 + 0.045 * math.sin(q * 1.9 + z * 4) * (1 - z) + 0.03 * math.sin(q * 3.1 - z * 7)
            pts.append(V0(-h * math.cos(t) * (1 + 0.02 * math.sin(z * 9)), d_ * math.sin(t) * fold, z - 0.02 * math.sin(t * 3 + z)))
    for i in range(len(ol) - 1):
        for q in range(q_):
            fs.append((i * q_ + q, i * q_ + (q + 1) % q_, (i + 1) * q_ + (q + 1) % q_, (i + 1) * q_ + q))
    C = M['cloth']; C.add(pts, fs, 'vest')
    prism(C, V0, [(-0.052, 0.885), (0.0, 0.52), (0.052, 0.885)][::-1], 0.03, 0.0885, 'shadow_c')                      # its open neck, the seam and the buttons
    box(C, V0, -0.004, 0.004, 0.084, 0.093, 0.0, 0.53, 'vest_d')
    for k in range(5):
        lathe(I, Frame(V0(0.016, 0.092, 0.06 + k * 0.11), V0.X, V0.Z, V0.N), [(0.008, 0), (0.007, 0.004), (0, 0.005)], 8, 'brass')
    for u in (-0.15, 0.045):
        for z, hh in ((0.05, 0.15), (0.34, 0.12)):
            box(C, V0, u, u + 0.105, 0.05, 0.096, z, z + hh, 'vest'); box(C, V0, u - 0.004, u + 0.109, 0.05, 0.101, z + hh - 0.04, z + hh + 0.004, 'vest_d')
            for g in range(4 if z > 0.3 else 0):                                                                       # (shells in the loops over the pocket)
                lathe(I, V0.sub(u + 0.018 + g * 0.024, 0.104, z + hh + 0.002), [(0.0095, -0.02), (0.0095, 0.012)], 7, 'shell_r'); lathe(I, V0.sub(u + 0.018 + g * 0.024, 0.104, z + hh + 0.002), [(0.0101, -0.034), (0.0101, -0.02)], 7, 'brass')
    P.tube(I, [V0(-0.17, 0.02, 0.88), V0(0, 0.02, 0.98), V0(0.17, 0.02, 0.88)], 0.005, 'steel', sides=4); P.tube(I, [V0(0, 0.02, 0.98), V0(0.0, 0.0, 1.12)], 0.003, 'steel', sides=4)
    # the goods along the shelf, two deep
    F = Frame((0, 0.98, SILL - 0.02), (1, 0, 0), (0, -1, 0))
    u = a + 0.12
    while u < b - 0.3:
        w, h = rnd.choice(((0.2, 0.12), (0.17, 0.1), (0.24, 0.14)))
        if rnd.random() < 0.75:
            for i in range(rnd.randint(1, 2)):
                carton(M, F, u, 0.05 + 0.02 * i, i * h, w, 0.16, h - 0.002, rnd.randrange(LABELS))
        u += w + rnd.uniform(0.03, 0.12)
    for k in range(9):
        cartridge(I, a + 0.2 + k * 0.05, 0.6, SILL - 0.02, 0.075, 0.009)
    GN.put(M['guns'], lying((2.55, 0.6, SILL + 0.005), 0.15), 'beretta', 800, s=1.2); GN.put(M['guns'], lying((3.0, 0.6, SILL + 0.005), -0.1), 'mauser', 900, s=1.2)
    tube_light(M, a + 0.35, b - 0.35, T + 0.22, HEAD - 0.12)


def tube_light(M, x0, x1, y, z):
    """A fluorescent tube in its batten."""
    bx(M['iron'], x0, x1, y - 0.04, y + 0.04, z + 0.03, z + 0.08, 'enamel_w')
    F = Frame((x0 + 0.05, y, z), (0, 1, 0), (0, 0, 1), (1, 0, 0))
    lathe(M['glass'], F, [(0.018, 0), (0.018, x1 - x0 - 0.1)], 8, 'lampglass')
    INDOOR.append(((x0 + x1) / 2, y + 0.1, z - 0.06, 0.55))


def display_right(M, rnd, S):
    """The right window: a low shelf with rifles standing on it and the light of the street coming past them, the louvred shutters of the second picture folded in."""
    WD, I = M['wood'], M['iron']
    a, b = RW[0] - 0.05, RW[1] + 0.05
    S.append((a, b, T, 1.02, 1.0))
    bx(WD, a, b, T, 1.0, SILL - 0.07, SILL - 0.02, 'mahog'); bx(WD, a, b, 0.96, 1.0, 0.0, SILL - 0.07, 'mahog')
    F = Frame((0, T, 0), (1, 0, 0), (0, 1, 0))
    for hu, sg in ((RW[0], 1), (RW[1], -1)):
        persiana(WD, F, hu - 0.0 * sg, SILL + 0.02, 0.9, HEAD - SILL - 0.05, sg, math.radians(97), 'shut')
    if LOD['far']:
        return
    # a rail with rifles leaning on it, well apart
    P.tube(I, [(a + 0.1, 0.86, 1.62), (b - 0.1, 0.86, 1.62)], 0.012, 'brass', sides=6)
    for x in (a + 0.12, b - 0.12):
        P.tube(I, [(x, 0.86, SILL - 0.02), (x, 0.86, 1.62)], 0.012, 'brass', sides=6)
    for k, x in enumerate((7.72, 8.05, 8.72, 9.02)):
        Fu = Frame((x, 0.8, SILL + 0.41), (0, 0.09, 1), (0, -1, 0.09), (1 if k % 2 else -1, 0, 0))
        GN.shotgun(M['guns'], Fu) if k in (1, 3) else GN.put(M['guns'], Fu, 'kar98k' if k == 0 else 'remington', 1100)
    G = Frame((0, 0.76, SILL - 0.02), (1, 0, 0), (0, -1, 0))
    for u, w, h, n in ((7.5, 0.18, 0.11, 2), (8.22, 0.2, 0.12, 1), (8.44, 0.17, 0.1, 2), (9.04, 0.18, 0.11, 1)):
        for i in range(n):
            carton(M, G, u, 0.0, i * h, w, 0.15, h - 0.002, rnd.randrange(LABELS), back=True)
    M['print'].printed(Frame((0, T - 0.3, 0), (1, 0, 0), (0, -1, 0)), 8.05, 8.55, 1.92, 2.17, 'open', w=0.0)
    M['print'].printed(Frame((0, T - 0.297, 0), (-1, 0, 0), (0, 1, 0)), -8.55, -8.05, 1.92, 2.17, 'open', w=0.0)
    tube_light(M, a + 0.4, b - 0.4, T + 0.2, HEAD - 0.12)


# ------------------------------------------------------------------ inside
def counter(M, rnd, S):
    """The long glass counter, mahogany to the knee and glass above, pistols and shells on cream felt inside it, the gunsmith's mat on top."""
    WD, I, GL, PR, GU = M['wood'], M['iron'], M['glass'], M['print'], M['guns']
    x0, x1, y0, y1, zb, zt = CX0, CX1, CY0, CY1, 0.58, 1.0
    S.append((x0 - 0.03, x1 + 0.02, 1.0, y1, 1.02))
    if LOD['far']:
        bx(WD, x0, x1, y0, y1, 0, zb, 'mahog'); bx(WD, x0, x1, y0, y1, zt - 0.04, zt, 'mahog'); bx(WD, x0 + 0.05, x1 - 0.05, y0, y1, zb, zt - 0.04, 'felt'); return
    bx(WD, x0 + 0.03, x1, y0, y1, 0.0, zb, 'mahog'); bx(WD, x0 - 0.01, x1 + 0.01, y0 - 0.0, y1 + 0.01, zb - 0.05, zb + 0.01, 'mahog'); bx(WD, x0 - 0.01, x1, y0, y1 + 0.02, 0, 0.13, 'mahog')
    FF = Frame((x0 + 0.03, y1, 0), (0, -1, 0), (-1, 0, 0))             # its front, towards the customers
    n = 4; L = (y1 - y0) / n
    for k in range(n):
        a, b = k * L, (k + 1) * L
        for q in range(2):                                             # raised panels
            u0, u1 = a + 0.09 + q * (L - 0.12) / 2, a + 0.03 + (q + 1) * (L - 0.12) / 2
            box(WD, FF, u0, u1, 0, 0.012, 0.19, 0.5, 'mahog_l'); box(WD, FF, u0 + 0.04, u1 - 0.04, 0.012, 0.022, 0.23, 0.46, 'mahog')
    E = Frame((x0, y1, 0), (1, 0, 0), (0, 1, 0))
    box(WD, E, 0.08, x1 - x0 - 0.08, 0, 0.014, 0.19, 0.5, 'mahog_l'); box(WD, E, 0.12, x1 - x0 - 0.12, 0.014, 0.024, 0.23, 0.46, 'mahog')
    # the glass case: posts, rails, panes, felt
    for k in range(n + 1):
        y = y0 + (y1 - y0) * k / n
        for x in (x0, x1 - 0.035):
            bx(WD, x, x + 0.035, min(y1 - 0.035, max(y0, y - 0.018)), min(y1, max(y0 + 0.035, y + 0.018)), zb, zt - 0.03, 'mahog')
    for a, b, c, d in ((x0 - 0.02, x0 + 0.045, y0, y1 + 0.02), (x1 - 0.045, x1 + 0.02, y0, y1 + 0.02), (x0 + 0.045, x1 - 0.045, y1 - 0.045, y1 + 0.02), (x0 + 0.045, x1 - 0.045, y0, y0 + 0.045)):
        bx(WD, a, b, c, d, zt - 0.04, zt, 'mahog')
    for k in range(1, n):
        y = y0 + (y1 - y0) * k / n; bx(WD, x0 + 0.045, x1 - 0.045, y - 0.022, y + 0.022, zt - 0.035, zt - 0.001, 'mahog')
    P.quad(GL, F0, x0 + 0.04, x1 - 0.04, y0 + 0.04, y1 - 0.04, 'pane', w=zt - 0.004)
    P.quad(GL, Frame((x0 + 0.016, y1, 0), (0, -1, 0), (-1, 0, 0)), 0.03, y1 - y0 - 0.03, zb, zt - 0.03, 'pane')
    P.quad(GL, Frame((x0, y1 - 0.016, 0), (1, 0, 0), (0, 1, 0)), 0.03, x1 - x0 - 0.03, zb, zt - 0.03, 'pane')
    P.quad(WD, F0, x0 + 0.02, x1 - 0.02, y0 + 0.02, y1 - 0.02, 'felt', w=zb + 0.014)
    bx(WD, x1 - 0.03, x1 - 0.015, y0, y1, zb, zt - 0.03, 'mahog_l')
    # in it: pistols in two rows, a long gun, shells, knives, cartons
    z = zb + 0.03
    ang = math.pi / 2
    for k in range(9):
        y = 1.62 + k * 0.3
        f = lying((x0 + 0.5, y, z + 0.008), rnd.uniform(-0.12, 0.12) + ang * 1.0)
        [lambda: GN.put(GU, f, 'beretta', 800, s=1.15), lambda: GN.revolver(GU, f, 'bluing', 'grip', 9, s=1.15), lambda: GN.put(GU, f, 'mauser', 900, s=1.15), lambda: GN.revolver(GU, f, 'nickel', 'grip', 12, s=1.15)][k % 4]()
    GN.shotgun(GU, lying((x0 + 0.42, 5.02, z + 0.018), ang)); GN.put(GU, lying((x0 + 0.62, 4.9, z + 0.02), ang), 'tommy', 1700)
    for k in range(13):                                                # shot shells in a row along the front, as in the picture
        y = 6.32 - k * 0.075
        q = Frame((x0 + 0.13, y, z + 0.006), (0, 1, 0), (0, 0, 1), (1, 0, 0))
        lathe(I, q, [(0.0105, 0), (0.0105, 0.018)], 7, 'brass'); lathe(I, q, [(0.01, 0.018), (0.01, 0.068)], 7, ('shell_r', 'shell_g', 'kraft')[(k // 4) % 3])
    for k in range(14):
        y = 5.2 - k * 0.062
        lathe(I, Frame((x0 + 0.12, y, z + 0.004), (0, 1, 0), (0, 0, 1), (1, 0, 0)), [(0.007, 0), (0.007, 0.05), (0.0045, 0.056), (0.004, 0.066), (0, 0.078)], 6, 'brass')
    for k in range(5):                                                 # folding and sheath knives
        y = 4.1 - k * 0.13
        box(I, lying((x0 + 0.1, y, z), 0.1), 0, 0.12, 0, 0.006, -0.012, 0.01, 'steel_l'); box(WD, lying((x0 + 0.1, y, z), 0.1), -0.03 + 0.12, 0.21, 0, 0.014, -0.013, 0.012, 'grip')
    for k in range(5):
        F = Frame((x0 + 0.08, 3.1 - k * 0.27, z - 0.01), (0, -1, 0), (-1, 0, 0))
        carton(M, F, 0, -0.14, 0, 0.17, 0.12, 0.07, k * 3 + 1)
    # ---- on it
    zt += 0.004
    m = Frame((x0 + 0.42, 4.55, zt), (0, -1, 0), (0, 0, 1), (1, 0, 0))
    box(M['cloth'], m, -0.52, 0.52, -0.002, 0.006, -0.3, 0.3, 'mat'); PR.printed(m, -0.52, 0.52, -0.3, 0.3, 'mat', w=0.008)
    GN.revolver(GU, lying((x0 + 0.4, 4.42, zt + 0.03), 2.0), 'bluing', 'grip', 15)      # the revolver he has in hand
    GN.put(GU, lying((x0 + 0.3, 4.78, zt + 0.022), 1.4), 'beretta', 1400)
    cyl(I, (x0 + 0.62, zt + 0.012), 0.008, 4.62, 4.74, 'steel', 6, axis='y'); cyl(I, (x0 + 0.55, zt + 0.012), 0.005, 4.2, 4.36, 'steel', 6, axis='y')
    for k in range(6):
        cartridge(I, x0 + 0.2 + 0.03 * (k % 3), 4.16 + 0.035 * (k // 3), zt + 0.008, 0.034, 0.0055)
    box(M['cloth'], lying((x0 + 0.36, 3.55, zt), 0.3), 0, 0.26, 0, 0.018, 0, 0.17, 'rag')
    pbox(PR, Frame((x0 + 0.55, 3.2, zt), (0, -1, 0), (-1, 0, 0)), 0, 0.15, 0, 0.1, 0, 0.05, 'box0', back=True)
    PR.printed(lying((x0 + 0.42, 5.75, zt + 0.003), math.pi / 2 + 0.3), -0.2, 0.2, -0.27, 0.27, 'paper')
    # the till: a brass-trimmed cash register
    R = Frame((x0 + 0.44, 2.35, zt), (0, 1, 0), (1, 0, 0))             # (its keys towards the gunsmith)
    prism(I, Frame(R.o, R.N, R.X), [(-0.2, 0), (0.24, 0), (0.24, 0.1), (0.1, 0.24), (-0.02, 0.4), (-0.17, 0.4), (-0.2, 0.3)], -0.2, 0.2, 'till')
    box(I, R, -0.22, 0.22, -0.22, 0.26, 0, 0.03, 'brass'); box(I, R, -0.21, 0.21, -0.19, -0.02, 0.4, 0.415, 'brass')
    box(I, R, -0.15, 0.15, -0.215, -0.2, 0.27, 0.36, 'paperw'); box(I, R, -0.17, 0.17, -0.21, -0.198, 0.25, 0.38, 'brass')
    for r in range(4):
        for k in range(6):
            lathe(I, R.sub(-0.13 + k * 0.052, 0.09 + r * 0.035, 0.235 - r * 0.036), [(0.004, 0), (0.004, 0.025), (0.012, 0.026), (0.012, 0.032)], 6, 'enamel_w')
    telephone(I, x0 + 0.42, 1.55, zt, math.pi / 2 + 0.2)
    # a tray of small parts by the window end
    bx(WD, x0 + 0.1, x0 + 0.5, 2.78, 3.0, zt, zt + 0.08, 'crate')


def gun_wall(M, rnd, S):
    """The wall behind the counter: the three pegboards, the painted sign, the photographs, the flags, the shelf of cartridges under them."""
    WD, I, PR, GU = M['wood'], M['iron'], M['print'], M['guns']
    u = lambda y: D - y                                              # (along the wall as one looks at it, from the back of the shop to the street)
    zs, far = (0.06, 0.5, 1.0), LOD['far']
    y0, y1, dp = 0.95, 7.9, 0.42
    S.append((W - T - dp, W - T, y0, y1, 1.02))
    # the shelf
    for z in zs:
        box(WD, IR, u(y1), u(y0), 0, dp, z - 0.03, z, 'shelf')
    for k in range(6):
        a = u(y1) + (y1 - y0) * k / 5
        a = min(max(a - 0.02, u(y1)), u(y0) - 0.04); box(WD, IR, a, a + 0.04, 0, dp, 0, 0.97, 'shelf')
    box(WD, IR, u(y1), u(y0), 0, 0.02, 0, 1.0, 'shelf')
    bay = (y1 - y0) / 5
    for k in range(5):
        a = u(y1) + bay * k
        if k in (0, 2):
            if k == 0:
                crate(M, IR, a + 0.08, a + 0.72, 0.04, 0.37, zs[0], zs[0] + 0.36, 'crate3')
                for q in range(2):
                    box(I, IR, a + 0.8 + q * 0.24, a + 1.0 + q * 0.24, 0.05, 0.36, zs[0], zs[0] + 0.32, ('case_b', 'case_g')[q])
                    if not far:
                        box(I, IR, a + 0.86 + q * 0.24, a + 0.94 + q * 0.24, 0.36, 0.385, zs[0] + 0.24, zs[0] + 0.27, 'brass')
            else:
                crate(M, IR, a + 0.12, a + 0.95, 0.04, 0.38, zs[0], zs[0] + 0.38, 'crate2')
        else:
            row_of_cartons(M, IR, a + 0.05, a + bay - 0.05, 0.03, dp - 0.04, zs[0], zs[1] - 0.04, rnd, (8, 14, 12, 7))
        row_of_cartons(M, IR, a + 0.05, a + bay - 0.05, 0.03, dp - 0.04, zs[1], zs[2] - 0.05, rnd)
    # what stands on it
    crate(M, IR, u(7.85), u(7.3), 0.03, 0.36, 1.0, 1.27, 'crate1')
    if not far:
        box(I, IR, u(7.2), u(6.8), 0.05, 0.3, 1.0, 1.16, 'case_g'); box(I, IR, u(7.21), u(6.79), 0.04, 0.31, 1.12, 1.18, 'case_g')
        for q, (y, m, h) in enumerate(((6.62, 'enamel_g', 0.2), (6.5, 'can_y', 0.22), (6.38, 'can_b', 0.18), (6.27, 'paint_r', 0.16))):
            can(M, W - T - 0.2, y, 1.0, 0.045, h, m, spout=q == 0)
        bx(WD, W - T - 0.33, W - T - 0.08, 5.55, 6.0, 1.0, 1.13, 'crate')
        for k in range(5):
            beam3(I, (W - T - 0.2, 5.62 + k * 0.08, 1.1), (W - T - 0.2 + rnd.uniform(-0.05, 0.05), 5.6 + k * 0.085, 1.27), 0.012, 0.012, 'steel' if k % 2 else 'brass')
        for k in range(7):                                           # the big cartridges for show, by height
            cartridge(I, W - T - 0.16, 5.4 - k * 0.075, 1.0, (0.24, 0.17, 0.12, 0.3, 0.13, 0.1, 0.15)[k], (0.022, 0.016, 0.012, 0.028, 0.013, 0.01, 0.015)[k])
        for r in range(3):
            for k in range(13):
                cartridge(I, W - T - 0.1 - r * 0.06, 4.78 - k * 0.05, 1.0, 0.085, 0.0105)
        F = IR.sub(0, 0, 1.0)
        yy = 4.0
        for k in range(9):
            wd = 0.16 + 0.03 * (k % 3)
            for i in range(1 + (k * 7) % 3):
                carton(M, F, u(yy), 0.06, i * 0.09, wd, 0.24, 0.088, k * 5 + 2)
            yy -= wd + 0.05
        can(M, W - T - 0.18, 2.05, 1.0, 0.05, 0.2, 'enamel_g'); can(M, W - T - 0.2, 1.92, 1.0, 0.045, 0.17, 'can_y')
        bx(I, W - T - 0.34, W - T - 0.1, 1.2, 1.62, 1.0, 1.26, 'radio'); bx(I, W - T - 0.348, W - T - 0.34, 1.38, 1.6, 1.04, 1.22, 'cloth_y'); bx(I, W - T - 0.35, W - T - 0.34, 1.22, 1.35, 1.14, 1.21, 'paperw')
    # ---- the pegboards
    zl, zh = 1.76, 2.98
    boards = ((6.32, 7.88), (4.26, 6.02), (2.2, 3.96))
    if far:
        for a, b in boards:
            box(WD, IR, u(b), u(a), 0, 0.03, zl, zh, 'pegplain')
        for a, b in boards[1:]:
            for z in (2.72, 2.37, 2.02):
                GN.shotgun(GU, IR.sub(u(b) + 0.69, 0.05, z), far=True, s=1.12)
        for r in range(3):
            for k in range(3):
                GN.revolver(GU, IR.sub(u(7.88) + 0.25 + k * 0.5, 0.045, 2.79 - r * 0.385), far=True, s=1.35)
        PR.printed(IR, u(5.92), u(4.36), 3.2, 3.98, 'sign_in', w=0.03); return
    for a, b in boards:
        pegboard(M, IR, u(b), u(a), zl, zh)
    B = lambda k, a, z: IR.sub(u(boards[k][1]) + a, 0.055, z)
    for r in range(3):                                               # nine handguns: three rows of three, as in the picture
        for k in range(3):
            u0, z = 0.25 + k * 0.5, 2.81 - r * 0.385
            f, q = B(0, u0, z), r * 3 + k
            if k == 0:
                GN.revolver(GU, f, 'nickel' if r < 2 else 'bluing', 'grip', 12 + 2 * (r == 0), s=1.35)
            elif q == 1:
                GN.put(GU, B(0, u0 - 0.06, z), 'mauser', 1300, s=1.25)
            elif q == 4:
                GN.revolver(GU, B(0, u0 - 0.02, z), 'bluing', 'grip', 16, s=1.35)
            else:
                GN.put(GU, f, 'beretta', 1200, s=1.42)
            for d_ in (-0.01, 0.1):
                hook(M, IR, u(boards[0][1]) + u0 + d_, z - 0.016)
    for k, (z, kind) in enumerate(((2.74, 0), (2.36, 1), (1.98, 0))):
        f = B(1, 0.69, z)
        GN.shotgun(GU, f, barrel=76, s=1.14) if kind == 0 else GN.put(GU, f, 'remington', 1900, s=1.18)
        for d_ in (-0.26, 0.56):
            hook(M, IR, u(boards[1][1]) + 0.69 + d_, z - 0.05)
    for k, (z, name) in enumerate(((2.72, 'kar98k'), (2.34, 'ak47'), (1.98, 'kar98k'))):
        GN.put(GU, B(2, 0.7 if name == 'kar98k' else 0.62, z), name, 2000 if name == 'kar98k' else 1700, s=1.14 if name == 'kar98k' else 1.2)
        for d_ in (-0.18, 0.4):
            hook(M, IR, u(boards[2][1]) + 0.7 + d_, z - 0.05)
    # hanging under them: bags of small things, holsters, the prices, rods and slings
    for k, y in enumerate((7.72, 7.42, 7.05)):
        q = IR.sub(u(y), 0.02, 1.68)
        box(M['cloth'], q, -0.075, 0.075, 0, 0.022, -0.27, 0, ('bag', 'bag_r', 'bag')[k]); box(I, q, -0.075, 0.075, -0.001, 0.024, -0.035, 0.0, ('paperw', 'paint_r', 'can_y')[k])
    for k, y in enumerate((6.72, 6.4, 6.08)):
        holster(M, IR, u(y), 1.64, 1.05, ('leather', 'leather', 'leather_d')[k])
    framed(M, IR, u(5.15), 1.5, 0.52, 0.36, 'chalk1', None)
    box(WD, IR, u(5.42), u(4.88), 0, 0.012, 1.31, 1.69, 'frame'); PR.printed(IR, u(5.41), u(4.89), 1.32, 1.68, 'chalk1', w=0.016)
    for k in range(4):
        y = 4.55 - k * 0.14
        P.tube(I, [IR(u(y), 0.03, 1.7), IR(u(y), 0.035, 1.7 - 0.3 - 0.05 * (k % 2))], 0.0045, 'brass' if k % 2 else 'steel', sides=5); lathe(WD, IR.sub(u(y), 0.03, 1.62), [(0.012, 0), (0.014, 0.05), (0.008, 0.09)], 6, 'grip')
    for yy, a_, b_, m_ in ((3.95, 0.075, 0.21, 'leather'), (3.68, 0.065, 0.18, 'leather_d')):                          # slings, coiled on their nails
        for q in range(3):
            strap(M['cloth'], [IR(u(yy) + (a_ - q * 0.007) * math.sin(t), 0.018 + q * 0.007, 1.7 - b_ + (b_ - q * 0.006) * math.cos(t)) for t in [2 * math.pi * k / 24 for k in range(24)]], IR.N, 0.03, 0.0035, m_, closed=True)
        lathe(I, Frame(IR(u(yy), 0, 1.7), IR.X, IR.Z, IR.N), [(0.004, 0), (0.004, 0.05), (0.008, 0.052)], 6, 'steel')
    for k in range(10):                                              # a cartridge belt
        t = k / 9; yy = 2.95 - t * 0.9; zz = 1.62 - 0.17 * math.sin(math.pi * t)
        box(WD, IR.sub(u(yy), 0.02, zz), -0.055, 0.055, 0, 0.012, -0.035, 0.035, 'leather'); lathe(I, IR.sub(u(yy), 0.04, zz - 0.045), [(0.011, 0), (0.011, 0.06), (0.006, 0.08)], 6, 'brass')
    # ---- over them
    box(WD, IR, u(5.93), u(4.35), 0, 0.028, 3.19, 3.99, 'frame'); PR.printed(IR, u(5.92), u(4.36), 3.2, 3.98, 'sign_in', w=0.03)
    framed(M, IR, u(7.4), 3.58, 0.86, 0.6, 'photo0', tilt=0.012); framed(M, IR, u(6.42), 3.42, 0.56, 0.39, 'photo1', tilt=-0.02)
    framed(M, IR, u(3.9), 3.42, 0.5, 0.35, 'photo2', tilt=0.015); framed(M, IR, u(3.0), 3.5, 0.72, 0.51, 'photo3', tilt=-0.01)
    PR.printed(IR, u(2.02), u(1.46), 2.02, 2.86, 'cuba', w=0.006)
    for y, sg in ((6.17, 1), (4.11, 1)):                            # the little flags on their sticks
        o = IR(u(y), 0.05, 2.86)
        beam3(WD, o, o + V((-0.13, sg * 0.05, 0.52)), 0.01, 0.01, 'grip')
        FG = Frame(o + V((-0.13, sg * 0.05, 0.5)), V((-0.25, -0.35, -0.9)), V((-0.9, 0.3, 0.1)), V((-0.1, 0.9, -0.35)))
        FG = Frame(o + V((-0.13, sg * 0.05, 0.5)), V((-0.12, -0.62, -0.78)), V((-0.99, 0.08, 0.1)), V((0.0, -0.78, 0.62)))
        flag(M['cloth'], FG, 0.0, 0.0, 0.4, 0.25, wave=0.035, n=10)
    # two rifles leaning in the corner by the window
    for k, y in enumerate((0.64, 0.8)):
        GN.shotgun(GU, Frame((W - T - 0.2 - 0.06 * k, y, 0.43), (0.1, 0, 1), (-1, 0, 0.1), (0, 1 if k else -1, 0)))


def back_wall(M, rnd, S):
    """The back of the shop: the tall dark shelves one sees from the street, the workshop's door behind the counter, the rack of long guns."""
    WD, I, PR, GU = M['wood'], M['iron'], M['print'], M['guns']
    a, b, dp, h = 3.95, 8.3, 0.38, 3.3
    S.append((a, b, D - T - dp, D - T, h))
    box(WD, IB, a, b, 0, 0.02, 0, h, 'shelf_d')
    zs = (0.08, 0.58, 1.02, 1.46, 1.9, 2.34, 2.8)
    for z in (*zs, h):
        box(WD, IB, a, b, 0, dp, z - 0.03, z, 'shelf_d')
    n = 4
    for k in range(n + 1):
        u = min(max(a + (b - a) * k / n - 0.02, a), b - 0.04); box(WD, IB, u, u + 0.04, 0, dp + 0.005, 0, h, 'shelf_d')
    bay = (b - a) / n
    for i, z in enumerate(zs):
        for k in range(n):
            u0, top = a + bay * k + 0.04, (zs + (h,))[i + 1] - 0.05
            if i == 0 and k in (0, 3):
                crate(M, IB, u0 + 0.05, u0 + 0.85, 0.03, dp - 0.03, z, z + 0.38, ('crate3', 'crate1')[k // 3]); continue
            if (i, k) in ((3, 1), (5, 2), (2, 3)) and not LOD['far']:
                for q in range(6):
                    can(M, u0 + 0.12 + q * 0.14, D - T - 0.2 - 0.05 * (q % 2), z, 0.05, 0.2 + 0.03 * (q % 3), ('enamel_g', 'can_y', 'can_b', 'paint_r')[(q + k) % 4])
                continue
            row_of_cartons(M, IB, u0, a + bay * (k + 1) - 0.02, 0.02, dp - 0.04, z, top, rnd, full=2)
    crate(M, IB, 4.2, 4.9, 0.02, 0.36, h, h + 0.34, 'crate2'); crate(M, IB, 5.1, 5.7, 0.02, 0.36, h, h + 0.3, 'crate1')
    # the door to the workshop
    if LOD['far']:
        box(WD, IB, 8.95, 9.8, 0, 0.03, 0, 2.2, 'door_g')
    else:
        L = IB.sub(8.95, 0.025, 0)
        panelled(WD, L, 0.85, 2.2, 'door_g', panels=((0.15, 0.95), (1.1, 2.05)))
        for p, q in ((8.86, 8.95), (9.8, 9.89)):
            box(WD, IB, p, q, 0, 0.06, 0, 2.29, 'door_g')
        box(WD, IB, 8.95, 9.8, 0, 0.06, 2.2, 2.29, 'door_g')
        lathe(I, Frame(IB(9.72, 0.05, 1.05), IB.X, IB.Z, IB.N), [(0.012, 0), (0.012, 0.04), (0.028, 0.05), (0.028, 0.07), (0, 0.08)], 8, 'brass')
        PR.printed(IB, 9.12, 9.62, 2.4, 2.57, 'taller', w=0.012); framed(M, IB, 9.95 + 0.25, 1.75, 0.3, 0.22, 'license')
    # the rack: rifles and tommy guns upright under a locked bar
    a, b = 0.75, 3.55
    S.append((a, b, D - T - 0.42, D - T, 1.75))
    box(WD, IB, a, b, 0, 0.03, 0, 1.75, 'mahog'); box(WD, IB, a, b, 0, 0.42, 0, 0.16, 'mahog'); box(WD, IB, a - 0.02, b + 0.02, 0, 0.26, 1.72, 1.78, 'mahog')
    for u in (a, b - 0.05):
        box(WD, IB, u, u + 0.05, 0, 0.4, 0, 0.55, 'mahog'); box(WD, IB, u, u + 0.05, 0, 0.24, 0.55, 1.75, 'mahog')
    box(WD, IB, a, b, 0.03, 0.14, 1.12, 1.17, 'mahog')
    for k in range(9):
        u = a + 0.26 + k * 0.285
        f = Frame(IB(u, 0.2, 0.16 + (0.41 if k % 3 != 1 else 0.25)), V((0, 0.035, 1)), V((0, -1, 0.035)), V((-1, 0, 0)))
        if LOD['far']:
            GN.shotgun(GU, f, far=True); continue
        kind = ('kar98k', 'ak47', 'remington', 'kar98k', 'tommy', 'shotgun', 'kar98k', 'ak47', 'remington')[k]
        GN.shotgun(GU, f) if kind == 'shotgun' else GN.put(GU, f, kind, 1000)
    if LOD['far']:
        return
    P.tube(I, [IB(a + 0.05, 0.3, 0.98), IB(b - 0.05, 0.3, 0.98)], 0.009, 'steel', sides=5); box(I, IB, b - 0.16, b - 0.1, 0.29, 0.32, 0.88, 0.97, 'brass')
    framed(M, IB, 1.45, 2.42, 0.62, 0.62, 'target', None); framed(M, IB, 2.75, 2.42, 0.76, 0.53, 'chalk2', 'frame')
    # the hunter's trophy: a deer's antlers on their shield
    q = IB.sub(2.1, 0, 3.3)
    prism(WD, q, [(-0.13, 0.14), (0.0, -0.2), (0.13, 0.14), (0.08, 0.2), (-0.08, 0.2)][::-1], 0, 0.03, 'mahog_l'); lathe(WD, Frame(q(0, 0.03, 0.08), q.X, q.Z, q.N), [(0.055, 0), (0.05, 0.05), (0, 0.07)], 8, 'bone')
    for sg in (-1, 1):
        main = [(0.03, 0.06, 0.12), (0.12, 0.13, 0.22), (0.25, 0.16, 0.36), (0.33, 0.12, 0.54), (0.3, 0.08, 0.72)]
        P.tube(WD, [q(sg * a_, w, z) for a_, w, z in main], 0.013, 'bone', sides=5)
        for i, d_ in ((1, (0.02, 0.1, 0.16)), (2, (-0.03, 0.09, 0.18)), (3, (0.08, 0.05, 0.13))):
            p = main[i]; P.tube(WD, [q(sg * p[0], p[1], p[2]), q(sg * (p[0] + d_[0]), p[1] + d_[1], p[2] + d_[2])], 0.009, 'bone', sides=4)


def workshop(M, rnd, S):
    """Along the left wall: the gunsmith's bench with its vice and lamp and a rifle in pieces, tools on a board, two chairs for who waits."""
    WD, I, PR, GU = M['wood'], M['iron'], M['print'], M['guns']
    y0, y1, dp = 3.6, 6.7, 0.72
    S.append((T, T + dp, y0, y1, 0.9))
    box(WD, IL, y0, y1, 0, dp, 0.84, 0.9, 'bench'); box(WD, IL, y0 + 0.05, y1 - 0.05, 0.05, dp - 0.08, 0.22, 0.26, 'bench')
    for u in (y0 + 0.05, (y0 + y1) / 2, y1 - 0.13):
        for w in (0.04, dp - 0.12):
            box(WD, IL, u, u + 0.08, w, w + 0.08, 0, 0.84, 'bench')
    if LOD['far']:
        box(WD, IL, 4.2, 6.2, 0, 0.02, 1.3, 2.2, 'pegplain'); return
    box(WD, IL, y0 + 0.13, y0 + 1.1, dp - 0.1, dp - 0.06, 0.64, 0.84, 'bench')
    for k in range(2):
        lathe(I, Frame(IL(y0 + 0.37 + k * 0.48, dp - 0.06, 0.74), IL.X, IL.Z, IL.N), [(0.02, 0), (0.02, 0.02), (0, 0.025)], 8, 'brass')
    crate(M, IL, y0 + 0.25, y0 + 0.95, 0.12, 0.52, 0.26, 0.58, 'crate3')
    for k in range(3):
        can(M, T + 0.35, 5.5 + k * 0.17, 0.26, 0.06, 0.26, ('can_b', 'enamel_g', 'can_y')[k])
    # the vice, a barrel in its jaws
    v = IL.sub(4.2, 0.56, 0.9)
    box(I, v, -0.08, 0.08, -0.12, 0.1, 0, 0.05, 'castb'); box(I, v, -0.055, 0.055, -0.1, 0.0, 0.05, 0.2, 'castb'); box(I, v, -0.055, 0.055, 0.045, 0.1, 0.07, 0.2, 'castb')
    box(I, v, -0.03, 0.03, 0.0, 0.2, 0.07, 0.12, 'castb'); P.tube(I, [v(-0.1, 0.2, 0.09), v(0.1, 0.2, 0.1)], 0.007, 'steel', sides=6)
    P.tube(I, [v(-0.3, 0.022, 0.18), v(0.42, 0.022, 0.18)], 0.012, 'bluing', sides=8)
    GN.put(GU, lying((T + 0.36, 5.0, 0.935), math.pi / 2), 'kar98k', 1500); GN.revolver(GU, lying((T + 0.55, 5.85, 0.93), 1.2), 'nickel', 'grip', 10)
    box(M['cloth'], lying((T + 0.2, 6.2, 0.9), 1.3), 0, 0.3, 0, 0.015, -0.1, 0.1, 'rag')
    # the lamp on its arm
    l = [IL(5.6, 0.1, 0.9), IL(5.6, 0.12, 1.3), IL(5.35, 0.36, 1.52)]
    P.tube(I, l, 0.009, 'enamel_g', sides=6); lathe(I, Frame(l[2], IL.X, IL.N), [(0.12, -0.13), (0.05, -0.01), (0.03, 0.03)], 12, 'enamel_g', cap=False)
    lathe(M['glass'], Frame(l[2], IL.X, IL.N), [(0.0, -0.11), (0.035, -0.08), (0.03, -0.03)], 8, 'lampglass')
    INDOOR.append((T + 0.45, 5.35, 1.36, 0.35))
    # the tools on their board
    pegboard(M, IL, 4.15, 6.25, 1.35, 2.3)
    for k in range(9):
        u, h = 4.32 + k * 0.13, 0.17 + 0.03 * (k % 4)
        P.tube(I, [IL(u, 0.045, 2.16), IL(u, 0.045, 2.16 - h)], 0.005, 'steel', sides=5); lathe(WD, IL.sub(u, 0.045, 2.14), [(0.013, 0), (0.016, 0.05), (0.01, 0.1)], 6, ('grip', 'paint_r', 'can_y')[k % 3])
    for k in range(3):                                               # hammers
        u = 5.62 + k * 0.2
        P.tube(WD, [IL(u, 0.05, 1.72), IL(u, 0.05, 2.1)], 0.011, 'oak', sides=5); box(I, IL, u - 0.06, u + 0.05, 0.035, 0.065, 2.08, 2.12, 'steel')
    for k in range(6):                                               # files, spanners
        u = 4.35 + k * 0.17
        box(I, IL, u - 0.012, u + 0.012, 0.035, 0.044, 1.45, 1.72, 'steel'); lathe(I, Frame(IL(u, 0.034, 1.74), IL.X, IL.Z, IL.N), [(0.024, 0), (0.024, 0.012)], 8, 'steel')
    P.tube(I, [IL(5.5, 0.045, 1.5), IL(5.95, 0.045, 1.5), IL(6.0, 0.045, 1.6), IL(5.5, 0.045, 1.62), IL(5.5, 0.045, 1.5)], 0.006, 'steel', sides=4)
    # over it and by it: the almanac, a photograph, the clock
    lathe(WD, Frame(IL(5.2, 0, 3.0), IL.X, IL.Z, IL.N), [(0.22, 0), (0.22, 0.05), (0.18, 0.065)], 20, 'mahog_l'); lathe(I, Frame(IL(5.2, 0.05, 3.0), IL.X, IL.Z, IL.N), [(0.185, 0), (0.185, 0.018)], 20, 'enamel_w')
    c = IL.sub(5.2, 0.07, 3.0)
    for k in range(12):
        a = math.pi * k / 6; P.bar(I, c, (0.14 * math.sin(a), 0.14 * math.cos(a)), (0.168 * math.sin(a), 0.168 * math.cos(a)), 0.01, 0, 0.002, 'paint_k')
    P.bar(I, c, (0, 0), (0.08, 0.05), 0.013, 0, 0.004, 'paint_k'); P.bar(I, c, (0, 0), (-0.03, 0.135), 0.009, 0, 0.004, 'paint_k')
    framed(M, IL, 7.4, 2.0, 0.7, 0.49, 'photo1', tilt=0.02); framed(M, IL, 2.75, 2.05, 0.6, 0.42, 'photo2', tilt=-0.015)
    # the wall by the window on the street, as in the picture: the almanac and the slate of the cartridges
    PR.printed(IT, W - 7.24, W - 6.72, 1.95, 2.73, 'calendar', w=0.01)
    framed(M, IT, W - 6.98, 1.55, 0.44, 0.3, 'chalk2', 'frame')
    # the chairs, turned to the shop, and a stool with the paper on it
    for y, a in ((1.75, 1.45), (2.65, 1.62)):
        x = 0.85
        f = Frame((x, y, 0), (math.cos(a), math.sin(a), 0), (-math.sin(a), math.cos(a), 0)); m = 'chair'
        box(WD, f, -0.21, 0.21, -0.21, 0.21, 0.43, 0.46, m)
        for u in (-0.18, 0.18):
            box(WD, f, u - 0.018, u + 0.018, -0.2, -0.164, 0, 0.43, m); box(WD, f, u - 0.018, u + 0.018, 0.164, 0.2, 0, 0.9, m)
        for z in (0.58, 0.7, 0.82):
            box(WD, f, -0.18, 0.18, 0.172, 0.19, z, z + 0.06, m)
        S.append((x - 0.24, x + 0.24, y - 0.24, y + 0.24, 0.9))
    lathe(WD, Frame((0.85, 2.2, 0), (1, 0, 0), (0, 1, 0)), [(0.15, 0.4), (0.17, 0.42), (0.17, 0.45)], 12, 'chair')
    for k in range(3):
        a = k * 2.1; beam3(WD, (0.85 + 0.18 * math.cos(a), 2.2 + 0.18 * math.sin(a), 0), (0.85 + 0.1 * math.cos(a), 2.2 + 0.1 * math.sin(a), 0.41), 0.03, 0.03, 'chair')
    PR.printed(lying((0.85, 2.2, 0.455), 0.4), -0.11, 0.11, -0.15, 0.15, 'paper')


def fans_and_lamps(M):
    I, WD = M['iron'], M['wood']
    for x, y, a0 in ((5.6, 2.9, 0.35), (5.9, 6.1, 1.0)):
        z = 3.72
        INDOOR.append((x, y, z - 0.2, 1.0)); LIGHTS.append((x, y, z - 0.18))
        if LOD['far']:
            continue
        cyl(I, (x, y), 0.016, z + 0.1, CEIL, 'fan', 6); lathe(I, UP.sub(x, y, 0), [(0.075, CEIL - 0.07), (0.075, CEIL)], 12, 'fan')
        lathe(I, UP.sub(x, y, z), [(0.06, -0.1), (0.13, -0.05), (0.14, 0.05), (0.09, 0.12), (0.03, 0.14)], 14, 'fan')
        lathe(M['glass'], UP.sub(x, y, z - 0.2), [(0.0, -0.11), (0.08, -0.09), (0.115, -0.02), (0.1, 0.05), (0.055, 0.1)], 12, 'lampglass')
        for k in range(4):
            a = a0 + math.pi / 2 * k; ca, sa = math.cos(a), math.sin(a)
            beam3(I, (x + ca * 0.1, y + sa * 0.1, z), (x + ca * 0.3, y + sa * 0.3, z + 0.005), 0.05, 0.01, 'iron')
            q = Frame((x, y, z + 0.01), (ca, sa, 0), (0, 0, 1), (-sa, ca, 0.16))
            prism(WD, q, [(0.24, -0.055), (0.8, -0.075), (0.84, 0.0), (0.8, 0.075), (0.24, 0.055)], -0.005, 0.005, 'fanblade')
    # the bulb over the gunsmith's counter
    x, y, z = 9.3, 4.3, 3.2
    INDOOR.append((x, y, z - 0.08, 0.8)); LIGHTS.append((x, y, z))
    if LOD['far']:
        return
    P.tube(I, [(x, y, CEIL), (x, y, z + 0.1)], 0.006, 'cable', sides=4)
    lathe(I, UP.sub(x, y, z), [(0.21, -0.03), (0.17, 0.03), (0.05, 0.1), (0.03, 0.16)], 16, 'enamel_g', cap=False)
    lathe(M['glass'], UP.sub(x, y, z), [(0, -0.07), (0.035, -0.045), (0.035, 0.0), (0.02, 0.05)], 9, 'lampglass')
    # the wiring over the plaster, its boxes, a switch by the door
    for pts in ([IR(0.5, 0.012, 4.12), IR(8.5, 0.012, 4.1)], [IT(0.5, 0.012, 4.1), IT(W - 0.5, 0.012, 4.12)], [IT(W - 6.72, 0.012, 4.1), IT(W - 6.72, 0.012, 1.45)], [IR(1.9, 0.012, 4.12), IR(1.9, 0.012, 3.03)]):
        P.tube(I, pts, 0.011, 'conduit', sides=5)
    for F, u, zz in ((IT, W - 6.72, 4.1), (IR, 1.9, 4.12)):
        lathe(I, Frame(F(u, 0, zz), F.X, F.Z, F.N), [(0.05, 0), (0.05, 0.03), (0.0, 0.035)], 10, 'conduit')
    box(I, IT, W - 6.78, W - 6.66, 0, 0.03, 1.33, 1.45, 'bakelite')


# ------------------------------------------------------------------ the garden, the pavement
def leafblade(mb, base, d, L, wd, mat, droop, rnd, tilt=0.25):
    """A banana leaf: a curved strip folded along its rib."""
    d = V(d).normalized(); side = V((-d.y, d.x, 0)).normalized()
    n = 7; pts = []
    for i in range(n + 1):
        t = i / n
        p = V(base) + V((d.x, d.y, 0)) * (L * t * (0.55 + 0.45 * t)) + V((0, 0, L * (d.z * t - droop * t * t)))
        w = wd * math.sin(math.pi * min(1, 0.12 + 0.88 * t) ** 0.8) * (0.92 + 0.16 * (i % 2))
        pts += [p + side * w + V((0, 0, w * tilt)), p, p - side * w + V((0, 0, w * tilt))]
    mb.add(pts, [(3 * i + a, 3 * i + a + 1, 3 * i + a + 4, 3 * i + a + 3) for i in range(n) for a in (0, 1)], mat)


def garden(M, rnd, S):
    WL, G, V_ = M['walls'], M['ground'], M['cloth']
    h, t = 2.35, 0.3
    P.quad(G, F0, W, LA, 0, LB, 'dirt', w=-0.02); P.quad(G, F0, 0, W, D, LB, 'dirt', w=-0.02)
    for F, a, b, e in ((FT, W, LA - t, 0), (Frame((LA, 0, 0), (0, 1, 0), (1, 0, 0)), 0, LB, 0), (Frame((LA, LB, 0), (-1, 0, 0), (0, 1, 0)), t, LA - t, 0), (Frame((0, LB, 0), (0, -1, 0), (-1, 0, 0)), 0, LB - D, 0)):
        box(WL, F, a, b, -t, 0, 0, h, 'garden')
        box(WL, F, a, b, -t - 0.03, 0.03, h, h + 0.08, 'cast')
    S += [(W, LA, 0, t, h), (LA - t, LA, 0, LB, h), (0, LA, LB - t, LB, h), (0, t, D, LB, h)]
    if LOD['box']:
        return
    leaves = ('leaf0', 'leaf1', 'leaf2')
    for x, y, n, s in ((12.3, 1.5, 9, 1.0), (13.6, 2.3, 10, 1.25), (15.4, 1.6, 9, 1.05)):           # the bananas looking over the wall
        z = 1.55 * s
        lathe(V_, UP.sub(x, y, 0), [(0.13, 0), (0.11, z * 0.6), (0.07, z)], 7, 'stem')
        for k in range(n if not LOD['far'] else 6):
            a = 2 * math.pi * k / n + rnd.uniform(-0.25, 0.25)
            leafblade(V_, (x, y, z), (math.cos(a), math.sin(a), rnd.uniform(1.1, 1.7)), rnd.uniform(1.5, 2.0) * s, 0.24 * s, leaves[k % 3], rnd.uniform(0.75, 1.15), rnd)
    # a tree behind them: a trunk and a crown of leaf clusters
    x, y = 14.9, 4.6
    P.tube(V_, [(x, y, 0), (x + 0.1, y, 1.6), (x - 0.1, y + 0.1, 3.0)], 0.13, 'bark', sides=6)
    for bxr in ((-1.0, -0.5, 3.9), (1.1, 0.2, 4.0), (0.1, -0.9, 4.4), (-0.3, 1.0, 4.2)):
        P.tube(V_, [(x - 0.1, y + 0.1, 2.9), (x + bxr[0], y + bxr[1], bxr[2])], 0.05, 'bark', sides=4)
    n = 2300 if not LOD['far'] else 200
    for _ in range(n):
        u, a = rnd.uniform(-1, 1), rnd.uniform(0, 2 * math.pi); r = math.sqrt(1 - u * u) * 1.0; k = rnd.uniform(0.72, 1.05)
        wob = 1 + 0.22 * math.sin(3 * a + 2 * u) + 0.12 * math.sin(5 * a)
        c = V((x + 2.1 * r * math.cos(a) * k * wob, y + 1.7 * r * math.sin(a) * k * wob, 4.1 + 1.15 * u * k * wob))
        nr = V((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0.8, 0.8))).normalized(); e = nr.orthogonal().normalized(); f = nr.cross(e)
        s = rnd.uniform(0.08, 0.15) * (1 if not LOD['far'] else 2.3)
        V_.add([c - e * s, c - f * s * 0.5, c + e * s, c + f * s * 0.5], [(0, 1, 2, 3)], rnd.choice(('leaf0', 'leaf1', 'leaf2', 'leaf3')))
    if LOD['far']:
        return
    for _ in range(26):                                      # weeds along the foot of the walls
        x, y = rnd.choice(((rnd.uniform(W + 0.1, LA - 0.3), -0.04), (rnd.uniform(0.1, 4.0), -0.05), (rnd.uniform(9.6, W), -0.05)))
        for k in range(5):
            a = rnd.uniform(0, 6.28); d = V((math.cos(a) * 0.06, math.sin(a) * 0.05 - 0.03, rnd.uniform(0.07, 0.2)))
            p = V((x, y, 0)); V_.add([p - V((0.008, 0, 0)), p + V((0.008, 0, 0)), p + d], [(0, 1, 2)], 'leaf1')


def bicycle(M, x, y, S):
    """An old black roadster with a crate on its carrier, on its stand."""
    I = M['iron']
    S.append((x - 0.95, x + 0.95, y - 0.12, y + 0.12, 1.0))
    if LOD['box']:
        return
    F = Frame((x, y, 0), (1, 0, 0), V((0, -1, 0.05)), V((0, 0.05, 1)))
    R, a, b = 0.34, -0.54, 0.56
    n = 28 if not LOD['far'] else 12
    for c in (a, b):
        circ = lambda r: [F(c + r * math.cos(2 * math.pi * k / n), 0, R + r * math.sin(2 * math.pi * k / n)) for k in range(n + 1)]
        P.tube(I, circ(R - 0.017), 0.017, 'rubber', sides=5, caps=False)
        if LOD['far']:
            continue
        P.tube(I, circ(R - 0.04), 0.009, 'steel_l', sides=4, caps=False)
        for k in range(14):
            t = 2 * math.pi * k / 14; P.tube(I, [F(c + 0.02 * math.cos(t + 1), 0.02 if k % 2 else -0.02, R + 0.02 * math.sin(t + 1)), F(c + (R - 0.04) * math.cos(t), 0, R + (R - 0.04) * math.sin(t))], 0.0018, 'steel_l', sides=3, caps=False)
        lathe(I, Frame(F(c, -0.05, R), F.X, F.Z, F.N), [(0.022, 0), (0.022, 0.1)], 8, 'steel_l')
        P.tube(I, [F(c + (R + 0.03) * math.cos(t), 0, R + (R + 0.03) * math.sin(t)) for t in [math.radians(v) for v in range(20, 201, 15)]], 0.012, 'bikepaint', sides=4)
    bb, seat, head, h2 = (-0.08, 0.27), (-0.24, 0.8), (0.36, 0.86), (0.4, 0.7)
    for p, q, r in ((bb, seat, 0.015), (seat, head, 0.014), (bb, h2, 0.016), ((a, R), bb, 0.01), ((a, R), (-0.22, 0.74), 0.009), ((0.35, 0.93), (0.42, 0.62), 0.017), ((0.42, 0.62), (b, R), 0.012), (seat, (-0.26, 0.92), 0.012)):
        P.tube(I, [F(p[0], 0, p[1]), F(q[0], 0, q[1])], r, 'bikepaint', sides=6)
    P.tube(I, [F(0.2, -0.27, 1.03), F(0.32, -0.24, 1.05), F(0.36, 0, 0.99), F(0.32, 0.24, 1.05), F(0.2, 0.27, 1.03)], 0.011, 'steel_l', sides=6)
    prism(I, F, [(-0.4, 0.95), (-0.36, 0.9), (-0.12, 0.93), (-0.1, 0.96), (-0.36, 1.0)], -0.07, 0.07, 'leather')
    lathe(I, Frame(F(bb[0], 0.03, bb[1]), F.X, F.Z, F.N), [(0.085, 0), (0.085, 0.006)], 14, 'steel')
    P.tube(I, [F(bb[0], 0.06, bb[1]), F(bb[0] + 0.1, 0.07, bb[1] - 0.14)], 0.009, 'steel_l', sides=4); P.tube(I, [F(bb[0], -0.06, bb[1]), F(bb[0] - 0.1, -0.07, bb[1] + 0.14)], 0.009, 'steel_l', sides=4)
    P.tube(I, [F(-0.2, 0.02, 0.32), F(-0.26, 0.14, 0.01)], 0.009, 'steel', sides=4)
    # the crate over the back wheel
    for k in range(3):
        z = 0.78 + k * 0.09
        for w in (-0.19, 0.17):
            box(M['wood'], F, -0.92, -0.38, w, w + 0.02, z, z + 0.07, 'crate')
        for u in (-0.92, -0.4):
            box(M['wood'], F, u, u + 0.02, -0.17, 0.17, z, z + 0.07, 'crate')
    box(M['wood'], F, -0.92, -0.38, -0.19, 0.19, 0.75, 0.77, 'crate')
    for u in (-0.9, -0.42):
        for w in (-0.17, 0.14):
            box(M['wood'], F, u, u + 0.03, w, w + 0.03, 0.77, 1.05, 'crate')


def pole(M, x, y, S):
    """The light pole at the kerb, its wires to the front."""
    I, V_ = M['iron'], M['wood']
    S.append((x - 0.14, x + 0.14, y - 0.14, y + 0.14, 7.4))
    if LOD['box']:
        return
    lathe(V_, UP.sub(x, y, 0), [(0.14, 0), (0.125, 2.5), (0.105, 7.3), (0, 7.36)], 9 if not LOD['far'] else 6, 'pole')
    box(V_, UP, x - 0.7, x + 0.7, y - 0.05, y + 0.05, 6.75, 6.87, 'pole')
    for u in (-0.6, -0.25, 0.25, 0.6):
        lathe(I, UP.sub(x + u, y, 6.87), [(0.03, 0), (0.04, 0.05), (0.02, 0.07), (0.035, 0.12), (0, 0.13)], 7, 'enamel_w')
    if LOD['far']:
        return
    for k, u in enumerate((-0.6, -0.25, 0.25)):
        a, b = V((x + u, y, 6.98)), V((10.42 + 0.18 * k, -0.09, 4.72)); n = 9
        P.tube(I, [a.lerp(b, i / n) - V((0, 0, (0.32 + 0.12 * k) * 4 * (i / n) * (1 - i / n))) for i in range(n + 1)], 0.008, 'cable', sides=4, caps=False)
    box(I, UP, x - 0.02, x + 0.02, y + 0.12, y + 0.14, 2.2, 6.6, 'cable')


def skirt(M):
    """The foundation, six metres down, for a lot on a slope."""
    G = M['walls']
    for F, L in ((FT, LA), (Frame((0, LB, 0), (0, -1, 0), (-1, 0, 0)), LB), (Frame((LA, 0, 0), (0, 1, 0), (1, 0, 0)), LB), (Frame((LA, LB, 0), (-1, 0, 0), (0, 1, 0)), LA)):
        P.quad(G, F, 0, L, -6.0, 0.0, 'plinth', w=-0.01)


KEYS = ('walls', 'ground', 'tiles', 'wood', 'iron', 'interior', 'cloth', 'print', 'guns', 'glass')


def build(hid=ID):
    LIGHTS.clear(); INDOOR.clear()
    rnd = random.Random(1948)
    M = {k: MBX(hid + '_' + k) for k in KEYS}
    S = []
    skirt(M)
    shell(M, rnd, S)
    if not LOD['box']:
        display_left(M, rnd, S); display_right(M, rnd, S); counter(M, rnd, S); gun_wall(M, rnd, S); back_wall(M, rnd, S); workshop(M, rnd, S); fans_and_lamps(M)
    garden(M, rnd, S)
    bicycle(M, 13.0, -0.45, S); pole(M, 15.6, -0.75, S)
    return M, LA, ROOF, S
