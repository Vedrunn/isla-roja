"""Isla Roja: a small kit for building the game's vehicles in Blender (run headless, see build.py).

Conventions while modelling (so a model can be built the natural way round):
    +Y is FORWARD (the nose), +X is the vehicle's RIGHT, +Z is up, the origin is on the ground in the middle of the vehicle.
    Everything is parented under a root empty that is turned half a turn about Z for the export, which puts the nose on the game's +Z
    (three.js, y up, after glTF's Y-up conversion) and the right-hand side on the game's -X.
Names that the game reads (src/vehmodels.js) are given by the model scripts: 'wheel_*', 'turret', 'rotor', 'prop' ...
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Euler

TAU = math.tau
V = Vector


# ------------------------------------------------------------------------------------------------ scene
def reset():
    CAMO.clear()
    TEXSET.clear()
    MANIFEST.clear()
    EXTRA.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for d in list(coll):
            coll.remove(d)
    global MATS, ROOT
    MATS = {}
    ROOT = bpy.data.objects.new('ROOT', None)
    bpy.context.scene.collection.objects.link(ROOT)
    bpy.context.scene.unit_settings.system = 'METRIC'
    return ROOT


MATS = {}
ROOT = None


def srgb(h):
    """'#rrggbb' -> linear rgba (Blender's colour fields are linear)."""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c] + [1.0]


def mat(name, color, rough=0.6, metal=0.0, emit=None, emit_strength=1.0, alpha=None, spec=0.5):
    """A Principled material (one per name). `emit`: a glow colour; `alpha`: 0..1 for glass."""
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if 'Specular IOR Level' in b.inputs:
        b.inputs['Specular IOR Level'].default_value = spec
    if emit:
        b.inputs['Emission Color'].default_value = srgb(emit)
        b.inputs['Emission Strength'].default_value = emit_strength
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha
        if hasattr(m, 'surface_render_method'):
            m.surface_render_method = 'BLENDED'
        elif hasattr(m, 'blend_method'):
            m.blend_method = 'BLEND'
    m.diffuse_color = srgb(color)
    MATS[name] = m
    return m


# ------------------------------------------------------------------------------------------------ objects
def _link(obj, parent):
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent if parent is not None else ROOT


def finish(name, bm, materials, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), smooth=True, sharp=32, matidx=None):
    """bmesh -> object. `materials`: a material or a list (faces use bm face.material_index)."""
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    mats = materials if isinstance(materials, (list, tuple)) else [materials]
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    ob.rotation_euler = rot
    _link(ob, parent)
    if smooth:
        shade(ob, sharp)
    return ob


def shade(ob, angle=32):
    """Smooth shading with hard edges where the faces meet at more than `angle` degrees."""
    me = ob.data
    for p in me.polygons:
        p.use_smooth = True
    bm = bmesh.new()
    bm.from_mesh(me)
    lim = math.radians(angle)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.calc_face_angle(0) <= lim
        else:
            e.smooth = True
    bm.to_mesh(me)
    bm.free()


