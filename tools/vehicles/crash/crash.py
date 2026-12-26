"""Crashes the game's cars in Blender, for the dents (src/dents.js).

    python crash.py shapes.json out_dir [model ...] [--render dir]        (Python with the `bpy` package, 5.x)

shapes.json comes from shapes.js: every detailed car as it stands in the game. For each, a shell of about 9 cm quads is shrunk onto the body, given the
stiffness of sheet metal (a cloth that hardly stretches and resists bending) and held at the far end of the car; then a wall is driven into its nose, its
tail, and another car's bumper into each flank, with the engine, the axles and the cabin's frame as hard blocks inside. Where every part of the shell went, in four steps of
the crash, is written as a field on a grid round the car: out_dir/<model>.f32 (zones, steps, z, y, x, 3) which pack.py squeezes for the game.
Game coordinates throughout the files: +z the nose, +x the driver's side, y up. In Blender: x = x, y = -z, z = y.
"""
import bpy, bmesh, sys, os, json, base64, math, time
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

NX, NY, NZ, STEPS = 20, 12, 52, 4
ZONES = ['front', 'rear', 'left', 'right']
CRUSH = {'front': 0.62, 'rear': 0.55, 'left': 0.36, 'right': 0.36}      # metres the wall (or the other car) comes in


def load(path):
    out = {}
    for name, m in json.load(open(path)).items():
        if not m['detailed'] or name == 'police':                      # (the patrol car is the sedan)
            continue
        parts = [(p['kind'], np.frombuffer(base64.b64decode(p['p']), '<f4').reshape(-1, 3).astype(float), np.frombuffer(base64.b64decode(p['i']), '<u4').reshape(-1, 3).astype(int)) for p in m['parts']]
        out[name] = {'spec': m['spec'], 'hubs': np.array(m['hubs']), 'parts': parts}
    return out


def bl(P):
    P = np.asarray(P); return np.stack([P[..., 0], -P[..., 2], P[..., 1]], -1)


def game(P):
    P = np.asarray(P); return np.stack([P[..., 0], P[..., 2], -P[..., 1]], -1)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.fps = 60; s.gravity = (0, 0, 0)
    return s


def obj(name, V, F):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], [tuple(int(i) for i in f) for f in F]); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def body(car):
    V, F, n = [], [], 0
    for kind, P, T in car['parts']:
        V.append(bl(P)); F.append(T + n); n += len(P)
    return np.concatenate(V), np.concatenate(F)


