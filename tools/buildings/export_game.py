# Export Building 01 for Isla Roja (three.js): two detail levels as 'IRB1' binaries plus the stone textures.
# usage: blender -b --factory-startup --python-exit-code 1 --python export_game.py -- <out dir>
#
# IRB1 (little endian, the whole file gzipped): 'IRB1', u32 nv, u32 ni, u32 ng, f32 bbox min xyz, f32 bbox max xyz,
#   groups (u32 first index, u32 index count, u32 material), u16 pos[nv*3] (bbox-quantised, metres, y up; padded to 4 bytes),
#   i8 nor[nv*4], i16 uv[nv*2] (/1024), u8 col[nv*4] (rgb: linear tint * baked AO; a: on stone 1 = plain wall, 0 = trim; how bright the room is lit at night, for the
#   interior and stained glass, else 1), u32 idx[ni].
# materials: 0 stone (textured), 1 wood, 2 iron, 3 glass, 4 stained glass, 5 interior
import bpy, bmesh, sys, os, math, struct, random, time, gzip, io, zlib
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geo, ornament, parts, materials, building

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()

PALETTE = dict(wall=(0.86, 0.72, 0.52), stone=(0.88, 0.76, 0.57), orn=(0.9, 0.79, 0.6), base=(0.78, 0.67, 0.5),
               wood=(0.12, 0.05, 0.022), door=(0.038, 0.018, 0.009))
TEXGAIN = 0.9   # the stone texture is stored as detail * TEXGAIN; vertex colours carry tint / TEXGAIN
MAT = {  # name -> (game material, linear colour)
    'wall': (0, PALETTE['wall']), 'stone': (0, PALETTE['stone']), 'orn': (0, PALETTE['orn']), 'rust': (0, PALETTE['base']),
    'reveal': (0, tuple(c * 0.92 for c in PALETTE['wall'])), 'roof': (0, (0.55, 0.52, 0.48)), 'floor': (0, (0.8, 0.66, 0.56)),
    'tiles': (0, (0.75, 0.72, 0.68)),
    'wood': (1, PALETTE['wood']), 'wood2': (1, tuple(c * 0.7 for c in PALETTE['wood'])), 'door': (1, PALETTE['door']),
    'paint_g': (1, (0.1, 0.3, 0.2)),
    'iron': (2, (0.025, 0.027, 0.03)),
    'glass': (3, (0.02, 0.025, 0.03)),
    'sg_red': (4, (0.32, 0.03, 0.025)), 'sg_blue': (4, (0.02, 0.07, 0.26)), 'sg_amber': (4, (0.45, 0.24, 0.03)),
    'sg_green': (4, (0.04, 0.2, 0.07)), 'sg_clear': (4, (0.2, 0.23, 0.22)),
    'interior': (5, (0.06, 0.05, 0.04)), 'curtain': (5, (0.55, 0.52, 0.46)),
}
GRIME = (0.32, 0.28, 0.22)


def make(far, box=False):
    geo.Q['lathe'] = 0.45 if far else 0.55
    geo.Q['arch'] = 0.45 if far else 0.7
    ornament.Q['res'] = 2.7
    parts.LOD['game'] = True
    ornament.Q['skip'] = far
    parts.LOD['far'] = far
    mbs, info = building.build(PALETTE, seed=7)
    # foundation skirt all round (fronts in rusticated stone, the back walls plain) so the building can stand on sloping ground
    W = mbs['walls']
    path = info['path']
    ring = list(path) + [(building.LX, building.LY), path[0]]
    for i in range(len(ring) - 1):
        (ax, ay), (bx, by) = ring[i], ring[i + 1]
        W.add([(ax, ay, -6.0), (bx, by, -6.0), (bx, by, 0.0), (ax, ay, 0.0)], [(0, 1, 2, 3)], 'rust' if i < len(path) - 1 else 'wall')
    if box:   # very far: the wall skin, glass and the roof only
        W.add([(x, y, building.CROWN_TOP - 0.02) for x, y in [path[0], path[1], path[2], path[3], (building.LX, building.LY)]], [(0, 1, 2, 3, 4)], 'roof')
        mbs = {'walls': W, 'glass': mbs['glass']}
    return mbs


def to_objects(mbs, tag):
    lib = {}
    for k in MAT:
        lib[k] = bpy.data.materials.get(k) or bpy.data.materials.new(k)
    obs = []
    for k, mb in mbs.items():
        if mb.v:
            mb.name = f'{tag}_{k}'
            obs.append(mb.build(lib, smooth=True, angle=32))
    return obs


