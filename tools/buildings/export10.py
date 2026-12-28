# Export Buildings 10 "Las Columnas", 11 "La Baranda" and 12 "La Derrumbada" (building10.py) for Isla Roja: three detail levels each as
# 'IRB1' binaries (format: export_game.py), plus the brick texture their bare brick is drawn with (brick_diff.jpg / brick_nor.jpg).
# In game they use the 'ruina' texture set (herobuildings.js TEXTURES): La Fila's stucco for the render, and the brick as its second
# ('dressed', material 7) map.
# usage: blender -b --factory-startup --python-exit-code 1 --python export10.py -- [<out dir>]   (env ONLY=building11 to export one,
#        TEXONLY=1 for the brick maps alone)
#
# Weathering: the wall skins are cut into a fine grid (finer across than up, so streaks can run down them) and every vertex gets, on top
# of the baked ambient occlusion: rising damp with a tide line, dirt run down from every ledge above it (a ray cast upward finds the
# sill, balcony or cornice; streaks of random width and length), a mottle, and on the painted walls patches where the top coat has gone
# to the older paint under it. Vertex alpha on the stucco (material 0): 1 = wall (painted in the copy's wall colour), 0 = trim.
import bpy, sys, os, math, random, time, zlib
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geo, ornament, parts, building10
import export02 as E2
from export02 import _blur, _norm
from export_game import write

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
UVS = 1 / 6.0          # the stucco repeats every 6 m (as on La Fila)
BRICK_TILE = 1.6       # the brick map covers 1.6 m: 6 bricks by 21 courses
GRIME = (0.34, 0.31, 0.27)

MAT = dict(E2.SHARED)
MAT.update({
    'brick': (0, (0.42, 0.2, 0.13), 0.0), 'planks': (1, (0.33, 0.3, 0.26), 1.0), 'paint_b': (1, (0.3, 0.52, 0.62), 1.0),
    'glass2': (3, (0.06, 0.06, 0.055), 1.0), 'bark': (1, (0.12, 0.1, 0.08), 1.0), 'grass': (1, (0.16, 0.2, 0.06), 1.0),
    'brickt': (7, (0.3, 0.3, 0.3), 1.0),            # bare brick: the brick map's own colours, its mean brought to this
    'plaster': (0, (0.74, 0.71, 0.64), 0.0),         # the broken edge of the render
    'crack': (0, (0.1, 0.095, 0.085), 0.0),
    'rubble': (0, (0.3, 0.27, 0.23), 0.0),
    'rustiron': (2, (0.075, 0.034, 0.018), 1.0),
    'timber': (1, (0.15, 0.1, 0.062), 1.0),
    'tank': (0, (0.5, 0.5, 0.48), 0.0),
    'ghost_g': (0, (0.4, 0.52, 0.47), 0.0),         # the old rooms' paint, laid bare where the house fell in
    'ghost_p': (0, (0.64, 0.47, 0.44), 0.0),
})
# each house's paint (linear): faded and dirtier than the city's other rows; the old coat under the top one (OLD) shows in patches
HOUSES = {
    'building10': dict(wall=(0.6, 0.5, 0.36), trim=(0.68, 0.63, 0.54), base=(0.56, 0.5, 0.41), wood=(0.085, 0.15, 0.115), door=(0.06, 0.045, 0.03),
                       old=(0.82, 0.95, 1.08)),
    'building11': dict(wall=(0.56, 0.55, 0.5), trim=(0.64, 0.62, 0.57), base=(0.52, 0.5, 0.46), wood=(0.11, 0.08, 0.055), door=(0.07, 0.05, 0.035),
                       old=(1.1, 0.93, 0.74)),
    'building12': dict(wall=(0.62, 0.57, 0.47), trim=(0.66, 0.63, 0.57), base=(0.5, 0.46, 0.4), wood=(0.16, 0.17, 0.17), door=(0.6, 0.6, 0.56),
                       old=(1.08, 0.86, 0.84)),
}
NOWEATHER = {3, 4, 5, 2}      # glass, stained glass, rooms, iron: no weathering
GROUND = None                 # a ground below the floor (tools/houses): the damp rises from it, and it shades what stands on it
TABLE = {}                    # Blender material name -> (game material, colour, alpha)


