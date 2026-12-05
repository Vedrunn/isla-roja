# Export Building 04 "El Malecon" for Isla Roja: three detail levels as 'IRB1' binaries (same format as Buildings 01/02,
# see export_game.py); in game it uses La Fila's 'stucco' texture set. ruin_textures() made the old weathered 'ruin' set
# (RUIN=1 to make it again): in game it read as burned, black-spotted walls.
# usage: blender -b --factory-startup --python-exit-code 1 --python export04.py -- <out dir>
#
# Vertex alpha on the stucco (material 0): 1 = plain wall field (painted in the copy's wall colour), 0 = trim,
# 0.5 = banded ground-floor wall (rustication grooves every 0.46 m). Interior / stained glass: the room's night brightness.
import bpy, sys, os, math, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import geo, ornament, parts, building04, materials04
import export02 as E2
from export02 import _blur, _norm
from export_game import write

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()

E2.SHARED.update({
    'brick': (0, (0.42, 0.2, 0.13), 0.0), 'planks': (1, (0.33, 0.3, 0.26), 1.0), 'paint_b': (1, (0.3, 0.52, 0.62), 1.0),
    'glass2': (3, (0.06, 0.06, 0.055), 1.0), 'bark': (1, (0.12, 0.1, 0.08), 1.0), 'grass': (1, (0.16, 0.2, 0.06), 1.0),
    'flag_r': (1, (0.62, 0.05, 0.04), 1.0), 'flag_y': (1, (0.85, 0.62, 0.08), 1.0), 'flag_b': (1, (0.05, 0.18, 0.55), 1.0),
    'flag_g': (1, (0.1, 0.42, 0.15), 1.0), 'flag_w': (1, (0.85, 0.85, 0.82), 1.0), 'flag_p': (1, (0.8, 0.35, 0.5), 1.0),
    'flag_o': (1, (0.85, 0.32, 0.06), 1.0),
})


# the game's paint: as fresh and light as La Fila's (materials02.HOUSES), not the ruined photo colours of materials04 (the Blender
# renders keep those). A cream ochre, B pale grey, C warm off-white.
GAME_HOUSES = {
    'A': dict(wall=(0.8, 0.68, 0.48), trim=(0.88, 0.82, 0.7), base=(0.76, 0.67, 0.52)),
    'B': dict(wall=(0.62, 0.64, 0.64), trim=(0.85, 0.85, 0.83), base=(0.64, 0.65, 0.66)),
    'C': dict(wall=(0.8, 0.77, 0.7), trim=(0.7, 0.69, 0.66), base=(0.7, 0.69, 0.66)),
}


def house_table(h):
    p = dict(materials04.HOUSES[h], **GAME_HOUSES[h])
    return {'wall': (0, p['wall'], 1.0), 'reveal': (0, tuple(c * 0.9 for c in p['wall']), 1.0), 'side': (0, p['wall'], 1.0),
            'rust': (0, p['base'], 0.5), 'stone': (0, p['trim'], 0.0), 'orn': (0, p['trim'], 0.0),
            'wood': (1, p['wood'], 1.0), 'paint_g': (1, p['wood'], 1.0), 'door': (1, p['door'], 1.0)}


E2.house_table = house_table


def make(level):
    far, box = level > 0, level == 2
    geo.Q['lathe'] = 0.45 if far else 0.55
    geo.Q['arch'] = 0.45 if far else 0.7
    ornament.Q['res'] = 2.7
    ornament.Q['skip'] = far
    parts.LOD['game'] = True
    parts.LOD['far'] = far
    houses, extra = building04.build()
    groups = []
    for h, mbs, top in houses:
        x0, x1 = [(a, b) for k, a, b in building04.ROW if k == h][0]
        W = mbs['walls']
        D = building04.DEPTH
        # foundation skirt so the row can stand on sloping ground
        for (ax, ay), (bx, by), m in (((x1, 0), (x0, 0), 'rust'), ((x0, 0), (x0, D), 'wall'), ((x0, D), (x1, D), 'wall'), ((x1, D), (x1, 0), 'wall')):
            W.add([(ax, ay, -6.0), (bx, by, -6.0), (bx, by, 0.0), (ax, ay, 0.0)], [(0, 1, 2, 3)], m)
        if box:
            rz = top - 1.0
            W.add([(x0, 0, rz), (x1, 0, rz), (x1, D, rz), (x0, D, rz)], [(0, 1, 2, 3)], 'roof')
            mbs = {'walls': W, 'glass': mbs['glass']}
        groups.append((h, mbs))
    if not box:
        groups.append(('X', {'iron': extra}))
    return groups


