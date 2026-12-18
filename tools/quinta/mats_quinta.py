# Materials for La Quinta (Blender; baked into the game's atlas by export_quinta.py). All procedural (no scans needed):
# lime stucco in old paint with the older coat and the brick showing where it fell, rain streaks, black crust and green damp; brick in
# running bond; board-marked and painted concrete; corrugated tin going to rust; faded turquoise boards; the yard's dirt with dry
# grass, pebbles and oil stains; a pale blue car going to rust. Colours are linear.
import math, os, sys
import bpy
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'buildings'))
from materials import NB, simple, wood, glass, stained
from materials02 import _noise, _ramp, _grey
from materials04 import crust


def _obj(b, seed=0.0):
    tc = b.new('ShaderNodeTexCoord')
    o = tc.outputs['Object']
    if seed:
        mp = b.new('ShaderNodeMapping')
        mp.inputs['Location'].default_value = (seed * 13.1, seed * 7.7, seed * 3.3)
        b.t.links.new(o, mp.inputs[0])
        o = mp.outputs[0]
    return tc, o


def _wallvec(b, o):
    """(x + y, z): runs along any wall facing x or y, so a 2D pattern (the brick bond) wraps the corners."""
    sp = b.new('ShaderNodeSeparateXYZ')
    b.t.links.new(o, sp.inputs[0])
    cb = b.new('ShaderNodeCombineXYZ')
    b.t.links.new(b.math('ADD', sp.outputs[0], sp.outputs[1]), cb.inputs[0])
    b.t.links.new(sp.outputs[2], cb.inputs[1])
    return cb.outputs[0], sp


def _brick(b, o, c1=(0.36, 0.13, 0.07), c2=(0.26, 0.09, 0.05), mortar=(0.33, 0.3, 0.26)):
    v, _ = _wallvec(b, o)
    br = b.new('ShaderNodeTexBrick')
    br.offset = 0.5
    br.inputs['Scale'].default_value = 1.0
    br.inputs['Brick Width'].default_value = 0.25
    br.inputs['Row Height'].default_value = 0.075
    br.inputs['Mortar Size'].default_value = 0.011
    br.inputs['Mortar Smooth'].default_value = 0.2
    br.inputs['Bias'].default_value = 0.0
    br.inputs['Color1'].default_value = (*c1, 1)
    br.inputs['Color2'].default_value = (*c2, 1)
    br.inputs['Mortar'].default_value = (*mortar, 1)
    b.t.links.new(v, br.inputs['Vector'])
    # each brick a little burnt or pale, and chipped
    spot = _noise(b, o, 9.0, 4, 0.6)
    col = b.mix('MULTIPLY', 1.0, br.outputs['Color'], _grey(b, b.math('ADD', b.math('MULTIPLY', spot, 0.7), 0.65)))
    return col, br.outputs['Fac']


