# Bake La Quinta for the game.
#   blender -b --factory-startup --python-exit-code 1 --python export_quinta.py -- [out dir] [atlas px]
# (out dir defaults to ../../assets/quinta, the atlas to 4096; META=1 rewrites only quinta.json; NORMAL_ONLY=1 re-bakes only the normal
#  map onto the same atlas layout, keeping quinta.jpg; NGAIN scales the materials' relief for that bake, 5 by default.)
#
# Writes:
#   quinta.bin, quinta_mid.bin, quinta_far.bin   the lot near to far (IRM1, src/meshbin.js): group 0 opaque, 1 glass, 2 chain-link
#   quinta.jpg       the colour atlas: the procedural materials (mats_quinta.py) baked with their dirt, under baked ambient occlusion
#   quinta_nor.jpg   the tangent-space normal map baked from the materials' relief (brick joints, peeled render, boards, rust)
#   quinta.json      the lot's half-sizes, the solids, the palms, the triangle counts
# The levels are made by construction, not by decimation (quinta.py's detail classes): near = core + near + fine + chain,
# mid = core + near + chain, far = core + far. All share the one atlas.
# The game's frame: metres, y up, the lot's middle at the origin, the street side on +z (Blender's -y). On the chain-link the UVs
# are metres along the fence and up (the game tiles its own wire pattern there).
import bpy, sys, os, json, time, struct, math
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
for m in ('quinta', 'mats_quinta'):
    sys.modules.pop(m, None)
import quinta as Q
import mats_quinta as M


def corner_verts(me):
    lv = np.empty(len(me.loops), np.int32)
    try:
        me.attributes['.corner_vert'].data.foreach_get('value', lv)
    except Exception:
        me.loops.foreach_get('vertex_index', lv)
    return lv

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'quinta'))
ATLAS = int(argv[1]) if len(argv) > 1 else 4096
NORMAL = ATLAS // 2
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
log = lambda *a: print("[quinta %.0fs]" % (time.time() - T0), *a, flush=True)

sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
L = M.library()
K = Q.build()
CLASS = {'core': 0, 'near': 1, 'fine': 2, 'far': 3, 'chain': 4, 'cards': 5}
# materials whose many small faces share one patch of the atlas instead of each its own island (no baked occlusion on them,
# which they hardly need): each such patch is baked from a lone 1 m card far below the lot (class 5, not exported)
SHARED = {'glass', 'interior', 'curtain', 'wire', 'insul', 'lamp_r', 'tyre', 'chain', 'veg', 'veg2', 'wood', 'wood_old', 'iron',
          'rust', 'pole', 'bucket', 'gas', 'chrome', 'drum_b', 'meter', 'trimB', 'rubble_p', 'brick_p', 'conc_p'}
used = {m for mb in K.all().values() for m in mb.mats}
shared = sorted(m for m in used if m in SHARED or m.startswith(('sg_', 'cloth_')))
cards = Q.MB('Q_cards')
for i, m in enumerate(shared):          # vertical cards, 40 m apart, 500 m down: no occlusion from anything
    x = i * 40.0
    cards.add([(x, 0, -500), (x + 1, 0, -500), (x + 1, 0, -499), (x, 0, -499)], [(0, 1, 2, 3)], m)
K.cards = cards
_all = K.all
K.all = lambda: dict(_all(), cards=cards)
objs = []
for k, mb in K.all().items():
    if not mb.v:
        continue
    for m in mb.mats:
        assert m in L, 'no material ' + m
    ob = mb.build(L, smooth=True, angle=35)
    a = ob.data.attributes.new('lod', 'INT', 'FACE')
    a.data.foreach_set('value', np.full(len(ob.data.polygons), CLASS[k], np.int32))
    objs.append(ob)
    log('built', k, len(ob.data.polygons), 'faces')

# ---- the texture's share per material: walls and big surfaces get full detail, the ground and the small parts less
def share(name):
    if name.startswith(('wall', 'trim', 'base', 'reveal', 'conc', 'tile', 'soffit', 'steps', 'brick')):
        return 1.0
    if name in ('roof', 'tank'):
        return 0.4
    if name == 'dirt':
        return 0.3
    if name in ('interior', 'curtain'):
        return 0.12
    if name == 'glass' or name.startswith('sg_'):
        return 0.15
    if name == 'chain':
        return 0.02
    if name in ('wire', 'insul', 'lamp_r', 'tyre') or name.startswith('cloth'):
        return 0.25
    if name.startswith('orn') or name in ('rubble', 'veg', 'veg2'):
        return 0.6
    if name in ('car', 'tin', 'tin2', 'planks', 'door_b', 'door'):
        return 0.85
    return 0.55

