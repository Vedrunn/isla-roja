# The houses' own maps (tileable, 1K, with normal maps), made by script:
#   casa_stucco  lime render: sand grain, trowel and brush marks, hairline cracks, rain runs, flakes down to an older coat   (6 m)
#   casa_floor   Cuban cement tiles (mosaico hidraulico), 20 cm, a four-petal pattern, worn and here and there cracked       (1.6 m)
#   casa_tile    fired clay: blotches from the kiln, grit, pits, pale lichen                                                 (2 m)
#   casa_rock    coral limestone for the stone wall: pitted, veined, shell flecks                                            (2 m)
#   casa_paint   old paint on joinery: brush lines, crazing, flakes down to grey wood                                        (2 m)
#   casa_ashlar  dressed blocks of coral limestone in running courses: the cathedral's walls and its atrium's flags          (2 m)
# Each is detail to be tinted by the vertex colour (the game divides by the map's mean); the floor keeps its own colours.
# usage: python3 textures_houses.py [<out dir>]   (bpy module), or blender -b --python textures_houses.py -- <out dir>
import bpy, sys, os
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = argv[0] if argv else os.path.join(HERE, '..', '..', 'assets', 'buildings')
S = 1024
rng = np.random.default_rng(1970)


def noise(sx, sy=None):
    """Tileable gaussian-filtered noise, zero mean and unit deviation; sx, sy the blur in pixels across and up."""
    sy = sx if sy is None else sy
    fx = np.fft.rfftfreq(S)[None, :]
    fy = np.fft.fftfreq(S)[:, None]
    g = np.exp(-2 * (np.pi ** 2) * ((fx * sx) ** 2 + (fy * sy) ** 2))
    a = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((S, S))) * g, s=(S, S))
    return (a - a.mean()) / a.std()


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def save(name, rgb, hgt, bump):
    rgb = np.clip(rgb, 0, 1)
    img = bpy.data.images.new(name + '_diff', S, S, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.concatenate([rgb, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    img.file_format = 'JPEG'
    img.save(filepath=os.path.join(OUT, name + '_diff.jpg'), quality=87)
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    nrm = np.stack([-gx * bump, -gy * bump, np.ones_like(hgt)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    nim = bpy.data.images.new(name + '_nor', S, S, alpha=False, is_data=True)
    nim.colorspace_settings.name = 'Non-Color'
    nim.pixels.foreach_set(np.concatenate([nrm * 0.5 + 0.5, np.ones((S, S, 1))], -1).astype(np.float32).ravel())
    nim.file_format = 'JPEG'
    nim.save(filepath=os.path.join(OUT, name + '_nor.jpg'), quality=85)
    mean = float((srgb_to_lin(rgb) @ np.array([0.2126, 0.7152, 0.0722])).mean())
    print('MEAN', name, round(mean, 4))


def grey(det):
    return np.stack([det, det, det], -1) / float(np.percentile(det, 99.6))


def stucco():
    grain, grit = noise(0.9), noise(2.4)
    trowel = noise(34, 9) * 0.6 + noise(8, 30) * 0.4
    mott = noise(80) * 0.6 + noise(22) * 0.4
    runs = step(0.6, 2.2, noise(2.5, 120)) * step(-0.4, 0.8, noise(60))
    cf = noise(11)
    crack = np.clip((0.05 - np.abs(cf)) / 0.05, 0, 1) * step(0.5, 1.4, noise(70))
    pn = noise(34) + 0.45 * noise(8) + 0.22 * noise(2)
    peel = step(1.75, 1.85, pn)
    rim = peel * (1 - step(1.85, 2.0, pn))
    pits = step(2.4, 3.0, noise(1.5))
    det = 1 + 0.045 * grain + 0.035 * grit + 0.05 * trowel + 0.075 * mott - 0.13 * runs - 0.5 * crack - 0.3 * pits
    rgb = grey(det)
    rgb = rgb * (1 - peel[..., None]) + rgb * np.array([1.0, 0.92, 0.8]) * 0.86 * peel[..., None]
    rgb *= (1 - 0.22 * rim)[..., None]
    hgt = 0.55 * grain + 0.4 * grit + 0.55 * trowel - 2.2 * peel - 1.6 * crack - 1.2 * pits
    save('casa_stucco', rgb, hgt, 0.75)


def floor():
    n = 8                                  # tiles across the 1.6 m
    px = S / n
    yy, xx = np.mgrid[0:S, 0:S]
    u, v = (xx % px) / px, (yy % px) / px
    ix, iy = (xx // px).astype(int), (yy // px).astype(int)
    cu, cv = np.abs(u - 0.5) * 2, np.abs(v - 0.5) * 2          # 0 at the middle, 1 at the edge
    r = np.sqrt((u - 0.5) ** 2 + (v - 0.5) ** 2)
    ground = np.array([0.80, 0.72, 0.56])
    red = np.array([0.55, 0.22, 0.15])
    green = np.array([0.22, 0.34, 0.27])
    ochre = np.array([0.74, 0.52, 0.22])
    rgb = np.ones((S, S, 3)) * ground
    corner = np.sqrt((1 - cu) ** 2 + (1 - cv) ** 2)             # quarter circles at the corners join into rounds over four tiles
    rgb[corner < 0.62] = green
    rgb[corner < 0.48] = ground
    rgb[corner < 0.34] = ochre
    petal = (np.abs(cu - cv) < 0.34 * (1 - np.maximum(cu, cv))) | ((np.minimum(cu, cv) < 0.3 * (1 - np.maximum(cu, cv) ** 2)) & (np.maximum(cu, cv) < 0.72))
    rgb[petal] = red
    rgb[r < 0.12] = ochre
    rgb[r < 0.055] = green
    joint = (np.minimum(u, 1 - u) < 0.008) | (np.minimum(v, 1 - v) < 0.008)
    tone = rng.uniform(0.86, 1.08, (n, n))[iy, ix]
    wear = step(0.3, 1.8, noise(40)) * 0.7 + step(1.4, 2.4, noise(6)) * 0.5
    wear = np.clip(wear, 0, 1)
    rgb = rgb * (1 - 0.45 * wear[..., None]) + np.array([0.66, 0.62, 0.55]) * 0.45 * wear[..., None]
    rgb *= (tone * (1 + 0.04 * noise(1.2) + 0.05 * noise(9)))[..., None]
    cf = noise(16)
    crack = np.clip((0.035 - np.abs(cf)) / 0.035, 0, 1) * step(1.0, 1.8, noise(90))
    rgb *= (1 - 0.55 * crack)[..., None]
    rgb[joint] = np.array([0.36, 0.33, 0.29])
    hgt = -2.0 * joint - 1.4 * crack + 0.12 * noise(1.3) - 0.3 * wear
    save('casa_floor', rgb, hgt, 0.8)


def clay():
    blot = noise(60) * 0.6 + noise(18) * 0.4
    grit, pits = noise(1.3), step(2.0, 2.8, noise(2.2))
    fire = step(0.9, 2.0, noise(36, 80))
    lich = step(1.55, 2.1, noise(14) + 0.5 * noise(3))
    det = 1 + 0.13 * blot + 0.07 * grit - 0.35 * pits - 0.22 * fire
    rgb = grey(det)
    warm = noise(70)[..., None]
    rgb = rgb * (1 + warm * np.array([0.04, -0.01, -0.035]))
    rgb = rgb * (1 - 0.75 * lich[..., None]) + np.array([0.82, 0.95, 0.82]) * 0.75 * lich[..., None]
    save('casa_tile', rgb, 0.5 * blot + 0.6 * grit - 1.8 * pits + 0.5 * lich, 0.8)


def rock():
    blot = noise(46) * 0.6 + noise(12) * 0.4
    grit = noise(1.4)
    holes = step(1.25, 1.9, noise(4) + 0.35 * noise(1.6))
    vein = np.clip((0.07 - np.abs(noise(20))) / 0.07, 0, 1)
    fleck = step(2.2, 2.8, noise(2.6))
    det = 1 + 0.14 * blot + 0.07 * grit - 0.42 * holes - 0.12 * vein + 0.25 * fleck
    rgb = grey(det) * (1 + noise(60)[..., None] * np.array([0.035, 0.0, -0.035]))
    save('casa_rock', rgb, 1.2 * blot + 0.6 * grit - 2.6 * holes - 0.6 * vein + 0.8 * fleck, 0.9)


def paint():
    brush = noise(1.3, 46) * 0.6 + noise(4, 90) * 0.4
    mott = noise(50)
    fine = noise(0.9)
    craze = np.clip((0.09 - np.abs(noise(5, 13))) / 0.09, 0, 1) * step(0.2, 1.2, noise(45))
    pn = noise(9, 40) + 0.4 * noise(2.5, 8)
    flake = step(1.55, 1.65, pn)
    det = 1 + 0.07 * brush + 0.08 * mott + 0.03 * fine - 0.25 * craze
    rgb = grey(det)
    wood = (0.78 + 0.16 * noise(1.5, 60))[..., None] * np.array([1.0, 0.9, 0.76])
    rgb = rgb * (1 - flake[..., None]) + wood * flake[..., None]
    save('casa_paint', rgb, 0.45 * brush + 0.2 * fine - 1.5 * flake - 0.9 * craze, 0.85)


def ashlar():
    """Six courses of blocks in 2 m, each course its own widths and shift, recessed lime joints, the coral pitted."""
    courses = 6
    yy, xx = np.mgrid[0:S, 0:S]
    wob_x, wob_y = noise(9) * 1.6, noise(9) * 1.6                 # (the arrises are not ruled)
    y = (yy + wob_y) % S
    x = (xx + wob_x) % S
    ch = S / courses
    row = (y // ch).astype(int) % courses
    tone = np.ones((S, S))
    warm = np.zeros((S, S))
    edge = np.full((S, S), 1e9)                                    # pixels to the nearest joint
    for r in range(courses):
        n = int(rng.integers(3, 5))
        w = rng.uniform(0.75, 1.25, n)
        cuts = np.concatenate([[0], np.cumsum(w / w.sum() * S)])
        shift = rng.uniform(0, S)
        m = row == r
        u = (x[m] + shift) % S
        k = np.clip(np.searchsorted(cuts, u, side='right') - 1, 0, n - 1)
        tone[m] = rng.uniform(0.82, 1.14, n)[k]
        warm[m] = rng.uniform(-1, 1, n)[k]
        v = y[m] - r * ch
        edge[m] = np.minimum(np.minimum(u - cuts[k], cuts[k + 1] - u), np.minimum(v, ch - v))
    joint = 1 - step(1.5, 4.5, edge)
    face = step(2.0, 16.0, edge)                                   # (the arris worn round)
    pits = step(1.35, 2.1, noise(3.2) + 0.4 * noise(1.4))
    grain = noise(1.2)
    blot = noise(40) * 0.6 + noise(11) * 0.4
    det = tone * (1 + 0.07 * blot + 0.05 * grain - 0.3 * pits) * (1 - 0.3 * joint) * (0.9 + 0.1 * face)
    rgb = grey(det) * (1 + warm[..., None] * np.array([0.035, 0.0, -0.05]))
    hgt = 2.2 * face + 0.25 * blot + 0.25 * grain - 1.4 * pits
    save('casa_ashlar', rgb, hgt, 0.9)


if __name__ == '__main__':
    stucco(); floor(); clay(); rock(); paint(); ashlar()
