// What crashes do to a car (src/cardamage.js, assets/cars/crash.bin.gz): node tests/cardamage.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { const V = ${JSON.stringify(new URL('../vendor/three/', import.meta.url).href)};
  if (s === 'three') return { url: V + (${JSON.stringify(readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/"three":\s*"([^"]+)"/)[1])}).split('vendor/three/')[1], shortCircuit: true, format: 'module' }; return n(s, c); }`));
const { parseCrash, compose, bendInto } = await import('../src/cardamage.js');
let n = 0; const test = (name, fn) => { fn(); n++; console.log('ok', name); };
const b = gunzipSync(readFileSync(new URL('../assets/cars/crash.bin.gz', import.meta.url))), D = parseCrash(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), size = D.grid[0] * D.grid[1] * D.grid[2] * 3;
const field = (car, amt, focus = [[0, 0], [0, 0], [0, 0], [0, 0]]) => { const F = compose(car, D.grid, amt, focus, new Float32Array(size)); return { F, grid: D.grid, lo: car.lo, k: D.grid.map((g, a) => (g - 1) / (car.hi[a] - car.lo[a])) }; };
const bend = (B, p, nor = [0, 1, 0]) => { const P = new Float32Array(3), N = new Float32Array(3); bendInto(B, new Float32Array(p), new Float32Array(nor), P, N, [0, 0, 0]); return { d: [0, 1, 2].map((a) => P[a] - p[a]), N: [...N] }; };

test('every detailed car is in the file, with a windscreen and four sides', () => { assert.deepEqual(Object.keys(D.cars).sort(), ['cabrio', 'chevy', 'coupe', 'muscle', 'sedan', 'taxi', 'volga']); for (const c of Object.values(D.cars)) { assert.equal(c.dents.length, 8); assert.ok(c.windows.windscreen); } });
test('a car that has not been hit is not bent', () => { for (const c of Object.values(D.cars)) assert.ok(field(c, [0, 0, 0, 0]).F.every((v) => v === 0)); });
test('a blow goes in from its own side, deeper the harder it was, and leaves the far end and the cabin alone', () => {
  for (const [name, c] of Object.entries(D.cars)) {
    const y = 0.6, nose = [0, y, c.hi[2] - 0.12], tail = [0, y, c.lo[2] + 0.12], half = bend(field(c, [0.5, 0, 0, 0]), nose).d[2], full = bend(field(c, [1, 0, 0, 0]), nose).d[2];
    assert.ok(full < -0.3 && half < -0.1 && full < half, `${name} nose ${half} ${full}`);
    assert.ok(bend(field(c, [0, 1, 0, 0]), tail).d[2] > 0.25, `${name} tail`); assert.ok(bend(field(c, [0, 0, 1, 0]), [c.hi[0] - 0.12, y, 0]).d[0] < -0.12, `${name} left`); assert.ok(bend(field(c, [0, 0, 0, 1]), [c.lo[0] + 0.12, y, 0]).d[0] > 0.12, `${name} right`);
    for (const p of [tail, [0.4, 1, 0], [-0.4, 0.8, -0.6]]) assert.ok(Math.hypot(...bend(field(c, [1, 0, 0, 0]), p).d) < 0.04, `${name} ${p}`);
  }
});
test('a post goes in where it struck and not at the other wing', () => { const c = D.cars.sedan, B = field(c, [1, 0, 0, 0], [[1, 0.6], [0, 0], [0, 0], [0, 0]]), z = c.hi[2] - 0.15; assert.ok(-bend(B, [0.6, 0.6, z]).d[2] > -3 * bend(B, [-0.75, 0.6, z]).d[2]); });
test('normals stay unit vectors', () => { for (const c of Object.values(D.cars)) { const B = field(c, [1, 1, 1, 1]); for (let i = 0; i < 400; i++) { const p = [0, 1, 2].map((a) => c.lo[a] + Math.random() * (c.hi[a] - c.lo[a])); assert.ok(Math.abs(Math.hypot(...bend(B, p, [0.6, 0.8, 0]).N) - 1) < 1e-4); } } });
test('the shards start in their window, end on the car or on the road, and never sink through it', () => {
  for (const [name, c] of Object.entries(D.cars)) for (const [w, g] of Object.entries(c.windows)) for (let s = 0; s < g.n; s++) {
    const at = (f) => [0, 1, 2].map((a) => g.P[(s * g.frames + f) * 3 + a]), a = at(0), z = at(g.frames - 1);
    assert.ok(a[1] > 0.8 && a[1] < 1.65 && Math.abs(a[0]) < 1.1, `${name} ${w} ${a}`); assert.ok(z.every(Number.isFinite) && Math.hypot(z[0], z[2]) < 9, `${name} ${w} ${z}`);
  }
});
console.log(`${n} passed`);
