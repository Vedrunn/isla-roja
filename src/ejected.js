// Drivers pulled out of the car you take. One body from the moment you press the key to the moment he runs: the baked figure in the seat is gone for
// good (car.slumped is cleared, so a man shot dead at the wheel does not reappear there), and this live figure takes his place in the seat.
//
// He waits there, scared (or slumped, if he is dead), while you walk to the door. Only when you are at the door does it happen: the door is yanked open, your
// hand takes him by the collar (two-bone IK on your arm), you haul him across the seat and over the sill, shove him away, and he drops into the road, lies
// stunned and then gets up: a civilian runs for it, a police officer climbs to his feet and goes for you (he becomes a regular officer, see officers.js).
// A car that is already rolling cannot be walked up to: there he is simply thrown out as you jump in (the same fall, without your hand on him).
//
// Everything he does is a short list of keyframes (the pose of the thirteen limb bones plus where the hips are and how the body is tipped) played through
// monotone cubic splines, so there are no jumps between poses; the key before a landing is a hard corner, so he arrives with a thump.
import * as THREE from 'three';
import { createHuman, reachHand } from './humans.js';
import { clip, newFrame, copyFrame, mixFrame, poseBones } from './clips.js';
import { facing, SEAT_Y } from './calvinacts.js';
import { circleContacts } from './world.js';
import { ground } from './ground.js';
import { surface } from './fx.js';
import { clamp, dist, angleWrap, lerp } from './util.js';
import { LegRoom } from './legroom.js';

const HIP = 0.96;      // standing hip height (rig.js)
const LIE = 0.2;       // hip height when lying on the road
const HP = Math.PI / 2;
const tmp = [];
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- keyframes
// A channel vector: the root (X out of the car's left side and Z forward, both from the seat, in the car's own frame; y the hip height above the road; the body's
// roll about its own forward axis (negative: tipped towards its left, the way he falls out of the door), pitch, yaw from the car's heading, and size) and then
// three Euler angles for each of the thirteen bones.
const BONES = ['Spine', 'Chest', 'Head', 'LeftUpperArm', 'RightUpperArm', 'LeftForearm', 'RightForearm', 'LeftThigh', 'RightThigh', 'LeftShin', 'RightShin', 'LeftFoot', 'RightFoot'];
const R = { X: 0, Z: 1, y: 2, roll: 3, pitch: 4, yaw: 5, k: 6 }, NR = 7, NCH = NR + BONES.length * 3;
const BI = Object.fromEntries(BONES.map((n, i) => [n, i]));

/** Builds a keyframe list. Channels left out of a key keep their last value. imp: a hard corner (a landing, a grab). */
class Keys {
  constructor(v) { this.cur = Float32Array.from(v); this.list = []; this.push(0, 0); }
  push(t, imp) { this.list.push({ t, v: Float32Array.from(this.cur), imp }); }
  at(t, root = {}, pose = {}, imp = 0) {
    for (const [k, v] of Object.entries(root)) this.cur[R[k]] = v;
    for (const [n, a] of Object.entries(pose)) { const i = NR + BI[n] * 3; this.cur[i] = a[0]; this.cur[i + 1] = a[1]; this.cur[i + 2] = a[2]; }
    this.push(t, imp); return this;
  }
}
class Track {
  constructor(list) {
    const n = (this.n = list.length);
    this.t = list.map((k) => k.t); this.v = list.map((k) => k.v); this.end = this.t[n - 1];
    this.mL = list.map(() => new Float32Array(NCH)); this.mR = list.map(() => new Float32Array(NCH));
    for (let i = 0; i < n; i++) for (let c = 0; c < NCH; c++) {
      const v = this.v[i][c], d0 = i > 0 ? (v - this.v[i - 1][c]) / (this.t[i] - this.t[i - 1]) : null, d1 = i < n - 1 ? (this.v[i + 1][c] - v) / (this.t[i + 1] - this.t[i]) : null;
      let l, r;
      if (d0 === null) l = r = d1 ?? 0; else if (d1 === null) l = r = 0;
      else if (list[i].imp) { l = d0; r = d1; }                               // a landing: the slope changes at once
      else l = r = d0 * d1 <= 0 ? 0 : (2 * d0 * d1) / (d0 + d1);              // monotone: never overshoots a key
      this.mL[i][c] = l; this.mR[i][c] = r;
    }
  }
  sample(t, out) {
    t = clamp(t, 0, this.end);
    let i = 0; while (i < this.n - 2 && t >= this.t[i + 1]) i++;
    const dt = this.t[i + 1] - this.t[i], u = dt > 0 ? (t - this.t[i]) / dt : 1, u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    for (let c = 0; c < NCH; c++) out[c] = h00 * this.v[i][c] + h10 * dt * this.mR[i][c] + h01 * this.v[i + 1][c] + h11 * dt * this.mL[i + 1][c];
    return out;
  }
}
/** A channel vector from a root and a pose (bones not listed are straight). */
function vec(root, pose) {
  const v = new Float32Array(NCH);
  for (const [k, x] of Object.entries(root)) v[R[k]] = x;
  for (const [n, a] of Object.entries(pose)) { const i = NR + BI[n] * 3; v[i] = a[0]; v[i + 1] = a[1]; v[i + 2] = a[2]; }
  return v;
}
function mixInto(out, a, b, k) { for (let c = 0; c < NCH; c++) out[c] = a[c] + (b[c] - a[c]) * k; return out; }

