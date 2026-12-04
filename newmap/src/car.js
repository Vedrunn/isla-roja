// A car to drive round the map: one of Isla Roja's (pick it in the HUD, or V to change), in one of its paint schemes, arcade handling.
//   W / Up: throttle   S / Down: brake, then reverse   A D / Left Right: steer
//   Space: handbrake   R: back on the nearest road
// It sits on the ground and tilts with it, slopes slow it going up and speed it going down,
// it can leave the ground over a crest, and it bumps off houses.
import * as THREE from 'three';
import { buildSedan, buildCoupe } from '/game/classics.js';
import { buildTaxi, buildCabrio } from '/game/taxi.js';
import { buildMuscle } from '/game/muscle.js';
import { buildPolice } from '/game/police.js';

// Isla Roja's cars (/game/classics.js, taxi.js, muscle.js, police.js): their models, sizes, top speeds and paint schemes
export const CARS = {
  sedan:  { label: "'57 Sedan", build: buildSedan, wheelbase: 3.0, len: 5.4, wid: 2.0, top: 45, R: 0.36,
            colors: [['#3fa7a0', '#efe8d8'], ['#d9566b', '#f1ead8'], ['#e8c35a', '#f1ead8'], ['#6f9fd1', '#f1ead8'], ['#232325', '#c9c2b0'], ['#b33a2e', '#efe8d8'], ['#4d7a4a', '#efe8d8']] },
  coupe:  { label: "'55 Coupé", build: buildCoupe, wheelbase: 2.9, len: 5.4, wid: 2.0, top: 48, R: 0.36,
            colors: [['#e88aa0', '#f4ecdc'], ['#8fd0b8', '#f4ecdc'], ['#f08a3c', '#f4ecdc'], ['#a31f34', '#f4ecdc'], ['#f2e6c9', '#2c2c30'], ['#2a4f8f', '#e9eef2']] },
  cabrio: { label: "'57 Convertible", build: buildCabrio, wheelbase: 3.0, len: 5.4, wid: 2.0, top: 46, R: 0.36,
            colors: [['#c8102e', '#f4ecdc'], ['#1f9e96', '#f4ecdc'], ['#e8789a', '#f4ecdc'], ['#2f64b0', '#f4ecdc'], ['#f1ead8', '#b3202a'], ['#6fc09a', '#f4ecdc'], ['#ee7424', '#f4ecdc']] },
  muscle: { label: "'69 Muscle car", build: buildMuscle, wheelbase: 2.85, len: 5.0, wid: 1.98, top: 55, R: 0.36,
            colors: [['#e8601c', '#141414'], ['#b3141f', '#f2f0ea'], ['#1b4f9c', '#f2f0ea'], ['#17181a', '#c8102e'], ['#2f5d3a', '#141414'], ['#f2b90f', '#141414'], ['#5b2a86', '#f2f0ea']] },
  taxi:   { label: 'Havana taxi', build: buildTaxi, wheelbase: 3.0, len: 5.5, wid: 2.0, top: 45, R: 0.36, colors: [['#ffe606', '#101316']] },
  police: { label: 'Police sedan', build: buildPolice, wheelbase: 2.76, len: 4.6, wid: 1.85, top: 41, R: 0.34, colors: [['#f1efe8', '#1f4f9a']] },
};
const ROAD_LIFT = 0.1;                       // the road surface sits this far over the ground
const RADIUS = 2.3;                          // for bumping into houses