def house_table(hid):
    p = HOUSES[hid]
    t = dict(MAT)
    t.update({'wall': (0, p['wall'], 1.0), 'reveal': (0, tuple(c * 0.88 for c in p['wall']), 1.0), 'side': (0, p['wall'], 1.0),
              'rust': (0, p['base'], 1.0), 'stone': (0, p['trim'], 0.0), 'orn': (0, p['trim'], 0.0),
              'wood': (1, p['wood'], 1.0), 'paint_g': (1, p['wood'], 1.0), 'door': (1, p['door'], 1.0)})
    return t


# ------------------------------------------------------------------ the wall grid
def densify(mb, dh, dz, dh_back, dz_back, front_y=1.0):
    """Cut every axis-aligned vertical quad of mb into a grid on world lines (every dh across, dz up; coarser on the sides and back),
    so neighbouring quads cut at the same places. Other faces are left as they are."""
    V0, F0, M0 = mb.v, mb.f, mb.fm
    nv, nf, nm = list(V0), [], []

    def cuts(a, b, step):
        lo, hi = min(a, b), max(a, b)
        out = [lo]
        k = math.floor(lo / step) + 1
        while k * step < hi - 1e-4:
            if k * step > lo + 1e-4:
                out.append(k * step)
            k += 1
        out.append(hi)
        return out
    for fc, m in zip(F0, M0):
        if len(fc) != 4:
            nf.append(fc); nm.append(m); continue
        ps = [V0[i] for i in fc]
        xs = sorted({round(p[0], 5) for p in ps}); ys = sorted({round(p[1], 5) for p in ps}); zs = sorted({round(p[2], 5) for p in ps})
        if len(zs) != 2 or not ((len(xs) == 1 and len(ys) == 2) or (len(ys) == 1 and len(xs) == 2)):
            nf.append(fc); nm.append(m); continue
        on_x = len(xs) == 1                     # the quad lies in a plane x = const (a side wall); else y = const
        a0, a1 = (ys if on_x else xs)
        if (a1 - a0) * (zs[1] - zs[0]) < 0.6:
            nf.append(fc); nm.append(m); continue
        front = (not on_x) and ys[0] < front_y
        sh, sz = (dh, dz) if front else (dh_back, dz_back)
        hs, vs = cuts(a0, a1, sh), cuts(zs[0], zs[1], sz)
        if len(hs) == 2 and len(vs) == 2:
            nf.append(fc); nm.append(m); continue
        # orientation of the original
        e1 = Vector(ps[1]) - Vector(ps[0]); e2 = Vector(ps[2]) - Vector(ps[0])
        nrm = e1.cross(e2)
        base = len(nv)
        for z in vs:
            for h in hs:
                nv.append((xs[0], h, z) if on_x else (h, ys[0], z))
        W = len(hs)
        for j in range(len(vs) - 1):
            for i in range(W - 1):
                q = (base + j * W + i, base + j * W + i + 1, base + (j + 1) * W + i + 1, base + (j + 1) * W + i)
                a, b, c = Vector(nv[q[0]]), Vector(nv[q[1]]), Vector(nv[q[2]])
                if (b - a).cross(c - a).dot(nrm) < 0:
                    q = q[::-1]
                nf.append(q); nm.append(m)
    mb.v, mb.f, mb.fm = nv, nf, nm


