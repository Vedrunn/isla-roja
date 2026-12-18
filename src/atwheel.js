// Calvin at the wheel, alive: the Blender clip 'drive' (breathing, the eyes going to the road, the side and the mirror) in the seat of the car he is in, with his
// hands really on its steering wheel: they go round with it, and past a quarter turn or so they let it slide through and take it again nearer the top. His body
// answers the car: thrown outwards in a bend, back when it pulls away, forward when it brakes; he looks into the turn, and over his shoulder to reverse. Shot at
// the wheel, he folds over it. On a motorbike: hands on the grips, feet on the pegs, down over the tank with speed, and a foot on the road when it stands.
import * as THREE from 'three';
import { clip, newFrame, copyFrame, mixFrame, poseBones } from './clips.js';
import { reachHand, reachFoot } from './humans.js';
import { angleWrap, clamp } from './util.js';
import { ground } from './ground.js';

const HIP = 0.96, D = Math.PI / 180, ease = (r, dt) => 1 - Math.exp(-r * dt), sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
// the steering wheel of the car the clip was made in (clips_car.py), from the ground under the seat
const C0 = new THREE.Vector3(0, 1.014, 0.398), U0 = new THREE.Vector3(0, 0.887, 0.462), N0 = new THREE.Vector3(0, -0.462, 0.887), R0 = 0.193, REST = 24 * D, LEAN = 1.15;
const POLE_L = new THREE.Vector3(0.75, -1, -0.15), POLE_R = new THREE.Vector3(-0.75, -1, -0.15), GRIP_L = new THREE.Vector3(1, -0.55, -0.35), GRIP_R = new THREE.Vector3(-1, -0.55, -0.35);
const KNEE_L = new THREE.Vector3(0.55, 0.1, 1), KNEE_R = new THREE.Vector3(-0.55, 0.1, 1), KNEE_OUT = new THREE.Vector3(0.6, 0.1, 1);
const _f = newFrame(), _b = newFrame(), _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _w0 = new THREE.Matrix4(), _r = new THREE.Matrix4(), _v = new THREE.Vector3(), _t = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _h = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
let HANDS = null;      // his wrists in the clip: where they are and how they are turned, in the wheel's own frame

export class AtWheel {
  constructor(g) { this.g = g; this.reset(); this.from = newFrame(); this.fromT = 1; this.t = 0; }
  static get ready() { return !!clip('drive'); }
  get psi0() { return REST; }
  reset() { this.psi = [REST, Math.PI - REST]; this.car = null; this.out = 0; this.pull = 0; this.look = 0; this.rev = 0; this.foot = 0; this.tuck = 0; this.slump = 0; this.vF = 0; this.hd = 0; }
  /** He has just got in: go on from the pose he sat down in (a frame in the clip's own space: the ground under the seat). */
  arrive(f) { copyFrame(this.from, f); this.fromT = 0; }

  /** What the car does to him, eased. */
  feel(dt, car) {
    if (this.car !== car) { const { from, fromT } = this; this.reset(); this.from = from; this.fromT = fromT; this.car = car; this.vF = car.vF; this.hd = car.heading; }
    if (dt <= 0) return;
    const yaw = angleWrap(car.heading - this.hd) / dt, a = (car.vF - this.vF) / dt; this.hd = car.heading; this.vF = car.vF;
    const k = ease(5, dt), to = (n, v, r = k) => { this[n] += (v - this[n]) * r; };
    to('out', clamp(yaw * car.vF * 0.016, -0.17, 0.17)); to('pull', clamp(a * 0.012, -0.12, 0.09));
    to('look', clamp((car.steerAngle || 0) * 0.9, -0.5, 0.5)); to('rev', car.vF < -0.4 && !this.dead ? 1 : 0, ease(6, dt));
    to('tuck', clamp((Math.abs(car.vF) - 8) / 22, 0, 1), ease(2, dt)); to('foot', Math.abs(car.vF) < 0.7 && !car.wheelie ? 1 : 0, ease(7, dt));
    to('slump', this.dead ? 1 : 0, ease(6, dt));
  }
  turn(b, x, y, z) { b.quaternion.premultiply(_q.setFromEuler(_e.set(x, y, z))); }

