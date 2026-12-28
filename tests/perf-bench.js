// The performance bench: the same places, the same crowd, the game's own loop stepped by hand; what each system costs on the processor, what each
// pass costs on the graphics card, what is drawn, and pictures to compare. In the console (or a script) of a page with the game loaded:
//   const B = await import('/tests/perf-bench.js'); await B.boot(); B.go('centro'); await B.cpu(120); await B.gpu(12); B.counts(); await B.shot('a.png')
// Timings are only worth comparing back to back on one computer that is doing nothing else; counts and pictures always are.
const G = () => window.G;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const PLACES = {   // [x, z, heading (rad), hour]
  safehouse: [null, null, Math.PI, 17], night: [null, null, Math.PI, 22],
};
let raf = null;

/** Into the game (past the loading screen and the menu), its own loop stopped: from here on every frame is stepped by hand. */
export async function boot({ preset = 'high' } = {}) {
  for (let i = 0; i < 1200 && !(window.G && G().title); i++) await sleep(100);
  const g = G(); if (!g?.title) throw new Error('the game did not load');
  raf ??= window.requestAnimationFrame; window.requestAnimationFrame = () => 0;
  await sleep(200);
  try { Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => document.getElementById('game') }); } catch { /* set already */ }
  const store = (await import('/src/prefs.js')).store;
  store.set('dynRes', false); store.set('gfxPreset', preset); store.set('adaptive', false);
  g.title.gated = false; const l = document.getElementById('loading'); if (l) l.style.display = 'none';
  if (g.state === 'title') [...document.querySelectorAll('nav button')].find((b) => b.innerText.trim() === 'PLAY').click();
  for (let i = 0; i < 40 && g.state !== 'play'; i++) { await sleep(250); g.advance(1, 1 / 60); }
  g.setState('play'); g.advance(3, 1 / 60);
  g.cheats && (g.cheats.god = true);
  g.gfx.rescued = true; g.gfx.auto = false; g.gfx.pm.forget(); g.gfx.res = 0; g.gfx.apply(preset); g.advance(2, 1 / 60);   // (a slow start makes the game lower its own quality, graphics.js rescue: not while it is being measured)
  return { state: g.state, gpu: g.gfx.pm.info.gpu, timer: !!g.gfx.pm.timer, size: g.gfx.drawSize(), dpr: devicePixelRatio };
}
/** Another graphics level, its own options and nothing lowered. */
export function level(name) { const x = G().gfx; x.pm.forget(); x.name = name; x.apply(name); G().advance(3, 1 / 60); return x.compose(name); }
/** Puts the player somewhere on foot and lets the streets fill. */
export function go(x, z, h = 0, hour = null, settle = 90) {
  const g = G(); if (x != null) g.putOnFoot(x, z, h); if (hour != null) g.clock.set(hour);
  const R = g.gfx.render; g.gfx.render = () => {}; try { g.advance(settle, 1 / 30); } finally { g.gfx.render = R; }
  g.advance(4, 1 / 60);
}

