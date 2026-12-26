# Export La Comandancia (building19.py) for Isla Roja: three detail levels as 'IRB1' binaries and src/stationmodels.js (its size, solids,
# lamps and parked cars, for herobuildings.js MODELS). The bake is the hangars' (export13.py: ambient occlusion, and how much of the sky
# each point sees, so the rooms are dim and brighten towards the doors and windows); here the rooms' own lamps are added to it. The maps
# are ones the game already has (herobuildings.js TEXTURES.policia).
# usage: blender -b --factory-startup --python-exit-code 1 --python export19.py -- [<out dir>]   (env LEVELS=0,1,2 for some of them;
#        the levels can be made side by side in as many Blenders)
import bpy, sys, os, time, json, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.environ.setdefault('NOTEX', '1')
import export13 as E
import building19 as B

E.TILE.update({0: 4.0, 7: 2.0, 9: 2.0, 10: 4.0})      # ashlar 4 m, dressed stone 2 m, the painted joinery 2 m, stucco for the plaster 4 m
STONE = (0.64, 0.61, 0.54)
E.MAT.update({
    'ash': (0, STONE, 1.0), 'ash_rv': (0, tuple(c * 0.92 for c in STONE), 1.0), 'trim': (7, (0.6, 0.575, 0.51), 1.0), 'stone': (7, (0.6, 0.575, 0.51), 1.0),
    'plinth': (0, (0.42, 0.37, 0.3), 1.0), 'step': (7, (0.42, 0.38, 0.32), 1.0),
    'plaster': (10, (0.7, 0.64, 0.49), 1.0), 'dado': (10, (0.14, 0.27, 0.21), 1.0), 'cellfloor': (7, (0.24, 0.23, 0.21), 1.0),
    'tile_a': (7, (0.52, 0.45, 0.34), 1.0), 'tile_b': (7, (0.17, 0.075, 0.05), 1.0), 'tile_c': (7, (0.46, 0.43, 0.36), 1.0), 'tile_d': (7, (0.13, 0.18, 0.16), 1.0),
    'line': (7, (0.62, 0.61, 0.57), 1.0),
    'door': (9, (0.17, 0.085, 0.042), 1.0), 'oak': (9, (0.34, 0.185, 0.085), 1.0), 'shut_g': (9, (0.045, 0.12, 0.09), 1.0), 'wood': (9, (0.1, 0.048, 0.024), 1.0),
    'box_white': (9, (0.62, 0.61, 0.57), 1.0), 'box_blue': (9, (0.04, 0.1, 0.27), 1.0),
    'iron': (2, (0.025, 0.027, 0.03), 1.0), 'brass': (2, (0.5, 0.34, 0.11), 1.0), 'gun': (2, (0.03, 0.03, 0.034), 1.0), 'sign_k': (2, (0.016, 0.016, 0.018), 1.0),
    'blue': (1, (0.025, 0.075, 0.26), 1.0), 'bakelite': (11, (0.012, 0.011, 0.011), 1.0), 'type_g': (11, (0.07, 0.09, 0.08), 1.0), 'ledger': (11, (0.1, 0.025, 0.02), 1.0),
    'paper': (11, (0.72, 0.7, 0.63), 1.0), 'cork': (11, (0.4, 0.25, 0.13), 1.0), 'paper_y': (11, (0.62, 0.55, 0.36), 1.0), 'ink': (11, (0.1, 0.1, 0.11), 1.0), 'photo': (11, (0.09, 0.085, 0.08), 1.0), 'photo_l': (11, (0.2, 0.19, 0.18), 1.0),
    'skin': (11, (0.42, 0.38, 0.34), 1.0), 'scratch': (1, (0.55, 0.53, 0.46), 1.0), 'map_land': (11, (0.66, 0.58, 0.4), 1.0), 'map_sea': (11, (0.24, 0.42, 0.46), 1.0),
    'ticking': (11, (0.5, 0.48, 0.43), 1.0), 'sheet': (11, (0.62, 0.61, 0.57), 1.0), 'blanket': (11, (0.17, 0.19, 0.15), 1.0),
    'flag_b': (11, (0.015, 0.06, 0.3), 1.0), 'flag_w': (11, (0.75, 0.75, 0.73), 1.0), 'arms_sky': (11, (0.3, 0.46, 0.55), 1.0), 'arms_sea': (11, (0.05, 0.16, 0.3), 1.0), 'arms_sun': (11, (0.55, 0.38, 0.07), 1.0), 'arms_green': (11, (0.05, 0.16, 0.05), 1.0), 'trim_d': (11, (0.2, 0.14, 0.08), 1.0),
    'mast_r': (2, (0.35, 0.05, 0.035), 1.0), 'shut_d': (9, (0.012, 0.035, 0.026), 1.0),
    'flag_r': (11, (0.5, 0.012, 0.02), 1.0),
    'lampblue': (4, (0.05, 0.2, 0.85), 0.85), 'room': (5, (0.055, 0.045, 0.035), 1.0),
})
E.H.HANGARS[B.ID] = dict(seed=191, doors='')
E.H.build = B.build
E.H.STAINS = []
E.IDS = [B.ID]


