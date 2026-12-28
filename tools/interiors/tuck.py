"""Corners of a cabin that have come out through the car's metal, seen from outside: put back just under it."""
import numpy as np
from mathutils import Vector


def around(n=26):
    a = np.arange(n) * 2.39996
    h = np.radians(np.linspace(4, 78, n))
    return [Vector((6 * np.cos(q) * np.sin(p), 1 + 6 * np.sin(q), 6 * np.cos(q) * np.cos(p))) for p, q in zip(a, h)]


def out(items, shell, reach=0.05):
    """(item, corner, nearest metal, towards the eye) for every corner that somebody walking round the car sees with nothing in front of it."""
    cams, bad = around(), []
    for it in items:
        if it.get('skin'):                                     # (the lining of the roof and the frames is the metal's own skin already)
            continue
        P = it['P']
        key = np.round(P * 2000).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        same = {}
        for i, k in enumerate(inv.reshape(-1)):
            same.setdefault(k, []).append(i)
        for j, i in enumerate(first):
            p = Vector(P[i])
            loc, _, _, d = shell.tree.find_nearest(p, reach)
            if loc is None:
                continue
            for c in cams:
                w = (c - p).normalized()
                if shell.all.ray_cast(p + w * 0.0015, w, 7.0)[0] is None:
                    bad.append((it, same[j], loc, w, d))
                    break
    return bad


def tuck(items, shell, deep=0.006):
    n = left = 0
    where = {}
    for it, idx, loc, w, d in out(items, shell):
        p = Vector(it['P'][idx[0]])
        o = p - loc
        if d > 1e-5 and o.dot(w) > 0:
            it['P'][idx] = np.array(loc - o.normalized() * deep)
            n += 1
        else:
            left += 1
        k = tuple(np.round(np.array(p), 1))
        where[k] = where.get(k, 0) + 1
    return n, left, sorted(where.items(), key=lambda q: -q[1])[:8]
