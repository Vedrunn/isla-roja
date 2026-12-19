"""The Blender side: Calvin's armature and mesh from the game's own files, clips as Actions on it, the export for the game (assets/people/calvin.anim.bin),
and contact sheets to look at. Game (x left, y up, z forward) -> Blender (x, -z, y)."""
import bpy, os, sys, json, struct, gzip, base64, math
import numpy as np
from mathutils import Vector, Quaternion, Matrix
import skel
from skel import REPO, E

C3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))          # game -> Blender
QC = C3.to_quaternion()
g2b = lambda v: Vector((v[0], -v[2], v[1]))
qb = lambda q: QC @ q @ QC.inverted()
qg = lambda q: QC.inverted() @ q @ QC
KEYED_EXTRA = None


def clean():
    for c in (bpy.data.objects, bpy.data.meshes, bpy.data.armatures, bpy.data.cameras, bpy.data.lights, bpy.data.materials):
        for x in list(c): c.remove(x)


def armature(sk, name):
    """Bones lie along the limbs, as an animator expects them; the turns are converted on the way in and out."""
    ad = bpy.data.armatures.new(name); ob = bpy.data.objects.new(name, ad); bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    kids = {}
    for i, p in enumerate(sk.parent): kids.setdefault(p, []).append(i)
    main = {'Hips': 'Spine', 'Chest': 'Neck', 'LeftHand': 'metacarpal2.L', 'RightHand': 'metacarpal2.R'}
    for i, n in enumerate(sk.names):
        b = ad.edit_bones.new(n); h = g2b(sk.rest[i]); b.head = h
        c = main.get(n); c = sk.idx[c] if c in sk.idx else next((k for k in kids.get(i, []) if k < 21 or i >= 21), None)
        t = g2b(sk.rest[c]) if c is not None else None
        if t is None or (t - h).length < 0.012: t = h + ((h - g2b(sk.rest[sk.parent[i]])).normalized() * 0.03 if sk.parent[i] >= 0 else Vector((0, 0, .1)))
        if (t - h).length < 1e-4: t = h + Vector((0, 0, .02))
        b.tail = t
        if sk.parent[i] >= 0: b.parent = ad.edit_bones[sk.names[sk.parent[i]]]
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in ob.pose.bones: pb.rotation_mode = 'QUATERNION'
    ob['rest'] = {b.name: list(b.matrix_local.to_quaternion()) for b in ad.bones}
    return ob


def read_pbin(lod):
    raw = open(os.path.join(REPO, "assets", "people", "calvin.pbin.b64"), "rb").read()
    d = gzip.decompress(base64.b64decode(b"".join(raw.split())))
    _, jl = struct.unpack("<II", d[4:12]); js = json.loads(d[12:12 + jl]); base = 12 + jl
    L = js["lods"][lod]; n, o = L["verts"], L["off"]
    A = lambda k, t, c: np.frombuffer(d, t, n * c, base + o[k]).reshape(n, c)
    idx = np.frombuffer(d, "<u2", L["tris"] * 3, base + o["index"]).reshape(-1, 3).astype(int)
    return dict(pos=A("position", "<f4", 3).astype(float), col=A("color", "u1", 4) / 255.0, si=A("skinIndex", "u1", 4).astype(int), sw=A("skinWeight", "u1", 4) / 255.0, idx=idx)


def mesh_of(name, co, faces, col=None, flat=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in np.stack([co[:, 0], -co[:, 2], co[:, 1]], 1)], [], faces.tolist() if hasattr(faces, 'tolist') else faces)
    ca = me.color_attributes.new("Col", 'FLOAT_COLOR', 'POINT')
    c = col if col is not None else np.tile(np.array(flat), (len(co), 1))
    c = np.concatenate([np.where(c[:, :3] <= .04045, c[:, :3] / 12.92, ((c[:, :3] + .055) / 1.055) ** 2.4), np.ones((len(co), 1))], 1)
    ca.data.foreach_set("color", c.astype(np.float32).ravel()); me.update()
    for p in me.polygons: p.use_smooth = True
    return me


def character(sk, lod=1):
    """Calvin himself, skinned to his armature."""
    arm = armature(sk, "Calvin"); d = read_pbin(lod)
    me = mesh_of("Calvin_mesh", d['pos'], d['idx'], d['col']); ob = bpy.data.objects.new("Calvin_mesh", me); bpy.context.scene.collection.objects.link(ob)
    for n in sk.names: ob.vertex_groups.new(name=n)
    for k in range(4):
        for b in range(sk.n):
            vs = np.nonzero((d['si'][:, k] == b) & (d['sw'][:, k] > 0))[0]
            for w in np.unique(d['sw'][vs, k]): ob.vertex_groups[b].add(vs[d['sw'][vs, k] == w].tolist(), float(w), 'ADD')
    m = ob.modifiers.new("Armature", 'ARMATURE'); m.object = arm; ob.parent = arm
    return arm


