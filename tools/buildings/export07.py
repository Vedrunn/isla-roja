# Export Building 07 "Calle de Colores" for Isla Roja: three detail levels as 'IRB1' binaries (same format as the other hero buildings,
# see export_game.py); in game it uses its own 'calle' texture set (textures07.py). Five whole houses, each painted its own colours.
# usage: blender -b --factory-startup --python-exit-code 1 --python export07.py -- <out dir>
#
# Vertex alpha on the stucco (material 0): 1 = the wall field, 0 = every other paint (dado, surrounds, trim, accent keep their colours).
# Interior / stained glass: the room's night brightness.
import bpy, sys, os, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geo, ornament, parts, building07, materials07 as M7
import export02 as E2
from export_game import write

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()

E2.GRIME = (0.28, 0.25, 0.21)     # a little dirtier than La Fila: the ambient occlusion darkens the corners more
E2.SHARED.update({'brick': (0, (0.40, 0.17, 0.11), 0.0), 'tank': (0, (0.55, 0.54, 0.5), 0.0), 'meter': (1, (0.45, 0.45, 0.43), 1.0)})

# the game shows vertex colours stronger than Blender does, so the paint is eased towards white a little (GAMEMIX)
GAMEMIX = 0.0


def soft(c):
    return tuple(x + (1.0 - x) * GAMEMIX for x in c)


def house_table(h):
    p = M7.HOUSES[h]
    t = {'wall': (0, soft(p['wall']), 1.0), 'reveal': (0, tuple(c * 0.88 for c in soft(p['wall'])), 1.0)}
    for k in ('dado', 'frame', 'wframe', 'acc'):
        t[k] = (0, soft(p[k]), 0.0)
    t['under'] = (0, tuple(min(1.0, c * 0.45 + 0.42) for c in p['wall']), 0.0)
    t['stain'] = (0, tuple(c * 0.45 for c in p['wall']), 0.0)
    t['stone'] = t['orn'] = (0, soft(p['trim']), 0.0)
    t['wood'] = (9, p['wood'], 1.0)      # 9: the textured joinery (herobuildings.js)
    t['door'] = (9, p['door'], 1.0)
    return t


E2.house_table = house_table


def make(level):
    far, box = level > 0, level == 2
    geo.Q['lathe'] = 0.45 if far else 0.55
    geo.Q['arch'] = 0.45 if far else 0.7
    ornament.Q['res'] = 2.7
    ornament.Q['skip'] = far
    parts.LOD['game'] = True
    parts.LOD['far'] = far
    houses, extra = building07.build()
    D = building07.DEPTH
    groups = []
    for h, mbs, top in houses:
        x0, x1 = [(a, b) for k, a, b in building07.ROW if k == h][0]
        Wm = mbs['walls']
        # foundation skirt so the row can stand on sloping ground
        for (ax, ay), (bx, by), m in (((x1, 0), (x0, 0), 'dado'), ((x0, 0), (x0, D), 'wall'), ((x0, D), (x1, D), 'wall'), ((x1, D), (x1, 0), 'wall')):
            Wm.add([(ax, ay, -6.0), (bx, by, -6.0), (bx, by, 0.0), (ax, ay, 0.0)], [(0, 1, 2, 3)], m)
        if box:
            keep = {'walls': Wm, 'glass': mbs['glass'], 'roof': mbs['roof']}
            mbs = keep
        groups.append((h, mbs))
    if not box:
        groups.append(('X', {'iron': extra}))
    return groups


if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for lvl in (0, 1, 2):
        tag = ['near', 'far', 'box'][lvl]
        obs = E2.to_objects(make(lvl), tag)
        t = time.time()
        out = E2.bake(obs, rays=10 if lvl else 14)
        print('BAKED', tag, round(time.time() - t, 1), 's', 'tris', sum(len(v) for v in out.values()) // 3)
        if 9 in out:      # the joinery's wood map repeats every 2 m (the stucco's every 6 m)
            out[9] = [(p, n, (uv[0] * 3, uv[1] * 3), c, a, al) for (p, n, uv, c, a, al) in out[9]]
        write(out, os.path.join(OUT, 'building07' + ['', '_far', '_box'][lvl] + '.irb'))
        for ob in obs:
            bpy.data.objects.remove(ob)
    print('DONE', round(time.time() - T0, 1))
