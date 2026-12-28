# El Capitolio (Havana) for Isla Roja, built in Blender from code.
#   Run inside Blender (the MCP's execute_blender_code, or `blender --background --python build_capitolio.py`).
#   Real-world metres, Blender axes: X along the main front (the long axis), -Y out of the front, Z up. The game scales it (0.75).
#   One mesh per material (stone, trim, dark, dome, roof, bronze, lead, glass, flag) in the collection "Capitolio".
#   CAP_DETAIL (a global set before exec, or the environment variable): 1 the full model, 0 the light one the game draws far away
#   (no flutes, dentils, balusters, rustication grooves or volutes; fewer segments).
# Proportions from photographs: 207 m long, the dome's lantern at ~92 m, the wings ending in round hemicycles under low tiled roofs,
# a deep colonnade along each wing, the central block with its colonnaded portico between two plain piers, the grand staircase
# between its plain cheeks, the drum ringed by columns, a second drum with arched windows, the ribbed dome and its lantern,
# the flag on its pole beside the dome.
import bpy, bmesh, math, os
from mathutils import Matrix, Vector

D = int(globals().get('CAP_DETAIL', os.environ.get('CAP_DETAIL', 1)))
SEG = lambda n: n if D else max(6, n // 2)      # round things: fewer sides in the light model

MATS = {  # name: base colour (the game sets its own materials by these names; these are for the Blender preview)
    'stone': (0.86, 0.83, 0.75), 'trim': (0.93, 0.91, 0.86), 'dark': (0.07, 0.075, 0.08), 'dome': (0.64, 0.70, 0.64),
    'roof': (0.72, 0.36, 0.20), 'bronze': (0.19, 0.24, 0.20), 'lead': (0.55, 0.55, 0.53), 'glass': (0.16, 0.20, 0.24),
    'flag': (0.8, 0.2, 0.2),
}
B = {k: bmesh.new() for k in MATS}


def _add(mat, bm_src, smooth=False):
    """Append a temporary bmesh into the material's bmesh."""
    dst = B[mat]
    vmap = [dst.verts.new(v.co) for v in bm_src.verts]
    for f in bm_src.faces:
        try:
            nf = dst.faces.new([vmap[v.index] for v in f.verts])
            nf.smooth = smooth
        except ValueError:
            pass
    bm_src.free()


def box(mat, x0, x1, y0, y1, z0, z1, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    m = Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) @ Matrix.Diagonal((abs(x1 - x0), abs(y1 - y0), abs(z1 - z0), 1))
    if rot is not None: m = rot @ m
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    bm.verts.index_update(); _add(mat, bm)


def quad(mat, *pts):
    """One face, its corners anticlockwise as seen from its front."""
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(p) for p in pts])
    bm.verts.index_update(); _add(mat, bm)


def cyl(mat, x, y, z0, z1, r0, r1=None, seg=12, caps=True, rot=None, smooth=True):
    r1 = r0 if r1 is None else r1
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=SEG(seg), radius1=r0, radius2=r1, depth=z1 - z0)
    m = Matrix.Translation((x, y, (z0 + z1) / 2))
    if rot is not None: m = rot @ m
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    bm.verts.index_update(); _add(mat, bm, smooth)


def ball(mat, x, y, z, rx, ry=None, rz=None, seg=10, rot=None):
    """An ellipsoid (smooth)."""
    ry = rx if ry is None else ry; rz = rx if rz is None else rz
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=SEG(seg), v_segments=max(4, SEG(seg) // 2 + 1), radius=1.0)
    m = Matrix.Translation((x, y, z)) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((rx, ry, rz, 1))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    bm.verts.index_update(); _add(mat, bm, True)


def limb(mat, p0, p1, r0, r1, seg=8):
    """A tapered round piece from p0 to p1 with a ball at each end (arms, legs, drapery folds)."""
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0; L = d.length
    if L < 1e-4: return
    q = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, cap_tris=False, segments=SEG(seg), radius1=r0, radius2=r1, depth=L)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((p0 + p1) / 2) @ q, verts=bm.verts)
    bm.verts.index_update(); _add(mat, bm, True)
    ball(mat, *p0, r0, seg=seg); ball(mat, *p1, r1, seg=seg)


def lathe(mat, prof, seg, cx=0, cy=0, a0=0.0, a1=2 * math.pi, smooth=True, matfn=None, scale=None):
    """A surface of revolution about the vertical through (cx, cy): prof = [(r, z), ...] bottom to top; from angle a0 to a1.
    matfn(i) may pick another material for the i-th segment. scale(i, a) may push a segment's radius out (raised ribs)."""
    seg = SEG(seg)
    full = abs(a1 - a0 - 2 * math.pi) < 1e-6
    n = seg if full else seg + 1
    rings = [[(cx + r * math.cos(a0 + (a1 - a0) * i / seg), cy + r * math.sin(a0 + (a1 - a0) * i / seg), z) for i in range(n)] for r, z in prof]
    groups = {}
    for j in range(len(prof) - 1):
        for i in range(seg):
            i2 = (i + 1) % n
            q = [rings[j][i], rings[j][i2], rings[j + 1][i2], rings[j + 1][i]]
            groups.setdefault(matfn(i) if matfn else mat, []).append(q)
    for mm, quads in groups.items():
        bm = bmesh.new(); cache = {}
        def V(p):
            k = (round(p[0], 4), round(p[1], 4), round(p[2], 4))
            if k not in cache: cache[k] = bm.verts.new(p)
            return cache[k]
        for q in quads:
            uniq = []
            for v in (V(p) for p in q):
                if v not in uniq: uniq.append(v)
            if len(uniq) < 3: continue
            try: bm.faces.new(uniq)
            except ValueError: continue
        bm.verts.index_update(); _add(mm, bm, smooth)


def prism(mat, pts2, y0, y1, rot=None):
    """A flat shape (points (u, z) in the XZ plane, counter-clockwise) given thickness from y0 to y1: pediments, keystones."""
    bm = bmesh.new()
    a = [bm.verts.new((u, y0, z)) for u, z in pts2]; b = [bm.verts.new((u, y1, z)) for u, z in pts2]
    n = len(pts2)
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(n): bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if rot is not None: bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
    bm.verts.index_update(); _add(mat, bm)


