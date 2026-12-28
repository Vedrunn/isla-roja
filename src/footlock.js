// A foot that is down stays where it is (Calvin, on his own feet). The walks are made so that their feet keep still on the ground at a steady speed; but when he
// sets off, stops, turns, or goes from one gait to another the poses are blended, and blended feet slide. Here each foot that is down is held on its spot in the
// world (the heel's while the toes are still up, then the ball's, round which the heel comes up) with two-bone IK, and what it was held back by is given back
// in the air, on the way to the next step. Standing, a foot that has ended up too far from where he wants it is picked up and put there: one at a time, so
// when he turns on the spot he steps round.
import * as THREE from 'three';
import { B } from './rig.js';
import { surface } from './fx.js';

const SIDES = [[1, B.LeftThigh, B.LeftShin, B.LeftFoot, B.LeftToeBase], [-1, B.RightThigh, B.RightShin, B.RightFoot, B.RightToeBase]];
export const HEEL = new THREE.Vector3(0, -0.09, -0.075); const UP = new THREE.Vector3(0, 1, 0);
export const TOES = [new THREE.Vector3(0, -0.027, 0.003), new THREE.Vector3(0, -0.02, 0.085)];   // the sole under the joint of the toes and at their tip (from that joint)
const BALL_Y = 0.028;                                // the joint of the toes above the ground when the foot is flat
const FAR = 0.3, ROUND = 0.8, REACH = 0.992, SHIFT = 0.2;         // as far (m, rad; of the length of the leg) as a foot can be left behind; beyond that he has to take it up
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const _b = new THREE.Vector3(), _h = new THREE.Vector3(), _a = new THREE.Vector3(), _s = new THREE.Vector3(), _k = new THREE.Vector3(), _f = new THREE.Vector3(), _hip = new THREE.Vector3(), _c = new THREE.Vector3(), _x = new THREE.Vector3(), _v = new THREE.Vector3();
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _g = new THREE.Quaternion(), _t = new THREE.Quaternion();

const _o = new THREE.Vector3(), _n = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _w = new THREE.Vector3(), _1 = new THREE.Quaternion(), _2 = new THREE.Quaternion(), _3 = new THREE.Quaternion(), _4 = new THREE.Quaternion();
/**
 * Bring the ankle of one leg (side 1: the left) to a point in the world by turning the bones from how they are by as little as it takes: the knee goes on
 * pointing where it pointed, the legs keep their twist, and for the point where the ankle is already nothing changes (so it can come and go without a jerk).
 * The foot turns along: give it its own direction back afterwards.
 */
export function legTo(list, side, target) { const [, u, l, e] = SIDES[side > 0 ? 0 : 1]; limbTo(list, u, l, e, target); }
/** The same for any limb of two bones: upper, lower and end, by their numbers (an arm: takedown.js). */
export function limbTo(list, u, l, e, target) {
  const U = list[u], L = list[l], E = list[e];
  U.updateWorldMatrix(true, true); _o.setFromMatrixPosition(U.matrixWorld); _n.setFromMatrixPosition(L.matrixWorld); _e.setFromMatrixPosition(E.matrixWorld);
  const l1 = _o.distanceTo(_n), l2 = _n.distanceTo(_e); _d.copy(target).sub(_o);
  const d = clamp(_d.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3), x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)); _d.normalize();
  _v.copy(_e).sub(_o).normalize(); _w.copy(_n).sub(_o); _w.addScaledVector(_v, -_w.dot(_v));                                  // where the knee points, square to the line from the hip to the ankle
  _w.addScaledVector(_c.set(0, 0, 1).applyQuaternion(U.getWorldQuaternion(_1)), 0.012);                                        // (a straight leg: forwards)
  _w.normalize().applyQuaternion(_1.setFromUnitVectors(_v, _d)); _w.addScaledVector(_d, -_w.dot(_d)).normalize();
  _v.copy(_o).addScaledVector(_d, x).addScaledVector(_w, y);                                                                    // the new knee
  U.getWorldQuaternion(_3); L.getWorldQuaternion(_4);
  _1.setFromUnitVectors(_w.copy(_n).sub(_o).normalize(), _d.copy(_v).sub(_o).normalize());
  _w.copy(_e).sub(_n).normalize().applyQuaternion(_1); _2.setFromUnitVectors(_w, _d.copy(target).sub(_v).normalize());
  _3.premultiply(_1); _4.premultiply(_1).premultiply(_2);
  L.quaternion.copy(_1.copy(_3).invert().multiply(_4)); U.quaternion.copy(U.parent.getWorldQuaternion(_1).invert().multiply(_3)); U.updateMatrixWorld(true);
}

export class FootLock {
  constructor() { this.feet = [0, 1].map(() => ({})); this.reset(); }
  reset() { for (const f of this.feet) Object.assign(f, { on: false, heel: false, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oy: 0, t: -1, len: 0.3, from: [0, 0, 0], off: false, up: 0, pitch: 0, deep: 0 }); this.rest = 0; this.sx = this.sz = 0; }

