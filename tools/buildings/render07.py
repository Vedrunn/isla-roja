# usage: blender -b --factory-startup --python-exit-code 1 --python render07.py
# env: SHOTS=front,street,...  SCALE=0.5  SAMPLES=32  TAG=v1  SAVE=1 (write .blend)
import bpy, sys, os, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
for m in ('geo', 'ornament', 'materials', 'materials02', 'materials07', 'parts', 'building', 'building02', 'building05', 'building07'):
    sys.modules.pop(m, None)
import materials07 as M7, building07
from geo import MB, sweep, Frame, lathe
import parts as P
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'renders')   # not part of the game
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

LIB = M7.library()
houses, extra = building07.build()
col = bpy.data.collections.new('Building07')
sc.collection.children.link(col)
nf = 0
for h, mbs, top in houses:
    for k, mb in mbs.items():
        if mb.v:
            mb.name = f'{h}_{k}'
            mb.build(LIB[h], smooth=True, angle=32, collection=col)
            nf += len(mb.f)
extra.build(LIB['A'], collection=col)
print('BUILD', round(time.time() - T0, 1), 's', 'faces', nf)

# ---------------------------------------------------------------- street: pavement, kerb, road, with the plain neighbours' end walls
from materials import simple
SL = dict(LIB['A'])
SL['tiles'] = simple('tiles', (0.50, 0.48, 0.45), rough=0.8)
SL['curb'] = simple('curb', (0.55, 0.53, 0.5), rough=0.8)
SL['asphalt'] = simple('asphalt', (0.07, 0.07, 0.075), rough=0.85)
X0, X1 = 0.0, building07.LEN
EXT = 40
SW = 2.8
g = MB('street')
g.add([(x, y, 0.0) for x, y in [(X0 - EXT, 0.0), (X1 + EXT, 0.0), (X1 + EXT, -SW), (X0 - EXT, -SW)]], [(0, 1, 2, 3)], 'tiles')
sweep(g, [(X0 - EXT, -SW), (X1 + EXT, -SW)], [(0.02, 0.0), (0.0, -0.01), (0.0, -0.16), (-0.04, -0.16)], 'curb', z0=0.0)
g.add([(x, y, -0.16) for x, y in [(-3000, -3000), (3000, -3000), (3000, 3000), (-3000, 3000)]], [(0, 1, 2, 3)], 'asphalt')
g.build(SL, collection=col)

# ---------------------------------------------------------------- light (same rig as Building 01)
try:
    sc.display_settings.display_device = 'sRGB'
except Exception as e:
    print('display', e)
for vt in (os.environ.get('VT', 'Standard'), 'AgX', 'Standard'):
    try:
        sc.view_settings.view_transform = vt
        break
    except Exception:
        continue
for lk in (() if os.environ.get('VT', 'Standard') == 'Standard' else ('AgX - Medium High Contrast', 'Medium High Contrast')):
    try:
        sc.view_settings.look = lk
        break
    except Exception:
        pass
sc.view_settings.exposure = float(os.environ.get('EXPOSURE', '-0.7'))
SUN_EL = math.radians(float(os.environ.get('SUN_EL', '42')))
SUN_AZ = math.radians(float(os.environ.get('SUN_AZ', '-58')))
w = bpy.data.worlds.new('sky')
sc.world = w
w.use_nodes = True
nt = w.node_tree
nt.nodes.clear()
sky = nt.nodes.new('ShaderNodeTexSky')
sky.sky_type = 'MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in [e.identifier for e in sky.bl_rna.properties['sky_type'].enum_items] else 'HOSEK_WILKIE'
try:
    sky.sun_disc = False
    sky.sun_elevation = SUN_EL
    sky.sun_rotation = SUN_AZ + math.pi / 2
    sky.altitude = 0
    sky.air_density = 1.0
    sky.aerosol_density = 1.2
except Exception as e:
    print('sky', e)
