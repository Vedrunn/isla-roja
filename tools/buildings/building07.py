# Building 07 "Calle de Colores": a row of five narrow Havana town houses in bright pastel paint, after the user's street photo
# (turquoise, yellow, coral, white and azure fronts; blue dados; thick red / blue painted surrounds on tall panelled doors; barred windows;
# iron balconies on painted slabs and coloured consoles; flat roofs behind a painted parapet).
# Every house is a whole solid house: front, both side walls where they show, back wall with windows, a roof with its parapet, and
# the furnished-dark rooms behind every opening (the walls are real walls with real reveals, nothing is a painted flat).
# Street along x, fronts on y = 0 facing -y, houses extend to +y. Houses A..E stand left to right as seen from the street.
import math, random
from geo import V, MB, Frame, box, prism, lathe, sweep, arch_outline
import parts as P
import ornament as orn
import building02 as B2
import building05 as B5

KEYS = ('walls', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior', 'ground', 'cloth', 'roof')
DEPTH = 12.0
GZ = 4.5            # ground storey
UZ = 4.0            # upper storeys
PARA = 0.95         # parapet height over the roof slab
CORN = [(w * 0.6, z * 0.6) for w, z in B2.CORN_M]          # 0.4 high, 0.36 out
PAR_BODY = [(-0.24, 0.0), (0.0, 0.0), (0.0, 0.88), (-0.24, 0.88), (-0.24, 0.0)]
PAR_COPE = [(-0.29, 0.88), (0.05, 0.88), (0.05, 0.95), (-0.29, 0.95), (-0.29, 0.88)]
DADO_H = 1.0

# Each house: W width, floors, ground openings (kind, centre from the house's left edge, width), upper floor openings
# (centre, width, mode), balcony span (from, to, projection), console centres, parapet style, extras.
HOUSES = [
    dict(id='A', W=5.9, floors=2, ground=[('door', 1.65, 1.9), ('win', 4.5, 1.5)],
         upper=[(1.65, 1.4, 'open'), (4.5, 1.4, 'closed')], bal=(0.12, 5.78, 0.95), cons=[0.5, 2.95, 5.4],
         door=0, parapet='panels', plants=[(0.7, 'big'), (5.2, 'hang')], pipe=None, meter=3.0, rosettes=True),
    dict(id='B', W=5.4, floors=2, ground=[('win', 1.4, 1.5), ('door', 3.85, 1.9)],
         upper=[(1.4, 1.4, 'half'), (3.85, 1.4, 'half')], bal=(0.12, 5.28, 0.9), cons=[0.45, 2.7, 4.95],
         door=1, parapet='balus', laundry=True, pipe=None, meter=0.5, ruin=17),
    dict(id='C', W=6.6, floors=2, ground=[('door', 1.8, 2.0), ('win', 4.95, 1.6)],
         upper=[(1.8, 1.5, 'closed'), (4.95, 1.5, 'half')], bal=(0.1, 6.5, 1.0), cons=[0.4, 1.8, 3.3, 4.95, 6.2],
         door=0, parapet='pedim', plants=[(3.4, 'pot')], pipe=0.08, meter=3.5, rosettes=True),
    dict(id='D', W=5.5, floors=2, ground=[('win', 1.4, 1.5), ('door', 3.9, 1.9)],
         upper=[(1.4, 1.4, 'closed'), (3.9, 1.4, 'open')], bal=(0.12, 5.38, 0.9), cons=[0.45, 2.75, 5.05],
         door=2, parapet='panels', plants=[(4.8, 'pot')], pipe=None, meter=0.4, boarded=True, ruin=18),
    dict(id='E', W=6.0, floors=3, ground=[('door', 1.7, 1.9), ('win', 4.4, 1.5)],
         upper=[(1.7, 1.4, 'half'), (4.4, 1.4, 'closed')], bal=(0.12, 5.88, 0.9), cons=[0.5, 3.0, 5.5],
         bal3=(0.9, 5.1, 0.7), door=1, door_open=True, parapet='pedim2', laundry3=True, pipe=5.92, meter=3.1, rosettes=True),
]


def layout():
    x, out = 0.0, []
    for sp in HOUSES:
        out.append((sp, x, x + sp['W']))
        x += sp['W']
    return out


ROW = [(sp['id'], x0, x1) for sp, x0, x1 in layout()]
LEN = ROW[-1][2]


def top_z(sp):
    return GZ + UZ * (sp['floors'] - 1)


def roof_z(sp):
    return top_z(sp) + 0.4


# ------------------------------------------------------------------ small parts
def door_frame(S, F, op):
    u0, u1, zs = op['u0'], op['u1'], op['zs']
    j = 0.3
    box(S, F, u0 - j, u0, 0, 0.09, 0, zs, 'frame')
    box(S, F, u1, u1 + j, 0, 0.09, 0, zs, 'frame')
    box(S, F, u0 - j - 0.08, u1 + j + 0.08, 0, 0.13, zs, zs + 0.32, 'frame')
    box(S, F, u0 - j - 0.18, u1 + j + 0.18, 0, 0.21, zs + 0.32, zs + 0.4, 'stone')
    box(S, F, u0 - j - 0.1, u1 + j + 0.1, 0, 0.17, zs + 0.28, zs + 0.32, 'stone')
    for a, b in ((u0 - j, u0), (u1, u1 + j)):
        box(S, F, a - 0.03, b + 0.03, 0, 0.12, 0, 0.22, 'stone')
    box(S, F, u0 - 0.12, u1 + 0.12, 0, 0.34, 0, 0.1, 'stone')          # threshold step


def win_frame(S, F, op, sill=True):
    u0, u1, z0, zs = op['u0'], op['u1'], op['z0'], op['zs']
    j = 0.2
    box(S, F, u0 - j, u0, 0, 0.07, z0 - 0.02, zs, 'wframe')
    box(S, F, u1, u1 + j, 0, 0.07, z0 - 0.02, zs, 'wframe')
    box(S, F, u0 - j, u1 + j, 0, 0.07, zs, zs + 0.22, 'wframe')
    box(S, F, u0 - j - 0.1, u1 + j + 0.1, 0, 0.15, zs + 0.22, zs + 0.3, 'stone')
    if sill:
        box(S, F, u0 - j - 0.06, u1 + j + 0.06, 0, 0.16, z0 - 0.12, z0 - 0.02, 'stone')
        for su in (u0 - 0.02, u1 - 0.1):
            box(S, F, su, su + 0.12, 0, 0.1, z0 - 0.3, z0 - 0.12, 'stone')


def cells(Wm, IN, F, ops, W, z0, z1, mat):
    """The wall rectangle z0..z1 of a front, cut into one cell per opening (the reveals and rooms come with each cell)."""
    ops = sorted(ops, key=lambda o: o['u0'])
    if not ops:
        P.quad(Wm, F, 0, W, z0, z1, mat)
        return
    b = [0.0] + [(a['u1'] + c['u0']) / 2 for a, c in zip(ops[:-1], ops[1:])] + [W]
    for i, op in enumerate(ops):
        P.wall_cell(Wm, F, b[i], b[i + 1], z0, z1, op, mat, room_mb=IN, depth=0.42)


def balcony(S, I, f, a, b, z, proj, cons, thick=0.24, cons_mat='acc'):
    wl = [f.xy(a), f.xy(b)]
    fr = [f.xy(a, proj), f.xy(b, proj)]
    P.slab(S, wl, fr, z, 'floor', 'stone', thick=thick)
    from building import _inset
    P.iron_railing(I, _inset([wl[0]] + fr + [wl[1]], 0.06), z, 1.0)
    for u in cons:
        P.console(S, None, f.xy(u), (f.d.x, f.d.y), (f.n.x, f.n.y), z - thick, width=0.2, depth=min(0.62, proj * 0.7), height=0.55, mat=cons_mat)


def perimeter(x0, x1, left_exposed, right_exposed, front=True):
    """Plan paths (left of travel = outward) round a house: the front, the sides that show and the back."""
    D = DEPTH
    out = []
    if left_exposed and right_exposed and front:
        return [([(x1, 0.0), (x0, 0.0), (x0, D), (x1, D)], True)]
    if not front:
        if right_exposed:
            out.append(([(x1, D), (x1, 0.0)], False))
        if left_exposed:
            out.append(([(x0, 0.0), (x0, D)], False))
        out.append(([(x0, D), (x1, D)], False))
        return out
    pts = []
    if right_exposed:
        pts += [(x1, D), (x1, 0.0)]
    else:
        pts.append((x1, 0.0))
    pts.append((x0, 0.0))
    if left_exposed:
        pts.append((x0, D))
    out.append((pts, False))
    out.append(([(x0, D), (x1, D)], False))
    return out


# ------------------------------------------------------------------ side and back walls
def plain_wall(mb, F, length, z0, z1, rnd, nfl, mat='wall', win_w=1.15):
    """A wall with windows in rows (one column per ~3.4 m); the cells are tiled so there is no hole in it."""
    Wm, S, WD, G, I, IN = (mb[k] for k in ('walls', 'stone', 'wood', 'glass', 'iron', 'interior'))
    P.ROOM_U = (0.12, length - 0.12)
    n = max(1, int(round((length - 1.0) / 3.3)))
    wc = length / n
    floors = [(0.0, GZ)] + [(GZ + UZ * i, GZ + UZ * (i + 1)) for i in range(nfl - 1)]
    for c in range(n):
        ua, ub = c * wc, (c + 1) * wc
        cu = (ua + ub) / 2
        for fa, fb in floors:
            a, b = max(fa, z0), min(fb, z1)
            if b - a < 0.05:
                continue
            ground = fa == 0.0
            wz0 = fa + (1.05 if ground else 0.9)
            wzs = fa + (3.2 if ground else 2.9)
            if a <= wz0 - 0.4 and b >= wzs + 0.45:
                op = B2.op_(cu, win_w, wz0, wzs, 'flat')
                P.wall_cell(Wm, F, ua, ub, a, b, op, mat, room_mb=IN, depth=0.42)
                win_frame(S, F, op)
                B5.tall_door(WD, G, IN, I, F, op, rnd, rnd.choice(['closed', 'closed', 'half']), transom=0)
                if ground:
                    B5.grille(I, F, op['u0'] + 0.02, op['u1'] - 0.02, op['z0'] + 0.02, op['zs'] - 0.02, 0.06)
            else:
                P.quad(Wm, F, ua, ub, a, b, mat)
    P.ROOM_U = None




# ------------------------------------------------------------------ doors
def door_style(WD, G, I, F, op, rnd, variant=0, open_=False):
    """A tall double-leaf street door, in one of three styles: 0 bolection-moulded raised panels, 1 glazed over panels behind an iron grille,
    2 vertical planks on ledges with studs. Fanlight over the leaves (iron fan over dark glass, or fixed louvres), strap hinges, kick
    plates, pulls, a ring knocker, a keyhole plate and a bolt on the meeting stile."""
    from geo import arch_outline, offset_outline, ring
    u0, u1, z0, zs = op['u0'], op['u1'], op['z0'], op['zs']
    fw = 0.1
    ol = arch_outline(u0, u1, z0, zs, 'flat')
    inner = offset_outline(ol, -fw)
    ring(WD, F, ol, inner, -0.3, -0.16, 'door')
    tz = zs - 0.62                         # the fanlight's sill
    cu = (u0 + u1) / 2
    box(WD, F, u0 + fw, u1 - fw, -0.29, -0.17, tz - 0.06, tz + 0.04, 'door')
    a, b = u0 + fw, u1 - fw
    if variant == 2 or P.LOD['far']:
        n = max(4, int((b - a) / 0.07))
        for i in range(n):
            ua = a + (b - a) * i / n
            box(WD, F, ua + 0.008, ua + (b - a) / n - 0.008, -0.25, -0.2, tz + 0.04, zs - fw, 'door')
        G.add([F(a, -0.21, tz + 0.04), F(b, -0.21, tz + 0.04), F(b, -0.21, zs - fw), F(a, -0.21, zs - fw)], [(0, 1, 2, 3)], 'glass')
    else:
        G.add([F(a, -0.22, tz + 0.04), F(b, -0.22, tz + 0.04), F(b, -0.22, zs - fw), F(a, -0.22, zs - fw)], [(0, 1, 2, 3)], 'glass')
        # iron fan: rays from the middle of the sill and two rings
        R = (b - a) / 2
        for k in range(1, 8):
            t = k / 8
            P.bar(WD, F, (cu, tz + 0.04), (a + (b - a) * t, zs - fw), 0.016, -0.235, -0.2, 'iron')
        for rr in (0.22, 0.45):
            arc = [(cu + rr * math.cos(math.pi * q / 16), tz + 0.04 + rr * 0.8 * math.sin(math.pi * q / 16)) for q in range(17)]
            for q in range(16):
                P.bar(WD, F, arc[q], arc[q + 1], 0.02, -0.235, -0.2, 'iron')
        for vu in (a + 0.02, b - 0.02):
            P.bar(WD, F, (vu, tz + 0.04), (vu, zs - fw), 0.018, -0.235, -0.2, 'iron')
        P.bar(WD, F, (a, zs - fw - 0.04), (b, zs - fw - 0.04), 0.02, -0.235, -0.2, 'iron')
    lw = (b - a) / 2
    lz0 = z0
    lh = tz - 0.06 - lz0
    # the meeting stile and a bolt
    box(WD, F, cu - 0.025, cu + 0.025, -0.28, -0.2, lz0, lz0 + lh, 'door')
    for side, hu in ((+1, a), (-1, b)):
        ang = math.radians(rnd.uniform(75, 95)) if open_ else 0.0
        X = F.X * math.cos(ang) * side - F.N * math.sin(ang)
        N = F.N * math.cos(ang) + F.X * side * math.sin(ang)
        L = Frame(F(hu, -0.23, lz0), X, N)
        box(WD, L, 0, lw, -0.03, 0.03, 0, lh, 'door')
        # stiles and rails standing proud
        sw = 0.11
        box(WD, L, 0, sw, 0.03, 0.05, 0, lh, 'door')
        box(WD, L, lw - sw, lw, 0.03, 0.05, 0, lh, 'door')
        box(WD, L, sw, lw - sw, 0.03, 0.05, 0, 0.2, 'door')
        box(WD, L, sw, lw - sw, 0.03, 0.05, lh - 0.14, lh, 'door')
        if variant == 0:
            mid = lh * 0.4
            box(WD, L, sw, lw - sw, 0.03, 0.05, mid - 0.07, mid + 0.07, 'door')
            for za, zb in ((0.2, mid - 0.07), (mid + 0.07, lh - 0.14)):
                # bolection: a raised bevelled frame round a raised field
                box(WD, L, sw + 0.0, lw - sw, 0.05, 0.065, za, zb, 'door')
                box(WD, L, sw + 0.05, lw - sw - 0.05, 0.065, 0.09, za + 0.05, zb - 0.05, 'door')
                box(WD, L, sw + 0.09, lw - sw - 0.09, 0.09, 0.1, za + 0.09, zb - 0.09, 'door')
        elif variant == 1:
            mid = lh * 0.46
            box(WD, L, sw, lw - sw, 0.03, 0.05, mid - 0.07, mid + 0.07, 'door')
            # lower raised panel
            box(WD, L, sw, lw - sw, 0.05, 0.065, 0.2, mid - 0.07, 'door')
            box(WD, L, sw + 0.06, lw - sw - 0.06, 0.065, 0.09, 0.26, mid - 0.13, 'door')
            # upper: glass behind an iron grille, with a muntin cross
            ga, gb = mid + 0.07, lh - 0.14
            G.add([L(sw, 0.0, ga), L(lw - sw, 0.0, ga), L(lw - sw, 0.0, gb), L(sw, 0.0, gb)], [(0, 1, 2, 3)], 'glass')
            box(WD, L, (lw - 0.02) / 2, (lw + 0.02) / 2, 0.0, 0.05, ga, gb, 'door')
            box(WD, L, sw, lw - sw, 0.0, 0.05, (ga + gb) / 2 - 0.015, (ga + gb) / 2 + 0.015, 'door')
            nb = max(2, int((lw - 2 * sw) / 0.09))
            for k in range(nb + 1):
                uu = sw + (lw - 2 * sw) * k / nb
                P.tube(I, [L(uu, 0.075, ga + 0.02), L(uu, 0.075, gb - 0.02)], 0.008, 'iron', 4)
            for zz in (ga + 0.05, (ga + gb) / 2, gb - 0.05):
                P.tube(I, [L(sw, 0.075, zz), L(lw - sw, 0.075, zz)], 0.01, 'iron', 4)
        else:
            npl = max(3, int((lw - 0.02) / 0.13))
            for k in range(npl):
                ua = 0.0 + (lw) * k / npl
                box(WD, L, ua + 0.006, ua + lw / npl - 0.006, 0.03, 0.055, 0.0, lh, 'door')
            for zz in (0.5, lh * 0.5, lh - 0.55):
                box(WD, L, 0, lw, 0.055, 0.085, zz - 0.09, zz + 0.09, 'door')
            for zz in (0.5, lh * 0.5, lh - 0.55):
                for k in range(1, 6):
                    lathe(WD, L, [(0, 0), (0.022, 0), (0.026, 0.012), (0.012, 0.024), (0, 0.026)], 6, 'iron', u=lw * k / 6, w=0.085, z=zz)
        # kick plate, strap hinges, a keyhole plate, the pull and the knocker
        box(WD, L, 0.05, lw - 0.05, 0.1 if variant == 0 else 0.065, 0.108 if variant == 0 else 0.073, 0.04, 0.3, 'iron')
        for hz in (0.45, lh * 0.5, lh - 0.45):
            box(WD, L, 0.0, lw * 0.45, 0.09 if variant == 2 else 0.055, 0.1 if variant == 2 else 0.065, hz - 0.03, hz + 0.03, 'iron')
        pu = lw - 0.2
        P.tube(I, [L(pu, 0.14, lh * 0.38), L(pu, 0.14, lh * 0.58)], 0.016, 'iron', 6)
        for zz in (lh * 0.4, lh * 0.56):
            P.tube(I, [L(pu, 0.1, zz), L(pu, 0.14, zz)], 0.013, 'iron', 4)
        box(WD, L, pu - 0.04, pu + 0.04, 0.1, 0.108, lh * 0.3, lh * 0.35, 'iron')
        if side > 0 and variant != 1:
            kz = lh * 0.7
            P.tube(I, [L(lw * 0.5 + 0.07 * math.cos(2 * math.pi * q / 14), 0.13, kz + 0.07 * math.sin(2 * math.pi * q / 14)) for q in range(15)],
                   0.009, 'iron', 4, caps=False)
            lathe(WD, L, [(0, 0), (0.035, 0), (0.04, 0.02), (0.02, 0.04), (0, 0.045)], 8, 'iron', u=lw * 0.5, w=0.1, z=kz + 0.07)
    P.tube(I, [F(cu, -0.2, lz0 + 0.5), F(cu, -0.2, lz0 + lh - 0.4)], 0.01, 'iron', 4)


# ------------------------------------------------------------------ age and neglect
def boards(WD, F, op, rnd):
    """A window nailed shut: rough planks across the opening, one on the diagonal."""
    u0, u1, z0, zs = op['u0'], op['u1'], op['z0'], op['zs']
    z = z0 + 0.15
    while z < zs - 0.15:
        a = rnd.uniform(-0.03, 0.03)
        P.bar(WD, F, (u0 - 0.02, z + a), (u1 + 0.02, z - a), 0.22, -0.16, -0.12, 'wood2')
        z += 0.3
    P.bar(WD, F, (u0 + 0.1, z0 + 0.1), (u1 - 0.1, zs - 0.15), 0.14, -0.12, -0.08, 'wood2')


def ruin(sp, mb, F, rnd, gops, gkinds, rz, zt):
    """Peeled plaster with the brick and the old coat showing, rain stains, cracks and weeds on the cornice."""
    W = sp['W']
    S, I, CL = mb['stone'], mb['iron'], mb['cloth']
    nf = sp['floors']
    avoid = []
    for op in gops:
        avoid.append((op['u0'] - 0.55, op['u1'] + 0.55, op['z0'] - 0.45, op['zs'] + 0.75))
    for k in range(1, nf):
        zf = GZ + UZ * (k - 1)
        for cx, w, mode in sp['upper']:
            avoid.append((W - cx - w / 2 - 0.5, W - cx + w / 2 + 0.5, zf - 0.7, zf + 3.9))
    avoid += [(0, 0.3, 0, zt), (W - 0.3, W, 0, zt), (0, W, zt - 0.8, zt + 1.0)]

    def free(u, z, hw, hh):
        return not any(u + hw > a and u - hw < b and z + hh > c and z - hh < d for a, b, c, d in avoid)

    def blob(u, z, rw, rh, mat, w=0.012):
        n = 9
        ph = rnd.random() * 6.28
        pts = []
        for i in range(n):
            a = ph + 2 * math.pi * i / n
            r = rnd.uniform(0.62, 1.0)
            pts.append(F(u + math.cos(a) * rw * r, w, z + math.sin(a) * rh * r))
        S.add(pts, [tuple(range(n))], mat)

    n_patch = sp.get('ruin', 14)
    tries = 0
    done = 0
    while done < n_patch and tries < 200:
        tries += 1
        low = rnd.random() < 0.55
        z = rnd.uniform(0.25, 1.4) if low else rnd.uniform(1.5, zt - 1.0)
        u = rnd.uniform(0.35, W - 0.35)
        rw, rh = rnd.uniform(0.22, 0.7), rnd.uniform(0.18, 0.6)
        if not free(u, z, rw, rh):
            continue
        mat = 'brick' if rnd.random() < 0.55 else 'under'
        blob(u, z, rw, rh, mat, 0.012)
        if mat == 'under' and rnd.random() < 0.6:
            blob(u + rnd.uniform(-0.1, 0.1), z + rnd.uniform(-0.05, 0.05), rw * 0.5, rh * 0.5, 'brick', 0.016)
        done += 1
    # rain stains: long tapering streaks under the balconies, the sills and the cornice
    def streak(u, z0, ln, wd):
        S.add([F(u - wd, 0.008, z0), F(u + wd, 0.008, z0), F(u + wd * 0.35, 0.008, z0 - ln), F(u - wd * 0.35, 0.008, z0 - ln)],
              [(0, 1, 2, 3)], 'stain')
    for k in range(1, nf):
        zf = GZ + UZ * (k - 1)
        for _ in range(4):
            u = rnd.uniform(0.4, W - 0.4)
            if free(u, zf - 1.0, 0.15, 0.9):
                streak(u, zf - 0.28, rnd.uniform(0.9, 1.8), rnd.uniform(0.08, 0.22))
    for _ in range(3):
        u = rnd.uniform(0.4, W - 0.4)
        if free(u, zt - 1.4, 0.15, 0.6):
            streak(u, zt - 0.75, rnd.uniform(0.8, 1.6), rnd.uniform(0.08, 0.2))
    # cracks running off the corners of the openings
    for op in rnd.sample(gops, min(2, len(gops))):
        sgn = rnd.choice([-1, 1])
        u, z = (op['u1'] if sgn > 0 else op['u0']), op['zs']
        pts = []
        for i in range(9):
            pts.append(F(u + sgn * (0.12 * i + rnd.uniform(-0.04, 0.04)), 0.016, z + 0.09 * i + rnd.uniform(-0.03, 0.03)))
        P.tube(I, pts, 0.005, 'iron', 3, caps=False)
    # weeds growing in the cornice and on the parapet
    def tuft(u, w, z, s=1.0):
        c = F(u, w, z)
        for k in range(14):
            a = rnd.random() * 6.283
            d = V((math.cos(a) * 0.5, math.sin(a) * 0.5, rnd.uniform(0.5, 1.0))).normalized()
            sd = d.cross(V((0, 0, 1)))
            if sd.length < 1e-3:
                sd = V((1, 0, 0))
            sd.normalize()
            ln, wd = rnd.uniform(0.15, 0.34) * s, rnd.uniform(0.02, 0.04) * s
            q = [c, c + d * ln * 0.5 + sd * wd, c + d * ln, c + d * ln * 0.5 - sd * wd]
            CL.add(q, [(0, 1, 2, 3)], 'leafg' if k % 3 else 'leafg2')
    for _ in range(4):
        tuft(rnd.uniform(0.3, W - 0.3), 0.2, zt + 0.36, rnd.uniform(0.8, 1.4))
    for _ in range(2):
        tuft(rnd.uniform(0.3, W - 0.3), -0.12, rz + PARA, rnd.uniform(0.8, 1.5))


# ------------------------------------------------------------------ one house
def house(sp, x0, x1, rnd, left, right):
    """left / right: the neighbouring house's spec or None (a side wall shows where there is none or the neighbour is lower)."""
    W, nf = sp['W'], sp['floors']
    D = DEPTH
    zt = top_z(sp)
    rz = roof_z(sp)
    mb = {k: MB(sp['id'] + '_' + k) for k in KEYS}
    Wm, S, O, WD, G, I, IN, GR, CL, RF = (mb[k] for k in KEYS)
    f = B2.mkF(x0, x1)
    F = f.F
    U = lambda c: W - c            # viewer's left-to-right distance -> the frame's u (it runs right to left)
    P.ROOM_U = (0.12, W - 0.12)

    # ---- ground floor
    ops, kinds = [], []
    for kind, cx, w in sp['ground']:
        op = B2.op_(U(cx), w, 0.08, 3.4, 'flat') if kind == 'door' else B2.op_(U(cx), w, DADO_H + 0.05, 3.3, 'flat')
        ops.append(op)
        kinds.append(kind)
    cells(Wm, IN, F, ops, W, 0.0, GZ, 'wall')
    for op, kind in zip(ops, kinds):
        if kind == 'door':
            door_frame(S, F, op)
            door_style(WD, G, I, F, op, rnd, sp.get('door', 0), open_=sp.get('door_open', False))
            # the house number
            box(WD, F, op['u0'] - 0.62, op['u0'] - 0.5, 0.09, 0.1, 2.2, 2.34, 'sign2')
        else:
            win_frame(S, F, op)
            if sp.get('boarded'):
                boards(WD, F, op, rnd)
            else:
                B5.tall_door(WD, G, IN, I, F, op, rnd, 'half' if rnd.random() < 0.6 else 'closed', transom=0)
                B5.grille(I, F, op['u0'] + 0.02, op['u1'] - 0.02, op['z0'] + 0.02, op['zs'] - 0.02, 0.06)
    # dado: the painted base, with a capping moulding, between the doors (windows stand on it)
    doors = sorted([o for o, k in zip(ops, kinds) if k == 'door'], key=lambda o: o['u0'])
    segs = []
    pts = sorted([(0.0, 0.0)] + [(d['u0'] - 0.33, d['u1'] + 0.33) for d in doors] + [(W, W)])
    cur = 0.0
    for a, b in pts[1:-1] + [(W, W)]:
        if a - cur > 0.04:
            segs.append((cur, a))
        cur = max(cur, b)
    for a, b in segs:
        box(Wm, F, a, b, 0.0, 0.035, 0.0, DADO_H, 'dado')
        box(S, F, a, b, 0.0, 0.07, DADO_H, DADO_H + 0.07, 'stone')
    # corner strips and a belt course between the floors
    for u in (0.0, W - 0.26):
        box(S, F, u, u + 0.26, 0.0, 0.05, DADO_H + 0.07, zt, 'stone')
    sweep(S, [f.xy(0), f.xy(W)], P.BELT, 'stone', z0=GZ - 0.34)

    # ---- upper floors
    for k in range(1, nf):
        zf = GZ + UZ * (k - 1)
        z1 = zf + UZ
        uops = []
        up = sp['upper']
        for cx, w, mode in up:
            if k >= 2 and sp.get('bal3') is not None:
                pass
            uops.append((B2.op_(U(cx), w, zf + 0.1, zf + 3.15, 'flat'), mode))
        cells(Wm, IN, F, [o for o, _ in uops], W, zf, z1, 'wall')
        for op, mode in uops:
            win_frame(S, F, op, sill=False)
            B5.tall_door(WD, G, IN, I, F, op, rnd, mode, transom=0.55)
            if sp.get('rosettes'):
                cu = (op['u0'] + op['u1']) / 2
                orn.emit(O, F, orn.rosette(0.1), 'orn', cu, op['zs'] + 0.55, w0=0.0, depth=0.7)
        a, b, proj = sp['bal']
        cons = sp['cons']
        if k >= 2 and sp.get('bal3'):
            a, b, proj = sp['bal3']
            cons = [a + 0.35, (a + b) / 2, b - 0.35]
        balcony(S, I, f, U(b), U(a), zf + 0.06, proj, [U(c) for c in cons])
        if k == 1:
            for c, kind in sp.get('plants', []):
                B2.plant(CL, F, U(c), proj * 0.45, zf + 0.06, rnd, big=1.1 if kind == 'big' else 0.8, hang=(kind == 'hang'))
            if sp.get('laundry'):
                B2.laundry(CL, I, f, U(b) + 0.2, U(a) - 0.2, zf + 0.06, proj, rnd)
        if k == 2 and sp.get('laundry3'):
            B2.laundry(CL, I, f, U(b) + 0.2, U(a) - 0.2, zf + 0.06, proj, rnd)
        if k < nf - 1:
            sweep(S, [f.xy(0), f.xy(W)], P.BELT, 'stone', z0=z1 - 0.34)

    # ---- the crown: frieze, cornice, parapet
    left_x = left is None or roof_z(left) < rz - 0.01
    right_x = right is None or roof_z(right) < rz - 0.01
    for path, closed in perimeter(x0, x1, left_x, right_x):
        sweep(S, path, B2.FRIEZE_MOULD, 'stone', z0=zt - 0.7, closed=closed)
        sweep(S, path, CORN, 'stone', z0=zt - 0.04, closed=closed)
    style = sp['parapet']
    ppaths = perimeter(x0, x1, True, True, front=(style != 'balus'))
    for path, closed in ppaths:
        sweep(Wm, path, PAR_BODY, 'wall', z0=rz, closed=closed)
        sweep(S, path, PAR_COPE, 'stone', z0=rz, closed=closed)
    # cornice brackets under the front cornice
    n = int(W / 0.45)
    for i in range(n):
        u = (i + 0.5) * W / n
        P.console(S, None, f.xy(u, 0.02), (f.d.x, f.d.y), (f.n.x, f.n.y), zt - 0.05, width=0.12, depth=0.28, height=0.3, mat='stone')
    if style == 'balus':
        o = 0.14
        pst = [W * 0.33 + o, W * 0.66 + o]
        cut = W * 0.58           # past this the balustrade has gone: stumps of rail and a few balusters left
        P.baluster_run(S, [f.xy(-o, o), f.xy(cut, o)], rz, PARA, 'stone', posts=[W * 0.3 + o], urns={0.0}, post_w=0.36)
        u = cut
        while u < W - 0.1:
            hh = rnd.choice([0.0, 0.12, 0.3, 0.45, 0.22, 0.6])
            if hh > 0.05:
                box(S, F, u, u + 0.14, 0.02, 0.2, rz, rz + hh, 'stone')
            u += 0.21
        box(S, F, W - 0.4, W, -0.05, 0.3, rz, rz + PARA, 'stone')
    elif style == 'panels':
        pw = W - 1.0
        k = max(2, int(pw / 1.6))
        for i in range(k):
            a = 0.5 + pw * i / k + 0.12
            b = 0.5 + pw * (i + 1) / k - 0.12
            box(S, F, a, b, 0.0, 0.03, rz + 0.18, rz + 0.7, 'stone')
            box(S, F, a + 0.06, b - 0.06, 0.03, 0.04, rz + 0.24, rz + 0.64, 'wall')
        for u in (0.0, W - 0.4):
            box(S, F, u, u + 0.4, -0.05, 0.1, rz, rz + PARA + 0.05, 'stone')
    elif style in ('pedim', 'pedim2'):
        cu = W / 2
        hw = 1.3 if style == 'pedim' else 1.1
        zb = rz + 0.9
        N = 20
        top = 0.85 if style == 'pedim' else 0.6
        pts = [(cu - hw + 2 * hw * k / N, zb + top * math.sin(math.pi * k / N) ** 0.8) for k in range(N + 1)]
        prism(Wm, F, [(cu - hw, rz), (cu + hw, rz)] + pts[::-1], -0.24, 0.0, 'wall')
        for p, q in zip(pts[:-1], pts[1:]):
            P.bar(S, F, p, q, 0.1, -0.29, 0.07, 'stone')
        box(S, F, cu - hw - 0.1, cu + hw + 0.1, -0.29, 0.08, rz + 0.88, rz + 0.95, 'stone')
        orn.emit(O, F, orn.rosette(0.26), 'orn', cu, rz + 1.25, w0=0.0, depth=0.8)
        lathe(S, F.sub(cu, -0.1, zb + top - 0.02), P.URN, 12, 'stone', scale=0.5)
        for u in (cu - hw - 0.05, cu + hw + 0.05):
            lathe(S, F.sub(u, -0.1, rz + PARA - 0.01), P.URN, 10, 'stone', scale=0.36)

    # ---- details on the front
    if sp.get('meter') is not None:
        mu = U(sp['meter'])
        box(WD, F, mu - 0.14, mu + 0.14, 0.0, 0.1, 1.5, 1.9, 'meter')
        lathe(WD, F.sub(mu, 0.1, 1.7), [(0.0, 0.0), (0.1, 0.0), (0.1, 0.04), (0.0, 0.04)], 12, 'glass', scale=1.0)
        P.tube(I, [F(mu, 0.04, 1.9), F(mu, 0.04, 3.7)], 0.014, 'iron', 4)
    if sp.get('pipe') is not None:
        B2.downpipe(I, f, U(sp['pipe']) if sp['pipe'] > 1 else sp['pipe'], zt + 0.3)

    ruin(sp, mb, F, rnd, ops, kinds, rz, zt)

    # ---- roof: slab, tank or stair, aerial
    RF.add([(x0, 0.05, rz), (x1, 0.05, rz), (x1, D, rz), (x0, D, rz)], [(0, 1, 2, 3)], 'roof')
    Fr = Frame((x0 + W * 0.5, D - 2.6, rz), (1, 0, 0), (0, 1, 0))
    if sp['id'] in ('A', 'D', 'E'):
        box(RF, Fr, -1.0, 1.0, -0.9, 0.9, 0.0, 0.5, 'tank')
        lathe(RF, Fr, [(0.0, 0.5), (0.82, 0.5), (0.84, 0.56), (0.84, 1.9), (0.87, 1.94), (0.87, 2.0), (0.58, 2.08), (0.0, 2.1)], 20, 'tank')
        P.tube(I, [Fr(0.82, 0, 1.8), Fr(1.25, 0, 1.8), Fr(1.25, 0, 0.05)], 0.03, 'iron', 6)
    elif sp['id'] == 'C':
        Fs = Frame((x0 + 1.0, D - 1.6, rz), (1, 0, 0), (0, 1, 0))
        box(RF, Fs, 0, 2.4, -2.6, 0, 0.0, 2.4, 'wall')
        box(RF, Fs, -0.08, 2.48, -2.68, 0.08, 2.4, 2.54, 'stone')
        box(RF, Fs, 0.7, 1.6, 0.0, 0.04, 0.05, 2.0, 'door')
    else:
        Fa = Frame((x0 + W * 0.4, 6.0, rz), (1, 0, 0), (0, 1, 0))
        P.tube(I, [Fa(0, 0, 0), Fa(0, 0, 4.2)], 0.025, 'iron', 6)
        for zz, hw in ((3.4, 0.9), (3.75, 0.7), (4.05, 0.5)):
            P.tube(I, [Fa(-hw, 0, zz), Fa(hw, 0, zz)], 0.01, 'iron', 4)
        for ang in (0.0, 2.1, 4.2):
            P.tube(I, [Fa(0, 0, 2.6), Fa(2.0 * math.cos(ang), 2.0 * math.sin(ang), 0.0)], 0.004, 'iron', 3, caps=False)

    # ---- the walls that show: sides (above the lower neighbour) and the back, all with windows
    if left_x:
        zlo = 0.0 if left is None else roof_z(left) + 0.0
        zlo = 0.0 if left is None else max(0.0, zlo - 0.9)
        Fl = Frame((x0, 0, 0), (0, 1, 0), (-1, 0, 0))
        plain_wall(mb, Fl, D, zlo, zt, rnd, nf)
    if right_x:
        zlo = 0.0 if right is None else max(0.0, roof_z(right) - 0.9)
        Fq = Frame((x1, D, 0), (0, -1, 0), (1, 0, 0))
        plain_wall(mb, Fq, D, zlo, zt, rnd, nf)
    Fb = Frame((x1, D, 0), (-1, 0, 0), (0, 1, 0))
    plain_wall(mb, Fb, W, 0.0, zt, rnd, nf)
    P.ROOM_U = None
    return mb, f, rz + PARA + 1.0


def wires(I, x0, x1):
    """Overhead cables along the fronts, sagging between brackets high on the party lines."""
    xs = [x0 - 2.0] + [b for _, _, b in ROW[:-1]] + [x1 + 2.0]
    for zz, ww in ((7.6, 0.34), (7.45, 0.44)):
        for xa, xb in zip(xs[:-1], xs[1:]):
            pts = [(xa + (xb - xa) * k / 16, -ww, zz - 0.2 * math.sin(math.pi * k / 16)) for k in range(17)]
            P.tube(I, pts, 0.007, 'iron', 4, caps=False)
    for x in xs[1:-1]:
        P.tube(I, [(x, 0.0, 7.65), (x, -0.5, 7.65)], 0.014, 'iron', 4)
        for ww, zz in ((0.34, 7.6), (0.44, 7.45)):
            P.tube(I, [(x, -ww, zz + 0.05), (x, -ww, 7.65)], 0.008, 'iron', 4)
            lathe(I, Frame((x, -ww, 0), (1, 0, 0), (0, 1, 0)), [(0.0, zz - 0.01), (0.025, zz), (0.03, zz + 0.04), (0.0, zz + 0.06)], 8, 'insul')


def build(seed=31):
    rnd = random.Random(seed)
    B2.DEPTH = DEPTH
    out = []
    lay = layout()
    for i, (sp, x0, x1) in enumerate(lay):
        left = lay[i - 1][0] if i > 0 else None
        right = lay[i + 1][0] if i + 1 < len(lay) else None
        mb, f, top = house(sp, x0, x1, rnd, left, right)
        out.append((sp['id'], mb, top))
    ex = MB('row_iron')
    wires(ex, 0.0, LEN)
    return out, ex
