"""The surfaces of the cabins, by number: what tex.py paints, kit.py lays on and src/interiors.js draws. (tile: how many metres one repeat covers)"""
LAYERS = [  # name, tile (m), metal
    ('paint', 0.50, 0), ('chrome', 0.25, 1), ('vinyl', 0.16, 0), ('pad', 0.12, 0), ('cloth', 0.10, 0), ('stripe', 0.12, 0), ('carpet', 0.16, 0),
    ('rubber', 0.08, 0), ('liner', 0.16, 0), ('wood', 0.45, 0), ('turned', 0.12, 1), ('brushed', 0.20, 1), ('canvas', 0.12, 0), ('mesh', 0.05, 0),
    ('seam', 0.056, 0), ('pleat', 0.06, 0), ('plastic', 0.30, 0)]
INDEX = {n: i for i, (n, _, _) in enumerate(LAYERS)}
TILE = {n: t for n, t, _ in LAYERS}
DIAL = 31    # not a layer: the picture sheet of the instruments (dials.html)
