# Export the Banco Nacional (building24.py) for Isla Roja: three detail levels as 'IRB1' binaries, the vault's door and its wheel as small
# ones of their own (the drawers, the money and the bag are made in the game, src/bankprops.js), and src/bankmodels.js (its size, solids, lamps and the places of the heist, for herobuildings.js MODELS and bank.js).
# The bake is the police station's (export19.py): ambient occlusion, how much of the sky each point sees, the rooms' own lamps.
# usage: blender -b --factory-startup --python-exit-code 1 --python export24.py -- [<out dir>]   (env LEVELS=0,1,2 for some of them,
#        LEVELS=js for the plan alone, LEVELS=props for the door and the wheel alone)
import bpy, sys, os, time, json, math
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.environ.setdefault('NOTEX', '1')
import export19 as X19                       # (its materials, its tiles: the bank is drawn with the same maps, 'policia')
import building24 as B

E = X19.E
STONE = (0.68, 0.63, 0.52)                   # a warmer, cleaner limestone than the police fort's
E.MAT.update({
    'ash': (0, STONE, 1.0), 'ash_rv': (0, tuple(c * 0.92 for c in STONE), 1.0), 'trim': (7, (0.69, 0.65, 0.55), 1.0),
    'plaster': (10, (0.72, 0.66, 0.5), 1.0), 'wainscot': (7, (0.3, 0.2, 0.14), 1.0), 'marble_c': (10, (0.78, 0.73, 0.62), 1.0),
    'brass': (11, (0.55, 0.38, 0.11), 1.0), 'enamel_w': (11, (0.78, 0.76, 0.68), 1.0),
    'marble_w': (7, (0.66, 0.62, 0.54), 1.0), 'marble_g': (7, (0.3, 0.3, 0.29), 1.0), 'marble_d': (7, (0.075, 0.09, 0.08), 1.0),
    'parquet_a': (9, (0.3, 0.16, 0.07), 1.0), 'parquet_b': (9, (0.2, 0.1, 0.045), 1.0),
    'bronze': (11, (0.15, 0.085, 0.032), 1.0), 'brass_d': (11, (0.3, 0.21, 0.075), 1.0),     # (the cloth's even map: the steel and paint maps rust, this bank is kept up)
    'vault': (11, (0.17, 0.19, 0.2), 1.0), 'vault_d': (11, (0.085, 0.1, 0.11), 1.0), 'steelfloor': (11, (0.12, 0.125, 0.125), 1.0),
    'banner_r': (11, (0.55, 0.018, 0.014), 1.0), 'poster_r': (11, (0.5, 0.025, 0.018), 1.0), 'poster_y': (11, (0.72, 0.5, 0.09), 1.0), 'poster_b': (11, (0.02, 0.09, 0.3), 1.0),
    'note': (11, (0.24, 0.36, 0.22), 1.0), 'band': (11, (0.75, 0.68, 0.45), 1.0), 'leather': (1, (0.09, 0.03, 0.015), 1.0), 'sack': (11, (0.42, 0.33, 0.19), 1.0),
})
E.H.HANGARS[B.ID] = dict(seed=201, doors='')
E.H.build = B.build
E.IDS = [B.ID]


def lamplight(out):
    """The rooms' own globes on what is inside (they burn day and night in there): warm, falling off with the distance, each in its room."""
    lamps = list(B.INDOOR)

    def room(x, y):
        if y < B.BK + 0.1:
            return 0
        return 1 if x < B.OX1 + 0.2 else 2 if x < B.VX1 + 0.2 else 3
    for gm, vs in out.items():
        if gm in (3, 4):
            continue
        for i, (p, n, uv, c, a, al) in enumerate(vs):
            x, y, z = p[0], -p[2], p[1]
            if not (B.T - 0.02 < x < B.W - B.T + 0.02 and B.PY + B.T - 0.02 < y < B.LB - B.T + 0.02 and -0.05 < z < B.CEIL + 0.01):
                continue
            r = room(x, y)
            L = 0.0
            for lx, ly, lz in lamps:
                if room(lx, ly) != r:
                    continue
                dx, dy, dz = lx - x, ly - y, lz - z
                d2 = dx * dx + dy * dy + dz * dz
                nx, ny, nz = n[0], -n[2], n[1]
                f = (nx * dx + ny * dy + nz * dz) / math.sqrt(d2 + 1e-6)
                L += (0.35 + 0.65 * max(0.0, f)) / (1 + d2 / 9.0)
            k = 1 + 1.6 * min(1.6, L) * a ** 0.8
            vs[i] = (p, n, uv, [min(1.0, c[0] * k), min(1.0, c[1] * k * 0.96), min(1.0, c[2] * k * 0.88)], a, al)
    return out


