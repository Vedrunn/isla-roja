"""The parts that the cabins are made of. Everything is worked out in the car's own frame: x to its left (the driver's side), y up, z forward, metres.

A Cab collects triangles by piece ('body', 'door', 'wheel', 'n:speed' ...). The same description of a car is run once per detail level: seg() gives fewer
corners and tiny() leaves out what is too small to be seen from there, so no level is a crushed copy of another.
"""
import json, math, os
import numpy as np
from mathutils import Vector, geometry
from mathutils.bvhtree import BVHTree
from layers import DIAL, INDEX, TILE
HERE = os.path.dirname(os.path.abspath(__file__))
SHEET = json.load(open(os.path.join(HERE, 'dials.json')))
SLOTS = ['paint1', 'paint2', 'seat', 'insert', 'piping', 'carpet', 'liner', 'chrome', 'wheel', 'wood', 'rubber', 'dash', 'pad', 'knob', 'black', 'lit',
         'print', 'card', 'card2', 'metal', 'accent', 'garnish', 'red', 'under', 'mirror']
COUNT = None      # (build.py count: triangles by the line of cars.py that asked for them)
SLOT = {n: i for i, n in enumerate(SLOTS)}
V = lambda *a: np.array(a, float)


def unit(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def spline(pts, n, closed=False):
    """A curve through the points (Catmull-Rom), n points along it."""
    p = np.asarray(pts, float)
    m = len(p)
    if m == 2 and not closed:
        return p[0] + (p[1] - p[0]) * np.linspace(0, 1, n)[:, None]
    q = np.concatenate([p[-1:], p, p[:2]]) if closed else np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    t = np.linspace(0, m if closed else m - 1, n, endpoint=not closed)
    i = np.minimum(t.astype(int), (m if closed else m - 1) - 1)
    f = (t - i)[:, None]
    a, b, c, d = q[i], q[i + 1], q[i + 2], q[i + 3]
    return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)


def fillet(pts, seg=3, closed=False):
    """A polyline with its corners rounded: pts are (a, b, r). Returns the points and, for each, the number of the side it begins."""
    P = [np.array(p[:2], float) for p in pts]
    R = [p[2] if len(p) > 2 else 0 for p in pts]
    n, out, side = len(P), [], []
    for i in range(n):
        if (not closed and i in (0, n - 1)) or R[i] <= 0:
            out.append(P[i]); side.append(i)
            continue
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        u, v = unit(a - b), unit(c - b)
        ang = math.acos(np.clip(u @ v, -1, 1))
        if ang > math.pi - 0.02:
            for k in range(seg + 1):
                out.append(b); side.append(i if k == seg else i - 1 if i else n - 1)
            continue
        d = min(R[i] / math.tan(ang / 2), 0.48 * np.linalg.norm(a - b), 0.48 * np.linalg.norm(c - b))
        r = d * math.tan(ang / 2)
        mid = b + unit(u + v) * (r / math.sin(ang / 2))
        p0, p1 = b + u * d - mid, b + v * d - mid
        th = math.acos(np.clip(unit(p0) @ unit(p1), -1, 1))
        for k in range(seg + 1):
            t = k / seg
            out.append(mid + (p0 * math.sin((1 - t) * th) + p1 * math.sin(t * th)) / math.sin(th))
            side.append(i if k == seg else i - 1 if i else n - 1)
    return np.array(out), np.array(side)


def basis(n, up=(0, 1, 0)):
    """[right, up, n] of something that faces n, as the one who looks at it sees it."""
    n = unit(n)
    u = np.asarray(up, float) - n * (np.asarray(up, float) @ n)
    u = unit(u) if np.linalg.norm(u) > 1e-6 else unit(np.cross(n, (1, 0, 0)))
    return np.cross(u, n), u, n


