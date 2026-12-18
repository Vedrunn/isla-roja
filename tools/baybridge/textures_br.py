# Textures for the Puente de la Bahía (Isla Roja): the 1930s concrete arch bridge of the user's references.
#   cast  - pale cast-stone concrete, 4 m tile: faint form lifts every metre, soft mottling, bug holes, pale efflorescence,
#           a few grey patch repairs; weathering kept soft and mottled (the user dislikes dark run-off streaks).
#   plain - the same concrete with no lift lines (2 m tile): arch ribs, mouldings, lamp bases, balustrade.
#   block - big dressed blocks for the piers, pylons and abutments, 4 m tile: courses 0.55-0.9 m, blocks 1.1-2.6 m.
# Each a colour map (sRGB detail around a neutral mean; the material tint is multiplied on) and a GL normal map.
# usage: blender -b --factory-startup --python textures_br.py -- <out dir> [size]
import bpy, sys, os, math
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'tex')
SIZE = int(argv[1]) if len(argv) > 1 else 2048
os.makedirs(OUT, exist_ok=True)


def blur(a, s):
    ny, nx = a.shape
    fy = np.fft.fftfreq(ny)[:, None]; fx = np.fft.fftfreq(nx)[None, :]
    return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (math.pi ** 2) * ((fx * s) ** 2 + (fy * s) ** 2))))


def norm(a):
    a = a - a.mean()
    return a / (a.std() + 1e-9)


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


SHADES = [((1.0, 0.98, 0.93), 0.35), ((1.03, 1.0, 0.92), 0.25), ((0.95, 0.95, 0.93), 0.2), ((1.05, 0.98, 0.86), 0.12), ((0.9, 0.89, 0.86), 0.08)]


def make(S, T, kind, seed):
    rng = np.random.default_rng(seed)
    ppm = S / T
    N = lambda: rng.standard_normal((S, S))
    z = (np.arange(S)[:, None] + 0.5) / ppm * np.ones((1, S))
    x = (np.arange(S)[None, :] + 0.5) / ppm * np.ones((S, 1))
    wob = norm(blur(N(), 0.02 * ppm)) * 0.003 + norm(blur(N(), 0.006 * ppm)) * 0.001
    d = np.full((S, S), 9.0); bid = np.zeros((S, S), int); nb = 1
    if kind == 'block':
        hs = []
        while sum(hs) < T:
            hs.append(rng.uniform(0.55, 0.9))
        hs = np.array(hs) * (T / sum(hs))
        zc = np.concatenate([[0], np.cumsum(hs)])
        ci = np.clip(np.searchsorted(zc, z[:, 0], side='right') - 1, 0, len(hs) - 1)
        nb = 0
        for c in range(len(hs)):
            rows = np.where(ci == c)[0]
            o = rng.uniform(0, T)
            ls = []
            while sum(ls) < T:
                ls.append(rng.uniform(1.1, 2.6))
            if T - sum(ls[:-1]) < 0.9:
                ls = ls[:-1]
            ls[-1] = T - sum(ls[:-1])
            xs = np.concatenate([[0], np.cumsum(ls)])
            u = (x[rows] - o) % T
            k = np.clip(np.searchsorted(xs, u, side='right') - 1, 0, len(ls) - 1)
            lx = u - xs[k]
            w = np.array(ls)[k]
            lz = z[rows] - zc[c]
            d[rows] = np.minimum(np.minimum(lx, w - lx), np.minimum(lz, hs[c] - lz))
            bid[rows] = nb + k
            nb += len(ls)
    dp = d + wob
    jw = 0.005
    joint = 1 - sstep(jw - 0.0015, jw + 0.0015, dp) if kind == 'block' else np.zeros((S, S))
    edge = sstep(jw, jw + 0.025, dp) if kind == 'block' else np.ones((S, S))
    cum = np.cumsum([w for _, w in SHADES]); cum /= cum[-1]
    shade = np.array([SHADES[i][0] for i in np.searchsorted(cum, rng.random(nb))]) * rng.uniform(0.94, 1.04, (nb, 1))
    if kind == 'block':
        col = shade[bid]
    else:
        col = np.ones((S, S, 3)) * np.array([1.0, 0.98, 0.93])
    big = norm(blur(N(), 0.7 * ppm))
    mott = norm(blur(N(), 0.12 * ppm)) * 0.6 + norm(blur(N(), 0.03 * ppm)) * 0.4
    grain = norm(blur(N(), 0.7)); speck = norm(blur(N(), 1.5))
    agg = sstep(1.6, 2.4, norm(blur(N(), 0.0022 * ppm)))                  # exposed aggregate grains
    # bug holes: small round voids in the cast surface
    bug = sstep(2.5, 2.9, norm(blur(N(), 0.0025 * ppm)) + 0.3 * norm(blur(N(), 0.06 * ppm)))
    # form lifts (cast): a faint line every pour, a slight colour step between lifts
    lift = np.zeros((S, S)); lstep = np.zeros((S, S))
    if kind == 'cast':
        H = T / 4.0
        zz = (z + 0.004 * norm(blur(N(), 0.05 * ppm))) % H
        dd = np.minimum(zz, H - zz)
        lift = 1 - sstep(0.0, 0.006, dd)
        li = np.floor(z / H).astype(int) % 4
        lstep = rng.uniform(-1, 1, 4)[li]
        # board marks: the faintest grain of the timber forms
        bw = 0.15
        bx = (x + 0.01 * norm(blur(N(), 0.08 * ppm))) % bw
        board = 1 - sstep(0.0, 0.003, np.minimum(bx, bw - bx))
        bgr = norm(blur(N(), 0.003 * ppm)[:, :] + 0)
    else:
        board = np.zeros((S, S)); bgr = np.zeros((S, S))
    # pale efflorescence / lime bloom: soft patches, round, never runs
    eff = 0.5 * sstep(1.4, 2.6, norm(blur(N(), 0.14 * ppm)) + 0.35 * norm(blur(N(), 0.03 * ppm)))
    # patch repairs: grey cement, a little cooler and smoother
    rep = sstep(1.9, 2.1, norm(blur(N(), 0.2 * ppm)) + 0.2 * norm(blur(N(), 0.02 * ppm)))
    # spalls on blocks' arrises
    chip = np.zeros((S, S))
    if kind == 'block':
        near = 1 - sstep(jw + 0.015, jw + 0.05, dp)
        chip = near * (1 - joint) * sstep(1.0, 1.35, norm(blur(N(), 0.01 * ppm)) + 0.3 * norm(blur(N(), 0.003 * ppm)))
    # hairline crazing
    cn = norm(blur(N(), 0.05 * ppm)) + 0.1 * norm(blur(N(), 0.004 * ppm))
    craze = (1 - sstep(0.0, 0.035, np.abs(cn))) * sstep(0.3, 1.0, norm(blur(N(), 0.15 * ppm)))
    # soft grey-green lichen dabs and a cool mottled grime (blotches only)
    lich = sstep(2.6, 3.0, norm(blur(N(), 0.008 * ppm)) + 0.5 * norm(blur(N(), 0.2 * ppm)))
    grime = sstep(0.3, 1.8, norm(blur(N(), 0.25 * ppm)) + 0.5 * norm(blur(N(), 0.05 * ppm)))
    lum = (1.0 + 0.05 * big + 0.06 * mott + 0.03 * grain + 0.025 * speck - 0.05 * agg - 0.35 * bug + 0.03 * lstep
           - 0.06 * lift - 0.015 * board + 0.008 * bgr)
    lum *= 1 - 0.18 * (1 - edge)
    lum *= 1 - 0.35 * craze
    rgb = col * lum[..., None]
    rgb *= (1 + 0.02 * mott[..., None] * np.array([0.8, 0.2, -0.6]))
    rgb *= (1 - 0.16 * grime[..., None] * np.array([1.0, 1.0, 0.96]))
    rgb = rgb * (1 - eff[..., None]) + np.array([1.1, 1.09, 1.05]) * eff[..., None]
    rgb = rgb * (1 - rep[..., None]) + np.array([0.86, 0.87, 0.86]) * (0.97 + 0.03 * grain[..., None]) * rep[..., None]
    rgb = rgb * (1 - chip[..., None]) + rgb * 1.06 * chip[..., None]
    lc = np.array([0.8, 0.84, 0.74])
    rgb = rgb * (1 - 0.6 * lich[..., None]) + lc * 0.6 * lich[..., None]
    jcol = np.array([0.82, 0.8, 0.75]) * (0.6 + 0.4 * sstep(0.0, jw * 0.8, jw - np.abs(dp)))[..., None]
    rgb = rgb * (1 - joint[..., None]) + jcol * joint[..., None]
    hgt = (0.003 * np.sqrt(edge) - 0.004 * joint - 0.0025 * bug - 0.0006 * agg - 0.0012 * lift - 0.0003 * board + 0.00012 * bgr
           - 0.003 * chip - 0.0012 * craze + 0.0004 * rep + 0.0002 * grain + 0.00015 * speck + 0.0003 * mott + 0.0002 * lich)
    return rgb, hgt, ppm


