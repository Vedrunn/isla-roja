# Building 19: La Comandancia, the police station of Old Havana, after the real one: the Comandancia de la Policia Nacional Revolucionaria
# at Cuba and Chacon, built at the end of the 1930s like a colonial fortress (photographs: castles.nl/police-fort). Pale grey limestone,
# black with the weather along its parapets; a gatehouse of two buttresses, each with a round sentry box on it, and between them an
# iron-grilled arch under the coat of arms; sentry boxes on the corners of the roof, wide low merlons, a corbelled crest over the middle,
# a radio mast. The ground floor is open to walk into: the hall with its duty desk, two cells behind bars, the office with the rifles; a
# side door leads to the walled yard, where the patrol cars stand under a tin roof behind an iron gate.
# Frame: x along the front from its left end, the front on y = 0 facing -y, the lot back to y = LB, z up from the floor. build() returns
# the mesh builders by material family, the length, the height for the weathering and the solids [x0, x1, y0, y1, height or None: all of it].
import math, random
import bpy
from geo import V, MB, Frame, box, prism, lathe, arch_outline, arch_top, ring, offset_outline
import parts as P
import hangar13 as H
from hangar13 import bx, obox, beam3, cyl, face, reveal

ID, NAME = 'building19', 'La Comandancia'
LA, LB = 40.0, 16.5          # the lot: the building and its yard
W, D, T = 26.0, 16.0, 0.6    # the building, its wall thickness
CEIL, FLOOR2, ROOF = 4.6, 5.0, 10.0
TX0, TX1, TP, BP = 8.9, 17.1, 0.55, 1.15      # the gatehouse: from, to, how far its wall stands out, and its buttresses
BW, BTOP = 2.0, 4.9                           # a buttress's width, its top
EX0, EX1, EZ = 11.4, 14.6, 2.3                # the entrance arch
SDY0, SDY1 = 11.2, 12.6                       # the side door to the yard
PX0, PX1, PT = 7.0, 18.8, 0.2                 # the partitions either side of the hall
GX0, GX1 = 28.2, 33.2                         # the yard's gateway
WALL_H = 3.0
HEIGHT = 13.0
LOD = H.LOD
LIGHTS, CARS, INDOOR = [], [], []
# the officers' posts [x, y, the way he looks: dx, dy]: two at the arch, two behind the desk, the cells' guard, one in the hall, two in the
# office, the sentry at the yard's gateway, one by the patrol cars
POSTS = [(10.6, -1.75, 0, -1), (15.6, -1.75, 0, -1), (12.6, 10.95, 0, -1), (14.4, 11.0, -0.2, -1), (8.0, 6.6, 1, -0.2), (17.4, 9.2, -1, -0.5), (21.0, 4.7, 0, -1), (22.4, 13.9, 0.2, -1), (27.7, 2.2, 1, -0.4), (32.6, 9.6, -1, -0.3)]
# what is over the rooms [x0, x1, y0, y1, from, to]
AIR = [(0, W, 0, D, CEIL, ROOF + 0.6), (TX0 + BW, TX1 - BW, -TP, 0, 3.9, 6.8)]

FT = Frame((0, 0, 0), (1, 0, 0), (0, -1, 0))                    # outer faces: front, tower front, left, right, back
FW = Frame((0, -TP, 0), (1, 0, 0), (0, -1, 0))
FL = Frame((0, D, 0), (0, -1, 0), (-1, 0, 0))
FR = Frame((W, 0, 0), (0, 1, 0), (1, 0, 0))
FB = Frame((W, D, 0), (-1, 0, 0), (0, 1, 0))
IT = Frame((0, T, 0), (1, 0, 0), (0, 1, 0))                     # and inner
IL = Frame((T, D, 0), (0, -1, 0), (1, 0, 0))
IR = Frame((W - T, 0, 0), (0, 1, 0), (-1, 0, 0))
IB = Frame((W, D - T, 0), (-1, 0, 0), (0, -1, 0))


def text(mb, F, cu, z, s, cap, mat, width=None, depth=0.03):
    """Raised letters, centred on cu, standing on z, `cap` high (squeezed to `width` if they are longer)."""
    if LOD['box']:
        return
    cv = bpy.data.curves.new('t', 'FONT')
    cv.body, cv.align_x, cv.size = s, 'CENTER', cap / 0.7
    cv.resolution_u = 1 if cap < 0.2 or LOD['far'] else 2
    cv.offset, cv.extrude = 0.012 * cap / 0.3, 0.0
    cv.space_character = 1.08
    ob = bpy.data.objects.new('t', cv)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    xs = [v.co.x for v in me.vertices]
    k = min(1.0, width / (max(xs) - min(xs))) if width else 1.0
    mid = (max(xs) + min(xs)) / 2
    mb.add([F(cu + (v.co.x - mid) * k, depth / 2 + 0.004 + v.co.z, z + v.co.y) for v in me.vertices], [tuple(p.vertices) for p in me.polygons], mat)
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cv)


# ------------------------------------------------------------------ stonework
def batter(mb, F, u0, u1, out=0.3, h=1.35):
    """The wall's foot leaning out, a round moulding along its top (the cordon of a fortress)."""
    a = [F(u0, 0, 0), F(u0, out, 0), F(u0, 0, h)]
    b = [F(u1, 0, 0), F(u1, out, 0), F(u1, 0, h)]
    mb.add(a + b, [(0, 1, 2), (3, 5, 4), (1, 4, 5, 2)], 'ash')


def cordon(mb, F, u0, u1, z, r=0.09):
    seg = 4 if LOD['far'] else 8
    prof = [(0.0, z - r)] + [(r * math.sin(math.pi * k / seg), z - r * math.cos(math.pi * k / seg)) for k in range(1, seg)] + [(0.0, z + r)]
    n = len(prof)
    mb.add([F(u, w, zz) for u in (u0, u1) for w, zz in prof], [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)] + [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))], 'trim')


def corbels(mb, F, u0, u1, z, out=0.22):
    """The corbel table under the battlements: a course on small stepped brackets."""
    box(mb, F, u0, u1, 0, out, z, z + 0.24, 'trim')
    if LOD['far']:
        return
    n = max(1, int(round((u1 - u0) / 0.8)))
    for i in range(n):          # (a wedge each: what is against the wall and under the course is not made)
        u = u0 + (i + 0.5) * (u1 - u0) / n
        q = [F(a, w, zz) for a in (u - 0.13, u + 0.13) for w, zz in ((0, z - 0.34), (out * 0.9, z - 0.1), (out * 0.9, z), (0, z))]
        mb.add(q, [(0, 1, 5, 4), (1, 2, 6, 5), (0, 3, 2, 1), (4, 5, 6, 7)], 'trim')


def battlement(mbw, mbs, F, u0, u1, z, out=0.22, th=0.42, low=0.55, high=0.5, mw=1.5, gap=0.55):
    """A parapet and its merlons, each under a weathered cap; `th` thick, its face `out` beyond the wall's."""
    box(mbw, F, u0, u1, out - th, out, z, z + low, 'ash')
    n = max(1, int(round((u1 - u0 + gap) / (mw + gap))))
    g = (u1 - u0 - n * mw) / max(1, n - 1) if n > 1 else 0
    for i in range(n):
        a = u0 + i * (mw + g)
        box(mbw, F, a, a + mw, out - th, out, z + low, z + low + high, 'ash')
        if LOD['box']:
            continue
        e, zz = 0.05, z + low + high
        b = [F(a - e, out - th - e, zz), F(a + mw + e, out - th - e, zz), F(a + mw + e, out + e, zz), F(a - e, out + e, zz)]
        t = [V(p) + V((0, 0, 0.07)) for p in b]
        apex = [F(a + 0.2, out - th / 2, zz + 0.27), F(a + mw - 0.2, out - th / 2, zz + 0.27)]
        mbs.add(b + t + apex, [(0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 9, 8), (6, 7, 8, 9), (5, 6, 9), (7, 4, 8)], 'trim')


def turret(M, x, y, z0=ROOF + 0.1, z1=ROOF + 2.05, r=0.8):
    """A garita: a round sentry box corbelled out from the corner, slits all round it, a stone dome and a ball."""
    F = Frame((x, y, 0), (1, 0, 0), (0, 1, 0))
    n = 8 if LOD['box'] else 12 if LOD['far'] else 16
    steps = [(0.3, z0 - 0.95), (0.34, z0 - 0.75), (0.58, z0 - 0.55), (0.62, z0 - 0.35), (r + 0.1, z0 - 0.1), (r + 0.1, z0 + 0.06), (r, z0 + 0.1)]
    if LOD['far']:
        steps = [(0.6, z0 - 0.5), (r + 0.1, z0 - 0.1), (r, z0 + 0.1)]
    lathe(M['stone'], F, [(0.0, z0 - 1.1)] + steps, n, 'trim', cap=False)
    lathe(M['walls'], F, [(r, z0 + 0.1), (r, (z0 + z1) / 2), (r, z1)], n, 'ash', cap=False)
    dome = [(r, z1 - 0.06), (r + 0.13, z1 + 0.03), (r + 0.13, z1 + 0.15), (r * 0.96, z1 + 0.2), (r * 0.86, z1 + 0.45), (r * 0.6, z1 + 0.7), (0.16, z1 + 0.86), (0.1, z1 + 0.95), (0.17, z1 + 1.06), (0.12, z1 + 1.2), (0.0, z1 + 1.25)]
    lathe(M['stone'], F, dome if not LOD['far'] else dome[1:2] + dome[3:7] + dome[-1:], n, 'trim', cap=False)
    if LOD['box']:
        return
    for k in range(6):              # the slits: a stone sill and lintel, the dark inside
        a = 2 * math.pi * k / 6 + math.pi / 6
        N = V((math.cos(a), math.sin(a), 0))
        S = Frame(V((x, y, 0)) + N * (r * 0.985), (-N.y, N.x, 0), N)
        zc = (z0 + z1) / 2 + 0.2
        if not LOD['far']:
            for zz in (zc - 0.42, zc + 0.42):
                box(M['stone'], S, -0.2, 0.2, -0.03, 0.06, zz - 0.05, zz + 0.05, 'trim')
        P.quad(M['interior'], S, -0.11, 0.11, zc - 0.37, zc + 0.37, 'shadow', w=0.03)


