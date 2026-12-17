# Export the lighthouse for Isla Roja: two detail levels as 'IRB1' binaries (format: ../buildings/export_game.py), positions in the
# tower's own frame (origin on its axis at the plinth's top, y up, the door towards +z), for src/lighthouse.js.
# Game materials: 0 painted plates (vertex colour over the generated plate textures, textures_lh.py, 4 m tile), 1 dressed stone (the bridge's
# block texture, 3 m), 2 iron and brass, 3 the lantern's glass, 4 the lens and lamp (lit at night), 5 the small windows (lit at night).
# Vertex colour: rgb = tint (over the texture's mean for 0-1) x baked ambient occlusion; a = 1.
# usage: blender -b --factory-startup --python-exit-code 1 --python export_lh.py -- <out dir>
import bpy, sys, os, math, random, time
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'buildings'))
import geo
import lighthouse as LH
from export_game import write

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'lighthouse')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
MEAN = {'plate': 0.858, 'block': 0.7282}
P = lambda c: tuple(min(1.0, x / MEAN['plate']) for x in c)
B = lambda c: tuple(min(1.0, x / MEAN['block']) for x in c)
TABLE = {   # name -> (game material, linear colour, uv metres per tile)
    'black': (0, P((0.022, 0.022, 0.024)), 4.0), 'white': (0, P((0.66, 0.66, 0.63)), 4.0), 'grey': (0, P((0.36, 0.36, 0.34)), 4.0),
    'grey_d': (0, P((0.13, 0.13, 0.13)), 4.0), 'door': (0, P((0.15, 0.15, 0.15)), 4.0), 'door_d': (0, P((0.03, 0.03, 0.03)), 4.0),
    'trim': (0, P((0.42, 0.42, 0.4)), 4.0), 'red': (0, P((0.34, 0.05, 0.035)), 4.0), 'red_d': (0, P((0.22, 0.035, 0.025)), 4.0),
    'stone': (1, B((0.44, 0.42, 0.37)), 3.0), 'stone_d': (1, B((0.36, 0.35, 0.31)), 3.0),
    'iron': (2, (0.02, 0.02, 0.022), 1.0), 'frame': (2, (0.03, 0.03, 0.03), 1.0), 'brass': (2, (0.4, 0.28, 0.1), 1.0),
    'brass_d': (2, (0.12, 0.1, 0.05), 1.0), 'copper': (2, (0.12, 0.2, 0.15), 1.0),
    'lantern_glass': (3, (0.5, 0.55, 0.55), 1.0),
    'lens': (4, (0.85, 0.8, 0.66), 1.0), 'lamp': (4, (1.0, 0.9, 0.7), 1.0),
    'window': (5, (0.03, 0.03, 0.035), 1.0),
}
GRIME = (0.45, 0.43, 0.4)


def build(far):
    LH.LOD['far'] = far
    mbs = LH.build()
    lib = {k: bpy.data.materials.get(k) or bpy.data.materials.new(k) for k in TABLE}
    obs = []
    for k, mb in mbs.items():
        if mb.v:
            mb.name = f'{"far" if far else "near"}_{k}'
            obs.append(mb.build(lib, smooth=True, angle=32))
    return obs


def bake(obs, rays=14, dist=1.4):
    allv, allp = [], []
    for ob in obs:
        if ob.name.endswith('glass') or ob.name.endswith('lamp'):
            continue                     # (the glass and the lens throw no shade)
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

    out = {}
    for ob in obs:
        me = ob.data
        me.calc_loop_triangles()
        cn = me.corner_normals
        mats = [me.materials[i].name for i in range(len(me.materials))]
        for tri in me.loop_triangles:
            gm, col, tile = TABLE[mats[tri.material_index]]
            k = 1.0 / tile
            P3 = [me.vertices[vi].co for vi in tri.vertices]
            fn = tri.normal
            if gm < 2:
                if abs(fn.z) > 0.7:          # floors and tops: planar
                    U3 = [(q.x * k, q.y * k) for q in P3]
                else:                        # walls: round the tower (arc length) and up
                    cx = sum(q.x for q in P3) / 3; cy = sum(q.y for q in P3) / 3
                    a0 = math.atan2(cy, cx)
                    U3 = []
                    for q in P3:
                        a = math.atan2(q.y, q.x)
                        a = a0 + math.atan2(math.sin(a - a0), math.cos(a - a0))
                        U3.append((a * math.hypot(q.x, q.y) * k, q.z * k))
                du, dv = math.floor(min(u for u, _ in U3)), math.floor(min(v for _, v in U3))
                U3 = [(u - du, v - dv) for u, v in U3]
            else:
                U3 = [(0.0, 0.0)] * 3
            for li, vi, uv in zip(tri.loops, tri.vertices, U3):
                p = me.vertices[vi].co
                n = Vector(cn[li].vector)
                if gm in (3, 4):
                    a = 1.0
                else:
                    a = max(ao(p, n), ao(p, -n))
                g = a ** 1.3
                kk = 0.65
                c = [min(1.0, col[i] * (1 - kk + kk * (GRIME[i] + (1 - GRIME[i]) * g))) for i in range(3)]
                out.setdefault(gm, []).append(((p.x, p.z, -p.y), (n.x, n.z, -n.y), uv, c, a, 1.0))
    return out


for far in (False, True):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    obs = build(far)
    print('BUILT', 'far' if far else 'near', sum(len(o.data.polygons) for o in obs), 'faces', round(time.time() - T0, 1), 's')
    out = bake(obs)
    print('BAKED', round(time.time() - T0, 1), 's')
    write(out, os.path.join(OUT, 'lighthouse' + ('_far' if far else '') + '.irb'))
print('DONE', round(time.time() - T0, 1))
