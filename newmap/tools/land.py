"""Land / water mask from the reference picture (picture 2)."""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from bay import apply_land

# overlays painted on the reference picture: title, compass, legend, scale bar
OVERLAYS = [(0, 0, 330, 150), (1590, 15, 1650, 110), (10, 725, 210, 925), (1330, 870, 1650, 925)]

def land_mask(path='source/reference.webp'):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.int16)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    water = (b - r > 6) & (g - r > 4)
    land = ~water
    for x0, y0, x1, y1 in OVERLAYS:
        land[y0:y1, x0:x1] = False
    land = ndi.binary_opening(land, iterations=2)
    land = ndi.binary_closing(land, iterations=3)
    land = ndi.binary_fill_holes(land)  # lakes inside are filled; river drawn separately later
    lab, n = ndi.label(land)
    sizes = ndi.sum(land, lab, range(1, n + 1))
    keep = np.zeros(n + 1, bool); keep[1:] = sizes > 1500   # main island + islet, drop specks/boats
    return apply_land(keep[lab])   # the water under the bay bridge (bay.py)

if __name__ == '__main__':
    m = land_mask()
    Image.fromarray((m * 255).astype(np.uint8)).save('tools/debug/land.png')
    lab, n = ndi.label(m); print('pieces', n, ndi.sum(m, lab, range(1, n + 1)))
