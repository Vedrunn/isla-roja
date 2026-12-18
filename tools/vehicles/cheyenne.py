"""Lockheed AH-56A Cheyenne attack helicopter for Isla Roja, modelled to the reference photo: slim olive-drab fuselage with a dark belly, long tandem glass canopy
(gunner in front, pilot raised behind), pointed nose with a chin turret, rigid four-blade main rotor on a tall mast, long tail boom with a swept fin and the
pusher propeller at the very tail, stub wings with pods, wheeled gear, "ARMY" and a star on the boom.

    blender -b --factory-startup --python tools/vehicles/cheyenne.py -- [preview] [export]

Modelling frame: +Y forward (nose), +X right, +Z up, origin on the ground under the main rotor mast, REAL SIZE (fuselage 16.6 m, rotor 16 m, height 4.2 m);
the game scales it down.  Pivots the game turns: 'rotor' (main rotor hub, about Z) and 'prop' (the pusher propeller, about Y); 'gear' holds the wheels.
"""
import bpy, bmesh, math, os, sys, bisect
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import vkit as K
from vkit import V, mat, box, cyl, loft, superring, prism, tube, pivot, finish, reparent_keep, sphere, TAU

REPO = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(REPO, 'assets', 'vehicles', 'cheyenne.glb')
RENDERS = os.path.join(HERE, 'renders')

HUB_Z = 3.88
ROTOR_R = 7.98

# y, bottom z, top z, half width
ST = [(6.80, 1.62, 1.84, 0.10), (6.50, 1.50, 2.00, 0.26), (5.80, 1.38, 2.22, 0.42), (4.80, 1.30, 2.47, 0.52), (3.60, 1.26, 2.74, 0.58), (2.40, 1.24, 2.97, 0.62),
      (1.20, 1.24, 3.08, 0.64), (0.0, 1.26, 3.08, 0.65), (-1.40, 1.30, 3.02, 0.63), (-2.80, 1.42, 2.86, 0.56), (-4.00, 1.62, 2.72, 0.46), (-5.40, 1.90, 2.65, 0.36),
      (-7.00, 2.10, 2.60, 0.26), (-8.60, 2.20, 2.58, 0.17), (-9.80, 2.24, 2.56, 0.12)]


def catmull(p0, p1, p2, p3, t):
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)


def fine_stations(step=0.25):
    """Catmull-Rom through ST, sampled finely: lists of (y, zb, zt, hw), ordered from the tail to the nose."""
    pts = ST[::-1]
    out = []
    n = len(pts)
    for i in range(n - 1):
        p = [pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(n - 1, i + 2)]]
        k = max(1, int(abs(pts[i + 1][0] - pts[i][0]) / step))
        for j in range(k):
            t = j / k
            out.append(tuple(catmull(p[0][c], p[1][c], p[2][c], p[3][c], t) for c in range(4)))
    out.append(pts[-1])
    return out


FINE = fine_stations()
FY = [s[0] for s in FINE]


def sec(y):
    """(zb, zt, hw) of the fuselage at y."""
    i = max(1, min(len(FINE) - 1, bisect.bisect_left(FY, y)))
    a, b = FINE[i - 1], FINE[i]
    t = 0 if b[0] == a[0] else (y - a[0]) / (b[0] - a[0])
    t = max(0.0, min(1.0, t))
    return tuple(a[c] + (b[c] - a[c]) * t for c in (1, 2, 3))


def fuselage(paint, belly, glass):
    """The whole fuselage as one skinned shell: olive above, dark below the belly line, glass over the canopy."""
    rings = []
    for y, zb, zt, hw in FINE:
        rings.append((y, superring(0, y, (zb + zt) / 2, hw, (zt - zb) / 2, p=2.5, n=32)))
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for _, r in rings]
    n = 32
    faces = []
    for i in range(len(rings) - 1):
        for j in range(n):
            k = (j + 1) % n
            faces.append(bm.faces.new([vs[i][j], vs[i][k], vs[i + 1][k], vs[i + 1][j]]))
    bm.faces.new(vs[0][::-1])
    bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        c = f.calc_center_median()
        zb, zt, hw = sec(c.y)
        cz, b = (zb + zt) / 2, (zt - zb) / 2
        rel = (c.z - cz) / b
        f.material_index = 0
        if rel < -0.30:
            f.material_index = 1
        if 0.9 < c.y < 5.95 and rel > 0.12:
            f.material_index = 2
    return finish('fuselage', bm, [paint, belly, glass], sharp=60)


