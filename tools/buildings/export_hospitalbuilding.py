# Export the Hospital Calixto García (hospitalbuilding.py) for Isla Roja: three detail levels as 'IRB1' binaries and src/hospitalmodels.js (its
# size, solids, lamps, lawns and planting, for herobuildings.js MODELS and hospital.js). The bake is the hangars' (export13.py: ambient
# occlusion, and how much of the sky each point sees, so the galleries, the portico and the hall are shaded and brighten towards the
# open), with a lighter weathering of its own. The maps are the ones the police station draws with (herobuildings.js TEXTURES.policia):
# no new texture to load.
# usage: blender -b --factory-startup --python-exit-code 1 --python export_hospitalbuilding.py -- [<out dir>]   (env LEVELS=0,1,2 for some of them,
#        LEVELS=js for the plan alone); or with the bpy module: python export_hospitalbuilding.py -- [<out dir>]
import bpy, sys, os, time, json, math
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.environ.setdefault('NOTEX', '1')
import export19 as X19                    # (the station's material names, which the reused parts of building19.py ask for)
import hospitalbuilding as B
E = X19.E

CREAM = (0.83, 0.68, 0.42)               # the stone-dust stucco of the fronts
E.MAT.update({
    'wall': (10, CREAM, 1.0), 'rv': (10, tuple(c * 0.9 for c in CREAM), 1.0), 'trim': (7, (0.85, 0.75, 0.53), 1.0),
    'stone_r': (0, (0.63, 0.5, 0.3), 1.0), 'stone_r2': (0, (0.54, 0.43, 0.262), 1.0), 'joint': (7, (0.2, 0.17, 0.12), 1.0),
    'orn': (7, (0.85, 0.75, 0.53), 1.0),
    'plinth': (7, (0.34, 0.29, 0.21), 1.0), 'plaque': (7, (0.74, 0.69, 0.57), 1.0),
    'step': (7, (0.56, 0.52, 0.43), 1.0), 'step_r': (7, (0.3, 0.27, 0.21), 1.0),
    'pave_a': (7, (0.36, 0.33, 0.27), 1.0), 'pave_b': (7, (0.31, 0.285, 0.235), 1.0), 'pave_c': (7, (0.4, 0.355, 0.28), 1.0),
    'drive': (7, (0.14, 0.135, 0.125), 1.0), 'drive2': (7, (0.125, 0.12, 0.112), 1.0), 'soil': (7, (0.09, 0.075, 0.045), 1.0),
    'roof': (7, (0.3, 0.17, 0.105), 1.0), 'floor_g': (7, (0.52, 0.47, 0.36), 1.0), 'tank': (10, (0.22, 0.22, 0.2), 1.0),
    'shut_g': (9, (0.05, 0.15, 0.11), 1.0), 'sash': (9, (0.55, 0.53, 0.46), 1.0), 'door': (9, (0.14, 0.07, 0.035), 1.0),
    'pane': (3, (0.055, 0.075, 0.085), 1.0), 'fanglass': (3, (0.07, 0.11, 0.13), 1.0), 'water': (3, (0.03, 0.075, 0.07), 1.0),
    'carglass': (3, (0.03, 0.04, 0.05), 1.0), 'ink': (2, (0.035, 0.028, 0.02), 1.0), 'bronze': (2, (0.075, 0.085, 0.055), 1.0),
    'iron': (2, (0.022, 0.026, 0.027), 1.0), 'enamel_w': (1, (0.78, 0.77, 0.72), 1.0), 'cross_r': (1, (0.48, 0.018, 0.014), 1.0),
    'sign_w': (1, (0.74, 0.72, 0.65), 1.0), 'amb_w': (1, (0.72, 0.71, 0.66), 1.0), 'rubber': (1, (0.018, 0.018, 0.019), 1.0),
    'chrome': (2, (0.55, 0.56, 0.57), 1.0),
})
E.H.HANGARS[B.ID] = dict(seed=201, doors='')


