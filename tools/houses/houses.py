# Five freestanding Havana houses as they stood in 1970, for the house lots the district reorganization leaves (src/reorganize.js:
# 'villa', 'mansion' and 'bungalow' plots). Closed houses: every door is shut, every window is shuttered or glazed, nothing inside is built
# beyond the shallow dark box behind an opening (it carries the room's night light).
#
#   house_colonial  Casa colonial    one tall storey, canal-tile hip roof, a portal on six columns, iron rejas, mediopunto door
#   house_deco      Casa Art Deco    two storeys, a rounded glazed bay with eyebrows, fins over the door, stepped parapet
#   house_modern    Casa moderna     1950s: the upper floor cantilevered on steel pipes, glass jalousies, a breeze-block screen, a stone wall
#   house_mansion   Mansion          eclectic, two storeys, a two-level portico with a pediment, balustraded parapet
#   house_beach     Casa de playa    clapboard cottage on posts, zinc gable roof, a railed porch
#
# Frame: x along the front (left to right from the street), the body's front wall on y = 0 facing -y, the house running to +y; porches
# and steps stand out to -y. z = 0 is the floor; the ground is at or below it, so every house has a foundation down to -6 and front steps
# that go on down until the ground takes them.
import math, os, random, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'buildings'))
from geo import V, MB, Frame, box, prism, lathe, sweep, arch_outline, arch_top, offset_outline, ring
import parts as P
import ornament as orn
import building05 as B5

KEYS = ('walls', 'base', 'stone', 'orn', 'wood', 'glass', 'iron', 'interior', 'roof', 'cloth')
LEVEL = 0          # 0 near, 1 far, 2 box (set by build)
VERGE = 1.2        # grass between the garden wall and the pavement (as src/housemodels.js)

# ------------------------------------------------------------------ what the game needs to know about each (copied into src/herobuildings.js)
# size: LA along the street, LB back; H to the top; boxes: solid footprint [x0, x1, y0, y1] (y back from the front, negative = in front);
# porch: [x0, x1, depth]; steps: [x centre, width, porch depth, rise, run, count]; occ: what hides things behind it [x0, x1, y0, y1, height]
META = {
    'house_colonial': dict(name='Casa Colonial', LA=17.0, LB=12.0, H=8.4, boxes=[[0, 17, 0, 12]], porch=[0.2, 16.8, 2.0],
                           steps=[8.5, 3.0, 2.0, 0.19, 0.27, 5], occ=[0.3, 16.7, 0.3, 11.7, 5.2], rise=0.5, yard=5.2, gx=2.0),
    'house_deco': dict(name='Casa Art Deco', LA=17.0, LB=12.0, H=9.6, boxes=[[0, 17, 0, 12], [11.3, 16.2, -1.6, 0]], porch=[6.2, 9.4, 1.2],
                       steps=[7.8, 2.4, 1.2, 0.19, 0.27, 4], occ=[0.3, 16.7, 0.3, 11.7, 7.4], rise=0.35, yard=4.4, gx=2.0),
    'house_modern': dict(name='Casa Moderna', LA=17.0, LB=12.0, H=8.4, boxes=[[0, 17, 0, 12]], porch=[0.0, 17.0, 1.6],
                         steps=[9.8, 2.6, 1.6, 0.19, 0.27, 3], occ=[0.3, 16.7, 0.3, 11.7, 6.3], rise=0.25, yard=4.6, gx=2.0),
    'house_mansion': dict(name='Mansion', LA=26.0, LB=15.5, H=11.6, boxes=[[0, 26, 0, 15.5]], porch=[7.9, 18.1, 3.0],
                          steps=[13.0, 4.6, 3.0, 0.19, 0.27, 5], occ=[0.3, 25.7, 0.3, 15.2, 8.8], rise=0.65, yard=6.6, gx=2.5),
    'house_beach': dict(name='Casa de Playa', LA=11.5, LB=9.0, H=5.4, boxes=[[0, 11.5, 0, 9]], porch=[0.0, 11.5, 2.2],
                        steps=[5.75, 2.0, 2.2, 0.19, 0.27, 5], occ=[0.3, 11.2, 0.3, 8.7, 3.2], rise=0.55, yard=4.8, gx=1.6),
    'house_palacio': dict(name='Palacio', LA=30.0, LB=17.0, H=17.5, boxes=[[0, 30, 0, 17], [0, 6, -1, 0], [24, 30, -1, 0]], porch=[9.0, 21.0, 3.4],
                          steps=[15.0, 8.0, 3.4, 0.17, 0.33, 9], occ=[0.3, 29.7, 0.3, 16.7, 9.8], rise=1.1, yard=22.0, gx=11.0, back=9.0, palace=True, scale=1.4),
    'house_palazzo': dict(name='Palacio Colonial', LA=28.0, LB=16.0, H=16.0, boxes=[[0, 28, 0, 16], [0, 5.5, -2.6, 0], [22.5, 28, -2.6, 0]], porch=[5.5, 22.5, 2.6],
                          steps=[14.0, 3.4, 2.6, 0.17, 0.33, 8], occ=[0.3, 27.7, 0.3, 15.7, 9.2], rise=0.9, yard=20.0, gx=11.0, back=9.0, palace=True, scale=1.4),
}


def mbs_new():
    return {k: MB(k) for k in KEYS}


# ------------------------------------------------------------------ frames round a rectangle: u along each wall, w outward
def faces(x0, x1, y0, y1):
    return dict(front=(Frame((x0, y0, 0), (1, 0, 0), (0, -1, 0)), x1 - x0),
                right=(Frame((x1, y0, 0), (0, 1, 0), (1, 0, 0)), y1 - y0),
                back=(Frame((x1, y1, 0), (-1, 0, 0), (0, 1, 0)), x1 - x0),
                left=(Frame((x0, y1, 0), (0, -1, 0), (-1, 0, 0)), y1 - y0))


def op(cu, w, z0, zs, kind='flat', rise=None, **more):
    return dict(u0=cu - w / 2, u1=cu + w / 2, z0=z0, zs=zs, kind=kind, rise=rise, **more)


def top_of(o):
    return arch_top(o['u0'], o['u1'], o['zs'], o['kind'], o.get('rise'))


def outline(o):
    return arch_outline(o['u0'], o['u1'], o['z0'], o['zs'], o['kind'], o.get('rise'))


def quad(mb, F, u0, u1, z0, z1, mat, w=0.0):
    if u1 - u0 > 1e-4 and z1 - z0 > 1e-4:
        P.quad(mb, F, u0, u1, z0, z1, mat, w)


def room(mb, F, o, depth):
    """The dark shallow box behind an opening (the night light's room)."""
    ua, ub = o['u0'] - 0.2, o['u1'] + 0.2
    za, zb = o['z0'] - 0.05, top_of(o) + 0.15
    wa, wb = -depth - 0.002, -depth - 1.2
    pts = [F(u, w, z) for z in (za, zb) for w in (wa, wb) for u in (ua, ub)]
    mb['interior'].add(pts, [(2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3), (0, 1, 3, 2), (4, 6, 7, 5)], 'interior')


def wall(mb, F, L, z0, z1, ops, mat='wall', depth=0.3):
    """The wall z0..z1 from u 0..L with its openings (side by side): reveals, the dark room behind."""
    W = mb['walls']
    ops = sorted(ops, key=lambda o: o['u0'])
    if not ops:
        quad(W, F, 0, L, z0, z1, mat)
        return
    cuts = [0.0] + [(a['u1'] + b['u0']) / 2 for a, b in zip(ops[:-1], ops[1:])] + [L]
    for i, o in enumerate(ops):
        d = o.get('depth', depth)
        if LEVEL == 2:
            quad(W, F, cuts[i], o['u0'], z0, z1, mat)
            quad(W, F, o['u1'], cuts[i + 1], z0, z1, mat)
            quad(W, F, o['u0'], o['u1'], z0, o['z0'], mat)
            quad(W, F, o['u0'], o['u1'], top_of(o), z1, mat)
            mb['glass'].add([F(u, -0.05, z) for u, z in outline(o)], [tuple(range(len(outline(o))))], 'glass')
            continue
        ol = P.wall_cell(W, F, cuts[i], cuts[i + 1], z0, z1, o, mat, depth=d, room=False)
        assert ol is not None
        room(mb, F, o, d)


# ------------------------------------------------------------------ windows and doors
def pane(mb, F, u0, u1, z0, z1, mat, w):
    mb['glass' if mat == 'glass' else 'interior'].add([F(u0, w, z0), F(u1, w, z0), F(u1, w, z1), F(u0, w, z1)], [(0, 1, 2, 3)], mat)


def shutters(mb, F, o, rnd):
    """Louvred persianas (a mediopunto or segmental fanlight over an arch); a dark pane behind them."""
    if LEVEL == 2:
        return
    P.window_joinery(mb['wood'], mb['glass'], mb['interior'], F, o, rnd, curtain=True)
    pane(mb, F, o['u0'], o['u1'], o['z0'], o['zs'], 'glass', -0.29)


def casement(mb, F, o, rnd, cols=3, rows=3):
    """A steel casement: thin frame and glazing bars; now and then a drawn curtain (lit at night) behind one light."""
    if LEVEL == 2:
        return
    u0, u1, z0, z1 = o['u0'], o['u1'], o['z0'], o['zs']
    WD = mb['wood']
    ol = outline(o)
    ring(WD, F, ol, offset_outline(ol, -0.06), -0.2, -0.13, 'frame')
    lit = rnd.randrange(cols) if rnd.random() < 0.45 else -1
    for i in range(cols):
        a, b = u0 + (u1 - u0) * i / cols, u0 + (u1 - u0) * (i + 1) / cols
        pane(mb, F, a, b, z0, z1, 'curtain' if i == lit else 'glass', -0.18)
    if rnd.random() < 0.6:            # a blind or curtain drawn part of the way down
        drop = (z1 - z0) * rnd.uniform(0.2, 0.75)
        pane(mb, F, u0 + 0.04, u1 - 0.04, z1 - drop, z1 - 0.03, 'blind', -0.176)
        if LEVEL == 0:
            box(WD, F, u0 + 0.04, u1 - 0.04, -0.176, -0.16, z1 - drop - 0.03, z1 - drop, 'alu')
    if LEVEL == 0:
        for i in range(1, cols):
            u = u0 + (u1 - u0) * i / cols
            box(WD, F, u - 0.022, u + 0.022, -0.178, -0.14, z0, z1, 'frame')
        for j in range(1, rows):
            z = z0 + (z1 - z0) * j / rows
            box(WD, F, u0, u1, -0.176, -0.15, z - 0.014, z + 0.014, 'frame')


def jalousie(mb, F, o, rnd, bays=None):
    """Glass louvres in aluminium frames (the 1950s window): tilted slats, each bay opened a little more or less."""
    if LEVEL == 2:
        return
    u0, u1, z0, z1 = o['u0'], o['u1'], o['z0'], o['zs']
    WD, G = mb['wood'], mb['glass']
    n = bays or max(1, round((u1 - u0) / 0.95))
    ol = outline(o)
    ring(WD, F, ol, offset_outline(ol, -0.05), -0.2, -0.1, 'alu')
    for i in range(n):
        a, b = u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n
        if i:
            box(WD, F, a - 0.03, a + 0.03, -0.2, -0.09, z0, z1, 'alu')
        pane(mb, F, a, b, z0, z1, 'curtain' if rnd.random() < 0.18 else 'glass', -0.24)
        if LEVEL:
            continue
        tilt = math.radians(rnd.choice([12, 16, 28, 45, 70]))
        k = max(3, int((z1 - z0) / 0.16))
        step = (z1 - z0) / k
        for j in range(k):
            zc = z0 + (j + 0.5) * step
            hw, hz = math.sin(tilt) * step * 0.55, math.cos(tilt) * step * 0.55
            G.add([F(a + 0.03, -0.14 + hw, zc - hz), F(b - 0.03, -0.14 + hw, zc - hz),
                   F(b - 0.03, -0.14 - hw, zc + hz), F(a + 0.03, -0.14 - hw, zc + hz)], [(0, 1, 2, 3)], 'glass_l')


def french(mb, F, o, rnd):
    """Tall louvred French doors with their transom, always shut."""
    if LEVEL == 2:
        return
    B5.tall_door(mb['wood'], mb['glass'], mb['interior'], mb['iron'], F, o, rnd, 'closed')


def porton(mb, F, o, rnd):
    """The arched street door: panelled leaves shut, iron sunburst over them."""
    if LEVEL == 2:
        mb['wood'].add([F(u, -0.05, z) for u, z in outline(o)], [tuple(range(len(outline(o))))], 'door')
        return
    P.door_joinery(mb['wood'], mb['glass'], F, o, rnd)


def flush_door(mb, F, o, rnd, planks=True, light=True):
    """A plain modern or back door: a slab with grooves, a small light, a knob."""
    u0, u1, z0, z1 = o['u0'], o['u1'], o['z0'], o['zs']
    WD = mb['wood']
    box(WD, F, u0, u1, -0.22, -0.16, z0, z1, 'door')
    if LEVEL:
        return
    ring(WD, F, outline(o), offset_outline(outline(o), -0.07), -0.16, -0.1, 'frame')
    if planks:
        n = int((u1 - u0 - 0.2) / 0.16)
        for i in range(n):
            u = u0 + 0.1 + (u1 - u0 - 0.2) * i / n
            box(WD, F, u + 0.012, u + (u1 - u0 - 0.2) / n - 0.012, -0.16, -0.145, z0 + 0.12, z1 - (0.75 if light else 0.14), 'door')
    if light:
        pane(mb, F, u0 + 0.2, u1 - 0.2, z1 - 0.62, z1 - 0.18, 'glass', -0.15)
        box(WD, F, (u0 + u1) / 2 - 0.015, (u0 + u1) / 2 + 0.015, -0.15, -0.13, z1 - 0.62, z1 - 0.18, 'frame')
    lathe(mb['iron'], F.sub(u1 - 0.16, -0.14, z0 + 1.05), [(0.0, -0.03), (0.035, -0.015), (0.035, 0.015), (0.0, 0.03)], 8, 'brass')


def surround(mb, F, o, sill=True, w=0.16, proj=0.06, mat='stone'):
    """A painted or stone band round an opening, a sill under a window."""
    if LEVEL == 2:
        return
    ol = outline(o)
    out = offset_outline(ol, w)
    door = o['z0'] < 0.3
    S = mb['stone']
    n = len(ol)
    for i in range(1, n):                 # every side but the bottom one
        j = (i + 1) % n
        a, b, c, d = ol[i], ol[j], out[j], out[i]
        pts = [F(u, 0.0, z) for u, z in (a, b, c, d)] + [F(u, proj, z) for u, z in (a, b, c, d)]
        S.add(pts, [(4, 5, 6, 7), (0, 1, 5, 4), (3, 2, 6, 7), (0, 3, 7, 4), (1, 2, 6, 5)], mat)
    if sill and not door:
        box(S, F, o['u0'] - w - 0.04, o['u1'] + w + 0.04, 0.0, 0.14, o['z0'] - 0.1, o['z0'], mat)
        if LEVEL == 0:
            for u in (o['u0'] - 0.02, o['u1'] - 0.08):
                box(S, F, u, u + 0.1, 0.0, 0.09, o['z0'] - 0.26, o['z0'] - 0.1, mat)


def reja(mb, F, o):
    """The Cuban window cage: iron bars standing proud of the window on a stone ledge, a small tiled cap over it."""
    if LEVEL == 2:
        return
    u0, u1, z0, z1 = o['u0'] - 0.08, o['u1'] + 0.08, o['z0'], top_of(o) + 0.06
    I, S = mb['iron'], mb['stone']
    box(S, F, u0 - 0.1, u1 + 0.1, 0.0, 0.28, z0 - 0.12, z0, 'stone')
    box(S, F, u0 - 0.06, u1 + 0.06, 0.0, 0.26, z1, z1 + 0.08, 'stone')
    if LEVEL:
        for k in range(5):
            u = u0 + (u1 - u0) * k / 4
            P.tube(I, [F(u, 0.19, z0), F(u, 0.19, z1)], 0.016, 'iron', 3, caps=False)
        return
    B5.grille(I, F, u0, u1, z0 + 0.02, z1 - 0.02, 0.19, step=0.13)
    for u in (u0, u1):
        for z in (z0 + 0.06, z1 - 0.06):
            P.tube(I, [F(u, 0.0, z), F(u, 0.19, z)], 0.012, 'iron', 4)


