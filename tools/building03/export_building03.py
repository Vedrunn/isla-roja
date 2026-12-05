"""Bake Building 03 "El Balcón" (the weathered Havana corner building of havana_architecture_generator.py) for Isla Roja.

Run from a terminal (it installs the add-on into the Blender profile it runs with, so point BLENDER_USER_SCRIPTS at a scratch folder):

    blender -b --factory-startup --python export_building03.py -- <havana_architecture_generator.py> <out dir> [atlas px] [meta]

(`meta` as the last argument rewrites only building03.json and leaves the meshes and the atlas.)

It writes into <out dir>:
    building03.bin      the near model      (IRM1: see src/meshbin.js; group 0 opaque, group 1 glass)
    building03_mid.bin  a decimated copy
    building03_far.bin  a very light copy
    building03.jpg      the baked colour atlas (the procedural materials' colour with their dirt, streaks and plaster losses, under baked AO)
    building03.json     the footprint, the height, the body for collisions and the triangle counts

Coordinates: metres, y up, the STREET CORNER at the origin: facade A runs along +x, facade B along -z (Blender +y), the building
stands in x 0..W, z -D..0 (the game's findCorner frame: x along the first street, the block behind it). The geometry is the Medium
preset's without bevels (louvred shutters, railings, rebar, mouldings); the materials are built at the High shader level for the bake.
A masonry plinth 6 m deep is added under the footprint so the building can stand on sloping ground.
"""
import bpy, sys, os, json, time, struct
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
ADDON, OUT = argv[0], argv[1]
ATLAS = int(argv[2]) if len(argv) > 2 else 4096
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
log = lambda *a: print("[building03 %.0fs]" % (time.time() - T0), *a, flush=True)

bpy.ops.preferences.addon_install(filepath=ADDON, overwrite=True)
bpy.ops.preferences.addon_enable(module='havana_architecture_generator')
import havana_architecture_generator as HG
Q = HG.QUALITY['MEDIUM']
Q.update(shader=2, bevel=0, weighted=False)     # Medium geometry, no bevel modifiers (triangles), full materials for the bake

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
sc = bpy.context.scene
p = sc.havana_gen
p.quality = 'MEDIUM'
p.use_props = False          # no street, neighbours or city blocks: the game has its own
p.use_car = False
p.create_cameras = False
p.create_lighting = False
bpy.ops.havana.generate()
W, D = p.width, p.depth

# the plinth: masonry under the footprint, down 6 m (hidden in the ground where the street is level)
plinth = HG.MeshBuilder("Plinth")
v, f = HG.prim_box(0.0, 0.0, -6.0, W, D, 0.02)
plinth.add(v, f, HG.M.masonry, rand=0.5)
me = plinth.build_mesh("Plinth")
me.materials.append(bpy.data.materials.get(HG.M.masonry))
sc.collection.objects.link(bpy.data.objects.new("Plinth", me))

keep = [o for o in sc.objects if o.type in ('MESH', 'CURVE')]
for o in list(sc.objects):
    if o.type not in ('MESH', 'CURVE'):
        bpy.data.objects.remove(o) if o.type != 'EMPTY' else None
for o in keep:                               # unparent, keeping the place
    mw = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = mw
for o in list(sc.objects):
    if o.type == 'EMPTY':
        bpy.data.objects.remove(o)

vl = bpy.context.view_layer
for o in keep:
    o.select_set(True)
    if o.data.users > 1:
        o.data = o.data.copy()
vl.objects.active = keep[0]
bpy.ops.object.convert(target='MESH')       # applies the modifiers and turns the cable curves into tubes
objs = [o for o in sc.objects if o.type == 'MESH']
# the texture's share: the big surfaces (walls, plaster skins, cornices, the balcony slab, the roof) get full detail in the atlas, the many
# small parts (joinery, railings, brackets, shoring, debris, plants, rooftop clutter, the interior seen through the openings) much less
SMALL = ("Window_", "Door", "Railing", "Shoring", "Support_", "Weathering", "Vegetation", "Detail_Brick", "Rebar", "Laundry", "Antenna",
         "Tank", "Lantern", "Plates", "Interior", "Debris", "Cable", "BrokenFrame", "Grille", "Shop", "Plinth", "Bracket")
