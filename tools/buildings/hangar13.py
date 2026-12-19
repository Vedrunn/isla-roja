# Buildings 13 to 17: the brick hangars of the Almacenes del Puerto (the user's photo of a row of gabled brick sheds: a gable to every
# bay, brick piers between the bays, a big segmental-arched door in each (steel roller shutters, one of cream timber), a corbelled band
# under the gables, a number plate over every door), and the yard they stand round (building18, El Patio).
# Each hangar is its own model, open through one or two of its doors, with its own interior:
#   building13  doors 1-4  "Taller Mecánico"     a garage: a car up on a two-post lift, another with its bonnet up, an engine on a hoist,
#                                              tyres, drums, benches, a pegboard of tools, the foreman's glazed office
#   building14  doors 5-7  "Almacén de Azúcar"   the sugar store: jute sacks stacked on pallets, a forklift, a platform scale, sack trucks
#   building15  doors 8-10 "Bodega de Ron"       the rum store: barrel racks three high, pyramids of casks, two great vats, a copper still
#   building16  doors 11-14 "Taller Ferroviario"  the railway shop: a track down bay 2 to its buffer stop, a gantry crane, lathe,
#                                              drill press, the steel rack, an anvil
#   building17  doors 15-17 "Varadero"            the boat shed: a fishing boat on its cradle, a hull in frame, timber, nets, buoys, oars
# Frame: x from 0 to L along the front, seen from the yard left to right; the front (with the doors) on y = 0 facing -y; the hangar runs
# back to y = D; z up from the floor. build(hid) returns the mesh builders and the solid boxes [x0, x1, y0, y1] (herobuildings.js MODELS).
import math, random
from geo import V, MB, Frame, box, prism, lathe, arch_outline, arch_top, ring, offset_outline
import parts as P
import yardkit as K

KEYS = ('walls', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior', 'ground', 'cloth')
BW = 8.0           # a bay (pier to pier)
D = 28.0           # depth
T = 0.36           # wall thickness
EZ = 6.3           # eaves (the corbel band's top, the gables' foot)
PITCH = 0.62       # roof slope (rise / run)
AZ = EZ + BW / 2 * PITCH   # gable apex
DW, DZ, DR = 4.4, 4.55, 0.55   # door: width, springing, rise of its segmental arch
PIER, PIER_P = 0.72, 0.2       # pier width and projection
NY = 6             # trusses down the depth (NY - 1 of them): inside, the side walls' pilasters under them; a window between each pair
ZR = 5.45          # the crane runways' height (the beams' middle), over the side windows' arches and under the trusses
LOD = {'far': False, 'box': False}

HANGARS = {
    'building13': dict(name='Taller Mecánico', num=1, bays=4, doors='ooro', seed=131, theme='garage', office=True),
    'building14': dict(name='Almacén de Azúcar', num=5, bays=3, doors='rot', seed=141, theme='sugar', office=False),
    'building15': dict(name='Bodega de Ron', num=8, bays=3, doors='tor', seed=151, theme='rum', office=False),
    'building16': dict(name='Taller Ferroviario', num=11, bays=4, doors='roor', seed=161, theme='rail', office=False),
    'building17': dict(name='Varadero', num=15, bays=3, doors='ror', seed=171, theme='boat', office=False),
}
SEVEN = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg'}


def mbs(h):
    mb = {k: MB(h + '_' + k) for k in KEYS}
    return mb, [mb[k] for k in KEYS]


FR = Frame((0, 0, 0), (1, 0, 0), (0, -1, 0))          # the front, outer face: F(u, w, z) = (u, -w, z)
FI = Frame((0, T, 0), (1, 0, 0), (0, 1, 0))           # the front, inner face (w into the hangar)


def bx(mb, x0, x1, y0, y1, z0, z1, mat):
    """An axis-aligned box in model coordinates."""
    box(mb, Frame((0, 0, 0), (1, 0, 0), (0, 1, 0)), x0, x1, y0, y1, z0, z1, mat)


def obox(mb, c, hx, hy, z0, z1, ang, mat):
    """A box turned by ang about z, its centre c (x, y)."""
    ca, sa = math.cos(ang), math.sin(ang)
    F = Frame((c[0], c[1], 0), (ca, sa, 0), (-sa, ca, 0))
    box(mb, F, -hx, hx, -hy, hy, z0, z1, mat)


def beam3(mb, p0, p1, wd, ht, mat, up=V((0, 0, 1))):
    """A square bar from p0 to p1 (3D), wd wide and ht deep (ht along `up`)."""
    p0, p1 = V(p0), V(p1)
    X = p1 - p0
    L = X.length
    if L < 1e-5:
        return
    X /= L
    Z = (up - X * up.dot(X))
    if Z.length < 1e-4:
        Z = V((1, 0, 0)) - X * X.x
    Z.normalize()
    Y = Z.cross(X)
    F = Frame(p0, X, Y, Z)
    box(mb, F, 0, L, -wd / 2, wd / 2, -ht / 2, ht / 2, mat)


def ibeam(mb, p0, p1, h, w, mat):
    """A steel I-beam from p0 to p1 (horizontal-ish): two flanges and a web."""
    p0, p1 = V(p0), V(p1)
    X = (p1 - p0)
    L = X.length
    X /= L
    Zw = V((0, 0, 1))
    Z = (Zw - X * Zw.dot(X)).normalized()
    Y = Z.cross(X)
    F = Frame(p0, X, Y, Z)
    tf, tw = 0.02, 0.012
    box(mb, F, 0, L, -w / 2, w / 2, h / 2 - tf, h / 2, mat)
    box(mb, F, 0, L, -w / 2, w / 2, -h / 2, -h / 2 + tf, mat)
    if not LOD['far']:
        box(mb, F, 0, L, -tw, tw, -h / 2 + tf, h / 2 - tf, mat)


def cyl(mb, c, r, z0, z1, mat, seg=12, axis='z', cap=True):
    """A plain cylinder: along z at c (x, y), or along x / y from z0 to z1 (then c = (the other two coordinates))."""
    if axis == 'z':
        F = Frame((c[0], c[1], 0), (1, 0, 0), (0, 1, 0))
    elif axis == 'x':
        F = Frame((0, c[0], c[1]), (0, 1, 0), (0, 0, 1), (1, 0, 0))
    else:
        F = Frame((c[0], 0, c[1]), (1, 0, 0), (0, 0, 1), (0, 1, 0))
    lathe(mb, F, [(r, z0), (r, z1)], seg, mat, cap=cap)


# ------------------------------------------------------------------ walls
def face(mb, F, u0, u1, z0, z1, mat, holes=(), bands=()):
    """A wall face from u0 to u1, z0 to z1, with openings (outlines from arch_outline, side by side), split into horizontal bands at
    the heights `bands` [(z, material below)] (a whitewashed dado inside)."""
    def strip(a, b, za, zb):
        cuts = [za] + [z for z, _ in bands if za < z < zb] + [zb]
        for i in range(len(cuts) - 1):
            m = mat
            for z, mb_ in bands:
                if cuts[i] < z - 1e-4:
                    m = mb_
                    break
            P.quad(mb, F, a, b, cuts[i], cuts[i + 1], m)
    u = u0
    for ol in sorted(holes, key=lambda o: o[0][0]):
        ou0, ou1, oz0, zs = ol[0][0], ol[1][0], ol[0][1], ol[2][1]
        strip(u, ou0, z0, z1)
        if oz0 > z0 + 1e-4:
            strip(ou0, ou1, z0, oz0)
        arch = ol[2:]
        pts = []
        for uu, zz in arch:
            pts.append(F(uu, 0, zz))
            pts.append(F(uu, 0, z1))
        mb.add(pts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(arch) - 1)], mat)
        u = ou1
    strip(u, u1, z0, z1)


def reveal(mb, F, ol, depth, mat, sill_mat=None):
    """The opening's reveal through the wall (and its sill at the bottom)."""
    prism(mb, F, ol, -depth, 0.0, mat, caps=False)


def gable(mb, F, u0, u1, z0, mat, w=0.0):
    cu = (u0 + u1) / 2
    mb.add([F(u0, w, z0), F(u1, w, z0), F(cu, w, z0 + (u1 - u0) / 2 * PITCH)], [(0, 1, 2)], mat)


def coping(mb, F, u0, u1, z0, w0, w1, mat):
    """The concrete coping along a gable's two slopes, a kneeler at each foot and a block at the apex."""
    cu, ztop = (u0 + u1) / 2, z0 + (u1 - u0) / 2 * PITCH
    th = 0.14
    for a, b in (((u0 - 0.12, z0 - 0.12 * PITCH), (cu, ztop)), ((cu, ztop), (u1 + 0.12, z0 - 0.12 * PITCH))):
        P.bar(mb, F, (a[0], a[1] + th / 2 * 1.18), (b[0], b[1] + th / 2 * 1.18), th, w0, w1, mat)
    for uu in (u0, u1):
        box(mb, F, uu - 0.36, uu + 0.36, w0 - 0.02, w1 + 0.04, z0 - 0.35, z0 + 0.12, mat)
    box(mb, F, cu - 0.2, cu + 0.2, w0, w1 + 0.03, ztop - 0.05, ztop + 0.32, mat)


def corbel_band(mb, F, u0, u1, z, mat):
    """Three stepped courses and a row of dentils: the band under the gables."""
    steps = [(z - 0.45, z - 0.3, 0.05), (z - 0.3, z - 0.15, 0.1), (z - 0.15, z, 0.16)]
    for za, zb, p in steps:
        box(mb, F, u0, u1, 0.0, p, za, zb, mat)
    if not LOD['far']:
        n = int((u1 - u0) / 0.24)
        for i in range(n):
            uu = u0 + (i + 0.5) * (u1 - u0) / n
            box(mb, F, uu - 0.06, uu + 0.06, 0.0, 0.1, z - 0.62, z - 0.45, mat)


def window_steel(mbw, mbg, F, ol, rnd, broken=0.05, w=-0.22, bars=(0.32, 0.3)):
    """A steel-framed factory window in the opening outline: glazing bars on a grid, small panes (a few broken out)."""
    u0, u1, z0 = ol[0][0], ol[1][0], ol[0][1]
    top = max(p[1] for p in ol)
    nu = max(2, int(round((u1 - u0) / bars[0])))
    nz = max(2, int(round((top - z0) / bars[1])))
    du, dz = (u1 - u0) / nu, (top - z0) / nz

    def zmax(uu):    # the arch's height at uu
        best = z0
        for i in range(len(ol) - 1):
            (a, za), (b, zb) = ol[i], ol[i + 1]
            if min(a, b) - 1e-6 <= uu <= max(a, b) + 1e-6 and za > z0 + 0.01 and zb > z0 + 0.01 and abs(b - a) > 1e-6:
                best = max(best, za + (zb - za) * (uu - a) / (b - a))
        return best
    if not LOD['box']:
        for i in range(1, nu):
            uu = u0 + i * du
            P.bar(mbw, F, (uu, z0), (uu, zmax(uu)), 0.025, w - 0.02, w + 0.02, 'steel')
        for j in range(1, nz):
            zz = z0 + j * dz
            P.bar(mbw, F, (u0, zz), (u1, zz), 0.025, w - 0.02, w + 0.02, 'steel')
    for i in range(nu):
        for j in range(nz):
            a, b = u0 + i * du, u0 + (i + 1) * du
            za, zb = z0 + j * dz, min(z0 + (j + 1) * dz, zmax((a + b) / 2))
            if zb <= za + 0.02:
                continue
            if rnd.random() < broken and not LOD['box']:
                continue
            P.quad(mbg, F, a, b, za, zb, 'glass' if rnd.random() > 0.35 else 'glass_d', w=w)


def digit_plate(mb, F, cu, z, text, w=0.0):
    """An enamel number plate: white, a black seven-segment figure."""
    wd = 0.3 * len(text) + 0.12
    box(mb, F, cu - wd / 2, cu + wd / 2, w, w + 0.02, z - 0.23, z + 0.23, 'enamel_w')
    if LOD['far']:
        return
    for k, ch in enumerate(text):
        c = cu - wd / 2 + 0.06 + 0.3 * k + 0.15
        sw, sh, t = 0.1, 0.13, 0.035
        segs = {'a': ((-sw, sh), (sw, sh)), 'g': ((-sw, 0), (sw, 0)), 'd': ((-sw, -sh), (sw, -sh)),
                'f': ((-sw, 0), (-sw, sh)), 'b': ((sw, 0), (sw, sh)), 'e': ((-sw, -sh), (-sw, 0)), 'c': ((sw, -sh), (sw, 0))}
        for s in SEVEN[ch]:
            (a0, b0), (a1, b1) = segs[s]
            P.bar(mb, F, (c + a0, z + b0), (c + a1, z + b1), t, w + 0.02, w + 0.03, 'paint_k')


# ------------------------------------------------------------------ doors
def shutter_closed(mb, F, ou0, ou1, z0, top, w):
    """A steel roller shutter, down: horizontal ribs (every 0.1 m), a bottom rail."""
    if LOD['far']:
        P.quad(mb, F, ou0, ou1, z0, top, 'shutter', w=w)
        return
    n = int((top - z0) / 0.1)
    pts, faces = [], []
    for i in range(n + 1):
        z = z0 + (top - z0) * i / n
        ww = w + (0.018 if i % 2 else 0.0)
        pts += [F(ou0, ww, z), F(ou1, ww, z)]
        if i:
            faces.append((2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i))
    mb.add(pts, faces, 'shutter')
    box(mb, F, ou0, ou1, w - 0.03, w + 0.05, z0, z0 + 0.09, 'steel')


def shutter_drum(mb, F, ou0, ou1, top, w_in, rolled):
    """Inside, over the door: the shutter's drum in its hood (fat when rolled up), the guides down the jambs."""
    r = 0.36 if rolled else 0.22
    Fd = Frame(F(ou0 - 0.1, w_in + 0.42, top + 0.25), F.N, F.Z, F.X)      # (the drum's axis along the door's width)
    lathe(mb, Fd, [(r, 0), (r, ou1 - ou0 + 0.2)], 12 if not LOD['far'] else 8, 'shutter' if rolled else 'steel')
    box(mb, F, ou0 - 0.18, ou1 + 0.18, w_in, w_in + 0.85, top + 0.25 + r * 0.6, top + 0.33 + r, 'steel')
    for uu in (ou0 - 0.08, ou1 + 0.08):
        box(mb, F, uu - 0.06, uu + 0.06, w_in, w_in + 0.1, 0, top + 0.3, 'steel')


def timber_doors(mb, F, ou0, ou1, z0, top, w, rnd):
    """Two leaves of cream-painted vertical boarding on ledges and braces, strap hinges, a wicket door in one."""
    mid = (ou0 + ou1) / 2
    P.quad(mb, F, ou0, ou1, z0, top, 'timber_cream', w=w)
    if LOD['far']:
        return
    for a, b in ((ou0, mid - 0.01), (mid + 0.01, ou1)):
        for zz in (0.5, (top - z0) / 2, top - 0.6):
            box(mb, F, a + 0.08, b - 0.08, w - 0.05, w, zz - 0.09, zz + 0.09, 'timber_cream')
            box(mb, F, a + 0.1, a + 0.9, w - 0.06, w - 0.045, zz - 0.035, zz + 0.035, 'castiron')
        P.bar(mb, F, (a + 0.2, 0.6), (b - 0.2, (top - z0) / 2 - 0.1), 0.16, w - 0.045, w, 'timber_cream')
    box(mb, F, mid - 0.03, mid + 0.03, w - 0.07, w, z0, top, 'timber_cream')
    box(mb, F, mid + 0.4, mid + 1.4, w - 0.012, w + 0.004, 0.08, 2.05, 'timber_cream')   # the wicket


SHUT_Z = 3.4          # a part-open shutter's bottom rail (the doors are 4.55 m to the springing)


def leaves_open(mb, cu, rnd, solids):
    """A door's two timber leaves swung right open, inwards, each standing square to the wall against its jamb (the way in left clear)."""
    for xj, sg in ((cu - DW / 2, 1), (cu + DW / 2, -1)):
        F = Frame((xj, T, 0), (0, 1, 0), (sg, 0, 0))
        hw = DW / 2 - 0.04
        P.quad(mb, F, 0.02, hw, 0.0, DZ - 0.05, 'timber_cream', w=0.0)
        if not LOD['far']:
            for zz in (0.5, DZ / 2, DZ - 0.6):
                box(mb, F, 0.1, hw - 0.08, 0.0, 0.05, zz - 0.09, zz + 0.09, 'timber_cream')
                box(mb, F, 0.02, 0.9, 0.05, 0.065, zz - 0.035, zz + 0.035, 'castiron')
            P.bar(mb, F, (0.2, 0.6), (hw - 0.2, DZ / 2 - 0.1), 0.16, 0.0, 0.05, 'timber_cream')
        a, b = sorted((xj, xj + sg * 0.1))
        solids.append((a, b, T, T + hw))


# ------------------------------------------------------------------ the shell
def shell(M, L, nb, doors, num, rnd, solids, office_end):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    opens = []
    holes = []
    # ---- the front: piers, the walls between, the doors
    piers = [i * BW for i in range(nb + 1)]
    for i in range(nb):
        cu = (i + 0.5) * BW
        ol = arch_outline(cu - DW / 2, cu + DW / 2, 0.0, DZ, 'seg', DR, n=14)
        holes.append(ol)
    face(W, FR, 0, L, 0, EZ - 0.45, 'brick', holes)
    face(W, FI, 0, L, 0, EZ, 'lime', [[(p[0], p[1]) for p in ol] for ol in holes], bands=((1.6, 'lime_dado'),))
    for i, ol in enumerate(holes):
        cu = (i + 0.5) * BW
        top = arch_top(cu - DW / 2, cu + DW / 2, DZ, 'seg', DR)
        reveal(W, FR, ol, T, 'brick_rv')
        # the arch: a ring of two rowlock courses, standing a little proud
        if not LOD['box']:
            outer = offset_outline(ol, 0.24)
            ring(S, FR, [outer[k] for k in range(2, len(ol))], [ol[k] for k in range(2, len(ol))], 0.0, 0.035, 'brick_dk',
                 inner_wall=False, back=False)
        # every door is a way in (on foot or at the wheel): 'o' its shutter rolled right up, 'r' the shutter stuck part way, its bottom
        # rail well over a lorry's roof, 't' a pair of timber doors standing open, folded back inside against the jambs
        kind = doors[i]
        if kind == 'r':
            shutter_closed(WD, FR, cu - DW / 2, cu + DW / 2, SHUT_Z, top, -0.2)
        elif kind == 't':
            leaves_open(WD, cu, rnd, solids)
        opens.append((cu - DW / 2, cu + DW / 2))
        bx(I, cu - DW / 2, cu + DW / 2, -0.05, T + 0.05, -0.01, 0.012, 'steel')      # the threshold: a steel angle in the floor
        if not LOD['box']:
            shutter_drum(I, FI, cu - DW / 2, cu + DW / 2, top, 0.0, kind == 'o')
        # an enamel plate over every door with its number (numbered through the whole yard, as in the photo)
        digit_plate(O, FR, cu, top + 0.62, str(num + i))
    # piers and the plinth of dark engineering brick
    for k, x in enumerate(piers):
        a, b = (x, x + 0.9) if k == 0 else (x - 0.9, x) if k == nb else (x - PIER / 2, x + PIER / 2)
        box(S, FR, a, b, 0.0, PIER_P, 0.0, EZ - 0.45, 'brick')
        box(S, FR, a - 0.04, b + 0.04, 0.0, PIER_P + 0.05, 0.0, 0.55, 'brick_dk')
        box(S, FR, a - 0.02, b + 0.02, 0.0, PIER_P + 0.06, EZ - 0.6, EZ - 0.45, 'coping')
        solids.append((a, b, -PIER_P, 0.0))
    x = 0.0
    for i in range(nb):           # the plinth of dark brick, broken by the doors
        cu = (i + 0.5) * BW
        box(S, FR, x, cu - DW / 2, 0.0, 0.05, 0.0, 0.5, 'brick_dk')
        x = cu + DW / 2
    box(S, FR, x, L, 0.0, 0.05, 0.0, 0.5, 'brick_dk')
    corbel_band(S, FR, 0, L, EZ, 'brick')
    # the gables, each with its coping, a louvred vent in some
    for i in range(nb):
        u0, u1 = i * BW, (i + 1) * BW
        gable(W, FR, u0, u1, EZ - 0.45, 'brick')
        P.quad(W, FR, u0, u1, EZ - 0.45, EZ, 'brick')
        gable(W, FI, u0, u1, EZ, 'lime')
        P.quad(W, FR, u0, u1, EZ - 0.45, EZ, 'brick', w=0.16)
        coping(S, FR, u0, u1, EZ, -T - 0.05, 0.1, 'coping')
        if rnd.random() < 0.5 and not LOD['box']:
            c = (u0 + u1) / 2
            ol = arch_outline(c - 0.45, c + 0.45, EZ + 0.55, EZ + 1.25, 'round', n=10)
            box(O, FR, c - 0.55, c + 0.55, 0.0, 0.05, EZ + 0.45, EZ + 0.55, 'coping')
            for k in range(5):
                zz = EZ + 0.65 + k * 0.17
                P.bar(O, FR, (c - 0.4, zz), (c + 0.4, zz - 0.05), 0.05, -0.06, 0.02, 'steel')
            P.quad(O, FR, c - 0.42, c + 0.42, EZ + 0.55, EZ + 1.55, 'shadow', w=-0.1)
    # overhead cables on brackets along the front (the photo's wires)
    if not LOD['box']:
        for x in [0.45, L - 0.45]:
            box(O, FR, x - 0.04, x + 0.04, 0.0, 0.5, EZ + 0.9, EZ + 0.96, 'steel')
        for k, zz in enumerate((EZ + 0.93, EZ + 0.75)):
            pts = []
            n = 24
            for j in range(n + 1):
                t = j / n
                pts.append(FR(0.45 + (L - 0.9) * t, 0.5 - 0.1 * k, zz - 0.35 * math.sin(math.pi * t)))
            P.tube(O, pts, 0.008, 'paint_k', sides=4)
    # ---- the back and the two sides: brick, factory windows (and a door at the back of some)
    FB = Frame((L, D, 0), (-1, 0, 0), (0, 1, 0))           # back, outer (u from the right end, seen from behind)
    FBi = Frame((L, D - T, 0), (-1, 0, 0), (0, -1, 0))
    wins = []
    for i in range(nb):
        cu = (i + 0.5) * BW
        wins.append(arch_outline(cu - 1.5, cu + 1.5, 1.9, 5.2, 'seg', 0.45, n=10))
    face(W, FB, 0, L, 0, EZ, 'brick', wins)
    face(W, FBi, 0, L, 0, EZ, 'lime', wins, bands=((1.6, 'lime_dado'),))
    for ol in wins:
        reveal(W, FB, ol, T, 'brick_rv')
        box(S, FB, ol[0][0] - 0.1, ol[1][0] + 0.1, -0.02, 0.1, ol[0][1] - 0.12, ol[0][1], 'coping')
        if not LOD['box']:
            outer = offset_outline(ol, 0.22)
            ring(S, FB, [outer[k] for k in range(2, len(ol))], [ol[k] for k in range(2, len(ol))], 0.0, 0.03, 'brick_dk', inner_wall=False, back=False)
        window_steel(WD, G, FB, ol, rnd, w=-0.2)
    for i in range(nb):
        u0, u1 = i * BW, (i + 1) * BW
        gable(W, FB, u0, u1, EZ, 'brick')
        gable(W, FBi, u0, u1, EZ, 'lime')
        coping(S, FB, u0, u1, EZ, -T - 0.05, 0.1, 'coping')
    box(S, FB, 0, L, 0.0, 0.05, 0.0, 0.5, 'brick_dk')
    corbel_band(S, FB, 0, L, EZ, 'brick')
    # sides: piers every 7 m, a window between each pair
    for side in (0, 1):
        Fo = Frame((0, D, 0), (0, -1, 0), (-1, 0, 0)) if side == 0 else Frame((L, 0, 0), (0, 1, 0), (1, 0, 0))
        Fi = Frame((T, D, 0), (0, -1, 0), (1, 0, 0)) if side == 0 else Frame((L - T, 0, 0), (0, 1, 0), (-1, 0, 0))
        n = NY
        sw = []
        for k in range(n):
            cu = (k + 0.5) * D / n
            if side == 0 and office_end and k == n - 1:
                continue
            sw.append(arch_outline(cu - 1.15, cu + 1.15, 1.8, 4.75, 'seg', 0.3, n=8))
        door = None
        if office_end and side == 0:
            cu = (n - 0.5) * D / n
            door = arch_outline(cu - 0.6, cu + 0.6, 0.0, 2.2, 'round', n=10)
            sw.append(door)
        face(W, Fo, 0, D, 0, EZ, 'brick', sw)
        face(W, Fi, 0, D, 0, EZ, 'lime', sw, bands=((1.6, 'lime_dado'),))
        P.quad(W, Fo, 0, D, EZ, EZ + 0.18, 'brick')
        for ol in sw:
            reveal(W, Fo, ol, T, 'brick_rv')
            if ol is door:
                P.quad(WD, Fo, ol[0][0], ol[1][0], 0, ol[2][1] + 0.6, 'timber_dk', w=-0.25)
                continue
            box(S, Fo, ol[0][0] - 0.08, ol[1][0] + 0.08, -0.02, 0.1, ol[0][1] - 0.1, ol[0][1], 'coping')
            window_steel(WD, G, Fo, ol, rnd, w=-0.2)
            if not LOD['box']:
                outer = offset_outline(ol, 0.2)
                ring(S, Fo, [outer[k] for k in range(2, len(ol))], [ol[k] for k in range(2, len(ol))], 0.0, 0.03, 'brick_dk', inner_wall=False, back=False)
        for k in range(n + 1):
            u = k * D / n
            a, b = max(0, u - 0.36), min(D, u + 0.36)
            box(S, Fo, a, b, 0.0, 0.14, 0.0, EZ, 'brick')
        box(S, Fo, 0, D, 0.0, 0.05, 0.0, 0.5, 'brick_dk')
        box(S, Fo, 0, D, 0.0, 0.2, EZ, EZ + 0.18, 'coping')
    # the walls are solid (the open doors are the way in)
    solids += [(0, L, D - T, D), (0, T, 0, D), (L - T, L, 0, D)]
    x = 0.0
    for a, b in opens:
        solids.append((x, a, 0, T))
        x = b
    solids.append((x, L, 0, T))
    # foundation skirt: the walls go on down into the ground (the yard is laid round them)
    for (ax, ay), (bx_, by) in (((0, 0), (L, 0)), ((L, 0), (L, D)), ((L, D), (0, D)), ((0, D), (0, 0))):
        W.add([(ax, ay, -3.0), (bx_, by, -3.0), (bx_, by, 0.0), (ax, ay, 0.0)], [(0, 1, 2, 3)], 'brick_dk')
    # ---- the floor
    bx(GR, T, L - T, T, D - T, -0.2, 0.0, 'concrete')
    return opens


