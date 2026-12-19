// Calvin on his feet: the Blender clips (clips.js) blended into one pose a frame. The speed he really moves at chooses between standing, walking, striding and
// running, and the way he moves relative to the way he faces between forwards, sideways and backwards; all gaits share one phase that goes on by the ground
// covered, so a foot that is down stays where it is. On top: crouching, a jump read by his vertical speed, the landing, the guard, punches and kicks, and the
// arms of a man with a gun, which still come from the code (humans.js compose, then weaponrig.js puts the hands on the weapon). With the fists up: a boxer's
// step-and-drag instead of the walk, the cover of a block, the guard coming up and going down (COMBAT_Stance_Enter / Exit), and whole-body clips that
// combat.js starts and moves him by (dodges, a blow taken, a stagger, a knockdown and the getting up: clips_combat.py).
import * as THREE from 'three';
import { B } from './rig.js';
import { clip, newFrame, copyFrame, mixFrame } from './clips.js';
import { MOVES, BLADE_BONES, bladePose } from './melee.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const LEGS = [B.LeftThigh, B.LeftShin, B.LeftFoot, B.LeftToeBase, B.RightThigh, B.RightShin, B.RightFoot, B.RightToeBase];
const _a = newFrame(), _b = newFrame(), _c = newFrame(), _d = newFrame(), _m = new Float32Array(21);
const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _h = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const STAND_SET = ['walk', 'stride', 'run', 'back', 'left', 'right'], CROUCH_SET = ['cwalk', 'cwalk', 'cwalk', 'cback', 'cleft', 'cright'];
const VARIANTS = ['idle_watch', 'idle_look', 'idle_neck'];
const FIGHT_SET = ['COMBAT_Move_Forward', 'COMBAT_Move_Forward', 'COMBAT_Move_Forward', 'COMBAT_Move_Backward', 'COMBAT_Move_Left', 'COMBAT_Move_Right'];
const _r = new Float32Array(21), rFrame = newFrame();

/** Put the arms and trunk of a machete pose (Euler turns, melee.js) onto a frame, by k. */
function bladeArms(o, A, k = 1) {
  for (const b of BLADE_BONES) { _p.setFromEuler(_e.set(A[b * 3], A[b * 3 + 1], A[b * 3 + 2])); _q.fromArray(o.q, b * 4).slerp(_p, k).toArray(o.q, b * 4); }
  return o;
}
/** A machete move as a clip: the steps and the hips of a punch (`base`), timed so that both land together, under the swing from melee.js. */
class BladeClip {
  constructor(id) {
    const m = MOVES[id], b = MOVES[m.base]; this.id = id; this.m = m; this.base = clip(m.base);
    this.dur = m.len + 0.22; this.hit = m.hit * m.len; this.baseHit = b.hit * b.len;
  }
  sample(t, out) {
    const B = this.base, k = t < this.hit ? (t / this.hit) * this.baseHit : this.baseHit + ((t - this.hit) / (this.dur - this.hit)) * (B.dur - this.baseHit);
    B.sample(k, out);
    return bladeArms(out, bladePose(this.id, Math.min(1, t / this.m.len)));
  }
}
const blades = new Map();
const moveClip = (id) => { if (!MOVES[id].blade) return clip(MOVES[id].clip || id) || clip('cross'); if (!blades.has(id)) blades.set(id, new BladeClip(id)); return blades.get(id); };

export class CalvinMove {
  constructor() {
    this.out = newFrame(); this.from = newFrame(); this.fromT = 1; this.fromLen = 0.25;
    this.phase = 0; this.t = Math.random() * 9; this.M = 0; this.strafe = 0;
    this.fight = newFrame(); this.fightFrom = newFrame(); this.fightMix = 1; this.move = null; this.moveT = 0; this.legs = 0;
    this.airT = 0; this.vy = 0; this.land = null; this.landT = 0;
    this.still = 0; this.next = 6 + Math.random() * 6; this.variant = null; this.varT = 0;
    this.blockW = 0; this.wasFight = false; this.st = null; this.stT = 0; this.stK = 1; this.rName = null; this.rIn = 0; this.rK = 0;
  }
  static get ready() { return !!clip('idle'); }

  /** He comes out of something else (a fall, a car): go on from that pose. `f`: the frame, its hips over the spot he stands on and facing ahead. */
  resume(f, len = 0.28) { copyFrame(this.from, f); this.fromT = 0; this.fromLen = len; this.M = 0; this.variant = null; this.still = 0; this.land = null; this.move = null; }

