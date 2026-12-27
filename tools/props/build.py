# The street furniture that can be knocked over and broken (src/physics/breakables.js): an ash can, a wooden crate, an oil drum, a hydrant and a bench, each made of the pieces it breaks into.
# All of them share one set of maps, baked from the materials of the engines' kit (tools/engines/kit.py).
#   blender -b --factory-startup -t 8 -P tools/props/build.py -- 2048 [preview]
import bpy, sys, os, math, random, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'engines'))
import kit
from kit import *
A = sys.argv[sys.argv.index('--') + 1:]; SIZE = int(A[0]); PREVIEW = 'preview' in A; random.seed(5)
bpy.ops.wm.read_factory_settings(use_empty=True); kit.PARTS.clear(); kit.MATS.clear(); PIECES = []

def wood(name, col, grain):
    if name in kit.MATS: return kit.MATS[name]
    m = material(name, col, 0.82, 0.0, None, 0.3, 0.3, 0.0, 0.2, 0.0006, 0.0004, second=tuple(v * 0.72 for v in col), streak=0.6)
    for n in m.node_tree.nodes:
        if n.type == 'MAPPING': n.inputs['Scale'].default_value = {'x': (3, 70, 70), 'z': (70, 3, 70), 'y': (70, 70, 3)}[grain]
    return m
TONES = [(0.33, 0.215, 0.115), (0.27, 0.17, 0.085), (0.38, 0.27, 0.16), (0.235, 0.16, 0.095)]
def W(grain, i=None): i = random.randrange(4) if i is None else i; return wood(f'wood{grain}{i}', TONES[i], grain)
ZINC = lambda: material('zinc', (0.36, 0.37, 0.37), 0.46, 0.92, (0.5, 0.5, 0.5), 0.3, 0.55, 0.24, 0.25, 0.0003, second=(0.27, 0.285, 0.29))
NAIL = lambda: material('nail', (0.16, 0.13, 0.11), 0.6, 0.8, None, 0, 0.4, 0.5, 0.0)
IRON = lambda: material('benchiron', (0.018, 0.032, 0.024), 0.5, 0.1, (0.22, 0.2, 0.19), 0.45, 0.5, 0.22, 0.35, 0.0008)
RED = lambda: material('hydrant', (0.42, 0.03, 0.018), 0.44, 0.0, (0.2, 0.13, 0.1), 0.55, 0.55, 0.2, 0.3, 0.0012, second=(0.33, 0.028, 0.018))
BRASS = lambda: material('hbrass', (0.42, 0.29, 0.1), 0.42, 0.9, (0.6, 0.45, 0.2), 0.3, 0.6, 0, 0.2)
DRUM = lambda: material('drum', (0.03, 0.085, 0.15), 0.48, 0.05, (0.3, 0.29, 0.28), 0.5, 0.5, 0.3, 0.3, 0.0004, second=(0.026, 0.072, 0.125), streak=0.35)
DRUMB = lambda: material('drumband', (0.5, 0.43, 0.3), 0.5, 0.05, (0.3, 0.29, 0.28), 0.5, 0.5, 0.26, 0.3, 0.0004)
X0 = 0.0
def piece(name, make):
    n = len(kit.PARTS); make(); new = kit.PARTS[n:]; i = len(PIECES); PIECES.append((name, X0))
    for o in new:
        for v in o.data.vertices: v.co.x += X0
        a = o.data.attributes.new('piece', 'INT', 'FACE'); a.data.foreach_set('value', [i] * len(o.data.polygons))
def nails(pts, axis): [cyl(0.005, 0.004, p, NAIL(), axis, 8, 0.0008) for p in pts]

# ---- the crate: 0.66 × 0.46 × 0.46 m, sawn deal, nailed to four posts
w, h, d, t = 0.66, 0.46, 0.46, 0.016
def slat_x(y, z, s, a=0.0, hh=0.135):
    box(w, hh, t, (0, y, z), W('x'), 0.0025, R(0, 0, a)); nails([(sx * (w / 2 - 0.03), y + e * hh * 0.28, z + s * (t / 2 + 0.001)) for sx in (1, -1) for e in (1, -1)], 'z')
