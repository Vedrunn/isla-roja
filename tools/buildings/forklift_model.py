# The forklift of the hangars' yard and the sugar store (hangar13.py puts it as the prop 'forklift'): a big pneumatic-tyred yard
# forklift of the 1960s, after the user's photo (a yellow one, worn, its forks down on the ground; no maker's marks). Modelled here in
# Blender to its real size (about 4.3 m with its forks, 1.7 m wide, 2.55 m to the mast's top), every part a few hundred triangles at most
# (about 8,000 in all), unwrapped onto one map, and its look baked from procedural materials by Cycles into 2K maps: the colour (worn
# yellow paint chipped to primer and steel at the edges, rust where water stood, grime in the hollows and dust up from the yard; black
# chassis, orange rims, rubber with moulded lugs, bare steel on the rods and the forks' wearing faces) times its ambient occlusion, and
# the normal (the small dents, chips, rust scale, the checker plate, the chains' links). props13.py then packs it with the other props.
# usage: blender -b --factory-startup --python-exit-code 1 --python forklift_model.py -- <props source dir>   (writes <dir>/forklift/)
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.join(argv[0], 'forklift')
os.makedirs(os.path.join(OUT, 'textures'), exist_ok=True)
RES = 2048
GV = 0.88          # the UV map: the body below v = GV, the glass in the strip above it (the game draws that strip as see-through glass)
V = Vector

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

BMS = {}


def bm_of(mat):
    if mat not in BMS:
        BMS[mat] = bmesh.new()
    return BMS[mat]


def quad_faces(bm, vs, faces):
    vv = [bm.verts.new(p) for p in vs]
    for f in faces:
        try:
            bm.faces.new([vv[i] for i in f])
        except ValueError:
            pass
    return vv


def obox(mat, c, X, Y, hx, hy, hz, taper=None):
    """A box at c with half sizes along X, Y and Z = X x Y; taper: (sx, sz) scales its +X end's cross-section (a fork's tip)."""
    X, Y = V(X).normalized(), V(Y).normalized()
    Z = X.cross(Y)
    c = V(c)
    pts = []
    for i in (-1, 1):
        for j in (-1, 1):
            for k in (-1, 1):
                sy, sz = (taper if (taper and i > 0) else (1.0, 1.0))
                pts.append(c + X * (i * hx) + Y * (j * hy * sy) + Z * (k * hz * sz))
    # index = (i, j, k) bits: i*4 + j*2 + k
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    quad_faces(bm_of(mat), pts, faces)


def box(mat, x0, x1, y0, y1, z0, z1):
    obox(mat, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (1, 0, 0), (0, 1, 0), (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)


def frame(axis):
    a = V(axis).normalized()
    t = V((0, 0, 1)) if abs(a.z) < 0.9 else V((1, 0, 0))
    u = a.cross(t).normalized()
    w = a.cross(u)
    return a, u, w


def lathe(mat, c, axis, prof, segs, cap0=False, cap1=False, phase=0.0):
    """Turned about axis through c: prof [(radius, along)]."""
    a, u, w = frame(axis)
    c = V(c)
    bm = bm_of(mat)
    rings = []
    for r, t in prof:
        ring = []
        for s in range(segs):
            th = 2 * math.pi * s / segs + phase
            ring.append(bm.verts.new(c + a * t + (u * math.cos(th) + w * math.sin(th)) * r))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for s in range(segs):
            f = [rings[i][s], rings[i][(s + 1) % segs], rings[i + 1][(s + 1) % segs], rings[i + 1][s]]
            try:
                bm.faces.new(f)
            except ValueError:
                pass
    for cap, ring in ((cap0, rings[0]), (cap1, rings[-1])):
        if cap:
            try:
                bm.faces.new(ring if cap is cap1 and ring is rings[-1] else list(reversed(ring)))
            except ValueError:
                pass


def tube(mat, p0, p1, r, segs=10, caps=True):
    p0, p1 = V(p0), V(p1)
    L = (p1 - p0).length
    lathe(mat, p0, p1 - p0, [(r, 0.0), (r, L)], segs, caps, caps)


def beam(mat, p0, p1, hw, hd, up=(0, 0, 1)):
    """A square bar from p0 to p1 (hw across, hd the other way)."""
    p0, p1 = V(p0), V(p1)
    X = (p1 - p0)
    L = X.length
    X.normalize()
    Y = X.cross(V(up))
    if Y.length < 1e-4:
        Y = X.cross(V((1, 0, 0)))
    obox(mat, (p0 + p1) / 2, X, Y, L / 2, hw, hd)


def prism(mat, pts2, y0, y1, plane='xz'):
    """A side profile (x, z) extruded across y0..y1 (plane 'xz'), or a plan (x, y) extruded from z y0 to y1 (plane 'xy')."""
    bm = bm_of(mat)
    n = len(pts2)
    if plane == 'xz':
        A = [bm.verts.new((x, y0, z)) for x, z in pts2]
        B = [bm.verts.new((x, y1, z)) for x, z in pts2]
    else:
        A = [bm.verts.new((x, y, y0)) for x, y in pts2]
        B = [bm.verts.new((x, y, y1)) for x, y in pts2]
    try:
        bm.faces.new(A)
    except ValueError:
        pass
    try:
        bm.faces.new(list(reversed(B)))
    except ValueError:
        pass
    for i in range(n):
        try:
            bm.faces.new([A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]])
        except ValueError:
            pass


