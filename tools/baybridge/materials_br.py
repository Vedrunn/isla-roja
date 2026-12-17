# Materials for the bay bridge renders: the generated cast-stone, plain and block concrete (textures_br.py) mapped like the game
# (one axis-aligned plane per face, materials06.planar), cast iron, bronze, opal globes, kerb granite, sidewalk, asphalt, and the
# land and water round it.
import bpy, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'buildings'))
from materials import NB, simple, asphalt
from materials06 import planar

TEXDIR = os.path.join(HERE, 'out', 'tex')
MEAN = {'cast': 0.7945, 'plain': 0.7786, 'block': 0.7282}
CREAM = (0.56, 0.53, 0.46)        # pale warm cast stone (linear)


def _image(name, data):
    im = bpy.data.images.get(name) or bpy.data.images.load(os.path.join(TEXDIR, name))
    if data:
        im.colorspace_settings.name = 'Non-Color'
    return im


def concrete(name, tint, kind, tile, rough=0.82, nstr=1.2, grime=0.55):
    m = bpy.data.materials.new(name)
    b = NB(m)
    vec = planar(b, tile)
    dif = b.new('ShaderNodeTexImage', image=_image(kind + '_diff.jpg', False))
    nor = b.new('ShaderNodeTexImage', image=_image(kind + '_nor.jpg', True))
    b.t.links.new(vec, dif.inputs[0]); b.t.links.new(vec, nor.inputs[0])
    vm = b.new('ShaderNodeVectorMath', operation='MULTIPLY')
    b.link(dif, 0, vm, 0)
    vm.inputs[1].default_value = tuple(c / MEAN[kind] for c in tint)
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.6
    g = b.math('POWER', ao.outputs['AO'], 1.4)
    g = b.mix('MIX', g, (0.42, 0.4, 0.36), (1, 1, 1))
    col = b.mix('MULTIPLY', grime, vm.outputs[0], g)
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    nm = b.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = nstr
    b.link(nor, 0, nm, 'Color')
    b.link(nm, 0, b.bsdf, 'Normal')
    b.bsdf.inputs['Roughness'].default_value = rough
    return m


def noisy(name, col, var, scale, rough, bump=0.2):
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc = b.new('ShaderNodeTexCoord')
    nz = b.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = scale
    nz.inputs['Detail'].default_value = 8
    b.link(tc, 'Object', nz, 'Vector')
    c = b.mix('MIX', nz.outputs[0], tuple(x * (1 - var) for x in col), tuple(min(1, x * (1 + var)) for x in col))
    b.t.links.new(c, b.bsdf.inputs['Base Color'])
    b.bsdf.inputs['Roughness'].default_value = rough
    bp = b.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump
    b.link(nz, 0, bp, 'Height'); b.link(bp, 0, b.bsdf, 'Normal')
    return m