vl = bpy.context.view_layer
for o in objs:
    me = o.data
    mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi)
    sh = np.array([share(m.name) for m in me.materials], np.float32)[mi]
    a = me.attributes.new('uvshare', 'FLOAT', 'FACE')
    a.data.foreach_set('value', sh)
for o in bpy.context.selected_objects:
    o.select_set(False)
for o in objs:
    o.select_set(True)
vl.objects.active = objs[0]
bpy.ops.object.join()
V = vl.objects.active
V.name = 'Quinta'
me = V.data
log('joined', len(me.polygons), 'faces,', len(me.materials), 'materials')

# the lot's frame: its middle, the street side on -y
LX0, LX1, LY0, LY1 = Q.LOT['x0'], Q.LOT['x1'], Q.LOT['y0'], Q.LOT['y1']
cx, cy = (LX0 + LX1) / 2, (LY0 + LY1) / 2
def to_game_box(b):
    x0, y0, x1, y1, h, mp = b
    return [round(x0 - cx, 3), round(-(y1 - cy), 3), round(x1 - cx, 3), round(-(y0 - cy), 3), round(h, 2), mp]
solids = [to_game_box(b) for b in K.solids]
decks = [to_game_box(list(b) + [0])[:5] for b in K.decks]
# the yard's palms and bushes (the game's own trees, which sway): [x, z, scale, kind]
palms = [[round(x - cx, 2), round(-(y - cy), 2), s, k] for x, y, s, k in (
    (-9.6, -4.6, 1.0, 'palm'), (-15.6, -6.8, 0.85, 'palm'), (13.9, 9.0, 0.95, 'palm'), (-3.5, 15.9, 0.9, 'tree'),
    (-14.4, -10.4, 0.9, 'bush'), (-10.6, -10.9, 0.7, 'bush'), (14.7, -6.4, 0.8, 'bush'), (-13.0, 0.8, 0.8, 'bush'),
    (3.8, 16.2, 0.9, 'bush'), (-6.9, 13.2, 0.7, 'bush'))]
# the burnt-out car (the game's wreck): [x, z, heading], its heading in the game's way (the nose along (sin, cos) of it); in Blender the nose
# points along -u of the frame turned by rot, which is (-cos rot, sin rot) in the lot's (x, z)
wrecks = [[round(x - cx, 2), round(-(y - cy), 2), round(math.atan2(-math.cos(r), math.sin(r)), 3)] for x, y, r in K.wrecks]

def write_meta(counts):
    meta = dict(hw=round((LX1 - LX0) / 2, 3), hd=round((LY1 - LY0) / 2, 3), origin=[round(cx, 3), round(cy, 3)],
                height=round(Q.PAR + 1.7, 2), solids=solids, decks=decks, palms=palms, wrecks=wrecks, triangles=counts, atlas=ATLAS, normal=NORMAL,
                front_wall=round(-(LY0 + 0.25 - cy), 3), gate=[round(-2.3 - cx, 3), round(2.3 - cx, 3)])
    json.dump(meta, open(os.path.join(OUT, 'quinta.json'), 'w', newline='\n'), indent=1)
    log('meta', meta['hw'], meta['hd'], len(solids), 'solids')

if os.environ.get('META'):
    old = json.load(open(os.path.join(OUT, 'quinta.json')))
    write_meta(old.get('triangles', {}))
    sys.exit(0)

