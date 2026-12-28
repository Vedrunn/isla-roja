"""Four saloons of Havana 1970 for Isla Roja, modelled from photographs and the cars' published dimensions:
  volga     GAZ-21 Volga, third series (1962-70): the Soviet taxi and official car
  alfa      Alfa Romeo 1750 Berlina (1968-72): Alfas were imported into Cuba in 1970
  moskvitch Moskvitch 412 (1967-): the small Soviet family saloon
  chevy     1953 Chevrolet Two-Ten four-door: the pre-revolution American car still on the road

Each is a loft of cross-sections (belt, roof line and widths given as tables along the car) with arches cut out of it and the trim, lamps,
grille, interior and wheels added on top.  They are packed in the format of the game's other cars (carkit.js makeCar).

    D:/Blender/blender.exe -b --factory-startup --python tools/vehicles/sedans1970.py -- [car=volga] [preview] [export]

preview  renders tools/vehicles/renders/<car>_*.png        export  writes src/sedans1970.js (all four; car= is ignored)

Modelling frame: +Y forward, +X right, +Z up, origin on the ground in the middle of the length.  The driver sits on the LEFT (Blender -X).
The game's axes are (x, y, z)game = (-x, z, y)blender.  Paint groups: 0 = body colour, 1 = the second colour (the roof).
"""
import bpy, bmesh, math, os, sys, struct, base64
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import vkit as K

V = Vector
TAU = math.tau
REPO = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT_JS = os.path.join(REPO, 'src', 'sedans1970.js')
RENDERS = os.path.join(HERE, 'renders')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OPT = {a.split('=')[0]: (a.split('=')[1] if '=' in a else True) for a in ARGS}
TUBE = 0.015                   # the steering wheel's rim tube (carkit.js)

# ------------------------------------------------------------------------------------------------ the four cars
# Outlines are traced from photographs.  Tables are [(y, value)] from the tail (negative y) to the nose.
#   W  half width              Z0 underside           ZM height of the widest point     ZS shoulder, where the side turns in
#   XF, ZF the crown of the wing        XH, ZH edge of the hood / boot lid (in the cabin: the foot of the glasshouse)
#   ZC the middle of the hood / boot lid       cab (rear window foot, windscreen foot)
#   ZT the roof line along the middle          XR half width of the roof at its edge
# Side windows and door cuts are outlines in the side view (y, z); the two screens are outlines in the front view (x, z).
CARS = {}

CARS['volga'] = dict(
    R=0.34, axle_f=1.56, axle_r=-1.16, hub_x=0.735, tyre_w=0.17,
    nose=2.38, tail=-2.34,
    W=[(-2.34, 0.76), (-2.2, 0.835), (-1.9, 0.875), (-1.2, 0.90), (1.0, 0.90), (1.7, 0.89), (2.1, 0.865), (2.38, 0.825)],
    Z0=[(-2.34, 0.50), (-2.1, 0.36), (-1.8, 0.28), (1.9, 0.28), (2.15, 0.36), (2.38, 0.46)],
    ZM=[(-2.34, 0.70), (2.38, 0.68)],
    ZS=[(-2.34, 0.86), (-1.5, 0.92), (0.0, 0.91), (1.2, 0.90), (2.0, 0.89), (2.38, 0.87)],
    XF=[(-2.34, 0.67), (-2.0, 0.755), (-1.4, 0.80), (0.9, 0.805), (1.5, 0.73), (2.0, 0.695), (2.38, 0.68)],
    ZF=[(-2.34, 0.945), (-2.0, 1.00), (-1.45, 1.05), (-0.5, 1.062), (0.9, 1.062), (1.4, 1.025), (2.0, 0.99), (2.38, 0.955)],
    XH=[(-2.34, 0.50), (-1.9, 0.62), (-1.45, 0.70), (-1.1, 0.775), (0.9, 0.775), (1.2, 0.60), (1.7, 0.47), (2.38, 0.34)],
    ZH=[(-2.34, 0.93), (-2.0, 1.005), (-1.45, 1.075), (-0.5, 1.068), (0.9, 1.068), (1.15, 1.11), (1.7, 1.085), (2.1, 1.02), (2.38, 0.945)],
    ZC=[(-2.34, 0.945), (-2.11, 1.02), (-1.8, 1.135), (-1.45, 1.19), (-0.5, 1.12), (0.9, 1.12), (1.18, 1.19), (1.64, 1.15), (2.0, 1.10), (2.22, 1.035), (2.38, 0.95)],
    cab=(-1.42, 1.08),
    ZT=[(-1.42, 1.19), (-1.14, 1.455), (-0.89, 1.568), (-0.44, 1.615), (0.07, 1.622), (0.48, 1.578), (0.63, 1.52), (0.84, 1.335), (1.08, 1.15)],
    XR=[(-1.42, 0.62), (-0.9, 0.665), (0.0, 0.695), (0.6, 0.67), (1.08, 0.74)],
    nose_round=0.17, nose_lean=[(0.28, 0.11), (0.5, 0.025), (0.7, 0.0), (0.85, 0.025), (0.95, 0.085), (1.05, 0.19), (1.2, 0.34)],
    fender=([(0.3, -0.75), (0.6, -0.46), (0.85, -0.34), (1.0, -0.42), (1.15, -0.65)], 0.032),
    tail_round=0.12, tail_lean=[(0.28, 0.12), (0.55, 0.03), (0.8, 0.0), (0.95, 0.025), (1.1, 0.09)],
    arch=((0.415, 0.355), (0.40, 0.275)),                      # front, rear: (half length, height above the hub)
    windows=[
        [(-0.015, 1.095), (-0.015, 1.445), (0.47, 1.445), (0.55, 1.41), (0.80, 1.15), (0.78, 1.095)],
        [(-0.125, 1.095), (-0.125, 1.445), (-0.70, 1.445), (-0.87, 1.39), (-0.955, 1.25), (-0.92, 1.095)],
    ],
    ws=[(-0.70, 1.182), (-0.625, 1.455), (-0.32, 1.522), (0.32, 1.522), (0.625, 1.455), (0.70, 1.182), (0.3, 1.198), (-0.3, 1.198)],
    rw=[(-0.61, 1.255), (-0.53, 1.445), (-0.26, 1.50), (0.26, 1.50), (0.53, 1.445), (0.61, 1.255), (0.25, 1.228), (-0.25, 1.228)],
    seams=[
        [(0.965, 1.065), (0.965, 0.47), (0.90, 0.375), (-0.06, 0.375), (-0.06, 1.47)],
        [(-0.06, 0.375), (-0.62, 0.375), (-0.74, 0.47), (-0.955, 0.68), (-0.99, 0.90), (-0.99, 1.065)],
    ],
    handles=[(0.10, 0.99), (-0.85, 0.99)],
    chrome=[([(1.18, 0.375), (-0.60, 0.40)], 0.022)],
    plates=[],
    drip=(0.86, -1.05),
    two_tone=False, roof=None, vent=0.52,
    door=dict(x0=0.6, zf=0.965, zr=-0.06, y0=0.375, top=1.58, max=1.1),
    driver=dict(x=0.43, y=0.90, z=0.10), steer=dict(x=0.43, y=1.05, z=0.50, R=0.21, tilt=0.45),
    paint='#1f7f86', roof_paint='#1f7f86', rim='#d8c278', seat='#8f7a5c', dash='#1d4a50', bench=True, floor=0.40)
CARS['volga']['mirror'] = 1.10

# traced from a side photograph (M-412IE, 1974-76) and the front views of the round-lamp car
CARS['moskvitch'] = dict(
    R=0.29, axle_f=1.38, axle_r=-1.03, hub_x=0.635, tyre_w=0.14,
    nose=2.02, tail=-2.02,
    W=[(-2.02, 0.715), (-1.85, 0.76), (-1.5, 0.775), (1.6, 0.775), (1.9, 0.76), (2.02, 0.735)],
    Z0=[(-2.02, 0.42), (-1.8, 0.31), (-1.5, 0.26), (1.6, 0.26), (1.85, 0.32), (2.02, 0.42)],
    ZM=[(-2.02, 0.62), (2.02, 0.62)],
    ZS=[(-2.02, 0.81), (0.0, 0.81), (2.02, 0.77)],
    XF=[(-2.02, 0.665), (-1.5, 0.715), (0.9, 0.715), (2.02, 0.665)],
    ZF=[(-2.02, 0.935), (-1.7, 0.955), (-1.0, 0.945), (-0.2, 0.94), (0.8, 0.93), (1.4, 0.915), (1.85, 0.875), (2.02, 0.83)],
    XH=[(-2.02, 0.50), (-1.4, 0.62), (-1.0, 0.68), (0.8, 0.68), (1.1, 0.58), (2.02, 0.52)],
    ZH=[(-2.02, 0.91), (-1.3, 0.95), (-0.2, 0.945), (0.9, 0.94), (1.4, 0.95), (1.85, 0.89), (2.02, 0.82)],
    ZC=[(-2.02, 0.92), (-1.76, 0.97), (-1.31, 1.03), (-0.5, 1.0), (0.9, 1.03), (1.4, 1.0), (1.85, 0.92), (2.02, 0.83)],
    cab=(-1.27, 0.90),
    ZT=[(-1.27, 1.045), (-0.96, 1.37), (-0.63, 1.462), (-0.23, 1.493), (0.18, 1.49), (0.50, 1.448), (0.64, 1.385), (0.90, 1.035)],
    XR=[(-1.27, 0.60), (-0.9, 0.59), (0.0, 0.625), (0.5, 0.605), (0.9, 0.66)],
    nose_round=0.06, nose_lean=[(0.26, 0.09), (0.5, 0.0), (0.8, 0.0), (0.9, 0.035), (1.05, 0.11)],
    tail_round=0.06, tail_lean=[(0.26, 0.10), (0.5, 0.02), (0.8, 0.0), (0.95, 0.02), (1.05, 0.05)],
    arch=((0.375, 0.31), (0.375, 0.275)),
    windows=[
        [(-0.085, 0.965), (-0.08, 1.33), (0.44, 1.33), (0.50, 1.29), (0.645, 0.985), (0.62, 0.965)],
        [(-0.145, 0.975), (-0.145, 1.335), (-0.62, 1.325), (-0.79, 1.22), (-0.945, 0.985)],
    ],
    ws=[(-0.645, 1.065), (-0.575, 1.35), (-0.45, 1.395), (0.45, 1.395), (0.575, 1.35), (0.645, 1.065), (0.3, 1.055), (-0.3, 1.055)],
    rw=[(-0.57, 1.065), (-0.52, 1.325), (-0.40, 1.36), (0.40, 1.36), (0.52, 1.325), (0.57, 1.065), (0.25, 1.05), (-0.25, 1.05)],
    seams=[
        [(0.74, 0.935), (0.73, 0.33), (-0.115, 0.31), (-0.115, 1.36)],
        [(-0.115, 0.31), (-0.68, 0.31), (-0.81, 0.50), (-0.98, 0.66), (-1.01, 0.945)],
    ],
    handles=[(0.02, 0.89), (-0.86, 0.90)],
    chrome=[([(0.92, 0.28), (-0.62, 0.28)], 0.018)],
    plates=[], drip=(0.54, -0.98), mirror=0.99, vent=0.42,
    two_tone=False,
    door=dict(x0=0.55, zf=0.74, zr=-0.115, y0=0.32, top=1.45, max=1.1),
    driver=dict(x=0.36, y=0.79, z=-0.16), steer=dict(x=0.36, y=0.94, z=0.22, R=0.20, tilt=0.45),
    paint='#5b86c4', roof_paint='#5b86c4', rim='#c9ccd0', seat='#4d4f55', dash='#24262a', bench=True, floor=0.37)

