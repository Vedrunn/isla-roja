# Building 24: the Banco Nacional de Cuba, Sucursal Obispo. A neoclassical bank of before the revolution, nationalised with all the others
# in October 1960: pale limestone, a portico of four giant Ionic columns under a pediment with the arms of the republic, tall barred
# windows, rusticated wings, a balustrade, the flag, a red banner for the harvest of the ten million. One walks into the banking hall
# (marble floor, teller counter with its brass grilles), and behind the counter: the manager's office, the vault behind its steel door,
# the guards' room with a back door to the alley. The vault's door and its wheel are models of their own (door()): the game moves them.
# What is taken out of the vault (sacks, bundles, drawers, the bag) is built in the game (src/bankprops.js, src/bagmesh.js).
# Frame as building19.py: x along the front from its left end, the front of the lot on y = 0 facing -y, the lot back to y = LB, z up from
# the floor. build() returns the mesh builders by material family, the length, the height for the weathering and the solids.
import math, random
from geo import V, MB, Frame, box, prism, lathe, arch_outline, ring, offset_outline
import parts as P
import hangar13 as H
from hangar13 import bx, obox, beam3, cyl, face, reveal
import building19 as S19
from building19 import text, tiles, flag, arms, star, chair, telephone, typewriter, frame_on_wall

ID, NAME = 'building24', 'Banco Nacional de Cuba'
LA, LB = 26.0, 20.0                     # the lot: the bank and the alley beside it
W, T = 22.0, 0.6                        # the building's width, its walls' thickness
PY = 2.0                                # the front wall: the portico stands before it, on the lot
CEIL, FLOOR2, ROOF = 5.6, 6.0, 10.6
COLS, CY, CR, COLTOP = (5.6, 8.8, 13.2, 16.4), 0.75, 0.44, 8.4     # the columns: their x, their y, their radius, their top
PX0, PX1 = 4.8, 17.2                    # the portico, from to
DX0, DX1, DZ = 9.6, 12.4, 4.0           # the front door
CY0, CY1 = 11.0, 11.7                   # the teller counter, from the hall to the tellers
GATE0, GATE1 = 17.6, 19.2               # the way past it
BK = 13.8                               # the wall behind the tellers (to BK + 0.2)
OX1, VX0, VX1, GX0r = 7.6, 8.0, 14.6, 15.0     # the office's right wall, the vault from to, the guards' room from
VD0, VD1, VDZ = 10.1, 11.9, 2.55        # the vault's doorway
SD0, SD1 = 16.0, 17.3                   # the back door to the alley (in the right wall, along y)
YG0, YG1 = 22.8, 25.2                   # the alley's gate on the street
WALL_H = 3.0
HEIGHT = 14.0
LOD = H.LOD
LIGHTS, CARS, INDOOR = [], [], []

# ---- what the game reads (export24.py writes it into bankmodels.js): all [x, y, ...] in this frame
GUARDS = [(8.6, 3.6, 0, -1), (19.9, 9.6, -0.8, -0.6)]                 # where a guard stands, the way he looks
NIGHT_GUARD = [(18.4, 16.6, -1, 0)]
TELLERS = [(3.6, 12.5, 0, -1), (9.0, 12.5, 0, -1), (14.4, 12.5, 0, -1)]
MANAGER = (5.8, 17.6, 0, -1)
CLIENTS = [(3.6, 10.1, 0, 1), (3.6, 8.7, 0, 1), (9.0, 10.1, 0, 1), (14.4, 10.1, 0, 1), (19.2, 4.6, -1, 0), (2.0, 5.6, 1, 0)]
DESK = (4.1, 18.0)                      # where one stands to search the manager's desk (behind it, at the drawers)
WHEEL = (11.1, 12.95)                    # where one stands to open the vault
HINGE = (VD0, BK - 0.02)                # the vault door's hinge; it swings out towards the hall
DOOR_W = VD1 - VD0
DIAL = (0.27, 1.38)                     # the combination dial on the door: along it from the hinge, up
BOLT_Z = (0.45, 1.23, 2.08)             # the heights of the three bolt bars
SACKS = [(9.0, 18.55), (10.2, 18.7), (12.3, 18.7), (13.6, 18.5)]     # the payroll: x, y of each sack
STACKS = [(8.4, 15.3), (8.4, 16.5), (8.4, 17.7)]                  # bundles of notes on the table along the left wall
BOXES = [(13.95, 15.3), (13.95, 16.5), (13.95, 17.5)]                # the deposit boxes along the right wall: where one stands
RESTRICTED = [(T, W - T, CY0, LB - T)]  # staff only
# the moving furniture (the game's own, src/bankprops.js): the vault's cash drawers, the manager's top drawer
CAB_D, DRAWER_W, DRAWER_H, DRAWER_Z = 0.46, 0.56, 0.2, 0.9   # the cabinet's depth; a drawer's width, height, middle
DESK_DRAWER = (4.98, 17.45, 0.63, 0.5, 0.16)                  # its middle x, its face y, middle z, width, height; it slides towards +y
ALLEY_BAG = (24.55, 9.6)                                      # where the money bag waits, left by a friend
INSIDE = (0, W, PY, LB)
# what is over the rooms [x0, x1, y0, y1, from, to]
AIR = [(0, W, PY, LB, CEIL, ROOF + 0.6), (PX0, PX1, 0, PY, COLTOP, COLTOP + 1.4)]
# the ways one can see out of the rooms [x0, y0, x1, y1, from, to]: the windows and doors, on the outer walls' inner faces (bank.js draws
# from inside only what shows through one of them)
OPENINGS = ([(c - w / 2, PY + T, c + w / 2, PY + T, 1.3, 3.9) for c, w in ((1.45, 1.3), (3.55, 1.3), (7.2, 1.1), (14.8, 1.1), (18.45, 1.3), (20.55, 1.3))]
            + [(DX0, PY + T, DX1, PY + T, 0.0, DZ)]
            + [(T, y - 0.5, T, y + 0.5, 2.4, 3.9) for y in (4.6, 8.0, 12.6, 16.8)]
            + [(W - T, y - 0.5, W - T, y + 0.5, 2.4, 3.9) for y in (4.6, 8.0, 12.6)]
            + [(W - T, SD0, W - T, SD1, 0.0, 2.55)])

FT = Frame((0, PY, 0), (1, 0, 0), (0, -1, 0))                  # outer faces: front, left, right, back
FL = Frame((0, LB, 0), (0, -1, 0), (-1, 0, 0))
FR = Frame((W, PY, 0), (0, 1, 0), (1, 0, 0))
FB = Frame((W, LB, 0), (-1, 0, 0), (0, 1, 0))
IT = Frame((0, PY + T, 0), (1, 0, 0), (0, 1, 0))               # and inner
IL = Frame((T, LB, 0), (0, -1, 0), (1, 0, 0))
IR = Frame((W - T, PY, 0), (0, 1, 0), (-1, 0, 0))
IB = Frame((W, LB - T, 0), (-1, 0, 0), (0, -1, 0))
FLAT = Frame((0, 0, 0), (1, 0, 0), (0, 0, 1), (0, 1, 0))       # a floor: (u, v) = (x, y)


def sign(mb, F, cu, z, s, cap, mat, width=None, depth=0.008):
    if not LOD['far']:
        text(mb, F, cu, z, s, cap, mat, width=width, depth=depth)


# ------------------------------------------------------------------ the front's orders
def column(M, x, y, h=COLTOP, r=CR):
    """A giant Ionic column: square plinth, torus, a fluted shaft with its swelling, the two scrolls, the abacus."""
    st = M['walls'] if LOD['box'] else M['stone']
    F = Frame((x, y, 0), (1, 0, 0), (0, 1, 0))
    if LOD['box']:
        lathe(st, F, [(r, 0), (r * 0.85, h)], 8, 'ash', cap=False)
        return
    bx(st, x - r - 0.14, x + r + 0.14, y - r - 0.14, y + r + 0.14, 0, 0.3, 'trim')
    lathe(st, F, [(r + 0.1, 0.3), (r + 0.13, 0.4), (r + 0.06, 0.5), (r + 0.02, 0.52), (r + 0.07, 0.6), (r, 0.66)], 12 if LOD['far'] else 24, 'trim', cap=False)
    zs, rs = (0.66, 2.0, 3.6, 5.4, 6.9, h - 0.62), (r, r * 1.0, r * 0.975, r * 0.93, r * 0.875, r * 0.83)
    n = 10 if LOD['far'] else 48                     # (48: an arris and a flute by turns, 24 flutes)
    pts = []
    for z, q in zip(zs, rs):
        for k in range(n):
            a = 2 * math.pi * k / n
            d = q * (0.93 if k % 2 and not LOD['far'] else 1.0)
            pts.append(F(d * math.cos(a), d * math.sin(a), z))
    st.add(pts, [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(zs) - 1) for k in range(n)], 'ash')
    q = rs[-1]
    lathe(st, F, [(q, h - 0.62), (q + 0.05, h - 0.56), (q, h - 0.5), (q, h - 0.42), (q + 0.1, h - 0.3)], 12 if LOD['far'] else 24, 'trim', cap=False)
    for sg in (-1, 1):                               # the scrolls, seen from the front
        cx = x + sg * (q + 0.06)
        cyl(st, (cx, h - 0.33), 0.17, y - r, y + r, 'trim', 8 if LOD['far'] else 14, axis='y')
        if not LOD['far']:
            cyl(st, (cx, h - 0.33), 0.06, y - r - 0.03, y + r + 0.03, 'ash', 10, axis='y')
    bx(st, x - q - 0.1, x + q + 0.1, y - r, y + r, h - 0.3, h - 0.14, 'trim')
    bx(st, x - r - 0.16, x + r + 0.16, y - r - 0.16, y + r + 0.16, h - 0.14, h, 'trim')


