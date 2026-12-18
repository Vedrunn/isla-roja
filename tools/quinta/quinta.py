# La Quinta: a big two-storey eclectic villa of about 1915 gone to ruin in a poor quarter, after the user's photo: a
# raised portico of six fluted columns (paired at the corners) carrying a balcony with a broken balustrade (mended with an iron pipe),
# tall shuttered windows under pediments, a heavy cornice, an attic parapet with pedestals and a scrolled crest; a one-storey wing on
# the left with a tall arched door in pale blue, a two-storey wing on the right where the plaster has fallen to the brick, a grey
# concrete annex added in front of it, a wooden ladder on the balcony, weeds on every ledge.
# Its lot is the yard and its neighbours: a front wall half fallen, a chain-link fence on concrete posts, a dirt yard with rubble, oil
# drums, concrete blocks and an old sedan without its wheels; a plank shack with a tin roof on the left, a block shed, a water tank,
# washing on a line and two wooden poles with sagging cables at the back and the front.
#
# Blender frame: metres, z up, x along the street, the street on -y (the export turns it to the game's +z). The main block's front
# wall stands at y = 0, its middle at x = 0.
#
# build() returns the mesh builders by detail class:
#   core  every level (walls, roofs, cornices, ground, big props)      near  the near and the mid level (joinery, balusters, columns)
#   fine  the near level only (small clutter, carvings, wires)        far   the far level only (cheap stand-ins: flat shutters, panels)
#   chain the chain-link mesh (cut out with a texture in the game; near and mid)
import math, os, random, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'buildings'))
for m in ('geo', 'parts', 'ornament'):
    sys.modules.pop(m, None)
from geo import MB, Frame, V, box, prism, lathe, sweep, arch_outline, arch_top, ring, offset_outline, bulge, arc_pts
import parts as P
import ornament as orn

P.LOD['game'] = True      # lighter balusters, louvres, brackets and scrolls
orn.Q['res'] = 1.7        # carvings at a coarser height-map step (about 2 cm)

# ---------------------------------------------------------------- the plan
MAIN = dict(x0=-6.5, x1=6.5, y0=0.0, y1=12.0)
PLINTH, G1, U1, CORN, PAR = 0.9, 5.6, 9.6, 10.35, 11.35            # heights: floor, first floor, cornice, parapet top
LEFT = dict(x0=-11.6, x1=-6.5, y0=1.0, y1=12.0, top=5.6)
RIGHT = dict(x0=6.5, x1=12.6, y0=2.0, y1=12.0, g=0.6, u=4.8, corn=8.6)
ANNEX = dict(x0=7.2, x1=14.0, y0=-5.5, y1=2.0, h=3.3)
SHACK = dict(x0=-17.0, x1=-12.8, y0=2.4, y1=10.0)
LOT = dict(x0=-17.9, x1=15.4, y0=-12.4, y1=17.4)                    # the yard's ground; the front wall stands on y0 + 0.25
PORT = dict(x0=-5.6, x1=5.6, y0=-3.6)                               # the portico podium (to the main block's front)
COLS = (-5.15, -4.35, -1.55, 1.55, 4.35, 5.15)
COL_Y = -3.15


def frame_front(x0, y):       # facing the street (-y); u runs +x
    return Frame((x0, y, 0), (1, 0, 0), (0, -1, 0))


def frame_back(x1, y):        # facing +y; u runs -x from x1
    return Frame((x1, y, 0), (-1, 0, 0), (0, 1, 0))


def frame_left(x, y1):        # facing -x; u runs -y from y1 (towards the street)
    return Frame((x, y1, 0), (0, -1, 0), (-1, 0, 0))


def frame_right(x, y0):       # facing +x; u runs +y from y0
    return Frame((x, y0, 0), (0, 1, 0), (1, 0, 0))


class Kit:
    def __init__(self):
        self.core, self.near, self.fine, self.far, self.chain = (MB('Q_core'), MB('Q_near'), MB('Q_fine'), MB('Q_far'), MB('Q_chain'))
        self.solids = []          # [x0, y0, x1, y1, top, on map] in this frame
        self.decks = []           # [x0, y0, x1, y1, height]: ground to walk on above the yard (the portico's floor, its steps)

    def all(self):
        return {'core': self.core, 'near': self.near, 'fine': self.fine, 'far': self.far, 'chain': self.chain}


def op(u0, u1, z0, zs, kind='flat', rise=None, **kw):
    d = dict(u0=u0, u1=u1, z0=z0, zs=zs, kind=kind, rise=rise)
    d.update(kw)
    return d


# ---------------------------------------------------------------- walls with openings
def wall_row(K, F, u0, u1, z0, z1, ops, mat, rev, depth=0.38, rooms=True):
    """A band of wall from u0 to u1, z0 to z1, with its openings (cells split half way between them) and the rooms behind."""
    ops = sorted(ops, key=lambda o: o['u0'])
    if not ops:
        P.quad(K.core, F, u0, u1, z0, z1, mat)
        return
    b = [u0] + [(ops[i]['u1'] + ops[i + 1]['u0']) / 2 for i in range(len(ops) - 1)] + [u1]
    for i, o in enumerate(ops):
        P.wall_cell(K.core, F, b[i], b[i + 1], z0, z1, o, mat, rev, depth, room=rooms)


def joinery(K, F, o, rnd, trim, wood='wood', door='door'):
    """What fills an opening: louvred persianas (some open, some lost), a panelled door, an iron grille; the far level's flat leaves."""
    t = o.get('fill', 'win')
    ol = arch_outline(o['u0'], o['u1'], o['z0'], o['zs'], o['kind'], o['rise'])
    if t == 'win':
        P.window_joinery(K.near, K.near, K.near, F, o, rnd, curtain=True, leaf_mat=wood)
    elif t == 'door':
        if door == 'door':
            P.door_joinery(K.near, K.near, F, o, rnd, open_=False)
        else:                    # the same door in another paint: built aside, its materials renamed
            tmp = MB('tmp')
            P.door_joinery(tmp, tmp, F, o, rnd, open_=False)
            for f, m in zip(tmp.f, tmp.fm):
                K.near.add([tmp.v[i] for i in f], [tuple(range(len(f)))], door if tmp.mats[m] == 'door' else tmp.mats[m])
    elif t == 'lost':            # the joinery gone: a bare frame and a dark room behind
        fw = 0.07
        ring(K.near, F, ol, offset_outline(ol, -fw), -0.26, -0.16, wood)
    elif t == 'grille':          # glass behind iron bars
        P.quad(K.core, F, o['u0'], o['u1'], o['z0'], arch_top(o['u0'], o['u1'], o['zs'], o['kind'], o['rise']), 'glass', w=-0.2)
        n = max(3, int((o['u1'] - o['u0']) / 0.13))
        for i in range(1, n):
            u = o['u0'] + (o['u1'] - o['u0']) * i / n
            P.bar(K.near, F, (u, o['z0'] + 0.02), (u, o['zs'] - 0.02), 0.022, -0.06, -0.03, 'rust')
        for z in (o['z0'] + 0.25, o['zs'] - 0.25):
            P.bar(K.near, F, (o['u0'] + 0.02, z), (o['u1'] - 0.02, z), 0.04, -0.07, -0.02, 'rust')
    elif t == 'steel':           # a plate steel door, painted and rusting
        P.quad(K.core, F, o['u0'], o['u1'], o['z0'], o['zs'], 'steel', w=-0.12)
        for z in (o['z0'] + 0.3, (o['z0'] + o['zs']) / 2, o['zs'] - 0.3):
            box(K.near, F, o['u0'] + 0.05, o['u1'] - 0.05, -0.12, -0.09, z - 0.03, z + 0.03, 'steel')
    # the far level: closed leaves flush in the opening (a door: the door's wood)
    if t in ('win', 'door'):
        top = arch_top(o['u0'], o['u1'], o['zs'], o['kind'], o['rise'])
        P.quad(K.far, F, o['u0'], o['u1'], o['z0'], o['zs'], door if t == 'door' else wood, w=-0.2)
        if o['kind'] != 'flat':
            pts = [p for p in ol[2:]]
            K.far.add([F(u, -0.2, z) for u, z in pts], [tuple(range(len(pts)))], 'glass')
    if o.get('surround', True) and trim:
        P.surround(K.core, F, o, P.ARCHITRAVE, skip_bottom=True, mat=trim)


def sill(K, F, o, mat, consoles=False):
    u0, u1, z = o['u0'] - 0.16, o['u1'] + 0.16, o['z0']
    box(K.core, F, u0, u1, 0, 0.14, z - 0.1, z, mat)
    box(K.core, F, u0 + 0.03, u1 - 0.03, 0, 0.1, z - 0.17, z - 0.1, mat)
    if consoles:
        for u in (u0 + 0.12, u1 - 0.12):
            box(K.near, F, u - 0.06, u + 0.06, 0, 0.12, z - 0.42, z - 0.17, mat)