# ---- one atlas for the whole lot: the unique faces and the cards unwrapped and packed, the shared faces put on their cards
uv = me.uv_layers.new(name='bake')
me.uv_layers.active = uv
n = len(me.polygons)
pmi = np.empty(n, np.int32); me.polygons.foreach_get('material_index', pmi)
plod = np.empty(n, np.int32); me.attributes['lod'].data.foreach_get('value', plod)
mnames = [m.name for m in me.materials]
is_shared = np.array([mnames[i] in shared for i in pmi]) & (plod != 5)
me.polygons.foreach_set('select', ~is_shared)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')
uv = me.uv_layers['bake']           # (a layer's handle goes stale across edit mode)
sh_ = np.empty(n, np.float32); me.attributes['uvshare'].data.foreach_get('value', sh_)
sh_[plod == 5] = 1.0                # a card: 1 m at the walls' density
sh_[is_shared] = 0.0                # (placed on their card after the packing)
me.attributes['uvshare'].data.foreach_set('value', sh_)
sh = np.empty(n, np.float32); me.attributes['uvshare'].data.foreach_get('value', sh)
ls = np.empty(n, np.int32); me.polygons.foreach_get('loop_start', ls)
lt = np.empty(n, np.int32); me.polygons.foreach_get('loop_total', lt)
uvs = np.empty(len(me.loops) * 2, np.float32); uv.data.foreach_get('uv', uvs); uvs = uvs.reshape(-1, 2)
# a ring of faces (a parapet's top, a cornice's soffit, the ground's skirt) comes out of the unwrap as one hollow island that
# takes its whole bounding box in the pack: such sparse islands are cut into their faces
def islands():
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me)
    ul = bm.loops.layers.uv['bake']
    par = np.arange(len(me.polygons))
    def find(a):
        while par[a] != a:
            par[a] = par[par[a]]; a = par[a]
        return a
    for e in bm.edges:
        lf = e.link_loops
        if len(lf) != 2:
            continue
        l1, l2 = lf
        if (l1[ul].uv - l2.link_loop_next[ul].uv).length < 1e-7 and (l1.link_loop_next[ul].uv - l2[ul].uv).length < 1e-7:
            ra, rb = find(l1.face.index), find(l2.face.index)
            if ra != rb:
                par[ra] = rb
    bm.free()
    return np.array([find(i) for i in range(len(par))])
root = islands()
lp = np.repeat(np.arange(n), lt)                     # the face of each loop
cut = 0
nxt_ = np.arange(len(me.loops)) + 1; nxt_[ls + lt - 1] = ls
fa = np.abs(np.add.reduceat(uvs[:, 0] * uvs[nxt_, 1] - uvs[nxt_, 0] * uvs[:, 1], ls)) / 2
for r in np.unique(root[~is_shared]):
    fs = np.nonzero(root == r)[0]
    if len(fs) < 2 or len(fs) > 400:
        continue
    q = uvs[np.isin(lp, fs)]
    bb = float(np.prod(q.max(0) - q.min(0)))
    if bb > 3.0 * float(fa[fs].sum()) + 1e-9:
        for k, f in enumerate(fs):
            uvs[ls[f]:ls[f] + lt[f]] += np.array([10.0 + 3.0 * k, 10.0 + 3.0 * (r % 97)])
        cut += 1
log('sparse islands cut into faces:', cut)
uvs *= np.repeat(sh, lt)[:, None]
uv.data.foreach_set('uv', uvs.ravel())
me.polygons.foreach_set('select', ~is_shared)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.uv.select_all(action='SELECT')
PM = float(os.environ.get('PACK_MARGIN', 2.5 / ATLAS))     # about 2.5 px between islands
try:
    bpy.ops.uv.pack_islands(margin_method='FRACTION', margin=PM, rotate=True, scale=True, shape_method=os.environ.get('PACK_SHAPE', 'AABB'))
except TypeError:
    bpy.ops.uv.pack_islands(margin=PM, rotate=True, scale=True)
bpy.ops.object.mode_set(mode='OBJECT')
uv = me.uv_layers['bake']
# the shared faces onto their material's card: each face flattened on its main axis plane, scaled to fit the card, set at a
# random spot on it (so neighbouring slats do not all show the same grain)
import random as _r
rr = _r.Random(7)
co0 = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co0); co0 = co0.reshape(-1, 3)
lv0 = corner_verts(me)
ls0 = np.empty(n, np.int32); me.polygons.foreach_get('loop_start', ls0)
lt0 = np.empty(n, np.int32); me.polygons.foreach_get('loop_total', lt0)
pn = np.empty(n * 3, np.float32); me.polygons.foreach_get('normal', pn); pn = pn.reshape(-1, 3)
U0 = np.empty(len(me.loops) * 2, np.float32); uv.data.foreach_get('uv', U0); U0 = U0.reshape(-1, 2)
rect = {}
for f in np.nonzero(plod == 5)[0]:
    q = U0[ls0[f]:ls0[f] + lt0[f]]
    rect[mnames[pmi[f]]] = (q.min(0), q.max(0))
