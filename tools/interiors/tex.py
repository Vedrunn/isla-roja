"""Paints the cabins' surfaces: assets/interiors/surfaces.bin.gz, two texture arrays of 512 x 512, compressed for the graphics card.

    <blender's python> tools/interiors/tex.py [preview | png <folder>]

Colour array (BC3): rgb = what the tint is multiplied by (0.5 = 1), a = roughness. Normal array (BC5): the slope in x and y.
Everything tiles: noise is made in the frequency domain, cells and weaves wrap round.
"""
import gzip, os, struct, sys, zlib
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from layers import LAYERS
N = 512
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'assets', 'interiors'))
yy, xx = np.mgrid[0:N, 0:N] / N
fx, fy = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)
FR = np.hypot(fx, fy)


def unit(a):
    return (a - a.mean()) / (a.std() + 1e-9)


def noise(seed, f0, f1=None, ax=1.0, ay=1.0, p=1.0):
    """Tiling noise with its detail between f0 and f1 waves a tile; ax, ay stretch it."""
    r = np.random.default_rng(seed)
    f = np.hypot(fx * ax, fy * ay)
    f1 = f1 or f0 * 2
    band = np.exp(-((np.log((f + 1e-6) / np.sqrt(f0 * f1)) / np.log(np.sqrt(f1 / f0) + 1e-3 + 1)) ** 2) * p)
    band[0, 0] = 0
    return unit(np.fft.ifft2(np.fft.fft2(r.standard_normal((N, N))) * band).real)


def blur(a, s):
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * FR / N * s) ** 2)).real


def cells(seed, n, jitter=0.9, ax=1.0):
    """Distance to the nearest and to the second nearest of n x n scattered points (in cells), tiling."""
    r = np.random.default_rng(seed)
    px, py = r.random((n, n)) * jitter + (1 - jitter) / 2, r.random((n, n)) * jitter + (1 - jitter) / 2
    gx, gy = xx * n, yy * n
    ix, iy = gx.astype(int), gy.astype(int)
    d1, d2, who = np.full((N, N), 9.0), np.full((N, N), 9.0), np.zeros((N, N), int)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            cx, cy = (ix + dx) % n, (iy + dy) % n
            d = np.hypot((ix + dx + px[cy, cx] - gx) * ax, iy + dy + py[cy, cx] - gy)
            near = d < d1
            d2 = np.where(near, d1, np.minimum(d2, d))
            who = np.where(near, cy * n + cx, who)
            d1 = np.minimum(d1, d)
    return d1, d2, who


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def scratches(seed, n, long=0.25, width=0.6, angle=None):
    """Fine lines, tiling: 0..1."""
    r = np.random.default_rng(seed)
    out = np.zeros((N, N))
    for _ in range(n):
        a = r.random() * np.pi if angle is None else angle + r.normal() * 0.08
        L = int(N * long * (0.3 + r.random()))
        t = np.arange(L)
        bend = r.normal() * 0.0006
        x = r.random() * N + np.cos(a + bend * t) * t
        y = r.random() * N + np.sin(a + bend * t) * t
        k = np.sin(np.pi * t / L) * (0.3 + 0.7 * r.random())
        np.maximum.at(out, (y.astype(int) % N, x.astype(int) % N), k)
    return np.clip(blur(out, width) * (1 + width * 2.2), 0, 1)


def grey(v):
    return np.repeat(v[..., None], 3, 2)


def paint():
    h = noise(1, 26, 50) * 0.000010 + noise(2, 3, 6) * 0.00002
    s = scratches(3, 90, 0.2)
    chips = smooth(2.3, 2.9, noise(4, 18, 60))
    c = 1 + noise(5, 2, 5) * 0.02 - s * 0.06 - chips * 0.28
    return grey(c), 0.33 + noise(6, 3, 9) * 0.03 + s * 0.2 + chips * 0.35, h - chips * 0.00006


