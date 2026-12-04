// Chase camera. Never clips: a ray from the pivot to the desired spot pulls the camera in front of any wall.
import * as THREE from 'three';
import { raycast, circleContacts } from './world.js';
import { ground } from './ground.js';
import { angleWrap, damp, clamp } from './util.js';
import { store } from './prefs.js';

/** The vehicle camera's auto-centre: how long after the last mouse or stick move it swings back behind the car, and how fast. */
const CENTRE = { off: null, slow: { wait: 3, rate: 2.5 }, normal: { wait: 1.5, rate: 4.5 }, fast: { wait: 0.6, rate: 7 } };

const tmp = [], qs = [];
/**
 * The camera's way back from the pivot (px, pz) along the unit direction (ux, uz), for up to `max` metres: how far it may go before it would sit right at a trunk,
 * a lamp post or a pole. The wall ray (world.js raycast) ignores those small things, but a dark trunk half a metre from the lens fills most of the screen
 * (a black band with the player hidden behind it), so the camera stops short of them. A pole the pivot itself stands beside does not count.
 */
function smallClear(grid, px, pz, ux, uz, max, margin = 0.75) {
  let best = max;
  grid.query(Math.min(px, px + ux * max) - 1.5, Math.min(pz, pz + uz * max) - 1.5, Math.max(px, px + ux * max) + 1.5, Math.max(pz, pz + uz * max) + 1.5, qs);
  for (const b of qs) {
    if (!b.small || b.hx > 1.5 || b.hz > 1.5) continue;          // (the invisible walls at the edge of the world are small too, and huge)
    const rx = b.cx - px, rz = b.cz - pz, along = rx * ux + rz * uz, perp = Math.abs(rx * uz - rz * ux), R = Math.max(b.hx, b.hz) + margin;
    if (perp >= R || Math.hypot(rx, rz) < R) continue;
    best = Math.min(best, along - Math.sqrt(R * R - perp * perp)); // where the way back enters the circle round it
  }
  return best;
}
/** One step of a critically damped spring pulling the offset `x` (with velocity `v`) to nothing: it starts without a kick and does not overshoot. */
function settle(x, v, dt, w) {
  const e = Math.exp(-w * dt);
  for (const a of ['x', 'y', 'z']) { const t = v[a] + w * x[a]; x[a] = (x[a] + t * dt) * e; v[a] = (v[a] - w * t * dt) * e; }
}
export class CameraRig {
  constructor(camera) {
    this.cam = camera; this.yaw = 0; this.cur = 6; this.far = false; this.shake = 0; this.look = new THREE.Vector3(); this.pitch = 0; this.idle = 9; this.free = false;
    this.mode = -1; this.since = 9; this.ramp = 1; this.lastPos = new THREE.Vector3(); this.lastLook = new THREE.Vector3(); this.aim = new THREE.Vector3();
    this.dPos = new THREE.Vector3(); this.dLook = new THREE.Vector3(); this.vPos = new THREE.Vector3(); this.vLook = new THREE.Vector3();
  }
  snap(t) {
    this.yaw = t.heading; this.pitch = 0; this.idle = 9; this.cur = t.inCar ? 7 : 4.5; this.mode = -1; this.since = 9; this.ramp = 1;
    this.dPos.set(0, 0, 0); this.dLook.set(0, 0, 0); this.vPos.set(0, 0, 0); this.vLook.set(0, 0, 0);
  }
  /** Armed on foot: look over the right shoulder, straight down the line of fire. */
  aimView(dt, t, grid, lift) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), cp = Math.cos(this.pitch);
    const dir = new THREE.Vector3(fx * cp, -Math.sin(this.pitch), fz * cp);
    if (t.inCar) this.idle = 0; // don't swing back behind the car while shooting
    if (t.scope) { // through the rifle scope, from the shooter's eye
      const ex = t.x + fx * 0.45, ey = 1.68 + lift + (t.ground || 0), ez = t.z + fz * 0.45;
      this.cam.position.set(ex, ey, ez);
      this.look.set(ex + dir.x * 10, ey + dir.y * 10, ez + dir.z * 10);
      this.cam.lookAt(this.look);
      if (Math.abs(this.cam.fov - t.scope) > 0.01) { this.cam.fov = t.scope; this.cam.updateProjectionMatrix(); }
      return;
    }
    // in a vehicle the camera slides over his shoulder as he leans out (t.shoulder is the eased 0..1 of that move), so the gun stays in view
    const armed = !!t.aim, side = t.inCar ? 0.95 * (t.shoulder || 0) : !armed ? 0.5 : t.zoom ? 0.62 : 0.78, py = (t.inCar ? 2.6 : 1.86 + lift) + (t.ground || 0);
    const back = (t.inCar ? (t.zoom ? 5.4 : 7.4) * store.get('camDistCar') : (!armed ? (this.far ? 5.4 : 3.6) : t.zoom ? 2.1 : 3.1) * store.get('camDistFoot')) / 100; // unarmed on foot uses the same camera as armed, a little further back
    const open = raycast(grid, t.x, py, t.z, t.x - fz * side, py, t.z + fx * side);
    const k = open >= 1 ? 1 : Math.max(0, open - 0.25);
    const px = t.x - fz * side * k, pz = t.z + fx * side * k;
    const hit = raycast(grid, px, py, pz, px - dir.x * back, py - dir.y * back, pz - dir.z * back);
    const flat = Math.hypot(dir.x, dir.z) || 1;
    let d = Math.max(0.5, Math.min(back * hit - 0.3, smallClear(grid, px, pz, -dir.x / flat, -dir.z / flat, back * flat) / flat));
    // (it comes in at once when something is in the way, and goes back out gently when the way is clear again: no hopping as a pole slides across the view)
    this.dA = this.dA === undefined || d <= this.dA || dt <= 0 ? d : damp(this.dA, d, 7, dt); d = this.dA;
    let cx = px - dir.x * d, cz = pz - dir.z * d;
    const cy = Math.max(ground.y(cx, cz) + 0.35, py - dir.y * d);
    for (const c of circleContacts(grid, cx, cz, 0.3, tmp)) { cx += c.nx * c.pen; cz += c.nz * c.pen; }
    this.cur = d;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const s = this.shake * this.shake * 0.25 * store.get('camShake') / 100;
    this.cam.position.set(cx + (Math.random() - 0.5) * s, cy + (Math.random() - 0.5) * s, cz + (Math.random() - 0.5) * s);
    this.look.set(cx + dir.x * 10, cy + dir.y * 10, cz + dir.z * 10);
    this.cam.lookAt(this.look);
    const ff = store.get('fovFoot'), fc = store.get('fovCar'); // the field-of-view settings (aiming zooms in by the same proportion)
    const fov = t.inCar ? (t.zoom ? 46 : 62) * fc / 60 : t.zoom ? 40 * ff / 60 : ff;
    if (Math.abs(this.cam.fov - fov) > 0.05) { this.cam.fov = damp(this.cam.fov, fov, 10, dt); this.cam.updateProjectionMatrix(); }
  }
  /** Mouse look: turn the camera around the player by a mouse movement in pixels. */
  orbit(dx, dy) {
    if (!dx && !dy) return;
    this.idle = 0;
    this.yaw = angleWrap(this.yaw - clamp(dx, -200, 200) * 0.0025);
    this.pitch = clamp(this.pitch + clamp(dy, -200, 200) * 0.002, -1.05, 1); // far enough up to look at a helicopter
  }
  /**
   * Getting into a car or out of one changes the camera's rule (the shoulder camera on foot, the chase camera behind a car): the view does not cut from one to
   * the other, it eases across (what the camera was showing, minus what it is going to show, dies away on a critically damped spring: no kick at the start, no
   * overshoot, over about half a second).
   */
  update(dt, t, grid) {
    const mode = t.inCar ? 1 : 0, cam = this.cam, switched = this.mode >= 0 && this.mode !== mode;
    // (and the chase camera does not whip round behind the car at once: its swing starts gently and takes up speed over the next half second)
    this.since = switched ? 0 : Math.min(9, this.since + dt);
    const r = clamp(this.since / 0.7, 0, 1); this.ramp = r * r * (3 - 2 * r);
    this.solve(dt, t, grid);
    if (switched) {
      this.dPos.copy(this.lastPos).sub(cam.position); this.vPos.set(0, 0, 0);
      this.dLook.copy(this.lastLook).sub(this.look); this.vLook.set(0, 0, 0);
    }
    this.mode = mode;
    if (this.dPos.lengthSq() > 1e-6 || this.dLook.lengthSq() > 1e-6) {
      cam.position.add(this.dPos);
      cam.lookAt(this.aim.copy(this.look).add(this.dLook));
      this.lastLook.copy(this.aim);
      settle(this.dPos, this.vPos, dt, 7); settle(this.dLook, this.vLook, dt, 7);
    } else { this.dPos.set(0, 0, 0); this.dLook.set(0, 0, 0); this.lastLook.copy(this.look); }
    this.lastPos.copy(cam.position);
  }
  solve(dt, t, grid) {
    const inCar = t.inCar, sp = Math.abs(t.vF || 0);
    const big = Math.max(0, (t.len || 5) - 5);
    const want = (inCar ? ((this.far ? 11 : 7.2) + sp * 0.05) * store.get('camDistCar') / 100 + big * 0.9 : (this.far ? 6.5 : 4.6) * store.get('camDistFoot') / 100);
    const height = inCar ? (this.far ? 4 : 2.8) + sp * 0.015 + big * 0.3 : 2.2;
    this.idle += dt;
    // On foot only the mouse turns the camera. A car pulls it back, unless the captured mouse moved recently or the car is stopped.
    const ac = CENTRE[store.get('autoCenter')]; // the auto-centre setting (off: only while nothing can turn the camera)
    if (inCar && (!this.free || (ac && this.idle > ac.wait && sp > 1))) {
      this.yaw += angleWrap(t.heading - this.yaw) * (1 - Math.exp(-(ac?.rate ?? 4.5) * dt * this.ramp));
      this.pitch = damp(this.pitch, 0, 3, dt);
    }
    const lift = (t.lift || 0) * 0.7 - (t.crouch || 0) * 0.45;
    if (t.aim || !inCar) return this.aimView(dt, t, grid, lift); // on foot the shoulder camera serves with fists too: it tilts up cleanly
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const px = t.x, py = (inCar ? 1.5 : 1.6) + (t.ground || 0), pz = t.z;
    const rise = height + (t.ground || 0) - py; // (height is over the ground under the car: the island's streets lie well above the sea)
    const len = Math.hypot(want, rise);
    // looking down swings the camera up and back; looking up only turns the view (the camera stays at shoulder height, so it never sinks into the ground)
    const el = clamp(Math.atan2(rise, want) + (this.pitch > 0 ? this.pitch : this.pitch * 0.25), 0.03, 1.2), flat = Math.cos(el) * len;
    const dx = -fx * flat, dy = Math.sin(el) * len, dz = -fz * flat;
    const hit = raycast(grid, px, py, pz, px + dx, py + dy, pz + dz);
    const allowed = Math.max(0.6, Math.min(len * hit - 0.4, smallClear(grid, px, pz, dx / flat, dz / flat, flat) * len / flat));
    this.cur = allowed < this.cur ? allowed : Math.min(allowed, damp(this.cur, len, 3 * (0.3 + 0.7 * this.ramp), dt));
    const k = this.cur / len;
    let cx = px + dx * k, cy = Math.max(ground.y(px + dx * k, pz + dz * k) + 0.7, py + dy * k), cz = pz + dz * k;
    for (const c of circleContacts(grid, cx, cz, 0.35, tmp)) { cx += c.nx * c.pen; cz += c.nz * c.pen; }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const s = this.shake * this.shake * 0.4 * store.get('camShake') / 100;
    this.cam.position.set(cx + (Math.random() - 0.5) * s, cy + lift + (Math.random() - 0.5) * s, cz + (Math.random() - 0.5) * s);
    if (this.pitch < -0.02) { // looking up: aim the view along the pitched direction so the sky (and a helicopter) comes into frame
      const up = Math.min(1.3, -this.pitch * 1.25), cu = Math.cos(up);
      this.cam.lookAt(this.look.set(this.cam.position.x + fx * cu * 20, this.cam.position.y + Math.sin(up) * 20, this.cam.position.z + fz * cu * 20));
    } else {
      this.look.set(px + fx * (inCar ? 4 : 1.5), (inCar ? 1.2 : 1.4) + lift + (t.ground || 0), pz + fz * (inCar ? 4 : 1.5));
      this.cam.lookAt(this.look);
    }
    const fov = inCar ? store.get('fovCar') + Math.min(sp, 40) * 0.35 * store.get('speedFov') / 100 : store.get('fovFoot') - 2;
    if (Math.abs(this.cam.fov - fov) > 0.05) { this.cam.fov = damp(this.cam.fov, fov, 3, dt); this.cam.updateProjectionMatrix(); }
  }
}
