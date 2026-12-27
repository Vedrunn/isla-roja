# The furniture of the beach at Playa del Este, 1970, and its export: thatched sombrillas de guano with their loungers, canvas deck
# chairs, a lifeguard tower, painted changing cabins, a thatched ranchón bar, a fishing skiff and a volleyball net. Each in three detail
# levels as 'IRB1' binaries (export_game.py) with baked ambient occlusion, drawn and culled in the game as the buildings are.
# usage: blender -b --factory-startup --python-exit-code 1 --python playa.py -- <out dir>
# Each piece is centred on x = w/2, y = d/2 of its own w x d plot (src/playa.js SIZE), its open side towards -y (the sea), ground at z = 0.
import bpy, sys, os, math, random, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import building20 as H
import export02 as E2
import export20  # the hotels' palette (and it fills E2.SHARED)
from export_game import write
from geo import V

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')

paint = lambda r, g, b: (1, (r, g, b), 1.0)
E2.SHARED.update({
    'guano': paint(0.40, 0.27, 0.10), 'guano2': paint(0.30, 0.19, 0.07), 'guano3': paint(0.50, 0.36, 0.15), 'trunk': paint(0.16, 0.10, 0.055),
    'plank': paint(0.34, 0.21, 0.10), 'white': paint(0.76, 0.74, 0.68), 'red': paint(0.55, 0.035, 0.03), 'blue': paint(0.03, 0.16, 0.42),
    'aqua': paint(0.08, 0.38, 0.40), 'pink': paint(0.68, 0.28, 0.24), 'yellow': paint(0.76, 0.50, 0.07), 'green': paint(0.06, 0.25, 0.14),
    'black': paint(0.02, 0.02, 0.022), 'net': paint(0.55, 0.53, 0.47),
})

PAINT = 'paint'


def post(b, x, y, z0, z1, r, mat='trunk', seg=7):
    b.cyl(PAINT, x, y, z0, z1, r, mat, seg)


def thatch(b, rnd, x, y, z, R, rise, tiers=4, seg=18):
    """A round palm-leaf roof: skirts of hanging leaves one over another, their lower edges ragged."""
    seg = seg if H.LEVEL == 0 else 10 if H.LEVEL == 1 else 7
    tiers = tiers if H.LEVEL == 0 else 2 if H.LEVEL == 1 else 1
    for t in range(tiers):
        r0 = R * t / tiers * 0.9
        r1 = R * (t + 1) / tiers
        z0 = z + rise * (1 - t / tiers) + 0.04
        z1 = z + rise * (1 - (t + 1) / tiers)
        n = seg * (2 if H.LEVEL == 0 else 1)
        low = []
        for i in range(n):
            a = 2 * math.pi * i / n
            jag = (rnd.random() - 0.5) * 0.16 if H.LEVEL == 0 else 0.0
            tip = -0.16 * rnd.random() - (0.08 if i % 2 else 0.0) if H.LEVEL == 0 else -0.06
            low.append((x + math.cos(a) * (r1 + jag), y + math.sin(a) * (r1 + jag), z1 + tip))
        up = [(x + math.cos(2 * math.pi * i / n) * r0, y + math.sin(2 * math.pi * i / n) * r0, z0) for i in range(n)]
        for i in range(n):
            j = (i + 1) % n
            mat = ('guano', 'guano2', 'guano', 'guano3')[(i * 7 + t * 3) % 4]
            if t == 0:
                b.mb[PAINT].add([low[i], low[j], (x, y, z + rise + 0.05)], [(0, 1, 2)], mat)
            else:
                b.mb[PAINT].add([low[i], low[j], up[j], up[i]], [(0, 1, 2, 3)], mat)
    if H.LEVEL == 0:
        post(b, x, y, z + rise - 0.05, z + rise + 0.32, 0.07, 'trunk', 6)


def deckchair(b, x, y, cloth, face=-1):
    """A striped canvas chair, its sitter looking towards `face` (-1 the sea)."""
    s = face
    for dx in (-0.3, 0.3):
        b.bar(PAINT, (x + dx, y + s * 0.55, 0.0), (x + dx, y - s * 0.55, 0.95), 0.05, 'plank')
        b.bar(PAINT, (x + dx, y - s * 0.3, 0.0), (x + dx, y + s * 0.1, 0.42), 0.05, 'plank')
    n = 5 if H.LEVEL == 0 else 1
    for i in range(n):
        u0, u1 = x - 0.27 + 0.54 * i / n, x - 0.27 + 0.54 * (i + 1) / n
        mat = cloth if i % 2 == 0 else 'white'
        b.mb[PAINT].add([(u0, y + s * 0.45, 0.14), (u1, y + s * 0.45, 0.14), (u1, y - s * 0.05, 0.3), (u0, y - s * 0.05, 0.3)], [(0, 1, 2, 3)], mat)
        b.mb[PAINT].add([(u0, y - s * 0.05, 0.3), (u1, y - s * 0.05, 0.3), (u1, y - s * 0.5, 0.9), (u0, y - s * 0.5, 0.9)], [(0, 1, 2, 3)], mat)


