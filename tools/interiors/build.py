"""Builds one car's cabin: the shapes (cars.py), the light that reaches each corner of them, assets/interiors/<car>.bin.gz, and with `blend` a Blender file.

    blender -b --factory-startup --python tools/interiors/build.py -- <car> [fast] [blend <folder>]          (all of them side by side: build.sh)
"""
import gzip, json, os, struct, sys, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from shellinfo import Shell
from kit import Cab, SLOTS
import cars, kit
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'assets', 'interiors'))


def sphere(n):
    k = np.arange(n) + 0.5
    y = 1 - 2 * k / n
    r = np.sqrt(1 - y * y)
    a = np.pi * (1 + 5 ** 0.5) * k
    return np.stack([r * np.cos(a), y, r * np.sin(a)], 1)


def tree(tris):
    P = np.concatenate(tris).reshape(-1, 3)
    return BVHTree.FromPolygons([Vector(p) for p in P], [(i, i + 1, i + 2) for i in range(0, len(P), 3)], epsilon=0.0)


def light(items, shell, rays, reach=0.30):
    """For every corner: how open it is close by (1 = nothing within reach), and how much of the sky it sees through the windows."""
    T = [it['P'][it['T']] for it in items] + [shell.solid]
    bvh = tree(T)
    D = sphere(rays)
    DV = [Vector(d) for d in D]
    sky = 0.35 + 0.65 * np.clip(D[:, 1] * 1.4 + 0.35, 0, 1)
    cast = bvh.ray_cast
    for it in items:
        P, N = it['P'], it['N']
        key = np.round(np.concatenate([P * 2000, N * 12], 1)).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1)
        a, s = np.zeros(len(first)), np.zeros(len(first))
        for j, i in enumerate(first):
            n = N[i]
            w = D @ n
            o = Vector(P[i] + n * 0.0025)
            wa = wo = ws = 0.0
            for k in np.nonzero(w > 0.06)[0]:
                c = w[k]
                wa += c
                h = cast(o, DV[k], 14.0)
                if h[0] is None:
                    ws += c * sky[k]
                    wo += c
                elif h[3] > reach:
                    wo += c
                else:
                    wo += c * (h[3] / reach) ** 0.7
            a[j], s[j] = wo / (wa + 1e-9), ws / (wa + 1e-9)
        it['ao'], it['sky'] = a[inv] * it['cav'], np.minimum(s + 0.22 * np.maximum(0, -N[first, 1]), 1)[inv]          # (and what the seats and the ground throw back up)


def pack(cab, lods, path):
    head, blob, off = dict(cab.meta, slots=SLOTS, lods=[]), [], 0

    def put(a):
        nonlocal off
        b = a.tobytes()
        b += b'\0' * (-len(b) % 4)
        blob.append(b)
        off += len(b)
        return off - len(b)
    for items in lods:
        parts = {}
        for it in items:
            parts.setdefault(it['part'], []).append(it)
        L = {}
        for name, its in parts.items():
            its.sort(key=lambda i: i['layer'])
            P, N = np.concatenate([i['P'] for i in its]), np.concatenate([i['N'] for i in its])
            uv = np.concatenate([i['uv'] * (16 if i['layer'] == 31 else 1) for i in its])
            lay = np.concatenate([np.full(len(i['P']), i['layer']) for i in its])
            slot = np.concatenate([np.full(len(i['P']), i['slot']) for i in its])
            ao, sky = np.concatenate([i['ao'] for i in its]), np.concatenate([i['sky'] for i in its])
            o, T = 0, []
            for i in its:
                T.append(i['T'] + o)
                o += len(i['P'])
            T = np.concatenate(T)
            # the same corner twice is one corner
            rec = np.concatenate([np.round(P * 8000), np.round(N * 127), np.round(np.clip(uv, -31.9, 31.9) * 1024), lay[:, None], slot[:, None], np.round(ao * 255)[:, None], np.round(sky * 255)[:, None]], 1).astype(np.int32)
            rec, inv = np.unique(rec, axis=0, return_inverse=True)
            T = inv.reshape(-1)[T]
            T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
            assert len(rec) < 65536, name
            L[name] = dict(nv=len(rec), ni=int(T.size), p=put(rec[:, :3].astype('<i2')), n=put(rec[:, 3:6].astype('i1')), t=put(rec[:, 6:8].astype('<i2')), c=put(rec[:, 8:12].astype('u1')), i=put(T.astype('<u2')))
        head['lods'].append(L)
    j = json.dumps(head, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as f:
        f.write(gzip.compress(b'CAB1' + struct.pack('<I', len(j)) + j + b''.join(blob), 9, mtime=0))
    return os.path.getsize(path)


def main():
    a = sys.argv[sys.argv.index('--') + 1:]
    model, fast, t0 = a[0], 'fast' in a, time.time()
    shell = Shell(cars.SHELL.get(model, model))
    lods, C0 = [], None
    if 'count' in a:
        kit.COUNT = {}
    for lod in range(3 if model in cars.OPEN else 2):
        C = Cab(model, shell, lod)
        cars.BUILD[model](C)
        C0 = C0 or C
        lods.append(C.items)
    if model not in cars.OPEN and model != 'm715':
        from tuck import tuck
        for k, l in enumerate(lods):
            print('%s LOD%d: %d corners put back under the metal, %d seen through gaps, at %s' % ((model, k) + tuck(l, shell)))
    t1 = time.time()
    if 'count' in a:
        src = open(os.path.join(HERE, 'cars.py'), encoding='utf8').read().split('\n')
        for (l, n), v in sorted(kit.COUNT.items(), key=lambda q: -q[1])[:22]:
            print(l, v, n, src[n - 1].strip()[:110])
        return
    count = [sum(len(i['T']) for i in l) for l in lods]
    for k, l in enumerate(lods if 'dark' not in a else ()):
        light(l, shell, 40 if fast else (150, 150, 100)[k])
    size = 0 if 'dark' in a else pack(C0, lods, os.path.join(OUT, model + '.bin.gz'))
    by = {}
    for i in lods[0]:
        by[i['part']] = by.get(i['part'], 0) + len(i['T'])
    print('%s: triangles %s, corners %d, %s, %d KB, built %.1f s, lit %.1f s' % (model, count, sum(len(i['P']) for i in lods[0]), by, size // 1024, t1 - t0, time.time() - t1))
    if 'poke' in a:
        import poke
        poke.report(model, lods[0], shell)
    if 'outside' in a:
        import poke
        poke.outside(model, lods, shell)
    if 'blend' in a:
        import blendfile
        blendfile.save(model, C0, lods, a[a.index('blend') + 1])


main()
