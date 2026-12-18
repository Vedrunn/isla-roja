# usage: blender -b --factory-startup --python-exit-code 1 --python render_quinta.py
# Preview renders of La Quinta (EEVEE). env: SHOTS=photo,front,aerial,yard,back  SCALE=0.5  SAMPLES=32
#   LEVEL=near|mid|far (which detail level to show; default near)  SAVE=1 (write quinta.blend next to the renders)
import bpy, sys, os, math, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
for m in ('quinta', 'mats_quinta'):
    sys.modules.pop(m, None)
import quinta as Q
import mats_quinta as M
from mathutils import Vector

OUT = os.path.join(HERE, 'renders')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

L = M.library()
K = Q.build()
LEVEL = os.environ.get('LEVEL', 'near')
use = {'near': ('core', 'near', 'fine', 'chain'), 'mid': ('core', 'near', 'chain'), 'far': ('core', 'far')}[LEVEL]
col = bpy.data.collections.new('Quinta')
sc.collection.children.link(col)
stats = {}
for k, mb in K.all().items():
    if k not in use or not mb.v:
        continue
    missing = [m for m in mb.mats if m not in L]
    for m in missing:
        print('MISSING MATERIAL', m)
        L[m] = M.simple(m, (1, 0, 1))
    ob = mb.build(L, smooth=True, angle=35, collection=col)
    stats[k] = len(mb.f)
print('BUILD', round(time.time() - T0, 1), 's', 'faces', sum(stats.values()), stats, flush=True)

# a street in front, the ground beyond the lot
g = Q.MB('street')
g.add([(-60, -26, -0.06), (60, -26, -0.06), (60, Q.LOT['y0'] - 3.4, -0.06), (-60, Q.LOT['y0'] - 3.4, -0.06)], [(0, 1, 2, 3)], 'asphalt')
g.add([(-60, Q.LOT['y0'] - 3.4, 0.1), (60, Q.LOT['y0'] - 3.4, 0.1), (60, Q.LOT['y0'], 0.1), (-60, Q.LOT['y0'], 0.1)], [(0, 1, 2, 3)], 'walk')
g.add([(-200, -200, -0.08), (200, -200, -0.08), (200, 200, -0.08), (-200, 200, -0.08)], [(0, 1, 2, 3)], 'field')
L['asphalt'] = M.concrete('asphalt', (0.06, 0.06, 0.06), stain=0.2, seed=30)
L['walk'] = M.concrete('walk', (0.3, 0.29, 0.27), stain=0.3, seed=31)
L['field'] = M.dirt('field', seed=5.0)
g.build(L, collection=col)

# light: a high tropical sun and a pale sky
world = bpy.data.worlds.new('W')
sc.world = world
world.use_nodes = True
bg = world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (0.42, 0.55, 0.75, 1)
bg.inputs['Strength'].default_value = 0.85
sun = bpy.data.lights.new('sun', 'SUN')
sun.energy = 3.2
sun.angle = math.radians(1.5)
so = bpy.data.objects.new('sun', sun)
so.rotation_euler = (math.radians(38), math.radians(-12), math.radians(-35))
sc.collection.objects.link(so)

sc.render.engine = 'BLENDER_EEVEE'
ee = sc.eevee
for k, v in (('taa_render_samples', int(os.environ.get('SAMPLES', 32))), ('use_raytracing', True), ('use_shadows', True),
             ('shadow_ray_count', 2), ('use_gtao', True)):
    try:
        setattr(ee, k, v)
    except Exception:
        pass
sc.view_settings.view_transform = 'AgX'
try:
    sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass
s = float(os.environ.get('SCALE', 0.5))
sc.render.resolution_x, sc.render.resolution_y = int(1920 * s), int(1080 * s)
sc.render.image_settings.file_format = 'JPEG'
sc.render.image_settings.quality = 90

SHOTS = {
    'photo': ((15.0, -24.0, 1.7), (-1.0, 0.0, 5.2), 30),      # like the user's photo: from the street, a little right of the middle
    'front': ((0.0, -34.0, 6.0), (0.0, 0.0, 5.0), 40),
    'aerial': ((-30.0, -40.0, 32.0), (0.0, 2.0, 2.0), 38),
    'yard': ((6.5, -11.0, 1.6), (-4.0, -3.0, 2.6), 22),
    'back': ((-14.0, 30.0, 9.0), (0.0, 8.0, 3.0), 38),
    'portico': ((1.5, -9.0, 2.2), (-1.0, -1.0, 5.2), 22),
}
want = os.environ.get('SHOTS', 'photo,front,aerial,yard').split(',')
camd = bpy.data.cameras.new('cam')
cam = bpy.data.objects.new('cam', camd)
sc.collection.objects.link(cam)
sc.camera = cam
for name in want:
    loc, tgt, lens = SHOTS[name]
    cam.location = loc
    d = Vector(tgt) - Vector(loc)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    camd.lens = lens * 1.0 if lens > 30 else lens
    camd.sensor_width = 36
    sc.render.filepath = os.path.join(OUT, '%s_%s.jpg' % (name, LEVEL))
    bpy.ops.render.render(write_still=True)
    print('RENDER', name, round(time.time() - T0, 1), 's', flush=True)
if os.environ.get('SAVE'):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'quinta.blend'))