def arc_band(mat, cx, cz, r0, r1, a0, a1, y0, y1, segs=10):
    """A curved fender over a wheel: the band between radius r0 and r1 from angle a0 to a1 (about y), across y0..y1."""
    pts = [(cx + r1 * math.cos(a0 + (a1 - a0) * i / segs), cz + r1 * math.sin(a0 + (a1 - a0) * i / segs)) for i in range(segs + 1)]
    pts += [(cx + r0 * math.cos(a1 - (a1 - a0) * i / segs), cz + r0 * math.sin(a1 - (a1 - a0) * i / segs)) for i in range(segs + 1)]
    prism(mat, pts, y0, y1)


# ------------------------------------------------------------------ the parts (x forward to the forks, y to the left, z up)
def wheel(cx, cy, cz, R, rim, wd, lugs, side):
    """A pneumatic tyre (rounded shoulders, moulded chevron lugs) on its rim (dished, lug nuts, hub); side: +1 left, -1 right."""
    ax = V((0, 1, 0))
    h = wd / 2
    prof = [(rim + 0.005, -h + 0.02), (R - 0.07, -h), (R - 0.02, -h + 0.03), (R, -h + 0.08), (R, h - 0.08), (R - 0.02, h - 0.03),
            (R - 0.07, h), (rim + 0.005, h - 0.02)]
    lathe('rubber', (cx, cy, cz), ax, prof, 30)
    # lugs: two rows, each lug leaning, the rows staggered (a herringbone)
    for row in (-1, 1):
        for k in range(lugs):
            th = 2 * math.pi * (k + (0.5 if row > 0 else 0.0)) / lugs
            n = V((math.cos(th), 0, math.sin(th)))
            t = V((-math.sin(th), 0, math.cos(th)))
            lean = math.radians(28) * row
            X = (t * math.cos(lean) + ax * math.sin(lean)).normalized()
            c = V((cx, cy, cz)) + n * (R + 0.012) + ax * (row * h * 0.45)
            obox('rubber', c, X, n.cross(X).normalized() * -1, 0.065 * (wd / 0.3), 0.028 * (R / 0.43), 0.014)
    # the rim: its well, the dished disc, the hub and the nuts (outer face towards side)
    s = side
    rp = [(rim, -h + 0.03), (rim, h - 0.03), (rim - 0.025, h - 0.035), (rim - 0.03, 0.02), (rim * 0.45, 0.04), (rim * 0.3, 0.07)]
    lathe('rim', (cx, cy, cz), ax * s, rp, 24, cap1=True)
    lathe('rim', (cx, cy, cz), ax * s, [(rim - 0.02, -h + 0.035), (rim * 0.4, -h + 0.06)], 24, cap1=True)
    lathe('steel', (cx, cy + s * 0.07, cz), ax * s, [(rim * 0.22, 0.0), (rim * 0.22, 0.04), (rim * 0.14, 0.07)], 12, cap1=True)
    for k in range(8):
        th = 2 * math.pi * k / 8
        p = V((cx + math.cos(th) * rim * 0.34, cy + s * 0.075, cz + math.sin(th) * rim * 0.34))
        lathe('steel', p, ax * s, [(0.016, 0.0), (0.016, 0.02)], 6, cap1=True)


# wheels: drive at the front, steer under the engine
FX, FZ, FR = 0.55, 0.43, 0.43
RX, RZ, RR = -0.98, 0.37, 0.37
for s in (-1, 1):
    wheel(FX, s * 0.69, FZ, FR, 0.25, 0.3, 24, s)
    wheel(RX, s * 0.62, RZ, RR, 0.21, 0.25, 20, s)
lathe('blk', (FX, -0.55, FZ), (0, 1, 0), [(0.12, 0.0), (0.12, 1.1)], 14, True, True)          # the drive axle's housing
lathe('blk', (RX, -0.5, RZ), (0, 1, 0), [(0.085, 0.0), (0.085, 1.0)], 12, True, True)          # the steer axle
box('blk', RX - 0.12, RX + 0.12, -0.45, 0.45, RZ + 0.05, RZ + 0.16)

# the frame, low between the wheels
box('blk', -1.45, 0.98, -0.5, 0.5, 0.3, 0.8)
# the counterweight: a plan rounded at the back, cast, the tow pin's slot and a lifting eye
cw = [(-1.33, -0.82)]
for i in range(9):
    a = -math.pi / 2 - (math.pi / 2) * i / 8
    cw.append((-1.46 + 0.36 * math.cos(a), -0.46 + 0.36 * math.sin(a)))
for i in range(9):
    a = math.pi + (math.pi / 2) * i / 8
    cw.append((-1.46 + 0.36 * math.cos(a), 0.46 - 0.36 * math.sin(a)))
cw.append((-1.33, 0.82))
prism('cw', cw, 0.28, 1.2, 'xy')
box('blk', -1.84, -1.8, -0.12, 0.12, 0.42, 0.6)                    # the tow pin's slot
lathe('blk', (-1.6, 0.0, 1.2), (0, 0, 1), [(0.05, 0.0), (0.05, 0.03)], 8, cap1=True)
for s in (-1, 1):                                                   # the tail lamps, red, in guards
    box('red', -1.8, -1.74, s * 0.62 - 0.05, s * 0.62 + 0.05, 1.05, 1.13)
    box('blk', -1.76, -1.72, s * 0.62 - 0.07, s * 0.62 + 0.07, 1.03, 1.15)
# the engine hood over the steer wheels, its side louvres; the rear fenders
prism('paint', [(-1.33, 0.8), (-0.25, 0.8), (-0.25, 1.22), (-0.32, 1.25), (-1.26, 1.2), (-1.33, 1.17)], -0.74, 0.74)
for s in (-1, 1):
    y = s * 0.745
    box('blk', -1.1, -0.55, y - 0.005, y + 0.005, 0.86, 1.12)
    for k in range(6):
        z = 0.885 + k * 0.04
        obox('paint', (-0.825, y + s * 0.012, z), (1, 0, 0), (0, s, 0), 0.27, 0.012, 0.006)
    arc_band('paint', RX, RZ, RR + 0.06, RR + 0.1, math.radians(15), math.radians(165), s * 0.48, s * 0.78)
