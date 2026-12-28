# Export La Armería (building20.py) for Isla Roja: three detail levels as 'IRB1' binaries and src/armeriamodels.js (its size, solids, lamps
# and the places at its counter, for herobuildings.js MODELS and armeria.js). Its light is baked into the vertex colours as the police
# station's (export19.py): the ambient occlusion, how much of the sky each point sees through the doors and windows (their glass lets it
# by), and the shop's own lamps, here with their shadows. Its maps, all its own but the paint, steel, cloth and stucco: textures20.py.
# usage: blender -b --factory-startup --python-exit-code 1 --python export20.py -- [<out dir>]   (env LEVELS=0,1,2 for some of them, js for
#        the plan alone; or, with Blender as a Python module, python export20.py -- [<out dir>])
import bpy, sys, os, time, json, math, random
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.environ.setdefault('NOTEX', '1')
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import geo, parts
import export13 as E
import building20 as B

WALL, WOOD, FLOOR, PRINT, ARMS = 0.3732, 0.2333, 0.2785, 0.3, 0.1       # the linear means of its maps, printed by means() below (the prints' and the guns' any number): herobuildings.js TEXTURES.armeria has the same
FINE = 16                            # the places on the prints and the guns' sheet are kept 16 times as large (the file has them in 1/1024): herobuildings.js divides
TILE = {**E.TILE, 0: 6.0, 1: 2.0, 2: 2.0, 7: 2.52, 9: B.WOOD, 10: 4.0, 11: 1.0}
g3 = lambda v: (v, v, v)
MAT = {**E.MAT,
    'cal': (0, tuple(WALL * c for c in (1.24, 1.3, 1.27)), 1.0), 'cal_in': (0, tuple(WALL * c for c in (0.98, 0.97, 0.92)), 1.0), 'print': (12, g3(PRINT), 1.0),
    'render': (10, (0.33, 0.275, 0.205), 1.0), 'ceil': (10, (0.4, 0.42, 0.4), 1.0), 'garden': (10, (0.4, 0.33, 0.235), 1.0), 'plinth': (10, (0.24, 0.2, 0.15), 1.0), 'roof': (10, (0.24, 0.2, 0.17), 1.0),
    'cast': (10, (0.44, 0.385, 0.295), 1.0), 'step': (10, (0.36, 0.33, 0.28), 1.0), 'dirt': (10, (0.17, 0.135, 0.085), 1.0), 'shadow_c': (11, (0.05, 0.047, 0.036), 1.0),
    'floor': (7, g3(FLOOR), 1.0),
    'door': (9, (0.12, 0.069, 0.042), 1.0), 'door_g': (9, (0.16, 0.2, 0.16), 1.0), 'signframe': (9, (0.05, 0.075, 0.06), 1.0), 'shut': (9, (0.25, 0.25, 0.205), 1.0), 'back': (9, (0.17, 0.115, 0.07), 1.0),
    'mahog': (9, (0.105, 0.034, 0.018), 1.0), 'mahog_l': (9, (0.15, 0.052, 0.027), 1.0), 'shelf': (9, (0.085, 0.042, 0.024), 1.0), 'shelf_d': (9, (0.055, 0.029, 0.018), 1.0), 'frame': (9, (0.065, 0.034, 0.019), 1.0),
    'pegframe': (9, (0.12, 0.057, 0.026), 1.0), 'pegplain': (9, (0.33, 0.15, 0.052), 1.0), 'bench': (9, (0.25, 0.155, 0.08), 1.0), 'chair': (9, (0.2, 0.105, 0.05), 1.0), 'crate': (9, (0.3, 0.17, 0.075), 1.0), 'oak': (9, (0.34, 0.2, 0.1), 1.0),
    'fanblade': (9, (0.5, 0.47, 0.38), 1.0), 'bone': (11, (0.55, 0.48, 0.34), 1.0), 'pole': (9, (0.17, 0.135, 0.1), 1.0), 'bark': (11, (0.14, 0.1, 0.065), 1.0),
    'grip': (9, (0.12, 0.052, 0.022), 1.0), 'gun': (13, g3(ARMS), 1.0),
    'bluing': (2, (0.035, 0.037, 0.043), 1.0), 'nickel': (2, (0.4, 0.4, 0.38), 1.0), 'iron': (2, (0.022, 0.022, 0.023), 1.0), 'castb': (2, (0.05, 0.065, 0.075), 1.0), 'rustbox': (2, (0.075, 0.05, 0.035), 1.0), 'steel': (2, (0.13, 0.13, 0.13), 1.0), 'steel_l': (2, (0.33, 0.33, 0.32), 1.0),
    'brass': (2, (0.5, 0.32, 0.1), 1.0), 'copper2': (2, (0.42, 0.18, 0.08), 1.0), 'conduit': (1, (0.42, 0.46, 0.4), 1.0), 'cable': (1, (0.02, 0.02, 0.02), 1.0), 'fan': (1, (0.55, 0.53, 0.46), 1.0), 'meter': (1, (0.16, 0.17, 0.17), 1.0), 'tank': (1, (0.04, 0.14, 0.33), 1.0),
    'thermo': (1, (0.5, 0.33, 0.05), 1.0), 'till': (9, (0.1, 0.045, 0.025), 1.0), 'bakelite': (1, (0.015, 0.014, 0.014), 1.0), 'radio': (9, (0.17, 0.08, 0.035), 1.0), 'bikepaint': (1, (0.018, 0.018, 0.02), 1.0), 'can_y': (1, (0.62, 0.42, 0.04), 1.0), 'can_b': (1, (0.06, 0.13, 0.28), 1.0),
    'case_b': (1, (0.075, 0.04, 0.024), 1.0), 'case_g': (1, (0.07, 0.085, 0.05), 1.0), 'shell_r': (1, (0.4, 0.035, 0.025), 1.0), 'shell_g': (1, (0.05, 0.16, 0.06), 1.0), 'paperw': (11, (0.6, 0.56, 0.44), 1.0), 'cloth_y': (11, (0.42, 0.33, 0.17), 1.0),
    'leather': (11, (0.23, 0.09, 0.035), 1.0), 'leather_d': (11, (0.1, 0.045, 0.022), 1.0), 'mat': (11, (0.42, 0.37, 0.24), 1.0), 'rag': (11, (0.45, 0.4, 0.31), 1.0), 'felt': (11, (0.44, 0.4, 0.28), 1.0), 'vest': (11, (0.24, 0.235, 0.18), 1.0), 'vest_d': (11, (0.17, 0.165, 0.12), 1.0),
    'bag': (11, (0.2, 0.2, 0.19), 1.0), 'bag_r': (11, (0.3, 0.12, 0.09), 1.0), 'kraft': (11, (0.36, 0.25, 0.13), 1.0),
    'leaf0': (1, (0.075, 0.17, 0.03), 1.0), 'leaf1': (1, (0.1, 0.21, 0.04), 1.0), 'leaf2': (1, (0.055, 0.13, 0.025), 1.0), 'leaf3': (1, (0.14, 0.22, 0.05), 1.0), 'stem': (1, (0.16, 0.2, 0.08), 1.0),
    'flag_b': (11, (0.015, 0.06, 0.3), 1.0), 'flag_w': (11, (0.75, 0.75, 0.73), 1.0), 'flag_r': (11, (0.5, 0.012, 0.02), 1.0),
    'pane': (6, (0.045, 0.05, 0.05), 0.05), 'pane_d': (6, (0.12, 0.13, 0.12), 0.05), 'shadow': (5, (0.02, 0.018, 0.015), 0.0),
}