// ---------------------------------------------------------------- processor
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] ?? 0; };
/** Times each system by itself (what it calls that is timed too is taken off it). */
export function targets() {
  const g = G(), r = g.renderer, T = [];
  const add = (o, k, name) => { if (o && typeof o[k] === 'function') T.push([o, k, name || k]); };
  add(g.aiw, 'begin', 'ai.world'); add(g.ais[0] && Object.getPrototypeOf(g.ais[0]), 'update', 'ai.drivers');
  const C = Object.getPrototypeOf(g.playerCar); add(C, 'step', 'car.step'); add(C, 'syncMesh', 'car.syncMesh');
  for (const k of ['peds', 'police', 'combat', 'ejected', 'doors', 'deaths', 'riders', 'fx', 'carfire', 'response', 'wanted', 'aircraft', 'missions', 'places', 'pins', 'hud', 'cues', 'rig', 'screenfx', 'sound', 'radio', 'player', 'tank', 'clock', 'signals', 'aidebug', 'stars', 'phys', 'physics']) add(g[k], 'update', k);
  add(g.sound?.cars, 'update', 'sound.cars'); add(g.sound?.impacts, 'update', 'sound.impacts');
  add(g.peds.crowd, 'cull', 'crowd.cull'); add(g.peds.crowd, 'update', 'crowd.update');
  add(g.city, 'update', 'city.update'); add(g.city.grass, 'update', 'grass'); add(g.island, 'update', 'island'); add(g.city.streetLamps, 'update', 'lamps'); add(g.city.signs, 'update', 'signs');
  add(g.view, 'set', 'view+occluders'); add(g.gfx.shadows, 'place', 'shadows.place'); add(g.gfx.shadows, 'update', 'shadows.update'); add(g.gfx.shadows, 'tagBig', 'shadows.tagBig');
  add(g.gfx.weather, 'update', 'weather'); add(g.gfx, 'render', 'gfx.other'); add(g.gfx.fx, 'render', 'post.other');
  add(g.scene, 'updateMatrixWorld', 'matrices'); add(r, 'render', 'renderer.render'); add(r.shadowMap, 'render', 'shadowmaps');
  for (const p of g.gfx.fx?.composer.passes || []) add(p, 'render', 'pass.' + (p.constructor.name || 'pass'));
  return T;
}
export async function cpu(frames = 120, dt = 1 / 60) {
  const g = G(), T = targets(), stack = [], frame = new Map(), all = new Map(), undo = [];
  for (const [o, k, name] of T) {
    const own = Object.prototype.hasOwnProperty.call(o, k), f = o[k];
    o[k] = function (...a) { const t = performance.now(); stack.push(0); try { return f.apply(this, a); } finally { const d = performance.now() - t, kids = stack.pop(); if (stack.length) stack[stack.length - 1] += d; frame.set(name, (frame.get(name) || 0) + d - kids); } };
    undo.push(() => { if (own) o[k] = f; else delete o[k]; });
  }
  const total = [], gl = g.renderer.getContext(), px = new Uint8Array(4), heap0 = performance.memory?.usedJSHeapSize || 0; let grown = 0, prev = heap0;
  try {
    for (let i = 0; i < frames; i++) {
      frame.clear(); const t = performance.now(); g.advance(1, dt); total.push(performance.now() - t);
      for (const [n, d] of frame) { let a = all.get(n); if (!a) all.set(n, (a = [])); a.push(d); }
      const h = performance.memory?.usedJSHeapSize || 0; if (h > prev) grown += h - prev; prev = h;
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // (outside the timing: the graphics card catches up, so it never holds the next frame back)
      if (i % 20 === 19) await sleep(0);
    }
  } finally { for (const u of undo.reverse()) u(); }
  const rows = [...all].map(([n, a]) => [n, +med(a).toFixed(3), +Math.max(...a).toFixed(2), a.length]).filter((r) => r[1] > 0.015 || r[2] > 0.5).sort((a, b) => b[1] - a[1]);
  const s = [...total].sort((a, b) => a - b);
  return { median: +med(total).toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2), max: +s.at(-1).toFixed(2), kbPerFrame: Math.round(grown / 1024 / frames), rows };
}

// ---------------------------------------------------------------- graphics card
/** Each pass on the graphics card, by the card's own clock (EXT_disjoint_timer_query_webgl2), the median of `frames`. */
export async function gpu(frames = 12) {
  const g = G(), r = g.renderer, gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); if (!ext) return null;
  g.gfx.pm.wants.clear();
  const out = new Map(), pend = [], undo = []; let open = null;
  const begin = (n) => { if (open) gl.endQuery(ext.TIME_ELAPSED_EXT); const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); pend.push([n, q, fr]); open = n; };
  const end = () => { if (open) gl.endQuery(ext.TIME_ELAPSED_EXT); open = null; };
  let fr = 0;
  const wrap = (o, k, n) => { const own = Object.prototype.hasOwnProperty.call(o, k), f = o[k]; o[k] = function (...a) { const was = open; begin(n); try { return f.apply(this, a); } finally { end(); if (was) begin(was); } }; undo.push(() => { if (own) o[k] = f; else delete o[k]; }); };
  for (const p of g.gfx.fx?.composer.passes || []) wrap(p, 'render', p.constructor.name || 'pass');
  wrap(r.shadowMap, 'render', 'shadow maps');
  try {
    for (fr = 0; fr < frames; fr++) { g.advance(1, 1 / 60); await sleep(0); }
  } finally { end(); for (const u of undo.reverse()) u(); }
  for (let i = 0; i < 400 && pend.some(([, q]) => !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)); i++) await sleep(20);
  const per = new Map();
  for (const [n, q, f] of pend) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); if (!per.has(n)) per.set(n, new Array(frames).fill(0)); per.get(n)[f] += ms; }
  let sum = 0; for (const [n, a] of per) { const m = med(a.slice(1)); sum += m; out.set(n, +m.toFixed(2)); }
  return { total: +sum.toFixed(2), disjoint: gl.getParameter(ext.GPU_DISJOINT_EXT), passes: Object.fromEntries([...out].sort((a, b) => b[1] - a[1])) };
}

