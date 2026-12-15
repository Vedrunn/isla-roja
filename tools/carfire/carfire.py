# Isla Roja: the fire and the explosion of a burning car, simulated in Blender (Mantaflow gas) and rendered into flipbooks for the game.
#
#   blender -b --factory-startup --python tools/carfire/carfire.py -- <fx> [stages]
#
#   fx:      flames     a burning car's flames: separate tongues that curl, tear and lick, yellow inside and orange-red at the edges (a seamless loop)
#            explosion  a petrol tank going up: a tall billowing fireball of rolling lobes, bright yellow-orange with dark creases of soot,
#                       rising into black smoke (64 frames)
#   stages:  bake render pack  (default: all three)
#
# Each effect is simulated once at high resolution (fire + smoke, with the noise up-res for the small curls), then every frame is rendered
# twice in EEVEE, side on, through an orthographic camera:
#   pass "fire":   only the light of the flames, dimmed by the soot in front of them; film transparent, so alpha = how opaque the smoke is
#   pass "smoke":  no flames, the smoke lit by a sun from above and a soft sky: how bright the smoke itself is
# and packed into two 8 x 8 atlases in assets/carfire/:
#   <fx>_fire.jpg   the flames' light (CELL px a frame), encoded as sqrt(x / (1 + x)) so the bright core keeps its range in 8 bits (carfire.js decodes it)
#   <fx>_mask.png   at half that size: R the cover (smoke and soot), G the smoke's own shading (lit from above), B unused
# plus <fx>_sheet.jpg / <fx>_dark.jpg, contact sheets over the sky and over black to look at (not used by the game), and carfire.json
# (sprite size and anchor in metres, frame rate) which the game reads.
# The bake cache, the baked scene (baked.blend) and the raw EXR frames go to CARFIRE_WORK (default: a "carfire-work" folder beside the repo).
# A run without "bake" renders from baked.blend, so the look can be tuned without simulating again (building the scene anew clears the bake).
# Other switches, all optional:
#   CARFIRE_QUICK=1             a fast, coarse try-out
#   CARFIRE_PREVIEW=4,8,12      render only these frames into a look-at sheet (<fx>_preview.jpg in the work folder); nothing is written to assets/
#   CARFIRE_HQ=1                the preview at full render quality
#   CARFIRE_SET=glow=20,dens=9  other values for the settings below, for this run
#   CARFIRE_RES / CARFIRE_NOISE / CARFIRE_CELL / CARFIRE_END   simulation resolution, up-res factor, frame size in px, last simulated frame
#   CARFIRE_FORCE=1             render frames again even if they exist
import bpy, os, sys, json, math, time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.environ.get('CARFIRE_REPO') or os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(REPO, 'assets', 'carfire')
WORK = os.environ.get('CARFIRE_WORK') or os.path.normpath(os.path.join(REPO, '..', 'carfire-work'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FX = argv[0] if argv else 'explosion'
STAGES = argv[1:] or ['bake', 'render', 'pack']
QUICK = os.environ.get('CARFIRE_QUICK') == '1'
# CARFIRE_PREVIEW=1,8,16,...: render only those frames, fast, into a look-at sheet (<fx>_preview.jpg in the work folder); the atlases are not written
PREVIEW = [int(v) for v in os.environ.get('CARFIRE_PREVIEW', '').split(',') if v.strip()]

GRID = 8
N = GRID * GRID

# ---------------------------------------------------------------------------------------------------- the two effects
# ramp: the flame's colour from its faint edge (0) to its hottest core (1): deep red, orange, yellow; only the very core of the fireball goes pale
FXS = {
    'explosion': dict(
        domain=(13.0, 13.0, 17.0), res=128, noise=2, frames=(1, 64), time_scale=1.3, cell=320,
        cam_center=4.8, cam_scale=10.0,             # the sprite: 10 m square, its middle 4.8 m up (its bottom edge just under the ground)
        pick=None,
        dens=14.0, dens_pow=1.4, soot=0.5, glow=24.0, glow_pow=3.5, flame_full=0.8, heat_glow=0.1, tint=0.1,
        ramp=[(0.0, (0, 0, 0)), (0.05, (0.1, 0.004, 0.0)), (0.2, (0.55, 0.035, 0.0)), (0.4, (1.0, 0.12, 0.005)), (0.6, (1.0, 0.26, 0.02)),
              (0.8, (1.0, 0.45, 0.07)), (1.0, (1.0, 0.68, 0.24))],
        domain_kw=dict(alpha=1.2, beta=5.0, vorticity=0.3, burning_rate=0.34, flame_smoke=1.6, flame_vorticity=0.7, flame_ignition=1.15,
                       flame_max_temp=3.6, use_dissolve_smoke=True, dissolve_speed=42, use_dissolve_smoke_log=True),
        noise_kw=dict(noise_strength=1.0, noise_pos_scale=1.6, noise_time_anim=0.12),
    ),
    'flames': dict(
        domain=(2.8, 1.3, 4.0), res=160, noise=2, frames=(1, 150), time_scale=1.0, cell=320,
        cam_center=1.55, cam_scale=3.2,
        pick=(62, 64, 24),                          # frames 62.. 62+64+24: the 64 of the loop and 24 more to cross-fade the seam
        dens=4.0, dens_pow=1.0, soot=0.35, tint=0.16, glow=7.5, glow_pow=1.7, flame_full=0.8, heat_glow=0.0,
        ramp=[(0.0, (0, 0, 0)), (0.06, (0.09, 0.003, 0.0)), (0.2, (0.5, 0.03, 0.0)), (0.4, (1.0, 0.11, 0.004)), (0.62, (1.0, 0.24, 0.018)),
              (0.84, (1.0, 0.42, 0.06)), (1.0, (1.0, 0.6, 0.17))],
        domain_kw=dict(alpha=0.0, beta=4.2, vorticity=0.32, burning_rate=0.62, flame_smoke=0.25, flame_vorticity=2.4, flame_ignition=1.05,
                       flame_max_temp=2.2, use_dissolve_smoke=True, dissolve_speed=18, use_dissolve_smoke_log=True),
        noise_kw=dict(noise_strength=1.4, noise_pos_scale=3.2, noise_time_anim=0.35),
    ),
}
C = FXS[FX]
if QUICK: C['res'] = C['res'] // 3; C['noise'] = 1; C['cell'] = 192
if os.environ.get('CARFIRE_RES'): C['res'] = int(os.environ['CARFIRE_RES']); C['noise'] = 2
if os.environ.get('CARFIRE_CELL'): C['cell'] = int(os.environ['CARFIRE_CELL'])
if os.environ.get('CARFIRE_NOISE'): C['noise'] = int(os.environ['CARFIRE_NOISE'])
if os.environ.get('CARFIRE_END'): C['frames'] = (C['frames'][0], int(os.environ['CARFIRE_END']))   # (a short test bake)
# CARFIRE_SET=glow=7,soot=4: try other shading values (they only change the render, so an existing bake can be re-rendered with them)
for kv in filter(None, os.environ.get('CARFIRE_SET', '').split(',')):
    k, v = kv.split('='); C[k.strip()] = float(v)
CELL = C['cell']
CACHE = os.path.join(WORK, FX, 'cache')
FRAMES = os.path.join(WORK, FX, 'frames')
os.makedirs(CACHE, exist_ok=True); os.makedirs(FRAMES, exist_ok=True); os.makedirs(OUT, exist_ok=True)

def log(*a): print('[carfire]', *a, flush=True)

def setp(obj, **kw):
    for k, v in kw.items():
        if hasattr(obj, k): setattr(obj, k, v)
        else: log('  (no property', k, 'on', type(obj).__name__, ')')

# ---------------------------------------------------------------------------------------------------- scene
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = C['frames']
    sc.render.fps = 24
    W, D, H = C['domain']
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, H / 2))
    dom = bpy.context.object; dom.name = 'Domain'; dom.scale = (W, D, H)
    bpy.ops.object.transform_apply(scale=True)
    m = dom.modifiers.new('Fluid', 'FLUID'); m.fluid_type = 'DOMAIN'
    d = m.domain_settings
    d.domain_type = 'GAS'; d.resolution_max = C['res']; d.cache_directory = CACHE
    d.cache_type = 'ALL'; d.cache_frame_start, d.cache_frame_end = C['frames']
    d.time_scale = C['time_scale']
    setp(d, use_noise=C['noise'] > 1, noise_scale=max(1, C['noise']))
    if C['noise'] > 1: setp(d, **C['noise_kw'])
    setp(d, **C['domain_kw'])
    setp(d, flame_smoke_color=(0.12, 0.11, 0.1))
    setp(d, use_collision_border_bottom=True, use_collision_border_top=False, use_collision_border_front=False, use_collision_border_back=False,
         use_collision_border_left=False, use_collision_border_right=False)
    (explosion_flow if FX == 'explosion' else flames_flow)()
    material(dom)
    camera_and_lights(sc)
    return sc, dom