# the operator's deck (checker plate) between the front fenders, the step on the left
box('plate', -0.25, 0.62, -0.5, 0.5, 0.86, 0.9)
box('paint', -0.25, 0.25, -0.74, 0.74, 0.42, 0.9)
box('plate', -0.15, 0.2, 0.74, 0.9, 0.46, 0.5)
obox('blk', (0.025, 0.82, 0.48), (1, 0, 0), (0, 1, 0), 0.19, 0.08, 0.035)
# the front fenders over the drive wheels
for s in (-1, 1):
    arc_band('paint', FX, FZ, FR + 0.06, FR + 0.1, math.radians(10), math.radians(170), s * 0.5, s * 0.86, 12)
# the cowl with the instruments, the steering column and wheel, the levers, the pedals
prism('paint', [(0.48, 0.9), (0.9, 0.9), (0.9, 1.22), (0.66, 1.43), (0.48, 1.43)], -0.44, 0.44)
box('blk', 0.52, 0.7, -0.3, 0.3, 1.43, 1.46)
obox('blk', (0.79, 0.0, 1.335), (math.cos(math.radians(41)), 0, math.sin(math.radians(41))), (0, 1, 0), 0.1, 0.22, 0.004)
tube('blk', (0.62, 0.0, 1.38), (0.38, 0.0, 1.7), 0.035, 10)
SW = V((0.36, 0.0, 1.72))
sa = math.radians(35)
nrm = V((math.cos(sa), 0, math.sin(sa)))
lathe('blk', SW, nrm, [(0.035, -0.02), (0.035, 0.03)], 10, True, True)
a_, u_, w_ = frame(nrm)
for k in range(18):                                                  # the rim of the wheel, a ring of short bars
    t0, t1 = 2 * math.pi * k / 18, 2 * math.pi * (k + 1) / 18
    p0 = SW + (u_ * math.cos(t0) + w_ * math.sin(t0)) * 0.19
    p1 = SW + (u_ * math.cos(t1) + w_ * math.sin(t1)) * 0.19
    tube('blk', p0, p1, 0.016, 6, caps=False)
for k in range(3):
    t0 = 2 * math.pi * k / 3 + 0.4
    tube('blk', SW, SW + (u_ * math.cos(t0) + w_ * math.sin(t0)) * 0.19, 0.012, 5)
tube('blk', SW + u_ * 0.15, SW + u_ * 0.15 + nrm * 0.06, 0.016, 6)   # the spinner knob
for k in range(3):
    y = 0.16 + k * 0.08
    tube('steel', (0.6, y, 1.4), (0.52, y, 1.68), 0.009, 6)
    lathe('blk', (0.52, y, 1.68), (-0.3, 0, 1), [(0.0, -0.02), (0.022, -0.01), (0.022, 0.02), (0.0, 0.035)], 8)
for y in (-0.22, -0.08, 0.12):
    obox('blk', (0.5, y, 0.95), (0.6, 0, 0.8), (0, 1, 0), 0.08, 0.05, 0.012)
# the seat on the hood: cushion, back, its frame
box('vinyl', -0.34, 0.06, -0.25, 0.25, 1.26, 1.36)
obox('vinyl', (-0.39, 0.0, 1.62), (0.15, 0, 1), (0, 1, 0), 0.25, 0.24, 0.05)
box('blk', -0.3, 0.02, -0.2, 0.2, 1.22, 1.26)
# the overhead guard and the cab: four posts, the roof's frame and slats, glass before, behind and on the right; the left open to climb in
POSTS = [((-0.44, 0.66, 1.2), (-0.44, 0.66, 2.3)), ((-0.44, -0.66, 1.2), (-0.44, -0.66, 2.3)),
         ((0.82, 0.62, 0.92), (0.96, 0.62, 2.3)), ((0.82, -0.62, 0.92), (0.96, -0.62, 2.3))]
for p0, p1 in POSTS:
    beam('paint', p0, p1, 0.04, 0.04)
for s in (-1, 1):
    beam('paint', (-0.52, s * 0.66, 2.32), (1.03, s * 0.62, 2.32), 0.035, 0.05)
for x in (-0.47, 0.98):
    beam('paint', (x, -0.695, 2.315), (x, 0.695, 2.315), 0.034, 0.044, up=(0, 0, 1))
for k in range(7):
    x = -0.3 + k * 0.2
    beam('blk', (x, -0.64, 2.35), (x, 0.64, 2.35), 0.025, 0.012)
box('paint', 0.93, 0.99, -0.58, 0.58, 2.2, 2.26)                    # the windscreen's header (open below it: the wheel and levers show)
box('glass', -0.455, -0.435, -0.6, 0.6, 1.32, 2.26)                 # the back window
# the door on the right: a tube frame hung outside the posts, glass in rubber above its rail, a pressed panel below, handle, hinges
xf = lambda z: 0.82 + 0.14 * (z - 0.92) / 1.38 - 0.045           # (its front edge follows the slanted front post)
DY, Z0, ZR, Z1, XB = -0.72, 1.0, 1.45, 2.24, -0.42
for a_p, b_p in (((XB, Z0), (xf(Z0), Z0)), ((xf(Z0), Z0), (xf(Z1), Z1)), ((xf(Z1), Z1), (XB, Z1)), ((XB, Z1), (XB, Z0)), ((XB, ZR), (xf(ZR), ZR))):
    beam('paint', (a_p[0], DY, a_p[1]), (b_p[0], DY, b_p[1]), 0.02, 0.022)
