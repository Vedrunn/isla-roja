# Pictures of La Armería (building20.py), path-traced: the model with its maps under a real sun and its own lamps (not the game's baked
# light: that shows in the game itself). Not part of the game.
# usage: python render20.py -- <out dir>   (env SHOTS=front,inside..., SCALE=0.5, SAMPLES=48; or through blender -b --python)
import bpy, sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = sys.argv[sys.argv.index('--') + 1]
import export20 as X
from mathutils import Vector
E, B = X.E, X.B
TEX = os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.makedirs(OUT, exist_ok=True)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
sc = bpy.context.scene
MAPS = {0: ('armeria_wall', X.WALL), 7: ('armeria_floor', X.FLOOR), 9: ('armeria_wood', X.WOOD), 10: ('stucco', 0.6436), 1: ('nave_paint', 0.2702), 2: ('nave_metal', 0.1972), 11: ('nave_cloth', 0.2016), 12: ('armeria_print', X.PRINT), 13: ('armeria_arms', X.ARMS)}
ROUGH = {0: 0.9, 7: 0.55, 9: 0.42, 1: 0.5, 2: 0.36, 11: 0.95, 12: 0.7, 10: 0.92}


def shader(name):
    gm, col, _ = X.MAT[name]
    m = bpy.data.materials['a~' + name]; m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    new, link = nt.nodes.new, nt.links.new
    o = new('ShaderNodeOutputMaterial')
    if gm in (3, 6):
        mix, tr, gl = new('ShaderNodeMixShader'), new('ShaderNodeBsdfTransparent'), new('ShaderNodeBsdfGlossy')
        gl.inputs['Roughness'].default_value = 0.03; tr.inputs[0].default_value = (0.9, 0.94, 0.92, 1) if name == 'pane' else (0.55, 0.6, 0.55, 1)
        fr = new('ShaderNodeFresnel'); fr.inputs[0].default_value = 1.35
        link(fr.outputs[0], mix.inputs[0]); link(tr.outputs[0], mix.inputs[1]); link(gl.outputs[0], mix.inputs[2]); link(mix.outputs[0], o.inputs[0]); return
    if gm == 4:
        em = new('ShaderNodeEmission'); em.inputs[0].default_value = (1, 0.9, 0.72, 1); em.inputs[1].default_value = 7.0; link(em.outputs[0], o.inputs[0]); return
    bs = new('ShaderNodeBsdfPrincipled'); link(bs.outputs[0], o.inputs[0])
    bs.inputs['Roughness'].default_value = ROUGH.get(gm, 0.9); bs.inputs['Metallic'].default_value = 0.55 if gm == 2 else 0.0
    mul = lambda a, b: (lambda q: (setattr(q, 'data_type', 'RGBA'), setattr(q, 'blend_type', 'MULTIPLY'), setattr(q.inputs['Factor'], 'default_value', 1.0), link(a, q.inputs[6]), (link(b, q.inputs[7]) if not isinstance(b, tuple) else setattr(q.inputs[7], 'default_value', b)), q.outputs[2])[-1])(new('ShaderNodeMix'))
    rgb = new('ShaderNodeRGB'); rgb.outputs[0].default_value = (*col, 1); last = rgb.outputs[0]
    if gm in MAPS:
        base, mean = MAPS[gm]; ims = []
        if gm in (9, 12, 13):
            uv = new('ShaderNodeUVMap'); uv.uv_map = 'Print'; co = uv.outputs[0]
        else:
            s = 1 / X.TILE[gm]; tc, mp = new('ShaderNodeTexCoord'), new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (s, s, s); mp.inputs['Location'].default_value = (-B.T * s, -B.T * s, 0) if gm == 7 else (0, 3.7 * s, 0.9 * s); link(tc.outputs['Object'], mp.inputs['Vector']); co = mp.outputs['Vector']
        for suf in ('_diff.jpg', '_nor.jpg'):
            t = new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEX, base + suf), check_existing=True); link(co, t.inputs['Vector']); ims.append(t)
            if gm not in (9, 12, 13):
                t.projection = 'BOX'; t.projection_blend = 0.02
        ims[1].image.colorspace_settings.name = 'Non-Color'
        last = mul(mul(last, ims[0].outputs['Color']), (1 / mean, 1 / mean, 1 / mean, 1))
        if gm in (12, 13):
            t = new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEX, base + '_arm.jpg'), check_existing=True); t.image.colorspace_settings.name = 'Non-Color'; link(co, t.inputs['Vector']); sp_ = new('ShaderNodeSeparateColor'); link(t.outputs[0], sp_.inputs[0]); link(sp_.outputs[1], bs.inputs['Roughness']); link(sp_.outputs[2], bs.inputs['Metallic'])
        if True:
            nm = new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 0.8; link(ims[1].outputs['Color'], nm.inputs['Color']); link(nm.outputs['Normal'], bs.inputs['Normal'])
    if name in ('cast', 'garden', 'render', 'cal', 'ceil', 'cal_in'):       # (the soot and damp the export bakes: here as a noise)
        ao, nz, rp = new('ShaderNodeAmbientOcclusion'), new('ShaderNodeTexNoise'), new('ShaderNodeValToRGB')
        nz.inputs['Scale'].default_value = 1.3; nz.inputs['Detail'].default_value = 8; tc = new('ShaderNodeTexCoord'); link(tc.outputs['Object'], nz.inputs['Vector'])
        k = 0.3 if name in ('cast', 'garden', 'render') else 0.82
        rp.color_ramp.elements[0].position, rp.color_ramp.elements[1].position = 0.4, 0.6; rp.color_ramp.elements[0].color = (k, k * 0.98, k * 0.94, 1); link(nz.outputs[0], rp.inputs[0]); last = mul(last, rp.outputs[0])
    link(last, bs.inputs['Base Color'])