  /** Pose him for this frame, in the seat. Returns false for a car he cannot be seen in (no seat, no clip). */
  pose(dt, car, human) {
    const seat = car.seat?.children[0];
    if (!seat || !AtWheel.ready) return false;
    this.t += dt; this.feel(dt, car);
    seat.updateWorldMatrix(true, false);
    seat.matrixWorld.decompose(human.group.position, human.group.quaternion, human.group.scale);
    if (this.fromT < 1) human.group.quaternion.slerp(_q.setFromAxisAngle(Y, car.heading), 1 - sm(this.fromT));   // (he got in upright; the car may stand on a slope)
    human.mesh.rotation.x = 0; human.mesh.position.y = 0;
    const w = human.w; w.aim = w.hold = w.long = w.fight = w.air = w.down = w.reload = 0;
    if (car.spec.bike) { human.frame = null; human.seated = true; this.ride(dt, car, human); } else { human.seated = false; this.drive(dt, car, human); }
    return true;
  }

  drive(dt, car, human) {
    const c = clip('drive'), k0 = c.sample(0, _b).k, y0 = _b.hips[1], B = human.bones, list = human.list;
    c.sample(this.t, _f);
    if (this.fromT < 1) { this.fromT += dt / 0.4; if (this.fromT < 1) mixFrame(_f, this.from, 1 - sm(this.fromT)); }
    poseBones(list, _f, [_f.hips[0] / k0, HIP + (_f.hips[1] - y0) / k0, _f.hips[2] / k0]); human.frame = copyFrame(this.fr ??= newFrame(), _f);
    if (!HANDS) this.measure(human, c, k0, y0);
    const { out, pull, look, rev, slump } = this, live = 1 - slump;
    this.turn(B.Spine, -pull * 0.6 + slump * 0.42, -rev * 0.3, out * 0.5); this.turn(B.Chest, -pull * 0.4 + slump * 0.3, -rev * 0.35, out * 0.5);
    this.turn(B.Neck, slump * 0.35, (look * 0.4 - rev * 0.45) * live, -out * 0.3); this.turn(B.Head, slump * 0.35, (look * 0.6 - rev * 0.65) * live + slump * 0.5, -out * 0.5 + slump * 0.2);
    if (car.throttle || car.brake) this.turn(B.RightFoot, clamp((car.throttle || 0) * 0.16, 0, 0.2), 0, 0);
    human.group.updateMatrixWorld(true);
    const helm = car.helm; if (!helm) return;
    helm.pivot.parent.updateWorldMatrix(true, false);
    for (const s of [0, 1]) {
      // (as drivearms.js has it in first person: past LEAN from rest the hand slides back along the rim)
      const rest = s ? Math.PI - REST : REST, at = this.psi[s] + helm.angle, over = at > rest + LEAN ? at - rest - LEAN : at < rest - LEAN ? at - rest + LEAN : 0;
      this.psi[s] -= over * ease(9, dt);
      const k = (s ? 1 - rev : 1) * (1 - slump); if (k < 0.002) continue;
      this.grasp(car, s, this.psi[s] + helm.angle - rest, _t, _h);
      const hand = s ? B.RightHand : B.LeftHand;
      reachHand(human, s ? -1 : 1, _t, s ? POLE_R : POLE_L, k);
      hand.parent.updateWorldMatrix(true, false); hand.parent.matrixWorld.decompose(_s, _p, _v);
      hand.quaternion.slerp(_p.invert().multiply(_h), k); hand.updateMatrixWorld(true);
    }
    if (rev > 0.01) reachHand(human, -1, _t.set(-0.6, 1.36, -0.1).applyMatrix4(human.group.matrixWorld), GRIP_R, rev * live);      // (an arm over the back of the other seat)
  }
  /** Where wrist s (0 left, 1 right) holds this car's wheel, turned by `a` from where it rests: the point and the turn of the hand, in the world. */
  grasp(car, s, a, pos, quat) {
    const helm = car.helm, h = HANDS[s];
    _v.copy(h.p); const l = Math.hypot(_v.x, _v.y) || 1, r = 1 + (helm.Rc - R0) / l; _v.x *= r; _v.y *= r;
    _w.makeBasis(X, helm.u, helm.n).multiply(_r.makeRotationZ(a)).setPosition(helm.pivot.position).premultiply(helm.pivot.parent.matrixWorld);
    pos.copy(_v).applyMatrix4(_w); _w.decompose(_s, quat, _v); quat.multiply(h.q);
  }
  /** His wrists in the clip, from its first frame, in the frame of the clip's own steering wheel. */
  measure(human, c, k, y0) {
    const keep = human.list.slice(0, 21).map((b) => b.quaternion.clone()), hips = human.list[0].position.clone(); c.sample(0, _b);
    poseBones(human.list, _b, [_b.hips[0] / k, HIP, _b.hips[2] / k]); human.group.updateMatrixWorld(true);
    _w0.makeBasis(X, U0, N0).setPosition(C0).invert(); _m.copy(human.group.matrixWorld).invert();
    const fig = _r.makeScale(k, k, k).setPosition(0, y0 - HIP * k, 0).clone();      // (the figure's own space to the clip's)
    HANDS = ['LeftHand', 'RightHand'].map((n) => { const M = new THREE.Matrix4().multiplyMatrices(_m, human.bones[n].matrixWorld).premultiply(fig).premultiply(_w0), p = new THREE.Vector3(), q = new THREE.Quaternion(); M.decompose(p, q, _s); return { p, q }; });
    keep.forEach((q, i) => human.list[i].quaternion.copy(q)); human.list[0].position.copy(hips);
  }