def pilaster(M, F, u, z0, z1, wd=0.62, proj=0.12):
    """A flat fluted pilaster on a wall's face: base, shaft, a plain moulded capital."""
    st = M['walls'] if LOD['box'] else M['stone']
    box(st, F, u - wd / 2, u + wd / 2, 0, proj, z0 + 0.4, z1 - 0.4, 'ash')
    if LOD['box']:
        return
    box(st, F, u - wd / 2 - 0.08, u + wd / 2 + 0.08, 0, proj + 0.07, z0, z0 + 0.25, 'trim')
    box(st, F, u - wd / 2 - 0.04, u + wd / 2 + 0.04, 0, proj + 0.04, z0 + 0.25, z0 + 0.4, 'trim')
    box(st, F, u - wd / 2 - 0.04, u + wd / 2 + 0.04, 0, proj + 0.05, z1 - 0.4, z1 - 0.2, 'trim')
    box(st, F, u - wd / 2 - 0.1, u + wd / 2 + 0.1, 0, proj + 0.1, z1 - 0.2, z1, 'trim')
    if not LOD['far']:
        for k in range(4):
            a = u - wd / 2 + wd * (k + 0.5) / 4
            box(st, F, a - 0.035, a + 0.035, proj, proj + 0.025, z0 + 0.55, z1 - 0.55, 'trim')


def rustic(mb, F, u0, u1, z0, z1, course=0.5, joint=0.07, out=0.07):
    """Rusticated masonry: proud courses with deep joints between them."""
    if LOD['box'] or u1 - u0 < 0.05:
        return
    z = z0
    while z < z1 - 0.1:
        box(mb, F, u0, u1, 0, out, z + joint / 2, min(z1, z + course) - joint / 2, 'ash')
        z += course


def cornice(mb, F, u0, u1, z, out=0.3, dentils=True):
    box(mb, F, u0, u1, 0, out * 0.45, z, z + 0.14, 'trim')
    box(mb, F, u0 - out * 0.3, u1 + out * 0.3, 0, out, z + 0.26, z + 0.42, 'trim')
    box(mb, F, u0, u1, 0, out * 0.6, z + 0.14, z + 0.26, 'trim')
    if dentils and not LOD['far']:
        n = int((u1 - u0) / 0.26)
        for i in range(n):
            a = u0 + (i + 0.5) * (u1 - u0) / n
            box(mb, F, a - 0.065, a + 0.065, out * 0.45, out * 0.82, z + 0.13, z + 0.26, 'trim')


def balustrade(M, F, u0, u1, z, w=0.05, h=0.95, plain=False):
    st = M['walls'] if LOD['box'] else M['stone']
    if LOD['box']:
        box(st, F, u0, u1, w - 0.25, w, z, z + h, 'ash')
        return
    box(st, F, u0, u1, w - 0.3, w + 0.02, z, z + 0.14, 'trim')
    box(st, F, u0, u1, w - 0.32, w + 0.04, z + h - 0.14, z + h, 'trim')
    n = max(1, int(round((u1 - u0) / 2.6)))
    for i in range(n + 1):                           # the dies
        a = u0 + i * (u1 - u0) / n
        box(st, F, max(u0, a - 0.17), min(u1, a + 0.17), w - 0.3, w + 0.02, z + 0.14, z + h - 0.14, 'ash')
    if LOD['far'] or plain:
        box(st, F, u0, u1, w - 0.18, w - 0.1, z + 0.14, z + h - 0.14, 'ash')
        return
    m = int((u1 - u0) / 0.34)
    for i in range(m):
        a = u0 + (i + 0.5) * (u1 - u0) / m
        L = Frame(F(a, w - 0.14, z + 0.14), F.X, F.N)
        k = (h - 0.28) / 0.67
        lathe(st, L, [(0.06, 0), (0.11, 0.19 * k), (0.035, 0.52 * k), (0.065, 0.67 * k)], 6, 'trim', cap=False)


def lamp_iron(M, F, u, z, out=0.4):
    """A bronze lantern by the door."""
    if LOD['box']:
        return
    c = F(u, out, z)
    beam3(M['iron'], F(u, 0, z + 0.42), F(u, out, z + 0.42), 0.035, 0.035, 'bronze')
    beam3(M['iron'], F(u, 0, z + 0.08), F(u, out * 0.8, z + 0.42), 0.025, 0.025, 'bronze')
    box(M['iron'], F, u - 0.07, u + 0.07, 0, 0.03, z - 0.05, z + 0.55, 'bronze')
    L = Frame(c, F.X, F.N)
    lathe(M['glass'], L, [(0.0, -0.22), (0.1, -0.22), (0.17, 0.16), (0.0, 0.16)], 6, 'lampglass', cap=False)
    lathe(M['iron'], L, [(0.22, 0.16), (0.19, 0.2), (0.07, 0.34), (0.02, 0.45)], 6, 'bronze')
    lathe(M['iron'], L, [(0.03, -0.3), (0.11, -0.22)], 6, 'bronze')
    LIGHTS.append((round(c.x, 2), round(c.y, 2), round(z, 2)))


def hang(M, x, y, z=4.3, top=CEIL):
    """A hanging globe in a bronze ring."""
    INDOOR.append((x, y, z)); LIGHTS.append((x, y, z))
    if LOD['box']:
        return
    beam3(M['iron'], (x, y, top), (x, y, z + 0.24), 0.02, 0.02, 'bronze')
    F = Frame((x, y, z), (1, 0, 0), (0, 1, 0))
    lathe(M['glass'], F, [(0.0, -0.22), (0.14, -0.19), (0.23, -0.06), (0.22, 0.08), (0.12, 0.18), (0.09, 0.23)], 12, 'lampglass')
    lathe(M['iron'], F, [(0.24, -0.03), (0.26, 0.0), (0.24, 0.03)], 14, 'bronze', cap=False)
    lathe(M['iron'], F, [(0.1, 0.21), (0.09, 0.3), (0.03, 0.34)], 10, 'bronze')


def fan(M, x, y, a0):
    if LOD['far']:
        return
    I, WD = M['iron'], M['wood']
    cyl(I, (x, y), 0.022, 4.45, CEIL, 'bronze', 6)
    cyl(I, (x, y), 0.15, 4.3, 4.5, 'bronze', 12)
    for k in range(4):
        a = a0 + math.pi / 2 * k
        ca, sa = math.cos(a), math.sin(a)
        beam3(I, (x + ca * 0.12, y + sa * 0.12, 4.4), (x + ca * 0.36, y + sa * 0.36, 4.4), 0.035, 0.012, 'iron')
        beam3(WD, (x + ca * 0.32, y + sa * 0.32, 4.4), (x + ca * 1.1, y + sa * 1.1, 4.4), 0.17, 0.012, 'door')


def clock(M, F, u, z, r=0.34, hour=10, minute=10):
    if LOD['far']:
        lathe(M['iron'], Frame(F(u, 0, z), F.X, F.Z, F.N), [(r, 0), (r, 0.08)], 12, 'enamel_w')
        return
    I = M['iron']
    lathe(M['wood'], Frame(F(u, 0, z), F.X, F.Z, F.N), [(r + 0.06, 0), (r + 0.06, 0.07), (r, 0.1), (r - 0.005, 0.06)], 24, 'door', cap=False)
    lathe(I, Frame(F(u, 0.05, z), F.X, F.Z, F.N), [(r - 0.002, 0), (r - 0.002, 0.03)], 24, 'enamel_w')
    C = F.sub(u, 0.082, z)
    for k in range(12):
        a = math.pi * k / 6
        P.bar(I, C, (r * 0.62 * math.sin(a), r * 0.62 * math.cos(a)), (r * 0.78 * math.sin(a), r * 0.78 * math.cos(a)), 0.015, 0, 0.002, 'paint_k')
    for ang, ln, wd in ((2 * math.pi * (hour % 12 + minute / 60) / 12, r * 0.45, 0.022), (2 * math.pi * minute / 60, r * 0.68, 0.014)):
        P.bar(I, C, (0, 0), (ln * math.sin(ang), ln * math.cos(ang)), wd, 0, 0.005, 'paint_k')


# ------------------------------------------------------------------ the outside
def skirt(M):
    G = M['walls']
    for F, L in ((Frame((0, 0, 0), (1, 0, 0), (0, -1, 0)), LA), (Frame((0, LB, 0), (0, -1, 0), (-1, 0, 0)), LB), (Frame((LA, 0, 0), (0, 1, 0), (1, 0, 0)), LB), (Frame((LA, LB, 0), (-1, 0, 0), (0, 1, 0)), LA)):
        P.quad(G, F, 0, L, -6.0, 0.0, 'plinth', w=-0.01)


