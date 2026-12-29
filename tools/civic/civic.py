# The civic buildings of Isla Roja as they stood in 1970 Cuba, in the places that until now held plain boxes:
#
#   iglesia      the cathedral: a colonial baroque front of coral limestone (curved gable, saints in niches, engaged columns, two unequal
#                bell towers), a tiled nave and aisles, a domed crossing, an apse, and a railed atrium before it
#   camposanto   its cemetery: a whitewashed wall and arched gate, marble vaults, headstones, angels, family mausoleums, cypresses
#   apartamentos the INIT holiday apartments of Playa del Este: four floors of the 1950s, balconies, sun breakers, a breeze-block stair
#   restaurante  a beach restaurant under thin concrete shell vaults, its glass front shut, a terrace with tables
#   casa_segura  the safehouse: a two-storey house with a green door and a balcony
#
# Nothing can be entered: every door is shut and behind each window is only the shallow dark box that carries the room's night light.
# The atrium, the cemetery and the terraces are open ground one walks on. The frame is houses.py's: x along the front from its left end
# seen from the street, y back from the front (negative: toward the street), z up, z = 0 the floor, which the game sets on graded ground.
import math, os, random, sys
import bpy
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'buildings'))
sys.path.insert(0, os.path.join(HERE, '..', 'houses'))
from geo import V, Frame, box, prism, lathe, sweep, arch_outline, offset_outline, ring
import parts as P
import ornament as orn
import houses as H

LEVEL = 0          # 0 near, 1 far, 2 box (set by build)


# ------------------------------------------------------------------ small helpers
def FR(x=0.0, y=0.0, z=0.0):
    """The frame of a wall facing the street: u along +x, w toward the street."""
    return Frame((x, y, z), (1, 0, 0), (0, -1, 0))


def cube(mb, k, x0, x1, y0, y1, z0, z1, mat):
    box(mb[k], FR(), x0, x1, -y1, -y0, z0, z1, mat)


def grid(mb, k, x0, x1, y0, y1, z, mat, step=2.0):
    """A flat floor cut into cells (so the baked shade under what stands on it has somewhere to go)."""
    s = step if LEVEL == 0 else step * 3 if LEVEL == 1 else 1e9
    nx, ny = max(1, math.ceil((x1 - x0) / s)), max(1, math.ceil((y1 - y0) / s))
    pts = [(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, z) for j in range(ny + 1) for i in range(nx + 1)]
    mb[k].add(pts, [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i)
                    for j in range(ny) for i in range(nx)], mat)


def quad3(mb, k, a, b, c, d, mat):
    mb[k].add([a, b, c, d], [(0, 1, 2, 3)], mat)


def mould(mb, x0, x1, y0, y1, z, mat='stone', big=True):
    """A cornice all round a block."""
    if LEVEL == 2:
        box(mb['stone'], FR(), x0 - 0.2, x1 + 0.2, -y1 - 0.2, -y0 + 0.2, z, z + 0.3, mat)
        return
    H.cornice(mb['stone'], x0, x1, y0, y1, z, H.CORNICE if big else H.BAND, mat)


def cross(mb, x, y, z, h, t=0.14, mat='stone', k='stone'):
    cube(mb, k, x - t / 2, x + t / 2, y - t / 2, y + t / 2, z, z + h, mat)
    cube(mb, k, x - h * 0.3, x + h * 0.3, y - t / 2 + 0.01, y + t / 2 - 0.01, z + h * 0.6, z + h * 0.6 + t, mat)


def urn(mb, x, y, z, s=0.7):
    if LEVEL == 2:
        return
    lathe(mb['stone'], FR(x, y, z), P.URN, 10 if LEVEL == 0 else 6, 'stone', scale=s)


def text(mb, s, x, y, z, size, mat, width=None, k='iron'):
    """Raised letters facing the street, their baseline at z, centred on x, standing out from the face at y."""
    if LEVEL == 2:
        return
    cu = bpy.data.curves.new('sign', 'FONT')
    cu.body = s
    cu.size = size
    cu.align_x = 'CENTER'
    cu.extrude = 0.04
    cu.offset = size * 0.018
    cu.resolution_u = 3 if LEVEL == 0 else 1
    ob = bpy.data.objects.new('sign', cu)
    bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    sx = 1.0
    if width and me.vertices:
        xs = [v.co.x for v in me.vertices]
        sx = min(1.0, width / (max(xs) - min(xs)))
    mb[k].add([(x + v.co.x * sx, y - v.co.z, z + v.co.y) for v in me.vertices], [tuple(p.vertices) for p in me.polygons], mat)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    bpy.data.curves.remove(cu)


def statue(mb, x, y, z, h=1.6, mat='marble'):
    """A robed saint: the mantle, the head, the halo."""
    if LEVEL == 2:
        return
    S = mb['stone']
    F = FR(x, y, z)
    n = 10 if LEVEL == 0 else 6
    k = h / 1.6
    lathe(S, F, [(0.3 * k, 0.0), (0.27 * k, 0.3 * k), (0.2 * k, 0.75 * k), (0.23 * k, 1.05 * k), (0.2 * k, 1.2 * k), (0.07 * k, 1.28 * k)], n, mat, sy=0.75)
    lathe(S, F, [(0.0, 1.25 * k), (0.11 * k, 1.34 * k), (0.12 * k, 1.44 * k), (0.07 * k, 1.53 * k), (0.0, 1.56 * k)], n, mat)
    if LEVEL == 0:
        P.tube(mb['stone'], [F(0.2 * k * math.cos(a), -0.05, 1.47 * k + 0.2 * k * math.sin(a)) for a in [i * math.pi / 8 for i in range(17)]], 0.018, 'brass', 5)
        P.tube(mb['stone'], [F(-0.2 * k, 0.1, 0.75 * k), F(0.0, 0.2, 0.92 * k), F(0.2 * k, 0.1, 0.75 * k)], 0.05 * k, mat, 6)


def angel(mb, x, y, z, rnd):
    """A marble angel with folded wings, over a grave."""
    statue(mb, x, y, z, 1.35)
    if LEVEL == 2:
        return
    F = FR(x, y, z)
    for s in (-1, 1):
        wing = [(0.1 * s, 0.45), (0.3 * s, 0.6), (0.52 * s, 1.0), (0.55 * s, 1.55), (0.44 * s, 1.35), (0.34 * s, 1.18), (0.16 * s, 1.06)]
        prism(mb['stone'], F, wing, -0.16, -0.09, 'marble')


def bell(mb, x, y, z, r=0.55):
    if LEVEL == 2:
        return
    F = FR(x, y, z)
    n = 14 if LEVEL == 0 else 8
    lathe(mb['iron'], F, [(r, 0.0), (r * 0.82, r * 0.18), (r * 0.62, r * 0.6), (r * 0.52, r * 1.25), (r * 0.3, r * 1.45), (0.0, r * 1.5)], n, 'bronze', cap=False)
    cube(mb, 'wood', x - r * 1.5, x + r * 1.5, y - 0.09, y + 0.09, z + r * 1.5, z + r * 1.5 + 0.2, 'beam')


def cypress(mb, x, y, z, rnd, h=6.0):
    """A clipped-looking dark cypress: a ragged spindle."""
    CL = mb['cloth']
    lathe(mb['wood'], FR(x, y, z), [(0.14, -0.3), (0.1, 0.8)], 6, 'stem', cap=False)
    if LEVEL == 2:
        lathe(CL, FR(x, y, z), [(0.3, 0.5), (0.65, h * 0.35), (0.0, h)], 5, 'cypress', cap=False)
        return
    n, m = (11, 16) if LEVEL == 0 else (7, 6)
    pts = []
    for j in range(m + 1):
        t = j / m
        r = 0.72 * math.sin(math.pi * min(1.0, t * 0.82 + 0.12)) ** 0.8 * (1 - t ** 4)
        for i in range(n):
            a = 2 * math.pi * (i + (j % 2) * 0.5) / n
            rr = r * rnd.uniform(0.78, 1.18)
            pts.append((x + math.cos(a) * rr, y + math.sin(a) * rr, z + 0.55 + (h - 0.55) * t + rnd.uniform(-0.1, 0.1) * (0 < j < m)))
    CL.add(pts, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(m) for i in range(n)], 'cypress')


def bench(mb, x, y, ang, rnd):
    if LEVEL == 2:
        return
    c, s = math.cos(ang), math.sin(ang)
    F = Frame((x, y, 0), (c, s, 0), (s, -c, 0))
    W, I = mb['wood'], mb['iron']
    for u in (-0.85, 0.85):
        box(I, F, u - 0.04, u + 0.04, -0.22, 0.24, 0.0, 0.44, 'iron')
        box(I, F, u - 0.04, u + 0.04, -0.24, -0.18, 0.44, 0.95, 'iron')
    for k in range(3 if LEVEL == 0 else 1):
        d = 0.17 * k
        box(W, F, -1.0, 1.0, -0.19 + d, -0.05 + d if LEVEL == 0 else 0.24, 0.44, 0.49, 'planks')
    box(W, F, -1.0, 1.0, -0.23, -0.19, 0.62, 0.92, 'planks')