gi = 0.03                                                          # (the glass and its seal inside the frame's tubes)
gq = [(XB + gi, ZR + gi), (xf(ZR + gi) - gi, ZR + gi), (xf(Z1 - gi) - gi, Z1 - gi), (XB + gi, Z1 - gi)]
prism('glass', gq, DY - 0.004, DY + 0.004)
for i in range(4):
    a_p, b_p = gq[i], gq[(i + 1) % 4]
    beam('rubber', (a_p[0], DY, a_p[1]), (b_p[0], DY, b_p[1]), 0.011, 0.009)
prism('paint', [(XB + 0.01, Z0 + 0.01), (xf(Z0 + 0.01) - 0.01, Z0 + 0.01), (xf(ZR - 0.01) - 0.01, ZR - 0.01), (XB + 0.01, ZR - 0.01)], DY - 0.007, DY + 0.007)
box('paint', XB + 0.06, xf(1.225) - 0.06, DY - 0.014, DY - 0.006, 1.2, 1.25)       # (the panel's pressed rib)
for z in (1.18, 2.05):                                             # the hinges on the rear post
    lathe('blk', (XB - 0.012, DY + 0.02, z), (0, 0, 1), [(0.019, 0.0), (0.019, 0.07)], 8, True, True)
    box('blk', XB - 0.012, XB + 0.07, DY - 0.006, DY + 0.006, z + 0.01, z + 0.06)
tube('steel', (0.48, DY - 0.05, 1.56), (0.62, DY - 0.05, 1.56), 0.011, 8)          # the handle, its two legs, the lock
for x in (0.49, 0.61):
    tube('steel', (x, DY - 0.01, 1.56), (x, DY - 0.05, 1.56), 0.008, 6)
lathe('steel', (0.55, DY - 0.008, 1.5), (0, -1, 0), [(0.012, 0.0), (0.012, 0.012)], 8, cap1=True)
# the windscreen: glass between the front posts under the header, in rubber; a step on the right too
wq = [(xf(1.42) + 0.035, 1.42), (xf(2.19) + 0.035, 2.19)]
for y0, y1 in ((-0.575, 0.575),):
    pts = [(wq[0][0], y0, wq[0][1]), (wq[0][0], y1, wq[0][1]), (wq[1][0], y1, wq[1][1]), (wq[1][0], y0, wq[1][1])]
    obox('glass', [sum(p[i] for p in pts) / 4 for i in range(3)], V(pts[2]) - V(pts[1]), (0, 1, 0), (V(pts[2]) - V(pts[1])).length / 2, 0.575, 0.004)
for z in (1.42, 2.19):
    beam('rubber', (xf(z) + 0.035, -0.575, z), (xf(z) + 0.035, 0.575, z), 0.012, 0.012, up=(0, 0, 1))
box('paint', 0.86, 0.95, -0.58, 0.58, 1.36, 1.42)                  # (the scuttle under it)
box('plate', -0.15, 0.2, -0.9, -0.74, 0.46, 0.5)
obox('blk', (0.025, -0.82, 0.48), (1, 0, 0), (0, 1, 0), 0.19, 0.08, 0.035)
# the hood's sides: the access panel's seams, its latches, the filler cap on top, the frame's bolts
for s in (-1, 1):
    y = s * 0.744
    for (xa, za), (xb, zb) in (((-1.24, 0.83), (-0.36, 0.83)), ((-1.24, 1.165), (-0.36, 1.165)), ((-1.24, 0.83), (-1.24, 1.165)), ((-0.36, 0.83), (-0.36, 1.165))):
        box('blk', min(xa, xb) - 0.004, max(xa, xb) + 0.004, y - 0.003, y + 0.003, min(za, zb) - 0.004, max(za, zb) + 0.004)
    for z in (0.92, 1.08):
        box('steel', -0.43, -0.39, y - 0.006 + s * 0.006, y + 0.006 + s * 0.006, z - 0.015, z + 0.015)
    for k in range(5):
        lathe('steel', (-1.25 + k * 0.25, s * 0.502, 0.36), (0, s, 0), [(0.014, 0.0), (0.014, 0.012)], 6, cap1=True)
lathe('blk', (-1.05, -0.5, 1.2), (0, 0, 1), [(0.05, 0.0), (0.05, 0.035), (0.04, 0.045)], 12, cap1=True)
for s in (-1, 1):                                                   # the wipers' arm, the windscreen's frame
    beam('blk', (0.84, s * 0.58, 1.06), (0.96, s * 0.58, 2.24), 0.015, 0.02)
tube('blk', (0.86, 0.3, 1.2), (0.92, 0.05, 1.75), 0.006, 4)
# the lamps on the front posts, the work lamp behind, the beacon on the roof, the exhaust up the back post, the mirror
for s in (-1, 1):
    c = V((1.0, s * 0.62, 1.98))
    lathe('blk', c, (1, 0, 0), [(0.0, -0.08), (0.07, -0.07), (0.08, 0.0), (0.075, 0.02)], 12)
    lathe('lamp', c + V((0.02, 0, 0)), (1, 0, 0), [(0.07, 0.0), (0.0, 0.012)], 12)
    box('blk', 0.9, 0.98, s * 0.62 - 0.015, s * 0.62 + 0.015, 1.96, 2.0)