# traced from a side photograph of a 1953 four-door, corrected for its perspective
CARS['chevy'] = dict(
    R=0.36, axle_f=1.63, axle_r=-1.29, hub_x=0.775, tyre_w=0.18,
    nose=2.40, tail=-2.40,
    W=[(-2.40, 0.72), (-2.2, 0.85), (-1.8, 0.935), (-1.0, 0.95), (0.6, 0.925), (1.7, 0.94), (2.1, 0.925), (2.40, 0.84)],
    Z0=[(-2.40, 0.56), (-2.1, 0.38), (-1.8, 0.30), (1.9, 0.30), (2.15, 0.38), (2.40, 0.52)],
    ZM=[(-2.40, 0.74), (2.40, 0.72)],
    ZS=[(-2.40, 0.85), (-1.5, 0.98), (0.0, 0.95), (1.2, 0.97), (2.0, 0.97), (2.40, 0.90)],
    XF=[(-2.40, 0.67), (-2.0, 0.79), (-1.5, 0.845), (-0.5, 0.85), (1.0, 0.84), (1.6, 0.745), (2.1, 0.72), (2.40, 0.70)],
    ZF=[(-2.40, 0.89), (-2.2, 1.02), (-1.8, 1.10), (-1.0, 1.11), (0.0, 1.095), (0.9, 1.115), (1.6, 1.105), (2.1, 1.065), (2.40, 0.965)],
    XH=[(-2.40, 0.45), (-1.9, 0.62), (-1.5, 0.72), (-1.0, 0.80), (0.8, 0.80), (1.2, 0.62), (2.0, 0.50), (2.40, 0.38)],
    ZH=[(-2.40, 0.87), (-2.0, 1.08), (-1.6, 1.13), (-0.5, 1.115), (0.9, 1.12), (1.2, 1.155), (1.7, 1.14), (2.1, 1.08), (2.40, 0.95)],
    ZC=[(-2.40, 0.89), (-2.23, 1.02), (-1.91, 1.16), (-1.58, 1.21), (-0.5, 1.17), (0.85, 1.215), (1.1, 1.22), (1.44, 1.19), (2.02, 1.10), (2.40, 0.95)],
    cab=(-1.58, 0.85),
    ZT=[(-1.58, 1.215), (-1.06, 1.46), (-0.88, 1.545), (-0.57, 1.62), (-0.14, 1.645), (0.31, 1.595), (0.49, 1.50), (0.85, 1.215)],
    XR=[(-1.58, 0.62), (-0.9, 0.68), (0.0, 0.72), (0.5, 0.69), (0.85, 0.76)],
    nose_round=0.22, nose_lean=[(0.3, 0.10), (0.55, 0.02), (0.75, 0.0), (0.95, 0.03), (1.05, 0.085), (1.2, 0.19)],
    tail_round=0.18, tail_lean=[(0.3, 0.10), (0.6, 0.02), (0.85, 0.0), (1.0, 0.05), (1.15, 0.14)],
    arch=((0.435, 0.36), (0.43, 0.29)),
    fender=([(0.3, -0.80), (0.5, -0.52), (0.7, -0.36), (0.95, -0.55), (1.15, -0.75)], 0.04),
    windows=[
        [(-0.075, 1.145), (-0.07, 1.455), (0.44, 1.455), (0.52, 1.41), (0.725, 1.165), (0.66, 1.14)],
        [(-0.18, 1.14), (-0.18, 1.445), (-0.72, 1.43), (-0.93, 1.355), (-0.96, 1.13)],
    ],
    ws=[(-0.74, 1.245), (-0.665, 1.47), (-0.36, 1.54), (0.36, 1.54), (0.665, 1.47), (0.74, 1.245), (0.3, 1.25), (-0.3, 1.25)],
    rw=[(-0.63, 1.275), (-0.53, 1.45), (-0.26, 1.495), (0.26, 1.495), (0.53, 1.45), (0.63, 1.275), (0.25, 1.25), (-0.25, 1.25)],
    seams=[
        [(0.93, 1.11), (0.93, 0.41), (0.86, 0.33), (-0.125, 0.33), (-0.125, 1.47)],
        [(-0.125, 0.33), (-0.64, 0.33), (-0.83, 0.50), (-1.0, 0.72), (-1.02, 1.11)],
    ],
    handles=[(0.03, 1.02), (-0.86, 1.02)],
    chrome=[([(2.16, 0.74), (0.92, 0.74), (-0.06, 0.72), (-0.35, 0.72)], 0.017), ([(-0.35, 0.71), (-0.99, 0.66), (-2.16, 0.69)], 0.017),
            ([(1.24, 0.31), (-0.64, 0.32)], 0.016)],
    plates=[], drip=(0.52, -1.02), mirror=1.17, vent=0.45,
    two_tone=True,
    door=dict(x0=0.6, zf=0.93, zr=-0.125, y0=0.33, top=1.58, max=1.1),
    driver=dict(x=0.44, y=0.93, z=0.14), steer=dict(x=0.44, y=1.08, z=0.54, R=0.215, tilt=0.45),
    paint='#7fa9c4', roof_paint='#efece2', rim='#7fa9c4', seat='#7e8d96', dash='#3a434a', bench=True, floor=0.42)

# the Alfa: traced from a side photograph (short nose, long tail) and checked against three-quarter views
CARS['alfa'] = dict(
    R=0.31, axle_f=1.66, axle_r=-0.91, hub_x=0.655, tyre_w=0.155,
    nose=2.17, tail=-2.19,
    W=[(-2.19, 0.73), (-2.05, 0.77), (-1.6, 0.785), (1.6, 0.785), (2.0, 0.772), (2.17, 0.748)],
    Z0=[(-2.19, 0.44), (-1.95, 0.31), (-1.6, 0.25), (1.8, 0.25), (2.0, 0.29), (2.17, 0.39)],
    ZM=[(-2.19, 0.66), (2.17, 0.60)],
    ZS=[(-2.19, 0.84), (0.0, 0.86), (2.17, 0.73)],
    XF=[(-2.19, 0.705), (-1.5, 0.735), (1.0, 0.735), (2.17, 0.70)],
    ZF=[(-2.19, 0.915), (-1.5, 0.955), (0.0, 0.945), (0.9, 0.94), (1.3, 0.918), (1.7, 0.87), (2.0, 0.805), (2.17, 0.765)],
    XH=[(-2.19, 0.56), (-1.4, 0.65), (-1.0, 0.69), (1.15, 0.69), (1.5, 0.62), (2.17, 0.56)],
    ZH=[(-2.19, 0.92), (-1.4, 0.975), (0.0, 0.955), (0.9, 0.95), (1.25, 0.955), (1.6, 0.89), (2.17, 0.755)],
    ZC=[(-2.19, 0.93), (-1.9, 0.99), (-1.36, 1.02), (-0.5, 1.0), (0.9, 1.01), (1.22, 1.015), (1.5, 0.945), (2.0, 0.825), (2.17, 0.775)],
    cab=(-1.36, 1.22),
    ZT=[(-1.36, 1.02), (-1.08, 1.29), (-0.9, 1.395), (-0.2, 1.437), (0.40, 1.42), (0.65, 1.38), (0.90, 1.23), (1.22, 1.012)],
    XR=[(-1.36, 0.60), (-0.9, 0.60), (0.0, 0.635), (0.7, 0.62), (1.22, 0.67)],
    nose_round=0.05, nose_lean=[(0.26, 0.08), (0.5, 0.0), (0.68, 0.0), (0.77, 0.045), (0.9, 0.13)],
    tail_round=0.06, tail_lean=[(0.26, 0.10), (0.5, 0.02), (0.75, 0.0), (0.9, 0.015), (1.0, 0.04)],
    arch=((0.375, 0.34), (0.40, 0.285)),
    windows=[
        [(0.19, 0.975), (0.19, 1.325), (0.59, 1.325), (0.68, 1.285), (0.91, 1.0), (0.86, 0.975)],
        [(0.11, 0.975), (0.11, 1.325), (-0.48, 1.315), (-0.58, 1.25), (-0.68, 0.975)],
    ],
    ws=[(-0.655, 1.062), (-0.595, 1.31), (-0.45, 1.357), (0.45, 1.357), (0.595, 1.31), (0.655, 1.062), (0.3, 1.05), (-0.3, 1.05)],
    rw=[(-0.58, 1.06), (-0.53, 1.29), (-0.40, 1.325), (0.40, 1.325), (0.53, 1.29), (0.58, 1.06), (0.25, 1.048), (-0.25, 1.048)],
    seams=[
        [(1.07, 0.94), (1.07, 0.35), (1.02, 0.32), (0.15, 0.32), (0.15, 1.35)],
        [(0.15, 0.32), (-0.44, 0.32), (-0.57, 0.50), (-0.72, 0.66), (-0.75, 0.95)],
    ],
    handles=[(0.29, 0.89), (-0.56, 0.89)],
    chrome=[([(1.23, 0.30), (-0.48, 0.30)], 0.018)],
    plates=[], drip=(0.70, -1.02), mirror=1.0, vent=0.63,
    two_tone=False,
    door=dict(x0=0.55, zf=1.07, zr=0.15, y0=0.32, top=1.40, max=1.1),
    driver=dict(x=0.37, y=0.76, z=0.35), steer=dict(x=0.37, y=0.91, z=0.73, R=0.20, tilt=0.45),
    paint='#8b1a1f', roof_paint='#8b1a1f', rim='#b9bec4', seat='#6b3a24', dash='#17181a', bench=False, floor=0.34)

# ------------------------------------------------------------------------------------------------ materials
# name -> (draw group, colour). Groups (carkit.js): 0 paint, 1 second paint, 2 matte, 3 chrome, 4 glass, 5 head lamp, 6 tail lamp, 10 plate
GROUP = {}
PALETTE = []


def M(name, group, hexcol, **kw):
    GROUP[name] = (group, hexcol)
    return K.mat(name, hexcol, **kw)


def make_materials(C):
    GROUP.clear()
    PALETTE.clear()
    M('paint', 0, C['paint'], rough=0.28, metal=0.1)
    M('paint2', 1, C['roof_paint'], rough=0.28, metal=0.1)
    for name in ('paint', 'paint2'):
        b = K.MATS[name].node_tree.nodes['Principled BSDF']
        b.inputs['Coat Weight'].default_value = 1.0
        b.inputs['Coat Roughness'].default_value = 0.04
        b.inputs['Roughness'].default_value = 0.42
    M('chrome', 3, '#e4e6e8', rough=0.12, metal=1.0)
    M('reflector', 3, '#c8ccd0', rough=0.15, metal=1.0)
    M('glass', 4, '#2b4652', rough=0.05, alpha=0.3)
    M('tyre', 2, '#141414', rough=0.9)
    M('white', 2, '#e9e6da', rough=0.7)
    M('rim', 2, C['rim'], rough=0.35, metal=0.3)
    M('black', 2, '#101214', rough=0.7)
    M('seam', 2, '#4a433b', rough=0.8)       # the gaps round doors and lids: soft, as a thin dark line breaks into dashes on screen
    M('underbody', 2, '#17130f', rough=0.95)
    M('headliner', 2, '#cdbf9f', rough=0.9)
    M('dial', 2, '#e6e2d2', rough=0.5)
    M('badge', 2, '#a3161c', rough=0.3)
    M('arch', 2, '#0d0d0e', rough=0.95)
    M('floor', 2, '#2e2a26', rough=0.95)
    M('seat', 2, C['seat'], rough=0.6)
    M('trim', 2, '#77695a', rough=0.7)
    M('dash', 2, C['dash'], rough=0.5)
    M('amber', 2, '#e8981c', rough=0.3, emit='#e07a00', emit_strength=0.6)
    M('head', 5, '#fff6d0', rough=0.1, emit='#ffe9a0', emit_strength=0.25)
    M('tail', 6, '#b01818', rough=0.2, emit='#ff1c1c', emit_strength=1.0)
    M('plate', 10, '#ecece4', rough=0.5)


# ------------------------------------------------------------------------------------------------ curves
def pchip(tab):
    xs = [t[0] for t in tab]
    ys = [t[1] for t in tab]
    n = len(xs)
    h = [xs[i + 1] - xs[i] for i in range(n - 1)]
    d = [(ys[i + 1] - ys[i]) / h[i] for i in range(n - 1)]
    m = [d[0]] + [0.0] * (n - 2) + [d[-1]]
    for i in range(1, n - 1):
        if d[i - 1] * d[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])

    def f(x):
        x = min(max(x, xs[0]), xs[-1])
        i = max(0, min(n - 2, next((k for k in range(n - 1) if x <= xs[k + 1]), n - 2)))
        t = (x - xs[i]) / h[i]
        t2, t3 = t * t, t * t * t
        return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1]
    return f


def cr(p0, p1, p2, p3, t, alpha=0.5):
    """Centripetal Catmull-Rom between p1 and p2 (2D tuples)."""
    def kn(a, b):
        return max(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** (alpha / 2), 1e-4)
    t1 = kn(p0, p1)
    t2 = t1 + kn(p1, p2)
    t3 = t2 + kn(p2, p3)
    tt = t1 + (t2 - t1) * t

    def lerp(a, b, ta, tb):
        k = (tt - ta) / (tb - ta)
        return (a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)
    a1, a2, a3 = lerp(p0, p1, 0.0, t1), lerp(p1, p2, t1, t2), lerp(p2, p3, t2, t3)
    b1, b2 = lerp(a1, a2, 0.0, t2), lerp(a2, a3, t1, t3)
    return lerp(b1, b2, t1, t2)