def means():
    """The maps' linear means, as the game divides them out."""
    lin = lambda a: np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    for n in ('armeria_wall', 'armeria_wood', 'armeria_floor'):
        im = bpy.data.images.load(os.path.join(HERE, '..', '..', 'assets', 'buildings', n + '_diff.jpg')); a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a)
        print('MEAN', n, round(float(lin(a.reshape(-1, 4)[:, :3]).mean()), 4)); bpy.data.images.remove(im)


# how finely the walls and floors are cut for the baked light (along, up, floors), at each level
GRID = [(0.3, 0.3, 0.25), (1.2, 1.1, 1.6), (3.0, 2.6, 6.0)]


def make(level):
    far, box = level > 0, level == 2
    geo.Q['lathe'] = 0.6 if far else 1.0
    geo.Q['arch'] = 1.0
    parts.LOD['game'], parts.LOD['far'] = True, far
    B.LOD['far'], B.LOD['box'] = far, box
    M, L, top, solids = B.build()
    for k in ('walls', 'ground'):
        if not M[k].uv or k == 'ground':
            E.densify(M[k], *GRID[level])
        else:                              # (the sign is among the walls of the plainest level: kept whole)
            pass
    return M, top, solids


def grain(mb):
    """Lays the wood on every wooden face: its grain along the face's longest side, each board a piece of its own."""
    for i, (f, m) in enumerate(zip(mb.f, mb.fm)):
        if i in mb.uv or MAT[mb.mats[m]][0] != 9:
            continue
        ps = [Vector(mb.v[k]) for k in f]
        n = Vector((0, 0, 0))
        for a, b in zip(ps, ps[1:] + ps[:1]):
            n += a.cross(b)
        if n.length < 1e-10:
            mb.uv[i] = [(0.0, 0.0)] * len(f); continue
        n.normalize(); g = max((b - a for a, b in zip(ps, ps[1:] + ps[:1])), key=lambda e: e.length).normalized()
        k = max(range(3), key=lambda q: abs(g[q])); g = -g if g[k] < 0 else g
        c = g.cross(n); k = max(range(3), key=lambda q: abs(c[q])); c = -c if c[k] < 0 else c
        o = mb.part[i]; ou, ov = (o * 0.3771) % 1.0, (o * 0.7137) % 1.0
        mb.uv[i] = [(p.dot(g) / B.WOOD + ou, p.dot(c) / B.WOOD + ov) for p in ps]