def surround(mb, F, ol, wd=0.2, out=0.05, key=True):
    """Dressed stones round an opening, and a sill; a keystone over an arch."""
    outer = offset_outline(ol, wd)
    pts, opts = ol[1:] + ol[:1], outer[1:] + outer[:1]
    n = len(pts)
    opts[0], opts[-1] = (opts[0][0], pts[0][1]), (opts[-1][0], pts[-1][1])
    Q = [F(u, out, z) for u, z in opts] + [F(u, out, z) for u, z in pts] + [F(u, 0, z) for u, z in opts] + [F(u, -0.02, z) for u, z in pts]
    fs = []
    for i in range(n - 1):
        fs += [(i, i + 1, n + i + 1, n + i), (2 * n + i, 2 * n + i + 1, i + 1, i), (n + i, n + i + 1, 3 * n + i + 1, 3 * n + i)]
    mb.add(Q, fs, 'trim')
    if key and not LOD['far'] and len(ol) > 4:
        cu, zt = (ol[0][0] + ol[1][0]) / 2, max(p[1] for p in ol)
        prism(mb, F, [(cu - 0.09, zt - 0.03), (cu + 0.09, zt - 0.03), (cu + 0.15, zt + wd + 0.1), (cu - 0.15, zt + wd + 0.1)], 0.0, out + 0.06, 'trim')


def bars(mb, F, u0, u1, z0, z1, w, step=0.13, r=0.012, cross=(0.33, 0.67)):
    if LOD['box']:
        return
    n = int((u1 - u0) / (step if not LOD['far'] else step * 2.5))
    for i in range(1, n):
        u = u0 + i * (u1 - u0) / n
        box(mb, F, u - r, u + r, w - r, w + r, z0, z1, 'iron')
    for k in cross:
        z = z0 + (z1 - z0) * k
        box(mb, F, u0, u1, w - 0.016, w + 0.016, z - 0.02, z + 0.02, 'iron')


def window(M, F, ol, rnd, lit=False, depth=T):
    """A window of the ground floor (barred; its persianas folded back into the room) or, `lit`, one upstairs: shutters over a dark or lamplit room."""
    u0, u1, z0, zs = ol[0][0], ol[1][0], ol[0][1], ol[2][1]
    reveal(M['walls'], F, ol, depth, 'ash_rv')
    if LOD['box']:
        P.quad(M['interior'], F, u0, u1, z0, max(p[1] for p in ol), 'room' if lit else 'shadow', w=-0.3)
        return
    surround(M['stone'], F, ol)
    box(M['stone'], F, u0 - 0.28, u1 + 0.28, -0.1, 0.13, z0 - 0.14, z0, 'trim')
    fw = 0.06
    inner = offset_outline(ol, -fw)
    ring(M['wood'], F, ol, inner, -0.34, -0.25, 'shut_g')
    lw, lh = (u1 - u0 - 2 * fw) / 2, zs - z0 - 0.1
    if lit:
        P.quad(M['interior'], F, u0 - 0.05, u1 + 0.05, z0 - 0.05, max(p[1] for p in ol) + 0.05, 'room', w=-depth + 0.02)
        a = [math.radians(rnd.choice((0, 0, 0, 62, 85))) for _ in (0, 1)]
        box(M['wood'], F, u0 + fw, u1 - fw, -0.33, -0.26, zs - 0.04, zs + 0.03, 'shut_g')
        top = [p for p in inner if p[1] >= zs - 0.07]
        if len(top) > 2:         # (a square window has no fanlight; and a face of two points would be dropped, every later one taking its neighbour's material)
            M['glass'].add([F(u, -0.3, z) for u, z in top], [tuple(range(len(top)))], 'glass')
    else:
        bars(M['iron'], F, u0, u1, z0, max(p[1] for p in ol), -0.12)
        a = [math.radians(rnd.uniform(84, 100)) for _ in (0, 1)]
    if LOD['far']:
        if lit:
            for side, ang in ((0, a[0]), (1, a[1])):
                if ang == 0:
                    P.quad(M['wood'], F, u0 + fw + side * lw, u0 + fw + (side + 1) * lw, z0, zs, 'shut_g', w=-0.29)
        return
    leaf(M['wood'], F, u0 + fw, z0 + 0.04, lw, lh, +1, a[0], lit)
    leaf(M['wood'], F, u1 - fw, z0 + 0.04, lw, lh, -1, a[1], lit)


def leaf(mb, F, hu, z0, lw, lh, side, ang, slats=True):
    """A persiana's leaf: a panel with a raised frame and a run of tilted slats, one face each."""
    L = Frame(F(hu, -0.19, z0), F.X * math.cos(ang) * side - F.N * math.sin(ang), F.N * math.cos(ang) + F.X * side * math.sin(ang))
    if not slats:
        box(mb, L, 0, lw, -0.022, 0.022, 0, lh, 'shut_g'); return
    P.quad(mb, L, 0.05, lw - 0.05, 0.05, lh - 0.05, 'shut_d', w=-0.012)
    for a, b, c, d in ((0, 0.065, 0, lh), (lw - 0.065, lw, 0, lh), (0.065, lw - 0.065, 0, 0.13), (0.065, lw - 0.065, lh - 0.08, lh), (0.065, lw - 0.065, lh * 0.45, lh * 0.45 + 0.08)):
        box(mb, L, a, b, -0.02, 0.022, c, d, 'shut_g')
    n = int((lh - 0.25) / 0.085)
    for i in range(n):
        z = 0.14 + i * (lh - 0.25) / n
        mb.add([L(0.065, 0.016, z), L(lw - 0.065, 0.016, z), L(lw - 0.065, -0.01, z + 0.07), L(0.065, -0.01, z + 0.07)], [(0, 1, 2, 3)], 'shut_g')


# ------------------------------------------------------------------ things
def lantern(M, F, u, z, blue=True, out=0.42):
    """An iron lantern on a scrolled bracket, blue-glassed: the sign of a police station at night."""
    if LOD['box']:
        return
    c = F(u, out, z)
    beam3(M['iron'], F(u, 0, z + 0.42), F(u, out, z + 0.42), 0.03, 0.03, 'iron')
    beam3(M['iron'], F(u, 0, z + 0.12), F(u, out * 0.8, z + 0.42), 0.022, 0.022, 'iron')
    box(M['iron'], F, u - 0.06, u + 0.06, 0, 0.025, z - 0.02, z + 0.52, 'iron')
    L = Frame(c, F.X, F.N)
    lathe(M['glass'], L, [(0.0, -0.2), (0.09, -0.2), (0.15, 0.14), (0.0, 0.14)], 6, 'lampblue' if blue else 'lampglass', cap=False)
    if not LOD['far']:
        for k in range(6):
            a = 2 * math.pi * k / 6
            q = lambda r, zz: L(math.cos(a) * r, math.sin(a) * r, zz)
            beam3(M['iron'], q(0.095, -0.2), q(0.157, 0.14), 0.014, 0.014, 'iron')
    lathe(M['iron'], L, [(0.19, 0.14), (0.17, 0.18), (0.06, 0.32), (0.02, 0.4)], 6, 'iron')
    lathe(M['iron'], L, [(0.03, -0.27), (0.1, -0.2)], 6, 'iron')
    LIGHTS.append((round(c.x, 2), round(c.y, 2), round(z, 2)))


def globe(M, x, y, z=3.3):
    """A schoolhouse globe hung from the ceiling."""
    INDOOR.append((x, y, z)); LIGHTS.append((x, y, z))
    if LOD['box']:
        return
    beam3(M['iron'], (x, y, CEIL), (x, y, z + 0.22), 0.016, 0.016, 'brass')
    F = Frame((x, y, z), (1, 0, 0), (0, 1, 0))
    lathe(M['glass'], F, [(0.0, -0.17), (0.11, -0.15), (0.185, -0.05), (0.18, 0.06), (0.1, 0.15), (0.07, 0.19)], 12, 'lampglass')
    lathe(M['iron'], F, [(0.085, 0.17), (0.08, 0.24), (0.03, 0.27)], 10, 'brass')
    lathe(M['iron'], F, [(0.1, CEIL - z - 0.05), (0.1, CEIL - z)], 10, 'brass')


def fan(M, x, y, a0):
    if LOD['far']:
        return
    I, WD = M['iron'], M['wood']
    cyl(I, (x, y), 0.018, 3.75, CEIL, 'iron', 6)
    cyl(I, (x, y), 0.13, 3.6, 3.78, 'iron', 12)
    for k in range(4):
        a = a0 + math.pi / 2 * k
        ca, sa = math.cos(a), math.sin(a)
        beam3(I, (x + ca * 0.1, y + sa * 0.1, 3.69), (x + ca * 0.32, y + sa * 0.32, 3.69), 0.03, 0.012, 'iron')
        beam3(WD, (x + ca * 0.28, y + sa * 0.28, 3.69), (x + ca * 0.95, y + sa * 0.95, 3.69), 0.15, 0.012, 'door')


def chair(M, x, y, ang, solids=None):
    if LOD['far']:
        return
    m = M['wood']
    F = Frame((x, y, 0), (math.cos(ang), math.sin(ang), 0), (-math.sin(ang), math.cos(ang), 0))
    box(m, F, -0.21, 0.21, -0.21, 0.21, 0.43, 0.46, 'oak')
    for u in (-0.18, 0.18):
        box(m, F, u - 0.02, u + 0.02, -0.2, -0.16, 0, 0.43, 'oak')
        box(m, F, u - 0.02, u + 0.02, 0.16, 0.2, 0, 0.92, 'oak')
    for z in (0.6, 0.72, 0.84):
        box(m, F, -0.18, 0.18, 0.17, 0.19, z, z + 0.06, 'oak')