def blade(name, r0, r1, c0, c1, th, mat_, parent, axis='Y', tip_mat=None, tip=0.0):
    """A tapering blade from r0 to r1 along +Y (or +Z), chord across X, lens-shaped section, optional coloured tip."""
    rings = []
    n = 12
    for i in range(n + 1):
        r = r0 + (r1 - r0) * i / n
        c = c0 + (c1 - c0) * i / n
        ring = superring(0, r, 0, c / 2, th * (1.0 - 0.35 * i / n), p=2.2, n=14)
        if axis == 'Z':
            ring = [V((p.x, p.z, p.y)) for p in ring]
        rings.append(ring)
    ob = loft(name, rings, mat_, parent=parent, sharp=60)
    return ob


def build():
    root = K.reset()
    paint = mat('paint', '#4a5033', 0.62)
    belly = mat('belly', '#2d3126', 0.7)
    glass = mat('glass', '#27363e', 0.06, 0.3, alpha=0.42)
    dark = mat('dark', '#1c1e1b', 0.7)
    blade_m = mat('blade', '#23251f', 0.55)
    tip_m = mat('tip', '#d9b02a', 0.6)
    steel = mat('steel', '#4a4c47', 0.45, 0.6)
    rubber = mat('rubber', '#1a1a19', 0.92)
    black = mat('black', '#0f0f0e', 0.8)
    white = mat('white', '#e9e6da', 0.6)
    blue = mat('blue', '#1d3566', 0.6)
    yellow = mat('yellow', '#dc9a1c', 0.6)
    helmet = mat('helmet', '#ece9e0', 0.4)
    suit = mat('suit', '#4a4f3a', 0.9)
    K.texture(paint, 'paint', 3.0)
    K.texture(belly, 'paint', 3.0)
    K.texture(blade_m, 'metal', 1.0)
    K.texture(steel, 'metal', 1.0)
    K.texture(rubber, 'rubber', 0.6)

    fuselage(paint, belly, glass)

    # ------------------------------------------------------------------ canopy frames, crew, nose and chin turret
    def ring_pts(y, lo, hi, n=40):
        zb, zt, hw = sec(y)
        cz, b = (zb + zt) / 2, (zt - zb) / 2
        pts = []
        for i in range(n + 1):
            t = math.radians(lo + (hi - lo) * i / n)
            c, s = math.cos(t), math.sin(t)
            x = hw * math.copysign(abs(c) ** (2 / 2.5), c) * 1.012
            z = cz + b * math.copysign(abs(s) ** (2 / 2.5), s) * 1.012
            pts.append((x, y, z))
        return pts
    for y in (1.15, 2.05, 3.0, 3.95, 4.85, 5.55):
        tube('canopy_hoop', ring_pts(y, 12, 168), 0.028, paint)
    # side rails and the roof spine
    for sx in (-1, 1):
        tube('canopy_sill', [p for p in [(sx * sec(y)[2] * 1.012 * math.cos(math.radians(14)), y, (sec(y)[0] + sec(y)[1]) / 2 + (sec(y)[1] - sec(y)[0]) / 2 * 0.12) for y in [1.1 + i * 0.45 for i in range(0, 12)]]], 0.03, paint)
    tube('canopy_spine', [(0, y, (sec(y)[0] + sec(y)[1]) / 2 + (sec(y)[1] - sec(y)[0]) / 2 * 1.012) for y in [1.1 + i * 0.45 for i in range(0, 12)]], 0.03, paint)
    # a bulkhead between the gunner's and the pilot's seats
    box('bulkhead', (0.95, 0.10, 0.8), (0, 3.15, 2.2), paint, bev=0.02)
    # crew: helmets and shoulders, the pilot sitting higher behind the gunner
    for y, z in ((4.05, 2.28), (1.95, 2.72)):
        sphere('helmet', 0.15, (0, y, z), helmet, scale=(1.0, 1.1, 1.0), segs=14, rings=10)
        box('shoulders', (0.46, 0.22, 0.32), (0, y - 0.05, z - 0.36), suit, bev=0.05)
        box('seat', (0.55, 0.50, 0.12), (0, y - 0.1, z - 0.68), dark)
        box('seat_back', (0.55, 0.10, 0.70), (0, y - 0.38, z - 0.30), dark)
    # instrument hood and gunner's sight
    box('instr_hood', (0.7, 0.45, 0.14), (0, 5.05, 2.12), dark, bev=0.03)
    box('sight', (0.20, 0.3, 0.22), (0.0, 5.15, 2.28), dark, bev=0.03)
    # the nose: a sensor bulb at the tip, a pitot, the chin turret with its gun
    sphere('nose_sensor', 0.12, (0, 6.74, 1.72), dark, scale=(1.0, 1.3, 1.0), segs=14, rings=8)
    tube('pitot', [(0, 6.84, 1.72), (0, 7.55, 1.72)], 0.012, steel)
    sphere('chin_turret', 0.36, (0, 5.20, 1.25), belly, scale=(1.0, 1.0, 0.8), segs=18, rings=10)
    cyl('chin_gun', 0.05, 0.85, (0.0, 5.82, 1.20), dark, 'Y', segs=12)
    cyl('chin_gun_collar', 0.075, 0.18, (0.0, 5.50, 1.20), steel, 'Y', segs=12)

    # ------------------------------------------------------------------ engine cowling details, mast and the rigid main rotor
    for sx in (-1, 1):
        box('intake', (0.10, 0.8, 0.34), (sx * 0.655, -0.9, 2.68), dark, bev=0.03)
        cyl('exhaust', 0.13, 0.5, (sx * 0.5, -3.45, 2.55), dark, 'Y', segs=12, r2=0.17)
        box('cowl_line', (0.01, 1.8, 0.02), (sx * 0.655, -1.7, 2.35), dark)
    cyl('mast', 0.23, 0.78, (0, 0, 3.42), steel, 'Z', segs=18)
    cyl('swash', 0.42, 0.07, (0, 0, 3.22), dark, 'Z', segs=22)
    rotor = pivot('rotor', (0, 0, HUB_Z))
    cyl('hub', 0.40, 0.28, (0, 0, 0), steel, 'Z', parent=rotor, segs=20)
    cyl('hub_cap', 0.22, 0.12, (0, 0, 0.18), dark, 'Z', parent=rotor, segs=14)
    for k in range(4):
        a = k * math.pi / 2
        b = blade('blade', 0.45, ROTOR_R, 0.58, 0.42, 0.034, blade_m, rotor)
        b.rotation_euler = (0, 0, a)
        t = blade('blade_tip', ROTOR_R - 0.55, ROTOR_R + 0.01, 0.42, 0.41, 0.028, tip_m, rotor)
        t.rotation_euler = (0, 0, a)
        g = cyl('grip', 0.09, 0.8, (0, 0.55, 0), steel, 'Y', parent=rotor, segs=10)
        g.rotation_euler = (math.pi / 2, 0, a)
        g.location = (-math.sin(a) * 0.55, math.cos(a) * 0.55, 0)

    # ------------------------------------------------------------------ tail: boom is the fuselage; fin, ventral fin, stabiliser, pusher prop
    fin = [(-7.6, 2.58), (-9.5, 4.28), (-10.25, 4.28), (-10.3, 2.4), (-8.6, 2.4)]
    prism('fin', fin, 0.14, paint, x0=-0.07, bev=0.02)
    ventral = [(-8.6, 2.5), (-10.0, 2.5), (-10.1, 1.35), (-9.5, 1.35)]
    prism('ventral_fin', ventral, 0.12, belly, x0=-0.06, bev=0.02)
    for s in (1, -1):
        stab = [(-9.2, 0.0), (-10.0, 0.0), (-9.9, 2.1 * s), (-9.4, 2.1 * s)]
        prism('stabilizer', stab, 0.09, paint, plane='XY', x0=2.50, bev=0.015) if False else None
    stab = [(-2.15, -9.15), (2.15, -9.15), (1.9, -10.0), (-1.9, -10.0)]
    prism('stabilizer', stab, 0.09, paint, plane='XY', x0=2.46, bev=0.015)
    # pusher propeller (turns about Y): hub, spinner and four blades
    prop = pivot('prop', (0, -10.45, 2.45))
    cyl('prop_hub', 0.16, 0.30, (0, 0, 0), steel, 'Y', parent=prop, segs=14)
    cyl('spinner', 0.15, 0.45, (0, -0.35, 0), dark, 'Y', parent=prop, segs=14, r2=0.02)
    for k in range(4):
        b = blade('prop_blade', 0.12, 1.58, 0.26, 0.20, 0.022, blade_m, prop, axis='Z')
        b.rotation_euler = (0, k * math.pi / 2, 0)
        b.rotation_euler = (0, math.pi / 2 * k, 0)
    cyl('tail_cone', 0.12, 0.5, (0, -10.1, 2.45), steel, 'Y', segs=12)

    # ------------------------------------------------------------------ stub wings, pylons and pods
    for s in (1, -1):
        plan = [(0.0, -0.45), (4.1 * s, -1.15), (4.1 * s, -1.95), (0.0, -1.85)]
        prism('wing', [(x, y) for x, y in plan], 0.11, belly, plane='XY', x0=1.50, bev=0.015)
        for x in (2.35 * s, 3.4 * s):
            box('pylon', (0.10, 0.9, 0.26), (x, -1.45, 1.38), steel)
        cyl('pod', 0.17, 1.9, (2.35 * s, -1.45, 1.06), steel, 'Y', segs=14)
        cyl('pod_nose', 0.17, 0.35, (2.35 * s, -0.38, 1.06), dark, 'Y', segs=14, r2=0.05)
        cyl('missile', 0.09, 1.6, (3.4 * s, -1.50, 1.12), white, 'Y', segs=10)
        cyl('missile_nose', 0.09, 0.3, (3.4 * s, -0.55, 1.12), dark, 'Y', segs=10, r2=0.02)

    # ------------------------------------------------------------------ landing gear: two main wheels under the fuselage, a tail wheel under the ventral fin
    gear = pivot('gear', (0, -0.9, 1.35))
    for s in (1, -1):
        tube('strut', [(0.30 * s, 0, 0.05), (0.78 * s, 0.05, -0.55), (0.80 * s, 0.05, -0.95)], 0.07, steel, parent=gear)
        cyl('gear_wheel', 0.34, 0.20, (0.84 * s, 0.05, -1.01), rubber, 'X', parent=gear, segs=24)
        cyl('gear_hub', 0.16, 0.22, (0.84 * s, 0.05, -1.01), steel, 'X', parent=gear, segs=14)
    tube('tail_strut', [(0, -9.75, 1.45), (0, -9.82, 0.45)], 0.06, steel)
    cyl('tail_wheel', 0.20, 0.10, (0, -9.82, 0.20), rubber, 'X', segs=18)

    # ------------------------------------------------------------------ markings: "ARMY", a star in a blue disc, the yellow flash by the tail
    slope = (sec(-5.2)[2] - sec(-7.1)[2]) / 1.9            # the boom narrows towards the tail: the lettering leans with it
    for s, rz in ((1, math.pi / 2 - slope), (-1, -math.pi / 2 + slope)):
        zb, zt, hw = sec(-6.15)
        cz = (zb + zt) / 2
        K.text('army', 'ARMY', 0.66, (s * (hw + 0.012), -6.15, cz + 0.0), black, rot=(math.pi / 2, 0, rz), depth=0.05)
        zb, zt, hw = sec(-3.35)
        cz = (zb + zt) / 2
        d = cyl('roundel', 0.40, 0.03, (s * (hw + 0.0), -3.35, cz + 0.02), blue, 'X', segs=24)
        # five-pointed star
        star = []
        for i in range(10):
            a = TAU * i / 10 + math.pi / 2
            r = 0.30 if i % 2 == 0 else 0.12
            star.append((math.cos(a) * r, math.sin(a) * r))
        st = prism('star', star, 0.03, white, plane='XY', x0=0)
        # (prism builds in XY pushed along Z: stand it on the fuselage side, facing out)
        st.rotation_euler = (math.pi / 2, 0, rz)
        st.location = (s * (hw + 0.012), -3.35, cz + 0.02)
        zb, zt, hw = sec(-8.2)
        zc = (zb + zt) / 2
        xo = (hw + 0.004) if s > 0 else -(hw + 0.004) - 0.03
        prism('flash', [(-8.9, zc - 0.15), (-7.75, zc - 0.15), (-7.75, zc + 0.15), (-8.9, zc + 0.15)], 0.03, yellow, x0=xo)
        xa = (hw + 0.012) if s > 0 else -(hw + 0.012) - 0.03
        prism('flash_arrow', [(-8.78, zc - 0.045), (-8.2, zc - 0.045), (-8.2, zc - 0.11), (-7.88, zc), (-8.2, zc + 0.11), (-8.2, zc + 0.045), (-8.78, zc + 0.045)], 0.03, black, x0=xa)
    return root