def stucco(name, tint, under=(0.5, 0.48, 0.44), peel=0.5, brick=0.4, dirt=0.6, streak=0.4, mottle=0.45, grime=0.7,
           bump=0.35, crust_amt=0.6, green=0.2, rough=0.88, seed=0.0):
    """Painted lime render, weathered: mottled paint, the older coat where it peeled, brick where the render fell."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc, o = _obj(b, seed)
    fine = _noise(b, o, 18, 10, 0.62)
    mott = _noise(b, o, 0.4, 5, 0.5)
    pe = _noise(b, o, 0.55, 8, 0.66, dist=0.35)
    thr = 0.64 - 0.11 * peel
    pm = _ramp(b, pe, thr, thr + 0.012)                  # paint gone: the older coat
    bm = _ramp(b, pe, thr + 0.04, thr + 0.05)            # render gone: the brick
    mv = b.math('ADD', b.math('MULTIPLY', b.math('SUBTRACT', mott, 0.5), mottle * 1.8), 1.0)
    col = b.mix('MULTIPLY', 1.0, tint, _grey(b, mv))
    col = b.mix('MULTIPLY', 1.0, col, _grey(b, b.math('ADD', b.math('MULTIPLY', b.math('SUBTRACT', fine, 0.5), 0.16), 1.0)))
    height = b.math('MULTIPLY', fine, 0.3)
    if peel > 0:
        col = b.mix('MIX', pm, col, under)
        # the edge of a peel: a thin darker rim
        rim = b.math('SUBTRACT', _ramp(b, pe, thr - 0.01, thr), pm)
        col = b.mix('MULTIPLY', b.math('MULTIPLY', rim, 0.6), col, (0.4, 0.38, 0.34))
        height = b.math('SUBTRACT', height, b.math('MULTIPLY', pm, 0.4))
        if brick > 0:
            bc, bf = _brick(b, o)
            bmask = b.math('MULTIPLY', bm, brick)
            col = b.mix('MIX', bmask, col, bc)
            height = b.math('SUBTRACT', height, b.math('MULTIPLY', bmask, b.math('ADD', 0.6, b.math('MULTIPLY', bf, 0.6))))
    # dirt splashed up from the ground, rising damp
    sep = b.new('ShaderNodeSeparateXYZ')
    b.t.links.new(tc.outputs['Object'], sep.inputs[0])
    low = _ramp(b, b.math('ADD', sep.outputs[2], b.math('MULTIPLY', _noise(b, o, 1.6, 4), 0.8)), 1.9, 0.3)
    col = b.mix('MULTIPLY', b.math('MULTIPLY', low, dirt), col, (0.42, 0.38, 0.3))
    # rain streaks running down
    if streak > 0:
        sv = b.new('ShaderNodeMapping')
        sv.inputs['Scale'].default_value = (8.0, 8.0, 0.22)
        b.t.links.new(o, sv.inputs[0])
        sn = b.new('ShaderNodeTexNoise')
        sn.inputs['Scale'].default_value = 1.0
        sn.inputs['Detail'].default_value = 3
        b.link(sv, 0, sn, 'Vector')
        patch = _ramp(b, _noise(b, o, 0.5, 3), 0.42, 0.62)          # streaks in places, not everywhere
        st = b.math('MULTIPLY', b.math('MULTIPLY', b.math('MAXIMUM', b.math('SUBTRACT', sn.outputs[0], 0.52), 0), streak * 2.2), patch)
        col = b.mix('MULTIPLY', 1.0, col, _grey(b, b.math('SUBTRACT', 1.0, st, clamp=True)))
    # grime in the corners and under the mouldings
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.6
    g = b.mix('MIX', b.math('POWER', ao.outputs['AO'], 2.0), (0.34, 0.31, 0.26), (1, 1, 1))
    col = b.mix('MULTIPLY', grime, col, g)
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = bump
    bp.inputs['Distance'].default_value = 0.01
    b.t.links.new(height, bp.inputs['Height'])
    b.link(bp, 0, b.bsdf, 'Normal')
    b.bsdf.inputs['Roughness'].default_value = rough
    if crust_amt > 0:
        crust(m, crust_amt, seed + 0.5, green=green)
    return m


def brickwork(name, seed=0.0):
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc, o = _obj(b, seed)
    col, fac = _brick(b, o)
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.4
    col = b.mix('MULTIPLY', 0.6, col, ao.outputs['AO'])
    col = b.mix('MULTIPLY', b.math('MULTIPLY', _ramp(b, _noise(b, o, 0.8, 5), 0.45, 0.7), 0.6), col, (0.2, 0.19, 0.17))
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.6
    bp.inputs['Distance'].default_value = 0.01
    b.t.links.new(b.math('SUBTRACT', 1.0, fac), bp.inputs['Height'])
    b.link(bp, 0, b.bsdf, 'Normal')
    b.bsdf.inputs['Roughness'].default_value = 0.9
    return m


def concrete(name, tint, stain=0.6, boards=0.0, seed=0.0, crust_amt=0.5):
    """Cast or block concrete, painted or bare: mottled, stained in streaks from the slab edge, board marks if cast."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc, o = _obj(b, seed)
    n1 = _noise(b, o, 1.2, 6, 0.55)
    n2 = _noise(b, o, 25, 8, 0.6)
    col = b.mix('MULTIPLY', 1.0, tint, _grey(b, b.math('ADD', b.math('MULTIPLY', b.math('SUBTRACT', n1, 0.5), 0.7), 1.0)))
    col = b.mix('MULTIPLY', 1.0, col, _grey(b, b.math('ADD', b.math('MULTIPLY', b.math('SUBTRACT', n2, 0.5), 0.3), 1.0)))
    height = b.math('MULTIPLY', n2, 0.4)
    if boards:
        v, sp = _wallvec(b, o)
        fz = b.math('FRACT', b.math('DIVIDE', sp.outputs[2], boards))
        ln = _ramp(b, b.math('ABSOLUTE', b.math('SUBTRACT', fz, 0.5)), 0.47, 0.5)
        col = b.mix('MULTIPLY', b.math('MULTIPLY', ln, 0.35), col, (0.5, 0.5, 0.5))
        height = b.math('SUBTRACT', height, b.math('MULTIPLY', ln, 0.5))
    # pits
    vo = b.new('ShaderNodeTexVoronoi')
    vo.inputs['Scale'].default_value = 60
    b.t.links.new(o, vo.inputs['Vector'])
    pit = _ramp(b, vo.outputs['Distance'], 0.08, 0.02)
    col = b.mix('MULTIPLY', b.math('MULTIPLY', pit, 0.5), col, (0.4, 0.4, 0.4))
    height = b.math('SUBTRACT', height, b.math('MULTIPLY', pit, 0.4))
    sep = b.new('ShaderNodeSeparateXYZ')
    b.t.links.new(tc.outputs['Object'], sep.inputs[0])
    low = _ramp(b, sep.outputs[2], 1.2, 0.0)
    col = b.mix('MULTIPLY', b.math('MULTIPLY', low, 0.6), col, (0.45, 0.4, 0.33))
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.5
    col = b.mix('MULTIPLY', 0.6, col, b.mix('MIX', ao.outputs['AO'], (0.3, 0.3, 0.3), (1, 1, 1)))
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.3
    bp.inputs['Distance'].default_value = 0.006
    b.t.links.new(height, bp.inputs['Height'])
    b.link(bp, 0, b.bsdf, 'Normal')
    b.bsdf.inputs['Roughness'].default_value = 0.92
    if crust_amt > 0 and stain > 0:
        crust(m, crust_amt * stain, seed + 0.2, col=(0.06, 0.055, 0.045), green=0.15)
    return m


