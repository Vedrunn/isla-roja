"""Bake the island height map.

The roads you drew decide where the hills go: every hill grows in the ground *between* roads,
so the roads run round the hills and through the valleys and saddles, never over a summit.

  coast      cliffs most of the way round, beaches in the west and south-west
  lift       the whole island stands up out of the sea and rises inland, more in some regions
  rolling    long low swells everywhere
  mountains  big masses that fill the large blocks the roads ring (Monte Verde, Cerro, ...)
  knolls     hundreds of small hills of different kinds (domes, ridges, mesas, crags)
  flats      the airport inside the north-east loop (dead flat), the port (nearly flat)
  roads      levelled kerb to kerb, each on an easy grade along its length

Coordinates here are pixels of the source pictures (1672 x 941).
Output: data/terrain.bin (uint16, metres = value / 100 - 50), data/terrain.json
"""
import json, os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from land import land_mask
from masks import road_masks

W, H = 1672, 941
M_PER_PX = 3550 / 1640                     # the island spans ~1640 px: 3.55 km
ROAD_HALF_M = {'main': 11.0, 'side': 7.5}    # 22 m and 15 m: two wide lanes each
SIDEWALK_M = 3.0                             # the pavement each side (kerb and setts), level with the road
SEED = 1972

# ---- mountain masses: (x, y, radius_x, radius_y, peak_m, reach_px, style) -------------------
# A mass rises with the distance from the nearest road (or the sea), so it fills the block
# the roads ring and peaks along its middle. reach = how far from the road it takes to top out.
MOUNTAINS = [
    (500, 150, 210, 115, 235, 75, 'ridge'),    # Monte Verde, west
    (800, 105, 175, 105, 300, 80, 'ridge'),    # Monte Verde, the radio-tower peak
    (955, 135, 120, 85, 190, 60, 'ridge'),     # Monte Verde, east shoulder
    (1565, 135, 105, 95, 135, 55, 'crag'),      # hills east of the airport
    (1290, 30, 230, 30, 30, 25, 'dome'),       # coastal downs north of the airport
    (760, 655, 205, 125, 50, 80, 'dome'),      # La Vibora: drivable, gentle
    (995, 665, 75, 125, 40, 58, 'dome'),       # the long hill between La Vibora and Cerro: drivable
    (1165, 645, 150, 120, 58, 72, 'dome'),     # Cerro: a big smooth dome a car can climb
    (1105, 445, 95, 68, 80, 45, 'crag'),       # El Morro headland (no roads: rises from the sea)
    (1530, 745, 68, 50, 62, 35, 'crag'),       # the islet
]

# ---- regional lift (on top of the general lift): soft ellipses -------------------------------
LIFT = [
    (650, 200, 520, 200, 26),    # the north stands high: Monte Verde's foothills
    (420, 380, 260, 170, 14),    # Vedado / Miramar upland
    (850, 650, 330, 170, 16),    # the south
    (1170, 640, 200, 160, 18),   # Cerro
    (1300, 120, 280, 140, 20),   # the airport tableland
    (800, 420, 170, 120, -8),    # Centro sits lower, falling to the bay
    (1450, 380, 260, 150, -12),  # the port is low
    # town districts stand higher as a whole, streets and all (no separate bumps: houses go here)
    (420, 330, 150, 95, 26),     # Vedado heights
    (290, 470, 130, 90, 20),     # Miramar
    (130, 470, 85, 75, 18),      # the west point
    (470, 600, 130, 55, 12),     # behind Playa del Este
    (990, 430, 65, 100, 16),     # the bay-side block east of Centro
    (600, 260, 120, 45, 16),     # under Monte Verde, north of Centro
]
DRIVABLE = lambda x, y: (y > 540 and 560 < x < 1300)   # La Vibora, the ridge, Cerro
FOOT = 0.3        # a road next to a mountain mass sits this far up its slope, not at its foot

# steepest ground allowed (rise over run): nothing on the island is steeper than this
MAX_GRADE = 0.25                                                   # towns, country, small hills
MAX_GRADE_MOUNTAIN = 1.1                                           # the mountains: steep, rocky upper slopes
MAX_GRADE_DRIVABLE = 0.16                                          # La Vibora, the ridge, Cerro

BEACHES = [(330, 625, 240, 95), (95, 500, 80, 90)]     # Playa del Este, the west point


