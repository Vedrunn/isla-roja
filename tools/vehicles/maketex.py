"""Isla Roja: the surface textures of the three vehicles, made with numpy (tileable noise) and written to assets/vehicles/tex/ as JPEGs.

    blender -b --factory-startup --python tools/vehicles/maketex.py

camo.jpg      sRGB albedo: the tank's four-colour camouflage (green base, dark green, sand-brown, near black) with grain, wear and dust   (tile 5 m)
paint.jpg     data map (neutral = 0.8, the game and the renders multiply the base colour by value * 1.25): mottled, weathered olive paint with run streaks,
              chips and fine grain                                                                                                   (tile 2.5 m)
wood.jpg      data map: weathered board grain with knots and cracks, running along u                                                  (tile 1.2 m)
canvas.jpg    data map: woven canvas with slubs, creases and stains                                                                   (tile 0.6 m)
rubber.jpg    data map: tyre and track rubber, speckled, dusty in patches                                                             (tile 0.6 m)
metal.jpg     data map: scratched, brushed steel                                                                                      (tile 1.0 m)
The data maps are read as plain numbers (no colour decoding) by the game (src/vehmodels.js) and by the Blender previews (vkit.texture), which both
project them from the object's own coordinates (box mapping, no UVs).
"""
import bpy, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'assets', 'vehicles', 'tex'))
os.makedirs(OUT, exist_ok=True)


def fnoise(n, beta=2.0, seed=1, ax=(1.0, 1.0), kmin=1.0, kmax=None):
    """Tileable noise, 1/f^beta, normalised to zero mean and unit deviation.  ax = (rows, cols): a LARGE factor smooths the noise along that axis."""
    rng = np.random.default_rng(seed)
    F = np.fft.fft2(rng.standard_normal((n, n)))
    fr = np.fft.fftfreq(n)[:, None] * n
    fc = np.fft.fftfreq(n)[None, :] * n
    k = np.sqrt((fr * ax[0]) ** 2 + (fc * ax[1]) ** 2)
    k[0, 0] = 1.0
    amp = 1.0 / np.maximum(k, kmin) ** (beta / 2)
    if kmax:
        amp *= np.exp(-(k / kmax) ** 2)
    amp[0, 0] = 0.0
    f = np.real(np.fft.ifft2(F * amp))
    return (f - f.mean()) / f.std()


