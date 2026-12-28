// Shooting out of a car or off a motorbike. Holding the right mouse button (aim down sights) swaps the baked seated driver for Calvin himself, posed bone by
// bone, and blends smoothly (about half a second, eased at both ends, each part of the body on its own overlapping curve) from sitting at the wheel to
// leaning out and aiming:
//   - the gun is held in ONE hand, arm out straight, and the other hand never leaves the steering wheel (the handlebar on a bike): it is kept there by
//     two-bone IK however far the shoulders turn, and only lets go to help with a reload;
//   - in a car the glass goes down and he puts the gun arm out over the sill, his shoulders turned to the window and his head inside (a head and shoulders do
//     not fit through these windows without going through the door); aiming to the right he holds the gun inside, short of the windscreen (seatfit.js has the room);
//   - on a bike he sits up off the tank and twists round at the waist, the pelvis following the spine, the legs staying clamped on the machine;
//   - on a bike the arm is trimmed every frame so the barrel really points where the camera does; in a car the hand is put where there is room for it, turned that way;
//   - the weapon rig (weaponrig.js) puts the gun in his hand, so the recoil, the flash, the casings and the reload all work exactly as on foot.
// Shots can only be fired once the pose has arrived (combat.js asks `ready`), and the pose carries on following the car, the lean of a bike and the hop of a
// wreck because it is placed from the baked rider's own matrix.
import * as THREE from 'three';
import { angleWrap, clamp } from './util.js';
import { reachHand, reachFoot } from './humans.js';
import { AtWheel, barOut } from './atwheel.js';
import { seatFit, seatLegs, holdBar, SADDLE, peg } from './seatfit.js';

const lerp = (a, b, t) => a + (b - a) * t;
const sm = (u) => { u = clamp(u, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); }; // smootherstep: no jerk at either end

// how he sits when nobody is aiming: the same pose the baked seated figure has (humans.js SEATED), and the riding pose of a bike
const CAR = { Spine: [-0.07, 0, 0], Chest: [0, 0, 0], Head: [0, 0, 0], LeftUpperArm: [-0.85, -0.12, 0.08], RightUpperArm: [-0.85, 0.12, -0.08], LeftForearm: [-0.55, 0, 0], RightForearm: [-0.55, 0, 0], LeftHand: [0, 0, 0], RightHand: [0, 0, 0], LeftThigh: [-1.45, 0, 0.05], RightThigh: [-1.45, 0, -0.05], LeftShin: [0.75, 0, 0], RightShin: [0.75, 0, 0], LeftFoot: [0, 0, 0], RightFoot: [0, 0, 0] };
const BIKE = { Spine: [0.32, 0, 0], Chest: [0.1, 0, 0], Head: [-0.3, 0, 0], LeftUpperArm: [-1.2, 0, 0.3], RightUpperArm: [-1.2, 0, -0.3], LeftForearm: [-0.45, 0, 0], RightForearm: [-0.45, 0, 0], LeftHand: [0, 0, 0], RightHand: [0, 0, 0], LeftThigh: [-1.2, 0, 0.32], RightThigh: [-1.2, 0, -0.32], LeftShin: [1.15, 0, 0], RightShin: [1.15, 0, 0], LeftFoot: [0, 0, 0], RightFoot: [0, 0, 0] };
const POLE_L = new THREE.Vector3(0.9, -0.8, -0.25), POLE_R = new THREE.Vector3(-0.9, -0.8, -0.25); // where the elbows bend to (x left, y up, z forward)
const KNEE_L = new THREE.Vector3(1.05, 0.15, 1), KNEE_R = new THREE.Vector3(-1.05, 0.15, 1);       // and the knees (out and forward), as when the rider was baked
const bikeBase = (seat) => seat.userData.base ??= { ...BIKE, Spine: [seat.userData.pose.spine, 0, 0], Chest: [seat.userData.pose.chest, 0, 0], Head: [seat.userData.pose.head, 0, 0] };

