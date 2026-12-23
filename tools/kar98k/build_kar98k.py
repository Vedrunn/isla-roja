# The sniper rifle: "Kar98k" by Kvark025 (https://sketchfab.com/3d-models/kar98k-a13963489aff4e1485491e1dcff70d92, CC BY 4.0), a scoped Mauser, true to size (1 unit = 1 cm).
# The file comes with its bolt drawn back and its handle up; here the bolt is closed and the rifle is cut into the pieces that move.
#   blender -b --factory-startup --python build_kar98k.py -- <stage> <kar98k.glb> <work folder> [<assets/guns folder>]
# stages, in this order:  assemble                             -> work/kar98k.blend (x to the muzzle, z up, the shooter's right -y, the bore on y = z = 0)
#                         export                               -> kar98k.bin (IRM1, see src/meshbin.js)
#                         textures                             -> kar98k_diff / _nor / _arm.jpg (2048)
#                         render <name> <az> <el> <back> <turn> [<x> <width>] -> work/<name>.png (the bolt drawn back so many cm, its handle lifted so many radians)
import bpy, sys, os, math, struct, numpy as np
from mathutils import Matrix, Vector
STAGE, GLB, WORK, *REST = sys.argv[sys.argv.index('--') + 1:]
REST = [os.path.abspath(p) if STAGE in ('export', 'textures') else p for p in REST]
BLEND = os.path.join(WORK, 'kar98k.blend')
RUN, LIFT = 10.38, math.pi / 2                      # how far the bolt runs, and how far its handle lifts (from the model's own animation)
TURN = (33, 39, 47, 6)                              # the bolt body, its knob, handle and stop: they turn and slide
SLIDE = (11, 12, 27, 44, 48, 49, 5, 58)             # the cocking piece, the safety, the extractor: they only slide
TRIGGER, SPENT, ROUNDS = (50,), (51,), (28, 40, 52, 59)   # (51: the round in the chamber, inside the closed bolt: left out; the four others lie in the magazine)
GROUPS = ('body', 'bolt', 'turn', 'trigger', 'rounds')

def pixels(im): a = np.empty(im.size[0] * im.size[1] * 4, 'f'); im.pixels.foreach_get(a); return a.reshape(im.size[1], im.size[0], 4)

def assemble():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB); S = bpy.context.scene
    for o in S.objects:
        if o.animation_data: o.animation_data_clear()
    shut = Matrix.Translation((RUN, 0, 0)); down = shut @ Matrix.Rotation(LIFT, 4, 'X'); lists = {k: [] for k in GROUPS}
    names = {f'polySurface{n}_phong1_0': k for k, l in (('turn', TURN), ('bolt', SLIDE), ('trigger', TRIGGER), ('rounds', ROUNDS), ('out', SPENT)) for n in l}
    for o in [o for o in S.objects if o.type == 'MESH']:
        k = names.get(o.name.split('.')[0], 'body')
        if k == 'out': continue
        lists[k].append((o.data.copy(), o.matrix_world.copy()))
    done = {}
    for k, l in lists.items():
        obs = []
        for me, m in l:
            me.transform({'turn': down, 'bolt': shut}.get(k, Matrix()) @ m); q = bpy.data.objects.new(k, me); S.collection.objects.link(q); obs.append(q)
        bpy.ops.object.select_all(action='DESELECT')
        for q in obs: q.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); done[k] = bpy.context.object
    for o in list(S.objects):
        if o not in done.values(): bpy.data.objects.remove(o)
    for k, o in done.items(): o.name = o.data.name = k
    nt = done['body'].data.materials[0].node_tree
    for n in nt.nodes:
        if n.type == 'TEX_IMAGE':
            to = {l.to_node.type for l in n.outputs[0].links}; n.image.name = 'nor' if 'NORMAL_MAP' in to else 'diff' if 'BSDF_PRINCIPLED' in to or 'MIX' in to else 'arm'
    print('IMAGES', [(i.name, i.size[0]) for i in bpy.data.images])
    bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    for k, o in done.items(): c = np.array([v.co for v in o.data.vertices]); print('PART', k, c.min(0).round(2), c.max(0).round(2), len(o.data.polygons))

