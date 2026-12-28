"""What every cabin has, each to its own measure: floors, linings, steering wheels, pedals, mirrors, handles."""
import math
import numpy as np
from kit import SHEET, V, basis, fillet, smooth, spline, unit

# the steering wheels of the game: centre, radius of the rim's middle line, how far it leans (carkit.js WHEELS)
HELM = {'taxi': (.42, 1.015, .38, .193, .48), 'cabrio': (.42, 1.015, .38, .193, .48), 'sedan': (.42, 1.0135, .3585, .193, .48), 'coupe': (.42, 1.0135, .3585, .193, .48), 'police': (.42, 1.0135, .3585, .193, .48),
        'muscle': (.3765, .9235, .2885, .165, .436), 'volga': (.408, 1.139, .734, .181, .54), 'chevy': (.44, 1.08, .54, .2, .45), 'm715': (.42, 1.50, .28, .2, .62)}
RIM = 0.0145


class Helm:
    """The steering wheel's own frame: at(angle, radius, height) with 0 to the driver's right, 90 up, height towards the driver."""
    def __init__(self, C, model=None):
        x, y, z, self.R, t = HELM[model or C.model]
        self.c, self.u, self.n = V(x, y, z), V(0, math.cos(t), math.sin(t)), V(0, math.sin(t), -math.cos(t))      # (n: towards the driver)
        self.r, self.C = V(-1, 0, 0), C

    def at(self, a, r, h=0.0, world=False):
        a = np.radians(np.asarray(a, float))[..., None]
        p = (np.cos(a) * self.r + np.sin(a) * self.u) * np.asarray(r, float)[..., None] + self.n * np.asarray(h, float)[..., None]
        return p + self.c if world else p

    def rim(self, mat=('plastic', 'wheel'), sides=12, n=72):
        C = self.C
        self.C.part = 'wheel'
        C.tube(self.at(np.linspace(0, 360, C.seg(n, 24), endpoint=False), self.R), RIM, mat, sides=sides, closed=True)
        C.part = 'body'

    def spoke(self, a, r0, r1, h0, h1, w0, w1, thick=0.5, mat=('plastic', 'wheel'), n=7, bow=0.0):
        C = self.C
        C.part = 'wheel'
        t = np.linspace(0, 1, C.seg(n, 3))
        p = self.at(np.full(len(t), a), r0 + (r1 - r0) * t, h0 + (h1 - h0) * smooth(0, 1, t) + bow * np.sin(np.pi * t))
        C.tube(p, w0 + (w1 - w0) * smooth(0, 1, t), mat, sides=8, flat=(1, thick), up=self.n)
        C.part = 'body'

    def ring(self, r, h, tube=0.0035, a0=0, a1=360, mat=('chrome', 'chrome'), n=48, wave=None):
        C = self.C
        if C.tiny(0.05):
            return
        C.part = 'wheel'
        full = a1 - a0 >= 360
        a = np.linspace(a0, a1, C.seg(n, 12), endpoint=not full)
        C.tube(self.at(a, np.full(len(a), r) if wave is None else r + wave(a), np.full(len(a), h)), tube, mat, sides=6, closed=full)
        C.part = 'body'

    def hub(self, prof, mats, cells=None, seg=28):
        """prof: (radius, height towards the driver)."""
        C = self.C
        C.part = 'wheel'
        p = np.asarray(prof, float)
        s = C.seg(seg, 6)
        ms = mats if isinstance(mats, list) else [mats]
        kind = ((cells or [0]) + [(cells or [0])[-1]] * len(p))[:len(p) - 1]
        C.lathe(prof, (0, 0, 0), self.n, ms, seg=seg, cells=np.broadcast_to(np.array(kind)[None], (s, len(p) - 1)) if len(ms) > 1 else None, up=self.u)
        C.part = 'body'

    def column(self, to, r0=0.030, r1=0.034, mat=('paint', 'dash'), start=0.035, collar=True):
        """The jacket of the column, from behind the hub to `to` metres down it."""
        C = self.C
        C.lathe([(0.0, -start + 0.008), (r0 * 0.8, -start + 0.008), (r0, -start), (r0, -start - 0.10), (r1, -start - 0.13), (r1, -to)], self.c, self.n, mat, seg=20)
        if collar:
            C.lathe([(r0 + 0.0015, -start - 0.002), (r0 + 0.0025, -start - 0.006), (r0 + 0.0025, -start - 0.012), (r0 + 0.0015, -start - 0.016)], self.c, self.n, ('chrome', 'chrome'), seg=20)

    def stalk(self, side, down, long, rise=0.02, lean=0.0, mat=('chrome', 'chrome'), knob=('plastic', 'knob'), r=0.0042, kr=0.010, kl=0.028, bend=0.35):
        """A lever on the column: side 1 the driver's left. down: how far down the column it sits; lean: how far its end is towards him."""
        C = self.C
        o = self.c - self.n * down
        out = V(side, 0, 0)
        pts = [o + out * 0.024, o + out * (0.024 + long * bend) + self.u * rise * 0.3 + self.n * lean * 0.5, o + out * (0.024 + long) + self.u * rise + self.n * lean]
        p = spline(pts, C.seg(10, 4))
        C.tube(p, r, mat, sides=8)
        d = unit(p[-1] - p[-2])
        if knob:
            C.lathe([(r * 0.9, -0.002), (kr * 0.75, kl * 0.15), (kr, kl * 0.55), (kr * 0.8, kl * 0.88), (0, kl)], p[-1], d, knob, seg=12)
        return p[-1], d


