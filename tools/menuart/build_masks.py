"""The masks that bring the title key art to life (src/title/livingart.js).

The main menu shows the key art itself (keyart_source.webp, 1672 x 941, title included) and moves its parts in place: the sky and the
clouds, the sea, the smoke, the fog banks, the trees and leaves, the grass, the man, the helicopter. To know which pixel is which, this
writes two mask images at the picture's own size, made from the picture: hand-placed shapes (in the picture's pixels), sharpened by
the picture's own light and dark (a leaf is a dark shape against the sky, a fog bank is lighter than the ground under it), then softened.

  keyart_masks.png  R sky (clouds, sun; not the silhouettes)   G the man (1 on him, 0.8 on a halo round him)   B trees, leaves and grass (what the wind moves)   A helicopter
  keyart_fx.png     R smoke columns   G fog banks   B sea   A (free)

Run with Blender's Python (it has numpy and reads WebP):
  blender -b --factory-startup --python tools/menuart/build_masks.py
Writes assets/menu/keyart.webp (a copy of the picture), keyart_masks.png, keyart_fx.png, keyart_nosun.png (the sea and sky where the
sun was, for after sunset), keyart_nobeam.png (the picture without its searchlight, which the shader draws), keyart_notitle.png (without its title, which
the menu sets as live text); and keyart_masks_preview.png here, to check by eye.
"""
import os
import shutil
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
SRC = os.path.join(HERE, 'keyart_source.webp')
OUT = os.path.join(ROOT, 'assets', 'menu')


def load(path):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'Non-Color'          # the picture's own sRGB values, untouched
    w, h = im.size
    p = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(p)
    bpy.data.images.remove(im)
    return p.reshape(h, w, 4)[::-1, :, :3].copy()     # rows top-down


def save(arr, path):
    h, w = arr.shape[:2]
    if arr.shape[2] == 3:
        arr = np.concatenate([arr, np.ones((h, w, 1), np.float32)], 2)
    im = bpy.data.images.new('out', w, h, alpha=True)
    im.colorspace_settings.name = 'Non-Color'
    im.alpha_mode = 'STRAIGHT'
    im.pixels.foreach_set(np.ascontiguousarray(np.clip(arr[::-1], 0, 1), np.float32).ravel())
    im.filepath_raw = path
    im.file_format = 'PNG'
    im.save()
    bpy.data.images.remove(im)


# ---------------------------------------------------------------- tools
def box(a, r, axis):
    if r < 1:
        return a
    c = np.cumsum(a, axis=axis, dtype=np.float64)
    n = a.shape[axis]
    pad = [(0, 0)] * a.ndim
    pad[axis] = (r + 1, r)
    c = np.pad(c, pad, mode='edge')
    hi = [slice(None)] * a.ndim
    lo = [slice(None)] * a.ndim
    hi[axis] = slice(2 * r + 1, 2 * r + 1 + n)
    lo[axis] = slice(0, n)
    return ((c[tuple(hi)] - c[tuple(lo)]) / (2 * r + 1)).astype(np.float32)


def blur(a, r):
    r = max(1, int(round(r / 1.7)))
    for _ in range(3):
        a = box(box(a, r, 0), r, 1)
    return a


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def poly(pts, w, h):
    """Fill a polygon (picture pixels, x right, y down): 1 inside."""
    m = np.zeros((h, w), np.float32)
    P = np.array(pts, np.float64)
    x0, y0 = P[:, 0], P[:, 1]
    x1, y1 = np.roll(x0, -1), np.roll(y0, -1)
    xs = np.arange(w) + 0.5
    for y in range(max(0, int(P[:, 1].min())), min(h, int(P[:, 1].max()) + 1)):
        yc = y + 0.5
        cross = ((y0 <= yc) & (y1 > yc)) | ((y1 <= yc) & (y0 > yc))
        if not cross.any():
            continue
        xi = np.sort(x0[cross] + (yc - y0[cross]) * (x1[cross] - x0[cross]) / (y1[cross] - y0[cross]))
        for a, b in zip(xi[0::2], xi[1::2]):
            m[y, (xs >= a) & (xs < b)] = 1
    return m


