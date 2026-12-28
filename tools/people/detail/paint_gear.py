"""Stage 4 (numpy): layer 2, everything that is not clothes or head: python paint_gear.py <repo> <work dir>. Takes the neck and arms from skin2.npz; needs boots.npz and eyelets.npz (build.py)."""
import sys, os, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tex import *
from parts import BOX, COLS
WORK = sys.argv[2]; W = 2048; t0 = time.time(); say = lambda *a: print("[%5.1f]" % (time.time() - t0), *a, flush=True)
z = np.load(WORK + "/skin2.npz"); COL = z["col"].astype(F); R = z["rough"].astype(F); NX, NY = z["nx"].copy(), z["ny"].copy(); MASK = z["m"].copy()
line = lambda d, w: np.exp(-(d / w) ** 2)


def area(name):
    a = np.array(BOX[name]) * W; x0, y0, x1, y1 = np.round(a).astype(int); H, w = y1 - y0, x1 - x0; v, u = np.mgrid[0:H, 0:w].astype(F); return (slice(y0, y1), slice(x0, x1)), (u + .5) / w, (v + .5) / H
def lay(name, col, rough, h=None, mu=1e-4, mv=None, alpha=None):
    """col linear; h in metres; mu, mv: metres a texel."""
    s, u, v = area(name); COL[s] = srgb(np.broadcast_to(col, u.shape + (3,))) * 255; R[s] = 255 * np.broadcast_to(np.clip(rough, .05, 1) if alpha is None else alpha, u.shape); MASK[s] = True
    if h is not None: S = max(1 / mu, 1 / (mv or mu)); gy, gx = np.gradient(h); x, y = -gx * S, -gy * S; l = np.sqrt(1 + x * x + y * y); NX[s], NY[s] = x / l, y / l
    else: NX[s] = NY[s] = 0
flat = lambda u, v, su, sv, k=0: np.stack([u * su, v * sv, np.full_like(u, k)], -1).reshape(-1, 3)
def nz(u, v, su, sv, seed, o=1): return (fbm(flat(u, v, su, sv, seed * .37), 1, o, seed) if o > 1 else noise(flat(u, v, su, sv, seed * .37), 1, seed)).reshape(u.shape)
FONT = {k: v for k, v in zip("ABCDEFGHIJKLNOPRSTUV0123456789 M", ["7E1111117E", "7F49494936", "3E41414122", "7F4141221C", "7F49494941", "7F09090901", "3E4149497A", "7F0808087F", "00417F4100", "2040413F01", "7F08142241", "7F40404040", "7F0408107F", "3E4141413E", "7F09090906", "7F09192946", "4649494931", "01017F0101", "3F4040403F", "1F2040201F", "3E5149453E", "00427F4000", "4261514946", "2141454B31", "1814127F10", "2745454539", "3C4A494930", "0171090503", "3649494936", "064949291E", "0000000000", "7F020C027F"])}
def text(shape, s, cx, cy, size, rot=False):
    """Letters as a 0..1 field; cx, cy the middle and size the height, in texels. rot: read upwards."""
    H, w = shape; im = np.zeros(shape, F); px = size / 7; tot = len(s) * 6 - 1; yy, xx = np.mgrid[0:H, 0:w].astype(F); a, b = (yy - cy, -(xx - cx)) if rot else (xx - cx, yy - cy); gx, gy = a / px + tot / 2, b / px + 3.5
    for i, c in enumerate(s):
        q = FONT.get(c, FONT[" "])
        for k in range(5):
            bits = int(q[k * 2:k * 2 + 2], 16)
            for r in range(7):
                if bits >> r & 1: X, Y = i * 6 + k + .5, 6.5 - r; im = np.maximum(im, ss(.95, .45, np.hypot(np.maximum(np.abs(gx - X) - .25, 0), np.maximum(np.abs(gy - Y) - .25, 0)) + .25))
    return im


