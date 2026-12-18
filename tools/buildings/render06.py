# usage: blender -b --factory-startup --python-exit-code 1 --python render05.py
# Building 06 renders. env: SHOTS=photo,front,...  SCALE=0.5  SAMPLES=32  TAG=v1  SAVE=1 (write .blend)
import bpy, sys, os, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
for m in ('geo', 'ornament', 'materials', 'materials02', 'materials06', 'parts', 'building', 'building02', 'building06', 'neighbours'):
    sys.modules.pop(m, None)
import materials02 as M2, materials06 as M6, building06
import materials as M1
from geo import MB, sweep, Frame, lathe
import parts as P
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'out06')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

L = M6.library()
mbs, top = building06.build()
col = bpy.data.collections.new('Building06')
sc.collection.children.link(col)
stats = {}
# the bulbs and lamp glass apart: they cast no shadow (the lights sit inside them); the glass lets the daylight into the shops
lampm = MB('S6_bulbs')
for k in ('props', 'glass'):
    mb = mbs[k]
    keep = MB(mb.name)
    for f, m in zip(mb.f, mb.fm):
        (lampm if mb.mats[m] == 'lampglass' else keep).add([mb.v[i] for i in f], [tuple(range(len(f)))], mb.mats[m])
    mbs[k] = keep
mbs['bulbs'] = lampm
for k, mb in mbs.items():
    if not mb.v:
        continue
    ob = mb.build(L, smooth=True, angle=32, collection=col)
    if k in ('bulbs', 'glass'):
        ob.visible_shadow = False
    stats[k] = len(mb.f)
print('BUILD', round(time.time() - T0, 1), 's', 'faces', sum(stats.values()), stats)

# ---------------------------------------------------------------- street
X0, X1 = 0.0, building06.L
EXT = 40
SW = 2.8
g = MB('street')
import random as _rs
rs = _rs.Random(4)
SW = 1.1
side = [(X0 - EXT, 0.0), (X1 + EXT, 0.0), (X1 + EXT, -SW), (X0 - EXT, -SW)]
g.add([(x, y, 0.0) for x, y in side], [(0, 1, 2, 3)], 'sett')
sweep(g, [(X0 - EXT, -SW), (X1 + EXT, -SW)], [(0.02, 0.0), (0.0, -0.01), (0.0, -0.12), (-0.04, -0.12)], 'sett', z0=0.0)
g.add([(x, y, -0.135) for x, y in [(-3000, -3000), (3000, -3000), (3000, 3000), (-3000, 3000)]], [(0, 1, 2, 3)], 'joint')
y = -SW - 0.02
row = 0
while y > -14:
    hgt = rs.uniform(0.13, 0.17)
    x = X0 - 14 + (0.09 if row % 2 else 0.0)
    while x < X1 + 14:
        w = rs.uniform(0.15, 0.22)
        zz = -0.135 + rs.uniform(0.012, 0.03)
        Fs = Frame((x, y, 0), (1, 0, 0), (0, 1, 0))
        P.rblock(g, Frame((x, y, zz), (1, 0, 0), (0, 0, 1), (0, -1, 0)), 0.005, w - 0.005, 0.005, hgt - 0.005, 0.02, 0.012, 'sett')
        x += w
    y -= hgt
    row += 1
L['sett'] = M1.stone('sett', (0.42, 0.41, 0.4), scan='large_sandstone_blocks', scale=1.3, var=0.6, grime=0.8, bump=0.4, streak=0)
L['joint'] = M2.stucco('joint', (0.22, 0.21, 0.19), peel=0.0, brick=0.0, dirt=0.5, streak=0.0, mottle=0.6, rough=0.95)
g.build(L, collection=col)

# low-detail neighbours either side so the house sits in a street
import neighbours, random as _r
NL = dict(M2.library()); NL.update(L)
for k, c in (('n_a', (0.8, 0.55, 0.55)), ('n_b', (0.45, 0.58, 0.72))):
    NL[k] = M2.stucco(k, c, peel=0.5, brick=0.5, seed=7.0 + len(k))
NL['n_trim'] = M2.stucco('n_trim', (0.88, 0.87, 0.85), peel=0.2, brick=0.0)
NL['paint_g'] = L['shutter']
NL['door'] = L['wood']
NL['wood'] = L['wood']
NL['reveal'] = L['reveal']
NL['floor'] = L['i_tile_a']
NL['roof'] = L['plinth']
NL['tiles'] = L['plinth']
nbm = {k: MB('nb_' + k) for k in ('walls', 'stone', 'wood', 'glass', 'iron', 'interior')}
rr = _r.Random(3)
neighbours.neighbour(nbm, (X0, 0), (X0 - 12, 0), 12, 2, 'n_b', 'n_trim', rr, balcony='single')
neighbours.neighbour(nbm, (X1 + 10, 0), (X1, 0), 12, 2, 'n_a', 'n_trim', rr, balcony='long', bay=3.3)
for k, m in nbm.items():
    if m.v:
        m.build(NL, collection=col)



