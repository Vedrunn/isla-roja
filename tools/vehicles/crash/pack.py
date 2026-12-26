"""Squeezes what crash.py and glass.py made into assets/cars/crash.bin.gz, which src/dents.js and src/carglass.js read.

    python pack.py crash_dir glass_dir out.bin.gz

A JSON head (its length first, 4 bytes), then the numbers it points into: per car the dent fields of the four sides at half and full depth (signed bytes, times a
scale each), and per window its shards (their shape and where they sit) and the way each goes, 15 pictures a second (positions in half millimetres, turned into steps from the
picture before; turns as signed bytes).
"""
import sys, os, json, gzip, struct
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from crash import tidy, ZONES, NX, NY, NZ

def main(crash, glass, out):
    data, head, at = [], {'grid': [NX, NY, NZ], 'zones': ZONES, 'fps': 15, 'cars': {}}, 0
    def put(a):
        nonlocal at
        b = a.tobytes(); data.append(b); at += len(b); return at - len(b)
    def planes(a):                                                         # low bytes, then high bytes: they squeeze far better apart
        u = a.astype('<i2').view('u1').reshape(-1, 2); return np.concatenate([u[:, 0], u[:, 1]])
    for f in sorted(os.listdir(glass)):
        if not f.endswith('.npz'): continue
        name = f[:-4]; c = np.load(os.path.join(crash, f)); box = (c['lo'], c['hi']); car = head['cars'][name] = {'lo': np.round(box[0], 4).tolist(), 'hi': np.round(box[1], 4).tolist(), 'dents': [], 'windows': {}}
        for z, zone in enumerate(ZONES):
            for step in (1, 3):
                F = tidy(c['field'][z, step].astype(float), zone, box); s = np.abs(F).max(); q = np.round(F / s * 127).astype('i1'); q[np.abs(F).max(-1) < 0.004] = 0
                car['dents'].append([put(np.moveaxis(q, -1, 0).copy()), round(float(s) / 127, 7)])
        g = np.load(os.path.join(glass, f))
        for w in sorted({k.split('.')[0] for k in g.files}):
            X, Q, n = g[w + '.X'][::2], g[w + '.Q'][::2], len(g[w + '.nv'])
            for i in range(1, len(Q)): Q[i] *= np.where((Q[i] * Q[i - 1]).sum(-1) < 0, -1, 1)[:, None]      # (the short way round between two pictures)
            P = np.round(X * 2000).astype(int); P = np.clip(P, -32000, 32000); D = P.copy(); D[1:] -= P[:-1]
            car['windows'][w] = {'n': n, 'frames': len(X), 'normal': np.round(g[w + '.n'], 3).tolist(), 'verts': int(len(g[w + '.V'])), 'tris': int(len(g[w + '.F'])),
                'X': put(planes(np.moveaxis(D, 0, 1).reshape(-1))), 'Q': put(np.moveaxis(np.round(Q * 127).astype('i1'), 0, 2).copy()), 'V': put(planes(np.round(g[w + '.V'] * 10000).reshape(-1))),
                'nv': put(g[w + '.nv'].astype('u1')), 'nf': put(g[w + '.nf'].astype('u1')), 'F': put(g[w + '.F'].astype('u1'))}
    h = json.dumps(head, separators=(',', ':')).encode(); raw = struct.pack('<I', len(h)) + h + b''.join(data); os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'wb') as f: f.write(gzip.compress(raw, 9, mtime=0))
    print(len(raw), '->', os.path.getsize(out), {k: list(v['windows']) for k, v in head['cars'].items()})
main(*sys.argv[1:4])
