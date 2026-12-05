"""List and draw road ends that do not touch another road."""
import json, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

def dangling(roads, tol=1.3):
    pts, owner = [], []
    for i, r in enumerate(roads):
        p = np.asarray(r['pts'], float)
        # densify so "touching a road" means touching its line, not only its vertices
        for a, b in zip(p[:-1], p[1:]):
            n = max(1, int(np.hypot(*(b - a)) // 1))
            for k in range(n): pts.append(a + (b - a) * k / n); owner.append(i)
        pts.append(p[-1]); owner.append(i)
    pts = np.asarray(pts); owner = np.asarray(owner)
    tree = cKDTree(pts)
    out = []
    for i, r in enumerate(roads):
        p = r['pts']
        if p[0] == p[-1]: continue
        for e in (p[0], p[-1]):
            near = tree.query_ball_point(e, tol)
            if not any(owner[j] != i for j in near):
                out.append((i, e))
    return out

if __name__ == '__main__':
    d = json.load(open('data/roads.json'))
    dl = dangling(d['roads'])
    print('dangling ends:', len(dl))
    img = Image.open('source/roads.webp').convert('RGB'); dr = ImageDraw.Draw(img)
    for r in d['roads']:
        dr.line([tuple(p) for p in r['pts']], fill=(255, 0, 0) if r['kind'] == 'main' else (0, 140, 255), width=2)
    for i, (x, y) in dl:
        dr.ellipse([x - 6, y - 6, x + 6, y + 6], outline=(255, 0, 255), width=3)
    img.save('tools/debug/dangling.png')

def holes(roads, scale=4, m_per_px=None, max_hole_m2=150):
    """Little pockets of ground boxed in by road surface at a junction = visible gaps."""
    if m_per_px is None:
        from world import M_PER_PX as m_per_px
    from scipy import ndimage as ndi
    W, H = 1672 * scale, 941 * scale
    img = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(img)
    for r in roads:
        w = (14 if r['kind'] == 'main' else 8) / m_per_px * scale
        pts = [(x * scale, y * scale) for x, y in r['pts']]
        dr.line(pts, fill=255, width=max(1, int(round(w))), joint='curve')
        for x, y in (pts[0], pts[-1]):
            dr.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=255)
    a = np.asarray(img) == 0
    lab, n = ndi.label(a)
    sizes = ndi.sum(a, lab, range(1, n + 1))
    px_m2 = (m_per_px / scale) ** 2
    small = [i + 1 for i, s in enumerate(sizes) if s * px_m2 < max_hole_m2]
    cents = ndi.center_of_mass(a, lab, small) if small else []
    return [(cx / scale, cy / scale, sizes[i - 1] * px_m2) for i, (cy, cx) in zip(small, cents)]

if __name__ == '__main__':
    hs = holes(d['roads'])
    print('junction holes:', len(hs))
    for x, y, s in hs[:40]: print(f'  ({x:.0f},{y:.0f}) {s:.0f} m2')
