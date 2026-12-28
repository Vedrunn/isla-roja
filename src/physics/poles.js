// Posts that have been broken off: street lamps (lamps.js) and road signs (roadsigns.js). A post that has given way is a rigid body with the weight where the iron is, and it meets the road, the walls and the
// cars along the whole of its length: a slow car pushes it over in front of itself and drives over it, a fast one knocks its foot away and has it come down on its bonnet and its roof, and it slides off
// or is carried along. Nothing about the fall is laid down beforehand.
// Position-based (Müller and others, "Detailed Rigid Body Simulation with Extended Position Based Dynamics", 2020): move, push every spot out of what it has got into, take the speeds from where it ended up.
import * as THREE from 'three';
import { surface } from '../fx.js';
import { pushOut, UNDER, FLOOR } from './hull.js';

/** What the posts can run into. main.js keeps it. */
export const around = { cars: [], grid: null };
const V3 = THREE.Vector3, G = 9.81, P0 = new V3(), Q0 = new THREE.Quaternion(), QI = new THREE.Quaternion(), R = new V3(), N = new V3(), T = new V3(), U = new V3(), W = new V3(), D = new V3(), DQ = new THREE.Quaternion(), HIT = {}, near = [], cars = [], touched = [];
const STEP = 1 / 240, MOST = 14;