def flow_mod(obj, **kw):
    mf = obj.modifiers.new('Fluid', 'FLUID'); mf.fluid_type = 'FLOW'
    f = mf.flow_settings
    setp(f, **kw)
    return f

def constant(o):
    """Make every key of the object's animation constant (Blender 5 keeps the curves inside layered actions)."""
    ad = o.animation_data
    if not ad or not ad.action: return
    act, curves = ad.action, []
    try: curves = list(act.fcurves)
    except Exception: curves = []
    if not curves and hasattr(act, 'layers'):
        for layer in act.layers:
            for strip in layer.strips:
                for bag in getattr(strip, 'channelbags', []): curves += list(bag.fcurves)
    for fc in curves:
        for k in fc.keyframe_points: k.interpolation = 'CONSTANT'

def explosion_flow():
    # The tank goes: a burst of burning petrol vapour thrown out of the car, and for a few frames more a jet of it driven upward out of the
    # burst car (the cabin and the boot), which is what makes the fireball tower instead of spreading as a dome. Each emitter is a lumpy ball
    # that only emits for its frames, then jumps out of the domain.
    tex = bpy.data.textures.new('lumps', 'CLOUDS'); tex.noise_scale = 0.45; tex.noise_depth = 4
    def ball(name, loc, r, vel, up, fuel, first, last, seed):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=r, location=(loc[0], loc[1], -40))
        o = bpy.context.object; o.name = name
        dm = o.modifiers.new('lumps', 'DISPLACE'); dm.texture = tex; dm.strength = r * 0.7; dm.mid_level = 0.5
        dm.texture_coords = 'LOCAL'
        o.rotation_euler = (seed, seed * 1.7, seed * 0.6)
        flow_mod(o, flow_type='BOTH', flow_behavior='INFLOW', flow_source='MESH', surface_distance=0.4, fuel_amount=fuel, temperature=3.2,
                 density=1.3, smoke_color=(0.12, 0.11, 0.1), use_initial_velocity=True, velocity_normal=vel, velocity_factor=0.0,
                 velocity_coord=(0.0, 0.0, up), subframes=3, velocity_random=0.25)
        o.keyframe_insert('location', frame=1)
        o.location = loc; o.keyframe_insert('location', frame=first)
        o.location = (loc[0], loc[1], -40); o.keyframe_insert('location', frame=last + 1)
        constant(o)
        o.hide_render = True
    # a cluster of bursts, staggered over the first third of a second: each pocket of vapour rolls up into a lobe of its own, and together
    # they build the tall, cauliflower-headed fireball (one big ball only makes one smooth dome)
    rng = np.random.default_rng(7)
    for i in range(14):
        k = i / 13                                                     # the first ones low and outward, the later ones higher, driven up
        a = rng.uniform(0, 2 * math.pi); rr = rng.uniform(0.2, 1.3) * (1 - 0.5 * k)
        loc = (math.cos(a) * rr * 1.5, math.sin(a) * rr * 0.8, 0.6 + 3.2 * k ** 1.3 + rng.uniform(-0.2, 0.3))
        first = 1 + int(round(8 * k ** 1.2 + rng.uniform(0, 1.2)))
        ball(f'Burst{i}', loc, rng.uniform(0.38, 0.75) * (1.2 - 0.4 * k), rng.uniform(4.5, 9.0) * (1.1 - 0.5 * k), 4 + 12 * k + rng.uniform(-2, 2),
             rng.uniform(3.5, 6.0), first, first + int(rng.integers(1, 3)), rng.uniform(0, 6))