def rusty(name, base=(0.12, 0.12, 0.12), rust=0.7, seed=0.0, metal=0.3, scale=3.0):
    """Painted or galvanised metal going to rust: orange-brown blooms with dark cores, streaks down."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc, o = _obj(b, seed)
    n = _noise(b, o, scale, 9, 0.65, dist=0.3)
    r = _ramp(b, n, 0.62 - 0.22 * rust, 0.7 - 0.22 * rust)
    dark = _ramp(b, n, 0.72 - 0.2 * rust, 0.82 - 0.2 * rust)
    sv = b.new('ShaderNodeMapping')
    sv.inputs['Scale'].default_value = (14.0, 14.0, 0.6)
    b.t.links.new(o, sv.inputs[0])
    sn = b.new('ShaderNodeTexNoise')
    sn.inputs['Scale'].default_value = 1.0
    b.link(sv, 0, sn, 'Vector')
    st = _ramp(b, sn.outputs[0], 0.5, 0.7)
    rc = b.mix('MIX', _noise(b, o, 30, 4), (0.2, 0.06, 0.02), (0.36, 0.13, 0.04))
    col = b.mix('MIX', b.math('MAXIMUM', r, b.math('MULTIPLY', st, rust * 0.5)), base, rc)
    col = b.mix('MIX', b.math('MULTIPLY', dark, 0.8), col, (0.07, 0.03, 0.015))
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.2
    col = b.mix('MULTIPLY', 0.5, col, ao.outputs['AO'])
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    b.t.links.new(b.math('ADD', b.math('MULTIPLY', r, 0.5), 0.45), b.bsdf.inputs['Roughness'])
    b.t.links.new(b.math('MULTIPLY', b.math('SUBTRACT', 1.0, r), metal), b.bsdf.inputs['Metallic'])
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.4
    bp.inputs['Distance'].default_value = 0.004
    b.t.links.new(b.math('MULTIPLY', r, _noise(b, o, 40, 6)), bp.inputs['Height'])
    b.link(bp, 0, b.bsdf, 'Normal')
    return m


def boards(name, paint=(0.12, 0.33, 0.33), seed=0.0):
    """Planks in old paint: the grain, the paint worn to grey wood, dirty at the foot."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc, o = _obj(b, seed)
    mp = b.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (30, 30, 1.5)
    b.t.links.new(o, mp.inputs[0])
    gr = b.new('ShaderNodeTexNoise')
    gr.inputs['Scale'].default_value = 3
    gr.inputs['Detail'].default_value = 8
    gr.inputs['Distortion'].default_value = 2.0
    b.link(mp, 0, gr, 'Vector')
    wear = _noise(b, o, 7.0, 8, 0.65, dist=0.4)
    wm = _ramp(b, wear, 0.58, 0.64)
    woodc = b.mix('MULTIPLY', 1.0, (0.2, 0.17, 0.13), _grey(b, b.math('ADD', b.math('MULTIPLY', gr.outputs[0], 0.8), 0.6)))
    pc = b.mix('MULTIPLY', 1.0, paint, _grey(b, b.math('ADD', b.math('MULTIPLY', _noise(b, o, 0.8, 4), 0.6), 0.7)))
    col = b.mix('MIX', wm, pc, woodc)
    sep = b.new('ShaderNodeSeparateXYZ')
    b.t.links.new(tc.outputs['Object'], sep.inputs[0])
    col = b.mix('MULTIPLY', b.math('MULTIPLY', _ramp(b, sep.outputs[2], 0.9, 0.0), 0.7), col, (0.35, 0.3, 0.22))
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.15
    col = b.mix('MULTIPLY', 0.7, col, ao.outputs['AO'])
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.3
    b.t.links.new(b.math('ADD', gr.outputs[0], b.math('MULTIPLY', wm, -0.5)), bp.inputs['Height'])
    b.link(bp, 0, b.bsdf, 'Normal')
    b.bsdf.inputs['Roughness'].default_value = 0.85
    return m


