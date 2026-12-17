# Textures for Building 06 "Los Arcos" (the user's photo of a two-storey shop house in bare golden sandstone ashlar):
#   ashlar  - coursed walling, 4 m x 4 m, tileable: courses 0.3-0.52 m high, blocks 0.25-1.25 m long, each block its own shade
#             (honey, sand, grey, rust, pale lime-washed, brown), worn and chipped arrises, pits, faint tooling, spalled patches,
#             thin pale lime joints.
#   dressed - the same stone with no joints (2 m tile): for the cut stones modelled one by one (voussoirs, jambs, pilasters, cornice).
# Each as a colour map (sRGB, stored as detail around a neutral-warm mean; the model's tint is multiplied on) and a normal map (GL, +y up).
# usage: blender -b --factory-startup --python textures06.py -- <out dir> [size]
import bpy, sys, os, math
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'out06', 'tex')
SIZE = int(argv[1]) if len(argv) > 1 else 2048
os.makedirs(OUT, exist_ok=True)


def blur(a, s):
    ny, nx = a.shape
    fy = np.fft.fftfreq(ny)[:, None]; fx = np.fft.fftfreq(nx)[None, :]
    g = np.exp(-2 * (math.pi ** 2) * ((fx * s) ** 2 + (fy * s) ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))


def blur1(v, s):
    f = np.fft.fftfreq(len(v))
    return np.real(np.fft.ifft(np.fft.fft(v) * np.exp(-2 * (math.pi ** 2) * (f * s) ** 2)))


def norm(a):
    a = a - a.mean()
    return a / (a.std() + 1e-9)


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# relative block shades (linear): mostly honey and sand, some grey, rust, pale lime-washed and brown stones
SHADES = [((1.1, 0.95, 0.7), 0.3), ((1.02, 0.95, 0.8), 0.2), ((0.95, 0.94, 0.9), 0.12), ((1.14, 0.84, 0.55), 0.14),
          ((1.08, 1.04, 0.95), 0.08), ((0.86, 0.73, 0.55), 0.16)]


