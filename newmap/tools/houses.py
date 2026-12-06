"""Houses: rows of them along the streets, each facing its street from the back of the pavement, as a town's houses stand.

  along every road   on both sides, the main roads first: a row of houses side by side, their fronts on one line at the back of
                     the pavement and turned to the street (on a curve, each to its own stretch), one depth all along the row, so its
                     back is one line too; in Centro wall to wall, elsewhere with a narrow gap (a passage, a side yard) between them
  rows and gaps      the street front is built up or left open a stretch at a time (60-110 m), never one odd house here and there:
                     packed in Centro, from picture 2's density elsewhere (sparse on the hills)
  nothing behind     no house stands inside a block away from a street: a house is reached from the street it faces
  kinds              Centro: 3-6 storeys, deep; Vedado: 2-4 storeys behind a small front garden, the odd tower; elsewhere 1-2 storey
                     houses; the industrial zone: big sheds set back from the road
  never              on a road or its pavement, in the sea, on a slope too steep to build on, at the airport or in the CENTRO plaza,
                     over another house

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


GAP = {'centro': 0.15, 'vedado': 3.0, 'town': 1.6, 'industrial': 9.0}       # between two houses of a row
SETBACK = {'centro': 0.3, 'vedado': 3.5, 'town': 0.6, 'industrial': 7.0}    # from the back of the pavement to the front wall
DEPTH = {'centro': (18, 26), 'vedado': (14, 20), 'town': (10, 14), 'industrial': (24, 40)}
WIDTH = {'centro': (9, 16), 'vedado': (13, 21), 'town': (8, 13), 'industrial': (30, 60)}
RUN = (60, 110)                                  # metres of street front built up, or left open, at a time


def storeys(kind, rng):
    if kind == 'industrial': return 0
    if kind == 'centro': return int(rng.integers(3, 7))
    if kind == 'vedado': return int(rng.integers(10, 17)) if rng.random() < 0.04 else int(rng.integers(2, 5))
    return int(rng.integers(1, 3))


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
    # dense road points (metres, the pictures' frame): position, half width
    P, HW = [], []
    for rd in roads:
        p = np.asarray(rd['pts'], float) * M
        for a, bb in zip(p[:-1], p[1:]):
            n = max(1, int(np.hypot(*(bb - a)) / 0.5))
            for t in range(n): P.append(a + (bb - a) * t / n); HW.append(HALF[rd['kind']])
        P.append(p[-1]); HW.append(HALF[rd['kind']])
    P = np.asarray(P); HW = np.asarray(HW)
    tree = cKDTree(P)

    def clear_of_roads(pts, margin):
        """every point at least `margin` beyond the pavement of every road"""
        for q in pts:
            for j in tree.query_ball_point(q, 9.5 + SIDEWALK + margin + 0.5):
                if np.hypot(*(P[j] - q)) - HW[j] < SIDEWALK + margin: return False
        return True

    # the houses placed so far: their corners, in a hash of 40 m cells, for the overlap test (separating axes)
    CELL = 40.0
    placed, cells = [], {}
    def rect(cx, cy, w, d, ang):
        c, s = np.cos(ang), np.sin(ang)
        return np.array([[cx + u * c - v * s, cy + u * s + v * c] for u, v in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2))])
    def overlaps(A, B, gap):
        for poly in (A, B):
            for k in range(4):
                e = poly[(k + 1) % 4] - poly[k]; n = np.array([-e[1], e[0]]) / (np.hypot(*e) or 1)
                pa, pb = A @ n, B @ n
                if pa.max() + gap <= pb.min() or pb.max() + gap <= pa.min(): return False
        return True
    def free(R, gap):
        c = R.mean(0); i, j = int(c[0] // CELL), int(c[1] // CELL)
        for a in (-1, 0, 1):
            for bb in (-1, 0, 1):
                for k in cells.get((i + a, j + bb), ()):
                    if overlaps(R, placed[k], gap): return False
        return True

    houses = []
    def try_place(cx, cy, w, d, st, ang, kind):
        """(cx, cy): the house's middle, in metres"""
        R = rect(cx, cy, w, d, ang)
        pts = np.vstack([R, [[cx, cy]], (R[0] + R[1]) / 2])
        px = pts / M
        if (px[:, 0] < 2).any() or (px[:, 0] > W - 3).any() or (px[:, 1] < 2).any() or (px[:, 1] > H - 3).any(): return False
        ix, iy = px[:, 0].astype(int), px[:, 1].astype(int)
        if not allowed[iy, ix].all(): return False
        if slope[iy, ix].max() > MAX_SLOPE: return False
        # its corners and sides clear of every road's pavement (the front a hair behind it, a corner house's side too)
        side = np.vstack([R[k] + (R[(k + 1) % 4] - R[k]) * t for k in range(4) for t in (0.25, 0.5, 0.75)])
        if not clear_of_roads(np.vstack([R, side]), min(0.2, SETBACK[kind] - 0.1)): return False
        if not free(R, GAP[kind] * 0.9): return False
        k = len(placed); placed.append(R)
        c = R.mean(0); cells.setdefault((int(c[0] // CELL), int(c[1] // CELL)), []).append(k)
        zs = ndi.map_coordinates(h, [px[:4, 1], px[:4, 0]], order=1)
        base = float(zs.min()) - 0.6                          # sunk a little: never floating
        if kind == 'industrial': height = rng.uniform(10, 16)
        else: height = st * 3.9 + rng.uniform(0.3, 1.2)       # Isla Roja's storeys (3.3 to 4.3 m)
        height += float(zs.max() - zs.min())                  # the uphill side still has its full height
        houses.append([round(cx - W / 2 * M, 2), round(cy - H / 2 * M, 2), round(base, 2),
                       round(w, 1), round(d, 1), round(height + 0.6, 1), round(float(ang), 3)])
        return True

    # ---- the street fronts: main roads first, the longest first; both sides of each ---------------------------------
    order = sorted(range(len(roads)), key=lambda k: (roads[k]['kind'] != 'main', -sum(np.hypot(*np.diff(np.asarray(roads[k]['pts'], float), axis=0).T))))
    for k in order:
        rd = roads[k]
        p = np.asarray(rd['pts'], float) * M
        seg = np.hypot(*np.diff(p, axis=0).T); s_ = np.concatenate([[0], np.cumsum(seg)])
        if s_[-1] < 12: continue
        half = HALF[rd['kind']]
        def frame(t):
            x = np.interp(t, s_, p[:, 0]); y = np.interp(t, s_, p[:, 1])
            # the street's direction over the house's own width (so on a curve the house turns with its stretch)
            a0, a1 = max(t - 5, 0), min(t + 5, s_[-1])
            dx = np.interp(a1, s_, p[:, 0]) - np.interp(a0, s_, p[:, 0]); dy = np.interp(a1, s_, p[:, 1]) - np.interp(a0, s_, p[:, 1])
            L = np.hypot(dx, dy) or 1
            return x, y, dx / L, dy / L
        for sd in (-1, 1):
            t = 0.0; run_end = -1.0; build_run = False; depth = None; kind0 = None
            while t < s_[-1]:
                x, y, dx, dy = frame(t)
                kind = zone(x / M, y / M)
                if t >= run_end or kind != kind0:                 # a new stretch: built up or open, one depth for its houses
                    run_end = t + rng.uniform(*RUN); kind0 = kind
                    dn = dens[int(np.clip(y / M, 0, H - 1)), int(np.clip(x / M, 0, W - 1))]
                    build_run = rng.random() < {'centro': 0.97, 'industrial': 0.6, 'vedado': 0.35 + 0.6 * dn}.get(kind, 0.12 + 0.75 * dn)
                    depth = rng.uniform(*DEPTH[kind]); setback = SETBACK[kind]
                if not build_run:
                    t = run_end; continue
                w = rng.uniform(*WIDTH[kind])
                # the house's middle: half its width on along the street, its front at the back of the pavement (+ setback)
                xm, ym, dxm, dym = frame(min(t + w / 2, s_[-1]))
                off = half + SIDEWALK + setback + depth / 2
                cx, cy = xm - dym * off * sd, ym + dxm * off * sd
                if try_place(cx, cy, w, depth, storeys(kind, rng), np.arctan2(dym, dxm), kind):
                    t += w + GAP[kind]
                else:
                    t += 2.0

    json.dump({'houses': houses, 'format': 'x, z, base_y, width, depth, height, angle (metres, radians)'},
              open('data/houses.json', 'w'), separators=(',', ':'))
    dbg = (np.asarray(Image.open('source/roads.webp').convert('RGB')) // 2).copy()
    from PIL import ImageDraw
    img = Image.fromarray(dbg); dr = ImageDraw.Draw(img)
    for R in placed: dr.polygon([tuple(q / M) for q in R], fill=(240, 210, 40))
    img.save('tools/debug/houses.png')
    print('houses', len(houses))


if __name__ == '__main__':
    build()