for o in objs:
    o.select_set(True)
    small = any(s in o.name for s in SMALL)
    a = o.data.attributes.new("uvshare", 'FLOAT', 'FACE')
    a.data.foreach_set("value", np.full(len(o.data.polygons), 0.3 if small else 1.0, np.float32))
    log("part", o.name, "small" if small else "full")
vl.objects.active = objs[0]
bpy.ops.object.join()
V = vl.objects.active
V.name = "Building03"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = V.data
log("joined", len(me.polygons), "faces,", len(me.materials), "materials")

co = np.empty(len(me.vertices) * 3, np.float32)
me.vertices.foreach_get("co", co)
co = co.reshape(-1, 3)
mn, mx = co.min(0), co.max(0)
cx, cy = 0.0, 0.0                            # the corner stays at the origin
log("bounds", mn.round(2).tolist(), mx.round(2).tolist())
H = float(p.building_height)
# solid: the walls' block (x0, y0, x1, y1, height above the pavement)
solids = [[0.0, 0.0, round(W, 3), round(D, 3), round(H, 2)]]

def write_meta(counts):
    meta = dict(W=round(W, 3), D=round(D, 3), H=round(H, 3), top=round(float(mx[2]), 3), reach=[round(float(mn[0]), 3), round(float(mn[1]), 3)],
                solids=solids, triangles=counts, atlas=ATLAS, seed=p.seed, quality='MEDIUM')
    json.dump(meta, open(os.path.join(OUT, "building03.json"), "w"), indent=1)
    log("done", meta)

if len(argv) > 3 and argv[3] == "meta":
    old = json.load(open(os.path.join(OUT, "building03.json")))
    ATLAS = old.get("atlas", ATLAS)
    write_meta(old.get("triangles", {}))
    sys.exit(0)

# ---- the bake UVs: one atlas for the whole building
uv_bake = me.uv_layers.new(name="bake")
me.uv_layers.active = uv_bake
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')
# shrink the small parts' islands (scaling every corner of a face keeps the islands as they are: they are made by connectivity),
# then pack everything again at the new proportions
share = np.empty(len(me.polygons), np.float32); me.attributes["uvshare"].data.foreach_get("value", share)
ls = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get("loop_start", ls)
lt = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get("loop_total", lt)
uvs = np.empty(len(me.loops) * 2, np.float32); me.uv_layers["bake"].data.foreach_get("uv", uvs); uvs = uvs.reshape(-1, 2)
uvs *= np.repeat(share, lt)[:, None]
me.uv_layers["bake"].data.foreach_set("uv", uvs.ravel())
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(margin=0.0005, rotate=True, scale=True)
bpy.ops.object.mode_set(mode='OBJECT')
def texel_density():
    u = np.empty(len(me.loops) * 2, np.float32); me.uv_layers["bake"].data.foreach_get("uv", u); u = u.reshape(-1, 2)
    x, y = u[:, 0], u[:, 1]
    nxt = np.arange(len(me.loops)) + 1
    ends = ls + lt
    nxt[ends - 1] = ls                                   # each polygon's last corner wraps to its first
    lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get("vertex_index", lv)
    q = co[lv].astype(np.float64)
    a3 = np.linalg.norm(np.add.reduceat(np.cross(q, q[nxt]), ls, axis=0), axis=1) / 2   # Newell
    cross = x * y[nxt] - x[nxt] * y
    a2 = np.abs(np.add.reduceat(cross, ls)) / 2
    full = share > 0.5
    return {k: round(float(np.sqrt(a2[m].sum() * ATLAS * ATLAS / max(a3[m].sum(), 1e-6))), 1) for k, m in (("full", full), ("small", ~full))}, round(float(a3.sum()))
log("unwrapped; texels per metre and surface m2:", texel_density())