// ---------------------------------------------------------------- what is drawn
/** Draw calls and triangles of one frame, split into the shadow maps, the scene and the rest; and the scene's by the top-level object they belong to. */
export function counts(top = 16) {
  const g = G(), r = g.renderer, i = r.info.render, parts = {}, map = r.shadowMap, f = map.render, by = new Map();
  const snap = () => [i.calls, i.triangles];
  let sh = [0, 0];
  map.render = function (...a) { const s = snap(); f.apply(this, a); sh[0] += i.calls - s[0]; sh[1] += i.triangles - s[1]; };
  const rb = r.renderBufferDirect; let inShadow = false;
  const f2 = map.render; map.render = function (...a) { inShadow = true; try { f2.apply(this, a); } finally { inShadow = false; } };
  r.renderBufferDirect = function (cam, scene, geo, mat, obj, group) {
    const s = snap(); rb.call(this, cam, scene, geo, mat, obj, group);
    let o = obj; while (o.parent && o.parent.type !== 'Scene') o = o.parent;
    const k = (inShadow ? 'shadow: ' : 'scene: ') + (o.name || obj.name || obj.type + '/' + (mat.name || mat.type)); const e = by.get(k) || [0, 0]; e[0] += i.calls - s[0]; e[1] += i.triangles - s[1]; by.set(k, e);
  };
  try { g.advance(1, 1 / 60); } finally { map.render = f; r.renderBufferDirect = rb; }
  parts.total = snap(); parts.shadow = sh; parts.programs = r.info.programs.length; parts.textures = r.info.memory.textures; parts.geometries = r.info.memory.geometries;
  parts.cars = g.cars.length; parts.peds = g.peds.list.length; parts.ais = g.ais.length;
  parts.by = [...by].sort((a, b) => b[1][0] - a[1][0]).slice(0, top).map(([k, v]) => `${k}: ${v[0]} / ${Math.round(v[1] / 1000)}K`);
  return parts;
}

// ---------------------------------------------------------------- pictures
/** Saves the picture as it is (the test server keeps what is posted to /__save/). */
export async function shot(name, still = true) {
  const g = G(), c = g.renderer.domElement;
  if (still) { const t = g.timeScale; g.timeScale = 0; g.gfx.fx && (g.gfx.fx.time = 0); g.advance(1, 0); g.timeScale = t; }
  const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0);
  const b = await new Promise((r) => o.toBlob(r, 'image/png'));
  await fetch('/__save/' + name, { method: 'POST', body: b }); return `${name} ${o.width}x${o.height}`;
}

// ---------------------------------------------------------------- A against B
/** The graphics card's time for fn(), ms. */
async function gpuOf(gl, ext, fn) {
  const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); fn(); gl.endQuery(ext.TIME_ELAPSED_EXT); gl.flush();
  for (let i = 0; i < 4000 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); i++) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); return ms;
}
/**
 * The same still frame drawn each way by turns, `n` times: { name: median ms, ... }, so that whatever else the computer does falls on all of them alike.
 * ways: { name: [setUp, putBack] }; draw: what is timed ('scene': the scene pass alone, 'all': the whole picture, 'shadow': the maps and the scene).
 */
export async function versus(ways, n = 9, draw = 'scene') {
  const g = G(), r = g.renderer, gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), out = {}, map = r.shadowMap;
  g.gfx.pm.wants.clear(); const fx = g.gfx.fx, s = fx.scenePass, buf = fx.composer.readBuffer;
  const one = draw === 'all' ? () => fx.render(0) : () => { const a = map.autoUpdate; if (draw === 'scene') map.autoUpdate = false; try { s.render(r, null, buf); } finally { map.autoUpdate = a; } };
  for (const k of Object.keys(ways)) out[k] = [];
  for (let i = 0; i <= n; i++) for (const [k, [on, off]] of Object.entries(ways)) {
    on?.(); try { if (!i) one(); const ms = await gpuOf(gl, ext, one); if (i) out[k].push(ms); } finally { off?.(); }
  }
  return Object.fromEntries(Object.entries(out).map(([k, a]) => [k, +med(a).toFixed(2)]));
}

