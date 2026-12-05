# Materials for Building 02: painted lime stucco (white / grey for now) that is
# weathered the Havana way: mottled paint, older colour showing where it peeled,
# brick where the plaster fell off, rain streaks, dirt near the pavement.
import bpy
from materials import NB, _img, simple, wood, tiles, stained, glass, asphalt, stone


def _noise(b, vec, scale, detail=6, rough=0.55, dist=0.0):
    nz = b.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = scale
    nz.inputs['Detail'].default_value = detail
    nz.inputs['Roughness'].default_value = rough
    nz.inputs['Distortion'].default_value = dist
    b.t.links.new(vec, nz.inputs['Vector'])
    return nz.outputs['Fac']


def _ramp(b, x, a, c, lo=0.0, hi=1.0):
    mr = b.new('ShaderNodeMapRange')
    mr.clamp = True
    mr.inputs['From Min'].default_value = a
    mr.inputs['From Max'].default_value = c
    mr.inputs['To Min'].default_value = lo
    mr.inputs['To Max'].default_value = hi
    b.t.links.new(x, mr.inputs['Value'])
    return mr.outputs[0]


def _grey(b, s):
    cm = b.new('ShaderNodeCombineColor')
    for i in range(3):
        b.t.links.new(s, cm.inputs[i])
    return cm.outputs[0]


def stucco(name, tint, under=(0.6, 0.58, 0.54), peel=0.5, brick=0.4, dirt=0.5, streak=0.35,
           bands=0.0, bump=0.3, grime=0.55, rough=0.88, mottle=0.35, seed=0.0):
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc = b.new('ShaderNodeTexCoord')
    obj = tc.outputs['Object']
    if seed:
        mp = b.new('ShaderNodeMapping')
        mp.inputs['Location'].default_value = (seed * 13.1, seed * 7.7, seed * 3.3)
        b.t.links.new(obj, mp.inputs[0])
        obj = mp.outputs[0]
    fine = _noise(b, obj, 16, 10, 0.62)
    mott = _noise(b, obj, 0.45, 5, 0.5)
    pe = _noise(b, obj, 0.65, 8, 0.66, dist=0.3)
    thr = 0.63 - 0.09 * peel
    pm = _ramp(b, pe, thr, thr + 0.015)
    bm = _ramp(b, pe, thr + 0.045, thr + 0.06)
    # paint with large mottling and fine plaster speckle
    mv = b.math('ADD', b.math('MULTIPLY', b.math('SUBTRACT', mott, 0.5), mottle * 1.8), 1.0)
    col = b.mix('MULTIPLY', 1.0, tint, _grey(b, mv))
    fv = b.math('ADD', b.math('MULTIPLY', b.math('SUBTRACT', fine, 0.5), 0.14), 1.0)
    col = b.mix('MULTIPLY', 1.0, col, _grey(b, fv))
    # peeled: the older paint underneath; deepest spots: bare brick
    if peel > 0:
        col = b.mix('MIX', pm, col, under)
        if brick > 0:
            br = b.img(_img('worn_brick_wall', 'diff'), b.coord(0.45))
            col = b.mix('MIX', b.math('MULTIPLY', bm, brick), col, br.outputs[0])
    # dirt splashed up from the street
    sep = b.new('ShaderNodeSeparateXYZ')
    b.t.links.new(tc.outputs['Object'], sep.inputs[0])
    low = _ramp(b, sep.outputs[2], 1.8, 0.0)
    dn = _noise(b, obj, 2.5, 6)
    dm = b.math('MULTIPLY', b.math('MULTIPLY', low, dirt), b.math('ADD', dn, 0.4), clamp=True)
    col = b.mix('MULTIPLY', dm, col, (0.5, 0.45, 0.38))
    # rain streaks running down
    if streak > 0:
        sv = b.new('ShaderNodeMapping')
        sv.inputs['Scale'].default_value = (9.0, 9.0, 0.22)
        b.t.links.new(obj, sv.inputs[0])
        sn = b.new('ShaderNodeTexNoise')
        sn.inputs['Scale'].default_value = 1.0
        sn.inputs['Detail'].default_value = 3
        b.link(sv, 0, sn, 'Vector')
        st = b.math('MULTIPLY', b.math('MAXIMUM', b.math('SUBTRACT', sn.outputs[0], 0.5), 0), streak * 3)
        st = b.math('SUBTRACT', 1.0, st, clamp=True)
        col = b.mix('MULTIPLY', 1.0, col, _grey(b, st))
    # grime in the corners and under mouldings
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.7
    g = b.math('POWER', ao.outputs['AO'], 2.0)
    g = b.mix('MIX', g, (0.36, 0.33, 0.28), (1, 1, 1))
    col = b.mix('MULTIPLY', grime, col, g)
    height = b.math('MULTIPLY', fine, 0.3)
    if peel > 0:
        height = b.math('SUBTRACT', height, pm)
        height = b.math('SUBTRACT', height, b.math('MULTIPLY', bm, 0.5))
    if bands:   # banded rustication: horizontal channels every `bands` metres
        fz = b.math('FRACT', b.math('DIVIDE', sep.outputs[2], bands))
        gr = b.math('MULTIPLY', b.math('ABSOLUTE', b.math('SUBTRACT', fz, 0.5)), 2.0)
        ch = _ramp(b, gr, 0.9, 0.97, 1.0, 0.0)
        height = b.math('ADD', height, b.math('MULTIPLY', ch, 2.5))
        col = b.mix('MULTIPLY', 1.0, col, _grey(b, _ramp(b, ch, 0.0, 1.0, 0.6, 1.0)))
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = bump
    bp.inputs['Distance'].default_value = 0.008
    b.t.links.new(height, bp.inputs['Height'])
    b.link(bp, 0, b.bsdf, 'Normal')
    b.bsdf.inputs['Roughness'].default_value = rough
    return m


