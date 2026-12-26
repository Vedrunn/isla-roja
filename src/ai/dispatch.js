// The radio: how the police share the work out, so that no two cars do the same thing. It knows what wanted.js knows (`known`: where he was last seen, and which way he was going), where
// the units are, and the streets. Never where he really is.
//   order       who is nearest, by the time it takes to drive there; whoever is on the job already keeps it unless another is a good deal nearer
//   intercept   a junction he may come through, which this car can reach before him, and which no other car is making for
//   beat        the next street to search: one he can have got to by now, that nobody has looked into lately and no other car is on its way to
//   attend      an accident or a body in the street, when nobody is wanted: the nearest car goes, and one is enough
import { dist } from '../util.js';

const PACE = 13, HURRY = 17;      // what a patrol car averages through the town, and with the siren on (m/s), for guessing who gets there first
const AGAIN = 14;                 // a street that was looked into this long ago is worth another look (s)

export class Dispatch {
  constructor() { this.at = null; this.atT = 0; this.heard = 0; this.calmT = 0; }
  get w() { return this.g.aiw; }
  tick(dt, g, W, units) {
    this.g = g; const w = g.aiw, net = w.net, K = W.known; this.calmT = W.level ? 0 : this.calmT + dt;
    if ((this.atT -= dt) <= 0) { this.atT = 0.4; const fast = Math.hypot(K.vx, K.vz); this.at = W.level ? net.near(K.x, K.z, fast > 2 ? Math.atan2(K.vx, K.vz) : null, 70) : null; }
    for (const u of units) { const r = u.driver.segs?.[0]?.road; if (r) r.seenT = r.twin.seenT = w.time; }   // (this street has been looked into)
    // accidents
    if (w.eventId > this.heard) { for (const e of w.events) if (e.id > this.heard && this.calmT > 20 && (e.type === 'body' || e.type === 'explosion' || (e.type === 'crash' && e.power > 0.75))) this.attend(e, units); this.heard = w.eventId; }
  }
  attend(e, units) {
    if (units.some((u) => u.task && dist(u.task.x, u.task.z, e.x, e.z) < 45)) return;   // (somebody is dealing with it)
    let best = null, bd = 230; for (const u of units) { if (u.car.army || u.task || u.role) continue; const d = dist(u.car.x, u.car.z, e.x, e.z); if (d < bd) { bd = d; best = u; } }
    if (best) { best.task = { x: e.x, z: e.z, t: 0, there: 0 }; this.w.note('attends', best.driver); }
  }
  /** Seconds unit `u` would need to (x, z), about. */
  eta(u, x, z) { return (dist(u.car.x, u.car.z, x, z) * 1.3) / (u.driver.urgent || u.car.siren ? HURRY : PACE); }
  order(units, K) { const v = (u) => this.eta(u, K.x, K.z) - (u.role ? 2.5 : 0) - (u.rank ?? 9) * -0.3; return units.map((u) => [v(u), u]).sort((a, b) => a[0] - b[0]).map((q) => q[1]); }

  /** The junction where unit `u` waits for him: { x, z, j }, or null. `fast`: his speed, `most`: how many seconds ahead. */
  intercept(u, units, fast, most) {
    if (!this.at) return null; const list = this.w.net.reach(this.at.road, this.at.s, Math.max(fast, 7), most); let best = null, bv = -Infinity;
    for (const c of list) {
      if (c.t < 2 || c.j.dead) continue; const mine = this.eta(u, c.j.x, c.j.z); if (mine > c.t + 1.5) continue;       // (he would be gone)
      let v = -c.t * 0.5 - mine * 0.35 + (u.cut?.j === c.j ? 3 : 0), taken = false;
      for (const o of units) if (o !== u && o.cut) { if (dist(o.cut.x, o.cut.z, c.j.x, c.j.z) < 30) taken = true; else if (o.cut.first === c.first) v -= 3; }   // (another car has that one; and rather another way out than a second car on the same)
      if (!taken && v > bv) { bv = v; best = { x: c.j.x, z: c.j.z, j: c.j, first: c.first }; }
    }
    return best;
  }
  /** The street unit `u` looks into next: { x, z, road }, or null. */
  beat(u, units, W, onFoot) {
    if (!this.at) return null; const w = this.w, K = W.known, list = w.net.reach(this.at.road, this.at.s, onFoot ? 3.6 : 11, Math.min(40, K.age + 10)); let best = null, bv = -Infinity;
    for (const c of list) for (const r of c.j.out) {
      const m = r.mid, i = m.n >> 1, x = m.x[i], z = m.z[i], far = dist(x, z, K.x, K.z); if (far > W.radius || w.time - r.seenT < AGAIN || units.some((o) => o !== u && (o.spot?.road === r || o.spot?.road === r.twin))) continue;
      const v = -this.eta(u, x, z) - far * 0.025 + Math.min(4, (w.time - r.seenT) / 15) + ((u.driver.id * 0.618 + r.i * 0.37) % 1) * 3; if (v > bv) { bv = v; best = { x, z, road: r }; }
    }
    return best;
  }
}