// ---------------------------------------------------------------- the same still picture in two versions of the game
/** Fixed cameras: [eye x, y above the ground, z, target x, y above the eye's ground, z, hour]. */
export const VIEWS = {
  safe: [199.4, 1.9, -6.6, 185, 1.6, -120, 17], capitolio: [262, 1.8, -96, 180, 9, 10, 16], plaza: [-120, 1.8, -140, -60, 3, -60, 10], malecon: [-1427, 2.5, -62, -1330, 3, 110, 18],
  yard: [1395, 2, 30, 1450, 3, -20, 12], vedado: [-835, 2, -140, -700, 4, -268, 9], roof: [150, 45, -150, 420, 0, 90, 15], night: [199.4, 1.9, -6.6, 185, 1.6, -120, 22], nightcap: [262, 1.8, -96, 180, 9, 10, 23],
};
/** Stands the camera at a view with nobody about (cars, people and what moves hidden), every shadow map due, the clock and the weather held. */
export async function view(name) {
  const g = G(), { ground } = await import('/src/ground.js'), [x, y, z, tx, ty, tz, h] = VIEWS[name], gy = ground.y(x, z);
  // the same dry sky in both, its clouds, the wind and the rain's clock stopped at the same moment
  const W = g.gfx.weather, sky = g.clock.sky; if (W) Object.assign(W, { forced: 0, rain: 0, wet: 0, target: 0, time: 0, envRain: 0 });
  if (sky) sky.follow = function (cam) { this.mesh.position.copy(cam.position); this.u.rot.value = 0.4; };
  (await import('/src/foliage.js')).WIND.value.y = 10; const HZ = (await import('/src/atmosphere.js')).WET; HZ.x = HZ.y = HZ.z = 0;
  g.setState('pause'); g.advance(2, 0); g.clock.set(h); if (sky) sky.refresh(); g.debugCam = [x, gy + y, z, tx, gy + ty, tz];
  g.player.mesh.visible = false; g.peds.crowd.near.forEach((q) => { if (q) q.group.visible = false; }); g.peds.crowd.farN = 0;
  for (const c of g.cars) { c.health = Math.max(1, c.health); c.group.visible = false; }
  g.combat.officers.list.forEach((o) => { const m = o.human?.group || o.mesh; if (m) m.visible = false; });
  g.island.update(g.camera ?? g.gfx.camera, 0, 1e4, 400); g.advance(12, 0);
  for (let i = 0; i < 3; i++) { await sleep(60); g.advance(3, 0); }
  for (const c of g.gfx.shadows?.csm?.lights || []) c.shadow.needsUpdate = true;
  g.advance(1, 0); return name;
}
/** The graphics card's time for one still frame: { scene, shadow, all } (ms, medians of n), every cascade drawn. */
export async function still(n = 5) {
  const g = G(), r = g.renderer, gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), fx = g.gfx.fx, s = fx.scenePass, buf = fx.composer.readBuffer, map = r.shadowMap;
  g.gfx.pm.wants.clear(); const L = g.gfx.shadows?.csm?.lights || [], due = () => { for (const l of L) l.shadow.needsUpdate = l.shadow.autoUpdate = true; };
  const T = { scene: [], frame: [], all: [] };
  for (let i = 0; i <= n; i++) {
    map.autoUpdate = false; const a = await gpuOf(gl, ext, () => s.render(r, null, buf)); map.autoUpdate = true;
    due(); const b = await gpuOf(gl, ext, () => s.render(r, null, buf)); due(); const c = await gpuOf(gl, ext, () => fx.render(0));
    if (i) { T.scene.push(a); T.frame.push(b); T.all.push(c); }
  }
  if (n === 1) return { scene: T.scene[0], shadow: T.frame[0] - T.scene[0], post: T.all[0] - T.frame[0], all: T.all[0], ok: Math.min(...T.scene, ...T.frame, ...T.all) > 0.5 };
  const lo = (x) => +Math.min(...x.filter((q) => q > 0.5)).toFixed(2);   // (the quickest: what else the card does only ever adds)
  return { scene: lo(T.scene), shadow: +(lo(T.frame) - lo(T.scene)).toFixed(2), post: +(lo(T.all) - lo(T.frame)).toFixed(2), all: lo(T.all) };
}