def shaft(mat, x, y, z0, z1, r0, r1, flutes=20):
    """A column's shaft: fluted (concave channels between fillets) in the full model, plain in the light one."""
    if not D:
        cyl(mat, x, y, z0, z1, r0, r1, 8, caps=False); return
    n = flutes * 4
    bm = bmesh.new(); rings = []
    for z, r in ((z0, r0), (z0 + (z1 - z0) * 0.04, r0), (z1 - (z1 - z0) * 0.04, r1), (z1, r1)):
        ring = []
        for i in range(n):
            a = 2 * math.pi * i / n
            k = i % 4   # fillet, edge, channel bottom, edge
            rr = r * (1.0 if k in (0, 1) else 0.93 if k == 2 else 0.955)
            if z in (z0, z1): rr = r   # the channels die out at the ends
            ring.append(bm.verts.new((x + rr * math.cos(a), y + rr * math.sin(a), z)))
        rings.append(ring)
    for j in range(len(rings) - 1):
        for i in range(n): bm.faces.new([rings[j][i], rings[j][(i + 1) % n], rings[j + 1][(i + 1) % n], rings[j + 1][i]])
    bm.verts.index_update(); _add(mat, bm, True)


def column(x, y, z0, z1, r, seg=14, mat='trim', cap='ionic', face=0.0):
    """A column: square plinth, the base's two rolls, the fluted shaft, an Ionic capital (echinus, volutes seen from the front, abacus)
    or a Corinthian bell. `face`: the direction the capital's front looks (radians about Z from -Y)."""
    h = z1 - z0
    rot = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(face, 4, 'Z') @ Matrix.Translation((-x, -y, 0))
    box(mat, x - r * 1.4, x + r * 1.4, y - r * 1.4, y + r * 1.4, z0, z0 + h * 0.03, rot)
    cyl(mat, x, y, z0 + h * 0.03, z0 + h * 0.05, r * 1.3, r * 1.25, seg)
    cyl(mat, x, y, z0 + h * 0.05, z0 + h * 0.062, r * 1.08, r * 1.08, seg)
    cyl(mat, x, y, z0 + h * 0.062, z0 + h * 0.08, r * 1.18, r * 1.05, seg)
    shaft(mat, x, y, z0 + h * 0.08, z1 - h * 0.085, r, r * 0.86)
    cyl(mat, x, y, z1 - h * 0.085, z1 - h * 0.075, r * 0.95, r * 0.95, seg)       # the astragal
    if cap == 'ionic':
        cyl(mat, x, y, z1 - h * 0.075, z1 - h * 0.045, r * 0.92, r * 1.12, seg)   # the echinus
        box(mat, x - r * 1.5, x + r * 1.5, y - r * 0.95, y + r * 0.95, z1 - h * 0.05, z1 - h * 0.028, rot)
        if D:  # the volutes: a scroll each side, its spiral facing front and back
            for e in (-1, 1):
                vr = h * 0.022
                bm = bmesh.new()
                bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=vr, radius2=vr, depth=r * 1.9)
                bmesh.ops.transform(bm, matrix=rot @ Matrix.Translation((x + e * r * 1.32, y, z1 - h * 0.052)) @ Matrix.Rotation(math.pi / 2, 4, 'X'), verts=bm.verts)
                bm.verts.index_update(); _add(mat, bm, True)
                bm = bmesh.new()   # the eye of the scroll, a little proud of its face
                bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=vr * 0.35, radius2=vr * 0.35, depth=r * 2.0)
                bmesh.ops.transform(bm, matrix=rot @ Matrix.Translation((x + e * r * 1.32, y, z1 - h * 0.052)) @ Matrix.Rotation(math.pi / 2, 4, 'X'), verts=bm.verts)
                bm.verts.index_update(); _add(mat, bm, True)
    else:  # a Corinthian bell with two rows of leaves (the drum's peristyle and the lantern)
        cyl(mat, x, y, z1 - h * 0.075, z1 - h * 0.03, r * 0.9, r * 1.2, seg)
        if D:
            for k in range(8):
                a = 2 * math.pi * k / 8
                for row, (zz, rr) in enumerate(((z1 - h * 0.07, 0.95), (z1 - h * 0.05, 1.08))):
                    aa = a + row * math.pi / 8
                    ball(mat, x + r * rr * math.cos(aa), y + r * rr * math.sin(aa), zz, r * 0.22, r * 0.22, h * 0.016, seg=6)
    box(mat, x - r * 1.35, x + r * 1.35, y - r * 1.35, y + r * 1.35, z1 - h * 0.028, z1, rot)          # the abacus


def wall_box(face, plane, m, a0, a1, z0, z1, d0, d1):
    """A box standing on a wall: face 'y-' (the wall looks -Y at y = plane), 'y+', 'x-', 'x+'; a0..a1 along the wall, d0..d1 out of it."""
    if face == 'y-': box(m, a0, a1, plane - d1, plane - d0, z0, z1)
    elif face == 'y+': box(m, a0, a1, plane + d0, plane + d1, z0, z1)
    elif face == 'x-': box(m, plane - d1, plane - d0, a0, a1, z0, z1)
    else: box(m, plane + d0, plane + d1, a0, a1, z0, z1)