def floor(C, w, prof, tunnel=(0.09, 0.15), mats=(('carpet', 'carpet'),), split=None, width=None, fade=None):
    """The floor and the wall ahead: prof is (z, y, r) from the back to the top of the firewall. tunnel: its height and half its width. `split`: the side of the profile from which the second material starts."""
    pts, side = fillet(prof, C.seg(4, 2))
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    S = np.unique(np.concatenate([L, np.arange(0, L[-1], 0.16 * (1, 2, 4)[C.lod])]))
    S = S[np.concatenate([[True], np.diff(S) > 0.002])]
    h, tw = tunnel
    X = np.unique(np.concatenate([np.linspace(-w, w, C.seg(12, 4) + 1), [0], np.array([-1.35, -1.1, -0.95, -0.7, 0.7, 0.95, 1.1, 1.35]) * tw])) if h else np.linspace(-w, w, C.seg(8, 2) + 1)
    t = unit(np.gradient(pts, axis=0))
    up = np.stack([-t[:, 1], t[:, 0]], 1)
    bump = lambda x, s: h * np.exp(-np.abs(x / tw / 1.05) ** 5) * (1 if fade is None else fade(s))

    def surf(x, s, out=0.0):
        x, s = np.broadcast_arrays(np.asarray(x, float), np.asarray(s, float))
        p = np.stack([np.interp(s, L, pts[:, k]) for k in (0, 1)], -1)
        m = unit(np.stack([np.interp(s, L, up[:, k]) for k in (0, 1)], -1))
        zy = p + m * (bump(x, s) + out)[..., None]
        k = 1 if width is None else np.vectorize(width)(zy[..., 0], zy[..., 1]) / w
        return np.stack([x * k, zy[..., 1], zy[..., 0]], -1)
    P = surf(X[:, None], S[None])
    mid = (S[1:] + S[:-1]) / 2
    cells = np.zeros((len(X) - 1, len(S) - 1), int)
    if split is not None:
        cut = L[np.where(side >= split)[0][0]]
        cells[:, mid > cut] = 1
    C.grid(P, list(mats), toward=V(0, 0.9, -0.1), cells=cells)
    surf.total, surf.at = L[-1], lambda z: float(np.interp(z, pts[:, 0], L))
    return surf


def mat(C, surf, x0, x1, s0, s1, m=('rubber', 'rubber'), rim=True, th=0.006, swap=True):
    """A loose mat on the floor."""
    n, k = C.seg(5, 1) + 1, C.seg(10, 3) + 1
    X, S = np.linspace(x0, x1, n), np.linspace(s0, s1, k)
    C.grid(surf(X[:, None], S[None], th), m, toward=V(0, 2, 0), swap=swap)
    if rim and not C.lod:
        r = 0.012
        o, _ = fillet([(x0, s0, .03), (x1, s0, .03), (x1, s1, .03), (x0, s1, .03)], 3, True)
        q = []
        for i in range(len(o)):                                 # (long sides in steps, to lie on the floor)
            a, b = o[i], o[(i + 1) % len(o)]
            m2 = max(1, int(np.linalg.norm(b - a) / 0.12))
            q += [a + (b - a) * j / m2 for j in range(m2)]
        q = np.array(q)
        C.tube(surf(q[:, 0], q[:, 1], th * 0.6), th * 0.9, m, sides=6, closed=True)


def clip(T, axis, value, above):
    """Triangles (each three corners of position + normal) cut at a plane: what is on this side, what is on the other."""
    keep, rest = [], []
    for t in T:
        d = (t[:, axis] - value) * (1 if above else -1)
        if d.min() >= -1e-6:
            keep.append(t); continue
        if d.max() <= 1e-6:
            rest.append(t); continue
        for side, out in ((d, keep), (-d, rest)):
            p = []
            for i in range(3):
                j = (i + 1) % 3
                if side[i] >= 0:
                    p.append(t[i])
                if side[i] * side[j] < 0:
                    p.append(t[i] + (t[j] - t[i]) * (side[i] / (side[i] - side[j])))
            out.extend(np.array([p[0], p[k], p[k + 1]]) for k in range(1, len(p) - 1))
    return keep, rest


def glasshouse(C, y0, door, mat=('paint', 'garnish'), liner=('liner', 'liner'), gap=0.006, z=(-2.0, 1.1), flat=0.62, xmax=0.9, skip=None, soft=None, inner=False):
    """The inside of the roof, the pillars and the window frames: the shell's own skin, looked at from within."""
    S = C.shell
    P, N, G = S.solid, S.normal, S.group
    mid = P.mean(1)
    face = unit(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]))
    ok = (P[:, :, 1].max(1) > y0 + 0.004) & (P[:, :, 2].min(1) > z[0]) & (P[:, :, 2].max(1) < z[1]) & np.isin(G, (0, 1, 2, 16, 17)) & (np.abs(P[:, :, 0]).max(1) < xmax)
    # only what the open looks at from the other side: facing away from the middle of the cabin
    away = np.einsum('ij,ij->i', face, mid - V(0, 1.05, -0.1)) > 0
    ok &= away | inner                                       # (inner: a body that has a lining of its own is lined over)
    if skip is not None:
        ok &= ~skip(mid)
    hi = P[ok][:, :, 1].max() if ok.any() else 9
    top = (np.abs(N.mean(1)[:, 1]) > flat) & (mid[:, 1] > hi - 0.17)          # (not the sloping posts of the windscreen)
    if soft is not None:                                   # (pillars covered in the same stuff as the roof)
        top |= soft(mid)
    jobs = []
    for sel, m in ((ok & top, liner), (ok & ~top, mat)):
        T = [np.concatenate([P[i], N[i] * (1 if away[i] else -1)], 1) if away[i] else np.concatenate([P[i], -N[i]], 1)[::-1] for i in np.nonzero(sel)[0]]
        T, _ = clip(T, 1, y0, True)                             # nothing of it hangs below the windows
        if door:                                                # cut exactly where the game cuts the door out of the body
            stay = []
            for axis, value, above in ((0, door['x0'], True), (2, door['zf'], False), (2, door['zr'], True), (1, door['top'], False)):
                T, r = clip(T, axis, value, above)
                stay += r
            jobs += [(stay, m, 'body'), (T, m, 'door')]
        else:
            jobs.append((T, m, 'body'))
    for T, m, part in jobs:
        if not T:
            continue
        T = np.array(T)
        Q, W = T[:, :, :3].reshape(-1, 3), unit(T[:, :, 3:].reshape(-1, 3))
        Q = Q - W * gap
        T = np.arange(len(Q)).reshape(-1, 3)[:, ::-1]
        from layers import TILE
        a = np.abs(W).argmax(1)
        uv = np.stack([np.where(a == 0, Q[:, 2], Q[:, 0]), np.where(a == 1, Q[:, 2], Q[:, 1])], 1) / TILE[m[0]]
        C.part = part
        C.add(Q, T, m, uv, -W, weld=False)
        C.items[-1]['skin'] = True
        C.part = 'body'