def chrome():
    pit = smooth(1.9, 2.7, noise(11, 40, 120)) * smooth(-0.2, 1.4, noise(12, 3, 6))
    s = scratches(13, 220, 0.12, 0.5)
    c = 1 - pit * 0.45 - smooth(0.2, 2.4, noise(14, 3, 8)) * 0.05
    return np.stack([c, c - pit * 0.05, c - pit * 0.12], 2), 0.09 + s * 0.14 + pit * 0.5 + np.clip(noise(15, 4, 9), 0, 3) * 0.02, noise(16, 6, 14) * 0.000012 - pit * 0.00004


def grain(seed, n, depth, soft):
    """Animal grain: rounded islands between branching furrows, no two of a size."""
    a1, a2, who = cells(seed, n, 0.95)
    b1, b2, _ = cells(seed + 1, n * 2, 0.95)
    warp = noise(seed + 2, 8, 20) * 0.10
    furrow = smooth(0.0, soft, a2 - a1 + warp * 0.6)
    fine = smooth(0.0, soft * 1.3, b2 - b1)
    return (furrow * 0.75 + fine * 0.25) * depth, furrow


def vinyl():
    h, f = grain(21, 74, 0.00011, 0.42)
    crease = smooth(1.25, 2.4, np.abs(noise(24, 3, 7, 1.0, 2.6))) * smooth(-0.4, 1.2, noise(25, 2, 4))
    dirt = noise(26, 2, 6)
    c = 0.98 + (f - 0.75) * 0.20 + dirt * 0.030 - crease * 0.10 + noise(27, 120, 240) * 0.012
    return np.stack([c * 1.004, c, c * 0.985], 2), 0.47 - f * 0.09 + dirt * 0.035 + crease * 0.08, h - crease * 0.00012 + noise(28, 3, 6) * 0.00005


def pad():
    h, f = grain(31, 46, 0.00020, 0.5)
    dust = noise(33, 2, 5)
    c = 0.98 + (f - 0.75) * 0.22 + dust * 0.035
    return grey(c), 0.62 - f * 0.08 + dust * 0.03, h


def weave(n, over=1, seed=0):
    """Plain (over 1) or twill (over 2) weave: heights 0..1 and which thread lies on top (0 warp, 1 weft)."""
    gx, gy = xx * n, yy * n
    ix, iy = gx.astype(int), gy.astype(int)
    top = ((ix + iy) % (over * 2)) < over if over == 1 else ((ix + iy) % 4) < 2
    u, v = gx - ix - 0.5, gy - iy - 0.5
    warp, weft = np.sqrt(np.clip(1 - (u * 1.9) ** 2, 0, 1)), np.sqrt(np.clip(1 - (v * 1.9) ** 2, 0, 1))
    return np.where(top, warp * (1 - (v * 1.1) ** 2), weft * (1 - (u * 1.1) ** 2)), top


def cloth():
    """Upholstery cloth of the fifties: a tight weave with a raised figure and lighter flecks."""
    w, top = weave(96)
    g = 8
    ix, iy = (xx * g), (yy * g)
    off = (iy.astype(int) % 2) * 0.5
    u, v = (ix + off) % 1 - 0.5, iy % 1 - 0.5
    fig = smooth(0.10, 0.02, np.abs(np.abs(u) * 0.9 + np.abs(v) * 1.0 - 0.27)) + smooth(0.09, 0.05, np.hypot(u, v))
    fig = np.clip(blur(fig, 0.8), 0, 1)
    r = np.random.default_rng(44)
    fleck = np.repeat(np.repeat(r.random((96, 96)) > 0.94, 6, 0), 6, 1)[:N, :N]
    c = 0.80 + w * 0.22 + fig * 0.24 + top * 0.04 + fleck * 0.22 + noise(45, 2, 6) * 0.03 + noise(46, 90, 200) * 0.03
    return np.stack([c, c * 0.99, c * 0.965], 2), 0.88 - fig * 0.18 - fleck * 0.15, w * 0.00011 + fig * 0.00016