def apply_mods(ob):
    """Bake the modifiers into the mesh."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, depsgraph=dg)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    me.materials.clear()
    for m in old.materials:
        me.materials.append(m)
    bpy.data.meshes.remove(old)
    return ob


def bevel_mod(ob, width=0.02, segs=2, angle=40, apply=True):
    m = ob.modifiers.new('bevel', 'BEVEL')
    m.width = width
    m.segments = segs
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle)
    m.harden_normals = False
    if apply:
        apply_mods(ob)
        weighted(ob)
    return ob


def weighted(ob, weight=50):
    """Hard-surface shading: smooth everywhere, normals weighted by face area, so big flat faces stay flat and only the bevels round off."""
    for p in ob.data.polygons:
        p.use_smooth = True
    for e in ob.data.edges:
        e.use_edge_sharp = False
    m = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
    m.mode = 'FACE_AREA'
    m.weight = weight
    m.keep_sharp = False
    m.thresh = 0.01
    apply_mods(ob)
    return ob


def subsurf(ob, levels=1, apply=True):
    m = ob.modifiers.new('sub', 'SUBSURF')
    m.levels = levels
    m.render_levels = levels
    if apply:
        apply_mods(ob)
    return ob


def mirror_x(ob, apply=True, merge=0.002):
    m = ob.modifiers.new('mir', 'MIRROR')
    m.use_axis[0] = True
    m.use_clip = True
    m.merge_threshold = merge
    if apply:
        apply_mods(ob)
    return ob


def boolean(ob, cutter, op='DIFFERENCE', apply=True, delete_cutter=True):
    m = ob.modifiers.new('bool', 'BOOLEAN')
    m.operation = op
    m.object = cutter
    m.solver = 'EXACT'
    if apply:
        apply_mods(ob)
    if delete_cutter:
        me = cutter.data
        bpy.data.objects.remove(cutter)
        bpy.data.meshes.remove(me)
    return ob


# ------------------------------------------------------------------------------------------------ primitives (each returns an object)
def box(name, size, loc, m, parent=None, bev=0.0, bsegs=2, rot=(0, 0, 0), taper=None):
    """A box centred at `loc`. `taper`=(tx, tz): scale of the top face in x and y (a slanted, tapering block)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
        if taper and v.co.z > 0:
            v.co.x *= taper[0]
            v.co.y *= taper[1]
    ob = finish(name, bm, m, parent, loc, rot)
    if bev:
        bevel_mod(ob, bev, bsegs)
    return ob


def cyl(name, r, length, loc, m, axis='Y', parent=None, segs=24, r2=None, caps=True, rot=None, bev=0.0):
    """A cylinder (a cone if r2) along `axis`, centred at `loc`."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=segs, radius1=r, radius2=(r if r2 is None else r2), depth=length)
    ob = finish(name, bm, m, parent, loc)
    if axis == 'Y':
        ob.rotation_euler = (math.pi / 2, 0, 0)
    elif axis == 'X':
        ob.rotation_euler = (0, math.pi / 2, 0)
    if rot:
        ob.rotation_euler = rot
    bpy.context.view_layer.update()
    if bev:
        bevel_mod(ob, bev, 2)
    return ob


def sphere(name, r, loc, m, parent=None, scale=(1, 1, 1), segs=24, rings=14):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    return finish(name, bm, m, parent, loc)


def superring(cx, cy, cz, a, b, p=2.0, n=24, plane='XZ', rot=0.0, flat_bottom=None):
    """Points of a super-ellipse |x/a|^p+|z/b|^p=1 centred (cx,cy,cz) in the XZ plane (a cross-section of something running along Y).
    flat_bottom: z below which the ring is cut flat at -b*flat_bottom."""
    pts = []
    for i in range(n):
        t = TAU * i / n
        c, s = math.cos(t), math.sin(t)
        x = a * math.copysign(abs(c) ** (2 / p), c)
        z = b * math.copysign(abs(s) ** (2 / p), s)
        if flat_bottom is not None:
            z = max(z, -b * flat_bottom)
        pts.append(V((cx + x, cy, cz + z)))
    return pts


def loft(name, rings, m, parent=None, cap_start=True, cap_end=True, loc=(0, 0, 0), smooth=True, sharp=40, flip=False):
    """Skin a list of rings (equal point counts, in order along the length) into one closed surface."""
    n = len(rings[0])
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    for i in range(len(rings) - 1):
        for j in range(n):
            k = (j + 1) % n
            f = [vs[i][j], vs[i][k], vs[i + 1][k], vs[i + 1][j]]
            bm.faces.new(f[::-1] if flip else f)
    if cap_start:
        bm.faces.new(vs[0] if flip else vs[0][::-1])
    if cap_end:
        bm.faces.new(vs[-1][::-1] if flip else vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(name, bm, m, parent, loc, smooth=smooth, sharp=sharp)


def prism(name, poly, depth, m, parent=None, plane='YZ', x0=0.0, loc=(0, 0, 0), bev=0.0, bsegs=2):
    """Extrude a 2D outline: `poly` = [(a, b)...] drawn in the YZ plane (a = y forward, b = z up) and pushed along X by `depth`,
    starting at x0 (so it spans x0..x0+depth).  plane 'XY' draws in x,y and pushes along z (a plan view extruded up)."""
    bm = bmesh.new()
    if plane == 'YZ':
        lo = [bm.verts.new((x0, a, b)) for a, b in poly]
        hi = [bm.verts.new((x0 + depth, a, b)) for a, b in poly]
    else:
        lo = [bm.verts.new((a, b, x0)) for a, b in poly]
        hi = [bm.verts.new((a, b, x0 + depth)) for a, b in poly]
    n = len(poly)
    for j in range(n):
        k = (j + 1) % n
        bm.faces.new([lo[j], lo[k], hi[k], hi[j]])
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = finish(name, bm, m, parent, loc, smooth=False)
    if bev:
        bevel_mod(ob, bev, bsegs)
        shade(ob, 40)
    return ob


def tube(name, pts, r, m, parent=None, segs=8, loc=(0, 0, 0)):
    """A pipe of radius r along the polyline `pts` (mitred, no caps smoothing): rails, antennas, handrails."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = max(1, segs // 4 - 1)
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (p[0], p[1], p[2], 1)
    cu.materials.append(m)
    ob = bpy.data.objects.new(name, cu)
    ob.location = loc
    _link(ob, parent)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()), depsgraph=bpy.context.evaluated_depsgraph_get())
    ob2 = bpy.data.objects.new(name, me)
    ob2.location = loc
    bpy.context.scene.collection.objects.unlink(ob)
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    me.materials.clear()
    me.materials.append(m)
    _link(ob2, parent)
    for p in me.polygons:
        p.use_smooth = True
    return ob2


