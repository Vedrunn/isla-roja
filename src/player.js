// On-foot Calvin: camera-relative WASD (the mouse aims the camera), collides with buildings and cars.
import * as THREE from 'three';
import { circleContacts } from './world.js';
import { SIGN_HITS } from './roadsigns.js';
import { topAt, STEP } from './traverse.js';
import { topOf } from './physics/carshapes.js';
import { PROP_HITS } from './physics/breakables.js';
import { ground } from './ground.js';
import { surface } from './fx.js';
import { angleWrap, damp, clamp } from './util.js';
import { createHuman } from './humans.js';
import { store } from './prefs.js';

const tmp = [], PUSH = [0, 0], UNDER = {};
/** The trucks and the jeep are bigger than their numbers say: [half the width, half the length] of the body as it is drawn (m). */
export const HULL = { truck: [1.2, 2.93], armytruck: [1.2, 2.93], jeep: [1.2, 2.93] };
/**
 * How far a circle of radius `r` at (x, z) has to move to be out of a car: the car's whole body, an oriented rectangle rounded at the corners, so there is
 * no gap between a car's collision circles to walk (or fall) through (the old circles left holes in the middle of the longer cars and the bikes).
 * Returns [dx, dz] in world coordinates (a shared array), or null when the circle is clear of the car.
 */