def ellipse(cx, cy, rx, ry, w, h, angle=0.0):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) + 0.5
    dx, dy = xx - cx, yy - cy
    c, s = np.cos(angle), np.sin(angle)
    u, v = (dx * c + dy * s) / rx, (-dx * s + dy * c) / ry
    return smooth(1.0, 0.7, np.sqrt(u * u + v * v))


# ---------------------------------------------------------------- the picture and its parts
img = load(SRC)
H, W = img.shape[:2]
lum = img @ np.array([0.2126, 0.7152, 0.0722], np.float32)
lumb = blur(lum, 3)
dark = smooth(0.085, 0.04, lumb)            # the silhouettes: leaves, trunks, the man, the hill
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

# the man (from the top of his hair to the boots; the pistol and the hand that holds it)
MAN = [(1090, 132), (1112, 136), (1128, 150), (1136, 172), (1132, 200), (1124, 226), (1150, 236), (1176, 250), (1192, 268),
       (1204, 286), (1214, 310), (1216, 350), (1214, 384), (1204, 408), (1188, 418), (1184, 440), (1182, 500), (1192, 560),
       (1206, 640), (1216, 720), (1224, 800), (1232, 941), (958, 941), (962, 880), (972, 780), (984, 680), (996, 590),
       (1002, 530), (1000, 488), (994, 470), (988, 520), (984, 572), (970, 592), (952, 584), (944, 556), (948, 514), (956, 470),
       (958, 428), (962, 370), (972, 318), (984, 280), (1000, 256), (1030, 240), (1056, 232), (1056, 200), (1058, 168), (1070, 144)]
GUN = [(1206, 210), (1218, 196), (1232, 198), (1240, 236), (1240, 290), (1222, 300), (1200, 292), (1196, 260)]
man = np.maximum(poly(MAN, W, H), poly(GUN, W, H))
man = blur(man, 2.5)
# round him, a soft halo: when he breathes and looks round he must be able to move into the sky beside him, so what is moved is him
# and a few pixels of what is behind him (the shader: his own pixels where G > 0.8, the halo to move him where G > 0)
halo = blur(np.clip(blur(man, 26) * 4, 0, 1), 12)

# the helicopter: the body, the tail, the turning rotor
def heli_m(y, x):   # (the body, near the lamp: the searchlight is not taken out of it)
    return np.clip(1 - ((x - 335) / 70) ** 2 - ((y - 142) / 44) ** 2, 0, 1) ** 0.3
heli = np.maximum.reduce([ellipse(335, 142, 64, 40, W, H), ellipse(290, 128, 34, 16, W, H, -0.25), ellipse(340, 100, 128, 22, W, H, -0.05)])

# the sky: everything above the horizon and the hills that is not a silhouette (the clouds, the sun)
SKY = [(0, 0), (W, 0), (W, 372), (1460, 372), (1420, 356), (1372, 344), (1330, 350), (1262, 360), (1216, 372), (852, 372),
       (800, 366), (760, 362), (742, 372), (0, 372)]
sky = poly(SKY, W, H) * (1 - dark) * (1 - man) * (1 - heli)
sky = blur(sky, 2)

# what the wind moves: the trees on the left, the banana leaves on the right, the grass along the bottom
left = blur(poly([(0, 0), (320, 0), (320, 700), (0, 700)], W, H), 40)          # (soft edges: the sway fades out, never tears)
right = blur(poly([(1250, 0), (W, 0), (W, 720), (1250, 720)], W, H), 50)
grass = smooth(660, 740, yy)
fol = np.maximum.reduce([left * dark, right * dark, grass * smooth(0.11, 0.05, lumb)]) * (1 - man)
fol = blur(fol, 2)

# the title: its gold (where the light runs across it), and a margin round the lettering that nothing may pull out of shape
tbox = poly([(60, 615), (805, 615), (805, 880), (60, 880)], W, H)
r, g, b = img[..., 0], img[..., 1], img[..., 2]
gold = tbox * smooth(0.22, 0.4, r) * smooth(0.08, 0.22, r - b)
letters = np.clip(tbox * np.maximum(gold * 2, smooth(0.25, 0.45, lum)), 0, 1)
keep = np.clip(blur(np.clip(blur(letters, 6) * 6, 0, 1), 4), 0, 1)

