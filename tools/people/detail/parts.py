"""The parts of Calvin that are modelled anew: hair, eyes, lashes, wristwatch, dog tags, belt, laces. Plain numpy meshes in the game's rest pose (metres; x his left, y up, z forward).
A part is a dict: P positions, T triangles, UV per vertex (0..1), N normals, ao (0..1, or rgb for hair), mat, and `src`: the point of the old model whose skin weights each vertex takes."""
import numpy as np
# where things lie on layer 2 (u0, v0, u1, v1); paint_gear.py paints them there
BOX = dict(boots=(.005, .305, .455, .755), hair=(.46, .31, .705, .70), eye=(.005, .005, .185, .185), dial=(.19, .005, .365, .18), tag=(.19, .185, .28, .30), belt=(.005, .76, .705, .81),
           strap=(.005, .815, .30, .845), sole=(.005, .85, .705, .88), tread=(.005, .885, .2, .995), metal=(.21, .89, .33, .995), button=(.34, .89, .40, .95), lace=(.34, .955, .40, .995), dark=(.41, .89, .53, .995))
COLS = 6      # locks painted side by side in the hair box


def unit(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def box(name, uv, pad=.03): a = np.array(BOX[name]); return a[:2] + (np.clip(uv, 0, 1) * (1 - 2 * pad) + pad) * (a[2:] - a[:2])


def normals(P, T):
    N = np.zeros_like(P); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for k in range(3): np.add.at(N, T[:, k], f)
    return unit(N)


def crease(P, T, deg=38):
    """Normals that stay sharp over edges bent more than `deg`: vertices are doubled there. Returns the old vertex of each new one, triangles, normals."""
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); fu = unit(f); at = {}; c = np.cos(np.radians(deg))
    key = np.unique(np.round(P, 6), axis=0, return_inverse=True)[1].ravel()
    for i, t in enumerate(T):
        for k in range(3): at.setdefault(key[t[k]], []).append(i)
    src, nT, nN, seen = [], np.zeros_like(T), [], {}
    for i, t in enumerate(T):
        for k in range(3):
            n = unit(sum(f[q] for q in at[key[t[k]]] if fu[q] @ fu[i] > c)); q = (t[k], *np.round(n, 2))
            if q not in seen: seen[q] = len(src); src.append(t[k]); nN.append(n)
            nT[i, k] = seen[q]
    return np.array(src), nT, np.array(nN)


class Mesh:
    def __init__(s): s.P, s.UV, s.T, s.n = [], [], [], 0
    def add(s, P, UV, T): P = np.asarray(P, float); s.P.append(P); s.UV.append(np.asarray(UV, float)); s.T.append(np.asarray(T, int).reshape(-1, 3) + s.n); s.n += len(P); return s
    def grid(s, P, UV, close=False, flip=False):
        """P (rows, columns, 3) as a sheet."""
        a, b = P.shape[:2]; i = np.arange(a * b).reshape(a, b); j = np.roll(i, -1, 1) if close else i
        q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4) if not close else np.stack([i[:-1], i[1:], j[1:], j[:-1]], -1).reshape(-1, 4)
        T = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); return s.add(P.reshape(-1, 3), np.asarray(UV).reshape(-1, 2), T[:, ::-1] if flip else T)
    def done(s, **k):
        P, UV, T = np.concatenate(s.P), np.concatenate(s.UV), np.concatenate(s.T); deg = k.pop("deg", 38); T = T[np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) > 1e-11]; a, t, n = crease(P, T, deg); return dict(P=P[a], UV=UV[a], T=t, N=n, **k)


def lathe(m, prof, n, C, ax, up, uvf, start=0.):
    """Turn a profile [(radius, height)] about the axis `ax` through C."""
    s = np.cross(up, ax); a = np.linspace(0, 2 * np.pi, n + 1) + start; pr = np.asarray(prof, float)
    P = C + pr[:, None, :1] * (np.sin(a)[None, :, None] * s + np.cos(a)[None, :, None] * up) + pr[:, None, 1:] * ax
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))]; UV = np.stack(np.broadcast_arrays(a[None] / (2 * np.pi), (L / max(L[-1], 1e-9))[:, None]), -1); m.grid(P, uvf(UV), flip=False); return m


