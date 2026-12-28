"""Takes the old, simple cabin out of a car's packed body, and leaves the shell that the new interior is fitted to.

    blender -b --factory-startup --python tools/interiors/shell.py -- <model>...      (then once: -- write)

What goes is what cannot be seen from outside with the windows taken for solid: a triangle of the cabin from whose points (nearly) no ray gets out
into the open. The skin, the window frames, the glass, the wipers and all else outside stay as they are, to the last triangle.
Writes work/<model>.npz (the shell, by kind) and, with `write`, the stripped bodies into src/*.js. The untouched packs are kept in work/original.json:
the script always starts from those, so it can be run again.
"""
import json, os, sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import carfile as F

WORK = os.path.join(HERE, 'work')
# the cabin: |x|, y from..to, z from..to (m). Only triangles wholly in it can go. `lid`: the opening of a car without a roof, closed for the test (z, half width, y)
CABIN = {
    'sedan': dict(x=0.885, y=(0.41, 1.53), z=(-1.22, 1.045)), 'coupe': dict(x=0.885, y=(0.41, 1.48), z=(-1.10, 1.045)),
    'taxi': dict(x=0.885, y=(0.41, 1.45), z=(-0.80, 1.06), lid=[(0.60, 0.69, 1.45), (0.55, 0.86, 1.10), (-0.40, 0.86, 1.12), (-0.68, 0.84, 1.10), (-0.72, 0.80, 1.04)]),
    'cabrio': dict(x=0.885, y=(0.41, 1.45), z=(-0.80, 1.06), lid=[(0.60, 0.69, 1.45), (0.55, 0.86, 1.10), (-0.40, 0.86, 1.12), (-0.68, 0.84, 1.10), (-0.72, 0.80, 1.04)]),
    'muscle': dict(x=0.80, y=(0.38, 1.29), z=(-1.62, 1.04)),
    'volga': dict(x=0.80, y=(0.42, 1.62), z=(-1.50, 1.045)), 'chevy': dict(x=0.855, y=(0.38, 1.60), z=(-1.60, 0.94)),
}
STICKERS = {10, 11, 12, 13, 14, 15}      # plates, signs: always stay


def directions(n=220):
    k = np.arange(n) + 0.5
    y = -0.12 + 1.12 * k / n
    r = np.sqrt(np.maximum(0, 1 - y * y))
    a = np.pi * (1 + 5 ** 0.5) * k
    return [Vector(v) for v in np.stack([r * np.cos(a), y, r * np.sin(a)], 1)]


