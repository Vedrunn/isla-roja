"""Recorded human motion (BVH files): where every joint of the man was in every frame, turned so that he goes along +z, in metres."""
import math
import numpy as np

UNIT = .0254 / .45          # the CMU recordings' unit of length, in metres


def rots(axis, a):
    c, s = np.cos(a), np.sin(a); o, l = np.zeros_like(c), np.ones_like(c)
    m = {'X': ((l, o, o), (o, c, -s), (o, s, c)), 'Y': ((c, o, s), (o, l, o), (-s, o, c)), 'Z': ((c, -s, o), (s, c, o), (o, o, l))}[axis]
    return np.moveaxis(np.array(m), 2, 0)


class Take:
    """P[joint]: positions (n, 3); R[joint]: turns (n, 3, 3); fps; both feet's events come from strikes()."""
    def __init__(self, path):
        head, tail = open(path).read().split('MOTION'); self.names, self.par, self.off, self.ch = [], [], [], []; stack = []; cur = None; self.end = {}
        for l in head.splitlines():
            w = l.split()
            if not w: continue
            if w[0] in ('ROOT', 'JOINT'): self.names.append(w[1]); self.par.append(stack[-1] if stack else -1); cur = len(self.names) - 1; self.off.append(None); self.ch.append([])
            elif w[0] == 'End': cur = -2 - stack[-1]
            elif w[0] == '{': stack.append(cur)
            elif w[0] == '}': stack.pop()
            elif w[0] == 'OFFSET':
                v = np.array(list(map(float, w[1:]))) * UNIT
                if cur <= -2: self.end[self.names[-2 - cur]] = v
                else: self.off[cur] = v
            elif w[0] == 'CHANNELS': self.ch[cur] = w[2:]
        t = tail.split(); n = int(t[1]); self.fps = round(1 / float(t[4])); M = np.array(list(map(float, t[5:]))).reshape(n, -1)
        M = M[3:]; n -= 3                                    # (the first frame is the T pose, and the change from it can take two more)
        self.n = n; k = 0; R, P = [], []
        for i in range(len(self.names)):
            r = np.tile(np.eye(3), (n, 1, 1)); pos = np.tile(self.off[i], (n, 1))
            for c in self.ch[i]:
                if c.endswith('position'): pos[:, 'XYZ'.index(c[0])] = M[:, k] * UNIT
                else: r = r @ rots(c[0], np.radians(M[:, k]))
                k += 1
            p = self.par[i]
            if p < 0: R.append(r); P.append(pos)
            else: R.append(R[p] @ r); P.append(P[p] + np.einsum('nij,j->ni', R[p], self.off[i]))
        h = P[0]; a, b = n // 6, n - n // 6; d = h[b - 1] - h[a]; yaw = math.atan2(d[0], d[2]); Q = rots('Y', np.array([-yaw]))[0]
        self.R = {m: Q @ R[i] for i, m in enumerate(self.names)}; self.P = {m: P[i] @ Q.T for i, m in enumerate(self.names)}
        for m, v in self.end.items(): self.P[m + '_end'] = self.P[m] + np.einsum('nij,j->ni', self.R[m], v)
        self.straight = float(np.ptp((self.P['Hips'] - np.outer(np.linspace(0, 1, n), self.P['Hips'][-1] - self.P['Hips'][0]))[:, 0]))

    def strikes(self, side):
        """Frames (fractions) at which a foot of this side has come farthest ahead of the hips: just before it lands."""
        z = self.P[side + 'Foot'][:, 2] - self.P['Hips'][:, 2]; z = smooth(z, self.fps * .03); out = []
        for i in range(2, self.n - 2):
            if z[i] >= z[i - 1] and z[i] > z[i + 1] and z[i] > .5 * z.max():
                d = z[i - 1] - 2 * z[i] + z[i + 1]; out.append(i + .5 * (z[i - 1] - z[i + 1]) / d)
        return out


def smooth(x, s):
    k = int(4 * s) + 1; g = np.exp(-.5 * (np.arange(-k, k + 1) / s) ** 2); g /= g.sum(); x = np.asarray(x, float); one = x.ndim == 1; x = x[:, None] if one else x
    p = np.concatenate([2 * x[0] - x[k:0:-1], x, 2 * x[-1] - x[-2:-k - 2:-1]]); y = np.stack([np.convolve(p[:, j], g, 'valid') for j in range(x.shape[1])], 1); return y[:, 0] if one else y
