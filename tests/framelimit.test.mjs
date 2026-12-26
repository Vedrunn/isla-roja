// Run: node tests/framelimit.test.mjs
// Whether a slow frame is the graphics card's doing (only then do fewer pixels help): framelimit.js.
import assert from 'node:assert/strict';
import { limitedBy, Hitches } from '../src/framelimit.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the graphics card busy for most of the frame: it is the limit', () => { assert.equal(limitedBy(30, 32), 'gpu'); assert.equal(limitedBy(24, 32), 'gpu'); });
test('the graphics card idle for much of the frame: something else is the limit', () => { assert.equal(limitedBy(12, 45), 'other'); assert.equal(limitedBy(20, 45), 'other'); });
test('in between, neither is said, so the resolution stays as it is', () => assert.equal(limitedBy(30, 45), 'between'));
test('no timer (or no figure yet): taken to be the graphics card, as before there was one', () => { assert.equal(limitedBy(null, 45), 'gpu'); assert.equal(limitedBy(undefined, 45), 'gpu'); });

const taken = (list) => { const h = new Hitches(); return list.map((ms) => !h.skip(ms)); };
test('one long frame, or two, are a hitch and are left out', () => assert.deepEqual(taken([16, 900, 16, 700, 600, 16]), [true, false, true, false, false, true]));
test('a game at 1 to 4 frames a second is measured from the third frame on', () => { assert.deepEqual(taken([1000, 1000, 1000, 1000]), [false, false, true, true]); assert.deepEqual(taken([260, 240, 260, 240, 260, 270]), [false, true, false, true, true, true]); });
test('a hidden window says nothing, and starts the count again', () => assert.deepEqual(taken([300, 300, 60000, 300, 300, 300]), [false, false, false, false, false, true]));

let passed = 0;
for (const [name, fn] of tests) {
  try { fn(); passed++; console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n    ', e.message); process.exitCode = 1; }
}
console.log(`${passed}/${tests.length} passed`);
