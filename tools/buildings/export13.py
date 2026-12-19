# Export the hangars of the Almacenes del Puerto (hangar13.py: buildings 13 to 17) for Isla Roja: three detail levels each as 'IRB1'
# binaries (format: export_game.py), the texture set they are drawn with ('nave' in herobuildings.js TEXTURES: nave_brick_*, the walls,
# material 0; nave_conc_*, the floors, sills and copings, material 7; nave_timber_*, the joinery, crates and casks, material 9), and
# hangars.json (each model's size and its solid boxes, for herobuildings.js MODELS).
# usage: blender -b --factory-startup --python-exit-code 1 --python export13.py -- [<out dir>]   (env ONLY=building14 for one,
#        TEXONLY=1 for the maps alone, NOTEX=1 to keep the maps there are)
#
# The light inside: every vertex gets, besides the ambient occlusion of what is near it, how much of the sky it sees (long rays: inside,
# the sky shows only through the doors, the skylights and the windows), so the hangars are dim inside, brighter towards the open doors
# and under the skylights, as the game's own sky light cannot tell (it lights inside and out alike).
import bpy, sys, os, math, random, time, json
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geo, parts, hangar13 as H
import export10 as E10
from export02 import _blur, _norm
from export_game import write

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
TILE = {0: 1.5, 1: 2.0, 2: 2.0, 7: 4.0, 9: 2.0, 10: 3.0, 11: 1.0, 12: 2.6}  # metres per repeat of each map (1 paint, 2 metal, 10 the limewashed
# brick inside, 11 cloth)
MEANS = {'brick': 0.0779, 'conc': 0.2468, 'timber': 0.1227, 'lime': 0.3601, 'metal': 0.1972, 'paint': 0.2702, 'cloth': 0.2016, 'box': 0.2929}   # (linear means, printed by the texture pass: kept in step by hand)
GRIME = (0.34, 0.31, 0.27)

MB_ = MEANS['brick']
MAT = {
    # walls: the brick map in its own colours (its mean brought to this), the darker engineering brick, the reveals
    'brick': (0, (MB_, MB_, MB_), 1.0), 'brick_dk': (0, (0.045, 0.04, 0.045), 1.0), 'brick_rv': (0, (MB_ * 0.85,) * 3, 1.0),
    'wash': (7, (0.52, 0.51, 0.47), 1.0),                     # whitewash on the lower walls inside (the concrete map under it)
    'pave0': (7, (0.22, 0.215, 0.2), 1.0), 'pave1': (7, (0.25, 0.24, 0.22), 1.0), 'pave2': (7, (0.2, 0.2, 0.19), 1.0),
    'pave3': (7, (0.24, 0.225, 0.2), 1.0), 'joint': (7, (0.05, 0.048, 0.046), 1.0), 'joint_w': (7, (0.13, 0.125, 0.118), 1.0),
    'concrete': (7, (0.3, 0.29, 0.27), 1.0), 'coping': (7, (0.42, 0.41, 0.38), 1.0), 'paint_y': (7, (0.55, 0.38, 0.04), 1.0),
    'stain': (7, (0.08, 0.075, 0.07), 1.0), 'grate': (7, (0.05, 0.05, 0.05), 1.0), 'shavings': (7, (0.5, 0.38, 0.22), 1.0),
    'shadow': (5, (0.012, 0.011, 0.01), 0.0),
    'steel': (2, (0.045, 0.05, 0.055), 1.0), 'castiron': (2, (0.03, 0.032, 0.035), 1.0), 'shutter': (2, (0.06, 0.065, 0.07), 1.0),
    'zinc': (2, (0.22, 0.23, 0.22), 1.0), 'rustsheet': (2, (0.16, 0.06, 0.025), 1.0), 'rust': (2, (0.14, 0.05, 0.02), 1.0),
    'chrome': (2, (0.55, 0.55, 0.55), 1.0), 'copper': (2, (0.5, 0.2, 0.08), 1.0), 'railhead': (2, (0.3, 0.3, 0.3), 1.0),
    'engine': (2, (0.04, 0.05, 0.05), 1.0),
    # old glass, dirty (alpha 0.05: herobuildings.js lets the sun through it, so its light falls in patches on the floor inside)
    'glass': (3, (0.09, 0.1, 0.09), 0.05), 'glass_d': (3, (0.16, 0.16, 0.13), 0.05), 'glass_sky': (3, (0.1, 0.11, 0.1), 0.05),
    'puddle': (3, (0.035, 0.038, 0.038), 1.0),
    # inside: limewashed brick gone grey with soot, a darker distemper dado; fallen brick; stains on the floor
    'lime': (10, (0.62, 0.61, 0.57), 1.0), 'lime_dado': (10, (0.36, 0.39, 0.35), 1.0), 'rubble': (0, (0.075, 0.06, 0.055), 1.0),
    'stain_r': (7, (0.2, 0.075, 0.03), 1.0), 'stain_g': (7, (0.1, 0.125, 0.1), 1.0), 'stain_o': (7, (0.32, 0.22, 0.07), 1.0),
    'dust': (7, (0.4, 0.38, 0.34), 1.0),
    'glass_car': (3, (0.02, 0.025, 0.03), 1.0), 'bottle': (3, (0.05, 0.08, 0.03), 1.0),
    'lampglass': (4, (0.85, 0.8, 0.66), 0.85),
    # paint and the rest (material 1: plain, dielectric)
    'paint_k': (1, (0.015, 0.015, 0.015), 1.0), 'paint_w': (1, (0.7, 0.7, 0.66), 1.0), 'enamel_w': (1, (0.72, 0.72, 0.68), 1.0),
    'enamel_g': (1, (0.04, 0.12, 0.07), 1.0), 'steel_g': (1, (0.06, 0.1, 0.075), 1.0), 'paint_yel': (1, (0.6, 0.38, 0.02), 1.0),
    'paint_r': (1, (0.35, 0.03, 0.02), 1.0), 'rubber': (1, (0.02, 0.02, 0.02), 1.0), 'taillight': (1, (0.4, 0.02, 0.02), 1.0),
    'car_r': (1, (0.42, 0.035, 0.03), 1.0), 'car_b': (1, (0.12, 0.3, 0.33), 1.0), 'car_c': (1, (0.55, 0.48, 0.34), 1.0),
    'drum_r': (1, (0.3, 0.04, 0.02), 1.0), 'drum_b': (1, (0.03, 0.06, 0.15), 1.0), 'drum_g': (1, (0.05, 0.12, 0.05), 1.0),
    'drum_w': (1, (0.55, 0.55, 0.5), 1.0), 'sack': (11, (0.36, 0.27, 0.15), 1.0), 'net': (11, (0.04, 0.09, 0.07), 1.0), 'weed': (1, (0.13, 0.17, 0.05), 1.0), 'weed_dry': (1, (0.3, 0.26, 0.12), 1.0), 'tarp': (11, (0.07, 0.1, 0.08), 1.0),
    'buoy_o': (1, (0.6, 0.15, 0.02), 1.0), 'buoy_w': (1, (0.65, 0.65, 0.6), 1.0), 'paper': (1, (0.7, 0.68, 0.6), 1.0),
    # timber (the timber map): raw, dark, painted cream, the casks, the boat's paint, the boxcar
    'timber': (9, (0.32, 0.25, 0.17), 1.0), 'timber_dk': (9, (0.15, 0.11, 0.075), 1.0), 'timber_gr': (9, (0.22, 0.2, 0.17), 1.0), 'timber_cream': (9, (0.6, 0.55, 0.42), 1.0),
    'cask': (9, (0.22, 0.13, 0.07), 1.0), 'cask_v': (9, (0.2, 0.12, 0.065), 1.0),
    'boat_w': (9, (0.62, 0.62, 0.58), 1.0), 'boat_r': (9, (0.32, 0.05, 0.03), 1.0), 'boat_b': (9, (0.04, 0.13, 0.3), 1.0),
    'boxcar': (9, (0.28, 0.08, 0.04), 1.0), 'boxcar_r': (2, (0.08, 0.04, 0.03), 1.0),
    # the containers' and skips' painted steel (material 12: the container map), faded by the sun: oxide red, blue, green, grey, orange,
    # cream, brown; the skips' yellow; their grimy insides. The racking: blue frames, orange beams (painted, material 1)
    'box_r': (12, (0.28, 0.07, 0.045), 1.0), 'box_b': (12, (0.07, 0.14, 0.24), 1.0), 'box_g': (12, (0.08, 0.16, 0.1), 1.0),
    'box_gr': (12, (0.3, 0.3, 0.28), 1.0), 'box_o': (12, (0.42, 0.16, 0.05), 1.0), 'box_w': (12, (0.45, 0.42, 0.33), 1.0),
    'box_br': (12, (0.17, 0.09, 0.05), 1.0), 'box_y': (12, (0.5, 0.33, 0.03), 1.0), 'box_in': (12, (0.09, 0.085, 0.075), 1.0),
    'rack_b': (1, (0.04, 0.1, 0.25), 1.0), 'rack_o': (1, (0.55, 0.16, 0.02), 1.0),
}
NOWEATHER = {2, 3, 4, 5}
TABLE = {}


