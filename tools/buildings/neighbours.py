# Simpler painted colonial neighbours (pink / blue / yellow / green, white trim) so
# the hero building sits in a real Havana street. Same parts, fewer ornaments.
import math, random
from geo import V, MB, Frame, box, sweep, resample, offset_path, arch_top
import parts as P
from building import Facade

CORNICE = P.prof((0, 0), (0.06, 0), (0.06, 0.08), P.quarter((0.06, 0.08), (0.2, 0.18), 4, True), (0.22, 0.2),
                 (0.22, 0.3), (0.42, 0.34), (0.45, 0.4), (0.45, 0.48), (0, 0.48))


def neighbour(mb, s, e, depth, floors, wall, trim, rnd, gf=4.6, fh=3.9, bay=3.0, balcony='single', crest=True):
    f = Facade('n', s, e, [])
    n = max(1, int(round(f.L / bay)))
    bw = f.L / n
    f.bays = [(i * bw, (i + 1) * bw) for i in range(n)]
    W, S, WD, G, I, IN = mb['walls'], mb['stone'], mb['wood'], mb['glass'], mb['iron'], mb['interior']
    zl = [0.0, gf] + [gf + fh * (k + 1) for k in range(floors)]
    H = zl[-1]
    for k in range(len(zl) - 1):
        z0, z1 = zl[k], zl[k + 1]
        for bi, (u0, u1) in enumerate(f.bays):
            cu = (u0 + u1) / 2
            if k == 0:
                op = dict(u0=cu - 0.95, u1=cu + 0.95, z0=0.1, zs=3.3, kind='seg', rise=0.25)
            else:
                op = dict(u0=cu - 0.62, u1=cu + 0.62, z0=z0 + 0.04, zs=z0 + 2.75, kind='seg', rise=0.18)
            P.wall_cell(W, f.F, u0, u1, z0, z1, op, wall, rev_mat=wall, room_mb=IN)
            P.surround(S, f.F, op, P.ARCHITRAVE[:6] + [(0.15, 0.0)], mat=trim)
            if k == 0:
                P.door_joinery(WD, G, f.F, op, rnd, open_=rnd.random() < 0.35)
            else:
                P.window_joinery(WD, G, IN, f.F, op, rnd, leaf_mat=rnd.choice(['wood', 'paint_g', 'wood2']))
                if balcony == 'single':
                    hw, proj = 0.95, 0.42
                    wl = [f.xy(cu - hw), f.xy(cu + hw)]
                    fr = [f.xy(cu - hw, proj), f.xy(cu + hw, proj)]
                    P.slab(S, wl, fr, op['z0'], 'floor', trim, thick=0.16)
                    rp = [f.xy(cu - hw + 0.04, 0.02), f.xy(cu - hw + 0.04, proj - 0.05), f.xy(cu + hw - 0.04, proj - 0.05), f.xy(cu + hw - 0.04, 0.02)]
                    P.iron_railing(I, rp, op['z0'], 0.95)
                # a little hood over each window
                top = arch_top(op['u0'], op['u1'], op['zs'], 'seg', 0.18)
                sweep(S, [f.xy(op['u0'] - 0.25), f.xy(op['u1'] + 0.25)],
                      [(0, 0), (0.08, 0), (0.08, 0.05), (0.14, 0.1), (0.14, 0.15), (0, 0.15)], trim, z0=top + 0.12)
        if k >= 1 and balcony == 'long':
            wl = [f.xy(0.25), f.xy(f.L - 0.25)]
            fr = [f.xy(0.25, 0.7), f.xy(f.L - 0.25, 0.7)]
            P.slab(S, wl, fr, z0 + 0.04, 'floor', trim, thick=0.18)
            P.iron_railing(I, [f.xy(0.3, 0.02), f.xy(0.3, 0.64), f.xy(f.L - 0.3, 0.64), f.xy(f.L - 0.3, 0.02)], z0 + 0.04, 0.95)
            for t in range(n + 1):
                u = min(max(t * bw, 0.4), f.L - 0.4)
                P.console(S, None, f.xy(u), (f.d.x, f.d.y), (f.n.x, f.n.y), z0 + 0.04 - 0.18, width=0.16, depth=0.6, height=0.4, mat=trim)
        if k >= 1:
            sweep(S, [f.xy(0), f.xy(f.L)], P.BELT, trim, z0=z0 - 0.2, wofs=-0.03)
    # pilaster strips at the ends, plinth, cornice, parapet with pinnacles
    for u in (0.25, f.L - 0.25):
        box(S, f.F, u - 0.25, u + 0.25, 0, 0.08, 0.0, H, trim)
    sweep(S, [f.xy(0), f.xy(f.L)], [(0, 0), (0.08, 0), (0.08, 0.5), (0, 0.5)], trim, z0=0.0)
    sweep(S, [f.xy(0), f.xy(f.L)], CORNICE, trim, z0=H)
    P.quad(W, f.F, 0, f.L, H, H + 1.3, wall)
    for k in range(n + 1):
        u = min(max(k * bw, 0.25), f.L - 0.25)
        box(S, f.F, u - 0.22, u + 0.22, 0, 0.12, H + 0.48, H + 1.45, trim)
        if crest:
            P.lathe(S, f.F.sub(u, 0.06, H + 1.45), [(0, 0), (0.14, 0), (0.14, 0.05), (0.08, 0.1), (0.1, 0.25), (0.05, 0.4), (0, 0.5)], 10, trim)
    sweep(S, [f.xy(0), f.xy(f.L)], [(0, 0), (0.06, 0), (0.06, 0.1), (0, 0.1)], trim, z0=H + 1.3)
    # mass: sides, back, roof
    a, b = f.s, f.e
    a2, b2 = a - f.n * depth, b - f.n * depth
    top = H + 1.3
    for p, q in ((b, b2), (a2, a), (b2, a2)):
        W.add([(p.x, p.y, 0), (q.x, q.y, 0), (q.x, q.y, top), (p.x, p.y, top)], [(0, 1, 2, 3)], wall)
    S.add([(a.x, a.y, H + 0.4), (b.x, b.y, H + 0.4), (b2.x, b2.y, H + 0.4), (a2.x, a2.y, H + 0.4)], [(0, 1, 2, 3)], 'roof')
    return f