export function makeCar(scene, world, roadLines, houseList) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  let spec = null, model = null, WHEELBASE = 3, TRACK = 1.6, MAX_FWD = 40, MAX_REV = 9;
  /** Puts another of the cars on the same spot. */
  function setModel(name) {
    if (model) group.remove(model.group);
    spec = CARS[name] || CARS.sedan;
    const [c1, c2] = spec.colors[Math.floor(Math.random() * spec.colors.length)];
    model = spec.build(c1, c2);
    model.seat.visible = true; model.seat.userData.dress?.(true);   // you at the wheel
    group.add(model.group);
    WHEELBASE = spec.wheelbase; TRACK = spec.wid * 0.8; MAX_FWD = spec.top * 0.9; MAX_REV = 9;
  }
  setModel(Object.keys(CARS)[Math.floor(Math.random() * 4)]);

  // houses in a coarse grid for bumping
  const CELL = 40, grid = new Map();
  for (const hs of houseList || []) {
    const [x, z, , w, d, , a] = hs, r = Math.hypot(w, d) / 2;
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++)
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++) {
        const k = gx + ',' + gz; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(hs);
      }
  }

  const s = { x: 0, z: 0, y: 0, vy: 0, h: 0, v: 0, steer: 0, onGround: true, spin: 0 };
  const quat = new THREE.Quaternion();

  function ground(x, z) { return Math.max(world.heightAt(x, z) + ROAD_LIFT, -6); }

  function nearestRoad(x, z) {
    let best = null, bd = Infinity;
    for (const l of roadLines) for (let i = 1; i < l.pts.length; i++) {
      const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i];
      const d = (ax - x) ** 2 + (az - z) ** 2;
      if (d < bd) { bd = d; best = { x: ax, z: az, h: Math.atan2(bz - az, bx - ax) }; }
    }
    return best;
  }

  function place(x, z, heading) {
    const p = nearestRoad(x, z);
    s.x = p.x; s.z = p.z; s.h = heading ?? p.h; s.v = 0; s.vy = 0; s.steer = 0;
    s.y = ground(s.x, s.z); s.onGround = true;
  }

  function collideHouses() {
    const k = Math.floor(s.x / CELL) + ',' + Math.floor(s.z / CELL);
    for (const [hx, hz, , w, d, , a] of grid.get(k) || []) {
      // car centre in the house's own frame
      const c = Math.cos(a), sn = Math.sin(a);
      const dx = s.x - hx, dz = s.z - hz;
      const u = dx * c + dz * sn, v = -dx * sn + dz * c;
      const cu = Math.max(-w / 2, Math.min(w / 2, u)), cv = Math.max(-d / 2, Math.min(d / 2, v));
      let nu = u - cu, nv = v - cv, dist = Math.hypot(nu, nv);
      if (dist >= RADIUS) continue;
      if (dist < 1e-4) { nu = u >= 0 ? 1 : -1; nv = 0; dist = 0; }       // centre inside: push out
      else { nu /= dist; nv /= dist; }
      const push = RADIUS - dist;
      const nx = nu * c - nv * sn, nz = nu * sn + nv * c;            // normal back in the world
      s.x += nx * push; s.z += nz * push;
      const fx = Math.cos(s.h), fz = Math.sin(s.h);
      const into = (fx * nx + fz * nz) * Math.sign(s.v);
      if (into < -0.3) s.v *= -0.25;                                // head-on: a thump and back
      else s.v *= 0.85;                                             // glancing: scrape along
    }
  }

  function update(dt, keys, camera) {
    const k = (...c) => c.some((x) => keys.has(x)) ? 1 : 0;
    const throttle = k('KeyW', 'ArrowUp'), back = k('KeyS', 'ArrowDown');
    const steerIn = k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight');
    const hand = k('Space');
    if (keys.has('KeyR')) { place(s.x, s.z); keys.delete('KeyR'); }

    // engine, brakes, drag
    let acc = 0;
    if (throttle) acc += s.v < 0 ? 16 : 8.5 * (1 - Math.max(s.v, 0) / MAX_FWD);
    if (back) acc -= s.v > 0.5 ? 16 : 5 * (1 - Math.max(-s.v, 0) / MAX_REV);
    if (hand) acc -= Math.sign(s.v) * 11;
    const wet = world.heightAt(s.x, s.z) < -0.4;
    if (s.onGround) {
      // gravity along the slope under the car
      const fx = Math.cos(s.h), fz = Math.sin(s.h);
      const slope = (ground(s.x + fx * 1.8, s.z + fz * 1.8) - ground(s.x - fx * 1.8, s.z - fz * 1.8)) / 3.6;
      acc -= 9.81 * Math.sin(Math.atan(slope));
      acc -= Math.sign(s.v) * (0.35 + 0.0022 * s.v * s.v);
      if (!throttle && !back && Math.abs(s.v) < 0.4 && Math.abs(slope) < 0.35) s.v = 0;
      s.v += acc * dt;
      if (wet) s.v *= Math.exp(-2.5 * dt);
    }
    s.v = Math.max(-MAX_REV, Math.min(MAX_FWD, s.v));

    // steering: less lock at speed, eased in and out
    const lock = 0.62 / (1 + Math.abs(s.v) / 14);
    s.steer += (steerIn * lock - s.steer) * Math.min(1, dt * 6);
    if (s.onGround) s.h -= (s.v * Math.tan(s.steer) / WHEELBASE) * dt * (hand ? 1.6 : 1);

    s.x += Math.cos(s.h) * s.v * dt;
    s.z += Math.sin(s.h) * s.v * dt;
    collideHouses();

    // up and down: follow the ground, or fly over a crest and land
    const g = ground(s.x, s.z);
    if (s.onGround) {
      const want = (g - s.y) / dt;
      if (want < -Math.max(6, Math.abs(s.v) * 0.35)) { s.onGround = false; s.vy = 0; }   // the ground fell away
      else { s.y = g; s.vy = want; }
    }
    if (!s.onGround) {
      s.vy -= 20 * dt; s.y += s.vy * dt;
      if (s.y <= g) { s.y = g; s.onGround = true; s.vy = 0; }
    }

    // pose from the four wheels
    const fx = Math.cos(s.h), fz = Math.sin(s.h), rx = -fz, rz = fx;
    const hf = ground(s.x + fx * WHEELBASE / 2, s.z + fz * WHEELBASE / 2);
    const hb = ground(s.x - fx * WHEELBASE / 2, s.z - fz * WHEELBASE / 2);
    const hl = ground(s.x - rx * TRACK / 2, s.z - rz * TRACK / 2);
    const hr = ground(s.x + rx * TRACK / 2, s.z + rz * TRACK / 2);
    const fwd = new THREE.Vector3(fx * WHEELBASE, hf - hb, fz * WHEELBASE).normalize();
    const side = new THREE.Vector3(rx * TRACK, hr - hl, rz * TRACK).normalize();
    const up = new THREE.Vector3().crossVectors(side, fwd).normalize();
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, fwd), up, fwd);   // the models face +z, +x is their left
    quat.setFromRotationMatrix(m);
    group.quaternion.slerp(quat, s.onGround ? Math.min(1, dt * 12) : dt * 2);
    group.position.set(s.x, s.y, s.z);

    // wheels
    s.spin += s.v * dt / spec.R;
    for (const w of model.wheels) w.rotation.x = s.spin;
    for (const p of model.pivots) p.rotation.y = s.steer;

    // chase camera
    const behind = 8.5 + Math.abs(s.v) * 0.06;
    const want = new THREE.Vector3(s.x - fx * behind, s.y + 3.2, s.z - fz * behind);
    want.y = Math.max(want.y, world.heightAt(want.x, want.z) + 1.5);
    camera.position.lerp(want, 1 - Math.exp(-dt * 6));
    camera.lookAt(s.x + fx * 4, s.y + 1.3, s.z + fz * 4);
  }

  return {
    group, update, place, setModel,
    get model() { return Object.keys(CARS).find((k) => CARS[k] === spec); },
    enter(x, z) { place(x, z); group.visible = true; },
    leave() { /* the car stays parked where you left it */ },
    get speedKmh() { return Math.abs(s.v) * 3.6; },
    get inSea() { return world.heightAt(s.x, s.z) < -0.4; },
  };
}