def slat_z(y, x, s, a=0.0, hh=0.135):
    box(t, hh, d - 0.004, (x, y, 0), W('z'), 0.0025, R(a, 0, 0)); nails([(x + s * (t / 2 + 0.001), y + e * hh * 0.28, sz * (d / 2 - 0.05)) for sz in (1, -1) for e in (1, -1)], 'x')
Y = [0.082, 0.232, 0.382]
for s, n in ((1, 'f'), (-1, 'b')):
    zz = s * (d / 2 + t / 2)
    piece(f'crate.{n}1', lambda: (slat_x(Y[0], zz, s, 0.3), [box(0.03, h - 0.02, 0.03, (sx * (w / 2 - 0.034), h / 2, s * (d / 2 - 0.018)), W('y'), 0.002) for sx in ((1,) if s > 0 else (-1,))]))
    piece(f'crate.{n}2', lambda: slat_x(Y[1], zz, s, -0.4)); piece(f'crate.{n}3', lambda: (slat_x(Y[2], zz, s, 0.2), [box(0.03, h - 0.02, 0.03, (sx * (w / 2 - 0.034), h / 2, s * (d / 2 - 0.018)), W('y'), 0.002) for sx in ((-1,) if s > 0 else (1,))]))
for s, n in ((1, 'l'), (-1, 'r')):
    xx = s * (w / 2 - t / 2); piece(f'crate.{n}1', lambda: slat_z(Y[0], xx, s, 0.3)); piece(f'crate.{n}2', lambda: (slat_z(Y[1], xx, s, -0.3), slat_z(Y[2], xx, s, 0.4)))