def front(M, rnd):
    WL, ST, I, CL = M['walls'], M['stone'], M['iron'], M['cloth']
    low = lambda c, w=1.3: arch_outline(c - w / 2, c + w / 2, 1.3, 3.9, 'round', n=12)
    high = lambda c, w=1.15: arch_outline(c - w / 2, c + w / 2, 6.8, 9.0, 'flat')
    door = arch_outline(DX0, DX1, 0.0, DZ, 'flat')
    lows = [low(c) for c in (1.45, 3.55, 18.45, 20.55)] + [low(c, 1.1) for c in (7.2, 14.8)]
    highs = [high(c) for c in (1.45, 3.55, 7.2, 11.0, 14.8, 18.45, 20.55)]
    face(WL, FT, 0, W, 0, FLOOR2, 'ash', lows + [door])
    face(WL, FT, 0, W, FLOOR2, ROOF, 'ash', highs)
    for ol in lows:
        S19.window(M, FT, ol, rnd)
    for ol in highs:
        S19.window(M, FT, ol, rnd, lit=True)
    reveal(WL, FT, door, T, 'ash_rv')
    # the door's frame, its cornice hood, the grille of the transom, the bronze leaves folded back into the hall
    for a, b in ((DX0 - 0.3, DX0), (DX1, DX1 + 0.3)):
        box(ST, FT, a, b, 0, 0.14, 0, DZ + 0.1, 'trim')
    box(ST, FT, DX0 - 0.3, DX1 + 0.3, 0, 0.14, DZ, DZ + 0.34, 'trim')
    cornice(ST, FT, DX0 - 0.35, DX1 + 0.35, DZ + 0.34, out=0.34)
    if not LOD['box']:
        for k in range(1, 12):
            u = DX0 + (DX1 - DX0) * k / 12
            box(I, FT, u - 0.014, u + 0.014, -0.3, -0.27, 3.15, DZ, 'bronze')
        box(I, FT, DX0, DX1, -0.34, -0.23, 3.02, 3.16, 'bronze')
        for x, sg in ((DX0 + 0.02, 1), (DX1 - 0.09, -1)):
            F = Frame((x, PY + T, 0), (0, 1, 0), (1, 0, 0))
            box(I, F, 0.0, 1.36, 0, 0.07, 0.02, 3.0, 'bronze')
            if not LOD['far']:
                for za, zb in ((0.2, 1.0), (1.2, 2.0), (2.2, 2.85)):
                    for w0, w1 in ((-0.02, 0.0), (0.07, 0.09)):
                        box(I, F, 0.14, 1.22, w0, w1, za, zb, 'bronze')
                for w0, w1 in ((-0.06, -0.02), (0.09, 0.13)):
                    box(I, F, 1.12, 1.18, w0, w1, 0.95, 1.35, 'brass')
    # the wings: rustication between the windows, pilasters at the ends, the cornices
    for a, b in ((0.0, 0.8), (2.1, 2.9), (4.2, PX0), (PX1, 17.8), (19.1, 19.9), (21.2, W)):
        rustic(ST, FT, a, b, 0.2, FLOOR2 - 0.2)
    for a, b in ((0.8, 2.1), (2.9, 4.2), (17.8, 19.1), (19.9, 21.2)):
        rustic(ST, FT, a, b, 0.2, 1.1)
    for u in (0.42, PX0 - 0.15, PX1 + 0.15, W - 0.42):
        pilaster(M, FT, u, FLOOR2 + 0.42, ROOF - 0.4, wd=0.55)
    cornice(ST, FT, 0, PX0, FLOOR2, out=0.3)
    cornice(ST, FT, PX1, W, FLOOR2, out=0.3)
    cornice(ST, FT, 0, W, ROOF - 0.42, out=0.4)
    balustrade(M, FT, 0.0, PX0 - 0.2, ROOF)
    balustrade(M, FT, PX1 + 0.2, W, ROOF)
    # ---- the portico: the columns, the entablature with the bank's name, the pediment with the arms
    for x in COLS:
        column(M, x, CY)
    for x in COLS:
        pilaster(M, FT, x, 0, COLTOP, wd=0.6, proj=0.14)
    top = M['walls'] if LOD['box'] else ST
    bx(top, PX0, PX1, 0.18, PY, COLTOP, COLTOP + 0.32, 'trim')
    bx(top, PX0 + 0.08, PX1 - 0.08, 0.26, PY, COLTOP + 0.32, COLTOP + 1.02, 'ash')
    FE = Frame((0, 0.26, 0), (1, 0, 0), (0, -1, 0))
    cornice(top, FE, PX0, PX1, COLTOP + 1.02, out=0.36)
    text(I, FE, 11.0, COLTOP + 0.5, 'BANCO NACIONAL DE CUBA', 0.42, 'sign_k', width=10.6, depth=0.03) if not LOD['box'] else None
    zp, rise = COLTOP + 1.44, 1.9
    tri = [(PX0 - 0.1, zp), (PX1 + 0.1, zp), (11.0, zp + rise)]
    prism(top, Frame((0, 0.4, 0), (1, 0, 0), (0, -1, 0)), tri, -1.6, 0.0, 'ash')
    FP = Frame((0, 0.4, 0), (1, 0, 0), (0, -1, 0))
    for a, b in ((tri[0], tri[2]), (tri[2], tri[1])):
        prism(top, FP, [(a[0], a[1]), (b[0], b[1]), (b[0], b[1] + 0.22), (a[0], a[1] + 0.22)], -1.7, 0.24, 'trim')
    box(top, FP, PX0 - 0.2, PX1 + 0.2, -1.7, 0.24, zp - 0.02, zp + 0.1, 'trim')
    if not LOD['box']:
        arms(M, FP, 11.0, zp + 0.74, 0.46)
    # the clock over the door, the branch's name under it
    clock(M, FT, 11.0, 5.62, r=0.36)
    sign(I, FT, 11.0, 4.78, 'SUCURSAL HABANA', 0.2, 'sign_k', width=2.6)
    # a brass plate by the door, the year's poster, the red banner of the harvest, lanterns, the flag
    if not LOD['box']:
        box(I, FT, 8.25, 9.15, 0, 0.03, 1.4, 2.0, 'brass')
        sign(I, FT.sub(0, 0.03, 0), 8.7, 1.76, 'BANCO NACIONAL', 0.075, 'sign_k', width=0.76)
        sign(I, FT.sub(0, 0.03, 0), 8.7, 1.6, 'HORARIO 8 - 6', 0.065, 'sign_k', width=0.6)
        box(I, FT, 12.85, 13.75, 0, 0.012, 1.3, 2.6, 'poster_y')
        for z, s, c in ((2.3, 'PATRIA', 0.17), (2.02, 'O MUERTE', 0.13), (1.66, 'VENCEREMOS', 0.085)):
            sign(I, FT.sub(0, 0.012, 0), 13.3, z, s, c, 'paint_k', width=0.78)
    for u0, u1, a, b in ((0.95, 4.05, '¡LOS DIEZ MILLONES', 'VAN!'), (17.95, 21.05, '¡A CUMPLIR', 'LA ZAFRA!')):
        box(CL, FT, u0, u1, 0.1, 0.13, 4.95, 5.92, 'banner_r')
        if not LOD['box']:
            sign(I, FT.sub(0, 0.13, 0), (u0 + u1) / 2, 5.52, a, 0.25, 'enamel_w', width=u1 - u0 - 0.3)
            sign(I, FT.sub(0, 0.13, 0), (u0 + u1) / 2, 5.1, b, 0.3, 'enamel_w', width=u1 - u0 - 0.8)
    for u in (DX0 - 0.55, DX1 + 0.55):
        lamp_iron(M, FT, u, 3.0)
    if not LOD['box']:
        F = Frame((11.0, 0.9, 0), (1, 0, 0), (0, 1, 0))
        z = zp + rise + 0.2
        lathe(I, F, [(0.06, z - 0.2), (0.035, z + 3.6)], 6, 'enamel_w')
        lathe(I, F, [(0.0, z + 3.56), (0.09, z + 3.65), (0.0, z + 3.76)], 6, 'brass')
        flag(CL, Frame((11.0, 0.9, 0), (0.94, -0.34, 0), (-0.34, -0.94, 0)), 0.05, z + 3.45, 2.1, 1.1, wave=0.14)


