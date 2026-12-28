"""The downloaded Volga, turned into the game's car format: src/imported1970.js and the pictures in assets/cars/volga.

    python -I tools/vehicles/imported1970.py

The model (CC BY 4.0, see assets/cars/volga/license.txt) is not in the repository: unzip its Sketchfab "glTF" download
into tools/vehicles/models/volga first.

The file is already in the game's axes (+x the car's left, +y up, +z forward), so it is only scaled to the real length
and stood on the road. Then: the four wheels are taken out (one is kept, the game places it), windows and lamps go to the
game's own glass and lamp materials, the Russian number plates give way to the game's, solid windscreen pillars are
added, and the rest keeps the author's texture, recoloured into the paints the game picks from.
"""
import base64
import colorsys
import json
import os
import shutil
import struct

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
MODELS = os.path.join(HERE, 'models')
ASSETS = os.path.join(ROOT, 'assets', 'cars')
OUT_JS = os.path.join(ROOT, 'src', 'imported1970.js')


# ------------------------------------------------------------------------------------------------ reading glTF
def load(folder):
    g = json.load(open(os.path.join(folder, 'scene.gltf'), encoding='utf-8'))
    buf = open(os.path.join(folder, 'scene.bin'), 'rb').read()
    kinds = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    widths = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

    def accessor(i):
        a = g['accessors'][i]
        v = g['bufferViews'][a['bufferView']]
        dt, n = np.dtype(kinds[a['componentType']]), widths[a['type']]
        off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        size = dt.itemsize * n
        stride = v.get('byteStride', size)
        rows = b''.join(buf[off + k * stride:off + k * stride + size] for k in range(a['count']))
        return np.frombuffer(rows, dt).reshape(a['count'], n).copy()

    meshes = []

    def walk(i, parent):
        node = g['nodes'][i]
        local = np.array(node['matrix'], float).reshape(4, 4).T if 'matrix' in node else np.eye(4)
        if 'translation' in node:
            local[:3, 3] = node['translation']
        M = parent @ local
        if 'mesh' in node:
            for p in g['meshes'][node['mesh']]['primitives']:
                P = accessor(p['attributes']['POSITION']).astype(float) @ M[:3, :3].T + M[:3, 3]
                N = accessor(p['attributes']['NORMAL']).astype(float) @ M[:3, :3].T
                N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
                meshes.append(dict(name=node.get('name', ''), mat=g['materials'][p['material']]['name'], P=P, N=N,
                                   UV=accessor(p['attributes']['TEXCOORD_0']).astype(float),
                                   I=accessor(p['indices']).astype(int).reshape(-1, 3)))
        for c in node.get('children', []):
            walk(c, M)

    for r in g['scenes'][g.get('scene', 0)]['nodes']:
        walk(r, np.eye(4))
    return meshes


def pieces(P, I, eps=0.002):
    """A mesh's triangles grouped by connected piece (vertices at the same place count as one)."""
    key = {}
    vid = np.array([key.setdefault(tuple(np.round(p / eps).astype(int)), len(key)) for p in P])
    parent = list(range(len(key)))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for a, b, c in vid[I]:
        parent[find(b)] = find(a)
        parent[find(c)] = find(a)
    roots = np.array([find(v) for v in vid[I[:, 0]]])
    return [np.where(roots == r)[0] for r in np.unique(roots)]


# ------------------------------------------------------------------------------------------------ colours
def lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 0), 1 / 2.4) - 0.055)


def rgb(hexa):
    return np.array([int(hexa[i:i + 2], 16) for i in (1, 3, 5)], float) / 255


def vintage(hexa):
    """carkit.js vintage(): every paint in the game is pulled back to a dusty, warm tone. The textures must match it."""
    h, l, s = colorsys.rgb_to_hls(*rgb(hexa))
    s = min(s, 0.1 + s * 0.42)
    l = l * 0.92 if l < 0.5 else 0.46 + (l - 0.5) * 0.9
    c = lin(np.array(colorsys.hls_to_rgb(h, l, s)))
    c += (lin(rgb('#8b8070')) - c) * 0.1
    return srgb(c)


