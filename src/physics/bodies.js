// Loose things that fall, tumble and come to rest: a bonnet torn off, a wheel rolling away, a broken crate, a bin that has been hit (part of the Environmental Destruction Manager and of the
// Vehicle Component Detachment System). Small rigid bodies in 3D: a box (its 8 corners) or a wheel (a disc), gravity, contacts with friction against the ground, standing blocks and cars.
// Semi-implicit Euler with impulses at the contact points; asleep when still. There is a limit to how many there are (settings), the oldest and furthest go first, and all of them go in time.
import * as THREE from 'three';
import { ground } from '../ground.js';
import { surface } from '../fx.js';
import { pushOut, UNDER } from './hull.js';

const G = 9.81, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const A = new THREE.Vector3(), B = new THREE.Vector3(), R = new THREE.Vector3(), N = new THREE.Vector3(), V = new THREE.Vector3(), T = new THREE.Vector3(), Q = new THREE.Quaternion(), F = new THREE.Vector3(), HIT = {}, near = [];

export class Body {
  /** `o`: { mesh, x, y, z, q, vx, vy, vz, wx, wy, wz, mass, hx, hy, hz (half its size, about its middle), wheel (its radius; hx is then half its width, the axle along x), bounce, grip, life, hard } */
  constructor(o) {
    this.mesh = o.mesh; this.p = new THREE.Vector3(o.x, o.y, o.z); this.q = o.q ? o.q.clone() : new THREE.Quaternion(); this.v = new THREE.Vector3(o.vx || 0, o.vy || 0, o.vz || 0); this.w = new THREE.Vector3(o.wx || 0, o.wy || 0, o.wz || 0);
    const { mass, hx, hy, hz } = o; this.mass = mass; this.im = 1 / mass; this.h = [Math.max(0.015, hx), Math.max(0.015, hy), Math.max(0.015, hz)]; this.wheel = o.wheel || 0; this.r = this.wheel ? Math.hypot(this.wheel, hx) : Math.hypot(...this.h);
    const [a, b, c] = this.h.map((h) => Math.max(h, 0.05)); this.ii = this.wheel ? [2 / (mass * this.wheel ** 2), 1 / (mass * (this.wheel ** 2 * 0.25 + a * a / 3)), 1 / (mass * (this.wheel ** 2 * 0.25 + a * a / 3))] : [3 / (mass * (b * b + c * c)), 3 / (mass * (a * a + c * c)), 3 / (mass * (a * a + b * b))];
    this.bounce = o.bounce ?? 0.22; this.grip = o.grip ?? 0.55; this.life = o.life ?? 60; this.age = 0; this.asleep = false; this.still = 0; this.onHit = o.onHit || null; this.onGone = o.onGone || null; this.hard = 0; this.from = o.from || null; this.keep = !!o.keep; this.kind = o.kind || 'part'; this.drag = o.drag ?? 0.02; this.scrape = 0;
  }
  /** Angular velocity after an impulse j·n at r. */
  kick(r, n, j) {
    this.v.addScaledVector(n, j * this.im); T.copy(r).cross(n).multiplyScalar(j); Q.copy(this.q).invert(); T.applyQuaternion(Q); T.set(T.x * this.ii[0], T.y * this.ii[1], T.z * this.ii[2]).applyQuaternion(this.q); this.w.add(T);
  }
  /** 1 / (the mass felt at r along n) */
  felt(r, n) { T.copy(r).cross(n); Q.copy(this.q).invert(); T.applyQuaternion(Q); return this.im + T.x * T.x * this.ii[0] + T.y * T.y * this.ii[1] + T.z * T.z * this.ii[2]; }
  /** The speed of its spot r, into V. */
  at(r) { return V.copy(this.w).cross(r).add(this.v); }
  wake() { this.asleep = false; this.still = 0; }
}

