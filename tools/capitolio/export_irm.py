# Writes the Capitolio built by build_capitolio.py to assets/capitolio/capitolio.bin in the game's IRM1 format (src/meshbin.js):
#   'IRM1', u32 vertex count, u32 index count, u32 group count, groups (u32 first index, u32 index count, u32 material),
#   f32 positions (metres, y up), f32 normals, f32 uvs, u32 indices.
# The game's model space: x along the front, y up, +z out of the front (Blender -Y), the origin on the ground at the middle of
# the wings' depth. Scaled by SCALE (the game's city is smaller than the real one). UVs are box-mapped in metres / UV_M, so the
# game's stone textures tile at a steady size on every face.
import bpy, struct, os
from mathutils import Vector

SCALE = 0.75
UV_M = 3.0
ORIGIN_Y = float(os.environ.get('CAP_ORIGIN_Y', 25.0))   # Blender y of the model's origin (the Capitolio's wings run 0..50)
ORDER = ['stone', 'trim', 'dark', 'dome', 'roof', 'bronze', 'lead', 'glass', 'flag']   # the group ids (src/nmcapitolio.js MATS uses the same order)
OUT = os.environ.get('CAP_OUT', r'D:\Cuba 1970\assets\capitolio\capitolio.bin')

P, N, U, I, groups = [], [], [], [], []
tris = 0
for gid, name in enumerate(ORDER):
    ob = bpy.data.objects.get(os.environ.get('CAP_PREFIX', 'Capitolio_') + name)
    if not ob or not ob.data.polygons: continue
    me = ob.data
    me.calc_loop_triangles()
    cn = me.corner_normals
    start = len(I); vmap = {}
    for lt in me.loop_triangles:
        idx = []
        fn = lt.normal
        for li in lt.loops:
            v = me.vertices[me.loops[li].vertex_index].co
            n = Vector(cn[li].vector) if me.polygons[lt.polygon_index].use_smooth else fn
            # Blender (x, y, z) -> game (x, z, -y), scaled, origin moved
            gx, gy, gz = v.x * SCALE, v.z * SCALE, -(v.y - ORIGIN_Y) * SCALE
            nx, ny, nz = n.x, n.z, -n.y
            # box mapping on the face's dominant axis
            ax, ay, az = abs(fn.x), abs(fn.z), abs(fn.y)
            if ay >= ax and ay >= az: uu, vv = gx / UV_M, gz / UV_M
            elif ax >= az: uu, vv = gz / UV_M, gy / UV_M
            else: uu, vv = gx / UV_M, gy / UV_M
            key = (round(gx, 4), round(gy, 4), round(gz, 4), round(nx, 3), round(ny, 3), round(nz, 3), round(uu, 4), round(vv, 4))
            k = vmap.get(key)
            if k is None:
                k = len(P) // 3; vmap[key] = k
                P += [gx, gy, gz]; N += [nx, ny, nz]; U += [uu, vv]
            idx.append(k)
        # the axis swap mirrors nothing (it is a rotation), so the winding stays as Blender has it
        I += idx; tris += 1
    groups.append((start, len(I) - start, gid))

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'wb') as f:
    f.write(b'IRM1'); f.write(struct.pack('<III', len(P) // 3, len(I), len(groups)))
    for g in groups: f.write(struct.pack('<III', *g))
    f.write(struct.pack(f'<{len(P)}f', *P)); f.write(struct.pack(f'<{len(N)}f', *N)); f.write(struct.pack(f'<{len(U)}f', *U))
    f.write(struct.pack(f'<{len(I)}I', *I))
xs, ys, zs = P[0::3], P[1::3], P[2::3]
result = {'out': OUT, 'verts': len(P) // 3, 'tris': tris, 'bytes': os.path.getsize(OUT), 'groups': groups,
          'bounds': [[min(xs), max(xs)], [min(ys), max(ys)], [min(zs), max(zs)]]}