def dirt(name, seed=0.0):
    """The yard: packed reddish-brown earth, dry grass in patches and along the edges, pebbles, damp and oil stains."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc, o = _obj(b, seed)
    n1 = _noise(b, o, 0.35, 6, 0.55)
    n2 = _noise(b, o, 3.0, 8, 0.6)
    n3 = _noise(b, o, 22, 6, 0.6)
    base = b.mix('MIX', n1, (0.2, 0.135, 0.08), (0.27, 0.2, 0.13))
    base = b.mix('MULTIPLY', 1.0, base, _grey(b, b.math('ADD', b.math('MULTIPLY', n3, 0.5), 0.75)))
    # grass: dry and yellow mostly, green where it is damp and shaded
    gm = _ramp(b, b.math('ADD', n2, b.math('MULTIPLY', n1, 0.6)), 0.78, 0.9)
    gc = b.mix('MIX', _noise(b, o, 1.1, 4), (0.17, 0.15, 0.05), (0.06, 0.1, 0.025))
    gc = b.mix('MULTIPLY', 1.0, gc, _grey(b, b.math('ADD', b.math('MULTIPLY', n3, 0.9), 0.5)))
    col = b.mix('MIX', gm, base, gc)
    # pebbles and bits of brick
    vo = b.new('ShaderNodeTexVoronoi')
    vo.inputs['Scale'].default_value = 26
    vo.inputs['Randomness'].default_value = 1.0
    b.t.links.new(o, vo.inputs['Vector'])
    pb = b.math('MULTIPLY', _ramp(b, vo.outputs['Distance'], 0.16, 0.1), _ramp(b, _noise(b, o, 1.5, 3), 0.45, 0.6))
    pcol = b.mix('MIX', vo.outputs['Color'], (0.36, 0.33, 0.29), (0.32, 0.12, 0.06))
    col = b.mix('MIX', pb, col, pcol)
    # damp, dark patches and oil
    dk = _ramp(b, _noise(b, o, 0.6, 6, 0.6, dist=0.4), 0.6, 0.72)
    col = b.mix('MULTIPLY', b.math('MULTIPLY', dk, 0.55), col, (0.25, 0.22, 0.2))
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 1.2
    col = b.mix('MULTIPLY', 0.7, col, b.mix('MIX', ao.outputs['AO'], (0.3, 0.27, 0.22), (1, 1, 1)))
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.5
    bp.inputs['Distance'].default_value = 0.02
    b.t.links.new(b.math('ADD', b.math('MULTIPLY', n2, 0.5), b.math('ADD', b.math('MULTIPLY', pb, 0.6), b.math('MULTIPLY', gm, 0.4))), bp.inputs['Height'])
    b.link(bp, 0, b.bsdf, 'Normal')
    b.bsdf.inputs['Roughness'].default_value = 0.95
    return m


def tiles(name, c1=(0.3, 0.26, 0.2), c2=(0.13, 0.06, 0.04), seed=0.0):
    """The portico's cement tiles (20 cm, two colours in a checker), worn, cracked and dusty."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc, o = _obj(b, seed)
    ck = b.new('ShaderNodeTexChecker')
    ck.inputs['Scale'].default_value = 5.0
    ck.inputs['Color1'].default_value = (*c1, 1)
    ck.inputs['Color2'].default_value = (*c2, 1)
    b.t.links.new(o, ck.inputs['Vector'])
    br = b.new('ShaderNodeTexBrick')
    br.offset = 0.0
    br.inputs['Scale'].default_value = 1.0
    br.inputs['Brick Width'].default_value = 0.2
    br.inputs['Row Height'].default_value = 0.2
    br.inputs['Mortar Size'].default_value = 0.004
    b.t.links.new(o, br.inputs['Vector'])
    col = b.mix('MULTIPLY', 1.0, ck.outputs['Color'], _grey(b, b.math('ADD', b.math('MULTIPLY', br.outputs['Fac'], -0.5), 1.0)))
    worn = _ramp(b, _noise(b, o, 1.2, 8, 0.6), 0.45, 0.7)
    col = b.mix('MIX', b.math('MULTIPLY', worn, 0.8), col, (0.27, 0.24, 0.2))
    col = b.mix('MULTIPLY', 1.0, col, _grey(b, b.math('ADD', b.math('MULTIPLY', _noise(b, o, 30, 6), 0.4), 0.8)))
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 1.0
    col = b.mix('MULTIPLY', 0.6, col, ao.outputs['AO'])
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    b.bsdf.inputs['Roughness'].default_value = 0.6
    return m


