// A crash laboratory: the game's own cars and physics on an empty plate. In the console of /tests/crashlab.html: LAB.car('sedan'), LAB.shot([...]).
import * as THREE from 'three';
import { Car, MODELS } from '/src/car.js';
import { Grid } from '/src/world.js';
import { loadCrash, updateDamage } from '/src/cardamage.js';
import { loadVehicleModels } from '/src/vehmodels.js';
import { loadInteriors } from '/src/interiors.js';
import { stepVehicles } from '/src/physics/vehicles.js';
import { equivalent, stageOf } from '/src/physics/structure.js';
import * as stages from '/src/physics/stages.js';
import { Bodies, world } from '/src/physics/bodies.js';
import { Damage } from '/src/cardamage.js';
import { sunMaps } from '/src/shadows.js';
import { flushAll } from '/src/physics/marks.js';

export async function boot() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; sunMaps(renderer);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.setSize(1200, 800); document.body.append(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#aebccb');
  const sun = new THREE.DirectionalLight('#fff2dc', 3.2); sun.position.set(9, 14, 8); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 60 }); sun.shadow.mapSize.set(2048, 2048);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6d6a64', roughness: 1 })); floor.receiveShadow = true;
  scene.add(sun, sun.target, new THREE.HemisphereLight('#cfe0ff', '#7a7264', 1.5), floor);
  await Promise.all([loadCrash(), loadVehicleModels(), loadInteriors()]);
  world.bodies = new Bodies(scene, 80);
  const L = { stages, Damage, world, THREE, renderer, scene, sun, MODELS, cars: [], grid: new Grid(), camera: new THREE.PerspectiveCamera(32, 1, 0.1, 300) };
  L.car = (model, x = 0, z = 0, heading = 0, v = 0, o = {}) => { const c = new Car(scene, { model, x, z, heading, ...o }); c.vx = Math.sin(heading) * v; c.vz = Math.cos(heading) * v; c.driver = o.driver ?? null; c.syncMesh(0); L.cars.push(c); return c; };
  /** A car brought to given stages: { front: 12, left: 5, ... } (or [stage, u, width]: where on that side the weight of it is). */
  L.stage = (model, x, z, heading, z0, o) => { const c = L.car(model, x, z, heading, 0, o); for (const [n, v] of Object.entries(z0)) { const i = stages.ZONES.indexOf(n); Array.isArray(v) ? stages.setStage(c.frame, i, ...v) : stages.setStage(c.frame, i, v); } const d = Damage.of(c); d.judge(); d.bend(); c.syncMesh(0); return c; };
  L.clear = () => { world.bodies.clear(); for (const c of L.cars) c.remove(scene); L.cars.length = 0; L.grid = new Grid(); for (const b of L.blocks || []) scene.remove(b); L.blocks = []; };
  L.wall = (x, z, hx, hz, a = 0, o = {}) => { const b = L.grid.add({ cx: x, cz: z, hx, hz, a, h: 3, ...o }); const m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, o.h ?? 1.6, hz * 2), new THREE.MeshStandardMaterial({ color: '#b8a58c' })); m.position.set(x, (o.h ?? 1.6) / 2, z); m.rotation.y = a; m.castShadow = true; scene.add(m); (L.blocks ||= []).push(m); return b; };
  /** Pictures side by side: views = [{ at: [x,y,z], from: [dx,dy,dz], fov }], w × h each, `cols` across. The canvas shows them. */
  L.shot = (views, w = 400, h = 300, cols = 3) => {
    flushAll(); const rows = Math.ceil(views.length / cols); renderer.setPixelRatio(1); renderer.setSize(w * cols, h * rows); renderer.setScissorTest(true);
    views.forEach((v, i) => { const X = (i % cols) * w, Y = (rows - 1 - Math.floor(i / cols)) * h; renderer.setViewport(X, Y, w, h); renderer.setScissor(X, Y, w, h); const c = L.camera, [x, y, z] = v.at; c.aspect = w / h; c.fov = v.fov || 32; c.updateProjectionMatrix(); c.position.set(x + v.from[0], y + v.from[1], z + v.from[2]); c.lookAt(x, y, z); sun.position.set(x + 9, 14, z + 8); sun.target.position.set(x, 0, z); renderer.render(scene, c); });
    renderer.setScissorTest(false); return `${w * cols}x${h * rows}`;
  };
  /** Runs the game's own physics for `sec` seconds, 60 pictures a second; `each(t)` after every one. */
  L.run = (sec, each) => { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { for (const c of L.cars) c.impact = 0; stepVehicles(L.cars, [], 1 / 60, L.grid); for (const c of L.cars) { c.syncMesh(1 / 60); if (c.impact > (c.hardest || 0)) c.hardest = c.impact; } world.bodies.grid = L.grid; world.bodies.update(1 / 60, L.cars); updateDamage(1 / 60, null, L.cars); each?.(i / 60); } };
  /** What became of a car: speed, spin, how deep each face is crushed (cm, by strip), the stage of each, its health. */
  L.report = (c) => { const S = c.frame, r = (v, k = 10) => Math.round(v * k) / k; return { model: c.model, x: r(c.x), z: r(c.z), v: r(c.speed), yaw: r(c.yaw, 100), turn: r((c.heading * 180) / Math.PI), hit: r(c.hardest || 0), hp: r(c.health), crush: S.faces.map((f) => [...f.C].map((v) => Math.round(v * 100)).join(' ')), kJ: S.faces.map((f) => r(f.E / 1000)), stage: S.faces.map((f) => r(stageOf(equivalent(f.E, c.spec.mass)))) }; };
  return L;
}
/** Six cars of a model into a wall at rising speeds, and what became of each: window.SIX('coupe'). */
export function six(L, model, colors, speeds = [4, 7, 11, 16, 22, 30]) {
  L.clear(); L.wall(15, 5.5, 24, 0.5); const A = speeds.map((v, i) => L.car(model, i * 6, 5 - L.MODELS[model].len / 2 - v * 0.1, 0, v, { driver: 'x', colors })); L.run(2); L.shot(A.map((c) => ({ at: [c.x, 0.72, c.z + 1.0], from: [3.6, 1.7, 2.9], fov: 33 })), 326, 250, 3);
  return A.map((c, i) => `${speeds[i]} m/s: stage ${c.damage?.stages.front.toFixed(1)}, ${(c.frame.faces[0].peak() * 100).toFixed(1)} cm, ${JSON.stringify(c.damage?.state)}, lamps ${c.damage?.lamps.map(Number).join('')}, health ${Math.round(c.health)}`).join('\n');
}
/** The usual crashes between cars and with things, four at once. */
export function mixed(L) {
  L.clear(); const X = { driver: 'x' }, a = L.car('sedan', 0, 0, 0, 14, { ...X, colors: ['#3fa7a0', '#efe8d8'] }), b = L.car('volga', 0.7, 7, Math.PI, 12, X); const c = L.car('muscle', 12, 0, 0, 15, X), d = L.car('chevy', 12.3, 5.5, Math.PI / 2, 0, { ...X, colors: ['#6fb1c9', '#f1ede0'] }); L.wall(24.5, 4.5, 0.15, 0.15); const e = L.car('coupe', 24, 0, 0, 13, { ...X, colors: ['#f08a3c', '#f4ecdc'] }), g = L.car('police', 36, 0, 0, 16, X), h = L.car('cabrio', 36.3, 7, 0, 2, { ...X, colors: ['#2f64b0', '#f4ecdc'] }); L.wall(49.9, 6, 0.4, 12); const q = L.car('sedan', 48, -8, 0.16, 16, { ...X, colors: ['#e8c35a', '#f1ead8'] }); L.run(1.6);
  const see = (c, f, z) => { const s = Math.sin(c.heading), k = Math.cos(c.heading); return { at: [c.x + s * z, 0.72, c.z + k * z], from: [f[0] * k + f[2] * s, f[1], -f[0] * s + f[2] * k], fov: 33 }; };
  L.shot([see(a, [3.6, 1.7, 2.9], 1), see(d, [4.2, 1.6, 0.6], 0), see(e, [3.4, 1.9, 3.1], 1), see(h, [3.2, 1.8, -3.4], -1), see(q, [4.4, 1.5, 1.4], 0), see(b, [3.6, 1.7, 2.9], 1)], 326, 250, 3);
  return [a, b, c, d, e, g, h, q].map((c) => `${c.model}: ${Object.entries(c.damage?.stages || {}).filter(([, v]) => v >= 0.5).map(([n, v]) => n + ' ' + v.toFixed(1)).join(', ')} | ${c.frame.faces.map((f) => (f.peak() * 100).toFixed(0)).join('/')} cm ${JSON.stringify(c.damage?.state || {})} hp ${Math.round(c.health)} ${c.rolling ? 'ROLLING' : ''}`).join('\n');
}
/** How a model drives: grip, a slalom, a handbrake turn. */
export function drives(L, model) {
  const r = { model }, mk = (v = 0) => { L.clear(); return L.car(model, 0, 0, 0, v, { driver: 'x' }); }, f = (v) => +v.toFixed(2); let c = mk(), t = 0; L.run(12, () => { t += 1 / 60; c.setControls(1, 0, 0, false, 1 / 60, true); if (!r.to60 && c.vF > 16.67) r.to60 = f(t); });
  c = mk(16.67); L.run(4, () => c.setControls(0, 1, 0, false, 1 / 60, true)); r.stopFrom60 = f(c.z); c = mk(15); let a = 0; L.run(3, () => { c.setControls(0.35, 0, 1, false, 1 / 60, true); a = Math.max(a, Math.abs(c.vF * c.yaw)); }); r.lateral = f(a);
  for (const v of [14, 25]) { c = mk(v); let k = 0, m = 0; L.run(6, () => { c.setControls(0.3, 0, Math.sin(++k / 20) * 0.6, false, 1 / 60, true); m = Math.max(m, c.slip); }); r['slalom' + v] = f(m); } c = mk(17); L.run(2.5, () => c.setControls(0, 0, 1, true, 1 / 60, true)); r.handbrakeTurn = f(c.heading); return JSON.stringify(r);
}
/** Runs a scene and says whether anything in it rolled over: `make` returns the cars. */
export function rolls(L, name, make, sec = 6) {
  L.clear(); const cs = make(), m = cs.map(() => ({ at: null, turned: 0, bad: false })); let t = 0; L.run(sec, () => { t += 1 / 60; cs.forEach((c, i) => { if (c.health < 99.5) { c.handbrake = true; c.throttle = 0; } if (c.rolling) { m[i].at ??= t; m[i].turned = Math.max(m[i].turned, c.rolling.turned); } if (![c.x, c.z, c.vx, c.vz, c.heading].every(Number.isFinite) || Math.abs(c.group.position.y) > 6) m[i].bad = true; }); });
  return name + ': ' + cs.map((c, i) => `${c.model} ${m[i].at === null ? 'stayed down' : `up at ${m[i].at.toFixed(1)} s, turned ${Math.round(m[i].turned * 57.3)}°, ${c.overturned ? (c.rolling.up < -0.6 ? 'on its roof' : 'on its side') : c.rolling ? 'STILL MOVING' : 'back on its wheels'}`} at ${Math.hypot(c.x, c.z).toFixed(0)} m, roof ${(Math.max(...c.frame.roof) * 100).toFixed(0)} cm, health ${Math.round(c.health)}${m[i].bad ? ' BAD NUMBERS' : ''}`).join(' | ');
}
export async function rollovers(L) {
  const { surface } = await import('/src/fx.js'), was = surface.car, out = [], X = { driver: 'x' }; surface.car = (x) => (x > 5 ? 0.14 : 0);
  for (const m of ['sedan', 'jeep']) for (const v of [5, 9, 13, 18]) out.push(rolls(L, `sideways into a kerb at ${v} m/s`, () => { const c = L.car(m, 0, 0, 0, 0, X); c.vx = v; c.vz = 4; return [c]; })); surface.car = was;
  for (const [m, v] of [['sedan', 14], ['sedan', 26], ['jeep', 14], ['jeep', 23]]) out.push(rolls(L, `struck in the side by a ${m} at ${v} m/s`, () => [L.car('coupe', 0, 0, Math.PI / 2, 0, X), L.car(m, 0, -6, 0, v, X)])); return out.join('\n');
}

