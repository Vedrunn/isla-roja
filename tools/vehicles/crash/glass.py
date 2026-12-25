"""Breaks the game's car windows in Blender, for src/carglass.js.

    python glass.py shapes.json out_dir [model ...] [--render dir]

Every window of every detailed car is cut up the way its glass breaks (the laminated windscreen into long splinters round the spot that was hit, the toughened
side and rear windows into a mass of small pieces) and dropped by Blender's rigid body simulation: each shard is a body of its own that bursts out, falls over the car's own bonnet and doors,
and comes to rest on the road. Written per car: the shards' shapes where they sit in the window, and the way each one goes, 30 pictures a second.
"""
import bpy, bmesh, sys, os, json, math, time
import numpy as np
from mathutils import Vector, Quaternion
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from crash import load, bl, game, reset, obj, body

FRAMES, FPS, SIM = 48, 30, 60


def panes(car):
    """The windows: glass that hangs together (the door's cut included), one side of it, named by where it is."""
    P, T, n = [], [], 0
    for kind, p, t in car['parts']:
        if kind.endswith('glass'): P.append(p); T.append(t + n); n += len(p)
    P = np.concatenate(P); T = np.concatenate(T)
    u, inv = np.unique(np.round(P / 0.004).astype(int), axis=0, return_inverse=True); inv = inv.ravel(); par = np.arange(len(u)); C = np.zeros((len(u), 3)); np.add.at(C, inv, P); C /= np.bincount(inv)[:, None]
    def root(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    F = inv[T]
    for t in F:
        a = root(t[0]); par[root(t[1])] = a; par[root(t[2])] = a
    r = np.array([root(x) for x in F[:, 0]]); out = []
    for c in np.unique(r):                                                # (the Chevrolet's front side windows touch its windscreen: they are windows of their own)
        ids = np.flatnonzero(r == c); q = C[F[ids]]; lo, hi = q.reshape(-1, 3).min(0), q.reshape(-1, 3).max(0)
        if hi[0] - lo[0] > 0.9 and hi[2] > 0.3 > lo[2]:
            nn = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); nn /= np.linalg.norm(nn, axis=1)[:, None] + 1e-12; m = q.mean(1)
            side = (np.abs(nn[:, 0]) > 0.8) & (np.abs(m[:, 0]) > 0.55)
            r[ids[side & (m[:, 0] > 0)]] = -1; r[ids[side & (m[:, 0] < 0)]] = -2
    for c in np.unique(r):
        f = F[r == c]; q = C[f]; nn = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); ar = np.linalg.norm(nn, axis=1); keep = ar > 1e-7; f, q, nn, ar = f[keep], q[keep], nn[keep], ar[keep]
        lo, hi = q.reshape(-1, 3).min(0), q.reshape(-1, 3).max(0); mid = (lo + hi) / 2
        if ar.sum() / 2 < 0.03 or lo[1] < 0.86 and hi[1] < 1.1: continue                   # (a lamp's glass)
        wide = hi[0] - lo[0] > 0.9
        way = np.array([0, 0.5, 0.8 if mid[2] > 0 else -0.8]) if wide else np.array([math.copysign(1, mid[0]), 0.3, 0])
        # (glass drawn from both sides comes twice: the side that faces out is kept. A windscreen that wraps round faces sideways at its ends)
        w2 = q.mean(1) - np.array([0, 0.9, 0.0 if wide else mid[2]]); w2 = np.where(np.abs(q.mean(1)[:, :1]) > 0.55, w2 * [1, .3, 1], way) if wide else np.tile(way, (len(f), 1))
        g = f[(nn * w2).sum(1) > 0]
        if len(g): out.append({'C': C, 'F': g, 'wide': wide, 'z': mid[2], 'x': mid[0], 'lo': lo, 'hi': hi, 'n': nn[(nn * w2).sum(1) > 0].sum(0), 'area': ar[(nn * w2).sum(1) > 0].sum() / 2})
    names = {}
    for p in out:
        p['name'] = ('windscreen' if p['z'] > 0 else 'rear') if p['wide'] else ('left' if p['x'] > 0 else 'right')
        names[p['name']] = names.get(p['name'], 0) + 1; p['name'] += str(names[p['name']]) if names[p['name']] > 1 else ''; p['n'] = p['n'] / np.linalg.norm(p['n'])
    return out


