# Materials for Building 07 "Calle de Colores": bright painted lime stucco, one colour set per house (wall, dado, door surround,
# window surround, trim, accent), brown / black joinery. No scans needed (the shared materials are plain).
import bpy
import materials02 as M2
from materials import simple, wood, glass, stained

# linear colours
HOUSES = {
    'A': dict(wall=(0.80, 0.30, 0.34), dado=(0.50, 0.06, 0.08), frame=(0.50, 0.06, 0.08), wframe=(0.88, 0.82, 0.72),
              trim=(0.88, 0.80, 0.72), acc=(0.10, 0.45, 0.50), wood=(0.12, 0.07, 0.04), door=(0.10, 0.05, 0.025)),
    'B': dict(wall=(0.84, 0.80, 0.72), dado=(0.12, 0.48, 0.55), frame=(0.70, 0.22, 0.22), wframe=(0.12, 0.48, 0.55),
              trim=(0.90, 0.88, 0.84), acc=(0.12, 0.48, 0.55), wood=(0.10, 0.28, 0.30), door=(0.07, 0.20, 0.22)),
    'C': dict(wall=(0.06, 0.60, 0.55), dado=(0.10, 0.40, 0.80), frame=(0.62, 0.07, 0.07), wframe=(0.10, 0.42, 0.85),
              trim=(0.12, 0.45, 0.75), acc=(0.62, 0.07, 0.07), wood=(0.12, 0.05, 0.025), door=(0.10, 0.04, 0.02)),
    'D': dict(wall=(0.88, 0.70, 0.22), dado=(0.55, 0.62, 0.10), frame=(0.85, 0.62, 0.12), wframe=(0.85, 0.62, 0.12),
              trim=(0.90, 0.82, 0.55), acc=(0.06, 0.55, 0.55), wood=(0.10, 0.06, 0.03), door=(0.02, 0.02, 0.02)),
    'E': dict(wall=(0.10, 0.45, 0.75), dado=(0.85, 0.80, 0.68), frame=(0.72, 0.22, 0.20), wframe=(0.90, 0.87, 0.80),
              trim=(0.90, 0.88, 0.84), acc=(0.72, 0.22, 0.20), wood=(0.10, 0.06, 0.03), door=(0.09, 0.045, 0.02)),
}


def _paint(name, col, seed, peel=0.3, mottle=0.35):
    return M2.stucco(name, col, under=tuple(min(1.0, c * 0.45 + 0.4) for c in col), peel=peel, brick=0.0, dirt=0.8, streak=0.3,
                     mottle=mottle, grime=0.7, seed=seed)


def shared():
    L = {}
    L['wood2'] = wood('wood2', (0.09, 0.05, 0.025), rough=0.7)
    L['glass'] = glass('glass')
    L['iron'] = simple('iron', (0.025, 0.027, 0.03), rough=0.45, metal=0.6)
    L['interior'] = simple('interior', (0.06, 0.05, 0.04), rough=0.9, emit=(1.0, 0.85, 0.7), emit_str=0.012)
    L['curtain'] = simple('curtain', (0.62, 0.6, 0.55), rough=0.95)
    L['roof'] = simple('roof', (0.42, 0.40, 0.37), rough=0.95)
    L['floor'] = simple('floor', (0.62, 0.58, 0.52), rough=0.8)
    L['sign2'] = simple('sign2', (0.32, 0.05, 0.04), rough=0.6)
    L['meter'] = simple('meter', (0.45, 0.45, 0.43), rough=0.5)
    L['tank'] = M2.stucco('tank', (0.55, 0.54, 0.5), peel=0.0, brick=0.0, streak=0.15, mottle=0.5, seed=9.5)
    L['terracotta'] = simple('terracotta', (0.5, 0.22, 0.12), rough=0.8)
    L['leafg'] = simple('leafg', (0.06, 0.16, 0.04), rough=0.6)
    L['leafg2'] = simple('leafg2', (0.1, 0.2, 0.05), rough=0.55)
    L['insul'] = simple('insul', (0.8, 0.8, 0.75), rough=0.3)
    L['lampglass'] = simple('lampglass', (0.85, 0.84, 0.78), rough=0.25, emit=(1, 0.95, 0.8), emit_str=0.0)
    for k, c in (('cloth_w', (0.8, 0.8, 0.77)), ('cloth_r', (0.55, 0.06, 0.05)), ('cloth_b', (0.08, 0.2, 0.45)),
                 ('cloth_y', (0.75, 0.55, 0.12)), ('cloth_p', (0.7, 0.35, 0.45)), ('cloth_g', (0.25, 0.4, 0.3))):
        L[k] = simple(k, c, rough=0.95)
    for k, c in (('sg_red', (0.32, 0.03, 0.025)), ('sg_blue', (0.02, 0.07, 0.26)), ('sg_amber', (0.45, 0.24, 0.03)),
                 ('sg_green', (0.04, 0.2, 0.07)), ('sg_clear', (0.2, 0.23, 0.22))):
        L[k] = stained(k, c)
    return L


def library():
    """-> {house: {generic material name: Blender material}}"""
    sh = shared()
    out = {}
    for i, (h, p) in enumerate(HOUSES.items()):
        sd = 1.0 + i * 1.7
        L = dict(sh)
        L['wall'] = _paint(h + '_wall', p['wall'], sd, peel=0.55, mottle=0.4)
        L['reveal'] = _paint(h + '_reveal', tuple(c * 0.85 for c in p['wall']), sd + 0.2, peel=0.1)
        L['dado'] = _paint(h + '_dado', p['dado'], sd + 0.4, peel=0.3)
        L['frame'] = _paint(h + '_frame', p['frame'], sd + 0.6, peel=0.25)
        L['wframe'] = _paint(h + '_wframe', p['wframe'], sd + 0.7, peel=0.25)
        L['stone'] = _paint(h + '_trim', p['trim'], sd + 0.8, peel=0.2)
        L['orn'] = _paint(h + '_orn', p['trim'], sd + 0.9, peel=0.0)
        L['under'] = _paint(h + '_under', tuple(min(1.0, c * 0.45 + 0.42) for c in p['wall']), sd + 1.1, peel=0.0)
        L['brick'] = _paint(h + '_brick', (0.40, 0.17, 0.11), sd + 1.2, peel=0.0, mottle=0.7)
        L['stain'] = _paint(h + '_stain', tuple(c * 0.4 for c in p['wall']), sd + 1.3, peel=0.0)
        L['acc'] = _paint(h + '_acc', p['acc'], sd + 1.0, peel=0.1)
        L['wood'] = wood(h + '_wood', p['wood'], rough=0.6, grain=0.3)
        L['door'] = wood(h + '_door', p['door'], rough=0.5, grain=0.45)
        out[h] = L
    return out
