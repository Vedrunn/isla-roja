"""The game's packed car meshes (src/*.js, made for carkit.js): read them, and write one string back in its place.

A pack is base64 of: number of groups (u8), then per group: group (u8), vertices (u32), indices (u32), vertices of
int16 x3 position / 5000, int8 x3 normal / 127, u8 palette colour (and u16 x2 uv for groups 10 and up), u16 indices.
"""
import base64, os, re, struct
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
#        model:   (file, the constant that holds its data)
WHERE = {'coupe': ('classics', 'COUPE'), 'sedan': ('classics', 'SEDAN'), 'taxi': ('taxi', 'TAXI'), 'cabrio': ('taxi', 'CABRIO'),
         'muscle': ('muscle', 'MUSCLE'), 'volga': ('imported1970', 'VOLGA'), 'chevy': ('sedans1970', 'CHEVY')}


def _find(text, const, field):
    a = text.index('const %s = {' % const)
    m = re.compile(r"\b%s: '([^']*)'" % field).search(text, a)
    return m.start(1), m.end(1)


def source(model):
    return os.path.join(ROOT, 'src', WHERE[model][0] + '.js')


def read(model, field='body', text=None):
    text = text or open(source(model), encoding='utf-8', newline='').read()
    a, b = _find(text, WHERE[model][1], field)
    return unpack(text[a:b])


def write(model, field, groups):
    p = source(model)
    text = open(p, encoding='utf-8', newline='').read()
    a, b = _find(text, WHERE[model][1], field)
    open(p, 'w', encoding='utf-8', newline='').write(text[:a] + pack(groups) + text[b:])


def unpack(b64):
    d = base64.b64decode(b64)
    out, o = [], 1
    for _ in range(d[0]):
        g, nv, ni = struct.unpack_from('<BII', d, o)
        o += 9
        size = 14 if g >= 10 else 10
        raw = np.frombuffer(d, np.uint8, nv * size, o).reshape(nv, size).copy()
        o += nv * size
        idx = np.frombuffer(d, '<u2', ni, o).astype(int).reshape(-1, 3)
        o += ni * 2
        out.append(dict(group=g, raw=raw, idx=idx, P=raw[:, :6].copy().view('<i2').astype(float) / 5000,
                        N=raw[:, 6:9].copy().view(np.int8).astype(float) / 127, C=raw[:, 9]))
    return out


def pack(groups):
    out = [struct.pack('<B', len(groups))]
    for g in groups:
        used = np.unique(g['idx'])
        new = np.zeros(len(g['raw']), int)
        new[used] = np.arange(len(used))
        out.append(struct.pack('<BII', g['group'], len(used), g['idx'].size))
        out.append(g['raw'][used].tobytes())
        out.append(new[g['idx']].astype('<u2').tobytes())
    return base64.b64encode(b''.join(out)).decode()


def palette(model):
    """The palette in linear light is three.js's business; here the hex numbers as they are."""
    text = open(source(model), encoding='utf-8').read()
    a = text.index('const %s = {' % WHERE[model][1])
    m = re.compile(r'palette: (PALETTE|\[[^\]]*\])').search(text, a).group(1)
    if m == 'PALETTE':
        m = re.search(r'const PALETTE = (\[[^\]]*\])', text).group(1)
    return [int(x, 16) for x in re.findall(r'0x([0-9a-f]+)', m)]