export class Bodies {
  constructor(scene, max = 60) { this.scene = scene; this.list = []; this.max = max; this.grid = null; this.onKnock = null; this.t = 0; }
  add(o) {
    const b = new Body(o); if (b.mesh && b.mesh.parent !== this.scene) this.scene.add(b.mesh); this.list.push(b); this.place(b);
    if (this.list.length > this.max) { let k = -1, worst = -1; this.list.forEach((x, i) => { if (x === b || x.keep) return; const s = x.age + (x.asleep ? 30 : 0); if (s > worst) { worst = s; k = i; } }); if (k >= 0) this.drop(k); }
    return b;
  }
  drop(i) { const b = this.list[i]; this.list.splice(i, 1); b.gone = true; b.mesh?.removeFromParent(); b.onGone?.(b); }
  remove(b) { const i = this.list.indexOf(b); if (i >= 0) this.drop(i); }
  clear() { while (this.list.length) this.drop(this.list.length - 1); }
  place(b) { if (!b.mesh) return; b.mesh.position.copy(b.p); b.mesh.quaternion.copy(b.q); }
  /** `cars`: those that may run into them. `eye`: { x, z }: what is far from it and has settled goes sooner. */
  update(dt, cars = [], eye = null) {
    if (!this.list.length || !(dt > 0)) return; const n = Math.max(1, Math.min(6, Math.ceil(dt * 120))), h = Math.min(dt, 0.05) / n; this.t += dt;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i]; b.age += dt; const far = eye ? Math.hypot(b.p.x - eye.x, b.p.z - eye.z) : 0;
      if (!b.keep && (b.age > b.life * (far > 60 ? 0.4 : 1) || far > 160 || b.p.y < -60)) { const k = b.fade = (b.fade ?? 1) - dt * 1.5; if (k <= 0 || far > 60 || !b.mesh) { this.drop(i); continue; } b.mesh.scale.setScalar(Math.max(0.01, k)); }
      if (b.asleep) { for (const c of cars) if (c.vx * c.vx + c.vz * c.vz > 0.1 && Math.abs(c.x - b.p.x) < 4 && Math.abs(c.z - b.p.z) < 4 && this.inCar(b, c)) { b.wake(); break; } if (b.asleep) continue; }
      b.hard = 0; b.scrape = 0; for (let s = 0; s < n && !b.asleep; s++) this.step(b, h, cars);
      if (b.hard > 0.6) b.onHit?.(b, b.hard); this.place(b);
    }
  }
  inCar(b, c) { const r = c.reach + b.r; return (b.p.x - c.x) ** 2 + (b.p.z - c.z) ** 2 < r * r; }
  step(b, h, cars) {
    b.v.y -= G * h; const k = 1 - b.drag * b.v.length() * h; b.v.multiplyScalar(Math.max(0.5, k)); b.w.multiplyScalar(1 - 0.25 * h); const wl = b.w.length(); if (wl > 40) b.w.multiplyScalar(40 / wl);
    b.p.addScaledVector(b.v, h); Q.set(b.w.x * h * 0.5, b.w.y * h * 0.5, b.w.z * h * 0.5, 0).multiply(b.q); b.q.set(b.q.x + Q.x, b.q.y + Q.y, b.q.z + Q.z, b.q.w + Q.w).normalize();
    let touch = 0; const g = surface.y(b.p.x, b.p.z);
    if (b.p.y - b.r < g + 0.4) { // the ground, as flat as it is just there
      const gx = ground.gx(b.p.x, b.p.z), gz = ground.gz(b.p.x, b.p.z); N.set(-gx, 1, -gz).normalize(); let deep = 0;
      for (const r of this.points(b, N)) { const y = g + gx * r.x + gz * r.z, pen = y - (b.p.y + r.y); if (pen <= 0) continue; touch++; if (pen > deep) deep = pen; this.contact(b, r, N, b.bounce, b.grip, 0, 0, h); }
      if (deep > 0.004) b.p.y += (deep - 0.004) * 0.5;
    }
    if (this.grid) { this.grid.query(b.p.x - b.r, b.p.z - b.r, b.p.x + b.r, b.p.z + b.r, near); for (const w of near) if (!(w.felled > 0) && !w.air && b.p.y - g < (w.h || 3) + 0.2) this.wall(b, w, h); }
    for (const c of cars) if (this.inCar(b, c)) this.car(b, c, h, g);
    if (touch) { // what rolls is slowed by the road; what has all but stopped loses the tremble of its contacts
      const v2 = b.v.lengthSq(), w2 = b.w.lengthSq(); if (b.wheel && v2 > 1e-4) { const f = Math.max(0, 1 - (0.55 * h) / Math.sqrt(v2)); b.v.x *= f; b.v.z *= f; b.w.multiplyScalar(f); }
      if (touch > 1 && v2 < 0.2 && w2 < 2.5) { const f = 1 - 7 * h; b.v.x *= f; b.v.z *= f; b.w.multiplyScalar(f); }
    }
    if (touch && b.v.lengthSq() < 0.03 && b.w.lengthSq() < 0.25) { if ((b.still += h) > 0.4) { b.asleep = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); } } else b.still = Math.max(0, b.still - h);
  }
  /** The spots of it that can touch a plane with normal n: about its middle. */
  points(b, n) {
    const out = (b.pts ??= Array.from({ length: 8 }, () => new THREE.Vector3())), [hx, hy, hz] = b.h;
    if (b.wheel) { // the lowest spot of each of its two rims; lying down, four round the lower rim
      A.set(1, 0, 0).applyQuaternion(b.q); const d = A.dot(n), rims = (b.rims ??= [out.slice(0, 2), out.slice(0, 4)]); R.copy(A).multiplyScalar(d).sub(n); const l = R.length();
      if (l > 0.3) { R.multiplyScalar(b.wheel / l); out[0].copy(R).addScaledVector(A, hx); out[1].copy(R).addScaledVector(A, -hx); return rims[0]; }
      B.set(0, 1, 0).applyQuaternion(b.q); T.set(0, 0, 1).applyQuaternion(b.q); const k = d > 0 ? -hx : hx; for (let i = 0; i < 4; i++) out[i].copy(A).multiplyScalar(k).addScaledVector(i & 1 ? B : T, i & 2 ? b.wheel : -b.wheel); return rims[1];
    }
    for (let i = 0; i < 8; i++) out[i].set(i & 1 ? hx : -hx, i & 2 ? hy : -hy, i & 4 ? hz : -hz).applyQuaternion(b.q); return out;
  }
  /** An impulse at r along n, off something that moves at (vx, 0, vz) there. */
  contact(b, r, n, e, mu, vx, vz, h) {
    b.at(r); V.x -= vx; V.z -= vz; const vn = V.dot(n), feel = b.felt(r, n); let j = 0;
    if (vn < 0) { j = (-(1 + (vn < -0.6 ? e : 0)) * vn) / feel; b.kick(r, n, j); if (-vn > b.hard) b.hard = -vn; }
    b.at(r); V.x -= vx; V.z -= vz; B.copy(V).addScaledVector(n, -V.dot(n)); const vt = B.length(); if (vt < 1e-4) return j; B.multiplyScalar(1 / vt); const m = Math.min(vt / b.felt(r, B), mu * Math.max(j, b.mass * G * h * 0.25)); b.kick(r, B, -m); if (vt > b.scrape) b.scrape = vt; return j;
  }
  wall(b, w, h) {
    const dx = b.p.x - w.cx, dz = b.p.z - w.cz, lx = dx * w.c - dz * w.s, lz = dx * w.s + dz * w.c, ex = w.hx + Math.min(b.r, 0.3) - Math.abs(lx), ez = w.hz + Math.min(b.r, 0.3) - Math.abs(lz); if (ex <= 0 || ez <= 0) return;
    const sx = Math.sign(lx) || 1, sz = Math.sign(lz) || 1; if (ex < ez) N.set(sx * w.c, 0, -sx * w.s); else N.set(sz * w.s, 0, sz * w.c); const pen = Math.min(ex, ez); R.copy(N).multiplyScalar(-Math.min(b.r, 0.3)); this.contact(b, R, N, b.bounce, 0.4, 0, 0, h); b.p.addScaledVector(N, Math.min(pen, 0.06));
  }
  /** Half its height as it lies. */
  half(b) { const [hx, hy, hz] = b.h; A.set(1, 0, 0).applyQuaternion(b.q); if (b.wheel) return Math.abs(A.y) * hx + Math.sqrt(Math.max(0, 1 - A.y * A.y)) * b.wheel; B.set(0, 1, 0).applyQuaternion(b.q); T.set(0, 0, 1).applyQuaternion(b.q); return Math.abs(A.y) * hx + Math.abs(B.y) * hy + Math.abs(T.y) * hz; }
  /** A car runs into it, or it falls on a car. */
  car(b, c, h, g) {
    if (b.from === c && b.age < 0.35) return; const flat = this.half(b) * 2 < UNDER; let deep = 0, at = null;   // (the spot of it that is deepest in the car's metal is what the car meets; what lies low enough is driven over)
    const try_ = (r, i) => { if (pushOut(c, 0, b.p.x + r.x, b.p.y + r.y, b.p.z + r.z, 0.02, flat, HIT) && HIT.deep > deep) { deep = HIT.deep; at = i; F.copy(r); N.set(HIT.nx, HIT.ny, HIT.nz); vx = HIT.vx; vz = HIT.vz; } }; let vx = 0, vz = 0;
    this.spots(b).forEach(try_); if (at === null) return; const j = this.contact(b, F, N, 0.2, 0.4, vx, vz, h); b.p.addScaledVector(N, Math.min(deep, 0.25)); if (N.y < 0) b.p.y = Math.max(b.p.y, g + this.half(b));
    if (j > 0) { c.vx -= (N.x * j) / c.spec.mass; c.vz -= (N.z * j) / c.spec.mass; } if (c.speed > 0.3) b.wake();   // (what leans on a parked car may go to sleep there)
  }
  /** The spots of it a car can meet: its corners, its middle, and the middles of its six sides. */
  spots(b) {
    const out = (b.all ??= Array.from({ length: 15 }, () => new THREE.Vector3())), [hx, a, c] = b.h, hy = b.wheel ? b.wheel * 0.72 : a, hz = b.wheel ? b.wheel * 0.72 : c; for (let i = 0; i < 8; i++) out[i].set(i & 1 ? hx : -hx, i & 2 ? hy : -hy, i & 4 ? hz : -hz).applyQuaternion(b.q);
    out[8].set(0, 0, 0); const y = b.wheel || a, z = b.wheel || c; out[9].set(hx, 0, 0); out[10].set(-hx, 0, 0); out[11].set(0, y, 0); out[12].set(0, -y, 0); out[13].set(0, 0, z); out[14].set(0, 0, -z); for (let i = 9; i < 15; i++) out[i].applyQuaternion(b.q); return out;
  }
  stats() { return { bodies: this.list.length, awake: this.list.filter((b) => !b.asleep).length }; }
}
/** The game's one world of loose things. main.js sets it up; without it (some tests) nothing is thrown about. */
export const world = { bodies: null };
