"""AMX-30 main battle tank for Isla Roja, modelled to the reference photo (french 105 mm tank: cast egg-shaped turret, long smooth gun with a
grey canvas boot and joint rings, 20 mm coaxial cannon on the left, commander's cupola on the right, five big twin road wheels, rubber track pads).

    blender -b --factory-startup --python tools/vehicles/amx30.py -- [preview] [export]

Modelling frame: +Y forward, +X right, +Z up, origin on the ground in the middle (see vkit.py).  The turret is the pivot 'turret' (turns about Z at the
ring), every wheel is a pivot named 'wheel_*' with its axle on X (the game spins them), the rest is the hull.
Hull length 6.6 m, width 3.1 m over the tracks (the game's `tank` spec), gun muzzle 9.5 m from the tail, turret roof 2.3 m.
"""
import bpy, bmesh, math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import vkit as K
from vkit import V, mat, box, cyl, loft, superring, prism, tube, pivot, finish, reparent_keep, sphere, TAU

REPO = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(REPO, 'assets', 'vehicles', 'amx30.glb')
RENDERS = os.path.join(HERE, 'renders')

TURRET_Y, TURRET_Z = 0.30, 1.47          # the turret ring
GUN_Y, GUN_Z = 2.05, 1.84                 # the trunnions
TRACK_X = 1.255                           # middle of each track


def circle_pts(cx, cy, cz, r, n=16, plane='XZ'):
    out = []
    for i in range(n + 1):
        t = TAU * i / n
        if plane == 'XZ':
            out.append((cx + r * math.cos(t), cy, cz + r * math.sin(t)))
        elif plane == 'YZ':
            out.append((cx, cy + r * math.cos(t), cz + r * math.sin(t)))
    return out


def hull2d(circles, n=40):
    """Convex hull of circles (cy, cz, r): the taut belt of a track."""
    pts = set()
    for cy, cz, r in circles:
        for i in range(n):
            t = TAU * i / n
            pts.add((round(cy + r * math.cos(t), 5), round(cz + r * math.sin(t), 5)))
    pts = sorted(pts)
    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo = []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    up = []
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]          # counter-clockwise


def resample(poly, pitch):
    """Evenly spaced points (and unit tangents) round a closed polygon."""
    segs, total = [], 0.0
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        d = math.hypot(b[0] - a[0], b[1] - a[1])
        segs.append((a, b, d, total))
        total += d
    n = max(8, round(total / pitch))
    step = total / n
    out, si = [], 0
    for k in range(n):
        s = k * step + step * 0.5
        while si < len(segs) - 1 and segs[si][3] + segs[si][2] < s:
            si += 1
        a, b, d, s0 = segs[si]
        f = (s - s0) / d if d else 0
        p = (a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)
        t = ((b[0] - a[0]) / d, (b[1] - a[1]) / d)
        out.append((p, t))
    return out, step


def add_box(bm, c, ax, ay, az, size, mi=0):
    """A box of `size` (x, y, z) centred at c whose local axes are the world vectors ax, ay, az."""
    sx, sy, sz = size
    vs = []
    for i in (-1, 1):
        for j in (-1, 1):
            for k in (-1, 1):
                p = V(c) + ax * (i * sx / 2) + ay * (j * sy / 2) + az * (k * sz / 2)
                vs.append(bm.verts.new(p))
    # vertex order: i,j,k -> index i*4+j*2+k  (with -1 -> 0)
    idx = lambda i, j, k: ((i + 1) // 2) * 4 + ((j + 1) // 2) * 2 + ((k + 1) // 2)
    quads = [((-1, -1, -1), (-1, 1, -1), (-1, 1, 1), (-1, -1, 1)), ((1, -1, -1), (1, -1, 1), (1, 1, 1), (1, 1, -1)),
             ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1)), ((-1, -1, 1), (-1, 1, 1), (1, 1, 1), (1, -1, 1)),
             ((-1, -1, -1), (-1, -1, 1), (1, -1, 1), (1, -1, -1)), ((-1, 1, -1), (1, 1, -1), (1, 1, 1), (-1, 1, 1))]
    for q in quads:
        f = bm.faces.new([vs[idx(*p)] for p in q])
        f.material_index = mi
    return vs