def sides(M, rnd):
    WL, ST = M['walls'], M['stone']
    low = lambda c: arch_outline(c - 0.5, c + 0.5, 2.4, 3.7, 'seg', 0.2, n=8)
    high = lambda c: arch_outline(c - 0.55, c + 0.55, 6.8, 9.0, 'flat')
    D = LB - PY
    sd = arch_outline(SD0 - PY, SD1 - PY, 0.0, 2.35, 'seg', 0.18, n=8)
    spec = (
        (FL, D, [low(LB - y) for y in (4.6, 8.0, 12.6, 16.8)], [high(LB - y) for y in (4.6, 8.2, 11.8, 15.4)]),
        (FR, D, [low(y - PY) for y in (4.6, 8.0, 12.6)] + [sd], [high(y - PY) for y in (4.6, 8.2, 11.8, 15.4)]),
        (FB, W, [], [high(c) for c in (3.0, 7.0, 11.0, 15.0, 19.0)]),
    )
    for F, L, lo, up in spec:
        lo = sorted(lo, key=lambda o: o[0][0])
        face(WL, F, 0, L, 0, FLOOR2, 'ash', lo)
        face(WL, F, 0, L, FLOOR2, ROOF, 'ash', up)
        for ol in lo:
            if F is FR and abs(ol[0][0] - (SD0 - PY)) < 1e-6:
                continue
            S19.window(M, F, ol, rnd)
        for ol in up:
            S19.window(M, F, ol, rnd, lit=True)
        cornice(ST, F, 0, L, FLOOR2, out=0.2, dentils=False)
        cornice(ST, F, 0, L, ROOF - 0.42, out=0.3, dentils=F is not FB)
        balustrade(M, F, 0.0, L, ROOF, plain=F is FB)
        for u in (0.3, L - 0.3):
            rustic(ST, F, u - 0.3, u + 0.3, 0.2, FLOOR2 - 0.2)
    reveal(WL, FR, sd, T, 'ash_rv')
    if not LOD['box']:
        S19.surround(ST, FR, sd, 0.2)
    return spec


def roof(M):
    G, WL, ST, I = M['ground'], M['walls'], M['stone'], M['iron']
    bx(G, T / 2, W - T / 2, PY + T / 2, LB - T / 2, ROOF - 0.04, ROOF, 'pave3')
    if LOD['box']:
        return
    bx(WL, 15.0, 18.6, 14.0, 18.0, ROOF, ROOF + 2.2, 'ash'); bx(ST, 14.85, 18.75, 13.85, 18.15, ROOF + 2.2, ROOF + 2.34, 'trim')
    lathe(ST, Frame((5.0, 15.5, 0), (1, 0, 0), (0, 1, 0)), [(1.1, ROOF + 0.5), (1.16, ROOF + 0.6), (1.16, ROOF + 2.0), (1.0, ROOF + 2.14), (0.3, ROOF + 2.26)], 16, 'coping')
    for a, b in ((4.2, 14.7), (5.8, 14.7), (4.2, 16.3), (5.8, 16.3)):
        bx(ST, a - 0.12, a + 0.12, b - 0.12, b + 0.12, ROOF, ROOF + 0.52, 'coping')


# ------------------------------------------------------------------ inside
def shell_in(M, spec):
    """The rooms' own faces of the outer walls: cream plaster over a marble wainscot; the ceiling, its beams."""
    WL, WD = M['walls'], M['wood']
    band = ((1.35, 'wainscot'),)
    low = lambda c, w=1.3: arch_outline(c - w / 2, c + w / 2, 1.3, 3.9, 'round', n=12)
    lows = [low(c) for c in (1.45, 3.55, 18.45, 20.55)] + [low(c, 1.1) for c in (7.2, 14.8)]
    face(WL, IT, T, W - T, 0, CEIL, 'plaster', lows + [arch_outline(DX0, DX1, 0.0, DZ, 'flat')], bands=band)
    face(WL, IL, T, LB - PY - T, 0, CEIL, 'plaster', sorted(spec[0][2], key=lambda o: o[0][0]), bands=band)
    face(WL, IR, T, LB - PY - T, 0, CEIL, 'plaster', sorted(spec[1][2], key=lambda o: o[0][0]), bands=band)
    face(WL, IB, T, W - T, 0, CEIL, 'plaster', bands=band)
    bx(WL, T, W - T, PY + T, LB - T, CEIL, CEIL + 0.05, 'plaster')
    if not LOD['far']:
        for y in (4.8, 7.8):                       # deep beams with a painted moulding
            bx(WL, T, W - T, y - 0.2, y + 0.2, CEIL - 0.34, CEIL, 'plaster')
            bx(WD, T, W - T, y - 0.22, y + 0.22, CEIL - 0.38, CEIL - 0.34, 'door')
        for x in (5.6, 16.4):
            bx(WL, x - 0.2, x + 0.2, PY + T, CY0, CEIL - 0.34, CEIL, 'plaster')


def inner_column(M, x, y, solids):
    st = M['walls']
    solids.append((x - 0.32, x + 0.32, y - 0.32, y + 0.32, None))
    F = Frame((x, y, 0), (1, 0, 0), (0, 1, 0))
    bx(M['stone'], x - 0.34, x + 0.34, y - 0.34, y + 0.34, 0, 1.0, 'marble_d')
    n = 10 if LOD['far'] else 20
    lathe(st, F, [(0.26, 1.0), (0.235, CEIL - 0.6)], n, 'marble_c', cap=False)
    if not LOD['box']:
        lathe(M['stone'], F, [(0.3, 1.0), (0.31, 1.08), (0.265, 1.14)], n, 'marble_c', cap=False)
        lathe(M['stone'], F, [(0.235, CEIL - 0.6), (0.3, CEIL - 0.46), (0.3, CEIL - 0.42)], n, 'bronze', cap=False)
    bx(M['stone'], x - 0.34, x + 0.34, y - 0.34, y + 0.34, CEIL - 0.42, CEIL - 0.34, 'marble_c')


def queue_rail(M, x, y0, y1, solids):
    """Two brass posts and the red rope between them."""
    for y in (y0, y1):
        solids.append((x - 0.08, x + 0.08, y - 0.08, y + 0.08, 0.95))
        if not LOD['far']:
            lathe(M['iron'], Frame((x, y, 0), (1, 0, 0), (0, 1, 0)), [(0.16, 0), (0.14, 0.04), (0.025, 0.08), (0.025, 0.9), (0.05, 0.94), (0.0, 0.99)], 10, 'brass')
    if not LOD['far']:
        pts = [(x, y0 + (y1 - y0) * i / 8, 0.9 - 0.2 * math.sin(math.pi * i / 8)) for i in range(9)]
        for a, b in zip(pts, pts[1:]):
            beam3(M['cloth'], a, b, 0.045, 0.045, 'banner_r')


def writing_stand(M, x, y, solids):
    """A tall writing table in the hall: slips, inkwells, a blotter."""
    solids.append((x - 0.8, x + 0.8, y - 0.4, y + 0.4, 1.1))
    WD, I = M['wood'], M['iron']
    bx(M['stone'], x - 0.8, x + 0.8, y - 0.4, y + 0.4, 1.02, 1.08, 'marble_d')
    for a in (-0.68, 0.68):
        bx(WD, x + a - 0.06, x + a + 0.06, y - 0.3, y + 0.3, 0, 1.02, 'door')
    bx(WD, x - 0.68, x + 0.68, y - 0.04, y + 0.04, 0.3, 0.42, 'door')
    if not LOD['far']:
        for k, (dx, dy, a) in enumerate(((-0.45, 0.12, 0.2), (0.1, -0.12, -0.3), (0.5, 0.1, 0.05))):
            obox(I, (x + dx, y + dy), 0.11, 0.075, 1.08, 1.083 + 0.001 * k, a, 'paper')
        for dx in (-0.18, 0.3):
            lathe(I, Frame((x + dx, y + 0.14, 1.08), (1, 0, 0), (0, 1, 0)), [(0.04, 0), (0.045, 0.05), (0.02, 0.07), (0.025, 0.09)], 8, 'bakelite')


def bench_y(M, x0, x1, y0, y1, back, solids):
    S19.bench(M, x0, x1, y0, y1, solids, back)


def poster(M, F, u, z, wd, ht, mat, lines, ink):
    I = M['iron']
    frame_on_wall(M, F, u, z, wd, ht, mat)
    n = len(lines)
    for i, (s, cap) in enumerate(lines):
        sign(I, F.sub(0, 0.034, 0), u, z + ht / 2 - ht * (i + 0.9) / (n + 0.4), s, cap, ink, width=wd - 0.14, depth=0.004)


