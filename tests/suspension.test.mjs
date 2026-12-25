// A car's springs (src/suspension.js): node tests/suspension.test.mjs
import assert from 'node:assert/strict';
import { Suspension } from '../src/suspension.js';
let n = 0; const test = (name, fn) => { fn(); n++; console.log('ok', name); };
const SEDAN = { len: 5.4, wid: 2, wheelR: 0.36, wheelbase: 3 }, FLAT = [0, 0, 0, 0], dt = 1 / 60;
const run = (s, secs, f) => { const out = []; for (let t = 0; t < secs; t += dt) { f(t); out.push([s.y, s.p, s.r, s.air]); } return out; };

test('standing on flat ground it stays exactly where it is', () => { const s = new Suspension(SEDAN); run(s, 3, () => s.step(dt, 0, 0, 0, FLAT)); assert.ok(Math.abs(s.dy) < 1e-6 && s.air === 0); assert.ok(s.settle(FLAT) && s.dy === 0); });
test('braking puts the nose down, and it comes back up past level when the brakes are let go', () => {
  const s = new Suspension(SEDAN); run(s, 2, () => s.step(dt, 0, 0, 0, FLAT, -8)); assert.ok(s.p > 0.03 && s.p < 0.09, `${s.p}`);
  const back = run(s, 2, () => s.step(dt, 0, 0, 0, FLAT, 0)); assert.ok(Math.min(...back.map((b) => b[1])) < -0.008);
});
test('in a bend towards the driver\'s side it leans the other way', () => { const s = new Suspension(SEDAN); run(s, 2, () => s.step(dt, 0, 0, 0, FLAT, 0, 8)); assert.ok(s.r > 0.03 && s.r < 0.12, `${s.r}`); });
test('two wheels on a kerb: they stand on it, and the body leans over', () => { const s = new Suspension(SEDAN), rel = [0.2, 0, 0.2, 0]; run(s, 4, () => s.step(dt, 0, 0, 0, rel)); assert.ok(Math.abs(s.wheel[0] - 0.2) < 0.01 && Math.abs(s.wheel[1]) < 0.01); assert.ok(Math.abs(s.dy - 0.1) < 0.02 && Math.abs(s.dr - 0.125) < 0.03); });
test('over a crest at speed it leaves the ground, its wheels hang, and it lands', () => {
  const s = new Suspension(SEDAN); let y = 0, hung = 0; run(s, 3, (t) => { if (t > 0.5 && t < 1) y += 5 * dt; if (t > 1 && t < 1.6) y -= 5 * dt; s.step(dt, y, 0, 0, FLAT); if (s.air === 1) hung = Math.max(hung, s.wheel[0]); });
  assert.ok(hung > 0.05, `${hung}`); assert.ok(s.landed > 1.5, `${s.landed}`); run(s, 5, () => s.step(dt, y, 0, 0, FLAT)); assert.ok(Math.abs(s.dy) < 0.01 && s.air === 0);
});
test('it holds together at any frame rate and after a hard blow', () => { for (const h of [1 / 240, 1 / 60, 1 / 20, 0.2]) for (const spec of [SEDAN, { len: 10.5, wid: 2.5, wheelR: 0.5, wheelbase: 6.3 }, { len: 3.7, wid: 1.6, wheelR: 0.3, wheelbase: 2.2 }]) {
  const s = new Suspension(spec); s.step(h, 0, 0, 0, FLAT); s.kick(1.3, 1.4, 1.5); let top = 0; for (let t = 0; t < 8; t += Math.min(h, 0.06)) { s.step(h, 0, 0, 0, FLAT); top = Math.max(top, Math.abs(s.dy)); assert.ok(Number.isFinite(s.y)); } assert.ok(top < 0.5, `${top}`); assert.ok(Math.abs(s.dy) + Math.abs(s.dp) + Math.abs(s.dr) < 0.01, `${h} ${s.dy} ${s.dp} ${s.dr}`); } });
test("a kerb taken at speed jolts the car and does not launch it", () => { const s = new Suspension(SEDAN); run(s, 1, () => s.step(dt, 0, 0, 0, FLAT)); let top = 0; run(s, 2, (t) => { const f = t > 0.02 ? 0.2 : 0, r = t > 0.17 ? 0.2 : 0; s.step(dt, 0, 0, 0, [f, f, r, r]); top = Math.max(top, s.y); }); assert.ok(top > 0.2 && top < 0.42, `${top}`); });
console.log(`${n} passed`);
