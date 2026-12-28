// The realistic Calvin's 137-bone skeleton at run time (MakeHuman's "default_no_toes" rig; the data is herobones.js).
// The game goes on animating the 21 bones of rig.js exactly as before (walking, aiming, reloads, fights, deaths, the car and the bike); they are the
// first 21 bones of this skeleton, with the same names. The other 116 are worked out from them just before each frame is drawn:
//   rules  a share of a driving bone's turn: the spine and the neck bend along their whole length, the shoulder and the hip follow the limb a
//          little; or a share of its twist about the limb: the forearm rolls with the hand, the shin with the foot
//   hands  the fingers close round what the hand holds (the right on a pistol grip, the left round a handguard or a magazine), make a fist to
//          fight, grip the bars when he rides, close on the rim of the steering wheel when he drives (wheelgrip.js), and hang loosely curled when
//          the hand is empty
//   lids   he blinks, and his eyes drift a little
import * as THREE from 'three';
import { CALVIN_RIG } from './herobones.js';
import { WHEEL_JOINTS } from './wheelgrip.js';
import { FIST_JOINTS } from './fistjoints.js';

/** Looks that have a full skeleton of their own: look -> rig (herobones.js). */
export const HERO_RIGS = { calvin: CALVIN_RIG };

/** The bones of a hero skeleton (rest turns are all identity, as the game's are). */
export function heroBones(rig) {
  const bones = rig.bones.map(([name, , x, y, z]) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); b.rotation.order = 'YXZ'; return b; });
  rig.bones.forEach(([, parent], i) => { if (parent >= 0) bones[parent].add(bones[i]); });
  return bones;
}

const _t = new THREE.Quaternion(), _ax = new THREE.Vector3(), _q = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const ease = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));

/** Makes the extra bones of one person follow. */
export class HeroFollow {
  constructor(rig, bones) {
    this.rig = rig; this.bones = bones; this.extra = bones.slice(rig.drivers);
    this.rules = rig.rules.map((r) => ({ ...r, axis: r.axis ? new THREE.Vector3(...r.axis) : null }));
    this.hands = { L: rig.hands.L.map((f) => ({ ...f, ax: new THREE.Vector3(...f.axis) })), R: rig.hands.R.map((f) => ({ ...f, ax: new THREE.Vector3(...f.axis) })) };
    this.shape = null;   // { L, R: { a: 15 joint angles, opp, w } }: the fingers set joint by joint (handshapes.js), over all else by w
    this.state = { L: [0, 0, 0, 0], R: [0, 0, 0, 0] };   // per hand: grip, fist, closed on a steering wheel, round a handle (the machete)
    this.frame = null;                              // the pose of an animation clip (clips.js), when one is playing: it has every finger joint and the jaw
    this.clipW = 0; this.f = new Float32Array(30); this.jaw = 0; this.jawBone = bones.findIndex((b) => b.name === 'jaw');
    this.blink = 0; this.blinkIn = 1.5 + Math.random() * 3; this.blinkT = -1;
    this.eye = [0, 0]; this.eyeTo = [0, 0]; this.eyeIn = 0.5;
  }

  /**
   * Move on the hands and the face (call once per frame from the person's update). want: { L: [grip, fist, wheel, handle], R: the same }, each 0..1 (the last two may be left out);
   * a hand that does none of them hangs loosely curled.
   */
  tick(dt, want) {
    for (const s of ['L', 'R']) {
      const st = this.state[s], w = want[s];
      st[0] = ease(st[0], w[0], 14, dt); st[1] = ease(st[1], this.frame ? 0 : w[1], 16, dt); st[2] = ease(st[2], w[2] || 0, 14, dt); st[3] = ease(st[3], w[3] || 0, 16, dt);
    }
    const c = this.frame;
    this.clipW = ease(this.clipW, c ? 1 : 0, 14, dt);
    if (c) { const k = 1 - Math.exp(-40 * dt); for (let i = 0; i < 30; i++) this.f[i] += (c.f[i] - this.f[i]) * k; }
    this.jaw = ease(this.jaw, c ? c.jaw : 0, 25, dt);
    // a blink every few seconds: 0.07 s down, 0.11 s up (now and then a double one)
    this.blinkIn -= dt;
    if (this.blinkIn <= 0) { this.blinkT = 0; this.blinkIn = Math.random() < 0.15 ? 0.32 : 2 + Math.random() * 4.5; }
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const t = this.blinkT;
      this.blink = t < 0.07 ? t / 0.07 : t < 0.18 ? 1 - (t - 0.07) / 0.11 : 0;
      if (t >= 0.18) this.blinkT = -1;
    }
    // small saccades: the eyes jump to a nearby point now and then and stay there
    this.eyeIn -= dt;
    if (this.eyeIn <= 0) { this.eyeTo = [(Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.08]; this.eyeIn = 0.6 + Math.random() * 2.2; }
    this.eye[0] = ease(this.eye[0], this.eyeTo[0], 40, dt); this.eye[1] = ease(this.eye[1], this.eyeTo[1], 40, dt);
  }

