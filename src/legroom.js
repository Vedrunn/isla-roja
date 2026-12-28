// Calvin's legs beside another man's, not through them, while the two of them are in each other's arms (the silent kills). The clips were made with one man; on the
// street the others are taller, broader, in wider trousers. Each of his shins is pushed off the other's legs and body, level, by what is missing, and the leg follows.
import * as THREE from 'three';
import { reachFoot, reachHand } from './humans.js';

const HIS = [['Hips', 'LeftShin', 0.1], ['Hips', 'RightShin', 0.1], ['LeftShin', 'LeftFoot', 0.08], ['RightShin', 'RightFoot', 0.08], ['LeftFoot', 'LeftToeBase', 0.06], ['RightFoot', 'RightToeBase', 0.06],
  ['Hips', 'Chest', 0.16], ['Chest', 'Head', 0.1], ['Chest', 'LeftUpperArm', 0.08], ['Chest', 'RightUpperArm', 0.08], ['LeftUpperArm', 'LeftForearm', 0.06], ['RightUpperArm', 'RightForearm', 0.06], ['LeftForearm', 'LeftHand', 0.05], ['RightForearm', 'RightHand', 0.05]];   // (from joint to joint, and how thick, m)
const LEG = [['LeftThigh', 'LeftShin', 'LeftFoot', 'LeftToeBase'], ['RightThigh', 'RightShin', 'RightFoot', 'RightToeBase']], SHIN = 0.075, MOST = 0.2, RATE = 14;
const V = () => new THREE.Vector3(), _a = V(), _b = V(), _p = V(), _h = V(), _k = V(), _f = V(), _toe = V(), _pole = V(), _s = V(), _q = new THREE.Quaternion(), _w = new THREE.Quaternion(), _g = new THREE.Quaternion(), SEG = HIS.map(() => [V(), V()]);

