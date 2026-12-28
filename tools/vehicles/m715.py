"""Kaiser Jeep M715 1.25-ton army truck for Isla Roja, modelled to the reference photo: olive drab, one smooth rounded mass from the long crowned hood into the
big flared fenders, a small vertical-bar grille inside a rounded tubular guard, round lamps, a boxy cab with a tan canvas top and a visor over the two-pane
windshield, wooden-slatted cargo bed (olive-painted boards, stake posts with bolts) with three hoop bows, a low flat bumper, 9.00-16 cross-country tyres.

    blender -b --factory-startup --python tools/vehicles/m715.py -- [preview] [export]

Modelling frame: +Y forward, +X right, +Z up, origin on the ground at the middle of the wheelbase (see vkit.py).  Length 5.45 m, width 2.1 m, height 2.4 m
(over the bows), wheelbase 3.38 m, tyre radius 0.50 m.  Wheels are pivots named wheel_fl / wheel_fr / wheel_rl / wheel_rr (axle on X).
"""
import bpy, bmesh, math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import vkit as K
from vkit import V, mat, box, cyl, loft, superring, prism, tube, pivot, finish, reparent_keep, sphere, TAU

REPO = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(REPO, 'assets', 'vehicles', 'm715.glb')
RENDERS = os.path.join(HERE, 'renders')

R = 0.50                      # tyre radius
FY, RY = 1.58, -1.80          # front and rear axle
WX = 0.93                     # wheel centre, each side
TW = 0.30                     # tyre width
BW = 1.05                     # half width of the body (cab, fenders and bed are flush)