def split(mb, size):
    """Cuts the big four-sided faces, with their places on the maps, so the baked light has points to fall on. size: material -> metres."""
    F0, M0, P0, U0 = mb.f, mb.fm, mb.part, mb.uv
    mb.f, mb.fm, mb.part, mb.uv = [], [], [], {}
    for i, (f, m) in enumerate(zip(F0, M0)):
        L, uv = size(mb.mats[m]), U0.get(i)
        ps = [Vector(mb.v[k]) for k in f] if L and len(f) == 4 else None
        nu, nv = (max(1, math.ceil(max((ps[1] - ps[0]).length, (ps[2] - ps[3]).length) / L - 0.01)), max(1, math.ceil(max((ps[3] - ps[0]).length, (ps[2] - ps[1]).length) / L - 0.01))) if ps else (1, 1)
        if ps and (min((ps[1] - ps[0]).length, (ps[3] - ps[0]).length) < 0.012):
            nu = nv = 1
        if nu * nv == 1:
            if uv: mb.uv[len(mb.f)] = uv
            mb.f.append(f); mb.fm.append(m); mb.part.append(P0[i]); continue
        mix = lambda q, s, t: (q[0] * (1 - s) + q[1] * s) * (1 - t) + (q[3] * (1 - s) + q[2] * s) * t
        uq = [Vector(u) for u in uv] if uv else None; b = len(mb.v)
        for a in range(nv + 1):
            mb.v += [tuple(mix(ps, c / nu, a / nv)) for c in range(nu + 1)]
        for a in range(nv):
            for c in range(nu):
                if uq: mb.uv[len(mb.f)] = [tuple(mix(uq, (c + x) / nu, (a + y) / nv)) for x, y in ((0, 0), (1, 0), (1, 1), (0, 1))]
                k = b + a * (nu + 1) + c; mb.f.append([k, k + 1, k + nu + 2, k + nu + 1]); mb.fm.append(m); mb.part.append(P0[i])


