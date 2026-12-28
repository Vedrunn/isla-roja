# The engines under the bonnets of Isla Roja, and the bays they sit in. Run by Blender, in the background, one variant at a time:
#   blender -b --factory-startup -P tools/engines/build.py -- v8 [size] [preview]        (v8 | i6 | i4 | bay)
# Models it, unwraps it, bakes colour, normal and occlusion-roughness-metal, and writes assets/engines/<variant>.glb with its three textures inside. With `preview` it renders pictures as well.
# Where it goes in the car: y = 0 is the underside of the bonnet. The engines: z = 0 is the front of the radiator, the crankshaft at y = -0.5. The bay: z = 0 is the bulkhead, 1.35 the radiator's panel.
import bpy, sys, os, math, random, time
from mathutils import Vector, Matrix
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from kit import *
import kit
args = sys.argv[sys.argv.index('--') + 1:]; WHAT = args[0]; SIZE = int(args[1]) if len(args) > 1 else 2048; PREVIEW = 'preview' in args; random.seed(7)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
rnd = random.uniform
# ---- finishes
IRON = lambda: material('iron', (0.055, 0.05, 0.047), 0.72, 0.55, (0.3, 0.28, 0.26), 0.3, 0.85, 0.34, 0.3, 0.0006, streak=0.5)
def PAINT(): return {'v8': lambda: material('enamel', (0.42, 0.055, 0.012), 0.42, 0, (0.28, 0.26, 0.24), 0.55, 0.9, 0.12, 0.3, 0.0005, streak=0.75), 'i6': lambda: material('enamel', (0.045, 0.10, 0.125), 0.46, 0, (0.28, 0.26, 0.24), 0.55, 0.9, 0.14, 0.32, 0.0005, streak=0.75), 'i4': lambda: material('enamel', (0.12, 0.135, 0.115), 0.5, 0, (0.28, 0.26, 0.24), 0.55, 0.9, 0.16, 0.32, 0.0005, streak=0.8)}[WHAT]()
COVER = lambda: material('cover', {'v8': (0.5, 0.07, 0.014), 'i6': (0.05, 0.12, 0.15), 'i4': (0.15, 0.165, 0.14)}[WHAT], 0.3, 0, (0.4, 0.38, 0.35), 0.75, 0.7, 0.05, 0.4, 0.0, 0.00006, streak=0.35)
ALU = lambda: material('alu', (0.36, 0.355, 0.34), 0.5, 0.95, (0.7, 0.69, 0.67), 0.4, 0.9, 0.0, 0.28, 0.0005, streak=0.4)
ZINC = lambda: material('zinc', (0.40, 0.34, 0.20), 0.42, 0.9, (0.65, 0.62, 0.55), 0.4, 0.75, 0.06, 0.2, 0.00015, streak=0.25)
STEEL = lambda: material('steel', (0.38, 0.37, 0.355), 0.36, 1.0, (0.62, 0.61, 0.6), 0.3, 0.6, 0.22, 0.2)
CHROME = lambda: material('chrome', (0.62, 0.62, 0.61), 0.12, 1.0, None, 0, 0.35, 0.09, 0.16, 0.0, 0.00003)
EXH = lambda: material('exhaust', (0.075, 0.045, 0.03), 0.86, 0.25, (0.2, 0.15, 0.12), 0.2, 0.4, 0.74, 0.12, 0.0008)
BLACK = lambda: material('black', (0.012, 0.012, 0.0125), 0.42, 0, (0.3, 0.29, 0.28), 0.6, 0.55, 0.14, 0.5, 0.0, 0.00005)
RUBBER = lambda: material('rubber', (0.0135, 0.013, 0.0125), 0.74, 0, None, 0, 0.35, 0, 0.42, 0.00025, second=(0.03, 0.029, 0.028))
WIRE = lambda: material('wire', (0.02, 0.0185, 0.017), 0.6, 0, None, 0, 0.35, 0, 0.4)
RED = lambda: material('red', (0.24, 0.018, 0.012), 0.55, 0, None, 0, 0.5, 0, 0.3); YEL = lambda: material('yel', (0.36, 0.23, 0.03), 0.55, 0, None, 0, 0.5, 0, 0.3); BLU = lambda: material('blu', (0.02, 0.05, 0.14), 0.55, 0, None, 0, 0.5, 0, 0.3)
BAKELITE = lambda: material('bakelite', (0.028, 0.013, 0.009), 0.3, 0, None, 0, 0.5, 0, 0.42, 0.0, 0.00004)
PAPER = lambda: material('paper', (0.42, 0.31, 0.13), 0.9, 0, None, 0, 0.8, 0, 0.2, lines=(70, 0.002, 'X'))
BRASS = lambda: material('brass', (0.52, 0.33, 0.10), 0.36, 1.0, (0.8, 0.6, 0.25), 0.3, 0.7, 0, 0.2)
CORE = lambda: material('core', (0.03, 0.028, 0.025), 0.62, 0.4, None, 0, 0.3, 0.1, 0.1, lines=(95, 0.0012, 'Z'))
PORC = lambda: material('porcelain', (0.62, 0.6, 0.55), 0.18, 0, None, 0, 0.6, 0, 0.1)
BODY = lambda: material('body', (0.02, 0.021, 0.021), 0.5, 0, (0.12, 0.05, 0.035), 0.5, 0.8, 0.22, 0.75, 0.0, 0.0001, streak=0.3)
LABEL = lambda: material('label', (0.5, 0.46, 0.34), 0.5, 0, None, 0, 0.5, 0, 0.2, second=(0.33, 0.03, 0.02))
GLASS = lambda: material('jar', (0.20, 0.25, 0.23), 0.08, 0, None, 0, 0.4, 0, 0.3)
T = lambda x, y, z: Matrix.Translation(V(x, y, z))

def plug_wire(a, b, sag=0.02, mat=None, out=(0, 0, 0)):
    m = [(a[i] + b[i]) / 2 + (rnd(-0.008, 0.008) if i != 1 else -sag) + out[i] for i in range(3)]; tube([a, [a[0], a[1] + 0.03, a[2]], [a[0] * 0.75 + m[0] * 0.25, max(a[1], m[1]) + 0.03, a[2] * 0.75 + m[2] * 0.25], m, [m[0] * 0.3 + b[0] * 0.7 + out[0] * 0.5, m[1] * 0.3 + b[1] * 0.7, m[2] * 0.3 + b[2] * 0.7], b], 0.0038, mat or WIRE(), 6, 5)
def distributor(x, y, z, n, rot=None, m=None):
    q = (m or Matrix.Identity(4)) @ T(x, y, z) @ (rot or Matrix.Identity(4)); cyl(0.026, 0.09, (0, -0.05, 0), ALU(), m=q); lathe([(0.05, 0), (0.052, 0.012), (0.05, 0.03)], (0, 0, 0), ALU(), m=q); lathe([(0.049, 0.03), (0.05, 0.05), (0.044, 0.064), (0.02, 0.07), (0, 0.07)], (0, 0, 0), BAKELITE(), m=q); tops = []
    for i in range(n):
        a = 2 * math.pi * i / n + 0.2; p = (0.034 * math.cos(a), 0.078, 0.034 * math.sin(a)); lathe([(0.009, -0.014), (0.008, 0.006), (0.0065, 0.012)], p, BAKELITE(), n=10, m=q); lathe([(0.0085, 0), (0.0085, 0.012), (0.005, 0.02)], (p[0], p[1] + 0.008, p[2]), RUBBER(), n=10, m=q); w = q @ V(p[0], p[1] + 0.024, p[2]); tops.append((w.x, w.z, -w.y))
    lathe([(0.01, -0.01), (0.009, 0.014)], (0, 0.078, 0), BAKELITE(), n=10, m=q); cyl(0.034, 0.03, (0.075, 0.005, 0), ZINC(), 'x', 20, 0.004, m=q); box(0.05, 0.004, 0.014, (0.045, -0.004, 0), STEEL(), 0.001, m=q)
    for s in (1, -1): box(0.004, 0.034, 0.012, (0, 0.03, s * 0.052), STEEL(), 0.001, m=q)
    c = q @ V(0, 0.1, 0); return tops, (c.x, c.z, -c.y)