def ruin_textures(S=1024):
    """Tileable 1K detail map of old Havana render: mottling, peeled paint, black crust running down in streaks (v = height),
    damp blotches, and its normal map. Repeats every 6 m on the walls."""
    rng = np.random.default_rng(9)
    N = lambda: rng.standard_normal((S, S))
    mott = _norm(_blur(N(), 70)) * 0.6 + _norm(_blur(N(), 22)) * 0.4
    fine = _norm(_blur(N(), 1.2))
    speck = _norm(_blur(N(), 3.0))
    peeln = _norm(_blur(N(), 26)) + 0.35 * _norm(_blur(N(), 6))
    peel = np.clip((peeln - 2.05) / 0.25, 0, 1)            # few, soft-edged patches: sharp ones read as dark squiggles in the game
    deep = np.clip((peeln - 2.6) / 0.25, 0, 1)
    # image row 0 is the bottom (Blender pixels): soft streaks stretched along v, gathered in a few broad bands; kept faint, since the
    # map repeats every 6 m and bold streaks read as a pattern on the long plain walls
    streak = np.clip(_norm(_blur(N(), 14.0, 160)) - 0.6, 0, None)
    band = np.clip(_norm(_blur(N(), 140, 260)) + 0.1, 0, None)
    crust = np.clip(streak * band * 0.04, 0, 0.05)        # only a trace: stripes read as a repeating pattern
    damp = np.clip((_norm(_blur(N(), 55)) + 0.3 * _norm(_blur(N(), 12)) - 1.0) / 0.9, 0, 1) * 0.16
    det = 1.0 + 0.1 * mott + 0.04 * fine + 0.035 * speck
    rgb = np.stack([det, det, det], -1)
    old = np.array([0.88, 0.84, 0.76])
    rgb = rgb * (1 - peel[..., None]) + (rgb * old) * peel[..., None]
    rgb = rgb * (1 - deep[..., None] * 0.15)
    rim = np.clip(peel * (1 - peel) * 4, 0, 1)
    rgb *= (1 - 0.09 * rim[..., None])
    dark = np.clip(crust + damp, 0, 0.2)
    rgb = rgb * (1 - dark[..., None]) + (rgb * np.array([0.17, 0.17, 0.15])) * dark[..., None]
    rgb = rgb * (1 - 0.25 * damp[..., None] * np.array([0.1, 0.0, 0.2]))      # a green cast in the damp
    rgb = np.clip(rgb / float(np.percentile(rgb, 99.8)), 0, 1)
    mean = float(rgb.mean())
    img = bpy.data.images.new('ruin_diff', S, S, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.concatenate([rgb, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    img.file_format = 'JPEG'
    img.save(filepath=os.path.join(OUT, 'ruin_diff.jpg'), quality=86)
    hgt = 0.35 * fine + 0.25 * speck - 0.45 * peel - 0.2 * deep + 0.15 * crust
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    nrm = np.stack([-gx * 0.6, -gy * 0.6, np.ones_like(hgt)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    nim = bpy.data.images.new('ruin_nor', S, S, alpha=False, is_data=True)
    nim.colorspace_settings.name = 'Non-Color'
    nim.pixels.foreach_set(np.concatenate([nrm * 0.5 + 0.5, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    nim.file_format = 'JPEG'
    nim.save(filepath=os.path.join(OUT, 'ruin_nor.jpg'), quality=85)
    return mean


if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    if os.environ.get('RUIN'):
        print('TEXMEAN', round(ruin_textures(), 4))
    for lvl in ((0, 1, 2) if not os.environ.get('TEXONLY') else ()):
        tag = ['near', 'far', 'box'][lvl]
        obs = E2.to_objects(make(lvl), tag)
        t = time.time()
        out = E2.bake(obs, rays=10 if lvl else 14)
        print('BAKED', tag, round(time.time() - t, 1), 's', 'tris', sum(len(v) for v in out.values()) // 3)
        write(out, os.path.join(OUT, 'building04' + ['', '_far', '_box'][lvl] + '.irb'))
        for ob in obs:
            bpy.data.objects.remove(ob)
    print('DONE', round(time.time() - T0, 1))