def tyre(name, loc, parent, side):
    """Tyre + wheel at `loc` (axle on X). One rubber mesh: round sidewalls, a flat tread carrying two rows of chevron blocks. An olive disc wheel
    with a lip, a dished face, a big hub and ten nuts; `side` is +1 for the right wheels (face to +X) and -1 for the left."""
    paint, rubber, steel = K.MATS['paint'], K.MATS['rubber'], K.MATS['steel']
    p = pivot(name, loc, parent)
    segs = 56
    # (axial, radial) round the cross-section, bead to bead over the tread
    half = [(0.128, 0.31), (0.146, 0.345), (0.154, 0.41), (0.146, 0.462), (0.124, 0.489), (0.104, R - 0.004)]
    prof = [(-a, r) for a, r in half] + [(a, r) for a, r in reversed(half)]      # bead, up the -x sidewall, across the tread, down the +x sidewall to the bead
    bm = bmesh.new()
    rows = []
    for ax, ra in prof:
        rows.append([bm.verts.new((ax, ra * math.cos(TAU * i / segs), ra * math.sin(TAU * i / segs))) for i in range(segs)])
    for i in range(len(prof) - 1):
        for j in range(segs):
            k = (j + 1) % segs
            bm.faces.new([rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]])
    for j in range(segs):                                                      # the inner wall, so the tyre is a closed shell
        k = (j + 1) % segs
        bm.faces.new([rows[-1][j], rows[-1][k], rows[0][k], rows[0][j]])
    # tread blocks: two rows, chevron (each leans towards the middle), flush with a little relief
    nl = 30
    for row in (-1, 1):
        for i in range(nl):
            a = TAU * (i + (0.5 if row > 0 else 0.0)) / nl
            ca, sa = math.cos(a), math.sin(a)
            n = V((0, ca, sa))
            tg = V((0, -sa, ca))
            ax = V((1, 0, 0))
            lean = 0.55 * row
            ux = (ax * math.cos(lean) + tg * math.sin(lean)).normalized()       # across the block, leaning
            uy = (tg * math.cos(lean) - ax * math.sin(lean)).normalized()       # along the block
            c = n * (R - 0.012) + ax * (row * 0.058)
            w, l, h = 0.052, 0.036, 0.034
            vs = []
            for sx in (-1, 1):
                for sy in (-1, 1):
                    for sz in (0, 1):
                        vs.append(bm.verts.new(c + ux * (sx * w) + uy * (sy * l) + n * (sz * h)))
            idx = lambda sx, sy, sz: ((sx + 1) // 2) * 4 + ((sy + 1) // 2) * 2 + sz
            for q in (((-1, -1, 0), (-1, 1, 0), (-1, 1, 1), (-1, -1, 1)), ((1, -1, 0), (1, -1, 1), (1, 1, 1), (1, 1, 0)), ((-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)),
                      ((-1, -1, 1), (-1, 1, 1), (1, 1, 1), (1, -1, 1)), ((-1, -1, 0), (-1, -1, 1), (1, -1, 1), (1, -1, 0)), ((-1, 1, 0), (1, 1, 0), (1, 1, 1), (-1, 1, 1))):
                try:
                    bm.faces.new([vs[idx(*c_)] for c_ in q])
                except ValueError:
                    pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    finish(name + '_tyre', bm, rubber, p, sharp=48)
    # wheel: lip at the bead, a flat disc, dished hub
    bm = bmesh.new()
    pr = [(0.150, 0.325), (0.150, 0.300), (0.118, 0.292), (0.090, 0.270), (0.090, 0.150), (0.112, 0.140), (0.122, 0.118), (0.122, 0.0)]
    rows = [[bm.verts.new((side * ax, ra * math.cos(TAU * i / 40), ra * math.sin(TAU * i / 40))) for i in range(40)] for ax, ra in pr]
    for i in range(len(pr) - 1):
        for j in range(40):
            k = (j + 1) % 40
            bm.faces.new([rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    finish(name + '_rim', bm, paint, p, sharp=45)
    for k in range(10):
        a = TAU * k / 10
        cyl('nut', 0.018, 0.034, (side * 0.118, 0.094 * math.cos(a), 0.094 * math.sin(a)), steel, 'X', parent=p, segs=6)
    cyl('hub', 0.062, 0.04, (side * 0.132, 0, 0), paint, 'X', parent=p, segs=18)
    cyl('hub_ring', 0.036, 0.05, (side * 0.14, 0, 0), steel, 'X', parent=p, segs=10)
    return p


def front_body(paint):
    """The long crowned hood and the flared fenders as one rounded mass, with the wheel arches cut and rolled."""
    ys = [0.92, 1.0, 1.1, 1.22, 1.36, 1.5, 1.64, 1.78, 1.92, 2.06, 2.2, 2.32, 2.42, 2.48, 2.52]
    rings = []
    for y in ys:
        t = max(0.0, (y - 1.85) / (2.52 - 1.85))
        hood, fen, ow, zb = 1.49 - 0.05 * t, 1.30 - 0.025 * t, BW - 0.02 * t * t, 0.80
        pts = [(0.0, hood), (0.22, hood - 0.008), (0.40, hood - 0.032), (0.53, hood - 0.08), (0.585, fen + 0.115), (0.63, fen + 0.035), (0.72, fen + 0.004),
               (ow - 0.17, fen), (ow - 0.07, fen - 0.012), (ow - 0.02, fen - 0.055), (ow, fen - 0.13), (ow, zb + 0.05), (ow - 0.05, zb), (0.45, zb), (0.0, zb)]
        ring = [V((x, y, z)) for x, z in pts] + [V((-x, y, z)) for x, z in reversed(pts[1:-1])]
        rings.append(ring)
    body = loft('front_body', rings, paint, sharp=40)
    for sx in (-1, 1):
        cut = cyl('arch_cut', 0.60, 0.70, (sx * 0.90, FY, R), paint, 'X', segs=40)
        K.boolean(body, cut)
    # (the rolled flare round each arch is added by flares() below)
    # the recess for the grille in the nose
    cut = box('grille_cut', (0.92, 0.12, 0.58), (0, 2.52, 1.07), paint)
    K.boolean(body, cut)
    K.bevel_mod(body, 0.03, 3, angle=48)
    return body


def open_top(ob):
    """The lid of a box taken off, its rounded rim left."""
    K.apply_mods(ob)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    top = max(v.co.z for v in bm.verts)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.co.z > top - 1e-4 for v in f.verts)], context='FACES')
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def shell(path):
    """The body round the cabin in the game's axes (x left, y up, z forward), for tools/interiors: groups 0 paint, 1 canvas, 3 the rest, and the glass."""
    import numpy as np
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    P, N, G, W = [], [], [], []
    for ob in bpy.data.objects:
        if ob.type != 'MESH':
            continue
        me = ob.evaluated_get(dg).to_mesh()
        me.calc_loop_triangles()
        M = np.array(ob.matrix_world)
        co = np.array([v.co for v in me.vertices]) @ M[:3, :3].T + M[:3, 3]
        kind = {'paint': 0, 'canvas': 1, 'glass': 4}.get(ob.data.materials[0].name.split('.')[0] if ob.data.materials else '', 3)
        for t in me.loop_triangles:
            p = co[list(t.vertices)]
            if p[:, 1].max() < -0.6 or p[:, 1].min() > 1.4:
                continue
            p = np.stack([-p[:, 0], p[:, 2], p[:, 1]], 1)
            n = np.cross(p[1] - p[0], p[2] - p[0])
            n = n / (np.linalg.norm(n) + 1e-12)
            (W if kind == 4 else P).append(p)
            if kind != 4:
                N.append(np.stack([n] * 3)); G.append(kind)
        ob.evaluated_get(dg).to_mesh_clear()
    np.savez_compressed(path, solid=np.array(P, float), normal=np.array(N, float), group=np.array(G), glass=np.array(W, float))
    print('shell', len(P), 'glass', len(W))


