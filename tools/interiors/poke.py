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
