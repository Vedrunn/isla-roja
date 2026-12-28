// Puts Calvin's body into what bankacts.js asks of it, on top of the pose the walk and idle clips have given him (humans.js update):
// the hips down and back with the feet staying where they are (two-bone IK on the legs), the spine bent and turned over the thing, the
// eyes on it, and each hand laid on a point with the palm and fingers turned the way the grip needs. Everything is weighted, so nothing
// snaps in or out.
import * as THREE from 'three';
import { reachHand } from './humans.js';
import { legTo } from './footlock.js';
import { B } from './rig.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const PALM = 0.075;   // m from the wrist to the middle of the palm, along the fingers
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const FEET = [[1, B.LeftFoot], [-1, B.RightFoot]];
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _w = new THREE.Vector3();
const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _g = new THREE.Quaternion(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4();
const feet = [{ at: new THREE.Vector3(), q: new THREE.Quaternion() }, { at: new THREE.Vector3(), q: new THREE.Quaternion() }];
const wrist = new THREE.Vector3(), pole = new THREE.Vector3();
const _d = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3();

/** A pose asked of him: all zero and no hands is the clip as it is. */
export function newPose() {
  const hand = () => ({ w: 0, pos: new THREE.Vector3(), dir: new THREE.Vector3(0, -1, 0), palm: new THREE.Vector3(), grip: 0, shape: 'hook' });
  return { drop: 0, back: 0, side: 0, bend: 0, twist: 0, rest: 0, look: new THREE.Vector3(), lookW: 0, hands: { L: hand(), R: hand() } };
}

/** The world turn that lays a hand's fingers along `dir` with the palm towards `palm`. `side` 1 left, -1 right. */
function handTurn(side, dir, palm, out) {
  // at rest (in his own frame): fingers down, palm towards the thigh
  _a.set(0, -1, 0); _b.set(-side, 0, 0); _c.crossVectors(_a, _b); _m.makeBasis(_a, _b, _c);
  _a.copy(dir).normalize(); _b.copy(palm).addScaledVector(_a, -palm.dot(_a));
  if (_b.lengthSq() < 1e-6) _b.set(-side, 0, 0).addScaledVector(_a, side * _a.x);
  _b.normalize(); _c.crossVectors(_a, _b); _n.makeBasis(_a, _b, _c);
  return out.setFromRotationMatrix(_n.multiply(_m.transpose()));
}

/** The middle of a palm (world) as he stands now. */
export function palmAt(human, side, out) {
  const h = human.list[side > 0 ? B.LeftHand : B.RightHand];
  h.updateWorldMatrix(true, false);
  return out.set(0, -PALM, 0).applyMatrix4(h.matrixWorld);
}

/** Lay `p` over what the clips have posed this frame. */
export function applyPose(human, p) {
  const list = human.list, hips = list[B.Hips];
  human.group.updateMatrixWorld(true);
  human.group.getWorldQuaternion(_g);
  const body = Math.abs(p.drop) > 1e-4 || Math.abs(p.back) > 1e-4 || Math.abs(p.side) > 1e-4 || Math.abs(p.bend) > 1e-4 || Math.abs(p.twist) > 1e-4;
  if (body) {
    for (const [i, [, e]] of FEET.entries()) { feet[i].at.setFromMatrixPosition(list[e].matrixWorld); list[e].getWorldQuaternion(feet[i].q); }
    // the hips: down and back, in his own frame
    _v.set(p.side, -p.drop, -p.back).applyQuaternion(_g);
    hips.parent.getWorldQuaternion(_p).invert(); hips.parent.getWorldScale(_w);
    hips.position.add(_v.applyQuaternion(_p).divide(_w));
    hips.quaternion.multiply(_q.setFromAxisAngle(X, p.bend * 0.36));
    list[B.Spine].quaternion.multiply(_q.setFromAxisAngle(X, p.bend * 0.38)).multiply(_q.setFromAxisAngle(Y, p.twist * 0.45));
    list[B.Chest].quaternion.multiply(_q.setFromAxisAngle(X, p.bend * 0.26)).multiply(_q.setFromAxisAngle(Y, p.twist * 0.55));
    hips.updateMatrixWorld(true);
    // the feet stay where they were, the knees give
    for (const [i, [side, e]] of FEET.entries()) {
      const foot = list[e];
      legTo(list, side, feet[i].at);
      foot.parent.getWorldQuaternion(_p); foot.quaternion.copy(_p.invert().multiply(feet[i].q)); foot.updateMatrixWorld(true);
    }
  }
  // ---- the head on the thing
  if (p.lookW > 0.001) {
    const neck = list[B.Neck], head = list[B.Head];
    neck.parent.updateWorldMatrix(true, false);
    head.updateWorldMatrix(true, false);
    _v.copy(p.look).sub(_a.setFromMatrixPosition(head.matrixWorld)).applyQuaternion(neck.parent.getWorldQuaternion(_p).invert());
    const yaw = clamp(Math.atan2(_v.x, _v.z), -1.1, 1.1), pitch = clamp(Math.atan2(-_v.y, Math.hypot(_v.x, _v.z)), -0.6, 0.8), w = p.lookW;
    neck.quaternion.slerp(_q.setFromAxisAngle(Y, yaw * 0.42).multiply(_p.setFromAxisAngle(X, pitch * 0.4)), w);
    head.quaternion.slerp(_q.setFromAxisAngle(Y, yaw * 0.55).multiply(_p.setFromAxisAngle(X, pitch * 0.55)), w);
    neck.updateMatrixWorld(true);
  }
  // ---- a hand with nothing to do, when he is down, lies on its knee (hanging, it would go through his thigh)
  if (p.rest > 0.01) for (const [key, side] of [['L', 1], ['R', -1]]) {
    const w = p.rest * (1 - p.hands[key].w); if (w < 0.01) continue;
    const knee = list[side > 0 ? B.LeftShin : B.RightShin]; knee.updateWorldMatrix(true, false);
    _f.set(0, 0, 1).applyQuaternion(_g);
    wrist.setFromMatrixPosition(knee.matrixWorld).addScaledVector(Y, 0.1).addScaledVector(_f, -0.05);
    lay(human, side, wrist, _d.copy(_f).addScaledVector(Y, -0.55), _e.set(0, -1, 0), w);
  }
  // ---- the hands
  for (const [key, side] of [['L', 1], ['R', -1]]) {
    const h = p.hands[key];
    if (h.w < 0.001) continue;
    wrist.copy(h.pos).addScaledVector(_v.copy(h.dir).normalize(), -PALM);
    _v.copy(h.palm).normalize(); wrist.addScaledVector(_v, -0.018);
    lay(human, side, wrist, h.dir, h.palm, h.w);
  }
}

/** A wrist at `at` (world), the fingers along `dir`, the palm towards `palm`, by `w`. */
function lay(human, side, at, dir, palm, w) {
  // the elbow: down, out and a little back; further out as the hand comes across him or up
  pole.set(side * 0.75, -1, -0.45);
  reachHand(human, side, at, pole, w);
  const bone = human.list[side > 0 ? B.LeftHand : B.RightHand];
  bone.parent.updateWorldMatrix(true, false);
  handTurn(side, dir, palm, _q);   // (from his rest frame to the world)
  bone.parent.getWorldQuaternion(_p).invert();
  bone.quaternion.slerp(_p.multiply(_q), w);
  bone.updateMatrixWorld(true);
}

export { X, Y, Z };