def tube(m, path, r, sides, uvf, up=None, closed=False):
    path = np.asarray(path, float); t = np.gradient(path, axis=0) if not closed else np.roll(path, -1, 0) - np.roll(path, 1, 0); t = unit(t); ref = np.array([0, 1, 0.]) if up is None else np.asarray(up, float)
    s = np.cross(t, ref); s = unit(np.where(np.linalg.norm(s, axis=1, keepdims=True) < .1, np.cross(t, [0, 0, 1.]), s)); u = np.cross(s, t); a = np.linspace(0, 2 * np.pi, sides + 1); r = np.broadcast_to(np.asarray(r, float), (len(path),))
    if closed: path, s, u, r = (np.concatenate([q, q[:1]]) for q in (path, s, u, r))
    P = path[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * s[:, None] + np.sin(a)[None, :, None] * u[:, None]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    m.grid(P, uvf(np.stack(np.broadcast_arrays((L / L[-1])[:, None], a[None] / (2 * np.pi)), -1)), flip=True); return m


def block(m, C, X, Y, Z, uvf, top=1.):     # half extents as vectors; `top`: how much of its size the +Z face keeps
    p = []; 
    for z in (-1, 1):
        k = top if z > 0 else 1.
        for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1)): p.append(C + X * x * k + Y * y * k + Z * z)
    q = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]; T = [t for a, b, c, d in q for t in ((a, b, c), (a, c, d))]
    if np.cross(X, Y) @ Z < 0: T = [t[::-1] for t in T]
    pr = np.array([[(v - C) @ X / (X @ X), (v - C) @ Y / (Y @ Y)] for v in p]) * .5 + .5; m.add(p, uvf(pr), T); return m


