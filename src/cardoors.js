// The driver's door (see carkit.js for how it is cut out of the car's mesh): a hinge with a spring on it.
// Opening it swings out fast and stops against the check strap with a little bounce; shutting it slams into the latch and rebounds once.
import { clamp } from './util.js';

const K = 120, C = 15;                 // spring stiffness and damping of the door on its hinge
const STOP_BOUNCE = 0.28, LATCH_BOUNCE = 0.18;

export class Doors {
  constructor(g) { this.g = g; this.active = new Set(); }

  /**
   * Swings the car's driver's door open. It stays open for `hold` seconds (Infinity: until close() is called), then shuts itself.
   * Returns false for cars without a door (bikes, the box-built models).
   */
  open(car, hold = 1) {
    const d = car.door; if (!d) return false; if (d.off) return true;   // (torn off in a crash: nothing to open)
    if (d.target <= 0 && d.angle < 0.05) this.g.sound.door?.(true, 1, car);
    d.target = d.max; d.hold = hold; d.shut = false; d.held = false;
    this.active.add(car);
    return true;
  }
  close(car) { const d = car.door, held = d?.held; if (d) d.held = false; if (d && (d.target > 0 || held)) { d.target = 0; d.hold = 0; d.shut = true; this.active.add(car); } }
  /** Held: the door is exactly `k` open (0..1) this frame, by the hand of the man at it (an animation clip). free() gives it back to its spring. */
  drive(car, k) {
    const d = car.door; if (!d) return;
    const was = d.angle, a = clamp(k, 0, 1) * d.max;
    if (was < 0.02 && a >= 0.02) this.g.sound.door?.(true, 1, car);
    if (was > 0.02 && a <= 0.02) this.g.sound.door?.(false, 0.7, car);
    d.angle = a; d.vel = 0; d.target = 0; d.slam = a < 0.05; d.held = true; d.pivot.rotation.y = -a; this.active.add(car);
  }
  free(car, hold = 0.4) {
    const d = car.door; if (!d?.held) return;
    d.held = false;
    if (d.angle > 0.25 * d.max) { d.target = d.max; d.hold = hold; d.shut = false; } else { d.target = d.angle > 0.01 ? -0.08 : 0; }
    this.active.add(car);
  }
  /** Is the player on foot standing where the open door would swing through (so that it waits for him to step away rather than shut through him)? */
  blocked(car) {
    const P = this.g.player, d = car.door;
    if (!P || P.inCar) return false;
    const sn = Math.sin(car.heading), cs = Math.cos(car.heading), dx = P.x - car.x, dz = P.z - car.z, lat = dx * cs - dz * sn, fwd = dx * sn + dz * cs;
    return lat > d.x - 0.3 && fwd < d.z + 0.3 && Math.hypot(lat - d.x, fwd - d.z) < d.len + 0.3;
  }
  /** 0 (shut) .. 1 (wide open) */
  openness(car) { return car.door ? clamp(car.door.angle / car.door.max, 0, 1) : 0; }
  reset() { // (a long-cold wreck's door stays hanging open: main.js)
    for (const c of [...this.active]) { if (c.cold) continue; if (c.door) { c.door.angle = c.door.vel = c.door.target = 0; c.door.held = false; c.door.pivot.rotation.y = 0; } this.active.delete(c); }
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    for (const car of this.active) {
      const d = car.door;
      if (!d) { this.active.delete(car); continue; }
      if (d.held) continue;
      if (d.target > 0 && d.angle > d.max * 0.9 && d.hold !== Infinity) {
        d.hold -= dt;
        if (d.hold <= 0) { if (this.blocked(car)) d.hold = 0.1; else { d.target = -0.08; d.shut = true; } } // (it waits while somebody stands in its swing)
      }
      // semi-implicit Euler in small steps: a stiff spring needs them
      const steps = Math.ceil(dt / 0.004), h = dt / steps;
      for (let i = 0; i < steps; i++) {
        d.vel += (K * (d.target - d.angle) - C * d.vel) * h;
        d.angle += d.vel * h;
        const stop = d.max * 1.03;
        if (d.angle > stop) { d.angle = stop; d.vel = -d.vel * STOP_BOUNCE; }
        if (d.angle < 0) { // the latch: a hard slam rings once, then the door settles in its frame
          const hit = -d.vel; d.angle = 0;
          if (hit > 0.7 && d.slam !== true) { this.g.sound.door?.(false, clamp(hit / 4, 0.35, 1), car); d.slam = true; }
          d.vel = hit > 0.5 ? hit * LATCH_BOUNCE : 0;
          if (d.target < 0) d.target = 0;
        }
      }
      if (d.angle > 0.05) d.slam = false;
      d.pivot.rotation.y = -d.angle;
      const shut = d.angle <= 0.0005 && d.target <= 0 && Math.abs(d.vel) < 0.05;
      if (shut) { d.angle = d.vel = 0; d.pivot.rotation.y = 0; d.slam = false; this.active.delete(car); }
    }
  }
}
