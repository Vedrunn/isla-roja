"""One car's cabin as a Blender file: a collection for each level of detail, an object for each piece that moves (cabin, driver's door, steering wheel, needles), one material for each surface,
painted textures beside it (textures/, written by `tex.py png <folder>`), and the car's own body as a wire reference. Called by build.py -- <car> blend <folder>.

What the game's shader reads is in attributes: `tint` (the colour of the trim), `ao` (how open the corner is close by) and `sky` (how much of the sky it sees through the windows).
"""
import os
import bpy
import numpy as np
from kit import SLOTS
from layers import LAYERS, DIAL
OWN = {'chrome': '#cfccc2', 'rubber': '#24221f', 'black': '#151413', 'lit': '#ffffff', 'print': '#ffffff', 'metal': '#a9a69b', 'red': '#c4361f', 'under': '#0f0e0d', 'mirror': '#e4e6e6'}
PAINT = {'sedan': ('#8f3a34', '#e6dcc4'), 'coupe': ('#4f8f8c', '#e8e0cc'), 'cabrio': ('#8c2f33', '#e8dfc8'), 'taxi': ('#b9973e', '#2b2926'), 'muscle': ('#a5542f', '#1c1b1a'), 'volga': ('#6f7f6a', '#d8d0b8'),
         'chevy': ('#5f86a0', '#e6e0d0'), 'police': ('#2f3338', '#e6e2d6'), 'm715': ('#565c42', '#565c42')}


def rgb(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def turn(P):                                                    # the game's x left, y up, z forward -> Blender's z up, the car looking along -y
    return np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)


