// The police on wheels: the patrol cars, and the army's vehicles once it is in. What each of them does comes from the wanted level (wanted.js) and the
// table of what each star brings (wantedconfig.js RESPONSE). Nobody here is told where the player is: a car acts on what it sees itself, or on `known`,
// where he was last seen or reported, which all of them share by radio.
//   patrol   nobody wanted, or not one of the cars sent: on its beat
//   pursue   they have him: the nearest go after him, the ones behind cut off the road ahead; near and in view, a car drives straight at its place round him
//   search   they lost him: the first go to where he was last known, the others spread out round it, further as time goes by
//   block    parked across the road ahead of him
import { RESPONSE, ARREST } from './wantedconfig.js';
import { clamp, dist } from './util.js';

const TURN = 2.399963;          // (the golden angle: one search point after another spreads all round, never twice the same way)
const CLOSE = 48, CLOSE_ARMY = 80;   // this near and in view, straight at him instead of by the streets
const STAND = { tank: 34, truck: 11, jeep: 11 };

export class Police {
  constructor() { this.cops = []; this.turn = 0; this.rolesT = 0; this.blockT = 0; }
  add(car, driver) { const u = { car, driver, state: 'patrol', role: null, sees: false, aware: 0, goT: 0, spot: null, spotT: 0, blockT: 0 }; this.cops.push(u); return u; }
  remove(car) { this.cops = this.cops.filter((c) => c.car !== car); }
  reset() { this.blockT = 0; for (const u of this.cops) { u.role = null; u.aware = 0; u.sees = false; this.free(u); } }
  /** Patrol cars that can still drive (not the army). */
  get cars() { let n = 0; for (const u of this.cops) if (!u.car.army) n++; return n; }

  update(dt, g, P) {
    const W = g.wanted, R = W.response, K = W.known;
    for (const u of this.cops) if (u.car.health <= 0) { u.car.siren = false; u.driver.chase = null; u.out = true; }   // a wreck is nobody's patrol car any more: another is sent
    if (this.cops.some((u) => u.out)) this.cops = this.cops.filter((u) => !u.out);

    for (const u of this.cops) W.look(u, u.car.army ? 'army' : 'car', u.car.x, u.car.z, u.car.heading, P, dt);
    if ((this.rolesT -= dt) <= 0) { this.rolesT = 0.8; this.roles(W, R, K); }
    this.roadblock(dt, g, W, R, K, P);

    for (const u of this.cops) {
      const c = u.car, d = dist(P.x, P.z, c.x, c.z), dk = dist(K.x, K.z, c.x, c.z), was = u.state;
      u.state = !u.role || !W.level ? 'patrol' : u.role === 'block' ? 'block' : W.state === 'pursuit' ? 'pursue' : 'search';
      if (was !== u.state) { u.goT = 0; u.spot = null; }
      const drv = u.driver, chased = !!drv.chase; drv.chase = null; drv.urgent = false;
      if (u.state === 'pursue') this.pursue(u, dt, g, P, R, K, d, dk);
      else if (u.state === 'search') this.search(u, dt, g, W, R, K, dk);
      else if (u.state === 'patrol') { drv.cruise = 11; if (was !== 'patrol') drv.clearGoal(); }
      if (chased && !drv.chase) { drv.resync(); u.goT = 0; }
      c.siren = u.state === 'pursue' || u.state === 'block' || (u.state === 'search' && W.level >= 2 && !W.arrived);   // (they come with the siren on, and look about without it)
      if (u.state !== 'patrol') { W.arrive(c.x, c.z); if (!c.army) W.arrestBy(u, d, ARREST.car, P); }
    }
  }

  /** Who goes after him: the nearest `after` patrol cars (and all of the army's); of those, the first two follow and the rest cut him off, if this level does that. */
  roles(W, R, K) {
    if (!W.level) { for (const u of this.cops) if (u.role) { this.free(u); u.role = null; } return; }
    const list = this.cops.filter((u) => u.role !== 'block').sort((a, b) => dist(a.car.x, a.car.z, K.x, K.z) - dist(b.car.x, b.car.z, K.x, K.z));
    let n = 0, cars = 0;
    for (const u of list) {
      const go = u.car.army ? !!R.army : cars++ < R.after;
      if (!go) { u.role = null; continue; }
      u.rank = n++; u.role = R.intercept && u.rank >= 2 ? 'cut' : 'follow';
    }
  }