def fbm(shape, seed, octaves=5, base=64, gain=0.5):
    rng = np.random.default_rng(seed)
    out = np.zeros(shape); amp, total = 1.0, 0.0
    for o in range(octaves):
        cell = max(2, base >> o)
        g = rng.standard_normal((shape[0] // cell + 3, shape[1] // cell + 3))
        out += ndi.zoom(g, cell, order=3)[: shape[0], : shape[1]] * amp
        total += amp; amp *= gain
    return out / total

def sstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def ellipse(xx, yy, cx, cy, rx, ry, warp=None):
    dx, dy = (xx - cx) / rx, (yy - cy) / ry
    if warp is not None: dx = dx + warp[0] / rx; dy = dy + warp[1] / ry
    return 1 - sstep(0.55, 1.0, np.sqrt(dx * dx + dy * dy))


def load_roads(path='data/roads.json'):
    roads = json.load(open(path))['roads']
    centre = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(centre)
    for r in roads: dr.line([tuple(p) for p in r['pts']], fill=255, width=1)
    return roads, np.asarray(centre) > 0

def component_at(mask, x, y, grow):
    lab, _ = ndi.label(mask)
    comp = ndi.binary_fill_holes(lab == lab[y, x])
    return ndi.binary_dilation(comp, iterations=grow) if grow else comp


def bake():
    rng = np.random.default_rng(SEED)
    yy, xx = np.mgrid[0:H, 0:W].astype(float)

    # ---------------- land, with a ragged coast where the picture crops the island -----------
    land = land_mask()
    wav = lambda n, cell: ndi.zoom(rng.standard_normal(n // cell + 3), cell, order=3)[:n]
    top = 16 + 10 * wav(W, 40) + 4 * wav(W, 9)
    right = 14 + 9 * wav(H, 40) + 3 * wav(H, 9)
    land &= ~(yy < top[None, :]) & ~(xx > W - right[:, None])
    land = ndi.gaussian_filter(land.astype(float), 2.5) > 0.5
    land = ndi.binary_fill_holes(land)
    d_in = ndi.distance_transform_edt(land)
    d_out = ndi.distance_transform_edt(~land)

    drawn, centre = load_roads()                       # your roads: they ring the mountains
    d_road = ndi.distance_transform_edt(~centre)
    d_free = np.minimum(d_road, d_in * 1.3)          # room to grow: away from roads and sea
    roads, centre_all = drawn, centre
    d_all = ndi.distance_transform_edt(~centre_all)

    # ---------------- the airport: the block inside the north-east loop, plus its ring road --
    _, white, _, _ = road_masks()
    airport_core = component_at(white, 1250, 130, 0)
    airport = ndi.binary_dilation(airport_core, iterations=16) & land     # the ring road too
    d_air = ndi.distance_transform_edt(~airport)
    port = (component_at(white, 1500, 330, 10) | ((xx > 1330) & (yy > 330) & (yy < 610))) & land
    d_port = ndi.distance_transform_edt(~port)

    warp = (fbm((H, W), 1, base=128) * 45, fbm((H, W), 2, base=128) * 45)

    # ---------------- coast: cliffs, except on the beaches ------------------------------------
    beach = np.zeros((H, W))
    for (cx, cy, rx, ry) in BEACHES: beach = np.maximum(beach, ellipse(xx, yy, cx, cy, rx, ry, warp))
    cliff_h = 7 + 13 * sstep(-0.6, 0.8, fbm((H, W), 3, octaves=3, base=50))   # 7..20 m bluffs
    cliff_run = 5 + 4 * sstep(-0.5, 0.5, fbm((H, W), 4, octaves=2, base=30))  # px to the top
    coast = (cliff_h * sstep(0, 1, d_in / cliff_run)) * (1 - beach) + (2.5 * sstep(0, 45, d_in)) * beach

    # ---------------- lift: up out of the sea, higher inland and in some regions -------------
    inland = sstep(8, 110, d_in)
    lift = 12 * inland
    for (cx, cy, rx, ry, m) in LIFT: lift += m * ellipse(xx, yy, cx, cy, rx * 1.6, ry * 1.6, warp) * inland
    lift += fbm((H, W), 5, octaves=3, base=260) * 9 * inland

    # ---------------- rolling swells ----------------------------------------------------------
    wx, wy = fbm((H, W), 6, base=90) * 30, fbm((H, W), 7, base=90) * 30
    rolling = ndi.map_coordinates(fbm((H, W), 8, octaves=5, base=90),
                                  [np.clip(yy + wy, 0, H - 1), np.clip(xx + wx, 0, W - 1)], order=1)
    rolling = (rolling * 8 + fbm((H, W), 9, octaves=2, base=48) * 0.8) * inland

    # ---------------- mountain masses ---------------------------------------------------------
    ridged = 1 - np.abs(fbm((H, W), 11, octaves=5, base=70)) * 2.0
    ridged2 = 1 - np.abs(fbm((H, W), 12, octaves=4, base=26)) * 2.0
    crag = fbm((H, W), 13, octaves=4, base=14)
    ridged = ndi.gaussian_filter(ridged, 3.5)          # big forms, no speckle
    mountains = np.zeros((H, W))
    for (cx, cy, rx, ry, peak, reach, style) in MOUNTAINS:
        zone = ellipse(xx, yy, cx, cy, rx, ry, warp)
        rise = sstep(3, reach, d_free) ** 0.85                # 0 at the road, 1 deep in the block
        rise = FOOT * sstep(0, 25, d_in) + (1 - FOOT) * rise   # the road rides up on the foot
        if style == 'ridge': tex = 0.6 + 0.38 * ridged + 0.05 * ridged2          # long clean ridges
        elif style == 'crag': tex = 0.66 + 0.3 * ridged + 0.07 * ridged2
        else: tex = 0.92 + 0.08 * ndi.gaussian_filter(ridged, 6)  # dome: smooth
        mountains = np.maximum(mountains, peak * zone * rise * np.clip(tex, 0.2, 1.3))

    # ---------------- knolls: lots of small hills, never on a road ----------------------------
    knolls = np.zeros((H, W))
    # town blocks are for houses: knolls only in the country (outside the drawn blocks) and on
    # the big hills
    hill_zone = np.zeros((H, W))
    for (cx, cy, rx, ry, peak, reach, style) in MOUNTAINS:
        if peak >= 50: hill_zone = np.maximum(hill_zone, ellipse(xx, yy, cx, cy, rx, ry, warp))
    _, white_, _, _ = road_masks()
    town = ndi.binary_dilation(white_, iterations=4) & (hill_zone < 0.35)
    cand = np.argwhere(land & ~town & (hill_zone > 0.15) & (d_all > 10) & (d_in > 14) & (d_air > 25) & (d_port > 15))
    rng.shuffle(cand)
    placed = []
    for (cy, cx) in cand:
        if len(placed) >= 320: break
        room = min(d_all[cy, cx], d_in[cy, cx] * 1.3)
        if any((cx - px) ** 2 + (cy - py) ** 2 < (pr * 1.1) ** 2 for px, py, pr in placed): continue
        r = min(room * 1.25, rng.uniform(9, 55))
        if r < 7: continue
        if mountains[cy, cx] > 35: continue          # the mountains themselves carry no clutter
        kind = rng.choice(['dome', 'dome', 'dome', 'ridge', 'ridge'])
        if DRIVABLE(cx, cy): continue                 # La Vibora / Cerro: smooth, no lumps
        hgt = rng.uniform(3, 12) * (r / 40) ** 0.8
        ang = rng.uniform(0, np.pi)
        x0, x1 = int(max(cx - r * 2.6, 0)), int(min(cx + r * 2.6, W))
        y0, y1 = int(max(cy - r * 2.6, 0)), int(min(cy + r * 2.6, H))
        X, Y = xx[y0:y1, x0:x1] - cx, yy[y0:y1, x0:x1] - cy
        u = X * np.cos(ang) + Y * np.sin(ang); v = -X * np.sin(ang) + Y * np.cos(ang)
        if kind == 'ridge': rr = np.sqrt((u / (r * 2.2)) ** 2 + (v / (r * 0.7)) ** 2)
        else: rr = np.sqrt((u / r) ** 2 + (v / (r * rng.uniform(0.7, 1.0))) ** 2)
        shape = np.clip(1 - rr, 0, 1)
        if DRIVABLE(cx, cy): hgt = min(hgt, r * M_PER_PX * 0.22)   # <= ~30 % slopes
        if kind == 'mesa': shape = np.clip(shape * 2.4, 0, 1)                 # flat top, steep sides
        elif kind == 'crag': shape = shape ** 1.6 * (1 + 0.35 * crag[y0:y1, x0:x1])
        else: shape = shape * shape * (3 - 2 * shape)
        knolls[y0:y1, x0:x1] = np.maximum(knolls[y0:y1, x0:x1], hgt * shape)
        placed.append((cx, cy, r))
    # no cut-off at the roads: where a knoll's skirt reaches a road, the road goes up with it
    knolls *= sstep(4, 14, d_in) * (1 - town)

    # La Vibora, the ridge and Cerro: smooth, rounded, drivable (no small lumps at all)
    dv = ndi.gaussian_filter(((yy > 540) & (xx > 560) & (xx < 1300)).astype(float), 20)
    mountains = mountains * (1 - dv) + ndi.gaussian_filter(mountains, 7) * dv
    rolling = rolling * (1 - dv) + ndi.gaussian_filter(rolling, 10) * dv

    height = coast + lift + rolling + mountains + knolls

    # residential districts: smooth ground for the houses, long easy slopes, no lumps
    tw = ndi.gaussian_filter(town.astype(float), 10) * sstep(6, 30, d_in)
    smooth_h = ndi.gaussian_filter(height, 14)
    height = height * (1 - tw * 0.92) + smooth_h * tw * 0.92

    # ---------------- the port: nearly flat, low ----------------------------------------------
    pw = (1 - sstep(0, 22, d_port)) * 0.9
    height = height * (1 - pw) + (6 + rolling * 0.15) * pw

    # ---------------- the airport: dead flat tableland ----------------------------------------
    air_h = float(np.round(np.median(height[airport]) + 6))
    aw = 1 - sstep(0, 30, d_air)
    height = height * (1 - aw) + air_h * aw

    # ---------------- sea: keep the shore crisp, seabed falls away -----------------------------
    # smooth the whole island once more, inland (the cliffs at the shore stay crisp)
    sm = sstep(6, 25, d_in)
    height = height * (1 - sm) + ndi.gaussian_filter(height, 5) * sm
    height = ndi.gaussian_filter(height, 1.5)
    height = np.where(land, np.maximum(height, 0.8), -np.minimum(1.5 + d_out * 0.45, 32))

    # no hill steeper than its cap: tops come down to the slope the cap allows, then rounded off
    mv = ellipse(xx, yy, 730, 120, 430, 150, warp)                # Monte Verde
    for (cx, cy, rx, ry) in [(1565, 135, 120, 110), (1105, 445, 110, 80), (1530, 745, 80, 60)]:   # NE hills, El Morro, the islet
        mv = np.maximum(mv, ellipse(xx, yy, cx, cy, rx, ry, warp))
    cap = MAX_GRADE + (MAX_GRADE_MOUNTAIN - MAX_GRADE) * mv
    cap = cap * (1 - dv) + MAX_GRADE_DRIVABLE * dv
    free = land & (d_in > 10) & (d_air > 2)                       # the cliffs at the shore stay
    height = limit_slope(height, cap * 0.9, free, lower=True)
    sm2 = sstep(10, 25, d_in)
    height = height * (1 - sm2) + ndi.gaussian_filter(height, 3) * sm2

    height = flatten_roads(height, land, roads, airport, air_h)

    # the banks beside the roads too: cut back where the ground rises too steeply off a road,
    # filled where it drops away under one (the road itself keeps its level)
    near_road = np.zeros((H, W), bool)                            # the carriageway and its sidewalks + 1 m
    beyond = np.full((H, W), 1e9)                                 # metres past the nearest sidewalk's outer edge
    for kind in ('main', 'side'):
        img = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(img)
        for r in roads:
            if r['kind'] == kind: dr.line([tuple(p) for p in r['pts']], fill=255, width=1)
        dk = ndi.distance_transform_edt(np.asarray(img) == 0) * M_PER_PX - ROAD_HALF_M[kind] - SIDEWALK_M
        near_road |= dk < 1
        beyond = np.minimum(beyond, dk)
    # beside a road the bank is a gentle grassy slope, even up in the mountains; it steepens to the mountain's own grade 30 m out
    BANK = 0.4
    cap = np.minimum(cap, BANK + (cap - BANK) * sstep(0, 30, beyond))
    # (round the airport too: only the airfield itself stays as it is, its edges ease down like any other bank)
    d_core = ndi.distance_transform_edt(~airport_core)
    free = land & (d_in > 10) & ~near_road & (d_core > 1)
    height = limit_slope(height, cap, free, lower=True)
    height = limit_slope(height, cap, free, lower=False)

    np.round((height + 50) * 100).clip(0, 65535).astype('<u2').tofile('data/terrain.bin')
    meta = {
        'cols': W, 'rows': H, 'metresPerSample': M_PER_PX, 'metresPerPixel': M_PER_PX,
        'imageSize': [W, H], 'widthM': (W - 1) * M_PER_PX, 'depthM': (H - 1) * M_PER_PX,
        'maxHeight': float(height.max()), 'minHeight': float(height.min()), 'airportHeight': air_h,
        'encoding': 'uint16: metres = value / 100 - 50',
    }
    json.dump(meta, open('data/terrain.json', 'w'), indent=1)
    debug_picture(height, land)
    print({k: meta[k] for k in ('maxHeight', 'airportHeight')}, 'knolls', len(placed))


def limit_slope(h, cap, free, lower=True, iters=900):
    """Make every free pixel within cap (rise over run) of its eight neighbours: lower=True
    cuts the ground down (hilltops, banks above a road), lower=False builds it up (banks below
    a road). Pixels outside free never change but still count as neighbours, except the sea."""
    h = h.copy()
    step = cap * M_PER_PX
    big = 1e6 if lower else -1e6
    shifts = [(-1, 0, 1), (1, 0, 1), (0, -1, 1), (0, 1, 1),
              (-1, -1, 1.4142), (-1, 1, 1.4142), (1, -1, 1.4142), (1, 1, 1.4142)]
    for it in range(iters):
        ref = np.where(free | (h > 0), h, big)        # the sea floor never pulls anything
        best = np.full_like(h, big)
        for dy, dx, d in shifts:
            n = np.roll(np.roll(ref, dy, 0), dx, 1)
            best = np.minimum(best, n + step * d) if lower else np.maximum(best, n - step * d)
        new = np.minimum(h, best) if lower else np.maximum(h, best)
        new = np.where(free, new, h)
        if np.abs(new - h).max() < 0.01: h = new; break
        h = new
    print('  slope cap', 'down' if lower else 'up', 'settled after', it + 1, 'passes')
    return h


def flatten_roads(height, land, roads, airport, air_h):
    """Each road gets a smooth height profile along its length; the ground is set to it from
    kerb to kerb and blended back into the slopes beside it. On the airport ring: dead flat."""
    P, HW = [], []
    for r in roads:
        p = np.asarray(r['pts'], float)
        seg = np.hypot(*np.diff(p, axis=0).T); s_ = np.concatenate([[0], np.cumsum(seg)])
        n = max(2, int(s_[-1] / 0.5) + 1); t = np.linspace(0, s_[-1], n)
        q = np.stack([np.interp(t, s_, p[:, 0]), np.interp(t, s_, p[:, 1])], 1)
        P.append(q); HW.append(np.full(n, (ROAD_HALF_M[r['kind']] + SIDEWALK_M) / M_PER_PX))
    P = np.concatenate(P); HW = np.concatenate(HW)
    tree = cKDTree(P)
    yy, xx = np.nonzero(np.ones((H, W), bool))
    dist, j = tree.query(np.stack([xx, yy], 1).astype(float), distance_upper_bound=22)

    # the road surface: one height field over the whole network (every road and every junction), smoothed only inside it, so two
    # roads that meet are at the same height where they meet, and each is level from kerb to kerb
    corr = np.zeros((H, W))
    okc = np.isfinite(dist)
    corr[yy[okc], xx[okc]] = (dist[okc] <= HW[j[okc]] + 1.5).astype(float)
    F = ndi.gaussian_filter(height, 4)
    wsum = np.maximum(ndi.gaussian_filter(corr, 2.5), 1e-6)
    for _ in range(40):
        F = np.where(corr > 0, ndi.gaussian_filter(F * corr, 2.5) / wsum, F)
    F = np.where(airport & (corr > 0), air_h, F)
    for _ in range(6):                                  # and the airport ring eases into the roads off it
        F = np.where((corr > 0) & ~airport, ndi.gaussian_filter(F * corr, 2.5) / wsum, F)
    Z = np.maximum(ndi.map_coordinates(F, [P[:, 1], P[:, 0]], order=1, mode='nearest'), 1.5)
    ok = np.isfinite(dist)
    out = height.copy()
    di, ji = dist[ok], j[ok]; hw = HW[ji]
    tt = np.clip((di - hw - 0.8) / 14.0, 0, 1); tt = tt * tt * (3 - 2 * tt)
    out[yy[ok], xx[ok]] = Z[ji] * (1 - tt) + height[yy[ok], xx[ok]] * tt
    near = np.zeros((H, W)); near[yy[ok], xx[ok]] = np.clip(1 - (di - hw) / 6.0, 0, 1)
    soft = ndi.gaussian_filter(out, 3.5)
    out = soft * near + out * (1 - near)
    return np.where(land | (near > 0), out, height)


def debug_picture(height, land):
    gy, gx = np.gradient(height)
    shade = np.clip(0.62 - (gx - gy) * 0.18, 0, 1)
    t = np.clip(height / 220, 0, 1)
    rgb = np.zeros((H, W, 3))
    rgb[..., 0] = (0.22 + 0.35 * t) * shade
    rgb[..., 1] = (0.55 + 0.25 * t) * shade
    rgb[..., 2] = (0.18 + 0.2 * t) * shade
    rgb[~land] = (0.15, 0.35, 0.7)
    Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save('tools/debug/terrain.png')


if __name__ == '__main__':
    bake()