// ---------------------------------------------------------------- poses (bone rotations [x, y, z]: x swings a limb forward (arms and thighs: negative) and bends knees and elbows)
const SEAT = {
  LeftThigh: [-1.45, 0, 0.05], RightThigh: [-1.45, 0, -0.05], LeftShin: [0.75, 0, 0], RightShin: [0.75, 0, 0], Spine: [-0.07, 0, 0],
  LeftUpperArm: [-0.85, -0.12, 0.08], RightUpperArm: [-0.85, 0.12, -0.08], LeftForearm: [-0.55, 0, 0], RightForearm: [-0.55, 0, 0],
};
// scared: shrunk back into the seat, hands up in front of his face, looking at the man at the door
const AFRAID = {
  ...SEAT, Spine: [-0.14, 0, 0], Chest: [-0.04, 0, 0], Head: [0.04, 0.5, 0.06],
  LeftUpperArm: [-1.5, 0.3, 0.5], RightUpperArm: [-1.45, -0.3, -0.45], LeftForearm: [-1.25, 0, 0], RightForearm: [-1.3, 0, 0],
};
// dead at the wheel: folded forward over it, arms hanging
const SLUMP = {
  ...SEAT, Spine: [0.5, 0, 0], Chest: [0.12, 0, 0], Head: [0.38, 0.1, 0.06],
  LeftUpperArm: [-0.4, 0, 0.18], RightUpperArm: [-0.5, 0, -0.18], LeftForearm: [-0.7, 0, 0], RightForearm: [-0.8, 0, 0],
};
const FLUNG = { LeftUpperArm: [-0.7, 0, 1.25], RightUpperArm: [-0.5, 0, -1.25], LeftForearm: [-0.4, 0, 0], RightForearm: [-0.5, 0, 0] };
const TRAIL = { LeftThigh: [-0.2, 0, 0.25], RightThigh: [-0.45, 0, -0.1], LeftShin: [0.45, 0, 0], RightShin: [0.8, 0, 0] };
const LYING = { // stunned on the road, on his side
  LeftUpperArm: [-0.2, 0, 1.15], RightUpperArm: [0.15, 0, -0.8], LeftForearm: [-0.4, 0, 0], RightForearm: [-0.9, 0, 0],
  LeftThigh: [-0.55, 0, 0.18], RightThigh: [-0.95, 0, -0.14], LeftShin: [0.6, 0, 0], RightShin: [1.1, 0, 0], Spine: [0.1, 0, 0], Head: [-0.15, 0.5, 0.2],
};
const LIMP = { // dead on the road
  LeftUpperArm: [0.1, 0, 0.4], RightUpperArm: [0.05, 0, -0.5], LeftForearm: [-0.3, 0, 0], RightForearm: [-0.35, 0, 0],
  LeftThigh: [-0.1, 0, 0.25], RightThigh: [-0.4, 0, -0.2], LeftShin: [0.15, 0, 0], RightShin: [0.5, 0, 0], Spine: [0.05, 0, 0], Head: [-0.2, 0.55, 0.15],
};
const STAND = { Spine: [0, 0, 0], Chest: [0, 0, 0], Head: [0, 0, 0], LeftUpperArm: [0, 0, 0.06], RightUpperArm: [0, 0, -0.06], LeftForearm: [-0.14, 0, 0], RightForearm: [-0.14, 0, 0], LeftThigh: [0, 0, 0], RightThigh: [0, 0, 0], LeftShin: [0, 0, 0], RightShin: [0, 0, 0], LeftFoot: [0, 0, 0], RightFoot: [0, 0, 0] };
const SEAT_V = vec({ X: 0, Z: 0, y: 0, k: 0.95 }, SEAT);