def bows(C, zs, half=0.55, mat=('liner', 'liner'), r=0.004, drop=0.007):
    """The seams of the headlining, where it hangs from its bows."""
    if C.lod:
        return
    for z in zs:
        c = C.shell.roof(0, z)
        if c is None:
            continue
        xs, ys = [], []
        for x in np.linspace(-half, half, 15):
            y = C.shell.roof(float(x), z)
            if y is not None and y > c - 0.14:
                xs.append(x); ys.append(y - drop)
        if len(xs) > 3:
            C.tube(np.stack([xs, ys, np.full(len(xs), z)], 1), r, mat, sides=5, flat=(1.6, 0.8), up=(0, 1, 0), caps=False)


def visor(C, s, x0, x1, z, y, drop=0.13, lean=0.5, mat=('vinyl', 'liner'), rod=True, tuck=None, th=0.012):
    """A sun visor, folded up under the roof: hinged at (z, y), its free edge `drop` further back."""
    d = V(0, -math.sin(lean) * 0.35, -math.cos(lean * 0.35))
    n = unit(np.cross(d, (1, 0, 0)))
    n = -n if n[1] > 0 else n
    c = V((x0 + x1) / 2 * s, y, z)
    w = abs(x1 - x0) / 2
    o, _ = fillet([(-w, 0, .012), (w, 0, .012), (w, drop, .035), (-w, drop, .035)], C.seg(4, 1), True)
    r = V(1, 0, 0)
    ring = [(0.0, -th / 2), (0.004, -th / 2 + 0.0035), (0.004, th / 2 - 0.0035), (0.0, th / 2)]
    out = unit(o - o.mean(0))
    P = np.stack([c + (o + out * (e - 0.004))[:, :1] * r + (o + out * (e - 0.004))[:, 1:] * d + n * h for e, h in ring], 1)
    C.grid(P, mat, close=(True, False), away=c + d * drop / 2)
    for h, sg in ((th / 2, 1), (-th / 2, -1)):
        q = o - out * 0.004
        C.fan(c + q[:, :1] * r + q[:, 1:] * d + n * h, n * sg, mat)
    if rod:
        C.tube([c - r * (w + 0.01), c + r * (w + 0.01)], 0.0042, ('chrome', 'chrome'), sides=6)
        e = c + r * s * (w + 0.01) * (1 if x1 > x0 else -1)
        C.tube(spline([e, e + V(s * 0.012, 0.008, 0.004), e + V(s * 0.016, 0.03, 0.012)], 5), 0.0042, ('chrome', 'chrome'), sides=6)
    if tuck and not C.lod:
        rt, u, _ = basis(n, -d)
        C.picture(tuck, c + d * drop * 0.55 + n * (th / 2 + 0.001) - r * s * w * 0.3, n, 0.075, up=-d)


def mirror(C, at, w=0.20, h=0.052, arm=None, yaw=0.32, pitch=0.10, back=('chrome', 'chrome'), glass=('plastic', 'mirror'), corner=0.02, deep=0.018):
    """The inside mirror, turned to the driver. arm: where its stalk is fixed."""
    n = unit(V(math.sin(yaw), -math.sin(pitch), -math.cos(yaw)))
    rt, u, n = basis(n)
    at = np.asarray(at, float)
    o, _ = fillet([(-w / 2, -h / 2, corner), (w / 2, -h / 2, corner), (w / 2, h / 2, corner), (-w / 2, h / 2, corner)], C.seg(4, 2), True)
    k = lambda s, d: at + o[:, :1] * s * rt + (o[:, 1:] * (1 - (1 - s) * w / h * 0.6)) * u + n * d
    C.grid(np.stack([k(0.985, 0), k(1.0, 0.0012), k(1.0, -0.004), k(0.93, -deep * 0.7), k(0.6, -deep)], 1), back, close=(True, False), away=at - n * deep * 0.3)
    C.fan(k(0.6, -deep), -n, back)
    C.fan(k(0.985, 0), n, glass)
    if arm is not None:
        a = np.asarray(arm, float)
        C.tube(spline([at - n * deep * 0.8, (at - n * deep * 1.6 + a) / 2 + V(0, 0, 0.006), a], C.seg(8, 3)), 0.0046, ('chrome', 'chrome'), sides=7)
        C.lathe([(0.017, 0), (0.017, 0.003), (0.009, 0.008), (0, 0.009)], a, unit(at - a), ('chrome', 'chrome'), seg=14)


def pad_pedal(C, at, w, h, tilt=0.55, arm_top=None, mat=('rubber', 'rubber'), corner=0.012, trim=True):
    """A pedal's rubber pad on its lever."""
    n = V(0, math.sin(tilt), -math.cos(tilt))
    rt, u, n = basis(n)
    at = np.asarray(at, float)
    o, _ = fillet([(-w / 2, -h / 2, corner), (w / 2, -h / 2, corner), (w / 2, h / 2, corner), (-w / 2, h / 2, corner)], C.seg(3, 1), True)
    C.plate(o, at - n * 0.008, n, mat, thick=0.012, bevel=0.003, side=('plastic', 'black'))
    if trim and not C.lod:
        C.bez(at - n * 0.002, n, w + 0.002, h + 0.002, r=0.0022, corner=corner)
    if arm_top is not None:
        a = np.asarray(arm_top, float)
        C.tube(spline([at - n * 0.008, at - n * 0.045 + u * 0.02, (at + a) / 2 + V(0, 0, 0.05), a], C.seg(9, 4)), 0.0095, ('plastic', 'black'), sides=6, flat=(1.0, 0.55), up=(1, 0, 0))


def gas_pedal(C, heel, toe, w=0.055, mat=('rubber', 'rubber')):
    """The long pedal that is hinged on the floor."""
    a, b = np.asarray(heel, float), np.asarray(toe, float)
    d = unit(b - a)
    n = unit(np.cross(d, (1, 0, 0)))
    n = n if n[1] > 0 else -n
    L = np.linalg.norm(b - a)
    k = np.array([(-0.42, 0), (0.42, 0), (0.5, 0.35), (0.5, 0.75), (0.36, 1), (-0.36, 1), (-0.5, 0.75), (-0.5, 0.35)]) * [w, L]
    C.plate([(x, y) for x, y in k], a, n, mat, up=d, thick=0.013, bevel=0.003)


