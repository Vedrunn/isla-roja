# Shapes and materials for the engines (build.py). Everything is laid out in the car's own frame: x to the driver's side, y up, z towards the nose, in metres; V() turns that into Blender's axes, and
# the glTF exporter turns it back.
import bpy, bmesh, math, random
from mathutils import Vector, Matrix
PARTS = []; MATS = {}
def V(x, y, z): return Vector((x, -z, y))
AX = {'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'y': Matrix.Identity(4), 'z': Matrix.Rotation(math.pi / 2, 4, 'X')}   # a thing that stands along y, laid along x or z

def add(bm, mat, at=(0, 0, 0), rot=None, smooth=35, m=None):
    me = bpy.data.meshes.new('p'); T = Matrix.Translation(V(*at))
    if rot is not None: T = T @ rot
    if m is not None: T = m @ T
    bm.transform(T); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(smooth)); o = bpy.data.objects.new('p', me); bpy.context.collection.objects.link(o); me.materials.append(mat); PARTS.append(o); return o
def R(ax=0, ay=0, az=0):
    """A turn about the car's x, then y, then z (degrees)."""
    return Matrix.Rotation(math.radians(az), 4, V(0, 0, 1)) @ Matrix.Rotation(math.radians(ay), 4, V(0, 1, 0)) @ Matrix.Rotation(math.radians(ax), 4, V(1, 0, 0))
