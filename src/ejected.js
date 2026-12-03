// Drivers thrown out of the car you take. The man at the wheel is dragged through his door, tumbles across the road, lies stunned, then gets up:
// a civilian runs for it, a police officer climbs to his feet and goes for you (he becomes a regular officer, see officers.js).
// A driver who was already shot dead is pulled out too and stays where he lands.
import * as THREE from 'three';
import { createHuman } from './humans.js';
import { circleContacts } from './world.js';
import { ground } from './ground.js';
import { clamp, dist, angleWrap, lerp } from './util.js';

const HIP = 0.96;      // standing hip height (rig.js)
const LIE = 0.21;      // hip height when lying on the road
const FLY = 0.55;      // seconds in the air
const tmp = [];
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// Bone rotations [x, y, z] for the poses; anything not listed is straight.
const POSES = {
  seat: {
    LeftThigh: [-1.45, 0, 0.05], RightThigh: [-1.45, 0, -0.05], LeftShin: [0.75, 0, 0], RightShin: [0.75, 0, 0], Spine: [-0.07, 0, 0],
    LeftUpperArm: [-0.85, -0.12, 0.08], RightUpperArm: [-0.85, 0.12, -0.08], LeftForearm: [-0.55, 0, 0], RightForearm: [-0.55, 0, 0],
  },
  grab: { // being dragged out: one arm up and out, the body twisting away from the wheel
    LeftThigh: [-1.4, 0, 0.2], RightThigh: [-1.3, 0, -0.05], LeftShin: [0.8, 0, 0], RightShin: [0.7, 0, 0], Spine: [0.1, 0.12, 0], Head: [-0.12, 0.35, 0.1],
    LeftUpperArm: [-1.4, 0, 1.0], RightUpperArm: [-1.0, 0.2, -0.35], LeftForearm: [-0.4, 0, 0], RightForearm: [-0.7, 0, 0],
  },
  lie: {
    LeftUpperArm: [-0.2, 0, 1.15], RightUpperArm: [0.15, 0, -0.8], LeftForearm: [-0.4, 0, 0], RightForearm: [-0.9, 0, 0],
    LeftThigh: [-0.55, 0, 0.18], RightThigh: [-0.95, 0, -0.14], LeftShin: [0.6, 0, 0], RightShin: [1.1, 0, 0], Spine: [0.1, 0, 0], Head: [-0.15, 0.5, 0.2],
  },
  crawl: { // on one knee, a hand on the road
    LeftUpperArm: [-0.9, 0, 0.35], RightUpperArm: [0.3, 0, -0.5], LeftForearm: [-0.7, 0, 0], RightForearm: [-0.3, 0, 0],
    LeftThigh: [-1.3, 0, 0.1], RightThigh: [-0.5, 0, -0.1], LeftShin: [1.4, 0, 0], RightShin: [0.5, 0, 0], Spine: [0.5, 0, 0], Head: [-0.3, 0, 0],
  },
};
const BONES = ['Spine', 'Chest', 'Head', 'LeftUpperArm', 'RightUpperArm', 'LeftForearm', 'RightForearm', 'LeftThigh', 'RightThigh', 'LeftShin', 'RightShin', 'LeftFoot', 'RightFoot'];
const ZERO = [0, 0, 0];

/** Pose the skeleton: pose `a` blended towards `b` by k. Called after human.update(), which has already set the walking pose. */
function setPose(h, a, b = a, k = 0) {
  for (const name of BONES) {
    const A = a[name] || ZERO, B = b[name] || ZERO;
    h.bones[name].rotation.set(lerp(A[0], B[0], k), lerp(A[1], B[1], k), lerp(A[2], B[2], k));
  }
}
function flail(t) { // arms and legs thrown about in the air
  const s = Math.sin(t * 17), c = Math.cos(t * 14);
  return {
    LeftUpperArm: [-2.3 + s * 0.4, 0, 0.9], RightUpperArm: [-1.8 - s * 0.4, 0, -0.9], LeftForearm: [-0.5, 0, 0], RightForearm: [-0.7 + c * 0.2, 0, 0],
    LeftThigh: [-1.1, 0, 0.12], RightThigh: [-0.3 + c * 0.2, 0, -0.1], LeftShin: [1.1, 0, 0], RightShin: [0.5, 0, 0], Spine: [0.25, 0, 0], Head: [-0.3, 0.4, 0],
  };
}

