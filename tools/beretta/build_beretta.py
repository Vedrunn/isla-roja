# The player's pistol: the "Beretta M70" by Wallenstain (https://sketchfab.com/3d-models/beretta-m70-22d3a8a523f34d22b8e435cfeaaf4b31, CC BY 4.0), given an old
# finish in Blender (worn, browned bluing on the steel, walnut on the grips) to sit beside the AK-47 and the Tommy gun, and cut into the pieces that move.
#   blender -b --factory-startup --python build_beretta.py -- <stage> <beretta_m70.glb> <work folder> [<assets/guns folder>]
# stages, in this order:  assemble                       -> work/beretta.blend (the gun put together, in cm; x to the muzzle, z up, the shooter's right -y)
#                         masks body | masks mag         -> work/edge_*.png (worn edges and hollows, from the shape)
#                         bake body | bake mag           -> beretta_diff / _nor / _arm.jpg (2048), berettamag_* (1024)   (one map only: add diff, arm or nor; they can run side by side)
#                         export                         -> beretta.bin (IRM1, see src/meshbin.js)
#                         render <name> <az> <el> <back> -> work/<name>.png ; finish -> work/beretta_vintage.blend (with its materials, to open and change)
import bpy, sys, os, math, struct, numpy as np
from mathutils import Matrix, Vector
A = sys.argv[sys.argv.index('--') + 1:]
STAGE = A[0]; WHICH = A[1] if STAGE in ('masks', 'bake') else None
R = A[2:] if WHICH else A[1:]
GLB, WORK = R[0], R[1]; REST = R[2:]
BLEND = os.path.join(WORK, 'beretta.blend')
K = 0.0697                # the model's units to cm: 16.5 cm from the muzzle to the tang, as the real pistol
HAND = 1.1                # in the game it is a tenth larger: the people's hands are big, and would hide a true-size M70
X0 = 9.06                 # the rear of the slide goes to x = 0
SIZE = {'body': 2048, 'mag': 1024}; OUTNAME = {'body': 'beretta', 'mag': 'berettamag'}

# ------------------------------------------------------------------------------------------------ the gun put together
def assemble():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)
    S = bpy.context.scene; g = lambda n: next(o for o in S.objects if o.name.startswith(n) and o.type == 'MESH')
    inv = g('BerettaM70_Base').matrix_world.inverted()
    T = Matrix(((0, -K, 0, X0), (0, 0, -K, 0), (K, 0, 0, 0), (0, 0, 0, 1)))
    seat = g('BerettaM70_Magazine_LP').matrix_world @ g('BerettaM70_Magazine_F').matrix_world.inverted()   # the rounds come from the magazine that lies beside the gun
    parts = {}
    for k, n in dict(body='BerettaM70_Base', mag='BerettaM70_Magazine_LP', slide='BerettaM70_Bolt', hammer='BerettaM70_Hammer', trigger='BerettaM70_Trigger', rounds='32 ACP_F').items():
        o = g(n); me = o.data.copy(); me.transform(T @ inv @ (seat if k == 'rounds' else Matrix()) @ o.matrix_world); parts[k] = me
    for o in list(S.objects): bpy.data.objects.remove(o)
    for k, me in parts.items(): me.name = k; S.collection.objects.link(bpy.data.objects.new(k, me))
    for m, n in (('BerettaM70', 'body'), ('BerettaM70_Magazine', 'mag')):     # name the pictures
        nt = bpy.data.materials[m].node_tree
        for node in nt.nodes:
            if node.type != 'TEX_IMAGE': continue
            to = {l.to_node.type for l in node.outputs[0].links}
            node.image.name = f"{n}_{'nor' if 'NORMAL_MAP' in to else 'arm' if to & {'SEPARATE_COLOR', 'SEPRGB', 'GROUP'} and 'BSDF_PRINCIPLED' not in to else 'diff'}"
    bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    for k in parts: c = np.array([v.co for v in parts[k].vertices]); print('PART', k, c.min(0).round(2), c.max(0).round(2))
    print('IMAGES', [(i.name, i.size[0]) for i in bpy.data.images])

