# Preview renders of the hangars (hangar13.py) as the game shows them: the exporter's baked colours (light, AO, weathering) times the
# nave maps on the same axis-plane mapping. Not part of the game.
# usage: blender -b --factory-startup --python-exit-code 1 --python render13.py -- <out dir> [<texture dir>]
#   env ONLY=building13  SHOTS=front,door,inside,back  LEVEL=0  SCALE=0.6  SAMPLES=24
import bpy, sys, os, math
os.environ['KEEPCOL'] = '1'
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, 'renders')
TEX = argv[1] if len(argv) > 1 else os.path.join(HERE, '..', '..', 'assets', 'buildings')
sys.argv = [sys.argv[0], '--', OUT]
import export13 as E
from mathutils import Vector

os.makedirs(OUT, exist_ok=True)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
LEVEL = int(os.environ.get('LEVEL', '0'))
HID = os.environ.get('ONLY', 'building13')
sc = bpy.context.scene


def img(name, data=False):
    p = os.path.join(TEX, name)
    if not os.path.exists(p):
        p = os.path.join(OUT, name)
    im = bpy.data.images.load(p, check_existing=True)
    if data:
        im.colorspace_settings.name = 'Non-Color'
    return im


MAPS = {0: ('nave_brick', E.MEANS['brick']), 7: ('nave_conc', E.MEANS['conc']), 9: ('nave_timber', E.MEANS['timber']), 10: ('nave_lime', E.MEANS['lime']),
        1: ('nave_paint', E.MEANS['paint']), 2: ('nave_metal', E.MEANS['metal']), 11: ('nave_cloth', E.MEANS['cloth'])}


