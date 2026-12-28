# Export the park kit (parkkit.py) for Isla Roja: assets/buildings/park.irb, park_far.irb, park_box.irb (the three detail levels, every piece in one
# file, a group for each piece and material: id = piece * 16 + material) and src/parkmodels.js (the pieces' names, solids, floors and lamps).
# Vertex colours carry each part's colour, baked ambient occlusion, dirt at the foot and streaks; the maps are the ones the buildings already use.
# usage: blender -b --factory-startup --python-exit-code 1 --python exportpark.py    (env LEVELS=0,1,2: the levels can be made side by side in as many Blenders)
import bpy, bmesh, sys, os, math, struct, gzip, json, time
import numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import parkkit as K
OUT = os.path.join(HERE, '..', '..', 'assets', 'buildings')
TILE = {'stone': 2.0, 'paint': 2.0, 'timber': 2.0, 'leaf': 0.9, 'plaster': 4.0, 'plain': 1.0, 'globe': 1.0, 'water': 1.0, 'sign': 1.0}
RAYS = [Vector((math.cos(i * 2.39996) * math.sqrt((i + 0.5) / 28), math.sin(i * 2.39996) * math.sqrt((i + 0.5) / 28), math.sqrt(1 - (i + 0.5) / 28))) for i in range(28)]


def bake(k, name):
    """One piece: { material: [(pos, normal, uv, rgba) per corner] }."""
    parts, V_, F_ = [], [], []
    for (mat, col), mb in k.mb.items():
        me = bpy.data.meshes.new('p'); me.from_pydata(mb.v, [], mb.f); me.validate()
        bm = bmesh.new(); bm.from_mesh(me)
        if mat not in ('water',):
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        else:
            for f in bm.faces:
                if f.normal.z < -0.5: f.normal_flip()
        bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
        bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(40 if mat != 'leaf' else 80))
        parts.append((mat, col, me))
        if mat not in ('water', 'globe'):
            b = len(V_); V_ += [v.co.copy() for v in me.vertices]; F_ += [[i + b for i in p.vertices] for p in me.polygons]
    lo, hi = min(v.z for v in V_), max(v.z for v in V_)
    g = 30.0; b = len(V_); V_ += [Vector((x, y, -0.02)) for x, y in ((-g, -g), (g, -g), (g, g), (-g, g))]; F_.append([b, b + 1, b + 2, b + 3])
    tree = BVHTree.FromPolygons(V_, F_)
    reach, out, cache = 1.6, {}, {}

    def ao(p, n):
        key = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key in cache: return cache[key]
        t = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized(); u = n.cross(t); s = 0.0
        for r in RAYS:
            d = t * r.x + u * r.y + n * r.z; h = tree.ray_cast(p + n * 0.012, d, reach)
            s += 1.0 if h[0] is None else (h[3] / reach) ** 0.6
        cache[key] = s / len(RAYS); return cache[key]

    for mat, col, me in parts:
        vs = out.setdefault(mat, []); tl = TILE[mat]; nr = me.corner_normals
        for poly in me.polygons:
            fn = poly.normal; ax = max(range(3), key=lambda i: abs(fn[i])); tri = []
            for li in poly.loop_indices:
                p, n = me.vertices[me.loops[li].vertex_index].co, Vector(nr[li].vector)
                uv = ((p.y, p.z) if ax == 0 else (p.x, p.z) if ax == 1 else (p.x, p.y))
                if mat == 'timber': uv = (uv[1], uv[0]) if ax else uv
                if mat == 'water': uv = (math.atan2(p.y, p.x) / K.TAU * 24, p.z)
                a = 1.0 if mat in ('water', 'globe') else max(0.0, p.z > -0.05 and ao(p, n) or 0.35)
                c = list(col)
                if mat not in ('water', 'globe', 'sign'):
                    m = 0.28 + 0.72 * a
                    if mat in ('stone', 'plaster'):       # the splash at the foot, streaks from the ledges, a slow mottle
                        q = 0.86 + 0.26 * (noise.noise(p * 0.9 + Vector((3, 7, 1))) * 0.5 + 0.5)
                        q *= 1 - 0.2 * max(0.0, 1 - max(0.0, p.z) / 0.35)
                        if abs(n.z) < 0.5: q *= 1 - 0.24 * max(0.0, noise.noise(Vector((p.x * 3.1, p.y * 3.1, p.z * 0.35))))
                        m *= q
                    if mat == 'leaf': m *= 0.72 + 0.4 * max(0.0, n.z) + 0.2 * noise.noise(p * 4)
                    c = [v * m for v in c]
                alpha = (0.88 if abs(n.z) > 0.8 else 0.5) if mat == 'water' else 1.0
                tri.append(((p.x, p.z, -p.y), (n.x, n.z, -n.y), (uv[0] / tl, uv[1] / tl), (*c, alpha)))
            c0 = [math.floor(min(t[2][i] for t in tri)) for i in (0, 1)] if mat != 'water' else (0, 0)
            vs += [(p, n, (u[0] - c0[0], u[1] - c0[1]), c) for p, n, u, c in tri]
    for quad, (u0, v0, u1, v1) in k.signs:
        q = [((x, z, -y), (0, 0, 1), uv, (1, 1, 1, 1)) for (x, y, z), uv in zip(quad, ((u0, v0), (u1, v0), (u1, v1), (u0, v1)))]
        out.setdefault('sign', []).extend([q[0], q[1], q[2], q[0], q[2], q[3]])
    return out