def wall_rot(face, plane, u):
    """The transform taking the local frame (x along the wall, -y out of the wall, z up) to the wall `face` at u."""
    if face == 'y-': return Matrix.Translation((u, plane, 0))
    if face == 'y+': return Matrix.Translation((u, plane, 0)) @ Matrix.Rotation(math.pi, 4, 'Z')
    if face == 'x-': return Matrix.Translation((plane, u, 0)) @ Matrix.Rotation(-math.pi / 2, 4, 'Z')
    return Matrix.Translation((plane, u, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'Z')


def window(face, u, z0, w, h, plane, arch=False, frame=0.35, sill=True, mat='glass', ped=None, key=None, balcony=False):
    """A window on a flat wall. u along the wall. The glass (its frames and panes are the texture), the moulded surround, a sill,
    and over it: ped 'tri' (a triangular pediment), 'seg' (a segmental one), 'hood' (a cornice on two consoles); an arched head with
    a keystone; a balustraded balcony under the tall ones."""
    B2 = lambda m, a0, a1, z0_, z1_, d0, d1: wall_box(face, plane, m, a0, a1, z0_, z1_, d0, d1)
    R = wall_rot(face, plane, u)
    B2(mat, u - w / 2, u + w / 2, z0, z0 + h, 0.0, 0.04)
    B2('trim', u - w / 2 - frame, u - w / 2, z0, z0 + h, 0.0, 0.18)
    B2('trim', u + w / 2, u + w / 2 + frame, z0, z0 + h, 0.0, 0.18)
    if not arch: B2('trim', u - w / 2 - frame, u + w / 2 + frame, z0 + h, z0 + h + frame, 0.0, 0.18)
    if D:  # the reveal: the frame's inner step
        B2('trim', u - w / 2, u - w / 2 + 0.08, z0, z0 + h, 0.0, 0.1); B2('trim', u + w / 2 - 0.08, u + w / 2, z0, z0 + h, 0.0, 0.1)
    if sill:
        B2('trim', u - w / 2 - frame * 1.4, u + w / 2 + frame * 1.4, z0 - 0.25, z0, 0.0, 0.3)
        if D: B2('trim', u - w / 2 - frame * 0.6, u - w / 2 - frame * 0.1, z0 - 0.6, z0 - 0.25, 0.0, 0.22); B2('trim', u + w / 2 + frame * 0.1, u + w / 2 + frame * 0.6, z0 - 0.6, z0 - 0.25, 0.0, 0.22)
    top = z0 + h + (0 if arch else frame)
    if arch:  # a half-round head (glass) inside a moulded arch, a keystone at the crown
        r = w / 2
        pts = [(r * math.cos(math.pi * k / 12), r * math.sin(math.pi * k / 12)) for k in range(13)]
        prism(mat, [(px, z0 + h + pz) for px, pz in pts] + [(-r, z0 + h)], -0.04, 0.0, R @ Matrix.Translation((0, 0, 0)))
        ro = r + frame
        ring = [(ro * math.cos(math.pi * k / 12), ro * math.sin(math.pi * k / 12)) for k in range(13)] + \
               [(r * math.cos(math.pi * k / 12), r * math.sin(math.pi * k / 12)) for k in range(12, -1, -1)]
        for k in range(12):  # the moulding as quads (the ring is not convex)
            a_, b_ = ring[k], ring[k + 1]; c_, d_ = ring[25 - k - 1], ring[25 - k]
            prism('trim', [(a_[0], z0 + h + a_[1]), (b_[0], z0 + h + b_[1]), (c_[0], z0 + h + c_[1]), (d_[0], z0 + h + d_[1])], -0.18, 0.0, R)
        if D or key:
            kw, kh = r * 0.28, frame * 1.7
            prism('trim', [(-kw * 0.7, z0 + h + r - 0.05), (kw * 0.7, z0 + h + r - 0.05), (kw, z0 + h + r + kh), (-kw, z0 + h + r + kh)], -0.26, 0.0, R)
        top = z0 + h + ro
    if ped == 'tri':
        pw = w / 2 + frame + 0.35
        B2('trim', u - pw, u + pw, top, top + 0.22, 0.0, 0.34)
        prism('trim', [(-pw, top + 0.22), (pw, top + 0.22), (0, top + 0.22 + pw * 0.42)], -0.3, 0.0, R)
    elif ped == 'seg':
        pw = w / 2 + frame + 0.35
        B2('trim', u - pw, u + pw, top, top + 0.22, 0.0, 0.34)
        arc = [(pw * math.cos(math.pi * (0.15 + 0.7 * k / 10)) / math.cos(math.pi * 0.15), top + 0.22 + pw * 0.35 * (math.sin(math.pi * (0.15 + 0.7 * k / 10)) - math.sin(math.pi * 0.15)) / (1 - math.sin(math.pi * 0.15))) for k in range(11)]
        prism('trim', arc, -0.3, 0.0, R)   # the curve runs right to left over the top; its chord closes it
    elif ped == 'hood':
        pw = w / 2 + frame + 0.3
        B2('trim', u - pw, u + pw, top + 0.35, top + 0.62, 0.0, 0.42)
        if D:
            for e in (-1, 1): B2('trim', u + e * (pw - 0.12) - 0.12, u + e * (pw - 0.12) + 0.12, top - 0.2, top + 0.35, 0.0, 0.3)
            B2('stone', u - pw + 0.3, u + pw - 0.3, top, top + 0.35, 0.0, 0.08)
    if balcony and D:
        bw = w / 2 + frame + 0.5
        B2('trim', u - bw, u + bw, z0 - 0.45, z0 - 0.25, 0.0, 0.75)
        for k in range(int(bw * 2 / 0.32)):
            uu = u - bw + 0.16 + k * 0.32
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.08, radius2=0.06, depth=0.75)
            bmesh.ops.transform(bm, matrix=wall_rot(face, plane, uu) @ Matrix.Translation((0, -0.6, z0 - 0.25 + 0.375)), verts=bm.verts)
            bm.verts.index_update(); _add('trim', bm, True)
        B2('trim', u - bw, u + bw, z0 + 0.5, z0 + 0.62, 0.48, 0.75)


def balustrade(x0, x1, y0, y1, z0, h=1.1, step=0.55):
    """A balustrade: plinth, rail and the balusters (a solid parapet in the light model)."""
    along_x = abs(x1 - x0) >= abs(y1 - y0)
    if not D:
        box('trim', x0, x1, y0, y1, z0, z0 + h); return
    box('trim', x0, x1, y0, y1, z0, z0 + 0.2)
    box('trim', x0, x1, y0, y1, z0 + h - 0.18, z0 + h)
    L = abs(x1 - x0) if along_x else abs(y1 - y0)
    n = max(1, int(L / step))
    for i in range(n):
        t = (i + 0.5) / n
        px, py = (x0 + (x1 - x0) * t, (y0 + y1) / 2) if along_x else ((x0 + x1) / 2, y0 + (y1 - y0) * t)
        lathe('trim', [(0.09, z0 + 0.2), (0.13, z0 + 0.32), (0.15, z0 + 0.45), (0.08, z0 + h - 0.35), (0.1, z0 + h - 0.24), (0.11, z0 + h - 0.18)], 6, px, py)


def ring_balustrade(cx, cy, r, z0, n, h=1.1):
    lathe('trim', [(r - 0.25, z0), (r + 0.25, z0), (r + 0.25, z0 + 0.2), (r - 0.25, z0 + 0.2)], n, cx, cy, smooth=False)
    lathe('trim', [(r - 0.25, z0 + h - 0.18), (r + 0.25, z0 + h - 0.18), (r + 0.25, z0 + h), (r - 0.25, z0 + h)], n, cx, cy, smooth=False)
    if not D:
        lathe('trim', [(r - 0.12, z0 + 0.2), (r - 0.12, z0 + h - 0.18)], n, cx, cy); return
    for i in range(n * 3):
        a = 2 * math.pi * i / (n * 3)
        lathe('trim', [(0.09, z0 + 0.2), (0.13, z0 + 0.32), (0.14, z0 + 0.45), (0.07, z0 + h - 0.35), (0.1, z0 + h - 0.18)], 6, cx + r * math.cos(a), cy + r * math.sin(a))


def dentils(face, plane, a0, a1, z, size=0.22, gap=0.2, out=0.25):
    """A row of dentils under a cornice."""
    if not D: wall_box(face, plane, 'trim', a0, a1, z - size, z, 0.0, out * 0.6); return
    wall_box(face, plane, 'trim', a0, a1, z - size * 1.3, z, 0.0, 0.05)
    k = a0 + gap / 2
    while k + size < a1:
        wall_box(face, plane, 'trim', k, k + size, z - size * 1.3, z, 0.0, out); k += size + gap