def bench(M, x0, x1, y0, y1, solids, back):
    """A slatted waiting bench along x or y; back: 'x1' or 'y1', the side of its back."""
    solids.append((x0, x1, y0, y1, 0.9))
    if LOD['far']:
        bx(M['wood'], x0, x1, y0, y1, 0.38, 0.46, 'oak'); return
    m = M['wood']
    alongy = back == 'x1'
    L = (y1 - y0) if alongy else (x1 - x0)
    F = Frame((x0, y0, 0), (0, 1, 0), (1, 0, 0)) if alongy else Frame((x0, y0, 0), (1, 0, 0), (0, 1, 0))
    dp = (x1 - x0) if alongy else (y1 - y0)
    for k in range(4):
        w = 0.03 + k * (dp - 0.12) / 4
        box(m, F, 0, L, w, w + 0.085, 0.42, 0.45, 'oak')
    for z in (0.58, 0.72, 0.86):
        box(m, F, 0, L, dp - 0.06, dp - 0.035, z, z + 0.09, 'oak')
    n = max(2, int(L / 1.4) + 1)
    for i in range(n):
        u = 0.08 + i * (L - 0.16) / (n - 1)
        for a, b, z in ((0.04, 0.09, 0.42), (dp - 0.07, dp - 0.02, 0.96)):
            box(M['iron'], F, u - 0.025, u + 0.025, a, b, 0, z, 'iron')
        box(M['iron'], F, u - 0.02, u + 0.02, 0.05, dp - 0.04, 0.38, 0.42, 'iron')


def cabinet(M, x0, y0, wd, dp, h, solids, face_dir, drawers=4, mat='steel_g'):
    """A steel filing cabinet; face_dir: the way its drawers look ('-y', '+y', '-x', '+x')."""
    solids.append((x0, x0 + wd, y0, y0 + dp, h))
    bx(M['iron'], x0, x0 + wd, y0, y0 + dp, 0.0, h, mat)
    if LOD['far']:
        return
    o, X, N, L = {'-y': ((x0, y0, 0), (1, 0, 0), (0, -1, 0), wd), '+y': ((x0, y0 + dp, 0), (1, 0, 0), (0, 1, 0), wd),
                  '-x': ((x0, y0, 0), (0, 1, 0), (-1, 0, 0), dp), '+x': ((x0 + wd, y0, 0), (0, 1, 0), (1, 0, 0), dp)}[face_dir]
    F = Frame(o, X, N)
    n = max(1, int(round(L / 0.46)))
    for i in range(n):
        for k in range(drawers):
            a, b = L * i / n + 0.02, L * (i + 1) / n - 0.02
            za, zb = 0.06 + k * (h - 0.1) / drawers, 0.04 + (k + 1) * (h - 0.1) / drawers
            box(M['iron'], F, a, b, 0, 0.014, za, zb, mat)
            box(M['iron'], F, (a + b) / 2 - 0.06, (a + b) / 2 + 0.06, 0.014, 0.034, (za + zb) / 2 - 0.05, (za + zb) / 2 - 0.03, 'chrome')
            box(M['iron'], F, (a + b) / 2 - 0.05, (a + b) / 2 + 0.05, 0.014, 0.018, (za + zb) / 2 + 0.02, (za + zb) / 2 + 0.07, 'paper')


def desk(M, x0, x1, y0, y1, solids, rnd, chair_side=1):
    """An office desk with two pedestals of drawers, papers, a black telephone, a typewriter."""
    solids.append((x0, x1, y0, y1, 0.8))
    m = M['wood']
    bx(m, x0, x1, y0, y1, 0.74, 0.79, 'oak')
    for a, b in ((x0 + 0.04, x0 + 0.46), (x1 - 0.46, x1 - 0.04)):
        bx(m, a, b, y0 + 0.05, y1 - 0.05, 0.06, 0.74, 'oak')
    fy = y0 + 0.05 if chair_side > 0 else y1 - 0.05
    bx(m, x0 + 0.4, x1 - 0.4, fy - 0.012, fy + 0.012, 0.2, 0.74, 'oak')
    if LOD['far']:
        return
    clutter(M, x0, x1, y0, y1, 0.79, rnd, chair_side)
    chair(M, (x0 + x1) / 2, (y1 + 0.42) if chair_side > 0 else (y0 - 0.42), 0 if chair_side > 0 else math.pi)


def clutter(M, x0, x1, y0, y1, z, rnd, side):
    I, m = M['iron'], M['interior']
    c, ym = (x0 + x1) / 2, (y0 + y1) / 2
    typewriter(I, c - 0.05, ym + 0.05 * side, z, 0 if side > 0 else math.pi)
    telephone(I, x0 + 0.24, ym - 0.05, z, rnd.uniform(-0.4, 0.4))
    for k in range(3):
        obox(I, (x1 - 0.3 + rnd.uniform(-0.05, 0.05), ym + rnd.uniform(-0.12, 0.12)), 0.105, 0.148, z + 0.003 * k, z + 0.003 * k + 0.004 + 0.008 * (k == 0), rnd.uniform(-0.3, 0.3), 'paper')


def telephone(I, x, y, z, a):
    F = Frame((x, y, z), (math.cos(a), math.sin(a), 0), (-math.sin(a), math.cos(a), 0))
    prism(I, Frame(F.o, F.N, F.X), [(-0.09, 0), (0.09, 0), (0.05, 0.09), (-0.03, 0.1)], -0.09, 0.09, 'bakelite')
    box(I, F, -0.12, 0.12, -0.03, 0.02, 0.12, 0.15, 'bakelite')
    for u in (-0.1, 0.1):
        box(I, F, u - 0.03, u + 0.03, -0.035, 0.025, 0.09, 0.13, 'bakelite')
    lathe(I, Frame(F(0, -0.062, 0.05), F.X, F.Z, -F.N), [(0.04, 0), (0.04, 0.012)], 10, 'enamel_w')


def typewriter(I, x, y, z, a):
    F = Frame((x, y, z), (math.cos(a), math.sin(a), 0), (-math.sin(a), math.cos(a), 0))     # (its keys towards +N)
    prism(I, Frame(F.o, F.N, F.X), [(-0.15, 0), (0.17, 0), (0.17, 0.04), (0.02, 0.12), (-0.15, 0.14)], -0.17, 0.17, 'type_g')
    lathe(I, Frame(F(-0.21, -0.08, 0.165), F.N, F.Z, F.X), [(0.026, 0), (0.026, 0.42)], 8, 'bakelite')
    for r in range(3):
        for k in range(9):
            u, w, zz = -0.14 + k * 0.033 + r * 0.006, 0.06 + r * 0.037, 0.1 - r * 0.019
            box(I, F, u - 0.011, u + 0.011, w - 0.011, w + 0.011, zz, zz + 0.014, 'enamel_w')
    P.quad(I, Frame(F(0, -0.085, 0.17), F.X, F.N, F.Z), -0.105, 0.105, 0, 0.2, 'paper')


def frame_on_wall(M, F, u, z, wd, ht, mat, trim='oak'):
    box(M['wood'], F, u - wd / 2 - 0.04, u + wd / 2 + 0.04, 0, 0.03, z - ht / 2 - 0.04, z + ht / 2 + 0.04, trim)
    P.quad(M['iron'], F, u - wd / 2, u + wd / 2, z - ht / 2, z + ht / 2, mat, w=0.032)


def star(cu, cz, r, k=0.382):
    return [(cu + (r if i % 2 == 0 else r * k) * math.sin(math.pi * i / 5), cz + (r if i % 2 == 0 else r * k) * math.cos(math.pi * i / 5)) for i in range(10)]


def flag(mb, F, u0, z1, L, Hh, wave=0.12, n=20):
    """The Cuban flag, its hoist at u0, its top at z1, L long and Hh high: five stripes, the red triangle, the lone star; both faces."""
    n = n if not LOD['far'] else 6
    w = lambda u: wave * math.sin(u / L * 7.5) * (0.25 + 0.75 * u / L)
    dz = lambda u: -0.05 * Hh * (u / L) ** 1.5
    for s in range(5):
        a, b = z1 - Hh * s / 5, z1 - Hh * (s + 1) / 5
        pts = []
        for i in range(n + 1):
            u = L * i / n
            pts += [F(u0 + u, w(u), a + dz(u)), F(u0 + u, w(u), b + dz(u))]
        mb.add(pts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)], 'flag_b' if s % 2 == 0 else 'flag_w')
    tl = Hh * 0.866
    m = 8 if not LOD['far'] else 3
    for sg in (1, -1):
        pts = []
        for i in range(m + 1):
            u = tl * i / m
            h = Hh / 2 * (1 - i / m)
            pts += [F(u0 + u, w(u) + sg * 0.008, z1 - Hh / 2 + h + dz(u)), F(u0 + u, w(u) + sg * 0.008, z1 - Hh / 2 - h + dz(u))]
        mb.add(pts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(m)], 'flag_r')
        st = star(u0 + tl * 0.33, z1 - Hh / 2, Hh * 0.16)
        c = (u0 + tl * 0.33, z1 - Hh / 2)
        mb.add([F(c[0], w(c[0] - u0) + sg * 0.018, c[1])] + [F(u, w(u - u0) + sg * 0.018, z) for u, z in st], [(0, i + 1, (i + 1) % 10 + 1) for i in range(10)], 'flag_w')