# ---------------------------------------------------------------- light (same rig as Building 01)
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

# the shops' own lamps (building06.LAMPS: the same spots the game bake shades from), warm tungsten, soft shadows
LAMPW = float(os.environ.get('LAMPW', '95'))
for (x, y, z, r, pw) in building06.LAMPS:
    ld = bpy.data.lights.new('shop', 'POINT'); ld.energy = LAMPW * pw; ld.color = (1.0, 0.7, 0.42)
    ld.shadow_soft_size = max(0.04, r)
    try:
        ld.use_shadow = True
        ld.shadow_jitter = True
    except Exception:
        pass
    lo = bpy.data.objects.new('shop', ld); lo.location = (x, y, z); sc.collection.objects.link(lo)
# a soft fill in each shop (the light bounced off the street through the openings and off the pale ceilings)
for (x, y, w, d) in ((3.75, 3.6, 6.4, 5.6), (12.0, 3.6, 8.6, 5.6)):
    ld = bpy.data.lights.new('fill', 'AREA'); ld.shape = 'RECTANGLE'; ld.size = w; ld.size_y = d
    ld.energy = float(os.environ.get('FILLW', '22')); ld.color = (1.0, 0.86, 0.7)
    try:
        ld.use_shadow = False
    except Exception:
        pass
    lo = bpy.data.objects.new('fill', ld); lo.location = (x, y, 4.2); sc.collection.objects.link(lo)
sc.render.engine = 'BLENDER_EEVEE'
ee = sc.eevee
try:
    ee.shadow_pool_size = '1024'
    ee.shadow_resolution_scale = 1.0
except Exception as e:
    print('shadow pool', e)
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
if os.environ.get('ENGINE') == 'CYCLES':          # the interior shots: path traced, real lamp shadows and bounce light
    sc.render.engine = 'CYCLES'
    cy = sc.cycles
    cy.samples = int(os.environ.get('SAMPLES', '160'))
    cy.use_denoising = True
    cy.max_bounces = 6
    cy.diffuse_bounces = 3
    cy.glossy_bounces = 2
    cy.transmission_bounces = 4
    cy.transparent_max_bounces = 8
    cy.light_sampling_threshold = 0.005
    try:
        cy.use_light_tree = True
    except Exception:
        pass
    dev = 'CPU'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for t in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
            try:
                prefs.compute_device_type = t
                prefs.get_devices()
                if any(d.type == t for d in prefs.devices):
                    for d in prefs.devices:
                        d.use = d.type == t
                    dev = t
                    break
            except Exception:
                continue
    except Exception as e:
        print('dev', e)
    cy.device = 'GPU' if dev != 'CPU' else 'CPU'
    print('CYCLES device', dev)

# ---------------------------------------------------------------- cameras
SHOTS = {
    'photo': dict(loc=(-1.6, -5.2, 1.55), tgt=(9.5, 0.0, 5.2), lens=17, res=(1200, 1600)),
    'front': dict(loc=(8.4, -30.0, 5.0), tgt=(8.4, 0.0, 5.0), lens=35, res=(1600, 1067)),
    'street': dict(loc=(20.5, -7.5, 1.7), tgt=(7.0, 0.0, 4.5), lens=20, res=(1600, 1067)),
    'shopA': dict(loc=(5.0, -2.6, 1.6), tgt=(5.3, 4.0, 1.45), lens=22, res=(1600, 1067)),
    'shopB': dict(loc=(12.6, -2.2, 1.6), tgt=(11.2, 4.0, 1.5), lens=20, res=(1600, 1067)),
    'arches': dict(loc=(3.5, -5.5, 2.6), tgt=(8.5, 0.0, 3.4), lens=26, res=(1600, 1067)),
    'upper': dict(loc=(5.5, -4.8, 5.4), tgt=(9.0, 0.0, 6.6), lens=26, res=(1600, 1067)),
    'wall': dict(loc=(11.4, -2.3, 6.4), tgt=(12.6, 0.0, 6.9), lens=30, res=(1600, 1067)),
    'inA': dict(loc=(1.3, 0.85, 1.65), tgt=(4.6, 6.0, 1.6), lens=16, res=(1600, 1067)),
    'inB': dict(loc=(16.15, 2.75, 1.65), tgt=(10.2, 4.6, 1.35), lens=16, res=(1600, 1067)),
    'aerial': dict(loc=(34.0, -24.0, 20.0), tgt=(8.4, 6.0, 4.0), lens=32, res=(1600, 1067)),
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
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f'building06_{tag}.blend'))
print('DONE', round(time.time() - T0, 1))