# ------------------------------------------------------------------ the models
def make(hid, level):
    far, box = level > 0, level == 2
    geo.Q['lathe'] = 0.45 if far else 0.55
    geo.Q['arch'] = 0.45 if far else 0.7
    ornament.Q['res'] = 2.7
    ornament.Q['skip'] = far
    parts.LOD['game'] = True
    parts.LOD['far'] = far
    mbs, f, top, roof_z, roofs = building10.build(hid)
    L = f.L
    D = building10.DEPTH
    W = mbs['walls']
    # foundation skirt so the house can stand on sloping ground
    for (ax, ay), (bx, by) in (((L, 0), (0, 0)), ((0, 0), (0, D)), ((0, D), (L, D)), ((L, D), (L, 0))):
        W.add([(ax, ay, -6.0), (bx, by, -6.0), (bx, by, 0.0), (ax, ay, 0.0)], [(0, 1, 2, 3)], 'wall')
    if box:
        for x0, x1, y0, y1 in roofs:
            W.add([(x0, y0, roof_z), (x1, y0, roof_z), (x1, y1, roof_z), (x0, y1, roof_z)], [(0, 1, 2, 3)], 'roof')
        mbs = {'walls': W, 'glass': mbs['glass']}
    grid = [(0.15, 0.4, 0.5, 0.6), (0.3, 0.6, 1.0, 1.0), (0.75, 1.2, 2.0, 2.0)][level]
    densify(W, *grid)
    return mbs, top


def to_objects(hid, mbs, tag):
    table = house_table(hid)
    lib = {}
    for k, v in table.items():
        name = f'{hid}~{k}'
        TABLE[name] = v
        lib[k] = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    obs = []
    for k, mb in mbs.items():
        if mb.v:
            mb.name = f'{tag}_{hid}_{k}'
            obs.append(mb.build(lib, smooth=True, angle=32))
    return obs


# ------------------------------------------------------------------ weathering
def _h(*a):
    x = 0x2545F491
    for v in a:
        x = ((x ^ (int(v) & 0xffffffff)) * 0x01000193) & 0xffffffff
        x ^= x >> 15
        x = (x * 0x2C1B3C6D) & 0xffffffff
        x ^= x >> 12
    return (x & 0xffffff) / 0x1000000


def vnoise(x, y, s):
    i, j = math.floor(x), math.floor(y)
    fx, fy = x - i, y - j
    sx, sy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b, c, d = _h(i, j, s), _h(i + 1, j, s), _h(i, j + 1, s), _h(i + 1, j + 1, s)
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy


def fbm(x, y, s, o=3):
    t, amp, nrm = 0.0, 1.0, 0.0
    for k in range(o):
        t += amp * vnoise(x * (2 ** k), y * (2 ** k), s + 17 * k)
        nrm += amp
        amp *= 0.5
    return t / nrm


def sstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def mix3(a, b, t):
    return [a[i] + (b[i] - a[i]) * t for i in range(3)]