  /** The gaits of one set at the phase, blended by speed and direction, into `out`. Returns the length of the blended stride (metres a cycle). */
  gait(set, v, th, out) {
    const f = Math.max(0, Math.cos(th)), b = Math.max(0, -Math.cos(th)), s = Math.sin(th), l = Math.max(0, s), r = Math.max(0, -s), n = f + b + l + r;
    const up = clamp((v - 1.45) / 1.05, 0, 1), run = clamp((v - 2.6) / 2.6, 0, 1);
    const w = [f / n * (1 - up), f / n * up * (1 - run), f / n * up * run, b / n, l / n, r / n];
    let acc = 0, stride = 0;
    for (let i = 0; i < 6; i++) {
      if (w[i] < 0.002) continue;
      const c = clip(set[i]); acc += w[i]; stride += w[i] * c.meta.stride;
      if (acc === w[i]) c.sample(this.phase * c.dur, out); else mixFrame(out, c.sample(this.phase * c.dur, _d), w[i] / acc);
    }
    return stride / acc;
  }

  /**
   * The pose of this frame. h: the human (its eased weights `w` and `motion`, which knows how he moves); s: as for human.update, and vy (his vertical speed);
   * pose: the arms of the code's own pose (for a man with a gun); add: small turns on top (the lean, the head turning to what he looks at).
   */
  update(dt, h, s, pose, add) {
    const w = h.w, m = h.motion, o = this.out, head = h.group.rotation.y, sn = Math.sin(head), cs = Math.cos(head);
    this.t += dt;
    const lx = m.vx * cs - m.vz * sn, lz = m.vx * sn + m.vz * cs, cur = s.cur || null;
    let v = Math.min(Math.hypot(lx, lz), Math.abs(s.speed || 0) + 0.6);
    this.strafe += ((s.aim || s.fight ? 1 : 0) - this.strafe) * ease(9, dt);
    if (cur) v *= 0.35;                                                              // (the step into a blow is the blow's own)
    if (s.react?.lock) v = 0;                                                        // (a dodge, a stagger, a fall: the clip has the feet)
    const turning = clamp(Math.abs(m.turn) * 0.28, 0, 0.8) * (1 - w.air), th = (v > 0.15 ? Math.atan2(lx, lz) : 0) * this.strafe;
    const want = Math.max(sm(v / 0.95), sm(turning / 0.8) * 0.5);                    // (turning on the spot he shuffles his feet round)
    this.M += (want - this.M) * ease(want > this.M ? 14 : 9, dt);
    const M = this.M, C = w.crouch;

    // ---- on the ground
    let stride = 1.4;
    if (C < 0.999) {
      this.stand(dt, w, o, M);
      if (M > 0.002) { stride = this.gait(STAND_SET, v, th, _a); mixFrame(o, _a, M); }
      const F = w.fight * (1 - C);                                                   // fists up: the guard's step-and-drag (the speed and the way he goes pick the clip)
      if (F > 0.002 && M > 0.002 && clip(FIGHT_SET[0])) { const k = this.gait(FIGHT_SET, v, th, _c); mixFrame(o, _c, M * F); stride += (k - stride) * F; }
    }
    if (C > 0.001) {
      clip('crouch').sample(this.t, _b);
      if (M > 0.002) { const k = this.gait(CROUCH_SET, v, th, _a); stride += (k - stride) * C; mixFrame(_b, _a, M); }
      if (C < 0.999) mixFrame(o, _b, C); else copyFrame(o, _b);
    }
    this.phase = (this.phase + (Math.max(v, turning) / (stride * Math.max(0.5, M))) * dt) % 1;

    // ---- in the air, and down again
    if (s.air) { this.airT += dt; this.vy = s.vy ?? 4.8 - 13 * this.airT; this.land = null; }
    else if (this.airT > 0) { this.land = clip(this.vy < -7.2 ? 'land_hard' : 'land'); this.landT = 0; this.airT = 0; }
    if (w.air > 0.001) {
      clip('jump').sample((4.8 - this.vy) / 13, _a);
      const f = sm((-this.vy - 5.2) / 3); if (f > 0) mixFrame(_a, clip('falling').sample(this.t, _b), f);
      mixFrame(o, _a, Math.min(1, w.air * 1.1));
    }
    if (this.land) {
      const L = this.land; this.landT += dt;
      const k = (1 - sm((this.landT / L.dur - 0.45) / 0.55)) * (1 - 0.75 * M);       // (running on, the legs go on running)
      if (this.landT >= L.dur || k <= 0) this.land = null; else mixFrame(o, L.sample(this.landT, _a), k);
    }

    if (w.fight > 0.001) this.fists(dt, w, cur, M, o, s); else { this.move = null; this.fightMix = 1; }
    this.armed(w, pose, o);
    this.stance(dt, s, w, M, o);
    this.reaction(dt, s, M, o, add);
    // the lean into a turn, and the head towards what he looks at
    for (let b = 0; b < 21; b++) {
      const a = add[b]; if (!a[0] && !a[1] && !a[2]) continue;
      _p.setFromEuler(_e.set(a[0], a[1], a[2])); _q.fromArray(o.q, b * 4).premultiply(_p).toArray(o.q, b * 4);
    }
    if (this.fromT < 1) { this.fromT += dt / this.fromLen; if (this.fromT < 1) mixFrame(o, this.from, 1 - sm(this.fromT)); }
    return o;
  }