def smooth(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def save(name, rgb, srgb=False):
    """rgb: float array (n, n, 3) in 0..1."""
    n = rgb.shape[0]
    img = bpy.data.images.new(name, n, n, alpha=False, float_buffer=False)
    img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    px = np.ones((n, n, 4), dtype=np.float32)
    px[:, :, :3] = np.clip(rgb, 0, 1)
    px = px[::-1]                                    # Blender's rows run bottom to top
    img.pixels.foreach_set(px.ravel())
    path = os.path.join(OUT, name + '.jpg')
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 90
    sc.render.image_settings.color_management = 'OVERRIDE'
    sc.render.image_settings.view_settings.view_transform = 'Standard'
    img.save_render(path, scene=sc)
    print('wrote', path, os.path.getsize(path) // 1024, 'KB')


def hexrgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def tank_camo(n=1024):
    base, c2, c3, c4 = hexrgb('#58693a'), hexrgb('#2e3f25'), hexrgb('#6d5b39'), hexrgb('#1c231a')
    a = fnoise(n, 3.2, 11, kmax=9)
    b = fnoise(n, 3.2, 12, kmax=9)
    c = fnoise(n, 3.0, 13, kmax=14)
    col = np.tile(base, (n, n, 1))
    m2 = smooth(a, np.percentile(a, 58), np.percentile(a, 58) + 0.06)
    m3 = smooth(b, np.percentile(b, 87), np.percentile(b, 87) + 0.06)
    m4 = smooth(c, np.percentile(c, 94), np.percentile(c, 94) + 0.05)
    for m, cc in ((m2, c2), (m3, c3), (m4, c4)):
        col = col * (1 - m[..., None]) + cc * m[..., None]
    # a little tone drift inside the patches, fine grain, dust, wear that shows the lighter metal
    drift = fnoise(n, 2.4, 14, kmax=40)
    grain = fnoise(n, 0.6, 15)
    dust = smooth(fnoise(n, 2.8, 16, kmax=6), 0.4, 1.8)
    streak = fnoise(n, 2.2, 17, ax=(6.0, 0.12), kmax=60)
    col *= (1 + 0.07 * drift + 0.035 * grain)[..., None]
    col = col * (1 - 0.30 * dust[..., None]) + np.array([0.46, 0.43, 0.34]) * 0.30 * dust[..., None]
    col *= (1 - 0.10 * smooth(streak, 0.3, 2.0))[..., None]
    chips = smooth(fnoise(n, 0.2, 18), 2.5, 3.2)
    col = col * (1 - 0.8 * chips[..., None]) + np.array([0.33, 0.30, 0.25]) * 0.8 * chips[..., None]
    save('camo', col, srgb=True)


def paint_detail(n=512):
    mott = fnoise(n, 2.6, 21, kmax=24)
    streak = fnoise(n, 2.0, 22, ax=(5.0, 0.10), kmax=50)
    grain = fnoise(n, 0.5, 23)
    chips = smooth(fnoise(n, 0.15, 24), 2.6, 3.3)
    scuff = smooth(fnoise(n, 1.4, 25, kmax=70), 1.0, 2.4)
    v = 0.80 + 0.045 * mott + 0.02 * grain - 0.07 * smooth(streak, 0.2, 1.8) - 0.04 * scuff
    v = v + 0.17 * chips * smooth(mott, 0.0, 1.0)
    save('paint', np.dstack([v, v * 0.995, v * 0.985]))


def wood_detail(n=512):
    g = fnoise(n, 2.0, 31, ax=(1.0, 14.0), kmax=60)
    g2 = fnoise(n, 2.4, 32, ax=(1.0, 9.0), kmax=18)
    rows = np.arange(n)[:, None] / n
    rings = 0.5 + 0.5 * np.sin(2 * np.pi * (rows * 22 + 1.6 * g2))
    cracks = smooth(fnoise(n, 1.2, 33, ax=(1.0, 30.0)), 1.9, 2.6)
    v = 0.80 + 0.045 * (rings - 0.5) * 2 + 0.05 * g - 0.12 * cracks
    rng = np.random.default_rng(34)
    yy, xx = np.mgrid[0:n, 0:n] / n
    for _ in range(5):                                   # knots
        cx, cy = rng.random(), rng.random()
        dx = np.minimum(abs(xx - cx), 1 - abs(xx - cx))
        dy = np.minimum(abs(yy - cy), 1 - abs(yy - cy))
        v -= 0.16 * np.exp(-((dx / 0.035) ** 2 + (dy / 0.012) ** 2))
    save('wood', np.dstack([v, v * 0.99, v * 0.97]))


def canvas_detail(n=512):
    T = 48
    u = np.arange(n)[None, :] / n
    vv = np.arange(n)[:, None] / n
    warp = 0.5 + 0.5 * np.sin(2 * np.pi * T * u)
    weft = 0.5 + 0.5 * np.sin(2 * np.pi * T * vv)
    over = ((np.floor(T * u) + np.floor(T * vv)) % 2) == 0
    weave = np.where(over, warp, weft)
    slub = fnoise(n, 0.8, 41, ax=(1.0, 6.0)) * 0.5 + fnoise(n, 0.8, 42, ax=(6.0, 1.0)) * 0.5
    crease = 1 - np.abs(fnoise(n, 2.2, 43, kmax=14)) * 0.55
    stain = smooth(fnoise(n, 2.8, 44, kmax=7), 0.3, 1.9)
    v = 0.74 + 0.10 * (weave - 0.5) * 2 * 0.8 + 0.025 * slub + 0.10 * (crease - 0.7) - 0.09 * stain
    save('canvas', np.dstack([v, v * 0.985, v * 0.96]))


def rubber_detail(n=512):
    sp = fnoise(n, 0.4, 51)
    mid = fnoise(n, 1.8, 52, kmax=60)
    dust = smooth(fnoise(n, 2.6, 53, kmax=10), 0.2, 1.6)
    v = 0.76 + 0.05 * sp + 0.03 * mid
    r = v * (1 - dust * 0.0) + 0.22 * dust * 0.8
    save('rubber', np.dstack([r + 0.03 * dust, r + 0.01 * dust, r - 0.03 * dust]))


def metal_detail(n=512):
    br = fnoise(n, 1.4, 61, ax=(1.0, 12.0), kmax=120)
    sp = fnoise(n, 0.5, 62)
    sc = smooth(fnoise(n, 0.8, 63, ax=(1.0, 40.0)), 2.2, 3.0)
    wear = smooth(fnoise(n, 2.4, 64, kmax=18), 0.6, 2.0)
    v = 0.80 + 0.035 * br + 0.02 * sp + 0.10 * sc - 0.06 * wear
    save('metal', np.dstack([v, v, v * 1.005]))


if __name__ == '__main__':
    tank_camo()
    paint_detail()
    wood_detail()
    canvas_detail()
    rubber_detail()
    metal_detail()
