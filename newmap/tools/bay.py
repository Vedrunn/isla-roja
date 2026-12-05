"""The harbour bay under the Puente de la Bahía: the head of the bay reaches up under the bridge again. The picture's water there
was lost in the land mask, so the bridge stood on dry ground, and the traced road along its line doubled the game's own deck.

Everything is in pixels of the pictures (1672 x 941), like the rest of the bake. land.py applies apply_land(); run this file
after roads.py to write data/roads.json (the traced roads, kept in data/roads.traced.json, without the one under the bridge).
"""
import json, math, os
import numpy as np
from PIL import Image, ImageDraw

W, H = 1672, 941

BRIDGE = [(1085.0, 318.05), (1258.25, 330.52)]   # the Puente de la Bahía's ends (src/nmworld.js BRIDGE)
# the water under it, joined to the bay below
INLET = [(1103, 352), (1103, 332), (1108, 316), (1118, 307), (1140, 303), (1165, 305), (1190, 309), (1203, 316),
         (1211, 328), (1212, 345), (1205, 354)]


def poly_mask(pts):
    img = Image.new('L', (W, H), 0); ImageDraw.Draw(img).polygon([tuple(p) for p in pts], fill=255)
    return np.asarray(img) > 0

def apply_land(land):
    """The land mask with the inlet under the bridge cut out."""
    return land & ~poly_mask(INLET)

def bridge_roads(roads):
    """The traced roads without the one along the bridge's line (the game lays the bridge's own deck there)."""
    near = lambda p, q: math.hypot(p[0] - q[0], p[1] - q[1]) < 4
    ends = lambda r: {k for k, e in enumerate(BRIDGE) if near(r['pts'][0], e) or near(r['pts'][-1], e)}
    return [r for r in roads if not ({0, 1} <= ends(r) and len(r['pts']) > 3)]


if __name__ == '__main__':
    src = 'data/roads.traced.json'
    if not os.path.exists(src): raise SystemExit('bay.py: run roads.py first (it writes data/roads.traced.json)')
    data = json.load(open(src))
    data['roads'] = bridge_roads(data['roads'])
    json.dump(data, open('data/roads.json', 'w'), separators=(',', ':'))
    print('roads', len(data['roads']))
