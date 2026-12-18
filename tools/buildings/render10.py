# Preview renders of Buildings 10, 11, 12 side by side as the game shows them: the exporter's baked colours (AO + weathering) times the
# stucco / brick maps on the same axis-plane mapping. Not part of the game.
# usage: blender -b --factory-startup --python-exit-code 1 --python render10.py -- <out dir> [<texture dir>]
#   env SHOTS=street,left,right,up,void  LEVEL=0  SCALE=0.6  SAMPLES=24
import bpy, sys, os, math
os.environ['KEEPCOL'] = '1'
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, 'renders')
TEX = argv[1] if len(argv) > 1 else os.path.join(HERE, '..', '..', 'assets', 'buildings')
sys.argv = [sys.argv[0], '--', OUT]
import export10 as E
from mathutils import Vector

os.makedirs(OUT, exist_ok=True)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
LEVEL = int(os.environ.get('LEVEL', '0'))
sc = bpy.context.scene


def img(name):
    p = os.path.join(TEX, name)
    if not os.path.exists(p):
        p = os.path.join(OUT, name)
    return bpy.data.images.load(p, check_existing=True)


ST_D, ST_N = img('stucco_diff.jpg'), img('stucco_nor.jpg')
BR_D, BR_N = img('brick_diff.jpg'), img('brick_nor.jpg')
for im in (ST_N, BR_N):
    im.colorspace_settings.name = 'Non-Color'
MEANS = {0: 0.82, 7: 0.1909}


def shader(name, gm):
    m = bpy.data.materials.new('R_' + name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes['Principled BSDF']
    ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
    rough = {0: 0.9, 7: 0.85, 1: 0.6, 2: 0.5, 3: 0.05, 4: 0.12, 5: 0.95}.get(gm, 0.8)
    bs.inputs['Roughness'].default_value = rough
    if gm == 2:
        bs.inputs['Metallic'].default_value = 0.55
    if gm in (0, 7):
        tc = nt.nodes.new('ShaderNodeTexCoord')
        mp = nt.nodes.new('ShaderNodeMapping')
        s = 1 / E.BRICK_TILE if gm == 7 else E.UVS
        mp.inputs['Scale'].default_value = (s, s, s)
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = BR_D if gm == 7 else ST_D; ti.projection = 'BOX'; ti.projection_blend = 0.05
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = BR_N if gm == 7 else ST_N; tn.projection = 'BOX'; tn.projection_blend = 0.05
        for t in (ti, tn):
            nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
        mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
        nt.links.new(ca.outputs['Color'], mul.inputs[6]); nt.links.new(ti.outputs['Color'], mul.inputs[7])
        k = nt.nodes.new('ShaderNodeMix'); k.data_type = 'RGBA'; k.blend_type = 'MULTIPLY'; k.inputs['Factor'].default_value = 1.0
        g = 1 / MEANS[gm]
        k.inputs[7].default_value = (g, g, g, 1)
        nt.links.new(mul.outputs[2], k.inputs[6])
        nt.links.new(k.outputs[2], bs.inputs['Base Color'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 0.9
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    else:
        nt.links.new(ca.outputs['Color'], bs.inputs['Base Color'])
    return m


x = 0.0
for hid in E.IDS:
    mbs, top = E.make(hid, LEVEL)
    obs = E.to_objects(hid, mbs, 'r')
    E.bake(obs, hid, top, rays=14)
    for ob in obs:
        for i, slot in enumerate(ob.material_slots):
            gm = E.TABLE[slot.material.name][0]
            slot.material = shader(slot.material.name, gm)
        ob.location.x = x
    x += E.building10.WIDTH[hid] + 0.04
X1 = x
# street: pavement, kerb, road
bpy.ops.mesh.primitive_plane_add(size=1, location=(X1 / 2, -1.6, 0.0)); pv = bpy.context.object; pv.scale = (X1 + 40, 3.2, 1)
bpy.ops.mesh.primitive_plane_add(size=1, location=(X1 / 2, -10, -0.16)); rd = bpy.context.object; rd.scale = (X1 + 80, 14, 1)
for ob, c in ((pv, (0.32, 0.3, 0.27, 1)), (rd, (0.06, 0.06, 0.065, 1))):
    m = bpy.data.materials.new('g'); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = c
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
    ob.data.materials.append(m)
# light: a late-morning Havana sun and sky
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy = 4.2; sun.data.angle = math.radians(1.5)
sun.rotation_euler = Vector((0.55, 0.75, -0.62)).normalized().to_track_quat('-Z', 'Y').to_euler()
sc.collection.objects.link(sun)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
sky = w.node_tree.nodes.new('ShaderNodeTexSky')
try:
    sky.sky_type = 'NISHITA'; sky.sun_elevation = math.radians(38); sky.sun_rotation = math.radians(-128); sky.sun_intensity = 0.0
except Exception:
    pass
w.node_tree.links.new(sky.outputs['Color'], w.node_tree.nodes['Background'].inputs['Color'])
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.12
sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
try:
    sc.eevee.taa_render_samples = int(os.environ.get('SAMPLES', '24'))
    sc.eevee.use_shadows = True
    sc.eevee.use_raytracing = True
except Exception:
    pass
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast' if 'AgX - Medium High Contrast' in [i.name for i in []] else 'None'
S = float(os.environ.get('SCALE', '0.6'))
sc.render.resolution_x, sc.render.resolution_y = int(1920 * S), int(1080 * S)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
SHOTS = {
    'street': ((X1 / 2, -19.0, 2.0), (X1 / 2, 0.0, 7.0), 30),
    'left': ((-6.0, -9.0, 1.7), (6.0, 0.0, 6.5), 26),
    'right': ((X1 + 4.0, -8.0, 1.7), (X1 - 6.0, 0.0, 5.5), 26),
    'up': ((X1 / 2 + 4, -15.0, 22.0), (X1 / 2 + 2, 6.0, 7.0), 30),
    'void': ((X1 - 6.2, -6.5, 1.7), (X1 - 6.5, 3.0, 3.2), 22),
    'col': ((5.0, -6.0, 1.7), (3.0, 0.0, 2.2), 24),
}
for name in os.environ.get('SHOTS', 'street,left,right,up').split(','):
    loc, tgt, lens = SHOTS[name]
    cam.location = loc
    cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    sc.render.filepath = os.path.join(OUT, f'b10_{name}.png')
    bpy.ops.render.render(write_still=True)
    print('SHOT', sc.render.filepath)
