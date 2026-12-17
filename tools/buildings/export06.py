# Export Building 06 "Los Arcos" for Isla Roja: three detail levels as 'IRB1' binaries (format: export_game.py) and its own
# texture set 'ashlar' (textures06.py at 1K: the coursed walling and the jointless dressed stone).
# usage: blender -b --factory-startup --python-exit-code 1 --python export06.py -- <out dir>
#
# Game materials: 0 the coursed ashlar (walls; vertex alpha 1 = plain wall field), 1 wood (joinery, shutters, roof tiles),
# 2 iron (also brass, enamel, the bicycle), 3 glass, 4 lamp glass, 5 interior (rooms and the shops' furnishings, vertex
# alpha = how bright the room is lit at night), 6 shop glass (clear: the shops are seen through it), 7 dressed stone (the cut
# stones: voussoirs, jambs, pilasters, string course, cornice, plinth). UVs: one axis plane per face, the ashlar every 4 m,
# the dressed stone every 2 m. 8: the shops lit (their shells and furnishings): their lamps' light and the street's daylight
# through the openings baked in with soft shadows, stored as sqrt(colour / NORM); the game squares it and shows it as their own light. The box level has no rooms, so its shop glass is the opaque dark glass.
import bpy, bmesh, sys, os, time, inspect, math, random
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geo, ornament, parts, building06
import materials06 as M6
import export02 as E2
from export_game import write

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', 'game', 'export06')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()

# the game's paint: lighter than the Blender tints (the game shows vertex colours stronger than the AgX renders)
GAME = dict(wall=(0.58, 0.5, 0.39), trim=(0.62, 0.55, 0.44), plinth=(0.48, 0.42, 0.35), step=(0.5, 0.47, 0.42))

TABLE = {
    'wall': (0, GAME['wall'], 1.0), 'reveal': (0, tuple(c * 0.92 for c in GAME['wall']), 1.0),
    'stone': (7, GAME['trim'], 0.0), 'orn': (7, GAME['trim'], 0.0), 'plinth': (7, GAME['plinth'], 0.0), 'stepstone': (7, GAME['step'], 0.0),
    'wood': (1, (0.075, 0.032, 0.014), 1.0), 'wood2': (1, (0.09, 0.05, 0.025), 1.0),
    'shutter': (1, (0.36, 0.45, 0.48), 1.0), 'shutter_d': (1, (0.2, 0.25, 0.27), 1.0),
    'teja': (1, (0.42, 0.16, 0.08), 1.0), 'teja2': (1, (0.2, 0.08, 0.04), 1.0), 'leather': (1, (0.08, 0.035, 0.02), 1.0),
    'iron': (2, (0.025, 0.027, 0.03), 1.0), 'rust': (2, (0.06, 0.028, 0.016), 1.0), 'rubber': (2, (0.02, 0.02, 0.02), 1.0),
    'brass': (2, (0.6, 0.42, 0.15), 1.0), 'enamel_w': (2, (0.8, 0.8, 0.78), 1.0), 'enamel_b': (2, (0.02, 0.07, 0.3), 1.0),
    'insul': (2, (0.8, 0.8, 0.75), 1.0),
    'glass': (3, (0.02, 0.025, 0.03), 1.0), 'lampglass': (4, (0.85, 0.84, 0.78), 0.8),
    'interior': (5, (0.06, 0.05, 0.04), None), 'curtain': (5, (0.62, 0.6, 0.55), None),
    'sglass': (6, (0.03, 0.035, 0.035), 1.0),
}
TABLE.update({k: (5, c, None) for k, c in M6.INTERIOR.items()})

# export02.bake with the UV repeat chosen per game material
UVM = {0: 0.25, 7: 0.5}
src = inspect.getsource(E2.bake)
for a in ('(p.x * UVS, p.y * UVS)', '(p.y * UVS, p.z * UVS)', '(p.x * UVS, p.z * UVS)'):
    assert a in src
src = src.replace('UVS', 'UVM.get(gm, 0.25)')
# the lit faces are left out of the AO bake (the light bake makes them)
a = "        for tri in me.loop_triangles:\n            gm, col, al = MAT[mats[tri.material_index]]\n"
assert a in src
src = src.replace(a, "        for tri in me.loop_triangles:\n            if is_lit(ob, mats[tri.material_index]):\n                continue\n"
                  "            gm, col, al = MAT[mats[tri.material_index]]\n")
src = src.replace('def bake(', 'def base_bake(')
ns = dict(E2.__dict__)
ns['UVM'] = UVM
E2.MAT.clear()
ns['MAT'] = E2.MAT

