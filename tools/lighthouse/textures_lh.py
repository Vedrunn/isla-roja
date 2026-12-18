# The lighthouse's painted iron plates, generated (tiling, 4 m a tile): three maps for the game (assets/lighthouse/):
#   plate_diff.jpg  the paint's detail in grey (multiplied by the vertex colour: black, white, red, grey): brush drag, mottling, a little
#                   chalking, sun-faded patches, all soft (no streaks: the user dislikes black run-off on walls)
#   plate_nor.jpg   orange-peel paint, overpainted chip edges, shallow dents, flaking at the chips (OpenGL normal map)
#   plate_mask.jpg  R rust (soft blooms round rivet-like spots, short faint tea-stain runs below them), G chipped paint showing the red-oxide
#                   primer, B grime (low and soft); the game mixes these over any paint colour (src/lighthouse.js)
# usage: blender -b --factory-startup --python-exit-code 1 --python textures_lh.py -- [out dir] [size]
import bpy, sys, os, math
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'lighthouse')
S = int(argv[1]) if len(argv) > 1 else 2048
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(1844)


def noise(cells, octaves=5, gain=0.5, sx=1.0, sy=1.0):
    """Tiling value noise (rows = v, bottom-up; cols = u) in [0, 1], `cells` lattice cells over the tile at the first octave."""
    out = np.zeros((S, S), np.float32); amp, tot = 1.0, 0.0
    for o in range(octaves):
        cx, cy = max(1, int(cells * sx * 2 ** o)), max(1, int(cells * sy * 2 ** o))
        g = rng.random((cy, cx)).astype(np.float32)
        u = np.arange(S) * cx / S; v = np.arange(S) * cy / S
        i0 = np.floor(u).astype(int); j0 = np.floor(v).astype(int); tu = u - i0; tv = v - j0
        tu = tu * tu * (3 - 2 * tu); tv = tv * tv * (3 - 2 * tv)
        i1 = (i0 + 1) % cx; j1 = (j0 + 1) % cy
        a = g[j0][:, i0]; b = g[j0][:, i1]; c = g[j1][:, i0]; d = g[j1][:, i1]
        TU, TV = tu[None, :], tv[:, None]
        out += amp * ((a * (1 - TU) + b * TU) * (1 - TV) + (c * (1 - TU) + d * TU) * TV); tot += amp; amp *= gain
    return out / tot


def blur(a, r):
    """Box blur, wrapping (a few passes ~ gaussian)."""
    for _ in range(3):
        c = np.cumsum(np.concatenate([a[:, -r:], a, a[:, :r]], 1), 1)
        a = (c[:, 2 * r:] - np.concatenate([np.zeros((a.shape[0], 1), a.dtype), c[:, :-2 * r - 1]], 1))[:, :S] / (2 * r + 1)
        c = np.cumsum(np.concatenate([a[-r:], a, a[:r]], 0), 0)
        a = (c[2 * r:] - np.concatenate([np.zeros((1, a.shape[1]), a.dtype), c[:-2 * r - 1]], 0))[:S] / (2 * r + 1)
    return a


sm = lambda e0, e1, x: np.clip((x - e0) / (e1 - e0), 0, 1) ** 2 * (3 - 2 * np.clip((x - e0) / (e1 - e0), 0, 1))
px = S / 4.0   # pixels per metre

# ---- paint: horizontal brush drag, broad mottling, faded patches
drag = noise(6, 4, 0.55, sx=0.25, sy=6.0)
mott = noise(3, 5, 0.55)
fade = sm(0.55, 0.8, noise(2, 4, 0.5))
diff = 0.86 + 0.05 * (drag - 0.5) + 0.07 * (mott - 0.5) + 0.05 * fade

# ---- chips: small sharp flakes, clustered where a low noise is high (edges of plates get more)
clus = noise(5, 3, 0.5)
CHIP_T = float(os.environ.get('CHIP_T', '0.86'))
fine = noise(40, 3, 0.45)
fine2 = noise(90, 2, 0.5)
chip = sm(0.0, 0.03, fine * 0.5 + fine2 * 0.35 + clus * 0.5 - CHIP_T)
chip *= sm(0.55, 0.75, clus)
print('chip cover', float((chip > 0.5).mean()))

