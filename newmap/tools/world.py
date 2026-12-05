"""What every bake tool must agree on: the size of the world, the roads' widths, how high the land stands.

The game reads the same numbers: SCALE in src/nmdata.js is M_PER_PX, ROAD_WIDTH in src/nmroads.js is twice ROAD_HALF_M, SIDEWALK
in src/nmroads.js is SIDEWALK_M. Change them together.
"""

SHRINK = 1.0                                 # the world's size against the island first traced (3.55 km across): kept full size
M_PER_PX = 3550 / 1640 * SHRINK              # metres per pixel of the pictures: the island spans ~1640 px, 3.55 km
ROAD_HALF_M = {'main': 9.5, 'side': 6.5}     # 19 m and 13 m: two lanes each (they were 22 m and 15 m)
SIDEWALK_M = 3.0                             # the pavement each side (kerb and setts), level with the road
ELEV = 0.55                                  # the hills stand this much of their first height: lower, and gentler (it was too hilly)
