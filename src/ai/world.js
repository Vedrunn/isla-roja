// What everybody in the city shares: where things are (a grid of the cars and the people, made afresh every step), what has just happened (the events), the clock the
// AI runs on, and how finely each of them is worked out (near the player in full, further off in outline).
//
// Nobody asks the player object anything here: he is a car or a pedestrian among the others. The police know of him only through wanted.js.
import { RoadNet } from './roadnet.js';
import { Traffic } from './traffic.js';

const CELL = 24;
/** How often one thinks (seconds between two decisions; the steering and the pedals follow every frame), by its distance from the player. */
export const LOD = [{ to: 60, think: 0.07 }, { to: 110, think: 0.14 }, { to: Infinity, think: 0.28 }];
/** How far an event reaches (m) and how long it stays news (s). */
export const EVENTS = {
  gunfire:   { reach: 60,  life: 5 },
  explosion: { reach: 110, life: 8 },
  crash:     { reach: 32,  life: 7 },
  body:      { reach: 16,  life: 6 },
  assault:   { reach: 22,  life: 4 },
  danger:    { reach: 18,  life: 2 },   // a car driven at people, or through them
};

class Hash {
  constructor() { this.cells = new Map(); this.used = []; }
  clear() { for (const c of this.used) c.length = 0; this.used.length = 0; }
  add(o) { const k = Math.floor(o.x / CELL) * 65536 + Math.floor(o.z / CELL); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = [])); if (!c.length) this.used.push(c); c.push(o); }
  /** Everything within about `r` of (x, z), into `out` (by whole cells: the caller measures). */
  near(x, z, r, out) {
    out.length = 0; const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const c = this.cells.get(i * 65536 + j); if (c) for (let q = 0; q < c.length; q++) out.push(c[q]); }
    return out;
  }
}

export class AIWorld {
  constructor(g) {
    this.g = g; this.time = 0; this.tick = 0; this.net = new RoadNet(g.graph, g.city.signs?.signs || []); this.traffic = new Traffic(this);
    this.carHash = new Hash(); this.pedHash = new Hash(); this.events = []; this.eventId = 0;
    this.cars = []; this.sirens = []; this.peds = []; this.playerOnFoot = null; this.playerCar = null; this.px = 0; this.pz = 0;
    g.graph.ai = this;   // (a driver is given the street graph, and finds the rest through it)
    this.counts = {}; this.log = []; this.debug = null;
  }
  /** Once a step, before anybody thinks. `peds`: everybody on foot; `onFoot`: the player, if he is. */
  begin(dt, cars, peds, onFoot, px, pz) {
    this.time += dt; this.tick++; this.cars = cars; this.peds = peds; this.playerOnFoot = onFoot; this.px = px; this.pz = pz;
    this.carHash.clear(); this.sirens.length = 0; this.playerCar = null;
    for (const c of cars) { this.carHash.add(c); if (c.driver === 'player') this.playerCar = c; c.stood = Math.abs(c.vx) + Math.abs(c.vz) < 0.5 ? (c.stood || 0) + dt : 0; if (c.siren && c.driver) this.sirens.push(c); }
    this.pedHash.clear(); for (const p of peds) { if (p.b === null) continue; this.track(p, dt); this.pedHash.add(p); }
    if (onFoot) { this.track(onFoot, dt); this.pedHash.add(onFoot); }
    if (this.events.length) this.events = this.events.filter((e) => this.time - e.t < EVENTS[e.type].life);
    this.net.tick(dt); this.traffic.tick(dt);
  }
  /** How fast somebody on foot is really going (his figure is moved about by several hands: a fall, a scuffle, a car): p.wx, p.wz (m/s). */
  track(p, dt) {
    const was = p._at || (p._at = { x: p.x, z: p.z }), k = dt > 0 ? Math.min(1, dt * 8) : 0, dx = p.x - was.x, dz = p.z - was.z;
    if (dt > 0) { const far = dx * dx + dz * dz > 4; p.wx = far ? 0 : (p.wx || 0) + (dx / dt - (p.wx || 0)) * k; p.wz = far ? 0 : (p.wz || 0) + (dz / dt - (p.wz || 0)) * k; }
    was.x = p.x; was.z = p.z;
  }
  carsNear(x, z, r, out) { return this.carHash.near(x, z, r, out); }
  pedsNear(x, z, r, out) { return this.pedHash.near(x, z, r, out); }
  /** Seconds between two decisions for somebody at (x, z). */
  pace(x, z) { const d = Math.max(Math.abs(x - this.px), Math.abs(z - this.pz)); return (d < LOD[0].to ? LOD[0] : d < LOD[1].to ? LOD[1] : LOD[2]).think; }

  /** Is there room to put a car on the road at (x, z): nobody there, and nobody who would be there in the next three seconds? */
  room(x, z) {
    for (const c of this.g.cars) { const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz); if (d < (c.driver ? 17 : 8)) return false; if (c.driver && d < 17 + c.speed * 3 && (dx * c.vx + dz * c.vz) / d > c.speed * 0.8) return false; }
    for (const p of this.peds) if (Math.abs(p.x - x) < 16 && Math.abs(p.z - z) < 16 && (p.mode === 'cross' || p.mode === 'dodge') && !p.dead) return false;   // (nor in front of somebody who is crossing)
    return true;
  }

  /** Something has happened at (x, z). The same thing at the same place within half a second is one event. `by`: whoever did it. */
  emit(type, x, z, by = null, power = 1) {
    for (const e of this.events) if (e.type === type && this.time - e.t < 0.5 && Math.abs(e.x - x) + Math.abs(e.z - z) < 12) { e.x = x; e.z = z; e.power = Math.max(e.power, power); return e; }
    const e = { id: ++this.eventId, type, x, z, by, power, t: this.time, reach: EVENTS[type].reach * (0.6 + 0.4 * power) }; this.events.push(e); this.note(type); return e;
  }
  /** The worst thing that has happened near (x, z) since event number `since`, or null. */
  news(x, z, since) {
    let best = null, bv = 0;
    for (const e of this.events) { if (e.id <= since) continue; const d = Math.hypot(e.x - x, e.z - z); if (d > e.reach) continue; const v = (e.type === 'explosion' ? 4 : e.type === 'gunfire' ? 3 : e.type === 'danger' || e.type === 'assault' ? 2 : 1) - d / e.reach; if (v > bv) { bv = v; best = e; } }
    return best;
  }
  /** Counts what the AI does, for the tests and the overlay (debug.js). */
  note(what, who = null) { this.counts[what] = (this.counts[what] || 0) + 1; if (this.debug) { this.log.push(`${this.time.toFixed(1)} ${who ? `#${who.id} ` : ''}${what}`); if (this.log.length > 200) this.log.shift(); } }
}
