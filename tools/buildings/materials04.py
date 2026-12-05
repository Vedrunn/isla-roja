# Materials for Building 03 "El Malecon": the colours of the user's photo (cream house,
# grey stone house, pale grey-white house), salt-air weathering much heavier than
# Building 02: black crust running down from cornices and sills, fallen plaster.
import bpy
from materials import _img, simple, wood, stone, stained
import materials02 as M2


def crust(m, amount, seed=0.0, col=(0.045, 0.045, 0.04), green=0.0):
    """Add black (and a little green) crust streaks to a material made by M2.stucco."""
    if amount <= 0:
        return m
    t = m.node_tree
    nodes = t.nodes
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    src = bsdf.inputs['Base Color'].links[0].from_socket
    tc = nodes.new('ShaderNodeTexCoord')
    mp = nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (2.2, 2.2, 0.13)
    mp.inputs['Location'].default_value = (seed * 3.1, seed * 1.7, 0.0)
    t.links.new(tc.outputs['Object'], mp.inputs[0])
    sn = nodes.new('ShaderNodeTexNoise')
    sn.inputs['Scale'].default_value = 2.0
    sn.inputs['Detail'].default_value = 8
    sn.inputs['Roughness'].default_value = 0.66
    sn.inputs['Distortion'].default_value = 0.4
    t.links.new(mp.outputs[0], sn.inputs['Vector'])
    mp2 = nodes.new('ShaderNodeMapping')
    mp2.inputs['Location'].default_value = (seed * 7.3, seed * 2.9, seed)
    t.links.new(tc.outputs['Object'], mp2.inputs[0])
    big = nodes.new('ShaderNodeTexNoise')
    big.inputs['Scale'].default_value = 0.28
    big.inputs['Detail'].default_value = 4
    t.links.new(mp2.outputs[0], big.inputs['Vector'])

    def rng(x, a, b):
        r = nodes.new('ShaderNodeMapRange')
        r.clamp = True
        r.inputs['From Min'].default_value = a
        r.inputs['From Max'].default_value = b
        t.links.new(x, r.inputs['Value'])
        return r.outputs[0]

    def mul(a, b):
        mm = nodes.new('ShaderNodeMath')
        mm.operation = 'MULTIPLY'
        mm.use_clamp = True
        if isinstance(b, (int, float)):
            mm.inputs[1].default_value = b
        else:
            t.links.new(b, mm.inputs[1])
        t.links.new(a, mm.inputs[0])
        return mm.outputs[0]
    m1 = rng(sn.outputs['Fac'], 0.47, 0.6)
    m2 = rng(big.outputs['Fac'], 0.33, 0.55)
    # run-off: streaks are strongest under cornices, sills and balconies (occluded from the sky)
    ao = nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 8
    ao.inputs['Distance'].default_value = 0.9
    occ = rng(ao.outputs['AO'], 0.8, 0.4)
    under = mul(occ, rng(sn.outputs['Fac'], 0.42, 0.56))
    # damp patches: irregular soft-edged blotches about a metre across
    pn = nodes.new('ShaderNodeTexNoise')
    pn.inputs['Scale'].default_value = 0.8
    pn.inputs['Detail'].default_value = 9
    pn.inputs['Roughness'].default_value = 0.68
    pn.inputs['Distortion'].default_value = 0.5
    t.links.new(mp2.outputs[0], pn.inputs['Vector'])
    pm = mul(rng(pn.outputs['Fac'], 0.52, 0.65), 0.7)
    mmx = nodes.new('ShaderNodeMath')
    mmx.operation = 'MAXIMUM'
    t.links.new(mul(m1, m2), mmx.inputs[0])
    t.links.new(pm, mmx.inputs[1])
    mm2 = nodes.new('ShaderNodeMath')
    mm2.operation = 'MAXIMUM'
    t.links.new(mmx.outputs[0], mm2.inputs[0])
    t.links.new(under, mm2.inputs[1])
    mask = mul(mm2.outputs[0], amount)
    mx = nodes.new('ShaderNodeMix')
    mx.data_type = 'RGBA'
    mx.blend_type = 'MULTIPLY'
    t.links.new(mask, mx.inputs[0])
    t.links.new(src, mx.inputs[6])
    mx.inputs[7].default_value = (*[c * 3.0 for c in col], 1)
    out = mx.outputs[2]
    if green > 0:
        g = nodes.new('ShaderNodeMix')
        g.data_type = 'RGBA'
        g.blend_type = 'MULTIPLY'
        t.links.new(mul(rng(big.outputs['Fac'], 0.55, 0.7), green), g.inputs[0])
        t.links.new(out, g.inputs[6])
        g.inputs[7].default_value = (0.55, 0.62, 0.45, 1)
        out = g.outputs[2]
    t.links.new(out, bsdf.inputs['Base Color'])
    return m