def weather(bvh, p, n, gm, al, old, top, seed):
    """The weathering multiplier at a vertex (see the head of this file)."""
    if gm in NOWEATHER:
        return (1.0, 1.0, 1.0)
    t = p.x if abs(n.y) >= abs(n.x) else p.y
    z = p.z - (GROUND or 0.0)
    m = [1.0, 1.0, 1.0]
    k_w = 0.45 if gm == 1 else 1.0          # the joinery takes a little of it
    mott = 1.0 + 0.16 * (fbm(t * 0.33, z * 0.33, seed + 3) - 0.5)
    if abs(n.z) < 0.6:
        # rising damp, its tide line
        zd = 0.55 + 0.8 * fbm(t * 0.42, 0.5, seed + 11)
        k = sstep(zd + 0.3, zd - 0.35, z)
        tide = math.exp(-((z - zd) / 0.09) ** 2)
        m = mix3(m, (0.6, 0.6, 0.5), 0.8 * k * k_w)
        m = [c * (1 - 0.13 * tide * k_w) for c in m]
        # dirt run down from the ledge above (or from the top of the wall)
        o = p + n * 0.05 + Vector((0, 0, 0.02))
        loc, nor, idx, d = bvh.ray_cast(o, Vector((0, 0, 1)), 7.5)
        ledge = loc is not None
        if not ledge:
            d = top - z if top > z else None
        if d is not None:
            s = max(0.0, 1 - d / (4.5 if ledge else 8.0))
            c1 = math.floor(t / 0.38); f1 = t / 0.38 - c1
            s1 = max(0.0, 1 - d / (0.8 + 5.5 * _h(c1, seed, 6))) if _h(c1, seed, 5) < 0.6 else 0.0
            b1 = math.sin(math.pi * f1) ** 2 * s1 * (0.45 + 0.55 * _h(c1, seed, 7))
            tt = (t + 0.21) / 1.15
            c2 = math.floor(tt)
            s2 = max(0.0, 1 - d / (2.0 + 6.0 * _h(c2, seed, 9)))
            b2 = (0.3 + 0.7 * math.sin(math.pi * (tt - c2)) ** 1.5) * s2 * _h(c2, seed, 8)
            dirt = min(1.0, 0.6 * b1 + 0.45 * b2 + 0.22 * s)
            m = mix3(m, (0.5, 0.47, 0.41), 0.6 * dirt * k_w)
        # the older paint under the top coat, where it has flaked
        if gm == 0 and al > 0.75 and old:
            q = fbm(t * 0.5 + 9.1, z * 0.5, seed + 21)
            a = sstep(0.6, 0.67, q) * 0.85
            m = [m[i] * (1 + (old[i] - 1) * a) for i in range(3)]
    elif n.z > 0.6:
        # tops of ledges and floors: dust and a little moss
        q = fbm(p.x * 0.8, p.y * 0.8, seed + 31)
        m = mix3(m, (0.7, 0.73, 0.6), 0.55 * q * k_w)
    else:
        m = [c * 0.92 for c in m]   # undersides: soot
    return (m[0] * mott, m[1] * mott, m[2] * mott)