class Cab:
    def __init__(self, model, shell, lod=0):
        self.model, self.shell, self.lod, self.items, self.part, self.meta = model, shell, lod, [], 'body', {'needles': {}}
        self.eye = V(0.0, 1.05, 0.0)
        self._bvh, self._n = None, 0

    # -------------------------------------------------- detail
    def seg(self, n, lo=2):
        return max(lo, int(round(n * (1, 0.42, 0.25)[self.lod])))

    def tiny(self, size):
        """Too small to be drawn on this level (size: its largest side, m)."""
        return size < (0, 0.045, 0.2)[self.lod]

    # -------------------------------------------------- triangles in
    def add(self, P, T, mat, uv, N=None, cav=None, away=None, toward=None, weld=True):
        """mat: (layer, slot). `away`: a point the surface faces away from; `toward`: one it faces."""
        P, T = np.asarray(P, float).reshape(-1, 3), np.asarray(T, int).reshape(-1, 3)
        a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
        fn = np.cross(b - a, c - a)
        ok = np.linalg.norm(fn, axis=1) > 1e-11
        T, fn, mid = T[ok], fn[ok], ((a + b + c) / 3)[ok]
        if not len(T):
            return
        if away is not None or toward is not None:
            d = mid - np.asarray(away, float) if away is not None else np.asarray(toward, float) - mid
            if (np.einsum('ij,ij->i', fn, unit(d))).sum() < 0:
                T, fn = T[:, ::-1], -fn
        if N is None:
            if weld:
                _, who = np.unique(np.round(P * 20000).astype(np.int64), axis=0, return_inverse=True)
                who = who.reshape(-1)
            else:
                who = np.arange(len(P))
            acc = np.zeros((who.max() + 1, 3))
            for k in range(3):
                np.add.at(acc, who[T[:, k]], fn)
            N = unit(acc)[who]
        layer = DIAL if mat[0] == 'dial' else INDEX[mat[0]]
        uv = np.asarray(uv, float).reshape(-1, 2)
        if layer != DIAL:
            uv = uv - np.floor(uv.mean(0))
        if COUNT is not None:
            import sys
            f = sys._getframe()
            while f and not f.f_code.co_filename.endswith('cars.py'):
                f = f.f_back
            k = (self.lod, f.f_lineno if f else 0)
            COUNT[k] = COUNT.get(k, 0) + len(T)
        self.items.append(dict(part=self.part, P=P, N=np.asarray(N, float).reshape(-1, 3), uv=uv, T=T, layer=layer, slot=SLOT[mat[1]], cav=np.ones(len(P)) if cav is None else np.asarray(cav, float).reshape(-1)))

    def grid(self, P, mat, away=None, toward=None, close=(False, False), swap=False, cells=None, cav=None, tile=None, uv=None, seat=None):
        """A sheet of points [a, b, 3]. `cells(i, j)`: another material per cell (numbers into `mat`, then a list)."""
        P = np.asarray(P, float)
        if close[0]:
            P = np.concatenate([P, P[:1]], 0)
        if close[1]:
            P = np.concatenate([P, P[:, :1]], 1)
        n, m = P.shape[:2]
        if cav is not None:
            cav = np.broadcast_to(np.asarray(cav, float), (n, m)).copy()
        if uv is None:
            du = np.concatenate([np.zeros((1, m)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2), 0)]).mean(1)
            dv = np.concatenate([np.zeros((n, 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2), 1)], 1).mean(0)
            uv = np.stack(np.broadcast_arrays(du[:, None], dv[None]), 2)
        I = np.arange(n * m).reshape(n, m)
        a, b, c, d = I[:-1, :-1], I[1:, :-1], I[1:, 1:], I[:-1, 1:]
        # (each cell is cut along its shorter diagonal)
        short = np.linalg.norm(P[:-1, :-1] - P[1:, 1:], axis=2) <= np.linalg.norm(P[1:, :-1] - P[:-1, 1:], axis=2)
        t1 = np.where(short[..., None], np.stack([a, b, c], 2), np.stack([a, b, d], 2))
        t2 = np.where(short[..., None], np.stack([a, c, d], 2), np.stack([b, c, d], 2))
        mats = mat if isinstance(mat, list) else [mat]
        kind = np.zeros((n - 1, m - 1), int) if cells is None else np.asarray(cells)
        T = np.stack([t1, t2], 2).reshape(-1, 3)
        kind = np.repeat(kind.reshape(-1), 2)
        Q = P.reshape(-1, 3)
        # normals over the whole sheet first, so that a change of material does not show as an edge
        fn = np.cross(Q[T[:, 1]] - Q[T[:, 0]], Q[T[:, 2]] - Q[T[:, 0]])
        if away is not None or toward is not None:
            mid = Q[T].mean(1)
            dd = mid - np.asarray(away, float) if away is not None else np.asarray(toward, float) - mid
            if np.einsum('ij,ij->i', fn, unit(dd)).sum() < 0:
                T, fn = T[:, ::-1], -fn
        _, who = np.unique(np.round(Q * 20000).astype(np.int64), axis=0, return_inverse=True)
        who = who.reshape(-1)
        acc = np.zeros((who.max() + 1, 3))
        for k in range(3):
            np.add.at(acc, who[T[:, k]], fn)
        N = unit(acc)[who]
        for k, mt in enumerate(mats):
            t = T[kind == k]
            if not len(t) or mt is None:
                continue
            use, inv = np.unique(t, return_inverse=True)
            w = uv.reshape(-1, 2)[use]
            w = w / (tile or (TILE.get(mt[0], 1)))
            if swap:
                w = w[:, ::-1]
            self.add(Q[use], inv.reshape(-1, 3), mt, w, N[use], None if cav is None else cav.reshape(-1)[use])
        return N.reshape(n, m, 3)

    # -------------------------------------------------- shapes
    def lathe(self, prof, at, axis, mat, seg=20, cells=None, up=(0, 1, 0), squash=1.0):
        """prof: (radius, height along the axis). `squash`: how high it is for its width."""
        r, u, n = basis(axis, up)
        s = self.seg(seg, 6)
        a = np.linspace(0, 2 * np.pi, s + 1)
        p = np.asarray(prof, float)
        ring = np.cos(a)[:, None] * r + np.sin(a)[:, None] * u * squash
        P = np.asarray(at, float) + p[None, :, 0, None] * ring[:, None] + p[None, :, 1, None] * n
        mid = np.asarray(at, float) + n * (p[:, 1].min() + p[:, 1].max()) / 2
        if len(p) > 2 or abs(p[0, 0] - p[-1, 0]) < 1e-9:
            # which way is out: the profile runs from the back to the front or the other way
            d = np.diff(p, axis=0)
            m = (p[1:] + p[:-1]) / 2
            out = (m[:, 0] * d[:, 1]).sum()         # > 0: going up the axis at a distance: outside is on the right
            P = P if out >= 0 else P[::-1]
            self.grid_wound(P, mat, cells)
        else:
            self.grid(P, mat, toward=mid + n, cells=cells)

    def grid_wound(self, P, mat, cells=None):
        self.grid(P, mat, cells=cells)

    def tube(self, path, r, mat, sides=8, closed=False, caps=True, flat=None, up=None):
        """A round bar along a path. `flat`: (across, up) factors with `up` the direction of its height."""
        p = np.asarray(path, float)
        n = len(p)
        t = unit(np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else unit(np.gradient(p, axis=0))
        s = self.seg(sides, 4)
        if up is None:
            u = np.cross(t[0], (0.3, 0.9, 0.2))
            f = [unit(u)]
            for i in range(1, n):
                q = f[-1] - t[i] * (f[-1] @ t[i])
                f.append(unit(q))
            f = np.array(f)
        else:
            f = np.broadcast_to(np.asarray(up, float), (n, 3))
            f = unit(f - t * np.einsum('ij,ij->i', f, t)[:, None])
        g = np.cross(t, f)
        a = np.linspace(0, 2 * np.pi, s, endpoint=False)
        fx, fy = flat or (1, 1)
        rr = np.broadcast_to(np.asarray(r, float), (n,))[:, None, None]
        P = p[:, None] + rr * (np.sin(a)[None, :, None] * fy * f[:, None] + np.cos(a)[None, :, None] * fx * g[:, None])
        self.grid(P, mat, close=(closed, True))
        if caps and not closed:
            for i, w in ((0, -1), (n - 1, 1)):
                self.fan(P[i], t[i] * w, mat)

    def fan(self, ring, n, mat, uv=None, bulge=0.0):
        ring = np.asarray(ring, float)
        P = np.concatenate([ring, [ring.mean(0) + unit(n) * bulge]])
        k = len(ring)
        r, u, _ = basis(n)
        T = [(i, (i + 1) % k, k) for i in range(k)]
        w = np.stack([(P - P[-1]) @ r, (P - P[-1]) @ u], 1) / TILE.get(mat[0], 1) if uv is None else uv
        self.add(P, T, mat, w, N=np.broadcast_to(unit(n), P.shape) if not bulge else None, toward=P[-1] + unit(n))

    def box(self, at, size, mat, r=0.004, rot=None, face=None):
        """A box with its edges broken. rot: a 3 x 3 whose rows are its own x, y, z. `face`: [(axis, sign, mat)] for sides of another material."""
        h = np.asarray(size, float) / 2
        r = min(r, h.min() * 0.98)
        R = np.eye(3) if rot is None else np.asarray(rot, float)
        S = np.array([(a, b, c) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)], float)
        P, N, vid = [], [], {}
        for ax in range(3):
            for k, s in enumerate(S):
                q = s * (h - r)
                q[ax] = s[ax] * h[ax]
                n = np.zeros(3)
                n[ax] = s[ax]
                vid[(k, ax)] = len(P)
                P.append(q); N.append(n)
        P, N = np.array(P), np.array(N)
        T, F = [], []
        idx = lambda s: int((s[0] > 0) * 4 + (s[1] > 0) * 2 + (s[2] > 0))
        for ax in range(3):
            b, c = (ax + 1) % 3, (ax + 2) % 3
            for sg in (-1, 1):
                q = []
                for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    s = [0, 0, 0]
                    s[ax], s[b], s[c] = sg, u, v
                    q.append(vid[(idx(s), ax)])
                if sg < 0:
                    q = q[::-1]
                T += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
                F += [(ax, sg)] * 2
            for u in (-1, 1):                       # the edges that run along ax
                for v in (-1, 1):
                    e = []
                    for w in (-1, 1):
                        s = [0, 0, 0]
                        s[ax], s[b], s[c] = w, u, v
                        e.append((vid[(idx(s), b)], vid[(idx(s), c)]))
                    q = [e[0][0], e[1][0], e[1][1], e[0][1]]
                    pa = P[q]
                    if np.cross(pa[1] - pa[0], pa[2] - pa[0]) @ pa.mean(0) < 0:
                        q = q[::-1]
                    T += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
                    F += [(9, 0)] * 2
        for k in range(8):
            q = [vid[(k, 0)], vid[(k, 1)], vid[(k, 2)]]
            pa = P[q]
            if np.cross(pa[1] - pa[0], pa[2] - pa[0]) @ S[k] < 0:
                q = q[::-1]
            T.append(tuple(q)); F.append((9, 0))
        T = np.array(T)
        W = np.asarray(at, float) + P @ R
        ax = np.abs(N).argmax(1)
        uv = np.stack([np.where(ax == 0, P[:, 2], P[:, 0]), np.where(ax == 1, P[:, 2], P[:, 1])], 1)
        if self.lod and max(size) < 0.12:           # (far off: the plain sides)
            T, F = T[[i for i, f in enumerate(F) if f[0] != 9]], [f for f in F if f[0] != 9]
        groups = {}
        for i, f in enumerate(F):
            m = mat
            for a, s, mm in face or ():
                if f == (a, s):
                    m = mm
            groups.setdefault(m, []).append(i)
        for m, ids in groups.items():
            use, inv = np.unique(T[ids], return_inverse=True)
            self.add(W[use], inv.reshape(-1, 3), m, uv[use] / TILE.get(m[0], 1), (N @ R)[use])

    def plate(self, outline, at, n, mat, up=(0, 1, 0), thick=0.004, bevel=0.002, side=None, back=False, uv=None, face=True, rot=None):
        """A flat piece of any outline (right, up; anticlockwise as seen) that faces n: its front `thick` before `at`."""
        r, u, n = basis(n, up) if rot is None else rot
        o = np.asarray(outline, float)
        if (o[:, 0] * np.roll(o[:, 1], -1) - np.roll(o[:, 0], -1) * o[:, 1]).sum() < 0:
            o = o[::-1]
        at = np.asarray(at, float)
        e = np.roll(o, -1, 0) - o
        en = unit(np.stack([e[:, 1], -e[:, 0]], 1))
        vn = unit(en + np.roll(en, 1, 0))
        k = 1 / np.clip((vn * en).sum(1), 0.45, 1)
        inn = o - vn * (bevel * k)[:, None]
        lift = lambda q, h: at + q[:, :1] * r + q[:, 1:] * u + n * h
        if face:
            tri = geometry.tessellate_polygon([[Vector((*p, 0)) for p in inn]])
            self.add(lift(inn, thick), tri, mat, (inn / TILE.get(mat[0], 1)) if uv is None else uv(inn), np.broadcast_to(n, (len(inn), 3)), toward=at + n * 9)
        if thick > 0:
            ring = np.stack([lift(inn, thick), lift(o, thick - bevel), lift(o, 0)], 1)
            i = [0, 1, 2] if self.lod < 2 else [0, 2]
            self.grid(ring[:, i], side or mat, close=(True, False), away=at - n * 0.0 + n * thick * 0.3)
        return lift

    def text(self, s, at, n, size, mat, depth=0.003, font='C:/Windows/Fonts/segoesc.ttf', up=(0, 1, 0), slant=0.0):
        """Lettering of cast metal."""
        if self.lod:
            return
        import bpy
        c = bpy.data.curves.new('t', 'FONT')
        c.body, c.size, c.extrude, c.bevel_depth, c.resolution_u, c.align_x, c.align_y, c.shear = s, size, depth / 2, 0, 1, 'CENTER', 'CENTER', slant
        try:
            c.font = bpy.data.fonts.load(font, check_existing=True)
        except RuntimeError:
            pass
        o = bpy.data.objects.new('t', c)
        bpy.context.scene.collection.objects.link(o)
        m = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        m.calc_loop_triangles()
        P = np.array([v.co[:] for v in m.vertices])
        T = np.array([t.vertices[:] for t in m.loop_triangles])
        o.to_mesh_clear()
        bpy.data.objects.remove(o)
        if not len(P):
            return
        keep = P[T][:, :, 2].max(1) > -depth / 2 + 1e-5         # (not its back)
        r, u, n = basis(n, up)
        self.add(np.asarray(at, float) + P[:, :1] * r + P[:, 1:2] * u + (P[:, 2:] + depth / 2) * n, T[keep], mat, P[:, :2] / TILE.get(mat[0], 1))

    # -------------------------------------------------- where is it
    def bvh(self):
        n = len(self.items)
        if self._n != n:
            Q, F, o = [], [], 0
            for it in self.items:
                Q += [Vector(p) for p in it['P']]
                F += [tuple(int(i) + o for i in t) for t in it['T']]
                o += len(it['P'])
            self._bvh, self._n = BVHTree.FromPolygons(Q, F, epsilon=0.0), n
        return self._bvh

    def hit(self, o, d=(0, 0, 1), far=3.0):
        """The first thing built so far that a ray meets: (point, normal towards where it came from)."""
        d = unit(d)
        h = self.bvh().ray_cast(Vector(o), Vector(d), far)
        if h[0] is None:
            raise ValueError('%s: nothing at %s along %s' % (self.model, np.round(o, 3), np.round(d, 2)))
        n = np.array(h[1][:])
        return np.array(h[0][:]), n if n @ d < 0 else -n

    def face(self, x, y, z=0.2):
        """On the dashboard, looked at from behind."""
        return self.hit((x, y, z))

    # -------------------------------------------------- pictures
    def uv(self, name, a, b):
        """Sheet coordinates of the point (a, b) of a picture: -1..1 to its right and up."""
        i, (W, H) = SHEET['items'][name], SHEET['size']
        a, b = np.asarray(a, float), np.asarray(b, float)
        return np.stack([(i['x'] + (a + 1) / 2 * i['w']) / W, (i['y'] + (1 - b) / 2 * i['h']) / H], -1)

    def picture(self, name, at, n, w, h=None, up=(0, 1, 0), slot='print', lift=0.0006, crop=None, bend=0.0):
        """A picture as a flat sheet w wide. `crop`: (x0, x1, y0, y1) of it, -1..1."""
        i = SHEET['items'][name]
        x0, x1, y0, y1 = crop or (-1, 1, -1, 1)
        h = h or w * i['h'] * (y1 - y0) / (i['w'] * (x1 - x0))
        r, u, n = basis(n, up)
        k = 5 if bend else 2
        s = np.linspace(-1, 1, k)
        P = [np.asarray(at, float) + n * (lift + bend * (1 - a * a)) + r * a * w / 2 + u * b * h / 2 for a in s for b in (-1, 1)]
        T = [t for j in range(k - 1) for t in ((j * 2, j * 2 + 2, j * 2 + 3), (j * 2, j * 2 + 3, j * 2 + 1))]
        W = [self.uv(name, x0 + (x1 - x0) * (a + 1) / 2, y0 + (y1 - y0) * (b + 1) / 2) for a in s for b in (-1, 1)]
        self.add(P, T, ('dial', slot), W, N=None if bend else np.broadcast_to(n, (len(P), 3)), toward=np.asarray(at, float) + n)

    def dial(self, name, at, n, r, bezel=0.008, deep=0.010, rim=('chrome', 'chrome'), up=(0, 1, 0), value=None, needle=None, moves=None, needle_mat=('plastic', 'red'), cup=None, glass_ring=None):
        """A round instrument: its face `deep` behind the front edge of its bezel. `value`: where the needle stands (0..1); `moves`: the name of what turns it."""
        rt, u, n = basis(n, up)
        at = np.asarray(at, float)
        s = self.seg(36, 10)
        a = np.linspace(0, 2 * np.pi, s, endpoint=False)
        ring = np.stack([np.cos(a), np.sin(a)], 1)
        P = np.concatenate([at + (ring[:, :1] * rt + ring[:, 1:] * u) * r, [at]])
        self.add(P, [(i, (i + 1) % s, s) for i in range(s)], ('dial', 'lit'), np.concatenate([self.uv(name, ring[:, 0] * 0.985, ring[:, 1] * 0.985), [self.uv(name, 0, 0)]]), N=np.broadcast_to(n, P.shape), toward=at + n)
        b = bezel
        self.lathe([(r + b, -0.002), (r + b, deep * 0.6), (r + b * 0.75, deep), (r + b * 0.3, deep * 1.05), (r + 0.0005, deep * 0.75)], at, n, rim, seg=36, up=up)
        self.lathe([(r + 0.0006, deep * 0.76), (r, 0.0)], at, n, cup or ('plastic', 'black'), seg=36, up=up)
        info = SHEET['items'][name].get('needle')
        if info and value is not None and not self.tiny(r * 1.2):
            self.needle(at + n * 0.003 + u * (0 if len(info) > 2 else -0.3 * r), n, up, r * (0.82 if len(info) > 2 else 1.05), info, value, moves, needle_mat)

    def needle(self, at, n, up, long, sweep, value, moves=None, mat=('plastic', 'red'), wide=0.0022, tail=0.18, hub=0.0065):
        rt, u, n = basis(n, up)
        at = np.asarray(at, float)
        ang = math.radians(sweep[0] + (sweep[1] - sweep[0]) * (0 if moves else value))
        d, w = rt * math.sin(ang) + u * math.cos(ang), rt * math.cos(ang) - u * math.sin(ang)
        was = self.part
        if moves and self.lod == 0:
            self.part = 'n:' + moves
            self.meta['needles'][moves] = dict(at=[round(float(v), 5) for v in at], axis=[round(float(v), 5) for v in n], sweep=math.radians(sweep[1] - sweep[0]), max=sweep[2] if len(sweep) > 2 else 1, rest=value)
        elif moves and self.lod:
            self.part = was
        a, b = -long * tail, long
        P = [at + d * a + w * wide, at + d * a - w * wide, at + d * b - w * wide * 0.35, at + d * b + w * wide * 0.35, at + n * 0.0014 + d * a, at + n * 0.0014 + d * b * 0.98]
        self.add(P, [(0, 4, 5), (0, 5, 3), (1, 2, 5), (1, 5, 4)], mat, np.zeros((6, 2)), away=at - n * 0.05)
        self.lathe([(hub, -0.0005), (hub, 0.002), (hub * 0.7, 0.0034), (0, 0.004)], at, n, ('plastic', 'black'), seg=12)
        self.part = was

    # -------------------------------------------------- small hardware
    def knob(self, at, n, r=0.011, long=0.016, mat=('plastic', 'knob'), stem=0.010, label=None, ring=True, seg=14, below=0.022, label_w=0.030):
        """A pull knob on its stem."""
        if self.tiny(r * 3):
            return
        n = unit(n)
        at = np.asarray(at, float)
        if ring:
            self.lathe([(r * 1.05, 0), (r * 1.05, 0.0015), (r * 0.6, 0.003), (0.003, 0.003)], at, n, ('chrome', 'chrome'), seg=seg)
        self.lathe([(0.0032, 0), (0.0032, stem)], at, n, ('chrome', 'chrome'), seg=8)
        self.lathe([(r * 0.55, stem), (r * 0.92, stem + long * 0.25), (r, stem + long * 0.55), (r * 0.9, stem + long * 0.85), (r * 0.6, stem + long), (0, stem + long * 1.02)], at, n, mat, seg=seg)
        if label:
            _, u, _ = basis(n)
            self.picture(label, at - u * below, n, label_w, lift=0.001)

    def dome(self, at, n, r, h, mat, seg=16):
        a = np.linspace(0, np.pi / 2, self.seg(6, 3) + 1)
        self.lathe([(r * math.cos(t), h * math.sin(t)) for t in a], at, n, mat, seg=seg)

    def screw(self, at, n, r=0.0035):
        if self.lod == 0:
            self.lathe([(r, 0), (r * 0.75, r * 0.45), (0, r * 0.6)], at, n, ('chrome', 'chrome'), seg=7)

    def bez(self, at, n, w, h, mat=('chrome', 'chrome'), r=0.004, corner=0.01, up=(0, 1, 0)):
        """A bar bent round a rectangle: a frame."""
        rt, u, n = basis(n, up)
        o, _ = fillet([(-w / 2, -h / 2, corner), (w / 2, -h / 2, corner), (w / 2, h / 2, corner), (-w / 2, h / 2, corner)], self.seg(3, 1), True)
        self.tube(np.asarray(at, float) + o[:, :1] * rt + o[:, 1:] * u, r, mat, sides=6, closed=True)

    # -------------------------------------------------- upholstery
    def cushion(self, prof, x0, x1, end=0.035, zones=(), base=('vinyl', 'seat'), crown=0.008, sag=(), taper=None, caps=True, step=0.075, seg=3, seams_x=(), dx=0.12):
        """
        An upholstered piece: a profile (z, y, r) run across the car from x0 to x1 with rounded ends.
        zones: dict(s=(from, to) along the profile in m, x=(from, to), mat, w=width of a roll, deep, dir 'x' (rolls side by side) or 's', pipe=slot)
        sag: (x, s, how deep, how wide): where people have sat. taper(s): how wide it is there (1 = all).
        Returns surf(x, s) -> points, normals.
        """
        pts, _ = fillet(prof, self.seg(seg, 2))
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        total = L[-1]
        area = (pts[:, 0] * np.roll(pts[:, 1], -1) - np.roll(pts[:, 0], -1) * pts[:, 1]).sum()
        fine = np.linspace(0, total, 400)
        q = np.stack([np.interp(fine, L, pts[:, k]) for k in (0, 1)], 1)
        t = unit(np.gradient(q, axis=0))
        nn = np.stack([t[:, 1], -t[:, 0]], 1) * (1 if area > 0 else -1)
        k = np.ones(9) / 9                                       # (soft: the stuffing rounds what the pattern makes straight)
        nn = unit(np.stack([np.convolve(np.pad(nn[:, j], 4, 'edge'), k, 'valid') for j in (0, 1)], 1))
        at = lambda s: np.stack([np.interp(s, fine, q[:, 0]), np.interp(s, fine, q[:, 1])], -1)
        nor = lambda s: unit(np.stack([np.interp(s, fine, nn[:, 0]), np.interp(s, fine, nn[:, 1])], -1))
        zs = []
        for z in zones:
            z = dict(z)
            z['s'] = tuple(total + v if v < 0 else v for v in z['s'])
            z['x'] = z.get('x') or (x0, x1)
            n = z.get('w')
            z['n'] = max(1, int(round(((z['x'][1] - z['x'][0]) if z.get('dir', 'x') == 'x' else (z['s'][1] - z['s'][0])) / n))) if n else 0
            zs.append(z)
        flat = self.lod > 0

        def puff(x, s):
            u = np.clip((x - x0) / (x1 - x0), 0, 1)
            d = crown * (1 - (2 * u - 1) ** 6)
            for z in zs:
                (xa, xb), (sa, sb) = z['x'], z['s']
                inn = (x > xa - 1e-6) & (x < xb + 1e-6) & (s > sa - 1e-6) & (s < sb + 1e-6)
                edge = np.minimum(np.minimum(x - xa, xb - x), np.minimum(s - sa, sb - s))
                if z['n'] and not flat:
                    way = z.get('dir', 'x')
                    f = ((x - xa) / (xb - xa) if way == 'x' else (s - sa) / (sb - sa)) * z['n']
                    f = np.abs(2 * (f - np.floor(np.clip(f, 0, z['n'] - 1e-9))) - 1)
                    roll = np.sqrt(np.clip(1 - np.clip(f, 0, 1) ** 2.4, 0, 1))
                    other = np.minimum(s - sa, sb - s) if way == 'x' else np.minimum(x - xa, xb - x)
                    k = smooth(0, 0.03, other)
                    d = d + inn * (z.get('deep', 0.006) * (roll * k - 0.55 * k) - 0.002)
                elif not flat:
                    d = d + inn * z.get('deep', 0.0) * (1 - np.exp(-np.maximum(edge, 0) / 0.02))
            for (sx, ss, a, r) in sag:
                d = d - a * np.exp(-(((x - sx) / (r * 1.25)) ** 2 + ((s - ss) / r) ** 2))
            return d

        def surf(x, s, inset=0.0, xe=None):
            x, s = np.broadcast_arrays(np.asarray(x, float), np.asarray(s, float))
            p, m = at(s), nor(s)
            d = puff(x, s) - inset
            X = x if xe is None else np.broadcast_to(xe, x.shape)
            if taper:
                mid = (x0 + x1) / 2
                X = mid + (X - mid) * np.vectorize(taper)(s / total)
            zy = p + m * d[..., None]
            return np.stack([X, zy[..., 1], zy[..., 0]], -1), np.stack([np.zeros_like(X), m[..., 1], m[..., 0]], -1)

        # where the corners go: close together only along the rolls
        ss = [0, total] + [v for z in zs for v in z['s']]
        common = [x0 + end, x1 - end] + [v for z in zs for v in z['x']] + list(np.arange(x0 + end, x1 - end, dx * (1, 2, 4)[self.lod]))
        for z in zs:
            if z['n'] and not flat:
                if z.get('dir', 'x') == 'x':
                    ss += [z['s'][0] + 0.014, z['s'][0] + 0.03, z['s'][1] - 0.014, z['s'][1] - 0.03]
                else:
                    a, b = z['s']
                    ss += [a + (b - a) * (i + f) / z['n'] for i in range(z['n']) for f in (0, 0.13, 0.5, 0.87)]
                    common += [z['x'][0] + 0.014, z['x'][0] + 0.03, z['x'][1] - 0.014, z['x'][1] - 0.03]
        ss += list(L) + list(np.arange(0, total, step * (1, 2.2, 4)[self.lod]))
        tidy = lambda v, lo, hi, eps: (lambda u: u[np.concatenate([[True], np.diff(u) > eps])])(np.unique(np.clip(v, lo, hi)))
        S = tidy(ss, 0, total, 0.004)
        ph = np.linspace(0, np.pi / 2, self.seg(3, 2) + 1)[1:]
        mats = [base]
        for z in zs:
            m = z.get('mat', base)
            if flat and z['n'] and z.get('dir', 'x') == 'x' and m[0] in ('vinyl', 'pad'):
                m = ('pleat', m[1], z['w'])
            z['m'] = m
            if m not in mats:
                mats.append(m)
        mid = np.array([(x0 + x1) / 2, pts[:, 1].mean(), pts[:, 0].mean()])
        cuts = sorted({0.0, total} | {round(float(v), 6) for z in zs if z['n'] and not flat for v in z['s']})
        ends = {0: [], -1: []}
        for lo, hi in zip(cuts, cuts[1:]):
            Sk = np.unique(np.concatenate([[lo], S[(S > lo + 0.003) & (S < hi - 0.003)], [hi]]))
            marks = list(common)
            for z in zs:
                if z['n'] and not flat and z.get('dir', 'x') == 'x' and z['s'][0] < hi - 1e-4 and z['s'][1] > lo + 1e-4:
                    a, b = z['x']
                    marks += [a + (b - a) * (i + f) / z['n'] for i in range(z['n']) for f in (0, 0.13, 0.5, 0.87)]
            X = tidy(marks, x0 + end, x1 - end, 0.002)
            xe = np.concatenate([(x0 + end - end * np.sin(ph))[::-1], X, x1 - end + end * np.sin(ph)])
            xi = np.concatenate([np.full(len(ph), x0 + end), X, np.full(len(ph), x1 - end)])
            ins = np.concatenate([(end * (1 - np.cos(ph)))[::-1], np.zeros(len(X)), end * (1 - np.cos(ph))])
            P, _ = surf(xi[:, None], Sk[None], ins[:, None], xe[:, None])
            for e in ends:
                ends[e].append(P[e] if not ends[e] else P[e][1:])
            cx, cs = (xe[1:] + xe[:-1]) / 2, (Sk[1:] + Sk[:-1]) / 2
            cells, cav = np.zeros((len(cx), len(cs)), int), np.ones((len(xe), len(Sk)))
            for z in zs:
                sel = (cx[:, None] > z['x'][0]) & (cx[:, None] < z['x'][1]) & (cs[None] > z['s'][0]) & (cs[None] < z['s'][1])
                cells[sel] = mats.index(z['m'])
                if z['n'] and not flat and sel.any():
                    way = z.get('dir', 'x')
                    a, b = z['x'] if way == 'x' else z['s']
                    v = xe if way == 'x' else Sk
                    f = np.abs((v - a) / (b - a) * z['n'] - np.round((v - a) / (b - a) * z['n']))
                    k = np.where((v > a - 1e-6) & (v < b + 1e-6) & (f < 0.02), 0.45, 1.0)
                    cav *= k[:, None] if way == 'x' else k[None]
            uv = np.stack(np.broadcast_arrays(xe[:, None], Sk[None]), 2)
            for i, m in enumerate(mats):                          # (one material at a time where the picture has a width of its own)
                if (cells == i).any():
                    self.grid(P, [m[:2] if j == i else None for j in range(len(mats))], away=mid, cells=cells, cav=cav, uv=uv, tile=m[2] if len(m) > 2 else None)
        if caps:
            for e, sx in ((0, -1), (-1, 1)):
                ring = np.concatenate(ends[e])
                tri = geometry.tessellate_polygon([[Vector((p[2], p[1], 0)) for p in ring]])
                self.add(ring, tri, base, ring[:, [2, 1]] / TILE[base[0]], np.broadcast_to((sx, 0, 0), ring.shape), toward=ring.mean(0) + V(sx, 0, 0) * 9)
        for z in zs:
            if z.get('pipe') and not self.lod > 1:
                self.welt(surf, z['x'], z['s'], (z.get('pipe_mat') or 'vinyl', z['pipe']), z.get('sides', 'xXsS'), r=z.get('pipe_r', 0.0034))
        for x in seams_x:
            self.seam(surf, x, None, (0.02, total - 0.02))
        surf.total = total
        return surf

    def welt(self, surf, xs, ss, mat, sides='xXsS', r=0.0034):
        """Piping round a panel of a cushion: x, X its two sides, s, S its near and far end."""
        if self.tiny(0.05 if r > 0.003 else 0.02):
            return
        k = (1, 2)[min(self.lod, 1)]
        for c, x in (('x', xs[0]), ('X', xs[1])):
            if c in sides:
                s = np.linspace(ss[0], ss[1], max(3, int((ss[1] - ss[0]) / 0.028 / k)))
                P, N = surf(x, s)
                self.tube(P + N * r * 0.5, r, mat, sides=6, caps=False)
        for c, s in (('s', ss[0]), ('S', ss[1])):
            if c in sides:
                x = np.linspace(xs[0], xs[1], max(3, int((xs[1] - xs[0]) / 0.06 / k)))
                P, N = surf(x, s)
                self.tube(P + N * r * 0.5, r, mat, sides=6, caps=False)

    def seam(self, surf, x, s, span, slot='seat', w=0.014):
        """A double-stitched seam on a cushion, along s at x, or along x at s."""
        if self.lod:
            return
        n = max(3, int((span[1] - span[0]) / 0.03))
        t = np.linspace(span[0], span[1], n)
        rows = []
        for o in (-w / 2, 0, w / 2):
            P, N = surf(x + o, t) if s is None else surf(t, s + o)
            rows.append(P + N * (0.0012 if o == 0 else 0.0004))
        P = np.stack(rows, 1)
        u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P[:, 1], axis=0), axis=1))]) / TILE['seam']
        uv = np.stack(np.broadcast_arrays(u[:, None], np.array([0, 0.5, 1.0])[None]), 2)
        N0 = surf(x, t)[1] if s is None else surf(t, s)[1]
        self.grid(P, ('seam', slot), toward=P.reshape(-1, 3).mean(0) + N0.mean(0) * 3, uv=uv, tile=1)

    # -------------------------------------------------- walls
    def card(self, s, za, zb, X, curves, bands, nz=22, edge=0.018, strips=(), pad=0.0):
        """
        The lining of a door or a side (s: 1 the left, -1 the right). za(y), zb(y): its rear and front edge; X(y, z): how far out it stands.
        curves: heights over 0..1 along its length, from the bottom to the top; bands: what is between them, dict(mat, puff, w, deep, n).
        strips: (curve number, r, mat[, height]) mouldings along the curves. Returns at(f, y) -> the point there and which way it faces.
        """
        cz = lambda c: c if callable(c) else (lambda f, c=c: np.full_like(np.asarray(f, float), c))
        cs = [cz(c) for c in curves]
        f0 = np.linspace(0, 1, self.seg(nz, 4) + 1)

        def point(f, y, out=0.0):
            f, y = np.broadcast_arrays(np.asarray(f, float), np.asarray(y, float))
            a, b = np.vectorize(za)(y), np.vectorize(zb)(y)
            z = a + (b - a) * f
            x = np.vectorize(X)(y, z) - out
            return np.stack([s * x, y, z], -1)
        inward = V(-s * 9, 0.75, 0)
        rows = []
        for k, b in enumerate(bands):
            f, nv = f0, self.seg(b.get('n', 4), 1)
            roll, w = None, b.get('w')
            t = np.linspace(0, 1, nv + 1)
            if w and not self.lod:
                m = max(1, int(round((zb(1.0) - za(1.0)) / w))) if b.get('dir', 'z') == 'z' else b.get('rolls', 4)
                q = np.unique(np.concatenate([[(i + o) / m for o in (0, 0.13, 0.5, 0.87)] for i in range(m)] + [[1.0]]))
                g = lambda v: np.sqrt(np.clip(1 - np.abs(2 * ((v * m) % 1) - 1) ** 2.4, 0, 1)) * (np.abs(v * m - np.round(v * m)) > 1e-6)
                if b.get('dir', 'z') == 'z':
                    f, roll = q, g(q)[:, None]
                else:
                    t, roll = q, g(q)[None]
            t = np.unique(np.concatenate([t, [0.06, 0.94]])) if b.get('puff') and not self.lod else t
            y0, y1 = cs[k](f)[:, None], cs[k + 1](f)[:, None]
            Y = y0 + (y1 - y0) * t[None]
            out = np.zeros_like(Y)
            if b.get('puff'):
                e = np.minimum(np.minimum(t, 1 - t)[None] * (y1 - y0), np.minimum(f, 1 - f)[:, None] * 0.9)
                out += b['puff'] * (1 - np.exp(-e / 0.02))
            if roll is not None:
                e = np.minimum(t, 1 - t)[None] * (y1 - y0) if b.get('dir', 'z') == 'z' else np.minimum(f, 1 - f)[:, None] * 0.9
                out += b.get('deep', 0.006) * roll * smooth(0, 0.02, e)
            m = b['mat']
            P = point(f[:, None], Y, out)
            cav = np.ones(Y.shape)
            if roll is not None:
                cav = np.where(np.broadcast_to(roll, Y.shape) < 0.02, 0.45, 1.0)
            flat = self.lod and w and b.get('dir', 'z') == 'z'
            uv = None
            if flat:
                uv = np.stack(np.broadcast_arrays(P[..., 2], P[..., 1]), 2)
            self.grid(P, ('pleat', m[1]) if flat else m, toward=inward, cav=cav, uv=uv, tile=w if flat else None, swap=b.get('swap', False))
            rows.append((cs[k], cs[k + 1]))
        # the edge, turned back to the metal
        bot, top = cs[0](f0), cs[-1](f0)
        ny = self.seg(8, 3)
        side = lambda f: [(f, y) for y in np.linspace(float(cs[0](np.array([f]))[0]), float(cs[-1](np.array([f]))[0]), ny)]
        loop = [(f, y) for f, y in zip(f0, bot)] + side(1.0)[1:-1] + [(f, y) for f, y in zip(f0[::-1], top[::-1])] + side(0.0)[1:-1][::-1]
        loop = np.array(loop)
        P0 = point(loop[:, 0], loop[:, 1])
        c = P0.mean(0)
        d = unit((P0 - c) * V(0, 1, 1))
        ring = np.stack([P0, P0 + d * 0.004 + V(s * 0.004, 0, 0), P0 + d * 0.005 + V(s * edge, 0, 0)], 1)
        self.grid(ring, bands[0]['mat'] if not pad else ('vinyl', 'card'), close=(True, False), away=c + V(s * edge, 0, 0))
        for st in strips:
            k, r, mt = st[:3]
            if self.tiny(r * 12):
                continue
            f = np.linspace(0.004, 0.996, self.seg(nz, 4) + 1)
            self.tube(point(f, cs[k](f), 0.001), r, mt, sides=6, flat=(0.55, st[3] if len(st) > 3 else 1.0), up=(0, 1, 0), caps=False)

        def at(f, y):
            p = point(f, y)
            q = point(np.asarray(f) + 0.01, y)
            w = point(f, np.asarray(y) + 0.01)
            n = unit(np.cross(q - p, w - p))
            return p, -n if n[0] * -s < 0 else n
        return at