HUE = {0: (0.9, 0.985, 1.14), 7: (0.93, 0.985, 1.12), 9: X19.HUE[9]}    # (less blue than the police fort's: a paler, warmer stone)


def weathered(out):
    """The maps' own tint taken out, and a little of the rain's black under the cornices (far less than on the police fort: a bank is kept)."""
    fbm = E.E10.fbm
    for gm, hue in HUE.items():
        out[gm] = [(p, n, uv, [min(1.0, c[k] * hue[k]) for k in range(3)], a, al) for p, n, uv, c, a, al in out.get(gm, [])]
    for gm in (0, 7):
        vs = out[gm]
        for i, (p, n, uv, c, a, al) in enumerate(vs):
            x, y, z = p[0], -p[2], p[1]
            if z < 0.1 or (B.T - 0.01 < x < B.W - B.T + 0.01 and B.PY + B.T - 0.01 < y < B.LB - B.T + 0.01 and z < B.CEIL + 0.1):
                continue
            t = x + y
            k = 0.0
            for top, run in ((B.ROOF - 0.42, 1.5), (B.FLOOR2, 0.9), (B.COLTOP + 1.0, 0.5), (B.WALL_H, 0.7) if x > B.W + 0.5 else (B.FLOOR2, 0.9)):
                r = run * (0.5 + fbm(t * 0.9, z * 0.12, 61))
                if top - r < z <= top:
                    k = max(k, (1 - (top - z) / r) * (0.4 + 0.9 * fbm(t * 1.7, z * 0.4, 63)))
            k = max(k, 0.3 * max(0.0, 1 - z / 0.9) * fbm(t * 1.1, z, 65) * 2)
            m = 1 - 0.28 * min(1.0, k)
            vs[i] = (p, n, uv, [c[0] * m, c[1] * m, c[2] * m], a, al)
    return out


GRID = X19.GRID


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