def to_objects(M, tag):
    """Each builder as an object, with its faces' places on the prints, the guns' sheet and the wood (the UV map 'Print')."""
    lib = {k: bpy.data.materials.get('a~' + k) or bpy.data.materials.new('a~' + k) for k in MAT}
    obs = []
    for k, mb in M.items():
        if not mb.v:
            continue
        if k not in ('walls', 'ground'):
            grain(mb)
            if tag == 'near':
                split(mb, {'print': lambda m: 0.16, 'wood': lambda m: 0.34, 'cloth': lambda m: 0.3}.get(k, lambda m: 0))
        else:
            mb.uv = {i: u for i, u in mb.uv.items() if len(mb.f) > i and mb.mats[mb.fm[i]] == 'print'}; mb.part = [0] * len(mb.f); grain(mb)
        me = bpy.data.meshes.new(f'{tag}_{k}'); me.from_pydata(mb.v, [], mb.f)
        for m in mb.mats:
            me.materials.append(lib[m])
        me.polygons.foreach_set('material_index', mb.fm)
        uv = me.uv_layers.new(name='Print')
        if mb.uv:
            u = np.zeros((len(me.loops), 2), np.float32)
            for f, c in mb.uv.items():
                p = me.polygons[f]; u[p.loop_start:p.loop_start + len(c)] = c
            uv.data.foreach_set('uv', u.ravel())
        me.validate(clean_customdata=False)
        import bmesh
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(50 if k in ('guns', 'cloth') else 34))
        ob = bpy.data.objects.new(me.name, me); bpy.context.scene.collection.objects.link(ob); obs.append(ob)
    return obs


def indoors(p):
    return B.T - 0.03 < p.x < B.W - B.T + 0.03 and B.T - 0.03 < p.y < B.D - B.T + 0.03 and -0.05 < p.z < B.CEIL + 0.01


