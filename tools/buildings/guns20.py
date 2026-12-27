# The guns on the walls of La Armería: the game's own scanned guns (assets/guns/*.bin, the meshes gunmodels.js puts in Calvin's hands)
# brought down to a thousand triangles or so each, wearing their own scans (textures20.py arms(): one sheet of them all); and, built from
# shapes, a revolver and a side-by-side shotgun, in that sheet's walnut and steels.
# Gun frame: centimetres, the bore along +x on y = 0, y up, z to the side; put() and the others set one on any frame.
import bpy, bmesh, gzip, os, struct, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from geo import Frame, MB, prism, lathe, box
import parts as P
from textures20 import ARMS, CELL, STUFF

HERE = os.path.dirname(os.path.abspath(__file__))
DIR = os.path.join(HERE, '..', '..', 'assets', 'guns')
# the parts of each mesh that have a texture set of their own (a gun's magazine or drum)
SETS = {'ak47': {}, 'beretta': {5: 'berettamag', 6: 'berettamag'}, 'mauser': {}, 'remington': {}, 'kar98k': {}, 'tommy': {1: 'tdrum'}}
SHEET = 2048
_cache = {}


def _read(name):
    b = open(os.path.join(DIR, name + '.bin'), 'rb').read()
    if b[:2] == b'\x1f\x8b':
        b = gzip.decompress(b)
    nv, ni, ng = struct.unpack_from('<3I', b, 4)
    gr = [struct.unpack_from('<3I', b, 16 + 12 * i) for i in range(ng)]
    o = 16 + 12 * ng
    pos = np.frombuffer(b, '<f4', nv * 3, o).reshape(-1, 3); o += nv * 24
    uv = np.frombuffer(b, '<f4', nv * 2, o).reshape(-1, 2); o += nv * 8
    return pos, uv, np.frombuffer(b, '<u4', ni, o).reshape(-1, 3), gr