def stripe():
    """Ribbed cloth: cords along v, every fourth pair lighter, slubs in the yarn."""
    n = 40
    u = (xx * n) % 1 - 0.5
    cord = np.sqrt(np.clip(1 - (u * 1.95) ** 2, 0, 1))
    tw = 0.5 + 0.5 * np.sin((yy * 120 + (xx * n).astype(int) * 0.37 * 2 + u * 1.4) * 2 * np.pi)
    k = (xx * n).astype(int) % 10
    light = np.isin(k, (0, 1)) * 0.24 - np.isin(k, (5,)) * 0.20
    slub = noise(52, 10, 40, 3.0, 0.7)
    c = 0.80 + cord * 0.20 + light + tw * cord * 0.07 + slub * 0.03 + noise(53, 2, 5) * 0.03
    return np.stack([c, c * 0.99, c * 0.96], 2), np.full((N, N), 0.88) - cord * 0.05, cord * 0.00020 + tw * cord * 0.00005


def carpet():
    d1, d2, who = cells(61, 64, 1.0)
    r = np.random.default_rng(62).random(64 * 64)[who]
    tuft = np.clip(1 - d1 * 1.25, 0, 1)
    lie = noise(63, 2, 6)
    c = 0.62 + tuft * 0.45 + (r - 0.5) * 0.24 + lie * 0.06 + noise(64, 100, 220) * 0.05
    grit = smooth(2.0, 3.0, noise(65, 60, 150))
    return np.stack([c + grit * 0.25, c + grit * 0.22, c * 0.97 + grit * 0.16], 2), np.full((N, N), 0.96), tuft * 0.0009 + lie * 0.0002


def rubber():
    n = 16
    v = (yy * n) % 1
    rib = smooth(0.0, 0.16, v) * smooth(0.62, 0.46, v)
    dust = np.clip(noise(72, 3, 9) * 0.5 + 0.5, 0, 1.6) * (1 - rib)
    wear = smooth(0.6, 2.2, noise(73, 5, 14)) * rib
    c = 0.90 + dust * 0.42 + wear * 0.16 + noise(74, 60, 180) * 0.03
    return np.stack([c * 1.02, c, c * 0.95], 2), 0.72 + dust * 0.2 - wear * 0.10, rib * 0.0010


def liner():
    n = 48
    u, v = (xx * n) % 1 - 0.5, (yy * n) % 1 - 0.5
    hole = smooth(0.24, 0.13, np.hypot(u, v))
    stain = noise(82, 2, 5)
    c = 1.0 - hole * 0.42 + np.minimum(stain, 0.6) * 0.035 + noise(83, 30, 90) * 0.015
    return np.stack([c, c * 0.992, c * 0.965], 2), 0.80 + hole * 0.1, -hole * 0.00020 + noise(84, 3, 6) * 0.00016


def wood():
    warp = noise(91, 1, 3, 3.0, 0.8) * 0.055 + noise(92, 4, 9, 4.0, 0.6) * 0.010
    ring = (yy + warp) * 9
    f = ring % 1
    line = smooth(0.0, 0.75, f) * smooth(1.0, 0.9, f)
    fib = noise(93, 30, 200, 0.05, 1.0)
    pore = smooth(1.5, 2.6, noise(94, 60, 220, 0.06, 1.0))
    c = 1.12 - line * 0.48 + fib * 0.07 - pore * 0.30
    crack = smooth(2.6, 3.4, noise(95, 20, 80, 0.2, 1.0))
    c -= crack * 0.2
    return np.stack([c * 1.03, c * 0.97, c * 0.86], 2), 0.24 + crack * 0.3 + np.abs(noise(96, 3, 7)) * 0.03, -pore * 0.00002 - crack * 0.00005


