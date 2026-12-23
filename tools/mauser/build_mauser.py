# The Mauser: "Mauser C96 Pistol" by TwilightFox (https://sketchfab.com/3d-models/mauser-c96-pistol-7f01922642a14b0b9effd81920a769a0, CC BY 4.0), in the revolver's place.
# The file comes with its bolt drawn back, a case flying off and a bullet in the air; here the bolt is closed, those two are left out and the pistol is cut into the pieces that move.
#   blender -b --factory-startup --python build_mauser.py -- <stage> <mauser_c96_pistol.glb> <work folder> [<assets/guns folder>]
# stages, in this order:  assemble                             -> work/mauser.blend (cm; x to the muzzle, z up, the shooter's right -y, the bore on y = z = 0, the rear of the receiver at x = 0)
#                         export                               -> mauser.bin (IRM1, see src/meshbin.js)
#                         textures                             -> mauser_diff / _nor / _arm.jpg (2048)
#                         render <name> <az> <el> <back> <hammer> [<x> <z> <width>] -> work/<name>.png (the bolt drawn back so many cm, the hammer turned so many radians)
import bpy, sys, os, math, struct, numpy as np
from mathutils import Matrix, Vector
STAGE, GLB, WORK, *REST = sys.argv[sys.argv.index('--') + 1:]
REST = [os.path.abspath(p) if STAGE in ('export', 'textures') else p for p in REST]
BLEND = os.path.join(WORK, 'mauser.blend')
K = 0.0617                                          # the model's units to cm: 31.2 cm from the muzzle to the hammer, as the real pistol with the 14 cm barrel
HAND = 1.1                                          # in the game it is a tenth larger, like the Beretta: the people's hands are big
REAR, BORE = 174.0, 99.9                           # the rear of the receiver and the height of the bore, in the model's units
RUN = 39.5                                          # how far the bolt was drawn back in the file (its wings then meet the rear of the receiver when it is shut)
NAMES = dict(mauser_low='body', fuse_1='body', scope_1='body', scope1_1='body', Bolt_1='bolt', trigger_1='hammer', trigger1_1='trigger', sleeve_r='round', buller_1_low_='round')   # (in the file the hammer is called a trigger too)
GROUPS = ('body', 'bolt', 'hammer', 'trigger', 'round')

def pixels(im): a = np.empty(im.size[0] * im.size[1] * 4, 'f'); im.pixels.foreach_get(a); return a.reshape(im.size[1], im.size[0], 4)

def assemble():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB); S = bpy.context.scene; bpy.context.view_layer.update()
    k = K * HAND; T = Matrix(((0, -k, 0, REAR * k), (k, 0, 0, 0), (0, 0, k, -BORE * k), (0, 0, 0, 1))); lists = {g: [] for g in GROUPS}
    for o in [o for o in S.objects if o.type == 'MESH']:
        g = next((v for n, v in NAMES.items() if o.name.startswith(n)), None)
        if o.name.startswith('buller_1_low.003') or g is None: print('LEFT OUT', o.name); continue
        lists[g].append((o.data.copy(), o.matrix_world.copy()))
        if g in ('hammer', 'trigger'): print('PIVOT', g, [round(v, 2) for v in T @ o.matrix_world.translation])
    done = {}
    for g, l in lists.items():
        obs = []
        for me, m in l:
            me.transform(Matrix.Translation((RUN * k if g == 'bolt' else 0, 0, 0)) @ T @ m); q = bpy.data.objects.new(g, me); S.collection.objects.link(q); obs.append(q)
        bpy.ops.object.select_all(action='DESELECT')
        for q in obs: q.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        if len(obs) > 1: bpy.ops.object.join()
        done[g] = bpy.context.view_layer.objects.active
    for o in list(S.objects):
        if o not in done.values(): bpy.data.objects.remove(o)
    for g, o in done.items(): o.name = o.data.name = g
    for n in done['body'].data.materials[0].node_tree.nodes:
        if n.type == 'TEX_IMAGE':
            to = {l.to_node.type for l in n.outputs[0].links}; n.image.name = 'nor' if 'NORMAL_MAP' in to else 'arm' if to & {'SEPARATE_COLOR', 'SEPRGB'} else 'diff'
    print('IMAGES', [(i.name, i.size[0]) for i in bpy.data.images])
    bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    for g, o in done.items(): c = np.array([v.co for v in o.data.vertices]); print('PART', g, c.min(0).round(2), c.max(0).round(2), len(o.data.polygons))
    c = np.array([v.co for v in done['body'].data.vertices]); m = c[c[:, 0] > c[:, 0].max() - .05]; print('MUZZLE z', m[:, 2].min().round(2), m[:, 2].max().round(2))
    for z in np.arange(-6, -17.5, -1.): s = c[(abs(c[:, 2] - z) < .6) & (c[:, 0] < 3.2)]; print('GRIP z', z, 'x', s[:, 0].min().round(2), s[:, 0].max().round(2), 'half width', abs(s[:, 1]).max().round(2)) if len(s) else None