def _load(name, tris):
    """(vertices, faces, the corners' places on the sheet) of a gun in about `tris` triangles."""
    key = (name, tris)
    if key in _cache:
        return _cache[key]
    pos, uv, idx, gr = _read(name)
    u = uv[idx].astype(np.float64); u -= np.floor(u.min(1, keepdims=True) + 1e-6); u = np.clip(u, 0.001, 0.999)
    for s, n, g in gr:                                       # (v goes up the picture, on the scan as on the sheet; the cells are counted from its top)
        q = ARMS.index(SETS[name].get(g, name)); f = slice(s // 3, (s + n) // 3)
        u[f, :, 0] = (q % 3 * CELL + u[f, :, 0] * CELL) / SHEET; u[f, :, 1] = 1 - (q // 3 * CELL + (1 - u[f, :, 1]) * CELL) / SHEET
    # the pieces of the scan's own map: triangles that share an edge with the same places on it
    seen, par = {}, list(range(len(idx)))

    def root(a):
        while par[a] != a:
            par[a] = par[par[a]]; a = par[a]
        return a
    for t, (f, q) in enumerate(zip(idx, np.round(u * 8192).astype(int))):
        ks = [(tuple(np.round(pos[f[k]], 3)), tuple(q[k])) for k in range(3)]
        for k in range(3):
            e = tuple(sorted((ks[k], ks[(k + 1) % 3])))
            if e in seen: par[root(t)] = root(seen[e])
            else: seen[e] = t
    piece = np.array([root(t) for t in range(len(idx))])
    me = bpy.data.meshes.new('g'); me.from_pydata([tuple(p) for p in pos], [], [tuple(int(i) for i in f) for f in idx])
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.012); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('g', me); bpy.context.scene.collection.objects.link(ob)
    md = ob.modifiers.new('d', 'DECIMATE'); md.ratio = min(1.0, tris / max(1, len(me.polygons)))
    bpy.context.view_layer.update()
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    vs, fs = [tuple(v.co) for v in ev.vertices], [tuple(p.vertices) for p in ev.polygons]
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    # the plainer mesh's places on the sheet, taken anew from the scan: each face from the one piece of its map that lies nearest its middle
    P0 = [Vector(p) for p in pos]; whole = BVHTree.FromPolygons(P0, [tuple(int(i) for i in f) for f in idx]); trees = {}

    def spot(q, t):
        a, b, c = (P0[int(i)] for i in idx[t]); e0, e1, d = b - a, c - a, q - a
        d00, d01, d11, d20, d21 = e0.dot(e0), e0.dot(e1), e1.dot(e1), d.dot(e0), d.dot(e1); k = d00 * d11 - d01 * d01
        v, w = ((d11 * d20 - d01 * d21) / k, (d00 * d21 - d01 * d20) / k) if abs(k) > 1e-12 else (0, 0)
        v, w = max(0.0, min(1.0, v)), max(0.0, min(1.0, w)); return tuple(u[t, 0] * (1 - v - w) + u[t, 1] * v + u[t, 2] * w)
    us = []
    for f in fs:
        ps = [Vector(vs[i]) for i in f]; n = (ps[1] - ps[0]).cross(ps[2] - ps[0]).normalized(); c = sum(ps, Vector()) / len(ps)
        near = whole.find_nearest_range(c, 0.35) or [whole.find_nearest(c)]
        t = max(near, key=lambda h: abs(h[1].dot(n)) - 1.2 * h[3])[2]; r = piece[t]
        if r not in trees:
            m = np.nonzero(piece == r)[0]; trees[r] = (m, BVHTree.FromPolygons(P0, [tuple(int(i) for i in idx[q]) for q in m]))
        m, tree = trees[r]
        us.append([spot(h[0], m[h[2]]) for h in (tree.find_nearest(q) for q in ps)])
    _cache[key] = (vs, fs, us)
    return _cache[key]


def put(mb, F, name, tris, flip=False, mirror=1, s=1.0):
    """A gun on frame F: u along its bore (the other way with `flip`), z up, w out of the wall, its bore's rear at F's origin."""
    sx = -0.01 * s if flip else 0.01 * s
    vs, fs, us = _load(name, tris)
    mb.addu([F(sx * v[0], v[2] * 0.01 * mirror * s, v[1] * 0.01 * s) for v in vs], fs, 'gun', us)


# ---- built from shapes, in centimetres, then laid on the sheet: steel and walnut by where each face stands along the gun
_L = Frame((0, 0, 0), (1, 0, 0), (0, 0, 1), (0, 1, 0))         # u = x, w = z, z = y


def loft(mb, F, path, mat, n=12, cap=True, sq=2.0):
    """A body along a path in the frame's (u, z) plane: [(u, z, half its height across the path, half its width)]; sq: how square its section."""
    rings, m = [], len(path)
    for i, (x, y, a, b) in enumerate(path):
        p, q = path[max(0, i - 1)], path[min(m - 1, i + 1)]
        tx, ty = q[0] - p[0], q[1] - p[1]; L = math.hypot(tx, ty) or 1.0; nx, ny = -ty / L, tx / L
        for k in range(n):
            t = 2 * math.pi * k / n; c, d = math.cos(t), math.sin(t)
            c, d = math.copysign(abs(c) ** (2 / sq), c), math.copysign(abs(d) ** (2 / sq), d)
            rings.append(F(x + nx * a * c, b * d, y + ny * a * c))
    faces = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(m - 1) for k in range(n)]
    if cap:
        faces += [tuple(reversed(range(n))), tuple(range((m - 1) * n, m * n))]
    mb.add(rings, faces, mat)


def _emit(mb, F, tmp, flip, s):
    """What was built in gun centimetres, onto frame F, with its places on the sheet."""
    sx = -0.01 * s if flip else 0.01 * s
    V_ = [Vector(v) for v in tmp.v]; us = []; ox, oy = 2 * CELL, 2 * CELL
    for f, m in zip(tmp.f, tmp.fm):
        x, y, w, h = STUFF[tmp.mats[m]]
        ps = [V_[i] for i in f]; n = (ps[1] - ps[0]).cross(ps[-1] - ps[0])
        ax = 2 if abs(n.y) > abs(n.z) else 1                 # (across: the height on its sides, the width on its top)
        ku, kv = (1 / 62.0, 1 / 31.0) if w > h else (1 / 78.0, 1 / 30.0)
        a = [q.x * ku for q in ps]; b = [q[ax] * kv + 0.5 + 0.13 * ax for q in ps]
        fa, fb = math.floor(min(a)), math.floor(min(b)); a = [min(0.995, max(0.005, t - fa)) for t in a]; b = [min(0.995, max(0.005, t - fb)) for t in b]
        us.append([((ox + x + t * w) / SHEET, 1 - (oy + y + r * h) / SHEET) for t, r in zip(a, b)])
    mb.addu([F(sx * v.x, v.z * 0.01 * s, v.y * 0.01 * s) for v in V_], tmp.f, 'gun', us)


