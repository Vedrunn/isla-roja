# Export the civic buildings (civic.py) for Isla Roja: three detail levels each as 'IRB1' binaries (format: tools/buildings/export_game.py),
# baked and weathered as the houses are (tools/houses/export_houses.py, whose materials they use: the 'casa' texture set), and
# src/civicdata.js (their sizes, solid boxes and walkable floors).
# usage: python3 export_civic.py [<out dir>] with the bpy module (env ONLY=iglesia to export one, TRIS=1 to print triangles without
#        baking, DATA=1 to write src/civicdata.js alone)
import bpy, sys, os, time, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'buildings'))
sys.path.insert(0, os.path.join(HERE, '..', 'houses'))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
import export_houses as X
import export10 as E
import building10
import civic

OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')

# colours the houses' table has not (linear): coral limestone (material 12), marble, gravel, the dome's weathered tiles
X.COMMON.update({
    'coral': (12, (0.56, 0.47, 0.33), 1.0), 'coral_d': (12, (0.42, 0.34, 0.23), 1.0), 'marble': (12, (0.74, 0.72, 0.66), 1.0),
    'marble_g': (12, (0.45, 0.46, 0.45), 1.0), 'dome': (10, (0.42, 0.2, 0.11), 1.0), 'bronze': (2, (0.12, 0.085, 0.03), 1.0),
    'gravel': (0, (0.34, 0.29, 0.21), 0.0), 'white': (0, (0.76, 0.74, 0.68), 0.0), 'white_r': (0, (0.72, 0.7, 0.64), 0.0),
    'shell': (0, (0.68, 0.67, 0.6), 0.0), 'cypress': (11, (0.018, 0.055, 0.022), 1.0), 'sign_blue': (2, (0.02, 0.07, 0.3), 1.0),
})
BASE = dict(trim=(0.62, 0.53, 0.38), base=(0.34, 0.27, 0.18), accent=(0.55, 0.33, 0.2), door=(0.075, 0.036, 0.016),
            planks=(0.22, 0.16, 0.1), beam=(0.14, 0.075, 0.035), chair=(0.3, 0.16, 0.065), old=(0.88, 0.95, 1.04))
STYLE = {
    'iglesia': dict(BASE),
    'parroquia': dict(BASE, trim=(0.78, 0.72, 0.58), base=(0.36, 0.27, 0.17), accent=(0.55, 0.3, 0.16), door=(0.02, 0.09, 0.12), old=(0.86, 0.94, 1.03)),
    'camposanto': dict(BASE, trim=(0.66, 0.62, 0.52), base=(0.36, 0.3, 0.22), old=(0.9, 0.93, 0.9)),
    'apartamentos': dict(BASE, trim=(0.8, 0.79, 0.73), base=(0.34, 0.31, 0.26), accent=(0.05, 0.27, 0.3), door=(0.05, 0.14, 0.18),
                         block=(0.72, 0.66, 0.52), old=(1.05, 1.0, 0.9)),
    'restaurante': dict(BASE, trim=(0.8, 0.79, 0.73), base=(0.34, 0.31, 0.26), accent=(0.05, 0.2, 0.36), old=(1.05, 1.0, 0.92)),
    'casa_segura': dict(BASE, trim=(0.8, 0.73, 0.55), base=(0.36, 0.28, 0.18), accent=(0.6, 0.45, 0.25), door=(0.018, 0.13, 0.04), old=(0.85, 0.93, 1.05)),
}
# (what one model changes in the table: the church's reveals are stone, the flats' second balcony colour)
CUT = (13, (0.56, 0.47, 0.33), 1.0), (13, (0.4, 0.37, 0.3), 1.0)   # dressed stone: walls, and flags
OWN = {'parroquia': {'coral': CUT[0], 'flag': CUT[1]}, 'iglesia': {'reveal': (12, (0.48, 0.4, 0.27), 1.0), 'coral': (13, (0.56, 0.47, 0.33), 1.0), 'flag': (13, (0.4, 0.37, 0.3), 1.0)}, 'apartamentos': {'accent2': (0, (0.72, 0.42, 0.08), 0.0)}}
SEEDS = {hid: 70 + i for i, hid in enumerate(STYLE)}
_house_table = X.house_table