def pediment(K, F, o, mat, kind='tri', orn_mat=None):
    """Over a window: a ledge on a frieze, then a triangular or segmental pediment (raking cornice and tympanum)."""
    u0, u1 = o['u0'] - 0.32, o['u1'] + 0.32
    zb = arch_top(o['u0'], o['u1'], o['zs'], o['kind'], o['rise']) + 0.2
    box(K.core, F, o['u0'] - 0.18, o['u1'] + 0.18, 0, 0.1, zb - 0.22, zb, mat)                  # frieze
    box(K.core, F, u0, u1, 0, 0.26, zb, zb + 0.12, mat)                                         # ledge
    cu = (u0 + u1) / 2
    if kind == 'tri':
        h = (u1 - u0) * 0.26
        prism(K.core, F, [(u0 + 0.06, zb + 0.12), (u1 - 0.06, zb + 0.12), (cu, zb + 0.12 + h)], 0, 0.12, mat)
        for a, b in (((u0, zb + 0.12), (cu, zb + 0.12 + h + 0.05)), ((cu, zb + 0.12 + h + 0.05), (u1, zb + 0.12))):
            P.bar(K.core, F, a, b, 0.11, 0, 0.24, mat)
    else:                                                                                        # segmental
        rise = (u1 - u0) * 0.2
        arc = arch_outline(u0, u1, zb + 0.12, zb + 0.12, 'seg', rise, n=14)[2:]
        prism(K.core, F, arc, 0, 0.12, mat)
        top = arc
        for a, b in zip(top[:-1], top[1:]):
            P.bar(K.core, F, a, b, 0.12, 0, 0.25, mat)
        if orn_mat:
            hm = orn.keystone(0.36, 0.5)
            orn.emit(K.fine, F, hm, orn_mat, cu, zb - 0.32, w0=0.1, depth=1.0)


def pilaster(K, F, u, z0, z1, mat, wd=0.56):
    hw = wd / 2
    box(K.core, F, u - hw - 0.05, u + hw + 0.05, 0, 0.16, z0, z0 + 0.22, mat)
    box(K.core, F, u - hw, u + hw, 0, 0.11, z0 + 0.22, z1 - 0.3, mat)
    for i in range(4):   # flutes as fillets
        uu = u - hw + 0.1 + (wd - 0.2) * (i + 0.5) / 4
        box(K.near, F, uu - 0.022, uu + 0.022, 0.11, 0.125, z0 + 0.45, z1 - 0.5, mat)
    box(K.core, F, u - hw - 0.04, u + hw + 0.04, 0, 0.15, z1 - 0.3, z1 - 0.18, mat)
    box(K.core, F, u - hw - 0.07, u + hw + 0.07, 0, 0.18, z1 - 0.18, z1, mat)


# ---------------------------------------------------------------- mouldings
CORNICE = [(0.0, 0.0), (0.06, 0.0), (0.06, 0.26), (0.1, 0.3), (0.1, 0.36), (0.16, 0.36)] + \
          P.quarter((0.16, 0.36), (0.3, 0.46), 4, True) + [(0.3, 0.5), (0.58, 0.52), (0.6, 0.6), (0.62, 0.6), (0.62, 0.68),
                                                            (0.66, 0.7), (0.66, 0.75), (0.0, 0.75)]
STRING = [(0.0, 0.0), (0.08, 0.0), (0.08, 0.05), (0.14, 0.1), (0.14, 0.22), (0.18, 0.26), (0.18, 0.3), (0.0, 0.3)]
COPING = [(0.06, 0.0), (0.06, 0.08), (0.1, 0.1), (0.1, 0.16), (-0.34, 0.16), (-0.34, 0.1), (-0.3, 0.08), (-0.3, 0.0)]
PLINTH_P = [(0.0, 0.0), (0.12, 0.0), (0.12, -0.0)]


def rect_path(x0, y0, x1, y1):
    """Closed plan loop, counter-clockwise seen from above, so the sweep's outward normal (left of the walk) points out... reversed."""
    return [(x0, y0), (x0, y1), (x1, y1), (x1, y0)]   # clockwise: left of the walking direction is outside


def parapet(K, path, z0, h, mat, closed=True, thick=0.24):
    sweep(K.core, path, [(0.0, 0.0), (0.0, h), (-thick, h), (-thick, 0.0)], mat, z0=z0, closed=closed)
    sweep(K.core, path, COPING, mat, z0=z0 + h, closed=closed)


def pedestal(K, x, y, z0, h, mat, w=0.66):
    F = Frame((x, y, 0), (1, 0, 0), (0, -1, 0))
    hw = w / 2
    box(K.core, F, -hw - 0.04, hw + 0.04, -hw - 0.04, hw + 0.04, z0, z0 + 0.14, mat)
    box(K.core, F, -hw, hw, -hw, hw, z0 + 0.14, z0 + h - 0.16, mat)
    box(K.core, F, -hw - 0.06, hw + 0.06, -hw - 0.06, hw + 0.06, z0 + h - 0.16, z0 + h, mat)
    box(K.near, F, -hw + 0.08, hw - 0.08, hw, hw + 0.02, z0 + 0.3, z0 + h - 0.3, mat)     # a sunk panel's frame (raised fillet)


# ---------------------------------------------------------------- columns
def fluted_column(mb, x, y, z0, z1, mat, r0=0.25, r1=0.215, flutes=16, seg=48, rings=6):
    """A fluted shaft with a little entasis, an Attic base and a bell capital with an abacus (the carving on the level near)."""
    F = Frame((x, y, 0), (1, 0, 0), (0, -1, 0))
    base = [(0.0, 0.0), (0.36, 0.0), (0.36, 0.1), (0.34, 0.12), (0.34, 0.16), (0.31, 0.2), (0.3, 0.24), (0.27, 0.27),
            (0.29, 0.3), (0.28, 0.33), (r0 + 0.02, 0.35), (r0 + 0.02, 0.38)]
    box(mb, F, -0.38, 0.38, -0.38, 0.38, z0, z0 + 0.12, mat)                                     # plinth block
    lathe(mb, F, base, 20, mat, z=z0 + 0.12)
    zs0, zs1 = z0 + 0.5, z1 - 0.48
    Pts, faces = [], []
    for k in range(rings + 1):
        t = k / rings
        r = r0 + (r1 - r0) * t - 0.012 * math.sin(math.pi * t) * 0     # straight taper (entasis too small to see)
        r = r0 + (r1 - r0) * t + 0.01 * math.sin(math.pi * min(1, t * 1.5))
        z = zs0 + (zs1 - zs0) * t
        for j in range(seg):
            a = 2 * math.pi * j / seg
            rr = r - 0.02 * max(0.0, math.cos(flutes * a)) ** 2
            Pts.append(F(math.cos(a) * rr, math.sin(a) * rr, z))
    for k in range(rings):
        for j in range(seg):
            j1 = (j + 1) % seg
            faces.append((k * seg + j, k * seg + j1, (k + 1) * seg + j1, (k + 1) * seg + j))
    mb.add(Pts, faces, mat)
    lathe(mb, F, [(r0 + 0.01, 0.0), (r0 + 0.03, 0.03), (r0 + 0.03, 0.08), (r0 + 0.01, 0.12)], 20, mat, z=zs0 - 0.12, cap=False)
    lathe(mb, F, [(r1 + 0.02, 0.0), (r1 + 0.04, 0.03), (r1 + 0.02, 0.06)], 20, mat, z=zs1 - 0.02, cap=False)
    bell = [(r1, 0.0), (r1 + 0.02, 0.08), (r1 + 0.06, 0.2), (r1 + 0.12, 0.3), (r1 + 0.16, 0.34)]
    lathe(mb, F, bell, 20, mat, z=zs1 + 0.04)
    box(mb, F, -0.33, 0.33, -0.33, 0.33, z1 - 0.1, z1, mat)                                       # abacus
    box(mb, F, -0.3, 0.3, -0.3, 0.3, z1 - 0.14, z1 - 0.1, mat)


def column_far(mb, x, y, z0, z1, mat):
    F = Frame((x, y, 0), (1, 0, 0), (0, -1, 0))
    box(mb, F, -0.38, 0.38, -0.38, 0.38, z0, z0 + 0.3, mat)
    lathe(mb, F, [(0.25, 0.0), (0.22, z1 - z0 - 0.75), (0.36, z1 - z0 - 0.4)], 8, mat, z=z0 + 0.3, cap=False)
    box(mb, F, -0.33, 0.33, -0.33, 0.33, z1 - 0.12, z1, mat)


def capital_carving(mb, x, y, z, mat):
    for k in range(4):
        a = k * math.pi / 2
        F = Frame((x, y, 0), (math.cos(a), math.sin(a), 0), (math.sin(a), -math.cos(a), 0))
        hm = orn.capital(0.5, 0.3)
        orn.emit(mb, F, hm, mat, 0.0, z, w0=0.26, depth=1.0)


# ---------------------------------------------------------------- vegetation, rubble, props
def shrub(mb, x, y, z, r, rnd, mat='veg', n=7, flat=0.6):
    """A clump of weeds: a few squashed, jittered balls."""
    for i in range(n):
        a = rnd.uniform(0, 2 * math.pi)
        d = rnd.uniform(0, r * 0.6)
        rr = r * rnd.uniform(0.35, 0.6)
        cx, cy = x + math.cos(a) * d, y + math.sin(a) * d
        cz = z + rr * flat * 0.6
        lat, lon = 4, 6
        Pts = []
        for i_ in range(lat + 1):
            th = math.pi * i_ / lat
            for j in range(lon):
                ph = 2 * math.pi * j / lon
                k = rnd.uniform(0.75, 1.2) if 0 < i_ < lat else 1.0
                Pts.append((cx + rr * k * math.sin(th) * math.cos(ph), cy + rr * k * math.sin(th) * math.sin(ph), cz + rr * flat * math.cos(th)))
        faces = []
        for i_ in range(lat):
            for j in range(lon):
                j1 = (j + 1) % lon
                faces.append((i_ * lon + j, i_ * lon + j1, (i_ + 1) * lon + j1, (i_ + 1) * lon + j))
        mb.add(Pts, faces, mat if rnd.random() < 0.7 else mat + '2')