def export(dest):
    """Groups: 0 body, 1 the bolt, 2 the hammer, 3 the trigger, 4 a round. Game frame: (x, z, -y)."""
    bpy.ops.wm.open_mainfile(filepath=BLEND); pos, nor, uvs, idx, groups = [], [], [], [], []
    for k in GROUPS:
        me = bpy.data.objects[k].data; me.calc_loop_triangles(); uv = me.uv_layers[0].data; cn = me.corner_normals; seen = {}; start = len(idx)
        for t in me.loop_triangles:
            tile = [math.floor(sum(uv[l].uv[i] for l in t.loops) / 3) for i in (0, 1)]      # (the game does not repeat the picture: every piece onto its first tile)
            for l in t.loops:
                v = me.loops[l].vertex_index; u = (uv[l].uv[0] - tile[0], uv[l].uv[1] - tile[1]); q = cn[l].vector; key = (v, round(u[0], 5), round(u[1], 5), round(q[0], 2), round(q[1], 2), round(q[2], 2))
                if key not in seen: c = me.vertices[v].co; seen[key] = len(pos); pos.append((c.x, c.z, -c.y)); nor.append((q.x, q.z, -q.y)); uvs.append((u[0], u[1]))
                idx.append(seen[key])
        groups.append((start, len(idx) - start, len(groups)))
    with open(os.path.join(dest, 'mauser.bin'), 'wb') as f:
        f.write(b'IRM1' + struct.pack('<III', len(pos), len(idx), len(groups))); [f.write(struct.pack('<III', *g)) for g in groups]
        for a, t in ((pos, '<f4'), (nor, '<f4'), (uvs, '<f4'), (idx, '<u4')): f.write(np.array(a, t).tobytes())
    print('MESH verts', len(pos), 'tris', len(idx) // 3, 'groups', [g[1] // 3 for g in groups], 'cm', np.min(pos, 0).round(2), np.max(pos, 0).round(2), 'uv', np.min(uvs, 0).round(3), np.max(uvs, 0).round(3))

def textures(dest, size=2048):
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    for k in ('diff', 'nor', 'arm'):
        im = bpy.data.images[k]; a = pixels(im)[..., :3]; f = a.shape[0] // size; a = a.reshape(size, f, size, f, 3).mean((1, 3))   # 4096 to 2048
        if k == 'nor': v = a * 2 - 1; a = v / np.maximum(np.linalg.norm(v, axis=2, keepdims=True), 1e-6) / 2 + .5
        if k == 'arm': print('STAT', np.percentile(a.reshape(-1, 3), (5, 50, 95), axis=0).round(2).tolist()); a[..., 0] = 1
        out = bpy.data.images.new('o_' + k, size, size); out.colorspace_settings.name = im.colorspace_settings.name; p = np.ones((size, size, 4), 'f'); p[..., :3] = a; out.pixels.foreach_set(p.ravel())
        out.filepath_raw = os.path.join(dest, f'mauser_{k}.jpg'); out.file_format = 'JPEG'; out.save(quality=92)

def render(name, az, el, back, turn, x=8., z=-4.5, width=40.):
    bpy.ops.wm.open_mainfile(filepath=BLEND); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = 24; S.cycles.use_denoising = True; S.render.resolution_x = 1300; S.render.resolution_y = 820; S.view_settings.view_transform = 'AgX'
    bpy.data.objects['bolt'].location.x = -back
    p = Vector(HAMMER); bpy.data.objects['hammer'].matrix_world = Matrix.Translation(p) @ Matrix.Rotation(-turn, 4, 'Y') @ Matrix.Translation(-p)
    for m in bpy.data.materials: m.use_backface_culling = True
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.32, .30, .28, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .9
    for loc, e, sz, col in (((25, -60, 70), 95000, 45, (1, .93, .82)), ((-70, -35, 12), 32000, 35, (.8, .88, 1)), ((35, 70, 45), 95000, 45, (1, .95, .88)), ((0, -20, -70), 12000, 55, (1, .85, .7))):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = sz; l.color = col; o = bpy.data.objects.new('l', l); o.location = loc; o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); S.collection.objects.link(o)
    cd = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cd); S.collection.objects.link(co); S.camera = co; cd.type = 'ORTHO'; cd.ortho_scale = width; cd.clip_end = 1000
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))); co.location = Vector((x, 0, z)) + d * 200; co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    S.render.filepath = os.path.join(WORK, name + '.png'); bpy.ops.render.render(write_still=True)

HAMMER = (-0.73, 0, -3.52)                          # what the hammer turns about
if STAGE == 'assemble': assemble()
elif STAGE == 'export': export(REST[0])
elif STAGE == 'textures': textures(REST[0])
elif STAGE == 'render': render(REST[0], *map(float, REST[1:]))