def lounger(b, x, y, cloth):
    """A slatted wooden lounger, its foot towards the sea (-y)."""
    n = 9 if H.LEVEL == 0 else 1
    for i in range(n):
        v0 = y - 0.9 + 1.35 * i / n
        b.box(PAINT, x - 0.33, x + 0.33, v0, v0 + 1.35 / n - (0.03 if n > 1 else 0), 0.3, 0.36, 'plank', skip='')
    b.mb[PAINT].add([(x - 0.33, y + 0.45, 0.33), (x + 0.33, y + 0.45, 0.33), (x + 0.33, y + 0.98, 0.8), (x - 0.33, y + 0.98, 0.8)], [(0, 1, 2, 3)], 'plank')
    if H.LEVEL < 2:
        b.mb[PAINT].add([(x - 0.27, y - 0.55, 0.375), (x + 0.27, y - 0.55, 0.375), (x + 0.27, y + 0.45, 0.375), (x - 0.27, y + 0.45, 0.375)], [(0, 1, 2, 3)], cloth)
        for dx in (-0.29, 0.29):
            for dy in (-0.8, 0.35):
                b.box(PAINT, x + dx - 0.035, x + dx + 0.035, y + dy - 0.035, y + dy + 0.035, 0.0, 0.3, 'trunk', skip='tb')


def sombrilla(b, rnd):
    W, D = 4.0, 3.6
    post(b, W / 2, D / 2 + 0.35, -0.2, 2.6, 0.11)
    thatch(b, rnd, W / 2, D / 2 + 0.35, 2.02, 1.75, 0.95)
    lounger(b, W / 2 - 0.85, D / 2 - 0.25, 'aqua')
    lounger(b, W / 2 + 0.85, D / 2 - 0.25, 'yellow')
    if H.LEVEL == 0:
        b.cyl(PAINT, W / 2, D / 2 - 0.45, 0.5, 0.55, 0.28, 'plank', 10)
        post(b, W / 2, D / 2 - 0.45, 0.0, 0.5, 0.04)
        b.cyl(PAINT, W / 2 + 0.08, D / 2 - 0.5, 0.55, 0.74, 0.045, 'green', 6)


def sillas(b, rnd):
    W, D = 4.0, 3.6
    x, y = W / 2, D / 2
    deckchair(b, x - 0.8, y - 0.2, 'red')
    deckchair(b, x + 0.75, y - 0.35, 'blue')
    post(b, x, y + 0.45, -0.2, 2.25, 0.035, 'white', 6)
    seg = 10
    ring = [(x + math.cos(2 * math.pi * i / seg) * 1.3, y + 0.45 + math.sin(2 * math.pi * i / seg) * 1.3, 1.9) for i in range(seg)]
    for i in range(seg):
        a, c = ring[i], ring[(i + 1) % seg]
        b.mb[PAINT].add([a, c, (x, y + 0.45, 2.34)], [(0, 1, 2)], 'red' if i % 2 else 'white')
        if H.LEVEL == 0:
            b.mb[PAINT].add([(a[0], a[1], 1.76), (c[0], c[1], 1.76), c, a], [(0, 1, 2, 3)], 'white' if i % 2 else 'red')
    b.quad(PAINT, (x - 0.55, y - 1.7, 0.02), (x + 0.45, y - 1.6, 0.02), (x + 0.35, y - 0.85, 0.02), (x - 0.65, y - 0.95, 0.02), 'yellow', cut=4)
    if H.LEVEL == 0:
        b.box(PAINT, x + 1.45, x + 1.95, y - 0.1, y + 0.25, 0.0, 0.34, 'aqua')
        b.box(PAINT, x + 1.43, x + 1.97, y - 0.12, y + 0.27, 0.34, 0.4, 'white', skip='')


