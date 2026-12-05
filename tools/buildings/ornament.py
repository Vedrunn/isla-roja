# Carved-stone ornament as real geometry: motifs are drawn into a height map
# (numpy) and turned into a displaced grid; cells that stay flat are dropped,
# so each ornament has its own silhouette (cartouches, scrolls, leaves, swags).
import math
import numpy as np
from geo import V


Q = {'res': 1.0, 'skip': False}   # quality: height-map cell scale; skip = no carvings (far LOD)


class HM:
    def __init__(self, W, H, res=0.012):
        res = res * Q['res']
        self.W, self.H, self.res = W, H, res
        self.nx = int(round(W / res)) + 1
        self.ny = int(round(H / res)) + 1
        self.h = np.zeros((self.ny, self.nx), np.float32)
        xs = np.linspace(-W / 2, W / 2, self.nx)
        ys = np.linspace(0, H, self.ny)
        self.X, self.Y = np.meshgrid(xs, ys)

    # --- primitives (coordinates in metres; x centred, y up from the bottom)
    def _win(self, x, y, r):
        i0 = max(0, int((x - r + self.W / 2) / self.res) - 1)
        i1 = min(self.nx, int((x + r + self.W / 2) / self.res) + 2)
        j0 = max(0, int((y - r) / self.res) - 1)
        j1 = min(self.ny, int((y + r) / self.res) + 2)
        return slice(j0, j1), slice(i0, i1)

    def blob(self, x, y, r, k=1.0, base=0.0, mode='max'):
        if r <= 0:
            return
        sj, si = self._win(x, y, r)
        if sj.start >= sj.stop or si.start >= si.stop:
            return
        d2 = (self.X[sj, si] - x) ** 2 + (self.Y[sj, si] - y) ** 2
        v = np.sqrt(np.maximum(0, r * r - d2)) * k + base
        v[d2 > r * r] = 0
        if mode == 'max':
            self.h[sj, si] = np.maximum(self.h[sj, si], v)
        elif mode == 'add':
            self.h[sj, si] += v
        elif mode == 'cut':
            self.h[sj, si] = np.where(d2 < r * r, np.minimum(self.h[sj, si], self.h[sj, si] - v * 0.6), self.h[sj, si])

    def tube(self, pts, r0, r1=None, k=1.0, base=0.0, mode='max'):
        r1 = r0 if r1 is None else r1
        P = _densify(pts, self.res * 0.6)
        n = len(P)
        for i, (x, y) in enumerate(P):
            t = i / max(1, n - 1)
            self.blob(x, y, r0 + (r1 - r0) * t, k, base, mode)

    def leaf(self, x, y, ang, L, wdt, curl=0.0, k=0.8, base=0.0, lobes=3):
        """Acanthus-like leaf: tapering lobed blade from (x,y) along angle, curling."""
        pts = []
        n = 24
        for i in range(n + 1):
            t = i / n
            a = ang + curl * t * t
            if i == 0:
                px, py = x, y
            else:
                px += math.cos(a) * L / n
                py += math.sin(a) * L / n
            pts.append((px, py))
        for i, (px, py) in enumerate(pts):
            t = i / n
            lobe = 0.75 + 0.25 * abs(math.sin(t * math.pi * lobes))
            r = wdt * (math.sin(math.pi * min(1, t * 1.15)) ** 0.7) * lobe * (1 - 0.6 * t) + 0.003
            self.blob(px, py, r, k, base)
        # mid rib groove
        self.tube(pts[2:-3], wdt * 0.12, 0.002, k=0.6, mode='cut')

    def spiral(self, cx, cy, r0, r1, a0, turns, cw=1, n=80):
        pts = []
        for i in range(n + 1):
            t = i / n
            a = a0 + cw * turns * 2 * math.pi * t
            r = r0 + (r1 - r0) * t
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        return pts

    def ellipse(self, cx, cy, rx, ry, n=90):
        return [(cx + rx * math.cos(2 * math.pi * i / n), cy + ry * math.sin(2 * math.pi * i / n)) for i in range(n + 1)]

    def fill_ellipse(self, cx, cy, rx, ry, hgt, dome=0.0):
        e = ((self.X - cx) / rx) ** 2 + ((self.Y - cy) / ry) ** 2
        v = np.where(e < 1, hgt + dome * np.sqrt(np.maximum(0, 1 - e)), 0)
        self.h = np.maximum(self.h, v.astype(np.float32))

    def fill_rect(self, x0, y0, x1, y1, hgt):
        m = (self.X >= x0) & (self.X <= x1) & (self.Y >= y0) & (self.Y <= y1)
        self.h = np.where(m, np.maximum(self.h, hgt), self.h)

    def shell(self, cx, cy, R, a0=0.15, a1=math.pi - 0.15, flutes=9, k=0.7):
        for i in range(flutes):
            a = a0 + (a1 - a0) * i / (flutes - 1)
            pts = [(cx + math.cos(a) * R * t, cy + math.sin(a) * R * t) for t in np.linspace(0.12, 1, 14)]
            self.tube(pts, R * 0.05, R * 0.11, k)
        self.blob(cx, cy, R * 0.16, k)

    def beads(self, pts, r, gap):
        P = _densify(pts, gap)
        for x, y in P:
            self.blob(x, y, r, 1.0)

    def swag(self, x0, y0, x1, y1, sag, r):
        pts = []
        for i in range(31):
            t = i / 30
            pts.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - sag * math.sin(math.pi * t)))
        P = _densify(pts, r * 0.9)
        for i, (x, y) in enumerate(P):
            t = i / max(1, len(P) - 1)
            rr = r * (0.55 + 0.45 * math.sin(math.pi * t))
            self.blob(x, y, rr, 0.9)
            if i % 2 == 0:
                self.leaf(x, y, -math.pi / 2 + (t - 0.5) * 1.5, rr * 2.2, rr * 0.7, k=0.7)

    def mirror(self):
        self.h = np.maximum(self.h, self.h[:, ::-1])

    def blur(self, it=1):
        for _ in range(it):
            h = self.h
            p = np.pad(h, 1, mode='edge')
            self.h = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:] + 4 * h) / 8


