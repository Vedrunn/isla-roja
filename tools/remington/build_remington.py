# The shotgun: "Classic Shotgun - Remington M31" by minghauLoh (https://sketchfab.com/3d-models/classic-shotgun-remington-m31-9f64764395c54cc7a67fd8a29b9dbabf, CC BY 4.0).
# The file shows the gun twice, in twenty loose pieces each; here one gun is kept, put to size, given its lost extractor back and cut into the pieces that move.
#   blender -b --factory-startup --python build_remington.py -- <stage> <the .glb> <work folder> [<assets/guns folder>]
# stages, in this order:  assemble                             -> work/remington.blend (cm, x to the muzzle, z up, the shooter's right -y, the bore on y = z = 0, the back of the receiver at x = 0)
#                         export                               -> remington.bin (IRM1, see src/meshbin.js)
#                         textures                             -> remington_diff / _nor / _arm.jpg (2048)
#                         render <name> <az> <el> <pump> <bolt> <drop> [<x> <z> <width>] -> work/<name>.png (the pump and the bolt drawn back so many cm, the bolt sunk by drop)
import bpy, sys, os, math, struct, numpy as np
from mathutils import Matrix, Vector
STAGE, GLB, WORK, *REST = sys.argv[sys.argv.index('--') + 1:]
REST = [os.path.abspath(p) if STAGE in ('export', 'textures') else p for p in REST]
BLEND = os.path.join(WORK, 'remington.blend')
SCALE = 0.212 / 0.017333805561065674                # the file's units to cm: 101 cm long, a 49 cm barrel 2.1 cm thick at the muzzle
PARTS = {'pump': ('Cylinder020', 'Plane035', 'Plane033'),   # the forend, the strip inside it, the action bar that goes into the receiver
         'bolt': ('Plane036', 'Plane037', 'Plane038'),      # the bolt, its extractor and its lower edge in the port
         'trigger': ('Plane032',), 'lifter': ('Plane039',)}  # the lifter: the plate in the loading port, which the shells push up
GROUPS = ('body', 'pump', 'bolt', 'trigger', 'lifter')

def pixels(im): a = np.empty(im.size[0] * im.size[1] * 4, 'f'); im.pixels.foreach_get(a); return a.reshape(im.size[1], im.size[0], 4)
def coords(o): return np.array([v.co for v in o.data.vertices])

def assemble():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB); S = bpy.context.scene; bpy.context.view_layer.update()
    # the second gun lies square to the axes; every piece hangs on a node of its own, all at the same place but the extractor's, which was left behind with the first gun
    home = bpy.data.objects['Barrel.001'].matrix_world.copy(); frame = Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Scale(SCALE, 4) @ home
    keep = [(o, o.matrix_local.copy()) for o in S.objects if o.type == 'MESH' and o.name.endswith('.001')]
    for o in [o for o in S.objects if o not in [k for k, _ in keep]]: bpy.data.objects.remove(o)
    for o, m in keep: o.data.transform(frame @ m); o.parent = None; o.matrix_world = Matrix(); o.name = o.name.split('_')[0]
    c = coords(S.objects['Barrel']); m = c[c[:, 0] > c[:, 0].max() - 0.3]; r = coords(S.objects['Plane028'])
    off = Vector((-r[:, 0].min(), -(m[:, 1].min() + m[:, 1].max()) / 2, -(m[:, 2].min() + m[:, 2].max()) / 2))
    for o, _ in keep: o.data.transform(Matrix.Translation(off))
    names = {n: k for k, l in PARTS.items() for n in l}; done = {}
    lists = {k: [o for o, _ in keep if names.get(o.name, 'body') == k] for k in GROUPS}
    for k, obs in lists.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in obs: o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        if len(obs) > 1: bpy.ops.object.join()
        done[k] = bpy.context.view_layer.objects.active
    for k, o in done.items(): o.name = o.data.name = k
    nt = done['body'].data.materials[0].node_tree
    for n in nt.nodes:
        if n.type == 'TEX_IMAGE':
            to = {l.to_node.type for l in n.outputs[0].links}; n.image.name = 'nor' if 'NORMAL_MAP' in to else 'diff' if 'BSDF_PRINCIPLED' in to or 'MIX' in to else 'arm'
    print('IMAGES', [(i.name, i.size[0]) for i in bpy.data.images])
    bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    for k, o in done.items(): c = coords(o); print('PART', k, c.min(0).round(2), c.max(0).round(2), len(o.data.polygons))