# ------------------------------------------------------------------ the grid (walls and floors), so the light has vertices to show on
def densify(mb, dh, dz, dfloor):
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
        if len(zs) == 1 and len(xs) == 2 and len(ys) == 2:          # a level rectangle (a floor)
            if (xs[1] - xs[0]) * (ys[1] - ys[0]) < 1.5:
                nf.append(fc); nm.append(m); continue
            hs, vs = cuts(xs[0], xs[1], dfloor), cuts(ys[0], ys[1], dfloor)
            mk = lambda a, b: (a, b, zs[0])
        elif len(zs) == 2 and ((len(xs) == 1 and len(ys) == 2) or (len(ys) == 1 and len(xs) == 2)):
            on_x = len(xs) == 1
            a0, a1 = (ys if on_x else xs)
            if (a1 - a0) * (zs[1] - zs[0]) < 0.6:
                nf.append(fc); nm.append(m); continue
            hs, vs = cuts(a0, a1, dh), cuts(zs[0], zs[1], dz)
            mk = (lambda a, b: (xs[0], a, b)) if on_x else (lambda a, b: (a, ys[0], b))
        else:
            nf.append(fc); nm.append(m); continue
        if len(hs) == 2 and len(vs) == 2:
            nf.append(fc); nm.append(m); continue
        e1 = Vector(ps[1]) - Vector(ps[0]); e2 = Vector(ps[2]) - Vector(ps[0])
        nrm = e1.cross(e2)
        base = len(nv)
        for b in vs:
            for a in hs:
                nv.append(mk(a, b))
        W = len(hs)
        for j in range(len(vs) - 1):
            for i in range(W - 1):
                q = (base + j * W + i, base + j * W + i + 1, base + (j + 1) * W + i + 1, base + (j + 1) * W + i)
                a, b, c = Vector(nv[q[0]]), Vector(nv[q[1]]), Vector(nv[q[2]])
                if (b - a).cross(c - a).dot(nrm) < 0:
                    q = q[::-1]
                nf.append(q); nm.append(m)
    mb.v, mb.f, mb.fm = nv, nf, nm


def make(hid, level):
    far, box = level > 0, level == 2
    geo.Q['lathe'] = 0.6 if far else 0.8
    geo.Q['arch'] = 0.6 if far else 1.0
    parts.LOD['game'] = True
    parts.LOD['far'] = far
    H.LOD['far'] = far
    H.LOD['box'] = box
    M, L, top, solids = H.build_yard() if hid == YARD else H.build(hid)
    if box:
        keep = {'walls', 'glass', 'iron', 'interior', 'ground'}
        M = {k: v for k, v in M.items() if k in keep}
    grid = [(0.5, 0.6, 0.55), (1.0, 1.0, 1.6), (2.5, 2.0, 4.0)][level] if hid != YARD else [(1.0, 1.0, 1.25), (2.0, 1.5, 4.0), (4.0, 3.0, 11.0)][level]
    for k in ('walls', 'ground'):
        if k in M:
            densify(M[k], *grid)
    if hid == YARD:          # (the yard's long runs, its walls' plinths and copings and the rails, cut every 12 m: the UVs stay small)
        for k in M:
            if k not in ('walls', 'ground'):
                densify(M[k], 12.0, 1000.0, 12.0)
    return M, L, top, solids


def to_objects(hid, mbs, tag):
    lib = {}
    for k, v in MAT.items():
        name = f'{hid}~{k}'
        TABLE[name] = v
        lib[k] = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    obs = []
    for k, mb in mbs.items():
        if mb.v:
            mb.name = f'{tag}_{hid}_{k}'
            obs.append(mb.build(lib, smooth=True, angle=32))
    return obs


