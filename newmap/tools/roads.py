"""Trace the road strokes of picture 1 into smooth centre lines.

black strokes -> main roads, grey strokes -> side roads.
Output: data/roads.traced.json  {"roads": [{"kind": "main"|"side", "pts": [[px, py], ...]}, ...]}
(pixel coordinates of the pictures; the viewer turns them into metres). bay.py adds the bay's roads to it -> data/roads.json
"""
import json
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from skimage.morphology import skeletonize
from masks import road_masks, DISK

N8 = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

def trace(skel):
    """Skeleton pixels -> list of polylines (each a list of (y, x)) split at junctions/ends."""
    ys, xs = np.nonzero(skel)
    pix = set(zip(ys.tolist(), xs.tolist()))
    nb = {p: [(p[0] + dy, p[1] + dx) for dy, dx in N8 if (p[0] + dy, p[1] + dx) in pix] for p in pix}
    node = {p for p, n in nb.items() if len(n) != 2}
    seen_edges = set()
    lines = []
    def walk(a, b):
        path = [a, b]; prev, cur = a, b
        while cur not in node:
            nxt = [q for q in nb[cur] if q != prev]
            if not nxt: break
            # prefer the 4-neighbour when two candidates (avoids staircase double steps)
            nxt.sort(key=lambda q: abs(q[0] - cur[0]) + abs(q[1] - cur[1]))
            prev, cur = cur, nxt[0]
            path.append(cur)
            if cur == a: break
        return path
    for a in node:
        for b in nb[a]:
            if (a, b) in seen_edges: continue
            path = walk(a, b)
            for i in range(len(path) - 1):
                seen_edges.add((path[i], path[i + 1])); seen_edges.add((path[i + 1], path[i]))
            lines.append(path)
    # loops with no node at all
    left = {p for p in pix if p not in node and all((p, q) not in seen_edges for q in nb[p])}
    while left:
        a = left.pop()
        if not nb[a]: continue
        path = walk(a, nb[a][0])
        for p in path: left.discard(p)
        for i in range(len(path) - 1):
            seen_edges.add((path[i], path[i + 1])); seen_edges.add((path[i + 1], path[i]))
        lines.append(path)
    return lines

def length(pts):
    p = np.asarray(pts, float)
    return float(np.hypot(*np.diff(p, axis=0).T).sum()) if len(p) > 1 else 0.0

def prune(lines, min_spur, rounds=3):
    """Drop short dead-end stubs (skeleton whiskers)."""
    for _ in range(rounds):
        ends = {}
        for l in lines:
            for p in (l[0], l[-1]): ends[p] = ends.get(p, 0) + 1
        # a line end that only this line touches is a dead end (degree computed on endpoints)
        keep = []
        for l in lines:
            dead = (ends[l[0]] == 1) + (ends[l[-1]] == 1)
            if dead and length(l) < min_spur and not (dead == 2 and length(l) >= min_spur * 2.5):
                continue
            keep.append(l)
        lines = merge(keep)
    return lines

def merge(lines):
    """Join lines that meet end to end at a point used by exactly two lines."""
    changed = True
    lines = [list(l) for l in lines]
    while changed:
        changed = False
        ends = {}
        for i, l in enumerate(lines):
            if l[0] == l[-1]: continue
            ends.setdefault(l[0], []).append(i); ends.setdefault(l[-1], []).append(i)
        for p, ids in ends.items():
            if len(ids) == 2 and ids[0] != ids[1]:
                a, b = lines[ids[0]], lines[ids[1]]
                if a[-1] != p: a = a[::-1]
                if b[0] != p: b = b[::-1]
                new = a + b[1:]
                lines = [l for k, l in enumerate(lines) if k not in ids] + [new]
                changed = True
                break
    return lines

def smooth(pts, win, closed=False):
    p = np.asarray(pts, float)
    if len(p) < 4: return p
    k = np.ones(win) / win
    if closed:
        ext = np.concatenate([p[-win:], p, p[:win]])
        out = np.stack([np.convolve(ext[:, i], k, 'same') for i in range(2)], 1)[win:-win]
        return out
    pad = win // 2
    ext = np.concatenate([np.repeat(p[:1], pad, 0), p, np.repeat(p[-1:], pad, 0)])
    out = np.stack([np.convolve(ext[:, i], k, 'valid') for i in range(2)], 1)
    out[0], out[-1] = p[0], p[-1]
    return out