def build():
    root = K.reset()
    paint = mat('paint', '#565c42', 0.68)
    canvas = mat('canvas', '#a69673', 0.97)
    wood = mat('wood', '#666a52', 0.88)             # the slat boards are painted olive too, a little greyer and worn
    steel = mat('steel', '#2c2e29', 0.55, 0.55)
    rubber = mat('rubber', '#1c1c1a', 0.94)
    dark = mat('dark', '#1f211e', 0.75)
    glass = mat('glass', '#26343b', 0.08, 0.3, alpha=0.26)      # (clear enough to see the cabin through it, and out of it)
    interior = mat('interior', '#2e3024', 0.9)
    lamp = mat('lamp', '#fff6d0', 0.2, 0.0, emit='#fff0b0', emit_strength=0.7)
    amber = mat('amber', '#d97a14', 0.3, 0.0, emit='#ff8a10', emit_strength=0.6)
    tail = mat('tail', '#9e1b1b', 0.4, 0.0, emit='#ff2020', emit_strength=0.5)
    chrome = mat('chrome', '#9a9d98', 0.3, 0.9)
    seam = mat('seam', '#2a2c25', 0.9)
    K.texture(paint, 'paint', 2.5)
    K.texture(canvas, 'canvas', 0.6)
    K.texture(wood, 'wood', 1.2, strength=0.95)
    K.texture(rubber, 'rubber', 0.6)
    K.texture(steel, 'metal', 1.0)
    K.texture(dark, 'metal', 1.0, strength=0.7)
    K.texture(interior, 'canvas', 0.6)

    # ------------------------------------------------------------------ chassis and running gear (seen under the body, between the wheels)
    for sx in (-1, 1):
        box('rail', (0.10, 5.2, 0.22), (sx * 0.42, -0.05, 0.60), dark)
        box('spring_f', (0.07, 1.20, 0.05), (sx * 0.58, FY, 0.66), steel)
        box('spring_r', (0.07, 1.30, 0.05), (sx * 0.58, RY, 0.66), steel)
        cyl('shock', 0.028, 0.40, (sx * 0.72, FY - 0.10, 0.62), steel, 'Z', segs=8)
        cyl('shock', 0.028, 0.40, (sx * 0.72, RY + 0.10, 0.62), steel, 'Z', segs=8)
    cyl('axle_f', 0.065, 1.86, (0, FY, R), dark, 'X', segs=10)
    cyl('axle_r', 0.065, 1.86, (0, RY, R), dark, 'X', segs=10)
    sphere('diff_f', 0.18, (0, FY, R), steel, scale=(1.0, 1.0, 0.9), segs=14, rings=8)
    sphere('diff_r', 0.20, (0, RY, R), steel, scale=(1.0, 1.0, 0.9), segs=14, rings=8)
    cyl('driveshaft', 0.04, 3.3, (0, (FY + RY) / 2, 0.56), steel, 'Y', segs=8)
    tube('tie_rod', [(-0.75, FY + 0.18, 0.34), (0.75, FY + 0.18, 0.34)], 0.018, steel)
    tube('exhaust', [(0.62, 1.15, 0.58), (0.62, -0.8, 0.52), (0.62, -2.40, 0.52), (0.84, -2.66, 0.55)], 0.036, dark)
    cyl('muffler', 0.10, 0.66, (0.62, -1.15, 0.52), steel, 'Y', segs=14)
    cyl('fuel_tank', 0.25, 0.9, (-0.62, -0.62, 0.62), steel, 'Y', segs=14)

    # ------------------------------------------------------------------ front: the hood-and-fender mass, grille, guard, bumper
    front_body(paint)
    for sx in (-1, 1):
        # rolled flare round each front arch
        tube('arch_flare', [(sx * (BW - 0.005), FY + 0.60 * math.cos(math.pi * i / 24), R + 0.60 * math.sin(math.pi * i / 24)) for i in range(0, 25)], 0.026, paint)
    box('grille_back', (0.90, 0.05, 0.56), (0, 2.465, 1.07), dark)
    for i in range(11):
        box('grille_bar', (0.034, 0.05, 0.54), (-0.40 + i * 0.08, 2.50, 1.07), paint, bev=0.006)
    box('grille_top', (0.94, 0.06, 0.05), (0, 2.50, 1.36), paint, bev=0.01)
    box('grille_bot', (0.94, 0.06, 0.05), (0, 2.50, 0.77), paint, bev=0.01)
    for sx in (-1, 1):
        box('hood_latch', (0.045, 0.04, 0.10), (sx * 0.49, 2.30, 1.41), steel)
        tube('hood_hook', [(sx * 0.49, 2.32, 1.36), (sx * 0.52, 2.38, 1.30)], 0.008, steel)
        box('hood_hinge', (0.16, 0.05, 0.03), (sx * 0.30, 0.98, 1.49), steel)
        # headlamp: a cup in the fender front, chrome ring, glass; amber indicator below
        cyl('headlamp_cup', 0.125, 0.10, (sx * 0.78, 2.47, 1.15), dark, 'Y', segs=20)
        cyl('headlamp_ring', 0.118, 0.04, (sx * 0.78, 2.525, 1.15), chrome, 'Y', segs=20)
        cyl('headlamp', 0.098, 0.03, (sx * 0.78, 2.545, 1.15), lamp, 'Y', segs=20)
        cyl('indicator', 0.05, 0.05, (sx * 0.93, 2.52, 0.92), amber, 'Y', segs=14)
    # the rounded tubular guard: two rails wrapping the nose and the fender corners, upright bars between
    def guard_rail(z, r=0.024):
        pts = [(-1.03, 2.18, z)]
        for i in range(0, 9):
            t = math.pi / 2 * i / 8
            pts.append((-1.03 + 0.12 * (1 - math.cos(t)), 2.42 + 0.20 * math.sin(t), z))
        pts += [(1.03 - 0.12 * (1 - math.cos(math.pi / 2 * (8 - i) / 8)), 2.42 + 0.20 * math.sin(math.pi / 2 * (8 - i) / 8), z) for i in range(0, 9)]
        pts.append((1.03, 2.18, z))
        return tube('guard_rail', pts, r, paint)
    guard_rail(1.40)
    guard_rail(1.18)
    guard_rail(0.96)
    for x in (-0.92, -0.62, -0.31, 0.0, 0.31, 0.62, 0.92):
        tube('guard_bar', [(x, 2.62, 0.62), (x, 2.62, 1.40)], 0.022, paint)
    for sx in (-1, 1):
        tube('guard_side', [(sx * 1.03, 2.18, 0.96), (sx * 1.03, 2.18, 1.40)], 0.022, paint)
    # the bumper: a wide flat bar, ends bent back, shackles and plate
    bumper = box('bumper', (1.80, 0.16, 0.20), (0, 2.70, 0.62), paint, bev=0.025)
    for sx in (-1, 1):
        box('bumper_end', (0.34, 0.16, 0.20), (sx * 1.02, 2.58, 0.62), paint, bev=0.025, rot=(0, 0, sx * 0.55))
        box('shackle', (0.05, 0.16, 0.10), (sx * 0.62, 2.82, 0.62), steel)
        cyl('shackle_pin', 0.022, 0.10, (sx * 0.62, 2.86, 0.62), steel, 'Z', segs=8)
    box('plate', (0.50, 0.02, 0.12), (0, 2.785, 0.62), mat('plate', '#e8e4d0', 0.8))

    # ------------------------------------------------------------------ cab
    open_top(box('cab', (2.0 * BW, 1.40, 0.94), (0, 0.28, 1.09), paint, bev=0.055, bsegs=3))       # (a tub: what is in it comes from tools/interiors, cars.py m715)
    for sx in (-1, 1):
        x = sx * (BW + 0.002)
        # door outline: four seam lines, hinges, handle, lock
        for (y0, z0, w, h) in [(0.40, 1.52, 0.97, 0.012), (0.40, 0.74, 0.97, 0.012)]:
            box('door_seam', (0.008, w, h), (x, y0, z0), seam)
        for yy in (-0.09, 0.89):
            box('door_seam', (0.008, 0.012, 0.78), (x, yy, 1.13), seam)
        for z in (0.88, 1.38):
            box('door_hinge', (0.02, 0.06, 0.12), (x + sx * 0.004, 0.90, z), steel)
        box('door_handle', (0.03, 0.16, 0.035), (sx * (BW + 0.012), -0.02, 1.34), steel, bev=0.008)
        box('door_lock', (0.02, 0.05, 0.05), (sx * (BW + 0.01), -0.02, 1.27), steel)
        box('sill_step', (0.13, 0.70, 0.045), (sx * (BW + 0.03), 0.28, 0.62), dark)
        # mirror on its arm
        tube('mirror_arm', [(sx * (BW - 0.02), 0.84, 1.50), (sx * 1.20, 0.86, 1.60), (sx * 1.30, 0.86, 1.70)], 0.016, steel)
        box('mirror', (0.05, 0.14, 0.27), (sx * 1.32, 0.86, 1.76), dark, bev=0.01)
        box('mirror_face', (0.01, 0.115, 0.23), (sx * 1.295, 0.86, 1.76), chrome)
    # windshield: two flat panes in an olive frame, raked back, with wipers
    for sx in (-1, 1):
        box('wind_glass', (0.86, 0.02, 0.50), (sx * 0.47, 0.955, 1.83), glass, rot=(0.17, 0, 0))
        box('a_pillar', (0.08, 0.07, 0.64), (sx * 0.985, 0.94, 1.83), paint, rot=(0.17, 0, 0), bev=0.008)
        tube('wiper', [(sx * 0.80, 0.985, 1.60), (sx * 0.40, 0.97, 1.78)], 0.009, dark)
    box('wind_post', (0.07, 0.06, 0.58), (0, 0.955, 1.83), paint, rot=(0.17, 0, 0))
    box('wind_bottom', (2.0 * BW - 0.04, 0.08, 0.08), (0, 0.985, 1.58), paint, rot=(0.17, 0, 0), bev=0.01)
    box('wind_top', (2.0 * BW - 0.04, 0.07, 0.06), (0, 0.912, 2.10), paint, rot=(0.17, 0, 0))
    # side windows: door glass and a rear quarter, framed
    for sx in (-1, 1):
        x = sx * (BW - 0.02)
        box('door_glass', (0.02, 0.62, 0.46), (x, 0.52, 1.84), glass)
        box('quarter_glass', (0.02, 0.36, 0.42), (x, -0.20, 1.83), glass)
        box('door_divider', (0.04, 0.05, 0.52), (x, 0.17, 1.83), paint)
        box('b_pillar', (0.05, 0.07, 0.56), (x, -0.40, 1.83), paint)
        box('frame_top', (0.05, 1.42, 0.05), (x, 0.28, 2.10), paint)
        box('frame_low', (0.05, 1.42, 0.05), (x, 0.28, 1.58), paint)
    # canvas top: a rounded slab, a visor over the windshield, a drop at the back with a small window; canvas side drapes
    cs = [(-0.46, 1.02, 2.00, 2.22), (-0.30, 1.07, 2.02, 2.27), (0.60, 1.07, 2.02, 2.27), (1.00, 1.05, 2.01, 2.25), (1.15, 1.00, 2.02, 2.18)]
    loft('roof', [superring(0, y, (zb + zt) / 2, hw, (zt - zb) / 2, p=3.2, n=30) for y, hw, zb, zt in cs], canvas, sharp=70)
    for w, h, x, z in ((2.0 * BW - 0.06, 0.24, 0, 1.66), (2.0 * BW - 0.06, 0.10, 0, 2.07), (BW - 0.42, 0.24, -(BW + 0.36) / 2, 1.90), (BW - 0.42, 0.24, (BW + 0.36) / 2, 1.90)):   # (round the window)
        box('canvas_rear', (w, 0.06, h), (x, -0.44, z), canvas)
    box('rear_window', (0.80, 0.02, 0.26), (0, -0.475, 1.90), glass)
    for sx in (-1, 1):
        box('canvas_drape', (0.045, 0.26, 0.14), (sx * (BW - 0.03), -0.32, 2.02), canvas)

    # ------------------------------------------------------------------ cargo bed: tub with arches, floor, olive slat rack, bows
    zlo, zrail = 0.62, 1.14
    pr = 0.575
    t0 = math.asin((zlo - R) / pr)
    arc = [(RY + pr * math.cos(t), R + pr * math.sin(t)) for t in [t0 + (math.pi - 2 * t0) * i / 18 for i in range(0, 19)]]
    arc = sorted(arc, key=lambda a: a[0])
    # panel outline: front bottom, front top, rear top, rear bottom, then along the bottom to the arch, over it (rear to front), and on to the front
    side = [(-0.50, zlo), (-0.50, zrail), (-2.72, zrail), (-2.72, zlo)] + arc
    for sx in (-1, 1):
        o = prism('bed_side', side, 0.07, paint, x0=(BW - 0.07 if sx > 0 else -BW), bev=0.03)
        box('wheel_well', (0.52, 1.18, 0.30), (sx * 0.78, RY, 1.23), paint, bev=0.07, bsegs=3)
        box('bed_rail', (0.12, 2.24, 0.05), (sx * (BW - 0.04), -1.61, zrail + 0.02), paint, bev=0.01)
        t1 = math.asin((zlo - R) / pr)
        tube('bed_arch_flare', [(sx * (BW - 0.005), RY + pr * math.cos(t1 + (math.pi - 2 * t1) * i / 24), R + pr * math.sin(t1 + (math.pi - 2 * t1) * i / 24)) for i in range(0, 25)], 0.026, paint)
    box('bed_floor', (2.0 * BW - 0.12, 2.24, 0.07), (0, -1.61, 1.04), dark)
    box('bed_planks', (2.0 * BW - 0.16, 2.20, 0.03), (0, -1.61, 1.09), wood)
    box('bed_front', (2.0 * BW, 0.05, 0.50), (0, -0.50, 0.90), paint, bev=0.015)
    box('bed_tail', (2.0 * BW - 0.02, 0.07, 0.50), (0, -2.72, 0.90), paint, bev=0.02)
    box('tail_step', (1.5, 0.24, 0.05), (0, -2.86, 0.60), dark)
    box('pintle', (0.12, 0.14, 0.10), (0, -2.84, 0.80), steel)
    for sx in (-1, 1):
        box('tail_lamp', (0.14, 0.05, 0.12), (sx * 0.86, -2.76, 0.94), tail)
        box('marker', (0.03, 0.10, 0.07), (sx * (BW + 0.01), -2.56, 0.96), amber)
        box('marker_f', (0.03, 0.10, 0.07), (sx * (BW + 0.01), -0.56, 0.96), amber)
        box('mudflap', (0.40, 0.025, 0.28), (sx * 0.93, RY - 0.64, 0.50), rubber)
    # rack: stake posts with bolt heads, five painted boards a side, headboard and tailgate, three hoop bows
    post_y = [-0.56, -1.62, -2.66]
    top = zrail + 0.04
    for sx in (-1, 1):
        for y in post_y:
            box('post', (0.075, 0.075, 0.74), (sx * (BW - 0.02), y, top + 0.37), paint, bev=0.006)
            for k in range(5):
                cyl('bolt', 0.012, 0.012, (sx * (BW + 0.02), y, top + 0.07 + k * 0.135), steel, 'X', segs=6)
        for k in range(5):
            z = top + 0.07 + k * 0.135
            box('slat', (0.03, 2.10, 0.105), (sx * (BW - 0.07), -1.61, z), wood, bev=0.005)
    for k in range(5):
        z = top + 0.07 + k * 0.135
        box('slat_front', (2.0 * BW - 0.2, 0.03, 0.105), (0, -0.55, z), wood, bev=0.005)
        box('slat_tail', (2.0 * BW - 0.2, 0.03, 0.105), (0, -2.68, z), wood, bev=0.005)
    for sx in (-1, 1):
        box('tail_post', (0.075, 0.075, 0.74), (sx * (BW - 0.02), -2.70, top + 0.37), paint)
        box('front_post', (0.075, 0.075, 0.74), (sx * (BW - 0.02), -0.52, top + 0.37), paint)
    for y, rise in zip([-0.58, -1.62, -2.62], (0.78, 0.68, 0.60)):
        z0 = top + 0.74
        pts = [(BW - 0.02, y, z0 - 0.02)]
        for i in range(0, 25):
            t = math.pi * i / 24
            pts.append(((BW - 0.02) * math.cos(t), y, z0 + 0.14 + rise * math.sin(t) ** 0.85))
        pts.append((-(BW - 0.02), y, z0 - 0.02))
        tube('bow', pts, 0.03, paint)
    for y in (-1.06, -2.1):
        tube('bow_tie', [(-(BW - 0.02), y, z0 + 0.1), (BW - 0.02, y, z0 + 0.1)], 0.009, dark) if False else None

    # ------------------------------------------------------------------ wheels
    tyre('wheel_fl', (-WX, FY, R), root, -1)
    tyre('wheel_fr', (WX, FY, R), root, 1)
    tyre('wheel_rl', (-WX, RY, R), root, -1)
    tyre('wheel_rr', (WX, RY, R), root, 1)
    return root


