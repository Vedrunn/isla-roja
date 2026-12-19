// Shooting out of a car or off a motorbike. Holding the right mouse button (aim down sights) swaps the baked seated driver for Calvin himself, posed bone by
// bone, and blends smoothly (about half a second, eased at both ends, each part of the body on its own overlapping curve) from sitting at the wheel to
// leaning out and aiming:
//   - the gun is held in ONE hand, arm out straight, and the other hand never leaves the steering wheel (the handlebar on a bike): it is kept there by
//     two-bone IK however far the shoulders turn, and only lets go to help with a reload;
//   - in a car he turns his shoulders towards where the camera points, slides towards that window and leans out of it, head and gun clear of the door;
//     the window he uses is the side he is aiming at (the driver's by default), so aiming right takes him across the seat;
//   - on a bike he sits up off the tank and twists round at the waist, the pelvis following the spine, the legs staying clamped on the machine;
//   - the arm is trimmed every frame so the barrel really points where the camera does (a small feedback on the shoulder, so it holds through any lean);
//   - the weapon rig (weaponrig.js) puts the gun in his hand, so the recoil, the flash, the casings and the reload all work exactly as on foot.
// Shots can only be fired once the pose has arrived (combat.js asks `ready`), and the pose carries on following the car, the lean of a bike and the hop of a
// wreck because it is placed from the baked rider's own matrix.
import * as THREE from 'three';
import { angleWrap, clamp } from './util.js';
import { reachHand, reachFoot } from './humans.js';
import { AtWheel } from './atwheel.js';

const lerp = (a, b, t) => a + (b - a) * t;
const sm = (u) => { u = clamp(u, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); }; // smootherstep: no jerk at either end

// how he sits when nobody is aiming: the same pose the baked seated figure has (humans.js SEATED), and the riding pose of a bike
const CAR = { Spine: [-0.07, 0, 0], Chest: [0, 0, 0], Head: [0, 0, 0], LeftUpperArm: [-0.85, -0.12, 0.08], RightUpperArm: [-0.85, 0.12, -0.08], LeftForearm: [-0.55, 0, 0], RightForearm: [-0.55, 0, 0], LeftHand: [0, 0, 0], RightHand: [0, 0, 0], LeftThigh: [-1.45, 0, 0.05], RightThigh: [-1.45, 0, -0.05], LeftShin: [0.75, 0, 0], RightShin: [0.75, 0, 0], LeftFoot: [0, 0, 0], RightFoot: [0, 0, 0] };
const BIKE = { Spine: [0.32, 0, 0], Chest: [0.1, 0, 0], Head: [-0.3, 0, 0], LeftUpperArm: [-1.2, 0, 0.3], RightUpperArm: [-1.2, 0, -0.3], LeftForearm: [-0.45, 0, 0], RightForearm: [-0.45, 0, 0], LeftHand: [0, 0, 0], RightHand: [0, 0, 0], LeftThigh: [-1.2, 0, 0.32], RightThigh: [-1.2, 0, -0.32], LeftShin: [1.15, 0, 0], RightShin: [1.15, 0, 0], LeftFoot: [0, 0, 0], RightFoot: [0, 0, 0] };
const POLE_L = new THREE.Vector3(0.9, -0.8, -0.25), POLE_R = new THREE.Vector3(-0.9, -0.8, -0.25); // where the elbows bend to (x left, y up, z forward)
const KNEE_L = new THREE.Vector3(0.55, 0.1, 1), KNEE_R = new THREE.Vector3(-0.55, 0.1, 1);       // and the knees (out and forward), as when the rider was baked
const bikeBase = (seat) => seat.userData.base ??= { ...BIKE, Spine: [seat.userData.pose.spine, 0, 0], Chest: [seat.userData.pose.chest, 0, 0], Head: [seat.userData.pose.head, 0, 0] };

