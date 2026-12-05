"""Houses: yellow boxes in the blocks of your drawing, as many as picture 2 shows.

  along every road   houses face the street on both sides, a few metres back from the kerb
  inside big blocks  more houses, turned to the nearest street
  density            from picture 2 (its roofs): packed in Centro, sparse on the hills
  kinds              Centro: 3-6 storeys, deep and wide; Vedado: 2-4 storeys and the odd
                     tower; elsewhere 1-2 storey houses; the industrial zone: big sheds
  never              on a road, in the sea, on a slope too steep to build on, at the airport
                     or in the CENTRO plaza

Reads data/terrain.bin, data/roads.json, the two pictures.
Writes data/houses.json: [x, z, base_y, width, depth, height, angle] per house, in metres.
"""
import json, os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from masks import road_masks
from land import land_mask
from world import M_PER_PX, ROAD_HALF_M, SIDEWALK_M

W, H = 1672, 941
M = M_PER_PX                                    # metres per pixel (world.py)
HALF = ROAD_HALF_M
SIDEWALK = SIDEWALK_M                           # the pavement each side of a road
SEED = 1970
MAX_SLOPE = 0.32                                # rise over run under a house


def zone(x, y):
    if x > 1330 and 200 < y < 480: return 'industrial'
    if 640 < x < 930 and 260 < y < 560: return 'centro'
    if 290 < x < 640 and 240 < y < 460: return 'vedado'
    return 'town'


def size_for(kind, rng):
    """width (along the street), depth, storeys"""
    if kind == 'industrial': return rng.uniform(30, 65), rng.uniform(24, 42), 0
    if kind == 'centro': return rng.uniform(18, 32), rng.uniform(18, 28), int(rng.integers(4, 8))
    if kind == 'vedado':
        if rng.random() < 0.05: return rng.uniform(22, 32), rng.uniform(22, 30), int(rng.integers(10, 17))
        return rng.uniform(15, 24), rng.uniform(14, 21), int(rng.integers(3, 6))
    return rng.uniform(12, 18), rng.uniform(11, 16), int(rng.integers(1, 4))