def coil(at, rot=None, m=None):
    q = (m or Matrix.Identity(4)) @ T(*at) @ (rot or Matrix.Identity(4)); lathe([(0.025, -0.06), (0.027, -0.055), (0.027, 0.045), (0.028, 0.05), (0.024, 0.053)], (0, 0, 0), BLACK(), n=24, m=q); lathe([(0.024, 0.05), (0.021, 0.062), (0.011, 0.066), (0.009, 0.085), (0.006, 0.086)], (0, 0, 0), BAKELITE(), n=18, m=q); lathe([(0.0278, -0.03), (0.0278, 0.02)], (0, 0, 0), LABEL(), n=24, m=q)
    for s in (1, -1): cyl(0.0035, 0.014, (s * 0.016, 0.067, 0), BRASS(), n=8, m=q)
    lathe([(0.03, -0.012), (0.03, 0.012)], (0, -0.004, 0), STEEL(), n=24, m=q); box(0.05, 0.022, 0.006, (0.035, -0.004, 0.012), STEEL(), 0.001, m=q); w = q @ V(0, 0.09, 0); return (w.x, w.z, -w.y)
def clamp_(at, r, axis='z', rot=None, m=None): lathe([(r, -0.006), (r + 0.0018, -0.006), (r + 0.0018, 0.006), (r, 0.006)], at, STEEL(), axis, 20, rot, m)
def generator(at, r=0.06, l=0.17, m=None):
    """A dynamo: its frame, end plates, terminals and pulley."""
    x, y, z = at; lathe([(0, -l / 2), (r * 0.5, -l / 2), (r * 0.86, -l / 2 + 0.006), (r, -l / 2 + 0.02), (r, -l / 2 + 0.034), (r * 0.985, -l / 2 + 0.035), (r * 0.985, l / 2 - 0.035), (r, l / 2 - 0.034), (r, l / 2 - 0.018), (r * 0.8, l / 2 - 0.006), (r * 0.3, l / 2), (0, l / 2)], at, BLACK(), 'z', 32)
    for i in range(6): a = i * math.pi / 3; box(0.012, 0.004, 0.03, (x + r * math.cos(a), y + r * math.sin(a), z - l / 2 + 0.03), RUBBER(), 0.001, R(0, 0, math.degrees(a) - 90))
    for a in (40, 200): b = math.radians(a); tube([(x + r * 0.72 * math.cos(b), y + r * 0.72 * math.sin(b), z - l / 2 - 0.004), (x + r * 0.72 * math.cos(b), y + r * 0.72 * math.sin(b), z + l / 2 + 0.004)], 0.003, STEEL(), 6, 1, straight=True)
    for dx in (-0.015, 0.018): cyl(0.004, 0.02, (x + dx, y + r + 0.006, z - 0.03), BRASS(), n=8); cyl(0.009, 0.004, (x + dx, y + r, z - 0.03), BAKELITE(), n=12)
    for i in range(10): a = i * 2 * math.pi / 10; box(0.012, 0.0025, 0.013, (x + 0.036 * math.cos(a), y + 0.036 * math.sin(a), z + l / 2 + 0.014), STEEL(), 0, R(0, 25, math.degrees(a)))
    pulley((x, y, z + l / 2 + 0.034), 0.036, STEEL())
def carb(at, barrels=4, m=None):
    x, y, z = at; q = (m or Matrix.Identity(4)) @ T(x, y, z); w, d = (0.115, 0.15) if barrels == 4 else (0.085, 0.10); Z = ZINC(); box(w + 0.02, 0.01, d + 0.02, (0, 0.005, 0), Z, 0.003, m=q); box(w, 0.018, d, (0, 0.02, 0), ALU(), 0.003, m=q); box(w - 0.008, 0.036, d - 0.012, (0, 0.047, 0), Z, 0.006, m=q, seg=3)
    for s in (1, -1): # the float bowls
        box(w * 0.84, 0.042, 0.032, (0, 0.044, s * (d / 2 + 0.008)), Z, 0.007, m=q, seg=3)
        for i in (-1, 1):
            for j in (-1, 1): cyl(0.0035, 0.005, (i * w * 0.36, 0.044 + j * 0.015, s * (d / 2 + 0.026)), BRASS(), 'z', 8, 0.0006, m=q)
        cyl(0.007, 0.006, (0, 0.044, s * (d / 2 + 0.027)), BRASS(), 'z', 12, m=q)
    lathe([(0.052 if barrels == 4 else 0.034, 0.064), (0.054 if barrels == 4 else 0.036, 0.068), (0.054 if barrels == 4 else 0.036, 0.098), (0.047 if barrels == 4 else 0.03, 0.098), (0.045 if barrels == 4 else 0.028, 0.07), (0, 0.068)], (0, 0, 0), Z, n=32, m=q)
    cyl(0.021, 0.022, (w / 2 + 0.018, 0.062, 0.02), BAKELITE(), 'x', 20, 0.003, m=q); lathe([(0.024, -0.003), (0.024, 0.003)], (w / 2 + 0.013, 0.062, 0.02), STEEL(), 'x', 20, m=q)                                                               # the automatic choke
    cyl(0.004, w + 0.07, (0, 0.02, 0.028), STEEL(), 'x', 8, m=q); box(0.004, 0.055, 0.014, (-w / 2 - 0.026, 0.034, 0.028), STEEL(), 0.001, R(18, 0, 0), m=q); box(0.004, 0.04, 0.012, (-w / 2 - 0.026, 0.012, 0.038), STEEL(), 0.001, R(-40, 0, 0), m=q)
    for i in (-1, 1):
        for j in (-1, 1): bolt((i * (w / 2 + 0.002), 0.01, j * (d / 2 + 0.002)), STEEL(), 0.005, 0.005, m=q)
    for i in range(5): t = i * 0.006; lathe([(0.0055, t), (0.0068, t + 0.0015), (0.0055, t + 0.003)], (-w / 2 - 0.02, 0.028, 0.05), STEEL(), 'z', 10, m=q)
def aircleaner(at, r=0.18, h=0.062, snorkel=1, m=None):
    B = BLACK(); lathe([(0.05, -0.012), (r * 0.78, -0.012), (r * 0.9, -0.006), (r, 0.002), (r + 0.003, 0.004), (r + 0.003, 0.007), (r - 0.012, 0.007)], at, B, n=44, m=m); lathe([(r - 0.02, 0.004), (r - 0.018, h - 0.006)], at, PAPER(), n=44, m=m)
    lathe([(r - 0.012, h - 0.007), (r + 0.004, h - 0.007), (r + 0.005, h - 0.004), (r, h), (r * 0.86, h + 0.006), (r * 0.8, h + 0.0045), (r * 0.76, h + 0.007), (r * 0.42, h + 0.009), (r * 0.37, h + 0.006), (0.024, h + 0.0065), (0.02, h + 0.009), (0, h + 0.009)], at, CHROME(), n=48, m=m)
    x, y, z = at; cyl(0.011, 0.004, (x, y + h + 0.011, z), STEEL(), n=16, m=m); box(0.036, 0.013, 0.0035, (x, y + h + 0.019, z), STEEL(), 0.0016, R(0, 25, 0), m=m); cyl(0.0035, 0.016, (x, y + h + 0.017, z), STEEL(), n=8, m=m)
    if snorkel: box(0.085, 0.042, 0.14, (x + snorkel * (r * 0.62), y + 0.024, z + r * 0.86), B, 0.008, R(0, snorkel * 28, 0), top=(0.92, 1), m=m, seg=3)
