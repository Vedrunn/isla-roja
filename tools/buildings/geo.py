# Mesh helpers for the Cuban building generator (Blender, headless).
# Everything is built straight into per-material vertex/face lists (MB) and
# turned into a few objects at the end: fast, no operators, no booleans.
import math, bpy
from mathutils import Vector, Matrix

V = Vector
Q = {'lathe': 1.0, 'arch': 1.0}   # quality: lathe segment scale (game export lowers it)


class MB:
    """Mesh builder: one per output object; faces carry a material name."""

    def __init__(self, name):
        self.name = name
        self.v = []
        self.f = []
        self.fm = []
        self.mats = []

    def mi(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def add(self, verts, faces, mat):
        b = len(self.v)
        self.v.extend(tuple(p) for p in verts)
        m = self.mi(mat)
        for fc in faces:
            self.f.append([i + b for i in fc])
            self.fm.append(m)

    def build(self, matlib, smooth=True, angle=35, collection=None):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.v, [], self.f)
        me.validate(clean_customdata=False)
        for m in self.mats:
            me.materials.append(matlib[m])
        me.polygons.foreach_set('material_index', self.fm[:len(me.polygons)])
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        if smooth:
            me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
            try:
                me.set_sharp_from_angle(angle=math.radians(angle))
            except Exception:
                pass
        ob = bpy.data.objects.new(self.name, me)
        (collection or bpy.context.scene.collection).objects.link(ob)
        return ob


# ---------------------------------------------------------------- frames
class Frame:
    """Local frame: p = o + u*X + w*N + z*Z (u along, w outward, z up)."""

    def __init__(self, o, X, N, Z=V((0, 0, 1))):
        self.o, self.X, self.N, self.Z = V(o), V(X).normalized(), V(N).normalized(), V(Z).normalized()

    def __call__(self, u, w, z):
        return self.o + self.X * u + self.N * w + self.Z * z

    def sub(self, u=0, w=0, z=0):
        return Frame(self(u, w, z), self.X, self.N, self.Z)


def box(mb, F, u0, u1, w0, w1, z0, z1, mat):
    P = [F(u, w, z) for z in (z0, z1) for w in (w0, w1) for u in (u0, u1)]
    # index = z*4 + w*2 + u
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    mb.add(P, faces, mat)


def prism(mb, F, outline, w0, w1, mat, caps=True):
    """Outline in (u,z) of the frame, extruded from w0 to w1 (w1 = front)."""
    n = len(outline)
    P = [F(u, w0, z) for u, z in outline] + [F(u, w1, z) for u, z in outline]
    faces = []
    ccw = _area(outline) > 0
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i) if ccw else (i, n + i, n + j, j))
    if caps:
        front = list(range(n, 2 * n))
        back = list(range(n))
        faces.append(tuple(front) if ccw else tuple(reversed(front)))
        faces.append(tuple(reversed(back)) if ccw else tuple(back))
    mb.add(P, faces, mat)


def _area(pts):
    a = 0
    for i in range(len(pts)):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % len(pts)]
        a += x0 * y1 - x1 * y0
    return a / 2


def lathe(mb, F, profile, seg, mat, u=0, w=0, z=0, scale=1.0, cap=True, sx=1.0, sy=1.0):
    """profile [(r, h)] bottom->top, revolved about the frame's Z axis at (u,w,z)."""
    seg = max(5, int(round(seg * Q['lathe'])))
    P = []
    for r, h in profile:
        for k in range(seg):
            a = 2 * math.pi * k / seg
            P.append(F(u + math.cos(a) * r * scale * sx, w + math.sin(a) * r * scale * sy, z + h * scale))
    faces = []
    m = len(profile)
    for i in range(m - 1):
        for k in range(seg):
            k1 = (k + 1) % seg
            faces.append((i * seg + k, i * seg + k1, (i + 1) * seg + k1, (i + 1) * seg + k))
    if cap:
        if profile[0][0] > 1e-4:
            faces.append(tuple(reversed(range(seg))))
        if profile[-1][0] > 1e-4:
            faces.append(tuple(range((m - 1) * seg, m * seg)))
    mb.add(P, faces, mat)


