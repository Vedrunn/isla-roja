// Who goes first at a junction. Every driver who comes up to one says which turn he means to take (his indicator says it too) and how far off he is; may() tells him whether the
// way is his. The rules, in order:
//   whoever is in the junction already finishes · a siren goes before everybody · the road that gives way waits for the one that does not (STOP, CEDA EL PASO) ·
//   a left turn waits for what comes the other way · otherwise the one from the right goes first · and of those standing at their lines, the one who has stood longest
// He who has to wait may still go when he would be clear of the other's path before the other gets there, with a margin that is his own (personality.js). A driver who has the
// way but stands (for people on a crossing, for a full street beyond) holds nobody up. Nobody drives into a junction he cannot leave.
export class Traffic {
  constructor(w) { this.w = w; this.t = 0; }
  tick(dt) { this.t += dt; }

  /** Driver `d` is coming up to junction `j` to take `turn`: `far` metres to his line, at `v` m/s. Said again at every decision. */
  announce(d, turn, far, v) {
    const j = turn.j; let u = d.pass;
    if (!u || u.j !== j || u.turn !== turn) { this.leave(d); if (j.users.length) j.users = j.users.filter((q) => this.t - q.seen < 3);   // (and forget those who were taken off the road)
      u = d.pass = { d, j, turn, far, v, inside: false, s: 0, at: null, stopped: false, go: false, since: this.t }; j.users.push(u); }
    u.far = far; u.v = v; if (v < 0.5 && far < 5) { if (u.at === null) u.at = this.t; } else if (v > 2) u.at = null;
    u.seen = this.t; return u;
  }
  /** He is in the junction, `s` metres along his turn. */
  inside(d, s) { const u = d.pass; if (u) { u.inside = true; u.s = s; u.seen = this.t; u.v = Math.max(0, d.car.vF); } }
  leave(d) { const u = d.pass; if (!u) return; d.pass = null; const l = u.j.users, i = l.indexOf(u); if (i >= 0) l.splice(i, 1); }

  /** Does `a` go before `b`? */
  first(a, b) {
    const A = a.d, B = b.d; if (A.siren !== B.siren) return A.siren;
    const sa = a.at !== null, sb = b.at !== null;
    if (sa && sb) return a.at !== b.at ? a.at < b.at : A.id < B.id;    // (both standing: first come, first served, whatever the signs say)
    if (a.turn.a.give !== b.turn.a.give) return a.turn.a.give < b.turn.a.give;
    const p = a.turn.a.mid, q = b.turn.a.mid, n = p.n - 1, m = q.n - 1, ax = p.x[n] - p.x[n - 1], az = p.z[n] - p.z[n - 1], bx = q.x[m] - q.x[m - 1], bz = q.z[m] - q.z[m - 1], l = Math.hypot(ax, az) * Math.hypot(bx, bz) || 1, cos = (ax * bx + az * bz) / l, sin = (ax * bz - az * bx) / l;
    if (cos < -0.7) { const la = a.turn.kind === 'left' || a.turn.kind === 'back', lb = b.turn.kind === 'left' || b.turn.kind === 'back'; if (la !== lb) return lb; }
    else if (Math.abs(sin) > 0.3) return sin > 0;                      // (b drives towards my right: he comes from my left, and waits)
    return a.since !== b.since ? a.since < b.since : A.id < B.id;
  }

  /**
   * May `d` drive into the junction now? Returns null (yes) or the user he waits for. `margin`: the seconds he wants between himself and the next car.
   */
  may(d, margin) {
    const me = d.pass, j = me.j, net = this.w.net, long = d.car.spec.len / 2, v = Math.max(me.v, 0), acc = d.P.accel;
    /** Seconds until he has gone `s` metres from where he is, setting off now. */
    const when = (s) => { const top = Math.max(v, d.siren ? 9 : 6), u = (top - v) / acc, su = ((v + top) / 2) * u; return s < su ? (Math.sqrt(v * v + 2 * acc * s) - v) / acc : u + (s - su) / top; };
    for (const u of j.users) {
      if (u === me || this.t - u.seen > 1) continue;                    // (one who has said nothing for a while is gone)
      const c = net.meets(me.turn, u.turn); if (!c) continue;
      const ulong = u.d.car.spec.len / 2, tin = when(me.far + long + c.a0 - 1), tout = when(me.far + long + c.a1 + long + 1);
      if (u.inside) {
        const left = c.b1 + ulong + 1 - u.s; if (left <= 0) continue;    // (he is past it)
        const t = left / Math.max(u.v, 1.2); if (u.v > 1.5 && t + 0.3 < tin) continue;   // (he will be, by the time I get there)
        return u;
      }
      const uv = u.v, stops = (uv * uv) / 8;
      if (this.first(me, u)) { if (!u.go || uv < 1 || stops < u.far + 1) continue; }   // (mine, unless he cannot stop any more)
      if (u.at !== null && !u.go && this.t - u.at > 1.2 && u.hold !== me) continue;    // (it is his, but he stands there for somebody else)
      const arr = u.at !== null ? 0.6 : (u.far + ulong + c.b0 - 1) / Math.max(uv, 2);
      if (tout + margin < arr) continue;                               // (I am through before he comes)
      const past = u.at !== null ? Infinity : (u.far + ulong + c.b1 + ulong) / Math.max(uv, 2); if (past + 0.4 < tin) continue;   // (he is through before I come)
      return u;
    }
    return null;
  }
}
