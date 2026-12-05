# The Gran Teatro de La Habana (the Centro Gallego, 1915) for Isla Roja: the Capitolio's neighbour across Calle San José, on the corner
# of the Prado facing the Parque Central. Built in Blender from code, like build_capitolio.py (run it the same way; export with
# export_irm.py and CAP_PREFIX=Teatro_ CAP_OUT=...teatro.bin CAP_ORIGIN_Y=29).
#   Real metres, X along the main front (the Prado's side), -Y out of it, Z up. One mesh per material in the collection "Teatro".
# From photographs: a neo-baroque block of four floors over an arcaded ground floor, its stone near white; the corners carried up as
# towers, each crowned by a lantern and a marble group of angels, the tallest over the Prado corner; paired columns and balconies down
# the fronts, a deep cornice with a balustrade.
import bpy, bmesh, math
from mathutils import Matrix

MATS = {'stone': (0.9, 0.88, 0.83), 'trim': (0.95, 0.94, 0.9), 'dark': (0.07, 0.075, 0.08), 'dome': (0.64, 0.70, 0.64),
        'roof': (0.72, 0.36, 0.20), 'bronze': (0.19, 0.24, 0.20), 'lead': (0.55, 0.55, 0.53), 'glass': (0.16, 0.20, 0.24), 'flag': (0.8, 0.2, 0.2)}
B = {k: bmesh.new() for k in MATS}


def _add(mat, src, smooth=False):
    dst = B[mat]; vm = [dst.verts.new(v.co) for v in src.verts]
    for f in src.faces:
        try: nf = dst.faces.new([vm[v.index] for v in f.verts]); nf.smooth = smooth
        except ValueError: pass
    src.free()


def box(mat, x0, x1, y0, y1, z0, z1, rot=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    m = Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) @ Matrix.Diagonal((abs(x1 - x0), abs(y1 - y0), abs(z1 - z0), 1))
    if rot is not None: m = rot @ m
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts); bm.verts.index_update(); _add(mat, bm)


def cyl(mat, x, y, z0, z1, r0, r1=None, seg=12):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r0, radius2=r0 if r1 is None else r1, depth=z1 - z0)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((x, y, (z0 + z1) / 2)), verts=bm.verts); bm.verts.index_update(); _add(mat, bm, True)


def ball(mat, x, y, z, rx, ry=None, rz=None, seg=10):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2 + 1, radius=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((x, y, z)) @ Matrix.Diagonal((rx, ry or rx, rz or rx, 1)), verts=bm.verts)
    bm.verts.index_update(); _add(mat, bm, True)


def lathe(mat, prof, seg, cx, cy, smooth=True):
    bm = bmesh.new(); rings = []
    for r, z in prof:
        rings.append([bm.verts.new((cx + r * math.cos(2 * math.pi * i / seg), cy + r * math.sin(2 * math.pi * i / seg), z)) if r > 1e-4 else None for i in range(seg)])
        if r <= 1e-4: rings[-1] = [bm.verts.new((cx, cy, z))] * seg
    for j in range(len(rings) - 1):
        for i in range(seg):
            q = [rings[j][i], rings[j][(i + 1) % seg], rings[j + 1][(i + 1) % seg], rings[j + 1][i]]
            u = []
            for v in q:
                if v not in u: u.append(v)
            if len(u) >= 3:
                try: bm.faces.new(u)
                except ValueError: pass
    bm.verts.index_update(); _add(mat, bm, smooth)


