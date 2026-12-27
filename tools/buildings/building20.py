# The beach hotels of Playa del Este (buildings 20, 21, 22): the Cuba of 1970 living in its 1950s modernism, salt-worn.
#   building20 HOTEL MARAZUL    a six-storey slab: pilotis and a glazed lobby behind a breeze-block screen, a porte-cochère, balconies with
#                               turquoise panels to the street and to the sea, a stair tower behind sun-breaker fins, its name on the roof
#   building21 HOTEL ATLÁNTICO  a low four-storey block: long ribbon balconies with iron rails and coral spandrels, a rounded end, a shell
#                               canopy on two columns, a roof terrace under a pergola
#   building22 HOTEL CARIBE     a seven-storey tower behind a concrete egg-crate sun-breaker between two three-storey wings, mosaic murals
# All stand on one plot shape, 36 x 13 m, front on y = 0 facing -y (the street), back to +y (the sea). Outside the walls: a paved forecourt
# to the street and a pool terrace behind. The insides cannot be entered: the lobby is glass, the doors are shut.
# Levels: 0 near (everything), 1 far (solid balustrades, a plain screen, no small things), 2 box (volumes, floor bands, glass, roof).
import math, random
import bpy
from geo import V, MB

LA, LB = 36.0, 13.0
APRON_Y = -11.6      # the forecourt's street edge
TERRACE_Y = 19.4     # the pool terrace's sea edge
KEYS = ('walls', 'trim', 'paint', 'glass', 'rooms', 'iron', 'paving', 'water', 'roof', 'sign')

LEVEL = 0


class B:
    """One hotel: a mesh builder per kind of thing, with axis-aligned boxes and quads cut fine enough for the vertex ambient occlusion."""

    def __init__(self):
        self.mb = {k: MB(k) for k in KEYS}

    def quad(self, k, p0, p1, p2, p3, mat, cut=2.4):
        """A flat quad p0-p1-p2-p3, split into cells of at most `cut` metres (near level; the others keep it whole)."""
        p0, p1, p2, p3 = V(p0), V(p1), V(p2), V(p3)
        c = cut if LEVEL == 0 else cut * 3
        nu = max(1, int(math.ceil((p1 - p0).length / c - 1e-6)))
        nv = max(1, int(math.ceil((p3 - p0).length / c - 1e-6)))
        P = []
        for j in range(nv + 1):
            t = j / nv
            a, b = p0.lerp(p3, t), p1.lerp(p2, t)
            P.extend(a.lerp(b, i / nu) for i in range(nu + 1))
        F = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i)
             for j in range(nv) for i in range(nu)]
        self.mb[k].add(P, F, mat)

    def box(self, k, x0, x1, y0, y1, z0, z1, mat, skip='b', cut=2.4):
        """skip: faces left out, of 'f' (-y), 'k' (+y), 'l' (-x), 'r' (+x), 't', 'b'."""
        if 'f' not in skip: self.quad(k, (x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), mat, cut)
        if 'k' not in skip: self.quad(k, (x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1), mat, cut)
        if 'l' not in skip: self.quad(k, (x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1), mat, cut)
        if 'r' not in skip: self.quad(k, (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1), mat, cut)
        if 't' not in skip: self.quad(k, (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), mat, cut)
        if 'b' not in skip: self.quad(k, (x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0), mat, cut)

    def cyl(self, k, x, y, z0, z1, r, mat, seg=10, r1=None):
        seg = seg if LEVEL == 0 else max(6, seg // 2)
        r1 = r if r1 is None else r1
        P = [(x + math.cos(2 * math.pi * i / seg) * rr, y + math.sin(2 * math.pi * i / seg) * rr, z)
             for rr, z in ((r, z0), (r1, z1)) for i in range(seg)]
        F = [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)] + [tuple(range(seg, 2 * seg))]
        self.mb[k].add(P, F, mat)

    def bar(self, k, a, b, w, mat):
        """A square bar between two points."""
        a, b = V(a), V(b)
        d = (b - a).normalized()
        u = d.cross(V((0, 0, 1)))
        u = u.normalized() if u.length > 1e-4 else V((1, 0, 0))
        v = d.cross(u)
        h = w / 2
        P = [p + u * s * h + v * t * h for p in (a, b) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        self.mb[k].add(P, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (0, 3, 2, 1), (4, 5, 6, 7)], mat)


def text(b, s, x, y, z, size, mat, width=None):
    """Raised letters standing at (x centre, y, z baseline), facing the street."""
    cu = bpy.data.curves.new('sign', 'FONT')
    cu.body = s
    cu.size = size
    cu.align_x = 'CENTER'
    cu.extrude = 0.06
    cu.offset = size * 0.018           # a heavier, sign-painter's letter
    cu.resolution_u = 3 if LEVEL == 0 else 1
    ob = bpy.data.objects.new('sign', cu)
    bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    k = 1.0
    if width and me.vertices:
        xs = [v.co.x for v in me.vertices]
        k = min(1.0, width / (max(xs) - min(xs)))
    b.mb['sign'].add([(x + v.co.x * k, y - v.co.z, z + v.co.y) for v in me.vertices], [tuple(p.vertices) for p in me.polygons], mat)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    bpy.data.curves.remove(cu)


# ------------------------------------------------------------------ parts shared by the three
def window(b, rnd, x0, x1, y, z0, z1, out=-1, mull=True):
    """A pane set at depth y looking out towards `out` (-1 the street, +1 the sea): glass, or a drawn curtain that is lit after dark."""
    r = rnd.random()
    mat, k = ('glass', 'glass') if r < 0.62 else (('curt_lit', 'rooms') if r < 0.84 else ('curt', 'rooms'))
    if out < 0:
        b.quad(k, (x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), mat)
    else:
        b.quad(k, (x1, y, z0), (x0, y, z0), (x0, y, z1), (x1, y, z1), mat)
    if LEVEL == 0 and mull:
        yy = y + out * 0.03
        mid = (x0 + x1) / 2
        for u in (x0, mid - 0.025, x1 - 0.05):
            b.box('paint', u, u + 0.05, min(y, yy), max(y, yy), z0, z1, 'frame', skip='bk' if out < 0 else 'bf')
        b.box('paint', x0, x1, min(y, yy), max(y, yy), z1 - 0.55, z1 - 0.5, 'frame', skip='k' if out < 0 else 'f')


