// The AI in staged situations, in the running game. In the browser console, on a freshly loaded page:
//   const A = await (await import('/tests/ai-harness.js')).boot();
//   await (await import('/tests/ai-scenarios.js')).run(A)            (or run(A, 'zebra') for the ones whose name has that word; the last argument is the seed)
// Every one sets the scene on real streets, lets the game run and checks what came of it. `notes` tells what happened, for tuning.
const ok = (v, what) => { if (!v) throw new Error(what); };
const DT = 1 / 30, breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });

export const stage = (A) => {
  const { G, T } = A, w = G.aiw, net = w.net, S = { cars: [], t: 0, last: 0, log: [], past: new Map() }, everybody = G.peds.list;
  /** An empty town round (x, z): no cars that drive, the player on the pavement 30 m off. */
  S.clear = (x, z, people = false) => {
    T.stop(); T.clear(); if (G.player.inCar) { G.player.inCar.driver = null; G.player.inCar = null; } for (const a of [...G.ais]) G.removeAI(a.car); for (const c of [...G.cars]) if (c.staged) { c.remove(G.scene); G.cars = G.cars.filter((o) => o !== c); }
    Object.defineProperty(G.gfx, 'traffic', { configurable: true, get: () => 0 }); for (const c of G.cars) if (!c.driver && Math.hypot(c.x - x, c.z - z) < 120) c.place(c.x + 900, c.z, c.heading);   // (parked cars out of the way)
    const n = w.walks.near(x + 28, z + 28, 60) || w.walks.near(x, z, 90); T.put(n.way.x + n.way.dx * n.s, n.way.z + n.way.dz * n.s); net.blocked.clear(); net.version++; w.events.length = 0; S.cars = []; S.t = 0; w.counts = {};
    if (people) S.somebody(); else { for (const p of everybody) G.peds.leaveKerb(p); G.peds.list = []; } T.run(0.1);
  };
  S.somebody = () => { G.peds.list = everybody; };
  /** One man, on stretch `way` at `s`. */
  S.man = (way, s, o) => { const p = everybody[2]; Object.assign(p, { held: 0, down: false, dead: false, told: false, fleeT: 0, lead: null, cross: null, path: [], heard: w.eventId, vx: 0, vz: 0, crouch: 0, sirenT: 0, chatT: 99, life: (p.life || 0) + 1 }, o); G.peds.enter(p, way, s); if (o.x === undefined) { p.x = way.x + way.dx * s; p.z = way.z + way.dz * s; } p._at = null; p.by = []; G.peds.list = [p]; return p; };
  /** A car on road `r`, `back` metres before its end, at `v` m/s, that will take the roads `plan`. */
  S.car = (r, back, v, plan = [], o = {}) => {
    const { car, ai } = G.spawnAI({ model: o.model || 'sedan', cruise: 11, from: 0, to: G.graph.nodes[0].adj[0].to }); car.staged = true; const l = r.lanes[o.lane ?? 0], at = {}; let s = l.len - back, i = 0; while (i < l.n - 2 && l.s[i + 1] < s) i++;
    const f = (s - l.s[i]) / (l.s[i + 1] - l.s[i] || 1), dx = l.x[i + 1] - l.x[i], dz = l.z[i + 1] - l.z[i], h = Math.atan2(dx, dz); car.place(l.x[i] + dx * f, l.z[i] + dz * f, h); ai.begin(r, o.lane ?? 0, s); ai.plan = [...plan]; ai.roll(v); if (o.P) ai.P = ai.calmP = { ...ai.P, ...o.P }; S.cars.push(car); return ai;
  };
  S.wreck = (r, s, lat = null, heading = null) => { const c = S.car(r, r.len - s, 0).car, d = c.driver; G.ais = G.ais.filter((a) => a !== d); c.driver = null; w.traffic.leave(d); if (lat !== null) { const m = r.mid; let i = 0; while (i < m.n - 2 && m.s[i + 1] < s) i++; const dx = m.x[i + 1] - m.x[i], dz = m.z[i + 1] - m.z[i], q = Math.hypot(dx, dz); c.place(m.x[i] - (dz / q) * lat, m.z[i] + (dx / q) * lat, Math.atan2(dx, dz) + (heading || 0)); } return c; };
  /** Runs `sec` seconds; `each(t)` may return false to stop. Counts the collisions between the staged cars. */
  S.run = async (sec, each) => { S.hits ??= 0; const n = Math.round(sec / DT); for (let i = 0; i < n; i++) { G.combat.health = 100; G.advance(1, DT); S.t += DT; for (const c of G.cars) if (c.impact > 1.2 && c.impactKind === 'car' && c.driver) { S.hits++; if (S.log.length < 3) S.log.push([S.t.toFixed(1), c, c.impactWith].map((q) => q.model ? `${q.model} ${(S.past.get(q) || []).filter((_, k, l) => (l.length - 1 - k) % 6 === 0).join(' < ')}` : q).join(' || ')); }
    if (i % 3 === 0) for (const d of G.ais) { let h = S.past.get(d.car); if (!h) S.past.set(d.car, (h = [])); h.push(`${d.car.x.toFixed(1)},${d.car.z.toFixed(1)} v${d.car.vF.toFixed(1)} a${d.acc.toFixed(1)} ${d.mode} ${d.hold || ''}${d.blocker?.driver?.id !== undefined ? `#${d.blocker.driver.id}` : ''} ${d.pass ? (d.pass.inside ? 'IN' : d.pass.go ? 'go' : 'wait') : ''} ${d.segs[0]?.turn?.kind ?? `road ${(d.segs[0]?.b - d.pos).toFixed(0)}m to ${d.segs[1]?.turn?.kind}`} lat${d.lat.toFixed(1)}/${d.off.toFixed(1)}`); if (h.length > 31) h.shift(); }
    if (each?.(S.t) === false) break; if (performance.now() - S.last > 100) { await breathe(); S.last = performance.now(); } } return S.t; };
  S.done = (d, r) => d.segs[0]?.road === r && d.pos > 2;
  return S;
};
/** Junctions with `arms` ways in, every one at least `len` metres long, none one-way; `give`: only those where nobody has a STOP. */
const crossroads = (net, arms, len, test = () => true) => net.junctions.filter((j) => j.in.length === arms && j.in.every((r) => r.len > len && !r.wrong && !r.twin.wrong) && test(j)).sort((a, b) => Math.hypot(a.x + 30, a.z + 300) - Math.hypot(b.x + 30, b.z + 300));
const kind = (net, a, b) => net.turn(a, 0, b, 0).kind;
const wayOut = (net, a, k) => a.to.out.find((b) => b !== a.twin && kind(net, a, b) === k);

export const scenes = {
  'A: a left turn waits for the oncoming car': async (A, S, net) => {
    let done = 0; const notes = [];
    for (const j of crossroads(net, 4, 55)) {
      const a = j.in.find((r) => wayOut(net, r, 'left') && wayOut(net, r, 'straight')), o = a && j.in.find((r) => r.twin === wayOut(net, a, 'straight')); if (!o || !wayOut(net, o, 'straight') || a.give !== o.give || a.give === 2) continue;
      S.clear(j.x, j.z); S.hits = 0; const L = S.car(a, 30, 8, [wayOut(net, a, 'left')]), O = [0, 15, 30].map((d) => S.car(o, 22 + d, 9, [wayOut(net, o, 'straight')])); let first = null, tl = 0, hard = 0;
      await S.run(30, (t) => { for (const d of O) hard = Math.max(hard, d.segs[0]?.turn ? -d.acc : 0); if (S.done(L, wayOut(net, a, 'left')) && !tl) tl = t; if (S.done(O[0], wayOut(net, o, 'straight')) && first === null) first = t; return !tl; });
      ok(!S.hits, `collision at ${j.i}`); ok(tl, `never turned at ${j.i}: ${L.hold}`); ok(first !== null && first < tl, `turned across him at ${j.i}`); notes.push(`junction ${j.i}: oncoming through after ${first.toFixed(1)} s, turned after ${tl.toFixed(1)} s, the others braked by ${hard.toFixed(1)} m/s² at most`); if (++done >= 3) break;
    }
    ok(done, 'no such junction'); return notes;
  },
  'four cars at once at a crossroads: all get through': async (A, S, net) => {
    const notes = []; for (const j of crossroads(net, 4, 45).slice(0, 5)) {
      S.clear(j.x, j.z); S.hits = 0; const D = j.in.map((r, i) => S.car(r, 25, 7, [wayOut(net, r, ['left', 'straight', 'left', 'right'][i]) || wayOut(net, r, 'straight') || r.to.out.find((b) => b !== r.twin)])), goal = D.map((d) => d.plan[0] || d.segs[2]?.road); let left = 4;
      const t = await S.run(45, () => { left = D.filter((d, i) => !d.ok && !(d.ok = d.segs[0]?.road === goal[i] || d.segs[0]?.road?.from === j)).length; return left > 0; }); ok(!S.hits, `collision at ${j.i}`); ok(!left, `${left} still there at ${j.i}: ${D.filter((d) => !d.ok).map((d) => `${d.hold} ${d.car.vF.toFixed(1)}`)}`); notes.push(`${j.i}: ${t.toFixed(1)} s`);
    } return notes;
  },
  'a busy crossroads: twenty cars, from every side': async (A, S, net) => {
    const notes = []; for (const j of crossroads(net, 4, 75).slice(0, S.most || 3)) {
      S.clear(j.x, j.z); S.hits = 0; const D = []; for (const r of j.in) for (let i = 0; i < Math.min(5, Math.floor((r.len - 15) / 13)); i++) D.push(S.car(r, 12 + i * 13, 4)); let left = D.length;
      const t = await S.run(100, () => { left = D.filter((d) => !d.ok && !(d.ok = d.segs[0]?.road?.from === j)).length; return left > 0; }); ok(!S.hits, `collision at ${j.i}: ${S.log[0]}`); ok(left <= 1, `${left} of ${D.length} still there at ${j.i}: ${D.filter((d) => !d.ok).map((d) => d.hold)}`); notes.push(`junction ${j.i}: ${D.length} cars through in ${t.toFixed(0)} s, one every ${(t / D.length).toFixed(1)} s`);
    }
    return notes;
  },
  'a STOP is a stop': async (A, S, net) => {
    const r = net.roads.find((q) => q.give === 2 && q.len > 60 && !q.wrong && q.to.out.length > 2); S.clear(r.to.x, r.to.z); const d = S.car(r, 45, 8); let least = 9, t0 = 0; await S.run(20, (t) => { const f = r.stopS - (d.segs[0]?.road === r ? d.pos : 1e3); if (f > -1 && f < 6) least = Math.min(least, d.car.speed); t0 = t; return d.segs[0]?.road === r || !!d.segs[0]?.turn; });
    ok(least < 0.6, `rolled through at ${least.toFixed(1)} m/s`); ok(t0 < 19, 'never went on'); return `${t0.toFixed(1)} s`;
  },
  'B: somebody at a zebra: he gets over, and nobody is hit': async (A, S, net) => {
    const G = A.G, notes = []; let n = 0;
    for (const c of net.crossings.filter((q) => q.zebra && q.road.len > 60 && !q.road.wrong && q.at(q.road) > 40 && G.aiw.walks.near(q.a[0], q.a[1], 4))) {
      const way = G.peds.net.near(c.a[0], c.a[1], 4)?.way, link = way?.links.find((l) => l.cross === c); if (!link) continue; S.clear(c.x, c.z); S.hits = 0; const p = S.man(way, link.at, { mode: 'walk', path: [link], speed: 1.3, x: c.a[0], z: c.a[1] });
      for (const d of [30, 44, 58]) if (c.at(c.road) > d) S.car(c.road, c.road.len - c.at(c.road) + d, 9); let slow = 99, over = 0; const cars = [...S.cars];
      await S.run(30, (t) => { if (p.mode === 'cross' || p.mode === 'wait') slow = Math.min(slow, ...cars.map((q) => q.speed)); if (p.way === link.to && p.mode !== 'wait') over = t; return !over && !p.down; }); ok(!p.down, 'he was run over'); ok(!S.hits, 'cars ran into each other'); ok(over, `never got over: ${p.mode}, cars ${cars.map((q) => `${q.driver.hold} ${q.speed.toFixed(1)}`)}`); notes.push(`over after ${over.toFixed(1)} s, slowest car ${slow.toFixed(1)} m/s`); if (++n >= 4) break;
    } ok(n, 'no zebra'); return notes;
  },
  'somebody steps out in front of a car': async (A, S, net) => {
    const G = A.G, r = net.roads.find((q) => q.len > 110 && q.w < 16 && !q.wrong && q.lanes.length === 1), notes = []; for (const dist of [26, 18]) {
      S.clear(r.mid.x[r.mid.n >> 1], r.mid.z[r.mid.n >> 1]); const d = S.car(r, r.len - 25, 10), l = r.lanes[0], i = l.s.findIndex((s) => s > 25 + dist), p = S.man(G.peds.net.near(l.x[i], l.z[i], 20).way, 0, { mode: 'look', t: 5, eye: { x: 0, z: 0 }, speed: 0, x: l.x[i], z: l.z[i] }); let hit = false; await S.run(4, () => { hit ||= p.down; }); ok(!hit, `hit at ${dist} m`); notes.push(`${dist} m: ${d.car.speed.toFixed(1)} m/s afterwards, he ${p.mode}s`);
    } return notes;
  },
  'the car in front stands on the brake': async (A, S, net) => {
    const r = net.roads.find((q) => q.len > 160 && !q.wrong && q.lanes.length === 1); S.clear(r.mid.x[r.mid.n >> 1], r.mid.z[r.mid.n >> 1]); S.hits = 0; const D = [0, 16, 32, 48].map((b) => S.car(r, r.len - 70 + b, 11)); await S.run(2); const v = D.map((d) => d.car.speed.toFixed(0)); D[0].waitT = 3; await S.run(3); ok(!S.hits, 'run into'); const g = D.slice(1).map((d) => d.lead?.gap.toFixed(1)); await S.run(9); ok(D.every((d) => d.car.speed > 2), `did not go on: ${D.map((d) => `${d.hold} ${d.car.speed.toFixed(1)}`)}`); return `from ${v} m/s, gaps ${g}`;
  },
  'C: a wreck in the lane: they go round it, and people look': async (A, S, net) => {
    const r = net.roads.find((q) => q.len > 150 && q.w < 16 && !q.wrong && !q.twin.wrong && q.lanes.length === 1 && !q.st.bridge), m = r.mid, c = 80; S.clear(m.x[32], m.z[32], true); A.T.run(1); for (const a of [...A.G.ais]) A.G.removeAI(a.car); S.hits = 0; const W = S.wreck(r, c); A.G.aiw.emit('crash', W.x, W.z, W, 1);
    const D = [25, 40, 55].map((s) => S.car(r, r.len - s, 9)), O = [10, 60].map((s) => S.car(r.twin, r.twin.len - s, 9)); let left = 3; const t = await S.run(60, () => { left = D.filter((d) => !(d.ok ||= d.segs[0]?.road !== r || d.pos > c + 9)).length; return left > 0; });
    ok(!S.hits, 'collision'); ok(!left, `${left} still behind it: ${D.map((d) => `${d.hold} ${d.car.speed.toFixed(1)} off ${d.off.toFixed(1)}`)}`); return `all past it in ${t.toFixed(0)} s; ${JSON.stringify(A.G.aiw.counts)}`;
  },
  'E: the road is blocked: they find another way': async (A, S, net) => {
    const r = net.roads.find((q) => q.len > 120 && q.len < 260 && q.w < 16 && !q.wrong && !q.twin.wrong && q.lanes.length === 1 && !q.st.bridge && q.to.out.length > 2 && q.from.out.length > 2); S.clear(r.mid.x[20], r.mid.z[20]); S.hits = 0; S.wreck(r, r.len - 40, 3.2, 1.5); S.wreck(r, r.len - 40, -3.2, 1.5); const D = [35, 50].map((s) => S.car(r, r.len - s, 8)); let left = 2; const t = await S.run(90, () => { left = D.filter((d) => !(d.ok ||= d.segs[0]?.road && d.segs[0].road !== r && d.segs[0].road !== r.twin)).length; return left > 0; });
    ok(!S.hits, 'collision'); ok(!left, `${left} stuck: ${D.map((d) => `${d.mode} ${d.hold} ${d.car.speed.toFixed(1)} jam ${d.jamT.toFixed(0)}`)}`); return `both away after ${t.toFixed(0)} s; ${JSON.stringify(A.G.aiw.counts)}`;
  },
  'F: the player comes at them on the wrong side': async (A, S, net) => {
    const G = A.G, out = []; for (const r of net.roads.filter((q) => q.len > 170 && !q.wrong && q.lanes.length === 1 && !q.st.bridge).slice(0, 4)) {
      S.clear(r.mid.x[r.mid.n >> 1], r.mid.z[r.mid.n >> 1]); S.hits = 0; const l = r.lanes[0], D = [20, 45].map((s) => S.car(r, r.len - s, 9)); const e = l.n - 6; G.putInCar(l.x[e], l.z[e], Math.atan2(l.x[e - 1] - l.x[e], l.z[e - 1] - l.z[e])); const c = G.player.inCar; let i = e, hit = 0, moved = 0; for (const d of D) if (!G.ais.includes(d)) { G.ais.push(d); G.cars.push(d.car); }
      await S.run(9, () => { while (i > 1 && Math.hypot(l.x[i] - c.x, l.z[i] - c.z) < 5) i--; if (i <= 2) return false; c.heading = Math.atan2(l.x[i] - c.x, l.z[i] - c.z); c.vx = Math.sin(c.heading) * 14; c.vz = Math.cos(c.heading) * 14; if (c.impact > 1.5) { if (!hit) S.log.push(`${S.t.toFixed(1)}s ${c.impactKind} ${c.impact.toFixed(1)} ${D.map((d) => (S.past.get(d.car) || []).slice(-14).join(' > ')).join(' || ')} me ${c.x.toFixed(1)},${c.z.toFixed(1)}`); hit++; } moved = Math.max(moved, ...D.map((d) => Math.abs(d.lat))); }); out.push(hit ? 'hit' : `missed (they swerved ${moved.toFixed(1)} m)`); c.driver = null; G.player.inCar = null;
    } ok(out.filter((s) => s === 'hit').length <= 1, out.join(', ')); return out;
  },
  'a siren behind: they pull over': async (A, S, net) => {
    const r = net.roads.find((q) => q.len > 170 && q.w < 16 && !q.wrong && q.lanes.length === 1 && !q.st.bridge); S.clear(r.mid.x[r.mid.n >> 1], r.mid.z[r.mid.n >> 1]); S.hits = 0; const D = [60, 80].map((s) => S.car(r, r.len - s, 8)), u = S.car(r, r.len - 12, 14, [], { model: 'police' }); u.cruise = 22; u.urgent = true; let aside = 0, ahead = 0; A.G.police.cops = [];
    const t = await S.run(20, () => { u.car.siren = true; aside = Math.max(aside, ...D.map((d) => d.lat)); ahead ||= D.every((d) => d.segs[0]?.road !== r || u.segs[0]?.road !== r || u.pos > d.pos + 5) ? S.t : 0; return !ahead; }); ok(!S.hits, 'collision'); ok(aside > 1, `moved over only ${aside.toFixed(1)} m`); ok(ahead, `the patrol car never got past: ${u.hold}`); return `past both after ${t.toFixed(1)} s, they moved over ${aside.toFixed(1)} m`;
  },
  'shots in the street: drivers and people get away from it': async (A, S, net) => {
    const G = A.G, r = net.roads.find((q) => q.len > 120 && q.w < 16 && !q.wrong && q.lanes.length === 1); S.clear(r.mid.x[20], r.mid.z[20], true); A.T.run(2); const x = G.player.x, z = G.player.z, near = G.peds.list.filter((p) => p.b && Math.hypot(p.x - x, p.z - z) < 90).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, 12); near.forEach((p, i) => { p.x = x + 8 + i; p.z = z + 6; const n = G.peds.net.near(p.x, p.z, 40); if (n) { G.peds.enter(p, n.way, n.s); p.x = n.way.x + n.way.dx * n.s; p.z = n.way.z + n.way.dz * n.s; } p.path = []; p.mode = 'walk'; p.fleeT = 0; });
    const d0 = near.map((p) => Math.hypot(p.x - x, p.z - z)); G.aiw.emit('gunfire', x, z); await S.run(6); const d1 = near.map((p) => Math.hypot(p.x - x, p.z - z)), far = d1.filter((d, i) => d > d0[i] + 4).length, low = near.filter((p) => p.crouch > 0.5).length; ok(far + low >= near.length * 0.7, `${far} ran, ${low} ducked, of ${near.length}`); return `${far} ran, ${low} ducked, of ${near.length}`;
  },
  'D: a chase through traffic: nobody drives into anybody much': async (A, S, net) => {
    const { G, T } = A; S.clear(A.N[973].x, A.N[973].z, true); Object.defineProperty(G.gfx, 'traffic', { configurable: true, get: () => 24 }); const c = await T.drive(973, 17); T.run(3); T.level(3); const M = A.watch(), cuts = new Set(); let both = 0, n = 0, near = 0;
    for (let i = 0; i < 60 * 30; i++) { T.pilot.ignoreT = 0; c.health = 100; G.combat.health = 100; if (i % 60 === 0) G.wanted.sighting(); G.advance(1, DT); M.see(DT); n++; if (i % 20 === 0) await breathe(); const U = G.police.cops.filter((u) => u.cut); for (const u of U) cuts.add(u.cut.j.i); if (new Set(U.map((u) => u.cut.j.i)).size < U.length) both++; if (G.police.cops.some((u) => u.role && Math.hypot(u.car.x - c.x, u.car.z - c.z) < 40)) near++; }
    const e = M.end(); T.stop(); ok(!both, `two cars on one junction for ${both} steps`); ok(e.copCop <= 3, `patrol cars into each other: ${e.copCop}`); ok(e.crashes <= 9, `crashes ${e.crashes}: ${e.where.join(' | ')}`); return `${e.crashes} crashes (${e.copCop} police with police, ${e.copCiv} police with others), ${e.walls} walls, ${e.peopleHit} people hit, ${cuts.size} junctions cut off, somebody within 40 m ${Math.round((100 * near) / n)}% | ${e.where.slice(0, 8).join(' | ')}`;
  },
  'they lose him: every car looks somewhere else': async (A, S, net) => {
    const { G, T } = A; S.clear(A.N[973].x, A.N[973].z); T.run(6); T.level(3); T.run(3); const W = G.wanted, streets = new Set(), blind = () => { for (const u of G.police.cops) { u.sees = false; u.lookT = 9; } for (const o of G.combat.officers.list) { o.sees = false; o.lookT = 9; } for (const h of G.response.helis) { h.sees = false; h.lookT = 9; } }; let same = 0;
    await S.run(30, () => { blind(); const R = G.police.cops.filter((u) => u.state === 'search' && u.spot?.road).map((u) => Math.min(u.spot.road.i, u.spot.road.twin.i)); R.forEach((r) => streets.add(r)); if (new Set(R).size < R.length) same++; return W.level > 0; });
    ok(!same, `two cars in one street for ${same} steps`); ok(streets.size >= 3, `only ${streets.size} streets looked into`); return `${streets.size} streets`;
  },
  'nose to the wall: it gets itself out': async (A, S, net) => {
    const r = net.roads.find((q) => q.len > 90 && q.w < 16 && !q.wrong && q.lanes.length === 1); S.clear(r.mid.x[14], r.mid.z[14]); const d = S.car(r, r.len - 40, 0), c = d.car; c.place(c.x - Math.cos(c.heading) * 2.2, c.z + Math.sin(c.heading) * 2.2, c.heading - 1.35); let t = await S.run(30, () => !(d.segs[0]?.road && Math.abs(d.lat) < 0.8 && c.speed > 4)); ok(t < 29, `${d.mode} ${d.hold} v ${c.speed.toFixed(1)} lat ${d.lat}`); return `${t.toFixed(1)} s`;
  },
  'far off and near: the traffic goes on the same': async (A, S, net) => {
    const { G, T } = A, r = net.roads.find((q) => q.len > 170 && !q.wrong && q.lanes.length === 1), res = []; for (const off of [20, 95, 140]) { S.clear(r.mid.x[10], r.mid.z[10]); S.hits = 0; const D = [30, 45, 60].map((s) => S.car(r, r.len - s, 8)); const n = G.aiw.walks.near(r.mid.x[25] + off, r.mid.z[25], 80); if (n) T.put(n.way.x, n.way.z); await S.run(8); ok(!S.hits, 'collision'); res.push((D.reduce((a, d) => a + d.car.speed, 0) / 3).toFixed(1)); } return `mean speed near, middle, far: ${res.join(', ')} m/s`;
  },
};

export async function run(A, only = '', list = null, seed = 7) {
  const res = { passed: [], failed: [] }, S = stage(A), net = A.G.aiw.net; A.seed(seed); window.AI = res;   // (it can be read while it runs)
  for (const [name, fn] of Object.entries(scenes)) { if (list ? !list.includes(name) : !name.includes(only)) continue; const t = performance.now(); res.now = name; try { S.hits = 0; S.log.length = 0; const n = await fn(A, S, net); res.passed.push(`${name} [${Math.round((performance.now() - t) / 100) / 10}s]: ${Array.isArray(n) ? n.join('; ') : n}`); } catch (e) { res.failed.push(`${name}: ${e.message}${e instanceof TypeError ? e.stack.split('\n').slice(1, 3).join(' ') : ''}`); } await breathe(); }
  S.somebody(); delete A.G.gfx.traffic; res.log = [...S.log]; res.errors = A.T.errors.slice(0, 3); return res;
}
