# usage: blender -b --factory-startup --python-exit-code 1 --python render03.py
# env: SHOTS=front,photo,...  SCALE=0.5  SAMPLES=32  TAG=v1  SAVE=1 (write .blend)
import bpy, sys, os, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
for m in ('geo', 'ornament', 'materials', 'materials02', 'materials04', 'parts', 'building', 'building02', 'building04', 'neighbours'):
    sys.modules.pop(m, None)
import materials02 as M2, materials04 as M4, building04
from geo import MB, sweep, Frame, lathe
import parts as P
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'renders')   # not part of the game
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

L = M4.library()
houses, extra = building04.build()
col = bpy.data.collections.new('building04')
sc.collection.children.link(col)
stats = {}
for h, mbs, top in houses:
    lib = dict(L)
    lib.update({k: L[v] for k, v in M4.remap(h).items()})
    hc = bpy.data.collections.new('House' + h)
    col.children.link(hc)
    for k, mb in mbs.items():
        if not mb.v:
            continue
        mb.build(lib, smooth=True, angle=32, collection=hc)
        stats[h + '_' + k] = len(mb.f)
extra.build(L, collection=col)
stats['extra'] = len(extra.f)
print('BUILD', round(time.time() - T0, 1), 's', 'faces', sum(stats.values()), stats)

# ---------------------------------------------------------------- street
X0, X1 = building04.ROW[0][1], building04.ROW[-1][2]
EXT = 40
SW = 3.2
g = MB('street')
side = [(X0 - EXT, 0.0), (X1 + EXT, 0.0), (X1 + EXT, -SW), (X0 - EXT, -SW)]
g.add([(x, y, 0.0) for x, y in side], [(0, 1, 2, 3)], 'tiles')
sweep(g, [(X0 - EXT, -SW), (X1 + EXT, -SW)], [(0.02, 0.0), (0.0, -0.01), (0.0, -0.16), (-0.04, -0.16)], 'curb', z0=0.0)
road = [(-3000, -3000), (3000, -3000), (3000, 3000), (-3000, 3000)]
g.add([(x, y, -0.16) for x, y in road], [(0, 1, 2, 3)], 'asphalt')
g.build(L, collection=col)

# low-detail neighbours either side (pale house left, peach house right, as in the photo)
import neighbours, random as _r
L['n_a'] = M2.stucco('n_a', (0.74, 0.72, 0.66), peel=0.6, brick=0.5, seed=7.5)
L['n_b'] = M2.stucco('n_b', (0.86, 0.6, 0.36), peel=0.5, brick=0.4, seed=8.5)
L['n_trim'] = M2.stucco('n_trim', (0.88, 0.86, 0.82), peel=0.3, brick=0.0)
L['paint_g'] = L['A_wood']
L['door'] = L['B_door']
L['wood'] = L['C_wood']
L['reveal'] = L['C_reveal']
nbm = {k: MB('nb_' + k) for k in ('walls', 'stone', 'wood', 'glass', 'iron', 'interior')}
rr = _r.Random(5)
neighbours.neighbour(nbm, (X0, 0), (X0 - 12, 0), 12, 3, 'n_a', 'n_trim', rr, balcony='single')
neighbours.neighbour(nbm, (X1 + 12, 0), (X1, 0), 12, 2, 'n_b', 'n_trim', rr, balcony='long', bay=3.0)
for k, m in nbm.items():
    if m.v:
        m.build(L, collection=col)