c = V((-0.5, 0.55, 2.12))
lathe('blk', c, (-1, 0, 0), [(0.0, -0.06), (0.06, -0.05), (0.065, 0.0)], 10)
lathe('lamp', c + V((-0.005, 0, 0)), (-1, 0, 0), [(0.06, 0.0), (0.0, 0.01)], 10)
lathe('blk', (-0.25, 0.0, 2.37), (0, 0, 1), [(0.09, 0.0), (0.09, 0.03), (0.07, 0.04)], 12, cap0=True)
lathe('amber', (-0.25, 0.0, 2.41), (0, 0, 1), [(0.065, 0.0), (0.065, 0.06), (0.05, 0.11), (0.0, 0.13)], 12)
tube('blk', (-0.62, 0.62, 1.2), (-0.62, 0.62, 2.38), 0.035, 10)
tube('blk', (-0.62, 0.62, 2.38), (-0.66, 0.62, 2.46), 0.035, 10)
obox('blk', (-0.68, 0.62, 2.47), (1, 0, 0.6), (0, 1, 0), 0.05, 0.045, 0.006)
lathe('blk', (-0.62, 0.62, 1.55), (0, 0, 1), [(0.05, 0.0), (0.05, 0.18)], 10, True, True)   # the heat shield
tube('blk', (0.96, 0.66, 2.1), (1.06, 0.82, 2.15), 0.01, 5)
box('steel', 1.03, 1.05, 0.78, 0.9, 2.08, 2.24)                   # (the mirror's face)
box('blk', 1.025, 1.06, 0.765, 0.915, 2.065, 2.255)

# ------------------------------------------------------------------ the mast: outer and inner uprights, ties, the lift cylinder and its
# chains, the tilt cylinders, the carriage with its backrest, the forks down on the ground
for s in (-1, 1):
    box('paint', 1.0, 1.16, min(s * 0.38, s * 0.47), max(s * 0.38, s * 0.47), 0.12, 2.55)
    y0, y1 = (0.29, 0.37) if s > 0 else (-0.37, -0.29)
    box('paint', 1.05, 1.2, y0, y1, 0.16, 2.47)
    yr = s * 0.375
    box('steel', 1.065, 1.185, yr - 0.004, yr + 0.004, 0.2, 2.36)       # the rollers' worn track
    box('blk', 0.98, 1.02, s * 0.45 - 0.04, s * 0.45 + 0.04, 0.62, 0.82)   # the mast's foot pin
box('paint', 1.01, 1.15, -0.38, 0.38, 2.45, 2.54)       # (ties between the uprights: no faces shared, they bake dark)
box('paint', 1.06, 1.19, -0.29, 0.29, 2.37, 2.45)
box('blk', 0.99, 1.03, -0.4, 0.4, 0.64, 0.78)
box('paint', 1.005, 1.045, -0.38, 0.38, 1.36, 1.44)
lathe('blk', (1.1, 0.0, 0.18), (0, 0, 1), [(0.0, 0.0), (0.068, 0.0), (0.068, 1.6), (0.055, 1.62)], 12)
lathe('steel', (1.1, 0.0, 1.6), (0, 0, 1), [(0.042, 0.0), (0.042, 0.75)], 12)
box('paint', 1.07, 1.16, -0.2, 0.2, 2.33, 2.4)
for s in (-1, 1):
    lathe('blk', (1.14, s * 0.15, 2.4), (0, 1, 0), [(0.07, -0.025), (0.07, 0.025)], 12, True, True)
    box('chain', 1.205, 1.225, s * 0.15 - 0.022, s * 0.15 + 0.022, 0.72, 2.43)
    # the tilt cylinders, from the frame to the outer uprights
    p0, p1 = V((0.6, s * 0.42, 0.98)), V((1.0, s * 0.42, 1.22))
    d = (p1 - p0).normalized()
    tube('blk', p0, p0 + d * 0.3, 0.055, 10)
    tube('steel', p0 + d * 0.3, p1, 0.032, 8)
    lathe('blk', p0, (0, 1, 0), [(0.06, -0.04), (0.06, 0.04)], 8, True, True)
# the carriage: plate and bars, the backrest's frame
box('blk', 1.226, 1.26, -0.64, 0.64, 0.105, 0.715)
box('paint', 1.22, 1.33, -0.66, 0.66, 0.6, 0.72)
box('paint', 1.22, 1.33, -0.66, 0.66, 0.1, 0.2)
for y in (-0.6, -0.3, 0.0, 0.3, 0.6):
    box('paint', 1.23, 1.27, y - 0.02, y + 0.02, 0.72, 1.42)
box('paint', 1.22, 1.28, -0.64, 0.64, 1.4, 1.46)
box('paint', 1.22, 1.28, -0.64, 0.64, 1.06, 1.1)
# the forks: shank, hook over the carriage's bar, the heel, the tine down on the ground tapering to its tip
for y in (-0.34, 0.34):
    box('fork', 1.333, 1.38, y - 0.062, y + 0.062, 0.05, 0.738)
    box('fork', 1.25, 1.377, y - 0.058, y + 0.058, 0.69, 0.745)
    prism('fork', [(1.38, 0.05), (1.46, 0.05), (1.38, 0.13)], y - 0.065, y + 0.065)
    box('fork', 1.33, 2.28, y - 0.065, y + 0.065, 0.004, 0.05)
    prism('fork', [(2.28, 0.004), (2.52, 0.004), (2.52, 0.014), (2.28, 0.05)], y - 0.065, y + 0.065)
    box('fork', 1.3, 1.36, y - 0.03, y + 0.03, 0.74, 0.79)          # the locking pin

# ------------------------------------------------------------------ the materials (baked, not kept): worn paint and the rest
def socket(node, ident, out=False):
    for s in (node.outputs if out else node.inputs):
        if s.identifier == ident or s.name == ident:
            return s
    raise KeyError(ident)