def cells(p, rng):
    """Where the cracks run: points in the window's own plane, each shard being what lies nearest to one of them."""
    n = Vector(p['n']); a = Vector((1, 0, 0)) if p['wide'] else Vector((0, 0, 1)); a = (a - n * a.dot(n)).normalized(); b = n.cross(a); A, B = np.array(a), np.array(b)
    V = p['C'][np.unique(p['F'])]; c = V.mean(0); U = np.stack([(V - c) @ A, (V - c) @ B], 1); lo, hi = U.min(0), U.max(0); pts = []
    if p['name'] == 'windscreen':
        hit = np.array([lo[0] * 0.35 + hi[0] * 0.65, lo[1] * 0.4 + hi[1] * 0.6]); R = np.hypot(*(hi - lo)); r = 0.018
        while r < R:                                                       # rings of splinters, longer the further out
            k = int(9 + 22 * min(1, r / 0.4)); off = rng.uniform(0, 6.28)
            for i in range(k):
                an = off + (i + rng.uniform(-0.28, 0.28)) / k * 6.283; pts.append(hit + np.array([math.cos(an), math.sin(an)]) * r * rng.uniform(0.86, 1.14))
            r *= 1.42
    else:
        want = int(np.clip(p['area'] / 0.0032, 40, 170)); s = math.sqrt(np.prod(hi - lo) / want / 0.8)
        for x in np.arange(lo[0], hi[0] + s, s):
            for y in np.arange(lo[1], hi[1] + s, s): pts.append(np.array([x, y]) + rng.uniform(-0.42, 0.42, 2) * s)
    return np.array(pts), c, A, B


def shards(p, rng):
    pts, c, A, B = cells(p, rng); src = bmesh.new(); vs = {i: src.verts.new(p['C'][i]) for i in np.unique(p['F'])}
    for f in p['F']:
        try: src.faces.new([vs[i] for i in f])
        except ValueError: pass
    out = []
    for i, q in enumerate(pts):
        near = np.argsort(((pts - q) ** 2).sum(1))[1:22]; bm = src.copy()
        for j in near:
            m = (q + pts[j]) / 2; d = pts[j] - q; no = A * d[0] + B * d[1]; co = c + A * m[0] + B * m[1]
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True, dist=1e-6)
            if not bm.faces: break
        if bm.faces and sum(f.calc_area() for f in bm.faces) > 2e-5:
            bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.verts.index_update()
            out.append((np.array([v.co for v in bm.verts]), np.array([[v.index for v in f.verts] for f in bm.faces])))
        bm.free()
    src.free(); return out


def thick(V, F, n, t=0.005):
    """A shard with its two faces and the broken edge between."""
    k = len(V); e = {}
    for f in F:
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])): e[(a, b)] = 1
    rim = [(a, b) for a, b in e if (b, a) not in e]
    return np.concatenate([V, V - n * t]), np.concatenate([F, F[:, ::-1] + k] + ([np.array([[a, a + k, b] for a, b in rim] + [[b, a + k, b + k] for a, b in rim])] if rim else []))


