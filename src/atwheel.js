// Calvin at the wheel, alive: the Blender clip 'drive' (breathing, the eyes going to the road, the side and the mirror) in the seat of the car he is in, with his
// hands really closed on the rim of its steering wheel (wheelgrip.js) at about ten and two: they go round with it, and past a quarter turn or so they let it
// slide through and take it again nearer the top. In first person this same figure is what the player sees of himself. His body
// answers the car: thrown outwards in a bend, back when it pulls away, forward when it brakes; he looks into the turn, and over his shoulder to reverse. Shot at
// the wheel, he folds over it. On a motorbike: hands on the grips, feet on the pegs, down over the tank with speed, and a foot on the road when it stands.
import * as THREE from 'three';
import { clip, newFrame, copyFrame, mixFrame, poseBones } from './clips.js';
import { reachHand, reachFoot } from './humans.js';
import { RIM } from './wheelgrip.js';
import { seatFit, seatLegs, holdBar, SADDLE, peg } from './seatfit.js';
import { angleWrap, clamp } from './util.js';
import { ground } from './ground.js';

const HIP = 0.96, D = Math.PI / 180, ease = (r, dt) => 1 - Math.exp(-r * dt), sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const REST = 38 * D, UP = 1.0, DOWN = 0.7;   // where the hands hold the rim (above nine and three o'clock), and how far up and down the wheel takes them before they slide back (rad)
const EXTEND = 30 * D, ROLL = [0, 65 * D]; // the wrist is bent back this far against the forearm; how far round the rim that may put the hand (0: straight on from the side, 90: on the near side)
const POLE_L = new THREE.Vector3(1, -0.35, 0), POLE_R = new THREE.Vector3(-1, -0.35, 0), GRIP_L = new THREE.Vector3(1, -0.55, -0.35), GRIP_R = new THREE.Vector3(-1, -0.55, -0.35);
const KNEE_L = new THREE.Vector3(1.05, 0.15, 1), KNEE_R = new THREE.Vector3(-1.05, 0.15, 1), KNEE_OUT = new THREE.Vector3(0.9, 0.1, 1);
const _f = newFrame(), _b = newFrame(), _w = new THREE.Matrix4(), _v = new THREE.Vector3(), _t = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _h = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _S = new THREE.Vector3(), _E = new THREE.Vector3(), _c = new THREE.Vector3(), _rad = new THREE.Vector3(), _tan = new THREE.Vector3(), _dir = new THREE.Vector3(), _back = new THREE.Vector3(), _pole = new THREE.Vector3();
const _H = new THREE.Matrix4(), _M = new THREE.Matrix4();
// the hand's own frame on the rim (out of its back, over the rim, along the rim), turned the other way: from the hand bone to the rim
const HOLD = [1, -1].map((sd) => new THREE.Matrix4().makeBasis(new THREE.Vector3(sd, 0, 0), new THREE.Vector3().fromArray(RIM.reach), new THREE.Vector3().fromArray(RIM.along)).transpose());
/** Where the elbow comes to be with the shoulder at S and the wrist at T (the same two-bone solve as reachHand). */
function elbow(S, T, pole, l1, l2, out) {
  out.subVectors(T, S); const d = clamp(out.length(), 0.05, l1 + l2 - 1e-3); out.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _v.copy(pole).addScaledVector(out, -pole.dot(out)).normalize();
  return out.multiplyScalar(x).add(S).addScaledVector(_v, h);
}