def _densify(pts, step):
    out = [pts[0]]
    for i in range(1, len(pts)):
        x0, y0 = pts[i - 1]
        x1, y1 = pts[i]
        L = math.hypot(x1 - x0, y1 - y0)
        n = max(1, int(L / step))
        for k in range(1, n + 1):
            out.append((x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n))
    return out


def emit(mb, F, hm, mat, u, z, w0=0.0, depth=1.0, keep_flat=False, eps=0.0015, back=True):
    """Displaced grid: centre-bottom of the map at (u, z) in frame F, height*depth out along N."""
    if Q['skip']:
        return
    h = hm.h * depth
    ny, nx = h.shape
    keep = np.ones((ny - 1, nx - 1), bool) if keep_flat else (
        (h[:-1, :-1] > eps) | (h[1:, :-1] > eps) | (h[:-1, 1:] > eps) | (h[1:, 1:] > eps))
    used = np.zeros((ny, nx), bool)
    used[:-1, :-1] |= keep; used[1:, :-1] |= keep; used[:-1, 1:] |= keep; used[1:, 1:] |= keep
    idx = -np.ones((ny, nx), np.int64)
    js, is_ = np.nonzero(used)
    idx[js, is_] = np.arange(len(js))
    verts = []
    o, X, N, Z = F.o, F.X, F.N, F.Z
    for j, i in zip(js, is_):
        uu = u + hm.X[j, i]
        zz = z + hm.Y[j, i]
        ww = w0 + float(h[j, i])
        verts.append(o + X * uu + N * ww + Z * zz)
    faces = []
    cj, ci = np.nonzero(keep)
    for j, i in zip(cj, ci):
        faces.append((int(idx[j, i]), int(idx[j, i + 1]), int(idx[j + 1, i + 1]), int(idx[j + 1, i])))
    mb.add(verts, faces, mat)


