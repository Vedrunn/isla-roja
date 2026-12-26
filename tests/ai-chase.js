// A chase of `sec` seconds from node `n` at `lvl` stars, the player driven by an AIDriver at `cruise` m/s: who gets near him, who cuts him off, who runs into what. Works on any version of the police.
//   (await import('/tests/ai-chase.js')).batch(A, [[973, 3], [338, 4]], 40)
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
export async function chase(A, n, lvl, sec = 40, cruise = 18, seed = 3) {
  const { G, T } = A; A.seed(seed); A.at(n); Object.defineProperty(G.gfx, 'traffic', { configurable: true, get: () => 24 });
  try {
    const c = await T.drive(n, cruise); T.run(3); T.level(lvl); const M = A.watch(), cuts = new Set(); let near = 0, k = 0, v = 0, d1 = 0, pv = 0, pn = 0, both = 0;
    for (let i = 0; i < sec * 30; i++) {
      T.pilot.ignoreT = 0; c.health = 100; G.combat.health = 100; if (i % 60 === 0) G.wanted.sighting(); G.advance(1, 1 / 30); M.see(1 / 30); k++; v += c.speed;
      const on = G.police.cops.filter((u) => u.role); let d = 300; for (const u of on) { d = Math.min(d, Math.hypot(u.car.x - c.x, u.car.z - c.z)); pv += u.car.speed; pn++; if (u.cut) cuts.add(u.cut.j.i); }
      const J = on.filter((u) => u.cut).map((u) => u.cut.j.i); if (new Set(J).size < J.length) both++; if (d < 40) near++; d1 += d; if (i % 30 === 0) await breathe();
    }
    const e = M.end(); return { n, lvl, crashes: e.crashes, copCop: e.copCop, copCiv: e.copCiv, walls: e.walls, people: e.peopleHit, near: +(near / k).toFixed(2), nearest: Math.round(d1 / k), his: +(v / k).toFixed(1), theirs: +(pv / pn).toFixed(1), cuts: cuts.size, both, where: e.where.slice(0, 5) };
  } finally { T.stop(); delete G.gfx.traffic; }
}
export async function batch(A, list, sec = 40) { const out = (window.CH = []); for (const [n, l] of list) out.push(await chase(A, n, l, sec)); return out; }
/** Five stars for 35 seconds at the crossing `n`, then it is over: do the army and the police get out of each other's way and go home? Seconds until the last army vehicle is gone, or null. */
export async function siege(A, seeds = [1, 2, 3, 4], n = 973) {
  const { G, T } = A, out = (window.CH = []);
  for (const s of seeds) {
    A.seed(s); T.clear(); T.stop(); if (G.player.inCar) { G.player.inCar.driver = null; G.player.inCar = null; } T.put(A.N[n].x, A.N[n].z); T.level(5); if (G.aiw) G.aiw.counts = {};
    for (let i = 0; i < 35 * 30; i++) { G.wanted.sighting(); G.combat.health = 100; G.advance(1, 1 / 30); if (i % 60 === 0) await breathe(); }
    G.wanted.reset('test'); G.combat.officers.clear(); const army = () => G.police.cops.filter((u) => u.car.army).length, came = army(), M = A.watch(), stuck = []; let t = 0, gone = null;
    for (let i = 0; i < 130 * 30; i++) {
      t = i / 30; G.combat.health = 100; G.advance(1, 1 / 30); M.see(1 / 30); if (!army()) { gone = Math.round(t); break; } if (i % 60 === 0) await breathe();
      if (i % 600 === 599 && t > 45) stuck.push(`${t.toFixed(0)}s ` + G.ais.filter((d) => d.car.stood > 8 && Math.hypot(d.car.x - G.player.x, d.car.z - G.player.z) < 70).map((d) => `#${d.id} ${d.car.armyKind || d.car.model} ${d.car.stood.toFixed(0)}s ${d.mode} ${d.hold || ''} L#${d.lead?.car.driver?.id}@${d.lead?.gap.toFixed(1)} lat${d.lat?.toFixed(1)}/${d.off?.toFixed(1)} ${d.round?.on ? 'round' : ''} ${d.free ? 'works free' : ''} ${d.segs[0]?.turn ? 'turn' : 'road'}`).join(' | '));
    }
    const e = M.end(); out.push({ seed: s, came, gone, crashes: e.crashes, walls: e.walls, people: e.peopleHit, freed: G.aiw?.counts['works free'] || 0, where: e.where.slice(0, 6), stuck: stuck.slice(0, 2) });
  }
  return out;
}