def crank(C, at, n, a=200, long=0.095, mat=('chrome', 'chrome'), knob=('plastic', 'knob'), plate=0.024):
    """A window crank: rosette, bent arm, knob. a: which way the arm points (degrees, 0 to the right)."""
    rt, u, n = basis(n)
    at = np.asarray(at, float)
    C.lathe([(plate, 0), (plate, 0.003), (plate * 0.7, 0.009), (plate * 0.42, 0.012), (plate * 0.40, 0.022), (plate * 0.3, 0.026), (0, 0.0265)], at, n, mat, seg=18)
    d = rt * math.cos(math.radians(a)) + u * math.sin(math.radians(a))
    t = np.linspace(0, 1, C.seg(7, 3))
    p = at + n * (0.020 + 0.012 * smooth(0, 1, t))[:, None] + d * (long * t)[:, None]
    C.tube(p, 0.0085 - 0.0030 * t, mat, sides=7, flat=(1, 0.5), up=n)
    C.lathe([(0.004, 0), (0.004, 0.008), (0.009, 0.011), (0.0115, 0.018), (0.0105, 0.030), (0.006, 0.035), (0, 0.036)], p[-1], n, knob, seg=14)


def handle(C, at, n, a=0, long=0.105, mat=('chrome', 'chrome'), plate=0.021):
    """The inside door handle: a lever on a rosette."""
    rt, u, n = basis(n)
    at = np.asarray(at, float)
    C.lathe([(plate, 0), (plate, 0.003), (plate * 0.75, 0.008), (plate * 0.5, 0.010), (plate * 0.48, 0.024), (plate * 0.3, 0.028), (0, 0.0285)], at, n, mat, seg=16)
    d = rt * math.cos(math.radians(a)) + u * math.sin(math.radians(a))
    t = np.linspace(0, 1, C.seg(8, 3))
    p = at + n * (0.024 + 0.010 * np.sin(t * np.pi * 0.8))[:, None] + d * (long * t)[:, None]
    C.tube(p, 0.0095 - 0.0030 * t + 0.002 * smooth(0.8, 1, t), mat, sides=8, flat=(1, 0.55), up=n)


def armrest(C, s, za, zb, y, X, out=0.062, h=0.052, mat=('vinyl', 'card'), base=None, scoop=0.0, ash=False):
    """A padded armrest screwed to the door. X: how far out the card stands there."""
    n = C.seg(14, 5)
    t = np.linspace(0, 1, n)
    z = za + (zb - za) * t
    k = np.sqrt(np.clip(1 - np.abs(2 * t - 1) ** 5, 0, 1)) * (0.80 + 0.20 * np.sin(np.pi * t))
    a = np.linspace(-1, 1, C.seg(9, 5))
    # its section: flat on top, round in front, drawn in below
    sec = np.array([(0, -0.9), (0.55, -0.85), (0.86, -0.45), (1.0, 0.05), (0.95, 0.55), (0.72, 0.9), (0.35, 1.0), (0, 1.0)])
    sec = spline(sec, C.seg(12, 5))
    rise = scoop * np.sin(np.pi * t)
    P = np.stack([np.stack([np.full(len(sec), 0.0) + s * (X + 0.004 - sec[:, 0] * out * max(k[i], 0.02)), y - rise[i] + sec[:, 1] * h / 2 * (0.55 + 0.45 * k[i]), np.full(len(sec), z[i])], 1) for i in range(n)])
    C.grid(P, mat, away=V(s * X, y, (za + zb) / 2))
    if base and not C.lod:
        C.tube(np.stack([np.full(n, s * X) - s * out * k * 0.9, y - rise - h * 0.36, z], 1), 0.0026, base, sides=5)
    if ash and not C.tiny(0.06):
        C.box(V(s * (X - out * 0.45), y + h / 2 + 0.001, (za + zb) / 2), (0.036, 0.006, 0.07), ('chrome', 'chrome'), r=0.002)


def ashtray(C, at, n, w=0.10, h=0.035, mat=('chrome', 'chrome'), pull=True, up=(0, 1, 0)):
    rt, u, n = basis(n, up)
    rot = np.array([rt, u, n])
    C.box(np.asarray(at, float) + n * 0.003, (w, h, 0.008), mat, r=0.003, rot=rot)
    if pull:
        C.box(np.asarray(at, float) + n * 0.010 + u * h * 0.30, (w * 0.42, 0.006, 0.010), ('chrome', 'chrome'), r=0.002, rot=rot)


def speaker(C, at, n, w, h, mat=('mesh', 'metal'), frame=('chrome', 'chrome'), corner=0.02, bars=0, up=(0, 1, 0), r=0.003):
    """A loudspeaker's grille."""
    rt, u, n = basis(n, up)
    o, _ = fillet([(-w / 2, -h / 2, corner), (w / 2, -h / 2, corner), (w / 2, h / 2, corner), (-w / 2, h / 2, corner)], C.seg(4, 1), True)
    C.plate(o, at, n, mat, up=up, thick=0.0012, bevel=0.0005)
    if frame:
        C.bez(np.asarray(at, float) + n * 0.001, n, w, h, frame, r=r, corner=corner, up=up)
    for i in range(bars if not C.lod else 0):
        y = (i + 0.5) / bars - 0.5
        C.tube(np.asarray(at, float) + n * 0.003 + u * y * h + rt * np.array([[-0.48], [0.48]]) * w, 0.0018, frame, sides=5)


def lid(C, at, n, w, h, mat, corner=0.012, latch=True, up=(0, 1, 0), th=0.0035, groove=True):
    """The glove box: a lid standing just proud in its dark gap, with a button."""
    rt, u, n = basis(n, up)
    o, _ = fillet([(-w / 2, -h / 2, corner), (w / 2, -h / 2, corner), (w / 2, h / 2, corner), (-w / 2, h / 2, corner)], C.seg(3, 1), True)
    at = np.asarray(at, float)
    if groove and not C.lod:
        C.plate(o * (1 + 0.006 / np.array([w, h])), at, n, ('plastic', 'under'), up=up, thick=0.0008, bevel=0.0003)
    C.plate(o, at, n, mat, up=up, thick=th, bevel=0.0016)
    if latch:
        C.lathe([(0.010, 0), (0.010, 0.004), (0.007, 0.007), (0.004, 0.0065), (0, 0.0065)], at + n * th + u * h * 0.33, n, ('chrome', 'chrome'), seg=12)


