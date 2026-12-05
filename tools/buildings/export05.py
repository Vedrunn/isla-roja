# Export Building 05 "La Celeste" for Isla Roja: three detail levels as 'IRB1' binaries (same format as Buildings 01/02/04,
# see export_game.py); in game it uses La Fila's 'stucco' texture set.
# usage: blender -b --factory-startup --python-exit-code 1 --python export05.py -- <out dir>
#
# Vertex alpha on the stucco (material 0): 1 = plain wall field (painted in the copy's wall colour), 0 = trim (the celeste
# mouldings, white carvings and oxblood pedestals keep their own colours under the copy's trim tint).
# Interior / stained glass: the room's night brightness; the portal lanterns are always 0.8.
import bpy, sys, os, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geo, ornament, parts, building05, materials05 as M5
import export02 as E2
from export_game import write

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()


# the game's paint: pale and barely saturated (the user asked for it; the game shows vertex colours much stronger than Blender's
# AgX renders, where these would read orange and dark teal): cream, a greyish celeste, a faded dusty red)
GAME = dict(wall=(0.88, 0.84, 0.73), blue=(0.64, 0.74, 0.79), white=(0.9, 0.91, 0.9), red=(0.6, 0.5, 0.48))


def house_table(h):
    wall = GAME['wall']
    return {'wall': (0, wall, 1.0), 'reveal': (0, tuple(c * 0.9 for c in wall), 1.0),
            'stone': (0, GAME['blue'], 0.0), 'orn': (0, GAME['white'], 0.0), 'red': (0, GAME['red'], 0.0),
            'tank': (0, (0.55, 0.54, 0.5), 0.0),
            'wood': (1, (0.2, 0.085, 0.035), 1.0), 'door': (1, (0.11, 0.05, 0.022), 1.0)}


E2.house_table = house_table


def make(level):
    far, box = level > 0, level == 2
    geo.Q['lathe'] = 0.45 if far else 0.55
    geo.Q['arch'] = 0.45 if far else 0.7
    ornament.Q['res'] = 2.7
    ornament.Q['skip'] = far
    parts.LOD['game'] = True
    parts.LOD['far'] = far
    mbs, top = building05.build()
    W = mbs['walls']
    L, D, RZ = building05.L, building05.DEPTH, building05.RZ
    # foundation skirt so it can stand on sloping ground
    for (ax, ay), (bx, by), m in (((L, 0), (0, 0), 'red'), ((0, 0), (0, D), 'wall'), ((0, D), (L, D), 'wall'), ((L, D), (L, 0), 'wall')):
        W.add([(ax, ay, -6.0), (bx, by, -6.0), (bx, by, 0.0), (ax, ay, 0.0)], [(0, 1, 2, 3)], m)
    if box:
        W.add([(0, 0, RZ), (L, 0, RZ), (L, D, RZ), (0, D, RZ)], [(0, 1, 2, 3)], 'roof')
        # the parapet as a plain band so the skyline keeps its height
        for (ax, ay), (bx, by) in (((L, 0), (0, 0)), ((0, 0), (0, D)), ((0, D), (L, D)), ((L, D), (L, 0))):
            W.add([(ax, ay, RZ), (bx, by, RZ), (bx, by, RZ + 1.05), (ax, ay, RZ + 1.05)], [(0, 1, 2, 3)], 'stone')
        mbs = {'walls': W, 'glass': mbs['glass']}
    return [('E', mbs)]


if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for lvl in (0, 1, 2):
        tag = ['near', 'far', 'box'][lvl]
        obs = E2.to_objects(make(lvl), tag)
        t = time.time()
        out = E2.bake(obs, rays=10 if lvl else 14)
        print('BAKED', tag, round(time.time() - t, 1), 's', 'tris', sum(len(v) for v in out.values()) // 3)
        write(out, os.path.join(OUT, 'building05' + ['', '_far', '_box'][lvl] + '.irb'))
        for ob in obs:
            bpy.data.objects.remove(ob)
    print('DONE', round(time.time() - T0, 1))
