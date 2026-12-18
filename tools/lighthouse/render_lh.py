# Preview renders of the lighthouse (lighthouse.py) on a grassy headland: day and night, whole tower and the lantern up close.
# usage: blender -b --factory-startup --python-exit-code 1 --python render_lh.py     env: SHOTS=day,night,lantern  SCALE=0.5
import bpy, sys, os, math, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lighthouse as LH
from mathutils import Vector

OUT = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

COL = {   # name -> (base colour (linear), roughness, metallic, emission strength)
    'black': ((0.018, 0.018, 0.02), 0.55, 0.0, 0), 'white': ((0.62, 0.62, 0.6), 0.5, 0.0, 0), 'grey': ((0.33, 0.33, 0.32), 0.6, 0.0, 0),
    'grey_d': ((0.12, 0.12, 0.12), 0.6, 0.0, 0), 'door': ((0.16, 0.16, 0.16), 0.55, 0.0, 0), 'door_d': ((0.03, 0.03, 0.03), 0.6, 0.0, 0),
    'trim': ((0.4, 0.4, 0.39), 0.55, 0.0, 0), 'red': ((0.32, 0.045, 0.03), 0.45, 0.2, 0), 'red_d': ((0.2, 0.03, 0.02), 0.45, 0.3, 0),
    'stone': ((0.42, 0.4, 0.36), 0.9, 0.0, 0), 'stone_d': ((0.32, 0.31, 0.28), 0.9, 0.0, 0),
    'iron': ((0.02, 0.02, 0.022), 0.5, 0.6, 0), 'frame': ((0.03, 0.03, 0.03), 0.45, 0.6, 0), 'brass': ((0.35, 0.24, 0.08), 0.35, 1.0, 0), 'brass_d': ((0.12, 0.1, 0.05), 0.4, 1.0, 0), 'copper': ((0.12, 0.2, 0.15), 0.5, 0.6, 0),
    'window': ((0.02, 0.02, 0.025), 0.1, 0.0, 0), 'lantern_glass': ((0.8, 0.85, 0.85), 0.05, 0.0, 0),
    'lens': ((0.9, 0.85, 0.7), 0.1, 0.0, 0), 'lamp': ((1.0, 0.85, 0.55), 0.2, 0.0, 0),
}
NIGHT = os.environ.get('NIGHT', '0') == '1'


def mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    c, r, mt, e = COL[name]
    b.inputs['Base Color'].default_value = (*c, 1)
    b.inputs['Roughness'].default_value = r
    b.inputs['Metallic'].default_value = mt
    if name == 'lantern_glass':
        b.inputs['Transmission Weight'].default_value = 1.0
        b.inputs['Alpha'].default_value = 0.25
    if NIGHT and name in ('lens', 'lamp', 'window'):
        b.inputs['Emission Color'].default_value = (1.0, 0.75, 0.4, 1) if name != 'window' else (1.0, 0.6, 0.3, 1)
        b.inputs['Emission Strength'].default_value = {'lamp': 60, 'lens': 12, 'window': 3}[name]
    return m


LIB = {k: mat(k) for k in COL}
mbs = LH.build()
faces = 0
for k, mb in mbs.items():
    if mb.v:
        ob = mb.build(LIB, smooth=True, angle=32)
        faces += len(mb.f)
print('BUILD faces', faces, round(time.time() - T0, 1), 's')

# a grassy headland and the sea
bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -0.3))
g = bpy.context.object
gm = bpy.data.materials.new('grass'); gm.use_nodes = True
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.08, 0.1, 0.04, 1)
g.data.materials.append(gm)
bpy.ops.mesh.primitive_plane_add(size=4000, location=(0, 0, -25))
w = bpy.context.object
wm = bpy.data.materials.new('sea'); wm.use_nodes = True
wb = wm.node_tree.nodes['Principled BSDF']
wb.inputs['Base Color'].default_value = (0.01, 0.04, 0.06, 1); wb.inputs['Roughness'].default_value = 0.08
w.data.materials.append(wm)

world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
bg = world.node_tree.nodes['Background']
if NIGHT:
    bg.inputs[0].default_value = (0.004, 0.006, 0.014, 1); bg.inputs[1].default_value = 1.0
    sun = bpy.data.lights.new('moon', 'SUN'); sun.energy = 0.05; sun.color = (0.6, 0.7, 1.0)
else:
    bg.inputs[0].default_value = (0.35, 0.5, 0.8, 1); bg.inputs[1].default_value = 0.7
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 4.5; sun.angle = math.radians(1.0)
so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
so.rotation_euler = (math.radians(50), 0, math.radians(-35))
if NIGHT:   # the lamp's own light
    pl = bpy.data.lights.new('lamp', 'POINT'); pl.energy = 3000; pl.color = (1.0, 0.8, 0.5); pl.shadow_soft_size = 0.3
    po = bpy.data.objects.new('lamp', pl); po.location = (0, 0, LH.LENS); sc.collection.objects.link(po)

sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
sc.view_settings.view_transform = 'AgX'
sc.view_settings.exposure = 0.0 if not NIGHT else 0.6
sc.render.resolution_x, sc.render.resolution_y = 1000, 1500
sc.render.resolution_percentage = int(float(os.environ.get('SCALE', '1')) * 100)
sc.render.image_settings.file_format = 'JPEG'
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
SHOTS = {
    'tower': ((36, -72, 10), (0, 0, 30), 32),
    'lantern': ((9, -14, 55), (0, 0, 55.6), 40),
    'base': ((6, -14, 3.5), (0, 0, 3.0), 30),
}
for name in os.environ.get('SHOTS', 'tower,lantern').split(','):
    loc, tgt, lens = SHOTS[name]
    co.location = loc
    d = Vector(tgt) - Vector(loc)
    co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cam.lens = lens
    sc.render.filepath = os.path.join(OUT, f'{"night" if NIGHT else "day"}-{name}.jpg')
    bpy.ops.render.render(write_still=True)
    print('SHOT', sc.render.filepath, round(time.time() - T0, 1), 's')
