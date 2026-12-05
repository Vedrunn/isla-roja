# usage: blender -b --factory-startup --python-exit-code 1 --python render.py
# env: SHOTS=hero,three,detail,high  SCALE=0.5 (resolution)  SAMPLES=32  SAVE=1 (write .blend)
import bpy, sys, os, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
for m in ('geo', 'ornament', 'materials', 'parts', 'building'):
    sys.modules.pop(m, None)
import materials, building
from geo import MB, sweep, offset_path, bulge, arc_pts
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'renders')   # not part of the game
os.makedirs(OUT, exist_ok=True)
T0 = time.time()

PALETTE = dict(
    wall=(0.86, 0.72, 0.52), stone=(0.88, 0.76, 0.57), orn=(0.9, 0.79, 0.6), base=(0.78, 0.67, 0.5),
    wood=(0.12, 0.05, 0.022), door=(0.038, 0.018, 0.009),
)

sc = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

L = materials.library(PALETTE)
mbs, info = building.build(PALETTE)
col = bpy.data.collections.new('Building01')
sc.collection.children.link(col)
stats = {}
for k, mb in mbs.items():
    if not mb.v:
        continue
    ob = mb.build(L, smooth=True, angle=32, collection=col)
    stats[k] = (len(mb.v), len(mb.f))
print('BUILD', round(time.time() - T0, 1), 's', stats, 'total faces', sum(f for v, f in stats.values()))

# ---------------------------------------------------------------- street
g = MB('street')
LX, LY = building.LX, building.LY
EXT = 40
bpath = [(LX + EXT, 0), (building.C, 0), (0, building.C), (0, LY + EXT)]
SW = 2.6
R = 3.2
curb = [(LX + EXT, -SW)] + arc_pts(-SW + R, -SW + R, R, -math.pi / 2, -math.pi, 12) + [(-SW, LY + EXT)]
poly = bpath + list(reversed(curb))
g.add([(x, y, 0.0) for x, y in poly], [tuple(range(len(poly)))], 'tiles')
sweep(g, curb, [(-0.02, 0.0), (0.0, -0.01), (0.0, -0.16), (0.04, -0.16)], 'curb', z0=0.0)
# road: far plane + opposite kerbs
road = [(-3000, -3000), (3000, -3000), (3000, 3000), (-3000, 3000)]
g.add([(x, y, -0.16) for x, y in road], [(0, 1, 2, 3)], 'asphalt')
g.build(L, collection=col)

# a few simple neighbours / opposite blocks so the street reads (low detail, out of focus)
nb = MB('neighbours')
def block(x0, y0, x1, y1, h, mat):
    P = [(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0), (x0, y0, h), (x1, y0, h), (x1, y1, h), (x0, y1, h)]
    nb.add(P, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], mat)
for k, mat in (('n_pink', (0.80, 0.45, 0.40)), ('n_blue', (0.36, 0.52, 0.66)), ('n_yel', (0.88, 0.68, 0.32)), ('n_grn', (0.50, 0.66, 0.52))):
    L[k] = materials.stone(k, mat, var=0.35, grime=0.5, bump=0.1, scale=0.2, streak=0.45)
