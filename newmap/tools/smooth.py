"""Roads: the sharp bends rounded off, and the streets that stop short of a road joined to it.

  bends    every corner inside one road (more than SHARP degrees) becomes a curve: a quadratic Bezier from a point before the
           corner, through towards it, to a point after it, as wide as a turn of RADIUS metres would take (but never more than
           SHARE of the two straight pieces either side, so two bends one after the other never overlap)
  joins    a street whose end the drawing left short of a road runs on to it (JOIN)
  ends     a street that ended on another road (on its line, not at its end) still ends on it once that road is curved
  kept     the roads round the Capitolio (the game rebuilds those: src/nmcapitolio.js matches their points), and every corner
           where one of them meets another road, stay as traced

Run after bay.py (it writes data/roads.json): python tools/smooth.py, from newmap/. Reads and writes data/roads.json, so run it once
on bay.py's output (a second run finds no sharp corners left and changes little).
"""
import json, math
from world import M_PER_PX

SHARP = 9.0                                  # degrees: gentler turns stay as they are
RADIUS = {'main': 45.0, 'side': 26.0}        # metres
SHARE = 0.45                                 # at most this much of each straight piece goes into one bend
STEP_DEG = 9.0                               # one curve point every this many degrees of turn
KEEP = {10, 234, 238, 317, 418, 492, 668, 670}
JOIN = {725: [327.9, 387.2]}                 # (the street south-west of the Calzada de 10 de Octubre, at its label)


def seg_near(p, a, b):
    ex, ey = b[0] - a[0], b[1] - a[1]; L = ex * ex + ey * ey
    t = 0.0 if L == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / L))
    q = (a[0] + ex * t, a[1] + ey * t)
    return math.hypot(q[0] - p[0], q[1] - p[1]), q


def poly_near(p, pts):
    best = (math.inf, None)
    for a, b in zip(pts[:-1], pts[1:]):
        d = seg_near(p, a, b)
        if d[0] < best[0]: best = d
    return best


def smooth(pts, kind, frozen):
    if len(pts) < 3: return pts
    R = RADIUS[kind] / M_PER_PX
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, v, b = pts[i - 1], pts[i], pts[i + 1]
        l0, l1 = math.hypot(v[0] - a[0], v[1] - a[1]), math.hypot(b[0] - v[0], b[1] - v[1])
        if l0 < 1e-6 or l1 < 1e-6 or frozen(v): out.append(v); continue
        d0 = ((v[0] - a[0]) / l0, (v[1] - a[1]) / l0); d1 = ((b[0] - v[0]) / l1, (b[1] - v[1]) / l1)
        th = math.acos(max(-1.0, min(1.0, d0[0] * d1[0] + d0[1] * d1[1])))
        if math.degrees(th) < SHARP: out.append(v); continue
        # the straight piece before is shared with the bend at its other end, unless that end is the road's own end
        s0 = 0.9 if i - 1 == 0 else SHARE; s1 = 0.9 if i + 1 == len(pts) - 1 else SHARE
        t = min(R * math.tan(min(th, math.radians(170)) / 2), l0 * s0, l1 * s1)
        p1 = (v[0] - d0[0] * t, v[1] - d0[1] * t); p2 = (v[0] + d1[0] * t, v[1] + d1[1] * t)
        n = max(2, math.ceil(math.degrees(th) / STEP_DEG))
        for k in range(n + 1):
            u = k / n
            out.append([(1 - u) ** 2 * p1[0] + 2 * u * (1 - u) * v[0] + u * u * p2[0], (1 - u) ** 2 * p1[1] + 2 * u * (1 - u) * v[1] + u * u * p2[1]])
    out.append(pts[-1])
    # no two points on top of each other
    clean = [out[0]]
    for p in out[1:]:
        if math.hypot(p[0] - clean[-1][0], p[1] - clean[-1][1]) > 0.05: clean.append(p)
    if len(clean) == 1: clean.append(out[-1])
    return [[round(x, 2), round(y, 2)] for x, y in clean]


def main():
    data = json.load(open('data/roads.json'))
    roads = data['roads']
    for i, p in JOIN.items():
        if roads[i]['pts'][-1] != p: roads[i]['pts'].append(p)
    orig = [[tuple(p) for p in r['pts']] for r in roads]

    # the ends that sit on another road's line (not at that road's ends): they follow it when it is curved
    ties = []
    for i, r in enumerate(orig):
        if i in KEEP or len(r) < 2: continue
        for e in (0, -1):
            p = r[e]
            for j, s in enumerate(orig):
                if j == i or len(s) < 2: continue
                d, _ = poly_near(p, s)
                if d < 1.0 and min(math.hypot(p[0] - s[0][0], p[1] - s[0][1]), math.hypot(p[0] - s[-1][0], p[1] - s[-1][1])) > 0.75:
                    ties.append((i, e, j)); break

    keep_pts = [p for k in KEEP for p in orig[k]]
    near_keep = lambda v: any(abs(v[0] - q[0]) < 4 and abs(v[1] - q[1]) < 4 for q in keep_pts)
    bends = 0
    for i, r in enumerate(roads):
        if i in KEEP: continue
        before = len(r['pts'])
        r['pts'] = smooth([list(p) for p in r['pts']], r['kind'], near_keep)
        bends += len(r['pts']) != before

    moved = 0
    for i, e, j in ties:
        d, q = poly_near(roads[i]['pts'][e], roads[j]['pts'])
        if d > 0.01:
            roads[i]['pts'][e] = [round(q[0], 2), round(q[1], 2)]; moved += 1
    json.dump(data, open('data/roads.json', 'w', newline='\n'), separators=(',', ':'))
    print(f'smooth: {bends} roads curved, {len(JOIN)} joined, {moved} street ends moved onto their curved roads')


if __name__ == '__main__':
    main()