# smoke columns over the city, fog banks along the slope, the sea
smoke = np.maximum.reduce([ellipse(816, 452, 30, 48, W, H, 0.15), ellipse(1388, 458, 64, 56, W, H, -0.2),
                           ellipse(1290, 520, 22, 20, W, H), ellipse(1450, 470, 26, 40, W, H)]) * (1 - man)
fog = np.maximum.reduce([ellipse(470, 560, 250, 120, W, H, 0.12), ellipse(1405, 655, 180, 70, W, H),
                         ellipse(880, 705, 120, 90, W, H), ellipse(640, 690, 200, 60, W, H)])
fog = fog * smooth(0.035, 0.09, lumb) * (1 - man) * (1 - keep)
sea = np.maximum(poly([(290, 373), (960, 373), (960, 468), (520, 470), (290, 440)], W, H),
                 poly([(1216, 373), (1462, 373), (1462, 404), (1216, 418)], W, H))
sea = blur(sea * (1 - man), 4)

# the picture without its sun (for when the sun has set): the disc and its road on the sea filled from the sea and sky beside them
SX0, SY0, SX1, SY1 = 650, 290, 830, 500
patch = img[SY0:SY1, SX0:SX1].copy()
py, px = np.mgrid[SY0:SY1, SX0:SX1].astype(np.float32)
src = img[SY0:SY1, SX0 - 85:SX1 - 85]
road = smooth(42, 30, np.abs(px - 738)) * smooth(364, 372, py) * smooth(498, 470, py)
disc = smooth(34, 22, np.hypot(px - 738, py - 355))
fill = np.maximum(road, disc)
# each row blends from the colour just left of the road to the colour just right of it (so the glow's gradient carries on), and takes
# its fine grain (ripples, cloud texture) from the sea and sky beside it
xl, xr = 738 - 46 - SX0, 738 + 46 - SX0
wl = np.clip((px - SX0 - xl) / (xr - xl), 0, 1)[..., None]
base = img[SY0:SY1, SX0 + xl][:, None, :] * (1 - wl) + img[SY0:SY1, SX0 + xr][:, None, :] * wl
detail = src - np.stack([blur(src[..., i], 6) for i in range(3)], 2)
patch = patch * (1 - fill[..., None]) + np.clip(base + detail, 0, 1) * fill[..., None]
nosun = np.concatenate([patch, fill[..., None]], 2)

# the picture without its searchlight (the shader draws one that sweeps): along each row, the beam's width filled from the colours
# just left and right of it, with the fine grain (clouds, ripples, city lights) of the picture beside it
BX0, BY0, BX1, BY1 = 300, 176, 660, 560
py, px = np.mgrid[BY0:BY1, BX0:BX1].astype(np.float32)
xc = 345 + (py - 172) * 0.52
hw = 16 + (py - 172) * 0.13
lo = np.clip(np.round(xc - hw - 4).astype(int), 0, W - 1)
hi = np.clip(np.round(xc + hw + 4).astype(int), 0, W - 1)
rows = (py.astype(int))
imgb = np.stack([blur(img[..., i], 3) for i in range(3)], 2)
wl = np.clip((px - lo) / np.maximum(hi - lo, 1), 0, 1)[..., None]
base = imgb[rows, lo] * (1 - wl) + imgb[rows, hi] * wl
det = img - imgb
sx = np.clip((px + 2.2 * hw + 10).astype(int), 0, W - 1)
detail = det[rows, sx]
bfill = smooth(hw + 4, hw - 4, np.abs(px - xc)) * smooth(178, 192, py) * smooth(548, 500, py) * (1 - heli_m(py, px))
beamless = np.clip(base + detail, 0, 1)
nobeam = np.concatenate([img[BY0:BY1, BX0:BX1] * (1 - bfill[..., None]) + beamless * bfill[..., None], bfill[..., None]], 2)