def soften(bm, b, seg=2, ang=30):
    es = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(ang)]
    if b > 0 and es: bmesh.ops.bevel(bm, geom=es, offset=b, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
def box(w, h, d, at, mat, b=0.004, rot=None, seg=1, top=None, m=None):
    """w across, h high, d long; top=(kx, kz): the top face that much smaller."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        kx, kz = top if top and v.co.z > 0 else (1, 1); v.co = Vector((v.co.x * w * kx, v.co.y * d * kz, v.co.z * h))
    soften(bm, b, seg); return add(bm, mat, at, rot, m=m)
def cyl(r, l, at, mat, axis='y', n=20, b=0.0015, r2=None, rot=None, m=None, seg=1):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=l); soften(bm, b, seg, 50); return add(bm, mat, at, (rot or Matrix.Identity(4)) @ AX[axis], m=m)
def lathe(prof, at, mat, axis='y', n=28, rot=None, m=None, smooth=32):
    """prof: [(radius, height)], from the bottom up."""
    bm = bmesh.new(); rings = []
    for r, h in prof: rings.append([bm.verts.new((max(r, 1e-4) * math.cos(2 * math.pi * i / n), max(r, 1e-4) * math.sin(2 * math.pi * i / n), h)) for i in range(n)])
    for a, c in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], c[(i + 1) % n], c[i]))
    for r, rev in ((rings[0], True), (rings[-1], False)): bm.faces.new(r[::-1] if rev else r)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4); return add(bm, mat, at, (rot or Matrix.Identity(4)) @ AX[axis], smooth, m=m)
def extrude(poly, l, at, mat, axis='z', b=0.005, rot=None, seg=1, m=None):
    """A flat outline [(x, y)] carried l metres along z (or, turned, along x)."""
    bm = bmesh.new(); f = [bm.verts.new(V(x, y, -l / 2)) for x, y in poly]; g = [bm.verts.new(V(x, y, l / 2)) for x, y in poly]; n = len(poly); bm.faces.new(f); bm.faces.new(g[::-1])
    for i in range(n): bm.faces.new((f[i], g[i], g[(i + 1) % n], f[(i + 1) % n]))
    soften(bm, b, seg); return add(bm, mat, at, (rot or Matrix.Identity(4)) @ (R(0, 90, 0) if axis == 'x' else Matrix.Identity(4)), m=m)
def spline(pts, per=6):
    P = [Vector(p) for p in pts]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1:i + 3]
        for k in range(per): t = k / per; out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(P[-2]); return out
def tube(pts, r, mat, n=8, per=6, flat=1.0, rr=None, m=None, straight=False, wave=0):
    """A pipe, hose or cable through the points (car frame). rr(t): its radius along the way. wave: ribs of a corrugated hose."""
    P = [V(*p) for p in (pts if straight else spline(pts, per))]; bm = bmesh.new(); rings = []; up = None
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized(); up = t.orthogonal().normalized() if up is None else (up - t * up.dot(t)).normalized(); s = t.cross(up); q = r * (rr(i / (len(P) - 1)) if rr else 1) * (1 + (wave if i % 2 else 0))
        rings.append([bm.verts.new(p + up * math.cos(2 * math.pi * k / n) * q + s * math.sin(2 * math.pi * k / n) * q * flat) for k in range(n)])
    for a, c in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], c[(i + 1) % n], c[i]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1]); return add(bm, mat, smooth=60, m=m)
def bolt(at, mat, r=0.006, h=0.005, axis='y', rot=None, m=None, washer=True):
    if washer and r > 0.0058: cyl(r * 1.5, 0.0015, at, mat, axis, 9, 0, rot=rot, m=m)
    q = (rot or Matrix.Identity(4)) @ AX[axis]; off = q @ Vector((0, 0, h / 2)); a = Vector(V(*at)) + off; bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r, radius2=r * 0.94, depth=h); return add(bm, mat, (a.x, a.z, -a.y), q, m=m)
def belt(wheels, z, mat, w=0.011, t=0.008):
    """A V-belt in the plane z round pulleys [(x, y, r)], given once round, all on the inside."""
    pts = []
    for i, (x, y, r) in enumerate(wheels):
        px, py, pr = wheels[i - 1]; nx, ny, nr = wheels[(i + 1) % len(wheels)]
        def tang(ax, ay, ar, bx, by, br): d = math.atan2(by - ay, bx - ax); L = math.hypot(bx - ax, by - ay); return d - math.pi / 2 + math.asin(max(-1, min(1, (br - ar) / L))) * -1
        a0 = tang(px, py, pr, x, y, r); a1 = tang(x, y, r, nx, ny, nr)
        while a1 < a0: a1 += 2 * math.pi
        for k in range(9): a = a0 + (a1 - a0) * k / 8; pts.append((x + r * math.cos(a), y + r * math.sin(a), math.cos(a), math.sin(a)))
    bm = bmesh.new(); rings = [[bm.verts.new(V(x + nx * o, y + ny * o, z + s)) for o, s in ((0, w * 0.32), (0, -w * 0.32), (t, -w / 2), (t, w / 2))] for x, y, nx, ny in pts]
    for i in range(len(rings)):
        a, c = rings[i - 1], rings[i]
        for k in range(4): bm.faces.new((a[k], a[(k + 1) % 4], c[(k + 1) % 4], c[k]))
    return add(bm, mat)
def pulley(at, r, mat, grooves=1, hub=None):
    x, y, z = at; pr = [(0.0, -0.008 * grooves - 0.004)]; h = -0.008 * grooves - 0.004; pr += [(r + 0.006, h)]
    for g in range(grooves): pr += [(r + 0.006, h + 0.003), (r - 0.007, h + 0.008), (r + 0.006, h + 0.013), (r + 0.006, h + 0.016)]; h += 0.016
    pr += [(r - 0.004, h + 0.001), (r * 0.8, h - 0.008), (r * 0.42, h - 0.008), (r * 0.36, h + 0.004), (0, h + 0.004)]; lathe(pr, at, mat, 'z', 32)

# ---------------------------------------------------------------- materials: worked out from the shape itself (edges, hollows, which way is up) and noise, then baked
def material(name, col, rough=0.5, metal=0.0, bare=None, wear=0.35, grime=0.6, rust=0.0, dust=0.25, cast=0.0, fine=0.0, second=None, lines=None, streak=0.0):
    """col: linear colour. bare: what shows where the finish has worn off the edges. rust, grime (oil and dirt in the hollows), dust (on what faces up): 0..1. cast: depth of a sand-cast skin (m)."""
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; N.clear(); L = nt.links
    def node(t, **k):
        n = N.new('ShaderNode' + t)
        for a, b in k.items():
            if a.startswith('i_'): n.inputs[a[2:].replace('_', ' ')].default_value = b
            else: setattr(n, a, b)
        return n
    def math_(op, a, b=0.0, c=0.0):
        n = node('Math', operation=op)
        for i, v in enumerate((a, b, c)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    def ramp(v, a, b): n = node('MapRange', clamp=True, interpolation_type='SMOOTHSTEP'); L.new(v, n.inputs[0]); n.inputs[1].default_value = a; n.inputs[2].default_value = b; return n.outputs[0]
    def noise(s, d=4, r=0.6, dim=None): n = node('TexNoise'); n.inputs['Scale'].default_value = s; n.inputs['Detail'].default_value = d; n.inputs['Roughness'].default_value = r; L.new(geo.outputs['Position'] if dim is None else dim, n.inputs['Vector']); return n.outputs['Fac']
    def mix(f, a, b):
        n = node('Mix', data_type='RGBA'); 
        for s, v in ((n.inputs[0], f), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, tuple): s.default_value = (*v, 1) if len(v) == 3 else v
            elif isinstance(v, (int, float)): s.default_value = v
            else: L.new(v, s)
        return n.outputs[2]
    def lerp(f, a, b): return math_('ADD', math_('MULTIPLY', f, b), math_('MULTIPLY', math_('SUBTRACT', 1.0, f), a))
    geo = node('NewGeometry'); bev = node('Bevel', samples=4); bev.inputs['Radius'].default_value = 0.0035; dot = node('VectorMath', operation='DOT_PRODUCT'); L.new(bev.outputs[0], dot.inputs[0]); L.new(geo.outputs['Normal'], dot.inputs[1]); edge = ramp(math_('SUBTRACT', 1.0, dot.outputs['Value']), 0.015, 0.16)
    ao = node('AmbientOcclusion', samples=8); ao.inputs['Distance'].default_value = 0.035; hollow = ramp(math_('SUBTRACT', 1.0, ao.outputs['AO']), 0.22, 0.85); wide = node('AmbientOcclusion', samples=8); wide.inputs['Distance'].default_value = 0.16
    big, mid, small = noise(9), noise(38), noise(150, 3)
    sep = node('SeparateXYZ'); L.new(geo.outputs['Normal'], sep.inputs[0]); up = ramp(sep.outputs['Z'], 0.45, 0.95)
    # the finish itself: never one colour
    c = mix(ramp(big, 0.35, 0.7), tuple(v * 0.8 for v in col), tuple(min(1, v * 1.18) for v in col)); 
    if second: c = mix(ramp(mid, 0.45, 0.62), c, second)
    if lines:  # stamped or moulded lines: (scale, depth, axis)
        w = node('TexWave', wave_type='BANDS', bands_direction=lines[2]); w.inputs['Scale'].default_value = lines[0]; L.new(geo.outputs['Position'], w.inputs['Vector']); lin = w.outputs['Fac']; c = mix(ramp(lin, 0.45, 0.1), c, tuple(v * 0.25 for v in col))
    ro = math_('ADD', rough, math_('MULTIPLY', math_('SUBTRACT', mid, 0.5), 0.35)); me = metal
    worn = math_('MULTIPLY', math_('MULTIPLY', edge, ramp(mid, 0.38, 0.6)), wear * 1.6); worn = ramp(worn, 0.12, 0.45)
    if bare: c = mix(worn, c, bare); ro = lerp(worn, ro, 0.38); me = lerp(worn, me, 1.0)
    if rust > 0:
        ru = ramp(math_('ADD', math_('ADD', math_('MULTIPLY', big, 0.55), math_('MULTIPLY', small, 0.45)), math_('MULTIPLY', hollow, 0.18)), 0.86 - 0.62 * rust, 1.0 - 0.52 * rust); rc = mix(ramp(small, 0.35, 0.66), (0.055, 0.016, 0.007), (0.24, 0.075, 0.022)); c = mix(ru, c, rc); ro = lerp(ru, ro, 0.92); me = lerp(ru, me, 0.0)
    if streak > 0:
        sx = node('Mapping'); sx.inputs['Scale'].default_value = (60, 60, 4); L.new(geo.outputs['Position'], sx.inputs['Vector']); st = math_('MULTIPLY', ramp(noise(1, 3, 0.6, sx.outputs[0]), 0.52, 0.72), streak); c = mix(st, c, (0.012, 0.009, 0.006)); ro = lerp(st, ro, 0.3)
    if grime > 0:
        pos = node('SeparateXYZ'); L.new(geo.outputs['Position'], pos.inputs[0]); low = ramp(pos.outputs['Z'], -0.22, -0.58)        # the lower down, the oilier
        film = ramp(math_('ADD', math_('ADD', math_('MULTIPLY', big, 0.7), math_('MULTIPLY', small, 0.3)), math_('MULTIPLY', low, 0.24)), 0.5, 0.74)
        g = math_('MULTIPLY', ramp(math_('ADD', math_('ADD', hollow, math_('MULTIPLY', film, 0.5)), math_('MULTIPLY', math_('SUBTRACT', mid, 0.5), 0.9)), 0.24, 0.85), grime); c = mix(g, c, (0.011, 0.0085, 0.006)); ro = lerp(g, ro, lerp(ramp(big, 0.4, 0.6), 0.34, 0.75)); me = lerp(g, me, 0.0)
    if dust > 0:
        d = math_('MULTIPLY', math_('MULTIPLY', up, ramp(math_('ADD', math_('MULTIPLY', big, 0.75), math_('MULTIPLY', small, 0.25)), 0.22, 0.85)), dust); c = mix(d, c, (0.16, 0.125, 0.085)); ro = lerp(d, ro, 0.9); me = lerp(d, me, 0.0)
    hgt = None
    for v, k in ((math_('MULTIPLY', small, 1), cast), (math_('MULTIPLY', noise(420, 2), 1), fine), (lin if lines else None, lines[1] if lines else 0)):
        if v is not None and k: q = math_('MULTIPLY', v, k); hgt = q if hgt is None else math_('ADD', hgt, q)
    bs = node('BsdfPrincipled'); out = node('OutputMaterial'); em = node('Emission')
    if hgt is not None: b = node('Bump'); b.inputs['Strength'].default_value = 1; b.inputs['Distance'].default_value = 1; L.new(hgt, b.inputs['Height']); L.new(bev.outputs[0], b.inputs['Normal']); L.new(b.outputs[0], bs.inputs['Normal'])
    else: L.new(bev.outputs[0], bs.inputs['Normal'])
    orm = node('CombineColor'); L.new(math_('MULTIPLY', wide.outputs['AO'], 1), orm.inputs[0])
    for v, s, t in ((ro, orm.inputs[1], bs.inputs['Roughness']), (me, orm.inputs[2], bs.inputs['Metallic'])):
        if isinstance(v, (int, float)): s.default_value = v; t.default_value = v
        else: v = math_('MINIMUM', math_('MAXIMUM', v, 0.04), 1.0); L.new(v, s); L.new(v, t)
    L.new(c, bs.inputs['Base Color']); L.new(bs.outputs[0], out.inputs[0]); m['nodes'] = (bs.name, out.name, em.name); MATS[name] = m; m['c'] = [c.node.name, orm.name]; m['cs'] = c.identifier; return m
def wire_for(what):
    """Every material shows one of its maps as light, for baking: 'col', 'orm' or 'bsdf'."""
    for m in MATS.values():
        nt = m.node_tree; N = nt.nodes; bs, out, em = (N[k] for k in m['nodes']); cn, on = m['c']
        if what == 'bsdf': nt.links.new(bs.outputs[0], out.inputs[0]); continue
        src = next(s for s in N[cn].outputs if s.identifier == m['cs']) if what == 'col' else N[on].outputs[0]; nt.links.new(src, em.inputs[0]); nt.links.new(em.outputs[0], out.inputs[0])