def shell(car, target, cell=0.09):
    """A box of quads round the car, shrunk onto it from outside: one smooth skin, windows, bumpers and all."""
    P = np.concatenate([bl(p) for _, p, _ in car['parts']]); lo, hi = P.min(0) - 0.03, P.max(0) + 0.03
    n = np.maximum(2, np.round((hi - lo) / cell).astype(int))
    bm = bmesh.new(); at = {}
    def v(i, j, k):
        key = (i, j, k)
        if key not in at: at[key] = bm.verts.new(lo + (hi - lo) * np.array(key) / n)
        return at[key]
    for ax in range(3):
        a, b = [q for q in range(3) if q != ax]
        for side in (0, n[ax]):
            for i in range(n[a]):
                for j in range(n[b]):
                    q = []
                    for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        c = [0, 0, 0]; c[ax] = side; c[a] = i + di; c[b] = j + dj; q.append(v(*c))
                    bm.faces.new(q)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('shell'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('shell', me); bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    for _ in range(6):                                                    # (a little at a time, evened out between: the quads stay square)
        m = o.modifiers.new('wrap', 'SHRINKWRAP'); m.target = target; m.wrap_method = 'NEAREST_SURFACEPOINT'; m.wrap_mode = 'OUTSIDE'; m.offset = 0.004
        r = o.modifiers.new('even', 'SMOOTH'); r.factor = 0.5; r.iterations = 2
    m = o.modifiers.new('wrap', 'SHRINKWRAP'); m.target = target; m.wrap_mode = 'OUTSIDE'; m.offset = 0.004
    dg = bpy.context.evaluated_depsgraph_get(); done = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear(); o.data = done
    return o


def block(name, lo, hi):
    lo, hi = np.array(lo), np.array(hi)
    V = [[(lo, hi)[(k >> a) & 1][a] for a in range(3)] for k in range(8)]
    F = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    o = obj(name, V, F); m = o.modifiers.new('hit', 'COLLISION')
    o.collision.thickness_outer = 0.012; o.collision.cloth_friction = 12; o.collision.damping = 0.6; o.collision.use_culling = False
    return o


def crash(car, zone, frames=44):
    scene = reset(); V, F = body(car); target = obj('car', V, F); o = shell(car, target)
    target.hide_render = True
    rest = np.array([v.co for v in o.data.vertices]); R = game(rest); L = R[:, 2].max(); T = R[:, 2].min(); W = np.abs(R[:, 0]).max(); H = R[:, 1].max()
    hub = car['hubs']; zf, zr, rw = hub[0][2], hub[2][2], car['spec']['wheelR']
    depth = CRUSH[zone]
    # what is held: everything well away from the blow; between, a soft start so that no hard line is left
    if zone == 'front': hold = np.clip((L - 1.45 - R[:, 2]) / 0.35, 0, 1)
    elif zone == 'rear': hold = np.clip((R[:, 2] - (T + 1.25)) / 0.35, 0, 1)
    else:
        s = 1 if zone == 'left' else -1
        hold = np.clip((0.25 - R[:, 0] * s) / 0.35, 0, 1); hold = np.maximum(hold, np.clip((np.abs(R[:, 2] - 0.1) - 1.45) / 0.35, 0, 1)); hold = np.maximum(hold, np.clip((R[:, 1] - (H - 0.12)) / 0.1, 0, 1))
    g = o.vertex_groups.new(name='hold')
    for i, w in enumerate(hold):
        if w > 0: g.add([i], float(w), 'REPLACE')
    # no metal is perfectly flat: small waves to start the folds, and the bonnet and boot lids crown upwards, so they fold up like a tent
    rng = np.random.default_rng(3 + ZONES.index(zone)); wave = np.zeros(len(R))
    for _ in range(14):
        k = rng.normal(size=3) * 9; wave += np.sin(R @ k + rng.uniform(0, 6.28))
    nor = np.array([v.normal for v in o.data.vertices]); free = 1 - hold
    out = nor * (wave / 14 * 0.03 * free)[:, None]
    if zone in ('front', 'rear'):
        mid = (L - 0.85) if zone == 'front' else (T + 0.75)
        out[:, 2] += 0.035 * np.exp(-((R[:, 2] - mid) / 0.22) ** 2) * (nor[:, 2] > 0.5) * free
    for i, v in enumerate(o.data.vertices): v.co = rest[i] + out[i]
    c = o.modifiers.new('metal', 'CLOTH'); s = c.settings
    s.quality = 14; s.mass = 0.6; s.air_damping = 4; s.vertex_group_mass = 'hold'; s.pin_stiffness = 6
    s.tension_stiffness = 90; s.compression_stiffness = 60; s.shear_stiffness = 45; s.bending_model = 'ANGULAR'; s.bending_stiffness = 60
    s.tension_damping = 30; s.compression_damping = 30; s.shear_damping = 25; s.bending_damping = 8
    q = c.collision_settings; q.collision_quality = 5; q.distance_min = 0.012; q.use_self_collision = True; q.self_distance_min = 0.02
    c.point_cache.frame_start = 1; c.point_cache.frame_end = frames
    # hard things inside: the engine and the front axle's frame, the boot floor, the sills and the door posts
    if zone == 'front': block('engine', (-0.34, -(L - 0.72), 0.32), (0.34, -(L - 1.6), 0.74)); [block('rail', (x - 0.09, -(L - 0.5), 0.36), (x + 0.09, -(L - 1.6), 0.56)) for x in (-0.55, 0.55)]
    elif zone == 'rear': [block('rail', (x - 0.09, -(T + 1.5), 0.36), (x + 0.09, -(T + 0.5), 0.56)) for x in (-0.5, 0.5)]
    if zone == 'front': w = block('wall', (-3, -L - 1.05, -1), (3, -L - 0.05, 3)); d = (0, 1)
    elif zone == 'rear': w = block('wall', (-3, -T + 0.05, -1), (3, -T + 1.05, 3)); d = (0, -1)
    else:
        sx = 1 if zone == 'left' else -1; x0, x1 = sorted((sx * (W + 0.05), sx * (W + 1.05)))
        w = block('bumper', (x0, -1.0, 0.28), (x1, 0.8, 0.86)); d = (-sx, 0)
        b = w.modifiers.new('round', 'BEVEL'); b.width = 0.12; b.segments = 3; w.modifiers.move(1, 0)
    F0, F1 = 2, 32
    for k in range(frames + 1):                                            # fast at first, spent at the end
        t = min(1, max(0, (k - F0) / (F1 - F0))); e = (1 - (1 - t) ** 2) * (depth + 0.05)
        w.location = (d[0] * e, d[1] * e, 0); w.keyframe_insert('location', frame=k)
    snaps, want = [], []
    for st in range(1, STEPS + 1):
        a = st / STEPS; u = 1 - math.sqrt(max(0, 1 - (a * depth + 0.05) / (depth + 0.05))); want.append(int(round(F0 + u * (F1 - F0))))
    want[-1] = frames
    for f in range(1, frames + 1):
        scene.frame_set(f)
        if f in want:
            ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); P = np.array([v.co for v in ev.data.vertices]); snaps.append(game(P) - R)
    return R, snaps, o, (V, F)