# ------------------------------------------------------------ boots
b = np.load(WORK + "/boots.npz"); ey = np.load(WORK + "/eyelets.npz")["P"]; tri, bar = raster(b["UV"], W); m = tri >= 0; P = sample(tri, bar, b["T"], b["P"]).astype(F); x, y, zz = P.T
N0 = np.zeros_like(b["P"]); f = np.cross(b["P"][b["T"][:, 1]] - b["P"][b["T"][:, 0]], b["P"][b["T"][:, 2]] - b["P"][b["T"][:, 0]]); [np.add.at(N0, b["T"][:, k], f) for k in range(3)]; N = sample(tri, bar, b["T"], N0 / np.linalg.norm(N0, axis=1, keepdims=True))
cx = np.interp(zz, [-.05, .02, .10, .16, .22], [.1135, .114, .1165, .118, .119]) + np.maximum(0, y - .09) * .06; dx = x - cx; big, med = fbm(P, 28, 3, 1), fbm(P, 120, 3, 2)
c = mix(lin([70, 45, 29]), lin([47, 30, 20]), np.clip(.5 + .5 * big + .3 * med, 0, 1)); h = np.zeros(len(P), F); rough = .56 + .07 * med; sew = np.zeros(len(P), F)
def seam(d, along, side=None, rows=(.0026, .0056), step=.0009, w=.0010):
    """A piece laid over another along d = 0 (d > 0: on top), with rows of stitches in it."""
    global h, c, sew
    k = 1 if side is None else side; h += k * ss(-w, w, d) * step * 1.0; q = line(d + .0004, .0006) * k; c = c * (1 - .42 * q)[:, None]
    for r in rows: s = line(d - r, .00052) * k; dash = ss(-.35, .15, np.cos(along * 2 * np.pi / .0042)); h[:] = h - s * .0002 + s * dash * .0004; sew[:] = np.maximum(sew, s * dash)
cap = zz - (.1735 - 5.5 * dx * dx); seam(cap, dx, rows=(.0026, .0056)); front = ss(.03, .05, zz)
vamp = (y - (.030 + 1.05 * np.clip(.118 - zz, -.02, .2) * 1.0)); q = (zz > .045) & (zz < .135) & (np.abs(dx) > .012); seam(-(zz - (.098 + .22 * (y - .06))) , y, side=np.where((y < .10) & (np.abs(dx) > .018), 1., 0.) * ss(.10, .092, y))
fac = .0245 - np.abs(dx); up = ss(.074, .080, y) * front; seam(fac, y, side=up, rows=(.0020,)); ton = ss(.0098, .0082, np.abs(dx)) * up; h -= ton * .0010; c *= (1 - .28 * ss(.0125, .0085, np.abs(dx)) * up)[:, None]
back = .0125 - np.abs(x - .1135); seam(back, y, side=ss(-.010, -.022, zz), rows=(.0020, .0040)); top = y - .1840; seam(top, dx, rows=(.0020,)); h += ss(.004, .010, top) * .0006
for e in ey:
    d = np.linalg.norm(P - e, axis=1); r = ss(.0036, .0031, d); hole = ss(.0019, .0015, d); c = mix(c, lin([134, 118, 88]), r * .9); c = mix(c, lin([12, 9, 8]), hole); h += (r - hole) * .0006; rough = np.where(r > .5, .33, rough)
br = ss(.118, .130, zz) * ss(.172, .160, zz) * ss(.030, .045, y); wv = noise(P, 60, 5) * .0035
cr = sum(line(zz + wv - q_ + .35 * dx * dx * 40, .0011) * a_ for q_, a_ in ((.133, .8), (.141, 1.), (.150, .9), (.158, .6))) * br; an = sum(line(y + noise(P, 45, 6) * .004 - q_ + .1 * zz, .0012) * a_ for q_, a_ in ((.098, .7), (.112, 1.), (.127, .7))) * ss(.045, .02, zz); cr = np.clip(cr + an * .8, 0, 1); h -= cr * .00055; c *= (1 - .22 * cr)[:, None]
d1, _, _, e2 = cells(P, 1 / .0013, 7); lat = ss(0, .2, e2 - d1); h += (lat - 1) * .00003 + fbm(P, 500, 2, 8) * .00004 + med * .00012
scuff = ss(.55, 1.15, fbm(P, 75, 4, 9) + .5 * ss(.185, .22, zz) + .35 * ss(-.03, -.048, zz) + .25 * np.abs(noise(P, (900, 120, 200), 10))) ; edge = line(cap - .0005, .0008) + line(top - .001, .001) * .6 + .5 * line(fac - .0004, .0008) * up
c = mix(c, lin([142, 104, 74]), np.clip(scuff * .30 + edge * .28, 0, .7)); rough += .17 * scuff; dust = ss(.060, .018, y) * np.clip(.55 + .6 * big + .3 * med, 0, 1); c = mix(c, lin([146, 122, 92]), dust * .34); rough += .22 * dust; c = mix(c, lin([140, 124, 96]), .07 * np.clip(N[:, 1], 0, 1) * front); c = mix(c, lin([150, 120, 82]), sew * .5)
hm = to_map(m, h); nx, ny = slopes(hm, to_map(m, P), m, np.zeros(m.shape, int)); COL[m] = srgb(c) * 255; R[m] = np.clip(rough, .3, .95) * 255; NX[m], NY[m] = nx[m], ny[m]; MASK |= m; say("boots")