# ------------------------------------------------------------------------------------------------ nodes, written short
class N:
    def __init__(s, mat): s.t = mat.node_tree; s.t.nodes.clear()
    def node(s, kind, **kw):
        n = s.t.nodes.new('ShaderNode' + kind)
        for k, v in kw.items(): setattr(n, k, v)
        return n
    def put(s, sock, v):
        if hasattr(v, 'links'): s.t.links.new(v, sock)
        elif v is not None: sock.default_value = v if not isinstance(v, tuple) or len(v) != 3 or sock.type != 'RGBA' else (*v, 1)
    def m(s, op, a, b=None, c=None, clamp=False):
        n = s.node('Math', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)): s.put(n.inputs[i], v)
        return n.outputs[0]
    def mix(s, k, a, b, mode='MIX'):
        n = s.node('Mix', data_type='RGBA', blend_type=mode); s.put(n.inputs[0], k); s.put(n.inputs[6], a); s.put(n.inputs[7], b); return n.outputs[2]
    def step(s, x, a, b, lo=0., hi=1.):
        n = s.node('MapRange', interpolation_type='SMOOTHSTEP'); s.put(n.inputs[0], x)
        for i, v in enumerate((a, b, lo, hi)): n.inputs[i + 1].default_value = v
        return n.outputs[0]
    def noise(s, vec, scale, detail=4, rough=.55, dist=0.):
        n = s.node('TexNoise'); s.put(n.inputs['Vector'], vec); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = dist; return n.outputs[0]
    def img(s, image, data=False):
        n = s.node('TexImage', image=image)
        if data: image.colorspace_settings.name = 'Non-Color'
        return n.outputs[0]
    def sep(s, c): n = s.node('SeparateColor'); s.put(n.inputs[0], c); return n.outputs
    def mapping(s, vec, rot=(0, 0, 0), scale=(1, 1, 1), loc=(0, 0, 0)):
        n = s.node('Mapping'); s.put(n.inputs[0], vec); n.inputs['Location'].default_value = loc; n.inputs['Rotation'].default_value = rot; n.inputs['Scale'].default_value = scale; return n.outputs[0]

def load(path):
    im = bpy.data.images.load(path, check_existing=True); im.colorspace_settings.name = 'Non-Color'; return im