def hoseclamped(pts, r, mat=None):
    tube(pts, r, mat or RUBBER(), 16, 7, rr=lambda t: 1.1 if t < 0.07 or t > 0.93 else 1.0)
    for a, b in ((pts[0], pts[1]), (pts[-1], pts[-2])):
        d = (V(*b) - V(*a)).normalized(); p = V(*a) + d * 0.014; q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4(); bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=False, segments=20, radius1=r * 1.1 + 0.0022, radius2=r * 1.1 + 0.0022, depth=0.012); bm.transform(Matrix.Translation(p) @ q); kit.add(bm, STEEL()); u = q @ Vector((r * 1.1 + 0.006, 0, 0)); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bm.transform(Matrix.Translation(p + u) @ q @ Matrix.Diagonal((0.009, 0.02, 0.011, 1))); soften(bm, 0.001, 1); kit.add(bm, STEEL())
def fan(at, r=0.2, blades=4):
    x, y, z = at; cyl(0.05, 0.01, (x, y, z), STEEL(), 'z', 28); cyl(0.032, 0.03, (x, y, z + 0.004), STEEL(), 'z', 24, 0.004)
    for i in range(4): a = i * math.pi / 2 + 0.4; bolt((x + 0.022 * math.cos(a), y + 0.022 * math.sin(a), z + 0.018), STEEL(), 0.005, 0.005, 'z')
    for i in range(blades):
        a = i * 360 / blades + 17; q = T(x, y, z) @ R(0, 0, a); box(0.05, 0.05, 0.005, (0, 0.045, 0), STEEL(), 0.001, m=q); bm = bmesh.new(); rows = []
        for k in range(6): t = k / 5; y1 = 0.055 + t * (r - 0.055); wd = 0.05 + 0.05 * t; tw = math.radians(34 - 12 * t); rows.append([bm.verts.new(V(u * wd * math.cos(tw), y1, u * wd * math.sin(tw) + 0.006 * (1 - 4 * u * u))) for u in (-0.5, -0.25, 0, 0.25, 0.5)])
        for p, c in zip(rows, rows[1:]):
            for j in range(4): bm.faces.new((p[j], p[j + 1], c[j + 1], c[j]))
        g = bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.0022); kit.add(bm, BLACK(), m=q)
        for s in (-0.013, 0.013): lathe([(0.0055, 0), (0.004, 0.003), (0, 0.0035)], (s, 0.052, 0.004), STEEL(), 'z', 10, m=q)
def radiator(w=0.6, h=0.42, top=-0.06, hose_x=0.16, low_x=-0.18, port_y=-0.09, port_z=-0.27):
    y = top - 0.05 - h / 2; z = -0.05; box(w, h, 0.045, (0, y, z), CORE(), 0.002); 
    for i in range(25): x = -w / 2 + 0.018 + i * (w - 0.036) / 24; box(0.0035, h, 0.049, (x, y, z), CORE(), 0)
    for s in (1, -1): extrude([(s * (w / 2 + 0.002), -h / 2 - 0.03), (s * (w / 2 + 0.03), -h / 2 - 0.03), (s * (w / 2 + 0.03), h / 2 + 0.03), (s * (w / 2 + 0.002), h / 2 + 0.03)][::s], 0.06, (0, y, z), BLACK(), b=0.002); [bolt((s * (w / 2 + 0.018), y + k * h * 0.38, z - 0.03), STEEL(), 0.006, 0.005, 'z', R(180, 0, 0)) for k in (-1, 0, 1)]
    box(w + 0.03, 0.062, 0.075, (0, top - 0.024, z), BLACK(), 0.016, seg=4, top=(0.985, 0.8)); box(w + 0.03, 0.05, 0.07, (0, top - 0.075 - h, z), BLACK(), 0.014, seg=3)
    for s in (-1, 1): box(w * 0.36, 0.004, 0.05, (s * w * 0.25, top + 0.008, z), BLACK(), 0.0018)                                                                                                                               # beads pressed in the tank
    lathe([(0.021, 0), (0.021, 0.018), (0.027, 0.018), (0.027, 0.022)], (0.02, top + 0.004, z), BRASS(), n=24); lathe([(0.033, 0.02), (0.035, 0.023), (0.034, 0.03), (0.022, 0.033), (0.017, 0.039), (0, 0.04)], (0.02, top + 0.004, z), STEEL(), n=28); [box(0.018, 0.01, 0.012, (0.02 + s * 0.036, top + 0.03, z), STEEL(), 0.003) for s in (1, -1)]
    cyl(0.0045, 0.035, (0.052, top + 0.012, z - 0.022), BRASS(), 'x', 10); tube([(0.066, top + 0.012, z - 0.022), (0.2, top + 0.006, z - 0.03), (w / 2 + 0.008, top - 0.03, z - 0.035), (w / 2 + 0.012, top - h, z - 0.036)], 0.0055, RUBBER(), 8)
    cyl(0.024, 0.05, (hose_x, top - 0.028, z - 0.055), BRASS(), 'z', 22); hoseclamped([(hose_x, top - 0.028, z - 0.06), (hose_x * 0.95, top - 0.024, z - 0.11), (hose_x * 0.6, port_y + 0.035, port_z * 0.72), (0.0, port_y + 0.04, port_z + 0.035), (0.0, port_y, port_z)] if port_z > -0.3 else [(hose_x, top - 0.028, z - 0.06), (hose_x, top - 0.026, z - 0.12), (hose_x * 0.7, port_y + 0.03, port_z * 0.7), (0, port_y + 0.035, port_z + 0.02), (0, port_y - 0.005, port_z)], 0.026)
    # the shroud's upper lip, and a tag
    for i in range(9): x = -w / 2 + 0.04 + i * (w - 0.08) / 8; bolt((x, top - 0.058, z - 0.032), STEEL(), 0.0045, 0.004, 'z', R(180, 0, 0))
    box(0.07, 0.03, 0.002, (-w * 0.3, top - 0.022, z - 0.0385), BRASS(), 0.0008)
def looms(pts, r=0.008, n=6, tail=True):
    mats = [WIRE(), RED(), YEL(), BLU(), WIRE(), WIRE()]; tube(pts, r, WIRE(), 8, 6, wave=0.07)
    if tail:
        for i in range(n): a = i * 2 * math.pi / n; e = pts[-1]; d = (rnd(-0.05, 0.05), rnd(-0.05, 0.02), rnd(-0.05, 0.05)); tube([pts[-2], e, (e[0] + d[0] * 0.5, e[1] + d[1] * 0.4 + 0.01, e[2] + d[2] * 0.5), (e[0] + d[0], e[1] + d[1], e[2] + d[2])], 0.0018, mats[i % 6], 5, 4)