def arms(M, F, cu, z, r):
    """The coat of arms of the republic: the key to the gulf between two capes under the sun, the stripes, the palm; oak and laurel round it."""
    I = M['iron']
    side = [(0.0, -1.3), (0.4, -1.05), (0.72, -0.62), (0.86, -0.1), (0.86, 0.95), (0.6, 0.86), (0.3, 0.92), (0.0, 1.06)]
    ol = [(cu + a * r, z + b * r) for a, b in side] + [(cu - a * r, z + b * r) for a, b in side[-2:0:-1]]
    prism(M['stone'], F, offset_outline(ol, 0.08), 0.0, 0.05, 'trim')
    prism(I, F, ol, 0.0, 0.075, 'flag_w')
    if LOD['far']:
        P.quad(I, F, cu - 0.8 * r, cu + 0.8 * r, z + 0.2 * r, z + 0.8 * r, 'arms_sky', w=0.08)
        return
    poly = lambda q, m, w=0.08: I.add([F(cu + a * r, w, z + b * r) for a, b in q], [tuple(range(len(q)))], m)
    poly([(-0.8, 0.22), (0.8, 0.22), (0.8, 0.86), (0.6, 0.8), (0.3, 0.86), (0, 0.98), (-0.3, 0.86), (-0.6, 0.8), (-0.8, 0.86)], 'arms_sky')
    poly([(-0.8, 0.22), (0.8, 0.22), (0.8, 0.42), (-0.8, 0.42)], 'arms_sea', 0.083)
    poly([(0.28 * math.cos(math.pi * k / 8), 0.42 + 0.28 * math.sin(math.pi * k / 8)) for k in range(9)], 'arms_sun', 0.083)
    for a in (-1, 1):
        poly([(a * 0.8, 0.36), (a * 0.5, 0.36), (a * 0.62, 0.56), (a * 0.8, 0.6)], 'arms_green', 0.086)
    poly([(-0.42, 0.33), (0.4, 0.33), (0.4, 0.39), (-0.42, 0.39)], 'arms_sun', 0.09); poly([(-0.5, 0.28), (-0.38, 0.28), (-0.38, 0.45), (-0.5, 0.45)], 'arms_sun', 0.09)
    for k in range(3):           # the blue stripes, bend sinister, on the left
        x = -0.8 + k * 0.29
        poly([(x, 0.14), (min(-0.02, x + 0.14), 0.14), (min(-0.02, x + 0.14), -1.2 + 0.75 * abs(x + 0.07)), (x, -1.2 + 0.85 * abs(x))], 'flag_b')
    poly([(0.03, -1.18), (0.4, -0.95), (0.66, -0.58), (0.79, -0.1), (0.79, 0.14), (0.03, 0.14)], 'arms_sky')
    poly([(0.03, -1.18), (0.4, -0.95), (0.62, -0.62), (0.03, -0.55)], 'arms_green', 0.084)
    poly([(0.35, -0.75), (0.42, -0.75), (0.41, -0.15), (0.36, -0.15)], 'trim_d', 0.088)
    for k in range(7):
        a = math.pi * (k / 6 * 1.3 - 0.15)
        poly([(0.385, -0.18), (0.385 + 0.24 * math.cos(a - 0.16), -0.16 + 0.24 * math.sin(a - 0.16)), (0.385 + 0.28 * math.cos(a), -0.16 + 0.26 * math.sin(a)), (0.385 + 0.24 * math.cos(a + 0.16), -0.16 + 0.24 * math.sin(a + 0.16))], 'arms_green', 0.09)
    for sg in (1, -1):           # the wreath
        for k in range(8):
            t = k / 7
            x, y = sg * (0.35 + 0.72 * math.sin(t * 1.9)), -1.3 + 1.75 * t
            poly([(x, y - 0.1), (x + sg * 0.15, y + 0.06), (x + sg * 0.05, y + 0.2), (x - sg * 0.05, y + 0.06)], 'arms_green', 0.06)
    poly([(-0.12, 1.12), (0.12, 1.12), (0.16, 1.3), (0.0, 1.38), (-0.16, 1.3)], 'flag_r', 0.07)


# ------------------------------------------------------------------ the building
def storey(mb, F, u0, u1, z0, z1, holes, zc):
    """An outside wall with openings, cut level at zc just over them: the shade under their surrounds stays by them."""
    face(mb, F, u0, u1, z0, zc, 'ash', holes)
    face(mb, F, u0, u1, zc, z1, 'ash')