const _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _g = new THREE.Matrix4(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _a = new THREE.Vector3();
const _hq = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _e = new THREE.Euler();
let WHEEL = null; // the hands of the seated pose, in the figure's own space (the steering wheel of any car, since every car seats the same figure)

export class DriveBy {
  constructor(g) {
    this.g = g;
    this.t = 0;          // 0..1 along the move (linear in time); k is the same, eased
    this.k = 0;
    this.on = false;     // is Calvin's figure out in the car?
    this.rel = 0;        // where he is aiming, relative to the car (rad, + to the left), smoothed
    this.sideK = 0.4;    // -1 right window .. +1 left window, smoothed
    this.reload = 0;     // blend of the reload pose
    this.yTrim = 0; this.pTrim = 0; // the arm's correction so the barrel points down the line of sight
    this.hand = new THREE.Vector3();
    this.sitter = new AtWheel(g);                    // Calvin driving (atwheel.js): what he does in the seat while he is not shooting
    this.sat = Array.from({ length: 21 }, () => new THREE.Quaternion()); this.satHips = new THREE.Vector3();
  }

  /** Is Calvin's own figure showing (and the baked one in the seat hidden)? The two swap at the same instant, in the same pose, so there is no pop. */
  get shown() { return this.on && (this.k > 0.004 || this.sitting); }

  /** Is the pose complete enough to fire from? */
  get ready() { return this.k > 0.88; }

  /** Back to the seat (the car's baked driver takes over again), or on foot. Safe to call at any time. */
  release() {
    if (!this.on && this.k === 0) return;
    const p = this.g.player, car = this.lastCar;
    this.on = this.sitting = this.aiming = false; this.t = this.k = 0; this.sitter.reset();
    if (car) car.peek = 0;
    p.human.seated = false; p.human.frame = p.human.wheel = null;
    const h = p.human.group; h.scale.set(1, 1, 1); h.rotation.set(0, p.heading, 0); // the on-foot code takes over placing him
  }

  /** The two hands of the seated pose in the figure's space (cached): where the wheel is. */
  wheel(human, b) {
    if (WHEEL) return WHEEL;
    for (const n of Object.keys(CAR)) b[n].rotation.set(CAR[n][0], CAR[n][1], CAR[n][2]);
    b.Hips.rotation.set(0, 0, 0); b.Hips.position.y = 0.96;
    human.group.updateMatrixWorld(true);
    return (WHEEL = [b.LeftHand, b.RightHand, b.LeftFoot, b.RightFoot].map((h) => human.group.worldToLocal(h.getWorldPosition(new THREE.Vector3()))));
  }

  /**
   * Once a frame while he is in a vehicle. `want`: is the right mouse button down (and a gun in his hand that works from here)? `st`: { long (unused: every gun
   * is held in one hand here), recoil 0..1, reloading }.
   */
  update(dt, want, st) {
    const g = this.g, p = g.player, car = p.inCar;
    if (!car || !car.seat) { this.release(); return; }
    this.lastCar = car;
    const rig = g.rig;
    this.t = clamp(this.t + (want ? dt / 0.5 : -dt / 0.38), 0, 1);
    this.k = sm(this.t);
    this.sitting = !car.spec.tracked && this.sitter.pose(dt, car, p.human);
    if (this.k <= 0) {
      this.aiming = false;
      if (this.sitting) { if (!this.on) p.human.setLevel(0); this.on = true; car.peek = 1; return; }
      if (this.on) this.release(); car.peek = 0; return;
    }
    if (this.sitting) { for (let i = 0; i < 21; i++) this.sat[i].copy(p.human.list[i].quaternion); this.satHips.copy(p.human.list[0].position); p.human.frame = null; }

    const human = p.human, b = human.bones, bike = !!car.spec.bike, base = bike ? (car.seat.userData.pose ? bikeBase(car.seat) : BIKE) : CAR;
    if (!this.on || !this.aiming) { this.on = this.aiming = true; this.rel = angleWrap(rig.yaw - car.heading); this.yTrim = this.pTrim = 0; human.setLevel(0); }
    human.seated = true; // (one hand on the wheel or a grip, the other round the gun: a hero's fingers close on both)
    car.peek = this.sitting ? 1 : this.k;
    const hands = this.wheel(human, b); // (before he is posed: it poses him once to find the wheel)
    const w = human.w; w.aim = 0; w.hold = 0; w.long = 0; w.fight = 0; w.blade = 0; w.air = 0; w.down = 0; // (the weapon rig reads these to place the left hand: it stays on the wheel)

    // where he is aiming, relative to the car, and which window that means
    const rel = angleWrap(rig.yaw - car.heading);
    this.rel = angleWrap(this.rel + angleWrap(rel - this.rel) * (1 - Math.exp(-11 * dt))); // (always kept within a half turn either way)
    const sideTarget = clamp(0.4 + this.rel * 2.2, -1, 1);
    this.sideK += (sideTarget - this.sideK) * (1 - Math.exp(-6 * dt));
    this.reload += ((st.reloading ? 1 : 0) - this.reload) * (1 - Math.exp(-9 * dt));
    w.reload = this.reload;

    // the move, in overlapping stages: the gun arm comes up, the shoulders turn, then he leans out
    const t = this.t, raise = sm(t / 0.62), turn = sm((t - 0.04) / 0.76), lean = bike ? 0 : sm((t - 0.16) / 0.84), s = this.sideK;
    // the turn is shared out the way a body does it: the pelvis a little, the spine as far as it goes (about 70 degrees), the gun arm the rest of the way
    // (the left hand is on the wheel, so he can turn further to the right, across the wheel, than to the left, away from it)
    const Rt = clamp(this.rel, -2.6, 2.6) * turn, pelvis = clamp(Rt * 0.3, -0.5, 0.5), twist = clamp(Rt - pelvis, -1.15, 0.7);
    const reach = clamp(Rt - pelvis - twist, -1.2, 1.25);
    const pitch = rig.pitch, roll = -s * lean * 0.6;                 // negative roll leans towards +x, the car's left
    const spineX = lerp(base.Spine[0], bike ? 0.1 : 0.08, raise);
    const rl = this.reload, breath = Math.sin(performance.now() * 0.0017) * 0.012 * raise;
    const set = (name, x, y, z) => b[name].rotation.set(x, y, z);
    const mix = (name, ax, ay, az) => { const r = base[name]; set(name, lerp(r[0], ax, raise), lerp(r[1], ay, raise), lerp(r[2], az, raise)); };
    for (const n of Object.keys(base)) set(n, base[n][0], base[n][1], base[n][2]);
    b.Hips.rotation.set(0, pelvis, 0); // (the legs are put back on the pedals / pegs by IK below)
    set('Spine', spineX + breath, twist * 0.4, roll);
    set('Chest', lerp(base.Chest[0], 0, raise) - st.recoil * 0.07 + breath * 0.6, twist * 0.6, 0);
    set('Head', lerp(base.Head[0], pitch * 0.6, raise) + rl * 0.28, clamp(reach * 0.4, -0.5, 0.5) * 0.7, -roll * 0.7); // the head stays upright over the leaning body
    // the gun arm: out straight, one-handed; the trim keeps the barrel on the line of sight
    mix('RightUpperArm', -1.55 + pitch - this.pTrim - st.recoil * 0.2, 0.3 + reach + this.yTrim, 0);
    mix('RightForearm', 0, 0, 0);
    mix('RightHand', 0, 0, 0);
    // the other arm is only a starting point: the IK below puts the hand on the wheel
    if (rl > 0.001) { // reloading: the gun comes in to the chest, muzzle up (the left hand is placed by weaponrig.js)
      const q = (name, x, y, z) => { const r = b[name].rotation; r.set(lerp(r.x, x, rl), lerp(r.y, y, rl), lerp(r.z, z, rl)); };
      q('RightUpperArm', -0.62 + pitch * 0.3, 0.2, -0.04); q('RightForearm', -1.2, 0, 0); q('RightHand', -0.35, 0, 0); q('LeftUpperArm', -0.65, -0.75, 0); q('LeftForearm', -1.2, 0, 0);
    }
    b.Hips.position.y = 0.96;

    // placed on the baked rider's own matrix (so it follows the car's body, the lean of a bike, a wreck's hop), nudged towards the window he leans out of
    const seat = car.seat.children[0];
    if (seat) {
      seat.updateWorldMatrix(true, false);
      _g.copy(seat.matrixWorld); // the seat as it is: the wheel and the grips are fixed to this, whatever he does
      const k = seat.scale.x || 1, ox = bike ? 0 : (s > 0 ? 0.12 * s : 0.34 * s) * lean, oy = bike ? 0 : lean * 0.07; // (a short slide to the right: the left hand is on the wheel)
      _m.copy(_g).multiply(_t.makeTranslation(ox / k, oy / k, 0));
      _m.decompose(human.group.position, human.group.quaternion, human.group.scale);
      human.group.updateMatrixWorld(true);

      // the off hand stays on the wheel (or the left grip); on a bike the gun hand starts on the right grip and lets go as the arm comes up
      const grip = bike && car.seat.userData.grip; // (humans.js rideDriver: the real grips of this bike, turned with the bars)
      const [left, right] = grip ? grip(car.steerAngle).map((a) => new THREE.Vector3().fromArray(a)) : hands;
      const feet = bike && car.seat.userData.feet ? car.seat.userData.feet.map((a) => new THREE.Vector3().fromArray(a)) : [hands[2], hands[3]];
      const live = this.sitting && car.helm ? this.sitter : null;         // (his left hand goes on turning the real wheel)
      human.wheel = live ? [1 - rl, 0] : null;
      if (live) live.grasp(human, car, 0, _a, _hq); else _a.copy(left).applyMatrix4(_g);
      let miss = reachHand(human, 1, _a, POLE_L, 1 - rl);
      if (miss > 0.01 && rl < 0.5) { // out of reach after the turn: the body shifts towards the wheel (a hand never lets go of it in mid-air)
        b.LeftUpperArm.getWorldPosition(_s);
        human.group.position.addScaledVector(_s.sub(_a).normalize(), -Math.min(miss, 0.16));
        human.group.updateMatrixWorld(true);
        reachHand(human, 1, _a, POLE_L, 1 - rl);
      }
      if (live && rl < 0.5) { b.LeftHand.parent.updateWorldMatrix(true, false); b.LeftHand.parent.matrixWorld.decompose(_s, _pq, _v); b.LeftHand.quaternion.copy(_pq.invert().multiply(_hq)); }
      if (bike && raise < 0.999) reachHand(human, -1, _s.copy(right).applyMatrix4(_g), POLE_R, 1 - raise);
      // the feet stay on the pedals / pegs however the hips turn and slide
      reachFoot(human, 1, _a.copy(feet[0]).applyMatrix4(_g), KNEE_L, 1);
      reachFoot(human, -1, _s.copy(feet[1]).applyMatrix4(_g), KNEE_R, 1);
      if (bike) { // on the pegs the toes point the way the baked rider's do
        const gq = human.group.getWorldQuaternion(_q1).multiply(_q2.setFromEuler(_e.set(car.seat.userData.pose?.toe ?? 0.12, 0, 0)));
        for (const f of [b.LeftFoot, b.RightFoot]) { f.parent.matrixWorld.decompose(_s, _pq, _a); f.quaternion.copy(_pq.invert().multiply(gq)); }
      }
    }

    if (this.sitting) { // out of the way he sat, and back into it
      const e = 1 - sm(this.t / 0.55);
      if (e > 0) { for (let i = 0; i < 21; i++) human.list[i].quaternion.slerp(this.sat[i], e); human.list[0].position.lerp(this.satHips, e); }
    }
    // where the gun is, and the correction for next frame: shoulder -> hand against the line of sight
    human.group.updateMatrixWorld(true);
    b.RightHand.getWorldPosition(this.hand);
    if (raise > 0.7) {
      b.RightUpperArm.getWorldPosition(_s);
      _v.copy(this.hand).sub(_s);
      const hy = Math.atan2(_v.x, _v.z), hp = Math.atan2(_v.y, Math.hypot(_v.x, _v.z));
      const ey = angleWrap(rig.yaw - hy), ep = -pitch - (hp - 0.2 * st.recoil), gain = 1 - Math.exp(-7 * dt);
      this.yTrim = clamp(this.yTrim + ey * gain, -0.9, 0.9); this.pTrim = clamp(this.pTrim + ep * gain, -0.8, 0.8);
    }
  }

  /** Where a shot leaves the gun: out in front of the hand along `aim`. */
  muzzle(aim, out = new THREE.Vector3()) {
    return out.copy(this.hand).addScaledVector(aim, 0.42);
  }
}
