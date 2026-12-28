# The water of a broken hydrant (src/physics/water.js): one 4 x 4 atlas of pictures of fast water, as a camera with a short exposure sees it: thin sheets that turbulence tears into lace and threads,
# drops drawn out by their speed, white where air is beaten into it, grey and see-through where it is thin, with the sun on it from the upper right. Made from nothing but numbers.
#   blender -b -P tools/water/build.py -- assets/props/water.webp     (some seconds)
#   cells 0..7   a piece of the column on its way up: whole, then torn, then drops (eight moments)
#   cells 8..11  what comes down: veils and strings of drops
#   cells 12..15 where it lands: a crown that rises, opens and falls to pieces (four moments)
import bpy, sys, math, os
import numpy as np
from concurrent.futures import ThreadPoolExecutor
OUT = os.path.abspath(sys.argv[sys.argv.index('--') + 1]); CELL = 512; N = CELL * 2
Y, X = np.mgrid[0:N, 0:N].astype(np.float32); X = X / N - 0.5; Y = 0.5 - Y / N          # (row 0 at the top; x and y -0.5..0.5, y up)
KX, KY = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)

def field(rng, lo, hi, beta, tall):
    """Turbulence: a random field with detail between `lo` and `hi` waves across the picture, drawn out `tall` times up and down; mean 0, deviation 1."""
    k = np.hypot(KX, KY * tall); a = np.where((k >= lo) & (k <= hi), 1 / np.maximum(k, 1) ** beta, 0); f = np.fft.ifft2(np.fft.fft2(rng.normal(size=(N, N))) * a).real; return (f / f.std()).astype(np.float32)
def at(f, x, y):
    return f[((0.5 - y) * N).astype(np.int32) % N, ((x + 0.5) * N).astype(np.int32) % N]
def lace(rng, x, y, tall, coarse=3):
    """0..1: threads and the skins between them, with holes."""
    wx, wy = field(rng, 2, 14, 1.6, 1.5), field(rng, 2, 14, 1.6, 1.5); out = 0
    for lo, w in ((coarse, 0.5), (coarse * 3, 0.32), (coarse * 8, 0.24)):
        f = field(rng, lo, lo * 5, 1.1, tall); r = np.exp(-(at(f, x + 0.02 * wx, y + 0.045 * wy) / 0.42) ** 2); out = out + w * r
    return out
def blur(D, sx, sy): return np.fft.ifft2(np.fft.fft2(D) * np.exp(-2 * (np.pi / N) ** 2 * ((KX * sx) ** 2 + (KY * sy) ** 2))).real
def drops(rng, x, y, size, long, big=1.0):
    """Drops at (x, y), each as thick as it is wide, drawn out by its speed."""
    D = np.zeros((N, N)); r = np.clip(rng.lognormal(math.log(size), 0.5, len(x)), 0.8, size * 3.2)
    for lo, hi in ((0.8, 1.4), (1.4, 2.2), (2.2, 3.4), (3.4, 5.2), (5.2, 9)):
        k = (r >= lo) & (r < hi) & (np.abs(x) < 0.47) & (np.abs(y) < 0.46)
        if not k.any(): continue
        m = (lo + hi) / 2; I = np.bincount(((0.5 - y[k]) * N).astype(int) * N + ((x[k] + 0.5) * N).astype(int), minlength=N * N).reshape(N, N).astype(float); D += np.clip(blur(I, m * 0.62, m * 0.62 * long), 0, None) * (2 * np.pi * (m * 0.62) ** 2 * long) * 0.95 * big
    return D

