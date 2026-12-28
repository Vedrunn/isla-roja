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
export function applyPose(human, p, dt = 1 / 30) {
  const list = human.list, hips = list[B.Hips];
  human.group.updateMatrixWorld(true);
  human.group.getWorldQuaternion(_g);
  const body = Math.abs(p.drop) > 1e-4 || Math.abs(p.back) > 1e-4 || Math.abs(p.side) > 1e-4 || Math.abs(p.bend) > 1e-4 || Math.abs(p.twist) > 1e-4;
  const handed = p.hands.L.w > 0.02 || p.hands.R.w > 0.02;
  if (body || handed) for (const [i, [, e]] of FEET.entries()) { feet[i].at.setFromMatrixPosition(list[e].matrixWorld); list[e].getWorldQuaternion(feet[i].q); }
  if (body) {
    // the hips: down and back, in his own frame
    _v.set(p.side, -p.drop, -p.back).applyQuaternion(_g);
    hips.parent.getWorldQuaternion(_p).invert(); hips.parent.getWorldScale(_w);
    hips.position.add(_v.applyQuaternion(_p).divide(_w));
    hips.quaternion.multiply(_q.setFromAxisAngle(X, p.bend * 0.36));
    list[B.Spine].quaternion.multiply(_q.setFromAxisAngle(X, p.bend * 0.38)).multiply(_q.setFromAxisAngle(Y, p.twist * 0.45));
    list[B.Chest].quaternion.multiply(_q.setFromAxisAngle(X, p.bend * 0.26)).multiply(_q.setFromAxisAngle(Y, p.twist * 0.55));
    hips.updateMatrixWorld(true);
    plant(list);
  }
  if (handed || p.more > 0.002 || p.shift?.lengthSq() > 1e-5) stretch(human, p, dt);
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
    wrist.setFromMatrixPosition(knee.matrixWorld).addScaledVector(Y, 0.15).addScaledVector(_f, -0.03);
    lay(human, side, wrist, _d.copy(_f).addScaledVector(Y, -0.55), _e.set(0, -1, 0), w, [1.6, 0.25, -0.4]);   // (the elbow out, over the thigh and not through it)
  }
  // ---- the hands
  for (const [key, side] of [['L', 1], ['R', -1]]) {
    const h = p.hands[key];
    if (h.w < 0.001) continue;
    wristOf(h, wrist);
    clear(human, side, wrist);
    lay(human, side, wrist, h.dir, h.palm, h.w);
  }
}

/** How far (m) the forearm is into a thigh or his trunk. */
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _e3 = new THREE.Vector3(), _e4 = new THREE.Vector3(), _e5 = new THREE.Vector3();
function buried(list, side) {
  at(list, side > 0 ? B.LeftForearm : B.RightForearm, _e1); at(list, side > 0 ? B.LeftHand : B.RightHand, _e2);
  let deep = 0;
  for (const [a, b, r] of [[B.Hips, B.Chest, 0.15], [B.LeftThigh, B.LeftShin, 0.1], [B.RightThigh, B.RightShin, 0.1]]) {
    at(list, a, _e3); at(list, b, _e4).sub(_e3);
    for (const t of [0.15, 0.4, 0.65, 0.9]) {
      _e5.lerpVectors(_e1, _e2, t).sub(_e3);
      const u = clamp(_e5.dot(_e4) / (_e4.lengthSq() || 1), 0, 1);
      deep = Math.max(deep, r - _e5.addScaledVector(_e4, -u).length());
    }
  }
  return deep;
}

/** The feet stay where they were, the knees give. */
function plant(list) {
  for (const [i, [side, e]] of FEET.entries()) {
    const foot = list[e];
    legTo(list, side, feet[i].at);
    foot.parent.getWorldQuaternion(_p); foot.quaternion.copy(_p.invert().multiply(feet[i].q)); foot.updateMatrixWorld(true);
  }
}
const wristOf = (h, out) => out.copy(h.pos).addScaledVector(_v.copy(h.dir).normalize(), -PALM).addScaledVector(_c.copy(h.palm).normalize(), -0.018);
const at = (list, i, out) => out.setFromMatrixPosition(list[i].matrixWorld);

/** How far (world) a shoulder is short of what its hand is to be on. */
const _from = new THREE.Vector3();
const _s = new THREE.Vector3(), _t = new THREE.Vector3(), _need = new THREE.Vector3(), _u = new THREE.Vector3(), _l = new THREE.Vector3();
function shortfall(human, p, out) {
  const list = human.list;
  out.set(0, 0, 0);
  for (const [key, side] of [['L', 1], ['R', -1]]) {
    const h = p.hands[key]; if (h.w < 0.02) continue;
    const [U, F, E] = side > 0 ? [B.LeftUpperArm, B.LeftForearm, B.LeftHand] : [B.RightUpperArm, B.RightForearm, B.RightHand];
    at(list, U, _s); at(list, F, _t); const upper = _s.distanceTo(_t); at(list, E, _u); const arm = (upper + _t.distanceTo(_u)) * 0.975;   // (never quite locked straight)
    wristOf(h, _t).sub(_s);
    const d = _t.length(); if (d <= arm) continue;
    _t.multiplyScalar(((d - arm) / d) * Math.min(1, h.w));
    for (const a of ['x', 'y', 'z']) if (Math.abs(_t[a]) > Math.abs(out[a])) out[a] = _t[a];
  }
  return out;
}

/** An arm is only so long: what is further off he bends over to, and then takes his hips down and across to, his feet where they are. A
 *  body is heavy: it goes there, and comes back, no quicker than it could. */