M, top, solids = X.make(0)
obs = X.to_objects(M, 'near')
for m in {m for mb in M.values() for m in mb.mats}:
    shader(m)
print('FACES', {k: len(mb.f) for k, mb in M.items()}, 'TRIS', sum(len(f) - 2 for mb in M.values() for f in mb.f))


def plain(name, col, rough=0.9):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    nt = m.node_tree; n, r = nt.nodes.new('ShaderNodeTexNoise'), nt.nodes.new('ShaderNodeValToRGB'); n.inputs['Scale'].default_value = 2.2; n.inputs['Detail'].default_value = 10; tc = nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
    r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = 0.3, 0.7; r.color_ramp.elements[0].color = (*[c * 0.7 for c in col], 1); r.color_ramp.elements[1].color = (*[c * 1.2 for c in col], 1); nt.links.new(n.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], b.inputs['Base Color']); return m


def slab(x0, x1, y0, y1, z0, z1, m):
    me = bpy.data.meshes.new('s'); v = [(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]
    me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); me.materials.append(m); o = bpy.data.objects.new('s', me); sc.collection.objects.link(o)


# the street in front, for the pictures alone: the pavement, the kerb, the asphalt, houses over the way (their light comes in at the door)
slab(-30, 48, -1.6, 0.0, -0.4, -0.012, plain('pave', (0.33, 0.29, 0.23))); slab(-30, 48, -1.75, -1.6, -0.4, -0.02, plain('kerb', (0.3, 0.27, 0.22))); slab(-60, 80, -40, -1.75, -0.4, -0.2, plain('road', (0.13, 0.12, 0.11), 0.8)); slab(-60, 80, 16, 80, -0.4, -0.1, plain('land', (0.2, 0.17, 0.1)))
for k, (c, h) in enumerate((((0.55, 0.42, 0.25), 7), ((0.42, 0.5, 0.48), 9), ((0.6, 0.55, 0.45), 6.5), ((0.5, 0.3, 0.24), 8))):
    slab(-14 + k * 11, -3.2 + k * 11, -21, -13, -0.2, h, plain(f'h{k}', c))
    for i in range(3):
        slab(-13 + k * 11 + i * 3.3, -11.2 + k * 11 + i * 3.3, -13.05, -12.95, 0.0, 2.9, plain('dk', (0.05, 0.05, 0.045)))
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.6; sun.data.angle = 0.012; sun.data.color = (1.0, 0.9, 0.76)
sun.rotation_euler = Vector((0.62, 0.62, -0.62)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(sun)
for x, y, z, p in B.INDOOR:
    l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'POINT')); l.data.energy = 62 * p; l.data.shadow_soft_size = 0.13; l.data.color = (1.0, 0.86, 0.66); l.location = (x, y, z - 0.14); sc.collection.objects.link(l)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']
tc, sp, rp = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tc.outputs['Generated'], sp.inputs[0]); nt.links.new(sp.outputs[2], rp.inputs[0])
rp.color_ramp.elements[0].color = (0.72, 0.76, 0.78, 1); rp.color_ramp.elements[1].color = (0.2, 0.36, 0.66, 1); rp.color_ramp.elements[1].position = 0.6; nt.links.new(rp.outputs[0], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.85
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = int(os.environ.get('SAMPLES', '48')); sc.cycles.use_denoising = True; sc.cycles.max_bounces = 7; sc.cycles.transparent_max_bounces = 12; sc.cycles.sample_clamp_indirect = 4.0
sc.view_settings.view_transform = 'AgX'
try:
    sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass
S = float(os.environ.get('SCALE', '0.5')); sc.render.resolution_x, sc.render.resolution_y = int(1920 * S), int(1080 * S)
sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 92
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.clip_start = 0.02
SHOTS = {                    # (from, at, lens, exposure)
    'front': ((-0.6, -11.6, 1.75), (6.9, 0.0, 2.75), 27, 0.0), 'square': ((7.0, -14.5, 1.8), (7.6, 0.0, 2.9), 27, 0.0), 'door': ((3.6, -5.0, 1.7), (7.2, 2.6, 1.75), 26, 0.5), 'window': ((1.5, -3.2, 1.7), (2.75, 1.0, 1.75), 26, 0.4),
    'inside': ((4.0, 7.75, 1.85), (9.7, 2.3, 1.72), 21, 1.15), 'enter': ((5.5, 0.2, 1.75), (7.0, 6.5, 1.65), 18, 1.15), 'wall': ((7.2, 4.4, 1.75), (10.6, 4.4, 1.9), 17, 1.15), 'counter': ((7.1, 6.9, 1.6), (8.8, 4.0, 1.0), 24, 1.15),
    'bench': ((5.6, 2.4, 1.75), (0.9, 6.2, 1.4), 20, 1.15), 'back': ((7.0, 1.2, 1.75), (3.6, 8.5, 1.65), 19, 1.15), 'side': ((21.5, -9.5, 2.2), (10.0, 1.0, 2.6), 30, 0.0), 'guns': ((9.0, 4.3, 2.3), (10.6, 4.1, 2.3), 20, 1.15), 'case': ((7.55, 5.6, 1.5), (8.6, 4.4, 0.75), 24, 1.15), 'top': ((-6, -16, 13), (8, 5, 1), 32, 0.0),
}
for name in os.environ.get('SHOTS', 'front,inside').split(','):
    loc, tgt, lens, ex = SHOTS[name]
    cam.location = loc; cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; sc.view_settings.exposure = ex
    sc.render.filepath = os.path.join(OUT, f'armeria_{name}.jpg'); bpy.ops.render.render(write_still=True); print('SHOT', name, flush=True)