def material(name, base, wear=(0.18, 0.16, 0.14), edge=0.6, rust=0.25, dirt=0.5, dust=0.5, bump=0.25, kind=None, var=0.12):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    N, L = nt.nodes, nt.links
    for n in list(N):
        N.remove(n)
    out = N.new('ShaderNodeOutputMaterial')
    bs = N.new('ShaderNodeBsdfPrincipled')
    L.new(bs.outputs['BSDF'], out.inputs['Surface'])
    geo = N.new('ShaderNodeNewGeometry')
    tc = N.new('ShaderNodeTexCoord')

    def noise(scale, detail=6.0, rough=0.6, vec=None, dist=0.0):
        n = N.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        if 'Distortion' in n.inputs:
            n.inputs['Distortion'].default_value = dist
        L.new(vec if vec is not None else tc.outputs['Object'], n.inputs['Vector'])
        return n

    def ramp(src, a, b, lo=0.0, hi=1.0):
        r = N.new('ShaderNodeMapRange')
        r.clamp = True
        L.new(src, r.inputs['Value'])
        r.inputs['From Min'].default_value = a
        r.inputs['From Max'].default_value = b
        r.inputs['To Min'].default_value = lo
        r.inputs['To Max'].default_value = hi
        return r.outputs['Result']

    def mix(fac, a, b):
        mx = N.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        if isinstance(fac, float):
            socket(mx, 'Factor_Float').default_value = fac
        else:
            L.new(fac, socket(mx, 'Factor_Float'))
        for ident, v in (('A_Color', a), ('B_Color', b)):
            if isinstance(v, tuple):
                socket(mx, ident).default_value = (*v, 1.0)
            else:
                L.new(v, socket(mx, ident))
        return socket(mx, 'Result_Color', True)

    def mul(a, b):
        mt = N.new('ShaderNodeMath')
        mt.operation = 'MULTIPLY'
        mt.use_clamp = True
        for i, v in enumerate((a, b)):
            if isinstance(v, float):
                mt.inputs[i].default_value = v
            else:
                L.new(v, mt.inputs[i])
        return mt.outputs[0]

    def add(a, b):
        mt = N.new('ShaderNodeMath')
        mt.operation = 'ADD'
        mt.use_clamp = True
        for i, v in enumerate((a, b)):
            if isinstance(v, float):
                mt.inputs[i].default_value = v
            else:
                L.new(v, mt.inputs[i])
        return mt.outputs[0]

    # the paint's own tone, mottled
    n1 = noise(3.0, 4.0)
    col = mix(ramp(n1.outputs['Fac'], 0.3, 0.7), tuple(c * (1 - var) for c in base), tuple(min(1, c * (1 + var * 0.6)) for c in base))
    # fine scuffs and scratches (a noise drawn out along x, and along z)
    sx = N.new('ShaderNodeMapping')
    L.new(tc.outputs['Object'], sx.inputs['Vector'])
    sx.inputs['Scale'].default_value = (1.0, 22.0, 22.0)
    scr = noise(14.0, 3.0, 0.5, sx.outputs['Vector'])
    scr_m = ramp(scr.outputs['Fac'], 0.66, 0.72)
    # the edges chipped (convex: the occlusion seen from inside), the hollows dark
    aoi = N.new('ShaderNodeAmbientOcclusion')
    aoi.inside = True
    aoi.samples = 16
    aoi.inputs['Distance'].default_value = 0.03
    edge_m = ramp(aoi.outputs['AO'], 0.9, 0.55)
    chip = noise(40.0, 2.0)
    edge_m = mul(edge_m, ramp(chip.outputs['Fac'], 0.35, 0.6))
    wear_m = add(mul(edge_m, edge), mul(scr_m, edge * 0.8))
    col = mix(wear_m, col, wear)
    # rust where water stood: blotches, more low down, streaks run down from them
    rn = noise(2.2, 8.0, 0.65)
    st = N.new('ShaderNodeMapping')
    L.new(tc.outputs['Object'], st.inputs['Vector'])
    st.inputs['Scale'].default_value = (9.0, 9.0, 0.7)
    streak = noise(3.0, 5.0, 0.6, st.outputs['Vector'])
    sz = N.new('ShaderNodeSeparateXYZ')
    L.new(tc.outputs['Object'], sz.inputs['Vector'])
    low = ramp(sz.outputs['Z'], 0.9, 0.1)
    rust_m = ramp(add(add(mul(rn.outputs['Fac'], 1.0), mul(low, 0.18)), mul(streak.outputs['Fac'], 0.25)), 0.86 - rust * 0.35, 0.92 - rust * 0.35)
    rust_m = add(rust_m, mul(edge_m, rust * 0.6))
    rust_c = mix(ramp(noise(25.0, 4.0).outputs['Fac'], 0.3, 0.7), (0.11, 0.045, 0.018), (0.26, 0.11, 0.04))
    col = mix(mul(rust_m, min(1.0, rust * 2.2)), col, rust_c)
    # grime in the hollows, the yard's dust up the lower parts
    aoo = N.new('ShaderNodeAmbientOcclusion')
    aoo.samples = 16
    aoo.inputs['Distance'].default_value = 0.25
    grime = mul(ramp(aoo.outputs['AO'], 0.85, 0.3), dirt)
    col = mix(grime, col, (0.06, 0.05, 0.04))
    dust_m = mul(mul(ramp(sz.outputs['Z'], 0.7, 0.0), ramp(noise(6.0, 5.0).outputs['Fac'], 0.35, 0.65)), dust)
    up = N.new('ShaderNodeSeparateXYZ')
    L.new(geo.outputs['Normal'], up.inputs['Vector'])
    dust_m = add(dust_m, mul(ramp(up.outputs['Z'], 0.6, 0.95), dust * 0.45))        # (and settled on what faces up)
    col = mix(dust_m, col, (0.42, 0.37, 0.3))
    # the bumps: dents in broad noise, chips and rust scale, kind-specific patterns
    h = add(mul(noise(1.5, 3.0).outputs['Fac'], 0.3), mul(rust_m, 0.5))
    h = add(h, mul(edge_m, -0.3))
    h = add(h, mul(noise(90.0, 3.0).outputs['Fac'], 0.15))
    if kind == 'plate':                                     # diamond checker plate
        mp = N.new('ShaderNodeMapping')
        L.new(tc.outputs['Object'], mp.inputs['Vector'])
        mp.inputs['Rotation'].default_value = (0, 0, math.radians(45))
        mp.inputs['Scale'].default_value = (30.0, 30.0, 30.0)
        sep = N.new('ShaderNodeSeparateXYZ')
        L.new(mp.outputs['Vector'], sep.inputs['Vector'])
        fr = [N.new('ShaderNodeMath') for _ in range(4)]
        for f_, src in zip(fr[:2], ('X', 'Y')):
            f_.operation = 'PINGPONG'
            L.new(sep.outputs[src], f_.inputs[0])
            f_.inputs[1].default_value = 0.5
        fr[2].operation = 'MULTIPLY'
        L.new(fr[0].outputs[0], fr[2].inputs[0])
        L.new(fr[1].outputs[0], fr[2].inputs[1])
        h = add(h, ramp(fr[2].outputs[0], 0.12, 0.2, 0.0, 1.5))
    if kind == 'glass':
        gz = N.new('ShaderNodeSeparateXYZ')
        L.new(tc.outputs['Object'], gz.inputs['Vector'])
        mpg = N.new('ShaderNodeMapping')
        L.new(tc.outputs['Object'], mpg.inputs['Vector'])
        mpg.inputs['Rotation'].default_value = (0, math.radians(35), math.radians(20))
        wv = N.new('ShaderNodeTexWave')
        wv.inputs['Scale'].default_value = 1.3
        wv.inputs['Distortion'].default_value = 1.5
        L.new(mpg.outputs['Vector'], wv.inputs['Vector'])
        smudge = add(mul(ramp(noise(3.5, 6.0, 0.65).outputs['Fac'], 0.5, 0.75), 0.45), mul(ramp(wv.outputs['Fac'], 0.8, 0.95), 0.15))
        col = mix(smudge, col, (0.34, 0.31, 0.26))
    if kind == 'chain':                                     # the links along the chain
        wv = N.new('ShaderNodeTexWave')
        wv.wave_type = 'BANDS'
        wv.bands_direction = 'Z'
        wv.inputs['Scale'].default_value = 14.0
        L.new(tc.outputs['Object'], wv.inputs['Vector'])
        h = add(h, mul(wv.outputs['Fac'], 1.5))
    bp = N.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = bump
    bp.inputs['Distance'].default_value = 0.01
    L.new(h, bp.inputs['Height'])
    L.new(bp.outputs['Normal'], bs.inputs['Normal'])
    L.new(col, bs.inputs['Base Color'])
    img = N.new('ShaderNodeTexImage')
    N.active = img
    return m, img


