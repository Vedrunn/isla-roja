# SPDX-License-Identifier: GPL-3.0-or-later
"""
ARCHITECTURAL GENERATOR
=======================

Procedural generator for a weathered, two-storey classical urban villa
(Havana-style eclectic architecture): raised podium, double loggia with slender
Tuscan columns, a projecting balcony with a genuinely curved corner, turned stone
balustrades, prominent exterior stone stairs, a yellow-framed side entrance with an
interior stair, arched timber doors with stained-glass fanlights, heavy cornices,
modillions, parapets, rustication, and a fully procedural weathering material library.

Install: Edit > Preferences > Add-ons > (dropdown) Install from Disk... > pick this file.
Panel:   3D Viewport > Sidebar (N) > ARCHITECTURAL GENERATOR
"""

bl_info = {
    "name": "Architectural Generator (Havana Loggia Villa)",
    "author": "Generated with Claude",
    "version": (1, 0, 0),
    "blender": (4, 2, 0),
    "location": "View3D > Sidebar > ARCHITECTURAL GENERATOR",
    "description": "Procedurally generates a highly detailed, weathered classical villa "
                   "with curved balcony, columns, balustrades, stairs and full material library",
    "category": "Add Mesh",
}

import bpy
import math
import random
import time
import traceback
import numpy as np
from mathutils import Vector, Matrix
from bpy.props import (BoolProperty, EnumProperty, FloatProperty, IntProperty,
                       PointerProperty, StringProperty)

# ============================================================================
#  SECTION 0 — CONSTANTS AND QUALITY PRESETS
# ============================================================================

TAG = "arch_gen"                       # custom property marking generated data
ROOT_COLLECTION = "ARCHITECTURAL_GENERATOR"
SINGLE_COLLECTION = "AG_BUILDING"
COLLECTION_KEYS = [
    "BUILDING_STRUCTURE", "FACADE_DETAILS", "COLUMNS", "BALCONIES", "STAIRCASES",
    "WINDOWS_AND_DOORS", "ORNAMENTS", "MATERIAL_DETAILS", "ENVIRONMENTAL_PROPS",
    "LIGHTING_AND_CAMERAS",
]

# Every preset controls geometry resolution, decorative detail and shader quality.
QUALITY = {
    "PREVIEW": dict(arc=6, lathe=10, bal=8, col=12, profile=0, bevel=0, weighted=False,
                    blocks=False, louvers=False, dentils=False, modillions=True,
                    panels=False, erosion=0.0, sweep_step=0.0, shader=0, plants=0.25,
                    hardware=False, interior=False, stair_slices=1, cable_res=6),
    "MEDIUM": dict(arc=10, lathe=14, bal=10, col=20, profile=1, bevel=1, weighted=True,
                   blocks=True, louvers=True, dentils=False, modillions=True,
                   panels=True, erosion=0.6, sweep_step=0.5, shader=1, plants=0.6,
                   hardware=True, interior=True, stair_slices=3, cable_res=10),
    "HIGH": dict(arc=16, lathe=20, bal=14, col=32, profile=2, bevel=2, weighted=True,
                 blocks=True, louvers=True, dentils=True, modillions=True,
                 panels=True, erosion=1.0, sweep_step=0.3, shader=2, plants=1.0,
                 hardware=True, interior=True, stair_slices=5, cable_res=16),
    "ULTRA": dict(arc=24, lathe=28, bal=20, col=48, profile=2, bevel=3, weighted=True,
                  blocks=True, louvers=True, dentils=True, modillions=True,
                  panels=True, erosion=1.0, sweep_step=0.18, shader=2, plants=1.6,
                  hardware=True, interior=True, stair_slices=7, cable_res=24),
}


# ============================================================================
#  SECTION 1 — CORE GEOMETRY TOOLKIT (pure python / numpy, no bpy.ops)
# ============================================================================

def frame_matrix(a, b, c, origin=(0.0, 0.0, 0.0)):
    """4x4 matrix whose columns are the local axes a, b, c and the origin."""
    m = Matrix.Identity(4)
    for i in range(3):
        m[i][0] = a[i]
        m[i][1] = b[i]
        m[i][2] = c[i]
        m[i][3] = origin[i]
    return m


def mat_trs(loc=(0.0, 0.0, 0.0), rot_z=0.0, scale=1.0, rot_x=0.0, rot_y=0.0):
    m = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot_z, 4, 'Z')
    if rot_y:
        m = m @ Matrix.Rotation(rot_y, 4, 'Y')
    if rot_x:
        m = m @ Matrix.Rotation(rot_x, 4, 'X')
    if scale != 1.0:
        if isinstance(scale, (tuple, list)):
            s = Matrix.Identity(4)
            s[0][0], s[1][1], s[2][2] = scale
            m = m @ s
        else:
            m = m @ Matrix.Scale(scale, 4)
    return m


def area2d(pts):
    a = 0.0
    n = len(pts)
    for i in range(n):
        x0, y0 = pts[i][0], pts[i][1]
        x1, y1 = pts[(i + 1) % n][0], pts[(i + 1) % n][1]
        a += x0 * y1 - x1 * y0
    return 0.5 * a


def ccw(pts):
    pts = list(pts)
    return pts if area2d(pts) > 0 else pts[::-1]


def dedupe(pts, eps=1e-6, closed=True):
    out = []
    for p in pts:
        if not out or (Vector(p) - Vector(out[-1])).length > eps:
            out.append(tuple(p))
    if closed and len(out) > 2 and (Vector(out[0]) - Vector(out[-1])).length <= eps:
        out.pop()
    return out


def arc_points(cx, cy, r, a0, a1, n, z=None):
    """Points on a circular arc from angle a0 to a1 (radians), n segments."""
    n = max(1, int(n))
    out = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        if z is None:
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        else:
            out.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
    return out


def orient_outward(verts, faces, center=None):
    """Make every face of a convex-ish primitive point away from its center."""
    if center is None:
        c = Vector((0, 0, 0))
        for v in verts:
            c += Vector(v)
        center = c / max(1, len(verts))
    center = Vector(center)
    out = []
    for f in faces:
        n = Vector((0, 0, 0))
        fc = Vector((0, 0, 0))
        k = len(f)
        for i in range(k):
            a = Vector(verts[f[i]])
            b = Vector(verts[f[(i + 1) % k]])
            n.x += (a.y - b.y) * (a.z + b.z)
            n.y += (a.z - b.z) * (a.x + b.x)
            n.z += (a.x - b.x) * (a.y + b.y)
            fc += a
        fc /= k
        out.append(tuple(f) if n.dot(fc - center) >= 0 else tuple(reversed(f)))
    return out


def prim_box(x0, y0, z0, x1, y1, z1):
    if x0 > x1:
        x0, x1 = x1, x0
    if y0 > y1:
        y0, y1 = y1, y0
    if z0 > z1:
        z0, z1 = z1, z0
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
         (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (3, 0, 4, 7), (1, 2, 6, 5)]
    return v, f


def prim_chamfer_box(x0, y0, z0, x1, y1, z1, c, jitter=0.0, rng=None):
    """Box with chamfered edges (24 verts / 26 faces). Optional per-corner jitter."""
    if x0 > x1:
        x0, x1 = x1, x0
    if y0 > y1:
        y0, y1 = y1, y0
    if z0 > z1:
        z0, z1 = z1, z0
    c = min(c, (x1 - x0) * 0.45, (y1 - y0) * 0.45, (z1 - z0) * 0.45)
    if c <= 1e-4:
        return prim_box(x0, y0, z0, x1, y1, z1)
    verts = []
    idx = {}
    for sx in (0, 1):
        for sy in (0, 1):
            for sz in (0, 1):
                X = x1 if sx else x0
                Y = y1 if sy else y0
                Z = z1 if sz else z0
                dx = -c if sx else c
                dy = -c if sy else c
                dz = -c if sz else c
                j = (0.0, 0.0, 0.0)
                if jitter and rng is not None:
                    j = ((rng.random() - 0.5) * jitter, (rng.random() - 0.5) * jitter,
                         (rng.random() - 0.5) * jitter)
                idx[(sx, sy, sz, 'x')] = len(verts)
                verts.append((X + j[0], Y + dy + j[1], Z + dz + j[2]))
                idx[(sx, sy, sz, 'y')] = len(verts)
                verts.append((X + dx + j[0], Y + j[1], Z + dz + j[2]))
                idx[(sx, sy, sz, 'z')] = len(verts)
                verts.append((X + dx + j[0], Y + dy + j[1], Z + j[2]))
    faces = []
    ring = ((0, 0), (1, 0), (1, 1), (0, 1))
    for s in (0, 1):
        faces.append([idx[(s, a, b, 'x')] for (a, b) in ring])
        faces.append([idx[(a, s, b, 'y')] for (a, b) in ring])
        faces.append([idx[(a, b, s, 'z')] for (a, b) in ring])
    for sy in (0, 1):
        for sz in (0, 1):
            faces.append([idx[(0, sy, sz, 'y')], idx[(1, sy, sz, 'y')],
                          idx[(1, sy, sz, 'z')], idx[(0, sy, sz, 'z')]])
    for sx in (0, 1):
        for sz in (0, 1):
            faces.append([idx[(sx, 0, sz, 'x')], idx[(sx, 1, sz, 'x')],
                          idx[(sx, 1, sz, 'z')], idx[(sx, 0, sz, 'z')]])
    for sx in (0, 1):
        for sy in (0, 1):
            faces.append([idx[(sx, sy, 0, 'x')], idx[(sx, sy, 1, 'x')],
                          idx[(sx, sy, 1, 'y')], idx[(sx, sy, 0, 'y')]])
    for sx in (0, 1):
        for sy in (0, 1):
            for sz in (0, 1):
                faces.append([idx[(sx, sy, sz, 'x')], idx[(sx, sy, sz, 'y')], idx[(sx, sy, sz, 'z')]])
    center = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    return verts, orient_outward(verts, faces, center)


def prim_lathe(profile, seg, cap_bottom=True, cap_top=True, phase=0.0):
    """Surface of revolution around Z. profile: [(r, z)] from bottom to top."""
    prof = dedupe(profile, closed=False)
    seg = max(3, int(seg))
    cs = [(math.cos(phase + 2 * math.pi * j / seg), math.sin(phase + 2 * math.pi * j / seg))
          for j in range(seg)]
    verts = []
    for (r, z) in prof:
        r = max(r, 1e-4)
        for (c, s) in cs:
            verts.append((r * c, r * s, z))
    faces = []
    n = len(prof)
    for i in range(n - 1):
        a = i * seg
        b = (i + 1) * seg
        for j in range(seg):
            j1 = (j + 1) % seg
            faces.append((a + j, a + j1, b + j1, b + j))
    if cap_bottom:
        faces.append(tuple(reversed(range(seg))))
    if cap_top:
        faces.append(tuple(range((n - 1) * seg, n * seg)))
    return verts, faces


def prim_prism(poly, depth, z0=0.0, cap=True):
    """Extrude a 2D polygon (x, y) along +Z from z0 to z0+depth."""
    poly = ccw(dedupe(poly))
    n = len(poly)
    verts = [(x, y, z0) for (x, y) in poly] + [(x, y, z0 + depth) for (x, y) in poly]
    faces = []
    if cap:
        faces.append(tuple(reversed(range(n))))
        faces.append(tuple(range(n, 2 * n)))
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    return verts, faces


def prim_loft(profiles, cs, cap=True):
    """Loft several corresponding 2D profiles placed at increasing c (= z) positions."""
    if area2d(profiles[0]) < 0:
        profiles = [p[::-1] for p in profiles]
    m = len(profiles[0])
    verts = []
    for prof, c in zip(profiles, cs):
        for (a, b) in prof:
            verts.append((a, b, c))
    faces = []
    L = len(cs)
    for i in range(L - 1):
        for k in range(m):
            k1 = (k + 1) % m
            faces.append((i * m + k, i * m + k1, (i + 1) * m + k1, (i + 1) * m + k))
    if cap:
        faces.append(tuple(reversed(range(m))))
        faces.append(tuple(range((L - 1) * m, L * m)))
    return verts, faces


def prim_cylinder_between(p0, p1, r, seg=8, cap=True):
    """Cylinder from p0 to p1 (used for bars, pipes, hinges)."""
    p0 = Vector(p0)
    p1 = Vector(p1)
    d = p1 - p0
    L = d.length
    if L < 1e-6:
        return [], []
    v, f = prim_lathe([(r, 0.0), (r, L)], seg, cap, cap)
    rot = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    m = Matrix.Translation(p0) @ rot
    return [tuple(m @ Vector(x)) for x in v], f


def path_frames(pts, closed, up=(0.0, 0.0, 1.0), miter_limit=3.0):
    P = [Vector(p) for p in pts]
    U = Vector(up)
    n = len(P)
    nseg = n if closed else n - 1
    seg_t = []
    for i in range(nseg):
        d = P[(i + 1) % n] - P[i]
        seg_t.append(d.normalized() if d.length > 1e-9 else Vector((1, 0, 0)))
    S = []
    for i in range(n):
        if closed:
            tp = seg_t[i - 1]
            tn = seg_t[i % nseg]
        else:
            tp = seg_t[i - 1] if i > 0 else seg_t[0]
            tn = seg_t[i] if i < n - 1 else seg_t[-1]
        sp = tp.cross(U)
        sn = tn.cross(U)
        sp = sp.normalized() if sp.length > 1e-9 else Vector((0, -1, 0))
        sn = sn.normalized() if sn.length > 1e-9 else sp
        s = sp + sn
        if s.length < 1e-6:
            s = sn.copy()
        else:
            s.normalize()
        k = 1.0 / max(s.dot(sp), 1.0 / miter_limit)
        S.append(s * k)
    return P, S, U


def prim_sweep(profile, pts, closed=False, up=(0.0, 0.0, 1.0), cap=True, erode=None):
    """Sweep a closed 2D profile [(o, z)] along a path.
    o = offset to the right of the travel direction (outward for CCW loops seen from +up),
    z = offset along 'up'. erode(i, k, o, z, s) may perturb profile points per path sample."""
    prof = ccw(dedupe(profile))
    pts = dedupe(pts, closed=closed)
    if len(pts) < 2:
        return [], []
    P, S, U = path_frames(pts, closed, up)
    m = len(prof)
    n = len(P)
    acc = [0.0]
    for i in range(1, n):
        acc.append(acc[-1] + (P[i] - P[i - 1]).length)
    verts = []
    for i in range(n):
        for k, (o, z) in enumerate(prof):
            if erode is not None:
                o, z = erode(i, k, o, z, acc[i])
            v = P[i] + S[i] * o + U * z
            verts.append((v.x, v.y, v.z))
    faces = []
    nseg = n if closed else n - 1
    for i in range(nseg):
        i1 = (i + 1) % n
        for k in range(m):
            k1 = (k + 1) % m
            faces.append((i * m + k, i1 * m + k, i1 * m + k1, i * m + k1))
    if cap and not closed:
        faces.append(tuple(range(m)))
        faces.append(tuple(reversed(range((n - 1) * m, n * m))))
    return verts, faces


def resample(pts, step, closed=False):
    """Subdivide long polyline segments so no segment is longer than 'step'."""
    if step <= 0:
        return list(pts)
    out = []
    n = len(pts)
    segs = n if closed else n - 1
    for i in range(segs):
        a = Vector(pts[i])
        b = Vector(pts[(i + 1) % n])
        L = (b - a).length
        k = max(1, int(math.ceil(L / step)))
        for j in range(k):
            out.append(tuple(a.lerp(b, j / k)))
    if not closed:
        out.append(tuple(pts[-1]))
    return out


class Path:
    """Arc-length parameterised polyline."""

    def __init__(self, pts):
        self.P = [Vector(p) for p in pts]
        self.acc = [0.0]
        for i in range(1, len(self.P)):
            self.acc.append(self.acc[-1] + (self.P[i] - self.P[i - 1]).length)
        self.length = self.acc[-1]

    def at(self, s):
        s = min(max(s, 0.0), self.length)
        for i in range(1, len(self.P)):
            if self.acc[i] >= s - 1e-9:
                a, b = self.P[i - 1], self.P[i]
                seg = self.acc[i] - self.acc[i - 1]
                t = 0.0 if seg < 1e-9 else (s - self.acc[i - 1]) / seg
                d = b - a
                return a.lerp(b, t), (d.normalized() if d.length > 1e-9 else Vector((1, 0, 0)))
        d = self.P[-1] - self.P[-2]
        return self.P[-1].copy(), d.normalized()

    def sub(self, s0, s1):
        out = [tuple(self.at(s0)[0])]
        for i, a in enumerate(self.acc):
            if s0 + 1e-6 < a < s1 - 1e-6:
                out.append(tuple(self.P[i]))
        out.append(tuple(self.at(s1)[0]))
        return out

    def project(self, p):
        p = Vector((p[0], p[1], p[2] if len(p) > 2 else self.P[0].z))
        best = (1e18, 0.0)
        for i in range(1, len(self.P)):
            a, b = self.P[i - 1], self.P[i]
            d = b - a
            L2 = d.length_squared
            t = 0.0 if L2 < 1e-12 else max(0.0, min(1.0, (p - a).dot(d) / L2))
            q = a + d * t
            dist = (Vector((q.x, q.y)) - Vector((p.x, p.y))).length
            if dist < best[0]:
                best = (dist, self.acc[i - 1] + t * math.sqrt(L2))
        return best[1]


def subtract_rects(rect, holes):
    """rect/holes: (a0, a1, b0, b1). Returns rect minus all holes as rect list."""
    pieces = [rect]
    for h in holes:
        nxt = []
        for p in pieces:
            a0, a1, b0, b1 = p
            if h[0] >= a1 or h[1] <= a0 or h[2] >= b1 or h[3] <= b0:
                nxt.append(p)
                continue
            if h[0] > a0:
                nxt.append((a0, h[0], b0, b1))
            if h[1] < a1:
                nxt.append((h[1], a1, b0, b1))
            ma0, ma1 = max(a0, h[0]), min(a1, h[1])
            if h[2] > b0:
                nxt.append((ma0, ma1, b0, h[2]))
            if h[3] < b1:
                nxt.append((ma0, ma1, h[3], b1))
        pieces = nxt
    return pieces


def smooth_noise_1d(rng, n_terms=3):
    """Returns f(s)->[-1,1], a cheap smooth 1D noise built from random sines."""
    terms = [(rng.uniform(1.5, 9.0), rng.uniform(0, 6.283), rng.uniform(0.3, 1.0)) for _ in range(n_terms)]
    tot = sum(t[2] for t in terms)

    def f(s):
        return sum(a * math.sin(fr * s + ph) for (fr, ph, a) in terms) / tot
    return f


