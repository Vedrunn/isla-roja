"""Stage 2 (numpy): Calvin's skin. python paint_skin.py <repo> <work dir> <1 head | 2 neck and arms> [size]
Writes <work>/skin<layer>.npz: colour (sRGB), roughness and the normal's x and y over the picture, and which texels are skin.
Everything is painted from the place on the body, not on the picture, so the charts meet without a seam. Lengths are metres."""
import sys, os, re, json, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pbin
from tex import *
REPO, WORK, LAYER = sys.argv[1], sys.argv[2], int(sys.argv[3]); W = int(sys.argv[4]) if len(sys.argv) > 4 else 2048
t0 = time.time(); say = lambda *a: print("[%5.1f]" % (time.time() - t0), *a, flush=True)
j, L = pbin.read(REPO + "/assets/people/calvin.pbin.b64"); d = L[0]; z = np.load(WORK + "/skin.npz")
Vp, T, UV, chart = z["P"], z["T"], z["UV"], z["chart"]; C0 = lin(d["color"][z["used"], :3])
N0 = np.zeros_like(Vp); fn = np.cross(Vp[T[:, 1]] - Vp[T[:, 0]], Vp[T[:, 2]] - Vp[T[:, 0]])
for k in range(3): np.add.at(N0, T[:, k], fn)
N0 /= np.linalg.norm(N0, axis=1, keepdims=True)
# what hero_export.py painted into the vertex colours, read back: lips, stubble, hairline, eyebrows
rg, gb, lum = C0[:, 0] / C0[:, 1], C0[:, 1] / np.maximum(C0[:, 2], 1e-4), C0.mean(1); inner = np.zeros(len(Vp), bool); inner[T[(chart >= 5) & (chart < 8)]] = True
face = (Vp[:, 1] > 1.5) & (Vp[:, 2] > .07)
lipsV = ss(1.86, 2.06, rg) * (np.abs(Vp[:, 0]) < .034) * (np.abs(Vp[:, 1] - 1.557) < .017) * face
stubV = ss(1.515, 1.47, gb) * (Vp[:, 1] < 1.625) * (Vp[:, 1] > 1.44) * (1 - lipsV)
scalpV = ss(.115, .045, lum) * ((Vp[:, 1] > 1.66) | (Vp[:, 2] < .078)) * (Vp[:, 1] > 1.53)
browV = ss(.11, .05, lum) * (Vp[:, 1] > 1.625) * (Vp[:, 1] < 1.665) * (Vp[:, 2] > .08) * (scalpV < .5)
m1 = np.nonzero(z["layer"] == LAYER)[0]
# (the two arms share a layout: painted once, from the left)
m1 = m1[(chart[m1] != 3) & (chart[m1] != 4)]
tri, bar = raster(UV[m1], W); M = tri >= 0; Tm = T[m1]; ch = np.where(M, chart[m1][tri], -1)
P = sample(tri, bar, Tm, Vp); N = sample(tri, bar, Tm, N0); N /= np.linalg.norm(N, axis=1, keepdims=True)
g = lambda a: sample(tri, bar, Tm, a)
c = ch[M]; x, y, zz = P.T; ax = np.abs(x); n = len(P); say("texels", n)
lips, stub, scalp, brow = g(lipsV), g(stubV), g(scalpV), g(browV)
head = LAYER == 1; arm = (c == 1) | (c == 2)
# where a beard grows: the jaw below a line from the ear to the corner of the mouth, the upper lip, the chin, and thinning out down the throat
if not arm.all():
    upper = np.interp(zz, [.0, .03, .075, .105, .13], [1.600, 1.596, 1.572, 1.562, 1.566]); jaw = ss(upper + .006, upper - .008, y) * ss(.004, .022, zz) * ss(1.484, 1.512, y); tash = ss(.034, .027, ax) * ss(1.5785, 1.5735, y) * ss(1.550, 1.556, y) * ss(.105, .118, zz)
    stub = np.clip(np.maximum(jaw * (.62 + .38 * ss(.09, .12, zz)), tash) , 0, 1) * (1 - lips) * (~arm)