// ---------------------------------------------------------------- the fall out of the car
// Times are in seconds from the moment you take hold (multiplied by `sc`, slower for a dead weight); his hips are at (X, Z) from where he sat, in the car's frame:
// grab 0.2 (your hand closes on his collar), haul to 0.95 (across the seat, over the sill), release at REL (a shove), he lands at LAND.
const REL = 1.0, LAND = 1.46, GRAB = 0.2;
/** `from`: where the pose is now (the scared pose at the seat). Returns the track; its last key is the lying man. */
function fallKeys(from, y0, dead, sc) {
  const K = new Keys(from), T = (t) => t * sc;
  if (!dead) {
    // grabbed by the collar: jerked sideways, head back, one hand clawing at your wrist, the other still on the wheel
    K.at(T(0.2), { roll: -0.14, yaw: 0.3, Z: -0.04, y: y0 }, { Spine: [0.12, 0, 0], Head: [-0.12, 0.55, 0.1], LeftUpperArm: [-1.2, 0.15, 0.95], LeftForearm: [-0.5, 0, 0], RightUpperArm: [-1.0, -0.2, -0.5], RightForearm: [-1.0, 0, 0] }, 1);
    // dragged across the seat: up off it, turning towards the door, the knees swinging out
    K.at(T(0.52), { X: 0.28, Z: -0.1, y: y0 + 0.07, roll: -0.42, pitch: 0.1, yaw: 0.8, k: 0.98 }, { Spine: [0.25, 0, 0], Head: [0.05, 0.4, 0.15], LeftUpperArm: [-0.8, 0.1, 1.0], RightUpperArm: [-0.7, -0.1, -0.3], LeftForearm: [-0.4, 0, 0], RightForearm: [-0.6, 0, 0], LeftThigh: [-1.25, 0, 0.45], RightThigh: [-1.4, 0, -0.1], LeftShin: [0.9, 0, 0], RightShin: [0.85, 0, 0] });
    // over the sill: hips past the door line, the legs still catching on it
    K.at(T(0.82), { X: 0.78, Z: -0.18, y: y0 + 0.02, roll: -0.74, pitch: 0.16, yaw: 1.1, k: 1 }, { Spine: [0.3, 0, 0], Head: [0.1, 0.2, 0.1], LeftThigh: [-0.95, 0, 0.5], RightThigh: [-1.15, 0, 0.1], LeftShin: [1.0, 0, 0], RightShin: [0.95, 0, 0], LeftUpperArm: [-0.5, 0, 0.8], RightUpperArm: [-0.5, 0, -0.6] });
    // let go: the shove sends him stumbling away, arms out, turning as he goes
    K.at(T(REL), { X: 1.02, Z: -0.05, y: y0 - 0.06, roll: -0.95, pitch: 0.15, yaw: 0.8 }, { ...FLUNG, LeftThigh: [-0.6, 0, 0.35], RightThigh: [-0.8, 0, 0.05], LeftShin: [0.7, 0, 0], RightShin: [0.7, 0, 0], Head: [-0.2, 0.2, 0.1] });
    K.at(T(1.24), { X: 1.55, Z: 0.14, y: 0.45, roll: -1.3, pitch: 0.1, yaw: 0.35 }, { ...FLUNG, ...TRAIL, Spine: [0.2, 0, 0], Head: [-0.25, 0.3, 0.1] });
    K.at(T(LAND), { X: 2.0, Z: 0.28, y: LIE + 0.04, roll: -HP, pitch: 0, yaw: -0.2 }, { ...LYING, LeftThigh: [-0.8, 0, 0.3], RightThigh: [-0.5, 0, -0.1], LeftUpperArm: [-0.9, 0, 1.1] }, 1);       // the thump
    K.at(T(LAND + 0.2), { X: 2.05, Z: 0.3, y: LIE + 0.07, roll: -HP + 0.06, yaw: -0.2 }, { ...LYING, Head: [-0.25, 0.5, 0.2] });                                                                       // a small bounce
    K.at(T(LAND + 0.45), { y: LIE, roll: -HP }, LYING);
  } else {
    // a dead weight: nothing resists, the head lolls and the arms and legs go wherever he is dragged
    K.at(T(0.2), { roll: -0.08, pitch: 0.05, Z: 0.05, y: y0 - 0.02 }, { Spine: [0.4, 0, 0], Head: [0.2, 0.3, 0.1], LeftUpperArm: [-0.55, 0, 0.3], RightUpperArm: [-0.55, 0, -0.25] }, 1);
    K.at(T(0.52), { X: 0.26, Z: -0.05, y: y0 + 0.04, roll: -0.45, pitch: 0.12, yaw: 0.75, k: 0.98 }, { Spine: [0.3, 0, 0], Head: [0.3, 0.2, 0.3], LeftUpperArm: [-0.2, 0, 0.5], RightUpperArm: [-0.3, 0, -0.35], LeftForearm: [-0.5, 0, 0], RightForearm: [-0.6, 0, 0], LeftThigh: [-1.3, 0, 0.3], RightThigh: [-1.4, 0, -0.1], LeftShin: [0.8, 0, 0], RightShin: [0.8, 0, 0] });
    K.at(T(0.82), { X: 0.75, Z: -0.12, y: y0 + 0.0, roll: -0.8, pitch: 0.16, yaw: 1.05, k: 1 }, { Spine: [0.2, 0, 0], Head: [0.3, 0.1, 0.4], LeftThigh: [-0.8, 0, 0.35], RightThigh: [-1.0, 0, 0.05], LeftShin: [0.9, 0, 0], RightShin: [0.85, 0, 0], LeftUpperArm: [0.0, 0, 0.6], RightUpperArm: [-0.1, 0, -0.5] });
    K.at(T(REL), { X: 1.0, Z: 0.0, y: y0 - 0.08, roll: -1.0, pitch: 0.1, yaw: 0.7 }, { ...LIMP, Head: [0.1, 0.3, 0.4], LeftThigh: [-0.5, 0, 0.3], RightThigh: [-0.7, 0, 0.0], LeftShin: [0.5, 0, 0], RightShin: [0.6, 0, 0] });
    K.at(T(1.24), { X: 1.4, Z: 0.12, y: 0.42, roll: -1.33, pitch: 0.05, yaw: 0.3 }, { ...LIMP, Head: [-0.1, 0.4, 0.3] });
    K.at(T(LAND), { X: 1.9, Z: 0.28, y: LIE + 0.02, roll: -HP, pitch: 0, yaw: -0.2 }, { ...LIMP }, 1);
    K.at(T(LAND + 0.3), { X: 1.92, Z: 0.3, y: LIE }, LIMP);
  }
  return new Track(K.list);
}
/** Getting up from the road: onto an elbow, sitting, a knee, standing. */
function riseKeys(from) {
  const K = new Keys(from), x0 = from[R.X], z0 = from[R.Z];
  K.at(0.5, { roll: -0.95, pitch: -0.12, y: 0.27 }, { Spine: [0.35, 0, 0], Head: [0, 0.2, 0], LeftThigh: [-1.2, 0, 0.2], RightThigh: [-1.0, 0, -0.2], LeftShin: [1.1, 0, 0], RightShin: [1.0, 0, 0], LeftUpperArm: [-0.3, 0, 0.9], RightUpperArm: [-0.9, 0, -0.5], LeftForearm: [-0.4, 0, 0], RightForearm: [-0.6, 0, 0] });
  K.at(0.95, { roll: -0.15, pitch: -0.08, y: 0.22, X: x0 + 0.03 }, { Spine: [0.4, 0, 0], Head: [0.1, 0, 0], LeftThigh: [-1.5, 0, 0.1], RightThigh: [-1.5, 0, -0.1], LeftShin: [0.3, 0, 0], RightShin: [0.35, 0, 0], LeftUpperArm: [-0.4, 0, 0.5], RightUpperArm: [-0.6, 0, -0.5] });
  K.at(1.4, { roll: 0, pitch: 0.25, y: 0.58, X: x0 + 0.05, Z: z0 + 0.12 }, { Spine: [0.5, 0, 0], Head: [0.1, 0, 0], LeftThigh: [-1.9, 0, 0.1], RightThigh: [-1.6, 0, -0.1], LeftShin: [1.9, 0, 0], RightShin: [1.7, 0, 0], LeftUpperArm: [-0.3, 0, 0.3], RightUpperArm: [-0.5, 0, -0.3] });
  K.at(1.8, { roll: 0, pitch: 0, y: HIP, X: x0 + 0.06, Z: z0 + 0.2 }, STAND);
  return new Track(K.list);
}