def chop(mb, longest):
    """Every quad longer than `longest` cut across into pieces: the long rails and mouldings take their light along their length, and
    their UVs stay within what the file can hold."""
    faces, mats = [], []
    for fc, m in zip(mb.f, mb.fm):
        if len(fc) != 4:
            faces.append(fc); mats.append(m); continue
        p = [Vector(mb.v[i]) for i in fc]
        l0 = max((p[1] - p[0]).length, (p[2] - p[3]).length)
        l1 = max((p[2] - p[1]).length, (p[3] - p[0]).length)
        n = math.ceil(max(l0, l1) / longest)
        if n < 2:
            faces.append(fc); mats.append(m); continue
        a, b, c, d = p if l0 >= l1 else p[1:] + p[:1]
        base = len(mb.v)
        for i in range(n + 1):
            t = i / n
            mb.v.append(tuple(a.lerp(b, t))); mb.v.append(tuple(d.lerp(c, t)))
        for i in range(n):
            k = base + 2 * i
            faces.append((k, k + 2, k + 3, k + 1)); mats.append(m)
    mb.f, mb.fm = faces, mats


def build(hid):
    M, L, top, solids = B.build(hid)
    for mb in M.values():
        chop(mb, 7.0)
    return M, L, top, solids


E.H.build = build
E.H.STAINS = []
E.IDS = [B.ID]
fbm = E.E10.fbm


def _inside(p, n, seed):
    """Under a roof: a faint mottle, scuffs along the foot of the walls."""
    m = 1.0 + 0.08 * (fbm(p.x * 0.5 + p.z * 0.3, p.y * 0.5 + p.z * 0.2, seed + 5) - 0.5)
    if abs(n.z) < 0.6:
        m *= 1 - 0.14 * min(1.0, max(0.0, 1 - p.z / 0.55))
    return (m, m * 0.995, m * 0.98)


def _weather(bvh, p, n, gm, al, flat, top, seed):
    """Out of doors, a hospital that is looked after but old: the stucco mottled, damp rising at its foot, rain run down in streaks
    under the parapets and ledges; the big stones of the street wall darker low down and stained."""
    if gm in (1, 2):
        return (1.0, 1.0, 1.0)
    along = p.x * 0.93 + p.y * 1.07
    m = 1.0 + 0.07 * (fbm(along * 0.45, p.z * 0.5, seed) - 0.5) + 0.05 * (fbm(p.x * 1.7, p.y * 1.7 + p.z * 1.3, seed + 3) - 0.5)
    if abs(n.z) > 0.6:
        m *= 0.93 + 0.14 * fbm(p.x * 0.22, p.y * 0.22, seed + 7)
        return (m, m, m * 0.98)
    streak = 0.0
    for ledge, run in ((-0.16, 1.5), (4.3, 0.9), (8.4, 1.0), (9.6, 1.3), (11.1, 0.8)):
        d = ledge - p.z
        if 0.0 < d < run * 1.6:
            s = max(0.0, fbm(along * 2.3, p.z * 0.16, seed + 11) - 0.45) * 2.6
            streak = max(streak, s * max(0.0, 1 - d / (run * (0.6 + fbm(along * 0.8, 0.0, seed + 13)))))
    foot = max(0.0, 1 - (p.z - (B.WALK(p.x) if p.z < -0.02 else 0.0)) / 0.75) * (0.5 + fbm(along * 0.9, p.z, seed + 17))
    a = 1 - 0.16 * min(1.0, streak)
    b = 1 - 0.18 * min(1.0, foot)
    return (m * a * b, m * a * b, m * a * b * 0.96)


E._inside = _inside
E.E10.weather = _weather
HUE = X19.HUE


def lamplight(out):
    """The hall's globes on what is inside it (they burn day and night)."""
    for gm, vs in out.items():
        if gm in (3, 4):
            continue
        for i, (p, n, uv, c, a, al) in enumerate(vs):
            x, y, z = p[0], -p[2], p[1]
            if not (B.HALL[0] - 0.02 < x < B.HALL[1] + 0.02 and B.EN[2] + 0.4 < y < B.EN[3] - 0.4 and -0.05 < z < 4.6):
                continue
            L = 0.0
            for lx, ly, lz in B.INDOOR:
                dx, dy, dz = lx - x, ly - y, lz - z
                d2 = dx * dx + dy * dy + dz * dz
                nx, ny, nz = n[0], -n[2], n[1]
                f = (nx * dx + ny * dy + nz * dz) / math.sqrt(d2 + 1e-6)
                L += (0.35 + 0.65 * max(0.0, f)) / (1 + d2 / 7.0)
            k = 1 + 1.8 * min(1.6, L) * a ** 0.8
            vs[i] = (p, n, uv, [min(1.0, c[0] * k), min(1.0, c[1] * k * 0.96), min(1.0, c[2] * k * 0.88)], a, al)
    return out