def field(R, D, box):
    """The shell's movement at the points of a grid over `box`: near points count most, further ones fade out what they say."""
    lo, hi = box; t = KDTree(len(R))
    for i, p in enumerate(R): t.insert(p, i)
    t.balance(); out = np.zeros((NZ, NY, NX, 3), 'f4')
    for k in range(NZ):
        for j in range(NY):
            for i in range(NX):
                p = lo + (hi - lo) * np.array([i / (NX - 1), j / (NY - 1), k / (NZ - 1)]); near = t.find_n(p, 8)
                w = np.array([1 / (d * d + 0.0012) for _, _, d in near]); ids = [n[1] for n in near]
                out[k, j, i] = (D[ids] * w[:, None]).sum(0) / w.sum()
    return out


def tidy(F, zone, box):
    """What the interpolation cannot know: nothing passes through what lies behind it (the skin of a door stays outside its trim), and folds stay the height that metal folds to."""
    cell = (box[1] - box[0]) / (np.array([NX, NY, NZ]) - 1); F = F.copy()
    F[..., 1] *= min(1, 0.3 / max(1e-6, F[..., 1].max()))                  # (the shell has no hinges or latches: its bonnet flies higher than one does)
    if zone in ('front', 'rear'):                                          # the bulkhead and what is behind it stays: the dash, the wheel, the seats
        z = np.linspace(box[0][2], box[1][2], NZ); w = np.clip(((box[1][2] - 1.2 - z) if zone == 'front' else (z - box[0][2] - 1.0)) / 0.4, 0, 1); F *= (1 - w * w * (3 - 2 * w))[:, None, None, None]
    ax, a = (2, 0) if zone in ('front', 'rear') else (0, 2); G = np.moveaxis(F, a, 0); n = len(G); out = 1 if zone in ('front', 'left') else -1
    cap = CRUSH[zone] * 1.15; G[..., ax] = np.clip(G[..., ax], -cap, cap)
    order = range(n - 2, -1, -1) if out > 0 else range(1, n)              # from the outside in: each layer is pushed on by the one before it, down to a third of its room
    for i in order:
        o = i + out; lim = G[o][..., ax] * out + cell[ax] * 0.66
        G[i][..., ax] = np.minimum(G[i][..., ax] * out, lim) * out
    for j in range(NY - 2, -1, -1): F[:, j, :, 1] = np.minimum(F[:, j, :, 1], F[:, j + 1, :, 1] + cell[1] * 0.5)      # nor up through what lies over it: the lining stays under the bonnet
    return F


