# The Tommy gun's drum: "Tommy Gun" by lokeig (https://sketchfab.com/3d-models/tommy-gun-3f3eecc0307f499e8d1fc16d56d74c83, CC BY-NC 4.0).
# tommy.bin was first made from an FBX of the same model whose seventeen drum pieces had lost their own turns: the drum lay along the barrel, its key and plates
# inside out. This puts the drum together again as it is in the GLB (its faces to the front and the back, as on the real gun) and writes it into tommy.bin
# as group 1; the other groups (0 the body, 2 the cocking knob, 3 the trigger) are kept as they are, and so are the textures.
#   blender -b --factory-startup --python build_drum.py -- <tommy_gun.glb> <assets/guns/tommy.bin>
import bpy, sys, struct, numpy as np
GLB, BIN = sys.argv[sys.argv.index('--') + 1:]
OFF = (23.7, 0.0, -12.184, 20.83)                   # glb metres -> gun cm: x*100 + 23.7, z*100 - 12.184, -(y*100 + 20.83), measured on the body, which is the same mesh in both
b = open(BIN, 'rb').read(); nv, ni, ng = struct.unpack('<III', b[4:16]); o = 16
groups = [struct.unpack('<III', b[o + 12 * i:o + 12 * i + 12]) for i in range(ng)]; o += 12 * ng
P = np.frombuffer(b, '<f4', nv * 3, o).reshape(-1, 3); o += nv * 12; N = np.frombuffer(b, '<f4', nv * 3, o).reshape(-1, 3); o += nv * 12
U = np.frombuffer(b, '<f4', nv * 2, o).reshape(-1, 2); o += nv * 8; I = np.frombuffer(b, '<u4', ni, o)

def drum():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB); bpy.context.view_layer.update()
    pos, nor, uvs, idx = [], [], [], []
    for ob in [ob for ob in bpy.data.objects if ob.type == 'MESH' and 'Material #31' in ob.name]:
        me, m = ob.data, ob.matrix_world; me.calc_loop_triangles(); uv, cn, mn = me.uv_layers[0].data, me.corner_normals, m.to_3x3().inverted().transposed(); seen = {}
        for t in me.loop_triangles:
            for l in t.loops:
                v = me.loops[l].vertex_index; u = uv[l].uv; q = (mn @ cn[l].vector).normalized(); key = (v, round(u[0], 5), round(u[1], 5), *(round(a, 2) for a in q))
                if key not in seen:
                    c = m @ me.vertices[v].co; seen[key] = len(pos)
                    pos.append((c.x * 100 + OFF[0], c.z * 100 + OFF[2], -(c.y * 100 + OFF[3]))); nor.append((q.x, q.z, -q.y)); uvs.append((u[0], 1 - u[1]))   # (the pictures are kept top first)
                idx.append(seen[key])
    return np.array(pos, 'f4'), np.array(nor, 'f4'), np.array(uvs, 'f4'), np.array(idx, 'u4')

out, og, at, start = [], [], 0, 0
for s, c, g in groups:
    if g == 1: p, n, u, i = drum()
    else: v, i = np.unique(I[s:s + c], return_inverse=True); p, n, u = P[v], N[v], U[v]
    if g == 1:
        old = np.unique(I[s:s + c]); uv = lambda a: set(map(tuple, np.round(a, 3).tolist())); print('DRUM triangles', c // 3, '->', len(i) // 3, 'uv kept', len(uv(U[old]) & uv(u)), 'of', len(uv(U[old])), 'cm', p.min(0).round(2), p.max(0).round(2))
    else: assert np.array_equal(p[i], P[I[s:s + c]]) and np.array_equal(u[i], U[I[s:s + c]])
    out.append((p, n, u, i.reshape(-1) + at)); og.append((start, len(i.reshape(-1)), g)); at += len(p); start += len(i.reshape(-1))
with open(BIN, 'wb') as f:
    f.write(b'IRM1' + struct.pack('<III', at, start, len(og))); [f.write(struct.pack('<III', *g)) for g in og]
    for k, t in ((0, '<f4'), (1, '<f4'), (2, '<f4'), (3, '<u4')): f.write(np.concatenate([a[k] for a in out]).astype(t).tobytes())
print('MESH verts', nv, '->', at, 'tris', ni // 3, '->', start // 3)