def flames_flow():
    # A burning engine bay / seat: fuel comes out of several patches of different size along it, each broken up by its own drifting cloud
    # texture, so the fire is a row of separate tongues that lean, merge, tear apart and lick up (not one block of flame).
    beds = [(-0.92, 0.0, 0.18, 0.34, 1.15, 1.0), (-0.45, 0.1, 0.22, 0.36, 1.1, 1.3), (0.05, -0.05, 0.26, 0.4, 1.0, 1.5),
            (0.52, 0.08, 0.2, 0.36, 1.1, 1.35), (0.97, -0.06, 0.16, 0.32, 1.1, 1.05)]
    for i, (x, y, z, w, fuel, up) in enumerate(beds):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
        o = bpy.context.object; o.name = f'Bed{i}'; o.scale = (w, 0.42, 0.14)
        bpy.ops.object.transform_apply(scale=True)
        tex = bpy.data.textures.new(f'flicker{i}', 'CLOUDS'); tex.noise_scale = 0.16 + 0.03 * i; tex.noise_depth = 2; tex.contrast = 1.7
        f = flow_mod(o, flow_type='BOTH', flow_behavior='INFLOW', flow_source='MESH', surface_distance=0.15, fuel_amount=1.6 * fuel, temperature=2.0,
                     density=0.12, smoke_color=(0.1, 0.09, 0.08), use_initial_velocity=True, velocity_factor=0.0, velocity_normal=0.0,
                     velocity_coord=(0.0, 0.0, 1.4 + up), subframes=1, use_texture=True, noise_texture=tex, texture_map_type='AUTO', texture_size=0.7)
        f.texture_offset = i * 2.3; f.keyframe_insert('texture_offset', frame=1)
        f.texture_offset = i * 2.3 + 9.0 + i; f.keyframe_insert('texture_offset', frame=C['frames'][1])
        o.hide_render = True

