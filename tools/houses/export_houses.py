# Export the five houses (houses.py) for Isla Roja: three detail levels each as 'IRB1' binaries (format: tools/buildings/export_game.py),
# with the baked ambient occlusion and the weathering of tools/buildings/export10.py (rising damp, dirt run down from the ledges, flaked
# paint), lighter: these are lived-in houses of 1970, not ruins. In game they use the 'casa' texture set (textures_houses.py).
# usage: blender -b --factory-startup --python-exit-code 1 --python export_houses.py -- [<out dir>]     (or: python3 export_houses.py with
#        the bpy module; env ONLY=house_deco to export one, TRIS=1 to print each mesh's triangles without baking)
#
# Vertex alpha on the stucco (material 0): 1 = wall (painted in the copy's wall colour), 0.5 = rusticated ground floor (wall colour with
# grooves), 0 = everything else (keeps its own colour, times the copy's trim shade). Interior: the room's night light.
import bpy, sys, os, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'buildings'))
sys.path.insert(0, HERE)
import export10 as E
import building10
import houses

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.makedirs(OUT, exist_ok=True)

# The game materials the 'casa' set draws with its own maps (src/housemodels.js): 0 lime render, 1 painted joinery (tinted per copy),
# 2 rusty iron and zinc, 7 cement floor tiles, 9 planks, 10 fired clay, 11 cloth and leaves, 12 limestone.
# The wall and the joinery paint are white here: the game gives every copy its own colours (their vertex colour carries only the shade).
WHITE = 0.78
COMMON = {
    'floor': (7, (0.62, 0.6, 0.56), 1.0), 'planks_f': (9, (0.22, 0.16, 0.11), 1.0), 'soffit': (0, (0.5, 0.45, 0.37), 0.0),
    'roof': (0, (0.3, 0.27, 0.23), 0.0), 'tank': (0, (0.42, 0.41, 0.37), 0.0), 'mortar': (0, (0.3, 0.27, 0.22), 0.0),
    'tile': (10, (0.52, 0.19, 0.085), 1.0), 'tile2': (10, (0.36, 0.12, 0.062), 1.0), 'tile3': (10, (0.6, 0.31, 0.16), 1.0),
    'pot': (10, (0.45, 0.17, 0.08), 1.0),
    'rock_a': (12, (0.5, 0.41, 0.28), 1.0), 'rock_b': (12, (0.34, 0.27, 0.19), 1.0), 'rock_c': (12, (0.6, 0.49, 0.34), 1.0),
    'zinc': (2, (0.3, 0.32, 0.32), 1.0), 'zinc_old': (2, (0.2, 0.19, 0.17), 1.0), 'rust_zinc': (2, (0.24, 0.1, 0.045), 1.0),
    'iron': (2, (0.03, 0.028, 0.028), 1.0), 'steel': (2, (0.28, 0.3, 0.31), 1.0), 'brass': (2, (0.3, 0.2, 0.05), 1.0),
    'alu': (2, (0.34, 0.34, 0.33), 1.0), 'meter': (2, (0.22, 0.23, 0.22), 1.0), 'plate': (2, (0.02, 0.08, 0.34), 1.0),
    'plate_w': (2, (0.8, 0.8, 0.76), 1.0),
    'glass': (3, (0.022, 0.03, 0.036), 1.0), 'glass_l': (3, (0.07, 0.11, 0.11), 1.0), 'void': (3, (0.004, 0.004, 0.004), 1.0),
    'void_b': (5, (0.008, 0.007, 0.006), 0.0),
    'interior': (5, (0.05, 0.042, 0.035), None), 'curtain': (5, (0.5, 0.44, 0.33), None),
    'sg_red': (4, (0.32, 0.03, 0.025), None), 'sg_blue': (4, (0.02, 0.07, 0.26), None), 'sg_amber': (4, (0.45, 0.24, 0.03), None),
    'sg_green': (4, (0.04, 0.2, 0.07), None), 'sg_clear': (4, (0.2, 0.23, 0.22), None),
    'cloth_w': (11, (0.75, 0.74, 0.7), 1.0), 'cloth_r': (11, (0.45, 0.06, 0.05), 1.0), 'cloth_b': (11, (0.07, 0.17, 0.4), 1.0),
    'cloth_y': (11, (0.65, 0.48, 0.1), 1.0), 'cloth_g': (11, (0.2, 0.35, 0.26), 1.0),
    'leaf': (11, (0.035, 0.12, 0.02), 1.0), 'leaf2': (11, (0.09, 0.22, 0.035), 1.0),
    'bract': (11, (0.6, 0.015, 0.2), 1.0), 'bract2': (11, (0.78, 0.07, 0.3), 1.0),
    'stem': (9, (0.12, 0.08, 0.05), 1.0), 'insul': (2, (0.7, 0.72, 0.7), 1.0),
    'soil': (0, (0.11, 0.07, 0.042), 0.0), 'apron': (0, (0.36, 0.33, 0.28), 0.0), 'blind': (5, (0.42, 0.37, 0.27), None),
    'sign_red': (2, (0.5, 0.02, 0.02), 1.0), 'verdigris': (2, (0.16, 0.42, 0.33), 1.0), 'water': (3, (0.03, 0.13, 0.13), 1.0),
    'palmtrunk': (9, (0.4, 0.37, 0.3), 1.0), 'shaft': (11, (0.09, 0.24, 0.04), 1.0), 'tyre': (2, (0.012, 0.012, 0.012), 1.0), 'bike': (2, (0.02, 0.09, 0.07), 1.0),
}
# each house's own colours (linear): trim, foundation and accent keep theirs in every copy (but for the quarter's slight shade)
STYLE = {
    'house_colonial': dict(trim=(0.8, 0.74, 0.6), base=(0.4, 0.29, 0.2), accent=(0.62, 0.55, 0.42), door=(0.11, 0.052, 0.022),
                           planks=(0.24, 0.17, 0.11), beam=(0.14, 0.075, 0.035), chair=(0.3, 0.16, 0.065), old=(0.82, 0.95, 1.08)),
    'house_deco': dict(trim=(0.82, 0.79, 0.7), base=(0.4, 0.35, 0.29), accent=(0.15, 0.3, 0.27), door=(0.09, 0.042, 0.02),
                       planks=(0.24, 0.17, 0.11), beam=(0.14, 0.075, 0.035), chair=(0.3, 0.16, 0.065), old=(1.08, 1.0, 0.85)),
    'house_modern': dict(trim=(0.82, 0.81, 0.75), base=(0.3, 0.28, 0.24), accent=(0.58, 0.28, 0.085), door=(0.035, 0.21, 0.25),
                         planks=(0.24, 0.17, 0.11), beam=(0.14, 0.075, 0.035), chair=(0.62, 0.6, 0.52), block=(0.66, 0.6, 0.47), old=(0.9, 0.96, 0.92)),
    'house_mansion': dict(trim=(0.83, 0.79, 0.67), base=(0.4, 0.34, 0.26), accent=(0.55, 0.3, 0.2), door=(0.075, 0.036, 0.016),
                          planks=(0.22, 0.16, 0.1), beam=(0.14, 0.075, 0.035), chair=(0.2, 0.1, 0.045), old=(0.85, 0.93, 1.0)),
    'house_palacio': dict(trim=(0.85, 0.82, 0.72), base=(0.45, 0.4, 0.33), accent=(0.55, 0.32, 0.22), door=(0.075, 0.036, 0.016),
                          planks=(0.22, 0.16, 0.1), beam=(0.14, 0.075, 0.035), chair=(0.2, 0.1, 0.045), old=(0.92, 0.96, 1.0)),
    'house_palazzo': dict(trim=(0.82, 0.74, 0.55), base=(0.42, 0.33, 0.22), accent=(0.6, 0.45, 0.25), door=(0.09, 0.045, 0.02),
                          planks=(0.22, 0.16, 0.1), beam=(0.14, 0.075, 0.035), chair=(0.3, 0.16, 0.065), old=(0.85, 0.93, 1.05)),
    'house_beach': dict(trim=(0.8, 0.79, 0.72), base=(0.3, 0.27, 0.22), accent=(0.82, 0.8, 0.73), door=(0.3, 0.09, 0.055),
                        planks=(0.24, 0.18, 0.12), beam=(0.22, 0.18, 0.13), chair=(0.55, 0.53, 0.46), old=(1.12, 1.02, 0.85)),
}
SEEDS = {hid: 40 + i for i, hid in enumerate(STYLE)}


