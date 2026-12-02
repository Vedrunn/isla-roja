// Deaths: every way down. A man shot in the chest falls backwards, one shot in the back folds at the knees and goes face first, a
// gut shot doubles over and curls up, a headshot cuts the strings. A blast throws him through the air, a car sends him over the
// bonnet. A man who was only knocked over lies a while and then gets up again.
//
// Each fall is a short list of keyframes (the pose of all thirteen limb bones, plus where the hips are and how the body is
// tipped) played through monotone cubic splines on the same skeleton the person walks with. The key before a landing is a hard
// corner, so a body arrives with a thump instead of a glide; after it a damped spring layer shakes the limbs, and the body
// slides on, bleeds into a pool and twitches. Every fall is jittered a little, so no two look the same.
import * as THREE from 'three';
import { angleWrap, clamp } from './util.js';
import { circleContacts } from './world.js';
import { surface } from './fx.js';

const HIP = 0.96, TH = 0.16, PI = Math.PI, HP = PI / 2;
const BONES = ['Spine', 'Chest', 'Head', 'LeftUpperArm', 'RightUpperArm', 'LeftForearm', 'RightForearm', 'LeftThigh', 'RightThigh', 'LeftShin', 'RightShin', 'LeftFoot', 'RightFoot'];
const AL = { Sp: 'Spine', Ch: 'Chest', Hd: 'Head', LU: 'LeftUpperArm', RU: 'RightUpperArm', LF: 'LeftForearm', RF: 'RightForearm', LT: 'LeftThigh', RT: 'RightThigh', LS: 'LeftShin', RS: 'RightShin', LFt: 'LeftFoot', RFt: 'RightFoot' };
const BI = Object.fromEntries(BONES.map((n, i) => [n, i])), ROOT = { p: 0, r: 1, w: 2, y: 3, f: 4, s: 5 }, NCH = 6 + BONES.length * 3;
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
  constructor(start, hips) { this.cur = new Float32Array(NCH); this.list = []; this.t = 0; BONES.forEach((n, i) => this.cur.set(start[n], 6 + i * 3)); this.cur[ROOT.y] = hips; this.push(0, 0); }
  push(t, imp) { this.list.push({ t, v: Float32Array.from(this.cur), imp }); }
  /** @param bones aliases → [x, y, z]  @param j jitter */
  at(t, root = {}, bones = {}, imp = 0, j = 0.09) {
    for (const [k, v] of Object.entries(root)) this.cur[ROOT[k]] = v;
    for (const [k, a] of Object.entries(bones)) { const i = 6 + BI[AL[k]] * 3; this.cur[i] = a[0] + rnd(-j, j); this.cur[i + 1] = a[1] + rnd(-j, j); this.cur[i + 2] = a[2] + rnd(-j, j); }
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
    const { K, sp: q, lie } = c;
    K.at(0.1 * q, { p: -0.12, y: HIP - 0.03, f: -0.05 }, { ...ARMS_JERK, Hd: [-0.3, 0, 0] });
    K.at(0.34 * q, { p: -0.25, y: 0.66, f: -0.2 }, { LT: [-0.9, 0, 0.1], RT: [-0.7, 0, -0.1], LS: [0.8, 0, 0], RS: [0.6, 0, 0], LU: [-0.7, 0, 0.8], RU: [-0.5, 0, -0.8], Sp: [0.1, 0, 0] });
    K.at(0.54 * q, { p: -0.4, y: 0.2, f: -0.34 }, { ...LEGS_SIT, ...ARMS_OUT }, 1);
    K.at(0.86 * q, { p: -HP, y: TH + 0.01, f: -0.4 }, { LT: [-0.5, 0, 0.2], RT: [-0.9, 0, -0.2], LS: [0.8, 0, 0], RS: [1.2, 0, 0], ...ARMS_OUT, Hd: [-0.1, 0.4, 0.1] }, 0.8);
    const up = Math.max(1.3, lie - 1.8); // when he starts to get up
    K.at(up, { p: -HP, y: TH, f: -0.4 }, { Hd: [-0.1, 0.4, 0.1] });
    K.at(up + 0.5, { p: -0.5, y: 0.17, f: -0.4 }, { LT: [-1.0, 0, 0.2], RT: [-1.0, 0, -0.2], LS: [0.35, 0, 0], RS: [0.35, 0, 0], LU: [-0.2, 0, 0.9], RU: [-0.9, 0, -0.5], Sp: [0.3, 0, 0], Hd: [0.1, 0, 0] });
    K.at(up + 0.85, { p: -0.12, y: 0.17, f: -0.38 }, { LT: [-1.5, 0, 0.1], RT: [-1.5, 0, -0.1], LS: [0.2, 0, 0], RS: [0.3, 0, 0], LU: [-0.4, 0, 0.5], RU: [-0.6, 0, -0.5], Sp: [0.35, 0, 0], Hd: [0.1, 0, 0] });
    K.at(up + 1.25, { p: 0.25, y: 0.55, f: -0.1 }, { LT: [-1.9, 0, 0.1], RT: [-1.6, 0, -0.1], LS: [1.9, 0, 0], RS: [1.7, 0, 0], LU: [-0.3, 0, 0.3], RU: [-0.5, 0, -0.3], Sp: [0.5, 0, 0], Hd: [0.1, 0, 0] });
    K.at(up + 1.7, { p: 0, y: HIP, f: 0 }, { Sp: [0, 0, 0], Ch: [0, 0, 0], Hd: [0, 0, 0], LU: [0, 0, 0.06], RU: [0, 0, -0.06], LF: [-0.14, 0, 0], RF: [-0.14, 0, 0], LT: [0, 0, 0], RT: [0, 0, 0], LS: [0, 0, 0], RS: [0, 0, 0] }, 0, 0);
  },
};
const FRONT_HIT = ['topple', 'topple', 'clutch', 'clutch', 'sit', 'headshot', 'spin', 'gut'];   // pushed backwards
const BACK_HIT = ['plant', 'plant', 'crumple', 'crumple', 'gut', 'headshot', 'spin'];            // pushed forwards

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), out = new Float32Array(NCH), contacts = [];
const SPRING = ['Spine', 'Chest', 'Head', 'LeftUpperArm', 'RightUpperArm', 'LeftForearm', 'RightForearm', 'LeftThigh', 'RightThigh', 'LeftShin', 'RightShin'];
let serial = 0;
/** Game time in seconds, for dating hits (so a body that was shot a while ago, out of sight, is not seen falling now). */
export const now = { t: 0 };