# ---------------------------------------------------------------- the V8
def v8():
    zc, cy = -0.60, -0.545; L = 0.53; P = PAINT(); S = STEEL()
    extrude([(-0.09, -0.075), (0.09, -0.075), (0.125, 0.0), (0.225, 0.118), (0.118, 0.225), (0.05, 0.17), (-0.05, 0.17), (-0.118, 0.225), (-0.225, 0.118), (-0.125, 0.0)], L, (0, cy, zc), P, b=0.008); box(0.3, 0.015, L + 0.01, (0, cy - 0.078, zc), P, 0.003); extrude([(-0.13, 0.03), (0.13, 0.03), (0.12, -0.05), (0.085, -0.10), (-0.085, -0.10), (-0.12, -0.05)], L * 0.98, (0, cy - 0.115, zc), BLACK(), b=0.012)
    for i in range(12): [bolt((s * 0.142, cy - 0.07, zc - L / 2 + 0.03 + i * (L - 0.06) / 11), S, 0.0055, 0.006) for s in (1, -1)]
    ports = {}; plugs = []
    for s in (1, -1):
        b = T(0, cy, zc - s * 0.011) @ R(0, 0, -45 * s)                                                               # one bank of four: y runs along its cylinders
        box(0.155, 0.012, L, (0, 0.235, 0), STEEL(), 0.002, m=b); box(0.152, 0.085, L - 0.004, (0, 0.283, 0), P, 0.007, m=b); box(0.142, 0.012, L - 0.012, (0, 0.33, 0), P, 0.003, m=b)
        for i in range(4):
            z = -0.195 + i * 0.13; box(0.03, 0.055, 0.075, (s * 0.085, 0.285, z), P, 0.01, m=b, seg=3); lathe([(0.014, 0), (0.014, 0.006), (0.0095, 0.006), (0.0095, 0.012), (0.0075, 0.014), (0.0058, 0.036), (0.0036, 0.037), (0.0036, 0.046)], (s * 0.074, 0.30, z + 0.052), PORC(), 'x', 12, R(0, 0, -20 * s) if s > 0 else R(0, 180, 20 * s), m=b)
            w = b @ V(s * 0.118, 0.313, z + 0.052); plugs.append((s, i, (w.x, w.z, -w.y))); lathe([(0.0085, -0.02), (0.0085, 0.006), (0.0055, 0.014)], (s * 0.113, 0.313, z + 0.052), RUBBER(), 'x', 10, R(0, 0, -20 * s) if s > 0 else R(0, 180, 20 * s), m=b)
        for i in range(5): z = -0.235 + i * 0.1175; [bolt((k * 0.066, 0.325, z), S, 0.0075, 0.008, m=b) for k in (-1, 1)]
        # the rocker cover: a flange, a deep pressing with ribs, and its bolts
        C = COVER(); box(0.137, 0.006, L - 0.02, (0, 0.339, 0), C, 0.002, m=b); box(0.122, 0.07, L - 0.036, (0, 0.375, 0), C, 0.02, m=b, seg=5, top=(0.93, 0.985)); [box(0.088, 0.006, 0.013, (0, 0.411, z), C, 0.0028, m=b, seg=3) for z in (-0.19, -0.16, -0.13, 0.13, 0.16, 0.19)]; box(0.03, 0.005, 0.2, (0, 0.411, 0), C, 0.002, m=b)
        for i in range(4): z = -0.21 + i * 0.14; [bolt((k * 0.0645, 0.342, z), S, 0.005, 0.006, m=b) for k in (-1, 1)]; [box(0.012, 0.003, 0.03, (k * 0.062, 0.3445, z), S, 0.001, m=b) for k in (-1, 1)]
        if s > 0: lathe([(0.022, 0), (0.022, 0.012), (0.03, 0.013), (0.031, 0.022), (0.026, 0.028), (0, 0.029)], (0, 0.408, 0.165), CHROME(), n=28, m=b); [box(0.007, 0.012, 0.012, (0.03 * math.cos(a), 0.426, 0.165 + 0.03 * math.sin(a)), CHROME(), 0.002, m=b) for a in (0, 1.57, 3.14, 4.71)]
        else: lathe([(0.015, 0), (0.015, 0.02), (0.032, 0.022), (0.034, 0.05), (0.03, 0.058), (0, 0.06)], (0, 0.408, -0.18), BLACK(), n=24, m=b); hoseclamped([(-0.27, cy + 0.36, zc - 0.17), (-0.2, cy + 0.42, zc - 0.15), (-0.11, cy + 0.41, zc - 0.09), (-0.05, cy + 0.365, zc - 0.05)], 0.0085)
        # the exhaust manifold: four stubs into one log, red with rust
        E = EXH(); x0 = s * 0.10; ends = []
        for i in range(4): z = -0.195 + i * 0.13; box(0.012, 0.055, 0.07, (s * 0.105, 0.285, z), E, 0.004, m=b); w = b @ V(s * 0.105, 0.285, z); p = (w.x, w.z, -w.y); ends.append(p); tube([p, (p[0] + s * 0.035, p[1] - 0.012, p[2]), (p[0] + s * 0.05, p[1] - 0.05, p[2] - 0.012 * (i - 1.5)), (p[0] + s * 0.045, p[1] - 0.085, p[2] - 0.02 * (i - 1.5))], 0.021, E, 12, 4); [bolt((s * 0.111, 0.285 + k * 0.021, z + k * 0.026), EXH(), 0.0055, 0.007, 'x', None if s > 0 else R(0, 180, 0), m=b) for k in (-1, 1)]
        a, c = ends[0], ends[3]; k = s * 0.047; tube([(a[0] + k, a[1] - 0.09, a[2] - 0.015), (a[0] + k, a[1] - 0.092, a[2] + 0.12), (a[0] + k, a[1] - 0.096, a[2] + 0.27), (c[0] + k, c[1] - 0.092, c[2] + 0.01)], 0.026, E, 14, 5, rr=lambda t: 0.82 + 0.3 * math.sin(math.pi * t)); tube([(a[0] + k, a[1] - 0.09, a[2] + 0.08), (a[0] + k * 1.05, a[1] - 0.15, a[2] + 0.04), (a[0] + k * 0.8, a[1] - 0.24, a[2] - 0.05), (a[0] + k * 0.6, a[1] - 0.3, a[2] - 0.2)], 0.028, E, 14, 5); lathe([(0.03, -0.006), (0.042, -0.006), (0.042, 0.006), (0.03, 0.006)], (a[0] + k * 1.04, a[1] - 0.14, a[2] + 0.047), E, n=20)
    # the inlet manifold in the valley: a plenum and four runners a side
    A = ALU(); iy = cy + 0.255; extrude([(-0.115, 0.045), (-0.09, -0.02), (0.09, -0.02), (0.115, 0.045), (0.07, 0.03), (-0.07, 0.03)], L - 0.03, (0, iy, zc), A, b=0.004); box(0.13, 0.05, 0.17, (0, iy + 0.052, zc), A, 0.012, seg=3); box(0.135, 0.014, 0.17, (0, iy + 0.082, zc), A, 0.004)
    for s in (1, -1):
        for i in range(4): z = zc - 0.195 + i * 0.13; tube([(0.0, iy + 0.055, zc + (z - zc) * 0.4), (s * 0.05, iy + 0.062, zc + (z - zc) * 0.72), (s * 0.1, iy + 0.052, z), (s * 0.145, iy + 0.018, z)], 0.024, A, 12, 5, flat=0.8)
        for i in range(5): bolt((s * 0.105, iy + 0.05, zc - 0.225 + i * 0.1125), S, 0.0065, 0.008, rot=R(0, 0, -40 * s))
    cyp = iy + 0.089; carb((0, cyp, zc), 4); aircleaner((0, cyp + 0.099, zc + 0.01), 0.172, 0.05, 1)
    # what makes the spark
    tops, king = distributor(0.0, cyp - 0.012, zc - 0.262, 8, R(0, 40, 0)); cc = coil((0.085, iy + 0.075, zc - 0.235), R(0, 0, 90) @ R(0, 20, 0)); plug_wire(king, cc, -0.02)
    left = sorted((p for p in plugs if p[0] > 0), key=lambda p: p[1]); right = sorted((p for p in plugs if p[0] < 0), key=lambda p: p[1]); lt = sorted(tops, key=lambda t: -t[0])
    for (s, i, p), t in zip(left + right, lt[:4] + lt[4:][::-1]):
        y1 = cy + 0.415 - 0.007 * i; x1 = s * (0.165 + 0.013 * (3 - i)); z1 = zc - 0.235 + 0.015 * i; tube([t, (t[0] + s * 0.01, t[1] + 0.028, t[2]), (s * 0.09, t[1] + 0.012, zc - 0.28), (x1 + s * 0.03, y1 + 0.012, z1 - 0.045), (s * 0.292 + s * 0.004 * i, cy + 0.372 - 0.006 * i, max(z1, p[2] - 0.09)), (s * 0.335, cy + 0.335, p[2] - 0.02), (p[0] + s * 0.025, p[1] + 0.022, p[2]), p], 0.0038, WIRE(), 5, 6)
    for z in (-0.12, 0.07): [box(0.02, 0.034, 0.012, (s * 0.296, cy + 0.36, zc + z), BAKELITE(), 0.003, R(0, 0, -45 * s)) for s in (1, -1)]
    front(zc + L / 2, cy, P, gen=(0.205, cy + 0.225), pump_y=cy + 0.115, therm=(0, cy + 0.36, zc + L / 2 - 0.015))
    radiator(0.6, 0.4, -0.055, 0.17, port_y=cy + 0.415, port_z=zc + L / 2 - 0.01)
    # fuel, vacuum, oil
    tube([(0.12, cy - 0.02, zc + 0.26), (0.13, cy + 0.12, zc + 0.31), (0.09, cy + 0.33, zc + 0.27), (0.075, cy + 0.36, zc + 0.12), (0.04, cyp + 0.045, zc + 0.10)], 0.0042, STEEL(), 8, 7); lathe([(0.02, -0.03), (0.022, -0.02), (0.022, 0.02), (0.016, 0.03)], (0.088, cy + 0.35, zc + 0.2), GLASS(), 'z', 18); tube([(-0.05, cyp + 0.03, zc - 0.09), (-0.09, cyp + 0.03, zc - 0.2), (-0.09, cyp - 0.03, zc - 0.36), (-0.16, cyp - 0.02, zc - 0.62)], 0.0055, RUBBER(), 8)
    tube([(-0.19, cy + 0.07, zc + 0.1), (-0.27, cy + 0.17, zc + 0.115), (-0.355, cy + 0.3, zc + 0.1), (-0.365, cy + 0.37, zc + 0.095)], 0.0042, STEEL(), 7); lathe([(0.012, -0.002), (0.014, 0), (0.012, 0.002)], (-0.365, cy + 0.382, zc + 0.095), STEEL(), 'z', 16)
    for q, x in ((0.0, 0.09), (0.02, 0.125)): hoseclamped([(x * 0.6, cy + 0.19 + q * 4, zc + L / 2 + 0.03), (x + 0.03, cy + 0.36 + q, zc + L / 2 - 0.02), (0.145 + q, cy + 0.435 + q * 0.4, zc + 0.05), (0.15 + q, cy + 0.44, zc - 0.2), (0.17 + q, cy + 0.42, zc - 0.42), (0.2 + q, cy + 0.4, zc - 0.66)], 0.0105)
    looms([(-0.2, cy + 0.41, zc - 0.66), (-0.16, cy + 0.425, zc - 0.42), (-0.15, cy + 0.43, zc - 0.1), (-0.15, cy + 0.42, zc + 0.12), (0.1, cy + 0.36, zc + 0.3), (0.19, cy + 0.31, zc + 0.27)], 0.0065)
    back(zc - L / 2, cy, P)