def strip(model, groups):
    box, dirs = CABIN[model], directions()
    V, T, lid = [], [], []
    for g in groups:
        base = len(V)
        V += [tuple(p) for p in g['P']]
        T += [tuple(int(i) + base for i in t) for t in g['idx']]
    if 'lid' in box:
        base = len(V)
        for z, x, y in box['lid']:
            V += [(-x, y, z), (x, y, z)]
        for i in range(len(box['lid']) - 1):
            a = base + i * 2
            T += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
    tree = BVHTree.FromPolygons([Vector(v) for v in V], T, epsilon=0.0)
    B = np.array([[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [6, 6, 1], [1, 6, 6], [6, 1, 6]], float)
    B /= B.sum(1, keepdims=True)
    kept = []
    for g in groups:
        P, keep = g['P'][g['idx']], np.ones(len(g['idx']), bool)
        lo, hi = P.min(1), P.max(1)
        inside = (np.abs(P[:, :, 0]).max(1) < box['x']) & (lo[:, 1] > box['y'][0]) & (hi[:, 1] < box['y'][1]) & (lo[:, 2] > box['z'][0]) & (hi[:, 2] < box['z'][1])
        if g['group'] in STICKERS or g['group'] in (4, 5, 6):
            inside[:] = False
        for t in np.where(inside)[0]:
            seen = False
            for q in B @ P[t]:
                free = 0
                q = Vector(q)
                for d in dirs:
                    if tree.ray_cast(q + d * 0.0015, d, 12)[0] is None:
                        free += 1
                        if free > 7:
                            break
                if free > 7:
                    seen = True
                    break
            keep[t] = seen
        kept.append(keep)
    return kept


def pieces(P, I, eps=0.0011):
    """The triangles grouped by connected piece."""
    key = {}
    vid = np.array([key.setdefault(tuple(np.round(p / eps).astype(int)), len(key)) for p in P])
    par = list(range(len(key)))

    def f(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a
    for a, b, c in vid[I]:
        par[f(b)] = f(a)
        par[f(c)] = f(a)
    r = np.array([f(v) for v in vid[I[:, 0]]])
    return [np.where(r == k)[0] for k in np.unique(r)]


def open_cabin(model, groups, kept):
    """A car without a roof shows its cabin: there it goes piece by piece, by where it is and what colour. (The cover over the folded roof too: the
    rear bench stood 20 cm behind the front one; the new one is set back.) The taxi's flowers and its little signs stay."""
    pal = F.palette(model)
    for g, k in zip(groups, kept):
        if g['group'] > 3:
            continue
        for c in pieces(g['P'], g['idx']):
            Q = g['P'][g['idx'][c]].reshape(-1, 3)
            lo, hi = Q.min(0), Q.max(0)
            if max(-lo[0], hi[0]) > 0.835 or lo[2] < -1.5 or hi[2] > 0.99 or hi[1] < 0.42:
                continue
            col = pal[g['C'][g['idx'][c[0], 0]]]
            if g['group'] < 2 or (g['group'] == 2 and (col in (0xece7d4, 0xded67a, 0x223842) or (hi[1] < 1.05 and lo[2] > -0.72 and col in (0x101316, 0x0d0c0b)))) \
                    or (g['group'] == 3 and ((hi[1] < 1.03 and lo[2] > 0.25) or (lo[1] > 1.31 and hi[2] < 0.78 and hi[0] < 0.1 and lo[0] > -0.2))):
                k[c] = False


def stray(m, groups, kept):
    """The Volga has a sheet or two hanging across its back seat from the corner of the rear window: out with what has a corner there."""
    if m != 'volga':
        return
    for g, k in zip(groups, kept):
        P = g['P'][g['idx']]
        k[((np.abs(np.abs(P[:, :, 0]) - 0.59) < 0.03) & (np.abs(P[:, :, 1] - 1.09) < 0.02) & (np.abs(P[:, :, 2] + 0.75) < 0.03)).any(1) & (np.abs(P[:, :, 0]).max(1) < 0.80)] = False


def original():
    os.makedirs(WORK, exist_ok=True)
    orig = os.path.join(WORK, 'original.json')
    if not os.path.exists(orig):
        packs = {}
        for m in F.WHERE:
            text = open(F.source(m), encoding='utf-8', newline='').read()
            a, b = F._find(text, F.WHERE[m][1], 'body')
            packs[m] = text[a:b]
        json.dump(packs, open(orig, 'w'))
    return json.load(open(orig))


def one(m):
    """One car's shell into work/<model>.npz. (Each car on its own: shell.sh runs them side by side.)"""
    groups = F.unpack(original()[m])
    kept = strip(m, groups)
    if 'lid' in CABIN[m]:
        open_cabin(m, groups, kept)
    stray(m, groups, kept)
    save(m, groups, kept)


def save(m, groups, kept):
    solid = np.concatenate([g['P'][g['idx']][k] for g, k in zip(groups, kept) if g['group'] != 4])
    Ns = np.concatenate([g['N'][g['idx']][k] for g, k in zip(groups, kept) if g['group'] != 4])
    col = np.concatenate([np.full(k.sum(), g['group']) for g, k in zip(groups, kept) if g['group'] != 4])
    glass = np.concatenate([g['P'][g['idx']] for g in groups if g['group'] == 4])
    old = np.concatenate([g['P'][g['idx']][~k] for g, k in zip(groups, kept)])
    np.savez_compressed(os.path.join(WORK, m + '.npz'), solid=solid, normal=Ns, group=col, glass=glass, old=old, kept=np.concatenate(kept))
    print(m, 'triangles', sum(len(k) for k in kept), 'taken out', {g['group']: int((~k).sum()) for g, k in zip(groups, kept) if not k.all()})


def write():
    """The stripped bodies into src/*.js (two cars share a file: one process does them all)."""
    for m in F.WHERE:
        kept, o, out = np.load(os.path.join(WORK, m + '.npz'))['kept'], 0, []
        for g in F.unpack(original()[m]):
            k = kept[o:o + len(g['idx'])]
            o += len(k)
            if k.any():
                out.append({**g, 'idx': g['idx'][k]})
        F.write(m, 'body', out)
        print(m, 'written')


args = sys.argv[sys.argv.index('--') + 1:]
if args[0] == 'stray':
    gs, k, o, ks = F.unpack(original()['volga']), np.load(os.path.join(WORK, 'volga.npz'))['kept'], 0, []
    for g in gs:
        ks.append(k[o:o + len(g['idx'])].copy())
        o += len(g['idx'])
    stray('volga', gs, ks)
    save('volga', gs, ks)
    args = ['write']
if args[0] == 'open':      # (only the second look, on the masks there are)
    for m in ('taxi', 'cabrio'):
        gs, k, o, ks = F.unpack(original()[m]), np.load(os.path.join(WORK, m + '.npz'))['kept'], 0, []
        for g in gs:
            ks.append(k[o:o + len(g['idx'])].copy())
            o += len(g['idx'])
        open_cabin(m, gs, ks)
        save(m, gs, ks)
    args = ['write']
write() if args == ['write'] else [one(m) for m in args]