# ---------------------------------------------------------------- actions
def bag(act, ob):
    """The place where an action keeps the curves of this armature (layers and slots, Blender 4.4 on)."""
    slot = act.slots[0] if act.slots else act.slots.new('OBJECT', ob.name)
    layer = act.layers[0] if act.layers else act.layers.new("Layer")
    strip = layer.strips[0] if layer.strips else layer.strips.new(type='KEYFRAME')
    return strip.channelbag(slot, ensure=True), slot


def write_action(ob, sk, actor, frames):
    act = bpy.data.actions.new(actor.name); act.use_fake_user = True; cb, _ = bag(act, ob); rest = {k: Quaternion(v) for k, v in ob['rest'].items()}
    n = len(frames); fr = np.arange(1, n + 1, dtype=np.float32); per = {}
    for f in frames:
        L = dict(f['q'])
        if sk.hands: L = sk.follow(L, f['f'])
        if 'jaw' in sk.idx: L['jaw'] = E(f['jaw'], 0, 0)
        for b in L: per.setdefault(b, [])
        for b in per: per[b].append(L.get(b, Quaternion()))
    def curve(path, i, vals, group):
        fc = cb.fcurves.new(path, index=i, group_name=group); fc.keyframe_points.add(n)
        co = np.empty(n * 2, np.float32); co[0::2] = fr; co[1::2] = vals
        fc.keyframe_points.foreach_set("co", co); fc.keyframe_points.foreach_set("interpolation", np.full(n, 1, np.int32)); fc.update()
    for b, qs in per.items():
        r = rest[b]; out = []; last = None
        for q in qs:
            m = r.inverted() @ qb(q) @ r
            if last and m.dot(last) < 0: m.negate()
            out.append(m); last = m
        A = np.array([tuple(q) for q in out])
        for i in range(4): curve(f'pose.bones["{b}"].rotation_quaternion', i, A[:, i], b)
    r = rest['Hips'].inverted(); H = np.array([tuple(r @ g2b(Vector(f['hips']) - sk.rest[0])) for f in frames])
    for i in range(3): curve('pose.bones["Hips"].location', i, H[:, i], 'Hips')
    curve('["size"]', 0, [f['k'] for f in frames], 'size')
    act.use_frame_range = True; act.frame_start, act.frame_end = 1, n; act['loop'] = actor.loop; act['meta'] = json.dumps(actor_meta(actor)); act['rig'] = sk.name
    for e in actor.events:
        m = act.pose_markers.new(e['e']); m.frame = round(e['t'] * actor.fps) + 1
    return act


def actor_meta(a):
    return dict(dur=round(a.dur, 4), loop=a.loop, events=a.events, curves={k: [[round(x, 3) for x in (tr.at(i / a.fps))] for i in range(round(a.dur * a.fps) + 1)] for k, tr in a.curves.items()}, **a.meta)