piece('crate.t1', lambda: (box(w, t, 0.15, (0, h + t / 2 - 0.008, -0.158), W('x'), 0.0025), nails([(sx * (w / 2 - 0.03), h + t - 0.007, -0.158 + e * 0.04) for sx in (1, -1) for e in (1, -1)], 'y')))
piece('crate.t2', lambda: (box(w, t, 0.15, (0.004, h + t / 2 - 0.008, 0.0), W('x'), 0.0025, R(0, 0.5, 0)), nails([(sx * (w / 2 - 0.03), h + t - 0.007, e * 0.04) for sx in (1, -1) for e in (1, -1)], 'y')))
piece('crate.t3', lambda: (box(w, t, 0.148, (-0.003, h + t / 2 - 0.008, 0.158), W('x'), 0.0025, R(0, -0.4, 0)), nails([(sx * (w / 2 - 0.03), h + t - 0.007, 0.158 + e * 0.04) for sx in (1, -1) for e in (1, -1)], 'y')))
piece('crate.floor', lambda: box(w - 0.04, t, d - 0.01, (0, 0.012, 0), W('x', 1), 0.002))
X0 += 1.6
# ---- the ash can: corrugated zinc, two handles, a lid with a loop
def can():
    r = 0.205; n = 36; bm = bmesh.new(); prof = [(0, 0.012), (0.9, 0.012), (0.93, 0.0), (0.985, 0.0), (0.99, 0.02), (0.965, 0.03)] + [(1.0 + 0.11 * k / 12, 0.035 + 0.5 * k / 12) for k in range(13)] + [(1.14, 0.545), (1.165, 0.556), (1.165, 0.572), (1.14, 0.58), (1.11, 0.575), (1.09, 0.5), (1.0, 0.05), (0, 0.045)]
    N = n * 2; rings = []
    for i, (k, y) in enumerate(prof):
        rib = 0.0055 if 6 < i < 18 else 0.0; rings.append([bm.verts.new(V((r * k + (rib if a % 2 else -rib)) * math.cos(2 * math.pi * a / N), y, (r * k + (rib if a % 2 else -rib)) * math.sin(2 * math.pi * a / N))) for a in range(N)])
    for a, c in zip(rings, rings[1:]):
        for i in range(N): bm.faces.new((a[i], a[(i + 1) % N], c[(i + 1) % N], c[i]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); add(bm, ZINC(), smooth=50)
    for s in (1, -1): tube([(s * 0.222, 0.43, -0.055), (s * 0.262, 0.425, -0.05), (s * 0.275, 0.4, 0), (s * 0.262, 0.425, 0.05), (s * 0.222, 0.43, 0.055)], 0.006, ZINC(), 8); [box(0.008, 0.045, 0.03, (s * 0.223, 0.43, e * 0.06), ZINC(), 0.002) for e in (1, -1)]
piece('bin.body', can)
def lid():
    lathe([(0.246, 0.548), (0.25, 0.55), (0.25, 0.588), (0.243, 0.592), (0.22, 0.594), (0.21, 0.602), (0.13, 0.622), (0.12, 0.632), (0.05, 0.64), (0, 0.641)], (0, 0, 0), ZINC(), n=56); tube([(-0.055, 0.637, 0), (-0.05, 0.665, 0), (0, 0.677, 0), (0.05, 0.665, 0), (0.055, 0.637, 0)], 0.0055, ZINC(), 8); [cyl(0.012, 0.004, (s * 0.055, 0.64, 0), ZINC(), n=12) for s in (1, -1)]
piece('bin.lid', lid); X0 += 1.4
# ---- the oil drum
def drum():
    r = 0.286; lathe([(0, 0.016), (r - 0.02, 0.016), (r - 0.012, 0.0), (r + 0.004, 0.0), (r + 0.006, 0.008), (r, 0.018), (r, 0.27), (r + 0.006, 0.278), (r + 0.011, 0.288), (r + 0.006, 0.298), (r, 0.306)], (0, 0, 0), DRUM(), n=56); lathe([(r - 0.002, 0.305), (r, 0.306), (r, 0.572), (r - 0.002, 0.573)], (0, 0, 0), DRUMB(), n=56)
    lathe([(r, 0.572), (r + 0.006, 0.58), (r + 0.011, 0.59), (r + 0.006, 0.6), (r, 0.608), (r, 0.862), (r + 0.006, 0.872), (r + 0.004, 0.88), (r - 0.012, 0.88), (r - 0.02, 0.864), (0, 0.862)], (0, 0, 0), DRUM(), n=56)
    cyl(0.032, 0.012, (0.18, 0.868, 0.05), ZINC(), n=20); [box(0.016, 0.008, 0.044, (0.18, 0.877, 0.05), ZINC(), 0.002, R(0, k, 0)) for k in (0, 90)]; cyl(0.016, 0.012, (-0.2, 0.868, -0.03), ZINC(), n=16)
piece('drum.body', drum); X0 += 1.6
# ---- the hydrant: a flange that stays in the pavement, and the barrel that is sheared off it
piece('hydrant.base', lambda: (lathe([(0, 0), (0.14, 0), (0.145, 0.006), (0.145, 0.026), (0.138, 0.032), (0.09, 0.034), (0.086, 0.06), (0, 0.06)], (0, 0, 0), RED(), n=40), [bolt((0.12 * math.cos(a), 0.031, 0.12 * math.sin(a)), NAIL(), 0.011, 0.012) for a in [k * math.pi / 4 for k in range(8)]]))
def hyd():
    lathe([(0.0, 0.034), (0.138, 0.034), (0.143, 0.04), (0.143, 0.058), (0.136, 0.064), (0.098, 0.07), (0.09, 0.09), (0.088, 0.42), (0.094, 0.44), (0.112, 0.446), (0.116, 0.452), (0.116, 0.474), (0.11, 0.48), (0.103, 0.486), (0.104, 0.53), (0.095, 0.58), (0.07, 0.622), (0.036, 0.645), (0.034, 0.66), (0.03, 0.664), (0, 0.664)], (0, 0, 0), RED(), n=44)
    cyl(0.017, 0.045, (0, 0.682, 0), BRASS(), n=5, b=0.002); [bolt((0.105 * math.cos(a), 0.478, 0.105 * math.sin(a)), NAIL(), 0.008, 0.01) for a in [k * math.pi / 4 + 0.2 for k in range(8)]]
    for ax, off in ((1, 0), (-1, 0)): lathe([(0.05, 0.07), (0.052, 0.1), (0.062, 0.104), (0.062, 0.118), (0.052, 0.122), (0.056, 0.126), (0.056, 0.152), (0.05, 0.158), (0.018, 0.16), (0.016, 0.178), (0, 0.18)], (0, 0.36, 0), RED(), 'y', 28, rot=R(0, 0, -90 * ax))
    lathe([(0.066, 0.07), (0.068, 0.1), (0.08, 0.104), (0.08, 0.12), (0.07, 0.124), (0.074, 0.13), (0.074, 0.158), (0.066, 0.166), (0.02, 0.168), (0.018, 0.188), (0, 0.19)], (0, 0.35, 0), RED(), 'y', 32, rot=R(90, 0, 0)); tube([(0.058, 0.4, 0.09), (0.075, 0.44, 0.12), (0.06, 0.41, 0.15)], 0.004, NAIL(), 6)
piece('hydrant.body', hyd); X0 += 2.0
# ---- the bench: two cast ends, six slats
def end(s):
    x = s * 0.62; I = IRON(); tube([(x, 0.0, 0.2), (x, 0.09, 0.185), (x, 0.2, 0.2), (x, 0.33, 0.215), (x, 0.41, 0.19), (x, 0.425, 0.08), (x, 0.405, -0.08), (x, 0.43, -0.17), (x, 0.55, -0.215), (x, 0.72, -0.25), (x, 0.84, -0.285)], 0.018, I, 10, 7, 1.35); tube([(x, 0.0, -0.25), (x, 0.1, -0.2), (x, 0.25, -0.155), (x, 0.41, -0.12)], 0.017, I, 10, 7, 1.3)
    tube([(x, 0.21, 0.19), (x, 0.27, 0.08), (x, 0.22, -0.02), (x, 0.17, 0.05), (x, 0.22, 0.09)], 0.009, I, 8); tube([(x, 0.24, -0.15), (x, 0.3, -0.05), (x, 0.36, 0.03), (x, 0.4, 0.1)], 0.01, I, 8); tube([(x, 0.6, -0.225), (x, 0.655, -0.08), (x, 0.665, 0.08), (x, 0.63, 0.19), (x, 0.57, 0.2), (x, 0.565, 0.15)], 0.014, I, 10, 6, 1.4); tube([(x, 0.42, 0.13), (x, 0.52, 0.15), (x, 0.64, 0.12)], 0.011, I, 8)
    [cyl(0.032, 0.014, (x, 0.007, z), I, n=16) for z in (0.2, -0.25)]
piece('bench.l', lambda: end(1)); piece('bench.r', lambda: end(-1))
for k, (y, z, a) in enumerate([(0.45, 0.165, 2), (0.445, 0.055, -2), (0.437, -0.055, -4), (0.555, -0.193, 74), (0.675, -0.218, 78), (0.79, -0.249, 76)]):
    piece(f'bench.s{k}', lambda: (box(1.42, 0.027, 0.092, (0, y, z), wood(f'benchwood{k % 2}', [(0.13, 0.05, 0.022), (0.105, 0.042, 0.02)][k % 2], 'x'), 0.006, R(a, 0, 0), 2), [bolt(tuple(V2) , IRON(), 0.0065, 0.005, rot=R(a, 0, 0)) for V2 in [(sx * 0.62, y + 0.0135 * math.cos(math.radians(a)), z + 0.0135 * math.sin(math.radians(a))) for sx in (1, -1)]]))

# ---------------------------------------------------------------- one set of maps
t0 = time.time(); bpy.ops.object.select_all(action='DESELECT')
for o in kit.PARTS: o.select_set(True)
bpy.context.view_layer.objects.active = kit.PARTS[0]; bpy.ops.object.join(); ob = bpy.context.object; me = ob.data; me.calc_loop_triangles(); print('TRIS', len(me.loop_triangles), 'pieces', len(PIECES))
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.2); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=0.002, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.view_settings.view_transform = 'Standard'; img = {}; sc.render.bake.margin = 6; sc.render.bake.use_clear = True
def bake(what, kind, samples, linear):
    im = bpy.data.images.new(f'props_{what}', SIZE, SIZE); im.colorspace_settings.name = 'Non-Color' if linear else 'sRGB'; img[what] = im; wire_for('bsdf' if what == 'normal' else what); sc.cycles.samples = samples
    for m in kit.MATS.values():
        n = m.node_tree.nodes.get('BAKE') or m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'BAKE'; n.image = im; m.node_tree.nodes.active = n
    bpy.ops.object.bake(type=kind); print('BAKED', what, round(time.time() - t0), 's')