class Death {
  /**
   * o: { x, z, heading, lethal, lie (seconds until a knocked-down man gets up), instant (skip to the end), info: { dx, dz (which way he is pushed), power, head, kind: 'bullet'|'blast'|'car'|'melee', speed }, vx, vz }
   */
  constructor(deaths, human, o) {
    const g = (this.g = deaths.g), info = o.info || {}, id = ++serial;
    Object.assign(this, { human, group: human.group, lethal: !!o.lethal, bx: o.x, bz: o.z, heading: o.heading, t: 0, gone: false, landed: false, id, bleedT: 0, twitchT: 0, slid: 0 });
    const start = {}; for (const n of BONES) { const r = human.bones[n].rotation; start[n] = [r.x, r.y, r.z]; }
    const hips0 = HIP, power = info.power ?? 0.6, s = sgn(), q = rnd(0.88, 1.15);
    // which way is he pushed, and which way is he facing: from the front he falls back, from behind forward
    let dx = info.dx ?? Math.sin(o.heading + PI), dz = info.dz ?? Math.cos(o.heading + PI); const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const rel = angleWrap(Math.atan2(dx, dz) - o.heading), front = Math.abs(rel) > HP;  // |rel| > 90°: the push goes against the way he faces
    let name;
    if (!o.lethal) name = 'tumble';
    else if (info.kind === 'car') name = 'car';
    else if (info.kind === 'blast' || (power > 1.25 && front && Math.random() < 0.6)) name = 'fly';
    else if (info.head && Math.random() < 0.7) name = 'headshot';
    else { const pool = front ? FRONT_HIT : BACK_HIT; name = pool[(Math.random() * pool.length) | 0]; }
    if (g.deathForce && FALLS[g.deathForce] && (o.lethal || g.deathForce === 'tumble')) name = g.deathForce; // debugging: G.deathForce = 'plant' in the console
    this.name = name;
    // line him up with the push: the ones that fall backwards put their back to it, the ones that go face first their front
    const d = front ? 1 : -1, toPush = Math.atan2(dx, dz);
    this.align = ['topple', 'clutch', 'sit', 'fly', 'car'].includes(name) ? angleWrap(toPush + (d > 0 ? PI : 0) - o.heading) : name === 'plant' ? angleWrap(toPush - o.heading) : 0;
    const K = new Keys(start, hips0);
    FALLS[name]({ K, sp: q, s, d, power, lie: o.lie ?? 9 });
    this.track = new Track(K.list);
    this.events = this.track.events.map((e) => ({ ...e, done: false }));
    // how far and how fast he slides
    let push = { bullet: 0.1 + power * 0.5, melee: 0.5, blast: 5.5 + power * 2, car: Math.min(10, 2 + (info.speed || 8) * 0.55) }[info.kind || 'bullet'] ?? 0.5;
    if (name === 'tumble') push = Math.min(push, 0.45); // he gets up where he fell
    this.vx = dx * push + (o.vx || 0) * 0.3; this.vz = dz * push + (o.vz || 0) * 0.3;
    this.fly = name === 'fly' || name === 'car';
    this.spring = SPRING.map(() => ({ x: [0, 0, 0], v: [0, 0, 0] }));
    this.gy = surface.y(o.x, o.z); this.power = power; this.look = o.look;
    human.list[0].position.y = HIP;
    this.jolts = [0.35, 0.9, 1.7].map((j) => ({ t: this.track.end + j, done: !this.lethal }));
    if (o.instant) { this.t = this.track.end + 5; this.landed = this.pooled = true; for (const e of this.events) e.done = true; for (const j of this.jolts) j.done = true; this.bx += dx * 0.4; this.bz += dz * 0.4; this.vx = this.vz = 0; }
    this.apply(0);
    if (o.instant && this.lethal) { this.group.updateMatrixWorld(true); const [x, z] = this.poolSpot(); g.fx?.pool(x, z, 1, 0, undefined, true); }
  }
  /** Where the blood collects: under the chest. */
  poolSpot() {
    this.human.bones.Chest.getWorldPosition(_v);
    return [_v.x, _v.z];
  }
  get lying() { return this.landed; }
  get done() { return this.t >= this.track.end; }
  /** Let go of the body: the owner takes over again (a man who got up, or a corpse that is gone). */
  release() {
    if (this.gone) return;
    this.gone = true; this.group.quaternion.identity(); this.group.rotation.set(0, this.heading, 0); this.human.list[0].position.y = HIP;
  }

