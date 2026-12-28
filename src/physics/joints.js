// How far a person's joints go, and the poses his body looks for. ragdoll.js moves eighteen points about; this keeps them a person. Every joint has the range it has in life (degrees, from
// standing straight), measured in the frame of the part it hangs on, and is brought back inside it without being given any speed: it stops at its end, it does not spring back.
// The poses are taken from Calvin's Blender clips (tools/people/anim): in the air he covers his head and draws his knees in; on the ground he comes to rest as the lying man of the clip that
// is nearest to how he has landed. Muscles bring him there, weakly, over the ground he lies on.
import * as THREE from 'three';
import { clip, newFrame, mirrorFrame } from '../clips.js';

export const HIPS = 0, CHEST = 1, NECK = 2, HEAD = 3, SL = 4, EL = 5, HL = 6, SR = 7, ER = 8, HR = 9, TL = 10, KL = 11, AL = 12, OL = 13, TR = 14, KR = 15, AR = 16, OR = 17, N = 18;
export const JOINT = ['Hips', 'Chest', 'Neck', null, 'LeftUpperArm', 'LeftForearm', 'LeftHand', 'RightUpperArm', 'RightForearm', 'RightHand', 'LeftThigh', 'LeftShin', 'LeftFoot', 'LeftToeBase', 'RightThigh', 'RightShin', 'RightFoot', 'RightToeBase'];
const V3 = THREE.Vector3, D = Math.PI / 180, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const RANGE = {
  hip: { fwd: [-12, 105], out: [-16, 38] }, shoulder: { fwd: [-42, 165], out: [-28, 88] }, knee: [3, 135], elbow: [4, 140], ankle: [48, 112],   // (fwd: before and behind; out: away from the body and across it)
  spine: { bend: [-18, 48], side: 22, turn: 28 }, neck: { bend: [-38, 42], side: 30, turn: 55 },
};
const X = new V3(), Y = new V3(), Z = new V3(), d = new V3(), e = new V3(), h = new V3(), f = new V3(), t = new V3(), v = new V3(), M = new THREE.Matrix4(), Qa = new THREE.Quaternion(), Qb = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ');

/** Axes of the pelvis (from its two hip joints and the spine) or of the rib cage (its shoulders and the neck), into X (his left), Y (up), Z (ahead). False if they cannot be told. */
export function axes(P, chest) {
  const [l, r, lo, up] = chest ? [SL, SR, CHEST, NECK] : [TL, TR, HIPS, CHEST]; X.set(P[l * 3] - P[r * 3], P[l * 3 + 1] - P[r * 3 + 1], P[l * 3 + 2] - P[r * 3 + 2]); if (X.lengthSq() < 1e-6) return false; X.normalize();
  Y.set(P[up * 3] - P[lo * 3], P[up * 3 + 1] - P[lo * 3 + 1], P[up * 3 + 2] - P[lo * 3 + 2]); Y.addScaledVector(X, -Y.dot(X)); if (Y.lengthSq() < 1e-6) return false; Y.normalize(); Z.crossVectors(X, Y); return true;
}
/** The axis an elbow turns about: his left (`x`, changed) carried along as the arm swings from hanging down to pointing at `t`. (Straight across the body it is still an axis, which `x` alone is not.) */
export function swing(x, y, t) { const k = x.dot(t) / Math.max(0.12, 1 - t.dot(y)); x.addScaledVector(t, -k).addScaledVector(y, k); return x.addScaledVector(t, -x.dot(t)).normalize(); }
/** The drawn elbows and knees: whatever was mixed or eased to get there, none is ever seen bent the wrong way (2 degrees is straight). */
export function hinges(bones) {
  for (const [n, s] of HINGE) { const q = bones[n]?.quaternion; if (!q) continue; t.set(0, 1, 0).applyQuaternion(q); if (Math.atan2(t.z * s, t.y) >= 0.035) continue; const l = Math.hypot(t.y, t.z), back = t.y < 0 && t.z * s > -0.5 * l ? 2.4 : 0.035; d.set(t.x, l * Math.cos(back), l * Math.sin(back) * s); q.premultiply(Qa.setFromUnitVectors(t, d)); }
}
const HINGE = [['LeftShin', 1], ['RightShin', 1], ['LeftForearm', -1], ['RightForearm', -1]];
const get = (out, P, i, j) => out.set(P[j * 3] - P[i * 3], P[j * 3 + 1] - P[i * 3 + 1], P[j * 3 + 2] - P[i * 3 + 2]);

