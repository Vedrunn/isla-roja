# Building 01 "La Esquina": a five-storey eclectic corner building of Centro Habana,
# after the user's reference photos (cream limestone, chamfered corner with curved
# balconies, mediopunto fanlights, louvred persianas, stone balustrades, carved
# cartouches, crowned corner).
import math, random
from geo import V, MB, Frame, box, prism, lathe, sweep, resample, bulge, offset_path, arch_outline, arch_top, ring
import parts as P
import ornament as orn

# ---------------------------------------------------------------- layout
C = 2.6            # chamfer cut
LX, LY = 17.0, 13.4
BAY = 3.6
FLOORS = [  # z0, z1, opening spec (relative), balcony
    dict(name='gf', z0=0.0, z1=5.2, w=2.2, oz0=0.12, zs=3.45, kind='round'),
    dict(name='f1', z0=5.2, z1=9.6, w=1.5, oz0=5.24, zs=8.0, kind='round'),
    dict(name='f2', z0=9.6, z1=13.6, w=1.4, oz0=9.64, zs=12.25, kind='seg', rise=0.32),
    dict(name='f3', z0=13.6, z1=17.4, w=1.3, oz0=13.64, zs=16.0, kind='round'),
    dict(name='f4', z0=17.4, z1=21.0, w=1.2, oz0=17.44, zs=19.55, kind='seg', rise=0.22),
]
TOP = 21.0
CROWN_TOP = TOP + 1.46


class Facade:
    def __init__(self, name, s, e, bays):
        self.name = name
        self.s, self.e = V((s[0], s[1], 0)), V((e[0], e[1], 0))
        d = self.e - self.s
        self.L = d.length
        self.d = d.normalized()
        self.n = V((-self.d.y, self.d.x, 0))
        self.F = Frame(self.s, self.d, self.n)
        self.bays = bays  # [(u0,u1)]

    def xy(self, u, w=0.0):
        p = self.s + self.d * u + self.n * w
        return (p.x, p.y)