for f in np.nonzero(is_shared)[0]:
    lo, hi = rect[mnames[pmi[f]]]
    span = hi - lo
    pad = span * 0.06
    lo, span = lo + pad, span - 2 * pad
    p3 = co0[lv0[ls0[f]:ls0[f] + lt0[f]]]
    ax = int(np.argmax(np.abs(pn[f])))
    uvp = p3[:, [i for i in range(3) if i != ax]]
    uvp = uvp - uvp.min(0)
    ext = float(uvp.max()) if uvp.size else 0.0
    sc_ = min(1.0, 0.98 / max(ext, 1e-6))
    uvp = uvp * sc_
    room = np.maximum(0.0, 1.0 - uvp.max(0))
    off = np.array([rr.random() * room[0], rr.random() * room[1]])
    U0[ls0[f]:ls0[f] + lt0[f]] = lo + (uvp + off) * span
uv.data.foreach_set('uv', U0.ravel())
co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
sh = sh_
def texel_density():
    u = np.empty(len(me.loops) * 2, np.float32); uv.data.foreach_get('uv', u); u = u.reshape(-1, 2)
    nxt = np.arange(len(me.loops)) + 1
    nxt[ls + lt - 1] = ls
    lv = corner_verts(me)
    q = co[lv].astype(np.float64)
    a3 = np.linalg.norm(np.add.reduceat(np.cross(q, q[nxt]), ls, axis=0), axis=1) / 2
    a2 = np.abs(np.add.reduceat(u[:, 0] * u[nxt, 1] - u[nxt, 0] * u[:, 1], ls)) / 2
    out = {}
    for k, m in (('walls', sh >= 0.99), ('ground', np.abs(sh - 0.3) < 1e-3), ('small', (sh < 0.99) & (sh > 0.4))):
        if m.any():
            out[k] = round(float(np.sqrt(a2[m].sum() * ATLAS * ATLAS / max(a3[m].sum(), 1e-6))), 1)
    return out, round(float(a3.sum()))
log('unwrapped; texels per metre, surface m2:', texel_density())