  /** After his pose of this frame is on the bones. w: 0..1, how much his feet are on the ground at all; m: calvinmove.js (which foot is down in the gait). */
  update(h, dt, w, m) {
    if (m.fresh) { m.fresh = false; this.reset(); }
    w *= 1 - clamp(h.w.fight * 1.5, 0, 1) * (1 - m.M * (1 - m.legs));              // (a blow has its own footwork; but walking as he strikes, his legs walk on, unless he kicks)
    if (m.rName) w *= 1 - clamp(m.rK, 0, 1);                                       // (so has a dodge, a stagger, a fall: calvinmove.js reaction)
    if (dt <= 0) return;
    if (w < 0.02) { this.reset(); return; }
    const g = h.group, list = h.list, ground = g.position.y + h.motion.lift + h.motion.pelvis, gait = m.gaited;
    // once he has stopped, his body comes to stand over his feet (a hand's breadth at most from where the game has him), and is given back as he walks on
    const hold = !gait || m.settle;
    if (hold) { let x = 0, z = 0, n = 0; for (const f of this.feet) if (f.on) { x += f.ox; z += f.oz; n++; } if (n) { const k = (1 - Math.exp(-6 * dt)) / n; this.sx += x * k; this.sz += z * k; } const r = Math.hypot(this.sx, this.sz); if (r > SHIFT) { this.sx *= SHIFT / r; this.sz *= SHIFT / r; } }
    else { const k = Math.exp(-2.5 * dt); this.sx *= k; this.sz *= k; }
    if (Math.hypot(this.sx, this.sz) > 0.001) list[B.Hips].position.add(_v.set(this.sx * w, 0, this.sz * w).applyQuaternion(list[B.Hips].parent.getWorldQuaternion(_g).invert()));
    g.updateMatrixWorld(true);
    this.rest = this.feet.some((f) => f.t >= 0) ? 0 : this.rest + dt;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], [side, u, l, e, toe] = SIDES[i], foot = list[e];
      _b.setFromMatrixPosition(list[toe].matrixWorld); _h.copy(HEEL).applyMatrix4(foot.matrixWorld); foot.getWorldQuaternion(_q); _a.setFromMatrixPosition(foot.matrixWorld);
      _f.set(0, 0, 1).applyQuaternion(_q); const yaw = Math.atan2(_f.x, _f.z), heel = _b.y - _h.y > BALL_Y + 0.02, P = heel ? _h : _b;
      const up = Math.min(_b.y - BALL_Y, _h.y) - ground, on = gait ? m.down[i] && up < 0.035 : up < 0.016 || heel;      // (going from a run to a walk, the one's foot is still down when the other's is up already)
      _hip.setFromMatrixPosition(list[u].matrixWorld); _k.setFromMatrixPosition(list[l].matrixWorld); const leg = Math.max((_hip.distanceTo(_k) + _k.distanceTo(_a)) * REACH, _hip.distanceTo(_a));
      if (!on || !gait || Math.hypot(f.ox, f.oz) < 0.03) f.off = false;             // (off: he has had to take it up before its time; it goes to where it should be, and down again)
      const down = on && !f.off;
      let lift = 0;
      if (f.t >= 0 && gait) f.t = -1;                                               // (he sets off: the walk takes over)
      if (f.t >= 0) { // a step on the spot: back to where the pose has it
        f.t += dt; const k = 1 - sm(f.t / f.len); f.ox = f.from[0] * k; f.oz = f.from[1] * k; f.oy = f.from[2] * k; lift = (0.022 + 0.09 * Math.hypot(f.from[0], f.from[1])) * Math.sin(Math.PI * clamp(f.t / f.len, 0, 1));
        f.on = false; if (f.t >= f.len) f.t = -1;
      } else if (down) {
        if (!f.on || f.heel !== heel) { if (!f.on) f.yaw = yaw + f.oy; if (!f.on && gait && h.motion.climb) this.tread(h, m, _b); f.on = true; f.heel = heel; f.x = P.x + f.ox; f.z = P.z + f.oz; }
        f.ox = f.x - P.x; f.oz = f.z - P.z; f.oy = wrap(f.yaw - yaw);
        const r = Math.hypot(f.ox, f.oz);
        if (gait && (r > FAR || Math.abs(f.oy) > ROUND)) { f.off = true; f.on = false; }
        if (r > FAR) { f.ox *= FAR / r; f.oz *= FAR / r; f.x = P.x + f.ox; f.z = P.z + f.oz; }
        if (Math.abs(f.oy) > ROUND) { f.oy = clamp(f.oy, -ROUND, ROUND); f.yaw = yaw + f.oy; }
      } else { const k = Math.exp(-13 * dt); f.on = false; f.ox *= k; f.oz *= k; f.oy *= k; }
      const r = Math.hypot(f.ox, f.oz); f.up += ((f.off ? Math.min(0.07, 0.02 + r * 0.3) : 0) - f.up) * (1 - Math.exp(-22 * dt)); lift += f.up;
      f.pitch *= Math.exp(-15 * dt); if (f.pitch < 0.003) f.pitch = 0;
      if (r < 0.002 && Math.abs(f.oy) < 0.004 && lift < 0.001 && !f.pitch) continue;
      // the ankle, carried round the point that is held
      _s.copy(_a).sub(P).applyQuaternion(_r.setFromAxisAngle(UP, f.oy * w)).add(P); _s.x += f.ox * w; _s.z += f.oz * w; _s.y += lift * w;
      _r.multiply(_q);
      if (f.pitch || (f.on && !heel && _s.distanceTo(_hip) > leg)) { // too far for his leg: the heel comes up, round the ball, until it reaches
        _c.set(_b.x + f.ox * w, _b.y + lift * w, _b.z + f.oz * w); _f.set(0, 0, 1).applyQuaternion(_r); _f.y = 0; _f.normalize(); _x.crossVectors(UP, _f); _s.sub(_c);
        let lo = 0, hi = f.on && !heel && _v.copy(_s).add(_c).distanceTo(_hip) > leg ? 0.95 : 0; for (let n = 0; n < 9 && hi; n++) { const mid = (lo + hi) / 2; if (_v.copy(_s).applyAxisAngle(_x, mid).add(_c).distanceTo(_hip) > leg) lo = mid; else hi = mid; }
        f.pitch = Math.min(Math.max(hi, f.pitch), f.pitch + 9 * dt);
        _s.applyAxisAngle(_x, f.pitch).add(_c); _r.premultiply(_t.setFromAxisAngle(_x, f.pitch));
        if (gait && f.on && hi > 0.94 && _s.distanceTo(_hip) > leg + 0.02) { f.off = true; f.on = false; }
      }
      const far = _s.distanceTo(_hip); if (far > leg) _s.sub(_hip).multiplyScalar(leg / far).add(_hip);
      legTo(list, side, _s);
      foot.parent.getWorldQuaternion(_t); foot.quaternion.copy(_t.invert().multiply(_r)); foot.updateMatrixWorld(true);
    }
    // standing: the foot that is furthest off goes first
    if (!gait && this.rest > 0.05 && Math.hypot(h.motion.vx, h.motion.vz) < 0.2) {
      let best = null, most = 1;
      for (const f of this.feet) { const n = Math.max(Math.hypot(f.ox, f.oz) / 0.075, Math.abs(f.oy) / 0.3); if (f.on && n > most) { most = n; best = f; } }
      if (best) { best.from = [best.ox, best.oz, best.oy]; best.len = 0.24 + 0.4 * Math.hypot(best.ox, best.oz); best.t = 0; this.rest = 0; }
    }
  }

  /** A foot has come down on a stair, its ball at `b`: how far (m, the way he goes) that is past where the whole sole lies on the tread. calvinmove.js makes it good over the next steps. */
  tread(h, m, b) {
    const st = surface.stair?.(b.x, b.z); if (!st) return;
    const up = h.motion.climb > 0, T = st.deck.tread, e = (st.at - (up ? 0.58 : 0.42)) * T * (up ? 1 : -1);   // (the heel reaches further back from the ball than the toes do forwards)
    m.miss = e;
  }

  /** Last of all: no part of a sole goes into what is under it (the toes as he pushes off, a heel coming down, the edge of a kerb). `at(x, z)`: the height there. */
  sole(list, dt, w, at) {
    for (let i = 0; i < 2; i++) {
      const [side, , , e, toe] = SIDES[i], f = this.feet[i], foot = list[e]; foot.updateWorldMatrix(true, true);
      let deep = 0; _v.copy(HEEL).applyMatrix4(foot.matrixWorld); deep = Math.max(deep, at(_v.x, _v.z) - _v.y);
      for (const p of TOES) { _v.copy(p).applyMatrix4(list[toe].matrixWorld); deep = Math.max(deep, at(_v.x, _v.z) - _v.y); }
      deep *= w; f.deep = deep < 0.04 ? deep : f.deep + (deep - f.deep) * (1 - Math.exp(-45 * dt));                                            // (a step up: over two or three frames, not in one)
      if (!(f.deep > 0.0005)) { f.deep = 0; continue; }
      foot.getWorldQuaternion(_r); _s.setFromMatrixPosition(foot.matrixWorld); _s.y += f.deep; legTo(list, side, _s);
      foot.parent.getWorldQuaternion(_t); foot.quaternion.copy(_t.invert().multiply(_r)); foot.updateMatrixWorld(true);
    }
  }
}