def _inside(p, n, seed):
    """Kept rooms: a faint mottle, scuffs along the foot of the walls, the walked lanes of the floor a little darker."""
    m = 1.0 + 0.09 * (E.E10.fbm(p.x * 0.5 + p.z * 0.3, p.y * 0.5 + p.z * 0.2, seed + 5) - 0.5)
    if n.z > 0.6 and p.z < 0.1:
        m *= 0.88 + 0.16 * E.E10.fbm(p.x * 0.3, p.y * 0.3, seed + 9)
    elif abs(n.z) < 0.6:
        m *= 1 - 0.16 * max(0.0, 1 - p.z / 0.5) - 0.1 * max(0.0, (p.z - 3.4) / 1.2)
    return (m, m * 0.995, m * 0.98)


E._inside = _inside


def lamplight(out):
    """The rooms' own globes on what is inside (they burn day and night in there): warm, falling off with the distance."""
    lamps = list(B.INDOOR)
    for gm, vs in out.items():
        if gm in (3, 4):
            continue
        for i, (p, n, uv, c, a, al) in enumerate(vs):
            x, y, z = p[0], -p[2], p[1]
            if not (B.T - 0.02 < x < B.W - B.T + 0.02 and B.T - 0.02 < y < B.D - B.T + 0.02 and -0.05 < z < B.CEIL + 0.01):
                continue
            L = 0.0
            for lx, ly, lz in lamps:
                if (lx < B.PX0) != (x < B.PX0 + 0.05) or (lx > B.PX1) != (x > B.PX1 + 0.05):       # (each room its own)
                    continue
                dx, dy, dz = lx - x, ly - y, lz - z
                d2 = dx * dx + dy * dy + dz * dz
                nx, ny, nz = n[0], -n[2], n[1]
                f = (nx * dx + ny * dy + nz * dz) / math.sqrt(d2 + 1e-6)
                L += (0.35 + 0.65 * max(0.0, f)) / (1 + d2 / 7.0)
            k = 1 + 1.7 * min(1.6, L) * a ** 0.8
            vs[i] = (p, n, uv, [min(1.0, c[0] * k), min(1.0, c[1] * k * 0.96), min(1.0, c[2] * k * 0.88)], a, al)
    return out


HUE = {0: (0.833, 0.98, 1.285), 7: (0.871, 0.971, 1.217), 9: (0.72, 1.05, 1.6)}      # a map's mean over its mean in each channel