def shader(name, gm):
    m = bpy.data.materials.new('R_' + name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes['Principled BSDF']
    ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
    bs.inputs['Roughness'].default_value = {0: 0.9, 7: 0.85, 9: 0.75, 1: 0.65, 2: 0.45, 11: 0.95, 3: 0.05, 4: 0.12, 5: 0.95}.get(gm, 0.8)
    if gm == 2:
        bs.inputs['Metallic'].default_value = 0.55
    if gm in MAPS:
        base, mean = MAPS[gm]
        tc = nt.nodes.new('ShaderNodeTexCoord')
        mp = nt.nodes.new('ShaderNodeMapping')
        s = 1 / E.TILE[gm]
        mp.inputs['Scale'].default_value = (s, s, s)
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = img(base + '_diff.jpg'); ti.projection = 'BOX'; ti.projection_blend = 0.05
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img(base + '_nor.jpg', True); tn.projection = 'BOX'; tn.projection_blend = 0.05
        for t in (ti, tn):
            nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
        mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
        nt.links.new(ca.outputs['Color'], mul.inputs[6]); nt.links.new(ti.outputs['Color'], mul.inputs[7])
        k = nt.nodes.new('ShaderNodeMix'); k.data_type = 'RGBA'; k.blend_type = 'MULTIPLY'; k.inputs['Factor'].default_value = 1.0
        g = 1 / mean
        k.inputs[7].default_value = (g, g, g, 1)
        nt.links.new(mul.outputs[2], k.inputs[6])
        nt.links.new(k.outputs[2], bs.inputs['Base Color'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 0.9
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    elif gm == 4:
        nt.links.new(ca.outputs['Color'], bs.inputs['Base Color'])
        nt.links.new(ca.outputs['Color'], bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = 0.6
    else:
        nt.links.new(ca.outputs['Color'], bs.inputs['Base Color'])
    return m


M, L, top, solids = E.make(HID, LEVEL)
obs = E.to_objects(HID, M, 'r')
placed = [list(p) for p in E.H.PLACED] if LEVEL == 0 else []
res = E.bake(obs, HID, top, rays=10, sky_rays=16, probes=placed)
lights = res[1] if placed else []
for ob in list(obs):
    if ob.name.endswith('_proxy'):
        bpy.data.objects.remove(ob); obs.remove(ob)
# ---- the user's props (assets/props: props13.py), each where the generator put it, tinted by the light measured there
import struct, json
PD = os.path.join(HERE, '..', '..', 'assets', 'props')
if placed and os.path.exists(os.path.join(PD, 'props.bin')):
    import numpy as np
    meta = json.load(open(os.path.join(PD, 'props.json')))
    ids = {m['name']: i for i, m in enumerate(meta)}
    buf = open(os.path.join(PD, 'props.bin'), 'rb').read()
    nv, ni, ng = struct.unpack_from('<III', buf, 4)
    o = 16; groups = [struct.unpack_from('<III', buf, o + 12 * g) for g in range(ng)]; o += 12 * ng
    P_ = np.frombuffer(buf, np.float32, nv * 3, o).reshape(-1, 3); o += nv * 12
    o += nv * 12
    U_ = np.frombuffer(buf, np.float32, nv * 2, o).reshape(-1, 2); o += nv * 8
    I_ = np.frombuffer(buf, np.uint32, ni, o)
    pm = bpy.data.materials.new('props'); pm.use_nodes = True
    nt = pm.node_tree; bs = nt.nodes['Principled BSDF']
    ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = bpy.data.images.load(os.path.join(PD, 'props_diff.jpg'))
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = bpy.data.images.load(os.path.join(PD, 'props_nor.jpg')); tn.image.colorspace_settings.name = 'Non-Color'
    ca = nt.nodes.new('ShaderNodeAttribute'); ca.attribute_type = 'OBJECT'; ca.attribute_name = 'light'
    mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0
    nt.links.new(ti.outputs['Color'], mul.inputs[6]); nt.links.new(ca.outputs['Fac'], mul.inputs[7])
    nt.links.new(mul.outputs[2], bs.inputs['Base Color'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
    bs.inputs['Roughness'].default_value = 0.6
    cache = {}
    for (name, x, y, z, yaw, tilt), l in zip(placed, lights):
        i = ids[name]
        if name not in cache:
            st, cnt, _ = groups[2 * i]
            idx = I_[st:st + cnt]
            uniq, inv = np.unique(idx, return_inverse=True)
            pts = P_[uniq]; me = bpy.data.meshes.new('p_' + name)
            me.from_pydata([(p[0], -p[2], p[1]) for p in pts], [], inv.reshape(-1, 3).tolist())
            uvl = me.uv_layers.new(); uvs = U_[uniq][inv]
            uvl.data.foreach_set('uv', uvs.astype(np.float32).ravel())
            me.materials.append(pm); me.shade_smooth()
            cache[name] = me
        ob = bpy.data.objects.new('prop_' + name, cache[name]); sc.collection.objects.link(ob)
        ob.location = (x, y, z); ob.rotation_mode = 'XYZ'; ob.rotation_euler = (tilt, 0.0, yaw)   # (tilted about its own x, then turned: as hangar13.put)
        ob['light'] = l
    print('PROPS drawn', len(placed))
for ob in obs:
    for i, slot in enumerate(ob.material_slots):
        gm = E.TABLE[slot.material.name][0]
        slot.material = shader(slot.material.name, gm)
# the yard in front
bpy.ops.mesh.primitive_plane_add(size=1, location=(L / 2, -10, -0.01)); pv = bpy.context.object; pv.scale = (L + 60, 40, 1)
m = bpy.data.materials.new('g'); m.use_nodes = True
m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.25, 0.24, 0.22, 1)
m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
pv.data.materials.append(m)
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy = 4.0; sun.data.angle = math.radians(1.5)
sun.rotation_euler = Vector((0.45, 0.8, -0.6)).normalized().to_track_quat('-Z', 'Y').to_euler()
sc.collection.objects.link(sun)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.45, 0.55, 0.75, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6
sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
try:
    sc.eevee.taa_render_samples = int(os.environ.get('SAMPLES', '24'))
    sc.eevee.use_shadows = True
    sc.eevee.use_raytracing = True
except Exception:
    pass
sc.view_settings.view_transform = 'AgX'
S = float(os.environ.get('SCALE', '0.6'))
sc.render.resolution_x, sc.render.resolution_y = int(1920 * S), int(1080 * S)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
opens = [i for i, k in enumerate(E.H.HANGARS[HID]['doors']) if k == 'o'] if HID in E.H.HANGARS else []
xo = (opens[0] + 0.5) * E.H.BW if opens else L / 2
SHOTS = {
    'front': ((L / 2 - 6, -26.0, 1.7), (L / 2, 0.0, 4.5), 26),
    'door': ((xo + 3.0, -9.0, 1.7), (xo, 6.0, 2.2), 22),
    'inside': ((xo + 1.0, 2.5, 1.7), (xo - 1.0, 20.0, 2.6), 16),
    'inside2': ((L - 6.0, E.H.D - 6.5, 2.2), (L / 2 - 4.0, 4.0, 1.4), 16),
    'back': ((L + 10, E.H.D + 14, 3.0), (L / 2, E.H.D / 2, 3.0), 24),
    'yard': ((E.H.YX / 2 + 8, -14.0, 9.0), (E.H.YX / 2, 30.0, 0.0), 18),
    'gate': ((E.H.YX / 2 - 12, 10.0, 1.7), (E.H.YX / 2 + 10, 3.0, 1.8), 20),
}
for name in os.environ.get('SHOTS', 'front,door,inside,inside2').split(','):
    loc, tgt, lens = SHOTS[name]
    cam.location = loc
    cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    sc.render.filepath = os.path.join(OUT, f'{HID}_{name}.png')
    bpy.ops.render.render(write_still=True)
    print('SHOT', sc.render.filepath)
