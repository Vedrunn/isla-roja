// Run: node tests/shadows.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Shadows, CASCADES, cascadeOf, shadowRuns } from '../src/shadows.js';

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

test('cascadeOf never leaves a caster out of a map three.js would draw it into', () => {
  const s = make(); s.apply('high');
  const f = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(); let rnd = 7; const r = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  let some = 0;
  for (let k = 0; k < 40; k++) {
    s.camera.position.set(r() * 400 - 200, 2 + r() * 20, r() * 400 - 200); s.camera.rotation.set(r() - 0.5, r() * 6.28, 0, 'YXZ');
    s.place(new THREE.Vector3(r() - 0.5, 0.15 + r(), r() - 0.5).normalize());
    s.csm.lights.forEach((l) => { l.updateMatrixWorld(true); l.target.updateMatrixWorld(true); l.shadow.updateMatrices(l); });
    for (let i = 0; i < 200; i++) {
      ball.center.set(s.camera.position.x + r() * 500 - 250, r() * 30, s.camera.position.z + r() * 500 - 250); ball.radius = 1 + r() * 20;
      const first = cascadeOf(ball.center.x, ball.center.y, ball.center.z, ball.radius);
      s.csm.lights.forEach((l, c) => {
        const cam = l.shadow.camera; f.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
        if (c < first) { assert.ok(!f.intersectsSphere(ball), `cascade ${c}, first ${first}`); some++; }
      });
    }
  }
  assert.ok(some > 1000); // (and it does leave plenty out)
  s.apply(null); assert.equal(CASCADES.n, 0);
});
test('cutRuns: each cascade draws its share of the copies, and all of them are back afterwards', () => {
  const s = make(), m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 10), runs = [0, 4, 10, 10];
  shadowRuns(m, runs);
  const seen = [0, 1, 2, 3].map((i) => {
    const cut = s.cutRuns(i), at = m.visible ? m.count : 0;
    for (let k = 0; k < cut.length; k += 3) { cut[k].count = cut[k + 1]; cut[k].visible = cut[k + 2]; }
    assert.equal(m.count, 10); assert.equal(m.visible, true); return at;
  });
  assert.deepEqual(seen, runs);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message.split('\n')[0]); }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