def rustication(face, plane, a0, a1, z0, z1, course=0.75):
    """The basement's channelled courses: raised bands with a groove between."""
    if not D: return
    z = z0 + course
    while z < z1 - 0.2:
        wall_box(face, plane, 'stone', a0, a1, z - course + 0.06, z - 0.06, 0.0, 0.07); z += course


# ================================================================ the plan (real metres)
WX0, WX1 = 27.0, 80.0       # each wing from the central block out to the hemicycle
WD = 50.0                   # the wings' depth (front y = 0, back y = WD)
BASE = 8.0                  # the rusticated basement: the main floor (piano nobile) is at 8 m
WCOR = 25.0                 # the wings' cornice
CX0 = 27.0                  # the central block's half-width
CY0, CY1 = -9.0, 72.0       # the central block from the portico's front to its back
CCOR = 30.0                 # the central block's cornice; the attic above it
HEMI_R = 25.0               # the hemicycles at the wings' ends
DOME = (0.0, 33.0)          # the dome's axis (x, y)

# ---- the terrace the whole building stands on
box('stone', -WX1 - HEMI_R - 4, WX1 + HEMI_R + 4, -4, WD + 4, -1.5, 0.6)
box('trim', -WX1 - HEMI_R - 4.3, WX1 + HEMI_R + 4.3, -4.3, WD + 4.3, 0.6, 0.9)
box('stone', -CX0 - 4, CX0 + 4, WD, CY1 + 4, -1.5, 0.9)

for sgn in (-1, 1):
    X = lambda a: sgn * a
    xa, xb = sorted((X(WX0), X(WX1)))
    # -- the wing's mass: rusticated basement, the body, the cornice with its dentils, the balustrade along the roof
    box('stone', xa, xb, 0, WD, 0.9, BASE)
    rustication('y-', 0.0, xa, xb, 0.9, BASE - 0.5); rustication('y+', WD, xa, xb, 0.9, BASE - 0.5)
    box('trim', xa, xb, -0.35, WD + 0.35, BASE - 0.5, BASE)          # the string course over the basement
    box('trim', xa, xb, -0.45, WD + 0.45, BASE - 0.15, BASE + 0.05)
    box('stone', xa, xb, 3.5, WD, BASE, WCOR)                        # the wall behind the colonnade
    box('trim', xa, xb, -0.6, WD + 0.6, WCOR, WCOR + 0.6)            # the cornice: fascia, corona, cymatium
    box('trim', xa, xb, -1.0, WD + 1.0, WCOR + 0.6, WCOR + 1.1)
    box('trim', xa, xb, -0.85, WD + 0.85, WCOR + 1.1, WCOR + 1.5)
    dentils('y-', -0.6, xa, xb, WCOR + 0.6); dentils('y+', WD + 0.6, xa, xb, WCOR + 0.6)
    box('lead', xa, xb, 0.5, WD - 0.5, WCOR + 1.5, WCOR + 2.0)       # the flat roof
    # the clerestory over the wing's halls: its glazed sides, a low hipped lead roof
    box('lead', xa + 2, xb - 2, 10, WD - 10, WCOR + 2.0, WCOR + 3.0)
    box('glass', xa + 2.3, xb - 2.3, 10.3, WD - 10.3, WCOR + 3.0, WCOR + 5.2)
    if D:
        k = xa + 3.5
        while k < xb - 3:
            box('lead', k - 0.15, k + 0.15, 10.1, WD - 10.1, WCOR + 3.0, WCOR + 5.2); k += 3.0
    prism('lead', [(-(xb - xa) / 2 + 1.6, WCOR + 5.2), ((xb - xa) / 2 - 1.6, WCOR + 5.2), ((xb - xa) / 2 - 6, WCOR + 7.3), (-(xb - xa) / 2 + 6, WCOR + 7.3)],
          10.0 - 0.3, WD - 10 + 0.3, Matrix.Translation(((xa + xb) / 2, 0, 0)))
    balustrade(xa, xb, -0.5, 0.1, WCOR + 1.5)
    balustrade(xa, xb, WD - 0.1, WD + 0.5, WCOR + 1.5)
    # -- the end pavilions of the colonnade: solid, with pilasters, a balconied window under a pediment
    for p0, p1 in ((WX0, WX0 + 7.0), (WX1 - 9.0, WX1)):
        pa, pb = sorted((X(p0), X(p1)))
        box('stone', pa, pb, 0.0, 3.5, BASE, WCOR)
        for px in (pa + 0.6, pb - 0.6):
            box('trim', px - 0.6, px + 0.6, -0.3, 0.0, BASE, WCOR - 0.6)
            box('trim', px - 0.75, px + 0.75, -0.45, 0.0, WCOR - 1.2, WCOR - 0.6)
            box('trim', px - 0.75, px + 0.75, -0.45, 0.0, BASE, BASE + 0.4)
        window('y-', (pa + pb) / 2, BASE + 2.2, 2.4, 5.4, 0.0, ped='tri', balcony=True)
        window('y-', (pa + pb) / 2, BASE + 11.2, 2.0, 3.2, 0.0, ped='hood')
    # -- the colonnade: columns two storeys tall in front of the recessed wall, its entablature on top
    c0, c1 = WX0 + 7.0, WX1 - 9.0
    n = 11
    for i in range(n):
        u = c0 + (c1 - c0) * (i + 0.5) / n
        column(X(u), 1.4, BASE, WCOR - 2.6, 0.72)
        box('trim', X(u) - 0.5, X(u) + 0.5, 3.3, 3.5, BASE, WCOR - 2.6)     # the pilaster answering it on the wall
        if i < n - 1:  # the bays' windows on the wall behind (one tall one and one above it)
            um = c0 + (c1 - c0) * (i + 1) / n
            window('y-', X(um), BASE + 1.6, 1.9, 6.6, 3.5, ped='seg' if i % 2 else 'tri')
            window('y-', X(um), BASE + 11.0, 1.6, 2.8, 3.5)
    ea, eb = sorted((X(c0), X(c1)))
    box('trim', ea, eb, 0.1, 3.5, WCOR - 2.6, WCOR - 1.9)            # architrave
    box('stone', ea, eb, 0.25, 3.5, WCOR - 1.9, WCOR - 0.5)          # frieze
    box('trim', ea, eb, 0.0, 3.5, WCOR - 0.5, WCOR)
    if D:  # the colonnade's ceiling: coffers between the beams
        box('stone', ea, eb, 0.3, 3.4, WCOR - 2.75, WCOR - 2.6)
        for i in range(n): u = c0 + (c1 - c0) * (i + 0.5) / n; box('trim', X(u) - 0.35, X(u) + 0.35, 0.4, 3.4, WCOR - 3.0, WCOR - 2.75)
    # -- the basement's windows (arched, with grilles) along the front and the back
    for i in range(20):
        u = WX0 + 1.5 + (WX1 - WX0 - 3) * (i + 0.5) / 20
        window('y-', X(u), 2.2, 1.25, 2.6, 0.0, arch=True, frame=0.22, sill=False)
        window('y+', X(u), 2.2, 1.25, 2.6, WD, arch=True, frame=0.22, sill=False)
    # -- the back: two rows of windows under the cornice, pilasters between
    for i in range(16):
        u = WX0 + 1 + (WX1 - WX0 - 2) * (i + 0.5) / 16
        window('y+', X(u), BASE + 1.8, 1.6, 4.6, WD, ped='hood')
        window('y+', X(u), BASE + 10.6, 1.5, 3.0, WD)
        box('trim', X(u) - 0.4 + sgn * 1.1, X(u) + 0.4 + sgn * 1.1, WD, WD + 0.25, BASE, WCOR - 0.3) if i < 15 else None

    # -- the hemicycle at the end: a half drum out past the wing, windows between engaged columns, a low tiled roof
    hx = X(WX1)
    a0, a1 = (-math.pi / 2, math.pi / 2) if sgn > 0 else (math.pi / 2, 3 * math.pi / 2)
    hy = WD / 2
    lathe('stone', [(HEMI_R, 0.9), (HEMI_R, BASE)], 48, hx, hy, a0, a1, smooth=True)
    if D:
        zz = 0.9 + 0.75
        while zz < BASE - 0.6:
            lathe('stone', [(HEMI_R, zz - 0.69), (HEMI_R + 0.07, zz - 0.69), (HEMI_R + 0.07, zz - 0.06), (HEMI_R, zz - 0.06)], 48, hx, hy, a0, a1, smooth=False); zz += 0.75
    lathe('trim', [(HEMI_R, BASE - 0.5), (HEMI_R + 0.35, BASE - 0.5), (HEMI_R + 0.35, BASE), (HEMI_R - 0.2, BASE)], 48, hx, hy, a0, a1)
    lathe('stone', [(HEMI_R - 0.2, BASE), (HEMI_R - 0.2, WCOR)], 48, hx, hy, a0, a1, smooth=True)
    lathe('trim', [(HEMI_R - 0.2, WCOR), (HEMI_R + 0.5, WCOR), (HEMI_R + 0.5, WCOR + 0.6), (HEMI_R + 0.9, WCOR + 0.6), (HEMI_R + 0.9, WCOR + 1.1),
                   (HEMI_R + 0.75, WCOR + 1.1), (HEMI_R + 0.75, WCOR + 1.5), (HEMI_R - 1.0, WCOR + 1.5)], 48, hx, hy, a0, a1)
    lathe('roof', [(HEMI_R - 0.6, WCOR + 1.5), (HEMI_R * 0.55, WCOR + 6.0), (0.0, WCOR + 8.2)], 48, hx, hy, a0, a1, smooth=False)
    if D:  # the tiles' rolls running down the roof
        for k in range(36):
            t = a0 + (a1 - a0) * (k + 0.5) / 36
            limb('roof', (hx + (HEMI_R - 0.6) * math.cos(t), hy + (HEMI_R - 0.6) * math.sin(t), WCOR + 1.6),
                 (hx + 2.0 * math.cos(t), hy + 2.0 * math.sin(t), WCOR + 8.0), 0.12, 0.08, seg=5)
    for k in range(13):
        t = a0 + (a1 - a0) * (k + 0.5) / 13
        cx_, cy_ = hx + HEMI_R * math.cos(t), hy + HEMI_R * math.sin(t)
        rot = Matrix.Translation((cx_, cy_, 0)) @ Matrix.Rotation(t, 4, 'Z')
        for (z0, h, w) in ((BASE + 1.8, 4.8, 1.7), (BASE + 10.4, 3.0, 1.5), (2.2, 2.6, 1.25)):
            box('glass', -0.05, 0.08, -w / 2, w / 2, z0, z0 + h, rot)
            box('trim', -0.05, 0.22, -w / 2 - 0.3, -w / 2, z0, z0 + h, rot); box('trim', -0.05, 0.22, w / 2, w / 2 + 0.3, z0, z0 + h, rot)
            box('trim', -0.05, 0.26, -w / 2 - 0.35, w / 2 + 0.35, z0 + h, z0 + h + 0.35, rot)
            box('trim', -0.05, 0.3, -w / 2 - 0.4, w / 2 + 0.4, z0 - 0.25, z0, rot)
            if D and z0 == BASE + 1.8:  # a hood over the tall windows
                box('trim', -0.05, 0.45, -w / 2 - 0.55, w / 2 + 0.55, z0 + h + 0.55, z0 + h + 0.8, rot)
        if k < 12:  # an engaged column between the bays
            tp = t + (a1 - a0) / 26
            column(hx + (HEMI_R + 0.25) * math.cos(tp), hy + (HEMI_R + 0.25) * math.sin(tp), BASE, WCOR - 0.1, 0.55, seg=12, face=tp - math.pi / 2 + math.pi)