const NOSIT = [0, 0], _bar = new THREE.Vector3();
/** The way grip s of a bike points: out from its middle, turned with the bars (`M`: the rider's matrix). */
export const barOut = (s, car, M) => { const a = car.steerAngle || 0, k = s ? -1 : 1; return _bar.set(Math.cos(a) * k, 0, -Math.sin(a) * k).transformDirection(M); };
export class AtWheel {
  constructor(g) { this.g = g; this.reset(); this.from = newFrame(); this.fromT = 1; this.t = 0; }
  static get ready() { return !!clip('drive'); }
  reset() { this.psi = [REST, Math.PI - REST]; this.car = null; this.out = 0; this.pull = 0; this.look = 0; this.rev = 0; this.foot = 0; this.tuck = 0; this.slump = 0; this.fp = 0; this.vF = 0; this.hd = 0; }
  /** He has just got in: go on from the pose he sat down in (a frame in the clip's own space: the ground under the seat). */
  arrive(f, seat = 0) { copyFrame(this.from, f); this.from.hips[1] -= seat; this.fromT = 0; }      // (`seat`: how much higher this car's seat is than the clip's)

  /** What the car does to him, eased. */
  feel(dt, car) {
    if (this.car !== car) { const { from, fromT } = this; this.reset(); this.from = from; this.fromT = fromT; this.car = car; this.vF = car.vF; this.hd = car.heading; }
    if (dt <= 0) return;
    const yaw = angleWrap(car.heading - this.hd) / dt, a = (car.vF - this.vF) / dt; this.hd = car.heading; this.vF = car.vF;
    const k = ease(5, dt), to = (n, v, r = k) => { this[n] += (v - this[n]) * r; };
    to('out', clamp(yaw * car.vF * 0.016, -0.17, 0.17)); to('pull', clamp(a * 0.012, -0.12, 0.09));
    to('look', clamp((car.steerAngle || 0) * 0.9, -0.5, 0.5)); to('rev', car.vF < -0.4 && !this.dead && !car.fpv ? 1 : 0, ease(6, dt)); to('fp', car.fpv ? 1 : 0, ease(6, dt));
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
    if (car.spec.bike) { human.frame = human.wheel = null; human.seated = true; this.ride(dt, car, human); } else { human.seated = false; this.drive(dt, car, human); }
    return true;
  }