# ---------------------------------------------------------------------------------------------------- the watch
def watch(skin_bvh, C0, wrist, hand, level):
    """C0: the middle of the old case. wrist: a point on the arm's axis under it. hand: towards the hand."""
    n = unit(C0 - wrist - hand * ((C0 - wrist) @ hand)); up = unit(np.cross(n, hand)); segs = (44, 18)[level]; na = (48, 20)[level]
    from mathutils import Vector
    def skin(a, off=0.):       # how far out the skin is at an angle round the wrist (0: under the dial)
        d = n * np.cos(a) + up * np.sin(a); best = 0
        for h in (-.007, 0, .007):
            o = wrist + hand * h; hit = skin_bvh.ray_cast(Vector(o + d * .06), Vector(-d), .06)
            if hit[0] is not None: best = max(best, .06 - hit[3])
        return best or .028
    A = np.linspace(0, 2 * np.pi, 73)[:-1]; R = np.array([skin(a) for a in A]); R = np.array([max(R[(i + k) % 72] * (1 - .0012 * abs(k)) for k in range(-4, 5)) for i in range(72)]); f = np.fft.rfft(R); f[7:] = 0; R = np.fft.irfft(f, 72) + .0006
    rad = lambda a: np.interp(np.mod(a, 2 * np.pi), np.r_[A, 2 * np.pi], np.r_[R, R[0]])
    base = wrist + n * (rad(0) + .0016); m, g, d = Mesh(), Mesh(), Mesh(); sw = lambda uv: box("metal", np.mod(uv * [1.0, .8], 1.0) * .96 + .02); half = .0185; H = .0088
    # case, bezel and the wall down to the dial, in one profile
    prof = [(.0135, -.0004), (.0165, .0002), (.0180, .0016), (.0185, .0034), (.0185, .0056), (.0181, .0064), (.01785, .0066), (.0178, .0074), (.0172, .0084), (.0164, H), (.0157, .0086), (.0154, .0080), (.0152, .0066)]
    if level: prof = [prof[i] for i in (0, 2, 4, 6, 9, 12)]
    lathe(m, prof, segs, base, n, up, sw)
    for sy in (1, -1):        # lugs, bent down to the strap
        for sx in (1, -1):
            e = up * sy; root = base + e * .0150 + hand * sx * .0098 + n * .0046; tip = base + e * .0232 + hand * sx * .0098 + n * .0002; k = 4 if not level else 2; q = np.linspace(0, 1, k)[:, None]; mid = root + (tip - root) * q + n * np.sin(q * np.pi * .8) * .0011
            w = np.interp(q[:, 0], [0, 1], [.0017, .0013]); th = np.interp(q[:, 0], [0, 1], [.0021, .0012]); dirs = [(-1, -1), (-1, .55), (-.55, 1), (.55, 1), (1, .55), (1, -1)] if not level else [(-1, -1), (-1, 1), (1, 1), (1, -1)]
            P = np.array([[mid[i] + hand * a * w[i] + n * b * th[i] for a, b in dirs + dirs[:1]] for i in range(k)]); fl = sy > 0
            m.grid(P, sw(np.stack(np.meshgrid(np.linspace(0, .5, len(dirs) + 1), np.linspace(0, .3, k)), -1)), flip=fl); cap = P[-1][:-1]; T = [(0, i, i + 1) for i in range(1, len(cap) - 1)]; m.add(cap, sw(np.full((len(cap), 2), .3)), [t[::-1] for t in T] if not fl else T)
    # the crown, on the side of the hand
    cr = [(.0, .0), (.0014, .0), (.0014, .0010), (.0028, .0011), (.0031, .0015), (.0031, .0036), (.0027, .0041), (0., .0043)]; k = (18, 8)[level]; cm = Mesh(); lathe(cm, cr if not level else cr[3:], k, base + hand * .0183 + n * .0040, hand, n, sw)
    if not level: P = cm.P[0].reshape(len(cr), -1, 3); P[3:6, ::2] -= (P[3:6, ::2] - (base + hand * ((P[3:6, ::2] - base) @ hand)[..., None] + n * .0040)) * .09
    m.add(np.concatenate(cm.P), np.concatenate(cm.UV), np.concatenate(cm.T))
    # the dial, sunk under the glass; the hands stand off it. The dial's normals are the glass's: a shallow dome
    a = np.linspace(0, 2 * np.pi, segs + 1)[:-1]; rr = [0, .0077, .0153]; P = [base + n * .0066]; U = [[.5, .5]]
    for r in rr[1:]:
        for t in a: P.append(base + n * .0066 + (up * np.cos(t) + hand * np.sin(t)) * r); U.append([.5 + .5 * np.sin(t) * r / .0153, .5 + .5 * np.cos(t) * r / .0153])
    T = [(0, 1 + (i + 1) % segs, 1 + i) for i in range(segs)] + [t for i in range(segs) for t in ((1 + i, 1 + (i + 1) % segs, 1 + segs + i), (1 + (i + 1) % segs, 1 + segs + (i + 1) % segs, 1 + segs + i))]
    P = np.array(P); T = np.array(T); f = np.cross(P[T[0, 1]] - P[T[0, 0]], P[T[0, 2]] - P[T[0, 0]]); T = T if f @ n > 0 else T[:, ::-1]
    dial = dict(P=P, UV=box("dial", np.array(U), .02), T=T, N=unit(n + (P - base - n * .0066) / .034), mat="dial")
    out = [dial]
    if not level:
        for ang, ln, w, hgt, tail in ((305, .0078, .00062, .0071, .0018), (54, .0121, .00046, .0074, .0022), (200, .0128, .00016, .0077, .0040)):
            t = np.radians(ang); e = up * np.cos(t) + hand * np.sin(t); s = np.cross(n, e); c = base + n * hgt; q = [c - e * tail - s * w, c - e * tail + s * w, c + e * ln * .8 + s * w, c + e * ln, c + e * ln * .8 - s * w]; ridge = [c - e * tail + n * .00022, c + e * ln * .8 + n * .00022]
            d.add(q + ridge, box("dark" if ang != 200 else "metal", np.tile([[.5, .5]], (7, 1))), [(0, 5, 6), (0, 6, 4), (5, 1, 2), (5, 2, 6), (4, 6, 3), (6, 2, 3)] if np.cross(q[1] - q[0], q[2] - q[1]) @ n < 0 else [(0, 6, 5), (0, 4, 6), (5, 2, 1), (5, 6, 2), (4, 3, 6), (6, 3, 2)])
        lathe(d, [(.0010, .0062), (.0010, .0079), (.0006, .0081), (0, .0081)], 10, base, n, up, lambda uv: box("metal", uv * .3)); out.append(d.done(mat="metal"))
    # the strap: from the lugs round the wrist, a little cushioned, with stitched edges; its end lies over it at the buckle
    a0 = np.arcsin(min(.95, .0178 / (rad(0) + .001))); th = np.linspace(a0, 2 * np.pi - a0, na); wid = np.interp(np.abs(th - np.pi), [0, 1.0, np.pi], [.0078, .0083, .0094]); thick = np.interp(np.abs(th - np.pi), [0, 1.2, 2.0, np.pi], [.0016, .0019, .0026, .0030])
    sec = [(-1, 0.), (-1, .55), (-.86, .86), (-.4, 1.), (.4, 1.), (.86, .86), (1, .55), (1, 0.)] if not level else [(-1, 0), (-.9, 1), (.9, 1), (1, 0)]
    def ring(t, o=0): d_ = n * np.cos(t) + up * np.sin(t); return wrist + d_ * (rad(t) + .0003 + o), d_
    lift = np.interp(np.minimum(th - a0, 2 * np.pi - a0 - th), [0, .12, .4], [.0026, .0012, 0])
    mid_ = np.array([ring(t)[0] for t in th]); dirs_ = np.array([ring(t)[1] for t in th]); k_ = np.minimum(th - a0, 2 * np.pi - a0 - th)
    for sy, q0 in ((1, 0), (-1, -1)): bar_ = base + up * sy * .0192 - n * .0002; w_ = (1 - np.clip(k_ / .62, 0, 1) ** 2 * (3 - 2 * np.clip(k_ / .62, 0, 1))) * ((th < np.pi) if sy > 0 else (th > np.pi)); mid_ = mid_ + (bar_ - mid_[q0]) * w_[:, None]
    P = np.array([[mid_[i] + hand * sx * wid[i] + dirs_[i] * sy * thick[i] for sx, sy in sec] for i, t in enumerate(th)]); UV = np.array([[[i / (na - 1), .5 + .5 * sx] for sx, _ in sec] for i in range(na)]); g.grid(P, box("strap", UV, .01), flip=True)
    if not level:
        th2 = np.linspace(np.pi - .10, np.pi + .92, 14); P = np.array([[ring(t, .0019)[0] + hand * sx * .0076 * (1 if i < 12 else (.86, .45)[i - 12]) + ring(t)[1] * sy * .0015 for sx, sy in sec] for i, t in enumerate(th2)]); g.grid(P, box("strap", np.array([[[.30 + .28 * i / 13, .5 + .5 * sx] for sx, _ in sec] for i in range(14)]), .01), flip=True)
        t = np.pi + .50; P = np.array([[ring(q, .0036 + (0 if abs(e) < .9 else -.0034))[0] + hand * e * .0092 for e in (-1, -.93, 0, .93, 1)] for q in (t - .07, t + .07)]); g.grid(P, box("strap", np.array([[[.40 + .02 * i, .2 + .15 * k] for k in range(5)] for i in range(2)]), .01), flip=True)   # the keeper
        c, dn = ring(np.pi - .02, .0030); tg = np.cross(hand, dn); b = Mesh(); k = 28; aa = np.linspace(0, 2 * np.pi, k + 1)[:-1]; sg = lambda v, e: np.sign(v) * np.abs(v) ** e
        path = np.array([c + hand * sg(np.cos(q), .45) * .0104 + tg * sg(np.sin(q), .45) * .0062 - dn * .0004 * np.abs(np.sin(q)) for q in aa]); tube(b, path, .00095, 6, lambda uv: box("metal", uv * [.9, .3]), up=dn, closed=True); tube(b, [c - tg * .006 + dn * .0006, c + dn * .0011, c + tg * .0070 + dn * .0008], [.0007, .0008, .0005], 5, lambda uv: box("metal", uv * .3), up=dn); m.add(np.concatenate(b.P), np.concatenate(b.UV), np.concatenate(b.T))
    out += [m.done(mat="metal", deg=32), g.done(mat="leather", deg=60)]
    for p in out: p["rigid"] = base if p["mat"] != "leather" else None
    return out