def lamp(C, at, n, w=0.09, d=0.05, h=0.016, up=(0, 0, 1)):
    """The lamp in the roof: a chrome rim and an ivory glass."""
    rt, u, n = basis(n, up)
    at = np.asarray(at, float)
    C.lathe([(w / 2, 0), (w / 2, 0.004), (w / 2 - 0.005, 0.007), (w / 2 - 0.008, 0.005)], at, n, ('chrome', 'chrome'), seg=20, up=up, squash=d / w)
    a = np.linspace(0, np.pi / 2, C.seg(5, 2) + 1)
    C.lathe([((w / 2 - 0.007) * math.cos(t), 0.004 + h * math.sin(t)) for t in a], at, n, ('plastic', 'knob'), seg=20, up=up, squash=d / w)


def sill(C, s, z0, z1, x0, x1, y, mat=('rubber', 'metal')):
    """The step under a door, with its ribbed plate."""
    xm = x0 + (x1 - x0) * 0.45
    C.box(V(s * (x0 + xm) / 2, y - 0.02, (z0 + z1) / 2), (xm - x0, 0.04, z1 - z0), ('rubber', 'rubber'), r=0.004); C.box(V(s * (xm + x1) / 2, y - 0.02, (z0 + z1) / 2), (x1 - xm, 0.04, z1 - z0), ('paint', 'paint1'), r=0.006)
    if not C.tiny(0.05):
        C.box(V(s * (x0 + x1) / 2, y + 0.0015, (z0 + z1) / 2), ((x1 - x0) * 0.72, 0.004, (z1 - z0) * 0.93), ('brushed', 'metal'), r=0.0015)
        for k in (-0.22, -0.11, 0, 0.11, 0.22) if not C.lod else ():
            C.box(V(s * ((x0 + x1) / 2 + k * (x1 - x0)), y + 0.0042, (z0 + z1) / 2), (0.004, 0.003, (z1 - z0) * 0.90), ('brushed', 'metal'), r=0.001)


def shut(C, s, z, face, y0, y1, X, part, mat=('paint', 'paint1'), latch=None, inset=0.004):
    """The end of a door, or the post it shuts against: from the lining out to the skin, at z, looking `face` (1 forward, -1 back)."""
    ys = np.linspace(y0, y1, C.seg(8, 3) + 1)
    rows = []
    for y in ys:
        o = C.shell.side(float(y), z - face * 0.004) or 0.9
        a = X(float(y), z)
        rows.append([V(s * a, y, z), V(s * max(a, o - inset), y, z)])
    was, C.part = C.part, part
    C.grid(np.array(rows), mat, toward=V(s * 0.85, (y0 + y1) / 2, z + face * 5))
    if latch and not C.tiny(0.05):
        x = s * (X(latch, z) + (C.shell.side(latch, z - face * 0.004) or 0.9)) / 2
        C.box(V(x, latch, z + face * 0.005), (0.030, 0.075, 0.012), ('brushed', 'metal'), r=0.003)
        C.lathe([(0.009, 0), (0.009, 0.014), (0.012, 0.016), (0.012, 0.022), (0, 0.023)], V(x, latch, z + face * 0.008), V(0, 0, face), ('chrome', 'chrome'), seg=10)
        for d in (-0.028, 0.028):
            C.screw(V(x, latch + d, z + face * 0.011), V(0, 0, face))
    C.part = was


def shelf(C, y, z0, half, foot, mat=('vinyl', 'card2'), back=0.03, lip=True, w=lambda z: 0.8, nz=4):
    """The parcel shelf, from the back of the seat to under the rear window. foot(x): (y, z) of the glass there."""
    X = np.linspace(-1, 1, C.seg(14, 6) + 1)
    rows = []
    for t in np.linspace(0, 1, C.seg(nz, 2) + 1):
        r = []
        for k in X:
            x = k * half
            f = foot(x)
            z = z0 + (f[1] - back - z0) * t
            r.append(V(k * min(half, w(z)), y + (f[0] - 0.012 - y) * smooth(0.55, 1, t), z))
        rows.append(r)
    C.grid(np.array(rows), mat, toward=V(0, 3, z0))


def dash(C, xs, sec, mats, seg=3, cap=True, eye=(0, 1.3, -0.6)):
    """A dashboard: sec(x) gives its section there as (z, y, r), always the same number of corners, from below round the front to the foot of the windscreen; mats: one for each side."""
    rows, side = [], None
    for x in xs:
        p, side = fillet(sec(float(x)), C.seg(seg, 1))
        rows.append(np.stack([np.full(len(p), x), p[:, 1], p[:, 0]], 1))
    P = np.array(rows)
    fit = getattr(sec, 'fit', None)
    if fit:                                                     # (dash_top: its top looked at every 4 cm, and not only at the corners)
        far = np.abs(np.diff(P[:, :, 2], axis=1)).max(0)
        S, D = [], []
        for j in range(P.shape[1]):
            S.append(P[:, j]); D.append(side[j])
            n = int(far[j] / 0.04 / (1, 2, 4)[C.lod]) if j < len(far) and side[j] >= sec.first - 1 else 0
            for k in range(1, n + 1):
                S.append(P[:, j] + (P[:, j + 1] - P[:, j]) * k / (n + 1)); D.append(side[j])
        P, side = np.stack(S, 1), np.array(D)
        for i in range(P.shape[0]):
            for j in range(P.shape[1]):
                if side[j] >= sec.first - (j > 0 and side[j] == side[j - 1]) and P[i, j, 2] > 0.4:
                    P[i, j, 1] = fit(P[i, j, 0], P[i, j, 2], P[i, j, 1])
    ms = list(dict.fromkeys(mats))
    kind = np.array([ms.index(mats[min(s, len(mats) - 1)]) for s in side[:-1]])
    C.grid(P, ms, toward=V(*eye), cells=np.broadcast_to(kind[None], (len(xs) - 1, len(kind))))
    if cap:
        from mathutils import Vector, geometry
        for e, sx in ((0, np.sign(xs[0])), (-1, np.sign(xs[-1]))):
            r = P[e]
            C.add(r, geometry.tessellate_polygon([[Vector((p[2], p[1], 0)) for p in r]]), mats[1], r[:, [2, 1]] * 2, np.broadcast_to((sx, 0, 0), r.shape), toward=r.mean(0) + V(sx * 9, 0, 0))