# ------------------------------------------------------------ soles
s, u, v = area("sole"); n1 = nz(u, v, 60, 3, 11, 3); welt = ss(.70, .74, v); st = welt * line(v - .86, .05) * ss(-.2, .2, np.cos(u * 2 * np.pi * 190)); rib = line((v * 7 % 1) - .5, .22) * (v < .66)
c = mix(lin([44, 38, 33]), lin([92, 62, 42]), welt); c = mix(c, lin([186, 160, 118]), st * .85); c = mix(c, lin([128, 106, 80]), np.clip(ss(.55, 0, v) * .5 + .25 * n1 + .1, 0, .6)); lay("sole", c * (1 - .25 * rib)[..., None], .82 + .06 * n1, -line(v - .71, .03) * .0012 - rib * .0006 + st * .0005 + nz(u, v, 400, 16, 12, 2) * .00008, .78 / u.shape[1], .030 / u.shape[0])
s, u, v = area("tread"); g = ss(-.3, .1, np.cos(v * 2 * np.pi * 17)) * ss(-.7, -.2, np.cos(u * 2 * np.pi * 3)); n1 = nz(u, v, 12, 26, 13, 3); lay("tread", mix(lin([30, 27, 24]), lin([104, 86, 64]), np.clip(.25 + .5 * n1 + .35 * (1 - g), 0, .8)), .88, g * .0022, .13 / u.shape[1])

# ------------------------------------------------------------ hair: locks side by side, root at the top, each a few dozen strands that end where they like
s, u, v = area("hair"); H, w = u.shape; L_ = w / COLS; rng = np.random.default_rng(5); t = 1 - v[:, 0]; a = np.zeros((H, w), F); c = np.zeros((H, w, 3), F); nxh = np.zeros((H, w), F); zb = np.zeros((H, w), F); shine = np.zeros((H, w), F); xs = np.arange(w) + .5
for k in range(COLS):
    o = k * L_; bend = rng.normal(0, .06, 3)
    for i in range(78):
        q = i / 78; hw = rng.uniform(.85, 1.7) * (1 if i > 26 else 2.0); u0 = rng.uniform(.07, .93); tip = .5 + (u0 - .5) * rng.uniform(.25, .95) + bend[0]; end = (rng.uniform(.62, 1.0) if i > 26 else rng.uniform(.55, .82)); path = u0 + (tip - u0) * t ** 1.5 + .035 * np.sin(t * rng.uniform(3, 9) + rng.uniform(0, 6)) * t; tone = rng.beta(2, 2); gold = mix(lin([42, 29, 20]), lin([97, 69, 46]), tone ** 1.3); shift = rng.normal(0, .20); sheen_ = rng.random(); z_ = rng.random() * .8 + q * .4
        x_ = o + np.clip(path, .03, .97) * L_; wd = hw * np.interp(t, [0, .5 * end, end], [1, .95, .35]); d = np.abs(xs[None] - x_[:, None]); cov = np.clip(wd[:, None] - d + .5, 0, 1) * (t < end)[:, None]; on = cov > .25; hgt = z_ - (d / np.maximum(wd[:, None], .3)) ** 2 * .3; win = on & (hgt > zb)
        sh = (.66 + .34 * ss(0, .3, t))[:, None, None] * (1 - .34 * np.clip(d / np.maximum(wd[:, None], .3), 0, 1) ** 2)[..., None]; c = np.where(win[..., None], gold * sh, c); nxh = np.where(win, np.clip((xs[None] - x_[:, None]) / np.maximum(wd[:, None], .5) * .5, -.6, .6) + shift, nxh); shine = np.where(win, sheen_, shine); zb = np.where(win, hgt, zb); a = np.maximum(a, cov)
