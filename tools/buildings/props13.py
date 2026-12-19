# The hangars' props from the user's Poly Haven models (CC0, polyhaven.com): each cut down to a game budget in two levels, its 4K
# colour and normal maps packed into one 2048 atlas each, written for the game:
#   assets/props/props.bin       IRM1 (src/meshbin.js): group 2i the near level of prop i, 2i+1 its far level; y up, metres, the prop
#                                standing on its origin (a wall piece: its back on the origin, its face towards -z ... +z in the game)
#   assets/props/props_diff.jpg, props_nor.jpg   the atlases
#   assets/props/props.json      the props in order: name, size [x, y, z] (Blender axes), roughness, metalness, wall
#   tools/buildings/props13.json the same, for hangar13.py's layouts
# usage: blender -b --factory-startup --python-exit-code 1 --python props13.py -- <dir of the unpacked models, one folder each>
import bpy, bmesh, sys, os, json, math, struct
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:]
SRC = argv[0]
OUT = os.path.join(HERE, '..', '..', 'assets', 'props')
os.makedirs(OUT, exist_ok=True)
AS, AH = 2048, 5120          # the atlas: AS wide, AH high (the colour and normal maps; the glow map a quarter of that each way)
# name: (folder, objects to take (a name filter), near triangles, atlas tile, wall-hung, roughness override)
PROPS = {
    'covered_car':  ('covered_car', '!wheel', 4200, 1024, False),     # (its wheels left out: they showed under the cover's hem)
    'tool_cart':    ('tool_cart', None, 3000, 512, False),
    'storage_cart': ('industrial_storage_cart', None, 2400, 512, False),
    'barrel':       ('wine_barrel_01', None, 1100, 512, False),
    'tyre':         ('old_tyre', None, 900, 512, False),
    'rim':          ('rusted_wheel_rim_01', None, 1000, 512, False),
    'crate':        ('plastic_crate_01', None, 900, 512, False),
    'trash_can':    ('metal_trash_can', 'rust', 1000, 512, False),
    'power_box':    ('power_box_01', None, 800, 256, True),
    'jerrycan':     ('metal_jerrycan_green', None, 900, 256, False),
    'lifebuoy':     ('lifebuoy', None, 700, 256, True),
    'utility_box2': ('utility_box_02', None, 700, 256, False),
    'utility_box':  ('utility_box_01', None, 600, 256, False),
    'stool':        ('metal_stool_03', None, 800, 256, False),
    'propane':      ('propane_tank', None, 700, 256, False),
    'cardboard':    ('cardboard_box_01', None, 300, 256, False),
    'trashbag':     ('trashbag', None, 600, 256, False),
    # the user's lights (flood_lights: one kit, its pieces by name, sharing one tile of the atlas; their glass glows after dark)
    'flood_wall':   ('flood_lights', 'wall_', 1200, 1024, True),
    'flood_stand':  ('flood_lights', 'standing_single', 2400, 1024, False),
    'flood_stand2': ('flood_lights', 'standing_double_a', 3000, 1024, False),
    # the user's workshop pieces: a step ladder, an old military compressor on its wheels, a power drill, an old spinning wheel
    'ladder':       ('wooden_ladder', None, 2400, 512, False),
    'compressor':   ('old_military_compressor', None, 7000, 1024, False),
    'spinning_wheel': ('spinning_wheel_01', None, 4000, 256, False),     # (one, as junk: a small tile left room for the forklift's)
    'welding_cart': ('portable_welding_cart', None, 3000, 1024, False),   # (two more of the user's Poly Haven models, from the same downloads)
    'toolbox': ('metal_toolbox', None, 1200, 512, False),
    # the yard's forklift, modelled and baked for the game (forklift_model.py writes its folder into the source dir)
    'forklift': ('forklift', None, 24000, 1024, False),
    # the user's second batch (Poly Haven, CC0): casks and a broken one, a chalkboard on its stand, a cement bag, a wooden bucket, an oil
    # drum, a planter box, the bench tools (a vice, a crowbar, a hacksaw, screwdrivers, an adjustable and a combination spanner, pliers)
    # and two kinds of concrete road barrier (their files' lighter LOD meshes: LOD2)
    'wbarrel':      ('wooden_barrels_01', 'barrel01', 2400, 512, False),
    'barrel_broken': ('wooden_barrels_01', 'piece01', 1400, 256, False),
    'chalkboard':   ('standing_chalkboard_01', None, 1600, 256, False),
    'cement_bag':   ('cement_bag', None, 600, 256, False),
    'bucket':       ('wooden_bucket_02', None, 1400, 256, False),
    'drum2':        ('Barrel_02', None, 1400, 512, False),
    'planter':      ('planter_box_02', None, 2200, 256, False),
    'vice':         ('bench_vice_01', None, 1200, 256, False),
    'crowbar':      ('crowbar_01', None, 400, 128, False),
    'hacksaw':      ('rusted_hacksaw', None, 700, 128, False),
    'screwdrivers': ('screwdrivers_02', None, 600, 128, False),
    'adj_wrench':   ('adjustable_wrench', None, 700, 128, False),
    'pliers':       ('pliers', None, 600, 128, False),
    'comb_wrench':  ('combination_wrench', None, 400, 128, False),
    'barrier':      ('concrete_road_barrier', 'LOD2', 2600, 512, False),
    'barrier2':     ('concrete_road_barrier_02', 'LOD2', 2600, 512, False),
}
# a file with more than one set of maps: the set each prop takes (a word in the maps' names); a tuple: one tile each, its faces by
# their material's name
TEX = {'wbarrel': 'barrel01', 'barrel_broken': 'pieces', 'chalkboard': ('frame', 'board')}