def build():
    rng = np.random.default_rng(SEED)
    h = (np.fromfile('data/terrain.bin', '<u2').astype(float) / 100 - 50).reshape(H, W)
    land = land_mask()
    _, white, _, _ = road_masks()
    lab, _ = ndi.label(white)
    no_build = np.isin(lab, [lab[130, 1250], lab[450, 797]]) & (lab > 0)    # airport, plaza
    allowed = white & land & ~no_build & (ndi.distance_transform_edt(land) > 3)

    # density from picture 2's roofs and walls
    ref = np.asarray(Image.open('source/reference.webp').convert('RGB')).astype(np.int16)
    r, g, b = ref[..., 0], ref[..., 1], ref[..., 2]
    roofs = ((r > 105) & (r > g + 22) & (r > b + 38)) | ((r + g + b > 480) & (np.ptp(ref, -1) < 40))
    dens = ndi.gaussian_filter(roofs.astype(float), 7)
    dens = np.clip(dens / np.percentile(dens[allowed], 90), 0, 1)

    gy, gx = np.gradient(h, M)
    slope = np.hypot(gx, gy)

    roads = json.load(open('data/roads.json'))['roads']
    # dense road points: position, half width, direction
    P, HW, ANG = [], [], []
    for rd in roads:
        p = np.asarray(rd['pts'], float)
        for a, bb in zip(p[:-1], p[1:]):
            n = max(1, int(np.hypot(*(bb - a)) / 0.5))
            ang = np.arctan2(bb[1] - a[1], bb[0] - a[0])
            for t in range(n):
                P.append(a + (bb - a) * t / n); HW.append(HALF[rd['kind']]); ANG.append(ang)
    P = np.asarray(P); HW = np.asarray(HW); ANG = np.asarray(ANG)
    tree = cKDTree(P)

    occ = np.zeros((H, W), bool)                 # ground already taken by a house (+ its gap)
    houses = []

    def footprint(cx, cy, w, d, ang, grow=0.0):
        """pixels covered by a w x d (metres) box at (cx, cy) px turned by ang"""
        rad = (np.hypot(w, d) / 2 + grow) / M + 1
        x0, x1 = int(max(cx - rad, 0)), int(min(cx + rad + 1, W))
        y0, y1 = int(max(cy - rad, 0)), int(min(cy + rad + 1, H))
        yy, xx = np.mgrid[y0:y1, x0:x1]
        u = ((xx - cx) * np.cos(ang) + (yy - cy) * np.sin(ang)) * M
        v = (-(xx - cx) * np.sin(ang) + (yy - cy) * np.cos(ang)) * M
        inside = (np.abs(u) <= w / 2 + grow) & (np.abs(v) <= d / 2 + grow)
        return yy[inside], xx[inside]

    def corners(cx, cy, w, d, ang):
        c, s = np.cos(ang), np.sin(ang)
        out = []
        for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            u, v = su * w / 2 / M, sv * d / 2 / M
            out.append((cx + u * c - v * s, cy + u * s + v * c))
        return np.asarray(out)

    def try_place(cx, cy, w, d, storeys, ang, kind):
        if not (5 < cx < W - 5 and 5 < cy < H - 5): return False
        cs = corners(cx, cy, w, d, ang)
        pts = np.vstack([cs, [[cx, cy]]])
        if (pts[:, 0] < 1).any() or (pts[:, 0] > W - 2).any() or (pts[:, 1] < 1).any() or (pts[:, 1] > H - 2).any():
            return False
        ix, iy = pts[:, 0].astype(int), pts[:, 1].astype(int)
        if not allowed[iy, ix].all(): return False
        if slope[iy, ix].max() > MAX_SLOPE: return False
        # clear of every road: each corner and the middle stay off the carriageway + a kerb
        dist, j = tree.query(pts)
        if ((dist * M - HW[j]) < SIDEWALK + 0.6).any(): return False      # behind the pavement
        fy, fx = footprint(cx, cy, w, d, ang)
        if occ[fy, fx].any(): return False
        gap = 1.5 if kind in ('centro',) else 3.0
        gy_, gx_ = footprint(cx, cy, w, d, ang, grow=gap)
        occ[gy_, gx_] = True
        zs = ndi.map_coordinates(h, [pts[:, 1], pts[:, 0]], order=1)
        base = float(zs.min()) - 0.6                          # sunk a little: never floating
        if kind == 'industrial': height = rng.uniform(10, 16)
        else: height = storeys * 3.9 + rng.uniform(0.3, 1.2)       # Isla Roja's storeys (3.3 to 4.3 m)
        height += float(zs.max() - zs.min())                  # the uphill side still has its full height
        houses.append([round((cx - W / 2) * M, 2), round((cy - H / 2) * M, 2), round(base, 2),
                       round(w, 1), round(d, 1), round(height + 0.6, 1), round(float(ang), 3)])
        return True

    # ---- 1. along every road, both sides ------------------------------------------------------
    order = rng.permutation(len(roads))
    for k in order:
        rd = roads[k]
        p = np.asarray(rd['pts'], float)
        seg = np.hypot(*np.diff(p, axis=0).T); s_ = np.concatenate([[0], np.cumsum(seg)])
        if s_[-1] < 4: continue
        for side in (-1, 1):
            t = rng.uniform(0, 4)
            while t < s_[-1]:
                x = np.interp(t, s_, p[:, 0]); y = np.interp(t, s_, p[:, 1])
                i = min(np.searchsorted(s_, t), len(p) - 1); i = max(i, 1)
                dx, dy = p[i] - p[i - 1]; L = np.hypot(dx, dy) or 1; dx, dy = dx / L, dy / L
                kind = zone(x, y)
                w, d, st = size_for(kind, rng)
                dn = dens[int(y), int(x)]
                keep = (rng.random() < 0.8) if kind == 'centro' else (rng.random() < 0.6) if kind == 'industrial' else rng.random() < 0.12 + 0.55 * dn
                setback = {'centro': 0.7, 'industrial': 6.0}.get(kind, rng.uniform(2, 5))
                off = (HALF[rd['kind']] + SIDEWALK + setback + d / 2) / M
                cx, cy = x - dy * off * side, y + dx * off * side
                if keep and try_place(cx, cy, w, d, st, np.arctan2(dy, dx), kind):
                    t += (w + (2.5 if kind == 'centro' else rng.uniform(6, 14))) / M
                else:
                    t += 5.0 / M

    # ---- 2. inside the bigger blocks ----------------------------------------------------------
    cand = np.argwhere(allowed & (occ == 0))
    rng.shuffle(cand)
    for (cy, cx) in cand[:120000]:
        if occ[cy, cx]: continue
        kind = zone(cx, cy)
        if kind == 'industrial': continue
        if rng.random() > dens[cy, cx] * (0.45 if kind == 'centro' else 0.22): continue
        dist, j = tree.query([cx, cy])
        if dist * M < 22: continue                            # the street front is done already
        w, d, st = size_for(kind, rng)
        try_place(cx + rng.uniform(-0.5, 0.5), cy + rng.uniform(-0.5, 0.5), w, d, st,
                  ANG[j] + rng.normal(0, 0.05), kind)

    json.dump({'houses': houses, 'format': 'x, z, base_y, width, depth, height, angle (metres, radians)'},
              open('data/houses.json', 'w'), separators=(',', ':'))
    dbg = (np.asarray(Image.open('source/roads.webp').convert('RGB')) // 2).copy()
    dbg[occ] = (240, 210, 40)
    Image.fromarray(dbg).save('tools/debug/houses.png')
    print('houses', len(houses))


if __name__ == '__main__':
    build()