def rdp(p, eps):
    if len(p) < 3: return p
    a, b = p[0], p[-1]
    ab = b - a; L = np.hypot(*ab)
    if L < 1e-9: d = np.hypot(*(p - a).T)
    else: d = np.abs(ab[0] * (p[:, 1] - a[1]) - ab[1] * (p[:, 0] - a[0])) / L
    i = int(np.argmax(d))
    if d[i] > eps:
        return np.concatenate([rdp(p[: i + 1], eps)[:-1], rdp(p[i:], eps)])
    return np.stack([a, b])

def connect_ends(roads, rounds=3):
    """Every loose end is carried on to the nearest road ahead of it (a T-junction, or the
    other half of a road the trace broke in two). Short stubs that reach nothing are dropped."""
    from check_roads import dangling
    for _ in range(rounds):
        pts, owner = [], []
        for i, r in enumerate(roads):
            p = np.asarray(r['pts'], float)
            for a, b in zip(p[:-1], p[1:]):
                n = max(1, int(np.hypot(*(b - a)) // 1))
                for k in range(n): pts.append(a + (b - a) * k / n); owner.append(i)
            pts.append(p[-1]); owner.append(i)
        pts = np.asarray(pts); owner = np.asarray(owner); tree = cKDTree(pts)
        loose = dangling(roads)
        if not loose: break
        drop = set()
        for i, e in loose:
            r = roads[i]; P = r['pts']
            at_start = P[0] == e
            q = np.asarray(P[min(4, len(P) - 1)] if at_start else P[max(-5, -len(P))], float)
            e = np.asarray(e, float); d = e - q; n = np.hypot(*d); d = d / n if n else d
            reach = 50 if r['kind'] == 'main' else 46
            best, bestscore = None, 1e9
            for j in tree.query_ball_point(e, reach):
                if owner[j] == i: continue
                v = pts[j] - e; dist = np.hypot(*v)
                ahead = np.dot(v, d) / dist if dist > 1e-6 else 1.0
                if dist > 10 and ahead < (0.35 if _ < rounds - 1 else -0.3): continue  # ahead (last round: any side)
                score = dist * (2.0 - ahead)
                if score < bestscore: best, bestscore = pts[j], score
            if best is not None:
                b = [round(float(best[0]), 1), round(float(best[1]), 1)]
                if at_start: P.insert(0, b)
                else: P.append(b)
                r['joined'] = True
            elif length(np.asarray(P)) < 25:
                drop.add(i)
        roads = [r for k, r in enumerate(roads) if k not in drop]
    # ease the bend where a road was carried on, keeping its two ends where they are
    for r in roads:
        if not r.pop('joined', False): continue
        p = np.asarray(r['pts'], float)
        seg = np.hypot(*np.diff(p, axis=0).T); s_ = np.concatenate([[0], np.cumsum(seg)])
        t = np.linspace(0, s_[-1], max(2, int(s_[-1]) + 1))
        q = np.stack([np.interp(t, s_, p[:, 0]), np.interp(t, s_, p[:, 1])], 1)
        q = smooth(q, 11); q = rdp(q, 0.5)
        r['pts'] = [[round(float(x), 1), round(float(y), 1)] for x, y in q]
    # easing can pull a road a pixel off an end that was resting on it: put those ends back on
    loose = dangling(roads)
    if loose:
        dp, do = [], []
        for k, o in enumerate(roads):
            p = np.asarray(o['pts'], float)
            for a, b in zip(p[:-1], p[1:]):
                n = max(1, int(np.hypot(*(b - a)) / 0.25))
                for t in range(n): dp.append(a + (b - a) * t / n); do.append(k)
            dp.append(p[-1]); do.append(k)
        dp = np.asarray(dp); do = np.asarray(do); tr = cKDTree(dp)
    for i, e in loose:
        best = None
        for j in sorted(tr.query_ball_point(e, 6.0), key=lambda j: np.hypot(*(dp[j] - e))):
            if do[j] != i: best = dp[j]; break
        if best is not None:
            P = roads[i]['pts']; k = 0 if P[0] == e else -1
            P[k] = [round(float(best[0]), 1), round(float(best[1]), 1)]
    return roads

def build():
    a, white, black, grey = road_masks()
    H, W = black.shape
    out = []
    main_skel = skeletonize(ndi.binary_closing(black, DISK(3)))
    side_skel = skeletonize(ndi.binary_closing(grey, DISK(2)) & ~black)
    main = prune(trace(main_skel), 22)
    side = prune(trace(side_skel), 12)
    # drop short loose bits, but never the short links inside a junction: removing those is
    # what left crossings split into two corners with a hole between them
    def keep_short_links(lines, min_len):
        ends = {}
        for l in lines:
            for p in (l[0], l[-1]): ends[p] = ends.get(p, 0) + 1
        return [l for l in lines if length(l) > min_len or (ends[l[0]] > 1 and ends[l[-1]] > 1)]
    main = merge(keep_short_links(main, 18))
    side = merge(keep_short_links(side, 10))

    # ---- snap dead ends onto the network so junctions really meet ----------------------
    def all_points(groups):
        pts, owner = [], []
        for gi, g in enumerate(groups):
            for li, l in enumerate(g):
                for k, p in enumerate(l):
                    pts.append(p); owner.append((gi, li, k))
        return np.asarray(pts, float), owner

    groups = [main, side]
    pts, owner = all_points(groups)
    tree = cKDTree(pts)
    endpoint_count = {}
    for g in groups:
        for l in g:
            for p in (l[0], l[-1]): endpoint_count[p] = endpoint_count.get(p, 0) + 1
    for gi, g in enumerate(groups):
        reach = 26 if gi == 0 else 16
        for li, l in enumerate(g):
            for end in (0, -1):
                p = l[end]
                if endpoint_count.get(p, 0) > 1: continue           # already a junction
                # direction the line is heading at this end
                q = l[min(6, len(l) - 1)] if end == 0 else l[max(-7, -len(l))]
                d = np.subtract(p, q, dtype=float); n = np.hypot(*d)
                d = d / n if n else d
                best, bestd = None, 1e9
                for j in tree.query_ball_point(p, reach):
                    og, ol, ok = owner[j]
                    if og == gi and ol == li: continue
                    v = pts[j] - np.asarray(p, float); dist = np.hypot(*v)
                    if dist < 1: best = None; bestd = 0; break
                    ahead = np.dot(v, d) / dist
                    score = dist * (1.6 - ahead)                       # prefer straight ahead
                    if ahead > -0.2 and score < bestd: best, bestd = tuple(pts[j].astype(int)), score
                if best is not None:
                    if end == 0: l.insert(0, best)
                    else: l.append(best)

    for kind, g, win, eps in (('main', main, 9, 0.8), ('side', side, 7, 0.6)):
        for l in g:
            closed = l[0] == l[-1] and len(l) > 20
            s = smooth(l, win, closed)
            s = rdp(s, eps)
            xy = [[round(float(x), 1), round(float(y), 1)] for y, x in s]
            if len(xy) >= 2: out.append({'kind': kind, 'pts': xy})

    out = connect_ends(out)
    json.dump({'roads': out, 'imageSize': [W, H]}, open('data/roads.traced.json', 'w'), separators=(',', ':'))
    # debug picture
    img = Image.fromarray((a * 0.3).astype(np.uint8)); dr = ImageDraw.Draw(img)
    for r in out:
        dr.line([tuple(p) for p in r['pts']], fill=(255, 60, 60) if r['kind'] == 'main' else (80, 190, 255),
                width=5 if r['kind'] == 'main' else 3)
        for p in (r['pts'][0], r['pts'][-1]):
            dr.ellipse([p[0] - 2, p[1] - 2, p[0] + 2, p[1] + 2], fill=(255, 255, 0))
    img.save('tools/debug/roads.png')
    print('main', sum(r['kind'] == 'main' for r in out), 'side', sum(r['kind'] == 'side' for r in out))

if __name__ == '__main__':
    build()