def text(name, s, size, loc, m, parent=None, rot=(0, 0, 0), depth=0.01, bold=True, align='CENTER'):
    """Flat 3D lettering."""
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = s
    cu.size = size
    cu.extrude = depth
    cu.align_x = align
    cu.align_y = 'CENTER'
    ob = bpy.data.objects.new(name, cu)
    ob.location = loc
    ob.rotation_euler = rot
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    me.materials.clear()
    me.materials.append(m)
    ob2 = bpy.data.objects.new(name, me)
    ob2.location = loc
    ob2.rotation_euler = rot
    _link(ob2, parent)
    for p in me.polygons:
        p.use_smooth = False
    return ob2


def pivot(name, loc, parent=None, rot=(0, 0, 0)):
    """An empty whose origin is where something rotates (turret ring, wheel axle, rotor hub)."""
    e = bpy.data.objects.new(name, None)
    e.location = loc
    e.rotation_euler = rot
    _link(e, parent)
    return e


def reparent_keep(ob, new_parent):
    """Parent `ob` to `new_parent` keeping its world position."""
    bpy.context.view_layer.update()
    mw = ob.matrix_world.copy()
    ob.parent = new_parent
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_world = mw
    bpy.context.view_layer.update()


def join(objs, name, parent=None):
    """Merge mesh objects (same parent frame) into one, keeping every material slot."""
    objs = [o for o in objs if o is not None]
    bm = bmesh.new()
    slots, index = [], {}
    for o in objs:
        me = o.data
        remap = {}
        for i, m in enumerate(me.materials):
            if m not in index:
                index[m] = len(slots)
                slots.append(m)
            remap[i] = index[m]
        mw = o.matrix_world if o.parent is None else (o.parent.matrix_world.inverted() @ o.matrix_world)
        b2 = bmesh.new()
        b2.from_mesh(me)
        b2.transform(o.matrix_local if o.parent is not None else o.matrix_world)
        for f in b2.faces:
            f.material_index = remap.get(f.material_index, 0)
        tmp = bpy.data.meshes.new('tmp')
        b2.to_mesh(tmp)
        b2.free()
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    for o in objs:
        me = o.data
        bpy.data.objects.remove(o)
        if me.users == 0:
            bpy.data.meshes.remove(me)
    out = finish(name, bm, slots, parent, smooth=False)
    return out