G = lambda px, py, pz, r: np.exp(-(((ax - px) ** 2 + (y - py) ** 2 + (zz - pz) ** 2) / (r * r)))   # a soft ball on both sides
line = lambda d, w: np.exp(-(d / w) ** 2)
h = np.zeros(n, F); GRAIN = 1.

# ------------------------------------------------------------------ colour: blood, sun, beard
# The look he always had: the colours hero_export.py gave him (tan, eyebrows, lips, the shadow of a beard), and over them what the people shader worked out per pixel
# (peopleshader.js: blotches, the blood in cheeks and nose, spots, the shade under the eyes). Only his old hairline is taken out: it is painted again further down, to fit the new hair.
lo, mid, fine = fbm(P, 38, 3, 1), fbm(P, 130, 3, 2), fbm(P, 700, 2, 3); red = lin([172, 108, 86])
e_ = np.unique(np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0); _, wl = np.unique(np.round(Vp, 5), axis=0, return_inverse=True); wl = wl.ravel(); e_ = wl[e_]; nw = wl.max() + 1
cnt = np.bincount(wl, minlength=nw)[:, None]; Cw = np.zeros((nw, 3)); np.add.at(Cw, wl, C0); Cw /= cnt; dark = np.zeros(nw); np.maximum.at(dark, wl, scalpV); hid = dark > .004
for _ in range(2):
    q = hid.copy(); np.logical_or.at(q, e_[:, 0], hid[e_[:, 1]]); np.logical_or.at(q, e_[:, 1], hid[e_[:, 0]]); hid = q
bw = np.zeros(nw); np.maximum.at(bw, wl, browV); hid &= bw < .05; Xw = np.zeros(nw); Xw[wl] = np.abs(Vp[:, 0]); tail = (bw > .02) & (Xw > .0535); hid |= tail; Yw = np.zeros(nw); Yw[wl] = Vp[:, 1]; hid |= (Xw > .2) & (Yw > .902) & (Yw < .962); bw[tail] = 0     # (and the shade of his old watch: both arms are painted from the left one)
#     # (the hook at the end of the eyebrow was a slip of the brush)
Cw[hid] = np.median(Cw[~hid & (bw < .05)], 0); deg = np.zeros(nw); np.add.at(deg, e_[:, 0], 1); np.add.at(deg, e_[:, 1], 1)
for _ in range(400): q = np.zeros((nw, 3)); np.add.at(q, e_[:, 0], Cw[e_[:, 1]]); np.add.at(q, e_[:, 1], Cw[e_[:, 0]]); q /= np.maximum(deg, 1)[:, None]; Cw[hid] = q[hid]
col = g(Cw[wl]).astype(F); say("old colour", (srgb(col.mean(0)) * 255).round())
blotch = .275 * noise(P, 34, 1) + .15 * noise(P * 2.1 + 3.7 / 34, 34, 2) + .075 * noise(P * 4.3 + 9.1 / 34, 34, 3); spot = .5 + .5 * noise(P, 260, 4); flush = 0; oily = 0
if head:
    flush = np.exp(-((ax - .042) ** 2 + (y - 1.622) ** 2) * 1500) * ss(.03, .08, zz) + np.exp(-(ax * ax + (y - 1.625) ** 2) * 4500) * ss(.085, .105, zz); oily = ss(.05, 0, ax) * ss(.06, .09, zz)
    col *= 1 - .13 * (np.exp(-((ax - .033) ** 2 * 1600 + (y - 1.648) ** 2 * 9000)) * ss(.05, .08, zz))[:, None]
col = mix(col, col * np.array([1.07, .93, .92], F), np.clip(flush * .75 + blotch * .6, -.4, 1)) * np.array([1.13, 1.09, 1.05], F); col *= (1 - .10 * ss(.72, .92, spot))[:, None]
if arm.any():
    r = json.loads(re.search(r"CALVIN_RIG = (\{.*\});", open(REPO + "/src/herobones.js").read()).group(1))["bones"]; J = {}
    for nm, p, bx, by, bz in r: J[nm] = np.array([bx, by, bz]) + (J[r[p][0]] if p >= 0 else 0)
    hand = ss(J["LeftHand"][1] + .01, J["LeftHand"][1] - .03, y); back = (c == 1); say("hand joint", J["LeftHand"].round(3))