# the picture without its painted title (the menu draws the title itself, as live text): the lettering, its rules and its glow filled
# from the ground round it (push-pull: each hole filled from ever coarser averages of what is round it), with a grain like the picture's
def push_pull(col, w):
    h, wd = w.shape
    if min(h, wd) <= 2:
        tot = max(float(w.sum()), 1e-6)
        mean = col.reshape(-1, 3).sum(0) / tot
        return col + (1 - w[..., None]) * mean
    H2, W2 = (h + 1) // 2 * 2, (wd + 1) // 2 * 2
    cp = np.pad(col, ((0, H2 - h), (0, W2 - wd), (0, 0)), mode='edge')
    wp = np.pad(w, ((0, H2 - h), (0, W2 - wd)), mode='edge')
    cs = cp.reshape(H2 // 2, 2, W2 // 2, 2, 3).sum((1, 3))      # (pull: the known colour of each 2 x 2, normalised; its weight the sum,
    ws = wp.reshape(H2 // 2, 2, W2 // 2, 2).sum((1, 3))         #  at most 1)
    w2 = np.clip(ws, 0, 1)
    c2 = cs / np.maximum(ws, 1e-6)[..., None] * w2[..., None]
    f2 = push_pull(c2, w2)
    up = np.repeat(np.repeat(f2, 2, 0), 2, 1)[:h, :wd]
    up = np.stack([blur(up[..., i], 2) for i in range(3)], 2)
    return col + (1 - w[..., None]) * up
TX0, TY0, TX1, TY1 = 30, 590, 840, 905
rules = np.maximum(poly([(50, 794), (240, 794), (240, 811), (50, 811)], W, H), poly([(410, 794), (610, 794), (610, 811), (410, 811)], W, H))
specks = np.clip(blur(tbox * smooth(0.18, 0.3, lum), 2) * 30, 0, 1)   # (the small dot of HAVANA · 1970, any fleck of the lettering)
hole = np.clip(blur(np.clip(blur(np.maximum.reduce([letters, rules, specks]), 10) * 14, 0, 1), 6) * 1.3, 0, 1)[TY0:TY1, TX0:TX1]   # (wide: the letters' painted shadow goes too)
known = 1 - smooth(0.05, 0.6, hole)
region = img[TY0:TY1, TX0:TX1]
filled = push_pull(region * known[..., None], known)
rng = np.random.default_rng(7)
grain = blur(rng.standard_normal(hole.shape).astype(np.float32), 1) * 0.012 + (blur(rng.standard_normal(hole.shape).astype(np.float32), 9) * 0.25) * 0.05
filled = np.clip(filled + grain[..., None] * np.clip(filled * 6, 0.3, 1), 0, 1)
notitle = np.concatenate([region * (1 - hole[..., None]) + filled * hole[..., None], hole[..., None]], 2)

masks = np.stack([sky, np.clip(halo * 0.8 + man * 0.2, 0, 1), fol, heli], 2)
fx = np.stack([smoke, fog, sea, np.zeros_like(sea)], 2)   # (A: free; it held the painted title, now taken out of the picture)
os.makedirs(OUT, exist_ok=True)
save(masks, os.path.join(OUT, 'keyart_masks.png'))
save(fx, os.path.join(OUT, 'keyart_fx.png'))
save(nosun, os.path.join(OUT, 'keyart_nosun.png'))   # (picture pixels 650..830 x 290..500; alpha: where it differs)
save(nobeam, os.path.join(OUT, 'keyart_nobeam.png'))   # (picture pixels 300..660 x 176..560; alpha: where it differs)
save(notitle, os.path.join(OUT, 'keyart_notitle.png'))   # (picture pixels 30..840 x 590..905; alpha: where it differs)
shutil.copyfile(SRC, os.path.join(OUT, 'keyart.webp'))

# a preview to check by eye: each mask tinted over the darkened picture
pv = img * 0.35
for m, c in ((sky, (0.2, 0.5, 1.0)), (man, (1.0, 0.2, 0.2)), (fol, (0.2, 1.0, 0.3)), (heli, (1.0, 1.0, 0.2)),
             (smoke, (1.0, 0.5, 1.0)), (fog, (0.6, 1.0, 1.0)), (sea, (0.1, 0.2, 1.0)), (gold, (1.0, 0.8, 0.1))):
    pv = pv * (1 - m[..., None] * 0.5) + m[..., None] * np.array(c, np.float32) * 0.5
save(pv, os.path.join(HERE, 'keyart_masks_preview.png'))
print('[menuart] masks written', W, H)