# per house: wall, trim, base, colour of the older coat under the paint, shutters, doors, crust
HOUSES = {
    'A': dict(wall=(0.66, 0.53, 0.34), trim=(0.74, 0.65, 0.48), base=(0.64, 0.55, 0.4), under=(0.55, 0.53, 0.49),
              wood=(0.33, 0.035, 0.03), door=(0.2, 0.06, 0.035), crust=0.75, peel=0.8),
    'B': dict(wall=(0.3, 0.3, 0.285), trim=(0.38, 0.38, 0.36), base=(0.28, 0.28, 0.27), under=(0.4, 0.37, 0.33),
              wood=(0.2, 0.32, 0.38), door=(0.07, 0.05, 0.035), crust=1.0, peel=0.95),
    'C': dict(wall=(0.6, 0.59, 0.56), trim=(0.68, 0.67, 0.63), base=(0.5, 0.52, 0.52), under=(0.62, 0.5, 0.38),
              wood=(0.1, 0.06, 0.035), door=(0.12, 0.07, 0.04), crust=0.95, peel=0.9),
}


def library():
    L = M2.library()
    for h, p in HOUSES.items():
        sd = {'A': 11.0, 'B': 12.0, 'C': 13.0}[h]
        k = h + '3_'
        L[k + 'wall'] = crust(M2.stucco(k + 'wall', p['wall'], under=p['under'], peel=p['peel'], brick=0.7, mottle=0.6,
                                        streak=0.22, grime=0.8, dirt=0.8, seed=sd), p['crust'], sd, green=0.25)
        L[k + 'rust'] = crust(M2.stucco(k + 'rust', p['base'], under=p['under'], peel=p['peel'] * 0.8, brick=0.7, bands=0.46,
                                        dirt=1.0, mottle=0.55, streak=0.2, grime=0.8, seed=sd + 0.3), p['crust'] * 0.8, sd + 0.3, green=0.4)
        L[k + 'trim'] = crust(M2.stucco(k + 'trim', p['trim'], under=(0.55, 0.53, 0.5), peel=0.5, brick=0.2, streak=0.2,
                                        grime=0.9, mottle=0.5, seed=sd + 0.5), p['crust'] * 0.9, sd + 0.5)
        L[k + 'orn'] = crust(M2.stucco(k + 'orn', p['trim'], peel=0.0, brick=0.0, streak=0.15, grime=1.0, bump=0.15,
                                       mottle=0.5, seed=sd + 0.6), p['crust'] * 0.6, sd + 0.6)
        L[k + 'reveal'] = M2.stucco(k + 'reveal', tuple(c * 0.88 for c in p['wall']), peel=0.3, brick=0.2, streak=0.2, seed=sd + 0.7)
        L[k + 'wood'] = wood(k + 'wood', p['wood'], rough=0.65, grain=0.45)
        L[k + 'door'] = wood(k + 'door', p['door'], rough=0.6, grain=0.5)
    L['brick'] = stone('brick', (0.5, 0.27, 0.19), scan='worn_brick_wall', scale=0.45, var=0.8, grime=0.7, bump=0.5, streak=0.2)
    L['planks'] = wood('planks', (0.33, 0.3, 0.26), rough=0.85, grain=0.7)
    L['paint_b'] = wood('paint_b', (0.3, 0.52, 0.62), rough=0.6, grain=0.35)
    L['glass2'] = simple('glass2', (0.09, 0.09, 0.085), rough=0.35)
    L['bark'] = simple('bark', (0.12, 0.1, 0.08), rough=0.9)
    L['grass'] = simple('grass', (0.16, 0.2, 0.06), rough=0.7)
    for k, c in (('flag_r', (0.62, 0.05, 0.04)), ('flag_y', (0.85, 0.62, 0.08)), ('flag_b', (0.05, 0.18, 0.55)),
                 ('flag_g', (0.1, 0.42, 0.15)), ('flag_w', (0.85, 0.85, 0.82)), ('flag_p', (0.8, 0.35, 0.5)),
                 ('flag_o', (0.85, 0.32, 0.06))):
        L[k] = simple(k, c, rough=0.75)
    return L


def remap(h):
    k = h + '3_'
    return {'wall': k + 'wall', 'rust': k + 'rust', 'stone': k + 'trim', 'orn': k + 'orn',
            'reveal': k + 'reveal', 'wood': k + 'wood', 'door': k + 'door', 'paint_g': k + 'wood'}
