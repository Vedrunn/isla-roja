// On-foot Calvin: camera-relative WASD (the mouse aims the camera), collides with buildings and cars.
import * as THREE from 'three';
import { circleContacts } from './world.js';
import { ground } from './ground.js';
import { angleWrap, damp, clamp } from './util.js';
import { createHuman } from './humans.js';

const tmp = [];
/**
 * Keep a walker (a circle of radius `r` at p.x, p.z) out of a car: the car's whole body, an oriented rectangle rounded at the corners, so there is no
 * gap between a car's collision circles to walk through (the old circles left holes in the middle of the longer cars and the bikes).
 */
export function pushOutOfCar(p, car, r) {
  const s = car.spec, sn = Math.sin(car.heading), cs = Math.cos(car.heading);
  const dx = p.x - car.x, dz = p.z - car.z, fwd = dx * sn + dz * cs, lat = dx * cs - dz * sn; // along the car, and out to its left
  const hl = s.len / 2 - 0.03, hw = s.wid / 2 - 0.03 + (s.bike ? 0.14 : 0); // (a bike's saddlebags, pipes and boards stand out past its width)
  const ex = lat - clamp(lat, -hw, hw), ez = fwd - clamp(fwd, -hl, hl), d = Math.hypot(ex, ez);
  let pl = 0, pf = 0;
  if (d > 1e-4) { if (d >= r) return; const k = (r - d) / d; pl = ex * k; pf = ez * k; }
  else { // the centre is inside the body (a car dropped on him, a spawn): out through the nearest side
    const dl = hw - Math.abs(lat), df = hl - Math.abs(fwd);
    if (dl < df) pl = (lat < 0 ? -1 : 1) * (dl + r); else pf = (fwd < 0 ? -1 : 1) * (df + r);
  }
  p.x += pl * cs + pf * sn; p.z += pf * cs - pl * sn;
}
export class Player {
  constructor(scene) {
    this.x = 0; this.z = 0; this.heading = 0; this.speed = 0; this.inCar = null; this.phase = 0;
    this.human = createHuman('calvin', 0); // animated every frame by combat.js, which knows what the hands hold
    const g = (this.mesh = this.human.group);
    this.y = 0; this.vy = 0; this.crouching = false; this.crouch = 0; this.aiming = false; this.moveSign = 1; this.faceLock = 0;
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
    const lock = this.faceLock > 0;                  // in the middle of a blow he keeps his eyes on the man and hardly moves (combat.js)
    if (lock) this.faceLock -= dt;
    else if (moving || this.aiming) this.heading += angleWrap(face - this.heading) * (1 - Math.exp(-(this.aiming ? 25 : 12) * dt));
    this.speed = !moving ? 0 : (this.crouching ? 1.4 : this.aiming ? 2.4 : run ? 5.6 : 2.5) * (lock ? 0.3 : 1);
    const ox = this.x, oz = this.z;
    this.x += Math.sin(dir) * this.speed * dt;
    this.z += Math.cos(dir) * this.speed * dt;
    if (ground.blocked(this.x, this.z)) { this.x = ox; this.z = oz; } // no swimming
    this.moveSign = Math.cos(dir - this.heading) < -0.3 ? -1 : 1; // walking backwards while aiming
    for (const c of circleContacts(grid, this.x, this.z, 0.35, tmp)) { this.x += c.nx * c.pen; this.z += c.nz * c.pen; }
    for (const car of cars) {
      if (Math.abs(car.x - this.x) > car.spec.len || Math.abs(car.z - this.z) > car.spec.len) continue;
      pushOutOfCar(this, car, 0.35);
    }
    this.crouch = damp(this.crouch, this.crouching ? 1 : 0, 14, dt);
    this.sync();
  }
  sync() {
    if (this.inCar) { this.y = 0; this.vy = 0; this.crouching = false; this.crouch = 0; this.aiming = false; }
    this.mesh.position.set(this.x, ground.y(this.x, this.z) + this.y, this.z); this.mesh.rotation.y = this.heading; this.mesh.visible = !this.inCar;
  }
}
