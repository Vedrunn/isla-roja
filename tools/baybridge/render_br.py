# Bay bridge renders: the bridge (bridge.py) on the game's own ground round it (terrain.bin, and grid.json near the bridge, which has
# the game's built-up approaches), the bay at the game's water level, a sunny Havana sky.
# usage: blender -b --factory-startup --python-exit-code 1 --python render_br.py     env: SHOTS=aerial,pier,...  SCALE=0.5  SAMPLES=48  TAG=v1  SAVE=1
import bpy, sys, os, math, time, json
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
for m in ('geo', 'materials', 'materials06', 'materials02', 'materials_br', 'bridge'):
    sys.modules.pop(m, None)
import materials_br as MBR
import bridge as BR
from mathutils import Vector

OUT = os.path.join(HERE, 'out')
REPO = os.path.join(HERE, '..', '..')
T0 = time.time()
sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
LIB = MBR.library()
col = bpy.data.collections.new('Bridge')
sc.collection.children.link(col)
mbs = BR.build()
stats = {}
for k, mb in mbs.items():
    if not mb.v:
        continue
    ob = mb.build(LIB, smooth=True, angle=32, collection=col)
    if k == 'glass':
        ob.visible_shadow = False
    stats[k] = len(mb.f)
print('BUILD', round(time.time() - T0, 1), 's faces', sum(stats.values()), stats)

# ---------------------------------------------------------------- the ground and the bay
D = BR.D
meta = json.load(open(os.path.join(REPO, 'newmap', 'data', 'terrain.json')))
cols, rows, S = meta['cols'], meta['rows'], meta['metresPerSample']
Hraw = np.fromfile(os.path.join(REPO, 'newmap', 'data', 'terrain.bin'), dtype=np.uint16).astype(np.float32) / 100 - 50
Hm = Hraw.reshape(rows, cols)
X0, Z0 = -((cols - 1) * S) / 2, -((rows - 1) * S) / 2
A, ux, uz = D['A'], D['ux'], D['uz']
STEP = float(os.environ.get('TSTEP', '3'))
ss = np.arange(-300, BR.L + 300 + 1e-6, STEP)
yy = np.arange(-520, 520 + 1e-6, STEP)
SS, YY = np.meshgrid(ss, yy, indexing='ij')
LL = -YY
gx = A[0] + ux * SS - uz * LL
gz = A[1] + uz * SS + ux * LL
fx = np.clip((gx - X0) / S, 0, cols - 1.001); fz = np.clip((gz - Z0) / S, 0, rows - 1.001)
i0 = np.floor(fx).astype(int); j0 = np.floor(fz).astype(int); tx = fx - i0; tz = fz - j0
h = (Hm[j0, i0] * (1 - tx) * (1 - tz) + Hm[j0, i0 + 1] * tx * (1 - tz) + Hm[j0 + 1, i0] * (1 - tx) * tz + Hm[j0 + 1, i0 + 1] * tx * tz)
G = np.array(D['g'], dtype=np.float32)
gi = (SS - D['s0']) / D['step']; gj = (LL - D['l0']) / D['step']
inside = (gi >= 0) & (gi <= G.shape[0] - 1.001) & (gj >= 0) & (gj <= G.shape[1] - 1.001)
gic = np.clip(gi, 0, G.shape[0] - 1.001); gjc = np.clip(gj, 0, G.shape[1] - 1.001)
a0 = np.floor(gic).astype(int); b0 = np.floor(gjc).astype(int); ta = gic - a0; tb = gjc - b0
hg = (G[a0, b0] * (1 - ta) * (1 - tb) + G[a0 + 1, b0] * ta * (1 - tb) + G[a0, b0 + 1] * (1 - ta) * tb + G[a0 + 1, b0 + 1] * ta * tb)
edge = np.minimum.reduce([gi, G.shape[0] - 1 - gi, gj, G.shape[1] - 1 - gj]) * D['step']
w = np.clip(edge / 12.0, 0, 1) * inside
h = h * (1 - w) + hg * w
ns, ny = SS.shape
verts = np.stack([SS, YY, h], -1).reshape(-1, 3)
idx = np.arange(ns * ny).reshape(ns, ny)
faces = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4)
me = bpy.data.meshes.new('ground')
me.from_pydata(verts.tolist(), [], faces.tolist())
me.materials.append(LIB['land'])
me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
gob = bpy.data.objects.new('ground', me)
sc.collection.objects.link(gob)
wm = bpy.data.meshes.new('bay')
R = 30000
wm.from_pydata([(-R, -R, D['water']), (R, -R, D['water']), (R, R, D['water']), (-R, R, D['water'])], [], [(0, 1, 2, 3)])
wm.materials.append(LIB['water'])
wob = bpy.data.objects.new('bay', wm)
sc.collection.objects.link(wob)
print('GROUND', round(time.time() - T0, 1), 's')