say("colour")

# ------------------------------------------------------------------ relief: pores, the lattice of fine lines, folds
nose = np.exp(-((ax / .02) ** 2 + ((y - 1.595) / .022) ** 2)) * ss(.115, .135, zz) if not arm.all() else 0
cheek = (G(.04, 1.59, .12, .026) if not arm.all() else 0)
pore = np.clip(.28 + .75 * nose + .6 * cheek, 0, 1) * (1 - lips) * np.where(arm, .6, 1)
d1, h1, _, _ = cells(P, 1 / .00105, 21); pit = ss(.40, .06, d1 / (.62 + .5 * h1[:, 0])) * pore; h -= pit * .00003
d2, _, _, e2 = cells(P * [1, 1.25, 1], 1 / .00072, 22); lat = ss(.0, .22, e2 - d2); h += (lat - 1) * .000008 * (1 - lips)
OLD = 3.9 * .5 * (noise(P, 1400, 23) * .00008 + noise(P, 760, 25) * .00005 + noise(P, 330, 24) * .000045) * GRAIN * (1 - .5 * lips); h += OLD     # (the grain of his skin, as strong as it was)
col *= (1 - .08 * pit - .03 * (1 - lat) + .02 * fine)[:, None]
if head:
    wob = noise(P, 60, 31) * .0016 + noise(P, 170, 32) * .0005
    fore = ss(1.640, 1.650, y) * ss(1.688, 1.676, y) * ss(.05, .03, ax) * (zz > .09)
    for yy, amt in ((1.6555, .7), (1.6635, 1.), (1.6722, .6)): k = line(y + wob - yy + .06 * ax * ax * 20, .0007) * fore * np.clip(.65 + .6 * noise(P, 55, 33), 0, 1); h -= k * amt * .000075; col *= (1 - .05 * k * amt)[:, None]
    frown = line(ax - .0068 - wob * .4, .0007) * ss(1.627, 1.633, y) * ss(1.65, 1.642, y) * (zz > .12); h -= frown * .00011
    an = np.arctan2(y - 1.6235, ax - .0435); rr = np.hypot(y - 1.6235, ax - .0435)
    crow = line(np.sin(an * 7 + noise(P, 90, 34)), .28) * ss(.002, .006, rr) * ss(.018, .010, rr) * (np.abs(an) < .85) * (ax > .044); h -= crow * .00006; col *= (1 - .04 * crow)[:, None]
    bag = np.hypot((ax - .030) / 1.5, y - 1.6225); k = line(bag - .0128 - wob * .3, .0010) * (y < 1.6165) * (zz > .09); h -= k * .00007; h += line(bag - .0098, .0022) * (y < 1.618) * (zz > .09) * .00010
    q = np.clip((1.587 - y) / .030, 0, 1); k = line(ax - (.0205 + .0165 * q ** .9) - wob * .4, .0017) * ss(1.590, 1.584, y) * ss(1.552, 1.563, y) * (zz > .10); h -= k * .00018; col *= (1 - .05 * k)[:, None]
    st = noise(P * [1, 1, 1], (1150, 90, 260), 41) * .6 + noise(P, (2300, 160, 500), 42) * .4; h += lips * (st * .00005 - np.abs(st) * .00006)
    lc = mix(lin([178, 116, 100]), lin([154, 92, 80]), np.clip(.45 + .5 * st + .3 * lo, 0, 1)); col *= (1 + .10 * st * lips)[:, None]
else:
    k = sum(line(y - yy + noise(P, 40, 35 + i) * .002 + .35 * ax * ax * 10, .0011) for i, yy in enumerate((1.497, 1.474))) * (~arm) * ss(.07, .05, ax); h -= k * .00008; col *= (1 - .04 * k)[:, None]