# ---------------------------------------------------------------------------------------------------- material
def material(dom):
    mat = bpy.data.materials.new('Fire'); mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    N_ = nt.nodes.new; L = nt.links.new
    out = N_('ShaderNodeOutputMaterial')
    vol = N_('ShaderNodeVolumePrincipled'); vol.name = 'Vol'
    a_den = N_('ShaderNodeAttribute'); a_den.attribute_name = 'density'
    a_fl = N_('ShaderNodeAttribute'); a_fl.attribute_name = 'flame'
    a_ht = N_('ShaderNodeAttribute'); a_ht.attribute_name = 'heat'
    # smoke and soot: how thick (the flame's own soot makes the dark creases between the fireball's lobes)
    dmul = N_('ShaderNodeMath'); dmul.operation = 'MULTIPLY'; dmul.name = 'Dens'
    dpow = N_('ShaderNodeMath'); dpow.operation = 'POWER'; dpow.name = 'DensPow'
    L(a_den.outputs['Fac'], dpow.inputs[0]); L(dpow.outputs[0], dmul.inputs[0])
    fl_d = N_('ShaderNodeMath'); fl_d.operation = 'MULTIPLY_ADD'; fl_d.name = 'Soot'
    L(a_fl.outputs['Fac'], fl_d.inputs[0]); L(dmul.outputs[0], fl_d.inputs[2])
    L(fl_d.outputs[0], vol.inputs['Density'])
    # flames: the colour ramp, and a brightness that rises steeply with the flame, so the edges are thin red wisps and the core bright
    ramp = N_('ShaderNodeValToRGB'); cr = ramp.color_ramp; cr.interpolation = 'B_SPLINE'
    fmap = N_('ShaderNodeMapRange'); fmap.inputs['From Min'].default_value = 0.0; fmap.name = 'FlameFull'
    L(a_fl.outputs['Fac'], fmap.inputs['Value'])
    # the hot smoke just past the flame still glows a dull orange (the fireball's lobes are lit from within)
    hmap = N_('ShaderNodeMapRange'); hmap.inputs['From Min'].default_value = 0.15; hmap.inputs['From Max'].default_value = 1.6
    hmap.inputs['To Max'].default_value = 0.42
    L(a_ht.outputs['Fac'], hmap.inputs['Value'])
    fac = N_('ShaderNodeMath'); fac.operation = 'MAXIMUM'
    L(fmap.outputs['Result'], fac.inputs[0]); L(hmap.outputs['Result'], fac.inputs[1])
    L(fac.outputs[0], ramp.inputs['Fac'])
    pw = N_('ShaderNodeMath'); pw.operation = 'POWER'; pw.name = 'GlowPow'
    L(fmap.outputs['Result'], pw.inputs[0])
    hpw = N_('ShaderNodeMath'); hpw.operation = 'MULTIPLY'; hpw.name = 'HeatGlow'
    L(hmap.outputs['Result'], hpw.inputs[0])
    add = N_('ShaderNodeMath'); add.operation = 'ADD'
    L(pw.outputs[0], add.inputs[0]); L(hpw.outputs[0], add.inputs[1])
    strength = N_('ShaderNodeMath'); strength.operation = 'MULTIPLY'; strength.name = 'Glow'
    L(add.outputs[0], strength.inputs[0])
    L(ramp.outputs['Color'], vol.inputs['Emission Color']); L(strength.outputs[0], vol.inputs['Emission Strength'])
    vol.inputs['Color'].default_value = (0.8, 0.8, 0.8, 1)
    vol.inputs['Anisotropy'].default_value = 0.3
    vol.inputs['Blackbody Intensity'].default_value = 0.0
    L(vol.outputs[0], out.inputs['Volume'])
    dom.data.materials.append(mat)
    shading()
    return mat

