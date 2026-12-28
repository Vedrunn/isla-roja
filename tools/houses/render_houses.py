# Preview shots of the five houses (near level, the baked vertex colours), rendered with Cycles on the CPU.
# usage: python3 render_houses.py [<out dir>]     (env ONLY=house_deco, SAMPLES=24, BACK=1 for the far side)
import bpy, sys, os, math
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ['KEEPCOL'] = '1'
import export_houses as X
import houses

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'renders')
os.makedirs(OUT, exist_ok=True)


def mat_for(gm):
    m = bpy.data.materials.new(f'v{gm}')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    at = nt.nodes.new('ShaderNodeAttribute')
    at.attribute_name = 'Col'
    nt.links.new(at.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = {2: 0.45, 3: 0.08}.get(gm, 0.85)
    bsdf.inputs['Metallic'].default_value = {2: 0.5, 3: 0.2}.get(gm, 0.0)
    return m


def look(cam, at):
    cam.rotation_euler = (Vector(at) - cam.location).to_track_quat('-Z', 'Y').to_euler()


for hid in X.STYLE:
    if os.environ.get('ONLY') and hid not in os.environ['ONLY'].split(','):
        continue
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    meta = houses.META[hid]
    obs = X.E.to_objects(hid, X.make(hid, 0), 'near')
    X.E.bake(obs, hid, meta['H'], rays=8)
    mats = {}
    for ob in obs:
        me = ob.data
        for i, m in enumerate(me.materials):
            gm = X.E.TABLE[m.name.split('.0')[0]][0]
            me.materials[i] = mats.get(gm) or mats.setdefault(gm, mat_for(gm))
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -1.4))
    gmat = bpy.data.materials.new('ground')
    gmat.use_nodes = True
    gmat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.09, 0.12, 0.04, 1)
    bpy.context.object.data.materials.append(gmat)
    sc = bpy.context.scene
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.6
    sun.data.color = (1.0, 0.9, 0.74)
    sun.rotation_euler = (math.radians(48), 0, math.radians(-32))
    sc.collection.objects.link(sun)
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.68, 0.9, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.75
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    LA, LB = meta['LA'], meta['LB']
    back = bool(os.environ.get('BACK'))
    r = max(LA, 13.0)
    cam.location = (LA / 2 + (-1 if back else 1) * r * 0.62, LB + r * 0.85 if back else -r * 1.12, 5.2)
    look(cam, (LA / 2, LB / 2, 2.6))
    cam.data.lens = 38
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = int(os.environ.get('SAMPLES', 20))
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1280, 800
    sc.view_settings.view_transform = 'AgX'
    sc.render.filepath = os.path.join(OUT, hid + ('_back' if back else '') + '.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', sc.render.filepath)
