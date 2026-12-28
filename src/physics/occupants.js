// The people in the cars, when the cars crash, and Calvin on foot when one runs into him. It is 1970: nobody wears a belt.
//   the blow     what hurts a man inside is how much speed his car loses (or is given) in the tenth of a second of the crash, and from which side: a driver struck through his own door has
//                a hand's width of tin in front of him, one who is hit from behind a whole seat
//   the way out  he goes on at the speed the car had. If the glass in front of him has gone, or his door has been torn off, or the roof is where the road is, he leaves the car by it, and is a
//                body in the air from then on (ragdoll.js), with everything that can still meet him
//   afterwards   he is dead over the wheel, or dazed, or (thrown out) picks himself up and goes
import { createHuman } from '../humans.js';
import { drivePose } from '../deaths.js';
import { Damage } from '../cardamage.js';
import { killDriver, harmed } from '../ballistics.js';
import { ground } from '../ground.js';
import { carPush } from '../player.js';
import { topOf } from './carshapes.js';

const WINDOW = 0.14, HIP = 0.96, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), rnd = (a, b) => a + Math.random() * (b - a);
/** The change of speed (m/s) that half of the drivers do not survive, without a belt. */
const DEADLY = { front: 18, near: 13.5, far: 16.5, rear: 23 };
const OPEN = new Set(['cabrio', 'jeep']);                                          // (no roof, or none to speak of)

/** What a crash does to the man at the wheel. `f`, `l`: the speed his body still has against the car, ahead and to his left (m/s). `luck` 0..1. */
export function injury(f, l, luck = Math.random()) {
  const dv = Math.hypot(f, l), side = Math.abs(l) > Math.abs(f) * 1.2 ? (l > 0 ? 'near' : 'far') : f > 0 ? 'front' : 'rear', M = DEADLY[side], die = 1 / (1 + Math.exp((M - dv) / 1.9));
  return { dv, side, die, dead: dv > 7 && luck < die, harm: Math.max(0, dv - 5) ** 1.35 * 2.1 * (18 / M) };
}

export class Occupants {
  constructor(g) { this.g = g; this.stats = { blows: 0, killed: 0, thrown: 0, knocked: 0 }; this.reset(); }
  reset() { this.blows = new Map(); this.stunT = 0; this.hurtSeen = 0; }