// ---------------------------------------------------------------- the man who pulls
// [time, step towards the car (m), lean (0 upright .. 0.5 over the sill), grip on the collar, facing the driver, step back along the car (m)], in seconds from the
// grab like the fall above
const PULL = [
  [0, 0, 0, 0, 0, 0],
  [0.2, 0.28, 0.45, 1, 1, 0],    // stepped in, leaning over, his hand on the collar
  [0.38, 0.28, 0.42, 1, 1, 0],
  [0.8, -0.1, -0.25, 1, 1, 0],   // hauling: leaning back, a step back
  [0.98, 0.12, 0.3, 1, 1, 0.12], // the shove: and a step back along the car, to give the man room to land
  [1.12, 0.1, 0.2, 0, 1, 0.4],   // let go
  [1.35, 0.04, 0.1, 0, 1, 0.4],
  [1.6, 0, 0, 0, 0, 0],          // back on his feet at the door
];
function pullAt(u) {
  const out = [0, 0, 0, 0, 0];
  if (u >= PULL.at(-1)[0]) return null;
  let i = 0; while (i < PULL.length - 2 && u >= PULL[i + 1][0]) i++;
  const a = PULL[i], b = PULL[i + 1], k = smooth((u - a[0]) / (b[0] - a[0]));
  for (let c = 0; c < 5; c++) out[c] = a[c + 1] + (b[c + 1] - a[c + 1]) * k;
  return out;
}
const _target = new THREE.Vector3(), _pole = new THREE.Vector3();

export class Ejected {
  constructor(g) { this.g = g; this.list = []; }