def bake(obs, rays=14, dist=1.4):
    """Per-corner data with ambient occlusion from a BVH of the whole building."""
    allv, allp = [], []
    for ob in obs:
        me = ob.data
        b = len(allv)
        allv.extend(v.co.copy() for v in me.vertices)
        allp.extend([b + i for i in p.vertices] for p in me.polygons)
    bvh = BVHTree.FromPolygons(allv, allp, epsilon=0.0)
    rnd = random.Random(1)
    dirs = []
    for i in range(rays):   # cosine-weighted hemisphere, fixed pattern (rotated per vertex)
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
            d = t * x + bt * y + n * dz
            loc, nor, idx, dd = bvh.ray_cast(o, d, dist)
            if loc is not None:
                hit += 1.0 - 0.5 * (dd / dist)
        a = 1.0 - hit / len(dirs)
        cache[key] = a
        return a

    # rooms lit at night: each room box (a closed island of the interior mesh) is lit or not, by a hash of where it is, so every level
    # agrees; its curtain and the stained glass of its fanlight take the room's flag. The flag goes to the vertex alpha.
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
            if min(ext.z, max(ext.x, ext.y)) > 1.5 and min(ext.x, ext.y) > 1.0:   # a room box, not a curtain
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

    out = {}  # game mat -> list of corners (pos, nor, uv, col, ao, alpha)
    for ob in obs:
        me = ob.data
        me.calc_loop_triangles()
        cn = me.corner_normals
        mats = [me.materials[i].name for i in range(len(me.materials))]
        for tri in me.loop_triangles:
            mname = mats[tri.material_index].split('.')[0]
            gm, col = MAT[mname]
            fn = tri.normal
            ax = max(range(3), key=lambda i: abs(fn[i]))
            # alpha: the room's night light (interior, stained glass); on the stone, 1 marks the plain wall fields (the game paints
            # them in each copy's wall colour) and 0 the trim (pilasters, carvings, cornices, rustication: the trim colour)
            al = room_lit(Vector(tri.center)) if gm in (4, 5) else (1.0 if mname == 'wall' else 0.0) if gm == 0 else 1.0
            for li, vi in zip(tri.loops, tri.vertices):
                p = me.vertices[vi].co
                n = Vector(cn[li].vector)
                a = max(ao(p, n), ao(p, -n))   # open sheets may face either way (the game draws both sides)
                g = a ** 1.6
                k = 0.55 if gm == 0 else 0.7
                c = [col[i] * (1 - k + k * (GRIME[i] + (1 - GRIME[i]) * g)) for i in range(3)]
                if ax == 2:
                    uv = (p.x * 0.25, p.y * 0.25)
                elif ax == 0:
                    uv = (p.y * 0.25, p.z * 0.25)
                else:
                    uv = (p.x * 0.25, p.z * 0.25)
                out.setdefault(gm, []).append(((p.x, p.z, -p.y), (n.x, n.z, -n.y), uv, c, a, al))
    return out


def write(out, path):
    verts, index, groups = [], [], []
    vmap = {}
    for gm in sorted(out):
        start = len(index)
        for (p, n, uv, c, a, al) in out[gm]:
            q = (round(p[0], 4), round(p[1], 4), round(p[2], 4), int(n[0] * 127), int(n[1] * 127), int(n[2] * 127),
                 int(round(uv[0] * 1024)), int(round(uv[1] * 1024)), int(c[0] * 255 + 0.5), int(c[1] * 255 + 0.5), int(c[2] * 255 + 0.5), gm,
                 int(al * 255 + 0.5))
            i = vmap.get(q)
            if i is None:
                i = len(verts); vmap[q] = i; verts.append(q)
            index.append(i)
        groups.append((start, len(index) - start, gm))
    nv, ni = len(verts), len(index)
    xs = [v[0] for v in verts]; ys = [v[1] for v in verts]; zs = [v[2] for v in verts]
    uvmax = max(max(abs(v[6]), abs(v[7])) for v in verts)
    assert uvmax < 32767, uvmax
    f = io.BytesIO()
    if True:
        f.write(b'IRB1')
        f.write(struct.pack('<3I', nv, ni, len(groups)))
        f.write(struct.pack('<6f', min(xs), min(ys), min(zs), max(xs), max(ys), max(zs)))
        for g in groups:
            f.write(struct.pack('<3I', *g))
        lo = (min(xs), min(ys), min(zs)); ext = (max(xs) - lo[0], max(ys) - lo[1], max(zs) - lo[2])
        f.write(struct.pack(f'<{nv * 3}H', *[int(round((v[i] - lo[i]) / max(ext[i], 1e-6) * 65535)) for v in verts for i in range(3)]))
        if (nv * 3) % 2:
            f.write(bytes(2))
        f.write(struct.pack(f'<{nv * 4}b', *[c for v in verts for c in (max(-127, min(127, v[3])), max(-127, min(127, v[4])), max(-127, min(127, v[5])), 0)]))
        f.write(struct.pack(f'<{nv * 2}h', *[c for v in verts for c in v[6:8]]))
        f.write(struct.pack(f'<{nv * 4}B', *[min(255, c) for v in verts for c in (v[8], v[9], v[10], v[12])]))
        f.write(struct.pack(f'<{ni}I', *index))
    raw = f.getvalue()
    with open(path, 'wb') as fo:
        fo.write(gzip.compress(raw, 9))
    print('WROTE', path, 'raw', len(raw), 'verts', nv, 'tris', ni // 3, 'groups', groups, 'bytes', os.path.getsize(path),
          'bbox', [round(min(xs), 2), round(min(ys), 2), round(min(zs), 2)], [round(max(xs), 2), round(max(ys), 2), round(max(zs), 2)])


