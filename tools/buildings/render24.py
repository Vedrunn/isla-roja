# Preview of the Banco Nacional (building24.py) as the game shows it: the baked colours times the game's maps. Not part of the game.
# usage: blender -b --factory-startup --python-exit-code 1 --python render24.py -- <out dir>   (env SHOTS=front,hall..., LEVEL=0)
# In a running Blender: import render24; render24.scene(level) puts the bank and its cameras in the open scene, to look round it.
import bpy, sys, os, math
os.environ['KEEPCOL'] = '1'
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import export24 as X
from mathutils import Vector
E, B = X.E, X.B
TEX = os.path.join(HERE, '..', '..', 'assets', 'buildings')
MAPS = {0: ('ashlar', 0.5308), 7: ('dressed', 0.6337), 9: ('nave_timber', 0.1227), 10: ('stucco', 0.644), 1: ('nave_paint', 0.2702), 2: ('nave_metal', 0.1972), 11: ('nave_cloth', 0.2016)}
SHOTS = {
    'front': ((11.0, -24.0, 3.4), (11.0, 2.0, 7.0), 30), 'street': ((34.0, -18.0, 1.8), (12.0, 2.0, 6.0), 26), 'left': ((-14.0, -15.0, 3.0), (8.0, 4.0, 5.5), 28),
    'door': ((14.6, -8.0, 1.7), (10.6, 2.0, 3.6), 22), 'hall': ((18.6, 3.2, 2.1), (6.0, 11.0, 1.6), 17), 'counter': ((11.6, 6.4, 1.75), (8.0, 12.0, 1.5), 22),
    'tellers': ((20.6, 12.4, 1.75), (6.0, 13.2, 1.3), 18), 'office': ((6.9, 14.5, 1.75), (2.6, 18.6, 1.1), 16), 'vault': ((11.0, 14.3, 1.8), (11.2, 19.0, 1.0), 16),
    'guards': ((15.4, 14.5, 1.8), (20.6, 18.4, 1.1), 16), 'alley': ((24.0, -6.0, 3.2), (23.2, 12.0, 1.4), 24), 'top': ((44.0, -22.0, 26.0), (12.0, 9.0, 4.0), 32),
}