empty = a < .05; ref = np.where(empty[..., None], 0, c).sum(0) / np.maximum((~empty).sum(0), 1)[:, None]; ref[ref.sum(1) == 0] = c[~empty].mean(0); c = np.where(empty[..., None], ref[None], c); lay("hair", c, 0, alpha=a); NX[s] = np.clip(nxh, -.8, .8); NY[s] = shine * 1.6 - .8; say("hair, solid %.2f" % (a > .42).mean())

# ------------------------------------------------------------ the eye: seen from straight ahead, r = 1 at its rim
s, u, v = area("eye"); X, Y = u * 2 - 1, v * 2 - 1; X, Y = X / .98, Y / .98; r = np.hypot(X, Y); an = np.arctan2(Y, X); ir = r / .42; pt = np.stack([np.cos(an) * 3, np.sin(an) * 3, ir * .5], -1).reshape(-1, 3); fib = noise(pt * [7, 7, 2], 1, 21).reshape(r.shape) * .6 + noise(pt * [17, 17, 3], 1, 22).reshape(r.shape) * .5
i_ = mix(lin([50, 78, 106]), lin([112, 144, 168]), np.clip(.45 + .6 * fib - .15 * (ir - .6), 0, 1)); i_ = mix(i_, lin([150, 136, 104]), ss(.60, .40, ir + .06 * fib) * .34); i_ = i_ * (1 - .72 * ss(.80, 1.0, ir))[..., None] * (1 - .35 * ss(.46, .36, ir))[..., None]
i_ = mix(i_, lin([7, 7, 9]), ss(.40, .355, ir + .012 * fib)); vn = np.abs(noise(np.stack([X * 5, Y * 9, X * 0 + 3], -1).reshape(-1, 3), 1, 23).reshape(r.shape) + .4 * noise(np.stack([X * 13, Y * 21, X * 0], -1).reshape(-1, 3), 1, 24).reshape(r.shape)); w_ = mix(lin([206, 198, 190]), lin([190, 146, 132]), ss(.60, 1.0, r) * .75); w_ = mix(w_, lin([176, 84, 74]), ss(.045, .0, vn) * ss(.58, .85, r) * .42)
w_ *= (1 - .30 * ss(.10, .60, Y))[..., None]; e = mix(i_ * (1 - .38 * ss(.05, .5, Y))[..., None], w_, ss(.965, 1.05, ir)); lay("eye", e, np.where(ir < 1.05, .06, .14), nz(u, v, 9, 9, 25, 2) * .00003, .031 / u.shape[1]); say("eye")

# ------------------------------------------------------------ the watch's dial, under glass
s, u, v = area("dial"); X, Y = (u * 2 - 1) / .96, (v * 2 - 1) / .96; r = np.hypot(X, Y); an = (np.arctan2(X, Y) / (2 * np.pi)) % 1; px = 2 / u.shape[1]; n1 = nz(u, v, 5, 5, 31, 4); c = mix(lin([218, 210, 188]), lin([186, 168, 132]), np.clip(.25 + .5 * n1 + .5 * ss(.6, 1, r), 0, 1)); h = np.zeros(u.shape, F)
near60 = np.abs((an * 60 + .5) % 1 - .5) * 2 * np.pi * r / 60; near12 = np.abs((an * 12 + .5) % 1 - .5) * 2 * np.pi * r / 12; ink = ss(.009, .004, near60) * ss(.865, .875, r) * ss(.945, .935, r); ink = np.maximum(ink, ss(.007, .002, np.abs(r - .87))); hour = np.round(an * 12) % 12; bar_ = ss(.030, .022, near12) * ss(.655, .667, r) * ss(.835, .823, r) * (hour % 3 != 0)
num = np.zeros(u.shape, F); sz = u.shape[1]
for tx, q in (("12", 0), ("3", 3), ("6", 6), ("9", 9)): num = np.maximum(num, text(u.shape, tx, sz * (.5 + .48 * .66 * np.sin(q * np.pi / 6)), sz * (.5 + .48 * .66 * np.cos(q * np.pi / 6)), sz * .105))
lab = text(u.shape, "MIRAMAR", sz * .5, sz * .665, sz * .032) * .8 + text(u.shape, "17 JEWELS", sz * .5, sz * .335, sz * .022) * .6; lume = ss(.028, .018, np.hypot(near12, r - .905)) * (hour % 3 == 0); k = np.clip(np.maximum.reduce([ink * .85, bar_, num, lab]), 0, 1); c = mix(c, lin([38, 32, 27]), k); c = mix(c, lin([196, 156, 92]), lume)
c *= (1 - .55 * ss(.93, 1.0, r))[..., None]; c *= (1 - .22 * ss(.10, .0, np.abs(r - .02)))[..., None]; scr = sum(line((X * np.cos(q) + Y * np.sin(q)) - o, .004) * ss(ln, ln * .6, np.abs(-X * np.sin(q) + Y * np.cos(q) - o2)) for q, o, o2, ln in ((.6, .3, -.2, .3), (1.9, -.42, .1, .22), (2.5, .1, .4, .18))); lay("dial", c, .07 + .12 * np.clip(scr, 0, 1), scr * -.000006, .032 / sz); say("dial")