VIEWS = {
    'front_close': dict(cam=(4.2, 5.4, 1.6), target=(0.2, 1.6, 1.0), lens=42),
    'front_right': dict(cam=(6.4, 7.3, 1.7), target=(0.0, 0.1, 1.05), lens=46),
    'front_left': dict(cam=(-6.4, 7.3, 1.7), target=(0.0, 0.1, 1.05), lens=46),
    'side': dict(cam=(11.5, 0.0, 1.3), target=(0.0, 0.0, 1.1), lens=55),
    'rear_left': dict(cam=(-6.0, -7.0, 2.2), target=(0.0, -0.4, 1.0), lens=46),
    'top': dict(cam=(0.0, 0.0, 16.0), target=(0.0, 0.0, 0.0), lens=60),
}

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['preview', 'export']
    root = build()
    print('STATS', K.stats())
    if 'preview' in args or any(a.startswith('view=') for a in args):
        os.makedirs(RENDERS, exist_ok=True)
        K.setup_world('#f4f4f2', '#d8d8d6', 1.1)
        names = [a[5:] for a in args if a.startswith('view=')] or ['front_right', 'side', 'rear_left', 'top']
        for n in names:
            v = VIEWS[n]
            K.render(os.path.join(RENDERS, 'm715_%s.png' % n), v['cam'], v['target'], lens=v['lens'], ground='#eeeeec')
    if 'shell' in args:
        shell(os.path.join(HERE, '..', 'interiors', 'work', 'm715.npz'))
    if 'export' in args:
        print('GLB', K.export_glb(OUT))
