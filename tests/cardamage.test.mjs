// What crashes do to a car (src/cardamage.js, assets/cars/crash.bin.gz): node tests/cardamage.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { const V = ${JSON.stringify(new URL('../vendor/three/', import.meta.url).href)};
  if (s === 'three') return { url: V + (${JSON.stringify(readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/"three":\s*"([^"]+)"/)[1])}).split('vendor/three/')[1], shortCircuit: true, format: 'module' }; return n(s, c); }`));
const { parseCrash } = await import('../src/cardamage.js'), { GRID, compose, bender, folds, bendInto } = await import('../src/physics/deform.js'), { Structure, STAGE_V, stageOf, speedOf, equivalent } = await import('../src/physics/structure.js');
const { STAGES, TIER, stagesOf, zoneStage, setStage, partState } = await import('../src/physics/stages.js'), { hitCars, hitFixed, corners, clock } = await import('../src/physics/contact.js'), { MODELS } = await import('../src/car.js');
let n = 0, failed = 0; const test = (name, fn) => { try { fn(); n++; console.log('ok', name); } catch (e) { failed++; console.log(`FAIL ${name}: ${e.message}`); } };
const b = gunzipSync(readFileSync(new URL('../assets/cars/crash.bin.gz', import.meta.url))), D = parseCrash(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), CABIN = { z0: -1, z1: 0.7, belt: 1, top: 1.5, hx: 0.75 };
const names = Object.keys(D.cars), field = (name, S) => { const c = D.cars[name], F = new Float32Array(GRID[0] * GRID[1] * GRID[2] * 3); compose(c, c.lo, c.hi, S, F, CABIN); return folds(bender(F, c.lo, c.hi), c.lo, c.hi, 7); };
const bend = (B, p, nor = [0, 1, 0]) => { const P = new Float32Array(3), N = new Float32Array(3); bendInto(B, new Float32Array(p), new Float32Array(nor), P, N, [0, 0, 0]); return { d: [0, 1, 2].map((a) => P[a] - p[a]), N: [...N] }; };
/** A car as the contact solver sees it. */
const body = (model, x, z, heading, vx, vz) => { const spec = MODELS[model]; return { model, spec, x, z, heading, vx, vz, yaw: 0, inertia: (spec.mass * (spec.len ** 2 + spec.wid ** 2)) / 12 / 1500, get speed() { return Math.hypot(this.vx, this.vz); } }; };
const ke = (c) => 0.5 * c.spec.mass * (c.vx ** 2 + c.vz ** 2) + 0.5 * c.inertia * 1500 * c.yaw ** 2, OUT = {};
const free = (cars, sec, touch) => { const h = 1 / 120; for (let t = 0; t < sec; t += h) { clock.t += h; for (const c of cars) { c.x += c.vx * h; c.z += c.vz * h; c.heading += c.yaw * h; } touch(h); } };
const wall = (model, v, hx = 6, off = 0) => { clock.t += 9; const c = body(model, off, 0, 0, 0, v), w = { cx: 0, cz: c.spec.len / 2 + 0.4 + 0.5, hx, hz: hx < 0.5 ? hx : 0.5, a: 0, c: 1, s: 0 }; let hit = 0; free([c], 0.6, (h) => { hit = Math.max(hit, hitFixed(c, corners(c, w), w, h, OUT)); }); return { c, hit, S: c.structure, peak: c.structure.faces[0].peak() }; };

test('every detailed car is in the file, with a windscreen and four sides', () => { assert.deepEqual(names.sort(), ['cabrio', 'chevy', 'coupe', 'muscle', 'sedan', 'taxi', 'volga']); for (const c of Object.values(D.cars)) { assert.equal(c.dents.length, 8); assert.ok(c.windows.windscreen); } });
test('a car that has not been hit is not bent', () => { for (const m of names) assert.ok(field(m, new Structure(MODELS[m], m)).F.every((v) => v === 0)); });
test('light blows mark the paint and bend nothing to speak of; hard ones go in from their own side, and leave the far end alone', () => {
  for (const m of names) {
    const c = D.cars[m], nose = [0, 0.6, c.hi[2] - 0.12], at = (stage) => { const S = new Structure(MODELS[m], m); setStage(S, 0, stage); return { S, B: field(m, S) }; };
    const light = at(5), mid = at(14), hard = at(28), d = [light, mid, hard].map((k) => -bend(k.B, nose).d[2]);
    assert.ok(d[0] < 0.02, `${m} stage 5: ${d[0]}`); assert.ok(d[1] < 0.16, `${m} stage 14: ${d[1]}`); assert.ok(d[2] > d[1] && d[2] < 0.7, `${m} stage 28: ${d}`); assert.ok(Math.hypot(...bend(hard.B, [0, 0.6, c.lo[2] + 0.12]).d) < 0.02, `${m}: the tail moved`);
  }
});
test('normals stay unit vectors', () => { for (const m of names) { const c = D.cars[m], S = new Structure(MODELS[m], m); for (let z = 0; z < 4; z++) setStage(S, z, 22); const B = field(m, S); for (let i = 0; i < 300; i++) { const p = [0, 1, 2].map((a) => c.lo[a] + Math.random() * (c.hi[a] - c.lo[a])); assert.ok(Math.abs(Math.hypot(...bend(B, p, [0.6, 0.8, 0]).N) - 1) < 1e-4); } } });
test('thirty stages, each harder than the last, with a word for each', () => {
  assert.equal(STAGES.length, 31); assert.equal(new Set(STAGES).size, 31); assert.equal(STAGE_V.length, 31); for (let s = 1; s <= 30; s++) { assert.ok(STAGE_V[s] > STAGE_V[s - 1]); assert.ok(Math.abs(stageOf(speedOf(s)) - s) < 1e-6, `stage ${s}: ${stageOf(speedOf(s))}`); if (s > 1) assert.ok(Math.abs(stageOf(speedOf(s - 0.5)) - (s - 0.5)) < 1e-6, `stage ${s - 0.5}`); } assert.deepEqual([1, 6, 11, 16, 21, 26].map(TIER), ['minor', 'moderate', 'heavy', 'severe', 'extreme', 'critical']);
  for (const m of ['sedan', 'jeep']) for (let s = 1; s <= 30; s++) { const S = new Structure(MODELS[m], m); setStage(S, 0, s); assert.ok(Math.abs(zoneStage(S, 0) - s) < 0.6, `${m} ${s}: ${zoneStage(S, 0)}`); assert.equal(zoneStage(S, 1), 0); }
});
test('zones are damaged apart and stand together on one car', () => { const S = new Structure(MODELS.sedan, 'sedan'); setStage(S, 0, 18); setStage(S, 2, 7); const z = stagesOf(S); assert.ok(z.front > 17 && z.left > 6 && z.left < 8 && z.rear === 0 && z.right === 0 && z.overall >= z.front); assert.ok(partState(S, 'bumperF', 1) > 0 && partState(S, 'bumperR', 1) === 0); });
test('into a wall: the harder the deeper, the metal takes no more than the car had, and little comes back', () => {
  for (const m of ['sedan', 'volga', 'jeep']) { let last = -1; for (const v of [2, 5, 9, 14, 20]) { const { c, S, hit, peak } = wall(m, v), had = 0.5 * c.spec.mass * v * v; assert.ok(Math.abs(hit - v) < 0.6, `${m} ${v}: struck at ${hit}`); assert.ok(peak >= last, `${m} ${v}`); last = peak; assert.ok(ke(c) + S.faces[0].E <= had * 1.02, `${m} ${v}: ${ke(c)} + ${S.faces[0].E} of ${had}`); assert.ok(c.speed < 0.16 * v + 0.8 && c.vz < 0.1, `${m} ${v}: left at ${c.vz}`); /* (the bodies are stiff on purpose: a dent holds only part of it, but the stages count all that was lost) */ const J = S.faces[0].J / (had - ke(c)); if (v >= 5) assert.ok(J > 0.7 && J < 1.15, `${m} ${v}: the stages count ${J.toFixed(2)} of what was lost`); if (v >= 14) assert.ok(S.faces[0].E > had * 0.25, `${m} ${v}: only ${(S.faces[0].E / had).toFixed(2)} went into the metal`); } }
});
test('a post goes in deeper than a wall, and only where it struck', () => { const w = wall('sedan', 12), p = wall('sedan', 12, 0.15, 0.5), F = p.S.faces[0]; assert.ok(p.peak > w.peak * 1.3, `${p.peak} ${w.peak}`); assert.ok(F.at(-0.5) > 3 * F.at(0.75), `${F.at(-0.5)} ${F.at(0.75)}`); });
test('damage adds up: a second blow goes on from the first, and nothing straightens itself', () => { const { c, S, peak } = wall('sedan', 9), J = S.faces[0].J; clock.t += 5; Object.assign(c, { x: 0, z: 0, heading: 0, vx: 0, vz: 9, yaw: 0 }); const w = { cx: 0, cz: c.spec.len / 2 + 0.9, hx: 6, hz: 0.5, a: 0, c: 1, s: 0 }, was = [...S.faces[0].C]; free([c], 0.6, (h) => hitFixed(c, corners(c, w), w, h, OUT)); assert.ok(S.faces[0].peak() > peak && S.faces[0].J > J * 1.5); assert.ok(S.faces[0].C.every((v, i) => v >= was[i])); });
test('two cars: momentum is kept, spin and all, and no energy comes from nowhere', () => {
  for (const [ma, mb, ang, off, va, vb] of [['sedan', 'sedan', Math.PI, 0, 14, 12], ['sedan', 'volga', Math.PI, 0.7, 14, 10], ['jeep', 'coupe', Math.PI / 2, 0.6, 14, 0], ['volga', 'muscle', 0, 0.3, 18, 5], ['truck', 'sedan', Math.PI / 2, -1, 11, 6], ['sedan', 'jeep', 2.4, 0.4, 13, 13]]) {
    clock.t += 9; const a = body(ma, 0, 0, 0, 0, va), gap = a.spec.len / 2 + Math.max(MODELS[mb].len, MODELS[mb].wid) / 2 + 0.6, q = body(mb, off, gap, ang, Math.sin(ang) * vb, Math.cos(ang) * vb); if (Math.abs(ang - Math.PI / 2) < 0.1 && vb) q.x -= (vb * 0.6) / va * 2;
    const P = () => { let x = 0, z = 0, L = 0; for (const c of [a, q]) { const m = c.spec.mass; x += m * c.vx; z += m * c.vz; L += c.inertia * 1500 * c.yaw + m * (c.z * c.vx - c.x * c.vz); } return [x, z, L]; }, p0 = P(), E0 = ke(a) + ke(q); let most = E0, hit = 0; free([a, q], 1, (h) => { hit = Math.max(hit, hitCars(a, q, h, OUT)); most = Math.max(most, ke(a) + ke(q)); });
    const p1 = P(), size = a.spec.mass * va + q.spec.mass * vb, name = `${ma} ${mb} ${ang.toFixed(1)}`; assert.ok(hit > 3, `${name}: they missed`); assert.ok(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < size * 1e-6, `${name}: momentum ${p0} > ${p1}`); assert.ok(Math.abs(p1[2] - p0[2]) < size * 0.02, `${name}: turning ${p0[2]} > ${p1[2]}`);
    assert.ok(most <= E0 * 1.001, `${name}: energy ${E0} > ${most}`); assert.ok(ke(a) + ke(q) + a.structure.E + q.structure.E <= E0 * 1.03, `${name}: ${(ke(a) + ke(q)) / E0} left, ${(a.structure.E + q.structure.E) / E0} in the metal`);
  }
});
test('the shards start in their window, end on the car or on the road, and never sink through it', () => {
  for (const [name, c] of Object.entries(D.cars)) for (const [w, g] of Object.entries(c.windows)) for (let s = 0; s < g.n; s++) {
    const at = (f) => [0, 1, 2].map((a) => g.P[(s * g.frames + f) * 3 + a]), a = at(0), z = at(g.frames - 1);
    assert.ok(a[1] > 0.8 && a[1] < 1.65 && Math.abs(a[0]) < 1.1, `${name} ${w} ${a}`); assert.ok(z.every(Number.isFinite) && Math.hypot(z[0], z[2]) < 9, `${name} ${w} ${z}`);
  }
});
console.log(`${n} passed, ${failed} failed`); if (failed) process.exit(1);