# ---------------------------------------------------------------- paths
def path_frames(path, closed=False):
    """Plan polyline [(x,y)] -> per-vertex (point, tangent, outward normal, miter scale).
    Outward normal = left of walking direction: (-dy, dx)."""
    n = len(path)
    out = []
    for i in range(n):
        p = V((path[i][0], path[i][1], 0))
        if closed:
            a = V(path[i - 1]) ; b = V(path[(i + 1) % n])
            a = V((a[0], a[1], 0)); b = V((b[0], b[1], 0))
            d0 = (p - a).normalized(); d1 = (b - p).normalized()
        else:
            if i == 0:
                d0 = d1 = (V((path[1][0], path[1][1], 0)) - p).normalized()
            elif i == n - 1:
                d0 = d1 = (p - V((path[i - 1][0], path[i - 1][1], 0))).normalized()
            else:
                d0 = (p - V((path[i - 1][0], path[i - 1][1], 0))).normalized()
                d1 = (V((path[i + 1][0], path[i + 1][1], 0)) - p).normalized()
        n0 = V((-d0.y, d0.x, 0)); n1 = V((-d1.y, d1.x, 0))
        nm = (n0 + n1)
        if nm.length < 1e-6:
            nm = n0
        nm.normalize()
        c = max(0.25, nm.dot(n0))
        t = (d0 + d1).normalized()
        out.append((p, t, nm, 1.0 / c))
    return out


def sweep(mb, path, profile, mat, z0=0.0, closed=False, caps=True, wofs=0.0):
    """Sweep a molding profile [(w, z)] (w outward from the path line) along a plan path."""
    fr = path_frames(path, closed)
    m = len(profile)
    P = []
    for p, t, nm, s in fr:
        for w, z in profile:
            q = p + nm * ((w + wofs) * s)
            P.append((q.x, q.y, z0 + z))
    faces = []
    nseg = len(fr) if closed else len(fr) - 1
    for i in range(nseg):
        i1 = (i + 1) % len(fr)
        for k in range(m - 1):
            a, b = i * m + k, i * m + k + 1
            c, d = i1 * m + k + 1, i1 * m + k
            faces.append((a, d, c, b))
    if caps and not closed:
        faces.append(tuple(range(m)))
        L = len(fr) - 1
        faces.append(tuple(reversed(range(L * m, L * m + m))))
    mb.add(P, faces, mat)


def offset_path(path, d):
    fr = path_frames(path)
    return [((p + nm * (d * s)).x, (p + nm * (d * s)).y) for p, t, nm, s in fr]


def resample(path, step):
    """Points every ~step along a polyline, returned with tangent and normal."""
    segs = []
    tot = 0
    for i in range(len(path) - 1):
        a, b = V(path[i]), V(path[i + 1])
        L = (b - a).length
        segs.append((a, b, L, tot))
        tot += L
    n = max(1, round(tot / step))
    out = []
    for k in range(n + 1):
        s = tot * k / n
        for a, b, L, s0 in segs:
            if s <= s0 + L + 1e-9:
                t = (s - s0) / L if L > 0 else 0
                p = a.lerp(b, t)
                d = (b - a).normalized()
                out.append((p, d, V((-d.y, d.x))))
                break
    return out, tot


def arc_pts(cx, cy, r, a0, a1, n):
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


def bulge(p0, p1, sag, n=10):
    """Points of a circular arc from p0 to p1 bulging to the left of the direction by `sag`."""
    p0, p1 = V(p0), V(p1)
    d = p1 - p0
    L = d.length
    if abs(sag) < 1e-4:
        return [tuple(p0), tuple(p1)]
    nrm = V((-d.y, d.x)).normalized()
    r = (L * L / 4 + sag * sag) / (2 * sag)
    mid = (p0 + p1) / 2
    c = mid + nrm * (sag - r)
    a0 = math.atan2(p0.y - c.y, p0.x - c.x)
    a1 = math.atan2(p1.y - c.y, p1.x - c.x)
    # go the short way through the bulge side
    da = a1 - a0
    while da > math.pi: da -= 2 * math.pi
    while da < -math.pi: da += 2 * math.pi
    return [(c.x + r * math.cos(a0 + da * i / n), c.y + r * math.sin(a0 + da * i / n)) for i in range(n + 1)]


