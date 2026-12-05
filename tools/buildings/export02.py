# Export Building 02 "La Fila" for Isla Roja: three detail levels as 'IRB1' binaries (same format as Building 01, see
# export_game.py) plus a painted-stucco detail texture and its normal map.
# usage: blender -b --factory-startup --python-exit-code 1 --python export02.py -- <out dir>
#
# Vertex alpha on the stucco (material 0): 1 = plain wall field (painted in the copy's wall colour), 0 = trim,
# 0.5 = banded ground-floor wall (the game cuts the rustication grooves into it every 0.46 m of height).
# Interior / stained glass: the room's night brightness; the arcade lanterns are always 0.8.
import bpy, sys, os, math, random, time, zlib
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geo, ornament, parts, building02, materials02
from export_game import write

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
UVS = 1 / 6.0          # the stucco texture repeats every 6 m
GRIME = (0.34, 0.31, 0.27)

SHARED = {
    'roof': (0, (0.55, 0.52, 0.48), 0.0), 'floor': (0, (0.8, 0.68, 0.58), 0.0), 'tiles': (0, (0.75, 0.72, 0.68), 0.0),
    'ctile_a': (0, (0.62, 0.6, 0.56), 0.0), 'ctile_b': (0, (0.36, 0.16, 0.11), 0.0), 'ctile_c': (0, (0.2, 0.26, 0.24), 0.0),
    'ctile': (0, (0.5, 0.36, 0.3), 0.0),
    'wood2': (1, (0.09, 0.05, 0.025), 1.0), 'sign': (1, (0.05, 0.2, 0.15), 1.0), 'sign2': (1, (0.32, 0.05, 0.04), 1.0),
    'terracotta': (1, (0.5, 0.22, 0.12), 1.0), 'leafg': (1, (0.06, 0.16, 0.04), 1.0), 'leafg2': (1, (0.1, 0.2, 0.05), 1.0),
    'insul': (1, (0.8, 0.8, 0.75), 1.0),
    'cloth_w': (1, (0.8, 0.8, 0.77), 1.0), 'cloth_r': (1, (0.55, 0.06, 0.05), 1.0), 'cloth_b': (1, (0.08, 0.2, 0.45), 1.0),
    'cloth_y': (1, (0.75, 0.55, 0.12), 1.0), 'cloth_p': (1, (0.7, 0.35, 0.45), 1.0), 'cloth_g': (1, (0.25, 0.4, 0.3), 1.0),
    'iron': (2, (0.025, 0.027, 0.03), 1.0), 'glass': (3, (0.02, 0.025, 0.03), 1.0),
    'sg_red': (4, (0.32, 0.03, 0.025), None), 'sg_blue': (4, (0.02, 0.07, 0.26), None), 'sg_amber': (4, (0.45, 0.24, 0.03), None),
    'sg_green': (4, (0.04, 0.2, 0.07), None), 'sg_clear': (4, (0.2, 0.23, 0.22), None), 'lampglass': (4, (0.85, 0.84, 0.78), 0.8),
    'interior': (5, (0.06, 0.05, 0.04), None), 'curtain': (5, (0.62, 0.6, 0.55), None),
}


def house_table(h):
    p = materials02.HOUSES[h]
    t = {'wall': (0, p['wall'], 1.0), 'reveal': (0, tuple(c * 0.9 for c in p['wall']), 1.0), 'side': (0, p['wall'], 1.0),
         'rust': (0, p['base'], 0.5), 'stone': (0, p['trim'], 0.0), 'orn': (0, p['trim'], 0.0),
         'wood': (1, p['wood'], 1.0), 'paint_g': (1, p['wood'], 1.0), 'door': (1, p['door'], 1.0)}
    return t


MAT = {}   # material name in Blender -> (game material, linear colour, alpha or None = room light)


def make(level):
    far, box = level > 0, level == 2
    geo.Q['lathe'] = 0.45 if far else 0.55
    geo.Q['arch'] = 0.45 if far else 0.7
    ornament.Q['res'] = 2.7
    ornament.Q['skip'] = far
    parts.LOD['game'] = True
    parts.LOD['far'] = far
    building02.TILE_QUADS = not far
    houses, extra = building02.build()
    groups = []
    for h, mbs, top in houses:
        x0, x1 = [(a, b) for k, a, b in building02.ROW if k == h][0]
        W = mbs['walls']
        D = building02.DEPTH
        # foundation skirt so the row can stand on sloping ground
        for (ax, ay), (bx, by), m in (((x1, 0), (x0, 0), 'rust'), ((x0, 0), (x0, D), 'wall'), ((x0, D), (x1, D), 'wall'), ((x1, D), (x1, 0), 'wall')):
            W.add([(ax, ay, -6.0), (bx, by, -6.0), (bx, by, 0.0), (ax, ay, 0.0)], [(0, 1, 2, 3)], m)
        if box:
            rz = top - 1.0
            W.add([(x0, 0, rz), (x1, 0, rz), (x1, D, rz), (x0, D, rz)], [(0, 1, 2, 3)], 'roof')
            mbs = {'walls': W, 'glass': mbs['glass']}
        groups.append((h, mbs))
    if not box:
        groups.append(('X', {'iron': extra}))
    return groups


def to_objects(groups, tag):
    obs = []
    for h, mbs in groups:
        table = dict(SHARED)
        if h != 'X':
            table.update(house_table(h))
        lib = {}
        for k, v in table.items():
            name = f'{h}~{k}'
            MAT[name] = v
            lib[k] = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        for k, mb in mbs.items():
            if mb.v:
                mb.name = f'{tag}_{h}_{k}'
                obs.append(mb.build(lib, smooth=True, angle=32))
    return obs