def front(z0, cy, P, gen, pump_y, therm, fan_r=0.2):
    """What hangs on the front of any of them: timing cover, water pump, fan, dynamo, belts."""
    S = STEEL(); extrude([(-0.095, -0.07), (0.095, -0.07), (0.105, 0.03), (0.06, 0.14), (-0.06, 0.14), (-0.105, 0.03)], 0.03, (0, cy, z0 + 0.014), P, b=0.007)
    for a in range(0, 360, 36): bolt((0.092 * math.cos(math.radians(a)), cy + 0.03 + 0.092 * math.sin(math.radians(a)), z0 + 0.028), S, 0.0045, 0.005, 'z')
    pz = z0 + 0.105; pulley((0, cy, pz - 0.004), 0.082, S, 2); bolt((0, cy, pz + 0.018), S, 0.012, 0.01, 'z')
    A = ALU(); lathe([(0.07, 0), (0.072, 0.012), (0.066, 0.034), (0.034, 0.045), (0.028, 0.075), (0, 0.076)], (0, pump_y, z0 + 0.02), P, 'z', 30); [tube([(s * 0.03, pump_y + 0.01, z0 + 0.035), (s * 0.085, pump_y + 0.03, z0 + 0.03), (s * 0.12, pump_y + 0.075, z0 + 0.0)], 0.022, P, 12, 4) for s in (1, -1)]; [bolt((0.062 * math.cos(a), pump_y + 0.062 * math.sin(a), z0 + 0.034), S, 0.005, 0.006, 'z') for a in (0.5, 1.6, 2.7, 3.8, 5.6)]
    pulley((0, pump_y, pz - 0.004), 0.062, S, 2); fan((0, pump_y, pz + 0.034), fan_r)
    x, y, z = therm; lathe([(0.032, -0.03), (0.034, 0.0), (0.034, 0.012), (0.026, 0.024), (0.0225, 0.045), (0.0225, 0.075)], (x, y - 0.045, z), A, n=22); [bolt((x + k * 0.04, y - 0.035, z), S, 0.006, 0.007) for k in (1, -1)]; box(0.105, 0.012, 0.045, (x, y - 0.045, z), A, 0.006)
    hoseclamped([(-0.07, pump_y - 0.02, z0 + 0.06), (-0.13, pump_y - 0.07, z0 + 0.09), (-0.19, pump_y - 0.18, z0 + 0.16), (-0.2, pump_y - 0.24, -0.09)], 0.025)
    if gen:
        gx, gy = gen; generator((gx, gy, z0 - 0.055), 0.058, 0.2); box(0.1, 0.02, 0.012, (gx - 0.06, gy - 0.045, z0 + 0.012), S, 0.002, R(0, 0, -25)); box(0.13, 0.018, 0.006, (gx - 0.075, gy + 0.05, z0 + 0.045), S, 0.002, R(0, 0, 12)); bolt((gx - 0.02, gy + 0.062, z0 + 0.05), S, 0.007, 0.007, 'z'); k = 1 if gx > 0 else -1
        w = [(0, cy, 0.077), (gx, gy, 0.031), (0, pump_y, 0.057)]; belt(w if k > 0 else [w[0], w[2], w[1]], z0 + 0.101, RUBBER()); belt([(0, cy, 0.077), (0.0001, pump_y, 0.057)], z0 + 0.117, RUBBER())
def back(z1, cy, P):
    """The bell housing and the gearbox behind it, the starter, the mounts."""
    lathe([(0.17, 0), (0.175, 0.01), (0.165, 0.03), (0.125, 0.14), (0.11, 0.16)], (0, cy + 0.02, z1), P, 'z', 30, R(0, 180, 0)); box(0.19, 0.17, 0.3, (0, cy, z1 - 0.3), IRON(), 0.02, seg=3); [bolt((0.16 * math.cos(a), cy + 0.02 + 0.16 * math.sin(a), z1 - 0.012), STEEL(), 0.006, 0.007, 'z', R(180, 0, 0)) for a in (0.3, 0.9, 1.57, 2.2, 2.8)]
    cyl(0.045, 0.19, (-0.19, cy - 0.05, z1 + 0.1), BLACK(), 'z', 24, 0.004); cyl(0.024, 0.1, (-0.19, cy + 0.01, z1 + 0.08), BLACK(), 'z', 18, 0.003); cyl(0.005, 0.02, (-0.19, cy + 0.01, z1 + 0.14), BRASS(), 'z', 8); [box(0.09, 0.05, 0.08, (s * 0.21, cy - 0.06, z1 + 0.33), RUBBER(), 0.006, R(0, 0, s * 30)) for s in (1, -1)]