bake('col', 'EMIT', 8, False); bake('orm', 'EMIT', 10, True); bake('normal', 'NORMAL', 8, True); wire_for('bsdf')
fin = bpy.data.materials.new('props'); fin.use_nodes = True; nt = fin.node_tree; bs = nt.nodes['Principled BSDF']; tx = {}
for k, im in img.items(): n = nt.nodes.new('ShaderNodeTexImage'); n.image = im; tx[k] = n
nt.links.new(tx['col'].outputs[0], bs.inputs['Base Color']); s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tx['orm'].outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], bs.inputs['Roughness']); nt.links.new(s.outputs[2], bs.inputs['Metallic']); nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tx['normal'].outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], bs.inputs['Normal'])
grp = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); grp.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat'); g = nt.nodes.new('ShaderNodeGroup'); g.node_tree = grp; nt.links.new(s.outputs[0], g.inputs[0])
me.materials.clear(); me.materials.append(fin); [setattr(p, 'material_index', 0) for p in me.polygons]
# apart again, each piece about the foot of the thing it belongs to
ids = [a.value for a in me.attributes['piece'].data]; outs = []
for i, (name, x0) in enumerate(PIECES):
    o = ob.copy(); o.data = me.copy(); bpy.context.collection.objects.link(o); o.name = name; o.data.name = name; bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if ids[f.index] != i], context='FACES'); bm.to_mesh(o.data); bm.free(); o.data.attributes.remove(o.data.attributes['piece'])
    for v in o.data.vertices: v.co.x -= x0
    outs.append(o)