def pod(C, at, n, outline, back, mats, lip=0.010, sink=0.022, grow=0.010, face=None, r=0.006, up=(0, 1, 0)):
    """A hooded housing: `outline` (right, up) is its mouth, facing n; its outside runs `back` metres into the dashboard, its face lies `sink` deep. mats: outside, lip, face. Returns at(right, up) on the face."""
    rt, u, n = basis(n, up)
    at = np.asarray(at, float)
    o = np.asarray(outline, float)
    if (o[:, 0] * np.roll(o[:, 1], -1) - np.roll(o[:, 0], -1) * o[:, 1]).sum() < 0:
        o = o[::-1]
    e = unit(np.roll(o, -1, 0) - np.roll(o, 1, 0))
    vn = np.stack([e[:, 1], -e[:, 0]], 1)
    ring = lambda g, d: at + (o + vn * g)[:, :1] * rt + (o + vn * g)[:, 1:] * u + n * d
    C.grid(np.stack([ring(-lip, -sink), ring(-lip, -r * 0.6), ring(-lip * 0.6, 0), ring(-0.002, 0), ring(0.001, -0.003), ring(0.002, -0.010), ring(grow * 0.6, -back * 0.5), ring(grow, -back)], 1)[::-1], [mats[0], mats[1]],
           close=(True, False), cells=np.broadcast_to(np.array([1, 1, 1, 1, 0, 0, 0])[None], (len(o), 7)), away=None)
    q = o - vn * lip
    from mathutils import Vector, geometry
    from layers import TILE
    C.add(at + q[:, :1] * rt + q[:, 1:] * u - n * sink, geometry.tessellate_polygon([[Vector((*p, 0)) for p in q]]), mats[2], q / TILE[mats[2][0]], np.broadcast_to(n, (len(q), 3)), toward=at + n * 9)
    return lambda a, b, h=0.0: at + rt * a + u * b + n * (h - sink)


def ellipse(a, b, n=40, p=2.0, c=(0, 0)):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    f = lambda v: np.sign(v) * np.abs(v) ** (2 / p)
    return np.stack([c[0] + a * f(np.cos(t)), c[1] + b * f(np.sin(t))], 1)


def windlace(C, s, pts, r=0.006, mat=('cloth', 'piping'), part='body'):
    """The rolled cord round a door opening."""
    if C.lod:
        return
    was, C.part = C.part, part
    C.tube(spline([V(s * p[0], p[1], p[2]) for p in pts], 5 * len(pts)), r, mat, sides=6)
    C.part = was


def under(C, x, z, y0=0.80, far=0.55):
    """How high something can be at (x, z) before it comes through the scuttle or the windscreen's foot."""
    h = C.shell.ray((x, y0, z), (0, 1, 0), far, C.shell.all)
    return h[0].y if h[0] else 9.0


def dash_top(C, sec, gap=0.010, first=5, most=9.0, wide=3, rise=0.006):
    """The same section kept under the scuttle: the corners from number `first` on are let down where the body is lower. `most`: how far it may rise over something of the body's."""
    S = C.shell

    seen = {}

    def bump(i, z):                                             # what the body has under the glass at x = 2 cm * i
        k = (i, round(z, 3))
        if k not in seen:
            x = max(-0.80, min(0.80, i * 0.02))
            g = S.ray((x, 0.70, z), (0, 1, 0), 0.9, S.window)[0]
            if g is None or g.y > 1.42:
                seen[k] = (None, 0.0)
            else:
                h = S.ray((x, g.y - 0.002, z), (0, -1, 0), g.y - 0.72)[0]
                seen[k] = (g.y, h.y + rise if h is not None else 0.0)
        return seen[k]

    def fit(x, z, y):
        i = round(x / 0.02)
        g = bump(i, z)[0]
        if g is None:                                           # (ahead of the glass: under the metal)
            return min(y, under(C, min(abs(x), 0.80) * (1 if x >= 0 else -1), z) - gap)
        # (behind it: over whatever the body has there, in one smooth sweep and not bump by bump)
        lift = np.mean([max([y] + [bump(i + a + b, z)[1] for b in range(-wide, wide + 1)]) for a in range(-wide, wide + 1)])
        return min(lift, y + most, g - 0.003)

    def f(x):
        p = [tuple(q) for q in sec(x)]
        return [(q[0], fit(x, q[0], q[1]), *q[2:]) if i >= first and q[0] > 0.4 else q for i, q in enumerate(p)]
    f.fit, f.first = fit, first
    return f


def garnish(C, s, a, b, x, y, part='body', mat=('paint', 'garnish'), reach=0.02):
    """The painted moulding along the foot of the side windows, from the lining to the glass."""
    was, C.part = C.part, part
    P = []
    for z in np.linspace(a, b, C.seg(14, 4) + 1):
        o, t = min(C.shell.side(y + reach + 0.006, float(z), 1, 0.4, True) or 0.84, 0.90), y + 0.016
        for h in np.arange(y + 0.018, y + 0.085, 0.006):         # up to where the glass begins
            a_, g_ = C.shell.side(float(h), float(z), 1, 0.4, False) or 9, C.shell.ray((0.4, float(h), float(z)), (1, 0, 0), 1.5, C.shell.window)[3] or 9
            if a_ > 0.90 or g_ + 0.4 < a_:
                break
            o, t = a_, float(h) + 0.004
        i = min(x + 0.003, o - 0.006)
        P.append([V(s * (x - 0.001), y - 0.004, z), V(s * (min(x, i + 0.01) - 0.005), y + 0.008, z), V(s * i, t, z), V(s * max(o + 0.004, i + 0.01), t + 0.002, z)])
    C.grid(np.array(P), mat, toward=V(0, 2.5, 0))
    C.part = was