# ------------------------------------------------------------------ stubble: a hair in every cell, lying down the face
if not arm.all():
    Q = P + np.stack([noise(P, 90, 50), noise(P, 90, 51), noise(P, 90, 52)], -1) * .0004
    for seed, sp, amt in ((61, .00078, 1.), (62, .00098, .8)):
        _, hs, off, _ = cells(Q * [1, .55, 1], 1 / sp, seed); off = off * sp; off[:, 1] /= .55
        lean = (hs[:, 1] - .5) * .9; dx = off[:, 0] + off[:, 1] * lean; dz = off[:, 2] * .55; r = np.sqrt(dx * dx + dz * dz)
        den = np.clip(stub * (1.0 + .5 * noise(P, 60, 63)) + .16 * ss(.12, .5, scalp), 0, 1)
        k = ss(.000165, .00005, r) * ss(.00052, .0003, np.abs(off[:, 1])) * (hs[:, 0] < den) * (scalp < .7); col = mix(col, lin([66, 48, 38]), k * .28 * amt); h += k * .00002
    say("stubble")
if arm.any():
    # veins on the back of the hand and the forearm, hairs down the arm, creases at the joints, nails
    A_ = np.array([[.80, .36, -.48], [-.10, .86, .50], [.59, -.36, .72]]); out_ = np.array([1., 0, 0]); W_ = J["LeftHand"]; dr = (J["finger3-1.L"] - W_) / np.linalg.norm(J["finger3-1.L"] - W_); out_ = out_ - dr * (out_ @ dr); out_ /= np.linalg.norm(out_); sd = np.cross(dr, out_)
    loc = lambda p: np.array([(p - W_) @ dr, (p - W_) @ sd]); K_ = [loc(J["finger%d-1.L" % f]) for f in (2, 3, 4, 5)]; al, la = (P - W_) @ dr, (P - W_) @ sd; vein = np.zeros(n, F); wv = noise(P, 34, 70) * .0022 + noise(P, 85, 71) * .0007
    m_ = lambda i: (K_[i] + K_[i + 1]) / 2; wr_ = K_[1][1] * .4
    for pts, amt in (([m_(0) * [.95, 1], [.045, wr_ + .010], [.012, wr_ + .006], [-.05, wr_ + .004], [-.12, wr_ + .013], [-.19, wr_ + .018]], .8), ([m_(1) * [.95, 1], [.050, wr_ - .001], [.030, wr_ + .008]], .9), ([m_(2) * [.95, 1], [.055, wr_ - .010], [.015, wr_ - .009], [-.04, wr_ - .012], [-.11, wr_ - .007], [-.17, wr_ - .014]], 1.), ([[-.05, wr_ + .004], [-.075, wr_ - .004], [-.105, wr_ - .008]], .7)):
        pts = np.array(sorted(map(tuple, pts))); q = np.linspace(pts[0, 0], pts[-1, 0], 90); v = np.interp(q, pts[:, 0], pts[:, 1])
        for _ in range(60): v[1:-1] = (v[:-2] + 2 * v[1:-1] + v[2:]) / 4
        sl = np.interp(al, q, np.gradient(v, q)); d_ = np.abs(la + wv - np.interp(al, q, v)) / np.sqrt(1 + sl * sl); vein = np.maximum(vein, line(d_, .0016) * ss(pts[0, 0], pts[0, 0] + .02, al) * ss(pts[-1, 0], pts[-1, 0] - .014, al) * amt)
    vein = vein * ss(.15, .55, N @ out_) * np.clip(.75 + .5 * noise(P, 22, 74), 0, 1); say("veins", loc(J["finger3-1.L"]).round(3))
    h += vein * .00030; col = mix(col, lin([134, 116, 106]), vein * .20)
    _, hs, off, _ = cells(P * [1, .16, 1] + noise(P, 40, 75)[:, None] * [.0006, 0, .0006], 1 / .0011, 76); off = off * .0011; r = np.hypot(off[:, 0] + off[:, 1] * (hs[:, 1] - .5) * 1.2, off[:, 2] * .8)
    hair = ss(.00026, .00006, r) * (hs[:, 0] < np.where(back, .62, .16)) * arm * ss(.80, .88, y) * ss(.0005, .0003, np.abs(off[:, 1])); col = mix(col, lin([84, 60, 42]), hair * .26); h += hair * .00001
    FING = {}
    for f in range(1, 6):
        j1, j2, j3 = (J["finger%d-%d.L" % (f, k)] for k in (1, 2, 3)); near = Vp[(z["part"] == 1) & (np.linalg.norm(Vp - j3, axis=1) < .04)]; dr = (j3 - j2) / np.linalg.norm(j3 - j2); near = near[np.linalg.norm(np.cross(near - j3, dr), axis=1) < .011]
        tip = j3 + dr * ((near - j3) @ dr).max(); FING[f] = (j1, j2, j3, tip, dr)
    own = np.full(n, 0); bd = np.full(n, 9.)
    for f, (j1, j2, j3, tip, dr) in FING.items():
        ab = tip - j2 * 1.0; tt = np.clip(((P - j2) @ ab) / (ab @ ab), 0, 1); dd = np.linalg.norm(P - j2 - tt[:, None] * ab, axis=1); b = dd < bd; bd[b] = dd[b]; own[b] = f
    for f, (j1, j2, j3, tip, dr) in FING.items():
        s = (own == f) & (bd < .016) & arm; k = np.nonzero(s)[0]
        if not len(k): continue
        out = np.array([1., 0, 0]) if f > 1 else np.array([.35, .1, .93]); out = out - dr * (out @ dr); out /= np.linalg.norm(out); side = np.cross(dr, out)
        q = P[k] - j3; al = q @ dr; la = q @ side; up = N[k] @ out; full = (tip - j3) @ dr; wd = max(.0052, np.percentile(np.abs(la[al > full * .4]), 96))
        for jj, amt in ((j2, 1.), (j3, .8)):
            a = (P[k] - jj) @ dr + noise(P[k], 260, 80 + f) * .0006
            cr = (line(a, .0007) + .8 * line(a - .0026, .0006) + .8 * line(a + .0025, .0006) + .5 * line(a - .0048, .0006)) * ss(-.05, .35, up); h[k] -= cr * .00013 * amt; col[k] *= (1 - .09 * cr * amt)[:, None]
            col[k] = mix(col[k], red, .30 * amt * line(a, .008) * ss(0, .5, up)); pc = line(a, .0008) * ss(-.1, -.5, up); h[k] -= pc * .00022; col[k] *= (1 - .12 * pc)[:, None]
        # the nail: a rounded plate on the outer half of the last joint
        t = (al - full * .46) / (full * .50); w = np.abs(la) / (wd * .80); sh = np.where(t < .5, np.sqrt(np.maximum(0, 1 - ((.5 - np.clip(t, 0, .5)) / .5) ** 4)), 1.); nail = ss(1.02, .94, w / np.maximum(sh, .05)) * ss(0, .06, t) * ss(1.03, .99, t) * ss(.15, .4, up)
        rim = np.clip(ss(1.22, 1.0, w / np.maximum(sh, .05)) * ss(-.12, 0, t) * ss(1.03, .99, t) * ss(.1, .35, up) - nail, 0, 1)
        nc = mix(lin([184, 136, 116]), lin([194, 158, 138]), ss(.20, .08, t) * ss(.8, .3, w)); nc = mix(nc, lin([196, 176, 152]), ss(.90, .95, t)); col[k] = mix(col[k], nc, nail * .85); col[k] = mix(col[k], lin([150, 92, 74]), rim * .4); h[k] = h[k] * (1 - .95 * nail) + nail * .00006 - rim * .00010
        lips_like = nail; pore[k] *= 1 - nail; stub[k] = 0; brow[k] = 0
        if "NAIL" not in globals(): NAIL = np.zeros(n, F)
        NAIL[k] = np.maximum(NAIL[k], nail)
    pl = (~back) & arm & (bd > .013); k = (line(noise(P, 26, 90) + .7 * noise(P @ A_, 31, 92), .035) + .5 * line(noise(P @ A_, 55, 91) + .6 * noise(P, 60, 93), .03)) * pl * hand; h -= k * .00012; col *= (1 - .06 * k)[:, None]; say("hands")
