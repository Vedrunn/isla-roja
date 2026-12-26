# Preview renders of La Comandancia (building19.py) as the game shows it: the baked colours times the game's maps. Not part of the game.
# usage: blender -b --factory-startup --python-exit-code 1 --python render19.py -- <out dir>   (env SHOTS=front,hall..., LEVEL=0, SCALE=0.5, SAMPLES=16)
import bpy, sys, os, math
os.environ['KEEPCOL'] = '1'
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = sys.argv[sys.argv.index('--') + 1]
sys.argv = [sys.argv[0], '--', OUT]
import export19 as X
from mathutils import Vector
E, B = X.E, X.B
TEX = os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.makedirs(OUT, exist_ok=True)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
sc = bpy.context.scene
LEVEL = int(os.environ.get('LEVEL', '0'))
MAPS = {0: ('ashlar', 0.5308), 7: ('dressed', 0.6337), 9: ('nave_timber', 0.1227), 10: ('stucco', 0.644), 1: ('nave_paint', 0.2702), 2: ('nave_metal', 0.1972), 11: ('nave_cloth', 0.2016)}


def shader(name, gm):
    m = bpy.data.materials.new('R_' + name); m.use_nodes = True
    nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
    bs.inputs['Roughness'].default_value = {0: 0.9, 7: 0.84, 9: 0.62, 1: 0.68, 2: 0.55, 11: 0.97, 3: 0.05, 4: 0.12, 5: 0.95}.get(gm, 0.9)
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


M, obs, top, solids = X.make(LEVEL)
# (the baked colours, the rooms' lamps with them, put back on the corners in the order the bake made them)
out = X.bake(obs, top, LEVEL)
at = {gm: 0 for gm in out}
for ob in obs:
    me = ob.data; ca = me.color_attributes['Col']; names = [m.name for m in me.materials]
    for tri in me.loop_triangles:
        gm = E.TABLE[names[tri.material_index]][0]
        for li in tri.loops:
            c = out[gm][at[gm]][3]; at[gm] += 1
            ca.data[li].color = (c[0], c[1], c[2], 1.0)
    for slot in ob.material_slots:
        slot.material = shader(slot.material.name, E.TABLE[slot.material.name][0])
print('TRIS', sum(len(v) for v in out.values()) // 3)
bpy.ops.mesh.primitive_plane_add(size=1, location=(B.LA / 2, 0, -0.03)); g = bpy.context.object; g.scale = (120, 90, 1)
m = bpy.data.materials.new('g'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.2, 0.19, 0.17, 1); g.data.materials.append(m)
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 4.0; sun.data.angle = 0.02
sun.rotation_euler = Vector((0.55, 0.7, -0.75)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(sun)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.5, 0.6, 0.78, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.7
sc.render.engine = 'BLENDER_EEVEE'
sc.eevee.taa_render_samples = int(os.environ.get('SAMPLES', '16'))
sc.view_settings.view_transform = 'AgX'
S = float(os.environ.get('SCALE', '0.6')); sc.render.resolution_x, sc.render.resolution_y = int(1920 * S), int(1080 * S)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
SHOTS = {
    'front': ((13.0, -20.0, 3.2), (13.2, 0.0, 5.3), 25), 'street': ((36.0, -16.0, 1.8), (17.0, 0.0, 5.0), 24), 'left': ((-13.0, -17.0, 3.0), (10.0, 2.0, 5.0), 26), 'door': ((15.8, -9.0, 1.7), (12.8, 0.0, 4.4), 24),
    'hall': ((14.2, 1.0, 1.75), (11.2, 11.0, 1.5), 17), 'back': ((9.8, 13.6, 1.8), (15.6, 2.0, 1.4), 16), 'cells': ((12.6, 9.0, 1.7), (6.5, 5.6, 1.4), 18), 'office': ((19.6, 11.6, 1.75), (24.0, 4.0, 1.1), 16),
    'rack': ((20.4, 9.5, 1.7), (23.4, 15.4, 1.1), 20), 'yard': ((27.0, -9.0, 5.5), (34.5, 9.0, 0.8), 22), 'yard2': ((38.6, 1.4, 1.8), (27.0, 11.0, 2.4), 18), 'desk': ((12.4, 7.9, 1.75), (12.6, 13.0, 1.6), 24), 'top': ((50.0, -22.0, 24.0), (18.0, 6.0, 4.0), 30),
}
for name in os.environ.get('SHOTS', 'front,door,hall').split(','):
    loc, tgt, lens = SHOTS[name]
    cam.location = loc; cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens
    sc.render.filepath = os.path.join(OUT, f'station_{name}.png'); bpy.ops.render.render(write_still=True); print('SHOT', name)