def roof(M, L, nb, rnd):
    """Each bay's pitched roof of corrugated iron between its gables, ridge along the depth; glazed skylights in the upper part of each
    slope (some panes gone), a ridge cap, valley gutters; underneath, the steelwork: trusses, purlins, the valley beams on cast-iron
    columns, and the lamps."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    y0, y1 = -0.05, D + 0.05
    sky = [(5.0, 7.4), (12.8, 15.2), (20.6, 23.0)]
    for i in range(nb):
        xa, xm, xb = i * BW, (i + 0.5) * BW, (i + 1) * BW
        zv, zr = EZ + 0.05, AZ - 0.18
        for sgn in (-1, 1):
            xe = xa if sgn < 0 else xb       # the valley side
            def at(s, y):                    # s: 0 at the valley, 1 at the ridge
                return (xe + (xm - xe) * s, y, zv + (zr - zv) * s)
            # pieces along the depth: plain sheet, or sheet below and glass above
            cuts = [y0] + [c for a, b in sky for c in (a, b)] + [y1]
            for k in range(len(cuts) - 1):
                ya, yb = cuts[k], cuts[k + 1]
                glazed = k % 2 == 1
                s_split = 0.35 if glazed else 1.0
                corrugated(I, at, ya, yb, 0.0, s_split, 'zinc' if (k + i) % 3 else 'rustsheet')
                if glazed:
                    if LOD['box'] or rnd.random() > 0.3:
                        q = [at(s_split, ya), at(1.0, ya), at(1.0, yb), at(s_split, yb)]
                        G.add(q, [(0, 1, 2, 3)], 'glass_sky')
                    else:   # a broken skylight: half its panes gone
                        ym = (ya + yb) / 2
                        q = [at(s_split, ya), at(1.0, ya), at(1.0, ym), at(s_split, ym)]
                        G.add(q, [(0, 1, 2, 3)], 'glass_sky')
                    if not LOD['box']:
                        for s in (s_split, 1.0):
                            beam3(I, at(s, ya), at(s, yb), 0.06, 0.05, 'steel')
                        for t in (0.25, 0.5, 0.75):
                            yy = ya + (yb - ya) * t
                            beam3(I, at(s_split, yy), at(1.0, yy), 0.03, 0.04, 'steel')
            if not LOD['box']:      # the valley gutter
                beam3(I, (xe, y0, zv + 0.02), (xe, y1, zv + 0.02), 0.32, 0.1, 'rustsheet')
        # the ridge cap
        beam3(I, (xm, y0, zr + 0.05), (xm, y1, zr + 0.05), 0.4, 0.08, 'zinc')
    if LOD['box']:
        return
    # ---- the steelwork
    ny = NY
    for i in range(nb):
        xa, xm, xb = i * BW + 0.2, (i + 0.5) * BW, (i + 1) * BW - 0.2
        zt = EZ - 0.15
        for k in range(1, ny):
            y = k * D / ny
            top = (xm, y, AZ - 0.45)
            beam3(I, (xa, y, zt), top, 0.1, 0.12, 'steel')
            beam3(I, top, (xb, y, zt), 0.1, 0.12, 'steel')
            beam3(I, (xa, y, zt - 0.05), (xb, y, zt - 0.05), 0.08, 0.1, 'steel')
            if not LOD['far']:
                beam3(I, (xm, y, zt - 0.05), top, 0.07, 0.07, 'steel')
                for f in (0.33, 0.66):
                    for sgn in (-1, 1):
                        xx = xm + sgn * (xm - xa) * f
                        zz = zt + (AZ - 0.45 - zt) * (1 - f)
                        beam3(I, (xx, y, zt - 0.05), (xx, y, zz), 0.05, 0.05, 'steel')
                        beam3(I, (xx, y, zt - 0.05), (xm + sgn * (xm - xa) * (f - 0.33), y, zt + (AZ - 0.45 - zt) * (1 - f + 0.33)), 0.05, 0.05, 'steel')
            # a lamp under every other truss
            if k % 2 == 1:
                lamp(I, IN, xm, y, zt - 0.1, 3.6)
        # purlins
        if not LOD['far']:
            for s in (0.2, 0.5, 0.8):
                for xe in (xa, xb):
                    x = xe + (xm - xe) * s
                    z = zt + (AZ - 0.45 - zt) * s + 0.1
                    beam3(I, (x, T, z), (x, D - T, z), 0.08, 0.1, 'steel')
    # the valley beams on their columns
    for i in range(1, nb):
        x = i * BW
        ibeam(I, (x, T, EZ - 0.3), (x, D - T, EZ - 0.3), 0.42, 0.22, 'steel')
        for k in (1, 2, 3):
            y = k * D / 4
            column(I, x, y, EZ - 0.51)


def corrugated(mb, at, ya, yb, s0, s1, mat):
    """A strip of corrugated sheet across the slope between ya and yb (the ribs run down the slope), from s0 to s1 along it."""
    if LOD['far'] or LOD['box']:
        q = [at(s0, ya), at(s1, ya), at(s1, yb), at(s0, yb)]
        mb.add(q, [(0, 1, 2, 3)], mat)
        return
    n = max(2, int(round((yb - ya) / 0.15)))
    pts, faces = [], []
    for j in range(n + 1):
        y = ya + (yb - ya) * j / n
        dz = 0.035 * (j % 2)
        for s in (s0, s1):
            p = at(s, y)
            pts.append((p[0], p[1], p[2] + dz))
        if j:
            b = 2 * j
            faces.append((b - 2, b - 1, b + 1, b))
    mb.add(pts, faces, mat)


def column(mb, x, y, h):
    """A cast-iron column: a square base, a fluted-looking shaft (16 sides), a flared cap."""
    F = Frame((x, y, 0), (1, 0, 0), (0, 1, 0))
    seg = 8 if LOD['far'] else 14
    prof = [(0.26, 0), (0.26, 0.3), (0.16, 0.38), (0.13, 0.5), (0.11, h - 0.5), (0.14, h - 0.35), (0.24, h - 0.12), (0.24, h)]
    lathe(mb, F, prof, seg, 'castiron')


def lamp(mb, mbg, x, y, z_hang, z_lamp):
    """An industrial pendant: a cord from the truss, a green enamel shade, the bulb (it lights the night: LIGHTS)."""
    LIGHTS.append((round(x, 2), round(y, 2), round(z_lamp + 0.05, 2)))
    beam3(mb, (x, y, z_hang), (x, y, z_lamp + 0.25), 0.012, 0.012, 'paint_k')
    if LOD['far']:
        return
    F = Frame((x, y, z_lamp), (1, 0, 0), (0, 1, 0))
    lathe(mb, F, [(0.04, 0.32), (0.08, 0.28), (0.18, 0.18), (0.3, 0.04), (0.33, 0.0), (0.31, 0.0), (0.28, 0.03), (0.17, 0.15), (0.07, 0.25)], 14, 'enamel_g')
    lathe(mbg, F, [(0.0, 0.0), (0.05, 0.012), (0.075, 0.045), (0.08, 0.1), (0.06, 0.14), (0.03, 0.165)], 12, 'lampglass')


# ------------------------------------------------------------------ props
def crate(mb, x, y, z, sx, sy, sz, ang=0.0, mat='timber'):
    obox(mb, (x, y), sx / 2, sy / 2, z, z + sz, ang, mat)
    if LOD['far']:
        return
    ca, sa = math.cos(ang), math.sin(ang)
    F = Frame((x, y, 0), (ca, sa, 0), (-sa, ca, 0))
    for zz in (z + 0.06, z + sz - 0.06):     # battens round it
        box(mb, F, -sx / 2 - 0.015, sx / 2 + 0.015, -sy / 2 - 0.015, sy / 2 + 0.015, zz - 0.04, zz + 0.04, 'timber_dk')


def drum(mb, x, y, z=0.0, mat='drum_b', lying=False):
    """A 55-gallon oil drum with its rolling hoops."""
    r, h = 0.29, 0.88
    seg = 8 if LOD['far'] else 14
    prof = [(0.0, 0.0), (r, 0.0), (r, 0.27), (r + 0.012, 0.29), (r, 0.31), (r, 0.57), (r + 0.012, 0.59), (r, 0.61), (r, h), (0.0, h)]
    if LOD['far']:
        prof = [(0.0, 0.0), (r, 0.0), (r, h), (0.0, h)]
    if lying:
        F = Frame((x, y, z + r), (0, 1, 0), (0, 0, 1), (1, 0, 0))
        F = Frame(F(0, 0, -h / 2), F.X, F.N, F.Z)
    else:
        F = Frame((x, y, z), (1, 0, 0), (0, 1, 0))
    lathe(mb, F, prof, seg, mat, cap=False)


def tyre_stack(mb, x, y, n, r=0.34):
    for k in range(n):
        F = Frame((x + 0.03 * math.sin(k * 2.1), y + 0.03 * math.cos(k * 1.7), 0.22 * k), (1, 0, 0), (0, 1, 0))
        seg = 8 if LOD['far'] else 16
        lathe(mb, F, [(r - 0.13, 0.02), (r - 0.05, 0.0), (r, 0.04), (r + 0.01, 0.11), (r, 0.18), (r - 0.05, 0.22), (r - 0.13, 0.2),
                      (r - 0.13, 0.02)], seg, 'rubber', cap=False)


def pallet(mb, x, y, z=0.0, ang=0.0):
    ca, sa = math.cos(ang), math.sin(ang)
    F = Frame((x, y, 0), (ca, sa, 0), (-sa, ca, 0))
    if LOD['far']:
        box(mb, F, -0.6, 0.6, -0.5, 0.5, z, z + 0.14, 'timber')
        return
    for k in range(5):
        u = -0.6 + 0.12 + k * 0.24
        box(mb, F, u - 0.07, u + 0.07, -0.5, 0.5, z + 0.12, z + 0.14, 'timber')
    for v in (-0.42, 0.0, 0.42):
        box(mb, F, -0.6, 0.6, v - 0.05, v + 0.05, z, z + 0.12, 'timber_dk')


def sack(mb, F, u, v, z, ang=0.0):
    """A jute sack lying flat, 0.9 x 0.5 x 0.24, pillowed."""
    ca, sa = math.cos(ang), math.sin(ang)
    hx, hy, h = 0.45, 0.25, 0.24
    if LOD['far']:
        return
    c = F(u, v, z)
    X, Y = F.X * ca + F.N * sa, -F.X * sa + F.N * ca
    pts = []
    for j, (k, zz) in enumerate(((0.92, 0.0), (1.0, h * 0.45), (0.9, h))):
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            pts.append(c + X * (a * hx * k) + Y * (b * hy * k) + V((0, 0, zz)))
    pts.append(c + V((0, 0, h + 0.03)))
    faces = [tuple(range(4))[::-1]]
    for j in range(2):
        for i in range(4):
            a, b = j * 4 + i, j * 4 + (i + 1) % 4
            faces.append((a, b, b + 4, a + 4))
    for i in range(4):
        faces.append((8 + i, 8 + (i + 1) % 4, 12))
    mb.add(pts, faces, 'sack')


def bench(mb, mbi, x0, x1, y, depth=0.75, z=0.9, rnd=None):
    """A workbench: a thick timber top on steel legs, a shelf under it."""
    bx(mb, x0, x1, y, y + depth, z - 0.07, z, 'timber_dk')
    for xx in (x0 + 0.08, x1 - 0.12):
        for yy in (y + 0.06, y + depth - 0.1):
            bx(mbi, xx, xx + 0.05, yy, yy + 0.05, 0, z - 0.07, 'steel_g')
    bx(mb, x0 + 0.05, x1 - 0.05, y + 0.05, y + depth - 0.05, 0.25, 0.28, 'timber_dk')
    # (its vice and the tools on it: the user's models, dress: bench_kit)


def pegboard(mb, x0, x1, yw, z0, z1, rnd):
    """A pegboard on the wall with the outlines of the tools painted on it and the tools hanging there (spanners, hammers, saws)."""
    bx(mb, x0, x1, yw - 0.02, yw, z0, z1, 'timber_cream')
    if LOD['far']:
        return
    x = x0 + 0.15
    while x < x1 - 0.2:
        kind = rnd.random()
        zc = z0 + 0.3 + rnd.random() * (z1 - z0 - 0.6)
        if kind < 0.5:
            bx(mb, x, x + 0.03, yw - 0.035, yw - 0.02, zc - 0.18, zc + 0.12, 'chrome')
            bx(mb, x - 0.025, x + 0.055, yw - 0.035, yw - 0.02, zc + 0.12, zc + 0.17, 'chrome')
            x += 0.12
        elif kind < 0.8:
            bx(mb, x, x + 0.035, yw - 0.04, yw - 0.02, zc - 0.22, zc + 0.1, 'timber')
            bx(mb, x - 0.05, x + 0.085, yw - 0.05, yw - 0.02, zc + 0.1, zc + 0.15, 'steel')
            x += 0.18
        else:
            bx(mb, x, x + 0.45, yw - 0.03, yw - 0.022, zc - 0.08, zc + 0.04, 'chrome')
            bx(mb, x + 0.45, x + 0.58, yw - 0.045, yw - 0.02, zc - 0.07, zc + 0.05, 'timber')
            x += 0.68


def office(M, x0, y0, sx, sy, rnd, solids):
    """The foreman's office: a cabin of timber below and glazed above, a door, a desk, a chair, a cabinet, a lamp, a calendar."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    x1, y1, h = x0 + sx, y0 + sy, 2.7
    for (ax, ay), (bx_, by) in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        L = math.hypot(bx_ - ax, by - ay)
        X = V(((bx_ - ax) / L, (by - ay) / L, 0))
        F = Frame((ax, ay, 0), X, V((X.y, -X.x, 0)))
        door = abs(ay - y0) < 1e-6 and abs(by - y0) < 1e-6
        if door:
            box(WD, F, 0, L - 1.1, -0.04, 0.04, 0, 1.1, 'timber_cream')
            box(WD, F, L - 0.25, L, -0.04, 0.04, 0, h, 'timber_cream')
            box(WD, F, L - 1.1, L - 0.25, 0.0, 0.03, 0, 2.05, 'timber_dk')
            spans = [(0, L - 1.1)]
        else:
            box(WD, F, 0, L, -0.04, 0.04, 0, 1.1, 'timber_cream')
            spans = [(0, L)]
        for a, b in spans:
            box(WD, F, a, b, -0.05, 0.05, 1.1, 1.16, 'timber_dk')
            box(WD, F, a, b, -0.05, 0.05, h - 0.1, h, 'timber_dk')
            n = max(1, int((b - a) / 0.8))
            for k in range(n + 1):
                uu = a + (b - a) * k / n
                box(WD, F, uu - 0.03, uu + 0.03, -0.04, 0.04, 1.16, h - 0.1, 'timber_dk')
            P.quad(G, F, a, b, 1.16, h - 0.1, 'glass')
    bx(WD, x0 - 0.05, x1 + 0.05, y0 - 0.05, y1 + 0.05, h, h + 0.08, 'timber_dk')
    if not LOD['far']:
        bx(WD, x0 + 0.3, x0 + 1.7, y1 - 0.9, y1 - 0.2, 0.72, 0.76, 'timber')
        for xx in (x0 + 0.33, x0 + 1.63):
            bx(WD, xx, xx + 0.05, y1 - 0.85, y1 - 0.25, 0, 0.72, 'timber_dk')
        bx(I, x1 - 0.6, x1 - 0.1, y1 - 0.6, y1 - 0.1, 0, 1.3, 'steel_g')
        bx(I, x0 + 0.8, x0 + 1.2, y1 - 1.4, y1 - 1.0, 0.42, 0.46, 'timber_dk')
        bx(CL, x0 + 0.5, x0 + 0.9, y1 - 0.06, y1 - 0.05, 1.5, 2.0, 'paper')
        bx(CL, x0 + 0.5, x0 + 1.0, y1 - 0.8, y1 - 0.5, 0.76, 0.77, 'paper')
        lamp(I, IN, x0 + sx / 2, y0 + sy / 2, h, 2.2)
    solids.append((x0, x1, y0, y1))