# ------------------------------------------------------------------ the shops' light (game material 8)
KEEP = {'interior', 'curtain', 'lampglass', 'sglass', 'glass'}      # these keep their own game material in the rooms' objects
GLASSY = {'sglass', 'glass', 'lampglass'}                           # light passes through these
LAMP_C, SKY_C, GROUND_C, FILL_C = (1.0, 0.66, 0.38), (0.8, 0.88, 1.0), (1.0, 0.84, 0.62), (1.0, 0.82, 0.62)
K = dict(lamp=1.0, sky=0.55, ground=0.32, fill=0.035)
NORM = [None]


def is_lit(ob, mname):
    return (ob.name.endswith('_interior') or ob.name.endswith('_furn')) and mname not in KEEP


ns['is_lit'] = is_lit
exec(src, ns)
base_bake = ns['base_bake']


def densify(ob, maxlen):
    """Split the long edges of the lit faces (vertex light needs vertices to show its pools and shadows)."""
    me = ob.data
    lit = [is_lit(ob, me.materials[i].name) for i in range(len(me.materials))]
    if not any(lit):
        return
    bm = bmesh.new()
    bm.from_mesh(me)
    for _ in range(10):
        es = [e for e in bm.edges if e.calc_length() > maxlen and any(lit[f.material_index] for f in e.link_faces)]
        if not es:
            break
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=1, use_grid_fill=True)
    bm.to_mesh(me)
    bm.free()
    me.update()


def light_bake(obs, lamps, shadow=6, sky=20):
    allv, allp = [], []
    for ob in obs:
        me = ob.data
        b = len(allv)
        allv.extend(v.co.copy() for v in me.vertices)
        mats = [m.name for m in me.materials]
        allp.extend([b + i for i in p.vertices] for p in me.polygons if mats[p.material_index] not in GLASSY)
    bvh = BVHTree.FromPolygons(allv, allp, epsilon=0.0)
    rnd = random.Random(3)
    J = []
    while len(J) < shadow:
        v = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
        if v.length <= 1:
            J.append(v)
    dirs = []
    for i in range(sky):
        u, v = (i + 0.5) / sky, rnd.random()
        r = math.sqrt(u); a = 2 * math.pi * v
        dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
    LV = [(Vector((x, y, z)), r, pw) for (x, y, z, r, pw) in lamps]
    cache = {}

    def side(p, n, off=0.006):
        o = p + n * off
        el = 0.0
        for c, r, pw in LV:
            d = c - o
            dist = d.length
            if dist > 9.0:
                continue
            cs = n.dot(d) / dist
            if cs <= 0.0:
                continue
            vis = 0
            for j in J:
                t = c + j * (r * 1.6)
                dd = t - o
                ln = dd.length
                if bvh.ray_cast(o, dd / ln, ln - 0.03)[0] is None:
                    vis += 1
            el += pw * cs / max(dist * dist, 0.2) * vis / len(J)
        t = n.orthogonal().normalized(); bt = n.cross(t)
        rot = (hash((round(p.x, 2), round(p.y, 2), round(p.z, 2))) % 628) / 100.0
        cr, sr = math.cos(rot), math.sin(rot)
        fs = fg = fo = 0.0
        for dx, dy, dz in dirs:
            x, y = dx * cr - dy * sr, dx * sr + dy * cr
            w = t * x + bt * y + n * dz
            loc, nor, idx, dd = bvh.ray_cast(o, w, 40.0)
            if loc is None:
                if w.z > 0.05:
                    fs += 1
                else:
                    fg += 1
            elif dd > 1.2:
                fo += 1
        nd = len(dirs)
        return el, fs / nd, fg / nd, fo / nd

    def light(p, n, floorish, shell=False):
        key = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1), shell)
        if key in cache:
            return cache[key]
        # the shell's walls and ceiling look from 4 cm out: a wall behind a poster or a clock takes the light in front of it (sampled
        # at the coarse wall vertices, the dark spot behind it would spread into a halo)
        off = 0.04 if shell else 0.006
        if floorish:
            s0 = side(p, n if n.z > 0 else -n)
        else:
            a, b = side(p, n, off), side(p, -n, off)
            s0 = a if (a[0] * 4 + a[1] + a[2] + 0.3 * a[3]) >= (b[0] * 4 + b[1] + b[2] + 0.3 * b[3]) else b
        el, fs, fg, fo = s0
        rgb = [K['lamp'] * el * LAMP_C[i] + K['sky'] * fs * SKY_C[i] + K['ground'] * fg * GROUND_C[i] + K['fill'] * (0.4 + fo) * FILL_C[i]
               for i in range(3)]
        cache[key] = rgb
        return rgb
    return light