def boards(mb, F, o, rnd):
    """A window boarded up."""
    if LEVEL == 2:
        return
    z = o['z0'] + 0.1
    while z < o['zs'] - 0.2:
        h = rnd.uniform(0.18, 0.26)
        t = rnd.uniform(-0.05, 0.05)
        P.bar(mb['wood'], F, (o['u0'] - 0.06, z + h / 2 - t), (o['u1'] + 0.06, z + h / 2 + t), h, 0.02, 0.05, 'planks')
        z += h + rnd.uniform(0.05, 0.14)


# ------------------------------------------------------------------ foundation, porch floor, steps
def base(mb, x0, x1, y0, y1, vents=True, mat='base'):
    """The foundation down to -6: a capped plinth, ventilators at two heights, corner strips (where the ground is level they are under it)."""
    B = mb['base']
    for key, (F, L) in faces(x0, x1, y0, y1).items():
        quad(B, F, 0, L, -6.0, 0.0, mat)
        if LEVEL == 2:
            continue
        box(mb['stone'], F, -0.08, L + 0.08, 0.0, 0.09, -0.2, -0.02, 'stone')
        for u in (0.0, L - 0.45):
            box(B, F, u - (0.04 if u == 0 else 0), u + 0.45 + (0.04 if u else 0), 0.0, 0.07, -3.6, -0.2, mat)
        box(B, F, 0.0, L, 0.0, 0.05, -1.95, -1.83, mat)
        if not vents:
            continue
        n = max(1, int((L - 1.2) / 2.8))
        for i in range(n):
            u = 0.6 + (L - 1.2) * (i + 0.5) / n
            for zz in (-0.95, -2.85):
                box(B, F, u - 0.42, u + 0.42, 0.0, 0.04, zz - 0.02, zz + 0.52, mat)
                quad(mb['glass'], F, u - 0.34, u + 0.34, zz + 0.05, zz + 0.45, 'void', 0.045)
                if LEVEL == 0:
                    for k in range(1, 5):
                        uu = u - 0.34 + 0.68 * k / 5
                        P.tube(mb['iron'], [F(uu, 0.06, zz + 0.05), F(uu, 0.06, zz + 0.45)], 0.012, 'iron', 4, caps=False)


def porch_floor(mb, x0, x1, depth, y=0.0, mat='floor'):
    """The porch's floor slab and the base under it."""
    F = faces(x0, x1, y - depth, y)
    quad_floor = [(x0, y - depth, 0.0), (x1, y - depth, 0.0), (x1, y, 0.0), (x0, y, 0.0)]
    mb['base'].add(quad_floor, [(0, 1, 2, 3)], mat)
    for key in ('front', 'left', 'right'):
        Fr, L = F[key]
        quad(mb['base'], Fr, 0, L, -6.0, -0.14, 'base')
        box(mb['stone'], Fr, -0.06, L + 0.06, -0.02, 0.07, -0.14, 0.0, 'stone')


def steps(mb, meta):
    """The front steps and their cheek walls, going down until the ground takes them."""
    xc, w, depth, rise, run, n = meta['steps']
    S, B = mb['stone'], mb['base']
    y0 = -depth
    x0, x1 = xc - w / 2, xc + w / 2
    for i in range(n):
        ya, yb = y0 - run * (i + 1), y0 - run * i
        zt = -rise * (i + 1)
        S.add([(x0, ya - 0.03, zt), (x1, ya - 0.03, zt), (x1, yb, zt), (x0, yb, zt)], [(0, 1, 2, 3)], 'floor')
        S.add([(x0, ya, zt - rise), (x1, ya, zt - rise), (x1, ya, zt), (x0, ya, zt)], [(0, 1, 2, 3)], 'stone')
    if LEVEL == 2:
        return
    total, drop = run * n, rise * n
    for side in (x0 - 0.3, x1):
        Fs = Frame((side, y0, 0), (0, -1, 0), (-1, 0, 0))
        ol = [(0.0, -6.0), (total + 0.1, -6.0), (total + 0.1, -drop + 0.3), (0.0, 0.3)]
        prism(B, Fs, ol, -0.3, 0.0, 'base')
        P.bar(S, Fs, (-0.02, 0.33), (total + 0.14, -drop + 0.33), 0.09, -0.34, 0.04, 'stone')


# ------------------------------------------------------------------ roofs
def tile_plane(mb, e0, e1, r0, r1, rnd):
    """One slope of canal tiles: eave e0 -> e1, top edge r0 -> r1 (shorter where the hips come in)."""
    R = mb['roof']
    e0, e1, r0, r1 = V(e0), V(e1), V(r0), V(r1)
    R.add([e0, e1, r1, r0] if (r1 - r0).length > 0.02 else [e0, e1, r0], [(0, 1, 2, 3)] if (r1 - r0).length > 0.02 else [(0, 1, 2)], 'tile2')
    if LEVEL:
        return
    ax = (e1 - e0).normalized()
    A = (e1 - e0).length
    al, ar = (r0 - e0).dot(ax), (r1 - e0).dot(ax)
    up = (r0 - e0) - ax * al
    B = up.length
    up.normalize()
    nrm = ax.cross(up).normalized()
    if nrm.z < 0:
        nrm = -nrm
    pitch = 0.27
    for i in range(int(A / pitch)):
        a = (i + 0.5) * A / int(A / pitch)
        t = 1.0
        if al > 1e-3:
            t = min(t, a / al)
        if A - ar > 1e-3:
            t = min(t, (A - a) / (A - ar))
        length = B * t
        if length < 0.2:
            continue
        k = max(1, int(length / 0.55))
        for j in range(k):
            b0, b1 = length * j / k, length * (j + 1) / k
            mat = 'tile' if rnd.random() < 0.8 else rnd.choice(['tile2', 'tile3'])
            pts = []
            for b, lift in ((b0 - 0.04, 0.035), (b1, 0.0)):
                c = e0 + ax * a + up * b + nrm * lift
                pts += [c - ax * 0.085, c - ax * 0.045 + nrm * 0.07, c + ax * 0.045 + nrm * 0.07, c + ax * 0.085]
            R.add(pts, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)] + ([(0, 3, 2, 1)] if j == 0 else []), mat)


def hip_roof(mb, x0, x1, y0, y1, ze, rise, over, rnd):
    X0, X1, Y0, Y1 = x0 - over, x1 + over, y0 - over, y1 + over
    half = (Y1 - Y0) / 2
    yc, zr = (Y0 + Y1) / 2, ze + rise
    a, b = (X0 + half, yc, zr), (X1 - half, yc, zr)
    tile_plane(mb, (X0, Y0, ze), (X1, Y0, ze), a, b, rnd)
    tile_plane(mb, (X1, Y1, ze), (X0, Y1, ze), b, a, rnd)
    tile_plane(mb, (X0, Y1, ze), (X0, Y0, ze), a, a, rnd)
    tile_plane(mb, (X1, Y0, ze), (X1, Y1, ze), b, b, rnd)
    R = mb['roof']
    for p, q in ((a, b), ((X0, Y0, ze), a), ((X0, Y1, ze), a), ((X1, Y0, ze), b), ((X1, Y1, ze), b)):
        P.tube(R, [(p[0], p[1], p[2] + 0.05), (q[0], q[1], q[2] + 0.05)], 0.11, 'tile', 6 if LEVEL == 0 else 4)
    # soffit, eave board, rafter ends
    R.add([(X0, Y0, ze - 0.02), (X1, Y0, ze - 0.02), (X1, Y1, ze - 0.02), (X0, Y1, ze - 0.02)], [(0, 1, 2, 3)], 'soffit')
    for Fr, L in faces(X0, X1, Y0, Y1).values():
        box(R, Fr, 0, L, -0.06, 0.0, ze - 0.12, ze, 'beam')
        if LEVEL == 0:
            n = int(L / 0.62)
            for i in range(n):
                u = (i + 0.5) * L / n
                box(R, Fr, u - 0.05, u + 0.05, -over, -0.06, ze - 0.14, ze - 0.02, 'beam')


def zinc_plane(mb, e0, e1, r0, r1, rnd):
    """Corrugated sheets from eave to ridge, a few rusted."""
    R = mb['roof']
    e0, e1, r0, r1 = V(e0), V(e1), V(r0), V(r1)
    if LEVEL:
        R.add([e0, e1, r1, r0], [(0, 1, 2, 3)], 'zinc')
        return
    ax = (e1 - e0)
    A = ax.length
    ax.normalize()
    nrm = ax.cross(r0 - e0).normalized()
    if nrm.z < 0:
        nrm = -nrm
    n = int(A / 0.075)
    sheet, mat = -1, 'zinc'
    for i in range(n):
        if int(i * A / n / 0.85) != sheet:
            sheet = int(i * A / n / 0.85)
            mat = rnd.choice(['zinc', 'zinc', 'zinc', 'rust_zinc', 'zinc_old'])
        a0, a1 = A * i / n, A * (i + 1) / n
        h0, h1 = (0.03 if i % 2 else 0.0), (0.0 if i % 2 else 0.03)
        R.add([e0 + ax * a0 + nrm * h0, e0 + ax * a1 + nrm * h1, r0 + ax * a1 + nrm * h1, r0 + ax * a0 + nrm * h0], [(0, 1, 2, 3)], mat)


# ------------------------------------------------------------------ what stands on and about the houses
def column(mb, x, y, z0, z1, r=0.17, mat='stone', key='stone'):
    S = mb[key]
    F = Frame((x, y, 0), (1, 0, 0), (0, -1, 0))
    if LEVEL == 2:
        box(S, F, -r, r, -r, r, z0, z1, mat)
        return
    h = z1 - z0
    box(S, F, -r - 0.09, r + 0.09, -r - 0.09, r + 0.09, z0, z0 + 0.14, mat)
    prof = [(r * 1.4, 0.14), (r * 1.4, 0.2), (r * 1.12, 0.27), (r, 0.34), (r * 1.03, h * 0.35), (r * 0.84, h - 0.32),
            (r * 0.98, h - 0.29), (r * 0.98, h - 0.24), (r * 0.86, h - 0.22), (r * 1.3, h - 0.1)]
    lathe(S, F, prof, 16, mat, z=z0, cap=False)
    box(S, F, -r - 0.1, r + 0.1, -r - 0.1, r + 0.1, z1 - 0.11, z1, mat)


def tank(mb, x, y, z):
    """The water tank on a flat roof, on its blocks, with its pipe."""
    R = mb['roof']
    F = Frame((x, y, z), (1, 0, 0), (0, -1, 0))
    for u in (-0.65, 0.4):
        box(R, F, u, u + 0.25, -0.7, 0.7, 0.0, 0.45, 'tank')
    lathe(R, F, [(0.0, 0.45), (0.75, 0.45), (0.78, 0.52), (0.78, 1.75), (0.81, 1.8), (0.81, 1.86), (0.5, 1.95), (0.0, 1.97)], 18 if LEVEL == 0 else 8, 'tank')
    if LEVEL == 0:
        P.tube(mb['iron'], [F(0.76, 0, 0.7), F(1.15, 0, 0.7), F(1.15, 0, 0.04)], 0.03, 'iron', 6)


def aerial(mb, x, y, z, h=3.2):
    if LEVEL:
        return
    I = mb['iron']
    F = Frame((x, y, z), (1, 0, 0), (0, -1, 0))
    P.tube(I, [F(0, 0, 0), F(0, 0, h)], 0.022, 'iron', 5)
    for zz, hw in ((h - 0.7, 0.75), (h - 0.4, 0.6), (h - 0.12, 0.45)):
        P.tube(I, [F(-hw, 0, zz), F(hw, 0, zz)], 0.009, 'iron', 4)
    for ang in (0.4, 2.5, 4.6):
        P.tube(I, [F(0, 0, h * 0.62), F(1.5 * math.cos(ang), 1.5 * math.sin(ang), 0.0)], 0.004, 'iron', 3, caps=False)


def meter(mb, F, u, z=1.5):
    if LEVEL:
        return
    box(mb['wood'], F, u - 0.13, u + 0.13, 0.0, 0.09, z, z + 0.36, 'meter')
    lathe(mb['glass'], F.sub(u, 0.09, z + 0.2), [(0.0, -0.08), (0.08, -0.05), (0.08, 0.05), (0.0, 0.08)], 10, 'glass')
    P.tube(mb['iron'], [F(u, 0.04, z + 0.36), F(u, 0.04, z + 2.2)], 0.013, 'iron', 4)


def plate(mb, F, u, z):
    """The enamel house number beside a door."""
    if LEVEL:
        return
    box(mb['wood'], F, u - 0.13, u + 0.13, 0.0, 0.025, z, z + 0.17, 'plate')
    for k, du in enumerate((-0.07, -0.01, 0.05)):
        box(mb['wood'], F, u + du, u + du + 0.028, 0.025, 0.03, z + 0.04, z + 0.13, 'plate_w')


def downpipe(mb, F, u, z1):
    if LEVEL == 2:
        return
    I = mb['iron']
    P.tube(I, [F(u, 0.1, -0.1), F(u, 0.1, z1)], 0.05, 'iron', 6 if LEVEL == 0 else 4)
    lathe(I, F.sub(u, 0.1, z1), [(0.05, 0), (0.11, 0.15), (0.12, 0.24), (0.0, 0.24)], 8, 'iron')


def washing(mb, F, u0, u1, w, z, rnd):
    """A line of washing."""
    if LEVEL == 2:
        return
    CL = mb['cloth']
    pts = [F(u0 + (u1 - u0) * k / 12, w, z - 0.07 * math.sin(math.pi * k / 12)) for k in range(13)]
    P.tube(mb['iron'], pts, 0.006, 'iron', 3, caps=False)
    u = u0 + 0.2
    while u < u1 - 0.5:
        wd, hh = rnd.uniform(0.3, 0.75), rnd.uniform(0.45, 0.95)
        zt = z - 0.07 * math.sin(math.pi * (u - u0) / (u1 - u0))
        mat = rnd.choice(['cloth_w', 'cloth_w', 'cloth_r', 'cloth_b', 'cloth_y', 'cloth_g'])
        k = 4
        P0 = [F(u + wd * i / k, w + 0.04 * math.sin(i * 1.9 + u), zt - hh * j) for j in (0, 0.5, 1) for i in range(k + 1)]
        CL.add(P0, [(j * (k + 1) + i, j * (k + 1) + i + 1, (j + 1) * (k + 1) + i + 1, (j + 1) * (k + 1) + i) for j in range(2) for i in range(k)], mat)
        u += wd + rnd.uniform(0.08, 0.4)


def rocker(mb, x, y, ang, rnd):
    """A sillon: the porch rocking chair of every Cuban house, turned a little its own way."""
    if LEVEL:
        return
    WD = mb['wood']
    c, sn = math.cos(ang), math.sin(ang)
    F = Frame((x, y, 0.0), (c, sn, 0), (sn, -c, 0))      # u across the chair, w forward
    for u in (-0.26, 0.26):
        P.tube(WD, [F(u, -0.5 + 1.0 * k / 8, 0.035 + 0.11 * (k / 8 * 2 - 1) ** 2) for k in range(9)], 0.022, 'chair', 5)
        P.tube(WD, [F(u, 0.2, 0.05), F(u, 0.22, 0.66)], 0.022, 'chair', 5)
        P.tube(WD, [F(u, -0.22, 0.05), F(u, -0.25, 0.45), F(u, -0.4, 1.14)], 0.022, 'chair', 5)
        P.tube(WD, [F(u * 1.1, -0.33, 0.68), F(u * 1.15, 0.28, 0.66)], 0.026, 'chair', 5)
    for k in range(5):
        w = -0.22 + 0.095 * k
        box(WD, F, -0.25, 0.25, w, w + 0.075, 0.41, 0.435, 'chair')
    for k in range(5):
        u = -0.2 + 0.1 * k
        P.tube(WD, [F(u, -0.26, 0.5), F(u, -0.39, 1.06)], 0.013, 'chair', 4)
    for w, z in ((-0.265, 0.52), (-0.4, 1.12)):
        P.tube(WD, [F(-0.26, w, z), F(0.26, w, z)], 0.026, 'chair', 5)


