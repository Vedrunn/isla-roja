# El Morro's lighthouse for Isla Roja: a tall riveted iron tower in black and white bands, after the user's reference photo.
# Built straight into per-material vertex lists (geo.MB, from ../buildings), no operators, no booleans: change a number, run again.
# Frame: z up, origin on the axis at the top of the plinth (the ground level the game stands it on); the door faces -y.
#   plinth (dressed stone in two steps, a skirt down to -SKIRT so it can sit on a slope) -> riveted base drum (pilaster strips, a plaque
#   over the door, a cornice) -> tapering shaft in seven bands with plate seams, rivets, small framed windows climbing round it and a
#   lightning conductor -> gallery on cyma corbels with an iron railing -> lantern (parapet with a hatch, sixteen panes in three tiers,
#   Fresnel lens on a brass pedestal, the lamp) -> ribbed red dome, ventilator ball and lightning rod.
# The door and the windows are at a man's size, so the tower reads as big as it is (65 m).
import math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'buildings'))
import geo
from geo import MB, Frame, V

LOD = {'far': False}
SKIRT = 12.0
# the main heights and radii (metres)
PLINTH_R, PLINTH_TOP = 8.4, 0.0
BASE_R, BASE0, BASE1 = 6.7, 1.1, 7.6          # the riveted base drum
SHAFT0, SHAFT1 = 8.3, 51.0                    # the banded shaft
R0, R1 = 5.8, 4.35                            # its radius at the bottom and the top
BANDS = 7
GAL = 51.0                                    # the gallery's floor (its top)
GAL_R = 6.6
LAN_R = 3.75                                  # the lantern
PARA1 = 52.9                                  # parapet top / glazing bottom
GLAZE1 = 58.3                                 # glazing top
LENS = 55.5                                   # the lamp's height (the beam comes from here)
TOP = 65.0                                    # lightning rod tip
F0 = Frame((0, 0, 0), (1, 0, 0), (0, 1, 0))
BOX = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]


def R(z):
    """The shaft's outer radius at height z (a gentle curve, wider at the foot)."""
    t = min(1.0, max(0.0, (z - SHAFT0) / (SHAFT1 - SHAFT0)))
    return R1 + (R0 - R1) * (1 - t) ** 1.25


def seg(n):
    return max(8, int(round(n * (0.5 if LOD['far'] else 1.0))))


def ring(mb, r0, r1, z0, z1, mat, n, cap=False):
    geo.lathe(mb, F0, [(r0, z0), (r1, z1)], n, mat, cap=cap)


def torus(mb, r, z, t, mat, n):
    geo.lathe(mb, F0, [(r - t, z - t), (r + t, z - t), (r + t, z + t), (r - t, z + t), (r - t, z - t)], n, mat, cap=False)


def radial(a, r, z, w=0.0):
    """A point at bearing a (radians from +x), radius r, height z, w metres along the tangent."""
    c, s = math.cos(a), math.sin(a)
    return V((c * r - s * w, s * r + c * w, z))


def panel(mb, a, r, z0, z1, hw, depth, mat, r_top=None):
    """A small block standing on the curved wall at bearing a: hw half-width along the tangent, depth outwards; follows the taper."""
    rt = r if r_top is None else r_top
    P = []
    for z, rr in ((z0, r), (z1, rt)):
        for d in (0.0, depth):
            for w in (-hw, hw):
                P.append(radial(a, rr + d, z, w))
    mb.add(P, BOX, mat)


def rivet(mb, a, r, z, mat, s=0.04):
    c = radial(a, r + s * 0.9, z)
    P = [radial(a, r, z - s), radial(a, r, z, s), radial(a, r, z + s), radial(a, r, z, -s), c]
    mb.add(P, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], mat)