# ---------------------------------------------------------------------------------------------------- the dog tags
def tags(chest, near, level):
    """chest(x, y) -> (point on the skin in front, its normal)."""
    from numpy import array as A
    top, n0 = chest(0.0015, 1.366); out = []; W_, H_ = .0139, .0252
    for k, (dx, roll, off, dy) in enumerate(((-.0030, .13, .0012, 0.), (.0032, -.07, .0029, -.0022))):
        low, n1 = chest(dx, 1.318); n = unit(n0 * .4 + n1); y = unit(top - low); y = unit(y - n * (y @ n)); x = np.cross(y, n); y, x = y * np.cos(roll) + x * np.sin(roll), x * np.cos(roll) - y * np.sin(roll)
        c = top - y * (H_ - .0035) + n * (off + .0012) + A([dx, dy, 0]); worst = max((chest(*(c + x * a * W_ + y * b * H_)[:2])[0] - (c + x * a * W_ + y * b * H_)) @ n for a in (-1, 0, 1) for b in (-1, 0, 1)); c = c + n * max(0, worst + .0008 + .0014 * k)
        q = 9 if not level else 3; ol = [];
        for sx, sy, a in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
            for t in np.linspace(0, np.pi / 2, q): ol.append((sx * (W_ - .0065) + .0065 * np.cos(t + a * np.pi / 2), sy * (H_ - .0065) + .0065 * np.sin(t + a * np.pi / 2)))
        ol = A(ol); m = Mesh(); rows = [(1., -.0005), (1.0, .0004), (.985, .0008), (.945, .0008), (.915, .0002)] if not level else [(1, -.0004), (1, .0006)]
        ins = lambda s, h: c + (ol[:, :1] * (1 - (1 - s) * .0139 / W_) * x + ol[:, 1:] * (1 - (1 - s) * .0139 / H_) * y) + n * h
        P = A([np.concatenate([ins(s, h), ins(s, h)[:1]]) for s, h in rows]); uvo = lambda s: np.stack([.5 + .5 * ol[:, 0] * (1 - (1 - s)) / W_, .5 + .5 * ol[:, 1] * (1 - (1 - s) * .55) / H_], -1)
        U = A([np.concatenate([uvo(s), uvo(s)[:1]]) for s, _ in rows]); m.grid(P, box("tag", U, .015), flip=True); L = P[-1][:-1]; cc = L.mean(0); N_ = len(L); m.add(np.r_[[cc], L], box("tag", np.r_[[[.5, .5]], U[-1][:-1]], .015), [(0, 1 + i, 1 + (i + 1) % N_) for i in range(N_)])
        P0 = P[0][:-1]; m.add(np.r_[[P0.mean(0)], P0], box("tag", np.full((N_ + 1, 2), .5), .015), [(0, 1 + (i + 1) % N_, 1 + i) for i in range(N_)]); p = m.done(mat="metal", deg=50, rigid=c)
        f = p["T"][np.argmax(np.abs(p["UV"][p["T"]] - p["UV"].mean(0)).sum((1, 2)))]; out.append(p); hole = c + y * (H_ - .0042) + n * .0012
    # the chain: a string of little balls from behind the collar down to the hole
    ps, back_ = [], []
    for sx in (1, -1):
        key = A([[sx * .050, 1.458], [sx * .046, 1.444], [sx * .036, 1.424], [sx * .020, 1.396], [sx * .006, 1.371], [0.001, hole[1]]]); t = np.linspace(0, 1, 120); s = np.linspace(0, 1, len(key)); xy = np.stack([np.interp(t, s, key[:, i]) for i in (0, 1)], 1)
        for _ in range(30): xy[1:-1] = (xy[:-2] + 2 * xy[1:-1] + xy[2:]) / 4
        L = []
        for u, v in xy: p, nn = chest(u, v); L.append(p + nn * .0016)
        L = A(L); L[-14:] += (hole - L[-1]) * (np.linspace(0, 1, 14) ** 2)[:, None]
        neck = [];
        for q in np.linspace(0, 1, 26)[1:]: an_ = np.arctan2(L[0][0], L[0][2] - .012) * (1 - q) + sx * np.pi * q; yy_ = L[0][1] + .062 * q ** .8; c_, n_ = near(np.array([np.sin(an_) * .075, yy_, .012 + np.cos(an_) * .075])); neck.append(c_ + n_ * .0018)
        for _ in range(4): neck[1:-1] = [(neck[i - 1] + 2 * neck[i] + neck[i + 1]) / 4 for i in range(1, len(neck) - 1)]
        back_.append(A([L[0]] + neck))
        for _ in range(6): L[1:-1] = (L[:-2] + 2 * L[1:-1] + L[2:]) / 4
        ps.append(L)
    m = Mesh()
    for L in ps:
        if level: tube(m, L[::12], .0009, 3, lambda uv: box("metal", uv * .4)); continue
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]; k = int(d[-1] / .0033)
        for e in np.linspace(0, d[-1], k):
            c = A([np.interp(e, d, L[:, i]) for i in range(3)]); r = .00125; v = A([[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]]) * r; m.add(c + v, box("metal", np.tile([[.4, .4]], (6, 1))), [(0, 1, 2), (1, 3, 2), (3, 4, 2), (4, 0, 2), (1, 0, 5), (3, 1, 5), (4, 3, 5), (0, 4, 5)])
        tube(m, L[::8], .00035, 3, lambda uv: box("metal", uv * .3))
    for L in back_: tube(m, L[::1 if not level else 4], .0010, 4 if not level else 3, lambda uv: box("metal", uv * .4))
    out.append(m.done(mat="metal", deg=100)); return out