def turned():
    """Engine-turned aluminium: rows of brushed discs, each over the edge of the last."""
    n = 6
    out, sx, sy, depth = np.zeros((N, N)), np.zeros((N, N)), np.zeros((N, N)), np.full((N, N), -1.0)
    r = np.random.default_rng(101)
    for j in range(n):
        for i in range(n):
            cx, cy = (i + 0.5) / n, (j + 0.5) / n
            dx, dy = (xx - cx + 0.5) % 1 - 0.5, (yy - cy + 0.5) % 1 - 0.5
            d = np.hypot(dx, dy) * n
            order = j * n + i + r.random() * 0.2
            on = (d < 0.70) & (order > depth)
            depth = np.where(on, order, depth)
            ring = np.sin(d * 95 + r.random() * 6) * 0.5 + np.sin(d * 57 + r.random() * 6) * 0.5
            rim = smooth(0.60, 0.70, d)
            out = np.where(on, ring - rim * 1.6, out)
    c = 0.96 + out * 0.075 + noise(103, 2, 5) * 0.02
    ang = 0
    return np.stack([c, c, c * 0.985], 2), 0.30 + out * 0.03, out * 0.0000065


def brushed():
    b = noise(111, 60, 250, 0.02, 1.0) * 0.6 + noise(112, 20, 120, 0.03, 1.0) * 0.4
    pit = smooth(2.0, 2.9, noise(113, 30, 90))
    c = 0.97 + b * 0.05 - pit * 0.3
    return np.stack([c, c, c * 0.98], 2), 0.36 + b * 0.05 + pit * 0.3, b * 0.000004 - pit * 0.00003


def canvas():
    w, top = weave(56)
    y1, y2 = noise(121, 5, 40, 0.3, 3.0), noise(122, 5, 40, 3.0, 0.3)
    fade = noise(123, 2, 5)
    c = 0.78 + w * 0.26 + np.where(top, y2, y1) * 0.05 + fade * 0.05
    return np.stack([c * 1.01, c, c * 0.95], 2), np.full((N, N), 0.93), w * 0.00026 + fade * 0.0002


def mesh():
    n = 14
    gy = yy * n
    off = (gy.astype(int) % 2) * 0.5
    u, v = (xx * n + off) % 1 - 0.5, gy % 1 - 0.5
    d = np.hypot(u, v)
    hole = smooth(0.34, 0.27, d)
    c = (1.02 - smooth(0.42, 0.34, d) * 0.08) * (1 - hole * 0.96) + noise(131, 4, 9) * 0.02 * (1 - hole)
    return grey(c), 0.42 + hole * 0.5, -hole * 0.0005


def seam():
    """A stitched seam running along u, in the middle of a strip of the same vinyl: v 0..1 is 14 mm."""
    h, f = grain(21, 74, 0.00005, 0.42)
    v = (yy - 0.5) * 14          # mm
    puff = 1 - np.exp(-(v / 2.6) ** 2)
    n = 10                       # stitches a tile (5.6 mm each)
    u = (xx * n) % 1
    thread = np.zeros((N, N))
    for side in (-1, 1):
        a, b = (u - 0.5) / 0.36, (v - side * 2.35 - (u - 0.5) * 0.35) / 0.42
        thread = np.maximum(thread, np.sqrt(np.clip(1 - np.abs(a) ** 3 - b ** 2, 0, 1)))
    prick = np.zeros((N, N))
    for side in (-1, 1):
        prick = np.maximum(prick, np.exp(-((((u + 0.5) % 1 - 0.5) * 5.6) ** 2 + (v - side * 2.35) ** 2) / 0.22))
    c = 0.97 + (f - 0.75) * 0.18 - np.exp(-(v / 0.55) ** 2) * 0.45 - prick * 0.4
    c = c * (1 - (thread > 0.05)) + (thread > 0.05) * (1.16 + 0.12 * np.sin((u * 5 + v * 1.3) * 2 * np.pi) * thread)
    return np.stack([c, c * 0.99, c * 0.96], 2), 0.44 + thread * 0.3, (puff * 0.0009 + thread * 0.00035 - prick * 0.0004) + h