L['trim'] = materials.stone('trim', (0.86, 0.84, 0.78), var=0.3, grime=0.6, bump=0.1, scale=0.3, streak=0.3)
L['trim_y'] = materials.stone('trim_y', (0.9, 0.82, 0.62), var=0.3, grime=0.6, bump=0.1, scale=0.3, streak=0.3)
import neighbours, random as _r
nbm = {k: MB('nb_' + k) for k in ('walls', 'stone', 'wood', 'glass', 'iron', 'interior')}
rr = _r.Random(3)
neighbours.neighbour(nbm, (LX + 12, 0), (LX, 0), 12, 3, 'n_pink', 'trim', rr, balcony='single')
neighbours.neighbour(nbm, (LX + 24, 0), (LX + 12, 0), 12, 2, 'n_yel', 'trim', rr, balcony='long', bay=3.0)
neighbours.neighbour(nbm, (0, LY), (0, LY + 12), 12, 3, 'n_blue', 'trim_y', rr, balcony='long')
neighbours.neighbour(nbm, (0, LY + 12), (0, LY + 24), 12, 2, 'n_grn', 'trim', rr, balcony='single')
# period cast-iron street lamps (Prado style, painted dark green-black)
import parts as _P
from geo import Frame as _F, lathe as _lathe
L['lampglass'] = materials.simple('lampglass', (0.85, 0.84, 0.78), rough=0.25, emit=(1, 0.95, 0.8), emit_str=0.0)
lp = MB('lamps')
for (x, y) in ((9.5, -2.15), (-2.15, 9.0), (-1.0, -1.0) if False else (21.5, -2.15)):
    Fp = _F((x, y, 0), (1, 0, 0), (0, 1, 0))
    _lathe(lp, Fp, [(0, 0), (0.26, 0), (0.26, 0.12), (0.2, 0.2), (0.2, 0.32), (0.13, 0.42), (0.15, 0.6), (0.1, 0.75),
                    (0.075, 0.9), (0.085, 0.95), (0.065, 1.0), (0.065, 3.6), (0.09, 3.65), (0.09, 3.75), (0.05, 3.8), (0, 3.8)], 14, 'iron')
    for ang in (0, 3.14159):
        import math as _m
        dx, dy = _m.cos(ang), _m.sin(ang)
        arm = [(x + dx * 0.55 * t, y + dy * 0.55 * t, 3.7 + 0.35 * _m.sin(_m.pi * t * 0.9)) for t in [k / 10 for k in range(11)]]
        _P.tube(lp, arm, 0.022, 'iron', 6)
        sp = [(x + dx * (0.3 + 0.1 * _m.cos(a)), y + dy * (0.3 + 0.1 * _m.cos(a)), 3.55 + 0.1 * _m.sin(a)) for a in [k * 0.5 for k in range(12)]]
        _P.tube(lp, sp, 0.012, 'iron', 4)
        Fl = _F((x + dx * 0.55, y + dy * 0.55, 0), (1, 0, 0), (0, 1, 0))
        _lathe(lp, Fl, [(0, 3.55), (0.05, 3.55), (0.06, 3.62), (0.04, 3.66)], 10, 'iron')
        _lathe(lp, Fl, [(0.04, 3.66), (0.14, 3.72), (0.19, 3.82), (0.2, 3.92), (0.17, 4.02), (0.09, 4.08), (0.0, 4.1)], 16, 'lampglass')
        _lathe(lp, Fl, [(0.07, 4.07), (0.1, 4.1), (0.04, 4.16), (0.015, 4.25), (0, 4.27)], 10, 'iron')
    Fl = _F((x, y, 0), (1, 0, 0), (0, 1, 0))
    _lathe(lp, Fl, [(0.05, 3.8), (0.2, 3.9), (0.25, 4.05), (0.24, 4.2), (0.18, 4.3), (0.08, 4.38), (0, 4.4)], 16, 'lampglass')
    _lathe(lp, Fl, [(0.08, 4.36), (0.12, 4.4), (0.05, 4.48), (0.012, 4.62), (0, 4.65)], 10, 'iron')
lp.build(L, collection=col)
for k, m in nbm.items():
    if m.v:
        m.build(L, collection=col)

# ---------------------------------------------------------------- light
for c in ('display_device',):
    pass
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
try:
    sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    try:
        sc.view_settings.look = 'Medium High Contrast'
    except Exception:
        pass
sc.view_settings.exposure = float(os.environ.get('EXPOSURE', '-0.7'))

SUN_EL = math.radians(float(os.environ.get('SUN_EL', '40')))
SUN_AZ = math.radians(float(os.environ.get('SUN_AZ', '-75')))   # direction the sun is IN (from origin), plan angle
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
lp = nt.nodes.new('ShaderNodeLightPath')
mx = nt.nodes.new('ShaderNodeMixShader')
nt.links.new(lp.outputs['Is Camera Ray'], mx.inputs[0])
nt.links.new(bg.outputs[0], mx.inputs[1])
nt.links.new(bg2.outputs[0], mx.inputs[2])
# below-horizon haze instead of the black ground of the sky model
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
try:
    sun.shadow_jitter = True
except Exception:
    pass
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
    'hero': dict(loc=(-10.8, -11.0, 1.65), tgt=(2.0, 2.0, 12.0), lens=19, res=(1200, 1600)),
    'three': dict(loc=(-11.5, -21.0, 5.5), tgt=(5.0, 4.0, 10.5), lens=24, res=(1600, 1067)),
    'detail': dict(loc=(-4.2, -6.3, 6.6), tgt=(1.2, 1.0, 8.2), lens=30, res=(1600, 1067)),
    'high': dict(loc=(-26.0, -22.0, 24.0), tgt=(5.0, 5.0, 10.0), lens=30, res=(1600, 1067)),
    'crown': dict(loc=(-6.0, -7.0, 18.0), tgt=(1.3, 1.3, 23.5), lens=28, res=(1400, 1050)),
    'crown2': dict(loc=(-7.5, -9.5, 25.5), tgt=(1.3, 1.3, 23.6), lens=40, res=(1400, 1050)),
    'cons': dict(loc=(-0.9, -4.0, 24.0), tgt=(2.9, -0.2, 23.6), lens=35, res=(1000, 800)),
    'door': dict(loc=(9.0, -5.5, 2.0), tgt=(9.0, 0.0, 2.4), lens=35, res=(1200, 900)),
    'street': dict(loc=(-1.6, -15.0, 1.7), tgt=(9.0, 0.0, 6.0), lens=22, res=(1600, 1067)),
}
want = os.environ.get('SHOTS', 'hero,three,detail').split(',')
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
    cam.data.sensor_fit = 'AUTO'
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
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f'building01_{tag}.blend'))
print('DONE', round(time.time() - T0, 1))