# ---------------------------------------------------------------- the straight engines: upright block, overhead valves under one long cover, the manifolds together on one side
def inline(n, bore, twin=False):
    L = n * bore + 0.05; zc = -0.285 - L / 2 - 0.02; cy = -0.52; P = PAINT(); S = STEEL(); C = COVER()
    extrude([(-0.095, -0.07), (0.095, -0.07), (0.11, 0.0), (0.082, 0.07), (0.082, 0.25), (-0.082, 0.25), (-0.082, 0.07), (-0.11, 0.0)], L, (0, cy, zc), P, b=0.007); extrude([(-0.11, 0.03), (0.11, 0.03), (0.1, -0.07), (0.05, -0.1), (-0.05, -0.1), (-0.1, -0.07)], L * 0.98, (0, cy - 0.105, zc), BLACK(), b=0.012); box(0.17, 0.012, L, (0, cy + 0.255, zc), S, 0.002); box(0.176, 0.085, L - 0.004, (0, cy + 0.303, zc), P, 0.007)
    box(0.02, 0.13, L * 0.86, (-0.088, cy + 0.14, zc), P, 0.005)                                                                                                                                                      # the pushrod cover
    for i in range(6): [bolt((-0.1, cy + 0.14 + k * 0.055, zc - L * 0.38 + i * L * 0.76 / 5), S, 0.005, 0.005, 'x', R(0, 180, 0)) for k in (-1, 1)]
    for i in range(n - 1): z = zc - L / 2 + 0.025 + bore * (i + 1); cyl(0.021, 0.006, (0.084, cy + 0.12, z), S, 'x', 20, 0.0015); [bolt((k * 0.066, cy + 0.345, z), S, 0.0075, 0.009) for k in (-1, 1)]
    top = cy + 0.349; box(0.142, 0.007, L - 0.03, (0, top, zc), C, 0.002); box(0.122, 0.075, L - 0.05, (0, top + 0.036, zc), C, 0.024, seg=6, top=(0.9, 0.985)); [box(0.06, 0.005, 0.014, (0, top + 0.0755, zc + z * L), C, 0.0024) for z in (-0.36, -0.3, 0.3, 0.36)]
    for k in (-0.2, 0.2): lathe([(0.013, 0), (0.013, 0.004), (0.009, 0.004), (0.009, 0.014), (0.005, 0.018), (0, 0.0185)], (0, top + 0.0735, zc + k * L), CHROME(), n=14)
    lathe([(0.022, 0), (0.022, 0.014), (0.031, 0.016), (0.033, 0.034), (0.027, 0.04), (0, 0.042)], (0, top + 0.072, zc + L * 0.41), CHROME() if n > 4 else BLACK(), n=26); box(0.075, 0.0012, 0.045, (0.0, top + 0.0745, zc), LABEL(), 0.0004)
    # sparks on the side away from the manifolds
    plugs = []; q = R(0, 180, 0) @ R(0, 0, -25)
    for i in range(n):
        z = zc - L / 2 + 0.025 + bore * (i + 0.5); lathe([(0.014, 0), (0.014, 0.006), (0.0095, 0.006), (0.0095, 0.012), (0.0075, 0.014), (0.0058, 0.036), (0.0036, 0.037), (0.0036, 0.046)], (-0.084, cy + 0.305, z), PORC(), 'x', 12, R(0, 180, -28)); a = math.radians(28); e = (-0.084 - 0.045 * math.cos(a), cy + 0.305 + 0.045 * math.sin(a), z); lathe([(0.0085, -0.018), (0.0085, 0.008), (0.0055, 0.016)], e, RUBBER(), 'x', 10, R(0, 180, -28)); plugs.append((e[0] - 0.012, e[1] + 0.007, z))
    dz = zc - bore * 0.5; tops, king = distributor(-0.15, cy + 0.25, dz, n, R(0, 0, 24)); cc = coil((-0.118, cy + 0.33, zc - L * 0.33), R(90, 0, 0)); plug_wire(king, cc, -0.01)
    ts = sorted(tops, key=lambda t: t[2]);
    for p, t in zip(plugs, ts): tube([t, (t[0] - 0.02, t[1] + 0.035, t[2]), (t[0] * 0.6 + p[0] * 0.4 - 0.035, max(t[1], p[1]) + 0.045, t[2] * 0.6 + p[2] * 0.4), (p[0] - 0.03, p[1] + 0.035, p[2] * 0.85 + t[2] * 0.15), p], 0.0038, WIRE(), 6, 5)
    # the manifolds: exhaust below, inlet on top of it, one carburettor in the middle
    E = EXH(); ex = 0.175; m = (n // 2)
    for i in range(n): z = zc - L / 2 + 0.025 + bore * (i + 0.5); box(0.014, 0.05, 0.05, (0.094, cy + 0.29, z), E, 0.004); tube([(0.094, cy + 0.285, z), (0.14, cy + 0.282, z), (ex, cy + 0.25, z + (zc - z) * 0.12)], 0.021, E, 12, 4); bolt((0.102, cy + 0.318, z + bore * 0.48), S, 0.007, 0.012, 'x')
    tube([(ex, cy + 0.247, zc - L / 2 + 0.05), (ex, cy + 0.24, zc - L * 0.2), (ex, cy + 0.236, zc + L * 0.2), (ex, cy + 0.247, zc + L / 2 - 0.05)], 0.027, E, 14, 6, rr=lambda t: 0.85 + 0.25 * math.sin(math.pi * t)); tube([(ex, cy + 0.23, zc - 0.02), (ex + 0.005, cy + 0.15, zc - 0.03), (ex - 0.005, cy + 0.02, zc - 0.07), (ex - 0.02, cy - 0.07, zc - 0.22)], 0.028, E, 14, 5); lathe([(0.03, -0.006), (0.043, -0.006), (0.043, 0.006), (0.03, 0.006)], (ex + 0.004, cy + 0.17, zc - 0.027), E, n=20)
    I = P if n > 4 else ALU(); tube([(0.17, cy + 0.325, zc - L * 0.36), (0.18, cy + 0.33, zc - L * 0.15), (0.18, cy + 0.33, zc + L * 0.15), (0.17, cy + 0.325, zc + L * 0.36)], 0.024, I, 14, 6); [tube([(0.176, cy + 0.33, zc + k * L), (0.14, cy + 0.334, zc + k * L), (0.09, cy + 0.32, zc + k * L)], 0.022, I, 12, 4) for k in (-0.33, 0.0, 0.33)]; box(0.1, 0.02, 0.11, (0.185, cy + 0.357, zc), I, 0.006)
    carb((0.185, cy + 0.367, zc), 2)
    # an oil-bath air cleaner on a stub over the carburettor, leaning over the cover
    ac = (0.13, cy + 0.462, zc + 0.02) if n > 4 else (0.12, cy + 0.462, zc + 0.02); lathe([(0.03, -0.012), (0.034, 0.0), (0.075, 0.004), (0.088, 0.008), (0.09, 0.032), (0.094, 0.034), (0.094, 0.038), (0.088, 0.042), (0.07, 0.046), (0.03, 0.048), (0, 0.048)], ac, BLACK(), n=44); box(0.03, 0.009, 0.0035, (ac[0], ac[1] + 0.054, ac[2]), S, 0.001); cyl(0.0035, 0.012, (ac[0], ac[1] + 0.052, ac[2]), S, n=8); lathe([(0.0945, 0.02), (0.0945, 0.03)], ac, LABEL(), n=44)
    front(zc + L / 2, cy, P, gen=(0.185, cy + 0.10), pump_y=cy + 0.175, therm=(0, cy + 0.375, zc + L / 2 - 0.035), fan_r=0.19)
    radiator(0.54, 0.4, -0.06, 0.12, port_y=cy + 0.43, port_z=zc + L / 2 - 0.03)
    tube([(-0.1, cy + 0.0, zc + L * 0.3), (-0.16, cy + 0.1, zc + L * 0.42), (-0.1, cy + 0.36, zc + L * 0.5), (0.1, cy + 0.42, zc + L * 0.46), (0.17, cy + 0.41, zc + 0.09)], 0.0042, S, 8, 7); lathe([(0.026, -0.03), (0.028, -0.01), (0.028, 0.01), (0.016, 0.02)], (-0.125, cy - 0.01, zc + L * 0.3), ALU(), n=20); lathe([(0.02, -0.062), (0.024, -0.055), (0.024, -0.03)], (-0.125, cy - 0.01, zc + L * 0.3), GLASS(), n=20)
    cyl(0.043, 0.13, (-0.16, cy + 0.06, zc - L * 0.42), BLACK(), 'y', 26, 0.005); lathe([(0.046, 0), (0.046, 0.008), (0.03, 0.014), (0, 0.015)], (-0.16, cy + 0.125, zc - L * 0.42), BLACK(), n=26); lathe([(0.0435, -0.02), (0.0435, 0.03)], (-0.16, cy + 0.06, zc - L * 0.42), LABEL(), n=26)
    tube([(-0.1, cy + 0.02, zc + 0.05), (-0.14, cy + 0.12, zc + 0.05), (-0.16, cy + 0.34, zc + 0.06)], 0.0042, S, 7); lathe([(0.012, -0.002), (0.014, 0), (0.012, 0.002)], (-0.16, cy + 0.352, zc + 0.06), S, 'z', 16)
    for k in (0, 0.028): hoseclamped([(0.05, cy + 0.33 + k, zc + L / 2 + 0.01), (-0.06, cy + 0.42 + k * 0.4, zc + L * 0.42), (-0.095 - k, cy + 0.41, zc + L * 0.2), (-0.1 - k, cy + 0.415, zc - L * 0.3), (-0.13 - k, cy + 0.42, zc - L * 0.6), (-0.16 - k, cy + 0.42, zc - L / 2 - 0.32)], 0.0105)
    looms([(0.1, cy + 0.38, zc - L / 2 - 0.3), (0.075, cy + 0.36, zc - L * 0.45), (0.08, cy + 0.356, zc), (0.085, cy + 0.35, zc + L * 0.4), (0.17, cy + 0.19, zc + L * 0.46)], 0.0065); tube([(0.12, cy + 0.38, zc + 0.03), (0.11, cy + 0.42, zc - 0.1), (0.1, cy + 0.42, zc - L * 0.5), (0.13, cy + 0.41, zc - L / 2 - 0.3)], 0.003, S, 6)
    back(zc - L / 2, cy, P)

# ---------------------------------------------------------------- the bay round it
def bay():
    B = BODY(); W, D, H = 0.62, 1.35, 0.56; S = STEEL()
    # the inner wings: pressed sheet, ribbed, rolled over at the top, bulging over the wheels
    for s in (1, -1):
        bm = bmesh.new(); nz, ny = 28, 12; g = []
        for i in range(nz + 1):
            z = D * i / nz; row = []
            for j in range(ny + 1): t = j / ny; y = -H * (1 - t); a = math.exp(-((z - 0.72) / 0.34) ** 2) * math.sin(math.pi * min(1, (1 - t) * 1.1)) ; x = W - 0.045 - 0.075 * a - (0.03 * (1 - t) if t < 0.9 else 0) + (0.012 if (int(z / 0.09) % 2 and 0.15 < t < 0.85) else 0); row.append(bm.verts.new(V(s * x, y, z)))
            row.append(bm.verts.new(V(s * (W - 0.02), 0.004, z))); row.append(bm.verts.new(V(s * (W + 0.02), 0.004, z))); g.append(row)
        for a, c in zip(g, g[1:]):
            for j in range(ny + 2): bm.faces.new((a[j], a[j + 1], c[j + 1], c[j])[::s])                                                                      # (they face the engine)
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.003); kit.add(bm, B, smooth=50); [bolt((s * (W - 0.004), 0.004, 0.08 + k * 0.148), S, 0.0065, 0.006) for k in range(9)]; tube([(s * (W - 0.02), 0.012, 0.02), (s * (W - 0.02), 0.012, D - 0.03)], 0.007, RUBBER(), 6, 2)
        box(0.075, 0.09, D, (s * 0.36, -H + 0.03, D / 2), B, 0.008)                                                                                                                                                   # the frame rail
    box(2 * W, 0.02, D, (0, -H - 0.02, D / 2), B, 0.002); box(0.68, 0.07, 0.1, (0, -H + 0.04, 0.86), B, 0.01)
    # the bulkhead: a stamped panel with ribs, and everything that is screwed to it
    box(2 * W, H, 0.012, (0, -H / 2, 0.0), B, 0.003); [box(0.32, 0.012, 0.01, (x, y, 0.009), B, 0.004, seg=3) for x in (-0.42, 0.42) for y in (-0.33, -0.38, -0.43)]; box(2 * W, 0.03, 0.05, (0, -0.012, 0.02), B, 0.01, seg=3); tube([(-W, 0.006, 0.035), (0, 0.008, 0.045), (W, 0.006, 0.035)], 0.008, RUBBER(), 6, 6)
    box(0.24, 0.17, 0.12, (-0.33, -0.15, 0.065), BLACK(), 0.016, seg=4); cyl(0.06, 0.05, (-0.33, -0.15, 0.145), BLACK(), 'z', 28, 0.006); cyl(0.026, 0.03, (-0.33, -0.15, 0.18), ZINC(), 'z', 20, 0.003); [bolt((-0.33 + i * 0.105, -0.15 + j * 0.07, 0.126), S, 0.005, 0.005, 'z') for i in (-1, 1) for j in (-1, 1)]; [cyl(0.0095, 0.05, (-0.24 + k * 0.035, -0.085, 0.03), BRASS(), 'z', 14) for k in (0, 1)]                  # heater
    lathe([(0.026, 0), (0.028, 0.01), (0.026, 0.13), (0.03, 0.135), (0.03, 0.15)], (0.36, -0.21, 0.01), IRON(), 'z', 22); box(0.062, 0.052, 0.12, (0.36, -0.172, 0.09), IRON(), 0.01, seg=3); lathe([(0.027, 0), (0.029, 0.004), (0.029, 0.012), (0.018, 0.016), (0, 0.017)], (0.36, -0.147, 0.09), S, n=24); tube([(0.36, -0.2, 0.15), (0.4, -0.23, 0.18), (0.48, -0.28, 0.2), (0.52, -0.42, 0.3)], 0.0035, ZINC(), 6); tube([(0.335, -0.2, 0.13), (0.3, -0.25, 0.14), (0.3, -0.45, 0.2)], 0.0035, ZINC(), 6)   # master cylinder
    box(0.075, 0.085, 0.035, (0.14, -0.13, 0.024), BLACK(), 0.005); [box(0.06, 0.004, 0.036, (0.14, -0.13 + k * 0.014, 0.025), BLACK(), 0.001) for k in (-2, -1, 0, 1, 2)]; [cyl(0.0032, 0.014, (0.116 + k * 0.016, -0.178, 0.026), BRASS(), n=8) for k in range(4)]                                                                                            # voltage regulator
    cyl(0.034, 0.085, (0.0, -0.075, 0.05), ZINC(), 'x', 24, 0.004); box(0.06, 0.05, 0.05, (0.055, -0.078, 0.045), ZINC(), 0.008, seg=3)                                                                                 # wiper motor
    box(0.085, 0.05, 0.0015, (-0.08, -0.17, 0.0075), BRASS(), 0.0005); box(0.06, 0.035, 0.0015, (0.5, -0.09, 0.0075), LABEL(), 0.0005)
    cyl(0.021, 0.7, (0.4, -0.40, 0.32), IRON(), 'z', 16, rot=R(14, 0, 0)); lathe([(0.05, -0.05), (0.055, -0.03), (0.055, 0.03), (0.035, 0.05), (0.02, 0.06)], (0.41, -0.48, 0.66), IRON(), 'y', 22)                             # steering column and box
    looms([(-0.02, -0.12, 0.012), (-0.05, -0.075, 0.03), (-0.3, -0.05, 0.04), (-0.55, -0.06, 0.06), (-0.565, -0.05, 0.4), (-0.555, -0.05, 0.9), (-0.5, -0.06, 1.28)], 0.0085); looms([(0.02, -0.12, 0.012), (0.14, -0.07, 0.035), (0.4, -0.055, 0.045), (0.55, -0.06, 0.07), (0.565, -0.05, 0.5), (0.55, -0.05, 1.0), (0.48, -0.06, 1.29)], 0.0085)
    for z in (0.25, 0.55, 0.85, 1.12): [box(0.022, 0.024, 0.01, (s * 0.562, -0.05, z), S, 0.002) for s in (1, -1)]
    lathe([(0.018, 0), (0.02, 0.012), (0.006, 0.014)], (-0.02, -0.12, 0.004), RUBBER(), 'z', 16); lathe([(0.018, 0), (0.02, 0.012), (0.006, 0.014)], (0.02, -0.12, 0.004), RUBBER(), 'z', 16)
    # the battery on its shelf: hard rubber, six caps, lead posts gone white and green
    bx, by, bz = -0.45, -0.18, 1.05; b = RUBBER(); box(0.2, 0.012, 0.3, (bx, by - 0.106, bz), B, 0.003); box(0.17, 0.185, 0.26, (bx, by - 0.008, bz), b, 0.007, seg=3); box(0.176, 0.012, 0.266, (bx, by + 0.082, bz), b, 0.004); [box(0.004, 0.13, 0.016, (bx + s * 0.086, by - 0.015, bz - 0.105 + k * 0.0525), b, 0.0015) for s in (1, -1) for k in range(5)]
    for k in range(6): lathe([(0.0155, 0), (0.0155, 0.004), (0.013, 0.012), (0.004, 0.013), (0.003, 0.01), (0, 0.01)], (bx + 0.012, by + 0.088, bz - 0.1 + k * 0.04), YEL() if k % 6 else RED(), n=18)
    LEAD = material('lead', (0.27, 0.265, 0.26), 0.62, 0.7, None, 0, 0.5, 0.0, 0.3, 0.0004, second=(0.33, 0.42, 0.36))
    for k, m in ((-0.1, RED()), (0.1, WIRE())): cyl(0.0095, 0.018, (bx - 0.055, by + 0.096, bz + k), LEAD, n=16); box(0.03, 0.013, 0.036, (bx - 0.055, by + 0.098, bz + k), LEAD, 0.004); bolt((bx - 0.055, by + 0.098, bz + k + 0.018), S, 0.0045, 0.012, 'z'); tube([(bx - 0.055, by + 0.1, bz + k), (bx - 0.02, by + 0.13, bz + k * 0.9), (bx + 0.06, by + 0.12, bz + k * 0.7 - 0.05), (bx + 0.12, by - 0.02, bz - 0.16 + k * 0.4), (bx + 0.13, by - 0.22, bz - 0.26 + k)], 0.0068, m, 8)
    for s in (1, -1): cyl(0.0032, 0.21, (bx + s * 0.098, by - 0.0, bz), S, n=8); bolt((bx + s * 0.098, by + 0.1, bz), BRASS(), 0.006, 0.008)
    box(0.215, 0.006, 0.02, (bx, by + 0.094, bz), S, 0.0015)
    # the washer's jar, a pair of horns, the dipper relay
    lathe([(0.05, 0), (0.054, 0.006), (0.054, 0.11), (0.046, 0.125), (0.044, 0.135)], (0.47, -0.2, 1.02), GLASS(), n=30); lathe([(0.047, 0.132), (0.048, 0.15), (0.043, 0.154), (0, 0.155)], (0.47, -0.2, 1.02), BLACK(), n=30); tube([(0.47, -0.045, 1.02), (0.5, -0.02, 0.96), (0.545, -0.06, 0.7), (0.54, -0.07, 0.2), (0.4, -0.05, 0.03)], 0.0035, RUBBER(), 6); box(0.12, 0.01, 0.12, (0.47, -0.205, 1.02), B, 0.002)
    for x in (0.43, 0.5): lathe([(0.032, 0), (0.034, 0.02), (0.02, 0.026), (0.012, 0.04), (0.011, 0.09), (0.016, 0.12), (0.034, 0.15), (0.036, 0.152)], (x, -0.12, 1.18), BLACK(), 'z', 24)
    box(0.05, 0.04, 0.025, (0.545, -0.12, 0.62), BLACK(), 0.004, R(0, -90, 0)); [cyl(0.003, 0.012, (0.53, -0.146, 0.61 + k * 0.012), BRASS(), n=8) for k in range(3)]
    # the panel that carries the radiator, with the bonnet's catch
    for s in (1, -1): box(W - 0.3, H * 0.98, 0.012, (s * (0.3 + (W - 0.3) / 2), -H / 2, D + 0.004), B, 0.003); [box(0.16, 0.01, 0.008, (s * 0.46, -0.1 - k * 0.07, D - 0.005), B, 0.003) for k in range(4)]
    box(2 * W, 0.012, 0.09, (0, 0.0, D - 0.0), B, 0.004); box(0.09, 0.022, 0.05, (0, 0.012, D + 0.005), S, 0.004); box(0.02, 0.02, 0.06, (0.03, 0.026, D + 0.01), S, 0.004); [bolt((x, 0.006, D + 0.02), S, 0.0065, 0.006) for x in (-0.5, -0.34, -0.17, 0.17, 0.34, 0.5)]