MATS = {
    'paint': dict(base=(0.62, 0.42, 0.03), wear=(0.16, 0.14, 0.12), edge=0.75, rust=0.32, dirt=0.55, dust=0.55, bump=0.3),
    'cw':    dict(base=(0.58, 0.39, 0.03), wear=(0.15, 0.13, 0.11), edge=0.9, rust=0.5, dirt=0.6, dust=0.7, bump=0.45),
    'blk':   dict(base=(0.035, 0.034, 0.032), wear=(0.2, 0.19, 0.18), edge=0.5, rust=0.45, dirt=0.4, dust=0.6, bump=0.3, var=0.3),
    'fork':  dict(base=(0.03, 0.03, 0.03), wear=(0.32, 0.3, 0.28), edge=1.0, rust=0.6, dirt=0.3, dust=0.5, bump=0.5, var=0.3),
    'steel': dict(base=(0.5, 0.5, 0.48), wear=(0.3, 0.28, 0.26), edge=0.2, rust=0.15, dirt=0.4, dust=0.25, bump=0.1, var=0.15),
    'rubber': dict(base=(0.028, 0.027, 0.026), wear=(0.06, 0.06, 0.06), edge=0.6, rust=0.0, dirt=0.2, dust=0.9, bump=0.4, var=0.25),
    'rim':   dict(base=(0.55, 0.14, 0.03), wear=(0.12, 0.1, 0.09), edge=0.8, rust=0.55, dirt=0.6, dust=0.6, bump=0.35),
    'glass': dict(base=(0.15, 0.165, 0.175), wear=(0.15, 0.165, 0.175), edge=0.0, rust=0.0, dirt=0.35, dust=0.3, bump=0.0, var=0.04, kind='glass'),
    'vinyl': dict(base=(0.03, 0.028, 0.026), wear=(0.12, 0.1, 0.08), edge=0.9, rust=0.0, dirt=0.4, dust=0.4, bump=0.5, var=0.3),
    'plate': dict(base=(0.09, 0.09, 0.085), wear=(0.3, 0.29, 0.27), edge=0.6, rust=0.35, dirt=0.6, dust=0.6, bump=0.6, kind='plate'),
    'chain': dict(base=(0.06, 0.055, 0.05), wear=(0.3, 0.28, 0.26), edge=0.6, rust=0.4, dirt=0.6, dust=0.2, bump=0.8, kind='chain'),
    'lamp':  dict(base=(0.65, 0.63, 0.55), wear=(0.4, 0.4, 0.38), edge=0.1, rust=0.0, dirt=0.4, dust=0.6, bump=0.05),
    'amber': dict(base=(0.7, 0.32, 0.02), wear=(0.4, 0.2, 0.05), edge=0.1, rust=0.0, dirt=0.4, dust=0.6, bump=0.05),
    'red':   dict(base=(0.45, 0.02, 0.015), wear=(0.2, 0.05, 0.03), edge=0.1, rust=0.0, dirt=0.4, dust=0.6, bump=0.05),
}