# period cast-iron street lamps
lp = MB('lamps')
for (x, y) in ((-4.0, -2.75), (16.2, -2.75), (36.0, -2.75)):
    Fp = Frame((x, y, 0), (1, 0, 0), (0, 1, 0))
    lathe(lp, Fp, [(0, 0), (0.26, 0), (0.26, 0.12), (0.2, 0.2), (0.2, 0.32), (0.13, 0.42), (0.15, 0.6), (0.1, 0.75),
                   (0.075, 0.9), (0.085, 0.95), (0.065, 1.0), (0.065, 3.6), (0.09, 3.65), (0.09, 3.75), (0.05, 3.8), (0, 3.8)], 14, 'iron')
    for ang in (0, math.pi):
        dx, dy = math.cos(ang), math.sin(ang)
        arm = [(x + dx * 0.55 * t, y + dy * 0.55 * t, 3.7 + 0.35 * math.sin(math.pi * t * 0.9)) for t in [k / 10 for k in range(11)]]
        P.tube(lp, arm, 0.022, 'iron', 6)
        Fl = Frame((x + dx * 0.55, y + dy * 0.55, 0), (1, 0, 0), (0, 1, 0))
        lathe(lp, Fl, [(0, 3.55), (0.05, 3.55), (0.06, 3.62), (0.04, 3.66)], 10, 'iron')
        lathe(lp, Fl, [(0.04, 3.66), (0.14, 3.72), (0.19, 3.82), (0.2, 3.92), (0.17, 4.02), (0.09, 4.08), (0.0, 4.1)], 16, 'lampglass')
        lathe(lp, Fl, [(0.07, 4.07), (0.1, 4.1), (0.04, 4.16), (0.015, 4.25), (0, 4.27)], 10, 'iron')
    lathe(lp, Fp, [(0.05, 3.8), (0.2, 3.9), (0.25, 4.05), (0.24, 4.2), (0.18, 4.3), (0.08, 4.38), (0, 4.4)], 16, 'lampglass')
    lathe(lp, Fp, [(0.08, 4.36), (0.12, 4.4), (0.05, 4.48), (0.012, 4.62), (0, 4.65)], 10, 'iron')
lp.build(L, collection=col)

# ---------------------------------------------------------------- light (same rig as Buildings 01/02)
try:
    sc.display_settings.display_device = 'sRGB'
except Exception as e:
    print('display', e)
for vt in ('AgX', 'Filmic', 'Standard'):
    try:
        sc.view_settings.view_transform = vt
        break
    except Exception:
        continue
for lk in ('AgX - Medium High Contrast', 'Medium High Contrast'):
    try:
        sc.view_settings.look = lk
        break
    except Exception:
        pass
sc.view_settings.exposure = float(os.environ.get('EXPOSURE', '-1.0'))
SUN_EL = math.radians(float(os.environ.get('SUN_EL', '40')))
SUN_AZ = math.radians(float(os.environ.get('SUN_AZ', '-35')))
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
    sky.aerosol_density = 1.6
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

OVERCAST = os.environ.get('OVERCAST') == '1'     # soft hazy light like the user's photo
if OVERCAST:
    bg.inputs['Strength'].default_value = float(os.environ.get('SKY', '0.1'))
    bg2.inputs['Strength'].default_value = 0.075
    sky.aerosol_density = 4.0
sun = bpy.data.lights.new('sun', 'SUN')
sun.energy = float(os.environ.get('SUN', '7' if OVERCAST else '26'))
sun.angle = math.radians(18.0 if OVERCAST else 0.6)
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
    'front': dict(loc=(16.2, -42.0, 8.0), tgt=(16.2, 0.0, 9.2), lens=30),
    'photo': dict(loc=(15.0, -27.0, 1.7), tgt=(15.6, 0.0, 8.6), lens=24),
    'streetL': dict(loc=(-6.0, -9.5, 1.7), tgt=(14.0, 0.0, 7.5), lens=19),
    'streetR': dict(loc=(38.5, -9.5, 1.7), tgt=(18.0, 0.0, 7.5), lens=19),
    'portal': dict(loc=(10.6, -6.5, 1.7), tgt=(6.2, 1.8, 3.4), lens=22),
    'detA': dict(loc=(4.6, -9.5, 10.5), tgt=(4.2, 0.0, 11.2), lens=32),
    'detB': dict(loc=(13.4, -9.0, 9.0), tgt=(12.6, 0.0, 10.6), lens=28),
    'detC': dict(loc=(24.0, -10.0, 6.0), tgt=(24.6, 0.0, 7.8), lens=26),
    'top': dict(loc=(12.0, -16.0, 21.0), tgt=(18.0, 2.0, 13.5), lens=26),
    'back': dict(loc=(48.0, 36.0, 30.0), tgt=(16.0, 7.0, 11.0), lens=28),
}
want = os.environ.get('SHOTS', 'front,photo').split(',')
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
    sc.render.resolution_x = int(1600 * scale)
    sc.render.resolution_y = int(1067 * scale)
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 92
    sc.render.filepath = os.path.join(OUT, f'{tag}-{name}.jpg')
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print('RENDERED', name, round(time.time() - t, 1), 's')
if os.environ.get('SAVE'):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f'building04_{tag}.blend'))
print('DONE', round(time.time() - T0, 1))
