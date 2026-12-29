// A body that nothing holds up any more: eighteen points (the joints, the head, the toes) with mass, tied by the lengths of the bones and by what the joints allow, under gravity, against the
// ground, the walls and every car as it moves. Struck by a car a man is therefore taken by the legs, goes over on the bonnet, up the windscreen or under, and comes off as the blow, the car's
// shape and its braking have it: nothing of that is written down anywhere. Position-based dynamics (Verlet), four small steps a frame.
//   tone     somebody who is alive is not a sack: for the first moments he holds his joints, then draws arms and knees in (it fades with the force of the blow, and is nil in the dead)
//   poses    the skeleton is laid through the points (each bone along its limb, the elbows and knees giving the turn), blended in from the pose he was in when he was hit
//   rising   once he lies still and has got his breath, deaths.js takes over from the pose he lies in, with the getting up it has for everybody, and the two are blended
// It has the face of a Death (deaths.js), so whoever owns the body does not care which of the two it is.
import { topOf, beltOf, wideOf } from './carshapes.js';
import { depths, settle } from './skin.js';
import * as THREE from 'three';
import { surface } from '../fx.js';
import { ground } from '../ground.js';
import { circleContacts } from '../world.js';
import { Joints, swing, hinges, poses, axes, JOINT, N, HIPS, CHEST, NECK, HEAD, SL, EL, HL, SR, ER, HR, TL, KL, AL, OL, TR, KR, AR, OR } from './joints.js';
import { newFrame } from '../clips.js';

const V3 = THREE.Vector3, Qt = THREE.Quaternion, G = 9.81, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), rnd = (a, b) => a + Math.random() * (b - a);
export const LIMIT = { active: 8, far: 75 };                                     // (how many at once are worked out, and to what distance: beyond, the falls of deaths.js)
const KG = [14, 14, 5, 5, 4, 2.2, 1.4, 4, 2.2, 1.4, 7, 5, 2.4, 0.8, 7, 5, 2.4, 0.8], IM = KG.map((m) => 1 / m), MASS = KG.reduce((q, m) => q + m, 0), R = [0.12, 0.13, 0.07, 0.11, 0.075, 0.045, 0.04, 0.075, 0.045, 0.04, 0.09, 0.06, 0.045, 0.035, 0.09, 0.06, 0.045, 0.035];
// bones and the two solid pieces, the pelvis and the rib cage: kept at their length
const ROD = [[HIPS, TL], [HIPS, TR], [TL, TR], [HIPS, CHEST], [CHEST, NECK], [CHEST, SL], [CHEST, SR], [SL, SR], [NECK, SL], [NECK, SR], [NECK, HEAD], [SL, EL], [EL, HL], [SR, ER], [ER, HR], [TL, KL], [KL, AL], [AL, OL], [TR, KR], [KR, AR], [AR, OR]];
// what may not go through what (the ranges of the joints are joints.js)
const APART = [[KL, KR, 0.12], [AL, AR, 0.09], [EL, HIPS, 0.2], [ER, HIPS, 0.2], [EL, CHEST, 0.2], [ER, CHEST, 0.2], [HL, CHEST, 0.17], [HR, CHEST, 0.17], [HL, HEAD, 0.14], [HR, HEAD, 0.14], [HL, HIPS, 0.16], [HR, HIPS, 0.16], [HL, HR, 0.08]];