def shading():
    """The material's knobs and the render settings: everything a re-render of a saved bake may change (the simulation itself must not be touched,
    or Blender throws its cache away)."""
    n = bpy.data.materials['Fire'].node_tree.nodes
    n['DensPow'].inputs[1].default_value = C['dens_pow']; n['Dens'].inputs[1].default_value = C['dens']; n['Soot'].inputs[1].default_value = C['soot']
    n['FlameFull'].inputs['From Max'].default_value = C['flame_full']; n['GlowPow'].inputs[1].default_value = C['glow_pow']
    n['HeatGlow'].inputs[1].default_value = C['heat_glow']; n['Glow'].inputs[1].default_value = C['glow']
    cr = next(x for x in n if x.bl_idname == 'ShaderNodeValToRGB').color_ramp
    while len(cr.elements) > 2: cr.elements.remove(cr.elements[1])
    stops = C['ramp']
    cr.elements[0].position, cr.elements[0].color = stops[0][0], (*stops[0][1], 1)
    cr.elements[1].position, cr.elements[1].color = stops[-1][0], (*stops[-1][1], 1)
    for p, c in stops[1:-1]:
        e = cr.elements.new(p); e.color = (*c, 1)

def set_pass(sc, which):
    nt = bpy.data.materials['Fire'].node_tree
    vol, strength = nt.nodes['Vol'], nt.nodes['Glow']
    sun = bpy.data.objects['Sun']; w = sc.world.node_tree.nodes['Background']
    linked = vol.inputs['Emission Strength'].is_linked
    if which == 'fire':
        vol.inputs['Color'].default_value = (0, 0, 0, 1)          # the smoke only absorbs: what is left is the flames' light coming through it
        if not linked: nt.links.new(strength.outputs[0], vol.inputs['Emission Strength'])
        sun.data.energy = 0.0; w.inputs['Strength'].default_value = 0.0
    else:
        vol.inputs['Color'].default_value = (0.8, 0.8, 0.8, 1)    # light grey smoke, lit; the game tints it
        for l in list(nt.links):
            if l.to_socket == vol.inputs['Emission Strength']: nt.links.remove(l)
        vol.inputs['Emission Strength'].default_value = 0.0
        sun.data.energy = 4.0; w.inputs['Strength'].default_value = 0.55

def camera_and_lights(sc):
    cam_d = bpy.data.cameras.new('Cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = C['cam_scale']
    cam_d.clip_start = 5; cam_d.clip_end = 60
    cam = bpy.data.objects.new('Cam', cam_d); sc.collection.objects.link(cam)
    cam.location = (0, -30, C['cam_center']); cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.camera = cam
    sun_d = bpy.data.lights.new('Sun', 'SUN'); sun_d.energy = 4.0; sun_d.angle = math.radians(8)
    sun = bpy.data.objects.new('Sun', sun_d); sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(28), math.radians(-22), math.radians(-30))   # high, from over the viewer's left shoulder
    world = bpy.data.worlds.new('World'); world.use_nodes = True; sc.world = world
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.62, 0.72, 0.9, 1)
    render_settings(sc)

def render_settings(sc):
    cam = sc.camera; cam.data.ortho_scale = C['cam_scale']; cam.location.z = C['cam_center']   # (the framing may change on a re-render too)
    r = sc.render
    r.engine = 'BLENDER_EEVEE'; r.resolution_x = r.resolution_y = CELL; r.resolution_percentage = 100
    r.film_transparent = True
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    ee = sc.eevee
    setp(ee, taa_render_samples=32, volumetric_tile_size='1', volumetric_samples=160, volumetric_sample_distribution=0.5,
         use_volumetric_shadows=True, volumetric_shadow_samples=32, volumetric_start=20, volumetric_end=40, volumetric_ray_depth=1)
    if QUICK or (PREVIEW and os.environ.get('CARFIRE_HQ') != '1'): setp(ee, volumetric_tile_size='2', volumetric_samples=48, taa_render_samples=4, volumetric_shadow_samples=12)
    im = r.image_settings; im.file_format = 'OPEN_EXR'; im.color_mode = 'RGBA'; im.color_depth = '16'