def make(S, T, joints, seed):
    """Returns (rgb [S,S,3] rows bottom->top, height [S,S]) for a T-metre tile."""
    rng = np.random.default_rng(seed)
    ppm = S / T
    N = lambda: rng.standard_normal((S, S))
    z = (np.arange(S)[:, None] + 0.5) / ppm * np.ones((1, S))
    x = (np.arange(S)[None, :] + 0.5) / ppm * np.ones((S, 1))
    # wavy, chipped arrises: the distance to the block's edge is pushed about by noise
    wob = norm(blur(N(), 0.02 * ppm)) * 0.003 + norm(blur(N(), 0.007 * ppm)) * 0.0012 + norm(blur(N(), 0.0025 * ppm)) * 0.0004
    if joints:
        hs = []
        while sum(hs) < T:
            hs.append(rng.uniform(0.3, 0.52))
        hs = np.array(hs) * (T / sum(hs))
        zc = np.concatenate([[0], np.cumsum(hs)])
        ci = np.clip(np.searchsorted(zc, z[:, 0], side='right') - 1, 0, len(hs) - 1)
        d = np.full((S, S), 9.0); bid = np.zeros((S, S), int); bx = np.zeros((S, S)); bwid = np.ones((S, S))
        nb = 0
        for c in range(len(hs)):
            rows = np.where(ci == c)[0]
            o = rng.uniform(0, T)
            ls = []
            while sum(ls) < T:
                ls.append(rng.uniform(0.22, 0.38) if rng.random() < 0.14 else rng.uniform(0.45, 1.25))
            if T - sum(ls[:-1]) < 0.3:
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
            bx[rows] = lx; bwid[rows] = w
            nb += len(ls)
    else:
        d = np.full((S, S), 9.0); bid = np.zeros((S, S), int); nb = 1
    dp = d + wob
    jw = 0.0068
    mortar = 1 - sstep(jw - 0.0015, jw + 0.0015, dp)
    edge = sstep(jw, jw + 0.03, dp)                       # 0 at the arris -> 1 on the face
    # per block: shade, brightness, pit density, tooling angle, spalling
    cum = np.cumsum([w for _, w in SHADES]); cum /= cum[-1]
    pick = np.searchsorted(cum, rng.random(nb))
    shade = np.array([SHADES[i][0] for i in pick]) * rng.uniform(0.8, 1.1, (nb, 1))
    pitk = rng.uniform(0.4, 1.6, nb)
    ang = rng.uniform(-0.35, 0.35, nb) + np.where(rng.random(nb) < 0.5, 0.0, math.pi / 2)
    tool = rng.uniform(0.0, 1.0, nb) * (rng.random(nb) < 0.55)
    spall = rng.uniform(-1.2, 0.4, nb)
    if joints:
        col = shade[bid]
    else:   # dressed stone: the shades drift slowly over the stone instead of block by block
        f1, f2 = norm(blur(N(), 0.5 * ppm)), norm(blur(N(), 0.25 * ppm))
        col = np.ones((S, S, 3)) * np.array([1.04, 0.96, 0.8])
        col *= 1 + 0.05 * f1[..., None] * np.array([0.6, 1.0, 1.6])
        col *= 1 + 0.04 * f2[..., None]
    mott = norm(blur(N(), 0.09 * ppm)) * 0.6 + norm(blur(N(), 0.025 * ppm)) * 0.4
    big = norm(blur(N(), 0.6 * ppm))
    grain = norm(blur(N(), 0.7))
    speck = norm(blur(N(), 1.6))
    # pits: small holes, denser on some stones
    pn = norm(blur(N(), 0.0016 * ppm))
    pit = sstep(2.1, 2.6, pn * (0.75 + 0.35 * pitk[bid]) + 0.25 * norm(blur(N(), 0.05 * ppm)))
    # tooling: fine parallel strokes, worn away on most of the stone
    a = ang[bid]
    tl = np.sin((x * np.cos(a) + z * np.sin(a)) * 2 * math.pi / 0.0065 + 3 * norm(blur(N(), 0.02 * ppm)))
    tool_m = tool[bid] * sstep(0.0, 1.2, norm(blur(N(), 0.08 * ppm)) + 0.4)
    # spalled patches: the face has flaked off, rougher, oranger, a few mm deeper
    sp = 0.6 * sstep(1.0, 1.7, norm(blur(N(), 0.07 * ppm)) + 0.4 * norm(blur(N(), 0.015 * ppm)) + spall[bid])
    # lime wash / lichen: soft pale patches; soft grime low on the stones (never streaks)
    lime = 0.55 * sstep(1.5, 2.6, norm(blur(N(), 0.12 * ppm)) + 0.3 * norm(blur(N(), 0.03 * ppm)))
    # ---- finer detail
    # bedding: the sandstone's layers, thin bands of slightly different colour and hardness, tilted a little in each block
    strat1 = norm(blur1(rng.standard_normal(S), 0.0035 * ppm))
    strat2 = norm(blur1(rng.standard_normal(S), 0.02 * ppm))
    tilt = rng.uniform(-0.06, 0.06, nb) * (rng.random(nb) < 0.7)
    shift = rng.integers(0, S, nb)
    lx = bx if joints else np.zeros((S, S))
    si = (np.round((z + lx * tilt[bid]) * ppm).astype(int) + shift[bid]) % S
    bed_k = rng.uniform(0.3, 1.0, nb)[bid]
    bed = (0.7 * strat1[si] + 0.6 * strat2[si]) * bed_k
    # alveolar weathering: clusters of small hollows the salt air has eaten out, on some stones
    alv = rng.uniform(-1.8, 0.3, nb)
    region = sstep(0.6, 1.4, norm(blur(N(), 0.09 * ppm)) + alv[bid])
    cells_n = norm(blur(N(), 0.0055 * ppm)) + 0.35 * norm(blur(N(), 0.002 * ppm))
    hole = region * sstep(0.7, 1.25, cells_n)
    rim = region * sstep(0.35, 0.7, cells_n) * (1 - sstep(0.7, 1.25, cells_n))
    # chipped arrises: bites out of the edges, fresher stone inside
    if joints:
        near = 1 - sstep(jw + 0.02, jw + 0.06, dp)
        chip = near * (1 - mortar) * sstep(0.95, 1.3, norm(blur(N(), 0.011 * ppm)) + 0.3 * norm(blur(N(), 0.003 * ppm)))
    else:
        chip = np.zeros((S, S))
    # hairline cracks across some stones (where a ridged noise crosses zero)
    crk_b = (rng.random(nb) < 0.35).astype(float)
    cn = norm(blur(N(), 0.045 * ppm)) + 0.12 * norm(blur(N(), 0.004 * ppm))
    crack = crk_b[bid] * (1 - sstep(0.0, 0.045, np.abs(cn))) * sstep(-0.4, 0.4, norm(blur(N(), 0.12 * ppm)))
    crack *= edge
    # mineral grains: dark specks and glints of quartz
    gd = sstep(2.5, 3.0, norm(blur(N(), 0.55)))
    gl = sstep(2.6, 3.1, norm(blur(N(), 0.55)))
    gr_col = norm(blur(N(), 0.8))
    # lichen: sparse small rosettes, grey-green, orange and dark
    lich = sstep(2.55, 2.9, norm(blur(N(), 0.006 * ppm)) + 0.5 * norm(blur(N(), 0.15 * ppm)))
    lkind = norm(blur(N(), 0.05 * ppm))
    # iron: soft rusty halos (round, never runs)
    rust = 0.45 * sstep(2.3, 3.2, norm(blur(N(), 0.05 * ppm)))
    lum = (1.0 + 0.09 * mott + 0.06 * big + 0.035 * grain + 0.03 * speck + 0.022 * tl * tool_m - 0.32 * pit
           + 0.06 * bed - 0.22 * gd + 0.14 * gl)
    lum *= 1 - 0.24 * (1 - edge)                        # worn arrises a little darker
    lum *= 1 - 0.38 * hole + 0.07 * rim
    lum *= 1 - 0.5 * crack
    rgb = col * lum[..., None]
    rgb *= (1 + 0.025 * gr_col[..., None] * np.array([1.0, 0.4, -0.6]))        # grains of warmer and cooler sand
    rgb *= (1 + 0.04 * bed[..., None] * np.array([0.6, 0.0, -0.9]))            # layers a touch oranger or greyer
    rgb = rgb * (1 - chip[..., None]) + rgb * np.array([1.1, 1.02, 0.9]) * chip[..., None]
    cedge = chip * (1 - chip) * 4
    rgb *= (1 - 0.3 * cedge)[..., None]
    rgb = rgb * (1 - sp[..., None]) + rgb * np.array([1.02, 0.86, 0.66]) * 0.86 * sp[..., None]
    dk = sstep(0.4, 1.8, norm(blur(N(), 0.15 * ppm)) + 0.5 * norm(blur(N(), 0.04 * ppm)))
    rgb *= (1 - 0.22 * dk)[..., None] * np.array([1.0, 0.98, 0.95])
    rgb = rgb * (1 - 0.5 * lime[..., None]) + np.array([1.12, 1.1, 1.04]) * (0.98 + 0.03 * grain[..., None]) * 0.5 * lime[..., None]
    rgb *= (1 - rust[..., None] * np.array([0.0, 0.2, 0.42]))
    lc = np.where(lkind[..., None] > 0.9, np.array([1.15, 0.72, 0.3]), np.where(lkind[..., None] < -1.0, np.array([0.38, 0.37, 0.32]),
                                                                                np.array([0.92, 0.97, 0.86])))
    rgb = rgb * (1 - 0.8 * lich[..., None]) + lc * (0.95 + 0.08 * grain[..., None]) * 0.8 * lich[..., None]
    # joints: lime mortar, grainy, eroded deeper in places, here and there a grey cement repair; shadowed at the stones
    rep = sstep(1.3, 1.7, norm(blur(N(), 0.25 * ppm)))
    mcol = np.array([0.98, 0.95, 0.86]) * (0.8 + 0.06 * speck + 0.05 * grain - 0.12 * gd)[..., None]
    mcol = mcol * (1 - rep[..., None]) + np.array([0.74, 0.74, 0.71]) * (0.85 + 0.05 * grain)[..., None] * rep[..., None]
    erode = sstep(-0.5, 1.2, norm(blur(N(), 0.03 * ppm)))
    mshade = (0.45 + 0.55 * sstep(0.0, jw * 0.8, jw - np.abs(dp))) * (1 - 0.3 * erode * (1 - rep))
    rgb = rgb * (1 - mortar[..., None]) + mcol * mshade[..., None] * mortar[..., None]
    # height: rounded arrises, recessed joints (deeper where eroded, flush where repaired), pits, hollows, chips, cracks, layers, grain
    hgt = (0.004 * np.sqrt(edge) - mortar * (0.006 + 0.003 * erode - 0.004 * rep) - 0.0018 * pit - 0.0012 * sp
           - 0.0035 * hole + 0.0004 * rim - 0.0035 * chip - 0.0022 * crack + 0.00035 * bed
           + 0.00025 * grain + 0.0002 * speck + 0.0001 * gd + 0.00008 * tl * tool_m + 0.0002 * mott + 0.0003 * lich)
    return rgb, hgt, ppm