def rubble(mb, x, y, r, rnd, n=40, z=0.0, h=0.5, mats=('rubble_p', 'brick_p', 'conc_p')):
    """A heap of broken brick and concrete: a low mound and loose pieces on it."""
    # the mound: a squashed dome
    seg, rings_ = 10, 4
    Pts = []
    for i in range(rings_ + 1):
        t = i / rings_
        for j in range(seg):
            a = 2 * math.pi * j / seg
            k = rnd.uniform(0.8, 1.15) if i < rings_ else 0
            rr = r * math.cos(t * math.pi / 2) * k
            Pts.append((x + math.cos(a) * rr, y + math.sin(a) * rr * 0.8, z - 0.05 + h * math.sin(t * math.pi / 2) * (0.85 + 0.3 * rnd.random() if i < rings_ else 1)))
    faces = []
    for i in range(rings_):
        for j in range(seg):
            j1 = (j + 1) % seg
            faces.append((i * seg + j, i * seg + j1, (i + 1) * seg + j1, (i + 1) * seg + j))
    mb.add(Pts, faces, 'rubble')
    for i in range(n):
        a = rnd.uniform(0, 2 * math.pi)
        d = rnd.uniform(0, r) ** 0.8
        px, py = x + math.cos(a) * d, y + math.sin(a) * d * 0.8
        t = min(1.0, d / r)
        pz = z + h * math.cos(t * math.pi / 2) * 0.95
        s = rnd.uniform(0.08, 0.26)
        ang = rnd.uniform(0, math.pi)
        F = Frame((px, py, pz), (math.cos(ang), math.sin(ang), rnd.uniform(-0.3, 0.3)), (-math.sin(ang), math.cos(ang), 0))
        m = rnd.choice(mats)
        if m == 'brick_p':
            box(mb, F, -0.11, 0.11, -0.05, 0.05, -0.03, 0.035, m)
        else:
            box(mb, F, -s, s * rnd.uniform(0.5, 1.0), -s * 0.6, s * 0.7, -0.04, s * rnd.uniform(0.3, 0.6), m)


def drum(mb, x, y, z=0.0, tipped=False, rot=0.0, mat='rust'):
    prof = [(0.0, 0.0), (0.29, 0.0), (0.29, 0.02), (0.3, 0.03), (0.3, 0.29), (0.31, 0.3), (0.3, 0.31), (0.3, 0.57),
            (0.31, 0.58), (0.3, 0.59), (0.3, 0.86), (0.29, 0.88), (0.0, 0.88)]
    if not tipped:
        lathe(mb, Frame((x, y, 0), (1, 0, 0), (0, -1, 0)), prof, 14, mat, z=z)
    else:
        F = Frame((x, y, z + 0.3), (0, 0, 1), (math.cos(rot), math.sin(rot), 0), (-math.sin(rot), math.cos(rot), 0))
        lathe(mb, F, prof, 14, mat, z=-0.44)


