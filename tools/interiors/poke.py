"""Where the car's own body comes through its new cabin: what somebody sitting in it sees of the metal below the windows and of the roof, by rays from where heads are."""
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HEAD = {'taxi': (.42, 1.39, .06), 'cabrio': (.42, 1.39, .06), 'sedan': (.42, 1.278, .04), 'coupe': (.42, 1.278, .04), 'police': (.42, 1.278, .04), 'muscle': (.38, 1.128, -.07), 'volga': (.41, 1.368, .39), 'chevy': (.44, 1.348, .20), 'm715': (.42, 1.765, -.065)}


def report(model, items, shell, n=9000):
    P = [Vector(p) for i in items if not i['part'].startswith('n:') and i['part'] != 'wheel' for p in i['P']]
    T, o = [], 0
    for i in items:
        if i['part'].startswith('n:') or i['part'] == 'wheel':
            continue
        T += [tuple(int(k) + o for k in t) for t in i['T']]
        o += len(i['P'])
    cabin = BVHTree.FromPolygons(P, T, epsilon=0.0)
    k = np.arange(n) + 0.5
    y = 1 - 2 * k / n
    r, a = np.sqrt(1 - y * y), np.pi * (1 + 5 ** 0.5) * k
    D = np.stack([r * np.cos(a), y, r * np.sin(a)], 1)
    x, y0, z = HEAD[model]
    N, seen, holes = shell.normal.mean(1) if shell.normal.ndim == 3 else shell.normal, {}, {}
    for e, name in (((x, y0, z), 'driver'), ((-x, y0, z), 'passenger'), ((x * .9, y0 - .05, z - .75), 'rear')):
        for d in D:
            v = Vector(d)
            c, g, s = cabin.ray_cast(e, v, 6)[3] or 99, shell.window.ray_cast(e, v, 6)[3] or 99, shell.tree.ray_cast(e, v, 6)
            sd = s[3] or 99
            if min(c, g) < sd - 0.0005:
                continue
            if sd > 90:
                if d[1] < -0.05:
                    holes.setdefault((name, tuple(np.round(np.array(e) + d * 1.0, 1))), []).append(1)
                continue
            if sd > 2.6 and d[1] > -0.12:
                continue
            q = s[0]
            if shell.group[s[2]] == 3 or (model in ('taxi', 'cabrio') and (q.y > 1.0 or shell.group[s[2]] > 9)):      # (its own bright work; an open car's outside)
                continue
            key = tuple(round(v * 10) / 10 for v in q)
            seen.setdefault(key, []).append((name, int(shell.group[s[2]]), tuple(round(v, 3) for v in q)))
    tot = sum(len(v) for v in seen.values())
    print('%s: body seen from inside on %d of %d rays; open to nothing on %d' % (model, tot, 3 * n, sum(len(v) for v in holes.values())))
    import os
    if os.environ.get('LOW'):
        seen = {k: v for k, v in seen.items() if k[1] < float(os.environ['LOW'])}
    for k, v in sorted(seen.items(), key=lambda q: -len(q[1]))[:14]:
        print('   ', k, len(v), sorted({q[0] for q in v}), 'groups', sorted({q[1] for q in v}), 'e.g.', v[0][2])


def outside(model, lods, shell, reach=0.07):
    """The other way about: what somebody beside, in front of, behind or over the car sees of the cabin in front of its own metal."""
    N = shell.normal.mean(1) if shell.normal.ndim == 3 else shell.normal
    for lod, items in enumerate(lods):
        P, T, who, o = [], [], [], 0
        for i in items:
            P += [Vector(p) for p in i['P']]
            T += [tuple(int(k) + o for k in t) for t in i['T']]
            who += [i['part']] * len(i['T'])
            o += len(i['P'])
        cabin, found, rays = BVHTree.FromPolygons(P, T, epsilon=0.0), {}, 0
        ways = [((s * 3, dy, dz), 'side') for s in (1, -1) for dy in (-0.3, 0.3, 1.2) for dz in (-1.2, 0, 1.2)] + [((dx, 2.0, dz), 'over') for dx in (-1.5, 0, 1.5) for dz in (-2.5, 2.5)]
        for w, name in ways:
            w = Vector(w).normalized()
            a = Vector((0, 0, 1)) if name == 'side' else Vector((1, 0, 0))
            b = w.cross(a).normalized()
            a = b.cross(w)
            for u in np.arange(-2.4, 2.4, 0.03):
                for v in np.arange(-1.3, 1.3, 0.03):
                    q = Vector((0, 0.9, 0)) + a * u + b * v + w * 4
                    c = cabin.ray_cast(q, -w, 8)
                    if c[0] is None:
                        continue
                    rays += 1
                    m = shell.all.ray_cast(q, -w, 8)
                    if m[0] is None or m[3] <= c[3] + 0.0005 or m[3] > c[3] + reach:
                        continue
                    if m[2] < len(N) and Vector(N[m[2]]).dot(w) < 0.15:      # (the inner side of the far wall, seen through a window)
                        continue
                    key = tuple(round(k * 10) / 10 for k in c[0])
                    found.setdefault(key, []).append((who[c[2]], tuple(round(k, 3) for k in c[0]), round(m[3] - c[3], 3)))
        n = sum(len(v) for v in found.values())
        print('%s LOD%d: cabin outside the metal on %d of %d rays' % (model, lod, n, rays))
        for k, v in sorted(found.items(), key=lambda q: -len(q[1]))[:9]:
            print('   ', k, len(v), v[0])