def bake(obs, hid, top, rays=14, dist=1.4):
    """Per-corner data: ambient occlusion from a BVH of the whole house, the weathering, the stucco / brick map coordinates."""
    allv, allp = [], []
    for ob in obs:
        me = ob.data
        b = len(allv)
        allv.extend(v.co.copy() for v in me.vertices)
        allp.extend([b + i for i in p.vertices] for p in me.polygons)
    if GROUND is not None:
        b = len(allv)
        allv.extend(Vector((x, y, GROUND)) for x, y in ((-60, -60), (90, -60), (90, 70), (-60, 70)))
        allp.append([b, b + 1, b + 2, b + 3])
    bvh = BVHTree.FromPolygons(allv, allp, epsilon=0.0)
    rnd = random.Random(1)
    dirs = []
    for i in range(rays):
        u, v = (i + 0.5) / rays, rnd.random()
        r = math.sqrt(u); a = 2 * math.pi * v
        dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
    cache, wcache = {}, {}
    old = HOUSES[hid]['old']
    seed = building10.SEEDS[hid]

    def ao(p, n):
        key = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key in cache:
            return cache[key]
        t = n.orthogonal().normalized(); bt = n.cross(t)
        o = p + n * 0.004
        hit = 0.0
        rot = (hash(key) % 628) / 100.0
        cr, sr = math.cos(rot), math.sin(rot)
        for dx, dy, dz in dirs:
            x, y = dx * cr - dy * sr, dx * sr + dy * cr
            loc, nor, idx, dd = bvh.ray_cast(o, t * x + bt * y + n * dz, dist)
            if loc is not None:
                hit += 1.0 - 0.5 * (dd / dist)
        a = 1.0 - hit / len(dirs)
        cache[key] = a
        return a

    rooms = []
    for ob in obs:
        if not ob.name.endswith('_interior'):
            continue
        me = ob.data
        par = list(range(len(me.vertices)))

        def find(i):
            while par[i] != i:
                par[i] = par[par[i]]; i = par[i]
            return i
        for p in me.polygons:
            vs = list(p.vertices)
            for v in vs[1:]:
                a, b = find(vs[0]), find(v)
                if a != b:
                    par[a] = b
        isl = {}
        for i, v in enumerate(me.vertices):
            isl.setdefault(find(i), []).append(v.co)
        for pts in isl.values():
            lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
            hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
            ext = hi - lo
            if min(ext.z, max(ext.x, ext.y)) > 1.5 and min(ext.x, ext.y) > 1.0:
                c = (lo + hi) / 2
                h = zlib.crc32(f'{hid}{c.x:.1f},{c.y:.1f},{c.z:.1f}'.encode()) / 2 ** 32
                lit = 0.0 if h > 0.3 else 0.5 + h          # a poor street: fewer rooms lit at night
                rooms.append((lo - Vector((0.7, 0.7, 0.3)), hi + Vector((0.7, 0.7, 0.3)), c, lit))

    def room_lit(p):
        best, bd = 0.0, 1e9
        for lo, hi, c, lit in rooms:
            if lo.x <= p.x <= hi.x and lo.y <= p.y <= hi.y and lo.z <= p.z <= hi.z:
                d = (p - c).length
                if d < bd:
                    best, bd = lit, d
        return best

    out = {}
    for ob in obs:
        me = ob.data
        me.calc_loop_triangles()
        cn = me.corner_normals
        mats = [me.materials[i].name for i in range(len(me.materials))]
        col_attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER') if os.environ.get('KEEPCOL') else None
        for tri in me.loop_triangles:
            gm, col, al = TABLE[mats[tri.material_index]]
            if al is None:
                al = room_lit(Vector(tri.center))
            fn = tri.normal
            ax = max(range(3), key=lambda i: abs(fn[i]))
            sc = 1 / BRICK_TILE if gm == 7 else UVS
            for li, vi in zip(tri.loops, tri.vertices):
                p = me.vertices[vi].co
                n = Vector(cn[li].vector)
                a = max(ao(p, n), ao(p, -n))
                g = a ** 1.6
                k = 0.6 if gm in (0, 7) else 0.7
                wkey = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1), gm, al > 0.75)
                wm = wcache.get(wkey)
                if wm is None:
                    nn = n if abs(n.z) > 0.6 or abs(fn[2]) > 0.6 else Vector(fn)
                    wm = weather(bvh, p, nn, gm, al, old, top, seed)
                    wcache[wkey] = wm
                c = [min(1.0, col[i] * (1 - k + k * (GRIME[i] + (1 - GRIME[i]) * g)) * wm[i]) for i in range(3)]
                if ax == 2:
                    uv = (p.x * sc, p.y * sc)
                elif ax == 0:
                    uv = (p.y * sc, p.z * sc)
                else:
                    uv = (p.x * sc, p.z * sc)
                out.setdefault(gm, []).append(((p.x, p.z, -p.y), (n.x, n.z, -n.y), uv, c, a, al))
                if col_attr:
                    col_attr.data[li].color = (c[0], c[1], c[2], 1.0)
    return out