  /** Standing: breathing, the weight from one leg to the other; left alone for a while he looks about, at his watch, or eases his neck. */
  stand(dt, w, o, M) {
    clip('idle').sample(this.t, o);
    const busy = M > 0.05 || w.hold > 0.1 || w.fight > 0.05 || w.air > 0.05 || w.crouch > 0.05;
    if (busy) { this.still = 0; if (this.variant) this.varOut = Math.min(this.varOut ?? 1, 1) - dt * 5; }
    else this.still += dt;
    if (!this.variant && this.still > this.next) { this.variant = clip(VARIANTS[(Math.random() * VARIANTS.length) | 0]); this.varT = 0; this.varOut = 1; this.still = 0; this.next = 8 + Math.random() * 9; }
    if (this.variant) {
      this.varT += dt; const d = this.variant.dur, k = sm(this.varT / 0.4) * sm((d - this.varT) / 0.5) * clamp(this.varOut, 0, 1);
      if (this.varT >= d || this.varOut <= 0) this.variant = null; else mixFrame(o, this.variant.sample(this.varT, _a), k);
    }
  }

  /** The guard, and the blow that is going: each starts from wherever the last one left him, and its recovery runs on after the fight code is done with it. */
  fists(dt, w, cur, M, o, s) {
    this.blockW += ((s.block ? 1 : 0) - this.blockW) * ease(16, dt);
    const cover = this.blockW > 0.002 && clip('COMBAT_Block_Hold');
    const f = this.fight, guard = () => {
      clip('guard').sample(this.t, _a);
      if (cover) mixFrame(_a, cover.sample(this.t, _d), this.blockW);              // the aim button: the high cover of a block
      return w.blade > 0.01 ? bladeArms(_a, bladePose(null), w.blade) : _a;
    };
    if (w.fight < 0.05 && !this.move) copyFrame(f, guard());
    if (cur && (cur.id !== this.move || cur.u * MOVES[cur.id].len < this.moveT - 0.05)) { copyFrame(this.fightFrom, f); this.fightMix = 0; this.move = cur.id; }
    const g = guard();
    if (this.move) {
      const c = moveClip(this.move), len = MOVES[this.move].len;   // (a clip of its own, or one the move names: clips_combat.py)
      this.moveT = cur ? cur.u * len : this.moveT + dt;
      copyFrame(f, c.sample(this.moveT, _b));
      const k = sm((this.moveT - len) / Math.max(0.1, c.dur - len));
      if (k > 0) mixFrame(f, g, k);
      if (this.moveT >= c.dur && !cur) this.move = null;
    } else copyFrame(f, g);
    if (this.fightMix < 1) { this.fightMix = Math.min(1, this.fightMix + dt / 0.11); mixFrame(f, this.fightFrom, 1 - sm(this.fightMix)); }
    const kick = this.move && MOVES[this.move].legs ? 1 : 0; this.legs += (kick - this.legs) * ease(20, dt);
    _m.fill(1); const l = 1 - M * (1 - this.legs); _m[0] = l; for (const b of LEGS) _m[b] = l;
    mixFrame(o, f, w.fight, _m);
  }