# ---------------------------------------------------------------- light (as the hero building renders)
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
SUN_EL = math.radians(float(os.environ.get('SUN_EL', '40')))
SUN_AZ = math.radians(float(os.environ.get('SUN_AZ', '62')))
wd = bpy.data.worlds.new('sky')
sc.world = wd
wd.use_nodes = True
nt = wd.node_tree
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
bg = nt.nodes.new('ShaderNodeBackground'); bg.inputs['Strength'].default_value = float(os.environ.get('SKY', '0.035'))
out = nt.nodes.new('ShaderNodeOutputWorld')
nt.links.new(sky.outputs[0], bg.inputs[0])
bg2 = nt.nodes.new('ShaderNodeBackground'); bg2.inputs['Strength'].default_value = float(os.environ.get('SKYCAM', '0.11'))
nt.links.new(sky.outputs[0], bg2.inputs[0])
lpn = nt.nodes.new('ShaderNodeLightPath')
mx = nt.nodes.new('ShaderNodeMixShader')
nt.links.new(lpn.outputs['Is Camera Ray'], mx.inputs[0])
nt.links.new(bg.outputs[0], mx.inputs[1]); nt.links.new(bg2.outputs[0], mx.inputs[2])
tcw = nt.nodes.new('ShaderNodeTexCoord')
sxyz = nt.nodes.new('ShaderNodeSeparateXYZ')
nt.links.new(tcw.outputs['Generated'], sxyz.inputs[0])
mr = nt.nodes.new('ShaderNodeMapRange')
mr.inputs['From Min'].default_value = -0.02
mr.inputs['From Max'].default_value = 0.05
nt.links.new(sxyz.outputs[2], mr.inputs['Value'])
hz = nt.nodes.new('ShaderNodeBackground')
hz.inputs['Color'].default_value = (0.55, 0.64, 0.72, 1)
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
try:
    ee.shadow_pool_size = '2048'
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
    ee.fast_gi_distance = 4.0
except Exception as e:
    print('gi', e)
try:
    sc.world.mist_settings.start = 300
except Exception:
    pass


# ---------------------------------------------------------------- cameras (local frame: x along the bridge, +y the land side of the inlet)
def eye(s, y, above):
    """A point `above` metres over the ground or the water there."""
    return (s, y, max(BR.ground(s, y), D['water']) + above)


SHOTS = {
    'aerial': dict(loc=(188, 330, 175), tgt=(188, 0, 6), lens=30, res=(1940, 800)),
    'pier': dict(loc=eye(236, 50, 2.6), tgt=(251, 14, 8.5), lens=26, res=(1248, 832)),
    'pier2': dict(loc=eye(50, -50, 2.4), tgt=(64, -14, 9), lens=26, res=(1248, 832)),
    'deck': dict(loc=(30, -6.5, BR.Zd(30) + 1.6), tgt=(160, -1.5, BR.Zd(160) + 14), lens=24, res=(1600, 900)),
    'side': dict(loc=(188, 520, 40), tgt=(188, 0, 16), lens=40, res=(1940, 700)),
    'bay': dict(loc=(120, -300, 70), tgt=(190, 0, 14), lens=30, res=(1800, 900)),
    'walk': dict(loc=(120, 12.6, BR.Zd(120) + 1.65), tgt=(70, 11.0, BR.Zd(70) + 6), lens=22, res=(1600, 900)),
}
want = os.environ.get('SHOTS', 'aerial').split(',')
scale = float(os.environ.get('SCALE', '0.5'))
tag = os.environ.get('TAG', 'v1')
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.clip_start = 0.2
cam.data.clip_end = 4000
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
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f'bridge_{tag}.blend'))
print('DONE', round(time.time() - T0, 1))