/** How wide his head is, with his hat (m): the farthest its skin reaches from the middle of it, looked up once per model. */
const wide = new WeakMap(), high = new WeakMap(), HEAD = HIS.length; HIS.push(['Head', 'Head', 0.13]); SEG.push([V(), V()]);   // (the head itself: from its joint up to the crown, wherever it is turned)
export function headOf(h) {
  const m = h.mesh, g = m?.geometry; if (!g?.attributes.skinIndex) return 0.13; if (wide.has(g)) return wide.get(g);
  const i = m.skeleton.bones.indexOf(h.bones.Head), P = g.attributes.position, S = g.attributes.skinIndex, W = g.attributes.skinWeight, v = V(); let r = 0.13, top = 0.2;
  if (i >= 0) for (let n = 0; n < P.count; n += 3) for (let k = 0; k < 4; k++) if (S.getComponent(n, k) === i && W.getComponent(n, k) > 0.6) { v.fromBufferAttribute(P, n).applyMatrix4(m.bindMatrix).applyMatrix4(m.skeleton.boneInverses[i]); r = Math.max(r, Math.hypot(v.x, v.z)); top = Math.max(top, v.y); }
  r = Math.min(0.3, r); wide.set(g, r); high.set(g, Math.min(0.36, top)); return r;
}
/** Adds to `out` what moves the point `p` (thickness r) clear of him. */
let brim = 0.13;
const FORE = HIS.findIndex(([a]) => a === 'LeftForearm');
function clear(p, r, out) {
  HIS.forEach(([, , t0], i) => { const t = i === HEAD ? brim : t0;
    const [a, b] = SEG[i], u = Math.min(1, Math.max(0, _b.subVectors(b, a).dot(_a.subVectors(p, a)) / (_b.lengthSq() || 1)));
    _a.copy(a).addScaledVector(_b, u); const dx = p.x + out.x - _a.x, dy = p.y - _a.y, dz = p.z + out.z - _a.z, need = (r + t) ** 2 - dy * dy; if (need <= 0) return;
    const l = Math.hypot(dx, dz), m = Math.sqrt(need) - l; if (m <= 0) return; out.x += (l > 1e-3 ? dx / l : 1) * m; out.z += (l > 1e-3 ? dz / l : 0) * m;
  });
}
/** How deep the point `p` (thickness r) is in him, wherever that is (m). */
function deep(p, r) { let d = 0; for (let i = 0; i < HIS.length; i++) { const [a, b] = SEG[i]; _b.subVectors(b, a); const u = Math.min(1, Math.max(0, _b.dot(_a.subVectors(p, a)) / (_b.lengthSq() || 1))); d = Math.max(d, r + (i === HEAD ? brim : HIS[i][2]) - _a.copy(a).addScaledVector(_b, u).distanceTo(p)); } return d; }
/** Adds to `out` what brings `p` (thickness r) out to his skin, the shortest way. */
function outOf(p, r, out) {
  for (let i = 0; i < HIS.length; i++) { const [a, b] = SEG[i]; _b.subVectors(b, a); const u = Math.min(1, Math.max(0, _b.dot(_a.subVectors(p, a).add(out)) / (_b.lengthSq() || 1))); _a.copy(p).add(out).sub(_b.multiplyScalar(u).add(a)); const l = _a.length(), m = r + (i === HEAD ? brim : HIS[i][2]) - l; if (m > 0) { if (l < 1e-3) _a.set(0, 1, 0); else _a.divideScalar(l); out.addScaledVector(_a, m); } }
}
const ARM = [['LeftUpperArm', 'LeftForearm', 'LeftHand'], ['RightUpperArm', 'RightForearm', 'RightHand']], SWING = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.25, -1.25, 1.6, -1.6], _S = V(), _E = V(), _W = V(), _n = V(), _r = V(), _hq = [new THREE.Quaternion(), new THREE.Quaternion()], _hp = [V(), V()];
export class LegRoom {
  constructor() { this.t = 0; this.hips = V(); this.knee = [V(), V()]; this.foot = [V(), V()]; this.swing = [0, 0]; this.hand = [V(), V()]; this.lift = [0, 0]; }
  /** `body` (m): how far his whole body may give way too. */
  apart(human, other, t, body = 0) {
    const B = human.bones, O = other.bones, e = 1 - Math.exp(-(body ? 3 : 1) * RATE * Math.max(0, t - this.t)), most = body ? 0.32 : MOST, slow = 1 - Math.exp(-RATE * Math.max(0, t - this.t)); this.t = t;
    brim = headOf(other); other.group.updateMatrixWorld(true); human.group.updateMatrixWorld(true);
    HIS.forEach(([a, b], i) => { SEG[i][0].setFromMatrixPosition(O[a].matrixWorld); SEG[i][1].setFromMatrixPosition(O[b].matrixWorld); });
    { const [a, b] = SEG[HEAD], top = high.get(other.mesh?.geometry) ?? 0.24; b.set(0, Math.max(0.04, top - 0.1), 0).applyMatrix4(O.Head.matrixWorld); a.lerp(b, 0.25); }
    for (const i of [FORE, FORE + 1]) { const [a, b] = SEG[i]; b.addScaledVector(_a.subVectors(b, a), 0.4); }      // (to the ends of his fingers)
    if (body) for (const n of [0, 1]) { const H = B[ARM[n][2]]; _hp[n].setFromMatrixPosition(H.matrixWorld); H.getWorldQuaternion(_hq[n]); }
    if (body) { // (level, and his feet with him)
      const move = V(); clear(_p.setFromMatrixPosition(B.Hips.matrixWorld), 0.16, move); clear(_p.setFromMatrixPosition(B.Chest.matrixWorld), 0.13, move);
      for (const [u, l] of LEG) clear(_p.setFromMatrixPosition(B[u].matrixWorld).lerp(_k.setFromMatrixPosition(B[l].matrixWorld), 0.5), 0.09, move);
      this.hips.lerp(move.clampLength(0, body), e); human.group.position.add(this.hips); human.group.updateMatrixWorld(true);
    }
    if (body) this.arms(human, slow, e);
    for (const n of [0, 1]) {
      const [u, l, f, toe] = LEG[n]; _k.setFromMatrixPosition(B[l].matrixWorld); _f.setFromMatrixPosition(B[f].matrixWorld); _toe.setFromMatrixPosition(B[toe].matrixWorld);
      const foot = V(), knee = V(); clear(_f, SHIN, foot); clear(_toe, 0.05, foot); clear(_p.lerpVectors(_k, _f, 0.6), SHIN, foot); clear(_k, SHIN + 0.01, knee); clear(_p.lerpVectors(_k, _f, 0.3), SHIN, knee); clear(_p.setFromMatrixPosition(B[u].matrixWorld).lerp(_k, 0.7), SHIN + 0.015, knee);
      this.foot[n].lerp(foot.clampLength(0, most), e); this.knee[n].lerp(knee.clampLength(0, most), e); if (this.foot[n].lengthSq() + this.knee[n].lengthSq() < 1e-6) continue;
      B[f].getWorldQuaternion(_w); _h.setFromMatrixPosition(B[u].matrixWorld); _f.add(this.foot[n]); _k.add(this.knee[n]);
      _pole.copy(_k).sub(_h).addScaledVector(_p.copy(_f).sub(_h), -0.5); if (_pole.lengthSq() < 4e-4) _pole.set(0, 0, 0.3).applyQuaternion(human.group.quaternion); _pole.applyQuaternion(human.group.getWorldQuaternion(_g).invert());
      reachFoot(human, n ? -1 : 1, _f, _pole, 1);
      B[f].parent.updateWorldMatrix(true, false); B[f].parent.matrixWorld.decompose(_p, _q, _s); B[f].quaternion.copy(_q.invert().multiply(_w)); B[f].updateMatrixWorld(true);
    }
  }
  /** His hands stay where they had hold of the man, and his elbows go round him: swung about the line from the shoulder to the hand to where there is most room. */
  arms(human, e, quick) {
    const B = human.bones;
    for (const n of [0, 1]) {
      const [u, l, w] = ARM[n]; _S.setFromMatrixPosition(B[u].matrixWorld); _E.setFromMatrixPosition(B[l].matrixWorld); _W.copy(_hp[n]); _W.y += this.lift[n]; { const m = V(); outOf(_W, 0.045, m); outOf(_p.lerpVectors(_W, _E, 0.25), 0.05, m); this.hand[n].lerp(m.clampLength(0, 0.14), quick); _W.add(this.hand[n]); }      // (on his skin, not in it)
      const long = B[l].position.length() * human.group.scale.x, fore = B[w].position.length() * human.group.scale.x; _n.subVectors(_W, _S); const d = _n.length(), D = Math.min(d, (long + fore) * 0.985); _n.divideScalar(d || 1);
      const x = (long * long - fore * fore + D * D) / (2 * D || 1), h = Math.sqrt(Math.max(0, long * long - x * x)); _r.subVectors(_E, _S); _r.addScaledVector(_n, -_r.dot(_n)); if (_r.lengthSq() < 1e-5) _r.set(0, -1, 0).addScaledVector(_n, _n.y); _r.normalize();
      let best = 0, least = Infinity;
      if (h > 0.02) for (const a of SWING) {
        _k.copy(_r).applyAxisAngle(_n, a); _k.multiplyScalar(h).addScaledVector(_S, 1).addScaledVector(_n, x); let c = 0;
        for (const v of [0.45, 0.8]) c += deep(_p.lerpVectors(_S, _k, v), 0.055); for (const v of [0, 0.25, 0.5, 0.7]) c += deep(_p.lerpVectors(_k, _W, v), 0.05);
        c += Math.abs(a - this.swing[n]) * 0.004 + Math.abs(a) * 0.012; if (c < least) { least = c; best = a; }
      }
      this.swing[n] += (best - this.swing[n]) * e; if (Math.abs(this.swing[n]) < 0.01 && this.hips.lengthSq() + this.hand[n].lengthSq() + Math.abs(this.lift[n]) < 1e-6) continue;
      _pole.copy(_r).applyAxisAngle(_n, this.swing[n]).applyQuaternion(human.group.getWorldQuaternion(_g).invert()); reachHand(human, n ? -1 : 1, _W, _pole, 1);
      B[w].parent.updateWorldMatrix(true, false); B[w].parent.matrixWorld.decompose(_p, _q, _s); B[w].quaternion.copy(_q.invert().multiply(_hq[n])); B[w].updateMatrixWorld(true);
    }
  }
}