def sample(F, box, P):
    lo, hi = box; n = np.array([NX, NY, NZ]); u = np.clip((P - lo) / (hi - lo), 0, 1) * (n - 1); i = np.minimum(u.astype(int), n - 2); f = u - i; out = np.zeros_like(P)
    for a in range(8):
        o = np.array([a & 1, a >> 1 & 1, a >> 2 & 1]); w = np.prod(np.where(o, f, 1 - f), 1); q = i + o; out += w[:, None] * F[q[:, 2], q[:, 1], q[:, 0]]
    return out


def picture(car, Fs, box, path, cam):
    """The real car bent by the field, for a look at it (Cycles)."""
    scene = reset(); cols = {'paint': (0.05, 0.32, 0.30), 'chrome': (0.75, 0.75, 0.72), 'matte': (0.03, 0.03, 0.03), 'glass': (0.02, 0.05, 0.06), 'head': (0.9, 0.85, 0.6), 'tail': (0.5, 0.02, 0.02), 'picture': (0.6, 0.6, 0.55)}
    for kind, P, T in car['parts']:
        Q = P + sample(Fs, box, P); o = obj(kind, bl(Q), T); k = kind.replace('door-', ''); m = bpy.data.materials.new(kind); m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*cols[k], 1); b.inputs['Roughness'].default_value = 0.25 if k != 'matte' else 0.8; b.inputs['Metallic'].default_value = 1.0 if k == 'chrome' else 0.0
        o.data.materials.append(m)
        for p in o.data.polygons: p.use_smooth = True
        o.data.normals_split_custom_set_from_vertices([v.normal for v in o.data.vertices])
    g = obj('ground', [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)])
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = 4; l.angle = 0.05; lo = bpy.data.objects.new('sun', l); lo.rotation_euler = (0.7, 0.35, 0.6); scene.collection.objects.link(lo)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.72, 0.9, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.8; scene.world = w
    c = bpy.data.cameras.new('c'); c.lens = 38; co = bpy.data.objects.new('c', c); co.location = bl(np.array(cam)); co.rotation_euler = (Vector(bl(np.array([0, 0.75, cam[2] * 0.25]))) - co.location).to_track_quat('-Z', 'Y').to_euler(); scene.collection.objects.link(co); scene.camera = co
    r = scene.render; r.engine = 'CYCLES'; scene.cycles.samples = 24; scene.cycles.use_denoising = False; r.resolution_x, r.resolution_y = 800, 480; r.filepath = path; r.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)


CAMS = {'front': (3.0, 1.9, 5.0), 'rear': (3.0, 1.9, -5.0), 'left': (4.6, 1.8, 2.2), 'right': (-4.6, 1.8, 2.2)}
if __name__ == '__main__':
    a = sys.argv[1:]; shots = None; zones = ZONES
    if '--render' in a: i = a.index('--render'); shots = a[i + 1]; del a[i:i + 2]
    if '--zone' in a: i = a.index('--zone'); zones = a[i + 1].split(','); del a[i:i + 2]
    cars = load(a[0]); os.makedirs(a[1], exist_ok=True)
    for name in (a[2:] or cars):
        car = cars[name]; P = np.concatenate([p for _, p, _ in car['parts']]); box = (P.min(0) - 0.06, P.max(0) + 0.06); all_ = np.zeros((len(ZONES), STEPS, NZ, NY, NX, 3), 'f4')
        for zone in zones:
            t = time.time(); R, snaps, _, _ = crash(car, zone)
            for s, D in enumerate(snaps): all_[ZONES.index(zone), s] = field(R, D, box)
            print(name, zone, len(R), 'verts', [round(float(np.linalg.norm(D, axis=1).max()), 2) for D in snaps], f'{time.time() - t:.1f}s', flush=True)
            if shots: picture(car, tidy(all_[ZONES.index(zone), -1], zone, box), box, os.path.join(shots, f'{name}_{zone}.png'), CAMS[zone])
        np.savez_compressed(os.path.join(a[1], f'{name}{"" if len(zones) == 4 else "_" + "_".join(zones)}.npz'), field=all_, lo=box[0], hi=box[1])