def textures():
    src = os.path.join(materials.TEX, 'large_sandstone_blocks', 'textures')
    dif = bpy.data.images.load(os.path.join(src, 'large_sandstone_blocks_diff_4k.jpg'))
    nor = bpy.data.images.load(os.path.join(src, 'large_sandstone_blocks_nor_gl_4k.exr'))
    nor.colorspace_settings.name = 'Non-Color'
    import numpy as np
    S = 1024
    for im in (dif, nor):
        im.scale(S, S)
    d = np.array(dif.pixels[:], np.float32).reshape(S, S, 4)   # linear
    lum = d[..., 0] * 0.2126 + d[..., 1] * 0.7152 + d[..., 2] * 0.0722
    det = np.clip(1.0 + (lum / max(1e-4, float(lum.mean())) - 1.0) * 0.45, 0.35, 1.6)
    hue = d[..., :3] / np.maximum(lum[..., None], 1e-4)
    rgb = det[..., None] * (0.88 + 0.12 * np.clip(hue, 0, 2))
    rgb = np.clip(rgb / float(np.percentile(rgb, 99.7)), 0, 1)
    print('TEX mean', float(rgb.mean()), 'max', float(rgb.max()))
    out = bpy.data.images.new('stone_diff', S, S, alpha=False)
    out.colorspace_settings.name = 'sRGB'
    px = np.concatenate([rgb, np.ones((S, S, 1), np.float32)], axis=2)
    out.pixels.foreach_set(px.ravel())
    out.filepath_raw = os.path.join(OUT, 'stone_diff.jpg'); out.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = 88
    out.save(filepath=os.path.join(OUT, 'stone_diff.jpg'), quality=88)
    n = np.array(nor.pixels[:], np.float32).reshape(S, S, 4)
    no = bpy.data.images.new('stone_nor', S, S, alpha=False, is_data=True)
    no.colorspace_settings.name = 'Non-Color'
    no.pixels.foreach_set(np.concatenate([np.clip(n[..., :3], 0, 1), np.ones((S, S, 1), np.float32)], axis=2).ravel())
    no.filepath_raw = os.path.join(OUT, 'stone_nor.jpg'); no.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = 85
    no.save(filepath=os.path.join(OUT, 'stone_nor.jpg'), quality=85)
    return rgb


TEXGAIN_REAL = None
if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    rgb = textures()
    # the game material's colour is 1 / this, so texture * vertex colour averages the tint (as in the renders)
    print('TEXMEAN', float(rgb.mean()))
    for lvl in (0, 1, 2):
        far = lvl > 0
        tag = ['near', 'far', 'box'][lvl]
        mbs = make(far, box=lvl == 2)
        obs = to_objects(mbs, tag)
        t = time.time()
        out = bake(obs, rays=10 if far else 14)
        print('BAKED', tag, round(time.time() - t, 1), 's')
        write(out, os.path.join(OUT, 'building01' + ['', '_far', '_box'][lvl] + '.irb'))
        for ob in obs:
            bpy.data.objects.remove(ob)
    print('DONE', round(time.time() - T0, 1))