def leaves(mb, centre, spread, n, size, mats, rnd):
    """A clump of leaves (or bracts): small diamonds, each its own turn."""
    cx, cy, cz = centre
    for _ in range(n):
        while True:
            a, b, c = rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)
            if a * a + b * b + c * c <= 1:
                break
        p = V((cx + a * spread[0], cy + b * spread[1], cz + c * spread[2]))
        d = V((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.5, 1))).normalized()
        e = d.orthogonal().normalized()
        h = size * rnd.uniform(0.7, 1.3)
        mb['cloth'].add([p - d * h, p + e * h * 0.55, p + d * h, p - e * h * 0.55], [(0, 1, 2, 3)], rnd.choice(mats))


def potted(mb, x, y, rnd, z=0.0, kind=None):
    """A plant in a clay pot: a bush, or the long leaves of an areca."""
    if LEVEL == 2:
        return
    R = mb['roof']
    F = Frame((x, y, z), (1, 0, 0), (0, -1, 0))
    r = rnd.uniform(0.15, 0.24)
    lathe(R, F, [(0.0, 0.0), (r * 0.7, 0.0), (r, r * 1.6), (r * 1.14, r * 1.65), (r * 1.14, r * 1.85), (r * 0.9, r * 1.85), (0.0, r * 1.7)],
          10 if LEVEL == 0 else 6, 'pot')
    top = z + r * 1.8
    kind = kind or rnd.choice(['bush', 'bush', 'areca'])
    if kind == 'bush':
        leaves(mb, (x, y, top + r * 1.3), (r * 1.6, r * 1.6, r * 1.5), 70 if LEVEL == 0 else 14, 0.055 if LEVEL == 0 else 0.12,
               ['leaf', 'leaf', 'leaf2'], rnd)
        return
    for i in range(9 if LEVEL == 0 else 5):
        a = i * 2.4 + rnd.random()
        ln, up = rnd.uniform(0.45, 0.8), rnd.uniform(0.5, 1.0)
        pts = [V((x + math.cos(a) * ln * t, y + math.sin(a) * ln * t, top + up * (1.7 * t - 1.1 * t * t))) for t in [k / 5 for k in range(6)]]
        side = V((-math.sin(a), math.cos(a), 0))
        for k in range(5):
            w0, w1 = 0.09 * math.sin(math.pi * (k + 0.4) / 5.6), 0.09 * math.sin(math.pi * (k + 1.4) / 5.6)
            mb['cloth'].add([pts[k] - side * w0, pts[k] + side * w0, pts[k + 1] + side * w1, pts[k + 1] - side * w1],
                            [(0, 1, 2, 3)], 'leaf2' if i % 3 else 'leaf')


def bougainvillea(mb, path, rnd, spread=0.35):
    """A vine climbing along a path of points: its stem, green leaves and the magenta bracts."""
    if LEVEL == 2:
        return
    pts = [V(p) for p in path]
    if LEVEL == 0:
        P.tube(mb['wood'], pts, 0.03, 'stem', 5, caps=False)
    for i, (a, b) in enumerate(zip(pts[:-1], pts[1:])):
        d = (b - a).length
        n = max(1, int(d / 0.28))
        for k in range(n):
            t = (k + rnd.random()) / n
            p = a.lerp(b, t)
            grow = 0.4 + 0.6 * (i + t) / (len(pts) - 1)          # thicker the higher it has got
            flower = rnd.random() < 0.45
            leaves(mb, (p.x + rnd.uniform(-0.1, 0.1), p.y + rnd.uniform(-0.08, 0.08), p.z + rnd.uniform(-0.1, 0.1)),
                   (spread * grow, spread * grow * 0.7, spread * grow), int((34 if LEVEL == 0 else 7) * grow) + 3,
                   0.05 if LEVEL == 0 else 0.11, ['bract', 'bract', 'bract2'] if flower else ['leaf', 'leaf2'], rnd)


def wires(mb, m, x, y, z, side, rnd):
    """The electricity drop: a bracket with its insulators high on the wall, two slack wires and the wooden pole they run to, at the
    corner of the garden."""
    if LEVEL == 2:
        return
    I = mb['iron']
    gz = -(m['rise'] + 0.1)
    px = -m['gx'] + 0.4 if side < 0 else m['LA'] + m['gx'] - 0.4
    py, top = -m['yard'] + 0.5, z + 0.9
    P.tube(mb['wood'], [(px, py, gz - 0.5), (px, py, top + 0.15)], 0.11, 'stem', 8 if LEVEL == 0 else 5)
    box(mb['wood'], Frame((px, py, 0), (1, 0, 0), (0, -1, 0)), -0.45, 0.45, -0.04, 0.04, top - 0.08, top, 'stem')
    if LEVEL:
        return
    P.tube(I, [(x, y, z), (x, y - 0.3, z + 0.15)], 0.022, 'iron', 4)
    for k in (-0.3, 0.3):
        a = V((x, y - 0.3 + k * 0.3, z + 0.15))
        b = V((px + k, py, top + 0.06))
        for q in (a, b):
            lathe(mb['wood'], Frame(tuple(q), (1, 0, 0), (0, -1, 0)), [(0.0, -0.01), (0.03, 0.0), (0.035, 0.05), (0.0, 0.07)], 6, 'insul')
        P.tube(I, [a.lerp(b, t / 10) - V((0, 0, 0.16 * math.sin(math.pi * t / 10))) for t in range(11)], 0.012, 'tyre', 3, caps=False)


def banana(mb, x, y, z, rnd, h=2.2):
    """A banana plant: a few stems and their long torn leaves."""
    if LEVEL == 2:
        return
    CL = mb['cloth']
    for s in range(3 if LEVEL == 0 else 1):
        bx, by = x + rnd.uniform(-0.35, 0.35), y + rnd.uniform(-0.35, 0.35)
        hh = h * rnd.uniform(0.6, 1.0)
        P.tube(mb['wood'], [(bx, by, z), (bx + rnd.uniform(-0.08, 0.08), by, z + hh)], 0.06, 'stem', 6 if LEVEL == 0 else 4)
        for i in range(6 if LEVEL == 0 else 4):
            a = i * 2.4 + rnd.random() + s
            ln, up = rnd.uniform(0.9, 1.4), rnd.uniform(0.5, 1.1)
            pts = [V((bx + math.cos(a) * ln * t, by + math.sin(a) * ln * t, z + hh + up * (1.8 * t - 1.5 * t * t))) for t in [k / 6 for k in range(7)]]
            side = V((-math.sin(a), math.cos(a), 0))
            mat = 'leaf2' if i % 3 else 'leaf'
            for k in range(6):
                w0, w1 = 0.24 * math.sin(math.pi * (k + 0.5) / 7), 0.24 * math.sin(math.pi * (k + 1.5) / 7)
                CL.add([pts[k] - side * w0, pts[k] + side * w0, pts[k + 1] + side * w1, pts[k + 1] - side * w1], [(0, 1, 2, 3)], mat)


def hedge(mb, x0, x1, y, z, rnd, h=0.55, flowers=None):
    """A clipped bed of shrubs from x0 to x1, with flowers in it."""
    if LEVEL == 2 or x1 - x0 < 0.4:
        return
    n = max(1, int((x1 - x0) / (0.45 if LEVEL == 0 else 1.3)))
    for i in range(n):
        x = x0 + (x1 - x0) * (i + 0.5) / n
        r = (x1 - x0) / n * 0.75
        leaves(mb, (x, y, z + h * 0.55), (r, 0.3, h * 0.55), 34 if LEVEL == 0 else 10, 0.07 if LEVEL == 0 else 0.2, ['leaf', 'leaf', 'leaf2'], rnd)
        if flowers and LEVEL == 0 and rnd.random() < 0.6:
            leaves(mb, (x, y - 0.05, z + h * 0.9), (r * 0.7, 0.24, h * 0.25), 12, 0.045, [flowers], rnd)


def soil(mb, x0, x1, y0, y1, z):
    mb['base'].add([(x0, y0, z + 0.035), (x1, y0, z + 0.035), (x1, y1, z + 0.035), (x0, y1, z + 0.035)], [(0, 1, 2, 3)], 'soil')


def apron(mb, m, z):
    """The concrete walk round the house (it sits the house on its ground)."""
    LA, LB, w = m['LA'], m['LB'], 0.8
    B = mb['base']
    for x0, x1, y0, y1 in ((-w, 0.0, -0.2, LB + w), (LA, LA + w, -0.2, LB + w), (0.0, LA, LB, LB + w)):
        B.add([(x0, y0, z + 0.05), (x1, y0, z + 0.05), (x1, y1, z + 0.05), (x0, y1, z + 0.05)], [(0, 1, 2, 3)], 'apron')


def pillar(mb, x, y, z, h, s=0.19, urn=False):
    S, W = mb['stone'], mb['walls']
    F = Frame((x, y, z), (1, 0, 0), (0, -1, 0))
    box(W, F, -s, s, -s, s, -1.2, h, 'wall')
    if LEVEL == 2:
        return
    box(S, F, -s - 0.05, s + 0.05, -s - 0.05, s + 0.05, h, h + 0.09, 'stone')
    if urn:
        lathe(S, F.sub(0, 0, h + 0.09), P.URN, 10 if LEVEL == 0 else 6, 'stone', scale=0.6)
    else:
        lathe(S, F.sub(0, 0, h + 0.09), [(0.0, 0.0), (0.07, 0.0), (0.05, 0.05), (0.1, 0.13), (0.07, 0.2), (0.0, 0.23)], 8 if LEVEL == 0 else 5, 'stone')


def railing(mb, a, b, z0, z1, mat='iron', step=0.14):
    """Upright bars with spear tips between two rails."""
    if LEVEL == 2:
        return
    I = mb['iron']
    a, b = V((a[0], a[1], 0)), V((b[0], b[1], 0))
    d = (b - a).length
    if d < 0.2:
        return
    for z in (z0 + 0.05, z1 - 0.12):
        P.tube(I, [a + V((0, 0, z)), b + V((0, 0, z))], 0.018, mat, 4)
    n = max(1, int(d / (step if LEVEL == 0 else step * 3)))
    for i in range(n):
        p = a.lerp(b, (i + 0.5) / n)
        P.tube(I, [p + V((0, 0, z0)), p + V((0, 0, z1))], 0.011, mat, 3, caps=False)
        if LEVEL == 0:
            lathe(I, Frame((p.x, p.y, z1), (1, 0, 0), (0, -1, 0)), [(0.026, 0.0), (0.0, 0.09)], 4, mat)


def gate_leaf(mb, hinge, ang, width, z0, z1, mat='iron'):
    """One leaf of the garden gate, standing open."""
    if LEVEL == 2:
        return
    end = (hinge[0] + math.cos(ang) * width, hinge[1] + math.sin(ang) * width)
    railing(mb, hinge, end, z0 + 0.1, z1, mat, 0.12)
    for p in (hinge, end):
        P.tube(mb['iron'], [(p[0], p[1], z0 + 0.08), (p[0], p[1], z1)], 0.025, mat, 5)
    P.tube(mb['iron'], [(hinge[0], hinge[1], z0 + 0.15), (end[0], end[1], z1 - 0.15)], 0.012, mat, 4)


def garden(mb, m, rnd, style='iron'):
    """The front garden and the lot's walls: what ties a house to its street."""
    LA, LB, yard, gx = m['LA'], m['LB'], m['yard'], m['gx']
    gz = -(m['rise'] + 0.1)
    xc, sw, depth, rise, run, n = m['steps']
    S, W, WD = mb['stone'], mb['walls'], mb['wood']
    y = -yard
    x0, x1 = -gx, LA + gx
    ga, gb = xc - sw / 2 - 0.25, xc + sw / 2 + 0.25
    grand = m['LA'] > 20
    low, high = (1.0, 2.55) if m.get('palace') else (0.8, 1.95) if grand else (0.55, 1.25)
    front = Frame((0, y, gz), (1, 0, 0), (0, -1, 0))
    if style == 'picket':
        for a, b in ((x0, ga), (gb, x1)):
            if LEVEL == 2:
                box(WD, front, a, b, -0.03, 0.03, 0.0, 0.9, 'accent_w')
                continue
            for z in (0.25, 0.7):
                box(WD, front, a, b, -0.05, -0.01, z, z + 0.09, 'accent_w')
            k = int((b - a) / (0.16 if LEVEL == 0 else 0.6))
            for i in range(k):
                u = a + (b - a) * (i + 0.2) / k
                hh = 0.92 + rnd.uniform(-0.04, 0.03)
                prism(WD, front, [(u, 0.04), (u + 0.09, 0.04), (u + 0.09, hh), (u + 0.045, hh + 0.08), (u, hh)], -0.01, 0.015, 'accent_w')
            for i in range(int((b - a) / 2.2) + 2):
                u = a + (b - a) * i / (int((b - a) / 2.2) + 1)
                box(WD, front, u - 0.06, u + 0.06, -0.07, 0.04, 0.0, 1.05, 'accent_w')
    else:
        for a, b in ((x0, ga), (gb, x1)):
            box(W, front, a, b, -0.13, 0.13, -1.2, low, 'wall')
            if LEVEL < 2:
                box(S, front, a, b, -0.17, 0.17, low, low + 0.08, 'stone')
                box(S, front, a, b, -0.15, 0.15, -0.05, 0.1, 'stone')
            k = max(1, round((b - a) / 2.7))
            for i in range(k + 1):
                u = a + (b - a) * i / k
                pillar(mb, u, y, gz, high + (0.25 if u in (ga, gb) else 0.05), 0.24 if u in (ga, gb) else 0.17,
                       urn=grand and u in (ga, gb))
                if i < k:
                    railing(mb, (u + 0.2, y), (a + (b - a) * (i + 1) / k - 0.2, y), gz + low + 0.08, gz + high)
        half = (gb - ga) / 2 - 0.27
        gate_leaf(mb, (ga + 0.26, y + 0.02), math.radians(78), half, gz, gz + high)
        gate_leaf(mb, (gb - 0.26, y + 0.02), math.radians(112), half, gz, gz + high)
    # the side and back walls of the lot
    yb = LB + m.get('back', 1.3)
    for x in (x0, x1):
        Fs = Frame((x, y, gz), (0, 1, 0), (1, 0, 0))
        hs = 1.7 if m.get('palace') else 1.0
        box(W, Fs, 0.0, yb - y, -0.09, 0.09, -1.2, hs, 'wall')
        if LEVEL < 2:
            box(S, Fs, 0.0, yb - y, -0.12, 0.12, hs, hs + 0.07, 'stone')
    Fb = Frame((x0, yb, gz), (1, 0, 0), (0, -1, 0))
    box(W, Fb, 0.0, x1 - x0, -0.09, 0.09, -1.2, 1.5, 'wall')
    if LEVEL < 2:
        box(S, Fb, 0.0, x1 - x0, -0.12, 0.12, 1.5, 1.57, 'stone')
    # the path from the gate to the steps, its edging
    ys = -depth - run * (int(-gz / rise) + 1)
    pw = sw / 2
    yv = y - VERGE      # (and on across the grass verge to the pavement)
    mb['base'].add([(xc - pw, yv, gz + 0.05), (xc + pw, yv, gz + 0.05), (xc + pw, ys + 0.2, gz + 0.05), (xc - pw, ys + 0.2, gz + 0.05)],
                   [(0, 1, 2, 3)], 'floor')
    if LEVEL < 2:
        for u in (xc - pw - 0.09, xc + pw):
            box(S, Frame((u, 0, gz), (1, 0, 0), (0, -1, 0)), 0.0, 0.09, -ys, yard - 0.15, 0.0, 0.11, 'stone')
    apron(mb, m, gz)
    # planting: along the porch, behind the front wall, at the sides
    for a, b in ((0.1, xc - pw - 0.35), (xc + pw + 0.35, LA - 0.1)):
        soil(mb, a, b, -depth - 0.85, -depth - 0.06, gz)
        hedge(mb, a, b, -depth - 0.48, gz, rnd, 0.42 + m['rise'] * 0.3, flowers=rnd.choice(['bract', 'cloth_r', 'cloth_y']))
    for a, b in ((x0 + 0.35, ga - 0.5), (gb + 0.5, x1 - 0.35)):
        soil(mb, a, b, y + 0.15, y + 0.85, gz)
        hedge(mb, a, b, y + 0.5, gz, rnd, 0.62)
    banana(mb, x0 + 0.9, y + 1.7, gz, rnd, 2.3)
    banana(mb, x1 - 0.9, LB - 1.0, gz, rnd, 2.7)
    hedge(mb, x0 + 0.3, -0.95, LB * 0.45, gz, rnd, 0.8, flowers='bract2')
    potted(mb, xc - pw - 0.35, -depth - 1.3, rnd, z=gz, kind='areca')
    potted(mb, xc + pw + 0.35, -depth - 1.3, rnd, z=gz, kind='areca')