def vintage(which):
    """The old finish, as a material: dark blued steel gone brown and thin with wear, walnut grips."""
    mat = bpy.data.materials.new('Beretta_vintage_' + which); n = N(mat)
    if mat.node_tree is None: mat.use_nodes = True
    P = n.node('TexCoord').outputs['Object']
    diff, arm = n.img(bpy.data.images[which + '_diff']), n.sep(n.img(bpy.data.images[which + '_arm'], True))
    shape = n.sep(n.img(load(os.path.join(WORK, f'edge_{which}.png')), True)); curv = n.sep(n.img(load(os.path.join(WORK, f'curv_{which}.png')), True))
    dc = n.sep(diff); grip = n.step(arm[2], .62, .3)                                       # no metal here: the grips (and the magazine's foot)
    red = n.step(n.m('SUBTRACT', dc[0], dc[1]), .05, .14)                                     # the safety's red dot stays
    lum = n.m('DIVIDE', n.m('ADD', dc[1], .0001), .2)                                        # the painter's own stains and scratches, about 1
    ridge, hollow = n.step(curv[0], .52, .72), n.step(curv[1], .52, .8)                     # from the normal map: raised rims, engraved lines
    edge, pit = shape[0], shape[1]                                                          # from the shape: outer edges, inner corners
    big, mid, fine = n.noise(P, .55, 5), n.noise(P, 2.3, 6, .6), n.noise(P, 11., 5, .65)
    # ---- steel
    rub = n.m('ADD', n.m('MULTIPLY', n.m('SUBTRACT', mid, .5), 1.5), n.m('MULTIPLY', n.m('SUBTRACT', fine, .5), 1.2))   # wear comes in patches, not as a drawn line
    e = n.m('ADD', edge, n.m('MULTIPLY', rub, .55)); bare = n.m('MULTIPLY', n.step(e, .34, .78), n.step(edge, .06, .3))
    bare = n.m('MAXIMUM', bare, n.m('MULTIPLY', n.m('MULTIPLY', ridge, n.step(fine, .36, .62)), .55))
    scr = None                                                                               # hairline scratches, in two directions
    for rot, sc, seed in (((0, .12, 0), (.35, 9, 26), 0), ((0, -.9, 0), (.5, 9, 24), 7), ((0, .55, 0), (.3, 9, 20), 13)):
        q = n.noise(n.mapping(P, rot, sc, (seed, seed, seed)), 1.6, 2, .5); h = n.m('MULTIPLY', n.step(q, .70, .76), n.step(n.noise(n.mapping(P, loc=(seed, 3, 1)), .8, 2), .46, .62)); scr = h if scr is None else n.m('MAXIMUM', scr, h)
    bare = n.m('MAXIMUM', bare, n.m('MULTIPLY', scr, .2))
    thin = n.step(n.m('ADD', big, n.m('MULTIPLY', edge, .25)), .5, .78)                      # where hands and the holster have thinned the bluing to grey
    brown = n.m('MULTIPLY', n.step(n.m('ADD', mid, n.m('MULTIPLY', pit, .3)), .52, .8), .75)  # and where it has gone plum brown
    blued = n.mix(thin, (.036, .0375, .0405), (.084, .082, .078)); blued = n.mix(brown, blued, (.074, .046, .029))
    blued = n.mix(1., blued, n.m('MINIMUM', n.m('POWER', lum, 1.6), 1.7), 'MULTIPLY')
    dirt = n.m('MAXIMUM', n.m('MULTIPLY', pit, .75), n.m('MULTIPLY', hollow, .9))
    steel = n.mix(bare, blued, (.34, .325, .30)); steel = n.mix(n.m('MULTIPLY', dirt, n.m('SUBTRACT', 1., bare)), steel, (.012, .0095, .007))
    xyz = n.node('SeparateXYZ'); n.put(xyz.inputs[0], P); x, y, z = xyz.outputs; side = n.m('ABSOLUTE', y)
    where = lambda *c: __import__('functools').reduce(lambda a, b: n.m('MULTIPLY', a, b), c)
    text = where(n.m('GREATER_THAN', x, 4.2), n.m('LESS_THAN', x, 12.2), n.m('GREATER_THAN', z, -1.5), n.m('LESS_THAN', z, .12), n.m('GREATER_THAN', side, .8), n.step(lum, .95, .68))
    steel = n.mix(n.m('MULTIPLY', text, .85), steel, (.40, .375, .33))                          # the makers' lettering, its cuts worn bright
    screw = where(n.m('LESS_THAN', x, 2.), n.m('LESS_THAN', z, -4.), n.m('GREATER_THAN', side, .85)); steel = n.mix(n.m('MULTIPLY', screw, n.step(fine, .3, .6, .45, .8)), steel, n.mix(hollow, (.23, .21, .185), (.02, .016, .012)))
    sr = n.m('ADD', .36, n.m('MULTIPLY', n.m('SUBTRACT', fine, .5), .22)); sr = n.m('ADD', sr, n.m('MULTIPLY', brown, .2)); sr = n.m('SUBTRACT', sr, n.m('MULTIPLY', bare, .06)); sr = n.m('ADD', sr, n.m('MULTIPLY', dirt, .3))
    sm = n.m('SUBTRACT', 1., n.m('ADD', n.m('MULTIPLY', brown, .22), n.m('MULTIPLY', dirt, .5)), clamp=True)
    # ---- walnut: the grain runs down the handle, with darker figure and open pores
    Q = n.mapping(P, (0, -.23, 0)); warp = n.noise(n.mapping(Q, scale=(1, 1, .3)), .9, 2)
    W = n.node('VectorMath', operation='ADD'); n.put(W.inputs[0], Q); cx = n.node('CombineXYZ'); n.put(cx.inputs[0], n.m('MULTIPLY', n.m('SUBTRACT', warp, .5), 1.3)); n.put(W.inputs[1], cx.outputs[0]); W = W.outputs[0]
    figure = n.noise(n.mapping(W, scale=(1, .55, .07)), 2.1, 4, .6); grain = n.noise(n.mapping(W, scale=(1, .8, .05)), 8.5, 5, .7); pore = n.step(n.noise(n.mapping(W, scale=(1, 1, .05)), 30., 2, .5), .6, .72)
    tone = n.m('ADD', n.m('MULTIPLY', figure, .58), n.m('MULTIPLY', grain, .42)); ramp = n.node('ValToRGB'); n.put(ramp.inputs[0], tone); cr = ramp.color_ramp; cr.interpolation = 'EASE'
    cr.elements[0].position = .32; cr.elements[0].color = (.026, .0075, .0030, 1); cr.elements[1].position = .70; cr.elements[1].color = (.285, .096, .030, 1)
    for p, c in ((.44, (.082, .0235, .0075, 1)), (.55, (.160, .048, .0145, 1))): q = cr.elements.new(p); q.color = c
    wood = n.mix(n.m('MULTIPLY', pore, .6), n.mix(1., ramp.outputs[0], (.74, .70, .74), 'MULTIPLY'), (.016, .0055, .003))
    worn = n.m('MULTIPLY', n.step(n.m('ADD', edge, n.m('MULTIPLY', rub, .4)), .3, .85), .5); wood = n.mix(worn, wood, (.27, .118, .050))      # rubbed paler at the edges
    wood = n.mix(n.m('MULTIPLY', ridge, .22), wood, (.25, .10, .04))
    wd = n.m('MAXIMUM', n.m('MULTIPLY', pit, .75), n.m('MULTIPLY', hollow, .85)); wood = n.mix(wd, wood, (.012, .005, .0025))                # sweat and dirt in the cuts
    wr = n.m('ADD', .43, n.m('MULTIPLY', n.m('SUBTRACT', fine, .5), .25)); wr = n.m('ADD', wr, n.m('ADD', n.m('MULTIPLY', pore, .14), n.m('MULTIPLY', wd, .28)))
    # ---- together
    col = n.mix(grip, steel, wood); col = n.mix(red, col, (.30, .022, .014))
    rough = n.node('Mix'); n.put(rough.inputs[0], grip); n.put(rough.inputs[2], sr); n.put(rough.inputs[3], wr)
    metal = n.m('MULTIPLY', sm, n.m('SUBTRACT', 1., n.m('MAXIMUM', grip, red)))
    nm = n.node('NormalMap'); n.put(nm.inputs[1], n.img(bpy.data.images[which + '_nor'], True)); nm.inputs[0].default_value = 1.15
    h = n.node('Mix'); n.put(h.inputs[0], grip); n.put(h.inputs[2], n.m('SUBTRACT', n.m('MULTIPLY', fine, .25), n.m('MULTIPLY', scr, .5))); n.put(h.inputs[3], n.m('SUBTRACT', n.m('MULTIPLY', grain, .35), pore))
    bp = n.node('Bump'); bp.inputs['Strength'].default_value = .5; bp.inputs['Distance'].default_value = .008; n.put(bp.inputs['Height'], h.outputs[0]); n.put(bp.inputs['Normal'], nm.outputs[0])
    b = n.node('BsdfPrincipled'); n.put(b.inputs['Base Color'], col); n.put(b.inputs['Roughness'], rough.outputs[0]); n.put(b.inputs['Metallic'], metal); n.put(b.inputs['Normal'], bp.outputs[0])
    out = n.node('OutputMaterial'); n.put(out.inputs[0], b.outputs[0])
    cc = n.node('CombineColor'); cc.inputs[0].default_value = 1; n.put(cc.inputs[1], rough.outputs[0]); n.put(cc.inputs[2], metal); em = n.node('Emission')
    return mat, dict(n=n, bsdf=b, out=out, em=em, diff=col, arm=cc.outputs[0])