  /**
   * `car`'s driver comes out of his seat (the figure baked into the car is gone for good: it stays hidden, and a man shot dead at the wheel is no longer
   * slumped over it). { dead } for a driver who was shot at the wheel: limp, he does not get up. { wait } when the player has to walk to the door first:
   * he sits there scared until `arrive()` is called (the player is at the door). Without it he is pulled out at once, as the player jumps into a rolling car.
   * Returns the new figure (or null when the car has no visible driver).
   */
  eject(car, { dead = false, wait = false, acted = false } = {}) {
    const seat = car.seat, body = seat?.children[0];
    if (!body) return null;
    const look = seat.userData.look || 'civ0', cop = look.startsWith('police');
    const at = this.seatAt(car);
    car.slumped = false; body.rotation.x = 0;
    const h = createHuman(look, 1), wrap = new THREE.Group();
    h.group.position.y = -HIP; wrap.add(h.group); this.g.scene.add(wrap);
    const rest = Float32Array.from(SEAT_V); rest[R.y] = at.y;
    const e = {
      h, wrap, look, cop, dead, car, x: at.x, z: at.z, y: at.y, heading: car.heading, bx: at.x, bz: at.z, hd: car.heading, y0: at.y, attached: true,
      state: wait ? 'wait' : 'pull', t: 0, sc: dead ? 1.3 : 1, cur: rest, wait, go: !wait, walkIn: wait, solo: !wait, down: false, phase: Math.random() * 6,
      lieT: dead ? 26 : (cop ? 1.9 : 2.4) + Math.random() * 0.8, speed: 0, track: null, rise: null, dvx: 0, dvz: 0, grabbed: false,
    };
    if (dead) e.cur = Float32Array.from(this.restVec(e, SLUMP));    // (he was slumped over the wheel already: no sitting up first)
    if (clip('vic_a') && (acted || !wait)) e.act = { f: newFrame(), seat: newFrame(), vic: clip(dead ? 'vic_dead' : 'vic_a'), by: null };   // (his side of the Blender carjack; see actStep)
    this.list.push(e);
    if (!wait) this.startPull(e);
    this.apply(e, 0, e.cur);
    return e;
  }
  /** The player is at the door: from here it happens. */
  arrive(e) { if (e && e.state === 'wait') { e.go = true; e.walkIn = true; e.solo = false; } }
  /** The player has started pulling him out: `clipName` is his half of it, `by` the player's performance (deaths.js), whose clock they share. */
  seize(e, clipName, by) { if (!e?.act || e.state !== 'wait') return false; e.act.vic = clip(clipName); e.act.by = by; e.walkIn = true; e.solo = false; this.startPull(e); return true; }
  /** The player cannot get to the door (he is stuck): the man is thrown out as he gets in, without a hand on him. */
  release(e) { if (e && e.state === 'wait') { e.go = true; e.solo = true; this.g.doors.open(e.car, 1.1); } }
  /** The player has thought better of it before he laid a hand on him: he is the figure in the seat again. False if it is too late for that. */
  spare(e) {
    if (!e || e.gone) return false;
    if (e.state !== 'wait' && !(e.state === 'pull' && e.act && e.act.by && e.t < Math.min(e.act.vic.at('grab', 0), e.act.vic.at('hit', 99)))) return false;
    this.dispose(e); this.list = this.list.filter((x) => x !== e); return true;
  }
  /** Still busy getting out of the car (the player waits at the door for this to be over before he climbs in). */
  busy(e) { return !!e && !e.gone && (e.state === 'wait' || (e.state === 'pull' && e.t < e.tLand + 0.1)); }

  /** A man who has picked himself up after a fall (riders.js): he takes over `h` (a person standing at x, z) and runs from the player. */
  adopt(h, x, z, heading, look) {
    const wrap = new THREE.Group();
    h.group.position.set(0, -HIP, 0); h.group.quaternion.identity(); h.group.rotation.set(0, 0, 0); wrap.add(h.group); this.g.scene.add(wrap);
    const P = this.g.playerPos();
    const e = {
      h, wrap, look, cop: false, dead: false, x, z, y: HIP, heading, bx: x, bz: z, hd: heading, state: 'run', t: 0, car: null, down: false, attached: false,
      phase: Math.random() * 6, speed: 0, away: Math.atan2(x - P.x, z - P.z) + (Math.random() - 0.5) * 0.8, cur: vec({ y: HIP, k: 1 }, STAND), dvx: 0, dvz: 0,
    };
    this.list.push(e);
    this.apply(e, 0, e.cur);
    return e;
  }
  /** Where the driver's hips are: x, z, and the hip height above the ground. */
  seatAt(car) {
    const body = car.seat.children[0];
    body.updateWorldMatrix(true, false);
    const at = new THREE.Vector3().setFromMatrixPosition(body.matrixWorld);
    return { x: at.x, z: at.z, y: at.y + HIP * (body.scale.y || 1) - ground.y(at.x, at.z) };
  }

  clear() { for (const e of this.list) this.dispose(e); this.list = []; }
  dispose(e) { this.g.scene.remove(e.wrap); e.h.mesh.skeleton.dispose(); e.gone = true; }

  /** Take hold of him: from his scared (or slumped) pose he is hauled out of the seat. */
  startPull(e) {
    e.state = 'pull'; e.t = 0; e.grabbed = false; e.landed = false;
    e.track = fallKeys(e.cur, e.y0, e.dead, e.sc);
    e.tRel = REL * e.sc; e.tLand = LAND * e.sc;
    if (e.act) { if (e.solo) e.t = e.act.vic.at('grab', 1) - 0.05; e.tRel = e.act.vic.at('release'); e.tLand = e.act.vic.at('land'); return; }
    if (e.walkIn) this.g.doors.open(e.car, Infinity);       // yanked open as he reaches in (it stays open until the player has climbed in)
  }

