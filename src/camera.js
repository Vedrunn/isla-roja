// Chase camera. Never clips: a ray from the pivot to the desired spot pulls the camera in front of any wall.
import * as THREE from 'three';
import { raycast, circleContacts } from './world.js';
import { angleWrap, damp } from './util.js';

const tmp = [];
export class CameraRig {
  constructor(camera) { this.cam = camera; this.yaw = 0; this.cur = 6; this.far = false; this.shake = 0; this.look = new THREE.Vector3(); }
  snap(t) { this.yaw = t.heading; this.cur = t.inCar ? 7 : 4.5; }
  update(dt, t, grid) {
    const inCar = t.inCar, sp = Math.abs(t.vF || 0);
    const big = Math.max(0, (t.len || 5) - 5);
    const want = inCar ? (this.far ? 11 : 7.2) + sp * 0.05 + big * 0.9 : this.far ? 6.5 : 4.6;
    const height = inCar ? (this.far ? 4 : 2.8) + sp * 0.015 + big * 0.3 : 2.2;
    this.yaw += angleWrap(t.heading - this.yaw) * (1 - Math.exp(-(inCar ? 4.5 : 6) * dt));
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const px = t.x, py = inCar ? 1.5 : 1.6, pz = t.z;
    const dx = -fx * want, dy = height - py, dz = -fz * want, len = Math.hypot(dx, dy, dz);
    const hit = raycast(grid, px, py, pz, px + dx, py + dy, pz + dz);
    const allowed = Math.max(0.6, len * hit - 0.4);
    this.cur = allowed < this.cur ? allowed : Math.min(allowed, damp(this.cur, len, 3, dt));
    const k = this.cur / len;
    let cx = px + dx * k, cy = Math.max(0.6, py + dy * k), cz = pz + dz * k;
    for (const c of circleContacts(grid, cx, cz, 0.35, tmp)) { cx += c.nx * c.pen; cz += c.nz * c.pen; }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const s = this.shake * this.shake * 0.4;
    this.cam.position.set(cx + (Math.random() - 0.5) * s, cy + (Math.random() - 0.5) * s, cz + (Math.random() - 0.5) * s);
    this.look.set(px + fx * (inCar ? 4 : 1.5), inCar ? 1.2 : 1.4, pz + fz * (inCar ? 4 : 1.5));
    this.cam.lookAt(this.look);
    const fov = inCar ? 60 + Math.min(sp, 40) * 0.35 : 58;
    if (Math.abs(this.cam.fov - fov) > 0.05) { this.cam.fov = damp(this.cam.fov, fov, 3, dt); this.cam.updateProjectionMatrix(); }
  }
}
