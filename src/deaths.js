// Deaths: every way down. A man shot in the chest falls backwards, one shot in the back folds at the knees and goes face first, a
// gut shot doubles over and curls up, a headshot cuts the strings. A blast throws him through the air, a car sends him over the
// bonnet. A man who was only knocked over lies a while and then gets up again.
//
// Each fall is a short list of keyframes (the pose of all thirteen limb bones, plus where the hips are and how the body is
// tipped) played through monotone cubic splines on the same skeleton the person walks with. The key before a landing is a hard
// corner, so a body arrives with a thump instead of a glide; after it a damped spring layer shakes the limbs, and the body
// slides on, bleeds into a pool and twitches. Every fall is jittered a little, so no two look the same.
import { boardFit, mountFit } from './seatfit.js';
import { LegRoom } from './legroom.js';
import { settle } from './physics/skin.js';
import { Ragdoll, LIMIT } from './physics/ragdoll.js';
import * as THREE from 'three';
import { angleWrap, clamp } from './util.js';
import { circleContacts } from './world.js';
import { surface } from './fx.js';
import { ground } from './ground.js';
import { carPush } from './player.js';
import { clip, newFrame, copyFrame, poseBones } from './clips.js';
import { performs, perform, collapse, capture, arise, standing, facing } from './calvinacts.js';

const HIP = 0.96, TH = 0.16, PI = Math.PI, HP = PI / 2;
const BONES = ['Spine', 'Chest', 'Head', 'LeftUpperArm', 'RightUpperArm', 'LeftForearm', 'RightForearm', 'LeftThigh', 'RightThigh', 'LeftShin', 'RightShin', 'LeftFoot', 'RightFoot'];
const AL = { Sp: 'Spine', Ch: 'Chest', Hd: 'Head', LU: 'LeftUpperArm', RU: 'RightUpperArm', LF: 'LeftForearm', RF: 'RightForearm', LT: 'LeftThigh', RT: 'RightThigh', LS: 'LeftShin', RS: 'RightShin', LFt: 'LeftFoot', RFt: 'RightFoot' };
// The root channels: pitch, roll, yaw, hip height, and the hips' offset forward and to the left in the body's own frame (f, s) and in the frame of the car or
// bike he fell from (Z forward, X to its left: the jump out of a door, which has to go sideways whichever way he is turned), and the size of the figure (k: the
// seated one in a car is 5% smaller than Calvin on foot, so a man who climbs in or out grows or shrinks to match); then three numbers a bone.
const BI = Object.fromEntries(BONES.map((n, i) => [n, i])), ROOT = { p: 0, r: 1, w: 2, y: 3, f: 4, s: 5, X: 6, Z: 7, k: 8 }, B0 = 9, NCH = B0 + BONES.length * 3;
const rnd = (a, b) => a + Math.random() * (b - a), sgn = () => (Math.random() < 0.5 ? -1 : 1), ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
/** The hips of a body tipped by `p` about its heels: where they are (height y, forward f) for the feet to stay put. */
const piv = (p) => ({ p, y: HIP * Math.cos(p) + TH * Math.abs(Math.sin(p)), f: HIP * Math.sin(p) });

// pose pieces (radians: x swings a limb forward (arms: negative, thighs: negative) and bends knees and elbows (shin +, forearm -), y turns, z spreads)
const ARMS_OUT = { LU: [-0.35, 0, 1.3], RU: [-0.25, 0, -1.25], LF: [-0.3, 0, 0], RF: [-0.4, 0, 0] };
const ARMS_UP = { LU: [-2.5, 0, 0.55], RU: [-2.35, 0, -0.5], LF: [-0.45, 0, 0], RF: [-0.55, 0, 0] };
const ARMS_JERK = { LU: [-0.7, 0, 0.75], RU: [-0.55, 0, -0.8], LF: [-0.9, 0, 0], RF: [-0.7, 0, 0] };
const ARMS_CHEST = { LU: [-0.75, -0.6, 0.15], RU: [-0.75, 0.6, -0.15], LF: [-1.95, 0, 0], RF: [-1.95, 0, 0] };
const ARMS_BELLY = { LU: [-0.55, -0.5, 0.2], RU: [-0.55, 0.5, -0.2], LF: [-1.65, 0, 0], RF: [-1.65, 0, 0] };
const ARMS_LIMP = { LU: [0.1, 0, 0.2], RU: [0.05, 0, -0.2], LF: [-0.3, 0, 0], RF: [-0.35, 0, 0] };
const ARMS_FWD = { LU: [-2.3, 0, 0.5], RU: [-2.1, 0, -0.55], LF: [-0.12, 0, 0], RF: [-0.2, 0, 0] };
const LEGS_BUCKLE = { LT: [-0.5, 0, 0.05], RT: [-0.3, 0, -0.05], LS: [0.95, 0, 0], RS: [0.7, 0, 0] };
const LEGS_KNEEL = { LT: [-0.16, 0, 0.1], RT: [-0.22, 0, -0.1], LS: [1.55, 0, 0], RS: [1.5, 0, 0] };
const LEGS_SIT = { LT: [-1.45, 0, 0.15], RT: [-1.5, 0, -0.15], LS: [0.2, 0, 0], RS: [0.3, 0, 0] };
const LEGS_BACK = { LT: [-0.1, 0, 0.22], RT: [-0.5, 0, -0.2], LS: [0.12, 0, 0], RS: [0.85, 0, 0] };
const LEGS_FRONT = { LT: [0.12, 0, 0.16], RT: [0.3, 0, -0.12], LS: [0.35, 0, 0], RS: [0.25, 0, 0] };
const LEGS_CURL = { LT: [-1.35, 0, 0.15], RT: [-1.55, 0, -0.1], LS: [1.7, 0, 0], RS: [1.85, 0, 0] };