def smooth01(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------------------------------------ helpers for trim
class Skin:
    def __init__(self, ob):
        self.bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())

    def ray(self, origin, direction, dist=9.0):
        hit = self.bvh.ray_cast(V(origin), V(direction).normalized(), dist)
        return hit if hit[0] is not None else None

    def lift(self, pts, d=0.004):
        out = []
        for p in pts:
            loc, nor, _, _ = self.bvh.find_nearest(p)
            out.append(loc + nor * d)
        return out

    def front(self, x, z, default):
        h = self.ray((x, 4.0, z), (0, -1, 0))
        return h[0].y if h else default

    def rear(self, x, z, default):
        h = self.ray((x, -4.0, z), (0, 1, 0))
        return h[0].y if h else default

    def side(self, s, y, z):
        h = self.ray((2.0 * s, y, z), (-s, 0, 0))
        return h[0] if h else None


def tag(ob, lod='both'):
    ob['lod'] = lod
    return ob


def thin(pts, step=0.07):
    out = [V(pts[0])]
    for p in pts[1:-1]:
        if (V(p) - out[-1]).length >= step:
            out.append(V(p))
    out.append(V(pts[-1]))
    return out


def straighten(pts, tol):
    """The fewest of the points that keep the line within `tol` of where it ran (Ramer-Douglas-Peucker): a straight stretch needs only its ends."""
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    ab = b - a
    far, at = -1.0, 0
    for i in range(1, len(pts) - 1):
        u = max(0.0, min(1.0, (pts[i] - a).dot(ab) / ab.length_squared)) if ab.length_squared > 1e-12 else 0.0
        d = (pts[i] - (a + ab * u)).length
        if d > far:
            far, at = d, i
    if far <= tol:
        return [a, b]
    return straighten(pts[:at + 1], tol)[:-1] + straighten(pts[at:], tol)


def tube_mesh(name, pts, r, mat, sides=5, lod='near'):
    """A lean round pipe along the points. (Every one of them is a ring of triangles in every car in the street: no more than the line needs.)"""
    pts = straighten([V(p) for p in pts], 0.0025)
    if r < 0.01:
        sides = 3
    bm = bmesh.new()
    rows = []
    n = len(pts)
    for i, p in enumerate(pts):
        T = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
        ref = V((0, 0, 1)) if abs(T.z) < 0.9 else V((1, 0, 0))
        U = T.cross(ref).normalized()
        W = T.cross(U).normalized()
        rows.append([bm.verts.new(p + (U * math.cos(TAU * k / sides) + W * math.sin(TAU * k / sides)) * r) for k in range(sides)])
    for i in range(n - 1):
        for k in range(sides):
            bm.faces.new([rows[i][k], rows[i][(k + 1) % sides], rows[i + 1][(k + 1) % sides], rows[i + 1][k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return tag(K.finish(name, bm, K.MATS[mat], smooth=True, sharp=80), lod)


def trim(name, pts, r, mat, skin, d=0.004, closed=False, lod='near'):
    pts = skin.lift(pts, d) if skin else [V(p) for p in pts]
    if closed:
        pts = pts + [pts[0]]
    return tube_mesh(name, thin(pts), r, mat, sides=4 if r < 0.008 else 5, lod=lod)


def revolve(name, prof, segs, mat, ref_a=None, toward=False, smooth_angle=50):
    """Revolve a profile [(a, r)] about the local Y axis. An open profile is turned so its normals point away from (0, ref_a, 0) (or towards it)."""
    bm = bmesh.new()
    rows = [[bm.verts.new((r * math.cos(TAU * k / segs), a, r * math.sin(TAU * k / segs))) for k in range(segs)] for (a, r) in prof]
    for i in range(len(prof) - 1):
        for k in range(segs):
            bm.faces.new([rows[i][k], rows[i][(k + 1) % segs], rows[i + 1][(k + 1) % segs], rows[i + 1][k]])
    if ref_a is None:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    else:
        bm.normal_update()
        ref = V((0, ref_a, 0))
        score = sum(f.normal.dot(f.calc_center_median() - ref) * f.calc_area() for f in bm.faces)
        if (score < 0) != toward:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return K.finish(name, bm, K.MATS[mat], smooth=True, sharp=smooth_angle)


def put_on(ob, p, n=(0, 1, 0), lod='both'):
    ob.rotation_euler = V(n).normalized().to_track_quat('Y', 'Z').to_euler()
    ob.location = p
    return tag(ob, lod)


def box(name, size, loc, mat, bev=0.01, rot=(0, 0, 0), lod='near'):
    return tag(K.box(name, size, loc, K.MATS[mat], bev=bev, bsegs=1 if max(size) < 0.2 else 2, rot=rot), lod)


def blade(name, pts, h, t, mat, lod='both'):
    """A chrome bumper blade swept along `pts`, t thick, h high, bowed out a little."""
    prof = [(0.0, -h / 2), (t * 0.75, -h * 0.47), (t, -h * 0.24), (t * 1.08, 0.0), (t, h * 0.24), (t * 0.75, h * 0.47), (0.0, h / 2)]
    bm = bmesh.new()
    rows = []
    n = len(pts)
    for i, p in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(n - 1, i + 1)]
        T = V((b.x - a.x, b.y - a.y, 0)).normalized()
        N = V((T.y, -T.x, 0))
        if N.dot(V((p.x, p.y, 0))) < 0:
            N = -N
        rows.append([bm.verts.new(p + N * nn + V((0, 0, zz))) for (nn, zz) in prof])
    for i in range(n - 1):
        for j in range(len(prof) - 1):
            bm.faces.new([rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]])
    bm.faces.new(rows[0][::-1])
    bm.faces.new(rows[-1])
    bm.normal_update()
    if sum(f.normal.dot(f.calc_center_median() - V((0, 0, f.calc_center_median().z))) * f.calc_area() for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return tag(K.finish(name, bm, K.MATS[mat], smooth=True, sharp=55), lod)


def bumper(name, end, sign, half, z, h, t, wrap=0.34):
    """A wrap-round bumper at the nose (sign +1) or tail (-1); `end` is where the body ends."""
    pts = [(-half, end - sign * wrap), (-half - 0.004, end - sign * wrap * 0.45), (-half + 0.004, end - sign * 0.07), (-half + 0.05, end + sign * 0.012),
           (-half + 0.16, end + sign * 0.038), (-half * 0.4, end + sign * 0.05), (0.0, end + sign * 0.056)]
    pts = pts + [(-x, y) for (x, y) in reversed(pts[:-1])]
    return blade(name, [V((x, y, z)) for (x, y) in pts], h, t, 'chrome')


def overrider(x, y, z, sign, h=0.17, r=0.034, bullet=False):
    if bullet:
        ob = revolve('bullet', [(-0.05, 0.055), (0.03, 0.052), (0.08, 0.036), (0.11, 0.015), (0.118, 0.0)], 14, 'chrome', ref_a=-0.4)
        put_on(ob, V((x, y, z)), (0, sign, 0), 'both')
    else:
        box('overrider', (r * 1.6, 0.06, h), (x, y + sign * 0.02, z + 0.02), 'chrome', bev=0.022)


def headlamp(skin, x, z, r, default_y):
    y = skin.front(x, z, default_y)
    p = V((x, max(y, default_y), z))
    bez = revolve('hl_bezel', [(-0.04, r * 1.2), (0.0, r * 1.26), (0.022, r * 1.21), (0.034, r * 1.08), (0.03, r * 1.0), (0.0, r * 1.0), (-0.04, r * 1.0)], 24, 'chrome')
    bowl = revolve('hl_bowl', [(0.022, r), (0.006, r * 0.9), (-0.012, r * 0.66), (-0.02, 0.0)], 24, 'reflector', ref_a=1.0, toward=True)
    bulb = revolve('hl_bulb', [(-0.012, r * 0.2), (0.0, r * 0.13), (0.006, 0.0)], 12, 'head', ref_a=-0.5)
    glass = revolve('hl_glass', [(0.03, r * 1.0), (0.048, r * 0.78), (0.062, r * 0.42), (0.067, 0.0)], 24, 'glass', ref_a=-0.3)
    for k in range(-4, 5):                                             # the flutes of the lens
        u = k * 0.2 * r
        half = math.sqrt(max((r * 0.93) ** 2 - u * u, 0.0))
        pts = []
        for i in range(7):
            v = -half + half * i / 3
            q = min(1.0, math.hypot(u, v) / r)
            pts.append(p + V((u, 0.031 + 0.036 * (1 - q ** 2), v)))
        tube_mesh('hl_flute', pts, 0.0016, 'reflector', sides=3)
    far_lens = revolve('hl_far', [(0.028, r * 1.15), (0.04, 0.0)], 8, 'head', ref_a=-0.5)
    far_lens.hide_render = True
    for ob, lod in ((bez, 'near'), (bowl, 'near'), (bulb, 'near'), (glass, 'near'), (far_lens, 'far')):
        put_on(ob, p, (0, 1, 0), lod)


def pod(x, y, z, r, length=0.45):
    """The rounded front of a wing that carries a headlamp."""
    ob = revolve('pod', [(-length, r * 0.25), (-length * 0.6, r * 0.78), (-length * 0.25, r * 0.96), (-0.04, r), (0.0, r * 0.93), (0.004, r * 0.7)], 24, 'paint', ref_a=-length * 0.5)
    put_on(ob, V((x, y, z)), (0, 1, 0), 'near')
    low = revolve('pod_far', [(-length, r * 0.25), (-length * 0.35, r * 0.94), (0.0, r * 0.9)], 8, 'paint', ref_a=-length * 0.5)
    low.hide_render = True
    put_on(low, V((x, y, z)), (0, 1, 0), 'far')


def round_lamp(x, y, z, r, mat, sign=1, lod='near'):
    rim = revolve('lamp_rim', [(-0.01, r * 1.25), (0.008, r * 1.28), (0.014, r * 1.1), (0.008, r), (-0.01, r), (-0.01, r * 1.25)], 16, 'chrome')
    lens = revolve('lamp_lens', [(0.008, r), (0.02, r * 0.7), (0.025, 0.0)], 16, mat, ref_a=-0.2)
    put_on(rim, V((x, y, z)), (0, sign, 0), lod)
    put_on(lens, V((x, y, z)), (0, sign, 0), lod)


def plate(name, y, z, front):
    w, h = 0.38, 0.11
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in ((-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2))]
    f = bm.faces.new(vs if not front else vs[::-1])
    uv = bm.loops.layers.uv.new('UVMap')
    for loop in f.loops:
        px, _, pz = loop.vert.co
        u = (0.5 - px / w) if front else (0.5 + px / w)
        loop[uv].uv = (u, 0.5 - pz / h)
    ob = K.finish(name, bm, K.MATS['plate'], loc=(0, y, z), smooth=False)
    tag(ob, 'both')
    box(name + '_back', (w + 0.014, 0.008, h + 0.014), (0, y - 0.006 if front else y + 0.006, z), 'black', bev=0.004)


def frame_loop(skin, y, x0, x1, z0, z1, r, mat, round_=0.06, d=0.012):
    """A rounded rectangle of pipe standing on the nose at height z0..z1."""
    pts = [(x0 + round_, z0), (x1 - round_, z0), (x1, z0 + round_), (x1, z1 - round_), (x1 - round_, z1), (x0 + round_, z1), (x0, z1 - round_), (x0, z0 + round_)]
    pts = [V((x, y + d, z)) for (x, z) in pts]
    tube_mesh('frame', pts + [pts[0]], r, mat, sides=6, lod='both')


def flat_panel(y, x0, x1, z0, z1, mat, lod='both'):
    box('panel', (x1 - x0, 0.012, z1 - z0), ((x0 + x1) / 2, y, (z0 + z1) / 2), mat, bev=0.0, lod=lod)


# ------------------------------------------------------------------------------------------------ the body
def catmull(P, subs):
    """A smooth line through the 2D points P, subs[i] pieces in span i; also the span number of each piece and where each span starts."""
    Q = [(2 * P[0][0] - P[1][0], P[1][1])] + P + [(-P[-2][0], P[-2][1])]
    pts, lab, start = [], [], []
    for s in range(len(P) - 1):
        start.append(len(pts))
        for k in range(subs[s]):
            pts.append(cr(Q[s], Q[s + 1], Q[s + 2], Q[s + 3], k / subs[s]))
            lab.append(s)
    start.append(len(pts))
    pts.append(P[-1])
    return pts, lab, start


TABLES = ('W', 'Z0', 'ZM', 'ZS', 'XF', 'ZF', 'XH', 'ZH', 'ZC', 'ZT', 'XR')


class Shape:
    def __init__(self, C):
        self.C = C
        for k in TABLES:
            setattr(self, k, pchip(C[k]))
        self.lean_f, self.lean_r = pchip(C['nose_lean']), pchip(C['tail_lean'])

    # spans: 0 1 2 underside and rocker, 3 4 5 the side, 6 to the wing crown, 7 the groove, 8 to the hood edge, 9 10 the hood
    def lower(self, y, subs):
        w, z0, zm, zs, xf, zf, xh, zh, zc = [getattr(self, k)(y) for k in TABLES[:9]]
        xf = min(xf, w - 0.04)
        xh = min(xh, xf - 0.02)
        cab_r, cab_f = self.C['cab']
        hood = 1.0 - smooth01((cab_f + 0.1 - y) / 0.2) * smooth01((y - cab_r + 0.1) / 0.2)
        # no groove at the two ends: the end caps are rings shrunk about the middle, and a groove would fold them over
        dip = (0.012 + 0.028 * hood) * smooth01((min(self.C['nose'] - y, y - self.C['tail']) - 0.02) / 0.35)
        P = [(0.0, z0), (0.55 * w, z0), (0.90 * w, z0 + 0.012), (0.975 * w, z0 + 0.085), (w, zm), (0.992 * w, 0.5 * (zm + zs)), (0.965 * w, zs),
             (xf, zf), (0.55 * xf + 0.45 * xh, min(zf, zh) - dip), (xh, zh), (0.6 * xh, zh + 0.82 * (zc - zh)), (0.0, zc)]
        if 'fender' in self.C:
            edge, amount = self.C['fender']
            tail = self.C['tail']
            for i in (2, 3, 4, 5, 6):
                x, z = P[i]
                k = smooth01((pchip(edge)(z) - y) / 0.09) * smooth01((y - tail - 0.05) / 0.35)
                P[i] = (x + amount * k * (0.45 if i == 6 else 1.0), z)
        return catmull(P, subs)

    def upper(self, y, subs):
        xb, zb, zt, xr = self.XH(y), self.ZH(y) - 0.004, self.ZT(y), self.XR(y)
        h = max(zt - zb, 0.004)
        xb = min(xb, self.XF(y) - 0.02)
        xr = min(xr, xb - 0.005)
        P = [(xb, zb), (xb + (xr - xb) * 0.42, zb + 0.46 * h), (xr, zb + 0.80 * h), (xr * 0.91, zb + 0.925 * h), (xr * 0.62, zb + 0.985 * h), (0.0, zb + h)]
        return catmull(P, subs)

    def warp(self, x, y, z):
        """The plan and side curve of the two ends: corners pulled back, the face leaning."""
        C = self.C
        for end, sign, rnd, lean in ((C['nose'], 1, C['nose_round'], self.lean_f), (C['tail'], -1, C['tail_round'], self.lean_r)):
            k = smooth01((sign * (y - end) + 0.55) / 0.55)
            if k > 0:
                y -= sign * k * (rnd * min(1.0, abs(x) / self.W(end)) ** 2.6 + lean(z))
        return y


def stations(a, b, step, ends=0.0):
    ys, y = [], a
    while y > b + 1e-6:
        ys.append(round(y, 4))
        y -= step * (0.45 if ends and (a - y < ends or y - b < ends) else 1.0)
    if ys[-1] - b < step * 0.3:
        ys.pop()
    return ys + [round(b, 4)]


def lower_shell(C, S, far):
    subs = [1] * 11 if far else [1, 1, 2, 2, 2, 2, 3, 2, 2, 2, 3]
    ys = stations(C['nose'], C['tail'], 0.34 if far else 0.11, ends=0.0 if far else 0.3)
    bm = bmesh.new()

    def ring(y, scale=1.0):
        half, _, _ = S.lower(y, subs)
        full = half + [(-x, z) for (x, z) in reversed(half[1:-1])]
        zmid = 0.5 * (S.Z0(y) + S.ZC(y))
        return [bm.verts.new((x * scale, y, zmid + (z - zmid) * scale)) for (x, z) in full]
    scales = (0.4,) if far else (0.93, 0.82, 0.66, 0.48, 0.28, 0.1)
    rows = [ring(ys[0], s) for s in reversed(scales)] + [ring(y) for y in ys] + [ring(ys[-1], s) for s in scales]
    n = len(rows[0])
    for i in range(len(rows) - 1):
        for j in range(n):
            k = (j + 1) % n
            bm.faces.new([rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]])
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1][::-1])
    # the underside is the loft's two bottom spans along the body (not the end caps, whose lower part is the painted valance)
    under = subs[0] + subs[1]
    bm.faces.ensure_lookup_table()
    for i in range(len(scales), len(scales) + len(ys) - 1):
        for j in range(n):
            if min(j, n - 1 - j) < under:
                bm.faces[i * n + j].material_index = 1
    for v in bm.verts:
        v.co.y = S.warp(v.co.x, v.co.y, v.co.z)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return K.finish('lower' + ('_far' if far else ''), bm, [K.MATS['paint'], K.MATS['underbody']], smooth=True, sharp=48)


