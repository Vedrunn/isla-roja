"""Stage 4 (numpy): layer 0, the shirt and the trousers: python paint_cloth.py <repo> <work dir>. Keeps the folds and seams Blender's cloth solver left (cloth_old.npy: calvin_cloth.webp)."""
import sys, os, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pbin
from tex import *
REPO, WORK = sys.argv[1:3]; W = 2048; t0 = time.time(); say = lambda *a: print("[%5.1f]" % (time.time() - t0), *a, flush=True); line = lambda d, w: np.exp(-(d / w) ** 2)
j, L = pbin.read(REPO + "/assets/people/calvin.pbin.b64"); d = L[0]; old = [m["name"] for m in j["materials"]]; T = d["tri"][np.isin(d["mat"][d["tri"][:, 0]], [1, 2])]; UV = (d["uv"] / 65535.)[T]
tri, bar = raster(UV, W, pad=1.2); m = tri >= 0; P = sample(tri, bar, T, d["position"]).astype(F); N = sample(tri, bar, T, d["normal"][:, :3] / 127.); shirt = d["mat"][T[tri[m], 0]] == 1; x, y, zz = P.T; ax = np.abs(x); say("texels", len(P))
f = np.load(WORK + "/cloth_old.npy").astype(F) / 255; nx, ny, deep = f[..., 0] * 2 - 1, f[..., 1] * 2 - 1, f[..., 2]; D = deep[m]; vv, uu = np.nonzero(m); Q = np.stack([uu, vv, np.zeros(len(uu))], -1).astype(F) / W
big, med, small = fbm(P, 9, 3, 1), fbm(P, 40, 4, 2), fbm(P, 230, 3, 3); slub = noise(Q, (1100, 38, 1), 4) * .5 + noise(Q, (38, 1100, 1), 5) * .5; h = np.zeros(len(P), F); sew = np.zeros(len(P), F)
wv = np.clip(D - .75, -.75, .25); crest, hollow = np.clip(wv / .12, 0, 1), np.clip(-wv / .4, 0, 1)
# ---- the shirt
c = mix(lin([190, 174, 143]), lin([164, 145, 113]), np.clip(.45 + .45 * big + .28 * med, 0, 1)); sleeve = ax > .205
grime = np.clip(1.1 * ss(1.147, 1.118, y) * sleeve + .8 * ss(1.485, 1.515, y) + .35 * ss(1.0, .965, y) + .35 * ss(.4, .9, med + big * .6), 0, 1) * np.clip(.6 + .6 * med, 0, 1); c = mix(c, lin([126, 100, 70]), grime * .42)
sweat = np.clip(np.exp(-(((ax - .165) / .045) ** 2 + ((y - 1.33) / .075) ** 2)) + .75 * np.exp(-((x / .055) ** 2 + ((y - 1.33) / .13) ** 2)) * (N[:, 2] < 0) , 0, 1) * np.clip(.7 + .7 * big, 0, 1); c = mix(c, c * [.76, .70, .60], sweat * .34)
s1, hh, _, _ = cells(P + np.stack([med, small, big], -1) * .003, 1 / .017, 6); sp = ss(.34, .12, s1 / (.35 + .75 * hh[:, 0])) * (hh[:, 1] > .60) * np.clip(.5 + big * .8, 0, 1); s2, h2, _, _ = cells(P + np.stack([small, med, small], -1) * .001, 1 / .0062, 7); sp = np.maximum(sp * .8, ss(.32, .1, s2) * (h2[:, 1] > .80) * .8); c = mix(c, lin([122, 90, 58]), sp * .20)
c = mix(c, lin([210, 198, 170]), crest * .30); c = c * (1 - .42 * hollow)[:, None]; rs = .84 + .05 * med - .08 * sweat
# two chest pockets with buttoned flaps, on the front only
front = (N[:, 2] > .15) & (ax < .150) & (y > 1.19) & (y < 1.37); fr = front.astype(F); X = ax - .088; top, bot = 1.334, 1.216; hw = .050; e = np.minimum(np.minimum(hw - np.abs(X), top - y), y - bot - .16 * np.maximum(0, np.abs(X) - .028)); h += fr * ss(-.0006, .0010, e) * .0011; c *= (1 - .26 * line(e + .0004, .0009) * fr)[:, None]
def stitch(e, along, k, p=.0034): global h, sew; s = line(e, .00065) * k; dash = ss(-.3, .3, np.cos(along * 2 * np.pi / p)); h -= s * .0004; h += s * dash * .0005; sew = np.maximum(sew, s * dash)
stitch(e - .0022, X + y, fr * (y < 1.296)); fl = np.minimum(np.minimum(hw + .0015 - np.abs(X), top + .003 - y), y - (1.293 - .010 * ss(.036, 0, np.abs(X)))); h += fr * ss(-.0006, .0010, fl) * .0013; c *= (1 - .34 * line(fl + .0006, .0010) * fr)[:, None]; stitch(fl - .0024, X + y, fr); stitch(fl - .0065, X + y, fr * .8)
c *= (1 - .10 * line(X, .0009) * fr * (y < 1.29))[:, None]; b = np.hypot(X, y - 1.2935); bt = ss(.0060, .0054, b) * fr; hl = ss(.0012, .0007, np.hypot(np.abs(X) - .0013, np.abs(y - 1.2935) - .0013)) * fr; h += bt * .0016 - ss(.0036, .0030, b) * bt * .0005; c = mix(c, lin([132, 106, 76]), bt); c = mix(c, lin([34, 26, 20]), hl); rs = np.where(bt > .5, .36, rs); h[bt > .5] -= 0
SEAM_S = np.clip(hollow * 1.4 - .5, 0, 1) * 0
# ---- the trousers
k = mix(lin([85, 83, 58]), lin([64, 63, 43]), np.clip(.5 + .5 * big + .3 * med, 0, 1)); fr_ = N[:, 2]
worn = np.clip(.9 * np.exp(-((y - .505) / .075) ** 2) * ss(.1, .7, fr_) + .55 * np.exp(-((y - .74) / .12) ** 2) * ss(.2, .8, fr_) + .6 * np.exp(-((y - .86) / .06) ** 2) * ss(-.2, -.8, fr_) + .3 * ss(.17, .19, ax), 0, 1) * np.clip(.65 + .6 * med, 0, 1); k = mix(k, lin([128, 124, 92]), worn * .42 + crest * .30)
mud = np.clip(1.0 * ss(.27, .115, y) + .35 * np.exp(-((y - .50) / .05) ** 2) * ss(.2, .8, fr_) + .3 * ss(.35, .9, med + .5 * big), 0, 1) * np.clip(.55 + .8 * med + .3 * small, 0, 1); k = mix(k, lin([122, 98, 66]), mud * .46); k = mix(k, lin([112, 82, 50]), sp * .22); k = k * (1 - .46 * hollow)[:, None]; rt = .84 + .05 * med - .06 * worn + .05 * mud
c = np.where(shirt[:, None], c, k); rough = np.where(shirt, rs, rt); h = np.where(shirt, h, 0); sew = np.where(shirt, sew, 0)
h += small * .00006 + med * .00022 * np.where(shirt, 1, .8) + slub * .00003; c *= (1 + .085 * slub + .05 * small)[:, None]; c = mix(c, lin([214, 200, 168]), sew * .55)
hx, hy = slopes(to_map(m, h), to_map(m, P), m, to_map(m, (~shirt).astype(F) + 1).astype(int)); nx = np.clip(np.where(m, nx * 1.12 + hx, nx), -.9, .9); ny = np.clip(np.where(m, ny * 1.12 + hy, ny), -.9, .9)
# (the flattened-out edges of the old map carry a rim of wild normals; ease them off where they leave the cloth)
col = to_map(m, srgb(c) * 255); R = to_map(m, np.clip(rough, .3, .97) * 255); yy, xx = nearest(m); col, R = col[yy, xx], R[yy, xx]
np.savez(WORK + "/layer0.npz", col=col.round().clip(0, 255).astype(np.uint8), rough=R.round().clip(0, 255).astype(np.uint8), nx=nx, ny=ny); say("done, shirt", (srgb(c[shirt]).mean(0) * 255).round(), "trousers", (srgb(c[~shirt]).mean(0) * 255).round()); save_png(WORK + "/look_cloth.png", np.concatenate([col[::2, ::2], np.stack([nx, ny, nx * 0], -1)[::2, ::2] * 127 + 128], 1))