def railing(b, pts, z, panel=None, posts=1.6):
    """A balustrade 1 m high along the plan polyline: iron rail and pickets near, a thin solid panel far; `panel` a coloured sheet."""
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        L = math.hypot(x1 - x0, y1 - y0)
        if L < 0.05:
            continue
        ux, uy = (x1 - x0) / L, (y1 - y0) / L
        if panel:
            b.quad('paint', (x0, y0, z + 0.12), (x1, y1, z + 0.12), (x1, y1, z + 0.86), (x0, y0, z + 0.86), panel, cut=4)
            b.bar('iron', (x0, y0, z + 1.02), (x1, y1, z + 1.02), 0.06, 'rail')
        elif LEVEL == 0:
            b.bar('iron', (x0, y0, z + 1.0), (x1, y1, z + 1.0), 0.06, 'rail')
            b.bar('iron', (x0, y0, z + 0.14), (x1, y1, z + 0.14), 0.035, 'rail')
            n = max(1, int(L / 0.22))
            for i in range(n + 1):
                px, py = x0 + ux * L * i / n, y0 + uy * L * i / n
                thick = 0.05 if i % max(1, int(posts / 0.22)) == 0 else 0.022
                b.bar('iron', (px, py, z), (px, py, z + 1.0), thick, 'rail')
        else:
            b.quad('iron', (x0, y0, z + 0.86), (x1, y1, z + 0.86), (x1, y1, z + 1.03), (x0, y0, z + 1.03), 'rail', cut=6)


def clutter(b, rnd, x0, x1, y, z, out):
    """What guests leave on a balcony: a chair, a towel over the rail, a pot."""
    if LEVEL:
        return
    r = rnd.random()
    mid = x0 + (x1 - x0) * (0.3 + 0.4 * rnd.random())
    if r < 0.16:
        c = rnd.choice(['towel_r', 'towel_b', 'towel_y', 'towel_w'])
        yy = y + out * 0.05
        a, d = (mid - 0.35, yy, z + 0.45), (mid + 0.35, yy, z + 0.45)
        if out < 0:
            b.quad('paint', a, d, (d[0], yy, z + 1.07), (a[0], yy, z + 1.07), c)
        else:
            b.quad('paint', d, a, (a[0], yy, z + 1.07), (d[0], yy, z + 1.07), c)
    elif r < 0.27:
        yy = y - out * 0.55
        b.box('paint', mid - 0.25, mid + 0.25, yy - 0.22, yy + 0.22, z + 0.36, z + 0.44, 'wood', skip='')
        b.box('paint', mid - 0.25, mid + 0.25, yy - out * 0.18 - 0.03, yy - out * 0.18 + 0.03, z + 0.44, z + 0.95, 'wood', skip='')
        for dx in (-0.21, 0.21):
            b.bar('iron', (mid + dx, yy, z), (mid + dx, yy, z + 0.36), 0.04, 'iron')
    elif r < 0.34:
        yy = y - out * 0.3
        b.cyl('paint', mid, yy, z, z + 0.34, 0.14, 'pot', 8, r1=0.2)
        b.cyl('paint', mid, yy, z + 0.3, z + 0.78, 0.26, 'leaf', 7, r1=0.05)


def balconies(b, rnd, x0, x1, n, y_wall, out, z, fh, panel=None, fins=True):
    """One floor of room balconies on a facade: the slab, a fin between rooms, each room's glass doors, its rail and its things."""
    y_out = y_wall + out * 1.15
    lo, hi = min(y_wall, y_out), max(y_wall, y_out)
    b.box('trim', x0, x1, lo, hi, z - 0.2, z + 0.02, 'trim', skip='')
    w = (x1 - x0) / n
    for i in range(n):
        a = x0 + i * w
        if LEVEL < 2:
            window(b, rnd, a + 0.45, a + w - 0.45, y_wall + out * 0.02, z + 0.02, z + 2.45, out)
            # the wall beside and over the doors
            for u0, u1, z0, z1 in ((a, a + 0.45, z, z + fh - 0.2), (a + w - 0.45, a + w, z, z + fh - 0.2), (a + 0.45, a + w - 0.45, z + 2.45, z + fh - 0.2)):
                b.box('walls', u0, u1, lo if out > 0 else y_wall - 0.04, y_wall + 0.04 if out > 0 else hi, z0, z1, 'wall', skip='bk' if out < 0 else 'bf') \
                    if False else b.quad('walls', *(((u0, y_wall, z0), (u1, y_wall, z0), (u1, y_wall, z1), (u0, y_wall, z1)) if out < 0 else
                                                   ((u1, y_wall, z0), (u0, y_wall, z0), (u0, y_wall, z1), (u1, y_wall, z1))), 'wall')
            clutter(b, rnd, a + 0.2, a + w - 0.2, y_out - out * 0.06, z, out)
    if fins:
        for i in range(n + 1):
            u = x0 + i * w
            b.box('walls', max(x0, u - 0.08), min(x1, u + 0.08), lo, hi, z + 0.02, z + fh - 0.2, 'wall', skip='tb' + ('k' if out < 0 else 'f'))
    if LEVEL < 2:
        railing(b, [(x0 + 0.02, y_out - out * 0.06), (x1 - 0.02, y_out - out * 0.06)], z, panel)


def skirt(b, x0, x1, y0, y1, mat='base'):
    """The foundation under a block, for where the ground falls away."""
    b.box('walls', x0, x1, y0, y1, -5.0, 0.0, mat, skip='tb', cut=6)


