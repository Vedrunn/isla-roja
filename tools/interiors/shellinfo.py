"""The empty shell of a car, asked by rays: how wide it is inside, where the roof, the windscreen's foot and the rear window are."""
import os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))


class Shell:
    def __init__(self, model):
        d = np.load(os.path.join(HERE, 'work', model + '.npz'))
        self.solid, self.normal, self.group, self.glass = d['solid'], d['normal'], d['group'], d['glass']
        self.tree = self._tree(self.solid)
        self.window = self._tree(self.glass)
        self.all = self._tree(np.concatenate([self.solid, self.glass]))
        g = self.glass.reshape(-1, 3)
        self.glow = g

    @staticmethod
    def _tree(T):
        V = [Vector(p) for p in T.reshape(-1, 3)]
        return BVHTree.FromPolygons(V, [(i, i + 1, i + 2) for i in range(0, len(V), 3)], epsilon=0.0)

    def ray(self, o, d, far=3, tree=None):
        h = (tree or self.tree).ray_cast(Vector(o), Vector(d).normalized(), far)
        return h

    def side(self, y, z, s=1, x0=0.0, glass=True):
        """|x| of the wall seen from inside at this height and place, None if there is none."""
        h = self.ray((x0 * s, y, z), (s, 0, 0), 1.5, self.all if glass else self.tree)
        return abs(h[0].x) if h[0] else None

    def roof(self, x, z, y0=1.2):
        h = self.ray((x, y0, z), (0, 1, 0), 1)
        return h[0].y if h[0] else None

    def foot(self, x, front=True, lo=0.3):
        """The lowest point of the windscreen (or the rear window) at x: (y, z)."""
        T = self.glass
        zc = T[:, :, 2].mean(1)
        T = T[(zc > lo) if front else (zc < -lo)]
        best = None
        for t in T:
            for a, b in ((0, 1), (1, 2), (2, 0)):
                p, q = t[a], t[b]
                if (p[0] - x) * (q[0] - x) <= 0 and abs(p[0] - q[0]) > 1e-6:
                    k = (x - p[0]) / (q[0] - p[0])
                    r = p + (q - p) * k
                    if best is None or r[1] < best[0]:
                        best = (r[1], r[2])
        return best