def face_rot(face, plane, u):
    """Local frame (x along the wall, -y out of it, z up) to the wall `face` ('y-', 'y+', 'x-', 'x+') at u along it."""
    if face == 'y-': return Matrix.Translation((u, plane, 0))
    if face == 'y+': return Matrix.Translation((u, plane, 0)) @ Matrix.Rotation(math.pi, 4, 'Z')
    if face == 'x-': return Matrix.Translation((plane, u, 0)) @ Matrix.Rotation(-math.pi / 2, 4, 'Z')
    return Matrix.Translation((plane, u, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'Z')


def on(face, plane, u, mat, a0, a1, z0, z1, d0, d1):
    """A box on a wall in the wall's frame: a0..a1 along it about u, d0..d1 out of it."""
    box(mat, a0, a1, -d1, -d0, z0, z1, face_rot(face, plane, u))


def window(face, plane, u, z0, w, h, arch=False, balcony=False, ped=None):
    on(face, plane, u, 'glass', -w / 2, w / 2, z0, z0 + h, 0, 0.04)
    on(face, plane, u, 'trim', -w / 2 - 0.3, -w / 2, z0, z0 + h, 0, 0.2); on(face, plane, u, 'trim', w / 2, w / 2 + 0.3, z0, z0 + h, 0, 0.2)
    on(face, plane, u, 'trim', -w / 2 - 0.45, w / 2 + 0.45, z0 - 0.2, z0, 0, 0.3)
    if arch:
        n = 9; r = w / 2
        for k in range(n):
            t0, t1 = math.pi * k / n, math.pi * (k + 1) / n
            xa, za, xb, zb = r * math.cos(t0), r * math.sin(t0), r * math.cos(t1), r * math.sin(t1)
            on(face, plane, u, 'trim', min(xa, xb) - 0.15, max(xa, xb) + 0.15, z0 + h + min(za, zb), z0 + h + max(za, zb) + 0.3, 0, 0.2)
            on(face, plane, u, 'glass', min(xa, xb), max(xa, xb), z0 + h, z0 + h + min(za, zb), 0, 0.04)
        on(face, plane, u, 'trim', -0.25, 0.25, z0 + h + r - 0.1, z0 + h + r + 0.6, 0, 0.3)   # the keystone
    else:
        on(face, plane, u, 'trim', -w / 2 - 0.35, w / 2 + 0.35, z0 + h, z0 + h + 0.3, 0, 0.22)
    if ped == 'hood': on(face, plane, u, 'trim', -w / 2 - 0.6, w / 2 + 0.6, z0 + h + 0.55, z0 + h + 0.8, 0, 0.45)
    if ped == 'shell':   # a baroque cartouche over the window
        on(face, plane, u, 'trim', -w / 2 - 0.5, w / 2 + 0.5, z0 + h + 0.4, z0 + h + 0.65, 0, 0.4)
        on(face, plane, u, 'trim', -0.5, 0.5, z0 + h + 0.65, z0 + h + 1.5, 0, 0.3)
        on(face, plane, u, 'trim', -0.9, 0.9, z0 + h + 0.65, z0 + h + 1.0, 0, 0.25)
    if balcony:
        bw = w / 2 + 0.6
        on(face, plane, u, 'trim', -bw, bw, z0 - 0.45, z0 - 0.2, 0, 0.95)
        for k in range(int(bw * 2 / 0.3)):   # the iron railing's bars
            on(face, plane, u, 'dark', -bw + 0.15 + k * 0.3 - 0.025, -bw + 0.15 + k * 0.3 + 0.025, z0 - 0.2, z0 + 0.8, 0.85, 0.9)
        on(face, plane, u, 'dark', -bw, bw, z0 + 0.8, z0 + 0.86, 0.82, 0.92)
        for e in (-1, 1): on(face, plane, u, 'trim', e * bw - 0.12, e * bw + 0.12, z0 - 1.1, z0 - 0.45, 0, 0.7)   # its consoles


def angel(x, y, z, s, face=0.0):
    """A marble group crowning a tower: a winged figure on a globe, arms raised with a torch (a few solids; the trim's white)."""
    ball('trim', x, y, z + 0.9 * s, 0.9 * s)
    cyl('trim', x, y, z + 1.7 * s, z + 3.0 * s, 0.42 * s, 0.3 * s, 10)          # the robe
    ball('trim', x, y, z + 3.25 * s, 0.32 * s, 0.25 * s, 0.38 * s); ball('trim', x, y, z + 3.75 * s, 0.17 * s)
    for e in (-1, 1):
        rot = Matrix.Translation((x, y, z)) @ Matrix.Rotation(face, 4, 'Z')
        box('trim', e * 0.15 * s, e * 1.25 * s, 0.15 * s, 0.3 * s, 2.6 * s, 4.1 * s, rot @ Matrix.Rotation(e * 0.25, 4, 'Y'))   # the wings
        cyl('trim', x + e * 0.35 * s, y, z + 3.4 * s, z + 4.5 * s, 0.07 * s, 0.06 * s, 6)                                     # the arms, raised
    cyl('bronze', x + 0.35 * s, y, z + 4.5 * s, z + 5.1 * s, 0.09 * s, 0.14 * s, 8)                                           # the torch


# ================================================================ the plan (real metres)
LX, LY = 62.0, 58.0          # the block: the Prado front, the San Rafael side
X0, X1, Y0, Y1 = -LX / 2, LX / 2, 0.0, LY
G = 5.6                       # the arcaded ground floor's height
FL = [G, G + 5.2, G + 10.2, G + 14.8, G + 19.0]   # the floors above: their window sills
COR = G + 23.0                # the main cornice
T = 9.0                       # the corner towers' size

box('stone', X0, X1, Y0, Y1, -6.0, COR)                       # the body (its foot runs down into the ground: the streets slope)
box('lead', X0 + 1, X1 - 1, Y0 + 1, Y1 - 1, COR, COR + 1.2)   # the roof behind the balustrade
for face, plane, a0, a1 in (('y-', Y0, X0, X1), ('y+', Y1, X0, X1), ('x-', X0, Y0, Y1), ('x+', X1, Y0, Y1)):
    span = a1 - a0
    # the ground floor's arcade: piers and round arches, deep shadow behind, the rusticated courses over them
    n = int((span - 2 * T) / 4.2)
    for k in range(n):
        u = a0 + T + (span - 2 * T) * (k + 0.5) / n
        on(face, plane, u, 'dark', -1.35, 1.35, 0.0, G - 1.6, -0.6, 0.02)
        for i in range(8):
            t0, t1 = math.pi * i / 8, math.pi * (i + 1) / 8
            xa, xb = sorted((1.35 * math.cos(t0), 1.35 * math.cos(t1)))   # the arch's head, in slices
            on(face, plane, u, 'dark', xa, xb, G - 1.6, G - 1.6 + 1.35 * min(math.sin(t0), math.sin(t1)) + 0.02, -0.6, 0.02)
        on(face, plane, u, 'trim', -0.3, 0.3, G - 0.4, G + 0.1, 0, 0.3)   # the keystone
        for e in (-1, 1): on(face, plane, u + e * (span - 2 * T) / n / 2, 'stone', -0.55, 0.55, 0.0, G - 0.2, 0, 0.35)   # the piers' faces
    for z in (1.2, 2.4, 3.6, 4.8): on(face, plane, (a0 + a1) / 2, 'trim', -span / 2 + T, span / 2 - T, z - 0.08, z, 0.35, 0.45)
    on(face, plane, (a0 + a1) / 2, 'trim', -span / 2, span / 2, G - 0.2, G + 0.35, 0, 0.6)          # the string course
    # the upper floors: tall windows with balconies on the main floor, paired engaged columns between the bays
    m = int((span - 2 * T) / 4.2)
    for k in range(m):
        u = a0 + T + (span - 2 * T) * (k + 0.5) / m
        window(face, plane, u, FL[0] + 0.6, 1.7, 3.6, arch=True, balcony=True, ped='shell' if k % 2 == 0 else 'hood')
        window(face, plane, u, FL[1] + 0.8, 1.6, 3.1, balcony=k % 2 == 0, ped='hood')
        window(face, plane, u, FL[2] + 0.8, 1.5, 2.8, ped='hood' if k % 2 else None)
        window(face, plane, u, FL[3] + 0.7, 1.4, 2.4)
        if k < m - 1:
            ub = a0 + T + (span - 2 * T) * (k + 1) / m
            for e in (-0.42, 0.42):
                c = face_rot(face, plane, ub + e)
                bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=0.32, radius2=0.28, depth=FL[3] - FL[0] - 0.4)
                bmesh.ops.transform(bm, matrix=c @ Matrix.Translation((0, -0.18, (FL[0] + FL[3]) / 2)), verts=bm.verts); bm.verts.index_update(); _add('trim', bm, True)
                on(face, plane, ub + e, 'trim', -0.45, 0.45, FL[3] - 0.4, FL[3] + 0.1, 0, 0.55)   # the capitals
                on(face, plane, ub + e, 'trim', -0.45, 0.45, FL[0] - 0.4, FL[0] + 0.05, 0, 0.55)  # the bases
    # the corners under the towers: a balconied window over each other, quoins either side, a doorway below
    for uc in (a0 + T / 2, a1 - T / 2):
        window(face, plane, uc, FL[0] + 0.6, 2.0, 3.8, arch=True, balcony=True, ped='shell')
        window(face, plane, uc, FL[1] + 0.8, 1.8, 3.1, balcony=True, ped='hood')
        window(face, plane, uc, FL[2] + 0.8, 1.7, 2.8, balcony=True)
        window(face, plane, uc, FL[3] + 0.7, 1.5, 2.4)
        on(face, plane, uc, 'dark', -1.5, 1.5, 0.0, G - 1.2, -0.6, 0.02)
        on(face, plane, uc, 'trim', -1.9, 1.9, G - 1.2, G - 0.7, 0, 0.35)
        for e in (-1, 1):
            for q in range(14): on(face, plane, uc + e * (T / 2 - 0.45), 'trim', -0.45 - 0.15 * (q % 2), 0.45 + 0.15 * (q % 2), G + q * 1.25, G + q * 1.25 + 1.05, 0, 0.22)
    for z in (FL[0] - 0.4, FL[3] + 0.1): on(face, plane, (a0 + a1) / 2, 'trim', -span / 2, span / 2, z, z + 0.3, 0, 0.35)
    # the cornice on its brackets, the balustrade along the top
    on(face, plane, (a0 + a1) / 2, 'trim', -span / 2, span / 2, COR - 1.4, COR - 0.8, 0, 0.5)
    on(face, plane, (a0 + a1) / 2, 'trim', -span / 2 - 0.6, span / 2 + 0.6, COR - 0.8, COR, 0, 1.3)
    for k in range(int(span / 1.2)):
        on(face, plane, a0 + 0.6 + k * 1.2, 'trim', -0.18, 0.18, COR - 1.4, COR - 0.8, 0.5, 1.1)
    on(face, plane, (a0 + a1) / 2, 'trim', -span / 2, span / 2, COR, COR + 0.25, 0.2, 1.0)
    on(face, plane, (a0 + a1) / 2, 'trim', -span / 2, span / 2, COR + 1.05, COR + 1.3, 0.2, 1.0)
    for k in range(int(span / 0.45)):
        on(face, plane, a0 + 0.25 + k * 0.45, 'trim', -0.1, 0.1, COR + 0.25, COR + 1.05, 0.45, 0.75)
    # a statue group on the parapet over the middle of each front, before a scrolled pediment
    um = (a0 + a1) / 2
    on(face, plane, um, 'trim', -5.0, 5.0, COR, COR + 2.8, 0.2, 1.4)
    on(face, plane, um, 'trim', -3.5, 3.5, COR + 2.8, COR + 4.6, 0.4, 1.3)
    for e in (-1, 1): on(face, plane, um + e * 4.4, 'trim', -0.6, 0.6, COR + 2.8, COR + 4.2, 0.4, 1.2)
    rp = face_rot(face, plane, um)
    p = rp @ Matrix.Translation((0, -0.9, 0))
    angel(p.translation.x, p.translation.y, COR + 4.6, 0.75)

