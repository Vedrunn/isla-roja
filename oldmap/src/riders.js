// Riders who come off their motorbikes. A man shot on a bike is not left sitting on it: he is thrown, tumbles or slides off in one of several
// falls (deaths.js, 'ride*'), carrying the speed of the bike, and the bike goes over on its side behind him. The same falls throw the player
// when he crashes, and yank a rider off when his bike is stolen.
//
// The rider is a real person again the moment he leaves the seat: the seated figure baked into the bike is hidden and a new one, posed as
// he sat, takes over at the same spot and speed.
import { createHuman } from './humans.js';
import { ridePose } from './deaths.js';
import { dist } from './util.js';
import { surface } from './fx.js';

const pick = (a) => a[(Math.random() * a.length) | 0];
const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * Which fall suits this: `along` is the push along the bike's heading (+ from behind, − from the front), `side` across it (+ to the bike's left),
 * `speed` how fast the bike goes (m/s).
 */
export function pickFall(car, info, speed, head = false) {
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading), lx = Math.cos(car.heading), lz = -Math.sin(car.heading);
  const along = info?.dx === undefined ? 1 : info.dx * fx + info.dz * fz, side = info?.dx === undefined ? 0 : info.dx * lx + info.dz * lz;
  if (speed < 3.5) return head ? 'rideSlump' : pick(['rideSlump', 'rideSlump', 'rideSide']);
  if (Math.abs(side) > 0.72) return speed > 14 ? pick(['rideSide', 'rideTumble']) : 'rideSide';          // knocked sideways
  if (along < -0.25) return speed > 17 ? pick(['rideBack', 'rideBack', 'rideTumble']) : 'rideBack';         // from the front: off the back
  if (speed > 18) return pick(['rideTumble', 'rideTumble', 'rideDive']);                                    // fast: cartwheeling
  return pick(['rideDive', 'rideDive', 'rideTumble', 'rideSide']);
}

export class Riders {
  constructor(g) { this.g = g; this.list = []; }

  /**
   * `car`'s rider comes off. { dead (killed: he stays where he lands), info (the hit that did it), fall (a fall by name), side (-1 left,
   * +1 right), human (the figure to use: the player's own), lie (seconds before a live man gets up) }. Returns { human, death }.
   */
  fall(car, { dead = true, info = null, fall = null, side = 0, human = null, lie = 2.4, vx = car.vx, vz = car.vz, head = false, solid = false } = {}) {
    const g = this.g, seat = car.seat, body = seat?.children[0];
    if (!body) return null;
    const at = g.ejected.seatAt(car), speed = Math.hypot(vx, vz), look = seat.userData.look || 'civ0';
    const h = human || createHuman(look, 1);
    if (!human) g.scene.add(h.group);
    ridePose(h);
    const name = fall || pickFall(car, info, speed, head);
    const death = g.deaths.start(h, {
      x: at.x, z: at.z, heading: car.heading, lethal: dead, fall: name, side, hips: at.y, vx, vz, carry: 0.9, speed, lie, car, solid,
      info: info ? { ...info, kind: 'ride' } : { kind: 'ride', power: 0.7, dx: Math.sin(car.heading), dz: Math.cos(car.heading) },
    });
    // the seated copy on the bike goes, and the bike goes over
    car.seatHide = Infinity; car.slumped = false; car.driver = null;
    car.downSide = side || (Math.random() < 0.5 ? -1 : 1);
    const e = { h, death, car, dead, look, age: 0, own: !!human };
    if (!human) this.list.push(e);
    return e;
  }

  clear() { for (const e of this.list) this.dispose(e); this.list = []; }
  dispose(e) { e.death.release(); this.g.scene.remove(e.h.group); e.h.mesh.skeleton.dispose(); e.gone = true; }

  update(dt, P) {
    // a bike sliding along on its side throws sparks and dust
    const fx = this.g.fx;
    if (fx) for (const c of this.g.cars) {
      if (!c.downSide || c.driver || c.speed < 2.5 || Math.abs(c.x - P.x) > 70 || Math.abs(c.z - P.z) > 70) continue;
      c.scrapeT = (c.scrapeT || 0) - dt; if (c.scrapeT > 0) continue;
      c.scrapeT = 0.04;
      const sp = c.speed, y = surface.y(c.x, c.z), lx = Math.cos(c.heading), lz = -Math.sin(c.heading), s = c.downSide, x = c.x + lx * 0.3 * s + (Math.random() - 0.5) * 0.8, z = c.z + lz * 0.3 * s + (Math.random() - 0.5) * 0.8;
      fx.smoke.emit({ x, y: y + 0.1, z, vx: c.vx * 0.2 + rnd(-0.4, 0.4), vy: rnd(0.2, 0.8), vz: c.vz * 0.2 + rnd(-0.4, 0.4), life: rnd(0.7, 1.2), s0: 0.16, s1: rnd(0.6, 1.0), a: 0.18 + Math.min(0.22, sp * 0.012), r: 0.62, g: 0.58, b: 0.52, drag: 1.4, rise: 0.2 });
      if (sp > 4) for (let i = 0; i < 2; i++) fx.drops.emit({ x, y: y + 0.08, z, vx: c.vx * 0.6 + rnd(-1.5, 1.5), vy: rnd(0.8, 2.4), vz: c.vz * 0.6 + rnd(-1.5, 1.5), life: 0.35, s0: 0.022, s1: 0.01, a: 1, r: 1, g: 0.7, b: 0.28, grav: 9.8, drag: 0.2, kind: 2, spin: 0 });
    }
    for (const e of this.list) {
      e.age += dt;
      const d = dist(e.death.bx, e.death.bz, P.x, P.z);
      if (e.dead) { if (e.age > 50 || d > 160) this.dispose(e); }
      else if (e.death.done) {                      // he picked himself up: from here he runs, like anybody thrown out of a car
        const dth = e.death;
        dth.release();
        this.g.scene.remove(e.h.group);
        if (e.h.group.parent) e.h.group.parent.remove(e.h.group);
        this.g.ejected.adopt(e.h, dth.px, dth.pz, dth.yaw, e.look);
        e.gone = true;
      }
    }
    this.list = this.list.filter((e) => !e.gone);
  }
}