def land(name):
    """Patchy dry grass and earth, sand along the water (by height), wet sand under it."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc = b.new('ShaderNodeTexCoord')
    sp = b.new('ShaderNodeSeparateXYZ'); b.link(tc, 'Object', sp, 0)
    z = sp.outputs[2]
    n1 = b.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 0.02; n1.inputs['Detail'].default_value = 6
    n2 = b.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 0.4; n2.inputs['Detail'].default_value = 10
    n3 = b.new('ShaderNodeTexNoise'); n3.inputs['Scale'].default_value = 6.0; n3.inputs['Detail'].default_value = 4
    for n in (n1, n2, n3):
        b.link(tc, 'Object', n, 'Vector')
    patch = b.new('ShaderNodeMapRange'); patch.inputs['From Min'].default_value = 0.47; patch.inputs['From Max'].default_value = 0.56
    b.t.links.new(b.math('ADD', b.math('MULTIPLY', n1.outputs[0], 0.7), b.math('MULTIPLY', n2.outputs[0], 0.3)), patch.inputs['Value'])
    grass = b.mix('MIX', n3.outputs[0], (0.07, 0.075, 0.025), (0.12, 0.115, 0.04))
    earth = b.mix('MIX', n3.outputs[0], (0.2, 0.15, 0.08), (0.3, 0.23, 0.13))
    top = b.mix('MIX', patch.outputs[0], grass, earth)
    sandm = b.new('ShaderNodeMapRange'); sandm.inputs['From Min'].default_value = 2.6; sandm.inputs['From Max'].default_value = 1.2
    b.t.links.new(b.math('ADD', z, b.math('MULTIPLY', n2.outputs[0], 1.2)), sandm.inputs['Value'])
    sand = b.mix('MIX', n3.outputs[0], (0.42, 0.34, 0.22), (0.52, 0.43, 0.29))
    c = b.mix('MIX', sandm.outputs[0], top, sand)
    wet = b.new('ShaderNodeMapRange'); wet.inputs['From Min'].default_value = 0.1; wet.inputs['From Max'].default_value = -0.5
    b.t.links.new(z, wet.inputs['Value'])
    c = b.mix('MIX', wet.outputs[0], c, (0.2, 0.17, 0.11))
    b.t.links.new(c, b.bsdf.inputs['Base Color'])
    b.bsdf.inputs['Roughness'].default_value = 0.92
    bp = b.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.35
    b.link(n3, 0, bp, 'Height'); b.link(bp, 0, b.bsdf, 'Normal')
    return m


def water(name):
    m = bpy.data.materials.new(name)
    b = NB(m)
    b.bsdf.inputs['Base Color'].default_value = (0.02, 0.105, 0.1, 1)
    b.bsdf.inputs['Roughness'].default_value = 0.06
    b.bsdf.inputs['IOR'].default_value = 1.33
    tc = b.new('ShaderNodeTexCoord')
    mp = b.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.0, 2.2, 1.0)
    b.link(tc, 'Object', mp, 0)
    w = b.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value = 0.6; w.inputs['Detail'].default_value = 6; w.inputs['Roughness'].default_value = 0.6
    b.link(mp, 0, w, 'Vector')
    bp = b.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.12; bp.inputs['Distance'].default_value = 0.2
    b.link(w, 0, bp, 'Height'); b.link(bp, 0, b.bsdf, 'Normal')
    return m


def library():
    L = {}
    L['cast'] = concrete('BR_cast', CREAM, 'cast', 4.0)
    L['plain'] = concrete('BR_plain', tuple(c * 1.04 for c in CREAM), 'plain', 2.0, nstr=0.9, grime=0.6)
    L['block'] = concrete('BR_block', (0.54, 0.51, 0.45), 'block', 4.0, nstr=1.3, grime=0.6)
    L['lattice'] = simple('BR_lattice', (0.2, 0.19, 0.17), rough=0.9)
    L['walk'] = concrete('BR_walk', (0.42, 0.4, 0.36), 'block', 1.6, rough=0.9, nstr=0.8)
    L['kerb'] = noisy('BR_kerb', (0.3, 0.3, 0.29), 0.2, 12.0, 0.7)
    L['iron'] = simple('BR_iron', (0.018, 0.03, 0.026), rough=0.42, metal=0.55)
    L['steel'] = simple('BR_steel', (0.5, 0.49, 0.45), rough=0.6, metal=0.1)
    L['grille'] = simple('BR_grille', (0.01, 0.01, 0.01), rough=0.9)
    L['bronze'] = simple('BR_bronze', (0.2, 0.22, 0.15), rough=0.45, metal=0.85)
    L['bronze_d'] = simple('BR_bronze_d', (0.06, 0.08, 0.06), rough=0.6, metal=0.6)
    L['globe'] = simple('BR_globe', (0.86, 0.85, 0.8), rough=0.25, emit=(1.0, 0.86, 0.66), emit_str=float(os.environ.get('GLOBE', '0.6')))
    L['asphalt'] = asphalt('BR_asphalt')
    L['paint_y'] = simple('BR_paint_y', (0.6, 0.42, 0.06), rough=0.7)
    L['paint_w'] = simple('BR_paint_w', (0.7, 0.7, 0.66), rough=0.7)
    L['land'] = land('BR_land')
    L['water'] = water('BR_water')
    return L