  update(dt, P) {
    const P0 = this.g.player;
    const g = this.g;
    for (const e of this.list) {
      e.t += dt;
      const car = e.car;
      if (e.act && e.state !== 'run') { this.actStep(e, dt, P); continue; }
      if (e.state === 'wait') {
        this.follow(e);
        // scared to the bone: shrunk back, trembling, hands up; or slumped over the wheel if he is dead
        const k = e.dead ? 1 : smooth(e.t / 0.35), want = e.dead ? SLUMP : AFRAID, rest = this.restVec(e, want);
        mixInto(e.cur, SEAT_V, rest, k); e.cur[R.y] = lerp(e.y0, rest[R.y], k);
        if (!e.dead) { const s = Math.sin(e.t * 31) * 0.012 * k; e.cur[NR + BI.Head * 3] += s; e.cur[NR + BI.LeftUpperArm * 3] += s * 2; e.cur[NR + BI.RightUpperArm * 3] -= s * 2; }
        if (e.go) this.startPull(e);
        else if (e.t > 12) this.release(e);                 // (nobody came)
      }
      if (e.state === 'pull') {
        if (e.attached) this.follow(e);
        e.track.sample(e.t, e.cur);
        if (e.attached && e.t >= e.tRel) { e.attached = false; e.dvx = car.vx * 0.6; e.dvz = car.vz * 0.6; }
        if (!e.grabbed && e.t >= GRAB * e.sc) { e.grabbed = true; g.sound.punch?.(false); }
        if (!e.landed && e.t >= e.tLand) { e.landed = true; g.sound.punch?.(true); }
        if (e.t >= e.track.end) { e.state = 'lie'; e.t = 0; e.lieV = Float32Array.from(e.cur); }
      } else if (e.state === 'lie') {
        e.cur.set(e.lieV);
        if (!e.dead) { const b = Math.sin(e.t * 4.2) * 0.025, o = NR + BI.Chest * 3; e.cur[o] += b; e.cur[NR + BI.Spine * 3] += b * 0.6; e.cur[NR + BI.Head * 3 + 1] += Math.sin(e.t * 1.3) * 0.12; } // breathing, a groan
        if (e.t > e.lieT && !e.dead) { e.state = 'rise'; e.t = 0; e.rise = riseKeys(e.lieV); }
        if (e.dead && e.t > e.lieT) e.gone = true;
      } else if (e.state === 'rise') {
        e.rise.sample(e.t, e.cur);
        if (e.t >= e.rise.end) {
          e.y = HIP;
          if (e.cop) { // up on his feet with his gun: he is a regular officer from now on
            g.combat.officers.add(e.x, e.z, { mode: 'chase', look: e.look, heading: e.heading });
            e.gone = true;
          } else {
            e.state = 'run'; e.t = 0; e.speed = 0; e.bx = e.x; e.bz = e.z; e.hd = e.heading; e.attached = false;
            e.away = Math.atan2(e.x - P.x, e.z - P.z) + (Math.random() - 0.5) * 0.8;
          }
        }
      } else if (e.state === 'run') {
        const speed = 5.2 * smooth(e.t / 0.4);
        e.bx += Math.sin(e.away) * speed * dt; e.bz += Math.cos(e.away) * speed * dt;
        e.hd = e.hd + angleWrap(e.away - e.hd) * (1 - Math.exp(-9 * dt));
        e.speed = speed;
        if (e.t > 14 || dist(e.bx, e.bz, P.x, P.z) > 90) e.gone = true;
      }
      // once he is clear of the car he slides on a little, and is kept out of walls and out of the car that was taken
      if (!e.attached && e.state !== 'wait' && e.state !== 'run') {
        const k = Math.exp(-2.6 * dt); e.dvx *= k; e.dvz *= k; e.bx += e.dvx * dt; e.bz += e.dvz * dt;
      }
      if (!e.attached && e.state !== 'wait') for (const c of circleContacts(g.grid, e.x, e.z, 0.4, tmp)) { e.bx += c.nx * c.pen; e.bz += c.nz * c.pen; if (e.state === 'run') e.away = Math.atan2(c.nx, c.nz) + (Math.random() - 0.5); }
      if (car && !e.attached && e.state !== 'run' && e.state !== 'wait') { const d = car.distTo(e.x, e.z); if (d < 0.45) { e.bx += Math.cos(car.heading) * (0.45 - d); e.bz -= Math.sin(car.heading) * (0.45 - d); } }
      e.down = false;
      this.apply(e, dt, e.cur);
      if (e.state === 'pull' && !e.solo && e.walkIn) this.grab(e);
    }
    if (P0 && !P0.inCar && !g.dying) for (const e of this.list) if (!e.gone && !e.attached && e.h && (e.state === 'lie' || e.state === 'rise') && dist(e.x, e.z, P0.x, P0.z) < 1.6) (e.room ??= new LegRoom()).apart(P0.human, e.h, e.t);      // (Calvin's feet beside him, not in him)
    for (const e of this.list) if (e.gone && e.wrap.parent) this.dispose(e);
    this.list = this.list.filter((e) => !e.gone);
  }