# ---------------------------------------------------------------------------------------------------- eyes and lashes
def eye(C, R, fwd, side, level):
    fwd = unit(fwd); x = unit(np.cross([0, 1, 0], fwd)); y = np.cross(fwd, x); n = (32, 14, 8)[min(level, 2)]; ir = .42; m = Mesh()
    lat = np.array([0, .08, .16, .25, .33, .39, .42, .46, .56, .72, .86, .96, 1.0]) if level == 0 else np.array([0, .17, .42, .46, .8, 1.])
    a = np.linspace(0, 2 * np.pi, n + 1); fr = np.sqrt(1 - np.minimum(lat, 1) ** 2); bulge = np.where(lat < ir * 1.08, .085 * (1 - (lat / (ir * 1.08)) ** 2) ** 1.0, 0)
    P = C + R * (lat[:, None, None] * (np.cos(a)[None, :, None] * x + np.sin(a)[None, :, None] * y) + (fr + bulge)[:, None, None] * fwd); UV = np.stack([.5 + .5 * lat[:, None] * np.cos(a)[None], .5 + .5 * lat[:, None] * np.sin(a)[None]], -1)
    m.grid(P, box("eye", UV, .01), flip=False); p = m.done(mat="eye", deg=100); f = np.cross(p["P"][p["T"][40, 1]] - p["P"][p["T"][40, 0]], p["P"][p["T"][40, 2]] - p["P"][p["T"][40, 0]])
    if f @ fwd < 0: p["T"] = p["T"][:, ::-1]
    p["N"] = np.where((p["N"] * (p["P"] - C)).sum(1, keepdims=True) < 0, -p["N"], p["N"]); p["bone"] = "eye." + side; return p


