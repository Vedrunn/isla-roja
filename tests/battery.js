// Several tests in one page load, one after the other (loading the game is the slow part): (await import('/tests/battery.js')).run(['water', 'falls', 'posts', 'props', 'cars', 'turning']) and look at window.LOG now and then.
// Pictures are kept as sheets: view(0), view(1), ... shows one, view(-1) none.
export async function run(what) {
  const LOG = (window.LOG = []), t0 = performance.now(), say = (n, s) => LOG.push(`[${n} ${Math.round((performance.now() - t0) / 1000)} s] ${s}`); let sheet = 0; window.DONE = 0;
  window.view = (i) => document.querySelectorAll('canvas[id^=sheet]').forEach((c) => { c.style.display = c.id === `sheet${i}` ? 'block' : 'none'; });
  const keep = () => { const c = document.getElementById('sheet'); if (c) { c.id = `sheet${sheet++}`; c.style.display = 'none'; } if (window.C) C.reel = null; };
  try {
    const MP = await import('/tests/posts.js'), P = await MP.boot(), C = P.C, G = C.G; window.P = P; G.clock.set(10); G.gfx.forced = true; G.gfx.measure = () => {}; const SK = await import('/tests/sink.js'), S = await SK.make(C); say('boot', 'ok');
    const near = [0.15, 0.4, 0.7, 1.1, 1.6, 2.4, 4, 6, 7.2], jobs = {
      water: [['water', () => MP.fountain(P, [1.4, 2.4, 4, 6], [7, 1.9, 2.4])], ['a car stands on it', () => MP.fountain(P, [1.6, 2.6, 4, 5.5], [6, 1.6, 3], 8, true)]],
      film: [['a fall', () => SK.film(C, near, () => S.struck('chevy', 11))]],
      wet: [['a car stands on it', () => MP.fountain(P, [1.6, 2.6, 4, 5.5], [6, 1.6, 3], 8, true)]],
      lying: [['a fall', () => SK.film(C, [0.55, 0.9, 1.5, 2.2, 3, 3.6, 4.2, 4.8, 5.6], () => S.struck('sedan', 13), [-2.3, 1.7, 0.9])], ['a death', () => SK.film(C, [0.4, 0.55, 0.7, 0.9, 1.2, 1.6, 2, 2.4, 2.9], () => S.struck('muscle', 28), [-2.6, 1.6, 1])]],
      turning: [['old and new turning', async () => (await import('/tests/same-drive.js')).compare((await import('/src/_oldcar.js')).Car, (await import('/src/car.js')).Car, { x: 1140, z: -780, h: 0 })]],   // (src/_oldcar.js: the car.js to compare with, put there for the test)
      stalls: [['stalls', async () => { const o = G.gfx.auto; try { return await (await import('/tests/rough-frames.js')).stalls(C); } finally { G.gfx.auto = o; } }]],
      where: [['where the slow frames go', async () => (await import('/tests/where.js')).where(C)]],
      rough: [['rough frame times', async () => (await (await import('/tests/rough-frames.js')).boot()).all()]],
      falls: [['sedan', 13], ['volga', 20], ['muscle', 28], ['chevy', 11]].map(([m, v]) => [`struck ${m} ${v}`, () => S.struck(m, v)]),
      posts: [['lamps', 11], ['lamps', 28], ['lamps', 18, 0.7], ['signs', 12], ['signs', 25, 0.5]].map((a) => [`post ${a}`, () => P.post(...a)]),
      props: [['hydrant', 10], ['hydrant', 20, 0.6], ['bench', 12], ['drum', 15], ['crate', 15], ['bin', 15]].map((a) => [`prop ${a}`, () => P.prop(...a)]),
    };
    for (const w of what) for (const [n, fn] of jobs[w] || []) { try { const r = await fn(); say(n, typeof r === 'string' ? r : JSON.stringify(r)); } catch (e) { say(n, `FAILED ${e.stack.split('\n').slice(0, 4).join(' | ')}`); } keep(); }
    say('done', `errors: ${[...new Set(C.T.errors)].slice(0, 4).join(' ; ') || 'none'}`);
  } catch (e) { say('FAILED', e.stack); } window.DONE = 1; return LOG;
}