# ---------------------------------------------------------------------------------------------------- stages
def frame_list():
    if PREVIEW: return PREVIEW
    if C['pick']:
        s, n, x = C['pick']; return list(range(s, s + n + x))
    return list(range(C['frames'][0], C['frames'][0] + N))

def bake(sc, dom):
    t = time.time()
    with bpy.context.temp_override(object=dom, active_object=dom, selected_objects=[dom], scene=sc):
        r = bpy.ops.fluid.bake_all()
    log('bake', r, round(time.time() - t, 1), 's')

def render(sc):
    frames = frame_list()
    for which in ('fire', 'smoke'):
        set_pass(sc, which)
        t = time.time()
        for f in frames:
            path = os.path.join(FRAMES, f'{which}_{f:04d}.exr')
            if os.path.exists(path) and os.environ.get('CARFIRE_FORCE') != '1': continue
            sc.frame_set(f)
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True)
        log('render', which, len(frames), 'frames', round(time.time() - t, 1), 's')

def load(path):
    img = bpy.data.images.load(path, check_existing=False)
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(a)
    a = a.reshape(img.size[1], img.size[0], 4); bpy.data.images.remove(img)
    return a[::-1]  # top row first

def edge_fade(n):
    # the frame's border fades to nothing, so nothing is ever cut off by the edge of the quad; the bottom fades only a little (the ground is there)
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / (n - 1)
    def ss(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
    return ss(0.0, 0.08, x) * ss(0.0, 0.08, 1 - x) * ss(0.0, 0.12, y) * ss(0.0, 0.02, 1 - y)

def half(a):
    return 0.25 * (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2])