# ---------------------------------------------------------------- outlines (u,z)
def arch_outline(u0, u1, z0, zs, kind='round', rise=None, n=16):
    """Opening outline CCW: bottom-left, bottom-right, up to springing, arch, back down."""
    w = u1 - u0
    n = max(6, int(round(n * Q['arch'])))
    pts = [(u0, z0), (u1, z0), (u1, zs)]
    if kind == 'flat':
        pts.append((u0, zs))
        return pts
    cu = (u0 + u1) / 2
    if kind == 'round':
        r = w / 2
        for i in range(1, n):
            a = math.pi * i / n
            pts.append((cu + r * math.cos(a), zs + r * math.sin(a)))
    elif kind == 'seg':
        h = rise if rise else w * 0.18
        r = (w * w / 4 + h * h) / (2 * h)
        cz = zs + h - r
        a0 = math.atan2(zs - cz, w / 2)
        for i in range(1, n):
            a = a0 + (math.pi - 2 * a0) * i / n
            pts.append((cu + r * math.cos(a), cz + r * math.sin(a)))
    pts.append((u0, zs))
    return pts


def arch_top(u0, u1, zs, kind, rise=None):
    w = u1 - u0
    if kind == 'round':
        return zs + w / 2
    if kind == 'seg':
        return zs + (rise if rise else w * 0.18)
    return zs


def offset_outline(pts, d):
    """Offset a CCW (u,z) outline outward by d (miter)."""
    n = len(pts)
    out = []
    for i in range(n):
        a, p, b = V(pts[i - 1]), V(pts[i]), V(pts[(i + 1) % n])
        d0 = (p - a).normalized(); d1 = (b - p).normalized()
        n0 = V((d0.y, -d0.x)); n1 = V((d1.y, -d1.x))
        nm = (n0 + n1).normalized()
        c = max(0.3, nm.dot(n0))
        q = p + nm * (d / c)
        out.append((q.x, q.y))
    return out


def ring(mb, F, outer, inner, w0, w1, mat, inner_wall=True, outer_wall=True, back=True):
    """Flat frame between two outlines of equal point count, extruded w0..w1."""
    n = len(outer)
    assert len(inner) == n
    P = ([F(u, w1, z) for u, z in outer] + [F(u, w1, z) for u, z in inner] +
         [F(u, w0, z) for u, z in outer] + [F(u, w0, z) for u, z in inner])
    O, I, OB, IB = 0, n, 2 * n, 3 * n
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append((O + i, I + i, I + j, O + j)[::-1] if False else (O + i, O + j, I + j, I + i))
        if outer_wall:
            faces.append((OB + i, OB + j, O + j, O + i))
        if inner_wall:
            faces.append((I + i, I + j, IB + j, IB + i))
        if back:
            faces.append((OB + i, IB + i, IB + j, OB + j))
    mb.add(P, faces, mat)


def outline_profile_frame(mb, F, outline, profile, mat, closed=True):
    """Sweep a molding profile [(d, w)] around an opening outline in the facade plane:
    d = offset outward from the outline (in the wall plane), w = projection from the wall."""
    n = len(outline)
    m = len(profile)
    rings = []
    for d, w in profile:
        o = offset_outline(outline, d) if abs(d) > 1e-6 else outline
        rings.append([F(u, w, z) for u, z in o])
    P = [p for r in rings for p in r]
    faces = []
    cnt = n if closed else n - 1
    for k in range(m - 1):
        for i in range(cnt):
            j = (i + 1) % n
            faces.append((k * n + i, (k + 1) * n + i, (k + 1) * n + j, k * n + j))
    mb.add(P, faces, mat)