# ---- the central block: the two plain piers either side of the portico, the attic with the name, the deep body behind
box('stone', -CX0, CX0, 0.0, CY1, 0.9, CCOR)
rustication('y+', CY1, -CX0, CX0, 0.9, BASE - 0.5)
for sgn in (-1, 1):
    pa, pb = sorted((sgn * 15.5, sgn * CX0))
    box('stone', pa, pb, CY0, 0.0, 0.9, CCOR)                       # the piers
    rustication('y-', CY0, pa, pb, 0.9, BASE - 0.6)
    box('trim', pa - 0.2, pb + 0.2, CY0 - 0.3, 0.0, BASE - 0.6, BASE)
    for px in (pa + 0.7, pb - 0.7):
        box('trim', px - 0.7, px + 0.7, CY0 - 0.35, CY0, BASE, CCOR - 3.2)
        box('trim', px - 0.85, px + 0.85, CY0 - 0.5, CY0, CCOR - 4.2, CCOR - 3.2)
    window('y-', (pa + pb) / 2, BASE + 3.0, 2.4, 6.4, CY0, ped='tri', balcony=True)
    window('y-', (pa + pb) / 2, BASE + 13.6, 2.0, 3.0, CY0, ped='hood')
    window('y-', (pa + pb) / 2, 2.4, 1.6, 3.0, CY0, arch=True, sill=False)
    rustication('x+' if sgn > 0 else 'x-', sgn * CX0, WD, CY1, 0.9, BASE - 0.5)
    # the sides of the central block, standing above the wings
    for k in range(6):
        u = 3 + k * 4.0
        window('x+' if sgn > 0 else 'x-', u, WCOR + 2.6, 1.4, 1.5, sgn * CX0, frame=0.25, sill=False)
    for k in range(4):
        u = WD + 3 + k * 5.0
        window('x+' if sgn > 0 else 'x-', u, BASE + 2.0, 1.8, 5.0, sgn * CX0, ped='hood')
        window('x+' if sgn > 0 else 'x-', u, BASE + 10.6, 1.6, 3.0, sgn * CX0)
        window('x+' if sgn > 0 else 'x-', u, 2.2, 1.3, 2.6, sgn * CX0, arch=True, sill=False)