def hall(M, rnd, solids):
    WL, ST, WD, I, IN, G, CL = M['walls'], M['stone'], M['wood'], M['iron'], M['interior'], M['ground'], M['cloth']
    tiles(G, T, W - T, PY + T, CY0, 'marble_w', 'marble_g', s=0.7)
    P.quad(G, FLAT.sub(0, 0.004, 0), DX0, DX1, PY, PY + T, 'marble_d')
    if not LOD['far']:                            # the dark marble border and the bank's star in the middle of the floor
        for a, b, c, d in ((T, W - T, PY + T, PY + T + 0.25), (T, W - T, CY0 - 0.25, CY0), (T, T + 0.25, PY + T + 0.25, CY0 - 0.25), (W - T - 0.25, W - T, PY + T + 0.25, CY0 - 0.25)):
            P.quad(G, FLAT.sub(0, 0.006, 0), a, b, c, d, 'marble_d')
        G.add([(11.0 + p[0], 6.3 + p[1], 0.008) for p in star(0, 0, 1.25)] + [(11.0, 6.3, 0.008)], [(10, i, (i + 1) % 10) for i in range(10)], 'marble_d')
    for x in (5.6, 16.4):
        for y in (4.8, 7.8):
            inner_column(M, x, y, solids)
    for x in (3.6, 9.0, 14.4):                    # the queues before the windows
        queue_rail(M, x - 0.95, 8.9, 10.4, solids)
        queue_rail(M, x + 0.95, 8.9, 10.4, solids)
    writing_stand(M, 8.4, 6.3, solids)
    writing_stand(M, 13.6, 6.3, solids)
    bench_y(M, W - T - 0.55, W - T - 0.02, 3.2, 6.2, 'x1', solids)
    bench_y(M, W - T - 0.55, W - T - 0.02, 6.9, 9.9, 'x1', solids)
    # the walls' posters and the clock of the hall
    L = Frame((T, 0, 0), (0, 1, 0), (1, 0, 0))
    poster(M, L, 6.3, 2.4, 1.3, 1.8, 'poster_r', [('¡LOS', 0.2), ('DIEZ', 0.34), ('MILLONES', 0.19), ('VAN!', 0.34)], 'enamel_w')
    poster(M, L, 10.2, 2.4, 1.1, 1.5, 'poster_y', [('AHORRE', 0.17), ('PARA LA', 0.13), ('PATRIA', 0.2)], 'paint_k')
    R = Frame((W - T, 0, 0), (0, -1, 0), (-1, 0, 0))
    poster(M, R, -10.5, 2.5, 1.1, 1.5, 'poster_b', [('CADA PESO', 0.14), ('UN FUSIL', 0.17), ('1970', 0.2)], 'enamel_w')
    lathe(I, Frame((1.35, 3.2, 0), (1, 0, 0), (0, 1, 0)), [(0.22, 0), (0.22, 0.05), (0.03, 0.1), (0.022, 2.7), (0.05, 2.76), (0.0, 2.9)], 10, 'brass')
    if not LOD['box']:
        flag(CL, Frame((1.35, 3.2, 0), (0.82, 0.57, 0), (0.57, -0.82, 0)), 0.03, 2.62, 1.05, 0.68, wave=0.13)
    for x, y in ((3.2, 6.3), (11.0, 4.0), (11.0, 8.9), (18.8, 6.3)):
        hang(M, x, y)
    fan(M, 8.3, 6.3, 0.4); fan(M, 13.7, 6.3, 1.1)


def counter(M, rnd, solids):
    """The teller counter: marble base and top, walnut panels, brass grilles with a wicket to each teller."""
    WL, ST, WD, I, G = M['walls'], M['stone'], M['wood'], M['iron'], M['ground']
    F = Frame((0, CY0, 0), (1, 0, 0), (0, -1, 0))             # its face to the hall
    for a, b in ((T, GATE0), (GATE1, W - T)):
        bx(ST, a, b, CY0 - 0.03, CY1, 0, 0.22, 'marble_d')
        bx(WD, a, b, CY0 + 0.05, CY0 + 0.22, 0.22, 1.08, 'door')
        bx(ST, a, b, CY0 - 0.1, CY0 + 0.45, 1.08, 1.15, 'marble_c')
        bx(WD, a, b, CY0 + 0.3, CY1, 0.74, 0.78, 'oak')
        solids.append((a, b, CY0, CY1, 1.18))
        if not LOD['far']:
            n = max(1, int(round((b - a) / 1.1)))
            for i in range(n):
                u0, u1 = a + i * (b - a) / n + 0.08, a + (i + 1) * (b - a) / n - 0.08
                box(WD, F, u0, u1, -0.05, -0.02, 0.34, 0.98, 'door')
                box(WD, F, u0 + 0.09, u1 - 0.09, -0.02, 0.0, 0.43, 0.89, 'oak')
    # the grille over it, a wicket before each teller, the signs over the wickets
    z0, z1 = 1.15, 2.35
    wick = [t[0] for t in TELLERS]
    if not LOD['box']:
        u = T + 0.05
        while u < GATE0:
            if not any(abs(u - w) < 0.34 for w in wick):
                box(I, F, u - 0.011, u + 0.011, -0.2, -0.178, z0, z1, 'brass')
            u += 0.13 if not LOD['far'] else 0.36
        box(I, F, T, GATE0, -0.215, -0.165, z1, z1 + 0.06, 'brass')
        for w in wick:
            for a in (w - 0.34, w + 0.34):
                box(I, F, a - 0.025, a + 0.025, -0.22, -0.16, z0, z1, 'brass')
            box(I, F, w - 0.34, w + 0.34, -0.215, -0.165, 1.72, 1.78, 'brass')
            if not LOD['far']:
                for k in range(1, 5):
                    a = w - 0.34 + 0.68 * k / 5
                    box(I, F, a - 0.008, a + 0.008, -0.2, -0.182, 1.78, z1, 'brass')
    for i, w in enumerate(wick):
        box(I, F, w - 0.5, w + 0.5, -0.2, -0.17, 2.41, 2.68, 'enamel_w')
        sign(I, F.sub(0, -0.17, 0), w, 2.48, ('CAJA 1 · COBROS', 'CAJA 2 · PAGOS', 'CAJA 3 · NÓMINAS')[i], 0.11, 'sign_k', width=0.9, depth=0.004)
        if not LOD['far']:
            typewriter(I, w - 0.75, CY0 + 0.5, 0.78, math.pi)
            for k in range(3):
                obox(I, (w + 0.55 + 0.02 * k, CY0 + 0.42), 0.09, 0.05, 0.78 + 0.03 * k, 0.805 + 0.03 * k, 0.1 * k, 'note')
            lathe(I, Frame((w + 0.3, CY0 + 0.12, 1.15), (1, 0, 0), (0, 1, 0)), [(0.05, 0), (0.035, 0.02), (0.012, 0.03), (0.012, 0.06), (0.03, 0.09), (0.0, 0.1)], 10, 'brass')
            chair(M, w + 0.1, 13.25, 0.2 * (i - 1))
    # the low gate of the way through: swung open
    if not LOD['box']:
        GF = Frame((GATE0, CY0 + 0.1, 0), (0.17, 0.985, 0), (0.985, -0.17, 0))
        box(I, GF, 0.02, 1.3, -0.02, 0.02, 0.9, 0.96, 'brass'); box(I, GF, 0.02, 1.3, -0.02, 0.02, 0.2, 0.25, 'brass')
        for k in range(9):
            u = 0.06 + 1.2 * k / 8
            box(I, GF, u - 0.012, u + 0.012, -0.012, 0.012, 0.12, 0.96, 'brass')
    box(I, F, GATE0 + 0.2, GATE1 - 0.2, -0.2, -0.17, 2.41, 2.68, 'enamel_w')
    for a in (GATE0 + 0.21, GATE1 - 0.21):
        beam3(I, (a, CY0 + 0.185, 2.68), (a, CY0 + 0.185, CEIL), 0.012, 0.012, 'brass')
    sign(I, F.sub(0, -0.17, 0), (GATE0 + GATE1) / 2, 2.49, 'PRIVADO', 0.12, 'paint_r', width=1.0, depth=0.004)


def wall_x(M, y, x0, x1, solids, holes=(), th=0.2, mat='plaster'):
    """An inside wall across (along x), from y to y + th, with doorways (u0, u1, height)."""
    WL = M['walls']
    band = ((1.35, 'wainscot'),)
    ols = [arch_outline(a, b, 0.0, h, 'flat') for a, b, h in holes]
    Fa = Frame((0, y, 0), (1, 0, 0), (0, -1, 0))
    Fb = Frame((0, y + th, 0), (1, 0, 0), (0, 1, 0))
    for F in (Fa, Fb):
        face(WL, F, x0, x1, 0, CEIL, mat, ols, bands=band)
    for ol in ols:
        reveal(M['wood'], Fa, ol, th, 'door')
    u = x0
    for a, b, h in sorted(holes):
        solids.append((u, a, y, y + th, CEIL)); u = b
    solids.append((u, x1, y, y + th, CEIL))


def wall_y(M, x, y0, y1, solids, th=0.4):
    WL = M['walls']
    band = ((1.35, 'wainscot'),)
    face(WL, Frame((x, 0, 0), (0, -1, 0), (-1, 0, 0)), -y1, -y0, 0, CEIL, 'plaster', bands=band)
    face(WL, Frame((x + th, 0, 0), (0, 1, 0), (1, 0, 0)), y0, y1, 0, CEIL, 'plaster', bands=band)
    solids.append((x, x + th, y0, y1, CEIL))