const _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _g = new THREE.Matrix4(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _a = new THREE.Vector3();
const _r = new THREE.Vector3(), _hq = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _e = new THREE.Euler();
const _d1 = new THREE.Vector3(), _d2 = new THREE.Vector3(), _h1 = new THREE.Vector3(), _h2 = new THREE.Vector3(), _h3 = new THREE.Vector3(), _pole = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _inv = new THREE.Matrix4();
const GUN = 0.3;     // from his wrist to the end of a pistol's barrel (m)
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
    if (car) { car.peek = 0; this.pane(car, 0); } this.out = 1;
    p.human.seated = false; p.human.frame = p.human.wheel = null;
    const h = p.human.group; h.scale.set(1, 1, 1); h.rotation.set(0, p.heading, 0); // the on-foot code takes over placing him
  }

  /** The glass of the driver's door, wound down by `k` (0 shut .. 1 gone into the door). */
  pane(car, k) {
    const d = car.door?.pivot; if (!d) return;
    d.traverse((o) => { if (o.isMesh && [].concat(o.material)[0].transparent) { const y = o.userData.shut ??= o.position.y; o.position.y = y - 0.42 * k; o.scale.y = k > 0.97 ? 0.001 : 1; } });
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
      if (this.on) this.release(); car.peek = 0; this.pane(car, 0); return;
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
    if (!bike) this.out = this.rel > -0.15 && this.rel < 2.7 ? 1 : this.rel < -0.35 ? -1 : this.out ?? 1;   // (out of his own window, or inside)
    const sideTarget = bike ? clamp(0.4 + this.rel * 2.2, -1, 1) : this.out;
    this.sideK += (sideTarget - this.sideK) * (1 - Math.exp(-6 * dt));
    this.reload += ((st.reloading ? 1 : 0) - this.reload) * (1 - Math.exp(-9 * dt));
    w.reload = this.reload;

    // the move, in overlapping stages: the gun arm comes up, the shoulders turn, then he leans out
    const t = this.t, back = bike ? 0 : this.reload, raise = sm(t / 0.62), turn = sm((t - 0.04) / 0.76) * (1 - 0.92 * back), lean = bike ? 0 : sm((t - 0.16) / 0.84) * (1 - back), s = this.sideK;   // (to load it he comes back in and sits square in the seat: his elbows would go through the door)
    // the turn is shared out the way a body does it: the pelvis a little, the spine as far as it goes (about 70 degrees), the gun arm the rest of the way
    // (the left hand is on the wheel, so he can turn further to the right, across the wheel, than to the left, away from it)
    const wo = bike ? 0 : sm(s), Rt = clamp(lerp(this.rel, clamp(0.75 + this.rel * 0.35, 0.6, 1.3), wo), -2.6, 2.6) * turn, pelvis = clamp(Rt * 0.3, -0.5, 0.5), twist = clamp(Rt - pelvis, -1.15, 0.7);
    const reach = clamp(Rt - pelvis - twist, -1.2, 1.25);
    const pitch = rig.pitch, roll = -s * lean * (s > 0 ? 0.16 : 0.1);                 // negative roll leans towards +x, the car's left
    const spineX = lerp(base.Spine[0], bike ? 0.1 : 0.08, raise);
    const rl = this.reload, breath = Math.sin(performance.now() * 0.0017) * 0.012 * raise;
    const set = (name, x, y, z) => b[name].rotation.set(x, y, z);
    const mix = (name, ax, ay, az) => { const r = base[name]; set(name, lerp(r[0], ax, raise), lerp(r[1], ay, raise), lerp(r[2], az, raise)); };
    for (const n of Object.keys(base)) set(n, base[n][0], base[n][1], base[n][2]);
    b.Hips.rotation.set(0, pelvis, 0); // (the legs are put back on the pedals / pegs by IK below)
    set('Spine', spineX + breath, twist * 0.4, roll);
    set('Chest', lerp(base.Chest[0], 0, raise) - st.recoil * 0.07 + breath * 0.6, twist * 0.6, 0);
    set('Head', lerp(base.Head[0], pitch * 0.6, raise) + rl * 0.28, bike ? clamp(reach * 0.4, -0.5, 0.5) * 0.7 : clamp(this.rel - pelvis - twist, -0.9, 0.9) * raise * (1 - rl), -roll * 0.7); // the head stays upright over the leaning body
    // the gun arm: out straight, one-handed; the trim keeps the barrel on the line of sight
    mix('RightUpperArm', -1.55 + pitch - this.pTrim - st.recoil * 0.2, 0.3 + reach + this.yTrim, 0);
    mix('RightForearm', 0, 0, 0);
    mix('RightHand', 0, 0, 0);
    // the other arm is only a starting point: the IK below puts the hand on the wheel
    if (rl > 0.001) { // reloading: the gun comes in to the chest, muzzle up (the left hand is placed by weaponrig.js)
      const q = (name, x, y, z) => { const r = b[name].rotation; r.set(lerp(r.x, x, rl), lerp(r.y, y, rl), lerp(r.z, z, rl)); };
      q('RightUpperArm', -0.62 + pitch * 0.3, 0.2, -0.04); q('RightForearm', -1.2, 0, 0); q('RightHand', -0.35, 0, 0); q('LeftUpperArm', -0.65, -0.75, 0); q('LeftForearm', -1.2, 0, 0);
    }
    const fit = bike ? null : seatFit(car), sit = bike && SADDLE[car.model]; b.Hips.position.y = 0.96 + (fit?.up || 0) + (sit ? sit[0] : 0); if (sit) b.Hips.position.z = sit[1]; else if (fit) b.Hips.position.z = fit.fwd;

    // placed on the baked rider's own matrix (so it follows the car's body, the lean of a bike, a wreck's hop), nudged towards the window he leans out of
    const seat = car.seat.children[0];
    if (seat) {
      seat.updateWorldMatrix(true, false);
      _g.copy(seat.matrixWorld); // the seat as it is: the wheel and the grips are fixed to this, whatever he does
      const k = seat.scale.x || 1, ox = bike ? 0 : (s > 0 ? 0.08 * s : (fit ? fit.slide : 0.12) * s) * lean, oy = 0; // (a short slide: the left hand is on the wheel)
      _m.copy(_g).multiply(_t.makeTranslation(ox / k, oy / k, 0));
      _m.decompose(human.group.position, human.group.quaternion, human.group.scale);
      human.group.updateMatrixWorld(true);

      // the off hand stays on the wheel (or the left grip); on a bike the gun hand starts on the right grip and lets go as the arm comes up
      const grip = bike && car.seat.userData.grip; // (humans.js rideDriver: the real grips of this bike, turned with the bars)
      const [left, right] = grip ? grip(car.steerAngle).map((a) => new THREE.Vector3().fromArray(a)) : hands;
      const feet = bike && car.seat.userData.feet ? [0, 1].map((s) => peg(car, s, new THREE.Vector3())) : [hands[2], hands[3]];
      const live = this.sitting && car.helm ? this.sitter : null;         // (his left hand goes on turning the real wheel)
      human.wheel = live ? [1 - rl, 0] : null;
      if (live) live.grasp(human, car, 0, _a, _hq); else _a.copy(left).applyMatrix4(_g);
      let miss = grip ? holdBar(human, 0, _a, barOut(0, car, _g), POLE_L, 1 - rl) : reachHand(human, 1, _a, POLE_L, 1 - rl);
      if (miss > 0.01 && rl < 0.5) { // out of reach after the turn: the body shifts towards the wheel (a hand never lets go of it in mid-air)
        b.LeftUpperArm.getWorldPosition(_s);
        human.group.position.addScaledVector(_s.sub(_a).normalize(), -Math.min(miss, 0.16));
        human.group.updateMatrixWorld(true);
        if (grip) holdBar(human, 0, _a, barOut(0, car, _g), POLE_L, 1 - rl); else reachHand(human, 1, _a, POLE_L, 1 - rl);
      }
      if (live && rl < 0.5) { b.LeftHand.parent.updateWorldMatrix(true, false); b.LeftHand.parent.matrixWorld.decompose(_s, _pq, _v); b.LeftHand.quaternion.copy(_pq.invert().multiply(_hq)); }
      if (bike && raise < 0.999) holdBar(human, 1, _r.copy(right).applyMatrix4(_g), barOut(1, car, _g), POLE_R, 1 - raise);
      if (!bike && fit) this.gunHand(human, fit, k, wo * lean, raise * (1 - rl), st.recoil);
      if (!bike) this.pane(car, clamp(this.t * 1.6, 0, 1) * wo * (1 - rl));
      // the feet stay on the pedals / pegs however the hips turn and slide
      if (fit) seatLegs(human, fit, _g); else {
        reachFoot(human, 1, _a.copy(feet[0]).applyMatrix4(_g), KNEE_L, 1);
        reachFoot(human, -1, _s.copy(feet[1]).applyMatrix4(_g), KNEE_R, 1);
      }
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
    if (raise > 0.7 && (bike || !fit)) {
      b.RightUpperArm.getWorldPosition(_s);
      _v.copy(this.hand).sub(_s);
      const hy = Math.atan2(_v.x, _v.z), hp = Math.atan2(_v.y, Math.hypot(_v.x, _v.z));
      const ey = angleWrap(rig.yaw - hy), ep = -pitch - (hp - 0.2 * st.recoil), gain = 1 - Math.exp(-7 * dt);
      this.yTrim = clamp(this.yTrim + ey * gain, -0.9, 0.9); this.pTrim = clamp(this.pTrim + ep * gain, -0.8, 0.8);
    }
  }

  /**
   * The gun hand in a car: out over the sill of his window (`out` 0..1), or inside, no further ahead than the windscreen leaves room for the barrel; turned so
   * that the barrel points where the camera does. `_g`: the seat.
   */
  gunHand(human, fit, k, out, weight, recoil) {
    if (weight < 0.002) return;
    const b = human.bones, W = fit.win, rig = this.g.rig, cp = Math.cos(rig.pitch), D = _d1.set(Math.sin(rig.yaw) * cp, -Math.sin(rig.pitch) + recoil * 0.12, Math.cos(rig.yaw) * cp).normalize();
    _inv.copy(_g).invert(); const d = _d2.copy(D).transformDirection(_inv), S = b.RightUpperArm.getWorldPosition(_s).applyMatrix4(_inv);   // (in the seat's space)
    const far = Math.min(0.5, d.z > 0.05 ? Math.max(0.16, (W.screen - GUN - S.z) / d.z) : 0.5), I = _h1.copy(S).addScaledVector(d, far); I.y = Math.max(I.y, S.y + 0.02);
    const O = _h2.set(W.x + 0.13, Math.max(W.sill + 0.13, S.y + 0.06) + Math.max(0, d.y) * 0.1, W.z).addScaledVector(d, 0.08 - recoil * 0.03), C = _h3.set(0.24, W.sill + 0.14, W.z);
    const u = out, v = 1 - u, H = I.multiplyScalar(v * v).addScaledVector(C, 2 * u * v).addScaledVector(O, u * u).applyMatrix4(_g);
    reachHand(human, -1, H, _pole.set(lerp(-0.7, 0.5, u), lerp(-0.8, 0.35, u), lerp(-0.2, -0.6, u)), weight);
    _x.set(0, 1, 0).transformDirection(_g); _z.copy(_x).addScaledVector(D, -_x.dot(D)).normalize(); _y.copy(D).negate(); _x.crossVectors(_y, _z);
    b.RightHand.parent.updateWorldMatrix(true, false); b.RightHand.parent.matrixWorld.decompose(_v, _pq, _a);
    b.RightHand.quaternion.slerp(_pq.invert().multiply(_q1.setFromRotationMatrix(_inv.makeBasis(_x, _y, _z))), weight);
  }

  /** Where a shot leaves the gun: out in front of the hand along `aim`. */
  muzzle(aim, out = new THREE.Vector3()) {
    return out.copy(this.hand).addScaledVector(aim, 0.42);
  }
}