def bake(obs, top, level):
    rays, sky_rays, lamp_rays = (12, 24, 4) if level == 0 else (8, 16, 2) if level == 1 else (8, 12, 1)
    V_, F_ = [], []
    for ob in obs:
        if ob.name.endswith('_glass'):
            continue                       # (the light comes in through it)
        me = ob.data; b = len(V_)
        V_.extend(v.co.copy() for v in me.vertices); F_.extend([b + i for i in p.vertices] for p in me.polygons)
    bvh = BVHTree.FromPolygons(V_, F_, epsilon=0.0)
    rnd = random.Random(1)

    def hemi(n):
        out = []
        for i in range(n):
            u, a = (i + 0.5) / n, 2 * math.pi * ((i * 0.618034) % 1.0)
            r = math.sqrt(u); out.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
        return out
    dirs, sdirs, cache = hemi(rays), hemi(sky_rays), {}
    lamps = [(Vector(l[:3]), l[3], [Vector((rnd.uniform(-0.2, 0.2), rnd.uniform(-0.2, 0.2), rnd.uniform(-0.05, 0.05))) for _ in range(lamp_rays)]) for l in B.INDOOR]

    def look(p, n):
        """(how open p is near by, how much sky it sees, the lamps on it) on the side n faces."""
        key = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key in cache:
            return cache[key]
        t = n.orthogonal().normalized(); bt = n.cross(t); o = p + n * 0.006
        rot = (hash(key) % 628) / 100.0; cr, sr = math.cos(rot), math.sin(rot)
        turn = lambda d: t * (d[0] * cr - d[1] * sr) + bt * (d[0] * sr + d[1] * cr) + n * d[2]
        hit = sum(1.0 - 0.5 * q[3] / 1.2 for q in (bvh.ray_cast(o, turn(d), 1.2) for d in dirs) if q[0] is not None)
        vis = 0.0
        for d in sdirs:
            w = turn(d)
            if bvh.ray_cast(o, w, 90.0)[0] is None:
                vis += 1.0 if w.z > -0.05 else 0.6
        L = 0.0
        if indoors(p):
            for c, pw, js in lamps:
                f0 = c - o; d2 = f0.length_squared
                if d2 > 40:
                    continue
                f = max(0.0, n.dot(f0) / math.sqrt(d2 + 1e-6))
                see = 0.0
                if f > 0:
                    for j in js:
                        q = c + j - o; ln = q.length
                        see += bvh.ray_cast(o, q / ln, max(0.01, ln - 0.3))[0] is None
                    see /= len(js)
                L += pw * (0.16 + 0.84 * f * see) / (0.55 + d2 / 5.5)      # (a little always comes round, off the walls)
        r = cache[key] = (1.0 - hit / len(dirs), vis / len(sdirs), L)
        return r

    out, fbm = {}, E.E10.fbm
    for ob in obs:
        me = ob.data; me.calc_loop_triangles()
        cn, mats = me.corner_normals, [m.name[2:] for m in me.materials]
        uvs = me.uv_layers['Print'].data
        for tri in me.loop_triangles:
            gm, col, al = MAT[mats[tri.material_index]]
            fn = tri.normal; ax = max(range(3), key=lambda i: abs(fn[i])); sc = 1 / TILE.get(gm, 4.0)
            pv = [me.vertices[vi].co for vi in tri.vertices]
            a_, b_ = (0, 1) if ax == 2 else (1, 2) if ax == 0 else (0, 2)
            flat = lambda q: ((q[a_] + (3.7 if ax == 0 else 0)) * sc, (q[b_] + (0.9 if ax != 2 else 0)) * sc)
            us = [tuple(uvs[li].uv) for li in tri.loops] if gm in (9, 12, 13) else [((q.x - B.T) * sc, (q.y - B.T) * sc) for q in pv] if gm == 7 else [flat(q) for q in pv]
            if gm in (12, 13):
                us, ou, ov = [(u * FINE, v * FINE) for u, v in us], 0, 0
            else:
                ou, ov = math.floor(min(u for u, _ in us)), math.floor(min(v for _, v in us))
            for li, vi, uv0 in zip(tri.loops, tri.vertices, us):
                p = me.vertices[vi].co; n = Vector(cn[li].vector)
                if gm in (3, 4, 5, 6):
                    out.setdefault(gm, []).append(((p.x, p.z, -p.y), (n.x, n.z, -n.y), (0, 0), col, 1.0, al)); continue
                q, r = look(p, n), look(p, -n)
                a, s, L = max(q[0], r[0]), max(q[1], r[1]), max(q[2], r[2])
                k = 0.62
                g = a ** 1.6
                if indoors(p):
                    light = 0.2 + 0.8 * s ** 0.55 + 0.95 * min(1.7, L) * a ** 0.7
                    light *= 1.05 if gm in (7, 10) else 1.55 if gm == 0 else 1.45      # (the game's own light in a room is dim: its walls and goods stand in the daylight of the open doors)
                    m = 1.0 + 0.08 * (fbm(p.x * 0.5 + p.z * 0.3, p.y * 0.5 + p.z * 0.2, 7) - 0.5)
                    if gm == 0:
                        m *= 1 - 0.16 * max(0.0, 1 - p.z / 0.6)
                    if gm == 7:                      # the floor: darker in broad patches, worn pale where people walk
                        m *= 0.86 + 0.24 * fbm(p.x * 0.7, p.y * 0.7, 9)
                    w = (light * m, light * m * (0.985 if L > 0.3 else 1.0), light * m * (0.93 if L > 0.5 else 0.98))
                else:
                    light = 0.3 + 0.7 * s ** 0.55
                    nn = n if abs(n.z) > 0.6 or abs(fn[2]) > 0.6 else Vector(fn)
                    w = E.E10.weather(bvh, p, nn, gm if gm not in (12, 13) else 1, 0.0, None, top, 201) if gm not in (2, 13) else (1.0, 1.0, 1.0)
                    if mats[tri.material_index] in ('cast', 'garden', 'render') and p.z > 1.0:     # soot and lichen: black on the ledges, down from the wall's cap
                        t = p.x + p.y; zt = 2.45 if mats[tri.material_index] == 'garden' else 6.0
                        d = 0.62 * max(0.0, min(1.0, 1.1 * fbm(t * 1.4, p.z * 1.2, 43) + 0.35 * fbm(t * 4.0, p.z * 2.0, 44) - (0.3 if mats[tri.material_index] == 'cast' else 0.35 + 0.5 * (zt - p.z))))
                        w = tuple(x * (1 - d) for x in w)
                    w = tuple(x * light for x in w)
                c = [min(1.0, col[i] * (1 - k + k * (E.GRIME[i] + (1 - E.GRIME[i]) * g)) * w[i]) for i in range(3)]
                uv = (uv0[0] - ou, uv0[1] - ov)
                out.setdefault(gm, []).append(((p.x, p.z, -p.y), (n.x, n.z, -n.y), uv, c, a, al))
    return out