  update(dt) {
    if (this.gone) return;
    this.t += dt;
    const g = this.g, fx = g.fx, t = this.t;
    for (const e of this.events) if (!e.done && t >= e.t) { e.done = true; this.impact(e.s); }
    // the body slides on, and walls stop it
    const sp = Math.hypot(this.vx, this.vz);
    if (sp > 0.02) {
      const k = Math.exp(-(this.landed ? 4.2 : this.fly ? 0.25 : 0.5) * dt);
      this.vx *= k; this.vz *= k; this.bx += this.vx * dt; this.bz += this.vz * dt;
      for (const c of circleContacts(g.grid, this.bx, this.bz, 0.35, contacts)) { this.bx += c.nx * c.pen; this.bz += c.nz * c.pen; const vn = this.vx * c.nx + this.vz * c.nz; if (vn < 0) { this.vx -= vn * c.nx * 1.4; this.vz -= vn * c.nz * 1.4; } }
      if (this.landed && this.lethal && sp > 1.1) { this.slid += sp * dt; if (this.slid > 0.45) { this.slid = 0; fx?.smear(this.bx, this.bz, 0.4); } }
    }
    // blood: a trail while he is still going down, and a slow drip from the wound afterwards
    if (this.lethal && fx && t < this.track.end + 1.5) {
      this.bleedT -= dt;
      if (this.bleedT <= 0) {
        this.bleedT = t < this.track.end * 0.8 ? 0.09 : 0.35;
        this.human.bones.Chest.getWorldPosition(_v);
        fx.drops.emit({ x: _v.x, y: _v.y, z: _v.z, vx: rnd(-0.6, 0.6) + this.vx * 0.5, vy: rnd(0, 0.8), vz: rnd(-0.6, 0.6) + this.vz * 0.5, life: 1.5, s0: rnd(0.02, 0.04), a: 0.95, r: 0.4, g: 0.03, b: 0.04, grav: 9.8, drag: 0.5, kind: 1, spin: 0 });
      }
    }
    // a dead man's last twitches
    for (const j of this.jolts) if (!j.done && t >= j.t) { j.done = true; this.jolt(0.25 + Math.random() * 0.25, 0.4); }
    this.apply(dt);
  }