export class Ejected {
  constructor(g) { this.g = g; this.list = []; }

  /**
   * `car`'s driver is pulled out of the door on the driver's side. { dead } for a driver who was shot at the wheel:
   * he is dragged out limp and does not get up. Returns the new figure (or null when the car has no visible driver).
   */
  eject(car, { dead = false, away = 0 } = {}) {
    const seat = car.seat, body = seat?.children[0];
    if (!body) return null;
    const look = seat.userData.look || 'civ0', cop = look.startsWith('police');
    const at = this.seatAt(car);
    const h = createHuman(look, 1), wrap = new THREE.Group();
    h.group.position.y = -HIP; wrap.add(h.group); this.g.scene.add(wrap);
    // out to the car's left, where the driver sits; a man who is standing at the door gets him thrown a good way ahead of him (away = 1) or behind him (-1), not through him
    const a = away * 0.8, lx = Math.cos(car.heading) * Math.cos(a) + Math.sin(car.heading) * Math.sin(a), lz = -Math.sin(car.heading) * Math.cos(a) + Math.cos(car.heading) * Math.sin(a);
    const e = {
      h, wrap, look, cop, dead, x: at.x, z: at.z, y: at.y, heading: car.heading, vx: 0, vz: 0, vy: 0, side: -1, // rolls out to the left (+x of the car)
      // first the door swings open and he is hauled across the seat (the 'pull'); only then is he thrown into the road
      state: 'pull', wait: dead ? 0.4 : 0.3, kick: dead ? 1.4 : 2.6 + Math.random() * 0.8,
      t: 0, roll: 0, lieT: dead ? 26 : (cop ? 1.9 : 2.4) + Math.random() * 0.8, car, down: false, phase: Math.random() * 6,
    };
    e.outX = lx; e.outZ = lz;
    this.list.push(e);
    this.apply(e, 0);
    return e;
  }
  /** A man who has picked himself up after a fall (riders.js): he takes over `h` (a person standing at x, z) and runs from the player. */
  adopt(h, x, z, heading, look) {
    const wrap = new THREE.Group();
    h.group.position.set(0, -HIP, 0); h.group.quaternion.identity(); h.group.rotation.set(0, 0, 0); wrap.add(h.group); this.g.scene.add(wrap);
    const P = this.g.playerPos();
    const e = {
      h, wrap, look, cop: false, dead: false, x, z, y: HIP, heading, vx: 0, vz: 0, vy: 0, side: -1, state: 'run', wait: 0, kick: 0, t: 0, roll: 0, lieT: 0, car: null, down: false,
      phase: Math.random() * 6, outX: 0, outZ: 0, speed: 0, away: Math.atan2(x - P.x, z - P.z) + (Math.random() - 0.5) * 0.8,
    };
    this.list.push(e);
    this.g.comms?.bark('flee', e);
    this.apply(e, 0);
    return e;
  }
  /** Where the driver's hips are: x, z, and the hip height above the ground. */
  seatAt(car) {
    const body = car.seat.children[0];
    body.updateWorldMatrix(true, false);
    const at = new THREE.Vector3().setFromMatrixPosition(body.matrixWorld);
    return { x: at.x, z: at.z, y: at.y + HIP * (body.scale.y || 1) - ground.y(at.x, at.z) };
  }

  clear() { for (const e of this.list) this.dispose(e); this.list = []; }
  dispose(e) { this.g.scene.remove(e.wrap); e.h.mesh.skeleton.dispose(); e.gone = true; }