  /** A named pose as a channel vector, at his seat. */
  restVec(e, pose) {
    const cache = (e.restCache ??= new Map());
    if (!cache.has(pose)) cache.set(pose, vec(pose === SLUMP ? { Z: 0.1, y: e.y0 - 0.03, k: 0.95 } : { roll: 0.06, y: e.y0, k: 0.95 }, pose));
    return cache.get(pose);
  }
  /**
   * One frame of a driver who is pulled out in the Blender clips (vic_*): scared in his seat, then his half of the struggle on the player's clock, down on the road,
   * a moment there, and up again. The clips are laid at the seat as it was when he left it.
   */
  actStep(e, dt, P) {
    const g = this.g, A = e.act, V = A.vic, f = A.f, car = e.car, tLie = V.at('lie', V.dur), up = V.meta.up;
    let lift = e.y0 - SEAT_Y, t = 0;
    if (e.state === 'wait') {
      this.follow(e);
      if (e.dead) V.sample(0, f); else { clip('vic_scared').sample(e.t, f); const s = clip('drive').sample(0, A.seat); if (e.t < 0.4) mixFrame(f, s, 1 - smooth(e.t / 0.4)); }
      if (e.go) this.startPull(e); else if (e.t > 14) this.release(e);
      copyFrame(A.seat, f);
    } else if (e.state === 'pull') {
      const by = A.by; if (by) { if (by.gone || by.lethal) A.by = null; else { e.pace = by.plan?.pace || 1; e.t = (by.tc + (by.stall > 0 ? 0 : dt)) * e.pace; } }
      if (!A.by) e.t += dt * ((e.pace || 1.3) - 1);         // (on his own: as fast as it was going)
      t = e.t; V.sample(t, f);
      const t0 = e.solo ? V.at('grab', 1) - 0.05 : 0; if (t - t0 < 0.3) mixFrame(f, A.seat, 1 - smooth((t - t0) / 0.3));
      if (e.attached) this.follow(e);
      if (e.attached && t >= e.tRel) { e.attached = false; e.dvx = car.vx * 0.6; e.dvz = car.vz * 0.6; }
      for (const ev of V.events) if (t >= ev.t && (e.evT ?? t0) < ev.t) this.actEvent(e, ev);
      e.evT = t;
      if (t >= tLie) { e.state = 'lie'; e.t = 0; }
    } else {
      const rise = e.state === 'rise'; t = rise ? up[0] + e.t : tLie; V.sample(t, f);
      if (e.state === 'lie') {
        if (!e.dead && e.t > e.lieT && up) { e.state = 'rise'; e.t = 0; }
        if (e.dead && e.t > e.lieT) e.gone = true;
      } else if (t >= Math.min(up[1] || V.dur, V.dur)) return this.actUp(e, P);
    }
    if (!e.attached) { // clear of the car he slides on a little; walls stop him
      const k = Math.exp(-2.6 * dt); e.dvx *= k; e.dvz *= k; e.bx += e.dvx * dt; e.bz += e.dvz * dt;
      if (e.state !== 'pull') for (const c of circleContacts(g.grid, e.x, e.z, 0.4, tmp)) { const m = Math.min(c.pen, 1.5 * dt); e.bx += c.nx * m; e.bz += c.nz * m; }
    }
    if (e.state !== 'wait') lift *= 1 - smooth((t - (e.tRel - 1)) / 1);               // (another car's seat is higher or lower: gone by the time he is out of it)
    if (e.state === 'lie' || e.state === 'rise') lift = 0;
    const { h, wrap } = e, cs = Math.cos(e.hd), sn = Math.sin(e.hd), X = f.hips[0], Z = f.hips[2], k = f.k || 1;
    e.lift = lift; e.x = e.bx + cs * X + sn * Z; e.z = e.bz - sn * X + cs * Z; e.y = f.hips[1] + lift; e.heading = e.hd + facing(f);
    const floor = e.attached ? ground.y(e.x, e.z) : surface.y(e.x, e.z); e.gy = e.gy === undefined ? floor : e.gy + (floor - e.gy) * (1 - Math.exp(-14 * dt));   // (in the car: its height; out of it: what he lies on)
    wrap.position.set(e.bx, e.gy, e.bz); wrap.rotation.set(0, e.hd, 0); wrap.scale.setScalar(k); h.group.position.set(0, 0, 0); h.group.rotation.set(0, 0, 0);
    poseBones(h.list, f, [X / k, (f.hips[1] + lift) / k, Z / k]);
    if (!e.dead && e.state === 'lie') { h.bones.Chest.rotation.x += Math.sin(e.t * 4.2) * 0.03; h.bones.Head.rotation.y += Math.sin(e.t * 1.3) * 0.1; }       // breathing, a groan
    e.down = false;
  }
  actEvent(e, ev) {
    const g = this.g, fx = g.fx, n = ev.e;
    if (n === 'grab') g.sound.punch?.(false);
    else if (n === 'hit') { if (!g.sound.impacts?.blow({ x: e.x, y: ground.y(e.x, e.z) + 1.3, z: e.z, power: 0.6 })) g.sound.punch?.(true); if (g.rig) g.rig.shake = Math.max(g.rig.shake, 0.14); const s = Math.cos(e.car.heading), c = -Math.sin(e.car.heading); fx?.hit(e.x, ground.y(e.x, e.z) + e.y + 0.6, e.z, { x: -s, y: 0.1, z: -c }, 0.35, false); }
    else if (n === 'land') { if (!g.sound.impacts?.land(e, { x: e.x, y: ground.y(e.x, e.z), z: e.z, v: 2.8, last: true, dead: e.dead })) g.sound.thud?.(0.7); fx?.dust?.(e.x, e.z); }
  }
  /**
   * The player's hands on him (main.js, once a frame while he is being pulled out): the two clips fit each other exactly, so there is only something to do in a car
   * whose seat is higher or lower than the one they were made in: while a hand is on him it goes up or down with him.
   */
  hold(e, plan, tc) {
    const legs = this.g.dying?.death?.legs; if (legs) legs.lift[0] = legs.lift[1] = 0;
    if (!e?.act || e.state !== 'pull' || Math.abs(e.lift || 0) < 0.015) return;
    const H = this.g.player.human;
    for (const [side, s] of [[1, 'L'], [-1, 'R']]) {
      const k = Math.max(plan.curve('collar' + s, tc), plan.curve('arm' + s, tc)); if (k < 0.01) continue; if (legs) { legs.lift[side > 0 ? 0 : 1] = e.lift * k; continue; }      // (legroom.js puts the hands on him)
      const hand = H.bones[side > 0 ? 'LeftHand' : 'RightHand']; hand.updateWorldMatrix(true, false);
      _target.setFromMatrixPosition(hand.matrixWorld); _target.y += e.lift;
      reachHand(H, side, _target, _pole.set(0.7 * side, -0.8, -0.2), k);
    }
  }
  /** On his feet again: a policeman is an officer from here on, anybody else runs for it. */
  actUp(e, P) {
    if (e.cop) { this.g.combat.officers.add(e.x, e.z, { mode: 'chase', look: e.look, heading: e.heading }); e.gone = true; return; }
    const { h } = e; e.act = null; h.group.position.set(0, -HIP, 0); h.list[0].position.set(0, HIP, 0); h.motion.reset();
    e.state = 'run'; e.t = 0; e.speed = 0; e.y = HIP; e.bx = e.x; e.bz = e.z; e.hd = e.heading; e.attached = false;
    e.away = Math.atan2(e.x - P.x, e.z - P.z) + (Math.random() - 0.5) * 0.8;
    this.apply(e, 0, e.cur);
  }
  /** Still in the car: he goes where the seat goes. */
  follow(e) { const s = this.seatAt(e.car); e.bx = s.x; e.bz = s.z; e.hd = e.car.heading; }