def picture(i):
    rng = np.random.default_rng(1970 + i); edge = np.clip((0.485 - np.abs(X)) * 18, 0, 1)
    if i < 8:
        t = i / 7; w = 0.085 + 0.115 * t; mid = 0.03 * t * at(field(rng, 1, 4, 1.5, 0.5), X * 0, Y); env = np.exp(-np.abs((X - mid) / (w * 1.35)) ** 2.6) * np.clip((0.5 - np.abs(Y)) * 4.2, 0, 1) ** 1.2
        L = lace(rng, X, Y, 3.2 - 1.2 * t); D = env * np.clip(L * (1.25 - 0.25 * t) - 0.10 - 0.36 * t + 0.42 * (1 - t) ** 2, 0, None) * (3.2 - 1.5 * t); m = int(4200 + 4200 * t); g = 1.25 + 0.35 * t
        D = D + drops(rng, rng.normal(0, w * g, m), np.clip(rng.normal(0, 0.21, m), -0.47, 0.47), 1.4 + 0.3 * t, 5.5 - 0.5 * t)
    elif i < 12:
        env = np.exp(-(X / 0.21) ** 2) * np.clip((0.5 - np.abs(Y)) * 3.4, 0, 1) ** 1.3; D = env * np.clip(lace(rng, X, Y, 11, 5) - 0.46, 0, None) * 2.0; m = 4200; D = D + drops(rng, rng.normal(0, 0.16, m), np.clip(rng.normal(0, 0.2, m), -0.44, 0.44), 1.45, 10)
    else:
        t = (i - 12) / 3; h = 0.62 * math.sin(math.pi * min(1, 0.2 + 0.6 * t)); rad = 0.13 + 0.2 * t; s = (Y + 0.46) / h; w = rad * (0.5 + 0.7 * np.clip(s, 0, 1.3) ** 1.5); u = X / w; rag = 0.62 + 0.24 * at(field(rng, 5, 60, 0.7, 0.02), np.clip(X, -0.49, 0.49), Y * 0)
        sheet = np.clip(1 / np.sqrt(np.clip(1.03 - u * u, 0.05, 1)), 0, 3) * (np.abs(u) < 1) * np.clip((rag * (1.15 - 0.2 * t) - s) * 5, 0, 1) * (s > 0) ; L = lace(rng, np.clip(u * 0.32, -0.49, 0.49), Y, 3.4); D = blur(sheet, 2, 2) * np.clip(L * 1.15 - 0.05 - 0.38 * t, 0, None) * (1.5 - 0.7 * t)
        foot = np.exp(-(X / (rad * 0.8)) ** 2 - np.clip((Y + 0.43 - 0.05 * (X / rad) ** 2) / 0.03, -9, 9) ** 2); D = D + foot * L * (0.9 - 0.5 * t); m = int(2500 + 6000 * t); q = rng.normal(0, rad * 0.62, m); a = q * 0; D = D + drops(rng, q, np.clip(-0.43 + 0.05 * (q / rad) ** 2 + rng.normal(0, 0.02, m) + h * np.abs(rng.normal(0.25, 0.42, m)) * np.exp(-(q / rad / 1.3) ** 2), -0.46, 0.46), 1.5, 1.9)
    D = np.clip(D, 0, None) * edge
    # seen: how much of what is behind it is hidden; lit: by the sun, on the thickness as if it were relief, with the shade the water throws on itself, and the glints
    A = 1 - np.exp(-1.7 * D); H = np.log1p(blur(D, 2.2, 3.2) * 2.4) * 5.5; gy, gx = np.gradient(H); gz = np.gradient(np.log1p(blur(D, 9, 13)) * 60); nx, ny = -gx - gz[1], gy + gz[0]; n = np.sqrt(nx * nx + ny * ny + 1); lam = (nx * 0.52 + ny * 0.60 + 0.61) / n
    air = 1 - np.exp(-1.5 * D); deep = np.exp(-0.55 * np.clip(blur(np.roll(D, (-26, 26), (0, 1)), 16, 16) - 0.25, 0, None)); C = (0.44 + 0.30 * air) * (0.62 + 0.38 * deep) + 0.34 * np.clip(lam, 0, 1) * (0.55 + 0.45 * air); C += 0.55 * np.clip(lam - 0.86, 0, 1) * 6 * np.clip(D * 2, 0, 1) * (0.4 + 0.6 * (rng.random((N, N)) > 0.5))
    C = np.clip(C, 0, 1); half = lambda q: q.reshape(CELL, 2, CELL, 2).mean((1, 3)); a = half(A); c = half(C * A) / np.maximum(half(A), 1e-4); c = np.where(a > 0.01, c, 0.75); return a.astype(np.float32), c.astype(np.float32)

with ThreadPoolExecutor(4) as pool: cells = list(pool.map(picture, range(16)))
atlas = np.zeros((CELL * 4, CELL * 4, 4), np.float32)
for i, (a, c) in enumerate(cells):
    r, q = i // 4 * CELL, i % 4 * CELL; cold = 1 - c; atlas[r:r + CELL, q:q + CELL] = np.stack([c - 0.05 * cold, c - 0.012 * cold, c + 0.035 * cold, a], -1); print('cell', i, 'covers %.3f' % a.mean())
im = bpy.data.images.new('atlas', CELL * 4, CELL * 4, alpha=True); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'STRAIGHT'; im.pixels[:] = np.clip(atlas[::-1], 0, 1).ravel(); S = bpy.context.scene; S.render.image_settings.file_format = 'WEBP'; S.render.image_settings.color_mode = 'RGBA'; S.render.image_settings.quality = 88
S.view_settings.view_transform = 'Raw'; im.save_render(OUT, scene=S); print('written', OUT, os.path.getsize(OUT))