def lantern(mb, F, u, z):
    """A wall lantern beside a door (its amber glass is lit at night)."""
    if LEVEL == 2:
        return
    I = mb['iron']
    P.tube(I, [F(u, 0.0, z + 0.16), F(u, 0.17, z + 0.3), F(u, 0.17, z + 0.2)], 0.012, 'iron', 4)
    G = F.sub(u, 0.17, z - 0.14)
    lathe(mb['glass'], G, [(0.05, 0.02), (0.085, 0.26)], 6, 'sg_amber', cap=False)
    lathe(I, G, [(0.0, -0.02), (0.06, 0.02), (0.05, 0.03)], 6, 'iron')
    lathe(I, G, [(0.11, 0.26), (0.03, 0.34), (0.0, 0.37)], 6, 'iron')


def awning(mb, F, u0, u1, z, drop, out, stripe):
    """A striped canvas toldo over a window, with its two iron arms and scalloped edge."""
    if LEVEL == 2:
        return
    CL = mb['cloth']
    n = max(4, int((u1 - u0) / 0.2))
    for i in range(n):
        a, b = u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n
        mat = stripe if i % 2 else 'cloth_w'
        CL.add([F(a, 0.02, z), F(b, 0.02, z), F(b, out, z - drop), F(a, out, z - drop)], [(0, 1, 2, 3)], mat)
        CL.add([F(a, out, z - drop), F(b, out, z - drop), F((a + b) / 2, out, z - drop - 0.16)], [(0, 1, 2)], mat)
    for u in (u0, u1):
        P.tube(mb['iron'], [F(u, 0.02, z - drop - 0.25), F(u, out, z - drop)], 0.012, 'iron', 4)


def flower_box(mb, F, u0, u1, z, rnd):
    if LEVEL == 2:
        return
    box(mb['roof'], F, u0, u1, 0.1, 0.32, z - 0.18, z, 'pot')
    n = max(2, int((u1 - u0) / 0.25))
    for i in range(n):
        p = F(u0 + (u1 - u0) * (i + 0.5) / n, 0.22, z + 0.08)
        leaves(mb, (p[0], p[1], p[2]), (0.15, 0.13, 0.12), 16 if LEVEL == 0 else 5, 0.045 if LEVEL == 0 else 0.09,
               ['leaf', 'leaf2', 'cloth_r'], rnd)


def bicycle(mb, x, y, z, ang):
    """A bicycle left leaning."""
    if LEVEL:
        return
    I = mb['iron']
    F = Frame((x, y, z), (math.cos(ang), math.sin(ang), 0), (math.sin(ang), -math.cos(ang), 0))
    r = 0.33
    for u in (-0.52, 0.52):
        P.tube(I, [F(u + r * math.cos(t * math.pi / 10), 0, r + 0.02 + r * math.sin(t * math.pi / 10)) for t in range(21)], 0.022, 'tyre', 5, caps=False)
        for t in range(8):
            P.tube(I, [F(u, 0, r + 0.02), F(u + r * math.cos(t * math.pi / 4), 0, r + 0.02 + r * math.sin(t * math.pi / 4))], 0.003, 'alu', 3, caps=False)
    hub0, hub1, bb, seat, head = F(-0.52, 0, 0.35), F(0.52, 0, 0.35), F(-0.08, 0, 0.3), F(-0.2, 0, 0.78), F(0.36, 0, 0.8)
    for a, b in ((hub0, bb), (hub0, seat), (bb, seat), (bb, head), (seat, head), (head, hub1)):
        P.tube(I, [a, b], 0.016, 'bike', 5)
    P.tube(I, [head, F(0.33, 0, 0.98), F(0.3, -0.2, 0.99)], 0.013, 'alu', 4)
    P.tube(I, [head, F(0.33, 0, 0.98), F(0.3, 0.2, 0.99)], 0.013, 'alu', 4)
    box(mb['wood'], F, -0.3, -0.12, -0.05, 0.05, 0.79, 0.85, 'door')


def cornice(S, x0, x1, y0, y1, z, profile, mat='stone'):
    """A moulding all round the body."""
    sweep(S, [(x1, y0), (x0, y0), (x0, y1), (x1, y1)], profile, mat, z0=z, closed=True)


CORNICE = [(0.0, 0.0), (0.05, 0.0), (0.05, 0.06), (0.1, 0.08), (0.14, 0.13), (0.26, 0.15), (0.26, 0.23), (0.3, 0.26), (0.3, 0.31), (0.0, 0.31)]
BAND = [(0.0, 0.0), (0.05, 0.0), (0.05, 0.05), (0.09, 0.09), (0.09, 0.15), (0.0, 0.17)]


# ------------------------------------------------------------------ the palaces' grounds and what stands on them
def royal_palm(mb, x, y, z, rnd, h=10.0):
    """A palma real: the grey swollen trunk, the green crownshaft, the arching feather fronds."""
    WD, CL = mb['wood'], mb['cloth']
    F = Frame((x, y, z), (1, 0, 0), (0, -1, 0))
    lathe(WD, F, [(0.34, -0.5), (0.3, 0.6), (0.38, h * 0.3), (0.26, h * 0.6), (0.2, h - 1.5)], 12 if LEVEL == 0 else 6, 'palmtrunk', cap=False)
    if LEVEL == 2:
        return
    lathe(WD, F, [(0.21, h - 1.5), (0.23, h - 1.2), (0.14, h), (0.06, h + 0.5)], 10 if LEVEL == 0 else 5, 'shaft')
    for i in range(13 if LEVEL == 0 else 8):
        a = i * 2.4 + rnd.random() * 0.4
        ln, up = rnd.uniform(2.6, 3.4), rnd.uniform(0.2, 1.9)
        side = V((-math.sin(a), math.cos(a), 0))
        k = 10 if LEVEL == 0 else 4
        pts = [V((x + math.cos(a) * ln * t, y + math.sin(a) * ln * t, z + h + up * (2.0 * t - 2.2 * t * t))) for t in [j / k for j in range(k + 1)]]
        for j in range(k):
            w0, w1 = 0.55 * math.sin(math.pi * (j + 0.6) / (k + 1.2)), 0.55 * math.sin(math.pi * (j + 1.6) / (k + 1.2))
            mat = 'leaf2' if i % 3 else 'leaf'
            for sg in (1, -1):      # the two ranks of leaflets, hanging from the rib, a slit between each pair
                droop = V((0, 0, -0.22))
                CL.add([pts[j], pts[j + 1].lerp(pts[j], 0.18), pts[j + 1].lerp(pts[j], 0.18) + side * sg * w1 + droop, pts[j] + side * sg * w0 + droop],
                       [(0, 1, 2, 3)], mat)


def fountain(mb, x, y, z, rnd, r=1.8):
    """A round basin, its water, the stem and the upper bowl."""
    S = mb['stone']
    F = Frame((x, y, z), (1, 0, 0), (0, -1, 0))
    n = 20 if LEVEL == 0 else 10 if LEVEL == 1 else 6
    lathe(S, F, [(r + 0.15, -0.3), (r + 0.18, 0.45), (r + 0.28, 0.52), (r + 0.1, 0.62), (r - 0.08, 0.55), (r - 0.1, 0.2)], n, 'stone', cap=False)
    mb['glass'].add([F((r - 0.1) * math.cos(t * 2 * math.pi / n), (r - 0.1) * math.sin(t * 2 * math.pi / n), 0.4) for t in range(n)], [tuple(range(n))], 'water')
    if LEVEL == 2:
        return
    lathe(S, F, [(0.0, 0.2), (0.34, 0.2), (0.16, 0.55), (0.13, 1.25), (0.24, 1.4), (0.72, 1.55), (0.76, 1.66), (0.64, 1.66), (0.12, 1.55), (0.09, 1.9),
                 (0.2, 2.05), (0.1, 2.2), (0.0, 2.35)], n, 'stone')


def lamp_post(mb, x, y, z):
    if LEVEL == 2:
        return
    I = mb['iron']
    F = Frame((x, y, z), (1, 0, 0), (0, -1, 0))
    lathe(I, F, [(0.17, 0.0), (0.12, 0.3), (0.06, 0.5), (0.045, 2.7), (0.09, 2.78)], 8 if LEVEL == 0 else 5, 'iron')
    lathe(mb['glass'], F, [(0.1, 2.78), (0.19, 3.18)], 6, 'sg_amber', cap=False)
    lathe(I, F, [(0.23, 3.18), (0.07, 3.38), (0.0, 3.46)], 6, 'iron')


def palace_garden(mb, m, rnd):
    """Inside the palace's walls: the avenue of royal palms to the stair, a fountain in each lawn in its clipped parterre, lamps, benches."""
    LA, LB, yard, gx = m['LA'], m['LB'], m['yard'], m['gx']
    gz = -(m['rise'] + 0.1)
    xc, sw, depth, rise, run, n = m['steps']
    end = -depth - run * (int(-gz / rise) + 1)       # where the stair meets the ground
    for sg in (-1, 1):
        px = xc + sg * max(sw / 2 + 2.6, 6.4)      # (wide of the stair: the front is seen between them)
        for k, yy in enumerate((-yard + 2.0, -yard + 8.0, -yard + 14.0)):
            if yy < end - 0.8:
                royal_palm(mb, px, yy, gz, rnd, 8.5 + k * 0.6 + rnd.random())
        lamp_post(mb, xc + sg * (sw / 2 + 0.2), -yard + 0.9, gz)
        fx, fy = xc + sg * (LA / 2 + gx - 8.0) * 0.82, -yard / 2 - 1.2
        fountain(mb, fx, fy, gz, rnd, 2.7)
        for c in (-5.0, 5.0):
            hedge(mb, fx - 5.2, fx + 5.2, fy + c, gz, rnd, 0.65, flowers='cloth_r' if c < 0 else 'cloth_y')
        for u in (-5.2, 5.2):
            for yy in (-3.9, -2.6, -1.3, 0.0, 1.3, 2.6, 3.9):
                leaves(mb, (fx + u, fy + yy, gz + 0.35), (0.32, 0.6, 0.34), 30 if LEVEL == 0 else 6, 0.07 if LEVEL == 0 else 0.2, ['leaf', 'leaf2'], rnd)
        if LEVEL == 0:          # a stone bench facing each fountain
            F = Frame((fx, fy + 4.0, gz), (1, 0, 0), (0, -1, 0))
            box(mb['stone'], F, -0.95, 0.95, -0.25, 0.25, 0.4, 0.5, 'stone')
            for u in (-0.8, 0.65):
                box(mb['stone'], F, u, u + 0.15, -0.2, 0.2, 0.0, 0.4, 'stone')
        royal_palm(mb, xc + sg * (LA / 2 + gx - 1.8), -yard + 1.8, gz, rnd, 11.0)
        royal_palm(mb, xc + sg * (LA / 2 + gx - 2.2), LB * 0.45, gz, rnd, 10.0)
        banana(mb, xc + sg * (LA / 2 + gx - 2.0), LB + 2.5, gz, rnd, 3.0)
        hedge(mb, *sorted((xc + sg * (LA / 2 + 1.0), xc + sg * (LA / 2 + gx - 0.6))), LB + 3.6, gz, rnd, 1.0, flowers='bract2')


def outline_cornice(S, pts, z, profile, mat='stone'):
    sweep(S, pts, profile, mat, z0=z, closed=True)