def lashes(rim, C, side, rng):
    """rim: the points of the lid's edge (upper and lower), C: the middle of the eye."""
    sx = 1 if side == "L" else -1; r = rim[np.argsort(rim[:, 0] * sx)]; inn, out = r[0], r[-1]; P, T, S = [], [], []
    for up in (True, False):
        e = r[(r[:, 1] > np.interp(r[:, 0] * sx, [inn[0] * sx, out[0] * sx], [inn[1], out[1]])) == up]; xs = e[:, 0] * sx; k = np.linspace(xs.min(), xs.max(), 15)
        cur = []
        for q in k: w = np.exp(-((xs - q) / .0011) ** 2); s = (e * w[:, None]).sum(0) / w.sum(); s[0] = q * sx; cur.append(s)
        cur = np.array(cur); cnt = 96 if up else 40
        for u in np.linspace(.06, .985, cnt) + rng.normal(0, .006, cnt):
            b = np.array([np.interp(u, np.linspace(0, 1, 15), cur[:, i]) for i in range(3)]); o = unit(b - C); o = o - 0
            ln = (np.interp(u, [0, .3, .75, 1], [.0035, .0062, .0078, .0060]) if up else np.interp(u, [0, .5, 1], [.0018, .0030, .0032])) * rng.uniform(.75, 1.1); fan = (u - .42) * 1.1 + rng.normal(0, .12)
            d0 = unit(np.array([fan * sx, (.05 if up else -.55), 1.0])); d1 = unit(np.array([fan * 1.3 * sx, (1.0 if up else -.75), .55])); b = b + o * .0004; w = .00021 if up else .00014; s = unit(np.cross(d0, [0, 1, 0])) * w
            p1 = b + d0 * ln * .5; p2 = p1 + unit(d0 + d1) * ln * .55; i = len(P); P += [b - s, b + s, p1 - s * .7, p1 + s * .7, p2]; T += [(i, i + 1, i + 3), (i, i + 3, i + 2), (i + 2, i + 3, i + 4)]; S += [b] * 5
    P = np.array(P); return dict(P=P, T=np.array(T), UV=box("dark", np.full((len(P), 2), .5)), N=unit(P - C), mat="lash", src=np.array(S))