{'v8': v8, 'i6': lambda: inline(6, 0.107), 'i4': lambda: inline(4, 0.108), 'bay': bay}[WHAT]()
# ---------------------------------------------------------------- one mesh, one set of maps
t0 = time.time(); bpy.ops.object.select_all(action='DESELECT')
for o in kit.PARTS: o.select_set(True)
bpy.context.view_layer.objects.active = kit.PARTS[0]; bpy.ops.object.join(); ob = bpy.context.object; ob.name = WHAT; me = ob.data; me.calc_loop_triangles(); print('TRIS', WHAT, len(me.loop_triangles), 'parts', len(kit.PARTS))
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.2); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=0.0022, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.view_settings.view_transform = 'Standard'; img = {}; sc.render.bake.margin = 6; sc.render.bake.use_clear = True
def bake(what, kind, samples, linear):
    im = bpy.data.images.new(f'{WHAT}_{what}', SIZE, SIZE); im.colorspace_settings.name = 'Non-Color' if linear else 'sRGB'; img[what] = im; wire_for('bsdf' if what == 'normal' else what); sc.cycles.samples = samples
    for m in kit.MATS.values():
        n = m.node_tree.nodes.get('BAKE') or m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'BAKE'; n.image = im; m.node_tree.nodes.active = n
    bpy.ops.object.bake(type=kind); print('BAKED', what, round(time.time() - t0), 's')
