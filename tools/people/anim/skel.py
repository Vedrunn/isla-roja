"""Calvin's skeleton (src/herobones.js) and the 21-bone people's (src/rig.js), in the game's own terms: y up, he faces +z, his left is +x,
every bone's rest turn is the identity. Forward kinematics, and the rules that make the 116 other bones of Calvin follow the 21 (as src/herorig.js)."""
import json, math, os, re
from mathutils import Vector, Quaternion, Matrix

REPO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".."))
D = math.pi / 180


def E(x=0.0, y=0.0, z=0.0):
    """three.js Euler 'YXZ', in degrees: turn about y, then x, then z."""
    return Quaternion((0, 1, 0), y * D) @ Quaternion((1, 0, 0), x * D) @ Quaternion((0, 0, 1), z * D)


def Er(x=0.0, y=0.0, z=0.0):
    return E(x / D, y / D, z / D)


def euler(q):
    """The YXZ Euler angles (radians: x, y, z) of a quaternion, as three.js takes them."""
    m = q.to_matrix()
    x = math.asin(max(-1, min(1, -m[1][2])))
    if abs(m[1][2]) < 0.9999999:
        return x, math.atan2(m[0][2], m[2][2]), math.atan2(m[1][0], m[1][1])
    return x, math.atan2(-m[2][0], m[0][0]), 0.0


class Skel:
    def __init__(self, name, bones, rules=(), hands=None, extra=None):
        self.name = name
        self.names = [b[0] for b in bones]
        self.idx = {n: i for i, n in enumerate(self.names)}
        self.parent = [b[1] for b in bones]
        self.off = [Vector(b[2:5]) for b in bones]
        self.rules, self.hands, self.extra = rules, hands, extra or {}
        self.rest = []
        for i, p in enumerate(self.parent):
            self.rest.append((self.rest[p] if p >= 0 else Vector((0, 0, 0))) + self.off[i])
        self.n = len(bones)
        r = lambda n: self.rest[self.idx[n]]
        self.L_up, self.L_fore = self.off[7].length, self.off[8].length
        self.L_thigh, self.L_shin = self.off[14].length, self.off[15].length
        a = r('LeftFoot')
        self.ankle_h = a.y                                   # the ankle above the sole
        self.foot_x = a.x
        self.ball_z = r('LeftToeBase').z - a.z               # the ball of the foot ahead of the ankle, the heel behind it
        self.heel_z = -0.075 if name == 'calvin' else -0.05
        self.palm = 0.085                                    # from the wrist to the middle of the palm

    def fk(self, local, hips, n=None):
        """World turns and joint positions from local quaternions (a dict name -> Quaternion) and the position of the hips."""
        n = n or self.n
        R, P = [None] * n, [None] * n
        for i in range(n):
            q = local.get(self.names[i])
            p = self.parent[i]
            if p < 0:
                R[i] = q.copy() if q else Quaternion(); P[i] = Vector(hips)
            else:
                R[i] = R[p] @ q if q else R[p]
                P[i] = P[p] + R[p] @ self.off[i]
        return R, P

    def follow(self, local, fingers):
        """The bones the game works out for itself: shares of a driving bone's turn or twist, and the fingers (angles, per hand 5 x 3)."""
        for r in self.rules:
            s = local.get(self.names[r['src']]) or Quaternion()
            if r['kind'] == 'share':
                q = Quaternion().slerp(s, r['k'])
            else:
                a = Vector(r['axis']); d = Vector((s.x, s.y, s.z)).dot(a)
                q = Quaternion((s.w, a.x * d, a.y * d, a.z * d))
                if q.magnitude < 1e-6: q = Quaternion()
                q.normalize()
                if q.w < 0: q.negate()
                q = Quaternion().slerp(q, r['k'])
            local[self.names[r['bone']]] = q
        for h in 'LR':
            for f, fin in enumerate(self.hands[h]):
                for j in range(3):
                    local[self.names[fin['bones'][j]]] = Quaternion(Vector(fin['axis']), fingers[h][f * 3 + j])
            # as they shut, the fingers go over into the clenched fist (as herorig.js does)
            o = min(1, max(0, (fingers[h][6] - .95) / .45))
            if o > 0:
                for n, (x, y, z, w) in enumerate(FIST):
                    b = self.names[self.hands[h][n // 3]['bones'][n % 3]]; m = 1 if h == 'L' else -1
                    local[b] = local[b].slerp(Quaternion((w, x, y * m, z * m)), o)
        return local


def _js(path, start):
    s = open(os.path.join(REPO, "src", path), encoding="utf8").read()
    return s[s.index(start):]


def _fist():
    s = _js("fistjoints.js", "const JOINTS = ")[15:]
    return json.loads(re.sub(r",\s*\]$", "]", s[:s.index("];") + 1]))


FIST = _fist()      # the clenched left hand, thumb to little finger, three joints each (x y z w)


def calvin():
    s = _js("herobones.js", "= {")[2:].rstrip().rstrip(";")
    r = json.loads(s)
    return Skel('calvin', r['bones'], r['rules'], r['hands'], {k: r[k] for k in ('lids', 'grip')})


def people():
    s = _js("rig.js", "export const RIG = [")
    s = s[s.index("["):s.index("];") + 1].replace("'", '"')
    return Skel('people', json.loads(re.sub(r",\s*\]$", "]", s)))