def rooms(M, rnd, solids):
    WL, ST, WD, I, IN, G, CL = M['walls'], M['stone'], M['wood'], M['iron'], M['interior'], M['ground'], M['cloth']
    wall_x(M, BK, T, W - T, solids, holes=[(3.0, 4.4, 2.5), (VD0, VD1, VDZ), (18.2, 19.6, 2.5)])
    wall_y(M, OX1, BK + 0.2, LB - T, solids)
    wall_y(M, VX1, BK + 0.2, LB - T, solids)
    tiles(G, T, W - T, CY0, BK + 0.2, 'tile_c', 'tile_d', s=0.5)
    tiles(G, T, OX1, BK + 0.2, LB - T, 'parquet_a', 'parquet_b', s=0.45)
    tiles(G, GX0r, W - T, BK + 0.2, LB - T, 'tile_c', 'tile_d', s=0.5)
    P.quad(G, FLAT.sub(0, 0.002, 0), VX0, VX1, BK + 0.2, LB - T, 'steelfloor')
    P.quad(G, FLAT.sub(0, 0.004, 0), VD0, VD1, BK, BK + 0.2, 'steelfloor')
    F = Frame((0, BK, 0), (1, 0, 0), (0, -1, 0))             # the tellers' side of the back wall
    # door frames, the signs over them; the manager's and the guards' doors stand open
    for a, b, h, s in ((3.0, 4.4, 2.5, 'DIRECCIÓN'), (18.2, 19.6, 2.5, 'CUSTODIOS')):
        if not LOD['far']:
            box(WD, F, a - 0.12, a, 0, 0.04, 0, h + 0.12, 'door'); box(WD, F, b, b + 0.12, 0, 0.04, 0, h + 0.12, 'door'); box(WD, F, a - 0.12, b + 0.12, 0, 0.04, h, h + 0.12, 'door')
        sign(I, F, (a + b) / 2, h + 0.24, s, 0.14, 'sign_k')
    if not LOD['box']:
        box(WD, Frame((3.0, BK + 0.2, 0), (-0.12, 0.993, 0), (0.993, 0.12, 0)), 0, 1.34, -0.05, 0.0, 0.02, 2.46, 'door')
        solids.append((2.78, 3.0, BK + 0.2, BK + 1.54, 2.46))
    # the vault's steel frame and its plate
    for a, b in ((VD0 - 0.22, VD0), (VD1, VD1 + 0.22)):
        box(I, F, a, b, 0, 0.09, 0, VDZ + 0.22, 'vault')
    box(I, F, VD0 - 0.22, VD1 + 0.22, 0, 0.09, VDZ, VDZ + 0.22, 'vault')
    sign(I, F, (VD0 + VD1) / 2, VDZ + 0.34, 'BÓVEDA', 0.17, 'sign_k')
    if not LOD['far']:
        for k in range(7):
            for u in (VD0 - 0.11, VD1 + 0.11):
                cyl(I, (u, 0.2 + k * 0.38), 0.022, BK - 0.11, BK - 0.09, 'chrome', 8, axis='y')
        clock(M, F, 7.0, 3.3, r=0.28, hour=10, minute=12)
        cabinet(M, 5.4, BK - 0.5, 1.5, 0.48, 1.4, solids, '-y')
        cabinet(M, 15.4, BK - 0.5, 1.8, 0.48, 1.4, solids, '-y')
        frame_on_wall(M, F, 16.3, 2.2, 0.9, 0.65, 'paper_y')
    else:
        solids += [(5.4, 6.9, BK - 0.5, BK - 0.02, 1.4), (15.4, 17.2, BK - 0.5, BK - 0.02, 1.4)]
    hang(M, 6.0, 12.6, 4.3); hang(M, 16.0, 12.6, 4.3)
    office(M, rnd, solids)
    vault(M, rnd, solids)
    guardroom(M, rnd, solids)


def cabinet(M, x0, y0, wd, dp, h, solids, face_dir, mat='steel_g'):
    S19.cabinet(M, x0, y0, wd, dp, h, solids, face_dir, mat=mat)


def office(M, rnd, solids):
    WL, ST, WD, I, G, CL = M['walls'], M['stone'], M['wood'], M['iron'], M['ground'], M['cloth']
    # the manager's desk, its drawers to his side (the game's DESK spot is before it)
    x0, x1, y0, y1 = 3.1, 5.3, 16.8, 17.5
    solids.append((x0, x1, y0, y1, 0.82))
    bx(WD, x0, x1, y0, y1, 0.74, 0.8, 'door')
    bx(WD, x0 + 0.04, x0 + 0.6, y0 + 0.05, y1 - 0.05, 0.05, 0.74, 'door')
    a, b, hole = x1 - 0.6, x1 - 0.04, DESK_DRAWER[2] - DESK_DRAWER[4] / 2 - 0.01      # open at the top: the drawer (bankprops.js)
    bx(WD, a, b, y0 + 0.05, y1 - 0.05, 0.05, hole, 'door')
    bx(WD, a, a + 0.025, y0 + 0.05, y1 - 0.02, hole, 0.74, 'door'); bx(WD, b - 0.025, b, y0 + 0.05, y1 - 0.02, hole, 0.74, 'door')
    bx(WD, a + 0.025, b - 0.025, y0 + 0.05, y0 + 0.07, hole, 0.74, 'door')
    bx(WD, x0 + 0.6, x1 - 0.6, y0 + 0.06, y0 + 0.09, 0.2, 0.74, 'oak')
    if not LOD['far']:
        P.quad(I, FLAT.sub(0, 0.801, 0), 3.7, 4.7, 16.92, 17.42, 'leather')
        telephone(I, 3.45, 17.1, 0.8, 0.2)
        typewriter(I, 4.9, 17.15, 0.8, math.pi)
        for k in range(3):
            obox(I, (4.15 + 0.03 * k, 17.05), 0.105, 0.148, 0.805 + 0.004 * k, 0.812 + 0.004 * k, 0.08 * k, 'paper')
        for a in (x0 + 0.32, x1 - 0.32):
            for z in (0.2, 0.42, 0.62):
                if a > 4 and z > 0.5:
                    continue                                  # (the top one on the right is the real drawer)
                box(I, Frame((a, y1 - 0.05, z), (1, 0, 0), (0, 1, 0)), -0.08, 0.08, 0, 0.025, -0.012, 0.012, 'brass')
        chair(M, 4.2, 18.1, 0.0)
        chair(M, 3.4, 15.9, math.pi - 0.3); chair(M, 4.9, 15.9, math.pi + 0.25)
    BW = Frame((0, LB - T, 0), (1, 0, 0), (0, -1, 0))
    if not LOD['box']:
        frame_on_wall(M, BW, 4.2, 2.6, 0.9, 1.15, 'photo')            # the portrait behind the desk
        if not LOD['far']:
            lathe(I, Frame(BW(4.2, 0.035, 2.8), BW.X, BW.Z, BW.N), [(0.17, 0), (0.17, 0.002)], 12, 'skin')
            prism(I, BW, [(3.9, 2.08), (4.5, 2.08), (4.44, 2.48), (4.28, 2.62), (4.12, 2.62), (3.96, 2.48)], 0.03, 0.036, 'photo_l')
    cabinet(M, 0.9, LB - T - 0.55, 1.5, 0.53, 1.9, solids, '-y')
    cabinet(M, 6.0, LB - T - 0.55, 1.4, 0.53, 1.35, solids, '-y')
    # an old iron safe, shut: it is not the money's place any more
    solids.append((0.62, 1.42, 15.0, 16.0, 1.2))
    bx(I, 0.62, 1.42, 15.0, 16.0, 0, 1.2, 'vault')
    if not LOD['far']:
        bx(I, 1.42, 1.45, 15.08, 15.92, 0.1, 1.1, 'vault_d')
        cyl(I, (15.5, 0.65), 0.09, 1.45, 1.49, 'brass', 16, axis='x')
        bx(I, 1.45, 1.5, 15.68, 15.72, 0.5, 0.78, 'chrome')
    hang(M, 4.1, 16.6, 3.9)
    fan(M, 4.1, 15.6, 0.9)


def money_pile(mb, x0, y0, z, nx, ny, nz, rnd, whole=False):
    """Bundles of notes, banded, stacked (`whole`: each stack as one block, for those nobody comes close to)."""
    if whole:
        for i in range(nx):
            for j in range(ny):
                x, y, top = x0 + i * 0.17, y0 + j * 0.09, z + nz * 0.033 - 0.003 + rnd.uniform(-0.012, 0.012)
                bx(mb, x, x + 0.155, y, y + 0.072, z, top, 'note')
                bx(mb, x + 0.06, x + 0.095, y - 0.001, y + 0.073, z, top + 0.001, 'band')
        return
    for k in range(nz):
        for i in range(nx):
            for j in range(ny):
                x, y = x0 + i * 0.17 + rnd.uniform(-0.008, 0.008), y0 + j * 0.09 + rnd.uniform(-0.008, 0.008)
                bx(mb, x, x + 0.155, y, y + 0.072, z + k * 0.033, z + k * 0.033 + 0.03, 'note')
                bx(mb, x + 0.06, x + 0.095, y - 0.001, y + 0.073, z + k * 0.033, z + k * 0.033 + 0.031, 'band')