def shell(M, rnd, S):
    WL, ST, WD, I, IN, G = M['walls'], M['stone'], M['wood'], M['iron'], M['interior'], M['ground']
    seg = lambda c, w, z0, zs, r=0.16: arch_outline(c - w / 2, c + w / 2, z0, zs, 'seg', r, n=8)
    rnd_arch = lambda c, w, z0, zs: arch_outline(c - w / 2, c + w / 2, z0, zs, 'round', n=12)
    low = lambda c: seg(c, 1.0, 1.75, 3.25)
    high = lambda c: arch_outline(c - 0.5, c + 0.5, 6.1, 7.95, 'flat')
    flat = lambda c: arch_outline(c - 0.5, c + 0.5, 6.1, 7.95, 'flat')
    cxs, wing = (10.9, 13.0, 15.1), (2.6, 5.4)
    left, right = wing, tuple(W - c for c in wing[::-1])
    # ---- the front: the wall behind the gatehouse, arched windows over it, square ones in the wings
    front_lo = [low(c) for c in left + right]
    front_up = [flat(c) for c in left] + [rnd_arch(c, 1.15, 7.0, 8.2) for c in cxs] + [flat(c) for c in right]
    for a, b, k in ((0, TX0 + BW, 0), (TX1 - BW, W, 2)):
        storey(WL, FT, a, b, 0, FLOOR2, front_lo[k:k + 2], 3.85)
    storey(WL, FT, 0, W, FLOOR2, ROOF, front_up, 9.0)
    for ol in front_lo:
        window(M, FT, ol, rnd)
    for ol in front_up:
        window(M, FT, ol, rnd, lit=True)
    for a, b in ((0, TX0), (TX1, W)):
        batter(WL, FT, a, b)
        cordon(ST, FT, a, b, 1.35)
        cordon(ST, FT, a, b, FLOOR2)
    CR0, CR1 = 11.1, 14.9                         # the crest: a corbelled bay of the parapet over the middle
    for a, b in ((0.7, CR0), (CR1, W - 0.7)):
        box(ST, FT, a, b, 0, 0.12, ROOF - 0.12, ROOF + 0.06, 'trim')
        battlement(WL, ST, FT, a, b, ROOF, out=0.04)
    corbels(ST, FT, CR0, CR1, ROOF - 0.32, out=0.42)
    battlement(WL, ST, FT, CR0, CR1, ROOF - 0.08, out=0.42, th=0.8, low=0.85, high=0.5, mw=0.8, gap=0.45)
    # ---- the gatehouse: its wall and arch, the arms over it between two short piers
    door = arch_outline(EX0, EX1, 0.0, EZ, 'round', n=10 if LOD['box'] else 16)
    GA, GB, GT = TX0 + BW, TX1 - BW, 5.05
    face(WL, FW, GA, GB, 0, GT, 'ash', [door])
    box(ST, FW, GA, GB, -TP, 0.12, GT, GT + 0.16, 'trim')
    box(WL, FW, 11.75, 14.25, -TP, -0.08, GT + 0.16, 6.72, 'ash')
    box(ST, FW, 11.65, 14.35, -TP, 0.02, 6.72, 6.86, 'trim')
    for c in (11.6, 14.4):
        box(WL, FW, c - 0.26, c + 0.26, -TP, 0.08, GT + 0.16, 6.45, 'ash')
        box(ST, FW, c - 0.33, c + 0.33, -TP, 0.15, 6.45, 6.6, 'trim')
    arms(M, FW.sub(0, -0.08, 0), 13.0, 5.98, 0.5)
    reveal(WL, FW, door, TP + T, 'ash_rv')
    for x0 in (TX0, TX1 - BW):                    # the buttresses, a sentry box on each
        FBt = Frame((0, -BP, 0), (1, 0, 0), (0, -1, 0))
        sides = ((FBt, x0, x0 + BW), (Frame((x0, 0, 0), (0, -1, 0), (-1, 0, 0)), 0, BP), (Frame((x0 + BW, -BP, 0), (0, 1, 0), (1, 0, 0)), 0, BP))
        for F, a, b in sides:
            P.quad(WL, F, a, b, 0, BTOP, 'ash')
            box(ST, F, a - 0.1 * (F is FBt), b + 0.1 * (F is FBt), 0, 0.1, BTOP - 0.2, BTOP, 'trim')
            if not LOD['box']:
                cordon(ST, F, a, b, 1.35, 0.07)
        bx(ST, x0, x0 + BW, -BP, 0, BTOP - 0.02, BTOP + 0.04, 'trim')
        batter(WL, FBt, x0, x0 + BW, 0.22)
        turret(M, x0 + BW / 2, -BP / 2 + 0.1, z0=BTOP + 0.1, z1=BTOP + 1.75, r=0.74)
    if not LOD['box']:                            # the arch: long stones, flush but for a joint
        R, cu, nv = (EX1 - EX0) / 2, 13.0, 13 if not LOD['far'] else 1
        for k in range(nv):
            a0, a1 = math.pi * k / nv + 0.01, math.pi * (k + 1) / nv - 0.01
            if LOD['far']:
                pts = [(cu + r * math.cos(math.pi * q / 8), EZ + r * math.sin(math.pi * q / 8)) for r in (R, R + 0.42) for q in range(9)]
                ST.add([FW(u, 0.05, z) for u, z in pts], [(q, q + 1, q + 10, q + 9) for q in range(8)], 'trim')
                break
            r1 = R + (0.52 if k == nv // 2 else 0.4)
            q = [(cu + r * math.cos(a), EZ + r * math.sin(a)) for r, a in ((R, a0), (r1, a0), (r1, a1), (R, a1))]
            prism(ST, FW, q, -0.02, 0.07 if k != nv // 2 else 0.12, 'trim')
    box(ST, FW, GA, GB, 0, 0.04, 4.5, 4.98, 'trim')
    text(I, FW.sub(0, 0.04, 0), 13.0, 4.62, 'POLICÍA NACIONAL REVOLUCIONARIA', 0.23, 'sign_k', width=3.95)
    # the station's own plate, enamelled, by the arch
    if not LOD['box']:
        FBt = Frame((0, -BP, 0), (1, 0, 0), (0, -1, 0))
        box(I, FBt, 15.35, 16.85, 0, 0.03, 1.75, 2.4, 'blue')
        if not LOD['far']:
            text(I, FBt.sub(0, 0.03, 0), 16.1, 2.13, 'ESTACIÓN', 0.15, 'enamel_w'); text(I, FBt.sub(0, 0.03, 0), 16.1, 1.86, 'DE POLICÍA', 0.15, 'enamel_w')
    # ---- the sides and the back
    side_l = [[seg(D - c, 0.9, 2.3, 3.2) for c in (12.9, 8.0, 3.0)], [high(D - c) for c in (12.6, 8.0, 3.4)]]
    side_l = [sorted(s, key=lambda o: o[0][0]) for s in side_l]
    sd = arch_outline(SDY0, SDY1, 0.0, 2.25, 'seg', 0.2, n=8)
    side_r = [[seg(3.4, 1.0, 1.75, 3.25), seg(7.4, 1.0, 1.75, 3.25), sd], [high(c) for c in (3.4, 8.0, 12.6)]]
    back = [[seg(c, 1.0, 2.0, 3.25) for c in (W - 16.6, W - 9.4)], [high(c) for c in (3.0, 7.7, 13.0, 18.3, 23.0)]]
    for F, L, (lo, up) in ((FL, D, side_l), (FR, D, side_r), (FB, W, back)):
        storey(WL, F, 0, L, 0, FLOOR2, lo, 3.85)
        storey(WL, F, 0, L, FLOOR2, ROOF, up, 8.25)
        for ol in lo:
            if ol is not sd:
                window(M, F, ol, rnd)
        for ol in up:
            window(M, F, ol, rnd, lit=True)
        if F is FR:
            batter(WL, F, 0, SDY0 - 0.2); batter(WL, F, SDY1 + 0.2, L)
            cordon(ST, F, 0, SDY0 - 0.2, 1.35); cordon(ST, F, SDY1 + 0.2, L, 1.35)
        else:
            batter(WL, F, 0, L); cordon(ST, F, 0, L, 1.35)
        cordon(ST, F, 0, L, FLOOR2)
        box(ST, F, 0.7, L - 0.7, 0, 0.12, ROOF - 0.12, ROOF + 0.06, 'trim')
        battlement(WL, ST, F, 0.7, L - 0.7, ROOF, out=0.04)
    reveal(WL, FR, sd, T, 'ash_rv')
    if not LOD['box']:
        surround(ST, FR, sd, 0.2)
    for x, y in ((0.35, 0.35), (W - 0.35, 0.35), (0.35, D - 0.35), (W - 0.35, D - 0.35)):
        turret(M, x, y)
    # ---- the roof: tiles, a water tank, the radio mast, a hut over the stair
    bx(G, T / 2, W - T / 2, T / 2, D - T / 2, ROOF - 0.04, ROOF, 'pave3')
    if not LOD['box']:
        bx(WL, 18.0, 21.4, 10.0, 13.6, ROOF, ROOF + 2.4, 'ash'); bx(ST, 17.85, 21.55, 9.85, 13.75, ROOF + 2.4, ROOF + 2.55, 'trim')
        P.quad(WD, Frame((18.0, 13.0, 0), (0, -1, 0), (-1, 0, 0)), 0.8, 1.7, ROOF, ROOF + 2.0, 'door', w=0.02)
        lathe(ST, Frame((5.5, 11.5, 0), (1, 0, 0), (0, 1, 0)), [(1.0, ROOF + 0.5), (1.05, ROOF + 0.6), (1.05, ROOF + 1.9), (0.9, ROOF + 2.05), (0.3, ROOF + 2.15), (0.3, ROOF + 2.25)], 16, 'coping')
        for a, b in ((4.8, 10.8), (6.2, 10.8), (4.8, 12.2), (6.2, 12.2)):
            bx(ST, a - 0.12, a + 0.12, b - 0.12, b + 0.12, ROOF, ROOF + 0.52, 'coping')
        for q in range(3):
            a = 2 * math.pi * q / 3
            beam3(I, (22.6 + 0.2 * math.cos(a), 5.0 + 0.2 * math.sin(a), ROOF), (22.6 + 0.14 * math.cos(a), 5.0 + 0.14 * math.sin(a), ROOF + 7.0), 0.03, 0.03, 'mast_r')
            if not LOD['far']:
                for k in range(14):
                    b = a + 2 * math.pi / 3
                    beam3(I, (22.6 + 0.18 * math.cos(a), 5.0 + 0.18 * math.sin(a), ROOF + k * 0.5), (22.6 + 0.18 * math.cos(b), 5.0 + 0.18 * math.sin(b), ROOF + k * 0.5 + 0.5), 0.014, 0.014, 'mast_r')
        for z, r in ((ROOF + 6.8, 0.5), (ROOF + 6.2, 0.7), (ROOF + 5.6, 0.9)):
            beam3(I, (22.6 - r, 5.0, z), (22.6 + r, 5.0, z), 0.025, 0.025, 'steel')
        for q in ((21.0, 3.6), (24.2, 3.6), (22.6, 7.2)):
            beam3(I, (q[0], q[1], ROOF), (22.6, 5.0, ROOF + 4.6), 0.012, 0.012, 'steel')
    # ---- the flag over the crest
    if not LOD['box']:
        fx, fy, z = 13.0, 0.5, ROOF
        lathe(I, Frame((fx, fy, 0), (1, 0, 0), (0, 1, 0)), [(0.06, z), (0.04, z + 6.4)], 6, 'enamel_w')
        lathe(I, Frame((fx, fy, 0), (1, 0, 0), (0, 1, 0)), [(0.0, z + 6.36), (0.09, z + 6.45), (0.0, z + 6.56)], 6, 'brass')
        flag(M['cloth'], Frame((fx, fy, 0), (0.94, -0.34, 0), (-0.34, -0.94, 0)), 0.06, z + 6.25, 2.6, 1.35, wave=0.16)
    # ---- the solids of the walls
    S += [(0, EX0, 0, T, None), (EX1, W, 0, T, None), (TX0, TX0 + BW, -BP, 0, BTOP + 3), (TX1 - BW, TX1, -BP, 0, BTOP + 3), (TX0 + BW, EX0, -TP, 0, 6.8), (EX1, TX1 - BW, -TP, 0, 6.8), (0, T, T, D - T, None), (0, W, D - T, D, None),
          (W - T, W, T, SDY0, None), (W - T, W, SDY1, D - T, None)]
    # ---- inside: plaster, cream over a green dado
    band = ((1.45, 'dado'),)
    face(WL, IT, T, W - T, 0, CEIL, 'plaster', front_lo[:2] + [door] + front_lo[2:], bands=band)
    face(WL, IL, T, D - T, 0, CEIL, 'plaster', side_l[0], bands=band)
    face(WL, IR, T, D - T, 0, CEIL, 'plaster', side_r[0], bands=band)
    face(WL, IB, T, W - T, 0, CEIL, 'plaster', back[0], bands=band)
    bx(WL, T, W - T, T, D - T, CEIL, CEIL + 0.05, 'plaster')
    if not LOD['far']:
        for y in (3.1, 5.6, 8.1, 10.6, 13.1):
            bx(WD, PX0 + PT, PX1, y - 0.11, y + 0.11, CEIL - 0.24, CEIL, 'door')
    return low


def tiles(mb, x0, x1, y0, y1, a, b, s=0.5, z=0.0):
    """A chequered floor laid square, the last row cut at the wall."""
    if LOD['far']:
        P.quad(mb, Frame((0, 0, z), (1, 0, 0), (0, 0, 1), (0, 1, 0)), x0, x1, y0, y1, a); return
    nx, ny = int(math.ceil((x1 - x0) / s - 1e-6)), int(math.ceil((y1 - y0) / s - 1e-6))
    F = Frame((0, 0, z), (1, 0, 0), (0, 0, 1), (0, 1, 0))
    for i in range(nx):
        for j in range(ny):
            P.quad(mb, F, x0 + i * s, min(x1, x0 + (i + 1) * s), y0 + j * s, min(y1, y0 + (j + 1) * s), a if (i + j) % 2 else b)


def partition(M, F, u0, u1, S, hole=None):
    """An inside wall from u0 to u1 on frame F (its face at w = 0, PT thick behind it), with a doorway `hole` (u0, u1, height)."""
    band = ((1.45, 'dado'),)
    ol = [arch_outline(hole[0], hole[1], 0.0, hole[2], 'flat')] if hole else []
    face(M['walls'], F, u0, u1, 0, CEIL, 'plaster', ol, bands=band)
    B = Frame(F(0, -PT, 0), F.X, -F.N)
    face(M['walls'], B, u0, u1, 0, CEIL, 'plaster', ol, bands=band)
    if ol:
        reveal(M['wood'], F, ol[0], PT, 'door')
        if not LOD['far']:
            for f in (F, B):
                for a, b in ((hole[0] - 0.1, hole[0]), (hole[1], hole[1] + 0.1)):
                    box(M['wood'], f, a, b, 0, 0.03, 0, hole[2] + 0.1, 'door')
                box(M['wood'], f, hole[0], hole[1], 0, 0.03, hole[2], hole[2] + 0.1, 'door')
    for a, b in ([(u0, hole[0]), (hole[1], u1)] if hole else [(u0, u1)]):
        q0, q1 = F(a, 0, 0), F(b, -PT, 0)
        S.append((min(q0.x, q1.x), max(q0.x, q1.x), min(q0.y, q1.y), max(q0.y, q1.y), CEIL))


def panel_door(M, F, u0, u1, h, mat='door'):
    """A shut panelled door on a wall's face, its frame and knob."""
    m = M['wood']
    box(m, F, u0, u1, 0, 0.03, 0, h, mat)
    if LOD['far']:
        return
    for a, b in ((u0 - 0.1, u0), (u1, u1 + 0.1)):
        box(m, F, a, b, 0, 0.055, 0, h + 0.1, mat)
    box(m, F, u0, u1, 0, 0.055, h, h + 0.1, mat)
    c = (u0 + u1) / 2
    for a, b in ((u0 + 0.1, c - 0.05), (c + 0.05, u1 - 0.1)):
        for za, zb in ((0.15, 0.85), (1.0, h - 0.15)):
            box(m, F, a, b, 0.03, 0.045, za, zb, mat)
    lathe(M['iron'], Frame(F(u1 - 0.07, 0.03, 1.0), F.X, F.Z, F.N), [(0.012, 0), (0.012, 0.04), (0.03, 0.05), (0.03, 0.075), (0.0, 0.085)], 8, 'brass')


def cells(M, rnd, S):
    """Two cells behind bars along the hall's left side (the second's gate stands open), and the shut store at the back."""
    I, WL, WD, CL, G = M['iron'], M['walls'], M['wood'], M['cloth'], M['ground']
    F = Frame((PX0 + 0.1, 0, 0), (0, 1, 0), (1, 0, 0))           # (u along y, w into the hall)
    ztop = 3.1
    ys = [(T, 5.4), (5.6, 10.4)]
    for y0, y1 in ((5.4, 5.6), (10.4, 10.6)):                    # the walls between them
        for yy, n in ((y0, -1), (y1, 1)):
            face(WL, Frame((0, yy, 0), (1, 0, 0), (0, n, 0)), T, PX0, 0, CEIL, 'plaster', bands=((1.45, 'dado'),))
        P.quad(WL, Frame((PX0, 0, 0), (0, 1, 0), (1, 0, 0)), y0, y1, 0, CEIL, 'plaster')
        S.append((T, PX0 + 0.1, y0, y1, CEIL))
    box(WL, F, T, 10.6, -0.1, 0.1, ztop, CEIL, 'plaster')
    for k, (y0, y1) in enumerate(ys):
        g0, g1 = (2.4, 3.5) if k == 0 else (7.4, 8.5)            # the gate
        for a, b in ((y0, g0), (g1, y1)):
            bars(I, F, a, b, 0.0, ztop, 0.0, step=0.125, r=0.011, cross=(0.02, 0.36, 0.7, 0.985))
            S.append((PX0 + 0.05, PX0 + 0.15, a, b, ztop))
        bars(I, F, g0, g1, 2.2, ztop, 0.0, step=0.125, r=0.011, cross=(0.03, 0.96))
        if not LOD['box']:
            for u in (g0, g1):
                box(I, F, u - 0.03, u + 0.03, -0.03, 0.03, 0, ztop, 'iron')
            ang = 0.0 if k == 0 else math.radians(100)
            GF = Frame(F(g0, 0, 0), F.X * math.cos(ang) + F.N * math.sin(ang), F.N * math.cos(ang) - F.X * math.sin(ang))
            L = g1 - g0 - 0.04
            bars(I, GF, 0.02, L, 0.06, 2.18, 0.0, step=0.125, r=0.011, cross=(0.0, 0.47, 1.0))
            for u in (0.04, L - 0.02):
                box(I, GF, u - 0.02, u + 0.02, -0.02, 0.02, 0.05, 2.18, 'iron')
            box(I, GF, L - 0.16, L, -0.05, 0.05, 0.96, 1.16, 'iron')
            lathe(I, Frame(GF(L - 0.08, 0.05, 1.06), GF.X, GF.Z, GF.N), [(0.02, 0), (0.02, 0.012)], 8, 'brass')
        if k == 0:
            S.append((PX0 + 0.05, PX0 + 0.15, g0, g1, 2.2))
        else:
            S.append((PX0 + 0.1, PX0 + 0.1 + 1.06, g0 - 0.2, g0, 2.2))
        # two iron bunks on chains, a bucket, a stool; the scratched days on the wall
        for z, yy in ((0.45, y1 - 0.9), (1.45, y1 - 0.9)) if k == 0 else ((0.45, y1 - 0.9),):
            bx(I, T + 0.15, T + 2.1, yy, yy + 0.8, z - 0.05, z, 'iron')
            bx(CL, T + 0.18, T + 2.07, yy + 0.03, yy + 0.77, z, z + 0.09, 'ticking')
            if not LOD['far']:
                bx(CL, T + 0.2, T + 0.55, yy + 0.1, yy + 0.7, z + 0.09, z + 0.17, 'sheet')
                bx(CL, T + 1.0, T + 2.09, yy + 0.01, yy + 0.79, z + 0.09, z + 0.115, 'blanket')
                for xx in (T + 0.3, T + 1.95):
                    beam3(I, (xx, yy, z - 0.02), (xx, yy + 0.8, z + 0.75), 0.012, 0.012, 'iron')
        S.append((T, T + 2.1, y1 - 0.9, y1, 0.55))
        if not LOD['far']:
            lathe(I, Frame((T + 0.45, y0 + 0.5, 0), (1, 0, 0), (0, 1, 0)), [(0.12, 0), (0.16, 0.3), (0.165, 0.31), (0.15, 0.3), (0.115, 0.02)], 12, 'zinc')
            B = Frame((3.4, y0 if k else y0, 0), (1, 0, 0), (0, 1, 0)) if k else Frame((0, 5.4, 0), (1, 0, 0), (0, -1, 0))
            for q in range(4):
                for t in range(4):
                    u = (0.0 if k else 4.2) + q * 0.32 + t * 0.05
                    P.bar(I, B, (u, 1.62), (u + 0.01, 1.76), 0.008, 0.001, 0.003, 'scratch')
                P.bar(I, B, ((0.0 if k else 4.2) + q * 0.32 - 0.02, 1.64), ((0.0 if k else 4.2) + q * 0.32 + 0.18, 1.74), 0.008, 0.001, 0.003, 'scratch')
        P.quad(G, Frame((0, 0, 0), (1, 0, 0), (0, 0, 1), (0, 1, 0)), T, PX0 + 0.1, y0, y1, 'cellfloor')
    partition(M, Frame((PX0 + PT, 0, 0), (0, 1, 0), (1, 0, 0)), 10.6, D - T, S)
    panel_door(M, Frame((PX0 + PT, 0, 0), (0, 1, 0), (1, 0, 0)), 12.4, 13.4, 2.15)
    if not LOD['far']:
        text(I, Frame((PX0 + PT, 0, 0), (0, -1, 0), (1, 0, 0)), -12.9, 2.42, 'PRIVADO', 0.1, 'sign_k', depth=0.008)


def hall(M, rnd, S):
    WL, WD, I, IN, G, CL = M['walls'], M['wood'], M['iron'], M['interior'], M['ground'], M['cloth']
    tiles(G, PX0 + 0.1, PX1, T, D - T, 'tile_a', 'tile_b')
    P.quad(G, Frame((0, 0, 0.004), (1, 0, 0), (0, 0, 1), (0, 1, 0)), EX0, EX1, -TP, T, 'step')
    # the arch's iron gate: two grilled leaves, folded back into the hall
    for xj, sg in ((EX0, 1), (EX1, -1)):
        F = Frame((xj + sg * 0.02, T, 0), (0, 1, 0), (sg, 0, 0))
        top = lambda u: EZ + 1.6 * math.sqrt(max(0.0, 1 - ((1.6 - u) / 1.6) ** 2))
        if not LOD['box']:
            n = 11 if not LOD['far'] else 5
            for k in range(n):
                u = 0.05 + k * 1.5 / (n - 1)
                box(I, F, u - 0.012, u + 0.012, 0.0, 0.024, 0.05, top(u), 'iron')
            for z in (0.1, 1.05, EZ):
                box(I, F, 0.03, 1.57, -0.005, 0.03, z - 0.025, z + 0.025, 'iron')
            pts = [(0.05 + 1.5 * k / 6, top(0.05 + 1.5 * k / 6)) for k in range(7)]
            for a, b in zip(pts, pts[1:]):
                P.bar(I, F, a, b, 0.04, -0.005, 0.03, 'iron')
        S.append((min(xj, xj + sg * 0.1), max(xj, xj + sg * 0.1), T, T + 1.58, EZ + 1))
    # the duty desk across the back of the hall: a high panelled counter, the way behind it at its right end
    x0, x1, y0, y1 = 9.4, 15.6, 9.6, 10.3
    bx(WD, x0, x1, y0, y0 + 0.08, 0.0, 1.12, 'door'); bx(WD, x0, x0 + 0.08, y0, y1 + 1.2, 0.0, 1.12, 'door')
    bx(WD, x0 - 0.06, x1 + 0.05, y0 - 0.08, y1, 1.12, 1.17, 'oak'); bx(WD, x0 - 0.06, x0 + 0.5, y1, y1 + 1.22, 1.12, 1.17, 'oak')
    bx(WD, x0 + 0.08, x1, y0 + 0.08, y1 + 0.15, 0.7, 0.74, 'oak'); bx(WD, x1 - 0.06, x1, y0, y1 + 0.15, 0.0, 1.12, 'door')
    S += [(x0, x1, y0 - 0.05, y1 + 0.1, 1.17), (x0, x0 + 0.5, y1 + 0.1, y1 + 1.2, 1.17)]
    if not LOD['far']:
        F = Frame((x0, y0, 0), (1, 0, 0), (0, -1, 0))
        n = 7
        for k in range(n):
            a, b = 0.1 + k * (x1 - x0 - 0.1) / n, (k + 1) * (x1 - x0 - 0.1) / n
            box(WD, F, a, b, 0, 0.025, 0.2, 1.0, 'door'); box(WD, F, a + 0.07, b - 0.07, 0.025, 0.04, 0.27, 0.93, 'door')
        box(WD, F, 0, x1 - x0, 0, 0.05, 0, 0.12, 'door')
        typewriter(I, 13.9, y0 + 0.5, 1.17, 0)
        telephone(I, 10.9, y0 + 0.3, 1.17, 0.3); telephone(I, 11.3, y0 + 0.36, 1.17, 0.1)
        obox(I, (12.5, y0 + 0.3), 0.26, 0.19, 1.17, 1.2, 0.04, 'ledger'); obox(I, (12.5, y0 + 0.3), 0.245, 0.175, 1.2, 1.206, 0.04, 'paper')
        # the desk lamp
        lx, ly = 15.1, y0 + 0.35
        lathe(I, Frame((lx, ly, 1.17), (1, 0, 0), (0, 1, 0)), [(0.09, 0), (0.09, 0.02), (0.015, 0.04), (0.012, 0.36)], 10, 'brass')
        prism(I, Frame((lx, ly, 1.17), (0, 1, 0), (1, 0, 0)), [(-0.09, 0.36), (0.09, 0.36), (0.05, 0.44), (-0.05, 0.44)], -0.16, 0.16, 'enamel_g')
        box(M['glass'], Frame((lx, ly, 1.17), (1, 0, 0), (0, 1, 0)), -0.14, 0.14, -0.05, 0.05, 0.345, 0.358, 'lampglass')
        # its plate on the counter
        box(I, F, 2.5, 3.7, -0.02, 0.0, 1.17, 1.32, 'enamel_w'); text(I, F, 3.1, 1.205, 'OFICIAL DE GUARDIA', 0.08, 'sign_k', depth=0.004, width=1.1)
        chair(M, 12.6, 11.2, 0.15); chair(M, 14.2, 11.1, -0.3)
    # the back wall: steel cabinets, the map of the city, the clock, the keys, the flag on its staff
    BW = Frame((0, D - T, 0), (1, 0, 0), (0, -1, 0))
    cabinet(M, 9.9, D - T - 0.62, 1.84, 0.6, 1.35, S, '-y')
    cabinet(M, 14.4, D - T - 0.5, 1.4, 0.48, 1.9, S, '-y', drawers=1)
    if not LOD['far']:
        city_map(M, BW, 13.05, 2.15, 2.0, 1.3, rnd)
        lathe(WD, Frame(BW(13.05, 0, 3.35), BW.X, BW.Z, BW.N), [(0.24, 0), (0.24, 0.05), (0.2, 0.07)], 20, 'door')
        lathe(I, Frame(BW(13.05, 0.05, 3.35), BW.X, BW.Z, BW.N), [(0.205, 0), (0.205, 0.022)], 20, 'enamel_w')
        CK = BW.sub(13.05, 0.074, 3.35)
        for k in range(12):
            a = math.pi * k / 6
            P.bar(I, CK, (0.155 * math.sin(a), 0.155 * math.cos(a)), (0.185 * math.sin(a), 0.185 * math.cos(a)), 0.012, 0, 0.002, 'paint_k')
        P.bar(I, CK, (0, 0), (0.09, 0.05), 0.014, 0, 0.004, 'paint_k'); P.bar(I, CK, (0, 0), (-0.02, 0.15), 0.01, 0, 0.004, 'paint_k')
        frame_on_wall(M, BW, 16.6, 1.75, 0.7, 0.5, 'dado')
        for r in range(2):
            for k in range(6):
                u, z = 16.33 + k * 0.108, 1.9 - r * 0.23
                box(I, BW, u - 0.004, u + 0.004, 0.03, 0.05, z, z + 0.01, 'brass'); box(I, BW, u - 0.012, u + 0.012, 0.035, 0.042, z - 0.1, z, 'chrome')
        lathe(I, Frame((8.3, 14.7, 0), (1, 0, 0), (0, 1, 0)), [(0.2, 0), (0.2, 0.05), (0.03, 0.1), (0.022, 2.5), (0.05, 2.56), (0.0, 2.68)], 10, 'brass')
        flag(CL, Frame((8.3, 14.7, 0), (0.55, -0.83, 0), (0.83, 0.55, 0)), 0.03, 2.42, 1.0, 0.66, wave=0.13)
    # the waiting side: benches, the notice board with its papers, a fire bucket
    bench(M, PX1 - 0.55, PX1 - 0.02, 1.4, 4.4, S, 'x1'); bench(M, PX1 - 0.55, PX1 - 0.02, 5.4, 8.4, S, 'x1')
    RW = Frame((PX1, 0, 0), (0, -1, 0), (-1, 0, 0))
    if not LOD['far']:
        frame_on_wall(M, RW, -2.9, 1.85, 2.0, 1.1, 'cork')
        for k in range(9):
            u, z = -3.75 + (k % 5) * 0.42 + rnd.uniform(-0.05, 0.05), 2.12 - (k // 5) * 0.52 + rnd.uniform(-0.05, 0.05)
            w, h = rnd.choice(((0.105, 0.148), (0.148, 0.2), (0.12, 0.16)))
            t = rnd.uniform(-0.05, 0.05)
            C = Frame(RW(u, 0.036, z), RW.X * math.cos(t) + V((0, 0, 1)) * math.sin(t), RW.N, V((0, 0, 1)) * math.cos(t) - RW.X * math.sin(t))
            box(I, C, -w, w, 0, 0.003, -h, h, 'paper' if k % 3 else 'paper_y')
            if k in (1, 6):              # a wanted man: his photograph over the lines
                box(I, C, -w * 0.6, w * 0.6, 0.003, 0.005, -h * 0.1, h * 0.75, 'photo'); lathe(I, Frame(C(0, 0.005, h * 0.38), C.X, C.Z, C.N), [(w * 0.27, 0), (w * 0.27, 0.001)], 10, 'skin')
                box(I, C, -w * 0.45, w * 0.45, 0.005, 0.006, -h * 0.1, h * 0.12, 'photo_l')
            for q in range(4):
                zz = -h * (0.25 + 0.17 * q)
                box(I, C, -w * 0.8, w * (0.8 - 0.3 * (q == 3)), 0.003, 0.004, zz - 0.004, zz + 0.004, 'ink')
        text(I, RW, -2.9, 2.5, 'AVISOS', 0.11, 'sign_k', depth=0.008)
        text(I, RW, -11.2, 2.48, 'OFICINA', 0.1, 'sign_k', depth=0.008)
        for k in range(2):
            lathe(I, Frame((18.5, 9.1 + k * 0.4, 0), (1, 0, 0), (0, 1, 0)), [(0.1, 0), (0.14, 0.28), (0.145, 0.29), (0.13, 0.27), (0.0, 0.24)], 12, 'paint_r')
    for x, y in ((10.3, 4.35), (15.7, 4.35), (10.3, 11.8), (15.7, 11.8)):
        globe(M, x, y)
    fan(M, 13.0, 4.35, 0.4); fan(M, 13.0, 8.9, 1.1)


def city_map(M, F, u, z, w, h, rnd):
    """The framed plan of the city: the sea, the bay, the streets, the pins."""
    I = M['iron']
    frame_on_wall(M, F, u, z, w, h, 'map_land')
    C = F.sub(u, 0.034, z)
    pts = [(-w / 2, h / 2), (-w / 2, 0.26), (-0.55, 0.3), (-0.2, 0.36), (0.2, 0.42), (0.42, 0.34), (0.5, 0.1), (0.42, -0.12), (0.62, -0.28), (0.85, -0.1), (0.7, 0.12), (0.62, 0.36), (w / 2, 0.3), (w / 2, h / 2)]
    top = [(p[0], h / 2) for p in pts]
    for i in range(1, len(pts) - 2):
        a, b = pts[i], pts[i + 1]
        if b[0] >= a[0] - 1e-6:
            I.add([C(a[0], 0, a[1]), C(b[0], 0, b[1]), C(b[0], 0, h / 2), C(a[0], 0, h / 2)], [(0, 1, 2, 3)], 'map_sea')
    I.add([C(x, 0.001, y) for x, y in ((0.5, 0.1), (0.42, -0.12), (0.62, -0.28), (0.85, -0.1), (0.7, 0.12), (0.62, 0.36), (0.5, 0.36))], [(0, 1, 2, 3, 4, 5, 6)], 'map_sea')
    for k in range(9):
        P.bar(I, C, (-0.95 + k * 0.15, -0.6), (-0.8 + k * 0.15, 0.24), 0.005, 0, 0.002, 'ink')
        P.bar(I, C, (-0.95, -0.55 + k * 0.095), (0.36, -0.5 + k * 0.095), 0.005, 0, 0.002, 'ink')
    for k in range(9):
        a, b = rnd.uniform(-0.85, 0.3), rnd.uniform(-0.5, 0.22)
        lathe(I, Frame(C(a, 0, b), C.X, C.Z, C.N), [(0.013, 0), (0.016, 0.014), (0.0, 0.02)], 6, 'paint_r')


def office(M, rnd, S):
    I, WD, G = M['iron'], M['wood'], M['ground']
    partition(M, Frame((PX1, 0, 0), (0, -1, 0), (-1, 0, 0)), -(D - T), -T, S, hole=(-11.8, -10.6, 2.25))
    tiles(G, PX1, W - T, T, D - T, 'tile_c', 'tile_d')
    P.quad(G, Frame((0, 0, 0.004), (1, 0, 0), (0, 0, 1), (0, 1, 0)), W - T, W + 0.3, SDY0, SDY1, 'step')
    # the side door, open against the wall inside
    F = Frame((W - T, SDY0, 0), (-0.08, -1, 0), (-1, 0.08, 0))
    box(WD, F, 0, 1.36, 0.0, 0.05, 0.02, 2.3, 'door')
    S.append((W - T - 0.18, W - T, SDY0 - 1.36, SDY0, 2.3))
    desk(M, 20.2, 21.8, 3.0, 3.8, S, rnd, 1)
    desk(M, 22.6, 24.2, 7.0, 7.8, S, rnd, 1)
    cabinet(M, PX1 + PT + 0.02, 4.9, 0.55, 1.4, 1.35, S, '+x')
    cabinet(M, 19.4, D - T - 0.55, 1.4, 0.53, 1.35, S, '-y')
    # the rifles in their locked rack on the back wall
    BW = Frame((0, D - T, 0), (1, 0, 0), (0, -1, 0))
    x0, x1 = 21.6, 24.6
    S.append((x0, x1, D - T - 0.4, D - T, 2.0))
    if LOD['far']:
        box(WD, BW, x0, x1, 0, 0.4, 0, 2.0, 'door')
    else:
        box(WD, BW, x0, x1, 0, 0.04, 0, 2.0, 'door')
        for a, b in ((x0, x0 + 0.05), (x1 - 0.05, x1)):
            box(WD, BW, a, b, 0, 0.38, 0, 2.0, 'door')
        for z0, z1, w in ((0, 0.5, 0.38), (1.94, 2.0, 0.38), (1.22, 1.27, 0.2)):
            box(WD, BW, x0, x1, 0, w, z0, z1, 'door')
        for k in range(12):
            u = x0 + 0.2 + k * 0.236
            Rf = Frame(BW(u, 0.16, 0.5), V((0, 0, 1)), BW.X, BW.N)      # (u up the rifle, w across, z out of the wall)
            prism(WD, Frame(BW(u, 0, 0.5), BW.N, BW.X), [(0.1, 0.0), (0.23, 0.0), (0.21, 0.3), (0.19, 0.42), (0.17, 0.95), (0.13, 0.95), (0.12, 0.42), (0.13, 0.3)], -0.022, 0.022, 'oak')
            beam3(I, BW(u, 0.155, 0.85), BW(u, 0.155, 1.72), 0.02, 0.02, 'gun')
            box(I, BW, u - 0.02, u + 0.02, 0.12, 0.2, 0.92, 1.12, 'gun')
            beam3(I, BW(u, 0.14, 1.0), BW(u + 0.06, 0.17, 0.96), 0.012, 0.012, 'gun')
        for z in (0.75, 1.55):
            box(I, BW, x0, x1, 0.33, 0.345, z - 0.015, z + 0.015, 'iron')
        box(I, BW, (x0 + x1) / 2 - 0.04, (x0 + x1) / 2 + 0.04, 0.345, 0.38, 1.49, 1.6, 'brass')
        frame_on_wall(M, Frame((W - T, 0, 0), (0, 1, 0), (-1, 0, 0)), 5.4, 1.95, 0.9, 0.65, 'paper_y')
    globe(M, 21.0, 4.2); globe(M, 23.2, 9.6); globe(M, 21.2, 13.0)
    fan(M, 22.3, 6.0, 0.7)


# ------------------------------------------------------------------ the yard
def yard(M, rnd, S):
    WL, ST, I, WD, G = M['walls'], M['stone'], M['iron'], M['wood'], M['ground']
    pt = 0.35
    # concrete slabs
    F0 = Frame((0, 0, 0), (1, 0, 0), (0, 0, 1), (0, 1, 0))
    if LOD['far']:
        P.quad(G, F0, W, LA, 0, LB, 'pave0')
    else:
        P.quad(G, F0.sub(0, -0.006, 0), W, LA, 0, LB, 'joint')
        nx, ny = 6, 7
        for i in range(nx):
            for j in range(ny):
                a, b = W + (LA - W) * i / nx, LB * j / ny
                P.quad(G, F0, a + 0.012, a + (LA - W) / nx - 0.012, b + 0.012, b + LB / ny - 0.012, f'pave{rnd.randrange(4)}')
    P.quad(G, F0, 0, W, D, LB, 'pave1')                                # (the strip behind the building)
    # the walls: along the street with the gateway, down the right, along the back
    for a, b in ((W, GX0), (GX1, LA)):
        F = Frame((0, 0, 0), (1, 0, 0), (0, -1, 0))
        box(WL, F, a, b, -pt, 0, 0, WALL_H, 'ash'); batter(WL, F, a, b, 0.2, 0.9)
        cordon(ST, F, a, b, 0.9, 0.06); battlement(WL, ST, F, a + 0.1, b - 0.1, WALL_H, out=0.0, th=pt, low=0.12, high=0.5, mw=1.3, gap=0.5)
        S.append((a, b, 0, pt, 3.6))
    F = Frame((LA, 0, 0), (0, 1, 0), (1, 0, 0))
    box(WL, F, 0, LB, -pt, 0, 0, WALL_H, 'ash'); battlement(WL, ST, F, 0.1, LB - 0.1, WALL_H, out=0.0, th=pt, low=0.12, high=0.5, mw=1.3, gap=0.5)
    S.append((LA - pt, LA, 0, LB, 3.6))
    F = Frame((LA, LB, 0), (-1, 0, 0), (0, 1, 0))
    box(WL, F, 0, LA - W, -pt, 0, 0, WALL_H, 'ash'); battlement(WL, ST, F, 0.1, LA - W - 0.1, WALL_H, out=0.0, th=pt, low=0.12, high=0.5, mw=1.3, gap=0.5)
    S.append((W, LA, LB - pt, LB, 3.6))
    # the gate piers with their lamps, the iron leaves swung in
    for x in (GX0, GX1):
        a, b = (x - 0.7, x) if x == GX0 else (x, x + 0.7)
        F = Frame((0, 0, 0), (1, 0, 0), (0, -1, 0))
        box(WL, F, a, b, -0.5, 0.18, 0, 3.5, 'ash'); box(ST, F, a - 0.08, b + 0.08, -0.58, 0.26, 3.5, 3.66, 'trim'); box(ST, F, a - 0.05, b + 0.05, -0.55, 0.24, 0, 0.45, 'trim')
        S.append((a, b, -0.18, 0.5, 3.6))
        c = ((a + b) / 2, 0.16)
        L = Frame((c[0], c[1], 3.66), (1, 0, 0), (0, 1, 0))
        lathe(I, L, [(0.12, 0), (0.05, 0.1), (0.05, 0.2), (0.1, 0.25)], 10, 'iron')
        lathe(M['glass'], L, [(0.1, 0.25), (0.2, 0.36), (0.22, 0.48), (0.16, 0.62), (0.0, 0.69)], 12, 'lampglass')
        LIGHTS.append((round(c[0], 2), round(c[1], 2), 4.1))
        sg = 1 if x == GX0 else -1
        GF = Frame((x + sg * 0.06, 0.5, 0), (sg * 0.06, 1, 0), (sg, -0.06 * 1, 0))
        if not LOD['box']:
            bars(I, GF, 0.0, 2.4, 0.1, 2.55, 0.0, step=0.14, r=0.012, cross=(0.0, 0.4, 0.97))
            for u in (0.0, 2.4):
                box(I, GF, u - 0.03, u + 0.03, -0.03, 0.03, 0.06, 2.7, 'iron')
            if not LOD['far']:
                P.bar(I, GF, (0, 0.12), (2.4, 1.08), 0.03, -0.01, 0.01, 'iron')
                for k in range(1, 17):
                    u = 2.4 * k / 17
                    I.add([GF(u - 0.025, 0, 2.55), GF(u + 0.025, 0, 2.55), GF(u, 0, 2.72)], [(0, 1, 2)], 'iron')
        S.append((min(x, x + sg * 0.25), max(x, x + sg * 0.25), 0.5, 2.9, 2.6))
    text(I, Frame((0, 0, 0), (1, 0, 0), (0, -1, 0)), (GX1 + 0.7 + LA) / 2, 1.8, 'ENTRADA DE VEHÍCULOS', 0.24, 'sign_k', width=4.6)
    # the carport: posts, a tin roof falling to the wall, a white-lined bay for each patrol car
    y0, y1, xa, xb = 4.2, 15.4, 33.9, LA - pt
    for y in (y0 + 0.15, (y0 + y1) / 2, y1 - 0.15):
        cyl(I, (xa + 0.12, y), 0.06, 0, 3.0, 'steel_g', 8); beam3(I, (xa, y, 3.03), (xb, y, 2.62), 0.07, 0.12, 'steel_g')
        S.append((xa + 0.05, xa + 0.19, y - 0.07, y + 0.07, 3.0))
    n = 2 if LOD['box'] else 12 if LOD['far'] else 90
    pts = []
    for i in range(n + 1):
        y = y0 - 0.2 + (y1 - y0 + 0.4) * i / n
        dz = 0.025 if i % 2 else 0.0
        pts += [(xa - 0.25, y, 3.13 + dz), (xb, y, 2.7 + dz)]
    M['iron'].add(pts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)], 'zinc')
    if not LOD['far']:
        for k in range(4):
            y = 4.5 + k * 3.55
            P.quad(G, F0.sub(0, 0.006, 0), xa + 0.1, xb - 0.1, y - 0.05, y + 0.05, 'line')
        cyl(I, (39.1, 3.3), 0.29, 0, 0.88, 'drum_b', 14); cyl(I, (38.45, 3.2), 0.29, 0, 0.88, 'drum_g', 14)
        for k in range(3):
            lathe(I, Frame((39.05, 2.35, 0.19 * k), (1, 0, 0), (0, 1, 0)), [(0.2, 0.02), (0.32, 0.0), (0.36, 0.05), (0.36, 0.13), (0.32, 0.18), (0.2, 0.16)], 14, 'rubber')
    S += [(38.15, 39.4, 2.9, 3.6, 0.9), (38.7, 39.4, 2.0, 2.7, 0.6)]
    CARS.extend([['police', 36.7, 6.28, 0.0], ['police', 36.7, 9.82, math.pi], ['police', 30.4, 11.6, -math.pi / 2]])     # (nose in, nose out, ready to go)
    # the sentry's box inside the gate, striped blue and white
    x, y, s = 27.05, 1.5, 0.55
    for q, (a, b, c, d) in enumerate(((x - s, x + s, y - s, y - s + 0.05), (x - s, x - s + 0.05, y - s, y + s), (x - s, x + s, y + s - 0.05, y + s))):
        bx(WD, a, b, c, d, 0, 2.2, 'box_white')
        if not LOD['far']:
            for z in (0.35, 0.95, 1.55):
                bx(WD, a - 0.006, b + 0.006, c - 0.006, d + 0.006, z, z + 0.3, 'box_blue')
    bx(WD, x - s, x + s, y - s, y + s, 0, 0.05, 'door')
    r = s + 0.14
    WD.add([(x - r, y - r, 2.2), (x + r, y - r, 2.2), (x + r, y + r, 2.2), (x - r, y + r, 2.2), (x, y, 2.75)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)], 'box_blue')
    S.append((x - s, x - s + 0.1, y - s, y + s, 2.2)); S.append((x - s, x + s, y - s, y - s + 0.1, 2.2)); S.append((x - s, x + s, y + s - 0.1, y + s, 2.2))
    # lamps on the building's side, over the door and the yard
    lantern(M, FR, SDY0 - 0.55, 2.7, blue=True); lantern(M, FR, 5.4, 3.7, blue=False, out=0.6)


def skirt(M):
    """The foundation, six metres down, for a lot on a slope."""
    G = M['walls']
    for F, L in ((FT, LA), (Frame((0, LB, 0), (0, -1, 0), (-1, 0, 0)), LB), (Frame((LA, 0, 0), (0, 1, 0), (1, 0, 0)), LB), (Frame((LA, LB, 0), (-1, 0, 0), (0, 1, 0)), LA)):
        P.quad(G, F, 0, L, -6.0, 0.0, 'plinth', w=-0.01)


def build(hid=ID):
    LIGHTS.clear(); CARS.clear(); INDOOR.clear()
    rnd = random.Random(1939)
    M = {k: MB(hid + '_' + k) for k in H.KEYS}
    S = []
    skirt(M)
    shell(M, rnd, S)
    cells(M, rnd, S)
    hall(M, rnd, S)
    office(M, rnd, S)
    yard(M, rnd, S)
    for u in (TX0 + BW / 2, TX1 - BW / 2):
        lantern(M, Frame((0, -BP, 0), (1, 0, 0), (0, -1, 0)), u, 3.0)
    globe(M, 3.8, 3.0, 3.6); globe(M, 3.8, 8.0, 3.6)
    return M, LA, ROOF + 1.3, S