  drive(dt, car, human) {
    const c = clip('drive'), k0 = c.sample(0, _b).k, y0 = _b.hips[1], B = human.bones, list = human.list;
    c.sample(this.t, _f);
    if (this.fromT < 1) { this.fromT += dt / 0.4; if (this.fromT < 1) mixFrame(_f, this.from, 1 - sm(this.fromT)); }
    const fit = seatFit(car), sat = this.fromT < 1 ? sm(this.fromT) : 1;       // (on the cushion of this car and with his feet on its floor: seatfit.js)
    poseBones(list, _f, [_f.hips[0] / k0, HIP + (_f.hips[1] - y0) / k0 + (fit?.up || 0), _f.hips[2] / k0 + (fit?.fwd || 0)]); human.frame = copyFrame(this.fr ??= newFrame(), _f);
    const { out, pull, look, rev, slump } = this, live = 1 - slump, on = human.wheel = [0, 0];
    // (in first person he sits back in the seat: his shoulders are behind the eyes and his arms reach forward to the wheel)
    this.turn(B.Spine, -pull * 0.6 + slump * 0.42 - this.fp * 0.2 * live, -rev * 0.3, out * 0.5); this.turn(B.Chest, -pull * 0.4 + slump * 0.3, -rev * 0.35, out * 0.5);
    this.turn(B.Neck, slump * 0.35, (look * 0.4 - rev * 0.45) * live, -out * 0.3); this.turn(B.Head, slump * 0.35, (look * 0.6 - rev * 0.65) * live + slump * 0.5, -out * 0.5 + slump * 0.2);
    human.group.updateMatrixWorld(true);
    if (fit) seatLegs(human, fit, human.group.matrixWorld, sat, clamp(car.throttle || 0, 0, 1), car); else if (car.throttle || car.brake) this.turn(B.RightFoot, clamp((car.throttle || 0) * 0.16, 0, 0.2), 0, 0);
    human.group.updateMatrixWorld(true);
    const helm = car.helm; if (!helm) return;
    helm.pivot.parent.updateWorldMatrix(true, false);
    for (const s of [0, 1]) {
      // (taken too far from rest, the hand slides back along the rim; and with the wheel about straight again it comes back to where it rests)
      const rest = s ? Math.PI - REST : REST, hi = rest + (s ? DOWN : UP), lo = rest - (s ? UP : DOWN), at = (this.psi[s] += (rest - this.psi[s]) * ease(2.5, dt) * Math.max(0, 1 - Math.abs(helm.angle) / 0.6)) + helm.angle, over = at > hi ? at - hi : at < lo ? at - lo : 0;
      this.psi[s] -= over * ease(9, dt);
      const k = on[s] = (s ? 1 - rev : 1) * (1 - slump) * (this.fromT < 1 ? sm(this.fromT) : 1); if (k < 0.002) continue;
      const hand = s ? B.RightHand : B.LeftHand, miss = this.grasp(human, car, s, _t, _h);
      if (miss > 0) { // (far round the wheel: the shoulder comes forward after the hand)
        this.turn(s ? B.RightShoulder : B.LeftShoulder, 0, (s ? 1 : -1) * Math.min(0.7, miss / 0.13) * k, 0); human.group.updateMatrixWorld(true);
        this.grasp(human, car, s, _t, _h);
      }
      reachHand(human, s ? -1 : 1, _t, s ? POLE_R : POLE_L, k);
      hand.parent.updateWorldMatrix(true, false); hand.parent.matrixWorld.decompose(_s, _p, _v);
      hand.quaternion.slerp(_p.invert().multiply(_h), k);
      // the hand turns palm up and palm down with the whole forearm, not at the wrist: the forearm takes a share of its twist
      const fore = hand.parent; _v.copy(hand.position).normalize(); _q.copy(hand.quaternion); const tw = 2 * Math.atan2(_q.x * _v.x + _q.y * _v.y + _q.z * _v.z, _q.w);
      _q.setFromAxisAngle(_v, angleWrap(tw) * 0.4); fore.quaternion.multiply(_q); hand.quaternion.premultiply(_q.invert()); fore.updateMatrixWorld(true);
    }
    if (rev > 0.01) reachHand(human, -1, _t.set(-0.6, 1.36, -0.1).applyMatrix4(human.group.matrixWorld), GRIP_R, rev * live);      // (an arm over the back of the other seat)
  }
  /**
   * Where wrist s (0 left, 1 right) is when that hand holds this car's wheel: the point and the turn of the hand, in the world. The rim goes through the
   * closed hand as RIM says; how far the hand is rolled round it follows the forearm, so the wrist stays in an easy bend. Returns how far short the arm falls.
   */
  grasp(human, car, s, pos, quat) {
    const helm = car.helm, a = this.psi[s] + helm.angle, sd = s ? -1 : 1, B = human.bones, size = human.group.scale.x;
    _w.makeBasis(X, helm.u, helm.n).setPosition(helm.pivot.position).premultiply(helm.pivot.parent.matrixWorld);       // the wheel: x left, y up its face, z away from him
    _M.copy(_w).invert();
    const up = s ? B.RightUpperArm : B.LeftUpperArm, fore = s ? B.RightForearm : B.LeftForearm, hand = s ? B.RightHand : B.LeftHand, l1 = fore.position.length() * size, l2 = hand.position.length() * size;
    _S.setFromMatrixPosition(up.matrixWorld).applyMatrix4(_M);
    _pole.copy(s ? POLE_R : POLE_L).transformDirection(human.group.matrixWorld).transformDirection(_M);
    _rad.set(Math.cos(a), Math.sin(a), 0); _tan.set(-sd * Math.sin(a), sd * Math.cos(a), 0);
    let roll = 0.5;
    for (let i = 0; i < 4; i++) { // (the forearm's way depends on where the wrist is, and that on the roll: it settles in a few rounds)
      const cr = Math.cos(roll), sr = Math.sin(roll);
      _dir.set(0, 0, cr).addScaledVector(_rad, sr); _back.set(0, 0, -sr).addScaledVector(_rad, cr);
      _H.makeBasis(_back, _dir, _tan).multiply(HOLD[s]);
      _c.fromArray(RIM.centre).multiplyScalar(size); _c.x *= sd;
      pos.copy(_rad).multiplyScalar(helm.Rc).sub(_c.applyMatrix4(_H));
      if (i === 3) break;
      _E.subVectors(pos, elbow(_S, pos, _pole, l1, l2, _E));
      roll += (clamp(Math.atan2(_E.dot(_rad), _E.z) + EXTEND, ROLL[0], ROLL[1]) - roll) * 0.8;
    }
    const miss = pos.distanceTo(_S) - (l1 + l2) * 0.985;
    quat.setFromRotationMatrix(_H).premultiply(_q.setFromRotationMatrix(_M.extractRotation(_w))); pos.applyMatrix4(_w);
    return miss;
  }

