// Run: node tests/shadows.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Shadows } from '../src/shadows.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** The lights chunks as they are with no cascades (the game starts so on Shadows: LOW and OFF). */
const chunks = () => [THREE.ShaderChunk.lights_fragment_begin, THREE.ShaderChunk.lights_pars_begin];
const STOCK = chunks(); // taken at load: a test that leaves them swapped must not become the next one's baseline
const make = () => new Shadows({ shadowMap: { render() {} } }, new THREE.Scene(), new THREE.PerspectiveCamera(60, 1.5, 0.3, 400), new THREE.DirectionalLight());
const cascaded = () => chunks()[0].includes('CSM_cascades');

test('cascades off: the stock lights chunks are back, so the one sun lights the ground at any distance', () => {
  const s = make();
  s.apply('medium'); assert.ok(cascaded());
  s.apply(null); assert.deepEqual(chunks(), STOCK);
});
test('and after changing level, which makes the cascades anew', () => {
  const s = make();
  s.apply('medium'); s.apply('high'); s.apply('medium', 'near'); s.apply(null);
  assert.deepEqual(chunks(), STOCK);
});
test('cascades on again after off: their chunk is back, the sun light is off', () => {
  const s = make();
  s.apply('medium'); s.apply(null); s.apply('medium');
  assert.ok(cascaded()); assert.equal(s.sun.visible, false);
  s.apply(null); assert.equal(s.sun.visible, true);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message.split('\n')[0]); }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
