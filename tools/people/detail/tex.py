"""Numpy helpers for painting texture maps from the 3D surface: rasterising a layout, noise in space, normals from heights, filling margins, saving pictures."""
import numpy as np, struct, zlib, os
from concurrent.futures import ThreadPoolExecutor
F = np.float32
POOL = ThreadPoolExecutor(max(2, min(8, (os.cpu_count() or 4) - 2)))


def threaded(f):     # the points in pieces, a few at a time (numpy lets go of the lock while it counts)
    def run(P, *a, **k):
        if len(P) < 30000: return f(P, *a, **k)
        r = list(POOL.map(lambda q: f(q, *a, **k), np.array_split(P, max(2, len(P) // 24000))))
        return tuple(np.concatenate(x) for x in zip(*r)) if isinstance(r[0], tuple) else np.concatenate(r)
    return run


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t, F); t = t[..., None] if np.ndim(a) > np.ndim(t) or np.ndim(b) > np.ndim(t) or (np.ndim(a) == 1 and np.shape(a) != np.shape(t)) else t
    return np.asarray(a, F) * (1 - t) + np.asarray(b, F) * t


def lin(c):          # sRGB 0..255 -> linear
    c = np.asarray(c, F) / 255; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(F)


def srgb(c):
    c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def h3(i, seed=0):   # three hashes in 0..1 of integer cells (..., 3)
    i = i.astype(np.int64); n = (i[..., 0] * 73856093) ^ (i[..., 1] * 19349663) ^ (i[..., 2] * 83492791) ^ (seed * 2654435761)
    n &= 0xffffffff; n = ((n ^ (n >> 16)) * 0x45d9f3b) & 0xffffffff; n = ((n ^ (n >> 16)) * 0x45d9f3b) & 0xffffffff; n ^= n >> 16
    m = (n * 0x9E3779B1) & 0xffffffff; m ^= m >> 15; k = (m * 0x85EBCA77) & 0xffffffff; k ^= k >> 13
    return np.stack([(n & 0xfffff) / 1048576, (m & 0xfffff) / 1048576, (k & 0xfffff) / 1048576], -1).astype(F)


@threaded
def noise(P, freq, seed=0):   # value noise, -1..1 (freq: cells per metre, or three of them)
    X = P * np.asarray(freq, F); i = np.floor(X).astype(np.int64); f = (X - i).astype(F); f = f * f * f * (f * (f * 6 - 15) + 10); r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                r = r + w * h3(i + np.array([a, b, c]), seed)[..., 0]
    return (r * 2 - 1).astype(F)


def fbm(P, freq, octv=4, seed=0, gain=.5):
    r, a, s = 0, 1, 0; fr = np.asarray(freq, float)
    for o in range(octv):
        r = r + a * noise(P + o * .137, fr, seed + o * 17); s += a; a *= gain; fr = fr * 2.03
    return r / s * 1.6


@threaded
def cells(P, freq, seed=0, jitter=.9):
    """The nearest point of a jittered grid: distance to it (in cells), its hash (3 numbers) and the offset to it."""
    X = P * np.asarray(freq, F); i = np.floor(X).astype(np.int64); f = (X - i).astype(F)
    best = np.full(f.shape[:-1], 9., F); hh = np.zeros_like(f); off = np.zeros_like(f); second = best.copy()
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1):
                o = np.array([a, b, c]); r = h3(i + o, seed); d = o + .5 + (r - .5) * jitter - f; q = (d * d).sum(-1)
                m = q < best; second = np.where(m, best, np.minimum(second, q)); best = np.where(m, q, best); hh[m] = r[m]; off[m] = d[m]
    return np.sqrt(best), hh, off, np.sqrt(second)


def raster(UV, W, H=None, pad=.6):
    """Which triangle each texel belongs to, and where in it (the first one that covers its middle; then those that nearly do)."""
    H = H or W; tri = np.full((H, W), -1, np.int32); bar = np.zeros((H, W, 3), F); near = np.full((H, W), 9., F)
    uv = UV * [W, H]
    for i, (a, b, c) in enumerate(uv):
        x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c) - 1), 0).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int)
        x1, y1 = min(x1, W), min(y1, H)
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if x1 <= x0 or y1 <= y0 or abs(det) < 1e-9: continue
        x, y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        w1 = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / det; w2 = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / det; w0 = 1 - w1 - w2
        lens = [np.linalg.norm(c - b), np.linalg.norm(c - a), np.linalg.norm(b - a)]
        out = np.maximum(np.maximum(-w0 * abs(det) / lens[0], -w1 * abs(det) / lens[1]), -w2 * abs(det) / lens[2])   # texels outside
        s = (slice(y0, y1), slice(x0, x1)); m = (out < pad) & (np.maximum(out, 0) < near[s])
        near[s][m] = np.maximum(out, 0)[m]; tri[s][m] = i
        w = np.stack([w0, w1, w2], -1); w = np.clip(w, 0, 1); w /= w.sum(-1, keepdims=True); bar[s][m] = w[m]
    return tri, bar