def tile_keys(name):
    """The atlas tiles a prop takes: one a folder (a kit's pieces share it), or one a set of maps (TEX)."""
    folder, t = PROPS[name][0], TEX.get(name)
    return [folder] if t is None else [folder + '|' + t] if isinstance(t, str) else [folder + '|' + x for x in t]
LENS = 64          # a small tile of the atlas for the lamps' glass: a flat pale glass by day, its glow after dark (props_emi.jpg)
FAR = 0.35
PAD = 6


def load_objects(folder, filt):
    """The model's meshes as its own file shows them: the file opened, the visible meshes of its scene (their parents' transforms and
    their modifiers applied in joined)."""
    d = os.path.join(SRC, folder)
    f = [x for x in os.listdir(d) if x.endswith('.blend')][0]
    bpy.ops.wm.open_mainfile(filepath=os.path.join(d, f))
    lod = bool(filt and filt.startswith('LOD'))     # (a file's own lighter mesh: hidden in it, taken by name)
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH' and (lod or o.visible_get()) and len(o.data.polygons)]
    if filt:          # a name filter: keep those with it in their name; '!x': leave those out
        obs = [o for o in obs if ((filt[1:] not in o.name) if filt.startswith('!') else (filt in o.name))]
    return obs, d


def joined(obs, name):
    """One mesh in world space from the objects (their transforms applied), smooth with sharp edges over 40 degrees."""
    bm = bmesh.new()
    dg = bpy.context.evaluated_depsgraph_get()
    for o in obs:
        e = o.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(e)          # (its modifiers applied)
        me.transform(e.matrix_world)
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def textures(obs, d, word=None):
    """The colour, normal, roughness, metal and glow maps of the model (by file name, in its textures folder; not its glass's own;
    word: of the set of maps whose names have it)."""
    base = os.path.basename(d)
    fs = sorted(x for x in os.listdir(os.path.join(d, 'textures')) if '_glass' not in x.replace(base, '') and (not word or word in x.replace(base, '')))
    pick = lambda *keys: next((os.path.join(d, 'textures', x) for x in fs if any(k in x for k in keys)), None)
    return pick('_diff_'), pick('_nor_gl_'), pick('_rough'), pick('_metal'), pick('_emissive')


def pixels(path, size, data):
    """An image's pixels (rgb, rows from the bottom), area-averaged down to size x size."""
    im = bpy.data.images.load(path)
    if data:
        im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)[..., :3]
    bpy.data.images.remove(im)
    f = w // size
    if f > 1 and w % size == 0 and h == w:
        a = a.reshape(size, f, size, f, 3).mean((1, 3))
    else:   # (not a power of two: the nearest sample)
        ys = (np.arange(size) * h / size).astype(int); xs = (np.arange(size) * w / size).astype(int)
        a = a[ys][:, xs]
    return a