def arch_cut(C, ob):
    bm = bmesh.new()
    for ax, (rl, rh) in zip((C['axle_f'], C['axle_r']), C['arch']):
        for s in (1, -1):
            made = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=28, radius1=1.0, radius2=1.0, depth=0.5,
                                         matrix=Matrix.Translation((s * (C['hub_x'] + 0.10), ax, C['R'])) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
            for v in made['verts']:
                v.co.y = ax + (v.co.y - ax) * rl
                v.co.z = C['R'] + (v.co.z - C['R']) * rh
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    cut = K.finish('arch_cut', bm, K.MATS['arch'], smooth=False)
    md = ob.modifiers.new('arches', 'BOOLEAN')
    md.operation = 'DIFFERENCE'
    md.operand_type = 'OBJECT'
    md.object = cut
    md.solver = 'EXACT'
    md.material_mode = 'TRANSFER'
    apply_mods_keep(ob)
    bpy.data.objects.remove(cut)


def apply_mods_keep(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)


def cabin_range(C):
    cab_r, cab_f = C['cab']
    return cab_r + 0.16, cab_f - 0.16


def open_cabin(C, S, ob):
    """Take the top off the body between the two screens, inside the foot of the glasshouse: the interior lives below."""
    lo, hi = cabin_range(C)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for y in (lo, hi):
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(0, y, 0), plane_no=(0, 1, 0), dist=1e-5)
    gone = []
    for f in bm.faces:
        c = f.calc_center_median()
        if lo < c.y < hi and abs(c.x) < S.XH(c.y) - 0.004 and c.z > S.Z0(c.y) + 0.35:
            gone.append(f)
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bm.to_mesh(ob.data)
    bm.free()


def glasshouse(C, S, far):
    subs = [1] * 5 if far else [3, 3, 2, 2, 3]
    cab_r, cab_f = C['cab']
    ys = stations(cab_f, cab_r, 0.20 if far else 0.085)
    bm = bmesh.new()
    rows = []
    for y in ys:
        half, _, _ = S.upper(y, subs)
        full = half + [(-x, z) for (x, z) in reversed(half[:-1])]
        row = []
        low, top = full[0][1], S.ZT(y)
        for j, (x, z) in enumerate(full):
            # the screens wrap round: their corners sit further back (windscreen) and forward (rear window) than their middles
            k = min(1.0, abs(x) / max(S.XH(y), 0.01)) ** 2.4
            yy = y - 0.15 * k * smooth01((y - (cab_f - 0.75)) / 0.75) + 0.12 * k * smooth01(((cab_r + 0.65) - y) / 0.65)
            # a swept corner must still stand on the body where it now is: its foot takes that place's width and height
            foot = max(0.0, 1.0 - (z - low) / max(top - low, 0.004))
            if foot > 0 and abs(yy - y) > 1e-4:
                half2 = S.upper(yy, subs)[0]
                x2, z2 = (half2 + [(-a, c) for (a, c) in reversed(half2[:-1])])[j]
                x, z = x + (x2 - x) * foot, z + (z2 - z) * foot
            row.append(bm.verts.new((x, yy, z)))
        rows.append(row)
    for i in range(len(rows) - 1):
        for j in range(len(rows[0]) - 1):
            bm.faces.new([rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]])
    # a skirt down into the body from both ends, so there is no slot under either screen
    for row, first in ((rows[0], True), (rows[-1], False)):
        skirt = [bm.verts.new((v.co.x, v.co.y, v.co.z - 0.13)) for v in row]
        above, below = (skirt, row) if first else (row, skirt)
        for j in range(len(row) - 1):
            bm.faces.new([above[j], above[j + 1], below[j + 1], below[j]])
    bm.normal_update()
    if sum((f.normal.z + f.normal.x * f.calc_center_median().x) * f.calc_area() for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return K.finish('glasshouse' + ('_far' if far else ''), bm, [K.MATS['paint'], K.MATS['paint2'], K.MATS['glass']], smooth=True, sharp=50)


def rounded(poly, r=0.045, n=4):
    """A closed outline with its corners rounded."""
    out = []
    m = len(poly)
    for i in range(m):
        p, a, b = V((*poly[i], 0)), V((*poly[i - 1], 0)), V((*poly[(i + 1) % m], 0))
        u, w = (a - p), (b - p)
        cut = min(r, u.length * 0.4, w.length * 0.4)
        s, e = p + u.normalized() * cut, p + w.normalized() * cut
        for k in range(n + 1):
            t = k / n
            q = s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t ** 2
            out.append((q.x, q.y))
    return out


def in_poly(u, v, poly):
    hit = False
    for i in range(len(poly)):
        (a0, a1), (b0, b1) = poly[i - 1], poly[i]
        if (a1 > v) != (b1 > v) and u < a0 + (v - a1) / (b1 - a1) * (b0 - a0):
            hit = not hit
    return hit


def cut_outline(bm, poly, coords, plane, faces_ok, inside_index, far):
    """Cut the outline into the faces that pass `faces_ok` (exact edges, by knife planes) and give what lies inside it its material."""
    if not far:
        for i in range(len(poly)):
            a, b = poly[i - 1], poly[i]
            if math.dist(a, b) < 1e-4:
                continue
            lo = (min(a[0], b[0]) - 0.004, min(a[1], b[1]) - 0.004)
            hi = (max(a[0], b[0]) + 0.004, max(a[1], b[1]) + 0.004)
            picked = []
            for f in bm.faces:
                if not faces_ok(f):
                    continue
                pts = [coords(v.co) for v in f.verts]
                if min(p[0] for p in pts) <= hi[0] and max(p[0] for p in pts) >= lo[0] and min(p[1] for p in pts) <= hi[1] and max(p[1] for p in pts) >= lo[1]:
                    picked.append(f)
            if not picked:
                continue
            geom = picked + list({e for f in picked for e in f.edges}) + list({v for f in picked for v in f.verts})
            co, no = plane(a, b)
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, dist=1e-4)
        bm.normal_update()
    for f in bm.faces:
        if faces_ok(f) and in_poly(*coords(f.calc_center_median()), poly):
            f.material_index = inside_index


def side_plane(a, b):
    return (0, a[0], a[1]), V((0, -(b[1] - a[1]), b[0] - a[0])).normalized()


def front_plane(a, b):
    return (a[0], 0, a[1]), V((-(b[1] - a[1]), 0, b[0] - a[0])).normalized()


def glaze(C, ob, far):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    mid = 0.5 * (C['cab'][0] + C['cab'][1])
    if C['two_tone']:
        for f in bm.faces:
            f.material_index = 1
    for s in (1, -1):
        for poly in C['windows']:
            cut_outline(bm, rounded(poly), lambda co: (co.y, co.z), side_plane, lambda f: f.calc_center_median().x * s > 0.3 and abs(f.normal.x) > 0.45, 2, far)
    cut_outline(bm, rounded(C['ws'], 0.06), lambda co: (co.x, co.z), front_plane, lambda f: f.calc_center_median().y > mid and f.normal.y > 0.12, 2, far)
    cut_outline(bm, rounded(C['rw'], 0.06), lambda co: (co.x, co.z), front_plane, lambda f: f.calc_center_median().y < mid and f.normal.y < -0.12, 2, far)
    bm.to_mesh(ob.data)
    bm.free()


class Surface(Skin):
    """Ray casts against several meshes at once: the body and the glasshouse."""
    def __init__(self, *obs):
        bm = bmesh.new()
        for ob in obs:
            bm.from_mesh(ob.data)
        self.bvh = BVHTree.FromBMesh(bm)
        bm.free()


# ------------------------------------------------------------------------------------------------ lines on the body
def along(a, b, step=0.05):
    n = max(1, int(math.dist(a, b) / step))
    return [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1)]


