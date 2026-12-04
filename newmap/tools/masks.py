"""Read the road drawing (picture 1): black strokes = main roads, grey strokes = side roads,
white = city blocks. Everything else in the picture is the old map showing through and is ignored."""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ERASE = [            # things painted on the picture that are not roads
    (760, 418, 835, 442),   # the "CENTRO" label
    (0, 700, 215, 941),     # legend
    (0, 0, 330, 150),       # title
    (1320, 860, 1672, 941), # scale bar
]

DISK = lambda r: (np.add.outer(np.arange(-r, r + 1) ** 2, np.arange(-r, r + 1) ** 2) <= r * r)

def drop_small(m, min_px):
    lab, n = ndi.label(m, structure=np.ones((3, 3)))
    if n == 0: return m
    sizes = ndi.sum(m, lab, range(1, n + 1))
    keep = np.zeros(n + 1, bool); keep[1:] = sizes >= min_px
    return keep[lab]

def road_masks(path='source/roads.webp'):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.int16)
    lum = a.mean(-1); sat = a.max(-1) - a.min(-1)
    white = (lum > 228) & (sat < 24)
    near_white = ndi.binary_dilation(white, DISK(6))

    black = (lum < 40) & (sat < 20) & ndi.binary_dilation(white, DISK(22))
    for x0, y0, x1, y1 in ERASE: black[y0:y1, x0:x1] = False
    black = ndi.binary_opening(black, DISK(2))           # strokes are ~8 px: thin dark fringes go
    black = ndi.binary_closing(black, DISK(2))
    black = drop_small(black, 250)

    grey = (lum > 98) & (lum < 175) & (sat < 15) & near_white
    grey &= ~ndi.binary_dilation(black, DISK(3))         # anti-aliased edges of the black strokes
    for x0, y0, x1, y1 in ERASE: grey[y0:y1, x0:x1] = False
    grey = ndi.binary_closing(grey, DISK(2))
    grey = drop_small(grey, 60)
    return a, white, black, grey

if __name__ == '__main__':
    a, white, black, grey = road_masks()
    out = (a * 0.35).astype(np.uint8)
    out[white] = (255, 255, 255); out[grey] = (0, 160, 255); out[black] = (255, 0, 0)
    Image.fromarray(out).save('tools/debug/masks.png')
    print('black', black.sum(), 'grey', grey.sum())