# ---- rust: soft blooms round a scatter of spots, a short faint run under each, plus rust in the bigger chips
bloom = np.zeros((S, S), np.float32)
for _ in range(45):
    x, y = rng.integers(0, S), rng.integers(0, S)
    r = int(rng.uniform(0.02, 0.07) * px)
    yy, xx = np.ogrid[-r * 3:r * 3 + 1, -r * 3:r * 3 + 1]
    spot = np.exp(-(xx * xx + yy * yy) / (2.0 * r * r)).astype(np.float32) * rng.uniform(0.5, 1.0)
    ys = (np.arange(-r * 3, r * 3 + 1) + y) % S; xs = (np.arange(-r * 3, r * 3 + 1) + x) % S
    bloom[np.ix_(ys, xs)] = np.maximum(bloom[np.ix_(ys, xs)], spot)
    # the run: down (rows decrease = v down), narrow, fading, 0.2-0.6 m, faint
    L = int(rng.uniform(0.2, 0.6) * px); w = max(2, r // 2)
    for k in range(L):
        t = k / L
        yy2 = (y - r - k) % S
        xs2 = (np.arange(-w, w + 1) + x + int(3 * math.sin(k * 0.05))) % S
        bloom[yy2, xs2] = np.maximum(bloom[yy2, xs2], 0.35 * (1 - t) ** 1.5 * np.exp(-(np.arange(-w, w + 1) ** 2) / (0.6 * w * w)))
bloom = blur(bloom, 2)
rust = np.clip(bloom * (0.6 + 0.6 * noise(30, 3, 0.5)) + chip * 0.5 * sm(0.6, 0.9, clus), 0, 1)

# ---- grime: low, soft
grime = sm(0.45, 0.85, noise(2, 5, 0.55)) * 0.55

# ---- height for the normal map: orange peel, chip pits with a raised paint lip, shallow dents
peel = noise(160, 2, 0.5)
dent = blur(sm(0.62, 0.8, noise(4, 3, 0.5)), 12)
h = 0.25 * peel - 0.9 * chip + 0.35 * (blur(chip, 3) - chip) - 0.6 * dent - 0.25 * blur(rust, 3)
gy, gx = np.gradient(h)
k = 6.0
nx, ny, nz = -gx * k, -gy * k, np.ones_like(h)
l = np.sqrt(nx * nx + ny * ny + nz * nz)
nor = np.stack([nx / l * 0.5 + 0.5, ny / l * 0.5 + 0.5, nz / l * 0.5 + 0.5], -1)

# where the paint is chipped the diffuse goes a little darker, and a light chalking on the faded patches
diff = np.clip(diff - 0.1 * chip, 0, 1)
print('diff mean', float(diff.mean()))


def save(name, rgb, data):
    im = bpy.data.images.new(name, S, S, alpha=False, float_buffer=False)
    if data:
        im.colorspace_settings.name = 'Non-Color'
    a = np.ones((S, S, 4), np.float32); a[..., :3] = rgb
    im.pixels.foreach_set(a.ravel())
    im.filepath_raw = os.path.join(OUT, name)
    im.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = 88
    im.save()
    print('WROTE', im.filepath_raw)


# the diffuse is stored as sRGB: write linear detail through the sRGB curve by hand (the image is byte, sRGB tagged)
srgb = lambda x: np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(np.clip(x, 0, 1), 1 / 2.4) - 0.055)
save('plate_diff.jpg', np.repeat(srgb(diff)[..., None], 3, -1), False)
save('plate_nor.jpg', nor, True)
save('plate_mask.jpg', np.stack([rust, chip, grime], -1), True)
print('MEAN', round(float(diff.mean()), 4), 'rust cover', float((rust > 0.3).mean()))