def side_line(C, skin, s, pts, r, mat, d=0.004, closed=False, lod='near', sides=4, step=0.05):
    """A line drawn in the side view, laid on the flank of side s (broken where the wheel arches are)."""
    flat = []
    seq = list(pts) + ([pts[0]] if closed else [])
    for a, b in zip(seq, seq[1:]):
        flat += along(a, b, step)[:-1]
    flat.append(seq[-1])
    run = []

    def flush():
        if len(run) > 1:
            tube_mesh('line', list(run), r, mat, sides=sides, lod=lod)
        run.clear()
    for y, z in flat:
        hole = any(((y - ax) / rl) ** 2 + ((z - C['R']) / rh) ** 2 < 1.0 for ax, (rl, rh) in zip((C['axle_f'], C['axle_r']), C['arch']))
        p = None if hole else skin.side(s, y, z)
        if p is None:
            flush()
        else:
            run.append(p + V((d * s, 0, 0)))
    flush()


def front_line(skin, pts, r, mat, sign, d=0.004, lod='near'):
    """A closed outline drawn in the front view, laid on the screen or nose (sign +1) or the tail (-1)."""
    flat = []
    seq = list(pts) + [pts[0]]
    for a, b in zip(seq, seq[1:]):
        flat += along(a, b, 0.05)[:-1]
    run = []
    for x, z in flat:
        hit = skin.ray((x, 4.0 * sign, z), (0, -sign, 0))
        if hit:
            run.append(hit[0] + hit[1] * d)
    if len(run) > 3:
        tube_mesh('line', run + [run[0]], r, mat, sides=4, lod=lod)


def body_trim(C, S, skin):
    for s in (1, -1):
        for poly in C['windows']:
            o = rounded(poly)
            side_line(C, skin, s, o, 0.012, 'black', d=-0.003, closed=True, step=0.05)
            side_line(C, skin, s, o, 0.0065, 'chrome', d=0.009, closed=True, step=0.05)
        for seam in C['seams']:
            side_line(C, skin, s, seam, 0.004, 'seam', d=0.001, step=0.025)
        for line, r in C['chrome']:
            side_line(C, skin, s, line, r, 'chrome', d=0.006, lod='both', step=0.12)
        for poly in C['plates']:
            side_line(C, skin, s, poly, 0.011, 'chrome', d=0.005, closed=True, step=0.08)
        front = C['windows'][0]                        # the little swivelling vent at the front of the front window
        sill, head = min(z for _, z in front), max(z for _, z in front)
        bar = [(C['vent'], sill + 0.005), (C['vent'] - 0.035, head - 0.005)]
        side_line(C, skin, s, bar, 0.012, 'black', d=-0.001, step=0.04)
        side_line(C, skin, s, bar, 0.0075, 'chrome', d=0.01, step=0.04)
        a, b = C['drip']
        pts = []
        for i in range(19):
            y = a + (b - a) * i / 18
            pts.append((y, S.ZH(y) - 0.004 + 0.83 * (S.ZT(y) - S.ZH(y) + 0.004)))
        side_line(C, skin, s, pts, 0.009, 'chrome', d=0.004, step=0.09)
        for y, z in C['handles']:
            p = skin.side(s, y, z)
            if p:
                box('handle', (0.024, 0.13, 0.022), (p.x + 0.016 * s, y, z), 'chrome', bev=0.007)
                box('handle_base', (0.012, 0.028, 0.028), (p.x + 0.004 * s, y + 0.05, z), 'chrome', bev=0.004)
                box('lock', (0.008, 0.02, 0.02), (p.x + 0.003 * s, y + 0.02, z - 0.06), 'chrome', bev=0.006)
        # the arch edge: a thin rolled lip
        for ax, (rl, rh) in zip((C['axle_f'], C['axle_r']), C['arch']):
            run = []
            for i in range(37):
                th = math.radians(180 * i / 36)
                y, z = ax + (rl + 0.012) * math.cos(th), C['R'] + (rh + 0.012) * math.sin(th)
                p = skin.side(s, y, z) if z > S.Z0(y) + 0.045 else None
                if p:
                    run.append(p + V((0.002 * s, 0, 0)))
            if len(run) > 8:
                tube_mesh('arch_lip', thin(run, 0.05), 0.011, 'paint', sides=5)
            box('well', (0.02, rl * 2, rh), (s * (C['hub_x'] - 0.17), ax, C['R'] + rh / 2), 'arch', bev=0, lod='both')
    for poly, sign in ((C['ws'], 1), (C['rw'], -1)):
        o = rounded(poly, 0.06)
        front_line(skin, o, 0.018, 'black', sign, d=-0.002)
        front_line(skin, o, 0.0075, 'chrome', sign, d=0.012, lod='both')
    # wipers along the foot of the windscreen
    foot = min(z for _, z in C['ws'])
    for xa, xb in ((0.52, 0.06), (-0.06, -0.52)):
        arm = []
        for i in range(9):
            t = i / 8
            hit = skin.ray((xa + (xb - xa) * t, 4.0, foot + 0.035 + 0.02 * t), (0, -1, 0))
            if hit:
                arm.append(hit[0] + hit[1] * 0.012)
        if len(arm) > 3:
            tube_mesh('wiper', arm, 0.0055, 'black', sides=4)
            tube_mesh('wiper_arm', [arm[0], arm[0] + V((0.03, 0.04, -0.05))], 0.007, 'chrome', sides=4)


def top_seam(C, S, skin, ya, yb, frac=0.92):
    """The cut line of the hood or the boot lid: along its edges from ya (towards the nose) to yb, and across both ends."""
    def at(x, y):
        hit = skin.ray((x, y, 2.6), (0, 0, -1))
        return hit[0] + hit[1] * 0.002 if hit else None
    ys = [ya + (yb - ya) * i / 36 for i in range(37)]                 # close together: a chord across a curve dips under the paint
    loop = [at(S.XH(y) * frac, y) for y in ys]
    loop += [at(S.XH(yb) * frac * (1 - 2 * i / 28), yb) for i in range(1, 28)]
    loop += [at(-S.XH(y) * frac, y) for y in reversed(ys)]
    loop += [at(-S.XH(ya) * frac * (1 - 2 * i / 28), ya) for i in range(1, 28)]
    loop = [p for p in loop if p is not None]
    if len(loop) > 8:
        tube_mesh('lid_seam', loop + [loop[0]], 0.004, 'seam', sides=4)


# ------------------------------------------------------------------------------------------------ faces and tails
def nose_y(skin, x, z, default):
    hit = skin.ray((x, 4.0, z), (0, -1, 0))
    return hit[0].y if hit else default


def tail_y(skin, x, z, default):
    hit = skin.ray((x, -4.0, z), (0, 1, 0))
    return hit[0].y if hit else default


def bumper(skin, end, sign, half, z, h, t, wrap_to, stand=0.05, mat='chrome'):
    """A bumper that follows the curve of the end it protects, standing `stand` off it, and wraps round to the flank at y = wrap_to."""
    cast = nose_y if sign > 0 else tail_y
    pts = []
    n = 14
    for i in range(n + 1):
        x = -half + 2 * half * i / n
        y = cast(skin, x * 0.96, z, end - sign * 0.12) + sign * stand
        pts.append(V((x, y, z)))
    edge = skin.side(1, wrap_to, z)
    wx = (edge.x if edge else half) + 0.03
    corner = V((half + (wx - half) * 0.7, (pts[-1].y + wrap_to) / 2 + sign * 0.02, z))
    tip = V((wx, wrap_to, z))
    pts = [V((-tip.x, tip.y, z)), V((-corner.x, corner.y, z))] + pts + [corner, tip]
    return blade('bumper', pts, h, t, mat)


def cavity(C, skin, ob, outline, depth, floor_mat='black'):
    """A recess in the nose in the shape of `outline` (front view): the grille sits inside it."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    front = C['nose'] - 0.6
    mats = ob.data.materials
    mats.append(K.MATS[floor_mat])
    index = len(mats) - 1
    cut_outline(bm, outline, lambda co: (co.x, co.z), front_plane, lambda f: f.calc_center_median().y > front and f.normal.y > 0.2, index, False)
    chosen = [f for f in bm.faces if f.material_index == index]
    if chosen:
        verts = {v for f in chosen for v in f.verts}
        made = bmesh.ops.extrude_face_region(bm, geom=chosen)
        for v in [g for g in made['geom'] if isinstance(g, bmesh.types.BMVert)]:
            v.co.y -= depth
        bmesh.ops.delete(bm, geom=chosen, context='FACES')
    bm.to_mesh(ob.data)
    bm.free()


def face_volga(C, S, skin, lower):
    nose, tail = C['nose'], C['tail']
    grille = rounded([(-0.50, 0.615), (-0.565, 0.715), (-0.50, 0.85), (-0.22, 0.885), (0.22, 0.885), (0.50, 0.85), (0.565, 0.715), (0.50, 0.615), (0.22, 0.592), (-0.22, 0.592)], 0.07)
    edge = [V((x, nose_y(skin, x, z, nose) + 0.008, z)) for x, z in grille]
    cavity(C, skin, lower, grille, 0.075)
    tube_mesh('grille_surround', edge + [edge[0]], 0.024, 'chrome', sides=6, lod='both')
    for i in range(29):                                  # the close upright bars of the third series, fanned a little
        x = -0.50 + i / 28.0
        zt = 0.875 if abs(x) < 0.24 else 0.875 - (abs(x) - 0.24) * 0.22
        zb = 0.60 if abs(x) < 0.24 else 0.60 + (abs(x) - 0.24) * 0.16
        ya, yb = nose_y(skin, x * 1.02, zt + 0.02, nose) - 0.012, nose_y(skin, x * 1.02, zb - 0.02, nose) - 0.012
        tube_mesh('gbar', [(x * 1.03, ya, zt), (x * 1.015, max(ya, yb) + 0.012, (zt + zb) / 2), (x, yb, zb)], 0.0065, 'chrome', sides=4, lod='near')
    mid = [V((x, nose_y(skin, x, 0.735, nose) + 0.006, 0.735)) for x in [-0.52 + 0.104 * i for i in range(11)]]
    tube_mesh('gmid', mid, 0.011, 'chrome', sides=5, lod='both')
    for s in (1, -1):
        y = nose_y(skin, 0.69 * s, 0.84, nose)
        pod(0.69 * s, y + 0.075, 0.85, 0.148, length=0.40)
        headlamp(skin, 0.69 * s, 0.85, 0.112, y + 0.092)
        y2 = nose_y(skin, 0.66 * s, 0.63, nose)
        box('park_b', (0.17, 0.05, 0.085), (0.665 * s, y2, 0.63), 'chrome', bev=0.03, lod='both')
        box('park', (0.13, 0.04, 0.05), (0.665 * s, y2 + 0.015, 0.63), 'amber', bev=0.018)
    for s in (1, -1):
        side_line(C, skin, s, [(2.02, 0.935), (1.5, 0.915), (1.02, 0.89)], 0.008, 'paint', d=-0.002, lod='both', step=0.07)
    yb = nose_y(skin, 0, 0.935, nose)
    box('crest', (0.075, 0.03, 0.09), (0, yb + 0.006, 0.93), 'badge', bev=0.028, lod='both')
    for s in (1, -1):
        tube_mesh('crest_wing', [(0.04 * s, yb + 0.012, 0.93), (0.21 * s, nose_y(skin, 0.21, 0.945, nose) + 0.008, 0.945)], 0.008, 'chrome', sides=5)
    spine = []
    for i in range(13):
        y = 1.16 + i * 0.095
        hit = skin.ray((0, y, 2.6), (0, 0, -1))
        if hit:
            spine.append(hit[0] + V((0, 0, 0.006)))
    tube_mesh('hood_spine', spine, 0.009, 'chrome', sides=5, lod='both')
    bumper(skin, nose, 1, 0.66, 0.475, 0.14, 0.068, 1.98, stand=0.055)
    for s in (1, -1):
        y = nose_y(skin, 0.36, 0.47, nose)
        overrider(0.37 * s, y + 0.125, 0.48, 1, h=0.23, r=0.048)
    plate('plate_f', nose_y(skin, 0, 0.45, nose) + 0.135, 0.39, True)
    top_seam(C, S, skin, nose - 0.19, C['cab'][1] + 0.03, 0.97)
    top_seam(C, S, skin, C['cab'][0] - 0.06, tail + 0.14, 0.94)
    for s in (1, -1):                                    # tall tail lamps in chrome at the ends of the wings
        y = tail_y(skin, 0.72 * s, 0.86, tail)
        box('tl_frame', (0.11, 0.09, 0.26), (0.73 * s, y + 0.012, 0.855), 'chrome', bev=0.045, lod='both')
        box('tl', (0.078, 0.09, 0.13), (0.73 * s, y - 0.01, 0.895), 'tail', bev=0.032, lod='both')
        box('tl_amber', (0.07, 0.09, 0.06), (0.73 * s, y - 0.008, 0.785), 'amber', bev=0.022)
    bumper(skin, tail, -1, 0.64, 0.52, 0.135, 0.065, -1.84, stand=0.05)
    for s in (1, -1):
        y = tail_y(skin, 0.42, 0.52, tail)
        overrider(0.42 * s, y - 0.12, 0.52, -1, h=0.21, r=0.045)
    y = tail_y(skin, 0, 0.74, tail)
    plate('plate_r', y - 0.02, 0.74, False)
    hit = skin.ray((0, -4.0, 0.88), (0, 1, 0))
    if hit:
        box('boot_badge', (0.16, 0.02, 0.028), (0, hit[0].y - 0.008, 0.88), 'chrome', bev=0.008)
    tag(K.cyl('exhaust', 0.03, 0.22, (-0.5, tail + 0.16, 0.36), K.MATS['chrome'], axis='Y', segs=10), 'near')


def side_patch(skin, s, zs, front, back, mat, d=0.006, cols=5):
    """A bright panel lying on the flank between the curves front(z) and back(z)."""
    bm = bmesh.new()
    rows = []
    for z in zs:
        row = []
        for i in range(cols + 1):
            y = front(z) + (back(z) - front(z)) * i / cols
            q = skin.side(s, y, z)
            row.append(bm.verts.new(q + V((d * s, 0, 0))) if q else None)
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(cols):
            quad = [a[i], a[i + 1], b[i + 1], b[i]]
            if all(quad):
                bm.faces.new(quad if s > 0 else quad[::-1])
    bm.normal_update()
    if sum(f.normal.x * s * f.calc_area() for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    tag(K.finish('patch', bm, K.MATS[mat], smooth=True, sharp=60), 'both')


def marker(skin, y, z, r=0.022, mat='amber'):
    """The small repeater lamp on a front wing."""
    for s in (1, -1):
        q = skin.side(s, y, z)
        if q:
            box('marker_rim', (0.014, r * 2.8, r * 2.4), (q.x + 0.003 * s, y, z), 'chrome', bev=r * 0.9)
            box('marker_lens', (0.02, r * 2.0, r * 1.6), (q.x + 0.008 * s, y, z), mat, bev=r * 0.65)


def lamps_and_bumpers(C, S, skin, front, rear):
    """The parts every face shares: the two bumpers with their overriders, the plates, the hood and boot seams."""
    nose, tail = C['nose'], C['tail']
    for spec, end, sign in ((front, nose, 1), (rear, tail, -1)):
        half, z, h, t, wrap, over_x, over_h, over_r, bullet, plate_z = spec
        bumper(skin, end, sign, half, z, h, t, wrap, stand=0.05 if not bullet else 0.07)
        for s in (1, -1):
            cast = nose_y if sign > 0 else tail_y
            y = cast(skin, over_x, z, end)
            overrider(over_x * s, y + sign * (0.10 if not bullet else 0.14), z, sign, h=over_h, r=over_r, bullet=bullet)
        if sign > 0:
            plate('plate_f', nose_y(skin, 0, plate_z, end) + 0.125, plate_z, True)
        else:
            plate('plate_r', tail_y(skin, 0, plate_z, end) - 0.02, plate_z, False)
    top_seam(C, S, skin, nose - 0.19, C['cab'][1] + 0.03, 0.97)
    top_seam(C, S, skin, C['cab'][0] - 0.06, tail + 0.14, 0.94)


def grille_recess(C, skin, lower, outline, r, depth):
    """Recess the nose inside `outline` and frame it in chrome; returns the nose's y at (x, z) as it was before."""
    edge = [V((x, nose_y(skin, x, z, C['nose']) + 0.008, z)) for x, z in outline]
    cavity(C, skin, lower, outline, depth)
    tube_mesh('grille_surround', edge + [edge[0]], r, 'chrome', sides=6, lod='both')