def bake(obs, rays=14, dist=1.4, lamps=()):
    out = base_bake(obs, rays=rays, dist=dist)
    if not lamps:
        return out
    light = light_bake(obs, lamps)
    # the lit faces: colour = albedo x light, stored as sqrt(colour / NORM) (NORM from the near level, the brightest 0.5 %)
    lit_out = []
    for ob in obs:
        me = ob.data
        me.calc_loop_triangles()
        cn = me.corner_normals
        mats = [me.materials[i].name for i in range(len(me.materials))]
        for tri in me.loop_triangles:
            mname = mats[tri.material_index]
            if not is_lit(ob, mname):
                continue
            gm0, col, al = E2.MAT[mname]
            fn = tri.normal
            ax = max(range(3), key=lambda i: abs(fn[i]))
            floorish = abs(fn.z) > 0.9 and tri.center.z < 0.3
            shell = ob.name.endswith('_interior') and not floorish
            for li, vi in zip(tri.loops, tri.vertices):
                p = me.vertices[vi].co
                n = Vector(cn[li].vector)
                L = light(p, n, floorish, shell)
                c = [col[i] * L[i] for i in range(3)]
                if ax == 2:
                    uv = (p.x * 0.25, p.y * 0.25)
                elif ax == 0:
                    uv = (p.y * 0.25, p.z * 0.25)
                else:
                    uv = (p.x * 0.25, p.z * 0.25)
                lit_out.append(((p.x, p.z, -p.y), (n.x, n.z, -n.y), uv, c, 1.0, 1.0))
    if NORM[0] is None:
        mx = sorted(max(v[3]) for v in lit_out)
        NORM[0] = mx[int(len(mx) * 0.995)]
        print('NORM', round(NORM[0], 5), 'median', round(mx[len(mx) // 2] / NORM[0], 4))
    k = NORM[0]
    out[8] = [(p, n, uv, tuple(math.sqrt(min(1.0, max(0.0, ci / k))) for ci in c), a, al) for (p, n, uv, c, a, al) in lit_out]
    return out


def make(level):
    far, box = level > 0, level == 2
    geo.Q['lathe'] = 0.45 if far else 0.55
    geo.Q['arch'] = 0.45 if far else 0.7
    ornament.Q['res'] = 2.7
    ornament.Q['skip'] = far
    parts.LOD['game'] = True
    parts.LOD['far'] = far
    mbs, top = building06.build(interiors=not box)
    W = mbs['walls']
    L, D = building06.L, building06.DEPTH
    for (ax, ay), (bx, by), m in (((L, 0), (0, 0), 'plinth'), ((0, 0), (0, D), 'wall'), ((0, D), (L, D), 'wall'), ((L, D), (L, 0), 'wall')):
        W.add([(ax, ay, -6.0), (bx, by, -6.0), (bx, by, 0.0), (ax, ay, 0.0)], [(0, 1, 2, 3)], m)
    if box:
        # the skin, the roof planes, the glass made opaque, the string course and cornice as they are
        R = mbs['roof']
        keep = geo.MB('S6_roofplanes')
        for f, m in zip(R.f, R.fm):
            if R.mats[m] == 'teja2':
                keep.add([R.v[i] for i in f], [tuple(range(len(f)))], 'teja2')
        G = mbs['glass']
        G.mats = ['glass' if m == 'sglass' else m for m in G.mats]
        S = geo.MB('S6_bands')
        building06.all_round({'stone': S, 'walls': geo.MB('_x')})
        mbs = {'walls': W, 'glass': G, 'roof': keep, 'stone': S}
    return mbs


def to_objects(mbs, tag):
    lib = {}
    for k, v in TABLE.items():
        E2.MAT[k] = v
        lib[k] = bpy.data.materials.get(k) or bpy.data.materials.new(k)
    obs = []
    for k, mb in mbs.items():
        if mb.v:
            missing = [m for m in mb.mats if m not in lib]
            assert not missing, (k, missing)
            mb.name = f'{tag}_{k}'
            obs.append(mb.build(lib, smooth=True, angle=32))
    return obs


if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for lvl in (0, 1, 2):
        tag = ['near', 'far', 'box'][lvl]
        obs = to_objects(make(lvl), tag)
        if lvl == 0:
            LAMPS0 = list(building06.LAMPS)     # the far level has no lamps of its own: it is lit by the near one's
        # the interior object is what the room finder looks at: rename the props so they are not taken for rooms
        for ob in obs:
            if ob.name.endswith('_props'):
                ob.name = ob.name.replace('_props', '_furn')
        for ob in obs:
            densify(ob, 0.9 if lvl else 0.5)
        t = time.time()
        out = bake(obs, rays=10 if lvl else 14, lamps=LAMPS0 if lvl < 2 else ())
        print('BAKED', tag, round(time.time() - t, 1), 's', 'tris', sum(len(v) for v in out.values()) // 3,
              {k: len(v) // 3 for k, v in sorted(out.items())})
        write(out, os.path.join(OUT, 'building06' + ['', '_far', '_box'][lvl] + '.irb'))
        for ob in obs:
            bpy.data.objects.remove(ob)
    print('DONE', round(time.time() - T0, 1))