# the portico: the stair's top landing at the main floor, two rows of columns, the doors behind them, the coffered ceiling, the entablature
box('stone', -15.5, 15.5, CY0, 0.0, 0.9, BASE)
box('trim', -15.5, 15.5, CY0 - 0.3, 0.0, BASE - 0.25, BASE)
for i in range(8):
    u = -13.5 + 27.0 * i / 7
    column(u, CY0 + 1.5, BASE, CCOR - 4.2, 0.85)
    column(u, CY0 + 5.2, BASE, CCOR - 4.2, 0.85)
for u in (-8.0, 0.0, 8.0):  # the three bronze doors, panelled, under a cornice and a window
    box('bronze', u - 1.8, u + 1.8, -0.15, 0.0, BASE, BASE + 7.5)
    if D:
        for r_ in range(4):
            for c_ in (-1, 1):
                box('bronze', u + c_ * 0.85 - 0.6, u + c_ * 0.85 + 0.6, -0.25, -0.15, BASE + 0.5 + r_ * 1.75, BASE + 1.95 + r_ * 1.75)
    box('trim', u - 2.3, u - 1.8, -0.3, 0.0, BASE, BASE + 7.5); box('trim', u + 1.8, u + 2.3, -0.3, 0.0, BASE, BASE + 7.5)
    box('trim', u - 2.5, u + 2.5, -0.45, 0.0, BASE + 7.5, BASE + 8.1)
    window('y-', u, BASE + 9.8, 2.2, 4.2, 0.0, ped='hood')
box('stone', -15.6, 15.6, CY0 + 0.5, 0.0, CCOR - 4.55, CCOR - 4.2)    # the ceiling
if D:
    for i in range(9):
        box('trim', -15.5 + i * 3.875 - 0.25, -15.5 + i * 3.875 + 0.25, CY0 + 0.5, 0.0, CCOR - 5.0, CCOR - 4.55)
    for yy in (CY0 + 3.35,): box('trim', -15.5, 15.5, yy - 0.25, yy + 0.25, CCOR - 5.0, CCOR - 4.55)
box('trim', -15.6, 15.6, CY0 - 0.2, 0.0, CCOR - 4.2, CCOR - 3.0)     # architrave
box('stone', -15.6, 15.6, CY0 - 0.1, 0.0, CCOR - 3.0, CCOR - 1.2)    # frieze
box('trim', -CX0 - 0.6, CX0 + 0.6, CY0 - 0.6, CY1 + 0.6, CCOR - 1.2, CCOR - 0.6)   # cornice round the whole block
box('trim', -CX0 - 1.0, CX0 + 1.0, CY0 - 1.0, CY1 + 1.0, CCOR - 0.6, CCOR)
dentils('y-', CY0 - 0.6, -CX0, CX0, CCOR - 1.2); dentils('y+', CY1 + 0.6, -CX0, CX0, CCOR - 1.2)
dentils('x-', -CX0 - 0.6, CY0, CY1, CCOR - 1.2); dentils('x+', CX0 + 0.6, CY0, CY1, CCOR - 1.2)
box('stone', -CX0 + 0.5, CX0 - 0.5, CY0 + 0.5, 12.0, CCOR, CCOR + 6.0)       # the attic: "CAPITOLIO" on its front
box('trim', -CX0 + 0.2, CX0 - 0.2, CY0 + 0.2, 12.2, CCOR + 6.0, CCOR + 6.6)
box('trim', -CX0 + 0.3, CX0 - 0.3, CY0 + 0.3, 12.1, CCOR, CCOR + 0.4)
for e in (-1, 1):  # relief panels either side of the name
    box('trim', e * 21.5 - 3.0, e * 21.5 + 3.0, CY0 + 0.3, CY0 + 0.5, CCOR + 1.2, CCOR + 5.0)
    box('stone', e * 21.5 - 2.6, e * 21.5 + 2.6, CY0 + 0.2, CY0 + 0.3, CCOR + 1.5, CCOR + 4.7)
    if D:
        for k in range(3):
            ball('stone', e * 21.5 - 1.6 + k * 1.6, CY0 + 0.2, CCOR + 3.1, 0.55, 0.18, 1.2, seg=8)


def lettering(text, x, y, z, size, mat):
    """Real letters: a Blender text object turned into a mesh, standing in the plane facing -Y, centred on x, baseline at z."""
    cu = bpy.data.curves.new('cap_text', 'FONT'); cu.body = text; cu.size = size; cu.extrude = 0.06; cu.align_x = 'CENTER'
    cu.space_character = 1.35
    ob = bpy.data.objects.new('cap_text', cu); bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.pi / 2, 4, 'X'), verts=bm.verts)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update(); _add(mat, bm)
    bpy.data.objects.remove(ob, do_unlink=True); bpy.data.curves.remove(cu); bpy.data.meshes.remove(me)


lettering('CAPITOLIO', 0.0, CY0 + 0.44, CCOR + 2.1, 2.2, 'bronze')   # cut into the attic's front, as in the photographs
box('lead', -CX0 + 0.5, CX0 - 0.5, 12.0, CY1 - 0.5, CCOR, CCOR + 1.0)
# the back of the central block
for k in range(7):
    u = -18 + k * 6.0
    window('y+', u, BASE + 2.0, 2.0, 5.6, CY1, ped='tri' if k % 2 else 'seg')
    window('y+', u, BASE + 11.4, 1.8, 3.2, CY1)
    window('y+', u, 2.2, 1.4, 2.8, CY1, arch=True, sill=False)

# ---- the grand staircase: from the portico's landing (8 m) down to the terrace, between its cheeks
STEPS, RISE, TREAD = 30, (BASE - 0.9) / 30, 0.85
y_top = CY0
for i in range(STEPS):
    z1 = BASE - i * RISE
    ya, yb, z0 = y_top - (i + 1) * TREAD, y_top - i * TREAD, z1 - RISE
    # a tread and a riser, not a block down to the ground: the blocks behind one another cost the game a layer of stone each
    quad('stone', (-15.0, ya, z1), (15.0, ya, z1), (15.0, yb, z1), (-15.0, yb, z1))
    quad('stone', (-15.0, ya, z0), (15.0, ya, z0), (15.0, ya, z1), (-15.0, ya, z1))
    box('trim', -15.0, 15.0, y_top - (i + 1) * TREAD - 0.05, y_top - (i + 1) * TREAD + 0.12, z1 - 0.06, z1)