def export(dest):
    """Groups: 0 body, 1 pump, 2 bolt, 3 trigger, 4 lifter. Game frame: (x, z, -y)."""
    bpy.ops.wm.open_mainfile(filepath=BLEND); pos, nor, uvs, idx, groups = [], [], [], [], []
    for k in GROUPS:
        me = bpy.data.objects[k].data; me.calc_loop_triangles(); uv = me.uv_layers[0].data; cn = me.corner_normals; seen = {}; start = len(idx)
        for t in me.loop_triangles:
            for l in t.loops:
                v = me.loops[l].vertex_index; u = uv[l].uv; q = cn[l].vector; key = (v, round(u[0], 5), round(u[1], 5), round(q[0], 2), round(q[1], 2), round(q[2], 2))
                if key not in seen: c = me.vertices[v].co; seen[key] = len(pos); pos.append((c.x, c.z, -c.y)); nor.append((q.x, q.z, -q.y)); uvs.append((u[0], u[1]))
                idx.append(seen[key])
        groups.append((start, len(idx) - start, len(groups)))
    with open(os.path.join(dest, 'remington.bin'), 'wb') as f:
        f.write(b'IRM1' + struct.pack('<III', len(pos), len(idx), len(groups))); [f.write(struct.pack('<III', *g)) for g in groups]
        for a, t in ((pos, '<f4'), (nor, '<f4'), (uvs, '<f4'), (idx, '<u4')): f.write(np.array(a, t).tobytes())
    print('MESH verts', len(pos), 'tris', len(idx) // 3, 'groups', [g[1] // 3 for g in groups], 'cm', np.min(pos, 0).round(2), np.max(pos, 0).round(2), 'uv', np.min(uvs, 0).round(3), np.max(uvs, 0).round(3))

def textures(dest):
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    for k in ('diff', 'nor', 'arm'):
        im = bpy.data.images[k]; a = pixels(im)[..., :3]; h, w = a.shape[:2]
        if h > 2048: a = a.reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3))     # 4096 -> 2048, each pixel the middle of four
        else: a = a.copy()
        if k == 'nor': n = a * 2 - 1; a = n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-6) * .5 + .5
        if k == 'arm': print('STAT', np.percentile(a.reshape(-1, 3), (5, 50, 95), axis=0).round(2).tolist()); a[..., 0] = 1
        out = bpy.data.images.new('o_' + k, a.shape[1], a.shape[0]); out.colorspace_settings.name = im.colorspace_settings.name; p = np.ones((*a.shape[:2], 4), 'f'); p[..., :3] = a; out.pixels.foreach_set(p.ravel())
        out.filepath_raw = os.path.join(dest, f'remington_{k}.jpg'); out.file_format = 'JPEG'; out.save(quality=92)

def render(name, az, el, pump, bolt, drop, x=17.3, z=-6., width=108.):
    bpy.ops.wm.open_mainfile(filepath=BLEND); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = 12; S.cycles.use_denoising = True; S.render.resolution_x = 1400; S.render.resolution_y = 560
    bpy.data.objects['pump'].location.x = -pump; bpy.data.objects['bolt'].location = (-bolt, 0, -drop)
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .48, .46, 1)
    l = bpy.data.lights.new('s', 'SUN'); l.energy = 4; lo = bpy.data.objects.new('s', l); lo.rotation_euler = (.6, .3, .4); S.collection.objects.link(lo)
    cd = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cd); S.collection.objects.link(co); S.camera = co; cd.type = 'ORTHO'; cd.ortho_scale = width; cd.clip_end = 1000
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))); co.location = Vector((x, 0, z)) + d * 200; co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    S.render.filepath = os.path.join(WORK, name + '.png'); bpy.ops.render.render(write_still=True)

if STAGE == 'assemble': assemble()
elif STAGE == 'export': export(REST[0])
elif STAGE == 'textures': textures(REST[0])
elif STAGE == 'render': render(REST[0], *map(float, REST[1:]))