def hbar(skin, C, x0, x1, z, r, back=0.012, lod='near'):
    n = max(2, int((x1 - x0) / 0.14) + 1)
    pts = [V((x0 + (x1 - x0) * i / n, nose_y(skin, x0 + (x1 - x0) * i / n, z, C['nose']) - back, z)) for i in range(n + 1)]
    tube_mesh('hbar', pts, r, 'chrome', sides=4, lod=lod)


def face_moskvitch(C, S, skin, lower):
    nose, tail = C['nose'], C['tail']
    grille = rounded([(-0.685, 0.555), (-0.685, 0.765), (0.685, 0.765), (0.685, 0.555)], 0.05)
    grille_recess(C, skin, lower, grille, 0.017, 0.055)
    for i in range(-18, 19):                            # the close upright slats of the round-lamp 412
        x = i * 0.0255
        tube_mesh('vbar', [(x, nose_y(skin, x, 0.745, nose) - 0.014, 0.745), (x, nose_y(skin, x, 0.66, nose) - 0.016, 0.66),
                           (x, nose_y(skin, x, 0.578, nose) - 0.014, 0.578)], 0.0042, 'chrome', sides=4)
    hbar(skin, C, -0.46, 0.46, 0.66, 0.009, back=0.022, lod='both')
    hbar(skin, C, -0.66, 0.66, 0.778, 0.011, back=0.004, lod='both')
    for s in (1, -1):
        y = nose_y(skin, 0.565 * s, 0.66, nose)
        headlamp(skin, 0.565 * s, 0.66, 0.087, y - 0.012)
        y2 = nose_y(skin, 0.57 * s, 0.515, nose)
        box('turn', (0.13, 0.05, 0.042), (0.57 * s, y2 - 0.008, 0.515), 'amber', bev=0.014)
    y = nose_y(skin, 0, 0.66, nose)
    box('badge_plate', (0.055, 0.03, 0.07), (0, y + 0.004, 0.66), 'chrome', bev=0.014, lod='both')
    box('badge_red', (0.032, 0.03, 0.045), (0, y + 0.012, 0.66), 'badge', bev=0.01)
    marker(skin, 1.16, 0.79)
    lamps_and_bumpers(C, S, skin, (0.60, 0.44, 0.085, 0.03, 1.80, 0.31, 0.14, 0.024, False, 0.37), (0.60, 0.455, 0.085, 0.03, -1.80, 0.33, 0.14, 0.024, False, 0.66))
    for s in (1, -1):                                    # wide lamps under the small fins: amber outside, red inside
        y = tail_y(skin, 0.55 * s, 0.76, tail)
        box('tl_frame', (0.31, 0.055, 0.125), (0.55 * s, y + 0.008, 0.76), 'chrome', bev=0.026, lod='both')
        box('tl', (0.175, 0.055, 0.09), (0.497 * s, y - 0.007, 0.76), 'tail', bev=0.018, lod='both')
        box('tl_amber', (0.09, 0.055, 0.09), (0.643 * s, y - 0.007, 0.76), 'amber', bev=0.018)
    y = tail_y(skin, 0, 0.83, tail)
    box('boot_badge', (0.22, 0.02, 0.024), (0, y - 0.008, 0.83), 'chrome', bev=0.008)
    tag(K.cyl('exhaust', 0.025, 0.2, (-0.42, tail + 0.15, 0.33), K.MATS['chrome'], axis='Y', segs=10), 'near')


def face_alfa(C, S, skin, lower):
    nose, tail = C['nose'], C['tail']
    grille = rounded([(-0.70, 0.54), (-0.70, 0.748), (0.70, 0.748), (0.70, 0.54)], 0.045)
    grille_recess(C, skin, lower, grille, 0.012, 0.05)
    for k in range(8):                                   # many fine bright bars from the shield to the lamps
        for s in (1, -1):
            hbar(skin, C, min(0.075 * s, 0.30 * s), max(0.075 * s, 0.30 * s), 0.566 + k * 0.0235, 0.0036, back=0.014)
    for s in (1, -1):
        for x, r in ((0.555, 0.086), (0.368, 0.07)):
            headlamp(skin, x * s, 0.645, r, nose_y(skin, x * s, 0.645, nose) - 0.012)
    # the shield: a pointed triangle of chrome with level bars, the round badge at its head
    y = nose_y(skin, 0, 0.66, nose)
    shield = [(-0.098, 0.752), (-0.05, 0.768), (0.05, 0.768), (0.098, 0.752), (0.062, 0.625), (0.0, 0.505), (-0.062, 0.625)]
    pts = [V((x, y + 0.022, z)) for x, z in shield]
    box('shield_back', (0.11, 0.02, 0.17), (0, y + 0.004, 0.675), 'black', bev=0.02, lod='both')
    tube_mesh('shield', pts + [pts[0]], 0.0115, 'chrome', sides=6, lod='both')
    for z, half in ((0.575, 0.03), (0.605, 0.045), (0.635, 0.06), (0.665, 0.068), (0.695, 0.076), (0.722, 0.084)):
        tube_mesh('sbar', [(-half, y + 0.02, z), (half, y + 0.02, z)], 0.0046, 'chrome', sides=4)
    round_lamp(0, y + 0.026, 0.752, 0.026, 'badge')
    marker(skin, 1.33, 0.76)
    for s in (1, -1):                                    # the louvres at the foot of the rear pillar
        for k in range(4):
            side_line(C, skin, s, [(-0.80, 1.0 + k * 0.022), (-1.0, 1.0 + k * 0.022)], 0.0045, 'black', d=0.003, step=0.05)
    lamps_and_bumpers(C, S, skin, (0.63, 0.445, 0.065, 0.032, 1.93, 0.30, 0.17, 0.026, False, 0.37), (0.63, 0.47, 0.065, 0.032, -1.92, 0.34, 0.16, 0.026, False, 0.66))
    for s in (1, -1):                                    # rubber pads on the overriders
        y = nose_y(skin, 0.30 * s, 0.445, nose)
        box('pad', (0.03, 0.02, 0.13), (0.30 * s, y + 0.155, 0.465), 'black', bev=0.008)
    for s in (1, -1):
        y = nose_y(skin, 0.58 * s, 0.515, nose)
        box('turn', (0.11, 0.045, 0.038), (0.58 * s, y - 0.006, 0.515), 'amber', bev=0.012)
        yy = tail_y(skin, 0.54 * s, 0.72, tail)
        box('tl_frame', (0.30, 0.05, 0.145), (0.54 * s, yy + 0.008, 0.72), 'chrome', bev=0.026, lod='both')
        box('tl', (0.17, 0.05, 0.11), (0.485 * s, yy - 0.006, 0.72), 'tail', bev=0.018, lod='both')
        box('tl_amber', (0.09, 0.05, 0.11), (0.625 * s, yy - 0.006, 0.72), 'amber', bev=0.018)
    box('script', (0.24, 0.012, 0.022), (-0.36, tail_y(skin, -0.36, 0.85, tail) - 0.006, 0.85), 'chrome', bev=0.006)
    tag(K.cyl('exhaust', 0.028, 0.2, (-0.45, tail + 0.14, 0.33), K.MATS['chrome'], axis='Y', segs=10), 'near')


