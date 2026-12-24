// Run: node tests/framelimit.test.mjs
// Whether a slow frame is the graphics card's doing (only then do fewer pixels help): framelimit.js.
import assert from 'node:assert/strict';
import { limitedBy } from '../src/framelimit.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the graphics card busy for most of the frame: it is the limit', () => { assert.equal(limitedBy(30, 32), 'gpu'); assert.equal(limitedBy(24, 32), 'gpu'); });
test('the graphics card idle for much of the frame: something else is the limit', () => { assert.equal(limitedBy(12, 45), 'other'); assert.equal(limitedBy(20, 45), 'other'); });
test('in between, neither is said, so the resolution stays as it is', () => assert.equal(limitedBy(30, 45), 'between'));
test('no timer (or no figure yet): taken to be the graphics card, as before there was one', () => { assert.equal(limitedBy(null, 45), 'gpu'); assert.equal(limitedBy(undefined, 45), 'gpu'); });

let passed = 0;
for (const [name, fn] of tests) {
  try { fn(); passed++; console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n    ', e.message); process.exitCode = 1; }
}
console.log(`${passed}/${tests.length} passed`);