def table(hid):
    t = _house_table(hid)
    t.update(OWN.get(hid, {}))
    return t


GRIDS = [(0.7, 0.75, 1.4, 1.5), (1.8, 1.8, 3.6, 3.6)]


def make(hid, level):
    mbs = civic.build(hid, level)
    if level < 2:
        for k in ('walls', 'base'):
            E.densify(mbs[k], *GRIDS[level])
    return mbs


def write_data():
    meta = civic.meta()
    rows = []
    for hid, m in meta.items():
        r = lambda boxes: '[' + ', '.join(json.dumps([round(v, 3) for v in b]) for b in boxes) + ']'
        rows.append(f"  {hid}: {{ name: {json.dumps(m['name'])}, LA: {m['LA']}, LB: {m['LB']}, H: {m['H']},\n    boxes: {r(m['boxes'])},\n    floors: {r(m['floors'])},\n    hides: {r(m.get('hides', []))},\n    candles: {r(m.get('candles', []))} }},")
    path = os.path.join(HERE, '..', '..', 'src', 'civicdata.js')
    with open(path, 'w') as f:
        f.write('// Written by tools/civic/export_civic.py from civic.py: do not edit.\n// The civic buildings in their own frames (x along the front, y back from it): '
                'size, solid boxes [x0, x1, y0, y1, height], walkable floors [x0, x1, y0, y1, height], and\n// what hides things behind it [x0, x1, y0, y1, height]; the grave candles [x, y, z].\n')
        f.write('export const CIVIC = {\n' + '\n'.join(rows) + '\n};\n')
    print('WROTE', os.path.normpath(path))


if __name__ == '__main__':
    only = os.environ.get('ONLY')
    write_data()
    if os.environ.get('DATA'):
        sys.exit(0)
    E.house_table = table
    for hid, p in STYLE.items():
        E.HOUSES[hid] = p
        X.STYLE[hid] = p
        building10.SEEDS[hid] = SEEDS[hid]
    os.makedirs(OUT, exist_ok=True)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for hid in STYLE:
        if only and hid not in only.split(','):
            continue
        top = civic.meta()[hid]['H']
        E.GROUND = -0.04
        for lvl in (0, 1, 2):
            t = time.time()
            mbs = make(hid, lvl)
            if os.environ.get('TRIS'):
                print(hid, lvl, {k: sum(len(f) - 2 for f in mb.f) for k, mb in mbs.items() if mb.f},
                      sum(len(f) - 2 for mb in mbs.values() for f in mb.f))
                continue
            obs = E.to_objects(hid, mbs, ['near', 'far', 'box'][lvl])
            out = E.bake(obs, hid, top, rays=[14, 10, 8][lvl])
            for gm, k in ((1, 3), (2, 3), (9, 3), (10, 3), (11, 6), (12, 3), (13, 3)):
                if gm in out:
                    out[gm] = [(p, n, (uv[0] * k, uv[1] * k), c, a, al) for (p, n, uv, c, a, al) in out[gm]]
            for gm, vs in out.items():
                for i in range(0, len(vs), 3):
                    du, dv = (round(sum(v[2][j] for v in vs[i:i + 3]) / 3) for j in (0, 1))
                    if abs(du) > 24 or abs(dv) > 24:
                        vs[i:i + 3] = [(p, n, (uv[0] - du, uv[1] - dv), c, a, al) for (p, n, uv, c, a, al) in vs[i:i + 3]]
            E.write(out, os.path.join(OUT, hid + ['', '_far', '_box'][lvl] + '.irb'))
            print('BAKED', hid, lvl, round(time.time() - t, 1), 's', 'tris', sum(len(v) for v in out.values()) // 3)
            for ob in obs:
                bpy.data.objects.remove(ob)