def tint(out):
    """The stone maps' own cast taken out, so the colours above are the ones seen."""
    for gm in (0, 7, 9):
        hue = HUE[gm]
        out[gm] = [(p, n, uv, [min(1.0, c[k] * hue[k]) for k in range(3)], a, al) for p, n, uv, c, a, al in out.get(gm, [])]
    return {k: v for k, v in out.items() if v}


# how finely the walls and floors are cut for the baked light: (along, up, floors) for each level
GRID = [(1.4, 1.25, 1.9), (3.2, 2.8, 4.5), (8.0, 5.0, 12.0)]


def make(level):
    dens, E.densify = E.densify, (lambda mb, *a: dens(mb, *GRID[level]))
    try:
        M, L, top, solids = E.make(B.ID, level)
    finally:
        E.densify = dens
    obs = E.to_objects(B.ID, M, ['near', 'far', 'box'][level])
    return M, obs, top, solids


def bake(obs, top, level):
    return tint(lamplight(E.bake(obs, B.ID, top, rays=8 if level else 12, sky_rays=12 if level == 2 else 16 if level else 24, dist=1.6)))


def write_js(solids):
    f = lambda v: 'null' if v is None else f'{v:g}'
    row = lambda b: '[' + ', '.join(f(None if v is None else round(v, 2)) for v in b) + ']'
    rows = lambda t: '[' + ', '.join(row(b) for b in t) + ']'
    js = os.path.join(HERE, '..', '..', 'src', 'hospitalmodels.js')
    out = ['// Generated by tools/buildings/export_hospitalbuilding.py (do not edit): the Hospital Calixto García (hospitalbuilding.py), for herobuildings.js MODELS.',
           '// boxes: its solids [x0, x1, y0, y1, height over the terrace] (null: the whole building\'s); air: what is over the ways through',
           '// [x0, x1, y0, y1, from, to]; lights: the lamps\' bulbs [x, y, z].',
           'export const HOSPITAL_MODELS = {',
           f"  {B.ID}: {{ name: {json.dumps(B.NAME, ensure_ascii=False)}, kind: 'row', LA: {B.LA:g}, LB: {B.LB:g}, H: {B.HEIGHT:g}, flat: 4, tex: 'policia', side: [0, 0, 0, 0], tallEnd: 0,",
           '    ownShadow: true, dist: [0, 95, 230],',
           '    boxes: ' + rows(solids) + ',',
           '    air: ' + rows(B.AIR) + ',',
           '    lights: ' + rows(B.LIGHTS) + ' },', '};',
           '/** Its plan (hospital.js): origin: where the model\'s (0, 0) lies on the lot [x from its left, z of the front wall]; stair [x0, x1],',
           ' *  its steps and how deep each is and how high; ramp [x0, x1], how far back it goes; lawns [x0, x1, y0, y1]; plants [kind, x, y, scale]. */',
           f'export const HOSPITAL = {{ id: {json.dumps(B.ID)}, LA: {B.LA:g}, LB: {B.LB:g}, ORIGIN: [{B.ORIGIN[0]:g}, {B.ORIGIN[1]:g}],',
           f'  STAIR: [{B.STAIR[0]:g}, {B.STAIR[1]:g}], NSTEP: {B.NSTEP}, TREAD: {B.TREAD:g}, RISER: {B.RISER:g}, RAMP: [{B.RAMP[0]:g}, {B.RAMP[1]:g}], RAMP_Y: {B.RAMP_Y:g}, RAMP_RISE: {-B.RAMP_Z:.3f},',
           '  LAWNS: ' + rows(B.LAWNS) + ',',
           '  PLANTS: [' + ', '.join(f"['{k}', {x:g}, {y:g}, {s:g}]" for k, x, y, s in B.PLANTS) + '] };']
    open(js, 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')
    print('WROTE', js)


if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    if os.environ.get('LEVELS') == 'js':      # (the plan alone)
        write_js(B.build()[3]); sys.exit(0)
    for lvl in [int(v) for v in os.environ.get('LEVELS', '0,1,2').split(',')]:
        t = time.time()
        M, obs, top, solids = make(lvl)
        out = bake(obs, top, lvl)
        E.write(out, os.path.join(OUT, B.ID + ['', '_far', '_box'][lvl] + '.irb'))
        print('LEVEL', lvl, round(time.time() - t, 1), 's', sum(len(v) for v in out.values()) // 3, 'tris', {k: len(mb.f) for k, mb in M.items() if mb.f})
        if lvl == 0:
            write_js(solids)
        for ob in obs:
            bpy.data.objects.remove(ob)