def flowers(mb, x, y, z, rnd, n=14, spread=0.25):
    if LEVEL:
        return
    H.leaves(mb, V((x, y, z + 0.14)), (spread, spread, 0.12), n, 0.07, ['leaf', 'leaf2'], rnd)
    H.leaves(mb, V((x, y, z + 0.22)), (spread * 0.8, spread * 0.8, 0.08), n // 2, 0.055, [rnd.choice(['bract', 'bract2', 'cloth_w', 'cloth_y'])], rnd)


def stained(mb, F, o, rnd, cols=2):
    """A church window: stone tracery, leaded coloured panes."""
    if LEVEL == 2:
        return
    u0, u1, z0, zs = o['u0'], o['u1'], o['z0'], o['zs']
    ol = H.outline(o)
    ring(mb['stone'], F, ol, offset_outline(ol, -0.1), -0.26, -0.14, 'stone')
    a, b = u0 + 0.1, u1 - 0.1
    colours = ['sg_blue', 'sg_red', 'sg_amber', 'sg_green', 'sg_clear']
    rows = max(2, int((zs - z0) / 0.6))
    for i in range(cols if LEVEL == 0 else 1):
        n = cols if LEVEL == 0 else 1
        ua, ub = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
        for j in range(rows if LEVEL == 0 else 1):
            m = rows if LEVEL == 0 else 1
            za, zb = z0 + 0.1 + (zs - z0 - 0.1) * j / m, z0 + 0.1 + (zs - z0 - 0.1) * (j + 1) / m
            mb['glass'].add([F(ua, -0.2, za), F(ub, -0.2, za), F(ub, -0.2, zb), F(ua, -0.2, zb)], [(0, 1, 2, 3)], rnd.choice(colours))
            if LEVEL == 0 and j:
                box(mb['iron'], F, ua, ub, -0.21, -0.18, za - 0.015, za + 0.015, 'iron')
    if o['kind'] == 'round':
        if LEVEL == 0:
            P.mediopunto(mb['wood'], mb['glass'], F, (u0 + u1) / 2, zs, (u1 - u0) / 2 - 0.1, w=-0.2)
        else:
            top = [(u, z) for u, z in offset_outline(ol, -0.1) if z >= zs - 1e-3]
            mb['glass'].add([F(u, -0.2, z) for u, z in top], [tuple(range(len(top)))], 'sg_amber')
    if LEVEL == 0 and cols > 1:
        box(mb['stone'], F, (a + b) / 2 - 0.04, (a + b) / 2 + 0.04, -0.24, -0.15, z0, zs, 'stone')


def low_wall(mb, a, b, z=0.0, rail=True):
    """The atrium's and terraces' boundary: a low rendered wall, its coping, iron railing over it. a, b: (x, y)."""
    ax, ay = a
    bx, by = b
    d = math.hypot(bx - ax, by - ay)
    if d < 0.1:
        return
    ux, uy = (bx - ax) / d, (by - ay) / d
    F = Frame((ax, ay, z), (ux, uy, 0), (uy, -ux, 0))
    box(mb['walls'], F, 0, d, -0.17, 0.17, -0.6, 0.75, 'wall')
    if LEVEL < 2:
        box(mb['stone'], F, 0, d, -0.22, 0.22, 0.75, 0.86, 'stone')
    if rail:
        H.railing(mb, a, b, z + 0.86, z + 1.95)


def parapet(mb, k, x0, x1, y0, y1, z0, z1, t, mat):
    """A low wall round a flat roof: front and back whole, the sides between them (no two faces lie on one another)."""
    cube(mb, k, x0, x1, y0, y0 + t, z0, z1, mat)
    cube(mb, k, x0, x1, y1 - t, y1, z0, z1, mat)
    cube(mb, k, x0, x0 + t, y0 + t, y1 - t, z0, z1, mat)
    cube(mb, k, x1 - t, x1, y0 + t, y1 - t, z0, z1, mat)


# ------------------------------------------------------------------ the church
def tower(mb, x0, x1, y0, y1, zb, rnd):
    """One bell tower: the shaft to the entablature, the open belfry up to zb + 5, a drum, a dome and a cross."""
    S, W = mb['stone'], mb['walls']
    w = x1 - x0
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    F4 = H.faces(x0, x1, y0, y1)
    for key, (F, L) in F4.items():
        ops = [H.op(L / 2, 1.0, 8.6, 10.2, 'round')] if key in ('front', 'left', 'right') else []
        if key == 'front':
            H.wall(mb, F, L, 0.0, 7.6, [H.op(L / 2, 1.2, 3.2, 4.8, 'round')], 'coral', 0.35)
        else:
            H.wall(mb, F, L, 0.0, 7.6, [], 'coral')
        H.wall(mb, F, L, 7.6, zb, ops, 'coral', 0.35)
        for o in ops:
            stained(mb, F, o, rnd, 1)
            H.surround(mb, F, o, w=0.2, proj=0.1)
        if key == 'front':
            o = H.op(L / 2, 1.2, 3.2, 4.8, 'round')
            H.shutters(mb, F, o, rnd)
            H.surround(mb, F, o, w=0.2, proj=0.1)
        if LEVEL < 2:          # corner pilasters
            for u in (0.0, L - 0.55):
                box(S, F, u, u + 0.55, 0.0, 0.13, 0.0, zb, 'coral_d')
                box(S, F, u - 0.07, u + 0.62, 0.0, 0.2, 0.0, 0.5, 'coral_d')
                box(S, F, u - 0.07, u + 0.62, 0.0, 0.2, zb - 0.35, zb, 'stone')
    mould(mb, x0, x1, y0, y1, 7.3)
    mould(mb, x0, x1, y0, y1, zb)
    # the belfry: four walls pierced right through, the bell between them
    z0, z1 = zb + 0.31, zb + 4.6
    bx0, bx1, by0, by1 = x0 + 0.3, x1 - 0.3, y0 + 0.3, y1 - 0.3
    for key, (F, L) in H.faces(bx0, bx1, by0, by1).items():
        o = H.op(L / 2, L - 1.7, z0 + 0.45, z1 - 0.4 - (L - 1.7) / 2, 'round')
        if LEVEL == 2:
            H.quad(W, F, 0, L, z0, z1, 'coral')
            mb['glass'].add([F(u, 0.02, z) for u, z in H.outline(o)], [tuple(range(len(H.outline(o))))], 'void')
            continue
        P.wall_cell(W, F, 0, L, z0, z1, o, 'coral', depth=0.45, room=False)
        H.surround(mb, F, o, sill=True, w=0.18, proj=0.09)
        for u in (0.05, L - 0.45):
            box(S, F, u, u + 0.4, 0.0, 0.11, z0, z1, 'coral_d')
    if LEVEL < 2:
        grid(mb, 'base', bx0, bx1, by0, by1, z0 + 0.01, 'floor')
        quad3(mb, 'base', (bx0, by0, z1 - 0.02), (bx0, by1, z1 - 0.02), (bx1, by1, z1 - 0.02), (bx1, by0, z1 - 0.02), 'soffit')
        bell(mb, cx, cy, z0 + 1.7, min(0.75, w * 0.14))
    mould(mb, bx0, bx1, by0, by1, z1)
    for x in (bx0 + 0.15, bx1 - 0.15):
        for y in (by0 + 0.15, by1 - 0.15):
            urn(mb, x, y, z1 + 0.31, 0.85)
    r = w / 2 - 0.75
    n = 8
    zd = z1 + 0.31
    lathe(S, FR(cx, cy, zd), [(r, 0.0), (r, 1.1), (r + 0.2, 1.15), (r + 0.2, 1.3)], n, 'coral')
    seg = 16 if LEVEL == 0 else 8
    lathe(S, FR(cx, cy, zd + 1.3), [(r, 0.0), (r * 0.95, r * 0.4), (r * 0.74, r * 0.78), (r * 0.42, r * 1.02), (0.3, r * 1.13), (0.0, r * 1.15)], seg, 'dome')
    top = zd + 1.3 + r * 1.12
    lathe(S, FR(cx, cy, top), [(0.3, 0.0), (0.3, 0.5), (0.4, 0.55), (0.12, 0.95), (0.0, 1.0)], n, 'stone')
    cross(mb, cx, cy, top + 0.95, 1.1, 0.11, 'iron', 'iron')


def church_front(mb, rnd):
    """The baroque front between the towers: u is the model's x (7..19), the wall at y = 10."""
    S, W = mb['stone'], mb['walls']
    y = 10.0
    F = FR(0.0, y)
    main = H.op(13.0, 3.0, 0.6, 4.4, 'round', depth=0.55)
    sides = [H.op(x, 1.7, 0.6, 3.5, 'round', depth=0.45) for x in (9.3, 16.7)]
    low = [main] + sides
    ops = sorted(low, key=lambda o: o['u0'])
    # the wall, in the facade's own u (7..19)
    Fw = FR(7.0, y)
    H.wall(mb, Fw, 12.0, 0.0, 7.6, [dict(o, u0=o['u0'] - 7.0, u1=o['u1'] - 7.0) for o in ops], 'coral', 0.45)
    for o in low:
        H.porton(mb, F, o, rnd)
        H.surround(mb, F, o, w=0.32 if o is main else 0.24, proj=0.14)
    choir = H.op(13.0, 2.2, 8.4, 10.6, 'round', depth=0.4)
    niches = [H.op(x, 1.3, 8.6, 10.5, 'round', depth=0.4) for x in (9.3, 16.7)]
    up = sorted([choir] + niches, key=lambda o: o['u0'])
    H.wall(mb, Fw, 12.0, 7.6, 13.0, [dict(o, u0=o['u0'] - 7.0, u1=o['u1'] - 7.0) for o in up], 'coral', 0.4)
    stained(mb, F, choir, rnd)
    H.surround(mb, F, choir, w=0.3, proj=0.14)
    for o in niches:
        H.surround(mb, F, o, w=0.22, proj=0.16)
        if LEVEL < 2:
            x = (o['u0'] + o['u1']) / 2
            cube(mb, 'stone', x - 0.55, x + 0.55, y - 0.2, y + 0.2, 8.6, 8.8, 'stone')
            statue(mb, x, y + 0.02, 8.8, 1.75)
    # engaged columns in pairs either side of the great door, single ones at the ends
    for x in (7.55, 10.6, 11.15, 14.85, 15.4, 18.45):
        if LEVEL == 2:
            cube(mb, 'stone', x - 0.22, x + 0.22, y - 0.35, y, 0.6, 7.2, 'coral_d')
            continue
        cube(mb, 'stone', x - 0.3, x + 0.3, y - 0.55, y, 0.0, 1.3, 'coral_d')
        H.column(mb, x, y - 0.24, 1.3, 7.3, 0.2, 'coral_d')
        cube(mb, 'stone', x - 0.26, x + 0.26, y - 0.14, y, 7.9, 12.7, 'coral_d')
        cube(mb, 'stone', x - 0.34, x + 0.34, y - 0.2, y, 12.4, 12.7, 'stone')
    for z in (7.3, 12.7):
        if LEVEL == 2:
            cube(mb, 'stone', 7.0, 19.0, y - 0.45, y, z, z + 0.45, 'stone')
        else:
            sweep(S, [(19.0, y), (7.0, y)], H.CORNICE, 'stone', z0=z)
            cube(mb, 'stone', 7.0, 19.0, y - 0.14, y, z - 0.45, z, 'coral_d')
    if LEVEL == 0:
        orn.emit(mb['orn'], F, orn.cartouche(3.6, 1.2), 'stone', 13.0, 6.15, w0=0.02, depth=1.6)
        for x in (9.3, 16.7):
            orn.emit(mb['orn'], F, orn.swag_panel(1.9, 0.75), 'stone', x, 5.25, w0=0.02, depth=1.4)
            orn.emit(mb['orn'], F, orn.rosette(0.45), 'stone', x, 11.5, w0=0.02, depth=1.6)
        orn.emit(mb['orn'], F, orn.cartouche(2.6, 0.9), 'stone', 13.0, 11.75, w0=0.02, depth=1.4)
        for x in (10.6, 11.15, 14.85, 15.4):
            orn.emit(mb['orn'], F.sub(0, 0.42, 0), orn.capital(0.56, 0.45), 'stone', x, 6.82, depth=1.3)
    # the gable: concave sweeps up to a rounded head, a shell of a niche and the cross over it
    z = 13.0 + 0.31
    half = [(6.0, 0.0), (6.0, 0.55), (5.2, 0.62), (4.3, 0.95), (3.55, 1.55), (3.05, 2.3), (2.85, 2.95), (2.6, 3.1)]
    head = [(2.6 * math.cos(a), 3.1 + 2.0 * math.sin(a)) for a in [math.pi * i / 16 for i in range(1, 16)]]
    right = [(13.0 + dx, z + dz) for dx, dz in half]
    pts = right + [(13.0 + dx, z + dz) for dx, dz in head] + [(13.0 - dx, z + dz) for dx, dz in half[::-1]]
    prism(W, F, pts, -0.5, 0.0, 'coral')
    prism(W, F, [(7.0, 12.7), (19.0, 12.7), (19.0, z + 0.02), (7.0, z + 0.02)], -0.5, 0.0, 'coral')
    if LEVEL < 2:
        for a, b in zip(pts[:-1], pts[1:]):
            P.bar(S, F, a, b, 0.24, -0.55, 0.18, 'stone')
        o = [(13.0 + 0.8 * math.cos(a), z + 2.4 + 0.8 * math.sin(a)) for a in [2 * math.pi * i / 16 for i in range(16)]]
        ring(S, F, offset_outline(o, 0.25), o, 0.0, 0.14, 'stone')
        mb['glass'].add([F(u, 0.02, zz) for u, zz in o], [tuple(range(16))], 'sg_blue')
        for x in (7.4, 18.6):
            cube(mb, 'stone', x - 0.3, x + 0.3, y - 0.05, y + 0.5, z, z + 0.9, 'coral_d')
            urn(mb, x, y + 0.22, z + 0.9, 1.0)
    cross(mb, 13.0, y + 0.22, z + 5.1, 1.9, 0.18)


def church_body(mb, rnd):
    """Nave, aisles, apse, crossing dome, roofs."""
    S, W = mb['stone'], mb['walls']
    # nave x 7..19, y 10.5..38, to 11 m; aisles x 3..7 and 19..23 from behind the towers, to 6.2 m
    for side, x in (('left', 7.0), ('right', 19.0)):
        F = Frame((x, 38.0, 0), (0, -1, 0), (-1, 0, 0)) if side == 'left' else Frame((x, 10.5, 0), (0, 1, 0), (1, 0, 0))
        ops = [H.op(u, 1.3, 7.7, 9.3, 'round', depth=0.35) for u in (4.0, 9.0, 14.0, 19.0, 24.0)]
        H.wall(mb, F, 27.5, 6.0, 11.0, ops, 'wall', 0.35)
        for o in ops:
            stained(mb, F, o, rnd, 1)
            H.surround(mb, F, o, w=0.16, proj=0.07)
    for side, xa, xb in (('left', 3.0, 7.0), ('right', 19.0, 23.0)):
        ya, yb = 16.0, 36.0
        xo = xa if side == 'left' else xb
        F = Frame((xo, yb, 0), (0, -1, 0), (-1, 0, 0)) if side == 'left' else Frame((xo, ya, 0), (0, 1, 0), (1, 0, 0))
        ops = [H.op(u, 1.4, 2.0, 3.9, 'round', depth=0.4) for u in (2.6, 7.6, 12.6, 17.4)]
        H.wall(mb, F, yb - ya, 0.0, 5.8, ops, 'wall', 0.4)
        for o in ops:
            stained(mb, F, o, rnd, 1)
            H.surround(mb, F, o, w=0.18, proj=0.08)
            H.reja(mb, F, o) if LEVEL == 0 and rnd.random() < 0.0 else None
        for u in (0.3, 5.1, 10.1, 15.0, 19.7):          # buttresses
            prism(S, Frame(F(u - 0.35, 0.0, 0.0), F.N, F.X), [(0.0, 0.0), (0.75, 0.0), (0.75, 3.6), (0.35, 4.9), (0.0, 5.4)], 0.0, 0.7, 'coral_d')
        for yy, fc in ((ya, -1), (yb, 1)):                # the aisle's two ends, up into the slope of its roof
            x_hi = 7.0 if side == 'left' else 19.0
            pts = [(xo, yy, 0.0), (x_hi, yy, 0.0), (x_hi, yy, 7.2), (xo, yy, 5.8)]
            W.add(pts, [(0, 1, 2, 3)], 'wall')
        if LEVEL < 2:
            sweep(S, [(xo, yb), (xo, ya)] if side == 'right' else [(xo, ya), (xo, yb)], H.BAND, 'stone', z0=5.6)
        over = -0.35 if side == 'left' else 0.35
        x_hi = 7.0 if side == 'left' else 19.0
        e0, e1 = (xo + over, ya - 0.2, 5.75), (xo + over, yb + 0.2, 5.75)
        H.tile_plane(mb, e0, e1, (x_hi, ya - 0.2, 7.35), (x_hi, yb + 0.2, 7.35), rnd)
        # the walls of the nave under the aisle's roof and beyond its ends
        for a, b in ((10.5, ya), (yb, 38.0)):
            Fn = Frame((x_hi, b, 0), (0, -1, 0), (-1, 0, 0)) if side == 'left' else Frame((x_hi, a, 0), (0, 1, 0), (1, 0, 0))
            H.wall(mb, Fn, b - a, 0.0, 6.0, [], 'wall')
    # the nave's roof and its two gable ends
    H.tile_plane(mb, (6.6, 10.6, 10.95), (6.6, 38.3, 10.95), (13.0, 10.6, 14.4), (13.0, 38.3, 14.4), rnd)
    H.tile_plane(mb, (19.4, 38.3, 10.95), (19.4, 10.6, 10.95), (13.0, 38.3, 14.4), (13.0, 10.6, 14.4), rnd)
    P.tube(mb['roof'], [(13.0, 10.6, 14.45), (13.0, 38.3, 14.45)], 0.15, 'tile', 6 if LEVEL == 0 else 4)
    for yy in (10.55, 38.0):
        W.add([(7.0, yy, 11.0), (19.0, yy, 11.0), (13.0, yy, 14.3)], [(0, 1, 2)], 'wall')
    for y0 in (10.5,):
        W.add([(7.0, y0, 0.0), (19.0, y0, 0.0), (19.0, y0, 11.0), (7.0, y0, 11.0)], [(0, 1, 2, 3)], 'shadow')
    H.wall(mb, Frame((19.0, 38.0, 0), (-1, 0, 0), (0, 1, 0)), 12.0, 0.0, 11.0, [], 'wall')
    for F, L in ((Frame((7.0, 38.0, 0), (0, -1, 0), (-1, 0, 0)), 27.5), (Frame((19.0, 10.5, 0), (0, 1, 0), (1, 0, 0)), 27.5)):
        if LEVEL < 2:
            box(S, F, 0.0, L, 0.0, 0.22, 10.7, 10.95, 'stone')
    # the apse: five faces of an octagon, a tiled half cone
    ap = [(8.5, 38.0), (8.5, 41.4), (10.9, 43.8), (15.1, 43.8), (17.5, 41.4), (17.5, 38.0)]
    for (ax, ay), (bx, by) in zip(ap[:-1], ap[1:]):
        d = math.hypot(bx - ax, by - ay)
        ux, uy = (bx - ax) / d, (by - ay) / d
        F = Frame((ax, ay, 0), (ux, uy, 0), (-uy, ux, 0))
        o = [H.op(d / 2, 0.9, 3.4, 6.0, 'round', depth=0.35)] if d > 2.5 else []
        H.wall(mb, F, d, 0.0, 8.6, o, 'wall', 0.35)
        for oo in o:
            stained(mb, F, oo, rnd, 1)
            H.surround(mb, F, oo, w=0.14, proj=0.06)
        H.tile_plane(mb, (ax - uy * 0.35, ay + ux * 0.35, 8.55), (bx - uy * 0.35, by + ux * 0.35, 8.55), (13.0, 38.0, 10.8), (13.0, 38.0, 10.8), rnd)
        if LEVEL < 2:
            P.bar(S, F, (0.0, 8.45), (d, 8.45), 0.24, -0.05, 0.2, 'stone')
    # the crossing's dome on its octagonal drum
    cx, cy, r = 13.0, 31.0, 4.1
    seg = 8
    lathe(S, FR(cx, cy, 12.0), [(r, 0.0), (r, 4.6), (r + 0.3, 4.75), (r + 0.3, 5.05), (r, 5.1)], seg, 'coral')
    if LEVEL < 2:
        for i in range(8):
            a = 2 * math.pi * (i + 0.5) / 8
            ux, uy = -math.sin(a), math.cos(a)
            ax_, ay_ = cx + math.cos(a) * r * 0.924, cy + math.sin(a) * r * 0.924
            F = Frame((ax_ - ux * 0.55, ay_ - uy * 0.55, 0), (ux, uy, 0), (math.cos(a), math.sin(a), 0))
            o = H.op(0.55, 0.8, 13.9, 15.6, 'round')
            mb['glass'].add([F(u, 0.03, z) for u, z in H.outline(o)], [tuple(range(len(H.outline(o))))], 'sg_amber')
            H.surround(mb, F, o, w=0.14, proj=0.1)
    seg = 20 if LEVEL == 0 else 10 if LEVEL == 1 else 8
    lathe(S, FR(cx, cy, 17.05), [(r, 0.0), (r * 0.97, r * 0.28), (r * 0.85, r * 0.56), (r * 0.62, r * 0.8), (r * 0.34, r * 0.94), (0.55, r * 0.99), (0.0, r)], seg, 'dome')
    lathe(S, FR(cx, cy, 17.05 + r * 0.97), [(0.65, 0.0), (0.65, 1.0), (0.82, 1.08), (0.55, 1.4), (0.2, 1.75), (0.0, 1.8)], 8, 'stone')
    cross(mb, cx, cy, 17.05 + r * 0.97 + 1.7, 1.3, 0.12, 'iron', 'iron')
    # the sacristy door at the back of the left aisle, a lantern over it
    F = Frame((7.0, 38.0, 0), (-1, 0, 0), (0, 1, 0))
    o = H.op(2.0, 1.4, 0.05, 2.7, 'seg')
    if LEVEL < 2:
        box(mb['wood'], F, o['u0'], o['u1'], 0.0, 0.08, 0.0, 2.8, 'door')
        H.surround(mb, F, o, w=0.2, proj=0.12)
        H.lantern(mb, F, 3.3, 2.6)


def atrium(mb, rnd):
    """The paved forecourt: low wall and railing, the gate piers, the stone cross, palms, benches and lamps."""
    grid(mb, 'base', 0.0, 26.0, 0.0, 10.0, 0.0, 'flag')
    for x0, x1 in ((0.0, 3.0), (23.0, 26.0)):
        grid(mb, 'base', x0, x1, 10.0, 46.0, 0.0, 'gravel', 3.0)
    grid(mb, 'base', 3.0, 23.0, 38.0, 46.0, 0.0, 'gravel', 3.0)
    for x0, x1 in ((3.0, 7.0), (19.0, 23.0)):          # before and behind the aisles
        grid(mb, 'base', x0, x1, 10.0, 16.0, 0.0, 'gravel', 3.0)
        grid(mb, 'base', x0, x1, 36.0, 38.0, 0.0, 'gravel', 3.0)
    for i, (a, b) in enumerate((((0, 0), (26, 0)), ((26, 0), (26, 46)), ((26, 46), (0, 46)), ((0, 46), (0, 0)))):
        F = Frame((a[0], a[1], 0), ((b[0] - a[0]) / math.hypot(b[0] - a[0], b[1] - a[1]), (b[1] - a[1]) / math.hypot(b[0] - a[0], b[1] - a[1]), 0), (0, 0, 1) if False else ((b[1] - a[1]) / math.hypot(b[0] - a[0], b[1] - a[1]), -(b[0] - a[0]) / math.hypot(b[0] - a[0], b[1] - a[1]), 0))
        H.quad(mb['base'], F, 0, math.hypot(b[0] - a[0], b[1] - a[1]), -2.0, 0.0, 'base')
    low_wall(mb, (0.2, 0.2), (8.6, 0.2))
    low_wall(mb, (17.4, 0.2), (25.8, 0.2))
    low_wall(mb, (0.2, 0.2), (0.2, 45.8))
    low_wall(mb, (25.8, 45.8), (25.8, 0.2))
    low_wall(mb, (25.8, 45.8), (0.2, 45.8), rail=False)
    for x in (8.9, 17.1):
        H.pillar(mb, x, 0.2, 0.0, 2.8, 0.34, urn=True)
    H.gate_leaf(mb, (9.3, 0.3), math.radians(95), 3.6, 0.0, 2.2)
    H.gate_leaf(mb, (16.7, 0.3), math.radians(85), 3.6, 0.0, 2.2)
    # the steps up to the three doors (the doors' sill stands 0.6 m over the atrium)
    for i, (grow, z) in enumerate(((0.9, 0.2), (0.6, 0.4), (0.3, 0.6))):
        cube(mb, 'stone', 7.9 - grow * 0.6, 18.1 + grow * 0.6, 9.35 - grow, 10.0, z - 0.2, z, 'stone')
    # the churchyard cross on its stepped base
    for s, z in ((0.9, 0.22), (0.65, 0.44), (0.42, 0.95)):
        cube(mb, 'stone', 4.0 - s, 4.0 + s, 4.6 - s, 4.6 + s, 0.0 if z < 0.3 else z - 0.3, z, 'coral_d')
    cross(mb, 4.0, 4.6, 0.95, 3.0, 0.2, 'coral')
    H.royal_palm(mb, 1.6, 8.0, 0.0, rnd, 11.0)
    H.royal_palm(mb, 24.4, 8.0, 0.0, rnd, 10.0)
    H.royal_palm(mb, 1.6, 41.0, 0.0, rnd, 9.0)
    for x, y, a in ((21.8, 3.2, 0.0), (21.8, 6.2, math.pi), (4.0, 8.4, 0.0)):
        bench(mb, x, y, a, rnd)
    for x in (7.0, 19.0):
        H.lamp_post(mb, x, 2.4, 0.0)
    for x in (2.3, 23.7):
        for y in (14.0, 22.0, 30.0):
            H.hedge(mb, x - 0.6, x + 0.6, y, 0.0, rnd, 0.6)


def iglesia(mb, rnd):
    atrium(mb, rnd)
    church_body(mb, rnd)
    church_front(mb, rnd)
    tower(mb, 2.0, 7.0, 10.0, 15.6, 13.0, rnd)
    tower(mb, 19.0, 25.0, 10.0, 16.2, 14.6, rnd)


# ------------------------------------------------------------------ the cemetery
CW, CD = 28.0, 46.0       # its walls
GATE = (12.2, 15.8)       # the way in, through the arch


def graves():
    """Where everything stands: [(kind, x, y)] (x, y: the middle), the same in every level and in the collision boxes."""
    rnd = random.Random(1887)
    out = []
    cols = [2.3, 4.6, 6.9, 9.2, 11.4, 16.6, 18.8, 21.1, 23.4, 25.7]
    rows = [6.0, 9.6, 13.2, 16.8, 25.4, 29.0, 32.6, 36.2]
    for j, y in enumerate(rows):
        for i, x in enumerate(cols):
            if (i in (0, 9) and j in (3, 4)) or rnd.random() < 0.06:
                continue
            r = rnd.random()
            kind = 'vault' if r < 0.45 else 'head' if r < 0.68 else 'cross' if r < 0.84 else 'column' if r < 0.91 else 'angel'
            out.append((kind, x, y))
    return out


MAUSOLEA = [(3.6, 42.0, 4.0, 3.6), (9.2, 42.2, 3.6, 3.4), (18.8, 42.2, 3.6, 3.4), (24.4, 42.0, 4.0, 3.6)]
CHAPEL = (11.6, 16.4, 39.4, 44.4)


def grave(mb, kind, x, y, rnd):
    S, I = mb['stone'], mb['iron']
    tint = rnd.choice(['marble', 'marble', 'marble_g', 'coral'])
    if LEVEL == 2:
        cube(mb, 'stone', x - 0.55, x + 0.55, y - 1.1, y + 1.1, 0.0, 0.45, tint)
        if kind != 'vault':
            cube(mb, 'stone', x - 0.3, x + 0.3, y + 0.85, y + 1.05, 0.45, 1.5, tint)
        return
    cube(mb, 'stone', x - 0.6, x + 0.6, y - 1.15, y + 1.15, 0.0, 0.14, 'coral_d')
    cube(mb, 'stone', x - 0.5, x + 0.5, y - 1.05, y + 0.75, 0.14, 0.46, tint)
    if LEVEL == 0:      # the ridged marble lid, its iron rings
        F = FR(x, 0.0, 0.0)
        prism(S, Frame((0, y - 1.02, 0), (1, 0, 0), (0, -1, 0)), [(x - 0.44, 0.46), (x + 0.44, 0.46), (x + 0.3, 0.57), (x - 0.3, 0.57)], -1.74, 0.0, tint)
        for yy in (y - 0.7, y + 0.35):
            for dx in (-0.2, 0.2):
                P.tube(I, [(x + dx + 0.06 * math.cos(a), yy + 0.06 * math.sin(a), 0.59) for a in [k * math.pi / 3 for k in range(7)]], 0.012, 'iron', 4, caps=False)
        if rnd.random() < 0.3:
            flowers(mb, x, y - 0.5, 0.52, rnd, 12, 0.18)
        if rnd.random() < 0.12:
            P.tube(mb['cloth'], [(x + 0.3 * math.cos(a), y - 0.1 + 0.3 * math.sin(a), 0.61) for a in [k * math.pi / 8 for k in range(17)]], 0.07, 'leaf', 5)
    y1 = y + 0.95
    if kind == 'head':
        ol = arch_outline(x - 0.42, x + 0.42, 0.14, 1.05, 'round')
        prism(S, FR(0.0, y1), ol, -0.14, 0.0, tint)
        if LEVEL == 0:
            box(I, FR(x, y1), -0.02, 0.02, 0.0, 0.01, 0.95, 1.35, 'iron')
            box(I, FR(x, y1), -0.11, 0.11, 0.0, 0.01, 1.19, 1.23, 'iron')
            box(S, FR(x, y1), -0.28, 0.28, 0.0, 0.02, 0.5, 0.82, 'marble_g')
    elif kind == 'cross':
        cube(mb, 'stone', x - 0.3, x + 0.3, y1 - 0.22, y1 + 0.18, 0.14, 0.75, tint)
        cross(mb, x, y1 - 0.02, 0.75, rnd.uniform(1.0, 1.5), 0.13, tint)
    elif kind == 'column':
        cube(mb, 'stone', x - 0.3, x + 0.3, y1 - 0.25, y1 + 0.19, 0.14, 0.7, tint)
        h = rnd.uniform(0.7, 1.3)
        lathe(S, FR(x, y1 - 0.03, 0.7), [(0.2, 0.0), (0.2, 0.08), (0.14, 0.12), (0.12, h), (0.17, h + 0.04), (0.13, h + 0.1), (0.0, h + 0.13)], 10 if LEVEL == 0 else 6, tint)
    elif kind == 'angel':
        cube(mb, 'stone', x - 0.34, x + 0.34, y1 - 0.34, y1 + 0.2, 0.14, 0.95, tint)
        angel(mb, x, y1 - 0.06, 0.95, rnd)
    else:
        cube(mb, 'stone', x - 0.42, x + 0.42, y + 0.78, y + 1.0, 0.14, 0.72, tint)
        cross(mb, x, y + 0.89, 0.72, 0.55, 0.08, tint)


def mausoleum(mb, x, y, w, d, rnd, h=2.9):
    """A family's little temple: pilasters, a pediment with a cross, a barred iron door."""
    S, W = mb['stone'], mb['walls']
    x0, x1, y0, y1 = x - w / 2, x + w / 2, y - d / 2, y + d / 2
    cube(mb, 'stone', x0 - 0.2, x1 + 0.2, y0 - 0.35, y1 + 0.2, 0.0, 0.18, 'coral_d')
    for F, L in H.faces(x0, x1, y0, y1).values():
        H.quad(W, F, 0, L, 0.0, h, 'white')
    mould(mb, x0, x1, y0, y1, h, big=False)
    ped = [(x0 - 0.15, h + 0.17), (x1 + 0.15, h + 0.17), (x, h + 0.17 + w * 0.24)]
    prism(W, FR(0.0, y0), ped, -d, 0.05, 'white')
    for a, b in ((ped[0], ped[2]), (ped[2], ped[1])):
        P.bar(S, FR(0.0, y0), a, b, 0.14, -d - 0.05, 0.14, 'marble')
    cross(mb, x, y0 - 0.02, h + 0.17 + w * 0.24, 0.75, 0.11, 'marble')
    if LEVEL == 2:
        mb['glass'].add([(x - 0.55, y0 - 0.02, 0.18), (x + 0.55, y0 - 0.02, 0.18), (x + 0.55, y0 - 0.02, 2.2), (x - 0.55, y0 - 0.02, 2.2)], [(0, 1, 2, 3)], 'void')
        return
    F = FR(x, y0)
    o = H.op(0.0, 1.15, 0.18, 1.85, 'round')
    ol = H.outline(o)
    mb['glass'].add([F(u, 0.012, z) for u, z in ol], [tuple(range(len(ol)))], 'void')
    H.surround(mb, F, o, w=0.14, proj=0.1, mat='marble')
    if LEVEL == 0:
        for k in range(7):
            u = -0.5 + k / 6
            P.tube(mb['iron'], [F(u, 0.05, 0.18), F(u, 0.05, 1.85 + math.sqrt(max(0, 0.33 - u * u)))], 0.014, 'iron', 4)
        box(mb['iron'], F, -0.57, 0.57, 0.035, 0.065, 1.1, 1.16, 'iron')
    for u in (-w / 2 + 0.05, w / 2 - 0.35):
        box(S, F, u, u + 0.3, 0.0, 0.1, 0.18, h, 'marble')
    for u in (-w / 2 + 0.55, w / 2 - 0.55):
        urn(mb, x + u, y0 - 0.22, 0.18, 0.62)


def chapel(mb, rnd):
    """The mortuary chapel at the head of the central walk, with its own little bell gable."""
    S, W = mb['stone'], mb['walls']
    x0, x1, y0, y1 = CHAPEL
    for key, (F, L) in H.faces(x0, x1, y0, y1).items():
        if key == 'front':
            o = H.op(L / 2, 1.8, 0.05, 2.5, 'round')
            H.wall(mb, F, L, 0.0, 4.2, [o], 'white', 0.35)
            H.porton(mb, F, o, rnd)
            H.surround(mb, F, o, w=0.22, proj=0.1)
        else:
            o = [H.op(L / 2, 0.8, 1.6, 2.6, 'round')] if key in ('left', 'right') else []
            H.wall(mb, F, L, 0.0, 4.2, o, 'white', 0.3)
            for oo in o:
                stained(mb, F, oo, rnd, 1)
                H.surround(mb, F, oo, w=0.12, proj=0.05)
    mould(mb, x0, x1, y0, y1, 4.2, big=False)
    xc = (x0 + x1) / 2
    H.tile_plane(mb, (x0 - 0.3, y0, 4.35), (x0 - 0.3, y1 + 0.3, 4.35), (xc, y0, 5.9), (xc, y1 + 0.3, 5.9), rnd)
    H.tile_plane(mb, (x1 + 0.3, y1 + 0.3, 4.35), (x1 + 0.3, y0, 4.35), (xc, y1 + 0.3, 5.9), (xc, y0, 5.9), rnd)
    W.add([(x0, y1, 4.3), (x1, y1, 4.3), (xc, y1, 5.85)], [(0, 1, 2)], 'white')
    # the espadana: a curved wall over the front, its bell in an opening
    pts = [(x0, 4.35), (x1, 4.35), (x1 - 0.3, 5.0), (xc + 1.1, 5.7), (xc + 0.85, 6.7), (xc + 0.4, 7.1), (xc - 0.4, 7.1), (xc - 0.85, 6.7), (xc - 1.1, 5.7), (x0 + 0.3, 5.0)]
    prism(W, FR(0.0, y0), pts, -0.3, 0.02, 'white')
    if LEVEL < 2:
        for a, b in zip(pts[1:], pts[2:] + pts[:1]):
            P.bar(S, FR(0.0, y0), a, b, 0.14, -0.34, 0.1, 'stone')
        ol = arch_outline(xc - 0.4, xc + 0.4, 5.45, 6.15, 'round')
        mb['glass'].add([FR(0.0, y0)(u, 0.035, z) for u, z in ol], [tuple(range(len(ol)))], 'void')
        bell(mb, xc, y0 - 0.12, 5.55, 0.26)
    cross(mb, xc, y0 + 0.14, 7.1, 1.0, 0.11, 'iron', 'iron')


def camposanto(mb, rnd):
    S, W = mb['stone'], mb['walls']
    grid(mb, 'base', 0.0, CW, 0.0, CD, 0.0, 'gravel', 3.0)
    grid(mb, 'base', GATE[0], GATE[1], 0.0, 39.4, 0.012, 'floor')
    grid(mb, 'base', 1.0, GATE[0], 20.0, 22.4, 0.012, 'floor')
    grid(mb, 'base', GATE[1], CW - 1.0, 20.0, 22.4, 0.012, 'floor')
    for F, L in H.faces(0.0, CW, 0.0, CD).values():
        H.quad(mb['base'], F, 0, L, -2.0, 0.0, 'base')
    # the walls: piers every few metres, a tiled coping
    def run(a, b):
        d = math.hypot(b[0] - a[0], b[1] - a[1])
        ux, uy = (b[0] - a[0]) / d, (b[1] - a[1]) / d
        F = Frame((a[0], a[1], 0), (ux, uy, 0), (uy, -ux, 0))
        box(W, F, 0, d, -0.2, 0.2, -0.6, 2.3, 'white')
        if LEVEL == 2:
            return
        box(S, F, 0, d, -0.3, 0.3, 2.3, 2.42, 'stone')
        prism(mb['roof'], Frame(F(0.0, 0.0, 0.0), F.N, F.X), [(-0.26, 2.42), (0.26, 2.42), (0.0, 2.62)], 0.0, d, 'tile2')
        n = max(1, round(d / 4.6))
        for i in range(n + 1):
            u = d * i / n
            box(W, F, u - 0.3, u + 0.3, -0.3, 0.3, -0.6, 2.6, 'white')
            box(S, F, u - 0.38, u + 0.38, -0.38, 0.38, 2.6, 2.72, 'stone')
            if LEVEL == 0:
                lathe(S, F.sub(u, 0, 2.72), [(0.14, 0.0), (0.17, 0.12), (0.05, 0.2), (0.11, 0.3), (0.0, 0.42)], 8, 'stone')
    for a, b in (((0.3, 0.3), (9.8, 0.3)), ((18.2, 0.3), (CW - 0.3, 0.3)), ((CW - 0.3, 0.3), (CW - 0.3, CD - 0.3)),
                 ((CW - 0.3, CD - 0.3), (0.3, CD - 0.3)), ((0.3, CD - 0.3), (0.3, 0.3))):
        run(a, b)
    # the gate: a great arch between pilasters, an entablature with its words, a pediment and cross, the iron leaves standing open
    F = FR(0.0, 0.0)
    o = H.op((GATE[0] + GATE[1]) / 2, GATE[1] - GATE[0], 0.0, 2.6, 'round')
    P.wall_cell(W, F, 9.8, 18.2, 0.0, 5.5, o, 'white', depth=0.7, room=False)
    B = Frame((28.0, 0.7, 0), (-1, 0, 0), (0, 1, 0))
    P.wall_cell(W, B, 9.8, 18.2, 0.0, 5.5, o, 'white', depth=0.001, room=False)
    for x in (9.8, 18.2):
        W.add([(x, 0.0, 0.0), (x, 0.7, 0.0), (x, 0.7, 5.5), (x, 0.0, 5.5)], [(0, 1, 2, 3)], 'white')
    H.surround(mb, F, o, w=0.3, proj=0.12)
    for x in (10.0, 11.2, 16.2, 17.4):
        cube(mb, 'stone', x, x + 0.6, -0.14, 0.0, 0.0, 4.4, 'stone')
        cube(mb, 'stone', x - 0.08, x + 0.68, -0.2, 0.0, 0.0, 0.5, 'coral_d')
        cube(mb, 'stone', x - 0.08, x + 0.68, -0.2, 0.0, 4.15, 4.4, 'stone')
    mould(mb, 9.8, 18.2, 0.0, 0.7, 5.5)
    ped = [(9.6, 5.81), (18.4, 5.81), (14.0, 7.3)]
    prism(W, F, ped, -0.7, 0.05, 'white')
    if LEVEL < 2:
        for a, b in ((ped[0], ped[2]), (ped[2], ped[1])):
            P.bar(S, F, a, b, 0.22, -0.75, 0.2, 'stone')
    cross(mb, 14.0, 0.35, 7.25, 1.5, 0.17)
    for x in (10.2, 17.8):
        urn(mb, x, 0.35, 5.81, 1.0)
    text(mb, 'CAMPOSANTO', 14.0, -0.02, 4.9, 0.6, 'iron', width=7.0)
    H.gate_leaf(mb, (GATE[0] + 0.05, 0.75), math.radians(96), 1.75, 0.0, 2.55)
    H.gate_leaf(mb, (GATE[1] - 0.05, 0.75), math.radians(84), 1.75, 0.0, 2.55)
    for kind, x, y in graves():
        grave(mb, kind, x, y, rnd)
    for x, y, w, d in MAUSOLEA:
        mausoleum(mb, x, y, w, d, rnd)
    chapel(mb, rnd)
    for x, y in ((11.3, 3.0), (16.7, 3.0), (11.3, 19.0), (16.7, 19.0), (11.3, 24.0), (16.7, 24.0), (1.4, 2.0), (26.6, 2.0), (1.4, 44.4), (26.6, 44.4), (6.4, 39.6), (21.6, 39.6)):
        cypress(mb, x, y, 0.0, rnd, rnd.uniform(5.0, 7.0))
    for x, a in ((5.0, 0.0), (23.0, 0.0)):
        bench(mb, x, 2.2, a, rnd)


# ------------------------------------------------------------------ the holiday apartments
def apartamentos(mb, rnd):
    """Four floors of 1950s flats: x 0..30, y 0..12; a walk and planters before them."""
    S, W = mb['stone'], mb['walls']
    LA, LB, FH = 30.0, 12.0, 3.1
    grid(mb, 'base', -1.0, LA + 1.0, -6.0, 0.0, 0.0, 'floor')
    for F, L in H.faces(-1.0, LA + 1.0, -6.0, LB).values():
        H.quad(mb['base'], F, 0, L, -6.0, 0.0, 'base')
    stair = (23.0, 27.0)
    bays = [(0.6 + i * 4.4, 0.6 + (i + 1) * 4.4) for i in range(5)] + [(27.0, 29.6)]
    for f in range(4):
        z0, z1 = f * FH, (f + 1) * FH
        for a, b in bays:
            F = FR(a, 0.9 if f else 0.0)
            L = b - a
            if f == 0:
                door = a < 14 < b
                if door:
                    o = H.op(L / 2, 2.6, 0.05, 2.5, 'flat')
                    H.wall(mb, F, L, z0, z1, [o], 'wall', 0.3)
                    H.casement(mb, F, o, rnd, 3, 2)
                    cube(mb, 'stone', a + 0.3, b - 0.3, -1.6, 0.0, 2.75, 2.93, 'stone')
                    text(mb, 'LAS OLAS', a + L / 2, -1.62, 2.77, 0.34, 'sign_red', width=3.2)
                else:
                    o = H.op(L / 2, L - 1.2, 0.9, 2.4, 'flat')
                    H.wall(mb, F, L, z0, z1, [o], 'wall', 0.3)
                    H.jalousie(mb, F, o, rnd)
                    H.surround(mb, F, o, w=0.1, proj=0.05)
                continue
            ops = [H.op(L * 0.29, min(1.3, L * 0.45), z0 + 0.1, z0 + 2.45, 'flat'), H.op(L * 0.72, min(1.5, L * 0.36), z0 + 0.95, z0 + 2.35, 'flat')]
            H.wall(mb, F, L, z0, z1, ops, 'wall', 0.25)
            H.french(mb, F, ops[0], rnd) if LEVEL < 2 else None
            H.jalousie(mb, F, ops[1], rnd)
            # the balcony: its slab, a solid coloured panel in the middle, iron rails at the sides, a party fin
            cube(mb, 'stone', a, b, -0.45, 0.9, z0 - 0.14, z0, 'stone')
            pa, pb = a + L * 0.18, a + L * 0.82
            cube(mb, 'walls', pa, pb, -0.45, -0.37, z0, z0 + 0.98, 'accent' if (f + int(a)) % 2 else 'accent2')
            if LEVEL < 2:
                for ra, rb in ((a, pa), (pb, b)):
                    H.railing(mb, (ra, -0.41), (rb, -0.41), z0, z0 + 1.02, 'alu', 0.16)
                P.tube(mb['iron'], [(a, -0.41, z0 + 1.06), (b, -0.41, z0 + 1.06)], 0.03, 'alu', 5)
                cube(mb, 'stone', a - 0.06, a + 0.06, -0.45, 0.9, z0, z0 + 2.95, 'stone')
                if LEVEL == 0 and rnd.random() < 0.35:
                    H.washing(mb, F, L * 0.18, L * 0.82, 1.15, z0 + 1.55, rnd)
                if LEVEL == 0 and rnd.random() < 0.3:
                    H.rocker(mb, a + L * rnd.uniform(0.3, 0.7), 0.45, rnd.uniform(-0.5, 0.5), rnd) if False else H.potted(mb, a + 0.5, 0.0, rnd, z0)
    # the roof slab over the balconies and the parapet
    cube(mb, 'stone', 0.2, LA - 0.2, -0.7, 0.9, 4 * FH - 0.05, 4 * FH + 0.2, 'stone')
    grid(mb, 'base', 0.6, 29.6, 0.9, LB, 4 * FH + 0.2, 'roof')
    parapet(mb, 'walls', 0.6, 29.6, 0.9, LB, 4 * FH + 0.2, 4 * FH + 1.0, 0.18, 'wall')
    # the ends and the back: plain walls with rows of windows
    for key, (F, L) in H.faces(0.6, 29.6, 0.9, LB).items():
        if key == 'front':
            continue
        us = [u * L for u in ((0.28, 0.72) if key in ('left', 'right') else (0.08, 0.24, 0.41, 0.59, 0.76, 0.92))]
        for f in range(4):
            ops = [H.op(u, 1.3, f * FH + 1.0, f * FH + 2.3, 'flat') for u in us]
            H.wall(mb, F, L, f * FH, (f + 1) * FH, ops, 'wall', 0.2)
            for o in ops:
                H.jalousie(mb, F, o, rnd)
                if LEVEL == 0:
                    box(S, F, o['u0'] - 0.1, o['u1'] + 0.1, 0.0, 0.16, o['z0'] - 0.09, o['z0'], 'stone')
    # the stair's bay behind its screen: walled like the rest, the service door shut at its foot
    door = H.op(2.2, 1.4, 0.05, 2.4, 'flat')
    H.wall(mb, FR(22.6, 0.9), 4.4, 0.0, FH, [door], 'wall', 0.3)
    H.flush_door(mb, FR(22.6, 0.9), door, rnd) if LEVEL < 2 else None
    H.quad(W, FR(22.6, 0.9), 0.0, 4.4, FH, 4 * FH + 0.2, 'shadow')
    # the ground floor's sides of the recessed balconies
    for x in (0.6, 29.6):
        W.add([(x, 0.0, 0.0), (x, 0.9, 0.0), (x, 0.9, FH), (x, 0.0, FH)], [(0, 1, 2, 3)], 'wall')
    # the stair tower: a breeze-block screen from the first floor to over the roof
    sa, sb = stair
    top = 4 * FH + 2.4
    cube(mb, 'walls', sa - 0.3, sa, -0.75, 0.9, 0.0, top, 'white')
    cube(mb, 'walls', sb, sb + 0.3, -0.75, 0.9, 0.0, top, 'white')
    cube(mb, 'walls', sa - 0.3, sb + 0.3, -0.75, 2.2, top, top + 0.35, 'white')
    mb['glass'].add([(sa, -0.3, FH), (sb, -0.3, FH), (sb, -0.3, top), (sa, -0.3, top)], [(0, 1, 2, 3)], 'void')
    if LEVEL == 2:
        cube(mb, 'stone', sa, sb, -0.65, -0.35, FH, top, 'block')
    else:
        nx, nz = 9, int((top - FH) / 0.44)
        dz, dx = (top - FH) / nz, (sb - sa) / nx
        for i in range(nx + 1):
            cube(mb, 'stone', sa + i * dx - 0.04, sa + i * dx + 0.04, -0.65, -0.4, FH, top, 'block')
        for j in range(nz + 1):
            cube(mb, 'stone', sa, sb, -0.65, -0.4, FH + j * dz - 0.04, FH + j * dz + 0.04, 'block')
        if LEVEL == 0:
            for i in range(nx):
                for j in range(nz):
                    c = (sa + (i + 0.5) * dx, FH + (j + 0.5) * dz)
                    pts = [(c[0] - dx * 0.34, c[1]), (c[0], c[1] - dz * 0.34), (c[0] + dx * 0.34, c[1]), (c[0], c[1] + dz * 0.34)]
                    ring(S, FR(0.0, -0.4), pts, offset_outline(pts, -0.05), 0.0, 0.2, 'block')
    for x in (4.0, 9.5, 17.0):
        H.tank(mb, x, 8.0, 4 * FH + 0.2)
    for x in (6.5, 13.0, 20.0):
        H.aerial(mb, x, 5.0, 4 * FH + 0.2)
    text(mb, 'APARTAMENTOS  I.N.I.T.', 11.5, -0.62, 4 * FH + 0.22, 0.62, 'sign_red', width=12.0)
    # planters along the front, the walk up to the door between them
    for a, b in ((0.0, 10.6), (17.4, 30.0)):
        cube(mb, 'walls', a, b, -5.4, -4.6, -0.3, 0.45, 'white')
        if LEVEL < 2:
            x = a + 0.8
            while x < b - 0.6:
                H.hedge(mb, x - 0.5, x + 0.5, -5.0, 0.4, rnd, 0.45, rnd.choice(['bract', 'bract2']))
                x += 1.6
    H.royal_palm(mb, -0.2, -3.0, 0.0, rnd, 8.0)
    H.royal_palm(mb, 30.2, -3.0, 0.0, rnd, 9.0)
    bench(mb, 5.0, -2.2, 0.0, rnd)
    H.bicycle(mb, 20.0, -0.5, 0.0, 0.0) if LEVEL == 0 else None


# ------------------------------------------------------------------ the beach restaurant
def shell(mb, x0, x1, y0, y1, zs, rise, mat, t=0.12):
    """One thin concrete vault: a parabola across x, running y0..y1, its crown a little higher at the front."""
    n = 14 if LEVEL == 0 else 8 if LEVEL == 1 else 4
    m = 8 if LEVEL == 0 else 3 if LEVEL == 1 else 1
    R = mb['roof']

    def pt(i, j, dz):
        s = i / n
        v = j / m
        lift = 1.0 + 0.32 * (1 - v) ** 2
        return (x0 + (x1 - x0) * s, y0 + (y1 - y0) * v, zs + rise * 4 * s * (1 - s) * lift + dz)

    for dz, m2 in ((t, mat), (0.0, 'white_r')):
        pts = [pt(i, j, dz) for j in range(m + 1) for i in range(n + 1)]
        R.add(pts, [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(m) for i in range(n)], m2)
    for j in (0, m):
        for i in range(n):
            R.add([pt(i, j, 0), pt(i + 1, j, 0), pt(i + 1, j, t), pt(i, j, t)], [(0, 1, 2, 3)], 'white_r')
    for i in (0, n):
        for j in range(m):
            R.add([pt(i, j, 0), pt(i, j + 1, 0), pt(i, j + 1, t), pt(i, j, t)], [(0, 1, 2, 3)], 'white_r')


def table(mb, x, y, rnd, colour):
    """A round table under its umbrella, iron chairs round it."""
    I, W = mb['iron'], mb['wood']
    n = 12 if LEVEL == 0 else 6
    if LEVEL < 2:
        lathe(I, FR(x, y), [(0.28, 0.0), (0.04, 0.05), (0.03, 0.72)], 6, 'alu', cap=False)
        lathe(W, FR(x, y), [(0.0, 0.72), (0.55, 0.73), (0.55, 0.76), (0.0, 0.77)], n, 'frame')
        P.tube(I, [(x, y, 0.76), (x, y, 2.4)], 0.022, 'alu', 5)
    pts = [(x + 1.25 * math.cos(2 * math.pi * i / 8), y + 1.25 * math.sin(2 * math.pi * i / 8), 2.08) for i in range(8)]
    for i in range(8):
        mb['cloth'].add([pts[i], pts[(i + 1) % 8], (x, y, 2.5)], [(0, 1, 2)], colour if i % 2 else 'cloth_w')
    if LEVEL:
        return
    for k in range(3):
        a = k * 2.1 + rnd.random()
        cx, cy = x + math.cos(a) * 0.9, y + math.sin(a) * 0.9
        F = Frame((cx, cy, 0), (-math.sin(a), math.cos(a), 0), (-math.cos(a), -math.sin(a), 0))
        box(W, F, -0.21, 0.21, -0.2, 0.2, 0.43, 0.47, 'planks')
        box(W, F, -0.2, 0.2, -0.22, -0.19, 0.62, 0.86, 'planks')
        for u in (-0.19, 0.19):
            P.tube(I, [F(u, -0.19, 0.0), F(u, -0.2, 0.88)], 0.014, 'iron', 4)
            P.tube(I, [F(u, 0.17, 0.0), F(u, 0.17, 0.44)], 0.014, 'iron', 4)


def restaurante(mb, rnd):
    """x 0..22: the vaulted dining room y 0..8, the kitchens behind to 12, the terrace in front to -7."""
    S, W = mb['stone'], mb['walls']
    grid(mb, 'base', -0.5, 22.5, -7.0, 0.0, 0.0, 'floor')
    for F, L in H.faces(-0.5, 22.5, -7.0, 12.0).values():
        H.quad(mb['base'], F, 0, L, -6.0, 0.0, 'base')
    for i in range(4):
        x0, x1 = i * 5.5, (i + 1) * 5.5
        shell(mb, x0, x1, -1.6, 8.6, 3.5, 1.35, 'shell')
    for i in range(5):
        x = i * 5.5
        for y in (-0.9, 7.9):
            lathe(mb['stone'], FR(x, y), [(0.11, 0.0), (0.13, 3.55)], 10 if LEVEL == 0 else 6, 'marble')
        cube(mb, 'stone', x - 0.13, x + 0.13, -1.6, 8.6, 3.38, 3.56, 'stone')
    # the glass front between steel mullions, set back under the shells, the double door shut in the middle
    y = 0.6
    F = FR(0.0, y)
    for i in range(4):
        x0, x1 = i * 5.5 + 0.1, (i + 1) * 5.5 - 0.1
        cube(mb, 'walls', x0, x1, y - 0.05, y + 0.15, 0.0, 0.45, 'accent')
        mb['glass'].add([F(x0, -0.06, 0.45), F(x1, -0.06, 0.45), F(x1, -0.06, 3.4), F(x0, -0.06, 3.4)], [(0, 1, 2, 3)], 'glass')
        arch = [(x0 + (x1 - x0) * k / 8, 3.4 + 1.2 * 4 * (k / 8) * (1 - k / 8)) for k in range(9)]
        mb['glass'].add([F(u, -0.06, z) for u, z in [(x0, 3.4)] + arch[1:-1] + [(x1, 3.4)]], [tuple(range(9))], 'glass_l')
        if LEVEL < 2:
            n = 5
            for k in range(n + 1):
                u = x0 + (x1 - x0) * k / n
                box(mb['iron'], F, u - 0.03, u + 0.03, -0.08, 0.0, 0.45, 3.4 + 1.2 * 4 * (k / n) * (1 - k / n), 'alu')
            box(mb['iron'], F, x0, x1, -0.08, 0.0, 3.34, 3.44, 'alu')
            box(mb['iron'], F, x0, x1, -0.08, 0.0, 2.45, 2.51, 'alu')
    if LEVEL < 2:
        for u in (9.9, 11.0):
            box(mb['wood'], F, u, u + 1.1, 0.01, 0.06, 0.02, 2.45, 'accent_w')
            if LEVEL == 0:
                pane = [F(u + 0.14, 0.065, 0.9), F(u + 0.96, 0.065, 0.9), F(u + 0.96, 0.065, 2.25), F(u + 0.14, 0.065, 2.25)]
                mb['glass'].add(pane, [(0, 1, 2, 3)], 'glass')
                box(mb['iron'], F, u + (0.93 if u < 10 else 0.12), u + (0.98 if u < 10 else 0.17), 0.06, 0.11, 1.0, 1.4, 'brass')
    # the kitchens: a plain block with a breeze-block band
    for key, (Fk, L) in H.faces(0.0, 22.0, 8.0, 12.0).items():
        if key == 'front':
            H.quad(W, Fk, 0, L, 0.0, 3.5, 'shadow')
            continue
        ops = [H.op(u, 1.2, 1.3, 2.4, 'flat') for u in ((3.0, 8.5, 13.5, 19.0) if key == 'back' else (2.0,))]
        H.wall(mb, Fk, L, 0.0, 3.5, ops, 'wall', 0.2)
        for o in ops:
            H.jalousie(mb, Fk, o, rnd)
    grid(mb, 'base', 0.0, 22.0, 8.0, 12.0, 3.5, 'roof')
    for Fk, L in H.faces(0.0, 22.0, 8.0, 12.0).values():
        box(S, Fk, 0, L, -0.1, 0.1, 3.5, 3.75, 'stone')
    H.tank(mb, 3.0, 10.2, 3.5)
    H.tank(mb, 19.0, 10.2, 3.5)
    # the terrace: its wall with two ways in, the tables, the sign on its two posts
    for a, b in (((-0.3, -6.8), (8.6, -6.8)), ((13.4, -6.8), (22.3, -6.8)), ((-0.3, -6.8), (-0.3, 0.0)), ((22.3, 0.0), (22.3, -6.8))):
        low_wall(mb, a, b, rail=False)
    for i, x in enumerate((3.0, 7.0, 15.0, 19.0)):
        table(mb, x, -3.9 + (i % 2) * 0.5, rnd, 'cloth_r' if i % 2 else 'cloth_b')
    for x in (6.2, 15.8):
        P.tube(mb['iron'], [(x, -6.8, 0.0), (x, -6.8, 3.5)], 0.06, 'iron', 6)
    cube(mb, 'walls', 6.0, 16.0, -6.9, -6.75, 3.2, 4.3, 'white')
    text(mb, 'EL MARINERO', 11.0, -6.92, 3.55, 0.8, 'sign_red', width=9.0)
    text(mb, 'MARISCOS · CERVEZA BIEN FRÍA', 11.0, -6.92, 3.28, 0.2, 'sign_blue', width=8.5)
    H.royal_palm(mb, -0.9, -5.5, 0.0, rnd, 7.0)
    H.royal_palm(mb, 22.9, -5.5, 0.0, rnd, 8.0)
    for x in (1.0, 21.0):
        H.potted(mb, x, -0.6, rnd, 0.0)


# ------------------------------------------------------------------ the safehouse
def casa_segura(mb, rnd):
    """x 0..10, y 0..9, two storeys, the green door in the middle of its front."""
    S, W = mb['stone'], mb['walls']
    LA, LB = 10.0, 9.0
    H.base(mb, 0.0, LA, 0.0, LB, vents=False)
    door = H.op(5.0, 1.6, 0.05, 2.45, 'round')
    wins = [H.op(u, 1.3, 0.9, 2.5, 'seg') for u in (1.9, 8.1)]
    F = FR()
    H.wall(mb, F, LA, 0.0, 3.6, sorted(wins + [door], key=lambda o: o['u0']), 'wall', 0.3)
    H.porton(mb, F, door, rnd)
    H.surround(mb, F, door, w=0.24, proj=0.1)
    for o in wins:
        H.shutters(mb, F, o, rnd)
        H.surround(mb, F, o, w=0.14, proj=0.06)
        H.reja(mb, F, o)
    upper = [H.op(u, 1.25, 3.95, 6.0, 'flat') for u in (1.9, 5.0, 8.1)]
    H.wall(mb, F, LA, 3.6, 7.0, upper, 'wall', 0.3)
    for o in upper:
        H.french(mb, F, o, rnd) if LEVEL < 2 else None
        H.surround(mb, F, o, w=0.16, proj=0.07)
    # the balcony across the front, on iron-braced consoles
    cube(mb, 'stone', 0.3, LA - 0.3, -0.85, 0.0, 3.75, 3.9, 'stone')
    if LEVEL < 2:
        for x in (0.7, 3.45, 6.55, 9.3):
            prism(S, Frame((x - 0.09, 0, 0), (0, -1, 0), (1, 0, 0)), [(0.0, 3.2), (0.72, 3.75), (0.0, 3.75)], 0.0, 0.18, 'stone')
        for a, b in (((0.35, -0.8), (LA - 0.35, -0.8)), ((0.35, -0.8), (0.35, 0.0)), ((LA - 0.35, 0.0), (LA - 0.35, -0.8))):
            H.railing(mb, a, b, 3.9, 4.95, 'iron', 0.13)
        if LEVEL == 0:
            H.potted(mb, 0.8, -0.45, rnd, 3.9)
            H.potted(mb, 9.2, -0.45, rnd, 3.9)
    for key, (Fs, L) in H.faces(0.0, LA, 0.0, LB).items():
        if key == 'front':
            continue
        us = (L * 0.28, L * 0.72)
        for za, zb, zz, k in ((0.0, 3.6, 2.4, 'seg'), (3.6, 7.0, 5.9, 'flat')):
            ops = [H.op(u, 1.1, za + 1.0, zz, k) for u in us]
            H.wall(mb, Fs, L, za, zb, ops, 'wall', 0.25)
            for o in ops:
                H.shutters(mb, Fs, o, rnd)
                H.surround(mb, Fs, o, w=0.12, proj=0.05)
    mould(mb, 0.0, LA, 0.0, LB, 7.0)
    grid(mb, 'base', 0.0, LA, 0.0, LB, 7.32, 'roof')
    parapet(mb, 'walls', 0.0, LA, 0.0, LB, 7.31, 8.0, 0.22, 'wall')
    parapet(mb, 'stone', -0.06, LA + 0.06, -0.06, LB + 0.06, 8.0, 8.12, 0.34, 'stone')
    for x in (0.2, LA - 0.2):
        urn(mb, x, 0.15, 8.12, 0.8)
    H.tank(mb, 7.0, 6.0, 7.32)
    H.aerial(mb, 3.0, 5.0, 7.32)
    H.downpipe(mb, F, 9.8, 7.0)
    H.meter(mb, F, 3.4)
    H.plate(mb, F, 6.15, 1.7)
    if LEVEL < 2:
        H.lantern(mb, F, 6.45, 2.55)
    cube(mb, 'stone', 3.9, 6.1, -0.45, 0.0, -0.3, 0.04, 'stone')


# ------------------------------------------------------------------ the parish church in its big yard
PW, PD = 52.0, 56.0                  # the yard's walls
PY = 26.0                            # where the church's front stands, back from the gate
PFOUNT = (26.0, 13.0)                # the fountain
PPALMS = [(21.4, 3.0, 10.0), (30.6, 3.0, 9.5), (12.0, 22.0, 9.0), (39.0, 22.0, 10.5)]
PFLAME = [(9.0, 6.5), (43.0, 6.0), (8.0, 46.0)]
CEIBA = (42.5, 38.0)


def canopy(mb, x, y, z, rx, rz, n, mats, rnd, size=0.34):
    """A tree's head: clumps of leaves; from far off a lumpy solid of the same size."""
    if LEVEL == 2:
        lathe(mb['cloth'], FR(x, y, z - rz), [(0.0, 0.0), (rx * 0.9, rz * 0.6), (rx * 0.75, rz * 1.5), (0.0, rz * 2)], 6, mats[0], cap=False)
        return
    clumps = 26 if LEVEL == 0 else 9
    for i in range(clumps):
        a, r = i * 2.39996, rx * math.sqrt((i + 0.5) / clumps)
        c = V((x + math.cos(a) * r, y + math.sin(a) * r, z + rz * (1 - (r / rx) ** 2) * 0.8 + rnd.uniform(-0.35, 0.35) * rz))
        m = [mats[0], mats[1]] if i % 3 else [mats[-1]]
        H.leaves(mb, c, (rx * 0.3, rx * 0.3, rz * 0.45), n if LEVEL == 0 else n // 3, size * (1 if LEVEL == 0 else 1.9), m, rnd)


def tree(mb, x, y, rnd, h, rx, rz, mats, trunk=0.3, roots=False):
    W = mb['wood']
    seg = 9 if LEVEL == 0 else 5
    lathe(W, FR(x, y), [(trunk * 1.5, -0.4), (trunk, 0.7), (trunk * 0.8, h * 0.62)], seg, 'stem', cap=False)
    if LEVEL < 2:
        for i in range(5):
            a = i * 1.257 + rnd.uniform(-0.2, 0.2)
            P.tube(W, [(x, y, h * 0.55), (x + math.cos(a) * rx * 0.3, y + math.sin(a) * rx * 0.3, h * 0.8),
                       (x + math.cos(a) * rx * 0.7, y + math.sin(a) * rx * 0.7, h * 0.94)], trunk * 0.3, 'stem', 5)
    if roots and LEVEL < 2:          # the ceiba's buttresses
        for i in range(6):
            a = i * 1.047 + 0.3
            F = Frame((x, y, 0), (math.cos(a), math.sin(a), 0), (-math.sin(a), math.cos(a), 0))
            prism(W, F, [(trunk * 0.5, 0.0), (trunk * 3.0, 0.0), (trunk * 1.5, 0.7), (trunk * 0.8, 2.6)], -0.1, 0.1, 'stem')
    canopy(mb, x, y, h, rx, rz, 34, mats, rnd)


def fountain(mb, x, y, rnd):
    S = mb['stone']
    n = 16 if LEVEL == 0 else 8
    lathe(S, FR(x, y), [(2.5, -0.2), (2.5, 0.55), (2.65, 0.62), (2.65, 0.74), (2.25, 0.74), (2.2, 0.1)], n, 'marble', cap=False)
    mb['glass'].add([(x + 2.22 * math.cos(2 * math.pi * i / n), y + 2.22 * math.sin(2 * math.pi * i / n), 0.5) for i in range(n)], [tuple(range(n))], 'sg_blue')
    lathe(S, FR(x, y), [(0.55, 0.0), (0.3, 0.6), (0.22, 1.5), (0.28, 1.7), (1.05, 1.95), (1.12, 2.08), (0.2, 2.0), (0.14, 2.6), (0.45, 2.85), (0.48, 2.93), (0.1, 2.9), (0.08, 3.3), (0.0, 3.45)], n, 'marble', cap=False)


def parish_church(mb, rnd):
    """Nave x 20..32, y PY..PY+22; a bell tower on its left; the sacristy behind on the right."""
    S, W = mb['stone'], mb['walls']
    y0, y1, eave, ridge = PY, PY + 22.0, 8.0, 11.2
    F = FR(20.0, y0)
    door = H.op(6.0, 2.6, 0.6, 4.3, 'round', depth=0.5)
    sides = [H.op(u, 1.1, 2.2, 4.4, 'round', depth=0.35) for u in (2.0, 10.0)]
    H.wall(mb, F, 12.0, 0.0, eave, sorted([door] + sides, key=lambda o: o['u0']), 'wall', 0.45)
    H.porton(mb, F, door, rnd)
    H.surround(mb, F, door, w=0.34, proj=0.14)
    for o in sides:
        stained(mb, F, o, rnd, 1)
        H.surround(mb, F, o, w=0.18, proj=0.09)
    mould(mb, 20.0, 32.0, y0, y1, eave)
    # the gable: a stepped, curved parapet with a round window and the cross
    z = eave + 0.3
    half = [(6.0, 0.0), (6.0, 0.6), (4.6, 0.8), (3.6, 1.6), (3.0, 2.5), (2.2, 2.7)]
    head = [(2.2 * math.cos(a), 2.7 + 1.5 * math.sin(a)) for a in [math.pi * i / 12 for i in range(1, 12)]]
    pts = [(6.0 + dx, z + dz) for dx, dz in half] + [(6.0 + dx, z + dz) for dx, dz in head] + [(6.0 - dx, z + dz) for dx, dz in half[::-1]]
    prism(W, F, pts, -0.45, 0.0, 'wall')
    o = [(6.0 + 0.75 * math.cos(a), z + 1.7 + 0.75 * math.sin(a)) for a in [2 * math.pi * i / 16 for i in range(16)]]
    mb['glass'].add([F(u, 0.02, zz) for u, zz in o], [tuple(range(16))], 'sg_amber')
    if LEVEL < 2:
        ring(S, F, offset_outline(o, 0.22), o, 0.0, 0.14, 'stone')
        for a, b in zip(pts[:-1], pts[1:]):
            P.bar(S, F, a, b, 0.22, -0.5, 0.16, 'stone')
        for u in (0.0, 3.55, 8.0, 11.55):          # pilasters either side of the door and at the ends
            box(S, F, u, u + 0.45, 0.0, 0.14, 0.0, eave, 'coral_d')
        for u in (0.35, 11.65):
            urn(mb, 20.0 + u, y0 + 0.2, z + 0.62, 0.9)
    cross(mb, 26.0, y0 + 0.22, z + 4.2, 1.5, 0.15)
    # the side walls with their windows and buttresses
    for side, x in (('left', 20.0), ('right', 32.0)):
        Fs = Frame((x, y1, 0), (0, -1, 0), (-1, 0, 0)) if side == 'left' else Frame((x, y0, 0), (0, 1, 0), (1, 0, 0))
        ops = [H.op(u, 1.3, 3.0, 5.8, 'round', depth=0.4) for u in ((3.5, 9.5, 15.5) if side == 'left' else (6.0, 12.0))]
        H.wall(mb, Fs, 22.0, 0.0, eave, ops, 'wall', 0.4)
        for oo in ops:
            stained(mb, Fs, oo, rnd, 1)
            H.surround(mb, Fs, oo, w=0.18, proj=0.08)
        for u in ((0.5, 6.5, 12.5, 18.5) if side == 'left' else (3.0, 9.0, 15.0, 21.2)):
            prism(S, Frame(Fs(u - 0.35, 0.0, 0.0), Fs.N, Fs.X), [(0.0, 0.0), (0.7, 0.0), (0.7, 4.6), (0.3, 6.0), (0.0, 6.5)], 0.0, 0.7, 'coral_d')
    H.wall(mb, Frame((32.0, y1, 0), (-1, 0, 0), (0, 1, 0)), 12.0, 0.0, eave, [], 'wall', 0.4)
    W.add([(20.0, y1, eave), (32.0, y1, eave), (26.0, y1, ridge)], [(0, 1, 2)], 'wall')
    H.tile_plane(mb, (19.6, y0 + 0.45, eave + 0.25), (19.6, y1 + 0.35, eave + 0.25), (26.0, y0 + 0.45, ridge), (26.0, y1 + 0.35, ridge), rnd)
    H.tile_plane(mb, (32.4, y1 + 0.35, eave + 0.25), (32.4, y0 + 0.45, eave + 0.25), (26.0, y1 + 0.35, ridge), (26.0, y0 + 0.45, ridge), rnd)
    P.tube(mb['roof'], [(26.0, y0 + 0.45, ridge + 0.05), (26.0, y1 + 0.35, ridge + 0.05)], 0.15, 'tile', 6 if LEVEL == 0 else 4)
    # the sacristy: a low wing with its own door to the yard
    sx0, sx1, sy0, sy1 = 32.0, 36.6, y0 + 14.0, y1
    for key, (Fk, L) in H.faces(sx0, sx1, sy0, sy1).items():
        if key == 'left':
            continue
        ops = [H.op(L / 2, 1.2, 0.05, 2.5, 'seg')] if key == 'front' else [H.op(L / 2, 1.0, 1.1, 2.4, 'flat')] if key == 'right' else []
        H.wall(mb, Fk, L, 0.0, 3.6, ops, 'wall', 0.3)
        for oo in ops:
            if key == 'front':
                box(mb['wood'], Fk, oo['u0'], oo['u1'], -0.22, -0.14, 0.0, 2.55, 'door')
            else:
                H.jalousie(mb, Fk, oo, rnd)
            H.surround(mb, Fk, oo, w=0.16, proj=0.07)
    H.tile_plane(mb, (sx1 + 0.3, sy1 + 0.2, 3.55), (sx1 + 0.3, sy0 - 0.2, 3.55), (sx0, sy1 + 0.2, 4.7), (sx0, sy0 - 0.2, 4.7), rnd)
    for yy in (sy0, sy1):
        W.add([(sx0, yy, 3.6), (sx1, yy, 3.6), (sx0, yy, 4.7)], [(0, 1, 2)], 'wall')
    tower(mb, 14.6, 20.0, y0, y0 + 5.4, 11.2, rnd)


def parroquia(mb, rnd):
    S = mb['stone']
    # the paths: up the middle from the gate, across the yard, the paved round at the fountain
    grid(mb, 'base', 23.0, 29.0, 0.0, PY - 1.0, 0.0, 'flag')
    grid(mb, 'base', 4.0, 23.0, 12.0, 14.0, 0.0, 'flag')
    grid(mb, 'base', 29.0, 48.0, 12.0, 14.0, 0.0, 'flag')
    grid(mb, 'base', 19.0, 23.0, 9.0, 12.0, 0.0, 'floor')
    grid(mb, 'base', 19.0, 23.0, 14.0, 17.0, 0.0, 'floor')
    grid(mb, 'base', 29.0, 33.0, 9.0, 12.0, 0.0, 'floor')
    grid(mb, 'base', 29.0, 33.0, 14.0, 17.0, 0.0, 'floor')
    grid(mb, 'base', 19.0, 23.0, 12.0, 14.0, 0.005, 'flag')
    grid(mb, 'base', 14.0, 38.0, PY - 3.0, PY, 0.002, 'flag')
    for i, (grow, z) in enumerate(((0.9, 0.2), (0.6, 0.4), (0.3, 0.6))):
        cube(mb, 'stone', 23.6 - grow * 0.6, 28.4 + grow * 0.6, PY - 0.6 - grow, PY, z - 0.2, z, 'stone')
    # the wall and railing round it all, the gate
    low_wall(mb, (0.2, 0.2), (22.7, 0.2))
    low_wall(mb, (29.3, 0.2), (PW - 0.2, 0.2))
    low_wall(mb, (0.2, 0.2), (0.2, PD - 0.2))
    low_wall(mb, (PW - 0.2, PD - 0.2), (PW - 0.2, 0.2))
    low_wall(mb, (PW - 0.2, PD - 0.2), (0.2, PD - 0.2), rail=False)
    for x in (22.95, 29.05):
        H.pillar(mb, x, 0.2, 0.0, 3.0, 0.38, urn=True)
    H.gate_leaf(mb, (23.4, 0.4), math.radians(96), 2.9, 0.0, 2.3)
    H.gate_leaf(mb, (28.6, 0.4), math.radians(84), 2.9, 0.0, 2.3)
    for x, y in ((0.2, 0.2), (PW - 0.2, 0.2)):
        H.pillar(mb, x, y, 0.0, 2.3, 0.3, urn=True)
    fountain(mb, PFOUNT[0], PFOUNT[1], rnd)
    for x, y, h in PPALMS:
        H.royal_palm(mb, x, y, 0.0, rnd, h)
    for x, y in PFLAME:          # flamboyanes: low, wide, on fire with red
        tree(mb, x, y, rnd, 4.6, 4.4, 1.2, ['leaf', 'leaf2', 'bract'], 0.3)
    tree(mb, CEIBA[0], CEIBA[1], rnd, 10.0, 7.0, 2.2, ['leaf', 'leaf2', 'leaf'], 0.75, roots=True)
    for x in (11.0, 16.0, 36.0, 41.0):
        bench(mb, x, 15.0, math.pi, rnd)
        bench(mb, x, 11.0, 0.0, rnd)
    for x, y in ((22.4, 7.0), (29.6, 7.0), (22.4, 19.0), (29.6, 19.0), (9.0, 14.6), (43.0, 14.6)):
        H.lamp_post(mb, x, y, 0.0)
    for x0, x1 in ((4.0, 8.0), (10.0, 18.0), (34.0, 42.0), (44.0, 48.0)):
        H.hedge(mb, x0, x1, 17.2, 0.0, rnd, 0.6, rnd.choice(['bract', 'cloth_y', 'bract2']))
        H.hedge(mb, x0, x1, 8.8, 0.0, rnd, 0.55)
    parish_church(mb, rnd)


BUILDERS = {'parroquia': (parroquia, 1762), 'iglesia': (iglesia, 1704), 'camposanto': (camposanto, 1806), 'apartamentos': (apartamentos, 1957),
            'restaurante': (restaurante, 1959), 'casa_segura': (casa_segura, 1928)}


def build(hid, level):
    """The model at a level (0 near, 1 far, 2 box): {name: MB}."""
    global LEVEL
    LEVEL = H.LEVEL = level
    P.LOD['game'] = True
    P.LOD['far'] = level > 0
    P.ROOM_U = None
    orn.Q['res'] = 2.7
    orn.Q['skip'] = level > 0
    fn, seed = BUILDERS[hid]
    mb = H.mbs_new()
    fn(mb, random.Random(seed))
    return mb


# ------------------------------------------------------------------ what the game needs to know (export_civic.py writes src/civicdata.js)
# boxes: solid [x0, x1, y0, y1, height] (no height: the whole building; it hides what is behind it). floors: flat ground one walks on
# [x0, x1, y0, y1, height over the floor].
def meta():
    post = lambda x, y, r=0.2, h=3.0: [x - r, x + r, y - r, y + r, h]
    church = [[7.0, 19.0, 10.0, 38.0, 12.0], [2.0, 7.0, 10.0, 15.6, 22.0], [19.0, 25.0, 10.0, 16.2, 24.0], [3.0, 7.0, 16.0, 36.0, 6.5],
              [19.0, 23.0, 16.0, 36.0, 6.5], [8.5, 17.5, 38.0, 43.8, 9.5],
              # the atrium's wall and railing (the gate's gap between the piers), the piers
              [0.0, 8.6, 0.0, 0.42, 2.0], [17.4, 26.0, 0.0, 0.42, 2.0], [0.0, 0.42, 0.0, 46.0, 2.0], [25.58, 26.0, 0.0, 46.0, 2.0],
              [0.0, 26.0, 45.6, 46.0, 1.1], post(8.9, 0.2, 0.36), post(17.1, 0.2, 0.36),
              post(4.0, 4.6, 0.7, 3.5), post(1.6, 8.0, 0.32, 6), post(24.4, 8.0, 0.32, 6), post(1.6, 41.0, 0.32, 6),
              post(7.0, 2.4, 0.12), post(19.0, 2.4, 0.12),
              [20.8, 22.8, 2.95, 3.45, 0.9], [20.8, 22.8, 5.95, 6.45, 0.9], [3.0, 5.0, 8.15, 8.65, 0.9]]
    cem = [[0.0, 9.8, 0.0, 0.6, 2.4], [18.2, CW, 0.0, 0.6, 2.4], [9.8, GATE[0], 0.0, 0.7, 5.5], [GATE[1], 18.2, 0.0, 0.7, 5.5],
           [CW - 0.6, CW, 0.0, CD, 2.4], [0.0, 0.6, 0.0, CD, 2.4], [0.0, CW, CD - 0.6, CD, 2.4]]
    for kind, x, y in graves():
        cem.append([x - 0.55, x + 0.55, y - 1.1, y + 1.05, 0.62 if kind == 'vault' else 1.15])
    for x, y, w, d in MAUSOLEA:
        cem.append([x - w / 2, x + w / 2, y - d / 2, y + d / 2, 3.4])
    cem.append([CHAPEL[0], CHAPEL[1], CHAPEL[2], CHAPEL[3], 5.0])
    for x, y in ((11.3, 3.0), (16.7, 3.0), (11.3, 19.0), (16.7, 19.0), (11.3, 24.0), (16.7, 24.0), (1.4, 2.0), (26.6, 2.0), (1.4, 44.4), (26.6, 44.4), (6.4, 39.6), (21.6, 39.6)):
        cem.append(post(x, y, 0.4, 5.0))
    apart = [[0.6, 29.6, 0.0, 12.0, 13.4], [22.7, 27.3, -0.75, 0.0, 14.5], [0.0, 10.6, -5.4, -4.6, 0.6], [17.4, 30.0, -5.4, -4.6, 0.6],
             post(-0.2, -3.0, 0.32, 6), post(30.2, -3.0, 0.32, 6), [4.0, 6.0, -2.45, -1.95, 0.9]]
    rest = [[0.0, 22.0, 0.55, 12.0, 4.6], [-0.5, 8.6, -7.0, -6.6, 0.9], [13.4, 22.5, -7.0, -6.6, 0.9], [-0.5, -0.1, -6.8, 0.0, 0.9],
            [22.1, 22.5, -6.8, 0.0, 0.9], post(6.2, -6.8, 0.1, 4.3), post(15.8, -6.8, 0.1, 4.3), post(-0.9, -5.5, 0.32, 6), post(22.9, -5.5, 0.32, 6)]
    rest += [post(i * 5.5, -0.9, 0.15, 3.5) for i in range(5)]
    rest += [post(x, -3.9 + (i % 2) * 0.5, 0.6, 0.8) for i, x in enumerate((3.0, 7.0, 15.0, 19.0))]
    parish = [[20.0, 32.0, 26.0, 48.0, 11.0], [14.6, 20.0, 26.0, 31.4, 20.0], [32.0, 36.6, 40.0, 48.0, 4.6],
              [0.0, 22.7, 0.0, 0.42, 2.0], [29.3, PW, 0.0, 0.42, 2.0], [0.0, 0.42, 0.0, PD, 2.0], [PW - 0.42, PW, 0.0, PD, 2.0], [0.0, PW, PD - 0.4, PD, 1.1],
              post(22.95, 0.2, 0.4), post(29.05, 0.2, 0.4), [PFOUNT[0] - 2.4, PFOUNT[0] + 2.4, PFOUNT[1] - 2.4, PFOUNT[1] + 2.4, 0.9], post(CEIBA[0], CEIBA[1], 1.3, 6)]
    parish += [post(x, y, 0.32, 6) for x, y, h in PPALMS] + [post(x, y, 0.35, 4) for x, y in PFLAME]
    parish += [[x - 1.0, x + 1.0, y - 0.25, y + 0.25, 0.9] for x in (11.0, 16.0, 36.0, 41.0) for y in (15.0, 11.0)]
    parish += [post(x, y, 0.12) for x, y in ((22.4, 7.0), (29.6, 7.0), (22.4, 19.0), (29.6, 19.0), (9.0, 14.6), (43.0, 14.6))]
    return {
        'parroquia': dict(name='Parroquia del Santo Ángel', LA=PW, LB=PD, H=22.0, boxes=parish,
                          hides=[[20.2, 31.8, 26.3, 47.8, 8.0], [14.9, 19.7, 26.3, 31.1, 11.0]],
                          floors=[[23.0, 29.0, 0.0, 24.1, 0.0], [23.3, 28.7, 24.1, 24.8, 0.2], [23.45, 28.55, 24.8, 25.1, 0.4], [23.6, 28.4, 25.1, 26.0, 0.6],
                                  [4.0, 48.0, 12.0, 14.0, 0.0], [19.0, 33.0, 9.0, 17.0, 0.0], [14.0, 23.0, 23.0, 26.0, 0.0], [29.0, 38.0, 23.0, 26.0, 0.0]]),
        'iglesia': dict(name='Catedral de La Habana', LA=26.0, LB=46.0, H=27.0, boxes=church,
                        hides=[[7.2, 18.8, 10.3, 37.6, 10.5], [2.2, 6.8, 10.2, 15.4, 12.8], [19.2, 24.8, 10.2, 16.0, 14.4]],
                        floors=[[0.0, 26.0, 0.0, 9.0, 0.0], [7.5, 18.5, 8.45, 9.0, 0.2], [7.7, 18.3, 9.0, 9.4, 0.4], [7.8, 18.2, 9.4, 10.0, 0.6],
                                [0.0, 3.0, 9.0, 46.0, 0.0], [23.0, 26.0, 9.0, 46.0, 0.0], [3.0, 23.0, 38.0, 46.0, 0.0]]),
        'camposanto': dict(name='Camposanto', LA=CW, LB=CD, H=9.0, boxes=cem, floors=[[0.0, CW, 0.0, CD, 0.0]],
                           candles=[[x + 0.4, y - 1.3, 0.0] for k, (kind, x, y) in enumerate(graves()) if k % 3 == 0]),
        'apartamentos': dict(name='Apartamentos Las Olas', LA=30.0, LB=12.0, H=15.0, boxes=apart, hides=[[0.8, 29.4, 1.1, 11.8, 12.4]], floors=[[-1.0, 31.0, -6.0, 0.0, 0.0]]),
        'restaurante': dict(name='El Marinero', LA=22.0, LB=12.0, H=5.5, boxes=rest, floors=[[-0.5, 22.5, -7.0, 0.6, 0.0]]),
        'casa_segura': dict(name='Casa segura', LA=10.0, LB=9.0, H=8.2, boxes=[[0.0, 10.0, 0.0, 9.0, 8.0]], hides=[[0.2, 9.8, 0.2, 8.8, 7.2]], floors=[[3.9, 6.1, -0.45, 0.0, 0.04]]),
    }