def leaves(name, c1, c2, seed=0.0):
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc, o = _obj(b, seed)
    vo = b.new('ShaderNodeTexVoronoi')
    vo.inputs['Scale'].default_value = 14
    b.t.links.new(o, vo.inputs['Vector'])
    col = b.mix('MIX', vo.outputs['Color'], c1, c2)
    col = b.mix('MULTIPLY', 1.0, col, _grey(b, b.math('ADD', b.math('MULTIPLY', vo.outputs['Distance'], -0.9), 1.1)))
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.4
    col = b.mix('MULTIPLY', 0.8, col, ao.outputs['AO'])
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.8
    b.t.links.new(vo.outputs['Distance'], bp.inputs['Height'])
    b.link(bp, 0, b.bsdf, 'Normal')
    b.bsdf.inputs['Roughness'].default_value = 0.6
    return m


def rubble_mat(name):
    """Broken render, brick and mortar in a heap: brick-red and lime-grey bits, dust."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc, o = _obj(b, 3.0)
    vo = b.new('ShaderNodeTexVoronoi')
    vo.inputs['Scale'].default_value = 9
    b.t.links.new(o, vo.inputs['Vector'])
    sel = b.new('ShaderNodeSeparateColor')
    b.t.links.new(vo.outputs['Color'], sel.inputs[0])
    col = b.mix('MIX', _ramp(b, sel.outputs[0], 0.55, 0.6), (0.4, 0.37, 0.32), (0.3, 0.12, 0.07))
    col = b.mix('MIX', _ramp(b, sel.outputs[1], 0.75, 0.8), col, (0.5, 0.42, 0.28))
    col = b.mix('MULTIPLY', 1.0, col, _grey(b, b.math('ADD', b.math('MULTIPLY', vo.outputs['Distance'], -0.8), 1.0)))
    col = b.mix('MIX', _ramp(b, _noise(b, o, 2.0, 5), 0.55, 0.7), col, (0.25, 0.19, 0.13))
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.3
    col = b.mix('MULTIPLY', 0.8, col, ao.outputs['AO'])
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.7
    b.t.links.new(vo.outputs['Distance'], bp.inputs['Height'])
    b.link(bp, 0, b.bsdf, 'Normal')
    b.bsdf.inputs['Roughness'].default_value = 0.95
    return m


def chain(name):
    """The chain-link in the renders: a diamond mesh cut out by alpha (the game draws its own from the same pattern)."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc, o = _obj(b)
    v, sp = _wallvec(b, o)
    mp = b.new('ShaderNodeMapping')
    mp.inputs['Rotation'].default_value = (0, 0, math.radians(45))
    mp.inputs['Scale'].default_value = (1 / 0.05, 1 / 0.05, 1)
    b.t.links.new(v, mp.inputs[0])
    sp2 = b.new('ShaderNodeSeparateXYZ')
    b.link(mp, 0, sp2, 0)
    fx = b.math('ABSOLUTE', b.math('SUBTRACT', b.math('FRACT', sp2.outputs[0]), 0.5))
    fy = b.math('ABSOLUTE', b.math('SUBTRACT', b.math('FRACT', sp2.outputs[1]), 0.5))
    wire = b.math('MAXIMUM', _ramp(b, fx, 0.36, 0.44), _ramp(b, fy, 0.36, 0.44))
    b.t.links.new(wire, b.bsdf.inputs['Alpha'])
    b.bsdf.inputs['Base Color'].default_value = (0.2, 0.19, 0.17, 1)
    b.bsdf.inputs['Metallic'].default_value = 0.6
    b.bsdf.inputs['Roughness'].default_value = 0.5
    try:
        m.surface_render_method = 'DITHERED'
    except Exception:
        pass
    return m