/** Builds a keyframe list. Bones left out of a key keep their last value; each pose is jittered a little so no two falls match. */
class Keys {
  constructor(start, hips, k = 1, root = null) {
    this.cur = new Float32Array(NCH); this.list = []; this.t = 0; BONES.forEach((n, i) => this.cur.set(start[n], B0 + i * 3));
    this.cur[ROOT.y] = hips; this.cur[ROOT.k] = k;
    if (root) for (const [n, v] of Object.entries(root)) this.cur[ROOT[n]] = v;   // (where the figure starts, if not at the origin of the fall)
    this.push(0, 0);
  }
  /** Start from the pose he is in right now (a sampled track value), for a fall that picks up where another left off. */
  static from(cur) { const K = Object.create(Keys.prototype); K.cur = Float32Array.from(cur); K.list = []; K.t = 0; K.push(0, 0); return K; }
  push(t, imp) { this.list.push({ t, v: Float32Array.from(this.cur), imp }); }
  /** @param bones aliases → [x, y, z]  @param j jitter */
  at(t, root = {}, bones = {}, imp = 0, j = 0.09) {
    for (const [k, v] of Object.entries(root)) this.cur[ROOT[k]] = v;
    for (const [k, a] of Object.entries(bones)) { const i = B0 + BI[AL[k]] * 3; this.cur[i] = a[0] + rnd(-j, j); this.cur[i + 1] = a[1] + rnd(-j, j); this.cur[i + 2] = a[2] + rnd(-j, j); }
    this.t = t; this.push(t, imp); return this;
  }
}
class Track {
  constructor(list) {
    this.t = list.map((k) => k.t); this.n = list.length; this.end = this.t.at(-1); this.v = list.map((k) => k.v);
    this.events = list.filter((k) => k.imp).map((k) => ({ t: k.t, s: k.imp }));
    this.mL = list.map(() => new Float32Array(NCH)); this.mR = list.map(() => new Float32Array(NCH));
    for (let i = 0; i < this.n; i++) for (let c = 0; c < NCH; c++) {
      const v = this.v[i][c], d0 = i > 0 ? (v - this.v[i - 1][c]) / (this.t[i] - this.t[i - 1]) : null, d1 = i < this.n - 1 ? (this.v[i + 1][c] - v) / (this.t[i + 1] - this.t[i]) : null;
      let l, r;
      if (d0 === null) l = r = d1 ?? 0; else if (d1 === null) l = r = 0;
      else if (list[i].imp) { l = d0; r = d1; }                                              // a landing: the slope changes at once
      else l = r = d0 * d1 <= 0 ? 0 : (2 * d0 * d1) / (d0 + d1);                            // monotone: never overshoots a key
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

/** How fast a man gets out of a car and into one: the keys of FALLS.carExit / carEnter are written for 1.3 s each and played at these fractions of it (main.js times the door by them too). */
export const CAR_OUT_Q = 0.66, CAR_IN_Q = 0.6;

// ---------------------------------------------------------------- the falls
// c: { K keys, sp speed (1 = normal), s side (±1), power, lie (seconds before a knocked-down man gets up, or Infinity) }
const FALLS = {
  /** Straight back on the heels, arms thrown out: the classic chest shot. */
  topple(c) {
    const { K, sp: q } = c;
    K.at(0.09 * q, { p: -0.05, y: HIP - 0.01, f: -0.04 }, { Ch: [-0.3, 0, 0], Hd: [-0.45, 0, 0], ...ARMS_JERK });
    K.at(0.3 * q, piv(-0.22), { Sp: [-0.1, 0, 0], Ch: [-0.2, 0, 0], Hd: [-0.32, 0, 0], ...ARMS_OUT, LT: [-0.1, 0, 0.05], LS: [0.22, 0, 0] });
    K.at(0.58 * q, piv(-0.78), { ...ARMS_UP, LT: [-0.18, 0, 0.1], RT: [-0.1, 0, -0.1], LS: [0.4, 0, 0], RS: [0.3, 0, 0] });
    K.at(0.78 * q, piv(-1.3), { ...ARMS_OUT, Sp: [0.05, 0, 0], Hd: [-0.35, 0.2, 0], LT: [-0.3, 0, 0.15], RT: [-0.4, 0, -0.1], LS: [0.5, 0, 0], RS: [0.7, 0, 0] });
    K.at(0.9 * q, piv(-HP), { Sp: [0.08, 0, 0], Ch: [0.05, 0, 0], Hd: [-0.15, 0.4, 0.1], ...ARMS_OUT, ...LEGS_BACK }, 1);
    K.at(1.04 * q, { p: -1.47, y: 0.2, f: -0.94 }, { Hd: [-0.05, 0.4, 0.1] });
    K.at(1.32 * q, { p: -HP, y: TH, f: -0.96 }, { LU: [-0.1, 0, 1.0], RU: [0.1, 0, -0.9], LF: [-0.5, 0, 0], RF: [-0.7, 0, 0], Hd: [-0.1, 0.5, 0.15] });
  },
  /** Hit from behind: the knees go first, then face down with the arms reaching out. */
  plant(c) {
    const { K, sp: q } = c;
    K.at(0.1 * q, { p: 0.08, y: HIP - 0.01, f: 0.02 }, { Sp: [0.2, 0, 0], Ch: [0.15, 0, 0], Hd: [-0.35, 0, 0], ...ARMS_JERK });
    K.at(0.34 * q, { p: 0.32, y: 0.72, f: 0.18 }, { ...LEGS_BUCKLE, Sp: [0.35, 0, 0], Hd: [-0.2, 0, 0], LU: [-1.1, 0, 0.5], RU: [-0.9, 0, -0.5] });
    K.at(0.58 * q, { p: 0.85, y: 0.5, f: 0.5 }, { LT: [-0.9, 0, 0.1], RT: [-0.7, 0, -0.1], LS: [1.2, 0, 0], RS: [1.0, 0, 0], Sp: [0.15, 0, 0], LU: [-1.9, 0, 0.4], RU: [-1.7, 0, -0.5], LF: [-0.3, 0, 0] });
    K.at(0.74 * q, { p: HP, y: TH + 0.02, f: 0.72 }, { ...LEGS_FRONT, ...ARMS_FWD, Sp: [0, 0, 0], Hd: [0.1, 0.8, 0] }, 1);
    K.at(0.88 * q, { p: 1.5, y: 0.2, f: 0.72 }, { Hd: [0.05, 0.85, 0] });
    K.at(1.3 * q, { p: HP, y: TH, f: 0.74 }, { LU: [-2.5, 0, 0.8], RU: [-1.3, 0, -0.9], Hd: [0.1, 0.9, 0.1] });
  },
  /** Folds onto his knees, sways, and tips over. */
  crumple(c) {
    const { K, sp: q, s } = c;
    K.at(0.1 * q, { p: 0.06, y: HIP - 0.02 }, { Sp: [0.2, 0, 0], ...ARMS_JERK });
    K.at(0.36 * q, { p: 0.14, y: 0.62, f: 0.08 }, { ...LEGS_BUCKLE, Sp: [0.3, 0, 0], ...ARMS_BELLY });
    K.at(0.66 * q, { p: 0.22, y: 0.52, f: 0.16 }, { ...LEGS_KNEEL, Sp: [0.5, 0, 0], Hd: [0.3, 0, 0.1], ...ARMS_LIMP });
    K.at(1.0 * q, { p: 0.4, y: 0.47, f: 0.28, r: 0.1 * s }, { Sp: [0.75, 0, 0], Hd: [0.4, 0.2 * s, 0.1] });
    K.at(1.28 * q, { p: 1.15, y: 0.3, f: 0.66, r: 0.15 * s }, { LT: [-0.5, 0, 0.1], RT: [-0.3, 0, -0.1], LS: [0.9, 0, 0], RS: [0.8, 0, 0], Sp: [0.3, 0, 0], LU: [-0.9, 0, 0.7], RU: [-0.5, 0, -0.8] });
    K.at(1.42 * q, { p: HP, y: TH + 0.01, f: 0.8, r: 0.05 * s }, { ...LEGS_FRONT, LU: [-1.3, 0, 0.9], RU: [-0.3, 0, -1.0], Hd: [0.05, 0.9 * s, 0.1] }, 0.8);
    K.at(1.9 * q, { p: HP, y: TH, f: 0.82, r: 0 }, { Hd: [0.1, 1.0 * s, 0.1] });
  },
  /** Hands on the chest, sinks to his knees, falls over backwards with his legs folded under him. */
  clutch(c) {
    const { K, sp: q } = c;
    K.at(0.11 * q, { p: -0.06, y: HIP - 0.02, f: -0.05 }, { Sp: [0.1, 0, 0], ...ARMS_CHEST });
    K.at(0.42 * q, { p: -0.1, y: 0.88, f: -0.08 }, { LT: [-0.32, 0, 0.05], RT: [-0.12, 0, -0.05], LS: [0.6, 0, 0], RS: [0.3, 0, 0], Sp: [0.3, 0, 0], Hd: [0.25, 0, 0.1] });
    K.at(0.78 * q, { p: -0.02, y: 0.52, f: -0.16 }, { ...LEGS_KNEEL, Sp: [0.4, 0, 0], Hd: [0.3, 0.1, 0] });
    K.at(1.14 * q, { p: -0.6, y: 0.36, f: -0.32 }, { LT: [-0.55, 0, 0.2], RT: [-0.5, 0, -0.2], LS: [2.15, 0, 0], RS: [2.1, 0, 0], LU: [-0.4, 0, 0.9], RU: [-0.3, 0, -0.8], LF: [-0.5, 0, 0], RF: [-0.5, 0, 0], Sp: [0, 0, 0], Hd: [-0.2, 0, 0] });
    K.at(1.34 * q, { p: -HP, y: TH + 0.02, f: -0.55 }, { LT: [-0.95, 0, 0.25], RT: [-0.75, 0, -0.2], LS: [1.9, 0, 0], RS: [1.7, 0, 0], ...ARMS_OUT, Hd: [-0.1, 0.4, 0.1] }, 1);
    K.at(1.5 * q, { p: -1.5, y: 0.2, f: -0.55 }, {});
    K.at(1.85 * q, { p: -HP, y: TH, f: -0.55 }, { LT: [-0.7, 0, 0.3], LS: [1.5, 0, 0], RT: [-0.3, 0, -0.25], RS: [0.6, 0, 0], Hd: [-0.1, 0.5, 0.15] });
  },
  /** Gut shot: doubles up, kneels, tips onto his side and curls up. */
  gut(c) {
    const { K, sp: q, s } = c;
    K.at(0.12 * q, { p: 0.12, y: 0.93 }, { Sp: [0.5, 0, 0], Ch: [0.3, 0, 0], ...ARMS_BELLY, Hd: [0.1, 0, 0] });
    K.at(0.5 * q, { p: 0.24, y: 0.85, f: 0.1 }, { Sp: [0.8, 0, 0], Hd: [0.3, 0, 0], LT: [-0.3, 0, 0.05], RT: [-0.2, 0, -0.05], LS: [0.6, 0, 0], RS: [0.5, 0, 0] });
    K.at(0.98 * q, { p: 0.38, y: 0.49, f: 0.2 }, { ...LEGS_KNEEL, Sp: [0.95, 0, 0], Hd: [0.35, 0, 0] });
    K.at(1.4 * q, { p: 0.4, y: 0.3, f: 0.22, r: 1.1 * s }, { LT: [-0.7, 0, 0.1], RT: [-0.8, 0, -0.1], LS: [1.7, 0, 0], RS: [1.8, 0, 0], Sp: [0.9, 0, 0] });
    K.at(1.64 * q, { p: 0.3, y: 0.22, f: 0.22, r: HP * s }, { ...LEGS_CURL, Sp: [0.75, 0, 0], ...ARMS_BELLY, Hd: [0.3, 0.2 * s, 0] }, 0.7);
    K.at(2.3 * q, { p: 0.3, y: 0.2, f: 0.22, r: HP * s }, { Hd: [0.2, 0.3 * s, 0] });
  },
  /** Head shot: the strings are cut. The head snaps back and the legs just fold. */
  headshot(c) {
    const { K, sp: q, s } = c;
    K.at(0.07 * q, { p: -0.1, y: HIP - 0.01, f: -0.05 }, { Hd: [-0.6, 0.3 * s, 0.15], Ch: [-0.2, 0, 0], Sp: [-0.12, 0, 0], ...ARMS_OUT });
    K.at(0.24 * q, { p: -0.04, y: 0.86, f: -0.08 }, { LT: [-0.3, 0, 0.05], RT: [-0.1, 0, -0.05], LS: [0.5, 0, 0], RS: [0.25, 0, 0], Hd: [-0.15, 0.3 * s, 0.2], Sp: [0.1, 0, 0], ...ARMS_LIMP });
    K.at(0.42 * q, { p: 0.06, y: 0.56, f: -0.02 }, { LT: [-0.75, 0, 0.1], RT: [-0.6, 0, -0.1], LS: [1.25, 0, 0], RS: [1.1, 0, 0], Sp: [0.3, 0, 0], Hd: [0.2, 0.2 * s, 0] });
    K.at(0.56 * q, { p: 0.3, y: 0.32, f: 0.08, r: 0.5 * s }, { LT: [-1.2, 0, 0.1], RT: [-1.0, 0, -0.1], LS: [1.5, 0, 0], RS: [1.3, 0, 0], LU: [-0.6, 0, 0.6], RU: [-0.2, 0, -0.5] });
    K.at(0.68 * q, { p: 0.2, y: 0.2, f: 0.1, r: 1.4 * s }, { LT: [-0.9, 0, 0.15], RT: [-1.2, 0, -0.1], LS: [1.1, 0, 0], RS: [1.4, 0, 0], Sp: [0.4, 0, 0], Hd: [0, 0.3 * s, 0.2] }, 0.9);
    K.at(1.1 * q, { p: 0.15, y: 0.19, f: 0.1, r: 1.5 * s }, { Hd: [0, 0.4 * s, 0.2] });
  },
  /** Hit in the shoulder or side: spins round and goes down. */
  spin(c) {
    const { K, sp: q, s } = c;
    K.at(0.1 * q, { p: 0.04, w: 0.25 * s, y: HIP - 0.01 }, { Sp: [0.1, 0.2 * s, 0], Hd: [-0.2, 0, 0], ...ARMS_JERK });
    K.at(0.36 * q, { p: 0.14, w: 0.95 * s, y: 0.9, f: 0.08 }, { Sp: [0.15, 0, 0], LU: [-1.0, 0, 1.0], RU: [-0.4, 0, -1.2], LT: [-0.25, 0, 0.05], LS: [0.5, 0, 0] });
    K.at(0.66 * q, { p: 0.55, w: 1.9 * s, y: 0.6, f: 0.34 }, { ...LEGS_BUCKLE, LU: [-1.3, 0, 1.1], RU: [-1.0, 0, -0.9], Sp: [0.4, 0, 0] });
    K.at(0.92 * q, { p: 1.3, w: 2.5 * s, y: 0.28, f: 0.62 }, { LT: [-0.3, 0, 0.1], LS: [0.7, 0, 0], RT: [0, 0, -0.1], RS: [0.3, 0, 0], LU: [-1.6, 0, 0.7], RU: [-0.6, 0, -0.9] });
    K.at(1.06 * q, { p: HP, w: 2.6 * s, y: TH + 0.02, f: 0.72 }, { ...LEGS_FRONT, LU: [-1.9, 0, 0.9], RU: [-0.4, 0, -1.0], Hd: [0.1, 0.8 * s, 0] }, 1);
    K.at(1.5 * q, { p: HP, w: 2.6 * s, y: TH, f: 0.74 }, { Hd: [0.1, 0.9 * s, 0.1] });
  },
  /** Hit in the legs or hip: drops to a sit, slumps over. */
  sit(c) {
    const { K, sp: q, s } = c;
    K.at(0.12 * q, { p: -0.08, y: HIP - 0.04 }, { Sp: [0.2, 0, 0], ...ARMS_JERK });
    K.at(0.4 * q, { p: -0.12, y: 0.7, f: -0.1 }, { LT: [-0.8, 0, 0.1], RT: [-0.6, 0, -0.1], LS: [0.95, 0, 0], RS: [0.75, 0, 0], Sp: [0.2, 0, 0], LU: [-0.6, 0, 0.6], RU: [-0.5, 0, -0.6] });
    K.at(0.68 * q, { p: -0.28, y: 0.3, f: -0.3 }, { ...LEGS_SIT, LT: [-1.2, 0, 0.2], LS: [0.5, 0, 0], Sp: [0.1, 0, 0], LU: [-0.3, 0, 0.8], RU: [-0.2, 0, -0.8] });
    K.at(0.78 * q, { p: -0.22, y: 0.16, f: -0.42 }, { ...LEGS_SIT, Hd: [0.3, 0, 0] }, 0.9);
    K.at(1.25 * q, { p: -0.42, y: 0.15, f: -0.44, r: 0.55 * s }, { Sp: [0.4, 0, 0], Hd: [0.5, 0.3 * s, 0.1], ...ARMS_LIMP });
    K.at(1.8 * q, { p: -0.5, y: 0.15, f: -0.44, r: 0.7 * s }, { Hd: [0.55, 0.3 * s, 0.15] });
  },
  /** A blast: thrown back through the air, limbs flung out, lands and skids. */
  fly(c) {
    const { K, power: pw, s, d } = c, vy = rnd(2.3, 3.3) + pw * 0.5, T = (vy + Math.sqrt(vy * vy + 2 * 9.8 * (HIP + 0.1 - TH))) / 9.8, n = 6;
    for (let i = 1; i <= n; i++) {
      const t = (i / n) * T, u = i / n;
      K.at(t, { p: -d * (HP * ease(u) * 1.05 + 0.05), y: Math.max(TH + 0.06, HIP + 0.1 + vy * t - 4.9 * t * t), f: -0.1 * u * d, w: 0.5 * s * ease(u), r: 0.15 * s * Math.sin(u * PI) },
        { ...(u < 0.6 ? ARMS_UP : ARMS_OUT), LT: [-0.6 + rnd(0, 0.5), 0, 0.2], RT: [-0.2 + rnd(0, 0.4), 0, -0.2], LS: [0.9, 0, 0], RS: [0.5 + rnd(0, 0.5), 0, 0], Hd: [-0.4, 0.2 * s, 0.2], Sp: [-0.15, 0, 0] }, 0, 0.2);
    }
    K.list.at(-1).imp = 1.4;
    K.at(T + 0.14, { p: -d * 1.4, y: 0.3, w: 0.5 * s, r: 0 }, { ...(d > 0 ? LEGS_BACK : LEGS_FRONT) });
    K.at(T + 0.3, { p: -d * HP, y: TH + 0.03, w: 0.5 * s }, { ...(d > 0 ? LEGS_BACK : LEGS_FRONT), ...ARMS_OUT }, 0.6);
    K.at(T + 0.9, { p: -d * HP, y: TH, w: 0.55 * s }, { Hd: [-0.1, 0.5, 0.1] });
  },
  /** Hit by a car: over the bonnet, tumbling, and down the road. */
  car(c) {
    const { K, power: pw, s, d } = c, vy = rnd(3.2, 4.6) * clamp(0.6 + pw * 0.5, 0.7, 1.3), T = (vy + Math.sqrt(vy * vy + 2 * 9.8 * (HIP + 0.1 - TH))) / 9.8, n = 8, turn = Math.random() < 0.5 ? 0 : PI;
    K.at(0.09, { p: -0.35 * d, y: HIP + 0.1, r: 0.1 * s }, { LT: [-0.6, 0, 0.1], LS: [0.4, 0, 0], ...ARMS_JERK });
    for (let i = 1; i <= n; i++) {
      const u = i / n, t = 0.09 + u * T;
      K.at(t, { p: -d * (0.35 + (HP + turn - 0.35) * ease(u)), y: Math.max(TH + 0.06, HIP + 0.1 + vy * u * T - 4.9 * u * T * u * T), w: 0.6 * s * ease(u), r: 0.5 * s * Math.sin(u * PI * 1.5) },
        { LU: [-1.6 + 1.5 * Math.sin(u * 9), 0, 0.9], RU: [-1.3 + 1.4 * Math.cos(u * 8), 0, -0.9], LF: [-0.4, 0, 0], RF: [-0.5, 0, 0], LT: [-0.7 + 0.7 * Math.sin(u * 7), 0, 0.2], RT: [-0.4 + 0.7 * Math.cos(u * 6), 0, -0.2], LS: [0.8, 0, 0], RS: [0.6, 0, 0], Hd: [-0.3, 0.3 * s, 0.2] }, 0, 0.2);
    }
    K.list.at(-1).imp = 1.6;
    K.at(0.09 + T + 0.14, { p: -d * (HP + turn + 0.1), y: 0.28, r: 0 }, { ...(d > 0 ? LEGS_BACK : LEGS_FRONT) });
    K.at(0.09 + T + 0.34, { p: -d * (HP + turn), y: TH + 0.03 }, { ...(d > 0 ? LEGS_BACK : LEGS_FRONT), ...ARMS_OUT }, 0.7);
    K.at(0.09 + T + 1.0, { p: -d * (HP + turn), y: TH }, { Hd: [-0.1, 0.6, 0.15] });
  },
  /** Knocked off his feet (not killed): sits down hard, falls back, and gets up again. */
  tumble(c) {
    const { K, sp: q } = c;
    K.at(0.1 * q, { p: -0.12, y: HIP - 0.03, f: -0.05 }, { ...ARMS_JERK, Hd: [-0.3, 0, 0] });
    K.at(0.34 * q, { p: -0.25, y: 0.66, f: -0.2 }, { LT: [-0.9, 0, 0.1], RT: [-0.7, 0, -0.1], LS: [0.8, 0, 0], RS: [0.6, 0, 0], LU: [-0.7, 0, 0.8], RU: [-0.5, 0, -0.8], Sp: [0.1, 0, 0] });
    K.at(0.54 * q, { p: -0.4, y: 0.2, f: -0.34 }, { ...LEGS_SIT, ...ARMS_OUT }, 1);
    K.at(0.86 * q, { p: -HP, y: TH + 0.01, f: -0.4 }, { LT: [-0.5, 0, 0.2], RT: [-0.9, 0, -0.2], LS: [0.8, 0, 0], RS: [1.2, 0, 0], ...ARMS_OUT, Hd: [-0.1, 0.4, 0.1] }, 0.8);
    c.res = { face: 'back', b: 0, end: 0.86 * q };                                        // (the generic getting up is added by the Death)
  },

  // ---------------------------------------------------------------- falling off a motorbike
  // The rider starts seated (hips ~0.9 above the road, `y0`) and travelling with the bike, so these only have to leave the seat and land:
  // the Death carries the body along at the bike's speed (see `carry`) and skids it to a stop.
  /** Over the handlebars: pitched forward off the seat, arms out to catch himself, then a belly-first slide down the road. */
  rideDive(c) {
    const { K, s, power: pw, y0 } = c, vy = rnd(1.0, 1.9) + pw * 0.3, h0 = y0 + 0.05, T = airT(vy, h0, TH + 0.04), t0 = 0.11, n = 6;
    K.at(t0, { p: 0.14, y: h0, f: 0.06 }, { Sp: [0.5, 0, 0], Ch: [0.12, 0, 0], Hd: [-0.55, 0, 0], LU: [-1.55, 0, 0.45], RU: [-1.55, 0, -0.45], LF: [-0.25, 0, 0], RF: [-0.25, 0, 0], LT: [-1.0, 0, 0.35], RT: [-1.0, 0, -0.35], LS: [0.9, 0, 0], RS: [0.9, 0, 0] });
    for (let i = 1; i < n; i++) {
      const u = i / n, e = ease(u);
      K.at(t0 + u * T, { p: 0.14 + (HP - 0.14) * e, y: Math.max(TH + 0.05, arc(vy, h0, u * T)), f: 0.06 + 0.25 * u, w: 0.4 * s * e, r: 0.22 * s * Math.sin(u * PI) },
        { Sp: [0.5 * (1 - u), 0, 0], Hd: [-0.55 + 0.6 * u, 0, 0], LU: [-1.55 - 0.8 * u, 0, 0.45 + 0.1 * u], RU: [-1.55 - 0.7 * u, 0, -0.45], LT: [-1.0 + 1.1 * u, 0, 0.3], RT: [-1.0 + 1.3 * u, 0, -0.3], LS: [0.9 - 0.3 * u, 0, 0], RS: [0.9 - 0.2 * u, 0, 0] }, 0, 0.12);
    }
    const tl = t0 + T;
    K.at(tl, { p: HP, y: TH + 0.02, f: 0.34, w: 0.4 * s, r: 0 }, { ...ARMS_FWD, ...LEGS_FRONT, Sp: [0, 0, 0], Hd: [0.1, 0.8 * s, 0] }, 1.3);
    K.at(tl + 0.14, { p: 1.48, y: 0.22, f: 0.4 }, {});
    K.at(tl + 0.5, { p: HP, y: TH, f: 0.42 }, { LU: [-2.5, 0, 0.8], RU: [-1.3, 0, -0.9], Hd: [0.1, 0.9 * s, 0.1] });
    c.res = { face: 'front', b: 0, end: tl + 0.5 };
  },
  /** Launched at speed: turning over in the air, a hard landing, a bounce, and a roll along the road. */
  rideTumble(c) {
    const { K, s, power: pw, y0, speed } = c, onBack = Math.random() < 0.55, b = 2 * PI, pf = b + (onBack ? -HP : HP);
    const vy = rnd(2.0, 2.9) + pw * 0.4 + Math.min(1, speed / 28) * 0.8, h0 = y0 + 0.08, T = airT(vy, h0, TH + 0.1), t0 = 0.1, n = 10, spin = rnd(0.9, 1.5) * s;
    K.at(t0, { p: 0.22, y: h0, f: 0.05 }, { Sp: [0.4, 0, 0], Hd: [-0.4, 0, 0], ...ARMS_JERK, LT: [-1.1, 0, 0.3], RT: [-1.1, 0, -0.3], LS: [1.0, 0, 0], RS: [1.0, 0, 0] });
    for (let i = 1; i <= n; i++) {
      const u = i / n, e = 0.55 * u + 0.45 * ease(u), a = u * 11, last = i === n;
      K.at(t0 + u * T, { p: 0.22 + (pf - 0.22) * e, y: Math.max(TH + 0.08, arc(vy, h0, u * T)), f: 0.05 + 0.3 * u, w: spin * ease(u), r: 0.45 * s * Math.sin(u * PI * 1.5) },
        { LU: [-1.5 + 1.3 * Math.sin(a), 0, 0.9], RU: [-1.3 + 1.3 * Math.cos(a * 0.9), 0, -0.9], LF: [-0.4, 0, 0], RF: [-0.5, 0, 0], LT: [-0.8 + 0.8 * Math.sin(a * 0.8), 0, 0.22], RT: [-0.4 + 0.8 * Math.cos(a * 0.7), 0, -0.22], LS: [0.8, 0, 0], RS: [0.6, 0, 0], Hd: [-0.3, 0.3 * s, 0.2], Sp: [0.1, 0, 0] }, last ? 1.7 : 0, 0.2);
    }
    const tl = t0 + T;
    K.at(tl + 0.16, { p: pf + (onBack ? -0.28 : 0.28), y: 0.5, f: 0.7, w: spin * 1.1, r: 0.7 * s }, { ...ARMS_OUT, LT: [-0.5, 0, 0.2], LS: [0.7, 0, 0], RT: [-0.9, 0, -0.2], RS: [1.0, 0, 0] });
    K.at(tl + 0.36, { p: pf, y: TH + 0.03, f: 0.9, w: spin * 1.25, r: 0 }, { ...ARMS_OUT, ...(onBack ? LEGS_BACK : LEGS_FRONT) }, 1);
    K.at(tl + 0.95, { p: pf, y: TH, f: 0.95, w: spin * 1.3 }, { Hd: [-0.1, 0.5 * s, 0.15], LU: [-0.2, 0, 1.0], RU: [0.2, 0, -0.9] });
    c.res = { face: onBack ? 'back' : 'front', b, end: tl + 0.95 };
  },
  /** Off the back: head snapped back, hands off the bars, sliding off the seat on his back with his feet in the air. */
  rideBack(c) {
    const { K, s, power: pw, y0 } = c, vy = rnd(0.8, 1.5) + pw * 0.3, h0 = y0 + 0.04, T = airT(vy, h0, TH + 0.05), t0 = 0.12, n = 6;
    K.at(0.07, { p: -0.1, y: y0, f: -0.05 }, { Sp: [-0.18, 0, 0], Ch: [-0.2, 0, 0], Hd: [-0.7, 0.2 * s, 0.1], LU: [-0.9, 0, 0.9], RU: [-0.8, 0, -0.9], LF: [-0.3, 0, 0], RF: [-0.3, 0, 0] });
    K.at(t0, { p: -0.2, y: h0, f: -0.08 }, { Sp: [-0.1, 0, 0], ...ARMS_UP, LT: [-1.3, 0, 0.3], RT: [-1.3, 0, -0.3] });
    for (let i = 1; i < n; i++) {
      const u = i / n, e = ease(u);
      K.at(t0 + u * T, { p: -0.2 - (HP - 0.2) * e, y: Math.max(TH + 0.06, arc(vy, h0, u * T)), f: -0.08 - 0.4 * u, w: 0.3 * s * e, r: 0.1 * s * Math.sin(u * PI) },
        { ...ARMS_UP, LU: [-2.4 + 0.4 * u, 0, 0.6 + 0.4 * u], LT: [-1.3 + 0.7 * u, 0, 0.25], RT: [-1.3 + 0.9 * u, 0, -0.25], LS: [0.9, 0, 0], RS: [0.8, 0, 0], Hd: [-0.45, 0.3 * s, 0.1] }, 0, 0.12);
    }
    const tl = t0 + T;
    K.at(tl, { p: -HP, y: TH + 0.03, f: -0.55, w: 0.3 * s, r: 0 }, { ...ARMS_OUT, ...LEGS_BACK, Hd: [-0.15, 0.4 * s, 0.1] }, 1.3);
    K.at(tl + 0.13, { p: -1.42, y: 0.27, f: -0.6 }, {});
    K.at(tl + 0.45, { p: -HP, y: TH, f: -0.62 }, { LU: [-0.1, 0, 1.0], RU: [0.1, 0, -0.9], LF: [-0.5, 0, 0], RF: [-0.7, 0, 0], Hd: [-0.1, 0.5 * s, 0.15] });
    c.res = { face: 'back', b: 0, end: tl + 0.45 };
  },
  /** Slides off the side of the seat: the bike goes one way and he the other, landing on his shoulder and rolling onto his side. */
  rideSide(c) {
    const { K, power: pw, y0, speed } = c, s = c.side || c.s, fast = speed > 6, q = fast ? 0.9 : 1.15, o = -s; // (o: out to the side he falls, as a distance)
    const dir = (x) => x * s;
    c.exit = 0.3 * q;                                           // clear of the machine from here (see Death.collide)
    K.at(0.12 * q, { r: dir(0.2), y: y0 - 0.02, f: 0.03, s: -0.05 * s, X: o * 0.12 }, { Sp: [0.25, 0, 0], ...ARMS_JERK, Hd: [-0.3, 0, 0.1 * s] });
    K.at(0.34 * q, { r: dir(0.65), p: 0.08, y: fast ? y0 - 0.05 : 0.8, f: 0.1, s: -0.17 * s, w: 0.2 * s, X: o * 0.8 }, { LT: [-1.1, 0, 0.45 * (s > 0 ? 1 : -1) + 0.1], RT: [-0.45, 0, -0.4], LS: [0.8, 0, 0], RS: [0.5, 0, 0], LU: [-0.9, 0, 0.7], RU: [-0.9, 0, -0.7], Hd: [-0.15, 0, 0] });
    K.at(0.58 * q, { r: dir(1.1), p: 0.15, y: fast ? 0.55 : 0.44, f: 0.2, s: -0.28 * s, w: 0.45 * s, X: o * 1.45 }, { LU: [-1.3, 0, 0.9], RU: [-0.7, 0, -1.0], LT: [-0.7, 0, 0.25], RT: [-0.9, 0, -0.25], LS: [0.9, 0, 0], RS: [1.0, 0, 0], Hd: [0.1, 0.2 * s, 0] });
    K.at(0.76 * q, { r: dir(HP), p: 0.2, y: TH + 0.07, f: 0.25, s: -0.34 * s, w: 0.6 * s, X: o * 1.75 }, { ...LEGS_CURL, Sp: [0.5, 0, 0], ...ARMS_BELLY, Hd: [0.2, 0.3 * s, 0.1] }, 1.1 + pw * 0.2);
    K.at(0.9 * q, { r: dir(1.33), y: 0.28, f: 0.3, s: -0.38 * s, w: 0.75 * s, X: o * 1.85 }, {});
    K.at(1.3 * q, { r: dir(HP), y: TH, f: 0.3, w: 0.9 * s }, { LU: [-0.3, 0, 0.5], RU: [-0.5, 0, -0.4], Hd: [0.15, 0.4 * s, 0.1] });
    c.res = { face: 'side', side: s, b: 0, end: 1.3 * q };
  },
  /**
   * Jumping out of a moving car, through the driver's door and nowhere else: he reaches for the handle (the door is already swinging open), turns, lifts his
   * hips out of the seat and hops over the sill with his legs drawn up, and only once he is clear of the car does he tuck his arms over his head, turn over
   * in the air and land on his shoulder to roll along the road. The car is a wall (Death.collide), and the open door is too, so the way out is the side:
   * X is how far he has gone out of the car's left side, Z how far back along it (behind the tip of the open door). `side` is -1 for the left (driver's) door.
   * A stunt, not a crash: he gets up again.
   */
  carBail(c) {
    const { K, power: pw, y0, speed } = c, s = c.side || -1, o = -s, fast = speed > 8, q = fast ? 0.86 : 1.05, dir = (x) => x * s;
    const tuck = { LU: [-1.55, -0.55, 0.25], RU: [-1.55, 0.55, -0.25], LF: [-1.9, 0, 0], RF: [-1.9, 0, 0] };
    const lift = fast ? 0.34 : 0.4, zo = c.zOut || 0;         // how far the hips come up out of the seat to clear the sill; how far back he goes to pass behind the tip of the open door
    c.exit = 0.46 * q;                                        // out of the doorway by here: from now on the car is a wall to him (Death.collide)
    // the hand goes to the door handle while the door swings out; he turns a little towards it
    K.at(0.14 * q, { w: o * 0.2, y: y0 + 0.01, X: 0.02, r: dir(0.04) }, { Sp: [0.12, 0, 0], Ch: [0.04, o * 0.12, 0], Hd: [-0.04, o * 0.3, 0], LU: [-0.8, 0.1, 0.45], RU: [-0.95, -0.05, -0.2], LF: [-0.55, 0, 0], RF: [-0.7, 0, 0], LT: [-1.4, 0, 0.2], RT: [-1.4, 0, -0.05], LS: [0.85, 0, 0], RS: [0.85, 0, 0] });
    // up out of the seat with the knees brought high, leaning out of the door
    K.at(0.26 * q, { w: o * 0.35, y: y0 + lift * 0.55, X: 0.34, Z: 0.15 * zo, p: 0.1, r: dir(0.05), k: 0.98 }, { Sp: [0.28, 0, 0], Ch: [0.06, 0, 0], Hd: [0.08, o * 0.2, 0], LU: [-1.1, 0, 0.55], RU: [-1.25, 0, -0.3], LF: [-0.5, 0, 0], RF: [-0.6, 0, 0], LT: [-1.8, 0, 0.35], RT: [-1.65, 0, -0.1], LS: [0.55, 0, 0], RS: [0.7, 0, 0] });
    // over the sill: the hips are past the door line, the thighs still level (the feet stay up above the sill) and the arms come in
    K.at(0.38 * q, { w: o * 0.3, y: y0 + lift, X: 0.95, Z: 0.6 * zo, p: 0.2, r: dir(0.08), k: 1 }, { ...tuck, Sp: [0.4, 0, 0], Hd: [0.25, 0, 0], LT: [-1.7, 0, 0.3], RT: [-1.6, 0, -0.12], LS: [0.8, 0, 0], RS: [0.8, 0, 0] });
    // clear of the car and at the top of the leap: curled up, starting to turn over
    K.at(0.5 * q, { w: -o * 0.05, y: y0 + lift * 0.85, X: 1.5, Z: 0.95 * zo, p: 0.22, r: dir(0.5), f: 0.05, s: o * 0.1 }, { ...tuck, Sp: [0.6, 0, 0], Hd: [0.35, 0, 0], ...LEGS_CURL });
    K.at(0.64 * q, { w: -o * 0.35, y: 0.78, X: 2.0, Z: zo, p: 0.2, r: dir(0.95), f: 0.16, s: o * 0.22 }, { ...tuck, Sp: [0.7, 0, 0], Hd: [0.4, o * 0.1, 0], ...LEGS_CURL });
    K.at(0.76 * q, { w: -o * 0.7, y: 0.5, X: 2.35, Z: zo, p: 0.22, r: dir(1.25), f: 0.24, s: o * 0.3 }, { ...tuck, Sp: [0.7, 0, 0], Hd: [0.4, o * 0.1, 0], ...LEGS_CURL });
    // (he lands beyond the tip of the open door, which stands out 2.2 m from the middle of the car: not under it)
    K.at(0.88 * q, { w: -o * 0.85, y: TH + 0.08, X: 2.6, Z: zo, p: 0.25, r: dir(HP), f: 0.3, s: o * 0.36 }, { ...LEGS_CURL, Sp: [0.5, 0, 0], ...ARMS_BELLY, Hd: [0.25, -0.3 * o, 0.1] }, 1.2 + pw * 0.2);
    K.at(1.02 * q, { w: -o * 1.0, y: 0.28, r: dir(1.36), f: 0.32, s: o * 0.4 }, {});
    K.at(1.5 * q, { w: -o * 1.2, y: TH, r: dir(HP), f: 0.32 }, { LU: [-0.3, 0, 0.5], RU: [-0.5, 0, -0.4], Hd: [0.15, -0.4 * o, 0.1] });
    c.res = { face: 'side', side: s, b: 0, end: 1.5 * q };
  },
  /**
   * Getting out of a car that is stopped or rolling slowly, through the driver's door (the left): a glance at the door and a hand out to the handle while it swings
   * open, the shoulders turn on the seat, the legs go out over the sill, he ducks out under the roof with a hand on the door frame, pushes up, stands and takes a step
   * clear of the car. The hips travel X out of the side of the car and Z along it, to where he stands beside the door (c.stepX, c.stepZ); he starts at the size of the
   * seated figure (k) and grows to full size. It ends in the standing pose, so there is nothing for a get-up to do.
   */
  carExit(c) {
    const { K, y0 } = c, X1 = c.stepX, Z1 = c.stepZ, at = (t, root, bones) => K.at(t * CAR_OUT_Q, root, bones, 0, 0);
    c.calm = true; c.exit = 1.3 * CAR_OUT_Q;
    at(0.14, { w: 0.1, y: y0 }, { Sp: [-0.03, 0, 0], Hd: [0, 0.35, 0], LU: [-0.45, 0.1, 0.95], LF: [-0.5, 0, 0] });                 // a glance at the door, the left hand out to the handle
    at(0.3, { w: 0.55, k: 0.98 }, { Sp: [0, 0.05, 0], Hd: [0, 0.4, 0], LU: [-0.65, 0.15, 0.85], RU: [-0.75, 0.05, -0.1], RF: [-0.5, 0, 0], LT: [-1.45, 0, 0.2], RT: [-1.45, 0, 0], LS: [0.7, 0, 0], RS: [0.75, 0, 0] }); // the door swings open, the shoulders turn
    at(0.52, { w: 1.15, X: 0.08, k: 1 }, { Sp: [0.2, 0, 0], Hd: [-0.1, 0.45, 0], LU: [-0.8, 0.25, 0.5], LF: [-0.7, 0, 0], RU: [-0.6, 0, -0.3], LT: [-1.3, 0, 0.25], RT: [-1.4, 0, 0.1], LS: [0.45, 0, 0], RS: [0.7, 0, 0] }); // sat sideways, legs out over the sill, a hand on the frame
    at(0.72, { w: 1.22, X: 0.34, y: y0 + 0.1, Z: 0.1 * Z1 }, { Sp: [0.55, 0, 0], Ch: [0.15, 0, 0], Hd: [-0.4, 0.2, 0], LU: [-1, 0.2, 0.35], LF: [-0.9, 0, 0], RU: [-0.4, 0, -0.35], LT: [-1.1, 0, 0.2], RT: [-1.2, 0, 0.1], LS: [0.35, 0, 0], RS: [0.6, 0, 0] }); // leaning out, ducking under the roof, the left foot down
    at(0.92, { w: 0.95, X: 0.7, y: 0.78, Z: 0.3 * Z1 }, { Sp: [0.3, 0, 0], Ch: [0.1, 0, 0], Hd: [-0.2, 0.1, 0], LU: [-0.5, 0, 0.3], LF: [-0.6, 0, 0], RU: [-0.35, 0, -0.2], RF: [-0.4, 0, 0], LT: [-0.65, 0, 0.15], RT: [-0.5, 0, -0.1], LS: [0.7, 0, 0], RS: [0.65, 0, 0] }); // both feet out, pushing up
    at(1.1, { w: 0.6, X: 1.05, y: 0.9, Z: 0.65 * Z1 }, { Sp: [0.1, 0, 0], Ch: [0.03, 0, 0], Hd: [0, 0, 0], LU: [-0.2, 0, 0.12], LF: [-0.3, 0, 0], RU: [-0.15, 0, -0.1], RF: [-0.25, 0, 0], LT: [-0.3, 0, 0.1], RT: [-0.1, 0, -0.05], LS: [0.3, 0, 0], RS: [0.1, 0, 0] }); // upright, a step
    at(1.3, { w: 0.25, X: X1, y: HIP, Z: Z1, p: 0, r: 0, f: 0, s: 0 }, STAND);
  },
  /**
   * Getting into a car through the driver's door, from where he stands beside it (the figure starts there: X, Z from the seat, facing w; see carExit): a step in to
   * the sill, turning to face the car with a hand reaching for the door, he ducks under the roof with the left leg over the sill, sits on the edge of the seat, swings
   * the legs in and turns to the wheel. It ends in exactly the pose of the figure baked into the car (and at its size), at the seat, so the two can trade places.
   */
  carEnter(c) {
    const { K } = c, seat = c.seatY, kS = c.kSeat, at = (t, root, bones) => K.at(t * CAR_IN_Q, root, bones, 0, 0), Z0 = K.cur[ROOT.Z];
    c.calm = true; c.exit = 1.3 * CAR_IN_Q;
    at(0.34, { w: -1.35, X: 0.95, Z: Z0 * 0.9, y: HIP * 0.97 }, { Sp: [0.12, 0, 0], Hd: [0, 0, 0], RU: [-1.25, 0, -0.35], RF: [-0.35, 0, 0], LU: [-0.3, 0, 0.2], LF: [-0.3, 0, 0], LT: [-0.35, 0, 0.1], RT: [0.1, 0, -0.1], LS: [0.35, 0, 0], RS: [0.1, 0, 0] }); // at the sill, the right hand to the door
    at(0.62, { w: -1.2, X: 0.62, Z: Z0 * 0.5, y: 0.8, k: 1 }, { Sp: [0.55, 0, 0], Ch: [0.15, 0, 0], Hd: [-0.4, 0, 0], RU: [-1.3, 0, -0.4], RF: [-0.3, 0, 0], LU: [-0.5, 0, 0.35], LF: [-0.5, 0, 0], LT: [-1, 0, 0.3], RT: [-0.55, 0, -0.1], LS: [0.9, 0, 0], RS: [0.9, 0, 0] }); // ducking in, the left leg over the sill
    at(0.82, { w: -0.9, X: 0.3, Z: Z0 * 0.2, y: seat + 0.12 }, { Sp: [0.25, 0, 0], Ch: [0.05, 0, 0], Hd: [-0.1, 0, 0], RU: [-1.1, 0, -0.3], LU: [-0.6, 0, 0.3], LT: [-1.4, 0, 0.15], RT: [-1.25, 0, -0.05], LS: [0.6, 0, 0], RS: [0.8, 0, 0] }); // sat on the edge of the seat, legs coming in
    at(1, { w: -0.45, X: 0.08, Z: Z0 * 0.03, y: seat + 0.02, k: (1 + kS) / 2 }, { Sp: [-0.05, 0, 0], Ch: [0, 0, 0], Hd: [0, 0, 0], RU: [-0.9, 0.1, -0.1], RF: [-0.5, 0, 0], LU: [-0.8, -0.1, 0.1], LF: [-0.55, 0, 0], LT: [-1.45, 0, 0.05], RT: [-1.45, 0, -0.05], LS: [0.75, 0, 0], RS: [0.75, 0, 0] }); // turning to the wheel
    at(1.3, { w: 0, X: 0, Z: 0, y: seat, p: 0, r: 0, f: 0, s: 0, k: kS }, DRIVE);
  },
  /** Slow: he slumps forward over the tank, hands let go, and slides off the seat to one side. */
  rideSlump(c) {
    const { K, power: pw, y0 } = c, s = c.side || c.s;
    K.at(0.2, { p: 0.12, y: y0 - 0.02, f: 0.05 }, { Sp: [0.7, 0, 0], Ch: [0.2, 0, 0], Hd: [0.55, 0, 0.1 * s], LU: [-0.7, 0, 0.35], RU: [-0.7, 0, -0.35], LF: [-0.35, 0, 0], RF: [-0.35, 0, 0] });
    K.at(0.62, { p: 0.3, r: 0.14 * s, y: y0 - 0.1, f: 0.12, s: -0.04 * s }, { Sp: [0.9, 0, 0], Hd: [0.6, 0.1 * s, 0.15 * s], ...ARMS_LIMP, LU: [-0.25, 0, 0.3] });
    K.at(1.05, { p: 0.28, r: 0.75 * s, y: 0.58, f: 0.2, s: -0.22 * s, w: 0.25 * s }, { LT: [-1.0, 0, 0.5], RT: [-0.7, 0, -0.35], LS: [0.9, 0, 0], RS: [0.8, 0, 0], LU: [-0.5, 0, 0.7], RU: [-0.3, 0, -0.7], Sp: [0.7, 0, 0] });
    K.at(1.34, { p: 0.3, r: HP * s, y: TH + 0.05, f: 0.25, s: -0.32 * s, w: 0.4 * s }, { ...LEGS_CURL, Sp: [0.6, 0, 0], ...ARMS_BELLY, Hd: [0.3, 0.3 * s, 0.1] }, 0.9 + pw * 0.2);
    K.at(1.85, { r: HP * s, y: TH, w: 0.5 * s }, { Hd: [0.2, 0.4 * s, 0.1], LU: [-0.4, 0, 0.6], RU: [-0.5, 0, -0.4] });
    c.res = { face: 'side', side: s, b: 0, end: 1.85 };
  },
  /** Lying where physics has left him (physics/ragdoll.js): from here only the getting up. */
  lieBack(c) { c.res = { face: 'back', b: 0, end: -0.3 }; },
  lieFront(c) { c.res = { face: 'front', b: 0, end: -0.3 }; },
  /** Shot again (or kicked) while he was getting up or knocked down: whatever he was doing, he drops back and goes limp for good. */
  settle(c) {
    const { K } = c, cur = K.cur, p = cur[ROOT.p], b = Math.round(p / TAU) * TAU, pm = p - b, y = cur[ROOT.y], f = cur[ROOT.f];
    const lying = Math.abs(pm) > 1.25 || Math.abs(cur[ROOT.r]) > 1.25 || y < 0.32;
    if (lying) {
      K.at(0.12, { y: y + 0.07, k: 1 }, {}, 0, 0);
      K.at(0.34, { y: Math.max(TH, y) }, { Hd: [cur[B0 + BI.Head * 3], cur[B0 + BI.Head * 3 + 1] + 0.15, 0.1] }, 0.6, 0);
      K.at(1.0, {}, {}, 0, 0);
    } else {
      const dir = pm > 0.15 ? 1 : -1;
      K.at(0.3, { p: b + dir * 1.0, y: 0.4, f: f + 0.18 * dir, k: 1 }, { ...ARMS_LIMP, LT: [-0.7, 0, 0.2], RT: [-0.5, 0, -0.2], LS: [0.9, 0, 0], RS: [0.7, 0, 0], Hd: [dir * -0.2, 0.3, 0.1] });
      K.at(0.55, { p: b + dir * HP, y: TH + 0.03, f: f + 0.3 * dir }, { ...(dir < 0 ? LEGS_BACK : LEGS_FRONT), ...ARMS_OUT }, 1);
      K.at(1.1, { p: b + dir * HP, y: TH }, { Hd: [0, 0.5, 0.1] });
    }
  },
};
const TAU = 2 * PI;
/** Time in the air from height y0 with upward speed vy until the hips are at y1; and the height at time t. */
function airT(vy, y0, y1) { return (vy + Math.sqrt(vy * vy + 19.6 * Math.max(0.01, y0 - y1))) / 9.8; }
function arc(vy, y0, t) { return y0 + vy * t - 4.9 * t * t; }

const STAND = { Sp: [0, 0, 0], Ch: [0, 0, 0], Hd: [0, 0, 0], LU: [0, 0, 0.06], RU: [0, 0, -0.06], LF: [-0.14, 0, 0], RF: [-0.14, 0, 0], LT: [0, 0, 0], RT: [0, 0, 0], LS: [0, 0, 0], RS: [0, 0, 0] };
/**
 * Getting up from wherever he lies (res.face 'back', 'front' or 'side'; res.b is the whole turns of pitch he has done on the way down, which
 * he does not undo): a pause on the ground, then onto an elbow or his hands, a knee, and on his feet. Returns when he starts to move.
 */
function getUp(K, res, lie) {
  const { face, b = 0, side = 1 } = res, up = Math.max(res.end + 0.35, lie - 1.8), f = K.cur[ROOT.f], keep = { f };
  K.at(up, {}, {}, 0, 0);
  if (face === 'front') {         // face down: hands under the chest, push up, a knee, and stand
    K.at(up + 0.5, { p: b + 1.2, y: 0.33, ...keep }, { LU: [-1.2, 0, 0.45], RU: [-1.2, 0, -0.45], LF: [-1.3, 0, 0], RF: [-1.3, 0, 0], LT: [-1.25, 0, 0.12], RT: [-1.2, 0, -0.12], LS: [1.65, 0, 0], RS: [1.6, 0, 0], Sp: [0.2, 0, 0], Hd: [-0.35, 0, 0] });
    K.at(up + 0.95, { p: b + 0.72, y: 0.46, ...keep }, { LU: [-1.45, 0, 0.3], RU: [-0.9, 0, -0.35], LF: [-0.5, 0, 0], RF: [-0.7, 0, 0], LT: [-1.75, 0, 0.1], RT: [-1.1, 0, -0.1], LS: [1.95, 0, 0], RS: [1.35, 0, 0], Sp: [0.5, 0, 0], Hd: [-0.3, 0, 0] });
    K.at(up + 1.35, { p: b + 0.3, y: 0.7, f: f * 0.4 }, { LT: [-1.8, 0, 0.1], RT: [-1.5, 0, -0.1], LS: [1.8, 0, 0], RS: [1.6, 0, 0], LU: [-0.4, 0, 0.35], RU: [-0.4, 0, -0.35], LF: [-0.5, 0, 0], RF: [-0.5, 0, 0], Sp: [0.55, 0, 0], Hd: [-0.1, 0, 0] });
  } else if (face === 'side') {   // on his side: rolls onto an elbow, sits up, and gets his feet under him
    K.at(up + 0.5, { r: side * 0.55, p: -0.15, y: 0.26, ...keep }, { LT: [-1.2, 0, 0.2], RT: [-1.0, 0, -0.2], LS: [1.1, 0, 0], RS: [1.0, 0, 0], LU: [-0.3, 0, 0.9], RU: [-0.9, 0, -0.5], Sp: [0.35, 0, 0], Hd: [0, 0, 0] });
    K.at(up + 0.95, { r: side * 0.1, p: -0.1, y: 0.2, ...keep }, { LT: [-1.5, 0, 0.1], RT: [-1.5, 0, -0.1], LS: [0.3, 0, 0], RS: [0.35, 0, 0], LU: [-0.4, 0, 0.5], RU: [-0.6, 0, -0.5], Sp: [0.4, 0, 0], Hd: [0.1, 0, 0] });
    K.at(up + 1.35, { r: 0, p: 0.25, y: 0.58, f: f * 0.4 }, { LT: [-1.9, 0, 0.1], RT: [-1.6, 0, -0.1], LS: [1.9, 0, 0], RS: [1.7, 0, 0], LU: [-0.3, 0, 0.3], RU: [-0.5, 0, -0.3], Sp: [0.5, 0, 0], Hd: [0.1, 0, 0] });
  } else {                         // on his back (as the old tumble did): sits up on his hands, a knee, and stands
    K.at(up + 0.5, { p: b - 0.5, y: 0.17, ...keep }, { LT: [-1.0, 0, 0.2], RT: [-1.0, 0, -0.2], LS: [0.35, 0, 0], RS: [0.35, 0, 0], LU: [-0.2, 0, 0.9], RU: [-0.9, 0, -0.5], Sp: [0.3, 0, 0], Hd: [0.1, 0, 0] });
    K.at(up + 0.85, { p: b - 0.12, y: 0.17, f: f * 0.95 }, { LT: [-1.5, 0, 0.1], RT: [-1.5, 0, -0.1], LS: [0.2, 0, 0], RS: [0.3, 0, 0], LU: [-0.4, 0, 0.5], RU: [-0.6, 0, -0.5], Sp: [0.35, 0, 0], Hd: [0.1, 0, 0] });
    K.at(up + 1.25, { p: b + 0.25, y: 0.55, f: f * 0.25 }, { LT: [-1.9, 0, 0.1], RT: [-1.6, 0, -0.1], LS: [1.9, 0, 0], RS: [1.7, 0, 0], LU: [-0.3, 0, 0.3], RU: [-0.5, 0, -0.3], Sp: [0.5, 0, 0], Hd: [0.1, 0, 0] });
  }
  K.at(up + 1.7, { p: b, r: 0, s: 0, y: HIP, f: 0 }, STAND, 0, 0);
  return up;
}
/** How a man sits on a motorbike: leaning over the tank, hands out to the bars, thighs forward, knees bent. */
const RIDE = { Sp: [0.32, 0, 0], Ch: [0.1, 0, 0], Hd: [-0.3, 0, 0], LU: [-1.2, 0, 0.3], RU: [-1.2, 0, -0.3], LF: [-0.45, 0, 0], RF: [-0.45, 0, 0], LT: [-1.2, 0, 0.32], RT: [-1.2, 0, -0.32], LS: [1.15, 0, 0], RS: [1.15, 0, 0], LFt: [0, 0, 0], RFt: [0, 0, 0] };
/** Put a person in the riding pose (the starting point of a fall off a bike). */
export function ridePose(h) {
  for (const n of BONES) h.bones[n].rotation.set(0, 0, 0);
  for (const [k, a] of Object.entries(RIDE)) h.bones[AL[k]].rotation.set(a[0], a[1], a[2]);
  h.list[0].position.y = HIP;
}
/**
 * How a man sits at the wheel of a car: exactly the pose of the figure baked into every car (humans.js SEATED), so that the live figure and the baked one can
 * trade places without a visible change: back a little straight, both hands out to the wheel, thighs forward, lower legs down and forward to the pedals.
 */
const DRIVE = { Sp: [-0.07, 0, 0], Ch: [0, 0, 0], Hd: [0, 0, 0], LU: [-0.85, -0.12, 0.08], RU: [-0.85, 0.12, -0.08], LF: [-0.55, 0, 0], RF: [-0.55, 0, 0], LT: [-1.45, 0, 0.05], RT: [-1.45, 0, -0.05], LS: [0.75, 0, 0], RS: [0.75, 0, 0], LFt: [0, 0, 0], RFt: [0, 0, 0] };
/** Put a person in the driving pose (the starting point of getting out of a car, and where getting in ends). */
export function drivePose(h) {
  for (const n of BONES) h.bones[n].rotation.set(0, 0, 0);
  for (const [k, a] of Object.entries(DRIVE)) h.bones[AL[k]].rotation.set(a[0], a[1], a[2]);
  h.list[0].position.y = HIP;
}
const FRONT_HIT = ['topple', 'topple', 'clutch', 'clutch', 'sit', 'headshot', 'spin', 'gut'];   // pushed backwards
const BACK_HIT = ['plant', 'plant', 'crumple', 'crumple', 'gut', 'headshot', 'spin'];            // pushed forwards

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _s = new THREE.Vector3(), out = new Float32Array(NCH), contacts = [], SHOVE = [0, 0];
const SOLID = ['Head', 'Chest', 'Hips', 'LeftHand', 'RightHand', 'LeftShin', 'RightShin', 'LeftFoot', 'RightFoot']; // the points of a body that may not go through a car
const SPRING = ['Spine', 'Chest', 'Head', 'LeftUpperArm', 'RightUpperArm', 'LeftForearm', 'RightForearm', 'LeftThigh', 'RightThigh', 'LeftShin', 'RightShin'];
let serial = 0;
/** What the rest of Death asks of a track, for a performance of clips: how long it is, and when he hits the ground. */
const planTrack = (P) => ({ end: P.end, events: P.events.filter((e) => e.e === 'land').map((e) => ({ t: e.t, s: e.s ?? 1 })) });
/** Game time in seconds, for dating hits (so a body that was shot a while ago, out of sight, is not seen falling now). */
export const now = { t: 0 };

class Death {
  /**
   * o.plan: clips of his own instead of a fall (takedown.js), with size (his scale), clock() (whose time it runs on), wound (the bone that bleeds) and dry (it does not bleed yet).
   * o: { x, z, heading, lethal, lie (seconds until a knocked-down man gets up), instant (skip to the end), info: { dx, dz (which way he is pushed), power, head, kind: 'bullet'|'blast'|'car'|'melee', speed }, vx, vz }
   */
  constructor(deaths, human, o) {
    const g = (this.g = deaths.g), info = o.info || {}, id = ++serial; human.shade?.hide();
    Object.assign(this, { human, group: human.group, lethal: !!o.lethal, bx: o.x, bz: o.z, heading: o.heading, t: 0, tc: 0, stall: 0, gone: false, landed: false, id, bleedT: 0, twitchT: 0, slid: 0, dustT: 0, lieEnd: Infinity });
    const start = {}; for (const n of BONES) { const r = human.bones[n].rotation; start[n] = [r.x, r.y, r.z]; }
    const hips0 = o.hips ?? HIP, power = info.power ?? 0.6, s = o.side || sgn(), q = rnd(0.88, 1.15);
    // which way is he pushed, and which way is he facing: from the front he falls back, from behind forward
    let dx = info.dx ?? Math.sin(o.heading + PI), dz = info.dz ?? Math.cos(o.heading + PI); const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const rel = angleWrap(Math.atan2(dx, dz) - o.heading), front = Math.abs(rel) > HP;  // |rel| > 90°: the push goes against the way he faces
    let name;
    if (o.plan) name = 'held';
    else if (o.fall && (FALLS[o.fall] || performs(human, o.fall))) name = o.fall;                    // chosen by the owner (falling off a bike)
    else if (!o.lethal) name = 'tumble';
    else if (info.kind === 'car') name = 'car';
    else if (info.kind === 'blast' || (power > 1.25 && front && Math.random() < 0.6)) name = 'fly';
    else if (info.head && Math.random() < 0.7) name = 'headshot';
    else { const pool = front ? FRONT_HIT : BACK_HIT; name = pool[(Math.random() * pool.length) | 0]; }
    if (g.deathForce && !o.plan && FALLS[g.deathForce] && (o.lethal || g.deathForce === 'tumble')) name = g.deathForce; // debugging: G.deathForce = 'plant' in the console
    this.name = name;
    // line him up with the push: the ones that fall backwards put their back to it, the ones that go face first their front
    const d = front ? 1 : -1, toPush = Math.atan2(dx, dz);
    this.align = ['topple', 'clutch', 'sit', 'fly', 'car'].includes(name) ? angleWrap(toPush + (d > 0 ? PI : 0) - o.heading) : name === 'plant' ? angleWrap(toPush - o.heading) : 0;
    this.size = o.size || 1; this.clock = o.clock || null; this.wound = o.wound || 'Chest'; this.dry = !!o.dry;
    const acts = !!o.plan || performs(human, name);                            // Calvin: a Blender clip (calvinacts.js) instead of the keyframes below
    const K = new Keys(start, hips0, o.k0 ?? 1, o.root), c = {
      K, sp: q, s, side: o.side, d, power, lie: o.lie ?? 9, y0: hips0, speed: o.speed || Math.hypot(o.vx || 0, o.vz || 0), lethal: this.lethal, zOut: o.zOut || 0,
      stepX: o.stepX || 0, stepZ: o.stepZ || 0, seatY: o.seatY ?? hips0, kSeat: o.kSeat ?? 0.95,
    };
    if (o.plan) this.plan = o.plan;
    else if (acts) this.plan = perform(name, o, this, capture(human, o.x, surface.y(o.x, o.z), o.z, o.heading));
    else FALLS[name](c);
    this.ride = name.startsWith('ride') || name === 'carBail';
    // a man who jumps out of a car (or off a bike) is a solid thing: he may not go through any car, the one he leaves included once he is out of its door
    this.car = o.car || null; this.solid = !!o.solid; this.exitT = c.exit || 0; this.px = o.x; this.pz = o.z;
    if (acts) { this.exitT = this.plan.exit; this.lieEnd = this.plan.lieEnd; c.calm = this.plan.calm; }
    else if (!this.lethal && c.res) this.lieEnd = getUp(K, c.res, c.lie);   // knocked down, not killed: he gets up again
    this.track = acts ? planTrack(this.plan) : new Track(K.list);
    this.events = this.track.events.map((e) => ({ ...e, done: false }));
    // how far and how fast he slides
    let push = { bullet: 0.1 + power * 0.5, melee: 0.5, blast: 5.5 + power * 2, car: Math.min(10, 2 + (info.speed || 8) * 0.55) }[info.kind || 'bullet'] ?? 0.5;
    if (name === 'tumble') push = Math.min(push, 0.45); // he gets up where he fell
    if (this.ride) push = Math.min(push, 0.6);
    if (c.calm || o.plan) push = 0;                                  // getting in or out of a car: nobody pushes him
    const carry = o.carry ?? 0.3;                         // how much of the speed he had (a rider: nearly all of it) he keeps
    this.vx = dx * push + (o.vx || 0) * carry; this.vz = dz * push + (o.vz || 0) * carry;
    this.fly = name === 'fly' || name === 'car' || this.ride;
    this.spring = SPRING.map(() => ({ x: [0, 0, 0], v: [0, 0, 0] }));
    this.gy = surface.y(o.x, o.z); this.atOnce = !!o.instant || name === 'carExit' || this.ride; this.power = power; this.look = o.look;
    human.list[0].position.y = HIP; this.info = o.info || null;
    if (['spin', 'plant', 'crumple', 'clutch', 'gut'].includes(name) && !o.instant) { const e = this.events.find((q) => q.s >= 0.75); if (e) g.sound.impacts?.stumble(this, o.x, this.gy, o.z, e.t); }   // (the ones that stagger before they go down)
    this.jolts = [0.35, 0.9, 1.7].map((j) => ({ t: this.track.end + j, done: !this.lethal }));
    if (o.instant) { this.tc = this.track.end + 5; this.landed = this.pooled = true; for (const e of this.events) e.done = true; for (const j of this.jolts) j.done = true; this.bx += dx * 0.4; this.bz += dz * 0.4; this.vx = this.vz = 0; }
    this.apply(0);
    if (o.instant && this.lethal) { this.group.updateMatrixWorld(true); const [x, z] = this.poolSpot(); g.fx?.pool(x, z, 1, 0, undefined, true); }
  }
  /** Where the blood collects: under the chest. */
  poolSpot() {
    this.human.bones[this.wound].getWorldPosition(_v);
    return [_v.x, _v.z];
  }
  get lying() { return this.landed; }
  /** Is he (as good as) still in the seat of the car he is getting into or out of: his hips within a step of it? */
  get inCar() { return this.within(0.3); }
  within(r) {
    if (!this.car) return false;
    const at = this.g.ejected.seatAt(this.car);
    return Math.hypot(this.px - at.x, this.pz - at.z) < r;
  }
  get done() { return this.tc >= this.track.end; }
  /** Which way he faces now (the heading he fell with, turned by the fall): where he stands when he is up again. */
  get yaw() { return this.heading + this.yawNow; }
  /** Seconds until the track runs out (a man who is getting up: until he is on his feet). */
  eta() { return Math.max(0, this.track.end - this.tc) + Math.max(0, this.stall); }
  /** Is he still on the ground, not yet starting to get up? */
  get down() { return this.landed && this.tc < this.lieEnd - 0.05; }
  /** Let go of the body: the owner takes over again (a man who got up, or a corpse that is gone). */
  release() {
    if (this.gone) return;
    if (this.plan) { // (walking goes on from the pose he ends in, and from where he is, not from where the clip was laid)
      const f = standing(this.plan.out), yaw = this.yaw;
      if (!this.lethal) this.human.moves?.resume(f);
      this.gone = true; this.group.position.set(this.px, this.gy, this.pz); this.group.rotation.set(0, yaw, 0); this.group.scale.set(1, 1, 1); poseBones(this.human.list, f); this.human.motion.reset(this.gy - ground.y(this.px, this.pz));
      return;
    }
    this.gone = true; this.group.quaternion.identity(); this.group.rotation.set(0, this.heading, 0); this.group.scale.set(1, 1, 1); this.human.list[0].position.y = HIP;
  }

  /** The clips are cut short and another fall takes over from the pose he is in: the body as the keyframes above expect it, upright on its hips. */
  quit() {
    this.gone = true; const { list } = this.human;
    list.forEach((b) => { if (b !== list[0] && !BONES.includes(b.name)) b.quaternion.identity(); });
    list[0].quaternion.identity(); list[0].position.set(0, HIP, 0);
  }

  /**
   * A body on the ground is hit (a kick, a stomp, a bullet). It jerks and the blood runs; if it was only knocked down it stays down a
   * moment longer, and if this finishes it, it drops back and goes limp for good (`dead`).
   */
  struck(info, dead, power = 0.6) {
    if (this.gone) return;
    const g = this.g, fx = g.fx, dx = info?.dx ?? 0, dz = info?.dz ?? 0;
    this.jolt(0.7 + power * 0.8, 1.4);
    if (!info?.heard) g.sound.thud?.(0.4 + power * 0.5);                                 // (heard: the blow has made its own sound, combat.js)
    this.vx += dx * (0.5 + power) * 0.9; this.vz += dz * (0.5 + power) * 0.9;
    if (dead && !this.lethal) this.relapse();
    else if (!this.lethal && this.down) this.stall = Math.max(this.stall, 1.1 + power);   // stays down: the get-up waits
    if (this.lethal && fx) { this.human.bones.Chest.getWorldPosition(_v); fx.hit(_v.x, Math.max(0.1, _v.y), _v.z, { x: dx, y: 0.5, z: dz }, 0.4 + power * 0.4, false); }
  }
  /** Knocked down, then finished off: from the pose he is in, drop back and lie still. */
  relapse() {
    const K = this.plan ? null : Keys.from(this.track.sample(this.tc, out)), c = { K };
    if (!K) this.plan = collapse(copyFrame(newFrame(), this.plan.sample(this.tc)));
    else FALLS.settle(c);
    this.lethal = true; this.stall = 0; this.lieEnd = Infinity;
    this.exitT = 0; this.freed = true; this.soft = !!this.car; if (this.car) this.solid = true;   // (he is no longer in the grip of the car he was leaving: it is a wall now, and eases him off if he fell against it)
    this.track = K ? new Track(K.list) : planTrack(this.plan); this.tc = 0;
    this.events = this.track.events.map((e) => ({ ...e, done: false }));
    this.jolts = [0.35, 0.9, 1.7].map((j) => ({ t: this.track.end + j, done: false }));
    if (!this.pooled && this.g.fx) { this.pooled = true; this.group.updateMatrixWorld(true); const [x, z] = this.poolSpot(); this.g.fx.pool(x, z, clamp(0.7 + this.power * 0.4, 0.7, 1.5), 0.4); }
  }

  update(dt) {
    if (this.gone) return;
    this.t += dt;
    if (this.clock) this.tc = this.clock(); else if (this.stall > 0) this.stall -= dt; else this.tc = Math.max(0, this.tc + dt * (this.back ? -2 : 1));   // (back: he thinks better of getting in, main.js cancelBoarding)
    const g = this.g, fx = g.fx, t = this.tc;
    for (const e of this.events) if (!e.done && t >= e.t) { e.done = true; this.impact(e.s); }
    if (this.car && this.exitT > 0 && !this.freed) { // still in the grip of the machine he is leaving: he goes along with it exactly, and only then flies on
      if (t < this.exitT) { this.vx = this.car.vx; this.vz = this.car.vz; } else { this.freed = true; this.vx *= 0.95; this.vz *= 0.95; }
    }
    // the body slides on, and walls stop it. On a road it skids: a steady drag rather than a sudden stop
    const sp = Math.hypot(this.vx, this.vz);
    if (sp > 0.02) {
      let k = Math.exp(-(this.landed ? (this.ride ? 0.45 : 4.2) : this.fly ? 0.25 : 0.5) * dt);
      if (this.landed && this.ride) k *= Math.max(0, sp - 6.5 * dt) / sp;
      this.vx *= k; this.vz *= k; this.bx += this.vx * dt; this.bz += this.vz * dt;
      for (const c of circleContacts(g.grid, this.bx, this.bz, 0.35, contacts)) { this.bx += c.nx * c.pen; this.bz += c.nz * c.pen; const vn = this.vx * c.nx + this.vz * c.nz; if (vn < 0) { if (vn < -1.2) g.sound.impacts?.wall(this, this.bx, this.gy, this.bz, -vn); this.vx -= vn * c.nx * 1.4; this.vz -= vn * c.nz * 1.4; } }
      if (this.landed && this.lethal && sp > 1.1) { this.slid += sp * dt; if (this.slid > 0.45) { this.slid = 0; fx?.smear(this.bx, this.bz, 0.4); } }
      // a body dragged along the road kicks up dust, and a rider's scraping gear throws sparks
      if (this.landed && this.ride && sp > 2.2 && fx) {
        this.dustT -= dt;
        if (this.dustT <= 0) {
          this.dustT = 0.045;
          const y = surface.y(this.bx, this.bz);
          fx.smoke.emit({ x: this.bx + rnd(-0.25, 0.25), y: y + 0.1, z: this.bz + rnd(-0.25, 0.25), vx: this.vx * 0.2 + rnd(-0.4, 0.4), vy: rnd(0.2, 0.8), vz: this.vz * 0.2 + rnd(-0.4, 0.4), life: rnd(0.7, 1.2), s0: 0.18, s1: rnd(0.7, 1.2), a: 0.2 + Math.min(0.25, sp * 0.015), r: 0.62, g: 0.58, b: 0.52, drag: 1.4, rise: 0.2 });
          if (sp > 5 && Math.random() < 0.55) fx.drops.emit({ x: this.bx + rnd(-0.2, 0.2), y: y + 0.08, z: this.bz + rnd(-0.2, 0.2), vx: this.vx * 0.5 + rnd(-1.5, 1.5), vy: rnd(0.8, 2.2), vz: this.vz * 0.5 + rnd(-1.5, 1.5), life: 0.35, s0: 0.02, s1: 0.01, a: 1, r: 1, g: 0.68, b: 0.25, grav: 9.8, drag: 0.2, kind: 2, spin: 0 });
        }
      }
    }
    // blood: a trail while he is still going down, and a slow drip from the wound afterwards
    if (this.lethal && !this.dry && fx && t < this.track.end + 1.5) {
      this.bleedT -= dt;
      if (this.bleedT <= 0) {
        this.bleedT = t < this.track.end * 0.8 ? 0.09 : 0.35;
        this.human.bones[this.wound].getWorldPosition(_v);
        fx.drops.emit({ x: _v.x, y: _v.y, z: _v.z, vx: rnd(-0.6, 0.6) + this.vx * 0.5, vy: rnd(0, 0.8), vz: rnd(-0.6, 0.6) + this.vz * 0.5, life: 1.5, s0: rnd(0.02, 0.04), a: 0.95, r: 0.4, g: 0.03, b: 0.04, grav: 9.8, drag: 0.5, kind: 1, spin: 0 });
      }
    }
    // a dead man's last twitches
    for (const j of this.jolts) if (!j.done && t >= j.t) { j.done = true; this.jolt(0.25 + Math.random() * 0.25, 0.4); }
    this.apply(dt);
    if (this.solid) this.collide(dt);
  }

  /**
   * A body is a hard thing: points on him (head, chest, hips, hands, knees and feet) are kept out of every car's outline, below the roof, and the whole body
   * is shoved aside by whatever is deepest in. The car he is climbing out of does not count until he is out of its door (`exitT`): before that he is
   * kept on his way through it by the jump's own path (FALLS.carBail), which is what forces him out of the side.
   */
  collide(dt = 0) {
    const cars = this.g.cars; if (!cars) return;
    const left = this.car, skip = this.tc < this.exitT ? left : null;
    // the car he has just left (or fell against) only eases him out of it, so that a knee or a foot that is still inside its outline slides clear and does not make him jump
    const easy = !skip && left && cars.includes(left) && (this.soft || this.tc < this.exitT + 0.4) ? left : null;
    this.group.updateMatrixWorld(true);
    let [ax, az] = this.shove(cars, skip, easy, 0, 0);
    if (easy) {
      let [ex, ez] = this.shove(cars, null, null, ax, az, easy);
      const m = Math.hypot(ex, ez), lim = dt * (this.soft ? 2 : 3);
      if (dt > 0 && m > lim) { ex *= lim / m; ez *= lim / m; }
      ax += ex; az += ez;
    }
    if (!ax && !az) return;
    const m = Math.hypot(ax, az), nx = ax / m, nz = az / m, vn = this.vx * nx + this.vz * nz;
    if (vn < 0) { this.vx -= vn * nx; this.vz -= vn * nz; }  // (what he had going into the car stops)
    this.bx += ax; this.bz += az; this.px += ax; this.pz += az;
    this.group.position.x += ax; this.group.position.z += az;
  }
  /** How far the body has to move to be out of the cars (not `skip`, not `easy`; or only `only`), starting from the shift (ox, oz): [dx, dz]. */
  shove(cars, skip, easy, ox, oz, only = null) {
    const bones = this.human.bones;
    let ax = ox, az = oz;
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      for (const car of cars) {
        if (only ? car !== only : car === skip || car === easy) continue;
        const reach = car.spec.len / 2 + 2.4;
        if (Math.abs(car.x - this.px - ax) > reach || Math.abs(car.z - this.pz - az) > reach) continue;
        for (const n of SOLID) {
          bones[n].getWorldPosition(_s);
          if (_s.y > 1.7) continue;
          const d = carPush(_s.x + ax, _s.z + az, car, n === 'Chest' || n === 'Hips' ? 0.2 : 0.14);
          if (d) { ax += d[0]; az += d[1]; moved = true; }
        }
      }
      if (!moved) break;
    }
    SHOVE[0] = ax - ox; SHOVE[1] = az - oz;
    return SHOVE;
  }

  impact(s) {
    const g = this.g, fx = g.fx;
    // how fast he comes down: a fall from his own height at s 1 (3.5 m/s), and with a part of the speed he is thrown along at
    const sp = Math.hypot(this.vx, this.vz), v = this.fly ? Math.hypot(3.5 * s, 0.4 * sp) : 3.5 * s, bonnet = this.name === 'car' && this.tc < 0.2;   // (bonnet: the car that throws him, heard already: main.js)
    if (!bonnet && !g.sound.impacts?.land(this, { x: this.px, y: this.gy, z: this.pz, v, slide: sp, last: !this.events.some((e) => !e.done), dead: this.lethal, back: ['tumble', 'topple', 'sit'].includes(this.name), info: this.info })) g.sound.thud?.(s * (this.fly ? 1.3 : 1));
    this.jolt(s, 1);
    if (!this.landed) {
      this.landed = true;
      if (this.lethal && fx && !this.pooled) {
        this.pooled = true;
        const [x, z] = this.poolSpot();
        fx.pool(x, z, clamp(0.7 + this.power * 0.4, 0.7, 1.5), 0.5);
        fx.hit(x, 0.25, z, { x: this.vx * 0.1, y: 0.2, z: this.vz * 0.1 }, 0.35, false);
      }
    }
  }
  /** Shake the limbs: the thud of the landing (or a twitch). */
  jolt(s, k) {
    SPRING.forEach((n, i) => { const sp = this.spring[i], a = n.includes('Arm') || n.includes('Forearm') ? 5 : n === 'Head' ? 4 : 2.5; sp.v[0] += rnd(-1, 1) * s * a * k; sp.v[2] += rnd(-1, 1) * s * a * 0.5 * k; });
  }

  /** The clip pose of this moment, on the ground where he is. */
  applyPlan(dt) {
    const f = this.plan.sample(this.tc), h = this.human, yaw = this.heading + this.align * ease(this.t / 0.3), s = Math.sin(yaw), c = Math.cos(yaw), k = f.k || 1, z = this.size;   // (z: a man a little taller or shorter than the clip's)
    this.px = this.bx + z * (c * f.hips[0] + s * f.hips[2]); this.pz = this.bz + z * (c * f.hips[2] - s * f.hips[0]);
    const atCar = this.plan.calm && (!this.exitT || this.tc < this.exitT);      // (at the car's door or in its seat he is on the car's height, not on the land's, which lies lower)
    this.gy += (surface[atCar ? 'car' : 'y'](this.px, this.pz) - this.gy) * (dt ? 1 - Math.exp(-(this.plan.calm ? 7 : 16) * dt) : this.atOnce ? 1 : 0);   // (from the height he stood at, over a moment)
    this.yawNow = angleWrap(yaw - this.heading + facing(f));
    this.group.rotation.set(0, yaw, 0); this.group.scale.setScalar(k * z); this.group.position.set(this.bx, this.gy, this.bz);
    h.frame = f; poseBones(h.list, f, [f.hips[0] / k, f.hips[1] / k, f.hips[2] / k]);
    this.ring(dt);
    SPRING.forEach((n, i) => { const x = this.spring[i].x; if (x[0] || x[2]) h.bones[n].quaternion.multiply(_q.setFromEuler(_e.set(x[0], 0, x[2]))); });
    if (this.car && this.plan.board) { if (!this.car.spec.bike) boardFit(h, this.car, this.name, this.tc, clamp(this.plan.curve('door', this.tc) / 1.2, 0, 1)); else if (this.name !== 'unseat') mountFit(h, this.car, this.tc, this.plan.end, this.name === 'mount'); }      // (through this car's door, over its sill and under its roof: seatfit.js)
    if (this.other) (this.legs ??= new LegRoom()).apart(h, this.other, this.tc, 0.3);      // (the man he drags out of the car: beside him, not through him)
    if (!this.lethal && this.landed && this.tc < this.lieEnd) h.bones.Chest.quaternion.multiply(_q.setFromEuler(_e.set(Math.sin(this.t * 4.2) * 0.03, 0, 0)));   // (getting his breath back)
  }
  /** The springs of the limbs, critically-ish damped, so a landing rings for a moment. */
  ring(dt) {
    const om = 22, ze = 0.32, n = Math.min(60, Math.ceil(dt / 0.008)), hh = n ? dt / n : 0;   // small steps, so a long frame cannot make it blow up
    for (let k = 0; k < n; k++) for (const sp of this.spring) for (let a = 0; a < 3; a++) { sp.v[a] += (-om * om * sp.x[a] - 2 * ze * om * sp.v[a]) * hh; sp.x[a] = clamp(sp.x[a] + sp.v[a] * hh, -0.7, 0.7); }
  }

  apply(dt) {
    if (this.plan) return this.applyPlan(dt);
    const o = this.track.sample(this.tc, out), h = this.human;
    const w = (this.yawNow = o[ROOT.w] + this.align * ease(this.t / 0.3));
    const yaw = this.heading + w, f = o[ROOT.f], s = o[ROOT.s], sin = Math.sin(yaw), cos = Math.cos(yaw);
    const X = o[ROOT.X], Z = o[ROOT.Z], hs = Math.sin(this.heading), hc = Math.cos(this.heading); // (out of the side of the car, and along it)
    this.gy += (surface.y(this.bx, this.bz) - this.gy) * (dt ? 1 - Math.exp(-16 * dt) : 1);
    _e.set(o[ROOT.p], yaw, o[ROOT.r], 'YXZ'); _q.setFromEuler(_e);
    _v.set(this.bx + sin * f + cos * s + hc * X + hs * Z, this.gy + o[ROOT.y], this.bz + cos * f - sin * s - hs * X + hc * Z);   // the hips
    this.px = _v.x; this.pz = _v.z;                                                           // (where he is: the base, plus how far he has gone out of the car)
    const k = o[ROOT.k];                                                                       // (the size: 1, or the seated figure's when climbing in or out of a car)
    _w.set(0, HIP * k, 0).applyQuaternion(_q);                                                 // the group's origin is at the feet, HIP below the hips
    this.group.quaternion.copy(_q); this.group.scale.setScalar(k); this.group.position.copy(_v).sub(_w);
    this.ring(dt);
    BONES.forEach((n, i) => {
      const b = h.bones[n], j = SPRING.indexOf(n), c = B0 + i * 3, sp = j >= 0 ? this.spring[j].x : null;
      b.rotation.set(o[c] + (sp ? sp[0] : 0), o[c + 1], o[c + 2] + (sp ? sp[2] : 0));
    });
    h.list[0].position.y = HIP;
  }
}

export class Deaths {
  constructor(g) { this.g = g; this.list = []; }
  /** Begin a fall on `human` (see Death for the options). Returns the handle the owner keeps until `gone`. */
  start(human, o) { const d = this.physical(human, o) || new Death(this, human, o.fall === 'thrown' ? { ...o, fall: o.or || 'rideTumble' } : o); this.list.push(d); return d; }
  /** He gets up from his hands and knees at (x, z), as from under something (out of a car that lies on its roof). Null without the clips. */
  crawl(human, x, z, heading) { const c = clip('getup_front'), plan = c && arise(c.sample(0, newFrame())); if (!plan) return null; const d = new Death(this, human, { x, z, heading, lethal: false, size: 1, plan, info: { kind: 'melee', power: 0.2 } }); this.list.push(d); return d; }
  /** Struck by a car, blown off his feet or thrown out of a wreck: a body with weight (physics/ragdoll.js), if he is near enough to be seen and there are not too many already. */
  physical(human, o) {
    const g = this.g, info = o.info || {}, kind = info.kind; if (g.noRagdolls || o.plan || o.instant || (o.fall && o.fall !== 'thrown') || !(kind === 'car' || kind === 'blast' || o.fall === 'thrown') || human.fused) return null;
    const c = g.camera?.position, P = g.player, his = human === P?.human;   // (Calvin always has a body: he is the one who is looked at, however far the camera has been left behind and however many others lie about)
    if (!his && (Math.hypot(o.x - (c?.x ?? P?.x ?? o.x), o.z - (c?.z ?? P?.z ?? o.z)) > LIMIT.far || this.list.filter((d) => d.phys && !d.asleep && !d.rise).length >= LIMIT.active)) return null;
    const dx = info.dx ?? 0, dz = info.dz ?? 0, p = info.power ?? 0.6; let kick = null;
    if (kind === 'blast') { const v = (3 + p * 3.2) * rnd(0.8, 1.2), up = 2.2 + p * 2 * rnd(0.8, 1.2), low = surface.y(o.x, o.z), over = rnd(-1.6, 1.6); kick = (i, at) => { const k = 1 + (at.y - low - 0.9) * over * 0.4; return [dx * v * k + rnd(-0.6, 0.6), up, dz * v * k + rnd(-0.6, 0.6)]; }; }   // (it does not catch head and feet alike: he turns over)
    const make = (r) => { const plan = r.keys ? null : arise(capture(human, r.x, surface.y(r.x, r.z), r.z, r.heading)); return new Death(this, human, plan ? { x: r.x, z: r.z, heading: r.heading, lethal: false, size: 1, plan, info: { kind: 'melee', power: 0.2 } } : { x: r.x, z: r.z, heading: r.heading, lethal: false, fall: r.back ? 'lieBack' : 'lieFront', hips: TH, lie: 0, k0: r.size, root: { p: r.back ? -HP : HP, y: TH }, info: { kind: 'step' } }); };
    return new Ragdoll(this, human, { ...o, lie: o.lie > 30 ? undefined : Math.max(0.5, (o.lie ?? 5) - 3), kick, v: o.v || (o.fall === 'thrown' ? [o.vx || 0, o.vy || 0, o.vz || 0] : info.own || [0, 0, 0]) }, make);
  }
  update(dt) {
    now.t += dt;
    const eye = this.g.playerPos?.(); for (const d of this.list) { d.update(dt); if (d instanceof Death && !d.gone && !d.plan?.calm && !(d.car && d.tc < d.exitT) && (!eye || Math.hypot(d.px - eye.x, d.pz - eye.z) < 50)) settle(d.human, dt, (d.lifted ??= {})); }   // (nobody lies in the road up to his ribs: physics/skin.js)
    this.list = this.list.filter((d) => !d.gone);
  }
  clear() { for (const d of this.list) d.release(); this.list = []; }
}