def export(dest):
    """Groups: 0 body, 1 the bolt (slides), 2 the bolt with its handle (slides and turns), 3 trigger, 4 the rounds in the magazine. Game frame: (x, z, -y)."""
    bpy.ops.wm.open_mainfile(filepath=BLEND); pos, nor, uvs, idx, groups = [], [], [], [], []
    for k in GROUPS:
        me = bpy.data.objects[k].data; me.calc_loop_triangles(); uv = me.uv_layers[0].data; cn = me.corner_normals; seen = {}; start = len(idx)
        for t in me.loop_triangles:
            tile = [math.floor(sum(uv[l].uv[i] for l in t.loops) / 3) for i in (0, 1)]      # some pieces lie on the next tile of the picture, and the game does not repeat it
            for l in t.loops:
                v = me.loops[l].vertex_index; u = (uv[l].uv[0] - tile[0], uv[l].uv[1] - tile[1]); q = cn[l].vector; key = (v, round(u[0], 5), round(u[1], 5), round(q[0], 2), round(q[1], 2), round(q[2], 2))
                if key not in seen: c = me.vertices[v].co; seen[key] = len(pos); pos.append((c.x, c.z, -c.y)); nor.append((q.x, q.z, -q.y)); uvs.append((u[0], u[1]))
                idx.append(seen[key])
        groups.append((start, len(idx) - start, len(groups)))
    with open(os.path.join(dest, 'kar98k.bin'), 'wb') as f:
        f.write(b'IRM1' + struct.pack('<III', len(pos), len(idx), len(groups))); [f.write(struct.pack('<III', *g)) for g in groups]
        for a, t in ((pos, '<f4'), (nor, '<f4'), (uvs, '<f4'), (idx, '<u4')): f.write(np.array(a, t).tobytes())
    print('MESH verts', len(pos), 'tris', len(idx) // 3, 'groups', [g[1] // 3 for g in groups], 'cm', np.min(pos, 0).round(2), np.max(pos, 0).round(2))

def textures(dest):
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    for k in ('diff', 'nor', 'arm'):
        im = bpy.data.images[k]; a = pixels(im)[..., :3].copy()
        if k != 'diff': print('STAT', k, a.reshape(-1, 3).mean(0).round(3), np.percentile(a.reshape(-1, 3), (5, 50, 95), axis=0).round(2).tolist())
        if k == 'arm': a[..., 0] = 1
        out = bpy.data.images.new('o_' + k, im.size[0], im.size[1]); out.colorspace_settings.name = im.colorspace_settings.name; p = np.ones((*a.shape[:2], 4), 'f'); p[..., :3] = a; out.pixels.foreach_set(p.ravel())
        out.filepath_raw = os.path.join(dest, f'kar98k_{k}.jpg'); out.file_format = 'JPEG'; out.save(quality=92)

def render(name, az, el, back, turn, x=16.5, width=115.):
    bpy.ops.wm.open_mainfile(filepath=BLEND); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = 16; S.cycles.use_denoising = True; S.render.resolution_x = 1500; S.render.resolution_y = 560
    bpy.data.objects['turn'].matrix_world = Matrix.Translation((-back, 0, 0)) @ Matrix.Rotation(-turn, 4, 'X'); bpy.data.objects['bolt'].matrix_world = Matrix.Translation((-back, 0, 0))
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .48, .46, 1)
    l = bpy.data.lights.new('s', 'SUN'); l.energy = 4; lo = bpy.data.objects.new('s', l); lo.rotation_euler = (.6, .3, .4); S.collection.objects.link(lo)
    cd = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cd); S.collection.objects.link(co); S.camera = co; cd.type = 'ORTHO'; cd.ortho_scale = width; cd.clip_end = 1000
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))); co.location = Vector((x, 0, -3)) + d * 200; co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    S.render.filepath = os.path.join(WORK, name + '.png'); bpy.ops.render.render(write_still=True)

if STAGE == 'assemble': assemble()
elif STAGE == 'export': export(REST[0])
elif STAGE == 'textures': textures(REST[0])
elif STAGE == 'render': render(REST[0], *map(float, REST[1:]))