/** People in front of cars, one each: `cases` = [{ model, v, heading, off (m from the car's middle), lethal, brake, blast }]. Returns what became of each; pictures at `frames` (s). */
export async function people(L, cases, frames = [0.12, 0.35, 0.8, 1.6, 3], opt = {}) {
  const { createHuman, CIVILIANS } = await import('/src/humans.js'), { Deaths } = await import('/src/deaths.js'), { loadPeople } = await import('/src/peopleasset.js').catch(() => ({})); if (loadPeople && !people.ready) { await loadPeople(); people.ready = true; }
  L.clear(); for (const h of people.old || []) L.scene.remove(h.group); people.old = []; const heard = [], g = { cars: L.cars, grid: L.grid, sound: { thud: (s) => heard.push(+s.toFixed(2)) }, fx: null, player: null }, D = new Deaths(g), X = { driver: 'x' };
  const S = cases.map((k, i) => { const x = i * 7, h = createHuman(opt.look || CIVILIANS[i % CIVILIANS.length], 1), c = k.model ? L.car(k.model, x + (k.off || 0), -L.MODELS[k.model].len / 2 - 0.35, 0, k.v, X) : null; people.old.push(h); L.scene.add(h.group); h.group.position.set(x, 0, 0); h.group.rotation.y = k.heading || 0; h.update(0.016, { speed: 1.2 }); return { k, x, h, c, max: 0, low: 9, far: 0, stretch: 0, odd: 0 }; });
  for (const s of S) { const dz = 1; s.d = D.start(s.h, { x: s.x, z: 0, heading: s.k.heading || 0, lethal: !!s.k.lethal, lie: s.k.lie ?? 2, info: { kind: s.k.blast ? 'blast' : 'car', power: s.k.blast || Math.min(1.7, s.k.v / 14), speed: s.k.v, dx: 0, dz } }); }
  const shots = [], sec = opt.sec ?? 7; let t = 0, ms = 0, n = 0, f = 0; const v = new THREE.Vector3(), rows = opt.cols ? frames.length : Math.min(frames.length, 9), W = opt.cols || S.length, H = opt.cols ? Math.ceil(frames.length / W) : rows; L.renderer.setPixelRatio(1); L.renderer.setSize((opt.w || 230) * W, (opt.h || 180) * H); L.renderer.setScissorTest(true); L.renderer.clear();
  L.run(sec, () => {
    t += 1 / 60; const t0 = performance.now(); D.update(1 / 60); ms += performance.now() - t0; n++; for (const s of S) if (s.c && s.k.brake !== false) { s.c.setControls(0, 1, 0, false, 1 / 60, true); }
    for (const s of S) { s.h.bones.Hips.getWorldPosition(v); s.far = Math.max(s.far, Math.hypot(v.x - s.x, v.z)); s.max = Math.max(s.max, v.y); if (t > 1) s.low = Math.min(s.low, v.y); if (!Number.isFinite(v.x + v.y + v.z)) s.odd++; if (s.d.rod) for (const [i, j, l] of s.d.rod) { const P = s.d.p, m = Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]) / l; s.stretch = Math.max(s.stretch, Math.abs(m - 1)); } if (s.d.joints && !s.d.rise) { const q = s.d.joints.strain(); for (const [n, a] of Object.entries(q)) if (a > (s.strain?.[n] || 0)) (s.strain ??= {})[n] = a; s.now = q; } if (s.d.asleep && !s.rest) { s.rest = t; s.lay = Math.max(0, ...Object.values(s.now)); s.as = s.d.want?.name; } if (s.d.rise && !s.up) s.up = t; if (s.d.done && !s.end) s.end = t; }
    if (f < rows && t >= frames[f]) { S.forEach((s, i) => { const w = opt.w || 230, h = opt.h || 180, at = opt.cols ? f % W : i, Y = (H - 1 - (opt.cols ? Math.floor(f / W) : f)) * h; if (opt.cols && i !== (opt.who || 0)) return; L.renderer.setViewport(at * w, Y, w, h); L.renderer.setScissor(at * w, Y, w, h); s.h.bones.Hips.getWorldPosition(v); const c = L.camera; c.aspect = w / h; c.fov = 34; c.updateProjectionMatrix(); const q = opt.from || [4.6, 1.7, 1.6]; c.position.set(v.x + q[0], Math.max(0.5, v.y * 0.4 + q[1]), v.z + q[2]); c.lookAt(v.x, v.y * 0.75 + 0.1, v.z); L.sun.target.position.copy(v); L.sun.position.copy(v).add(new THREE.Vector3(6, 14, 8)); L.renderer.render(L.scene, c); }); f++; }
  });
  L.renderer.setScissorTest(false); return S.map((s) => `${s.k.blast ? `blast ${s.k.blast}` : `${s.k.model} ${s.k.v} m/s`}${s.k.lethal ? ' (dies)' : ''}: ${s.d.constructor.name}, thrown ${s.far.toFixed(1)} m, hips up to ${s.max.toFixed(2)} m, down to ${s.low.toFixed(2)}, still at ${s.rest?.toFixed(1) ?? '-'} s, rises ${s.up?.toFixed(1) ?? '-'}, on his feet ${s.end?.toFixed(1) ?? '-'}, hardest ${s.d.hurt?.toFixed(1)}, bones stretched ${(s.stretch * 100).toFixed(0)} %, past the joints' range by at most ${Object.entries(s.strain || {}).map(([n, a]) => `${n} ${a.toFixed(0)}`).join(' ')}°, lying ${s.lay?.toFixed(0) ?? '-'}° (${s.as})${s.odd ? ' BAD NUMBERS' : ''}`).join('\n') + `\n${(ms / n / S.length).toFixed(3)} ms a body a frame`;
}
/** The same blows many times over: does anybody ever fly further than the blow can throw him, come apart, or not come to rest? */
export async function falls(L, n = 6, look) {
  const out = []; for (const [model, v] of [['sedan', 5], ['sedan', 9], ['coupe', 14], ['jeep', 8], ['jeep', 13], ['volga', 11], [null, 0.8], [null, 1.4]]) { const r = await people(L, Array.from({ length: n }, (_, i) => ({ model, v, blast: model ? 0 : v, heading: i * 1.05, off: model ? (i % 3 - 1) * 0.5 : 0, lie: 1, lethal: i % 3 === 2 })), [9], { w: 4, h: 4, sec: 6.5, look }), g = (re) => r.split('\n').slice(0, n).map((q) => +(q.match(re)?.[1] ?? 99)); const far = g(/thrown ([\d.]+)/), up = g(/up to ([\d.]+)/), rest = g(/still at ([\d.]+)/), st = g(/stretched (\d+)/), lay = g(/lying (\d+)/), most = r.split('\n').slice(0, n).map((q) => Math.max(...(q.match(/at most ([^°]*)°/)?.[1].match(/\d+/g) || [0]).map(Number))); out.push(`${model ?? 'blast'} ${v}: thrown ${Math.min(...far)}..${Math.max(...far)} m, up to ${Math.max(...up)} m, at rest by ${Math.max(...rest)} s, stretch ${Math.max(...st)} %, joints past their range ${Math.max(...most)}° at the worst moment, ${Math.max(...lay)}° lying${r.includes('BAD') ? ' BAD NUMBERS' : ''}`); }
  return out.join('\n');
}