def face_chevy(C, S, skin, lower):
    nose, tail = C['nose'], C['tail']
    grille = rounded([(-0.66, 0.61), (-0.715, 0.72), (-0.62, 0.835), (-0.22, 0.86), (0.22, 0.86), (0.62, 0.835), (0.715, 0.72), (0.66, 0.61), (0.22, 0.585), (-0.22, 0.585)], 0.07)
    grille_recess(C, skin, lower, grille, 0.033, 0.075)
    hbar(skin, C, -0.54, 0.54, 0.722, 0.03, back=-0.004, lod='both')
    for x in (-0.23, 0.0, 0.23):                        # the three teeth
        box('tooth', (0.06, 0.07, 0.19), (x, nose_y(skin, x, 0.72, nose) + 0.012, 0.718), 'chrome', bev=0.028, lod='both')
    for i in range(-6, 7):
        x = i * 0.092
        y = nose_y(skin, x, 0.72, nose) - 0.02
        tube_mesh('vbar', [(x, y, 0.61), (x, y, 0.835)], 0.006, 'chrome', sides=4)
    for s in (1, -1):
        y = nose_y(skin, 0.60 * s, 0.72, nose)
        round_lamp(0.60 * s, y + 0.045, 0.72, 0.062, 'reflector', lod='both')
        round_lamp(0.60 * s, y + 0.064, 0.72, 0.028, 'amber')
        y = nose_y(skin, 0.70 * s, 0.94, nose)
        pod(0.70 * s, y + 0.004, 0.94, 0.13, length=0.42)
        headlamp(skin, 0.70 * s, 0.94, 0.096, y + 0.03)
    y = nose_y(skin, 0, 0.93, nose)
    shield = [(-0.062, 0.972), (0.062, 0.972), (0.055, 0.915), (0.0, 0.872), (-0.055, 0.915)]
    pts = [V((x, y + 0.02, z)) for x, z in shield]
    box('crest_field', (0.085, 0.024, 0.066), (0, y + 0.006, 0.93), 'badge', bev=0.018, lod='both')
    tube_mesh('crest_rim', pts + [pts[0]], 0.008, 'chrome', sides=5, lod='both')
    tube_mesh('crest_bar', [(-0.045, y + 0.024, 0.955), (0.045, y + 0.024, 0.905)], 0.007, 'chrome', sides=4)
    # the chrome gravel shield on the leading edge of the raised rear wing, and the crease along the front wing
    edge = pchip(C['fender'][0])
    for s in (1, -1):
        zs = [0.34 + 0.33 * i / 10 for i in range(11)]
        side_patch(skin, s, zs, lambda z: edge(z) - 0.012, lambda z: edge(z) - 0.065 - 0.24 * max(0.0, (0.67 - z) / 0.33) ** 1.5, 'chrome', d=0.007)
        side_line(C, skin, s, [(2.12, 0.975), (1.6, 1.0), (0.99, 0.985)], 0.009, 'paint', d=-0.002, lod='both', step=0.07)
    hit = skin.ray((0, nose - 0.30, 2.6), (0, 0, -1))
    if hit:
        zh = hit[0].z
        tube_mesh('bird', [(0, nose - 0.46, zh + 0.012), (0, nose - 0.33, zh + 0.05), (0, nose - 0.21, zh + 0.03)], 0.016, 'chrome', sides=6)
        for s in (1, -1):
            tube_mesh('bird_wing', [(0, nose - 0.32, zh + 0.045), (0.08 * s, nose - 0.40, zh + 0.03)], 0.009, 'chrome', sides=5)
    lamps_and_bumpers(C, S, skin, (0.66, 0.50, 0.14, 0.055, 2.0, 0.40, 0.17, 0.034, True, 0.42), (0.66, 0.52, 0.13, 0.05, -1.98, 0.42, 0.20, 0.038, False, 0.74))
    for s in (1, -1):
        y = tail_y(skin, 0.77 * s, 0.90, tail)
        box('tl_frame', (0.11, 0.10, 0.23), (0.77 * s, y + 0.02, 0.90), 'chrome', bev=0.05, lod='both')
        box('tl', (0.078, 0.10, 0.13), (0.77 * s, y - 0.008, 0.93), 'tail', bev=0.035, lod='both')
        box('tl_clear', (0.062, 0.10, 0.042), (0.77 * s, y - 0.006, 0.825), 'reflector', bev=0.015)


FACES = dict(volga=face_volga, moskvitch=face_moskvitch, alfa=face_alfa, chevy=face_chevy)


def mirrors(C, skin):
    for s in (1, -1):
        y, z = C['door']['zf'] - 0.16, C['mirror']
        p = skin.side(s, y, z - 0.05)
        if p:
            x = p.x + 0.055 * s
            tube_mesh('mirror_arm', [(p.x - 0.01 * s, y, z - 0.05), (x - 0.006 * s, y + 0.012, z - 0.012), (x, y + 0.01, z + 0.03)], 0.009, 'chrome', sides=6)
            shell = revolve('mirror_head', [(0.042, 0.0), (0.034, 0.028), (0.016, 0.046), (-0.012, 0.056), (-0.02, 0.054)], 20, 'chrome', ref_a=-0.3)
            put_on(shell, V((x, y, z + 0.052)), (0, 1, 0), 'near')
            glass = revolve('mirror_face', [(-0.014, 0.052), (-0.016, 0.0)], 20, 'reflector', ref_a=1.0)
            put_on(glass, V((x, y, z + 0.052)), (0, 1, 0), 'near')