def shader(name, gm):
    m = bpy.data.materials.new('R_' + name); m.use_nodes = True
    nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
    bs.inputs['Roughness'].default_value = {0: 0.9, 7: 0.6, 9: 0.6, 1: 0.68, 2: 0.45, 11: 0.97, 3: 0.05, 4: 0.12, 5: 0.95}.get(gm, 0.9)
    if gm == 2:
        bs.inputs['Metallic'].default_value = 0.4
    if gm in MAPS:
        base, mean = MAPS[gm]; s = 1 / E.TILE[gm]
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (s, s, s)
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        ims = []
        for suf in ('_diff.jpg', '_nor.jpg'):
            ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = bpy.data.images.load(os.path.join(TEX, base + suf), check_existing=True); ti.projection = 'BOX'; ti.projection_blend = 0.05
            nt.links.new(mp.outputs['Vector'], ti.inputs['Vector']); ims.append(ti)
        ims[1].image.colorspace_settings.name = 'Non-Color'
        last = ca.outputs['Color']
        for src in (ims[0].outputs['Color'], None):
            mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
            nt.links.new(last, mul.inputs[6])
            if src:
                nt.links.new(src, mul.inputs[7])
            else:
                mul.inputs[7].default_value = (1 / mean, 1 / mean, 1 / mean, 1)
            last = mul.outputs[2]
        nt.links.new(last, bs.inputs['Base Color'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(ims[1].outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    else:
        nt.links.new(ca.outputs['Color'], bs.inputs['Base Color'])
        if gm == 4:
            nt.links.new(ca.outputs['Color'], bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = 1.0
    return m


def paint(obs, out):
    """The baked colours back on the corners in the order the bake made them, and a preview shader on every material."""
    at = {gm: 0 for gm in out}
    done = {}
    for ob in obs:
        me = ob.data; ca = me.color_attributes['Col']; names = [m.name for m in me.materials]
        for tri in me.loop_triangles:
            gm = E.TABLE[names[tri.material_index]][0]
            for li in tri.loops:
                c = out[gm][at[gm]][3]; at[gm] += 1
                ca.data[li].color = (c[0], c[1], c[2], 1.0)
        for slot in ob.material_slots:
            k = slot.material.name
            if k not in done:
                done[k] = shader(k, E.TABLE[k][0])
            slot.material = done[k]


def scene(level=0):
    """The bank (and the vault door, open a crack, and the money) in the open scene, with a sun, a sky and a camera for each shot."""
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    col = bpy.data.collections.get('Banco Nacional') or bpy.data.collections.new('Banco Nacional')
    if col.name not in [c.name for c in sc.collection.children]:
        sc.collection.children.link(col)
    M, obs, top, solids = X.make(level)
    out = X.bake(obs, top, level)
    paint(obs, out)
    tris = sum(len(v) for v in out.values()) // 3
    extras = []
    E.geo.Q['lathe'] = 1.0; E.H.LOD['far'] = E.H.LOD['box'] = False; E.parts.LOD['far'] = False
    for name, build, spots in (('bank_door', B.door, [(B.HINGE[0], B.HINGE[1], 0.0, -math.radians(100))]),
                               ('bank_wheel', B.wheel, [(B.HINGE[0] + B.HUB[0] * math.cos(-math.radians(100)), B.HINGE[1] + B.HUB[0] * math.sin(-math.radians(100)), B.HUB[1], -math.radians(100))]),
                               ('bank_sack', B.sack, [(x, y, 0.0, 0.0) for x, y in B.SACKS]),
                               ('bank_cash', B.cash, [(x, y, 0.86, math.pi / 2) for x, y in B.STACKS])):
        E.H.HANGARS[name] = dict(seed=202, doors='')
        po = E.to_objects(name, build(), 'near')
        pout = E.bake(po, name, 4.0, rays=8, sky_rays=8, dist=0.4)
        paint(po, pout)
        for k, (x, y, z, a) in enumerate(spots):
            for ob in po:
                o = ob if k == 0 else ob.copy()
                o.location = (x, y, z); o.rotation_euler = (0, 0, a)
                extras.append(o)
    for o in obs + extras:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        col.objects.link(o)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(B.LA / 2, 0, -0.03)); g = bpy.context.object; g.scale = (120, 90, 1); g.name = 'ground'
    m = bpy.data.materials.new('g'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.2, 0.19, 0.17, 1); g.data.materials.append(m)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 4.0; sun.data.angle = 0.02
    sun.rotation_euler = Vector((0.55, 0.7, -0.75)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(sun)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.5, 0.6, 0.78, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.7
    sc.render.engine = 'BLENDER_EEVEE'
    sc.eevee.taa_render_samples = int(os.environ.get('SAMPLES', '16'))
    sc.view_settings.view_transform = 'AgX'
    S = float(os.environ.get('SCALE', '0.6')); sc.render.resolution_x, sc.render.resolution_y = int(1920 * S), int(1080 * S)
    cams = {}
    for name, (loc, tgt, lens) in SHOTS.items():
        cam = bpy.data.objects.new('cam_' + name, bpy.data.cameras.new('cam_' + name)); col.objects.link(cam)
        cam.location = loc; cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens
        cams[name] = cam
    sc.camera = cams['front']
    return tris, cams


def shoot(cams, names, outdir):
    sc = bpy.context.scene
    os.makedirs(outdir, exist_ok=True)
    for name in names:
        sc.camera = cams[name]
        sc.render.filepath = os.path.join(outdir, f'bank_{name}.png'); bpy.ops.render.render(write_still=True); print('SHOT', name)


if __name__ == '__main__':
    out = sys.argv[sys.argv.index('--') + 1]
    tris, cams = scene(int(os.environ.get('LEVEL', '0')))
    print('TRIS', tris)
    shoot(cams, os.environ.get('SHOTS', 'front,door,hall').split(','), out)