def volga_red(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return (r > 0.22) & (g < r * 0.28) & (b < r * 0.28)


def volga_cream(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return (r > 0.42) & (r < 0.85) & (g > r * 0.76) & (g < r * 0.92) & (b > r * 0.48) & (b < r * 0.72)


def repaint(tex, mask, colour):
    """The pixels of `mask` in `colour`, keeping the light and shade painted into them."""
    out = tex.copy()
    value = tex.max(axis=2)
    ref = np.median(value[mask])
    out[mask] = np.clip(colour[None, :] * (value[mask] / ref)[:, None], 0, 1)
    return out


# ------------------------------------------------------------------------------------------------ geometry
class Mesh:
    """Triangles gathered per draw group, with their vertices joined up."""
    def __init__(self):
        self.groups = {}
        self.palette = []

    def colour(self, hexa):
        v = int(hexa[1:], 16)
        if v not in self.palette:
            self.palette.append(v)
        return self.palette.index(v)

    def tri(self, group, P, N, UV=None, colour=0):
        verts, index, seen = self.groups.setdefault(group, ([], [], {}))
        for k in range(3):
            pos = tuple(int(round(v * 5000)) for v in P[k])
            nrm = tuple(int(max(-127, min(127, round(v * 127)))) for v in N[k])
            uv = tuple(int(round(max(0.0, min(1.0, v)) * 65535)) for v in UV[k]) if group >= 10 else ()
            key = (pos, nrm, uv, colour)
            if key not in seen:
                seen[key] = len(verts)
                verts.append(key)
            index.append(seen[key])

    def count(self):
        return sum(len(g[1]) // 3 for g in self.groups.values())

    def pack(self):
        out = [struct.pack('<B', len(self.groups))]
        for group, (verts, index, _) in sorted(self.groups.items()):
            assert len(verts) < 65536, (group, len(verts))
            out.append(struct.pack('<BII', group, len(verts), len(index)))
            for pos, nrm, uv, colour in verts:
                out.append(struct.pack('<hhhbbbB', *pos, *nrm, colour))
                if uv:
                    out.append(struct.pack('<HH', *uv))
            out.append(struct.pack('<%dH' % len(index), *index))
        return base64.b64encode(b''.join(out)).decode()


def flat(P):
    n = np.cross(P[1] - P[0], P[2] - P[0])
    n = n / max(np.linalg.norm(n), 1e-12)
    return [n, n, n]


def clustered(mesh, classes, cell=0.07):
    """The distance model: corners snapped to a coarse grid, the triangles that close up dropped."""
    done = set()
    for P, group, colour in classes:
        Q = np.round(P / cell) * cell
        key = tuple(sorted(tuple(np.round(q / cell).astype(int)) for q in Q))
        if len(set(key)) < 3 or (key, group) in done:
            continue
        done.add((key, group))
        mesh.tri(group, Q, flat(Q), colour=colour)


def far_wheel(mesh, R, width, rings):
    """A wheel seen from far off, facing -x: a tyre and flat rings on its face. rings = [(radius fraction, group, colour)] from outside in."""
    n = 14
    ang = np.linspace(0, 2 * np.pi, n + 1)
    at = lambda r, a, x: np.array([x, r * np.cos(a), r * np.sin(a)])
    w = width / 2
    for i in range(n):
        a, b = ang[i], ang[i + 1]
        for quad in ([at(R, a, w), at(R, b, w), at(R, b, -w), at(R, a, -w)],):
            for t in ((0, 1, 2), (0, 2, 3)):
                P = np.array([quad[k] for k in t])
                if np.dot(flat(P)[0], (P.mean(0) * (0, 1, 1))) < 0:
                    P = P[::-1]
                mesh.tri(2, P, flat(P), colour=mesh.colour('#141414'))
        for k, (f, group, hexa) in enumerate(rings):
            r0 = R * f
            r1 = R * rings[k + 1][0] if k + 1 < len(rings) else 0.0
            quad = [at(r0, a, -w - k * 0.003), at(r0, b, -w - k * 0.003), at(r1, b, -w - k * 0.003), at(r1, a, -w - k * 0.003)]
            for t in ((0, 1, 2), (0, 2, 3)):
                P = np.array([quad[j] for j in t])
                if np.linalg.norm(np.cross(P[1] - P[0], P[2] - P[0])) < 1e-9:
                    continue
                if flat(P)[0][0] > 0:
                    P = P[::-1]
                mesh.tri(group, P, flat(P), colour=mesh.colour(hexa) if group >= 2 else 0)


def pillar(mesh, far, side, bottom, top, uv):
    """A three-sided post from `bottom` to `top` (points on the windscreen's left edge), on the left (side=1) or right (-1). Two of its edges
    stay inboard of the door's cut (car.js DOORS x0), so that no triangle of it swings away with the door."""
    bottom, top = np.array(bottom), np.array(top)
    d = (top - bottom) / np.linalg.norm(top - bottom)
    across = np.array([0, -d[2], d[1]])
    across /= np.linalg.norm(across)
    ring = lambda c: [c + (-0.055, 0, 0) + across * 0.02, c + (-0.055, 0, 0) - across * 0.02, c + (0.012, 0, 0)]
    a, b = ring(bottom), ring(top)
    mirror = np.array([side, 1, 1])
    for i in range(3):
        j = (i + 1) % 3
        for tri in ((a[i], a[j], b[j]), (a[i], b[j], b[i])):
            P = np.array(tri)
            out = P.mean(0) - (bottom + d * np.dot(P.mean(0) - bottom, d) + (-0.03, 0, 0))
            if np.dot(flat(P)[0], out) < 0:
                P = P[::-1]
            P = P * mirror
            if side < 0:
                P = P[::-1]
            mesh.tri(16, P, flat(P), [np.array(uv)] * 3)
            far.append((P, 0, 0))


# ------------------------------------------------------------------------------------------------ the two cars
CARS = {
    'volga': dict(
        length=4.81,
        # the paints the game picks from (car.js MODELS has the same pairs): body, roof
        paints=[('#7c1517', '#c9b48c'), ('#1b1d21', '#1b1d21'), ('#3a7590', '#ded8c4'), ('#41614a', '#d8cdae')],
        names=['maroon', 'black', 'blue', 'green'],
        textured={'lambert2': 16},
        # the model's front pillars are flat strips seen only from the side: solid ones along the windscreen's edges (left side; mirrored),
        # from the scuttle to the roof, painted with a spot of body colour on the sheet
        pillars=dict(ends=((0.704, 1.12, 0.877), (0.652, 1.555, 0.42)), uv=(0.3872, 0.5583)),
        driver=dict(x=0.41, y=0.95, z=0.33),
        plates=[(0.30, (0.48, 0.61), (2.13, 2.16)), (0.16, (0.62, 0.83), (-2.29, -2.21))],   # their Russian plates: half width, y, z
        rings=[(0.93, 2, '#d8d4c8'), (0.64, 0, '#000000'), (0.40, 3, '#c8ccd0')]),
}


def texture_file(folder, stem):
    d = os.path.join(folder, 'textures')
    for f in sorted(os.listdir(d)):
        if f.startswith(stem):
            return os.path.join(d, f)
    raise FileNotFoundError(stem)


def read(path, size=None):
    im = Image.open(path).convert('RGB')
    if size:
        im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im, float) / 255


def save(a, path):
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(path, quality=88)


def pictures(name, car, folder, out):
    """Writes the car's texture sheets and returns (their description for the game, the sheet the distance colours are read from)."""
    base = read(texture_file(folder, 'lambert2_baseColor'), 1024)
    red, cream = volga_red(base), volga_cream(base)
    for label, (c1, c2) in zip(car['names'], car['paints']):
        save(repaint(repaint(base, red, vintage(c1)), cream, vintage(c2)), os.path.join(out, label + '.jpg'))
    orm = read(texture_file(folder, 'lambert2_metallicRoughness'), 1024)
    painted = red | cream
    orm[painted, 1] = 0.36          # the author's paint is bare metal: the game's sky would turn it to chrome
    orm[painted, 2] = 0.08
    save(orm, os.path.join(out, 'surface.jpg'))
    save(read(texture_file(folder, 'lambert2_normal'), 1024), os.path.join(out, 'normal.jpg'))
    sheets = [dict(maps=[f'assets/cars/{name}/{n}.jpg' for n in car['names']], surface=f'assets/cars/{name}/surface.jpg',
                   normal=f'assets/cars/{name}/normal.jpg', coat=0.6)]
    return sheets, base, orm


def sample(tex, uv):
    """The colour of a triangle on the sheet: the middle value of a spread of points inside it."""
    pts = []
    for i in range(1, 6):
        for j in range(1, 6 - i + 1):
            a, b = i / 7, j / 7
            p = uv[0] * a + uv[1] * b + uv[2] * (1 - a - b)
            h, w = tex.shape[:2]
            pts.append(tex[int(min(0.999, max(0, p[1])) * h), int(min(0.999, max(0, p[0])) * w)])
    return np.median(np.array(pts), axis=0)


def quantised(c):
    step = 32
    q = np.clip(np.round(c * 255 / step) * step, 0, 255).astype(int)
    return '#%02x%02x%02x' % tuple(q)


def convert(name):
    car = CARS[name]
    folder = os.path.join(MODELS, name)
    out = os.path.join(ASSETS, name)
    os.makedirs(out, exist_ok=True)
    shutil.copy(os.path.join(folder, 'license.txt'), os.path.join(out, 'license.txt'))
    sheets, sheet, orm = pictures(name, car, folder, out)

    meshes = load(folder)
    all_p = np.concatenate([m['P'] for m in meshes])
    lo, hi = all_p.min(0), all_p.max(0)
    scale = car['length'] / (hi[2] - lo[2])
    shift = np.array([0, lo[1], (lo[2] + hi[2]) / 2])
    for m in meshes:
        m['P'] = (m['P'] - shift) * scale

    # the wheels: round pieces seen from the side, low down and out at the corners
    wheel_tris = {}                        # mesh number -> triangles that are a wheel's
    wheels = []                            # (mesh number, triangles, middle, size)
    for n, m in enumerate(meshes):
        for t in pieces(m['P'], m['I']):
            p = m['P'][m['I'][t].ravel()]
            a, b = p.min(0), p.max(0)
            d, c = b - a, (a + b) / 2
            if 0.45 < d[1] < 0.8 and abs(d[1] - d[2]) < 0.08 * d[1] and d[0] < 0.3 and c[1] < 0.5 and abs(c[0]) > 0.5:
                wheels.append((n, t, c, d))
                wheel_tris.setdefault(n, set()).update(t.tolist())
    corners = {(c[0] > 0, c[2] > 0) for _, _, c, _ in wheels}
    assert len(corners) == 4, (name, len(wheels), corners)
    R = max(d[1] for *_, d in wheels) / 2
    # the game keeps one wheel, the right-hand one (-x), and turns it round for the left
    mine = [w for w in wheels if w[2][0] < 0 and w[2][2] > 0]
    tyre = max(mine, key=lambda w: w[3][1])
    hub = np.array([tyre[2][0], R, tyre[2][2]])
    rear = [w for w in wheels if w[2][2] < 0]
    axle_r = float(np.mean([w[2][2] for w in rear]))

    near, far, wheel, wfar = Mesh(), Mesh(), Mesh(), Mesh()
    far.palette = near.palette             # one palette for the four of them
    wheel.palette = near.palette
    wfar.palette = near.palette
    distant = []
    used_plates = {}
    for n, t, _, _ in mine:
        m = meshes[n]
        for k in t:
            i = m['I'][k]
            wheel.tri(car['textured'][m['mat']], m['P'][i] - hub, m['N'][i], m['UV'][i])

    for n, m in enumerate(meshes):
        for k, i in enumerate(m['I']):
            if k in wheel_tris.get(n, ()):
                continue
            P, N, UV, mat = m['P'][i], m['N'][i], m['UV'][i], m['mat']
            mid = P.mean(0)
            if mat == 'GlassCar':
                c = near.colour('#2b4652')
                near.tri(4, P, N, colour=c)
                distant.append((P, 4, c))
                continue
            if mat == 'Glass':                                     # the lenses over the lamps
                near.tri(4, P, N, colour=near.colour('#cfd8dc'))
                continue
            if mat == 'lamp':
                front = mid[2] > 0
                c = near.colour('#fff6d0' if front else '#b01818')
                near.tri(5 if front else 6, P, N, colour=c)
                distant.append((P, 5 if front else 6, c))
                continue
            if mat == 'mirror':
                near.tri(3, P, N, colour=near.colour('#c8ccd0'))
                continue
            group = car['textured'][mat]
            on_sheet = group == 16
            plate = on_sheet and any(np.all(np.abs(P[:, 0]) <= half) and np.all((P[:, 1] >= y0) & (P[:, 1] <= y1))
                                     and np.all((P[:, 2] >= z0) & (P[:, 2] <= z1)) for half, (y0, y1), (z0, z1) in car['plates'])
            if plate:
                used_plates.setdefault(mid[2] > 0, []).append((P, N))
                continue
            near.tri(group, P, N, UV)
            if not on_sheet:
                continue
            col = sample(sheet, UV)
            one = col[None, None, :]
            if name == 'volga' and volga_red(one)[0, 0]:
                distant.append((P, 0, 0))
            elif name == 'volga' and volga_cream(one)[0, 0]:
                distant.append((P, 1, 0))
            elif orm is not None and sample(orm, UV)[2] > 0.6:
                distant.append((P, 3, near.colour('#c8ccd0')))
            else:
                distant.append((P, 2, near.colour(quantised(col))))

    # the game's own number plate in place of theirs, laid over the same rectangle
    for front, tris in used_plates.items():
        p = np.concatenate([P for P, _ in tris])
        a, b = p.min(0), p.max(0)
        print('  plate', 'front' if front else 'rear', 'tris', len(tris), 'size', np.round(b - a, 3), 'at', np.round((a + b) / 2, 3))
        for P, N in tris:
            u = (P[:, 0] - a[0]) / (b[0] - a[0]) if front else (b[0] - P[:, 0]) / (b[0] - a[0])
            v = (b[1] - P[:, 1]) / (b[1] - a[1])
            near.tri(10, P, N, np.stack([u, v], axis=1))

    if 'pillars' in car:
        for side in (1, -1):
            pillar(near, distant, side, *car['pillars']['ends'], car['pillars']['uv'])

    clustered(far, distant)
    far_wheel(wfar, R, tyre[3][0], car['rings'])
    assert len(near.palette) < 256, len(near.palette)

    body = np.concatenate([m['P'] for m in meshes])
    print(name, 'scale', round(scale, 4), 'size', np.round(body.max(0) - body.min(0), 3), 'wheel R', round(R, 3),
          'hubX', round(-hub[0], 3), 'axles', round(hub[2], 3), round(axle_r, 3))
    print('  near', near.count(), 'far', far.count(), 'wheel', wheel.count(), 'far wheel', wfar.count(), 'colours', len(near.palette))
    d = car['driver']
    pal = ','.join('0x%06x' % c for c in near.palette)
    paints = json.dumps([list(p) for p in car['paints']])
    Name = name.upper()
    return f"""// {near.count()} triangles close up, {far.count()} at a distance, plus wheels.
const {Name} = {{
  hubX: {-hub[0]:.3f}, hubY: {R:.3f}, axleF: {hub[2]:.3f}, axleR: {axle_r:.3f}, rearWidth: 1,
  driver: {{ x: {d['x']}, y: {d['y']}, z: {d['z']}, hat: false }},
  randomPlate: true,
  palette: [{pal}], images: {{}},
  paints: {paints},
  sheets: {json.dumps(sheets)},
  body: '{near.pack()}',
  far: '{far.pack()}',
  wheel: '{wheel.pack()}',
  farWheel: '{wfar.pack()}',
}};
export const build{name.capitalize()} = (c1, c2) => makeCar({Name}, c1, c2, {{ cabin: '{name}' }});
"""


def main():
    head = """// GAZ-21 Volga. GENERATED FILE (geometry is packed as base64) by tools/vehicles/imported1970.py; do not edit
// by hand. +Z is forward, metres. Paint groups 0 and 1 are the body and roof at a distance; group 16+ is the author's own texture.
// "Game-ready asset "GAZ 21 Volga"" by Daniel_Bakunin, https://sketchfab.com/3d-models/game-ready-asset-gaz-21-volga-12c336887d8d4abd908a464fc656cdfd
// Under CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/); changed for the game (scaled, repainted, glass, lamps, plates and pillars).
import { makeCar } from './carkit.js';

"""
    parts = [convert(n) for n in CARS]
    with open(OUT_JS, 'w', encoding='utf-8', newline='\n') as f:
        f.write(head + '\n'.join(parts))


if __name__ == '__main__':
    main()