def ctile(name, c1=(0.62, 0.6, 0.56), c2=(0.36, 0.16, 0.11), c3=(0.2, 0.26, 0.24)):
    """Cuban cement floor tiles (losas hidraulicas): 20 cm tiles with a diamond motif, worn."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc = b.new('ShaderNodeTexCoord')
    ck = b.new('ShaderNodeTexChecker')
    ck.inputs['Scale'].default_value = 10.0
    ck.inputs['Color1'].default_value = (*c1, 1)
    ck.inputs['Color2'].default_value = (*c2, 1)
    b.link(tc, 'Object', ck, 'Vector')
    rot = b.new('ShaderNodeMapping')
    rot.inputs['Rotation'].default_value = (0, 0, 0.7854)
    rot.inputs['Scale'].default_value = (1.4142, 1.4142, 1.4142)
    b.link(tc, 'Object', rot, 0)
    ck2 = b.new('ShaderNodeTexChecker')
    ck2.inputs['Scale'].default_value = 10.0
    ck2.inputs['Color1'].default_value = (1, 1, 1, 1)
    ck2.inputs['Color2'].default_value = (*c3, 1)
    b.link(rot, 0, ck2, 'Vector')
    col = b.mix('MULTIPLY', 0.55, ck.outputs['Color'], ck2.outputs['Color'])
    dif = b.img(_img('seaworn_stone_tiles', 'diff'), b.coord(0.8))
    lum = b.new('ShaderNodeRGBToBW')
    b.link(dif, 0, lum, 0)
    col = b.mix('MULTIPLY', 0.6, col, _grey(b, b.math('MULTIPLY', lum.outputs[0], 2.2)))
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.8
    col = b.mix('MULTIPLY', 0.5, col, ao.outputs[0])
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    b.bsdf.inputs['Roughness'].default_value = 0.55
    return m


# white / grey for now (the user wants to choose the colours later); a few
# coloured details: shutters, stained glass, the old paint showing through, signs, laundry
HOUSES = {
    'A': dict(wall=(0.76, 0.75, 0.72), trim=(0.86, 0.85, 0.83), base=(0.74, 0.74, 0.73), under=(0.74, 0.5, 0.47),
              wood=(0.07, 0.17, 0.12), door=(0.05, 0.1, 0.07)),
    'B': dict(wall=(0.56, 0.58, 0.6), trim=(0.85, 0.85, 0.83), base=(0.6, 0.62, 0.64), under=(0.42, 0.57, 0.66),
              wood=(0.09, 0.16, 0.26), door=(0.06, 0.1, 0.16)),
    'C': dict(wall=(0.79, 0.77, 0.72), trim=(0.64, 0.64, 0.63), base=(0.66, 0.66, 0.65), under=(0.8, 0.62, 0.34),
              wood=(0.13, 0.065, 0.03), door=(0.09, 0.045, 0.02)),
}


def library():
    L = {}
    for h, p in HOUSES.items():
        sd = {'A': 1.0, 'B': 2.0, 'C': 3.0}[h]
        L[h + '_wall'] = stucco(h + '_wall', p['wall'], under=p['under'], peel=0.8, brick=0.55, mottle=0.5, streak=0.6, grime=0.7, dirt=0.7, seed=sd)
        L[h + '_rust'] = stucco(h + '_rust', p['base'], under=p['under'], peel=0.7, brick=0.65, bands=0.46, dirt=0.9, mottle=0.45, streak=0.5, grime=0.7, seed=sd + 0.3)
        L[h + '_trim'] = stucco(h + '_trim', p['trim'], under=(0.55, 0.53, 0.5), peel=0.45, brick=0.0, streak=0.45, grime=0.85, mottle=0.4, seed=sd + 0.5)
        L[h + '_orn'] = stucco(h + '_orn', p['trim'], peel=0.0, brick=0.0, streak=0.3, grime=1.0, bump=0.15, mottle=0.4, seed=sd + 0.6)
        L[h + '_reveal'] = stucco(h + '_reveal', tuple(c * 0.9 for c in p['wall']), peel=0.2, brick=0.0, streak=0.0, seed=sd + 0.7)
        L[h + '_wood'] = wood(h + '_wood', p['wood'], rough=0.6, grain=0.3)
        L[h + '_door'] = wood(h + '_door', p['door'], rough=0.5, grain=0.45)
    L['side'] = stucco('side', (0.62, 0.61, 0.58), under=(0.5, 0.48, 0.45), peel=0.95, brick=0.85, dirt=0.6, streak=0.8, mottle=0.6, seed=5.0)
    L['wood2'] = wood('wood2', (0.09, 0.05, 0.025), rough=0.7)
    L['glass'] = glass('glass')
    L['iron'] = simple('iron', (0.025, 0.027, 0.03), rough=0.45, metal=0.6)
    L['interior'] = simple('interior', (0.06, 0.05, 0.04), rough=0.9, emit=(1.0, 0.85, 0.7), emit_str=0.012)
    L['curtain'] = simple('curtain', (0.62, 0.6, 0.55), rough=0.95)
    L['roof'] = stone('roof', (0.55, 0.52, 0.48), var=0.6, grime=0.6, scale=0.3)
    L['asphalt'] = asphalt('asphalt')
    L['curb'] = stone('curb', (0.62, 0.6, 0.56), var=0.5, scale=0.5, streak=0)
    L['tiles'] = tiles('tiles')
    L['floor'] = tiles('floor', tint=(0.9, 0.8, 0.72), scale=1.2)
    L['ctile'] = ctile('ctile')
    L['sign'] = stucco('sign', (0.05, 0.2, 0.15), peel=0.3, brick=0.0, dirt=0.0, streak=0.3, mottle=0.5, rough=0.6)
    L['sign2'] = stucco('sign2', (0.32, 0.05, 0.04), peel=0.3, brick=0.0, dirt=0.0, streak=0.3, mottle=0.5, rough=0.6)
    L['terracotta'] = stucco('terracotta', (0.5, 0.22, 0.12), peel=0.0, brick=0.0, dirt=0.2, streak=0.2, mottle=0.4, rough=0.8)
    L['leafg'] = simple('leafg', (0.06, 0.16, 0.04), rough=0.6)
    L['leafg2'] = simple('leafg2', (0.1, 0.2, 0.05), rough=0.55)
    L['insul'] = simple('insul', (0.8, 0.8, 0.75), rough=0.3)
    L['lampglass'] = simple('lampglass', (0.85, 0.84, 0.78), rough=0.25, emit=(1, 0.95, 0.8), emit_str=0.0)
    for k, c in (('cloth_w', (0.8, 0.8, 0.77)), ('cloth_r', (0.55, 0.06, 0.05)), ('cloth_b', (0.08, 0.2, 0.45)),
                 ('cloth_y', (0.75, 0.55, 0.12)), ('cloth_p', (0.7, 0.35, 0.45)), ('cloth_g', (0.25, 0.4, 0.3))):
        L[k] = simple(k, c, rough=0.95)
    for k, c in (('sg_red', (0.32, 0.03, 0.025)), ('sg_blue', (0.02, 0.07, 0.26)), ('sg_amber', (0.45, 0.24, 0.03)),
                 ('sg_green', (0.04, 0.2, 0.07)), ('sg_clear', (0.2, 0.23, 0.22))):
        L[k] = stained(k, c)
    return L


def remap(h):
    """Generic part material names -> this house's materials."""
    return {'wall': h + '_wall', 'rust': h + '_rust', 'stone': h + '_trim', 'orn': h + '_orn',
            'reveal': h + '_reveal', 'wood': h + '_wood', 'door': h + '_door', 'paint_g': h + '_wood'}