def library():
    L = {}
    # the main block: cream-ochre paint gone grey and black, trim paler; the left wing pale peach; the right wing raw brick and ochre
    L['wallM'] = stucco('wallM', (0.4, 0.29, 0.15), under=(0.42, 0.4, 0.36), peel=0.75, brick=0.5, streak=0.5, crust_amt=0.85, green=0.3, seed=1.0)
    L['trimM'] = stucco('trimM', (0.5, 0.42, 0.27), under=(0.42, 0.41, 0.38), peel=0.45, brick=0.2, streak=0.45, crust_amt=0.9, green=0.2, mottle=0.5, seed=1.5)
    L['trimB'] = stucco('trimB', (0.5, 0.42, 0.27), under=(0.42, 0.41, 0.38), peel=0.45, brick=0.0, streak=0.3, crust_amt=0.9, green=0.2, mottle=0.5, seed=1.6)
    L['ornM'] = stucco('ornM', (0.5, 0.42, 0.27), peel=0.0, brick=0.0, streak=0.2, crust_amt=0.7, bump=0.15, seed=1.7)
    L['revealM'] = stucco('revealM', (0.4, 0.33, 0.22), peel=0.4, brick=0.3, streak=0.2, crust_amt=0.3, seed=1.9)
    L['baseM'] = stucco('baseM', (0.27, 0.26, 0.24), under=(0.34, 0.3, 0.25), peel=0.6, brick=0.6, dirt=1.0, streak=0.3, crust_amt=0.8, green=0.4, seed=2.1)
    L['wallL'] = stucco('wallL', (0.5, 0.33, 0.25), under=(0.48, 0.46, 0.42), peel=0.8, brick=0.45, streak=0.5, crust_amt=0.75, green=0.25, seed=3.0)
    L['trimL'] = stucco('trimL', (0.6, 0.55, 0.45), peel=0.4, brick=0.1, streak=0.4, crust_amt=0.8, seed=3.5)
    L['revealL'] = stucco('revealL', (0.45, 0.34, 0.27), peel=0.3, brick=0.2, crust_amt=0.3, seed=3.7)
    L['wallR'] = stucco('wallR', (0.42, 0.27, 0.13), under=(0.4, 0.37, 0.32), peel=1.6, brick=1.0, streak=0.5, crust_amt=0.7, green=0.3, mottle=0.6, seed=4.0)
    L['trimR'] = stucco('trimR', (0.5, 0.42, 0.3), peel=0.7, brick=0.5, streak=0.4, crust_amt=0.8, seed=4.5)
    L['baseR'] = stucco('baseR', (0.25, 0.23, 0.2), peel=0.8, brick=0.8, dirt=1.0, crust_amt=0.8, green=0.4, seed=4.7)
    L['revealR'] = stucco('revealR', (0.38, 0.28, 0.18), peel=0.8, brick=0.6, crust_amt=0.3, seed=4.9)
    L['wallW'] = stucco('wallW', (0.5, 0.47, 0.4), under=(0.4, 0.38, 0.34), peel=1.0, brick=0.8, dirt=1.0, streak=0.4, crust_amt=0.8, green=0.4, seed=5.0)
    L['brick'] = brickwork('brick', 6.0)
    L['conc'] = concrete('conc', (0.42, 0.43, 0.42), stain=0.9, seed=7.0)
    L['conc_raw'] = concrete('conc_raw', (0.36, 0.35, 0.33), stain=0.6, boards=0.15, seed=7.5)
    L['roof'] = concrete('roof', (0.13, 0.12, 0.11), stain=0.5, seed=8.0, crust_amt=0.3)
    L['soffit'] = stucco('soffit', (0.45, 0.42, 0.35), peel=0.9, brick=0.3, streak=0.0, crust_amt=0.9, green=0.5, seed=8.5)
    L['steps'] = concrete('steps', (0.38, 0.36, 0.32), stain=0.6, seed=9.0)
    L['tile'] = tiles('tile')
    L['wood'] = boards('wood', paint=(0.17, 0.11, 0.06), seed=10.0)           # brown persianas, as in the photo
    L['wood_old'] = boards('wood_old', paint=(0.2, 0.17, 0.12), seed=10.5)
    L['door'] = boards('door', paint=(0.11, 0.07, 0.04), seed=11.0)
    L['door_b'] = boards('door_b', paint=(0.3, 0.5, 0.58), seed=11.5)        # the pale blue door of the left wing
    L['planks'] = boards('planks', paint=(0.12, 0.32, 0.3), seed=12.0)
    L['iron'] = rusty('iron', base=(0.03, 0.03, 0.03), rust=0.4, seed=13.0)
    L['rust'] = rusty('rust', base=(0.05, 0.045, 0.04), rust=0.85, seed=13.5)
    L['steel'] = rusty('steel', base=(0.12, 0.2, 0.16), rust=0.55, seed=14.0, scale=2.0)
    L['tin'] = rusty('tin', base=(0.32, 0.33, 0.33), rust=0.75, seed=15.0, metal=0.5, scale=1.6)
    L['tin2'] = rusty('tin2', base=(0.3, 0.31, 0.31), rust=0.95, seed=15.5, metal=0.4, scale=1.6)
    L['drum_b'] = rusty('drum_b', base=(0.03, 0.08, 0.2), rust=0.6, seed=16.0)
    L['meter'] = rusty('meter', base=(0.3, 0.31, 0.3), rust=0.35, seed=16.5)
    L['car'] = rusty('car', base=(0.3, 0.47, 0.5), rust=0.42, seed=17.0, metal=0.2, scale=1.2)
    L['chrome'] = rusty('chrome', base=(0.55, 0.55, 0.55), rust=0.35, seed=17.5, metal=0.9)
    L['tank'] = concrete('tank', (0.33, 0.33, 0.31), stain=1.0, seed=18.0)
    L['dirt'] = dirt('dirt')
    L['rubble'] = rubble_mat('rubble')
    L['rubble_p'] = rubble_mat('rubble_p')
    L['brick_p'] = brickwork('brick_p', 6.5)
    L['conc_p'] = concrete('conc_p', (0.36, 0.35, 0.33), stain=0.6, seed=7.7)
    L['veg'] = leaves('veg', (0.04, 0.09, 0.02), (0.09, 0.14, 0.03), seed=19.0)
    L['veg2'] = leaves('veg2', (0.1, 0.11, 0.03), (0.16, 0.15, 0.05), seed=19.5)
    L['pole'] = boards('pole', paint=(0.12, 0.09, 0.06), seed=20.0)
    L['tyre'] = simple('tyre', (0.025, 0.024, 0.023), rough=0.9)
    L['lamp_r'] = simple('lamp_r', (0.35, 0.03, 0.02), rough=0.3)
    L['wire'] = simple('wire', (0.015, 0.015, 0.015), rough=0.6)
    L['insul'] = simple('insul', (0.5, 0.48, 0.42), rough=0.3)
    L['bucket'] = rusty('bucket', base=(0.4, 0.06, 0.04), rust=0.4, seed=21.0)
    L['gas'] = rusty('gas', base=(0.45, 0.32, 0.05), rust=0.3, seed=21.5)
    L['glass'] = glass('glass', col=(0.012, 0.014, 0.015))
    L['interior'] = simple('interior', (0.035, 0.03, 0.025), rough=0.95)
    L['curtain'] = simple('curtain', (0.45, 0.42, 0.36), rough=0.95)
    L['chain'] = chain('chain')
    for k, c in (('cloth_w', (0.7, 0.7, 0.66)), ('cloth_r', (0.5, 0.05, 0.04)), ('cloth_b', (0.06, 0.16, 0.38)),
                 ('cloth_y', (0.7, 0.5, 0.1)), ('cloth_p', (0.62, 0.3, 0.4)), ('cloth_g', (0.2, 0.35, 0.25))):
        L[k] = simple(k, c, rough=0.95)
    for k, c in (('sg_red', (0.32, 0.03, 0.025)), ('sg_blue', (0.02, 0.07, 0.26)), ('sg_amber', (0.45, 0.24, 0.03)),
                 ('sg_green', (0.04, 0.2, 0.07)), ('sg_clear', (0.2, 0.23, 0.22))):
        L[k] = stained(k, c)
    return L