def house_table(hid):
    p = STYLE[hid]
    t = dict(COMMON)
    W = (WHITE, WHITE, WHITE)
    t.update({
        'wall': (0, W, 1.0), 'reveal': (0, tuple(c * 0.86 for c in W), 1.0), 'rust': (0, tuple(c * 0.93 for c in W), 0.5),
        'shadow': (0, tuple(c * 0.5 for c in W), 1.0),
        'stone': (0, p['trim'], 0.0), 'orn': (0, p['trim'], 0.0), 'beam_s': (0, p['trim'], 0.0), 'base': (0, p['base'], 0.0),
        'accent': (0, p['accent'], 0.0), 'block': (0, p.get('block', p['trim']), 0.0), 'beam': (9, p['beam'], 1.0),
        'wood': (1, W, 1.0), 'frame': (1, W, 1.0), 'lattice': (1, tuple(c * 0.5 for c in W), 1.0),
        'accent_w': (9, p['accent'], 1.0), 'door': (9, p['door'], 1.0), 'planks': (9, p['planks'], 1.0), 'chair': (9, p['chair'], 1.0),
    })
    return t


E.house_table = house_table
for hid, p in STYLE.items():
    E.HOUSES[hid] = p
    building10.SEEDS[hid] = SEEDS[hid]