def grounds(b, rnd, door_x, pool_x=(5.0, 17.0)):
    """The forecourt (paving, a walk to the door in another stone, kerbed planters, benches, a flag) and the pool terrace behind."""
    b.box('paving', -1.5, LA + 1.5, APRON_Y, 3.2, -0.9, 0.04, 'paving', skip='b', cut=2.0)   # (to under the lobby's front: the arcade's floor)
    b.quad('paving', (door_x - 3, APRON_Y, 0.052), (door_x + 3, APRON_Y, 0.052), (door_x + 3, 0, 0.052), (door_x - 3, 0, 0.052), 'walk', cut=2.0)
    b.box('paving', -1.5, LA + 1.5, LB, TERRACE_Y, -0.9, 0.04, 'terrace', skip='bf', cut=2.0)
    for x0, x1 in ((0.5, door_x - 7.6), (door_x + 7.6, LA - 0.5)):      # planters either side of the drive
        if x1 - x0 < 2:
            continue
        b.box('trim', x0, x1, -9.6, -7.8, 0.04, 0.5, 'trim', skip='b')
        b.quad('paint', (x0 + 0.15, -9.45, 0.51), (x1 - 0.15, -9.45, 0.51), (x1 - 0.15, -7.95, 0.51), (x0 + 0.15, -7.95, 0.51), 'soil')
        if LEVEL < 2:
            n = max(1, int((x1 - x0) / 0.9))
            for i in range(n):
                u = x0 + (x1 - x0) * (i + 0.5) / n + rnd.uniform(-0.15, 0.15)
                v = -8.7 + rnd.uniform(-0.35, 0.35)
                h = rnd.uniform(0.35, 0.7)
                b.cyl('paint', u, v, 0.45, 0.45 + h * 0.55, 0.22, rnd.choice(['leaf', 'leaf2']), 7, r1=0.34)
                b.cyl('paint', u, v, 0.45 + h * 0.55, 0.45 + h, 0.34, rnd.choice(['leaf', 'leaf2', 'flower']), 7, r1=0.04)
        if LEVEL == 0:
            u = (x0 + x1) / 2
            for dz, dy in ((0.42, 0.0), (0.72, 0.22)):
                b.box('paint', u - 1.0, u + 1.0, -7.2 + dy, -6.75 + dy if dz < 0.5 else -6.68 + dy, dz, dz + 0.07, 'wood', skip='')
            for du in (-0.85, 0.85):
                b.box('trim', u + du - 0.08, u + du + 0.08, -7.2, -6.6, 0.04, 0.42, 'trim', skip='b')
    # the flag of the Republic on its pole
    fx = LA - 1.0
    b.cyl('iron', fx, -10.6, 0.04, 8.6, 0.07, 'pole', 8)
    if LEVEL < 2:
        for i in range(5):
            z = 7.2 + i * 0.24
            b.quad('paint', (fx - 2.1, -10.6, z), (fx - 0.07, -10.6, z), (fx - 0.07, -10.6, z + 0.24), (fx - 2.1, -10.6, z + 0.24), 'flag_b' if i % 2 == 0 else 'flag_w')
        for side in (-0.012, 0.012):
            b.mb['paint'].add([(fx - 0.07, -10.6 + side, 7.2), (fx - 0.07, -10.6 + side, 8.4), (fx - 0.95, -10.6 + side, 7.8)], [(0, 1, 2)], 'flag_r')
    # the pool: a raised coping round turquoise water, loungers and umbrellas beside it
    px0, px1 = pool_x
    py0, py1 = LB + 1.6, TERRACE_Y - 0.6
    for u0, u1, v0, v1 in ((px0, px1, py0, py0 + 0.45), (px0, px1, py1 - 0.45, py1), (px0, px0 + 0.45, py0 + 0.45, py1 - 0.45), (px1 - 0.45, px1, py0 + 0.45, py1 - 0.45)):
        b.box('trim', u0, u1, v0, v1, 0.04, 0.46, 'coping', skip='b')
    b.quad('water', (px0 + 0.45, py0 + 0.45, 0.34), (px1 - 0.45, py0 + 0.45, 0.34), (px1 - 0.45, py1 - 0.45, 0.34), (px0 + 0.45, py1 - 0.45, 0.34), 'water')
    if LEVEL < 2:
        x = px1 + 1.6
        i = 0
        while x < LA - 1.0:
            lounger(b, x, LB + 2.9, rnd.choice(['towel_w', 'towel_y', 'towel_b', 'towel_r']))
            if i % 2 == 0:
                umbrella(b, x + 1.15, LB + 2.6, rnd.choice(['towel_r', 'towel_b', 'towel_y']))
            x += 2.4
            i += 1
        railing(b, [(-1.4, TERRACE_Y - 0.1), (LA + 1.4, TERRACE_Y - 0.1)], 0.04)
        for x in (-1.4, LA + 1.4):
            railing(b, [(x, LB + 0.2), (x, TERRACE_Y - 0.1)], 0.04)
    retaining_wall(b)


def retaining_wall(b):
    """The terrace stands over the fall of the land to the shore: a stone wall with piers under its back and sides, down into the ground."""
    x0, x1, y1, deep = -1.75, LA + 1.75, TERRACE_Y + 0.25, -8.0
    b.box('walls', x0, x1, TERRACE_Y, y1, deep, 0.05, 'base', skip='b', cut=2.0)
    for u0, u1 in ((x0, -1.5), (LA + 1.5, x1)):
        b.box('walls', u0, u1, -3.0, TERRACE_Y, deep, 0.05, 'base', skip='b', cut=2.0)
    b.box('trim', x0 - 0.08, x1 + 0.08, TERRACE_Y - 0.04, y1 + 0.1, 0.05, 0.2, 'coping', skip='b')
    if LEVEL < 2:
        n = 9
        for i in range(n + 1):
            x = x0 + 0.3 + (x1 - x0 - 0.6) * i / n
            b.box('trim', x - 0.28, x + 0.28, y1, y1 + 0.22, deep, -0.35, 'stone', skip='bk')
        b.box('trim', x0, x1, y1, y1 + 0.1, -0.5, -0.25, 'coping', skip='k')


def lounger(b, x, y, cloth):
    b.box('paint', x - 0.33, x + 0.33, y - 0.6, y + 0.65, 0.3, 0.38, 'wood', skip='')
    b.box('paint', x - 0.29, x + 0.29, y - 0.35, y + 0.6, 0.38, 0.44, cloth)
    b.mb['paint'].add([(x - 0.31, y - 0.35, 0.4), (x + 0.31, y - 0.35, 0.4), (x + 0.31, y - 0.95, 0.85), (x - 0.31, y - 0.95, 0.85)], [(0, 1, 2, 3)], cloth)
    for dx in (-0.28, 0.28):
        for dy in (-0.55, 0.6):
            b.bar('iron', (x + dx, y + dy, 0.04), (x + dx, y + dy, 0.3), 0.04, 'iron')


def umbrella(b, x, y, cloth):
    b.cyl('iron', x, y, 0.04, 2.3, 0.035, 'pole', 6)
    seg = 8
    ring = [(x + math.cos(2 * math.pi * i / seg) * 1.25, y + math.sin(2 * math.pi * i / seg) * 1.25, 2.02) for i in range(seg)]
    for i in range(seg):
        b.mb['paint'].add([ring[i], ring[(i + 1) % seg], (x, y, 2.45)], [(0, 1, 2)], cloth if i % 2 else 'towel_w')