export class Joints {
  /** P, O: the points now and a step ago. */
  constructor(P, O) { this.P = P; this.O = O; }
  /** Moves a point by (x, y, z). What it was doing against that is stopped; it gets no speed from it. */
  move(i, x, y, z) {
    const P = this.P, O = this.O, o = i * 3, l = Math.sqrt(x * x + y * y + z * z); if (l < 1e-7) return; const nx = x / l, ny = y / l, nz = z / l, w = (P[o] - O[o]) * nx + (P[o + 1] - O[o + 1]) * ny + (P[o + 2] - O[o + 2]) * nz, a = l - (w < 0 ? Math.min(l, -w) : 0); P[o] += x; P[o + 1] += y; P[o + 2] += z; O[o] += nx * a; O[o + 1] += ny * a; O[o + 2] += nz * a;
  }
  /** The part from i to j (and what hangs on it) is turned to lie along `to` (a unit vector); `k` of the way. The body gives a little the other way. */
  aim(i, j, more, to, k = 0.6) {
    const P = this.P; get(e, P, i, j); const l = e.length(); e.set((to.x * l - e.x) * k, (to.y * l - e.y) * k, (to.z * l - e.z) * k); this.move(j, e.x * 0.85, e.y * 0.85, e.z * 0.85); for (const m of more) this.move(m, e.x * 0.7, e.y * 0.7, e.z * 0.7); this.move(i, -e.x * 0.15, -e.y * 0.15, -e.z * 0.15);
  }
  /** A ball joint: how far ahead and how far out the limb may point. */
  ball(i, j, more, side, R) {
    get(d, this.P, i, j).normalize(); const x = d.dot(X) * side, y = -d.dot(Y), z = d.dot(Z), flat = Math.hypot(y, z), out = Math.asin(clamp(x, -1, 1)), o2 = clamp(out, R.out[0] * D, R.out[1] * D); let a = flat > 0.12 ? Math.atan2(z, y) : 0, a2 = a; if (flat > 0.12) { const lo = R.fwd[0] * D, hi = R.fwd[1] * D; if (a < lo || a > hi) a2 = Math.abs(Math.atan2(Math.sin(a - lo), Math.cos(a - lo))) < Math.abs(Math.atan2(Math.sin(a - hi), Math.cos(a - hi))) ? lo : hi; }
    if (o2 === out && a2 === a) return; const c = Math.cos(o2); t.set(0, 0, 0).addScaledVector(X, Math.sin(o2) * side).addScaledVector(Y, -c * Math.cos(a2)).addScaledVector(Z, c * Math.sin(a2)); this.aim(i, j, more, t);
  }
  /** A hinge: i-j the part above, j-k the part below, which folds back (`way` -1: a knee) or forward (1: an elbow). `roll`: how far the part above can turn about itself (its sine). */
  bend(i, j, k, more, way, R, roll) {
    get(t, this.P, i, j).normalize(); if (way > 0) swing(h.copy(X), Y, t); else { h.copy(X).addScaledVector(t, -X.dot(t)); const w = h.length(); if (w < 0.3) return; h.multiplyScalar(1 / w); } f.crossVectors(t, h).multiplyScalar(way); get(d, this.P, j, k).normalize();
    const c = d.dot(t), u = d.dot(f), s = d.dot(h); let a = Math.atan2(Math.hypot(Math.max(u, 0), 0) || u, c); if (a < -Math.PI / 2) a = Math.PI; const a2 = clamp(a, R[0] * D, R[1] * D), most = 0.06 + roll * Math.sin(a2), s2 = clamp(s, -most, most); if (a2 === a && s2 === s) return;
    const q = Math.sqrt(Math.max(0.01, 1 - s2 * s2)); v.set(0, 0, 0).addScaledVector(t, Math.cos(a2) * q).addScaledVector(f, Math.sin(a2) * q).addScaledVector(h, s2); this.aim(j, k, more, v.normalize());
  }
  /** One group of points turned against another about a point: the ribs on the pelvis, the head on the ribs. */
  twist(at, upper, lower, frame0, frame1, R, share) {
    Qa.copy(frame0).invert().multiply(frame1); E.setFromQuaternion(Qa, 'YXZ'); const x = clamp(E.x, R.bend[0] * D, R.bend[1] * D), y = clamp(E.y, -R.turn * D, R.turn * D), z = clamp(E.z, -R.side * D, R.side * D); if (x === E.x && y === E.y && z === E.z) return;
    E.set(x, y, z, 'YXZ'); Qb.setFromEuler(E).premultiply(frame0).multiply(Qa.copy(frame1).invert()); Qa.identity().slerp(Qb, 0.5 * share); this.about(at, upper, Qa); Qa.identity().slerp(Qb, 0.5 * (1 - share)).invert(); this.about(at, lower, Qa);
  }
  about(at, list, q) { const P = this.P, ax = P[at * 3], ay = P[at * 3 + 1], az = P[at * 3 + 2]; for (const i of list) { v.set(P[i * 3] - ax, P[i * 3 + 1] - ay, P[i * 3 + 2] - az); e.copy(v).applyQuaternion(q).sub(v); this.move(i, e.x, e.y, e.z); } }
  frames() { const P = this.P; if (!axes(P, false)) return false; (this.qp ??= new THREE.Quaternion()).setFromRotationMatrix(M.makeBasis(X, Y, Z)); if (!axes(P, true)) return false; (this.qc ??= new THREE.Quaternion()).setFromRotationMatrix(M.makeBasis(X, Y, Z)); return true; }
  /** Everything back inside what a person can do. */
  hold() {
    const P = this.P; if (!this.frames()) return; this.twist(CHEST, UPPER, LOWER, this.qp, this.qc, RANGE.spine, 0.45);
    if (axes(P, false)) { this.ball(TL, KL, [AL, OL], 1, RANGE.hip); this.ball(TR, KR, [AR, OR], -1, RANGE.hip); this.bend(TL, KL, AL, [OL], -1, RANGE.knee, 0.42); this.bend(TR, KR, AR, [OR], -1, RANGE.knee, 0.42); this.foot(KL, AL, OL); this.foot(KR, AR, OR); }
    if (axes(P, true)) {
      this.ball(SL, EL, [HL], 1, RANGE.shoulder); this.ball(SR, ER, [HR], -1, RANGE.shoulder); this.bend(SL, EL, HL, [], 1, RANGE.elbow, 0.95); this.bend(SR, ER, HR, [], 1, RANGE.elbow, 0.95);
      get(d, P, NECK, HEAD).normalize(); const a = Math.atan2(d.dot(Z), d.dot(Y)), b = Math.asin(clamp(d.dot(X), -1, 1)), a2 = clamp(a, RANGE.neck.bend[0] * D, RANGE.neck.bend[1] * D), b2 = clamp(b, -RANGE.neck.side * D, RANGE.neck.side * D); if (a !== a2 || b !== b2) { const c = Math.cos(b2); t.set(0, 0, 0).addScaledVector(X, Math.sin(b2)).addScaledVector(Y, c * Math.cos(a2)).addScaledVector(Z, c * Math.sin(a2)); this.aim(NECK, HEAD, [], t); }
    }
  }
  foot(k, a, o) { get(t, this.P, k, a).normalize(); h.copy(X).addScaledVector(t, -X.dot(t)); const w = h.length(); if (w < 0.25) return; h.multiplyScalar(1 / w); f.crossVectors(t, h); get(d, this.P, a, o).normalize(); const q = Math.atan2(d.dot(f), d.dot(t)), q2 = q < -Math.PI / 2 ? RANGE.ankle[1] * D : clamp(q, RANGE.ankle[0] * D, RANGE.ankle[1] * D), s = clamp(d.dot(h), -0.3, 0.3), c = Math.sqrt(1 - s * s); if (q === q2 && s === d.dot(h)) return; v.set(0, 0, 0).addScaledVector(t, Math.cos(q2) * c).addScaledVector(f, Math.sin(q2) * c).addScaledVector(h, s); this.aim(a, o, [], v); }
  /** How far outside a person's range any joint is now (degrees): for the tests. */
  strain() {
    const P = this.P, out = {}, say = (n, a) => { if (a > (out[n] || 0)) out[n] = a; }, over = (a, [lo, hi]) => Math.max(0, lo - a, a - hi); if (!this.frames()) return { lost: 180 }; Qa.copy(this.qp).invert().multiply(this.qc); E.setFromQuaternion(Qa, 'YXZ'); say('spine', Math.max(over(E.x / D, RANGE.spine.bend), Math.abs(E.y / D) - RANGE.spine.turn, Math.abs(E.z / D) - RANGE.spine.side));
    const ball = (n, i, j, s, R) => { get(d, P, i, j).normalize(); say(n, over(Math.asin(clamp(d.dot(X) * s, -1, 1)) / D, R.out)); const y = -d.dot(Y), z = d.dot(Z); if (Math.hypot(y, z) > 0.4) say(n, Math.min(over(Math.atan2(z, y) / D, R.fwd), over(Math.atan2(z, y) / D + 360, R.fwd))); }, bend = (n, i, j, k, w, R) => { get(t, P, i, j).normalize(); if (w > 0) swing(h.copy(X), Y, t); else { h.copy(X).addScaledVector(t, -X.dot(t)); const l = h.length(); if (l < 0.4) return; h.multiplyScalar(1 / l); } f.crossVectors(t, h).multiplyScalar(w); get(d, P, j, k).normalize(); say(n, over(Math.atan2(d.dot(f), d.dot(t)) / D, R)); };
    axes(P, false); ball('hip', TL, KL, 1, RANGE.hip); ball('hip', TR, KR, -1, RANGE.hip); bend('knee', TL, KL, AL, -1, RANGE.knee); bend('knee', TR, KR, AR, -1, RANGE.knee); axes(P, true); ball('shoulder', SL, EL, 1, RANGE.shoulder); ball('shoulder', SR, ER, -1, RANGE.shoulder); bend('elbow', SL, EL, HL, 1, RANGE.elbow); bend('elbow', SR, ER, HR, 1, RANGE.elbow); return out;
  }
  /** The muscles: every point towards its place in `pose`, `k` of the way, by at most `most` m; the rib cage's from the pelvis, the arms' and the head's from the rib cage. `quiet`: without giving it speed. */
  seek(pose, size, k, most, quiet) {
    const P = this.P; for (const part of [0, 1]) {
      if (!axes(P, !!part)) return; const o = part ? CHEST : HIPS; for (const i of part ? ARMS : TRUNK) { const q = pose.p[i]; d.set(0, 0, 0).addScaledVector(X, q.x * size).addScaledVector(Y, q.y * size).addScaledVector(Z, q.z * size); d.x += P[o * 3] - P[i * 3]; d.y += P[o * 3 + 1] - P[i * 3 + 1]; d.z += P[o * 3 + 2] - P[i * 3 + 2]; const l = d.length(); if (l < 1e-5) continue; d.multiplyScalar(Math.min(k, most / l)); if (quiet) this.move(i, d.x, d.y, d.z); else { P[i * 3] += d.x; P[i * 3 + 1] += d.y; P[i * 3 + 2] += d.z; } }
    }
  }
  /** How far he is from a pose (m, the mean over the limbs). */
  off(pose, size) { const P = this.P; let s = 0; for (const part of [0, 1]) { if (!axes(P, !!part)) return 9; const o = part ? CHEST : HIPS; for (const i of part ? ARMS : TRUNK) { const q = pose.p[i]; get(d, P, o, i); s += Math.hypot(d.dot(X) - q.x * size, d.dot(Y) - q.y * size, d.dot(Z) - q.z * size); } } return s / 15; }
}
const UPPER = [NECK, HEAD, SL, EL, HL, SR, ER, HR], LOWER = [HIPS, TL, KL, AL, OL, TR, KR, AR, OR], TRUNK = [NECK, SL, SR, KL, AL, OL, KR, AR, OR], ARMS = [HEAD, EL, HL, ER, HR];