  impact(s) {
    const g = this.g, fx = g.fx;
    g.sound.thud?.(s * (this.fly ? 1.3 : 1));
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

  apply(dt) {
    const o = this.track.sample(this.t, out), h = this.human;
    const w = o[ROOT.w] + this.align * ease(this.t / 0.3);
    const yaw = this.heading + w, f = o[ROOT.f], s = o[ROOT.s], sin = Math.sin(yaw), cos = Math.cos(yaw);
    this.gy += (surface.y(this.bx, this.bz) - this.gy) * (dt ? 1 - Math.exp(-16 * dt) : 1);
    _e.set(o[ROOT.p], yaw, o[ROOT.r], 'YXZ'); _q.setFromEuler(_e);
    _v.set(this.bx + sin * f + cos * s, this.gy + o[ROOT.y], this.bz + cos * f - sin * s);   // the hips
    _w.set(0, HIP, 0).applyQuaternion(_q);                                                     // the group's origin is at the feet, HIP below the hips
    this.group.quaternion.copy(_q); this.group.position.copy(_v).sub(_w);
    // springs: critically-ish damped, so a landing rings for a moment
    const om = 22, ze = 0.32, n = Math.min(60, Math.ceil(dt / 0.008)), hh = n ? dt / n : 0;   // small steps, so a long frame cannot make it blow up
    for (let k = 0; k < n; k++) for (const sp of this.spring) for (let a = 0; a < 3; a++) { sp.v[a] += (-om * om * sp.x[a] - 2 * ze * om * sp.v[a]) * hh; sp.x[a] = clamp(sp.x[a] + sp.v[a] * hh, -0.7, 0.7); }
    BONES.forEach((n, i) => {
      const b = h.bones[n], j = SPRING.indexOf(n), c = 6 + i * 3, sp = j >= 0 ? this.spring[j].x : null;
      b.rotation.set(o[c] + (sp ? sp[0] : 0), o[c + 1], o[c + 2] + (sp ? sp[2] : 0));
    });
    h.list[0].position.y = HIP;
  }
}

export class Deaths {
  constructor(g) { this.g = g; this.list = []; }
  /** Begin a fall on `human` (see Death for the options). Returns the handle the owner keeps until `gone`. */
  start(human, o) { const d = new Death(this, human, o); this.list.push(d); return d; }
  update(dt) {
    now.t += dt;
    for (const d of this.list) d.update(dt);
    this.list = this.list.filter((d) => !d.gone);
  }
  clear() { for (const d of this.list) d.release(); this.list = []; }
}
