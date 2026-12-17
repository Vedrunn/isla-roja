# Materials for Building 06 "Los Arcos" (Blender renders): the generated golden ashlar (textures06.py) on the walls and the
# jointless dressed stone on the cut stones, mapped like the game (one axis-aligned plane per face, 4 m and 2 m tiles);
# dark varnished joinery, clear shop glass, blue-grey board shutters, canal tiles, rusty iron, and the shops' furnishings.
import bpy, os
from materials import NB, simple, wood, glass
import materials02 as M2

TEXDIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'out06', 'tex')
MEAN = {'ashlar': 0.5308, 'dressed': 0.6286}      # linear means printed by textures06.py

WALL = (0.42, 0.29, 0.15)       # honey sandstone
TRIM = (0.46, 0.33, 0.19)       # the dressed stones, a little paler
PLINTH = (0.34, 0.26, 0.17)


def _image(name, data):
    path = os.path.join(TEXDIR, name)
    im = bpy.data.images.get(name) or bpy.data.images.load(path)
    if data:
        im.colorspace_settings.name = 'Non-Color'
    return im


def planar(b, tile):
    """(u, v) like the game's exporter: faces turned to z use (x, y), to x use (y, z), else (x, z); in tiles."""
    tc = b.new('ShaderNodeTexCoord')
    geo = b.new('ShaderNodeNewGeometry')
    sp = b.new('ShaderNodeSeparateXYZ')
    b.link(tc, 'Object', sp, 0)
    sn = b.new('ShaderNodeSeparateXYZ')
    vm = b.new('ShaderNodeVectorTransform', vector_type='NORMAL', convert_from='WORLD', convert_to='OBJECT')
    b.link(geo, 'Normal', vm, 0)
    b.link(vm, 0, sn, 0)
    ax, ay, az = (b.math('ABSOLUTE', sn.outputs[i]) for i in range(3))
    isz = b.math('GREATER_THAN', az, b.math('MAXIMUM', ax, ay))
    isx = b.math('GREATER_THAN', ax, ay)

    def comb(p, q):
        c = b.new('ShaderNodeCombineXYZ')
        b.t.links.new(p, c.inputs[0]); b.t.links.new(q, c.inputs[1])
        return c.outputs[0]
    X, Y, Z = sp.outputs[0], sp.outputs[1], sp.outputs[2]
    m1 = b.new('ShaderNodeMix', data_type='VECTOR')
    b.t.links.new(isx, m1.inputs[0]); b.t.links.new(comb(X, Z), m1.inputs[4]); b.t.links.new(comb(Y, Z), m1.inputs[5])
    m2 = b.new('ShaderNodeMix', data_type='VECTOR')
    b.t.links.new(isz, m2.inputs[0]); b.t.links.new(m1.outputs[1], m2.inputs[4]); b.t.links.new(comb(X, Y), m2.inputs[5])
    sc = b.new('ShaderNodeVectorMath', operation='SCALE')
    b.t.links.new(m2.outputs[1], sc.inputs[0])
    sc.inputs['Scale'].default_value = 1.0 / tile
    return sc.outputs[0]


def ashlar(name, tint, kind='ashlar', tile=4.0, rough=0.86, nstr=1.4, grime=0.5):
    m = bpy.data.materials.new(name)
    b = NB(m)
    vec = planar(b, tile)
    dif = b.new('ShaderNodeTexImage', image=_image(kind + '_diff.jpg', False))
    nor = b.new('ShaderNodeTexImage', image=_image(kind + '_nor.jpg', True))
    b.t.links.new(vec, dif.inputs[0]); b.t.links.new(vec, nor.inputs[0])
    k = 1.0 / MEAN[kind]
    vm = b.new('ShaderNodeVectorMath', operation='MULTIPLY')
    b.link(dif, 0, vm, 0)
    vm.inputs[1].default_value = tuple(c * k for c in tint)
    col = vm.outputs[0]
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.4
    g = b.math('POWER', ao.outputs['AO'], 1.5)
    g = b.mix('MIX', g, (0.34, 0.3, 0.24), (1, 1, 1))
    col = b.mix('MULTIPLY', grime, col, g)
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    nm = b.new('ShaderNodeNormalMap')
    nm.inputs['Strength'].default_value = nstr
    b.link(nor, 0, nm, 'Color')
    b.link(nm, 0, b.bsdf, 'Normal')
    b.bsdf.inputs['Roughness'].default_value = rough
    return m