def pleat():
    """One upholstered roll across the tile, stitched down in its valley: for what is far off or little seen."""
    h, f = grain(21, 74, 0.00008, 0.42)
    u = np.abs((xx - 0.5) * 2)
    roll = np.sqrt(np.clip(1 - u ** 2.6, 0, 1))
    c = 0.99 + (f - 0.75) * 0.16 - smooth(0.86, 1.0, u) * 0.42
    return grey(c), 0.45 - f * 0.05 + smooth(0.9, 1, u) * 0.2, roll * 0.0072 + h


def plastic():
    """Cast plastic, thirty summers old: hairline cracks across it, a little yellow in the cracks."""
    d1, d2, _ = cells(171, 5, 0.95, 1.7)
    d = d2 - d1 + noise(172, 6, 20) * 0.03
    crack = smooth(0.012, 0.0, d) * smooth(0.5, 1.6, noise(173, 2, 4))
    cloud = noise(174, 2, 6)
    s = scratches(175, 60, 0.12)
    c = 1.0 + cloud * 0.030 - crack * 0.22
    return np.stack([c, c - crack * 0.04, c - crack * 0.10 - 0.005 * cloud], 2), 0.30 + s * 0.2 + crack * 0.4 + np.abs(cloud) * 0.02, -crack * 0.00010 + noise(176, 8, 20) * 0.000012