  /** Getting on or off a bike (clips_bike.py): the clip says when he has hold of a grip or a foot on its peg, the bike says where they are. */
  board(car, human, plan, tc) {
    const U = car.seat?.userData, M = car.seat?.children[0]?.matrixWorld; if (!U?.grip) return;
    car.seat.children[0].updateWorldMatrix(true, false);
    const grip = U.grip(car.steerAngle || 0), L = plan.curve('gripL', tc), R = plan.curve('gripR', tc), r = plan.curve('pegR', tc);
    if (L > 0.002) holdBar(human, 0, _t.fromArray(grip[0]).applyMatrix4(M), barOut(0, car, M), GRIP_L, L);
    if (R > 0.002) holdBar(human, 1, _t.fromArray(grip[1]).applyMatrix4(M), barOut(1, car, M), GRIP_R, R);
    if (r > 0.002 && U.feet) reachFoot(human, -1, peg(car, 1, _t).applyMatrix4(M), KNEE_R, r);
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
    const sit = SADDLE[car.model] || NOSIT; list[0].position.set(0.035 * down, HIP + sit[0], sit[1]); B.Hips.rotation.set(0, 0, -0.06 * down);
    B.Spine.rotation.set(P.spine + br + tuck * 0.22 - pull * 0.5, look * 0.25, out * 0.2 + 0.05 * down); B.Chest.rotation.set(P.chest + br + tuck * 0.12 - pull * 0.3, look * 0.3, 0);
    B.Neck.rotation.set(-tuck * 0.12, look * 0.3, -roll * 0.35); B.Head.rotation.set(P.head - tuck * 0.2 + pull * 0.3, look * 0.6, -roll * 0.45);
    human.group.updateMatrixWorld(true);
    const M = human.group.matrixWorld, grip = U.grip?.(car.steerAngle || 0), feet = U.feet;
    if (grip) for (const s of [0, 1]) holdBar(human, s, _t.fromArray(grip[s]).applyMatrix4(M), barOut(s, car, M), s ? GRIP_R : GRIP_L);
    if (!feet) return;
    const toe = _p.setFromEuler(_e.set(P.toe ?? 0.12, 0, 0)).clone(), gq = human.group.getWorldQuaternion(new THREE.Quaternion());
    for (const s of [0, 1]) {
      peg(car, s, _t).applyMatrix4(M); const bone = s ? B.RightFoot : B.LeftFoot; let turn = gq.clone().multiply(toe);
      if (!s && down > 0.002) { // (a foot on the road when it stands)
        const cs = Math.cos(car.heading), sn = Math.sin(car.heading), x = car.x + cs * 0.4 - sn * 0.09, z = car.z - sn * 0.4 - cs * 0.09;
        _v.set(x, ground.y(x, z) + 0.095, z); _t.lerp(_v, down); _t.y += Math.sin(down * Math.PI) * 0.06; turn.slerp(_q.setFromEuler(_e.set(0, car.heading + 0.25, 0)), down);
      }
      reachFoot(human, s ? -1 : 1, _t, s ? KNEE_R : down > 0.5 ? KNEE_OUT : KNEE_L);
      bone.parent.matrixWorld.decompose(_s, _q, _v); bone.quaternion.copy(_q.invert().multiply(turn));
    }
  }
}