y_bot = y_top - STEPS * TREAD
for sgn in (-1, 1):
    xa, xb = sorted((sgn * 15.0, sgn * 18.6))
    # the cheek: stepped blocks following the flight, the low block at the foot
    for k in range(6):
        t0, t1 = k / 6, (k + 1) / 6
        zt = BASE + 0.9 - t0 * (BASE - 0.9)
        box('stone', xa, xb, y_top - t1 * STEPS * TREAD, y_top - t0 * STEPS * TREAD, 0.9, zt)
        box('trim', xa - 0.15, xb + 0.15, y_top - t1 * STEPS * TREAD, y_top - t0 * STEPS * TREAD, zt, zt + 0.3)
        if D: box('trim', xa - 0.05, xb + 0.05, y_top - t1 * STEPS * TREAD, y_top - t0 * STEPS * TREAD, zt - 0.45, zt - 0.35)
    box('stone', xa - 0.4, xb + 0.4, y_bot - 3.5, y_bot, 0.9, 2.6)
    box('trim', xa - 0.6, xb + 0.6, y_bot - 3.7, y_bot + 0.2, 2.6, 2.9)
    # the bronze standards at the cheeks' foot: a fluted post, a lantern of glass, its crown
    cyl('bronze', sgn * 16.8, y_bot - 1.75, 2.9, 3.4, 0.45, 0.32, 10)
    shaft('bronze', sgn * 16.8, y_bot - 1.75, 3.4, 7.6, 0.2, 0.15, flutes=8)
    cyl('bronze', sgn * 16.8, y_bot - 1.75, 7.6, 7.85, 0.32, 0.38, 10)
    cyl('glass', sgn * 16.8, y_bot - 1.75, 7.85, 9.0, 0.38, 0.5, 8)
    cyl('bronze', sgn * 16.8, y_bot - 1.75, 9.0, 9.45, 0.58, 0.12, 8)
    ball('bronze', sgn * 16.8, y_bot - 1.75, 9.55, 0.12)

# ---- the dome: the square base over the roofs, the drum ringed by columns, the upper drum, the ribbed dome, the lantern
DX, DY = DOME
box('stone', DX - 22, DX + 22, DY - 22, DY + 22, CCOR, 38.0)
box('trim', DX - 22.4, DX + 22.4, DY - 22.4, DY + 22.4, 37.4, 38.0)
box('trim', DX - 22.8, DX + 22.8, DY - 22.8, DY + 22.8, 38.0, 38.9)
for sgn in (-1, 1):
    dentils('y-' if sgn < 0 else 'y+', DY + sgn * 22.4, DX - 22, DX + 22, 37.4)
    dentils('x-' if sgn < 0 else 'x+', DX + sgn * 22.4, DY - 22, DY + 22, 37.4)
    for k in range(5):
        u = DX - 16 + k * 8
        window('y-' if sgn < 0 else 'y+', u, 32.5, 1.6, 3.4, DY + sgn * 22, frame=0.25, sill=False)
        window('x-' if sgn < 0 else 'x+', DY - 16 + k * 8, 32.5, 1.6, 3.4, DX + sgn * 22, frame=0.25, sill=False)
for sx in (-1, 1):   # the corners of the base: pilasters
    for sy in (-1, 1):
        box('trim', DX + sx * 22 - 1.2, DX + sx * 22 + 1.2, DY + sy * 22 - 1.2, DY + sy * 22 + 1.2, CCOR, 37.4)
lathe('stone', [(19.5, 38.9), (19.5, 44.0)], 64, DX, DY)                            # the drum's base
lathe('trim', [(19.5, 44.0), (20.0, 44.0), (20.0, 44.6), (19.0, 44.6)], 64, DX, DY, smooth=False)
lathe('trim', [(19.5, 39.6), (19.75, 39.6), (19.75, 39.9), (19.5, 39.9)], 64, DX, DY, smooth=False)
for k in range(24):
    a = 2 * math.pi * (k + 0.5) / 24
    rot = Matrix.Translation((DX + 19.5 * math.cos(a), DY + 19.5 * math.sin(a), 0)) @ Matrix.Rotation(a, 4, 'Z')
    box('glass', -0.05, 0.08, -0.6, 0.6, 40.4, 42.6, rot)
    box('trim', -0.05, 0.22, -0.8, 0.8, 42.6, 42.85, rot)
lathe('stone', [(15.6, 44.6), (15.6, 57.2)], 64, DX, DY)                            # the wall inside the peristyle
for k in range(32):                                                                  # the windows in it
    a = 2 * math.pi * (k + 0.5) / 32
    rot = Matrix.Translation((DX + 15.6 * math.cos(a), DY + 15.6 * math.sin(a), 0)) @ Matrix.Rotation(a, 4, 'Z')
    box('glass', -0.05, 0.08, -0.75, 0.75, 46.8, 54.2, rot)
    box('trim', -0.05, 0.25, -1.0, 1.0, 54.2, 54.6, rot)
    box('trim', -0.05, 0.2, -0.95, -0.75, 46.8, 54.2, rot); box('trim', -0.05, 0.2, 0.75, 0.95, 46.8, 54.2, rot)
for k in range(32):                                                                  # the peristyle: Corinthian
    a = 2 * math.pi * k / 32
    column(DX + 18.2 * math.cos(a), DY + 18.2 * math.sin(a), 44.6, 57.2, 0.6, seg=12, cap='corinthian', face=a + math.pi / 2)
lathe('trim', [(15.4, 57.2), (19.2, 57.2), (19.2, 57.8), (19.4, 57.8), (19.4, 58.4), (19.9, 58.4), (19.9, 59.4), (15.4, 59.4)], 64, DX, DY, smooth=False)
ring_balustrade(DX, DY, 19.0, 59.4, 64)
lathe('stone', [(15.0, 59.4), (15.0, 67.0)], 64, DX, DY)                            # the upper drum
for k in range(16):
    a = 2 * math.pi * (k + 0.5) / 16
    rot = Matrix.Translation((DX + 15.0 * math.cos(a), DY + 15.0 * math.sin(a), 0)) @ Matrix.Rotation(a, 4, 'Z')
    box('glass', -0.05, 0.08, -0.8, 0.8, 61.0, 65.0, rot)
    box('trim', -0.05, 0.22, -1.05, -0.8, 61.0, 65.0, rot); box('trim', -0.05, 0.22, 0.8, 1.05, 61.0, 65.0, rot)
    box('trim', -0.05, 0.3, -1.1, 1.1, 65.0, 65.5, rot)
    box('trim', -0.05, 0.35, -1.2, 1.2, 60.6, 60.95, rot)
    ap = a + math.pi / 16   # the pilasters between, and the brackets under the cornice over them
    rp = Matrix.Translation((DX + 15.0 * math.cos(ap), DY + 15.0 * math.sin(ap), 0)) @ Matrix.Rotation(ap, 4, 'Z')
    box('trim', -0.05, 0.45, -0.45, 0.45, 59.4, 66.4, rp)
    if D:
        box('trim', -0.05, 0.8, -0.3, 0.3, 66.4, 67.0, rp); box('trim', -0.05, 0.55, -0.25, 0.25, 65.9, 66.4, rp)