q = 1 if SIZE > 1024 else 2; bake('col', 'EMIT', 5 * q, False); bake('orm', 'EMIT', 6 * q, True); bake('normal', 'NORMAL', 5 * q, True); wire_for('bsdf')
# the baked material: this is what the game sees
fin = bpy.data.materials.new(WHAT); nt = fin.node_tree; bs = nt.nodes['Principled BSDF']; tx = {}
for k, im in img.items(): n = nt.nodes.new('ShaderNodeTexImage'); n.image = im; tx[k] = n
nt.links.new(tx['col'].outputs[0], bs.inputs['Base Color']); s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tx['orm'].outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], bs.inputs['Roughness']); nt.links.new(s.outputs[2], bs.inputs['Metallic']); nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tx['normal'].outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], bs.inputs['Normal'])
grp = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); grp.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat'); g = nt.nodes.new('ShaderNodeGroup'); g.node_tree = grp; nt.links.new(s.outputs[0], g.inputs[0])
me.materials.clear(); me.materials.append(fin); [setattr(p, 'material_index', 0) for p in me.polygons]
out = os.path.join(HERE, '..', '..', 'assets', 'engines', WHAT + '.glb'); bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='JPEG', export_image_quality=88, export_tangents=False, export_yup=True, export_animations=False, export_apply=True); print('WROTE', out, os.path.getsize(out) // 1024, 'KB', round(time.time() - t0), 's')
if PREVIEW:
    sc.render.resolution_x, sc.render.resolution_y = 760, 540; sc.cycles.samples = 14; sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'AgX'; w = bpy.data.worlds.new('w'); sc.world = w; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.62, 0.72, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
    for at, e, z in ((V(2.0, 2.6, 1.6), 260, 1.6), (V(-2.4, 1.6, -0.4), 90, 2.0)): l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = z; o = bpy.data.objects.new('l', l); sc.collection.objects.link(o); o.location = at; o.rotation_euler = (V(0, -0.3, -0.5) - at).to_track_quat('-Z', 'Y').to_euler()
    c = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', c); sc.collection.objects.link(cam); sc.camera = cam; c.lens = 45; mid = V(0, -0.28, 0.68 if WHAT == 'bay' else -0.5)
    for i, p in enumerate([(0.95, 0.85, 0.75), (-0.95, 0.7, 0.35)]): cam.location = V(p[0], p[1], p[2] + (1.15 if WHAT == 'bay' else 0)); cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = os.path.join(HERE, 'renders', f'{WHAT}_{i}.png'); bpy.ops.render.render(write_still=True)