def export(arms, path, fps=30):
    """Every action, read back from Blender's own curves (so a clip changed by hand in the .blend comes out changed)."""
    blob, clips = bytearray(), {}
    def put(a):
        while len(blob) % 4: blob.append(0)
        o = len(blob); blob.extend(a.tobytes()); return o
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        sk, ob = arms[act['rig']]; cb, _ = bag(act, ob); n = int(act.frame_end - act.frame_start) + 1; fr = np.arange(n) + act.frame_start
        rest = {k: Quaternion(v) for k, v in ob['rest'].items()}; F = {}
        for fc in cb.fcurves: F[(fc.data_path, fc.array_index)] = np.array([fc.evaluate(x) for x in fr])
        m = json.loads(act['meta']); c = dict(n=n, loop=m.pop('loop'), dur=m.pop('dur'), rot={}, rig=act['rig'])
        for b in range(21):
            nm = sk.names[b]; p = f'pose.bones["{nm}"].rotation_quaternion'
            if (p, 0) not in F: continue
            r = rest[nm]; Q = []; last = None
            for i in range(n):
                q = Quaternion([F[(p, j)][i] for j in range(4)]).normalized(); q = qg(r @ q @ r.inverted())
                if (last and q.dot(last) < 0) or (not last and q.w < 0): q.negate()
                Q.append((q.x, q.y, q.z, q.w)); last = q
            A = np.array(Q)
            if np.ptp(A, 0).max() < 2e-4:
                if abs(A[0, 3]) > 0.999999: continue
                A = A[:1]
            c['rot'][b] = [put(np.round(A * 32767).astype('<i2')), len(A)]
        r = rest['Hips']; H = np.array([tuple(Vector((v := r @ Vector([F[('pose.bones["Hips"].location', j)][i] for j in range(3)])).to_tuple())) for i in range(n)])
        G = np.stack([H[:, 0], H[:, 2], -H[:, 1]], 1) + np.array(tuple(sk.rest[0])); c['hips'] = put(G.astype('<f4'))
        k = F[('["size"]', 0)]
        if abs(k - 1).max() > 1e-4: c['k'] = [round(float(x), 4) for x in k]
        if sk.hands:
            T = np.zeros((n, 30))
            for h, s in enumerate('LR'):
                for f, fin in enumerate(sk.hands[s]):
                    for j in range(3):
                        nm = sk.names[fin['bones'][j]]; r = rest[nm]; ax = Vector(fin['axis'])
                        for i in range(n):
                            q = qg(r @ Quaternion([F[(f'pose.bones["{nm}"].rotation_quaternion', x)][i] for x in range(4)]) @ r.inverted())
                            T[i, h * 15 + f * 3 + j] = 2 * math.atan2(Vector((q.x, q.y, q.z)).dot(ax), q.w)
            T = (T + math.pi) % (2 * math.pi) - math.pi; T = np.clip(np.round((T + 0.4) * 100), 0, 255).astype('u1')
            c['f'] = [put(T[:1] if np.ptp(T, 0).max() < 2 else T), 1 if np.ptp(T, 0).max() < 2 else n]
            J = np.array([2 * math.atan2(qg(rest['jaw'] @ Quaternion([F[('pose.bones["jaw"].rotation_quaternion', x)][i] for x in range(4)]) @ rest['jaw'].inverted()).x, 1) for i in range(n)])
            if abs(J).max() > 0.01: c['jaw'] = [round(float(x), 3) for x in J]
        c.update(m); clips[act.name] = c
    try:
        from clips_combat import ALIASES      # the library's names for clips made under the game's own names
    except ImportError:
        ALIASES = {}
    aliases = {k: v for k, v in ALIASES.items() if v in clips}
    js = json.dumps(dict(fps=fps, clips=clips, aliases=aliases), separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as f: f.write(b'CLIP' + struct.pack('<II', 1, len(js)) + js + bytes(blob))
    print(f"EXPORT {len(clips)} clips, {os.path.getsize(path) // 1024} KB (json {len(js) // 1024})")


# ---------------------------------------------------------------- contact sheets
_P = {}


def skin(sk, f):
    """Calvin's mesh in the pose of a baked frame (numpy, for the sheets)."""
    d = _P.setdefault('d', None) or _P.update(d=read_pbin(1)) or _P['d']
    L = sk.follow({k: q for k, q in f['q'].items()}, f['f']); L['jaw'] = E(f['jaw'], 0, 0); R, P = sk.fk(L, f['hips'])
    out = np.zeros_like(d['pos']); M = np.array([r.to_matrix() for r in R]); T = np.array([tuple(p) for p in P]); H = np.array([tuple(p) for p in sk.rest])
    for k in range(4):
        b = d['si'][:, k]; out += d['sw'][:, k:k + 1] * (np.einsum('nij,nj->ni', M[b], d['pos'] - H[b]) + T[b])
    return out, d['idx'], d['col']


def dummy(sk, f, col=(.75, .45, .3)):
    """The other man, as capsules."""
    R, P = sk.fk(f['q'], f['hips'], 21); co, fa = [], []
    rad = {'Hips': .13, 'Spine': .12, 'Chest': .13, 'Neck': .06, 'LeftUpperArm': .05, 'LeftForearm': .04, 'LeftThigh': .08, 'LeftShin': .055, 'LeftFoot': .045, 'LeftHand': .035}
    tip = {'Head': (0, .14, .02), 'LeftHand': (0, -.15, .02), 'RightHand': (0, -.15, .02), 'LeftToeBase': (0, 0, .08), 'RightToeBase': (0, 0, .08)}
    segs = [(P[sk.parent[i]], P[i], rad.get(sk.names[sk.parent[i]].replace('Right', 'Left'), .05)) for i in range(1, 21)] + [(P[sk.idx[n]], P[sk.idx[n]] + R[sk.idx[n]] @ Vector(o), .1 if n == 'Head' else .035) for n, o in tip.items()]
    nose = P[4] + R[4] @ Vector((0, .1, .12)); segs.append((nose, nose + R[4] @ Vector((0, 0, .03)), .02))
    for a, b, r in segs:
        d = (b - a); d = d if d.length > 1e-5 else Vector((0, 1e-3, 0)); q = Vector((0, 1, 0)).rotation_difference(d); rings = [(-r * .7, r * .7), (0, r), (d.length, r), (d.length + r * .7, r * .7)]; o = len(co)
        for y, rr in rings:
            for j in range(10): co.append(tuple(a + q @ Vector((math.cos(j * .6283) * rr, y, math.sin(j * .6283) * rr))))
        for i in range(3):
            for j in range(10): fa.append((o + i * 10 + j, o + i * 10 + (j + 1) % 10, o + i * 10 + 10 + (j + 1) % 10, o + i * 10 + 10 + j))
        fa += [tuple(o + j for j in range(10)), tuple(o + 39 - j for j in range(10))]
    k = f.get('k', 1); c = np.array(co); c[:, 1] = c[:, 1] if k == 1 else c[:, 1]
    return c, fa, col


def load_car(path):
    parts = {'body': ([], []), 'door': ([], [])}; cur = None; base = {'body': [], 'door': []}; V = []
    for l in open(path):
        if l[0] == 'o': cur = l.split()[1]
        elif l[0] == 'v': V.append(tuple(map(float, l.split()[1:])))
        elif l[0] == 'f': parts[cur][1].append([int(x) - 1 for x in l.split()[1:]])
    V = np.array(V); out = {}
    for k, (_, f) in parts.items():
        f = np.array(f); u, inv = np.unique(f, return_inverse=True); out[k] = (V[u], inv.reshape(-1, 3))
    return out


VIEWS = {'front': (0, 0, 1), 'back': (0, 0, -1), 'left': (1, 0, 0), 'right': (-1, 0, 0), 'q': (.75, .25, .75), 'qb': (.8, .3, -.65), 'ql': (1, .25, .3), 'qr': (-.75, .25, .75), 'top': (0.001, 1, 0), 'high': (.8, .7, -.5)}


def sheet(out, cells, view='q', size=2.1, centre=(0, .92, 0), cols=6, px=340, aspect=1.0):
    """cells: for each picture a list of (verts, faces, colours or one colour) in game space. One render of all of them side by side."""
    sc = bpy.context.scene; d = Vector(VIEWS[view] if isinstance(view, str) else view).normalized(); dB = g2b(d).normalized()
    cam = bpy.data.objects.get('cam') or bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    if cam.name not in sc.collection.objects: sc.collection.objects.link(cam)
    q = dB.to_track_quat('Z', 'Y'); cam.rotation_euler = q.to_euler(); right, up = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0))
    rows = (len(cells) + cols - 1) // cols; W, Hh = size * aspect, size; made = []; cache = {}
    for i, cell in enumerate(cells):
        r, c = divmod(i, cols); o = right * ((c - (cols - 1) / 2) * W) - up * ((r - (rows - 1) / 2) * Hh) - g2b(centre)
        for co, fa, col in cell:
            key = (id(co), id(fa)); me = cache.get(key)
            if me is None: me = cache[key] = mesh_of('s', np.asarray(co, float), fa, col if getattr(col, 'ndim', 0) == 2 else None, None if getattr(col, 'ndim', 0) == 2 else (*col, 1))
            ob = bpy.data.objects.new('s', me); ob.location = o; sc.collection.objects.link(ob); made.append(ob)
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(W * cols, Hh * rows); cam.location = dB * 60; cam.data.clip_end = 200; sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = int(px * aspect * cols), px * rows; sc.render.resolution_percentage = 100
    sc.render.engine = 'BLENDER_WORKBENCH'; sh = sc.display.shading; sh.light = 'STUDIO'; sh.color_type = 'VERTEX'; sh.show_shadows = False; sh.show_cavity = True; sc.display.render_aa = 'FXAA'
    if sc.world is None: sc.world = bpy.data.worlds.new('w')
    sc.world.color = (.5, .55, .6); sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.file_format = 'JPEG'; sc.render.filepath = out
    others = [x for x in sc.objects if x not in made and x is not cam]; was = [x.hide_render for x in others]
    for x in others: x.hide_render = True
    bpy.ops.render.render(write_still=True)
    for x, w in zip(others, was): x.hide_render = w
    for ob in made: bpy.data.objects.remove(ob)
    print("SHEET", out)


def floor(size=1.3, z0=0.0, x0=0.0, step=.5):
    co, fa = [], []; n = int(size / step) + 1
    for i in range(-n, n + 1):
        for a in ((i * step, 0), (0, i * step)):
            o = len(co); w = .006
            if a[1] == 0 and i * step != 0 or (a == (0, 0)): co += [(x0 + i * step - w, 0, z0 - n * step), (x0 + i * step + w, 0, z0 - n * step), (x0 + i * step + w, 0, z0 + n * step), (x0 + i * step - w, 0, z0 + n * step)]
            else: co += [(x0 - n * step, 0, z0 + i * step - w), (x0 - n * step, 0, z0 + i * step + w), (x0 + n * step, 0, z0 + i * step + w), (x0 + n * step, 0, z0 + i * step - w)]
            fa.append((o, o + 1, o + 2, o + 3))
    return np.array(co, float), fa, (.25, .27, .3)