# ------------------------------------------------------------ dog tags, 28 by 50 mm, stamped
s, u, v = area("tag"); H, w = u.shape; n1, n2 = nz(u, v, 4, 7, 41, 4), nz(u, v, 60, 60, 42, 2); T_ = np.zeros(u.shape, F)
for i, t_ in enumerate(("HALE", "CALVIN R", "RA 19 442 718", "T62   O", "NO PREF")): T_ = np.maximum(T_, text(u.shape, t_, w * (.25 + .135 * i), H * .47, w * .083, True))
hole = ss(.0026, .0021, np.hypot((u - .5) * .0278, (v - .917) * .0504)); lipd = ss(.0036, .0028, np.hypot((u - .5) * .0278, (v - .917) * .0504)) - hole; sc = np.zeros(u.shape, F); rng = np.random.default_rng(8)
for _ in range(46): q, o, l0, l1 = rng.uniform(0, np.pi), rng.uniform(-.8, .8), rng.uniform(-.6, .6), rng.uniform(.04, .3); A, B = (u - .5) * np.cos(q) + (v - .5) * 1.8 * np.sin(q), -(u - .5) * np.sin(q) + (v - .5) * 1.8 * np.cos(q); sc = np.maximum(sc, line(A - o * .5, .0035) * ss(l1, l1 * .7, np.abs(B - l0)) * rng.uniform(.3, 1))
halo = np.clip(T_ * 0 + ss(.0, .9, T_) * (1 - ss(.55, .95, T_)), 0, 1); c = mix(lin([176, 174, 168]), lin([120, 114, 104]), np.clip(.30 + .55 * n1 + .5 * halo, 0, 1)); c = mix(c, lin([206, 204, 198]), np.clip(ss(.7, 1, T_) * .6 + sc * .5, 0, 1)); c = mix(c, lin([10, 9, 8]), hole); lay("tag", c, np.clip(.36 + .10 * n1 + .05 * n2 - .08 * ss(.7, 1, T_) + .1 * sc, .2, .7), T_ * .00042 + lipd * .0004 - sc * .00003 + n2 * .000006, .0278 / w, .0504 / H); say("tags")