  update(dt, P) {
    const g = this.g;
    for (const e of this.list) {
      e.t += dt;
      const car = e.car;
      if (e.state === 'pull') {
        // still in the car (which keeps moving): he is dragged towards the open door, then thrown
        const s = this.seatAt(car), k = smooth(e.t / e.wait);
        e.x = s.x + e.outX * 0.1 * k; e.z = s.z + e.outZ * 0.1 * k; e.y = s.y; e.heading = car.heading; e.roll = -0.34 * k;
        if (e.t >= e.wait) {
          e.vx = car.vx * 0.55 + e.outX * e.kick; e.vz = car.vz * 0.55 + e.outZ * e.kick; e.vy = e.dead ? 1.0 : 2.1;
          e.state = 'fly'; e.t = 0; g.sound.punch?.(false);
        }
      } else if (e.state === 'fly') {
        e.vy -= 9.8 * dt;
        e.y += e.vy * dt; e.x += e.vx * dt; e.z += e.vz * dt;
        e.roll = -0.34 - (Math.PI / 2 - 0.34) * smooth(e.t / FLY);
        if (e.vy < 0 && e.y <= LIE + 0.02 || e.t > 1.4) { e.y = LIE; e.state = 'lie'; e.t = 0; e.roll = -Math.PI / 2; e.vy = 0; g.sound.punch?.(true); }
      } else if (e.state === 'lie') {
        const k = Math.exp(-4.5 * dt); e.vx *= k; e.vz *= k; e.x += e.vx * dt; e.z += e.vz * dt;
        if (e.t > e.lieT && !e.dead) { e.state = 'rise'; e.t = 0; }
        if (e.dead && e.t > e.lieT) e.gone = true;
      } else if (e.state === 'rise') {
        const k = smooth(e.t / 0.95);
        e.roll = -Math.PI / 2 * (1 - k); e.y = lerp(LIE, HIP, k);
        if (e.t >= 0.95) {
          e.roll = 0; e.y = HIP;
          if (e.cop) { // up on his feet with his gun: he is a regular officer from now on
            g.combat.officers.add(e.x, e.z, { mode: 'chase', look: e.look, heading: e.heading });
            e.gone = true;
          } else { e.state = 'run'; e.t = 0; g.comms?.bark('flee', e); e.away = Math.atan2(e.x - P.x, e.z - P.z) + (Math.random() - 0.5) * 0.8; }
        }
      } else if (e.state === 'run') {
        const speed = 5.2 * smooth(e.t / 0.4);
        e.x += Math.sin(e.away) * speed * dt; e.z += Math.cos(e.away) * speed * dt;
        e.heading = e.heading + angleWrap(e.away - e.heading) * (1 - Math.exp(-9 * dt));
        e.speed = speed;
        if (e.t > 14 || dist(e.x, e.z, P.x, P.z) > 90) e.gone = true;
      }
      // not into walls, and not back into the car that was taken
      if (e.state !== 'fly' && e.state !== 'pull') for (const c of circleContacts(g.grid, e.x, e.z, 0.4, tmp)) { e.x += c.nx * c.pen; e.z += c.nz * c.pen; if (e.state === 'run') e.away = Math.atan2(c.nx, c.nz) + (Math.random() - 0.5); }
      if (e.car && e.state !== 'run' && e.state !== 'pull') { const d = e.car.distTo(e.x, e.z); if (d < 0.45) { e.x += e.outX * (0.45 - d); e.z += e.outZ * (0.45 - d); } }
      e.down = false;
      this.apply(e, dt);
    }
    for (const e of this.list) if (e.gone && e.wrap.parent) this.dispose(e);
    this.list = this.list.filter((e) => !e.gone);
  }

  apply(e, dt) {
    const { h, wrap } = e, y = ground.y(e.x, e.z);
    h.update(dt, { speed: e.state === 'run' ? e.speed : 0 });
    if (e.state === 'pull') setPose(h, POSES.seat, POSES.grab, smooth(e.t / e.wait)); // hands let go of the wheel, one reaches for the door frame
    else if (e.state === 'fly') setPose(h, POSES.grab, flail(e.t), smooth(e.t / 0.14));
    else if (e.state === 'lie') setPose(h, POSES.lie, POSES.lie, 0);
    else if (e.state === 'rise') { if (e.t < 0.5) setPose(h, POSES.lie, POSES.crawl, smooth(e.t / 0.5)); else setPose(h, POSES.crawl, {}, smooth((e.t - 0.5) / 0.45)); }
    wrap.position.set(e.x, y + e.y, e.z);
    wrap.rotation.set(0, e.heading, e.roll, 'YXZ');
  }
}