export function carPush(x, z, car, r) {
  const s = car.spec, sn = Math.sin(car.heading), cs = Math.cos(car.heading);
  const dx = x - car.x, dz = z - car.z, fwd = dx * sn + dz * cs, lat = dx * cs - dz * sn; // along the car, and out to its left
  const H = HULL[car.model], hl = H ? H[1] : s.len / 2 - 0.03, hw = H ? H[0] : s.wid / 2 - 0.03 + (s.bike ? 0.14 : 0); // (a bike's saddlebags, pipes and boards stand out past its width)
  const ex = lat - clamp(lat, -hw, hw), ez = fwd - clamp(fwd, -hl, hl), d = Math.hypot(ex, ez);
  let pl = 0, pf = 0;
  if (d > 1e-4) { if (d >= r) return null; const k = (r - d) / d; pl = ex * k; pf = ez * k; }
  else { // the centre is inside the body (a car dropped on him, a spawn): out through the nearest side
    const dl = hw - Math.abs(lat), df = hl - Math.abs(fwd);
    if (dl < df) pl = (lat < 0 ? -1 : 1) * (dl + r); else pf = (fwd < 0 ? -1 : 1) * (df + r);
  }
  PUSH[0] = pl * cs + pf * sn; PUSH[1] = pf * cs - pl * sn;
  return PUSH;
}
/** Keep a walker (a circle of radius `r` at p.x, p.z) out of a car. */
export function pushOutOfCar(p, car, r) {
  const d = carPush(p.x, p.z, car, r);
  if (d) { p.x += d[0]; p.z += d[1]; }
}
const GAIN = 17, LOSE = 15, REST = 4;   // m/s²: walking after a sixth of a second, running after a third. Stopping, the last of it goes into the step that brings his feet together
export class Player {
  constructor(scene) {
    this.x = 0; this.z = 0; this.heading = 0; this.speed = 0; this.inCar = null; this.phase = 0; this.walk = null;
    this.human = createHuman('calvin', 0); // animated every frame by combat.js, which knows what the hands hold
    const g = (this.mesh = this.human.group);
    this.vx = 0; this.vz = 0;       // how he moves over the ground (m/s): he gathers speed, and takes a step or two to lose it
    this.y = 0; this.vy = 0; this.crouching = false; this.crouch = 0; this.aiming = false; this.moveSign = 1; this.faceLock = 0;
    this.guard = false; this.busy = false; // set by combat.js: fists up (he squares up and moves with a boxer's step), and in a clip that moves him itself (a dodge, a stagger, a knockdown)
    scene.add(g);
  }
  update(dt, input, grid, cars, rig) {
    const aw = this.walk; // walking by himself to a spot beside a car to get in (main.js): the way (corners to go round), and what happens when he is there
    const side = input.axis('right', 'left'), fwd = input.axis('back', 'forward'); // the bound keys, or the left stick (analog: a small push walks)
    const push = Math.min(1, Math.hypot(side, fwd));
    let moving = push > 0.12;
    let dir = rig.yaw + Math.atan2(side, fwd); // keys move relative to the camera; only the mouse turns it
    let run = input.held('sprint'), easeIn = push > 0.12 ? Math.min(1, 0.35 + push * 0.75) : 1;
    if (!moving && input.latched('sprint')) input.unlatch('sprint'); // (a toggled sprint stops when he does)
    if (aw) {
      aw.t += dt;
      let [tx, tz] = aw.path[aw.i], d = Math.hypot(tx - this.x, tz - this.z), wait = false;
      const last = aw.i === aw.path.length - 1;
      if (d < (last ? 0.12 : 0.45)) {
        if (last) {
          if (aw.hold?.()) wait = true;                                 // he is there, but something has still to be got out of the way: he waits
          else { this.walk = null; this.x = tx; this.z = tz; this.speed = 0; this.sync(); aw.done(); return; }
        } else { aw.i++; [tx, tz] = aw.path[aw.i]; d = Math.hypot(tx - this.x, tz - this.z); }
      }
      if (aw.t > aw.max) { this.walk = null; this.speed = 0; aw.fail(); return; } // stuck behind something: give up
      moving = !wait; dir = Math.atan2(tx - this.x, tz - this.z);
      let rest = d; for (let k = aw.i + 1; k < aw.path.length; k++) rest += Math.hypot(aw.path[k][0] - aw.path[k - 1][0], aw.path[k][1] - aw.path[k - 1][1]);
      run = true;                                                                     // (a jog to the door all the way round the car, not a stroll)
      // he turns towards the next point before he sets off (no sliding sideways round a corner), and eases off over the last metres, so he arrives instead of stopping dead
      easeIn = Math.max(0.3, Math.cos(angleWrap(dir - this.heading))) * Math.min(1, 0.2 + rest * 0.5);
      this.aiming = false; this.crouching = false;
    }
    if (this.busy) moving = false;                                       // (the clip's root motion moves him: combat.js)
    if (store.get('crouchMode') === 'hold') { if (!aw) this.crouching = input.raw('crouch'); } // the crouch setting: hold the key, or press it to crouch and again to stand
    else if (input.hit('crouch')) this.crouching = !this.crouching;
    if (run && moving) this.crouching = false;
    // over, onto or up what is ahead of him (traverse.js), or else a jump: as high as the key is held (0.6 to 1 m), and a little higher out of a run
    const T = this.traverse, stands = !this.air, wants = !this.busy && !aw && input.hit('jump') && stands;
    if (T && !T.on && !this.busy && !aw && stands && !this.aiming && !this.guard && (wants || (run && moving && this.speed > 4.6)) && T.start(this, moving ? dir : this.heading, !wants)) { /* he is on his way */ }
    else if (wants) { this.vy = 4.1 + Math.min(0.5, this.speed * 0.09); this.crouching = false; this.air = true; this.held = 0.2; }
    if (T?.on) { T.step(this, dt); this.air = false; this.crouch = damp(this.crouch, 0, 14, dt); this.sync(); return; }
    const square = this.aiming || this.guard, face = square ? rig.yaw : dir; // an armed player faces where the camera looks; so does one with his fists up
    const lock = this.faceLock > 0;                  // in the middle of a blow he keeps his eyes on the man and hardly moves (combat.js)
    if (lock) this.faceLock -= dt;
    else if (!this.busy && (moving || square)) { const most = this.aiming ? Infinity : 10 * dt, a = angleWrap(face - this.heading) * (1 - Math.exp(-(this.aiming ? 25 : 12) * dt)); this.heading += Math.max(-most, Math.min(most, a)); }   // (10 rad/s: turning right round takes him a third of a second)
    const want = !moving ? 0 : (this.crouching ? 1.4 : this.aiming ? 2.2 : this.guard ? 1.1 : run ? 5.6 : 2) * this.onStair(dir) * (lock ? 0.3 : 1) * easeIn * (this.load ?? 1);
    if (this.air) { if (moving) this.drive(Math.max(want, this.speed * 0.98), dir, 5, dt); }   // (in the air he goes on as he was going: he can only steer a little)
    else this.drive(want, dir, aw || lock ? Infinity : want ? GAIN : this.speed > 1.2 ? LOSE : REST, dt);
    if (!this.air) this.room?.brake(this, grid, cars);                              // (what is ahead of him stops him before his arms and knees are in it: elbowroom.js)
    const ox = this.x, oz = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    if (ground.blocked(this.x, this.z)) { this.x = ox; this.z = oz; } // no swimming
    const feet = ground.y(ox, oz) + this.y, clears = feet + (this.air && this.vy > 0 ? 0.06 : STEP);   // (what is lower than this he goes over, or steps up on)
    this.moveSign = Math.cos(dir - this.heading) < -0.3 ? -1 : 1; // walking backwards while aiming
    for (const c of circleContacts(grid, this.x, this.z, 0.35, tmp)) {
      if (c.box.h <= clears && c.box.h - ground.y(this.x, this.z) > 0.05) continue;
      this.x += c.nx * c.pen; this.z += c.nz * c.pen;
      if (c.box.prop) { const into = -(this.vx * c.nx + this.vz * c.nz); if (into > 3 && PROP_HITS.hit?.(c.box.prop, -c.nx, -c.nz, into, true)) continue; }   // (running into an ash can upsets it)
      // walking into a road sign bends it, or knocks it over (roadsigns.js); the push is the way he was going, into it
      if (c.box.sign !== undefined) { const into = -(Math.sin(dir) * c.nx + Math.cos(dir) * c.nz) * Math.abs(this.speed); if (into > 0.5) SIGN_HITS.hit?.(c.box.sign, -c.nx, -c.nz, into, true); }
    }
    for (const car of cars) {
      if (Math.abs(car.x - this.x) > car.spec.len || Math.abs(car.z - this.z) > car.spec.len) continue;
      if (this.y > 0.3 && !car.spec.bike) { const s = Math.sin(car.heading), k = Math.cos(car.heading); if ((car.group?.position.y ?? 0) + (car.overturned ? 1.35 : topOf(car, (this.x - car.x) * s + (this.z - car.z) * k)) <= clears) continue; }   // (he is on it, or over it)
      pushOutOfCar(this, car, aw || this.air || this.y > 0.3 ? 0.35 : 0.42);      // (0.42: his arms swing out that far; on his way to the door he has to come closer)
    }
    if (!aw && !this.air && !this.placed) for (let pass = 0; pass < 2; pass++) {                   // the same off a wall, where there is that much room (not off a kerb or a crate he steps on, nor off a can he runs into)
      const near = circleContacts(grid, this.x, this.z, 0.42, tmp); if (near.length !== 1 || near[0].box.sign !== undefined || near[0].box.prop || near[0].box.h <= clears) break;
      const c = near[0]; this.x += c.nx * Math.min(c.pen, dt * 1.5); this.z += c.nz * Math.min(c.pen, dt * 1.5);
    }
    this.fall(dt, feet, input);
    this.crouch = damp(this.crouch, this.crouching ? 1 : 0, 14, dt);
    this.sync();
  }
  /** Up and down: his own weight, and whatever there is under his feet: the ground, a crate, a wall, the roof of a car. */
  fall(dt, feet, input) {
    const g = this.traverse?.g, gy = ground.y(this.x, this.z), on = g ? topAt(g, this.x, this.z, feet + STEP, 0.1, UNDER) : ((UNDER.y = gy), (UNDER.car = null), UNDER), base = on.y - gy; this.y = Math.max(0, feet - gy);
    if (feet - gy < 0.05 && !this.air && base < 0.02) { this.y = 0; this.vy = 0; return; }   // (plain ground, up hill and down)
    if (!this.air) {
      if (this.y > base + 0.12) { this.air = true; this.vy = Math.min(0, this.vy); }            // he has walked off the edge
      else { this.y += Math.max(-4 * dt, Math.min(3.2 * dt, base - this.y)); this.vy = 0; const c = on.car; if (c) { this.x += c.vx * dt; this.z += c.vz * dt; if (c.speed > 3.5) g.occupants?.tumble([c.vx * 0.8, 1, c.vz * 0.8], 4); } return; }   // (a car that drives off with him on it: he comes off)
    }
    if (this.held > 0) { this.held -= dt; if (!input.raw?.('jump')) this.held = 0; }
    this.vy -= (this.held > 0 ? 8.5 : 13) * dt; this.y += this.vy * dt;
    if (this.vy <= 0 && this.y <= base) { const v = -this.vy; this.y = base; this.vy = 0; this.air = false; this.held = 0; if (v > 10.5) g?.occupants?.tumble([this.vx, -2, this.vz], (v - 9) ** 1.5 * 4); else if (v > 8.6) g?.combat.hurt((v - 8) * 3); }   // (four metres down and more: his legs do not hold him)
  }
  /** How much of his pace he keeps going `dir` on a stair (straight up or down it, half; along a tread, all). */
  onStair(dir) { const st = this.air ? null : surface.stair?.(this.x, this.z); return st ? 1 - 0.5 * Math.abs(Math.sin(dir) * st.ux + Math.cos(dir) * st.uz) : 1; }
  /** Change how he moves towards `want` m/s along `dir`, by at most `rate` (m/s each second). */
  drive(want, dir, rate, dt) {
    const had = Math.hypot(this.vx, this.vz), k = had > 0.01 ? Math.abs(this.speed) / had : 0;   // (something else set his speed meanwhile: stopped him, put him somewhere)
    if (Math.abs(k - 1) > 0.01) { this.vx *= k; this.vz *= k; }
    const dx = Math.sin(dir) * want - this.vx, dz = Math.cos(dir) * want - this.vz, d = Math.hypot(dx, dz), most = rate * dt;
    if (d <= most) { this.vx += dx; this.vz += dz; this.speed = want; return; }
    this.vx += (dx / d) * most; this.vz += (dz / d) * most; this.speed = Math.hypot(this.vx, this.vz);
  }
  sync() {
    if (this.inCar) { this.y = 0; this.vy = 0; this.air = false; if (this.traverse?.on) this.traverse.stop(this, true); this.crouching = false; this.crouch = 0; this.aiming = false; }
    this.mesh.position.set(this.x, ground.y(this.x, this.z) + this.y, this.z); this.mesh.rotation.y = this.heading; this.mesh.visible = !this.inCar;
  }
}