def save(rgb, hgt, ppm, name, S, out_size, strength=1.0):
    k = int(round(S / out_size))
    if k > 1:
        rgb = rgb.reshape(out_size, k, out_size, k, 3).mean((1, 3))
        hgt = hgt.reshape(out_size, k, out_size, k).mean((1, 3))
        ppm = ppm / k
    rgb = np.clip(rgb / float(np.percentile(rgb, 99.7)), 0, 1)
    srgb = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.power(rgb, 1 / 2.4) - 0.055)
    n = out_size
    img = bpy.data.images.new(name + '_diff', n, n, alpha=False)
    img.pixels.foreach_set(np.concatenate([srgb, np.ones((n, n, 1))], -1).astype(np.float32).ravel())
    img.file_format = 'JPEG'
    img.save(filepath=os.path.join(OUT, f'{name}_diff.jpg'), quality=90)
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5 * ppm
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5 * ppm
    nrm = np.stack([-gx * strength, -gy * strength, np.ones_like(hgt)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    nim = bpy.data.images.new(name + '_nor', n, n, alpha=False, is_data=True)
    nim.pixels.foreach_set(np.concatenate([nrm * 0.5 + 0.5, np.ones((n, n, 1))], -1).astype(np.float32).ravel())
    nim.file_format = 'JPEG'
    nim.save(filepath=os.path.join(OUT, f'{name}_nor.jpg'), quality=90)
    return float(rgb.mean())


if __name__ == '__main__':
    import time
    t = time.time()
    for name, T, seed in (('cast', 4.0, 31), ('plain', 2.0, 37), ('block', 4.0, 41)):
        rgb, hgt, ppm = make(2048, T, name, seed)
        m = save(rgb, hgt, ppm, name, 2048, SIZE, strength=1.2)
        print('TEX', name, SIZE, 'mean', round(m, 4), round(time.time() - t, 1), 's')