def sides(C, D, X, y, front, rear=None, kick=None, floor_y=0.45, jamb=('paint', 'paint1'), kick_mat=('vinyl', 'card'), gar=('paint', 'garnish'), latch=0.80, lock=('plastic', 'knob'), belt_x=None):
    """
    Doors and linings of both sides. y: the lining's bottom and top. front, rear: dict(cv, bands, strips, arm, handle, crank, more), all measured on the left side; rear also z=(from, to).
    arm: dict(f=(from, to), y, ..) for armrest(); handle, crank: (f, y, angle, more ...). The left front door is a piece of its own.
    """
    y0, y1 = y
    bx = belt_x if belt_x is not None else X(y1, 0.2)
    for s in (1, -1):
        turn = lambda a: a if s > 0 else 180 - a
        jobs = [(D['zr'] + 0.012, D['zf'] - 0.012, 'door' if s > 0 else 'body', front)] + ([(*rear['z'], 'body', rear)] if rear else [])
        for a, b, part, q in jobs:
            C.part = part
            at = C.card(s, lambda yy: a, lambda yy: b, X, q['cv'], q['bands'], strips=q.get('strips', ()), nz=q.get('nz', 22))
            L = b - a
            if q.get('arm'):
                r = dict(q['arm'])
                f = r.pop('f')
                ay = r.pop('y')
                armrest(C, s, a + L * f[0], a + L * f[1], ay, X(ay, a), **r)
            for h in q.get('handle', ()) and [q['handle']]:
                p, m = at(h[0], h[1]); handle(C, p, m, a=turn(h[2]), **(h[3] if len(h) > 3 else {}))
            for h in q.get('crank', ()) and [q['crank']]:
                p, m = at(h[0], h[1]); crank(C, p, m, a=turn(h[2]), **(h[3] if len(h) > 3 else {}))
            if q.get('more'):
                q['more'](at, s, a, b)
            if lock:
                C.lathe([(0.006, 0), (0.0065, 0.018), (0.005, 0.024), (0, 0.025)], V(s * (bx + 0.012), y1 + 0.016, a + 0.09), V(0, 1, 0), lock, seg=10)
            garnish(C, s, a, b, bx, y1, part, gar)
            C.part = 'body'
        if kick:
            C.card(s, lambda yy: D['zf'] + 0.010, lambda yy: kick[0], X, [y0, kick[1]], [dict(mat=kick_mat, n=3)], nz=4)
    x1 = lambda yy, z: X(yy, z) + 0.004
    for s in (1, -1):                                           # the rubber in the gaps between the doors
        ys = np.linspace(y0, y1, C.seg(6, 2) + 1)
        for a, b in ([(D['zr'] - 0.018, D['zr'] - 0.004)] if s > 0 else [(D['zr'] - 0.018, D['zr'] + 0.016), (D['zf'] - 0.016, D['zf'] + 0.014)]):
            C.grid(np.array([[V(s * (X(float(q), a) + 0.004), q, z) for z in (a, b)] for q in ys]), ('rubber', 'rubber'), toward=V(0, 0.8, a))
    shut(C, 1, D['zr'] + 0.003, -1, D['y0'] + 0.01, y1, x1, 'door', jamb, latch=latch); shut(C, 1, D['zf'] - 0.003, 1, D['y0'] + 0.01, y1, x1, 'door', jamb)
    shut(C, 1, D['zr'] - 0.004, 1, floor_y - 0.03, y1, x1, 'body', jamb); shut(C, 1, D['zf'] + 0.004, -1, floor_y - 0.03, y1, x1, 'body', jamb)


def knobs(C, *each, **o):
    """Pull knobs on the dashboard: (x, y, label, material[, radius])."""
    for x, y, l, m, *r in each:
        p, n = C.face(x, y)
        C.knob(p, n, mat=('plastic', m), label=l, r=r[0] if r else 0.011, **o)


def ignition(C, x, y):
    p, m = C.face(x, y)
    C.lathe([(0.016, 0), (0.016, 0.004), (0.012, 0.007), (0, 0.007)], p, m, ('chrome', 'chrome'), seg=16)
    if not C.lod:
        C.box(p + m * 0.018, (0.003, 0.022, 0.024), ('brushed', 'metal'), r=0.001)
        a = np.linspace(0, 6.28, 14)
        C.tube(np.stack([p[0] + 0.011 * np.cos(a), p[1] - 0.022 + 0.011 * np.sin(a), np.full(14, p[2] + m[2] * 0.026)], 1), 0.0012, ('chrome', 'chrome'), sides=4)


def radio(C, p, m, name, w=0.262, h=0.074, scale=(0.170, 0.036), knob=('plastic', 'knob'), keys=5, plate=('chrome', 'chrome'), kr=0.0135, off=0.0, keymat=None):
    """A radio let into the dashboard: chrome face, lit scale, two knobs and its row of keys."""
    rot = np.array(basis(m))
    C.box(p + m * 0.004, (w, h, 0.014), plate, r=0.004, rot=rot)
    C.picture(name, p + m * 0.0115 + rot[1] * off, m, *scale, slot='lit')
    k = (w + scale[0]) / 4
    for x in (-k, k):
        c = p + m * 0.011 + rot[0] * x
        C.lathe([(kr + 0.0045, 0), (kr + 0.005, 0.004), (kr + 0.001, 0.006)], c, m, ('chrome', 'chrome'), seg=16)
        C.knob(c, m, r=kr, long=0.013, stem=0.004, mat=knob)
    for i in range(keys):
        C.box(p + m * 0.013 + rot[1] * (-h * 0.35) + rot[0] * ((i - (keys - 1) / 2) * scale[0] / keys), (scale[0] / keys * 0.8, h * 0.135, 0.010), keymat or knob, r=0.002, rot=rot)


def slides(C, p, m, name, w=0.108, h=0.038, at=((-0.017, 0.004), (0.025, -0.0115)), knob=('plastic', 'knob'), frame=True):
    """The heater's levers in their slots."""
    rot = np.array(basis(m))
    if frame:
        C.box(p + m * 0.002, (w + 0.010, h + 0.010, 0.008), ('chrome', 'chrome'), r=0.003, rot=rot)
    C.picture(name, p + m * (0.0065 if frame else 0.001), m, w, h)
    for dx, dy in at:
        C.box(p + m * 0.011 + rot[0] * dx + rot[1] * dy, (0.007, 0.010, 0.014), knob, r=0.002, rot=rot)


def bar(C, y, xs, r, mat=('chrome', 'chrome'), n=20, z=0.2, lift=0.0, sides=6, flat=None):
    """A moulding laid along the face of the dashboard."""
    q = []
    for x in np.linspace(xs[0], xs[1], C.seg(n, 5)):
        p, m = C.face(float(x), y(float(x)) if callable(y) else y, z)
        q.append(p + m * lift)
    C.tube(q, r, mat, sides=sides, caps=False, flat=flat, up=(0, 1, 0) if flat else None)