if PREVIEW:
    sc.render.resolution_x, sc.render.resolution_y = 1200, 420; sc.cycles.samples = 24; sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'AgX'; w = bpy.data.worlds.new('w'); w.use_nodes = True; sc.world = w; w.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.66, 0.75, 1)
    for o in outs: o.hide_render = True
    fl = bpy.data.meshes.new('f'); fl.from_pydata([(-9, -9, 0), (18, -9, 0), (18, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)]); fo = bpy.data.objects.new('f', fl); sc.collection.objects.link(fo); fm = bpy.data.materials.new('f'); fm.use_nodes = True; fm.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (0.2, 0.19, 0.18, 1); fl.materials.append(fm)
    l = bpy.data.lights.new('l', 'SUN'); l.energy = 3.5; l.angle = 0.03; o = bpy.data.objects.new('l', l); sc.collection.objects.link(o); o.rotation_euler = (0.8, 0.3, 0.6); c = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', c); sc.collection.objects.link(cam); sc.camera = cam; c.lens = 42; cam.location = (3.3, -8.4, 2.3); cam.rotation_euler = (Vector((3.3, 0, 0.33)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = os.path.join(HERE, 'renders', 'props.png'); bpy.ops.render.render(write_still=True)
bpy.ops.object.select_all(action='DESELECT'); ob.hide_set(True); [o.select_set(True) for o in outs]
out = os.path.join(HERE, '..', '..', 'assets', 'props', 'street.glb'); bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='JPEG', export_image_quality=88, export_tangents=False, export_yup=True); print('WROTE', out, os.path.getsize(out) // 1024, 'KB', round(time.time() - t0), 's')
