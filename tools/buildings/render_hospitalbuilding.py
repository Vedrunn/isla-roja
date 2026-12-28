# Preview renders of the Hospital Calixto García (hospitalbuilding.py) as the game shows it: the baked colours times the game's maps. Not part of the game.
# usage: blender -b --factory-startup --python-exit-code 1 --python render_hospitalbuilding.py -- <out dir>   (env SHOTS=aerial,front..., LEVEL=0, SCALE=0.5, SAMPLES=16)
import bpy, sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = sys.argv[sys.argv.index('--') + 1]
sys.argv = [sys.argv[0], '--', OUT]
import export_hospitalbuilding as X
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
    me = ob.data; names = [m.name for m in me.materials]
    cols = [1.0] * (len(me.loops) * 4)          # (written in one go: written corner by corner during the bake, every write redoes the normals)
    for tri in me.loop_triangles:
        gm = E.TABLE[names[tri.material_index]][0]
        for li in tri.loops:
            cols[li * 4:li * 4 + 3] = out[gm][at[gm]][3]; at[gm] += 1
    me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', cols)
    for slot in ob.material_slots:
        slot.material = shader(slot.material.name, E.TABLE[slot.material.name][0])
print('TRIS', sum(len(v) for v in out.values()) // 3)
# the ground round the lot: the pavement and the street below the terrace, falling the way the lot does
def plane(name, verts, col):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], [(0, 1, 2, 3)]); ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    m = bpy.data.materials.new(name); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = col; me.materials.append(m)
W = B.WALK
plane('walk', [(-12, -2.6, W(-12)), (B.LA + 12, -2.6, W(B.LA + 12)), (B.LA + 12, 0.2, W(B.LA + 12)), (-12, 0.2, W(-12))], (0.27, 0.25, 0.22, 1))
plane('road', [(-12, -16, W(-12) - 0.18), (B.LA + 12, -16, W(B.LA + 12) - 0.18), (B.LA + 12, -2.6, W(B.LA + 12) - 0.18), (-12, -2.6, W(-12) - 0.18)], (0.045, 0.045, 0.048, 1))
plane('earth', [(-40, -60, -4.3), (B.LA + 40, -60, -4.3), (B.LA + 40, 100, -4.3), (-40, 100, -4.3)], (0.1, 0.11, 0.05, 1))
for x0, x1, y0, y1 in B.LAWNS:
    plane('lawn', [(x0, y0, 0.06), (x1, y0, 0.06), (x1, y1, 0.06), (x0, y1, 0.06)], (0.045, 0.1, 0.022, 1))
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 4.0; sun.data.angle = 0.02
sun.rotation_euler = Vector((0.55, 0.7, -0.75)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(sun)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.5, 0.6, 0.78, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.7
sc.render.engine = 'CYCLES'                                  # (on the processor: far quicker than EEVEE without a graphics card)
sc.cycles.samples = int(os.environ.get('SAMPLES', '24')); sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
sc.view_settings.view_transform = 'AgX'
S = float(os.environ.get('SCALE', '0.6')); sc.render.resolution_x, sc.render.resolution_y = int(1920 * S), int(1080 * S)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
SHOTS = {
    'aerial': ((86.0, -48.0, 40.0), (29.0, 24.0, 1.0), 34), 'front': ((29.0, -52.0, 6.0), (30.0, 10.0, 3.0), 32), 'street': ((2.0, -13.0, -0.6), (30.0, 9.0, 3.0), 24),
    'stair': ((29.0, -11.0, -0.7), (29.0, 14.0, 5.0), 24), 'portico': ((21.0, 3.0, 1.7), (30.0, 16.0, 4.8), 22), 'court': ((26.0, 29.5, 2.2), (31.0, 53.0, 2.8), 18),
    'gallery': ((21.0, 49.0, 1.7), (11.0, 33.0, 4.0), 20), 'ramp': ((70.0, -9.0, 1.4), (52.0, 16.0, 2.0), 26), 'top': ((31.0, -10.0, 95.0), (31.0, 31.0, 0.0), 45),
}
for name in os.environ.get('SHOTS', 'aerial,front,portico').split(','):
    loc, tgt, lens = SHOTS[name]
    cam.location = loc; cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens
    sc.render.filepath = os.path.join(OUT, f'hospital_{name}.png'); bpy.ops.render.render(write_still=True); print('SHOT', name)