def mips(a):
    out = [a]
    while a.shape[0] > 4:
        a = (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4
        out.append(a)
    return out


def blocks(a):
    n = a.shape[0] // 4
    return a.reshape(n, 4, n, 4, -1).transpose(0, 2, 1, 3, 4).reshape(n * n, 16, -1)


def bc4(ch):
    """8 bytes a block: two ends and sixteen 3-bit steps between them."""
    v = np.clip(np.round(ch * 255), 0, 255).astype(int)
    hi, lo = v.max(1), v.min(1)
    flat = hi == lo
    hi2 = np.where(flat, np.minimum(hi + 1, 255), hi)
    lo2 = np.where(flat & (hi == 255), 254, lo)
    step = np.clip(np.round((hi2[:, None] - v) / np.maximum(hi2 - lo2, 1)[:, None] * 7), 0, 7).astype(np.uint64)
    code = np.array([0, 2, 3, 4, 5, 6, 7, 1], np.uint64)[step]
    bits = np.zeros(len(v), np.uint64)
    for i in range(16):
        bits |= code[:, i] << np.uint64(3 * i)
    out = np.zeros((len(v), 8), np.uint8)
    out[:, 0], out[:, 1] = hi2, lo2
    out[:, 2:] = bits[:, None].view(np.uint8).reshape(-1, 8)[:, :6]
    return out


def bc1(rgb):
    """8 bytes a block: two colours along the block's main axis and sixteen 2-bit steps."""
    m = rgb.mean(1, keepdims=True)
    d = rgb - m
    cov = np.einsum('bij,bik->bjk', d, d)
    ax = np.ones((len(rgb), 3))
    for _ in range(6):
        ax = np.einsum('bjk,bk->bj', cov, ax) + 1e-9
        ax /= np.linalg.norm(ax, axis=1, keepdims=True)
    t = np.einsum('bij,bj->bi', d, ax)
    e0, e1 = m[:, 0] + ax * t.max(1, keepdims=True), m[:, 0] + ax * t.min(1, keepdims=True)
    q = lambda e: (np.clip(np.round(e[:, 0] * 31), 0, 31).astype(int) << 11) | (np.clip(np.round(e[:, 1] * 63), 0, 63).astype(int) << 5) | np.clip(np.round(e[:, 2] * 31), 0, 31).astype(int)
    a, b = q(e0), q(e1)
    swap = a < b
    a, b = np.where(swap, b, a), np.where(swap, a, b)
    un = lambda c: np.stack([(c >> 11) / 31, ((c >> 5) & 63) / 63, (c & 31) / 31], 1)
    A, B = un(a), un(b)
    pal = np.stack([A, B, (2 * A + B) / 3, (A + 2 * B) / 3], 1)
    idx = ((rgb[:, :, None] - pal[:, None]) ** 2).sum(3).argmin(2).astype(np.uint32)
    bits = np.zeros(len(rgb), np.uint32)
    for i in range(16):
        bits |= idx[:, i] << np.uint32(2 * i)
    out = np.zeros((len(rgb), 8), np.uint8)
    out[:, 0:2], out[:, 2:4] = a.astype('<u2')[:, None].view(np.uint8).reshape(-1, 2), b.astype('<u2')[:, None].view(np.uint8).reshape(-1, 2)
    out[:, 4:] = bits[:, None].view(np.uint8).reshape(-1, 4)
    return out


def png(path, a):
    a = np.clip(a * 255, 0, 255).astype(np.uint8)
    raw = b''.join(b'\0' + r.tobytes() for r in a)
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', a.shape[1], a.shape[0], 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw, 6)) + ch(b'IEND', b''))


def main():
    os.makedirs(OUT, exist_ok=True)
    col, nor, prev = [], [], []
    for name, tile, metal in LAYERS:
        c, r, h = globals()[name]()
        px = tile / N
        if name == 'seam':
            gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px), np.gradient(h, 0.014 / N, axis=0)
        else:
            gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px), (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
        l = np.sqrt(gx ** 2 + gy ** 2 + 1)
        nrm = np.stack([-gx / l * 0.5 + 0.5, -gy / l * 0.5 + 0.5], 2)
        if 'png' in sys.argv:                                   # (for the Blender files: pictures only, rows from the top, green up)
            to = sys.argv[sys.argv.index('png') + 1]
            os.makedirs(to, exist_ok=True)
            for kind, v in (('colour', c / 2), ('roughness', grey(np.clip(r, 0.03, 1))), ('normal', np.stack([nrm[..., 0], 1 - nrm[..., 1], 1 / l * 0.5 + 0.5], 2))):
                png(os.path.join(to, '%s_%s.png' % (name, kind)), v)
            continue
        A = np.concatenate([np.clip(c / 2, 0, 1), np.clip(r, 0.03, 1)[..., None]], 2)
        cm, nm = [], []
        for m in mips(A):
            b = blocks(m)
            cm.append(np.concatenate([bc4(b[:, :, 3]), bc1(b[:, :, :3])], 1).tobytes())
        for m in mips(nrm):
            b = blocks(m)
            nm.append(np.concatenate([bc4(b[:, :, 0]), bc4(b[:, :, 1])], 1).tobytes())
        col.append(cm)
        nor.append(nm)
        print(name, 'colour %.2f' % c.mean(), 'rough %.2f' % r.mean(), 'slope %.2f' % np.hypot(gx, gy).mean())
        if 'preview' in sys.argv:
            L = np.array([0.5, -0.5, 0.7]) / np.linalg.norm([0.5, 0.5, 0.7])
            shade = np.clip((-gx * L[0] - gy * L[1] + L[2]) / l, 0, 1)[..., None]
            prev.append((np.clip(c * 0.5 * (0.25 + shade), 0, 1) ** (1 / 2.2))[::1, ::1])
    if 'png' in sys.argv:
        return
    lv = len(col[0])
    body = [struct.pack('<4sHHH', b'CABT', N, len(LAYERS), lv)]
    for arr in (col, nor):
        for m in range(lv):
            for l in range(len(LAYERS)):
                body.append(arr[l][m])
    data = b''.join(body)
    with open(os.path.join(OUT, 'surfaces.bin.gz'), 'wb') as f:
        f.write(gzip.compress(data, 9, mtime=0))
    print('MB on the card %.1f, on disk %.1f' % (len(data) / 1e6, os.path.getsize(os.path.join(OUT, 'surfaces.bin.gz')) / 1e6))
    if prev:
        while len(prev) % 6:
            prev.append(np.zeros((N, N, 3)))
        rows = [np.concatenate([p[:300, :300] for p in prev[i:i + 6]], 1) for i in range(0, len(prev), 6)]
        os.makedirs(os.path.join(HERE, 'work'), exist_ok=True)
        png(os.path.join(HERE, 'work', 'surfaces.png'), np.concatenate(rows, 0))


main()