def save(rgb, hgt, ppm, name, S, out_size, strength=1.0):
    k = int(round(S / out_size))
    if k > 1:
        rgb = rgb.reshape(out_size, k, out_size, k, 3).mean((1, 3))
        hgt = hgt.reshape(out_size, k, out_size, k).mean((1, 3))
        ppm = ppm / k
    rgb = np.clip(rgb / float(np.percentile(rgb, 99.7)), 0, 1)
    # stored as sRGB
    srgb = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.power(rgb, 1 / 2.4) - 0.055)
    n = out_size
    img = bpy.data.images.new(name + '_diff', n, n, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    # Blender's pixel buffer is linear for float images: give it the linear values
    img.pixels.foreach_set(np.concatenate([srgb, np.ones((n, n, 1))], -1).astype(np.float32).ravel())
    img.file_format = 'JPEG'
    img.save(filepath=os.path.join(OUT, f'{name}_diff.jpg'), quality=88)
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5 * ppm
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5 * ppm
    nrm = np.stack([-gx * strength, -gy * strength, np.ones_like(hgt)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    nim = bpy.data.images.new(name + '_nor', n, n, alpha=False, is_data=True)
    nim.colorspace_settings.name = 'Non-Color'
    nim.pixels.foreach_set(np.concatenate([nrm * 0.5 + 0.5, np.ones((n, n, 1))], -1).astype(np.float32).ravel())
    nim.file_format = 'JPEG'
    nim.save(filepath=os.path.join(OUT, f'{name}_nor.jpg'), quality=88)
    lin_mean = float(rgb.mean())
    return lin_mean, srgb.mean()


if __name__ == '__main__':
    import time
    t = time.time()
    S = 2048
    for name, T, joints, seed in (('ashlar', 4.0, True, 6), ('dressed', 2.0, False, 16)):
        rgb, hgt, ppm = make(S, T, joints, seed)
        m = save(rgb, hgt, ppm, name, S, max(SIZE, 2048) if name == 'ashlar' else SIZE, strength=1.25)
        print('TEX', name, SIZE, 'mean', round(m[0], 4), round(time.time() - t, 1), 's')