def fall(car, p, rng):
    S = shards(p, rng); scene = reset(); scene.gravity = (0, 0, -9.81); scene.render.fps = SIM
    V, F = body(car); solid = [(bl(P), T) for k, P, T in car['parts'] if not k.endswith('glass')]; n0 = 0; VV, FF = [], []
    for a, b in solid: VV.append(a); FF.append(b + n0); n0 += len(a)
    bpy.ops.rigidbody.world_add(); w = scene.rigidbody_world; w.substeps_per_frame = 6; w.solver_iterations = 12; w.point_cache.frame_start = 1; w.point_cache.frame_end = FRAMES * SIM // FPS + 4
    def add(o, kind, shape):
        bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.rigidbody.object_add(type=kind); r = o.rigid_body; r.collision_shape = shape; r.friction = 0.3; r.restitution = 0.15; r.use_margin = True; r.collision_margin = 0.0015; o.select_set(False); return r
    # (the car round the window as it is, without the glass: what the shards fall over)
    add(obj('car', np.concatenate(VV), np.concatenate(FF)), 'PASSIVE', 'MESH')
    road = obj('road', [(x, y, z) for x in (-8, 8) for y in (-8, 8) for z in (-.15, .15)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    road.location = (0, 0, -0.15); add(road, 'PASSIVE', 'BOX')            # (a box collider is centred on the object's origin)
    out, bodies = p['n'], []
    mid = np.mean([s[0].mean(0) for s in S], 0)
    for i, (sv, sf) in enumerate(S):
        tv, tf = thick(sv, sf, out); c = tv.mean(0); o = obj(f's{i}', bl((tv - c) * 0.96), tf); o.location = bl(c)
        r = add(o, 'ACTIVE', 'CONVEX_HULL'); r.mass = 0.02; r.linear_damping = 0.12; r.angular_damping = 0.2
        # the burst: outwards, away from the middle, a few pieces into the car; given as two keyed pictures, let go at the third
        d = c - mid; go = out * rng.uniform(0.9, 3.8) * (1 if rng.random() > 0.2 else -0.6) + d * rng.uniform(0.6, 2.2) + rng.normal(size=3) * 0.45 + np.array([0, rng.uniform(-0.2, 0.9), 0])
        ax = rng.normal(size=3); ax /= np.linalg.norm(ax); spin = rng.uniform(1, 11)
        o.rotation_mode = 'QUATERNION'
        for f, k in ((1, 0), (3, 2)):
            o.location = bl(c + go * k / SIM); o.rotation_quaternion = Quaternion(Vector(ax), spin * k / SIM); o.keyframe_insert('location', frame=f); o.keyframe_insert('rotation_quaternion', frame=f)
        r.kinematic = True; r.keyframe_insert('kinematic', frame=2); r.kinematic = False; r.keyframe_insert('kinematic', frame=3)
        bodies.append((o, c, tv, tf, sv, sf))
    X = np.zeros((FRAMES, len(S), 3)); Q = np.zeros((FRAMES, len(S), 4)); step = SIM // FPS
    for f in range(1, (FRAMES - 1) * step + 2):
        scene.frame_set(f)
        if (f - 1) % step == 0:
            for i, (o, *_) in enumerate(bodies):
                m = o.matrix_world; q = m.to_quaternion(); X[(f - 1) // step, i] = game(np.array(m.translation)); Q[(f - 1) // step, i] = (q.x, q.z, -q.y, q.w)    # (Blender's axes to the game's)
    return {'shards': [(b[1], b[4], b[5]) for b in bodies], 'X': X, 'Q': Q, 'n': out, 'name': p['name']}


def picture(car, W, path, frame, cam):
    scene = reset(); cols = {'paint': (0.05, 0.32, 0.30), 'chrome': (0.75, 0.75, 0.72), 'matte': (0.03, 0.03, 0.03), 'head': (0.9, 0.85, 0.6), 'tail': (0.5, 0.02, 0.02), 'picture': (0.6, 0.6, 0.55), 'ice': (0.55, 0.85, 0.8)}
    def look(o, k):
        m = bpy.data.materials.new(k); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*cols[k], 1); b.inputs['Roughness'].default_value = 0.2; o.data.materials.append(m)
    for kind, P, T in car['parts']:
        if not kind.endswith('glass'): look(obj(kind, bl(P), T), kind.replace('door-', ''))
    for i, (c, sv, sf) in enumerate(W['shards']):
        tv, tf = thick(sv, sf, W['n']); o = obj('s', bl(tv - c), tf); o.location = bl(W['X'][frame, i]); x, y, z, w = W['Q'][frame, i]; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (w, x, -z, y); look(o, 'ice')
    look(obj('ground', [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)]), 'matte')
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = 4; lo = bpy.data.objects.new('sun', l); lo.rotation_euler = (0.7, 0.35, 0.6); scene.collection.objects.link(lo)
    w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.72, 0.9, 1); scene.world = w
    c = bpy.data.cameras.new('c'); c.lens = 40; co = bpy.data.objects.new('c', c); co.location = bl(np.array(cam)); co.rotation_euler = (Vector(bl(np.array([0.2, 0.7, 0.5]))) - co.location).to_track_quat('-Z', 'Y').to_euler(); scene.collection.objects.link(co); scene.camera = co
    r = scene.render; r.engine = 'CYCLES'; scene.cycles.samples = 12; r.resolution_x, r.resolution_y = 640, 400; r.filepath = path; bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    a = sys.argv[1:]; shots = only = None
    if '--render' in a: i = a.index('--render'); shots = a[i + 1]; del a[i:i + 2]
    if '--only' in a: i = a.index('--only'); only = a[i + 1].split(','); del a[i:i + 2]
    cars = load(a[0])
    for name in (a[2:] or cars):
        save = {}
        for k, p in enumerate(panes(cars[name])):
            if only and p['name'] not in only: continue
            t = time.time(); W = fall(cars[name], p, np.random.default_rng(11 + k)); X = W['X']
            print(name, p['name'], f"area {p['area']:.2f} shards {len(W['shards'])} tris {sum(len(s[2]) for s in W['shards'])}; at rest on the road {np.mean(X[-1][:, 1] < 0.06):.0%}, below it {np.mean(X[-1][:, 1] < -0.05):.0%}, on the car {np.mean(X[-1][:, 1] > 0.12):.0%}, still moving {np.mean(np.linalg.norm(X[-1] - X[-3], axis=1) > 0.02):.0%}; {time.time() - t:.0f}s", flush=True)
            n = p['name']; save[n + '.X'] = X.astype('f4'); save[n + '.Q'] = W['Q'].astype('f4'); save[n + '.n'] = W['n']; save[n + '.c'] = np.array([s[0] for s in W['shards']])
            save[n + '.V'] = np.concatenate([s[1] - s[0] for s in W['shards']]); save[n + '.nv'] = np.array([len(s[1]) for s in W['shards']]); save[n + '.F'] = np.concatenate([s[2] for s in W['shards']]); save[n + '.nf'] = np.array([len(s[2]) for s in W['shards']])
            if shots:
                for f in (0, 6, 16, FRAMES - 1): picture(cars[name], W, os.path.join(shots, f'{name}_{n}_{f:02d}.png'), f, (3.2, 1.9, 4.2) if p['z'] > -0.5 else (3.2, 1.9, -4.2))
        np.savez_compressed(os.path.join(a[1], name + '.npz'), **save)
