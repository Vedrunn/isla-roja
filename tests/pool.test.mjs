// Run: node tests/pool.test.mjs
// Instanced copies of many map tiles drawn by one mesh (viewcull.js Culled.cullRuns).
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Culled, View, tileMode } from '../src/viewcull.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** Copies at the given [x, z], each a mesh instance whose number is in the attribute `tag`. */
const pool = (at, attrs = []) => {
  const g = new THREE.BoxGeometry(); if (attrs.length) g.setAttribute('tag', new THREE.InstancedBufferAttribute(Float32Array.from(at, (_, i) => i), 1));
  const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial(), at.length), M = new THREE.Matrix4();
  at.forEach(([x, z], i) => m.setMatrixAt(i, M.makeTranslation(x, 0, z)));
  return { m, c: new Culled([m], at.map(([x, z]) => [x, 1, z, 1, 2]), attrs) };
};
const xs = (m) => Array.from({ length: m.count }, (_, i) => m.instanceMatrix.array[i * 16 + 12]);
/** A view from (0, 2, 0) looking down -z. */
const ahead = () => { const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1000); cam.position.set(0, 2, 0); cam.lookAt(0, 2, -10); const v = new View(3); v.set(cam); return v; };

test('only the runs asked for are drawn, packed at the front', () => {
  const { m, c } = pool([[1, -10], [2, -10], [3, -10], [4, -10], [5, -10], [6, -10]]);
  c.cullRuns([{ from: 0, to: 2, mode: 1 }, { from: 2, to: 4, mode: 0 }, { from: 4, to: 6, mode: 1 }], ahead());
  assert.deepEqual(xs(m), [1, 2, 5, 6]); assert.equal(m.visible, true);
});
test('a run the edge of the view cuts through is gone through copy by copy', () => {
  const { m, c } = pool([[0, -10], [0, 10], [1, -20]]);
  c.cullRuns([{ from: 0, to: 3, mode: -1 }], ahead());
  assert.deepEqual(xs(m), [0, 1]);
});
test('with a reach, only the copies that near', () => {
  const { m, c } = pool([[0, -10], [1, -200], [2, -30]]);
  c.cullRuns([{ from: 0, to: 3, mode: 1 }], ahead(), 50);
  assert.deepEqual(xs(m), [0, 2]);
  c.cullRuns([{ from: 0, to: 3, mode: 1 }], ahead(), 0);
  assert.equal(m.count, 0); assert.equal(m.visible, false);
});
test('asked for what is itself in view, a copy that only throws its shadow into it is left out', () => {
  const v = ahead().setLight(new THREE.Vector3(0, -0.05, -1).normalize()), runs = [{ from: 0, to: 2, mode: -1 }];
  const { m, c } = pool([[0, -10], [0, 8]]);   // the second stands behind the camera, its shadow (a low sun: 20 m long) falls ahead
  c.balls[1][4] = 1; c.cullRuns(runs, v); assert.deepEqual(xs(m), [0, 0]); assert.equal(m.count, 2);
  c.cullRuns(runs, v, Infinity, false); assert.equal(m.count, 1);
});
test('a copy keeps its own attributes wherever it is packed', () => {
  const { m, c } = pool([[0, -10], [1, -10], [2, -10]], ['tag']);
  c.cullRuns([{ from: 0, to: 1, mode: 0 }, { from: 1, to: 3, mode: 1 }], ahead());
  assert.deepEqual(Array.from(m.geometry.attributes.tag.array.slice(0, m.count)), [1, 2]);
  c.cullRuns([{ from: 0, to: 3, mode: 1 }], ahead());
  assert.deepEqual(Array.from(m.geometry.attributes.tag.array.slice(0, m.count)), [0, 1, 2]);
});
test('a copy that moves is drawn where it now is, though the same copies are in view', () => {
  const { m, c } = pool([[0, -10], [1, -10]]);
  const runs = [{ from: 0, to: 2, mode: 1 }]; c.cullRuns(runs, ahead());
  c.setAt(1, new THREE.Matrix4().makeTranslation(7, 0, -10)); c.cullRuns(runs, ahead());
  assert.deepEqual(xs(m), [0, 7]);
});
test('a tile behind the camera is skipped, one wholly in view taken whole, one on the edge gone through', () => {
  const v = ahead();
  assert.equal(tileMode(v, 0, 1, 100, 10, 2), 0);
  assert.equal(tileMode(v, 0, 2, -300, 10, 2), 1);
  assert.equal(tileMode(v, 0, 2, -20, 60, 2), -1);
});

let failed = 0;
for (const [name, fn] of tests) try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message.split('\n')[0]); }
console.log(`${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