def _rod(mb, x0, x1, y, r0, r1, mat, z=0.0, seg=10):
    lathe(mb, Frame((x0, y, z), (0, 1, 0), (0, 0, 1), (1, 0, 0)), [(r0, 0), (r1, x1 - x0)], seg, mat)


def _tub(mb, pts, r, mat, sides=6):
    P.tube(mb, [(a, b, 0) for a, b in pts], r, mat, sides=sides)


def revolver(mb, F, steel='bluing', wood='grip', barrel=10.0, flip=False, far=False, s=1.0):
    m = MB('g')
    if far:
        _rod(m, 1.6, 1.6 + barrel, 0.0, 0.9, 0.85, steel, seg=5); loft(m, _L, [(2.0, -0.8, 2.2, 1.6), (-6.4, -1.4, 2.4, 0.7)], steel, 6)
        loft(m, _L, [(-4.8, -1.8, 2.0, 1.3), (-8.5, -10.8, 2.2, 1.4)], wood, 6); _emit(mb, F, m, flip, s); return
    _rod(m, 1.4, 1.6 + barrel, 0.0, 0.95, 0.8, steel, seg=14)
    lathe(m, Frame((1.6 + barrel, 0, 0), (0, 1, 0), (0, 0, 1), (1, 0, 0)), [(0.8, 0), (0.62, 0.1), (0.5, -0.5)], 12, steel)      # (the bore)
    box(m, _L, 1.4, barrel + 1.2, -0.26, 0.26, 0.6, 1.15, steel)                                            # the rib, the sight
    prism(m, _L, [(barrel - 0.5, 1.1), (barrel + 1.1, 1.1), (barrel + 0.7, 2.1), (barrel + 0.2, 2.1)], -0.16, 0.16, steel)
    loft(m, _L, [(1.4, -1.35, 0.62, 0.55), (1.4 + barrel * 0.72, -1.25, 0.5, 0.45), (1.6 + barrel * 0.76, -1.1, 0.25, 0.25)], steel, 8)      # the ejector's housing
    # the frame: a plate round the cylinder, thick behind it
    prism(m, _L, [(1.6, 1.5), (1.6, -2.7), (0.6, -3.1), (-3.4, -3.1), (-3.4, -2.2), (1.0, -2.2), (1.0, 1.75), (-3.4, 1.75), (-3.4, 2.35), (0.9, 2.3)][::-1], -0.75, 0.75, steel)
    loft(m, _L, [(-3.2, -0.4, 2.7, 0.8), (-4.6, -0.5, 2.55, 0.85), (-5.8, -0.9, 2.1, 0.8), (-6.6, -1.7, 1.2, 0.7)], steel, 12, sq=2.8)
    n = 24; rings = []                                                                                          # the cylinder, six flutes in its front half
    for x, r, fl in ((-3.2, 1.9, 0), (-3.1, 2.02, 0), (-1.4, 2.02, 0), (-1.0, 2.02, 0.32), (0.8, 2.02, 0.42), (0.95, 1.88, 0.4)):
        for k in range(n):
            t = 2 * math.pi * k / n; q = r - fl * max(0.0, math.cos(6 * t)) ** 1.5
            rings.append((x, -0.25 + q * math.cos(t), q * math.sin(t)))
    m.add(rings, [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(5) for k in range(n)] + [tuple(range(n)), tuple(range(5 * n, 6 * n))], steel)
    # the grip: walnut, a steel strap down its back
    g = [(-4.7, -1.9, 1.95, 1.0), (-5.6, -3.4, 1.85, 1.3), (-6.5, -5.4, 1.75, 1.5), (-7.3, -7.6, 1.85, 1.6), (-8.0, -9.6, 2.1, 1.6), (-8.4, -10.9, 2.15, 1.45), (-8.5, -11.4, 1.7, 1.0)]
    loft(m, _L, g, wood, 14, sq=2.3); loft(m, _L, [(x, y, a + 0.12, 0.42) for x, y, a, _ in g], steel, 8, sq=3.0)
    for sg in (-1, 1):
        lathe(m, Frame((-6.9, -6.6, 1.52 * sg), (1, 0, 0), (0, 1, 0), (0, 0, sg)), [(0.34, 0), (0.3, 0.12), (0, 0.16)], 8, steel)
    prism(m, _L, [(-5.6, 0.9), (-6.0, 2.6), (-7.6, 3.2), (-7.9, 2.7), (-6.9, 2.0), (-6.8, 0.4)][::-1], -0.36, 0.36, steel)      # hammer
    _tub(m, [(1.0, -2.7), (1.1, -4.0), (0.2, -5.2), (-1.4, -5.6), (-3.0, -5.1), (-3.8, -3.4)], 0.27, steel); _tub(m, [(-1.6, -2.9), (-1.1, -3.9), (-1.6, -4.8)], 0.26, steel, 5)
    _emit(mb, F, m, flip, s)