def fit(a, inner):
    """Resampled to inner x inner (bilinear), then padded by PAD each side with its edge pixels (the gutter)."""
    s = a.shape[0]
    c = (np.arange(inner) + 0.5) * s / inner - 0.5
    i0 = np.clip(np.floor(c).astype(int), 0, s - 1); i1 = np.clip(i0 + 1, 0, s - 1); t = np.clip(c - i0, 0, 1)
    rows = a[i0] * (1 - t)[:, None, None] + a[i1] * t[:, None, None]
    b = rows[:, i0] * (1 - t)[None, :, None] + rows[:, i1] * t[None, :, None]
    return np.pad(b, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')


def mean_of(path):
    if not path:
        return None
    a = pixels(path, 64, True)
    return float(a[..., 0].mean())


def pack():
    """Tiles in the atlas: the biggest first, in rows (shelves), each square tile at a multiple of its size."""
    slots, free = {}, []
    size = {}
    for k, v in PROPS.items():
        for key in tile_keys(k):
            size.setdefault(key, v[3])            # (one tile a folder: the pieces of one kit share its maps)
    size['_lens'] = LENS
    order = sorted(size, key=lambda k: -size[k])
    x = y = rowh = 0
    for k in order:
        t = size[k]
        if x + t > AS:
            x, y = 0, y + rowh; rowh = 0
        # (fill the gap under a taller tile with smaller ones first)
        placed = False
        for i, (fx, fy, fs) in enumerate(free):
            if fs >= t:
                slots[k] = (fx, fy); free.pop(i)
                for dx in range(0, fs, t):
                    for dy in range(0, fs, t):
                        if (dx, dy) != (0, 0):
                            free.append((fx + dx, fy + dy, t))
                placed = True
                break
        if placed:
            continue
        slots[k] = (x, y)
        if rowh and t < rowh:
            for dy in range(t, rowh, t):
                free.append((x, y + dy, t))
        rowh = max(rowh, t); x += t
    assert all(y + size[k] <= AH for k, (x, y) in slots.items()), slots
    return slots


def write_level(ob, P, N, U, I, groups, gid, tile, tsize, glass=None, lens=None, tiles=None):
    """One level of a prop into the arrays; its faces of material glass (an index) take the lens tile's middle (lens: atlas u, v)."""
    me = ob.data
    me.calc_loop_triangles()
    cn = me.corner_normals
    uvl = me.uv_layers.active.data
    start = len(I); vmap = {}
    x0, y0 = tile
    mi_tile = tiles or {}            # (faces of a material with its own tile: material index -> tile)
    for lt in me.loop_triangles:
        uvs = [uvl[li].uv for li in lt.loops]
        ou, ov = math.floor(min(u.x for u in uvs) + 1e-4), math.floor(min(u.y for u in uvs) + 1e-4)   # (a repeating map: into 0..1)
        mi = me.polygons[lt.polygon_index].material_index
        on_lens = glass is not None and mi == glass
        x0, y0 = mi_tile.get(mi, tile)
        for li, vi in zip(lt.loops, lt.vertices):
            p = me.vertices[vi].co; n = cn[li].vector; uv = uvl[li].uv
            u = min(1.0, max(0.0, uv.x - ou)); v = min(1.0, max(0.0, uv.y - ov))
            if on_lens:
                u, v = -1.0, -1.0
            key = (vi, round(n.x, 3), round(n.y, 3), round(n.z, 3), round(u, 5), round(v, 5))
            j = vmap.get(key)
            if j is None:
                j = vmap[key] = len(P) // 3
                P.extend((p.x, p.z, -p.y)); N.extend((n.x, n.z, -n.y))
                # (three's textures run from the top row: flipY; the atlas is written with its first row at the bottom, as Blender's)
                U.extend(lens if u < 0 else ((x0 + PAD + u * (tsize - 2 * PAD)) / AS, (y0 + PAD + v * (tsize - 2 * PAD)) / AH))
            I.append(j)
    groups.append((start, len(I) - start, gid))
    return len(me.loop_triangles)


def decimated(ob, tris_target):
    cur = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    o2 = ob.copy(); o2.data = ob.data.copy(); bpy.context.scene.collection.objects.link(o2)
    if tris_target < cur:
        m = o2.modifiers.new('dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = tris_target / cur
        m.use_collapse_triangulate = True
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o2.evaluated_get(dg))
        o2.modifiers.clear(); old = o2.data; o2.data = me; bpy.data.meshes.remove(old)
    o2.data.shade_smooth()
    o2.data.set_sharp_from_angle(angle=math.radians(40))
    return o2


if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    slots = pack()
    diff = np.zeros((AH, AS, 3), np.float32); nor = np.zeros((AH, AS, 3), np.float32); nor[..., :] = (0.5, 0.5, 1.0)
    emi = np.zeros((AH, AS, 3), np.float32)        # (what glows after dark: the lamps' glass, and their own glow maps)
    lx, ly = slots['_lens']
    diff[ly:ly + LENS, lx:lx + LENS] = (0.78, 0.77, 0.72)
    emi[ly:ly + LENS, lx:lx + LENS] = (1.0, 0.9, 0.74)
    lens_uv = ((lx + LENS / 2) / AS, (ly + LENS / 2) / AH)
    P, N, U, I, groups, meta = [], [], [], [], [], []
    for i, (name, (folder, filt, tgt, tsize, wall)) in enumerate(PROPS.items()):
        obs, d = load_objects(folder, filt)
        words = TEX.get(name)
        words = [words] if isinstance(words, str) else list(words) if words else [None]
        mats = [m.name if m else '' for m in obs[0].data.materials] if len(words) > 1 else []
        dpath, npath, rpath, mpath, epath = textures(obs, d, words[0])
        lamp = folder in ('flood_lights', 'pastic_torch_6v')                 # (a light: its glass on the lens tile, glowing after dark)
        glass = 1 if lamp and any(len(o.data.materials) > 1 and 'glass' in (o.data.materials[1].name if o.data.materials[1] else '') for o in obs) else None
        gv = next((o.get('glass_v') for o in obs if o.get('glass_v')), None)   # (a model made for the game: the band of its map above is glass)
        ob = joined(obs, name)
        for o in obs:
            bpy.data.objects.remove(o)
        # stand it on its origin (a wall piece: its back there, its face to -y)
        vs = [v.co for v in ob.data.vertices]
        lo = [min(v[k] for v in vs) for k in range(3)]; hi = [max(v[k] for v in vs) for k in range(3)]
        sh = [-(lo[0] + hi[0]) / 2, -hi[1] if wall else -(lo[1] + hi[1]) / 2, -lo[2]]
        for v in ob.data.vertices:
            v.co.x += sh[0]; v.co.y += sh[1]; v.co.z += sh[2]
        size = [hi[k] - lo[k] for k in range(3)]
        # the maps into the atlas
        inner = tsize - 2 * PAD
        keys = tile_keys(name)
        x0, y0 = slots[keys[0]]
        src = 2048 if tsize > 512 else 1024
        tiles = {}
        for w, key in zip(words, keys):          # (each set of maps into its own tile; a material named for it takes that tile)
            tx, ty = slots[key]
            dp_, np_, _, _, ep_ = (dpath, npath, None, None, epath) if key == keys[0] else textures(obs, d, w)
            diff[ty:ty + tsize, tx:tx + tsize] = fit(pixels(dp_, src, False), inner)
            if np_:
                nor[ty:ty + tsize, tx:tx + tsize] = fit(pixels(np_, src, True), inner)
            if ep_:
                emi[ty:ty + tsize, tx:tx + tsize] = fit(pixels(ep_, src, False), inner)
            for mi, mn in enumerate(mats):    # (by the word after the model's own name: 'board' is in 'standing_chalkboard_01_frame')
                if w and w in mn.replace(os.path.basename(d), ''):
                    tiles[mi] = (tx, ty)
        rough, metal = mean_of(rpath), mean_of(mpath)
        near = decimated(ob, tgt)
        far = decimated(ob, max(60, int(tgt * FAR)))
        tn = write_level(near, P, N, U, I, groups, 2 * i, (x0, y0), tsize, glass, lens_uv, tiles)
        tf = write_level(far, P, N, U, I, groups, 2 * i + 1, (x0, y0), tsize, glass, lens_uv, tiles)
        meta.append(dict(name=name, size=[round(v, 3) for v in size], rough=round(rough if rough is not None else 0.7, 3),
                         metal=round(min(1.0, metal) if metal is not None else 0.0, 3), wall=wall, tris=[tn, tf], glow=lamp))
        if gv:              # (its glass: that band in the atlas, drawn see-through by props.js)
            meta[-1]['glass'] = [round((x0 + PAD) / AS, 6), round((y0 + PAD + gv * inner) / AH, 6), round((x0 + PAD + inner) / AS, 6), round((y0 + PAD + inner) / AH, 6)]
        print('PROP', name, 'tris', tn, tf, 'size', meta[-1]['size'], 'rough', meta[-1]['rough'], 'metal', meta[-1]['metal'])
        for o in (ob, near, far):
            bpy.data.objects.remove(o)
    with open(os.path.join(OUT, 'props.bin'), 'wb') as f:
        f.write(b'IRM1'); f.write(struct.pack('<III', len(P) // 3, len(I), len(groups)))
        for g in groups: f.write(struct.pack('<III', *g))
        f.write(np.array(P, np.float32).tobytes()); f.write(np.array(N, np.float32).tobytes()); f.write(np.array(U, np.float32).tobytes())
        f.write(np.array(I, np.uint32).tobytes())
    emi = emi.reshape(AH // 4, 4, AS // 4, 4, 3).mean((1, 3))            # (a glow needs no detail: a quarter the size)
    for nm, a, data in (('props_diff', diff, False), ('props_nor', nor, True), ('props_emi', emi, False)):
        h, w = a.shape[:2]
        img = bpy.data.images.new(nm, w, h, alpha=False, is_data=data)
        if data:
            img.colorspace_settings.name = 'Non-Color'
        img.pixels.foreach_set(np.concatenate([np.clip(a, 0, 1), np.ones((h, w, 1), np.float32)], -1).ravel())
        img.file_format = 'JPEG'
        img.save(filepath=os.path.join(OUT, nm + '.jpg'), quality=88)
    js = json.dumps(meta, indent=1)
    open(os.path.join(OUT, 'props.json'), 'w').write(js)
    open(os.path.join(HERE, 'props13.json'), 'w').write(js)
    print('DONE verts', len(P) // 3, 'tris', len(I) // 3, 'bytes', os.path.getsize(os.path.join(OUT, 'props.bin')))
