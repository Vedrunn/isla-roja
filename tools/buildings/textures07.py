# The plaster of Building 07 "Calle de Colores": a tileable 1K painted-render map and its normal map, made by script (numpy, in Blender).
# Weathered Havana paint: brush mottle, the paint gone in flakes with the older coat and the coarse render under it, hairline cracks,
# rain runs down the wall (v is height), chipped speckle. Stored as detail around 1 (the game multiplies the vertex colour by it and
# divides by TEXMEAN, so the walls keep the colours they were painted).
# usage: blender -b --factory-startup --python-exit-code 1 --python textures07.py -- <out dir>
import bpy, sys, os, math
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from export02 import _blur, _norm

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
S = 1024


def make():
    rng = np.random.default_rng(7)
    N = lambda: rng.standard_normal((S, S))
    brush = _norm(_blur(N(), 60, 14)) * 0.5 + _norm(_blur(N(), 18, 5)) * 0.5            # roller / brush strokes
    mott = _norm(_blur(N(), 90)) * 0.6 + _norm(_blur(N(), 24)) * 0.4
    fine = _norm(_blur(N(), 1.1))
    speck = _norm(_blur(N(), 2.6))
    chip = np.clip(_norm(_blur(N(), 1.6)) - 2.3, 0, 1) * 1.5                             # tiny chips
    pn = _norm(_blur(N(), 30)) + 0.5 * _norm(_blur(N(), 7)) + 0.2 * _norm(_blur(N(), 2.2))
    peel = np.clip((pn - 1.55) / 0.12, 0, 1)                                             # paint gone: the older coat
    deep = np.clip((pn - 2.25) / 0.12, 0, 1)                                             # down to the brick / coarse render
    rim = np.clip(peel * (1 - peel) * 4, 0, 1)
    streak = np.clip(_norm(_blur(N(), 2.2, 110)) - 0.5, 0, None) * 0.6                   # rain runs
    stain = np.clip(_norm(_blur(N(), 6, 80)) - 1.0, 0, None) * 0.5                       # broader damp streaks
    cf = _norm(_blur(N(), 9))
    zone = np.clip(_norm(_blur(N(), 60)) - 0.3, 0, 1)
    crack = np.clip((0.06 - np.abs(cf)) / 0.06, 0, 1) * zone * 1.4                     # hairline cracks: the zero contours of a noise
    crack = np.clip(crack, 0, 1)
    det = 1.0 + 0.05 * brush + 0.06 * mott + 0.03 * fine + 0.035 * speck - 0.1 * streak - 0.12 * stain - 0.25 * chip
    rgb = np.stack([det, det, det], -1)
    old = np.array([0.9, 0.86, 0.8])        # the older coat
    brick = np.array([0.82, 0.64, 0.56])      # brick / red lime render
    rgb = rgb * (1 - peel[..., None]) + rgb * old * peel[..., None]
    rgb = rgb * (1 - deep[..., None]) + rgb * brick * deep[..., None]
    rgb *= (1 - 0.1 * rim[..., None])
    rgb *= (1 - 0.55 * crack[..., None])
    rgb = np.clip(rgb / float(np.percentile(rgb, 99.7)), 0, 1)
    mean = float(rgb.mean())
    img = bpy.data.images.new('calle_diff', S, S, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.concatenate([rgb, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    img.file_format = 'JPEG'
    img.save(filepath=os.path.join(OUT, 'calle_diff.jpg'), quality=88)
    hgt = 0.4 * fine + 0.3 * speck + 0.15 * brush - 1.6 * peel - 1.0 * deep + 0.5 * rim - 1.2 * crack - 0.8 * chip
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    nrm = np.stack([-gx * 0.7, -gy * 0.7, np.ones_like(hgt)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    nim = bpy.data.images.new('calle_nor', S, S, alpha=False, is_data=True)
    nim.colorspace_settings.name = 'Non-Color'
    nim.pixels.foreach_set(np.concatenate([nrm * 0.5 + 0.5, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    nim.file_format = 'JPEG'
    nim.save(filepath=os.path.join(OUT, 'calle_nor.jpg'), quality=86)
    return mean, rgb


def make_wood():
    """Painted joinery: planks with their seams, long grain, knots, the paint worn and chipped to bare wood at the edges and where hands
    and weather get at it. Grey detail around 1 (the game tints it with the door's paint). Repeats every 2 m."""
    rng = np.random.default_rng(11)
    N = lambda: rng.standard_normal((S, S))
    grain = _norm(_blur(N(), 1.4, 70)) * 0.6 + _norm(_blur(N(), 3.5, 160)) * 0.4          # long grain (v is height)
    ring = np.sin((_norm(_blur(N(), 3, 120)) * 3.0 + np.arange(S)[None, :] / S * 14 * 2 * np.pi) * 1.0)   # growth-ring bands
    fine = _norm(_blur(N(), 1.0))
    pl = 14                                                              # planks across the tile (14.3 cm)
    xs = np.arange(S)[None, :] / S * pl
    seam = np.clip((0.06 - np.abs((xs % 1.0) - 0.0)) / 0.06, 0, 1)
    seam = np.maximum(seam, np.clip((0.06 - np.abs((xs % 1.0) - 1.0)) / 0.06, 0, 1)) * np.ones((S, 1))
    # knots: dark rings
    knots = np.zeros((S, S))
    yy, xx = np.mgrid[0:S, 0:S]
    for _ in range(14):
        cx, cy, r = rng.integers(0, S), rng.integers(0, S), rng.uniform(10, 26)
        d = np.sqrt(((xx - cx + S / 2) % S - S / 2) ** 2 / 0.6 + ((yy - cy + S / 2) % S - S / 2) ** 2 * 1.4)
        knots += np.exp(-(d / r) ** 2) * 0.5 + np.exp(-((d - r * 1.5) / 4) ** 2) * 0.25
    wear = np.clip(_norm(_blur(N(), 5, 25)) - 1.1, 0, 1)                  # paint worn through
    wear = np.clip(wear * 3, 0, 1)
    chip = np.clip(_norm(_blur(N(), 1.5)) - 2.0, 0, 1)
    det = 1.0 + 0.10 * grain + 0.05 * ring + 0.03 * fine - 0.45 * seam - 0.35 * np.clip(knots, 0, 1)
    rgb = np.stack([det, det, det], -1)
    bare = np.array([1.55, 1.25, 0.95])                                   # bare wood under the paint, warmer and lighter
    m = np.clip(wear + chip, 0, 1)[..., None]
    rgb = rgb * (1 - m) + rgb * bare * m * 0.8
    rgb = np.clip(rgb / float(np.percentile(rgb, 99.5)), 0, 1)
    mean = float(rgb.mean())
    img = bpy.data.images.new('door_diff', S, S, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.concatenate([rgb, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    img.file_format = 'JPEG'
    img.save(filepath=os.path.join(OUT, 'door_diff.jpg'), quality=88)
    hgt = 0.5 * grain + 0.25 * ring + 0.2 * fine - 2.0 * seam - 1.0 * knots - 0.6 * m[..., 0]
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    nrm = np.stack([-gx * 0.9, -gy * 0.9, np.ones_like(hgt)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    nim = bpy.data.images.new('door_nor', S, S, alpha=False, is_data=True)
    nim.colorspace_settings.name = 'Non-Color'
    nim.pixels.foreach_set(np.concatenate([nrm * 0.5 + 0.5, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    nim.file_format = 'JPEG'
    nim.save(filepath=os.path.join(OUT, 'door_nor.jpg'), quality=86)
    return mean


if __name__ == '__main__':
    mean, rgb = make()
    print('TEXMEAN', round(mean, 4))
    print('DOORMEAN', round(make_wood(), 4))