# ------------------------------------------------------------------------------------------------ the inside
def interior(C, S, skin):
    st, d = C['steer'], C['door']
    inner = S.W(0.0) - 0.09
    belt = S.ZH(0.0) - 0.02
    fz = C['floor']
    lo, hi = cabin_range(C)
    front, back = hi + 0.12, lo - 0.10
    cz = C['driver']['y'] - 0.34                            # the top of the seat cushion
    dz = C['driver']['z']
    between = (C['hub_x'] - 0.20) * 2                       # the room between the rear wheel wells
    arch_front = C['axle_r'] + C['arch'][1][0] + 0.03
    box('floor', (inner * 2 - 0.04, front - arch_front, 0.02), (0, (front + arch_front) / 2, fz), 'floor', bev=0)
    box('floor_rear', (between, arch_front - back, 0.02), (0, (arch_front + back) / 2, fz), 'floor', bev=0)
    box('tunnel', (0.18, 1.2, 0.12), (0, front - 0.65, fz + 0.05), 'floor', bev=0.03)
    box('shelf', (inner * 2 - 0.16, 0.34, 0.02), (0, back + 0.12, belt - 0.02), 'trim', bev=0)
    box('rear_wall', (between, 0.02, belt - fz - 0.04), (0, back, (belt + fz) / 2 - 0.02), 'trim', bev=0)
    box('toe_wall', (inner * 2 - 0.04, 0.02, belt - fz - 0.06), (0, front, (belt + fz) / 2 - 0.03), 'floor', bev=0)
    for s in (1, -1):
        for yf, yr in ((d['zf'], d['zr']), (d['zr'] - 0.02, arch_front - 0.02)):
            box('card', (0.03, yf - yr - 0.02, belt - fz - 0.06), (inner * s, (yf + yr) / 2, (belt + fz) / 2 - 0.02), 'trim', bev=0)
            box('armrest', (0.06, 0.30, 0.045), ((inner - 0.035) * s, yr + 0.28, cz + 0.20), 'seat', bev=0.014)
            box('pull', (0.025, 0.12, 0.022), ((inner - 0.022) * s, yr + 0.28, cz + 0.29), 'chrome', bev=0.008)
    for y, is_front in ((dz - 0.16, True), (back + 0.46, False)):
        sx = inner - 0.03 if is_front else min(inner - 0.03, C['hub_x'] - 0.19)
        if C['bench'] or not is_front:
            box('cushion', (sx * 2 - 0.02, 0.50, 0.13), (0, y, cz - 0.07), 'seat', bev=0.045)
            box('back', (sx * 2 - 0.02, 0.12, 0.50), (0, y - 0.30, cz + 0.21), 'seat', bev=0.05, rot=(math.radians(-10), 0, 0))
            for i in range(-5, 6):
                box('pleat', (0.012, 0.008, 0.38), (i * sx / 6, y - 0.235, cz + 0.21), 'trim', bev=0.0, rot=(math.radians(-10), 0, 0))
        else:
            for s in (1, -1):
                x = C['driver']['x'] * s
                box('cushion', (0.46, 0.52, 0.12), (x, y, cz - 0.06), 'seat', bev=0.045)
                box('back', (0.46, 0.11, 0.56), (x, y - 0.31, cz + 0.24), 'seat', bev=0.05, rot=(math.radians(-11), 0, 0))
    dash_y = min(C['cab'][1] - 0.18, st['z'] + 0.28)
    dash_z = st['y'] - 0.11
    box('dash', (inner * 2 - 0.02, 0.20, 0.22), (0, dash_y + 0.05, dash_z - 0.05), 'dash', bev=0.05)
    box('dash_strip', (inner * 2 - 0.1, 0.012, 0.03), (0, dash_y - 0.056, dash_z - 0.02), 'chrome', bev=0.004)
    box('binnacle', (0.34, 0.11, 0.09), (-st['x'], dash_y - 0.01, dash_z + 0.065), 'dash', bev=0.03)
    box('glovebox', (0.36, 0.015, 0.10), (st['x'], dash_y - 0.052, dash_z - 0.09), 'trim', bev=0.006)
    for dx in (-0.085, 0.085):
        d1 = revolve('dial', [(0.0, 0.048), (0.004, 0.0)], 16, 'dial', ref_a=-0.2)
        d2 = revolve('dial_bezel', [(-0.004, 0.056), (0.01, 0.058), (0.012, 0.05), (0.003, 0.048), (-0.004, 0.056)], 16, 'chrome')
        for ob in (d1, d2):
            put_on(ob, V((-st['x'] + dx, dash_y - 0.072, dash_z + 0.055)), (0, -1, 0), 'near')
    tube_mesh('lever', [(0.0, st['z'] - 0.1, fz + 0.08), (0.0, st['z'] - 0.14, cz + 0.16)], 0.009, 'black', sides=5)
    tag(K.sphere('knob', 0.026, (0.0, st['z'] - 0.14, cz + 0.175), K.MATS['black'], segs=10, rings=7), 'near')
    ym = C['cab'][1] - 0.42
    hit = skin.ray((0, ym, 2.6), (0, 0, -1))
    if hit:
        zt = hit[0].z
        box('mirror', (0.2, 0.025, 0.06), (0, ym, zt - 0.11), 'black', bev=0.01)
        box('mirror_glass', (0.18, 0.004, 0.045), (0, ym - 0.015, zt - 0.11), 'reflector', bev=0.002)
        tube_mesh('mirror_stalk', [(0.0, ym + 0.01, zt - 0.085), (0.0, ym + 0.03, zt - 0.02)], 0.006, 'black', sides=4)
    # headliner: the roof seen from inside
    bm = bmesh.new()
    rows = []
    # it starts and ends where the roof is higher than the tops of the two screens, so none of it shows through them
    under = lambda pts: [y / 200 for y in range(int(C['cab'][0] * 200), int(C['cab'][1] * 200)) if S.ZT(y / 200) > max(z for _, z in pts) + 0.05]
    front_top, rear_top = max(under(C['ws'])) - 0.06, min(under(C['rw'])) + 0.06
    for i in range(12):
        y = front_top + (rear_top - front_top) * i / 11
        half, _, _ = S.upper(y, [1] * 5)
        part = [(x * 0.95, z - 0.03) for x, z in half[2:]]
        full = part + [(-x, z) for x, z in reversed(part[:-1])]
        rows.append([bm.verts.new((x, y, z)) for x, z in full])
    for i in range(len(rows) - 1):
        for j in range(len(rows[0]) - 1):
            bm.faces.new([rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]])
    bm.normal_update()
    if sum(f.normal.z for f in bm.faces) > 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    tag(K.finish('headliner', bm, K.MATS['headliner'], smooth=True, sharp=60), 'near')
    # the steering wheel: a rim, three spokes and a hub, in the plane of the game's tilted wheel
    cx, cy, czw = -st['x'], st['z'], st['y']
    rot = Matrix.Rotation(-st['tilt'], 4, 'X')
    Rc = st['R'] - TUBE
    bm = bmesh.new()
    NR, NT = 24, 8
    vs = []
    for k in range(NR):
        ph = TAU * k / NR
        rad = V((math.cos(ph), 0, math.sin(ph)))
        vs.append([bm.verts.new(rad * (Rc + TUBE * math.cos(TAU * t / NT)) + V((0, 1, 0)) * (TUBE * math.sin(TAU * t / NT))) for t in range(NT)])
    for k in range(NR):
        for t in range(NT):
            bm.faces.new([vs[k][t], vs[(k + 1) % NR][t], vs[(k + 1) % NR][(t + 1) % NT], vs[k][(t + 1) % NT]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((cx, cy, czw)) @ rot, verts=bm.verts)
    ivory = 'white' if C['two_tone'] else 'black'
    tag(K.finish('steer_rim', bm, K.MATS[ivory], smooth=True, sharp=60), 'near')

    def to_world(p):
        return rot @ V(p) + V((cx, cy, czw))
    tag(K.cyl('steer_hub', 0.042, 0.035, tuple(to_world((0, 0, 0))), K.MATS[ivory], axis='Y', segs=12, rot=(math.pi / 2 - st['tilt'], 0, 0)), 'near')
    for ang in (math.pi, 0.0, -math.pi / 2):
        end = (math.cos(ang) * (Rc - 0.01), 0, math.sin(ang) * (Rc - 0.01))
        tube_mesh('steer_spoke', [to_world((0, 0, 0)), to_world(end)], 0.009, ivory, sides=5)
    tube_mesh('column', [to_world((0, 0.02, 0)), to_world((0, 0.22, 0))], 0.022, 'black', sides=6)


# ------------------------------------------------------------------------------------------------ one car
def build(name):
    C = CARS[name]
    K.reset()
    make_materials(C)
    S = Shape(C)
    lower = lower_shell(C, S, False)
    arch_cut(C, lower)
    house = glasshouse(C, S, False)
    glaze(C, house, False)
    bpy.context.view_layer.update()
    whole = Surface(lower, house)                      # before the cabin is opened and the grille recessed
    FACES[name](C, S, whole, lower)
    body_trim(C, S, whole)
    mirrors(C, whole)
    open_cabin(C, S, lower)
    interior(C, S, whole)
    K.shade(lower, 48)
    tag(lower, 'near')
    tag(house, 'near')
    far_lower = lower_shell(C, S, True)
    arch_cut(C, far_lower)
    far_house = glasshouse(C, S, True)
    glaze(C, far_house, True)
    for ob in (far_lower, far_house):
        tag(ob, 'far')
        ob.hide_render = True
    wheel_near = build_wheel(name, C, False)
    wheel_far = build_wheel(name, C, True)
    for p in wheel_far:
        p.hide_render = True
    bpy.context.view_layer.update()
    for ax in (C['axle_f'], C['axle_r']):
        for s in (1, -1):
            turn = Matrix.Rotation(0 if s > 0 else math.pi, 4, 'Z')
            for src in wheel_near:
                ob = bpy.data.objects.new('prev_' + src.name, src.data)
                bpy.context.scene.collection.objects.link(ob)
                ob.parent = K.ROOT
                ob.matrix_basis = Matrix.Translation((s * C['hub_x'], ax, C['R'])) @ turn @ src.matrix_basis
                ob['prev'] = 1
    for src in wheel_near:
        src.hide_render = True
    return C



# ------------------------------------------------------------------------------------------------ the wheels
def lathe_x(name, prof, segs, mat, outward=False, smooth_angle=50):
    """Revolve [(x, r)] about the X axis; `outward`: an open profile whose face must look towards +x."""
    bm = bmesh.new()
    rows = [[bm.verts.new((x, r * math.cos(TAU * k / segs), r * math.sin(TAU * k / segs))) for k in range(segs)] for (x, r) in prof]
    for i in range(len(prof) - 1):
        for k in range(segs):
            bm.faces.new([rows[i][k], rows[i][(k + 1) % segs], rows[i + 1][(k + 1) % segs], rows[i + 1][k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if outward:
        bm.normal_update()
        if sum(f.normal.x * f.calc_area() for f in bm.faces) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return K.finish(name, bm, K.MATS[mat], smooth=True, sharp=smooth_angle)


def build_wheel(name, C, far=False):
    segs = 10 if far else 24
    R, w = C['R'], C['tyre_w'] / 2
    k = R / 0.33
    rim_r = 0.205 * k
    if far:
        sec = [(w * 0.6, rim_r), (w, 0.265 * k), (w * 0.6, R - 0.004), (-w * 0.6, R - 0.004), (-w, 0.265 * k), (-w * 0.6, rim_r), (w * 0.6, rim_r)]
    else:
        half = [(w * 0.62, rim_r), (w * 0.94, rim_r + 0.02 * k), (w * 1.02, 0.262 * k), (w * 0.92, 0.305 * k), (w * 0.68, R - 0.002),
                (w * 0.42, R), (w * 0.36, R - 0.007), (w * 0.22, R - 0.007), (w * 0.16, R), (0.0, R)]
        sec = half + [(-x, r) for (x, r) in reversed(half[:-1])] + [(w * 0.62, rim_r)]
    parts = [lathe_x('wheel_tyre', sec, segs, 'tyre')]
    face = w * 0.62
    parts.append(lathe_x('wheel_rim', [(face - 0.035, 0.0), (face - 0.035, rim_r * 0.55), (face - 0.008, rim_r * 0.72), (face - 0.022, rim_r * 0.9), (face + 0.004, rim_r + 0.004)],
                         segs, 'rim', outward=True))
    big = 1.42 if name in ('volga', 'chevy') else 1.0
    cap = [(0.052, 0.0), (0.050, 0.10), (0.038, 0.20), (0.030, 0.30), (0.024, 0.32), (0.022, 0.40), (0.010, 0.48), (-0.028, 0.56)]
    parts.append(lathe_x('wheel_cap', [(face + a * (1.0 if big > 1 else 0.6), rim_r * f * big) for a, f in cap], segs, 'chrome', outward=True))
    if not far:
        parts.append(lathe_x('wheel_ring', [(face, rim_r * 0.93), (face + 0.012, rim_r * 0.985), (face + 0.002, rim_r * 1.04)], segs, 'chrome', outward=True))
        if name == 'chevy':
            parts.append(lathe_x('wheel_white', [(w * 0.985, rim_r + 0.02 * k), (w * 1.075, 0.262 * k), (w * 1.035, 0.288 * k)], segs, 'white', outward=True))
        if name == 'alfa':
            for i in range(22):                                        # the radial slots of the Alfa's finned wheel covers
                a = TAU * i / 22
                box('wheel_hole', (0.008, 0.011, rim_r * 0.30), (face - 0.006, rim_r * 0.70 * math.cos(a), rim_r * 0.70 * math.sin(a)), 'black', bev=0.003,
                    rot=(a - math.pi / 2, 0, 0), lod='wheel')
                parts.append(bpy.context.scene.collection.objects[-1])
        if name == 'moskvitch':
            for i in range(10):                                        # the holes of the pressed steel wheel
                a = TAU * i / 10
                box('wheel_hole', (0.01, 0.03, 0.03), (face - 0.012, rim_r * 0.74 * math.cos(a), rim_r * 0.74 * math.sin(a)), 'black', bev=0.01, lod='wheel')
                parts.append(bpy.context.scene.collection.objects[-1])
    elif name == 'chevy':
        parts.append(lathe_x('wheel_white', [(w * 1.01, rim_r + 0.015 * k), (w * 1.05, 0.262 * k), (w * 1.02, 0.29 * k)], segs, 'white', outward=True))
    for p in parts:
        p['lod'] = 'wheel_far' if far else 'wheel'
    return parts


# ------------------------------------------------------------------------------------------------ packing for the game
def palette_index(hexcol):
    v = int(hexcol.lstrip('#'), 16)
    if v not in PALETTE:
        PALETTE.append(v)
    return PALETTE.index(v)


KINDS = dict(near=('near', 'both'), far=('far', 'both'), wheel=('wheel',), wheel_far=('wheel_far',))


def collect(kind, dg):
    """Triangles of every object of the given LOD kind, in the game's axes, grouped by draw group."""
    groups = {}
    for ob in bpy.data.objects:
        if ob.type != 'MESH' or ob.get('prev') or ob.get('lod') not in KINDS[kind]:
            continue
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        mw = ob.matrix_world
        nm = mw.to_3x3().inverted().transposed()
        nrm = me.corner_normals
        uvl = me.uv_layers.active
        mats = [(m.name if m else 'black') for m in me.materials]
        for lt in me.loop_triangles:
            name = mats[lt.material_index] if lt.material_index < len(mats) else 'black'
            grp, col = GROUP[name]
            g = groups.setdefault(grp, dict(pos=[], nrm=[], col=[], uv=[], idx=[], map={}))
            for li, vi in zip(lt.loops, lt.vertices):
                p = mw @ me.vertices[vi].co
                n = (nm @ V(nrm[li].vector)).normalized()
                gp = (-p.x, p.z, p.y)
                gn = (-n.x, n.z, n.y)
                ci = palette_index(col) if 2 <= grp < 10 else 0
                uv = tuple(uvl.data[li].uv) if (grp >= 10 and uvl) else (0, 0)
                key = (round(gp[0] * 5000), round(gp[1] * 5000), round(gp[2] * 5000), round(gn[0] * 127), round(gn[1] * 127), round(gn[2] * 127), ci,
                       round(uv[0] * 65535), round(uv[1] * 65535))
                idx = g['map'].get(key)
                if idx is None:
                    idx = len(g['pos'])
                    g['map'][key] = idx
                    g['pos'].append(key[:3])
                    g['nrm'].append(key[3:6])
                    g['col'].append(ci)
                    g['uv'].append(key[7:9])
                g['idx'].append(idx)
        ev.to_mesh_clear()
    return groups


def pack(groups):
    out = bytearray([len(groups)])
    for grp in sorted(groups):
        g = groups[grp]
        nv, ni = len(g['pos']), len(g['idx'])
        assert nv < 65536, f'group {grp} has {nv} vertices'
        out += struct.pack('<BII', grp, nv, ni)
        for i in range(nv):
            p, n = g['pos'][i], g['nrm'][i]
            out += struct.pack('<hhhbbbB', *[max(-32767, min(32767, c)) for c in p], *[max(-127, min(127, c)) for c in n], g['col'][i] & 255)
            if grp >= 10:
                out += struct.pack('<HH', *[min(65535, max(0, c)) for c in g['uv'][i]])
        out += struct.pack('<%dH' % ni, *g['idx'])
    return base64.b64encode(bytes(out)).decode()


def tris(groups):
    return sum(len(g['idx']) // 3 for g in groups.values())


def export_one(name):
    C = build(name)
    dg = bpy.context.evaluated_depsgraph_get()
    near, wheel, wfar = (collect(k, dg) for k in ('near', 'wheel', 'wheel_far'))
    # seen from 28 m and more, the chrome and lamps that both models carry are a few pixels each: the far one takes a third of their triangles
    for ob in bpy.data.objects:
        if ob.type == 'MESH' and ob.get('lod') == 'both':
            ob.modifiers.new('far', 'DECIMATE').ratio = 0.3
    bpy.context.view_layer.update()
    far = collect('far', bpy.context.evaluated_depsgraph_get())
    d, st = C['driver'], C['steer']
    pal = ','.join('0x%06x' % c for c in PALETTE)
    js = f"""// {tris(near)} triangles close up, {tris(far)} at a distance, plus wheels.
const {name.upper()} = {{
  hubX: {C['hub_x']}, hubY: {C['R']}, axleF: {C['axle_f']}, axleR: {C['axle_r']}, rearWidth: 1,
  driver: {{ x: {d['x']}, y: {d['y']}, z: {d['z']}, hat: false }},
  randomPlate: true,
  palette: [{pal}], images: {{}},
  body: '{pack(near)}',
  far: '{pack(far)}',
  wheel: '{pack(wheel)}',
  farWheel: '{pack(wfar)}',
}};
export const build{name.capitalize()} = (c1, c2) => makeCar({name.upper()}, c1, c2, {{ cabin: '{name}' }});
"""
    print('EXPORT', name, 'near', tris(near), 'far', tris(far), 'wheel', tris(wheel), 'wheel far', tris(wfar), 'bytes', len(js))
    print('WHEELS', f"'{d['x']},{d['y']},{d['z']}': {{ x: {st['x']}, y: {st['y']}, z: {st['z']}, R: {st['R']}, tilt: {st['tilt']} }},")
    print('DOORS', name, C['door'])
    return js


NOT_SHIPPED = ('volga', 'moskvitch', 'alfa')   # the Volga is a downloaded model now (imported1970.py), the others were taken out of the game


def export():
    head = """// Saloons of Havana 1970: 1953 Chevrolet. GENERATED FILE (geometry is packed as
// base64) by tools/vehicles/sedans1970.py; do not edit by hand. +Z is forward, metres. Paint groups: 0 the body, 1 the roof.
import { makeCar } from './carkit.js';

"""
    parts = [export_one(n) for n in CARS if n not in NOT_SHIPPED]
    with open(OUT_JS, 'w', encoding='utf-8', newline='\n') as f:
        f.write(head + '\n'.join(parts))


def sky_world(name='courtyard.exr'):
    """Blender's own photographed surroundings, so chrome and lacquer have something real to mirror."""
    w = bpy.data.worlds.new('sky')
    w.use_nodes = True
    nt = w.node_tree
    env = nt.nodes.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(os.path.join(bpy.utils.system_resource('DATAFILES'), 'studiolights', 'world', name))
    nt.links.new(env.outputs['Color'], nt.nodes['Background'].inputs['Color'])
    nt.nodes['Background'].inputs['Strength'].default_value = 0.75
    bpy.context.scene.world = w


def previews(name):
    C = build(name)
    sky_world()
    os.makedirs(RENDERS, exist_ok=True)
    k = (C['nose'] - C['tail']) / 4.7
    shots = dict(photo=((5.6 * k, 7.4 * k, 1.9), (0, 0.15, 0.72), 75), side=((13.0 * k, 0.0, 1.25), (0, 0.0, 0.78), 90),
                 front=((0.0, 10.0 * k, 1.5), (0, 0, 0.82), 110), rear=((-5.6 * k, -7.2 * k, 2.2), (0, -0.1, 0.75), 75))
    for tag_, (cam, look, lens) in shots.items():
        K.render(os.path.join(RENDERS, f'{name}_{tag_}.png'), cam, look, lens=lens, size=(1400, 760), ground='#8b857a', samples=48, sun_energy=1.7)


if __name__ == '__main__':
    if 'export' in OPT:
        export()
    if 'preview' in OPT:
        for n in ([OPT['car']] if 'car' in OPT else CARS):
            previews(n)