  /** Getting on or off a bike (clips_bike.py): the clip says when he has hold of a grip or a foot on its peg, the bike says where they are. */
  board(car, human, plan, tc) {
    const U = car.seat?.userData, M = car.seat?.children[0]?.matrixWorld; if (!U?.grip) return;
    car.seat.children[0].updateWorldMatrix(true, false);
    const grip = U.grip(car.steerAngle || 0), L = plan.curve('gripL', tc), R = plan.curve('gripR', tc), r = plan.curve('pegR', tc);
    if (L > 0.002) reachHand(human, 1, _t.fromArray(grip[0]).applyMatrix4(M), GRIP_L, L);
    if (R > 0.002) reachHand(human, -1, _t.fromArray(grip[1]).applyMatrix4(M), GRIP_R, R);
    if (r > 0.002 && U.feet) reachFoot(human, -1, _t.fromArray(U.feet[1]).applyMatrix4(M), KNEE_R, r);
  }
  ride(dt, car, human) {
    this.saddle(car, human);
    if (this.fromT >= 1) return;                      // (he has just got on: out of the pose the clip left him in)
    this.fromT += dt / 0.35; const e = 1 - sm(this.fromT), q = this.from.q; if (e <= 0) return;
    for (let i = 0; i < 21; i++) human.list[i].quaternion.slerp(_q.fromArray(q, i * 4), e);
  }
  saddle(car, human) {
    const U = car.seat.userData, P = U.pose || { spine: 0.2, chest: 0.1, head: -0.2, toe: 0.12 }, B = human.bones, list = human.list, { out, pull, look, tuck, foot } = this, br = Math.sin(this.t * 1.7) * 0.014;
    const roll = car.roll || 0, down = foot * (1 - Math.min(1, Math.abs(roll) * 2));
    for (let i = 0; i < 21; i++) list[i].quaternion.identity();
    list[0].position.set(0.035 * down, HIP, 0); B.Hips.rotation.set(0, 0, -0.06 * down);
    B.Spine.rotation.set(P.spine + br + tuck * 0.22 - pull * 0.5, look * 0.25, out * 0.2 + 0.05 * down); B.Chest.rotation.set(P.chest + br + tuck * 0.12 - pull * 0.3, look * 0.3, 0);
    B.Neck.rotation.set(-tuck * 0.12, look * 0.3, -roll * 0.35); B.Head.rotation.set(P.head - tuck * 0.2 + pull * 0.3, look * 0.6, -roll * 0.45);
    human.group.updateMatrixWorld(true);
    const M = human.group.matrixWorld, grip = U.grip?.(car.steerAngle || 0), feet = U.feet;
    if (grip) { reachHand(human, 1, _t.fromArray(grip[0]).applyMatrix4(M), GRIP_L); reachHand(human, -1, _t.fromArray(grip[1]).applyMatrix4(M), GRIP_R); }
    if (!feet) return;
    const toe = _p.setFromEuler(_e.set(P.toe ?? 0.12, 0, 0)).clone(), gq = human.group.getWorldQuaternion(new THREE.Quaternion());
    for (const s of [0, 1]) {
      _t.fromArray(feet[s]).applyMatrix4(M); const bone = s ? B.RightFoot : B.LeftFoot; let turn = gq.clone().multiply(toe);
      if (!s && down > 0.002) { // (a foot on the road when it stands)
        const cs = Math.cos(car.heading), sn = Math.sin(car.heading), x = car.x + cs * 0.4 + sn * 0.02, z = car.z - sn * 0.4 + cs * 0.02;
        _v.set(x, ground.y(x, z) + 0.095, z); _t.lerp(_v, down); _t.y += Math.sin(down * Math.PI) * 0.06; turn.slerp(_q.setFromEuler(_e.set(0, car.heading + 0.25, 0)), down);
      }
      reachFoot(human, s ? -1 : 1, _t, s ? KNEE_R : down > 0.5 ? KNEE_OUT : KNEE_L);
      bone.parent.matrixWorld.decompose(_s, _q, _v); bone.quaternion.copy(_q.invert().multiply(turn));
    }
  }
}