def weathered(out):
    """The black the rain leaves on limestone: down from the parapets and ledges, over the domes, in streaks (as on the real one)."""
    fbm = E.E10.fbm
    for gm, hue in HUE.items():          # (the maps' own tint taken out, so the colours above are the ones seen)
        out[gm] = [(p, n, uv, [min(1.0, c[k] * hue[k]) for k in range(3)], a, al) for p, n, uv, c, a, al in out.get(gm, [])]
    for gm in (0, 7):
        vs = out[gm]
        for i, (p, n, uv, c, a, al) in enumerate(vs):
            x, y, z = p[0], -p[2], p[1]
            if z < 0.1 or (B.T - 0.01 < x < B.W - B.T + 0.01 and B.T - 0.01 < y < B.D - B.T + 0.01 and z < B.CEIL + 0.1):
                continue
            yard = x > B.W + 0.6
            gate = B.TX0 - 0.1 < x < B.TX1 + 0.1 and y < -0.02
            top = B.WALL_H + 0.7 if yard else B.BTOP + 2.6 if gate else B.ROOF + 1.2
            t = x + y
            run = 1.0 + 1.5 * fbm(t * 0.9, z * 0.12, 41)
            k = max(0.0, 1 - (top - z) / run) if z < top else 1.0
            k = min(1.0, k * (0.55 + 0.9 * fbm(t * 1.6, z * 0.5, 43)))
            k = max(k, 0.32 * max(0.0, fbm(t * 0.35, z * 0.3, 47) - 0.42) / 0.3)
            m = 1 - 0.55 * k
            vs[i] = (p, n, uv, [c[0] * m, c[1] * m, c[2] * (m * 0.98 + 0.02)], a, al)
    return out


# how finely the walls and floors are cut for the baked light: (along, up, floors) for each level
GRID = [(1.3, 1.2, 1.5), (3.2, 3.4, 5.0), (13.0, 11.0, 20.0)]


def make(level):
    dens, E.densify = E.densify, (lambda mb, *a: dens(mb, *GRID[level]))
    try:
        M, L, top, solids = E.make(B.ID, level)
    finally:
        E.densify = dens
    obs = E.to_objects(B.ID, M, ['near', 'far', 'box'][level])
    return M, obs, top, solids


def bake(obs, top, level):
    return weathered(lamplight(E.bake(obs, B.ID, top, rays=8 if level else 12, sky_rays=12 if level == 2 else 16 if level else 24)))


def write_js(solids):
    f = lambda v: 'null' if v is None else f'{v:g}'
    row = lambda b: '[' + ', '.join(f(None if v is None else round(v, 2)) for v in b) + ']'
    js = os.path.join(HERE, '..', '..', 'src', 'stationmodels.js')
    out = ['// Generated by tools/buildings/export19.py (do not edit): La Comandancia, the police station (building19.py), for herobuildings.js MODELS.',
           '// boxes: its solids [x0, x1, y0, y1, height] (null: the whole building\'s); cars: parked in its yard [model, x, y, yaw]; air: what is over its rooms [x0, x1, y0, y1, from, to];',
           '// lights: the lamps\' bulbs [x, y, z].',
           'export const STATION_MODELS = {',
           f"  {B.ID}: {{ name: {json.dumps(B.NAME)}, kind: 'row', LA: {B.LA:g}, LB: {B.LB:g}, H: {B.HEIGHT:g}, flat: 1.4, tex: 'policia', side: [0, 0, 0, 0.65], tallEnd: 0, ownShadow: true,",
           '    boxes: [' + ', '.join(row(b) for b in solids) + '],',
           '    air: [' + ', '.join(row(b) for b in B.AIR) + '],',
           '    cars: [' + ', '.join(json.dumps(c) for c in B.CARS) + '],',
           '    lights: [' + ', '.join(row(b) for b in B.LIGHTS) + '] },', '};',
           '/** The ways in from the street, along the front [from, to]: the arched door and the yard\'s gate; the building\'s own width and depth. */',
           f'export const STATION = {{ id: {json.dumps(B.ID)}, DOOR: [{B.EX0 - 0.6:g}, {B.EX1 + 0.6:g}], GATE: [{B.GX0:g}, {B.GX1:g}], LA: {B.LA:g}, LB: {B.LB:g}, W: {B.W:g}, D: {B.D:g}, CEIL: {B.CEIL:g}, SILL: {B.TP:g},',
           '  /** the officers\' posts [x, y, the way he looks: dx, dy] */', '  POSTS: [' + ', '.join(row(b) for b in B.POSTS) + '] };']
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