E.GRIME = (0.4, 0.36, 0.3)

_weather = E.weather


def weather(*a):
    """The ruins' weathering, at 60 %."""
    return tuple(1.0 + (v - 1.0) * 0.6 for v in _weather(*a))


E.weather = weather

GRIDS = [(0.55, 0.6, 1.1, 1.2), (1.3, 1.2, 2.6, 2.4)]
DENSIFY = ('walls', 'base')


def make(hid, level):
    mbs = houses.build(hid, level)
    if level < 2:
        for k in DENSIFY:
            E.densify(mbs[k], *(g * houses.META[hid].get('scale', 1.0) for g in GRIDS[level]))
    else:
        mbs = {k: v for k, v in mbs.items() if k in ('walls', 'base', 'stone', 'roof', 'glass', 'wood')}
    return mbs


if __name__ == '__main__':
    only = os.environ.get('ONLY')
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for hid in STYLE:
        if only and hid not in only.split(','):
            continue
        top = houses.META[hid]['H'] * houses.META[hid].get('scale', 1.0)
        E.GROUND = -(houses.META[hid]['rise'] + 0.1)
        for lvl in (0, 1, 2):
            t = time.time()
            mbs = make(hid, lvl)
            if os.environ.get('TRIS'):
                print(hid, lvl, {k: sum(len(f) - 2 for f in mb.f) for k, mb in mbs.items() if mb.f},
                      sum(len(f) - 2 for mb in mbs.values() for f in mb.f))
                continue
            obs = E.to_objects(hid, mbs, ['near', 'far', 'box'][lvl])
            out = E.bake(obs, hid, top, rays=[14, 10, 8][lvl])
            # the maps repeat every 2 m (the render's every 6 m, the floor's 1.6 m as the bake has it; the cloth every metre)
            for gm, k in ((1, 3), (2, 3), (9, 3), (10, 3), (11, 6), (12, 3)):
                if gm in out:
                    out[gm] = [(p, n, (uv[0] * k, uv[1] * k), c, a, al) for (p, n, uv, c, a, al) in out[gm]]
            # the file holds map coordinates up to 32 repeats: a palace's run past that, so each such triangle is brought back by whole repeats
            for gm, vs in out.items():
                for i in range(0, len(vs), 3):
                    du, dv = (round(sum(v[2][j] for v in vs[i:i + 3]) / 3) for j in (0, 1))
                    if abs(du) > 24 or abs(dv) > 24:
                        vs[i:i + 3] = [(p, n, (uv[0] - du, uv[1] - dv), c, a, al) for (p, n, uv, c, a, al) in vs[i:i + 3]]
            E.write(out, os.path.join(OUT, hid + ['', '_far', '_box'][lvl] + '.irb'))
            print('BAKED', hid, lvl, round(time.time() - t, 1), 's', 'tris', sum(len(v) for v in out.values()) // 3)
            for ob in obs:
                bpy.data.objects.remove(ob)