def cabinet_wall(M, solids):
    """The strong cabinet on the vault's right wall: small locked doors above and below, and a band with three real openings."""
    I = M['iron']
    F = Frame((VX1, 0, 0), (0, -1, 0), (-1, 0, 0))            # u = -y along the wall, w = out of it
    u0, u1, d = -18.0, -14.8, CAB_D
    z0, z1 = DRAWER_Z - DRAWER_H / 2 - 0.02, DRAWER_Z + DRAWER_H / 2 + 0.02
    box(I, F, u0, u1, 0, d, 0.1, z0, 'vault')                  # below the drawers
    box(I, F, u0, u1, 0, d, z1, 2.3, 'vault')                  # above them
    box(I, F, u0, u1, 0, 0.012, z0, z1, 'vault_d')             # the back of the band
    u = u0
    for y in sorted((b[1] for b in BOXES), reverse=True):      # the steel between the openings
        box(I, F, u, -y - DRAWER_W / 2 - 0.012, 0, d, z0, z1, 'vault')
        u = -y + DRAWER_W / 2 + 0.012
        if not LOD['far']:                                     # a lip round each opening
            a, b = -y - DRAWER_W / 2 - 0.03, -y + DRAWER_W / 2 + 0.03
            box(I, F, a, b, d, d + 0.008, z1, z1 + 0.018, 'chrome'); box(I, F, a, b, d, d + 0.008, z0 - 0.018, z0, 'chrome')
    box(I, F, u, u1, 0, d, z0, z1, 'vault')
    solids.append((VX1 - d - 0.01, VX1, 14.8, 18.0, 2.3))
    if not LOD['far']:
        for i in range(10):
            for z, h in ((0.14, 0.27), (0.43, 0.27), (z1 + 0.04, 0.245), (z1 + 0.31, 0.245), (z1 + 0.58, 0.245), (z1 + 0.85, 0.245)):
                if z + h > 2.28:
                    continue
                a = u0 + 0.02 + i * 0.317
                box(I, F, a, a + 0.29, d, d + 0.015, z, z + h - 0.02, 'brass_d')
                box(I, F, a + 0.11, a + 0.18, d + 0.015, d + 0.025, z + h * 0.55, z + h * 0.71, 'enamel_w')
                box(I, F, a + 0.13, a + 0.16, d + 0.015, d + 0.032, z + h * 0.2, z + h * 0.32, 'chrome')


def vault(M, rnd, solids):
    ST, WD, I, IN, G = M['stone'], M['wood'], M['iron'], M['interior'], M['ground']
    y0, y1 = BK + 0.2, LB - T
    # steel plating round its walls
    if not LOD['box']:
        for F, a, b in ((Frame((VX0, 0, 0), (0, 1, 0), (1, 0, 0)), y0, y1), (Frame((VX1, 0, 0), (0, -1, 0), (-1, 0, 0)), -y1, -y0), (Frame((0, y1, 0), (1, 0, 0), (0, -1, 0)), VX0, VX1)):
            box(I, F, a, b, 0, 0.012, 0, 2.9, 'vault_d')
            if not LOD['far']:
                for k in range(int((b - a) / 0.9) + 1):
                    u = min(b - 0.03, a + 0.02 + k * 0.9)
                    box(I, F, u - 0.02, u + 0.02, 0.012, 0.03, 0, 2.9, 'vault')
                    for z in (0.25, 1.45, 2.65):
                        box(I, F, u - 0.012, u + 0.012, 0.03, 0.038, z - 0.012, z + 0.012, 'chrome')
    # the table along the left wall, the bundles on it are the game's (bank.js): here the trays under them
    bx(I, VX0 + 0.05, VX0 + 0.72, 14.8, 18.2, 0.8, 0.86, 'vault')
    for y in (14.85, 18.13):
        for x in (VX0 + 0.1, VX0 + 0.67):
            bx(I, x - 0.025, x + 0.025, y - 0.025, y + 0.025, 0, 0.8, 'vault')
    solids.append((VX0, VX0 + 0.74, 14.8, 18.2, 0.9))
    # the deposit boxes along the right wall: a steel cabinet, hollow where the three cash drawers run (the drawers
    # themselves are the game's, src/bankprops.js: they slide out to the hall side)
    cabinet_wall(M, solids)
    # money that stays: too much to carry, on the back shelves
    for z in (1.35, 1.9):
        bx(I, VX0 + 0.3, VX1 - 0.6, y1 - 0.4, y1 - 0.01, z, z + 0.03, 'vault')
    if not LOD['far']:
        money_pile(I, VX0 + 0.45, y1 - 0.34, 1.38, 10, 3, 4, rnd, True)
        money_pile(I, VX0 + 2.7, y1 - 0.34, 1.38, 9, 3, 3, rnd, True)
        money_pile(I, VX0 + 0.9, y1 - 0.34, 1.93, 16, 3, 2, rnd, True)
        obox(I, (VX0 + 4.9, y1 - 0.22), 0.2, 0.13, 1.93, 2.12, 0.1, 'leather')
    INDOOR.append((11.3, 16.4, 3.1)); LIGHTS.append((11.3, 16.4, 3.1))
    if not LOD['box']:
        lathe(M['glass'], Frame((11.3, 16.4, 3.1), (1, 0, 0), (0, 1, 0)), [(0.0, -0.1), (0.1, -0.06), (0.11, 0.05), (0.0, 0.07)], 10, 'lampglass', cap=False)
        beam3(I, (11.3, 16.4, CEIL), (11.3, 16.4, 3.17), 0.016, 0.016, 'iron')


def guardroom(M, rnd, solids):
    WL, ST, WD, I, G, CL = M['walls'], M['stone'], M['wood'], M['iron'], M['ground'], M['cloth']
    S19.desk(M, 16.2, 17.8, 18.0, 18.75, solids, rnd, -1)
    for k in range(3):
        cabinet(M, W - T - 0.5, 17.6 + k * 0.6, 0.48, 0.56, 1.9, solids, '-x')
    BW = Frame((0, LB - T, 0), (1, 0, 0), (0, -1, 0))
    if not LOD['far']:
        frame_on_wall(M, BW, 19.2, 2.2, 1.0, 0.7, 'cork')
        sign(I, BW, 19.2, 2.62, 'TURNOS DE GUARDIA', 0.09, 'sign_k')
        for k in range(5):
            obox(I, (18.85 + k * 0.18, LB - T - 0.045), 0.07, 0.004, 1.98 + 0.04 * (k % 2), 2.2 + 0.04 * (k % 2), 0.0, 'paper')
    # the back door, open against the wall inside
    if not LOD['box']:
        DF = Frame((W - T, SD0, 0), (-0.08, -1, 0), (-1, 0.08, 0))
        box(WD, DF, 0, 1.28, 0.0, 0.05, 0.02, 2.3, 'door')
    solids.append((W - T - 0.18, W - T, SD0 - 1.28, SD0, 2.3))
    P.quad(G, FLAT.sub(0, 0.004, 0), W - T, W + 0.3, SD0, SD1, 'step')
    hang(M, 18.3, 16.4, 3.9)


def grounds(M, rnd, solids):
    """The portico's floor, the strips before the wings, the alley with its walls and gate."""
    WL, ST, I, G = M['walls'], M['stone'], M['iron'], M['ground']
    tiles(G, PX0, PX1, 0, PY, 'marble_g', 'marble_w', s=0.6, z=0.002)
    P.quad(G, FLAT, 0, PX0, 0, PY, 'pave1'); P.quad(G, FLAT, PX1, W, 0, PY, 'pave1')
    if LOD['far']:
        P.quad(G, FLAT, W, LA, 0, LB, 'pave0')
    else:
        P.quad(G, FLAT.sub(0, -0.006, 0), W, LA, 0, LB, 'joint')
        for i in range(4):
            for j in range(16):
                a, b = W + (LA - W) * i / 4, LB * j / 16
                P.quad(G, FLAT, a + 0.012, a + (LA - W) / 4 - 0.012, b + 0.012, b + LB / 16 - 0.012, f'pave{rnd.randrange(4)}')
    pt = 0.35
    F = Frame((0, 0, 0), (1, 0, 0), (0, -1, 0))
    for a, b in ((W + 0.02, YG0), (YG1, LA)):
        box(WL, F, a, b, -pt, 0, 0, WALL_H, 'ash'); box(ST, F, a, b, -pt - 0.05, 0.05, WALL_H, WALL_H + 0.14, 'trim')
        solids.append((a, b, 0, pt, 3.4))
    R = Frame((LA, 0, 0), (0, 1, 0), (1, 0, 0))
    box(WL, R, 0, LB, -pt, 0, 0, WALL_H, 'ash'); box(ST, R, 0, LB, -pt - 0.05, 0.05, WALL_H, WALL_H + 0.14, 'trim')
    solids.append((LA - pt, LA, 0, LB, 3.4))
    B = Frame((LA, LB, 0), (-1, 0, 0), (0, 1, 0))
    box(WL, B, 0, LA - W, -pt, 0, 0, WALL_H, 'ash'); box(ST, B, 0, LA - W, -pt - 0.05, 0.05, WALL_H, WALL_H + 0.14, 'trim')
    solids.append((W, LA, LB - pt, LB, 3.4))
    for x, sg in ((YG0, 1), (YG1, -1)):                # the gate's leaves, swung in
        GF = Frame((x + sg * 0.05, 0.4, 0), (sg * 0.05, 1, 0), (sg, -0.05, 0))
        if not LOD['box']:
            S19.bars(I, GF, 0.0, 1.2, 0.1, 2.5, 0.0, step=0.14, r=0.012, cross=(0.0, 0.45, 0.97))
            for u in (0.0, 1.2):
                box(I, GF, u - 0.03, u + 0.03, -0.03, 0.03, 0.05, 2.62, 'iron')
        solids.append((min(x, x + sg * 0.12), max(x, x + sg * 0.12), 0.4, 1.6, 2.5))
    # what stands in the alley: bins, crates, a bicycle's place
    cyl(I, (25.05, 4.2), 0.3, 0, 0.85, 'drum_g', 12); cyl(I, (25.05, 4.95), 0.3, 0, 0.85, 'drum_b', 12)
    bx(M['wood'], 24.7, 25.55, 11.0, 11.9, 0, 0.6, 'timber'); bx(M['wood'], 24.85, 25.5, 11.1, 11.75, 0.6, 1.05, 'timber')
    solids += [(24.7, 25.4, 3.85, 5.3, 0.85), (24.7, 25.55, 11.0, 11.9, 1.05)]
    lamp_iron(M, FR, SD0 - PY - 0.5, 2.7)
    sign(I, Frame((0, 0, 0), (1, 0, 0), (0, -1, 0)), (YG1 + LA) / 2, 1.7, 'SERVICIO', 0.16, 'sign_k', width=0.68)