# ---- the corner towers: carried up two floors over the cornice, a dome on a drum, the lantern, the angels on top
for sx in (-1, 1):
    for sy in (0, 1):
        tx = sx * (LX / 2 - T / 2); ty = Y0 + T / 2 if sy == 0 else Y1 - T / 2
        main = (sx == 1 and sy == 0)                                     # the Prado corner: the tallest
        h1 = COR + (10.0 if main else 7.0)
        box('stone', tx - T / 2, tx + T / 2, ty - T / 2, ty + T / 2, COR, h1)
        for face, plane, u in (('y-', ty - T / 2, tx), ('y+', ty + T / 2, tx), ('x-', tx - T / 2, ty), ('x+', tx + T / 2, ty)):
            window(face, plane, u, COR + 1.6, 1.6, 3.4 if main else 2.6, arch=True)
            if main: window(face, plane, u, COR + 7.2, 1.2, 1.4)
            for e in (-1, 1): on(face, plane, u + e * (T / 2 - 0.5), 'trim', -0.5, 0.5, COR, h1 - 0.6, 0, 0.3)
            on(face, plane, u, 'trim', -T / 2 - 0.4, T / 2 + 0.4, h1 - 0.6, h1, 0, 0.6)
        r = T / 2 - 0.6
        lathe('stone', [(r, h1), (r, h1 + 1.6)], 24, tx, ty)
        lathe('trim', [(r, h1 + 1.6), (r + 0.4, h1 + 1.6), (r + 0.4, h1 + 2.0), (r - 0.2, h1 + 2.0)], 24, tx, ty, smooth=False)
        prof = [(r * math.cos(t) ** 0.85, h1 + 2.0 + (r * 1.15) * math.sin(t)) for t in [i / 10 * math.pi / 2 for i in range(11)]]
        prof[-1] = (0.9, prof[-1][1])
        lathe('dome', prof, 24, tx, ty)
        zt = prof[-1][1]
        for k in range(8):   # the dome's ribs
            a = 2 * math.pi * k / 8
            for (rr, zz), (rr2, zz2) in zip(prof[:-1], prof[1:]):
                bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
                L = math.hypot(rr2 - rr, zz2 - zz)
                m = Matrix.Translation((tx + (rr + rr2) / 2 * math.cos(a), ty + (rr + rr2) / 2 * math.sin(a), (zz + zz2) / 2)) @ Matrix.Rotation(a, 4, 'Z') \
                    @ Matrix.Rotation(-math.atan2(zz2 - zz, rr2 - rr) + math.pi / 2, 4, 'Y') @ Matrix.Diagonal((0.18, 0.3, L + 0.05, 1))
                bmesh.ops.transform(bm, matrix=m, verts=bm.verts); bm.verts.index_update(); _add('trim', bm)
        cyl('trim', tx, ty, zt, zt + 1.6, 0.8, 0.7, 12)       # the lantern
        for k in range(6):
            a = 2 * math.pi * k / 6; cyl('trim', tx + 0.85 * math.cos(a), ty + 0.85 * math.sin(a), zt, zt + 1.6, 0.1, 0.1, 6)
        cyl('trim', tx, ty, zt + 1.6, zt + 1.9, 1.1, 1.0, 12)
        angel(tx, ty, zt + 1.9, 1.0 if main else 0.85)

# ================================================================ into Blender objects
col = bpy.data.collections.get('Teatro') or bpy.data.collections.new('Teatro')
if col.name not in bpy.context.scene.collection.children: bpy.context.scene.collection.children.link(col)
for o in list(col.objects): bpy.data.objects.remove(o, do_unlink=True)
stats = {}
for name, bm in B.items():
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    me = bpy.data.meshes.get('teatro_' + name) or bpy.data.meshes.new('teatro_' + name)
    bm.to_mesh(me); bm.free()
    mat = bpy.data.materials.get('cap_' + name) or bpy.data.materials.new('cap_' + name)
    mat.diffuse_color = (*MATS[name], 1.0)
    me.materials.clear(); me.materials.append(mat)
    ob = bpy.data.objects.new('Teatro_' + name, me); col.objects.link(ob)
    stats[name] = len(me.polygons)
cap = bpy.data.collections.get('Capitolio')
if cap: cap.hide_render = True; cap.hide_viewport = True
result = {'faces': stats, 'total': sum(stats.values())}
