// node tests/stairs.test.mjs
import assert from 'node:assert/strict';
import { slopeY, treadY, stairIn } from '../src/stairs.js';
const n = 16, tread = 0.36, rise = 0.153, len = (n + 0.5) * tread, a = 0.98;
const d = { cx: 10, cz: -5, a, c: Math.cos(a), s: Math.sin(a), hx: 6, hz: len / 2, y: 50, n, tread, rise, foot: [47.4, 47.7] };
const lz = (p) => d.hz - p - tread / 2;          // p: metres past the first riser
for (const X of [-6, 0, 6]) {   // at either end and in the middle, where the pavement lies lower and higher than the lowest step
  const foot = 47.55 + X * 0.025; let last = slopeY(d, X, lz(-tread / 2)), worst = 0;
  assert.ok(Math.abs(last - foot) < 1e-9, 'it leaves the pavement at its own height');
  for (let p = -tread / 2; p <= n * tread; p += 0.005) {
    const y = slopeY(d, X, lz(p)); worst = Math.max(worst, Math.abs(y - last)); last = y;
    if (p > tread / 2) assert.ok(Math.abs(treadY(d, X, lz(p)) - y) <= rise / 2 + 0.035 / tread * rise + 1e-9, `the tread is within half a riser of the slope at ${p}`);
  }
  assert.ok(worst < 0.005, 'no jump anywhere on the slope'); assert.equal(last, 50);
}
const X = 0;
for (let i = 0; i < n; i++) assert.ok(Math.abs(treadY(d, X, lz((i + 0.5) * tread)) - (50 - (n - 1 - i) * rise)) < 1e-9);
const l = lz(3.5 * tread), h = stairIn([d], d.cx + l * d.s, d.cz + l * d.c);
assert.ok(h && Math.abs(h.over) < 1e-9 && Math.abs(h.at - 0.5 - 0.035 / tread) < 1e-6);
assert.ok(stairIn([d], d.cx + h.ux, d.cz + h.uz).tread > treadY(d, 0, 0) && !stairIn([d], 100, 100));
console.log('stairs: ok');