def build(hid=ID):
    LIGHTS.clear(); INDOOR.clear(); S19.LIGHTS.clear(); S19.INDOOR.clear()
    rnd = random.Random(1960)
    M = {k: MB(hid + '_' + k) for k in H.KEYS}
    solids = []
    skirt(M)
    front(M, rnd)
    spec = sides(M, rnd)
    roof(M)
    shell_in(M, spec)
    hall(M, rnd, solids)
    counter(M, rnd, solids)
    rooms(M, rnd, solids)
    grounds(M, rnd, solids)
    # ---- the outer walls' solids, the columns'
    solids += [(0, DX0, PY, PY + T, None), (DX1, W, PY, PY + T, None), (0, T, PY + T, LB - T, None), (0, W, LB - T, LB, None),
               (W - T, W, PY + T, SD0, None), (W - T, W, SD1, LB - T, None)]
    solids += [(x - CR - 0.08, x + CR + 0.08, CY - CR - 0.08, CY + CR + 0.08, COLTOP) for x in COLS]
    return M, LA, ROOF + 1.2, solids


# ------------------------------------------------------------------ what the game moves and takes: models of their own, about their own origin
HUB = ((DOOR_W + 0.04) * 0.55, (VDZ + 0.02) * 0.48)      # where the hand wheel sits on the door: along it, up


def wheel(hid='bank_wheel'):
    """The vault door's hand wheel, about the origin: in the door's plane, as far before it as it stands there."""
    M = {k: MB(hid + '_' + k) for k in H.KEYS}
    I = M['iron']
    for k in range(20):
        a, b = 2 * math.pi * k / 20, 2 * math.pi * (k + 1) / 20
        beam3(I, (0.42 * math.cos(a), -0.34, 0.42 * math.sin(a)), (0.42 * math.cos(b), -0.34, 0.42 * math.sin(b)), 0.045, 0.045, 'chrome', up=V((0, 1, 0)))
    for k in range(5):
        a = 2 * math.pi * k / 5 + 0.3
        beam3(I, (0, -0.33, 0), (0.5 * math.cos(a), -0.34, 0.5 * math.sin(a)), 0.035, 0.035, 'chrome', up=V((0, 1, 0)))
        cyl(I, (0.5 * math.cos(a), 0.5 * math.sin(a)), 0.036, -0.38, -0.3, 'brass', 8, axis='y')
    cyl(I, (0, 0), 0.11, -0.4, -0.23, 'brass', 16, axis='y')
    return M


def dial(hid='bank_dial'):
    """The combination dial, about the origin, in the door's plane: a hundred marks, the tens longer, and its knob."""
    M = {k: MB(hid + '_' + k) for k in H.KEYS}
    I = M['iron']
    cyl(I, (0, 0), 0.12, -0.29, -0.255, 'chrome', 32, axis='y')
    for k in range(50):
        a = 2 * math.pi * k / 50
        r0 = 0.085 if k % 5 == 0 else 0.1
        beam3(I, (r0 * math.sin(a), -0.291, r0 * math.cos(a)), (0.116 * math.sin(a), -0.291, 0.116 * math.cos(a)), 0.004, 0.003, 'vault_d', up=V((0, 1, 0)))
    bx(I, -0.006, 0.006, -0.294, -0.29, 0.055, 0.08, 'brass')                 # the nought
    cyl(I, (0, 0), 0.052, -0.335, -0.29, 'brass', 24, axis='y')
    for k in range(3):                                                        # the knob's grips
        a = 2 * math.pi * k / 3
        bx(I, 0.04 * math.sin(a) - 0.012, 0.04 * math.sin(a) + 0.012, -0.355, -0.29, 0.04 * math.cos(a) - 0.012, 0.04 * math.cos(a) + 0.012, 'vault_d')
    return M


def bolts(hid='bank_bolts'):
    """The bolt work on the door's face, as it stands locked: three bars out over the frame, joined by an upright behind the wheel. The game slides it."""
    M = {k: MB(hid + '_' + k) for k in H.KEYS}
    I = M['iron']
    w = DOOR_W + 0.04
    for z in BOLT_Z:
        cyl(I, (-0.268, z), 0.03, 1.20, w + 0.11, 'chrome', 12, axis='x')
        cyl(I, (-0.268, z), 0.034, w + 0.03, w + 0.05, 'vault_d', 12, axis='x')
        bx(I, 1.18, 1.24, -0.305, -0.236, z - 0.045, z + 0.045, 'brass')
    bx(I, 1.195, 1.225, -0.262, -0.24, BOLT_Z[0], BOLT_Z[-1], 'chrome')
    return M


def keepers(hid='bank_keepers'):
    """On the frame beside the door's free edge: what the bolts' ends go into (it does not move)."""
    M = {k: MB(hid + '_' + k) for k in H.KEYS}
    I = M['iron']
    w = DOOR_W + 0.04
    for z in BOLT_Z:
        bx(I, w + 0.04, w + 0.17, -0.30, -0.02, z - 0.075, z - 0.04, 'vault_d')
        bx(I, w + 0.04, w + 0.17, -0.30, -0.02, z + 0.04, z + 0.075, 'vault_d')
        bx(I, w + 0.12, w + 0.17, -0.30, -0.02, z - 0.04, z + 0.04, 'vault_d')
        for k in (-1, 1):
            cyl(I, (w + 0.105, z + k * 0.058), 0.012, -0.315, -0.30, 'brass', 8, axis='y')
    return M


def door(hid='bank_door'):
    """The vault's door: its hinge on the z axis at the origin, the door along +x (DOOR_W wide), its face towards -y."""
    M = {k: MB(hid + '_' + k) for k in H.KEYS}
    I = M['iron']
    w, h = DOOR_W + 0.04, VDZ + 0.02
    bx(I, 0, w, -0.2, -0.02, 0.02, h, 'vault')
    bx(I, 0.1, w - 0.1, -0.235, -0.2, 0.12, h - 0.1, 'vault_d')
    bx(I, 0.06, w - 0.06, -0.02, 0.03, 0.08, h - 0.06, 'vault_d')
    for z in (0.35, h / 2, h - 0.35):
        cyl(I, (-0.02, -0.12), 0.07, z - 0.16, z + 0.16, 'chrome', 12)
    cx = w * 0.55                                       # (the hand wheel is a model of its own, wheel(), that the game turns: HUB)
    for z in BOLT_Z:                                    # the guides the bolt bars (bolts()) run in
        for x in (1.30, w - 0.05):
            bx(I, x - 0.035, x + 0.035, -0.30, -0.235, z - 0.065, z - 0.035, 'vault_d')
            bx(I, x - 0.035, x + 0.035, -0.30, -0.235, z + 0.035, z + 0.065, 'vault_d')
            bx(I, x - 0.035, x + 0.035, -0.315, -0.30, z - 0.065, z + 0.065, 'brass')
    for z in (0.92, 1.56):                              # the grab bar at the free edge: its two posts and the bar
        cyl(I, (w - 0.13, z), 0.022, -0.38, -0.235, 'brass', 10, axis='y')
    cyl(I, (w - 0.13, -0.38), 0.022, 0.88, 1.60, 'chrome', 12)
    dx, dz = DIAL
    cyl(I, (dx, dz), 0.145, -0.255, -0.235, 'brass', 24, axis='y')                  # the dial's bezel (the dial itself: dial())
    bx(I, dx - 0.008, dx + 0.008, -0.285, -0.255, dz + 0.128, dz + 0.17, 'brass')    # the index mark over it
    bx(I, cx - 0.26, cx + 0.26, -0.245, -0.235, h * 0.16, h * 0.16 + 0.16, 'brass')
    text(I, Frame((0, -0.245, 0), (1, 0, 0), (0, -1, 0)), cx, h * 0.16 + 0.045, 'B.N.C.', 0.09, 'sign_k', depth=0.006)
    return M
