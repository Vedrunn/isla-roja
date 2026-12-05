# Materials for Building 05 "La Celeste": cream lime stucco walls, celeste (pale blue)
# trim, white carvings, oxblood pier pedestals, brown persianas. Weathering stays soft
# and mottled (the user dislikes dark streaks), with older paint and a little brick
# where the plaster has fallen.
import materials02 as M2
from materials import wood

WALL = (0.80, 0.63, 0.33)
BLUE = (0.25, 0.55, 0.7)
WHITE = (0.84, 0.88, 0.87)
RED = (0.24, 0.035, 0.03)


def library():
    L = M2.library()
    L['wall'] = M2.stucco('E_wall', WALL, under=(0.8, 0.72, 0.6), peel=0.35, brick=0.4, mottle=0.45,
                          streak=0.1, grime=0.6, dirt=0.6, seed=8.0)
    L['stone'] = M2.stucco('E_blue', BLUE, under=(0.82, 0.8, 0.72), peel=0.35, brick=0.0, mottle=0.35,
                           streak=0.08, grime=0.75, seed=8.4)
    L['orn'] = M2.stucco('E_orn', WHITE, peel=0.0, brick=0.0, streak=0.06, grime=0.95, bump=0.15, mottle=0.3, seed=8.6)
    L['red'] = M2.stucco('E_red', RED, under=(0.62, 0.56, 0.5), peel=0.5, brick=0.3, dirt=0.9, mottle=0.5,
                         streak=0.0, grime=0.6, rough=0.8, seed=8.8)
    L['reveal'] = M2.stucco('E_reveal', tuple(c * 0.9 for c in WALL), peel=0.2, brick=0.0, streak=0.0, seed=8.9)
    L['wood'] = wood('E_wood', (0.2, 0.085, 0.035), rough=0.6, grain=0.35)
    L['door'] = wood('E_door', (0.11, 0.05, 0.022), rough=0.5, grain=0.45)
    L['tank'] = M2.stucco('E_tank', (0.55, 0.54, 0.5), peel=0.0, brick=0.0, streak=0.15, mottle=0.5, seed=9.5)
    return L
