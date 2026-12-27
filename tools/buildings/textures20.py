# The maps of La Armería (building20.py): its plaster, turquoise limewash gone in flakes down to the older cream coat and the brown render
# (6 m a repeat, so the 11 m front hardly shows one); its wood, one unbroken grain with worn varnish (1.2 m); its floor of old cement tiles
# (six by six of them a repeat); the printed things of the shop in one atlas: the painted signs, posters, photographs, chalkboards, the
# pegboard, the cartons' labels; and the scans of the game's own guns (assets/guns) side by side on one sheet. All drawn here (numpy and
# Pillow), but for the photographs (photos20/: the game's own Havana, taken in black and white); nothing is copied from a real brand.
# usage: python textures20.py [<out dir>]   (env ONLY=wall,wood,floor,arms,atlas for some; needs numpy, scipy and Pillow; the letters: the
#        fonts of fonts-crosextra-carlito, fonts-dejavu, fonts-liberation and fonts-inter)
# building20.py takes the atlas' places from ATLAS here.
import os, sys, math, random
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
S, A = 4096, 2048          # the plaster's pixels, and the units of the atlas (its picture is K times as fine)
K = 2
TILE = 6.0                 # metres a repeat of the plaster
WOOD, TILES = 1.2, 6       # metres a repeat of the wood; floor tiles a repeat of the floor
# the guns' sheet: 3 x 3 cells of the scans, the last one walnut, blued and nickelled steel for the guns built from shapes (guns20.py)
ARMS, CELL = ('ak47', 'beretta', 'mauser', 'remington', 'kar98k', 'tommy', 'berettamag', 'tdrum'), 682
STUFF = {'grip': (0, 0, 682, 340), 'bluing': (0, 342, 340, 340), 'nickel': (342, 342, 340, 340)}      # (in the ninth cell)

# name: (x, y, w, h) in the atlas, from its top left
ATLAS = {
    'sign_big': (0, 0, 2048, 300), 'sign_in': (0, 304, 768, 384), 'cuba': (772, 304, 256, 384), 'calendar': (1032, 304, 256, 384),
    'chalk1': (1292, 304, 368, 256), 'chalk2': (1664, 304, 368, 256), 'thermo': (1292, 564, 120, 480), 'notice': (1416, 564, 180, 260),
    'photo0': (0, 692, 320, 224), 'photo1': (324, 692, 320, 224), 'photo2': (648, 692, 320, 224), 'photo3': (972, 692, 316, 224),
    'peg': (0, 920, 960, 560), 'crate1': (964, 920, 324, 224), 'crate2': (964, 1148, 480, 280), 'crate3': (1448, 1148, 360, 224),
    'open': (1600, 564, 260, 130), 'taller': (1600, 698, 260, 90), 'license': (1600, 792, 200, 150), 'target': (1812, 1148, 224, 224),
    'mat': (0, 1484, 512, 288), 'paper': (1864, 564, 170, 230),
}
LABELS = 16                # the cartons' printed fronts: a grid of these, 8 a row, 160 x 112 each
for _i in range(LABELS):
    ATLAS[f'box{_i}'] = (516 + (_i % 8) * 184, 1484 + (_i // 8) * 132, 180, 128)
KRAFT = (516, 1752, 180, 90)
ATLAS['kraft'] = KRAFT


def blur(a, sx, sy=None):
    sy = sx if sy is None else sy
    from scipy import fft
    h, w = a.shape
    fy = np.fft.fftfreq(h)[:, None].astype(np.float32); fx = np.fft.rfftfreq(w)[None, :].astype(np.float32)
    return fft.irfft2(fft.rfft2(a.astype(np.float32), workers=4) * np.exp(-2 * math.pi ** 2 * ((fx * sx) ** 2 + (fy * sy) ** 2)), (h, w), workers=4)


def norm(a):
    a = a - a.mean()
    return a / (a.std() + 1e-9)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def linear(rgb):
    return np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)


def save(rgb, path, q=88):
    from PIL import Image
    Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=q, subsampling=0 if 'nor' in path else 2)


