// Chase camera. Never clips: a ray from the pivot to the desired spot pulls the camera in front of any wall.
import * as THREE from 'three';
import { raycast, circleContacts } from './world.js';
import { ground } from './ground.js';
import { angleWrap, damp, clamp } from './util.js';

const tmp = [];
export class CameraRig {
  constructor(camera) { this.cam = camera; this.yaw = 0; this.cur = 6; this.far = false; this.shake = 0; this.look = new THREE.Vector3(); this.pitch = 0; this.idle = 9; this.free = false; }
  snap(t) { this.yaw = t.heading; this.pitch = 0; this.idle = 9; this.cur = t.inCar ? 7 : 4.5; }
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
    const back = t.inCar ? (t.zoom ? 5.4 : 7.4) : !armed ? (this.far ? 5.4 : 3.6) : t.zoom ? 2.1 : 3.1; // unarmed on foot uses the same camera as armed, a little further back
    const open = raycast(grid, t.x, py, t.z, t.x - fz * side, py, t.z + fx * side);
    const k = open >= 1 ? 1 : Math.max(0, open - 0.25);
    const px = t.x - fz * side * k, pz = t.z + fx * side * k;
    const hit = raycast(grid, px, py, pz, px - dir.x * back, py - dir.y * back, pz - dir.z * back);
    const d = Math.max(0.5, back * hit - 0.3);
    let cx = px - dir.x * d, cz = pz - dir.z * d;
    const cy = Math.max(ground.y(cx, cz) + 0.35, py - dir.y * d);
    for (const c of circleContacts(grid, cx, cz, 0.3, tmp)) { cx += c.nx * c.pen; cz += c.nz * c.pen; }
    this.cur = d;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const s = this.shake * this.shake * 0.25;
    this.cam.position.set(cx + (Math.random() - 0.5) * s, cy + (Math.random() - 0.5) * s, cz + (Math.random() - 0.5) * s);
    this.look.set(cx + dir.x * 10, cy + dir.y * 10, cz + dir.z * 10);
    this.cam.lookAt(this.look);
    const fov = t.inCar ? (t.zoom ? 46 : 62) : t.zoom ? 40 : 60;
    if (Math.abs(this.cam.fov - fov) > 0.05) { this.cam.fov = damp(this.cam.fov, fov, 10, dt); this.cam.updateProjectionMatrix(); }
  }
  /** Mouse look: turn the camera around the player by a mouse movement in pixels. */
  orbit(dx, dy) {
    if (!dx && !dy) return;
    this.idle = 0;
    this.yaw = angleWrap(this.yaw - clamp(dx, -200, 200) * 0.0025);
    this.pitch = clamp(this.pitch + clamp(dy, -200, 200) * 0.002, -1.05, 1); // far enough up to look at a helicopter
  }
  update(dt, t, grid) {
    const inCar = t.inCar, sp = Math.abs(t.vF || 0);
    const big = Math.max(0, (t.len || 5) - 5);
    const want = inCar ? (this.far ? 11 : 7.2) + sp * 0.05 + big * 0.9 : this.far ? 6.5 : 4.6;
    const height = inCar ? (this.far ? 4 : 2.8) + sp * 0.015 + big * 0.3 : 2.2;
    this.idle += dt;
    // On foot only the mouse turns the camera. A car pulls it back, unless the captured mouse moved recently or the car is stopped.
    if (inCar && (!this.free || (this.idle > 1.5 && sp > 1))) {
      this.yaw += angleWrap(t.heading - this.yaw) * (1 - Math.exp(-(inCar ? 4.5 : 6) * dt));
      this.pitch = damp(this.pitch, 0, 3, dt);
    }
    const lift = (t.lift || 0) * 0.7 - (t.crouch || 0) * 0.45;
    if (t.aim || !inCar) return this.aimView(dt, t, grid, lift); // on foot the shoulder camera serves with fists too: it tilts up cleanly
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const px = t.x, py = (inCar ? 1.5 : 1.6) + (t.ground || 0), pz = t.z;
    const len = Math.hypot(want, height - py);
    // looking down swings the camera up and back; looking up only turns the view (the camera stays at shoulder height, so it never sinks into the ground)
    const el = clamp(Math.atan2(height - py, want) + (this.pitch > 0 ? this.pitch : this.pitch * 0.25), 0.03, 1.2), flat = Math.cos(el) * len;
    const dx = -fx * flat, dy = Math.sin(el) * len, dz = -fz * flat;
    const hit = raycast(grid, px, py, pz, px + dx, py + dy, pz + dz);
    const allowed = Math.max(0.6, len * hit - 0.4);
    this.cur = allowed < this.cur ? allowed : Math.min(allowed, damp(this.cur, len, 3, dt));
    const k = this.cur / len;
    let cx = px + dx * k, cy = Math.max(ground.y(px + dx * k, pz + dz * k) + 0.7, py + dy * k), cz = pz + dz * k;
    for (const c of circleContacts(grid, cx, cz, 0.35, tmp)) { cx += c.nx * c.pen; cz += c.nz * c.pen; }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const s = this.shake * this.shake * 0.4;
    this.cam.position.set(cx + (Math.random() - 0.5) * s, cy + lift + (Math.random() - 0.5) * s, cz + (Math.random() - 0.5) * s);
    if (this.pitch < -0.02) { // looking up: aim the view along the pitched direction so the sky (and a helicopter) comes into frame
      const up = Math.min(1.3, -this.pitch * 1.25), cu = Math.cos(up);
      this.cam.lookAt(this.look.set(this.cam.position.x + fx * cu * 20, this.cam.position.y + Math.sin(up) * 20, this.cam.position.z + fz * cu * 20));
    } else {
      this.look.set(px + fx * (inCar ? 4 : 1.5), (inCar ? 1.2 : 1.4) + lift + (t.ground || 0), pz + fz * (inCar ? 4 : 1.5));
      this.cam.lookAt(this.look);
    }
    const fov = inCar ? 60 + Math.min(sp, 40) * 0.35 : 58;
    if (Math.abs(this.cam.fov - fov) > 0.05) { this.cam.fov = damp(this.cam.fov, fov, 3, dt); this.cam.updateProjectionMatrix(); }
  }
}