def roof_things(b, rnd, x0, x1, z, tanks=((0.25, 8.0),), aerials=3):
    for f, y in tanks:
        x = x0 + (x1 - x0) * f
        for dx in (-0.7, 0.7):
            for dy in (-0.7, 0.7):
                b.box('walls', x + dx - 0.12, x + dx + 0.12, y + dy - 0.12, y + dy + 0.12, z, z + 0.9, 'base', skip='bt')
        b.cyl('paint', x, y, z + 0.9, z + 2.8, 1.1, 'tank', 14)
        b.cyl('paint', x, y, z + 2.8, z + 3.1, 1.14, 'tank', 14, r1=0.15)
    if LEVEL == 0:
        for i in range(aerials):
            x, y = rnd.uniform(x0 + 1, x1 - 1), rnd.uniform(4, LB - 2)
            h = rnd.uniform(1.6, 2.8)
            b.bar('iron', (x, y, z), (x, y, z + h), 0.04, 'iron')
            for k, hw in ((0.98, 0.55), (0.82, 0.42), (0.66, 0.3)):
                b.bar('iron', (x - hw, y, z + h * k), (x + hw, y, z + h * k), 0.025, 'iron')


def parapet(b, x0, x1, y0, y1, z, h=0.85):
    for u0, u1, v0, v1 in ((x0, x1, y0, y0 + 0.22), (x0, x1, y1 - 0.22, y1), (x0, x0 + 0.22, y0 + 0.22, y1 - 0.22), (x1 - 0.22, x1, y0 + 0.22, y1 - 0.22)):
        b.box('walls', u0, u1, v0, v1, z, z + h, 'wall', skip='bt')
        b.box('trim', u0 - 0.05, u1 + 0.05, v0 - 0.05, v1 + 0.05, z + h, z + h + 0.09, 'trim', skip='')
    b.quad('roof', (x0, y0, z + 0.02), (x1, y0, z + 0.02), (x1, y1, z + 0.02), (x0, y1, z + 0.02), 'roof')


def end_wall(b, x, y0, y1, z0, z1, side, rows, fh, win=True, mat='wall'):
    """A gable end at x, looking out to side (-1 left, +1 right), with a column of small windows."""
    ym = (y0 + y1) / 2
    holes = [(ym - 3.3, ym - 2.1), (ym + 2.1, ym + 3.3)] if win else []

    def face(v0, v1, a, c):
        if v1 - v0 < 0.01 or c - a < 0.01:
            return
        if side < 0:
            b.quad('walls', (x, v1, a), (x, v0, a), (x, v0, c), (x, v1, c), mat)
        else:
            b.quad('walls', (x, v0, a), (x, v1, a), (x, v1, c), (x, v0, c), mat)
    if not holes:
        face(y0, y1, z0, z1)
        return
    edges = [y0] + [v for h in holes for v in h] + [y1]
    for i in range(0, len(edges), 2):
        face(edges[i], edges[i + 1], z0, z1)
    for v0, v1 in holes:
        prev = z0
        for r in range(rows):
            zb = z0 + r * fh + 0.95
            zt = zb + 1.35
            face(v0, v1, prev, zb)
            xx = x - side * 0.18
            if side < 0:
                b.quad('glass', (xx, v1, zb), (xx, v0, zb), (xx, v0, zt), (xx, v1, zt), 'glass')
            else:
                b.quad('glass', (xx, v0, zb), (xx, v1, zb), (xx, v1, zt), (xx, v0, zt), 'glass')
            b.quad('walls', (x, v0, zb), (x, v1, zb), (xx, v1, zb), (xx, v0, zb), 'base')
            b.quad('walls', (xx, v0, zt), (xx, v1, zt), (x, v1, zt), (x, v0, zt), 'base')
            for v in (v0, v1):
                b.quad('walls', (x, v, zb), (xx, v, zb), (xx, v, zt), (x, v, zt), 'base')
            if LEVEL == 0:
                b.box('trim', min(x, x + side * 0.12), max(x, x + side * 0.12), v0 - 0.1, v1 + 0.1, zb - 0.1, zb, 'trim', skip='')
            prev = zt
        face(v0, v1, prev, z1)


def lobby(b, rnd, x0, x1, y, z1, door_x, stone='base'):
    """The ground floor's front: tall panes between piers, shut double doors at door_x."""
    n = max(1, int(round((x1 - x0) / 2.4)))
    w = (x1 - x0) / n
    for i in range(n):
        a = x0 + i * w
        if abs(a + w / 2 - door_x) < 2.3:
            continue
        b.box('walls', a, a + w, y - 0.06, y, 0.0, 0.55, stone, skip='bk')
        window(b, rnd, a + 0.08, a + w - 0.08, y, 0.55, z1 - 0.5, -1)
    b.box('walls', x0, x1, y - 0.06, y, z1 - 0.5, z1, 'wall', skip='k')
    if not x0 < door_x < x1:   # (a front with no door of its own)
        return
    # the doors (shut) and what stands round them
    b.box('walls', door_x - 2.35, door_x - 1.75, y - 0.1, y, 0.0, z1 - 0.5, stone, skip='bk')
    b.box('walls', door_x + 1.75, door_x + 2.35, y - 0.1, y, 0.0, z1 - 0.5, stone, skip='bk')
    for a in (door_x - 1.75, door_x - 0.875, door_x, door_x + 0.875):
        b.quad('glass', (a + 0.08, y, 0.12), (a + 0.8, y, 0.12), (a + 0.8, y, 2.6), (a + 0.08, y, 2.6), 'glass')
        if LEVEL < 2:
            for u in (a, a + 0.815):
                b.box('paint', u, u + 0.08, y - 0.07, y, 0.0, 2.7, 'door', skip='bk')
            b.box('paint', a, a + 0.875, y - 0.07, y, 0.0, 0.14, 'door', skip='bk')
            b.box('paint', a, a + 0.875, y - 0.07, y, 2.6, 2.72, 'door', skip='k')
            b.bar('iron', (a + 0.68, y - 0.13, 0.95), (a + 0.68, y - 0.13, 1.5), 0.05, 'brass')
    window(b, rnd, door_x - 1.75, door_x + 1.75, y, 2.75, z1 - 0.5, -1)