# ------------------------------------------------------------------------------------------------ the shared bits (wheels, lamps...)
def wheel(name, r, w, loc, tyre_mat, rim_mat, hub_mat=None, parent=None, tread=True, lugs=8, dish=0.35, segs=40, mirror=1, piv=None, xoff=0.0, bead=0.62, rim=True):
    """A road wheel on the X axis with its origin at the axle: tyre + rim (a separate pivot object, so the game can spin and steer it).
    The tyre is the widest mesh (src/tyreflat.js reads its radius off the bounding box)."""
    piv = piv or pivot(name, loc, parent)
    # tyre: rounded profile swept round the axle, with chevron-ish tread blocks
    bm = bmesh.new()
    prof = []
    hw = w / 2
    rr = r * bead          # inner (bead) radius
    sh = min(hw * 0.55, (r - rr) * 0.6)   # shoulder radius
    # outline in (axial x, radial y)
    prof = [(-hw, rr), (-hw, r - sh), (-hw + sh * 0.3, r - sh * 0.3), (-hw + sh, r), (hw - sh, r), (hw - sh * 0.3, r - sh * 0.3), (hw, r - sh), (hw, rr)]
    rings = []
    for (ax, ra) in prof:
        row = []
        for i in range(segs):
            t = TAU * i / segs
            rad = ra
            if tread and ra >= r - 1e-6:
                rad = ra + (0.0 if (i % 2 == 0) else -r * 0.035)
            row.append(bm.verts.new((ax + xoff, rad * math.cos(t), rad * math.sin(t))))
        rings.append(row)
    for i in range(len(prof) - 1):
        for j in range(segs):
            k = (j + 1) % segs
            bm.faces.new([rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]])
    # close the bead side: a flat annulus is not needed (the rim covers it) but keep it watertight
    bm.faces.new(rings[0][::-1]) if False else None
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    tyre = finish(name + '_tyre', bm, tyre_mat, piv, sharp=50)
    # rim: dished disc with a raised hub and bolt ring
    bm = bmesh.new()
    prof = [(-hw * 0.7, rr), (-hw * 0.7, rr * 0.3), (-hw * 0.7 + dish * hw, rr * 0.22), (-hw * 0.7 + dish * hw, rr * 0.12), (-hw * 0.7 + dish * hw + 0.03, rr * 0.1), (-hw * 0.7 + dish * hw + 0.03, 0.0)]
    rr_rows = []
    for (ax, ra) in prof:
        rr_rows.append([bm.verts.new((ax * mirror + xoff, ra * math.cos(TAU * i / 24), ra * math.sin(TAU * i / 24))) for i in range(24)])
    for i in range(len(prof) - 1):
        for j in range(24):
            k = (j + 1) % 24
            bm.faces.new([rr_rows[i][j], rr_rows[i][k], rr_rows[i + 1][k], rr_rows[i + 1][j]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if rim:
        finish(name + '_rim', bm, rim_mat, piv, sharp=50)
    else:
        bm.free()
    return piv


# ------------------------------------------------------------------------------------------------ camouflage
CAMO = {}


def camo(m, base, c2, c3, c4, scale=0.85):
    """Give the Principled material `m` a 4-colour camouflage (blotches of noise in OBJECT space, hard-edged) for the renders.  The GLB keeps the flat
    `base` colour (camo_off) and the game paints the same sort of pattern in its own shader (src/vehmodels.js), so the preview shows the intent."""
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    cur = None
    cols = [(c2, 0.555, 1.0, 0.0), (c3, 0.585, 1.35, 11.0), (c4, 0.655, 2.1, 27.0)]
    base_in = nt.nodes.new('ShaderNodeRGB')
    base_in.outputs[0].default_value = srgb(base)
    cur = base_in.outputs[0]
    for col, thr, sc, off in cols:
        mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Location'].default_value = (off, off * 0.7, off * 1.3)
        nz = nt.nodes.new('ShaderNodeTexNoise')
        nz.noise_dimensions = '3D'
        nz.inputs['Scale'].default_value = scale * sc
        nz.inputs['Detail'].default_value = 2.0
        nz.inputs['Roughness'].default_value = 0.55
        rp = nt.nodes.new('ShaderNodeValToRGB')
        rp.color_ramp.interpolation = 'LINEAR'
        rp.color_ramp.elements[0].position = thr
        rp.color_ramp.elements[1].position = thr + 0.012
        rp.color_ramp.elements[0].color = (0, 0, 0, 1)
        rp.color_ramp.elements[1].color = (1, 1, 1, 1)
        cc = nt.nodes.new('ShaderNodeRGB')
        cc.outputs[0].default_value = srgb(col)
        mx = nt.nodes.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
        nt.links.new(nz.outputs['Fac'], rp.inputs['Fac'])
        nt.links.new(rp.outputs['Color'], mx.inputs['Factor'])
        nt.links.new(cur, mx.inputs[6])
        nt.links.new(cc.outputs[0], mx.inputs[7])
        cur = mx.outputs[2]
    link = nt.links.new(cur, b.inputs['Base Color'])
    b.inputs['Base Color'].default_value = srgb(base)
    CAMO[m.name] = link
    return m


def camo_off():
    """Detach the camo from Base Color (the exporter then writes the flat base colour)."""
    for name, link in list(CAMO.items()):
        m = bpy.data.materials[name]
        out = link.from_socket
        m.node_tree.links.remove(link)
        CAMO[name] = out


def camo_on():
    for name, out in list(CAMO.items()):
        m = bpy.data.materials[name]
        CAMO[name] = m.node_tree.links.new(out, m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])


# ------------------------------------------------------------------------------------------------ textures (box-projected from object coordinates, no UVs)
TEXDIR = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'vehicles', 'tex'))
TEXSET = {}      # material name -> (link, image-node output) so the exporter can take the textures off (GLB keeps flat colours; the game projects the same maps)
EXTRA = {}       # more data for the game, written into the same JSON (the tank's track path)
MANIFEST = {}    # material name -> {tex, scale, mode, strength}  written next to the GLB for the game