def shotgun(mb, F, wood='grip', steel='bluing', flip=False, far=False, barrel=71.0, s=1.0):
    """A side-by-side: two barrels, a walnut fore-end and stock, double triggers."""
    m = MB('g')
    st = [(-5.6, -0.8, 1.9, 1.75), (-9.0, -1.4, 1.75, 1.6), (-12.5, -2.7, 1.8, 1.5), (-16.0, -4.0, 2.2, 1.55), (-20.5, -5.0, 2.9, 1.75), (-27.0, -6.0, 3.8, 2.0), (-34.0, -6.9, 4.7, 2.15), (-40.2, -7.7, 5.5, 2.1), (-40.9, -7.8, 5.3, 1.9)]
    if far:
        _rod(m, 0, barrel, 0, 1.6, 1.3, steel, seg=5); loft(m, _L, [st[0], st[3], st[7]], wood, 6); loft(m, _L, [(0.6, -1.7, 1.4, 1.9), (26, -1.5, 0.9, 1.6)], wood, 6); _emit(mb, F, m, flip, s); return
    for z in (-1.12, 1.12):
        lathe(m, Frame((-0.2, 0, z), (0, 1, 0), (0, 0, 1), (1, 0, 0)), [(1.32, 0), (1.28, 6), (1.06, 26), (0.98, barrel), (0.74, barrel + 0.05), (0.66, barrel - 1.5)], 14, steel, cap=False)
    box(m, _L, 0, barrel - 0.6, -0.42, 0.42, 0.62, 1.02, steel); box(m, _L, 0, barrel - 0.6, -0.5, 0.5, -0.95, -0.55, steel)
    lathe(m, Frame((barrel - 1.4, 1.0, 0), (1, 0, 0), (0, 0, 1), (0, 1, 0)), [(0.2, 0), (0.24, 0.16), (0, 0.34)], 8, 'nickel')
    loft(m, _L, [(0.4, -0.7, 2.1, 2.25), (-1.0, -0.8, 2.35, 2.3), (-4.2, -0.8, 2.35, 2.2), (-6.4, -0.8, 2.05, 1.95)], steel, 16, sq=3.4)      # the action
    prism(m, _L, [(-5.2, 1.2), (-2.4, 1.5), (-2.4, 1.85), (-8.6, 1.9), (-8.8, 1.4)][::-1], -0.4, 0.4, steel)                                  # its lever
    loft(m, _L, [(0.6, -1.9, 1.35, 2.2), (5.0, -1.9, 1.3, 2.25), (14.0, -1.8, 1.15, 2.1), (22.0, -1.6, 0.95, 1.85), (26.4, -1.3, 0.55, 1.3), (27.0, -1.2, 0.2, 0.7)], wood, 14, sq=2.4)
    loft(m, _L, st, wood, 16, sq=2.2); loft(m, _L, [(-40.8, -7.8, 5.42, 2.02), (-42.4, -8.0, 5.3, 1.9)], steel, 14, sq=2.4)
    _tub(m, [(-0.6, -2.9), (-0.8, -4.6), (-2.2, -5.9), (-4.6, -6.0), (-7.0, -5.1), (-9.6, -3.6), (-11.5, -4.3)], 0.32, steel)
    for a in (-2.6, -4.6):
        _tub(m, [(a, -2.8), (a + 0.6, -4.1), (a + 0.1, -5.1)], 0.24, steel, 5)
    _emit(mb, F, m, flip, s)