# ------------------------------------------------------------------ one mesh: the bevels on the hard parts, the UVs, then the bakes
obs = []
imgs = {}
for k, bm in BMS.items():
    me = bpy.data.meshes.new(k)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(k, me)
    bpy.context.scene.collection.objects.link(ob)
    m, img = material(k, **MATS[k])
    me.materials.append(m)
    imgs[k] = img
    if k in ('paint', 'cw', 'blk', 'fork', 'plate', 'vinyl', 'red'):
        bv = ob.modifiers.new('bevel', 'BEVEL')
        bv.width = {'vinyl': 0.03, 'cw': 0.025, 'paint': 0.016}.get(k, 0.012)
        bv.segments = 2 if k in ('vinyl', 'cw', 'paint') else 1
        bv.limit_method = 'ANGLE'
        bv.angle_limit = math.radians(50)
    obs.append(ob)
bpy.ops.object.select_all(action='DESELECT')
for ob in obs:
    ob.select_set(True)
bpy.context.view_layer.objects.active = obs[0]
for ob in obs:
    bpy.context.view_layer.objects.active = ob
    for md in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)


def unwrap(ob, v0, v1):
    """Smart-projected and packed, then squeezed into the band v0..v1 of the map."""
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(55), island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=0.006, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    for d in ob.data.uv_layers.active.data:
        d.uv = (d.uv.x, v0 + (v1 - v0) * d.uv.y)


gob = next(o for o in obs if o.name == 'glass')
body = [o for o in obs if o is not gob]
bpy.ops.object.select_all(action='DESELECT')
for ob in body:
    ob.select_set(True)
bpy.context.view_layer.objects.active = body[0]
bpy.ops.object.join()
bob = bpy.context.view_layer.objects.active
unwrap(bob, 0.0, GV - 0.004)
unwrap(gob, GV + 0.004, 1.0)
bpy.ops.object.select_all(action='DESELECT')
bob.select_set(True)
gob.select_set(True)
bpy.context.view_layer.objects.active = bob
bpy.ops.object.join()
fl = bpy.context.view_layer.objects.active
fl.name = 'forklift'
fl['glass_v'] = GV                     # (props13.py: the strip of the map above it is glass)
me = fl.data
me.shade_smooth()
me.set_sharp_from_angle(angle=math.radians(40))
tris = sum(len(p.vertices) - 2 for p in me.polygons)
print('FORKLIFT tris', tris, 'materials', len(me.materials))

sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.render.bake.margin = 8
sc.render.bake.use_clear = True


def bake(kind, data, samples, **kw):
    im = bpy.data.images.new('bake_' + kind, RES, RES, alpha=False, float_buffer=False, is_data=data)
    if data:
        im.colorspace_settings.name = 'Non-Color'
    for k, node in imgs.items():
        node.image = im
        node.id_data.nodes.active = node
    sc.cycles.samples = samples
    bpy.ops.object.bake(type=kind, **kw)
    a = np.empty(RES * RES * 4, np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(RES, RES, 4)[..., :3]


import time
t0 = time.time()
diff = bake('DIFFUSE', False, 48, pass_filter={'COLOR'})
print('BAKED colour', round(time.time() - t0, 1), 's')
ao = bake('AO', True, 24)
print('BAKED occlusion', round(time.time() - t0, 1), 's')
nor = bake('NORMAL', True, 4, normal_space='TANGENT')
print('BAKED normal', round(time.time() - t0, 1), 's')
def soft(a, k=1):
    """A small box blur (the bakes' sampling grain out; the islands' margins keep their edges from bleeding)."""
    out = a.copy()
    for _ in range(k):
        out = (out + np.roll(out, 1, 0) + np.roll(out, -1, 0) + np.roll(out, 1, 1) + np.roll(out, -1, 1)) / 5.0
    return out


gr = int(GV * RES)                     # (the glass's rows: no occlusion darkening, its see-through comes from its colour)
diff = soft(diff, 1)
diff[:gr] *= (0.42 + 0.58 * soft(ao, 2)[:gr, :, :1])


def save(name, a, data):
    im = bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=False, is_data=data)
    if data:
        im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.concatenate([np.clip(a, 0, 1), np.ones(a.shape[:2] + (1,), np.float32)], -1).astype(np.float32).ravel())
    im.file_format = 'PNG'
    im.save(filepath=os.path.join(OUT, 'textures', name + '.png'))


save('forklift_diff_2k', diff, False)
save('forklift_nor_gl_2k', nor, True)
save('forklift_rough_2k', np.full((64, 64, 3), 0.62, np.float32), True)     # (the game takes one roughness and one metalness a prop)
save('forklift_metal_2k', np.full((64, 64, 3), 0.12, np.float32), True)
for im in list(bpy.data.images):
    if im.name.startswith('bake_'):
        bpy.data.images.remove(im)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'forklift.blend'))
print('DONE', OUT, 'tris', tris)