OBJ = {'body': ('body', 'slide', 'hammer', 'trigger'), 'mag': ('mag',)}
def cycles(samples):
    S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = samples; S.cycles.use_denoising = False; S.render.bake.margin = 12; S.render.bake.use_clear = False; return S
def bake(objs, image, mats, kind):
    for m in mats:
        t = m.node_tree; tn = t.nodes.get('BAKE') or t.nodes.new('ShaderNodeTexImage'); tn.name = 'BAKE'; tn.image = image; t.nodes.active = tn
    bpy.ops.object.select_all(action='DESELECT')
    for k in objs: bpy.data.objects[k].select_set(True)
    for k in objs: bpy.context.view_layer.objects.active = bpy.data.objects[k]
    bpy.ops.object.bake(type=kind)
def pixels(im): a = np.empty(im.size[0] * im.size[1] * 4, 'f'); im.pixels.foreach_get(a); return a.reshape(im.size[1], im.size[0], 4)
def blur(a, k=1):
    for _ in range(k):
        for ax in (0, 1): a = (np.roll(a, 1, ax) + 2 * a + np.roll(a, -1, ax)) / 4
    return a
def save_png(a, path):
    im = bpy.data.images.new('x', a.shape[1], a.shape[0]); im.colorspace_settings.name = 'Non-Color'; p = np.ones((*a.shape[:2], 4), 'f'); p[..., :a.shape[2]] = a; im.pixels.foreach_set(p.ravel()); im.filepath_raw = path; im.file_format = 'PNG'; im.save()