lathe('trim', [(14.8, 67.0), (15.9, 67.0), (15.9, 67.6), (16.3, 67.6), (16.3, 68.1), (16.5, 68.1), (16.5, 68.6), (14.8, 68.6)], 64, DX, DY, smooth=False)
# the dome itself: a slightly raised profile, the panels in their weathered sheathing, raised stone ribs over them
prof = []
for i in range(25):
    t = (i / 24) * (math.pi / 2)
    prof.append((15.2 * math.cos(t) ** 0.92, 68.6 + 16.0 * math.sin(t)))
prof[-1] = (3.6, 84.4)
lathe('dome', prof, 96, DX, DY)
NRIB = 16
for k in range(NRIB):   # each rib: an outer band and its two sides, standing proud of the panels
    a = 2 * math.pi * k / NRIB; hw = 0.42 / 15.2
    lathe('trim', [(r * 1.0 + 0.32, z) for r, z in prof[:-1]] + [(3.9, 84.4)], 2, DX, DY, a - hw, a + hw)
    if D:
        for e in (-1, 1):
            bm = bmesh.new(); vs = []
            for r, z in prof[:-1] + [(3.6, 84.4)]:
                ae = a + e * hw * (15.2 / max(r, 3.6))
                ro = r + (0.32 if r > 3.7 else 0.3)
                vs.append((bm.verts.new((DX + r * math.cos(ae), DY + r * math.sin(ae), z)), bm.verts.new((DX + ro * math.cos(ae), DY + ro * math.sin(ae), z))))
            for j in range(len(vs) - 1):
                try: bm.faces.new([vs[j][0], vs[j + 1][0], vs[j + 1][1], vs[j][1]])
                except ValueError: pass
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.verts.index_update(); _add('trim', bm)
# little round dormers in the dome's lower panels, and a ring of smaller ones above
for k in range(16):
    a = 2 * math.pi * (k + 0.5) / 16
    for (r, z, s_) in ((14.7, 71.4, 1.0), (11.2, 79.2, 0.7)):
        rot = Matrix.Translation((DX + r * math.cos(a), DY + r * math.sin(a), 0)) @ Matrix.Rotation(a, 4, 'Z')
        box('trim', -0.3, 0.7 * s_, -0.6 * s_, 0.6 * s_, z, z + 1.3 * s_, rot)
        box('trim', -0.3, 0.85 * s_, -0.7 * s_, 0.7 * s_, z + 1.3 * s_, z + 1.5 * s_, rot)
        box('glass', 0.7 * s_, 0.78 * s_, -0.38 * s_, 0.38 * s_, z + 0.22 * s_, z + 1.08 * s_, rot)
# the lantern (its top ~96 m: the real one is 91.7 m; a touch taller reads better from the street): a ring of columns under its own little dome, a finial
lathe('trim', [(4.2, 84.2), (4.2, 85.6), (3.6, 85.6)], 32, DX, DY, smooth=False)
ring_balustrade(DX, DY, 4.0, 85.6, 16, h=0.8) if D else None
lathe('glass', [(2.6, 85.6), (2.6, 90.0)], 16, DX, DY)
for k in range(8):
    a = 2 * math.pi * k / 8
    column(DX + 3.4 * math.cos(a), DY + 3.4 * math.sin(a), 85.6, 90.0, 0.28, seg=10, cap='corinthian', face=a + math.pi / 2)
lathe('trim', [(2.4, 90.0), (4.1, 90.0), (4.1, 90.5), (4.3, 90.5), (4.3, 90.8), (2.4, 90.8)], 32, DX, DY, smooth=False)
lathe('dome', [(3.6, 90.8), (3.2, 92.0), (2.2, 92.9), (0.9, 93.4), (0.0, 93.5)], 32, DX, DY, matfn=lambda i: 'trim' if i % 4 == 0 else 'dome')
cyl('bronze', DX, DY, 93.4, 94.4, 0.35, 0.2, 10)
ball('bronze', DX, DY, 94.6, 0.3, 0.3, 0.28)
cyl('bronze', DX, DY, 94.85, 96.0, 0.08, 0.02, 6)

# ---- the flag on its pole on the dome's base (the photographs show it flying on the right of the dome, seen from the front)
FX, FY = DX + 18.5, DY - 18.5
cyl('bronze', FX, FY, 38.9, 39.5, 0.35, 0.3, 10)
cyl('bronze', FX, FY, 39.5, 56.0, 0.12, 0.07, 8)
ball('bronze', FX, FY, 56.15, 0.18)
bm = bmesh.new(); W_, H_, NU = 7.2, 3.6, 12
rows = []
for j in range(3):
    row = []
    for i in range(NU + 1):
        t = i / NU
        x = FX + 0.1 + t * W_
        y = FY + math.sin(t * 2.6 * math.pi + j * 0.3) * 0.35 * t      # the cloth's ripple in the wind
        z = 55.8 - j * H_ / 2 - t * 0.4
        row.append(bm.verts.new((x, y, z)))
    rows.append(row)
for j in range(2):
    for i in range(NU): bm.faces.new([rows[j + 1][i], rows[j + 1][i + 1], rows[j][i + 1], rows[j][i]])
bm.verts.index_update(); _add('flag', bm, True)

# ================================================================ into Blender objects
col = bpy.data.collections.get('Capitolio') or bpy.data.collections.new('Capitolio')
if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
for o in list(col.objects): bpy.data.objects.remove(o, do_unlink=True)
stats = {}
for name, bm in B.items():
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    me = bpy.data.meshes.get('cap_' + name) or bpy.data.meshes.new('cap_' + name)
    bm.to_mesh(me); bm.free()
    mat = bpy.data.materials.get('cap_' + name) or bpy.data.materials.new('cap_' + name)
    mat.diffuse_color = (*MATS[name], 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*MATS[name], 1.0)
        bsdf.inputs['Roughness'].default_value = 0.35 if name in ('glass', 'bronze') else 0.8
        bsdf.inputs['Metallic'].default_value = 0.8 if name == 'bronze' else 0.0
    me.materials.clear(); me.materials.append(mat)
    ob = bpy.data.objects.new('Capitolio_' + name, me)
    col.objects.link(ob)
    stats[name] = len(me.polygons)
result = {'detail': D, 'faces': stats, 'total': sum(stats.values())}
