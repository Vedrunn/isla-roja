# Materials: the user's Poly Haven scans (large_sandstone_blocks, seaworn_stone_tiles)
# re-tinted to Havana limestone/stucco, plus wood, glass, mediopunto stained glass, iron.
import bpy, os

TEX = os.environ.get('ISLA_TEX') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'textures')   # the Poly Haven scans, unzipped


def _img(name, kind, noncolor=False):
    d = os.path.join(TEX, name, 'textures')
    for f in os.listdir(d):
        if f'_{kind}_' in f:
            key = f
            if key in bpy.data.images:
                return bpy.data.images[key]
            im = bpy.data.images.load(os.path.join(d, f))
            if noncolor:
                im.colorspace_settings.name = 'Non-Color'
            return im
    raise FileNotFoundError(name + kind)


class NB:
    def __init__(self, mat):
        mat.use_nodes = True
        self.t = mat.node_tree
        self.n = self.t.nodes
        self.n.clear()
        self.out = self.n.new('ShaderNodeOutputMaterial')
        self.bsdf = self.n.new('ShaderNodeBsdfPrincipled')
        self.link(self.bsdf, 0, self.out, 0)

    def new(self, kind, **kw):
        nd = self.n.new(kind)
        for k, v in kw.items():
            setattr(nd, k, v)
        return nd

    def link(self, a, ao, b, bi):
        self.t.links.new(a.outputs[ao], b.inputs[bi])

    def math(self, op, a, b=None, clamp=False):
        m = self.new('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, x in enumerate((a, b)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                m.inputs[i].default_value = x
            else:
                self.t.links.new(x, m.inputs[i])
        return m.outputs[0]

    def mix(self, blend, fac, a, b):
        m = self.new('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        if isinstance(fac, (int, float)):
            m.inputs[0].default_value = fac
        else:
            self.t.links.new(fac, m.inputs[0])
        for sock, x in ((m.inputs[6], a), (m.inputs[7], b)):
            if isinstance(x, tuple):
                sock.default_value = x if len(x) == 4 else (*x, 1)
            else:
                self.t.links.new(x, sock)
        return m.outputs[2]

    def coord(self, scale):
        tc = self.new('ShaderNodeTexCoord')
        mp = self.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (scale, scale, scale)
        self.t.links.new(tc.outputs['Object'], mp.inputs[0])
        return mp.outputs[0]

    def img(self, image, vec, box=True):
        it = self.new('ShaderNodeTexImage', image=image)
        if box:
            it.projection = 'BOX'
            it.projection_blend = 0.25
        self.t.links.new(vec, it.inputs[0])
        return it


def stone(name, tint, scan='large_sandstone_blocks', scale=0.25, var=0.55, grime=0.55,
          rough=0.82, bump=0.35, rust=None, ao_dist=0.35, streak=0.3):
    """Scan albedo -> luminance detail * tint (keeps the scan's weathering, changes the colour)."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    vec = b.coord(scale)
    dif = b.img(_img(scan, 'diff'), vec)
    disp = b.img(_img(scan, 'disp', True), vec)
    lum = b.new('ShaderNodeRGBToBW')
    b.link(dif, 0, lum, 0)
    # detail around 1.0: lum / 0.33 then pulled toward 1 by (1-var)
    d = b.math('DIVIDE', lum.outputs[0], 0.33)
    d = b.math('SUBTRACT', d, 1.0)
    d = b.math('MULTIPLY', d, var)
    d = b.math('ADD', d, 1.0)
    d = b.math('MAXIMUM', d, 0.35)
    col = b.mix('MULTIPLY', 1.0, tint, (1, 1, 1))
    cm = b.new('ShaderNodeCombineColor')
    for i in range(3):
        b.t.links.new(d, cm.inputs[i])
    col = b.mix('MULTIPLY', 1.0, col, cm.outputs[0])
    # a little of the scan's own hue (ochre stains) back in
    col = b.mix('MIX', 0.12, col, dif.outputs[0])
    # large-scale blotchy discolouration (Havana salt air)
    nz = b.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 0.35
    nz.inputs['Detail'].default_value = 6
    tc = b.new('ShaderNodeTexCoord')
    b.link(tc, 'Object', nz, 'Vector')
    blot = b.math('MULTIPLY', b.math('SUBTRACT', nz.outputs[0], 0.5), 1.4)
    blot = b.math('ADD', blot, 0.92)
    cb = b.new('ShaderNodeCombineColor')
    for i in range(3):
        b.t.links.new(blot, cb.inputs[i])
    col = b.mix('MULTIPLY', 1.0, col, cb.outputs[0])
    # vertical rain streaks: noise stretched along z
    if streak > 0:
        sv = b.new('ShaderNodeMapping')
        sv.inputs['Scale'].default_value = (9.0, 9.0, 0.25)
        b.link(tc, 'Object', sv, 0)
        sn = b.new('ShaderNodeTexNoise')
        sn.inputs['Scale'].default_value = 1.0
        sn.inputs['Detail'].default_value = 3
        b.link(sv, 0, sn, 'Vector')
        st = b.math('MULTIPLY', b.math('MAXIMUM', b.math('SUBTRACT', sn.outputs[0], 0.52), 0), streak * 3)
        st = b.math('SUBTRACT', 1.0, st, clamp=True)
        cs = b.new('ShaderNodeCombineColor')
        for i in range(3):
            b.t.links.new(st, cs.inputs[i])
        col = b.mix('MULTIPLY', 1.0, col, cs.outputs[0])
    # grime in crevices (AO)
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = ao_dist
    g = b.math('POWER', ao.outputs['AO'], 1.6)
    g = b.mix('MIX', g, (0.32, 0.28, 0.22), (1, 1, 1))
    col = b.mix('MULTIPLY', grime, col, g)
    height = disp.outputs[0]
    if rust:  # horizontal rustication channels (ground floor), every `rust` metres
        sep = b.new('ShaderNodeSeparateXYZ')
        b.link(tc, 'Object', sep, 0)
        fz = b.math('FRACT', b.math('DIVIDE', sep.outputs[2], rust))
        gr = b.math('ABSOLUTE', b.math('SUBTRACT', fz, 0.5))
        gr = b.math('SMOOTHSTEP' if False else 'MULTIPLY', gr, 2.0)  # 0 centre .. 1 at joint
        ch = b.new('ShaderNodeMapRange')
        ch.inputs['From Min'].default_value = 0.88
        ch.inputs['From Max'].default_value = 0.97
        ch.inputs['To Min'].default_value = 1.0
        ch.inputs['To Max'].default_value = 0.0
        b.t.links.new(gr, ch.inputs['Value'])
        height = b.math('ADD', b.math('MULTIPLY', height, 0.3), b.math('MULTIPLY', ch.outputs[0], 2.2))
        dk = b.new('ShaderNodeMapRange')
        dk.inputs['To Min'].default_value = 0.55
        dk.inputs['To Max'].default_value = 1.0
        b.t.links.new(ch.outputs[0], dk.inputs['Value'])
        cd = b.new('ShaderNodeCombineColor')
        for i in range(3):
            b.t.links.new(dk.outputs[0], cd.inputs[i])
        col = b.mix('MULTIPLY', 1.0, col, cd.outputs[0])
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = bump
    bp.inputs['Distance'].default_value = 0.02
    b.t.links.new(height, bp.inputs['Height'])
    b.link(bp, 0, b.bsdf, 'Normal')
    rr = b.mix('MIX', 0.35, (rough,) * 3, dif.outputs[0])
    rv = b.new('ShaderNodeRGBToBW')
    b.t.links.new(rr, rv.inputs[0])
    b.link(rv, 0, b.bsdf, 'Roughness')
    return m


def tiles(name, tint=(1.0, 0.97, 0.92), scale=0.5, rough=0.7):
    m = bpy.data.materials.new(name)
    b = NB(m)
    vec = b.coord(scale)
    dif = b.img(_img('seaworn_stone_tiles', 'diff'), vec)
    disp = b.img(_img('seaworn_stone_tiles', 'disp', True), vec)
    col = b.mix('MULTIPLY', 1.0, dif.outputs[0], tint)
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.6
    col = b.mix('MULTIPLY', 0.5, col, ao.outputs[0])
    b.t.links.new(col, b.bsdf.inputs['Base Color'])
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.5
    bp.inputs['Distance'].default_value = 0.03
    b.link(disp, 0, bp, 'Height')
    b.link(bp, 0, b.bsdf, 'Normal')
    b.bsdf.inputs['Roughness'].default_value = rough
    return m


def simple(name, col, rough=0.5, metal=0.0, spec=0.5, emit=None, emit_str=0.0):
    m = bpy.data.materials.new(name)
    b = NB(m)
    b.bsdf.inputs['Base Color'].default_value = (*col, 1)
    b.bsdf.inputs['Roughness'].default_value = rough
    b.bsdf.inputs['Metallic'].default_value = metal
    if emit:
        b.bsdf.inputs['Emission Color'].default_value = (*emit, 1)
        b.bsdf.inputs['Emission Strength'].default_value = emit_str
    return m


def wood(name, col, rough=0.55, grain=0.35):
    """Painted/varnished louvre wood with grain and worn edges."""
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc = b.new('ShaderNodeTexCoord')
    mp = b.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (40, 40, 2.5)
    b.link(tc, 'Object', mp, 0)
    nz = b.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 3
    nz.inputs['Detail'].default_value = 8
    nz.inputs['Distortion'].default_value = 2.0
    b.link(mp, 0, nz, 'Vector')
    g = b.math('ADD', b.math('MULTIPLY', b.math('SUBTRACT', nz.outputs[0], 0.5), grain * 2), 1.0)
    cg = b.new('ShaderNodeCombineColor')
    for i in range(3):
        b.t.links.new(g, cg.inputs[i])
    c = b.mix('MULTIPLY', 1.0, col, cg.outputs[0])
    ao = b.new('ShaderNodeAmbientOcclusion', samples=8)
    ao.inputs['Distance'].default_value = 0.08
    c = b.mix('MULTIPLY', 0.7, c, ao.outputs[0])
    b.t.links.new(c, b.bsdf.inputs['Base Color'])
    b.bsdf.inputs['Roughness'].default_value = rough
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.15
    b.link(nz, 0, bp, 'Height')
    b.link(bp, 0, b.bsdf, 'Normal')
    return m


def glass(name, col=(0.02, 0.025, 0.03), rough=0.03):
    m = bpy.data.materials.new(name)
    b = NB(m)
    b.bsdf.inputs['Base Color'].default_value = (*col, 1)
    b.bsdf.inputs['Roughness'].default_value = rough
    b.bsdf.inputs['Specular IOR Level'].default_value = 0.8
    b.bsdf.inputs['Coat Weight'].default_value = 0.6
    b.bsdf.inputs['Coat Roughness'].default_value = 0.02
    return m


def stained(name, col):
    m = bpy.data.materials.new(name)
    b = NB(m)
    b.bsdf.inputs['Base Color'].default_value = (*col, 1)
    b.bsdf.inputs['Roughness'].default_value = 0.08
    b.bsdf.inputs['Emission Color'].default_value = (*col, 1)
    b.bsdf.inputs['Emission Strength'].default_value = 0.06
    b.bsdf.inputs['Coat Weight'].default_value = 0.8
    return m


def asphalt(name):
    m = bpy.data.materials.new(name)
    b = NB(m)
    tc = b.new('ShaderNodeTexCoord')
    nz = b.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 60
    nz.inputs['Detail'].default_value = 10
    b.link(tc, 'Object', nz, 'Vector')
    nz2 = b.new('ShaderNodeTexNoise')
    nz2.inputs['Scale'].default_value = 0.6
    nz2.inputs['Detail'].default_value = 4
    b.link(tc, 'Object', nz2, 'Vector')
    c = b.mix('MULTIPLY', 1.0, (0.11, 0.105, 0.1), nz.outputs['Color'])
    c = b.mix('OVERLAY', 0.5, c, nz2.outputs['Color'])
    b.t.links.new(c, b.bsdf.inputs['Base Color'])
    b.bsdf.inputs['Roughness'].default_value = 0.88
    bp = b.new('ShaderNodeBump')
    bp.inputs['Strength'].default_value = 0.3
    b.link(nz, 0, bp, 'Height')
    b.link(bp, 0, b.bsdf, 'Normal')
    return m


def library(palette):
    P = palette
    L = {}
    L['wall'] = stone('wall', P['wall'], var=0.32, grime=0.45, bump=0.12, scale=0.18, streak=0.35)
    L['stone'] = stone('stone', P['stone'], var=0.5, grime=0.6, bump=0.3, scale=0.25, streak=0.25)
    L['orn'] = stone('orn', P['orn'], var=0.4, grime=0.8, bump=0.15, scale=0.4, ao_dist=0.12, streak=0.15)
    L['rust'] = stone('rust', P['base'], var=0.55, grime=0.6, bump=0.35, scale=0.25, rust=0.5, streak=0.2)
    L['reveal'] = stone('reveal', tuple(c * 0.92 for c in P['wall']), var=0.3, grime=0.6, bump=0.1, scale=0.2, streak=0)
    L['tiles'] = tiles('tiles')
    L['floor'] = tiles('floor', tint=(0.9, 0.78, 0.7), scale=1.2)
    L['wood'] = wood('wood', P['wood'])
    L['wood2'] = wood('wood2', tuple(c * 0.7 for c in P['wood']), rough=0.6)
    L['door'] = wood('door', P['door'], rough=0.5, grain=0.5)
    L['glass'] = glass('glass')
    L['iron'] = simple('iron', (0.025, 0.027, 0.03), rough=0.45, metal=0.6)
    L['interior'] = simple('interior', (0.06, 0.05, 0.04), rough=0.9, emit=(1.0, 0.85, 0.7), emit_str=0.012)
    L['curtain'] = simple('curtain', (0.55, 0.52, 0.46), rough=0.95)
    L['roof'] = stone('roof', (0.55, 0.52, 0.48), var=0.6, grime=0.6, scale=0.3)
    L['asphalt'] = asphalt('asphalt')
    L['curb'] = stone('curb', (0.62, 0.6, 0.56), var=0.5, scale=0.5, streak=0)
    for k, c in (('sg_red', (0.32, 0.03, 0.025)), ('sg_blue', (0.02, 0.07, 0.26)), ('sg_amber', (0.45, 0.24, 0.03)),
                 ('sg_green', (0.04, 0.2, 0.07)), ('sg_clear', (0.2, 0.23, 0.22))):
        L[k] = stained(k, c)
    L['paint_g'] = simple('paint_g', P.get('accent', (0.1, 0.3, 0.2)), rough=0.6)
    return L