def screen(b, x0, x1, y, z0, z1, mat='trim'):
    """A wall of pierced concrete breeze blocks: each a square with a round-cornered hole, on the diagonal every other one."""
    if LEVEL:
        b.box('trim', x0, x1, y - 0.12, y, z0, z1, 'screen_far', skip='b')
        return
    s = 0.42
    nx, nz = int((x1 - x0) / s), int((z1 - z0) / s)
    sx, sz = (x1 - x0) / nx, (z1 - z0) / nz
    for i in range(nx + 1):
        b.box('trim', x0 + i * sx - 0.03, x0 + i * sx + 0.03, y - 0.13, y, z0, z1, mat, skip='bk')
    for j in range(nz + 1):
        b.box('trim', x0, x1, y - 0.13, y, z0 + j * sz - 0.03, z0 + j * sz + 0.03, mat, skip='k')
    for i in range(nx):
        for j in range(nz):
            a, c = x0 + i * sx, z0 + j * sz
            p, q = ((a, c), (a + sx, c + sz)) if (i + j) % 2 == 0 else ((a, c + sz), (a + sx, c))
            b.bar('trim', (p[0], y - 0.065, p[1]), (q[0], y - 0.065, q[1]), 0.06, mat)


def mosaic(b, rnd, x, y0, y1, z0, z1, side):
    """A mural of glazed tiles on a gable: bands of sea, sun and leaf colours."""
    s = 0.55 if LEVEL == 0 else 1.4
    ny, nz = max(1, int((y1 - y0) / s)), max(1, int((z1 - z0) / s))
    sy, sz = (y1 - y0) / ny, (z1 - z0) / nz
    xx = x + side * 0.03
    for i in range(ny):
        for j in range(nz):
            v, w = y0 + i * sy, z0 + j * sz
            cy, cz = (v + sy / 2 - y0) / (y1 - y0), (w + sz / 2 - z0) / (z1 - z0)
            sun = math.hypot((cy - 0.68) * (y1 - y0), (cz - 0.8) * (z1 - z0))
            wave = cz + 0.06 * math.sin(cy * 9.0)
            if sun < 1.7:
                mat = 'tile_y'
            elif wave < 0.24:
                mat = rnd.choice(['tile_b', 'tile_b', 'tile_t'])
            elif wave < 0.40:
                mat = rnd.choice(['tile_t', 'tile_t', 'tile_w'])
            elif abs(cy - 0.3 - 0.1 * cz) < 0.05 and cz < 0.72:
                mat = 'tile_k'
            elif math.hypot((cy - 0.36) * (y1 - y0), (cz - 0.72) * (z1 - z0) * 1.8) < 2.6:
                mat = rnd.choice(['tile_g', 'tile_g', 'tile_t'])
            else:
                mat = rnd.choice(['tile_w', 'tile_w', 'tile_w', 'tile_s'])
            a, c = ((xx, v + sy, w), (xx, v, w)) if side < 0 else ((xx, v, w), (xx, v + sy, w))
            b.quad('paint', a, c, (c[0], c[1], w + sz), (a[0], a[1], w + sz), mat, cut=9)


# ------------------------------------------------------------------ HOTEL MARAZUL
def marazul():
    b, rnd = B(), random.Random(20)
    GF, FH, N = 4.2, 3.2, 5
    top = GF + FH * N
    door_x = 18.0
    skirt(b, 0.0, LA, 0.0, LB)
    # ground floor: the glass stands back behind pilotis, which one walks under
    lobby(b, rnd, 0.3, LA - 0.3, 3.0, GF - 0.2, door_x)
    for i in range(7):
        x = 0.45 + i * (LA - 0.9) / 6
        b.cyl('trim', x, 0.45, 0.0, GF - 0.2, 0.28, 'trim', 12)
    screen(b, 2.0, 11.0, 2.2, 0.1, GF - 0.5)
    b.quad('trim', (0, 3.0, GF - 0.2), (0, 0, GF - 0.2), (LA, 0, GF - 0.2), (LA, 3.0, GF - 0.2), 'under')
    for x, side in ((0.0, -1), (LA, 1)):
        end_wall(b, x, 3.0, LB, 0.0, GF, side, 1, GF, False, 'base')
        end_wall(b, x, 0.0, LB, GF, top, side, N, FH)
    # the back of the ground floor, towards the pool
    for i in range(12):
        a = i * 3.0
        b.box('walls', a, a + 0.5, LB - 0.05, LB, 0.0, GF - 0.2, 'base', skip='bf')
        window(b, rnd, a + 0.5, a + 3.0, LB - 0.02, 0.5, GF - 0.8, 1)
        b.box('walls', a + 0.5, a + 3.0, LB - 0.05, LB, 0.0, 0.5, 'base', skip='bf')
        b.box('walls', a + 0.5, a + 3.0, LB - 0.05, LB, GF - 0.8, GF - 0.2, 'wall', skip='f')
    b.box('trim', -0.15, LA + 0.15, -0.3, LB + 0.3, GF - 0.2, GF + 0.02, 'trim', skip='')
    for f in range(N):
        z = GF + f * FH
        balconies(b, rnd, 0.0, 28.8, 8, 0.85, -1, z, FH, 'turq')
        balconies(b, rnd, 0.0, LA, 10, LB - 0.85, 1, z, FH, 'turq')
    # the stair and lift tower behind its vertical sun-breakers
    b.box('walls', 28.8, LA, 0.0, 0.9, GF, top + 3.4, 'wall', skip='bk')
    b.quad('glass', (29.6, -0.02, GF + 0.4), (35.2, -0.02, GF + 0.4), (35.2, -0.02, top + 2.4), (29.6, -0.02, top + 2.4), 'glass')
    for i in range(8):
        x = 29.6 + i * 0.8
        b.box('paint' if i % 2 else 'trim', x - 0.07, x + 0.07, -0.65, 0.0, GF + 0.3, top + 2.5, 'turq' if i % 2 else 'trim', skip='k')
    for z in [GF + 0.35 + f * FH for f in range(N + 1)]:
        b.box('trim', 29.5, 35.3, -0.35, 0.0, z - 0.06, z + 0.06, 'trim', skip='k')
    b.box('walls', 28.8, LA, 0.9, 7.0, top, top + 3.4, 'wall', skip='bf')
    b.box('trim', 28.6, LA + 0.2, -0.2, 7.2, top + 3.4, top + 3.6, 'trim', skip='')
    parapet(b, 0.0, 28.8, -0.3, LB + 0.3, top)
    parapet(b, 28.8, LA, 7.0, LB + 0.3, top)
    roof_things(b, rnd, 0.0, 28.8, top, tanks=((0.82, 8.5), (0.62, 9.0)), aerials=4)
    roof_things(b, rnd, 28.8, LA, top + 3.6, tanks=((0.5, 3.4),), aerials=1)
    # the name on the roof, on its iron frame
    for x in [3.0 + i * 3.6 for i in range(6)]:
        b.bar('iron', (x, 0.35, top), (x, 0.35, top + 2.9), 0.09, 'iron')
        b.bar('iron', (x, 0.35, top + 2.0), (x, 1.6, top), 0.07, 'iron')
    for z in (top + 1.2, top + 2.75):
        b.bar('iron', (2.6, 0.35, z), (21.4, 0.35, z), 0.08, 'iron')
    text(b, 'HOTEL MARAZUL', 12.0, 0.22, top + 1.35, 2.0, 'neon_r', width=18.4)
    # the porte-cochère: a thin folded slab on two leaning columns
    n = 8
    for i in range(n):
        x0, x1 = 11.0 + i * 14.0 / n, 11.0 + (i + 1) * 14.0 / n
        za, zb = (3.55, 3.95) if i % 2 == 0 else (3.95, 3.55)
        b.quad('trim', (x0, -6.6, za), (x1, -6.6, zb), (x1, 0.2, zb), (x0, 0.2, za), 'trim')
        b.quad('trim', (x0, 0.2, za - 0.12), (x1, 0.2, zb - 0.12), (x1, -6.6, zb - 0.12), (x0, -6.6, za - 0.12), 'under')
        b.quad('paint', (x0, -6.6, za - 0.12), (x1, -6.6, zb - 0.12), (x1, -6.6, zb), (x0, -6.6, za), 'turq')
    for x in (12.6, 23.4):
        b.bar('trim', (x, -5.9, 0.0), (x - 0.45, -5.9, 3.6), 0.24, 'trim')
        b.bar('trim', (x, -5.9, 0.0), (x + 0.45, -5.9, 3.6), 0.24, 'trim')
    text(b, 'MARAZUL', 18.0, -0.36, GF + 0.02 - 0.19, 0.26, 'neon_b')
    grounds(b, rnd, door_x)
    return b