# ------------------------------------------------------------ leather straps, metal, small things
def strap(name, lx, ly, dark, light, sd, rows, holes=(), step=.0032, wear=1.):
    s, u, v = area(name); X, Y = u * lx, (v - .5) * ly; Q = np.stack([X, Y, X * 0 + sd], -1).reshape(-1, 3); sh = u.shape; n1, n2 = fbm(Q, 45, 4, sd).reshape(sh), fbm(Q, (70, 240, 1), 3, sd + 1).reshape(sh); d1, _, _, e2 = cells(Q, 1 / .0011, sd + 2); lat = ss(0, .2, (e2 - d1)).reshape(sh); e = ly / 2 - np.abs(Y)
    c = mix(lin(dark), lin(light), np.clip(.35 + .5 * n1 + .25 * n2, 0, 1)); h = (lat - 1) * .000028 + n1 * .0001; st = np.zeros(sh, F)
    for r in rows: k = line(e - r, .00045); dash = ss(-.25, .25, np.cos(X * 2 * np.pi / step)); h += -k * .0002 + k * dash * .0004; st = np.maximum(st, k * dash)
    w_ = np.clip(ss(.0016, .0002, e) * .8 + ss(.35, .9, n2 + .3 * n1) * .5, 0, 1) * wear; c = mix(c, lin(np.array(light) * 1.32), w_ * .55); c = mix(c, lin([184, 150, 104]), st * .75); ro = .46 + .08 * n1 + .12 * w_ + .03 * lat
    for hx in holes: d = np.hypot(X - hx, Y); k = ss(.0028, .0022, d); c = mix(c, lin([14, 10, 8]), k); h -= k * .0012; q = ss(.0052, .003, d) - k; c = c * (1 - .3 * q)[..., None]; h -= q * .0002; stretch = line(Y, .004) * ss(.02, .004, np.abs(X - hx)) * .2; c = c * (1 - stretch)[..., None]
    lay(name, c, ro, h, lx / sh[1], ly / sh[0])
strap("belt", 1.0, .0384, [98, 63, 41], [140, 93, 61], 51, (.0034,), holes=[.14 - .030 * i - .012 for i in range(4)]); strap("strap", .23, .0188, [74, 46, 30], [116, 76, 50], 55, (.0021,), step=.0026)
s, u, v = area("metal"); n1 = nz(u, v, 220, 3, 61, 3); n2 = nz(u, v, 5, 5, 62, 4); sc = np.zeros(u.shape, F)
for _ in range(60): q, o, l0, l1 = rng.uniform(0, np.pi), rng.uniform(-.7, .7), rng.uniform(-.6, .6), rng.uniform(.05, .35); A, B = (u - .5) * np.cos(q) + (v - .5) * np.sin(q), -(u - .5) * np.sin(q) + (v - .5) * np.cos(q); sc = np.maximum(sc, line(A - o, .0028) * ss(l1, l1 * .7, np.abs(B - l0)) * rng.uniform(.2, 1))
lay("metal", mix(lin([192, 188, 180]), lin([146, 136, 120]), np.clip(.28 + .5 * n2, 0, 1)), .27 + .07 * n1 + .10 * n2 + .12 * sc, n1 * .000004 - sc * .000012, 8e-5)
s, u, v = area("dark"); lay("dark", lin([26, 19, 16]) * (1 + .3 * nz(u, v, 30, 30, 65))[..., None], .85)
s, u, v = area("button"); X, Y = (u - .5) / .48, (v - .5) / .48; r = np.hypot(X * .96, Y * .96); n1 = nz(u, v, 4, 9, 66, 4); hl = ss(.115, .075, np.hypot(np.abs(X) - .19, np.abs(Y) - .19)); th = ss(.07, .03, np.abs(np.abs(X) - .19)) * (np.abs(Y) < .2); c = mix(lin([150, 124, 92]), lin([96, 72, 50]), np.clip(.45 + .7 * n1, 0, 1)); c = mix(c, lin([24, 18, 14]), hl); c = mix(c, lin([170, 152, 118]), th * .85); lay("button", c * (1 - .3 * ss(.86, 1.0, r))[..., None], .34, (ss(.62, .74, r) - ss(.9, 1.02, r)) * .0007 - hl * .0006 + th * .0004, .0125 / u.shape[1])
s, u, v = area("lace"); br = np.sin((u * 14 + v * 4) * 2 * np.pi) * np.sin((u * 14 - v * 4) * 2 * np.pi); c = lin([62, 45, 32]) * (1 + .35 * br + .2 * nz(u, v, 9, 9, 67, 2))[..., None]; lay("lace", c, .72, br * .00025, .008 / u.shape[1] * 1.6)
yy, xx = nearest(MASK); COL = COL[yy, xx]; R = R[yy, xx]; NX, NY = NX[yy, xx], NY[yy, xx]; np.savez(WORK + "/layer2.npz", col=COL.round().clip(0, 255).astype(np.uint8), rough=R.round().clip(0, 255).astype(np.uint8), nx=NX, ny=NY); say("done")
save_png(WORK + "/look_gear.png", np.concatenate([COL[::2, ::2], np.stack([NX, NY, NX * 0], -1)[::2, ::2] * 127 + 128], 1))