def shop_glass(name):
    m = bpy.data.materials.new(name)
    b = NB(m)
    b.bsdf.inputs['Base Color'].default_value = (0.02, 0.025, 0.025, 1)
    b.bsdf.inputs['Roughness'].default_value = 0.03
    b.bsdf.inputs['Alpha'].default_value = 0.08
    try:
        b.bsdf.inputs['Specular IOR Level'].default_value = 0.8
    except Exception:
        pass
    try:
        m.surface_render_method = 'BLENDED'
    except Exception:
        m.blend_method = 'BLEND'
    m.use_backface_culling = False
    return m


def terracotta(name, col, var=0.25):
    m = bpy.data.materials.new(name)
    b = NB(m)
    nz = b.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 3.0
    nz.inputs['Detail'].default_value = 4
    tc = b.new('ShaderNodeTexCoord')
    b.link(tc, 'Object', nz, 'Vector')
    c = b.mix('MIX', nz.outputs[0], tuple(x * (1 - var) for x in col), tuple(min(1, x * (1 + var)) for x in col))
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.2
    c = b.mix('MULTIPLY', 0.6, c, ao.outputs['Color'])
    b.t.links.new(c, b.bsdf.inputs['Base Color'])
    b.bsdf.inputs['Roughness'].default_value = 0.85
    return m


# the shops' colours (linear), shared with the game exporter
INTERIOR = {
    'i_wall_g': (0.32, 0.42, 0.33), 'i_dado': (0.12, 0.2, 0.15), 'i_wall_r': (0.3, 0.06, 0.05), 'i_cream': (0.72, 0.66, 0.52),
    'i_tile_a': (0.66, 0.6, 0.48), 'i_tile_b': (0.32, 0.09, 0.06), 'i_tile_w': (0.7, 0.68, 0.62), 'i_tile_k': (0.04, 0.04, 0.04),
    'i_dark': (0.02, 0.018, 0.016), 'i_wood': (0.16, 0.07, 0.03), 'i_wood2': (0.1, 0.045, 0.02), 'i_wood_top': (0.22, 0.11, 0.05),
    'i_jar_a': (0.55, 0.42, 0.18), 'i_jar_b': (0.45, 0.1, 0.06), 'i_jar_c': (0.6, 0.55, 0.35),
    'i_bot_g': (0.03, 0.12, 0.04), 'i_bot_b': (0.12, 0.05, 0.02), 'i_bot_c': (0.5, 0.48, 0.42),
    'i_tin_r': (0.5, 0.06, 0.04), 'i_tin_y': (0.7, 0.5, 0.06), 'i_tin_b': (0.05, 0.15, 0.4), 'i_tin_w': (0.75, 0.73, 0.68),
    'i_box_a': (0.6, 0.45, 0.25), 'i_box_b': (0.15, 0.35, 0.2), 'i_box_c': (0.7, 0.62, 0.45), 'i_sack': (0.55, 0.47, 0.33),
    'i_cloth': (0.2, 0.025, 0.02), 'i_chalk': (0.03, 0.05, 0.04), 'i_poster': (0.6, 0.1, 0.05), 'i_velvet': (0.12, 0.02, 0.05),
    'i_velvet2': (0.05, 0.08, 0.25), 'i_gold': (0.75, 0.52, 0.15), 'i_glasstop': (0.35, 0.4, 0.38), 'i_enamel': (0.72, 0.72, 0.66),
    'i_till': (0.25, 0.25, 0.24), 'i_clockface': (0.8, 0.77, 0.68),
    'i_ceil_a': (0.62, 0.58, 0.47), 'i_ceil_b': (0.55, 0.5, 0.4), 'i_garlic': (0.78, 0.74, 0.62), 'i_plantain': (0.3, 0.42, 0.07),
    'i_plantain2': (0.55, 0.48, 0.1), 'i_onion': (0.5, 0.22, 0.08), 'i_sausage': (0.3, 0.07, 0.04), 'i_crate': (0.42, 0.3, 0.16),
    'i_paper': (0.8, 0.78, 0.7), 'i_beans': (0.16, 0.04, 0.03), 'i_rice': (0.82, 0.8, 0.74), 'i_straw': (0.6, 0.48, 0.22),
    'i_sign': (0.04, 0.14, 0.08), 'i_sign2': (0.06, 0.2, 0.12), 'i_pic': (0.25, 0.38, 0.45), 'i_pic2': (0.3, 0.4, 0.15),
    'i_ink': (0.1, 0.1, 0.12), 'i_mirror': (0.5, 0.53, 0.52), 'i_rug': (0.32, 0.05, 0.04), 'i_rug2': (0.55, 0.38, 0.14),
    'i_silver': (0.62, 0.62, 0.64), 'i_shade_g': (0.04, 0.22, 0.09),
}