# ================================================================== 6. the neoclassical palace
def palacio(mb, rnd):
    m = META['house_palacio']
    LA, LB = m['LA'], m['LB']
    Z1, ZR = 5.0, 10.0
    S, W, O = mb['stone'], mb['walls'], mb['orn']
    fc = faces(0, LA, 0, LB)
    F = fc['front'][0]                                  # u = x, the centre's wall
    Fp = Frame((0, -1.0, 0), (1, 0, 0), (0, -1, 0))     # u = x, the pavilions' face
    # the centre: 6 .. 24
    door = op(9.0, 2.6, 0.02, 3.3, 'round', depth=0.5)
    cen = [op(u, 1.5, 0.75, 3.3, 'round') for u in (1.9, 5.4, 12.6, 16.1)]
    Fc = Frame((6, 0, 0), (1, 0, 0), (0, -1, 0))
    wall(mb, Fc, 18.0, 0.0, Z1, cen + [door], mat='rust', depth=0.4)
    for o in cen:
        surround(mb, Fc, o, w=0.18)
        shutters(mb, Fc, o, rnd)
        reja(mb, Fc, o)
    surround(mb, Fc, door, w=0.34, proj=0.16)
    porton(mb, Fc, door, rnd)
    hi = [op(u, 1.6, Z1 + 0.12, Z1 + 3.2) for u in (1.9, 5.4, 9.0, 12.6, 16.1)]
    wall(mb, Fc, 18.0, Z1, ZR, hi, depth=0.4)
    for o in hi:
        french(mb, Fc, o, rnd)
        surround(mb, Fc, o, w=0.18, sill=False)
    # the pavilions
    for x0 in (0.0, 24.0):
        Fv = Frame((x0, -1.0, 0), (1, 0, 0), (0, -1, 0))
        lo = [op(u, 1.45, 0.75, 3.3, 'round') for u in (1.65, 4.35)]
        up = [op(u, 1.45, Z1 + 0.12, Z1 + 3.0) for u in (1.65, 4.35)]
        wall(mb, Fv, 6.0, 0.0, Z1, lo, mat='rust', depth=0.4)
        wall(mb, Fv, 6.0, Z1, ZR, up, depth=0.4)
        for o in lo:
            surround(mb, Fv, o, w=0.18)
            shutters(mb, Fv, o, rnd)
            reja(mb, Fv, o)
        for o in up:
            french(mb, Fv, o, rnd)
            surround(mb, Fv, o, w=0.18, sill=False)
            if LEVEL < 2:
                cu = (o['u0'] + o['u1']) / 2
                box(S, Fv, o['u0'] - 0.3, o['u1'] + 0.3, 0.0, 0.5, Z1 - 0.08, Z1 + 0.1, 'stone')
                P.iron_railing(mb['iron'], [(x0 + o['u0'] - 0.22, -1.42), (x0 + o['u1'] + 0.22, -1.42)], Z1 + 0.1, 0.98, step=0.13)
                box(S, Fv, cu - 1.1, cu + 1.1, 0.0, 0.24, o['zs'] + 0.3, o['zs'] + 0.44, 'stone')
                prism(S, Fv, [(cu - 1.02, o['zs'] + 0.44), (cu + 1.02, o['zs'] + 0.44), (cu, o['zs'] + 0.95)], 0.0, 0.14, 'stone')
                orn.emit(O, Fv, orn.rosette(0.14), 'orn', cu, o['zs'] + 0.64, w0=0.14, depth=0.8)
        for x, sg in ((x0, -1), (x0 + 6.0, 1)):         # the pavilion's returns
            W.add([(x, -1.0, 0), (x, 0.0, 0), (x, 0.0, ZR), (x, -1.0, ZR)], [(0, 1, 2, 3)], 'wall')
            mb['base'].add([(x, -1.0, -6.0), (x, 0.0, -6.0), (x, 0.0, 0.0), (x, -1.0, 0.0)], [(0, 1, 2, 3)], 'base')
        mb['base'].add([(x0, -1.0, -6.0), (x0 + 6, -1.0, -6.0), (x0 + 6, -1.0, 0.0), (x0, -1.0, 0.0)], [(0, 1, 2, 3)], 'base')
        if LEVEL < 2:
            for u in (0.0, 5.55):
                box(S, Fv, u, u + 0.45, 0.0, 0.12, 0.0, ZR - 0.6, 'stone')
    # sides and back
    for key in ('left', 'right', 'back'):
        Fr, Ln = fc[key]
        cus = (2.6, 6.4, 10.2, 14.2) if key != 'back' else (2.8, 7.6, 12.4, 17.6, 22.4, 27.2)
        lo = [op(u, 1.4, 0.95, 3.3, 'seg', 0.24) for u in cus]
        up = [op(u, 1.4, Z1 + 0.95, Z1 + 3.2) for u in cus]
        if key == 'back':
            lo[2] = op(12.4, 1.6, 0.02, 3.0)
        wall(mb, Fr, Ln, 0.0, Z1, lo, mat='rust')
        wall(mb, Fr, Ln, Z1, ZR, up)
        for o in lo + up:
            if o['z0'] < 0.5:
                flush_door(mb, Fr, o, rnd, light=False)
                continue
            surround(mb, Fr, o, w=0.15)
            shutters(mb, Fr, o, rnd)
    base(mb, 0, LA, 0, LB)
    # the mouldings and the balustraded parapet, urns on its posts
    ring_pts = [(30, -1), (24, -1), (24, 0), (6, 0), (6, -1), (0, -1), (0, LB), (LA, LB)]
    if LEVEL < 2:
        outline_cornice(S, ring_pts, Z1 - 0.14, BAND)
        outline_cornice(S, ring_pts, ZR - 0.42, CORNICE)
        if LEVEL == 0:
            for Fr, Ln in fc.values():
                for i in range(int(Ln / 0.42)):
                    u = (i + 0.5) * Ln / int(Ln / 0.42)
                    box(S, Fr, u - 0.07, u + 0.07, 0.0, 0.22, ZR - 0.38, ZR - 0.26, 'stone')
        for path in ([(0.15, -0.85), (5.85, -0.85)], [(24.15, -0.85), (29.85, -0.85)], [(6.0, 0.15), (9.0, 0.15)], [(21.0, 0.15), (24.0, 0.15)],
                     [(29.85, -0.85), (29.85, LB - 0.15)], [(29.85, LB - 0.15), (0.15, LB - 0.15)], [(0.15, LB - 0.15), (0.15, -0.85)]):
            d = math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1])
            k = max(1, round(d / 2.9))
            P.baluster_run(S, path, ZR - 0.1, 1.05, 'stone', posts=[d * i / k for i in range(1, k)], urns={0.0}, step=0.29, seg=7)
    else:
        for Fr, Ln in fc.values():
            quad(W, Fr, 0, Ln, ZR, ZR + 0.95, 'wall')
    mb['roof'].add([(0, -1, ZR - 0.09), (LA, -1, ZR - 0.09), (LA, LB, ZR - 0.09), (0, LB, ZR - 0.09)], [(0, 1, 2, 3)], 'roof')
    # the portico: a stylobate, six giant columns, the entablature, the pediment
    px0, px1, d = m['porch']
    porch_floor(mb, px0, px1, d)
    xs = (9.55, 11.55, 13.45, 16.55, 18.45, 20.45)
    for x in xs:
        column(mb, x, -d + 0.5, 0.0, ZR - 1.05, 0.38)
        if LEVEL == 0:
            orn.emit(O, Frame((0, -d + 0.5, 0), (1, 0, 0), (0, -1, 0)), orn.capital(0.82, 0.62, 0.016), 'orn', x, ZR - 1.72, w0=0.3, depth=0.9)
    Fpo = Frame((0, -d + 0.1, 0), (1, 0, 0), (0, -1, 0))
    for z0, z1, o in ((ZR - 1.05, ZR - 0.55, 0.0), (ZR - 0.55, ZR - 0.12, 0.06), (ZR - 0.12, ZR + 0.12, 0.3)):
        box(S, Fpo, px0 - o, px1 + o, -0.85, o, z0, z1, 'stone')
        for u in (px0, px1 - 0.75):
            box(S, Fpo, u - o, u + 0.75 + o, -d + 0.1, -0.85, z0, z1, 'stone')
    mb['roof'].add([(px0, -d, ZR - 1.0), (px1, -d, ZR - 1.0), (px1, 0, ZR - 1.0), (px0, 0, ZR - 1.0)], [(0, 1, 2, 3)], 'soffit')
    apex = ZR + 3.1
    prism(W, Fpo, [(px0 + 0.1, ZR + 0.12), (px1 - 0.1, ZR + 0.12), (15.0, apex)], -0.5, -0.05, 'wall')
    for a, b in (((px0 - 0.25, ZR + 0.16), (15.0, apex + 0.12)), ((15.0, apex + 0.12), (px1 + 0.25, ZR + 0.16))):
        P.bar(S, Fpo, a, b, 0.3, -0.55, 0.3, 'stone')
    if LEVEL < 2:
        orn.emit(O, Fpo, orn.cartouche(2.4, 1.7, 0.02 if LEVEL == 0 else 0.04), 'orn', 15.0, ZR + 0.55, w0=-0.05, depth=1.2)
        for x in (px0 - 0.1, 15.0, px1 + 0.1):
            lathe(S, Frame((x, -d + 0.05, (apex + 0.3) if x == 15.0 else ZR + 0.32), (1, 0, 0), (0, -1, 0)), P.URN, 10, 'stone', scale=1.3)
    for x0, x1 in ((px0, 15.0), (15.0, px1)):
        za, zb = (ZR + 0.12, apex) if x0 == px0 else (apex, ZR + 0.12)
        mb['roof'].add([(x0, -d + 0.15, za), (x1, -d + 0.15, zb), (x1, 0.6, zb), (x0, 0.6, za)], [(0, 1, 2, 3)], 'roof')
    # the gallery behind the columns, at the first floor
    box(S, F, px0 + 0.1, px1 - 0.1, 0.0, 1.3, Z1 - 0.16, Z1 + 0.1, 'stone')
    if LEVEL < 2:
        P.baluster_run(S, [(px0 + 0.3, -1.18), (px1 - 0.3, -1.18)], Z1 + 0.1, 0.98, 'stone', step=0.29, seg=7)
    # the dome on its drum
    Fd = Frame((15.0, 8.5, ZR), (1, 0, 0), (0, -1, 0))
    n = 24 if LEVEL == 0 else 12 if LEVEL == 1 else 8
    lathe(W, Fd, [(3.9, -0.1), (3.9, 0.5), (3.55, 0.55), (3.55, 3.2)], n, 'wall', cap=False)
    lathe(S, Fd, [(3.55, 3.2), (4.0, 3.35), (4.0, 3.6), (3.45, 3.75)], n, 'stone', cap=False)
    lathe(mb['roof'], Fd, [(3.4, 3.75), (3.3, 4.6), (2.9, 5.45), (2.2, 6.15), (1.3, 6.6), (0.75, 6.75)], n, 'verdigris', cap=False)
    lathe(S, Fd, [(0.75, 6.75), (0.8, 7.0), (0.6, 7.05), (0.6, 7.9), (0.8, 8.0)], max(8, n // 2), 'stone', cap=False)
    lathe(mb['roof'], Fd, [(0.8, 8.0), (0.45, 8.4), (0.1, 8.65), (0.05, 9.4), (0.0, 9.45)], max(8, n // 2), 'verdigris')
    if LEVEL < 2:
        for i in range(8):
            a = math.pi * 2 * (i + 0.5) / 8
            Fw = Frame((15.0 + 3.56 * math.cos(a), 8.5 + 3.56 * math.sin(a), ZR), (-math.sin(a), math.cos(a), 0), (math.cos(a), math.sin(a), 0))
            o = op(0.0, 1.0, 1.1, 2.3, 'round')
            mb['glass'].add([Fw(u, 0.03, z) for u, z in outline(o)], [tuple(range(len(outline(o))))], 'glass')
            surround(mb, Fw, o, w=0.14)
            box(S, Fw, 1.02, 1.32, -0.15, 0.14, 0.55, 3.2, 'stone')
        for i in range(12):
            a = math.pi * 2 * i / 12
            P.tube(S, [(15.0 + r * math.cos(a), 8.5 + r * math.sin(a), ZR + z) for r, z in ((3.42, 3.75), (3.32, 4.6), (2.92, 5.45), (2.22, 6.15), (1.32, 6.6), (0.77, 6.75))], 0.06, 'stone', 4, caps=False)
    for o in (hi[0], hi[4]):
        flower_box(mb, Fc, o['u0'], o['u1'], Z1 + 0.35, rnd)
    lantern(mb, Fc, 7.2, 2.9)
    lantern(mb, Fc, 10.8, 2.9)
    plate(mb, Fc, 10.85, 2.0)


# ================================================================== 7. the colonial palace
def palazzo(mb, rnd):
    m = META['house_palazzo']
    LA, LB = m['LA'], m['LB']
    Z1, ZR, ZT = 5.0, 9.6, 12.8
    S, W, O = mb['stone'], mb['walls'], mb['orn']
    fc = faces(0, LA, 0, LB)
    F = fc['front'][0]
    px0, px1, d = m['porch']
    bays = [(px0 + 3.4 * i, px0 + 3.4 * (i + 1)) for i in range(5)]
    # the wall behind the two loggias: doors onto them
    for z0, z1, zd in ((0.0, Z1, 3.0), (Z1, ZR, Z1 + 2.9)):
        ops = [op((a + b) / 2 - px0, 1.5, z0 + 0.02, zd, 'round', depth=0.35) for a, b in bays]
        Fi = Frame((px0, 0, 0), (1, 0, 0), (0, -1, 0))
        wall(mb, Fi, px1 - px0, z0, z1, ops, mat='wall')
        for i, o in enumerate(ops):
            surround(mb, Fi, o, w=0.18, sill=False)
            if i == 2 and z0 == 0.0:
                porton(mb, Fi, o, rnd)
            else:
                french(mb, Fi, o, rnd)
    # the two arcades: an outer and an inner face with the arches' reveals between
    Fo = Frame((0, -d, 0), (1, 0, 0), (0, -1, 0))
    Fin = Frame((LA, -d + 0.55, 0), (-1, 0, 0), (0, 1, 0))
    for z0, z1, sill, spring in ((0.0, Z1, 0.0, 3.0), (Z1, ZR, Z1 + 0.02, Z1 + 2.75)):
        for a, b in bays:
            o = op((a + b) / 2, 2.75, sill, spring, 'round')
            P.wall_cell(W, Fo, a, b, z0, z1, o, 'wall', depth=0.55, room=False)
            P.wall_cell(W, Fin, LA - b, LA - a, z0, z1, op(LA - (a + b) / 2, 2.75, sill, spring, 'round'), 'wall', depth=0.002, room=False)
            if LEVEL < 2:
                ol = outline(o)
                ring(S, Fo, offset_outline(ol, 0.22), ol, 0.0, 0.07, 'stone', outer_wall=True, back=False)
                box(S, Fo, (a + b) / 2 - 0.16, (a + b) / 2 + 0.16, 0.0, 0.16, spring + 1.3, spring + 1.75, 'stone')     # the keystone
                if z0:
                    P.baluster_run(S, [(a + 0.34, -d + 0.27), (b - 0.34, -d + 0.27)], Z1 + 0.02, 0.98, 'stone', step=0.27, seg=7)
        if LEVEL < 2:
            for x in [a for a, _ in bays] + [px1]:
                column(mb, x, -d - 0.12, z0 + (0.02 if z0 else 0.0), z0 + 3.0 if z0 == 0.0 else z0 + 2.75, 0.2)
    porch_floor(mb, px0, px1, d)
    for z, mat in ((Z1, 'floor'), (Z1 - 0.25, 'soffit'), (ZR, 'roof'), (ZR - 0.25, 'soffit')):
        mb['roof'].add([(px0, -d + 0.02, z), (px1, -d + 0.02, z), (px1, 0.0, z), (px0, 0.0, z)], [(0, 1, 2, 3)], mat)
    # the towers
    for x0, x1 in ((0.0, px0), (px1, LA)):
        w = x1 - x0
        tf = faces(x0, x1, -d - 0.25, 3.0)
        for key, (Fr, Ln) in tf.items():
            front = key == 'front'
            lo = [op(Ln / 2, 1.5, 0.9, 3.2, 'round')]
            up = [op(Ln / 2, 1.5, Z1 + 0.6, Z1 + 3.0, 'round')]
            top = [op(Ln / 2 + s, 1.0, ZR + 0.9, ZR + 2.2, 'round') for s in (-0.8, 0.8)]
            if key == 'back':
                quad(W, Fr, 0, Ln, ZR, ZT, 'wall')
                continue
            wall(mb, Fr, Ln, 0.0, Z1, lo, mat='rust')
            wall(mb, Fr, Ln, Z1, ZR, up)
            wall(mb, Fr, Ln, ZR, ZT, top)
            for o in lo:
                surround(mb, Fr, o, w=0.2)
                shutters(mb, Fr, o, rnd)
                if front:
                    reja(mb, Fr, o)
            for o in up:
                surround(mb, Fr, o, w=0.2)
                french(mb, Fr, o, rnd)
                if front and LEVEL < 2:
                    box(S, Fr, o['u0'] - 0.35, o['u1'] + 0.35, 0.0, 0.55, o['z0'] - 0.18, o['z0'], 'stone')
                    P.iron_railing(mb['iron'], [(x0 + o['u0'] - 0.28, -d - 0.75), (x0 + o['u1'] + 0.28, -d - 0.75)], o['z0'], 0.98, step=0.13)
            for o in top:
                surround(mb, Fr, o, w=0.12)
                if LEVEL < 2:
                    pane(mb, Fr, o['u0'], o['u1'], o['z0'], o['zs'] + 0.5, 'glass', -0.28)
            if LEVEL < 2:
                for u in (0.0, Ln - 0.36):
                    box(S, Fr, u, u + 0.36, 0.0, 0.09, 0.0, ZT - 0.3, 'stone')
        for Fr, Ln in tf.values():
            mb['base'].add([Fr(0, 0, -6.0), Fr(Ln, 0, -6.0), Fr(Ln, 0, 0.0), Fr(0, 0, 0.0)], [(0, 1, 2, 3)], 'base')
        if LEVEL < 2:
            cornice(S, x0, x1, -d - 0.25, 3.0, ZR - 0.3, CORNICE)
            cornice(S, x0, x1, -d - 0.25, 3.0, ZT - 0.31, CORNICE)
        hip_roof(mb, x0, x1, -d - 0.25, 3.0, ZT, 2.1, 0.45, rnd)
        if LEVEL < 2:
            lathe(S, Frame(((x0 + x1) / 2, (-d - 0.25 + 3.0) / 2, ZT + 2.05), (1, 0, 0), (0, -1, 0)), [(0.16, 0.0), (0.3, 0.3), (0.12, 0.55), (0.05, 1.3), (0.0, 1.35)], 8, 'stone')
    # the baroque gable over the middle bays
    Fg = Frame((0, -d, 0), (1, 0, 0), (0, -1, 0))
    curve = [(9.2, ZR), (18.8, ZR), (18.8, ZR + 0.5), (17.6, ZR + 0.6), (16.9, ZR + 1.3), (16.6, ZR + 2.2), (15.6, ZR + 2.4), (15.1, ZR + 3.1), (14.0, ZR + 3.5),
             (12.9, ZR + 3.1), (12.4, ZR + 2.4), (11.4, ZR + 2.2), (11.1, ZR + 1.3), (10.4, ZR + 0.6), (9.2, ZR + 0.5)]
    prism(W, Fg, curve, -0.45, 0.0, 'wall')
    if LEVEL < 2:
        for a, b in zip(curve[1:], curve[2:] + curve[:1]):
            P.bar(S, Fg, a, b, 0.18, -0.5, 0.16, 'stone')
        orn.emit(O, Fg, orn.cartouche(2.2, 1.7, 0.02 if LEVEL == 0 else 0.04), 'orn', 14.0, ZR + 0.8, w0=0.0, depth=1.2)
        for x, z in ((9.3, ZR + 0.55), (18.7, ZR + 0.55), (14.0, ZR + 3.6)):
            lathe(S, Frame((x, -d + 0.2, z), (1, 0, 0), (0, -1, 0)), P.URN, 10, 'stone', scale=1.1)
        for a, b in ((px0, 9.2), (18.8, px1)):
            P.baluster_run(S, [(a, -d + 0.15), (b, -d + 0.15)], ZR, 0.95, 'stone', step=0.27, seg=7)
        for z, prof in ((Z1 - 0.2, BAND), (ZR - 0.3, CORNICE)):
            sweep(S, [(px1, -d), (px0, -d)], prof, 'stone', z0=z, closed=False)
    # sides and back
    for key in ('left', 'right', 'back'):
        Fr, Ln = fc[key]
        cus = (5.6, 9.4, 13.2) if key == 'left' else (2.8, 6.6, 10.4) if key == 'right' else (2.8, 8.4, 14.0, 19.6, 25.2)
        lo = [op(u, 1.4, 0.95, 3.2, 'seg', 0.24) for u in cus]
        up = [op(u, 1.4, Z1 + 0.6, Z1 + 3.0, 'round') for u in cus]
        if key == 'back':
            lo[2] = op(14.0, 1.6, 0.02, 3.0)
        wall(mb, Fr, Ln, 0.0, Z1, lo, mat='rust')
        wall(mb, Fr, Ln, Z1, ZR, up)
        for o in lo + up:
            if o['z0'] < 0.5:
                flush_door(mb, Fr, o, rnd, light=False)
                continue
            surround(mb, Fr, o, w=0.15)
            shutters(mb, Fr, o, rnd)
    base(mb, 0, LA, 0, LB)
    if LEVEL < 2:
        cornice(S, 0, LA, 0, LB, ZR - 0.3, CORNICE)
    hip_roof(mb, 0, LA, 0, LB, ZR, 3.0, 0.5, rnd)
    for a, b in bays[::2]:
        lantern(mb, Frame((0, -d, 0), (1, 0, 0), (0, -1, 0)), a + 0.02, 3.3)
    for x in (7.0, 21.0):
        potted(mb, x, -0.6, rnd, kind='areca')
    bougainvillea(mb, [(27.9, -d - 0.35, -1.3), (27.7, -d - 0.32, 2.0), (27.85, -d - 0.34, 4.6), (26.4, -d - 0.4, 5.3), (24.6, -d - 0.4, 5.25), (23.0, -d - 0.38, 5.0)],
                  rnd, 0.5)


# ================================================================== 1. the colonial house
def colonial(mb, rnd):
    m = META['house_colonial']
    LA, LB, H = m['LA'], m['LB'], 5.3
    S = mb['stone']
    fc = faces(0, LA, 0, LB)
    F, L = fc['front']
    wins = [op(u, 1.35, 0.55, 3.2, 'seg', 0.24) for u in (2.1, 5.3, 11.7, 14.9)]
    door = op(8.5, 2.0, 0.02, 2.95, 'round', depth=0.4)
    wall(mb, F, L, 0.0, H, wins + [door])
    for o in wins:
        surround(mb, F, o, sill=False)
        shutters(mb, F, o, rnd)
        reja(mb, F, o)
    surround(mb, F, door, w=0.24, proj=0.1)
    porton(mb, F, door, rnd)
    plate(mb, F, 9.9, 2.1)
    meter(mb, F, 7.1)
    for key in ('left', 'right', 'back'):
        Fr, Ln = fc[key]
        cus = (2.4, 6.0, 9.6) if key != 'back' else (2.4, 6.0, 11.0, 14.6)
        ops = [op(u, 1.2, 0.95, 3.1, 'seg', 0.2) for u in cus]
        bd = op(8.5, 1.2, 0.02, 2.55, 'flat') if key == 'back' else None
        wall(mb, Fr, Ln, 0.0, H, ops + ([bd] if bd else []))
        for o in ops:
            surround(mb, Fr, o)
            shutters(mb, Fr, o, rnd)
        if bd:
            surround(mb, Fr, bd)
            flush_door(mb, Fr, bd, rnd, light=False)
    downpipe(mb, fc['left'][0], 0.6, H - 0.4)
    if LEVEL < 2:
        for Fr, Ln in fc.values():      # corner pilasters
            for u in (0.0, Ln - 0.34):
                box(S, Fr, u, u + 0.34, 0.0, 0.06, 0.0, H - 0.3, 'stone')
        cornice(S, 0, LA, 0, LB, H - 0.31, CORNICE)
    base(mb, 0, LA, 0, LB)
    hip_roof(mb, 0, LA, 0, LB, H, 2.5, 0.5, rnd)
    aerial(mb, 12.6, 8.4, H + 1.0, 3.0)
    # the portal: six columns, a beam, a lean-to of tiles
    x0, x1, d = m['porch']
    porch_floor(mb, x0, x1, d)
    for x in (0.45, 3.7, 6.95, 10.05, 13.3, 16.55):
        column(mb, x, -d + 0.27, 0.0, 3.72, 0.15)
    box(S, F, x0, x1, d - 0.42, d - 0.14, 3.72, 3.98, 'beam_s')
    for u in (x0, x1 - 0.22):
        box(S, F, u, u + 0.22, 0.0, d - 0.42, 3.76, 3.98, 'beam_s')
    tile_plane(mb, (x0 - 0.2, -d - 0.22, 3.98), (x1 + 0.2, -d - 0.22, 3.98), (x0 - 0.2, 0.0, 4.72), (x1 + 0.2, 0.0, 4.72), rnd)
    R = mb['roof']
    R.add([(x0 - 0.2, -d - 0.22, 3.96), (x1 + 0.2, -d - 0.22, 3.96), (x1 + 0.2, 0.0, 4.68), (x0 - 0.2, 0.0, 4.68)], [(0, 1, 2, 3)], 'soffit')
    for x in (x0 - 0.2, x1 + 0.2):
        R.add([(x, -d - 0.22, 3.96), (x, 0.0, 4.68), (x, 0.0, 3.96)], [(0, 1, 2)], 'beam')
    if LEVEL == 0:
        for i in range(19):
            u = x0 + (x1 - x0) * i / 18
            P.bar(R, Frame((u, 0, 0), (0, -1, 0), (1, 0, 0)), (0.0, 4.62), (d + 0.15, 3.92), 0.09, -0.04, 0.04, 'beam')
    if LEVEL < 2:       # iron railings between the columns, but not at the door
        for a, b in ((0.6, 3.55), (3.85, 6.8), (10.2, 13.15), (13.45, 16.4)):
            P.iron_railing(mb['iron'], [(a, -d + 0.27), (b, -d + 0.27)], 0.02, 0.92, step=0.14)
    washing(mb, fc['left'][0], 1.0, 6.5, 0.9, 2.6, rnd)
    rocker(mb, 3.2, -0.95, 0.35, rnd)
    rocker(mb, 4.6, -1.0, -0.3, rnd)
    for x in (0.75, 7.25, 9.75, 16.2):
        potted(mb, x, -0.35 if 1.5 < x < 15 else -d + 0.65, rnd)
    potted(mb, 12.9, -0.55, rnd, kind='areca')
    bougainvillea(mb, [(16.95, -d + 0.2, -1.6), (16.6, -d + 0.05, 1.2), (16.55, -d + 0.02, 3.6), (15.6, -d - 0.2, 4.15), (13.8, -d - 0.22, 4.2),
                       (12.3, -d - 0.2, 4.1)], rnd, 0.33)
    wires(mb, m, 0.5, -0.02, H - 0.45, -1, rnd)
    lantern(mb, F, 6.9, 2.45)
    lantern(mb, F, 10.1, 2.45)
    bicycle(mb, -0.75, 2.6, -(m['rise'] + 0.1), math.pi / 2)
    if LEVEL == 0:                      # the gutter along the eaves
        P.tube(mb['iron'], [(-0.55, -0.56, H - 0.1), (LA + 0.55, -0.56, H - 0.1)], 0.06, 'zinc_old', 6)
    steps(mb, m)
    garden(mb, m, rnd)


# ================================================================== 2. the Art Deco house
def deco(mb, rnd):
    m = META['house_deco']
    LA, LB = m['LA'], m['LB']
    Z1, ZR, ZP = 3.8, 7.4, 8.4
    S, W = mb['stone'], mb['walls']
    fc = faces(0, LA, 0, LB)
    F, L = fc['front']
    bx0, bx1, bulge = 10.6, 16.9, 1.6
    door = op(7.8, 1.55, 0.02, 2.85, 'flat', depth=0.4)
    g = [op(u, 1.75, 0.95, 2.85) for u in (2.0, 4.7)]
    u1 = [op(u, 1.75, Z1 + 0.85, Z1 + 2.75) for u in (2.0, 4.7)]
    wall(mb, F, bx0, 0.0, Z1, g + [door])
    wall(mb, F, bx0, Z1, ZP, u1)
    quad(W, F, bx1, L, 0.0, ZP, 'wall')
    for o in g + u1:
        casement(mb, F, o, rnd)
        surround(mb, F, o, w=0.09, proj=0.04)
    flush_door(mb, F, door, rnd)
    for k in range(3 if LEVEL < 2 else 0):    # the stepped door frame
        d = 0.14 * (k + 1)
        for a, b in ((door['u0'] - d, door['u0'] - d + 0.11), (door['u1'] + d - 0.11, door['u1'] + d)):
            box(S, F, a, b, 0.0, 0.14 - 0.04 * k, 0.0, door['zs'] + d, 'accent')
        box(S, F, door['u0'] - d, door['u1'] + d, 0.0, 0.14 - 0.04 * k, door['zs'] + d - 0.11, door['zs'] + d, 'accent')
    box(S, F, 6.3, 9.3, 0.0, 1.0, 3.38, 3.54, 'stone')                      # the canopy
    box(S, F, 6.4, 9.2, 0.0, 0.92, 3.54, 3.62, 'accent')
    for u in (7.14, 7.74, 8.34):                                            # the fins
        box(S, F, u, u + 0.14, 0.0, 0.3, 3.62, 9.15 + (0.3 if u == 7.74 else 0.0), 'stone')
    for u in (6.55, 8.95):
        box(S, F, u, u + 0.1, 0.0, 0.08, 3.62, 8.5, 'accent')
    for z in (2.98, Z1 + 2.88):                                             # the eyebrows over the window pairs
        box(S, F, 0.85, 5.85, 0.0, 0.5, z, z + 0.13, 'stone')
    box(S, F, 6.35, 9.25, -0.24, 0.02, ZP, 9.0, 'wall')                     # the stepped centre
    box(S, F, 6.9, 8.7, -0.24, 0.04, 9.0, 9.35, 'wall')
    box(S, F, 6.3, 9.3, -0.28, 0.06, 8.92, 9.0, 'stone')
    box(S, F, 6.85, 8.75, -0.28, 0.08, 9.35, 9.43, 'stone')
    # the rounded bay
    n = {0: 14, 1: 8, 2: 4}[LEVEL]
    cx, rx = (bx0 + bx1) / 2, (bx1 - bx0) / 2
    arc = [(cx - rx * math.cos(math.pi * i / n), -bulge * math.sin(math.pi * i / n)) for i in range(n + 1)]
    for i, (a, b) in enumerate(zip(arc[:-1], arc[1:])):
        dx, dy = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(dx, dy)
        Fb = Frame((a[0], a[1], 0), (dx / ln, dy / ln, 0), (dy / ln, -dx / ln, 0))
        solid = i == 0 or i == n - 1
        for z0, z1 in ((0.0, Z1), (Z1, ZR)):
            wa, wb = z0 + 0.95, z0 + 2.85
            if solid:
                quad(W, Fb, 0, ln, z0, z1, 'wall')
                continue
            quad(W, Fb, 0, ln, z0, wa, 'wall')
            quad(W, Fb, 0, ln, wb, z1, 'wall')
            quad(W, Fb, 0, ln, wa, wb, 'reveal', -0.16) if False else None
            lit = LEVEL == 0 and i % 4 == 2
            if lit:
                room(mb, Fb, dict(u0=0.0, u1=ln, z0=wa, zs=wb, kind='flat'), 0.2)
            pane(mb, Fb, 0, ln, wa, wb, 'curtain' if lit else 'glass', -0.1)
            if LEVEL < 2:
                box(mb['wood'], Fb, -0.025, 0.025, -0.1, -0.04, wa, wb, 'frame')
                box(mb['wood'], Fb, 0, ln, -0.1, -0.06, wa + 1.32, wa + 1.36, 'frame')
                box(S, Fb, 0, ln, -0.12, 0.08, wa - 0.08, wa, 'stone')
                box(S, Fb, 0, ln, -0.12, 0.0, wb, wb + 0.05, 'stone')
        quad(W, Fb, 0, ln, ZR, ZP, 'wall')
    if LEVEL < 2:
        for z in (2.98, Z1 + 2.88):
            sweep(S, arc, [(0.0, 0.0), (0.45, 0.0), (0.45, 0.13), (0.0, 0.13)], 'stone', z0=z)
        for z in (7.62, 7.86, 8.1):                                         # speed lines round the bay's parapet
            sweep(S, arc, [(0.0, 0.0), (0.045, 0.0), (0.045, 0.08), (0.0, 0.08)], 'accent', z0=z)
            box(S, F, 0.0, 6.2, 0.0, 0.045, z, z + 0.08, 'accent')
        sweep(S, arc, [(-0.26, 0.0), (0.08, 0.0), (0.08, 0.09), (-0.26, 0.09)], 'stone', z0=ZP)
        sweep(S, arc, [(0.0, 0.0), (0.09, 0.0), (0.09, 0.14), (0.0, 0.14)], 'accent', z0=-0.02)
    W.add([(x, y, Z1 * 0) for x, y in arc], [tuple(range(len(arc)))], 'floor')
    for i in range(len(arc) - 1):     # the bay's foundation
        (ax, ay), (bx, by) = arc[i], arc[i + 1]
        mb['base'].add([(ax, ay, -6.0), (bx, by, -6.0), (bx, by, 0.0), (ax, ay, 0.0)], [(0, 1, 2, 3)], 'base')
    mb['roof'].add([(x, y, ZR + 0.02) for x, y in arc], [tuple(range(len(arc)))], 'roof')
    # sides and back
    for key in ('left', 'right', 'back'):
        Fr, Ln = fc[key]
        cus = (2.8, 8.4) if key != 'back' else (3.0, 8.5, 14.0)
        lo = [op(u, 1.5, 1.0, 2.8) for u in cus]
        hi = [op(u, 1.5, Z1 + 0.9, Z1 + 2.7) for u in cus]
        if key == 'back':
            lo[1] = op(8.5, 1.1, 0.02, 2.5)
        wall(mb, Fr, Ln, 0.0, Z1, lo)
        wall(mb, Fr, Ln, Z1, ZP, hi)
        for j, o in enumerate(lo + hi):
            if o['z0'] < 0.5:
                flush_door(mb, Fr, o, rnd, light=False)
                continue
            casement(mb, Fr, o, rnd, cols=2)
            surround(mb, Fr, o, w=0.09, proj=0.04)
            if LEVEL < 2:
                box(S, Fr, o['u0'] - 0.25, o['u1'] + 0.25, 0.0, 0.34, o['zs'] + 0.12, o['zs'] + 0.2, 'stone')
    if LEVEL < 2:
        for key in ('left', 'right', 'back'):
            Fr, Ln = fc[key]
            box(S, Fr, -0.06, Ln + 0.06, -0.26, 0.08, ZP, ZP + 0.09, 'stone')
            box(S, Fr, 0.0, Ln, 0.0, 0.045, 7.62, 7.7, 'accent')
        box(S, F, -0.06, 6.3, -0.26, 0.08, ZP, ZP + 0.09, 'stone')
        box(S, F, 9.3, bx0, -0.26, 0.08, ZP, ZP + 0.09, 'stone')
    # the roof terrace, the inside face of the parapet
    mb['roof'].add([(0, 0, ZR), (LA, 0, ZR), (LA, LB, ZR), (0, LB, ZR)], [(0, 1, 2, 3)], 'roof')
    for Fr, Ln in fc.values():
        quad(W, Fr, 0.24, Ln - 0.24, ZR, ZP, 'wall', -0.24)
    tank(mb, 3.2, 8.8, ZR)
    aerial(mb, 13.0, 9.0, ZR, 3.4)
    downpipe(mb, fc['right'][0], 11.4, ZR - 0.3)
    meter(mb, fc['left'][0], 10.9)
    plate(mb, F, 9.85, 2.1)
    base(mb, 0, LA, 0, LB)
    x0, x1, d = m['porch']
    porch_floor(mb, x0, x1, d)
    if LEVEL < 2:
        for u in (6.25, 9.05):
            box(S, F, u, u + 0.3, d - 0.3, d, 0.0, 0.55, 'stone')
            lathe(S, F.sub(u + 0.15, d - 0.15, 0.55), P.URN, 10, 'accent', scale=0.55)
    for x, y in ((6.55, -0.9), (9.05, -0.9)):
        potted(mb, x, y + 0.25, rnd, kind='areca')
    bougainvillea(mb, [(0.25, -0.12, -1.4), (0.3, -0.1, 1.4), (0.2, -0.1, 3.5), (0.9, -0.55, 3.25), (2.6, -0.58, 3.2)], rnd, 0.32)
    wires(mb, m, 0.4, -0.02, ZR - 0.3, -1, rnd)
    for o in g:
        awning(mb, F, o['u0'] - 0.18, o['u1'] + 0.18, o['zs'] + 0.1, 0.42, 0.62, 'cloth_g')
    for o in u1:
        flower_box(mb, F, o['u0'] - 0.05, o['u1'] + 0.05, o['z0'] - 0.1, rnd)
    lantern(mb, F, 6.55, 2.35)
    lantern(mb, F, 9.1, 2.35)
    steps(mb, m)
    garden(mb, m, rnd)


# ================================================================== 3. the modern house
def modern(mb, rnd):
    m = META['house_modern']
    LA, LB = m['LA'], m['LB']
    Z1, ZR, over = 3.2, 6.35, m['porch'][2]
    S, W = mb['stone'], mb['walls']
    fc = faces(0, LA, 0, LB)
    F, L = fc['front']
    up = faces(0, LA, -over, LB)
    Fu = up['front'][0]
    # ground floor: a wide window, the door, the stone wall
    big = op(4.3, 6.4, 0.55, 2.75, depth=0.25)
    door = op(9.8, 1.25, 0.02, 2.65, depth=0.3)
    wall(mb, F, 11.0, 0.0, Z1, [big, door])
    quad(W, F, 11.0, L, 0.0, Z1, 'mortar')
    jalousie(mb, F, big, rnd, bays=6)
    surround(mb, F, big, w=0.07, proj=0.05)
    flush_door(mb, F, door, rnd)
    if LEVEL < 2:                                    # the coursed stone
        z = 0.02
        while z < Z1 - 0.2:
            h = rnd.uniform(0.2, 0.34)
            h = min(h, Z1 - 0.12 - z)
            u = 11.0
            while u < L - 0.05:
                w = rnd.uniform(0.35, 0.9)
                w = min(w, L - u)
                pr = rnd.uniform(0.04, 0.11)
                P.rblock(S, F, u + 0.012, u + w - 0.012, z + 0.012, z + h - 0.012, pr, 0.03, rnd.choice(['rock_a', 'rock_b', 'rock_c', 'rock_a']))
                u += w
            z += h
    # upper floor, out over the porch: the ribbon of jalousies and the screen
    ribbon = op(5.55, 10.1, Z1 + 0.95, Z1 + 2.55, depth=0.22)
    wall(mb, Fu, 11.0, Z1, ZR, [ribbon])
    jalousie(mb, Fu, ribbon, rnd, bays=9)
    if LEVEL < 2:
        box(S, Fu, 0.35, 10.75, 0.0, 0.32, Z1 + 0.82, Z1 + 0.95, 'stone')
        box(S, Fu, 0.35, 10.75, 0.0, 0.32, Z1 + 2.55, Z1 + 2.66, 'stone')
        for k in range(9):
            u = 0.45 + 10.2 * k / 8
            box(S, Fu, u - 0.04, u + 0.04, 0.0, 0.3, Z1 + 0.95, Z1 + 2.55, 'accent')
    # the breeze-block screen before a shaded loggia
    su0, su1, sz0, sz1 = 11.35, 16.65, Z1 + 0.22, ZR - 0.22
    quad(W, Fu, 11.0, su0, Z1, ZR, 'wall')
    quad(W, Fu, su1, L, Z1, ZR, 'wall')
    quad(W, Fu, su0, su1, Z1, sz0, 'wall')
    quad(W, Fu, su0, su1, sz1, ZR, 'wall')
    quad(mb['glass'], Fu, su0, su1, sz0, sz1, 'void', -0.35 if LEVEL < 2 else -0.02)
    if LEVEL < 2:
        nu, nz = (14, 7) if LEVEL == 0 else (7, 4)
        du, dz = (su1 - su0) / nu, (sz1 - sz0) / nz
        for i in range(nu):
            for j in range(nz):
                a, c = su0 + i * du, sz0 + j * dz
                sq = [(a, c), (a + du / 2, c), (a + du, c), (a + du, c + dz / 2), (a + du, c + dz), (a + du / 2, c + dz), (a, c + dz), (a, c + dz / 2)]
                k = 0.045
                hole = [(a + k * 2.2, c + k * 2.2), (a + du / 2, c + k), (a + du - k * 2.2, c + k * 2.2), (a + du - k, c + dz / 2),
                        (a + du - k * 2.2, c + dz - k * 2.2), (a + du / 2, c + dz - k), (a + k * 2.2, c + dz - k * 2.2), (a + k, c + dz / 2)]
                ring(S, Fu, sq, hole, -0.12, 0.03, 'block', outer_wall=False, back=False)
        for Fr_u in (su0 - 0.1, su1):
            box(S, Fu, Fr_u, Fr_u + 0.1, 0.0, 0.14, sz0 - 0.1, sz1 + 0.1, 'stone')
        box(S, Fu, su0, su1, 0.0, 0.14, sz0 - 0.1, sz0, 'stone')
        box(S, Fu, su0, su1, 0.0, 0.14, sz1, sz1 + 0.1, 'stone')
    # sides and back
    for key in ('left', 'right', 'back'):
        Fr, Ln = fc[key]
        cus = (3.0, 8.4) if key != 'back' else (3.0, 8.5, 14.0)
        lo = [op(u, 2.0, 1.0, 2.55, depth=0.22) for u in cus]
        hi = [op(u, 2.0, Z1 + 1.0, Z1 + 2.55, depth=0.22) for u in cus]
        if key == 'back':
            lo[1] = op(8.5, 1.1, 0.02, 2.45)
        wall(mb, Fr, Ln, 0.0, Z1, lo)
        wall(mb, Fr, Ln, Z1, ZR, hi)
        for o in lo + hi:
            if o['z0'] < 0.5:
                flush_door(mb, Fr, o, rnd, light=False)
                continue
            jalousie(mb, Fr, o, rnd, bays=2)
            if LEVEL < 2:
                box(S, Fr, o['u0'] - 0.12, o['u1'] + 0.12, 0.0, 0.4, o['zs'] + 0.04, o['zs'] + 0.12, 'stone')
                box(S, Fr, o['u0'] - 0.06, o['u1'] + 0.06, 0.0, 0.12, o['z0'] - 0.08, o['z0'], 'stone')
    # the overhang: its two cheeks, its underside, the floor slab's edge
    for x in (0.0, LA):
        W.add([(x, -over, Z1), (x, 0.0, Z1), (x, 0.0, ZR), (x, -over, ZR)], [(0, 1, 2, 3)], 'wall')
    W.add([(0, -over, Z1), (LA, -over, Z1), (LA, 0, Z1), (0, 0, Z1)], [(0, 1, 2, 3)], 'reveal')
    box(S, Fu, -0.1, LA + 0.1, -0.06, 0.1, Z1 - 0.1, Z1 + 0.12, 'stone')
    for x in (0.25, 5.6, 8.6, 11.2, 16.75):
        P.tube(mb['iron'], [(x, -over + 0.16, 0.0), (x, -over + 0.16, Z1)], 0.065, 'steel', 10 if LEVEL == 0 else 5)
    # the flat roof, proud of the walls all round
    for z0, z1, o, mat in ((ZR, ZR + 0.22, 0.75, 'stone'), (ZR + 0.22, ZR + 0.3, 0.68, 'accent')):
        box(mb['roof'], Fu, -o, LA + o, -(LB + over) - o, o, z0, z1, mat)
    mb['roof'].add([(-0.6, -over - 0.6, ZR + 0.31), (LA + 0.6, -over - 0.6, ZR + 0.31), (LA + 0.6, LB + 0.6, ZR + 0.31), (-0.6, LB + 0.6, ZR + 0.31)],
                   [(0, 1, 2, 3)], 'roof')
    tank(mb, 13.6, 8.6, ZR + 0.3)
    aerial(mb, 3.0, 8.0, ZR + 0.3, 2.9)
    meter(mb, fc['right'][0], 0.9)
    plate(mb, F, 8.75, 1.85)
    base(mb, 0, LA, 0, LB)
    porch_floor(mb, 0.0, LA, over)
    if LEVEL < 2:     # a low planter and a railing along the porch's edge, open at the steps
        for a, b in ((0.3, 8.0), (11.6, 16.7)):
            P.iron_railing(mb['iron'], [(a, -over + 0.14), (b, -over + 0.14)], 0.02, 0.9, step=0.24) if LEVEL == 0 else None
    rocker(mb, 2.3, -0.75, 0.5, rnd)
    rocker(mb, 3.7, -0.7, -0.15, rnd)
    for x in (0.55, 8.65, 11.45, 15.9):
        potted(mb, x, -0.45, rnd)
    potted(mb, 13.0, -0.4, rnd, kind='areca')
    wires(mb, m, 16.6, -over - 0.02, ZR - 0.3, 1, rnd)
    awning(mb, F, big['u0'] - 0.1, big['u1'] + 0.1, big['zs'] + 0.3, 0.5, 0.9, 'cloth_y')
    flower_box(mb, F, big['u0'] + 0.2, big['u1'] - 0.2, big['z0'] - 0.02, rnd)
    lantern(mb, F, 8.9, 2.3)
    bicycle(mb, -0.75, 4.0, -(m['rise'] + 0.1), math.pi / 2)
    steps(mb, m)
    garden(mb, m, rnd)


# ================================================================== 4. the mansion
def mansion(mb, rnd):
    m = META['house_mansion']
    LA, LB = m['LA'], m['LB']
    Z1, ZR, ZP = 4.6, 9.0, 10.05
    S, W, O = mb['stone'], mb['walls'], mb['orn']
    fc = faces(0, LA, 0, LB)
    F, L = fc['front']
    wing = (2.1, 5.3, 20.7, 23.9)
    g = [op(u, 1.45, 0.85, 3.1, 'seg', 0.26) for u in wing]
    door = op(13.0, 2.2, 0.02, 3.0, 'round', depth=0.45)
    side = [op(u, 1.35, 0.4, 2.9, 'round') for u in (9.85, 16.15)]
    wall(mb, F, L, 0.0, Z1, g + side + [door], mat='rust', depth=0.36)
    for i, o in enumerate(g):
        surround(mb, F, o, w=0.14)
        if i == 2:
            boards(mb, F, o, rnd)
            if LEVEL < 2:
                pane(mb, F, o['u0'], o['u1'], o['z0'], o['zs'], 'glass', -0.25)
        else:
            shutters(mb, F, o, rnd)
            reja(mb, F, o)
    for o in side:
        surround(mb, F, o, w=0.14)
        shutters(mb, F, o, rnd)
    surround(mb, F, door, w=0.26, proj=0.12)
    porton(mb, F, door, rnd)
    hi = [op(u, 1.4, Z1 + 0.12, Z1 + 3.0, 'flat') for u in (2.1, 5.3, 9.85, 13.0, 16.15, 20.7, 23.9)]
    wall(mb, F, L, Z1, ZR, hi, depth=0.36)
    for o in hi:
        french(mb, F, o, rnd)
        surround(mb, F, o, w=0.16, sill=False)
    if LEVEL < 2:
        for o in (hi[0], hi[1], hi[5], hi[6]):
            cu = (o['u0'] + o['u1']) / 2
            hu, zc = 1.05, o['zs'] + 0.3
            box(S, F, cu - hu, cu + hu, 0.0, 0.2, zc, zc + 0.12, 'stone')
            prism(S, F, [(cu - hu + 0.08, zc + 0.12), (cu + hu - 0.08, zc + 0.12), (cu, zc + 0.56)], 0.0, 0.08, 'stone')
            for a, b in (((cu - hu, zc + 0.12), (cu, zc + 0.6)), ((cu, zc + 0.6), (cu + hu, zc + 0.12))):
                P.bar(S, F, a, b, 0.09, 0.0, 0.2, 'stone')
            orn.emit(O, F, orn.rosette(0.11), 'orn', cu, zc + 0.28, w0=0.08, depth=0.8)
            P.iron_railing(mb['iron'], [(o['u0'] - 0.2, -0.3), (o['u1'] + 0.2, -0.3)], Z1 + 0.1, 0.95, step=0.13)
            box(S, F, o['u0'] - 0.28, o['u1'] + 0.28, 0.0, 0.36, Z1 - 0.06, Z1 + 0.1, 'stone')
            for u in (o['u0'] - 0.1, o['u1'] - 0.02):
                P.console(S, None, (u + 0.06, 0.0), (1, 0), (0, -1), Z1 - 0.06, width=0.14, depth=0.3, height=0.34, mat='stone')
    # sides and back
    for key in ('left', 'right', 'back'):
        Fr, Ln = fc[key]
        cus = (2.4, 6.0, 9.6, 13.1) if key != 'back' else (2.6, 7.6, 13.0, 18.4, 23.4)
        lo = [op(u, 1.3, 0.95, 3.0, 'seg', 0.22) for u in cus]
        up = [op(u, 1.3, Z1 + 0.95, Z1 + 3.0, 'flat') for u in cus]
        if key == 'back':
            lo[2] = op(13.0, 1.4, 0.02, 2.8)
        wall(mb, Fr, Ln, 0.0, Z1, lo, mat='rust')
        wall(mb, Fr, Ln, Z1, ZR, up)
        for o in lo + up:
            if o['z0'] < 0.5:
                flush_door(mb, Fr, o, rnd, light=False)
                continue
            surround(mb, Fr, o, w=0.13)
            shutters(mb, Fr, o, rnd)
    # pilasters, string course, cornice, the parapet with its balusters
    if LEVEL < 2:
        for u in (0.0, 7.3, 18.2, L - 0.5):
            box(S, F, u, u + 0.5, 0.0, 0.1, Z1 + 0.17, ZR - 0.75, 'stone')
            box(S, F, u - 0.05, u + 0.55, 0.0, 0.15, ZR - 0.75, ZR - 0.55, 'stone')
            orn.emit(O, F, orn.capital(0.5, 0.42, 0.012), 'orn', u + 0.25, ZR - 1.18, w0=0.1, depth=0.9) if LEVEL == 0 else None
        cornice(S, 0, LA, 0, LB, Z1 - 0.1, BAND)
        cornice(S, 0, LA, 0, LB, ZR - 0.4, CORNICE)
        if LEVEL == 0:
            for Fr, Ln in fc.values():
                n = int(Ln / 0.4)
                for i in range(n):
                    u = (i + 0.5) * Ln / n
                    box(S, Fr, u - 0.06, u + 0.06, 0.0, 0.2, ZR - 0.36, ZR - 0.26, 'stone')
        for a, b in (((0.14, 0.14), (8.2, 0.14)), ((17.8, 0.14), (LA - 0.14, 0.14)), ((LA - 0.14, 0.14), (LA - 0.14, LB - 0.14)),
                     ((LA - 0.14, LB - 0.14), (0.14, LB - 0.14)), ((0.14, LB - 0.14), (0.14, 0.14))):
            d = math.hypot(b[0] - a[0], b[1] - a[1])
            n = max(1, round(d / 3.2))
            P.baluster_run(S, [a, b], ZR - 0.09, 0.95, 'stone', posts=[d * k / n for k in range(1, n)], urns={0.0}, step=0.27, seg=7)
    else:
        for Fr, Ln in fc.values():
            quad(W, Fr, 0, Ln, ZR, ZP - 0.1, 'wall')
    mb['roof'].add([(0, 0, ZR - 0.08), (LA, 0, ZR - 0.08), (LA, LB, ZR - 0.08), (0, LB, ZR - 0.08)], [(0, 1, 2, 3)], 'roof')
    tank(mb, 4.0, 11.5, ZR - 0.08)
    tank(mb, 6.2, 11.5, ZR - 0.08)
    aerial(mb, 20.5, 10.0, ZR, 3.6)
    # the portico: columns below, a gallery over them, columns again, the pediment
    px0, px1, d = m['porch']
    porch_floor(mb, px0, px1, d, mat='floor')
    xs = (8.4, 11.35, 14.65, 17.6)
    for x in xs:
        column(mb, x, -d + 0.4, 0.0, 4.05, 0.26)
        column(mb, x, -d + 0.4, Z1 + 0.1, 8.15, 0.2)
    for z0, z1, o in ((4.05, 4.45, 0.0), (4.45, 4.62, 0.12), (8.15, 8.72, 0.0), (8.72, 8.9, 0.16)):
        box(S, F, px0 + 0.1 - o, px1 - 0.1 + o, d - 0.7, d - 0.1 + o, z0, z1, 'stone')
        for u in (px0 + 0.1, px1 - 0.6):
            box(S, F, u - o, u + 0.5 + o, 0.0, d - 0.7, z0, z1, 'stone')
    for z, mat in ((4.6, 'floor'), (4.3, 'soffit'), (8.86, 'roof'), (8.3, 'soffit')):
        mb['roof'].add([(px0 + 0.1, -d + 0.1, z), (px1 - 0.1, -d + 0.1, z), (px1 - 0.1, 0.0, z), (px0 + 0.1, 0.0, z)], [(0, 1, 2, 3)], mat)
    Fp = Frame((0, -d + 0.1, 0), (1, 0, 0), (0, -1, 0))
    prism(W, Fp, [(px0 + 0.1, 8.9), (px1 - 0.1, 8.9), (13.0, 11.1)], -0.45, 0.0, 'wall')
    for a, b in (((px0 - 0.1, 8.93), (13.0, 11.2)), ((13.0, 11.2), (px1 + 0.1, 8.93))):
        P.bar(S, Fp, a, b, 0.2, -0.5, 0.18, 'stone')
    orn.emit(O, Fp, orn.cartouche(1.6, 1.15, 0.016 if LEVEL == 0 else 0.03), 'orn', 13.0, 9.2, w0=0.0, depth=1.0) if LEVEL < 2 else None
    for x in (px0 + 0.1, px1 - 0.1):
        mb['roof'].add([(x, -d + 0.1, 8.9), (13.0, -d + 0.1, 11.15), (13.0, 0.0, 11.15), (x, 0.0, 8.9)], [(0, 1, 2, 3)], 'roof')
    if LEVEL < 2:
        for a, b in zip(xs[:-1], xs[1:]):
            P.baluster_run(S, [(a + 0.3, -d + 0.4), (b - 0.3, -d + 0.4)], Z1 + 0.1, 0.92, 'stone', step=0.27, seg=7)
        P.baluster_run(S, [(px0 + 0.4, 0.0), (px0 + 0.4, -d + 0.5)], Z1 + 0.1, 0.92, 'stone', step=0.27, seg=7)
        P.baluster_run(S, [(px1 - 0.4, -d + 0.5), (px1 - 0.4, 0.0)], Z1 + 0.1, 0.92, 'stone', step=0.27, seg=7)
    washing(mb, Frame((0, 0, 0), (1, 0, 0), (0, -1, 0)), 11.6, 17.3, 1.4, Z1 + 2.2, rnd)
    for u, k in ((0.9, 'left'), (14.6, 'right')):
        downpipe(mb, fc[k][0], u, ZR - 0.7)
    meter(mb, F, 7.6)
    plate(mb, F, 14.6, 2.2)
    base(mb, 0, LA, 0, LB)
    rocker(mb, 9.6, -1.5, 0.45, rnd)
    rocker(mb, 16.3, -1.4, -0.5, rnd)
    for x, y in ((8.95, -2.55), (17.05, -2.55), (11.4, -0.5), (14.6, -0.55)):
        potted(mb, x, y, rnd, kind='areca' if y < -1 else None)
    bougainvillea(mb, [(25.9, -0.15, -1.5), (25.6, -0.12, 1.6), (25.75, -0.14, 3.9), (24.6, -0.2, 4.55), (22.9, -0.2, 4.6), (21.5, -0.18, 4.5)],
                  rnd, 0.42)
    wires(mb, m, 0.6, -0.02, ZR - 0.75, -1, rnd)
    lantern(mb, F, 11.55, 2.6)
    lantern(mb, F, 14.45, 2.6)
    for o in (hi[2], hi[4]):
        flower_box(mb, F, o['u0'], o['u1'], Z1 + 0.35, rnd)
    steps(mb, m)
    garden(mb, m, rnd)


# ================================================================== 5. the beach house
def clapboards(mb, F, L, z0, z1, ops, rnd):
    """Overlapping boards from z0 to z1, stopping at the openings."""
    W = mb['walls']
    bh = 0.19 if LEVEL == 0 else 0.6
    n = max(1, round((z1 - z0) / bh))
    bh = (z1 - z0) / n
    for i in range(n):
        a, b = z0 + i * bh, z0 + (i + 1) * bh
        spans, cur = [], 0.0
        for o in sorted(ops, key=lambda o: o['u0']):
            if o['z0'] < b - 0.01 and top_of(o) > a + 0.01:
                spans.append((cur, o['u0']))
                cur = o['u1']
        spans.append((cur, L))
        for u0, u1 in spans:
            if u1 - u0 < 0.02:
                continue
            W.add([F(u0, 0.028, a), F(u1, 0.028, a), F(u1, 0.004, b), F(u0, 0.004, b)], [(0, 1, 2, 3)], 'wall')
            if LEVEL == 0:
                W.add([F(u0, 0.004, a), F(u1, 0.004, a), F(u1, 0.028, a), F(u0, 0.028, a)], [(0, 1, 2, 3)], 'shadow')


def beach(mb, rnd):
    m = META['house_beach']
    LA, LB, H = m['LA'], m['LB'], 3.35
    S, W, WD = mb['stone'], mb['walls'], mb['wood']
    fc = faces(0, LA, 0, LB)
    for key, (F, L) in fc.items():
        if key == 'front':
            wins = [op(u, 1.5, 0.85, 2.45) for u in (2.1, 9.4)]
            doors = [op(5.75, 1.15, 0.02, 2.45)]
        elif key == 'back':
            wins = [op(u, 1.2, 0.95, 2.4) for u in (2.3, 9.2)]
            doors = [op(5.75, 1.0, 0.02, 2.35)]
        else:
            wins = [op(u, 1.2, 0.95, 2.4) for u in (2.4, 6.4)]
            doors = []
        ops = wins + doors
        if LEVEL == 2:
            wall(mb, F, L, 0.0, H, ops)
        else:
            # the frame wall behind the boards: reveals and the dark room
            for o in ops:
                prism(W, F, outline(o), -0.3, 0.01, 'reveal', caps=False)
                room(mb, F, o, 0.3)
            clapboards(mb, F, L, 0.0, H, ops, rnd)
        for o in wins:
            surround(mb, F, o, w=0.12, proj=0.06, mat='accent')
            shutters(mb, F, o, rnd)
        for o in doors:
            surround(mb, F, o, w=0.12, proj=0.06, mat='accent')
            if LEVEL < 2:       # two louvred leaves, shut
                lw = (o['u1'] - o['u0']) / 2
                for hu, sgn in ((o['u0'], 1), (o['u1'], -1)):
                    P.louvre_leaf(WD, F, hu, o['z0'], lw, o['zs'] - o['z0'], sgn, 0.0)
                pane(mb, F, o['u0'], o['u1'], o['z0'], o['zs'], 'glass', -0.29)
        if LEVEL < 2:
            for u in (-0.04, L - 0.1):
                box(S, F, u, u + 0.14, 0.0, 0.055, 0.0, H, 'accent')
    # the gable roof and its ends
    over, zr = 0.5, H + 1.85
    zinc_plane(mb, (-over, -over, H), (LA + over, -over, H), (-over, LB / 2, zr), (LA + over, LB / 2, zr), rnd)
    zinc_plane(mb, (LA + over, LB + over, H), (-over, LB + over, H), (LA + over, LB / 2, zr), (-over, LB / 2, zr), rnd)
    R = mb['roof']
    P.tube(R, [(-over, LB / 2, zr + 0.03), (LA + over, LB / 2, zr + 0.03)], 0.07, 'zinc_old', 6)
    for x, sgn in ((0.0, -1), (LA, 1)):
        zg = H + (zr - H) * over / (LB / 2 + over)
        W.add([(x, 0, H), (x, LB, H), (x, LB, zg), (x, LB / 2, zr - 0.02), (x, 0, zg)], [(0, 1, 2, 3, 4)], 'wall')
        Fg = Frame((x, LB / 2, 0), (0, sgn, 0), (sgn, 0, 0))
        if LEVEL < 2:
            box(WD, Fg, -0.45, 0.45, 0.0, 0.05, H + 0.35, H + 0.95, 'accent_w')
            for k in range(5):
                box(WD, Fg, -0.38, 0.38, 0.05, 0.08, H + 0.4 + 0.1 * k, H + 0.45 + 0.1 * k, 'wood')
        for y in (-over, LB + over):
            P.tube(R, [(x + sgn * over, y, H - 0.02), (x + sgn * over, LB / 2, zr - 0.02)], 0.06, 'beam', 4)
    for y in (-over, LB + over):
        box(R, Frame((0, y, 0), (1, 0, 0), (0, -1, 0)), -over, LA + over, -0.04, 0.02, H - 0.14, H + 0.01, 'beam')
    R.add([(-over, -over, H - 0.02), (LA + over, -over, H - 0.02), (LA + over, LB + over, H - 0.02), (-over, LB + over, H - 0.02)], [(0, 1, 2, 3)], 'soffit')
    # the porch: posts, a lean-to, crossed rails
    d = m['porch'][2]
    posts = (0.12, 3.1, 4.7, 6.8, 8.4, 11.38)
    for x in posts:
        box(S, Frame((x, -d + 0.14, 0), (1, 0, 0), (0, -1, 0)), -0.07, 0.07, -0.07, 0.07, 0.0, 2.72, 'accent')
    box(S, Frame((0, -d + 0.14, 0), (1, 0, 0), (0, -1, 0)), 0.0, LA, -0.08, 0.08, 2.66, 2.8, 'accent')
    zinc_plane(mb, (-0.25, -d - 0.2, 2.78), (LA + 0.25, -d - 0.2, 2.78), (-0.25, -over + 0.05, 3.3), (LA + 0.25, -over + 0.05, 3.3), rnd)
    if LEVEL < 2:
        Fr = Frame((0, -d + 0.14, 0), (1, 0, 0), (0, -1, 0))
        for a, b in ((posts[0], posts[1]), (posts[1], posts[2]), (posts[3], posts[4]), (posts[4], posts[5])):
            box(WD, Fr, a, b, -0.04, 0.04, 0.9, 0.98, 'accent_w')
            box(WD, Fr, a, b, -0.03, 0.03, 0.12, 0.18, 'accent_w')
            P.bar(WD, Fr, (a + 0.07, 0.18), (b - 0.07, 0.9), 0.05, -0.02, 0.02, 'accent_w')
            P.bar(WD, Fr, (a + 0.07, 0.9), (b - 0.07, 0.18), 0.05, -0.02, 0.02, 'accent_w')
        for x in posts:
            for sgn in (1, -1):
                if 0.2 < x + sgn * 0.3 < LA - 0.2:
                    P.bar(WD, Fr, (x + sgn * 0.06, 2.3), (x + sgn * 0.42, 2.66), 0.06, -0.03, 0.03, 'accent_w')
    # floor and the slatted skirt on its piers
    mb['base'].add([(0, -d, 0.0), (LA, -d, 0.0), (LA, 0, 0.0), (0, 0, 0.0)], [(0, 1, 2, 3)], 'planks_f')
    for Fr, L in faces(0, LA, -d, LB).values():
        quad(mb['base'], Fr, 0.1, L - 0.1, -6.0, -0.16, 'void_b', -0.3)
        box(mb['stone'], Fr, -0.05, L + 0.05, -0.1, 0.05, -0.18, 0.0, 'accent')
        if LEVEL == 2:
            quad(mb['base'], Fr, 0, L, -6.0, -0.16, 'base')
            continue
        n = max(2, round(L / 2.4))
        for i in range(n + 1):
            u = (L - 0.3) * i / n
            box(mb['base'], Fr, u, u + 0.3, -0.28, 0.0, -6.0, -0.18, 'base')
        u = 0.36
        while LEVEL == 0 and u < L - 0.3:
            box(mb['wood'], Fr, u, u + 0.08, -0.12, -0.09, -2.6, -0.18, 'lattice')
            u += 0.17
    for Fr, L in (fc['left'], fc['right']):
        meter(mb, Fr, 4.4) if Fr.N.x > 0 else None
    plate(mb, fc['front'][0], 6.65, 1.9)
    washing(mb, fc['back'][0], 1.0, 8.0, 1.1, 2.3, rnd)
    aerial(mb, 8.8, LB / 2, zr, 2.2)
    rocker(mb, 2.0, -1.15, 0.3, rnd)
    rocker(mb, 9.3, -1.2, -0.4, rnd)
    for x in (0.45, 4.95, 6.6, 11.0):
        potted(mb, x, -0.4, rnd)
    bougainvillea(mb, [(11.55, -d + 0.1, -1.2), (11.45, -d + 0.05, 1.3), (11.35, -d, 2.75), (10.2, -d - 0.15, 2.95), (8.8, -d - 0.12, 3.0)],
                  rnd, 0.3)
    wires(mb, m, 0.3, -0.02, 2.55, -1, rnd)
    for u in (2.1, 9.4):
        flower_box(mb, fc['front'][0], u - 0.75, u + 0.75, 0.72, rnd)
    lantern(mb, fc['front'][0], 4.95, 1.95)
    bicycle(mb, 12.15, 3.5, -(m['rise'] + 0.1), math.pi / 2 + 0.06)
    steps(mb, m)
    garden(mb, m, rnd, style='picket')


BUILDERS = {'house_colonial': (colonial, 1), 'house_deco': (deco, 2), 'house_modern': (modern, 3), 'house_mansion': (mansion, 4),
            'house_beach': (beach, 5), 'house_palacio': (palacio, 6), 'house_palazzo': (palazzo, 7)}


def build(hid, level):
    """The model at a level (0 near, 1 far, 2 box): {name: MB}."""
    global LEVEL
    LEVEL = level
    P.LOD['game'] = True
    P.LOD['far'] = level > 0
    P.ROOM_U = None
    fn, seed = BUILDERS[hid]
    mb = mbs_new()
    rnd = random.Random(seed * 97)
    fn(mb, rnd)
    m = META[hid]
    if m.get('scale'):
        k = m['scale']
        for part in mb.values():
            part.v = [(v[0] * k, v[1] * k, v[2] * k) for v in part.v]
        M = scaled(m)
        steps(mb, M)
        garden(mb, M, rnd)
        palace_garden(mb, M, rnd)
    return mb


def scaled(m):
    """An enlarged house's dimensions: the building's grow with it; its height over the ground, its stair's steps and its grounds are its own."""
    k = m.get('scale', 1.0)
    xc, w, depth, rise, run, _ = m['steps']
    return dict(m, LA=m['LA'] * k, LB=m['LB'] * k, H=m['H'] * k, porch=[v * k for v in m['porch']],
                steps=[xc * k, w * k, depth * k, rise, run, int((m['rise'] + 0.1) / rise) + 2])
