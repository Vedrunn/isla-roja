// On-foot Calvin: camera-relative WASD (the mouse aims the camera), collides with buildings and cars.
import * as THREE from 'three';
import { circleContacts } from './world.js';
import { angleWrap, damp } from './util.js';

const tmp = [];
export class Player {
  constructor(scene) {
    this.x = 0; this.z = 0; this.heading = 0; this.speed = 0; this.inCar = null; this.phase = 0;
    const m = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
    const g = (this.mesh = new THREE.Group());
    const add = (w, h, d, x, y, z, mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); b.castShadow = true; g.add(b); return b; };
    this.legL = add(0.18, 0.85, 0.2, 0.12, 0.43, 0, m('#3a3a40'));
    this.legR = add(0.18, 0.85, 0.2, -0.12, 0.43, 0, m('#3a3a40'));
    for (const l of [this.legL, this.legR]) { l.geometry.translate(0, -0.42, 0); l.position.y = 0.85; }
    add(0.52, 0.7, 0.3, 0, 1.2, 0, m('#f4f0e4'));          // guayabera
    add(0.3, 0.3, 0.3, 0, 1.72, 0, m('#d8a47e'));          // head
    add(0.5, 0.05, 0.5, 0, 1.9, 0, m('#e6d7a8'));          // hat brim
    add(0.3, 0.16, 0.3, 0, 1.98, 0, m('#e6d7a8'));
    this.y = 0; this.vy = 0; this.crouching = false; this.crouch = 0; this.aiming = false;
    this.upper = g.children.filter((c) => c !== this.legL && c !== this.legR); // lowered when crouching
    for (const u of this.upper) u.userData.y = u.position.y;
    scene.add(g);
  }
  update(dt, input, grid, cars, rig) {
    const side = (input.any('KeyA', 'ArrowLeft') ? 1 : 0) - (input.any('KeyD', 'ArrowRight') ? 1 : 0);
    const fwd = (input.any('KeyW', 'ArrowUp') ? 1 : 0) - (input.any('KeyS', 'ArrowDown') ? 1 : 0);
    const moving = side !== 0 || fwd !== 0;
    const dir = rig.yaw + Math.atan2(side, fwd); // keys move relative to the camera; only the mouse turns it
    const run = input.down('ShiftLeft') || input.down('ShiftRight');
    if (input.pressed('ControlLeft') || input.pressed('ControlRight')) this.crouching = !this.crouching;
    if (run && moving) this.crouching = false;
    if (input.pressed('Space') && this.y === 0) { this.vy = 4.8; this.crouching = false; }
    if (this.y > 0 || this.vy > 0) { this.vy -= 13 * dt; this.y = Math.max(0, this.y + this.vy * dt); if (this.y === 0) this.vy = 0; }
    const face = this.aiming ? rig.yaw : dir; // an armed player faces where the camera looks
    if (moving || this.aiming) this.heading += angleWrap(face - this.heading) * (1 - Math.exp(-(this.aiming ? 25 : 12) * dt));
    this.speed = !moving ? 0 : this.crouching ? 1.4 : this.aiming ? 2.4 : run ? 5.6 : 2.5;
    this.x += Math.sin(dir) * this.speed * dt;
    this.z += Math.cos(dir) * this.speed * dt;
    for (const c of circleContacts(grid, this.x, this.z, 0.35, tmp)) { this.x += c.nx * c.pen; this.z += c.nz * c.pen; }
    for (const car of cars) {
      if (Math.abs(car.x - this.x) > car.spec.len || Math.abs(car.z - this.z) > car.spec.len) continue;
      for (const off of car.spec.offs) {
        const cx = car.x + Math.sin(car.heading) * off, cz = car.z + Math.cos(car.heading) * off;
        const dx = this.x - cx, dz = this.z - cz, d = Math.hypot(dx, dz), r = car.spec.r + 0.35;
        if (d < r && d > 1e-4) { this.x += (dx / d) * (r - d); this.z += (dz / d) * (r - d); }
      }
    }
    this.phase += Math.abs(this.speed) * dt * 3;
    const swing = Math.abs(this.speed) > 0.1 ? Math.sin(this.phase) * 0.6 : 0;
    const air = this.y > 0.05;
    this.legL.rotation.x = air ? -0.75 : swing; this.legR.rotation.x = air ? 0.35 : -swing;
    this.crouch = damp(this.crouch, this.crouching ? 1 : 0, 14, dt);
    this.pose();
    this.sync();
  }
  pose() {
    const drop = this.crouch * 0.36;
    for (const leg of [this.legL, this.legR]) { leg.position.y = 0.85 - drop; leg.scale.y = 1 - drop / 0.85; }
    for (const u of this.upper) u.position.y = u.userData.y - drop;
  }
  sync() {
    if (this.inCar) { this.y = 0; this.vy = 0; this.crouching = false; this.crouch = 0; this.aiming = false; this.pose(); }
    this.mesh.position.set(this.x, this.y, this.z); this.mesh.rotation.y = this.heading; this.mesh.visible = !this.inCar;
  }
}