# ------------------------------------------------------------------ the brick map (tileable, 1K over 1.6 m)
def brick_textures(S=1024):
    """Old Havana brick laid in running bond: 6 bricks by 21 courses to the 1.6 m tile, each brick its own red, orange, brown or pale
    buff, pitted and chipped at the arrises; sandy lime mortar sunk in the joints; smears of render left on it here and there."""
    rng = np.random.default_rng(13)
    N = lambda: rng.standard_normal((S, S))
    rows, cols = 21, 6
    ch, bl = BRICK_TILE / rows, BRICK_TILE / cols           # course height, brick + joint length (m)
    yy, xx = np.meshgrid((np.arange(S) + 0.5) / S, (np.arange(S) + 0.5) / S, indexing='ij')   # row 0 = bottom (Blender pixels)
    ry = yy * rows
    r = np.floor(ry).astype(int)
    fy = ry - r
    rx = xx * cols + 0.5 * (r % 2)
    c = np.floor(rx).astype(int) % cols
    fx = rx - np.floor(rx)
    # distance to the brick's edge (m), roughened so the arrises are chipped
    dx = np.minimum(fx, 1 - fx) * bl
    dy = np.minimum(fy, 1 - fy) * ch
    rough = _norm(_blur(N(), 2.0)) * 0.0022 + _norm(_blur(N(), 6.0)) * 0.0018
    edge = np.minimum(dx, dy) - 0.0062 + rough
    brick = np.clip(edge / 0.0018, 0, 1)
    bid = (r % rows) * cols + c
    pal = np.array([[0.66, 0.33, 0.22], [0.72, 0.42, 0.27], [0.5, 0.25, 0.17], [0.76, 0.58, 0.42], [0.58, 0.34, 0.24],
                    [0.68, 0.38, 0.26], [0.44, 0.22, 0.16], [0.7, 0.48, 0.34]])
    pick = rng.integers(0, len(pal), rows * cols)
    shade = rng.uniform(0.85, 1.12, rows * cols)
    base = pal[pick][bid] * shade[bid][..., None]
    # within a brick: firing blotches, grain, pits
    blot = _norm(_blur(N(), 10)) * 0.07 + _norm(_blur(N(), 2.5)) * 0.05
    pits = np.clip((_norm(_blur(N(), 1.2)) - 2.1) / 0.5, 0, 1)
    bcol = base * (1 + blot[..., None]) * (1 - 0.35 * pits[..., None])
    mort = np.array([0.66, 0.62, 0.55]) * (1 + 0.08 * _norm(_blur(N(), 1.5))[..., None] + 0.06 * _norm(_blur(N(), 8))[..., None])
    rgb = mort * (1 - brick[..., None]) + bcol * brick[..., None]
    # render left stuck to it: soft-edged pale smears
    smear = np.clip((_norm(_blur(N(), 30)) + 0.4 * _norm(_blur(N(), 7)) - 1.55) / 0.35, 0, 1)
    rgb = rgb * (1 - 0.8 * smear[..., None]) + np.array([0.78, 0.75, 0.68]) * 0.8 * smear[..., None]
    # soot and dirt in broad patches
    dirt = np.clip(_norm(_blur(N(), 60)) * 0.5 + 0.5, 0, 1)
    rgb *= (0.86 + 0.14 * dirt)[..., None]
    rgb = np.clip(rgb, 0, 1)
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    mean = float(lin.mean())
    img = bpy.data.images.new('brick_diff', S, S, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.concatenate([rgb, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    img.file_format = 'JPEG'
    img.save(filepath=os.path.join(OUT, 'brick_diff.jpg'), quality=88)
    hgt = brick * (1.0 - 0.5 * pits) + 0.25 * _norm(_blur(N(), 1.0)) * brick * 0.15 + 0.25 * smear - 0.06 * (1 - brick)
    hgt = _blur(hgt, 0.8)
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    k = 2.2
    nrm = np.stack([-gx * k, -gy * k, np.ones_like(hgt)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    nim = bpy.data.images.new('brick_nor', S, S, alpha=False, is_data=True)
    nim.colorspace_settings.name = 'Non-Color'
    nim.pixels.foreach_set(np.concatenate([nrm * 0.5 + 0.5, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    nim.file_format = 'JPEG'
    nim.save(filepath=os.path.join(OUT, 'brick_nor.jpg'), quality=86)
    return mean


IDS = ['building10', 'building11', 'building12']

if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    print('BRICKMEAN', round(brick_textures(), 4))
    if not os.environ.get('TEXONLY'):
        only = os.environ.get('ONLY')
        for hid in IDS:
            if only and hid != only:
                continue
            for lvl in (0, 1, 2):
                tag = ['near', 'far', 'box'][lvl]
                mbs, top = make(hid, lvl)
                stats = {k: len(mb.f) for k, mb in mbs.items() if mb.f}
                obs = to_objects(hid, mbs, tag)
                t = time.time()
                out = bake(obs, hid, top, rays=10 if lvl else 14)
                print('BAKED', hid, tag, round(time.time() - t, 1), 's', 'tris', sum(len(v) for v in out.values()) // 3, 'faces', stats)
                write(out, os.path.join(OUT, hid + ['', '_far', '_box'][lvl] + '.irb'))
                for ob in obs:
                    bpy.data.objects.remove(ob)
    print('DONE', round(time.time() - T0, 1))