# ------------------------------------------------------------------ motifs
def cartouche(W, H, res=0.012, crest=True, seed=0):
    """Baroque window cartouche: oval shield, C-scrolls, acanthus, swags."""
    hm = HM(W, H, res)
    cx, cy = 0.0, H * 0.52
    rx, ry = W * 0.17, H * 0.33
    hm.fill_ellipse(cx, cy, rx * 0.86, ry * 0.86, 0.035, dome=0.025)
    hm.tube(hm.ellipse(cx, cy, rx, ry), 0.022, k=1.0, base=0.02)
    hm.tube(hm.ellipse(cx, cy, rx * 0.62, ry * 0.62), 0.008, k=0.8, base=0.055)
    # C-scrolls (left half; mirrored)
    s = hm.spiral(-rx - W * 0.07, cy + ry * 0.35, W * 0.012, W * 0.09, -0.4, 1.05, cw=1)
    hm.tube(s[::-1], 0.012, 0.024, k=1.0, base=0.01)
    s2 = hm.spiral(-rx - W * 0.05, cy - ry * 0.55, W * 0.01, W * 0.07, 0.6, 0.95, cw=-1)
    hm.tube(s2[::-1], 0.010, 0.02, k=1.0, base=0.01)
    # acanthus leaves fanning out from the scrolls
    for i in range(4):
        a = math.pi * (0.85 + 0.12 * i)
        hm.leaf(-rx * 0.9, cy - ry * 0.2 + i * 0.01, a, W * (0.18 - 0.02 * i), W * 0.035, curl=-0.9, k=0.7)
    hm.leaf(-rx * 0.6, cy - ry * 0.95, math.pi * 1.25, W * 0.16, W * 0.03, curl=0.8, k=0.7)
    # swag from the upper scroll outwards
    hm.swag(-rx - W * 0.12, cy + ry * 0.75, -W * 0.47, cy - ry * 0.1, H * 0.12, W * 0.022)
    # small drop of beads hanging from the swag end
    hm.beads([(-W * 0.47, cy - ry * 0.1), (-W * 0.47, cy - ry * 0.7)], W * 0.012, W * 0.026)
    if crest:
        hm.shell(0, cy + ry * 0.92, H * 0.2, flutes=9, k=0.7)
    # bottom pendant leaf
    hm.leaf(0, cy - ry * 1.0, -math.pi / 2, H * 0.17, W * 0.03, k=0.7)
    hm.mirror()
    hm.blur(1)
    return hm


def rinceau(W, H, res=0.012, period=0.55, phase=0.0):
    """Running vine scroll for friezes (full rectangle background kept by caller)."""
    hm = HM(W, H, res)
    cy = H * 0.5
    amp = H * 0.22
    pts = [(x, cy + amp * math.sin(2 * math.pi * (x / period) + phase)) for x in np.linspace(-W / 2, W / 2, int(W / 0.01))]
    hm.tube(pts, H * 0.045, k=1.0)
    k = 0
    x = -W / 2 + period * 0.25
    while x < W / 2:
        up = (k % 2 == 0)
        y = cy + amp * math.sin(2 * math.pi * (x / period) + phase)
        sgn = 1 if up else -1
        sc = hm.spiral(x + period * 0.18, cy - sgn * amp * 0.25, H * 0.03, H * 0.22, math.pi if up else 0, 1.0, cw=-sgn)
        hm.tube(sc[::-1], H * 0.025, H * 0.05, k=1.0)
        hm.blob(x + period * 0.18, cy - sgn * amp * 0.25, H * 0.07, k=1.0)
        for j in range(3):
            hm.leaf(x, y, (math.pi / 2 if up else -math.pi / 2) + (j - 1) * 0.6, H * 0.32, H * 0.07, curl=0.6 * sgn, k=0.7)
        x += period / 2
        k += 1
    hm.blur(1)
    return hm