def blocks(mb, x, y, rot, rows, rnd):
    """Stacked hollow concrete blocks (40 x 20 x 20)."""
    F = Frame((x, y, 0), (math.cos(rot), math.sin(rot), 0), (-math.sin(rot), math.cos(rot), 0))
    for r_ in range(rows):
        n = 3 - (r_ // 2)
        for i in range(n):
            if rnd.random() < 0.15:
                continue
            u = i * 0.41 + (0.2 if r_ % 2 else 0) + rnd.uniform(-0.02, 0.02)
            box(mb, F, u, u + 0.4, 0, 0.2, r_ * 0.2, r_ * 0.2 + 0.195, 'conc_raw')


def ladder(mb, a, b, mat='wood_old', w=0.48, step=0.3):
    a, b = V(a), V(b)
    d = (b - a)
    L = d.length
    d.normalize()
    side = V((1, 0, 0)) if abs(d.x) < 0.9 else V((0, 1, 0))
    side = (side - d * side.dot(d)).normalized()
    for s in (-1, 1):
        o = a + side * (s * w / 2)
        P.tube(mb, [o, o + d * L], 0.03, mat, 4)
    n = int(L / step)
    for i in range(1, n):
        p = a + d * (L * i / n)
        P.tube(mb, [p - side * (w / 2), p + side * (w / 2)], 0.018, mat, 4)


def sag(p0, p1, droop, n=10):
    p0, p1 = V(p0), V(p1)
    return [p0.lerp(p1, i / n) - V((0, 0, droop * 4 * (i / n) * (1 - i / n))) for i in range(n + 1)]


def pole(K, x, y, h=8.6, arm=True):
    F = Frame((x, y, 0), (1, 0, 0), (0, -1, 0))
    lathe(K.core, F, [(0.15, 0.0), (0.12, h)], 8, 'pole', cap=True)
    if arm:
        box(K.core, F, -0.9, 0.9, -0.06, 0.06, h - 0.6, h - 0.48, 'pole')
        for u in (-0.75, -0.25, 0.25, 0.75):
            lathe(K.near, F, [(0.0, 0.0), (0.04, 0.0), (0.05, 0.05), (0.035, 0.12), (0.0, 0.14)], 8, 'insul', u=u, z=h - 0.48)
    return [F(u, 0, h - 0.34) for u in (-0.75, -0.25, 0.25, 0.75)]


# ---------------------------------------------------------------- the car: a 1960s four-door sedan, stripped, on blocks
def car(K, x, y, rot, rnd):
    F = Frame((x, y, 0), (math.cos(rot), math.sin(rot), 0), (-math.sin(rot), math.cos(rot), 0))
    lift = 0.12        # on blocks: no wheels
    L2, W2 = 2.12, 0.82
    # body: side outline (u along, z up), extruded across
    side = [(-L2, 0.36), (-L2 + 0.05, 0.62), (-L2 + 0.6, 0.72), (-1.0, 0.78), (-0.55, 1.28), (0.75, 1.3), (1.15, 0.8),
            (L2 - 0.4, 0.75), (L2, 0.66), (L2 - 0.02, 0.36), (1.6, 0.3), (1.55, 0.52), (1.32, 0.66), (0.92, 0.66), (0.72, 0.5),
            (0.7, 0.3), (-0.9, 0.3), (-0.92, 0.52), (-1.12, 0.66), (-1.52, 0.66), (-1.72, 0.52), (-1.76, 0.3)]
    side = [(u, z + lift) for u, z in side]
    prism(K.core, F, side, -W2, W2, 'car')
    # glass: windscreen, rear screen and the side windows, just proud of the body
    for (a, b, c, d) in (((-0.97, 0.83), (-0.58, 1.24), (0.72, 1.26), (1.1, 0.83)),):
        for w in (W2 + 0.015, -W2 - 0.015):
            K.core.add([F(u, w, z + lift) for u, z in ((a[0] + 0.08, a[1] + 0.02), (b[0] + 0.05, b[1] - 0.03), (c[0] - 0.05, c[1] - 0.03), (d[0] - 0.08, d[1] + 0.02))], [(0, 1, 2, 3)], 'glass')
    for u0, u1, za, zb in ((-1.0, -0.56, 0.8, 1.27), (0.74, 1.13, 1.27, 0.8)):
        du = -0.015 if u0 < 0 else 0.015          # just proud of the sloping body (front screen faces -u, the rear one +u)
        K.core.add([F(u0 + du, w, za + lift + 0.012) for w in (-W2 + 0.1, W2 - 0.1)] +
                   [F(u1 + du, w, zb + lift + 0.012) for w in (W2 - 0.1, -W2 + 0.1)], [(0, 1, 2, 3)], 'glass')
    # chrome bumpers, grille, lamps
    for u, s in ((-L2 - 0.04, -1), (L2 + 0.03, 1)):
        box(K.core, F, u - 0.05, u + 0.05, -W2 - 0.04, W2 + 0.04, 0.34 + lift, 0.46 + lift, 'chrome')
    box(K.near, F, -L2 - 0.012, -L2 + 0.01, -0.55, 0.55, 0.47 + lift, 0.6 + lift, 'chrome')        # the grille (the nose is at -u)
    for w in (-0.62, 0.62):
        lathe(K.near, Frame(F(-L2 + 0.01, w, 0.55 + lift), F.N, F.Z, -F.X), [(0, 0), (0.075, 0), (0.07, 0.02), (0, 0.03)], 10, 'chrome', cap=True)
        box(K.near, F, L2 - 0.01, L2 + 0.012, w - 0.09, w + 0.09, 0.52 + lift, 0.64 + lift, 'lamp_r')
    # the wheel wells dark, two wheels left on the far side, the rest on blocks
    for u in (-1.32, 1.12):
        for w in (-W2 + 0.2, W2 - 0.2):
            box(K.core, F, u - 0.18, u + 0.18, w - 0.2, w + 0.2, 0.0, 0.3 + lift - 0.02, 'conc_raw')
    for u in (-1.32,):
        lathe(K.near, Frame(F(u, -W2 + 0.12, 0.33), F.X, F.Z, F.N), [(0, -0.1), (0.3, -0.1), (0.33, -0.06), (0.33, 0.06), (0.3, 0.1), (0, 0.1)], 14, 'tyre')
    # a tyre on the ground beside it
    lathe(K.near, Frame(F(0.2, W2 + 0.9, 0.0), F.X, F.N, F.Z), [(0.18, 0.0), (0.33, 0.0), (0.34, 0.05), (0.34, 0.15), (0.33, 0.2), (0.18, 0.2), (0.18, 0.0)], 14, 'tyre', cap=False)
    K.solids.append(_box_of(F, -L2 - 0.1, L2 + 0.1, -W2 - 0.05, W2 + 0.05, 1.45))


def _box_of(F, u0, u1, w0, w1, h, on_map=0):
    pts = [F(u, w, 0) for u in (u0, u1) for w in (w0, w1)]
    xs, ys = [p.x for p in pts], [p.y for p in pts]
    return [min(xs), min(ys), max(xs), max(ys), h, on_map]


# ---------------------------------------------------------------- the house
def main_block(K, rnd):
    x0, x1, y0, y1 = MAIN['x0'], MAIN['x1'], MAIN['y0'], MAIN['y1']
    W, D = x1 - x0, y1 - y0
    T, O = 'trimM', 'ornM'
    # ---- the front (behind the portico)
    F = frame_front(x0, y0)
    wall_row(K, F, 0, W, 0, PLINTH, [], 'baseM', 'revealM')
    gops = [op(2.2, 3.5, PLINTH + 0.55, 4.3, 'seg', 0.3, fill='win'),
            op(W / 2 - 0.95, W / 2 + 0.95, PLINTH, 4.15, 'round', fill='door'),
            op(W - 3.5, W - 2.2, PLINTH + 0.55, 4.3, 'seg', 0.3, fill='lost')]
    wall_row(K, F, 0, W, PLINTH, G1, gops, 'wallM', 'revealM')
    for o in gops:
        joinery(K, F, o, rnd, T)
    uops = [op(2.05, 3.35, G1 + 0.5, 8.45, fill='win'), op(W / 2 - 0.95, W / 2 + 0.95, G1 + 0.16, 8.2, 'seg', 0.22, fill='win'),
            op(W - 3.35, W - 2.05, G1 + 0.5, 8.45, fill='lost')]
    wall_row(K, F, 0, W, G1, U1, uops, 'wallM', 'revealM')
    for o, kind in zip(uops, ('tri', 'seg', 'tri')):
        joinery(K, F, o, rnd, T)
        pediment(K, F, o, T, kind, O if kind == 'seg' else None)
        if o['z0'] > G1 + 0.2:
            sill(K, F, o, T, consoles=True)
    for u in (0.3, 4.3, W - 4.3, W - 0.3):
        pilaster(K, F, u, G1, U1, T)
    # ---- the sides: the left over the one-storey wing, the right over the two-storey wing; their lower parts are inside the wings
    FL = frame_left(x0, y1)
    vis = D - (LEFT['y0'] - y0)              # (the ground floor of this side is inside the left wing but for the strip in front of it)
    wall_row(K, FL, vis, D, 0, PLINTH, [], 'baseM', 'revealM')
    wall_row(K, FL, vis, D, PLINTH, G1, [], 'wallM', 'revealM')
    lops = [op(2.6, 3.8, G1 + 0.6, 8.5, fill='win'), op(6.6, 7.8, G1 + 0.6, 8.5, fill='win'), op(10.2, 11.0, G1 + 0.6, 8.0, fill='lost')]
    wall_row(K, FL, 0, D, G1, U1, lops, 'wallM', 'revealM')
    for o in lops:
        joinery(K, FL, o, rnd, T)
        sill(K, FL, o, T)
    FR = frame_right(x1, y0)
    wall_row(K, FR, 0, RIGHT['y0'] - y0, 0, U1, [], 'wallM', 'revealM')          # in front of the right wing
    wall_row(K, FR, RIGHT['y0'] - y0, D, RIGHT['corn'] + 0.38, U1, [], 'wallM', 'revealM')   # over its roof (the rest is inside it)
    # ---- the back: plain, smaller openings, a back door
    FB = frame_back(x1, y1)
    wall_row(K, FB, 0, W, 0, PLINTH, [], 'baseM', 'revealM')
    bops = [op(2.0, 3.1, PLINTH + 0.7, 3.9, fill='win'), op(5.9, 7.0, PLINTH, 3.7, fill='door'), op(9.8, 10.9, PLINTH + 0.7, 3.9, fill='lost')]
    wall_row(K, FB, 0, W, PLINTH, G1, bops, 'wallM', 'revealM')
    for o in bops:
        joinery(K, FB, o, rnd, None)
    bu = [op(2.0, 3.1, G1 + 0.7, 8.2, fill='win'), op(5.95, 7.05, G1 + 0.7, 8.2, fill='win'), op(9.8, 10.9, G1 + 0.7, 8.2, fill='win')]
    wall_row(K, FB, 0, W, G1, U1, bu, 'wallM', 'revealM')
    for o in bu:
        joinery(K, FB, o, rnd, None)
        sill(K, FB, o, T)
    # ---- the string course at the first floor (front and left), the cornice all round, the parapet, the roof
    sweep(K.core, [(x1, y0), (x0, y0), (x0, y1)], STRING, T, z0=G1 - 0.3)
    loop = rect_path(x0, y0, x1, y1)
    sweep(K.core, loop, CORNICE, T, z0=U1, closed=True)
    # modillions under the corona along the front and the left
    for (ax, ay), (bx, by), nx, ny in (((x0, y0), (x1, y0), 0, -1), ((x0, y1), (x0, y0), -1, 0)):
        L = math.hypot(bx - ax, by - ay)
        n = int(L / 0.42)
        for i in range(1, n):
            t = i / n
            px, py = ax + (bx - ax) * t, ay + (by - ay) * t
            Fm = Frame((px, py, 0), ((bx - ax) / L, (by - ay) / L, 0), (nx, ny, 0))
            box(K.near, Fm, -0.06, 0.06, 0.1, 0.5, U1 + 0.36, U1 + 0.5, 'trimB')
    # the parapet: broken off over the right-hand corner of the front, a stump of brick left
    gap = (x1 - 2.6, x1 - 0.9)
    pz = CORN
    parapet(K, [(gap[0], y0), (x0, y0), (x0, y1), (x1, y1), (x1, y0 + 2.2)], pz, PAR - pz, T, closed=False)
    parapet(K, [(x1, y0 + 1.3), (x1, y0), (gap[1], y0)], pz, PAR - pz, T, closed=False)
    rubble(K.fine, x1 - 1.9, y0 + 1.2, 0.9, rnd, n=14, z=CORN - 0.05, h=0.25)
    # pedestals over the pilasters and at the corners, the crest in the middle
    for u in (0.3, 4.3, W - 4.3):
        pedestal(K, x0 + u, y0 - 0.12, pz, 1.25, T)
    pedestal(K, x0 + 0.2, y1 - 0.2, pz, 1.25, T)
    crest(K, (x0 + x1) / 2, y0 - 0.1, PAR, T, O)
    # the roof: a flat slab inside the parapet, tar and puddles; a water tank on a stand and a stair hut
    K.core.add([(x0 + 0.2, y0 + 0.2, CORN - 0.05), (x1 - 0.2, y0 + 0.2, CORN - 0.05), (x1 - 0.2, y1 - 0.2, CORN - 0.05), (x0 + 0.2, y1 - 0.2, CORN - 0.05)], [(0, 1, 2, 3)], 'roof')
    Ft = Frame((x0 + 3.0, y1 - 3.0, 0), (1, 0, 0), (0, -1, 0))
    for u, w in ((-0.6, -0.6), (0.6, -0.6), (0.6, 0.6), (-0.6, 0.6)):
        box(K.core, Ft, u - 0.08, u + 0.08, w - 0.08, w + 0.08, CORN - 0.05, CORN + 1.0, 'conc_raw')
    box(K.core, Ft, -0.8, 0.8, -0.8, 0.8, CORN + 1.0, CORN + 1.12, 'conc_raw')
    lathe(K.core, Ft, [(0.0, 0.0), (0.72, 0.0), (0.74, 0.05), (0.74, 1.2), (0.7, 1.26), (0.2, 1.36), (0.0, 1.37)], 16, 'tank', z=CORN + 1.12)
    P.tube(K.near, [Ft(0.5, 0.6, CORN + 1.3), Ft(0.5, 1.2, CORN + 1.3), Ft(0.5, 1.2, CORN - 0.05)], 0.03, 'rust', 5)
    hut = Frame((x1 - 3.6, y1 - 3.4, 0), (1, 0, 0), (0, -1, 0))
    box(K.core, hut, 0, 2.4, 0, 2.2, CORN - 0.05, CORN + 2.3, 'wallM')
    box(K.core, hut, -0.1, 2.5, -0.1, 2.3, CORN + 2.3, CORN + 2.42, 'conc_raw')
    P.quad(K.core, hut, 0.7, 1.6, CORN, CORN + 1.95, 'steel', w=0.01)
    shrub(K.fine, x1 - 2.9, y0 + 0.5, CORN, 0.5, rnd)
    K.solids.append([x0, y0, x1, y1, PAR, 1])


def crest(K, cx, y, z0, mat, orn_mat):
    """The attic's crest: a panel with scrolled shoulders and a round top, a medallion in the middle."""
    F = Frame((cx, y, 0), (1, 0, 0), (0, -1, 0))
    out = [(-1.9, 0.0), (1.9, 0.0)]
    # right shoulder: up, a reverse curve in to the round top
    for i in range(1, 9):
        t = i / 8
        out.append((1.9 - 0.75 * (1 - math.cos(math.pi * t)) / 2, 0.42 + 0.5 * t))
    for i in range(0, 17):
        a = math.pi * i / 16
        out.append((1.1 * math.cos(a) * 1.05, 0.95 + 0.65 * math.sin(a)))
    for i in range(0, 8):
        t = 1 - i / 8
        out.append((-1.9 + 0.75 * (1 - math.cos(math.pi * t)) / 2, 0.42 + 0.5 * t))
    out.append((-1.9, 0.42))
    out.insert(2, (1.9, 0.42))
    out = [(u, z0 + z) for u, z in out]
    prism(K.core, F, out, -0.12, 0.16, mat)
    top = out[2:-1]
    for a, b in zip(top[:-1], top[1:]):
        P.bar(K.core, F, a, b, 0.1, -0.14, 0.22, mat)
    for u in (-1.75, 1.75):
        lathe(K.near, F, P.URN, 10, mat, u=u, z=z0 + 0.42)
    lathe(K.core, F, [(0.0, 0.0), (0.12, 0.0), (0.1, 0.18), (0.16, 0.26), (0.05, 0.42), (0.0, 0.46)], 10, mat, z=z0 + 1.6)
    hm = orn.cartouche(1.5, 1.05)
    orn.emit(K.fine, F, hm, orn_mat, 0.0, z0 + 0.32, w0=0.16, depth=1.0)
    P.quad(K.far, F, -0.6, 0.6, z0 + 0.4, z0 + 1.3, orn_mat, w=0.165)


def portico(K, rnd):
    x0, x1, y0 = PORT['x0'], PORT['x1'], PORT['y0']
    T, O = 'trimM', 'ornM'
    # the podium: rusticated walls, a tiled floor; the steps in front
    Ff = frame_front(x0, y0)
    W = x1 - x0
    for z0, z1 in ((0.0, 0.3), (0.3, 0.6), (0.6, PLINTH)):
        n = int(W / 0.9)
        for i in range(n):
            u0, u1 = W * i / n, W * (i + 1) / n
            if u1 > W / 2 - 2.45 and u0 < W / 2 + 2.45:
                continue
            P.rblock(K.core, Ff, u0 + 0.01, u1 - 0.01, z0 + 0.01, z1 - 0.01, 0.05, 0.025, 'baseM')
    for F, L in ((frame_left(x0, 0.0), -y0), (frame_right(x1, y0), -y0)):
        P.quad(K.core, F, 0, L, 0, PLINTH, 'baseM')
    P.quad(K.core, Ff, 0, W, 0, PLINTH, 'baseM', w=0.0)
    K.core.add([(x0, y0, PLINTH), (x1, y0, PLINTH), (x1, 0.0, PLINTH), (x0, 0.0, PLINTH)], [(0, 1, 2, 3)], 'tile')
    sweep(K.core, [(x1, 0.0), (x1, y0), (x0, y0), (x0, 0.0)], [(0.0, -0.02), (0.06, -0.02), (0.06, 0.02), (0.0, 0.02)], 'steps', z0=PLINTH)
    n = 5
    sw = 2.4
    for k in range(1, n):
        zt = PLINTH - PLINTH * k / n
        ya, yb = y0 - 0.32 * (k - 1), y0 - 0.32 * k
        box(K.core, Frame((0, 0, 0), (1, 0, 0), (0, -1, 0)), -sw, sw, -ya, -yb, 0.0, zt, 'steps')
    for s in (-1, 1):   # the cheek walls of the stair
        box(K.core, Frame((0, 0, 0), (1, 0, 0), (0, -1, 0)), s * sw - 0.22, s * sw + 0.22, -y0, -(y0 - 0.32 * (n - 1)) + 0.02, 0.0, PLINTH + 0.12, 'baseM')
    # the columns (paired at the corners), the entablature, the balcony floor
    for x in COLS:
        fluted_column(K.near, x, COL_Y, PLINTH, 5.0, T)
        column_far(K.far, x, COL_Y, PLINTH, 5.0, T)
        capital_carving(K.fine, x, COL_Y, 4.56, O)
    ent = [(x1 - 0.45, 0.0), (x1 - 0.45, COL_Y), (x0 + 0.45, COL_Y), (x0 + 0.45, 0.0)]
    beam = [(-0.36, 0.0), (0.36, 0.0), (0.36, 0.22), (0.39, 0.25), (0.39, 0.62), (0.46, 0.66), (0.5, 0.72), (-0.5, 0.72), (-0.46, 0.66), (-0.36, 0.62)]
    # (the profile is symmetric about the path, so the walking direction does not matter)
    sweep(K.core, ent, [(w, z) for w, z in beam], T, z0=5.0)
    zt = 5.0 + 0.72
    K.core.add([(x0, y0 + 0.02, zt + 0.012), (x1, y0 + 0.02, zt + 0.012), (x1, 0.0, zt + 0.012), (x0, 0.0, zt + 0.012)], [(0, 1, 2, 3)], 'tile')
    K.core.add([(x0 + 0.85, y0 + 0.4, 5.32), (x1 - 0.85, y0 + 0.4, 5.32), (x1 - 0.85, 0.0, 5.32), (x0 + 0.85, 0.0, 5.32)], [(0, 1, 2, 3)], 'soffit')
    sweep(K.core, [(x1, 0.0), (x1, y0), (x0, y0), (x0, 0.0)], [(0.0, -0.3), (0.06, -0.3), (0.06, -0.06), (0.12, -0.02), (0.12, 0.02), (0.0, 0.02)], T, z0=zt)
    # a frieze of carved panels over the columns' front beam (near: carving)
    for u in (-3.0, 0.0, 3.0):
        hm = orn.rinceau(2.2, 0.26)
        orn.emit(K.fine, Frame((u, COL_Y - 0.39, 0), (1, 0, 0), (0, -1, 0)), hm, O, 0.0, 5.32, w0=0.0, depth=0.6)
    # the balustrade on the balcony: a stretch fallen at the front, patched with an iron pipe; posts over the columns
    b = zt + 0.02
    xa, xb = x0 + 0.25, x1 - 0.25
    ya = y0 + 0.25
    runs = [([(xb, -0.05), (xb, ya)], [0.0]), ([(xb, ya), (1.75, ya)], [2.3]), ([(-1.0, ya), (xa, ya)], [2.6]), ([(xa, ya), (xa, -0.05)], [0.0])]
    for path, posts in runs:
        P.baluster_run(K.near, path, b, 1.0, 'trimB', posts=posts, seg=8)
        sweep(K.far, path, [(-0.1, 0.0), (0.1, 0.0), (0.1, 1.0), (-0.1, 1.0)], T, z0=b)
    # the pipe across the gap, tied to the stumps of the posts with wire
    P.tube(K.near, [(1.75, ya, b + 0.85), (0.4, ya - 0.02, b + 0.8), (-1.0, ya, b + 0.86)], 0.024, 'rust', 6)
    rubble(K.fine, 0.3, ya + 0.3, 0.7, rnd, n=10, z=b, h=0.15)
    # broken balusters lying in the yard below
    for i in range(3):
        F = Frame((0.6 + i * 0.45, y0 - 2.3 - i * 0.2, 0.09), (0.3, 0.95, 0), (0, 0, 1), (-0.95, 0.3, 0))
        lathe(K.fine, F, [(r, h * 0.9) for r, h in P.BALUSTER_G], 8, 'trimB')
    # weeds on the balcony and the entablature
    for x, y, r in ((-4.9, ya + 0.3, 0.55), (4.6, ya + 0.6, 0.45), (0.5, ya + 0.2, 0.35)):
        shrub(K.fine, x, y, b, r, rnd)
    shrub(K.fine, -5.0, COL_Y, 5.72 + 0.02, 0.3, rnd)
    # the ladder up to the upper floor's left window, standing on the balcony
    ladder(K.near, (-3.9, -1.25, zt + 0.02), (-3.95, -0.16, U1 - 0.2))
    # the podium and its steps are ground to walk on (decks), the podium's sides beside the stair solid
    K.decks.append([x0, y0, x1, 0.0, PLINTH])
    for k in range(1, n):
        K.decks.append([-sw, y0 - 0.32 * k, sw, y0 - 0.32 * (k - 1), PLINTH - PLINTH * k / n])
    for a_, b_ in ((x0, -sw - 0.22), (sw + 0.22, x1)):
        K.solids.append([a_, y0, b_, y0 + 0.3, PLINTH, 0])
    K.solids.append([x0, y0, x0 + 0.3, 0.0, PLINTH, 0])
    K.solids.append([x1 - 0.3, y0, x1, 0.0, PLINTH, 0])
    for x in COLS:
        K.solids.append([x - 0.3, COL_Y - 0.3, x + 0.3, COL_Y + 0.3, 5.0, 0])


def left_wing(K, rnd):
    x0, x1, y0, y1, top = LEFT['x0'], LEFT['x1'], LEFT['y0'], LEFT['y1'], LEFT['top']
    W, D = x1 - x0, y1 - y0
    T = 'trimL'
    F = frame_front(x0, y0)
    wall_row(K, F, 0, W, 0, PLINTH, [], 'baseM', 'revealL')
    ops = [op(0.75, 1.5, 1.8, 4.0, fill='grille'), op(2.4, 4.0, PLINTH, 3.9, 'round', fill='door')]
    wall_row(K, F, 0, W, PLINTH, top, ops, 'wallL', 'revealL')
    for o in ops:
        joinery(K, F, o, rnd, T, door='door_b')
    # the blue door's own colour on its surround
    P.surround(K.core, F, ops[1], P.ARCHIVOLT, skip_bottom=True, mat='door_b')
    hm = orn.keystone(0.3, 0.45)
    orn.emit(K.fine, F, hm, 'ornM', 3.2, 4.55, w0=0.1)
    # three steps up to the door
    for k in range(3):
        box(K.core, F, 2.2, 4.2, 0.0, 0.3 * (3 - k), 0.3 * k, 0.3 * (k + 1), 'steps')
    FL = frame_left(x0, y1)
    wall_row(K, FL, 0, D, 0, PLINTH, [], 'baseM', 'revealL')
    lops = [op(2.4, 3.6, PLINTH + 0.6, 4.2, 'seg', 0.2, fill='win'), op(6.4, 7.6, PLINTH + 0.6, 4.2, 'seg', 0.2, fill='lost')]
    wall_row(K, FL, 0, D, PLINTH, top, lops, 'wallL', 'revealL')
    for o in lops:
        joinery(K, FL, o, rnd, T)
    FB = frame_back(x1, y1)
    wall_row(K, FB, 0, W, 0, top, [op(1.6, 2.8, PLINTH + 0.6, 4.0, fill='win')], 'wallL', 'revealL')
    joinery(K, FB, op(1.6, 2.8, PLINTH + 0.6, 4.0, fill='win'), rnd, None)
    # the front, the left side and the back of the wing still need their missing piece in front of the main block's side: none
    sweep(K.core, [(x1, y0), (x0, y0), (x0, y1), (x1, y1)], [(0.0, 0.0), (0.12, 0.05), (0.2, 0.18), (0.24, 0.3), (0.0, 0.3)], T, z0=top)
    parapet(K, [(x1, y0), (x0, y0), (x0, y1), (x1, y1)], top + 0.3, 0.75, T, closed=False)
    K.core.add([(x0 + 0.2, y0 + 0.2, top + 0.2), (x1, y0 + 0.2, top + 0.2), (x1, y1 - 0.2, top + 0.2), (x0 + 0.2, y1 - 0.2, top + 0.2)], [(0, 1, 2, 3)], 'roof')
    pedestal(K, x0 + 0.1, y0 - 0.05, top + 0.3, 0.95, T, w=0.5)
    shrub(K.fine, x0 + 1.2, y0 + 0.6, top + 0.3, 0.6, rnd)
    shrub(K.fine, x0 + 0.4, y0 + 4.0, top + 0.3, 0.4, rnd)
    K.solids.append([x0, y0, x1, y1, top + 1.05, 1])


def right_wing(K, rnd):
    x0, x1, y0, y1 = RIGHT['x0'], RIGHT['x1'], RIGHT['y0'], RIGHT['y1']
    g, u, c = RIGHT['g'], RIGHT['u'], RIGHT['corn']
    W, D = x1 - x0, y1 - y0
    T = 'trimR'
    F = frame_front(x0, y0)
    va = ANNEX['x0'] - x0                                          # (behind the annex up to its roof only this strip shows)
    wall_row(K, F, 0, va, 0, u, [], 'wallR', 'revealR')
    wall_row(K, F, va, W, ANNEX['h'] + 0.16, u, [], 'wallR', 'revealR')
    fo = [op(1.9, 3.7, u + 0.55, 7.7, fill='win', shut=True), op(4.6, 5.4, u + 0.9, 7.4, fill='lost')]
    wall_row(K, F, 0, W, u, c, fo, 'wallR', 'revealR')
    rr = random.Random(5)
    rr.random = lambda: 0.1        # closed persianas on the big window (as in the photo)
    joinery(K, F, fo[0], rr, T)
    joinery(K, F, fo[1], rnd, T)
    pediment(K, F, fo[0], T, 'tri')
    sill(K, F, fo[0], T, consoles=True)
    FR = frame_right(x1, y0)
    wall_row(K, FR, 0, D, 0, g, [], 'baseR', 'revealR')
    ro = [op(2.0, 3.1, g + 0.7, 3.7, fill='lost'), op(6.4, 7.5, g + 0.7, 3.7, fill='win')]
    wall_row(K, FR, 0, D, g, u, ro, 'wallR', 'revealR')
    ru = [op(2.0, 3.1, u + 0.55, 7.6, fill='win'), op(6.4, 7.5, u + 0.55, 7.6, fill='win')]
    wall_row(K, FR, 0, D, u, c, ru, 'wallR', 'revealR')
    for o in ro + ru:
        joinery(K, FR, o, rnd, T)
    for o in ru:
        sill(K, FR, o, T)
    FB = frame_back(x1, y1)
    bo = [op(2.4, 3.5, g + 0.7, 3.7, fill='grille')]
    wall_row(K, FB, 0, W, 0, u, bo, 'wallR', 'revealR')
    joinery(K, FB, bo[0], rnd, None)
    wall_row(K, FB, 0, W, u, c, [op(2.4, 3.5, u + 0.55, 7.6, fill='win')], 'wallR', 'revealR')
    joinery(K, FB, op(2.4, 3.5, u + 0.55, 7.6, fill='win'), rnd, None)
    sweep(K.core, [(x0, y1), (x1, y1), (x1, y0), (x0, y0)], STRING, T, z0=u - 0.3)
    sweep(K.core, [(x0, y1), (x1, y1), (x1, y0), (x0, y0)], [(0.0, 0.0), (0.06, 0.0), (0.06, 0.2), (0.16, 0.28), (0.3, 0.4), (0.36, 0.44), (0.36, 0.5), (0.0, 0.5)], T, z0=c)
    parapet(K, [(x0, y1), (x1, y1), (x1, y0), (x0, y0)], c + 0.5, 0.8, T, closed=False)
    K.core.add([(x0, y0 + 0.2, c + 0.4), (x1 - 0.2, y0 + 0.2, c + 0.4), (x1 - 0.2, y1 - 0.2, c + 0.4), (x0, y1 - 0.2, c + 0.4)], [(0, 1, 2, 3)], 'roof')
    pedestal(K, x1 - 0.1, y0 - 0.05, c + 0.5, 1.1, T, w=0.56)
    shrub(K.fine, x1 - 0.8, y0 + 0.2, c + 0.5, 0.5, rnd)
    shrub(K.fine, x0 + 1.0, y0 + 0.15, c + 0.5, 0.35, rnd)
    # a fig sprouting from the wall under the cornice
    shrub(K.fine, x1 + 0.1, y0 + 5.0, c - 0.5, 0.55, rnd, flat=0.9)
    K.solids.append([x0, y0, x1, y1, c + 1.3, 1])


def annex(K, rnd):
    x0, x1, y0, y1, h = ANNEX['x0'], ANNEX['x1'], ANNEX['y0'], ANNEX['y1'], ANNEX['h']
    W, D = x1 - x0, y1 - y0
    F = frame_front(x0, y0)
    fo = [op(1.6, 4.0, 1.0, 2.35, fill='grille', surround=False)]
    wall_row(K, F, 0, W, 0.0, h, fo, 'conc', 'conc_raw', depth=0.22)
    joinery(K, F, fo[0], rnd, None)
    box(K.core, F, 1.45, 4.15, 0, 0.08, 0.85, 1.0, 'conc_raw')                         # a cast sill
    FL = frame_left(x0, y1)
    lo = [op(3.6, 4.6, 0.12, 2.15, fill='steel', surround=False)]
    wall_row(K, FL, 0, D, 0.0, h, lo, 'conc', 'conc_raw', depth=0.22)
    joinery(K, FL, lo[0], rnd, None)
    box(K.core, FL, 3.4, 4.8, 0, 0.6, 0.0, 0.12, 'conc_raw')                            # the door's step
    FR = frame_right(x1, y0)
    wall_row(K, FR, 0, D, 0.0, h, [], 'conc', 'conc_raw')
    FB = frame_back(x1, y1)
    P.quad(K.core, FB, 0, x1 - RIGHT['x1'], 0, h, 'conc')                              # the bit beside the wing
    # the roof slab, thin, overhanging, its edge stained; rebar left for the floor never built
    sl = Frame((x0, y0, 0), (1, 0, 0), (0, -1, 0))
    box(K.core, sl, -0.25, W + 0.25, -D, 0.3, h, h + 0.18, 'conc_raw')
    for (px, py) in ((x0 + 0.1, y0 + 0.1), (x1 - 0.1, y0 + 0.1), (x1 - 0.1, y1 - 0.3), ((x0 + x1) / 2, y0 + 0.1)):
        for dx in (-0.06, 0.06):
            P.tube(K.near, [(px + dx, py, h + 0.18), (px + dx + rnd.uniform(-0.05, 0.05), py + rnd.uniform(-0.05, 0.05), h + 0.18 + rnd.uniform(0.5, 1.0))], 0.008, 'rust', 4, caps=False)
    rubble(K.fine, x0 + 2.0, y0 + 2.5, 0.8, rnd, n=8, z=h + 0.18, h=0.12)
    shrub(K.fine, x1 - 0.4, y0 + 0.3, h + 0.18, 0.45, rnd)
    # a rain-water spout
    P.tube(K.near, [(x1 - 0.2, y0 - 0.1, h + 0.12), (x1 - 0.2, y0 - 0.55, h + 0.05)], 0.04, 'conc_raw', 6)
    K.solids.append([x0, y0, x1, y1, h + 0.18, 1])


def shack(K, rnd):
    """The neighbour's plank shack: boards painted a faded turquoise, a lean-to roof of rusty corrugated tin held down with stones."""
    x0, x1, y0, y1 = SHACK['x0'], SHACK['x1'], SHACK['y0'], SHACK['y1']
    hf, hb = 3.0, 2.5
    W, D = x1 - x0, y1 - y0
    # slab
    box(K.core, Frame((x0, y0, 0), (1, 0, 0), (0, -1, 0)), -0.1, W + 0.1, -D - 0.1, 0.1, 0.0, 0.18, 'conc_raw')
    z0 = 0.18
    def planks(F, L, ha, hb_, ops=()):
        # vertical boards 0.2 m with gaps, the top following the roof slope; a board in an opening is cut above and below it
        n = int(L / 0.2)
        for i in range(n):
            ua, ub = L * i / n, L * (i + 1) / n - 0.012
            top_ = ha + (hb_ - ha) * ((ua + ub) / 2) / L + rnd.uniform(-0.03, 0.03)
            w0 = -0.022 - 0.008 * rnd.random()
            hole = next((o for o in ops if o[0] <= (ua + ub) / 2 <= o[1]), None)
            if hole:
                if hole[2] > z0 + 0.02:
                    box(K.core, F, ua, ub, w0, 0.0, z0, hole[2], 'planks')
                box(K.core, F, ua, ub, w0, 0.0, hole[3], top_, 'planks')
            else:
                box(K.core, F, ua, ub, w0, 0.0, z0, top_, 'planks')
    Ff = frame_front(x0, y0)
    planks(Ff, W, hf, hf, ops=[(0.6, 1.5, z0, 2.25), (2.5, 3.4, 1.2, 2.1)])
    # the door and the window: a board door ajar, a wooden shutter propped open
    box(K.near, Ff, 0.62, 1.48, -0.06, -0.02, z0, 2.2, 'wood_old')
    P.quad(K.core, Ff, 0.6, 1.5, z0, 2.25, 'interior', w=-0.6)
    P.quad(K.core, Ff, 2.5, 3.4, 1.2, 2.1, 'interior', w=-0.6)
    Fw = Frame(Ff(2.5, 0.0, 2.1), Ff.X, (Ff.N * 0.8 - Ff.Z * 0.6).normalized(), (Ff.Z * 0.8 + Ff.N * 0.6).normalized())
    box(K.near, Fw, 0.0, 0.9, -0.02, 0.02, -0.9, 0.0, 'wood_old')
    P.tube(K.near, [Ff(3.3, 0.0, 1.2), Ff(3.3, 0.52, 1.48)], 0.02, 'wood_old', 4)
    planks(frame_left(x0, y1), D, hb, hf)
    planks(frame_right(x1, y0), D, hf, hb)
    planks(frame_back(x1, y1), W, hb, hb)
    # the rooms behind (dark), the roof: corrugated sheets, overlapping, one edge lifting
    box(K.core, Frame((x0, y0, 0), (1, 0, 0), (0, -1, 0)), 0.05, W - 0.05, -D + 0.05, -0.05, z0, z0 + 0.01, 'interior')
    sheets = 4
    for i in range(sheets):
        u0, u1 = -0.35 + (W + 0.7) * i / sheets - 0.05, -0.35 + (W + 0.7) * (i + 1) / sheets
        prof = []
        n = int((u1 - u0) / 0.038)
        for k in range(n + 1):
            u = u0 + (u1 - u0) * k / n
            prof.append((u, 0.018 * math.cos(math.pi * k)))
        ya, yb = y0 - 0.4, y1 + 0.3
        za, zb = hf + 0.1 + i * 0.004, hb + 0.08 + i * 0.004
        Pts = []
        for (u, dz) in prof:
            Pts.append((x0 + u, ya, za + dz))
            Pts.append((x0 + u, yb, zb + dz))
        faces = [(2 * k, 2 * k + 2, 2 * k + 3, 2 * k + 1) for k in range(len(prof) - 1)]
        K.core.add(Pts, faces, 'tin' if i != 2 else 'tin2')
    for (px, py) in ((x0 + 0.8, y0 + 1.0), (x1 - 1.0, y0 + 3.5), (x0 + 2.2, y1 - 1.5)):
        zz = hf + 0.1 + (hb - hf) * (py - y0 + 0.4) / (D + 0.7) + 0.05
        rubble(K.fine, px, py, 0.28, rnd, n=3, z=zz, h=0.12, mats=('conc_p',))
    # a bench, a bucket, a gas bottle
    Fb = frame_front(x0, y0 - 0.4)
    box(K.near, Fb, 2.4, 3.6, 0.0, 0.32, 0.42, 0.46, 'wood_old')
    for u in (2.5, 3.5):
        box(K.near, Fb, u - 0.03, u + 0.03, 0.03, 0.29, 0.0, 0.42, 'wood_old')
    lathe(K.near, Frame((x0 + 0.3, y0 - 0.5, 0), (1, 0, 0), (0, -1, 0)), [(0, 0), (0.12, 0), (0.15, 0.28), (0.14, 0.29), (0.0, 0.29)], 10, 'bucket')
    lathe(K.near, Frame((x1 - 0.3, y0 - 0.3, 0), (1, 0, 0), (0, -1, 0)), [(0, 0), (0.15, 0), (0.15, 0.45), (0.1, 0.55), (0.03, 0.58), (0.03, 0.64), (0, 0.64)], 10, 'gas')
    K.solids.append([x0, y0, x1, y1, hf + 0.15, 1])


def ground_and_walls(K, rnd):
    x0, x1, y0, y1 = LOT['x0'], LOT['x1'], LOT['y0'], LOT['y1']
    # the yard's ground, a grid (so the colour and the occlusion have vertices for the far level)
    nx, ny = 18, 16
    Pts, faces = [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            Pts.append((x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, 0.0))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + 1, a + nx + 2, a + nx + 1))
    K.core.add(Pts, faces, 'dirt')
    # a skirt down from the yard's edge (the game sets the lot on its highest ground and fills below)
    for (ax, ay), (bx, by) in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
        K.core.add([(ax, ay, 0.0), (bx, by, 0.0), (bx, by, -1.2), (ax, ay, -1.2)], [(0, 1, 2, 3)], 'dirt')
    # the path from the gate to the steps: broken concrete slabs
    for j in range(11):
        y = y0 + 0.5 + j * 0.62
        if y > PORT['y0'] - 1.3:
            break
        for i in range(3):
            if rnd.random() < 0.18:
                continue
            if rnd.random() < 0.25:
                continue
            x = -1.4 + i * 0.95 + rnd.uniform(-0.08, 0.08)
            a = rnd.uniform(-0.15, 0.15)
            F = Frame((x, y, 0.0), (math.cos(a), math.sin(a), 0), (-math.sin(a), math.cos(a), 0))
            hu, hv = rnd.uniform(0.25, 0.42), rnd.uniform(0.18, 0.28)        # broken slabs, half sunk in the dirt
            box(K.core, F, -hu, hu, -hv, hv, -0.04, 0.02 + rnd.uniform(-0.008, 0.012), 'steps')
    # the front wall along the street: stucco on block, piers every 3 m, half of it fallen on the left; the gate's piers with caps
    yw = y0 + 0.25
    Fw = Frame((0, yw, 0), (1, 0, 0), (0, -1, 0))
    def wall_run(a, b, h, broken=False):
        if broken:
            n = int((b - a) / 0.5)
            for i in range(n):
                u0, u1 = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
                hh = h * (0.25 + 0.75 * abs(math.sin(i * 1.7 + 0.4))) if 2 < i < n - 1 else h
                box(K.core, Fw, u0, u1, -0.12, 0.12, 0, hh, 'wallW')
            rubble(K.fine, (a + b) / 2, yw + 0.7, 1.1, rnd, n=16, h=0.3)
        else:
            box(K.core, Fw, a, b, -0.12, 0.12, 0, h, 'wallW')
            box(K.core, Fw, a - 0.02, b + 0.02, -0.15, 0.15, h, h + 0.06, 'conc_raw')
    for a, b, br in ((x0 + 0.1, -8.2, False), (-8.2, -2.6, True)):
        wall_run(a, b, 0.95, br)
    for u in (-14.6, -11.6, -8.2):
        box(K.core, Fw, u - 0.22, u + 0.22, -0.2, 0.2, 0, 1.25, 'wallW')
        box(K.core, Fw, u - 0.26, u + 0.26, -0.24, 0.24, 1.25, 1.33, 'conc_raw')
    for u in (-2.6, 2.6):   # the gate piers
        box(K.core, Fw, u - 0.3, u + 0.3, -0.3, 0.3, 0, 1.9, 'wallW')
        box(K.core, Fw, u - 0.36, u + 0.36, -0.36, 0.36, 1.9, 2.02, 'trimM')
        lathe(K.near, Frame(Fw(u, 0, 0), Fw.X, Fw.N), [(0.0, 0.0), (0.18, 0.0), (0.2, 0.06), (0.13, 0.12), (0.17, 0.3), (0.08, 0.42), (0.0, 0.45)], 10, 'trimM', z=2.02)
    # an iron gate leaf left standing open against the left pier
    G = Frame(Fw(-2.3, 0.0, 0.0), (0.15, -0.99, 0), (0.99, 0.15, 0))
    for k in range(9):
        P.tube(K.near, [G(0.1 + k * 0.17, 0, 0.08), G(0.1 + k * 0.17, 0, 1.6)], 0.012, 'rust', 4)
    for z in (0.12, 0.85, 1.55):
        P.tube(K.near, [G(0.05, 0, z), G(1.55, 0, z)], 0.018, 'rust', 4)
    # the right of the front: a low wall, concrete posts and chain-link with barbed wire on top; the car gate open
    wall_run(2.9, 8.7, 0.55)
    wall_run(12.6, x1 - 0.1, 0.55)
    posts = [3.2, 5.95, 8.7, 12.6, x1 - 0.3]
    for u in posts:
        box(K.core, Fw, u - 0.08, u + 0.08, -0.08, 0.08, 0, 2.25, 'conc_raw')
    for a, b in ((3.2, 8.7), (12.6, x1 - 0.3)):
        K.chain.add([Fw(a, 0, 0.55), Fw(b, 0, 0.55), Fw(b, 0, 2.1), Fw(a, 0, 2.1)], [(0, 1, 2, 3)], 'chain')
        P.tube(K.near, [Fw(a, 0, 2.1), Fw(b, 0, 2.1)], 0.017, 'rust', 4)
        for k in range(3):
            P.tube(K.fine, [Fw(u_, -0.04 - 0.06 * k, 2.25 + 0.06 * k + 0.02 * math.sin(u_ * 9)) for u_ in [a + (b - a) * t / 12 for t in range(13)]], 0.004, 'rust', 3, caps=False)
    # the side fence between the yard and the shack: chain-link on posts, sagging
    Fs = Frame((-12.2, yw, 0), (0, 1, 0), (-1, 0, 0))
    sp = [0.0, 3.0, 6.0, 9.0, 12.3]
    for u in sp:
        box(K.core, Fs, u - 0.06, u + 0.06, -0.06, 0.06, 0, 1.9, 'pole')
    K.chain.add([Fs(sp[0], 0, 0.05), Fs(sp[-1], 0, 0.05), Fs(sp[-1], 0, 1.75), Fs(sp[0], 0, 1.75)], [(0, 1, 2, 3)], 'chain')
    # the electric meter on its own post by the gate, the cable up to the house
    Fm = Frame((3.0, yw + 0.5, 0), (1, 0, 0), (0, -1, 0))
    box(K.core, Fm, -0.12, 0.12, -0.12, 0.12, 0, 1.7, 'conc_raw')
    box(K.near, Fm, -0.2, 0.2, 0.12, 0.3, 1.0, 1.55, 'meter')
    box(K.near, Fm, -0.22, 0.22, 0.12, 0.34, 1.55, 1.6, 'meter')
    P.tube(K.fine, sag((3.0, yw + 0.45, 1.6), (ANNEX['x0'] + 0.2, ANNEX['y0'] - 0.05, ANNEX['h'] - 0.3), 0.4), 0.012, 'wire', 4, caps=False)
    K.solids.append([x0, yw - 0.15, -2.3, yw + 0.15, 1.0, 0])
    K.solids.append([2.3, yw - 0.15, 8.9, yw + 0.15, 2.2, 0])
    K.solids.append([12.4, yw - 0.15, x1, yw + 0.15, 2.2, 0])
    K.solids.append([-12.3, yw, -12.1, yw + 12.3, 1.9, 0])