def window(mb, glass, a, z, w=0.9, h=1.35, rf=R):
    """A small framed window: sill on two brackets, jambs, head and drip cap, a glazing-bar cross and the glass (lit at night in the game)."""
    r, rt = rf(z), rf(z + h)
    fr = 0.13
    panel(mb, a, r - 0.05, z - 0.24, z, w / 2 + 0.2, 0.26, 'trim')                                  # sill
    for side in (-1, 1):
        panel(mb, a + side * (w / 2) / r, r - 0.05, z - 0.55, z - 0.24, 0.05, 0.2, 'trim')            # sill brackets
        P = []
        for zz, rr in ((z, r), (z + h, rt)):
            for d in (-0.05, 0.16):
                for ww in (side * w / 2, side * (w / 2 + fr)):
                    P.append(radial(a, rr + d, zz, ww))
        mb.add(P, BOX, 'trim')                                                                       # jambs
    panel(mb, a, rt - 0.05, z + h, z + h + fr, w / 2 + fr, 0.2, 'trim')                              # head
    panel(mb, a, rt - 0.05, z + h + fr, z + h + fr + 0.09, w / 2 + fr + 0.07, 0.26, 'trim')          # drip cap
    P = [radial(a, r + 0.04, z, -w / 2), radial(a, r + 0.04, z, w / 2), radial(a, rt + 0.04, z + h, w / 2), radial(a, rt + 0.04, z + h, -w / 2)]
    glass.add(P, [(0, 1, 2, 3)], 'window')
    panel(mb, a, (r + rt) / 2 + 0.04, z, z + h, 0.025, 0.05, 'trim')
    panel(mb, a, rf(z + h / 2) + 0.04, z + h * 0.48, z + h * 0.52, w / 2, 0.05, 'trim')