# ------------------------------------------------------------------ HOTEL ATLÁNTICO
def atlantico():
    b, rnd = B(), random.Random(21)
    GF, FH, N = 4.0, 3.2, 3
    top = GF + FH * N
    door_x = 14.0
    R = LB / 2            # the rounded sea-and-street end
    XR = LA - R           # where it begins
    seg = 14 if LEVEL == 0 else 8 if LEVEL == 1 else 6
    arc = lambda r: [(XR + math.cos(-math.pi / 2 + math.pi * i / seg) * r, R + math.sin(-math.pi / 2 + math.pi * i / seg) * r) for i in range(seg + 1)]
    skirt(b, 0.0, XR, 0.0, LB)
    for (ax, ay), (bx, by) in zip(arc(R), arc(R)[1:]):
        b.quad('walls', (ax, ay, -5.0), (bx, by, -5.0), (bx, by, 0.0), (ax, ay, 0.0), 'base', cut=6)
    lobby(b, rnd, 0.3, XR, 0.6, GF - 0.2, door_x, 'stone')
    end_wall(b, 0.0, 0.6, LB, 0.0, GF, -1, 1, GF, False, 'stone')
    # the round end of the ground floor: glazed, between stone piers (the bar)
    for i, ((ax, ay), (bx, by)) in enumerate(zip(arc(R - 0.5), arc(R - 0.5)[1:])):
        b.quad('walls', (ax, ay, 0.0), (bx, by, 0.0), (bx, by, 0.7), (ax, ay, 0.7), 'stone')
        b.quad('glass', (ax, ay, 0.7), (bx, by, 0.7), (bx, by, GF - 0.6), (ax, ay, GF - 0.6), 'glass')
        b.quad('walls', (ax, ay, GF - 0.6), (bx, by, GF - 0.6), (bx, by, GF - 0.2), (ax, ay, GF - 0.2), 'wall')
        if LEVEL == 0 and i % 2 == 0:
            b.bar('walls', (ax, ay, 0.0), (ax, ay, GF - 0.2), 0.32, 'stone')
    for i in range(11):      # the sea side of the ground floor
        a = i * XR / 11
        w = XR / 11
        b.box('walls', a, a + 0.55, LB - 0.05, LB - 0.0, 0.0, GF - 0.2, 'stone', skip='bf')
        window(b, rnd, a + 0.55, a + w, LB - 0.02, 0.6, GF - 0.8, 1)
        b.box('walls', a + 0.55, a + w, LB - 0.05, LB, 0.0, 0.6, 'stone', skip='bf')
        b.box('walls', a + 0.55, a + w, LB - 0.05, LB, GF - 0.8, GF - 0.2, 'wall', skip='f')
    end_wall(b, 0.0, 0.0, LB, GF, top, -1, N, FH)
    W = 0.9               # the walls stand this far behind the balcony edge
    for f in range(N + 1):
        z = GF + f * FH
        # the floor slab, one ribbon round the building
        b.box('trim', -0.1, XR, -0.55, W, z - 0.22, z + 0.02, 'trim', skip='r')
        b.box('trim', -0.1, XR, LB - W, LB + 0.55, z - 0.22, z + 0.02, 'trim', skip='r')
        outer, inner = arc(R + 0.55), arc(R - W)
        for i in range(seg):
            (ax, ay), (bx, by), (cx, cy), (dx, dy) = outer[i], outer[i + 1], inner[i + 1], inner[i]
            b.quad('trim', (dx, dy, z + 0.02), (ax, ay, z + 0.02), (bx, by, z + 0.02), (cx, cy, z + 0.02), 'trim')
            b.quad('trim', (ax, ay, z - 0.22), (dx, dy, z - 0.22), (cx, cy, z - 0.22), (bx, by, z - 0.22), 'under')
            b.quad('trim', (ax, ay, z - 0.22), (bx, by, z - 0.22), (bx, by, z + 0.02), (ax, ay, z + 0.02), 'trim')
        if f == N:
            break
        ztop = z + FH - 0.22
        rooms = 9
        w = XR / rooms
        for side, yw in ((-1, W), (1, LB - W)):
            for i in range(rooms):
                a = i * w
                pts = lambda u0, u1, z0, z1: ((u0, yw, z0), (u1, yw, z0), (u1, yw, z1), (u0, yw, z1)) if side < 0 else ((u1, yw, z0), (u0, yw, z0), (u0, yw, z1), (u1, yw, z1))
                b.quad('walls', *pts(a, a + 0.4, z, ztop), 'wall')
                b.quad('walls', *pts(a + w - 0.4, a + w, z, ztop), 'wall')
                b.quad('walls', *pts(a + 0.4, a + w - 0.4, z + 2.4, ztop), 'wall')
                b.quad('paint', *pts(a + 1.75, a + w - 0.4, z, z + 0.9), 'coral')
                window(b, rnd, a + 0.4, a + 1.65, yw, z + 0.02, z + 2.4, side)
                window(b, rnd, a + 1.75, a + w - 0.4, yw, z + 0.9, z + 2.4, side)
                if LEVEL < 2 and i:
                    b.box('walls', a - 0.06, a + 0.06, min(yw, yw + side * 1.45), max(yw, yw + side * 1.45), z + 0.02, z + 2.0, 'wall', skip='b' + ('k' if side < 0 else 'f'))
                    clutter(b, rnd, a, a + w, yw + side * 1.38, z, side)
            if LEVEL < 2:
                ye = W - 1.39 if side < 0 else LB - W + 1.39
                railing(b, [(0.0, ye), (XR, ye)], z)
        ring = arc(R - W)
        for i in range(seg):
            (ax, ay), (bx, by) = ring[i], ring[i + 1]
            b.quad('walls', (ax, ay, z), (bx, by, z), (bx, by, z + 0.5), (ax, ay, z + 0.5), 'wall')
            r = rnd.random()
            b.quad('glass' if r < 0.55 else 'rooms', (ax, ay, z + 0.5), (bx, by, z + 0.5), (bx, by, z + 2.4), (ax, ay, z + 2.4),
                   'glass' if r < 0.55 else 'curt_lit' if r < 0.75 else 'curt')
            if LEVEL == 0:
                b.bar('paint', (ax, ay, z + 0.5), (ax, ay, z + 2.4), 0.07, 'frame')
            b.quad('walls', (ax, ay, z + 2.4), (bx, by, z + 2.4), (bx, by, ztop), (ax, ay, ztop), 'wall')
        if LEVEL < 2:
            railing(b, arc(R + 0.49), z)
    # the stair core breaks the ribbons: a tall fin with the name down it
    b.box('paint', 25.4, 26.5, -0.95, 0.2, 0.0, top + 2.6, 'coral', skip='b')
    for i, ch in enumerate('ATLÁNTICO'):
        text(b, ch, 25.95, -1.0, top + 1.5 - i * 1.12, 0.95, 'neon_w')
    # the roof terrace: parapet, a pergola, the lift hut
    parapet(b, 0.0, XR, -0.4, LB + 0.4, top)
    roof = arc(R + 0.4)
    for i in range(seg):
        (ax, ay), (bx, by) = roof[i], roof[i + 1]
        b.quad('walls', (ax, ay, top), (bx, by, top), (bx, by, top + 0.9), (ax, ay, top + 0.9), 'wall')
        b.mb['roof'].add([(XR, R, top + 0.02), (ax, ay, top + 0.02), (bx, by, top + 0.02)], [(0, 1, 2)], 'roof')
    for x in [3.0 + i * 2.6 for i in range(4)]:
        for y in (2.0, 7.5):
            b.box('trim', x - 0.09, x + 0.09, y - 0.09, y + 0.09, top, top + 2.5, 'trim', skip='bt')
    if LEVEL < 2:
        for y in (2.0, 7.5):
            b.box('paint', 2.6, 11.2, y - 0.08, y + 0.08, top + 2.5, top + 2.66, 'wood', skip='')
        for i in range(17):
            x = 2.8 + i * 0.52
            b.box('paint', x - 0.05, x + 0.05, 1.5, 8.0, top + 2.66, top + 2.76, 'wood', skip='')
    b.box('walls', 17.0, 21.0, 4.0, 9.0, top, top + 2.8, 'wall', skip='b')
    b.box('trim', 16.8, 21.2, 3.8, 9.2, top + 2.8, top + 3.0, 'trim', skip='')
    roof_things(b, rnd, 16.0, 30.0, top, tanks=((0.85, 8.0),), aerials=5)
    text(b, 'HOTEL ATLÁNTICO', 12.6, -0.6, top + 0.16, 0.72, 'neon_r')
    # the shell canopy over the door: a shallow barrel vault on two columns
    n = 12 if LEVEL == 0 else 6
    pt = lambda i: (door_x - 5.0 + 10.0 * i / n, 3.15 + 0.85 * math.sin(math.pi * i / n))
    for i in range(n):
        (x0, z0), (x1, z1) = pt(i), pt(i + 1)
        b.quad('trim', (x0, -5.4, z0), (x1, -5.4, z1), (x1, 0.4, z1), (x0, 0.4, z0), 'trim')
        b.quad('paint', (x0, 0.4, z0 - 0.14), (x1, 0.4, z1 - 0.14), (x1, -5.4, z1 - 0.14), (x0, -5.4, z0 - 0.14), 'butter')
        b.quad('paint', (x0, -5.4, z0 - 0.14), (x1, -5.4, z1 - 0.14), (x1, -5.4, z1), (x0, -5.4, z0), 'coral')
    for x in (door_x - 4.6, door_x + 4.6):
        b.cyl('trim', x, -4.8, 0.0, 3.3, 0.13, 'trim', 10)
    grounds(b, rnd, door_x, (4.0, 16.0))
    return b