def socorro(b, rnd):
    """The lifeguard's tower: a hut on four legs, a ladder, a flag."""
    W, D = 3.0, 3.6
    x, y = W / 2, D / 2 + 0.3
    for dx in (-0.9, 0.9):
        for dy in (-0.8, 0.8):
            b.bar(PAINT, (x + dx * 1.3, y + dy * 1.25, -0.2), (x + dx, y + dy, 2.3), 0.13, 'white')
    if H.LEVEL < 2:
        for dy in (-1, 1):
            b.bar(PAINT, (x - 1.1, y + dy * 0.95, 0.35), (x + 0.95, y + dy * 0.82, 2.1), 0.07, 'white')
            b.bar(PAINT, (x + 1.1, y + dy * 0.95, 0.35), (x - 0.95, y + dy * 0.82, 2.1), 0.07, 'white')
    b.box(PAINT, x - 1.15, x + 1.15, y - 1.05, y + 1.05, 2.3, 2.44, 'plank', skip='')
    for x0, x1, y0, y1 in ((x - 1.1, x + 1.1, y + 0.95, y + 1.0), (x - 1.1, x - 1.05, y - 0.2, y + 0.95), (x + 1.05, x + 1.1, y - 0.2, y + 0.95)):
        b.box(PAINT, x0, x1, y0, y1, 2.44, 3.3, 'red', skip='')
    for dx in (-1.05, 1.05):
        for dy in (-0.98, 0.95):
            post(b, x + dx, y + dy, 2.44, 4.25, 0.045, 'white', 6)
    for i in range(4):
        x0, x1 = x - 1.35 + i * 0.675, x - 1.35 + (i + 1) * 0.675
        b.mb[PAINT].add([(x0, y - 1.35, 4.15), (x1, y - 1.35, 4.15), (x1, y + 1.25, 4.5), (x0, y + 1.25, 4.5)], [(0, 1, 2, 3)], 'red' if i % 2 == 0 else 'white')
    # the ladder, on the sea side
    for dx in (-0.35, 0.35):
        b.bar(PAINT, (x + dx, y - 2.05, -0.1), (x + dx, y - 1.05, 2.4), 0.07, 'white')
    if H.LEVEL == 0:
        for i in range(1, 9):
            t = i / 9
            b.bar(PAINT, (x - 0.35, y - 2.05 + t, -0.1 + 2.5 * t), (x + 0.35, y - 2.05 + t, -0.1 + 2.5 * t), 0.045, 'plank')
        seg = 14
        for i in range(seg):       # the life ring
            a, c = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
            b.bar(PAINT, (x + 1.14, y + 0.35 + math.cos(a) * 0.28, 2.85 + math.sin(a) * 0.28), (x + 1.14, y + 0.35 + math.cos(c) * 0.28, 2.85 + math.sin(c) * 0.28), 0.09, 'red' if (i // 2) % 2 else 'white')
    post(b, x + 1.05, y + 0.95, 4.25, 5.6, 0.03, 'white', 5)
    b.mb[PAINT].add([(x + 1.05, y + 0.95, 5.55), (x + 1.05, y + 0.95, 5.0), (x + 1.85, y + 0.95, 5.27)], [(0, 1, 2)], 'yellow')


def casetas(b, rnd):
    """A row of five changing cabins on a plank walk, each door its own colour."""
    W, D = 7.6, 3.4
    n, w = 5, 1.4
    x0 = (W - n * w) / 2
    b.box(PAINT, x0 - 0.25, x0 + n * w + 0.25, 0.1, D - 0.1, -0.35, 0.18, 'plank', skip='b', cut=1.5)
    cols = ['aqua', 'pink', 'yellow', 'blue', 'green']
    for i in range(n):
        a, c = x0 + i * w, x0 + (i + 1) * w
        col = cols[i]
        y0, y1, z0, z1 = 1.25, D - 0.25, 0.18, 2.45
        # walls in upright boards, two tones
        for face in ('f', 'k'):
            m = 6 if H.LEVEL == 0 else 1
            for k in range(m):
                u0, u1 = a + w * k / m, a + w * (k + 1) / m
                yy = y0 if face == 'f' else y1
                q = [(u0, yy, z0), (u1, yy, z0), (u1, yy, z1), (u0, yy, z1)]
                b.mb[PAINT].add(q if face == 'f' else q[::-1], [(0, 1, 2, 3)], col if k % 2 == 0 else 'white')
        for xx in (a, c):
            b.quad(PAINT, (xx, y0, z0), (xx, y1, z0), (xx, y1, z1), (xx, y0, z1), col, cut=4)
        # the gable roof
        m, zr, ym = (a + c) / 2, z1 + 0.5, (y0 + y1) / 2
        b.mb[PAINT].add([(a - 0.04, y0 - 0.2, z1), (m, y0 - 0.2, zr), (m, y1 + 0.1, zr), (a - 0.04, y1 + 0.1, z1)], [(0, 1, 2, 3)], 'white')
        b.mb[PAINT].add([(m, y0 - 0.2, zr), (c + 0.04, y0 - 0.2, z1), (c + 0.04, y1 + 0.1, z1), (m, y1 + 0.1, zr)], [(0, 1, 2, 3)], 'white')
        for yy in (y0, y1):
            b.mb[PAINT].add([(a, yy, z1), (c, yy, z1), (m, yy, zr - 0.03)], [(0, 1, 2)], col)
        if H.LEVEL < 2:
            b.box(PAINT, m - 0.42, m + 0.42, y0 - 0.04, y0, 0.2, 2.05, col, skip='k')
            for z in (0.45, 1.75):
                b.box(PAINT, m - 0.42, m + 0.42, y0 - 0.065, y0 - 0.04, z, z + 0.08, 'white', skip='k')
            b.box(PAINT, m + 0.26, m + 0.32, y0 - 0.085, y0 - 0.04, 1.05, 1.17, 'black', skip='k')
    H.text(b, 'CASETAS', W / 2, 1.0, 2.55, 0.42, 'blue')


def ranchon(b, rnd):
    """A thatched bar open on every side: posts, a counter with its stools, crates and bottles."""
    W, D = 8.0, 8.0
    x, y = W / 2, D / 2
    seg = 8
    for i in range(seg):
        a = 2 * math.pi * (i + 0.5) / seg
        post(b, x + math.cos(a) * 3.1, y + math.sin(a) * 3.1, -0.3, 2.75, 0.13)
        if H.LEVEL < 2:
            c = 2 * math.pi * (i + 1.5) / seg
            b.bar(PAINT, (x + math.cos(a) * 3.1, y + math.sin(a) * 3.1, 2.62), (x + math.cos(c) * 3.1, y + math.sin(c) * 3.1, 2.62), 0.12, 'trunk')
    thatch(b, rnd, x, y, 2.45, 4.1, 2.1, tiers=6, seg=22)
    b.box(PAINT, x - 2.8, x + 2.8, y - 2.8, y + 2.8, -0.35, 0.1, 'plank', skip='b', cut=1.4)
    # the counter: three sides of a square, open at the back
    for x0, x1, y0, y1 in ((x - 1.5, x + 1.5, y - 1.2, y - 0.75), (x - 1.5, x - 1.05, y - 0.75, y + 1.2), (x + 1.05, x + 1.5, y - 0.75, y + 1.2)):
        b.box(PAINT, x0, x1, y0, y1, 0.1, 1.08, 'aqua')
        b.box(PAINT, x0 - 0.07, x1 + 0.07, y0 - 0.07, y1 + 0.07, 1.08, 1.16, 'plank', skip='')
    if H.LEVEL < 2:
        for dx in (-1.1, -0.37, 0.37, 1.1):
            post(b, x + dx, y - 1.75, 0.1, 0.8, 0.05, 'white', 6)
            b.cyl(PAINT, x + dx, y - 1.75, 0.8, 0.9, 0.2, 'red', 9)
        b.box(PAINT, x - 1.0, x + 1.0, y + 1.0, y + 1.3, 0.1, 1.5, 'plank')
    if H.LEVEL == 0:
        for i in range(14):
            u = x - 0.85 + i * 0.13
            h = 0.22 + 0.08 * (i % 3)
            b.cyl(PAINT, u, y + 1.15, 1.5, 1.5 + h, 0.04, ('green', 'yellow', 'white', 'red')[i % 4], 6)
        b.box(PAINT, x + 1.7, x + 2.3, y + 0.8, y + 1.3, 0.1, 0.45, 'red')
    H.text(b, 'RANCHÓN', x, y - 3.45, 2.42, 0.5, 'yellow')


def bote(b, rnd):
    """A fishing skiff drawn up on the sand, its oars laid across."""
    W, D = 2.4, 4.8
    x = W / 2
    N = 12 if H.LEVEL == 0 else 6 if H.LEVEL == 1 else 4
    ribs = []
    for i in range(N + 1):
        t = i / N
        y = 0.4 + 4.0 * t
        half = 0.85 * math.sin(math.pi * min(0.94, 0.12 + 0.82 * t)) ** 0.6 if t < 0.999 else 0.03
        if i == N:
            half = 0.03
        lift = 0.16 * (2 * t - 1) ** 2
        ribs.append([(x - half, y, 0.62 + lift), (x - half * 0.82, y, 0.24 + lift), (x, y, 0.04 + lift), (x + half * 0.82, y, 0.24 + lift), (x + half, y, 0.62 + lift)])
    for a, c in zip(ribs, ribs[1:]):
        for k in range(4):
            b.mb[PAINT].add([a[k], a[k + 1], c[k + 1], c[k]], [(0, 1, 2, 3)], 'white' if k in (0, 3) else 'blue')
        b.bar(PAINT, a[0], c[0], 0.08, 'red')
        b.bar(PAINT, a[4], c[4], 0.08, 'red')
    s = ribs[0]
    b.mb[PAINT].add(s, [(0, 1, 2, 3, 4)], 'blue')
    for y in (1.4, 2.5, 3.5):
        b.box(PAINT, x - 0.72, x + 0.72, y - 0.12, y + 0.12, 0.42, 0.47, 'plank', skip='')
    if H.LEVEL < 2:
        for dx in (-0.25, 0.3):
            b.bar(PAINT, (x + dx, 0.9, 0.52), (x - dx * 0.6, 3.9, 0.52), 0.06, 'plank')
            b.box(PAINT, x - dx * 0.6 - 0.09, x - dx * 0.6 + 0.09, 3.75, 4.2, 0.5, 0.53, 'plank', skip='')


def voley(b, rnd):
    """A volleyball net strung between two posts, the court's lines a rope in the sand."""
    W, D = 10.0, 16.0
    y = D / 2
    for x in (0.4, W - 0.4):
        post(b, x, y, -0.3, 2.55, 0.08, 'white', 8)
    for z in (2.43, 1.5):
        b.bar(PAINT, (0.4, y, z), (W - 0.4, y, z), 0.05, 'white')
    if H.LEVEL == 0:
        for i in range(47):
            x = 0.6 + i * 0.19
            b.bar(PAINT, (x, y, 1.5), (x, y, 2.43), 0.012, 'net')
        for k in range(1, 5):
            b.bar(PAINT, (0.4, y, 1.5 + k * 0.186), (W - 0.4, y, 1.5 + k * 0.186), 0.012, 'net')
    elif H.LEVEL == 1:
        for k in range(1, 5):
            b.bar(PAINT, (0.4, y, 1.5 + k * 0.186), (W - 0.4, y, 1.5 + k * 0.186), 0.03, 'net')
    for p, q in (((0.5, 0.2), (W - 0.5, 0.2)), ((0.5, D - 0.2), (W - 0.5, D - 0.2)), ((0.5, 0.2), (0.5, D - 0.2)), ((W - 0.5, 0.2), (W - 0.5, D - 0.2))):
        b.bar(PAINT, (p[0], p[1], 0.03), (q[0], q[1], 0.03), 0.05, 'blue')
    b.cyl(PAINT, 3.2, y - 2.0, 0.0, 0.12, 0.09, 'white', 8, r1=0.14)
    b.cyl(PAINT, 3.2, y - 2.0, 0.12, 0.24, 0.14, 'white', 8, r1=0.05)


PIECES = {'playa_sombrilla': sombrilla, 'playa_sillas': sillas, 'playa_socorro': socorro, 'playa_casetas': casetas,
          'playa_ranchon': ranchon, 'playa_bote': bote, 'playa_voley': voley}


if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    T0 = time.time()
    E2.GRIME = (0.42, 0.36, 0.28)
    for name, make in PIECES.items():
        for lvl in (0, 1, 2):
            H.LEVEL = lvl
            b = H.B()
            make(b, random.Random(len(name)))
            obs = E2.to_objects([('X', {k: m for k, m in b.mb.items() if m.v})], f'{name}_{lvl}')
            out = E2.bake(obs, rays=10, dist=0.9)
            print('BAKED', name, lvl, 'tris', sum(len(v) for v in out.values()) // 3)
            write(out, os.path.join(OUT, name + ['', '_far', '_box'][lvl] + '.irb'))
            for ob in obs:
                me = ob.data
                bpy.data.objects.remove(ob)
                bpy.data.meshes.remove(me)
    print('DONE', round(time.time() - T0, 1))