# ---- bake the colour (with the materials' own cavity dirt) and the ambient occlusion
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.render.bake.margin = 3
sc.render.bake.use_clear = True
def new_image(name):
    im = bpy.data.images.new(name, ATLAS, ATLAS, alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'sRGB'
    return im
def target(im):
    for m in me.materials:
        if m is None or not m.use_nodes:
            continue
        nt = m.node_tree
        n = nt.nodes.get("BAKE_TARGET") or nt.nodes.new("ShaderNodeTexImage")
        n.name = "BAKE_TARGET"
        n.image = im
        for x in nt.nodes:
            x.select = False
        n.select = True
        nt.nodes.active = n
V.select_set(True)
vl.objects.active = V

col = new_image("b03_color")
target(col)
sc.cycles.samples = 4
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
log("baked colour")
ao = new_image("b03_ao")
ao.colorspace_settings.name = 'Non-Color'
target(ao)
sc.cycles.samples = 12
sc.world = sc.world or bpy.data.worlds.new("World")
bpy.ops.object.bake(type='AO')
log("baked ao")

C = np.empty(ATLAS * ATLAS * 4, np.float32); col.pixels.foreach_get(C)
A = np.empty(ATLAS * ATLAS * 4, np.float32); ao.pixels.foreach_get(A)
C = C.reshape(-1, 4); A = A.reshape(-1, 4)[:, :1]
C[:, :3] = C[:, :3] * (0.42 + 0.58 * A)    # ambient occlusion over the colour (pixels are linear here)
out = bpy.data.images.new("b03_out", ATLAS, ATLAS, alpha=False)
out.pixels.foreach_set(C.ravel())
out.filepath_raw = os.path.join(OUT, "building03.jpg")
out.file_format = 'JPEG'
sc.render.image_settings.quality = 86
try:
    out.save(filepath=out.filepath_raw, quality=86)
except TypeError:
    out.save()
log("atlas written")

# ---- the meshes
GLASS = {i for i, m in enumerate(me.materials) if m and m.name.startswith(("HV_Glass", "HV_Car_Glass"))}
def write_irm(obj, path):
    dg = bpy.context.evaluated_depsgraph_get()
    e = obj.evaluated_get(dg)
    m = e.to_mesh()
    m.calc_loop_triangles()
    nt = len(m.loop_triangles)
    loops = np.empty(nt * 3, np.int32); m.loop_triangles.foreach_get("loops", loops)
    mat = np.empty(nt, np.int32); m.loop_triangles.foreach_get("material_index", mat)
    lv = np.empty(len(m.loops), np.int32); m.loops.foreach_get("vertex_index", lv)
    P = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get("co", P); P = P.reshape(-1, 3)
    N = np.empty(len(m.loops) * 3, np.float32); m.corner_normals.foreach_get("vector", N); N = N.reshape(-1, 3)
    U = np.empty(len(m.loops) * 2, np.float32); m.uv_layers["bake"].data.foreach_get("uv", U); U = U.reshape(-1, 2)
    grp = np.isin(mat, list(GLASS)).astype(np.int32)
    order = np.argsort(grp, kind='stable')
    tri = loops.reshape(-1, 3)[order]
    grp = grp[order]
    corner = tri.ravel()
    pos = P[lv[corner]]
    pos = np.stack([pos[:, 0] - cx, pos[:, 2], -(pos[:, 1] - cy)], 1)      # Blender z-up to three.js y-up (a rotation)
    nor = N[corner]; nor = np.stack([nor[:, 0], nor[:, 2], -nor[:, 1]], 1)
    uv = U[corner]
    key = np.concatenate([np.round(pos * 2000), np.round(nor * 200), np.round(uv * 40000)], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    pos, nor, uv = pos[first].astype(np.float32), nor[first].astype(np.float32), uv[first].astype(np.float32)
    idx = inv.astype(np.uint32)
    groups = []
    for g in (0, 1):
        sel = np.nonzero(grp == g)[0]
        if len(sel):
            groups.append((int(sel[0]) * 3, len(sel) * 3, g))
    with open(path, "wb") as f:
        f.write(b"IRM1" + struct.pack("<III", len(pos), len(idx), len(groups)))
        for g in groups:
            f.write(struct.pack("<III", *g))
        f.write(pos.tobytes()); f.write(nor.tobytes()); f.write(uv.tobytes()); f.write(idx.tobytes())
    e.to_mesh_clear()
    log(os.path.basename(path), nt, "triangles,", len(pos), "vertices,", os.path.getsize(path) // 1024, "KB")
    return nt

counts = {}
for tag, ratio in (("", 0.55), ("_mid", 0.18), ("_far", 0.035)):
    d = V.copy(); d.data = V.data.copy(); sc.collection.objects.link(d)
    mod = d.modifiers.new("dec", 'DECIMATE'); mod.ratio = ratio; mod.use_collapse_triangulate = True
    counts[tag.strip("_") or "hi"] = write_irm(d, os.path.join(OUT, "building03%s.bin" % tag))
write_meta(counts)
