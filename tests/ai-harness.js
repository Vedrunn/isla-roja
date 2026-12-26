// Measures how the traffic, the people and the police behave in the running game. In the browser console, on a freshly loaded page:
//   const A = await (await import('/tests/ai-harness.js')).boot();
//   await A.city(60)          a minute of ordinary traffic round one place, with everything counted
// It drives the real game through tests/wanted-harness.js (nothing is drawn, so it runs faster than it plays). Math.random is seeded: the same call gives the same run.
import { boot as bootGame } from './wanted-harness.js';

export const seed = (n) => { let a = n >>> 0; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });

export async function boot() {
  const T = window.T?.G ? window.T : await bootGame(), G = T.G, N = G.graph.nodes, A = { T, G, N };
  A.seed = seed;
  /** Set the scene at node `n`: the player on foot on the pavement beside it, nobody about but what comes of itself. */
  A.at = (n) => {
    T.clear(); T.stop(); const p = G.player; if (p.inCar) { p.inCar.driver = null; p.inCar = null; }
    for (const a of [...G.ais]) G.removeAI(a.car);
    const q = N[n], w = Math.max(...q.adj.map((e) => e.w)) / 2 + 2.2, e = q.adj[0], m = N[e.to], L = Math.hypot(m.x - q.x, m.z - q.z), dx = (m.x - q.x) / L, dz = (m.z - q.z) / L;
    T.put(q.x + dx * (w + 4) - dz * w, q.z + dz * (w + 4) + dx * w); T.home = [p.x, p.z];
  };
  /** Counts what happens while `step` runs the game: A.watch() before, then .see() after every step, .sum(seconds) at the end. */
  A.watch = () => {
    const S = { crash: 0, hard: 0, wall: 0, copCop: 0, copCiv: 0, pedHits: 0, flips: 0, reverses: 0, longStop: 0, moving: 0, still: 0, v: 0, n: 0, jerk: 0, where: [] }, mem = new Map(), pairs = new Map(); let t = 0, frame = 0;
    const ai = (c) => c && c.driver && c.driver !== 'player';
    const how = (c) => { const d = c.driver; return !d ? `${c.model}(empty)` : d === 'player' ? 'player' : `${c.model}#${d.id}(${d.mode ?? ''}${d.pass ? (d.pass.inside ? ' in' : ' to') : ''} ${d.segs?.[0]?.turn?.kind ?? d.segs?.[1]?.turn?.kind ?? ''} ${d.hold ?? ''}${d.reverseT > 0 ? ' back' : ''} v${c.vF.toFixed(1)} lat${d.lat?.toFixed(1)}/${d.off?.toFixed(1)})`; };
    S.see = (dt) => {
      t += dt; frame++;
      for (const c of G.cars) {
        if (!ai(c) || c.health <= 0) continue;
        let m = mem.get(c); if (!m) mem.set(c, (m = { v: c.vF, a: 0, pedal: 0, still: 0, rev: false, counted: false }));
        if (c.impact > 1.2 && c.impactKind) {
          const o = c.impactKind === 'car' ? c.impactWith : null;
          if (o) { const k = [c, o].map((q) => (q._aid ??= Math.random().toString(36).slice(2))).sort().join(), was = pairs.get(k) ?? -9; pairs.set(k, t); if (t - was > 2 && o.driver !== 'player') { S.crash++; if (c.impact > 5) S.hard++; if (c.police && o.police) S.copCop++; else if (c.police || o.police) S.copCiv++; S.where.push(`${t.toFixed(0)}s ${c.impact.toFixed(1)} ${how(c)} x ${how(o)} @${c.x.toFixed(0)},${c.z.toFixed(0)}`); } }
          else if (t - (m.wallT ?? -9) > 2) { S.wall++; m.wallT = t; S.where.push(`${t.toFixed(0)}s wall ${c.impact.toFixed(1)} ${how(c)} @${c.x.toFixed(0)},${c.z.toFixed(0)}`); }
        }
        const pedal = c.throttle > 0.25 ? 1 : c.brake > 0.25 && c.vF > 1 ? -1 : 0;
        if (pedal && m.pedal && pedal !== m.pedal && t - m.pedalT < 1.5) S.flips++;
        if (pedal) { if (pedal !== m.pedal) m.pedalT = t; m.pedal = pedal; }
        const a = (c.vF - m.v) / dt; S.jerk += Math.abs(a - m.a) > 3 ? 1 : 0; m.a = a; m.v = c.vF;
        const rev = c.vF < -0.5; if (rev && !m.rev) S.reverses++; m.rev = rev;
        m.still = c.speed < 0.4 ? m.still + dt : 0; if (m.still > 20 && !m.counted) { S.longStop++; m.counted = true; } if (!m.still) m.counted = false;
        S.n++; S.v += c.speed; if (c.speed < 0.4) S.still++;
      }
    };
    const up = G.peds.update; G.peds.update = function (...q) { const h = up.apply(this, q); for (const x of h) if (x.car !== G.player.inCar) { S.pedHits++; S.where.push(`${t.toFixed(0)}s person hit by ${x.car.model} at ${x.car.speed.toFixed(1)}`); } return h; };
    S.end = () => { delete G.peds.update; const min = (S.n * (t / frame)) / 60 || 1, r = (v) => +(v / min).toFixed(2); return { seconds: Math.round(t), carMinutes: +min.toFixed(1), crashes: S.crash, hard: S.hard, walls: S.wall, copCop: S.copCop, copCiv: S.copCiv, peopleHit: S.pedHits, reverses: S.reverses, longStops: S.longStop, flipsPerCarMin: r(S.flips), jerksPerCarMin: r(S.jerk), stillShare: +(S.still / S.n).toFixed(2), meanSpeed: +(S.v / S.n).toFixed(1), where: S.where.slice(0, 14) }; };
    return S;
  };
  /** `sec` seconds of ordinary life round node `n` with `cars` civilian cars. */
  A.city = async (sec = 60, { n = 973, cars = null, seed: s = 1, warm = 12, each = null } = {}) => {
    seed(s); A.at(n); const was = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(G.gfx), 'traffic'); if (cars !== null) Object.defineProperty(G.gfx, 'traffic', { configurable: true, get: () => cars });
    const dt = 1 / 30; T.run(warm); await breathe(); const S = A.watch(), t0 = performance.now(); let ms = 0, worst = 0;
    for (let i = 0; i < sec * 30; i++) { G.combat.health = 100; each?.(i * dt); const a = performance.now(); G.advance(1, dt); const d = performance.now() - a; ms += d; if (d > worst) worst = d; S.see(dt); if (i % 90 === 89) await breathe(); }
    if (cars !== null) delete G.gfx.traffic;
    return { node: n, cars: G.ais.length, ...S.end(), msPerStep: +(ms / (sec * 30)).toFixed(2), worstMs: +worst.toFixed(1), took: Math.round((performance.now() - t0) / 1000), errors: T.errors.slice(0, 3) };
  };
  /** Milliseconds a step spends in the AI itself: every driver's update, the people's (without drawing them) and the police's. */
  A.cost = (sec = 10) => {
    const D = G.ais[0] && Object.getPrototypeOf(G.ais[0]), P = Object.getPrototypeOf(G.police), H = Object.getPrototypeOf(G.peds), C = Object.getPrototypeOf(G.peds.crowd), t = { drivers: 0, people: 0, crowd: 0, police: 0 }, undo = [];
    const wrap = (o, k, name) => { if (!o) return; const f = o[k]; o[k] = function (...q) { const a = performance.now(), r = f.apply(this, q); t[name] += performance.now() - a; return r; }; undo.push(() => { o[k] = f; }); };
    wrap(D, 'update', 'drivers'); wrap(H, 'update', 'people'); wrap(C, 'update', 'crowd'); wrap(P, 'update', 'police');
    T.run(sec); undo.forEach((f) => f()); t.people -= t.crowd; const k = sec * 30; return { drivers: +(t.drivers / k).toFixed(3), people: +(t.people / k).toFixed(3), police: +(t.police / k).toFixed(3), nDrivers: G.ais.length };
  };
  /** A.city, and what the two drivers did in the seconds before each of the first `max` crashes: a line every `every` steps. */
  A.trace = async (sec, { every = 5, keep = 12, max = 3, ...o } = {}) => {
    const H = new Map(), out = [], seen = new Map(), pick = (d) => (H.get(d) || []).filter((_, i, l) => (l.length - 1 - i) % every === 0).slice(-keep);
    const each = (t) => {
      for (const d of G.ais) {
        const c = d.car; if (c.impact > 1.2 && c.impactKind === 'car' && c.impactWith.driver && t - (seen.get(d) ?? -9) > 2) { const e = c.impactWith.driver; seen.set(d, t); seen.set(e, t); if (out.length < max) out.push({ t: +t.toFixed(1), impact: +c.impact.toFixed(1), a: pick(d), b: pick(e) }); }
        let h = H.get(d); if (!h) H.set(d, (h = [])); const L = d.lead, g = d.segs?.[0];
        h.push(`#${d.id} ${c.model} ${c.x.toFixed(1)},${c.z.toFixed(1)} h${c.heading.toFixed(2)} v${c.vF.toFixed(1)} a${d.acc?.toFixed(1)} ${d.mode} ${d.hold || '-'} L${L ? `${L.car.driver?.id ?? 'p'}@${L.gap.toFixed(1)}/${L.vs.toFixed(1)}` : '-'} off${d.off?.toFixed(1)}>${d.offT?.toFixed(1)} lat${d.lat?.toFixed(1)} T${c.throttle.toFixed(1)} B${c.brake.toFixed(1)} g${c.gear}${d.round?.on ? ' ROUND' : ''}${d.reverseT > 0 ? ' REV' : ''} ${g ? (g.turn ? `turn ${g.turn.kind}` : `road${g.road.i}.${g.lane}`) + ` ${d.pos.toFixed(0)}/${g.b.toFixed(0)}` : ''}`); if (h.length > 120) h.shift();
      }
    };
    const r = await A.city(sec, { ...o, each }); return { ...r, out };
  };
  /** What the people are doing, and how many stand on a carriageway who are not crossing it. */
  A.people = () => { const L = G.peds.list, m = {}; for (const p of L) { const k = p.mode + (p.down ? ' down' : ''); m[k] = (m[k] || 0) + 1; } return { ...m, onRoad: L.filter((p) => p.b && !/cross|dodge/.test(p.mode) && !p.down && G.aiw.net.onRoad(p.x, p.z, -0.5)).length, pairs: L.filter((p) => p.lead).length }; };
  /** Several runs of A.city one after another: [[node, seed, cars, seconds], ...]. */
  A.batch = async (list) => { const out = []; for (const [n, s, cars = null, sec = 40] of list) { if (G.aiw) G.aiw.counts = {}; const r = await A.city(sec, { n, seed: s, cars }); if (G.aiw) Object.assign(r, { counts: { ...G.aiw.counts }, people: A.people() }); delete r.took; out.push(r); } return out; };
  /** The junctions near node 973, for picking a place. */
  A.junctions = (r = 350) => N.filter((q) => q.adj.length > 2 && Math.hypot(q.x - N[973].x, q.z - N[973].z) < r).map((q) => q.id);
  return (window.A = A);
}