def sample(tri, bar, T, A):   # a vertex attribute at the covered texels
    m = tri >= 0; t = T[tri[m]]; b = bar[m]; A = np.asarray(A, F)
    return (A[t] * b.reshape(b.shape + (1,) * (A.ndim - 1))).sum(1)


def to_map(m, v, fill=0):
    o = np.full(m.shape + v.shape[1:], fill, F); o[m] = v; return o


def slopes(h, P, m, chart):
    """Heights (metres) over the picture -> the normal's x and y, in the frame the shader builds from the layout's own gradients (heroshader.js)."""
    def d(a, ax):
        f, b = np.roll(a, -1, ax), np.roll(a, 1, ax); cf = m & np.roll(m, -1, ax) & (np.roll(chart, -1, ax) == chart); cb = m & np.roll(m, 1, ax) & (np.roll(chart, 1, ax) == chart)
        e = (lambda q: q[..., None]) if a.ndim == 3 else (lambda q: q)
        return np.where(e(cf & cb), (f - b) / 2, np.where(e(cf), f - a, np.where(e(cb), a - b, 0)))
    Pu, Pv = d(P, 1), d(P, 0); E, G, FF = (Pu * Pu).sum(-1), (Pv * Pv).sum(-1), (Pu * Pv).sum(-1); det = np.maximum(E * G - FF * FF, 1e-22)
    S = np.sqrt(np.minimum(np.maximum(E, G) / det, (30000.) ** 2)); hu, hv = d(h, 1), d(h, 0)
    x, y = -hu * S, -hv * S; l = np.sqrt(1 + x * x + y * y); return np.where(m, x / l, 0).astype(F), np.where(m, y / l, 0).astype(F)


def nearest(m, reach=40):
    """For each texel the coordinates of the nearest covered one (jump flooding), to fill the margins between the charts."""
    H, W = m.shape; yy, xx = np.mgrid[0:H, 0:W].astype(np.int32); by, bx = np.where(m, yy, -99999), np.where(m, xx, -99999); k = 64
    while k:
        for dy in (-k, 0, k):
            for dx in (-k, 0, k):
                if not (dy or dx): continue
                y, x = np.roll(by, (dy, dx), (0, 1)), np.roll(bx, (dy, dx), (0, 1)); b = ((y - yy).astype(np.int64) ** 2 + (x - xx).astype(np.int64) ** 2) < ((by - yy).astype(np.int64) ** 2 + (bx - xx).astype(np.int64) ** 2)
                by, bx = np.where(b, y, by), np.where(b, x, bx)
        k //= 2
    ok = by >= 0; return np.where(ok, by, 0), np.where(ok, bx, 0)


def save_png(path, a):        # (H, W, 1 or 3) 0..255, row 0 of the array is v = 0: written bottom up
    a = np.asarray(np.clip(np.round(a), 0, 255), np.uint8)[::-1]; a = a[..., None] if a.ndim == 2 else a; H, W, C = a.shape
    raw = np.zeros((H, W * C + 1), np.uint8); raw[:, 1:] = a.reshape(H, -1)
    ch = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 0 if C == 1 else 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(raw.tobytes(), 1)) + ch(b"IEND", b""))