# ------------------------------------------------------------------ HOTEL CARIBE
def caribe():
    b, rnd = B(), random.Random(22)
    GF, FH = 4.2, 3.1
    wings, tower = 2, 6
    wtop, ttop = GF + FH * wings, GF + FH * tower
    T0, T1 = 10.5, 25.5
    door_x = 18.0
    skirt(b, 0.0, LA, 0.0, LB)
    lobby(b, rnd, T0, T1, 0.5, GF - 0.2, door_x, 'stone')
    # the wings' ground floors: the dining room and the bar behind screens
    for x0, x1 in ((0.0, T0), (T1, LA)):
        lobby(b, rnd, x0, x1, 1.6, GF - 0.2, -99, 'stone')
        screen(b, x0 + 0.5, x1 - 0.5, 1.0, 0.15, 2.7)
        b.quad('trim', (x0, 1.6, GF - 0.2), (x0, 0, GF - 0.2), (x1, 0, GF - 0.2), (x1, 1.6, GF - 0.2), 'under')
    for i in range(12):
        a = i * 3.0
        b.box('walls', a, a + 0.5, LB - 0.05, LB, 0.0, GF - 0.2, 'stone', skip='bf')
        window(b, rnd, a + 0.5, a + 3.0, LB - 0.02, 0.6, GF - 0.8, 1)
        b.box('walls', a + 0.5, a + 3.0, LB - 0.05, LB, 0.0, 0.6, 'stone', skip='bf')
        b.box('walls', a + 0.5, a + 3.0, LB - 0.05, LB, GF - 0.8, GF - 0.2, 'wall', skip='f')
    end_wall(b, 0.0, 1.6, LB, 0.0, GF, -1, 1, GF, False, 'stone')
    end_wall(b, LA, 1.6, LB, 0.0, GF, 1, 1, GF, False, 'stone')
    b.box('trim', -0.15, LA + 0.15, -0.35, LB + 0.3, GF - 0.2, GF + 0.02, 'trim', skip='')
    for f in range(wings):
        z = GF + f * FH
        for x0, x1 in ((0.0, T0), (T1, LA)):
            balconies(b, rnd, x0, x1, 3, 0.85, -1, z, FH, 'butter' if f % 2 else 'coral')
    for f in range(tower):
        z = GF + f * FH
        balconies(b, rnd, T0, T1, 4, LB - 0.85, 1, z, FH)
        if f < wings:
            balconies(b, rnd, 0.0, T0, 3, LB - 0.85, 1, z, FH)
            balconies(b, rnd, T1, LA, 3, LB - 0.85, 1, z, FH)
        # behind the sun-breaker: a band of glass and curtains to every room
        b.box('walls', T0, T1, 0.45, 0.5, z, z + 0.75, 'wall', skip='bk')
        for i in range(8):
            a = T0 + i * (T1 - T0) / 8
            window(b, rnd, a + 0.06, a + (T1 - T0) / 8 - 0.06, 0.5, z + 0.75, z + FH - 0.2, -1)
        b.box('walls', T0, T1, 0.45, 0.5, z + FH - 0.2, z + FH, 'wall', skip='k')
    # the egg crate: floors and fins standing out in front of the glass
    for f in range(tower + 1):
        z = GF + f * FH
        b.box('trim', T0 - 0.1, T1 + 0.1, -0.55, 0.5, z - 0.12, z + 0.06, 'trim', skip='')
    for i in range(9):
        x = T0 + i * (T1 - T0) / 8
        b.box('trim', x - 0.09, x + 0.09, -0.6, 0.45, GF, ttop + 0.3, 'trim', skip='kb')
        if i < 8 and LEVEL < 2:
            for f in range(tower):
                if (i + f * 3) % 4 == 0:
                    z = GF + f * FH
                    b.box('paint', x + 0.1, x + 0.62, -0.52, -0.46, z + 0.06, z + FH - 0.12, 'turq' if (i + f) % 2 else 'coral', skip='b')
    # the tower's gables, with a mural on the one that faces along the beach
    for x, side in ((T0, -1), (T1, 1)):
        end_wall(b, x, 0.0, LB, wtop, ttop, side, tower - wings, FH, side < 0)
    mosaic(b, rnd, T1, 1.6, LB - 1.6, wtop + 1.0, ttop - 0.8, 1)
    end_wall(b, 0.0, 0.0, LB, GF, wtop, -1, wings, FH)
    end_wall(b, LA, 0.0, LB, GF, wtop, 1, wings, FH)
    parapet(b, 0.0, T0, -0.3, LB + 0.3, wtop)
    parapet(b, T1, LA, -0.3, LB + 0.3, wtop)
    parapet(b, T0, T1, -0.5, LB + 0.3, ttop)
    # the top: a restaurant pavilion under a butterfly roof
    b.box('walls', 13.0, 23.0, 3.5, 9.5, ttop, ttop + 0.7, 'wall', skip='bt')
    for x0, x1, y, s in ((13.0, 23.0, 3.5, -1), (13.0, 23.0, 9.5, 1)):
        for i in range(5):
            a = x0 + i * 2.0
            window(b, rnd, a + 0.05, a + 1.95, y, ttop + 0.7, ttop + 2.7, s)
    for x in (13.0, 23.0):
        b.quad('glass', (x, 3.5, ttop + 0.7), (x, 9.5, ttop + 0.7), (x, 9.5, ttop + 2.7), (x, 3.5, ttop + 2.7), 'glass')
    for y0, y1, z0, z1 in ((2.4, 6.5, ttop + 3.6, ttop + 2.8), (6.5, 10.6, ttop + 2.8, ttop + 3.6)):
        b.quad('trim', (12.2, y0, z0), (23.8, y0, z0), (23.8, y1, z1), (12.2, y1, z1), 'trim')
        b.quad('paint', (12.2, y1, z1 - 0.16), (23.8, y1, z1 - 0.16), (23.8, y0, z0 - 0.16), (12.2, y0, z0 - 0.16), 'butter')
    roof_things(b, rnd, T0, T1, ttop + 3.4, tanks=(), aerials=4)
    roof_things(b, rnd, 0.0, T0, wtop, tanks=((0.45, 8.5),), aerials=2)
    roof_things(b, rnd, T1, LA, wtop, tanks=((0.6, 8.5),), aerials=2)
    for x in (12.4, 18.0, 23.6):
        b.bar('iron', (x, -0.3, ttop), (x, -0.3, ttop + 3.0), 0.09, 'iron')
    b.bar('iron', (12.0, -0.3, ttop + 1.3), (24.0, -0.3, ttop + 1.3), 0.08, 'iron')
    text(b, 'HOTEL CARIBE', 18.0, -0.42, ttop + 1.45, 1.75, 'neon_b', width=11.6)
    # the entrance: a flat slab that sweeps out in a curve, on a row of thin columns
    n = 14 if LEVEL == 0 else 7
    edge = lambda i: (door_x - 6.5 + 13.0 * i / n, -2.6 - 3.6 * math.sin(math.pi * i / n))
    for i in range(n):
        (x0, y0), (x1, y1) = edge(i), edge(i + 1)
        b.quad('trim', (x0, y0, 3.75), (x1, y1, 3.75), (x1, 0.3, 3.75), (x0, 0.3, 3.75), 'trim')
        b.quad('paint', (x0, 0.3, 3.45), (x1, 0.3, 3.45), (x1, y1, 3.45), (x0, y0, 3.45), 'butter')
        b.quad('paint', (x0, y0, 3.45), (x1, y1, 3.45), (x1, y1, 3.75), (x0, y0, 3.75), 'turq')
    for i in (2, n - 2) if LEVEL else (3, 11):   # (two columns, framing the way in)
        x, y = edge(i)
        b.cyl('trim', x, y + 0.45, 0.0, 3.45, 0.1, 'trim', 8)
    grounds(b, rnd, door_x, (13.0, 24.0))
    return b


HOTELS = {'building20': marazul, 'building21': atlantico, 'building22': caribe}


def build(name, level):
    global LEVEL
    LEVEL = level
    b = HOTELS[name]()
    return {k: m for k, m in b.mb.items() if m.v}