def texture(m, name, scale, mode='mul', strength=1.0, base=None):
    """Project assets/vehicles/tex/<name>.jpg onto material `m` from the object's own coordinates (box mapping, `scale` metres per tile).
    mode 'mul': a data map (neutral 0.8) multiplies the base colour by value*1.25;  mode 'albedo': the map IS the colour (the camouflage)."""
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    img = bpy.data.images.get(name + '.jpg') or bpy.data.images.load(os.path.join(TEXDIR, name + '.jpg'))
    img.colorspace_settings.name = 'sRGB' if mode == 'albedo' else 'Non-Color'
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / scale,) * 3
    it = nt.nodes.new('ShaderNodeTexImage')
    it.image = img
    it.projection = 'BOX'
    it.projection_blend = 0.25
    it.interpolation = 'Smart'
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], it.inputs['Vector'])
    out = it.outputs['Color']
    if mode == 'mul':
        gain = nt.nodes.new('ShaderNodeVectorMath')
        gain.operation = 'SCALE'
        gain.inputs['Scale'].default_value = 1.25
        nt.links.new(out, gain.inputs[0])
        base_rgb = nt.nodes.new('ShaderNodeRGB')
        base_rgb.outputs[0].default_value = b.inputs['Base Color'].default_value
        mx = nt.nodes.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        mx.blend_type = 'MULTIPLY'
        mx.inputs['Factor'].default_value = strength
        nt.links.new(base_rgb.outputs[0], mx.inputs[6])
        nt.links.new(gain.outputs[0], mx.inputs[7])
        out = mx.outputs[2]
    link = nt.links.new(out, b.inputs['Base Color'])
    TEXSET[m.name] = link
    MANIFEST[m.name] = dict(tex=name, scale=scale, mode=mode, strength=strength)
    return m


def textures_off():
    for name, link in list(TEXSET.items()):
        out = link.from_socket
        bpy.data.materials[name].node_tree.links.remove(link)
        TEXSET[name] = out


def textures_on():
    for name, out in list(TEXSET.items()):
        m = bpy.data.materials[name]
        TEXSET[name] = m.node_tree.links.new(out, m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])