  pursue(u, dt, g, P, R, K, d, dk) {
    const c = u.car, drv = u.driver, army = !!c.army, fast = Math.hypot(K.vx, K.vz);
    drv.cruise = army ? Math.min(R.speed, 24) : R.speed; drv.urgent = true;
    if (u.sees && d < (army ? CLOSE_ARMY : CLOSE)) { // near and in view: straight to its place
      const car = g.player.inCar, moving = car && fast > 5; let x = P.x, z = P.z, stand = army ? STAND[c.armyKind] ?? 11 : 3;
      if (moving && !army) {
        const fx = K.vx / fast, fz = K.vz / fast;
        if (R.box && (u.rank === 1 || u.rank === 2)) { const s = u.rank === 1 ? 1 : -1, a = clamp(fast * 0.7, 6, 14); x += fx * a + fz * 3.4 * s; z += fz * a - fx * 3.4 * s; stand = -2; }   // alongside and ahead: he is boxed in
        else if (u.rank < R.ram) stand = -3;                                                                                                       // into the back of him
      }
      drv.chase = { x, z, standoff: stand, speed: P.speed, car: moving && stand < 0 ? car : null }; if (car && !drv.chase.car && d < 14) drv.chase.car = car;
      return;
    }
    if ((u.goT -= dt) > 0) return;
    u.goT = 1 + Math.random() * 0.4;
    let x = K.x, z = K.z;
    if (u.role === 'cut' && fast > 6 && dk > 40) { const t = Math.min(R.intercept, 150 / fast); x += K.vx * t; z += K.vz * t; }   // where he will be, if he goes on like this
    else { x += K.vx; z += K.vz; }
    drv.setGoal(g.graph.nearest(x, z));
  }

  search(u, dt, g, W, R, K, dk) {
    const drv = u.driver, c = u.car;
    u.spotT -= dt;
    if (!u.spot || u.spotT <= 0 || dist(c.x, c.z, u.spot.x, u.spot.z) < 16 || u.spot.age > K.age + 0.5) {   // (looked there, cannot get there, or there is fresher word of him)
      const first = !u.spot || u.spot.age > K.age + 0.5;
      u.spot = first && u.rank < 2 ? { x: K.x, z: K.z } : this.place(W, 0.45 + Math.random() * 0.55);
      u.spot.age = K.age; u.spotT = first ? 25 : 13;
      drv.setGoal(g.graph.nearest(u.spot.x, u.spot.z));
    }
    u.spot.age = Math.max(u.spot.age, K.age);
    drv.cruise = dk > 90 ? R.speed * 0.85 : 13; drv.urgent = dk > 90;
  }
  /** The next place to look: `k` (0..1) of the way out to the edge of the search. */
  place(W, k) { const a = this.turn++ * TURN, r = W.radius * k; return { x: W.known.x + Math.sin(a) * r, z: W.known.z + Math.cos(a) * r }; }

  /** Two patrol cars nose to tail across a street ahead of him, put there where he cannot see it. Once he is past it, or off that road, they join in. */
  roadblock(dt, g, W, R, K, P) {
    const fast = Math.hypot(K.vx, K.vz);
    for (const u of this.cops) if (u.role === 'block') {
      u.blockT -= dt; const c = u.car, ahead = (c.x - P.x) * K.vx + (c.z - P.z) * K.vz > 0 || fast < 2, d = dist(c.x, c.z, P.x, P.z);
      if (W.state !== 'pursuit' || !R.block || u.blockT <= 0 || (!ahead && d > 18) || d > 320) { this.free(u); u.role = 'follow'; u.rank = 9; }
    }
    this.blockT -= dt;
    if (!R.block || this.blockT > 0 || W.state !== 'pursuit' || !g.player.inCar || fast < 10) return;
    this.blockT = 1.5;                                               // (no good street just now: look again soon)
    const fx = K.vx / fast, fz = K.vz / fast, N = g.graph.nodes, E = g.graph.edgesNear(K.x + fx * 170, K.z + fz * 170, 0, 70, this.edges ??= []);
    for (const [a, b] of E) {
      const A = N[a], B = N[b], len = Math.hypot(B.x - A.x, B.z - A.z) || 1, dx = (B.x - A.x) / len, dz = (B.z - A.z) / len, x = (A.x + B.x) / 2, z = (A.z + B.z) / 2, w = g.graph.width(a, b);
      if (len < 18 || w > 20 || Math.abs(dx * fx + dz * fz) < 0.75 || dist(x, z, P.x, P.z) < 110 || !g.unseen(x, z) || g.cars.some((c) => dist(c.x, c.z, x, z) < 13)) continue;
      for (const s of [-1, 1]) {
        const { car } = g.spawnAI({ model: 'police', cruise: 11, from: a, to: b, t: 0.5 }), u = this.cops.at(-1), off = Math.min(w * 0.25, 3.6) * s;
        car.place(x - dz * off + dx * s * 0.8, z + dx * off + dz * s * 0.8, Math.atan2(dx, dz) + Math.PI / 2);
        car.traffic = true; u.role = 'block'; u.state = 'block'; u.blockT = 30; u.driver.waitT = 1e6;
      }
      this.blockT = R.block; W.emit('roadblock', { x, z });
      return;
    }
  }
  /** Back at the wheel: whatever it was waiting for is over. */
  free(u) { if (u.role === 'block') { u.driver.waitT = 0; u.driver.resync(); } }
}