  /** Pose the figure from a channel vector. Called after human.update(), which has already set the idle pose (and the run, for a man who is running). */
  apply(e, dt, v) {
    const { h, wrap } = e;
    h.update(dt, { speed: e.state === 'run' ? e.speed : 0 });
    if (e.state === 'run') { v = e.runV ??= vec({ y: HIP, k: 1 }, {}); v[R.y] = HIP; }
    else for (let i = 0; i < BONES.length; i++) h.bones[BONES[i]].rotation.set(v[NR + i * 3], v[NR + i * 3 + 1], v[NR + i * 3 + 2]);
    const cs = Math.cos(e.hd), sn = Math.sin(e.hd), X = v[R.X], Z = v[R.Z];
    e.x = e.bx + cs * X + sn * Z; e.z = e.bz - sn * X + cs * Z; e.y = v[R.y];
    e.heading = e.hd + v[R.yaw];
    const floor = (e.attached ? ground.y(e.x, e.z) : surface.y(e.x, e.z)) - ground.y(e.x, e.z); e.over = e.over === undefined || !dt ? floor : e.over + (floor - e.over) * (1 - Math.exp(-14 * dt));
    wrap.position.set(e.x, ground.y(e.x, e.z) + e.over + e.y, e.z);
    wrap.rotation.set(v[R.pitch], e.heading, v[R.roll], 'YXZ');
    wrap.scale.setScalar(v[R.k] || 1);
  }

  /**
   * The player's side of it: he turns to the man, steps in, leans over the sill and his hand takes the driver by the collar (two-bone IK on the arm); he hauls
   * him out, leaning back, and shoves him away. The driver's keyframes do not depend on this: the hand follows his collar.
   */
  grab(e) {
    const g = this.g, p = g.player, H = p.human, u = e.t / e.sc, c = pullAt(u);
    if (!c) return;
    const [off, lean, grip, face, back] = c, car = e.car;
    e.wrap.updateMatrixWorld(true);
    _target.setFromMatrixPosition(e.h.bones.Neck.matrixWorld); _target.y -= 0.05;      // his collar
    const m = p.mesh, cs = Math.cos(car.heading), sn = Math.sin(car.heading);
    const latP = (p.x - car.x) * cs - (p.z - car.z) * sn, step = off > 0 ? Math.min(off, Math.max(0, latP - 1.3)) : off;   // (never into the car's body)
    m.position.x -= cs * step + sn * back; m.position.z += sn * step - cs * back;      // a step towards the car (and back), and back along it
    const want = Math.atan2(_target.x - m.position.x, _target.z - m.position.z);
    m.rotation.y += angleWrap(want - m.rotation.y) * face;                             // facing him
    const B = H.bones;
    B.Spine.rotation.x += lean * 0.55; B.Chest.rotation.x += lean * 0.45; B.Head.rotation.x -= lean * 0.5;
    for (const s of ['Left', 'Right']) { B[s + 'Thigh'].rotation.x -= 0.28 * Math.max(0, lean); B[s + 'Shin'].rotation.x += 0.42 * Math.max(0, lean); }
    // which hand: the one on the driver's side of him
    m.updateMatrixWorld(true);
    const sy = m.rotation.y, lx = (_target.x - m.position.x) * Math.cos(sy) - (_target.z - m.position.z) * Math.sin(sy), side = lx > 0 ? 1 : -1;
    reachHand(H, side, _target, _pole.set(0.7 * side, -0.6, -0.15), grip);
    // the other arm swings out for balance
    const o = side > 0 ? 'Right' : 'Left', ua = B[o + 'UpperArm'].rotation, fa = B[o + 'Forearm'].rotation;
    ua.x = lerp(ua.x, -0.6, grip * 0.8); ua.z = lerp(ua.z, -side * 0.55, grip * 0.8); fa.x = lerp(fa.x, -0.6, grip * 0.8);
    m.updateMatrixWorld(true); (e.room ??= new LegRoom()).apart(H, e.h, e.t, 0.3);      // (beside him, not through him)
  }
}