def write_js(solids):
    f = lambda v: 'null' if v is None else f'{v:g}'
    row = lambda b: '[' + ', '.join(f(None if v is None else round(v, 2)) for v in b) + ']'
    js = os.path.join(HERE, '..', '..', 'src', 'armeriamodels.js')
    out = ['// Generated by tools/buildings/export20.py (do not edit): La Armería, the gun shop (building20.py), for herobuildings.js MODELS.',
           '// boxes: its solids [x0, x1, y0, y1, height] (null: the whole building\'s); air: what is over its room and its doorway [x0, x1, y0, y1, from, to];',
           '// lights: the lamps\' bulbs [x, y, z].',
           'export const ARMERIA_MODELS = {',
           f"  {B.ID}: {{ name: {json.dumps(B.NAME, ensure_ascii=False)}, kind: 'row', LA: {B.LA:g}, LB: {B.LB:g}, H: {B.HEIGHT:g}, flat: 1.6, tex: 'armeria', side: [0, 0, 0, 0], tallEnd: 0, ownShadow: true,",
           '    boxes: [' + ', '.join(row(b) for b in solids) + '],',
           '    air: [' + ', '.join(row(b) for b in B.AIR) + '],',
           '    lights: [' + ', '.join(row(b) for b in B.LIGHTS) + '] },', '};',
           '/** The door [from, to] along the front, the room [x0, x1, y0, y1], its ceiling; the gunsmith\'s place behind the counter [x, y, the way he looks: dx, dy] and the customer\'s [x, y]. */',
           f'export const ARMERIA = {{ id: {json.dumps(B.ID)}, DOOR: {row(B.DR)}, ROOM: {row((B.T, B.W - B.T, B.T, B.D - B.T))}, CEIL: {B.CEIL:g}, W: {B.W:g}, D: {B.D:g}, LA: {B.LA:g}, LB: {B.LB:g}, KEEPER: {row(B.KEEPER)}, BUY: {row(B.BUY)} }};']
    open(js, 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')
    print('WROTE', js)


if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    lv = os.environ.get('LEVELS', '0,1,2')
    if lv == 'means':
        means(); sys.exit(0)
    if lv == 'js':
        B.LOD['far'] = B.LOD['box'] = False
        write_js(B.build()[3]); sys.exit(0)
    for lvl in [int(v) for v in lv.split(',')]:
        t = time.time()
        M, top, solids = make(lvl)
        obs = to_objects(M, ['near', 'far', 'box'][lvl])
        out = bake(obs, top, lvl)
        E.write(out, os.path.join(OUT, B.ID + ['', '_far', '_box'][lvl] + '.irb'))
        print('LEVEL', lvl, round(time.time() - t, 1), 's', sum(len(v) for v in out.values()) // 3, 'tris', {k: len(mb.f) for k, mb in M.items() if mb.f})
        if lvl == 0:
            write_js(solids)
        for ob in obs:
            bpy.data.objects.remove(ob)