def normal(h, k):
    # (v runs up the wall: a row further down the picture is lower)
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    gy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * 0.5
    n = np.stack([-gx * k, -gy * k, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * 0.5 + 0.5


def plaster(out):
    rng = np.random.default_rng(1948)
    N = lambda: rng.standard_normal((S, S), np.float32)
    px = S / TILE                                                    # pixels a metre
    big, mid, small, fine = norm(blur(N(), 0.36 * px)), norm(blur(N(), 0.1 * px)), norm(blur(N(), 0.028 * px)), norm(blur(N(), 0.007 * px))
    grit = norm(blur(N(), 1.1))
    # how far the coat has gone: broad zones, ragged edges
    q = 0.8 * big + 0.62 * mid + 0.27 * small + 0.11 * fine
    q = norm(q)
    cream = step(0.92, 0.97, q)                                      # the top coat off: the older cream limewash
    render = step(1.5, 1.55, q + 0.16 * norm(blur(N(), 0.05 * px)))   # and that off too: the brown render
    fleck = step(2.15, 2.3, norm(blur(N(), 0.012 * px)) + 0.5 * mid)   # small flakes all over
    thin = step(0.35, 1.0, q) * (1 - cream)                          # the coat thin and pale round the bald places
    streak = np.clip(norm(blur(N(), 0.02 * px, 0.45 * px)) - 1.0, 0, None)
    stain = np.clip(norm(blur(N(), 0.05 * px, 0.5 * px)) - 0.7, 0, None)
    mott, brush = norm(blur(N(), 0.22 * px)), norm(blur(N(), 0.03 * px, 0.03 * px))
    cf, zone = norm(blur(N(), 0.13 * px)) + 0.16 * mid + 0.075 * small + 0.03 * fine, step(0.5, 1.3, norm(blur(N(), 0.5 * px)))
    crack = np.clip((0.013 - np.abs(cf)) / 0.013, 0, 1) * zone * step(0.1, 0.9, norm(blur(N(), 0.12 * px)))
    e = lambda c: np.array(c)[None, None, :]
    f = lambda a: a[..., None]
    top = e((0.60, 0.70, 0.645)) * (1 + 0.045 * f(mott) + 0.03 * f(brush) + 0.012 * f(grit))
    top = top * (1 - f(thin) * 0.55) + e((0.72, 0.775, 0.715)) * f(thin) * 0.55
    older = step(0.7, 1.2, norm(blur(N(), 0.16 * px)) - 0.4 * q)      # patches of a bluer coat
    top = top * (1 - 0.35 * f(older)) + e((0.55, 0.68, 0.675)) * 0.35 * f(older)
    crm = e((0.79, 0.735, 0.635)) * (1 + 0.05 * f(mott) + 0.03 * f(grit) + 0.04 * f(small))
    rnd = e((0.60, 0.515, 0.425)) * (1 + 0.07 * f(mid) + 0.07 * f(grit) + 0.05 * f(fine))
    rgb = top * (1 - f(cream)) + crm * f(cream)
    rgb = rgb * (1 - f(fleck) * 0.8) + crm * f(fleck) * 0.8
    rgb = rgb * (1 - f(render)) + rnd * f(render)
    # the lip of the paint above a bald place throws a line of shade; rain and soot run down
    up = np.roll(cream, int(0.006 * px) + 1, 0); lip = np.clip(cream - up, 0, 1)
    up2 = np.roll(render, int(0.008 * px) + 1, 0); lip2 = np.clip(render - up2, 0, 1)
    rgb *= 1 - 0.32 * f(lip) - 0.34 * f(lip2)
    rgb *= 1 - 0.085 * f(np.clip(streak, 0, 2)) - 0.1 * f(np.clip(stain, 0, 2)) * e((0.8, 0.95, 1.15))
    rgb *= 1 - 0.5 * f(crack)
    # the edge of a flake catches the light on its upper side; the render under it is pitted, with grains of sand and lime in it
    dn = np.roll(cream, -int(0.004 * px) - 1, 0); rgb *= 1 + 0.12 * f(np.clip(cream - dn, 0, 1))
    pit = np.clip(norm(blur(N(), 0.0035 * px)) - 1.5, 0, 1.5) * render; rgb *= 1 - 0.3 * f(pit)
    sand = np.clip(norm(blur(N(), 0.0022 * px)) - 2.0, 0, 1) * np.maximum(render, 0.25 * cream); rgb += 0.16 * f(sand)
    craze = np.clip((0.03 - np.abs(norm(blur(N(), 0.022 * px)))) / 0.03, 0, 1) * step(0.5, 1.3, norm(blur(N(), 0.3 * px))) * (1 - render); rgb *= 1 - 0.13 * f(craze)
    rgb = np.clip(rgb, 0, 1)
    save(rgb, os.path.join(out, 'armeria_wall_diff.jpg'), 82)
    h = 0.5 * fine + 0.12 * grit - 3.4 * cream - 5.0 * render + 0.9 * render * (grit + fine) - 2.0 * fleck - 3.0 * crack + 0.5 * small - 2.0 * pit - 0.6 * craze
    h = blur(h, 0.9); h = h.reshape(S // 2, 2, S // 2, 2).mean((1, 3))       # (its relief at half the size)
    save(normal(h, 0.8), os.path.join(out, 'armeria_wall_nor.jpg'), 84)
    m = linear(rgb).mean((0, 1))
    print('WALLMEAN', m.round(4), float(m.mean().round(4)))


def wood(out, n=2048):
    """Old varnished boards, the grain along x: growth rings drawn out into flames, fibres, pores, a knot or two, scuffs through to the
    bare wood and the grime of hands. Its colour is even: the model's own colour makes it mahogany, pine or paint."""
    rng = np.random.default_rng(1902); N = lambda: rng.standard_normal((n, n), np.float32)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32) / n
    warp = 1.5 * norm(blur(N(), 620, 230)) + 0.17 * norm(blur(N(), 560, 46)) + 0.012 * norm(blur(N(), 300, 7))
    ph = 40 * yy + 0.9 * warp
    for kx, ky, r in ((0.23, 0.31, 0.030), (0.71, 0.77, 0.022)):                  # knots: the rings bend round them
        dx, dy = (xx - kx + 0.5) % 1 - 0.5, (yy - ky + 0.5) % 1 - 0.5
        ph = ph + 1.7 * np.exp(-((dx / 0.10) ** 2 + (dy / 0.035) ** 2)) * np.sign(dy) * (1 - np.exp(-(dy / 0.012) ** 2))
    q = (ph % 1.0)
    ring = q ** 2.2 * (1 - step(0.93, 1.0, q))                                    # (soft early wood, a dark line of late wood)
    fib, fib2 = norm(blur(N(), 330, 0.9)), norm(blur(N(), 210, 3.0))
    pore = np.clip(norm(blur(N(), 16, 0.7)) - 1.8, 0, 1.6)
    tone, hand = norm(blur(N(), 260, 90)), norm(blur(N(), 150, 120))
    worn = step(1.15, 2.2, norm(blur(N(), 60, 26)) + 0.35 * fib2 + 0.5 * tone)     # varnish gone
    scr = np.zeros((n, n), np.float32)
    from PIL import Image, ImageDraw, ImageFilter
    im = Image.new('L', (n, n), 0); d = ImageDraw.Draw(im); rnd = random.Random(7)
    for _ in range(330):
        x, y, L, a = rnd.randrange(n), rnd.randrange(n), rnd.uniform(12, 210) * rnd.random(), rnd.gauss(0, 0.5)
        for ox in (-n, 0, n):
            for oy in (-n, 0, n):
                d.line((x + ox, y + oy, x + ox + L * math.cos(a), y + oy + L * math.sin(a)), fill=rnd.randrange(60, 210), width=rnd.choice((1, 1, 1, 2)))
    scr = np.asarray(im.filter(ImageFilter.GaussianBlur(0.6))).astype(np.float32) / 255
    f = lambda a: a[..., None]
    base = np.array((0.62, 0.56, 0.50), np.float32)
    amp = 0.6 + 0.4 * step(-1.0, 1.2, norm(blur(N(), 420, 34)))
    v = 1 - 0.24 * ring * amp + 0.045 * fib + 0.055 * fib2 - 0.16 * pore + 0.085 * tone
    for kx, ky, r in ((0.23, 0.31, 0.030), (0.71, 0.77, 0.022)):
        dx, dy = (xx - kx + 0.5) % 1 - 0.5, (yy - ky + 0.5) % 1 - 0.5
        rr = np.sqrt((dx / 1.5) ** 2 + dy ** 2) / r
        v = v * (1 - 0.55 * np.exp(-(rr * 1.5) ** 4)) * (1 + 0.1 * np.sin(rr * 22) * np.exp(-rr ** 2))
    rgb = base * f(v)
    rgb = rgb * (1 - 0.4 * f(worn)) + np.array((0.80, 0.72, 0.62), np.float32) * f(0.82 + 0.18 * v) * 0.4 * f(worn)
    rgb = rgb * (1 - 0.34 * f(scr)) + np.array((0.86, 0.76, 0.64), np.float32) * 0.34 * f(scr)
    rgb *= 1 - 0.10 * f(np.clip(hand, 0, 2)) * np.array((0.8, 1.0, 1.15), np.float32)
    rgb = np.clip(rgb, 0, 1)
    save(rgb, os.path.join(out, 'armeria_wood_diff.jpg'), 84)
    h = -1.5 * ring + 0.28 * fib + 0.35 * fib2 - 1.7 * pore - 1.4 * scr - 0.8 * worn
    save(normal(blur(h, 0.8), 0.32), os.path.join(out, 'armeria_wood_nor.jpg'), 82)
    print('WOODMEAN', round(float(linear(rgb).mean()), 4))


def floor(out, n=2048):
    """Old cement tiles, laid square: pale grey and straw, trodden smooth in the middle, chipped at the edges, cracked, the joints black."""
    rng = np.random.default_rng(1912); N = lambda: rng.standard_normal((n, n), np.float32); rnd = random.Random(12)
    t = n / TILES
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    big, mid, small, fine, grit = norm(blur(N(), 170)), norm(blur(N(), 42)), norm(blur(N(), 13)), norm(blur(N(), 4)), norm(blur(N(), 1.0))
    wob = 1.1 * norm(blur(N(), 14))
    u, v = ((xx + wob) % t), ((yy + np.roll(wob, 700, 1)) % t)
    e = np.minimum(np.minimum(u, t - u), np.minimum(v, t - v))                     # pixels from the tile's edge
    i, j = (((xx + wob) // t) % TILES).astype(int), (((yy + np.roll(wob, 700, 1)) // t) % TILES).astype(int)
    pal = [(0.74, 0.69, 0.585), (0.69, 0.655, 0.57), (0.655, 0.63, 0.56), (0.76, 0.715, 0.62), (0.62, 0.605, 0.545)]
    col = np.zeros((TILES, TILES, 3), np.float32); lift = np.zeros((TILES, TILES), np.float32); tx, ty = np.zeros((TILES, TILES), np.float32), np.zeros((TILES, TILES), np.float32)
    for a in range(TILES):
        for b in range(TILES):
            col[a, b] = np.array(pal[(a + b) % 2 * 2 + rnd.randrange(3)]) * rnd.uniform(0.93, 1.05); lift[a, b] = rnd.uniform(-1, 1); tx[a, b], ty[a, b] = rnd.uniform(-1, 1), rnd.uniform(-1, 1)
    chip = step(0.0, 2.0, (6.5 + 5.0 * small + 3.0 * mid + 2.0 * fine) - e) * step(-0.2, 0.6, mid)   # the arrises broken away
    joint = step(3.4, 2.0, e)
    cf = norm(blur(N(), 95)) + 0.16 * mid + 0.075 * small + 0.03 * fine; cr = np.clip((0.011 - np.abs(cf)) / 0.011, 0, 1) * step(0.55, 1.1, norm(blur(N(), 150)))
    cf2 = norm(blur(N(), 60)) + 0.14 * mid + 0.07 * small + 0.03 * fine; cr = np.maximum(cr, np.clip((0.014 - np.abs(cf2)) / 0.014, 0, 1) * step(1.2, 1.7, norm(blur(N(), 110))))
    lost = step(2.45, 2.52, norm(blur(N(), 30)) + 0.35 * small)                     # the face of a tile gone
    pits = np.clip(norm(blur(N(), 2.2)) - 2.0, 0, 1.2)
    f = lambda a: a[..., None]
    rgb = col[i, j] * f(1 + 0.05 * big + 0.05 * mid + 0.035 * small + 0.03 * fine + 0.022 * grit)
    under = np.array((0.50, 0.44, 0.36), np.float32) * f(1 + 0.10 * small + 0.10 * fine + 0.06 * grit)
    rgb = rgb * (1 - f(np.maximum(lost, chip * 0.75))) + under * f(np.maximum(lost, chip * 0.75))
    grime = np.clip(np.exp(-e / 26.0) * (0.55 + 0.3 * mid), 0, 0.7) * 0.42 + 0.10 * np.clip(big, 0, 2) + 0.09 * np.clip(norm(blur(N(), 24)) - 0.7, 0, 2)
    rgb *= 1 - f(np.clip(grime, 0, 0.7)) * np.array((0.82, 0.97, 1.15), np.float32)
    rgb *= 1 - 0.62 * f(cr); rgb *= 1 - 0.35 * f(pits); rgb *= 1 - 0.72 * f(joint)
    scuff = np.clip(norm(blur(N(), 30, 1.6)) - 2.0, 0, 1) + np.clip(norm(blur(N(), 1.6, 26)) - 2.1, 0, 1); rgb += 0.045 * f(scuff)
    rgb = np.clip(rgb, 0, 1)
    save(rgb, os.path.join(out, 'armeria_floor_diff.jpg'), 84)
    h = lift[i, j] * 1.2 + tx[i, j] * (u / t - 0.5) * 7 + ty[i, j] * (v / t - 0.5) * 7 + 0.35 * small + 0.16 * fine + 0.05 * grit - 4.2 * joint - 2.6 * chip - 3.0 * lost - 2.6 * cr - 1.1 * pits
    save(normal(blur(h, 0.8), 0.55), os.path.join(out, 'armeria_floor_nor.jpg'), 82)
    print('FLOORMEAN', round(float(linear(rgb).mean()), 4))


def arms(out):
    """The scans of the game's guns on one sheet (diff, nor, arm), and in the last cell walnut and two steels."""
    from PIL import Image
    rng = np.random.default_rng(1898); src = os.path.join(HERE, '..', '..', 'assets', 'guns'); n, c = 2048, CELL
    for k, fill in (('diff', (40, 36, 32)), ('nor', (128, 128, 255)), ('arm', (255, 128, 128))):
        im = Image.new('RGB', (n, n), fill)
        for q, g in enumerate(ARMS):
            im.paste(Image.open(os.path.join(src, f'{g}_{k}.jpg')).convert('RGB').resize((c, c), Image.LANCZOS), (q % 3 * c, q // 3 * c))
        a = np.asarray(im).astype(np.float32) / 255
        a = a.copy(); ox, oy = 2 * c, 2 * c
        rng = np.random.default_rng(5); N = lambda h, w, sx, sy=None: norm(blur(rng.standard_normal((h, w), np.float32), sx, sy))
        for name, (x, y, w, h) in STUFF.items():
            if name == 'grip':
                yy = np.mgrid[0:h, 0:w][0] / h
                ph = 5 * yy + 0.6 * N(h, w, 120, 26) + 0.12 * N(h, w, 40, 8); r = (ph % 1) ** 2; fib = N(h, w, 40, 0.9); wear = step(0.9, 2.2, N(h, w, 46, 22))
                d_ = np.array((0.40, 0.235, 0.135)) * (1 - 0.42 * r + 0.07 * fib - 0.2 * np.clip(N(h, w, 7, 0.8) - 1.6, 0, 1))[..., None]
                d_ = d_ * (1 - 0.35 * wear[..., None]) + np.array((0.55, 0.36, 0.22)) * 0.35 * wear[..., None]
                hh, rough, met = -0.6 * r + 0.2 * fib, 0.42 + 0.2 * wear, 0.0
            else:
                blue = name == 'bluing'; wear = step(1.0, 2.0, N(h, w, 26, 9) + 0.4 * N(h, w, 4)); spot = np.clip(N(h, w, 3) - 1.9, 0, 1)
                d_ = np.array((0.155, 0.16, 0.185) if blue else (0.68, 0.67, 0.64)) * (1 + 0.08 * N(h, w, 30) + 0.05 * N(h, w, 60, 1))[..., None]
                d_ = d_ * (1 - 0.5 * wear[..., None]) + np.array((0.36, 0.35, 0.33) if blue else (0.78, 0.75, 0.68)) * 0.5 * wear[..., None]
                d_ *= 1 - spot[..., None] * np.array((0.2, 0.45, 0.6)); hh, rough, met = 0.25 * N(h, w, 50, 0.9) - 0.6 * spot, (0.36 if blue else 0.24) + 0.18 * wear + 0.25 * spot, 0.92
            if k == 'diff':
                p = d_
            elif k == 'nor':
                p = normal(blur(hh, 0.8), 0.35)
            else:
                p = np.stack([np.ones((h, w)), np.ones((h, w)) * rough, np.ones((h, w)) * met], -1)
            a[oy + y:oy + y + h, ox + x:ox + x + w] = np.clip(p, 0, 1)
        save(a, os.path.join(out, f'armeria_arms_{k}.jpg'), 86)
    print('arms written')


# ------------------------------------------------------------------ the atlas
def atlas(out):
    from PIL import Image, ImageDraw, ImageFont, ImageFilter
    rnd, rng = random.Random(1948), np.random.default_rng(48)
    img = Image.new('RGB', (A * K, A * K), (150, 126, 92))
    FD = '/usr/share/fonts/truetype/'
    FONT = {'sans': FD + 'crosextra/Carlito-Bold.ttf', 'heavy': '/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf', 'serif': FD + 'dejavu/DejaVuSerif-Bold.ttf', 'mono': FD + 'liberation/LiberationMono-Bold.ttf', 'chalk': FD + 'crosextra/Carlito-Italic.ttf' if os.path.exists(FD + 'crosextra/Carlito-Italic.ttf') else FD + 'crosextra/Carlito-Bold.ttf'}

    def fnt(k, s):
        return ImageFont.truetype(FONT[k], int(s))

    def words(im, box, s, font, fill, track=0.0, shadow=None):
        """`s` fitted into box (x, y, w, h): stretched to it, as a sign painter fits his letters."""
        x, y, w, h = box
        f = fnt(font, 200)
        pen, gl = 0, []
        for ch in s:
            gl.append((ch, pen)); pen += f.getlength(ch) * (1 + track)
        m = Image.new('L', (int(pen) + 40, 330), 0)
        d = ImageDraw.Draw(m)
        for ch, p in gl:
            d.text((20 + p, 30), ch, font=f, fill=255)
        m = m.crop(m.getbbox()).resize((max(1, int(w)), max(1, int(h))), Image.LANCZOS)
        if shadow:
            dx, dy, col = shadow
            for k in range(1, max(abs(dx), abs(dy)) + 1):
                q = k / max(abs(dx), abs(dy))
                im.paste(Image.new('RGB', m.size, col), (int(x + dx * q), int(y + dy * q)), m)
        im.paste(Image.new('RGB', m.size, fill), (int(x), int(y)), m)

    def noise(h, w, sx, sy=None):
        return norm(blur(rng.standard_normal((h, w)), sx, sy))

    def aged(im, wear=0.5, rust=0.0, dirt=0.4, under=(226, 212, 180), s=1):
        """Old paint: chips, scuffs, grime along the edges, rust run from the screws."""
        a = np.asarray(im).astype(float) / 255
        h, w = a.shape[:2]
        n = noise(h, w, 14 * s) * 0.6 + noise(h, w, 4 * s) * 0.5 + noise(h, w, 1.3 * s) * 0.4
        m = step(2.0 - wear, 2.12 - wear, n)[..., None] * 0.8
        a = a * (1 - m) + np.array(under) / 255 * m * (0.92 + 0.05 * noise(h, w, 2 * s)[..., None])
        yy, xx = np.mgrid[0:h, 0:w]
        edge = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy)) / (26.0 * s)
        g = np.exp(-edge) * np.clip(0.55 + 0.35 * noise(h, w, 18 * s), 0, 1) * 0.6 * dirt + 0.05 * dirt * noise(h, w, 30 * s) + 0.08 * dirt * np.clip(noise(h, w, 2.5 * s, 60 * s) - 0.6, 0, 2)
        a *= 1 - np.clip(g, 0, 0.8)[..., None] * np.array((0.75, 0.95, 1.15))
        if rust:
            r = np.zeros((h, w))
            for _ in range(int(rust * 16)):
                x0, y0 = rng.integers(4, w - 4), rng.choice((rng.integers(0, 14 * s), rng.integers(0, h // 2)))
                L, wd = rng.uniform(0.2, 0.7) * h, rng.uniform(2, 6) * s
                r = np.maximum(r, np.exp(-((xx - x0) / wd) ** 2) * np.where(yy > y0, np.exp(-(yy - y0) / L), 0) * rng.uniform(0.3, 0.9))
            r = np.clip(r * (0.8 + 0.3 * noise(h, w, 3 * s)), 0, 0.85)[..., None]
            a = a * (1 - r) + a * np.array((0.72, 0.42, 0.22)) * r
        a *= 1 + 0.018 * noise(h, w, 1 * s)[..., None]
        return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))

    def put(name, im):
        x, y, w, h = [v * K for v in ATLAS[name]]
        img.paste(im.resize((w, h), Image.LANCZOS) if im.size != (w, h) else im, (x, y))

    def new(name, col, k=1):
        w, h = ATLAS[name][2] * k, ATLAS[name][3] * k
        im = Image.new('RGB', (w, h), col)
        return im, ImageDraw.Draw(im), w, h

    INK, RED, CREAM = (38, 34, 30), (158, 42, 34), (231, 218, 188)
    # ---- the sign over the front: tall red letters with a yellow shade on cream
    im, d, w, h = new('sign_big', (229, 217, 190), 2)
    words(im, (680, 104, 2720, 372), 'ARMERIA', 'heavy', RED, 0.015, (-32, 28, (214, 170, 84)))
    put('sign_big', aged(im, 0.42, 1.2, 0.75, (236, 226, 202), 2))

    def rifle(d, x, y, L, flip=False, col=INK):
        """A little sporting rifle, L long, its butt at x."""
        p = [(0, .035), (.0, .15), (.035, .16), (.23, .085), (.27, .13), (.3, .125), (.29, .075), (.6, .06), (.62, .04), (1, .035), (1, .018), (.42, .012), (.4, -.015), (.33, -.015), (.32, .01), (.24, .012), (.2, .03)]
        d.polygon([(x + (1 - a if flip else a) * L, y + b * L) for a, b in p], fill=col)
    # ---- the sign on the pegboard wall
    im, d, w, h = new('sign_in', CREAM, 2)
    for k, c in ((14, INK), (22, CREAM)):
        d.rounded_rectangle((k, k, w - k, h - k), 26, outline=c, width=7)
    rifle(d, 90, 130, 330); rifle(d, w - 420, 130, 330, True)
    words(im, (450, 92, w - 900, 112), 'ARMERÍA', 'sans', INK, 0.12)
    words(im, (150, 262, w - 300, 220), 'EL CAZADOR', 'sans', RED, 0.03)
    words(im, (170, 560, w - 340, 92), 'VENTA Y REPARACIÓN DE ARMAS', 'sans', INK, 0.03)
    put('sign_in', aged(im, 0.25, 1.1, 0.7, (190, 170, 130)))
    # ---- the travel poster
    im, d, w, h = new('cuba', (238, 196, 116), 2)
    for i in range(h):
        t = i / h
        d.line((0, i, w, i), fill=tuple(int(a + (b - a) * min(1, t * 1.6)) for a, b in zip((62, 140, 150), (244, 196, 110))))
    d.ellipse((w * .5, h * .3, w * .86, h * .3 + w * .36), fill=(232, 104, 60))
    d.rectangle((0, h * .6, w, h * .74), fill=(28, 118, 132)); d.polygon([(0, h * .74), (w, h * .68), (w, h), (0, h)], fill=(222, 178, 104))
    d.polygon([(w * .52, h * .6), (w * .56, h * .5), (w * .7, h * .5), (w * .71, h * .42), (w * .75, h * .42), (w * .76, h * .5), (w * .95, h * .5), (w * .95, h * .6)], fill=(70, 78, 92))
    for x0, y0, x1, y1 in ((.2, .86, .3, .4), (.12, .92, .1, .52)):
        d.line([(w * (x0 + (x1 - x0) * t + .03 * math.sin(t * 3)), h * (y0 + (y1 - y0) * t)) for t in np.linspace(0, 1, 20)], fill=(74, 48, 34), width=16)
        for a in range(0, 360, 40):
            c, s_ = math.cos(math.radians(a)), math.sin(math.radians(a))
            d.line([(w * x1 + c * t * w * .24, h * y1 + s_ * t * w * .13 + (t ** 2) * w * .1) for t in np.linspace(0, 1, 12)], fill=(24, 84, 56), width=20)
    words(im, (40, 34, w - 80, 150), 'Cuba', 'serif', (246, 236, 206), 0.0, (6, 6, (150, 40, 32)))
    words(im, (70, h - 84, w - 140, 44), 'PERLA DE LAS ANTILLAS', 'sans', (150, 40, 32), 0.04)
    put('cuba', aged(im, 0.05, 0, 0.55))
    # ---- the almanac: the harbour over the month
    im, d, w, h = new('calendar', (238, 230, 210), 2)
    for i in range(int(h * .42)):
        t = i / (h * .42)
        d.line((20, i + 20, w - 20, i + 20), fill=tuple(int(a + (b - a) * t) for a, b in zip((120, 164, 184), (226, 208, 176))))
    d.rectangle((20, h * .33, w - 20, h * .45), fill=(58, 110, 126)); d.rectangle((20, h * .26, w * .5, h * .33), fill=(122, 104, 86)); d.rectangle((w * .12, h * .16, w * .16, h * .3), fill=(196, 184, 160))
    d.polygon([(w * .55, h * .35), (w * .9, h * .35), (w * .86, h * .38), (w * .6, h * .38)], fill=(60, 44, 38)); d.line((w * .72, h * .35, w * .72, h * .2), fill=(60, 44, 38), width=5)
    words(im, (150, h * .48, w - 300, 44), 'JULIO 1970', 'sans', RED, 0.06)
    for k, ch in enumerate('LMMJVSD'):
        d.text((34 + k * 65, h * .565), ch, font=fnt('sans', 40), fill=INK)
    for n in range(1, 32):
        k = n + 1            # (the first a Wednesday)
        d.text((30 + (k % 7) * 65, h * .625 + (k // 7) * 52), str(n), font=fnt('sans', 42), fill=RED if k % 7 == 6 else INK)
    put('calendar', aged(im, 0.0, 0, 0.35))
    # ---- the price boards, in chalk (the shop's own prices: places.js STOCK)
    for name, title, rows in (('chalk1', 'ARMAS', (('Mauser C96', '140'), ('Remington 31', '210'), ('Thompson', '320'), ('AK 7.62', '480'), ('Kar 98k', '650'))),
                              ('chalk2', 'MUNICIONES', (('7.65  caja 12', '12'), ('cal. 12  caja 8', '16'), ('7.63  caja 10', '20'), ('7.92  caja 5', '35'), ('.45  caja 50', '45')))):
        im, d, w, h = new(name, (38, 46, 42), 2)
        a = np.asarray(im).astype(float) + (noise(h, w, 40, 14) * 7 + noise(h, w, 8) * 3)[..., None]
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
        words(im, (w * .5 - 34 * len(title) / 2, 26, 34 * len(title), 50), title, 'chalk', (226, 226, 214), 0.1)
        d.line((60, 92, w - 60, 88), fill=(190, 190, 180), width=4)
        for i, (t, p) in enumerate(rows):
            d.text((44, 104 + i * 74), t, font=fnt('chalk', 64), fill=(214, 214, 204)); d.text((w - 170, 102 + i * 74), '$' + p, font=fnt('chalk', 66), fill=(236, 222, 168))
        g = np.asarray(im).astype(float); g *= (1 - 0.16 * np.clip(noise(h, w, 2), 0, 2))[..., None]
        im = Image.fromarray(np.clip(g, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im); d.rectangle((0, 0, w - 1, h - 1), outline=(96, 64, 38), width=20)
        put(name, im)
    # ---- the enamelled thermometer: a drink nobody ever bottled
    im, d, w, h = new('thermo', (244, 190, 52), 2)
    d.ellipse((14, 16, w - 14, 212), fill=(244, 238, 222)); d.chord((14, 16, w - 14, 212), 180, 360, fill=(178, 40, 34)); d.chord((14, 16, w - 14, 212), 0, 180, fill=(38, 84, 128)); d.rectangle((14, 92, w - 14, 136), fill=(244, 238, 222))
    words(im, (34, 98, w - 68, 34), 'TROPICUBA', 'sans', (178, 40, 34))
    d.rounded_rectangle((w / 2 - 22, 232, w / 2 + 22, 730), 20, fill=(244, 238, 222), outline=(60, 50, 40), width=4); d.rectangle((w / 2 - 5, 420, w / 2 + 5, 724), fill=(190, 36, 30))
    for k in range(17):
        y = 252 + k * 28
        d.line((w / 2 + 24, y, w / 2 + (56 if k % 4 == 0 else 40), y), fill=(60, 50, 40), width=4); d.line((w / 2 - 24, y, w / 2 - (56 if k % 4 == 0 else 40), y), fill=(60, 50, 40), width=4)
    d.ellipse((20, 744, w - 20, h - 14), fill=(178, 40, 34)); words(im, (40, 800, w - 80, 34), 'REFRESCA', 'sans', (244, 238, 222)); words(im, (52, 850, w - 104, 30), '5 CENTAVOS', 'sans', (244, 190, 52))
    put('thermo', aged(im, 0.4, 0.5, 0.35, (120, 84, 60)))
    # ---- the bill on the door
    im, d, w, h = new('notice', (232, 222, 196), 2)
    words(im, (30, 26, w - 60, 54), 'TEMPORADA', 'sans', INK, 0.02); words(im, (60, 92, w - 120, 46), 'DE CAZA', 'sans', RED, 0.04)
    rifle(d, 30, 210, w - 60); rifle(d, 30, 270, w - 60, True)
    for k in range(5):
        d.rectangle((34, 360 + k * 26, w - 34 - (90 if k == 4 else rnd.randrange(30)), 368 + k * 26), fill=(110, 100, 88))
    put('notice', aged(im, 0.15, 0, 0.4))
    def photo(q, path):
        """An old silver print of a picture: grey, a little soft and foxed, its white border yellowed."""
        w, h = [v * K for v in ATLAS[f'photo{q}'][2:]]
        im = Image.open(path).convert('L'); k = max(w / im.size[0], h / im.size[1]); im = im.resize((int(im.size[0] * k + 1), int(im.size[1] * k + 1)), Image.LANCZOS)
        ox, oy = (im.size[0] - w) // 2, (im.size[1] - h) // 2; a = np.asarray(im.crop((ox, oy, ox + w, oy + h))).astype(float)
        lo, hi = np.percentile(a, (1, 99)); a = np.clip((a - lo) / (hi - lo + 1), 0, 1); a = a * a * (3 - 2 * a) * 0.35 + a * 0.65
        yy, xx = np.mgrid[0:h, 0:w]; a = 0.09 + 0.80 * a * (1 - 0.5 * ((xx / w - .5) ** 2 + (yy / h - .5) ** 2) * 1.5) + 0.02 * noise(h, w, 1.1) + 0.03 * np.clip(noise(h, w, 70), 0, 2)
        a = blur(a, 0.8); p = np.stack([a, a * .945, a * .83], -1); b = 26
        e = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy)); p[e < b] = np.array((.86, .82, .72)); p *= (1 - 0.05 * np.clip(noise(h, w, 30), 0, 2))[..., None]
        put(f'photo{q}', Image.fromarray((np.clip(p, 0, 1) * 255).astype(np.uint8)))
    # ---- the photographs: hunters and their dogs, a fishing party, the shop in 1948
    for q in range(4):
        shot = os.path.join(HERE, 'photos20', f'photo{q}.jpg')
        if os.path.exists(shot):
            photo(q, shot); continue
        w, h = ATLAS[f'photo{q}'][2] * 2, ATLAS[f'photo{q}'][3] * 2
        im = Image.new('L', (w, h), 176); d = ImageDraw.Draw(im)
        for i in range(h):
            d.line((0, i, w, i), fill=int(205 - 60 * i / h))
        d.polygon([(0, h * .5)] + [(w * k / 8, h * (.42 + .07 * math.sin(k * 1.9 + q))) for k in range(9)] + [(w, h * .5), (w, h), (0, h)], fill=112); d.rectangle((0, h * .72, w, h), fill=132)
        if q == 3:
            d.rectangle((w * .1, h * .16, w * .9, h * .78), fill=168); d.rectangle((w * .16, h * .2, w * .84, h * .32), fill=216); d.rectangle((w * .42, h * .38, w * .58, h * .78), fill=40)
            words3 = Image.new('RGB', (w, h)); words(words3, (w * .26, h * .225, w * .48, h * .07), 'ARMERIA', 'heavy', (70, 70, 70)); im.paste(70, (0, 0), words3.convert('L').point(lambda v: 255 if v > 30 else 0))
            for a in (.2, .66):
                d.rectangle((w * a, h * .4, w * (a + .15), h * .62), fill=62)
        n = (5, 3, 4, 2)[q]
        for k in range(n):
            cx, s_ = w * (k + 1) / (n + 1) + rnd.uniform(-14, 14), h * rnd.uniform(.27, .31)
            y0, tone = h * rnd.uniform(.3, .37), rnd.choice((64, 84, 178, 196, 150))
            d.polygon([(cx - s_ * .3, y0 + s_ * .38), (cx + s_ * .3, y0 + s_ * .38), (cx + s_ * .27, y0 + s_ * 1.15), (cx - s_ * .27, y0 + s_ * 1.15)], fill=tone)
            for g in (-1, 1):
                d.line((cx + g * s_ * .27, y0 + s_ * .42, cx + g * s_ * .36, y0 + s_ * 1.05), fill=max(20, tone - 14), width=15); d.rectangle((cx + g * s_ * .13 - 13, y0 + s_ * 1.13, cx + g * s_ * .13 + 13, y0 + s_ * 1.95), fill=max(30, tone - 60))
            d.ellipse((cx - s_ * .13, y0, cx + s_ * .13, y0 + s_ * .34), fill=136); d.ellipse((cx - s_ * .23, y0 - 2, cx + s_ * .23, y0 + s_ * .11), fill=54 if k % 2 else 214); d.rectangle((cx - s_ * .13, y0 - s_ * .1, cx + s_ * .13, y0 + s_ * .06), fill=54 if k % 2 else 214)
            if q != 2:
                d.line((cx + s_ * .2, y0 + s_ * 1.3, cx + s_ * .52, y0 - s_ * .1), fill=30, width=8)
        if q == 2:
            d.ellipse((w * .38, h * .28, w * .62, h * .9), fill=76); d.ellipse((w * .42, h * .32, w * .54, h * .86), fill=170); d.line((w * .5, h * .32, w * .5, h * .1), fill=40, width=6)
        elif q != 3:
            d.ellipse((w * .1, h * .72, w * .26, h * .84), fill=58); d.ellipse((w * .23, h * .66, w * .3, h * .76), fill=58)
        im = im.filter(ImageFilter.GaussianBlur(3.2))
        a = np.asarray(im).astype(float) * (1 + 0.05 * noise(h, w, 1.4)); a = (a - 90) * 1.12 + 84
        yy, xx = np.mgrid[0:h, 0:w]; a *= 1 - 0.45 * (((xx / w - .5) ** 2 + (yy / h - .5) ** 2) * 1.6)
        im = Image.fromarray(np.clip(np.stack([a, a * .95, a * .84], -1), 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im); d.rectangle((0, 0, w - 1, h - 1), outline=(226, 218, 198), width=36)
        put(f'photo{q}', im)
    # ---- the pegboard: tan hardboard, a hole every 4 cm (the board: 2.1 x 1.225 m)
    im, d, w, h = new('peg', (134, 86, 50), 2)
    a = np.asarray(im).astype(float) * (1 + 0.045 * noise(h, w, 160) + 0.03 * noise(h, w, 34, 3) + 0.03 * noise(h, w, 5) + 0.03 * noise(h, w, 1))[..., None]
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im); st = w / 52.5
    for i in range(52):
        for j in range(int(h / st)):
            x, y = (i + .75) * st, (j + .75) * st
            d.arc((x - 6.4, y - 5.6, x + 6.4, y + 7.4), 15, 165, fill=(172, 118, 74), width=2); d.ellipse((x - 5, y - 5, x + 5, y + 5), fill=(40, 24, 14))
    put('peg', im)
    # ---- the crates: planks, stencilled
    for name, rows in (('crate1', ('MUNICIONES', 'CAL .30 - 500')), ('crate2', ('ARMERÍA', 'LA HABANA')), ('crate3', ('MUNICIONES', 'HECHO EN CUBA'))):
        im, d, w, h = new(name, (164, 122, 78), 2)
        a = np.asarray(im).astype(float) * (1 + 0.07 * noise(h, w, 80, 1.6) + 0.05 * noise(h, w, 26, 6) + 0.05 * noise(h, w, 90, 40))[..., None]
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im); n = 4
        for i, t in enumerate(rows):
            words(im, (w * .12, h * (.17 + .36 * i), w * .76, h * (.24 if i == 0 or name == 'crate2' else .13)), t, 'sans', (58, 40, 28), 0.05)
        if name != 'crate2':
            words(im, (w * .3, h * .74, w * .4, h * .1), 'FRAGIL', 'sans', (96, 38, 28), 0.08)
        a = np.asarray(im).astype(float)
        for k in range(1, n):
            y = int(h * k / n); a[y - 3:y + 3] *= .32; a[y + 3:y + 7] *= 1.12
        for x in (w * .05, w * .95):
            for k in range(n):
                y = int(h * (k + .5) / n); a[y - 5:y + 5, int(x) - 5:int(x) + 5] *= .35
        put(name, aged(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), 0.1, 0.4, 0.7, (150, 116, 80)))
    # ---- small plates and papers
    im, d, w, h = new('open', (34, 78, 62), 2); d.rectangle((12, 12, w - 12, h - 12), outline=CREAM, width=6); words(im, (60, 56, w - 120, 140), 'ABIERTO', 'sans', CREAM, 0.05); put('open', aged(im, 0.2, 0, 0.4))
    im, d, w, h = new('taller', CREAM, 2); words(im, (60, 46, w - 120, 88), 'TALLER', 'sans', INK, 0.12); put('taller', aged(im, 0.2, 0, 0.5))
    im, d, w, h = new('license', (234, 226, 204), 2); d.rectangle((14, 14, w - 14, h - 14), outline=(120, 96, 60), width=5); words(im, (80, 44, w - 160, 40), 'LICENCIA', 'serif', INK)
    for k in range(5):
        d.rectangle((60, 116 + k * 24, w - 60 - rnd.randrange(60), 121 + k * 24), fill=(120, 112, 100))
    d.ellipse((w - 120, h - 108, w - 50, h - 38), fill=(158, 42, 34)); put('license', im)
    im, d, w, h = new('target', (232, 224, 204), 2)
    for k in range(7):
        r = w * (.46 - .064 * k); d.ellipse((w / 2 - r, h / 2 - r, w / 2 + r, h / 2 + r), fill=(38, 36, 34) if k >= 3 else (232, 224, 204), outline=(38, 36, 34) if k < 3 else (232, 224, 204), width=4)
    for _ in range(9):
        x, y = w / 2 + rnd.gauss(0, w * .09), h / 2 + rnd.gauss(0, w * .09); d.ellipse((x - 9, y - 9, x + 9, y + 9), fill=(196, 160, 110))
    put('target', im)
    im, d, w, h = new('paper', (222, 214, 192), 2); words(im, (30, 24, w - 60, 44), 'EL DIARIO', 'serif', INK); d.rectangle((30, 90, w - 30, 210), fill=(120, 114, 104))
    for k in range(20):
        for c in range(2):
            d.rectangle((30 + c * 145, 226 + k * 11, 30 + c * 145 + rnd.randrange(105, 132), 230 + k * 11), fill=(128, 122, 112))
    put('paper', im)
    im, d, w, h = new('mat', (188, 172, 132), 2); a = np.asarray(im).astype(float) * (1 + 0.05 * noise(h, w, 1, 6) + 0.05 * noise(h, w, 6, 1) + 0.09 * noise(h, w, 30))[..., None]
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im); d.rectangle((16, 16, w - 17, h - 17), outline=(118, 92, 60), width=9)
    for _ in range(9):
        x, y, r = rnd.randrange(w), rnd.randrange(h), rnd.randrange(12, 60); d.ellipse((x - r, y - r * .7, x + r, y + r * .7), fill=(158, 141, 106))
    a, b = np.asarray(im).astype(float), np.asarray(im.filter(ImageFilter.GaussianBlur(14))).astype(float)
    put('mat', Image.fromarray(np.clip(b * (1 + 0.06 * noise(h, w, 1, 6) + 0.06 * noise(h, w, 6, 1)) [..., None] * 0.65 + a * 0.35, 0, 255).astype(np.uint8)))
    # ---- the cartons: every maker is made up
    MAKERS = [('EL TIGRE', '7.65', (176, 38, 32), (240, 226, 190)), ('HABANERA', '.38', (232, 214, 172), (150, 36, 30)), ('CAIMAN', '12', (36, 88, 60), (238, 214, 120)), ('ROJAS', '9 mm', (226, 172, 44), (40, 34, 30)),
              ('GAVILAN', '.45', (34, 66, 112), (236, 226, 200)), ('PALMA', '16', (222, 206, 160), (36, 84, 56)), ('CORONA', '.22', (150, 34, 30), (236, 196, 92)), ('EL CAZADOR', '12', (196, 150, 92), (60, 36, 24)),
              ('SIERRA', '.30', (196, 156, 104), (40, 32, 28)), ('FARO', '7.92', (226, 218, 196), (34, 66, 112)), ('GUAMA', '20', (190, 88, 36), (242, 230, 200)), ('ESTRELLA', '.38', (42, 40, 40), (222, 176, 70)),
              ('CENTRO', '7.63', (122, 142, 128), (40, 34, 30)), ('RAYO', '.44', (236, 200, 60), (160, 36, 30)), ('MONTE', '7.62', (198, 160, 110), (120, 36, 28)), ('BUFALO', '10', (110, 60, 36), (236, 214, 170))]
    for i, (mk, cal, bg, fg) in enumerate(MAKERS):
        im, d, w, h = new(f'box{i}', bg, 2)
        if i % 3 == 0:
            d.rectangle((0, h * .62, w, h), fill=fg); c2 = bg
        elif i % 3 == 1:
            d.rectangle((16, 16, w - 16, h - 16), outline=fg, width=7); c2 = fg
        else:
            d.polygon([(w * .62, 0), (w, 0), (w, h), (w * .4, h)], fill=tuple(int(v * .8) for v in bg)); c2 = fg
        words(im, (34, 34, w - 68, 64), mk, 'sans', fg, 0.02); words(im, (w * .5 - 24 * len(cal), h * .66, 48 * len(cal), 56), cal, 'heavy', c2)
        words(im, (w * .22, h * .45, w * .56, 24), 'CARTUCHOS', 'sans', fg, 0.05)
        put(f'box{i}', aged(im, 0.1, 0, 0.32))
    x, y, w, h = [v * K for v in KRAFT]
    a = np.ones((h, w, 3)) * np.array((168, 134, 92)) * (1 + 0.04 * noise(h, w, 8) + 0.03 * noise(h, w, 1))[..., None]
    img.paste(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), (x, y))
    img.save(os.path.join(out, 'armeria_print_diff.jpg'), quality=86)
    # ---- its relief (the holes of the pegboard, the planks of the crates, chipped paint) and its gloss: glass over the photographs, enamel, paint, card
    lum = np.asarray(img.convert('L').resize((A, A), Image.LANCZOS)).astype(np.float32) / 255
    hgt, rough = np.zeros((A, A), np.float32), np.full((A, A), 0.78, np.float32)
    for name, (x, y, w, h) in ATLAS.items():
        c = np.s_[y:y + h, x:x + w]; k = 26 if name == 'peg' else 20 if name.startswith('crate') else 5 if name.startswith('sign') else 0
        if k:
            hgt[c] = (lum[c] - blur(lum[c], 7)) * k * (1 if not name.startswith('sign') else -1)
        rough[c] = {'sign_big': 0.5, 'sign_in': 0.45, 'thermo': 0.22, 'peg': 0.62, 'chalk1': 0.92, 'chalk2': 0.92, 'open': 0.35, 'taller': 0.5}.get(name, 0.1 if name.startswith('photo') else 0.42 if name.startswith('box') else 0.8) + 0.1 * (0.5 - lum[c])
    save(normal(hgt, 0.5), os.path.join(out, 'armeria_print_nor.jpg'), 84)
    arm = np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], -1)
    Image.fromarray((np.clip(arm, 0, 1) * 255).astype(np.uint8)).resize((A // 2, A // 2), Image.BOX).save(os.path.join(out, 'armeria_print_arm.jpg'), quality=88)
    print('atlas written')


if __name__ == '__main__':
    OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', 'assets', 'buildings')
    what = os.environ.get('ONLY', 'wall,wood,floor,arms,atlas').split(',')
    for name, fn in (('wall', plaster), ('wood', wood), ('floor', floor), ('arms', arms), ('atlas', atlas)):
        if name in what:
            fn(OUT)
