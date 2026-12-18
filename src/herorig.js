// The realistic Calvin's 137-bone skeleton at run time (MakeHuman's "default_no_toes" rig; the data is herobones.js).
// The game goes on animating the 21 bones of rig.js exactly as before (walking, aiming, reloads, fights, deaths, the car and the bike); they are the
// first 21 bones of this skeleton, with the same names. The other 116 are worked out from them just before each frame is drawn:
//   rules  a share of a driving bone's turn: the spine and the neck bend along their whole length, the shoulder and the hip follow the limb a
//          little; or a share of its twist about the limb: the forearm rolls with the hand, the shin with the foot
//   hands  the fingers close round what the hand holds (the right on a pistol grip, the left round a handguard or a magazine), make a fist to
//          fight, grip the wheel or the bars when he drives, and hang loosely curled when the hand is empty
//   lids   he blinks, and his eyes drift a little
import * as THREE from 'three';
import { CALVIN_RIG } from './herobones.js';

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
    this.state = { L: [0, 0, 0], R: [0, 0, 0] };   // per hand: grip, fist, how far the fingers are open (0 relaxed curl)
    this.blink = 0; this.blinkIn = 1.5 + Math.random() * 3; this.blinkT = -1;
    this.eye = [0, 0]; this.eyeTo = [0, 0]; this.eyeIn = 0.5;
  }

  /**
   * Move on the hands and the face (call once per frame from the person's update). want: { L: [grip, fist], R: [grip, fist] }, each 0..1;
   * a hand that neither grips nor fights hangs loosely curled.
   */
  tick(dt, want) {
    for (const s of ['L', 'R']) {
      const st = this.state[s], w = want[s];
      st[0] = ease(st[0], w[0], 14, dt); st[1] = ease(st[1], w[1], 16, dt);
    }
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
      const [g, f] = this.state[s];
      for (const fin of this.hands[s]) {
        for (let j = 0; j < 3; j++) {
          let a = fin.relax[j] + (fin.grip[j] - fin.relax[j]) * g;
          a += (fin.fist[j] - a) * f;
          B[fin.bones[j]].quaternion.setFromAxisAngle(fin.ax, a);
        }
      }
    }
    for (const s of ['L', 'R']) {
      const l = this.rig.lids[s];
      B[l.upper].quaternion.setFromAxisAngle(X, l.close * this.blink);
      B[l.lower].quaternion.setFromAxisAngle(X, l.lowerClose * this.blink);
      B[l.eye].quaternion.setFromAxisAngle(Y, this.eye[0]).multiply(_q.setFromAxisAngle(X, this.eye[1]));
    }
    for (const b of this.extra) { b.updateMatrix(); b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix); }
  }
}

/** What the hands of an animated person do, from its blend weights (humans.js `w`): the right holds the gun, the left supports it. */
export function handsOf(w, seated = false) {
  const right = Math.max(w.hold, seated ? 1 : 0), left = Math.max(w.hold * w.long, w.aim * w.hold, w.reload, seated ? 1 : 0);
  return { L: [left, w.fight * (1 - left)], R: [right, w.fight * (1 - right)] };
}

/** The hands on the wheel, the bars or a gun, for a pose that is baked once (seated drivers, riders). */
export const GRIPPING = { L: [1, 0], R: [1, 0] };