# ------------------------------------------------------------------------------------------------ rendering and export
def setup_world(top='#cfd6dc', bottom='#8d9296', strength=1.0):
    w = bpy.data.worlds.new('W')
    w.use_nodes = True
    nt = w.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.38
    ramp.color_ramp.elements[0].color = srgb(bottom)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = srgb(top)
    nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
    nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = strength
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    bpy.context.scene.world = w


def render(path, cam_loc, target, lens=40, size=(1280, 800), sun=(0.5, -0.35, 0.8), sun_energy=3.2, ground=None, bg=None, samples=48, hide=()):
    """Render the model from `cam_loc` looking at `target` (world coordinates in the MODELLING frame, i.e. before the export turn)."""
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        if o.type in ('CAMERA', 'LIGHT') or o.name.startswith('_pv'):
            bpy.data.objects.remove(o)
    cam = bpy.data.cameras.new('_pvcam')
    cam.lens = lens
    cam.clip_start = 0.05
    cam.clip_end = 400
    co = bpy.data.objects.new('_pvcam', cam)
    sc.collection.objects.link(co)
    co.location = cam_loc
    d = V(target) - V(cam_loc)
    co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co
    sd = bpy.data.lights.new('_pvsun', 'SUN')
    sd.energy = sun_energy
    sd.angle = math.radians(6)
    so = bpy.data.objects.new('_pvsun', sd)
    sc.collection.objects.link(so)
    so.rotation_euler = V((-sun[0], -sun[1], -sun[2])).to_track_quat('-Z', 'Y').to_euler()
    fill = bpy.data.lights.new('_pvfill', 'AREA')
    fill.energy = 220
    fill.size = 8
    fo = bpy.data.objects.new('_pvfill', fill)
    sc.collection.objects.link(fo)
    fo.location = (V(target) + V((-6, -5, 4)))
    fo.rotation_euler = (V(target) - fo.location).to_track_quat('-Z', 'Y').to_euler()
    if ground:
        g = bpy.data.objects.get('_pvground')
        if g is None:
            bm = bmesh.new()
            bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60)
            me = bpy.data.meshes.new('_pvground')
            bm.to_mesh(me)
            bm.free()
            g = bpy.data.objects.new('_pvground', me)
            sc.collection.objects.link(g)
            gm = mat('_pvgroundm', ground, 0.95)
            me.materials.append(gm)
    sc.render.engine = 'BLENDER_EEVEE'
    try:
        sc.eevee.taa_render_samples = samples
        sc.eevee.use_raytracing = True
        sc.eevee.ray_tracing_method = 'SCREEN'
        sc.eevee.use_shadows = True
    except Exception:
        pass
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    try:
        sc.view_settings.view_transform = 'AgX'
        sc.view_settings.look = 'None'
    except Exception:
        pass
    for h in hide:
        h.hide_render = True
    bpy.ops.render.render(write_still=True)
    for h in hide:
        h.hide_render = False
    return path


def export_glb(path, root=None):
    """Write the model as a GLB: the root is turned half a turn about Z so the nose goes to the game's +Z."""
    root = root or ROOT
    for o in list(bpy.data.objects):
        if o.type in ('CAMERA', 'LIGHT') or o.name.startswith('_pv'):
            bpy.data.objects.remove(o)
    root.rotation_euler = (0, 0, math.pi)
    bpy.context.view_layer.update()
    camo_off()
    textures_off()
    for o in bpy.data.objects:
        o.select_set(False)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    kw = dict(filepath=path, export_format='GLB', use_selection=False, export_apply=True, export_yup=True, export_cameras=False, export_lights=False,
              export_animations=False, export_extras=False, export_texcoords=False)
    try:
        bpy.ops.export_scene.gltf(**kw)
    except TypeError:
        kw.pop('export_texcoords', None)
        bpy.ops.export_scene.gltf(**kw)
    root.rotation_euler = (0, 0, 0)
    camo_on()
    textures_on()
    import json
    with open(os.path.splitext(path)[0] + '.json', 'w') as f:
        json.dump(dict(materials=MANIFEST, **EXTRA), f)
    return path


def stats():
    tris = 0
    objs = 0
    for o in bpy.data.objects:
        if o.type == 'MESH':
            objs += 1
            tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
    return dict(meshes=objs, tris=tris)