VIEWS = {
    'side': dict(cam=(34.0, -2.0, 4.0), target=(0.0, -1.6, 2.7), lens=62),
    'side_left': dict(cam=(-34.0, -2.0, 4.0), target=(0.0, -1.6, 2.7), lens=62),
    'front_right': dict(cam=(15.0, 15.0, 6.5), target=(0.0, -0.5, 2.6), lens=48),
    'top': dict(cam=(0.0, -1.5, 38.0), target=(0.0, -1.5, 0.0), lens=50),
    'rear_left': dict(cam=(-13.0, -17.0, 5.5), target=(0.0, -2.0, 2.6), lens=44),
    'nose': dict(cam=(6.0, 14.0, 3.2), target=(0.0, 4.0, 2.0), lens=48),
}

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['preview', 'export']
    root = build()
    print('STATS', K.stats())
    if 'preview' in args or any(a.startswith('view=') for a in args):
        os.makedirs(RENDERS, exist_ok=True)
        K.setup_world('#cfe0f0', '#9fb6c8', 1.1)
        names = [a[5:] for a in args if a.startswith('view=')] or ['side', 'front_right', 'rear_left', 'top']
        for n in names:
            v = VIEWS[n]
            K.render(os.path.join(RENDERS, 'cheyenne_%s.png' % n), v['cam'], v['target'], lens=v['lens'], ground=None)
    if 'export' in args:
        print('GLB', K.export_glb(OUT))