def library():
    L = {}
    L['wall'] = ashlar('S6_wall', WALL)
    L['reveal'] = ashlar('S6_reveal', tuple(c * 0.92 for c in WALL))
    L['stone'] = ashlar('S6_stone', TRIM, 'dressed', 2.0, nstr=1.2, grime=0.7)
    L['orn'] = ashlar('S6_orn', TRIM, 'dressed', 2.0, nstr=1.0, grime=0.9)
    L['plinth'] = ashlar('S6_plinth', PLINTH, 'dressed', 2.0, nstr=1.4, grime=0.8)
    L['stepstone'] = ashlar('S6_step', (0.5, 0.46, 0.4), 'dressed', 2.0, nstr=1.4, grime=0.8)
    L['wood'] = wood('S6_wood', (0.075, 0.032, 0.014), rough=0.45, grain=0.35)
    L['wood2'] = wood('S6_wood2', (0.09, 0.05, 0.025), rough=0.7)
    L['shutter'] = M2.stucco('S6_shutter', (0.36, 0.45, 0.48), under=(0.5, 0.45, 0.38), peel=0.45, brick=0.0, dirt=0.3,
                             streak=0.0, mottle=0.5, grime=0.6, rough=0.75, seed=3.3)
    L['shutter_d'] = simple('S6_shutter_d', (0.2, 0.25, 0.27), rough=0.8)
    L['sglass'] = shop_glass('S6_sglass')
    L['glass'] = glass('S6_glass')
    L['lampglass'] = simple('S6_lampglass', (0.9, 0.86, 0.75), rough=0.3, emit=(1.0, 0.8, 0.55), emit_str=6.0)
    L['iron'] = simple('S6_iron', (0.025, 0.027, 0.03), rough=0.45, metal=0.6)
    L['rust'] = simple('S6_rust', (0.045, 0.02, 0.012), rough=0.8, metal=0.0)
    L['rubber'] = simple('S6_rubber', (0.02, 0.02, 0.02), rough=0.8)
    L['leather'] = simple('S6_leather', (0.08, 0.035, 0.02), rough=0.55)
    L['brass'] = simple('S6_brass', (0.6, 0.42, 0.15), rough=0.3, metal=0.9)
    L['enamel_w'] = simple('S6_enamel_w', (0.8, 0.8, 0.78), rough=0.2)
    L['enamel_b'] = simple('S6_enamel_b', (0.02, 0.07, 0.3), rough=0.2)
    L['insul'] = simple('S6_insul', (0.8, 0.8, 0.75), rough=0.3)
    L['interior'] = simple('S6_interior', (0.06, 0.05, 0.04), rough=0.9, emit=(1.0, 0.85, 0.7), emit_str=0.012)
    L['curtain'] = simple('S6_curtain', (0.62, 0.6, 0.55), rough=0.95)
    L['teja'] = terracotta('S6_teja', (0.42, 0.16, 0.08))
    L['teja2'] = terracotta('S6_teja2', (0.2, 0.08, 0.04))
    for k, c in INTERIOR.items():
        L[k] = simple('S6_' + k, c, rough=0.05 if k == 'i_mirror' else (0.35 if k in ('i_gold', 'i_silver', 'i_glasstop', 'i_enamel', 'i_clockface', 'i_shade_g') else 0.8),
                      metal=0.9 if k in ('i_gold', 'i_silver', 'i_mirror') else 0.0)
    return L
