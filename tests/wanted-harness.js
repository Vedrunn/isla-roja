// Helpers for testing the wanted system in the running game: open the game in a browser, press PLAY, then in the console
//   const T = await (await import('/tests/wanted-harness.js')).start(G);
// The live loop is stopped and nothing is drawn; T.run(seconds) then steps the real game far faster than it plays. Reload the page when done.
export async function start(G) {
  const cfg = await import('/src/wantedconfig.js'), W = G.wanted;
  window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 400));
  const T = { G, cfg, log: [], god: true, errors: [], real: { render: G.gfx.render } };
  addEventListener('error', (e) => T.errors.push(`${e.message} ${e.filename}:${e.lineno}`));
  G.gfx.render = () => {};
  const say = { level: (e) => `${e.from}>${e.to} ${e.reason}`, state: (e) => `${e.from}>${e.to}`, crime: (e) => `${e.type} (${e.how}) ${e.points}`, reset: (e) => e.reason, call: (e) => e.label, swap: (e) => (e.seen ? 'seen' : 'unseen') };
  for (const ev of ['level', 'state', 'crime', 'call', 'silenced', 'tip', 'swap', 'armed', 'roadblock', 'reset']) W.on(ev, (e) => T.log.push(`${W.time.toFixed(1)} ${ev} ${say[ev]?.(e) ?? ''}`.trim()));
  /** Step the game for so many seconds. `each(t)` before every step; it may return false to stop. Returns the seconds run. */
  T.run = (sec, each, dt = 1 / 30) => {
    const n = Math.round(sec / dt);
    for (let i = 0; i < n; i++) { if (T.god) G.combat.health = 100; if (each?.(i * dt) === false) return +(i * dt).toFixed(2); G.advance(1, dt); }
    return sec;
  };
  T.put = (x, z) => { const p = G.player; if (p.inCar) p.inCar.place(x, z, p.inCar.heading); p.x = x; p.z = z; p.vx = p.vz = 0; p.speed = 0; };
  /** Nobody about and nothing on the sheet. */
  T.clear = () => {
    for (let i = 0; i < 5 && G.state === 'result'; i++) { dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' })); G.advance(1, 1 / 30); dispatchEvent(new KeyboardEvent('keyup', { code: 'Enter', key: 'Enter' })); G.advance(1, 1 / 30); }
    G.combat.officers.clear(); for (const u of [...G.police.cops]) G.removeAI(u.car);
    W.reset('test'); T.log.length = 0; G.combat.health = 100;
  };
  /** Give him `n` stars, seen just now where he stands. */
  T.level = (n) => { W.points = cfg.STAR_AT[n]; if (n >= 3) W.violent = true; W.sighting(); W.raise(n, 'TEST'); };
  /** Put him at the wheel at node `n` of the street graph; the game's own traffic driver drives for him, at `cruise` m/s. */
  T.drive = async (n, cruise) => {
    const { AIDriver } = await import('/src/ai.js'), N = G.graph.nodes; T.stop();
    G.putInCar(N[n].x, N[n].z, 0); const c = G.player.inCar, d = (T.pilot = new AIDriver(c, G.graph, cruise));
    d.placeOnEdge(n, N[n].adj[0].to, 0.2); d.urgent = true; c.driver = 'player'; G.ais.push(d); return c;
  };
  /** Minutes of a wild life: he drives, stops, gets out, commits all sorts of crimes and runs. Checks after every step that the state holds together. Returns what went wrong, and how it went. */
  T.soak = async (minutes) => {
    const bad = new Map(), oops = (k) => bad.set(k, (bad.get(k) || 0) + 1), kinds = Object.keys(cfg.CRIMES), at = [0, 0, 0, 0, 0, 0], N = G.graph.nodes; let last = W.level, chain = 0, longest = 0, frames = 0, most = {};
    const off = (e) => { if (e.from !== last) oops(`level event from ${e.from}, was ${last}`); last = e.to; }; W.on('level', off);
    const t0 = performance.now();
    for (let n = 0; n < minutes * 6; n++) {
      if (G.state === 'result') T.clear();
      const near = N.map((q, i) => [i, Math.hypot(q.x + 39, q.z + 298)]).filter((q) => q[1] < 400 && N[q[0]].adj.length > 1); const i = near[(Math.random() * near.length) | 0][0];
      if (n % 3 === 0) await T.drive(i, 12 + Math.random() * 14); else if (n % 3 === 2) { T.stop(); if (G.player.inCar) { G.player.inCar.driver = null; G.player.inCar = null; } T.put(N[i].x, N[i].z); }
      T.run(10, (t) => {
        if (frames && G.state === 'play' && document.querySelectorAll('#stars .on').length !== W.level) oops('the stars on the screen');   // (before anything new is done in this step)
        frames++; if (T.pilot) T.pilot.ignoreT = 1; if (G.player.inCar) G.player.inCar.health = 100;
        if (n % 12 < 7 && Math.random() < 0.012) W.crime(kinds[(Math.random() * kinds.length) | 0], { victim: {}, told: Math.random() < 0.5 });
        at[W.level]++; chain = W.level ? chain + 1 : 0; longest = Math.max(longest, chain);
        if ((W.state === 'clear') !== (W.level === 0)) oops(`state ${W.state} at ${W.level}`);
        if (W.level !== last) oops('level changed without an event');
        if (![W.points, W.clock, W.known.x, W.known.z].every(Number.isFinite)) oops('not a number');
        for (const u of G.police.cops) { if (!G.cars.includes(u.car)) oops('a unit without a car'); if (u.car.health <= 0) oops('a wreck on duty'); if (!Number.isFinite(u.car.x)) oops('a car at NaN'); if (!W.level && u.state !== 'patrol' && !u.role) oops(`${u.state} with no stars`); }
        const now = { cars: G.police.cars, officers: G.combat.officers.cops, soldiers: G.combat.officers.soldiers, helis: G.response.helis.length, all: G.cars.length, calls: W.calls.length }; for (const k in now) most[k] = Math.max(most[k] || 0, now[k]);
      });
      await new Promise((r) => setTimeout(r, 0));
    }
    W.listeners.level.splice(W.listeners.level.indexOf(off), 1); T.stop();
    return { bad: Object.fromEntries(bad), errors: T.errors, secondsAtEachStar: at.map((v) => Math.round(v / 30)), longestChase: Math.round(longest / 30), most, msPerFrame: +((performance.now() - t0) / frames).toFixed(1) };
  };
  /**
   * He flees by car with `n` stars at a steady `speed` (m/s), and nobody is made blind: how long until each star goes? The car is moved along the streets (it does not
   * crash: and runs nobody over on the sheet: this measures the police, not the driving), at every crossing down the street that leads best away from the units he can see on the minimap.
   */
  T.flee = async (n, speed = 20, most = 300, from = 973) => {
    T.clear(); T.stop(); const N = G.graph.nodes; G.putInCar(N[from].x, N[from].z, 0); const c = G.player.inCar; T.run(3); T.level(n); T.log.length = 0;
    const at = [], chunk = 5; let a = from, b = N[from].adj[0].to, s = 0, seen = 0, steps = 0, t = 0, hits = 0; const hurt = G.combat.hurt; G.combat.hurt = function (...q) { hits++; return hurt.apply(this, q); };
    const units = () => [...G.police.cops.map((u) => u.car), ...G.combat.officers.list, ...G.response.helis].filter((u) => Math.hypot(u.x - c.x, u.z - c.z) < 170), visits = new Map();
    const turn = () => { const U = units(); let best = null, bs = -Infinity; for (const e of N[b].adj) { if (e.to === a && N[b].adj.length > 1) continue; const q = N[e.to], l = Math.hypot(q.x - N[b].x, q.z - N[b].z) || 1, k = Math.max(l, 60), x = N[b].x + ((q.x - N[b].x) / l) * k, z = N[b].z + ((q.z - N[b].z) / l) * k; let v = -60 * (visits.get(e.to) || 0); for (const u of U) v += Math.min(90, Math.hypot(u.x - x, u.z - z)); if (v > bs) { bs = v; best = e.to; } } visits.set(b, (visits.get(b) || 0) + 1); a = b; b = best; s = 0; };
    W.crime = () => null;
    const step = () => {
      const L = Math.hypot(N[b].x - N[a].x, N[b].z - N[a].z) || 1; s += speed / 30; if (s >= L) { turn(); return step(); }
      const dx = (N[b].x - N[a].x) / L, dz = (N[b].z - N[a].z) / L; c.place(N[a].x + dx * s, N[a].z + dz * s, Math.atan2(dx, dz)); c.vx = dx * speed; c.vz = dz * speed; c.health = 100;
      steps++; if (W.seeing) seen++; if (at.at(-1)?.[0] !== W.level) at.push([W.level, Math.round(steps / 30)]); return W.level > 0;
    };
    for (; t < most && W.level; t += chunk) { T.run(chunk, step); await new Promise((r) => setTimeout(r, 0)); }
    delete W.crime; G.combat.hurt = hurt; return { stars: n, clearAfter: W.level ? null : Math.round(steps / 30), left: W.level, inSight: +(seen / steps).toFixed(2), hits, at: at.map((q) => q.join('@')).join(' '), log: T.log.filter((l) => /level|state|kill/.test(l)).slice(0, 20) };
  };
  T.stop = () => { if (T.pilot) G.ais = G.ais.filter((a) => a !== T.pilot); T.pilot = null; };
  T.say = () => `${W.level}* ${W.state} age ${W.known.age.toFixed(1)} clock ${W.clock.toFixed(1)} sees ${W.seeing}/${W.watching} | ${G.police.cops.map((u) => `${u.car.army ? u.car.armyKind : 'car'}:${u.state}${u.role ? `/${u.role}` : ''}`).join(' ')} | ${G.combat.officers.list.map((o) => o.mode + (o.soldier ? '(s)' : '')).join(' ')} | helis ${G.response.helis.length}`;
  return T;
}
/** From a freshly loaded page to the first seconds of play. */
export async function boot() {
  for (let i = 0; i < 160 && !(window.G && /100%/.test(document.getElementById('loading')?.innerText || '')); i++) await new Promise((r) => setTimeout(r, 250));
  const G = window.G, T = await start(G);
  G.title.hold(false); G.title.gated = false; G.sound.init = () => {}; document.getElementById('loading').style.display = 'none';
  [...document.querySelectorAll('button')].find((b) => /^PLAY/.test(b.innerText.trim())).click();
  await new Promise((r) => setTimeout(r, 400));
  for (let i = 0; i < 80 && G.state !== 'play'; i++) await new Promise((r) => setTimeout(r, 100));
  T.run(2);
  return (window.T = T);
}