bg = nt.nodes.new('ShaderNodeBackground')
bg.inputs['Strength'].default_value = float(os.environ.get('SKY', '0.035'))
out = nt.nodes.new('ShaderNodeOutputWorld')
nt.links.new(sky.outputs[0], bg.inputs[0])
bg2 = nt.nodes.new('ShaderNodeBackground')
bg2.inputs['Strength'].default_value = float(os.environ.get('SKYCAM', '0.11'))
nt.links.new(sky.outputs[0], bg2.inputs[0])
lpn = nt.nodes.new('ShaderNodeLightPath')
mx = nt.nodes.new('ShaderNodeMixShader')
nt.links.new(lpn.outputs['Is Camera Ray'], mx.inputs[0])
nt.links.new(bg.outputs[0], mx.inputs[1])
nt.links.new(bg2.outputs[0], mx.inputs[2])
tcw = nt.nodes.new('ShaderNodeTexCoord')
sxyz = nt.nodes.new('ShaderNodeSeparateXYZ')
nt.links.new(tcw.outputs['Generated'], sxyz.inputs[0])
mr = nt.nodes.new('ShaderNodeMapRange')
mr.inputs['From Min'].default_value = -0.02
mr.inputs['From Max'].default_value = 0.06
nt.links.new(sxyz.outputs[2], mr.inputs['Value'])
hz = nt.nodes.new('ShaderNodeBackground')
hz.inputs['Color'].default_value = (0.62, 0.68, 0.78, 1)
hz.inputs['Strength'].default_value = float(os.environ.get('HAZE', '0.9'))
mx2 = nt.nodes.new('ShaderNodeMixShader')
nt.links.new(mr.outputs[0], mx2.inputs[0])
nt.links.new(hz.outputs[0], mx2.inputs[1])
nt.links.new(mx.outputs[0], mx2.inputs[2])
nt.links.new(mx2.outputs[0], out.inputs[0])

sun = bpy.data.lights.new('sun', 'SUN')
sun.energy = float(os.environ.get('SUN', '26'))
sun.angle = math.radians(0.6)
sun.color = (1.0, 0.93, 0.82)
so = bpy.data.objects.new('sun', sun)
sc.collection.objects.link(so)
d = Vector((math.cos(SUN_AZ) * math.cos(SUN_EL), math.sin(SUN_AZ) * math.cos(SUN_EL), math.sin(SUN_EL)))
so.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()

sc.render.engine = 'BLENDER_EEVEE'
ee = sc.eevee
ee.taa_render_samples = int(os.environ.get('SAMPLES', '48'))
ee.use_raytracing = True
try:
    ee.ray_tracing_method = 'SCREEN'
    ee.ray_tracing_options.resolution_scale = '1'
    ee.ray_tracing_options.use_denoise = True
except Exception as e:
    print('rt', e)
ee.use_shadows = True
ee.shadow_ray_count = 2
ee.shadow_step_count = 8
try:
    ee.use_fast_gi = True
    ee.fast_gi_method = 'GLOBAL_ILLUMINATION'
    ee.fast_gi_distance = 2.0
except Exception as e:
    print('gi', e)
sc.render.film_transparent = False

# ---------------------------------------------------------------- cameras
SHOTS = {
    'front': dict(loc=(14.7, -36.0, 6.5), tgt=(14.7, 0.0, 5.0), lens=30, res=(1600, 1067)),
    'street': dict(loc=(-9.0, -7.5, 1.7), tgt=(15.0, 0.0, 4.6), lens=21, res=(1600, 1067)),
    'street2': dict(loc=(38.0, -8.0, 1.7), tgt=(14.0, 0.0, 4.6), lens=21, res=(1600, 1067)),
    'close': dict(loc=(9.5, -9.0, 1.7), tgt=(14.0, 0.0, 4.0), lens=28, res=(1600, 1067)),
    'close2': dict(loc=(4.0, -8.5, 1.7), tgt=(7.5, 0.0, 4.2), lens=28, res=(1600, 1067)),
    'aerial': dict(loc=(44.0, -30.0, 22.0), tgt=(14.7, 4.0, 5.0), lens=32, res=(1600, 1067)),
    'back': dict(loc=(36.0, 30.0, 12.0), tgt=(14.7, 10.0, 6.0), lens=28, res=(1600, 1067)),
    'roof': dict(loc=(-6.0, 22.0, 17.0), tgt=(15.0, 6.0, 8.0), lens=30, res=(1600, 1067)),
}
want = os.environ.get('SHOTS', 'front,street').split(',')
scale = float(os.environ.get('SCALE', '0.5'))
tag = os.environ.get('TAG', 'v1')
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.clip_start = 0.1
cam.data.clip_end = 600
for name in want:
    s = SHOTS[name]
    cam.location = s['loc']
    dv = Vector(s['tgt']) - Vector(s['loc'])
    cam.rotation_euler = dv.to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = s['lens']
    cam.data.sensor_width = 36
    sc.render.resolution_x = int(s['res'][0] * scale)
    sc.render.resolution_y = int(s['res'][1] * scale)
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 92
    sc.render.filepath = os.path.join(OUT, f'{tag}-{name}.jpg')
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print('RENDERED', name, round(time.time() - t, 1), 's')
if os.environ.get('SAVE'):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f'building07_{tag}.blend'))
print('DONE', round(time.time() - T0, 1))
