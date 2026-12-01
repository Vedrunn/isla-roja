// On-foot Calvin: tank controls (keyboard-first), collides with buildings and cars.
import * as THREE from 'three';
import { circleContacts } from './world.js';
import { angleWrap } from './util.js';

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
    scene.add(g);
  }
  update(dt, input, grid, cars, rig) {
    const turn = (input.any('KeyA', 'ArrowLeft') ? 1 : 0) - (input.any('KeyD', 'ArrowRight') ? 1 : 0);
    const fwd = (input.any('KeyW', 'ArrowUp') ? 1 : 0) - (input.any('KeyS', 'ArrowDown') ? 0.6 : 0);
    this.heading += turn * 2.8 * dt;
    if (rig?.free) { // mouse look: keys turn the camera too, and walking heads where it looks
      rig.yaw += turn * 2.8 * dt;
      if (fwd) this.heading += angleWrap(rig.yaw - this.heading) * (1 - Math.exp(-12 * dt));
    }
    this.speed = fwd * (input.down('ShiftLeft') || input.down('ShiftRight') ? 5.6 : 2.5);
    this.x += Math.sin(this.heading) * this.speed * dt;
    this.z += Math.cos(this.heading) * this.speed * dt;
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
    this.legL.rotation.x = swing; this.legR.rotation.x = -swing;
    this.sync();
  }
  sync() { this.mesh.position.set(this.x, 0, this.z); this.mesh.rotation.y = this.heading; this.mesh.visible = !this.inCar; }
}
