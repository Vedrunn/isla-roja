// What is heard in the first moments of a session: the recorded sounds, or the old synthesized ones they replaced? On a freshly loaded page, at the main menu, before anything has been clicked:
//   (await import('/tests/audio-load.js')).run()
// Presses PLAY and, from the first frame in the street, asks for everything a player can cause at once, frame after frame, noting which of the two answers. The old ones are counted where they are made (audio.js).
export async function run({ seconds = 6 } = {}) {
  const G = window.G, S = G.sound, files = (await import('/src/soundfiles.js').catch(() => null))?.soundFiles, before = files?.stats() || null, old = {}, log = [], P = Object.getPrototypeOf(S);
  if (S.ctx) throw new Error('the sound is on already: load the page again'); let t0 = performance.now(); const render = G.gfx.render; G.gfx.render = () => {};        // (nothing drawn: the times are those of the sound)
  G.title.go(false); while (G.state !== 'play') await new Promise((r) => setTimeout(r, 5)); const init = performance.now() - t0; if (S.ctx.state !== 'running') S.ctx.resume(); t0 = performance.now(); G.advance(1);
  // the workshop of the old sounds: any node made there while one of these is asked for is an old sound
  let asking = null; for (const n of ['burst', 'tone', 'blade', 'shotTakes']) { const f = P[n]; S[n] = function (...a) { if (asking && !(n === 'shotTakes' && a[0] === 'boom')) (old[asking] ??= []).push(Math.round(performance.now() - t0)); return f.apply(this, a); }; }
  const at = () => { const p = G.playerPos(); return { x: p.x + 6, y: 3, z: p.z }; };
  const gun = G.combat.weapons.find((w) => w.id === 'pistol'), car = G.cars.reduce((m, c) => (Math.hypot(c.x - at().x, c.z - at().z) < Math.hypot(m.x - at().x, m.z - at().z) ? c : m)), sign = { x: at().x, y: 0, z: at().z, top: 2.6, fall: { dx: 1, dz: 0 } };
  const ASK = {
    'his shot': () => S.gunshot('pistol', 1, { own: { w: gun, left: 5, reloads: false, late: 0 } }), 'police shot': () => S.gunshot('pistol', 0.6, { at: at() }), 'soldier shot': () => S.gunshot('rifle', 0.6, { at: at() }), 'helicopter shot': () => S.gunshot('smg', 0.6, { at: { ...at(), sky: true } }),
    reload: () => S.reload('pistol', 1.1, true, 12), draw: () => S.swap(null, 'pistol'), 'dry click': () => S.click('pistol'), machete: () => S.swish(0.2, false, 'slash', false), cut: () => S.slash(false),
    'body falls': () => S.impacts.land({}, { ...at(), v: 3.5 }) || S.thud(1), punch: () => S.impacts.blow({ ...at(), power: 0.6 }) || S.punch(true), sign: () => S.impacts.sign(sign, 9, true, false) || S.signCrash(1, true), lamp: () => S.impacts.lamp(sign, 9, true) || S.lampCrash(1, true),
    crash: () => { car._crashT = -9; car._crashF = 0; return S.cars.crash(car, 12); }, door: () => S.cars.door(car, true), engine: () => S.cars.has('Engine_Idle_V8', 'Exh') && S.cars.has('Engine_Idle_I4', 'Exh') };
  const first = {}, silent = {}; 
  const until = performance.now() + seconds * 1000; let frames = 0;
  while (performance.now() < until) {
    if (frames++) G.advance(1);
    for (const [n, f] of Object.entries(ASK)) { asking = n; const had = old[n]?.length || 0, voices = S.weapons.voices.length + S.weapons.due.length; let r = null; try { r = f(); } catch (e) { log.push(`${n}: ${e.message}`); } asking = null;
      const made = (old[n]?.length || 0) > had, isGun = !['body falls', 'punch', 'sign', 'lamp', 'crash', 'door', 'engine'].includes(n), heard = !made && (isGun ? S.weapons.voices.length + S.weapons.due.length > voices || S.weapons.voices.length > 12 : !!r); if (heard) first[n] ??= Math.round(performance.now() - t0); else if (!made) silent[n] = (silent[n] || 0) + 1; }
    S.weapons.voices.length = 0; S.weapons.due.length = 0; S.impacts.voices.length = 0; if (Object.keys(first).length === Object.keys(ASK).length && frames > 40) break; await new Promise((r) => setTimeout(r, 33));
  }
  for (const n of ['burst', 'tone', 'blade', 'shotTakes']) delete S[n]; G.gfx.render = render;
  return { clickToStreet: Math.round(init), carAt: Math.round(Math.hypot(car.x - at().x, car.z - at().z)), before, after: files?.stats() || null, frames, firstNew: first, oldHeard: Object.fromEntries(Object.entries(old).map(([k, v]) => [k, `${v.length} nodes, last ${Math.max(...v)} ms`])), silent, log: [...new Set(log)], street: S.street?.gain.value };
}
