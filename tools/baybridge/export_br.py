# Export the bay bridge for Isla Roja: two detail levels as 'IRB1' binaries (format: cuban-buildings/blender/export_game.py), positions
# in the bridge's own frame centred on its middle (x along A->B from the middle, y up = world height, z the game's lateral axis), plus
# its textures (cast and block at 2K, plain at 1K). The game (src/baybridge.js) sets it at the middle of A-B, turned to the bridge's heading.
# Game materials: 0 cast concrete (4 m tile), 1 plain concrete (2 m), 2 dressed blocks (4 m), 3 sidewalk slabs (blocks texture, 1.6 m),
# 4 kerb granite, 5 metal (cast iron, steel, bronze), 6 opal globes (lit at night).
# Vertex colour: rgb = tint (over the texture's mean, for 0-3) x baked ambient occlusion; a = 1.
# usage: blender -b --factory-startup --python-exit-code 1 --python export_br.py -- <out dir>
import bpy, sys, os, math, random, time, shutil
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'buildings'))
import geo
import bridge as BR
from export_game import write

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'baybridge')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
MEAN = {'cast': 0.7945, 'plain': 0.7786, 'block': 0.7282}
CREAM = (0.6, 0.57, 0.5)          # the game's paint (a touch lighter than the render tint)
TABLE = {   # name -> (game material, linear colour, uv metres per tile)
    'cast': (0, tuple(c / MEAN['cast'] for c in CREAM), 4.0),
    'plain': (1, tuple(c * 1.04 / MEAN['plain'] for c in CREAM), 2.0),
    'lattice': (1, (0.26, 0.25, 0.22), 2.0),
    'block': (2, tuple(c / MEAN['block'] for c in (0.58, 0.55, 0.49)), 4.0),
    'walk': (3, tuple(c / MEAN['block'] for c in (0.44, 0.42, 0.38)), 1.6),
    'kerb': (4, (0.3, 0.3, 0.29), 1.0),
    'iron': (5, (0.018, 0.03, 0.026), 1.0), 'steel': (1, tuple(c * 0.95 / MEAN['plain'] for c in CREAM), 2.0), 'grille': (5, (0.01, 0.01, 0.01), 1.0),
    'bronze': (5, (0.2, 0.22, 0.15), 1.0), 'bronze_d': (5, (0.06, 0.08, 0.06), 1.0),
    'globe': (6, (0.86, 0.85, 0.8), 1.0),
}
GRIME = (0.42, 0.4, 0.36)


def build(far):
    geo.Q['lathe'] = 0.5 if far else 0.75
    BR.LOD['far'] = far
    BR.LOD['road'] = False
    mbs = BR.build()
    lib = {k: bpy.data.materials.get(k) or bpy.data.materials.new(k) for k in TABLE}
    obs = []
    for k, mb in mbs.items():
        if mb.v:
            mb.name = f'{"far" if far else "near"}_{k}'
            obs.append(mb.build(lib, smooth=True, angle=32))
    return obs


def bake(obs, rays=12, dist=1.6):
    allv, allp = [], []
    for ob in obs:
        b = len(allv)
        allv.extend(v.co.copy() for v in ob.data.vertices)
        allp.extend([b + i for i in p.vertices] for p in ob.data.polygons)
    bvh = BVHTree.FromPolygons(allv, allp, epsilon=0.0)
    rnd = random.Random(1)
    dirs = []
    for i in range(rays):
        u, v = (i + 0.5) / rays, rnd.random()
        r = math.sqrt(u); a = 2 * math.pi * v
        dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
    cache = {}

    def ao(p, n):
        key = (round(p.x, 2), round(p.y, 2), round(p.z, 2), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key in cache:
            return cache[key]
        t = n.orthogonal().normalized(); bt = n.cross(t)
        o = p + n * 0.006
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

    mid = BR.L / 2
    out = {}
    for ob in obs:
        me = ob.data
        me.calc_loop_triangles()
        cn = me.corner_normals
        mats = [me.materials[i].name for i in range(len(me.materials))]
        for tri in me.loop_triangles:
            gm, col, tile = TABLE[mats[tri.material_index]]
            fn = tri.normal
            ax = max(range(3), key=lambda i: abs(fn[i]))
            k = 1.0 / tile
            P3 = [me.vertices[vi].co for vi in tri.vertices]
            U3 = [(q.x * k, q.y * k) if ax == 2 else ((q.y * k, q.z * k) if ax == 0 else (q.x * k, q.z * k)) for q in P3]
            du, dv = math.floor(min(u for u, _ in U3)), math.floor(min(v for _, v in U3))   # whole tiles off: small numbers, same look
            for li, vi, uv in zip(tri.loops, tri.vertices, U3):
                uv = (uv[0] - du, uv[1] - dv) if gm < 4 else (0.0, 0.0)   # (the untextured materials need none)
                p = me.vertices[vi].co
                n = Vector(cn[li].vector)
                a = max(ao(p, n), ao(p, -n))
                g = a ** 1.4
                kk = 0.6
                c = [min(1.0, col[i] * (1 - kk + kk * (GRIME[i] + (1 - GRIME[i]) * g))) for i in range(3)]
                out.setdefault(gm, []).append(((p.x - mid, p.z, -p.y), (n.x, n.z, -n.y), uv, c, a, 1.0))
    return out


for far in (False, True):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    obs = build(far)
    print('BUILT', 'far' if far else 'near', sum(len(o.data.polygons) for o in obs), 'faces', round(time.time() - T0, 1), 's')
    out = bake(obs)
    print('BAKED', round(time.time() - T0, 1), 's')
    write(out, os.path.join(OUT, 'baybridge' + ('_far' if far else '') + '.irb'))

# the textures
TEX = os.path.join(HERE, 'out', 'tex')
for name in ('cast', 'plain', 'block'):
    for kind in ('diff', 'nor'):
        src, dst = os.path.join(TEX, f'{name}_{kind}.jpg'), os.path.join(OUT, f'bridge_{name}_{kind}.jpg')
        if name != 'plain':            # (the cast concrete and the blocks stay at 2K, as generated)
            shutil.copyfile(src, dst)
            continue
        im = bpy.data.images.load(src)
        im.scale(1024, 1024)           # (the plain concrete at 1K: the big plain faces)
        im.filepath_raw = dst
        im.file_format = 'JPEG'
        im.save()
print('DONE', round(time.time() - T0, 1))