def save(arr, path, fmt):
    h, w = arr.shape[:2]
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((h, w, 4), np.float32); rgba[..., :3] = arr[::-1]
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path; img.file_format = fmt
    bpy.context.scene.render.image_settings.quality = 92
    img.save(filepath=path, quality=92) if fmt == 'JPEG' else img.save(filepath=path)
    bpy.data.images.remove(img)
    log('wrote', path, os.path.getsize(path) // 1024, 'KB')

def composite(cell, bg):
    """A frame composited roughly the way the game does it: soot-brown smoke, the bright flame opaque, a soft tonemap."""
    rgb, alpha, shade = cell
    lum = (rgb * np.array([0.3, 0.55, 0.15], np.float32)).sum(-1, keepdims=True)
    occ = np.clip(lum * 1.4, 0, 0.92)
    col = rgb + shade * np.array([1.0, 0.93, 0.87], np.float32) * C.get('tint', 0.3) * alpha * (1 - occ) + bg * (1 - np.maximum(alpha, occ))
    return np.clip(col / (1 + col * 0.3), 0, 1)

def sheet(cells, name, pick):
    """Contact sheets to look at (over the sky and over black), 4 frames a row."""
    rows = (len(pick) + 3) // 4
    for tag, bg in (('', np.array([0.55, 0.64, 0.75], np.float32)), ('_dark', np.zeros(3, np.float32))):
        out = np.zeros((rows * CELL, 4 * CELL, 3), np.float32)
        for k, i in enumerate(pick):
            r, c = divmod(k, 4); out[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = composite(cells[i], bg) ** (1 / 2.2)
        save(out, os.path.join(WORK, f'{FX}_{name}{tag}.jpg'), 'JPEG')

def metrics(cells):
    """Numbers to judge a run by: how much of the flame is burnt out to flat white-yellow, whether anything touches the frame's edge, how much is
    left at the end."""
    b = max(2, CELL // 25); out = []
    for i, cell in enumerate(cells):
        col = composite(cell, np.zeros(3, np.float32))
        fl = cell[0].max(-1) > 0.05
        clip = float((col[..., 1] > 0.92)[fl].mean()) if fl.any() else 0.0       # green that high: flat yellow-white, no colour or shape left
        a = cell[1][..., 0]; s_, t_ = int(0.08 * CELL), int(0.12 * CELL)         # (just inside the faded border: what the fade had to cut)
        edge = float(max(a[:, s_:s_ + b].max(), a[:, -s_ - b:-s_].max(), a[t_:t_ + b].max()))
        out.append((i, round(clip, 3), round(edge, 3), round(float(a.mean()), 3)))
    log('metrics (frame, clipped share of the flame, alpha at the edge, mean alpha):')
    for m in out[::max(1, len(out) // 16)] + ([out[-1]] if len(out) > 16 else []): log('   ', m)

def pack():
    frames = frame_list()
    fade = edge_fade(CELL)[..., None]
    cells = []
    for f in frames:
        F, S = load(os.path.join(FRAMES, f'fire_{f:04d}.exr')), load(os.path.join(FRAMES, f'smoke_{f:04d}.exr'))
        rgb, alpha = F[..., :3], F[..., 3:4]
        shade = S[..., :3].mean(-1, keepdims=True) / np.maximum(S[..., 3:4], 1e-3)
        shade = np.where(S[..., 3:4] > 0.004, shade, 0.6)
        cells.append((rgb * fade, alpha * fade, np.clip(shade, 0, 1.6)))
    if not C['pick'] and not PREVIEW:  # the one-shot fireball: its smoke thins away over the last third, so it never ends as a grey square (the game's own column carries on)
        for i in range(len(cells)):
            k = 1 - 0.85 * min(1, max(0, (i / (len(cells) - 1) - 0.62) / 0.38)) ** 1.5
            cells[i] = (cells[i][0] * k, cells[i][1] * k, cells[i][2])
    metrics(cells)
    if PREVIEW: return sheet(cells, 'preview', list(range(len(cells))))
    if C['pick']:  # a loop: the last `x` frames are cross-faded into the first, so frame 63 runs on into frame 0
        s, n, x = C['pick']; loop = []
        for i in range(n):
            if i < x:
                k = (i + 0.5) / x; k = k * k * (3 - 2 * k)
                a, b = cells[i], cells[i + n]
                loop.append(tuple(a[j] * k + b[j] * (1 - k) for j in range(3)))
            else: loop.append(cells[i])
        cells = loop
    S_, H_ = GRID * CELL, CELL // 2
    fire_at = np.zeros((S_, S_, 3), np.float32); mask_at = np.zeros((GRID * H_, GRID * H_, 3), np.float32)
    peak = max(float(np.percentile(c[0], 99.9)) for c in cells)
    for i, (rgb, alpha, shade) in enumerate(cells):
        r, c = divmod(i, GRID)
        x = np.maximum(rgb, 0)
        fire_at[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] = np.sqrt(x / (1 + x))           # decode: y = v*v; x = y / (1 - y)
        mask_at[r * H_:(r + 1) * H_, c * H_:(c + 1) * H_, 0] = np.clip(half(alpha[..., 0]), 0, 1)
        mask_at[r * H_:(r + 1) * H_, c * H_:(c + 1) * H_, 1] = np.clip(half(shade[..., 0]) / 1.6, 0, 1)
    save(fire_at, os.path.join(OUT, f'{FX}_fire.jpg'), 'JPEG')
    save(mask_at, os.path.join(OUT, f'{FX}_mask.png'), 'PNG')
    sheet(cells, 'sheet', [k * len(cells) // 16 for k in range(16)])
    meta_p = os.path.join(OUT, 'carfire.json')
    meta = json.load(open(meta_p)) if os.path.exists(meta_p) else {}
    meta[FX] = dict(grid=GRID, frames=N, size=C['cam_scale'], center=C['cam_center'], loop=bool(C['pick']),
                    fps=round(24 / C['time_scale'], 3) if not C['pick'] else 24, peak=round(peak, 3), tint=C.get('tint', 0.3))
    json.dump(meta, open(meta_p, 'w'), indent=1)
    log('meta', meta[FX])

BLEND = os.path.join(WORK, FX, 'baked.blend')
if 'bake' in STAGES or not os.path.exists(BLEND):
    sc, dom = build()
    if 'bake' in STAGES:
        bake(sc, dom)
        bpy.ops.wm.save_as_mainfile(filepath=BLEND)          # a later run renders from this (building the scene anew would clear the bake)
else:
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    sc = bpy.context.scene
    shading(); render_settings(sc)
if 'render' in STAGES: render(sc)
if 'pack' in STAGES: pack()
log('done', FX, STAGES)