def bake(obs, hid, top, rays=12, sky_rays=24, dist=1.4, probes=()):
    allv, allp = [], []
    for ob in obs:
        me = ob.data
        b = len(allv)
        allv.extend(v.co.copy() for v in me.vertices)
        allp.extend([b + i for i in p.vertices] for p in me.polygons)
    bvh = BVHTree.FromPolygons(allv, allp, epsilon=0.0)
    rnd = random.Random(1)

    def hemi(n):
        out = []
        for i in range(n):
            u, v = (i + 0.5) / n, rnd.random()
            r = math.sqrt(u); a = 2 * math.pi * v
            out.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
        return out
    dirs, sdirs = hemi(rays), hemi(sky_rays)
    cache, scache = {}, {}
    seed = H.HANGARS[hid]['seed'] if hid != YARD else 181

    def frame(n):
        t = n.orthogonal().normalized()
        return t, n.cross(t)

    def ao(p, n):
        key = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key in cache:
            return cache[key]
        t, bt = frame(n)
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

    def sky(p, n):
        """How much of the sky p sees on the side n faces (cosine-weighted; the ground below the horizon counts half: it is lit too)."""
        key = (round(p.x, 2), round(p.y, 2), round(p.z, 2), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key in scache:
            return scache[key]
        t, bt = frame(n)
        o = p + n * 0.01
        vis = 0.0
        rot = (hash(key) % 628) / 100.0
        cr, sr = math.cos(rot), math.sin(rot)
        for dx, dy, dz in sdirs:
            x, y = dx * cr - dy * sr, dx * sr + dy * cr
            d = t * x + bt * y + n * dz
            loc, nor, idx, dd = bvh.ray_cast(o, d, 90.0)
            if loc is None:
                vis += 1.0 if d.z > -0.05 else 0.6
        s = vis / len(sdirs)
        scache[key] = s
        return s

    # the light where each of the user's props stands (game: its instance colour): the sky it sees, up and to the four sides
    lights = []
    for pr in probes:
        q = Vector((pr[1], pr[2], pr[3] + 0.45))
        sv = sum(sky(q, Vector(n)) for n in ((0, 0, 1), (1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0))) / 5
        lights.append(round(min(1.0, 0.26 + 0.74 * sv ** 0.55), 3))
    out = {}
    for ob in obs:
        if ob.name.endswith('_proxy'):
            continue     # (the props' stand-ins: they shade, they are not drawn)
        me = ob.data
        me.calc_loop_triangles()
        cn = me.corner_normals
        mats = [me.materials[i].name for i in range(len(me.materials))]
        col_attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER') if os.environ.get('KEEPCOL') else None
        for tri in me.loop_triangles:
            gm, col, al = TABLE[mats[tri.material_index]]
            fn = tri.normal
            ax = max(range(3), key=lambda i: abs(fn[i]))
            sc = 1 / TILE.get(gm, 6.0)
            pv = [me.vertices[vi].co for vi in tri.vertices]
            if ax == 2:
                us, vs = [q.x * sc for q in pv], [q.y * sc for q in pv]
            elif ax == 0:
                us, vs = [q.y * sc for q in pv], [q.z * sc for q in pv]
            else:
                us, vs = [q.x * sc for q in pv], [q.z * sc for q in pv]
            ou, ov = math.floor(min(us)), math.floor(min(vs))        # (the maps repeat: each triangle's UVs brought down near 0)
            for li, vi in zip(tri.loops, tri.vertices):
                p = me.vertices[vi].co
                n = Vector(cn[li].vector)
                a = max(ao(p, n), ao(p, -n))
                g = a ** 1.6
                k = 0.6 if gm in (0, 7, 9, 10) else 0.7
                s = max(sky(p, n), sky(p, -n)) if gm not in (3, 4) else 1.0
                light = 0.3 + 0.7 * s ** 0.55
                if gm in NOWEATHER or s < 0.35:
                    nn = n if abs(n.z) > 0.6 or abs(fn[2]) > 0.6 else Vector(fn)
                    wm = (1.0, 1.0, 1.0) if gm in NOWEATHER else _inside(p, nn, seed)
                else:
                    nn = n if abs(n.z) > 0.6 or abs(fn[2]) > 0.6 else Vector(fn)
                    wm = E10.weather(bvh, p, nn, gm, al, None, top, seed)
                if gm == 7 and p.z < 0.05 and n.z > 0.6 and H.STAINS:
                    wm = _stain(p, wm, seed)
                c = [min(1.0, col[i] * (1 - k + k * (GRIME[i] + (1 - GRIME[i]) * g)) * wm[i] * light) for i in range(3)]
                if ax == 2:
                    uv = (p.x * sc - ou, p.y * sc - ov)
                elif ax == 0:
                    uv = (p.y * sc - ou, p.z * sc - ov)
                else:
                    uv = (p.x * sc - ou, p.z * sc - ov)
                out.setdefault(gm, []).append(((p.x, p.z, -p.y), (n.x, n.z, -n.y), uv, c, a, al))
                if col_attr:
                    col_attr.data[li].color = (c[0], c[1], c[2], 1.0)
    return (out, lights) if probes else out


# the floor's stains (hangar13.STAINS): each tints the concrete under it, strongest in the middle, its edge ragged with noise
STAIN_TINT = {'stain_r': (0.85, 0.42, 0.2), 'stain_g': (0.55, 0.78, 0.58), 'stain_o': (1.12, 0.78, 0.32), 'stain': (0.3, 0.29, 0.28),
              'shavings': (1.7, 1.25, 0.72),
              'dust': (1.35, 1.3, 1.2), 'wet': (0.48, 0.48, 0.5)}


def _stain(p, wm, seed):
    m = list(wm)
    for x, y, r, st, ang, kind, k in H.STAINS:
        dx, dy = p.x - x, p.y - y
        if abs(dx) > r * st + 0.6 or abs(dy) > r * st + 0.6:
            continue
        ca, sa = math.cos(ang), math.sin(ang)
        u, v = (dx * ca + dy * sa) / st, -dx * sa + dy * ca
        d = math.hypot(u, v) / r + 0.55 * (E10.fbm(p.x * 1.7 + x, p.y * 1.7 + y, seed + 21) - 0.5)
        w = k * max(0.0, min(1.0, (1.0 - d) / 0.55))
        if w <= 0:
            continue
        w = w * w * (3 - 2 * w)
        t = STAIN_TINT[kind]
        m = [m[i] * (1 - w + w * t[i]) for i in range(3)]
    return tuple(m)


def _inside(p, n, seed):
    """Inside, out of the weather: a mottle, the dirt of years on the floors (darker along the walls and in the traffic lanes)."""
    m = 1.0 + 0.14 * (E10.fbm(p.x * 0.4 + p.z * 0.3, p.y * 0.4 + p.z * 0.2, seed + 5) - 0.5)
    if n.z > 0.6 and p.z < 0.1:
        m *= 0.82 + 0.25 * E10.fbm(p.x * 0.25, p.y * 0.25, seed + 9)
        return (m, m, m * 0.98)
    if abs(n.z) < 0.6:       # the walls: soot gathered high up, grime run down in streaks, damp at the foot with a green tinge
        along = p.x + p.y
        soot = max(0.0, min(1.0, (p.z - 3.0) / 3.5))
        streak = E10.fbm(along * 1.3, p.z * 0.08, seed + 11)
        m *= (1 - 0.32 * soot) * (0.82 + 0.3 * streak)
        damp = max(0.0, 1 - p.z / 1.1)
        return (m * (1 - 0.3 * damp), m * (1 - 0.22 * damp), m * (1 - 0.3 * damp))
    return (m, m, m * 0.98)


# ------------------------------------------------------------------ the maps
def _save(name, rgb, nrm=None):
    S = rgb.shape[0]
    img = bpy.data.images.new(name + '_diff', S, S, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.concatenate([np.clip(rgb, 0, 1), np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    img.file_format = 'JPEG'
    img.save(filepath=os.path.join(OUT, name + '_diff.jpg'), quality=88)
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    nim = bpy.data.images.new(name + '_nor', S, S, alpha=False, is_data=True)
    nim.colorspace_settings.name = 'Non-Color'
    nim.pixels.foreach_set(np.concatenate([nrm * 0.5 + 0.5, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    nim.file_format = 'JPEG'
    nim.save(filepath=os.path.join(OUT, name + '_nor.jpg'), quality=86)
    return float(lin.mean())


def _normals(hgt, k):
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    nrm = np.stack([-gx * k, -gy * k, np.ones_like(hgt)], -1)
    return nrm / np.linalg.norm(nrm, axis=-1, keepdims=True)


def _ss(a, e0, e1):
    """Smoothstep from e0 to e1."""
    t = np.clip((a - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def _line(m, s, gain=1.1):
    """A one-pixel mask (lines, cracks) widened to a soft stroke of about 2s, its middle at full strength."""
    return np.clip(_blur(m, s) * 2.5066 * s * gain, 0, 1)


def _walks(S, rng, n, lmin, lmax, turn, branch=0.0, heading=None):
    """n wandering cracks (a mask 0..1, one pixel wide, wrapping round the tile): each strongest in its middle and tapering to its ends,
    holding its general line, some forking (branch: the chance a step forks)."""
    m = np.zeros((S, S))
    todo = []
    for _ in range(n):
        a = rng.uniform(0, 2 * math.pi) if heading is None else heading + rng.normal(0, 0.35) + (math.pi if rng.random() < 0.5 else 0.0)
        todo.append((rng.uniform(0, S), rng.uniform(0, S), a, rng.uniform(lmin, lmax), 1.0))
    while todo:
        x, y, a, L, w = todo.pop()
        a0, n_ = a, max(3, int(L))
        for s in range(n_):
            a += rng.normal(0, turn) + 0.06 * (a0 - a)
            x, y = (x + math.cos(a)) % S, (y + math.sin(a)) % S
            t = s / (n_ - 1)
            v = w * min(1.0, 6 * t, 6 * (1 - t)) ** 0.5
            iy, ix = int(y) % S, int(x) % S
            if v > m[iy, ix]:
                m[iy, ix] = v
            if branch and w > 0.5 and rng.random() < branch:
                todo.append((x, y, a + rng.choice((-1, 1)) * rng.uniform(0.5, 1.1), L * rng.uniform(0.15, 0.4), w * 0.6))
    return m


def _drops(S, rng, clusters, per, rmin, rmax, spread):
    """Round drops (a mask 0..1, soft-edged), in clusters of per about a centre."""
    m = np.zeros((S, S))
    for c in range(clusters):
        cx, cy = rng.uniform(0, S), rng.uniform(0, S)
        for k in range(per):
            x, y, r = cx + rng.normal(0, spread), cy + rng.normal(0, spread), rng.uniform(rmin, rmax)
            R = int(r * 1.4) + 2
            ix = np.arange(int(x) - R, int(x) + R + 1)
            iy = np.arange(int(y) - R, int(y) + R + 1)
            d = np.hypot(ix[None, :] + 0.5 - x, iy[:, None] + 0.5 - y) / r
            sub = np.ix_(iy % S, ix % S)
            m[sub] = np.maximum(m[sub], 1 - _ss(d, 0.7, 1.15))
    return m


def _bond(S, tile, courses, mod):
    """English garden-wall bond (three courses of stretchers, one of headers) over a tile: each pixel's course, its brick along the course,
    its place across the brick (0..1) and its distance (m) to the nearest joint along and across."""
    yy, xx = np.meshgrid((np.arange(S) + 0.5) / S, (np.arange(S) + 0.5) / S, indexing='ij')
    ry = yy * courses
    r = np.floor(ry).astype(int)
    fy = ry - r
    header = (r % 4) == 3
    blen = np.where(header, mod / 2, mod)
    off = np.where(header, mod / 4, np.where((r % 4) == 1, mod / 2, 0.0))
    rx = (xx * tile + off) / blen
    c = np.floor(rx).astype(int)
    fx = rx - c
    return r, c, fx, np.minimum(fx, 1 - fx) * blen, np.minimum(fy, 1 - fy) * (tile / courses)


def brick_map(S=2048):
    """Industrial red brick in English garden-wall bond, 1.5 m square (0.7 mm a pixel): deep red-brown, a few purple and blue-black
    overfired bricks, each with its sanded face and a darker flashed end; some spalled by frost and damp (the face gone, rougher, a fresher
    orange), arrises chipped; sooty grey mortar struck back and eroded in places, a white bloom of salts in patches, soot run down."""
    rng = np.random.default_rng(31)
    q = S / 1024
    N = lambda: rng.standard_normal((S, S))
    B = lambda sx, sy=None: _norm(_blur(N(), sx * q, (sx if sy is None else sy) * q))
    tile, courses, mod = TILE[0], 20, 0.25
    r, c, fx, dx, dy = _bond(S, tile, courses, mod)
    rough = B(2.0) * 0.0006 + B(6.0) * 0.0006 + B(0.8) * 0.00025
    edge = np.minimum(dx, dy) - 0.005 + rough
    brick = np.clip(edge / 0.0014, 0, 1)
    nb = int(tile / (mod / 2)) + 2
    bid = (r % courses) * nb * 2 + (c % (nb * 2))
    nid = courses * nb * 2
    pal = np.array([[0.5, 0.24, 0.17], [0.55, 0.27, 0.19], [0.45, 0.2, 0.15], [0.58, 0.3, 0.2], [0.4, 0.2, 0.17],
                    [0.36, 0.22, 0.21], [0.24, 0.17, 0.17], [0.62, 0.36, 0.25]])
    wts = np.array([5, 5, 4, 3, 2, 1.2, 0.8, 1.0]); wts /= wts.sum()
    pick = rng.choice(len(pal), nid, p=wts)
    shade = rng.uniform(0.86, 1.1, nid)
    flash = rng.uniform(-0.14, 0.14, nid)
    base = pal[pick][bid] * shade[bid][..., None]
    base *= (1 + flash[bid] * (fx - 0.5))[..., None]                       # (one end darker from the kiln)
    grain = B(0.55) * 0.045 + B(1.6) * 0.035
    blot = B(9) * 0.05 + B(2.0) * 0.04
    pits = _ss(B(1.1), 2.2, 2.7)
    bcol = base * (1 + blot + grain)[..., None] * (1 - 0.3 * pits[..., None])
    spall = (rng.random(nid) < 0.06)[bid] * _ss(B(6) + 0.4, 0.0, 0.2) * _ss(B(1.2), -1.2, -0.6) * brick
    bcol = bcol * (1 - spall[..., None]) + base * np.array([1.14, 1.06, 0.97]) * (1 + 0.07 * B(0.9))[..., None] * spall[..., None]
    chip = _ss(B(1.8), 1.5, 1.85) * (1 - _ss(edge, 0.002, 0.007)) * brick
    bcol *= (1 - 0.25 * chip)[..., None]
    ero = _ss(B(4), 0.3, 1.3)
    mort = np.array([0.42, 0.4, 0.37]) * ((1 + 0.1 * B(1.5)) * (1 - 0.28 * ero))[..., None]
    rgb = mort * (1 - brick[..., None]) + bcol * brick[..., None]
    eff = _ss(0.7 * B(30) + 0.3 * B(5), 1.0, 1.9) * (0.5 + 0.5 * _ss(B(1.2), -0.5, 1.0)) * (0.6 + 0.4 * (1 - brick)) * 0.5
    rgb = rgb * (1 - eff[..., None]) + np.array([0.76, 0.74, 0.7]) * eff[..., None]
    streak = np.clip(B(3, 90), 0, 2.5) / 2.5
    rgb *= (1 - 0.1 * streak)[..., None]
    soot = np.clip(B(50) * 0.5 + 0.5, 0, 1)
    rgb *= (0.84 + 0.16 * soot)[..., None]
    hgt = brick * (1 - 0.5 * pits) - 0.35 * spall * (1 + 0.3 * B(0.9)) - 0.4 * chip + 0.04 * grain / 0.08 * brick \
        - 0.08 * (1 - brick) - 0.08 * ero * (1 - brick)
    return _save('nave_brick', rgb, _normals(_blur(hgt, 0.7 * q), 2.4 * q))


def concrete_map(S=2048):
    """Old concrete, 4 m square (2 mm a pixel; the floors inside and the yard's slabs): the grey in broad clouds and the faint arcs of the
    power trowel; worn by traffic down to the aggregate in patches, pebbles of many tones; pores and pits; long branching cracks with dirt
    in them; patched repairs; drops of oil, each in a darker ring; black scuffs of tyres."""
    rng = np.random.default_rng(47)
    q = S / 1024
    N = lambda: rng.standard_normal((S, S))
    B = lambda sx, sy=None: _norm(_blur(N(), sx * q, (sx if sy is None else sy) * q))
    yy, xx = np.meshgrid(np.arange(S) + 0.5, np.arange(S) + 0.5, indexing='ij')
    big, mid, fine, grain = B(70), B(20), B(0.9), B(0.45)
    v = 0.55 * (1 + 0.055 * big + 0.04 * mid + 0.028 * fine + 0.022 * grain)
    trow = np.zeros((S, S))
    for k in range(14):
        cx, cy, R = rng.uniform(0, S), rng.uniform(0, S), rng.uniform(90, 220) * q
        ddx = (xx - cx + S / 2) % S - S / 2
        ddy = (yy - cy + S / 2) % S - S / 2
        rr = np.hypot(ddx, ddy)
        arc = np.clip(np.cos(np.arctan2(ddy, ddx) - rng.uniform(-math.pi, math.pi)) * 1.6 - 0.2, 0, 1)
        trow += np.sin(rr / (rng.uniform(5, 9) * q)) * np.exp(-((rr - R) / (0.45 * R)) ** 2) * arc
    trow = _blur(trow, 1.0 * q)
    v = v * (1 + 0.016 * trow)
    rgb = np.stack([v, v * 0.985, v * 0.955], -1)
    wear = _ss(0.6 * B(34) + 0.4 * B(9), 0.3, 1.4)
    stones = _ss(B(1.6), 0.95, 1.3)
    tone = np.clip(0.5 + 0.33 * B(2.2), 0, 1)[..., None]
    warm = _ss(B(2.6), 1.0, 1.5)[..., None]
    scol = np.concatenate([0.34 + 0.36 * tone, 0.33 + 0.35 * tone, 0.31 + 0.33 * tone], -1)
    scol = scol * (1 - 0.6 * warm) + np.array([0.55, 0.44, 0.33]) * (0.7 + 0.5 * tone) * 0.6 * warm
    ws = (stones * (0.12 + 0.88 * wear))[..., None]
    rgb = rgb * (1 - ws) + scol * ws
    rgb *= (1 + 0.035 * wear)[..., None]
    pores = _ss(B(0.7), 2.3, 2.8)
    pits = _ss(B(2.0), 2.4, 2.8)
    rgb *= (1 - 0.4 * pores - 0.3 * pits)[..., None]
    cr = _walks(S, rng, 4, 400 * q, 1000 * q, 0.1, 0.002 / q)
    core, halo = _line(cr, 0.5 * q) * np.clip(0.6 + 0.4 * B(30), 0.3, 1), _line(cr, 4.0 * q, 0.5)
    rgb *= (1 - 0.45 * core - 0.08 * halo)[..., None]
    patch, seam = np.zeros((S, S)), np.zeros((S, S))
    for k in range(2):
        cx, cy = rng.uniform(0, S), rng.uniform(0, S)
        hw, hh = rng.uniform(0.07, 0.15) * S, rng.uniform(0.05, 0.1) * S
        ddx = np.abs((xx - cx + S / 2) % S - S / 2) + 0.8 * q * B(1.5)
        ddy = np.abs((yy - cy + S / 2) % S - S / 2) + 0.8 * q * B(1.5)
        m_in = (1 - _ss(ddx, hw - q, hw + q)) * (1 - _ss(ddy, hh - q, hh + q))
        patch = np.maximum(patch, m_in)
        seam = np.maximum(seam, m_in * (1 - m_in) * 4)
    pcol = rgb * (0.9 + 0.03 * B(8))[..., None] * np.array([1.0, 1.0, 0.98])          # (the same concrete, a shade darker, newer)
    rgb = rgb * (1 - patch[..., None]) + pcol * patch[..., None]
    rgb *= (1 - 0.22 * seam)[..., None]
    oil = _blur(_drops(S, rng, 5, 9, 2 * q, 9 * q, 40 * q), 0.6 * q) * np.clip(0.8 + 0.2 * fine, 0, 1)
    ring = np.clip(_blur(oil, 6 * q) * 1.5 - oil, 0, 1) * 0.25
    rgb = rgb * (1 - 0.72 * oil[..., None]) + 0.72 * oil[..., None] * np.array([0.1, 0.09, 0.08])
    rgb *= (1 - ring)[..., None]
    sc = _blur(_lines(S, rng, 8, 300 * q, 900 * q, 0.35), 2.5 * q)
    rgb *= (1 - 0.12 * sc / (sc.max() + 1e-9))[..., None]
    hgt = 0.1 * big + 0.05 * mid + 0.05 * fine + 0.035 * grain + 0.03 * trow + 0.3 * stones * wear - 0.8 * core - 0.25 * halo \
        - 0.5 * pores - 0.6 * pits - 0.25 * seam + 0.05 * patch
    return _save('nave_conc', rgb, _normals(_blur(hgt, 0.6 * q), 1.6 * q))


def lime_map(S=2048):
    """Limewashed brick, 3 m square (1.5 mm a pixel; the inside walls, as in the user's photos of old works halls): the bricks' relief
    under two coats, the last grey-white, the older one cream; the last flaked off in patches to the cream and, in their hearts, both to
    the red brick and its dark mortar, each flake's edge a lighter broken lip with a shadow beside it; the wash thin on the arrises and
    darker in the joints where the dirt sits; a white bloom of salts round the bare brick, brown tide marks of old damp, hairline cracks,
    grime run down in streaks, a soot mottle, pores."""
    rng = np.random.default_rng(73)
    q = S / 1024
    N = lambda: rng.standard_normal((S, S))
    B = lambda sx, sy=None: _norm(_blur(N(), sx * q, (sx if sy is None else sy) * q))
    tile, courses, mod = TILE[10], 40, 0.25
    r, c, fx, dx, dy = _bond(S, tile, courses, mod)
    edge = np.minimum(dx, dy) - 0.006 + B(1.5) * 0.0013 + B(5) * 0.0008
    brick = np.clip(edge / 0.0018, 0, 1)
    bid = (r % courses) * 64 + (c % 64)
    pal = np.array([[0.46, 0.24, 0.18], [0.5, 0.27, 0.2], [0.42, 0.22, 0.17], [0.52, 0.31, 0.22], [0.38, 0.21, 0.18], [0.33, 0.22, 0.2]])
    pick = rng.choice(len(pal), courses * 64, p=np.array([5, 4, 4, 2, 2, 1.0]) / 18)
    bface = B(1.0) * 0.04 + B(4) * 0.05
    bcol = pal[pick][bid] * rng.uniform(0.85, 1.1, courses * 64)[bid][..., None] * (1 + bface)[..., None]
    mort = np.array([0.33, 0.31, 0.28]) * (1 + 0.1 * B(1.2))[..., None]
    raw = mort * (1 - brick[..., None]) + bcol * brick[..., None]
    res = _ss(B(2.5) + 0.9 * (1 - brick), 0.5, 1.5) * 0.45                    # the lime left in the joints and pores of the bare brick
    cream = np.array([0.68, 0.65, 0.57]) * (1 + 0.05 * B(8) + 0.03 * B(1.2))[..., None]
    raw = raw * (1 - res[..., None]) + cream * res[..., None]
    pn = 0.65 * B(42) + 0.33 * B(11) + 0.16 * B(3) + 0.07 * B(0.9)
    t1, t2 = np.quantile(pn, 0.80), np.quantile(pn, 0.92)
    off1 = _ss(pn, t1, t1 + 0.03)
    off2 = _ss(pn + 0.12 * B(2), t2, t2 + 0.03)
    white = np.array([0.79, 0.78, 0.74]) * (1 + 0.04 * B(14) + 0.02 * B(1.0))[..., None]
    white = white * (1 - 0.1 * (1 - brick))[..., None]
    coat = white * (1 - off1[..., None]) + cream * off1[..., None]
    rgb = coat * (1 - off2[..., None]) + raw * off2[..., None]
    thin = np.clip(1 - edge / 0.008, 0, 1) * 0.3 * (1 - off2)
    rgb = rgb * (1 - thin[..., None]) + raw * thin[..., None]
    c1, c2 = 1 - off1, 1 - off2
    for cv, k in ((c1, 0.7), (c2, 1.0)):
        b = _blur(cv, 1.3 * q)
        rgb *= (1 - k * 0.9 * np.clip(b - cv, 0, 1) + k * 0.6 * np.clip(cv - b, 0, 1))[..., None]
    salt = np.clip(_blur(c2, 8 * q) * off2 * 2.0, 0, 1) * _ss(B(2), -0.3, 1.0) * 0.45
    rgb = rgb * (1 - salt[..., None]) + np.array([0.8, 0.79, 0.75]) * salt[..., None]
    tn = 0.8 * B(36) + 0.2 * B(8)
    tide = np.exp(-((tn - 1.25) / 0.04) ** 2) * 0.1 + np.exp(-((tn - 1.55) / 0.04) ** 2) * 0.07 + _ss(tn, 1.2, 1.3) * 0.04
    rgb *= (1 - tide[..., None] * np.array([0.6, 0.75, 1.0]))
    cr = _walks(S, rng, 5, 300 * q, 800 * q, 0.15, 0.004 / q, heading=math.pi / 2)
    core = _line(cr, 0.55 * q) * (1 - off2)
    rgb *= (1 - 0.45 * core)[..., None]
    streak = B(2.2, 80) * 0.5 + B(9, 160) * 0.5
    rgb *= (1 - 0.2 * np.clip(streak, 0, 3) / 3 - 0.06)[..., None]
    rgb *= (1 + 0.05 * B(60))[..., None]
    specks = _ss(B(0.7), 2.5, 3.0) * c2
    rgb *= (1 - 0.3 * specks)[..., None]
    hgt = brick * 0.5 + c1 * 0.22 + c2 * 0.18 + 0.04 * B(0.8) - 0.5 * core - 0.2 * specks + 0.3 * bface * brick * off2
    return _save('nave_lime', rgb, _normals(_blur(hgt, 0.8 * q), 2.2 * q))


def timber_map(S=1024):
    """Sawn timber boards, 2 m square, running up the map: weathered grey-brown, each board its own shade and width, long grain,
    knots, dark gaps between the boards, nail heads."""
    rng = np.random.default_rng(59)
    N = lambda: rng.standard_normal((S, S))
    tile = TILE[9]
    yy, xx = np.meshgrid((np.arange(S) + 0.5) / S, (np.arange(S) + 0.5) / S, indexing='ij')
    edges = [0.0]
    while edges[-1] < tile - 0.1:
        edges.append(edges[-1] + rng.uniform(0.14, 0.24))
    edges = np.array(edges[:-1] + [tile]) / tile
    xb = np.searchsorted(edges, xx, side='right') - 1
    left, right = edges[xb], edges[np.minimum(xb + 1, len(edges) - 1)]
    dxe = np.minimum(xx - left, right - xx) * tile
    gap = np.clip((dxe - 0.004) / 0.004, 0, 1)
    nbd = len(edges)
    shade = rng.uniform(0.8, 1.15, nbd)[xb]
    hue = rng.uniform(-0.05, 0.05, nbd)[xb]
    grain = _norm(_blur(N(), 0.6, 30))          # long grain up the boards
    grain = grain * 0.08 + _norm(_blur(N(), 30)) * 0.05
    knots = np.zeros((S, S))
    for k in range(10):
        cx, cy, r = rng.uniform(0, S), rng.uniform(0, S), rng.uniform(5, 12)
        d = np.hypot(((xx * S - cx + S / 2) % S) - S / 2, ((yy * S - cy + S / 2) % S) - S / 2)
        knots = np.maximum(knots, np.clip(1 - d / r, 0, 1))
    base = np.array([0.52, 0.42, 0.32])
    rgb = base[None, None, :] * shade[..., None] * (1 + grain[..., None]) * (1 - 0.5 * knots[..., None])
    rgb[..., 0] *= (1 + hue); rgb[..., 2] *= (1 - hue)
    rgb *= (0.25 + 0.75 * gap)[..., None]
    hgt = gap * 0.6 + grain * 1.5 - knots * 0.2
    return _save('nave_timber', rgb, _normals(_blur(hgt, 0.7), 2.0))


def _lines(S, rng, n, lmin, lmax, ang_sd, horiz=True):
    """n thin straight scratches (a mask 0..1), mostly along x (horiz) with a spread of angle ang_sd."""
    m = np.zeros((S, S))
    for k in range(n):
        x, y = rng.uniform(0, S), rng.uniform(0, S)
        a = rng.normal(0, ang_sd) + (0 if horiz else rng.uniform(0, math.pi))
        L, w = rng.uniform(lmin, lmax), rng.uniform(0.4, 1.0)
        for t in range(int(L)):
            m[int(y + t * math.sin(a)) % S, int(x + t * math.cos(a)) % S] = max(m[int(y + t * math.sin(a)) % S, int(x + t * math.cos(a)) % S], w)
    return np.clip(_blur(m, 0.5) * 2.2, 0, 1)


def metal_map(S=1024):
    """Old steel, 2 m square (the lifts, cranes, stairs, pipes, machines, shutters): a dull grey mottle, rust blooming through in
    patches with darker hearts and flaking edges, rust run down in streaks below them, pitting, bright scratches."""
    rng = np.random.default_rng(83)
    N = lambda: rng.standard_normal((S, S))
    big, mid, fine = _norm(_blur(N(), 50)), _norm(_blur(N(), 12)), _norm(_blur(N(), 0.8))
    v = 0.5 * (1 + 0.07 * big + 0.05 * mid + 0.03 * fine)
    rgb = np.stack([v, v * 1.0, v * 1.02], -1)
    # rust: patches where a broad noise runs high, ragged with a finer one; run down in streaks (rows: down the wall)
    rn = big * 0.7 + mid * 0.45 + _norm(_blur(N(), 3)) * 0.25
    patch = np.clip((rn - 0.9) / 0.35, 0, 1)
    heart = np.clip((rn - 1.5) / 0.4, 0, 1)
    streak = np.clip(_blur(patch, 1.2, 38) * 1.6 * (0.6 + 0.4 * np.clip(_norm(_blur(N(), 0.8, 20)), -1, 2)), 0, 1) * 0.55
    rust_c = np.array([0.6, 0.31, 0.15])[None, None, :] * (1 + 0.18 * fine[..., None] + 0.12 * mid[..., None])
    rust_d = np.array([0.3, 0.15, 0.08])[None, None, :] * (1 + 0.2 * fine[..., None])
    rust = rust_c * (1 - heart[..., None]) + rust_d * heart[..., None]
    k = np.clip(np.maximum(patch, streak), 0, 1)[..., None]
    rgb = rgb * (1 - k) + rust * k
    # pitting, scratches (bright: the steel under the scale), a little grime in the low places
    pits = np.clip((_norm(_blur(N(), 0.9)) - 2.2) / 0.5, 0, 1) * (0.3 + patch)
    scr = _lines(S, rng, 150, 8, 55, 0.3) * (1 - patch) * 0.7
    rgb *= (1 - 0.45 * np.clip(pits, 0, 1))[..., None]
    rgb = rgb * (1 - 0.35 * scr[..., None]) + np.array([0.72, 0.72, 0.74])[None, None, :] * 0.35 * scr[..., None]
    hgt = 0.25 * big + 0.6 * patch * (1 + 0.6 * fine) - 0.7 * np.clip(pits, 0, 1) - 0.4 * scr + 0.1 * fine
    return _save('nave_metal', rgb, _normals(_blur(hgt, 0.7), 2.4))


def paint_map(S=1024):
    """Old industrial paint, 2 m square (the painted steel, the enamel, the drums, the lockers): the coat a little uneven, grimy, chipped
    away at the edges of patches to the red primer and the dark steel under it, scuffs and scratches, specks of dust."""
    rng = np.random.default_rng(97)
    N = lambda: rng.standard_normal((S, S))
    big, mid, fine = _norm(_blur(N(), 60)), _norm(_blur(N(), 14)), _norm(_blur(N(), 0.7))
    v = 0.62 * (1 + 0.05 * big + 0.03 * mid + 0.015 * fine)
    grime = np.clip(0.5 + 0.5 * _norm(_blur(N(), 26, 70)), 0, 1.5)           # (darker in long vertical washes)
    rgb = np.stack([v, v * 0.995, v * 0.98], -1) * (1 - 0.14 * grime)[..., None]
    # chips: small islands where a mid noise runs high, gathered where a broad one does; the primer round each, the steel in its middle
    cn = mid * 0.6 + _norm(_blur(N(), 2.5)) * 0.5 + big * 0.5
    chip = np.clip((cn - 1.45) / 0.08, 0, 1)
    core = np.clip((cn - 1.75) / 0.1, 0, 1)
    primer = np.array([0.42, 0.19, 0.12])[None, None, :] * (1 + 0.15 * fine[..., None])
    steel = np.array([0.24, 0.23, 0.22])[None, None, :] * (1 + 0.2 * fine[..., None])
    under = primer * (1 - core[..., None]) + steel * core[..., None]
    rgb = rgb * (1 - chip[..., None]) + under * chip[..., None]
    scr = _lines(S, rng, 130, 8, 50, 0.35) * 0.7
    scuff = np.clip(_blur(np.clip(_norm(_blur(N(), 1.0, 0.3)) - 2.0, 0, 3), 3, 1), 0, 1) * np.clip(big + 0.5, 0, 1)
    rgb *= (1 - 0.3 * scr - 0.12 * scuff)[..., None]
    dust = np.clip((fine - 2.4) / 0.5, 0, 1) * 0.25
    rgb = rgb * (1 - dust[..., None]) + 0.75 * dust[..., None]
    hgt = 0.6 * (1 - chip) - 0.15 * core + 0.12 * big + 0.04 * fine - 0.3 * scr
    return _save('nave_paint', rgb, _normals(_blur(hgt, 0.6), 2.0))


def box_map(S=2048):
    """Shipping containers' and skips' painted steel, 2.6 m square (a container's height: the rows run up its side, the first at its
    foot): the paint faded and chalky higher up where the sun has it, patches painted over in a shade not quite the same, rust run
    down in streaks from the top rail and from scratches (each its own length and width, darker in its heart), chips through to the
    primer, forklift scrapes low down, mud and grime splashed along the foot, the welded seams of its panels, dents."""
    rng = np.random.default_rng(1212)
    N = lambda: rng.standard_normal((S, S))
    yy = (np.arange(S)[:, None] + 0.5) / S * np.ones((1, S))          # 0 at the foot, 1 at the top
    big, mid, fine = _norm(_blur(N(), 90, 60)), _norm(_blur(N(), 16)), _norm(_blur(N(), 0.8))
    v = 0.6 * (1 + 0.06 * big + 0.03 * mid + 0.012 * fine) * (1 + 0.1 * yy)
    chalk = np.clip(_norm(_blur(N(), 40, 140)) * 0.5 + yy - 0.4, 0, 1) * 0.08
    rgb = np.stack([v, v * 0.995, v * 0.985], -1) * (1 - 0.1 * np.clip(_norm(_blur(N(), 24, 160)), -1, 2) * 0.5)[..., None]
    rgb = rgb * (1 - chalk[..., None]) + 0.82 * chalk[..., None]
    # patches painted over: rectangles a shade off the rest, crisp at their edges, a run or two from their bottom
    for k in range(5):
        x0, w = int(rng.uniform(0, S)), int(rng.uniform(0.12, 0.42) * S)
        y0, h = int(rng.uniform(0.1, 0.7) * S), int(rng.uniform(0.12, 0.35) * S)
        m = np.zeros((S, S)); m[y0:y0 + h, :w] = 1.0
        m = np.roll(_blur(m, 0.7), x0, 1)
        t = rng.uniform(0.86, 1.05)
        tint = np.array([t * rng.uniform(0.99, 1.03), t, t * rng.uniform(0.96, 1.0)])
        rgb = rgb * (1 - m[..., None]) + rgb * tint[None, None, :] * m[..., None]
    # the welded seams between the panels (two in a tile): a fine dark line, the bead a little proud
    seam = np.zeros((S, S))
    for k in range(2):
        seam[:, int(rng.uniform(0, S))] = 1.0
    seam = np.clip(_blur(seam, 1.2, 0.01) * 3.0, 0, 1)
    rgb *= (1 - 0.18 * seam)[..., None]
    # chips through to the red primer and the steel, gathered at the foot and the top, a few anywhere
    cn = mid * 0.6 + _norm(_blur(N(), 2.2)) * 0.5 + big * 0.3 + 0.9 * (np.abs(yy - 0.5) * 2) ** 3
    chip = np.clip((cn - 1.95) / 0.08, 0, 1)
    core = np.clip((cn - 2.2) / 0.1, 0, 1)
    primer = np.array([0.42, 0.18, 0.11])[None, None, :] * (1 + 0.15 * fine[..., None])
    steel = np.array([0.22, 0.2, 0.19])[None, None, :] * (1 + 0.2 * fine[..., None])
    rgb = rgb * (1 - chip[..., None]) + (primer * (1 - core[..., None]) + steel * core[..., None]) * chip[..., None]
    # forklift scrapes, low down: long and near level, the paint gone to bright steel
    scr = _lines(S, rng, 70, 80, 420, 0.04) * np.clip((0.55 - yy) / 0.15, 0, 1) * np.clip((yy - 0.06) / 0.05, 0, 1)
    scr = np.clip(scr * 1.4, 0, 1)
    rgb = rgb * (1 - 0.6 * scr[..., None]) + np.array([0.5, 0.48, 0.45])[None, None, :] * 0.6 * scr[..., None]
    # rust: seeded along the top rail, at the chips and the scrapes, run down the side (each column its own reach)
    seed = np.clip((_norm(_blur(N(), 3, 1.5)) - 1.75) / 0.4, 0, 1) * np.clip((yy - 0.94) / 0.03, 0, 1)
    seed = np.maximum(seed, chip * (rng.random((S, S)) < 0.012) * 0.8)
    seed = np.maximum(seed, scr * (rng.random((S, S)) < 0.02) * 0.7)
    reach = 0.9945 + 0.0034 * np.clip(_norm(_blur(rng.standard_normal(S)[None, :].repeat(2, 0), 6, 0.01))[0], -1.5, 1.5)
    run, acc = np.zeros((S, S)), np.zeros(S)
    for r in range(S - 1, -1, -1):
        acc = np.maximum(seed[r], acc * reach)
        run[r] = acc
    run = _blur(run, 1.4, 2.0) * (0.55 + 0.45 * np.clip(_norm(_blur(N(), 1.0, 40)), -1, 1.5))
    run = np.clip(run * 1.3, 0, 1)
    heart = np.clip((run - 0.55) / 0.3, 0, 1)
    rust = (np.array([0.5, 0.24, 0.1])[None, None, :] * (1 - heart[..., None]) + np.array([0.26, 0.12, 0.05])[None, None, :] * heart[..., None])
    rust = rust * (1 + 0.15 * fine[..., None])
    k = (run * 0.62)[..., None]
    rgb = rgb * (1 - k) + rust * k
    # grime: dark along the foot, mud splashed up it; a dirty line under the top rail
    foot = np.clip(1 - yy / 0.14, 0, 1) ** 1.6 * (0.6 + 0.4 * np.clip(_norm(_blur(N(), 8, 3)) + 0.5, 0, 1.5))
    mud = _drops(S, rng, 60, 8, 1.0, 5.0, 40) * np.clip(1 - yy / 0.22, 0, 1)
    dirt = np.clip(np.maximum(foot * 0.6, mud * 0.55), 0, 0.8)
    rgb = rgb * (1 - dirt[..., None]) + np.array([0.16, 0.13, 0.1])[None, None, :] * dirt[..., None]
    top = np.clip((yy - 0.955) / 0.03, 0, 1) * 0.35
    rgb *= (1 - top)[..., None]
    # dents (the normal map alone) and the relief of the rest
    dent = np.zeros((S, S))
    for k in range(9):
        cx, cy, r = rng.uniform(0, S), rng.uniform(0.05, 0.9) * S, rng.uniform(25, 110)
        xx = np.arange(S)[None, :]; yi = np.arange(S)[:, None]
        dx = (xx - cx + S / 2) % S - S / 2; dy = yi - cy
        dent += np.exp(-(dx ** 2 + (dy * rng.uniform(0.6, 1.4)) ** 2) / (2 * r * r))
    hgt = -1.6 * dent + 0.5 * (1 - chip) - 0.15 * core + 0.35 * seam + 0.25 * run * (fine * 0.5 + 0.5) + 0.05 * fine - 0.4 * scr + 0.06 * big
    return _save('nave_box', np.clip(rgb, 0, 1), _normals(_blur(hgt, 0.8), 2.2))

def cloth_map(S=1024):
    """Coarse cloth, 1 m square (the jute sacks, the tarpaulins, the nets): a plain weave of uneven threads, 8 mm apart, hairy fibres,
    blotches of dirt and damp."""
    rng = np.random.default_rng(101)
    N = lambda: rng.standard_normal((S, S))
    per = 8.0
    yy, xx = np.meshgrid(np.arange(S) + 0.5, np.arange(S) + 0.5, indexing='ij')
    u, v = xx / per, yy / per
    iu, iv = np.floor(u).astype(int), np.floor(v).astype(int)
    tu, tv = u - iu, v - iv
    thick_u = rng.uniform(0.75, 1.15, S)[iu % S]          # each thread its own thickness
    thick_v = rng.uniform(0.75, 1.15, S)[iv % S]
    warp = np.sin(np.pi * tu) ** 0.7 * thick_u * (0.75 + 0.25 * np.cos(np.pi * (2 * tv - 1)))
    weft = np.sin(np.pi * tv) ** 0.7 * thick_v * (0.75 + 0.25 * np.cos(np.pi * (2 * tu - 1)))
    up = ((iu + iv) % 2 == 0)
    h = np.where(up, warp, weft)
    fib = np.where(up, _norm(_blur(N(), 0.4, 2.5)), _norm(_blur(N(), 2.5, 0.4)))
    base = 0.6 * (0.62 + 0.38 * h) * (1 + 0.06 * fib)
    blot = _norm(_blur(N(), 40)) * 0.08 + _norm(_blur(N(), 10)) * 0.05
    dirt = np.clip((_norm(_blur(N(), 34)) - 1.2) / 0.9, 0, 1) * 0.12
    rgb = np.stack([base * 1.03, base, base * 0.93], -1) * (1 + blot - dirt)[..., None]
    hgt = h + 0.15 * fib
    return _save('nave_cloth', rgb, _normals(_blur(hgt, 0.5), 1.8))


YARD = 'building18'
IDS = list(H.HANGARS) + [YARD]


def write_js(info):
    """src/hangarmodels.js: the hangars' and the yard's entries for herobuildings.js MODELS, and the yard's plan (hangars.js)."""
    js = os.path.join(HERE, '..', '..', 'src', 'hangarmodels.js')
    f = lambda v: 'null' if v is None else (f'{v:g}' if isinstance(v, (int, float)) else json.dumps(v))
    out = ['// Generated by tools/buildings/export13.py (do not edit): the hangars of the Almacenes del Puerto and their yard, El Patio.',
           '// boxes: the solids [x0, x1, y0, y1, height] in the model\'s frame (x along the front, y back from it; height null: the whole',
           '// building\'s), for herobuildings.js MODELS; props: the user\'s models in it (props.js) [name, x, y, z, yaw, tilt, light];',
           '// cars: the game\'s own cars parked in it (main.js) [model, x, y, yaw (nose along (cos, sin)), \'parked\' | \'wreck\', [paint, trim]];',
           '// lights: its lamps\' bulbs [x, y, z] (the pendants, the user\'s flood lights): after dark they light it as the street lamps do (hangars.js).',
           'export const HANGAR_MODELS = {']
    for hid in IDS:
        if hid not in info:
            continue
        m = info[hid]
        boxes = ', '.join('[' + ', '.join(f(v) for v in b) + ']' for b in m['solids'])
        extra = ", noMap: true, noShadowBox: true, dist: [0, 105, 220]" if hid == YARD else ''   # (its own level distances: herobuildings.js)
        cars = ', '.join(json.dumps(c) for c in m.get('cars', []))
        props = ', '.join('[' + ', '.join(f(v) for v in p) + ']' for p in m.get('props', []))
        lights = ', '.join('[' + ', '.join(f(v) for v in p) + ']' for p in m.get('lights', []))
        out.append(f"  {hid}: {{ name: {json.dumps(m['name'])}, kind: 'row', LA: {f(m['L'])}, LB: {f(m['D'])}, H: {f(m['H'])}, flat: 3.5, tex: 'nave', "
                   f"side: [0, 0, 0, 0], tallEnd: 0{extra},\n    boxes: [{boxes}],\n    props: [{props}],\n    cars: [{cars}],\n    lights: [{lights}] }},")
    out.append('};')
    pl = info[YARD]['place'] if YARD in info else H.PLACE
    out.append(f"/** The yard: YX along the street, YY back from it, the gateway [from, to] along its front; each hangar's origin, its x axis and its")
    out.append(f" *  depth axis in the yard's frame. */")
    out.append(f"export const YARD = {{ id: '{YARD}', YX: {H.YX:g}, YY: {H.YY:g}, GATE: [{H.GATE[0]:g}, {H.GATE[1]:g}],")
    out.append('  place: {' + ', '.join(f"{k}: [[{v[0][0]:g}, {v[0][1]:g}], [{v[1][0]:g}, {v[1][1]:g}], [{v[2][0]:g}, {v[2][1]:g}]]" for k, v in pl.items()) + '} };')
    open(js, 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')
    print('WROTE', js)

if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    if not os.environ.get('NOTEX'):
        print('MEANS', {'brick': round(brick_map(), 4), 'conc': round(concrete_map(), 4), 'timber': round(timber_map(), 4), 'lime': round(lime_map(), 4),
                        'metal': round(metal_map(), 4), 'paint': round(paint_map(), 4), 'cloth': round(cloth_map(), 4),
                        'box': round(box_map(), 4)})
    if not os.environ.get('TEXONLY'):
        only = os.environ.get('ONLY')
        info_p = os.path.join(HERE, 'hangars.json')
        info = json.load(open(info_p)) if os.path.exists(info_p) else {}
        for hid in IDS:
            if only and hid != only:
                continue
            for lvl in (0, 1, 2):
                tag = ['near', 'far', 'box'][lvl]
                M, L, top, solids = make(hid, lvl)
                placed = [list(p) for p in H.PLACED] if lvl == 0 else []
                stats = {k: len(mb.f) for k, mb in M.items() if mb.f}
                obs = to_objects(hid, M, tag)
                t = time.time()
                out = bake(obs, hid, top, rays=8 if lvl else 12, sky_rays=12 if lvl == 2 else 16 if lvl else 24, probes=placed)
                if placed:
                    out, lights = out
                    placed = [p + [l] for p, l in zip(placed, lights)]
                    print('PROPS', hid, len(placed), 'light', min(lights), '..', max(lights))
                print('BAKED', hid, tag, round(time.time() - t, 1), 's', 'tris', sum(len(v) for v in out.values()) // 3, 'faces', stats)
                write(out, os.path.join(OUT, hid + ['', '_far', '_box'][lvl] + '.irb'))
                for ob in obs:
                    bpy.data.objects.remove(ob)
                if lvl == 0:
                    if hid == YARD:
                        info[hid] = dict(name='El Patio', L=H.YX, D=H.YY, H=H.WALL_H, place={k: v for k, v in H.PLACE.items()},
                                         solids=[[None if v is None else round(v, 2) for v in s] for s in solids])
                    else:
                        h = H.HANGARS[hid]
                        info[hid] = dict(name=h['name'], L=L, D=H.D, H=round(H.AZ + 0.4, 2), doors=h['doors'], bw=H.BW, dw=H.DW,
                                         solids=[[None if v is None else round(v, 2) for v in s] for s in solids])
                    info[hid]['props'] = placed
                    info[hid]['cars'] = [list(c) for c in H.CARS]
                    info[hid]['lights'] = [list(c) for c in H.LIGHTS]
        json.dump(info, open(info_p, 'w'), indent=1)
        write_js(info)
    print('DONE', round(time.time() - T0, 1))