def build():
    root = K.reset()
    paint = mat('paint', '#58693a', 0.78)
    K.texture(paint, 'camo', 5.0, 'albedo')   # the camouflage-green texture (tools/vehicles/maketex.py), projected from the object's coordinates
    steel = mat('steel', '#5b554b', 0.55, 0.45)
    dark = mat('dark', '#242427', 0.7)
    rubber = mat('rubber', '#1b1b1a', 0.92)
    trackm = mat('track', '#3b352e', 0.65, 0.35)
    rust = mat('rust', '#463a30', 0.8, 0.25)
    glass = mat('optic', '#101c24', 0.12, 0.5)
    lamp = mat('lamp', '#fff6d0', 0.2, 0.0, emit='#fff0b0', emit_strength=0.7)
    boot = mat('boot', '#4a4c44', 0.92)
    barrel = mat('barrel', '#3b4a2f', 0.6, 0.15)
    K.texture(barrel, 'paint', 2.5)
    K.texture(rubber, 'rubber', 0.6)
    K.texture(trackm, 'metal', 1.0)
    K.texture(steel, 'metal', 1.0)
    K.texture(rust, 'metal', 1.0)
    K.texture(boot, 'canvas', 0.6)

    # ------------------------------------------------------------------ hull
    stations = [(-3.32, 0.90, 0.62, 1.16), (-3.22, 1.00, 0.52, 1.32), (-2.70, 1.03, 0.48, 1.43), (-0.50, 1.04, 0.46, 1.48), (1.40, 1.04, 0.46, 1.49),
                (2.10, 1.02, 0.46, 1.42), (2.68, 0.98, 0.46, 1.20), (3.08, 0.88, 0.48, 0.98), (3.34, 0.68, 0.54, 0.80)]
    rings = [superring(0, y, (zb + zt) / 2, hw, (zt - zb) / 2, p=6.5, n=36) for y, hw, zb, zt in stations]
    hull = loft('hull', rings, paint, sharp=50)
    # fenders over the tracks: flat plates with a lip, bent down at the front
    prof = [(-3.18, 1.30), (2.72, 1.30), (3.02, 1.22), (3.24, 1.06), (3.24, 1.02), (3.00, 1.17), (2.70, 1.26), (-3.18, 1.26)]
    for sgn in (1, -1):
        x0 = 0.96 if sgn > 0 else -1.60
        f = prism('fender_%s' % ('R' if sgn > 0 else 'L'), prof, 0.64, paint, x0=x0)
        lip_x = 1.55 if sgn > 0 else -1.60
        prism('fender_lip_%s' % ('R' if sgn > 0 else 'L'), [(-3.18, 1.30), (2.72, 1.30), (3.02, 1.22), (3.24, 1.06), (3.24, 1.0), (3.0, 1.16), (2.70, 1.34), (-3.18, 1.34)], 0.05, paint, x0=lip_x if sgn > 0 else -1.60)
    # driver's hatch and periscopes (front, in the middle), hinged cover plates on the glacis
    cyl('driver_hatch', 0.27, 0.07, (0.0, 2.12, 1.45), paint, 'Z', segs=20)
    cyl('driver_hatch_ring', 0.31, 0.04, (0.0, 2.12, 1.415), steel, 'Z', segs=20)
    for dx in (-0.26, 0.0, 0.26):
        box('driver_scope', (0.15, 0.09, 0.08), (dx, 2.40, 1.31), glass, rot=(-0.55, 0, 0))
    for sx in (-1, 1):
        box('glacis_plate', (0.86, 0.72, 0.03), (sx * 0.52, 1.56, 1.50), paint, bev=0.01, rot=(-0.02, 0, 0))
        box('plate_handle', (0.22, 0.04, 0.03), (sx * 0.52, 1.30, 1.53), steel)
    # front: tow shackles, lower plate lip
    for sx in (-1, 1):
        cyl('tow_eye', 0.05, 0.16, (sx * 0.5, 3.30, 0.72), steel, 'Y', segs=12)
        box('tow_lug', (0.1, 0.12, 0.12), (sx * 0.5, 3.22, 0.72), steel)
    # headlamps on the front corners of the fenders, in brackets with guards
    for sx in (-1, 1):
        bx, by = sx * 1.28, 2.62
        box('lamp_bracket', (0.30, 0.20, 0.10), (bx, by - 0.02, 1.37), dark)
        cyl('lamp_body', 0.115, 0.14, (bx - sx * 0.04, by + 0.12, 1.50), dark, 'Y', segs=16)
        cyl('lamp_glass', 0.095, 0.03, (bx - sx * 0.04, by + 0.2, 1.50), lamp, 'Y', segs=16)
        cyl('lamp_body2', 0.07, 0.12, (bx + sx * 0.16, by + 0.10, 1.47), dark, 'Y', segs=12)
        cyl('lamp_glass2', 0.055, 0.03, (bx + sx * 0.16, by + 0.17, 1.47), lamp, 'Y', segs=12)
        tube('lamp_guard', circle_pts(bx - sx * 0.04, by + 0.23, 1.50, 0.15, 14, 'XZ'), 0.012, steel)
        for a in (0, 1.57, 3.14, 4.71):
            tube('lamp_guard_bar', [(bx - sx * 0.04 + 0.15 * math.cos(a), by + 0.23, 1.50 + 0.15 * math.sin(a)), (bx - sx * 0.04 + 0.04 * math.cos(a), by + 0.12, 1.50 + 0.04 * math.sin(a))], 0.009, steel)
    # engine deck at the rear: a louvred box, exhaust grille, hatches
    box('engine_deck', (1.62, 1.35, 0.10), (0.0, -2.30, 1.49), paint, bev=0.02)
    for i in range(9):
        box('louvre', (1.40, 0.05, 0.03), (0.0, -2.78 + i * 0.12, 1.565), steel)
    box('grille_frame', (1.62, 0.06, 0.06), (0.0, -2.96, 1.50), steel)
    box('rear_plate', (1.9, 0.1, 0.55), (0.0, -3.34, 0.86), paint, bev=0.02)
    for sx in (-1, 1):
        box('tail_lamp', (0.2, 0.06, 0.14), (sx * 0.78, -3.40, 1.02), mat('tail', '#9e1b1b', 0.4, emit='#ff2020', emit_strength=0.5))
        cyl('exhaust', 0.07, 0.30, (sx * 0.45, -3.40, 0.78), dark, 'Y', segs=12)
        # stowage boxes on the fenders, the tyre-pressure and tool lockers
        box('locker', (0.50, 0.95, 0.30), (sx * 1.33, -2.25, 1.47), paint, bev=0.015)
        box('locker_lid', (0.46, 0.90, 0.02), (sx * 1.33, -2.25, 1.63), steel)
    # the mudguard flaps and the jerrican rack on the left rear fender
    for sx in (-1, 1):
        box('spare_link', (0.5, 0.38, 0.05), (sx * 1.33, -0.95, 1.33), rust)

    # ------------------------------------------------------------------ tracks, wheels
    wheel_r, wheel_z = 0.38, 0.47
    road_y = [-1.78, -0.86, 0.06, 0.98, 1.90]
    idler = (2.80, 0.72, 0.33)
    spro = (-2.80, 0.74, 0.35)
    roll_y = [-2.15, -1.15, -0.15, 0.85, 1.85]
    roll_z, roll_r = 1.00, 0.105
    belt = 0.045
    circles = [(idler[0], idler[1], idler[2] + belt), (spro[0], spro[1], spro[2] + belt)] + [(y, wheel_z, wheel_r + belt) for y in road_y] + [(y, roll_z, roll_r + belt) for y in roll_y]
    path = hull2d(circles)
    samples, step = resample(path, 0.158)
    # ONE track pad (steel plate, rubber block, end connectors, guide horn) at the origin, its axes: x across, y along the track, z outward. The game repeats it
    # round the loop (the path goes into the JSON) and runs it, so the tracks move with the wheels (src/vehmodels.js, TrackBelt).
    bm = bmesh.new()
    ax0, ay0, az0, c0 = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1)), V((0, 0, 0))
    add_box(bm, c0 - az0 * 0.0425, ax0, ay0, az0, (0.57, step * 0.97, 0.034), 0)
    add_box(bm, c0 + az0 * 0.0225, ax0, ay0, az0, (0.44, step * 0.72, 0.046), 1)
    for e in (-1, 1):
        add_box(bm, c0 - az0 * 0.004 + ax0 * (e * 0.262), ax0, ay0, az0, (0.05, step * 0.80, 0.085), 2)
    add_box(bm, c0 - az0 * 0.062, ax0, ay0, az0, (0.06, step * 0.5, 0.05), 2)
    finish('trackpad', bm, [trackm, rubber, rust], smooth=False)
    K.EXTRA['track'] = dict(x=TRACK_X, step=step, n=len(samples), path=[[round(p[0], 4), round(p[1], 4)] for p in path])
    for sgn, tag in ((1, 'R'), (-1, 'L')):
        xc = sgn * TRACK_X
        # road wheels: twin rubber-tyred discs round a hub
        for i, y in enumerate(road_y):
            p = pivot('wheel_road_%s%d' % (tag, i), (xc, y, wheel_z))
            for xo in (-0.145, 0.145):
                K.wheel('rw', wheel_r, 0.12, (0, 0, 0), rubber, paint, piv=p, xoff=xo, bead=0.70, segs=36, tread=False, rim=False)
                cyl('rwd', wheel_r * 0.74, 0.03, (0, 0, 0), paint, 'X', parent=p, segs=36).location.x = xo * 0.55 * (1 if sgn > 0 else 1)
            cyl('hub', 0.17, 0.40, (0, 0, 0), steel, 'X', parent=p, segs=20)
            cyl('hubcap', 0.10, 0.07, (0, 0, 0), paint, 'X', parent=p, segs=18).location.x = sgn * 0.22
            for k in range(8):
                a = TAU * k / 8
                cyl('bolt', 0.016, 0.04, (sgn * 0.235, 0.135 * math.cos(a), 0.135 * math.sin(a)), steel, 'X', parent=p, segs=6)
        # idler (front) and sprocket (rear): twin steel discs
        p = pivot('wheel_idler_%s' % tag, (xc, idler[0], idler[1]))
        for xo in (-0.15, 0.15):
            cyl('idler_disc', idler[2], 0.07, (xo, 0, 0), steel, 'X', parent=p, segs=32)
        cyl('idler_hub', 0.14, 0.40, (0, 0, 0), paint, 'X', parent=p, segs=18)
        for xo in (-0.15, 0.15):
            cyl('idler_rim', idler[2] + 0.015, 0.04, (xo, 0, 0), dark, 'X', parent=p, segs=32)
        p = pivot('wheel_sprocket_%s' % tag, (xc, spro[0], spro[1]))
        for xo in (-0.15, 0.15):
            cyl('sprocket_disc', spro[2] - 0.05, 0.07, (xo, 0, 0), steel, 'X', parent=p, segs=32)
        cyl('sprocket_hub', 0.16, 0.40, (0, 0, 0), paint, 'X', parent=p, segs=18)
        for k in range(12):
            a = TAU * (k + 0.5) / 12
            r = spro[2] - 0.01
            ob = box('tooth', (0.34, 0.08, 0.10), (0, r * math.cos(a), r * math.sin(a)), steel, parent=p)
            ob.rotation_euler = (a - math.pi / 2, 0, 0)
        # return rollers on short arms from the hull side
        for i, y in enumerate(roll_y):
            p = pivot('wheel_roller_%s%d' % (tag, i), (xc, y, roll_z))
            K.wheel('rr', roll_r, 0.12, (0, 0, 0), rubber, steel, piv=p, bead=0.55, segs=18, tread=False)
            box('roller_arm', (0.30, 0.10, 0.10), (sgn * 1.04, y, roll_z), steel)

    # ------------------------------------------------------------------ turret
    T = pivot('turret', (0.0, TURRET_Y, TURRET_Z))
    tst = [(-1.42, 0.70, 1.55, 1.86), (-1.24, 1.02, 1.50, 2.00), (-0.70, 1.26, 1.47, 2.16), (0.15, 1.32, 1.47, 2.24), (0.85, 1.20, 1.47, 2.20),
           (1.45, 1.00, 1.50, 2.10), (1.80, 0.82, 1.55, 2.02), (2.02, 0.64, 1.62, 1.96)]
    rings = [superring(0, y, (zb + zt) / 2, hw, (zt - zb) / 2, p=3.4, n=36) for y, hw, zb, zt in tst]
    tur = loft('turret_shell', rings, paint, sharp=60)
    ring = cyl('turret_ring', 1.18, 0.12, (0.0, TURRET_Y, 1.5), steel, 'Z', segs=40)
    # mantlet: the cast cradle round the gun
    man = sphere('mantlet', 0.45, (0.0, GUN_Y + 0.02, GUN_Z), paint, scale=(1.30, 0.66, 0.92), segs=28, rings=16)
    cyl('mantlet_collar', 0.30, 0.3, (0.0, GUN_Y + 0.38, GUN_Z), paint, 'Y', segs=24, r2=0.25)
    # gun: boot, then the smooth 105 mm barrel with its joint rings
    cyl('gun_boot', 0.215, 0.62, (0.0, GUN_Y + 0.66, GUN_Z), boot, 'Y', segs=20, r2=0.145)
    for i in range(5):
        tube('boot_fold', circle_pts(0, GUN_Y + 0.42 + i * 0.11, GUN_Z, 0.19 - i * 0.012, 18, 'XZ'), 0.013, boot)
    prof = [(GUN_Y + 0.9, 0.135), (3.78, 0.12), (3.80, 0.133), (3.88, 0.133), (3.90, 0.116), (5.30, 0.102), (5.32, 0.114), (5.40, 0.114), (5.42, 0.100),
            (6.30, 0.092), (6.32, 0.102), (6.44, 0.102), (6.46, 0.098), (7.40, 0.090), (7.42, 0.098), (7.52, 0.098)]
    brs = [superring(0, y, GUN_Z, r, r, p=2.0, n=24) for y, r in prof]
    loft('gun_barrel', brs, barrel, sharp=70)
    cyl('muzzle_bore', 0.062, 0.05, (0.0, 7.50, GUN_Z), dark, 'Y', segs=16)
    # the 20 mm coaxial cannon on the left of the gun
    cyl('coax_housing', 0.10, 0.55, (-0.43, GUN_Y + 0.55, GUN_Z - 0.04), steel, 'Y', segs=14)
    cyl('coax_barrel', 0.045, 1.0, (-0.43, GUN_Y + 1.25, GUN_Z - 0.04), dark, 'Y', segs=12)
    cyl('coax_muzzle', 0.058, 0.12, (-0.43, GUN_Y + 1.78, GUN_Z - 0.04), dark, 'Y', segs=12)
    # gunner's sight, rangefinder "ears" on the sides of the turret, smoke dischargers
    box('sight_box', (0.32, 0.40, 0.20), (0.36, GUN_Y - 0.28, 2.17), paint, bev=0.02)
    box('sight_glass', (0.22, 0.03, 0.11), (0.36, GUN_Y - 0.06, 2.18), glass)
    for sx in (-1, 1):
        box('ear', (0.24, 0.70, 0.30), (sx * 1.30, 0.75, 2.02), paint, bev=0.03)
        box('ear_lens', (0.02, 0.18, 0.15), (sx * 1.425, 1.05, 2.02), glass)
        box('ear_cap', (0.22, 0.18, 0.06), (sx * 1.30, 0.45, 2.20), steel)
        for k in range(2):
            for m in range(2):
                cyl('smoke', 0.045, 0.30, (sx * 1.04 + k * sx * 0.12, 1.50 - m * 0.0, 2.08 - m * 0.12), dark, 'Y', segs=10, rot=(math.pi / 2 - 0.22, 0, 0))
    # commander's cupola on the right, with its ring of vision blocks and hatch
    cx, cy = 0.55, 0.10
    cyl('cupola', 0.40, 0.34, (cx, cy, 2.30), paint, 'Z', segs=24)
    cyl('cupola_top', 0.44, 0.07, (cx, cy, 2.50), steel, 'Z', segs=24)
    for k in range(10):
        a = TAU * k / 10
        ob = box('cupola_block', (0.13, 0.04, 0.10), (cx + 0.405 * math.cos(a), cy + 0.405 * math.sin(a), 2.34), glass)
        ob.rotation_euler = (0, 0, a - math.pi / 2)
    cyl('cupola_hatch', 0.27, 0.05, (cx, cy, 2.58), paint, 'Z', segs=20)
    cyl('cupola_handle', 0.04, 0.14, (cx, cy - 0.12, 2.66), steel, 'X', segs=8)
    cyl('cupola_scope', 0.05, 0.22, (cx + 0.08, cy + 0.20, 2.62), dark, 'Y', segs=10)
    # loader's hatch on the left rear of the roof
    lx, ly = -0.55, -0.55
    cyl('loader_ring', 0.31, 0.08, (lx, ly, 2.17), steel, 'Z', segs=22)
    cyl('loader_hatch', 0.27, 0.04, (lx, ly, 2.23), paint, 'Z', segs=22)
    box('loader_handle', (0.14, 0.04, 0.04), (lx, ly, 2.29), steel)
    # antennas (right rear) and the IR / spotlight
    cyl('antenna_base', 0.08, 0.10, (0.95, -0.75, 2.04), steel, 'Z', segs=10)
    tube('antenna', [(0.95, -0.75, 2.05), (0.95, -0.78, 3.20)], 0.008, dark)
    cyl('antenna_base2', 0.07, 0.10, (-0.95, -0.95, 1.98), steel, 'Z', segs=10)
    tube('antenna2', [(-0.95, -0.95, 1.98), (-0.95, -1.0, 2.90)], 0.007, dark)
    # stowage basket behind the turret: a rail with bows
    rail = [(-0.95, -1.40, 1.80), (-0.90, -1.88, 1.78), (-0.50, -2.12, 1.78), (0.50, -2.12, 1.78), (0.90, -1.88, 1.78), (0.95, -1.40, 1.80)]
    tube('basket_rail', rail, 0.017, steel)
    tube('basket_rail_low', [(p[0] * 0.92, p[1] + 0.02, 1.58) for p in rail], 0.014, steel)
    for p in rail[1:-1]:
        tube('basket_post', [p, (p[0] * 0.92, p[1] + 0.02, 1.58)], 0.012, steel)
    for p in (rail[0], rail[-1]):
        tube('basket_post', [p, (p[0] * 0.95, p[1] + 0.10, 1.62)], 0.012, steel)
    for x in (-0.5, -0.17, 0.17, 0.5):
        tube('basket_slat', [(x, -2.12, 1.78), (x * 0.92, -2.10, 1.58)], 0.010, steel)
    tube('basket_mid', [(-0.5, -2.11, 1.68), (0.5, -2.11, 1.68)], 0.012, steel)
    # lifting eyes and a bit of weld seam on the roof
    for sx in (-1, 1):
        cyl('lift_eye', 0.04, 0.07, (sx * 0.9, 0.3, 2.22), steel, 'Z', segs=8)
    # numbers on the turret side ("50 C2", as on the reference), dark stencil
    for sx, rz in ((-1, -math.pi / 2), (1, math.pi / 2)):
        t = K.text('turret_no', '50 C2', 0.19, (sx * 1.30, -0.10, 1.93), mat('stencil', '#e3dfc9', 0.8), rot=(math.pi / 2, 0, rz), depth=0.07)
    GUN = pivot('gun', (0.0, GUN_Y - TURRET_Y, GUN_Z - TURRET_Z), T)       # the barrel group: the game slides it back for the recoil
    for ob in list(bpy.data.objects):
        if ob.type != 'MESH' or ob.parent is not root:
            continue
        if ob.name.startswith(('gun', 'muzzle', 'boot', 'coax')):
            reparent_keep(ob, GUN)
        elif ob.name.startswith(('turret', 'mantlet', 'sight', 'ear', 'smoke', 'cupola', 'loader', 'antenna', 'basket', 'lift')) or ob.name == 'turret_ring':
            reparent_keep(ob, T)
    # the 'smoke' etc. were named with possible prefixes; anything under the root that sits above the ring and is not hull goes with the turret (done by name above)
    return root


VIEWS = {
    'front_left': dict(cam=(-9.0, 9.2, 2.0), target=(0.2, 0.6, 1.25), lens=38),
    'side': dict(cam=(-17.0, 0.2, 1.6), target=(0.4, 0.4, 1.2), lens=50),
    'top': dict(cam=(0.0, 0.4, 19.0), target=(0.0, 0.4, 0.0), lens=60),
    'rear_right': dict(cam=(8.5, -9.0, 3.0), target=(0.0, -0.4, 1.3), lens=38),
}

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['preview', 'export']
    root = build()
    print('STATS', K.stats())
    if 'preview' in args or any(a.startswith('view=') for a in args):
        os.makedirs(RENDERS, exist_ok=True)
        K.setup_world('#dfe5ea', '#9aa0a4')
        names = [a[5:] for a in args if a.startswith('view=')] or ['front_left', 'side', 'top', 'rear_right']
        for n in names:
            v = VIEWS[n]
            K.render(os.path.join(RENDERS, 'amx30_%s.png' % n), v['cam'], v['target'], lens=v['lens'], ground='#b9b4a8')
    if 'export' in args:
        print('GLB', K.export_glb(OUT))