class MeshBuilder:
    """Accumulates geometry from many primitives and produces ONE Blender mesh.
    Each add() can carry a material name, a smooth flag and a per-vertex random value
    (stored in the 'arch_rand' attribute, used by shaders for per-block variation)."""

    def __init__(self, name):
        self.name = name
        self.chunks = []
        self.nv = 0
        self.faces = []
        self.fmat = []
        self.fsmooth = []
        self.vrand = []
        self.mats = []

    def slot(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def add(self, verts, faces, mat, smooth=False, rand=0.5, matrix=None):
        if not verts or not faces:
            return
        arr = np.asarray(verts, dtype=np.float64).reshape(-1, 3)
        if matrix is not None:
            R = np.array(matrix.to_3x3(), dtype=np.float64)
            t = np.array(matrix.translation, dtype=np.float64)
            arr = arr @ R.T + t
        base = self.nv
        self.chunks.append(arr)
        self.nv += arr.shape[0]
        if isinstance(mat, (list, tuple)):
            idxs = [self.slot(m) for m in mat]
        else:
            idxs = [self.slot(mat)] * len(faces)
        for f in faces:
            self.faces.append([base + i for i in f])
        self.fmat.extend(idxs)
        if isinstance(smooth, (list, tuple)):
            self.fsmooth.extend(smooth)
        else:
            self.fsmooth.extend([bool(smooth)] * len(faces))
        self.vrand.append(np.full(arr.shape[0], float(rand), dtype=np.float32))

    def empty(self):
        return not self.faces

    def build_mesh(self, name=None):
        name = name or self.name
        me = bpy.data.meshes.new(name)
        if self.empty():
            return me
        V = np.concatenate(self.chunks).astype(np.float32)
        sizes = np.fromiter((len(f) for f in self.faces), dtype=np.int32, count=len(self.faces))
        starts = np.zeros(len(sizes), dtype=np.int32)
        if len(sizes) > 1:
            starts[1:] = np.cumsum(sizes)[:-1]
        loops = np.fromiter((i for f in self.faces for i in f), dtype=np.int32, count=int(sizes.sum()))
        me.vertices.add(V.shape[0])
        me.vertices.foreach_set("co", V.ravel())
        me.loops.add(loops.shape[0])
        me.loops.foreach_set("vertex_index", loops)
        me.polygons.add(len(sizes))
        me.polygons.foreach_set("loop_start", starts)
        me.polygons.foreach_set("material_index", np.asarray(self.fmat, dtype=np.int32))
        me.polygons.foreach_set("use_smooth", np.asarray(self.fsmooth, dtype=bool))
        me.update(calc_edges=True)
        attr = me.attributes.new("arch_rand", 'FLOAT', 'POINT')
        attr.data.foreach_set("value", np.concatenate(self.vrand))
        me.validate(verbose=False, clean_customdata=False)
        box_uv(me)
        try:
            me.set_sharp_from_angle(angle=math.radians(38.0))
        except Exception:
            pass
        me.update()
        return me


def box_uv(me, scale=1.0):
    """World-scale box-projection UVs (metres) computed with numpy."""
    nl = len(me.loops)
    npoly = len(me.polygons)
    if nl == 0 or npoly == 0:
        return
    vi = np.empty(nl, dtype=np.int32)
    me.loops.foreach_get("vertex_index", vi)
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    lt = np.empty(npoly, dtype=np.int32)
    me.polygons.foreach_get("loop_total", lt)
    nrm = np.empty(npoly * 3, dtype=np.float32)
    me.polygons.foreach_get("normal", nrm)
    nrm = nrm.reshape(-1, 3)
    axis = np.argmax(np.abs(nrm), axis=1)
    la = np.repeat(axis, lt)
    p = co[vi]
    u = np.where(la == 0, p[:, 1], p[:, 0])
    v = np.where(la == 2, p[:, 1], p[:, 2])
    uv = np.stack([u * scale, v * scale], axis=1).astype(np.float32)
    layer = me.uv_layers.new(name="UVMap")
    if layer is not None:
        layer.data.foreach_set("uv", uv.ravel())


# ============================================================================
#  SECTION 2 — ARCHITECTURAL PROFILES (2D cross sections, (o, z) = (outward, up))
# ============================================================================

def quarter(cx, cz, r, a0, a1, n):
    return [(cx + r * math.cos(a), cz + r * math.sin(a))
            for a in [a0 + (a1 - a0) * i / max(1, n) for i in range(n + 1)]]


def profile_balcony_entablature(eb, st, detail):
    """Slab-edge entablature: architrave fascias + frieze + bed moulding + corona.
    z=0 is the balcony floor level; the profile hangs down to the beam bottom."""
    zb = -(st + eb)
    n = 3 if detail >= 2 else 2
    p = [(-0.14, zb), (0.0, zb), (0.0, zb + 0.10), (0.018, zb + 0.10),
         (0.018, zb + 0.21), (0.034, zb + 0.21), (0.034, -st + 0.02)]
    if detail >= 1:
        p += quarter(0.034, -st + 0.06, 0.04, -math.pi / 2, 0.0, n)       # ovolo bed moulding
        p += [(0.09, -st + 0.075), (0.09, -st + 0.095)]
        p += quarter(0.09, -st + 0.135, 0.04, -math.pi / 2, 0.0, n)
    else:
        p += [(0.074, -st + 0.02), (0.13, -st + 0.135)]
    p += [(0.205, -st + 0.15), (0.205, -0.06), (0.19, -0.05)]               # corona with drip
    p += [(0.22, -0.035), (0.22, 0.0), (0.19, 0.035), (-0.14, 0.035)]
    return p


def profile_roof_cornice(detail):
    """Main crowning cornice: frieze band, bed mouldings, deep corona, cyma recta.
    z=0 is the top of the roof slab."""
    n = 4 if detail >= 2 else 2
    p = [(-0.25, -0.78), (0.0, -0.78), (0.0, -0.64), (0.025, -0.64), (0.025, -0.40)]
    if detail >= 1:
        p += quarter(0.025, -0.34, 0.06, -math.pi / 2, 0.0, n)
        p += [(0.12, -0.33), (0.12, -0.30)]
    else:
        p += [(0.085, -0.40), (0.12, -0.30)]
    p += [(0.42, -0.27), (0.44, -0.27), (0.44, -0.03), (0.41, -0.025)]
    if detail >= 1:
        # cyma recta crown (S-curve)
        p += quarter(0.41, 0.045, 0.07, -math.pi / 2, -math.pi, n)[1:]
        p += quarter(0.27, 0.045, 0.07, 0.0, math.pi / 2, n)[1:]
    else:
        p += [(0.30, 0.115)]
    p += [(0.27, 0.16), (-0.25, 0.16)]
    return p


def profile_parapet(h, thick, detail):
    """Solid parapet (blocking course) with base and coping. z=0 at roof slab top."""
    p = [(-thick, 0.0), (0.0, 0.0), (0.0, 0.16)]
    p += [(0.0, h - 0.14), (0.03, h - 0.13), (0.05, h - 0.10), (0.05, h - 0.02), (0.03, h)]
    p += [(-thick - 0.03, h), (-thick - 0.05, h - 0.02), (-thick - 0.05, h - 0.10), (-thick, h - 0.13)]
    return p


def profile_string_course(h=0.18, proj=0.09):
    return [(-0.06, 0.0), (0.0, 0.0), (proj * 0.4, 0.03), (proj * 0.4, h * 0.45),
            (proj, h * 0.70), (proj, h), (-0.06, h)]


def profile_podium_band(height, n_bands, detail):
    """Banded rustication (horizontal V-joints) for the raised podium."""
    p = [(-0.25, 0.0), (0.05, 0.0), (0.05, 0.22), (0.035, 0.25)]
    bh = (height - 0.38) / max(1, n_bands)
    z = 0.25
    for i in range(n_bands):
        z0 = z
        z1 = z + bh
        p += [(0.035, z0 + 0.012), (0.04, z0 + 0.025)] if detail >= 1 else []
        p += [(0.04, z1 - 0.025), (0.035, z1 - 0.012)] if detail >= 1 else [(0.04, z1 - 0.015)]
        p += [(0.022, z1)]
        z = z1
    p += [(0.04, height - 0.13), (0.07, height - 0.10), (0.07, height - 0.03),
          (0.055, height), (-0.25, height)]
    return p


def profile_architrave(m, proj, detail):
    """Window/door surround. o=0 is the opening edge, o=m the outer edge."""
    if detail >= 1:
        return [(-0.03, 0.0), (m, 0.0), (m, proj * 0.55), (m - 0.02, proj * 0.75),
                (m - 0.035, proj * 0.75), (m - 0.05, proj), (m * 0.35, proj),
                (m * 0.3, proj * 0.8), (0.02, proj * 0.8), (0.0, proj * 0.6), (-0.03, proj * 0.6)]
    return [(-0.03, 0.0), (m, 0.0), (m, proj), (-0.03, proj)]


def profile_handrail(w, h):
    hw = w / 2
    return [(-hw + 0.02, 0.0), (hw - 0.02, 0.0), (hw, 0.03), (hw, h * 0.55), (hw - 0.015, h * 0.7),
            (hw - 0.04, h * 0.92), (hw - 0.07, h), (-hw + 0.07, h), (-hw + 0.04, h * 0.92),
            (-hw + 0.015, h * 0.7), (-hw, h * 0.55), (-hw, 0.03)]


def profile_base_rail(w, h):
    hw = w / 2
    return [(-hw, 0.0), (hw, 0.0), (hw, h * 0.6), (hw - 0.02, h * 0.8), (hw - 0.04, h),
            (-hw + 0.04, h), (-hw + 0.02, h * 0.8), (-hw, h * 0.6)]


def profile_cove(size):
    """Concave ceiling cove: o = away from wall, z = down from ceiling (negative)."""
    p = [(-0.02, 0.02), (size + 0.03, 0.02), (size + 0.03, -0.015), (size, -0.015)]
    p += quarter(size, -size - 0.015, size, math.pi / 2, math.pi, 6)[1:]
    p += [(0.0, -size - 0.04), (-0.02, -size - 0.04)]
    return p


def baluster_profile(H):
    """Classic vase baluster (turned part only), scaled to height H."""
    base = [(0.050, 0.00), (0.058, 0.015), (0.060, 0.03), (0.052, 0.045), (0.045, 0.05),
            (0.050, 0.065), (0.062, 0.10), (0.072, 0.17), (0.0755, 0.25), (0.072, 0.33),
            (0.062, 0.42), (0.048, 0.52), (0.036, 0.62), (0.030, 0.70), (0.028, 0.74),
            (0.034, 0.77), (0.042, 0.79), (0.042, 0.82), (0.034, 0.84), (0.032, 0.88),
            (0.040, 0.93), (0.048, 0.97), (0.050, 1.0)]
    k = H / 0.62
    return [(r * min(1.25, k), z * H) for (r, z) in base]


def column_profile(r, H, base_h, cap_h, detail):
    """Turned Tuscan column part between square plinth and abacus.
    Returns lathe profile [(radius, z)] with entasis. z from 0 (top of plinth)."""
    rt = r * 0.84
    p = []
    # base: torus + fillet + apophyge
    tor = r * 1.28
    th = base_h * 0.62
    n = 6 if detail >= 2 else 3
    for i in range(n + 1):
        a = -math.pi / 2 + math.pi * i / n
        p.append((r * 1.05 + (tor - r * 1.05) * math.cos(a), th / 2 + th / 2 * math.sin(a)))
    p += [(r * 1.08, th + 0.006), (r * 1.08, th + base_h * 0.12)]
    p += [(r * 1.01, th + base_h * 0.2), (r, base_h)]
    # shaft with entasis
    z0 = base_h
    z1 = H - cap_h
    ns = 10 if detail >= 2 else 5
    for i in range(1, ns + 1):
        t = i / ns
        rr = r if t < 0.33 else r - (r - rt) * ((t - 0.33) / 0.67) ** 1.3
        p.append((rr, z0 + (z1 - z0) * t))
    # astragal + fillet
    a_h = cap_h * 0.16
    p += [(rt * 1.06, z1 + 0.004), (rt * 1.12, z1 + a_h * 0.5), (rt * 1.06, z1 + a_h), (rt * 1.02, z1 + a_h + 0.004)]
    # necking
    zn = z1 + cap_h * 0.48
    p += [(rt, z1 + a_h + 0.01), (rt, zn)]
    if detail >= 1:   # annulets
        for i in range(3):
            zz = zn + i * cap_h * 0.045
            p += [(rt * 1.04 + i * 0.005, zz), (rt * 1.04 + i * 0.005, zz + cap_h * 0.03)]
    # echinus (quarter round)
    ze = zn + cap_h * 0.14
    ec = 5 if detail >= 2 else 2
    r0, dr = rt * 1.08, r * 1.32 - rt * 1.08
    dz = (H - cap_h * 0.18) - ze
    for i in range(ec + 1):
        a = (math.pi / 2) * i / ec          # convex quarter-round (ovolo)
        p.append((r0 + dr * math.sin(a), ze + dz * (1.0 - math.cos(a))))
    return dedupe(p, closed=False)


# ============================================================================
#  SECTION 3 — WALLS WITH REAL OPENINGS, BLOCK FACING, ARCH SPANDRELS
# ============================================================================

def opening_top(o):
    return o['v1'] + (o['u1'] - o['u0']) / 2 if o.get('arch') else o['v1']


def build_wall(mb, length, z0, z1, thick, openings, mat_ext, mat_int, matrix,
               arc_seg=12, rand=0.5, caps=(True, True, True, True)):
    """Wall slab in canonical space: u along +X (0..length), exterior face y=0 (normal -Y),
    interior face y=thick, z from z0 to z1. Openings get real reveals; arched openings get
    spandrel fills and a curved soffit. caps = (left, right, bottom, top)."""
    R = lambda x: round(x, 5)
    us = {R(0.0), R(length)}
    vs = {R(z0), R(z1)}
    ops = []
    for o in openings:
        u0, u1, v0, v1 = R(o['u0']), R(o['u1']), R(o['v0']), R(o['v1'])
        arch = bool(o.get('arch'))
        top = R(v1 + (u1 - u0) / 2) if arch else v1
        uc = R((u0 + u1) / 2)
        ops.append((u0, u1, v0, v1, top, arch, uc))
        us |= {u0, u1}
        vs |= {v0, top}
        if arch:
            us.add(uc)
            vs.add(v1)
    us = sorted(us)
    vs = sorted(vs)
    ui = {u: i for i, u in enumerate(us)}
    vi = {v: i for i, v in enumerate(vs)}
    verts = []
    vid = {}

    def gv(i, j, side):
        key = (i, j, side)
        if key not in vid:
            vid[key] = len(verts)
            verts.append((us[i], 0.0 if side == 0 else thick, vs[j]))
        return vid[key]

    faces = []
    mats = []

    def inside(uc, vc):
        for (u0, u1, v0, v1, top, arch, _) in ops:
            if u0 < uc < u1 and v0 < vc < top:
                return True
        return False

    nu, nv = len(us), len(vs)
    for i in range(nu - 1):
        for j in range(nv - 1):
            if inside((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2):
                continue
            faces.append((gv(i, j, 0), gv(i + 1, j, 0), gv(i + 1, j + 1, 0), gv(i, j + 1, 0)))
            mats.append(mat_ext)
            faces.append((gv(i, j, 1), gv(i, j + 1, 1), gv(i + 1, j + 1, 1), gv(i + 1, j, 1)))
            mats.append(mat_int)

    for (u0, u1, v0, v1, top, arch, uc) in ops:
        i0, i1 = ui[u0], ui[u1]
        j0 = vi[v0]
        jt = vi[top]
        jv = vi[v1]
        jj = jv if arch else jt
        for j in range(j0, jj):
            faces.append((gv(i0, j, 0), gv(i0, j, 1), gv(i0, j + 1, 1), gv(i0, j + 1, 0)))
            faces.append((gv(i1, j, 0), gv(i1, j + 1, 0), gv(i1, j + 1, 1), gv(i1, j, 1)))
            mats += [mat_ext, mat_ext]
        for i in range(i0, i1):
            faces.append((gv(i, j0, 0), gv(i + 1, j0, 0), gv(i + 1, j0, 1), gv(i, j0, 1)))
            mats.append(mat_ext)
            if not arch:
                faces.append((gv(i, jt, 0), gv(i, jt, 1), gv(i + 1, jt, 1), gv(i + 1, jt, 0)))
                mats.append(mat_ext)
        if arch:
            ic = ui[uc]
            r = (u1 - u0) / 2
            n = max(4, int(arc_seg)) * 2
            F, B = [], []
            for k in range(n + 1):
                if k == 0:
                    F.append(gv(i0, jv, 0)); B.append(gv(i0, jv, 1)); continue
                if k == n:
                    F.append(gv(i1, jv, 0)); B.append(gv(i1, jv, 1)); continue
                if k * 2 == n:
                    F.append(gv(ic, jt, 0)); B.append(gv(ic, jt, 1)); continue
                a = math.pi - math.pi * k / n
                x = uc + r * math.cos(a)
                z = v1 + r * math.sin(a)
                F.append(len(verts)); verts.append((x, 0.0, z))
                B.append(len(verts)); verts.append((x, thick, z))
            h = n // 2
            for side, A in ((0, F), (1, B)):
                left = A[:h + 1] + [gv(i, jt, side) for i in range(ic - 1, i0 - 1, -1)] + \
                    [gv(i0, j, side) for j in range(jt - 1, jv, -1)]
                right = [gv(i1, j, side) for j in range(jv, jt + 1)] + \
                    [gv(i, jt, side) for i in range(i1 - 1, ic, -1)] + A[h:n]
                if side == 0:
                    faces.append(tuple(left)); faces.append(tuple(right))
                    mats += [mat_ext, mat_ext]
                else:
                    faces.append(tuple(reversed(left))); faces.append(tuple(reversed(right)))
                    mats += [mat_int, mat_int]
            for k in range(n):
                faces.append((F[k], B[k], B[k + 1], F[k + 1]))
                mats.append(mat_ext)

    cl, cr, cb, ct = caps
    for j in range(nv - 1):
        if cl:
            faces.append((gv(0, j, 0), gv(0, j + 1, 0), gv(0, j + 1, 1), gv(0, j, 1))); mats.append(mat_ext)
        if cr:
            faces.append((gv(nu - 1, j, 0), gv(nu - 1, j, 1), gv(nu - 1, j + 1, 1), gv(nu - 1, j + 1, 0))); mats.append(mat_ext)
    for i in range(nu - 1):
        if ct:
            faces.append((gv(i, nv - 1, 0), gv(i + 1, nv - 1, 0), gv(i + 1, nv - 1, 1), gv(i, nv - 1, 1))); mats.append(mat_ext)
        if cb:
            faces.append((gv(i, 0, 0), gv(i, 0, 1), gv(i + 1, 0, 1), gv(i + 1, 0, 0))); mats.append(mat_ext)
    mb.add(verts, faces, mats, smooth=False, rand=rand, matrix=matrix)


def spandrel_polys(uc, v1, R, n):
    """Two corner regions between a semicircle of radius R and its bounding box (u, v)."""
    left = arc_points(uc, v1, R, math.pi, math.pi / 2, n) + [(uc - R, v1 + R)]
    right = arc_points(uc, v1, R, math.pi / 2, 0.0, n) + [(uc + R, v1 + R)]
    return [left, right]


WALL_PRISM = frame_matrix((1, 0, 0), (0, 0, 1), (0, -1, 0))   # (u, v) plane, extrude toward -Y


def build_block_facing(mb, u0, u1, v0, v1, holes, arches, mat, rng, matrix,
                       block_h=0.42, block_w=0.95, joint=0.014, depth=0.035, irregular=0.5, arc_n=8):
    """Ashlar facing: individually chamfered stone blocks in running bond, clipped around
    openings. arches: list of (uc, v1, R) for which spandrel plates fill the corners."""
    v = v0
    row = 0
    while v < v1 - 0.06:
        h = block_h * rng.uniform(0.92, 1.08)
        if v1 - (v + h) < block_h * 0.45:
            h = v1 - v
        u = u0
        first = True
        while u < u1 - 0.03:
            w = block_w * rng.uniform(0.75, 1.3)
            if first and row % 2 == 1:
                w *= 0.5
            first = False
            if u1 - (u + w) < 0.28:
                w = u1 - u
            rect = (u + joint / 2, u + w - joint / 2, v + joint / 2, v + h - joint / 2)
            for (a0, a1, b0, b1) in subtract_rects(rect, holes):
                if a1 - a0 < 0.07 or b1 - b0 < 0.07:
                    continue
                d = depth * (1.0 + (rng.random() - 0.5) * 0.6 * irregular)
                ch = 0.005 + 0.012 * rng.random() * (0.4 + irregular)
                bv, bf = prim_chamfer_box(a0, -d, b0, a1, 0.004, b1, ch,
                                          jitter=0.006 * irregular, rng=rng)
                mb.add(bv, bf, mat, rand=rng.random(), matrix=matrix)
            u += w
        v += h
        row += 1
    for (uc, vs, R) in arches:
        for poly in spandrel_polys(uc, vs, R, arc_n):
            pv, pf = prim_prism(poly, depth * 0.9, z0=-0.004)
            mb.add(pv, pf, mat, rand=rng.random(), matrix=matrix @ WALL_PRISM)


def build_quoins(mb, u_corner, direction, v0, v1, mat, rng, matrix, h=0.42, long=0.75, short=0.45,
                 depth=0.04, irregular=0.5):
    """Alternating long/short corner stones on one wall face (direction=+1 grows into +u)."""
    v = v0
    i = 0
    while v < v1 - 0.1:
        hh = min(h, v1 - v)
        w = long if i % 2 == 0 else short
        a0 = u_corner if direction > 0 else u_corner - w
        a1 = u_corner + w if direction > 0 else u_corner
        bv, bf = prim_chamfer_box(a0, -depth, v + 0.008, a1, 0.004, v + hh - 0.008,
                                  0.012 + 0.01 * rng.random(), jitter=0.006 * irregular, rng=rng)
        mb.add(bv, bf, mat, rand=rng.random(), matrix=matrix)
        v += hh
        i += 1


# ============================================================================
#  SECTION 4 — REUSABLE ARCHITECTURAL COMPONENTS
# ============================================================================

YZ_PRISM = frame_matrix((0, 1, 0), (0, 0, 1), (1, 0, 0))     # (y, z) section extruded along +X


def console_poly(d, h, curl=True):
    """S-scroll console/modillion side outline in (o = outward, z) with top at z=0."""
    pts = [(0.0, 0.0), (d, 0.0), (d, -0.035 * h / 0.2)]
    n = 8 if curl else 3
    for i in range(1, n + 1):
        t = i / n
        o = 0.03 + (d - 0.03) * (0.5 + 0.5 * math.cos(math.pi * t))
        z = -0.035 * h / 0.2 - (h - 0.035 * h / 0.2) * t
        pts.append((o, z))
    pts.append((0.0, -h))
    return pts


def add_console(mb, d, h, w, mat, frame, rand=0.5):
    """Console whose local frame is (a = outward, b = up, c = along wall)."""
    pv, pf = prim_prism(console_poly(d, h), w, z0=-w / 2)
    mb.add(pv, pf, mat, rand=rand, matrix=frame)
    # small scroll volute discs on each side
    if w > 0.07:
        for side in (-1, 1):
            cv, cf = prim_lathe([(0.0001, 0.0), (h * 0.16, 0.0), (h * 0.16, 0.012), (0.0001, 0.012)], 10)
            m = frame @ Matrix.Translation((0.05, -h * 0.82, (w / 2) if side > 0 else (-w / 2 - 0.012)))
            mb.add(cv, cf, mat, rand=rand, matrix=m)


def wall_console_frame(u, y_face, z, outward=(0, -1, 0)):
    """Frame for consoles on a canonical wall (exterior toward -Y)."""
    a = Vector(outward)
    b = Vector((0, 0, 1))
    c = a.cross(b)
    return frame_matrix(a, b, c, (u, y_face, z))


def build_leaf(mb, lw, lh, th, style, paint, glass, metal, rng, q, sign=1, damage=0.0):
    """One timber door/window leaf. Hinge at x=0, leaf toward sign*x, y in [0, th]."""
    def bx(x0, y0, z0, x1, y1, z1, mat, ch=0.0, r=None):
        X0, X1 = sorted((sign * x0, sign * x1))
        if ch > 0:
            v, f = prim_chamfer_box(X0, y0, z0, X1, y1, z1, ch)
        else:
            v, f = prim_box(X0, y0, z0, X1, y1, z1)
        mb.add(v, f, mat, rand=rng.random() if r is None else r)

    sw = min(0.085, lw * 0.22)
    br, tr, lr = 0.17, 0.09, 0.11
    zl = lh * 0.40
    leaf_r = rng.random()
    bx(0, 0, 0, sw, th, lh, paint, 0.006, leaf_r)                 # hinge stile
    bx(lw - sw, 0, 0, lw, th, lh, paint, 0.006, leaf_r)           # lock stile
    bx(sw, 0, 0, lw - sw, th, br, paint, 0.005, leaf_r)           # bottom rail
    bx(sw, 0, lh - tr, lw - sw, th, lh, paint, 0.005, leaf_r)     # top rail
    bx(sw, 0, zl - lr / 2, lw - sw, th, zl + lr / 2, paint, 0.005, leaf_r)  # lock rail
    # lower raised panel
    pz0, pz1 = br, zl - lr / 2
    bx(sw, th * 0.35, pz0, lw - sw, th * 0.65, pz1, paint, 0, leaf_r)
    for (y0, y1) in ((th * 0.2, th * 0.36), (th * 0.64, th * 0.8)):
        bx(sw + 0.035, y0, pz0 + 0.035, lw - sw - 0.035, y1, pz1 - 0.035, paint, 0.012, leaf_r)
    uz0, uz1 = zl + lr / 2, lh - tr
    if style == 'LOUVER' and q['louvers']:
        pitch = 0.058
        n = max(2, int((uz1 - uz0) / pitch))
        pitch = (uz1 - uz0) / n
        ang = math.radians(rng.uniform(30, 45))
        xa, xb = sorted((sign * sw, sign * (lw - sw)))
        for i in range(n):
            if damage > 0 and rng.random() < 0.06 * damage:
                continue                                     # missing slat
            zc = uz0 + pitch * (i + 0.5)
            c, s = math.cos(ang), math.sin(ang)
            hw, ht = 0.032, 0.0045
            poly = [(th / 2 + (-hw) * c - (-ht) * s, zc + (-hw) * s + (-ht) * c),
                    (th / 2 + hw * c - (-ht) * s, zc + hw * s + (-ht) * c),
                    (th / 2 + hw * c - ht * s, zc + hw * s + ht * c),
                    (th / 2 + (-hw) * c - ht * s, zc + (-hw) * s + ht * c)]
            pv, pf = prim_prism(poly, xb - xa, z0=xa)
            mb.add(pv, pf, paint, rand=leaf_r, matrix=YZ_PRISM)
    elif style == 'GLAZED':
        bx(sw, th * 0.45, uz0, lw - sw, th * 0.55, uz1, glass, 0, rng.random())
        mw = 0.022
        cols = 2 if lw > 0.45 else 1
        rows = 3
        for i in range(1, cols):
            x = sw + (lw - 2 * sw) * i / cols
            bx(x - mw / 2, th * 0.25, uz0, x + mw / 2, th * 0.75, uz1, paint, 0, leaf_r)
        for j in range(1, rows):
            z = uz0 + (uz1 - uz0) * j / rows
            bx(sw, th * 0.25, z - mw / 2, lw - sw, th * 0.75, z + mw / 2, paint, 0, leaf_r)
    else:   # upper raised panel(s)
        n_p = 2 if (uz1 - uz0) > 1.2 else 1
        for k in range(n_p):
            a = uz0 + (uz1 - uz0) * k / n_p
            b = uz0 + (uz1 - uz0) * (k + 1) / n_p
            if k > 0:
                bx(sw, 0, a - 0.04, lw - sw, th, a + 0.04, paint, 0.004, leaf_r)
            bx(sw, th * 0.35, a, lw - sw, th * 0.65, b, paint, 0, leaf_r)
            for (y0, y1) in ((th * 0.2, th * 0.36), (th * 0.64, th * 0.8)):
                bx(sw + 0.035, y0, a + 0.05, lw - sw - 0.035, y1, b - 0.05, paint, 0.012, leaf_r)
    if q['hardware']:
        for zh in (0.25, lh * 0.5, lh - 0.25):
            cv, cf = prim_cylinder_between((0, th * 0.5, zh - 0.05), (0, th * 0.5, zh + 0.05), 0.011, 8)
            mb.add(cv, cf, metal, smooth=True, rand=rng.random())
        hx = sign * (lw - 0.05)
        for (yy, dy) in ((-0.004, -0.06), (th + 0.004, 0.06)):
            cv, cf = prim_cylinder_between((hx, yy, zl), (hx, yy + dy * 0.25, zl), 0.022, 10)
            mb.add(cv, cf, metal, smooth=True)
            cv, cf = prim_cylinder_between((hx, yy + dy * 0.25, zl), (hx - sign * 0.11, yy + dy * 0.3, zl), 0.008, 6)
            mb.add(cv, cf, metal, smooth=True)


def build_joinery(mb, w, h, arch, style, paint, frame_mat, glass, stained, metal, rng, q,
                  open_angle=0.0, frame_y=0.12, damage=0.0, leaves=2, two_angles=None):
    """Complete opening joinery in canonical opening space: x centred, z=0 at threshold,
    exterior toward -Y. Frame, transom, fanlight with radial stained glass, leaves, hardware."""
    fw, fd = 0.075, 0.08
    y0, y1 = frame_y, frame_y + fd
    hw = w / 2
    v, f = prim_chamfer_box(-hw, y0, 0, -hw + fw, y1, h, 0.006); mb.add(v, f, frame_mat)
    v, f = prim_chamfer_box(hw - fw, y0, 0, hw, y1, h, 0.006); mb.add(v, f, frame_mat)
    if arch:
        r = hw
        tz0, tz1 = h - 0.05, h + 0.05
        v, f = prim_chamfer_box(-hw, y0 - 0.01, tz0, hw, y1 + 0.01, tz1, 0.008); mb.add(v, f, frame_mat)
        n = max(8, q['arc'] * 2)
        arc = [(r * math.cos(a), y0, h + r * math.sin(a)) for a in [math.pi * i / n for i in range(n + 1)]]
        sv, sf = prim_sweep([(-fw, 0.0), (0.0, 0.0), (0.0, -fd), (-fw, -fd)], arc, up=(0, -1, 0))
        mb.add(sv, sf, frame_mat, smooth=True)
        # stained-glass fanlight (medio punto)
        ro = r - fw + 0.01
        ri = ro * 0.36
        nsec = 7 if w > 1.1 else 5
        gy = y0 + fd * 0.45
        for k in range(nsec):
            a0, a1 = math.pi * k / nsec, math.pi * (k + 1) / nsec
            outer = arc_points(0, tz1, ro, a0, a1, max(2, n // nsec))
            inner = arc_points(0, tz1, ri, a1, a0, 2)
            poly = [(x, z) for (x, z) in outer + inner]
            if tz1 > h:
                poly = [(x, max(z, tz1)) for (x, z) in poly]
            pv, pf = prim_prism(poly, 0.008, z0=-(gy + 0.008))
            mb.add(pv, pf, stained, rand=rng.random(), matrix=WALL_PRISM)
        hub = arc_points(0, tz1, ri, 0.0, math.pi, 8)
        pv, pf = prim_prism(hub, 0.008, z0=-(gy + 0.008))
        mb.add(pv, pf, stained, rand=rng.random(), matrix=WALL_PRISM)
        # muntins
        for k in range(1, nsec):
            a = math.pi * k / nsec
            p0 = Vector((ri * math.cos(a), gy + 0.004, tz1 + ri * math.sin(a)))
            p1 = Vector((ro * math.cos(a), gy + 0.004, tz1 + ro * math.sin(a)))
            cv, cf = prim_cylinder_between(p0, p1, 0.012, 4)
            mb.add(cv, cf, frame_mat)
        ia = [(ri * math.cos(a), gy - 0.008, tz1 + ri * math.sin(a)) for a in [math.pi * i / 12 for i in range(13)]]
        sv, sf = prim_sweep([(-0.012, 0.0), (0.012, 0.0), (0.012, -0.024), (-0.012, -0.024)], ia, up=(0, -1, 0))
        mb.add(sv, sf, frame_mat, smooth=True)
        lh = tz0 - 0.01
    else:
        v, f = prim_chamfer_box(-hw, y0, h - fw, hw, y1, h, 0.006); mb.add(v, f, frame_mat)
        lh = h - fw - 0.005
    # leaves
    inner_w = w - 2 * fw
    n_leaves = leaves if inner_w > 0.7 else 1
    lw = inner_w / n_leaves - 0.004
    th = 0.048
    hy = y0 + fd * 0.5
    angles = two_angles or (open_angle, open_angle)
    for k in range(n_leaves):
        sub = MeshBuilder("leaf")
        sign = 1 if k == 0 else -1
        build_leaf(sub, lw, lh - 0.01, th, style, paint, glass, metal, rng, q, sign=sign, damage=damage)
        hx = -hw + fw if k == 0 else hw - fw
        ang = angles[k] if k < len(angles) else angles[0]
        m = Matrix.Translation((hx, hy, 0.01)) @ Matrix.Rotation(sign * math.radians(ang), 4, 'Z')
        _merge_builder(mb, sub, m)


def _merge_builder(dst, src, matrix=None):
    if src.empty():
        return
    V = np.concatenate(src.chunks)
    R = np.concatenate(src.vrand)
    # split back into faces with their material names
    names = [src.mats[i] for i in src.fmat]
    base_faces = src.faces
    if matrix is not None:
        Rm = np.array(matrix.to_3x3(), dtype=np.float64)
        t = np.array(matrix.translation, dtype=np.float64)
        V = V @ Rm.T + t
    off = dst.nv
    dst.chunks.append(V)
    dst.nv += V.shape[0]
    for f, nm, sm in zip(base_faces, names, src.fsmooth):
        dst.faces.append([off + i for i in f])
        dst.fmat.append(dst.slot(nm))
        dst.fsmooth.append(sm)
    dst.vrand.append(R)


def build_grille(mb, w, h, y, metal, rng, spacing=0.12, arch=False):
    """Wrought-iron window grille (reja) in canonical opening space."""
    n = max(2, int(w / spacing))
    for i in range(n + 1):
        x = -w / 2 + w * i / n
        cv, cf = prim_cylinder_between((x, y, -0.02), (x, y, h + 0.02), 0.0095, 6)
        mb.add(cv, cf, metal, smooth=True, rand=rng.random())
    for z in (0.12, h * 0.5, h - 0.12):
        v, f = prim_box(-w / 2 - 0.02, y - 0.012, z - 0.022, w / 2 + 0.02, y + 0.012, z + 0.022)
        mb.add(v, f, metal)
    # little scroll rings in the top band
    for i in range(n):
        x = -w / 2 + w * (i + 0.5) / n
        ring = [(x + 0.04 * math.cos(a), y, h - 0.24 + 0.04 * math.sin(a)) for a in [2 * math.pi * k / 10 for k in range(10)]]
        sv, sf = prim_sweep([(-0.005, -0.005), (0.005, -0.005), (0.005, 0.005), (-0.005, 0.005)], ring,
                            closed=True, up=(0, -1, 0))
        mb.add(sv, sf, metal, smooth=True)


def build_balconette(mb, w, depth, stone, metal, rng, q, frame=None):
    """Small Havana balcony: moulded stone slab on two consoles + iron railing.
    Canonical opening space (z=0 = door threshold, exterior toward -Y)."""
    sw = w + 0.5
    v, f = prim_chamfer_box(-sw / 2, -depth, -0.13, sw / 2, 0.05, 0.0, 0.02)
    mb.add(v, f, stone, rand=rng.random(), matrix=frame)
    v, f = prim_chamfer_box(-sw / 2 + 0.04, -depth + 0.04, -0.17, sw / 2 - 0.04, 0.0, -0.13, 0.012)
    mb.add(v, f, stone, rand=rng.random(), matrix=frame)
    for x in (-sw / 2 + 0.14, sw / 2 - 0.14):
        cf_ = wall_console_frame(x, 0.0, -0.17)
        add_console(mb, depth - 0.1, 0.42, 0.11, stone, (frame or Matrix.Identity(4)) @ cf_, rng.random())
    # railing
    rh = 0.95
    yb = -depth + 0.06
    pts = [(-sw / 2 + 0.06, 0.0), (-sw / 2 + 0.06, yb), (sw / 2 - 0.06, yb), (sw / 2 - 0.06, 0.0)]
    for z, r in ((0.05, 0.012), (rh, 0.018), (rh - 0.12, 0.01)):
        path = [(x, y, z) for (x, y) in pts]
        sv, sf = prim_sweep([(-r, -r), (r, -r), (r, r), (-r, r)], path)
        mb.add(sv, sf, metal, rand=rng.random(), matrix=frame)
    pth = Path([(x, y, 0) for (x, y) in pts])
    n = int(pth.length / 0.11)
    for i in range(1, n):
        p, t = pth.at(pth.length * i / n)
        cv, cf = prim_cylinder_between((p.x, p.y, 0.05), (p.x, p.y, rh), 0.0075, 6)
        mb.add(cv, cf, metal, smooth=True, rand=rng.random(), matrix=frame)


def build_baluster_mesh(H, seg):
    """Returns verts/faces of one baluster (blocks + turned shaft), base at z=0, total H."""
    hb, ht = 0.06, 0.045
    verts, faces = [], []
    v, f = prim_chamfer_box(-0.058, -0.058, 0, 0.058, 0.058, hb, 0.006)
    verts += v; faces += f
    lv, lf = prim_lathe([(r, z + hb) for (r, z) in baluster_profile(H - hb - ht)], seg, False, False)
    o = len(verts)
    verts += lv; faces += [tuple(i + o for i in fc) for fc in lf]
    v, f = prim_chamfer_box(-0.054, -0.054, H - ht, 0.054, 0.054, H, 0.005)
    o = len(verts)
    verts += v; faces += [tuple(i + o for i in fc) for fc in f]
    nf = len(faces)
    smooth = [False] * 26 + [True] * len(lf) + [False] * (nf - 26 - len(lf))
    return verts, faces, smooth


def build_broken_baluster(H, seg, rng):
    hb = 0.06
    verts, faces = prim_chamfer_box(-0.058, -0.058, 0, 0.058, 0.058, hb, 0.006)
    prof = [(r, z + hb) for (r, z) in baluster_profile(H - hb - 0.045)]
    cut = rng.uniform(0.2, 0.5) * len(prof)
    prof = prof[:max(3, int(cut))]
    lv, lf = prim_lathe(prof, seg, False, True)
    # jagged break
    top_ring = len(prof) - 1
    for j in range(seg):
        i = top_ring * seg + j
        x, y, z = lv[i]
        lv[i] = (x, y, z + rng.uniform(-0.03, 0.02))
    o = len(verts)
    verts += lv
    faces += [tuple(i + o for i in fc) for fc in lf]
    return verts, faces


def build_balustrade(mb, path_pts, stops, stone, rng, q, spacing=0.21, height=0.95,
                     damage=0.0, erosion_amp=0.0, missing_rate=0.0, post_w=0.34, finials=False):
    """Stone balustrade along an arbitrary (possibly curved or sloped) path.
    stops: list of dict(s=arc-length, kind='column'|'post'|'newel'|'wall', half=clearance).
    Balusters are individually turned meshes placed per segment between stops."""
    P = Path(path_pts)
    if P.length < 0.2:
        return
    base_h, rail_h = 0.14, 0.15
    bal_H = height - base_h - rail_h
    bv, bf, bsm = build_baluster_mesh(bal_H, q['bal'])
    stops = sorted(stops, key=lambda s: s['s'])
    en = smooth_noise_1d(rng, 3)

    def eroder(amp):
        if amp <= 0:
            return None

        def e(i, k, o, z, s):
            n = en(s * 1.7 + k * 0.37)
            return o - abs(n) * amp * (1 if abs(o) > 0.05 else 0.2), z - max(0.0, n) * amp * 0.6
        return e

    for a, b in zip(stops[:-1], stops[1:]):
        s0 = a['s'] + a['half']
        s1 = b['s'] - b['half']
        if s1 - s0 < 0.12:
            continue
        pts = P.sub(s0, s1)
        if q['sweep_step'] > 0:
            pts = resample(pts, q['sweep_step'])
        sv, sf = prim_sweep(profile_base_rail(0.27, base_h), pts, erode=eroder(erosion_amp))
        mb.add(sv, sf, stone, rand=rng.random())
        top_pts = [(x, y, z + base_h + bal_H) for (x, y, z) in pts]
        sv, sf = prim_sweep(profile_handrail(0.30, rail_h), top_pts, erode=eroder(erosion_amp))
        mb.add(sv, sf, stone, smooth=True, rand=rng.random())
        count = max(1, int(round((s1 - s0) / spacing)))
        for i in range(count):
            s = s0 + (i + 0.5) * (s1 - s0) / count
            p, t = P.at(s)
            ang = math.atan2(t.y, t.x)
            tilt = (rng.random() - 0.5) * 0.02 * damage
            m = mat_trs((p.x, p.y, p.z + base_h), ang, rot_x=tilt)
            if missing_rate > 0 and rng.random() < missing_rate:
                if rng.random() < 0.5:
                    vv, ff = build_broken_baluster(bal_H, q['bal'], rng)
                    mb.add(vv, ff, stone, smooth=True, rand=rng.random(), matrix=m)
                continue
            mb.add(bv, bf, stone, smooth=bsm, rand=rng.random(), matrix=m)
    for st in stops:
        if st['kind'] not in ('post', 'newel', 'wall'):
            continue
        p, t = P.at(st['s'])
        ang = math.atan2(t.y, t.x)
        m = mat_trs((p.x, p.y, p.z), ang)
        pw = post_w if st['kind'] != 'wall' else post_w * 0.7
        ph = height + (0.06 if st['kind'] == 'newel' else 0.0)
        v, f = prim_chamfer_box(-pw / 2 - 0.03, -pw / 2 - 0.03, 0, pw / 2 + 0.03, pw / 2 + 0.03, 0.12, 0.015)
        mb.add(v, f, stone, rand=rng.random(), matrix=m)
        v, f = prim_chamfer_box(-pw / 2, -pw / 2, 0.12, pw / 2, pw / 2, ph - 0.08, 0.012,
                                jitter=0.006 * damage, rng=rng)
        mb.add(v, f, stone, rand=rng.random(), matrix=m)
        if q['profile'] >= 1:
            # recessed panel frame on the outer faces
            for sgn in (-1, 1):
                v, f = prim_box(-pw / 2 + 0.05, sgn * (pw / 2) - 0.008, 0.22, pw / 2 - 0.05, sgn * (pw / 2) + 0.004, ph - 0.2)
                mb.add(v, f, stone, rand=rng.random(), matrix=m)
        v, f = prim_chamfer_box(-pw / 2 - 0.04, -pw / 2 - 0.04, ph - 0.08, pw / 2 + 0.04, pw / 2 + 0.04, ph, 0.02)
        mb.add(v, f, stone, rand=rng.random(), matrix=m)
        if st['kind'] == 'newel' and finials:
            prof = [(0.09, 0.0), (0.10, 0.03), (0.05, 0.06), (0.045, 0.09), (0.09, 0.15), (0.12, 0.22),
                    (0.11, 0.29), (0.07, 0.34), (0.02, 0.37)]
            lv, lf = prim_lathe([(r, z + ph) for (r, z) in prof], q['lathe'])
            mb.add(lv, lf, stone, smooth=True, rand=rng.random(), matrix=m)


def step_profile(y0, y1, z0, z1, nose, wear):
    """Side outline (y, z) of one stone step with a worn bullnose (fixed vertex count)."""
    ch = 0.004 + 0.035 * wear
    dip = 0.012 * wear
    nh = 0.045
    return [(y1, z0), (y1, z1), (y0 + 0.06, z1 - dip * 0.4), (y0 - nose + ch, z1 - dip),
            (y0 - nose + ch * 0.25, z1 - ch * 0.75 - dip), (y0 - nose, z1 - ch - dip),
            (y0 - nose, z1 - nh), (y0, z1 - nh - 0.012), (y0, z0)]


def build_stair_flight(mb, width, n_risers, rise, tread, stone, rng, q, wear=0.5,
                       irregular=0.5, matrix=None, nose=0.03, include_top=False):
    """Canonical flight: x in [-w/2, w/2], climbing +Y from y=0, z from 0.
    Individually built steps lofted across their width so centre wear and chips read."""
    slices = q['stair_slices']
    n_steps = n_risers if include_top else n_risers - 1
    for k in range(n_steps):
        y0, y1 = k * tread, (k + 1) * tread
        z0, z1 = k * rise, (k + 1) * rise
        jz = (rng.random() - 0.5) * 0.008 * irregular
        sw = wear * rng.uniform(0.6, 1.2) * (1.0 - 0.5 * k / max(1, n_steps))
        chips = [(rng.uniform(-0.5, 0.5) * width, rng.uniform(0.3, 0.9)) for _ in range(rng.randint(0, 2))]
        xs = [-width / 2 + width * i / slices for i in range(slices + 1)]
        profs = []
        for x in xs:
            wv = sw * math.exp(-((2 * x / width) ** 2) * 2.5) if slices > 1 else sw * 0.4
            for (cx, ca) in chips:
                wv += ca * irregular * math.exp(-((x - cx) / 0.09) ** 2)
            wv = min(1.0, wv)
            profs.append(step_profile(y0, y1, z0, z1 + jz, nose, wv))
        lv, lf = prim_loft(profs, xs)
        mb.add(lv, lf, stone, rand=rng.random(), matrix=(matrix or Matrix.Identity(4)) @ YZ_PRISM)


def stair_nosing_z(y, rise, tread):
    """Height of the nosing line at canonical y (first nosing at y=0, z=rise)."""
    return rise + y * rise / tread


# ============================================================================
#  SECTION 5 — GENERATION CONTEXT, SCENE ORGANISATION, LAYOUT
# ============================================================================

import zlib
from types import SimpleNamespace

M = SimpleNamespace(
    plaster="AG_Plaster", plaster_wet="AG_PlasterWaterStained", limestone="AG_Limestone",
    stone="AG_StoneWeathered", masonry="AG_MasonryStained", wood_paint="AG_WoodPainted",
    wood_dark="AG_WoodDark", red="AG_PaintRed", yellow="AG_PaintYellow", metal="AG_MetalWeathered",
    glass="AG_Glass", stained="AG_GlassStained", grime="AG_Grime", concrete="AG_ConcreteMortar",
    brick="AG_BrickExposed", tile="AG_FloorTile", interior="AG_Interior", asphalt="AG_Asphalt",
    sidewalk="AG_Sidewalk", soil="AG_Soil", plant="AG_Plant", tank_green="AG_TankStriped",
    tank_blue="AG_PlasticBlue", cloth_blue="AG_ClothBlue", cloth_red="AG_ClothRed",
    rubber="AG_CableRubber", neighbor="AG_NeighborPlaster", roof="AG_RoofMembrane",
)


class GenContext:
    def __init__(self, scene, props, quality_key):
        self.scene = scene
        self.p = props
        self.qkey = quality_key
        q = dict(QUALITY[quality_key])
        gd = props.geometry_detail
        for k in ('arc', 'lathe', 'bal', 'col'):
            q[k] = max(4, int(round(q[k] * gd)))
        q['stair_slices'] = max(1, int(round(q['stair_slices'] * min(gd, 1.5))))
        self.q = q
        self.seed = props.seed
        self.warnings = []
        self.objects = []
        self.colls = {}
        self.root = None
        self.mats = {}
        self.t0 = time.time()
        self.origin_z = 0.0
        self.ledge_z0 = 5.6          # storey ledges used by the run-off streak shader (set from layout)
        self.ledge_period = 4.4

    def rng(self, tag):
        return random.Random((self.seed * 1000003) ^ zlib.crc32(tag.encode("utf-8")))

    def warn(self, msg):
        self.warnings.append(msg)
        print("[ArchGen] WARNING:", msg)

    def mat(self, name):
        if not self.p.use_materials:
            return None
        m = self.mats.get(name)
        if m is None:
            m = get_or_build_material(name, self)
            self.mats[name] = m
        return m

    # ------------------------------------------------------------------ objects
    def _finish(self, obj, coll, matrix):
        self.colls[coll].objects.link(obj)
        obj.parent = self.root
        if matrix is not None:
            obj.matrix_basis = matrix
        obj[TAG] = 1
        self.objects.append(obj)
        return obj

    def add_mesh(self, name, mb, coll, bevel=0.0, weighted=False, matrix=None):
        if mb.empty():
            return None
        me = mb.build_mesh(name)
        me[TAG] = 1
        for mname in mb.mats:
            me.materials.append(self.mat(mname))
        obj = bpy.data.objects.new(name, me)
        self._finish(obj, coll, matrix)
        if bevel > 0 and self.q['bevel'] > 0:
            mod = obj.modifiers.new("AG_Bevel", 'BEVEL')
            mod.width = bevel
            mod.segments = self.q['bevel']
            mod.limit_method = 'ANGLE'
            mod.angle_limit = math.radians(35)
            mod.use_clamp_overlap = True
        if weighted and self.q['weighted']:
            mod = obj.modifiers.new("AG_WeightedNormal", 'WEIGHTED_NORMAL')
            mod.keep_sharp = True
            mod.mode = 'FACE_AREA'
        return obj

    def add_instance(self, name, mesh, coll, matrix):
        obj = bpy.data.objects.new(name, mesh)
        return self._finish(obj, coll, matrix)

    def add_curve(self, name, splines, radius, mat, coll, resolution=4):
        cu = bpy.data.curves.new(name, 'CURVE')
        cu.dimensions = '3D'
        cu.bevel_depth = radius
        cu.bevel_resolution = 2
        cu.use_fill_caps = True
        cu.resolution_u = resolution
        for pts in splines:
            sp = cu.splines.new('POLY')
            sp.points.add(len(pts) - 1)
            for i, p in enumerate(pts):
                sp.points[i].co = (p[0], p[1], p[2], 1.0)
        cu.materials.append(self.mat(mat))
        cu[TAG] = 1
        obj = bpy.data.objects.new(name, cu)
        return self._finish(obj, coll, None)


def ensure_collections(ctx):
    scene = ctx.scene
    root = bpy.data.collections.get(ROOT_COLLECTION)
    if root is None:
        root = bpy.data.collections.new(ROOT_COLLECTION)
    if root.name not in scene.collection.children:
        scene.collection.children.link(root)
    root[TAG] = 1
    if ctx.p.separate_collections:
        for key in COLLECTION_KEYS:
            c = bpy.data.collections.get(key)
            if c is None:
                c = bpy.data.collections.new(key)
            if c.name not in root.children:
                root.children.link(c)
            c[TAG] = 1
            ctx.colls[key] = c
    else:
        c = bpy.data.collections.get(SINGLE_COLLECTION)
        if c is None:
            c = bpy.data.collections.new(SINGLE_COLLECTION)
        if c.name not in root.children:
            root.children.link(c)
        c[TAG] = 1
        for key in COLLECTION_KEYS:
            ctx.colls[key] = c


def delete_generated(scene=None):
    """Remove every object/collection/mesh/curve created by the generator."""
    removed = 0
    for obj in list(bpy.data.objects):
        if obj.get(TAG):
            data = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            removed += 1
            if data is not None and data.users == 0:
                if isinstance(data, bpy.types.Mesh):
                    bpy.data.meshes.remove(data)
                elif isinstance(data, bpy.types.Curve):
                    bpy.data.curves.remove(data)
                elif isinstance(data, bpy.types.Camera):
                    bpy.data.cameras.remove(data)
                elif isinstance(data, bpy.types.Light):
                    bpy.data.lights.remove(data)
    for coll in list(bpy.data.collections):
        if coll.get(TAG) and len(coll.all_objects) == 0:
            bpy.data.collections.remove(coll)
    for me in list(bpy.data.meshes):
        if me.get(TAG) and me.users == 0:
            bpy.data.meshes.remove(me)
    for cu in list(bpy.data.curves):
        if cu.get(TAG) and cu.users == 0:
            bpy.data.curves.remove(cu)
    return removed


def rounded_region(x0, x1, y0, y1, R, n):
    """CCW rectangle whose front-left corner (x0, y0) is rounded with radius R."""
    pts = []
    if R > 1e-3:
        pts += arc_points(x0 + R, y0 + R, R, math.pi, 1.5 * math.pi, n)
    else:
        pts.append((x0, y0))
    pts += [(x1, y0), (x1, y1), (x0, y1)]
    return dedupe(pts)


def front_line(inset, y_back, x_right, Rc, n, z=0.0):
    """Open path: down the left side at x=inset from y_back, around the rounded corner,
    then along the front at y=inset to x_right. Right side of travel = outside."""
    pts = [(inset, y_back, z)]
    r = Rc - inset
    if r > 0.05:
        pts += [(x, y, z) for (x, y) in arc_points(Rc, Rc, r, math.pi, 1.5 * math.pi, n)]
    else:
        pts.append((inset, inset, z))
    pts.append((x_right, inset, z))
    return dedupe(pts, closed=False)


def compute_layout(p, ctx):
    L = SimpleNamespace()
    L.W = p.building_width
    L.t = p.wall_thickness
    L.L1 = p.stair_height
    L.Hf1 = p.floor_height
    L.L2 = L.L1 + L.Hf1
    L.L3 = p.building_height
    if L.L3 < L.L2 + 3.2:
        L.L3 = L.L2 + 3.2
        ctx.warn("Building height raised to %.2f m to fit the upper storey" % L.L3)
    L.Hf2 = L.L3 - L.L2
    L.st, L.rst, L.eb, L.bw = 0.30, 0.35, 0.34, 0.44
    L.Pd = p.balcony_depth
    L.c_in = 0.30
    L.Rc = min(p.balcony_curvature, L.Pd - 0.2, L.W * 0.3)
    L.has_curve = L.Rc > L.c_in + 0.2
    if not L.has_curve:
        L.Rc = 0.0
    L.Bw = min(2.9, max(2.3, L.W * 0.19))
    L.Wl = L.W - L.Bw
    L.ct = 0.38
    # interior stair, needed depth
    L.n_int = int(math.ceil(L.Hf1 / 0.185))
    L.rise_int = L.Hf1 / L.n_int
    L.tread_int = 0.27
    L.run_int = (L.n_int - 1) * L.tread_int
    need = L.Pd + L.t + 1.0 + L.run_int + 1.6 + L.t
    L.D = p.building_depth
    if L.D < need:
        L.D = need
        ctx.warn("Building depth raised to %.2f m to fit the interior stair" % L.D)
    # columns
    L.col_r = p.column_radius
    if L.has_curve:
        ra = L.Rc - L.c_in
        ax = L.Rc - ra * math.cos(math.radians(45))
        arc_col = (ax, ax, math.radians(-45))
    else:
        arc_col = (L.c_in, L.c_in, 0.0)
    x_last = L.Wl - L.c_in
    n = max(2, p.column_count)
    ax0 = arc_col[0]
    span = x_last - ax0
    # the bay that receives the main stair is widened (as in the reference) so the
    # broad stair and its cheek walls fit between two columns
    xs_u = [ax0 + span * i / n for i in range(n + 1)]
    cand = list(range(1, n)) or [0]
    si = min(cand, key=lambda i: abs((xs_u[i] + xs_u[i + 1]) / 2 - L.W / 2))
    weights = [1.5 if i == si else 1.0 for i in range(n)]
    acc, xs = 0.0, [ax0]
    for wgt in weights:
        acc += wgt
        xs.append(ax0 + span * acc / sum(weights))
    L.stair_bay = (xs[si], xs[si + 1])
    xs = xs[1:]
    if L.has_curve and xs[0] < L.Rc + 0.25:
        ctx.warn("Columns are tight around the curve; consider fewer columns or smaller curvature")
    L.cols = [arc_col] + [(x, L.c_in, 0.0) for x in xs]
    L.lower_avail = L.L2 - L.st - L.eb - L.L1
    L.upper_avail = L.L3 - L.rst - L.eb - L.L2
    if p.column_height > 0.5 and p.column_height < L.lower_avail:
        ratio = p.column_height / L.lower_avail
    else:
        ratio = 1.0
        if p.column_height > L.lower_avail + 1e-3:
            ctx.warn("Column height clamped to the storey clear height (%.2f m)" % L.lower_avail)
    L.col_h_low = L.lower_avail * ratio
    L.col_h_up = L.upper_avail * ratio
    # main stair bay: straight bay closest to the facade centre
    bay = L.stair_bay
    L.stair_xc = (bay[0] + bay[1]) / 2
    max_sw = (bay[1] - bay[0]) - 2 * L.ct - 0.55
    L.stair_w = max(0.9, min(p.stair_width, max_sw))
    if p.stair_width > max_sw + 1e-3:
        ctx.warn("Stair width limited to %.2f m by the column spacing" % L.stair_w)
    L.n_r = max(3, int(round(L.L1 / 0.165)))
    L.rise = L.L1 / L.n_r
    L.tread = 0.31
    L.run = (L.n_r - 1) * L.tread
    L.side_x0 = L.Wl + L.ct
    L.side_x1 = L.W - L.t
    L.side_w = L.side_x1 - L.side_x0
    L.fence_y = -(L.run + 1.25)
    # openings on the loggia facade
    bay_c = [(L.cols[i][0] + L.cols[i + 1][0]) / 2 for i in range(len(L.cols) - 1)]
    nf = max(1, p.front_doors)
    if nf == len(bay_c):
        L.front_cx = bay_c
    else:
        L.front_cx = [0.9 + (L.Wl - 1.6) * (i + 0.5) / nf for i in range(nf)]
    spacing = min([b - a for a, b in zip(L.front_cx[:-1], L.front_cx[1:])] or [3.0])
    L.door_w_low = min(1.25, spacing - 0.55)
    L.door_w_up = min(1.15, spacing - 0.6)
    L.side_door_cx = (L.Wl + L.W - L.t) / 2
    clear_low = L.L2 - L.st - L.L1
    clear_up = L.L3 - L.rst - L.L2
    L.spring_low = min(2.95, clear_low - L.door_w_low / 2 - 0.5)
    L.spring_up = min(2.65, clear_up - L.door_w_up / 2 - 0.45)
    L.parapet_h = p.parapet_height
    L.cs = p.cornice_scale
    # loops and paths
    n_arc = ctx.q['arc']
    L.n_arc = n_arc
    L.footprint = rounded_region(0.0, L.W, 0.0, L.D, L.Rc, n_arc)
    L.loggia = rounded_region(0.0, L.W, 0.0, L.Pd, L.Rc, n_arc)
    L.podium = rounded_region(0.0, L.Wl, 0.0, L.Pd, L.Rc, n_arc)
    L.col_line = front_line(L.c_in, L.Pd, L.W - L.t, L.Rc, n_arc)
    return L


def loop3d(pts2d, z):
    return [(x, y, z) for (x, y) in pts2d]


# ============================================================================
#  SECTION 6 — BUILDING SECTIONS
# ============================================================================

def wall_frames(L):
    """Canonical-wall matrices for each wall (exterior face toward local -Y)."""
    W, D, t, Pd = L.W, L.D, L.t, L.Pd
    X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
    nX, nY = (-1, 0, 0), (0, -1, 0)
    return {
        'front': (frame_matrix(X, Y, Z, (0, Pd, 0)), W),
        'rear': (frame_matrix(nX, nY, Z, (W, D, 0)), W),
        'right': (frame_matrix(Y, nX, Z, (W, Pd + t, 0)), D - Pd - 2 * t),
        'left': (frame_matrix(nY, X, Z, (0, D - t, 0)), D - Pd - 2 * t),
        'end': (frame_matrix(Y, nX, Z, (W, 0, 0)), Pd),
    }


def plan_openings(ctx, L):
    """Decide every opening (position, size, style, paint, state) per wall."""
    p = ctx.p
    rng = ctx.rng("openings")
    walls = {k: [] for k in ('front', 'rear', 'right', 'left', 'end')}

    def state():
        r = rng.random()
        if r < 0.45:
            return 0.0
        if r < 0.75:
            return rng.uniform(12, 35)
        return rng.uniform(70, 100)

    paints_low = [M.red, M.red, M.wood_dark, M.red]
    for i, cx in enumerate(L.front_cx):
        w = L.door_w_low * rng.uniform(0.97, 1.02)
        walls['front'].append(dict(name="Door_Loggia_Lower_%02d" % (i + 1), u0=cx - w / 2, u1=cx + w / 2,
                                   v0=L.L1, v1=L.L1 + L.spring_low, arch=True, kind='door',
                                   style=rng.choice(['LOUVER', 'SOLID', 'LOUVER']),
                                   paint=paints_low[i % len(paints_low)], state=state()))
    walls['front'].append(dict(name="Door_Entrance_Yellow", u0=L.side_door_cx - 0.66, u1=L.side_door_cx + 0.66,
                               v0=L.L1, v1=L.L1 + min(3.35, L.L2 - L.st - L.L1 - 0.55), arch=False,
                               kind='entrance', style='SOLID', paint=M.yellow, state=92.0))
    ups = L.front_cx + [L.side_door_cx]
    for i, cx in enumerate(ups):
        w = L.door_w_up * rng.uniform(0.97, 1.02)
        walls['front'].append(dict(name="Door_Loggia_Upper_%02d" % (i + 1), u0=cx - w / 2, u1=cx + w / 2,
                                   v0=L.L2, v1=L.L2 + L.spring_up, arch=True, kind='door', style='LOUVER',
                                   paint=rng.choice([M.wood_dark, M.wood_dark, M.wood_paint]), state=state()))
    # end wall (inside face of upper loggia's right end) — window
    ew = min(0.95, L.Pd - 1.2)
    if ew > 0.5:
        walls['end'].append(dict(name="Window_EndWall_Upper", u0=L.Pd / 2 - ew / 2, u1=L.Pd / 2 + ew / 2,
                                 v0=L.L2 + 0.95, v1=L.L2 + 0.95 + 1.9, arch=False, kind='window',
                                 style='LOUVER', paint=M.wood_paint, state=state(), hood=True))
    # side walls
    for side in ('right', 'left'):
        length = L.D - L.Pd - 2 * L.t
        n = max(1, p.side_windows)
        for i in range(n):
            c = 0.9 + (length - 1.8) * (i + 0.5) / n
            w = 0.95
            walls[side].append(dict(name="Window_%s_Lower_%02d" % (side.title(), i + 1), u0=c - w / 2, u1=c + w / 2,
                                    v0=L.L1 + 0.85, v1=L.L1 + 0.85 + 2.15, arch=False, kind='window',
                                    style=rng.choice(['LOUVER', 'GLAZED']), paint=M.wood_paint, state=state(),
                                    grille=True, hood=True))
            walls[side].append(dict(name="Window_%s_Upper_%02d" % (side.title(), i + 1), u0=c - w / 2, u1=c + w / 2,
                                    v0=L.L2 + 0.05, v1=L.L2 + 0.05 + min(2.75, L.Hf2 - L.rst - 0.75), arch=False,
                                    kind='french', style='LOUVER', paint=M.wood_paint, state=state(),
                                    balconette=True, hood=True))
    nr = max(2, int(round(L.W / 3.4)))
    for i in range(nr):
        c = 1.2 + (L.W - 2.4) * (i + 0.5) / nr
        for lvl, z0, hh in (("Lower", L.L1 + 0.9, 1.9), ("Upper", L.L2 + 0.9, 1.9)):
            walls['rear'].append(dict(name="Window_Rear_%s_%02d" % (lvl, i + 1), u0=c - 0.45, u1=c + 0.45,
                                      v0=z0, v1=z0 + hh, arch=False, kind='window', style='GLAZED',
                                      paint=M.wood_paint, state=state(), grille=(lvl == "Lower"), hood=False))
    return walls


def build_structure(ctx, L, openings):
    q = ctx.q
    frames = wall_frames(L)
    mb = MeshBuilder("Walls")
    z_top = L.L3 - L.rst
    spec = {
        'front': (M.plaster, M.interior, 0.0),
        'rear': (M.plaster_wet, M.interior, 0.0),
        'right': (M.plaster_wet, M.interior, 0.0),
        'left': (M.plaster_wet, M.interior, 0.0),
    }
    for key, (mext, mint, z0) in spec.items():
        m, length = frames[key]
        build_wall(mb, length, -0.15, z_top, L.t, openings[key], mext, mint, m, arc_seg=q['arc'])
    # right end walls of the loggias (lower encloses the side stair bay)
    m, length = frames['end']
    build_wall(mb, length, -0.15, L.L2 - L.st, L.t, [], M.plaster_wet, M.plaster, m)
    build_wall(mb, length, L.L2, z_top, L.t, openings['end'], M.plaster_wet, M.plaster, m, arc_seg=q['arc'])
    ctx.add_mesh("Structure_Walls", mb, "BUILDING_STRUCTURE", bevel=0.012, weighted=True)

    # slabs ---------------------------------------------------------------
    sb = MeshBuilder("Slabs")
    v, f = prim_prism(L.loggia, L.st, z0=L.L2 - L.st)
    sb.add(v, f, [M.plaster, M.tile] + [M.plaster] * (len(f) - 2))
    v, f = prim_prism(L.footprint, L.rst, z0=L.L3 - L.rst)
    sb.add(v, f, [M.plaster, M.roof] + [M.plaster] * (len(f) - 2))
    # interior floors
    x0, x1, y0, y1 = L.t, L.W - L.t, L.Pd + L.t, L.D - L.t
    v, f = prim_box(x0, y0, L.L1 - 0.25, x1, y1, L.L1)
    sb.add(v, f, [M.interior, M.tile, M.interior, M.interior, M.interior, M.interior])
    hx0, hx1 = L.Wl + 0.1, L.W - L.t
    hy0, hy1 = L.Pd + L.t + 1.0, L.Pd + L.t + 1.0 + L.run_int
    for (a0, a1, b0, b1) in subtract_rects((x0, x1, y0, y1), [(hx0, hx1, hy0, hy1)]):
        v, f = prim_box(a0, b0, L.L2 - L.st, a1, b1, L.L2)
        sb.add(v, f, [M.interior, M.tile, M.interior, M.interior, M.interior, M.interior])
    ctx.add_mesh("Structure_Slabs", sb, "BUILDING_STRUCTURE", bevel=0.01)

    # podium + side landing ----------------------------------------------
    pb = MeshBuilder("Podium")
    v, f = prim_prism(L.podium, L.L1, z0=-0.15)
    pb.add(v, f, [M.masonry, M.tile] + [M.masonry] * (len(f) - 2))
    v, f = prim_box(L.Wl, 0.0, -0.15, L.W - L.t, L.Pd, L.L1)
    pb.add(v, f, [M.masonry, M.tile, M.masonry, M.masonry, M.masonry, M.masonry])
    ctx.add_mesh("Structure_Podium", pb, "BUILDING_STRUCTURE", bevel=0.01)

    # interior: stair hall partition, room partitions -----------------------
    if q['interior']:
        ib = MeshBuilder("Interior")
        v, f = prim_box(L.Wl - 0.1, L.Pd + L.t, L.L1, L.Wl + 0.1, hy1 + 1.4, z_top)
        ib.add(v, f, M.interior)
        v, f = prim_box(L.t, L.D * 0.62, L.L1, L.Wl - 0.1, L.D * 0.62 + 0.15, z_top)
        ib.add(v, f, M.interior)
        v, f = prim_box(L.W * 0.38, L.Pd + L.t, L.L1, L.W * 0.38 + 0.15, L.D * 0.62, z_top)
        ib.add(v, f, M.interior)
        ctx.add_mesh("Structure_Interior", ib, "BUILDING_STRUCTURE")

    # ceilings of the loggias -----------------------------------------------
    cb = MeshBuilder("Ceilings")
    rng = ctx.rng("ceilings")
    zc = L.L2 - L.st
    for (x, y, a) in L.cols[1:]:
        v, f = prim_chamfer_box(x - 0.13, y + L.bw / 2 - 0.02, zc - 0.2, x + 0.13, L.Pd, zc, 0.012)
        cb.add(v, f, M.plaster, rand=rng.random())
    v, f = prim_chamfer_box(L.Wl - 0.13, L.c_in, zc - 0.2, L.Wl + 0.13, L.Pd, zc, 0.012)
    cb.add(v, f, M.plaster)
    cove = profile_cove(0.11)
    path = [(0.0, L.Pd, zc), (L.W - L.t, L.Pd, zc)]     # travel +X -> profile o points to -Y
    v, f = prim_sweep(cove, path)
    cb.add(v, f, M.plaster, smooth=True)
    zr = L.L3 - L.rst
    path = [(0.0, L.Pd, zr), (L.W - L.t, L.Pd, zr)]
    v, f = prim_sweep(cove, path)
    cb.add(v, f, M.plaster, smooth=True)
    # timber joists + boards under the roof of the upper loggia
    ri = L.Rc - L.c_in - L.bw / 2
    x = L.c_in + L.bw / 2 + 0.1
    while x < L.W - L.t - 0.1:
        if L.has_curve and x < L.Rc:
            dx = L.Rc - x
            ys = L.Rc - math.sqrt(max(0.0, ri * ri - dx * dx)) if dx < ri else L.Pd
        else:
            ys = L.c_in + L.bw / 2
        if ys < L.Pd - 0.3:
            v, f = prim_chamfer_box(x - 0.055, ys - 0.03, zr - 0.2, x + 0.055, L.Pd, zr - 0.02, 0.008)
            cb.add(v, f, M.wood_dark, rand=rng.random())
        x += 0.55
    v, f = prim_prism([(x0_, y0_) for (x0_, y0_) in L.loggia], 0.02, z0=zr - 0.02)
    cb.add(v, f, M.wood_dark)
    ctx.add_mesh("Ceilings_Loggia", cb, "BUILDING_STRUCTURE", bevel=0.006)


def erosion_fn(ctx, tag, amp):
    if amp <= 0 or ctx.q['erosion'] <= 0:
        return None
    rng = ctx.rng(tag)
    n1 = smooth_noise_1d(rng, 4)
    n2 = smooth_noise_1d(rng, 3)
    a = amp * ctx.q['erosion']

    def e(i, k, o, z, s):
        if o <= 0.01:
            return o, z
        w = min(1.0, o / 0.12)
        d = abs(n1(s * 1.3 + k * 0.61)) ** 1.5 * a * w
        chip = max(0.0, n2(s * 3.1 + k) - 0.55) * a * 2.5 * w
        return o - d - chip, z - (d + chip) * 0.5 * (1 if z > 0 else -1)
    return e


def build_cornices(ctx, L):
    """Entablature at the balcony level, crowning cornice, parapet, socle band, attic."""
    q = ctx.q
    p = ctx.p
    det = q['profile']
    dmg = p.damage
    step = q['sweep_step']
    fp = L.footprint
    loop2 = loop3d(fp, L.L2)
    loop3 = loop3d(fp, L.L3)
    if step > 0:
        loop2 = resample(loop2, step, closed=True)
        loop3 = resample(loop3, step, closed=True)

    bal = MeshBuilder("Entablature")
    prof = profile_balcony_entablature(L.eb, L.st, det)
    v, f = prim_sweep(prof, loop2, closed=True, erode=erosion_fn(ctx, "ent", 0.018 * dmg))
    bal.add(v, f, M.stone, smooth=True)
    # beams along the column line (lower and upper) — architrave carrying the slabs
    for ztop in (L.L2 - L.st, L.L3 - L.rst):
        path = [(x, y, ztop) for (x, y, _) in L.col_line]
        bp = [(-L.bw / 2, -L.eb), (L.bw / 2, -L.eb), (L.bw / 2, 0.0), (-L.bw / 2, 0.0)]
        if det >= 1:
            bp = [(-L.bw / 2, -L.eb), (L.bw / 2, -L.eb), (L.bw / 2, -L.eb + 0.03), (L.bw / 2 + 0.015, -L.eb + 0.05),
                  (L.bw / 2 + 0.015, 0.0), (-L.bw / 2 - 0.015, 0.0), (-L.bw / 2 - 0.015, -L.eb + 0.05),
                  (-L.bw / 2, -L.eb + 0.03)]
        v, f = prim_sweep(bp, path)
        bal.add(v, f, M.plaster)
    # dentils under the balcony corona
    if q['dentils'] and p.decor_density > 0.25:
        P = Path(loop3d(fp, L.L2) + [(fp[0][0], fp[0][1], L.L2)])
        sp = 0.11 / max(0.5, p.decor_density)
        n = int(P.length / sp)
        rng = ctx.rng("dentils")
        for i in range(n):
            pt, t = P.at(i * sp)
            sdir = t.cross(Vector((0, 0, 1))).normalized()
            fm = frame_matrix(sdir, (0, 0, 1), sdir.cross(Vector((0, 0, 1))), (pt.x, pt.y, L.L2 - L.st - 0.02))
            v, f = prim_box(0.0, -0.075, -0.035, 0.09, 0.0, 0.035)
            bal.add(v, f, M.stone, rand=rng.random(), matrix=fm)
    ctx.add_mesh("Balcony_Entablature", bal, "BALCONIES", bevel=0.006, weighted=True)

    orn = MeshBuilder("Cornice")
    cs = L.cs
    prof = [(o * cs, z * cs) for (o, z) in profile_roof_cornice(det)]
    v, f = prim_sweep(prof, loop3, closed=True, erode=erosion_fn(ctx, "cornice", 0.025 * dmg))
    orn.add(v, f, M.stone, smooth=True)
    par = profile_parapet(L.parapet_h, 0.28, det)
    v, f = prim_sweep(par, loop3d(fp, L.L3 + 0.1 * cs), closed=True, erode=erosion_fn(ctx, "parapet", 0.015 * dmg))
    orn.add(v, f, M.plaster_wet, smooth=False)
    # modillions under the corona
    if q['modillions'] and p.decor_density > 0.05:
        P = Path(loop3d(fp, L.L3) + [(fp[0][0], fp[0][1], L.L3)])
        sp = 0.62 / max(0.4, p.decor_density)
        n = int(P.length / sp)
        rng = ctx.rng("modillions")
        for i in range(n):
            pt, t = P.at((i + 0.5) * sp)
            sdir = t.cross(Vector((0, 0, 1))).normalized()
            c = sdir.cross(Vector((0, 0, 1)))
            fm = frame_matrix(sdir, (0, 0, 1), c, (pt.x, pt.y, L.L3 - 0.27 * cs))
            add_console(orn, 0.40 * cs, 0.28 * cs, 0.13 * cs, M.stone, fm, rng.random())
    # dies (pedestals) on the parapet above every upper column + corners
    rng = ctx.rng("dies")
    die_h = L.parapet_h + 0.18
    for (x, y, a) in L.cols:
        P0 = Vector((x, y, 0))
        # project the column onto the parapet line (inset 0.14 from the outline)
        if L.has_curve and x < L.Rc and y < L.Rc:
            d = (Vector((x, y)) - Vector((L.Rc, L.Rc))).normalized()
            P0 = Vector((L.Rc, L.Rc, 0)) + Vector((d.x, d.y, 0)) * (L.Rc - 0.14)
        else:
            P0 = Vector((x, 0.14, 0))
        m = mat_trs((P0.x, P0.y, L.L3 + 0.1 * cs), a)
        v, f = prim_chamfer_box(-0.22, -0.2, 0, 0.22, 0.2, die_h, 0.015, jitter=0.008 * p.stone_irregularity, rng=rng)
        orn.add(v, f, M.plaster_wet, rand=rng.random(), matrix=m)
        v, f = prim_chamfer_box(-0.27, -0.25, die_h, 0.27, 0.25, die_h + 0.08, 0.02)
        orn.add(v, f, M.stone, rand=rng.random(), matrix=m)
    # central attic (raised parapet with panel) over the facade centre
    aw = min(L.W * 0.4, 5.6) * (1.0 if p.attic_height > 0.05 else 0)
    if aw > 0:
        ax = L.W * 0.55
        ah = p.attic_height
        z0 = L.L3 + 0.1 * cs + L.parapet_h - 0.02
        v, f = prim_chamfer_box(ax - aw / 2, -0.02, z0, ax + aw / 2, 0.30, z0 + ah, 0.015)
        orn.add(v, f, M.plaster_wet, rand=rng.random())
        cp = [(-0.05, 0.0), (0.06, 0.0), (0.06, 0.05), (0.03, 0.09), (-0.37, 0.09), (-0.37, 0.0)]
        path = [(ax - aw / 2 - 0.06, -0.02, z0 + ah), (ax + aw / 2 + 0.06, -0.02, z0 + ah)]
        v, f = prim_sweep(cp, path)
        orn.add(v, f, M.stone)
        if q['panels']:
            pv = [(-0.0, 0.0), (0.06, 0.0), (0.06, 0.02), (0.0, 0.02)]
            px0, px1, pz0, pz1 = ax - aw / 2 + 0.25, ax + aw / 2 - 0.25, z0 + 0.12, z0 + ah - 0.12
            rect = [(px1, -0.02, pz0), (px1, -0.02, pz1), (px0, -0.02, pz1), (px0, -0.02, pz0)]
            v, f = prim_sweep(pv, rect, closed=True, up=(0, -1, 0))
            orn.add(v, f, M.stone)
            # oval cartouche
            ov = [(ax + 0.55 * math.cos(a_), -0.02, (pz0 + pz1) / 2 + 0.22 * math.sin(a_))
                  for a_ in [2 * math.pi * k / 24 for k in range(24)]]
            v, f = prim_sweep([(-0.03, 0.0), (0.03, 0.0), (0.03, 0.035), (-0.03, 0.035)], ov, closed=True, up=(0, -1, 0))
            orn.add(v, f, M.stone, smooth=True)
    # roof edge parapet panels (recessed frames between dies on the front)
    if q['panels'] and p.decor_density > 0.4:
        xs = [c[0] for c in L.cols[1:]] + [L.W - 0.3]
        for a_, b_ in zip(xs[:-1], xs[1:]):
            x0, x1 = a_ + 0.4, b_ - 0.4
            z0, z1 = L.L3 + 0.1 * cs + 0.22, L.L3 + 0.1 * cs + L.parapet_h - 0.2
            if x1 - x0 < 0.4 or z1 - z0 < 0.2:
                continue
            rect = [(x1, 0.0, z0), (x1, 0.0, z1), (x0, 0.0, z1), (x0, 0.0, z0)]
            v, f = prim_sweep([(0.0, 0.0), (0.045, 0.0), (0.045, 0.018), (0.0, 0.018)], rect, closed=True, up=(0, -1, 0))
            orn.add(v, f, M.stone)
    ctx.add_mesh("Roof_Cornice_Parapet", orn, "ORNAMENTS", bevel=0.008, weighted=True)

    # socle with banded rustication around podium and building base ---------
    sb = MeshBuilder("Socle")
    path = [(L.W, 0.0, -0.15), (L.W, L.D, -0.15), (0.0, L.D, -0.15)]
    path += [(x, y, -0.15) for (x, y, _) in front_line(0.0, L.D, L.Wl, L.Rc, L.n_arc)[1:]]
    if step > 0:
        path = resample(path, step * 1.5)
    prof = profile_podium_band(L.L1 + 0.15, max(2, int(round(L.L1 / 0.38))), det)
    v, f = prim_sweep(prof, path, erode=erosion_fn(ctx, "socle", 0.02 * dmg))
    sb.add(v, f, M.masonry, smooth=False)
    ctx.add_mesh("Socle_Rusticated", sb, "FACADE_DETAILS", bevel=0.008, weighted=True)


def build_columns(ctx, L):
    q = ctx.q
    p = ctx.p
    r = L.col_r
    rng = ctx.rng("columns")
    meshes = {}
    for level, H in (('Lower', L.col_h_low), ('Upper', L.col_h_up)):
        mb = MeshBuilder("Column_" + level)
        ph = r * 0.55
        base_h = r * 0.62
        cap_h = r * 1.65
        # square plinth
        hw = r * 1.45
        v, f = prim_chamfer_box(-hw, -hw, 0, hw, hw, ph, 0.01)
        mb.add(v, f, M.stone)
        # turned part
        tH = H - ph - r * 0.32
        prof = column_profile(r, tH, base_h, cap_h, q['profile'])
        v, f = prim_lathe([(rr, z + ph) for (rr, z) in prof], q['col'])
        mb.add(v, f, M.stone, smooth=True)
        # abacus (square) with small cyma
        aw = r * 1.42
        v, f = prim_chamfer_box(-aw, -aw, ph + tH - cap_h * 0.18 - 0.002, aw, aw, H - 0.04, 0.008)
        mb.add(v, f, M.stone)
        v, f = prim_chamfer_box(-aw - 0.015, -aw - 0.015, H - 0.04, aw + 0.015, aw + 0.015, H, 0.008)
        mb.add(v, f, M.stone)
        me = mb.build_mesh("AG_Column_%s_Mesh" % level)
        me[TAG] = 1
        for mname in mb.mats:
            me.materials.append(ctx.mat(mname))
        meshes[level] = me
    irr = p.stone_irregularity
    for level, z0, H in (('Lower', L.L1, L.col_h_low), ('Upper', L.L2, L.col_h_up)):
        avail = L.lower_avail if level == 'Lower' else L.upper_avail
        ped = avail - H
        for i, (x, y, a) in enumerate(L.cols):
            lean_x = (rng.random() - 0.5) * math.radians(0.5) * irr
            lean_y = (rng.random() - 0.5) * math.radians(0.5) * irr
            m = mat_trs((x, y, z0 + ped), a + (rng.random() - 0.5) * 0.02, rot_x=lean_x, rot_y=lean_y)
            obj = ctx.add_instance("Column_%s_%02d" % (level, i + 1), meshes[level], "COLUMNS", m)
            if ctx.q['bevel'] > 0:
                mod = obj.modifiers.new("AG_Bevel", 'BEVEL')
                mod.width = 0.006
                mod.segments = min(2, ctx.q['bevel'])
                mod.limit_method = 'ANGLE'
                mod.angle_limit = math.radians(40)
            if ped > 0.05:
                pb = MeshBuilder("Pedestal")
                v, f = prim_chamfer_box(-r * 1.6, -r * 1.6, 0, r * 1.6, r * 1.6, ped, 0.012)
                pb.add(v, f, M.stone)
                ctx.add_mesh("Column_%s_Pedestal_%02d" % (level, i + 1), pb, "COLUMNS",
                             matrix=mat_trs((x, y, z0), a))


def build_balconies(ctx, L):
    """Lower (podium) and upper (balcony) balustrades with curved corner."""
    q = ctx.q
    p = ctx.p
    rng = ctx.rng("balustrades")
    dmg = p.damage
    miss = 0.035 * dmg
    eros = 0.012 * dmg * q['erosion']
    colr = L.col_r * 1.5 + 0.02
    # LOWER: down the left end, around the curve, along the front, then back along the stair bay
    low = front_line(L.c_in, L.Pd - L.t * 0.0, L.Wl - L.c_in, L.Rc, L.n_arc, z=L.L1)
    low.append((L.Wl - L.c_in, L.Pd, L.L1))
    P = Path(low)
    stops = [dict(s=0.0, kind='wall', half=0.12)]
    for (x, y, a) in L.cols:
        stops.append(dict(s=P.project((x, y)), kind='column', half=colr))
    for sx in (L.stair_xc - L.stair_w / 2 - L.ct / 2, L.stair_xc + L.stair_w / 2 + L.ct / 2):
        stops.append(dict(s=P.project((sx, L.c_in)), kind='newel', half=0.2))
    stops.append(dict(s=P.length, kind='wall', half=0.12))
    # remove the balustrade inside the stair opening by placing a "gap" marker
    s_a = P.project((L.stair_xc - L.stair_w / 2 - L.ct / 2, L.c_in))
    s_b = P.project((L.stair_xc + L.stair_w / 2 + L.ct / 2, L.c_in))
    mb = MeshBuilder("Balustrade_Lower")
    segs = sorted(stops, key=lambda s: s['s'])
    part1 = [s for s in segs if s['s'] <= s_a + 1e-6]
    part2 = [s for s in segs if s['s'] >= s_b - 1e-6]
    for part in (part1, part2):
        build_balustrade(mb, low, part, M.stone, rng, q, spacing=p.baluster_spacing, damage=dmg,
                         erosion_amp=eros, missing_rate=miss, finials=True)
    ctx.add_mesh("Balustrade_Lower_Loggia", mb, "BALCONIES", bevel=0.005)
    # UPPER balcony
    up = front_line(L.c_in, L.Pd, L.W - L.t, L.Rc, L.n_arc, z=L.L2)
    P = Path(up)
    stops = [dict(s=0.0, kind='wall', half=0.12)]
    for (x, y, a) in L.cols:
        stops.append(dict(s=P.project((x, y)), kind='column', half=colr))
    stops.append(dict(s=P.length, kind='wall', half=0.1))
    mb = MeshBuilder("Balustrade_Upper")
    build_balustrade(mb, up, stops, M.stone, rng, q, spacing=p.baluster_spacing, damage=dmg,
                     erosion_amp=eros, missing_rate=miss * 0.7)
    ctx.add_mesh("Balustrade_Upper_Balcony", mb, "BALCONIES", bevel=0.005)


def build_stairs(ctx, L):
    q = ctx.q
    p = ctx.p
    rng = ctx.rng("stairs")
    wear = 0.35 + 0.65 * p.stone_irregularity
    irr = p.stone_irregularity
    dmg = p.damage
    eros = 0.01 * dmg * q['erosion']

    def flight_with_cheeks(name, xc, width, left_cheek=True, right_cheek=True, cheek_t=L.ct, top_y=0.0,
                           top_post_y=None, rake=True):
        mb = MeshBuilder(name)
        y_start = top_y - L.run
        M0 = Matrix.Translation((xc, y_start, 0.0))
        build_stair_flight(mb, width, L.n_r, L.rise, L.tread, M.limestone, rng, q, wear=wear,
                           irregular=irr, matrix=M0)
        # foundation slab under the first step (ground contact)
        v, f = prim_chamfer_box(xc - width / 2, y_start - 0.08, -0.15, xc + width / 2, top_y, 0.0, 0.01)
        mb.add(v, f, M.limestone)
        bm = MeshBuilder(name + "_Balustrade")
        cheeks = []
        if left_cheek:
            cheeks.append(xc - width / 2 - cheek_t / 2)
        if right_cheek:
            cheeks.append(xc + width / 2 + cheek_t / 2)
        y_end = top_post_y if top_post_y is not None else top_y
        for cx in cheeks:
            yb = y_start - 0.32
            # cheek wall outline in (y, z)
            z_low = 0.32
            ztop = lambda y: stair_nosing_z(y - y_start, L.rise, L.tread) + 0.14
            poly = [(yb, -0.15), (y_end + 0.2, -0.15), (y_end + 0.2, L.L1 + 0.14), (top_y, L.L1 + 0.14)]
            ys = [top_y - L.tread * k for k in range(0, L.n_r)]
            for y in ys[1:]:
                poly.append((y, max(z_low, ztop(y))))
            poly.append((yb + 0.32, z_low))
            poly.append((yb, z_low))
            poly = dedupe(poly)
            pv, pf = prim_prism(poly, cheek_t, z0=cx - cheek_t / 2)
            mb.add(pv, pf, M.masonry, rand=rng.random(), matrix=YZ_PRISM)
            # coping following the slope
            line = [(cx, yb + 0.3, z_low)] + [(cx, y, max(z_low, ztop(y))) for y in reversed(ys[1:])] + \
                [(cx, top_y, L.L1 + 0.14), (cx, y_end + 0.2, L.L1 + 0.14)]
            line = dedupe(line, closed=False)
            cprof = [(-cheek_t / 2 - 0.03, 0.0), (cheek_t / 2 + 0.03, 0.0), (cheek_t / 2 + 0.03, 0.05),
                     (cheek_t / 2, 0.08), (-cheek_t / 2, 0.08), (-cheek_t / 2 - 0.03, 0.05)]
            # rotate so travel direction is +y (profile o = +x side)
            v, f = prim_sweep(cprof, line, erode=erosion_fn(ctx, "cope%.2f" % cx, 0.01 * dmg))
            mb.add(v, f, M.stone, rand=rng.random())
            if rake:
                rpath = [(x, y, z + 0.08) for (x, y, z) in line]
                P = Path(rpath)
                # when the top of the rake meets the loggia's own newel, stop the rails at it
                stops = [dict(s=0.0, kind='newel', half=0.2),
                         dict(s=P.project((cx, y_end)), kind='newel' if top_post_y is None else 'column',
                              half=0.2)]
                build_balustrade(bm, rpath[:], stops, M.stone, rng, q, spacing=p.baluster_spacing * 1.05,
                                 height=0.88, damage=dmg, erosion_amp=eros, missing_rate=0.02 * dmg, finials=True)
        ctx.add_mesh(name, mb, "STAIRCASES", bevel=0.006, weighted=True)
        ctx.add_mesh(name + "_Balustrade", bm, "STAIRCASES", bevel=0.004)

    flight_with_cheeks("Stair_Main", L.stair_xc, L.stair_w, top_post_y=L.c_in)
    flight_with_cheeks("Stair_Side_Entrance", (L.side_x0 + L.side_x1) / 2, L.side_w, cheek_t=L.ct)

    # interior staircase behind the yellow entrance --------------------------
    ib = MeshBuilder("Stair_Interior")
    xc = (L.Wl + 0.1 + L.W - L.t) / 2
    w = (L.W - L.t) - (L.Wl + 0.1) - 0.02
    y0 = L.Pd + L.t + 1.0
    m = Matrix.Translation((xc, y0, L.L1))
    build_stair_flight(ib, w, L.n_int, L.rise_int, L.tread_int, M.limestone, rng, q, wear=wear * 0.6,
                       irregular=irr * 0.5, matrix=m, include_top=False)
    # wall handrail (timber) on brackets
    rail = [(L.Wl + 0.17, y0 - 0.2, L.L1 + 0.9), (L.Wl + 0.17, y0 + L.run_int, L.L2 + 0.9)]
    v, f = prim_sweep([(-0.025, -0.025), (0.025, -0.025), (0.025, 0.03), (-0.025, 0.03)], rail)
    ib.add(v, f, M.wood_dark, smooth=True)
    for k in range(4):
        t = (k + 0.5) / 4
        pt = Vector(rail[0]).lerp(Vector(rail[1]), t)
        cv, cf = prim_cylinder_between((L.Wl + 0.1, pt.y, pt.z - 0.06), (pt.x, pt.y, pt.z - 0.06), 0.01, 6)
        ib.add(cv, cf, M.metal)
    ctx.add_mesh("Stair_Interior", ib, "STAIRCASES", bevel=0.004)


def opening_holes(o, m, sill_drop=0.0):
    top = opening_top(o)
    rect = (o['u0'] - m + 0.01, o['u1'] + m - 0.01, o['v0'] - sill_drop, top + m - 0.01)
    arch = ((o['u0'] + o['u1']) / 2, o['v1'], (o['u1'] - o['u0']) / 2 + m) if o.get('arch') else None
    return rect, arch


def build_facade(ctx, L, openings):
    """Ashlar facing, pilasters, quoins, opening surrounds, keystones, sills and hoods."""
    q = ctx.q
    p = ctx.p
    frames = wall_frames(L)
    det = q['profile']
    irr = p.stone_irregularity
    z_top = L.L3 - L.rst
    mm = 0.16                       # surround width
    proj = 0.075 if det >= 1 else 0.06

    for key in ('front', 'end', 'right', 'left', 'rear'):
        Mw, length = frames[key]
        rng = ctx.rng("facade_" + key)
        mb = MeshBuilder("Facade_" + key)
        ops = openings[key]
        holes, arches = [], []
        for o in ops:
            sill = 0.12 if o['kind'] == 'window' else 0.0
            r_, a_ = opening_holes(o, 0.31 if o['kind'] == 'entrance' else mm, sill)
            holes.append(r_)
            if a_:
                arches.append(a_)
        # pilasters on the loggia facade, opposite the columns
        if key == 'front' and p.decor_density > 0.2:
            px = [c[0] for c in L.cols[1:]] + [L.Wl]
            for x in px:
                for (z0, z1) in ((L.L1, L.L2 - L.st), (L.L2, z_top)):
                    rect = (x - 0.21, x + 0.21, z0, z1)
                    if subtract_rects(rect, holes) != [rect]:
                        continue
                    holes.append((x - 0.2, x + 0.2, z0, z1))
                    v, f = prim_chamfer_box(x - 0.2, -0.075, z0 + 0.2, x + 0.2, 0.004, z1 - 0.22, 0.01,
                                            jitter=0.004 * irr, rng=rng)
                    mb.add(v, f, M.limestone, rand=rng.random(), matrix=Mw)
                    v, f = prim_chamfer_box(x - 0.25, -0.1, z0, x + 0.25, 0.004, z0 + 0.2, 0.012)
                    mb.add(v, f, M.stone, rand=rng.random(), matrix=Mw)
                    v, f = prim_chamfer_box(x - 0.24, -0.1, z1 - 0.22, x + 0.24, 0.004, z1 - 0.12, 0.012)
                    mb.add(v, f, M.stone, rand=rng.random(), matrix=Mw)
                    v, f = prim_chamfer_box(x - 0.21, -0.085, z1 - 0.12, x + 0.21, 0.004, z1, 0.008)
                    mb.add(v, f, M.stone, rand=rng.random(), matrix=Mw)
        # ashlar facing on the loggia facade
        if key == 'front' and q['blocks']:
            for (z0, z1) in ((L.L1, L.L2 - L.st), (L.L2, z_top)):
                build_block_facing(mb, 0.0, L.W - L.t, z0, z1, holes, [a for a in arches if z0 < a[1] < z1],
                                   M.limestone, rng, Mw, irregular=irr, arc_n=max(4, q['arc'] // 2))
        # quoins
        if key in ('right', 'left', 'rear', 'end') and p.decor_density > 0.15:
            zr = [(L.L1, L.L2 - L.st - L.eb), (L.L2 + 0.04, L.L3 - 0.78 * L.cs)]
            corners = {
                'right': [(length + L.t, -1)],
                'left': [(-L.t, 1), (length + L.t, -1)],
                'rear': [(0.0, 1), (L.W, -1)],
                'end': [(0.0, 1)],
            }[key]
            for (uc, d) in corners:
                for (z0, z1) in zr:
                    build_quoins(mb, uc, d, z0, z1, M.limestone, rng, Mw, irregular=irr)
        # surrounds and ornaments of every opening
        for o in ops:
            u0, u1, v0, v1 = o['u0'], o['u1'], o['v0'], o['v1']
            uc = (u0 + u1) / 2
            top = opening_top(o)
            r = (u1 - u0) / 2
            if o['kind'] == 'entrance':
                m_, pr_, mat_ = 0.24, 0.09, M.yellow
            else:
                m_, pr_, mat_ = mm, proj, M.stone
            path = [(u1, 0.0, v0), (u1, 0.0, v1)]
            if o.get('arch'):
                path += [(uc + r * math.cos(a), 0.0, v1 + r * math.sin(a))
                         for a in [math.pi * i / (q['arc'] * 2) for i in range(q['arc'] * 2 + 1)]]
            else:
                path += [(u0, 0.0, v1)]
            path += [(u0, 0.0, v0)]
            v, f = prim_sweep(profile_architrave(m_, pr_, det), dedupe(path, closed=False), up=(0, -1, 0),
                              erode=erosion_fn(ctx, o['name'], 0.008 * p.damage))
            mb.add(v, f, mat_, smooth=o.get('arch', False), rand=rng.random(), matrix=Mw)
            if o['kind'] == 'entrance':
                # outer stone frame + lintel cornice
                path2 = [(u1 + m_, 0.0, v0), (u1 + m_, 0.0, top + m_), (u0 - m_, 0.0, top + m_), (u0 - m_, 0.0, v0)]
                v, f = prim_sweep([(0.0, 0.0), (0.06, 0.0), (0.06, 0.05), (0.0, 0.05)], path2, up=(0, -1, 0))
                mb.add(v, f, M.stone, matrix=Mw)
                hp = [(u0 - m_ - 0.12, 0.0, top + m_ + 0.05), (u1 + m_ + 0.12, 0.0, top + m_ + 0.05)]
                v, f = prim_sweep(profile_string_course(0.22, 0.17), hp)
                mb.add(v, f, M.yellow, matrix=Mw)
            if o.get('arch'):
                kz = top - 0.03
                kp = [(uc - 0.09, kz), (uc + 0.09, kz), (uc + 0.15, top + m_ + 0.12), (uc - 0.15, top + m_ + 0.12)]
                v, f = prim_prism(kp, 0.11, z0=-0.004)
                mb.add(v, f, M.stone, rand=rng.random(), matrix=Mw @ WALL_PRISM)
                for su in (u0 - m_ - 0.02, u1 - 0.02):
                    v, f = prim_chamfer_box(su, -pr_ - 0.015, v1 - 0.16, su + m_ + 0.04, 0.004, v1, 0.01)
                    mb.add(v, f, M.stone, rand=rng.random(), matrix=Mw)
            if o['kind'] == 'window':
                v, f = prim_chamfer_box(u0 - m_ - 0.06, -0.12, v0 - 0.09, u1 + m_ + 0.06, 0.06, v0 + 0.005, 0.012,
                                        jitter=0.004 * irr, rng=rng)
                mb.add(v, f, M.stone, rand=rng.random(), matrix=Mw)
                for su in (u0 - 0.05, u1 + 0.05):
                    add_console(mb, 0.1, 0.16, 0.08, M.stone, Mw @ wall_console_frame(su, 0.0, v0 - 0.09), rng.random())
            if o.get('hood') and det >= 1:
                zh = top + m_ + 0.02
                hp = [(u0 - m_ - 0.14, 0.0, zh), (u1 + m_ + 0.14, 0.0, zh)]
                v, f = prim_sweep(profile_string_course(0.2, 0.17), hp, erode=erosion_fn(ctx, o['name'] + "h", 0.01 * p.damage))
                mb.add(v, f, M.stone, rand=rng.random(), matrix=Mw)
                for su in (u0 - m_ - 0.04, u1 + m_ + 0.04):
                    add_console(mb, 0.15, 0.3, 0.09, M.stone, Mw @ wall_console_frame(su, 0.0, zh), rng.random())
        coll = "FACADE_DETAILS"
        ctx.add_mesh("Facade_Details_" + key.title(), mb, coll, bevel=0.006, weighted=True)


def build_openings(ctx, L, openings):
    """Doors, windows, fanlights, grilles and balconettes as individual editable objects."""
    q = ctx.q
    p = ctx.p
    frames = wall_frames(L)
    for key, ops in openings.items():
        Mw, _ = frames[key]
        for o in ops:
            rng = ctx.rng("open_" + o['name'])
            mb = MeshBuilder(o['name'])
            uc = (o['u0'] + o['u1']) / 2
            w = o['u1'] - o['u0']
            h = o['v1'] - o['v0']
            ang = o['state']
            if o['kind'] == 'entrance':
                angles = (ang, ang * rng.uniform(0.7, 1.0))
            elif ang > 0:
                angles = (ang, ang * rng.uniform(0.0, 1.0) if rng.random() < 0.5 else 0.0)
            else:
                angles = (0.0, 0.0)
            frame_mat = M.yellow if o['kind'] == 'entrance' else o['paint']
            fan = M.stained if (o['kind'] == 'door' and rng.random() < 0.5) else M.glass
            build_joinery(mb, w, h, o.get('arch', False), o['style'], o['paint'], frame_mat, M.glass, fan,
                          M.metal, rng, q, frame_y=0.15 if o['kind'] != 'window' else 0.17,
                          damage=p.damage * p.wood_aging, two_angles=angles)
            if o.get('grille'):
                build_grille(mb, w - 0.03, h, 0.06, M.metal, rng)
            if o.get('balconette'):
                build_balconette(mb, w, 0.55, M.stone, M.metal, rng, q)
            if o['kind'] in ('door', 'entrance'):
                v, f = prim_chamfer_box(-w / 2 - 0.02, -0.04, -0.02, w / 2 + 0.02, 0.32, 0.015, 0.008)
                mb.add(v, f, M.limestone, rand=rng.random())
            m = Mw @ Matrix.Translation((uc, 0.0, o['v0']))
            obj = ctx.add_mesh(o['name'], mb, "WINDOWS_AND_DOORS", matrix=m)
            if obj is not None:
                obj["ag_style"] = o['style']
                obj["ag_open_angle"] = float(ang)


def blob(rng, rx, rz, n=12, rough=0.35):
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        k = 1.0 + (rng.random() - 0.5) * 2 * rough
        pts.append((rx * k * math.cos(a), rz * k * math.sin(a)))
    return pts


def build_material_details(ctx, L, openings):
    """Geometry-level weathering: exposed brick where plaster spalled, ground grime,
    fallen debris and chipped stone fragments. Controlled by damage / dirt sliders."""
    p = ctx.p
    rng = ctx.rng("material_details")
    frames = wall_frames(L)
    mb = MeshBuilder("Weathering")
    z_top = L.L3 - L.rst
    for key in ('right', 'left', 'rear', 'end'):
        Mw, length = frames[key]
        n = int(round(p.damage * 7 * (length / 10.0 + 0.3)))
        holes = [opening_holes(o, 0.25, 0.2)[0] for o in openings[key]]
        tries = 0
        while n > 0 and tries < 200:
            tries += 1
            rx, rz = rng.uniform(0.15, 0.7), rng.uniform(0.12, 0.45)
            u = rng.uniform(0.4 + rx, max(0.5 + rx, length - 0.4 - rx))
            z = rng.uniform(L.L1 + 0.3, z_top - 1.0)
            rect = (u - rx, u + rx, z - rz, z + rz)
            if subtract_rects(rect, holes) != [rect]:
                continue
            poly = [(u + a, z + b) for (a, b) in blob(rng, rx, rz)]
            v, f = prim_prism(poly, 0.006, z0=-0.004)
            mb.add(v, f, M.brick, rand=rng.random(), matrix=Mw @ WALL_PRISM)
            n -= 1
    # ground grime and debris along the facade and under the loggia
    if p.use_props:
        for i in range(int(6 + 14 * p.dirt)):
            x = rng.uniform(-0.5, L.W + 0.5)
            y = rng.uniform(L.fence_y + 0.3, -0.1)
            poly = [(x + a, y + b) for (a, b) in blob(rng, rng.uniform(0.3, 1.1), rng.uniform(0.2, 0.6), 10, 0.3)]
            v, f = prim_prism(poly, 0.004, z0=0.001)
            mb.add(v, f, M.grime, rand=rng.random())
    for i in range(int(25 * p.damage)):
        x = rng.uniform(0.2, L.W - 0.5)
        y = rng.uniform(-0.5, 0.0) if rng.random() < 0.6 else rng.uniform(0.4, L.Pd - 0.3)
        z = 0.0 if y < 0 else L.L1
        s = rng.uniform(0.03, 0.12)
        v, f = prim_chamfer_box(x - s, y - s * 0.7, z, x + s, y + s * 0.7, z + s * rng.uniform(0.3, 0.8), s * 0.3,
                                jitter=s * 0.6, rng=rng)
        mb.add(v, f, rng.choice([M.plaster, M.limestone, M.brick]), rand=rng.random())
    ctx.add_mesh("Weathering_Details", mb, "MATERIAL_DETAILS")


# ============================================================================
#  SECTION 7 — ENVIRONMENTAL PROPS
# ============================================================================

def build_ground(ctx, L):
    mb = MeshBuilder("Ground")
    fy = L.fence_y
    sw0 = fy - 2.6
    v, f = prim_box(-60, -60, -0.35, L.W + 60, sw0 - 0.25, -0.15)
    mb.add(v, f, M.asphalt)
    v, f = prim_chamfer_box(-26, sw0 - 0.25, -0.32, L.W + 26, sw0, 0.0, 0.03)
    mb.add(v, f, M.limestone)
    rng = ctx.rng("ground")
    x = -26.0
    while x < L.W + 26:                       # sidewalk slabs with real joints
        w = rng.uniform(1.1, 1.6)
        v, f = prim_chamfer_box(x + 0.008, sw0 + 0.008, -0.15, x + w - 0.008, fy - 0.008, -0.002 - rng.random() * 0.01,
                                0.006, jitter=0.01, rng=rng)
        mb.add(v, f, M.sidewalk, rand=rng.random())
        x += w
    v, f = prim_box(-60, fy, -0.3, L.W + 60, L.D + 60, -0.004)
    mb.add(v, f, M.soil)
    # paved front yard path to the stairs
    for (xc, w) in ((L.stair_xc, L.stair_w + 0.9), ((L.side_x0 + L.side_x1) / 2, L.side_w + 0.6)):
        y = fy + 0.3
        while y < -L.run - 0.05:
            v, f = prim_chamfer_box(xc - w / 2, y + 0.01, -0.05, xc + w / 2, y + 0.5 - 0.01, 0.012, 0.01,
                                    jitter=0.01, rng=rng)
            mb.add(v, f, M.concrete, rand=rng.random())
            y += 0.5
    ctx.add_mesh("Ground_Street_Sidewalk", mb, "ENVIRONMENTAL_PROPS")


def build_fence(ctx, L):
    q = ctx.q
    rng = ctx.rng("fence")
    mb = MeshBuilder("Fence")
    fy = L.fence_y
    gaps = [(L.stair_xc - L.stair_w / 2 - 0.25, L.stair_xc + L.stair_w / 2 + 0.25),
            (L.side_x0 - 0.1, L.side_x1 + 0.1)]
    x0, x1 = -0.6, L.W + 0.3
    # runs between gaps
    runs = []
    cur = x0
    for g in sorted(gaps):
        runs.append((cur, g[0]))
        cur = g[1]
    runs.append((cur, x1))
    posts = set()
    for (a, b) in runs:
        if b - a < 0.3:
            continue
        v, f = prim_chamfer_box(a, fy - 0.16, -0.05, b, fy + 0.16, 0.55, 0.02, jitter=0.01, rng=rng)
        mb.add(v, f, M.masonry, rand=rng.random())
        v, f = prim_chamfer_box(a - 0.02, fy - 0.19, 0.55, b + 0.02, fy + 0.19, 0.62, 0.015)
        mb.add(v, f, M.stone, rand=rng.random())
        n = max(1, int((b - a) / 2.6))
        for i in range(n + 1):
            posts.add(round(a + (b - a) * i / n, 3))
        # iron railing
        bars = int((b - a) / 0.13)
        for i in range(1, bars):
            x = a + (b - a) * i / bars
            cv, cf = prim_cylinder_between((x, fy, 0.62), (x, fy, 1.62), 0.011, 6)
            mb.add(cv, cf, M.metal, smooth=True, rand=rng.random())
            tip = [(0.0001, 0.0), (0.028, 0.0), (0.0001, 0.09)]
            lv, lf = prim_lathe(tip, 4)
            mb.add(lv, lf, M.metal, matrix=Matrix.Translation((x, fy, 1.62)))
        for z in (0.72, 1.48):
            v, f = prim_box(a, fy - 0.012, z, b, fy + 0.012, z + 0.035)
            mb.add(v, f, M.metal)
    for x in posts:
        v, f = prim_chamfer_box(x - 0.24, fy - 0.24, -0.05, x + 0.24, fy + 0.24, 1.72, 0.02, jitter=0.01, rng=rng)
        mb.add(v, f, M.plaster_wet, rand=rng.random())
        v, f = prim_chamfer_box(x - 0.3, fy - 0.3, 1.72, x + 0.3, fy + 0.3, 1.82, 0.02)
        mb.add(v, f, M.stone, rand=rng.random())
        lv, lf = prim_lathe([(0.12, 0.0), (0.06, 0.05), (0.12, 0.14), (0.13, 0.2), (0.09, 0.28), (0.02, 0.31)], q['lathe'])
        mb.add(lv, lf, M.stone, smooth=True, matrix=Matrix.Translation((x, fy, 1.82)))
    for (a, b) in gaps:
        for x in (a - 0.24, b + 0.24):
            if any(abs(x - px) < 0.5 for px in posts):
                continue
            v, f = prim_chamfer_box(x - 0.24, fy - 0.24, -0.05, x + 0.24, fy + 0.24, 1.9, 0.02, jitter=0.01, rng=rng)
            mb.add(v, f, M.plaster_wet, rand=rng.random())
            v, f = prim_chamfer_box(x - 0.3, fy - 0.3, 1.9, x + 0.3, fy + 0.3, 2.0, 0.02)
            mb.add(v, f, M.stone, rand=rng.random())
        # name plaque on the gate post (blank; text not legible in the reference)
        v, f = prim_chamfer_box(a - 0.6, fy - 0.27, 1.05, a + 0.05, fy - 0.24, 1.35, 0.006)
        mb.add(v, f, M.metal)
    # iron gates (one leaf ajar)
    for gi, (a, b) in enumerate(gaps):
        w = (b - a) / 2
        for k, (hx, sgn) in enumerate(((a + 0.02, 1), (b - 0.02, -1))):
            ang = math.radians(rng.uniform(55, 80) if (gi + k) % 2 == 0 else rng.uniform(0, 6))
            gm = Matrix.Translation((hx, fy, 0.05)) @ Matrix.Rotation(sgn * ang, 4, 'Z')
            for z in (0.08, 0.75, 1.55):
                v, f = prim_box(0 if sgn > 0 else -w + 0.02, -0.015, z, w - 0.02 if sgn > 0 else 0, 0.015, z + 0.04)
                mb.add(v, f, M.metal, matrix=gm)
            nb = int(w / 0.12)
            for i in range(nb + 1):
                xx = sgn * (0.02 + (w - 0.06) * i / nb)
                cv, cf = prim_cylinder_between((xx, 0, 0.08), (xx, 0, 1.62 + 0.08 * math.sin(math.pi * i / nb)), 0.01, 6)
                mb.add(cv, cf, M.metal, smooth=True, matrix=gm)
    ctx.add_mesh("Front_Fence_And_Gates", mb, "ENVIRONMENTAL_PROPS", bevel=0.005)


def build_neighbors(ctx, L):
    """Simple but textured urban context: older buildings left and right."""
    q = ctx.q
    rng = ctx.rng("neighbors")
    specs = [("Left", -10.5, -1.3, L.Pd - 0.4, 9.6), ("Right", L.W + 1.8, L.W + 11.0, -0.6, 8.4)]
    for name, x0, x1, y0, h in specs:
        mb = MeshBuilder("Neighbor_" + name)
        w = x1 - x0
        ops = []
        n = max(2, int(w / 2.6))
        for lvl, z0 in ((0, 1.0), (1, 4.6)):
            for i in range(n):
                c = 1.0 + (w - 2.0) * (i + 0.5) / n
                ops.append(dict(u0=c - 0.5, u1=c + 0.5, v0=z0, v1=z0 + 2.2, arch=(lvl == 1 and i % 2 == 0)))
        Mw = frame_matrix((1, 0, 0), (0, 1, 0), (0, 0, 1), (x0, y0, 0))
        build_wall(mb, w, -0.15, h, 0.35, ops, M.neighbor, M.interior, Mw, arc_seg=max(4, q['arc'] // 2))
        v, f = prim_box(x0, y0 + 0.35, -0.15, x1, y0 + 12, h)
        mb.add(v, f, [M.interior, M.roof, M.neighbor, M.neighbor, M.neighbor, M.neighbor])
        sv, sf = prim_sweep(profile_string_course(0.35, 0.22), [(x0, y0, h - 0.35), (x1, y0, h - 0.35)])
        mb.add(sv, sf, M.neighbor)
        sv, sf = prim_sweep(profile_string_course(0.16, 0.08), [(x0, y0, 4.2), (x1, y0, 4.2)])
        mb.add(sv, sf, M.neighbor)
        for o in ops:
            om = Mw @ Matrix.Translation(((o['u0'] + o['u1']) / 2, 0, o['v0']))
            sub = MeshBuilder("opening")
            build_grille(sub, 0.96, o['v1'] - o['v0'], 0.05, M.metal, rng, spacing=0.14)
            # dark closed shutters behind the bars
            v, f = prim_box(-0.5, 0.2, 0, 0.5, 0.24, o['v1'] - o['v0'] + (0.5 if o['arch'] else 0))
            sub.add(v, f, M.wood_dark, rand=rng.random())
            _merge_builder(mb, sub, om)
        ctx.add_mesh("Context_Building_" + name, mb, "ENVIRONMENTAL_PROPS")


def build_utilities(ctx, L):
    q = ctx.q
    rng = ctx.rng("utilities")
    mb = MeshBuilder("Utilities")
    px, py = L.W + 1.0, L.fence_y - 1.9
    # concrete utility pole
    lv, lf = prim_lathe([(0.16, -0.2), (0.15, 0.0), (0.1, 9.0), (0.0001, 9.05)], 8)
    mb.add(lv, lf, M.concrete, smooth=True, matrix=Matrix.Translation((px, py, 0)))
    for z, wdt in ((8.4, 2.2), (7.6, 1.6)):
        v, f = prim_box(px - wdt / 2, py - 0.06, z, px + wdt / 2, py + 0.06, z + 0.1)
        mb.add(v, f, M.wood_dark)
    ins = []
    for z, wdt in ((8.5, 2.2), (7.7, 1.6)):
        for k in range(3):
            x = px - wdt / 2 + 0.15 + (wdt - 0.3) * k / 2
            lv, lf = prim_lathe([(0.03, 0), (0.05, 0.03), (0.035, 0.06), (0.05, 0.09), (0.02, 0.13)], 8)
            mb.add(lv, lf, M.glass, smooth=True, matrix=Matrix.Translation((x, py, z)))
            ins.append((x, py, z + 0.12))
    # transformer drum
    lv, lf = prim_lathe([(0.0001, 0), (0.3, 0), (0.32, 0.05), (0.32, 0.9), (0.28, 0.95), (0.0001, 0.98)], q['lathe'])
    mb.add(lv, lf, M.metal, smooth=True, matrix=Matrix.Translation((px + 0.42, py, 6.2)))
    v, f = prim_box(px + 0.1, py - 0.05, 6.4, px + 0.15, py + 0.05, 6.9)
    mb.add(v, f, M.metal)
    # downpipes (cast iron) with brackets and shoes
    pipes = [(L.W + 0.08, L.Pd + 0.9), (L.W + 0.08, L.D - 0.5), (-0.08, L.D - 0.5)]
    for (x, y) in pipes:
        cv, cf = prim_cylinder_between((x, y, 0.05), (x, y, L.L3 - 0.85), 0.055, 10)
        mb.add(cv, cf, M.metal, smooth=True, rand=rng.random())
        cv, cf = prim_cylinder_between((x, y, 0.15), (x + (0.18 if x > 0 else -0.18), y, 0.05), 0.06, 10)
        mb.add(cv, cf, M.metal, smooth=True)
        z = 1.0
        while z < L.L3 - 1.0:
            v, f = prim_box(x - 0.07, y - 0.07, z, x + 0.07, y + 0.07, z + 0.05)
            mb.add(v, f, M.metal)
            z += 1.8
    # electrical meter box + conduit beside the yellow entrance
    mx = L.side_x1 - 0.25
    v, f = prim_chamfer_box(mx - 0.22, L.Pd - 0.16, L.L1 + 1.2, mx + 0.22, L.Pd, L.L1 + 1.75, 0.01)
    mb.add(v, f, M.metal, rand=rng.random())
    cv, cf = prim_cylinder_between((mx, L.Pd - 0.06, L.L1 + 1.75), (mx, L.Pd - 0.06, L.L2 - L.st - 0.05), 0.022, 8)
    mb.add(cv, cf, M.metal, smooth=True)
    cv, cf = prim_cylinder_between((mx + 0.1, L.Pd - 0.05, L.L1 + 1.2), (mx + 0.1, L.Pd - 0.05, 0.1), 0.018, 8)
    mb.add(cv, cf, M.metal, smooth=True)
    # old wall-mounted AC unit on the right side (upper floor)
    ax, ay, az = L.W, L.Pd + (L.D - L.Pd) * 0.55, L.L2 + 2.3
    v, f = prim_chamfer_box(ax - 0.05, ay - 0.33, az, ax + 0.52, ay + 0.33, az + 0.42, 0.015)
    mb.add(v, f, M.metal, rand=rng.random())
    for k in range(8):
        v, f = prim_box(ax + 0.52, ay - 0.28 + k * 0.07, az + 0.05, ax + 0.535, ay - 0.25 + k * 0.07, az + 0.37)
        mb.add(v, f, M.metal)
    # entrance wall lantern
    lx, ly, lz = L.side_x0 + 0.25, L.Pd - 0.05, L.L1 + 2.6
    v, f = prim_box(lx - 0.02, ly - 0.25, lz, lx + 0.02, ly, lz + 0.03)
    mb.add(v, f, M.metal)
    lv, lf = prim_lathe([(0.0001, 0), (0.06, 0.0), (0.09, 0.08), (0.09, 0.22), (0.05, 0.26), (0.0001, 0.3)], 6)
    mb.add(lv, lf, M.glass, matrix=Matrix.Translation((lx, ly - 0.25, lz - 0.32)))
    ctx.add_mesh("Utilities_Equipment", mb, "ENVIRONMENTAL_PROPS")
    # overhead cables (curves stay editable)
    res = q['cable_res']

    def catenary(a, b, sag):
        a, b = Vector(a), Vector(b)
        return [tuple(a.lerp(b, t) - Vector((0, 0, sag * 4 * t * (1 - t)))) for t in [i / res for i in range(res + 1)]]
    splines = []
    splines.append(catenary(ins[0], (L.W + 0.04, 1.2, L.L2 + 2.2), 0.35))
    splines.append(catenary(ins[1], (L.W + 0.04, 1.6, L.L2 + 2.1), 0.4))
    splines.append(catenary(ins[2], (-30.0, py + 0.5, 8.6), 1.6))
    splines.append(catenary(ins[1], (-30.0, py - 0.2, 8.4), 1.7))
    splines.append(catenary(ins[3], (L.W + 26, py + 0.4, 7.9), 1.1))
    splines.append(catenary(ins[4], (-30.0, py + 1.0, 7.5), 1.9))
    splines.append(catenary((L.W + 0.04, 1.6, L.L2 + 2.1), (L.W + 0.04, L.Pd - 0.1, L.L2 - 1.2), 0.05))
    # a sagging service line along the loggia facade
    splines.append(catenary((L.W - L.t - 0.05, L.Pd - 0.02, L.L2 - L.st - 0.1),
                            (L.W * 0.35, L.Pd - 0.02, L.L2 - L.st - 0.1), 0.25))
    ctx.add_curve("Overhead_Cables", splines, 0.008, M.rubber, "ENVIRONMENTAL_PROPS", resolution=res)


def build_tank(mb, x, y, z, r, h, mat, q, rng):
    prof = [(0.0001, 0.0), (r * 0.92, 0.0), (r, 0.03)]
    nrib = int(h / 0.18)
    for i in range(1, nrib):
        zz = h * i / nrib
        prof += [(r, zz - 0.03), (r * 1.025, zz - 0.012), (r * 1.025, zz + 0.012), (r, zz + 0.03)]
    prof += [(r, h * 0.9), (r * 0.82, h), (r * 0.36, h + 0.05), (r * 0.37, h + 0.12), (r * 0.33, h + 0.14), (0.0001, h + 0.14)]
    lv, lf = prim_lathe(prof, q['lathe'] + 4)
    mb.add(lv, lf, mat, smooth=True, rand=rng.random(), matrix=Matrix.Translation((x, y, z)))


def build_tanks(ctx, L):
    q = ctx.q
    rng = ctx.rng("tanks")
    mb = MeshBuilder("Tanks")
    # on the upper loggia, left side (as in the reference)
    build_tank(mb, 1.55, L.Pd - 0.75, L.L2, 0.42, 0.95, M.tank_green, q, rng)
    build_tank(mb, 2.45, L.Pd - 0.6, L.L2, 0.3, 0.75, M.tank_blue, q, rng)
    # on the roof, on a steel stand
    sx, sy = L.W * 0.7, L.D * 0.55
    for (dx, dy) in ((-0.8, -0.8), (0.8, -0.8), (-0.8, 0.8), (0.8, 0.8)):
        v, f = prim_box(sx + dx - 0.04, sy + dy - 0.04, L.L3, sx + dx + 0.04, sy + dy + 0.04, L.L3 + 1.2)
        mb.add(v, f, M.metal)
    v, f = prim_box(sx - 0.9, sy - 0.9, L.L3 + 1.2, sx + 0.9, sy + 0.9, L.L3 + 1.28)
    mb.add(v, f, M.metal)
    build_tank(mb, sx - 0.42, sy, L.L3 + 1.28, 0.45, 1.1, M.tank_blue, q, rng)
    build_tank(mb, sx + 0.45, sy, L.L3 + 1.28, 0.42, 1.0, M.tank_green, q, rng)
    build_tank(mb, L.W * 0.25, L.D * 0.7, L.L3, 0.55, 1.2, M.tank_blue, q, rng)
    # roof access hut (caseta)
    hx, hy = L.W - L.t - 2.2, L.Pd + L.t + 1.0 + L.run_int - 0.2
    ops = [dict(u0=0.5, u1=1.4, v0=0.0, v1=2.05, arch=False)]
    hut = MeshBuilder("Hut")
    Mh = frame_matrix((1, 0, 0), (0, 1, 0), (0, 0, 1), (hx, hy, L.L3))
    build_wall(hut, 2.2, 0.0, 2.6, 0.2, ops, M.plaster_wet, M.interior, Mh)
    v, f = prim_box(hx, hy + 0.2, L.L3, hx + 2.2, hy + 2.4, L.L3 + 2.6)
    hut.add(v, f, [M.interior, M.roof, M.plaster_wet, M.plaster_wet, M.plaster_wet, M.plaster_wet])
    v, f = prim_chamfer_box(hx - 0.1, hy - 0.1, L.L3 + 2.6, hx + 2.3, hy + 2.5, L.L3 + 2.75, 0.02)
    hut.add(v, f, M.concrete)
    door = MeshBuilder("HutDoor")
    build_joinery(door, 0.9, 2.05, False, 'SOLID', M.wood_paint, M.wood_paint, M.glass, M.stained, M.metal, rng, q,
                  frame_y=0.06, leaves=1, two_angles=(25.0,))
    _merge_builder(hut, door, Mh @ Matrix.Translation((0.95, 0.0, 0.0)))
    ctx.add_mesh("Roof_Tanks", mb, "ENVIRONMENTAL_PROPS")
    ctx.add_mesh("Roof_Access_Hut", hut, "ENVIRONMENTAL_PROPS", bevel=0.008)


def build_plant_tuft(mb, x, y, z, rng, scale=1.0, leaves=14, droop=1.0):
    for i in range(leaves):
        th = rng.uniform(0, 2 * math.pi)
        L_ = rng.uniform(0.12, 0.35) * scale
        phi0 = rng.uniform(0.9, 1.4)
        seg = 4
        pts = [Vector((x, y, z))]
        for k in range(seg):
            phi = phi0 - droop * 1.3 * (k + 1) / seg
            d = Vector((math.cos(phi) * math.cos(th), math.cos(phi) * math.sin(th), math.sin(phi)))
            pts.append(pts[-1] + d * (L_ / seg))
        side = Vector((-math.sin(th), math.cos(th), 0))
        verts, faces = [], []
        for k, p in enumerate(pts):
            t = k / seg
            w = (0.022 * math.sin(math.pi * min(0.98, t + 0.15)) + 0.002) * scale
            verts += [tuple(p - side * w), tuple(p + side * w)]
        for k in range(seg):
            a = 2 * k
            faces.append((a, a + 1, a + 3, a + 2))
        mb.add(verts, faces, M.plant, smooth=True, rand=rng.random())


def build_plants(ctx, L):
    q = ctx.q
    p = ctx.p
    rng = ctx.rng("plants")
    mb = MeshBuilder("Plants")
    dens = q['plants'] * (0.4 + p.decor_density) * (0.3 + p.weathering)
    spots = []
    # cornice top / parapet edge, balcony corners, wall bases, stair joints
    for i in range(int(10 * dens)):
        P = Path(loop3d(L.footprint, L.L3 + 0.16 * L.cs) + [(L.footprint[0][0], L.footprint[0][1], L.L3 + 0.16 * L.cs)])
        pt, t = P.at(rng.uniform(0, P.length))
        s = t.cross(Vector((0, 0, 1))).normalized()
        spots.append((pt + s * 0.18, 0.8))
    for i in range(int(8 * dens)):
        x = rng.uniform(0.3, L.W - 0.5)
        spots.append((Vector((x, rng.uniform(-0.15, 0.0), 0.0)), 1.2))
    for i in range(int(6 * dens)):
        spots.append((Vector((rng.uniform(0.6, L.W - 1), L.Pd - 0.1, L.L2 + 0.02)), 0.7))
    for i in range(int(6 * dens)):
        k = rng.randint(1, L.n_r - 2)
        x = L.stair_xc + rng.choice([-1, 1]) * (L.stair_w / 2 - 0.05)
        spots.append((Vector((x, -L.run + k * L.tread + 0.25, (k + 1) * L.rise)), 0.6))
    for i in range(int(5 * dens)):    # high up on the right wall, as in the reference
        spots.append((Vector((L.W + 0.08, rng.uniform(0.2, L.Pd), rng.uniform(L.L2 + 1, L.L3 - 0.3))), 0.9))
    for (pt, sc) in spots:
        build_plant_tuft(mb, pt.x, pt.y, pt.z, rng, scale=sc * rng.uniform(0.7, 1.3), leaves=rng.randint(8, 18))
    # a small shrub mass in the front yard corners
    for (x, y) in ((0.6, L.fence_y + 0.8), (L.W - 0.4, L.fence_y + 0.7)):
        for k in range(int(6 * dens) + 2):
            build_plant_tuft(mb, x + rng.uniform(-0.5, 0.5), y + rng.uniform(-0.3, 0.3), 0.0, rng,
                             scale=rng.uniform(1.5, 3.0), leaves=20, droop=0.6)
    ctx.add_mesh("Vegetation_Weeds", mb, "ENVIRONMENTAL_PROPS")


def build_laundry(ctx, L):
    """Cloth draped over the lower balustrade rail (reference shows blue/red laundry)."""
    rng = ctx.rng("laundry")
    mb = MeshBuilder("Laundry")
    top = L.L1 + 0.95
    items = [(0.75, M.cloth_blue), (1.45, M.cloth_red)]
    P = Path(front_line(L.c_in, L.Pd, L.Wl - L.c_in, L.Rc, L.n_arc, z=top))
    for (s, mat) in items:
        s = min(s, P.length - 0.6)
        pts = P.sub(s, s + rng.uniform(0.45, 0.7))
        pts = resample(pts, 0.05)
        en = smooth_noise_1d(rng, 3)
        drop_o, drop_i = rng.uniform(0.45, 0.7), rng.uniform(0.25, 0.4)
        prof = [(-0.16, -drop_i), (-0.16, -0.05), (-0.13, 0.01), (0.0, 0.025), (0.13, 0.01), (0.16, -0.05),
                (0.165, -drop_o), (0.155, -drop_o), (0.15, -0.05), (0.125, 0.005), (0.0, 0.017),
                (-0.125, 0.005), (-0.15, -0.05), (-0.15, -drop_i)]

        def er(i, k, o, z, sv):
            n = en(sv * 6.0)
            dz = 0.06 * n if z < -0.2 else 0.0
            return o + (0.03 * n if abs(o) > 0.14 else 0.0) * (1 if o > 0 else -1), z + dz
        v, f = prim_sweep(prof, pts, erode=er)
        mb.add(v, f, mat, smooth=True, rand=rng.random())
    ctx.add_mesh("Laundry_On_Balustrade", mb, "ENVIRONMENTAL_PROPS")


# ============================================================================
#  SECTION 8 — CAMERAS, LIGHTING, WORLD
# ============================================================================

def look_at_rot(loc, target):
    d = Vector(target) - Vector(loc)
    return d.to_track_quat('-Z', 'Y').to_euler()


def build_cameras(ctx, L):
    cams = []
    specs = [
        ("CAM_Hero_ThreeQuarter", (L.W * 0.5 - 10.5, L.fence_y - 15.0, 1.7), (L.W * 0.47, L.Pd * 0.5, 1.7), 28.0, 0.17),
        ("CAM_Front_Elevation", (L.W * 0.5, L.fence_y - 22.0, 1.7), (L.W * 0.5, 0.0, 1.7), 35.0, 0.15),
        ("CAM_Reference_Match", (L.W * 0.46, L.fence_y - 7.2, 1.6), (L.W * 0.47, 0.0, 1.6), 20.0, 0.24),
        ("CAM_Balcony_Detail", (-3.2, -4.8, L.L2 + 1.6), (1.6, 1.2, L.L2 + 0.2), 32.0, 0.0),
    ]
    for name, loc, tgt, lens, shift in specs:
        cd = bpy.data.cameras.new(name)
        cd.lens = lens
        cd.shift_y = shift
        cd.clip_start = 0.05
        cd.clip_end = 400.0
        cd[TAG] = 1
        obj = bpy.data.objects.new(name, cd)
        ctx._finish(obj, "LIGHTING_AND_CAMERAS", None)
        obj.location = loc
        obj.rotation_euler = look_at_rot(loc, tgt)
        cams.append(obj)
    ctx.scene.camera = cams[0]
    r = ctx.scene.render
    r.resolution_x, r.resolution_y = 1600, 1200
    return cams


def build_lighting(ctx, L):
    p = ctx.p
    ld = bpy.data.lights.new("AG_Sun", 'SUN')
    ld.energy = 5.5
    ld.angle = math.radians(1.6)
    ld.color = (1.0, 0.89, 0.74)
    ld[TAG] = 1
    sun = bpy.data.objects.new("AG_Sun", ld)
    ctx._finish(sun, "LIGHTING_AND_CAMERAS", None)
    elev, azim = math.radians(47), math.radians(-38)
    d = Vector((math.sin(azim) * math.cos(elev), math.cos(azim) * math.cos(elev), -math.sin(elev)))
    d = Vector((-0.55, 0.62, -0.72)).normalized()
    sun.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sun.location = (L.W / 2, -6, 20)
    # soft sky bounce from the street side
    la = bpy.data.lights.new("AG_Bounce", 'AREA')
    la.energy = 500.0
    la.size = 12.0
    la.color = (1.0, 0.93, 0.84)
    la[TAG] = 1
    bo = bpy.data.objects.new("AG_Bounce", la)
    ctx._finish(bo, "LIGHTING_AND_CAMERAS", None)
    bo.location = (L.W * 0.5, L.fence_y - 9.0, 3.0)
    bo.rotation_euler = look_at_rot(bo.location, (L.W * 0.5, 0, 5.0))
    # world
    world = bpy.data.worlds.get("AG_World") or bpy.data.worlds.new("AG_World")
    world[TAG] = 1
    nt = world.node_tree
    if nt is None:
        try:
            world.use_nodes = True
        except Exception:
            pass
        nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    sky = nt.nodes.new("ShaderNodeTexSky")
    ok = False
    for st in ('MULTIPLE_SCATTERING', 'SINGLE_SCATTERING', 'NISHITA', 'HOSEK_WILKIE', 'PREETHAM'):
        try:
            sky.sky_type = st
            ok = True
            break
        except Exception:
            continue
    try:
        sky.sun_disc = False
        sky.sun_elevation = math.radians(47)
        sky.sun_rotation = math.radians(150)
    except Exception:
        pass
    bg.inputs['Strength'].default_value = 0.12 if ok else 0.6
    nt.links.new(sky.outputs[0], bg.inputs['Color'])
    nt.links.new(bg.outputs[0], out.inputs['Surface'])
    if p.use_atmosphere:
        vol = nt.nodes.new("ShaderNodeVolumePrincipled")
        vol.inputs['Density'].default_value = 0.0025
        vol.inputs['Color'].default_value = (0.85, 0.88, 0.95, 1.0)
        nt.links.new(vol.outputs[0], out.inputs['Volume'])
    ctx.scene.world = world
    try:
        ctx.scene.view_settings.view_transform = 'AgX'
        ctx.scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        try:
            ctx.scene.view_settings.view_transform = 'Filmic'
        except Exception:
            pass


# ============================================================================
#  SECTION 9 — PROCEDURAL MATERIAL LIBRARY (shader nodes only, no image files)
# ============================================================================

class NB:
    """Tiny node-graph builder that accepts sockets or constants for every input."""

    def __init__(self, mat):
        if mat.node_tree is None:
            try:
                mat.use_nodes = True
            except Exception:
                pass
        self.nt = mat.node_tree
        self.nt.nodes.clear()
        self.count = 0

    def new(self, t, **kw):
        nd = self.nt.nodes.new(t)
        nd.location = ((self.count % 10) * 230 - 2500, -(self.count // 10) * 300)
        self.count += 1
        for k, v in kw.items():
            try:
                setattr(nd, k, v)
            except Exception:
                pass
        return nd

    def put(self, sock, val):
        if val is None:
            return
        if isinstance(val, bpy.types.NodeSocket):
            self.nt.links.new(val, sock)
            return
        if isinstance(val, (tuple, list)):
            val = tuple(val)
            if sock.type == 'RGBA' and len(val) == 3:
                val = val + (1.0,)
            sock.default_value = val
        else:
            if sock.type == 'RGBA':
                sock.default_value = (val, val, val, 1.0)
            elif sock.type == 'VECTOR':
                sock.default_value = (val, val, val)
            else:
                sock.default_value = val

    def math(self, op, a, b=None, c=None, clamp=False):
        nd = self.new("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.put(nd.inputs[0], a)
        if b is not None:
            self.put(nd.inputs[1], b)
        if c is not None:
            self.put(nd.inputs[2], c)
        return nd.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        nd = self.new("ShaderNodeMix")
        nd.data_type = 'RGBA'
        nd.blend_type = blend
        self.put(nd.inputs[0], fac)
        self.put(nd.inputs[6], a)
        self.put(nd.inputs[7], b)
        return nd.outputs[2]

    def noise(self, vec, scale, detail=4.0, rough=0.5, distortion=0.0, out='Fac'):
        nd = self.new("ShaderNodeTexNoise")
        try:
            nd.noise_dimensions = '3D'
        except Exception:
            pass
        self.put(nd.inputs['Vector'], vec)
        self.put(nd.inputs['Scale'], scale)
        self.put(nd.inputs['Detail'], detail)
        self.put(nd.inputs['Roughness'], rough)
        self.put(nd.inputs['Distortion'], distortion)
        return nd.outputs[out]

    def voronoi_edge(self, vec, scale, randomness=1.0):
        nd = self.new("ShaderNodeTexVoronoi")
        nd.feature = 'DISTANCE_TO_EDGE'
        self.put(nd.inputs['Vector'], vec)
        self.put(nd.inputs['Scale'], scale)
        self.put(nd.inputs['Randomness'], randomness)
        return nd.outputs['Distance']

    def maprange(self, x, a, b, c=0.0, d=1.0, interp='LINEAR'):
        nd = self.new("ShaderNodeMapRange")
        nd.data_type = 'FLOAT'
        nd.interpolation_type = interp
        nd.clamp = True
        for i, v in enumerate((x, a, b, c, d)):
            self.put(nd.inputs[i], v)
        return nd.outputs[0]

    def vec(self, op, a, b):
        nd = self.new("ShaderNodeVectorMath", operation=op)
        self.put(nd.inputs[0], a)
        self.put(nd.inputs[1], b)
        return nd.outputs[0]

    def sep(self, v):
        nd = self.new("ShaderNodeSeparateXYZ")
        self.put(nd.inputs[0], v)
        return nd.outputs

    def ramp(self, fac, stops, interp='LINEAR'):
        nd = self.new("ShaderNodeValToRGB")
        cr = nd.color_ramp
        cr.interpolation = interp
        while len(cr.elements) > 1:
            cr.elements.remove(cr.elements[-1])
        cr.elements[0].position = stops[0][0]
        cr.elements[0].color = tuple(stops[0][1]) + (1.0,)
        for pos, col in stops[1:]:
            e = cr.elements.new(pos)
            e.color = tuple(col) + (1.0,)
        self.put(nd.inputs[0], fac)
        return nd.outputs[0]

    def bump(self, height, strength, distance=0.02):
        nd = self.new("ShaderNodeBump")
        self.put(nd.inputs['Strength'], strength)
        self.put(nd.inputs['Distance'], distance)
        self.put(nd.inputs['Height'], height)
        return nd.outputs['Normal']

    def principled(self, color, rough, normal=None, metallic=0.0, spec=0.35, extra=None):
        bs = self.new("ShaderNodeBsdfPrincipled")
        self.put(bs.inputs['Base Color'], color)
        self.put(bs.inputs['Roughness'], rough)
        self.put(bs.inputs['Metallic'], metallic)
        if 'Specular IOR Level' in bs.inputs:
            self.put(bs.inputs['Specular IOR Level'], spec)
        if normal is not None:
            self.put(bs.inputs['Normal'], normal)
        for k, v in (extra or {}).items():
            if k in bs.inputs:
                self.put(bs.inputs[k], v)
        out = self.new("ShaderNodeOutputMaterial")
        self.nt.links.new(bs.outputs[0], out.inputs['Surface'])
        return bs


def mat_coords(nb, ctx):
    C = SimpleNamespace()
    tc = nb.new("ShaderNodeTexCoord")
    oi = nb.new("ShaderNodeObjectInfo")
    off = nb.vec('MULTIPLY', oi.outputs['Random'], (37.1, 91.7, 13.3))
    C.co = nb.vec('ADD', tc.outputs['Object'], off)
    C.uv = tc.outputs['UV']
    geo = nb.new("ShaderNodeNewGeometry")
    P = nb.sep(geo.outputs['Position'])
    C.z = nb.math('SUBTRACT', P[2], ctx.origin_z)
    N = nb.sep(geo.outputs['Normal'])
    C.nz = N[2]
    at = nb.new("ShaderNodeAttribute")
    at.attribute_name = "arch_rand"
    C.rand = at.outputs['Fac']
    return C


def build_aged_surface(mat, ctx, S):
    """Generic weathered mineral surface (plaster / stone / masonry / concrete)."""
    p = ctx.p
    lvl = ctx.q['shader']
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    wthr, dirt, dmg, var = p.weathering, p.dirt, p.damage, p.material_variation
    n1 = nb.noise(co, S.get('mottle', 1.6), 6, 0.6)
    col = nb.mix(nb.maprange(n1, 0.5 - 0.25 * (0.3 + var), 0.5 + 0.25 * (0.3 + var)), S['c1'], S['c2'])
    if S.get('block_var', 0) > 0:
        bv = nb.math('MULTIPLY_ADD', nb.math('SUBTRACT', C.rand, 0.5), 2.0 * S['block_var'] * var, 1.0)
        col = nb.mix(1.0, col, bv, 'MULTIPLY')
        warm = nb.math('MULTIPLY', nb.maprange(C.rand, 0.75, 1.0), 0.6 * var)
        col = nb.mix(warm, col, S.get('c_warm', (0.5, 0.4, 0.27)))
    n2 = nb.noise(co, S.get('patch_scale', 0.45), 3, 0.5)
    col = nb.mix(nb.math('MULTIPLY', nb.maprange(n2, 0.5, 0.72), S.get('patch', 0.5) * (0.3 + wthr)), col, S['c_patch'])
    st = None
    if S.get('streak', 0) > 0:
        # long vertical run-off streaks, strongest right under each ledge (distance below the
        # nearest storey line) and modulated by a broad noise so they appear in clusters
        n3 = nb.noise(nb.vec('MULTIPLY', co, (5.0, 5.0, 0.3)), 1.6, 8, 0.62)
        ledge = nb.math('FRACT', nb.math('DIVIDE', nb.math('SUBTRACT', C.z, ctx.ledge_z0), ctx.ledge_period))
        under = nb.maprange(ledge, 0.25, 0.98, 0.45, 1.0)
        cluster = nb.maprange(nb.noise(co, 0.35, 2, 0.5), 0.35, 0.6, 0.35, 1.0)
        st = nb.maprange(n3, 0.44, 0.72)
        st = nb.math('MULTIPLY', nb.math('MULTIPLY', st, nb.math('MULTIPLY', under, cluster)),
                     S['streak'] * wthr * 1.5, clamp=True)
        col = nb.mix(st, col, S.get('c_streak', (0.30, 0.28, 0.25)), 'MULTIPLY')
    if S.get('damp', 0) > 0:
        dn = nb.noise(co, 2.5, 4, 0.6)
        zz = nb.math('MULTIPLY_ADD', dn, 0.45, C.z)
        dm = nb.math('MULTIPLY', nb.maprange(zz, S.get('damp_h', 1.2), 0.25), S['damp'] * wthr)
        col = nb.mix(dm, col, S.get('c_damp', (0.36, 0.35, 0.30)), 'MULTIPLY')
    if dirt > 0:
        up = nb.maprange(C.nz, 0.55, 0.95)
        dn2 = nb.maprange(nb.noise(co, 4.0, 3, 0.5), 0.35, 0.65)
        dust = nb.math('MULTIPLY', nb.math('MULTIPLY', up, dn2), S.get('dust', 0.6) * dirt)
        col = nb.mix(dust, col, S.get('c_dust', (0.30, 0.27, 0.22)))
    if lvl >= 1:
        ao = nb.new("ShaderNodeAmbientOcclusion")
        ao.samples = 8 if lvl >= 2 else 4
        ao.inputs['Distance'].default_value = 0.35
        cav = nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, ao.outputs['AO']), S.get('ao', 1.0) * (0.4 + dirt), clamp=True)
        col = nb.mix(cav, col, S.get('c_dirt', (0.22, 0.20, 0.17)), 'MULTIPLY')
    crack = None
    if lvl >= 1 and S.get('crack', 0) > 0 and dmg > 0:
        dco = nb.vec('ADD', co, nb.vec('MULTIPLY', nb.noise(co, 3.0, 4, 0.5, out='Color'), 0.18))
        dist = nb.voronoi_edge(dco, S.get('crack_scale', 1.4))
        cl = nb.maprange(dist, 0.0, S.get('crack_w', 0.0045), 1.0, 0.0)
        cmask = nb.maprange(nb.noise(co, 0.6, 2, 0.5), 0.66 - 0.12 * dmg, 0.74 - 0.1 * dmg)
        crack = nb.math('MULTIPLY', nb.math('MULTIPLY', cl, cmask), S['crack'] * 0.75)
        col = nb.mix(crack, col, (0.10, 0.085, 0.07))
    reveal = None
    if S.get('reveal', 0) > 0 and dmg > 0:
        rn = nb.noise(co, S.get('reveal_scale', 0.9), 6, 0.65)
        thr = 1.0 - 0.17 * dmg * S['reveal']
        reveal = nb.maprange(rn, thr - 0.025, thr + 0.005)
        bc = nb.mix(nb.noise(co, 9.0, 3, 0.6), (0.30, 0.11, 0.06), (0.20, 0.09, 0.05))
        col = nb.mix(reveal, col, bc)
    rough = nb.math('MULTIPLY_ADD', n1, S.get('rough_var', 0.15), S.get('rough', 0.85) - S.get('rough_var', 0.15) / 2)
    if st is not None:
        rough = nb.math('SUBTRACT', rough, nb.math('MULTIPLY', st, 0.08))
    normal = None
    if lvl >= 1:
        fine = nb.noise(co, S.get('bump_scale', 24.0), 8, 0.7)
        h = nb.math('MULTIPLY_ADD', n1, 0.6, fine)
        if S.get('pits', 0) > 0:
            pit = nb.maprange(nb.noise(co, 38.0, 2, 0.4), 0.62, 0.7)
            h = nb.math('SUBTRACT', h, nb.math('MULTIPLY', pit, S['pits']))
        if crack is not None:
            h = nb.math('SUBTRACT', h, nb.math('MULTIPLY', crack, 1.6))
        if reveal is not None:
            h = nb.math('SUBTRACT', h, nb.math('MULTIPLY', reveal, 1.4))
        normal = nb.bump(h, S.get('bump', 0.25) * (1.0 if lvl >= 2 else 0.6), 0.02)
    # final grading: dirt multiplies desaturate the albedo, so restore the warm sun-baked tone
    hs = nb.new("ShaderNodeHueSaturation")
    nb.put(hs.inputs['Saturation'], S.get('sat', 1.3))
    nb.put(hs.inputs['Value'], 1.0)
    nb.put(hs.inputs['Fac'], 1.0)
    nb.put(hs.inputs['Color'], col)
    nb.principled(hs.outputs['Color'], rough, normal, spec=S.get('spec', 0.3))


def build_paint_wood(mat, ctx, S):
    """Painted (or varnished) timber with sun-bleaching, peeling paint revealing grey wood."""
    p = ctx.p
    lvl = ctx.q['shader']
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    age = p.wood_aging
    wave = nb.new("ShaderNodeTexWave")
    wave.wave_type = 'BANDS'
    try:
        wave.bands_direction = 'Z'
    except Exception:
        pass
    nb.put(wave.inputs['Vector'], nb.vec('MULTIPLY', co, (1.0, 1.0, 0.12)))
    nb.put(wave.inputs['Scale'], 9.0)
    nb.put(wave.inputs['Distortion'], 7.0)
    nb.put(wave.inputs['Detail'], 3.0)
    grain = wave.outputs['Fac']
    wood = nb.mix(grain, S.get('wood1', (0.16, 0.13, 0.10)), S.get('wood2', (0.09, 0.07, 0.055)))
    n1 = nb.noise(co, 2.2, 5, 0.6)
    paint = nb.mix(nb.maprange(n1, 0.35, 0.7), S['c1'], S['c2'])
    bleach = nb.maprange(nb.noise(co, 0.8, 2, 0.5), 0.45, 0.75)
    paint = nb.mix(nb.math('MULTIPLY', bleach, 0.5 * (0.3 + age)), paint, S.get('c_bleach', (0.55, 0.52, 0.46)))
    pn = nb.noise(nb.vec('MULTIPLY', co, (1.0, 1.0, 0.35)), S.get('peel_scale', 4.5), 8, 0.7)
    thr = 1.0 - S.get('peel', 0.5) * age * 0.45
    peel = nb.maprange(pn, thr - 0.015, thr + 0.01)
    col = nb.mix(peel, paint, wood)
    n3 = nb.noise(nb.vec('MULTIPLY', co, (6.0, 6.0, 0.4)), 1.5, 6, 0.6)
    col = nb.mix(nb.math('MULTIPLY', nb.maprange(n3, 0.5, 0.75), 0.7 * p.weathering), col, (0.5, 0.47, 0.42), 'MULTIPLY')
    if lvl >= 1:
        ao = nb.new("ShaderNodeAmbientOcclusion")
        ao.samples = 6
        ao.inputs['Distance'].default_value = 0.15
        cav = nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, ao.outputs['AO']), 1.2 * (0.4 + p.dirt), clamp=True)
        col = nb.mix(cav, col, (0.25, 0.22, 0.2), 'MULTIPLY')
    rough = nb.math('ADD', nb.math('MULTIPLY', peel, 0.3), S.get('rough', 0.5))
    normal = None
    if lvl >= 1:
        h = nb.math('MULTIPLY_ADD', grain, nb.math('MULTIPLY', peel, 0.4), nb.math('MULTIPLY', peel, -0.8))
        h = nb.math('ADD', h, nb.math('MULTIPLY', nb.noise(co, 60.0, 4, 0.6), 0.2))
        normal = nb.bump(h, 0.25, 0.01)
    nb.principled(col, rough, normal, spec=0.4)


def build_metal(mat, ctx, S):
    p = ctx.p
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    n1 = nb.noise(co, 6.0, 6, 0.6)
    rust_n = nb.noise(co, 3.0, 8, 0.7)
    thr = 0.66 - 0.16 * p.weathering
    rust = nb.maprange(rust_n, thr, thr + 0.12)
    rc = nb.mix(n1, (0.11, 0.05, 0.025), (0.06, 0.03, 0.015))
    paint = nb.mix(nb.maprange(n1, 0.3, 0.7), S['c1'], S['c2'])
    col = nb.mix(rust, paint, rc)
    st = nb.maprange(nb.noise(nb.vec('MULTIPLY', co, (5, 5, 0.4)), 2.0, 5, 0.6), 0.55, 0.8)
    col = nb.mix(nb.math('MULTIPLY', st, 0.6 * p.weathering), col, (0.25, 0.12, 0.06))
    rough = nb.math('MULTIPLY_ADD', rust, 0.45, 0.42)
    metallic = nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, rust), S.get('metallic', 0.25))
    normal = None
    if ctx.q['shader'] >= 1:
        normal = nb.bump(nb.math('ADD', nb.math('MULTIPLY', rust, 0.6), nb.math('MULTIPLY', n1, 0.3)), 0.3, 0.01)
    nb.principled(col, rough, normal, metallic=metallic, spec=0.5)


def build_glass(mat, ctx, S):
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    dirt = nb.maprange(nb.noise(C.co, 3.0, 6, 0.6), 0.4, 0.75)
    if S.get('stained'):
        # aged, dusty vitral colours (muted - the panes are dirty and seen against a dark interior)
        col = nb.ramp(C.rand, [(0.0, (0.22, 0.05, 0.03)), (0.22, (0.05, 0.08, 0.17)), (0.44, (0.30, 0.20, 0.05)),
                               (0.62, (0.06, 0.13, 0.07)), (0.8, (0.26, 0.25, 0.22)), (0.9, (0.18, 0.06, 0.10))],
                      interp='CONSTANT')
        col = nb.mix(nb.math('MULTIPLY_ADD', dirt, 0.5 * ctx.p.dirt, 0.15), col, (0.10, 0.09, 0.07))
        nb.principled(col, nb.math('MULTIPLY_ADD', dirt, 0.3, 0.1), None, spec=0.45)
    else:
        col = nb.mix(nb.math('MULTIPLY', dirt, 0.8 * ctx.p.dirt), (0.015, 0.02, 0.02), (0.16, 0.15, 0.13))
        nb.principled(col, nb.math('MULTIPLY_ADD', dirt, 0.35, 0.03), None, spec=0.55)


def build_brick(mat, ctx, S):
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    br = nb.new("ShaderNodeTexBrick")
    nb.put(br.inputs['Vector'], C.uv)
    nb.put(br.inputs['Color1'], (0.30, 0.10, 0.05))
    nb.put(br.inputs['Color2'], (0.20, 0.07, 0.04))
    nb.put(br.inputs['Mortar'], (0.30, 0.28, 0.25))
    nb.put(br.inputs['Scale'], 1.0)
    nb.put(br.inputs['Mortar Size'], 0.01)
    nb.put(br.inputs['Brick Width'], 0.25)
    nb.put(br.inputs['Row Height'], 0.075)
    col = nb.mix(nb.maprange(nb.noise(C.co, 6.0, 4, 0.6), 0.3, 0.7), br.outputs['Color'], (0.2, 0.12, 0.08), 'MULTIPLY')
    h = nb.math('SUBTRACT', 1.0, br.outputs['Fac'])
    nb.principled(col, 0.9, nb.bump(h, 0.5, 0.01), spec=0.25)


def build_tile(mat, ctx, S):
    """Havana cement floor tiles: checker of faded red / cream with joints and wear."""
    p = ctx.p
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    ch = nb.new("ShaderNodeTexChecker")
    nb.put(ch.inputs['Vector'], C.uv)
    nb.put(ch.inputs['Color1'], (0.30, 0.09, 0.05))
    nb.put(ch.inputs['Color2'], (0.52, 0.47, 0.38))
    nb.put(ch.inputs['Scale'], 4.0)
    br = nb.new("ShaderNodeTexBrick")
    br.offset = 0.0
    nb.put(br.inputs['Vector'], C.uv)
    nb.put(br.inputs['Scale'], 1.0)
    nb.put(br.inputs['Brick Width'], 0.25)
    nb.put(br.inputs['Row Height'], 0.25)
    nb.put(br.inputs['Mortar Size'], 0.006)
    nb.put(br.inputs['Color1'], (1, 1, 1))
    nb.put(br.inputs['Color2'], (0.8, 0.8, 0.8))
    nb.put(br.inputs['Mortar'], (0.15, 0.14, 0.12))
    col = nb.mix(1.0, ch.outputs['Color'], br.outputs['Color'], 'MULTIPLY')
    wear = nb.maprange(nb.noise(C.co, 0.6, 3, 0.5), 0.35, 0.7)
    col = nb.mix(nb.math('MULTIPLY', wear, 0.55), col, (0.36, 0.33, 0.28))
    grime = nb.maprange(nb.noise(C.co, 3.0, 6, 0.6), 0.45, 0.8)
    col = nb.mix(nb.math('MULTIPLY', grime, 0.8 * p.dirt), col, (0.28, 0.25, 0.21), 'MULTIPLY')
    if ctx.q['shader'] >= 1:
        ao = nb.new("ShaderNodeAmbientOcclusion")
        ao.inputs['Distance'].default_value = 0.4
        cav = nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, ao.outputs['AO']), 1.4 * (0.4 + p.dirt), clamp=True)
        col = nb.mix(cav, col, (0.2, 0.18, 0.16), 'MULTIPLY')
    h = nb.math('SUBTRACT', 1.0, br.outputs['Fac'])
    nb.principled(col, nb.math('MULTIPLY_ADD', wear, 0.25, 0.45), nb.bump(h, 0.35, 0.005), spec=0.4)


def build_simple(mat, ctx, S):
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    if S.get('stripes'):
        wv = nb.new("ShaderNodeTexWave")
        wv.wave_type = 'BANDS'
        try:
            wv.bands_direction = 'Z'
            wv.wave_profile = 'SAW'
        except Exception:
            pass
        nb.put(wv.inputs['Vector'], co)
        nb.put(wv.inputs['Scale'], S['stripes'])
        fac = nb.maprange(wv.outputs['Fac'], 0.48, 0.52)
        col = nb.mix(fac, S['c1'], S['c2'])
    elif S.get('rand_ramp'):
        col = nb.ramp(C.rand, S['rand_ramp'])
        col = nb.mix(nb.maprange(nb.noise(co, 8.0, 3, 0.5), 0.3, 0.7), col, S['c2'], 'MULTIPLY')
    else:
        col = nb.mix(nb.maprange(nb.noise(co, S.get('scale', 3.0), 5, 0.6), 0.3, 0.7), S['c1'], S['c2'])
    if S.get('streak', 0) > 0:
        st = nb.maprange(nb.noise(nb.vec('MULTIPLY', co, (6, 6, 0.4)), 1.8, 6, 0.6), 0.5, 0.78)
        col = nb.mix(nb.math('MULTIPLY', st, S['streak'] * ctx.p.weathering), col, (0.35, 0.32, 0.28), 'MULTIPLY')
    if S.get('cracks') and ctx.q['shader'] >= 1:
        dist = nb.voronoi_edge(nb.vec('ADD', co, nb.vec('MULTIPLY', nb.noise(co, 2.0, 3, 0.5, out='Color'), 0.3)), S['cracks'])
        cl = nb.maprange(dist, 0.0, 0.006, 1.0, 0.0)
        cm = nb.maprange(nb.noise(co, 0.4, 2, 0.5), 0.5, 0.65)
        col = nb.mix(nb.math('MULTIPLY', nb.math('MULTIPLY', cl, cm), 0.6), col, (0.02, 0.02, 0.02))
    normal = None
    if ctx.q['shader'] >= 1 and S.get('bump', 0) > 0:
        normal = nb.bump(nb.noise(co, S.get('bump_scale', 30.0), 6, 0.6), S['bump'], 0.01)
    extra = {}
    if S.get('sheen'):
        extra['Sheen Weight'] = S['sheen']
    if S.get('sss'):
        extra['Subsurface Weight'] = S['sss']
    nb.principled(col, S.get('rough', 0.6), normal, metallic=S.get('metallic', 0.0), spec=S.get('spec', 0.4), extra=extra)


MATERIAL_SPECS = {
    M.plaster: (build_aged_surface, dict(c1=(0.56, 0.45, 0.29), c2=(0.44, 0.36, 0.24), c_patch=(0.33, 0.29, 0.21),
                                         patch=0.8, streak=1.3, damp=0.9, crack=1.0, reveal=1.0, rough=0.88, bump=0.3, sat=1.35,
                                         c_streak=(0.20, 0.18, 0.15))),
    M.plaster_wet: (build_aged_surface, dict(c1=(0.52, 0.43, 0.29), c2=(0.38, 0.32, 0.23), c_patch=(0.26, 0.24, 0.19),
                                             streak=1.7, patch=1.0, damp=1.1, damp_h=1.6, crack=1.0, reveal=1.4,
                                             rough=0.9, bump=0.3, c_streak=(0.17, 0.16, 0.14))),
    M.limestone: (build_aged_surface, dict(c1=(0.55, 0.46, 0.33), c2=(0.42, 0.36, 0.27), c_patch=(0.31, 0.28, 0.22),
                                           block_var=0.4, streak=1.1, damp=0.8, crack=0.5, crack_scale=2.2,
                                           pits=0.4, rough=0.82, bump=0.35, mottle=2.5, c_warm=(0.55, 0.42, 0.26),
                                           c_streak=(0.30, 0.28, 0.24))),
    M.stone: (build_aged_surface, dict(c1=(0.53, 0.46, 0.35), c2=(0.38, 0.33, 0.26), c_patch=(0.27, 0.25, 0.21),
                                       block_var=0.25, streak=1.4, damp=0.7, crack=0.6, crack_scale=2.5, pits=0.5,
                                       rough=0.8, bump=0.35, mottle=3.0, c_streak=(0.26, 0.25, 0.22))),
    M.masonry: (build_aged_surface, dict(c1=(0.36, 0.31, 0.24), c2=(0.24, 0.21, 0.17), c_patch=(0.20, 0.19, 0.15),
                                         block_var=0.3, streak=1.0, damp=1.2, damp_h=1.3, crack=0.8, reveal=0.6,
                                         pits=0.6, rough=0.9, bump=0.4, c_damp=(0.28, 0.30, 0.24))),
    M.concrete: (build_aged_surface, dict(c1=(0.31, 0.30, 0.28), c2=(0.23, 0.22, 0.21), c_patch=(0.2, 0.2, 0.19),
                                          streak=0.6, damp=0.6, crack=1.0, rough=0.88, bump=0.3, pits=0.5, sat=1.0)),
    M.sidewalk: (build_aged_surface, dict(c1=(0.33, 0.32, 0.30), c2=(0.25, 0.24, 0.22), c_patch=(0.18, 0.17, 0.16),
                                          block_var=0.25, damp=0.0, crack=1.2, crack_scale=0.9, rough=0.9, bump=0.3,
                                          dust=1.0, pits=0.4, sat=1.0)),
    M.roof: (build_aged_surface, dict(c1=(0.22, 0.21, 0.20), c2=(0.14, 0.13, 0.13), c_patch=(0.3, 0.29, 0.27),
                                      patch=1.0, crack=1.0, rough=0.9, bump=0.3, sat=1.0)),
    M.neighbor: (build_aged_surface, dict(c1=(0.40, 0.38, 0.34), c2=(0.29, 0.28, 0.26), c_patch=(0.22, 0.21, 0.19),
                                          streak=1.6, patch=1.0, damp=1.2, damp_h=1.8, crack=1.0, reveal=1.2,
                                          rough=0.9, bump=0.3, c_streak=(0.3, 0.3, 0.29), sat=1.0)),
    M.interior: (build_simple, dict(c1=(0.22, 0.19, 0.16), c2=(0.14, 0.12, 0.10), rough=0.9, bump=0.1)),
    M.grime: (build_simple, dict(c1=(0.06, 0.05, 0.035), c2=(0.11, 0.09, 0.06), rough=0.95, scale=5.0, bump=0.2)),
    M.soil: (build_simple, dict(c1=(0.16, 0.12, 0.08), c2=(0.26, 0.23, 0.18), rough=0.95, scale=1.5, bump=0.4,
                                bump_scale=12.0)),
    M.asphalt: (build_simple, dict(c1=(0.055, 0.055, 0.055), c2=(0.11, 0.105, 0.1), rough=0.85, scale=6.0, bump=0.4,
                                   cracks=0.25, bump_scale=60.0)),
    M.brick: (build_brick, {}),
    M.tile: (build_tile, {}),
    M.wood_paint: (build_paint_wood, dict(c1=(0.13, 0.22, 0.20), c2=(0.22, 0.29, 0.26), peel=0.9,
                                          c_bleach=(0.45, 0.50, 0.46), rough=0.55)),
    M.wood_dark: (build_paint_wood, dict(c1=(0.075, 0.045, 0.025), c2=(0.13, 0.08, 0.045), peel=0.35,
                                         c_bleach=(0.25, 0.2, 0.15), rough=0.6, wood1=(0.2, 0.15, 0.1))),
    M.red: (build_paint_wood, dict(c1=(0.30, 0.055, 0.03), c2=(0.42, 0.13, 0.08), peel=1.0,
                                   c_bleach=(0.5, 0.33, 0.28), rough=0.55)),
    M.yellow: (build_paint_wood, dict(c1=(0.72, 0.50, 0.10), c2=(0.62, 0.46, 0.18), peel=0.8,
                                      c_bleach=(0.75, 0.65, 0.45), rough=0.6, peel_scale=3.0)),
    M.metal: (build_metal, dict(c1=(0.035, 0.04, 0.035), c2=(0.07, 0.075, 0.07), metallic=0.3)),
    M.glass: (build_glass, {}),
    M.stained: (build_glass, dict(stained=True)),
    M.plant: (build_simple, dict(rand_ramp=[(0.0, (0.05, 0.16, 0.03)), (0.5, (0.12, 0.25, 0.04)),
                                            (0.85, (0.25, 0.28, 0.06)), (1.0, (0.3, 0.22, 0.08))],
                                 c2=(0.8, 0.85, 0.8), rough=0.55, sss=0.15)),
    M.tank_green: (build_simple, dict(stripes=3.2, c1=(0.04, 0.22, 0.07), c2=(0.62, 0.64, 0.60), rough=0.42,
                                      streak=1.2, spec=0.45)),
    M.tank_blue: (build_simple, dict(c1=(0.03, 0.12, 0.40), c2=(0.06, 0.18, 0.45), rough=0.45, streak=1.0)),
    M.cloth_blue: (build_simple, dict(c1=(0.04, 0.12, 0.45), c2=(0.08, 0.2, 0.55), rough=0.85, sheen=0.5, bump=0.1)),
    M.cloth_red: (build_simple, dict(c1=(0.5, 0.04, 0.04), c2=(0.6, 0.1, 0.08), rough=0.85, sheen=0.5, bump=0.1)),
    M.rubber: (build_simple, dict(c1=(0.02, 0.02, 0.02), c2=(0.04, 0.04, 0.04), rough=0.6)),
}


def get_or_build_material(name, ctx):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    mat[TAG] = 1
    fn, spec = MATERIAL_SPECS.get(name, (build_simple, dict(c1=(0.5, 0.5, 0.5), c2=(0.4, 0.4, 0.4))))
    try:
        fn(mat, ctx, spec)
    except Exception as e:
        ctx.warn("Material %s fell back to a simple shader (%s)" % (name, e))
        traceback.print_exc()
        build_simple(mat, ctx, dict(c1=spec.get('c1', (0.5, 0.5, 0.5)), c2=spec.get('c2', (0.4, 0.4, 0.4))))
    c = spec.get('c1', (0.5, 0.45, 0.4))
    mat.diffuse_color = (c[0] ** 0.6, c[1] ** 0.6, c[2] ** 0.6, 1.0)
    mat.roughness = spec.get('rough', 0.8)
    return mat


# ============================================================================
#  SECTION 10 — GENERATION PIPELINE
# ============================================================================

def find_root():
    for obj in bpy.data.objects:
        if obj.get(TAG) and obj.type == 'EMPTY' and obj.name.startswith("AG_ROOT"):
            return obj
    return None


def generate_building(context, quality=None):
    """Delete any previous result and build the whole asset. Returns the GenContext."""
    scene = context.scene
    p = scene.arch_gen
    qk = quality or p.quality
    delete_generated(scene)
    ctx = GenContext(scene, p, qk)
    origin = scene.cursor.location.copy() if p.place_at_cursor else Vector((0, 0, 0))
    ctx.origin_z = origin.z
    ensure_collections(ctx)
    root = bpy.data.objects.new("AG_ROOT", None)
    root.empty_display_type = 'ARROWS'
    root.empty_display_size = 2.0
    root[TAG] = 1
    root["ag_seed"] = p.seed
    root["ag_quality"] = qk
    ctx.colls["BUILDING_STRUCTURE"].objects.link(root)
    ctx.root = root
    timings = {}

    def run(name, fn, *args):
        t = time.time()
        fn(*args)
        timings[name] = time.time() - t

    L = compute_layout(p, ctx)
    ctx.ledge_z0 = L.L2 - L.st - L.eb
    ctx.ledge_period = max(2.5, (L.L3 - 0.78 * L.cs) - ctx.ledge_z0)
    openings = plan_openings(ctx, L)
    run("structure", build_structure, ctx, L, openings)
    run("cornices", build_cornices, ctx, L)
    run("facade", build_facade, ctx, L, openings)
    run("columns", build_columns, ctx, L)
    run("balconies", build_balconies, ctx, L)
    run("stairs", build_stairs, ctx, L)
    run("openings", build_openings, ctx, L, openings)
    run("weathering", build_material_details, ctx, L, openings)
    if p.use_props:
        run("ground", build_ground, ctx, L)
        run("fence", build_fence, ctx, L)
        run("neighbors", build_neighbors, ctx, L)
        run("utilities", build_utilities, ctx, L)
        run("tanks", build_tanks, ctx, L)
        run("plants", build_plants, ctx, L)
        run("laundry", build_laundry, ctx, L)
    if p.create_cameras:
        run("cameras", build_cameras, ctx, L)
    if p.create_lighting:
        run("lighting", build_lighting, ctx, L)
    root.location = origin
    root.rotation_euler = (0.0, 0.0, p.orientation)
    faces = 0
    seen = set()
    for obj in ctx.objects:
        if obj.type == 'MESH' and obj.data.name not in seen:
            seen.add(obj.data.name)
            faces += len(obj.data.polygons) * max(1, sum(1 for o in ctx.objects if o.data == obj.data) if
                                                  obj.name.startswith("Column_") else 1)
    ctx.stats = dict(objects=len(ctx.objects), faces=faces, seconds=time.time() - ctx.t0, timings=timings,
                     materials=len(ctx.mats))
    p.last_report = "%s: %d objects, %s faces, %.1fs" % (qk.title(), len(ctx.objects), f"{faces:,}",
                                                         ctx.stats['seconds'])
    print("[ArchGen]", p.last_report, {k: round(v, 2) for k, v in timings.items()})
    return ctx


def configure_final_render(scene):
    try:
        scene.render.engine = 'CYCLES'
        scene.cycles.samples = 256
        scene.cycles.use_denoising = True
        scene.cycles.max_bounces = 8
    except Exception:
        pass
    try:
        scene.view_settings.view_transform = 'AgX'
    except Exception:
        pass


# ============================================================================
#  SECTION 11 — PROPERTIES, OPERATORS, USER INTERFACE
# ============================================================================

def _update_orientation(self, context):
    root = find_root()
    if root is not None:
        root.rotation_euler = (0.0, 0.0, self.orientation)


class ArchGenProperties(bpy.types.PropertyGroup):
    # quality / seed
    quality: EnumProperty(name="Quality", default='HIGH', items=[
        ('PREVIEW', "Preview", "Fast blockout-level detail, simple shaders"),
        ('MEDIUM', "Medium", "Moderate geometry, ashlar blocks, louvers, basic weathering"),
        ('HIGH', "High", "Full ornament set, dentils, bevels, full shader weathering"),
        ('ULTRA', "Ultra", "Highest resolution curves, profiles, stairs and bevels")])
    seed: IntProperty(name="Seed", default=1924, min=0, max=999999, description="Seed for reproducible variation")
    geometry_detail: FloatProperty(name="Geometry Detail", default=1.0, min=0.4, max=2.0,
                                   description="Multiplier on curve/lathe resolution of the chosen preset")
    # architecture
    building_width: FloatProperty(name="Building Width", default=14.0, min=10.0, max=26.0, unit='LENGTH')
    building_depth: FloatProperty(name="Building Depth", default=15.0, min=11.0, max=30.0, unit='LENGTH')
    building_height: FloatProperty(name="Building Height", default=10.6, min=8.0, max=16.0, unit='LENGTH',
                                   description="Height of the main roof (top of roof slab) above the street")
    floor_height: FloatProperty(name="Floor Height", default=4.6, min=3.4, max=6.0, unit='LENGTH',
                                description="Height of the ground (piano nobile) storey")
    wall_thickness: FloatProperty(name="Wall Thickness", default=0.45, min=0.25, max=0.8, unit='LENGTH')
    column_radius: FloatProperty(name="Column Radius", default=0.16, min=0.10, max=0.30, unit='LENGTH')
    column_height: FloatProperty(name="Column Height", default=0.0, min=0.0, max=6.0, unit='LENGTH',
                                 description="0 = fill the storey. Smaller values raise the columns on pedestals")
    column_count: IntProperty(name="Front Columns", default=4, min=2, max=8,
                              description="Columns along the straight front (plus one on the curved corner)")
    balcony_depth: FloatProperty(name="Balcony Depth", default=3.0, min=1.8, max=5.0, unit='LENGTH')
    balcony_curvature: FloatProperty(name="Balcony Curvature", default=2.2, min=0.0, max=4.0, unit='LENGTH',
                                     description="Radius of the curved balcony corner (0 = square corner)")
    baluster_spacing: FloatProperty(name="Baluster Spacing", default=0.21, min=0.15, max=0.4, unit='LENGTH')
    stair_width: FloatProperty(name="Stair Width", default=2.0, min=1.0, max=4.0, unit='LENGTH')
    stair_height: FloatProperty(name="Stair Height", default=1.65, min=0.6, max=3.0, unit='LENGTH',
                                description="Height of the raised podium the exterior stairs climb")
    side_windows: IntProperty(name="Windows per Side", default=4, min=1, max=10,
                              description="Number of windows per floor on each side facade")
    front_doors: IntProperty(name="Doors per Floor", default=4, min=1, max=8,
                             description="Number of arched doors on the loggia facade per floor")
    cornice_scale: FloatProperty(name="Cornice Size", default=1.0, min=0.5, max=1.8)
    parapet_height: FloatProperty(name="Parapet Height", default=0.95, min=0.4, max=1.8, unit='LENGTH')
    attic_height: FloatProperty(name="Attic Height", default=0.55, min=0.0, max=1.5, unit='LENGTH',
                                description="Raised central attic above the parapet (0 = none)")
    # detail
    decor_density: FloatProperty(name="Decorative Density", default=1.0, min=0.0, max=1.5, subtype='FACTOR')
    damage: FloatProperty(name="Surface Damage", default=0.5, min=0.0, max=1.0, subtype='FACTOR')
    weathering: FloatProperty(name="Weathering", default=0.75, min=0.0, max=1.0, subtype='FACTOR')
    material_variation: FloatProperty(name="Material Variation", default=0.6, min=0.0, max=1.0, subtype='FACTOR')
    wood_aging: FloatProperty(name="Wood Aging", default=0.6, min=0.0, max=1.0, subtype='FACTOR')
    stone_irregularity: FloatProperty(name="Stone Irregularity", default=0.5, min=0.0, max=1.0, subtype='FACTOR')
    dirt: FloatProperty(name="Dirt Accumulation", default=0.7, min=0.0, max=1.0, subtype='FACTOR')
    # options
    orientation: FloatProperty(name="Facade Orientation", default=0.0, subtype='ANGLE', update=_update_orientation,
                               description="Rotation of the whole asset around Z (front faces -Y at 0)")
    place_at_cursor: BoolProperty(name="Place at 3D Cursor", default=False)
    use_materials: BoolProperty(name="Generate Materials", default=True)
    use_props: BoolProperty(name="Environmental Props", default=True)
    separate_collections: BoolProperty(name="Separate Collections", default=True)
    create_cameras: BoolProperty(name="Create Cameras", default=True)
    create_lighting: BoolProperty(name="Lighting Setup", default=True)
    use_atmosphere: BoolProperty(name="Atmospheric Haze", default=False)
    last_report: StringProperty(name="Last Result", default="")


def _object_mode(context):
    if context.mode != 'OBJECT' and context.active_object is not None:
        try:
            bpy.ops.object.mode_set(mode='OBJECT')
        except Exception:
            pass


def _run_generation(op, context, quality=None, verb="Generated"):
    _object_mode(context)
    try:
        ctx = generate_building(context, quality)
    except Exception as e:
        traceback.print_exc()
        delete_generated(context.scene)
        context.scene.arch_gen.last_report = "FAILED: %s" % e
        op.report({'ERROR'}, "Architectural Generator failed: %s (see system console)" % e)
        return {'CANCELLED'}
    msg = "%s building — %s" % (verb, context.scene.arch_gen.last_report)
    if ctx.warnings:
        op.report({'WARNING'}, msg + " | " + "; ".join(ctx.warnings))
    else:
        op.report({'INFO'}, msg)
    return {'FINISHED'}


class ARCHGEN_OT_generate(bpy.types.Operator):
    bl_idname = "archgen.generate"
    bl_label = "Generate Building"
    bl_description = "Generate the building with the current settings (replaces a previous result)"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        verb = "Replaced" if find_root() else "Generated"
        return _run_generation(self, context, verb=verb)


class ARCHGEN_OT_regenerate(bpy.types.Operator):
    bl_idname = "archgen.regenerate"
    bl_label = "Regenerate"
    bl_description = "Delete the current building and rebuild it from the current parameters"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        return _run_generation(self, context, verb="Regenerated")


class ARCHGEN_OT_delete(bpy.types.Operator):
    bl_idname = "archgen.delete"
    bl_label = "Delete Building"
    bl_description = "Remove every object, mesh and collection created by the generator"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        _object_mode(context)
        n = delete_generated(context.scene)
        context.scene.arch_gen.last_report = "Deleted %d objects" % n
        self.report({'INFO'}, "Deleted %d generated objects" % n)
        return {'FINISHED'}


class ARCHGEN_OT_randomize(bpy.types.Operator):
    bl_idname = "archgen.randomize"
    bl_label = "Randomize Details"
    bl_description = "Pick a new seed (door states, block pattern, damage, props) and regenerate"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        context.scene.arch_gen.seed = random.randint(1, 999999)
        return _run_generation(self, context, verb="Randomized")


class ARCHGEN_OT_reset(bpy.types.Operator):
    bl_idname = "archgen.reset"
    bl_label = "Reset Parameters"
    bl_description = "Restore every parameter to its default value"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        p = context.scene.arch_gen
        for name in ArchGenProperties.__annotations__.keys():
            if name != "last_report":
                p.property_unset(name)
        self.report({'INFO'}, "Parameters reset to defaults")
        return {'FINISHED'}


class ARCHGEN_OT_preview(bpy.types.Operator):
    bl_idname = "archgen.preview"
    bl_label = "Create Preview"
    bl_description = "Fast generation with the Preview preset"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        context.scene.arch_gen.quality = 'PREVIEW'
        return _run_generation(self, context, verb="Preview")


class ARCHGEN_OT_final(bpy.types.Operator):
    bl_idname = "archgen.final"
    bl_label = "Final Quality Generation"
    bl_description = "Generate with the Ultra preset and configure Cycles for a final render"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        context.scene.arch_gen.quality = 'ULTRA'
        res = _run_generation(self, context, verb="Final")
        if res == {'FINISHED'}:
            configure_final_render(context.scene)
        return res


class ARCHGEN_PT_main(bpy.types.Panel):
    bl_label = "Architectural Generator"
    bl_idname = "ARCHGEN_PT_main"
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = "ARCHITECTURAL GENERATOR"

    def draw(self, context):
        layout = self.layout
        p = context.scene.arch_gen
        col = layout.column(align=True)
        col.scale_y = 1.5
        col.operator("archgen.generate", icon='HOME')
        row = layout.row(align=True)
        row.operator("archgen.regenerate", icon='FILE_REFRESH')
        row.operator("archgen.delete", icon='TRASH')
        row = layout.row(align=True)
        row.operator("archgen.randomize", icon='MOD_NOISE')
        row.operator("archgen.reset", icon='LOOP_BACK')
        row = layout.row(align=True)
        row.operator("archgen.preview", icon='HIDE_OFF')
        row.operator("archgen.final", icon='RENDER_STILL')
        if p.last_report:
            box = layout.box()
            box.label(text=p.last_report, icon='ERROR' if p.last_report.startswith("FAILED") else 'INFO')


class _Sub:
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = "ARCHITECTURAL GENERATOR"
    bl_parent_id = "ARCHGEN_PT_main"


class ARCHGEN_PT_quality(_Sub, bpy.types.Panel):
    bl_label = "Quality & Seed"

    def draw(self, context):
        p = context.scene.arch_gen
        lay = self.layout
        lay.row().prop(p, "quality", expand=True)
        lay.prop(p, "geometry_detail")
        lay.prop(p, "seed")


class ARCHGEN_PT_architecture(_Sub, bpy.types.Panel):
    bl_label = "Architecture"

    def draw(self, context):
        p = context.scene.arch_gen
        lay = self.layout
        c = lay.column(align=True)
        c.label(text="Massing")
        for n in ("building_width", "building_depth", "building_height", "floor_height", "wall_thickness"):
            c.prop(p, n)
        c = lay.column(align=True)
        c.label(text="Columns & Balcony")
        for n in ("column_radius", "column_height", "column_count", "balcony_depth", "balcony_curvature",
                  "baluster_spacing"):
            c.prop(p, n)
        c = lay.column(align=True)
        c.label(text="Stairs & Openings")
        for n in ("stair_width", "stair_height", "front_doors", "side_windows"):
            c.prop(p, n)
        c = lay.column(align=True)
        c.label(text="Cornice & Roof")
        for n in ("cornice_scale", "parapet_height", "attic_height"):
            c.prop(p, n)


class ARCHGEN_PT_detail(_Sub, bpy.types.Panel):
    bl_label = "Detail & Weathering"

    def draw(self, context):
        p = context.scene.arch_gen
        c = self.layout.column(align=True)
        for n in ("decor_density", "damage", "weathering", "material_variation", "wood_aging",
                  "stone_irregularity", "dirt"):
            c.prop(p, n, slider=True)


class ARCHGEN_PT_options(_Sub, bpy.types.Panel):
    bl_label = "Options"

    def draw(self, context):
        p = context.scene.arch_gen
        lay = self.layout
        lay.prop(p, "orientation")
        c = lay.column(align=True)
        for n in ("place_at_cursor", "use_materials", "use_props", "separate_collections", "create_cameras",
                  "create_lighting", "use_atmosphere"):
            c.prop(p, n)


CLASSES = (
    ArchGenProperties,
    ARCHGEN_OT_generate, ARCHGEN_OT_regenerate, ARCHGEN_OT_delete, ARCHGEN_OT_randomize,
    ARCHGEN_OT_reset, ARCHGEN_OT_preview, ARCHGEN_OT_final,
    ARCHGEN_PT_main, ARCHGEN_PT_quality, ARCHGEN_PT_architecture, ARCHGEN_PT_detail, ARCHGEN_PT_options,
)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.arch_gen = PointerProperty(type=ArchGenProperties)


def unregister():
    del bpy.types.Scene.arch_gen
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)


if __name__ == "__main__":
    register()