def bake(obs, rays=14, dist=1.4):
    allv, allp = [], []
    for ob in obs:
        me = ob.data
        b = len(allv)
        allv.extend(v.co.copy() for v in me.vertices)
        allp.extend([b + i for i in p.vertices] for p in me.polygons)
    bvh = BVHTree.FromPolygons(allv, allp, epsilon=0.0)
    rnd = random.Random(1)
    dirs = []
    for i in range(rays):
        u, v = (i + 0.5) / rays, rnd.random()
        r = math.sqrt(u); a = 2 * math.pi * v
        dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
    cache = {}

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
                h = zlib.crc32(f'{c.x:.1f},{c.y:.1f},{c.z:.1f}'.encode()) / 2 ** 32
                lit = 0.0 if h > 0.42 else 0.55 + h
                rooms.append((lo - Vector((0.7, 0.7, 0.3)), hi + Vector((0.7, 0.7, 0.3)), c, lit))
    print('ROOMS', len(rooms), 'lit', sum(1 for r in rooms if r[3] > 0))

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
        for tri in me.loop_triangles:
            gm, col, al = MAT[mats[tri.material_index]]
            if al is None:
                al = room_lit(Vector(tri.center))
            fn = tri.normal
            ax = max(range(3), key=lambda i: abs(fn[i]))
            for li, vi in zip(tri.loops, tri.vertices):
                p = me.vertices[vi].co
                n = Vector(cn[li].vector)
                a = max(ao(p, n), ao(p, -n))
                g = a ** 1.6
                k = 0.6 if gm == 0 else 0.7
                c = [col[i] * (1 - k + k * (GRIME[i] + (1 - GRIME[i]) * g)) for i in range(3)]
                if ax == 2:
                    uv = (p.x * UVS, p.y * UVS)
                elif ax == 0:
                    uv = (p.y * UVS, p.z * UVS)
                else:
                    uv = (p.x * UVS, p.z * UVS)
                out.setdefault(gm, []).append(((p.x, p.z, -p.y), (n.x, n.z, -n.y), uv, c, a, al))
    return out


# ------------------------------------------------------------------ the stucco texture (tileable, 1K)
def _blur(a, sx, sy=None):
    sy = sx if sy is None else sy
    ny, nx = a.shape
    fy = np.fft.fftfreq(ny)[:, None]; fx = np.fft.fftfreq(nx)[None, :]
    g = np.exp(-2 * (math.pi ** 2) * ((fx * sx) ** 2 + (fy * sy) ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))


def _norm(a):
    a = a - a.mean()
    return a / (a.std() + 1e-9)


def stucco_textures(S=1024):
    rng = np.random.default_rng(5)
    N = lambda: rng.standard_normal((S, S))
    mott = _norm(_blur(N(), 70)) * 0.6 + _norm(_blur(N(), 22)) * 0.4
    fine = _norm(_blur(N(), 1.2))
    speck = _norm(_blur(N(), 3.0))
    peeln = _norm(_blur(N(), 26)) + 0.35 * _norm(_blur(N(), 6))
    peel = np.clip((peeln - 1.95) / 0.15, 0, 1)                 # paint gone: older plaster
    deep = np.clip((peeln - 2.45) / 0.15, 0, 1)                  # down to the coarse render
    streak = np.clip(_norm(_blur(N(), 2.5, 90)) - 0.6, 0, None) * 0.5   # rain runs (v = height)
    det = 1.0 + 0.07 * mott + 0.035 * fine + 0.03 * speck - 0.12 * streak
    rgb = np.stack([det, det, det], -1)
    old = np.array([0.9, 0.87, 0.82])
    rgb = rgb * (1 - peel[..., None]) + (rgb * old) * peel[..., None]
    rgb = rgb * (1 - deep[..., None] * 0.1)
    # thin dark rim round the peeled patches
    rim = np.clip(peel * (1 - peel) * 4, 0, 1)
    rgb *= (1 - 0.07 * rim[..., None])
    rgb = np.clip(rgb / float(np.percentile(rgb, 99.8)), 0, 1)
    mean = float(rgb.mean())
    img = bpy.data.images.new('stucco_diff', S, S, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.concatenate([rgb, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    img.file_format = 'JPEG'
    img.save(filepath=os.path.join(OUT, 'stucco_diff.jpg'), quality=86)
    # normal map from a height: fine plaster grain, peeled patches sunk, the rim raised
    hgt = 0.35 * fine + 0.25 * speck - 1.4 * peel - 0.6 * deep
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    k = 0.6
    nrm = np.stack([-gx * k, -gy * k, np.ones_like(hgt)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    nim = bpy.data.images.new('stucco_nor', S, S, alpha=False, is_data=True)
    nim.colorspace_settings.name = 'Non-Color'
    nim.pixels.foreach_set(np.concatenate([nrm * 0.5 + 0.5, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    nim.file_format = 'JPEG'
    nim.save(filepath=os.path.join(OUT, 'stucco_nor.jpg'), quality=85)
    return mean


if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    mean = stucco_textures()
    print('TEXMEAN', round(mean, 4))
    for lvl in ((0, 1, 2) if not os.environ.get('TEXONLY') else ()):
        tag = ['near', 'far', 'box'][lvl]
        groups = make(lvl)
        obs = to_objects(groups, tag)
        t = time.time()
        out = bake(obs, rays=10 if lvl else 14)
        print('BAKED', tag, round(time.time() - t, 1), 's')
        write(out, os.path.join(OUT, 'building02' + ['', '_far', '_box'][lvl] + '.irb'))
        for ob in obs:
            bpy.data.objects.remove(ob)
    print('DONE', round(time.time() - T0, 1))