  /**
   * The guard comes up (COMBAT_Stance_Enter) or goes down (COMBAT_Stance_Exit) while he stands still with nothing else going on: the clip plays over the
   * eased guard and fades out as it ends in the very pose that is under it (the guard, or standing). A blow, a step or anything else cuts it short.
   */
  stance(dt, s, w, M, o) {
    const on = !!s.fight;
    if (on !== this.wasFight) {
      this.wasFight = on;
      const c = clip(on ? 'COMBAT_Stance_Enter' : 'COMBAT_Stance_Exit');
      if (c && M < 0.3 && !s.cur && !s.react && !s.hold && w.air < 0.1 && w.crouch < 0.1) { this.st = c; this.stT = 0; this.stK = 1; this.stOn = on; } else this.st = null;
    }
    if (!this.st) return;
    const c = this.st, d = c.dur; this.stT += dt;
    if (s.cur || s.react || s.hold || M > 0.4 || on !== this.stOn || w.air > 0.1) this.stK -= dt / 0.12;
    const k = Math.max(0, this.stK) * (1 - sm((this.stT - (d - 0.15)) / 0.15));
    if (this.stT >= d || k <= 0) { this.st = null; return; }
    mixFrame(o, c.sample(this.stT, _a), k);
  }

  /**
   * The whole-body clip combat.js has him in (s.react: { id, t, lock }): its hips without the root motion (combat.js moves him by that), over everything
   * else. A flinch (no lock) leaves the legs to the walk while he moves; the knockdown runs straight on into the getting up; at the end the clip's last frame
   * fades into the live guard under it, which is the same pose.
   */
  reaction(dt, s, M, o, add) {
    const r = s.react, c = r && clip(r.id);
    if (c) {
      if (r.id !== this.rName) {
        if (!(this.rName === 'COMBAT_Knockdown' && r.id === 'COMBAT_Recovery')) { if (this.rName && this.rK > 0) mixFrame(o, rFrame, this.rK); this.rIn = 0; }   // (one clip into another: from where the last one had him)
        this.rName = r.id;
      }
      this.rIn = Math.min(1, this.rIn + dt / 0.08); this.rLock = r.lock;
      c.sample(r.t, rFrame); rFrame.hips[0] -= c.curve('rootx', r.t); rFrame.hips[2] -= c.curve('rootz', r.t);
      this.rK = sm(this.rIn);
    } else if (this.rName) { this.rK -= dt / 0.18; if (this.rK <= 0) { this.rName = null; this.rK = 0; return; } }
    else return;
    let mask = null;
    if (!this.rLock && M > 0.01) { _r.fill(1); const l = 1 - M; _r[0] = l; for (const b of LEGS) _r[b] = l; mask = _r; }
    mixFrame(o, rFrame, c ? this.rK : sm(this.rK), mask);
    if (this.rLock) { const k = 1 - this.rK; for (const a of add) { a[0] *= k; a[1] *= k; a[2] *= k; } }   // (no lean into the motion, nor head-turning, while thrown about)
  }

  /** A gun in his hands: the arms (and, aiming or with a long gun, the trunk and head) are the code's; the legs go on as they are. */
  armed(w, pose, o) {
    const R = Math.max(w.hold, w.reload), L = Math.max(w.hold * w.long, w.aim, w.reload), T = Math.max(w.aim, w.hold * w.long * 0.85, w.reload * 0.7);
    if (R < 0.001 && L < 0.001) return;
    const to = (b, k, pre = null) => {
      if (k < 0.001) return;
      const a = pose[b]; _p.setFromEuler(_e.set(a[0], a[1], a[2])); if (pre) _p.premultiply(pre);
      _q.fromArray(o.q, b * 4).slerp(_p, k).toArray(o.q, b * 4);
    };
    // (the trunk is aimed in the body's own frame: the swing of the hips is taken out of it)
    _h.fromArray(o.q, 0).invert(); to(B.Spine, T, _h); to(B.Chest, T); to(B.Neck, T); to(B.Head, Math.max(w.aim, w.reload * 0.7, w.hold * w.long * 0.4));
    to(B.RightShoulder, R); to(B.RightUpperArm, R); to(B.RightForearm, R); to(B.RightHand, R);
    to(B.LeftShoulder, L); to(B.LeftUpperArm, L); to(B.LeftForearm, L); to(B.LeftHand, L);
  }
}