// ---- the poses
const LYING = { back: [['fall_topple', 1], ['fall_sit', 1], ['fall_headshot', 1], ['COMBAT_Knockdown', 1]], front: [['getup_front', 0], ['fall_plant', 1], ['fall_crumple', 1], ['fall_clutch', 1]], side: [['bail', 0.5], ['getup_front', 0], ['fall_crumple', 1]], brace: [['bail', 0.5]], limp: [['fall_headshot', 1], ['fall_crumple', 1]] };
const cache = new Map();
/** The poses of a kind for a skeleton: [{ p: 18 points, of the trunk and legs in the pelvis' frame, of the head and arms in the rib cage's; q: the 21 turns }], each also mirrored. */
export function poses(kind, list) {
  const key = kind + (list.length > 30 ? 'h' : ''); if (cache.has(key)) return cache.get(key); const out = [];
  for (const [name, u] of LYING[kind]) { const c = clip(name); if (!c) return []; for (const flip of [false, true]) { const fr = c.sample(c.dur * u, newFrame()); if (flip) mirrorFrame(fr); out.push({ name, p: local(places(fr, list)), q: Array.from({ length: 21 }, (_, i) => new THREE.Quaternion().fromArray(fr.q, i * 4)), f: fr.f.slice() }); } }
  cache.set(key, out); return out;
}
function places(fr, list) {
  const at = [], turn = [], by = {}; for (let i = 0; i < 21; i++) { const b = list[i], up = i ? list.indexOf(b.parent) : -1, q = new THREE.Quaternion().fromArray(fr.q, i * 4); at[i] = i ? b.position.clone().applyQuaternion(turn[up]).add(at[up]) : new V3(0, 0, 0); turn[i] = i ? turn[up].clone().multiply(q) : q; by[b.name] = i; }
  const P = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const p = i === HEAD ? new V3(0, 0.1, 0.015).applyQuaternion(turn[by.Head]).add(at[by.Head]) : at[by[JOINT[i]]]; P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; } return P;
}
function local(P) { const out = Array.from({ length: N }, () => new V3()); for (const part of [0, 1]) { axes(P, !!part); const o = part ? CHEST : HIPS; for (const i of part ? ARMS : TRUNK) { get(d, P, o, i); out[i].set(d.dot(X), d.dot(Y), d.dot(Z)); } } return out; }