def build():
    body, stone, iron, glass, lamp = MB('body'), MB('stone'), MB('iron'), MB('glass'), MB('lamp')
    far = LOD['far']
    N = seg(64)

    # ---- the plinth: dressed stone in two steps with a cap moulding, its skirt reaching down the slope
    geo.lathe(stone, F0, [(PLINTH_R + 0.5, -SKIRT), (PLINTH_R + 0.5, -0.4), (PLINTH_R + 0.1, -0.3), (PLINTH_R, -0.2), (PLINTH_R, PLINTH_TOP + 0.5),
                          (PLINTH_R - 0.7, PLINTH_TOP + 0.5), (PLINTH_R - 0.7, BASE0), (0.0, BASE0)], N, 'stone', cap=False)
    geo.lathe(stone, F0, [(PLINTH_R - 0.05, 0.38), (PLINTH_R + 0.08, 0.42), (PLINTH_R + 0.08, 0.52), (PLINTH_R - 0.1, 0.56)], N, 'stone_d', cap=False)
    geo.lathe(stone, F0, [(PLINTH_R - 0.75, BASE0 - 0.12), (PLINTH_R - 0.6, BASE0 - 0.08), (PLINTH_R - 0.6, BASE0 + 0.02), (PLINTH_R - 0.8, BASE0 + 0.06)], N, 'stone_d', cap=False)

    # ---- the base drum: grey riveted plates on a battered foot, pilaster strips, a heavy cornice, the door and its plaque
    geo.lathe(body, F0, [(BASE_R + 0.25, BASE0), (BASE_R + 0.25, BASE0 + 0.4), (BASE_R + 0.08, BASE0 + 0.55), (BASE_R, BASE0 + 0.65),
                         (BASE_R, BASE1 - 0.7), (BASE_R + 0.12, BASE1 - 0.6), (BASE_R + 0.12, BASE1 - 0.45), (BASE_R + 0.35, BASE1 - 0.2),
                         (BASE_R + 0.45, BASE1), (BASE_R + 0.45, BASE1 + 0.15), (R0 + 0.3, BASE1 + 0.3), (R0 + 0.05, SHAFT0 - 0.15), (R0, SHAFT0)], N, 'grey', cap=False)
    ad = -math.pi / 2
    dw, dh = 2.0, 3.3
    npil = 12
    for k in range(npil):
        a = ad + 2 * math.pi * (k + 0.5) / npil
        panel(body, a, BASE_R - 0.01, BASE0 + 0.65, BASE1 - 0.7, 0.22, 0.08, 'grey')                  # pilaster strips
        if not far:
            for z in [BASE0 + 0.85 + i * 0.4 for i in range(16)]:
                if z < BASE1 - 0.8:
                    rivet(body, a + 0.16 / BASE_R, BASE_R + 0.07, z, 'grey')
                    rivet(body, a - 0.16 / BASE_R, BASE_R + 0.07, z, 'grey')
    for z in (BASE0 + 2.4, BASE0 + 4.4):
        torus(body, BASE_R + 0.01, z, 0.05, 'grey', N)
    # the door: frame, panelled leaves, a hood on brackets, a plaque
    for side in (-1, 1):
        panel(body, ad + side * (dw / 2 + 0.13) / BASE_R, BASE_R - 0.05, BASE0 + 0.55, BASE0 + 0.55 + dh, 0.13, 0.22, 'grey')
        panel(body, ad + side * (dw / 2 + 0.25) / BASE_R, BASE_R - 0.05, BASE0 + 0.4 + dh, BASE0 + 0.95 + dh, 0.08, 0.45, 'grey_d')
    panel(body, ad, BASE_R - 0.05, BASE0 + 0.55 + dh, BASE0 + 0.8 + dh, dw / 2 + 0.26, 0.22, 'grey')
    panel(body, ad, BASE_R - 0.05, BASE0 + 0.95 + dh, BASE0 + 1.08 + dh, dw / 2 + 0.45, 0.55, 'grey_d')
    panel(body, ad, BASE_R - 0.02, BASE0 + 0.55, BASE0 + 0.55 + dh, dw / 2, 0.05, 'door')
    for side in (-1, 1):
        for z0, z1 in ((BASE0 + 0.75, BASE0 + 2.0), (BASE0 + 2.2, BASE0 + 3.65)):
            panel(body, ad + side * 0.5 / BASE_R, BASE_R + 0.02, z0, z1, 0.36, 0.04, 'door')
        panel(body, ad + side * 0.12 / BASE_R, BASE_R + 0.04, BASE0 + 1.9, BASE0 + 2.05, 0.04, 0.08, 'brass')   # handles
    panel(body, ad, BASE_R + 0.02, BASE0 + 0.55, BASE0 + 0.55 + dh, 0.015, 0.05, 'door_d')
    panel(body, ad, BASE_R + 0.06, BASE0 + 4.6, BASE0 + 5.4, 0.85, 0.05, 'brass')                       # the bronze plaque
    panel(body, ad, BASE_R + 0.1, BASE0 + 4.72, BASE0 + 5.28, 0.72, 0.02, 'brass_d')
    # two small windows in the drum, either side
    for a in (ad + 1.6, ad - 1.6, ad + math.pi):
        window(body, glass, a, BASE0 + 2.9, 0.8, 1.2, rf=lambda z: BASE_R)
    # steps up to the door
    panel(stone, ad, BASE_R - 0.1, BASE0, BASE0 + 0.55, dw / 2 + 0.45, 0.85, 'stone_d')
    panel(stone, ad, PLINTH_R - 0.72, PLINTH_TOP + 0.45, PLINTH_TOP + 0.8, dw / 2 + 0.6, 0.5, 'stone_d')
    panel(stone, ad, PLINTH_R - 0.05, -0.35, PLINTH_TOP + 0.22, dw / 2 + 0.75, 0.55, 'stone_d')
    # a bollard lamp post either side of the steps
    if not far:
        for side in (-1, 1):
            a = ad + side * 0.36
            c = radial(a, PLINTH_R - 0.35, 0)
            geo.lathe(iron, Frame(c, (1, 0, 0), (0, 1, 0)), [(0.16, 0.5), (0.12, 0.7), (0.06, 0.8), (0.06, 2.2), (0.1, 2.3), (0.0, 2.32)], 10, 'iron', cap=False)
            geo.lathe(lamp, Frame(c, (1, 0, 0), (0, 1, 0)), [(0.0, 2.3)] + [(0.2 * math.sin(math.pi * j / 6), 2.3 + 0.2 * (1 - math.cos(math.pi * j / 6))) for j in range(1, 6)] + [(0.0, 2.7)], 10, 'lens', cap=False)

    # ---- the shaft: seven bands, black at the foot and at the top
    edges = [SHAFT0 + (SHAFT1 - SHAFT0) * i / BANDS for i in range(BANDS + 1)]
    band = lambda z: min(BANDS - 1, max(0, int((z - SHAFT0) / ((SHAFT1 - SHAFT0) / BANDS) + 1e-6)))
    colour = lambda z: 'black' if band(z) % 2 == 0 else 'white'
    for i in range(BANDS):
        z0, z1 = edges[i], edges[i + 1]
        prof = [(R(z0 + (z1 - z0) * t / 6), z0 + (z1 - z0) * t / 6) for t in range(7)]
        geo.lathe(body, F0, prof, N, 'black' if i % 2 == 0 else 'white', cap=False)
    # horizontal plate seams: the band joints and two courses inside each band, each a lapped joint with a rivet row either side
    hs = sorted(set([round(z, 3) for z in edges[1:-1]] + [round(edges[i] + (edges[i + 1] - edges[i]) * f, 3) for i in range(BANDS) for f in (1 / 3, 2 / 3)]))
    for z in hs:
        col, r = colour(z + 0.01), R(z)
        geo.lathe(body, F0, [(r - 0.005, z - 0.08), (r + 0.04, z - 0.06), (r + 0.045, z + 0.0), (r + 0.04, z + 0.06), (r - 0.005, z + 0.08)], N, col, cap=False)
        if not far:
            n = int(2 * math.pi * r / 0.42)
            for k in range(n):
                a = 2 * math.pi * (k + 0.5) / n
                rivet(body, a, R(z - 0.17) + 0.01, z - 0.17, colour(z - 0.17))
                rivet(body, a, R(z + 0.17) + 0.01, z + 0.17, col)
    # vertical seams, staggered from course to course like real plating
    if not far:
        nv = 16
        courses = [SHAFT0] + hs + [SHAFT1]
        for ci in range(len(courses) - 1):
            z0, z1 = courses[ci] + 0.09, courses[ci + 1] - 0.09
            col = colour((z0 + z1) / 2)
            for k in range(nv):
                a = 2 * math.pi * (k + 0.5 * (ci % 2)) / nv
                panel(body, a, R(z0) - 0.005, z0, z1, 0.05, 0.035, col, R(z1) - 0.005)
                n = max(2, int((z1 - z0) / 0.4))
                for j in range(n):
                    z = z0 + 0.2 + (z1 - z0 - 0.4) * j / max(1, n - 1)
                    rivet(body, a + 0.12 / R(z), R(z) + 0.01, z, col)
                    rivet(body, a - 0.12 / R(z), R(z) + 0.01, z, col)
    # small framed windows climbing round the tower with the stair inside
    for i, z in enumerate([11.5, 16.2, 20.9, 25.6, 30.3, 35.0, 39.7, 44.4]):
        a = -math.pi / 2 + 0.8 + 1.45 * i
        window(body, glass, a, z)
        if i % 3 == 1:
            window(body, glass, a + math.pi, z + 0.6)
    # the lightning conductor: a copper strap down the landward side on stand-off clips
    ac = math.pi / 2 + 0.25
    zc = SHAFT0
    while zc < SHAFT1 - 0.5:
        z1 = min(SHAFT1 - 0.4, zc + 2.0)
        panel(iron, ac, R(zc) + 0.12, zc, z1, 0.035, 0.03, 'copper', R(z1) + 0.12)
        if not far:
            panel(iron, ac, R(zc) - 0.01, zc + 0.9, zc + 1.0, 0.03, 0.14, 'iron')
        zc = z1

    # ---- the gallery: a projecting floor on cyma corbels, an iron railing
    geo.lathe(body, F0, [(R1 - 0.02, SHAFT1 - 0.45), (R1 + 0.3, SHAFT1 - 0.4), (R1 + 0.36, SHAFT1 - 0.1), (GAL_R - 0.18, GAL - 0.55),
                         (GAL_R, GAL - 0.52), (GAL_R, GAL - 0.16), (GAL_R + 0.08, GAL - 0.1), (GAL_R + 0.08, GAL), (0.0, GAL)], N, 'grey', cap=False)
    torus(body, GAL_R + 0.02, GAL - 0.34, 0.05, 'grey', N)
    nc = seg(44)
    for k in range(nc):
        a = 2 * math.pi * (k + 0.5) / nc
        F = Frame((0, 0, 0), (math.cos(a), math.sin(a), 0), (-math.sin(a), math.cos(a), 0))
        zb = SHAFT1 - 4.2
        out = [(R(zb) - 0.02, zb), (R(zb) + 0.2, zb + 0.12)]
        for j in range(9):   # a cyma curve out to the gallery's edge
            t = j / 8
            out.append((R1 + 0.2 + (GAL_R - 0.35 - R1 - 0.2) * (1 - math.cos(t * math.pi / 2)), zb + 0.12 + (GAL - 0.52 - (zb + 0.12)) * math.sin(t * math.pi / 2) ** 0.8))
        out += [(GAL_R - 0.35, GAL - 0.52), (R(SHAFT1 - 0.4) - 0.02, GAL - 0.52)]
        geo.prism(body, F, out, -0.11, 0.11, 'grey')
        if not far:
            panel(body, a, R(zb) - 0.01, zb - 0.35, zb, 0.13, 0.22, 'grey')                         # the corbel's drop
    # railing: posts with ball finials, top rail, two lower rails, thin balusters
    RR = GAL_R - 0.14
    npost = seg(40)
    for k in range(npost):
        a = 2 * math.pi * k / npost
        panel(iron, a, RR - 0.04, GAL, GAL + 1.2, 0.04, 0.08, 'iron')
        if not far:
            c = radial(a, RR, 0)
            geo.lathe(iron, Frame(c, (1, 0, 0), (0, 1, 0)), [(0.0, GAL + 1.2)] + [(0.07 * math.sin(math.pi * j / 4), GAL + 1.2 + 0.07 * (1 - math.cos(math.pi * j / 4))) for j in range(1, 4)] + [(0.0, GAL + 1.34)], 6, 'iron', cap=False)
            for j in range(1, 6):
                aa = a + (2 * math.pi / npost) * j / 6
                panel(iron, aa, RR - 0.012, GAL + 0.1, GAL + 1.1, 0.012, 0.024, 'iron')
    for z, t in ((GAL + 1.15, 0.05), (GAL + 0.62, 0.025), (GAL + 0.12, 0.025)):
        torus(iron, RR, z, t, 'iron', N)

    # ---- the lantern: the parapet in white plates, a glazed cage with its framing, the lens and lamp, the red dome
    geo.lathe(body, F0, [(LAN_R + 0.14, GAL), (LAN_R + 0.14, GAL + 0.14), (LAN_R, GAL + 0.24), (LAN_R, PARA1 - 0.18),
                         (LAN_R + 0.17, PARA1 - 0.1), (LAN_R + 0.17, PARA1), (LAN_R - 0.05, PARA1)], N, 'white', cap=False)
    if not far:
        for k in range(16):
            a = 2 * math.pi * (k + 0.5) / 16
            panel(body, a, LAN_R - 0.005, GAL + 0.3, PARA1 - 0.24, 0.04, 0.03, 'white')
            for z in (GAL + 0.5, GAL + 1.0, GAL + 1.5):
                rivet(body, a + 0.06, LAN_R + 0.02, z, 'white')
                rivet(body, a - 0.06, LAN_R + 0.02, z, 'white')
    panel(body, -math.pi / 2, LAN_R - 0.02, GAL + 0.3, PARA1 - 0.3, 0.38, 0.06, 'grey_d')            # a hatch onto the gallery
    nm = 16
    gr = LAN_R - 0.14
    geo.lathe(glass, F0, [(gr, PARA1), (gr, GLAZE1)], nm, 'lantern_glass', cap=False)
    for k in range(nm):
        a = 2 * math.pi * k / nm
        panel(iron, a, gr - 0.08, PARA1, GLAZE1, 0.06, 0.16, 'frame')
    for z in (PARA1 + 0.03, PARA1 + (GLAZE1 - PARA1) / 3, PARA1 + 2 * (GLAZE1 - PARA1) / 3, GLAZE1 - 0.08):
        torus(iron, gr, z, 0.06, 'frame', nm)
    # the floor inside, the lens pedestal and the Fresnel lens (bands of prisms round a bright lamp)
    geo.lathe(body, F0, [(gr - 0.05, PARA1 - 0.02), (0.0, PARA1 - 0.02)], nm, 'grey_d', cap=False)
    LR, LH = 1.15, 1.45
    geo.lathe(iron, F0, [(0.9, PARA1), (0.65, PARA1 + 0.3), (0.42, PARA1 + 0.38), (0.42, LENS - LH - 0.25), (1.0, LENS - LH - 0.12), (1.0, LENS - LH), (0.0, LENS - LH)],
              seg(20), 'brass', cap=False)
    lens = [(0.0, LENS - LH)]
    nb = 12
    for j in range(nb + 1):
        z = LENS - LH + 2 * LH * j / nb
        bulge = math.sin(math.pi * j / nb)
        lens += [(LR * 0.9 + 0.15 * bulge, z), (LR + 0.18 * bulge, z + LH / nb)] if j < nb else [(LR * 0.9, z)]
    lens.append((0.0, LENS + LH))
    geo.lathe(lamp, F0, lens, seg(24), 'lens', cap=False)
    if not far:
        for k in range(8):   # the lens's brass frame
            panel(iron, 2 * math.pi * k / 8, LR + 0.18, LENS - LH, LENS + LH, 0.025, 0.04, 'brass')
    geo.lathe(iron, F0, [(LR + 0.05, LENS + LH), (LR + 0.05, LENS + LH + 0.12), (0.45, LENS + LH + 0.45), (0.0, LENS + LH + 0.5)], seg(20), 'brass', cap=False)
    geo.lathe(lamp, F0, [(0.0, LENS - 0.4)] + [(0.4 * math.sin(math.pi * j / 8), LENS - 0.4 + 0.8 * (1 - math.cos(math.pi * j / 8)) / 2) for j in range(1, 8)] + [(0.0, LENS + 0.4)],
              seg(14), 'lamp', cap=False)
    # the cornice over the glazing, the ribbed red dome, the ventilator and the rod
    geo.lathe(iron, F0, [(gr - 0.12, GLAZE1), (LAN_R + 0.22, GLAZE1), (LAN_R + 0.3, GLAZE1 + 0.14), (LAN_R + 0.3, GLAZE1 + 0.36), (LAN_R + 0.06, GLAZE1 + 0.42)], N, 'frame', cap=False)
    dome = []
    for j in range(13):
        t = j / 12
        dome.append(((LAN_R + 0.18) * math.cos(t * math.pi / 2) ** 0.85, GLAZE1 + 0.42 + 3.0 * math.sin(t * math.pi / 2)))
    dome[-1] = (0.0, dome[-1][1])
    geo.lathe(body, F0, dome, N, 'red', cap=False)
    if not far:
        for k in range(20):
            a = 2 * math.pi * k / 20
            for j in range(11):
                (r0_, z0_), (r1_, z1_) = dome[j], dome[j + 1]
                panel(body, a, r0_ - 0.01, z0_, z1_, 0.045, 0.06, 'red_d', r1_ - 0.01)
        for k in range(8):   # the vents round the dome's foot
            panel(body, 2 * math.pi * (k + 0.5) / 8, LAN_R + 0.12, GLAZE1 + 0.5, GLAZE1 + 0.85, 0.22, 0.12, 'red_d')
    ztop = dome[-1][1]
    geo.lathe(body, F0, [(0.0, ztop - 0.12), (0.38, ztop), (0.38, ztop + 0.18), (0.15, ztop + 0.3)], seg(16), 'red_d', cap=False)
    ball = [(0.0, ztop + 0.25)] + [(0.6 * math.sin(math.pi * j / 12), ztop + 0.25 + 0.6 * (1 - math.cos(math.pi * j / 12))) for j in range(1, 12)] + [(0.0, ztop + 1.45)]
    geo.lathe(body, F0, ball, seg(18), 'red_d', cap=False)
    geo.lathe(iron, F0, [(0.08, ztop + 1.4), (0.03, TOP), (0.0, TOP)], 8, 'iron', cap=False)
    if not far:   # the wind vane
        panel(iron, 0.0, -0.6, TOP - 1.4, TOP - 1.32, 0.015, 1.2, 'iron')
        panel(iron, 0.0, 0.45, TOP - 1.55, TOP - 1.17, 0.012, 0.3, 'iron')

    return {'body': body, 'stone': stone, 'iron': iron, 'glass': glass, 'lamp': lamp}