def masks(which):
    """Worn edges and dirty corners from the shape (rays inside and outside the surface), and rims and engraving from the normal map."""
    bpy.ops.wm.open_mainfile(filepath=BLEND); S = cycles(12); res = SIZE[which] // 2
    for o in S.objects: o.hide_render = o.name not in OBJ[which]
    m = bpy.data.materials.new('mask'); n = N(m); cc = n.node('CombineColor')
    for i, (inside, d) in enumerate(((True, .11), (False, .22))):
        ao = n.node('AmbientOcclusion', inside=inside, only_local=True, samples=6); ao.inputs['Distance'].default_value = d; n.put(cc.inputs[i], n.m('SUBTRACT', 1., ao.outputs['AO']))
    em = n.node('Emission'); n.put(em.inputs[0], cc.outputs[0]); out = n.node('OutputMaterial'); n.put(out.inputs[0], em.outputs[0])
    for k in OBJ[which]: d = bpy.data.objects[k].data; d.materials.clear(); d.materials.append(m)
    im = bpy.data.images.new('edge', res, res, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; bake(OBJ[which], im, [m], 'EMIT')
    a = blur(pixels(im)[..., :3].copy(), 1); print('EDGE', [np.percentile(a[..., c], (50, 90, 98)).round(3) for c in (0, 1)])
    a[..., 0] = np.clip((a[..., 0] - .08) / .42, 0, 1); a[..., 1] = np.clip((a[..., 1] - .10) / .6, 0, 1); save_png(a, os.path.join(WORK, f'edge_{which}.png'))
    src = pixels(bpy.data.images[which + '_nor']); f = src.shape[0] // SIZE[which]; q = src[..., :2] * 2 - 1; q = q.reshape(SIZE[which], f, SIZE[which], f, 2).mean((1, 3))
    div = lambda q: (np.roll(q[..., 0], -1, 1) - np.roll(q[..., 0], 1, 1) + np.roll(q[..., 1], -1, 0) - np.roll(q[..., 1], 1, 0)) / 2
    c = blur(div(blur(q, 1))[..., None], 1)[..., 0]; s = np.percentile(np.abs(c), 97) * 2.2; print('CURV scale', s)
    save_png(np.stack([np.clip(.5 + c / s / 2, 0, 1), np.clip(.5 - c / s / 2, 0, 1), c * 0], -1), os.path.join(WORK, f'curv_{which}.png'))

def bake_set(which, dest, kinds=()):
    bpy.ops.wm.open_mainfile(filepath=BLEND); S = cycles(4); mat, h = vintage(which); n = h['n']
    for o in S.objects: o.hide_render = o.name not in OBJ[which]
    for k in OBJ[which]: d = bpy.data.objects[k].data; d.materials.clear(); d.materials.append(mat)
    for kind in kinds or ('diff', 'arm', 'nor'):
        im = bpy.data.images.new('out_' + kind, SIZE[which], SIZE[which]); im.colorspace_settings.name = 'sRGB' if kind == 'diff' else 'Non-Color'
        im.generated_color = {'diff': (.2, .2, .2, 1), 'arm': (1, .5, .5, 1), 'nor': (.5, .5, 1, 1)}[kind]
        if kind == 'nor': n.put(h['out'].inputs[0], h['bsdf'].outputs[0])
        else: n.put(h['em'].inputs[0], h[kind]); n.put(h['out'].inputs[0], h['em'].outputs[0])
        bake(OBJ[which], im, [mat], 'NORMAL' if kind == 'nor' else 'EMIT')
        im.filepath_raw = os.path.join(dest, f'{OUTNAME[which]}_{kind}.jpg'); im.file_format = 'JPEG'; im.save(quality=92); print('BAKED', which, kind, flush=True)

# ------------------------------------------------------------------------------------------------ the mesh for the game
def export(dest):
    """Groups: 0 body, 1 magazine, 2 slide, 3 hammer, 4 trigger, 5 the rounds' brass, 6 their bullets. Game frame: (x, z, -y). The normals are the corner normals the normal map was made for."""
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    tex = bpy.data.objects['rounds'].data.materials[0].node_tree; dif = next(n.image for n in tex.nodes if n.type == 'TEX_IMAGE' and any(l.to_node.type == 'BSDF_PRINCIPLED' or l.to_socket.name == 'Base Color' for l in n.outputs[0].links)); px = pixels(dif)
    pos, nor, uvs, idx, groups = [], [], [], [], []
    def add(me, keep):
        me.calc_loop_triangles(); uv = me.uv_layers[0].data; cn = me.corner_normals; seen = {}; start = len(idx)
        for t in me.loop_triangles:
            if not keep(t, uv): continue
            for l in t.loops:
                v = me.loops[l].vertex_index; u = uv[l].uv; q = cn[l].vector; key = (v, round(u[0], 5), round(u[1], 5), round(q[0], 2), round(q[1], 2), round(q[2], 2))
                if key not in seen: c = me.vertices[v].co; seen[key] = len(pos); pos.append((c.x * HAND, c.z * HAND, -c.y * HAND)); nor.append((q.x, q.z, -q.y)); uvs.append((u[0], u[1]))
                idx.append(seen[key])
        groups.append((start, len(idx) - start, len(groups)))
    def copper(t, uv): u = sum((uv[l].uv for l in t.loops), Vector((0, 0))) / 3; c = px[int(u[1] % 1 * px.shape[0]) % px.shape[0], int(u[0] % 1 * px.shape[1]) % px.shape[1]]; return c[1] < .66 * c[0]
    for k in ('body', 'mag', 'slide', 'hammer', 'trigger'): add(bpy.data.objects[k].data, lambda t, uv: True)
    add(bpy.data.objects['rounds'].data, lambda t, uv: not copper(t, uv)); add(bpy.data.objects['rounds'].data, copper)
    with open(os.path.join(dest, 'beretta.bin'), 'wb') as f:
        f.write(b'IRM1' + struct.pack('<III', len(pos), len(idx), len(groups))); [f.write(struct.pack('<III', *g)) for g in groups]
        for a, t in ((pos, '<f4'), (nor, '<f4'), (uvs, '<f4'), (idx, '<u4')): f.write(np.array(a, t).tobytes())
    print('MESH verts', len(pos), 'tris', len(idx) // 3, 'groups', [g[1] // 3 for g in groups], 'cm', np.min(pos, 0).round(2), np.max(pos, 0).round(2))

# ------------------------------------------------------------------------------------------------ pictures of the finished model
def dress():
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    for w in OBJ:
        mat, _ = vintage(w)
        for k in OBJ[w]: d = bpy.data.objects[k].data; d.materials.clear(); d.materials.append(mat)
def render(name, az, el, back, res=1000):
    dress(); S = cycles(20); S.cycles.use_denoising = True; S.render.resolution_x = res; S.render.resolution_y = int(res * .72); S.view_settings.view_transform = 'AgX'
    bpy.data.objects['slide'].location.x = -back; bpy.data.objects['rounds'].hide_render = False
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.30, .28, .26, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .9
    for loc, e, size, col in (((20, -50, 60), 60000, 40, (1, .93, .82)), ((-60, -30, 10), 22000, 30, (.8, .88, 1)), ((30, 60, 40), 60000, 40, (1, .95, .88)), ((0, -20, -60), 9000, 50, (1, .85, .7))):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = size; l.color = col; o = bpy.data.objects.new('l', l); o.location = loc; o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); S.collection.objects.link(o)
    cd = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cd); S.collection.objects.link(co); S.camera = co; cd.type = 'ORTHO'; cd.ortho_scale = 19; d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    co.location = Vector((6.2 - back * .4, 0, -4.8)) + d * 80; co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); S.render.filepath = os.path.join(WORK, name + '.png'); bpy.ops.render.render(write_still=True)

if STAGE == 'assemble': assemble()
elif STAGE == 'masks': masks(WHICH)
elif STAGE == 'bake': bake_set(WHICH, REST[0], REST[1:])
elif STAGE == 'export': export(REST[0])
elif STAGE == 'render': render(REST[0], float(REST[1]), float(REST[2]), float(REST[3]))
elif STAGE == 'finish': dress(); bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, 'beretta_vintage.blend'))