def build(palette=None, seed=7):
    rnd = random.Random(seed)
    P0, P1, P2, P3 = (LX, 0.0), (C, 0.0), (0.0, C), (0.0, LY)
    LC = math.hypot(C, C)
    A = Facade('A', P0, P1, [(i * BAY, (i + 1) * BAY) for i in range(4)])
    K = Facade('K', P1, P2, [(0.0, LC)])
    B = Facade('B', P2, P3, [(i * BAY, (i + 1) * BAY) for i in range(3)])
    facades = [A, K, B]
    path = [P0, P1, P2, P3]

    mb = {k: MB(k) for k in ('walls', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior', 'ground')}
    W, S, O, WD, G, I, IN, GR = (mb[k] for k in ('walls', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior', 'ground'))

    # ----------------------------------------------------------- wall skin
    openings = {}
    for f in facades:
        for fl in FLOORS:
            mat = 'rust' if fl['name'] == 'gf' else 'wall'
            for bi, (u0, u1) in enumerate(f.bays):
                cu = (u0 + u1) / 2
                w = fl['w']
                if f is K and fl['name'] == 'gf':
                    w = 2.0
                op = dict(u0=cu - w / 2, u1=cu + w / 2, z0=fl['oz0'], zs=fl['zs'], kind=fl['kind'], rise=fl.get('rise'))
                if f is K and fl['name'] == 'gf':
                    op['zs'] = 3.3
                P.wall_cell(W, f.F, u0, u1, fl['z0'], fl['z1'], op, mat, room_mb=IN,
                            depth=0.5 if fl['name'] == 'gf' else 0.42)
                openings[(f.name, fl['name'], bi)] = op
        # frieze/cornice backing wall and parapet backing
        P.quad(W, f.F, 0, f.L, TOP, CROWN_TOP, 'wall')
    # party walls and back (plain), roof
    back = [(LX, 0), (LX, LY), (0, LY)]
    for (a, b) in ((back[0], back[1]), (back[1], back[2])):
        F = Frame((a[0], a[1], 0), (b[0] - a[0], b[1] - a[1], 0), (0, 0, 1))
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        W.add([(a[0], a[1], 0), (b[0], b[1], 0), (b[0], b[1], CROWN_TOP), (a[0], a[1], CROWN_TOP)], [(0, 1, 2, 3)], 'wall')
    roof = [P0, P1, P2, P3, (LX, LY)]
    S.add([(x, y, CROWN_TOP - 0.02) for x, y in roof], [tuple(range(5))], 'roof')

    # plinth / base course
    sweep(S, path, [(0, 0), (0.1, 0), (0.1, 0.55), (0.06, 0.6), (0.06, 0.66), (0, 0.66)], 'stone', z0=0.0)

    # ----------------------------------------------------------- ground floor
    for f in facades:
        for bi, (u0, u1) in enumerate(f.bays):
            op = openings[(f.name, 'gf', bi)]
            corner = f is K
            P.door_joinery(WD, G, f.F, op, rnd, open_=(not corner and rnd.random() < 0.3))
            # voussoirs around the arch, with a carved keystone
            cu = (op['u0'] + op['u1']) / 2
            R0 = (op['u1'] - op['u0']) / 2
            zs = op['zs']
            nv = 13
            for k in range(nv):
                a0 = math.pi * k / nv
                a1 = math.pi * (k + 1) / nv
                gap = 0.012
                r1 = R0 + (0.55 if k == nv // 2 else 0.42)
                pts = []
                for a, r in ((a0 + gap, R0), (a1 - gap, R0), (a1 - gap, r1), (a0 + gap, r1)):
                    pts.append((cu + math.cos(a) * r, zs + math.sin(a) * r))
                prism(S, f.F, pts, 0.0, 0.07 if k != nv // 2 else 0.14, 'rust')
            if corner:
                hm = orn.mascaron(0.62, 0.7)
                orn.emit(O, f.F, hm, 'orn', cu, zs + R0 + 0.05, w0=0.14, depth=1.6)
            else:
                hm = orn.keystone(0.34, 0.5)
                orn.emit(O, f.F, hm, 'orn', cu, zs + R0 + 0.06, w0=0.07, depth=1.2)
            # impost band at springing
            for uu0, uu1 in ((op['u0'] - 0.25, op['u0']), (op['u1'], op['u1'] + 0.25)):
                P.box(S, f.F, uu0, uu1, 0, 0.06, zs - 0.12, zs, 'stone')
            # rusticated ashlar on the piers: chamfered blocks with deep joints
            R1 = R0 + 0.45
            for zb in [0.66 + 0.5 * k for k in range(9)]:
                zt_ = min(zb + 0.46, 5.0)
                if zt_ - zb < 0.15:
                    continue
                spans = []
                if zt_ <= zs:
                    spans = [(u0 + 0.02, op['u0'] - 0.02), (op['u1'] + 0.02, u1 - 0.02)]
                else:
                    # beside the voussoirs: stop where the arch extrados is
                    hz = max(0.0, zt_ - zs)
                    du = math.sqrt(max(0.0, R1 * R1 - min(R1, hz) ** 2)) if hz < R1 else 0.0
                    spans = [(u0 + 0.02, cu - max(du, 0.02) - 0.03), (cu + max(du, 0.02) + 0.03, u1 - 0.02)]
                    if du <= 0.02:
                        spans = [(u0 + 0.02, u1 - 0.02)]
                for sa, sb in spans:
                    if sb - sa > 0.12 and not (corner and zt_ > zs):
                        P.rblock(S, f.F, sa, sb, zb, zt_, 0.045, 0.02, 'rust')
            # carved spandrel rosettes beside the arch (not at the narrow corner)
            if not corner:
                for su in (op['u0'] - 0.45, op['u1'] + 0.45):
                    hm = orn.rosette(0.17)
                    orn.emit(O, f.F, hm, 'orn', su, zs + R0 + 0.15, w0=0.0, depth=0.8)
    # corner entrance: two engaged columns on pedestals
    LCk = K.L
    for cu in (0.5, LCk - 0.5):
        F = K.F
        box(S, F, cu - 0.33, cu + 0.33, 0.0, 0.62, 0.0, 1.0, 'stone')
        box(S, F, cu - 0.4, cu + 0.4, 0.0, 0.66, 1.0, 1.12, 'stone')
        lathe(S, F.sub(cu, 0.33, 1.12), P.COLUMN_BASE, 20, 'stone')
        shaft = [(0.235 - 0.03 * (t / 10) ** 1.5, 0.34 + 2.7 * t / 10) for t in range(11)]
        lathe(S, F.sub(cu, 0.33, 1.12), [(0, 0.34)] + shaft + [(0, 3.04)], 20, 'stone')
        # capital
        lathe(S, F.sub(cu, 0.33, 4.16), [(0.22, 0), (0.22, 0.05), (0.26, 0.09), (0.0, 0.09)], 20, 'stone')
        hm = orn.capital(0.56, 0.42, 0.01)
        orn.emit(O, F, hm, 'orn', cu, 4.25, w0=0.55, depth=1.0)
        box(S, F, cu - 0.36, cu + 0.36, 0.0, 0.62, 4.25, 4.6, 'stone')
        box(S, F, cu - 0.4, cu + 0.4, 0.0, 0.66, 4.6, 4.72, 'stone')

    # ----------------------------------------------------------- belt courses
    for z in (9.6, 13.6, 17.4):
        sweep(S, path, P.BELT, 'stone', z0=z - 0.2)

    # ----------------------------------------------------------- pilasters
    def pil_us(f):
        us = []
        for bi, (u0, u1) in enumerate(f.bays):
            if f is K:
                us += [0.3, f.L - 0.3]
            else:
                us.append(u0 if u0 > 0.1 else u0 + 0.3)
        if f is A:
            us.append(A.L - 0.3)
        if f is B:
            us.append(B.L - 0.3)
        return sorted(set(round(u, 3) for u in us))
    pils = {f.name: pil_us(f) for f in facades}
    for f in facades:
        for u in pils[f.name]:
            P.pilaster(S, O, f.F, u, 5.26, 9.38, wd=0.5, cap_h=0.52)
            P.pilaster(S, O, f.F, u, 9.68, 13.38, wd=0.46, cap_h=0.0, capital=False, fluted=False)
            P.pilaster(S, O, f.F, u, 13.68, 17.18, wd=0.44, capital=False, fluted=False)
            P.pilaster(S, O, f.F, u, 17.48, 20.98, wd=0.42, capital=True, cap_h=0.42, fluted=False)

    # ----------------------------------------------------------- window surrounds and crowns
    for f in facades:
        for bi, (u0, u1) in enumerate(f.bays):
            for fl in FLOORS[1:]:
                op = openings[(f.name, fl['name'], bi)]
                cu = (op['u0'] + op['u1']) / 2
                top = arch_top(op['u0'], op['u1'], op['zs'], op['kind'], op.get('rise'))
                P.surround(S, f.F, op, P.ARCHITRAVE)
                P.window_joinery(WD, G, IN, f.F, op, rnd)
                if fl['name'] == 'f1':
                    hm = orn.cartouche(2.1 if f is not K else 1.7, 0.62)
                    orn.emit(O, f.F, hm, 'orn', cu, top + 0.13, w0=0.0, depth=2.2)
                elif fl['name'] == 'f2':
                    # hood: cornice on two small consoles with a segmental pediment
                    hu0, hu1 = op['u0'] - 0.32, op['u1'] + 0.32
                    zc = top + 0.28
                    for su in (hu0 + 0.08, hu1 - 0.08):
                        Fc = f.F
                        p = f.xy(su)
                        P.console(S, None, p, (f.d.x, f.d.y), (f.n.x, f.n.y), zc, width=0.14, depth=0.2, height=0.42, leaf=False)
                    hood = [(0, 0), (0.12, 0), (0.12, 0.05), (0.2, 0.1), (0.25, 0.1), (0.25, 0.16), (0, 0.16)]
                    seg = [f.xy(hu0), f.xy(hu1)]
                    sweep(S, seg, hood, 'stone', z0=zc)
                    # segmental pediment above
                    pts = []
                    for k in range(17):
                        t = k / 16
                        uu = hu0 + 0.05 + (hu1 - hu0 - 0.1) * t
                        pts.append((uu, zc + 0.16 + 0.32 * math.sin(math.pi * t)))
                    inner = [(u, z - 0.12) for u, z in pts]
                    poly = pts + [(hu1 - 0.05, zc + 0.16)] + [(hu0 + 0.05, zc + 0.16)][::-1]
                    prism(S, f.F, [(hu0 + 0.05, zc + 0.16), (hu1 - 0.05, zc + 0.16)] + pts[::-1], 0.0, 0.22, 'stone')
                    hm = orn.shell_hm(0.5, 0.26) if hasattr(orn, 'shell_hm') else None
                    if hm is None:
                        hm2 = orn.HM(0.6, 0.3, 0.01)
                        hm2.shell(0, 0.0, 0.27, flutes=9, k=0.7)
                        hm2.blur(1)
                        orn.emit(O, f.F, hm2, 'orn', cu, zc + 0.17, w0=0.22, depth=0.7)
                elif fl['name'] == 'f3':
                    hm = orn.keystone(0.3, 0.42)
                    orn.emit(O, f.F, hm, 'orn', cu, top - 0.02, w0=0.075, depth=1.0)
                    for su in (op['u0'] - 0.33, op['u1'] + 0.33):
                        hm = orn.rosette(0.12)
                        orn.emit(O, f.F, hm, 'orn', su, top - 0.15, w0=0.0, depth=0.7)
                elif fl['name'] == 'f4':
                    hm = orn.swag_panel(1.7 if f is not K else 1.5, 0.48)
                    orn.emit(O, f.F, hm, 'orn', cu, top + 0.12, w0=0.0, depth=0.9)

    # ----------------------------------------------------------- balconies
    def run_path(proj, sag, trim0=0.35, trim1=0.35):
        wall = [A.xy(trim0), P1, P2, B.xy(B.L - trim1)]
        front = offset_path(wall, proj)
        arc = bulge(front[1], front[2], sag, 14)
        return wall, [front[0]] + arc + [front[3]]

    # F1: continuous, consoles under, stone balustrade with urns at the corner
    wall, front = run_path(0.9, 0.55)
    zt = 5.24
    P.slab(S, wall, front, zt, 'floor', 'stone', thick=0.3)
    rail = _inset([wall[0]] + front + [wall[-1]], 0.17)
    pts, tot = resample(rail, 0.02)
    # posts in line with the pilasters
    post_s = []
    acc = 0
    def s_of(xy):
        best, bs = 1e9, 0
        for i, (p, d, n) in enumerate(pts):
            dd = (p.x - xy[0]) ** 2 + (p.y - xy[1]) ** 2
            if dd < best:
                best, bs = dd, tot * i / (len(pts) - 1)
        return bs
    for f in facades:
        for u in pils[f.name]:
            post_s.append(s_of(f.xy(u, 0.75)))
    post_s = sorted(set(round(s, 3) for s in post_s if 0.3 < s < tot - 0.3))
    P.baluster_run(S, rail, zt, 1.02, 'stone', posts=post_s)
    for f in facades:
        for u in pils[f.name]:
            p = f.xy(u)
            P.console(S, O, p, (f.d.x, f.d.y), (f.n.x, f.n.y), zt - 0.3, width=0.3, depth=0.75, height=0.75)
    # F2: individual balconies, stone balustrades, two consoles each
    for f in facades:
        for bi, (u0, u1) in enumerate(f.bays):
            op = openings[(f.name, 'f2', bi)]
            cu = (op['u0'] + op['u1']) / 2
            hw = 1.05 if f is not K else 1.3
            proj = 0.62
            wl = [f.xy(cu - hw), f.xy(cu + hw)]
            fr = [f.xy(cu - hw, proj), f.xy(cu + hw, proj)]
            if f is K:
                fr = bulge(fr[0], fr[1], 0.42, 12)
            front = [wl[0]] + fr + [wl[1]]
            zt = op['z0']
            P.slab(S, wl, fr, zt, 'floor', 'stone', thick=0.24)
            P.baluster_run(S, P.offset_path(front, -0.15)[1:-1] if False else _inset(front, 0.15), zt, 0.98, 'stone', posts=(), step=0.2)
            for su in (cu - hw + 0.25, cu + hw - 0.25):
                P.console(S, O, f.xy(su), (f.d.x, f.d.y), (f.n.x, f.n.y), zt - 0.24, width=0.22, depth=0.52, height=0.55)
    # F3: wrought-iron balconettes
    for f in facades:
        for bi, (u0, u1) in enumerate(f.bays):
            op = openings[(f.name, 'f3', bi)]
            cu = (op['u0'] + op['u1']) / 2
            hw = 0.95 if f is not K else 1.25
            proj = 0.48
            wl = [f.xy(cu - hw), f.xy(cu + hw)]
            fr = [f.xy(cu - hw, proj), f.xy(cu + hw, proj)]
            if f is K:
                fr = bulge(fr[0], fr[1], 0.38, 12)
            zt = op['z0']
            P.slab(S, wl, fr, zt, 'floor', 'stone', thick=0.18)
            rp = [f.xy(cu - hw + 0.04, 0.02)] + _inset([wl[0]] + fr + [wl[1]], 0.06)[1:-1] + [f.xy(cu + hw - 0.04, 0.02)]
            P.iron_railing(I, rp, zt, 1.0)
            for su in (cu - hw + 0.2, cu + hw - 0.2):
                P.console(S, None, f.xy(su), (f.d.x, f.d.y), (f.n.x, f.n.y), zt - 0.18, width=0.16, depth=0.4, height=0.36, leaf=False)
    # F4: continuous narrow balcony, iron railing, corner bulge
    wall, front = run_path(0.6, 0.4)
    zt = 17.44
    P.slab(S, wall, front, zt, 'floor', 'stone', thick=0.22)
    P.iron_railing(I, _inset([wall[0]] + front + [wall[-1]], 0.06), zt, 1.0)
    for f in facades:
        for u in pils[f.name]:
            P.console(S, None, f.xy(u), (f.d.x, f.d.y), (f.n.x, f.n.y), zt - 0.22, width=0.2, depth=0.5, height=0.42, leaf=False)

    # ----------------------------------------------------------- crown cornice
    sweep(S, path, P.CROWN, 'stone', z0=TOP)
    # frieze relief (rinceau) between pilaster capitals
    for f in facades:
        us = pils[f.name]
        edges = [0.0] + us + [f.L]
        for a, b in zip(edges[:-1], edges[1:]):
            a2 = a + (0.32 if a in us else 0.05)
            b2 = b - (0.32 if b in us else 0.05)
            if b2 - a2 < 0.4:
                continue
            hm = orn.rinceau(b2 - a2, 0.4, 0.012, period=0.6, phase=rnd.random() * 6)
            orn.emit(O, f.F, hm, 'orn', (a2 + b2) / 2, TOP + 0.34, w0=0.03, depth=0.55)
    # dentils and modillions along the cornice
    fr_d, tot = resample(offset_path(path, 0.22), 0.115)
    for p, d, n in (fr_d[1:-1] if not P.LOD['far'] else []):
        F = Frame((p.x, p.y, 0), (d.x, d.y, 0), (n.x, n.y, 0))
        box(S, F, -0.03, 0.03, -0.01, 0.075, TOP + 0.9, TOP + 1.0, 'stone')
    md, tot = resample(path, 0.62)
    for p, d, n in md[1:-1]:
        P.console(S, None, (p.x + n.x * 0.33, p.y + n.y * 0.33), (d.x, d.y), (n.x, n.y), TOP + 1.08, width=0.14, depth=0.5, height=0.2, leaf=False)

    # ----------------------------------------------------------- parapet balustrade
    rail = offset_path(path, 0.18)
    pts, tot = resample(rail, 0.02)
    post_s = []
    for f in facades:
        for u in pils[f.name]:
            post_s.append(s_of_pts(pts, tot, f.xy(u, 0.18)))
    post_s = sorted(set(round(s, 3) for s in post_s))
    urns = set()
    for s in post_s:
        urns.add(s)
    P.baluster_run(S, rail, CROWN_TOP, 1.0, 'stone', posts=post_s, urns=urns, post_w=0.44)

    # ----------------------------------------------------------- corner crown (aedicule)
    # stands in front of the parapet line (which runs hidden inside it)
    F = K.F.sub(0, 0.25, 0)
    z0 = CROWN_TOP
    u0, u1 = 0.15, K.L - 0.15
    cu = K.L / 2
    H = 2.75
    box(S, F, u0 - 0.05, u1 + 0.05, -0.6, 0.25, z0, z0 + 0.35, 'stone')
    box(S, F, u0, u1, -0.55, 0.2, z0 + 0.35, z0 + H, 'wall')
    sweep(S, [K.xy(u0 - 0.05), K.xy(u1 + 0.05)], [(0, 0), (0.08, 0), (0.08, 0.05), (0.12, 0.09), (0.12, 0.14), (0, 0.14)], 'stone', z0=z0 + 0.35, wofs=0.45)
    # oculus with moulded ring, cross muntins and a wreath of leaves
    R = 0.55
    zc = z0 + 1.45
    circ = [(cu + R * math.cos(2 * math.pi * k / 40), zc + R * math.sin(2 * math.pi * k / 40)) for k in range(40)]
    circ2 = [(cu + (R + 0.16) * math.cos(2 * math.pi * k / 40), zc + (R + 0.16) * math.sin(2 * math.pi * k / 40)) for k in range(40)]
    ring(S, F, circ2, circ, -0.2, 0.32, 'stone')
    G.add([F(u, 0.205, z) for u, z in circ], [tuple(range(40))], 'glass')
    for k4 in range(4):
        aa = math.pi / 4 + k4 * math.pi / 2
        P.bar(WD, F, (cu, zc), (cu + R * math.cos(aa), zc + R * math.sin(aa)), 0.035, 0.205, 0.235, 'wood')
    hm = orn.HM(1.9, 1.9, 0.012)
    for k in range(28):
        a_ = 2 * math.pi * k / 28
        hm.leaf(0.8 * math.cos(a_), 0.95 + 0.8 * math.sin(a_), a_ + math.pi / 2, 0.26, 0.06, curl=0.3, k=0.8)
    hm.blur(1)
    orn.emit(O, F, hm, 'orn', cu, zc - 0.95, w0=0.2, depth=1.0)
    # side pilasters with small capitals
    for su in (u0 + 0.22, u1 - 0.22):
        box(S, F, su - 0.22, su + 0.22, 0.2, 0.32, z0 + 0.35, z0 + H - 0.3, 'stone')
        hmc = orn.capital(0.5, 0.3, 0.01)
        orn.emit(O, F, hmc, 'orn', su, z0 + H - 0.3, w0=0.32, depth=0.8)
        box(S, F, su - 0.25, su + 0.25, 0.2, 0.36, z0 + H - 0.06, z0 + H, 'stone')
    # big baroque scroll buttresses sitting on the parapet rail, curling up against the sides
    for sgn in (-1, 1):
        ue = u0 if sgn < 0 else u1
        Fv = Frame(F(ue, -0.05, z0 + 1.0), F.X * sgn, F.N, V((0, 0, -1)))
        ol = P.console_outline(0.95, 1.6, n=16)
        prism(S, Fv, ol, -0.18, 0.18, 'stone')
        prism(S, Fv, [(w_ * 0.93, z_ * 0.96) for w_, z_ in ol], -0.205, 0.205, 'stone')
        # carved rosette in the big volute eye
        hmr = orn.rosette(0.075, 0.006, petals=6)
        Fr = Frame(F(ue, 0.0, 0), F.X, F.N)
        orn.emit(O, Fr, hmr, 'orn', sgn * 0.13, z0 + 1.0 + 1.6 - 0.1 - 0.075, w0=0.155, depth=0.8)
        lathe(S, Fv.sub(0.82, 0, 0) if False else F.sub(ue + sgn * 0.82, -0.05, z0 + 1.0), P.URN, 14, 'orn', scale=0.62)
    # entablature, segmental pediment with cartouche, finial and urns
    zt = z0 + H
    sweep(S, [K.xy(u0 - 0.12), K.xy(u1 + 0.12)], [(-0.55, 0), (0.25, 0), (0.25, 0.08), (0.32, 0.14), (0.42, 0.2), (0.44, 0.24), (0.44, 0.34), (-0.55, 0.34)], 'stone', z0=zt, wofs=0.25)
    pts = []
    for k in range(25):
        t = k / 24
        pts.append((u0 + (u1 - u0) * t, zt + 0.34 + 0.95 * math.sin(math.pi * t)))
    prism(S, F, [(u0, zt + 0.34), (u1, zt + 0.34)] + pts[::-1], -0.55, 0.15, 'wall')
    for k in range(24):
        P.bar(S, F, pts[k], pts[k + 1], 0.2, 0.15, 0.32, 'stone')
        q0 = (pts[k][0], pts[k][1] + 0.12); q1 = (pts[k + 1][0], pts[k + 1][1] + 0.12)
        P.bar(S, F, q0, q1, 0.06, 0.12, 0.36, 'stone')
    hm = orn.cartouche(1.7, 0.85, crest=False)
    orn.emit(O, F, hm, 'orn', cu, zt + 0.38, w0=0.15, depth=1.5)
    lathe(S, F.sub(cu, -0.15, zt + 1.34), P.FINIAL, 20, 'orn', scale=0.8)
    for su in (u0 + 0.08, u1 - 0.08):
        lathe(S, F.sub(su, -0.1, zt + 0.34), P.URN, 16, 'orn', scale=0.9)

    return mb, dict(A=A, K=K, B=B, path=path, P0=P0, P3=P3)


def s_of_pts(pts, tot, xy):
    best, bs = 1e9, 0
    for i, (p, d, n) in enumerate(pts):
        dd = (p.x - xy[0]) ** 2 + (p.y - xy[1]) ** 2
        if dd < best:
            best, bs = dd, tot * i / (len(pts) - 1)
    return bs


def _inset(poly, d):
    """Offset an open balcony front path inward (towards the wall) by d,
    keeping the first/last points (which sit on the wall) on the wall line."""
    out = offset_path(poly, -d)
    return out
