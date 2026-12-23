// Helpers for testing the cars' sounds in the running game: press PLAY, then in the console
//   const T = await (await import('/tests/carsound-harness.js')).start(G);
// The picture is switched off and the game is stepped by the clock on the wall, so what plays is in time. T.log says which sounds were played
// ('(none)': not loaded yet), T.rms() how loud the vehicles are now [dB, peak], T.loops() what is running, T.seams() how well the loops join. Reload when done.
export async function start(G) {
  window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 400));
  const S = G.sound, CS = S.cars, T = { G, CS, log: [], errors: [], god: true };
  addEventListener('error', (e) => T.errors.push(`${e.message} ${e.filename}:${e.lineno}`));
  G.gfx.render = () => {};
  const tap = (node) => { const a = S.ctx.createAnalyser(); a.fftSize = 16384; node.connect(a); return a; }; T.vehicles = tap(S.bus.vehicle); T.all = tap(S.fin);
  T.rms = (a = T.vehicles) => { const b = new Float32Array(a.fftSize); a.getFloatTimeDomainData(b); let s = 0, p = 0; for (const x of b) { s += x * x; p = Math.max(p, Math.abs(x)); } return [Math.round(10 * Math.log10(s / b.length + 1e-12)), +p.toFixed(2)]; };
  const play = CS.play.bind(CS); CS.play = (n, o) => { const r = play(n, o); T.log.push(`${r ? '' : '(none) '}${n}${o?.view ? ':' + o.view : ''}`); return r; };
  T.key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code }));
  T.tap = async (code) => { T.key(code, true); await T.run(0.12); T.key(code, false); };
  T.run = async (sec, each) => { const t0 = performance.now(); let last = t0; while (performance.now() - t0 < sec * 1000) { const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; if (T.god) G.combat.health = 100; if (dt > 0) G.advance(1, dt); each?.((now - t0) / 1000); await new Promise((r) => setTimeout(r, 12)); } };
  T.loops = () => [...CS.me.loops.keys()].join(' ');
  /** Him at the wheel of a `model` on the longest straight of the map, its engine off. */
  T.road = () => { const N = G.graph.nodes, E = G.graph.edges.map(([a, b]) => [Math.hypot(N[a].x - N[b].x, N[a].z - N[b].z), a, b]).sort((x, y) => y[0] - x[0])[0], h = Math.atan2(N[E[2]].x - N[E[1]].x, N[E[2]].z - N[E[1]].z); return [N[E[1]].x + Math.sin(h) * 15, N[E[1]].z + Math.cos(h) * 15, h]; };
  T.sit = async (model) => { const { Car } = await import('/src/car.js'), p = G.player; if (p.inCar) { p.inCar.driver = null; p.inCar.remove(G.scene); G.cars = G.cars.filter((c) => c !== p.inCar); p.inCar = null; await T.run(0.3); } const [x, z, heading] = T.road(), c = new Car(G.scene, { x, z, heading, model }); c.owned = true; c.driver = 'player'; c.auto = true; G.cars.push(c); p.inCar = c; p.sync(); return c; };
  T.line = (label) => { const c = G.player.inCar; return `${label} | ${c ? `${(c.vF * 3.6).toFixed(0)} km/h ${Math.round(c.rpm)} rpm gear ${c.gear} ${CS.state(c).surf}` : 'on foot'} | ${T.rms()} | ${T.loops()} | ${T.log.splice(0).join(', ')}`; };
  /** Every loop that has loaded: how far apart the sound is just before its end and just before its start (they should be the same samples), in dB under the loop itself. */
  T.seams = () => { const out = []; for (const [key, b] of CS.buffers) { const [, n, v] = key.match(/^(.*)_(Exh|Eng|Ext|Int|Dist)_\d+$/) || [], e = CS.index[n]?.[v]; if (!b || !e?.loop) continue; const x = b.getChannelData(0), sr = b.sampleRate, a = Math.round(CS.pad * sr), L = Math.round(e.len * sr); let d = 0, s = 0; for (let i = -400; i < 400; i++) { d += (x[a + i] - x[a + L + i]) ** 2; s += x[a + i] ** 2; } out.push([Math.round(10 * Math.log10(d / (s || 1e-12) + 1e-12)), key]); } return out.sort((p, q) => q[0] - p[0]); };
  return T;
}