  /** After the cars have moved (vehicles.js). */
  update(dt) {
    const g = this.g; this.stunT -= dt;
    for (const c of g.cars) {
      if (c.impact > 3 && !this.blows.has(c) && c.driver && !c.spec.bike && !c.spec.tracked && c.vx0 !== undefined) this.blows.set(c, { t: 0, vx: c.vx0, vz: c.vz0, by: c.impactKind === 'car' ? c.impactWith : null });
      if (c.rolling && c.driver && c.driver !== 'held' && !c.spec.bike) this.rollover(c);
    }
    for (const [c, b] of this.blows) if ((b.t += dt) >= WINDOW) { this.blows.delete(c); if (c.driver && c.driver !== 'held') this.judge(c, b); }
    this.onFoot(dt); this.aftermath();
  }
  /** The crash is over for the car. For the man in it? */
  judge(c, b) {
    const s = Math.sin(c.heading), k = Math.cos(c.heading), dx = b.vx - c.vx, dz = b.vz - c.vz, f = dx * s + dz * k, l = dx * k - dz * s, q = injury(f, l); if (q.dv < 5) return; this.stats.blows++;
    const D = Damage.of(c), way = this.wayOut(c, D, f, l); if (way && Math.random() < way.p) return this.throwOut(c, { vx: b.vx, vz: b.vz, way: way.name, dv: q.dv, by: b.by });
    this.hurt(c, q, b.by);
  }
  /** By which opening he would leave the car, thrown at (f, l). */
  wayOut(c, D, f, l) {
    const open = OPEN.has(c.model), glass = open || D?.gone.get('windscreen') === 'gone', door = c.door && (c.door.off || c.door.sprung);
    if (f > 9 && f > Math.abs(l) && glass) return { name: 'front', p: clamp((f - 9) / 12, 0, 0.85) }; if (l > 7 && l > Math.abs(f) && door) return { name: 'left', p: clamp((l - 5) / 12, 0, 0.7) }; return null;
  }
  /** Going over: each half turn may throw him out, if there is something open. */
  rollover(c) {
    const R = c.rolling, n = Math.floor(Math.abs(R.turned || 0) / Math.PI); if (n < 1 || n === R.thrown) return; R.thrown = n; const D = Damage.of(c), open = OPEN.has(c.model), door = c.door && (c.door.off || c.door.sprung), glass = D?.gone.get('windscreen') === 'gone' || [...(D?.gone.entries() || [])].some(([w, s]) => w.startsWith('left') && s === 'gone');
    if (c.speed > 2.5 && Math.random() < (open ? 0.6 : door ? 0.45 : glass ? 0.2 : 0)) return this.throwOut(c, { vx: c.vx, vz: c.vz, way: 'over', dv: 9 + c.speed * 0.3 });
    this.hurt(c, { dv: 7 + c.speed * 0.2, dead: Math.random() < (open ? 0.3 : 0.08), harm: rnd(8, 18) });   // (thrown about inside, against the roof)
  }
  /** Is it Calvin's doing? */
  his(c, by) { const mine = this.g.player.inCar; return !!mine && by === mine && c !== mine && !!this.g.ranInto?.(mine, c); }
  hurt(c, q, by) {
    const g = this.g; if (c.driver === 'player') { if (q.harm > 1) g.combat.hurt(q.harm * 0.55); this.stunT = Math.max(this.stunT, clamp((q.dv - 9) * 0.09, 0, 1)); return; }
    c.driverHp = (c.driverHp ?? 100) - q.harm; if (q.dead || c.driverHp <= 0) { this.stats.killed++; const who = c.police ? 'police' : c.army ? 'army' : null, his = this.his(c, by); killDriver(g, c); if (his) harmed(g, c, who, true, c.x, c.z); return; }
    if (q.dv > 8 && c.driver.set) c.driver.set('shaken', clamp(2 + (q.dv - 8) * 0.8, 2, 9));   // (he sits there and has to come to himself first)
  }
  /** Out of the car he goes. */
  throwOut(c, { vx, vz, way, dv, by = null }) {
    const g = this.g, mine = c.driver === 'player', seat = c.seat, body = seat?.children[0]; if (!body) return this.hurt(c, { dv, harm: Math.max(0, dv - 5) ** 1.35 * 2, dead: false }, by); this.stats.thrown++;
    if (mine) g.driveby.release(); const at = g.ejected.seatAt(c), look = seat.userData.look || 'civ0', h = mine ? g.player.human : createHuman(look, 1), s = Math.sin(c.heading), k = Math.cos(c.heading), v = Math.hypot(vx, vz) || 1; if (mine) h.setLevel(0); else g.scene.add(h.group); drivePose(h);
    const up = way === 'front' ? 0.22 : 0.1; h.group.visible = true; h.group.position.set(at.x, ground.y(at.x, at.z) + at.y + up - HIP * (h.group.scale.y || 1), at.z); h.group.rotation.set(0, c.heading, 0);
    // the glass and the dashboard take some of his speed; the edge of the scuttle lifts him
    const keep = Math.max(0.55, 1 - 2.6 / v), side = way === 'left' ? 1.5 : way === 'over' ? rnd(-3, 3) : 0, dead = !mine && (Math.random() < 1 / (1 + Math.exp((15 - dv) / 2.2)) || look.startsWith('police'));
    const death = g.deaths.start(h, { x: at.x, z: at.z, heading: c.heading, lethal: dead, fall: 'thrown', or: 'rideTumble', from: { car: c, way }, side: 1, hips: at.y, speed: v, carry: 0.9, lie: mine ? rnd(3.6, 4.2) : rnd(5, 7), solid: true, car: c, vx: vx * keep + side * k, vy: way === 'front' ? 1.6 + dv * 0.07 : 1.8, vz: vz * keep - side * s, info: { kind: 'ride', power: clamp(dv / 15, 0.5, 1.4), dx: vx / v, dz: vz / v } });
    if (g.fx) for (let i = 0; i < 2; i++) g.fx.hit(at.x + s * 0.7, ground.y(at.x, at.z) + at.y + 0.45, at.z + k * 0.7, { x: vx / v, y: 0.2, z: vz / v }, 0.8, false);
    if (mine) {
      const p = g.player; c.driver = null; c.throttle = 0; c.auto = true; c.gear = 1; p.inCar = null; p.mesh.visible = true; p.heading = c.heading; p.x = death.bx; p.z = death.bz; g.rig.snap({ heading: p.heading, inCar: false }); g.dying = { t: 0, thrown: true, death }; this.hurtSeen = 0; g.combat.hurt(6 + Math.max(0, dv - 5) ** 1.35 * 1.15);
    } else { const who = c.police ? 'police' : c.army ? 'army' : null, his = this.his(c, by); killDriver(g, c); c.slumped = false; body.rotation.x = 0; c.seatHide = Infinity; g.riders.list.push({ h, death, car: c, dead, look, age: 0, own: false, crashed: true }); if (dead) { this.stats.killed++; if (his) harmed(g, c, who, true, at.x, at.z); } }
    return death;
  }
  /** What he runs into on his way hurts too: a wall at 10 m/s is no softer than a windscreen. */
  aftermath() {
    const g = this.g, d = g.dying?.thrown ? g.dying.death : null; if (d?.phys) { if (d !== this.of) { this.of = d; this.hurtSeen = d.crashFrom ?? 6; } if (d.hurt > this.hurtSeen) { g.combat.hurt((d.hurt - this.hurtSeen) * 2.1); this.hurtSeen = d.hurt; } }
    for (const e of g.riders.list) if (e.crashed && !e.dead && e.death.phys && !e.death.rise && e.death.hurt > (e.seen || 9)) { e.seen = e.death.hurt; if (Math.random() < 1 / (1 + Math.exp((17 - e.seen) / 2))) { e.dead = true; e.death.relapse(); this.stats.killed++; } }
  }
  /** Calvin on foot, and a car that comes at him: a touch makes him stagger, a real blow takes his legs away. */
  onFoot(dt) {
    const g = this.g, p = g.player; this.bumpT = (this.bumpT || 0) - dt; if (p.inCar || g.dying || g.aircraft?.pilot || g.combat.takedown?.on) return;
    for (const c of g.cars) {
      if (c.speed < 1.8 || Math.abs(c.x - p.x) > 7 || Math.abs(c.z - p.z) > 7) continue; const d = carPush(p.x, p.z, c, 0.4); if (!d) continue; const s = Math.sin(c.heading), k = Math.cos(c.heading), z = (p.x - c.x) * s + (p.z - c.z) * k; if (p.y > topOf(c, z) - 0.25) continue;
      const l = Math.hypot(d[0], d[1]) || 1, nx = d[0] / l, nz = d[1] / l, w = c.yaw || 0, vx = c.vx + w * (p.z - c.z), vz = c.vz - w * (p.x - c.x), hit = (vx - (p.vx || 0)) * nx + (vz - (p.vz || 0)) * nz; if (hit < 1.7) continue;
      if (hit < 3.4) { if (this.bumpT <= 0) { this.bumpT = 1; g.combat.hurt(hit * 1.6, c); if (!g.sound.impacts?.stagger(p.x, ground.y(p.x, p.z) + 0.2, p.z)) g.sound.thud?.(0.35); } continue; }
      this.knockDown(c, hit, vx, vz); return;
    }
  }
  knockDown(c, hit, vx, vz) {
    const g = this.g, p = g.player, v = Math.hypot(vx, vz) || 1; this.stats.knocked++; p.walk?.drop?.(); p.walk = null; p.human.setLevel(0); p.sync();
    const death = g.deaths.start(p.human, { x: p.x, z: p.z, heading: p.heading, lethal: false, lie: 3.5 + hit * 0.04, solid: true, info: { kind: 'car', power: clamp(hit / 11, 0.35, 1.5), dx: vx / v, dz: vz / v, own: [p.vx || 0, p.vy || 0, p.vz || 0], speed: hit } }); death.crashFrom = hit + 1.5;
    p.y = 0; p.vy = 0; p.speed = 0; p.vx = p.vz = 0; p.crouching = false; g.dying = { t: 0, thrown: true, death }; g.combat.lastHit = { dx: vx / v, dz: vz / v, power: clamp(hit / 10, 0.4, 1.5) }; g.combat.hurt(Math.max(0, hit - 2) ** 1.5 * 1.25); if (!g.sound.impacts?.runOver(p.x, ground.y(p.x, p.z), p.z, hit)) g.sound.thud?.(clamp(hit / 9, 0.4, 1.2)); return death;
  }
  /** His feet go from under him (a fall from too high, a car that drives off with him on its roof): a body with the speed `v` he had. */
  tumble(v, harm) {
    const g = this.g, p = g.player; if (g.dying || p.inCar) return null; const n = Math.hypot(v[0], v[2]) || 1; p.human.setLevel(0); p.sync(); const death = g.deaths.start(p.human, { x: p.x, z: p.z, heading: p.heading, lethal: false, fall: 'thrown', or: 'sit', vx: v[0], vy: v[1], vz: v[2], lie: 3.6, solid: true, info: { kind: 'ride', power: 0.5, dx: v[0] / n, dz: v[2] / n } }); death.crashFrom = 8;
    p.y = 0; p.vy = 0; p.air = false; p.speed = 0; p.vx = p.vz = 0; p.crouching = false; g.dying = { t: 0, thrown: true, death }; if (harm > 0) g.combat.hurt(harm); return death;
  }
  /** Out of a car that lies on its side or its roof: through the window that is left, on hands and knees. */
  crawlOut(c) {
    const g = this.g, p = g.player, s = Math.sin(c.heading), k = Math.cos(c.heading), hit = (x, z) => ground.blocked(x, z) || g.grid?.pointIn(x, z) || g.cars.some((o) => o !== c && Math.abs(o.x - x) < 7 && Math.abs(o.z - z) < 7 && carPush(x, z, o, 0.5)); let at = null;
    for (const [l, f] of [[1.75, 0], [-1.75, 0], [2.2, 0.6], [-2.2, 0.6], [0, c.spec.len / 2 + 0.9], [0, -c.spec.len / 2 - 0.9]]) { const x = c.x + k * l + s * f, z = c.z - s * l + k * f; if (!hit(x, z)) { at = { x, z, h: Math.atan2(x - c.x, z - c.z) }; break; } } if (!at) return false;
    g.driveby.release(); p.human.setLevel(0); const make = g.deaths.crawl(p.human, at.x, at.z, at.h); if (!make) return false; c.driver = null; c.throttle = 0; c.auto = true; c.gear = 1; p.inCar = null; p.mesh.visible = true; p.heading = at.h; p.x = at.x; p.z = at.z; p.speed = 0; g.rig.snap({ heading: p.heading, inCar: false }); g.dying = { t: 0, thrown: true, death: make }; return true;
  }
}