function stretch(human, p, dt) {
  const list = human.list, hips = list[B.Hips];
  human.group.updateMatrixWorld(true);
  human.group.getWorldQuaternion(_g);
  _l.set(0, 0, 1).applyQuaternion(_g);
  shortfall(human, p, _need);
  const want = clamp((Math.max(0, _need.dot(_l)) + Math.max(0, -_need.y) * 0.8) * 2.6, 0, Math.max(0, 1.35 - p.bend)), k = 1 - Math.exp(-11 * dt);
  p.more = (p.more || 0) + clamp((want - (p.more || 0)) * k, -2.4 * dt, 2.4 * dt);
  list[B.Spine].quaternion.multiply(_q.setFromAxisAngle(X, p.more * 0.45));
  list[B.Chest].quaternion.multiply(_q.setFromAxisAngle(X, p.more * 0.35));
  hips.quaternion.multiply(_q.setFromAxisAngle(X, p.more * 0.2));
  hips.updateMatrixWorld(true);
  shortfall(human, p, _need);   // (what bending does not make up, the hips do; when nothing is short they come back)
  p.shift ||= new THREE.Vector3();
  const flat = Math.hypot(_need.x, _need.z), most = p.hipsMax ?? 0.3;
  if (flat > most) { _need.x *= most / flat; _need.z *= most / flat; }
  _need.y = clamp(_need.y, Math.min(0, p.drop - 0.54), 0.02);   // (he does not sit down on his heels for it)
  _need.sub(p.shift).multiplyScalar(k);
  const step = _need.length(), fastest = 0.9 * dt;
  if (step > fastest) _need.multiplyScalar(fastest / step);
  p.shift.add(_need);
  hips.parent.getWorldQuaternion(_p).invert(); hips.parent.getWorldScale(_w);
  hips.position.add(_v.copy(p.shift).applyQuaternion(_p).divide(_w));
  hips.updateMatrixWorld(true);
  plant(list);
}

/** A wrist does not go into his own chest or thigh: it is held off them. (A hand on something low comes to it over his knee.) */
function clear(human, side, w) {
  const list = human.list;
  human.group.getWorldQuaternion(_g);
  // (off his trunk it goes out to its own side and to the front; off a thigh, up and over it: always the same way, so never a jump)
  for (const [a, b, r, ox, oy, oz] of [[B.Hips, B.Chest, 0.185, 0.55, 0, 0.85], [B.Chest, B.Neck, 0.175, 0.55, 0, 0.85], [B.LeftThigh, B.LeftShin, 0.13, 0, 1, 0.15], [B.RightThigh, B.RightShin, 0.13, 0, 1, 0.15]]) {
    at(list, a, _s); at(list, b, _t).sub(_s);
    const u = clamp(_u.copy(w).sub(_s).dot(_t) / (_t.lengthSq() || 1), 0, 1);
    _u.copy(w).sub(_s.addScaledVector(_t, u));
    if (oy) {   // a thigh: right up to lie over it (from well below it he reaches under, and is left to)
      const q = Math.hypot(_u.x, _u.z), h = _u.y; if (q >= r) continue;
      const top = Math.sqrt(r * r - q * q); if (h >= top) continue;
      w.y += (top - h) * clamp((h + 0.12) / 0.07, 0, 1);
      continue;
    }
    const d = _u.length(); if (d >= r) continue;
    _u.set(side * ox, oy, oz).applyQuaternion(_g);
    w.addScaledVector(_u, (r - d) * 0.95);
  }
}

/** A wrist at `at` (world), the fingers along `dir`, the palm towards `palm`, by `w`. */
function lay(human, side, at, dir, palm, w, elbow) {
  // the elbow: down, out and a little back; further out as the hand comes in close to him or across, clear of his ribs
  human.group.updateMatrixWorld(true);
  _s.copy(at); human.group.worldToLocal(_s);
  const across = clamp((0.3 - _s.x * side) / 0.35, 0, 1);
  if (elbow) pole.set(side * elbow[0], elbow[1], elbow[2]);
  else {
    // down on his haunches his thighs are where an elbow would hang: it goes out past them
    const low = clamp((0.8 - (_t.setFromMatrixPosition(human.list[B.Hips].matrixWorld).y - human.group.getWorldPosition(_u).y)) / 0.25, 0, 1);
    pole.set(side * (0.8 + 1.1 * across + 1.2 * low), -1 + 0.45 * across + 0.75 * low, -0.45);
  }
  if (w < 0.999) {
    _from.setFromMatrixPosition(human.list[side > 0 ? B.LeftHand : B.RightHand].matrixWorld).lerp(at, w);
    reachHand(human, side, _from, pole, Math.min(1, w * 3));
  } else {
    // where the forearm would go through a knee or his side, the elbow swings out and up past it (as far as it takes, no further)
    const list = human.list, U = side > 0 ? B.LeftUpperArm : B.RightUpperArm, F = side > 0 ? B.LeftForearm : B.RightForearm;
    const q0 = list[U].quaternion.clone(), q1 = list[F].quaternion.clone();
    reachHand(human, side, at, pole, 1);
    const deep = buried(list, side);
    if (deep > 0) {
      list[U].quaternion.copy(q0); list[F].quaternion.copy(q1);
      pole.lerp(_u.set(side * 1.7, 0.6, -0.3), clamp(deep / 0.06, 0, 1));
      reachHand(human, side, at, pole, 1);
    }
  }
  const bone = human.list[side > 0 ? B.LeftHand : B.RightHand];
  bone.parent.updateWorldMatrix(true, false);
  handTurn(side, dir, palm, _q);   // (from his rest frame to the world)
  bone.parent.getWorldQuaternion(_p).invert();
  bone.quaternion.slerp(_p.multiply(_q), w);
  bone.updateMatrixWorld(true);
}

export { X, Y, Z };
