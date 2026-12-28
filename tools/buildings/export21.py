# Export the beach hotels of Playa del Este (buildings 21-23, building21.py): three detail levels each as 'IRB1' binaries, the same format
# and baked ambient occlusion as the city's other hero buildings (export_game.py). They use La Fila's stucco texture: no maps of their own.
# usage: blender -b --factory-startup --python-exit-code 1 --python export21.py -- <out dir>      (env ONLY=building22 for one)
#
# Vertex alpha on the stucco (material 0): 1 = the wall field (painted in the copy's colour), 0 = trim.
# Curtains (material 5) and the neon names (material 4): how brightly they show after dark.
import bpy, sys, os, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import building21
import export02 as E2
from export_game import write

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.makedirs(OUT, exist_ok=True)
E2.GRIME = (0.36, 0.33, 0.29)

wall, trim = (0.80, 0.77, 0.68), (0.84, 0.83, 0.78)
paint = lambda r, g, b: (1, (r, g, b), 1.0)
TABLE = {
    'wall': (0, wall, 1.0), 'base': (0, (0.55, 0.5, 0.42), 0.0), 'trim': (0, trim, 0.0), 'under': (0, (0.62, 0.6, 0.54), 0.0),
    'stone': (0, (0.58, 0.42, 0.24), 0.0), 'screen_far': (0, (0.5, 0.48, 0.42), 0.0), 'coping': (0, (0.78, 0.72, 0.62), 0.0),
    'paving': (0, (0.40, 0.35, 0.28), 0.0), 'walk': (0, (0.42, 0.17, 0.11), 0.0), 'terrace': (0, (0.52, 0.34, 0.22), 0.0),
    'roof': (0, (0.34, 0.30, 0.26), 0.0),
    'turq': paint(0.045, 0.36, 0.38), 'coral': paint(0.60, 0.17, 0.11), 'butter': paint(0.72, 0.50, 0.12),
    'frame': paint(0.62, 0.62, 0.58), 'door': paint(0.10, 0.045, 0.02), 'wood': paint(0.20, 0.10, 0.045),
    'tank': paint(0.36, 0.36, 0.34), 'pot': paint(0.42, 0.14, 0.07), 'soil': paint(0.07, 0.045, 0.03),
    'leaf': paint(0.045, 0.15, 0.03), 'leaf2': paint(0.09, 0.22, 0.05), 'flower': paint(0.55, 0.04, 0.09),
    'towel_w': paint(0.78, 0.76, 0.70), 'towel_r': paint(0.55, 0.05, 0.04), 'towel_b': paint(0.04, 0.17, 0.42),
    'towel_y': paint(0.75, 0.50, 0.08), 'flag_b': paint(0.01, 0.06, 0.28), 'flag_w': paint(0.8, 0.8, 0.77), 'flag_r': paint(0.55, 0.02, 0.02),
    'tile_w': paint(0.70, 0.68, 0.60), 'tile_s': paint(0.55, 0.45, 0.30), 'tile_b': paint(0.03, 0.14, 0.40), 'tile_t': paint(0.05, 0.38, 0.40),
    'tile_y': paint(0.78, 0.48, 0.05), 'tile_g': paint(0.06, 0.22, 0.08), 'tile_k': paint(0.18, 0.09, 0.05),
    'iron': (2, (0.03, 0.032, 0.036), 1.0), 'rail': (2, (0.50, 0.52, 0.50), 1.0), 'brass': (2, (0.55, 0.36, 0.1), 1.0), 'pole': (2, (0.42, 0.42, 0.4), 1.0),
    'glass': (3, (0.025, 0.05, 0.065), 1.0), 'water': (3, (0.02, 0.30, 0.36), 1.0),
    'neon_r': (4, (0.42, 0.025, 0.02), 0.9), 'neon_b': (4, (0.02, 0.12, 0.42), 0.9), 'neon_w': (4, (0.80, 0.78, 0.68), 0.45),
    'curt': (5, (0.36, 0.33, 0.27), 0.0), 'curt_lit': (5, (0.46, 0.40, 0.30), 0.8),
}
E2.SHARED.update(TABLE)

if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    T0 = time.time()
    ids = [os.environ['ONLY']] if os.environ.get('ONLY') else list(building21.HOTELS)
    for name in ids:
        for lvl in (0, 1, 2):
            obs = E2.to_objects([('X', building21.build(name, lvl))], f'{name}_{lvl}')
            out = E2.bake(obs, rays=10 if lvl else 14, dist=1.6)
            print('BAKED', name, lvl, 'tris', sum(len(v) for v in out.values()) // 3)
            write(out, os.path.join(OUT, name + ['', '_far', '_box'][lvl] + '.irb'))
            for ob in obs:
                me = ob.data
                bpy.data.objects.remove(ob)
                bpy.data.meshes.remove(me)
    print('DONE', round(time.time() - T0, 1))