def material(name, tex, metal, dial=False):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    t = m.node_tree
    n, l = t.nodes, t.links
    b = next(q for q in n if q.type == 'BSDF_PRINCIPLED')

    def image(f, space, x, y):
        i = n.new('ShaderNodeTexImage')
        i.image = bpy.data.images.load(os.path.join(tex, f), check_existing=True)
        i.image.colorspace_settings.name = space
        i.location = (x, y)
        return i
    if dial:
        l.new(image('dials.webp', 'sRGB', -500, 300).outputs[0], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = 0.35
        return m
    c, r, k = image(name + '_colour.png', 'Non-Color', -800, 300), image(name + '_roughness.png', 'Non-Color', -500, 0), image(name + '_normal.png', 'Non-Color', -800, -300)
    a = n.new('ShaderNodeVertexColor')
    a.layer_name, a.location = 'tint', (-800, 520)
    x, s = n.new('ShaderNodeVectorMath'), n.new('ShaderNodeVectorMath')
    x.operation, s.operation, x.location, s.location = 'MULTIPLY', 'SCALE', (-500, 400), (-300, 400)
    s.inputs['Scale'].default_value = 2.0
    l.new(c.outputs[0], x.inputs[0]), l.new(a.outputs[0], x.inputs[1]), l.new(x.outputs[0], s.inputs[0]), l.new(s.outputs[0], b.inputs['Base Color'])
    l.new(r.outputs[0], b.inputs['Roughness'])
    q = n.new('ShaderNodeNormalMap')
    q.location = (-500, -300)
    l.new(k.outputs[0], q.inputs['Color']), l.new(q.outputs[0], b.inputs['Normal'])
    b.inputs['Metallic'].default_value = 0.92 if metal else 0.0
    return m


def save(model, cab, lods, folder):
    tex = os.path.join(folder, 'textures')
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)
    root, mats = bpy.context.scene.collection, {}
    trim, (p1, p2) = cab.meta['trims'][0], PAINT[model]
    pick = {'paint1': p1, 'paint2': p2}
    table = np.array([rgb(pick.get(h, h)) for h in (trim.get(s) or OWN.get(s) or pick.get(s) or '#808080' for s in SLOTS)])
    for k, items in enumerate(lods):
        col = bpy.data.collections.new('LOD%d' % k)
        root.children.link(col)
        parts = {}
        for it in items:
            parts.setdefault(it['part'], []).append(it)
        for part, its in parts.items():
            use = sorted({i['layer'] for i in its})
            P, N = np.concatenate([i['P'] for i in its]), np.concatenate([i['N'] for i in its])
            uv, o, T, M = np.concatenate([i['uv'] for i in its]), 0, [], []
            for i in its:
                T.append(i['T'] + o)
                M.append(np.full(len(i['T']), use.index(i['layer'])))
                o += len(i['P'])
            T, M = np.concatenate(T), np.concatenate(M)
            used, inv = np.unique(T, return_inverse=True)
            tint = np.concatenate([np.tile(table[i['slot']], (len(i['P']), 1)) for i in its])
            who, first, back = np.unique(np.round(np.concatenate([P[used], N[used] * 0.1, uv[used] * 0.1, tint[used] * 0.1], 1) * 20000).astype(np.int64), axis=0, return_index=True, return_inverse=True)
            used, T = used[first], back.reshape(-1)[inv.reshape(-1, 3)]
            ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])
            T, M = T[ok], M[ok]
            me = bpy.data.meshes.new('%s_%s_LOD%d' % (model, part.replace(':', '_'), k))
            me.from_pydata(turn(P[used]).tolist(), [], T.tolist())
            for l in use:
                name = 'dials' if l == DIAL else LAYERS[l][0]
                if l not in mats:
                    mats[l] = material(name, tex, l != DIAL and LAYERS[l][2], l == DIAL)
                me.materials.append(mats[l])
            me.polygons.foreach_set('material_index', M.astype(np.int32))
            U = uv[used] * (1, -1) + (0, 1)
            me.uv_layers.new(name='UVMap').data.foreach_set('uv', U[T.reshape(-1)].astype(np.float32).ravel())
            me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.concatenate([tint[used], np.ones((len(used), 1))], 1).astype(np.float32).ravel())
            for a in ('ao', 'sky'):
                if a in its[0]:
                    me.attributes.new(a, 'FLOAT', 'POINT').data.foreach_set('value', np.concatenate([i[a] for i in its])[used].astype(np.float32))
            me.validate()
            me.normals_split_custom_set_from_vertices(turn(N[used]).tolist())
            ob = bpy.data.objects.new(me.name, me)
            if part.startswith('n:'):                            # (a needle turns about its own axis)
                at = np.array(cab.meta['needles'][part[2:]]['at'])
                me.transform(__import__('mathutils').Matrix.Translation(-__import__('mathutils').Vector(turn(at[None])[0])))
                ob.location = turn(at[None])[0]
            col.objects.link(ob)
        if k:
            bpy.context.view_layer.layer_collection.children[col.name].hide_viewport = True
            col.hide_render = True
    ref = bpy.data.collections.new('car body (reference, not exported)')
    root.children.link(ref)
    for name, S in (('body', cab.shell.solid), ('glass', cab.shell.glass)):
        me = bpy.data.meshes.new('%s_%s_reference' % (model, name))
        me.from_pydata(turn(S.reshape(-1, 3)).tolist(), [], np.arange(len(S) * 3).reshape(-1, 3).tolist())
        ob = bpy.data.objects.new(me.name, me)
        ob.display_type, ob.hide_render, ob.hide_select = 'WIRE', True, True
        ref.objects.link(ob)
    bpy.context.view_layer.layer_collection.children[ref.name].hide_viewport = True
    s = bpy.context.scene
    s.unit_settings.system = 'METRIC'
    path = os.path.join(folder, model + '_interior.blend')
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True, relative_remap=True)
    for ob in list(ref.objects):                                 # (the export is the cabin alone)
        bpy.data.objects.remove(ob, do_unlink=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(folder, 'export', model + '_interior.glb'), export_format='GLB', use_visible=False, export_image_format='WEBP', export_attributes=False, export_vertex_color='ACTIVE') if os.path.isdir(os.path.join(folder, 'export')) else None
    print('%s: %s, %d KB' % (model, os.path.basename(path), os.path.getsize(path) // 1024))
