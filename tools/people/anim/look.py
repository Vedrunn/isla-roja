"""Contact sheets: blender -b --factory-startup -P look.py -- <out dir> <module> <clip> <view> <t0> <t1> <n> [size] [cx,cy,cz] [cols]   (several jobs: separate with +)
The car (for the clips in and around one) is a dump of the game's own sedan: see CAR."""
import sys, os, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, math, numpy as np, stage, skel

CAR = os.environ.get('CAR_OBJ', r"D:\CLAUDE\work\isla-roja\car-explosion\shots\car_sedan.obj")
args = sys.argv[sys.argv.index('--') + 1:]; out = args[0]; jobs = [[]]
for x in args[1:]:
    if x == '+': jobs.append([])
    else: jobs[-1].append(x)
stage.clean(); cal, ppl = skel.calvin(), skel.people(); mods, baked = {}, {}
def box(x0, x1, y0, y1, z0, z1, col):
    V = np.array([(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)], float); return V, np.array([(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]), col
BIKE = [box(-.13, .13, .62, .82, -.35, .16, (.2, .2, .22)), box(-.14, .14, .66, .94, .16, .6, (.7, .25, .2)), box(-.05, .05, .02, .64, .7, 1.2, (.15, .15, .15)), box(-.05, .05, .02, .64, -.85, -.35, (.15, .15, .15)),
        box(-.46, .46, 1.13, 1.17, .39, .42, (.6, .6, .65)), box(-.32, .32, .2, .23, .34, .38, (.6, .6, .65)), box(-.16, .16, .2, .6, -.1, .45, (.4, .4, .42))]
def blade_at(fr):
    """The machete in his fist in one frame: the middle of the grip, the way the blade points, the way its edge goes."""
    import clips_blade as cb; from mathutils import Vector
    R, P = cal.fk(fr['q'], fr['hips'], 21); i = cal.idx['RightHand']; return P[i] + R[i] @ Vector((0, -cal.palm, 0)), R[i] @ Vector((0, -cb.TS, cb.TC)), R[i] @ Vector((0, -cb.TC, -cb.TS))
def blade(frames, f, back=14):
    """It, its edge in red, and the way its point has come."""
    def bar(p, b, g, x0, x1, y0, y1, w, col):
        s = b.cross(g); return np.array([tuple(p + b * x + g * y + s * z) for x in (x0, x1) for y in (y0, y1) for z in (-w, w)], float), np.array([(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]), col
    p, b, g = blade_at(frames[f]); out = [bar(p, b, g, .08, .58, -.02, .015, .004, (.6, .62, .65)), bar(p, b, g, .08, .56, .015, .03, .004, (.9, .1, .1)), bar(p, b, g, -.13, .08, -.015, .02, .012, (.35, .2, .1))]
    T = [p2 + b2 * .58 for p2, b2, _ in (blade_at(frames[i]) for i in range(max(0, f - back), f + 1))]
    for a, c in zip(T, T[1:]):
        d = c - a
        if d.length > 1e-4: s = d.cross(b) if d.cross(b).length > 1e-5 else d.orthogonal(); out.append(bar(a, d.normalized(), s.normalized().cross(d.normalized()), 0, d.length, -.008, .008, .008, (1, .75, .1)))
    return out
PAIR = {'jack_a': 'vic_a', 'jack_b': 'vic_b', 'jack_dead': 'vic_dead'}
for j in jobs:
    mod, name, view, t0, t1, n = j[0], j[1], j[2], float(j[3]), float(j[4]), int(j[5]); size = float(j[6]) if len(j) > 6 else 2.1
    centre = tuple(map(float, j[7].split(','))) if len(j) > 7 else (0, .92, 0); cols = int(j[8]) if len(j) > 8 else 6
    if mod not in mods: mods[mod] = {a.name: a for a in importlib.import_module(mod).build(cal, ppl)}
    A = mods[mod]

    def bk(x):
        if x not in baked:
            a = A[x]; a.misses, a.reach = [], []; baked[x] = a.bake()
            if a.misses: print(x, 'LEG SHORT', a.misses[:10], len(a.misses))
            if a.reach: print(x, 'ARM SHORT', a.reach[:12], len(a.reach))
        return baked[x]
    cells = []; car = stage.load_car(CAR) if mod == 'clips_car' else None; fl = stage.floor(1.3, centre[2], centre[0])
    for i in range(n):
        t = t0 + (t1 - t0) * i / max(1, n - 1); f = min(len(bk(name)) - 1, round(t * A[name].fps)); cell = [fl]
        cell.append(stage.skin(cal, bk(name)[f]) if A[name].sk is cal else stage.dummy(ppl, bk(name)[f]))
        if name in PAIR and PAIR[name] in A: cell.append(stage.dummy(ppl, bk(PAIR[name])[min(f, len(bk(PAIR[name])) - 1)]))
        if mod == 'clips_bike': cell += BIKE
        if mod == 'clips_blade': cell += blade(bk(name), f)
        if car:
            o = np.array((-.42, 0, .04))
            if '_b' not in car:
                V, F = car['body']; m = (V + o)[F].mean(1); keep = (m[:, 1] < (1.02 if view in ('high', 'top') else 9)) & (m[:, 2] > -.75) & (m[:, 2] < 1.0) & (m[:, 0] > (-.9 if view != 'ql' else -2)); car['_b'] = (V + o, F[keep], (.45, .55, .6))
            cell += [] if os.environ.get('NOCAR') else [car['_b']]; a = A[name].curves['door'].at(t)[0] if 'door' in A[name].curves else 0
            if name.startswith('vic') and name != 'vic_scared': a = 1.2 * min(1, max(0, (t - .4) / .3))
            V, F = car['door']; V = V + o - np.array((.617, 0, .96)); c, s = math.cos(a), math.sin(a)
            cell.append((np.stack([V[:, 0] * c - V[:, 2] * s, V[:, 1], V[:, 0] * s + V[:, 2] * c], 1) + np.array((.617, 0, .96)), F, (.7, .3, .25)))
        cells.append(cell)
    stage.sheet(os.path.join(out, f"{name}_{view}.jpg"), cells, view, size, centre, cols, px=int(os.environ.get('PX', 340)))