def yard(K, rnd):
    # the old car parked in the corner on blocks, its tyres gone
    car(K, 10.6, -8.8, math.pi + 0.06, rnd)
    # rubble heaps, oil drums, stacked blocks, a dirt mound, weeds by the walls
    rubble(K.near, 5.6, -7.6, 1.4, rnd, n=34, h=0.55)
    rubble(K.near, -9.0, -8.6, 1.0, rnd, n=20, h=0.4)
    rubble(K.fine, -4.4, -6.9, 0.6, rnd, n=10, h=0.2)
    drum(K.near, -6.6, -9.4)
    drum(K.near, -6.0, -9.9, mat='drum_b')
    drum(K.near, 7.2, -6.6, tipped=True, rot=0.9)
    blocks(K.near, 14.7, -4.4, math.pi / 2, 4, rnd)
    blocks(K.near, 2.4, -6.0, 0.5, 2, rnd)
    for x, y, r in ((-7.6, -11.6, 0.6), (-3.1, -11.4, 0.5), (3.6, -11.5, 0.7), (8.2, -11.6, 0.5), (14.6, -11.2, 0.6),
                    (-6.2, -3.9, 0.55), (6.1, -3.9, 0.6), (-11.9, -2.0, 0.7), (-11.4, 0.6, 0.5), (14.4, -5.0, 0.6),
                    (-5.8, -0.4, 0.4), (-10.6, 12.6, 0.8), (13.6, 13.0, 0.9), (0.0, 13.0, 0.6)):
        shrub(K.fine, x, y, 0.0, r, rnd, n=6, flat=0.7)
    # the wires: a pole at each end of the front, cables along the street and the service drops to the house
    a = pole(K, LOT['x0'] + 0.6, LOT['y0'] + 0.9)
    b = pole(K, LOT['x1'] - 0.6, LOT['y0'] + 0.9)
    for pa, pb in zip(a, b):
        P.tube(K.fine, sag(pa, pb, 0.9, 16), 0.011, 'wire', 4, caps=False)
    P.tube(K.fine, sag(a[3], (MAIN['x0'] + 0.3, -0.2, U1 - 0.4), 0.6, 12), 0.01, 'wire', 4, caps=False)
    P.tube(K.fine, sag(b[0], (ANNEX['x1'] - 0.4, ANNEX['y0'] - 0.1, ANNEX['h'] + 0.1), 0.5, 10), 0.01, 'wire', 4, caps=False)
    K.solids.append([LOT['x0'] + 0.4, LOT['y0'] + 0.7, LOT['x0'] + 0.8, LOT['y0'] + 1.1, 8.6, 0])
    K.solids.append([LOT['x1'] - 0.8, LOT['y0'] + 0.7, LOT['x1'] - 0.4, LOT['y0'] + 1.1, 8.6, 0])
    # the back yard: a block shed with a tin roof, a water tank on a stand, washing on a line
    sx0, sx1, sy0, sy1 = 7.6, 12.4, 13.0, 16.6
    Fs = frame_front(sx0, sy0)
    wall_row(K, Fs, 0, sx1 - sx0, 0, 2.5, [op(1.4, 2.3, 0.05, 2.05, fill='steel', surround=False)], 'conc', 'conc_raw', depth=0.2)
    joinery(K, Fs, op(1.4, 2.3, 0.05, 2.05, fill='steel', surround=False), rnd, None)
    for F_, L_ in ((frame_left(sx0, sy1), sy1 - sy0), (frame_right(sx1, sy0), sy1 - sy0), (frame_back(sx1, sy1), sx1 - sx0)):
        P.quad(K.core, F_, 0, L_, 0, 2.5, 'conc')
    for i in range(3):
        ua, ub = sx0 - 0.3 + (sx1 - sx0 + 0.6) * i / 3, sx0 - 0.3 + (sx1 - sx0 + 0.6) * (i + 1) / 3 + 0.05
        n = int((ub - ua) / 0.038)
        Pts = []
        for k in range(n + 1):
            u = ua + (ub - ua) * k / n
            dz = 0.018 * math.cos(math.pi * k)
            Pts += [(u, sy0 - 0.3, 2.62 + dz + 0.004 * i), (u, sy1 + 0.3, 2.42 + dz + 0.004 * i)]
        K.core.add(Pts, [(2 * k, 2 * k + 2, 2 * k + 3, 2 * k + 1) for k in range(n)], 'tin2' if i == 1 else 'tin')
    K.solids.append([sx0, sy0, sx1, sy1, 2.6, 1])
    # the line: two posts and a wire with washing
    la, lb = (-9.6, 14.2, 2.0), (-1.2, 15.4, 2.0)
    for p in (la, lb):
        P.tube(K.near, [(p[0], p[1], 0.0), (p[0], p[1], 2.15)], 0.04, 'pole', 6)
    line = sag(la, lb, 0.25, 14)
    P.tube(K.fine, line, 0.006, 'wire', 3, caps=False)
    cols = ['cloth_w', 'cloth_b', 'cloth_r', 'cloth_w', 'cloth_y', 'cloth_g', 'cloth_p', 'cloth_w']
    for i in range(2, 13, 1):
        if i % 3 == 0:
            continue
        p0, p1 = line[i], line[i + 1]
        h_ = rnd.uniform(0.45, 0.9)
        c_ = cols[i % len(cols)]
        q0, q1 = V(p0), V(p0).lerp(V(p1), 0.85)
        K.near.add([q0, q1, q1 - V((0, 0, h_)) + V((0.02, 0.05, 0)), q0 - V((0, 0, h_ * rnd.uniform(0.8, 1.0))) + V((0.02, 0.05, 0))], [(0, 1, 2, 3)], c_)
    # the water tank on its stand behind the left wing
    Ft = Frame((-15.0, 13.4, 0), (1, 0, 0), (0, -1, 0))
    for u, w in ((-0.55, -0.55), (0.55, -0.55), (0.55, 0.55), (-0.55, 0.55)):
        box(K.core, Ft, u - 0.07, u + 0.07, w - 0.07, w + 0.07, 0, 1.8, 'conc_raw')
    box(K.core, Ft, -0.7, 0.7, -0.7, 0.7, 1.8, 1.92, 'conc_raw')
    lathe(K.core, Ft, [(0.0, 0.0), (0.62, 0.0), (0.64, 0.05), (0.64, 1.05), (0.6, 1.1), (0.0, 1.12)], 14, 'tank', z=1.92)
    K.solids.append([-15.7, 12.7, -14.3, 14.1, 3.0, 0])


def build(seed=1915):
    rnd = random.Random(seed)
    K = Kit()
    main_block(K, rnd)
    portico(K, rnd)
    left_wing(K, rnd)
    right_wing(K, rnd)
    annex(K, rnd)
    shack(K, rnd)
    ground_and_walls(K, rnd)
    yard(K, rnd)
    return K