# ---- bake: the colour (the materials' own grime included), the ambient occlusion, the normals
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.render.bake.margin = 4
sc.render.bake.use_clear = True
sc.world = bpy.data.worlds.new('W')
def new_image(name, size, data=False):
    im = bpy.data.images.new(name, size, size, alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    return im
def target(im):
    for m in me.materials:
        nt = m.node_tree
        nd = nt.nodes.get('BAKE_TARGET') or nt.nodes.new('ShaderNodeTexImage')
        nd.name = 'BAKE_TARGET'
        nd.image = im
        for x in nt.nodes:
            x.select = False
        nd.select = True
        nt.nodes.active = nd
V.select_set(True)
vl.objects.active = V
# the chain-link's alpha would bake as holes: plain metal for the bake
cm = L['chain']
for l in list(cm.node_tree.links):
    if l.to_socket.name == 'Alpha':
        cm.node_tree.links.remove(l)

NORMAL_ONLY = bool(os.environ.get('NORMAL_ONLY'))
if not NORMAL_ONLY:
    col = new_image('q_color', ATLAS)
    target(col)
    sc.cycles.samples = 4
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
    log('baked colour')
    ao = new_image('q_ao', ATLAS, True)
    target(ao)
    sc.cycles.samples = 16
    bpy.ops.object.bake(type='AO')
    log('baked ao')
# the materials' bump is tuned for a close render (1 cm); in a game the relief has to read from a few metres, so it is deepened here
NGAIN = float(os.environ.get('NGAIN', 5))
for m in me.materials:
    for nd in m.node_tree.nodes:
        if nd.type == 'BUMP':
            nd.inputs['Distance'].default_value *= NGAIN
nor = new_image('q_nor', NORMAL, True)
target(nor)
sc.cycles.samples = 1
sc.render.bake.normal_space = 'TANGENT'
bpy.ops.object.bake(type='NORMAL')
log('baked normals')

def save(pixels, size, name, data=False, q=88):
    im = bpy.data.images.new(name, size, size, alpha=False)
    if data:
        im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(pixels.ravel())
    im.filepath_raw = os.path.join(OUT, name)
    im.file_format = 'JPEG'
    sc.render.image_settings.quality = q
    im.save(filepath=im.filepath_raw, quality=q)
    log('wrote', name, os.path.getsize(im.filepath_raw) // 1024, 'KB')
if not NORMAL_ONLY:
    C = np.empty(ATLAS * ATLAS * 4, np.float32); col.pixels.foreach_get(C)
    A = np.empty(ATLAS * ATLAS * 4, np.float32); ao.pixels.foreach_get(A)
    C = C.reshape(-1, 4); A = A.reshape(-1, 4)[:, :1]
    C[:, :3] = C[:, :3] * (0.5 + 0.5 * A)
    save(C, ATLAS, 'quinta.jpg')
Nn = np.empty(NORMAL * NORMAL * 4, np.float32); nor.pixels.foreach_get(Nn)
save(Nn, NORMAL, 'quinta_nor.jpg', data=True, q=90)

# ---- the meshes
GLASS = {i for i, m in enumerate(me.materials) if m.name == 'glass' or m.name.startswith('sg_')}
CHAIN = {i for i, m in enumerate(me.materials) if m.name == 'chain'}
def write_irm(keep, path):
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    loops = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', loops)
    poly = np.empty(nt, np.int32); me.loop_triangles.foreach_get('polygon_index', poly)
    pmat = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', pmat)
    plod = np.empty(len(me.polygons), np.int32); me.attributes['lod'].data.foreach_get('value', plod)
    sel = np.isin(plod[poly], list(keep))
    loops, poly = loops.reshape(-1, 3)[sel], poly[sel]
    mat = pmat[poly]
    lv = corner_verts(me)
    Pv = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', Pv); Pv = Pv.reshape(-1, 3)
    N = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3)
    U = np.empty(len(me.loops) * 2, np.float32); uv.data.foreach_get('uv', U); U = U.reshape(-1, 2)
    grp = np.where(np.isin(mat, list(CHAIN)), 2, np.where(np.isin(mat, list(GLASS)), 1, 0)).astype(np.int32)
    order = np.argsort(grp, kind='stable')
    tri, grp = loops[order], grp[order]
    corner = tri.ravel()
    p = Pv[lv[corner]]
    uvc = U[corner].copy()
    cg = np.repeat(grp, 3)
    ch = cg == 2                                        # the chain-link: metres along the fence (x + y) and up
    uvc[ch, 0] = p[ch, 0] + p[ch, 1]
    uvc[ch, 1] = p[ch, 2]
    pos = np.stack([p[:, 0] - cx, p[:, 2], -(p[:, 1] - cy)], 1)
    nr = N[corner]; nr = np.stack([nr[:, 0], nr[:, 2], -nr[:, 1]], 1)
    key = np.concatenate([np.round(pos * 2000), np.round(nr * 200), np.round(uvc * 40000)], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    pos, nr, uvc = pos[first].astype(np.float32), nr[first].astype(np.float32), uvc[first].astype(np.float32)
    idx = inv.ravel().astype(np.uint32)
    groups = []
    for g in (0, 1, 2):
        s_ = np.nonzero(grp == g)[0]
        if len(s_):
            groups.append((int(s_[0]) * 3, len(s_) * 3, g))
    with open(path, 'wb') as f:
        f.write(b'IRM1' + struct.pack('<III', len(pos), len(idx), len(groups)))
        for g in groups:
            f.write(struct.pack('<III', *g))
        f.write(pos.tobytes()); f.write(nr.tobytes()); f.write(uvc.tobytes()); f.write(idx.tobytes())
    log(os.path.basename(path), len(tri), 'triangles,', len(pos), 'vertices,', os.path.getsize(path) // 1024, 'KB')
    return int(len(tri))

counts = {}
for tag, keep in (('', (0, 1, 2, 4)), ('_mid', (0, 1, 4)), ('_far', (0, 3))):
    counts[tag.strip('_') or 'hi'] = write_irm(keep, os.path.join(OUT, 'quinta%s.bin' % tag))
write_meta(counts)
log('done')