  /** Turn the extra bones from the driving ones and bring their world matrices up to date (the driving bones' must already be). */
  apply() {
    const B = this.bones;
    for (const r of this.rules) {
      const src = B[r.src].quaternion, q = B[r.bone].quaternion;
      if (r.kind === 'share') { q.identity().slerp(src, r.k); continue; }
      // twist: the part of the source's turn about the axis
      const d = src.x * r.axis.x + src.y * r.axis.y + src.z * r.axis.z;
      _t.set(r.axis.x * d, r.axis.y * d, r.axis.z * d, src.w);
      if (_t.lengthSq() < 1e-10) { q.identity(); continue; }
      _t.normalize(); if (_t.w < 0) _t.set(-_t.x, -_t.y, -_t.z, -_t.w);
      q.identity().slerp(_t, r.k);
    }
    for (const s of ['L', 'R']) {
      const [g, f, h, k] = this.state[s], cw = this.clipW, off = s === 'L' ? 0 : 15, o = this.shape?.[s];
      this.hands[s].forEach((fin, n) => {
        for (let j = 0; j < 3; j++) {
          let a = fin.relax[j] + (this.f[off + n * 3 + j] - fin.relax[j]) * cw;
          a += (fin.grip[j] - a) * g;
          a += (fin.fist[j] - a) * f;
          if (k > 0.001) a += ((n === 1 ? this.hands[s][2] : fin).grip[j] - a) * k; // (round a handle as round a pistol grip, but the forefinger closes too)
          if (o && o.w > 0) a += (o.a[n * 3 + j] - a) * o.w;
          B[fin.bones[j]].quaternion.setFromAxisAngle(fin.ax, a);
        }
        if (n === 0 && o && o.w > 0) B[fin.bones[0]].quaternion.premultiply(_q.setFromAxisAngle(Y, (s === 'L' ? -1 : 1) * o.opp * o.w));   // (the thumb across to the palm)
      });
      // as the hand shuts it goes over into the clenched fist (fistjoints.js): the fingers side by side on the palm, the thumb locked across them
      const shut = (1 - g) * (1 - k) * Math.max(f, cw * Math.min(1, Math.max(0, (this.f[off + 6] - 0.95) / 0.45))) * (1 - (o?.w || 0));
      if (shut > 0.001) this.hands[s].forEach((fin, n) => { for (let j = 0; j < 3; j++) B[fin.bones[j]].quaternion.slerp(FIST_JOINTS[s][n * 3 + j], shut); });
      if (h > 0.001) this.hands[s].forEach((fin, n) => { for (let j = 0; j < 3; j++) B[fin.bones[j]].quaternion.slerp(WHEEL_JOINTS[s][n * 3 + j], h); });
    }
    if (this.jawBone >= 0) B[this.jawBone].quaternion.setFromAxisAngle(X, this.jaw);
    for (const s of ['L', 'R']) {
      const l = this.rig.lids[s];
      B[l.upper].quaternion.setFromAxisAngle(X, l.close * this.blink);
      B[l.lower].quaternion.setFromAxisAngle(X, l.lowerClose * this.blink);
      B[l.eye].quaternion.setFromAxisAngle(Y, this.eye[0]).multiply(_q.setFromAxisAngle(X, this.eye[1]));
    }
    for (const b of this.extra) { b.updateMatrix(); b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix); }
  }
}

/** What the hands of an animated person do, from its blend weights (humans.js `w`): the right holds the gun, the left supports it. `wheel`: how firmly the left and the right hold a steering wheel (atwheel.js). */
export function handsOf(w, seated = false, wheel = null) {
  const right = Math.max(w.hold, seated ? 1 : 0), left = Math.max(w.hold * w.long, w.aim * w.hold, w.reload, seated ? 1 : 0);
  return { L: [left, w.fight * (1 - left), wheel ? wheel[0] : 0], R: [right, w.fight * (1 - right), wheel ? wheel[1] : 0, (w.blade || 0) * (1 - right)] };
}

/** The hands on the wheel, the bars or a gun, for a pose that is baked once (seated drivers, riders). */
export const GRIPPING = { L: [1, 0], R: [1, 0] };