const a = new V3(), b = new V3(), c = new V3(), d = new V3(), e = new V3(), M = new THREE.Matrix4(), Q = new Qt(), Q2 = new Qt(), I4 = new THREE.Matrix4(), hitsAt = [];
export class Ragdoll {
  /** `make(o)`: a Death that carries on from here (the getting up). o as Death's; o.v: the speed he had himself; o.kick(i, p): an extra speed for each point (a blast, a blow). */
  constructor(deaths, human, o, make) {
    const info = o.info || {}, power = info.power ?? 0.6; Object.assign(this, { g: deaths.g, human, group: human.group, lethal: !!o.lethal, make, t: 0, tc: 0, calm: 0, gone: false, landed: false, phys: true, heading: o.heading, power, lie: o.lie === undefined || o.lie > 30 ? rnd(2, 4) : o.lie, name: 'ragdoll', solid: true, plan: null, rise: null, asleep: false, bleedT: 0, slid: 0, hurt: 0, size: human.group.scale.y || 1 });
    this.left = o.left || null; human.shade?.hide(); const { list, group, bones } = human; group.updateMatrixWorld(true); this.look = o.look; this.car = null;
    this.p = new Float64Array(N * 3); this.q = new Float64Array(N * 3); this.owe = 0; this.x0 = null; const P = this.p; for (let i = 0; i < N; i++) { if (i === HEAD) { bones.Head.getWorldPosition(a); a.add(b.set(0, 0.1 * this.size, 0.015).applyQuaternion(bones.Head.getWorldQuaternion(Q))); } else bones[JOINT[i]].getWorldPosition(a); P[i * 3] = a.x; P[i * 3 + 1] = a.y; P[i * 3 + 2] = a.z; }
    // the lengths of this body, standing straight (its own bones: everybody's are a little different)
    const at = (n) => { a.set(0, 0, 0); for (let k = n; k && k !== group; k = k.parent) a.add(k.position); return a.clone().multiplyScalar(this.size); }, W = JOINT.map((n, i) => (n ? at(bones[n]) : at(bones.Head).add(b.set(0, 0.1, 0.015).multiplyScalar(this.size)))), L = (i, j) => W[i].distanceTo(W[j]);
    this.rod = ROD.map(([i, j]) => [i, j, L(i, j)]); this.joints = new Joints(this.p, this.q); this.apart = APART.map(([i, j, l]) => [i, j, l * this.size]); this.bind(W);
    const v = o.v || [0, 0, 0], h = 1 / 240, push = o.kick; this.h = h; for (let i = 0; i < N; i++) { const k = push ? push(i, a.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])) : [0, 0, 0]; for (let n = 0; n < 3; n++) this.q[i * 3 + n] = P[i * 3 + n] - (v[n] + k[n]) * h; }
    this.tone = this.lethal ? 0.12 : 1; this.wound = 'Chest'; this.q0 = list.slice(0, 21).map((k) => k.quaternion.clone()); this.g0 = { p: group.position.clone(), q: group.quaternion.clone() }; this.from = { q: this.q0, p: null, hq: list[0].getWorldQuaternion(new Qt()) }; this.mark();
    this.px = P[0]; this.pz = P[2]; this.bx = this.px; this.bz = this.pz; this.yawNow = 0; this.nearCars = [];
    if (o.instant) { for (let i = 0; i < 90; i++) this.step(1 / 60); this.landed = this.pooled = true; this.pose(1); }
  }
  /** Which way each bone lies in the straight body: the frame its world pose is measured from. */
  bind(W) { const F = (this.rest = {}); F.pelvis = this.frame(new Qt(), W, HIPS); F.chest = this.frame(new Qt(), W, CHEST); F.head = this.frame(new Qt(), W, HEAD); for (const [n, i, j, k, s] of LIMBS) F[n] = limb(new Qt(), W[i], W[j], X1, s); }
  frame(out, W, at) { const [l, r, lo, hi] = at === HIPS ? [TL, TR, null, CHEST] : at === CHEST ? [SL, SR, CHEST, NECK] : [SL, SR, NECK, HEAD]; a.copy(W[l]).sub(W[r]).normalize(); b.copy(W[hi]); if (lo === null) b.sub(c.copy(W[l]).add(W[r]).multiplyScalar(0.5)); else b.sub(W[lo]); if (at === HEAD) { b.normalize(); a.addScaledVector(b, -a.dot(b)).normalize(); } else b.addScaledVector(a, -a.dot(b)).normalize(); c.crossVectors(a, b); return out.setFromRotationMatrix(M.makeBasis(a, b, c)); }
  mark() { const P = this.p; this.W ??= Array.from({ length: N }, () => new V3()); for (let i = 0; i < N; i++) this.W[i].set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); }

  get lying() { return this.landed; }
  get inCar() { return false; }
  get done() { return this.rise ? this.rise.done : this.lethal && this.landed; }
  get yaw() { return this.rise ? this.rise.yaw : this.heading; }
  get down() { return this.rise ? this.rise.down : this.landed; }
  get lieEnd() { return this.rise ? this.rise.lieEnd : Infinity; }
  eta() { return this.rise ? this.rise.eta() : this.lethal ? 0 : Math.max(0.6, 3 - this.t) + this.lie + 2; }

  /** One step of all the points. */
  solve(h, cars) {
    const P = this.p, O = this.q, g = G * h * h, tone = this.tone; let moved = 0; const k0 = this.onto && this.onto.t > this.t - 0.03 ? this.onto.k.car : null, ux = k0 ? k0.vx * h : 0, uz = k0 ? k0.vz * h : 0, E0 = this.energy(ux, uz, g); this.met = false;
    for (let i = 0; i < N * 3; i += 3) { for (let n = 0; n < 3; n++) { const v = clamp((P[i + n] - O[i + n]) * 0.9995, -0.17, 0.17); O[i + n] = P[i + n]; P[i + n] += v; } P[i + 1] -= g; }
    const B = this.whole(this.b0 ??= new Float64Array(9));
    for (let k = 0; k < 4; k++) {
      for (const [i, j, l] of this.rod) this.tie(i, j, l, l, 1); for (const [i, j, l] of this.apart) this.stop(i, j, l, 9, 0.7); this.joints.hold();
    }
    // the muscles: in the air he covers up, on the ground he comes to rest as people lie (joints.js); then the bones at their lengths once more
    if (this.want) this.joints.seek(this.want, this.size, this.drive, this.drive > 0.03 ? 0.004 : 0.0025, this.settling); for (let k = 0; k < 2; k++) for (const [i, j, l] of this.rod) this.tie(i, j, l, l, 1);
    this.keep(B);
    // the ground, and what is on it
    for (let i = 0; i < N; i++) {
      const o = i * 3, y = (this.floor[i] || 0) + this.skin[i], pen = y - P[o + 1]; if (pen > 0) { const vy = P[o + 1] - O[o + 1]; if (vy < -1.6 * h * 1) this.knock(i, -vy / h); P[o + 1] = y; O[o + 1] = y - Math.max(0, -vy) * 0.12; this.rub(o, 0, 0, i === HEAD || i < 3 ? 0.62 : 0.75, Math.max(Math.min(pen, 5 * g), -vy)); this.touch = this.t; }
    }
    if (this.push) this.push[2] = 0; for (const k of cars) this.against(k, h); if (this.push?.[2] > 0) for (let o = 0; o < N * 3; o += 3) { P[o] += this.push[0]; P[o + 2] += this.push[1]; O[o] += this.push[0]; O[o + 2] += this.push[1]; }   // (under a car that stands or creeps: he is clear of it before he does anything else)
    if (this.touch === this.t) for (let k = 0; k < 14; k++) { this.joints.hold(); let off = 0; for (const [i, j, l] of this.rod) { off = Math.max(off, Math.abs(this.gap(i, j) / l - 1)); this.tie(i, j, l, l, 1); } for (let n = 0; n < 2; n++) for (const [i, j, l] of this.rod) this.tie(i, j, l, l, 1); if (k > 1 && off < 0.03) break; }   // (what struck one part of him pulls the rest along)
    // the books: seen from what he is in touch with (the road, or the car that carries him), he may lose energy in a step, but not gain any
    if (!this.met || k0) { const E1 = this.energy(ux, uz, g), K1 = this.kin; if (E1 > E0 && K1 > 0) { const f = Math.sqrt(Math.max(0, 1 - (E1 - E0) / K1)); for (let o = 0; o < N * 3; o += 3) { O[o] = P[o] - ux - (P[o] - O[o] - ux) * f; O[o + 1] = P[o + 1] - (P[o + 1] - O[o + 1]) * f; O[o + 2] = P[o + 2] - uz - (P[o + 2] - O[o + 2] - uz) * f; } } }
    for (let i = 0; i < N * 3; i++) moved = Math.max(moved, Math.abs(P[i] - O[i])); return moved / h;
  }
  /** The body as one: where its weight is, how it moves, and its spin about that (all a step's worth). */
  whole(B) {
    const P = this.p, O = this.q; B.fill(0); for (let i = 0; i < N; i++) { const o = i * 3, m = KG[i]; for (let n = 0; n < 3; n++) { B[n] += P[o + n] * m; B[3 + n] += (P[o + n] - O[o + n]) * m; } } for (let n = 0; n < 6; n++) B[n] /= MASS;
    for (let i = 0; i < N; i++) { const o = i * 3, m = KG[i], x = P[o] - B[0], y = P[o + 1] - B[1], z = P[o + 2] - B[2], u = P[o] - O[o] - B[3], v = P[o + 1] - O[o + 1] - B[4], w = P[o + 2] - O[o + 2] - B[5]; B[6] += m * (y * w - z * v); B[7] += m * (z * u - x * w); B[8] += m * (x * v - y * u); } return B;
  }
  /** Whatever his joints and muscles do among themselves, his weight goes on as it went and he keeps his spin: a leg that reaches the end of its travel takes the rest of him along. */
  keep(B) {
    const P = this.p, O = this.q, C = this.whole(this.b1 ??= new Float64Array(9)); let xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0; for (let i = 0; i < N; i++) { const o = i * 3, m = KG[i], x = P[o] - C[0], y = P[o + 1] - C[1], z = P[o + 2] - C[2]; xx += m * (y * y + z * z); yy += m * (x * x + z * z); zz += m * (x * x + y * y); xy -= m * x * y; xz -= m * x * z; yz -= m * y * z; }
    const l = B[6] - C[6], m = B[7] - C[7], n = B[8] - C[8], a1 = yy * zz - yz * yz, a2 = xz * yz - xy * zz, a3 = xy * yz - yy * xz, det = xx * a1 + xy * a2 + xz * a3 || 1; let wx = (a1 * l + a2 * m + a3 * n) / det, wy = (a2 * l + (xx * zz - xz * xz) * m + (xy * xz - xx * yz) * n) / det, wz = (a3 * l + (xy * xz - xx * yz) * m + (xx * yy - xy * xy) * n) / det; const w = Math.hypot(wx, wy, wz), most = 6 * this.h; if (w > most) { wx *= most / w; wy *= most / w; wz *= most / w; }
    for (let o = 0; o < N * 3; o += 3) { const x = P[o] - C[0], y = P[o + 1] - C[1], z = P[o + 2] - C[2], u = P[o] - O[o] + B[3] - C[3] + wy * z - wz * y, v = P[o + 1] - O[o + 1] + B[4] - C[4] + wz * x - wx * z, q = P[o + 2] - O[o + 2] + B[5] - C[5] + wx * y - wy * x; P[o] += B[0] - C[0]; P[o + 1] += B[1] - C[1]; P[o + 2] += B[2] - C[2]; O[o] = P[o] - u; O[o + 1] = P[o + 1] - v; O[o + 2] = P[o + 2] - q; }
  }
  /** What he has in him, of movement (against something going by ux, uz a step) and of height: kg m² a step². */
  energy(ux, uz, g) { const P = this.p, O = this.q; let K = 0, H = 0; for (let i = 0; i < N; i++) { const o = i * 3, x = P[o] - O[o] - ux, y = P[o + 1] - O[o + 1], z = P[o + 2] - O[o + 2] - uz; K += 0.5 * KG[i] * (x * x + y * y + z * z); H += KG[i] * P[o + 1] * g; } this.kin = K; return K + H; }
  gap(i, j) { const P = this.p, A = i * 3, B = j * 3; return Math.hypot(P[A] - P[B], P[A + 1] - P[B + 1], P[A + 2] - P[B + 2]); }
  tie(i, j, lo, hi, k) {
    const P = this.p, A = i * 3, B = j * 3, x = P[B] - P[A], y = P[B + 1] - P[A + 1], z = P[B + 2] - P[A + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, w = l < lo ? lo : l > hi ? hi : l; if (w === l) return; const s = ((l - w) / l / (IM[i] + IM[j])) * k, m = s * IM[i], n = s * IM[j];
    P[A] += x * m; P[A + 1] += y * m; P[A + 2] += z * m; P[B] -= x * n; P[B + 1] -= y * n; P[B + 2] -= z * n;
  }
  /** The end of a joint's travel: it stops there, and does not spring back. */
  stop(i, j, lo, hi, k) {
    const P = this.p, O = this.q, A = i * 3, B = j * 3, x = P[B] - P[A], y = P[B + 1] - P[A + 1], z = P[B + 2] - P[A + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, w = l < lo ? lo : l > hi ? hi : l; if (w === l) return; this.tie(i, j, lo, hi, k);
    const nx = x / l, ny = y / l, nz = z / l, v = (P[B] - O[B] - P[A] + O[A]) * nx + (P[B + 1] - O[B + 1] - P[A + 1] + O[A + 1]) * ny + (P[B + 2] - O[B + 2] - P[A + 2] + O[A + 2]) * nz, back = l < lo ? v : -v; if (back <= 0) return; const s = v / (IM[i] + IM[j]), m = s * IM[i], n = s * IM[j]; O[A] -= nx * m; O[A + 1] -= ny * m; O[A + 2] -= nz * m; O[B] += nx * n; O[B + 1] += ny * n; O[B + 2] += nz * n;
  }
  /** Friction: what a point slides (against a thing moving by ux, uz this step) is held back by what presses it there. */
  rub(o, ux, uz, mu, press) { const P = this.p, O = this.q, x = P[o] - O[o] - ux, z = P[o + 2] - O[o + 2] - uz, l = Math.hypot(x, z); if (l < 1e-7) return; const s = Math.min(1, (mu * press) / l); P[o] -= x * s; P[o + 2] -= z * s; }
  /** Against a car, wherever it is going: out of its metal by the shortest way, and along with it. */
  against(k, h) {
    const P = this.p, O = this.q, { car, s, c: cs, y0, hw, hl } = k, w = car.yaw;
    for (let i = 0; i < N; i++) {
      const o = i * 3, dx = P[o] - car.x, dz = P[o + 2] - car.z, z = dx * s + dz * cs, x = dx * cs - dz * s, r = Math.max(R[i], Math.min(0.2, this.skin[i])); if (z > hl + r || z < -hl - r || x > hw + r || x < -hw - r) continue; const y = P[o + 1] - y0, slow = car.speed < 2.5; if (y < 0.24 - r && !slow) continue; if (slow && y < 0.3 && this.t > 0.5) { const side = hw + r - Math.abs(x), end = hl + r - Math.abs(z), q = Math.min(0.004, Math.min(side, end)), nx = side < end ? Math.sign(x) || 1 : 0, nz = side < end ? 0 : Math.sign(z) || 1; this.push ??= [0, 0]; const b = side < end * 1.0 ? side : end; if (b > (this.push[2] || 0)) { this.push[0] = (nx * cs + nz * s) * q; this.push[1] = (-nx * s + nz * cs) * q; this.push[2] = b; } continue; } const T = k.low ? Math.min(topOf(car, z), beltOf(car)) : topOf(car, z), top = T + r - y; if (top <= 0) continue;
      const side = Math.min(hw, wideOf(car, y)) + r - Math.abs(x), end = hl + r - Math.abs(z); if (side <= 0) continue; const ux = (car.vx + w * dz) * h, uz = (car.vz - w * dx) * h, was = O[o + 1] - y0; let nx = 0, nz = 0, ny = 0, pen;   // (how far it has moved under him)
      if (top < side && top < end * 1.4 || was > T + r - 0.05 || k.low) { pen = top; ny = 1; } else if (end < side) { pen = end; nz = Math.sign(z) || 1; } else { pen = side; nx = Math.sign(x) || 1; }
      this.touch = this.t; this.car = car; this.met = true; (this.onto ??= {}).k = k; this.onto.t = this.t;
      if (ny) { const vy = P[o + 1] - O[o + 1]; if (vy < -1.6 * h) this.knock(i, -vy / h, car); pen = Math.min(pen, 0.05); P[o + 1] += pen; O[o + 1] = P[o + 1] - Math.max(0, vy) - Math.max(0, -vy) * 0.1; this.rub(o, ux, uz, 0.3, Math.max(Math.min(pen, 4 * G * h * h), -vy)); continue; }
      const wx = nx * cs + nz * s, wz = -nx * s + nz * cs, vn = (P[o] - O[o] - ux) * wx + (P[o + 2] - O[o + 2] - uz) * wz; pen = Math.min(pen, 0.045); P[o] += wx * pen; P[o + 2] += wz * pen; if (vn < 0) { this.knock(i, -vn / h, car); const q = -vn * 1.1; O[o] = P[o] - (P[o] - pen * wx - O[o] + wx * q); O[o + 2] = P[o + 2] - (P[o + 2] - pen * wz - O[o + 2] + wz * q); } else { O[o] += wx * pen; O[o + 2] += wz * pen; }
    }
  }
  /** A part of him strikes something at `v` m/s. The head and the chest count. */
  knock(i, v, car) { if (v > this.hard) { this.hard = v; this.hardAt = i; this.hardCar = car || null; } if (v > 3) this.hurt = Math.max(this.hurt, v * (i === HEAD ? 1.35 : i < 5 ? 1 : 0.5)); }

  /** What his muscles are after just now. */
  mind() {
    const P = this.p, h = this.h; const k = this.onto && this.onto.t > this.t - 0.1 ? this.onto.k.car : null, kx = k ? k.vx * h : 0, kz = k ? k.vz * h : 0; let v = 0; for (let i = 0; i < N; i++) v += Math.hypot(P[i * 3] - this.q[i * 3] - kx, P[i * 3 + 1] - this.q[i * 3 + 1], P[i * 3 + 2] - this.q[i * 3 + 2] - kz) * KG[i]; v /= MASS * h; const list = this.human.list, high = P[1] - (this.floor?.[0] || 0);
    if (v < 1.9 && high < 0.5 && this.t > 0.5 && !k && axes(P, true)) { // down: the lying pose nearest to how he has come down
      if (!this.settling || (this.again = (this.again || 0) + 1) % 30 === 0) { const s = Math.sin, a = this.side(), kind = a > 0.4 ? 'back' : a < -0.35 ? 'front' : 'side'; if (!this.settling || this.kind !== kind) { let best = null, least = 9; for (const q of poses(kind, list)) { const e = this.joints.off(q, this.size) * (0.9 + 0.2 * Math.random()); if (e < least) { least = e; best = q; } } if (best) { this.want = best; this.kind = kind; } } this.settling = !!this.want; }
      this.drive = Math.min(0.09, (this.drive || 0) + 0.0016);
    } else { if (this.settling || !this.want) { this.settling = false; const q = poses(this.lethal ? 'limp' : 'brace', list); this.want = q.length ? q[(Math.random() * q.length) | 0] : null; } this.drive = this.t < 0.07 ? 0 : (this.lethal ? 0.0012 : 0.0055 * this.tone) * Math.min(1, this.t * 4) * clamp((v - 0.8) / 4, 0.08, 1); }
  }
  /** How much his chest looks up (1: on his back, -1: on his face). */
  side() { axes(this.p, true); const P = this.p, x = [P[12] - P[21], P[14] - P[23]], y = [P[6] - P[3], P[8] - P[5]], l = Math.hypot(P[12] - P[21], P[13] - P[22], P[14] - P[23]) * Math.hypot(P[6] - P[3], P[7] - P[4], P[8] - P[5]) || 1; return (x[1] * y[0] - x[0] * y[1]) / l; }

  step(dt) {
    dt += this.owe; if (dt < 0.002) { this.owe = dt; return; } this.owe = 0;   // (a frame that lasted no time at all, as there are after a hitch: it is made up for in the next)
    const g = this.g, P = this.p, O = this.q; this.t += dt; this.hard = 0; this.tone = this.lethal ? 0.12 : clamp(1.4 - this.power * 0.5, 0.3, 1); this.mind();
    // the floor under each point, and the cars that could touch him
    this.skin ??= Float32Array.from(R); if (this.under) for (let i = 0; i < N; i++) { const to = clamp(this.under[i], R[i] * 0.7, 0.3); this.skin[i] += (to - this.skin[i]) * (to > this.skin[i] ? 0.5 : 0.25); }   // (as thick as he is on the side he is lying on)
    this.floor ??= new Float32Array(N); for (let i = 0; i < N; i++) this.floor[i] = surface.y(P[i * 3], P[i * 3 + 2]);
    const near = this.nearCars; near.length = 0; for (const car of g.cars || []) { if (car.gone || car.spec.bike || (this.left?.car === car && this.left.way !== 'front' && this.t < 0.4)) continue; const far = car.spec.len / 2 + 1.5 + car.speed * dt; if (Math.abs(car.x - P[0]) > far || Math.abs(car.z - P[2]) > far) continue; near.push({ car, s: Math.sin(car.heading), c: Math.cos(car.heading), y0: car.group?.position.y ?? ground.y(car.x, car.z), hw: car.spec.wid / 2 - 0.02, hl: car.spec.len / 2 - 0.05, low: this.left?.car === car && this.t < 0.7 }); }   // (low: he is on his way out of it through the windscreen: over the scuttle and the bonnet, there is no roof in front of him)
    const n = Math.min(12, Math.max(1, Math.ceil(dt * 240 - 0.3))), h = dt / n;   // (never by the step before: one very short frame would leave him with a thousand steps in every frame after it)
     if (Math.abs(h - this.h) > 1e-6) { const k = h / this.h; for (let i = 0; i < N * 3; i++) O[i] = P[i] - (P[i] - O[i]) * k; this.h = h; } let v = 0; for (let k = 0; k < n; k++) v = this.solve(h, near);
    // the walls (once a frame: the head, the trunk, hands and feet)
    if (g.grid) for (const i of [HIPS, CHEST, HEAD, HL, HR, KL, KR, AL, AR]) { const o = i * 3; for (const q of circleContacts(g.grid, P[o], P[o + 2], R[i], hitsAt)) { const y = P[o + 1] - this.floor[i]; if (q.box.h !== undefined && y > q.box.h + 0.05) continue; const vn = ((P[o] - O[o]) * q.nx + (P[o + 2] - O[o + 2]) * q.nz) / h; P[o] += q.nx * q.pen; P[o + 2] += q.nz * q.pen; O[o] += q.nx * q.pen; O[o + 2] += q.nz * q.pen; if (vn < 0) { this.knock(i, -vn); O[o] += q.nx * vn * h * 1.15; O[o + 2] += q.nz * vn * h * 1.15; this.touch = this.t; } } }
    if (this.hard > 1.8) this.thump(this.hardAt, this.hard, this.hardCar);
    const onCar0 = this.car && this.touch > this.t - 0.1 && P[1] - this.floor[0] > 0.45 && this.car.speed < 1.5, onCar = near.some((k) => k.car.speed > 0.6 || !this.lethal) && this.car && this.touch > this.t - 0.1 && P[1] - this.floor[0] > 0.45; let cx = 0, cy = 0, cz = 0; for (let i = 0; i < N; i++) { const o = i * 3; cx += (P[o] - O[o]) * KG[i]; cy += (P[o + 1] - O[o + 1]) * KG[i]; cz += (P[o + 2] - O[o + 2]) * KG[i]; } const go = Math.hypot(cx, cy, cz) / MASS / h, low = this.p[1] - this.floor[0] < 0.5 && !onCar;
    if (low && (v < 1.2 || go < 0.5)) { const k = Math.exp(-dt * (go < 0.5 ? 5 + 6 * Math.min(3, this.t) : 5)); for (let i = 0; i < N * 3; i++) O[i] = P[i] - (P[i] - O[i]) * k; }   // (flesh does not rock on like wood)
    if (onCar0 && !this.lethal && this.t > 1 && go < 1.2) { const c = this.car, s = Math.sin(c.heading), k = Math.cos(c.heading), dx = this.px - c.x, dz = this.pz - c.z, f = dx * s + dz * k, l = dx * k - dz * s, out = c.spec.len / 2 - Math.abs(f) < c.spec.wid / 2 - Math.abs(l) + 0.4 ? [s * Math.sign(f), k * Math.sign(f)] : [k * Math.sign(l || 1), -s * Math.sign(l || 1)], q = 5.5 * dt * h; for (let o = 0; o < N * 3; o += 3) { O[o] -= out[0] * q; O[o + 2] -= out[1] * q; } }   // (alive, he does not stay up there)
    if (this.shuffle > 0 && this.off && !this.lethal) { this.shuffle -= dt; const q = 11 * dt * h; for (let o = 0; o < N * 3; o += 3) { O[o] -= this.off[0] * q; O[o + 2] -= this.off[1] * q; } }
    this.calm = (v < (this.t > 2 ? 0.5 : 0.32) || (go < 0.12 && low && this.t > 1.5)) && !onCar ? this.calm + dt : 0; if (this.calm > 0.45) this.asleep = true;
    if (!this.lethal && this.t > 6 && v < 1.2 && !this.asleep) { if (!(this.shuffle > 0) && !this.free()) this.shuffle = 0.3; if (this.t > 8.5) { this.asleep = true; this.lie = Math.min(this.lie, 0.1); } }   // (hung up on a bumper, he works himself loose)
    let sum = 0; for (let i = 0; i < N * 3; i++) sum += P[i] + O[i]; if (!Number.isFinite(sum)) { this.asleep = true; for (let i = 0; i < N; i++) { P[i * 3] = O[i * 3] = this.W[i].x; P[i * 3 + 1] = O[i * 3 + 1] = this.W[i].y; P[i * 3 + 2] = O[i * 3 + 2] = this.W[i].z; } }
  }
  /** The sound and the dust of it, where it happens. */
  thump(i, v, car) {
    if (this.t - (this.said ?? -1) < 0.14) return; this.said = this.t; const g = this.g, o = i * 3, P = this.p; { const S = g.sound?.impacts, x = P[o], y = P[o + 1], z = P[o + 2]; if (!(car && this.t < 0.25) && !(car ? S?.wall?.(this, x, y - 0.9, z, v) : S?.land?.(this, { x, y, z, v: Math.min(v, 9), dead: this.lethal }))) g.sound?.thud?.(clamp(v / 9, 0.15, 1.3)); } if (car && v > 5 && i < 5) g.onBodyHit?.(car, P[o], P[o + 1], P[o + 2], v);
    if (!this.landed && !car && (i < 5 || i === TL || i === TR)) { this.landed = true; if (this.lethal && !this.pooled) this.bleedSoon = this.t + 0.5; } if (this.lethal && v > 4 && g.fx) g.fx.hit(P[o], P[o + 1], P[o + 2], { x: 0, y: 0.6, z: 0 }, 0.35, false);
    if (!car && v > 3 && g.fx?.smoke) for (let k = 0; k < 3; k++) g.fx.smoke.emit({ x: P[o] + rnd(-0.2, 0.2), y: this.floor[i] + 0.06, z: P[o + 2] + rnd(-0.2, 0.2), vx: rnd(-0.5, 0.5), vy: rnd(0.1, 0.5), vz: rnd(-0.5, 0.5), life: rnd(0.5, 0.9), s0: 0.12, s1: rnd(0.4, 0.8), a: 0.14, r: 0.62, g: 0.58, b: 0.52, drag: 1.6, rise: 0.1 });
  }

  update(dt) {
    if (this.gone) return; if (dt <= 0) return; this.tc += dt; this.dt = dt;
    if (this.rise) { this.rising(dt); if (!this.gone && !this.rise.gone) settle(this.human, dt, (this.lifted ??= {})); return; }
    if (this.asleep) { // it lies there until something drives into it
      let woken = false; for (const car of this.g.cars || []) if (car.speed > 1.2 && Math.abs(car.x - this.px) < car.spec.len / 2 + 1.2 && Math.abs(car.z - this.pz) < car.spec.len / 2 + 1.2) { woken = true; break; } if (woken) { this.asleep = false; this.calm = 0; this.t = Math.max(this.t, 1.2); }
      else { this.landed = true; if (!this.lethal && (this.lie -= dt) <= 0) { const tries = (this.tries = (this.tries || 0) + 1); if (this.free(tries > 14 ? -9 : Math.max(-0.2, 0.16 - 0.06 * tries))) this.getUp(); else { this.asleep = false; this.calm = 0; this.lie = 0.1; this.shuffle = 0.3; } } if (this.lethal && this.g.fx && !this.pooled) this.bleed(); return; }
    }
    this.step(Math.min(dt, 0.05)); this.pose(clamp(this.t / 0.1, 0, 1)); const g = this.g, sp = Math.hypot(this.p[0] - this.q[0], this.p[2] - this.q[2]) / this.h;
    if (this.lethal && g.fx) { if (this.bleedSoon && this.t > this.bleedSoon && sp < 1.2 && !this.pooled && this.p[1] - this.floor[0] < 0.4) this.bleed(); if (this.landed && sp > 1.1) { this.slid += sp * dt; if (this.slid > 0.45) { this.slid = 0; g.fx.smear(this.px, this.pz, 0.4); } } }
  }
  bleed() { this.pooled = true; this.g.fx.pool(this.p[3], this.p[5], clamp(0.7 + this.power * 0.4, 0.7, 1.5), 0.5); }

  /** The skeleton through the points; `k`: how far it has left the pose he was hit in. */
  pose(k) {
    this.mark(); const { list, group, bones } = this.human, W = this.W, F = this.rest, w = this.wq ??= Object.fromEntries(['pelvis', 'spine', 'chest', 'head', ...LIMBS.map((l) => l[0])].map((n) => [n, new Qt()]));
    const turn = (n, now) => w[n].copy(now).multiply(Q2.copy(F[n]).invert()); turn('pelvis', this.frame(Q, W, HIPS)); turn('chest', this.frame(Q, W, CHEST)); turn('head', this.frame(Q, W, HEAD)); w.spine.copy(w.pelvis).slerp(w.chest, 0.5);
    for (const [n, i, j, m, s, base] of LIMBS) { d.copy(X1).applyQuaternion(w[base]); if (n === 'ul' || n === 'ur') swing(d, Y1.set(0, 1, 0).applyQuaternion(w[base]), e.copy(W[j]).sub(W[i]).normalize()); turn(n, limb(Q, W[i], W[j], axis(e, W[i], W[j], W[m], d, s), s)); }
    // the figure's own place: upright, its hips where the hips are
    const hips = list[0]; group.quaternion.identity(); group.scale.setScalar(this.size); hips.position.y = hips.position.y || 0.96; group.position.copy(W[HIPS]).sub(a.copy(hips.position).multiplyScalar(this.size)); this.px = W[0].x; this.pz = W[0].z; this.bx = this.px; this.bz = this.pz;
    const set = (n, q, up) => { const bone = bones[n]; if (!bone) return; Q.copy(up).invert().multiply(q); if (k < 1) { const i = list.indexOf(bone); Q2.copy(i === 0 ? this.from.hq : this.q0[i]); Q2.slerp(Q, k); bone.quaternion.copy(Q2); } else bone.quaternion.copy(Q); }, id = (n) => bones[n] && (k < 1 ? bones[n].quaternion.slerpQuaternions(this.q0[list.indexOf(bones[n])], ID, k) : bones[n].quaternion.identity());
    set('Hips', w.pelvis, ID); set('Spine', w.spine, w.pelvis); set('Chest', w.chest, w.spine); id('Neck'); set('Head', w.head, w.chest); id('LeftShoulder'); id('RightShoulder');
    set('LeftUpperArm', w.ul, w.chest); set('LeftForearm', w.fl, w.ul); id('LeftHand'); set('RightUpperArm', w.ur, w.chest); set('RightForearm', w.fr, w.ur); id('RightHand');
    set('LeftThigh', w.tl, w.pelvis); set('LeftShin', w.sl, w.tl); set('LeftFoot', w.ol, w.sl); id('LeftToeBase'); set('RightThigh', w.tr, w.pelvis); set('RightShin', w.sr, w.tr); set('RightFoot', w.or, w.sr); id('RightToeBase');
    // in the frame of a hard blow a joint can be past its end before the rest of him has followed: that is not shown, he is eased there from the picture before
    const bad = this.t < 0.02 ? 0 : Math.max(0, ...Object.values(this.joints.strain())), was = (this.was ??= list.slice(0, 21).map((b) => b.quaternion.clone())); for (let i = 0; i < 21; i++) { if (bad > 10) list[i].quaternion.slerpQuaternions(was[i], Q.copy(list[i].quaternion), 0.3); was[i].copy(list[i].quaternion); } hinges(bones);
    // hands, fingers, wrists and ankles as they are in the pose he has settled into
    this.rested = clamp((this.rested || 0) + (this.settling && this.want && this.joints.off(this.want, this.size) < 0.1 ? 0.03 : -0.05), 0, 1); if (this.rested > 0) { const s = this.rested, q = this.want.q; for (const n of ['Neck', 'LeftShoulder', 'RightShoulder', 'LeftHand', 'RightHand', 'LeftToeBase', 'RightToeBase']) { const i = list.findIndex((b) => b.name === n); if (i >= 0) bones[n].quaternion.slerp(q[i], s * 0.9); } }
    const fr = (this.fr ??= newFrame()); fr.f.fill(0.35); if (this.rested > 0 && this.want.f) for (let i = 0; i < fr.f.length; i++) fr.f[i] += (this.want.f[i] - 0.35) * this.rested; this.human.frame = fr;
    group.updateMatrixWorld(true); this.under = depths(this.human, this.p, this.under ?? new Float32Array(N)); if (this.floor && this.touch !== undefined) settle(this.human, this.dt || 0.016, (this.lifted ??= {}));
  }
  /** Is he on his back? And which way does he lie: the heading of a man who would lie down like that. */
  lies() { const W = this.W; const f = b.set(0, 0, 1).applyQuaternion(this.wq.chest).y, back = f > 0; a.copy(W[CHEST]).sub(W[HIPS]); return { back, heading: Math.atan2(a.x, a.z) + (back ? Math.PI : 0) }; }
  /** Is there room to stand up: no car over him? */
  /** Is there room to get up? `m`: how far he must be from every car (m). What is in his way he pushes himself off (shuffle). */
  free(m = 0.1) { const P = this.p; for (const car of this.g.cars || []) { if (car.gone || Math.abs(car.x - P[0]) > 9 || Math.abs(car.z - P[2]) > 9) continue; const s = Math.sin(car.heading), c = Math.cos(car.heading); for (const i of [HIPS, CHEST, HEAD]) { const dx = P[i * 3] - car.x, dz = P[i * 3 + 2] - car.z; const f = dx * s + dz * c, l = dx * c - dz * s, ef = car.spec.len / 2 - Math.abs(f), el = car.spec.wid / 2 - Math.abs(l); if (ef > -m && el > -m) { this.off = ef < el ? [s * Math.sign(f), c * Math.sign(f)] : [c * Math.sign(l || 1), -s * Math.sign(l || 1)]; return false; } } } return true; }
  getUp() {
    const { list, group } = this.human, { back, heading } = this.lies(); this.end = { p: group.position.clone(), q: list.slice(0, 21).map((k) => k.quaternion.clone()), h: list[0].position.clone() };
    const r = { x: this.px, z: this.pz, heading, back, size: this.size, h: list[0].position.clone() }; this.rise = this.make(r); if (!this.rise.plan) { this.rise.gone = true; this.upright(); this.rise = this.make({ ...r, keys: true }); } this.riseT = 0; this.heading = heading;
  }
  /** The hips as the falls of deaths.js expect them: straight in the figure, which is turned as a whole. */
  upright() { if (this.rise?.plan) return; const h = this.human.list[0]; h.quaternion.identity(); h.position.set(0, 0.96, 0); }
  rising(dt) {
    const { list, group } = this.human; this.riseT += dt; this.upright(); this.rise.update(dt); this.px = this.rise.px; this.pz = this.rise.pz; this.bx = this.rise.bx; this.bz = this.rise.bz; if (this.rise.plan) return; const k = clamp(this.riseT / 0.5, 0, 1); if (k >= 1) return; const s = k * k * (3 - 2 * k), E = this.end;   // (from the heap he lay in to where the getting up begins)
    group.updateMatrixWorld(true); list[0].getWorldPosition(a); Q.copy(group.quaternion).multiply(list[0].quaternion); b.copy(E.h).multiplyScalar(this.size).add(E.p); a.lerpVectors(b, a, s); Q2.copy(E.q[0]).slerp(Q, s); // his hips in the world, of the one and of the other
    list[0].quaternion.copy(group.quaternion).invert().multiply(Q2); c.copy(list[0].position).multiplyScalar(group.scale.y).applyQuaternion(group.quaternion); group.position.copy(a).sub(c); for (let i = 1; i < 21; i++) list[i].quaternion.slerpQuaternions(E.q[i], Q.copy(list[i].quaternion), s);
  }
  /** Hit again where he lies. */
  struck(info, dead, power = 0.6) {
    if (this.gone) return; if (this.rise && !dead) return this.rise.struck(info, dead, power); if (this.rise) { this.fall(); }
    const dx = info?.dx ?? 0, dz = info?.dz ?? 0; this.asleep = false; this.calm = 0; for (let i = 0; i < N; i++) { const k = (i < 5 ? 1 : 0.4) * power * 1.6 * this.h; this.q[i * 3] -= dx * k; this.q[i * 3 + 1] -= k * 0.5; this.q[i * 3 + 2] -= dz * k; } this.g.sound.thud?.(0.4 + power * 0.5); if (dead) this.relapse(); else this.lie = Math.max(this.lie, 1.2 + power);
  }
  /** Back from the getting up to a body that falls. */
  fall() { this.rise.gone = true; this.rise = null; const { list, group, bones } = this.human; group.updateMatrixWorld(true); for (let i = 0; i < N; i++) { if (i === HEAD) { bones.Head.getWorldPosition(a); a.add(b.set(0, 0.1 * this.size, 0.015).applyQuaternion(bones.Head.getWorldQuaternion(Q))); } else bones[JOINT[i]].getWorldPosition(a); for (const [n, v] of [a.x, a.y, a.z].entries()) this.p[i * 3 + n] = this.q[i * 3 + n] = v; } this.q0 = list.slice(0, 21).map((k) => k.quaternion.clone()); this.from.hq = list[0].getWorldQuaternion(new Qt()); this.t = 0; this.asleep = false; this.calm = 0; }
  relapse() { if (this.rise) this.fall(); this.lethal = true; this.lie = Infinity; this.asleep = false; this.calm = 0; this.pooled = false; this.bleedSoon = this.t + 0.4; }
  quit() { this.release(); }
  release() {
    if (this.gone) return; this.gone = true; if (this.rise) return this.rise.release(); const { list, group } = this.human; list.slice(0, 21).forEach((k) => k.quaternion.identity()); list[0].position.set(0, 0.96, 0); group.quaternion.identity(); group.rotation.set(0, this.heading, 0); group.position.set(this.px, surface.y(this.px, this.pz), this.pz); this.human.motion?.reset?.();
  }
}
const Y1 = new V3(), X1 = new V3(1, 0, 0), ID = new Qt();
// limb, from, to, the joint after it, which way it bends (+1: like a knee), what its turn is measured from
const LIMBS = [['ul', SL, EL, HL, -1, 'chest'], ['fl', EL, HL, SL, -1, 'ul'], ['ur', SR, ER, HR, -1, 'chest'], ['fr', ER, HR, SR, -1, 'ur'], ['tl', TL, KL, AL, 1, 'pelvis'], ['sl', KL, AL, TL, 1, 'tl'], ['tr', TR, KR, AR, 1, 'pelvis'], ['sr', KR, AR, TR, 1, 'tr'], ['ol', AL, OL, null, 0, 'sl'], ['or', AR, OR, null, 0, 'sr']];
/** The axis a limb's joint turns about: of the bend itself if there is one, otherwise the one the part above gives. */
function axis(out, p, q, r, base, way) { out.copy(base); if (!way || !r) return out; const u = a.copy(q).sub(p).normalize(), v = b.copy(r).sub(q).normalize(); c.crossVectors(u, v); const l = c.length(); if (l < 0.12) return out; c.multiplyScalar(way / l); return out.lerp(c, clamp((l - 0.12) * 3, 0, 1) * 0.85).normalize(); }
/** A turn whose y runs from p to q and whose x is as near as can be to `x`. */
function limb(out, p, q, x) { b.copy(q).sub(p).normalize(); a.copy(x).addScaledVector(b, -x.dot(b)); if (a.lengthSq() < 1e-4) a.set(b.y, -b.x, 0.01).addScaledVector(b, -(b.y * b.y - b.x * b.x) * 0); a.normalize(); a.addScaledVector(b, -a.dot(b)).normalize(); c.crossVectors(a, b); return out.setFromRotationMatrix(M.makeBasis(a, b, c)); }
