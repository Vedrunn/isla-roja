# SPDX-License-Identifier: GPL-3.0-or-later
"""
HAVANA ARCHITECTURE GENERATOR
=============================

Procedural generator for a weathered Caribbean-colonial / early 20th-century urban
CORNER building (Centro Habana type): two street facades meeting at a sharp corner,
a tall utilitarian ground floor, a heavy projecting balcony slab on brackets that
wraps the corner, tall traditional wooden windows in moulded surrounds, string
courses and a crowning cornice, and the ruined shell of a lost top floor above the
corner.  Plaster is a real geometric skin cut by a damage field, so the exposed
brick underneath is genuine geometry with broken plaster edges.

Install: Edit > Preferences > Add-ons > (v dropdown) Install from Disk... > this file
Panel:   3D Viewport > Sidebar (N) > HAVANA ARCHITECTURE GENERATOR
"""

bl_info = {
    "name": "Havana Architecture Generator (Weathered Corner Building)",
    "author": "Generated with Claude",
    "version": (1, 0, 0),
    "blender": (4, 2, 0),
    "location": "View3D > Sidebar > HAVANA ARCHITECTURE GENERATOR",
    "description": "Procedurally generates a detailed, weathered Havana corner building with a "
                   "wrapping balcony slab, wooden windows, damaged plaster over brick, a ruined "
                   "rooftop level, procedural materials, street props and a presentation scene",
    "category": "Add Mesh",
}

import bpy
import math
import random
import time
import traceback
import zlib
from types import SimpleNamespace

import numpy as np
from mathutils import Matrix, Vector
from bpy.props import (BoolProperty, EnumProperty, FloatProperty, FloatVectorProperty,
                       IntProperty, PointerProperty, StringProperty)

# ============================================================================
#  SECTION 0 - CONSTANTS AND QUALITY PRESETS
# ============================================================================

TAG = "havana_gen"                      # custom property marking every generated datablock
ROOT_COLLECTION = "HAVANA_CORNER_BUILDING"
SINGLE_COLLECTION = "HAVANA_ALL"
CAR_COLLECTION = "PROP_VINTAGE_CAR"
COLLECTION_KEYS = [
    "BUILDING_STRUCTURE", "FACADE", "CORNER_DETAILS", "CORNICES_AND_BALCONIES",
    "WINDOWS_AND_DOORS", "ROOFTOP", "STRUCTURAL_SUPPORTS", "MATERIAL_DETAILS",
    "WEATHERING", "ENVIRONMENTAL_PROPS", "LIGHTING_AND_CAMERAS",
]

# Every preset changes real geometry (grid density of the plaster skin, curve and
# profile resolution, louvres, hardware, erosion sampling, bevels, brick relief)
# and shader quality.
QUALITY = {
    "PREVIEW": dict(cell=0.30, arc=4, profile=0, bevel=0, weighted=False, louvers=False,
                    variants=2, rail=0, shader=0, erosion=0.0, sweep_step=0.0, debris=0.25,
                    plants=0.25, hardware=False, modillions=False, dentils=False, bricks=False,
                    rebar=False, car_seg=10, interior=False, tiles=False, panels=False),
    "MEDIUM": dict(cell=0.19, arc=8, profile=1, bevel=1, weighted=True, louvers=True,
                   variants=3, rail=1, shader=1, erosion=0.7, sweep_step=0.40, debris=0.6,
                   plants=0.6, hardware=True, modillions=True, dentils=False, bricks=False,
                   rebar=True, car_seg=16, interior=True, tiles=True, panels=True),
    "HIGH": dict(cell=0.13, arc=12, profile=2, bevel=2, weighted=True, louvers=True,
                 variants=5, rail=2, shader=2, erosion=1.0, sweep_step=0.22, debris=1.0,
                 plants=1.0, hardware=True, modillions=True, dentils=True, bricks=False,
                 rebar=True, car_seg=24, interior=True, tiles=True, panels=True),
    "ULTRA": dict(cell=0.085, arc=18, profile=3, bevel=3, weighted=True, louvers=True,
                  variants=8, rail=2, shader=2, erosion=1.0, sweep_step=0.12, debris=1.6,
                  plants=1.5, hardware=True, modillions=True, dentils=True, bricks=True,
                  rebar=True, car_seg=32, interior=True, tiles=True, panels=True),
}


class M:
    """Material names (all procedural, prefixed HV_)."""
    plaster_cream = "HV_Plaster_AgedCream"           # 1
    plaster_beige = "HV_Plaster_WeatheredBeige"      # 2
    plaster_gray = "HV_Plaster_DirtyGray"            # 3
    brick_red = "HV_Brick_ExposedRed"                # 4
    brick_brown = "HV_Brick_OldBrown"                # 5
    limestone = "HV_Limestone_Weathered"             # 6
    concrete = "HV_Concrete_Aged"                    # 7
    masonry = "HV_Masonry_Darkened"                  # 8
    wood_brown = "HV_Wood_OldBrown"                  # 9
    wood_paint = "HV_Wood_FadedPaint"                # 10
    metal = "HV_Metal_Weathered"                     # 11
    glass = "HV_Glass_Traditional"                   # 12
    rust = "HV_Metal_Rusted"                         # 13
    dirt = "HV_Dirt_Accumulated"                     # 14
    plaster_wet = "HV_Plaster_WaterStained"          # 15
    interior = "HV_Interior_Dark"
    roof = "HV_Roof_Membrane"
    asphalt = "HV_Street_Asphalt"
    sidewalk = "HV_Street_Sidewalk"
    soil = "HV_Soil"
    plant = "HV_Vegetation"
    cable = "HV_Cable"
    fibre = "HV_FibreCement"
    neighbor_teal = "HV_Neighbor_Teal"
    neighbor_cream = "HV_Neighbor_Cream"
    neighbor_pink = "HV_Neighbor_Rose"
    neighbor_ochre = "HV_Neighbor_Ochre"
    neighbor_blue = "HV_Neighbor_PaleBlue"
    neighbor_lime = "HV_Neighbor_LimeWhite"
    distant = "HV_City_DistantFacades"
    sign = "HV_Sign_Enamel"
    car_paint = "HV_Car_Paint_Turquoise"
    car_white = "HV_Car_Paint_White"
    car_chrome = "HV_Car_Chrome"
    car_glass = "HV_Car_Glass"
    car_rubber = "HV_Car_Rubber"
    car_interior = "HV_Car_Interior"
    car_light = "HV_Car_Lamp"
    car_red = "HV_Car_Taillight"


# ============================================================================
#  SECTION 1 - GEOMETRY TOOLKIT (pure python / numpy; no bpy.ops anywhere)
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
    n = max(1, int(n))
    out = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        if z is None:
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        else:
            out.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
    return out


def quarter(cx, cz, r, a0, a1, n):
    return [(cx + r * math.cos(a), cz + r * math.sin(a))
            for a in [a0 + (a1 - a0) * i / max(1, n) for i in range(n + 1)]]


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
    jit = []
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
                verts.append((X, Y + dy, Z + dz))
                idx[(sx, sy, sz, 'y')] = len(verts)
                verts.append((X + dx, Y, Z + dz))
                idx[(sx, sy, sz, 'z')] = len(verts)
                verts.append((X + dx, Y + dy, Z))
                jit += [j, j, j]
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
    # orient on the clean box, then jitter: jitter larger than the chamfer could
    # otherwise fool the outward test and flip single faces
    faces = orient_outward(verts, faces, center)
    verts = [(v[0] + j[0], v[1] + j[1], v[2] + j[2]) for v, j in zip(verts, jit)]
    return verts, faces


def prim_lathe(profile, seg, cap_bottom=True, cap_top=True, phase=0.0):
    """Surface of revolution around Z. profile: [(r, z)], normally from bottom to top.
    A profile drawn the other way (top to bottom along the outside) is reversed, so the
    faces always point away from the axis: the sign of the area enclosed by the profile
    and the axis tells the direction."""
    prof = dedupe(profile, closed=False)
    loop = [(0.0, prof[0][1])] + list(prof) + [(0.0, prof[-1][1])]
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(loop, loop[1:] + loop[:1]))
    if area < 0:
        prof = prof[::-1]
        cap_bottom, cap_top = cap_top, cap_bottom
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


def prim_extrude_oz(poly, width):
    """Extrude a 2D outline drawn in the (o, z) plane (o = outward from a wall) along the
    wall direction.  Result: x along the wall (-w/2..w/2), y = -o (outward is -Y), z up."""
    v, f = prim_prism(poly, width, z0=-width / 2.0)
    verts = [(c, -a, b) for (a, b, c) in v]
    # (a, b, c) -> (c, -a, b) is a proper rotation (det +1), winding is preserved
    return verts, f


def prim_cylinder_between(p0, p1, r, seg=8, cap=True):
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


def prim_beam_between(p0, p1, w, h, up=(0.0, 0.0, 1.0)):
    """Rectangular bar of section w x h from p0 to p1."""
    p0 = Vector(p0)
    p1 = Vector(p1)
    d = p1 - p0
    L = d.length
    if L < 1e-6:
        return [], []
    t = d / L
    u = Vector(up)
    if abs(t.dot(u)) > 0.95:
        u = Vector((1, 0, 0))
    s = t.cross(u).normalized()
    u = t.cross(s).normalized()           # (s, u, t) right-handed -> outward winding kept
    m = frame_matrix(s, u, t, p0)
    v, f = prim_box(-w / 2, -h / 2, 0, w / 2, h / 2, L)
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


def prim_sweep(profile, pts, closed=False, up=(0.0, 0.0, 1.0), cap=True, erode=None, mat_fn=None):
    """Sweep a closed 2D profile [(o, z)] along a path.
    o = offset to the right of the travel direction (outward when the path keeps the
    building on its left), z = offset along 'up'.  erode(i, k, o, z, s) may perturb
    profile points per path sample.  mat_fn(nx, nz) -> material per profile edge, where
    (nx, nz) is the edge's outward 2D normal (independent of profile winding).
    Returns verts, faces, mats (mats is None without mat_fn)."""
    prof = ccw(dedupe(profile))
    pts = dedupe(pts, closed=closed)
    if len(pts) < 2:
        return [], [], None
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
    edge_mats = None
    if mat_fn is not None:
        edge_mats = []
        for k in range(m):
            a = prof[k]
            b = prof[(k + 1) % m]
            dx, dz = b[0] - a[0], b[1] - a[1]
            L = math.hypot(dx, dz) or 1.0
            edge_mats.append(mat_fn(dz / L, -dx / L))
    faces = []
    mats = [] if mat_fn is not None else None
    nseg = n if closed else n - 1
    for i in range(nseg):
        i1 = (i + 1) % n
        for k in range(m):
            k1 = (k + 1) % m
            faces.append((i * m + k, i1 * m + k, i1 * m + k1, i * m + k1))
            if mats is not None:
                mats.append(edge_mats[k])
    if cap and not closed:
        faces.append(tuple(range(m)))
        faces.append(tuple(reversed(range((n - 1) * m, n * m))))
        if mats is not None:
            mats += [edge_mats[0], edge_mats[0]]
    return verts, faces, mats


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


def smooth_noise_1d(rng, n_terms=3, f_lo=1.5, f_hi=9.0):
    """Returns f(s) -> [-1, 1]: a cheap smooth 1D noise built from random sines."""
    terms = [(rng.uniform(f_lo, f_hi), rng.uniform(0, 6.283), rng.uniform(0.3, 1.0)) for _ in range(n_terms)]
    tot = sum(t[2] for t in terms)

    def f(s):
        return sum(a * math.sin(fr * s + ph) for (fr, ph, a) in terms) / tot
    return f


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a))) if b != a else (1.0 if x >= b else 0.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- 2D value noise

def _hash_np(ix, iy, seed):
    h = (ix * 374761393 + iy * 668265263 + ((seed * 2654435761) & 0xffffffff)) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    h = h ^ (h >> 16)
    return (h & 0xffffff).astype(np.float64) / float(0xffffff)


def value_noise(x, y, seed):
    """Smooth 2D value noise in [0, 1] (numpy-vectorised, deterministic per seed)."""
    x = np.asarray(x, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64)
    x0 = np.floor(x)
    y0 = np.floor(y)
    fx = x - x0
    fy = y - y0
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    ix = x0.astype(np.int64)
    iy = y0.astype(np.int64)
    a = _hash_np(ix, iy, seed)
    b = _hash_np(ix + 1, iy, seed)
    c = _hash_np(ix, iy + 1, seed)
    d = _hash_np(ix + 1, iy + 1, seed)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy


def fbm(x, y, seed, octaves=4, lac=2.03, gain=0.5):
    x = np.asarray(x, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64)
    tot = np.zeros(np.broadcast(x, y).shape)
    amp = 1.0
    norm = 0.0
    for o in range(octaves):
        tot = tot + amp * value_noise(x, y, seed + o * 1013)
        norm += amp
        amp *= gain
        x = x * lac + 17.31
        y = y * lac + 9.17
    return tot / norm


def noise1(x, seed, octaves=3):
    return float(fbm(np.array([x]), np.array([0.37]), seed, octaves)[0])


# ---------------------------------------------------------------- mesh builder

class MeshBuilder:
    """Accumulates geometry from many primitives and produces ONE Blender mesh.
    Each add() carries a material name (or per-face list), a smooth flag, a per-vertex
    random value ('hv_rand' attribute, used by shaders for per-piece variation) and
    optional named per-vertex float attributes (weathering masks).  A transform with a
    negative determinant (mirrored facade frame) automatically flips face winding."""

    def __init__(self, name):
        self.name = name
        self.chunks = []
        self.offsets = []
        self.nv = 0
        self.faces = []
        self.fmat = []
        self.fsmooth = []
        self.vrand = []
        self.mats = []
        self.attrs = {}

    def slot(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def add(self, verts, faces, mat, smooth=False, rand=0.5, matrix=None, attrs=None):
        if verts is None or len(verts) == 0 or not faces:
            return
        arr = np.asarray(verts, dtype=np.float64).reshape(-1, 3)
        flip = False
        if matrix is not None:
            M3 = matrix.to_3x3()
            R = np.array(M3, dtype=np.float64)
            t = np.array(matrix.translation, dtype=np.float64)
            arr = arr @ R.T + t
            flip = M3.determinant() < 0
        base = self.nv
        self.offsets.append(base)
        self.chunks.append(arr)
        self.nv += arr.shape[0]
        if isinstance(mat, (list, tuple)):
            idxs = [self.slot(m) for m in mat]
        else:
            idxs = [self.slot(mat)] * len(faces)
        for f in faces:
            ff = [base + i for i in f]
            if flip:
                ff.reverse()
            self.faces.append(ff)
        self.fmat.extend(idxs)
        if isinstance(smooth, (list, tuple)):
            self.fsmooth.extend(smooth)
        else:
            self.fsmooth.extend([bool(smooth)] * len(faces))
        self.vrand.append(np.full(arr.shape[0], float(rand), dtype=np.float32))
        if attrs:
            for k, v in attrs.items():
                self.attrs.setdefault(k, []).append((base, np.asarray(v, dtype=np.float32)))

    def merge(self, other, matrix=None):
        """Append another builder (keeps per-face materials, rand and attributes)."""
        if other.empty():
            return
        V = np.concatenate(other.chunks)
        R = np.concatenate(other.vrand)
        faces = [[i for i in f] for f in other.faces]
        mats = [other.mats[i] for i in other.fmat]
        base = self.nv
        flip = False
        if matrix is not None:
            M3 = matrix.to_3x3()
            V = V @ np.array(M3, dtype=np.float64).T + np.array(matrix.translation, dtype=np.float64)
            flip = M3.determinant() < 0
        self.offsets.append(base)
        self.chunks.append(V)
        self.nv += V.shape[0]
        for f in faces:
            ff = [base + i for i in f]
            if flip:
                ff.reverse()
            self.faces.append(ff)
        self.fmat.extend(self.slot(m) for m in mats)
        self.fsmooth.extend(other.fsmooth)
        self.vrand.append(R)
        for k, lst in other.attrs.items():
            for (b, arr) in lst:
                self.attrs.setdefault(k, []).append((base + b, arr))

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
        attr = me.attributes.new("hv_rand", 'FLOAT', 'POINT')
        attr.data.foreach_set("value", np.concatenate(self.vrand))
        for k, lst in self.attrs.items():
            full = np.zeros(V.shape[0], dtype=np.float32)
            for (b, arr) in lst:
                full[b:b + arr.shape[0]] = arr
            a = me.attributes.new(k, 'FLOAT', 'POINT')
            a.data.foreach_set("value", full)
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


# ---------------------------------------------------------------- regions with holes

def region_polys(s0, s1, v0, top_fn, holes, step=0.0, flat_columns=False):
    """Decompose a wall-like 2D region into column polygons (u, v).
    The region spans u in [s0, s1], v from v0 up to top_fn(u), minus rectangular holes
    (a0, a1, b0, b1).  If the region top drops below a hole's top, the hole opens to the
    sky (broken lintel).  Vertical edges carry every global v breakpoint, so neighbouring
    columns share edges exactly (no T-junctions) and boundary edges can be found by
    counting.  flat_columns: top_fn is evaluated once per column -> stepped (brick-like)
    broken tops."""
    us = {round(s0, 5), round(s1, 5)}
    for (a0, a1, b0, b1) in holes:
        if a0 > s0 + 1e-4 and a0 < s1 - 1e-4:
            us.add(round(a0, 5))
        if a1 > s0 + 1e-4 and a1 < s1 - 1e-4:
            us.add(round(a1, 5))
    if step > 0:
        n = max(1, int(math.ceil((s1 - s0) / step)))
        for i in range(1, n):
            u = round(s0 + (s1 - s0) * i / n, 5)
            if all(abs(u - x) > step * 0.3 for x in us):
                us.add(u)
    us = sorted(us)
    cols = []
    for i in range(len(us) - 1):
        ul, ur = us[i], us[i + 1]
        uc = 0.5 * (ul + ur)
        if flat_columns:
            tl = tr = top_fn(uc)
        else:
            tl, tr = top_fn(ul), top_fn(ur)
        inter = []
        hs = sorted([(b0, b1) for (a0, a1, b0, b1) in holes if a0 <= uc <= a1])
        lo = v0
        top_min = min(tl, tr)
        closed_top = True
        for (b0, b1) in hs:
            if b0 >= top_min - 1e-4:
                break
            if b0 > lo + 1e-4:
                inter.append([lo, b0, False])
            lo = b1
            if b1 >= top_min - 0.05:
                closed_top = False
                break
        if closed_top and top_min > lo + 1e-4:
            inter.append([lo, None, True])          # None -> runs to the column top
        cols.append((ul, ur, tl, tr, inter))
    vb = set()
    for (ul, ur, tl, tr, inter) in cols:
        for (lo, hi, to_top) in inter:
            vb.add(round(lo, 5))
            if hi is not None:
                vb.add(round(hi, 5))
        vb.add(round(tl, 5))
        vb.add(round(tr, 5))
    vb = sorted(vb)
    polys = []
    tops = []
    for (ul, ur, tl, tr, inter) in cols:
        for (lo, hi, to_top) in inter:
            hl = tl if to_top else hi
            hr = tr if to_top else hi
            poly = [(ul, lo), (ur, lo)]
            poly += [(ur, b) for b in vb if lo + 1e-5 < b < hr - 1e-5]
            poly += [(ur, hr), (ul, hl)]
            poly += [(ul, b) for b in reversed(vb) if lo + 1e-5 < b < hl - 1e-5]
            polys.append(poly)
            tops.append(to_top)
    return polys, tops


def extrude_polys(mb, polys, y0, y1, mat_front, mat_back, side_mat_fn, matrix=None, rand=0.5,
                  top_flags=None, back=True, smooth=False):
    """Extrude 2D polygons (u, v) between y0 (front, faces -Y) and y1 (back).  Side faces
    are generated only on boundary edges (edges used by one polygon).
    side_mat_fn(a, b, is_top) -> material for the side face of edge a->b."""
    key = {}
    pts = []

    def vid(p):
        k = (round(p[0], 4), round(p[1], 4))
        i = key.get(k)
        if i is None:
            i = len(pts)
            key[k] = i
            pts.append(k)
        return i

    fpolys = []
    for poly in polys:
        idx = []
        for p in poly:
            i = vid(p)
            if not idx or idx[-1] != i:
                idx.append(i)
        if len(idx) > 1 and idx[0] == idx[-1]:
            idx.pop()
        if len(idx) >= 3:
            fpolys.append(idx)
    n = len(pts)
    verts = [(u, y0, v) for (u, v) in pts] + [(u, y1, v) for (u, v) in pts]
    faces = []
    mats = []
    ecount = {}
    edir = {}
    for f in fpolys:
        faces.append(tuple(f))
        mats.append(mat_front)
        if back:
            faces.append(tuple(n + i for i in reversed(f)))
            mats.append(mat_back)
        for k in range(len(f)):
            a, b = f[k], f[(k + 1) % len(f)]
            e = (a, b) if a < b else (b, a)
            ecount[e] = ecount.get(e, 0) + 1
            edir[e] = (a, b)
    for e, c in ecount.items():
        if c != 1:
            continue
        a, b = edir[e]
        pa, pb = pts[a], pts[b]
        faces.append((a, n + a, n + b, b))
        mats.append(side_mat_fn(pa, pb))
    mb.add(verts, faces, mats, smooth=smooth, rand=rand, matrix=matrix)


def make_grid(a0, a1, cell, breaks, keep_gap=0.3):
    """Sorted grid coordinates between a0 and a1 including every break line."""
    n = max(1, int(math.ceil((a1 - a0) / cell)))
    base = [a0 + (a1 - a0) * i / n for i in range(n + 1)]
    br = sorted(set(round(b, 5) for b in breaks if a0 - 1e-6 <= b <= a1 + 1e-6))
    out = set(br) | {round(a0, 5), round(a1, 5)}
    for x in base:
        if all(abs(x - b) > cell * keep_gap for b in br):
            out.add(round(x, 5))
    return np.array(sorted(out), dtype=np.float64)


def build_skin(mb, us, vs, F, T, cellmask, mat_fn, matrix, attr_fn=None, rand=0.5):
    """Plaster skin over a wall face (wall-local u along the wall, v up, -y outward).
    F: (nu, nv) intactness field, plaster exists where F > 0.  Boundaries are traced
    with marching squares, so broken plaster edges are smooth irregular contours.
    T: (nu, nv) plaster thickness.  cellmask: (nu-1, nv-1) 0 = normal cell,
    1 = covered by an attached element (no side face along it), 2 = open hole (side
    face = visible plaster edge at the reveal).  Top faces at y = -T, side faces down
    to y = 0 (the masonry core)."""
    nu, nv = len(us), len(vs)
    verts = []
    vT = []
    keyidx = {}

    def gid(i, j):
        k = ('g', i, j)
        r = keyidx.get(k)
        if r is None:
            r = len(verts)
            keyidx[k] = r
            verts.append((us[i], vs[j]))
            vT.append(T[i, j])
        return r

    def eid(ca, cb):
        if cb < ca:
            ca, cb = cb, ca
        k = ('e', ca, cb)
        r = keyidx.get(k)
        if r is None:
            fa, fb = F[ca], F[cb]
            t = fa / (fa - fb) if fa != fb else 0.5
            t = min(0.92, max(0.08, t))
            r = len(verts)
            keyidx[k] = r
            verts.append((us[ca[0]] + (us[cb[0]] - us[ca[0]]) * t, vs[ca[1]] + (vs[cb[1]] - vs[ca[1]]) * t))
            vT.append(T[ca] + (T[cb] - T[ca]) * t)
        return r, (ca, cb)

    hole_edges = set()
    for i in range(nu - 1):
        for j in range(nv - 1):
            if cellmask[i, j] == 1:
                hole_edges.add(((i, j), (i + 1, j)))
                hole_edges.add(((i + 1, j), (i + 1, j + 1)))
                hole_edges.add(((i, j + 1), (i + 1, j + 1)))
                hole_edges.add(((i, j), (i, j + 1)))
    pos = F > 0
    top_faces = []
    face_mats = []
    ecount = {}
    edir = {}
    eparent = {}
    for i in range(nu - 1):
        for j in range(nv - 1):
            if cellmask[i, j]:
                continue
            c = ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))
            p = (pos[c[0]], pos[c[1]], pos[c[2]], pos[c[3]])
            if not (p[0] or p[1] or p[2] or p[3]):
                continue
            poly = []
            par = []
            for k in range(4):
                ca, cb = c[k], c[(k + 1) % 4]
                if p[k]:
                    poly.append(gid(*ca))
                    par.append(('g', ca))
                if p[k] != p[(k + 1) % 4]:
                    r, e = eid(ca, cb)
                    poly.append(r)
                    par.append(('e', e))
            if len(poly) < 3:
                continue
            top_faces.append(poly)
            uc = sum(verts[q][0] for q in poly) / len(poly)
            vc = sum(verts[q][1] for q in poly) / len(poly)
            face_mats.append(mat_fn(uc, vc))
            L = len(poly)
            for k in range(L):
                a, b = poly[k], poly[(k + 1) % L]
                e = (a, b) if a < b else (b, a)
                ecount[e] = ecount.get(e, 0) + 1
                edir[e] = (a, b)
                pa, pb = par[k], par[(k + 1) % L]
                parent = None
                if pa[0] == 'g' and pb[0] == 'g':
                    parent = (pa[1], pb[1]) if pa[1] < pb[1] else (pb[1], pa[1])
                elif pa[0] == 'e' and pb[0] == 'g' and pb[1] in pa[1]:
                    parent = pa[1]
                elif pb[0] == 'e' and pa[0] == 'g' and pa[1] in pb[1]:
                    parent = pb[1]
                eparent[e] = parent
    if not top_faces:
        return 0
    n = len(verts)
    U = np.array([v[0] for v in verts])
    V = np.array([v[1] for v in verts])
    TT = np.array(vT)
    out_v = np.zeros((2 * n, 3))
    out_v[:n, 0] = U
    out_v[:n, 1] = -TT
    out_v[:n, 2] = V
    out_v[n:, 0] = U
    out_v[n:, 1] = 0.0
    out_v[n:, 2] = V
    faces = [tuple(f) for f in top_faces]
    mats = list(face_mats)
    for e, cnt in ecount.items():
        if cnt != 1:
            continue
        if eparent.get(e) in hole_edges:
            continue
        a, b = edir[e]
        faces.append((a, n + a, n + b, b))
        mats.append(mats[0] if False else face_mats[0])
    # side faces take the material of the plaster they belong to (first face material is a
    # cheap approximation; refine with the nearest face material by centroid)
    if len(faces) > len(top_faces):
        side_start = len(top_faces)
        for fi in range(side_start, len(faces)):
            a = faces[fi][0]
            mats[fi] = mat_fn(U[a], V[a])
    attrs = None
    if attr_fn is not None:
        ad = attr_fn(U, V)
        attrs = {k: np.concatenate([np.asarray(v, dtype=np.float32)] * 2) for k, v in ad.items()}
    mb.add(out_v, faces, mats, smooth=False, rand=rand, matrix=matrix, attrs=attrs)
    return len(top_faces)


# ============================================================================
#  SECTION 2 - GENERATION CONTEXT, COLLECTIONS, CLEAN-UP
# ============================================================================

class HavanaContext:
    """Shared state of one generation run: parameters, quality table, seeded random
    streams, material cache, collections and the list of created objects."""

    def __init__(self, scene, props, quality_key):
        self.scene = scene
        self.p = props
        self.qkey = quality_key
        q = dict(QUALITY[quality_key])
        gd = props.geometry_detail
        q['arc'] = max(2, int(round(q['arc'] * gd)))
        q['cell'] = max(0.05, q['cell'] / max(0.4, gd))
        if q['sweep_step'] > 0:
            q['sweep_step'] = max(0.06, q['sweep_step'] / gd)
        q['variants'] = max(1, int(round(q['variants'] * min(gd, 1.5))))
        q['car_seg'] = max(8, int(round(q['car_seg'] * gd)))
        self.q = q
        self.seed = props.seed
        self.warnings = []
        self.objects = []
        self.colls = {}
        self.root = None
        self.mats = {}
        self.t0 = time.time()
        self.origin_z = 0.0
        self.ledges = [4.5, 8.4, 12.0]
        # overall aging scales every weathering control (0.5 = neutral)
        k = 0.35 + 1.3 * props.overall_aging
        self.k_age = k
        c = lambda x: max(0.0, min(1.0, x))
        self.dmg = c(props.plaster_damage * k)
        self.surf = c(props.surface_damage * k)
        self.brick = c(props.brick_exposure)
        self.dirt = c(props.dirt * k)
        self.water = c(props.water_stains * k)
        self.conc = c(props.concrete_aging * k)
        self.wood = c(props.wood_aging * k)
        self.rust = c(props.metal_rust * k)
        self.chip = c(props.edge_chipping * k)
        self.irr = c(props.surface_irregularity)
        self.var = c(props.material_variation)

    def rng(self, tag):
        return random.Random((self.seed * 1000003) ^ zlib.crc32(tag.encode("utf-8")))

    def iseed(self, tag):
        return ((self.seed * 7919) ^ zlib.crc32(tag.encode("utf-8"))) & 0x7fffffff

    def warn(self, msg):
        if msg not in self.warnings:
            self.warnings.append(msg)
            print("[HavanaGen] WARNING:", msg)

    def mat(self, name):
        if not self.p.use_materials or name is None:
            return None
        m = self.mats.get(name)
        if m is None:
            m = get_or_build_material(name, self)
            self.mats[name] = m
        return m

    def _finish(self, obj, coll, matrix):
        c = self.colls[coll] if isinstance(coll, str) else coll
        c.objects.link(obj)
        obj.parent = self.root
        if matrix is not None:
            obj.matrix_basis = matrix
        obj[TAG] = 1
        self.objects.append(obj)
        return obj

    def add_mesh(self, name, mb, coll, bevel=0.0, weighted=False, matrix=None, bevel_angle=35.0):
        if mb.empty():
            return None
        me = mb.build_mesh(name)
        me[TAG] = 1
        for mname in mb.mats:
            me.materials.append(self.mat(mname))
        obj = bpy.data.objects.new(name, me)
        self._finish(obj, coll, matrix)
        self.decorate(obj, bevel, weighted, bevel_angle)
        return obj

    def decorate(self, obj, bevel=0.0, weighted=False, bevel_angle=35.0):
        if bevel > 0 and self.q['bevel'] > 0:
            mod = obj.modifiers.new("HV_Bevel", 'BEVEL')
            mod.width = bevel
            mod.segments = self.q['bevel']
            mod.limit_method = 'ANGLE'
            mod.angle_limit = math.radians(bevel_angle)
            mod.use_clamp_overlap = True
            try:
                mod.harden_normals = False
            except Exception:
                pass
        if weighted and self.q['weighted']:
            mod = obj.modifiers.new("HV_WeightedNormal", 'WEIGHTED_NORMAL')
            mod.keep_sharp = True
            mod.mode = 'FACE_AREA'

    def shared_mesh(self, name, mb):
        me = mb.build_mesh(name)
        me[TAG] = 1
        for mname in mb.mats:
            me.materials.append(self.mat(mname))
        return me

    def add_instance(self, name, mesh, coll, matrix, bevel=0.0, weighted=False):
        obj = bpy.data.objects.new(name, mesh)
        self._finish(obj, coll, matrix)
        self.decorate(obj, bevel, weighted)
        return obj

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


def _tagged_child(parent, key):
    for c in parent.children:
        if c.get(TAG) == key:
            return c
    return None


def ensure_collections(ctx):
    scene = ctx.scene
    root = None
    for c in bpy.data.collections:
        if c.get(TAG) == "ROOT":
            root = c
            break
    if root is None:
        root = bpy.data.collections.new(ROOT_COLLECTION)
        root[TAG] = "ROOT"
    if root.name not in scene.collection.children:
        scene.collection.children.link(root)
    if ctx.p.separate_collections:
        for key in COLLECTION_KEYS:
            c = _tagged_child(root, key)
            if c is None:
                c = bpy.data.collections.new(key)
                c[TAG] = key
                root.children.link(c)
            ctx.colls[key] = c
    else:
        c = _tagged_child(root, "ALL")
        if c is None:
            c = bpy.data.collections.new(SINGLE_COLLECTION)
            c[TAG] = "ALL"
            root.children.link(c)
        for key in COLLECTION_KEYS:
            ctx.colls[key] = c
    # the vintage car always lives in its own collection (child of the props collection)
    parent = ctx.colls["ENVIRONMENTAL_PROPS"]
    car = _tagged_child(parent, "CAR")
    if car is None:
        car = bpy.data.collections.new(CAR_COLLECTION)
        car[TAG] = "CAR"
        parent.children.link(car)
    ctx.colls["CAR"] = car


def delete_generated(scene=None, purge_materials=False):
    """Remove every object/collection/mesh/curve/camera/light created by the generator."""
    removed = 0
    for obj in list(bpy.data.objects):
        if obj.get(TAG):
            data = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            removed += 1
            if data is not None and data.users == 0:
                for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.cameras, bpy.data.lights):
                    try:
                        if data.name in coll and coll[data.name] == data:
                            coll.remove(data)
                            break
                    except Exception:
                        pass
    for coll in list(bpy.data.collections):
        if coll.get(TAG) and len(coll.all_objects) == 0:
            bpy.data.collections.remove(coll)
    for me in list(bpy.data.meshes):
        if me.get(TAG) and me.users == 0:
            bpy.data.meshes.remove(me)
    for cu in list(bpy.data.curves):
        if cu.get(TAG) and cu.users == 0:
            bpy.data.curves.remove(cu)
    if purge_materials:
        for m in list(bpy.data.materials):
            if m.get(TAG) and m.users == 0:
                bpy.data.materials.remove(m)
        w = bpy.data.worlds.get("HV_World")
        if w is not None:
            scn = scene or bpy.context.scene
            if scn is not None and scn.world == w:
                scn.world = bpy.data.worlds.get(w.get("hv_prev_world", ""))
            if w.users == 0:
                bpy.data.worlds.remove(w)
    return removed


# ============================================================================
#  SECTION 3 - ARCHITECTURAL PLANNING (dimensions, levels, bays, openings)
# ============================================================================
#
#  World frame: the street CORNER is at the origin.  Facade A (main, long) runs along
#  +X with its exterior at y = 0 facing -Y.  Facade B (side street) runs along +Y with
#  its exterior at x = 0 facing -X.  The footprint is [0, W] x [0, D].  R = rear wall
#  (y = D), C = right party wall (x = W).
#
#  Every wall is described in its own facade frame: s along the facade (measured from
#  the street corner for A and B), yl = depth into the building (outward is -yl), z up.

FACADE_FRAMES = {
    'A': dict(a=(1, 0, 0), b=(0, 1, 0), street=True),
    'B': dict(a=(0, 1, 0), b=(1, 0, 0), street=True),      # mirrored frame (det -1)
    'R': dict(a=(1, 0, 0), b=(0, -1, 0), street=False),     # mirrored frame (det -1)
    'C': dict(a=(0, 1, 0), b=(-1, 0, 0), street=False),
}


class Opening(SimpleNamespace):
    pass