# ---------------------------------------------------------------------------------------------------- the hair
def hair(P, T, on, skin, rng, step, segs, widen):
    """The hairstyle is the old model's: P, T its shell, on(p) -> (nearest point on it, normal). Over it lie locks of hair, ribbons that start at the crown side and are combed down to its edge."""
    ar = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) / 2; k = rng.choice(len(T), 60000, p=ar / ar.sum()); b = rng.dirichlet((1, 1, 1), 60000); q = (P[T[k]] * b[:, :, None]).sum(1); keep, cell = [], {}
    for i in range(len(q)):
        s = step * (.74 if abs(q[i][0] - .034) < .008 and q[i][1] > 1.69 and q[i][2] > -.01 else .70 if np.hypot(q[i][0] - .010, q[i][2] + .004) < .030 and q[i][1] > 1.70 else .86 if q[i][2] > .085 or q[i][1] < 1.62 else 1.04); c = tuple(np.floor(q[i] / step).astype(int)); ok = True
        for a in range(27): ok = ok and all(((q[o] - q[i]) ** 2).sum() > s * s for o in cell.get((c[0] + a % 3 - 1, c[1] + a // 3 % 3 - 1, c[2] + a // 9 - 1), ()))
        if ok: keep.append(i); cell.setdefault(c, []).append(i)
    from tex import noise
    root = q[keep]; crown = np.array([.010, 1.738, -.002]); V, U, NN, TT, CC, SS_ = [], [], [], [], [], []; nl = n_ = 0; drift = noise(root, 24, 3)
    for i in np.argsort(root[:, 1]):
        s0, n0 = on(root[i]); top = np.clip((s0[1] - 1.665) / .045, 0, 1); low = np.clip((1.63 - s0[1]) / .05, 0, 1); front = np.clip((s0[2] - .05) / .06, 0, 1)
        ln = (.038 + .034 * top) * (1 - .35 * low) * rng.uniform(.8, 1.2); turn = .22 * drift[i] + rng.normal(0, .08); h = .004; pts, nrm, dirs, p = [], [], [], s0
        for a in range(int(ln / h) + 1):
            f = p - crown; r = np.linalg.norm(f); f = unit(f - n0 * (f @ n0)); over = np.exp(-(r / .022) ** 2); f = f * (1 - over) + over * np.array([-.45, 0, -.85])
            # a parting over his left eye: from it the top is combed across to his right, a little forward and at the hairline a little back; the sides go down and back
            tw = np.clip((p[1] - 1.672) / .026, 0, 1) * np.clip((p[2] + .012) / .045, 0, 1); left = np.tanh((p[0] - .034) / .005); ahead = np.clip((p[2] - .085) / .035, 0, 1); comb = np.array([.80, -.35, -.25]) if left > 0 else np.array([-.92, 0, .34 * (1 - ahead) - .16 * ahead]); f = f * (1 - .85 * tw) + .85 * tw * unit(comb) + np.array([0, -.35, -.22]) * (1 - top); f = unit(f - n0 * (f @ n0)); sd = np.cross(n0, f); d = unit(f * np.cos(turn) + sd * np.sin(turn)); pts.append(p); nrm.append(n0); dirs.append(np.cross(n0, d))
            p2, n2 = on(p + d * h)
            if np.linalg.norm(p2 - p) < h * .45:                              # the edge of the hairstyle: the tip hangs a little over it, closing on the skin
                if len(pts) > 1:
                    e = p + d * rng.uniform(.002, .0065); c, cn = skin(e); e = c + cn * max(.0012, min((e - c) @ cn, .006) * .6); pts.append(e); nrm.append(n0); dirs.append(dirs[-1])
                break
            p, n0 = p2, n2
        if len(pts) < 3: continue
        b_, bn = on(pts[0] + unit(pts[0] - pts[1]) * rng.uniform(.003, .0065)); pts.insert(0, b_); nrm.insert(0, bn); dirs.insert(0, dirs[0])      # (its root reaches back under its neighbours, so a parting is a line and not a road)
        L_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; ns = max(2, min(segs, int(np.ceil(L_[-1] / .040 * segs)))); t = np.linspace(0, 1, ns + 1); rs = lambda A: np.stack([np.interp(t * L_[-1], L_, np.array(A)[:, k]) for k in range(3)], 1); pts, nrm, dirs = rs(pts), unit(rs(nrm)), unit(rs(dirs))
        flick = rng.random() < .03 * top; lift = rng.uniform(.0008, .0036) * (.55 + .45 * top); prof = np.interp(t, [0, .3, .7, 1], [-.0007, lift, lift, lift * (.35 if not flick else 2.2)]); wob, curl = rng.uniform(0, 6.28), rng.uniform(.0005, .0018) * (.4 + .6 * top)
        pts = pts + nrm * prof[:, None] + dirs * (curl * np.sin(wob + t * L_[-1] / .022 * 6.28) * t)[:, None]; tg = unit(np.gradient(pts, axis=0)); roll = rng.normal(0, .17); sd = dirs * np.cos(roll) + nrm * np.sin(roll); sd = unit(sd - tg * (sd * tg).sum(1, keepdims=True)); up = np.cross(tg, sd); up *= np.sign((up * nrm).sum(1, keepdims=True) + 1e-9)
        ww = (.0074 + .0022 * top) * rng.uniform(.8, 1.2) * widen * np.interp(t, [0, .3, .7, 1], [.5, 1., .9, .42]) / 2; col, fl = rng.integers(0, COLS), rng.random() < .5; shade, warm = rng.uniform(.80, 1.10), rng.uniform(-.05, .06); ao = np.interp(t, [0, .35, 1], [.50, .84, 1.]) * np.interp(lift, [.0008, .004], [.80, 1.]); span = np.interp(L_[-1], [.012, .04], [.55, 1.])
        for a in range(ns + 1):
            for s in (-1, 1): V.append(pts[a] + sd[a] * s * ww[a] - up[a] * ww[a] * .20); u = .5 + .5 * s * (-1 if fl else 1); U.append([(col + .04 + .92 * u) / COLS, 1 - (1 - span) - t[a] * span]); NN.append(unit(up[a] * .7 + nrm[a] * .5 + sd[a] * s * .45)); CC.append(np.clip(ao[a] * shade * np.array([1 + warm, 1, 1 - warm]), 0, 1)); SS_.append(s0)
        w = np.cross(sd[1], tg[1]) @ up[1] > 0
        for a in range(ns): j = nl + a * 2; TT += [(j, j + 1, j + 3), (j, j + 3, j + 2)] if w else [(j, j + 3, j + 1), (j, j + 2, j + 3)]
        nl += (ns + 1) * 2; n_ += 1
    b = np.array(BOX["hair"]); U = np.array(U); print("  hair: %d locks, %d triangles" % (n_, len(TT)))
    return dict(P=np.array(V), T=np.array(TT), N=np.array(NN), UV=b[:2] + U * (b[2:] - b[:2]), ao=np.array(CC), mat="hair", src=np.array(SS_))