def prop(name, build):
    """One of the small models: baked for itself (its own creases), in even light (the game lights it where it stands)."""
    E.H.HANGARS[name] = dict(seed=202, doors='')
    E.H.LOD['far'] = E.H.LOD['box'] = False
    E.geo.Q['lathe'] = 1.0
    E.parts.LOD['far'] = False
    M = build()
    obs = E.to_objects(name, M, 'near')
    out = E.bake(obs, name, 4.0, rays=12, sky_rays=12, dist=0.4)
    for gm, hue in X19.HUE.items():
        out[gm] = [(p, n, uv, [min(1.0, c[k] * hue[k]) for k in range(3)], a, al) for p, n, uv, c, a, al in out.get(gm, [])]
    out = {gm: vs for gm, vs in out.items() if vs}
    E.write(out, os.path.join(OUT, name + '.irb'))
    print('PROP', name, sum(len(v) for v in out.values()) // 3, 'tris')
    for ob in obs:
        bpy.data.objects.remove(ob)


def write_js(solids):
    f = lambda v: 'null' if v is None else f'{v:g}'
    row = lambda b: '[' + ', '.join(f(None if v is None else round(v, 2)) for v in b) + ']'
    rows = lambda l: '[' + ', '.join(row(b) for b in l) + ']'
    js = os.path.join(HERE, '..', '..', 'src', 'bankmodels.js')
    out = ['// Generated by tools/buildings/export24.py (do not edit): the Banco Nacional de Cuba (building24.py), for herobuildings.js MODELS and bank.js.',
           '// boxes: its solids [x0, x1, y0, y1, height] (null: the whole building\'s); air: what is over its rooms [x0, x1, y0, y1, from, to]; lights: the lamps\' bulbs [x, y, z].',
           'export const BANK_MODELS = {',
           f"  {B.ID}: {{ name: {json.dumps(B.NAME)}, kind: 'row', LA: {B.LA:g}, LB: {B.LB:g}, H: {B.HEIGHT:g}, flat: 1.4, tex: 'policia', side: [0, 0, 0, 0.65], tallEnd: 0, ownShadow: true,",
           '    boxes: ' + rows(solids) + ',',
           '    air: ' + rows(B.AIR) + ',',
           '    cars: [],',
           '    lights: ' + rows(B.LIGHTS) + ' },', '};',
           '/** The plan of the heist, all [x, y] in the building\'s frame (a way of looking: dx, dy): the ways in from the street (from, to along the front),',
           ' *  where the people stand, where one stands to use a thing, the vault\'s door and the money. */',
           f'export const BANK = {{ id: {json.dumps(B.ID)}, WAYS: [[{B.PX0:g}, {B.PX1:g}], [{B.YG0:g}, {B.YG1:g}]], LA: {B.LA:g}, LB: {B.LB:g}, W: {B.W:g}, PY: {B.PY:g}, CEIL: {B.CEIL:g},',
           f'  GUARDS: {rows(B.GUARDS)}, NIGHT_GUARD: {rows(B.NIGHT_GUARD)},',
           f'  TELLERS: {rows(B.TELLERS)}, MANAGER: {row(B.MANAGER)}, CLIENTS: {rows(B.CLIENTS)},',
           f'  DESK: {row(B.DESK)}, WHEEL: {row(B.WHEEL)}, HINGE: {row(B.HINGE)}, HUB: {row(B.HUB)}, DOOR_W: {B.DOOR_W:.2f}, DIAL: {row(B.DIAL)},',
           f'  SACKS: {rows(B.SACKS)}, STACKS: {rows(B.STACKS)}, BOXES: {rows(B.BOXES)},',
           f'  RESTRICTED: {rows(B.RESTRICTED)}, INSIDE: {row(B.INSIDE)}, T: {B.T:g},',
           f'  VAULT: [{B.VX0:g}, {B.VX1:g}], CAB_D: {B.CAB_D:g}, DRAWER: {{ W: {B.DRAWER_W:g}, H: {B.DRAWER_H:g}, Z: {B.DRAWER_Z:g} }}, DESK_DRAWER: {row(B.DESK_DRAWER)}, ALLEY_BAG: {row(B.ALLEY_BAG)},',
           f'  OPENINGS: {rows(B.OPENINGS)} }};']
    open(js, 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')
    print('WROTE', js)


if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    want = os.environ.get('LEVELS', '0,1,2,props')
    if want == 'js':
        write_js(B.build()[3]); sys.exit(0)
    for lvl in [v for v in want.split(',')]:
        if lvl == 'props':
            prop('bank_door', B.door); prop('bank_wheel', B.wheel); prop('bank_dial', B.dial); prop('bank_bolts', B.bolts); prop('bank_keepers', B.keepers)
            continue
        lvl = int(lvl)
        t = time.time()
        M, obs, top, solids = make(lvl)
        out = bake(obs, top, lvl)
        E.write(out, os.path.join(OUT, B.ID + ['', '_far', '_box'][lvl] + '.irb'))
        print('LEVEL', lvl, round(time.time() - t, 1), 's', sum(len(v) for v in out.values()) // 3, 'tris', {k: len(mb.f) for k, mb in M.items() if mb.f})
        if lvl == 0:
            write_js(solids)
        for ob in obs:
            bpy.data.objects.remove(ob)