# ------------------------------------------------------------------ the interiors
def car(M, x, y, ang, paint, z=0.0, bonnet=False, solids=None):
    """A 1950s American sedan: the body extruded from its side profile, the glasshouse narrower, chrome bumpers, white-walled tyres."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    ca, sa = math.cos(ang), math.sin(ang)
    F = Frame((x, y, z), (ca, sa, 0), (-sa, ca, 0))       # u along the car (front +), w across, z up
    Lh, hw = 2.65, 0.98
    body = [(-Lh, 0.42), (-Lh + 0.05, 0.85), (-Lh + 0.4, 0.98), (-0.9, 1.0), (1.2, 0.98), (Lh - 0.15, 0.92), (Lh, 0.75), (Lh - 0.05, 0.42)]
    # the body: a prism of the profile (the wheel arches cut as a lower edge that rises over each wheel)
    lower = [(Lh - 0.05, 0.42)] + [(1.5 + 0.48 * math.cos(math.pi * k / 6), 0.3 + 0.48 * math.sin(math.pi * k / 6)) for k in range(7)] + \
            [(-1.55 + 0.48 * math.cos(math.pi * k / 6), 0.3 + 0.48 * math.sin(math.pi * k / 6)) for k in range(7)] + [(-Lh, 0.42)]
    outline = [(-Lh + 0.05, 0.85), (-Lh + 0.4, 0.98), (-0.9, 1.0), (1.2, 0.98), (Lh - 0.15, 0.92), (Lh, 0.75)] + lower
    # (extruded across the width: u along the car, w across, z up)
    Fx = Frame(F(0, 0, 0), F.X, F.N)
    pts = []
    n = len(outline)
    for w in (-hw, hw):
        for u, zz in outline:
            pts.append(Fx(u, w, zz))
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    S.add(pts, faces, paint)
    # the glasshouse
    gh = [(-1.35, 1.0), (0.55, 1.0), (0.2, 1.5), (-1.05, 1.5)]
    pts = []
    for w, k in ((-hw + 0.12, 0), (hw - 0.12, 1)):
        for u, zz in gh:
            pts.append(Fx(u, w, zz))
    S.add(pts, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (2, 6, 7, 3)], paint)
    for a, b in ((1, 2), (3, 0)):
        G.add([Fx(gh[a][0], -hw + 0.12, gh[a][1]), Fx(gh[b][0], -hw + 0.12, gh[b][1]), Fx(gh[b][0], hw - 0.12, gh[b][1]),
               Fx(gh[a][0], hw - 0.12, gh[a][1])], [(0, 1, 2, 3)], 'glass_car')
    for w in (-hw + 0.115, hw - 0.115):
        G.add([Fx(-1.25, w, 1.04), Fx(0.45, w, 1.04), Fx(0.15, w, 1.46), Fx(-1.0, w, 1.46)], [(0, 1, 2, 3)], 'glass_car')
    # bumpers, grille, lamps
    box(I, F, Lh - 0.05, Lh + 0.1, -hw - 0.03, hw + 0.03, 0.38, 0.52, 'chrome')
    box(I, F, -Lh - 0.1, -Lh + 0.05, -hw - 0.03, hw + 0.03, 0.38, 0.52, 'chrome')
    if not LOD['far']:
        box(I, F, Lh - 0.02, Lh + 0.02, -0.6, 0.6, 0.56, 0.72, 'chrome')
        for w in (-0.72, 0.72):
            lathe(G, Frame(F(Lh - 0.05, w, 0.72), F.Z, F.N, F.X), [(0.0, 0.0), (0.09, 0.0), (0.09, 0.06), (0.0, 0.08)], 10, 'lampglass')
            box(I, F, -Lh - 0.03, -Lh + 0.02, w - 0.1, w + 0.1, 0.62, 0.86, 'taillight')
    # wheels
    for c in (-1.55, 1.5):
        for w in (-hw + 0.12, hw - 0.12):
            Fw = Frame(F(c, w, 0.36), F.X, F.Z, F.N)
            seg = 8 if LOD['far'] else 14
            lathe(I, Fw, [(0.0, -0.12), (0.2, -0.12), (0.34, -0.1), (0.36, 0.0), (0.34, 0.1), (0.2, 0.12), (0.0, 0.12)], seg, 'rubber')
            if not LOD['far']:
                lathe(I, Frame(Fw(0, 0, 0.115 if w > 0 else -0.125), Fw.X, Fw.N, Fw.Z), [(0.19, 0.0), (0.27, 0.0), (0.27, 0.012), (0.19, 0.012)],
                      14, 'paint_w')
                lathe(I, Frame(Fw(0, 0, 0.12 if w > 0 else -0.135), Fw.X, Fw.N, Fw.Z), [(0.0, 0.0), (0.17, 0.0), (0.12, 0.02), (0.0, 0.025)], 10,
                      'chrome')
    if bonnet:
        # the bonnet up on its stay, the engine under it
        up = V((0, 0, 1))
        dirn = (F.X * math.cos(1.1) + up * math.sin(1.1))
        pts = [Fx(0.6, -hw + 0.05, 1.0), Fx(0.6, hw - 0.05, 1.0)]
        pts += [pts[1] + dirn * 1.9, pts[0] + dirn * 1.9]
        S.add(pts, [(0, 1, 2, 3)], paint)
        box(I, F, 0.8, 2.2, -0.45, 0.45, 0.6, 1.02, 'engine')
    if solids is not None:
        corners = [F(u, w, 0) for u in (-Lh - 0.1, Lh + 0.1) for w in (-hw, hw)]
        solids.append((min(p.x for p in corners), max(p.x for p in corners), min(p.y for p in corners), max(p.y for p in corners)))


def lift(M, x, y, ang, rise, solids):
    """A two-post lift, its arms down (the game's car stands between its posts)."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    ca, sa = math.cos(ang), math.sin(ang)
    F = Frame((x, y, 0), (ca, sa, 0), (-sa, ca, 0))
    for w in (-1.55, 1.55):
        box(I, F, -0.22, 0.22, w - 0.18, w + 0.18, 0, 3.4, 'paint_yel')
        box(I, F, -0.3, 0.3, w - 0.26, w + 0.26, 0, 0.05, 'steel')
        for k in (-1, 1):
            beam3(I, F(0, w, rise - 0.08), F(k * 1.2, w * 0.45, rise - 0.08), 0.12, 0.08, 'paint_yel')
    box(I, F, -0.12, 0.12, -1.6, 1.6, 3.35, 3.5, 'paint_yel')
    solids.append(tuple(_ext([F(u, w, 0) for u in (-0.35, 0.35) for w in (-1.85, -1.25)])))
    solids.append(tuple(_ext([F(u, w, 0) for u in (-0.35, 0.35) for w in (1.25, 1.85)])))


def _ext(pts):
    return (min(p.x for p in pts), max(p.x for p in pts), min(p.y for p in pts), max(p.y for p in pts))


def hoist(M, x, y, ang):
    """A shop crane on castors with an engine block in its chain."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    ca, sa = math.cos(ang), math.sin(ang)
    F = Frame((x, y, 0), (ca, sa, 0), (-sa, ca, 0))
    for w in (-0.4, 0.4):
        beam3(I, F(-0.6, w, 0.12), F(0.9, w * 0.6, 0.12), 0.08, 0.08, 'paint_r')
    beam3(I, F(-0.5, 0, 0.12), F(-0.5, 0, 1.8), 0.1, 0.1, 'paint_r')
    beam3(I, F(-0.6, 0, 1.7), F(0.8, 0, 2.0), 0.09, 0.09, 'paint_r')
    beam3(I, F(-0.45, 0, 0.6), F(0.1, 0, 1.75), 0.06, 0.06, 'steel')
    beam3(I, F(0.8, 0, 2.0), F(0.8, 0, 1.2), 0.02, 0.02, 'steel')
    box(I, F, 0.5, 1.1, -0.28, 0.28, 0.6, 1.15, 'engine')
    if not LOD['far']:
        box(I, F, 0.55, 1.05, -0.36, 0.36, 1.0, 1.08, 'engine')


def lockers(M, x0, y, n, ang_face=0):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    for k in range(n):
        xa = x0 + k * 0.42
        bx(I, xa, xa + 0.4, y - 0.45, y, 0, 1.85, 'steel_g')
        if not LOD['far']:
            bx(I, xa + 0.05, xa + 0.35, y - 0.455, y - 0.45, 1.5, 1.6, 'shadow')


def garage(M, L, rnd, solids):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    # the game's own cars (car.js), each driven in through its door: a '57 sedan on the lift in bay 1, a '55 coupe in bay 2 with the
    # engine hoist at its nose, a muscle car backed into bay 3 ready to go; in bay 4 one under its cover (the user's model: dress)
    lift(M, 0.5 * BW, 13.5, math.pi / 2, 0.12, solids)
    park('sedan', 0.5 * BW, 13.5, math.pi / 2, colors=['#2f5d7c', '#e9e2cf'])
    park('coupe', 1.5 * BW, 11.8, math.pi / 2 + 0.05, colors=['#8e2a22', '#efe8d6'])
    hoist(M, 1.5 * BW + 1.6, 15.9, math.pi)
    park('muscle', 2.5 * BW, 14.0, -math.pi / 2 + 0.06, colors=['#24402e', '#151515'])
    # bay 4: a car under its cover (the user's model: dress)
    # benches and the pegboard along the back wall, tyres, drums, a compressor
    bench(WD, I, 0.8, 7.0, D - T - 0.78, rnd=rnd)
    pegboard(WD, 0.9, 6.8, D - T, 1.15, 2.3, rnd)
    bench(WD, I, 9.0, 13.5, D - T - 0.78, rnd=rnd)
    pegboard(WD, 9.1, 13.4, D - T, 1.15, 2.3, rnd)
    solids += [(0.8, 7.0, D - T - 0.8, D - T), (9.0, 13.5, D - T - 0.8, D - T)]
    # (the tyres and rims along the left wall: the user's models, dress)
    for k in range(6):
        drum(I, L - T - 0.4 - (k % 2) * 0.62, 3.0 + (k // 2) * 0.62, mat=['drum_r', 'drum_b', 'drum_g'][k % 3])
    drum(I, L - T - 1.0, 7.9, lying=True, mat='drum_b')
    solids.append((L - T - 1.3, L - T, 2.6, 5.0))
    solids.append((L - T - 1.47, L - T - 0.53, 7.58, 8.22))                # (the drum lying along x)
    cyl(I, (L - T - 0.6, 9.5), 0.3, 0.3, 1.6, 'paint_r', axis='z')
    bx(I, L - T - 1.0, L - T - 0.2, 9.0, 10.0, 0.0, 0.3, 'steel')
    solids.append((L - T - 1.0, L - T - 0.2, 9.0, 10.0))
    lockers(M, 16.5, D - T, 8)
    solids.append((16.5, 16.5 + 8 * 0.42, D - T - 0.45, D - T))
    office(M, L - T - 4.4, D - T - 3.6, 4.2, 3.4, rnd, solids)
    # a spare engine on a pallet, crates of parts
    pallet(WD, 2.5 * BW - 1.2, 21.0)
    box(I, Frame((2.5 * BW - 1.2, 21.0, 0.14), (1, 0, 0), (0, 1, 0)), -0.45, 0.45, -0.3, 0.3, 0.0, 0.55, 'engine')
    crate(WD, 2.5 * BW + 0.2, 21.2, 0, 1.0, 0.8, 0.7, 0.2)
    crate(WD, 2.5 * BW + 0.1, 21.1, 0.7, 0.8, 0.6, 0.5, 0.35)
    solids.append((2.5 * BW - 1.9, 2.5 * BW + 0.8, 20.4, 21.8))
    floor_lines(GR, L, rnd, bays=True)


def sugar(M, L, rnd, solids):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    # blocks of sacks on pallets, an aisle down the middle from the open door
    blocks = [(1.0, 6.4, 7.6, 13.2, 9), (1.0, 6.4, 14.6, 20.4, 8), (1.0, 6.4, 21.6, 26.5, 10), (17.6, 23.0, 7.6, 13.2, 7),
              (17.6, 23.0, 14.6, 20.4, 10), (17.6, 23.0, 21.6, 26.5, 6), (10.0, 14.0, 21.5, 26.5, 5)]
    for x0, x1, y0, y1, layers in blocks:
        stack(M, x0, x1, y0, y1, layers, rnd)
        solids.append((x0 - 0.1, x1 + 0.1, y0 - 0.1, y1 + 0.1))
    # the forklift (the prop: forklift_model.py; its forks along its +x, (x, y) its footprint's middle, 0.34 m ahead of its body's)
    a_ = math.pi * 0.55
    put(M, solids, 0, 'forklift', 12.2 + 0.34 * math.cos(a_), 9.5 + 0.34 * math.sin(a_), yaw=a_, check=False)
    # the platform scale, sack trucks, loose sacks, a tally desk
    bx(I, 9.0, 10.6, 14.5, 16.0, 0, 0.12, 'steel_g')
    bx(I, 10.45, 10.6, 15.8, 16.0, 0.12, 1.3, 'steel_g')
    bx(I, 10.2, 10.8, 15.8, 16.05, 1.2, 1.7, 'enamel_w')
    solids.append((9.0, 10.8, 14.5, 16.1))
    for k in range(3):
        sack(CL, Frame((9.2, 14.7, 0.12 + 0.24 * k), (1, 0, 0), (0, 1, 0)), 0.65, 0.65, 0.0, 0.2 * k)
    for x, y, a in ((8.0, 6.0, 0.3), (15.5, 7.0, -0.4)):
        sacktruck(I, x, y, a)
    bx(WD, 13.5, 15.0, 14.6, 15.4, 0.95, 1.0, 'timber')
    for xx in (13.55, 14.9):
        bx(WD, xx, xx + 0.05, 14.6, 15.4, 0.0, 0.95, 'timber_dk')
    bx(CL, 13.9, 14.3, 14.8, 15.1, 1.0, 1.01, 'paper')
    solids.append((13.5, 15.0, 14.6, 15.4))
    for k in range(9):          # (dropped between the doors, clear of the ways in)
        sack(CL, Frame((6.6 + rnd.random() * 2.8 + (k % 2) * 8.0, 2.6 + rnd.random() * 3.0, 0), (1, 0, 0), (0, 1, 0)), 0, 0, 0, rnd.random() * 3)
    floor_lines(GR, L, rnd, bays=False)


def stack(M, x0, x1, y0, y1, layers, rnd):
    """Pallets, and sacks on them in courses laid crosswise (a few slipped, the top course short)."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    nx, ny = int((x1 - x0) / 1.25), int((y1 - y0) / 1.05)
    for i in range(nx):
        for j in range(ny):
            pallet(WD, x0 + 0.62 + i * 1.25, y0 + 0.52 + j * 1.05)
    top = 0.14 + 0.24 * layers
    if LOD['far']:
        bx(CL, x0, x1, y0, y1, 0.14, top, 'sack')
        return
    F = Frame((x0, y0, 0), (1, 0, 0), (0, 1, 0))
    # only the sacks that can be seen: the outside of the block and its top two courses; the core one dark box (no light through)
    bx(CL, x0 + 0.5, x1 - 0.5, y0 + 0.5, y1 - 0.5, 0.14, top - 0.5, 'sack')
    for l in range(layers):
        z = 0.14 + 0.24 * l
        cross = l % 2
        su, sv = (0.95, 0.52) if not cross else (0.52, 0.95)
        nu, nv = int((x1 - x0) / su), int((y1 - y0) / sv)
        shrink = 1 if l == layers - 1 else 0
        for a in range(shrink, nu - shrink):
            for b in range(nv):
                if l < layers - 2 and 0 < a < nu - 1 and 0 < b < nv - 1:
                    continue
                if l == layers - 1 and rnd.random() < 0.3:
                    continue
                uu = (a + 0.5) * su + rnd.uniform(-0.03, 0.03)
                vv = (b + 0.5) * sv + rnd.uniform(-0.03, 0.03)
                sack(CL, F, uu, vv, z, (0 if not cross else math.pi / 2) + rnd.uniform(-0.05, 0.05))


def sacktruck(mb, x, y, a):
    ca, sa = math.cos(a), math.sin(a)
    F = Frame((x, y, 0), (ca, sa, 0), (-sa, ca, 0))
    for w in (-0.2, 0.2):
        beam3(mb, F(0, w, 0.15), F(-0.35, w, 1.25), 0.03, 0.03, 'paint_r')
    box(mb, F, 0.0, 0.25, -0.22, 0.22, 0.0, 0.02, 'steel')
    for w in (-0.27, 0.27):
        Fw = Frame(F(-0.05, w, 0.13), F.X, F.Z, F.N)
        lathe(mb, Fw, [(0.0, -0.03), (0.13, -0.03), (0.13, 0.03), (0.0, 0.03)], 10, 'rubber')


def rum(M, L, rnd, solids):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    # racks of casks three high down both sides, a gangway between
    for x0, x1 in ((T + 0.2, T + 2.0), (L - T - 2.0, L - T - 0.2)):
        rack(M, x0, x1, LANE + 0.4, D - T - 0.4, rnd)
        solids.append((x0, x1, LANE + 0.4, D - T - 0.4))
    # two great vats at the back, the still between them, pyramids of casks, crates of bottles
    for xv in (7.0, 17.0):
        vat(M, xv, D - 4.2, 1.7, 3.6)
        solids.append((xv - 1.85, xv + 1.85, D - 6.9, D - 2.4))      # (its iron stand and step reach out in front of it)
    still(M, 12.0, D - 3.6, solids)
    for xc, yc in ((8.0, 9.0), (15.5, 12.0)):
        pyramid(M, xc, yc, rnd)
        solids.append((xc - 1.7, xc + 1.7, yc - 1.4, yc + 1.4))
    for k in range(7):
        x, y = 10.3 + (k % 3) * 0.65, 17.5 + (k // 3) * 0.5
        crate(WD, x, y, 0.0 if k < 6 else 0.36, 0.6, 0.42, 0.36, rnd.uniform(-0.05, 0.05))
        if not LOD['far']:
            for b in range(6):
                bx(G, x - 0.22 + (b % 3) * 0.15, x - 0.14 + (b % 3) * 0.15, y - 0.1 + (b // 3) * 0.12, y - 0.04 + (b // 3) * 0.12,
                   (0.36 if k < 6 else 0.72), (0.36 if k < 6 else 0.72) + 0.1, 'bottle')
    solids.append((9.9, 12.3, 17.2, 18.8))
    cask(I, 16.4, 5.6, 0.0, rnd, standing=True)
    cask(I, 17.1, 5.1, 0.0, rnd, standing=True)
    floor_lines(GR, L, rnd, bays=False, gang=True)


def cask(mb, x, y, z, rnd, standing=False, ax='x', r=0.3, h=0.9, hoops=(0.12, 0.3, 0.7, 0.88)):
    """An oak cask: bellied staves, iron hoops."""
    seg = 8 if LOD['far'] else 12
    prof = [(0.0, 0.0), (r * 0.84, 0.0), (r * 0.86, 0.04), (r * 0.95, h * 0.2), (r, h * 0.5), (r * 0.95, h * 0.8), (r * 0.86, h - 0.04),
            (r * 0.84, h), (0.0, h)]
    if standing:
        F = Frame((x, y, z), (1, 0, 0), (0, 1, 0))
    else:
        c = V((x, y, z + r))
        F = Frame(c - V((h / 2, 0, 0)) if ax == 'x' else c - V((0, h / 2, 0)), (0, 1, 0) if ax == 'x' else (1, 0, 0), (0, 0, 1),
                  (1, 0, 0) if ax == 'x' else (0, 1, 0))
    lathe(mb, F, prof, seg, 'cask')
    if not LOD['far']:
        for t in hoops:
            rr = r * (0.9 + 0.1 * math.sin(math.pi * t)) + 0.006
            lathe(mb, Frame(F(0, 0, h * t - 0.02), F.X, F.N, F.Z), [(rr, 0.0), (rr, 0.04)], seg, 'castiron', cap=False)


def rack(M, x0, x1, y0, y1, rnd):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    n = int((y1 - y0) / 0.68)
    tiers = 3
    for t in range(tiers):
        z = t * 0.75
        for xx in (x0 + 0.25, x1 - 0.25):
            bx(WD, xx - 0.07, xx + 0.07, y0, y1, z, z + 0.12, 'timber_dk')
        for k in range(n):
            y = y0 + 0.34 + k * (y1 - y0 - 0.68) / max(1, n - 1)
            if rnd.random() < 0.1 and t == tiers - 1:
                continue
            cask(I, (x0 + x1) / 2, y, z + 0.08, rnd, ax='x', r=0.3, h=x1 - x0 - 0.15, hoops=(0.18, 0.82))   # (racked: two hoops show)
    for k in range(0, n + 1, 3):
        y = y0 + k * (y1 - y0) / n
        for xx in (x0 + 0.25, x1 - 0.25):
            bx(WD, xx - 0.06, xx + 0.06, y - 0.06, y + 0.06, 0, tiers * 0.75, 'timber_dk')


def vat(M, x, y, r, h):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    F = Frame((x, y, 0), (1, 0, 0), (0, 1, 0))
    seg = 12 if LOD['far'] else 24
    lathe(WD, F, [(0.0, 0.3), (r, 0.3), (r * 1.03, h * 0.5), (r * 0.98, h), (0.0, h)], seg, 'cask_v')
    for k in range(4):
        z = 0.3 + 0.5 + k * (h - 1.0) / 3
        rr = r * (1.0 + 0.03 * math.sin(math.pi * (z / h))) + 0.01
        lathe(I, Frame((x, y, z), (1, 0, 0), (0, 1, 0)), [(rr, 0.0), (rr, 0.07)], seg, 'castiron', cap=False)
    for a in range(4):
        ang = a * math.pi / 2 + 0.4
        bx(WD, x + math.cos(ang) * r * 0.7 - 0.12, x + math.cos(ang) * r * 0.7 + 0.12, y + math.sin(ang) * r * 0.7 - 0.12,
           y + math.sin(ang) * r * 0.7 + 0.12, 0.0, 0.3, 'timber_dk')
    # a ladder up its side, a walkway plank
    if not LOD['far']:
        for w in (-0.22, 0.22):
            beam3(WD, (x - r - 0.35, y + w, 0), (x - r - 0.05, y + w, h + 0.2), 0.05, 0.05, 'timber')
        for k in range(1, 11):
            t = k / 11
            beam3(WD, (x - r - 0.35 + 0.3 * t, y - 0.22, (h + 0.2) * t), (x - r - 0.35 + 0.3 * t, y + 0.22, (h + 0.2) * t), 0.04, 0.04, 'timber')


def still(M, x, y, solids):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    seg = 10 if LOD['far'] else 20
    bx(S, x - 1.0, x + 1.0, y - 1.0, y + 1.0, 0, 0.8, 'brick')                  # the brick firebox
    lathe(I, Frame((x, y, 0.8), (1, 0, 0), (0, 1, 0)),
          [(0.0, 0.0), (0.85, 0.0), (0.92, 0.5), (0.85, 1.0), (0.55, 1.35), (0.3, 1.55), (0.22, 1.9), (0.0, 1.9)], seg, 'copper')
    pts = [(x, y, 2.65), (x + 0.2, y, 3.05), (x + 0.7, y - 0.1, 3.2), (x + 1.4, y - 0.4, 2.9), (x + 2.0, y - 0.6, 2.4)]
    P.tube(I, pts, 0.09, 'copper', sides=8)
    lathe(WD, Frame((x + 2.3, y - 0.8, 0), (1, 0, 0), (0, 1, 0)), [(0.0, 0.0), (0.55, 0.0), (0.58, 1.2), (0.55, 2.4), (0.0, 2.4)], seg, 'cask_v')
    lathe(I, Frame((x - 0.9, y + 0.2, 0.8), (1, 0, 0), (0, 1, 0)), [(0.0, 0.0), (0.12, 0.0), (0.12, 0.25), (0.0, 0.25)], 8, 'castiron')
    solids.append((x - 1.05, x + 2.9, y - 1.4, y + 1.05))


def pyramid(M, xc, yc, rnd):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    for row, n in enumerate((5, 4, 3)):
        for k in range(n):
            x = xc + (k - (n - 1) / 2) * 0.62
            cask(I, x, yc - 0.55, row * 0.52, rnd, ax='y', r=0.3, h=1.1)


def rail_shop(M, L, rnd, solids):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    # the track: in through the second door, down the hangar to the buffer stop (rails flush in the concrete; no wagon on it: the
    # user had the boxcar taken out, it stood in the view from the yard's gate)
    xr = 1.5 * BW
    for g in (-0.7175, 0.7175):
        bx(I, xr + g - 0.035, xr + g + 0.035, -0.3, D - T - 1.0, 0.0, 0.025, 'railhead')
    bx(I, xr - 0.9, xr + 0.9, D - T - 1.2, D - T - 0.9, 0.0, 0.6, 'timber_dk')            # the buffer stop
    for g in (-0.6, 0.6):
        lathe(I, Frame((xr + g, D - T - 1.2, 0.45), (1, 0, 0), (0, 0, 1), (0, -1, 0)), [(0.0, 0.0), (0.14, 0.0), (0.14, 0.25), (0.0, 0.25)], 10, 'castiron')
    # the gantry crane over bays 3 and 4: runway beams on columns, the bridge, the crab and hook
    ya, yb = 4.0, D - 3.0
    for xg in (2 * BW + 0.6, L - T - 0.6):
        for y in (ya, (ya + yb) / 2, yb):
            bx(I, xg - 0.15, xg + 0.15, y - 0.15, y + 0.15, 0, 5.0, 'paint_yel')
            solids.append((xg - 0.2, xg + 0.2, y - 0.2, y + 0.2))
        ibeam(I, (xg, ya - 0.3, 5.2), (xg, yb + 0.3, 5.2), 0.4, 0.25, 'paint_yel')
    yb_ = 11.0
    ibeam(I, (2 * BW + 0.4, yb_, 5.65), (L - T - 0.4, yb_, 5.65), 0.5, 0.3, 'paint_yel')
    ibeam(I, (2 * BW + 0.4, yb_ + 0.9, 5.65), (L - T - 0.4, yb_ + 0.9, 5.65), 0.5, 0.3, 'paint_yel')
    xc = 3.2 * BW
    bx(I, xc - 0.6, xc + 0.6, yb_ - 0.2, yb_ + 1.1, 5.4, 6.0, 'steel')
    for dy in (0.25, 0.65):
        beam3(I, (xc, yb_ + dy, 5.4), (xc, yb_ + dy, 2.4), 0.02, 0.02, 'steel')
    bx(I, xc - 0.2, xc + 0.2, yb_ + 0.2, yb_ + 0.7, 2.1, 2.45, 'paint_yel')
    P.tube(I, [(xc, yb_ + 0.45, 2.1), (xc + 0.15, yb_ + 0.45, 1.85), (xc, yb_ + 0.45, 1.65), (xc - 0.1, yb_ + 0.45, 1.8)], 0.035, 'steel')
    # machines along the left wall: a lathe, a drill press, a grinder; the steel rack; an anvil on its block; a forge
    machine_lathe(M, T + 1.0, 6.0, solids)
    drill_press(M, T + 0.8, 10.5, solids)
    bench(WD, I, T + 0.2, T + 3.0, D - T - 0.8, rnd=rnd)
    solids.append((T + 0.2, T + 3.0, D - T - 0.8, D - T))
    steel_rack(M, T + 0.2, 15.0, 22.0)
    solids.append((T + 0.2, T + 1.6, 15.0, 22.0))
    bx(WD, 7.0, 7.5, 6.0, 6.5, 0, 0.55, 'timber_dk')
    bx(I, 6.85, 7.65, 6.12, 6.38, 0.55, 0.8, 'castiron')
    solids.append((6.85, 7.65, 6.0, 6.5))
    lockers(M, 3 * BW + 0.5, D - T, 6)
    solids.append((3 * BW + 0.5, 3 * BW + 0.5 + 6 * 0.42, D - T - 0.45, D - T))
    for k in range(4):
        drum(I, T + 0.5 + (k % 2) * 0.62, 3.0 + (k // 2) * 0.62, mat='drum_r' if k % 2 else 'drum_g')
    solids.append((T, T + 1.5, 2.6, 4.3))
    # loose sleepers and rails on the floor
    for k in range(5):
        bx(WD, 2 * BW + 2.0, 2 * BW + 4.6, LANE + 0.6 + k * 0.4, LANE + 0.85 + k * 0.4, 0, 0.15, 'timber_dk')
    solids.append((2 * BW + 2.0, 2 * BW + 4.6, LANE + 0.6, LANE + 2.6))
    floor_lines(GR, L, rnd, bays=False)


def boxcar(M, x, y, solids):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    hl, hw = 5.4, 1.4
    z0 = 1.05
    bx(WD, x - hw, x + hw, y - hl, y + hl, z0, z0 + 2.8, 'boxcar')
    # the curved roof
    n = 6
    pts, faces = [], []
    for k in range(n + 1):
        a = math.pi * k / n
        xx = x - math.cos(a) * (hw + 0.05)
        zz = z0 + 2.8 + math.sin(a) * 0.28
        pts += [(xx, y - hl - 0.05, zz), (xx, y + hl + 0.05, zz)]
        if k:
            faces.append((2 * k - 2, 2 * k - 1, 2 * k + 1, 2 * k))
    I.add(pts, faces, 'boxcar_r')
    if not LOD['far']:
        for s in (-1, 1):
            xs = x + s * (hw + 0.005)
            for k in range(-4, 5):
                yy = y + k * 1.2
                bx(I, xs - 0.02, xs + 0.02, yy - 0.04, yy + 0.04, z0, z0 + 2.8, 'steel')
            bx(WD, xs - 0.04 * s - 0.03, xs - 0.04 * s + 0.03, y - 1.0, y + 1.0, z0 + 0.1, z0 + 2.5, 'boxcar')     # the sliding door
            bx(I, xs - 0.05, xs + 0.05, y - 1.3, y + 1.3, z0 + 2.5, z0 + 2.6, 'steel')
    # the underframe, the bogies, the buffers
    bx(I, x - hw + 0.1, x + hw - 0.1, y - hl, y + hl, z0 - 0.3, z0, 'steel')
    for yb in (y - hl + 1.4, y + hl - 1.4):
        bx(I, x - 1.0, x + 1.0, yb - 1.1, yb + 1.1, 0.45, 0.75, 'steel')
        for yw in (yb - 0.8, yb + 0.8):
            for g in (-0.7175, 0.7175):
                lathe(I, Frame((x + g, yw, 0.45), (0, 1, 0), (0, 0, 1), (1, 0, 0)), [(0.0, -0.06), (0.45, -0.06), (0.47, 0.0), (0.45, 0.06), (0.0, 0.06)],
                      8 if LOD['far'] else 14, 'castiron')
    for ye in (y - hl - 0.4, y + hl + 0.4):
        for g in (-0.85, 0.85):
            lathe(I, Frame((x + g, ye, z0 - 0.1), (1, 0, 0), (0, 0, 1), (0, -1, 0)), [(0.0, -0.4), (0.18, -0.4), (0.18, 0.4), (0.0, 0.4)], 8, 'castiron')
    solids.append((x - hw - 0.1, x + hw + 0.1, y - hl - 0.6, y + hl + 0.6))


def machine_lathe(M, x, y, solids):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    for yy in (y - 1.2, y + 1.2):
        bx(I, x - 0.25, x + 0.25, yy - 0.2, yy + 0.2, 0, 0.85, 'steel_g')
    bx(I, x - 0.3, x + 0.3, y - 1.5, y + 1.5, 0.85, 1.05, 'steel_g')
    bx(I, x - 0.35, x + 0.35, y - 1.5, y - 0.8, 1.05, 1.5, 'steel_g')
    lathe(I, Frame((x, y - 0.8, 1.3), (1, 0, 0), (0, 0, 1), (0, 1, 0)), [(0.0, 0.0), (0.18, 0.0), (0.18, 0.12), (0.0, 0.12)], 12, 'chrome')
    bx(I, x - 0.2, x + 0.2, y + 0.9, y + 1.3, 1.05, 1.4, 'steel_g')
    bx(I, x - 0.25, x + 0.25, y - 0.2, y + 0.2, 1.05, 1.25, 'steel')
    solids.append((x - 0.4, x + 0.4, y - 1.6, y + 1.6))


def drill_press(M, x, y, solids):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    bx(I, x - 0.3, x + 0.3, y - 0.35, y + 0.35, 0, 0.1, 'steel_g')
    lathe(I, Frame((x - 0.15, y, 0.1), (1, 0, 0), (0, 1, 0)), [(0.06, 0.0), (0.06, 1.9), (0.0, 1.9)], 10, 'chrome')
    bx(I, x - 0.2, x + 0.35, y - 0.18, y + 0.18, 1.5, 1.9, 'steel_g')
    bx(I, x - 0.05, x + 0.4, y - 0.25, y + 0.25, 0.8, 0.85, 'steel_g')
    beam3(I, (x + 0.25, y, 1.5), (x + 0.25, y, 1.25), 0.03, 0.03, 'chrome')
    solids.append((x - 0.35, x + 0.45, y - 0.4, y + 0.4))


def steel_rack(M, x0, y0, y1):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    for y in (y0, (y0 + y1) / 2, y1):
        bx(I, x0, x0 + 0.1, y - 0.05, y + 0.05, 0, 2.2, 'steel_g')
        for z in (0.5, 1.1, 1.7):
            beam3(I, (x0, y, z), (x0 + 1.3, y, z + 0.15), 0.06, 0.06, 'steel_g')
    for k, z in enumerate((0.58, 1.18, 1.78)):
        for j in range(4):
            beam3(I, (x0 + 0.3 + j * 0.25, y0 - 0.3, z + 0.03 * j + 0.04), (x0 + 0.3 + j * 0.25, y1 + 0.3, z + 0.03 * j + 0.04), 0.07, 0.07,
                  'rust' if (j + k) % 2 else 'steel')


def boat_shed(M, L, rnd, solids):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    # the fishing boat on its cradle in the middle bay, its bow to the open door
    boat(M, 1.5 * BW, 13.5, solids)
    # a new hull in frame in bay 1: keel, stem, sternpost and ribs
    hull_frame(M, 0.5 * BW, 15.0, solids)
    # timber stacked on bearers along the right wall, sawhorses, nets and buoys, oars, paint drums
    for k in range(6):
        z = 0.2 + k * 0.18
        bx(WD, L - T - 1.6, L - T - 0.2, LANE + 0.4, LANE + 9.4, z, z + 0.15, 'timber' if k % 2 else 'timber_dk')
        if k < 5:
            for y in (LANE + 0.7, LANE + 4.9, LANE + 9.1):
                bx(WD, L - T - 1.6, L - T - 0.2, y - 0.05, y + 0.05, z + 0.15, z + 0.18, 'timber_dk')
    solids.append((L - T - 1.7, L - T, LANE + 0.3, LANE + 9.5))
    for x, y in ((15.2, 8.0), (16.2, 10.0)):
        for d in (-0.45, 0.45):
            beam3(WD, (x + d, y - 0.4, 0), (x + d * 0.4, y, 0.8), 0.06, 0.06, 'timber')
            beam3(WD, (x + d, y + 0.4, 0), (x + d * 0.4, y, 0.8), 0.06, 0.06, 'timber')
        bx(WD, x - 0.5, x + 0.5, y - 0.06, y + 0.06, 0.8, 0.92, 'timber')
    bx(WD, 14.7, 16.9, 8.8, 9.15, 0.92, 0.98, 'timber')
    # nets hung over a beam across the back: folds of dark netting
    for k in range(3):
        x0 = L - T - 6.5 + k * 2.0
        net(CL, x0, D - T - 0.6, rnd)
    bx(I, L - T - 7.0, L - T - 0.4, D - T - 0.7, D - T - 0.5, 3.4, 3.5, 'timber_dk')
    solids.append((L - T - 6.6, L - T - 0.6, D - T - 0.85, D - T))         # (the nets hang from 3.45 m to 0.45 m)
    for k in range(8):
        F = Frame((T + 0.5 + (k % 4) * 0.5, D - T - 0.5 - (k // 4) * 0.5, 0.25), (1, 0, 0), (0, 1, 0))
        lathe(CL, F, [(0.0, -0.25), (0.18, -0.2), (0.25, 0.0), (0.18, 0.2), (0.0, 0.25)], 10, 'buoy_o' if k % 3 else 'buoy_w')
    solids.append((T, T + 2.3, D - T - 1.3, D - T))
    for k in range(5):
        beam3(WD, (L - T - 0.15, 17.2 + k * 0.3, 0.0), (L - T - 0.15, 17.4 + k * 0.3, 3.2), 0.05, 0.03, 'timber')
    for k, (dx, dy) in enumerate(((0.4, 3.2), (1.02, 3.2), (0.4, 3.82))):
        drum(I, T + dx, dy, mat=['drum_w', 'drum_b', 'drum_r'][k])
    solids.append((T, T + 1.4, 2.8, 4.2))
    floor_lines(GR, L, rnd, bays=False, shavings=True)


def boat(M, x, y, solids):
    """A wooden fishing boat, 9.6 m, planked and painted white, a red bottom, a blue sheer strake; the wheelhouse, the mast stump."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    Lh = 4.8
    zk = 0.9                         # the keel's bottom, on the cradle
    st = 14 if not LOD['far'] else 7
    ns = 9 if not LOD['far'] else 5

    def sec(t):                      # t from -1 (stern) to 1 (bow): half-breadth, depth, sheer
        hb = 1.45 * (1 - abs(t) ** 2.4) ** 0.6 if t > 0 else 1.45 * (1 - (abs(t) * 0.92) ** 3) ** 0.5
        hb = max(hb, 0.05)
        dep = 1.5 * (1 - 0.25 * abs(t) ** 2)
        sheer = 0.15 * t * t + (0.2 * t if t > 0 else 0)
        return hb, dep, sheer
    rows = []
    for i in range(st + 1):
        t = -1 + 2 * i / st
        hb, dep, sheer = sec(t)
        yy = y + t * Lh
        ring_ = []
        for k in range(ns + 1):
            a = -math.pi / 2 + math.pi * k / ns          # from keel (bottom) up to the sheer on the right
            s = math.sin(a)
            xx = x + hb * math.cos(a) ** 0.7
            zz = zk + (dep + sheer) * (1 + s) / 2
            ring_.append((xx, yy, zz))
        rows.append(ring_)
    for side in (1, -1):
        pts, faces = [], []
        for i, r in enumerate(rows):
            for k, (xx, yy, zz) in enumerate(r):
                pts.append((x + (xx - x) * side, yy, zz))
        m = ns + 1
        for i in range(st):
            for k in range(ns):
                a, b = i * m + k, (i + 1) * m + k
                f = (a, b, b + 1, a + 1)
                zz = rows[i][k][2]
                mat = 'boat_r' if zz < zk + 0.75 else 'boat_b' if k >= ns - 1 else 'boat_w'
                WD.add([pts[j] for j in f], [(0, 1, 2, 3)], mat)
    # the deck, the transom
    deck = [rows[i][-1] for i in range(st + 1)]
    pts = [p for p in deck] + [(x - (p[0] - x), p[1], p[2]) for p in deck]
    n = st + 1
    WD.add(pts, [(i, i + 1, n + i + 1, n + i) for i in range(st)], 'timber')
    tr = rows[0]
    WD.add([p for p in tr] + [(x - (p[0] - x), p[1], p[2]) for p in tr], [(k, k + 1, ns + 1 + k + 1, ns + 1 + k) for k in range(ns)], 'boat_w')
    # bulwark rail, wheelhouse, mast, rudder
    for side in (1, -1):
        P.tube(WD, [(x + (p[0] - x) * side, p[1], p[2] + 0.12) for p in deck[1:-1]], 0.05, 'boat_b', sides=5)
    zd = zk + sec(-0.3)[1] + sec(-0.3)[2]
    bx(WD, x - 0.8, x + 0.8, y - 2.6, y - 0.9, zd, zd + 1.7, 'boat_w')
    bx(WD, x - 0.9, x + 0.9, y - 2.7, y - 0.8, zd + 1.7, zd + 1.8, 'boat_b')
    if not LOD['far']:
        for xx in (x - 0.81, x + 0.81):
            G.add([(xx, y - 2.3, zd + 1.0), (xx, y - 1.2, zd + 1.0), (xx, y - 1.2, zd + 1.5), (xx, y - 2.3, zd + 1.5)], [(0, 1, 2, 3)], 'glass')
        G.add([(x - 0.6, y - 0.89, zd + 1.0), (x + 0.6, y - 0.89, zd + 1.0), (x + 0.6, y - 0.89, zd + 1.5), (x - 0.6, y - 0.89, zd + 1.5)], [(0, 1, 2, 3)], 'glass')
    lathe(WD, Frame((x, y + 1.2, zd), (1, 0, 0), (0, 1, 0)), [(0.11, 0.0), (0.08, 3.2), (0.0, 3.2)], 8, 'timber')
    bx(WD, x - 0.05, x + 0.05, y - Lh - 0.45, y - Lh + 0.1, zk + 0.1, zk + 1.2, 'boat_r')
    bx(WD, x - 0.08, x + 0.08, y - Lh, y + Lh, zk - 0.12, zk + 0.05, 'timber_dk')
    # the cradle: blocks under the keel, shores to the bilges
    for yy in (y - 3.0, y, y + 3.0):
        bx(WD, x - 0.35, x + 0.35, yy - 0.35, yy + 0.35, 0.0, zk - 0.12, 'timber_dk')
        for s in (-1, 1):
            beam3(WD, (x + s * 2.3, yy, 0.0), (x + s * 1.2, yy, zk + 0.55), 0.14, 0.14, 'timber')
    solids.append((x - 2.4, x + 2.4, y - Lh - 0.5, y + Lh + 0.2))


def hull_frame(M, x, y, solids):
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    Lh = 3.6
    bx(WD, x - 0.08, x + 0.08, y - Lh, y + Lh, 0.55, 0.75, 'timber')
    for yy in (y - 2.5, y, y + 2.5):
        bx(WD, x - 0.3, x + 0.3, yy - 0.3, yy + 0.3, 0, 0.55, 'timber_dk')
    beam3(WD, (x, y + Lh, 0.7), (x, y + Lh + 0.5, 2.2), 0.14, 0.14, 'timber')
    beam3(WD, (x, y - Lh, 0.7), (x, y - Lh - 0.15, 2.0), 0.14, 0.14, 'timber')
    n = 8
    for k in range(n):
        t = -1 + 2 * (k + 0.5) / n
        hb = 1.1 * (1 - abs(t) ** 2.2) ** 0.6 + 0.08
        yy = y + t * Lh
        pts = []
        for s in range(-6, 7):
            a = s / 6 * math.pi / 2
            pts.append((x + hb * math.sin(a), yy, 0.75 + 1.3 * (1 - math.cos(a)) ** 0.9))
        P.tube(WD, pts, 0.05, 'timber', sides=4)
    # a ribband or two along the frames
    for s in (-1, 1):
        pts = []
        for k in range(n):
            t = -1 + 2 * (k + 0.5) / n
            hb = 1.1 * (1 - abs(t) ** 2.2) ** 0.6 + 0.08
            pts.append((x + s * hb * 0.95, y + t * Lh, 1.8))
        P.tube(WD, pts, 0.04, 'timber', sides=4)
    solids.append((x - 1.3, x + 1.3, y - Lh - 0.3, y + Lh + 0.6))


def net(mb, x0, y, rnd):
    """A fishing net hung over the beam: a draped sheet in folds."""
    if LOD['far']:
        bx(mb, x0, x0 + 1.8, y - 0.1, y + 0.1, 0.4, 3.4, 'net')
        return
    nx, nz = 10, 8
    pts, faces = [], []
    for j in range(nz + 1):
        for i in range(nx + 1):
            u = x0 + 1.8 * i / nx
            z = 3.45 - 3.0 * j / nz * (1 - 0.15 * math.sin(math.pi * i / nx))
            w = 0.12 * math.sin(i * 1.7 + j * 0.3) + 0.08 * math.sin(j * 1.3)
            pts.append((u, y + w, z))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + 1, a + nx + 2, a + nx + 1))
    mb.add(pts, faces, 'net')


def floor_lines(mb, L, rnd, bays=True, gang=False, shavings=False):
    """Paint on the floor (the bay lines, the gangways), oil stains, a drain."""
    def strip(x0, x1, y0, y1, mat, z=0.004):
        mb.add([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [(0, 1, 2, 3)], mat)
    if bays:
        nb = int(round(L / BW))
        for i in range(nb):
            for x in (i * BW + 1.2, (i + 1) * BW - 1.2):
                strip(x - 0.05, x + 0.05, 1.0, 20.0, 'paint_y')
    else:
        for x in (L / 2 - 2.0, L / 2 + 2.0):
            strip(x - 0.05, x + 0.05, 0.6, D - 4.0, 'paint_y')
    if LOD['far']:
        return
    for k in range(14 if bays else 7):      # old oil (tinted into the floor's colours by the exporter: STAINS)
        cx, cy = T + 1 + rnd.random() * (L - 2 * T - 2), T + 1 + rnd.random() * (D - 2 * T - 2)
        STAINS.append((cx, cy, 0.4 + rnd.random() * 1.0, 1.0 + rnd.random() * 0.6, rnd.uniform(0, 3.14), 'stain', 0.85))
    if shavings:
        for k in range(8):
            cx, cy = 6 + rnd.random() * 12, 6 + rnd.random() * 15
            STAINS.append((cx, cy, 0.5 + rnd.random() * 0.8, 1.0 + rnd.random() * 0.5, rnd.uniform(0, 3.14), 'shavings', 1.0))
    # the drain down the middle
    strip(L / 2 - 0.15, L / 2 + 0.15, 2.0, D - 2.0, 'grate', z=0.002)


THEMES = {'garage': garage, 'sugar': sugar, 'rum': rum, 'rail': rail_shop, 'boat': boat_shed}


def build(hid):
    """The hangar hid: its mesh builders (by KEYS), its length L, height and the solid boxes."""
    h = HANGARS[hid]
    rnd = random.Random(h['seed'])
    M, _ = mbs(hid)
    M['proxy'] = MB(hid + '_proxy')
    PLACED.clear(); STAINS.clear(); KEEP.clear(); LANES.clear(); CARS.clear(); LIGHTS.clear(); NOGO.clear()
    nb = h['bays']
    L = nb * BW
    solids = []
    shell(M, L, nb, h['doors'], h['num'], rnd, solids, h['office'] and False)
    n_full = len(solids)
    for i in range(nb):          # the way in through every door: kept clear of everything for 7 m
        cu = (i + 0.5) * BW
        LANES.append((cu - DW / 2 + 0.12, cu + DW / 2 - 0.12, -0.5, LANE))
    KEEP.extend(LANES)
    roof(M, L, nb, rnd)
    if not LOD['box']:
        THEMES[h['theme']](M, L, random.Random(h['seed'] + 1), solids)
        dress(M, L, nb, h, random.Random(h['seed'] + 3), solids, n_full)
        workshop(M, L, nb, h, random.Random(h['seed'] + 5), solids, n_full)
        derelict(M, L, nb, h, random.Random(h['seed'] + 2), solids, n_full)
    else:
        # seen from far off through an open door: the dark inside
        for i, k in enumerate(h['doors']):
            cu = (i + 0.5) * BW
            P.quad(M['interior'], FI, cu - DW / 2, cu + DW / 2, 0, DZ + DR, 'shadow', w=0.4)
    for c in solids:
        assert c[0] < c[1] and c[2] < c[3], (hid, c)
    lane_check(hid, M, solids, n_full)
    return M, L, AZ, heights(M, solids, n_full, EZ - 0.5)


# ------------------------------------------------------------------ the years: what disuse leaves in a works hall
def _free(solids, n_full, r, m=0.1):
    """Whether rectangle r [x0, x1, y0, y1] keeps m clear of every prop's solid (those after the first n_full, the walls), of the ways
    in through the doors and of the cars' places (KEEP)."""
    return not any(r[0] < c[1] + m and r[1] > c[0] - m and r[2] < c[3] + m and r[3] > c[2] - m for c in solids[n_full:]) and \
        not any(r[0] < c[1] and r[1] > c[0] and r[2] < c[3] and r[3] > c[2] for c in KEEP)


class Box(tuple):
    """A solid: (x0, x1, y0, y1), the square round it, as every check here reads it; turned off the square, its own box in .obb
    (cx, cy, half length, half width, angle): the game collides with that (heights), so a thing set at an angle stops you at its sides,
    not at an invisible square round it."""
    obb = None


def obb(cx, cy, hl, hw, ang):
    """The solid of a box hl by hw (halves) at (cx, cy), its length along ang."""
    ca, sa = abs(math.cos(ang)), abs(math.sin(ang))
    ex, ey = hl * ca + hw * sa, hl * sa + hw * ca
    b = Box((cx - ex, cx + ex, cy - ey, cy + ey))
    if min(ca, sa) > 2e-3:
        b.obb = (round(cx, 3), round(cy, 3), round(hl, 3), round(hw, 3), round(ang, 4))
    return b


NOGO = []        # the insides of the open containers (yard_layout): nothing is strewn in them, not even a weed

LANE = 7.0       # how far in from each door (and out in the yard) the way is kept clear
KEEP = []        # rectangles nothing may stand in: the lanes, the cars' places
LANES = []       # the lanes alone (lane_check)
LIGHTS = []      # the lamps that light the night here: [x, y, z] of each bulb (the model's frame); the game adds them to its own lamps
CARS = []        # the game's own cars parked here: [model, x, y, yaw (their nose along (cos, sin)), state 'parked' | 'wreck', [paint, trim]]


def park(model, x, y, yaw, state='parked', colors=None):
    """One of the game's own cars (car.js: sedan, coupe, muscle, cabrio, taxi...) stands here; the game puts it there (hangars.js). Its
    place is kept clear (KEEP)."""
    CARS.append([model, round(x, 3), round(y, 3), round(yaw, 4), state, colors])
    ca, sa = math.cos(yaw), math.sin(yaw)
    hl, hw = (2.85, 1.2) if model not in ('truck', 'armytruck', 'jeep') else (2.95, 1.25)
    xs = [x + ca * u - sa * w for u in (-hl, hl) for w in (-hw, hw)]
    ys = [y + sa * u + ca * w for u in (-hl, hl) for w in (-hw, hw)]
    KEEP.append((min(xs), max(xs), min(ys), max(ys)))


def lane_check(hid, M, solids, n_full):
    """Says what stands in a way in (a prop's solid, or anything from ankle to head height): there must be nothing."""
    bad = 0
    for k, (x0, x1, y0, y1) in enumerate(LANES):
        for c in solids[n_full:]:
            if c[0] < x1 and c[1] > x0 and c[2] < y1 and c[3] > y0:
                print('BLOCKED', hid, 'lane', k, 'solid', [round(v, 2) for v in c]); bad += 1
        for g, mb in M.items():
            pts = [p for p in mb.v if 0.03 < p[2] < 2.6 and x0 + 0.02 < p[0] < x1 - 0.02 and y0 + 0.02 < p[1] < y1 - 0.02]
            if pts:
                print('BLOCKED', hid, 'lane', k, g, len(pts), 'pts', [round(min(p[i] for p in pts), 2) for i in (0, 1)],
                      [round(max(p[i] for p in pts), 2) for i in (0, 1)]); bad += 1
    if not bad:
        print('LANES CLEAR', hid, len(LANES))
    print('LIGHTS', hid, len(LIGHTS), 'PROPS', len(PLACED))
    if not LOD['far']:
        audit(hid, M, solids, n_full)


def audit(hid, M, solids, n_full):
    """Double check, printed: a model standing in another or in the built clutter (OVERLAP), a solid with nothing in it (EMPTY: an
    invisible wall). The built pieces' cells (0.2 m), from their faces between ankle and head height."""
    C = 0.2
    cells = {}
    fl = lambda v: math.floor(v / C)
    gh = ground_out()[0] if hid == 'building18' else None

    def base(x, y):                        # (the ground: the floor, or round the yard's walls the lower ground there)
        if gh is None or not (x < -0.4 or y < -0.4 or x > YX + 0.4 or y > YY + 0.4):
            return 0.0
        return gh(x, y) or 0.0
    for g, mb in M.items():
        for f, mi in zip(mb.f, mb.fm):
            pts = [mb.v[i] for i in f]
            xs, ys = [p[0] for p in pts], [p[1] for p in pts]
            b0 = base(sum(xs) / len(xs), sum(ys) / len(ys))
            zs = [p[2] - b0 for p in pts]
            if max(zs) < 0.08 or min(zs) > 2.0:
                continue
            if max(xs) - min(xs) > 0.6 and max(ys) - min(ys) > 0.6 and max(zs) - min(zs) > 2.5:
                continue                                                # (big slanting faces; an upright face square to x or y marks its strip)
            for i in range(fl(min(xs)), fl(max(xs)) + 1):
                for j in range(fl(min(ys)), fl(max(ys)) + 1):
                    cells.setdefault((i, j), set()).add(g if g == 'proxy' else g + ':' + mb.mats[mi])
    P = M['proxy']
    boxes = []
    for k in range(0, len(P.v) - 7, 8):
        q = P.v[k:k + 8]
        b0 = base(sum(p[0] for p in q) / 8, sum(p[1] for p in q) / 8)
        boxes.append((min(p[0] for p in q), max(p[0] for p in q), min(p[1] for p in q), max(p[1] for p in q), min(p[2] for p in q) - b0, max(p[2] for p in q) - b0))
    over = empty = 0
    for a, (bx, e) in enumerate(zip(boxes, PLACED)):
        x0, x1, y0, y1, z0, z1 = bx
        if z0 > 0.1 or z1 - z0 < 0.2:
            continue
        hits, n = {}, 0
        for i in range(fl(x0 + 0.08), fl(x1 - 0.08) + 1):
            for j in range(fl(y0 + 0.08), fl(y1 - 0.08) + 1):
                n += 1
                for h in cells.get((i, j), ()):
                    hits[h] = hits.get(h, 0) + 1
        bad = [h for h, c in hits.items() if c >= max(2, n * 0.4) and h != 'proxy' and not h.startswith(('walls:', 'ground:', 'stone:conc', 'stone:paint'))]
        if bad:
            print('OVERLAP', hid, e[0], [round(v, 2) for v in e[1:4]], 'in', bad[:3]); over += 1
        for b2, e2 in list(zip(boxes, PLACED))[a + 1:]:
            X0, X1, Y0, Y1, Z0, Z1 = b2
            if Z0 > 0.1 or Z1 - Z0 < 0.2:
                continue
            if min(x1, X1) - max(x0, X0) > 0.08 and min(y1, Y1) - max(y0, Y0) > 0.08:
                print('OVERLAP', hid, e[0], [round(v, 2) for v in e[1:4]], 'and', e2[0], [round(v, 2) for v in e2[1:4]]); over += 1
    for k, c in enumerate(solids[n_full:]):
        x0, x1, y0, y1 = c[:4]
        o = getattr(c, 'obb', None) or ((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, 0.0)
        cx, cy, hl, hw, a = o
        ca, sa = math.cos(a), math.sin(a)
        n = hit = 0
        for i in range(fl(x0), fl(x1) + 1):
            for j in range(fl(y0), fl(y1) + 1):
                px, py = (i + 0.5) * C - cx, (j + 0.5) * C - cy
                u, w = abs(px * ca + py * sa), abs(-px * sa + py * ca)
                if u > hl or w > hw or (u < hl - 0.4 and w < hw - 0.4):
                    continue                                            # (outside it, or deep inside it: only its edge is bumped into)
                # (a face on the edge may fall in the next cell out, as the grid happens to lie: that cell counts too)
                n += 1; hit += any((i + di, j + dj) in cells for di in (-1, 0, 1) for dj in (-1, 0, 1))
        if n and hit < max(1, 0.3 * n):
            print('EMPTY', hid, 'solid', [round(v, 2) for v in c[:4]], f'{hit}/{n}'); empty += 1
    print('AUDIT', hid, 'overlaps', over, 'empty solids', empty)


def blob(mb, cx, cy, r, z, mat, rnd, n=14, stretch=1.0, ang=0.0):
    """A flat irregular patch on the floor (a stain, a puddle)."""
    ph = [rnd.uniform(0, 6.28) for _ in range(3)]
    ca, sa = math.cos(ang), math.sin(ang)
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        rr = r * (1 + 0.26 * math.sin(2 * a + ph[0]) + 0.16 * math.sin(3 * a + ph[1]) + 0.08 * math.sin(5 * a + ph[2]))
        x, y = rr * math.cos(a) * stretch, rr * math.sin(a)
        pts.append((cx + x * ca - y * sa, cy + x * sa + y * ca, z))
    mb.add(pts, [tuple(range(n))], mat)


def rubble(M, cx, cy, rnd, r=0.9):
    """A heap of fallen brick and plaster at a wall's foot: a low mound, loose bricks and flakes of whitewash round it."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    n = 9
    ring_pts = [(cx + r * (0.75 + 0.25 * rnd.random()) * math.cos(2 * math.pi * i / n), cy + r * (0.6 + 0.25 * rnd.random()) * math.sin(2 * math.pi * i / n), 0.0) for i in range(n)]
    mid = [(cx + (p[0] - cx) * 0.45, cy + (p[1] - cy) * 0.45, r * rnd.uniform(0.28, 0.4)) for p in ring_pts]
    top = (cx + rnd.uniform(-0.1, 0.1), cy, r * 0.5)
    pts = ring_pts + mid + [top]
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [(n + i, n + (i + 1) % n, 2 * n) for i in range(n)]
    S.add(pts, faces, 'rubble')
    if LOD['far']:
        return
    for k in range(10):
        a, d = rnd.uniform(0, 6.28), r * rnd.uniform(0.7, 1.7)
        obox(S, (cx + d * math.cos(a), cy + d * math.sin(a) * 0.8), 0.11, 0.055, 0.0, 0.065, rnd.uniform(0, 3.14), 'brick' if k % 3 else 'brick_dk')
    for k in range(7):
        a, d = rnd.uniform(0, 6.28), r * rnd.uniform(0.6, 1.9)
        obox(W, (cx + d * math.cos(a), cy + d * math.sin(a) * 0.8), rnd.uniform(0.06, 0.18), rnd.uniform(0.04, 0.12), 0.0, 0.015, rnd.uniform(0, 3.14), 'lime')


def bin_open(mb, cx, cy, sx, sy, sz, ang, mat):
    """An open steel box (a bin, a tray): four sides and a bottom, empty."""
    ca, sa = math.cos(ang), math.sin(ang)
    F = Frame((cx, cy, 0), (ca, sa, 0), (-sa, ca, 0))
    t = 0.02
    box(mb, F, -sx, sx, -sy, sy, 0.0, 0.03, mat)
    box(mb, F, -sx, sx, -sy, -sy + t, 0.0, sz, mat)
    box(mb, F, -sx, sx, sy - t, sy, 0.0, sz, mat)
    box(mb, F, -sx, -sx + t, -sy, sy, 0.0, sz, mat)
    box(mb, F, sx - t, sx, -sy, sy, 0.0, sz, mat)


def barrow(M, cx, cy, ang):
    """A builder's wheelbarrow: a steel tray, a wheel, two handles and legs."""
    I = M['iron']
    ca, sa = math.cos(ang), math.sin(ang)
    F = Frame((cx, cy, 0), (ca, sa, 0), (-sa, ca, 0))
    tray = [F(-0.45, -0.3, 0.68), F(0.35, -0.3, 0.68), F(0.35, 0.3, 0.68), F(-0.45, 0.3, 0.68),
            F(-0.25, -0.18, 0.32), F(0.2, -0.18, 0.32), F(0.2, 0.18, 0.32), F(-0.25, 0.18, 0.32)]
    I.add(tray, [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'drum_g')
    lathe(I, Frame(F(0.55, -0.05, 0.2), F.X, F.Z, F.N), [(0.2, 0.0), (0.2, 0.1)], 12, 'rubber')
    for w in (-0.24, 0.24):
        beam3(I, F(0.55, w * 0.3, 0.2), F(-1.05, w, 0.62), 0.035, 0.035, 'steel')
        beam3(I, F(-0.3, w, 0.5), F(-0.3, w, 0.0), 0.03, 0.03, 'steel')


def stair(M, x, y0, y1, h, sg, rnd):
    """A steel stair against a side wall (x: its inner stringer's line; sg: +1 into the hall), climbing along y from y0 to y1 up to a
    landing h high with a rail round it; a ladder on up to the crane runway."""
    I = M['iron']
    wd = 0.8
    xo = x + sg * wd
    n = max(8, int(h / 0.21))
    dy = (y1 - y0)
    for xx in (x, xo):
        beam3(I, (xx, y0, 0.0), (xx, y1, h), 0.04, 0.22, 'rust', up=V((0, -math.copysign(1, dy) * 0.5, 1)))
    for k in range(1, n):
        t = k / n
        yy, zz = y0 + dy * t, h * t
        bx(I, min(x, xo), max(x, xo), yy - 0.12, yy + 0.12, zz - 0.03, zz, 'steel')
    for xx in (x, xo):     # handrails and their posts
        beam3(I, (xx, y0, 0.95), (xx, y1, h + 0.95), 0.04, 0.04, 'rust')
        for k in range(0, n, 4):
            t = k / n
            beam3(I, (xx, y0 + dy * t, h * t), (xx, y0 + dy * t, h * t + 0.95), 0.035, 0.035, 'rust')
    # the landing: a grating on four legs, a rail on its open sides
    ya, yb = sorted((y1, y1 + math.copysign(1.3, dy)))
    bx(I, min(x, xo) - (0 if sg > 0 else 0.4), max(x, xo) + (0.4 if sg > 0 else 0), ya, yb, h - 0.06, h, 'grate')
    xi = x - sg * 0.38    # (the wall side)
    for xx in (xi, xo + sg * 0.4):
        for yy in (ya + 0.05, yb - 0.05):
            beam3(I, (xx, yy, 0.0), (xx, yy, h - 0.06), 0.06, 0.06, 'rust')
    xr = xo + sg * 0.4
    beam3(I, (xr, ya, h + 1.0), (xr, yb, h + 1.0), 0.04, 0.04, 'rust')
    beam3(I, (xr, ya, h + 0.5), (xr, yb, h + 0.5), 0.03, 0.03, 'rust')
    yend = yb if dy > 0 else ya
    beam3(I, (xi, yend, h + 1.0), (xr, yend, h + 1.0), 0.04, 0.04, 'rust')
    for xx in (xr,):
        for yy in (ya, yb):
            beam3(I, (xx, yy, h), (xx, yy, h + 1.0), 0.04, 0.04, 'rust')
    # the ladder on up to the runway
    yl = (ya + yb) / 2
    for dyl in (-0.22, 0.22):
        beam3(I, (xi + sg * 0.1, yl + dyl, h), (xi + sg * 0.1, yl + dyl, ZR + 0.9), 0.035, 0.05, 'rust')
    for zz in [h + 0.3 * k for k in range(1, int((ZR + 0.8 - h) / 0.3))]:
        beam3(I, (xi + sg * 0.1, yl - 0.22, zz), (xi + sg * 0.1, yl + 0.22, zz), 0.025, 0.025, 'rust')
    lo, hi = sorted((y0, y1))
    return (min(xi, xr) - 0.05, max(xi, xr) + 0.05, min(lo, ya) - 0.05, max(hi, yb) + 0.05)


def derelict(M, L, nb, h, rnd, solids, n_full):
    """The user's photos of old works halls: limewashed brick gone grey with soot (the walls' map), pilasters under the trusses carrying
    the runways of an overhead crane (on steel brackets where the trade's racks stand against the wall), a crane bridge parked over one
    end bay in some, a steel stair to a landing and a ladder up to the runway in others, pipes and a coil of cable on the back wall,
    heaps of fallen brick and whitewash at the walls' feet, planks, bins, boxes and paper strewn about, stains of rust, oil and paint,
    puddles under the broken skylights and inside the open doors."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    far = LOD['far']
    theme = h['theme']
    ys = [k * D / NY for k in range(1, NY)]
    # ---- a steel stair against a side wall, up to a landing; tried at a few places until one is clear
    if theme in ('sugar', 'rail', 'boat', 'garage'):
        for xw, sg in ((T, 1), (L - T, -1)):
            done = False
            for ylo in (13.0, 17.0, 9.0, 20.0):
                x = xw + sg * 0.42
                yb_ = ylo + 4.6
                r = (min(x, x + sg * 0.8) - 0.45, max(x, x + sg * 0.8) + 0.45, ylo - 0.1, yb_ + 1.4)
                if _free(solids, n_full, r, 0.2):
                    solids.append(stair(M, x, ylo, yb_, 3.6, sg, rnd))
                    done = True
                    break
            if done:
                break
    # ---- the end bays' crane runways: on the side wall (pilasters or brackets) and on brackets off the valley columns
    for xw, sg in ((T, 1), (L - T, -1)):
        xr = xw + sg * 0.2
        for y in ys:
            x0, x1 = sorted((xw, xw + sg * 0.38))
            if _free(solids, n_full, (x0, x1, y - 0.32, y + 0.32), 0.05):
                bx(W, x0, x1, y - 0.32, y + 0.32, 0.0, ZR - 0.3, 'lime')
                bx(S, x0 - 0.02, x1 + 0.02, y - 0.36, y + 0.36, ZR - 0.3, ZR - 0.22, 'coping')
                solids.append((x0, x1, y - 0.32, y + 0.32))
            else:      # a steel bracket bolted to the wall
                bx(I, x0, x1, y - 0.12, y + 0.12, ZR - 0.3, ZR - 0.22, 'rust')
                beam3(I, (xw, y, ZR - 1.0), (xw + sg * 0.34, y, ZR - 0.28), 0.06, 0.08, 'rust')
        ibeam(I, (xr, T + 0.1, ZR), (xr, D - T - 0.1, ZR), 0.45, 0.22, 'rust')
        if not far:
            bx(I, xr - 0.03, xr + 0.03, T + 0.1, D - T - 0.1, ZR + 0.225, ZR + 0.27, 'railhead')
        if nb > 1:   # the inner runway of the end bay, on brackets off the valley columns
            xv = (BW if sg > 0 else L - BW) - sg * 0.35
            ibeam(I, (xv, T + 0.1, ZR), (xv, D - T - 0.1, ZR), 0.45, 0.22, 'rust')
            for k in (1, 2, 3):
                beam3(I, (xv + sg * 0.35, k * D / 4, ZR - 0.9), (xv, k * D / 4, ZR - 0.25), 0.08, 0.1, 'rust')
    # ---- a crane bridge parked over one end bay: a box girder on two end carriages, the crab, its hook down on a chain
    crane = {'garage': 1, 'sugar': -1, 'boat': -1}.get(theme)
    if crane:
        xa, xb = (T + 0.2, BW - 0.35) if crane < 0 else (L - BW + 0.35, L - T - 0.2)
        yc = rnd.uniform(9.0, 19.0)
        for xx in (xa, xb):
            bx(I, xx - 0.15, xx + 0.15, yc - 1.3, yc + 1.3, ZR + 0.27, ZR + 0.52, 'paint_yel')
        bx(I, xa, xb, yc - 0.3, yc + 0.3, ZR + 0.1, ZR + 0.6, 'paint_yel')
        if not far:
            for dy in (-0.31, 0.31):
                bx(I, xa, xb, yc + dy - 0.01, yc + dy + 0.01, ZR + 0.14, ZR + 0.56, 'rust')
            xm = (xa + xb) / 2 + rnd.uniform(-1.5, 1.5)
            bx(I, xm - 0.5, xm + 0.5, yc - 0.55, yc + 0.55, ZR + 0.6, ZR + 0.95, 'paint_k')
            zh = rnd.uniform(2.2, 3.2)
            for dx in (-0.06, 0.06):
                beam3(I, (xm + dx, yc, ZR + 0.1), (xm + dx, yc, zh + 0.4), 0.02, 0.02, 'steel')
            bx(I, xm - 0.18, xm + 0.18, yc - 0.1, yc + 0.1, zh + 0.15, zh + 0.45, 'paint_yel')
            P.tube(I, [V((xm + 0.12 * math.cos(a), yc, zh + 0.05 + 0.12 * math.sin(a))) for a in [math.pi * (0.1 + 1.3 * t / 10) for t in range(11)]] , 0.025, 'steel', sides=6)
            beam3(I, (xm, yc, zh + 0.15), (xm, yc, zh + 0.05), 0.04, 0.04, 'steel')
    if far:
        return
    # ---- pipes along the back wall on brackets, a drop to a valve; conduit and a switch box; a coil of cable hung on a hook
    yb = D - T
    for z, r, mat in ((3.55, 0.075, 'rust'), (3.85, 0.045, 'paint_k')):
        cyl(I, (yb - 0.22, z), r, T + 0.1, L - T - 0.1, mat, seg=8, axis='x', cap=False)
    for k in range(int((L - 2 * T) / 2.4) + 1):
        x = T + 0.4 + k * 2.4
        if x < L - T - 0.2:
            bx(I, x - 0.03, x + 0.03, yb - 0.32, yb, 3.4, 3.95, 'rust')
    xd = T + 2.2 + rnd.uniform(0, 3)
    cyl(I, (xd, yb - 0.22), 0.075, 1.2, 3.55, 'rust', seg=8)
    lathe(I, Frame((xd, yb - 0.22, 1.25), (1, 0, 0), (0, 1, 0)), [(0.0, -0.1), (0.15, -0.1), (0.15, 0.1), (0.0, 0.1)], 8, 'castiron')
    xs = L - T - 2.0
    bx(I, xs - 0.35, xs + 0.35, yb - 0.25, yb, 1.4, 2.3, 'steel_g')
    beam3(I, (xs, yb - 0.04, 2.3), (xs, yb - 0.04, ZR - 0.3), 0.04, 0.04, 'steel')
    cc = (L * 0.5 + rnd.uniform(-3, 3), yb - 0.08, 4.1)
    P.tube(I, [V((cc[0] + 0.55 * math.cos(2 * math.pi * t / 24), cc[1] - 0.02 * (t % 3), cc[2] + 0.55 * math.sin(2 * math.pi * t / 24))) for t in range(25)], 0.035, 'paint_k', sides=5)
    P.tube(I, [V((cc[0] + 0.5 * math.cos(2 * math.pi * t / 24), cc[1] - 0.05, cc[2] - 0.05 + 0.5 * math.sin(2 * math.pi * t / 24))) for t in range(25)], 0.03, 'paint_k', sides=5)
    # ---- rubble at the walls' feet, where the whitewash and brick have come down
    spots = []
    for k in range(5 + nb):
        side = rnd.randrange(3)
        if side == 0:
            x, y = rnd.uniform(1.5, L - 1.5), D - T - 0.7
        else:
            x, y = (T + 0.7, rnd.uniform(3.0, D - 3.0)) if side == 1 else (L - T - 0.7, rnd.uniform(3.0, D - 3.0))
        if _free(solids, n_full, (x - 1.0, x + 1.0, y - 1.0, y + 1.0), 0.2):
            rubble(M, x, y, rnd, rnd.uniform(0.55, 1.0))
            spots.append((x, y))
    # ---- strewn about: planks, open bins, small crates, paper, a wheelbarrow, broken pallet boards
    def somewhere(rad):
        for _ in range(12):
            x, y = rnd.uniform(T + 0.8, L - T - 0.8), rnd.uniform(1.5, D - T - 0.8)
            if _free(solids, n_full, (x - rad, x + rad, y - rad, y + rad), 0.15):
                return x, y
        return None
    for k in range(7 + 2 * nb):
        p = somewhere(1.2)
        if p:
            a = rnd.uniform(0, 3.14)
            obox(WD, p, rnd.uniform(0.9, 1.6), rnd.uniform(0.08, 0.12), 0.0, 0.025, a, 'timber' if k % 3 else 'timber_dk')
    for k in range(2 + nb):
        p = somewhere(0.6)
        if p:
            sx, sy, sz, a = rnd.uniform(0.3, 0.5), rnd.uniform(0.25, 0.4), rnd.uniform(0.22, 0.4), rnd.uniform(0, 3.14)
            bin_open(I, p[0], p[1], sx, sy, sz, a, 'steel' if k % 2 else 'rust')
            solids.append(obb(p[0], p[1], sx, sy, a))
    for k in range(2 + nb):
        p = somewhere(0.4)
        if p:
            sx, sy, sz, a = rnd.uniform(0.35, 0.6), rnd.uniform(0.3, 0.5), rnd.uniform(0.2, 0.4), rnd.uniform(0, 3.14)
            crate(WD, p[0], p[1], 0.0, sx, sy, sz, a, 'paper' if k % 2 else 'timber')
            solids.append(obb(p[0], p[1], sx / 2, sy / 2, a))
    for k in range(8 + 2 * nb):
        p = somewhere(0.3)
        if p:
            obox(CL, p, rnd.uniform(0.1, 0.2), rnd.uniform(0.14, 0.28), 0.0, 0.006, rnd.uniform(0, 3.14), 'paper')
    p = somewhere(1.2)
    if p:
        a = rnd.uniform(0, 6.28)
        barrow(M, p[0], p[1], a)
        solids.append(obb(p[0] - 0.15 * math.cos(a), p[1] - 0.15 * math.sin(a), 0.92, 0.32, a))   # (its tray to its handles' ends)
    # ---- on the floor: stains of rust, oil and old paint, dust; puddles under the broken skylights and inside the open doors.
    # The stains are no geometry: the exporter tints the floor's own vertex colours by them (STAINS), soft and ragged at the edge;
    # the puddles are thin sheets of water, each in a darker ring of wet concrete.
    for k in range(14 + 4 * nb):
        x, y = rnd.uniform(T + 0.8, L - T - 0.8), rnd.uniform(0.8, D - T - 0.8)
        kind = rnd.choice(('stain_r', 'stain_g', 'stain_o', 'stain', 'stain', 'dust', 'dust'))
        STAINS.append((x, y, rnd.uniform(0.4, 1.6), rnd.uniform(1.0, 2.4), rnd.uniform(0, 3.14), kind, rnd.uniform(0.55, 1.0)))
    for i in range(nb):            # oil dripped where the cars and the wagons stood, down the middle of each bay
        xm = (i + 0.5) * BW
        for y in (rnd.uniform(6.0, 10.0), rnd.uniform(14.0, 19.0)):
            STAINS.append((xm + rnd.uniform(-1.2, 1.2), y, rnd.uniform(0.5, 0.9), rnd.uniform(1.2, 1.8), rnd.uniform(-0.3, 0.3) + 1.57, 'stain', 0.8))
    sky = [(5.0, 7.4), (12.8, 15.2), (20.6, 23.0)]
    def puddle(x, y, r, st, ang):
        if not _free(solids, n_full, (x - r * st, x + r * st, y - r * st, y + r * st), 0.1):
            return
        blob(GR, x, y, r, 0.006, 'puddle', rnd, n=16, stretch=st, ang=ang)
        STAINS.append((x, y, r * 1.55, st, ang, 'wet', 1.0))
    for i in range(nb):
        xm = (i + 0.5) * BW
        for ya, yb2 in rnd.sample(sky, 2):
            puddle(xm + rnd.uniform(-2.4, 2.4), rnd.uniform(ya, yb2), rnd.uniform(0.3, 0.75), rnd.uniform(1.0, 1.9), rnd.uniform(0, 3.14))
        if True:
            puddle(xm + rnd.uniform(-1.2, 1.2), rnd.uniform(1.3, 2.8), rnd.uniform(0.35, 0.7), rnd.uniform(1.2, 2.0), rnd.uniform(0, 3.14))


# ------------------------------------------------------------------ the user's models (Poly Haven, props13.py): placed, drawn by the game
import json as _json, os as _os
PROPS = {p['name']: p for p in _json.load(open(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'props13.json')))}
STAINS = []      # this build's floor stains: (x, y, r, stretch, angle, kind, strength), tinted into the floor by the exporter
PLACED = []      # this build's props: [name, x, y, z, yaw, tilt] (the model's frame); the exporter adds the light where each stands


def put(M, solids, n_full, name, x, y, z=0.0, yaw=0.0, lay=False, solid=None, check=True, tries=6, rnd=None, tilt=None):
    """Puts one of the user's props with its footprint's middle at (x, y), its base at z, turned by yaw (lay: on its side, as a tyre
    lies: turned 90 degrees about its own x); where check, only if it keeps clear of every prop's solid (trying a few spots nearby).
    Wall pieces (lifebuoy, power box): (x, y) is the middle of their back, on the wall; yaw turns their face (0: towards -y). A box of its
    size goes into the bake (it shades the floor round it) and a solid, its own box turned with it: every model standing on the floor
    collides (one stood on another makes the one under it taller instead, heights; a flat one, under 0.25 m, is walked over; solid is
    no longer asked). tilt: tipped that far about its own x (its top
    over towards its -y turned by yaw: a lamp aimed down, a wheel leant on a wall). Returns whether it was put."""
    if LOD['box']:
        return False
    pr = PROPS[name]
    sx, sy, sz = pr['size']
    fx, fy, fz = (sx, sz, sy) if lay else (sx, sy, sz)         # its footprint and height as it stands
    ca, sa = math.cos(yaw), math.sin(yaw)
    hx = abs(fx * ca) / 2 + abs(fy * sa) / 2
    hy = abs(fx * sa) / 2 + abs(fy * ca) / 2
    for k in range(tries if check and not pr['wall'] else 1):
        px, py = (x, y) if k == 0 or not rnd else (x + rnd.uniform(-0.8, 0.8), y + rnd.uniform(-0.8, 0.8))
        r = (px - hx, px + hx, py - hy, py + hy)
        if pr['wall'] or not check or (_free(solids, n_full, r, 0.04) and _free(solids[:n_full], 0, r, -0.01)):   # (and not into a wall)
            break
    else:
        return False
    if pr['wall']:            # the origin on the wall; the body out from it along the face (-y turned by yaw)
        ox, oy, oz = px, py, z
        cx, cy = px + sa * sy / 2, py - ca * sy / 2
    elif lay:                 # laid: its old height runs along its -y, from the origin; its old depth is now its height
        ox, oy, oz = px - sa * sz / 2, py + ca * sz / 2, z + sy / 2
        cx, cy = px, py
    else:
        ox, oy, oz, cx, cy = px, py, z, px, py
    PLACED.append([name, round(ox, 3), round(oy, 3), round(oz, 3), round(yaw, 4), 1.5708 if lay else (round(tilt, 4) if tilt else 0.0)])
    obox(M['proxy'], (cx, cy), fx / 2 * 0.92, fy / 2 * 0.92, z, z + fz * 0.95, yaw, 'shadow')
    if not pr['wall'] and z < 0.05 and fz >= 0.25:
        solids.append(obb(cx, cy, fx / 2, fy / 2, yaw))
    return True


def pstack(M, solids, n_full, name, x, y, n, yaw=0.0, lay=False, rnd=None, jitter=0.03, solid=True):
    """n of a prop one on another (tyres, crates, boxes), each a little askew."""
    pr = PROPS[name]
    h = pr['size'][1] if lay else pr['size'][2]
    if not put(M, solids, n_full, name, x, y, 0.0, yaw, lay, solid=solid, rnd=rnd):
        return False
    # (the first may have moved to a clear spot: the rest go where it went)
    sz = pr['size'][2]
    _, ox, oy = PLACED[-1][:3]
    ca, sa = math.cos(yaw), math.sin(yaw)
    cx, cy = (ox + sa * sz / 2, oy - ca * sz / 2) if lay else (ox, oy)
    for k in range(1, n):
        put(M, solids, n_full, name, cx + rnd.uniform(-jitter, jitter), cy + rnd.uniform(-jitter, jitter), h * k * 0.98,
            yaw + rnd.uniform(-0.3, 0.3) if lay else yaw + rnd.uniform(-0.12, 0.12), lay, check=False)
    return True


def dress(M, L, nb, h, rnd, solids, n_full):
    """The user's models about each hangar, by its trade (and some in all of them: a bin, bags of rubbish, a power box)."""
    th = h['theme']
    P_ = lambda *a, **k: put(M, solids, n_full, *a, rnd=rnd, **k)
    S_ = lambda *a, **k: pstack(M, solids, n_full, *a, rnd=rnd, **k)
    yb = D - T

    def P2(name, x, y, z=0.0, **k):          # (the same, the miss printed: the floor plans are busy)
        ok = put(M, solids, n_full, name, x, y, z, rnd=rnd, **k)
        if not ok:
            print('PROP no room', h.get('theme'), name, round(x, 1), round(y, 1))
        return ok

    def bench_kit(y0, vx, tools):
        """On a bench (its front edge on y0, its top at 0.9): the vice bolted on near one end, its handle out over the front, and
        hand tools laid down on the top: (name, x, depth back from the front, yaw, laid on its side)."""
        put(M, solids, n_full, 'vice', vx, y0 + 0.13, 0.9, yaw=0.0, check=False)
        for name, x, dv, yaw, lay in tools:
            put(M, solids, n_full, name, x, y0 + dv, 0.9, yaw=yaw, lay=lay, check=False)
    if th == 'garage':
        y0 = yb - 0.78
        bench_kit(y0, 1.22, (('adj_wrench', 3.05, 0.3, 0.35, True), ('comb_wrench', 3.45, 0.42, 1.45, False), ('pliers', 3.85, 0.27, 0.9, True),
                             ('screwdrivers', 4.35, 0.5, 0.2, False), ('hacksaw', 5.5, 0.38, 0.06, True)))
        bench_kit(y0, 13.05, (('crowbar', 11.0, 0.42, 1.62, True), ('comb_wrench', 12.0, 0.3, 0.4, False), ('pliers', 11.75, 0.55, 2.1, True),
                              ('adj_wrench', 12.45, 0.55, -0.5, True)))
        P2('chalkboard', L - T - 0.9, LANE + 5.0, yaw=math.pi / 2 + 0.12)          # (the jobs in hand chalked up)
        for k, (x, y) in enumerate(((27.0, 21.6), (27.56, 21.8), (27.25, 22.36))):         # (oil drums on the open floor at the back)
            P2('drum2', x, y, yaw=rnd.uniform(0, 6))
        P2('bucket', T + 1.25, 9.3, yaw=rnd.uniform(0, 6))
        for k, (x, y) in enumerate(((T + 0.5, 4.0), (T + 0.5, 4.75), (T + 1.2, 4.4), (T + 0.5, 7.5), (T + 0.5, 8.3))):
            S_('tyre', x, y, 2 + k % 3, yaw=rnd.uniform(0, 3), lay=True)
        P_('tyre', T + 0.4, 6.1, yaw=math.pi / 2 + 0.25)
        for k in range(3):
            P_('rim', T + 1.3, 6.4 + k * 0.5, yaw=math.pi / 2 + rnd.uniform(-0.3, 0.3), solid=False)
        P_('tool_cart', 1.5 * BW + 2.3, 9.4, yaw=math.pi / 2 + 0.15, solid=True)
        P_('stool', 3.0, yb - 1.25, yaw=rnd.uniform(0, 6))
        P_('toolbox', 2.2, yb - 0.42, 0.9, yaw=rnd.uniform(-0.2, 0.2), check=False)       # (on the bench)
        P_('toolbox', 9.6, yb - 0.42, 0.9, yaw=math.pi + rnd.uniform(-0.2, 0.2), check=False)
        P_('welding_cart', L - T - 1.1, LANE + 1.6, yaw=-math.pi / 2 + 0.2, solid=True)
        P_('propane', 1.5 * BW + 2.7, 17.4)
        P_('power_box', 8.2, yb, 1.4, yaw=0.0, check=False)
        P_('utility_box2', 15.0, yb - 0.25, yaw=0.0, solid=True)
        P_('trash_can', L - T - 0.6, 1.2, solid=True)
        P_('trashbag', L - T - 0.6, 2.0, yaw=rnd.uniform(0, 6))
        wall_rack(M, solids, n_full, L, th, rnd, bays=2, sides=('right', 'back'))
    elif th == 'sugar':
        P_('storage_cart', 12.0, 8.5, yaw=0.35, solid=True)
        for k, (x, y) in enumerate(((13.4, 11.6), (14.0, 12.4), (13.0, 12.6))):
            S_('cardboard', x, y, 2 + k % 2, yaw=rnd.uniform(-0.3, 0.3))
        P_('stool', 10.2, 14.0, yaw=rnd.uniform(0, 6))
        for k, (x, y) in enumerate(((17.0, 1.2), (17.45, 1.2), (17.2, 1.65))):
            S_('crate', x, y, 3 - k % 2, yaw=rnd.uniform(-0.1, 0.1))
        P_('trash_can', T + 0.6, 1.0, solid=True)
        for k in range(2):
            P_('trashbag', T + 1.3 + k * 0.5, 1.3 + k * 0.3, yaw=rnd.uniform(0, 6))
        P_('power_box', L - T, 10.0, 1.4, yaw=-math.pi / 2, check=False)
        P_('utility_box', 7.0, yb - 0.25, solid=True)
        P2('chalkboard', 9.6, 6.6, yaw=0.35)                                     # (the tally of sacks in and out)
        P2('bucket', 16.9, 3.4, yaw=rnd.uniform(0, 6))                          # (between the doors' ways in)
        # (no racking: the sugar store's floor is its blocks of sacks, wall to wall)
    elif th == 'rum':
        for k in range(5):     # barrels standing between the doors, two lying with one on them
            P_('barrel', 6.9 + (k % 3) * 0.8, 3.0 + (k // 3) * 0.8, yaw=rnd.uniform(0, 6), solid=True)
        if P_('barrel', 14.8, 3.4, yaw=0.0, lay=True, solid=True):         # two on their sides, one laid on them
            if P_('barrel', 15.6, 3.4, yaw=0.0, lay=True, solid=True):
                P_('barrel', 15.2, 3.4, PROPS['barrel']['size'][1] * 0.8, yaw=0.0, lay=True, check=False)
        for k in range(2):
            P_('propane', 19.3 + k * 0.46, D - 6.6, yaw=rnd.uniform(0, 6))     # (clear of the vat's stand)
        S_('crate', 13.2, 18.0, 3)
        S_('crate', 13.55, 18.0, 2)
        P_('stool', 12.5, 9.5, yaw=rnd.uniform(0, 6))
        P_('trash_can', L - T - 0.6, 1.0, solid=True)
        P_('trashbag', L - T - 0.6, 1.9, yaw=rnd.uniform(0, 6))
        P_('power_box', 5.0, yb, 1.4, check=False)
        for k, (x, y) in enumerate(((19.5, 16.5), (20.32, 16.6), (19.9, 17.32))):    # the user's casks, standing, one broken by them
            P2('wbarrel', x, y, yaw=rnd.uniform(0, 6))
        P2('barrel_broken', 20.5, 14.7, yaw=rnd.uniform(0, 6))
        P2('bucket', 18.9, 15.3, yaw=rnd.uniform(0, 6))
        P2('bucket', 16.2, 4.3, yaw=rnd.uniform(0, 6), lay=True)
        P2('chalkboard', 3.5, 19.0, yaw=-math.pi / 2 + 0.1)                       # (the bodega's stock)
        wall_rack(M, solids, n_full, L, th, rnd, bays=2, sides=('right', 'left', 'back'))
    elif th == 'rail':
        P_('tool_cart', T + 2.6, 8.0, yaw=math.pi / 2, solid=True)
        P_('storage_cart', 2 * BW + 3.0, 12.0, yaw=0.2, solid=True)
        for k in range(3):
            P_('rim', T + 1.9, 15.4 + k * 0.45, yaw=math.pi / 2, solid=False)
        S_('rim', T + 2.0, 17.3, 4, lay=True)
        P_('utility_box2', 26.5, yb - 0.25, solid=True)
        P_('utility_box', 28.0, yb - 0.25, solid=True)
        P_('power_box', L - T, 8.0, 1.4, yaw=-math.pi / 2, check=False)
        for k in range(3):
            P_('propane', 10.0 + k * 0.46, 18.5, yaw=rnd.uniform(0, 6))
        P_('toolbox', T + 0.9, yb - 0.42, 0.9, yaw=0.15, check=False)                    # (on the bench)
        P_('stool', T + 1.4, yb - 1.3, yaw=rnd.uniform(0, 6))
        P_('trash_can', L - T - 0.6, 1.2, solid=True)
        P_('welding_cart', 2 * BW + 1.6, LANE + 1.4, yaw=0.5, solid=True)
        bench_kit(yb - 0.8, T + 2.58, (('hacksaw', T + 1.75, 0.3, 0.1, True), ('adj_wrench', T + 2.05, 0.58, 1.2, True),
                                       ('screwdrivers', T + 1.45, 0.6, -0.3, False)))
        P2('drum2', 23.4, 13.8, yaw=rnd.uniform(0, 6))
        P2('drum2', 23.96, 14.02, yaw=rnd.uniform(0, 6))
        if P2('cement_bag', 2 * BW + 4.2, 17.6, yaw=0.05):                     # cement for the pits, in a stack
            _, cx_, cy_ = PLACED[-1][:3]
            for k in range(1, 5):
                put(M, solids, n_full, 'cement_bag', cx_ + rnd.uniform(-0.03, 0.03), cy_ + rnd.uniform(-0.03, 0.03), k * 0.17,
                    yaw=rnd.uniform(-0.12, 0.12) + (k % 2) * 0.08, check=False)
        P2('chalkboard', BW + 1.5, yb - 1.1, yaw=math.pi + 0.15)
        P2('crowbar', BW + 3.0, 9.0, yaw=0.7, lay=True)
        P2('bucket', T + 1.6, 13.2, yaw=rnd.uniform(0, 6))
        wall_rack(M, solids, n_full, L, th, rnd, bays=2, sides=('right', 'left', 'back'))
    elif th == 'boat':
        for x, y, yaw in ((T, 6.0, math.pi / 2), (T, 20.0, math.pi / 2), (L - T, 21.0, -math.pi / 2)):
            P_('lifebuoy', x, y, 1.5, yaw=yaw, check=False)
        for k in range(2):
            P_('propane', 15.6 + k * 0.46, 3.0, yaw=rnd.uniform(0, 6))
        for k, (x, y) in enumerate(((T + 1.0, 24.0), (T + 1.0, 24.45), (T + 1.35, 24.2), (T + 1.0, 23.5))):
            S_('crate', x, y, 1 + k % 3, yaw=rnd.uniform(-0.15, 0.15))
        P_('barrel', 17.5, 24.0, solid=True)
        P_('barrel', 18.3, 24.3, solid=True)
        for x, y, yaw in ((10.5, 9.5, 0.4), (17.6, 13.2, 1.57), (17.6, 17.5, 1.5), (4.5, 5.0, 0.2)):   # (the first spot with room)
            if P_('tool_cart', x, y, yaw=yaw):                                       # (it may have moved a little to find room)
                _, cx_, cy_, _, cyaw = PLACED[-1][:5]
                put(M, solids, n_full, 'toolbox', cx_, cy_, PROPS['tool_cart']['size'][2], yaw=cyaw, check=False)
                break
        for k in range(2):
            P_('trashbag', L - T - 0.5 - k * 0.3, 0.9 + k * 0.5, yaw=rnd.uniform(0, 6))
        P_('trash_can', L - T - 0.5, 2.2, solid=True)
        P2('drum2', 19.1, 24.1, yaw=rnd.uniform(0, 6))
        P2('drum2', 19.3, 23.45, yaw=rnd.uniform(0, 6))
        P2('bucket', 8.0, 12.0, yaw=rnd.uniform(0, 6))
        P2('bucket', 8.5, 12.6, yaw=rnd.uniform(0, 6), lay=True)
        P2('crowbar', T + 1.9, 22.6, yaw=0.3, lay=True)
        wall_rack(M, solids, n_full, L, th, rnd, bays=2, sides=('left', 'right', 'back'))




# ------------------------------------------------------------------ steel racking along a free wall, stocked by the hangar's trade
RACK_GOODS = {'garage': ('crates', 'cardboard', 'drums'), 'sugar': ('sacks', 'sacks', 'crates'), 'rum': ('cardboard', 'casks', 'crates'),
              'rail': ('crates', 'drums', 'crates'), 'boat': ('crates', 'drums', 'cardboard')}


def shelf_goods(M, solids, n_full, F, u0, u1, lv, depth, kind, rnd):
    """Two pallets on a bay of racking (or on the floor under its first beam), loaded: cardboard cartons two high, sacks four layers
    crossed, timber crates, oil drums or casks lying; one slot in five left empty."""
    WD, I, CL = M['wood'], M['iron'], M['cloth']
    a = math.atan2(F.X.y, F.X.x)
    mid = (u0 + u1) / 2
    for su in (mid - 0.66, mid + 0.66):
        if rnd.random() < 0.2:
            continue
        c = F(su, depth / 2, lv)
        pallet(WD, c.x, c.y, z=lv, ang=a)
        z = lv + 0.144
        if kind == 'cardboard':
            sx, sy, sz = PROPS['cardboard']['size']
            for kz in range(2):
                for i in (-1, 0, 1):
                    for j in (-0.5, 0.5):
                        if kz == 1 and rnd.random() < 0.35:
                            continue
                        p = F(su + i * sx, depth / 2 + j * sy, 0.0)
                        put(M, solids, n_full, 'cardboard', p.x, p.y, z + kz * sz, a + math.pi / 2 + rnd.uniform(-0.04, 0.04), check=False)
        elif kind == 'sacks':
            for kz in range(4):
                for j in (-0.5, 0.5):
                    if kz % 2 == 0:
                        sack(CL, F, su, depth / 2 + j * 0.5, z + kz * 0.2, rnd.uniform(-0.05, 0.05))
                    else:
                        sack(CL, F, su + j * 0.52, depth / 2, z + kz * 0.2, math.pi / 2 + rnd.uniform(-0.05, 0.05))
        elif kind == 'crates':
            h1 = rnd.choice((0.55, 0.7, 0.9))
            crate(WD, c.x, c.y, z, 1.12, 0.95, h1, a, rnd.choice(('timber', 'timber', 'timber_dk')))
            if lv < 1.0 and h1 < 0.8 and rnd.random() < 0.6:
                crate(WD, c.x, c.y, z + h1, 0.8, 0.7, 0.45, a + rnd.uniform(-0.1, 0.1), 'timber')
        elif kind == 'drums':
            for i in (-1, 1):
                for j in (-1, 1):
                    p = F(su + i * 0.29, depth / 2 + j * 0.25, 0.0)
                    drum(I, p.x, p.y, z, mat=rnd.choice(('drum_r', 'drum_b', 'drum_g', 'drum_b')))
        elif kind == 'casks':
            for i in (-0.5, 0.5):                         # (two lying side by side, their length along the shelf's depth)
                p = F(su + i * 0.62, depth / 2, 0.0)
                cask(WD, p.x, p.y, z, rnd, ax='x' if abs(F.N.x) > 0.5 else 'y')


def wall_rack(M, solids, n_full, L, th, rnd, bays=2, sides=('back', 'left', 'right'), avoid=()):
    """Steel pallet racking with its back to a wall where a run of it is clear (the back wall first, then the side walls, beyond the ways
    in), stocked with the hangar's goods. Returns whether it found room (printed if not)."""
    yb = D - T
    ln, dp = bays * 2.7, 1.1
    cands = []
    for side in sides:
        if side == 'back':
            for x in [L / 2 + s * 0.5 * k for k in range(0, int(L)) for s in (1, -1)]:
                x0 = x - ln / 2
                if T + 0.4 < x0 and x0 + ln < L - T - 0.4:
                    cands.append((x0 + ln, yb - 0.08, math.pi, (x0, x0 + ln, yb - 0.08 - dp - 0.06, yb - 0.02)))
        else:
            for y in [LANE + 1.2 + 0.5 * k for k in range(int(D))]:
                if y + ln > yb - 0.6:
                    break
                if side == 'left':
                    cands.append((T + 0.08, y + ln, -math.pi / 2, (T + 0.02, T + 0.08 + dp + 0.06, y, y + ln)))
                else:
                    cands.append((L - T - 0.08, y, math.pi / 2, (L - T - 0.08 - dp - 0.06, L - T - 0.02, y, y + ln)))
    for x, y, ang, r in cands:
        if not _free(solids, n_full, r, 0.35) or any(r[0] < c[1] and r[1] > c[0] and r[2] < c[3] and r[3] > c[2] for c in avoid):
            continue
        if not _free(solids[:n_full], 0, (r[0] + 0.1, r[1] - 0.1, r[2] + 0.1, r[3] - 0.1), 0.0):     # (a pier or a wall stands in it)
            continue
        fp, shelves = K.racking(M, x, y, ang, bays=bays, far=LOD['far'])
        solids.append(tuple(fp))
        goods = RACK_GOODS[th]
        if not LOD['far']:
            for k, (F, u0, u1, lv, depth) in enumerate(shelves):
                kind = goods[2] if lv < 0.5 and goods[2] in ('drums', 'casks', 'crates') else goods[k % 2] if lv > 0 else goods[2]
                shelf_goods(M, solids, n_full, F, u0, u1, lv, depth, kind, rnd)
        print('RACK', th, [round(v, 2) for v in fp])
        return fp
    print('RACK no room', th)
    return None


def pallet_stack(mb, solids, x, y, n, ang=0.0, rnd=None):
    """n pallets one on another, each a little askew; only the top one with its every board (the rest show their stringers and the
    edge of their deck from the side), the far level one box for the lot. Returns its top."""
    t = 0.144
    jit = [(rnd.uniform(-0.05, 0.05), rnd.uniform(-0.03, 0.03), rnd.uniform(-0.03, 0.03)) if rnd else (0.0, 0.0, 0.0) for j in range(n)]
    if LOD['far']:                                  # (the same draws at every level, so the levels' stacks stand in the same places)
        obox(mb, (x, y), 0.6, 0.5, 0.0, n * t, ang, 'timber')
    else:
        for j in range(n):
            a, px, py = ang + jit[j][0], x + jit[j][1], y + jit[j][2]
            if j == n - 1:
                pallet(mb, px, py, z=j * t, ang=a)
            else:
                ca, sa = math.cos(a), math.sin(a)
                F = Frame((px, py, 0), (ca, sa, 0), (-sa, ca, 0))
                for v in (-0.42, 0.0, 0.42):
                    box(mb, F, -0.6, 0.6, v - 0.05, v + 0.05, j * t, j * t + 0.12, 'timber_dk' if j % 3 else 'timber_gr')
                box(mb, F, -0.6, 0.6, -0.5, 0.5, j * t + 0.12, j * t + 0.144, 'timber')
    solids.append(obb(x, y, 0.64, 0.54, ang))
    return n * t




# ------------------------------------------------------------------ the yard laid out as a working yard would be (yard_layout)
def loaded_pallet(M, solids, n_full, x, y, ang, kind, rnd, n=1):
    """A pallet (or n stacked) loaded with goods: the user's cardboard boxes (3 by 2, three high), plastic crates (4 by 2, four high),
    jute sacks (five layers, crossed), or four oil drums. A few gone from the top layer. Returns its footprint."""
    top = pallet_stack(M['wood'], solids, x, y, n, ang, rnd)
    ca, sa = math.cos(ang), math.sin(ang)
    at = lambda u, v: (x + ca * u - sa * v, y + sa * u + ca * v)
    if kind in ('cardboard', 'crate'):
        nx, ny, nz = (3, 2, 3) if kind == 'cardboard' else (4, 2, 4)
        sx, sy, sz = PROPS[kind]['size']
        for kz in range(nz):
            for i in range(nx):
                for j in range(ny):
                    if kz == nz - 1 and rnd.random() < 0.3:
                        continue
                    px, py = at((i - (nx - 1) / 2) * sx, (j - (ny - 1) / 2) * sy * 0.98)
                    put(M, solids, n_full, kind, px + rnd.uniform(-0.012, 0.012), py + rnd.uniform(-0.012, 0.012), top + kz * sz,
                        ang + rnd.uniform(-0.03, 0.03), check=False)
    elif kind == 'sacks':
        F = Frame((x, y, 0), (ca, sa, 0), (-sa, ca, 0))
        for kz in range(5):
            for j in range(2):
                if kz % 2 == 0:
                    sack(M['cloth'], F, 0.0, (j - 0.5) * 0.5, top + kz * 0.2, rnd.uniform(-0.05, 0.05))
                else:
                    sack(M['cloth'], F, (j - 0.5) * 0.52, 0.0, top + kz * 0.2, math.pi / 2 + rnd.uniform(-0.05, 0.05))
    elif kind == 'drums':
        for i in (-1, 1):
            for j in (-1, 1):
                px, py = at(i * 0.3, j * 0.25)
                drum(M['iron'], px, py, top, mat=rnd.choice(('drum_r', 'drum_b', 'drum_g', 'drum_w', 'drum_b')))
    return (x - 0.75, x + 0.75, y - 0.75, y + 0.75)


def yard_layout(M, solids, n_full, rnd):
    """The yard as a working yard is laid out, each thing where it has a reason to be, the middle kept open for the traffic from the
    gate to the doors:
      the container park (front right): 40 and 20 ft containers stacked two high along the walls, one open and being unloaded, its
          goods staged on pallets before its doors, the forklift bringing another, a work light on it;
      the scrap corner (front left): the burnt-out cars dragged there, a heap of old tyres, a skip of scrap, a container used as a
          store, the welding cart and the compressor by the car being cut up;
      by the gate (left of it): the skips and bins, the bags heaped round them; right of the gatehouse a container waiting;
      the goods in the back corners: containers along the walls, pallets of boxes, crates and sacks, drums, cable drums, stacks of
          empty pallets; the alleys between the back row: a skip, cable drums, a container.
    Each big thing is checked against the hangars, the gatehouse, the ways in, the cars and the rest (a clash is printed, the thing
    left out); the user's models (props13.py) go where they fit."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    far = LOD['far']
    holes = [hangar_rect(hid, -0.3) for hid in PLACE]
    gh = (GATE[1] + 0.4, GATE[1] + 9.2, 0.0, 6.2)
    taken = []
    globals()["TAKEN_LAST"] = taken          # (the plan drawing reads it: tools, not the game)

    def clear(r, name, pad=0.1, keep=True):
        x0, x1, y0, y1 = r
        why = None
        if x0 < 0.45 or y0 < 0.45 or x1 > YX - 0.45 or y1 > YY - 0.45:
            why = 'the walls'
        hit = lambda c, m: c[0] - m < x1 and c[1] + m > x0 and c[2] - m < y1 and c[3] + m > y0
        for k, h in enumerate(holes):
            if not why and hit(h, 0.0):
                why = 'a hangar'
        if not why and hit(gh, 0.0):
            why = 'the gatehouse'
        for c in (KEEP if keep else LANES):
            if not why and hit(c, 0.0):
                why = 'a way in or a car'
        for n_, c in taken:
            if n_ == name and name in ('empty pallets', 'staged pallet', 'pallet of goods', 'drums'):
                continue                    # (a group of them stands side by side)
            if not why and hit(c, pad):
                why = n_
        grouped = name in ('empty pallets', 'staged pallet', 'pallet of goods', 'drums')
        if not why and not _free(solids, n_full, r, -0.06 if grouped else pad) and keep:
            m_ = -0.06 if grouped else pad
            why = 'a solid ' + str(next(([round(v, 2) for v in c[:4]] for c in solids[n_full:] if c[0] - m_ < x1 and c[1] + m_ > x0 and c[2] - m_ < y1 and c[3] + m_ > y0), '(a wall)'))
        if why:
            print('CLASH', name, [round(v, 2) for v in r], 'with', why)
            return False
        return True

    def take(r, name, solid=True, box=None):
        taken.append((name, r))
        if solid:
            solids.append(box if box is not None else Box(r))

    def cont(x, y, ang, size, mat, doors=(0.0, 0.0), on=None, inside=None, name='container'):
        """A container on the ground, or on the one given (on: its name, checked to be under it)."""
        z = 0.0 if on is None else K.CH
        r = K.container({'iron': I, 'wood': WD}, x, y, z, ang, size, mat, doors, far=far, inside=inside if not far else None) if on is not None or \
            clear(K.footprint(x, y, K.CLEN[size] / 2, K.CW / 2, ang, 0.0), name) else None
        if r and on is None:
            # what stops one: shut, the whole box; open, its sides, its far end and its leaves (yardkit.walls), the inside kept clear
            # of anything strewn about, so one walks in through its doors (a container stacked on it makes these taller: heights)
            taken.append((name, r))
            for w in K.walls(x, y, ang, size, doors):
                solids.append(obb(*w))
            if any(d > 0.3 for d in doors):
                fp = K.footprint(x, y, K.CLEN[size] / 2 - 0.15, K.CW / 2 - 0.15, ang)
                NOGO.append(fp); KEEP.append(fp)
        return r

    def goods(kind):
        """What fills an open container: pallets of it in rows at the far end (two in a 20 ft, four in a 40 ft), the front half left
        empty to walk into; each row a solid."""
        def fill(F, L):
            a = math.atan2(F.X.y, F.X.x)
            z0 = K.FLOOR + 0.144
            for row in range(2 if L < 8 else 4):
                u = -L / 2 + 0.83 + row * 1.3
                c0 = F(u, 0.0, 0)
                solids.append(obb(c0.x, c0.y, 0.64, 1.1, a))
                if far:
                    continue
                for v in (-0.56, 0.56):
                    c = F(u, v, 0)
                    pallet(WD, c.x, c.y, z=K.FLOOR, ang=a)
                    if kind == 'crates':                                # a big crate, a smaller one on it now and then
                        crate(WD, c.x, c.y, z0, 1.12, 0.98, 0.92, a + rnd.uniform(-0.03, 0.03), 'timber' if rnd.random() < 0.6 else 'timber_dk')
                        if rnd.random() < 0.55:
                            crate(WD, c.x, c.y, z0 + 0.92, 0.9, 0.8, 0.6, a + rnd.uniform(-0.12, 0.12), 'timber_dk')
                    elif kind == 'drums':                               # four oil drums to a pallet, a second tier on some
                        for i, (du, dv) in enumerate(((-0.3, -0.25), (0.3, -0.25), (-0.3, 0.25), (0.3, 0.25))):
                            p = F(u + du, v + dv, 0.0)
                            m_ = ['drum_b', 'drum_r', 'drum_g', 'drum_b'][(row + i) % 4]
                            drum(I, p.x, p.y, z0, mat=m_)
                            if row % 2 == 0 and i < 2 + (v > 0):
                                drum(I, p.x, p.y, z0 + 0.9, mat=m_)
                    elif kind == 'sacks':
                        for kz in range(5 - row % 2):
                            for j in range(2):
                                if kz % 2 == 0:
                                    sack(CL, F, u, v + (j - 0.5) * 0.5, z0 + kz * 0.2, 0.0)
                                else:
                                    sack(CL, F, u + (j - 0.5) * 0.52, v, z0 + kz * 0.2, math.pi / 2)
                    else:
                        sx, sy, sz = PROPS['cardboard']['size']
                        for kz in range(4 - row % 2):
                            for i in (-1, 0, 1):
                                for j in (-0.5, 0.5):
                                    if kz == 3 - row % 2 and rnd.random() < 0.3:
                                        continue
                                    p = F(u + i * sx, v + j * sy, 0.0)
                                    put(M, solids, n_full, 'cardboard', p.x, p.y, z0 + kz * sz, a + rnd.uniform(-0.04, 0.04), check=False)
        return fill

    def P(name, x, y, z=0.0, yaw=0.0, lay=False, solid=None, check=True):
        ok = put(M, solids, n_full, name, x, y, z, yaw, lay=lay, solid=(PROPS[name]['size'][2] > 0.6) if solid is None else solid,
                 check=check, tries=1, rnd=None)
        if not ok:
            print('PROP no room', name, round(x, 1), round(y, 1))
        return ok

    # ---- the cars first (their places are kept: KEEP): the burnt-out ones dragged to the scrap corner and the goods pocket, the one
    # parked by the gate
    park('sedan', 24.0, 14.5, 0.4, 'wreck', colors=['#6f9fd1', '#f1ead8'])
    park('truck', 13.0, 3.6, 0.08, 'wreck', colors=['#596037', '#7a7650'])            # (the cargo truck, the M715, burnt out by the wall)
    park('cabrio', 2.4, 16.0, math.pi / 2 + 0.06, 'wreck', colors=['#d0473b', '#f1ead8'])
    park('armytruck', 20.6, 6.3, math.pi - 0.12, 'wreck', colors=['#4a5a2c', '#5b6b36'])   # (only the game's modelled cars as wrecks)
    park('muscle', 11.6, 66.5, math.pi / 2 + 0.12, 'wreck', colors=['#1b4f9c', '#f2f0ea'])
    park('coupe', 52.6, 10.4, 1.52, colors=['#c9b48a', '#3a2a1e'])
    # ---- the container park, front right
    A1a = cont(110.7, 1.9, math.pi, 40, 'box_r', name='A1a')
    if A1a:
        cont(110.7, 1.9, math.pi, 40, 'box_b', on='A1a')
    A1b = cont(123.4, 1.9, 0.0, 40, 'box_g', name='A1b')
    if A1b:
        cont(120.33, 1.9, 0.0, 20, 'box_o', on='A1b')
        cont(126.47, 1.9, math.pi, 20, 'box_gr', on='A1b')
    cont(110.4, 4.72, 0.0, 40, 'box_w', doors=(1.65, 4.4), inside=goods('cardboard'), name='A2 (open, being unloaded)')
    A3 = cont(130.18, 11.25, math.pi / 2, 20, 'box_br', name='A3')
    if A3:
        cont(130.18, 11.25, -math.pi / 2, 20, 'box_r', on='A3')
    cont(130.18, 17.75, math.pi / 2, 20, 'box_b', doors=(0.0, 1.5), inside=goods('sacks'), name='A4 (open)')
    # its goods staged on pallets before its doors, the forklift bringing another, a work light on the doors, empty pallets
    for k, (x, y, kind) in enumerate(((119.2, 6.4, 'cardboard'), (120.8, 6.4, 'sacks'), (119.2, 8.0, 'cardboard'), (122.4, 6.4, 'sacks'))):
        if clear((x - 0.7, x + 0.7, y - 0.6, y + 0.6), 'staged pallet'):
            take(loaded_pallet(M, solids, n_full, x, y, rnd.uniform(-0.06, 0.06), kind, rnd), 'staged pallet', solid=False)
    fr = (118.4, 122.9, 10.6, 12.4)
    if clear(fr, 'forklift'):                                            # the forklift bringing a crate (its forks down: on the pallet)
        put(M, solids, n_full, 'forklift', 121.0 - 0.34, 11.5, yaw=math.pi, check=False)
        taken.append(('forklift', fr))
        pallet(WD, 121.0 - 1.93, 11.5, z=0.05, ang=0.0)
        crate(WD, 121.0 - 1.93, 11.5, 0.194, 1.1, 0.95, 0.9, 0.0)
    for k, (x, y, n) in enumerate(((127.2, 13.3, 9), (127.2, 14.4, 6), (125.9, 13.3, 3))):
        if clear((x - 0.65, x + 0.65, y - 0.55, y + 0.55), 'empty pallets', pad=0.02):
            take((x - 0.65, x + 0.65, y - 0.55, y + 0.55), 'empty pallets', solid=False)
            pallet_stack(WD, solids, x, y, n, math.pi / 2 if k == 2 else 0.0, rnd)
    work_light(M, solids, n_full, rnd, 'flood_stand2', 117.8, 12.8, 116.5, 4.7)
    P('ladder', 117.6, 9.2, yaw=0.3)
    P('storage_cart', 124.6, 6.6, yaw=math.pi / 2 + 0.1)
    P('toolbox', 123.3, 8.4, yaw=0.6)
    for k in range(3):
        P('jerrycan', 117.0 + k * 0.56, 10.9, yaw=rnd.uniform(-0.12, 0.12))
    # ---- right of the gatehouse: a container waiting, drums on pallets by it, gas bottles in a row by the wall
    cont(90.1, 1.9, 0.0, 40, 'box_gr', name='B')
    for x, y in ((98.3, 1.6), (98.3, 3.2)):
        if clear((x - 0.65, x + 0.65, y - 0.55, y + 0.55), 'drums'):
            take(loaded_pallet(M, solids, n_full, x, y, 0.0, 'drums', rnd), 'drums', solid=False)
    for k in range(5):
        P('propane', 100.3 + k * 0.5, 1.0, yaw=rnd.uniform(-0.1, 0.1))
    # ---- by the gate, left of it: the skips and the bins, the bags heaped round them, flattened boxes, one bin knocked over
    for x, mat in ((34.4, 'box_y'), (39.9, 'box_g')):
        r = K.footprint(x, 1.7, 1.92, 0.97, 0.0)
        if clear(r, 'skip'):
            take(K.skip({'iron': I, 'stone': S, 'wood': WD}, x, 1.7, 0.0, mat, far=far, rnd=rnd), 'skip')
    for k, x in enumerate((43.2, 44.12, 45.04)):
        P('trash_can', x, 1.1, yaw=rnd.uniform(-0.2, 0.2) + math.pi, solid=True)
    P('trash_can', 46.6, 1.9, yaw=1.2, lay=True, solid=True)
    for k in range(16):
        x = rnd.choice((31.9, 37.1, 42.4, 47.5, 34.4, 39.9)) + rnd.uniform(-0.7, 0.7)
        y = 3.05 + rnd.uniform(0.0, 0.9) if x < 42 else rnd.uniform(1.0, 3.2)
        put(M, solids, n_full, 'trashbag', x, y, yaw=rnd.uniform(0, 6.28), check=True, tries=1)
    for k in range(4):
        put(M, solids, n_full, 'cardboard', 36.0 + k * 2.2 + rnd.uniform(-0.4, 0.4), 3.4 + rnd.uniform(0, 0.6), yaw=rnd.uniform(0, 6.28), lay=True, check=True, tries=1)
    STAINS.append((39.0, 2.4, 3.0, 2.6, 0.0, 'stain', 0.55))
    # ---- the scrap corner, front left: a container used as the store (tyres in it), a heap of tyres, a skip of scrap, the welding cart,
    # compressor, toolboxes and a work light by the car being cut up
    def tyres_in(F, L):
        if far:
            return
        th = PROPS['tyre']['size'][1]
        a = math.atan2(F.X.y, F.X.x)
        c0 = F(-L / 2 + 0.88, 0.0, 0)
        solids.append(obb(c0.x, c0.y, 0.72, 1.1, a))                      # (two rows of stacks at the far end: the front half clear)
        for u in (-L / 2 + 0.52, -L / 2 + 1.22):
            for v in (-0.62, 0.0, 0.62):
                p = F(u, v, 0.0)
                for k in range(rnd.randint(4, 9)):                       # stacks of them on the container's floor
                    put(M, solids, n_full, 'tyre', p.x + rnd.uniform(-0.03, 0.03), p.y + rnd.uniform(-0.03, 0.03), K.FLOOR + 0.06 + k * th,
                        rnd.uniform(0, 3), lay=True, check=False)
    D1 = cont(3.63, 1.9, 0.0, 20, 'box_br', doors=(1.7, 4.4), inside=tyres_in, name='D1 (the store)')
    tx, ty = 12.6, 12.8                                                  # the heap of tyres
    if clear((tx - 2.3, tx + 2.3, ty - 2.1, ty + 2.1), 'tyre heap'):
        take((tx - 2.3, tx + 2.3, ty - 2.1, ty + 2.1), 'tyre heap', solid=False)
        for k, (dx, dy) in enumerate(((0, 0), (0.75, 0.1), (-0.7, 0.2), (0.3, 0.75), (-0.3, -0.7), (0.9, -0.6), (-1.1, 0.8))):
            pstack(M, solids, n_full, 'tyre', tx + dx, ty + dy, rnd.randint(2, 6), yaw=rnd.uniform(0, 3), lay=True, rnd=rnd)
        for k in range(9):
            a, d = rnd.uniform(0, 6.28), rnd.uniform(1.3, 2.0)
            put(M, solids, n_full, 'tyre', tx + d * math.cos(a), ty + d * math.sin(a), yaw=rnd.uniform(0, 6.28), lay=rnd.random() < 0.6, tries=1)
        for k in range(4):
            a, d = rnd.uniform(0, 6.28), rnd.uniform(1.4, 2.0)
            put(M, solids, n_full, 'rim', tx + d * math.cos(a), ty + d * math.sin(a), yaw=rnd.uniform(0, 6.28), lay=rnd.random() < 0.5, tries=1)
        STAINS.append((tx, ty, 2.6, 1.2, 0.3, 'stain', 0.5))
    r = K.footprint(10.9, 22.35, 1.92, 0.97, 0.0)
    if clear(r, 'scrap skip'):
        take(K.skip({'iron': I, 'stone': S, 'wood': WD}, 10.9, 22.35, 0.0, 'box_y', far=far, rnd=rnd), 'scrap skip')
    P('welding_cart', 19.6, 12.9, yaw=1.1)
    P('compressor', 17.3, 18.4, yaw=0.35)
    P('tool_cart', 18.2, 15.6, yaw=1.4)
    P('toolbox', 20.1, 17.6, yaw=2.2)
    P('toolbox', 8.2, 5.0, yaw=0.4)
    P('ladder', 15.8, 21.2, yaw=-0.4)
    work_light(M, solids, n_full, rnd, 'flood_stand', 27.4, 18.6, 24.0, 14.5)
    for k in range(3):
        put(M, solids, n_full, 'rim', 22.3 + k * 0.5, 18.9 + rnd.uniform(-0.2, 0.2), yaw=rnd.uniform(0, 6.28), lay=True, tries=1)
    # ---- the goods pocket, back left: a 40 ft along the wall (open: sacks), a 20 ft on it; two 20 ft along the back wall; pallets of boxes,
    # crates and sacks in a row; drums; cable drums; stacks of empty pallets; old barrels
    E1 = cont(1.85, 68.1, math.pi / 2, 40, 'box_g', doors=(4.4, 1.5), inside=goods('sacks'), name='E1 (open)')
    if E1:
        cont(1.85, 65.03, -math.pi / 2, 20, 'box_gr', on='E1')
    E2 = cont(3.63, 88.18, 0.0, 20, 'box_r', name='E2')
    if E2:
        cont(3.63, 88.18, math.pi, 20, 'box_o', on='E2')
    cont(9.95, 88.18, math.pi, 20, 'box_b', name='E3')
    for k, kind in enumerate(('cardboard', 'cardboard', 'sacks', 'sacks', 'cardboard')):
        x, y = 5.6 + k * 1.6, 78.0
        if clear((x - 0.7, x + 0.7, y - 0.6, y + 0.6), 'pallet of goods'):
            take(loaded_pallet(M, solids, n_full, x, y, rnd.uniform(-0.05, 0.05), kind, rnd, n=1 + (k == 2)), 'pallet of goods', solid=False)
    for x, y in ((8.2, 57.4), (9.6, 57.4), (8.2, 58.9)):
        if clear((x - 0.65, x + 0.65, y - 0.55, y + 0.55), 'drums'):
            take(loaded_pallet(M, solids, n_full, x, y, 0.0, 'drums', rnd), 'drums', solid=False)
    for x, y, r_, lying, a in ((12.6, 83.6, 1.0, False, 0.0), (13.4, 80.6, 0.85, True, 0.0), (10.3, 82.2, 0.65, False, 0.4)):
        fp = K.footprint(x, y, r_, r_ if lying else 0.55, a)
        if clear(fp, 'cable drum'):
            take(K.cable_drum({'wood': WD, 'iron': I}, x, y, a, r=r_, wd=1.1 if r_ > 0.8 else 0.8, lying=lying, far=far,
                              cable=rnd.uniform(0.2, 0.8)), 'cable drum', box=obb(x, y, r_, r_ if lying else 0.56, a))
    for k, (x, y, n) in enumerate(((14.4, 88.4, 8), (14.4, 87.3, 5), (14.4, 86.2, 11))):
        if clear((x - 0.65, x + 0.65, y - 0.55, y + 0.55), 'empty pallets', pad=0.02):
            take((x - 0.65, x + 0.65, y - 0.55, y + 0.55), 'empty pallets', solid=False)
            pallet_stack(WD, solids, x, y, n, 0.0, rnd)
    for k, (x, y) in enumerate(((11.3, 56.65), (12.25, 57.35), (11.25, 58.4))):
        P('barrel', x, y, yaw=0.0, solid=True)                  # (round: not turned, so its box stays tight)
    P('barrel', 12.6, 59.5, yaw=0.4, lay=True, solid=True)
    P('spinning_wheel', 6.9, 72.6, yaw=1.9)
    P('utility_box2', 0.9, 60.2, yaw=-math.pi / 2, solid=True)
    # ---- the narrow pocket, back right: two 20 ft along the wall (one on the other), a third; drums; cable drums; empty pallets
    F1 = cont(130.18, 65.03, math.pi / 2, 20, 'box_o', name='F1')
    if F1:
        cont(130.18, 65.03, math.pi / 2, 20, 'box_g', on='F1')
    cont(130.18, 71.55, -math.pi / 2, 20, 'box_r', name='F2')
    for x, y in ((126.4, 77.6), (126.4, 79.1)):
        if clear((x - 0.65, x + 0.65, y - 0.55, y + 0.55), 'drums'):
            take(loaded_pallet(M, solids, n_full, x, y, 0.0, 'drums', rnd), 'drums', solid=False)
    for x, y, r_, lying, a in ((127.6, 84.0, 1.0, False, math.pi / 2), (129.9, 87.2, 0.8, True, 0.0)):
        fp = K.footprint(x, y, r_, r_ if lying else 0.55, a)
        if clear(fp, 'cable drum'):
            take(K.cable_drum({'wood': WD, 'iron': I}, x, y, a, r=r_, wd=1.1 if r_ > 0.8 else 0.8, lying=lying, far=far,
                              cable=rnd.uniform(0.3, 0.9)), 'cable drum', box=obb(x, y, r_, r_ if lying else 0.56, a))
    for k, (x, y, n) in enumerate(((125.6, 88.0, 7), (126.9, 88.0, 4))):
        if clear((x - 0.65, x + 0.65, y - 0.55, y + 0.55), 'empty pallets', pad=0.02):
            take((x - 0.65, x + 0.65, y - 0.55, y + 0.55), 'empty pallets', solid=False)
            pallet_stack(WD, solids, x, y, n, 0.0, rnd)
    # ---- the alleys between the back row: a skip at the end of the first, bags by it, empty pallets; a container and cable drums in
    # the second
    r = K.footprint(51.0, 87.4, 1.92, 0.97, math.pi / 2)
    if clear(r, 'alley skip'):
        take(K.skip({'iron': I, 'stone': S, 'wood': WD}, 51.0, 87.4, math.pi / 2, 'box_g', far=far, rnd=rnd), 'alley skip')
    for k in range(6):
        put(M, solids, n_full, 'trashbag', 51.0 + rnd.uniform(-1.6, 1.6), 84.8 + rnd.uniform(-0.6, 0.4), yaw=rnd.uniform(0, 6.28), tries=1)
    P('trash_can', 49.3, 83.9, yaw=0.3, solid=True)
    for k, (x, y, n) in enumerate(((49.3, 70.0, 5), (49.3, 71.3, 9))):
        if clear((x - 0.55, x + 0.55, y - 0.65, y + 0.65), 'empty pallets', pad=0.02):
            take((x - 0.55, x + 0.55, y - 0.65, y + 0.65), 'empty pallets', solid=False)
            pallet_stack(WD, solids, x, y, n, math.pi / 2, rnd)
    cont(88.0, 85.45, -math.pi / 2, 20, 'box_w', doors=(1.5, 0.0), inside=goods('cardboard'), name='G (alley, open)')
    for x, y, r_, lying, a in ((90.3, 77.4, 0.95, False, math.pi / 2), (88.2, 75.9, 0.85, True, 0.0)):
        fp = K.footprint(x, y, r_, r_ if lying else 0.55, a)
        if clear(fp, 'cable drum'):
            take(K.cable_drum({'wood': WD, 'iron': I}, x, y, a, r=r_, wd=1.1, lying=lying, far=far, cable=rnd.uniform(0.3, 0.9)), 'cable drum', box=obb(x, y, r_, r_ if lying else 0.56, a))
    # ---- more containers, where a yard would keep them clear of the ways in: a block in the open ground right of the gate path (the
    # trucks pass north of it to building17's doors and south of it to the container park), a block before the scrap corner (off the
    # way to building15), one waiting by the gate's left, and a row along the right wall by building17's north side
    H1 = cont(85.6, 10.2, 0.0, 40, 'box_br', name='H1')
    if H1:
        cont(85.6, 10.2, math.pi, 40, 'box_o', on='H1')
    cont(85.6, 13.0, math.pi, 40, 'box_gr', doors=(1.62, 4.35), inside=goods('crates'), name='H2 (open)')
    W1 = cont(37.4, 12.2, math.pi, 40, 'box_b', name='W1')
    if W1:
        cont(34.35, 12.2, 0.0, 20, 'box_r', on='W1')
        cont(40.45, 12.2, math.pi, 20, 'box_w', on='W1')
    cont(34.35, 9.4, 0.0, 20, 'box_g', doors=(1.6, 4.3), inside=goods('drums'), name='W2 (open)')   # (its doors to the gate's side; a lamp post at (40, 8))
    W3 = cont(51.6, 1.9, math.pi, 20, 'box_y', name='W3')
    if W3:
        cont(51.6, 1.9, 0.0, 20, 'box_br', on='W3')
    R1 = cont(130.18, 55.3, math.pi / 2, 40, 'box_r', name='R1')
    if R1:
        cont(130.18, 52.27, -math.pi / 2, 20, 'box_b', on='R1')
    cont(124.6, 51.6, math.pi, 20, 'box_o', doors=(1.55, 4.4), inside=goods('sacks'), name='R2 (open)')
    for x, y in ((82.4, 16.6), (84.0, 16.6)):                            # its crates waiting on pallets by the open one
        if clear((x - 0.7, x + 0.7, y - 0.6, y + 0.6), 'staged pallet'):
            take(loaded_pallet(M, solids, n_full, x, y, rnd.uniform(-0.05, 0.05), 'cardboard', rnd), 'staged pallet', solid=False)
    # ---- by the hangars: the car under its cover in the bays, a power cabinet and the meter by the gate
    P('covered_car', 24.0, 56.0, yaw=0.04, solid=True)
    P('utility_box2', GATE[0] - 3.0, 0.64, yaw=math.pi, solid=True)
    put(M, solids, n_full, 'power_box', GATE[0] - 5.0, 0.17, 1.3, yaw=math.pi, check=False)
    # oil and rust where things stand
    for n_, (x0, x1, y0, y1) in taken:
        if not far and rnd.random() < 0.5:
            STAINS.append(((x0 + x1) / 2, (y0 + y1) / 2, max(0.6, (x1 - x0) / 2.6), 1.3, 0.0, rnd.choice(('stain', 'stain_r', 'dust')), 0.4))
    print('YARD LAYOUT', len(taken), 'big things', sum(1 for n_, _ in taken if n_.startswith(('A', 'B', 'D1', 'E', 'F', 'G', 'H', 'W', 'R'))), 'containers placed (ground)')


def untidy_yard(M, solids, n_full, rnd):
    """The yard let go (the user's models, props13.py, and a little geometry): rubbish heaped at the walls' feet, tyres dumped, barrels
    and gas bottles left about, crates and boxes knocked over, a tipped bin spilling its bags, carts abandoned; litter, planks, pallets,
    puddles in the low places, weeds in the slabs' joints; and on the paving (STAINS: the exporter tints its vertex colours) the dark of
    the traffic from the gate to every door, oil where the cars stood, rust under the drums, damp and moss along the walls, dust."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    P_ = lambda *a, **k: put(M, solids, n_full, *a, rnd=rnd, **k)
    S_ = lambda *a, **k: pstack(M, solids, n_full, *a, rnd=rnd, **k)
    holes = [hangar_rect(hid, -0.6) for hid in PLACE]
    gh = (GATE[1] + 0.5, GATE[1] + 9.0, 0.0, 6.0)                          # (the gatehouse and its step)

    def ok(x, y, rad, free=True, flat=False):
        """Room for a thing of radius rad at (x, y): in the yard, off the hangars and the gatehouse, out of the ways in and the cars'
        places (KEEP; flat: paper, a puddle, a stain may lie there), and, where free, clear of every solid."""
        if not (1.0 + rad < x < YX - 1.0 - rad and 1.0 + rad < y < YY - 1.0 - rad):
            return False
        if any(h[0] - rad < x < h[1] + rad and h[2] - rad < y < h[3] + rad for h in holes + [gh] + NOGO):
            return False
        if not flat and any(c[0] - rad < x < c[1] + rad and c[2] - rad < y < c[3] + rad for c in KEEP):
            return False
        return not free or _free(solids, n_full, (x - rad, x + rad, y - rad, y + rad), 0.1)

    def near(x, y, d, rad, free=True):
        for _ in range(20):
            a, r = rnd.uniform(0, 6.283), rnd.uniform(0.3, 1.0) * d
            px, py = x + r * math.cos(a), y + r * math.sin(a)
            if ok(px, py, rad, free):
                return px, py
        return None

    def somewhere(rad, free=True, flat=False):
        for _ in range(40):
            x, y = rnd.uniform(1.5, YX - 1.5), rnd.uniform(1.5, YY - 1.5)
            if ok(x, y, rad, free, flat):
                return x, y
        return None
    if LOD['far']:
        return
    # ---- a little litter blown into the corners, a few boards left lying (the big things are laid out in yard_layout)
    for k in range(22):
        p = somewhere(0.2, free=False, flat=True)
        if p:
            obox(CL, p, rnd.uniform(0.07, 0.2), rnd.uniform(0.1, 0.3), 0.0, 0.006, rnd.uniform(0, 3.14), 'paper')
    for k in range(6):
        p = somewhere(1.2)
        if p:
            obox(WD, p, rnd.uniform(0.9, 1.8), rnd.uniform(0.08, 0.12), 0.0, 0.025, rnd.uniform(0, 3.14), 'timber' if k % 3 else 'timber_dk')
    # ---- puddles in the low places (a sheet of water in a ring of wet paving)
    for k in range(14):
        p = somewhere(1.4, free=False, flat=True)
        if p:
            r, st, a = rnd.uniform(0.5, 1.3), rnd.uniform(1.2, 2.4), rnd.uniform(0, 3.14)
            blob(GR, p[0], p[1], r, 0.007, 'puddle', rnd, n=18, stretch=st, ang=a)
            STAINS.append((p[0], p[1], r * 1.6, st, a, 'wet', 1.0))
    # ---- weeds in the slabs' joints (tufts of a few blades), thicker towards the walls
    SL = 6.0
    for k in range(260):
        if rnd.random() < 0.5:
            x, y = round(rnd.uniform(1, YX - 1) / SL) * SL, rnd.uniform(1.0, YY - 1.0)
        else:
            x, y = rnd.uniform(1.0, YX - 1.0), round(rnd.uniform(1, YY - 1) / SL) * SL
        if not ok(x, y, 0.3, free=False, flat=True) or any(c[0] - 0.4 < x < c[1] + 0.4 and c[2] - 0.4 < y < c[3] + 0.4 for c in LANES):
            continue
        tuft(CL, V((x, y, 0.0)), rnd, rnd.uniform(0.08, 0.28), spread=0.08)
    # ---- the paving: the traffic's dark track from the gate to every door; damp, moss and dust; oil where cars stood
    gx, gy = (GATE[0] + GATE[1]) / 2, 3.0
    for hid, ((ox, oy), ax, dp) in PLACE.items():
        for i in range(HANGARS[hid]['bays']):
            u = (i + 0.5) * BW
            tx, ty = ox + ax[0] * u - dp[0] * 4.0, oy + ax[1] * u - dp[1] * 4.0
            L = math.hypot(tx - gx, ty - gy)
            a = math.atan2(ty - gy, tx - gx)
            for s in range(int(L / 2.2)):
                t = (s + 0.5) * 2.2 / L
                STAINS.append((gx + (tx - gx) * t + rnd.uniform(-0.4, 0.4), gy + (ty - gy) * t + rnd.uniform(-0.4, 0.4), rnd.uniform(1.1, 1.5),
                               rnd.uniform(1.6, 2.2), a, 'stain', rnd.uniform(0.12, 0.22)))
    for k in range(40):              # along the walls: damp, moss
        side = k % 4
        x, y = ((rnd.uniform(2, YX - 2), 0.8) if side == 0 else (rnd.uniform(2, YX - 2), YY - 0.8) if side == 1 else
                (0.8, rnd.uniform(2, YY - 2)) if side == 2 else (YX - 0.8, rnd.uniform(2, YY - 2)))
        STAINS.append((x, y, rnd.uniform(0.8, 1.6), rnd.uniform(1.5, 3.0), 0.0 if side < 2 else 1.57, 'stain_g' if k % 3 == 0 else 'wet', rnd.uniform(0.35, 0.7)))
    for k in range(22):
        p = somewhere(0.5, free=False, flat=True)
        if p:
            kind = rnd.choice(('dust', 'dust', 'stain', 'stain_r', 'stain_o'))
            STAINS.append((p[0], p[1], rnd.uniform(0.6, 2.0), rnd.uniform(1.0, 2.2), rnd.uniform(0, 3.14), kind, rnd.uniform(0.35, 0.8)))
    for model, x, y, yaw, state, _c in CARS:
        STAINS.append((x, y, 0.7, 1.8, yaw, 'stain', 0.8))

def tuft(mb, c, rnd, h, n=None, spread=0.12):
    """A tuft of weeds at c: thin blades (narrow triangles) of grass, some dry, fanned out and bent over from its middle."""
    for j in range(n or rnd.randint(6, 11)):
        a = rnd.uniform(0, 2 * math.pi)
        o = V((math.cos(a), math.sin(a), 0)) * rnd.uniform(0.0, spread)
        w = V((-math.sin(a), math.cos(a), 0)) * rnd.uniform(0.012, 0.028)
        hh = h * rnd.uniform(0.45, 1.0)
        tip = c + o * 2.2 + V((math.cos(a), math.sin(a), 0)) * hh * rnd.uniform(0.15, 0.5) + V((0, 0, hh))
        mb.add([c + o - w, c + o + w, tip], [(0, 1, 2)], 'weed' if rnd.random() < 0.7 else 'weed_dry')

def lean_to(dx, dy):
    """The yaw that leans a prop (put with tilt > 0) over towards (dx, dy)."""
    return math.atan2(dx, -dy)


def flood_pole(M, solids, n_full, x, y, aims, h=7.6):
    """A steel lamp standard in the yard: a base plate, a tapered pole, a bracket at its head for each of the user's flood lights
    (flood_wall), each aimed down along its yaw; a power box low on the pole. Each lamp lights the yard after dark (LIGHTS)."""
    I = M['iron']
    bx(I, x - 0.24, x + 0.24, y - 0.24, y + 0.24, 0.0, 0.035, 'steel')
    if not LOD['far']:
        for sx in (-0.17, 0.17):
            for sy in (-0.17, 0.17):
                bx(I, x + sx - 0.025, x + sx + 0.025, y + sy - 0.025, y + sy + 0.025, 0.035, 0.08, 'castiron')
    lathe(I, Frame((x, y, 0), (1, 0, 0), (0, 1, 0)), [(0.13, 0.035), (0.11, 0.4), (0.085, 0.5), (0.06, h), (0.0, h)], 12, 'steel')
    for a in aims:
        fx, fy = math.sin(a), -math.cos(a)
        mx, my = x + fx * 0.5, y + fy * 0.5
        beam3(I, (x, y, h - 0.3), (mx, my, h - 0.3), 0.035, 0.035, 'steel')
        beam3(I, (x, y, h - 0.75), (mx - fx * 0.1, my - fy * 0.1, h - 0.33), 0.022, 0.022, 'steel')       # its strut
        put(M, solids, n_full, 'flood_wall', mx, my, h - 0.42, yaw=a, tilt=0.6, check=False)
        LIGHTS.append((round(mx + fx * 0.25, 2), round(my + fy * 0.25, 2), round(h - 0.5, 2)))
    put(M, solids, n_full, 'power_box', x, y - 0.08, 1.15, yaw=0.0, check=False)
    solids.append((x - 0.25, x + 0.25, y - 0.25, y + 0.25))


def work_light(M, solids, n_full, rnd, name, x, y, aim_x, aim_y):
    """One of the user's flood lights on its stand (flood_stand, flood_stand2) set up near (x, y), aimed at (aim_x, aim_y): it lights
    the work after dark (LIGHTS). Returns whether it found room."""
    a = lean_to(aim_x - x, aim_y - y)
    if not put(M, solids, n_full, name, x, y, yaw=a, solid=True, rnd=rnd):
        return False
    _, ox, oy = PLACED[-1][:3]
    LIGHTS.append((round(ox + math.sin(a) * 0.3, 2), round(oy - math.cos(a) * 0.3, 2), 1.6))
    return True


def workshop(M, L, nb, h, rnd, solids, n_full):
    """Lights and tools in every hangar: flood lights on the columns aimed down into the bays (they and the pendants light the hall after
    dark: LIGHTS), work lights on their stands where the work is, torches; and, by its trade, the user's step ladders, the old military
    compressor, power drills on the benches; an old spinning wheel put away among the clutter here and there."""
    th = h['theme']
    P_ = lambda *a, **k: put(M, solids, n_full, *a, rnd=rnd, **k)
    yb = D - T
    # on the columns (each row of them but the middle one), one each way, high up
    for i in range(1, nb):
        x = i * BW
        for y in (D / 4, 3 * D / 4):
            for sg in (-1, 1):
                a = math.pi / 2 * sg                                   # (its face to +x, or to -x)
                put(M, solids, n_full, 'flood_wall', x + sg * 0.13, y, 4.5, yaw=a, tilt=0.6, check=False)
                LIGHTS.append((round(x + sg * 0.4, 2), y, 4.3))

    def spot(rad, y0=LANE + 1.0, y1=D - T - 1.0):
        for _ in range(30):
            x, y = rnd.uniform(T + 1.0, L - T - 1.0), rnd.uniform(y0, y1)
            if _free(solids, n_full, (x - rad, x + rad, y - rad, y + rad), 0.25):
                return x, y
        return None

    def lean_on_wall(name, n, tilt=0.12):
        """n of a prop leant on the back or a side wall, where there is room."""
        for _ in range(n):
            for _try in range(12):
                side = rnd.randrange(3)
                if side == 0:
                    x, y, dx, dy = rnd.uniform(1.5, L - 1.5), yb - 0.22, 0, 1
                else:
                    x, y = (T + 0.22, rnd.uniform(LANE + 1.0, yb - 1.0)) if side == 1 else (L - T - 0.22, rnd.uniform(LANE + 1.0, yb - 1.0))
                    dx, dy = (-1 if side == 1 else 1), 0
                if put(M, solids, n_full, name, x, y, yaw=lean_to(dx, dy), tilt=tilt, solid=True, rnd=None):
                    break
    # work lights where the work is (the car on the lift, the lathe, the boat), and one more in a corner
    focus = {'garage': (0.5 * BW, 13.5), 'sugar': (L / 2, 14.0), 'rum': (L / 2, 12.0), 'rail': (2.5 * BW, 12.0), 'boat': (L / 2, 14.0)}[th]
    for name in ('flood_stand2', 'flood_stand'):
        for _try in range(8):
            p = spot(0.6)
            if p and work_light(M, solids, n_full, rnd, name, p[0], p[1], *focus):
                break
    # by trade
    if th == 'garage':
        p = spot(1.0)
        if p:
            P_('compressor', p[0], p[1], yaw=rnd.uniform(0, 6.28), solid=True)
        p = spot(0.6)
        if p:
            P_('ladder', p[0], p[1], yaw=rnd.uniform(0, 6.28), solid=True)
    elif th == 'sugar':
        for k in range(2):
            p = spot(0.6)
            if p:
                P_('ladder', p[0], p[1], yaw=rnd.uniform(0, 6.28), solid=True)
        p = spot(0.7)
        if p:
            P_('spinning_wheel', p[0], p[1], yaw=rnd.uniform(0, 6.28), solid=True)
    elif th == 'rum':
        p = spot(0.6)
        if p:
            P_('ladder', p[0], p[1], yaw=rnd.uniform(0, 6.28), solid=True)
    elif th == 'rail':
        p = spot(1.0)
        if p:
            P_('compressor', p[0], p[1], yaw=rnd.uniform(0, 6.28), solid=True)
        p = spot(0.7)
        if p:
            P_('spinning_wheel', p[0], p[1], yaw=rnd.uniform(0, 6.28), solid=True)
        p = spot(0.6)
        if p:
            P_('ladder', p[0], p[1], yaw=rnd.uniform(0, 6.28), solid=True)
    elif th == 'boat':
        p = spot(0.6)
        if p:
            P_('ladder', p[0], p[1], yaw=rnd.uniform(0, 6.28), solid=True)
        p = spot(1.0)
        if p:
            P_('compressor', p[0], p[1], yaw=rnd.uniform(0, 6.28), solid=True)
        p = spot(0.7)
        if p:
            P_('spinning_wheel', p[0], p[1], yaw=rnd.uniform(0, 6.28), solid=True)

def heights(M, solids, n_full, zcap):
    """Each solid with its height (the highest point of what stands on it, under zcap: not the roof's steel or a lamp over it); the
    first n_full (the walls and piers) None: as high as the building. A turned one (Box.obb) measured in its own box, and its box
    after the height: [x0, x1, y0, y1, height, cx, cy, half length, half width, angle]."""
    cell = {}
    out_of = lambda p: p[0] < -0.4 or p[1] < -0.4 or p[0] > YX + 0.4 or p[1] > YY + 0.4    # (the yard's outskirts: their ground is lower)
    for mb in M.values():
        for p in mb.v:
            if 0.02 < p[2] < zcap or (-3.0 < p[2] <= 0.02 and out_of(p)):
                cell.setdefault((int(p[0] // 1), int(p[1] // 1)), []).append(p)
    out = []
    for k, c in enumerate(solids):
        x0, x1, y0, y1 = c[:4]
        if k < n_full:
            out.append((x0, x1, y0, y1, None)); continue
        pts = [p for i in range(int(x0 // 1), int(x1 // 1) + 1) for j in range(int(y0 // 1), int(y1 // 1) + 1) for p in cell.get((i, j), ())]
        o = getattr(c, 'obb', None)
        if o:
            cx, cy, hl, hw, a = o
            ca, sa = math.cos(a), math.sin(a)
            top = max((p[2] for p in pts if abs((p[0] - cx) * ca + (p[1] - cy) * sa) < hl - 0.01 and abs(-(p[0] - cx) * sa + (p[1] - cy) * ca) < hw - 0.01),
                      default=1.0)
            out.append((x0, x1, y0, y1, round(top + 0.05, 2)) + o)
        else:
            top = max((p[2] for p in pts if x0 + 0.01 < p[0] < x1 - 0.01 and y0 + 0.01 < p[1] < y1 - 0.01), default=1.0)
            out.append((x0, x1, y0, y1, round(top + 0.05, 2)))
    return out


# ================================================================== building18: El Patio, the yard the hangars stand round
# x along the street from 0 to YX, y back from the street (the front wall on y = 0) to YY. The hangars (their fronts to the yard):
#   back row, fronts on y = YY - 1 - D facing the street: building13 (garage), building16 (railway shop), building14 (sugar store)
#   building15 (rum) on the left, its front facing +x; building17 (boat shed) on the right, facing -x
# PLACE: hid -> (x, y of the model's origin, its x axis and its depth axis in the yard's frame); herobuildings / hangars.js put them up.
YX, YY = 132.0, 90.0
GATE = (59.0, 73.0)
_BY = YY - 1.0 - D
PLACE = {
    'building13': ((16.0, _BY), (1, 0), (0, 1)),
    'building16': ((54.0, _BY), (1, 0), (0, 1)),
    'building14': ((92.0, _BY), (1, 0), (0, 1)),
    'building15': ((29.0, 24.0), (0, 1), (-1, 0)),
    'building17': ((103.0, 48.0), (0, -1), (1, 0)),
}
WALL_H = 2.6


def yard_wall(M, x0, y0, x1, y1, gaps=(), solids=None):
    """A yard wall of brick, 2.6 m, piers every 6 m, a concrete coping; gaps [(from, to)] along it."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    L = math.hypot(x1 - x0, y1 - y0)
    X = V(((x1 - x0) / L, (y1 - y0) / L, 0))
    F = Frame((x0, y0, 0), X, V((X.y, -X.x, 0)))
    segs, a = [], 0.0
    for g0, g1 in sorted(gaps):
        segs.append((a, g0)); a = g1
    segs.append((a, L))
    for a, b in segs:
        if b - a < 0.05:
            continue
        box(W, F, a, b, -0.17, 0.17, -1.5, WALL_H, 'brick')
        box(S, F, a - 0.02, b + 0.02, -0.22, 0.22, WALL_H, WALL_H + 0.1, 'coping')
        box(S, F, a, b, -0.2, 0.2, 0.0, 0.35, 'brick_dk')
        n = max(1, int((b - a) / 6.0))
        for k in range(n + 1):
            u = a + (b - a) * k / n
            box(S, F, max(a, u - 0.25), min(b, u + 0.25), -0.28, 0.28, 0.0, WALL_H + 0.25, 'brick')
            box(S, F, max(a, u - 0.3), min(b, u + 0.3), -0.33, 0.33, WALL_H + 0.25, WALL_H + 0.35, 'coping')
        if solids is not None:
            p, q = F(a, -0.3, 0), F(b, 0.3, 0)
            solids.append((min(p.x, q.x), max(p.x, q.x), min(p.y, q.y), max(p.y, q.y)))
        # weeds along its foot (the yard side)
        if not LOD['far']:
            rnd = random.Random(int(x0 * 7 + y0 * 13 + a))
            u = a + 0.5
            while u < b - 0.5:
                if rnd.random() < 0.55:
                    tuft(CL, F(u, 0.3, 0), rnd, rnd.uniform(0.15, 0.45), spread=0.16)
                u += rnd.uniform(0.4, 1.6)


def gate(M, x0, x1, solids):
    """The gateway: two tall piers with caps and globes, the iron gates swung open against the wall inside."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    for x in (x0, x1):
        bx(W, x - 0.45, x + 0.45, -0.45, 0.45, -1.0, 3.6, 'brick')
        bx(S, x - 0.55, x + 0.55, -0.55, 0.55, 3.6, 3.78, 'coping')
        bx(S, x - 0.5, x + 0.5, -0.5, 0.5, 0.0, 0.5, 'brick_dk')
        lathe(S, Frame((x, 0, 3.78), (1, 0, 0), (0, 1, 0)), [(0.2, 0.0), (0.12, 0.1), (0.24, 0.28), (0.2, 0.42), (0.0, 0.5)], 12, 'coping')
        solids.append((x - 0.5, x + 0.5, -0.5, 0.5))
    # the gates, open: each leaf half the opening, swung through 100 degrees to lie along the wall inside
    hw = (x1 - x0) / 2 - 0.5
    for x, sg in ((x0 + 0.45, 1), (x1 - 0.45, -1)):
        ang = math.radians(100)
        dx, dy = sg * math.cos(ang), math.sin(ang)
        F = Frame((x, 0.6, 0), (dx, dy, 0), (dy, -dx, 0))
        for z in (0.15, 1.2, 2.2):
            box(I, F, 0, hw, -0.03, 0.03, z, z + 0.06, 'rust')
        n = int(hw / 0.14)
        for k in range(n + 1):
            u = k * hw / n
            box(I, F, u - 0.012, u + 0.012, -0.012, 0.012, 0.1, 2.35 + 0.25 * math.sin(math.pi * u / hw), 'rust')
        p, q = F(0, -0.1, 0), F(hw, 0.1, 0)
        solids.append((min(p.x, q.x) - 0.05, max(p.x, q.x) + 0.05, min(p.y, q.y) - 0.05, max(p.y, q.y) + 0.05))


def gatehouse(M, x0, y0, solids, rnd):
    """The gatekeeper's hut: brick, a flat concrete roof, a window to the gate, a door."""
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    sx, sy, h = 3.2, 3.0, 2.8
    x1, y1 = x0 + sx, y0 + sy
    Fs = [Frame((x0, y0, 0), (1, 0, 0), (0, -1, 0)), Frame((x1, y0, 0), (0, 1, 0), (1, 0, 0)),
          Frame((x1, y1, 0), (-1, 0, 0), (0, 1, 0)), Frame((x0, y1, 0), (0, -1, 0), (-1, 0, 0))]
    for k, F in enumerate(Fs):
        Ln = sx if k % 2 == 0 else sy
        holes = []
        if k == 3:
            holes.append(arch_outline(0.8, 2.0, 1.0, 2.0, 'flat'))
        if k == 1:
            holes.append(arch_outline(0.9, 1.8, 0.0, 2.05, 'flat'))
        face(W, F, 0, Ln, 0, h, 'brick', holes)
        for ol in holes:
            reveal(W, F, ol, 0.25, 'brick_rv')
            if ol[0][1] > 0.5:
                window_steel(WD, G, F, ol, rnd, broken=0.1, w=-0.12, bars=(0.3, 0.25))
            else:
                P.quad(WD, F, ol[0][0], ol[1][0], 0, ol[2][1], 'timber_dk', w=-0.15)
    bx(S, x0 - 0.2, x1 + 0.2, y0 - 0.2, y1 + 0.2, h, h + 0.18, 'coping')
    bx(W, x0 - 0.02, x1 + 0.02, y0 - 0.02, y1 + 0.02, -1.0, 0.0, 'brick_dk')
    bx(IN, x0 + 0.05, x1 - 0.05, y0 + 0.05, y1 - 0.05, h - 0.02, h - 0.01, 'shadow')
    solids.append((x0, x1, y0, y1))


def hangar_rect(hid, inset=0.0):
    """A hangar's footprint in the yard [x0, x1, y0, y1] (inset: in from its outer faces)."""
    (ox, oy), ax, dp = PLACE[hid]
    L = HANGARS[hid]['bays'] * BW
    xs = [ox + ax[0] * u + dp[0] * w for u in (inset, L - inset) for w in (inset, D - inset)]
    ys = [oy + ax[1] * u + dp[1] * w for u in (inset, L - inset) for w in (inset, D - inset)]
    return (min(xs), max(xs), min(ys), max(ys))


def cut(r, holes):
    """Rectangle r [x0, x1, y0, y1] less the holes: the pieces that are left."""
    out = [r]
    for h in holes:
        nxt = []
        for x0, x1, y0, y1 in out:
            if h[0] >= x1 or h[1] <= x0 or h[2] >= y1 or h[3] <= y0:
                nxt.append((x0, x1, y0, y1)); continue
            if h[2] > y0: nxt.append((x0, x1, y0, h[2]))
            if h[3] < y1: nxt.append((x0, x1, h[3], y1))
            m0, m1 = max(y0, h[2]), min(y1, h[3])
            if h[0] > x0: nxt.append((x0, h[0], m0, m1))
            if h[1] < x1: nxt.append((h[1], x1, m0, m1))
        out = [q for q in nxt if q[1] - q[0] > 1e-3 and q[3] - q[2] > 1e-3]
    return out


def barrier_row(M, solids, n_full, name, x, y, ang, n, gap=0.1, z=0.0, check=True, jit=None):
    """n concrete barriers end to end along ang, the row's middle at (x, y) (jit: each a little out of line). Returns how many stood."""
    sx, sy = PROPS[name]['size'][:2]
    L = sx + gap
    ca, sa = math.cos(ang), math.sin(ang)
    got, start = 0, len(solids)
    for k in range(n):
        t = (k - (n - 1) / 2) * L
        off, da = (jit.uniform(-0.08, 0.08), jit.uniform(-0.04, 0.04)) if jit else (0.0, 0.0)     # (out of line across the row only)
        px, py = x + ca * t - sa * off, y + sa * t + ca * off
        z_ = z(px, py) if callable(z) else z
        hx = abs(sx * math.cos(ang + da)) / 2 + abs(sy * math.sin(ang + da)) / 2
        hy = abs(sx * math.sin(ang + da)) / 2 + abs(sy * math.cos(ang + da)) / 2
        r = (px - hx, px + hx, py - hy, py + hy)
        ok = not check or (_free(solids[:start], n_full, r, 0.04) and _free(solids[:n_full], 0, r, -0.01))
        if ok and put(M, solids, n_full, name, px, py, z_, yaw=ang + da, check=False):
            got += 1
        else:
            print('PROP no room', name, round(x + ca * t, 1), round(y + sa * t, 1))
    return got


def cover(M, solids, n_full):
    """Concrete road barriers about the yard to take cover behind in a shoot-out: a pair either side of the way in from the gate, and
    short rows staggered over the open middle (left open for the lorries between them), each set where it clears the ways in."""
    jr = random.Random(5)
    rows = (('barrier2', 56.6, 15.2, 0.0, 2), ('barrier2', 75.4, 15.2, 0.0, 2),          # (either side of the way in)
            ('barrier', 55.0, 24.2, 0.3, 2), ('barrier', 77.2, 23.6, -0.25, 2),
            ('barrier2', 60.4, 44.2, 1.45, 2), ('barrier2', 72.2, 45.2, 0.12, 3),
            ('barrier', 45.6, 40.2, math.pi / 2 - 0.1, 2), ('barrier', 86.4, 41.2, -math.pi / 2 + 0.1, 2))
    n = sum(barrier_row(M, solids, n_full, *r, jit=jr) for r in rows)
    print('COVER barriers', n)


# ------------------------------------------------------------------ the yard's outskirts: what has been dumped round its walls
_OUT = None


def ground_out():
    """The ground round the yard (yard_outskirts.json, measured in the game): its height at (x, y) from the yard's level (None where
    it was not measured or falls away), and the cells where the town already has something standing."""
    global _OUT
    if _OUT is None:
        d = _json.load(open(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'yard_outskirts.json')))
        x0, y0, st = d['x0'], d['y0'], d['step']
        xs = [x0 + st * i for i in range(45)]
        g = {}
        for j, row in enumerate(d['rows']):
            y = y0 + st * j
            if '|' in row:
                a, b = (t.split() for t in row.split('|'))
                vals = list(zip(xs[:len(a)], a)) + list(zip(xs[len(xs) - len(b):], b))
            else:
                vals = list(zip(xs, row.split()))
            for x, v in vals:
                g[(x, y)] = int(v) / 100
        _OUT = (g, x0, y0, st, [tuple(b) for b in d['blocked']])
    g, x0, y0, st, blocked = _OUT

    def h(x, y):
        i, j = math.floor((x - x0) / st), math.floor((y - y0) / st)
        fx, fy = (x - x0) / st - i, (y - y0) / st - j
        acc = wsum = 0.0
        for di, dj, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
            v = g.get((x0 + (i + di) * st, y0 + (j + dj) * st))
            if v is not None and w > 1e-6:
                acc += v * w; wsum += w
        return acc / wsum if wsum > 0.05 else None
    return h, blocked


def _sat(a, b):
    """Whether two turned boxes (cx, cy, half length, half width, angle) overlap."""
    def corners(o):
        cx, cy, hl, hw, t = o
        c, s_ = math.cos(t), math.sin(t)
        return [(cx + c * u - s_ * v, cy + s_ * u + c * v) for u, v in ((hl, hw), (-hl, hw), (-hl, -hw), (hl, -hw))]
    A, B = corners(a), corners(b)
    for o in (a, b):
        for t in (o[4], o[4] + math.pi / 2):
            ax, ay = math.cos(t), math.sin(t)
            pa = [x * ax + y * ay for x, y in A]; pb = [x * ax + y * ay for x, y in B]
            if max(pa) < min(pb) or max(pb) < min(pa):
                return False
    return True


def outskirts(M, solids, n_full, rnd):
    """Round the outside of the yard's walls (its left side, the back behind the hangars, its right side; not the street): some forty
    old containers dumped there over the years, in rows along the walls, some two high, some knocked askew in a second row, a few
    standing open with rubbish in them; and between them what a yard throws out: heaps of tyres and rims, rusted drums, broken casks,
    split cement bags, bags of rubbish and a bin on its side, old pallets, a planter, buckets, and concrete barriers, some in line to take
    cover behind, some knocked over. Each sits on the ground as the game has it there (ground_out), clear of what the town has standing
    there and of each other (a clash is printed, the thing left out), where the ground does not fall away (the shore behind the right
    back corner)."""
    far = LOD['far']
    I, WD = M['iron'], M['wood']
    gh, blocked = ground_out()
    placed = []

    def under(cx, cy, hl, hw, a):
        """The lowest ground under a footprint (None: off the measured ground, or where it falls away)."""
        c, s_ = math.cos(a), math.sin(a)
        zs = []
        for u in (-hl, 0.0, hl):
            for v in (-hw, 0.0, hw):
                z = gh(cx + c * u - s_ * v, cy + s_ * u + c * v)
                if z is None or z < -1.7:
                    return None
                zs.append(z)
        return min(zs)

    def why_not(o, pad):
        cx, cy, hl, hw, a = o
        fp = K.footprint(cx, cy, hl, hw, a)
        if fp[0] < YX + 0.55 and fp[1] > -0.55 and fp[2] < YY + 0.55 and fp[3] > -1.9:
            return 'the yard'
        c, s_ = math.cos(a), math.sin(a)
        for bx_, by_ in blocked:
            lu, lv = (bx_ + 0.5 - cx) * c + (by_ + 0.5 - cy) * s_, -(bx_ + 0.5 - cx) * s_ + (by_ + 0.5 - cy) * c
            if math.hypot(max(abs(lu) - hl, 0.0), max(abs(lv) - hw, 0.0)) < 1.6:
                return 'the town at ' + str((bx_, by_))
        if under(cx, cy, hl, hw, a) is None:
            return 'no ground'
        g = (cx, cy, hl + pad, hw + pad, a)
        for p in placed:
            if _sat(g, p[:5]):
                return p[5]
        return None

    n_cont = [0]

    def cont(x, y, a, size, mat, doors=(0.0, 0.0), on=None, junk=False, name='container'):
        hl, hw = K.CLEN[size] / 2, K.CW / 2
        if on is None:
            w = why_not((x, y, hl, hw, a), 0.3)
            if w:
                print('CLASH outskirts', name, round(x, 1), round(y, 1), 'with', w)
                return None
            z = under(x, y, hl, hw, a) - 0.06            # (sunk a little into the dirt: it has stood there for years)
        else:
            z = on + K.CH
        fill = None
        if junk and not far:
            def fill(F, L):                              # rubbish at its far end: bags, a tyre, a drum, cartons
                z0 = F(0, 0, 0).z + K.FLOOR + 0.012
                for k, (u, v, nm, lay) in enumerate(((0.62, -0.58, 'trashbag', False), (0.62, 0.08, 'trashbag', False), (1.3, -0.55, 'trashbag', False),
                                                     (0.62, 0.68, 'drum2', False), (1.45, 0.45, 'tyre', True), (2.0, -0.5, 'cardboard', False))):
                    p = F(-L / 2 + u, v, 0)
                    put(M, solids, n_full, nm, p.x, p.y, z0, yaw=a + rnd.uniform(-0.2, 0.2), lay=lay, check=False)
        K.container({'iron': I, 'wood': WD}, x, y, z, a, size, mat, doors, far=far, inside=fill)
        n_cont[0] += 1
        if on is None:
            placed.append((x, y, hl, hw, a, name))
            for wl in K.walls(x, y, a, size, doors):
                solids.append(obb(*wl))
        return z

    def item(name, x, y, yaw=0.0, lay=False, dz=0.0, tilt=None):
        sx, sy, sz = PROPS[name]['size']
        fx, fy = (sx, sz) if lay else (sx, sy)
        o = (x, y, fx / 2, fy / 2, yaw)
        w = why_not(o, 0.05)
        if w:
            return False
        z = under(*o) - 0.02 + dz
        ok = put(M, solids, n_full, name, x, y, z, yaw=yaw, lay=lay, check=True, tries=4, rnd=rnd, tilt=tilt)
        if ok:
            _, px, py = PLACED[-1][:3]
            placed.append((x, y, fx / 2, fy / 2, yaw, name))
        return ok

    def heap(name, cx, cy, n, r, lay_p=0.0):
        """n of a prop strewn round (cx, cy) within r, some on their sides."""
        got = 0
        for k in range(n * 3):
            if got >= n:
                break
            t, d = rnd.uniform(0, 2 * math.pi), r * math.sqrt(rnd.random())
            if item(name, cx + d * math.cos(t), cy + d * math.sin(t), rnd.uniform(0, 2 * math.pi), lay=rnd.random() < lay_p):
                got += 1
        return got

    def tyres(cx, cy, stacks, loose):
        for k in range(stacks):
            x, y = cx + rnd.uniform(-1.2, 1.2), cy + rnd.uniform(-1.2, 1.2)
            if item('tyre', x, y, rnd.uniform(0, 6), lay=True):
                _, ox, oy, oz = PLACED[-1][:4]
                h_ = PROPS['tyre']['size'][1]
                for j in range(1, rnd.randint(2, 4)):
                    put(M, solids, n_full, 'tyre', ox + rnd.uniform(-0.04, 0.04), oy + rnd.uniform(-0.04, 0.04), oz - h_ / 2 + h_ * j * 0.97,
                        yaw=rnd.uniform(0, 6), lay=True, check=False)
        heap('tyre', cx, cy, loose, 2.2, lay_p=0.7)
        heap('rim', cx, cy, 2, 2.0, lay_p=0.8)

    def pallets(x, y, n, a):
        o = (x, y, 0.62, 0.52, a)
        if why_not(o, 0.05):
            return False
        z0 = under(*o) - 0.02
        if not far:
            for j in range(n):
                pallet(WD, x + rnd.uniform(-0.05, 0.05), y + rnd.uniform(-0.04, 0.04), z=z0 + j * 0.144, ang=a + rnd.uniform(-0.08, 0.08))
        solids.append(obb(x, y, 0.64, 0.54, a))
        placed.append((x, y, 0.62, 0.52, a, 'pallets'))
        return True

    def barriers(name, x, y, a, n, knocked=0):
        gz = lambda px, py: (gh(px, py) or 0.0) - 0.03
        o = (x, y, (PROPS[name]['size'][0] + 0.05) * n / 2, PROPS[name]['size'][1] / 2, a)
        w = why_not(o, 0.1)
        if w:
            print('CLASH outskirts barriers', round(x, 1), round(y, 1), 'with', w)
            return
        barrier_row(M, solids, n_full, name, x, y, a, n - knocked, z=gz, check=True, jit=rnd)
        placed.append(o + (name,))
        for k in range(knocked):                         # (one shoved over onto its face beside the row)
            px, py = x + math.cos(a) * (n / 2 + 0.4) * 1.6 + rnd.uniform(-0.3, 0.3), y + math.sin(a) * (n / 2 + 0.4) * 1.6 + rnd.uniform(0.4, 1.0)
            item(name, px, py, a + rnd.uniform(-0.6, 0.6), lay=True)

    PI2 = math.pi / 2
    # ---- the containers: along the left wall (their length along it), a second row knocked askew
    for args in ((-2.05, 9.0, PI2, 40, 'box_r', 'L1'), (-2.05, 21.0, PI2, 20, 'box_g', 'L2', (1.7, 4.3), True), (-2.05, 34.6, PI2, 40, 'box_br', 'L3'),
                 (-7.7, 27.6, 0.35, 20, 'box_y', 'L4'), (-2.05, 50.2, PI2, 40, 'box_w', 'L5'), (-2.05, 63.2, PI2, 20, 'box_r', 'L6'),
                 (-8.0, 58.4, PI2 + 0.55, 20, 'box_b', 'L7'), (-2.05, 77.2, PI2, 40, 'box_g', 'L8'), (-9.2, 44.2, 0.0, 20, 'box_o', 'L9', (1.6, 4.2), True),
                 (-11.8, 70.0, PI2 - 0.08, 40, 'box_br', 'L10'),
                 # behind the back row (their length along the wall), a second and a third row strewn
                 (-6.6, 92.05, 0.0, 40, 'box_r', 'B1'), (22.0, 92.05, 0.0, 40, 'box_b', 'B2'), (33.6, 92.05, 0.0, 20, 'box_g', 'B3', (1.65, 4.3), True),
                 (46.0, 92.05, 0.0, 40, 'box_br', 'B4'), (57.2, 92.05, 0.0, 20, 'box_w', 'B5'), (50.0, 97.7, 0.28, 20, 'box_o', 'B6'),
                 (68.6, 92.05, 0.0, 40, 'box_gr', 'B7'), (82.6, 92.05, 0.0, 40, 'box_b', 'B8'), (93.6, 92.05, 0.0, 20, 'box_y', 'B9', (1.6, 4.35), True),
                 (106.2, 92.05, 0.0, 40, 'box_br', 'B10'), (117.6, 92.05, math.pi, 20, 'box_r', 'B11'), (75.0, 98.4, -0.32, 20, 'box_w', 'B12'),
                 (30.0, 98.9, 0.07, 40, 'box_o', 'B13'), (100.0, 99.2, 0.55, 20, 'box_g', 'B14'),
                 # along the right wall, a second row askew
                 (134.05, 9.0, PI2, 40, 'box_b', 'R1'), (134.05, 21.0, PI2, 20, 'box_o', 'R2', (1.65, 4.3), True), (134.05, 35.2, PI2, 40, 'box_g', 'R3'),
                 (139.7, 25.0, PI2 + 0.42, 20, 'box_w', 'R4'), (134.05, 51.2, PI2, 40, 'box_br', 'R5'), (134.05, 64.2, PI2, 20, 'box_r', 'R6'),
                 (141.0, 58.0, 0.18, 20, 'box_gr', 'R7'), (134.05, 77.6, PI2, 40, 'box_w', 'R8'), (141.6, 70.2, 0.0, 20, 'box_g', 'R9', (1.6, 4.3), True)):
        x, y, a, size, mat, nm = args[:6]
        doors = args[6] if len(args) > 6 else (0.0, 0.0)
        z = cont(x, y, a, size, mat, doors, junk=len(args) > 7, name=nm)
        tops = {'L1': (20, 'box_b', -3.0), 'L3': (40, 'box_o', 0.0), 'B2': (20, 'box_y', -3.0), 'B4': (40, 'box_g', 0.0), 'B10': (40, 'box_g', 0.0),
                'R1': (20, 'box_r', 3.0), 'R5': (40, 'box_y', 0.0), 'B8': (20, 'box_r', 3.05)}
        if z is not None and nm in tops:                 # (some two high: the one on top along the same line)
            ts, tm, off = tops[nm]
            cont(x + math.cos(a) * off, y + math.sin(a) * off, a + rnd.uniform(-0.02, 0.02), ts, tm, on=z, name=nm + ' top')
    # ---- the rubbish between them
    tyres(-5.4, 4.6, 2, 4)
    heap('trashbag', -5.0, 13.8, 4, 1.1)
    heap('drum2', -5.0, 16.4, 3, 1.0, lay_p=0.35)
    heap('cement_bag', -5.6, 40.6, 5, 1.0, lay_p=0.0)
    item('wbarrel', -4.6, 46.6, rnd.uniform(0, 6)); item('barrel_broken', -5.6, 47.8, rnd.uniform(0, 6)); item('bucket', -4.4, 48.6, 1.0, lay=True)
    pallets(-5.6, 55.8, 3, 0.2); pallets(-5.4, 57.6, 1, 1.1)
    heap('cardboard', -5.2, 54.0, 3, 1.0, lay_p=0.4)
    item('trash_can', -4.8, 68.4, 0.6, lay=True); heap('trashbag', -5.4, 69.6, 5, 1.2); item('planter', -5.2, 66.8, PI2 + 0.1)
    tyres(-6.0, 85.6, 1, 3)
    barriers('barrier', -9.6, 1.8, 0.0, 3)                        # (in line by the front corner, to take cover behind)
    barriers('barrier2', -15.6, 52.0, PI2 + 0.1, 3, knocked=1)
    tyres(15.6, 96.8, 2, 4)
    heap('drum2', 38.6, 95.6, 4, 1.2, lay_p=0.3); heap('trashbag', 40.8, 95.0, 3, 0.9)
    heap('cement_bag', 61.0, 96.6, 6, 1.3); pallets(63.4, 96.0, 2, -0.3)
    item('wbarrel', 88.4, 96.2, rnd.uniform(0, 6)); item('wbarrel', 89.2, 96.9, rnd.uniform(0, 6), lay=True)
    item('barrel_broken', 87.4, 97.2, rnd.uniform(0, 6)); item('bucket', 90.2, 95.6, 2.0)
    item('trash_can', 112.0, 96.0, 2.2, lay=True); heap('trashbag', 112.6, 97.2, 5, 1.3); heap('cardboard', 110.4, 96.6, 3, 1.0, lay_p=0.5)
    item('planter', 114.8, 95.4, 0.05)
    barriers('barrier2', 121.6, 97.4, 0.25, 3, knocked=1)
    tyres(-8.4, 100.8, 1, 3); item('drum2', -6.4, 102.2, 0.4, lay=True)
    barriers('barrier', 44.0, 104.0, -0.1, 3)
    barriers('barrier', 138.8, 2.2, 0.0, 3)
    tyres(138.2, 15.2, 2, 4); heap('trashbag', 137.6, 17.4, 2, 0.8)
    heap('drum2', 138.6, 34.6, 3, 1.0, lay_p=0.3); heap('cement_bag', 138.0, 37.4, 3, 0.9)
    pallets(138.2, 46.2, 3, 0.1); item('wbarrel', 138.4, 48.4, rnd.uniform(0, 6)); item('barrel_broken', 139.4, 49.2, rnd.uniform(0, 6))
    item('planter', 137.0, 65.6, PI2); item('trash_can', 138.4, 66.6, 4.0, lay=True); heap('trashbag', 138.6, 64.6, 4, 1.0)
    barriers('barrier2', 138.4, 84.2, PI2 - 0.1, 2, knocked=1); tyres(141.2, 83.0, 1, 2)
    barriers('barrier', 146.6, 44.0, PI2 + 0.05, 3)
    print('OUTSKIRTS containers', n_cont[0], 'things', len(placed))


def build_yard():
    """El Patio: the paving, its paint and track, the walls and gate, the gatehouse, lamps and the clutter of a working yard."""
    rnd = random.Random(181)
    M, _ = mbs('building18')
    M['proxy'] = MB('building18_proxy')
    PLACED.clear(); STAINS.clear(); KEEP.clear(); LANES.clear(); CARS.clear(); LIGHTS.clear(); NOGO.clear()
    W, S, O, WD, G, I, IN, GR, CL = (M[k] for k in KEYS)
    solids = []
    # the ways in kept clear: through the gateway, and out in the yard before every hangar door
    LANES.append((GATE[0] + 0.6, GATE[1] - 0.6, -0.5, 10.0))
    for hid, ((ox, oy), ax, dp) in PLACE.items():
        for i in range(HANGARS[hid]['bays']):
            cu = (i + 0.5) * BW
            xs = [ox + ax[0] * (cu + sg * (DW / 2 - 0.12)) - dp[0] * w for sg in (-1, 1) for w in (0.3, LANE + 1.0)]
            ys = [oy + ax[1] * (cu + sg * (DW / 2 - 0.12)) - dp[1] * w for sg in (-1, 1) for w in (0.3, LANE + 1.0)]
            LANES.append((min(xs), max(xs), min(ys), max(ys)))
    KEEP.extend(LANES)
    # the paving (in one sheet: the hangars stand on it), its skirt
    # the paving: 6 m slabs, each its own tone (four of them), with tarred joints between; none under the hangars (their own floors)
    SL = 6.0
    holes = [hangar_rect(hid, T) for hid in PLACE]
    inside = lambda x, y: any(h[0] - 0.5 < x < h[1] + 0.5 and h[2] - 0.5 < y < h[3] + 0.5 for h in holes)

    def flat(r, z, mat):
        for x0, x1, y0, y1 in cut(r, holes):
            GR.add([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [(0, 1, 2, 3)], mat)
    for i in range(int(YX / SL)):
        for j in range(int(YY / SL)):
            x0, y0 = i * SL, j * SL
            flat((x0, min(YX, x0 + SL), y0, min(YY, y0 + SL)), 0.0, f'pave{random.Random(i * 131 + j * 17).randrange(4)}')
    if not LOD['box']:
        # the joints as years left them: lengths of tar of uneven width, black where it is newer, worn grey where it is old, and gaps
        # where it has gone and the slabs' edges meet bare (no ruled black grid seen from above)
        jr = random.Random(77)

        def joint(along, at, length, vertical):
            t = 0.0
            while t < length:
                l = min(length - t, jr.uniform(0.5, 2.6))
                k = jr.random()
                if k > 0.16:
                    w = jr.uniform(0.012, 0.03)
                    r = (at - w, at + w, t, t + l) if vertical else (t, t + l, at - w, at + w)
                    flat(r, 0.003, 'joint' if k > 0.55 else 'joint_w')
                t += l
        for i in range(1, int(YX / SL)):
            joint('y', i * SL, YY, True)
        for j in range(1, int(YY / SL)):
            joint('x', j * SL, YX, False)
    # paint: bays in front of the back row (as in the photo), lines along the side hangars, the way in
    if not LOD['box']:
        def strip(x0, y0, x1, y1, mat='paint_y'):
            GR.add([(x0, y0, 0.006), (x1, y0, 0.006), (x1, y1, 0.006), (x0, y1, 0.006)], [(0, 1, 2, 3)], mat)
        for hid in ('building13', 'building16', 'building14'):
            (ox, oy), _, _ = PLACE[hid]
            nb = HANGARS[hid]['bays']
            for i in range(nb + 1):
                x = ox + i * BW
                strip(x - 0.06, oy - 9.0, x + 0.06, oy - 0.3)
            strip(ox, oy - 9.06, ox + nb * BW, oy - 8.94)
        for x in (29.0 + 9.0, 103.0 - 9.0):
            strip(x - 0.06, 24.0, x + 0.06, 48.0)
        # (no track across the yard from the gate: the user had the train taken out of the entrance)
        # oil and damp on the paving
        if not LOD['far']:
            # where the cars and lorries stand: before the open doors and in the painted bays, and a few strays
            spots = []
            for hid, ((ox, oy), ax, dp) in PLACE.items():
                for i, k in enumerate(HANGARS[hid]['doors']):
                    u = (i + 0.5) * BW
                    for t in range(2):
                        d = rnd.uniform(2.0, 8.0)
                        spots.append((ox + ax[0] * (u + rnd.uniform(-2, 2)) - dp[0] * d, oy + ax[1] * (u + rnd.uniform(-2, 2)) - dp[1] * d))
            spots += [(3 + rnd.random() * (YX - 6), 3 + rnd.random() * (YY - 6)) for k in range(8)]
            for cx, cy in spots:
                r = rnd.uniform(0.25, 0.9)
                if inside(cx, cy) or not (2 < cx < YX - 2 and 2 < cy < YY - 2):
                    continue
                n = 16
                ph = [rnd.uniform(0, 6.28) for _ in range(3)]
                pts = []
                for i in range(n):
                    a = 2 * math.pi * i / n
                    rr = r * (1 + 0.28 * math.sin(2 * a + ph[0]) + 0.18 * math.sin(3 * a + ph[1]) + 0.1 * math.sin(5 * a + ph[2]))
                    pts.append((cx + rr * math.cos(a) * 1.4, cy + rr * math.sin(a), 0.004))
                GR.add(pts, [tuple(range(n))], 'stain')
    # the walls: the front with the gateway, the sides, the back (behind the back row)
    yard_wall(M, 0, 0, GATE[0] - 0.45, 0, solids=solids)
    yard_wall(M, GATE[1] + 0.45, 0, YX, 0, solids=solids)
    yard_wall(M, YX, 0, YX, YY, solids=solids)
    yard_wall(M, YX, YY, 0, YY, solids=solids)
    yard_wall(M, 0, YY, 0, 0, solids=solids)
    gate(M, GATE[0], GATE[1], solids)
    n_full = len(solids)
    if LOD['box']:
        return M, YX, WALL_H, [tuple(c) + (None,) for c in solids]
    gatehouse(M, GATE[1] + 2.0, 1.6, solids, rnd)
    # flood lights on steel poles all over the yard (the user's lamps: flood_wall), aimed in at it, so the yard is lit at night
    cx, cy = YX / 2, 40.0
    for x, y in ((8.0, 10.0), (40.0, 8.0), (92.0, 8.0), (124.0, 10.0), (45.0, 30.0), (87.0, 30.0), (51.0, 56.0), (89.0, 56.0),
                 (6.0, 54.0), (127.0, 54.0)):
        a = lean_to(cx - x, cy - y)
        flood_pole(M, solids, n_full, x, y, (a - 0.5, a + 0.5))
    flood_pole(M, solids, n_full, YX / 2, 36.0, (0.0, math.pi / 2, math.pi, -math.pi / 2))
    yard_layout(M, solids, n_full, rnd)
    untidy_yard(M, solids, n_full, rnd)
    cover(M, solids, n_full)
    outskirts(M, solids, n_full, random.Random(1907))
    lane_check('building18', M, solids, n_full)
    return M, YX, WALL_H, heights(M, solids, n_full, 7.0)        # (the gatehouse, the lamp posts and the props their own heights)