# ------------------------------------------------------------------ the insides, the scalp, the eyelids' rims
ins = (c >= 5) & (c < 8)
if ins.any(): col[ins] = mix(col[ins], lin([120, 48, 44]), .7); h[ins] = 0
rough = np.clip(.56 - .16 * oily + .07 * noise(P, 90, 100), .3, .8)
if head:
    rough = rough * (1 - .5 * lips) + .5 * lips * (.42 + .06 * st)
    lash = np.zeros(len(Vp), bool); eyeT = (chart == 6) | (chart == 7); a = np.zeros(len(Vp), bool); a[T[eyeT]] = True; b = np.zeros(len(Vp), bool); b[T[chart == 0]] = True; rim = Vp[a & b]
    ed = np.concatenate([T[chart == 0][:, q] for q in ([0, 1], [1, 2], [2, 0])]); ed = ed[(a & b)[ed].all(1)]; rim = np.concatenate([Vp[ed[:, 0]] + (Vp[ed[:, 1]] - Vp[ed[:, 0]]) * q for q in np.linspace(0, 1, 8)])
    rim = np.unique(np.round(rim, 5), axis=0)
    e = np.nonzero((np.abs(ax - .030) < .022) & (np.abs(y - 1.6225) < .012) & (zz > .10))[0]; dr_ = np.full(n, 1., F)
    for q in np.array_split(e, max(1, len(e) // 60000)): dr_[q] = np.sqrt(((P[q][:, None] - rim[None]) ** 2).sum(-1).min(1))
    k = ss(.0011, .0004, dr_); up = y > 1.6225 - .0; col = mix(col, lin([176, 104, 92]), k * .55); k2 = line(dr_ - .0009, .0009) * np.where(up, .85, .30); col = mix(col, lin([58, 40, 34]), k2); rough = rough - .16 * k
    # the scalp under the hair, its edge broken into strands
    scalp = scalp * np.where(zz < 0, ss(1.580, 1.600, y), 1)      # (the nape is shaved clean)
    s = np.clip(scalp + .42 * noise(P, (900, 120, 500), 110) * ss(0, .25, scalp) * ss(1, .6, scalp) + .15 * mid * ss(0, .2, scalp), 0, 1)
    col = mix(col, mix(lin([74, 54, 38]), lin([48, 35, 26]), .5 + .5 * noise(P, (1300, 160, 700), 111)), ss(.25, .8, s) * .92); rough += .12 * ss(.3, .8, s)
    # round the hair's edge short hairs run out over the skin, thinner and thinner: a barber's fade (not on the nape, which is clean)
    hl = np.load(WORK + "/hairline.npz")["P"]; e = np.nonzero((y > 1.575) & (np.abs(N[:, 1]) < .95) & ((zz > .012) | (y > 1.61)))[0]; dh = np.full(n, 1., F)
    keep_ = np.zeros(len(hl), bool); keep_[:] = (hl[:, 2] > .012) | (hl[:, 1] > 1.60); hl = hl[keep_]
    from tex import POOL
    for q, r_ in zip(np.array_split(e, 48), POOL.map(lambda q: np.sqrt(((P[q][:, None] - hl[None]) ** 2).sum(-1).min(1)), np.array_split(e, 48))): dh[q] = r_
    st_ = noise(P + np.stack([noise(P, 80, 130), 0 * y, noise(P, 80, 131)], -1) * .0012, (1500, 190, 1500), 132); den = ss(.0085, .0008, dh); k = ss(1.02 - den * 1.05, 1.18 - den * 1.05, st_ * .5 + .5) * (den > 0); col = mix(col, lin([70, 50, 35]), np.clip(k * .8 + den * den * .30, 0, .9)); rough += .08 * k; say("the fade")
    # the eyebrows, hair by hair
    f = np.nonzero((ax < .069) & (np.abs(y - 1.640) < .026) & (N[:, 2] > .15))[0]; S_ = 9000; gx, gy = ((x[f] + .070) * S_).astype(int), ((y[f] - 1.612) * S_).astype(int); gr = np.full((560, 1260), -1); gr[gy.clip(0, 559), gx.clip(0, 1259)] = f; yy, xx = nearest(gr >= 0); gr = gr[yy, xx]
    rng = np.random.default_rng(7); bv = Vp[(browV > .5) & (np.abs(Vp[:, 0]) < .0555)]; ink = np.zeros(n, F); lift = np.zeros(n, F); say("brow x %.3f..%.3f y %.3f..%.3f" % (np.abs(bv[:, 0]).min(), np.abs(bv[:, 0]).max(), bv[:, 1].min(), bv[:, 1].max()))
    bx = np.abs(bv[:, 0]); kx = np.linspace(bx.min(), bx.max(), 9); mids = np.array([np.median(bv[np.abs(bx - q) < .005][:, 1]) for q in kx]); pc = np.polyfit(kx, mids, 3)
    idx = np.nonzero(M.ravel())[0]; where = np.full(W * W, -1); where[idx] = np.arange(n)
    for sgn in (1, -1):
        for i in range(820):
            u = rng.beta(1.05, 1.25); X = bx.min() + .0015 + u * (bx.max() - bx.min() - .001); half = np.interp(u, [0, .12, .5, .8, 1], [.0026, .0042, .0037, .0022, .0008]); v = np.clip(rng.normal(0, .5), -1.05, 1.05); Y = np.polyval(pc, X) + .0004 + v * half
            a = np.interp(u, [0, .15, .4, .7, 1], [1.35, .85, .38, .02, -.35]) - .30 * v + rng.normal(0, .13); ln = np.interp(u, [0, .3, 1], [.0062, .0078, .0052]) * rng.uniform(.7, 1.15); cv = -rng.uniform(.1, .5)
            tt = np.linspace(0, 1, 44); aa = a + cv * tt; px = X + np.cumsum(np.cos(aa)) * ln / 44; py = Y + np.cumsum(np.sin(aa)) * ln / 44
            k = gr[((py - 1.612) * S_).astype(int).clip(0, 559), ((px * sgn + .070) * S_).astype(int).clip(0, 1259)]; ok_ = (k >= 0) & (np.abs(x[k] - px * sgn) < .0005) & (np.abs(y[k] - py) < .0005); k = np.unique(k[ok_]); w = rng.uniform(.55, .95) * (.55 if u < .06 else 1); flat = idx[k]
            ink[k] = np.maximum(ink[k], w); lift[k] = .00006
            for o, q in ((1, .45), (W, .45)):
                kk = where[(flat + o).clip(0, W * W - 1)]; kk = kk[kk >= 0]; ink[kk] = np.maximum(ink[kk], w * q * (W / 2048))
    soft = ss(.1, .9, brow) * .16 * (ax < .0625); col = mix(col, mix(lin([62, 44, 31]), lin([96, 70, 48]), .5 + .5 * noise(P, 500, 120)), ink * .55); h += lift; rough += .22 * np.maximum(ink, soft); say("brows")
if "NAIL" in globals(): rough = rough * (1 - NAIL) + NAIL * .32
rough = np.clip(rough, .28, .8)
hm = to_map(M, h); Pm = to_map(M, P); nx, ny = slopes(hm, Pm, M, ch); say("relief: slope p50 %.3f p99 %.3f" % tuple(np.percentile(np.hypot(nx, ny)[M], (50, 99))))
out = np.zeros((W, W, 3), np.uint8); out[M] = np.round(srgb(col) * 255); R = to_map(M, np.round(rough * 255)).astype(np.uint8)
np.savez(WORK + "/skin%d.npz" % LAYER, col=out, rough=R, nx=nx, ny=ny, m=M); say("done; mean colour", out[M].mean(0).round())
if "--look" in sys.argv or True:
    k = max(1, W // 1024); save_png(WORK + "/look_skin%d.png" % LAYER, np.concatenate([out[::k, ::k], (np.stack([nx, ny, np.zeros_like(nx)], -1)[::k, ::k] * .5 + .5) * 255], 1))