def write(pieces, path):
    P, N, U, C, I, G = [], [], [], [], [], []
    for pi, mats in enumerate(pieces):
        for mat, vs in mats.items():
            seen, start = {}, len(I)
            for p, n, u, c in vs:
                key = (tuple(round(v, 4) for v in p), tuple(round(v, 2) for v in n), tuple(round(v, 3) for v in u), tuple(round(v, 3) for v in c))
                i = seen.get(key)
                if i is None:
                    i = seen[key] = len(P); P.append(p); N.append(n); U.append(u); C.append(c)
                I.append(i)
            G.append((start, len(I) - start, pi * 16 + K.MATS.index(mat)))
    P, N, U, C = (np.array(a, dtype=np.float64) for a in (P, N, U, C))
    lo, hi = P.min(0), P.max(0); ext = np.maximum(hi - lo, 1e-6)
    b = struct.pack('<4s3I3f3f', b'IRB1', len(P), len(I), len(G), *lo, *hi) + b''.join(struct.pack('<3I', *g) for g in G)
    b += np.round((P - lo) / ext * 65535).astype('<u2').tobytes(); b += b'\0' * (-len(b) % 4)
    b += np.concatenate([np.round(np.clip(N, -1, 1) * 127), np.zeros((len(N), 1))], 1).astype('i1').tobytes()
    b += np.clip(np.round(U * 1024), -32767, 32767).astype('<i2').tobytes() + np.clip(np.round(C * 255), 0, 255).astype('u1').tobytes() + np.array(I, dtype='<u4').tobytes()
    open(path, 'wb').write(gzip.compress(b, 9, mtime=0)); print('WROTE', path, len(I) // 3, 'tris', os.path.getsize(path) // 1024, 'KB')


def write_js(kits):
    r = lambda rows: '[' + ', '.join('[' + ', '.join(f'{round(v, 3):g}' for v in q) + ']' for q in rows) + ']'
    out = ['// Generated by tools/buildings/exportpark.py (do not edit): the park kit (parkkit.py), laid out by parks.js. The order is the pieces\' in the mesh files.',
           '// solids: what stops you [x, y, half width, half depth, turn, height]; pads: what you stand on (the same, its height last); bulbs: the lamps [x, y, z].',
           '// Frame: Blender\'s (x right, the front to -y, z up).', f'export const PARK_MATS = {json.dumps(K.MATS)};', 'export const PARK_PIECES = [']
    for (n, _), k in zip(K.PIECES, kits):
        out.append(f"  {{ name: '{n}', solids: {r(k.solid)}, pads: {r(k.pad)}, bulbs: {r(k.bulb)} }},")
    open(os.path.join(HERE, '..', '..', 'src', 'parkmodels.js'), 'w', encoding='utf-8', newline='\n').write('\n'.join(out + ['];']) + '\n')


if __name__ == '__main__':
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    levels = [int(v) for v in os.environ.get('LEVELS', '0,1,2').split(',')]
    made = {}
    for L in levels:
        t0 = time.time(); kits = []
        for n, fn in K.PIECES:
            k = K.Kit(L); fn(k); kits.append(k)
        baked = [bake(k, n) for k, (n, _) in zip(kits, K.PIECES)]
        write(baked, os.path.join(OUT, 'park' + ['', '_far', '_box'][L] + '.irb'))
        made[L] = (kits, [sum(len(v) for v in b.values()) // 3 for b in baked]); print('LEVEL', L, round(time.time() - t0, 1), 's', dict(zip([p[0] for p in K.PIECES], made[L][1])))
        if L == 0:
            write_js(kits)