def bench(C, x, front, rear, y, low, back, mt, w, rolls=0.13, rake=0.09, sag=(), deep=0.007, pipe='piping', dip=0.035, thick=0.105, base=('vinyl', 'seat'), backing=('vinyl', 'card'), panel=(0.20, -0.02, 0.10, 0.455), soft=0.045, x0=None, way='x', end=0.045):
    """A bench: its cushion from z = front to rear with the top at y, and the back that rises behind it to `back`."""
    x0 = -x if x0 is None else x0
    ax = (x0 + rolls, x - rolls)
    z0, z1 = front, rear
    a = C.cushion([(z1 - 0.02, low), (z0, low, .02), (z0 + 0.012, y - 0.03, soft), (z0 - 0.10, y + 0.004, .10), (z1 + 0.02, y - dip, .05), (z1 - 0.05, y - dip - 0.015)], x0, x, end=end, crown=0.006, base=base,
                  zones=[dict(s=(panel[0], panel[1]), x=ax, mat=mt, w=w, deep=deep, pipe=pipe, dir=way)] if mt else (), sag=sag)
    h = back - y
    b = C.cushion([(z1 + 0.02, y - 0.10), (z1 + 0.005, y - 0.02, .03), (z1 - rake, back - 0.02, .055), (z1 - rake - thick, back - 0.03, .05), (z1 - rake - thick * 0.55, y - 0.22)], x0, x, end=end + 0.005, crown=0.006, base=base,
                  zones=([dict(s=(panel[2], panel[3] * h / 0.39), x=ax, mat=mt, w=w, deep=deep, pipe=pipe, dir=way)] if mt else []) + [dict(s=(h + 0.21, h + 0.8), mat=backing)], sag=[(q[0], 0.24, q[2] * 0.6, q[3]) for q in sag])
    return a, b


def rosary(C, at, long=0.13):
    """Beads and a small cross hung from the mirror."""
    if C.lod:
        return
    a = np.asarray(at, float)
    t = np.linspace(0, 1, 15)
    for s in (-1, 1):
        p = a + np.stack([s * 0.018 * np.sin(np.pi * t * 0.9), -long * t, 0 * t], 1)
        C.tube(p, 0.0008, ('plastic', 'black'), sides=4, caps=False)
        for q in p[1:-1:1]:
            C.dome(q, (0, -1, 0), 0.0032, 0.0032, ('wood', 'wood'), seg=6)
    c = a + V(0, -long - 0.022, 0)
    C.box(c, (0.005, 0.040, 0.004), ('wood', 'wood'), r=0.001); C.box(c + V(0, 0.008, 0), (0.025, 0.005, 0.004), ('wood', 'wood'), r=0.001)


def quarter(C, z0, z1, y0, y1, x, m=('vinyl', 'card')):
    """The lining beside the back of the rear seat."""
    for s in (1, -1):
        C.card(s, lambda y: z0, lambda y: z1, lambda y, z: x, [y0, y1], [dict(mat=m, n=3)], nz=4)
        garnish(C, s, z0, z1, x, y1)


def surround(C, front=True, r=0.014, mat=('paint', 'garnish'), sides=True, top=True, foot=False, inn=0.012, flat=(1.5, 0.8), lo=0.02, hi=0.02, side=0.75):
    """Mouldings along the edge of the windscreen (or the rear window), inside: they cover the joint between the glass, the pillars and the lining. `lo`, `hi`: where they stop short of its corners (m); `side`: how far a pane may be turned sideways and still be part of it."""
    G = C.shell.glass
    n = unit(np.cross(G[:, 1] - G[:, 0], G[:, 2] - G[:, 0]))
    zc = G[:, :, 2].mean(1)
    G = G[((zc > 0.25) & (zc < 1.25) if front else (zc < -0.45)) & (np.abs(n[:, 0]) < side) & (G[:, :, 1].min(1) > 0.86)]          # (not the lamps)
    if not len(G):
        return
    A, B = G.reshape(-1, 3), np.roll(G, -1, 1).reshape(-1, 3)

    def cut(axis, v):                                           # where the panes' edges cross a plane
        a, b = A[:, axis] - v, B[:, axis] - v
        k = a * b < 0
        t = (a[k] / (a[k] - b[k]))[:, None]
        return A[k] + (B[k] - A[k]) * t
    y0, y1, x1 = G[:, :, 1].min(), G[:, :, 1].max(), np.abs(G[:, :, 0]).max()
    back = V(0, 0, -inn if front else inn)

    def even(P, n):                                             # smoothed and laid out evenly
        P = np.array(P)
        for _ in range(2):
            P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
        t = np.linspace(0, L[-1], n)
        return np.stack([np.interp(t, L, P[:, k]) for k in range(3)], 1)
    if sides:
        for s in (1, -1):
            P = []
            for y in np.arange(y0 + lo, y1 - hi, 0.02):
                q = cut(1, float(y))
                q = q[q[:, 0] * s > 0.2]
                if len(q):
                    P.append(q[np.argmax(q[:, 0] * s)])
            if len(P) > 4:
                P = np.array(P)                                 # (one clean bow: the panes' edges are ragged)
                P = np.stack([np.polyval(np.polyfit(P[:, 1], P[:, k], 2), P[:, 1]) if k != 1 else P[:, 1] for k in range(3)], 1)
                C.tube(even(P, C.seg(12, 5)) + back + V(-0.006 * s, 0, 0), r, mat, sides=C.seg(8, 5), flat=flat, caps=True)
    for on, pick, dy in ((top, np.argmax, -0.006), (foot, np.argmin, 0.004)):
        if not on:
            continue
        P = []
        for x in np.arange(-x1 + 0.03, x1 - 0.02, 0.03):
            q = cut(0, float(x) + 1e-4)
            if len(q):
                P.append(q[pick(q[:, 1])])
        if len(P) > 4:
            P = np.array(P)
            if pick is np.argmin:          # (the foot of the glass is ragged: one clean bow)
                k = np.abs(P[:, 0]) < x1 - 0.06
                P = np.stack([P[:, 0]] + [np.polyval(np.polyfit(P[k, 0], P[k, j], 4), P[:, 0]) for j in (1, 2)], 1)[k]
            C.tube(even(P, C.seg(26, 9)) + back + V(0, dy, 0), r, mat, sides=C.seg(8, 5), flat=flat, caps=True)