export class Pole {
  /** `L`: the post (postphysics.js). `o`: { kg, com (m from the foot to the middle of its weight), len, points: [[x, y, z, radius]] in the post's own frame (y up from the foot), firm: how long the stump holds the foot (0: it is off) }. */
  constructor(L, q, o) {
    this.L = L; this.o = o; this.q = q.clone(); this.p = new V3(0, o.com, 0).applyQuaternion(q).add(P0.set(L.x, L.y, L.z)); this.v = new V3(); this.w = new V3(); this.im = 1 / o.kg;
    const i = (o.kg * o.len * o.len) / 12; this.ii = new V3(1 / i, 1 / (o.kg * 0.03), 1 / i); this.foot = o.firm ? new V3(L.x, L.y, L.z) : null;
    this.pts = o.points.map(([x, y, z, r]) => ({ l: new V3(x, y - o.com, z), r, rc: Math.min(r, 0.1), g: 0, was: new V3() }));   // (rc: against a car, whose tin gives a little round a lantern)
    this.still = 0; this.asleep = false; this.t = 0; this.landed = 0; this.owe = 0;
  }
  /** Set going by a blow that is not a car's: over towards (ux, uz), at `w` radians a second about its foot. */
  tip(ux, uz, w) { this.w.set(uz * w, 0, -ux * w); this.v.set(ux * w * this.o.com, 0, uz * w * this.o.com); }
  /** I⁻¹ t, in the world's frame. */
  spin(t, out) { QI.copy(this.q).invert(); return out.copy(t).applyQuaternion(QI).multiply(this.ii).applyQuaternion(this.q); }
  /** What it weighs at r along n, turned upside down. */
  light(r, n) { T.copy(r).cross(n); this.spin(T, U); return this.im + T.dot(U); }
  /** Moves the spot at r along n by d (all but: the rest of it comes too). Returns the push that took. */
  shift(r, n, d) { const j = d / this.light(r, n); this.p.addScaledVector(n, j * this.im); T.copy(r).cross(n).multiplyScalar(j); this.spin(T, U); DQ.set(U.x / 2, U.y / 2, U.z / 2, 0).multiply(this.q); this.q.set(this.q.x + DQ.x, this.q.y + DQ.y, this.q.z + DQ.z, this.q.w + DQ.w).normalize(); return j; }
  kick(r, n, dv) { const j = dv / this.light(r, n); this.v.addScaledVector(n, j * this.im); T.copy(r).cross(n).multiplyScalar(j); this.w.add(this.spin(T, U)); }
  /** Pushed out along N by `deep` at spot s, whose surface moves at (vx, vz), with friction mu. */
  touch(s, r, deep, vx, vz, mu, h, car) {
    const at = W.copy(this.v0).addScaledVector(D.copy(this.w0).cross(r), 1), vn = (at.x - vx) * N.x + at.y * N.y + (at.z - vz) * N.z, j = this.shift(r, N, Math.min(deep, 0.2));
    R.copy(s.l).applyQuaternion(this.q); D.copy(R).add(this.p).sub(s.was); D.x -= vx * h; D.z -= vz * h; D.addScaledVector(N, -D.dot(N)); const l = D.length(); if (l > 1e-6) { D.multiplyScalar(-1 / l); this.shift(R, W.copy(D), Math.min(l, mu * j * this.light(R, D))); }
    const c = (touched[this.n] ??= { n: new V3(), r: new V3() }); this.n++; c.n.copy(N); c.r.copy(R); c.vn = vn; c.vx = vx; c.vz = vz; if (!car && -vn > this.hard) this.hard = -vn;
    if (car && j > 0) { const m = car.spec.mass * h; car.vx -= (N.x * j) / m; car.vz -= (N.z * j) / m; }   // (and the car feels what it is pushing)
  }
  /** One frame. True while it is moving. */
  update(dt) {
    if (this.asleep) return false; this.t += dt; dt = Math.min(dt, 0.1) + this.owe; const n = Math.min(MOST, Math.floor(dt / STEP + 1e-6)); if (n < 1) { this.owe = dt; return true; } this.owe = 0; const h = dt / n, { p, q, v, w, pts } = this; this.hard = 0;
    cars.length = 0; for (const c of around.cars) if (!c.gone && (c.x - p.x) ** 2 + (c.z - p.z) ** 2 < (c.reach + this.o.len + c.speed * dt) ** 2) cars.push(c);
    near.length = 0; around.grid?.query(p.x - this.o.len, p.z - this.o.len, p.x + this.o.len, p.z + this.o.len, near); this.v0 ??= new V3(); this.w0 ??= new V3();
    for (const s of pts) { R.copy(s.l).applyQuaternion(q); s.g = surface.y(p.x + R.x, p.z + R.z); }
    for (let k = 0; k < n; k++) {
      const back = dt - (k + 1) * h; P0.copy(p); Q0.copy(q); v.y -= G * h; v.multiplyScalar(1 - 0.05 * h); w.multiplyScalar(1 - 0.35 * h); this.v0.copy(v); this.w0.copy(w); this.n = 0;
      for (const s of pts) s.was.copy(s.l).applyQuaternion(q).add(p);
      p.addScaledVector(v, h); DQ.set((w.x * h) / 2, (w.y * h) / 2, (w.z * h) / 2, 0).multiply(q); q.set(q.x + DQ.x, q.y + DQ.y, q.z + DQ.z, q.w + DQ.w).normalize();
      if (this.foot) { // still held by its bolts and what is left of the stump, until it has been bent right over or torn off
        R.set(0, -this.o.com, 0).applyQuaternion(q); N.copy(this.foot).sub(p).sub(R); const l = N.length(); if (l > 0.05 || this.t > this.o.firm) this.foot = null; else if (l > 1e-6) { N.multiplyScalar(1 / l); this.shift(R, N, l); }
      }
      const under = 1 - 2 * (q.x * q.x + q.z * q.z) < 0.22 ? FLOOR : UNDER;   // (lying in the road it is driven over, not pushed along for ever)
      for (let it = 0; it < 2; it++) for (const s of pts) {
        R.copy(s.l).applyQuaternion(q); for (const c of cars) if (pushOut(c, back, p.x + R.x, p.y + R.y, p.z + R.z, s.rc, s.rc * 2 < UNDER, HIT, under)) { N.set(HIT.nx, HIT.ny, HIT.nz); this.touch(s, R, HIT.deep, HIT.vx, HIT.vz, 0.25, h, c); R.copy(s.l).applyQuaternion(q); }
        for (const b of near) { if (b.felled > 0 || b.air || b.sign !== undefined || b.lamp !== undefined || b.h < p.y + R.y) continue; const dx = p.x + R.x - b.cx, dz = p.z + R.z - b.cz, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c, ex = b.hx + s.r - Math.abs(lx), ez = b.hz + s.r - Math.abs(lz); if (ex <= 0 || ez <= 0) continue; const up = b.h + s.r - p.y - R.y, sx = Math.sign(lx) || 1, sz = Math.sign(lz) || 1; if (up < ex && up < ez) N.set(0, 1, 0); else if (ex < ez) N.set(sx * b.c, 0, -sx * b.s); else N.set(sz * b.s, 0, sz * b.c); this.touch(s, R, Math.min(up, ex, ez), 0, 0, 0.4, h, null); R.copy(s.l).applyQuaternion(q); }
        const deep = s.g + s.r - p.y - R.y; if (deep > 0) { N.set(0, 1, 0); this.touch(s, R, deep, 0, 0, 0.45, h, null); }
      }
      v.copy(p).sub(P0).multiplyScalar(1 / h); DQ.copy(q).multiply(QI.copy(Q0).invert()); const g = (DQ.w < 0 ? -2 : 2) / h; w.set(DQ.x * g, DQ.y * g, DQ.z * g);
      for (let i = 0; i < this.n; i++) { // being pushed out of something is not a throw: it leaves it no faster than it bounces
        const c = touched[i]; W.copy(w).cross(c.r).add(v); const vn = (W.x - c.vx) * c.n.x + W.y * c.n.y + (W.z - c.vz) * c.n.z, want = c.vn < -0.8 ? -0.16 * c.vn : Math.max(0, c.vn); if (vn > want) this.kick(c.r, c.n, want - vn);
      }
      const l = w.length(); if (l > 25) w.multiplyScalar(25 / l);
    }
    if (!Number.isFinite(p.x + p.y + p.z + q.x + q.w)) { p.copy(P0); q.copy(Q0); v.set(0, 0, 0); w.set(0, 0, 0); }
    if (this.n && v.lengthSq() < 0.02 && w.lengthSq() < 0.02) { if ((this.still += dt) > 0.4) this.asleep = true; } else this.still = 0;
    return !this.asleep;
  }
  /** Lying still: has a car got into it? */
  disturbed() {
    for (const c of around.cars) { if (c.gone || c.speed < 0.3 || (c.x - this.p.x) ** 2 + (c.z - this.p.z) ** 2 > (c.reach + this.o.len) ** 2) continue; for (const s of this.pts) { R.copy(s.l).applyQuaternion(this.q).add(this.p); if (pushOut(c, 0, R.x, R.y, R.z, s.rc, s.rc * 2 < UNDER, HIT, FLOOR) && HIT.deep > 0.004) { this.asleep = false; this.still = 0; return true; } } }
    return false;
  }
}