def capital(W, H, res=0.01):
    """Corinthian-ish pilaster capital face: two tiers of acanthus and corner volutes."""
    hm = HM(W, H, res)
    for i in range(5):
        x = -W * 0.4 + W * 0.2 * i
        hm.leaf(x, 0.0, math.pi / 2, H * 0.48, W * 0.08, curl=0.5 * (1 if x < 0 else -1), k=0.8, lobes=4)
    for i in range(4):
        x = -W * 0.3 + W * 0.2 * i
        hm.leaf(x, H * 0.22, math.pi / 2, H * 0.5, W * 0.07, curl=0.7 * (1 if x < 0 else -1), k=0.8, lobes=4)
    s = hm.spiral(-W * 0.38, H * 0.82, W * 0.02, W * 0.11, 0, 1.1, cw=1)
    hm.tube(s[::-1], W * 0.018, W * 0.03, k=1.0)
    hm.tube([(-W * 0.3, H * 0.92), (-W * 0.02, H * 0.6)], W * 0.02, W * 0.012, k=1.0)
    hm.blob(0, H * 0.82, W * 0.06, k=1.0)
    hm.fill_rect(-W / 2, 0, W / 2, H * 0.06, 0.012)
    hm.mirror()
    hm.blur(1)
    return hm


def keystone(W, H, res=0.01):
    hm = HM(W, H, res)
    hm.fill_rect(-W * 0.42, 0, W * 0.42, H, 0.02)
    s = hm.spiral(0, H * 0.75, W * 0.03, W * 0.28, math.pi / 2, 1.1, cw=1)
    hm.tube(s[::-1], W * 0.035, W * 0.06, k=1.0, base=0.02)
    for i in range(3):
        hm.leaf(0, H * 0.55, -math.pi / 2 + (i - 1) * 0.5, H * 0.45, W * 0.12, k=0.8)
    hm.mirror()
    hm.blur(1)
    return hm


def rosette(R, res=0.008, petals=8):
    hm = HM(2 * R, 2 * R, res)
    for i in range(petals):
        a = 2 * math.pi * i / petals
        hm.leaf(0, R, a, R * 0.92, R * 0.28, k=0.7, lobes=2)
    hm.blob(0, R, R * 0.3, k=1.0)
    hm.blur(1)
    return hm


def swag_panel(W, H, res=0.012):
    hm = HM(W, H, res)
    hm.swag(-W * 0.42, H * 0.82, W * 0.42, H * 0.82, H * 0.5, H * 0.13)
    for sx in (-1, 1):
        hm.blob(sx * W * 0.44, H * 0.82, H * 0.13, k=1.0)
        hm.tube([(sx * W * 0.44, H * 0.75), (sx * W * 0.46, H * 0.2)], H * 0.05, H * 0.02, k=1.0)
        hm.blob(sx * W * 0.46, H * 0.16, H * 0.05, k=1.0)
    hm.blur(1)
    return hm


def mascaron(W, H, res=0.01):
    """Lion/garland head-ish boss for the corner arch keystone: rounded mass + mane leaves."""
    hm = HM(W, H, res)
    for i in range(11):
        a = math.pi * (-0.1 + 1.2 * i / 10)
        hm.leaf(0, H * 0.5, a, W * 0.45, W * 0.07, curl=0.6, k=0.8)
    hm.fill_ellipse(0, H * 0.5, W * 0.22, H * 0.3, 0.03, dome=0.05)
    hm.blob(-W * 0.08, H * 0.58, W * 0.035, k=-0.6, base=0.0, mode='add')
    hm.blob(W * 0.08, H * 0.58, W * 0.035, k=-0.6, base=0.0, mode='add')
    hm.tube([(0, H * 0.55), (0, H * 0.4)], W * 0.04, W * 0.05, k=1.0, base=0.06)
    hm.tube([(-W * 0.07, H * 0.32), (0, H * 0.28), (W * 0.07, H * 0.32)], W * 0.018, k=1.0, base=0.04)
    hm.blur(1)
    return hm