def facade_matrix(L, f):
    fr = FACADE_FRAMES[f]
    origin = {'A': (0, 0, 0), 'B': (0, 0, 0), 'R': (0, L.D, 0), 'C': (L.W, 0, 0)}[f]
    return frame_matrix(fr['a'], fr['b'], (0, 0, 1), origin)


def compute_bays(ctx, name, length, n, cw, em, spacing):
    span = length - cw - em
    n = max(1, int(n))
    if spacing > 0:
        bay = spacing
        if n * bay > span:
            n2 = max(1, int(span // bay))
            ctx.warn("Facade %s: %d windows at %.2f m spacing do not fit, using %d" % (name, n, spacing, n2))
            n = n2
            if n * bay > span:
                bay = span / n
    else:
        bay = span / n
    if bay < 1.2:
        n2 = max(1, int(span // 1.2))
        ctx.warn("Facade %s: window count reduced from %d to %d (bays narrower than 1.2 m)" % (name, n, n2))
        n = n2
        bay = span / n
    start = cw + (span - n * bay) / 2.0
    return [start + bay * (i + 0.5) for i in range(n)], bay


def compute_layout(ctx):
    p = ctx.p
    L = SimpleNamespace()
    L.W = p.width
    L.D = p.depth
    L.t = p.wall_thickness
    L.skin = 0.028
    n = max(2, p.num_floors)
    fh = p.floor_height
    H = p.building_height
    Hg = H - (n - 1) * fh
    if Hg < 3.3:
        fh2 = max(2.7, (H - 3.3) / (n - 1))
        Hg = H - (n - 1) * fh2
        if Hg < 3.3:
            H = 3.3 + (n - 1) * fh2
            Hg = 3.3
            ctx.warn("Building height raised to %.2f m to fit %d floors" % (H, n))
        elif abs(fh2 - fh) > 1e-3:
            ctx.warn("Floor height reduced to %.2f m to keep a 3.3 m ground floor" % fh2)
        fh = fh2
    if Hg > 7.0:
        ctx.warn("Ground floor is %.1f m tall (building height vs. floor height)" % Hg)
    L.n, L.fh, L.Hg, L.H = n, fh, Hg, H
    L.zf = [0.0, Hg] + [Hg + k * fh for k in range(1, n - 1)]
    L.zf_top = H
    # ---- corner, ends
    L.cw = max(0.6, min(p.corner_width, min(L.W, L.D) * 0.3))
    L.em = max(0.7, L.t + 0.35)
    # ---- balcony slab wrapping the corner (floor 1)
    L.P = max(0.3, p.balcony_projection)
    L.bt = p.balcony_slab_thickness
    L.zb_top = L.zf[1] + 0.05
    L.zb_under = L.zb_top - L.bt
    L.zb_fascia = L.zb_under - 0.30
    # ---- string courses between upper floors
    L.bands = []
    for k in range(2, n):
        L.bands.append((L.zf[k] - 0.20, L.zf[k] + 0.06))
    # ---- crowning cornice and parapet
    L.Pc = max(0.15, p.cornice_projection)
    L.ct = max(0.12, p.cornice_thickness)
    L.c_h = 0.36 + L.ct
    L.zc1 = H + 0.12
    L.zc0 = L.zc1 - L.c_h
    L.ph = p.parapet_height
    L.pt = min(0.28, L.t)
    L.socle = 0.72
    # ---- facade divisions
    L.aw = 0.15                                          # surround (architrave) width
    divs = p.facade_divisions
    L.use_pilasters = divs in ('PILASTERS', 'PILASTERS_AND_BANDS')
    L.use_bands = divs in ('BANDS', 'PILASTERS_AND_BANDS')
    # ---- bays
    L.bays = {}
    L.bay_w = {}
    for f, length, cnt in (('A', L.W, p.window_count_a), ('B', L.D, p.window_count_b)):
        centers, bay = compute_bays(ctx, f, length, cnt, L.cw, L.em, p.window_spacing)
        L.bays[f] = centers
        L.bay_w[f] = bay
    bay_min = min(L.bay_w.values())
    ww = p.window_width
    max_ww = bay_min - 2 * L.aw - 0.3
    if ww > max_ww:
        ctx.warn("Window width limited to %.2f m by the bay width" % max(0.5, max_ww))
        ww = max(0.5, max_ww)
    L.ww = ww
    L.pw = min(0.48, bay_min - ww - 2 * L.aw - 0.16)
    if L.use_pilasters and L.pw < 0.18:
        ctx.warn("Pilasters disabled: bays too narrow for the windows")
        L.use_pilasters = False
    L.cpw = min(0.55, L.cw * 0.45)                       # corner pilaster width per face
    # ---- rooftop ruin of the lost top floor (above the corner)
    L.rh = p.roof_height
    L.rem = L.rh >= 0.6
    L.rem_a = min(p.rooftop_wall_length, L.W - 1.5)
    L.rem_b = min(p.rooftop_wall_length * 0.85, L.D - 1.5)
    # ---- light well through the upper floors and roof
    L.lw = None
    if L.W > 11 and L.D > 8:
        x0 = L.W * 0.56
        y1 = L.D - L.t - 1.0
        L.lw = (x0, x0 + 2.4, y1 - 2.2, y1)
    L.partition_y = min(L.D * 0.46, 5.6)
    return L


def plan_openings(ctx, L):
    """All wall openings of all facades, as Opening records in facade coordinates."""
    p = ctx.p
    O = {'A': [], 'B': [], 'R': [], 'C': []}
    rng = ctx.rng("openings")
    # ---------------------------------------------------------------- upper floors
    for f in ('A', 'B'):
        for k in range(1, L.n):
            z_floor = L.zf[k]
            if k + 1 < L.n:
                nxt = L.bands[k - 1][0] if L.use_bands else L.zf[k + 1] - 0.05
            else:
                nxt = L.zc0
            if k == 1:
                z0 = L.zb_top
                hood = ctx.q['profile'] >= 1
                lim = nxt - z0 - L.aw - (0.24 if hood else 0.0) - 0.14
                h = min(p.window_height, lim)
                kind = 'window_main'
            else:
                sill = max(0.35, 0.55 * L.fh / 3.8)
                z0 = z_floor + sill
                hood = False
                lim = nxt - z0 - L.aw - 0.14
                h = min(p.window_height * 0.86, lim)
                kind = 'window_upper'
            if h < 1.0:
                ctx.warn("Floor %d windows clamped (storey too low for the window height)" % k)
                h = max(0.8, h)
            for bi, sc in enumerate(L.bays[f]):
                O[f].append(Opening(facade=f, kind=kind, floor=k, bay=bi, s0=sc - L.ww / 2,
                                    s1=sc + L.ww / 2, z0=z0, z1=z0 + h, surround=True,
                                    sill=(k >= 2), hood=hood, balconette=(k >= 2 and rng.random() < 0.45)))
    # ---------------------------------------------------------------- ground floor
    g_lim = L.zb_fascia - 0.42
    gh = min(p.ground_opening_height, g_lim)
    dh = min(p.door_height, g_lim)
    if p.ground_opening_height > g_lim + 1e-3 or p.door_height > g_lim + 1e-3:
        ctx.warn("Ground-floor openings limited to %.2f m by the balcony slab" % g_lim)
    kinds_pool = ['shop', 'shop', 'door', 'door', 'grille', 'grille', 'infill', 'gate']
    for f in ('A', 'B'):
        bw = L.bay_w[f]
        for bi, sc in enumerate(L.bays[f]):
            if f == 'B' and bi == 0:
                kind = 'entrance'
            elif f == 'A' and bi == 0:
                kind = 'shop'
            else:
                kind = rng.choice(kinds_pool)
            if kind in ('door', 'entrance'):
                w = min(p.door_width, bw - 0.6)
                h = dh
            else:
                w = min(p.ground_opening_width, bw - 0.6)
                h = gh
            O[f].append(Opening(facade=f, kind=kind, floor=0, bay=bi, s0=sc - w / 2, s1=sc + w / 2,
                                z0=0.0, z1=h, surround=(kind == 'entrance'), sill=False, hood=False,
                                balconette=False))
    # ---------------------------------------------------------------- rear facade
    nr = max(2, int((L.W - 2.0) / 3.4))
    for k in range(1, L.n):
        top = (L.zf[k + 1] if k + 1 < L.n else L.H) - 0.55
        z0 = L.zf[k] + 0.95
        h = max(0.9, min(1.95, top - z0))
        for i in range(nr):
            sc = 1.4 + (L.W - 2.8) * (i + 0.5) / nr
            O['R'].append(Opening(facade='R', kind='rear', floor=k, bay=i, s0=sc - 0.48, s1=sc + 0.48,
                                  z0=z0, z1=z0 + h, surround=False, sill=True, hood=False, balconette=False))
    O['R'].append(Opening(facade='R', kind='rear_door', floor=0, bay=0, s0=L.W * 0.5 - 0.6,
                          s1=L.W * 0.5 + 0.6, z0=0.0, z1=min(2.7, L.Hg - 0.8), surround=False, sill=False,
                          hood=False, balconette=False))
    for sc in (L.W * 0.22, L.W * 0.78):
        O['R'].append(Opening(facade='R', kind='rear', floor=0, bay=9, s0=sc - 0.45, s1=sc + 0.45,
                              z0=1.5, z1=min(2.8, L.Hg - 0.8), surround=False, sill=True, hood=False,
                              balconette=False))
    # ---------------------------------------------------------------- party wall: one high vent
    if L.n >= 3:
        z0 = L.zf[L.n - 1] + 1.2
        O['C'].append(Opening(facade='C', kind='rear', floor=L.n - 1, bay=0, s0=L.D * 0.5 - 0.4,
                              s1=L.D * 0.5 + 0.4, z0=z0, z1=z0 + 1.0, surround=False, sill=True,
                              hood=False, balconette=False))
    # ---------------------------------------------------------------- remnant (ruin) openings
    L.rem_openings = {'A': [], 'B': []}
    if L.rem:
        for f, lim in (('A', L.rem_a), ('B', L.rem_b)):
            for bi, sc in enumerate(L.bays[f]):
                if sc + L.ww / 2 < lim - 0.55:
                    z0 = L.H + 0.55
                    h = max(0.8, min(2.3, L.rh - 0.65))
                    L.rem_openings[f].append(Opening(facade=f, kind='remnant', floor=L.n, bay=bi,
                                                     s0=sc - L.ww * 0.48, s1=sc + L.ww * 0.48, z0=z0,
                                                     z1=z0 + h, surround=False, sill=False, hood=False,
                                                     balconette=False))
    return O


# ============================================================================
#  SECTION 4 - STRUCTURAL GENERATOR (masonry core walls, slabs, interior)
# ============================================================================

class StructuralGenerator:
    """Masonry core walls with real openings, floor slabs (with light well), roof slab
    and interior partitions.  The core's exterior face is brick: wherever the plaster
    skin is missing the brick is genuinely what you see."""

    def __init__(self, ctx, L, O):
        self.ctx, self.L, self.O = ctx, L, O

    def wall_range(self, f):
        L = self.L
        return {'A': (0.0, L.W), 'B': (L.t, L.D - L.t), 'R': (0.0, L.W), 'C': (L.t, L.D - L.t)}[f]

    def build(self):
        ctx, L = self.ctx, self.L
        for f in ('A', 'B', 'R', 'C'):
            mb = MeshBuilder("Wall_" + f)
            s0, s1 = self.wall_range(f)
            holes = [(o.s0, o.s1, o.z0, o.z1) for o in self.O[f]]
            ext = M.brick_red if FACADE_FRAMES[f]['street'] else M.brick_brown
            polys, _ = region_polys(s0, s1, 0.0, lambda u: L.H, holes)
            H = L.H

            def side(a, b, s0=s0, s1=s1, H=H):
                if abs(a[1] - b[1]) < 1e-6:
                    if a[1] >= H - 1e-4:
                        return M.concrete
                    if a[1] <= 1e-4:
                        return M.masonry
                    return M.plaster_beige
                if (abs(a[0] - s0) < 1e-4 and abs(b[0] - s0) < 1e-4) or \
                        (abs(a[0] - s1) < 1e-4 and abs(b[0] - s1) < 1e-4):
                    return ext
                return M.plaster_beige
            extrude_polys(mb, polys, 0.0, L.t, ext, M.interior, side, matrix=facade_matrix(L, f),
                          rand=ctx.rng("wall" + f).random())
            ctx.add_mesh("Structure_CoreWall_" + f, mb, "BUILDING_STRUCTURE", bevel=0.008, weighted=False)
        self.build_slabs()
        if ctx.q['interior']:
            self.build_interior()

    def plate(self, mb, x0, x1, y0, y1, z0, z1, holes, mat_top, mat_bottom, mat_side, rand=0.5):
        polys, _ = region_polys(x0, x1, y0, lambda u: y1, holes)
        m = frame_matrix((1, 0, 0), (0, 0, -1), (0, 1, 0))
        extrude_polys(mb, polys, -z1, -z0, mat_top, mat_bottom, lambda a, b: mat_side, matrix=m, rand=rand)

    def build_slabs(self):
        ctx, L = self.ctx, self.L
        mb = MeshBuilder("Slabs")
        t = L.t
        holes = []
        if L.lw:
            holes.append((L.lw[0], L.lw[1], L.lw[2], L.lw[3]))
        # ground floor slab (no light well; the well's bottom is a small paved patio)
        self.plate(mb, t, L.W - t, t, L.D - t, -0.25, 0.04, [], M.concrete, M.masonry, M.masonry)
        for k in range(1, L.n):
            z = L.zf[k]
            self.plate(mb, t, L.W - t, t, L.D - t, z - 0.26, z, holes, M.concrete, M.interior, M.masonry,
                       rand=0.2 * k)
        self.plate(mb, t, L.W - t, t, L.D - t, L.H - 0.32, L.H - 0.03, holes, M.concrete, M.interior,
                   M.masonry, rand=0.9)
        ctx.add_mesh("Structure_FloorAndRoofSlabs", mb, "BUILDING_STRUCTURE")
        if L.lw:
            # light-well shaft lining (plastered walls between the floors)
            mb = MeshBuilder("LightWell")
            x0, x1, y0, y1 = L.lw
            # low curb around the well on the roof
            for (bx0, by0, bx1, by1) in ((x0 - 0.15, y0 - 0.15, x1 + 0.15, y0), (x0 - 0.15, y1, x1 + 0.15, y1 + 0.15),
                                         (x0 - 0.15, y0, x0, y1), (x1, y0, x1 + 0.15, y1)):
                v, f = prim_chamfer_box(bx0, by0, L.H - 0.03, bx1, by1, L.H + 0.32, 0.015)
                mb.add(v, f, M.concrete, rand=0.3)
            ctx.add_mesh("Rooftop_LightWellCurb", mb, "ROOFTOP", bevel=0.01)

    def build_interior(self):
        ctx, L = self.ctx, self.L
        mb = MeshBuilder("Interior")
        t = L.t
        rng = ctx.rng("interior")
        for k in range(0, L.n):
            z0 = L.zf[k] + (0.04 if k == 0 else 0.0)
            z1 = (L.zf[k + 1] if k + 1 < L.n else L.H - 0.32) - 0.26 if k + 1 < L.n else L.H - 0.32
            # partition parallel to facade A, with two doorways
            y = L.partition_y
            d1 = rng.uniform(1.5, L.W * 0.4)
            d2 = rng.uniform(L.W * 0.55, L.W - 2.5)
            holes = [(d1, d1 + 1.0, z0, z0 + 2.3), (d2, d2 + 1.0, z0, z0 + 2.3)]
            polys, _ = region_polys(t, L.W - t, z0, lambda u, z1=z1: z1, holes)
            m = frame_matrix((1, 0, 0), (0, 1, 0), (0, 0, 1), (0, y, 0))
            extrude_polys(mb, polys, 0.0, 0.15, M.interior, M.interior, lambda a, b: M.interior, matrix=m, rand=0.1)
            # cross walls splitting the street rooms
            for xc in (L.W * 0.36, L.W * 0.7):
                holes = [(t + 0.8, t + 1.8, z0, z0 + 2.3)]
                polys, _ = region_polys(t, y, z0, lambda u, z1=z1: z1, holes)
                m = frame_matrix((0, 1, 0), (1, 0, 0), (0, 0, 1), (xc, 0, 0))
                extrude_polys(mb, polys, 0.0, 0.15, M.interior, M.interior, lambda a, b: M.interior, matrix=m,
                              rand=0.1)
        ctx.add_mesh("Structure_InteriorPartitions", mb, "BUILDING_STRUCTURE")


# ============================================================================
#  SECTION 5 - FACADE GENERATOR (plaster skin, surrounds, pilasters, sills, socle)
# ============================================================================

class PlasterField:
    """Deterministic plaster-loss model of one facade.  loss(s, z) combines multi-scale
    noise with architectural attractors (rising damp near the ground, the exposed
    corner, water run-off under ledges, stress around openings, a few seeded hot spots);
    the threshold is the quantile that removes the requested fraction of plaster."""

    def __init__(self, ctx, L, f, s_range, z_range, openings, target, street=True, top_z=None):
        self.ctx, self.L, self.f = ctx, L, f
        self.seed = ctx.iseed("plaster" + f)
        self.sign = -1.0 if f == 'B' else 1.0           # A and B unfold continuously at the corner
        self.street = street
        self.ops = [(o.s0, o.s1, o.z0, o.z1) for o in openings]
        self.top_z = top_z if top_z is not None else z_range[1]
        rng = ctx.rng("hot" + f)
        s0, s1 = s_range
        z0, z1 = z_range
        self.hot = []
        nh = 2 + int(6 * ctx.dmg)
        for _ in range(nh):
            self.hot.append((rng.uniform(s0, s1), rng.uniform(z0, z1), rng.uniform(0.7, 2.4), rng.uniform(0.35, 0.9)))
        if street:
            self.hot.append((0.9, L.zc0 - 1.0, 2.3, 1.0))         # damaged top floor corner (photo)
            self.hot.append((0.4, 0.9, 1.6, 0.8))                 # corner pier at street level
        # threshold from a sample grid
        S, Z = np.meshgrid(np.linspace(s0, s1, 80), np.linspace(z0, z1, 60), indexing='ij')
        lv = self.loss(S, Z).ravel()
        target = min(0.9, max(0.0, target))
        self.thr = float(np.quantile(lv, 1.0 - target)) if target > 0.001 else float(lv.max() + 1.0)

    def loss(self, S, Z):
        L = self.L
        su = S * self.sign
        n1 = fbm(su * 0.42, Z * 0.42, self.seed, 5)
        n2 = fbm(su * 1.7, Z * 1.7, self.seed + 7, 4)
        n3 = fbm(su * 5.5, Z * 5.5, self.seed + 13, 2)
        base = 0.60 * n1 + 0.30 * n2 + 0.10 * n3
        A = np.zeros_like(S)
        A += 0.85 * np.clip(1.0 - Z / 1.5, 0.0, 1.0) ** 1.5             # rising damp zone
        if self.street:
            A += 0.45 * np.exp(-np.abs(S) / 1.4)                            # exposed corner
            under = (Z < L.zb_fascia) & (Z > L.zb_fascia - 1.6)
            A += 0.30 * under * np.exp(-(L.zb_fascia - Z) / 0.8)
        A += 0.35 * np.exp(-np.clip(self.top_z - Z, 0, None) / 1.4)         # under the cornice
        for (a0, a1, b0, b1) in self.ops:
            dx = np.maximum(np.maximum(a0 - S, S - a1), 0.0)
            dz = np.maximum(np.maximum(b0 - Z, Z - b1), 0.0)
            d = np.sqrt(dx * dx + dz * dz)
            near = d < 1.2
            if near.any():
                A += 0.22 * np.exp(-d / 0.35) * (1.0 + 0.5 * (Z < b0))
        for (hs, hz, r, w) in self.hot:
            d2 = ((S - hs) ** 2 + (Z - hz) ** 2) / (r * r)
            A += w * np.exp(-d2)
        A = np.minimum(A, 1.6)
        return base + 0.42 * A

    def field(self, S, Z):
        return self.thr - self.loss(S, Z)

    def thickness(self, S, Z):
        su = S * self.sign
        n = fbm(su * 1.3 + 3.1, Z * 1.3, self.seed + 21, 3)
        w = fbm(su * 0.25, Z * 0.25, self.seed + 29, 2)
        T = self.L.skin * (1.0 + 0.55 * self.ctx.irr * (n - 0.5) * 2.0) + 0.008 * self.ctx.irr * (w - 0.5)
        if self.street:
            k = np.clip(np.abs(S) / 0.35, 0.0, 1.0)
            T = self.L.skin + (T - self.L.skin) * k                 # exact thickness at the corner seam
        return np.maximum(T, 0.010)

    def attributes(self, U, V, F=None):
        """Per-vertex weathering masks stored on the skin mesh (read by the shaders)."""
        L, ctx = self.L, self.ctx
        S, Z = U, V
        su = S * self.sign
        col = value_noise(su * 6.0, np.zeros_like(su) + 0.5, self.seed + 41)
        col2 = value_noise(su * 2.2, np.zeros_like(su) + 3.5, self.seed + 43)
        streak = np.zeros_like(S)
        ledges = [L.zb_fascia] + [b[0] for b in L.bands] + [L.zc0]
        if not self.street:
            ledges = [self.top_z]
        for zl in ledges:
            d = zl - Z
            m = (d > 0) & (d < 3.2)
            streak = np.maximum(streak, m * np.clip(1.0 - d / 3.2, 0, 1) ** 1.4)
        streak *= 0.35 + 0.65 * np.clip(col * 1.4 - 0.2, 0, 1)
        for (a0, a1, b0, b1) in self.ops:
            m = (S > a0 - 0.25) & (S < a1 + 0.25) & (Z < b0) & (Z > b0 - 2.6)
            if m.any():
                v = np.clip(1.0 - (b0 - Z) / 2.6, 0, 1) ** 1.2 * (0.4 + 0.6 * col)
                streak = np.maximum(streak, m * v)
        damp = np.clip(1.0 - Z / (1.25 + 0.6 * col2), 0, 1) ** 1.3
        if self.street:
            m = (Z < L.zb_fascia) & (Z > L.zb_fascia - 1.4)
            damp = np.maximum(damp, m * 0.6 * np.clip(1.0 - (L.zb_fascia - Z) / 1.4, 0, 1) * col2)
        dirt = np.zeros_like(S)
        for (a0, a1, b0, b1) in self.ops:
            dx = np.maximum(np.maximum(a0 - S, S - a1), 0.0)
            dz = np.maximum(np.maximum(b0 - Z, Z - b1), 0.0)
            d = np.sqrt(dx * dx + dz * dz)
            dirt = np.maximum(dirt, np.exp(-d / 0.22))
        if self.street:
            dirt = np.maximum(dirt, 0.7 * np.exp(-np.abs(S) / 0.5))
        dirt = np.maximum(dirt, 0.5 * np.clip(1.0 - Z / 0.6, 0, 1))
        if F is None:
            F = self.field(S, Z)
        edge = np.clip(1.0 - F / 0.07, 0, 1) * (F > -0.01)
        return {"hv_streak": streak, "hv_damp": damp, "hv_dirt": dirt, "hv_edge": edge}


class FacadeGenerator:
    """Plaster skins of all four walls, window surrounds with ears/keystones, hoods,
    sills, pilasters, the street-level socle, repair patches and (Ultra) brick relief."""

    def __init__(self, ctx, L, O):
        self.ctx, self.L, self.O = ctx, L, O
        self.attached = {'A': [], 'B': [], 'R': [], 'C': []}   # skin holes covered by elements
        self.fields = {}

    # ------------------------------------------------------------ planning of attached holes
    def plan_attached(self):
        L = self.L
        for f in ('A', 'B'):
            H = self.attached[f]
            H.append((-10, L.W + L.D + 10, L.zb_fascia, L.zb_top + 0.02))          # balcony slab + beam
            H.append((-10, L.W + L.D + 10, L.zc0 - 0.02, L.zc1 + 5))                # crowning cornice
            H.append((-10, L.W + L.D + 10, -1, L.socle))                           # socle band
            if L.use_bands:
                for (b0, b1) in L.bands:
                    H.append((-10, L.W + L.D + 10, b0, b1))
            for o in self.O[f]:
                if o.surround:
                    aw = L.aw * (1.3 if o.kind == 'entrance' else 1.0)
                    e = 0.10 if (o.kind == 'window_main' and self.ctx.q['profile'] >= 2) else 0.0
                    H.append((o.s0 - aw - e, o.s1 + aw + e, o.z0 - (0.09 if o.sill else 0.0),
                              o.z1 + aw + (0.26 if o.hood else 0.0)))
                    if o.hood:
                        H.append((o.s0 - aw - 0.14, o.s1 + aw + 0.14, o.z1 + aw, o.z1 + aw + 0.25))
                    if o.sill:
                        H.append((o.s0 - L.aw - 0.06, o.s1 + L.aw + 0.06, o.z0 - 0.09, o.z0))
            if L.use_pilasters:
                for (s0, s1, z0, z1) in self.pilaster_rects(f):
                    H.append((s0 - 0.03, s1 + 0.03, z0, z1))
            # corner pilaster (upper floors)
            lo = -10 if f == 'A' else 0.0
            H.append((lo, L.cpw, L.zb_top, L.zc0))
            # console brackets under the balcony slab
            bw, bh = self.ctx.p.bracket_width, self.ctx.p.bracket_height
            for s in L.bracket_pos.get(f, []):
                H.append((s - bw / 2 - 0.015, s + bw / 2 + 0.015, L.zb_under - bh - 0.01, L.zb_fascia + 0.01))
            if f == 'A' or f == 'B':
                cb = bw * 1.2 * 0.75
                H.append((lo, cb, L.zb_under - bh * 1.15 - 0.01, L.zb_fascia + 0.01))
        for f in ('R', 'C'):
            H = self.attached[f]
            H.append((-10, 100, -1, 0.45))
            for o in self.O[f]:
                if o.sill:
                    H.append((o.s0 - 0.08, o.s1 + 0.08, o.z0 - 0.08, o.z0))

    def pilaster_rects(self, f):
        L = self.L
        if not L.use_pilasters:
            return []
        c = L.bays[f]
        bw = L.bay_w[f]
        xs = [c[i] + bw / 2 for i in range(len(c) - 1)]
        out = []
        zs = [L.zb_top] + ([z for b in L.bands for z in b] if L.use_bands else []) + [L.zc0]
        segs = [(zs[i], zs[i + 1]) for i in range(0, len(zs), 2)]
        for x in xs:
            for (z0, z1) in segs:
                if z1 - z0 > 0.5:
                    out.append((x - L.pw / 2, x + L.pw / 2, z0, z1))
        return out

    # ------------------------------------------------------------ plaster skins
    def skin_ranges(self, f):
        L = self.L
        sk = L.skin
        return {'A': ((-sk, L.W), (0.0, L.zc0)), 'B': ((0.0, L.D), (0.0, L.zc0)),
                'R': ((-sk, L.W), (0.0, L.H)), 'C': ((-sk, L.D + sk), (0.0, L.H))}[f]

    def zone_material(self, f):
        L = self.L
        rng = self.ctx.rng("zones" + f)
        if f in ('R', 'C'):
            return lambda u, v: M.plaster_wet if v < L.H - 2.5 or rng.random() < 0.0 else M.plaster_beige
        bays = L.bays[f]
        bw = L.bay_w[f]
        choice = [M.plaster_cream if rng.random() < 0.62 else M.plaster_beige for _ in bays]
        top_choice = [c if rng.random() < 0.7 else (M.plaster_beige if c == M.plaster_cream else M.plaster_cream)
                      for c in choice]
        zsplit = L.bands[0][0] if (L.use_bands and L.bands) else 99.0

        def fn(u, v):
            if v < L.zb_fascia:
                return M.plaster_gray if v < 2.6 or (u < L.cw * 0.8) else M.plaster_beige
            if u < L.cw - 0.15:
                return M.plaster_cream
            i = int((u - (bays[0] - bw / 2)) // bw)
            i = min(max(i, 0), len(bays) - 1)
            return top_choice[i] if v > zsplit else choice[i]
        return fn

    def build_skins(self):
        ctx, L = self.ctx, self.L
        cell = ctx.q['cell']
        for f in ('A', 'B', 'R', 'C'):
            (s0, s1), (z0, z1) = self.skin_ranges(f)
            street = FACADE_FRAMES[f]['street']
            ops = self.O[f]
            target = (0.03 + 0.58 * ctx.dmg) * (1.0 if street else 0.75)
            fld = PlasterField(ctx, L, f, (s0, s1), (z0, z1), ops, target, street=street,
                               top_z=(L.zc0 if street else L.H))
            self.fields[f] = fld
            holes_att = self.attached[f]
            holes_open = [(o.s0, o.s1, o.z0, o.z1) for o in ops]
            us_b, vs_b = [], []
            for (a0, a1, b0, b1) in holes_att + holes_open:
                us_b += [a0, a1]
                vs_b += [b0, b1]
            us = make_grid(s0, s1, cell, us_b)
            vs = make_grid(z0, z1, cell, vs_b)
            S, Z = np.meshgrid(us, vs, indexing='ij')
            F = fld.field(S, Z)
            T = fld.thickness(S, Z)
            mask = np.zeros((len(us) - 1, len(vs) - 1), dtype=np.int8)
            uc = 0.5 * (us[:-1] + us[1:])
            vc = 0.5 * (vs[:-1] + vs[1:])
            for (a0, a1, b0, b1) in holes_open:
                iu = np.where((uc > a0) & (uc < a1))[0]
                iv = np.where((vc > b0) & (vc < b1))[0]
                if len(iu) and len(iv):
                    mask[np.ix_(iu, iv)] = 2
            for (a0, a1, b0, b1) in holes_att:
                iu = np.where((uc > a0) & (uc < a1))[0]
                iv = np.where((vc > b0) & (vc < b1))[0]
                if len(iu) and len(iv):
                    mask[np.ix_(iu, iv)] = 1
            mb = MeshBuilder("Skin_" + f)
            build_skin(mb, us, vs, F, T, mask, self.zone_material(f), facade_matrix(L, f),
                       attr_fn=lambda U, V, fld=fld: fld.attributes(U, V), rand=ctx.rng("sk" + f).random())
            ctx.add_mesh("Facade_PlasterSkin_" + f, mb, "FACADE")
            self.patches_and_bricks(f, fld, holes_att + holes_open, (s0, s1), (z0, z1))

    def patches_and_bricks(self, f, fld, holes, srange, zrange):
        ctx, L = self.ctx, self.L
        rng = ctx.rng("patch" + f)
        mbp = MeshBuilder("Patches_" + f)
        street = FACADE_FRAMES[f]['street']

        def in_holes(s, z, pad=0.0):
            for (a0, a1, b0, b1) in holes:
                if a0 - pad < s < a1 + pad and b0 - pad < z < b1 + pad:
                    return True
            return False
        # old cement repair patches (proud, grey, straight-ish edges)
        n_p = int((3 + 7 * ctx.dmg) * (1.0 if street else 0.5))
        tries = 0
        while n_p > 0 and tries < 300:
            tries += 1
            w = rng.uniform(0.35, 1.4)
            h = rng.uniform(0.25, 0.9)
            s = rng.uniform(srange[0] + 0.3, srange[1] - w - 0.3)
            z = rng.uniform(zrange[0] + 0.8, zrange[1] - h - 0.3)
            pts = [(s, z), (s + w, z), (s, z + h), (s + w, z + h), (s + w / 2, z + h / 2)]
            if any(in_holes(a, b, 0.06) for (a, b) in pts):
                continue
            Fv = fld.field(np.array([q[0] for q in pts]), np.array([q[1] for q in pts]))
            if Fv.min() < 0.05:
                continue
            T = float(fld.thickness(np.array([s + w / 2]), np.array([z + h / 2]))[0])
            v, fc = prim_chamfer_box(s, -(T + 0.007), z, s + w, -(T - 0.004), z + h, 0.004, jitter=0.01, rng=rng)
            mbp.add(v, fc, M.plaster_gray if rng.random() < 0.7 else M.concrete, rand=rng.random())
            n_p -= 1
        ctx.add_mesh("Detail_RepairPatches_" + f, mbp, "MATERIAL_DETAILS", matrix=facade_matrix(L, f))
        # geometric brick relief inside the plaster losses (Ultra)
        if not ctx.q['bricks']:
            return
        mbb = MeshBuilder("Bricks_" + f)
        bh, bl, j = 0.075, 0.25, 0.011
        zz = np.arange(zrange[0] + bh / 2, zrange[1], bh)
        cnt = 0
        brng = ctx.rng("bricks" + f)
        for r, zc in enumerate(zz):
            off = 0.5 * bl if r % 2 else 0.0
            ss = np.arange(srange[0] + off, srange[1], bl) + bl / 2
            Fv = fld.field(ss, np.full_like(ss, zc))
            for s, fv in zip(ss, Fv):
                if fv > -0.025 or cnt > 16000:
                    continue
                if in_holes(s, zc, 0.02):
                    continue
                if brng.random() < 0.04:
                    continue
                d = 0.006 + 0.008 * brng.random()
                v, fc = prim_chamfer_box(s - bl / 2 + j / 2, -d, zc - bh / 2 + j / 2, s + bl / 2 - j / 2, 0.002,
                                         zc + bh / 2 - j / 2, 0.006, jitter=0.004, rng=brng)
                mbb.add(v, fc, M.brick_red if street else M.brick_brown, rand=brng.random())
                cnt += 1
        ctx.add_mesh("Detail_BrickRelief_" + f, mbb, "MATERIAL_DETAILS", matrix=facade_matrix(L, f))

    # ------------------------------------------------------------ mouldings
    def surround_profile(self, o):
        L = self.L
        sk = L.skin
        aw = L.aw
        prof = self.ctx.q['profile']
        if o.kind == 'entrance':
            aw = L.aw * 1.3
        p = [(0.0, 0.0), (aw, 0.0), (aw, sk + 0.022)]
        if prof >= 1:
            p += [(aw - 0.025, sk + 0.022), (aw - 0.035, sk + 0.036)]
        if prof >= 2:
            p += quarter(aw - 0.06, sk + 0.036, 0.012, 0.0, math.pi / 2, 2)[1:]
            p += [(0.055, sk + 0.048), (0.04, sk + 0.048), (0.035, sk + 0.038)]
        else:
            p += [(0.04, sk + 0.04)]
        p += [(0.012, sk + 0.038), (0.0, sk + 0.026)]
        return p, aw

    def build_details(self):
        ctx, L = self.ctx, self.L
        rng = ctx.rng("details")
        for f in ('A', 'B', 'R', 'C'):
            mb = MeshBuilder("Mouldings_" + f)
            mx = facade_matrix(L, f)
            for o in self.O[f]:
                if o.surround:
                    prof, aw = self.surround_profile(o)
                    path = [(o.s1, 0.0, o.z0), (o.s1, 0.0, o.z1), (o.s0, 0.0, o.z1), (o.s0, 0.0, o.z0)]
                    v, fc, _ = prim_sweep(prof, path, closed=False, up=(0, -1, 0))
                    mb.add(v, fc, M.limestone if o.kind == 'entrance' else M.plaster_cream, rand=rng.random())
                    zt = o.z1 + aw
                    if o.kind == 'window_main' and ctx.q['profile'] >= 2:
                        # crossettes ("ears") at the top corners
                        for (a, b) in ((o.s0 - aw - 0.10, o.s0 - aw), (o.s1 + aw, o.s1 + aw + 0.10)):
                            v, fc = prim_chamfer_box(a, -(L.skin + 0.04), zt - 0.24, b, 0.0, zt, 0.006)
                            mb.add(v, fc, M.plaster_cream, rand=rng.random())
                    if o.kind in ('window_main', 'entrance') and ctx.q['profile'] >= 1:
                        sc = 0.5 * (o.s0 + o.s1)
                        kw0, kw1, kh = 0.11, 0.16, aw + 0.07
                        poly = [(sc - kw0, o.z1 - 0.04), (sc + kw0, o.z1 - 0.04), (sc + kw1, o.z1 - 0.04 + kh),
                                (sc - kw1, o.z1 - 0.04 + kh)]
                        v, fc = prim_prism(poly, L.skin + 0.07, z0=-(L.skin + 0.07))
                        mb.add([(a, c, b) for (a, b, c) in v], [tuple(reversed(x)) for x in fc], M.limestone,
                               rand=rng.random())
                    if o.hood:
                        x0, x1 = o.s0 - aw - 0.14, o.s1 + aw + 0.14
                        hp = [(0.0, 0.0), (L.skin + 0.05, 0.0), (L.skin + 0.05, 0.07)]
                        hp += quarter(L.skin + 0.05, 0.13, 0.06, -math.pi / 2, 0.0, max(2, ctx.q['arc'] // 3))[1:]
                        hp += [(L.skin + 0.15, 0.17), (L.skin + 0.15, 0.20), (0.0, 0.23)]
                        v, fc, mats = prim_sweep(hp, [(x0, 0.0, zt), (x1, 0.0, zt)], up=(0, 0, 1),
                                                 mat_fn=lambda nx, nz: M.concrete if nz > 0.6 else M.limestone)
                        mb.add(v, fc, mats, rand=rng.random())
                if o.sill:
                    ext = L.aw + 0.06 if o.surround else 0.08
                    d = (L.skin + 0.075) if FACADE_FRAMES[f]['street'] else 0.07
                    v, fc = prim_chamfer_box(o.s0 - ext, -d, o.z0 - 0.09, o.s1 + ext, 0.10, o.z0 + 0.012, 0.01,
                                             jitter=0.006 * ctx.irr, rng=rng)
                    mb.add(v, fc, M.limestone, rand=rng.random())
                    # drip groove strip under the sill nose
                    v, fc = prim_box(o.s0 - ext + 0.03, -d + 0.02, o.z0 - 0.10, o.s1 + ext - 0.03, -d + 0.035,
                                     o.z0 - 0.09)
                    mb.add(v, fc, M.limestone, rand=rng.random())
            if FACADE_FRAMES[f]['street']:
                self.pilasters(mb, f, rng)
                self.socle(mb, f, rng)
            else:
                v, fc = prim_chamfer_box(-L.skin if f != 'C' else -L.skin, -0.05,
                                         0.0, (L.W if f == 'R' else L.D + L.skin), 0.0, 0.45, 0.01)
                mb.add(v, fc, M.masonry, rand=rng.random())
            ctx.add_mesh("Facade_Mouldings_" + f, mb, "FACADE", bevel=0.006, weighted=True, matrix=mx)

    def pilasters(self, mb, f, rng):
        L = self.L
        if not L.use_pilasters:
            return
        prof = self.ctx.q['profile']
        d = L.skin + 0.04
        for (s0, s1, z0, z1) in self.pilaster_rects(f):
            v, fc = prim_chamfer_box(s0, -d, z0, s1, 0.0, z1, 0.008, jitter=0.004 * self.ctx.irr, rng=rng)
            mb.add(v, fc, M.plaster_cream, rand=rng.random())
            if prof >= 1 and z1 - z0 > 1.2:
                # capital and base mouldings
                v, fc = prim_chamfer_box(s0 - 0.03, -(d + 0.03), z1 - 0.16, s1 + 0.03, 0.0, z1, 0.01)
                mb.add(v, fc, M.limestone, rand=rng.random())
                v, fc = prim_chamfer_box(s0 - 0.025, -(d + 0.02), z0, s1 + 0.025, 0.0, z0 + 0.14, 0.01)
                mb.add(v, fc, M.limestone, rand=rng.random())

    def socle(self, mb, f, rng):
        """Grey cement socle on every pier, wrapping the corner."""
        L = self.L
        d = L.skin + 0.03
        gops = sorted([o for o in self.O[f] if o.floor == 0], key=lambda o: o.s0)
        start = -d if f == 'A' else 0.0
        end = L.W if f == 'A' else L.D
        edges = [start]
        for o in gops:
            edges += [o.s0, o.s1]
        edges.append(end)
        for i in range(0, len(edges), 2):
            a, b = edges[i], edges[i + 1]
            if b - a < 0.05:
                continue
            v, fc = prim_chamfer_box(a, -d, 0.0, b, 0.0, L.socle, 0.012, jitter=0.008 * self.ctx.irr, rng=rng)
            mb.add(v, fc, M.masonry, rand=rng.random())
            v, fc = prim_chamfer_box(a, -(d + 0.012), L.socle - 0.05, b, 0.0, L.socle + 0.005, 0.01)
            mb.add(v, fc, M.plaster_gray, rand=rng.random())


# ============================================================================
#  SECTION 6 - CORNER GENERATOR
# ============================================================================

class CornerGenerator:
    """The corner as one coherent piece: rusticated corner pilaster wrapping both
    facades, a diagonal corner bracket under the balcony, a guard stone at the base,
    enamel street-name plates and a wall lantern."""

    def __init__(self, ctx, L):
        self.ctx, self.L = ctx, L

    def build(self):
        ctx, L = self.ctx, self.L
        rng = ctx.rng("corner")
        mb = MeshBuilder("Corner")
        d = L.skin + 0.05
        w = L.cpw
        # rusticated quoins (alternating long / short courses) wrapping the corner
        z = L.zb_top
        z_end = L.zc0
        segs = [(z, z_end)]
        if L.use_bands:
            segs = []
            zz = [L.zb_top] + [x for b in L.bands for x in b] + [L.zc0]
            segs = [(zz[i], zz[i + 1]) for i in range(0, len(zz), 2)]
        joint = 0.022
        for (za, zb) in segs:
            n = max(1, int(round((zb - za) / 0.42)))
            hh = (zb - za) / n
            for i in range(n):
                z0 = za + i * hh + (joint / 2 if i else 0.0)
                z1 = za + (i + 1) * hh - (joint / 2 if i < n - 1 else 0.0)
                long_a = (i % 2 == 0)
                la = w + (0.18 if long_a else 0.0)
                lb = w + (0.0 if long_a else 0.18)
                j = 0.004 * ctx.irr
                # A face piece covers the corner square; B face piece starts at the corner plane
                v, fc = prim_chamfer_box(-d, -d, z0, la, 0.0, z1, 0.012, jitter=j, rng=rng)
                mb.add(v, fc, M.plaster_cream, rand=rng.random())
                v, fc = prim_chamfer_box(-d, 0.0, z0, 0.0, lb, z1, 0.012, jitter=j, rng=rng)
                mb.add(v, fc, M.plaster_cream, rand=rng.random())
        # guard stone (guardacanton) at the base of the corner
        gv, gf = prim_lathe([(0.20, 0.0), (0.21, 0.25), (0.19, 0.55), (0.12, 0.72), (0.0, 0.76)],
                            max(8, ctx.q['arc'] * 2), cap_top=False)
        mb.add(gv, gf, M.limestone, smooth=True, rand=rng.random(), matrix=mat_trs((-0.12, -0.12, 0.0)))
        ctx.add_mesh("Corner_RusticatedPilaster_GuardStone", mb, "CORNER_DETAILS", bevel=0.005, weighted=True)
        # enamel street-name plates (blank) on both faces of the corner pier
        mbs = MeshBuilder("Signs")
        zc = min(3.3, L.zb_fascia - 0.6)
        for f, s in (('A', 0.55), ('B', 0.55)):
            m = facade_matrix(L, f)
            v, fc = prim_chamfer_box(s, -(L.skin + 0.018), zc, s + 0.62, -(L.skin - 0.004), zc + 0.24, 0.006)
            mbs.add(v, fc, M.sign, rand=0.3 if f == 'A' else 0.7, matrix=m)
        ctx.add_mesh("Corner_StreetNamePlates", mbs, "CORNER_DETAILS")
        # wall lantern on the corner
        mbl = MeshBuilder("Lantern")
        zl = L.zb_fascia - 0.35
        arm = [(-0.05, -0.05, zl), (-0.45, -0.45, zl + 0.10), (-0.62, -0.62, zl - 0.05)]
        for i in range(len(arm) - 1):
            v, fc = prim_cylinder_between(arm[i], arm[i + 1], 0.018, 8)
            mbl.add(v, fc, M.metal, smooth=True, rand=0.4)
        # wall rosette plates on both faces of the corner, holding the arm
        v, fc = prim_chamfer_box(-0.03 - L.skin, 0.02, zl - 0.12, -L.skin + 0.002, 0.20, zl + 0.12, 0.01)
        mbl.add(v, fc, M.metal, rand=0.4)
        v, fc = prim_chamfer_box(0.02, -0.03 - L.skin, zl - 0.12, 0.20, -L.skin + 0.002, zl + 0.12, 0.01)
        mbl.add(v, fc, M.metal, rand=0.4)
        lv, lf = prim_lathe([(0.06, -0.08), (0.11, -0.20), (0.09, -0.42), (0.03, -0.46), (0.0, -0.47)],
                            max(6, ctx.q['arc']), cap_bottom=False, cap_top=False)
        mbl.add(lv, lf, M.glass, smooth=True, matrix=mat_trs((-0.62, -0.62, zl - 0.05)), rand=0.4)
        cv, cf = prim_lathe([(0.0, 0.07), (0.15, -0.06), (0.14, -0.09), (0.06, -0.08)], max(6, ctx.q['arc']))
        mbl.add(cv, cf, M.metal, smooth=True, matrix=mat_trs((-0.62, -0.62, zl - 0.05)), rand=0.4)
        ctx.add_mesh("Corner_WallLantern", mbl, "CORNER_DETAILS")


# ============================================================================
#  SECTION 7 - CORNICE GENERATOR (balcony slab, string courses, crowning cornice,
#              brackets, railings, shoring)
# ============================================================================

def outer_path(L, off, transition, R, n):
    """Polyline from the far end of facade B, around the corner, to the far end of
    facade A, 'off' metres outside the wall lines.  Travelling this way keeps the
    building on the left, so the sweep's +o side is outward."""
    yB, xA = L.D, L.W
    if transition == 'SQUARE' or R <= 0.01 or off <= 0.0:
        return [(-off, yB), (-off, -off), (xA, -off)]
    R = min(R, min(L.W, L.D) * 0.4)
    if transition == 'CHAMFER':
        return [(-off, yB), (-off, -off + R), (-off + R, -off), (xA, -off)]
    cx, cy = -off + R, -off + R
    arc = arc_points(cx, cy, R, math.pi, 1.5 * math.pi, max(2, n))
    return [(-off, yB)] + arc + [(xA, -off)]


def mat_by_normal(top, face, under):
    return lambda nx, nz: top if nz > 0.55 else (under if nz < -0.55 else face)


class CorniceGenerator:
    """The projecting horizontal architecture: the heavy balcony slab that wraps the
    corner (layered nosing, fascia, drip lip, recessed soffit, cove, beam fascia),
    string courses, the crowning cornice with modillions and dentils, console
    brackets (linked duplicates), iron railings with damage and the shoring props."""

    def __init__(self, ctx, L, O):
        self.ctx, self.L, self.O = ctx, L, O
        self.breaks = []

    # ------------------------------------------------------------ erosion
    def erosion(self, tag, amp, o_min, breaks):
        ctx = self.ctx
        if ctx.q['erosion'] <= 0:
            return None
        rng = ctx.rng(tag)
        f1 = smooth_noise_1d(rng, 4, 2.0, 11.0)
        f2 = smooth_noise_1d(rng, 4, 17.0, 41.0)
        amp = amp * ctx.q['erosion']

        def er(i, k, o, z, s):
            if o < o_min:
                return o, z
            w = (o - o_min) / max(1e-6, -o_min)
            d = amp * (0.55 + 0.45 * f1(s)) + amp * 0.6 * max(0.0, f2(s))
            for (sc, hl, depth) in breaks:
                x = abs(s - sc) / hl
                if x < 1.0:
                    d = max(d, depth * (0.5 + 0.5 * math.cos(math.pi * x)) * (0.85 + 0.15 * f2(s * 1.9)))
            o2 = o - d * w
            z2 = z
            if z > -0.03 and d > amp * 1.2:
                z2 = z - 0.4 * (d - amp) * w
            return o2, z2
        return er

    def plan_breaks(self, length, P):
        ctx = self.ctx
        rng = ctx.rng("slab_breaks")
        n = int(round(0.5 + 4.0 * ctx.chip))
        out = []
        for _ in range(n):
            out.append((rng.uniform(0.8, length - 0.8), rng.uniform(0.25, 0.7),
                        min(0.6 * P, rng.uniform(0.10, 0.30) * (0.6 + ctx.chip))))
        return out

    # ------------------------------------------------------------ profiles
    def slab_profile(self):
        L = self.L
        P, bt, sk = L.P, L.bt, L.skin
        d = min(self.ctx.q['profile'], self.ctx.p.molding_complexity)
        n = max(2, self.ctx.q['arc'] // 3)
        p = [(0.0, 0.025), (P - 0.06, 0.0)]
        p += quarter(P - 0.06, -0.06, 0.06, math.pi / 2, 0.0, n)[1:]
        if d >= 1:
            p += [(P, -bt * 0.42), (P - 0.022, -bt * 0.42 - 0.012), (P - 0.022, -bt * 0.72), (P, -bt * 0.72 - 0.012)]
        p += [(P, -bt + 0.01), (P - 0.004, -bt - 0.06), (P - 0.065, -bt - 0.06), (P - 0.065, -bt)]
        if d >= 2:
            p += [(P - 0.09, -bt), (P - 0.09, -bt + 0.016), (P - 0.105, -bt + 0.016), (P - 0.105, -bt)]
        p += [(sk + 0.15, -bt)]
        p += quarter(sk + 0.15, -bt - 0.12, 0.12, math.pi / 2, math.pi, n)[1:]
        if d >= 1:
            p += [(sk + 0.03, -bt - 0.25), (sk + 0.048, -bt - 0.265), (sk + 0.048, -bt - 0.29), (sk + 0.03, -bt - 0.30)]
        p += [(sk + 0.03, -bt - 0.30), (0.0, -bt - 0.30)]
        return p

    def band_profile(self):
        sk = self.L.skin
        n = max(2, self.ctx.q['arc'] // 3)
        p = [(0.0, 0.0), (sk + 0.04, 0.0), (sk + 0.04, 0.06)]
        p += quarter(sk + 0.12, 0.06, 0.08, math.pi, math.pi / 2, n)[1:]
        p += [(sk + 0.20, 0.14), (sk + 0.20, 0.215), (sk + 0.175, 0.245), (0.0, 0.26)]
        return p

    def cornice_profile(self):
        L = self.L
        sk, Pc, ct, ch = L.skin, L.Pc, L.ct, L.c_h
        d = min(self.ctx.q['profile'], self.ctx.p.molding_complexity)
        n = max(2, self.ctx.q['arc'] // 3)
        zA = 0.34
        zB = zA + 0.55 * ct
        zC = ch - 0.03
        p = [(0.0, 0.0), (sk + 0.02, 0.0), (sk + 0.02, 0.12), (sk + 0.045, 0.12), (sk + 0.045, 0.22)]
        if d >= 1:
            p += quarter(sk + 0.045, 0.30, 0.08, -math.pi / 2, 0.0, n)[1:]          # ovolo bed mould
            p += [(sk + 0.15, 0.30)]
        else:
            p += [(sk + 0.12, 0.30)]
        p += [(sk + 0.15, zA), (Pc - 0.035, zA), (Pc - 0.035, zA - 0.03), (Pc, zA - 0.03), (Pc, zB)]
        if d >= 1:
            p += [(Pc - 0.015, zB + 0.015)]
            # cyma recta: concave then convex, overhanging the corona
            m = max(3, n)
            for i in range(1, m + 1):
                t = i / m
                o = Pc - 0.015 + 0.075 * (0.5 - 0.5 * math.cos(math.pi * t))
                z = zB + 0.015 + (zC - zB - 0.015) * t
                p.append((o, z))
            p += [(Pc + 0.06, ch)]
        else:
            p += [(Pc, ch)]
        p += [(0.0, ch + 0.02)]
        return p

    # ------------------------------------------------------------ build
    def build(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        step = ctx.q['sweep_step']
        n_arc = ctx.q['arc']
        # ---- balcony slab (outer-edge path, corner transition)
        path = outer_path(L, L.P, p.corner_transition, p.corner_radius, n_arc)
        path3 = [(x, y, L.zb_top) for (x, y) in path]
        if step > 0:
            path3 = resample(path3, step)
        length = Path(path3).length
        self.slab_path = path3
        self.breaks = self.plan_breaks(length, L.P) if ctx.q['erosion'] > 0 else []
        er = self.erosion("slab", 0.045 * (0.3 + p.edge_deterioration), -0.30,
                          [(s, h, d * (0.4 + p.edge_deterioration)) for (s, h, d) in self.breaks])
        prof = [(o - L.P, z) for (o, z) in self.slab_profile()]
        mb = MeshBuilder("BalconySlab")
        v, f, mats = prim_sweep(prof, path3, erode=er, mat_fn=mat_by_normal(M.concrete, M.limestone, M.plaster_wet))
        mb.add(v, f, mats, rand=0.37)
        if p.corner_transition != 'SQUARE':
            # wall-attached beam fascia keeps the square building corner
            sub = [(o, z) for (o, z) in self.slab_profile() if z <= -L.bt + 1e-6 or o <= 0.0]
            fp = [(0.0, -L.bt + 0.005), (L.skin + 0.03, -L.bt + 0.005), (L.skin + 0.03, -L.bt - 0.30), (0.0, -L.bt - 0.30)]
            wall_path = [(0.0, L.D, L.zb_top), (0.0, 0.0, L.zb_top), (L.W, 0.0, L.zb_top)]
            v, f, mats = prim_sweep(fp, wall_path, mat_fn=mat_by_normal(M.limestone, M.limestone, M.plaster_wet))
            mb.add(v, f, mats, rand=0.37)
        ctx.add_mesh("Cornice_BalconySlab_Wrapping", mb, "CORNICES_AND_BALCONIES", bevel=0.01, weighted=True,
                     bevel_angle=40.0)
        self.rebar(path3)
        # ---- string courses
        wall_path = [(0.0, L.D), (0.0, 0.0), (L.W, 0.0)]
        if L.use_bands:
            mb = MeshBuilder("Bands")
            for bi, (b0, b1) in enumerate(L.bands):
                pp = [(x, y, b0) for (x, y) in wall_path]
                if step > 0:
                    pp = resample(pp, step)
                # profile measured from the band's outer edge so erosion acts on the nosing
                er = self.erosion("band%d" % bi, 0.02 * (0.3 + p.edge_deterioration), -0.16, [])
                off = L.skin + 0.2
                bp = [(o - off, z * (b1 - b0) / 0.26) for (o, z) in self.band_profile()]
                v, f, mats = prim_sweep(bp, self.offset_path(pp, off), erode=er,
                                        mat_fn=mat_by_normal(M.concrete, M.limestone, M.plaster_wet))
                mb.add(v, f, mats, rand=0.2 + 0.1 * bi)
            ctx.add_mesh("Cornice_StringCourses", mb, "CORNICES_AND_BALCONIES", bevel=0.006, weighted=True)
        # ---- crowning cornice
        mb = MeshBuilder("Cornice")
        pp = [(x, y, L.zc0) for (x, y) in wall_path]
        if step > 0:
            pp = resample(pp, step)
        cp = self.cornice_profile()
        off = L.Pc + 0.06
        er = self.erosion("cornice", 0.03 * (0.3 + p.edge_deterioration), -(off - L.skin - 0.15),
                          self.cornice_breaks(Path(pp).length))
        v, f, mats = prim_sweep([(o - off, z) for (o, z) in cp], self.offset_path(pp, off), erode=er,
                                mat_fn=mat_by_normal(M.concrete, M.limestone, M.plaster_wet))
        mb.add(v, f, mats, rand=0.55)
        self.cornice_details(mb)
        ctx.add_mesh("Cornice_Crowning", mb, "CORNICES_AND_BALCONIES", bevel=0.008, weighted=True)
        self.brackets()
        self.railings()
        if p.shoring:
            self.shoring()

    def offset_path(self, pts, off):
        P, S, U = path_frames(pts, False)
        return [tuple(P[i] + S[i] * off) for i in range(len(P))]

    def cornice_breaks(self, length):
        rng = self.ctx.rng("cornice_breaks")
        n = int(round(self.ctx.chip * 3.0 * self.ctx.p.rooftop_damage + 0.3))
        return [(rng.uniform(1.0, length - 1.0), rng.uniform(0.3, 0.8), rng.uniform(0.08, 0.22)) for _ in range(n)]

    def cornice_details(self, mb):
        """Modillions under the corona and a dentil course on the upper fascia."""
        ctx, L = self.ctx, self.L
        rng = ctx.rng("modillions")
        sk = L.skin
        for f, length in (('A', L.W), ('B', L.D)):
            m = facade_matrix(L, f)
            if ctx.q['modillions'] and ctx.p.molding_complexity >= 1:
                mo = L.Pc - 0.10 - (sk + 0.045)
                poly = [(0.0, 0.0), (mo, 0.0), (mo, -0.05)]
                for i in range(1, 6):
                    t = i / 5
                    poly.append((mo - (mo - 0.03) * (t * t * (3 - 2 * t)), -0.05 - 0.07 * t))
                poly += [(0.0, -0.12)]
                mv, mf = prim_extrude_oz(poly, 0.09)
                s = 0.45
                while s < length - 0.3:
                    if rng.random() > 0.08 * ctx.chip * 3:
                        mb.add(mv, mf, M.limestone, rand=rng.random(),
                               matrix=m @ mat_trs((s, -(sk + 0.045), L.zc0 + 0.34)))
                    s += 0.62
            if ctx.q['dentils'] and ctx.p.molding_complexity >= 2:
                s = 0.10
                while s < length - 0.1:
                    v, fc = prim_box(s - 0.03, -(sk + 0.085), L.zc0 + 0.13, s + 0.03, -(sk + 0.04), L.zc0 + 0.205)
                    mb.add(v, fc, M.limestone, rand=rng.random(), matrix=m)
                    s += 0.12

    def rebar(self, path3):
        ctx, L = self.ctx, self.L
        if not ctx.q['rebar'] or not self.breaks:
            return
        mb = MeshBuilder("Rebar")
        pth = Path(path3)
        rng = ctx.rng("rebar")
        for (sc, hl, depth) in self.breaks:
            d = depth * (0.4 + ctx.p.edge_deterioration)
            if d < 0.07:
                continue
            for j in range(2):
                zz = L.zb_top - L.bt * (0.3 + 0.35 * j)
                a = sc - hl * 0.6
                pts = []
                for t in range(7):
                    s = a + hl * 1.2 * t / 6
                    pos, tan = pth.at(s)
                    nrm = Vector((tan.y, -tan.x, 0.0))
                    pts.append(pos + nrm * (-d * 0.55 + 0.01 * rng.uniform(-1, 1)) + Vector((0, 0, zz - L.zb_top)))
                for i in range(len(pts) - 1):
                    v, fc = prim_cylinder_between(pts[i], pts[i + 1], 0.0065, 6)
                    mb.add(v, fc, M.rust, smooth=True, rand=rng.random())
            for k in range(rng.randint(1, 3)):
                pos, tan = pth.at(sc + rng.uniform(-hl, hl) * 0.5)
                nrm = Vector((tan.y, -tan.x, 0.0))
                base = pos + nrm * (-d * 0.8) + Vector((0, 0, -L.bt * 0.5))
                tip = base + nrm * (d * 0.7 + 0.05) + Vector((0, 0, rng.uniform(-0.12, 0.05)))
                v, fc = prim_cylinder_between(base, tip, 0.006, 6)
                mb.add(v, fc, M.rust, smooth=True, rand=rng.random())
        ctx.add_mesh("Detail_ExposedRebar", mb, "MATERIAL_DETAILS")

    # ------------------------------------------------------------ brackets
    def bracket_mesh(self, name, bo, bh, bw, broken=0):
        ctx = self.ctx
        mb = MeshBuilder(name)
        n = 6 + 2 * ctx.q['profile']
        poly = [(0.0, 0.0), (bo, 0.0), (bo, -0.10)]
        for i in range(1, n + 1):
            t = i / n
            sm = t * t * (3 - 2 * t)
            o = bo - (bo - 0.07) * sm
            z = -0.10 - (bh - 0.10) * t
            if broken and t < 0.45:
                o = min(o, bo * 0.62 + 0.03 * math.sin(t * 40))
            poly.append((o, z))
        poly += [(0.0, -bh)]
        if broken:
            poly[1] = (bo * 0.62, 0.0)
            poly[2] = (bo * 0.60, -0.07)
        v, f = prim_extrude_oz(poly, bw)
        mb.add(v, f, M.limestone, rand=0.5)
        # abacus plate under the soffit
        v, f = prim_box(-bw / 2 - 0.02, 0.0, -0.045, bw / 2 + 0.02, -(bo + 0.02 if not broken else bo * 0.6), 0.0)
        mb.add(v, f, M.limestone, rand=0.5)
        # volute bosses on both cheeks
        if ctx.q['profile'] >= 1:
            seg = max(8, ctx.q['arc'] * 2)
            for sx in (-1, 1):
                if broken and sx > 0:
                    continue
                for (oc, zc, r) in ((bo - 0.13, -0.17, 0.075), (0.11, -bh + 0.08, 0.05)):
                    if broken and oc > bo * 0.6:
                        continue
                    v, f = prim_cylinder_between((sx * bw / 2 - sx * 0.005, -oc, zc), (sx * (bw / 2 + 0.012), -oc, zc), r, seg)
                    mb.add(v, f, M.limestone, smooth=True, rand=0.5)
        # pendant drop under the scroll
        if not broken:
            v, f = prim_chamfer_box(-bw * 0.3, -(bo - 0.03), -0.16, bw * 0.3, -(bo - 0.10), -0.10, 0.01)
            mb.add(v, f, M.limestone, rand=0.5)
        return ctx.shared_mesh(name, mb)

    def bracket_positions(self):
        L, p = self.L, self.ctx.p
        out = {'A': [], 'B': []}
        for f, length in (('A', L.W), ('B', L.D)):
            if p.bracket_count > 0:
                share = L.W / (L.W + L.D) if f == 'A' else L.D / (L.W + L.D)
                n = max(1, int(round(p.bracket_count * share)))
                a, b = L.cw * 0.5, length - L.em * 0.5
                out[f] = [a + (b - a) * i / max(1, n - 1) for i in range(n)] if n > 1 else [0.5 * (a + b)]
            else:
                c = L.bays[f]
                bw = L.bay_w[f]
                out[f] = [L.cw * 0.5] + [c[i] + bw / 2 for i in range(len(c) - 1)] + [length - L.em * 0.5]
        return out

    def brackets(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        if p.bracket_count < 0:
            return
        bo = max(0.2, min(L.P - 0.12, L.P * 0.8))
        bh, bw = p.bracket_height, p.bracket_width
        variants = [self.bracket_mesh("Mesh_Bracket_Intact", bo, bh, bw)]
        if ctx.chip > 0.15:
            variants.append(self.bracket_mesh("Mesh_Bracket_Broken", bo, bh, bw, broken=1))
        rng = ctx.rng("brackets")
        pos = L.bracket_pos
        for f in ('A', 'B'):
            m = facade_matrix(L, f)
            for i, s in enumerate(pos[f]):
                me = variants[1] if (len(variants) > 1 and rng.random() < 0.25 * ctx.chip) else variants[0]
                ctx.add_instance("Support_Bracket_%s_%02d" % (f, i), me, "STRUCTURAL_SUPPORTS",
                                 m @ mat_trs((s, 0.0, L.zb_under)), bevel=0.006)
        # diagonal corner bracket, scaled to the corner diagonal
        tr = p.corner_transition
        R = min(p.corner_radius, min(L.W, L.D) * 0.4)
        if tr == 'SQUARE':
            diag = L.P * math.sqrt(2)
        elif tr == 'CHAMFER':
            diag = L.P * math.sqrt(2) - R / math.sqrt(2)
        else:
            diag = math.sqrt(2) * max(0.0, L.P - R) + min(R, L.P)
        bod = max(0.25, diag * 0.78)
        cm = self.bracket_mesh("Mesh_Bracket_Corner", bod, bh * 1.15, bw * 1.2)
        ctx.add_instance("Corner_DiagonalBracket", cm, "CORNER_DETAILS",
                         mat_trs((0.0, 0.0, L.zb_under), rot_z=-math.pi / 4), bevel=0.006)

    # ------------------------------------------------------------ railings
    def rail_path(self):
        L, p = self.L, self.ctx.p
        path = outer_path(L, L.P, p.corner_transition, p.corner_radius, self.ctx.q['arc'])
        pts = [(x, y, L.zb_top) for (x, y) in path]
        P, S, U = path_frames(pts, False)
        inset = 0.09
        pts = [tuple(P[i] - S[i] * inset) for i in range(len(P))]
        ext_b = min(1.0, p.railing_extent * 1.8)
        ext_a = p.railing_extent
        if ext_a <= 0.001 and ext_b <= 0.001:
            return None
        pth = Path(pts)
        # the path starts at the far end of facade B; its last segment runs along facade A
        s_from = max(0.0, (L.D - 0.25) * (1.0 - ext_b))
        corner_len = pth.acc[-2]
        x_start = pth.P[-2].x
        s_to = corner_len + max(0.0, max(L.cw, ext_a * (L.W - 0.3)) - x_start)
        if ext_a <= 0.001:
            s_to = corner_len
        return pth, s_from, min(s_to, pth.length - 0.1)

    def railings(self):
        ctx, L = self.ctx, self.L
        mb = MeshBuilder("Railings")
        rng = ctx.rng("railing")
        detail = ctx.q['rail']
        H = 1.0
        rp = self.rail_path()
        if rp is not None:
            pth, s0, s1 = rp
            # posts at ends, at every path vertex (corner) and every ~1.5 m
            cand = [s0, s1] + [a for a in pth.acc if s0 + 0.05 < a < s1 - 0.05]
            cand.sort()
            posts = [cand[0]]
            for c in cand[1:]:
                if c - posts[-1] >= 0.05:
                    posts.append(c)
            # densify long spans
            dense = [posts[0]]
            for i in range(1, len(posts)):
                gap = posts[i] - posts[i - 1]
                k = max(1, int(math.ceil(gap / 1.6)))
                for j in range(1, k):
                    dense.append(posts[i - 1] + gap * j / k)
                dense.append(posts[i])
            posts = dense
            self.rail_posts = [(pth.at(s)[0], s) for s in posts]
            z0 = L.zb_top + 0.004
            spans = []
            for i in range(len(posts) - 1):
                state = 'ok'
                r = rng.random()
                if r < 0.10 * ctx.chip + 0.04 * ctx.rust:
                    state = 'missing'
                elif r < 0.25 * ctx.chip + 0.1:
                    state = 'bent'
                if i == 0 or i == len(posts) - 2:
                    state = 'ok' if state == 'missing' else state
                spans.append(state)
            for i, s in enumerate(posts):
                if i > 0 and i < len(posts) - 1 and spans[i - 1] == 'missing' and spans[i] == 'missing':
                    continue
                pos, _ = pth.at(s)
                v, f = prim_chamfer_box(pos.x - 0.025, pos.y - 0.025, z0, pos.x + 0.025, pos.y + 0.025, z0 + H + 0.03, 0.004)
                mb.add(v, f, M.metal, rand=rng.random())
                if detail >= 2:
                    v, f = prim_lathe([(0.0, 0.0), (0.03, 0.01), (0.035, 0.04), (0.02, 0.07), (0.0, 0.08)], 8)
                    mb.add(v, f, M.metal, smooth=True, rand=rng.random(), matrix=mat_trs((pos.x, pos.y, z0 + H + 0.03)))
            for i in range(len(posts) - 1):
                if spans[i] == 'missing':
                    continue
                a, b = posts[i] + 0.03, posts[i + 1] - 0.03
                seg = pth.sub(a, b)
                hand = [(0.0, -0.012), (0.026, -0.012), (0.026, 0.006), (0.016, 0.018), (-0.016, 0.018), (-0.026, 0.006),
                        (-0.026, -0.012)]
                for zz, prof in ((z0 + H, hand), (z0 + 0.09, [(-0.02, -0.006), (0.02, -0.006), (0.02, 0.006), (-0.02, 0.006)]),
                                 (z0 + H - 0.14, [(-0.012, -0.005), (0.012, -0.005), (0.012, 0.005), (-0.012, 0.005)])):
                    if zz == z0 + H - 0.14 and detail < 1:
                        continue
                    v, f, _ = prim_sweep(prof, [(q[0], q[1], zz) for q in seg])
                    mb.add(v, f, M.metal, rand=rng.random())
                # balusters
                n = max(1, int((b - a) / 0.115))
                for j in range(n + 1):
                    if spans[i] == 'bent' and rng.random() < 0.12:
                        continue
                    s = a + (b - a) * j / max(1, n)
                    pos, tan = pth.at(s)
                    top = Vector((pos.x, pos.y, z0 + H - 0.01))
                    bot = Vector((pos.x, pos.y, z0 + 0.09))
                    if spans[i] == 'bent' and rng.random() < 0.3:
                        nrm = Vector((tan.y, -tan.x, 0.0))
                        mid = (top + bot) * 0.5 + nrm * rng.uniform(0.02, 0.09)
                        for (p0, p1) in ((bot, mid), (mid, top)):
                            v, f = prim_beam_between(p0, p1, 0.016, 0.016)
                            mb.add(v, f, M.metal, rand=rng.random())
                    else:
                        v, f = prim_beam_between(bot, top, 0.016, 0.016)
                        mb.add(v, f, M.metal, rand=rng.random())
                    if detail >= 2 and j % 2 == 1 and j < n:
                        # decorative rings between the upper rails
                        s2 = s + (b - a) / max(1, n) * 0.5
                        p2, t2 = pth.at(s2)
                        ring = [(math.cos(2 * math.pi * q / 10) * 0.045, 0.0, math.sin(2 * math.pi * q / 10) * 0.045)
                                for q in range(10)]
                        rot = math.atan2(t2.y, t2.x)
                        mm = mat_trs((p2.x, p2.y, z0 + H - 0.07), rot_z=rot)
                        v, f, _ = prim_sweep([(-0.005, -0.005), (0.005, -0.005), (0.005, 0.005), (-0.005, 0.005)],
                                             ring, closed=True, up=(0, 1, 0))
                        mb.add(v, f, M.metal, rand=rng.random(), matrix=mm)
        # French balconettes in front of upper-floor windows
        for f in ('A', 'B'):
            mx = facade_matrix(L, f)
            for o in self.O[f]:
                if not o.balconette:
                    continue
                y = -(L.skin + 0.10)
                za, zb = o.z0 + 0.01, o.z0 + 0.9
                xa, xb = o.s0 - 0.08, o.s1 + 0.08
                for zz in (za + 0.05, zb):
                    v, f2 = prim_box(xa, y - 0.012, zz - 0.012, xb, y + 0.012, zz + 0.012)
                    mb.add(v, f2, M.metal, rand=0.3, matrix=mx)
                for xx in (xa, xb):
                    v, f2 = prim_box(xx - 0.012, y - 0.012, za, xx + 0.012, 0.0, zb + 0.01)
                    mb.add(v, f2, M.metal, rand=0.3, matrix=mx)
                    v, f2 = prim_box(xx - 0.01, y, zb - 0.01, xx + 0.01, 0.0, zb + 0.01)
                    mb.add(v, f2, M.metal, rand=0.3, matrix=mx)
                n = max(2, int((xb - xa) / 0.11))
                for j in range(1, n):
                    xx = xa + (xb - xa) * j / n
                    v, f2 = prim_box(xx - 0.007, y - 0.007, za + 0.05, xx + 0.007, y + 0.007, zb)
                    mb.add(v, f2, M.metal, rand=0.3, matrix=mx)
        ctx.add_mesh("Balcony_IronRailings", mb, "CORNICES_AND_BALCONIES")

    # ------------------------------------------------------------ shoring
    def shoring(self):
        ctx, L = self.ctx, self.L
        rng = ctx.rng("shoring")
        mb = MeshBuilder("Shoring")
        # slender iron posts between the balcony and the band above (as in the photo)
        z_top = (L.bands[0][0] if (L.use_bands and L.bands) else L.zc0) - 0.01
        posts = getattr(self, 'rail_posts', [])
        for (pos, s) in posts:
            if pos.x > L.cw + 2.0:
                continue
            z0 = L.zb_top + 1.03                     # rises from the railing post cap
            v, f = prim_cylinder_between((pos.x, pos.y, z0), (pos.x, pos.y, z_top), 0.028, 10)
            mb.add(v, f, M.metal, smooth=True, rand=rng.random())
            v, f = prim_box(pos.x - 0.07, pos.y - 0.07, z_top - 0.012, pos.x + 0.07, pos.y + 0.07, z_top)
            mb.add(v, f, M.rust, rand=rng.random())
        # timber props (puntales) under the balcony slab
        n = 2 + (1 if ctx.chip > 0.5 else 0)
        for i in range(n):
            if i == 0:
                x, y = rng.uniform(L.cw + 1.0, L.W * 0.45), -L.P * 0.55
            elif i == 1:
                x, y = -L.P * 0.55, rng.uniform(L.cw + 1.0, L.D * 0.7)
            else:
                x, y = rng.uniform(L.W * 0.5, L.W - 2.0), -L.P * 0.55
            lean = Vector((rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04), 0.0))
            top = Vector((x, y, L.zb_under - 0.06))
            bot = Vector((x, y, 0.05)) + lean
            v, f = prim_beam_between(bot, top, 0.11, 0.11)
            mb.add(v, f, M.wood_brown, rand=rng.random())
            along = Vector((1, 0, 0)) if y < 0 else Vector((0, 1, 0))
            v, f = prim_beam_between(top - along * 0.35 + Vector((0, 0, 0.03)), top + along * 0.35 + Vector((0, 0, 0.03)),
                                     0.14, 0.06)
            mb.add(v, f, M.wood_brown, rand=rng.random())
            v, f = prim_beam_between(bot - along * 0.25 - Vector((0, 0, 0.02)), bot + along * 0.25 - Vector((0, 0, 0.02)),
                                     0.16, 0.05)
            mb.add(v, f, M.wood_brown, rand=rng.random())
        ctx.add_mesh("Support_ShoringPostsAndProps", mb, "STRUCTURAL_SUPPORTS", bevel=0.004)


# ============================================================================
#  SECTION 8 - WINDOW GENERATOR (variant pool of linked duplicates)
# ============================================================================

class WindowGenerator:
    """Reusable traditional window assembly: recessed multi-profile frame, transom with
    divided fanlight, two leaves (louvred persiana, panel + louvres, or glazed
    casement) hinged on the jambs at individual open angles, hinges and espagnolette
    bar, missing slats / panes / leaves.  For each size class a pool of variants is
    built once and every opening gets a linked duplicate of one variant (optionally
    mirrored), so repetition keeps the facade rhythm without uniformity."""

    def __init__(self, ctx, L, O):
        self.ctx, self.L, self.O = ctx, L, O
        self.pools = {}

    def params(self):
        p, L = self.ctx.p, self.L
        ft = p.frame_thickness
        rec = min(p.window_recess, L.t - 0.14)
        return ft, max(0.03, rec)

    # ---------------------------------------------------------------- leaves
    def leaf(self, mb, lw, lh, style, wood, rng, sign, damage):
        """Leaf in local coords: hinge line at x=0, extends to sign*lw, z 0..lh, y thickness."""
        q = self.ctx.q
        th = 0.042
        st = min(0.075, lw * 0.18)
        x0, x1 = (0.0, lw) if sign > 0 else (-lw, 0.0)

        def box(a0, a1, z0, z1, y0=-th / 2, y1=th / 2, mat=wood):
            v, f = prim_box(a0, y0, z0, a1, y1, z1)
            mb.add(v, f, mat, rand=rng.random())
        box(x0, x0 + st, 0.0, lh)
        box(x1 - st, x1, 0.0, lh)
        rails = [(0.0, 0.14), (lh - 0.085, lh)]
        mid = lh * 0.42
        if style in ('louver', 'panel_louver'):
            rails.append((mid - 0.035, mid + 0.035))
        for (a, b) in rails:
            box(x0 + st, x1 - st, a, b)
        ia, ib = x0 + st, x1 - st

        def louvers(z0, z1):
            if not q['louvers']:
                box(ia, ib, z0, z1, -0.006, 0.006)
                return
            n = max(2, int((z1 - z0) / 0.058))
            pitch = (z1 - z0) / n
            for k in range(n):
                if rng.random() < 0.10 * damage:
                    continue
                zc = z0 + pitch * (k + 0.5)
                ang = math.radians(38 + rng.uniform(-6, 6) * damage)
                if q['profile'] >= 3:
                    # Ultra: lens-section slat (thin at the nosings, thicker in the middle)
                    hh, t = pitch * 0.62, 0.0048
                    sec = [(0.0, -hh), (t, -hh * 0.55), (t, hh * 0.55), (0.0, hh), (-t, hh * 0.55), (-t, -hh * 0.55)]
                    pv, f = prim_prism(sec, ib - ia, ia)
                    v = [(c, a, b) for (a, b, c) in pv]      # (y, z, x) -> (x, y, z), proper rotation
                else:
                    v, f = prim_box(ia, -0.004, -pitch * 0.62, ib, 0.004, pitch * 0.62)
                m = Matrix.Translation((0, 0, zc)) @ Matrix.Rotation(ang, 4, 'X')
                mb.add(v, f, wood, rand=rng.random(), matrix=m)

        def panel(z0, z1):
            box(ia, ib, z0, z1, -0.008, 0.008)
            if q['panels']:
                v, f = prim_chamfer_box(ia + 0.04, -0.016, z0 + 0.04, ib - 0.04, 0.016, z1 - 0.04, 0.008)
                mb.add(v, f, wood, rand=rng.random())

        def glazed(z0, z1, cols, rows):
            gb = 0.022
            for c in range(1, cols):
                x = ia + (ib - ia) * c / cols
                box(x - gb / 2, x + gb / 2, z0, z1, -0.014, 0.014)
            for r in range(1, rows):
                z = z0 + (z1 - z0) * r / rows
                box(ia, ib, z - gb / 2, z + gb / 2, -0.014, 0.014)
            for c in range(cols):
                for r in range(rows):
                    if rng.random() < 0.06 * damage:
                        continue
                    a0 = ia + (ib - ia) * c / cols
                    a1 = ia + (ib - ia) * (c + 1) / cols
                    b0 = z0 + (z1 - z0) * r / rows
                    b1 = z0 + (z1 - z0) * (r + 1) / rows
                    v, f = prim_box(a0, -0.002, b0, a1, 0.002, b1)
                    mb.add(v, f, M.glass, rand=rng.random())
                    if q['profile'] >= 3:
                        # Ultra: glazing beads holding every pane
                        e = 0.009
                        for (p0, p1, r0, r1) in ((a0, a1, b0, b0 + e), (a0, a1, b1 - e, b1),
                                                 (a0, a0 + e, b0 + e, b1 - e), (a1 - e, a1, b0 + e, b1 - e)):
                            v, f = prim_box(p0, -0.009, r0, p1, -0.002, r1)
                            mb.add(v, f, wood, rand=rng.random())
        if style == 'louver':
            louvers(0.14, mid - 0.035)
            louvers(mid + 0.035, lh - 0.085)
        elif style == 'panel_louver':
            panel(0.14, mid - 0.035)
            louvers(mid + 0.035, lh - 0.085)
        else:
            cols = max(1, self.ctx.p.glass_divisions // 2)
            rows = max(2, int(round((lh - 0.23) / 0.42)))
            glazed(0.14, lh - 0.085, cols, rows)

    # ---------------------------------------------------------------- whole window
    def window_mesh(self, name, w, h, kind, rng):
        ctx, p = self.ctx, self.ctx.p
        q = ctx.q
        ft, rec = self.params()
        fd = 0.10
        mb = MeshBuilder(name)
        wood = M.wood_brown if rng.random() < 0.55 else M.wood_paint
        damage = ctx.wood
        y0, y1 = rec, rec + fd
        # ---- remnant openings of the ruined floor: just a broken frame or nothing
        if kind == 'remnant':
            if rng.random() < 0.5:
                v, f = prim_box(-w / 2, y0, 0.0, -w / 2 + ft, y1, h * rng.uniform(0.4, 1.0))
                mb.add(v, f, wood, rand=rng.random())
                v, f = prim_box(-w / 2, y0, h - ft, w / 2 * rng.uniform(-0.2, 1.0), y1, h)
                mb.add(v, f, wood, rand=rng.random())
            return mb
        # ---- outer frame (casing) + inner stop: two profiles
        sill_h = ft * 0.8 if kind in ('window_upper', 'rear') else 0.035

        def fbox(a0, a1, z0, z1, ya=y0, yb=y1, mat=wood):
            v, fc = prim_box(a0, ya, z0, a1, yb, z1)
            mb.add(v, fc, mat, rand=rng.random())
        fbox(-w / 2, -w / 2 + ft, 0.0, h)
        fbox(w / 2 - ft, w / 2, 0.0, h)
        fbox(-w / 2 + ft, w / 2 - ft, h - ft, h)
        fbox(-w / 2 + ft, w / 2 - ft, 0.0, sill_h)
        if q['profile'] >= 1:
            st = 0.018
            fbox(-w / 2 + ft, -w / 2 + ft + st, sill_h, h - ft, y0 + 0.025, y1 - 0.02)
            fbox(w / 2 - ft - st, w / 2 - ft, sill_h, h - ft, y0 + 0.025, y1 - 0.02)
            fbox(-w / 2 + ft, w / 2 - ft, h - ft - st, h - ft, y0 + 0.025, y1 - 0.02)
            # weather moulding (outer bead) on the casing
            fbox(-w / 2 - 0.012, w / 2 + 0.012, h - 0.02, h + 0.012, y0 - 0.012, y0 + 0.02)
            if q['profile'] >= 3:
                # Ultra: stepped bead moulding down both jambs and a drip groove step
                for sx in (-1, 1):
                    a = sx * (w / 2 - ft * 0.5)
                    fbox(a - 0.011, a + 0.011, sill_h, h - 0.02, y0 - 0.009, y0 + 0.004)
                fbox(-w / 2 + ft, w / 2 - ft, h - ft - 0.03, h - ft, y0 - 0.008, y0 + 0.004)
        # ---- transom + fanlight
        has_transom = h > 1.55
        th = min(0.65, max(0.32, h * 0.2)) if has_transom else 0.0
        zt = h - ft - th if has_transom else h - ft
        if has_transom:
            fbox(-w / 2 + ft, w / 2 - ft, zt - 0.06, zt)
            cols = max(1, p.glass_divisions)
            ia, ib = -w / 2 + ft, w / 2 - ft
            for c in range(1, cols):
                x = ia + (ib - ia) * c / cols
                fbox(x - 0.011, x + 0.011, zt, h - ft, y0 + 0.03, y0 + 0.06)
            if cols >= 4:
                zm = zt + th * 0.5
                fbox(ia, ib, zm - 0.011, zm + 0.011, y0 + 0.03, y0 + 0.06)
            for c in range(cols):
                if rng.random() < 0.08 * damage:
                    continue
                a0 = ia + (ib - ia) * c / cols
                a1 = ia + (ib - ia) * (c + 1) / cols
                v, fc = prim_box(a0, y0 + 0.043, zt, a1, y0 + 0.047, h - ft)
                mb.add(v, fc, M.glass, rand=rng.random())
        # ---- leaves
        cfg = p.shutter_config
        lw = (w - 2 * ft) / 2 - 0.004
        lh = zt - 0.06 - sill_h - 0.01 if has_transom else zt - sill_h - 0.01
        styles = {'GLAZED': ['glazed'], 'CLOSED': ['louver', 'panel_louver'], 'OPEN': ['louver', 'panel_louver', 'glazed'],
                  'MIXED': ['louver', 'louver', 'panel_louver', 'glazed']}[cfg]
        style = rng.choice(styles)
        if kind == 'rear':
            style = 'louver' if rng.random() < 0.7 else 'glazed'
        for side in (-1, 1):
            if cfg == 'MIXED' and rng.random() < 0.05 + 0.08 * damage:
                continue                                         # missing leaf
            if cfg == 'CLOSED':
                ang = rng.uniform(0, 3) if rng.random() < 0.8 else rng.uniform(4, 15)
            elif cfg == 'OPEN':
                ang = rng.uniform(55, 100)
            elif cfg == 'GLAZED':
                ang = rng.uniform(0, 25) if rng.random() < 0.5 else 0.0
            else:
                r = rng.random()
                ang = 0.0 if r < 0.45 else (rng.uniform(10, 40) if r < 0.7 else rng.uniform(60, 105))
            hx = side * (w / 2 - ft)
            sign = -side
            m = Matrix.Translation((hx, y0 + fd * 0.5, sill_h + 0.005))
            m = m @ Matrix.Rotation(math.radians(ang) * (1 if side < 0 else -1), 4, 'Z')
            if rng.random() < 0.12 * damage:
                m = m @ Matrix.Rotation(math.radians(rng.uniform(-2.0, 2.0)), 4, 'Y')    # sagging leaf
            sub = MeshBuilder("leaf")
            self.leaf(sub, lw, lh, style, wood, rng, sign, damage)
            if q['hardware']:
                for zz in (0.18, lh * 0.5, lh - 0.18):
                    v, fc = prim_cylinder_between((0, 0, zz - 0.05), (0, 0, zz + 0.05), 0.011, 6)
                    sub.add(v, fc, M.metal, smooth=True, rand=0.5)
                if side > 0:
                    xb = sign * (lw - 0.035)
                    v, fc = prim_cylinder_between((xb, -0.03, 0.12), (xb, -0.03, lh - 0.12), 0.007, 6)
                    sub.add(v, fc, M.metal, smooth=True, rand=0.5)
                    v, fc = prim_box(xb - 0.012, -0.06, lh * 0.48, xb + 0.012, -0.025, lh * 0.48 + 0.09)
                    sub.add(v, fc, M.metal, rand=0.5)
            mb.merge(sub, m)
        return mb

    def pool(self, key, w, h, kind):
        if key in self.pools:
            return self.pools[key]
        n = self.ctx.q['variants'] if kind != 'remnant' else 2
        meshes = []
        for i in range(n):
            rng = self.ctx.rng("window_%s_%d" % (key, i))
            mb = self.window_mesh("Mesh_Window_%s_v%d" % (key, i), w, h, kind, rng)
            if mb.empty():
                meshes.append(None)
                continue
            meshes.append(self.ctx.shared_mesh("Mesh_Window_%s_v%d" % (key, i), mb))
        self.pools[key] = meshes
        return meshes

    def build(self):
        ctx, L = self.ctx, self.L
        rng = ctx.rng("window_place")
        count = 0
        used = set()
        for f in ('A', 'B', 'R', 'C'):
            mx = facade_matrix(L, f)
            for o in self.O[f]:
                if o.floor == 0 and o.kind not in ('rear',):
                    continue
                w, h = o.s1 - o.s0, o.z1 - o.z0
                key = "%s_%dx%d" % (o.kind, int(round(w * 100)), int(round(h * 100)))
                meshes = self.pool(key, w, h, o.kind)
                me = rng.choice(meshes)
                if me is None:
                    continue
                mirror = rng.random() < 0.5
                m = mx @ Matrix.Translation(((o.s0 + o.s1) / 2, 0.0, o.z0))
                if mirror:
                    m = m @ Matrix.Scale(-1, 4, Vector((1, 0, 0)))
                nm = "Window_%s_F%d_B%02d" % (f, o.floor, o.bay)
                k = 1
                while nm in used:
                    nm = "Window_%s_F%d_B%02d_%d" % (f, o.floor, o.bay, k)
                    k += 1
                used.add(nm)
                ctx.add_instance(nm, me, "WINDOWS_AND_DOORS", m)
                count += 1
        for f in ('A', 'B'):
            mx = facade_matrix(L, f)
            for o in L.rem_openings.get(f, []):
                w, h = o.s1 - o.s0, o.z1 - o.z0
                meshes = self.pool("remnant_%d" % int(w * 100), w, h, 'remnant')
                me = rng.choice(meshes)
                if me is None:
                    continue
                m = mx @ Matrix.Translation(((o.s0 + o.s1) / 2, 0.0, o.z0))
                ctx.add_instance("Rooftop_BrokenFrame_%s_%02d" % (f, o.bay), me, "ROOFTOP", m)
        self.count = count


# ============================================================================
#  SECTION 9 - DOOR GENERATOR (street-level openings)
# ============================================================================

class DoorGenerator:
    """Ground-floor openings: panelled double doors with transom grilles, the main
    entrance with a radial fanlight, roll-up steel shop shutters or folding shop doors,
    iron-grilled windows over a low infill, bricked-up openings and folding iron gates."""

    def __init__(self, ctx, L, O, windows):
        self.ctx, self.L, self.O, self.win = ctx, L, O, windows

    def build(self):
        ctx, L = self.ctx, self.L
        for f in ('A', 'B', 'R'):
            mx = facade_matrix(L, f)
            for o in self.O[f]:
                if o.floor != 0 or o.kind == 'rear':
                    continue
                rng = ctx.rng("door_%s_%d" % (f, o.bay))
                mb = MeshBuilder("door")
                w, h = o.s1 - o.s0, o.z1 - o.z0
                fn = {'door': self.double_door, 'entrance': self.entrance, 'rear_door': self.double_door,
                      'shop': self.shop, 'grille': self.grille, 'infill': self.infill, 'gate': self.gate}[o.kind]
                label = fn(mb, w, h, rng)
                m = mx @ Matrix.Translation(((o.s0 + o.s1) / 2, 0.0, 0.0))
                ctx.add_mesh("Door_%s_%02d_%s" % (f, o.bay, label), mb, "WINDOWS_AND_DOORS", matrix=m, bevel=0.003)

    def frame(self, mb, w, h, rng, rec, mat, ft=0.10, fd=0.12):
        for (a0, a1, z0, z1) in ((-w / 2, -w / 2 + ft, 0.0, h), (w / 2 - ft, w / 2, 0.0, h), (-w / 2, w / 2, h - ft, h)):
            v, f = prim_box(a0, rec, z0, a1, rec + fd, z1)
            mb.add(v, f, mat, rand=rng.random())

    def panel_leaf(self, mb, x0, x1, h, y, wood, rng, rows=4):
        th = 0.055
        st = 0.11
        for (a, b) in ((x0, x0 + st), (x1 - st, x1)):
            v, f = prim_box(a, y - th / 2, 0.0, b, y + th / 2, h)
            mb.add(v, f, wood, rand=rng.random())
        zs = [0.0, 0.22] + [0.22 + (h - 0.34) * i / rows for i in range(1, rows)] + [h - 0.12, h]
        bars = [(0.0, 0.22), (h - 0.12, h)] + [(z - 0.045, z + 0.045) for z in zs[2:-2]]
        for (a, b) in bars:
            v, f = prim_box(x0 + st, y - th / 2, a, x1 - st, y + th / 2, b)
            mb.add(v, f, wood, rand=rng.random())
        edges = sorted(set([0.22] + [z for z in zs[2:-2]] + [h - 0.12]))
        for i in range(len(edges) - 1):
            a, b = edges[i] + (0.045 if i > 0 else 0.0), edges[i + 1] - (0.045 if i + 1 < len(edges) - 1 else 0.0)
            v, f = prim_box(x0 + st, y - 0.012, a, x1 - st, y + 0.012, b)
            mb.add(v, f, wood, rand=rng.random())
            if self.ctx.q['panels'] and b - a > 0.15:
                v, f = prim_chamfer_box(x0 + st + 0.05, y - th / 2 - 0.012, a + 0.05, x1 - st - 0.05, y + th / 2 + 0.012,
                                        b - 0.05, 0.012)
                mb.add(v, f, wood, rand=rng.random())

    def double_door(self, mb, w, h, rng, fan=False):
        rec = 0.14
        wood = M.wood_brown if rng.random() < 0.6 else M.wood_paint
        self.frame(mb, w, h, rng, rec, wood)
        tr = 0.62 if h > 2.6 else 0.0
        zt = h - 0.10 - tr
        if tr:
            v, f = prim_box(-w / 2 + 0.1, rec, zt - 0.08, w / 2 - 0.1, rec + 0.12, zt)
            mb.add(v, f, wood, rand=rng.random())
            v, f = prim_box(-w / 2 + 0.1, rec + 0.07, zt, w / 2 - 0.1, rec + 0.074, h - 0.1)
            mb.add(v, f, M.glass, rand=rng.random())
            # iron transom grille: radial bars from the bottom centre, or vertical bars
            cx, cz = 0.0, zt
            bars = 9
            for i in range(bars):
                a = math.pi * (i + 0.5) / bars
                r = min(w / 2 - 0.1, tr * 1.6)
                p1 = (cx + math.cos(a) * r, rec + 0.03, cz + min(math.sin(a) * r, tr - 0.02))
                v, f = prim_cylinder_between((cx, rec + 0.03, cz + 0.02), p1, 0.008, 5)
                mb.add(v, f, M.metal, rand=rng.random())
            ring = [(math.cos(math.pi * i / 10) * 0.16, rec + 0.03, cz + math.sin(math.pi * i / 10) * 0.16) for i in range(11)]
            for i in range(10):
                v, f = prim_cylinder_between(ring[i], ring[i + 1], 0.009, 5)
                mb.add(v, f, M.metal, rand=rng.random())
        lw = (w - 0.2) / 2
        hl = zt - 0.08 if tr else h - 0.1
        ajar = rng.random() < 0.3
        for side in (-1, 1):
            x0, x1 = (-lw, 0.0) if side < 0 else (0.0, lw)
            sub = MeshBuilder("leaf")
            self.panel_leaf(sub, x0, x1, hl - 0.01, 0.0, wood, rng)
            if self.ctx.q['hardware'] and side > 0:
                v, f = prim_cylinder_between((0.08, -0.04, hl * 0.47), (0.08, -0.07, hl * 0.47), 0.02, 8)
                sub.add(v, f, M.metal, rand=0.5)
                v, f = prim_box(0.05, -0.04, hl * 0.42, 0.11, -0.028, hl * 0.52)
                sub.add(v, f, M.metal, rand=0.5)
            ang = math.radians(rng.uniform(12, 35)) if (ajar and side > 0) else 0.0
            hinge = Vector((side * lw, rec + 0.06, 0.005))
            m = Matrix.Translation(hinge) @ Matrix.Rotation(-ang * side, 4, 'Z') @ Matrix.Translation(-Vector((side * lw, 0, 0)))
            mb.merge(sub, m)
        # threshold stone
        v, f = prim_chamfer_box(-w / 2 - 0.05, -0.08, -0.02, w / 2 + 0.05, rec + 0.12, 0.05, 0.01)
        mb.add(v, f, M.limestone, rand=rng.random())
        return "PanelledDoubleDoor"

    def entrance(self, mb, w, h, rng):
        self.double_door(mb, w, h, rng, fan=True)
        return "MainEntrance"

    def shop(self, mb, w, h, rng):
        rec = 0.10
        if rng.random() < 0.6:
            # roll-up corrugated steel shutter, partly raised, with roll box and guides
            z_open = h * rng.uniform(0.35, 0.8)
            for x in (-w / 2 + 0.03, w / 2 - 0.03):
                v, f = prim_box(x - 0.03, rec, 0.0, x + 0.03, rec + 0.07, h)
                mb.add(v, f, M.metal, rand=rng.random())
            v, f = prim_box(-w / 2, rec - 0.08, h - 0.32, w / 2, rec + 0.14, h)
            mb.add(v, f, M.rust if rng.random() < 0.5 else M.metal, rand=rng.random())
            n = int((h - 0.32 - z_open) / 0.075)
            for i in range(max(0, n)):
                z = z_open + i * 0.075
                v, f = prim_box(-w / 2 + 0.04, rec + 0.03 - 0.012 * (i % 2), z, w / 2 - 0.04, rec + 0.045 - 0.012 * (i % 2),
                                z + 0.078)
                mb.add(v, f, M.rust if rng.random() < 0.35 + 0.4 * self.ctx.rust else M.metal, rand=rng.random())
            v, f = prim_box(-w / 2 + 0.04, rec + 0.01, z_open - 0.03, w / 2 - 0.04, rec + 0.06, z_open)
            mb.add(v, f, M.metal, rand=rng.random())
            label = "RollUpShutter"
        else:
            # four folding wooden doors, two folded back
            wood = M.wood_paint if rng.random() < 0.6 else M.wood_brown
            self.frame(mb, w, h, rng, rec, wood, ft=0.09)
            lw = (w - 0.18) / 4
            for i in range(4):
                x0 = -w / 2 + 0.09 + i * lw
                sub = MeshBuilder("fold")
                self.panel_leaf(sub, 0.0, lw - 0.006, h - 0.11, 0.0, wood, rng, rows=3)
                folded = i in (0, 3) and rng.random() < 0.7
                if folded:
                    ang = math.radians(80) * (1 if i == 0 else -1)
                    pivot = x0 if i == 0 else x0 + lw
                    m = Matrix.Translation((pivot, rec + 0.06, 0.005)) @ Matrix.Rotation(ang, 4, 'Z') @ \
                        Matrix.Translation((x0 - pivot, 0, 0))
                else:
                    m = Matrix.Translation((x0, rec + 0.06, 0.005))
                mb.merge(sub, m)
            label = "FoldingShopDoors"
        v, f = prim_chamfer_box(-w / 2 - 0.03, -0.06, -0.02, w / 2 + 0.03, rec + 0.1, 0.03, 0.01)
        mb.add(v, f, M.concrete, rand=rng.random())
        return label

    def grille(self, mb, w, h, rng):
        rec = 0.16
        sill = 1.0
        # low infill wall under the window (brick + render)
        v, f = prim_chamfer_box(-w / 2, 0.02, 0.0, w / 2, 0.30, sill, 0.01, jitter=0.01, rng=rng)
        mb.add(v, f, M.masonry, rand=rng.random())
        v, f = prim_chamfer_box(-w / 2 - 0.04, -0.06, sill - 0.06, w / 2 + 0.04, 0.30, sill, 0.01)
        mb.add(v, f, M.limestone, rand=rng.random())
        # iron grille set in the reveal
        y = 0.05
        n = max(3, int(w / 0.12))
        for i in range(n + 1):
            x = -w / 2 + 0.04 + (w - 0.08) * i / n
            v, f = prim_cylinder_between((x, y, sill), (x, y, h - 0.02), 0.011, 6)
            mb.add(v, f, M.metal, smooth=True, rand=rng.random())
        for z in (sill + 0.08, sill + (h - sill) * 0.5, h - 0.10):
            v, f = prim_box(-w / 2 + 0.01, y - 0.016, z - 0.022, w / 2 - 0.01, y + 0.016, z + 0.022)
            mb.add(v, f, M.metal, rand=rng.random())
        # louvred leaves behind
        sub = self.win.window_mesh("g", w, h - sill, 'window_upper', rng)
        mb.merge(sub, Matrix.Translation((0, 0.0, sill)))
        return "GrilledWindow"

    def infill(self, mb, w, h, rng):
        # bricked-up opening, set back, partly rendered, with a small vent window
        v, f = prim_box(-w / 2, 0.12, 0.0, w / 2, 0.32, h)
        mb.add(v, f, M.brick_brown, rand=rng.random())
        for _ in range(rng.randint(1, 3)):
            a = rng.uniform(-w / 2, w / 2 - 0.5)
            b = rng.uniform(0.1, h - 0.9)
            v, f = prim_chamfer_box(a, 0.10, b, min(w / 2, a + rng.uniform(0.5, 1.2)), 0.125,
                                    min(h, b + rng.uniform(0.5, 1.4)), 0.006, jitter=0.01, rng=rng)
            mb.add(v, f, M.plaster_gray, rand=rng.random())
        v, f = prim_box(-0.25, 0.08, h - 0.9, 0.25, 0.34, h - 0.86)
        mb.add(v, f, M.concrete, rand=rng.random())
        for x in (-0.25, 0.21):
            v, f = prim_box(x, 0.08, h - 0.86, x + 0.04, 0.34, h - 0.42)
            mb.add(v, f, M.concrete, rand=rng.random())
        for i in range(5):
            x = -0.2 + 0.1 * i
            v, f = prim_cylinder_between((x, 0.2, h - 0.86), (x, 0.2, h - 0.42), 0.008, 5)
            mb.add(v, f, M.rust, rand=rng.random())
        return "BrickedUpOpening"

    def gate(self, mb, w, h, rng):
        # folding (accordion) iron gate, half drawn, in front of a dark passage
        rec = 0.08
        for z in (0.05, h - 0.06):
            v, f = prim_box(-w / 2, rec - 0.02, z - 0.03, w / 2, rec + 0.02, z + 0.03)
            mb.add(v, f, M.metal, rand=rng.random())
        drawn = rng.uniform(0.45, 0.95)
        n = int(w * drawn / 0.11)
        for i in range(n + 1):
            x = -w / 2 + 0.04 + i * (w * drawn - 0.04) / max(1, n)
            v, f = prim_box(x - 0.012, rec - 0.012, 0.05, x + 0.012, rec + 0.012, h - 0.06)
            mb.add(v, f, M.metal, rand=rng.random())
            if i < n:
                x2 = -w / 2 + 0.04 + (i + 1) * (w * drawn - 0.04) / max(1, n)
                for zz in (0.3, h * 0.5, h - 0.4):
                    for d in (1, -1):
                        v, f = prim_beam_between((x, rec, zz - d * 0.12), (x2, rec, zz + d * 0.12), 0.008, 0.02)
                        mb.add(v, f, M.metal, rand=rng.random())
        return "FoldingIronGate"


# ============================================================================
#  SECTION 10 - ROOFTOP GENERATOR
# ============================================================================

def broken_top_fn(rng, s0, s1, nominal, n_notches, max_depth, course=0.075, irr=0.0):
    """Stepped broken-wall top: nominal height minus notches whose depth varies per
    brick-length column and is quantised to brick courses."""
    notches = []
    for _ in range(n_notches):
        w = rng.uniform(0.35, 1.6)
        c = rng.uniform(s0 + w * 0.3, s1 - w * 0.3) if s1 - s0 > w * 0.6 else (s0 + s1) / 2
        notches.append((c, w / 2, rng.uniform(0.25, 1.0) * max_depth))
    jit = smooth_noise_1d(rng, 3, 3.0, 9.0)

    def fn(u):
        d = 0.0
        for (c, hw, dep) in notches:
            x = abs(u - c) / hw
            if x < 1.0:
                d = max(d, dep * (1.0 - x * x) ** 0.7)
        d = round(d / course) * course
        return nominal - d + irr * 0.02 * jit(u)
    return fn


class RooftopGenerator:
    """Irregular parapets with broken brick tops and copings, the ruined shell of the
    lost top floor above the corner (walls with empty openings, collapsed stepped
    tops, end stub walls, column stubs with rebar), the patched roof membrane and
    raised rooftop structures (stair hut, rooftop room with corrugated roof, water
    tanks, antenna, laundry line)."""

    def __init__(self, ctx, L, facade):
        self.ctx, self.L, self.facade = ctx, L, facade

    def build(self):
        self.parapets()
        if self.L.rem:
            self.remnant()
        self.roof_surface()
        self.structures()

    # ------------------------------------------------------------ parapets
    def parapets(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        if L.ph <= 0.05:
            return
        mb = MeshBuilder("Parapets")
        mbc = MeshBuilder("Copings")
        sk = L.skin
        rd = p.rooftop_damage
        ranges = {'A': (L.rem_a if L.rem else -sk, L.W), 'B': (L.rem_b if L.rem else 0.0, L.D - L.pt),
                  'R': (-sk, L.W), 'C': (L.pt, L.D - L.pt)}
        for f, (s0, s1) in ranges.items():
            if s1 - s0 < 0.2:
                continue
            street = FACADE_FRAMES[f]['street']
            rng = ctx.rng("parapet" + f)
            nom = L.H + L.ph * (1.0 + 0.08 * p.roof_irregularity * rng.uniform(-1, 1))
            nn = int(round((s1 - s0) / 6.0 * (0.3 + 2.0 * rd)))
            top = broken_top_fn(rng, s0, s1, nom, nn, L.ph * 0.85 * (0.3 + rd), irr=p.roof_irregularity)
            polys, _ = region_polys(s0, s1, L.H, top, [], step=0.25, flat_columns=True)
            y0 = -sk if street else 0.0
            front = M.plaster_beige if street else M.plaster_wet

            def side(a, b, top=top, nom=nom, s0=s0, s1=s1):
                if abs(a[1] - b[1]) < 1e-6 and a[1] > L.H + 0.01:
                    return M.concrete if abs(a[1] - nom) < 0.01 else M.brick_brown
                if abs(a[0] - b[0]) < 1e-6 and (abs(a[0] - s0) < 1e-4 or abs(a[0] - s1) < 1e-4):
                    return M.brick_brown
                if abs(a[0] - b[0]) < 1e-6:
                    return M.brick_brown
                return M.concrete
            extrude_polys(mb, polys, y0, L.pt, front, M.plaster_gray, side, matrix=facade_matrix(L, f), rand=rng.random())
            # coping on the intact runs
            u = s0
            run = None
            step = 0.25
            while u <= s1 + 1e-6:
                ok = abs(top(min(u + step / 2, s1 - 1e-3)) - nom) < 0.01 and u < s1 - 1e-6
                if ok and run is None:
                    run = u
                if (not ok) and run is not None:
                    a, b = run, min(u, s1)
                    if b - a > 0.3:
                        v, fc = prim_chamfer_box(a, y0 - 0.045, nom, b, L.pt + 0.03, nom + 0.07, 0.012,
                                                 jitter=0.01 * p.roof_irregularity, rng=rng)
                        mbc.add(v, fc, M.limestone, rand=rng.random(), matrix=facade_matrix(L, f))
                    run = None
                u += step
        ctx.add_mesh("Rooftop_Parapets", mb, "ROOFTOP", bevel=0.006)
        ctx.add_mesh("Rooftop_Copings", mbc, "ROOFTOP", bevel=0.006)

    # ------------------------------------------------------------ the lost top floor
    def remnant_top(self, f, length):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        rng = ctx.rng("remnant_top" + f)
        rd = p.rooftop_damage
        base = L.H + 0.12
        full = L.H + L.rh
        n1 = smooth_noise_1d(rng, 4, 0.8, 3.5)
        notch = broken_top_fn(rng, 0.0, length, 0.0, 2 + int(3 * rd), L.rh * 0.35)
        keep = 1.0 - 0.5 * rd

        def fn(u):
            t = u / max(0.1, length)
            env = 1.0 - smoothstep(0.55 * keep + 0.1, 1.05, t) * (0.35 + 0.35 * rd)
            h = (full - base) * env * (0.93 + 0.07 * n1(u)) + notch(u)
            h = max(0.15, h)
            h = round(h / 0.075) * 0.075
            return base + h
        return fn

    def remnant(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        sk = L.skin
        tr = min(L.t, 0.34)
        mb = MeshBuilder("RemnantCore")
        rng = ctx.rng("remnant")
        tops = {}
        for f, (s0, s1) in (('A', (0.0, L.rem_a)), ('B', (tr, L.rem_b))):
            fn = self.remnant_top(f, L.rem_a if f == 'A' else L.rem_b)
            tops[f] = fn
            holes = [(o.s0, o.s1, o.z0, o.z1) for o in L.rem_openings[f]]
            polys, _ = region_polys(s0, s1, L.H, fn, holes, step=0.25, flat_columns=True)

            def side(a, b, fn=fn):
                if abs(a[1] - b[1]) < 1e-6:
                    return M.brick_brown if a[1] > L.H + 0.2 else M.concrete
                return M.brick_brown if abs(a[0] - b[0]) < 1e-6 and \
                    not any(abs(a[0] - h) < 1e-4 for o in L.rem_openings[f] for h in (o.s0, o.s1)) else M.plaster_beige
            extrude_polys(mb, polys, 0.0, tr, M.brick_brown, M.plaster_beige, side, matrix=facade_matrix(L, f),
                          rand=rng.random())
            # plaster skin, heavily lost, never reaching the broken top
            self.remnant_skin(f, fn, s0 if f == 'B' else -sk, s1)
        # stub walls closing the lost room at the far ends of the remnant
        for f, s_end in (('A', L.rem_a), ('B', L.rem_b)):
            depth = min(3.6, (L.D if f == 'A' else L.W) * 0.35)
            h0 = tops[f](s_end - 0.1)
            r2 = ctx.rng("stub" + f)

            def sfn(u, h0=h0, depth=depth, r2=r2):
                t = u / depth
                return L.H + max(0.2, (h0 - L.H) * (1.0 - 0.85 * t) + 0.1 * math.sin(u * 7.0))
            polys, _ = region_polys(tr, depth, L.H, sfn, [], step=0.25, flat_columns=True)
            if f == 'A':
                m = frame_matrix((0, 1, 0), (1, 0, 0), (0, 0, 1), (s_end - 0.25, 0.0, 0.0))
            else:
                m = frame_matrix((1, 0, 0), (0, 1, 0), (0, 0, 1), (0.0, s_end - 0.25, 0.0))
            extrude_polys(mb, polys, 0.0, 0.25, M.plaster_beige, M.plaster_gray, lambda a, b: M.brick_brown, matrix=m,
                          rand=r2.random())
        ctx.add_mesh("Rooftop_RuinedUpperFloor_Walls", mb, "ROOFTOP", bevel=0.006)
        # concrete column stubs with rusty rebar at the corners of the lost rooms
        mbc = MeshBuilder("ColumnStubs")
        pts = [(L.rem_a * 0.55, 3.4), (2.0, min(L.D * 0.4, 4.5)), (L.rem_a - 0.3, min(3.6, L.D * 0.35))]
        for i, (x, y) in enumerate(pts):
            h = rng.uniform(0.35, 1.1)
            v, fc = prim_chamfer_box(x - 0.15, y - 0.15, L.H, x + 0.15, y + 0.15, L.H + h, 0.02, jitter=0.03, rng=rng)
            mbc.add(v, fc, M.concrete, rand=rng.random())
            if ctx.q['rebar']:
                for (dx, dy) in ((-0.09, -0.09), (0.09, -0.09), (0.09, 0.09), (-0.09, 0.09)):
                    a = Vector((x + dx, y + dy, L.H + h - 0.05))
                    b = a + Vector((rng.uniform(-0.15, 0.15), rng.uniform(-0.15, 0.15), rng.uniform(0.3, 0.7)))
                    v, fc = prim_cylinder_between(a, b, 0.008, 6)
                    mbc.add(v, fc, M.rust, smooth=True, rand=rng.random())
        ctx.add_mesh("Rooftop_ColumnStubs_Rebar", mbc, "ROOFTOP", bevel=0.005)

    def remnant_skin(self, f, top_fn, s0, s1):
        ctx, L = self.ctx, self.L
        z0, z1 = L.zc1, L.H + L.rh
        ops = L.rem_openings[f]
        target = min(0.85, 0.35 + 0.45 * ctx.p.rooftop_damage * ctx.k_age)
        fld = PlasterField(ctx, L, f + "rem", (s0, s1), (z0, z1), ops, target, street=False, top_z=z1)
        fld.sign = -1.0 if f == 'B' else 1.0
        cell = ctx.q['cell']
        holes = [(o.s0, o.s1, o.z0, o.z1) for o in ops]
        us = make_grid(s0, s1, cell, [h for o in holes for h in o[:2]])
        vs = make_grid(z0, z1, cell, [h for o in holes for h in o[2:]])
        S, Z = np.meshgrid(us, vs, indexing='ij')
        F = fld.field(S, Z)
        tops = np.array([top_fn(u) for u in us])
        F = np.minimum(F, (tops[:, None] - 0.14) - Z)
        T = fld.thickness(S, Z)
        mask = np.zeros((len(us) - 1, len(vs) - 1), dtype=np.int8)
        uc = 0.5 * (us[:-1] + us[1:])
        vc = 0.5 * (vs[:-1] + vs[1:])
        for (a0, a1, b0, b1) in holes:
            iu = np.where((uc > a0) & (uc < a1))[0]
            iv = np.where((vc > b0) & (vc < b1))[0]
            if len(iu) and len(iv):
                mask[np.ix_(iu, iv)] = 2
        mb = MeshBuilder("RemSkin" + f)
        build_skin(mb, us, vs, F, T, mask, lambda u, v: M.plaster_beige, facade_matrix(L, f),
                   attr_fn=lambda U, V, fld=fld: fld.attributes(U, V), rand=0.6)
        ctx.add_mesh("Rooftop_RuinedUpperFloor_Plaster_" + f, mb, "ROOFTOP")

    # ------------------------------------------------------------ roof membrane
    def roof_surface(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        rng = ctx.rng("roof")
        mb = MeshBuilder("Roof")
        t = L.t
        z = L.H - 0.03
        tile = 1.25
        x = t
        while x < L.W - t - 1e-3:
            x1 = min(L.W - t, x + tile)
            y = t
            while y < L.D - t - 1e-3:
                y1 = min(L.D - t, y + tile)
                if L.lw and not (x1 <= L.lw[0] or x >= L.lw[1] or y1 <= L.lw[2] or y >= L.lw[3]):
                    y = y1
                    continue
                dz = 0.012 + 0.02 * p.roof_irregularity * rng.random()
                mat = M.roof if rng.random() > 0.18 * (0.5 + p.roof_irregularity) else M.concrete
                v, fc = prim_chamfer_box(x + 0.004, y + 0.004, z, x1 - 0.004, y1 - 0.004, z + dz, 0.004,
                                         jitter=0.006 * p.roof_irregularity, rng=rng)
                mb.add(v, fc, mat, rand=rng.random())
                y = y1
            x = x1
        # roof drains (gargoyle spouts) through the rear parapet
        for xs in (L.W * 0.3, L.W * 0.75):
            v, fc = prim_cylinder_between((xs, L.D - 0.1, L.H + 0.05), (xs, L.D + 0.35, L.H + 0.02), 0.055, 10)
            mb.add(v, fc, M.rust, smooth=True, rand=rng.random())
        ctx.add_mesh("Rooftop_PatchedMembrane", mb, "ROOFTOP")

    # ------------------------------------------------------------ raised structures
    def structures(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        n = p.raised_structure_count
        builders = [self.stair_hut, self.tanks, self.rooftop_room, self.antenna, self.laundry, self.tanks2]
        for i in range(min(n, len(builders))):
            builders[i]()

    def box_walls(self, mb, x0, y0, x1, y1, z0, h, door=None, window=None, mat=M.plaster_wet, th=0.15, rng=None):
        """Four walls of a small rooftop building; door/window = (side, u0, u1, v0, v1)."""
        sides = [((x0, y0), (1, 0, 0), x1 - x0), ((x1, y0), (0, 1, 0), y1 - y0),
                 ((x1, y1), (-1, 0, 0), x1 - x0), ((x0, y1), (0, -1, 0), y1 - y0)]
        for si, (o, a, length) in enumerate(sides):
            b = (-a[1], a[0], 0)                       # inward
            holes = []
            for op in (door, window):
                if op and op[0] == si:
                    holes.append(op[1:])
            polys, _ = region_polys(0.0, length, z0, lambda u: z0 + h, holes)
            m = frame_matrix(a, b, (0, 0, 1), (o[0], o[1], 0.0))
            extrude_polys(mb, polys, 0.0, th, mat, M.interior, lambda q, r: mat, matrix=m,
                          rand=rng.random() if rng else 0.5)

    def stair_hut(self):
        ctx, L = self.ctx, self.L
        rng = ctx.rng("hut")
        mb = MeshBuilder("Hut")
        x1, y1 = L.W - L.t - 0.05, L.D - L.t - 0.05
        x0, y0 = x1 - 3.0, y1 - 2.7
        z0, h = L.H, 2.45
        self.box_walls(mb, x0, y0, x1, y1, z0, h, door=(0, 1.0, 1.9, z0, z0 + 2.05),
                       window=(1, 0.9, 1.6, z0 + 1.2, z0 + 1.8), rng=rng)
        v, fc = prim_chamfer_box(x0 - 0.12, y0 - 0.15, z0 + h, x1 + 0.12, y1 + 0.12, z0 + h + 0.16, 0.02, jitter=0.02, rng=rng)
        mb.add(v, fc, M.concrete, rand=rng.random())
        # plank door, ajar
        sub = MeshBuilder("hutdoor")
        for i in range(5):
            v, fc = prim_box(i * 0.178, -0.02, 0.0, i * 0.178 + 0.172, 0.02, 2.0 - rng.uniform(0, 0.05))
            sub.add(v, fc, M.wood_paint, rand=rng.random())
        for zz in (0.25, 1.0, 1.7):
            v, fc = prim_box(0.02, 0.02, zz, 0.86, 0.045, zz + 0.12)
            sub.add(v, fc, M.wood_paint, rand=rng.random())
        mb.merge(sub, Matrix.Translation((x0 + 1.0, y0 + 0.05, z0 + 0.02)) @ Matrix.Rotation(math.radians(-25), 4, 'Z'))
        ctx.add_mesh("Rooftop_StairHut", mb, "ROOFTOP", bevel=0.005)

    def tank(self, mb, x, y, z, r, h, rng):
        seg = max(10, self.ctx.q['arc'] * 2)
        prof = [(r, 0.0), (r, h * 0.05), (r * 1.02, h * 0.07), (r, h * 0.09)]
        for k in range(1, 4):
            zz = h * (0.09 + 0.25 * k)
            prof += [(r, zz - 0.02), (r * 1.025, zz), (r, zz + 0.02)]
        prof += [(r, h * 0.96), (r * 0.98, h), (r * 0.4, h + 0.06), (0.0, h + 0.07)]
        v, fc = prim_lathe(prof, seg)
        self_mat = M.fibre
        mb.add(v, fc, self_mat, smooth=True, rand=rng.random(), matrix=mat_trs((x, y, z)))
        v, fc = prim_lathe([(0.16, 0.0), (0.16, 0.08), (0.0, 0.09)], seg // 2)
        mb.add(v, fc, M.fibre, smooth=True, rand=rng.random(), matrix=mat_trs((x, y, z + h + 0.07)))

    def tanks(self, xo=None, tag="tanks"):
        ctx, L = self.ctx, self.L
        rng = ctx.rng(tag)
        mb = MeshBuilder("Tanks")
        x0 = xo if xo is not None else L.W * 0.38
        y0 = L.D - L.t - 1.6
        zs = L.H + 1.1
        for (bx, by) in ((x0, y0 - 0.55), (x0 + 2.2, y0 - 0.55), (x0, y0 + 0.75), (x0 + 2.2, y0 + 0.75)):
            v, fc = prim_chamfer_box(bx - 0.13, by - 0.13, L.H, bx + 0.13, by + 0.13, zs, 0.015, jitter=0.02, rng=rng)
            mb.add(v, fc, M.concrete, rand=rng.random())
        v, fc = prim_chamfer_box(x0 - 0.3, y0 - 0.75, zs, x0 + 2.5, y0 + 0.95, zs + 0.14, 0.02)
        mb.add(v, fc, M.concrete, rand=rng.random())
        for i in range(2):
            self.tank(mb, x0 + 0.55 + i * 1.25, y0 + 0.1, zs + 0.14, 0.52, 1.05, rng)
        # pipes down to the roof
        v, fc = prim_cylinder_between((x0 + 0.55, y0 + 0.65, zs + 0.3), (x0 + 0.55, y0 + 0.65, L.H + 0.05), 0.02, 8)
        mb.add(v, fc, M.metal, smooth=True, rand=0.3)
        ctx.add_mesh("Rooftop_WaterTanks" + ("" if tag == "tanks" else "_2"), mb, "ROOFTOP", bevel=0.005)

    def tanks2(self):
        self.tanks(xo=self.L.W * 0.12 + 3.0, tag="tanks2")

    def rooftop_room(self):
        ctx, L = self.ctx, self.L
        rng = ctx.rng("room")
        mb = MeshBuilder("Room")
        x0 = max(L.rem_a + 0.6 if L.rem else 1.0, L.W * 0.36)
        x1 = min(x0 + 3.6, L.W - 4.5)
        if x1 - x0 < 2.0:
            return
        y1 = L.D - L.t - 0.05
        y0 = max(L.D * 0.45, y1 - 3.2)
        if L.lw and not (x1 <= L.lw[0] - 0.4 or x0 >= L.lw[1] + 0.4):
            x0, x1 = L.lw[1] + 0.6, min(L.lw[1] + 4.0, L.W - 4.5)
            if x1 - x0 < 2.0:
                return
        z0, h = L.H, 2.3
        self.box_walls(mb, x0, y0, x1, y1, z0, h, door=(0, 0.4, 1.25, z0, z0 + 2.0),
                       window=(0, 1.8, 2.6, z0 + 0.9, z0 + 1.7), mat=M.plaster_beige, rng=rng)
        # sloped corrugated metal roof
        n = int((x1 - x0 + 0.4) / 0.076)
        prof = [(0.0, 0.0)]
        ys = []
        for i in range(n + 1):
            u = i * 0.076
            ys.append((u, 0.018 * math.sin(u / 0.076 * math.pi * 2)))
        verts = []
        faces = []
        depth = y1 - y0 + 0.5
        slope = 0.22
        for (u, wv) in ys:
            for j, yy in enumerate((0.0, depth)):
                verts.append((x0 - 0.2 + u, y0 - 0.3 + yy, z0 + h + 0.12 + wv - slope * yy / depth))
        for i in range(n):
            a = i * 2
            faces.append((a, a + 2, a + 3, a + 1))
        mb.add(verts, faces, M.rust, rand=rng.random(), smooth=False)
        # under-side copy so the sheet has thickness
        verts2 = [(x, y, z - 0.004) for (x, y, z) in verts]
        mb.add(verts2, [tuple(reversed(f)) for f in faces], M.rust, rand=rng.random())
        # timber purlins
        for yy in (0.1, depth * 0.5, depth - 0.1):
            zz = z0 + h + 0.12 - slope * yy / depth - 0.06
            v, fc = prim_box(x0 - 0.2, y0 - 0.3 + yy - 0.04, zz - 0.04, x1 + 0.2, y0 - 0.3 + yy + 0.04, zz + 0.03)
            mb.add(v, fc, M.wood_brown, rand=rng.random())
        # a few bricks holding the sheets down
        for _ in range(4):
            bx = rng.uniform(x0, x1)
            by = rng.uniform(y0, y1)
            bz = z0 + h + 0.14 - slope * (by - y0 + 0.3) / depth
            v, fc = prim_chamfer_box(bx, by, bz, bx + 0.24, by + 0.11, bz + 0.07, 0.008)
            mb.add(v, fc, M.brick_red, rand=rng.random())
        ctx.add_mesh("Rooftop_RoomCorrugatedRoof", mb, "ROOFTOP", bevel=0.004)

    def antenna(self):
        ctx, L = self.ctx, self.L
        mb = MeshBuilder("Antenna")
        x, y = L.W * 0.62, L.D * 0.35
        top = L.H + 4.2
        v, fc = prim_cylinder_between((x, y, L.H), (x, y, top), 0.022, 8)
        mb.add(v, fc, M.metal, smooth=True, rand=0.3)
        for i, z in enumerate((top - 0.2, top - 0.9)):
            w = 1.2 - 0.3 * i
            v, fc = prim_cylinder_between((x - w / 2, y + 0.1, z), (x + w / 2, y + 0.1, z), 0.008, 6)
            mb.add(v, fc, M.metal, rand=0.3)
            for k in range(6):
                xx = x - w / 2 + w * k / 5
                v, fc = prim_cylinder_between((xx, y - 0.35, z), (xx, y + 0.45, z), 0.005, 5)
                mb.add(v, fc, M.metal, rand=0.3)
        for (dx, dy) in ((2.0, 1.4), (-1.6, 1.6), (0.4, -2.0)):
            v, fc = prim_cylinder_between((x, y, top - 1.0), (x + dx, y + dy, L.H + 0.05), 0.003, 4)
            mb.add(v, fc, M.metal, rand=0.3)
        ctx.add_mesh("Rooftop_TVAntenna", mb, "ROOFTOP")

    def laundry(self):
        ctx, L = self.ctx, self.L
        rng = ctx.rng("laundry")
        mb = MeshBuilder("Laundry")
        x0, x1 = L.W * 0.45, L.W * 0.8
        y = L.D * 0.28
        for x in (x0, x1):
            v, fc = prim_cylinder_between((x, y, L.H), (x, y, L.H + 1.9), 0.025, 8)
            mb.add(v, fc, M.metal, smooth=True, rand=0.4)
        n = 12
        pts = [(x0 + (x1 - x0) * i / n, y, L.H + 1.85 - 0.18 * math.sin(math.pi * i / n)) for i in range(n + 1)]
        ctx.add_curve("Rooftop_LaundryLine", [pts], 0.004, M.cable, "ROOFTOP")
        cloth = [M.wood_paint, M.plaster_cream, M.sign]
        for i in range(3):
            t = rng.uniform(0.15, 0.85)
            x = x0 + (x1 - x0) * t
            z = L.H + 1.85 - 0.18 * math.sin(math.pi * t)
            w, h = rng.uniform(0.4, 0.8), rng.uniform(0.5, 0.9)
            verts = []
            faces = []
            cols = 6
            for r in range(2):
                for c in range(cols + 1):
                    verts.append((x - w / 2 + w * c / cols, y + 0.04 * math.sin(c * 1.3) * r, z - h * r))
            for c in range(cols):
                faces.append((c, c + 1, cols + 2 + c, cols + 1 + c))
            mb.add(verts, faces, cloth[i % 3], rand=rng.random())
            mb.add(verts, [tuple(reversed(f)) for f in faces], cloth[i % 3], rand=rng.random())
        ctx.add_mesh("Rooftop_LaundryPosts", mb, "ROOFTOP")


# ============================================================================
#  SECTION 11 - WEATHERING GENERATOR (geometry part; shader masks live on the skins)
# ============================================================================

class WeatheringGenerator:
    """Spatially placed deterioration geometry: fallen plaster and brick debris below
    the worst losses, rubble on the balcony and roof, weeds and small fig shrubs in
    ledges and broken tops, grime bands at the wall base and the drip line of the
    balcony on the pavement.  (Per-vertex masks for run-off, damp, dirt and loss halos
    are written onto the plaster skins by PlasterField.attributes.)"""

    def __init__(self, ctx, L, facade):
        self.ctx, self.L, self.facade = ctx, L, facade

    def chunk(self, mb, rng, x, y, z, s, mat):
        v, fc = prim_chamfer_box(-s, -s * rng.uniform(0.5, 1.0), 0.0, s, s * rng.uniform(0.5, 1.0),
                                 s * rng.uniform(0.4, 1.0), s * 0.3, jitter=s * 0.5, rng=rng)
        m = mat_trs((x, y, z), rot_z=rng.uniform(0, 6.28), rot_x=rng.uniform(-0.4, 0.4))
        mb.add(v, fc, mat, rand=rng.random(), matrix=m)

    def build(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        rng = ctx.rng("debris")
        mb = MeshBuilder("Debris")
        q = ctx.q['debris']
        # fallen plaster / brick along the wall base, denser near the corner
        n = int((25 + 70 * ctx.dmg) * q)
        for _ in range(n):
            f = 'A' if rng.random() < L.W / (L.W + L.D) else 'B'
            s = abs(rng.gauss(0.0, (L.W if f == 'A' else L.D) * 0.35))
            s = min(s, (L.W if f == 'A' else L.D) - 0.3)
            d = rng.uniform(0.04, 0.5) ** 1.5
            x, y = (s, -L.skin - d) if f == 'A' else (-L.skin - d, s)
            mat = rng.choice([M.plaster_cream, M.plaster_gray, M.brick_red, M.brick_red])
            self.chunk(mb, rng, x, y, 0.005, rng.uniform(0.015, 0.06), mat)
        # rubble on the balcony slab against the wall
        for _ in range(int(20 * q * (0.3 + ctx.dmg))):
            f = 'A' if rng.random() < 0.6 else 'B'
            s = rng.uniform(0.3, (L.W if f == 'A' else L.D) * 0.6)
            d = rng.uniform(0.04, 0.35)
            x, y = (s, -L.skin - d) if f == 'A' else (-L.skin - d, s)
            self.chunk(mb, rng, x, y, L.zb_top + 0.01, rng.uniform(0.015, 0.05),
                       rng.choice([M.plaster_cream, M.brick_red, M.concrete]))
        # rubble piles on the roof below the ruined walls
        if L.rem:
            for _ in range(int(60 * q * (0.3 + p.rooftop_damage))):
                if rng.random() < 0.6:
                    x, y = rng.uniform(0.5, L.rem_a), rng.uniform(L.t + 0.1, 1.6)
                else:
                    x, y = rng.uniform(L.t + 0.1, 1.6), rng.uniform(0.5, L.rem_b)
                self.chunk(mb, rng, x, y, L.H, rng.uniform(0.03, 0.09), rng.choice([M.brick_brown, M.brick_red, M.concrete]))
        ctx.add_mesh("Weathering_Debris", mb, "WEATHERING")
        self.grime()
        self.vegetation()

    def grime(self):
        """Dark accumulated-dirt decals on the pavement: wall base and balcony drip line."""
        ctx, L = self.ctx, self.L
        mb = MeshBuilder("Grime")
        z = 0.004
        sw = self.ctx.p.sidewalk_width if self.ctx.p.use_props else 1.0
        for (x0, y0, x1, y1) in ((-L.skin - 0.35, -L.skin - 0.35, L.W, -L.skin), (-L.skin - 0.35, -L.skin, -L.skin, L.D),
                                 (-L.P - 0.2, -L.P - 0.2, L.W, -L.P + 0.25), (-L.P - 0.2, -L.P + 0.25, -L.P + 0.25, L.D)):
            if min(abs(x0), abs(y0)) > sw - 0.2 and x0 < 0 and y0 < 0:
                continue
            v = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]
            mb.add(v, [(0, 1, 2, 3)], M.dirt, rand=ctx.rng("gr").random())
        ctx.add_mesh("Weathering_GrimeDecals", mb, "WEATHERING")

    def tuft(self, mb, rng, x, y, z, scale=1.0, leaves=12):
        for _ in range(leaves):
            a = rng.uniform(0, 6.283)
            tilt = rng.uniform(0.2, 0.9)
            L_ = rng.uniform(0.08, 0.28) * scale
            w = rng.uniform(0.012, 0.03) * scale
            d = Vector((math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt)))
            side = Vector((-math.sin(a), math.cos(a), 0.0)) * w
            p0 = Vector((x, y, z))
            pm = p0 + d * L_ * 0.5
            p1 = p0 + d * L_ + Vector((0, 0, -0.04 * scale))
            verts = [p0 - side, p0 + side, pm + side * 0.8, pm - side * 0.8, p1]
            faces = [(0, 1, 2, 3), (3, 2, 4)]
            mb.add([tuple(v) for v in verts], faces, M.plant, rand=rng.random())
            mb.add([tuple(v) for v in verts], [tuple(reversed(f)) for f in faces], M.plant, rand=rng.random())

    def shrub(self, mb, rng, x, y, z, size=1.0):
        """Small fig shrub growing out of masonry: woody stems + leaf clusters."""
        for _ in range(7):
            a = rng.uniform(0, 6.283)
            d = Vector((math.cos(a) * 0.7, math.sin(a) * 0.7, rng.uniform(0.35, 1.0))).normalized()
            p0 = Vector((x, y, z))
            p1 = p0 + d * rng.uniform(0.25, 0.6) * size
            v, fc = prim_cylinder_between(p0, p1, 0.014 * size, 5)
            mb.add(v, fc, M.wood_brown, rand=rng.random())
            for _ in range(int(30 * size)):
                c = p1 + Vector((rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), rng.uniform(-0.2, 0.18))) * size
                n = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(0.1, 1.2))).normalized()
                t = n.orthogonal().normalized()
                b = n.cross(t)
                s = rng.uniform(0.07, 0.14) * size
                verts = [c - t * s, c - b * s * 0.5, c + t * s, c + b * s * 0.5]
                mb.add([tuple(q) for q in verts], [(0, 1, 2, 3)], M.plant, rand=rng.random())
                mb.add([tuple(q) for q in verts], [(3, 2, 1, 0)], M.plant, rand=rng.random())

    def vegetation(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        amt = p.vegetation * ctx.q['plants']
        if amt <= 0:
            return
        rng = ctx.rng("plants")
        mb = MeshBuilder("Vegetation")
        # weeds along the balcony slab against the wall, on the cornice and at the wall base
        for _ in range(int(14 * amt)):
            f = 'A' if rng.random() < 0.65 else 'B'
            s = rng.uniform(0.2, (L.W if f == 'A' else L.D) - 0.5)
            for (z, d) in ((L.zb_top + 0.02, L.skin + 0.05), (L.zc1 + 0.01, L.skin + 0.1), (0.0, L.skin + 0.04)):
                if rng.random() < 0.4:
                    x, y = (s, -d) if f == 'A' else (-d, s)
                    self.tuft(mb, rng, x, y, z, rng.uniform(0.6, 1.4))
        # shrubs out of the ruined walls and the cornice corner (very Havana)
        if L.rem:
            top = RooftopGenerator(ctx, L, None).remnant_top('A', L.rem_a)
            self.shrub(mb, rng, 0.6, 0.15, top(0.6) - 0.05, 1.2 * min(1.5, amt))
            self.shrub(mb, rng, L.rem_a * 0.7, 0.18, self.L.H + 0.9, 0.8 * min(1.5, amt))
        self.shrub(mb, rng, -L.skin - 0.15, -L.skin - 0.15, L.zc1, 0.7 * min(1.5, amt))
        if amt > 0.8:
            self.shrub(mb, rng, L.W * 0.62, -L.P + 0.25, L.zb_top + 0.02, 0.6)
        ctx.add_mesh("Weathering_Vegetation", mb, "WEATHERING")


# ============================================================================
#  SECTION 12 - ENVIRONMENT GENERATOR (street, props, neighbours, vintage car)
# ============================================================================

class EnvironmentGenerator:
    """Optional street context that never touches the building: asphalt, tiled
    sidewalks with a curb rounded at the corner, a cast-iron street lamp, a utility
    pole with sagging cables, facade cable runs, a meter box, a traffic sign,
    neighbouring building silhouettes and the separate vintage car asset."""

    def __init__(self, ctx, L):
        self.ctx, self.L = ctx, L

    def build(self):
        self.street()
        self.lamp_and_sign()
        self.cables()
        self.neighbours()

    def build_car_only(self):
        build_vintage_car(self.ctx, self.L)

    # ------------------------------------------------------------ street
    def street(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        sw = p.sidewalk_width
        rng = ctx.rng("street")
        B, P = self.block_layout()
        XE = YE = B + sw                      # the corner sidewalks run to the end of the block
        R = 3 if ctx.q['shader'] >= 1 else 2
        g0, g1 = -R * P - P * 0.5, R * P + B + P * 0.5
        mb = MeshBuilder("Road")
        v, f = prim_box(g0, g0, -0.45, g1, g1, -0.15)
        mb.add(v, f, M.asphalt, rand=0.5)
        # far ground out to the horizon (seen only along the street vistas)
        G = 1800.0
        mb.add([(-G, -G, -0.16), (G, -G, -0.16), (G, G, -0.16), (-G, G, -0.16)], [(0, 1, 2, 3)], M.concrete, rand=0.2)
        # manhole cover and a patched pothole
        mv, mf = prim_lathe([(0.0, 0.0), (0.33, 0.0), (0.34, 0.012), (0.0, 0.012)], 24)
        mb.add(mv, mf, M.metal, matrix=mat_trs((L.W * 0.35, -sw - 2.6, -0.152)), rand=0.3)
        pv, pf = prim_prism([(math.cos(a) * r, math.sin(a) * r) for a, r in
                             [(2 * math.pi * i / 9, rng.uniform(0.5, 0.9)) for i in range(9)]], 0.006, -0.152)
        mb.add(pv, pf, M.dirt, matrix=mat_trs((-sw - 3.2, L.D * 0.4, 0.0)), rand=0.3)
        ctx.add_mesh("Env_Road", mb, "ENVIRONMENTAL_PROPS")
        # curb along a path rounded at the corner
        rc = 1.4
        cx, cy = -sw + rc, -sw + rc
        path = [(-sw, YE, 0.0)] + [(x, y, 0.0) for (x, y) in arc_points(cx, cy, rc, math.pi, 1.5 * math.pi, 10)] + \
            [(XE, -sw, 0.0)]
        mb = MeshBuilder("Curb")
        prof = [(-0.16, -0.32), (0.0, -0.32), (0.0, -0.025), (-0.025, 0.0), (-0.16, 0.0)]
        er = None
        if ctx.q['erosion'] > 0:
            n1 = smooth_noise_1d(rng, 4, 4.0, 13.0)
            er = lambda i, k, o, z, s: (o - 0.012 * max(0.0, n1(s)) if o > -0.03 else o, z)
        v, f, _ = prim_sweep(prof, resample(path, 0.5 if ctx.q['sweep_step'] else 0.0), erode=er)
        mb.add(v, f, M.limestone, rand=0.4)
        ctx.add_mesh("Env_Curb", mb, "ENVIRONMENTAL_PROPS", bevel=0.01)
        # sidewalk: concrete bed + individual worn tiles (some cracked, sunk or missing)
        mb = MeshBuilder("Sidewalk")
        inner = sw - 0.16
        bed = [(-inner, YE)] + arc_points(cx, cy, rc - 0.16, math.pi, 1.5 * math.pi, 10) + \
            [(XE, -inner), (XE, 0.0), (0.0, 0.0), (0.0, YE)]
        v, f = prim_prism(bed, 0.30, -0.33)
        mb.add(v, f, M.concrete, rand=0.5)
        if ctx.q['tiles']:
            t = 0.6
            gap = 0.008

            def inside(x, y):
                if x < -inner or y < -inner:
                    return False
                if x < cx and y < cy:
                    return math.hypot(x - cx, y - cy) <= rc - 0.16
                return True
            # tiles on the A strip (including the corner square) and the B strip
            for strip in ('A', 'B'):
                if strip == 'A':
                    xs = np.arange(-inner, XE - t, t)
                    ys = np.arange(-inner, -t * 0.5, t)
                else:
                    xs = np.arange(-inner, -t * 0.5, t)
                    ys = np.arange(0.0, YE - t, t)
                for x in xs:
                    for y in ys:
                        x1, y1 = min(x + t, 0.0 if strip == 'B' else XE), min(y + t, 0.0 if strip == 'A' else YE)
                        if not inside(x + t / 2, y + t / 2):
                            continue
                        if x1 - x < 0.15 or y1 - y < 0.15:
                            continue
                        r = rng.random()
                        if r < 0.03 + 0.04 * ctx.dmg:
                            continue                             # missing tile
                        dz = -rng.uniform(0.0, 0.006) - (0.02 if r < 0.08 else 0.0)
                        mat = M.sidewalk if rng.random() > 0.08 else M.concrete
                        if r > 0.9:
                            # cracked tile: two tilted halves
                            xm = x + (x1 - x) * rng.uniform(0.3, 0.7)
                            for (a0, a1) in ((x, xm), (xm, x1)):
                                v, f = prim_chamfer_box(a0 + gap, y + gap, -0.035 + dz, a1 - gap, y1 - gap, dz, 0.004)
                                mb.add(v, f, mat, rand=rng.random(),
                                       matrix=Matrix.Translation((0, 0, 0)) @ Matrix.Rotation(rng.uniform(-0.02, 0.02), 4, 'Y'))
                        else:
                            v, f = prim_chamfer_box(x + gap, y + gap, -0.035 + dz, x1 - gap, y1 - gap, dz, 0.005)
                            mb.add(v, f, mat, rand=rng.random())
        else:
            v, f = prim_prism(bed, 0.04, -0.03)
            mb.add(v, f, M.sidewalk, rand=0.5)
        ctx.add_mesh("Env_Sidewalk", mb, "ENVIRONMENTAL_PROPS")

    def lamp_and_sign(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        sw = p.sidewalk_width
        mb = MeshBuilder("Lamp")
        x, y = min(L.W * 0.55, L.W - 2), -sw + 0.45
        seg = max(8, ctx.q['arc'] * 2)
        prof = [(0.0, 0.0), (0.17, 0.0), (0.17, 0.12), (0.13, 0.18), (0.13, 0.42), (0.09, 0.5), (0.075, 0.75),
                (0.065, 3.1), (0.085, 3.15), (0.085, 3.22), (0.06, 3.26), (0.05, 3.9), (0.0, 3.92)]
        v, f = prim_lathe(prof, seg)
        mb.add(v, f, M.metal, smooth=True, rand=0.6, matrix=mat_trs((x, y, 0.0)))
        arm = [(x, y, 3.75), (x, y + 0.45, 3.95), (x, y + 0.9, 3.9)]
        for i in range(2):
            v, f = prim_cylinder_between(arm[i], arm[i + 1], 0.025, 8)
            mb.add(v, f, M.metal, smooth=True, rand=0.6)
        lv, lf = prim_lathe([(0.0, 0.0), (0.1, 0.02), (0.18, -0.12), (0.12, -0.34), (0.05, -0.38), (0.0, -0.39)], seg)
        mb.add(lv, lf, M.glass, smooth=True, rand=0.6, matrix=mat_trs((x, y + 0.9, 3.86)))
        cv, cf = prim_lathe([(0.0, 0.1), (0.22, -0.02), (0.2, -0.05), (0.0, -0.01)], seg)
        mb.add(cv, cf, M.metal, smooth=True, rand=0.6, matrix=mat_trs((x, y + 0.9, 3.9)))
        ctx.add_mesh("Env_CastIronStreetLamp", mb, "ENVIRONMENTAL_PROPS")
        # traffic sign at the corner (blank enamel disc)
        mb = MeshBuilder("Sign")
        sx, sy = -sw + 0.55, -sw + 0.55 + 1.3
        v, f = prim_cylinder_between((sx, sy, 0.0), (sx, sy, 2.6), 0.03, 8)
        mb.add(v, f, M.metal, smooth=True, rand=0.3)
        dv, df = prim_lathe([(0.0, -0.01), (0.30, -0.01), (0.31, 0.0), (0.30, 0.01), (0.0, 0.01)], 24)
        mb.add(dv, df, M.sign, smooth=False, rand=0.3, matrix=mat_trs((sx - 0.04, sy, 2.35), rot_y=math.pi / 2,
                                                                      rot_z=math.radians(-35)))
        ctx.add_mesh("Env_TrafficSign", mb, "ENVIRONMENTAL_PROPS")
        # rusted electric meter box with conduit on a ground-floor pier of facade A
        mb = MeshBuilder("MeterBox")
        bx = L.cw + 0.15
        v, f = prim_chamfer_box(bx, -L.skin - 0.18, 1.3, bx + 0.42, -L.skin, 1.85, 0.01)
        mb.add(v, f, M.rust, rand=0.6)
        v, f = prim_cylinder_between((bx + 0.21, -L.skin - 0.05, 1.85), (bx + 0.21, -L.skin - 0.05, L.zb_fascia - 0.05), 0.022, 8)
        mb.add(v, f, M.metal, smooth=True, rand=0.6)
        ctx.add_mesh("Env_ElectricMeterBox", mb, "ENVIRONMENTAL_PROPS")

    def cables(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        sw = p.sidewalk_width
        mb = MeshBuilder("Pole")
        px, py = -sw + 0.35, min(L.D * 0.75, L.D - 1.0)
        v, f = prim_lathe([(0.0, 0.0), (0.16, 0.0), (0.11, 8.6), (0.0, 8.62)], 10)
        mb.add(v, f, M.concrete, smooth=True, rand=0.5, matrix=mat_trs((px, py, 0.0)))
        v, f = prim_box(px - 0.06, py - 0.8, 8.0, px + 0.06, py + 0.8, 8.12)
        mb.add(v, f, M.wood_brown, rand=0.5)
        ins = []
        for k in (-0.7, -0.25, 0.25, 0.7):
            v, f = prim_cylinder_between((px, py + k, 8.12), (px, py + k, 8.24), 0.03, 6)
            mb.add(v, f, M.glass, rand=0.5)
            ins.append((px, py + k, 8.24))
        ctx.add_mesh("Env_UtilityPole", mb, "ENVIRONMENTAL_PROPS")

        def sag(a, b, d, n=16):
            a, b = Vector(a), Vector(b)
            return [tuple(a.lerp(b, i / n) - Vector((0, 0, d * 4 * (i / n) * (1 - i / n)))) for i in range(n + 1)]
        splines = []
        # pole -> wall insulators near the corner, and across the street
        wall_pts = [(-L.skin - 0.05, 1.2, L.zb_fascia - 0.15), (-L.skin - 0.05, 2.0, L.zb_fascia - 0.1)]
        for i, w in enumerate(wall_pts):
            splines.append(sag(ins[i], w, 0.35 + 0.1 * i))
        for i in range(2, 4):
            splines.append(sag(ins[i], (-2.0 * sw - self.ROAD + 0.1, py + 2.0 * (i - 2), 7.0), 0.5))
            splines.append(sag(ins[i], (-0.05, L.D + 6.0 + 1.5 * i, 7.2), 0.45))
        # cable runs on the facade under the balcony beam, on small brackets
        z = L.zb_fascia - 0.12
        run = [(0.6, -L.skin - 0.06, z)]
        xs = np.arange(1.6, L.W - 0.5, 2.0)
        for x in xs:
            run.append((x, -L.skin - 0.06, z - 0.03 * math.sin(x)))
        splines.append(run)
        run2 = [(-L.skin - 0.06, y, z) for y in np.arange(0.6, L.D - 0.5, 2.0)]
        splines.append(run2)
        # a loose loop hanging from the corner
        splines.append(sag((-L.skin - 0.06, 0.6, z), (0.6, -L.skin - 0.06, z), 0.45, 10))
        ctx.add_curve("Env_ElectricCables", splines, 0.009, M.cable, "ENVIRONMENTAL_PROPS", resolution=2)

    # ------------------------------------------------------------ city context
    ROAD = 9.0          # carriageway width of every street

    def block_layout(self):
        """Square city blocks on a grid aligned with the two streets of the corner.
        Block (0, 0) holds the generated building at its south-west corner; B is the
        built size of a block, P the grid pitch (block + two sidewalks + road)."""
        L, sw = self.L, self.ctx.p.sidewalk_width
        B = max(36.0, L.W + 15.0, L.D + 15.0)
        return B, B + 2.0 * sw + self.ROAD

    @staticmethod
    def side_frame(side, x0, y0, x1, y1, dep):
        """Frame (a along the street, b into the block, z up) and the s-range of one
        side of the block [x0,x1]x[y0,y1].  South/north sides run the full length,
        west/east sides stop 'dep' short of the corners so lots never overlap."""
        if side == 'S':
            return frame_matrix((1, 0, 0), (0, 1, 0), (0, 0, 1), (0, y0, 0)), x0, x1
        if side == 'N':
            return frame_matrix((-1, 0, 0), (0, -1, 0), (0, 0, 1), (0, y1, 0)), -x1, -x0
        if side == 'W':
            return frame_matrix((0, -1, 0), (1, 0, 0), (0, 0, 1), (x0, 0, 0)), -(y1 - dep), -(y0 + dep)
        return frame_matrix((0, 1, 0), (-1, 0, 0), (0, 0, 1), (x1, 0, 0)), y0 + dep, y1 - dep

    @staticmethod
    def lots(rng, a0, a1, lmin=6.0, lmax=13.0):
        out, a = [], a0
        while a1 - a > 0.5:
            w = rng.uniform(lmin, lmax)
            if a1 - (a + w) < lmin * 0.6:
                w = a1 - a
            out.append((a, a + w))
            a += w
        return out

    def lot_facade(self, mb, m, s0, s1, depth, height, floors, mat, rng):
        """One neighbouring building of 'floors' storeys between s0 and s1 along the
        frame m: real openings with a dark interior behind, closed / half-open shutters,
        roll-down shop shutters, grilles, sills and lintels, a continuous balcony or
        balconettes on brackets, floor bands, socle, cornice, parapet, patches of
        exposed brick, run-off grime and a rooftop water tank."""
        ctx = self.ctx
        rail_q = ctx.q['rail']
        fh = (height - 0.9) / floors
        n = max(1, int((s1 - s0) / 2.7))
        bay = (s1 - s0) / n
        balc = rng.choice(('run', 'run', 'single', 'single', 'none'))
        shutter = rng.choice((M.wood_paint, M.wood_paint, M.wood_brown))
        holes, fills = [], []
        for k in range(floors):
            for i in range(n):
                sc = s0 + bay * (i + 0.5)
                if k == 0:
                    kind = rng.choice(('door', 'shop', 'shop', 'window'))
                    if kind == 'window':
                        w, z0, z1 = 1.1, 0.9, min(2.9, fh - 0.5)
                    else:
                        w, z0, z1 = (1.3 if kind == 'door' else 2.2), 0.0, min(3.1, fh - 0.45)
                else:
                    kind = 'window'
                    w = rng.uniform(1.0, 1.2)
                    z0 = k * fh + (0.04 if balc != 'none' else 0.8)
                    z1 = k * fh + min(2.65, fh - 0.55)
                w = max(0.6, min(w, bay - 0.5))
                holes.append((sc - w / 2, sc + w / 2, z0, z1))
                fills.append((kind, k, sc, w, z0, z1))
        polys, _ = region_polys(s0, s1, 0.0, lambda u: height, holes)
        extrude_polys(mb, polys, 0.0, 0.3, mat, M.interior, lambda a, b: mat, matrix=m, rand=rng.random())

        def box(x0, y0, z0, x1, y1, z1, mt, r=None):
            v, f = prim_box(x0, y0, z0, x1, y1, z1)
            mb.add(v, f, mt, matrix=m, rand=rng.random() if r is None else r)
        # dark interior and the plaster shell (roof slab, both flanks, back wall)
        box(s0 + 0.01, 0.6, 0.0, s1 - 0.01, depth - 0.3, height - 1.12, M.interior)
        box(s0 + 0.25, 0.3, height - 1.1, s1 - 0.25, depth - 0.3, height - 0.85, M.roof)
        box(s0, 0.3, 0.0, s0 + 0.25, depth, height, mat)
        box(s1 - 0.25, 0.3, 0.0, s1, depth, height, mat)
        box(s0 + 0.25, depth - 0.3, 0.0, s1 - 0.25, depth, height, mat)

        def railing(a0, a1, bo, z, ret):
            if rail_q > 0:
                for xx in np.arange(a0 + 0.05, a1 - 0.02, 0.12):
                    box(xx - 0.008, bo, z, xx + 0.008, bo + 0.016, z + 0.95, M.metal, 0.3)
                box(a0, bo, z + 0.08, a1, bo + 0.016, z + 0.1, M.metal, 0.3)
                if ret:
                    for a in (a0, a1 - 0.016):
                        for yy in np.arange(bo + 0.12, -0.05, 0.12):
                            box(a, yy - 0.008, z, a + 0.016, yy + 0.008, z + 0.95, M.metal, 0.3)
                        box(a - 0.01, bo, z + 0.93, a + 0.026, 0.0, z + 0.98, M.metal, 0.3)
            else:
                box(a0, bo, z + 0.1, a1, bo + 0.01, z + 0.95, M.metal, 0.3)
            box(a0, bo - 0.01, z + 0.93, a1, bo + 0.035, z + 0.98, M.metal, 0.3)

        for k in range(1, floors):
            z = k * fh
            if balc == 'run':
                v, f = prim_chamfer_box(s0 + 0.3, -0.75, z - 0.16, s1 - 0.3, 0.0, z + 0.02, 0.02)
                mb.add(v, f, M.concrete, matrix=m, rand=rng.random())
                railing(s0 + 0.32, s1 - 0.32, -0.72, z + 0.02, True)
                for i in range(n + 1):
                    xx = min(s1 - 0.45, max(s0 + 0.45, s0 + bay * i))
                    box(xx - 0.07, -0.55, z - 0.48, xx + 0.07, 0.0, z - 0.16, M.concrete)
            else:
                box(s0, -0.06, z - 0.1, s1, 0.0, z + 0.06, mat)
        # openings: fillings, sills, lintels, balconettes
        for (kind, k, sc, w, z0, z1) in fills:
            r = rng.random()
            if kind == 'shop':
                if r < 0.85:
                    zr = z0 + (z1 - z0) * (rng.uniform(0.0, 0.65) if r < 0.55 else 0.0)
                    box(sc - w / 2, 0.14, zr, sc + w / 2, 0.18, z1, M.rust)
                box(sc - w / 2 - 0.05, -0.12, z1, sc + w / 2 + 0.05, 0.05, z1 + 0.32, M.metal)
                continue
            if kind == 'door':
                box(sc - w / 2, 0.16, z0, sc + w / 2, 0.22, z1, rng.choice((M.wood_brown, M.wood_paint)))
                box(sc - w / 2 - 0.12, -0.05, z1, sc + w / 2 + 0.12, 0.0, z1 + 0.2, mat)
                continue
            if r < 0.45:
                box(sc - w / 2, 0.12, z0, sc + w / 2, 0.17, z1, shutter)
            elif r < 0.7:
                box(sc - w / 2, 0.12, z0, sc, 0.17, z1, shutter)
            box(sc - w / 2 - 0.12, -0.05, z1, sc + w / 2 + 0.12, 0.0, z1 + 0.2, mat)
            if k == 0:
                box(sc - w / 2 - 0.08, -0.06, z0 - 0.07, sc + w / 2 + 0.08, 0.02, z0, M.concrete)
                if rail_q > 0:
                    for xx in np.arange(sc - w / 2 + 0.1, sc + w / 2 - 0.05, 0.13):
                        box(xx - 0.008, 0.04, z0, xx + 0.008, 0.056, z1, M.metal, 0.3)
            elif balc == 'single':
                v, f = prim_chamfer_box(sc - w / 2 - 0.3, -0.55, k * fh - 0.16, sc + w / 2 + 0.3, 0.0, k * fh + 0.04,
                                        0.02)
                mb.add(v, f, M.concrete, matrix=m, rand=rng.random())
                railing(sc - w / 2 - 0.28, sc + w / 2 + 0.28, -0.52, k * fh + 0.04, True)
            elif balc == 'none':
                box(sc - w / 2 - 0.08, -0.06, z0 - 0.07, sc + w / 2 + 0.08, 0.02, z0, M.concrete)
        # socle between the ground-floor openings
        gh = sorted((h[0], h[1]) for h, fl in zip(holes, fills) if fl[1] == 0 and fl[4] <= 0.01)
        a = s0
        for (h0, h1) in gh + [(s1, s1)]:
            if h0 - a > 0.05:
                box(a, -0.035, 0.0, h0, 0.0, 0.7, M.masonry)
            a = h1
        # cornice, coping
        v, f = prim_chamfer_box(s0, -0.38, height - 1.15, s1, 0.3, height - 0.85, 0.03)
        mb.add(v, f, M.concrete, matrix=m, rand=rng.random())
        box(s0, -0.05, height - 0.04, s1, 0.32, height + 0.04, M.concrete)
        # patches of fallen render showing brick, kept clear of the openings
        for _ in range(int(rng.random() * 4 * (0.3 + ctx.dmg))):
            for _try in range(8):
                rx, rz = rng.uniform(0.35, 1.3), rng.uniform(0.3, 0.9)
                cx, cz = rng.uniform(s0 + rx + 0.3, max(s0 + rx + 0.31, s1 - rx - 0.3)), rng.uniform(rz + 0.8, height - 1.4 - rz)
                if any(cx + rx + 0.1 > h[0] and cx - rx - 0.1 < h[1] and cz + rz + 0.25 > h[2] and cz - rz - 0.25 < h[3]
                       for h in holes):
                    continue
                poly = [(cx + math.cos(t) * rx * rng.uniform(0.6, 1.0), cz + math.sin(t) * rz * rng.uniform(0.6, 1.0))
                        for t in np.linspace(0, 2 * math.pi, 11)[:-1]]
                v, f = prim_prism(poly, 0.008, 0.0)
                mb.add([(x, -t - 0.001, y) for (x, y, t) in v], f, M.brick_red, matrix=m, rand=rng.random())
                break
        # rooftop water tank on legs
        if rng.random() < 0.55:
            tx = rng.uniform(s0 + 1.0, max(s0 + 1.01, s1 - 1.0))
            ty = rng.uniform(1.6, max(1.61, depth - 1.6))
            tv, tf = prim_lathe([(0.0, 0.0), (0.55, 0.0), (0.58, 0.08), (0.55, 1.05), (0.3, 1.18), (0.0, 1.2)], 10)
            mb.add(tv, tf, M.fibre, matrix=m @ mat_trs((tx, ty, height - 0.9 + 0.6)), rand=rng.random())
            box(tx - 0.5, ty - 0.5, height - 0.9 + 0.25, tx + 0.5, ty + 0.5, height - 0.9 + 0.6, M.rust)

    def distant_lot(self, mb, m, s0, s1, depth, height, rng):
        """Far building: one box whose material draws the window grid, a cornice and an
        occasional rooftop tank or stair hut."""
        v, f = prim_box(s0, 0.0, 0.0, s1, depth, height)
        mb.add(v, f, M.distant, matrix=m, rand=rng.random())
        v, f = prim_box(s0, -0.3, height - 1.0, s1, 0.0, height - 0.75)
        mb.add(v, f, M.concrete, matrix=m, rand=rng.random())
        r = rng.random()
        if r < 0.35:
            tx = rng.uniform(s0 + 1.0, max(s0 + 1.01, s1 - 1.0))
            tv, tf = prim_lathe([(0.0, 0.0), (0.55, 0.0), (0.55, 1.1), (0.0, 1.2)], 8)
            mb.add(tv, tf, M.fibre, matrix=m @ mat_trs((tx, depth * 0.5, height + 0.3)), rand=rng.random())
        elif r < 0.6:
            tx = rng.uniform(s0 + 1.5, max(s0 + 1.51, s1 - 1.5))
            v, f = prim_box(tx - 1.2, depth * 0.4, height, tx + 1.2, depth * 0.4 + 2.4, height + 2.5)
            mb.add(v, f, M.distant, matrix=m, rand=rng.random())

    def neighbours(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        rng = ctx.rng("neighbours")
        sw = p.sidewalk_width
        B, P = self.block_layout()
        dep = 11.0
        near = MeshBuilder("NearBlocks")
        far = MeshBuilder("DistantBlocks")
        walks = MeshBuilder("BlockSidewalks")
        pal = [M.neighbor_teal, M.neighbor_cream, M.neighbor_pink, M.neighbor_ochre, M.neighbor_blue, M.neighbor_lime]
        # the two direct neighbours of the corner building
        self.lot_facade(near, facade_matrix(L, 'B'), L.D, L.D + 11.0, 9.0, L.H - 0.8, 3, M.neighbor_teal, rng)
        self.lot_facade(near, facade_matrix(L, 'A'), L.W, L.W + 12.0, max(10.0, L.D), L.H + 2.6, 4, M.neighbor_cream,
                        rng)
        # which block sides face the camera views and get real facades
        detailed = {(0, -1): ('N',), (-1, 0): ('E',), (-1, -1): ('N', 'E'), (0, 0): ('S', 'W')}
        R = 3 if ctx.q['shader'] >= 1 else 2
        for i in range(-R, R + 1):
            for j in range(-R, R + 1):
                x0, y0 = i * P, j * P
                x1, y1 = x0 + B, y0 + B
                brng = ctx.rng("block%d_%d" % (i, j))
                own = (i, j) == (0, 0)
                for side in ('S', 'N', 'W', 'E'):
                    m, a0, a1 = self.side_frame(side, x0, y0, x1, y1, dep)
                    if own:
                        # keep clear of the building and its two neighbours
                        if side == 'S':
                            a0 = L.W + 12.0
                        elif side == 'W':
                            a1 = -(L.D + 11.0)
                        elif side == 'E':
                            a0 = max(a0, max(10.0, L.D) + 0.5)
                    if a1 - a0 < 3.0:
                        continue
                    det = side in detailed.get((i, j), ())
                    for (s0, s1) in self.lots(brng, a0, a1, 6.5 if det else 7.0, 12.0 if det else 16.0):
                        floors = brng.choice((2, 3, 3, 3, 4, 4, 5))
                        if det:
                            # facades facing the corner stay low enough not to shade it at noon
                            floors = min(floors, 4 if (i, j) == (0, 0) else 3)
                            h = floors * brng.uniform(3.6, 4.1) + 0.9
                            self.lot_facade(near, m, s0, s1, dep, h, floors, brng.choice(pal), brng)
                        else:
                            self.distant_lot(far, m, s0, s1, dep, floors * 3.4 + brng.uniform(0.6, 1.2), brng)
                # courtyard fill (low sheds and back buildings), never behind our corner building
                if not own:
                    v, f = prim_box(x0 + dep, y0 + dep, 0.0, x1 - dep, y1 - dep, brng.uniform(3.4, 7.0))
                    far.add(v, f, M.distant, rand=brng.random())
                # sidewalk slab and curb ring (block 0,0 has its own detailed corner sidewalk)
                if own:
                    rects = [(x1, 0.0, x1 + sw - 0.16, y1 + sw - 0.16), (0.0, y1, x1, y1 + sw - 0.16)]
                    curbs = [(x1 + sw - 0.16, 0.0, x1 + sw, y1 + sw), (0.0, y1 + sw - 0.16, x1 + sw - 0.16, y1 + sw)]
                else:
                    rects = [(x0 - sw + 0.16, y0 - sw + 0.16, x1 + sw - 0.16, y1 + sw - 0.16)]
                    e0, e1 = (x0 - sw, y0 - sw), (x1 + sw, y1 + sw)
                    c = 0.16
                    curbs = [(e0[0], e0[1], e1[0], e0[1] + c), (e0[0], e1[1] - c, e1[0], e1[1]),
                             (e0[0], e0[1] + c, e0[0] + c, e1[1] - c), (e1[0] - c, e0[1] + c, e1[0], e1[1] - c)]
                for (a, b, c_, d) in rects:
                    v, f = prim_box(a, b, -0.33, c_, d, -0.012)
                    walks.add(v, f, M.sidewalk, rand=brng.random())
                for (a, b, c_, d) in curbs:
                    v, f = prim_box(a, b, -0.33, c_, d, 0.0)
                    walks.add(v, f, M.limestone, rand=brng.random())
        ctx.add_mesh("Env_Neighbours_StreetFacades", near, "ENVIRONMENTAL_PROPS", bevel=0.01)
        ctx.add_mesh("Env_CityBlocks_Distant", far, "ENVIRONMENTAL_PROPS")
        ctx.add_mesh("Env_CityBlocks_Sidewalks", walks, "ENVIRONMENTAL_PROPS")


# ---------------------------------------------------------------- vintage car

def superellipse_section(hw, zc, hz, n, m, half=False):
    pts = []
    rng_ = range(m // 2 + 1) if half else range(m)
    for i in rng_:
        a = (math.pi if half else 2 * math.pi) * i / (m // 2 if half else m)
        c, s = math.cos(a), math.sin(a)
        y = hw * math.copysign(abs(c) ** (2.0 / n), c)
        z = zc + hz * math.copysign(abs(s) ** (2.0 / n), s)
        pts.append((y, z))
    return pts


def build_vintage_car(ctx, L):
    """A generic 1950s American two-tone sedan, built from lofted superellipse sections.
    It is a separate asset in its own collection with its own HV_Car_* materials."""
    p = ctx.p
    seg = ctx.q['car_seg']
    rng = ctx.rng("car")
    mb = MeshBuilder("Car")
    half_w = 0.99
    wheel_r = 0.37
    axles = (1.45, -1.55)

    def hw(x):
        return half_w - 0.11 * smoothstep(1.9, 2.62, x) - 0.07 * smoothstep(-1.9, -2.62, x)

    def ztop(x):
        if x > 0.95:
            return 1.0 - 0.13 * smoothstep(0.95, 2.62, x)
        if x < -1.25:
            return 1.0 - 0.04 * smoothstep(-1.25, -2.62, x)
        return 1.0

    def zbot(x):
        z = 0.30 + 0.04 * smoothstep(2.2, 2.62, x) + 0.05 * smoothstep(-2.3, -2.62, x)
        for i, xa in enumerate(axles):
            ra = 0.47 if i == 0 else 0.45
            dx = x - xa
            if abs(dx) < ra:
                arch = wheel_r + math.sqrt(ra * ra - dx * dx)
                if i == 1:
                    arch = min(arch, 0.58)          # fender skirt over the rear wheel
                z = max(z, arch)
        return z
    nst = max(24, seg * 2)
    xs = [-2.62 + 5.24 * i / nst for i in range(nst + 1)]
    m = max(12, seg)
    profiles = []
    for x in xs:
        zb, zt = zbot(x), ztop(x)
        sec = superellipse_section(hw(x), (zb + zt) / 2, (zt - zb) / 2, 3.6, m)
        profiles.append(sec)
    verts = []
    for x, sec in zip(xs, profiles):
        for (y, z) in sec:
            verts.append((x, y, z))
    faces = []
    mats = []
    for i in range(len(xs) - 1):
        for k in range(m):
            k1 = (k + 1) % m
            faces.append((i * m + k, i * m + k1, (i + 1) * m + k1, (i + 1) * m + k))
            mats.append(M.car_paint)
    # sections are counter-clockwise seen from +X, so the loft winding is outward by
    # construction; the rear cap faces -X, the front cap +X
    faces.append(tuple(reversed(range(m))))
    faces.append(tuple(range(len(xs) * m - m, len(xs) * m)))
    mats += [M.car_paint, M.car_paint]
    mb.add(verts, faces, mats, smooth=True, rand=0.5)
    # greenhouse / cabin
    cx0, cx1 = -1.28, 0.98

    def ctop(x):
        if x > 0.35:
            return 1.0 + 0.52 * (1 - smoothstep(0.35, 0.98, x))
        if x < -0.75:
            return 1.0 + 0.52 * (1 - smoothstep(-0.75, -1.28, x))
        return 1.52 + 0.015 * math.cos(x * 2.0)
    ncs = max(16, seg)
    cxs = [cx0 + (cx1 - cx0) * i / ncs for i in range(ncs + 1)]
    mh = max(8, seg // 2)
    cverts = []
    for x in cxs:
        zt = max(1.01, ctop(x))
        sec = superellipse_section(0.86, 0.985, zt - 0.985, 4.0, mh * 2, half=True)
        for (y, z) in sec:
            cverts.append((x, y * (1.0 - 0.14 * (z - 0.985) / 0.55), z))
    cfaces = []
    cmats = []
    rowl = mh + 1
    for i in range(len(cxs) - 1):
        for k in range(mh):
            a = i * rowl + k
            cfaces.append((a, a + 1, a + 1 + rowl, a + rowl))
            xc = 0.5 * (cxs[i] + cxs[i + 1])
            zc = 0.5 * (cverts[a][2] + cverts[a + 1][2])
            yc = 0.5 * (cverts[a][1] + cverts[a + 1][1])
            zt = ctop(xc)
            pillar = (-0.26 < xc < -0.14) or (abs(yc) > 0.62 and (xc > 0.42 or xc < -0.82))
            if 1.05 < zc < zt - 0.06 and not pillar:
                cmats.append(M.car_glass)
            else:
                cmats.append(M.car_white)
    mb.add(cverts, cfaces, cmats, smooth=True, rand=0.5)
    # interior (dark seats and dash visible through the glass)
    v, f = prim_box(-1.15, -0.78, 0.6, 0.85, 0.78, 1.0)
    mb.add(v, f, M.car_interior, rand=0.5)
    for xx in (-0.85, 0.0):
        v, f = prim_chamfer_box(xx - 0.12, -0.75, 1.0, xx + 0.05, 0.75, 1.32, 0.04)
        mb.add(v, f, M.car_interior, rand=0.5)
    rv, rf, _ = prim_sweep([(-0.012, -0.012), (0.012, -0.012), (0.012, 0.012), (-0.012, 0.012)],
                           [(0.18 * math.cos(a), 0.0, 0.18 * math.sin(a)) for a in [2 * math.pi * i / 16 for i in range(16)]],
                           closed=True, up=(0, 1, 0))
    mb.add(rv, rf, M.car_interior, rand=0.5, matrix=mat_trs((0.55, -0.38, 1.15), rot_y=math.radians(-30)))
    # wheels: tyre with whitewall, chrome hubcap
    wseg = max(12, seg)
    tyre = [(0.22, -0.10), (0.31, -0.105), (0.35, -0.09), (0.37, -0.05), (0.37, 0.05), (0.35, 0.09), (0.31, 0.105),
            (0.22, 0.10), (0.22, -0.10)]
    tmats = [M.car_rubber, M.car_white, M.car_rubber, M.car_rubber, M.car_rubber, M.car_white, M.car_rubber, M.car_rubber]
    tv, tf = prim_lathe(tyre, wseg, cap_bottom=False, cap_top=False)
    tm = []
    for i in range(len(tyre) - 1):
        tm += [tmats[i]] * wseg
    hv, hf = prim_lathe([(0.0, 0.16), (0.12, 0.15), (0.19, 0.125), (0.22, 0.10), (0.22, 0.09), (0.0, 0.09)], wseg)
    for xa in axles:
        for side in (-1, 1):
            mm = mat_trs((xa, side * (half_w - 0.16), wheel_r), rot_x=-side * math.pi / 2)
            mb.add(tv, tf, tm, smooth=True, rand=0.5, matrix=mm)
            mb.add(hv, hf, M.car_chrome, smooth=True, rand=0.5, matrix=mm)
    # bumpers (chrome sweeps around the ends) with bullet guards
    bprof = [(-0.05, -0.07), (0.03, -0.07), (0.06, -0.03), (0.065, 0.02), (0.04, 0.06), (-0.05, 0.065)]
    for sgn in (1, -1):
        xe = 2.62 * sgn
        path = [(xe - sgn * 0.22, sgn * 1.0, 0.42), (xe + sgn * 0.03, sgn * 0.75, 0.42), (xe + sgn * 0.09, 0.0, 0.42),
                (xe + sgn * 0.03, -sgn * 0.75, 0.42), (xe - sgn * 0.22, -sgn * 1.0, 0.42)]
        v, f, _ = prim_sweep(bprof, resample(path, 0.15))
        mb.add(v, f, M.car_chrome, smooth=True, rand=0.5)
        if sgn > 0:
            for yy in (-0.42, 0.42):
                cv, cf = prim_lathe([(0.0, 0.0), (0.05, 0.0), (0.045, 0.08), (0.02, 0.13), (0.0, 0.14)], 10)
                mb.add(cv, cf, M.car_chrome, smooth=True, rand=0.5, matrix=mat_trs((xe + 0.08, yy, 0.47), rot_y=math.pi / 2))
    # grille
    for k in range(4):
        zz = 0.52 + 0.06 * k
        v, f = prim_box(2.55, -0.62, zz - 0.012, 2.63, 0.62, zz + 0.012)
        mb.add(v, f, M.car_chrome, rand=0.5)
    for k in range(13):
        yy = -0.6 + 1.2 * k / 12
        v, f = prim_box(2.56, yy - 0.01, 0.5, 2.62, yy + 0.01, 0.72)
        mb.add(v, f, M.car_chrome, rand=0.5)
    # head lamps and tail lamps
    for yy in (-0.74, 0.74):
        lv, lf = prim_lathe([(0.0, 0.03), (0.09, 0.025), (0.11, 0.0), (0.0, 0.0)], 16)
        mb.add(lv, lf, M.car_light, smooth=True, rand=0.5, matrix=mat_trs((2.58, yy, 0.8), rot_y=math.pi / 2))
        rv, rf, _ = prim_sweep([(-0.012, -0.012), (0.012, -0.012), (0.012, 0.012), (-0.012, 0.012)],
                               [(0.0, 0.12 * math.cos(a), 0.12 * math.sin(a)) for a in [2 * math.pi * i / 16 for i in range(16)]],
                               closed=True, up=(1, 0, 0))
        mb.add(rv, rf, M.car_chrome, smooth=True, rand=0.5, matrix=mat_trs((2.58, yy, 0.8)))
        tv2, tf2 = prim_box(-2.66, yy - 0.08, 0.74, -2.6, yy + 0.08, 0.98)
        mb.add(tv2, tf2, M.car_red, rand=0.5)
    # side chrome spear following a 1950s sweep line, door handles, mirror
    for side in (-1, 1):
        y = side * (half_w + 0.004)
        spear = [(2.3, y, 0.82), (1.2, y, 0.78), (0.1, y, 0.64), (-0.6, y, 0.62), (-1.6, y, 0.7), (-2.35, y, 0.72)]
        v, f, _ = prim_sweep([(-0.008, -0.012), (0.004, -0.012), (0.008, 0.0), (0.004, 0.012), (-0.008, 0.012)],
                             resample(spear, 0.2), up=(0, 0, 1))
        mb.add(v, f, M.car_chrome, smooth=True, rand=0.5)
        for xx in (0.45, -0.65):
            v, f = prim_chamfer_box(xx - 0.09, y - side * 0.004, 0.9, xx + 0.09, y + side * 0.025, 0.93, 0.006)
            mb.add(v, f, M.car_chrome, rand=0.5)
    mv, mf = prim_lathe([(0.0, 0.0), (0.05, 0.0), (0.06, 0.04), (0.0, 0.05)], 10)
    mb.add(mv, mf, M.car_chrome, smooth=True, rand=0.5, matrix=mat_trs((0.95, -0.95, 1.02), rot_x=math.pi / 2))
    v, f = prim_cylinder_between((0.95, -0.9, 1.0), (0.95, -0.95, 1.02), 0.008, 6)
    mb.add(v, f, M.car_chrome, rand=0.5)
    # hood ornament, plates
    v, f = prim_beam_between((2.1, 0.0, 0.9), (2.42, 0.0, 0.94), 0.03, 0.05)
    mb.add(v, f, M.car_chrome, rand=0.5)
    for sgn in (1, -1):
        v, f = prim_box(2.62 * sgn + sgn * 0.08, -0.17, 0.25, 2.62 * sgn + sgn * 0.09, 0.17, 0.4)
        mb.add(v, f, M.sign, rand=0.5)
    sw = p.sidewalk_width
    x = min(L.W * 0.72, L.W - 3.0)
    m = mat_trs((x, -sw - 1.12, -0.15 if p.use_props else 0.0), rot_z=math.radians(rng.uniform(-1.5, 1.5)))
    me = ctx.shared_mesh("Mesh_VintageSedan", mb)
    obj = bpy.data.objects.new("Prop_VintageSedan_1950s", me)
    ctx._finish(obj, "CAR", m)
    ctx.decorate(obj, 0.0, False)
    sub = obj.modifiers.new("HV_Smooth", 'SUBSURF') if ctx.q['car_seg'] >= 24 else None
    if sub is not None:
        sub.levels = 1
        sub.render_levels = 1
    return obj


# ============================================================================
#  SECTION 13 - CAMERA AND LIGHTING GENERATORS
# ============================================================================

def look_at_rot(loc, target):
    d = Vector(target) - Vector(loc)
    return d.to_track_quat('-Z', 'Y').to_euler()


class CameraGenerator:
    def __init__(self, ctx, L):
        self.ctx, self.L = ctx, L

    def build(self):
        ctx, L = self.ctx, self.L
        sw = ctx.p.sidewalk_width
        specs = [
            # cameras stand in the streets (the opposite facades are 2 sidewalks + road away)
            ("CAM_Hero_FrontThreeQuarter", (-6.0, -12.5, 1.6), (L.W * 0.18, 2.0, 1.6), 19.0, 0.24, 0.0),
            ("CAM_Side_ThreeQuarter", (-12.0, L.D + 3.5, 1.7), (0.0, L.D * 0.35, 1.7), 18.0, 0.24, 0.0),
            ("CAM_Front_Architectural", (L.W * 0.5, -sw * 1.5 - 9.0, 1.7), (L.W * 0.5, 0.0, 1.7), 16.0, 0.24, 0.0),
            ("CAM_Rooftop_Elevated", (-10.0, -11.0, L.H + 13.0), (L.W * 0.35, L.D * 0.45, L.H), 24.0, 0.0, 0.0),
            ("CAM_Street_Level", (L.W * 0.45, -sw - 0.6, 1.3), (-1.0, 0.5, 5.5), 18.0, 0.0, 0.0),
            ("CAM_Detail_CornerBalcony", (-4.2, -5.2, L.zb_top + 1.1), (1.2, 1.0, L.zb_top - 0.2), 30.0, 0.0, 0.0),
        ]
        cams = []
        for name, loc, tgt, lens, shift, _ in specs:
            cd = bpy.data.cameras.new(name)
            cd.lens = lens
            cd.shift_y = shift
            cd.clip_start = 0.05
            cd.clip_end = 2500.0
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


class LightingGenerator:
    def __init__(self, ctx, L):
        self.ctx, self.L = ctx, L

    def build(self):
        ctx, L, p = self.ctx, self.L, self.ctx.p
        ld = bpy.data.lights.new("HV_Sun", 'SUN')
        ld.energy = 5.4
        ld.angle = math.radians(1.0)
        ld.color = (1.0, 0.88, 0.74)
        ld[TAG] = 1
        sun = bpy.data.objects.new("HV_Sun", ld)
        ctx._finish(sun, "LIGHTING_AND_CAMERAS", None)
        d = Vector((0.30, 0.62, -0.80)).normalized()   # high tropical sun: A lit, B grazing
        sun.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sun.location = (L.W * 0.5, -8.0, L.H + 10.0)
        elev = math.asin(-d.z)
        azim = math.atan2(-d.y, -d.x)
        prev = ctx.scene.world
        world = bpy.data.worlds.get("HV_World") or bpy.data.worlds.new("HV_World")
        world[TAG] = 1
        if prev is not None and prev != world:
            world["hv_prev_world"] = prev.name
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
            sky.sun_elevation = elev
            sky.sun_rotation = azim + math.pi / 2
            sky.air_density = 1.2
            sky.dust_density = 2.0
        except Exception:
            pass
        bg.inputs['Strength'].default_value = 0.11 if ok else 0.5
        nt.links.new(sky.outputs[0], bg.inputs['Color'])
        nt.links.new(bg.outputs[0], out.inputs['Surface'])
        if p.use_atmosphere:
            vol = nt.nodes.new("ShaderNodeVolumePrincipled")
            vol.inputs['Density'].default_value = 0.0022
            vol.inputs['Color'].default_value = (0.86, 0.89, 0.95, 1.0)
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
#  SECTION 14 - MATERIAL GENERATOR (procedural shader-node library, no images)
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
        nd.clamp_factor = True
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

    def attr(self, name):
        nd = self.new("ShaderNodeAttribute")
        nd.attribute_name = name
        return nd.outputs['Fac']

    def ao(self, distance, samples=8):
        nd = self.new("ShaderNodeAmbientOcclusion")
        nd.samples = samples
        nd.inputs['Distance'].default_value = distance
        return nd.outputs['AO']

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

    def bump(self, height, strength, distance=0.02, normal=None):
        nd = self.new("ShaderNodeBump")
        self.put(nd.inputs['Strength'], strength)
        self.put(nd.inputs['Distance'], distance)
        self.put(nd.inputs['Height'], height)
        if normal is not None:
            self.put(nd.inputs['Normal'], normal)
        return nd.outputs['Normal']

    def hsv(self, col, sat=1.0, val=1.0, hue=0.5):
        hs = self.new("ShaderNodeHueSaturation")
        self.put(hs.inputs['Hue'], hue)
        self.put(hs.inputs['Saturation'], sat)
        self.put(hs.inputs['Value'], val)
        self.put(hs.inputs['Fac'], 1.0)
        self.put(hs.inputs['Color'], col)
        return hs.outputs['Color']

    def principled(self, color, rough, normal=None, metallic=0.0, spec=0.35, extra=None, out=True):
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
        if out:
            o = self.new("ShaderNodeOutputMaterial")
            self.nt.links.new(bs.outputs[0], o.inputs['Surface'])
        return bs


def mat_coords(nb, ctx):
    C = SimpleNamespace()
    tc = nb.new("ShaderNodeTexCoord")
    oi = nb.new("ShaderNodeObjectInfo")
    off = nb.vec('MULTIPLY', oi.outputs['Random'], (37.1, 91.7, 13.3))
    C.co = nb.vec('ADD', tc.outputs['Object'], off)
    C.obj_rand = oi.outputs['Random']
    C.uv = tc.outputs['UV']
    geo = nb.new("ShaderNodeNewGeometry")
    P = nb.sep(geo.outputs['Position'])
    C.z = nb.math('SUBTRACT', P[2], ctx.origin_z)
    N = nb.sep(geo.outputs['Normal'])
    C.nz = N[2]
    C.rand = nb.attr("hv_rand")
    return C


def under_ledge(nb, ctx, C, length):
    """0..1 mask, 1 right below the nearest ledge above the shading point, fading over
    'length' metres: water runs off every projecting element and stains below it."""
    best = None
    for zl in ctx.ledges:
        d = nb.math('SUBTRACT', zl, C.z)
        neg = nb.math('LESS_THAN', d, 0.0)
        d = nb.math('MULTIPLY_ADD', neg, 99.0, d)
        best = d if best is None else nb.math('MINIMUM', best, d)
    return nb.maprange(best, 0.0, length, 1.0, 0.0)


# ---------------------------------------------------------------- plaster

def build_plaster(mat, ctx, S):
    """Aged lime/cement render.  Reads the skin's per-vertex weathering masks
    (hv_streak, hv_damp, hv_dirt, hv_edge) and adds procedural fallbacks so the same
    material also ages convincingly on mouldings and walls without masks."""
    p = ctx.p
    lvl = ctx.q['shader']
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    var = ctx.var
    n1 = nb.noise(co, S.get('mottle', 1.4), 6, 0.62)
    col = nb.mix(nb.maprange(n1, 0.5 - 0.22 * (0.3 + var), 0.5 + 0.22 * (0.3 + var)), S['c1'], S['c2'])
    # repainted / sun-bleached broad patches and per-object shift
    n2 = nb.noise(co, 0.32, 3, 0.5)
    col = nb.mix(nb.math('MULTIPLY', nb.maprange(n2, 0.45, 0.75), 0.55 * var), col, S.get('c_fade', (0.62, 0.58, 0.50)))
    ov = nb.math('MULTIPLY_ADD', nb.math('SUBTRACT', C.obj_rand, 0.5), 0.16 * var, 1.0)
    col = nb.mix(1.0, col, ov, 'MULTIPLY')
    # run-off streaks: skin mask (if present) + generic under-ledge mask
    stn = nb.maprange(nb.noise(nb.vec('MULTIPLY', co, (5.5, 5.5, 0.3)), 1.7, 8, 0.62), 0.40, 0.74)
    m_st = nb.math('MAXIMUM', nb.attr("hv_streak"), nb.math('MULTIPLY', under_ledge(nb, ctx, C, 2.2), S.get('ledge', 0.5)))
    st = nb.math('MULTIPLY', nb.math('MULTIPLY', m_st, nb.math('MULTIPLY_ADD', stn, 0.9, 0.3)),
                 S.get('streak', 1.0) * ctx.water * 1.25, clamp=True)
    col = nb.mix(st, col, nb.mix(1.0, col, S.get('c_streak', (0.52, 0.47, 0.40)), 'MULTIPLY'))
    # damp: rising from the ground and under the balcony
    dn = nb.noise(co, 2.2, 4, 0.6)
    rising = nb.maprange(nb.math('MULTIPLY_ADD', dn, 0.5, C.z), 1.35, 0.35)
    m_dp = nb.math('MAXIMUM', nb.attr("hv_damp"), nb.math('MULTIPLY', rising, 0.7))
    dp = nb.math('MULTIPLY', nb.math('MULTIPLY', m_dp, nb.maprange(dn, 0.3, 0.6, 0.55, 1.0)),
                 S.get('damp', 1.0) * ctx.water, clamp=True)
    col = nb.mix(dp, col, nb.mix(1.0, col, (0.50, 0.52, 0.45), 'MULTIPLY'))
    # tide-mark halo around plaster losses (salts and dirt at the broken edge)
    edge = nb.math('MULTIPLY', nb.attr("hv_edge"), 0.75 * (0.3 + ctx.dmg))
    col = nb.mix(edge, col, nb.mix(1.0, col, (0.62, 0.50, 0.36), 'MULTIPLY'))
    # dirt around openings / corners / ground + cavities
    dd = nb.math('MULTIPLY', nb.attr("hv_dirt"), nb.maprange(nb.noise(co, 3.5, 4, 0.6), 0.3, 0.7, 0.5, 1.0))
    dirt = nb.math('MULTIPLY', dd, 0.75 * ctx.dirt)
    if lvl >= 1:
        cav = nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, nb.ao(0.32, 8 if lvl >= 2 else 4)), 0.9 * (0.4 + ctx.dirt))
        dirt = nb.math('MAXIMUM', dirt, cav)
    up = nb.math('MULTIPLY', nb.maprange(C.nz, 0.55, 0.95), 0.6 * ctx.dirt)
    col = nb.mix(nb.math('MAXIMUM', dirt, 0.0, clamp=True), col, nb.mix(1.0, col, (0.42, 0.38, 0.33), 'MULTIPLY'))
    col = nb.mix(up, col, (0.30, 0.27, 0.22))
    # cracks and pitting
    crack = None
    if lvl >= 1 and ctx.surf > 0:
        dco = nb.vec('ADD', co, nb.vec('MULTIPLY', nb.noise(co, 2.6, 4, 0.5, out='Color'), 0.22))
        dist = nb.voronoi_edge(dco, S.get('crack_scale', 1.3))
        cl = nb.maprange(dist, 0.0, 0.004, 1.0, 0.0)
        cmask = nb.maprange(nb.noise(co, 0.55, 2, 0.5), 0.70 - 0.16 * ctx.surf, 0.78 - 0.14 * ctx.surf)
        crack = nb.math('MULTIPLY', cl, cmask)
        col = nb.mix(nb.math('MULTIPLY', crack, 0.8), col, (0.12, 0.10, 0.08))
    pit = nb.maprange(nb.noise(co, 31.0, 2, 0.4), 0.70 - 0.05 * ctx.surf, 0.74 - 0.05 * ctx.surf)
    col = nb.mix(nb.math('MULTIPLY', pit, 0.5 * ctx.surf), col, (0.22, 0.19, 0.15))
    rough = nb.math('MULTIPLY_ADD', n1, 0.10, S.get('rough', 0.88) - 0.05)
    rough = nb.math('SUBTRACT', rough, nb.math('MULTIPLY', st, 0.10))
    normal = None
    if lvl >= 1:
        fine = nb.noise(co, S.get('bump_scale', 26.0), 8, 0.7)
        h = nb.math('MULTIPLY_ADD', n1, 0.7, fine)
        h = nb.math('MULTIPLY_ADD', nb.noise(co, 4.0, 3, 0.5), 0.6 * ctx.irr, h)
        h = nb.math('SUBTRACT', h, nb.math('MULTIPLY', pit, 1.2))
        if crack is not None:
            h = nb.math('SUBTRACT', h, nb.math('MULTIPLY', crack, 1.6))
        normal = nb.bump(h, S.get('bump', 0.28) * (1.0 if lvl >= 2 else 0.6), 0.02)
    col = nb.hsv(col, S.get('sat', 1.2))
    nb.principled(col, rough, normal, spec=0.3)


# ---------------------------------------------------------------- brick

def build_brick(mat, ctx, S):
    """Exposed brick masonry with mortar recess, per-brick colour, remains of the scratch
    coat (less where Brick Exposure is high), soot, damp and efflorescence."""
    lvl = ctx.q['shader']
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    br = nb.new("ShaderNodeTexBrick")
    nb.put(br.inputs['Vector'], C.uv)
    nb.put(br.inputs['Color1'], S['c1'])
    nb.put(br.inputs['Color2'], S['c2'])
    nb.put(br.inputs['Mortar'], S.get('mortar', (0.33, 0.31, 0.27)))
    nb.put(br.inputs['Scale'], 1.0)
    nb.put(br.inputs['Mortar Size'], 0.011)
    nb.put(br.inputs['Mortar Smooth'], 0.25)
    nb.put(br.inputs['Bias'], -0.1)
    nb.put(br.inputs['Brick Width'], 0.245)
    nb.put(br.inputs['Row Height'], 0.074)
    try:
        br.offset = 0.5
        br.squash = 1.0
    except Exception:
        pass
    fac = br.outputs['Fac']
    col = br.outputs['Color']
    burnt = nb.maprange(nb.noise(nb.vec('MULTIPLY', co, (14.0, 14.0, 40.0)), 1.0, 2, 0.5), 0.55, 0.75)
    col = nb.mix(nb.math('MULTIPLY', burnt, 0.5), col, S.get('c_burnt', (0.16, 0.06, 0.04)))
    col = nb.mix(nb.maprange(nb.noise(co, 7.0, 4, 0.6), 0.3, 0.7), col, nb.mix(1.0, col, (0.75, 0.70, 0.65), 'MULTIPLY'))
    # remains of the grey scratch coat / mortar smears on the bricks
    resid = nb.maprange(nb.noise(co, 2.6, 6, 0.65), 0.66 - 0.28 * (1.0 - ctx.brick), 0.70 - 0.28 * (1.0 - ctx.brick))
    col = nb.mix(resid, col, (0.42, 0.40, 0.35))
    # efflorescence (white salts) low on the wall and soot / damp
    salt = nb.math('MULTIPLY', nb.maprange(C.z, 1.6, 0.3), nb.maprange(nb.noise(co, 3.0, 5, 0.6), 0.55, 0.75))
    col = nb.mix(nb.math('MULTIPLY', salt, 0.5 * ctx.water), col, (0.55, 0.52, 0.47))
    damp = nb.math('MULTIPLY', nb.maprange(nb.math('MULTIPLY_ADD', nb.noise(co, 2.0, 3, 0.5), 0.5, C.z), 1.2, 0.2),
                   0.6 * ctx.water)
    col = nb.mix(damp, col, nb.mix(1.0, col, (0.55, 0.55, 0.5), 'MULTIPLY'))
    st = nb.math('MULTIPLY', under_ledge(nb, ctx, C, 1.6),
                 nb.maprange(nb.noise(nb.vec('MULTIPLY', co, (6, 6, 0.4)), 1.6, 6, 0.6), 0.45, 0.7))
    col = nb.mix(nb.math('MULTIPLY', st, 0.7 * ctx.water), col, nb.mix(1.0, col, (0.55, 0.5, 0.45), 'MULTIPLY'))
    if lvl >= 1:
        cav = nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, nb.ao(0.2, 6)), 1.1 * (0.4 + ctx.dirt))
        col = nb.mix(cav, col, nb.mix(1.0, col, (0.4, 0.36, 0.32), 'MULTIPLY'))
    rough = nb.math('MULTIPLY_ADD', fac, 0.06, 0.86)
    normal = None
    if lvl >= 1:
        h = nb.math('SUBTRACT', 1.0, fac)
        h = nb.math('MULTIPLY_ADD', nb.noise(co, 22.0, 6, 0.7), 0.35, h)
        h = nb.math('SUBTRACT', h, nb.math('MULTIPLY', nb.maprange(nb.noise(co, 9.0, 3, 0.5), 0.62, 0.7), 0.6))
        normal = nb.bump(h, 0.55 if lvl >= 2 else 0.35, 0.012)
    nb.principled(nb.hsv(col, 0.92), rough, normal, spec=0.25)


# ---------------------------------------------------------------- stone / concrete

def build_stone(mat, ctx, S):
    """Weathered limestone, aged concrete, darkened masonry, roof and pavements."""
    lvl = ctx.q['shader']
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    age = ctx.conc if S.get('concrete') else ctx.k_age * 0.5
    n1 = nb.noise(co, S.get('mottle', 2.4), 6, 0.6)
    col = nb.mix(nb.maprange(n1, 0.5 - 0.25 * (0.3 + ctx.var), 0.5 + 0.25 * (0.3 + ctx.var)), S['c1'], S['c2'])
    bv = nb.math('MULTIPLY_ADD', nb.math('SUBTRACT', C.rand, 0.5), 0.35 * ctx.var * S.get('block_var', 1.0), 1.0)
    col = nb.mix(1.0, col, bv, 'MULTIPLY')
    patch = nb.maprange(nb.noise(co, 0.5, 3, 0.5), 0.52, 0.72)
    col = nb.mix(nb.math('MULTIPLY', patch, S.get('patch', 0.5) * (0.3 + age)), col, S.get('c_patch', (0.25, 0.23, 0.2)))
    if S.get('streak', 0) > 0:
        sf = S.get('streak_freq', 5.0)
        stn = nb.maprange(nb.noise(nb.vec('MULTIPLY', co, (sf, sf, 0.3)), 1.6, 8, 0.62), 0.42, 0.72)
        if S.get('streak_patchy'):
            stn = nb.math('MULTIPLY', stn, nb.maprange(nb.noise(co, 0.35, 2, 0.5), 0.4, 0.65))
        under = nb.math('MULTIPLY', nb.maprange(C.nz, -0.2, -0.95, 0.0, 1.0), 0.5)
        side = nb.maprange(nb.math('ABSOLUTE', C.nz), 0.4, 0.1)
        st = nb.math('MULTIPLY', nb.math('MULTIPLY', stn, side), S['streak'] * ctx.water)
        st = nb.math('MAXIMUM', st, nb.math('MULTIPLY', under, S['streak'] * ctx.water))
        col = nb.mix(nb.math('MINIMUM', st, 1.0), col, nb.mix(1.0, col, S.get('c_streak', (0.5, 0.47, 0.42)), 'MULTIPLY'))
    # dust and grime on upward faces (ledges collect dirt)
    up = nb.maprange(C.nz, 0.5, 0.95)
    dn = nb.maprange(nb.noise(co, 4.0, 3, 0.5), 0.3, 0.65)
    col = nb.mix(nb.math('MULTIPLY', nb.math('MULTIPLY', up, dn), S.get('dust', 0.7) * ctx.dirt), col,
                 S.get('c_dust', (0.26, 0.23, 0.19)))
    if S.get('damp', 0) > 0:
        dz = nb.maprange(nb.math('MULTIPLY_ADD', nb.noise(co, 2.5, 4, 0.6), 0.45, C.z), 1.2, 0.2)
        col = nb.mix(nb.math('MULTIPLY', dz, S['damp'] * ctx.water), col, nb.mix(1.0, col, (0.6, 0.6, 0.55), 'MULTIPLY'))
    if lvl >= 1:
        cav = nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, nb.ao(0.3, 8 if lvl >= 2 else 4)), 1.0 * (0.4 + ctx.dirt))
        col = nb.mix(cav, col, nb.mix(1.0, col, (0.42, 0.39, 0.35), 'MULTIPLY'))
    crack = None
    if lvl >= 1 and S.get('crack', 0) > 0:
        dist = nb.voronoi_edge(nb.vec('ADD', co, nb.vec('MULTIPLY', nb.noise(co, 2.0, 3, 0.5, out='Color'), 0.25)),
                               S.get('crack_scale', 1.6))
        cl = nb.maprange(dist, 0.0, 0.005, 1.0, 0.0)
        cm = nb.maprange(nb.noise(co, 0.5, 2, 0.5), 0.62 - 0.12 * age, 0.72 - 0.1 * age)
        crack = nb.math('MULTIPLY', nb.math('MULTIPLY', cl, cm), S['crack'])
        col = nb.mix(crack, col, (0.08, 0.07, 0.06))
    pits = nb.maprange(nb.noise(co, 40.0, 2, 0.4), 0.66, 0.71)
    col = nb.mix(nb.math('MULTIPLY', pits, S.get('pits', 0.4) * (0.3 + age)), col, (0.15, 0.14, 0.12))
    rough = nb.math('MULTIPLY_ADD', n1, 0.12, S.get('rough', 0.84) - 0.06)
    normal = None
    if lvl >= 1:
        h = nb.math('MULTIPLY_ADD', n1, 0.6, nb.noise(co, S.get('bump_scale', 24.0), 8, 0.7))
        h = nb.math('SUBTRACT', h, nb.math('MULTIPLY', pits, 1.0 * S.get('pits', 0.4)))
        if crack is not None:
            h = nb.math('SUBTRACT', h, nb.math('MULTIPLY', crack, 1.5))
        normal = nb.bump(h, S.get('bump', 0.3) * (1.0 if lvl >= 2 else 0.6), 0.02)
    nb.principled(nb.hsv(col, S.get('sat', 1.15)), rough, normal, spec=0.3)


# ---------------------------------------------------------------- wood

def build_wood(mat, ctx, S):
    """Old timber: grain, sun-bleaching, peeling paint revealing grey weathered wood."""
    lvl = ctx.q['shader']
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    age = ctx.wood
    wave = nb.new("ShaderNodeTexWave")
    wave.wave_type = 'BANDS'
    try:
        wave.bands_direction = 'Z'
    except Exception:
        pass
    nb.put(wave.inputs['Vector'], nb.vec('MULTIPLY', co, (1.0, 1.0, 0.1)))
    nb.put(wave.inputs['Scale'], 11.0)
    nb.put(wave.inputs['Distortion'], 8.0)
    nb.put(wave.inputs['Detail'], 3.0)
    grain = wave.outputs['Fac']
    bare = nb.mix(grain, S.get('wood1', (0.20, 0.17, 0.13)), S.get('wood2', (0.11, 0.095, 0.08)))
    bare = nb.mix(nb.math('MULTIPLY', age, 0.7), bare, (0.24, 0.23, 0.21))          # silver-grey weathering
    n1 = nb.noise(co, 2.2, 5, 0.6)
    paint = nb.mix(nb.maprange(n1, 0.35, 0.7), S['c1'], S['c2'])
    ov = nb.math('MULTIPLY_ADD', nb.math('SUBTRACT', C.obj_rand, 0.5), 0.3 * ctx.var, 1.0)
    paint = nb.mix(1.0, paint, ov, 'MULTIPLY')
    bleach = nb.maprange(nb.noise(co, 0.8, 2, 0.5), 0.4, 0.8)
    paint = nb.mix(nb.math('MULTIPLY', bleach, 0.6 * (0.2 + age)), paint, S.get('c_bleach', (0.5, 0.48, 0.43)))
    pn = nb.noise(nb.vec('MULTIPLY', co, (1.0, 1.0, 0.3)), S.get('peel_scale', 4.5), 8, 0.7)
    thr = 1.0 - S.get('peel', 0.6) * age * 0.5
    peel = nb.maprange(pn, thr - 0.015, thr + 0.01)
    col = nb.mix(peel, paint, bare)
    n3 = nb.noise(nb.vec('MULTIPLY', co, (6.0, 6.0, 0.4)), 1.5, 6, 0.6)
    col = nb.mix(nb.math('MULTIPLY', nb.maprange(n3, 0.5, 0.75), 0.6 * ctx.water), col, nb.mix(1.0, col, (0.6, 0.57, 0.52),
                                                                                              'MULTIPLY'))
    if lvl >= 1:
        cav = nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, nb.ao(0.12, 6)), 1.2 * (0.4 + ctx.dirt))
        col = nb.mix(cav, col, nb.mix(1.0, col, (0.35, 0.32, 0.3), 'MULTIPLY'))
    rough = nb.math('ADD', nb.math('MULTIPLY', peel, 0.25), S.get('rough', 0.55))
    normal = None
    if lvl >= 1:
        h = nb.math('MULTIPLY_ADD', grain, nb.math('MULTIPLY', peel, 0.5), nb.math('MULTIPLY', peel, -0.9))
        h = nb.math('ADD', h, nb.math('MULTIPLY', nb.noise(co, 60.0, 4, 0.6), 0.2))
        normal = nb.bump(h, 0.3, 0.01)
    nb.principled(col, rough, normal, spec=0.4)


# ---------------------------------------------------------------- metal / glass

def build_metal(mat, ctx, S):
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    full = S.get('rusted', False)
    n1 = nb.noise(co, 6.0, 6, 0.6)
    rust_n = nb.noise(co, 3.0, 8, 0.7)
    thr = (0.25 if full else 0.70) - 0.2 * ctx.rust
    rust = nb.maprange(rust_n, thr, thr + 0.14)
    rc = nb.ramp(nb.noise(co, 14.0, 6, 0.6), [(0.0, (0.06, 0.025, 0.012)), (0.45, (0.16, 0.06, 0.025)),
                                              (0.75, (0.24, 0.10, 0.04)), (1.0, (0.10, 0.05, 0.03))])
    paint = nb.mix(nb.maprange(n1, 0.3, 0.7), S['c1'], S['c2'])
    col = nb.mix(rust, paint, rc)
    st = nb.maprange(nb.noise(nb.vec('MULTIPLY', co, (5, 5, 0.4)), 2.0, 5, 0.6), 0.55, 0.8)
    col = nb.mix(nb.math('MULTIPLY', st, 0.5 * ctx.water), col, (0.20, 0.10, 0.05))
    rough = nb.math('MULTIPLY_ADD', rust, 0.4, 0.45)
    metallic = nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, rust), S.get('metallic', 0.3))
    normal = None
    if ctx.q['shader'] >= 1:
        h = nb.math('ADD', nb.math('MULTIPLY', rust, 0.7), nb.math('MULTIPLY', nb.noise(co, 40.0, 4, 0.6), 0.25))
        normal = nb.bump(h, 0.35, 0.008)
    nb.principled(col, rough, normal, metallic=metallic, spec=0.5)


def build_glass(mat, ctx, S):
    """Old window glass: dark against the interior, dusty, faintly wavy."""
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    dirt = nb.maprange(nb.noise(C.co, 3.0, 6, 0.6), 0.4, 0.78)
    col = nb.mix(nb.math('MULTIPLY', dirt, 0.85 * ctx.dirt), S.get('c1', (0.018, 0.024, 0.024)), (0.17, 0.16, 0.13))
    col = nb.mix(nb.math('MULTIPLY', C.obj_rand, 0.5), col, (0.03, 0.04, 0.035))
    normal = nb.bump(nb.noise(nb.vec('MULTIPLY', C.co, (1.0, 1.0, 3.0)), 6.0, 2, 0.5), 0.06, 0.02)
    extra = {}
    if S.get('emit'):
        extra = {'Emission Color': S['emit'], 'Emission Strength': S.get('emit_strength', 0.0)}
    nb.principled(col, nb.math('MULTIPLY_ADD', dirt, 0.35, S.get('rough', 0.04)), normal, spec=0.6, extra=extra)


def build_dirt(mat, ctx, S):
    """Accumulated dirt: dark, rough, with soft noisy alpha edges for decals."""
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    n = nb.noise(co, 2.5, 6, 0.65)
    col = nb.mix(nb.maprange(nb.noise(co, 9.0, 4, 0.6), 0.3, 0.7), (0.07, 0.06, 0.045), (0.16, 0.14, 0.11))
    bs = nb.principled(col, 0.95, nb.bump(nb.noise(co, 30.0, 4, 0.6), 0.25, 0.01), spec=0.25, out=False)
    alpha = nb.math('MULTIPLY', nb.maprange(n, 0.42, 0.62), 0.85 * (0.3 + ctx.dirt), clamp=True)
    tr = nb.new("ShaderNodeBsdfTransparent")
    mx = nb.new("ShaderNodeMixShader")
    nb.put(mx.inputs[0], alpha)
    nb.nt.links.new(tr.outputs[0], mx.inputs[1])
    nb.nt.links.new(bs.outputs[0], mx.inputs[2])
    o = nb.new("ShaderNodeOutputMaterial")
    nb.nt.links.new(mx.outputs[0], o.inputs['Surface'])


def build_simple(mat, ctx, S):
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    if S.get('rand_ramp'):
        col = nb.ramp(C.rand, S['rand_ramp'])
        col = nb.mix(nb.maprange(nb.noise(co, 8.0, 3, 0.5), 0.3, 0.7), col, S['c2'], 'MULTIPLY')
    else:
        col = nb.mix(nb.maprange(nb.noise(co, S.get('scale', 3.0), 5, 0.6), 0.3, 0.7), S['c1'], S['c2'])
    if S.get('streak', 0) > 0:
        st = nb.maprange(nb.noise(nb.vec('MULTIPLY', co, (6, 6, 0.4)), 1.8, 6, 0.6), 0.5, 0.78)
        col = nb.mix(nb.math('MULTIPLY', st, S['streak'] * ctx.water), col, nb.mix(1.0, col, (0.55, 0.52, 0.48), 'MULTIPLY'))
    if S.get('cracks') and ctx.q['shader'] >= 1:
        dist = nb.voronoi_edge(nb.vec('ADD', co, nb.vec('MULTIPLY', nb.noise(co, 2.0, 3, 0.5, out='Color'), 0.3)), S['cracks'])
        cl = nb.maprange(dist, 0.0, 0.006, 1.0, 0.0)
        cm = nb.maprange(nb.noise(co, 0.4, 2, 0.5), 0.5, 0.65)
        col = nb.mix(nb.math('MULTIPLY', nb.math('MULTIPLY', cl, cm), 0.6), col, (0.02, 0.02, 0.02))
    normal = None
    if ctx.q['shader'] >= 1 and S.get('bump', 0) > 0:
        normal = nb.bump(nb.noise(co, S.get('bump_scale', 30.0), 6, 0.6), S['bump'], 0.01)
    extra = dict(S.get('extra', {}))
    nb.principled(col, S.get('rough', 0.6), normal, metallic=S.get('metallic', 0.0), spec=S.get('spec', 0.4), extra=extra)


def build_distant(mat, ctx, S):
    """Far city blocks: a Havana palette picked per building (hv_rand), with a
    procedural window grid on the walls (dark openings, closed shutters, a few
    balcony doors), floor bands, grime and run-off, and a roof colour on top faces.
    Uses the world-scale box UVs, so the grid is in metres (2.9 m bays, 3.4 m floors)."""
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    uv = nb.sep(C.uv)
    u, v = uv[0], uv[1]
    base = nb.ramp(C.rand, [(0.0, (0.20, 0.38, 0.36)), (0.17, (0.55, 0.50, 0.40)), (0.34, (0.50, 0.34, 0.30)),
                            (0.5, (0.56, 0.42, 0.20)), (0.67, (0.36, 0.44, 0.50)), (0.84, (0.62, 0.60, 0.54)),
                            (1.0, (0.45, 0.40, 0.33))], 'CONSTANT')
    n = nb.noise(C.co, 0.5, 4, 0.6)
    base = nb.mix(nb.maprange(n, 0.3, 0.75, 0.0, 0.55), base, nb.mix(1.0, base, (0.55, 0.52, 0.47), 'MULTIPLY'))
    stn = nb.maprange(nb.noise(nb.vec('MULTIPLY', C.co, (4.0, 4.0, 0.25)), 1.2, 5, 0.6), 0.45, 0.75)
    base = nb.mix(nb.math('MULTIPLY', stn, 0.7 * (0.4 + ctx.water)), base,
                  nb.mix(1.0, base, (0.52, 0.50, 0.46), 'MULTIPLY'))
    fu = nb.math('FRACT', nb.math('DIVIDE', u, 2.9))
    fv = nb.math('FRACT', nb.math('DIVIDE', v, 3.4))
    wu = nb.math('MULTIPLY', nb.math('GREATER_THAN', fu, 0.34), nb.math('LESS_THAN', fu, 0.66))
    wv = nb.math('MULTIPLY', nb.math('GREATER_THAN', fv, 0.22), nb.math('LESS_THAN', fv, 0.86))
    wall = nb.maprange(nb.math('ABSOLUTE', C.nz), 0.5, 0.2)
    win = nb.math('MULTIPLY', nb.math('MULTIPLY', wu, wv), wall)
    cell = nb.new("ShaderNodeCombineXYZ")
    nb.put(cell.inputs[0], nb.math('FLOOR', nb.math('DIVIDE', u, 2.9)))
    nb.put(cell.inputs[1], nb.math('FLOOR', nb.math('DIVIDE', v, 3.4)))
    nb.put(cell.inputs[2], nb.math('MULTIPLY', C.rand, 17.0))
    wn = nb.new("ShaderNodeTexWhiteNoise")
    try:
        wn.noise_dimensions = '3D'
    except Exception:
        pass
    nb.put(wn.inputs['Vector'], cell.outputs[0])
    state = wn.outputs['Value']
    shut = nb.mix(nb.math('GREATER_THAN', state, 0.75), (0.20, 0.27, 0.23), (0.17, 0.11, 0.06))
    wcol = nb.mix(nb.math('GREATER_THAN', state, 0.45), (0.02, 0.018, 0.016), shut)
    col = nb.mix(win, base, wcol)
    band = nb.math('MULTIPLY', nb.math('LESS_THAN', fv, 0.035), wall)
    col = nb.mix(nb.math('MULTIPLY', band, 0.6), col, nb.mix(1.0, col, (0.6, 0.58, 0.55), 'MULTIPLY'))
    col = nb.mix(nb.maprange(C.nz, 0.5, 0.8), col, nb.mix(nb.maprange(n, 0.3, 0.7), (0.26, 0.25, 0.23), (0.36, 0.33, 0.29)))
    normal = nb.bump(nb.math('SUBTRACT', 1.0, win), 0.6, 0.12) if ctx.q['shader'] >= 1 else None
    nb.principled(col, nb.math('MULTIPLY_ADD', win, -0.5, 0.9), normal, spec=0.3)


def build_car_paint(mat, ctx, S):
    """Lacquer with clear coat, sun fading on top surfaces, polish swirl and a little
    rust bubbling low on the body (an old but cared-for Havana car)."""
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    col = nb.mix(nb.maprange(nb.noise(co, 2.0, 4, 0.5), 0.3, 0.7), S['c1'], S['c2'])
    fade = nb.math('MULTIPLY', nb.maprange(C.nz, 0.4, 0.95), 0.35)
    col = nb.mix(fade, col, S.get('c_fade', (0.55, 0.6, 0.58)))
    rust = nb.math('MULTIPLY', nb.maprange(C.z, 0.55, 0.3), nb.maprange(nb.noise(co, 6.0, 6, 0.7), 0.66, 0.72))
    col = nb.mix(nb.math('MULTIPLY', rust, 0.8 * ctx.rust), col, (0.18, 0.07, 0.03))
    normal = nb.bump(nb.noise(co, 80.0, 3, 0.5), 0.04, 0.005)
    nb.principled(col, nb.math('MULTIPLY_ADD', rust, 0.5, S.get('rough', 0.32)), normal, metallic=S.get('metallic', 0.2),
                  spec=0.5, extra={'Coat Weight': S.get('coat', 0.6), 'Coat Roughness': 0.12})


def build_sign(mat, ctx, S):
    """Blank enamel plate: dark blue field, white border, chipped to rusty steel."""
    nb = NB(mat)
    C = mat_coords(nb, ctx)
    co = C.co
    chip = nb.maprange(nb.noise(co, 9.0, 5, 0.6), 0.70, 0.73)
    field = nb.mix(nb.maprange(nb.noise(co, 1.5, 3, 0.5), 0.35, 0.7), (0.05, 0.075, 0.12), (0.11, 0.13, 0.15))
    col = nb.mix(chip, field, (0.15, 0.07, 0.03))
    col = nb.mix(nb.math('MULTIPLY', nb.maprange(nb.noise(co, 3.0, 4, 0.5), 0.4, 0.7), 0.5 * ctx.dirt), col, (0.15, 0.14, 0.12))
    nb.principled(col, nb.math('MULTIPLY_ADD', chip, 0.5, 0.25), None, spec=0.5)


def plaster_colors(ctx):
    c = tuple(ctx.p.plaster_color)
    cream = (c[0], c[1], c[2])
    cream2 = (c[0] * 0.82, c[1] * 0.80, c[2] * 0.78)
    beige = (c[0] * 0.86, c[1] * 0.78, c[2] * 0.66)
    beige2 = (c[0] * 0.68, c[1] * 0.62, c[2] * 0.54)
    gray = (c[0] * 0.62, c[1] * 0.64, c[2] * 0.70)
    gray2 = (c[0] * 0.46, c[1] * 0.47, c[2] * 0.50)
    return cream, cream2, beige, beige2, gray, gray2


# shared ageing of the neighbouring facades: heavy run-off, rising damp, repainted
# patches in an older colour, cracks and dust - none of them freshly painted
NEIGHBOUR_AGE = dict(c_patch=(0.36, 0.34, 0.30), patch=1.6, streak=1.8, streak_freq=1.4, streak_patchy=True, damp=1.8, crack=1.4, crack_scale=1.2,
                     pits=0.8, rough=0.9, bump=0.32, sat=0.95, dust=1.2, mottle=1.6, c_streak=(0.42, 0.40, 0.36))


def material_specs(ctx):
    cream, cream2, beige, beige2, gray, gray2 = plaster_colors(ctx)
    return {
        M.plaster_cream: (build_plaster, dict(c1=cream, c2=cream2, c_fade=(0.66, 0.62, 0.53), sat=1.2)),
        M.plaster_beige: (build_plaster, dict(c1=beige, c2=beige2, c_fade=(0.6, 0.55, 0.45), sat=1.15)),
        M.plaster_gray: (build_plaster, dict(c1=gray, c2=gray2, c_fade=(0.5, 0.5, 0.48), sat=0.95, damp=1.3,
                                             c_streak=(0.5, 0.48, 0.44))),
        M.plaster_wet: (build_plaster, dict(c1=beige2, c2=gray2, c_fade=(0.45, 0.44, 0.40), streak=1.6, damp=1.5,
                                            ledge=1.0, sat=1.0, c_streak=(0.45, 0.42, 0.38))),
        M.brick_red: (build_brick, dict(c1=(0.29, 0.115, 0.07), c2=(0.21, 0.09, 0.055), c_burnt=(0.13, 0.055, 0.035))),
        M.brick_brown: (build_brick, dict(c1=(0.26, 0.14, 0.08), c2=(0.19, 0.105, 0.065), c_burnt=(0.11, 0.06, 0.04),
                                          mortar=(0.30, 0.29, 0.26))),
        M.limestone: (build_stone, dict(c1=(0.56, 0.50, 0.40), c2=(0.42, 0.37, 0.30), c_patch=(0.30, 0.28, 0.24),
                                        streak=1.2, damp=0.6, crack=0.6, crack_scale=2.2, pits=0.5, rough=0.82,
                                        bump=0.35, block_var=0.6)),
        M.concrete: (build_stone, dict(c1=(0.36, 0.35, 0.33), c2=(0.25, 0.24, 0.23), c_patch=(0.18, 0.18, 0.17),
                                       streak=0.8, damp=0.5, crack=1.0, rough=0.9, bump=0.32, pits=0.7, sat=1.0,
                                       concrete=True)),
        M.masonry: (build_stone, dict(c1=(0.30, 0.28, 0.25), c2=(0.19, 0.18, 0.16), c_patch=(0.15, 0.15, 0.13),
                                      streak=1.0, damp=1.3, crack=0.8, pits=0.7, rough=0.92, bump=0.4, sat=1.0)),
        M.roof: (build_stone, dict(c1=(0.24, 0.22, 0.21), c2=(0.15, 0.14, 0.14), c_patch=(0.32, 0.30, 0.27), patch=1.0,
                                   crack=1.0, crack_scale=0.9, rough=0.9, bump=0.3, sat=1.0, concrete=True, dust=1.0)),
        M.sidewalk: (build_stone, dict(c1=(0.40, 0.38, 0.35), c2=(0.30, 0.29, 0.27), c_patch=(0.22, 0.21, 0.19),
                                       crack=1.2, crack_scale=1.1, rough=0.9, bump=0.3, pits=0.6, dust=1.2, sat=1.0,
                                       concrete=True, block_var=1.2)),
        M.neighbor_teal: (build_stone, dict(c1=(0.20, 0.38, 0.36), c2=(0.13, 0.27, 0.26), **NEIGHBOUR_AGE)),
        M.neighbor_cream: (build_stone, dict(c1=(0.55, 0.50, 0.40), c2=(0.40, 0.37, 0.31), **NEIGHBOUR_AGE)),
        M.neighbor_pink: (build_stone, dict(c1=(0.50, 0.34, 0.30), c2=(0.38, 0.28, 0.25), **NEIGHBOUR_AGE)),
        M.neighbor_ochre: (build_stone, dict(c1=(0.56, 0.42, 0.20), c2=(0.42, 0.33, 0.18), **NEIGHBOUR_AGE)),
        M.neighbor_blue: (build_stone, dict(c1=(0.36, 0.44, 0.50), c2=(0.27, 0.33, 0.37), **NEIGHBOUR_AGE)),
        M.neighbor_lime: (build_stone, dict(c1=(0.62, 0.60, 0.54), c2=(0.46, 0.45, 0.41), **NEIGHBOUR_AGE)),
        M.distant: (build_distant, {}),
        M.fibre: (build_stone, dict(c1=(0.50, 0.50, 0.48), c2=(0.38, 0.38, 0.37), c_patch=(0.2, 0.21, 0.19), patch=0.8,
                                    streak=1.6, crack=0.4, rough=0.85, bump=0.2, sat=1.0)),
        M.wood_brown: (build_wood, dict(c1=(0.11, 0.065, 0.035), c2=(0.17, 0.10, 0.055), peel=0.45,
                                        c_bleach=(0.30, 0.24, 0.18), rough=0.62)),
        M.wood_paint: (build_wood, dict(c1=(0.20, 0.25, 0.22), c2=(0.30, 0.33, 0.29), peel=1.0,
                                        c_bleach=(0.50, 0.52, 0.47), rough=0.58)),
        M.metal: (build_metal, dict(c1=(0.03, 0.035, 0.033), c2=(0.07, 0.072, 0.068), metallic=0.3)),
        M.rust: (build_metal, dict(c1=(0.14, 0.07, 0.035), c2=(0.22, 0.10, 0.045), metallic=0.1, rusted=True)),
        M.glass: (build_glass, {}),
        M.dirt: (build_dirt, {}),
        M.interior: (build_simple, dict(c1=(0.055, 0.048, 0.04), c2=(0.03, 0.026, 0.022), rough=0.95, bump=0.1)),
        M.asphalt: (build_simple, dict(c1=(0.06, 0.06, 0.058), c2=(0.12, 0.115, 0.11), rough=0.88, scale=6.0, bump=0.45,
                                       cracks=0.3, bump_scale=70.0)),
        M.soil: (build_simple, dict(c1=(0.16, 0.12, 0.08), c2=(0.26, 0.23, 0.18), rough=0.95, scale=1.5, bump=0.4)),
        M.plant: (build_simple, dict(rand_ramp=[(0.0, (0.04, 0.14, 0.03)), (0.5, (0.10, 0.22, 0.04)),
                                                (0.85, (0.22, 0.25, 0.06)), (1.0, (0.28, 0.20, 0.07))],
                                     c2=(0.8, 0.85, 0.8), rough=0.55, extra={'Subsurface Weight': 0.15})),
        M.cable: (build_simple, dict(c1=(0.015, 0.015, 0.015), c2=(0.03, 0.03, 0.03), rough=0.55)),
        M.sign: (build_sign, {}),
        M.car_paint: (build_car_paint, dict(c1=(0.06, 0.36, 0.38), c2=(0.08, 0.42, 0.42), c_fade=(0.35, 0.55, 0.52),
                                            rough=0.30, metallic=0.25)),
        M.car_white: (build_car_paint, dict(c1=(0.72, 0.72, 0.68), c2=(0.66, 0.66, 0.62), c_fade=(0.8, 0.79, 0.75),
                                            rough=0.34, metallic=0.0, coat=0.4)),
        M.car_chrome: (build_simple, dict(c1=(0.80, 0.80, 0.80), c2=(0.62, 0.62, 0.60), rough=0.12, metallic=1.0,
                                          scale=12.0, bump=0.05)),
        M.car_glass: (build_glass, dict(c1=(0.02, 0.03, 0.035), rough=0.02)),
        M.car_rubber: (build_simple, dict(c1=(0.018, 0.018, 0.018), c2=(0.035, 0.035, 0.035), rough=0.75, bump=0.1)),
        M.car_interior: (build_simple, dict(c1=(0.18, 0.04, 0.03), c2=(0.10, 0.03, 0.02), rough=0.6)),
        M.car_light: (build_glass, dict(c1=(0.5, 0.5, 0.45), rough=0.05, emit=(1.0, 0.9, 0.7), emit_strength=0.0)),
        M.car_red: (build_simple, dict(c1=(0.35, 0.01, 0.01), c2=(0.5, 0.03, 0.02), rough=0.15, spec=0.6)),
    }


def get_or_build_material(name, ctx):
    """Materials are rebuilt in place on every generation (so slider values apply) and
    never duplicated: the same datablock name is reused."""
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    mat[TAG] = 1
    specs = material_specs(ctx)
    fn, spec = specs.get(name, (build_simple, dict(c1=(0.5, 0.5, 0.5), c2=(0.4, 0.4, 0.4))))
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
#  SECTION 15 - BUILDING GENERATOR (pipeline)
# ============================================================================

def find_root():
    for obj in bpy.data.objects:
        if obj.get(TAG) and obj.type == 'EMPTY' and obj.name.startswith("HV_ROOT"):
            return obj
    return None


class BuildingGenerator:
    """Runs the whole pipeline: clean-up, planning, structure, facade, corner,
    cornices, windows, doors, rooftop, weathering, environment, cameras, lighting."""

    def __init__(self, context, quality=None):
        self.context = context
        self.scene = context.scene
        self.p = self.scene.havana_gen
        self.qk = quality or self.p.quality

    def generate(self):
        scene, p, qk = self.scene, self.p, self.qk
        delete_generated(scene)
        ctx = HavanaContext(scene, p, qk)
        origin = scene.cursor.location.copy() if p.place_at_cursor else Vector((0, 0, 0))
        ctx.origin_z = origin.z
        ensure_collections(ctx)
        root = bpy.data.objects.new("HV_ROOT", None)
        root.empty_display_type = 'ARROWS'
        root.empty_display_size = 2.0
        root[TAG] = 1
        root["hv_seed"] = p.seed
        root["hv_quality"] = qk
        ctx.colls["BUILDING_STRUCTURE"].objects.link(root)
        ctx.root = root
        timings = {}

        def run(name, fn, *args):
            t = time.time()
            fn(*args)
            timings[name] = time.time() - t

        L = compute_layout(ctx)
        L.bracket_pos = CorniceGenerator(ctx, L, None).bracket_positions()
        O = plan_openings(ctx, L)
        ctx.ledges = [L.zb_fascia] + [b[0] for b in L.bands] + [L.zc0]
        ctx.layout = L
        structure = StructuralGenerator(ctx, L, O)
        facade = FacadeGenerator(ctx, L, O)
        facade.plan_attached()
        run("structure", structure.build)
        run("facade_skin", facade.build_skins)
        run("facade_details", facade.build_details)
        run("corner", CornerGenerator(ctx, L).build)
        run("cornices", CorniceGenerator(ctx, L, O).build)
        windows = WindowGenerator(ctx, L, O)
        run("windows", windows.build)
        run("doors", DoorGenerator(ctx, L, O, windows).build)
        run("rooftop", RooftopGenerator(ctx, L, facade).build)
        run("weathering", WeatheringGenerator(ctx, L, facade).build)
        env = EnvironmentGenerator(ctx, L)
        if p.use_props:
            run("environment", env.build)
        if p.use_car:
            run("car", env.build_car_only)
        if p.create_cameras:
            run("cameras", CameraGenerator(ctx, L).build)
        if p.create_lighting:
            run("lighting", LightingGenerator(ctx, L).build)
        root.location = origin
        root.rotation_euler = (0.0, 0.0, p.orientation)
        faces = 0
        for obj in ctx.objects:
            if obj.type == 'MESH':
                faces += len(obj.data.polygons)
        meshes = len({o.data.name for o in ctx.objects if o.type == 'MESH'})
        ctx.stats = dict(objects=len(ctx.objects), faces=faces, meshes=meshes, seconds=time.time() - ctx.t0,
                         timings=timings, materials=len(ctx.mats), warnings=list(ctx.warnings))
        p.last_report = "%s: %d objects, %s faces, %.1fs%s" % (
            qk.title(), len(ctx.objects), f"{faces:,}", ctx.stats['seconds'],
            (" | %d note(s)" % len(ctx.warnings)) if ctx.warnings else "")
        print("[HavanaGen]", p.last_report, {k: round(v, 2) for k, v in timings.items()})
        return ctx


def generate_building(context, quality=None):
    return BuildingGenerator(context, quality).generate()


def configure_render(scene, final=True):
    try:
        scene.render.engine = 'CYCLES'
        scene.cycles.samples = 256 if final else 96
        scene.cycles.use_denoising = True
        scene.cycles.max_bounces = 8
    except Exception:
        pass
    try:
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass


# ============================================================================
#  SECTION 16 - PROPERTIES, OPERATORS, USER INTERFACE
# ============================================================================

def _update_orientation(self, context):
    root = find_root()
    if root is not None:
        root.rotation_euler = (0.0, 0.0, self.orientation)


SHUTTERS = [('MIXED', "Mixed (as found)", "Closed, ajar, open and missing leaves, varied louvre/panel/glazed leaves"),
            ('CLOSED', "Closed Persianas", "Louvred shutters closed or barely ajar"),
            ('OPEN', "Open", "Leaves swung open into the rooms"),
            ('GLAZED', "Glazed Casements", "Glazed casements instead of louvred shutters")]


class HavanaGenProperties(bpy.types.PropertyGroup):
    # ---- quality / seed
    quality: EnumProperty(name="Quality", default='HIGH', items=[
        ('PREVIEW', "Preview", "Fast: coarse plaster skin, flat shutters, simple shaders"),
        ('MEDIUM', "Medium", "Louvres, hardware, edge erosion, basic weathering shaders"),
        ('HIGH', "High", "Fine plaster loss, dentils, full profiles and full shader weathering"),
        ('ULTRA', "Ultra", "Finest skin and erosion, geometric brick relief, most window variants")])
    seed: IntProperty(name="Random Seed", default=1955, min=0, description="Same seed + settings = identical building")
    geometry_detail: FloatProperty(name="Geometry Detail", default=1.0, min=0.4, max=2.0,
                                   description="Scales curve, skin and sweep resolution within the preset")
    # ---- building dimensions
    width: FloatProperty(name="Building Width (Facade A)", default=21.0, min=10.0, max=40.0, unit='LENGTH')
    depth: FloatProperty(name="Building Depth (Facade B)", default=12.6, min=7.0, max=30.0, unit='LENGTH')
    building_height: FloatProperty(name="Building Height", default=12.6, min=7.0, max=26.0, unit='LENGTH',
                                   description="Main roof level (top of the roof slab)")
    floor_height: FloatProperty(name="Floor Height (upper)", default=3.8, min=2.7, max=5.5, unit='LENGTH')
    num_floors: IntProperty(name="Number of Floors", default=3, min=2, max=6, description="Including the ground floor")
    wall_thickness: FloatProperty(name="Wall Thickness", default=0.45, min=0.25, max=0.8, unit='LENGTH')
    corner_width: FloatProperty(name="Corner Pier Width", default=1.5, min=0.6, max=3.5, unit='LENGTH',
                                description="Solid masonry at the corner before the first bay on each facade")
    roof_height: FloatProperty(name="Rooftop Ruin Height", default=3.0, min=0.0, max=5.0, unit='LENGTH',
                               description="Height of the ruined upper-floor walls above the corner (0 = none)")
    parapet_height: FloatProperty(name="Parapet Height", default=0.95, min=0.0, max=2.0, unit='LENGTH')
    cornice_projection: FloatProperty(name="Cornice Projection", default=0.5, min=0.15, max=1.2, unit='LENGTH')
    cornice_thickness: FloatProperty(name="Cornice Thickness", default=0.38, min=0.12, max=0.8, unit='LENGTH')
    orientation: FloatProperty(name="Orientation", default=0.0, subtype='ANGLE', update=_update_orientation)
    # ---- facade
    window_count_a: IntProperty(name="Windows Facade A", default=6, min=1, max=14)
    window_count_b: IntProperty(name="Windows Facade B", default=3, min=1, max=10)
    window_width: FloatProperty(name="Window Width", default=1.15, min=0.5, max=1.9, unit='LENGTH')
    window_height: FloatProperty(name="Window Height", default=2.75, min=1.2, max=3.8, unit='LENGTH')
    window_spacing: FloatProperty(name="Window Spacing", default=0.0, min=0.0, max=6.0, unit='LENGTH',
                                  description="Centre-to-centre bay width (0 = fill the facade evenly)")
    window_recess: FloatProperty(name="Window Recess Depth", default=0.16, min=0.03, max=0.45, unit='LENGTH')
    frame_thickness: FloatProperty(name="Frame Thickness", default=0.075, min=0.03, max=0.16, unit='LENGTH')
    glass_divisions: IntProperty(name="Glass Divisions", default=3, min=1, max=6,
                                 description="Panes across the fanlight (glazed leaves use half)")
    shutter_config: EnumProperty(name="Shutters", default='MIXED', items=SHUTTERS)
    door_width: FloatProperty(name="Door Width", default=1.5, min=0.8, max=2.6, unit='LENGTH')
    door_height: FloatProperty(name="Door Height", default=3.3, min=2.0, max=4.5, unit='LENGTH')
    ground_opening_width: FloatProperty(name="Ground Opening Width", default=2.3, min=1.0, max=3.6, unit='LENGTH')
    ground_opening_height: FloatProperty(name="Ground Opening Height", default=3.6, min=2.2, max=4.6, unit='LENGTH')
    facade_divisions: EnumProperty(name="Facade Divisions", default='PILASTERS_AND_BANDS', items=[
        ('NONE', "None", "Plain facade between the balcony and the cornice"),
        ('PILASTERS', "Pilasters", "Vertical pilaster strips between the bays"),
        ('BANDS', "String Courses", "Horizontal bands between the upper floors"),
        ('PILASTERS_AND_BANDS', "Pilasters + Bands", "Both")])
    # ---- cornice / balcony
    balcony_projection: FloatProperty(name="Projection Depth", default=1.05, min=0.3, max=2.2, unit='LENGTH')
    balcony_slab_thickness: FloatProperty(name="Slab Thickness", default=0.30, min=0.15, max=0.6, unit='LENGTH')
    molding_complexity: IntProperty(name="Molding Complexity", default=2, min=0, max=3)
    bracket_count: IntProperty(name="Bracket Count", default=0, min=0, max=40,
                               description="0 = one bracket under every pier (aligned with the facade rhythm)")
    bracket_width: FloatProperty(name="Bracket Width", default=0.26, min=0.1, max=0.6, unit='LENGTH')
    bracket_height: FloatProperty(name="Bracket Height", default=0.62, min=0.2, max=1.2, unit='LENGTH')
    corner_transition: EnumProperty(name="Corner Transition", default='SQUARE', items=[
        ('SQUARE', "Square", "Mitred square corner (as in the reference)"),
        ('CHAMFER', "Chamfered", "Cut corner on the balcony slab"),
        ('ROUNDED', "Rounded", "Curved balcony corner")])
    corner_radius: FloatProperty(name="Corner Radius / Cut", default=0.7, min=0.1, max=2.0, unit='LENGTH')
    edge_deterioration: FloatProperty(name="Edge Deterioration", default=0.5, min=0.0, max=1.0, subtype='FACTOR')
    railing_extent: FloatProperty(name="Railing Extent", default=0.5, min=0.0, max=1.0, subtype='FACTOR',
                                  description="How far the iron railing runs from the corner along each facade")
    shoring: BoolProperty(name="Shoring Posts & Props", default=True,
                          description="Iron posts above the balcony near the corner and timber props under it")
    # ---- rooftop
    rooftop_wall_length: FloatProperty(name="Ruin Wall Length", default=7.0, min=0.0, max=20.0, unit='LENGTH')
    raised_structure_count: IntProperty(name="Raised Structures", default=3, min=0, max=6,
                                        description="Stair hut, tanks, rooftop room, antenna, laundry, more tanks")
    rooftop_damage: FloatProperty(name="Rooftop Damage", default=0.6, min=0.0, max=1.0, subtype='FACTOR')
    roof_irregularity: FloatProperty(name="Roof Irregularity", default=0.5, min=0.0, max=1.0, subtype='FACTOR')
    # ---- materials and weathering
    plaster_color: FloatVectorProperty(name="Plaster Color", subtype='COLOR', size=3, min=0.0, max=1.0,
                                       default=(0.56, 0.47, 0.33))
    overall_aging: FloatProperty(name="Overall Aging", default=0.5, min=0.0, max=1.0, subtype='FACTOR',
                                 description="Master multiplier for every weathering control (0.5 = neutral)")
    plaster_damage: FloatProperty(name="Plaster Damage", default=0.5, min=0.0, max=1.0, subtype='FACTOR',
                                  description="Fraction of render lost (real geometry: exposes the brick core)")
    brick_exposure: FloatProperty(name="Brick Exposure", default=0.6, min=0.0, max=1.0, subtype='FACTOR',
                                  description="How clean the exposed brick is (low = scratch coat remains)")
    surface_damage: FloatProperty(name="Surface Damage", default=0.5, min=0.0, max=1.0, subtype='FACTOR',
                                  description="Cracks, pitting and small holes in the surfaces")
    dirt: FloatProperty(name="Overall Dirt", default=0.55, min=0.0, max=1.0, subtype='FACTOR')
    water_stains: FloatProperty(name="Water Stains", default=0.6, min=0.0, max=1.0, subtype='FACTOR')
    concrete_aging: FloatProperty(name="Concrete Aging", default=0.55, min=0.0, max=1.0, subtype='FACTOR')
    wood_aging: FloatProperty(name="Wood Aging", default=0.6, min=0.0, max=1.0, subtype='FACTOR')
    metal_rust: FloatProperty(name="Metal Rust", default=0.55, min=0.0, max=1.0, subtype='FACTOR')
    edge_chipping: FloatProperty(name="Edge Chipping", default=0.5, min=0.0, max=1.0, subtype='FACTOR')
    surface_irregularity: FloatProperty(name="Surface Irregularity", default=0.5, min=0.0, max=1.0, subtype='FACTOR')
    material_variation: FloatProperty(name="Material Variation", default=0.5, min=0.0, max=1.0, subtype='FACTOR')
    vegetation: FloatProperty(name="Vegetation", default=0.6, min=0.0, max=1.5,
                              description="Weeds and small fig shrubs in ledges and broken walls")
    # ---- options
    use_materials: BoolProperty(name="Generate Materials", default=True)
    use_props: BoolProperty(name="Environmental Props", default=True,
                            description="Street, sidewalk, lamp, cables, signs and neighbouring buildings")
    use_car: BoolProperty(name="Vintage Car", default=True, description="Separate 1950s sedan asset in its own collection")
    sidewalk_width: FloatProperty(name="Sidewalk Width", default=2.2, min=1.2, max=4.0, unit='LENGTH')
    separate_collections: BoolProperty(name="Separate Collections", default=True)
    create_cameras: BoolProperty(name="Create Cameras", default=True)
    create_lighting: BoolProperty(name="Lighting Setup", default=True)
    use_atmosphere: BoolProperty(name="Atmospheric Haze", default=False,
                                 description="World volume scattering (slower renders)")
    place_at_cursor: BoolProperty(name="Place at 3D Cursor", default=False)
    last_report: StringProperty(name="Last Report", default="")


def _object_mode(context):
    try:
        if context.object is not None and context.object.mode != 'OBJECT':
            bpy.ops.object.mode_set(mode='OBJECT')
    except Exception:
        pass


def _run_generation(op, context, quality=None, verb="Generated"):
    _object_mode(context)
    try:
        ctx = generate_building(context, quality)
    except Exception as e:
        traceback.print_exc()
        context.scene.havana_gen.last_report = "FAILED: %s" % e
        op.report({'ERROR'}, "Generation failed: %s" % e)
        return {'CANCELLED'}
    for w in ctx.warnings:
        op.report({'WARNING'}, w)
    op.report({'INFO'}, "%s %s" % (verb, context.scene.havana_gen.last_report))
    return {'FINISHED'}


class HAVANA_OT_generate(bpy.types.Operator):
    bl_idname = "havana.generate"
    bl_label = "Generate Building"
    bl_description = "Build the corner building with the current settings (replaces a previous result)"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        return _run_generation(self, context)


class HAVANA_OT_regenerate(bpy.types.Operator):
    bl_idname = "havana.regenerate"
    bl_label = "Regenerate Building"
    bl_description = "Delete the generated building and rebuild it from the current parameters"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        return _run_generation(self, context, verb="Regenerated")


class HAVANA_OT_delete(bpy.types.Operator):
    bl_idname = "havana.delete"
    bl_label = "Delete Generated Building"
    bl_description = "Remove every generated object, mesh, curve, camera, light, collection and unused material"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        _object_mode(context)
        n = delete_generated(context.scene, purge_materials=True)
        context.scene.havana_gen.last_report = "Deleted %d objects" % n
        self.report({'INFO'}, "Deleted %d generated objects" % n)
        return {'FINISHED'}


class HAVANA_OT_randomize(bpy.types.Operator):
    bl_idname = "havana.randomize"
    bl_label = "Randomize Architectural Details"
    bl_description = "New seed: new plaster losses, window states, ground-floor uses, breaks, debris; then regenerate"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        p = context.scene.havana_gen
        p.seed = random.randint(0, 99999)
        return _run_generation(self, context, verb="Randomized")


class HAVANA_OT_reset(bpy.types.Operator):
    bl_idname = "havana.reset"
    bl_label = "Reset Settings"
    bl_description = "Restore every setting to its default value"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        p = context.scene.havana_gen
        for prop in p.bl_rna.properties:
            if prop.identifier in ('rna_type', 'name', 'last_report'):
                continue
            try:
                p.property_unset(prop.identifier)
            except Exception:
                pass
        p.last_report = "Settings reset"
        self.report({'INFO'}, "Settings reset to defaults")
        return {'FINISHED'}


class HAVANA_OT_preview(bpy.types.Operator):
    bl_idname = "havana.preview"
    bl_label = "Generate Preview"
    bl_description = "Switch to the Preview preset and generate (fast)"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        context.scene.havana_gen.quality = 'PREVIEW'
        return _run_generation(self, context, 'PREVIEW')


class HAVANA_OT_final(bpy.types.Operator):
    bl_idname = "havana.final"
    bl_label = "Generate Final Quality"
    bl_description = "Switch to Ultra, generate, and configure Cycles for final renders"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        context.scene.havana_gen.quality = 'ULTRA'
        r = _run_generation(self, context, 'ULTRA')
        if r == {'FINISHED'}:
            configure_render(context.scene, final=True)
        return r


class HAVANA_OT_presentation(bpy.types.Operator):
    bl_idname = "havana.presentation"
    bl_label = "Generate Presentation Scene"
    bl_description = "Generate with street props, car, cameras and sunlight, set up Cycles and look through the hero camera"
    bl_options = {'REGISTER', 'UNDO'}

    def execute(self, context):
        p = context.scene.havana_gen
        p.use_props = True
        p.use_car = True
        p.create_cameras = True
        p.create_lighting = True
        r = _run_generation(self, context, verb="Presentation")
        if r != {'FINISHED'}:
            return r
        configure_render(context.scene, final=False)
        try:
            for area in context.screen.areas:
                if area.type == 'VIEW_3D':
                    for space in area.spaces:
                        if space.type == 'VIEW_3D':
                            space.region_3d.view_perspective = 'CAMERA'
                            space.shading.type = 'MATERIAL'
        except Exception:
            pass
        return r


CATEGORY = "HAVANA ARCHITECTURE GENERATOR"


class HAVANA_PT_main(bpy.types.Panel):
    bl_label = "Havana Architecture Generator"
    bl_idname = "HAVANA_PT_main"
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = CATEGORY

    def draw(self, context):
        p = context.scene.havana_gen
        lay = self.layout
        col = lay.column(align=True)
        col.scale_y = 1.3
        col.operator("havana.generate", icon='HOME')
        row = lay.row(align=True)
        row.operator("havana.regenerate", icon='FILE_REFRESH', text="Regenerate")
        row.operator("havana.delete", icon='TRASH', text="Delete")
        row = lay.row(align=True)
        row.operator("havana.randomize", icon='MOD_NOISE', text="Randomize Details")
        row.operator("havana.reset", icon='LOOP_BACK', text="Reset Settings")
        col = lay.column(align=True)
        col.operator("havana.preview", icon='HIDE_OFF')
        col.operator("havana.final", icon='RENDER_STILL')
        col.operator("havana.presentation", icon='SCENE')
        if p.last_report:
            box = lay.box()
            for line in p.last_report.split(" | "):
                box.label(text=line, icon='ERROR' if line.startswith("FAILED") else 'INFO')


class _Sub:
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = CATEGORY
    bl_parent_id = "HAVANA_PT_main"
    bl_options = {'DEFAULT_CLOSED'}


def _props(layout, p, names):
    col = layout.column(align=True)
    for n in names:
        col.prop(p, n)


class HAVANA_PT_quality(_Sub, bpy.types.Panel):
    bl_label = "Quality & Seed"
    bl_idname = "HAVANA_PT_quality"
    bl_options = set()

    def draw(self, context):
        p = context.scene.havana_gen
        self.layout.row().prop(p, "quality", expand=True)
        _props(self.layout, p, ["seed", "geometry_detail"])


class HAVANA_PT_dimensions(_Sub, bpy.types.Panel):
    bl_label = "Building Dimensions"
    bl_idname = "HAVANA_PT_dimensions"

    def draw(self, context):
        p = context.scene.havana_gen
        _props(self.layout, p, ["width", "depth", "building_height", "floor_height", "num_floors", "wall_thickness",
                                "corner_width", "roof_height", "parapet_height", "balcony_projection",
                                "cornice_projection", "cornice_thickness", "orientation"])


class HAVANA_PT_facade(_Sub, bpy.types.Panel):
    bl_label = "Facade"
    bl_idname = "HAVANA_PT_facade"

    def draw(self, context):
        p = context.scene.havana_gen
        _props(self.layout, p, ["window_count_a", "window_count_b", "window_width", "window_height", "window_spacing",
                                "window_recess", "frame_thickness", "glass_divisions"])
        self.layout.prop(p, "shutter_config")
        _props(self.layout, p, ["door_width", "door_height", "ground_opening_width", "ground_opening_height"])
        self.layout.prop(p, "facade_divisions")


class HAVANA_PT_cornice(_Sub, bpy.types.Panel):
    bl_label = "Cornice & Balcony"
    bl_idname = "HAVANA_PT_cornice"

    def draw(self, context):
        p = context.scene.havana_gen
        _props(self.layout, p, ["balcony_projection", "balcony_slab_thickness", "molding_complexity", "bracket_count",
                                "bracket_width", "bracket_height"])
        self.layout.prop(p, "corner_transition")
        _props(self.layout, p, ["corner_radius", "edge_deterioration", "railing_extent", "shoring"])


class HAVANA_PT_rooftop(_Sub, bpy.types.Panel):
    bl_label = "Rooftop"
    bl_idname = "HAVANA_PT_rooftop"

    def draw(self, context):
        p = context.scene.havana_gen
        _props(self.layout, p, ["parapet_height", "roof_height", "rooftop_wall_length", "raised_structure_count",
                                "rooftop_damage", "roof_irregularity"])


class HAVANA_PT_materials(_Sub, bpy.types.Panel):
    bl_label = "Materials & Weathering"
    bl_idname = "HAVANA_PT_materials"

    def draw(self, context):
        p = context.scene.havana_gen
        self.layout.prop(p, "plaster_color")
        _props(self.layout, p, ["overall_aging", "plaster_damage", "brick_exposure", "surface_damage", "dirt",
                                "water_stains", "concrete_aging", "wood_aging", "metal_rust", "edge_chipping",
                                "surface_irregularity", "material_variation", "vegetation"])


class HAVANA_PT_options(_Sub, bpy.types.Panel):
    bl_label = "Scene & Options"
    bl_idname = "HAVANA_PT_options"

    def draw(self, context):
        p = context.scene.havana_gen
        _props(self.layout, p, ["use_materials", "use_props", "use_car", "sidewalk_width", "separate_collections",
                                "create_cameras", "create_lighting", "use_atmosphere", "place_at_cursor"])


CLASSES = (HavanaGenProperties, HAVANA_OT_generate, HAVANA_OT_regenerate, HAVANA_OT_delete, HAVANA_OT_randomize,
           HAVANA_OT_reset, HAVANA_OT_preview, HAVANA_OT_final, HAVANA_OT_presentation, HAVANA_PT_main,
           HAVANA_PT_quality, HAVANA_PT_dimensions, HAVANA_PT_facade, HAVANA_PT_cornice, HAVANA_PT_rooftop,
           HAVANA_PT_materials, HAVANA_PT_options)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.havana_gen = PointerProperty(type=HavanaGenProperties)


def unregister():
    if hasattr(bpy.types.Scene, "havana_gen"):
        del bpy.types.Scene.havana_gen
    for c in reversed(CLASSES):
        try:
            bpy.utils.unregister_class(c)
        except Exception:
            pass


if __name__ == "__main__":
    register()
