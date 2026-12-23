// Run: node tests/carfuse.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Fusion, fuse, fuseWhole, kitted, finish } from '../src/carfuse.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const part = (group, x = 0) => { // a triangle facing +z, with the attributes carkit.js gives this group
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x, 0, 0, x + 1, 0, 0, x, 1, 0]), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  if (group >= 2 && group < 10) geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9).fill(0.5), 3));
  if (group >= 10) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
  geo.setIndex([0, 1, 2]);
  return { group, geo };
};
const I = () => new THREE.Matrix4();
const triangles = (g) => g.index.count / 3;

test('paint, trim, chrome and lamps are joined; glass and pictures are not', () => {
  const f = fuse([0, 1, 2, 3, 4, 5, 6, 10].map((g) => part(g)));
  assert.equal(triangles(f.geo), 6);
  assert.deepEqual(f.rest.map((p) => p.group), [4, 10]);
  assert.deepEqual([...new Set(f.geo.attributes.kit.array)].sort(), [0, 1, 2, 3, 5, 6]);
});
test('a livery\'s painted body stays a mesh of its own', () => {
  const f = fuse([part(0), part(2)], false);
  assert.deepEqual([f.rest.map((p) => p.group), triangles(f.geo)], [[0], 1]);
});
test('the same parts are joined once, however many cars have them', () => { const p = [part(0), part(2)]; assert.equal(fuse(p), fuse(p)); });
test('parts with nothing in them that can be joined give no shape', () => assert.equal(fuse([part(4)]).geo, null));

test('the parked shape has every piece where it stands', () => {
  const w = fuseWhole([{ parts: [part(0)], both: false, matrix: I() }, { parts: [part(2)], both: false, matrix: I().makeTranslation(5, 0, 0) }]);
  w.geo.computeBoundingBox();
  assert.deepEqual([w.geo.boundingBox.min.x, w.geo.boundingBox.max.x, triangles(w.geo)], [0, 6, 2]);
});
test('a two-sided piece is there from both sides, its back facing the other way', () => {
  const w = fuseWhole([{ parts: [part(0)], both: true, matrix: I() }]), P = w.geo.attributes.position, N = w.geo.attributes.normal, X = w.geo.index.array, facing = [];
  for (let i = 0; i < X.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(P, X[i + k]));
    const face = b.sub(a).cross(c.sub(a)).normalize(), n = new THREE.Vector3().fromBufferAttribute(N, X[i]);
    assert.ok(face.dot(n) > 0.99, 'the winding and the normal agree'); facing.push(Math.round(face.z));
  }
  assert.deepEqual(facing.sort(), [-1, 1]);
});
test('the door\'s glass is a pane of its own, in the door\'s place; pictures keep their group', () => {
  const at = I().makeTranslation(1, 0, 2), w = fuseWhole([{ parts: [part(0), part(4), part(10)], both: false, matrix: I() }, { parts: [part(4)], both: true, matrix: at }]);
  assert.equal(w.panes.length, 2);
  assert.equal(triangles(w.panes.find((p) => p.matrix === at).geo), 2);
  assert.deepEqual(w.rest.map((p) => p.group), [10]);
});
test('a picture that runs over the body and the door is one shape, the door\'s share of it two-sided', () => {
  const w = fuseWhole([{ parts: [part(16), part(10)], both: false, matrix: I() }, { parts: [part(16)], both: true, matrix: I() }]);
  assert.deepEqual(w.rest.map((p) => [p.group, triangles(p.geo)]), [[16, 3], [10, 1]]);
  assert.equal(w.geo, null);
});
test('joining does not touch the geometry it is given', () => {
  const p = part(0), before = [...p.geo.attributes.position.array, ...p.geo.attributes.normal.array, ...p.geo.index.array];
  fuseWhole([{ parts: [p], both: true, matrix: I().makeTranslation(3, 3, 3) }]); fuse([p]);
  assert.deepEqual([...p.geo.attributes.position.array, ...p.geo.attributes.normal.array, ...p.geo.index.array], before);
});

/** A car of one body piece in a scene that stays put, as the game's does (statics.js). */
const car = () => {
  const scene = new THREE.Scene(); scene.matrixAutoUpdate = false;
  const group = new THREE.Group(), lod = new THREE.Group(), one = new THREE.Mesh(), f = new Fusion(group);
  scene.add(group); group.add(lod); lod.add(one);
  f.lod = lod; f.build = () => new THREE.Group(); f.add('body', lod, one, () => [new THREE.Mesh(), new THREE.Mesh()]);
  return { scene, group, lod, one, f, x: () => one.matrixWorld.elements[12] };
};
test('taking a car apart and putting it together again swaps the one mesh for the separate ones and back', () => {
  const c = car();
  c.f.split(); assert.equal(c.lod.children.includes(c.one), false); assert.equal(c.lod.children.length, 2);
  c.f.split(null, false); assert.deepEqual(c.lod.children, [c.one]);
});
test('a parked car\'s matrices are worked out, then left alone, then worked out again when it is moved', () => {
  const c = car(); c.group.position.x = 7;
  c.f.rest(true); c.scene.updateMatrixWorld(); assert.equal(c.x(), 7);
  c.one.position.x = 100; c.f.rest(true); c.scene.updateMatrixWorld(); assert.equal(c.x(), 7, 'left alone');
  c.one.position.x = 0; c.group.position.x = 9; c.f.rest(true); c.scene.updateMatrixWorld(); assert.equal(c.x(), 9, 'moved');
});
test('a car parked while out of the scene is put in its place when it comes back', () => {
  const c = car(); c.scene.remove(c.group); c.group.position.x = 7;
  c.f.rest(true); c.scene.updateMatrixWorld(); c.f.rest(true); c.f.rest(true);
  c.scene.add(c.group); c.scene.updateMatrixWorld(); assert.equal(c.x(), 7);
});
test('a car that is no longer at rest is free to move, and one taken apart is never drawn as one', () => {
  const c = car(); c.f.rest(true); c.scene.updateMatrixWorld(); assert.equal(c.f.parked, true);
  c.f.rest(false); assert.equal(c.f.parked, false); c.one.position.x = 3; c.scene.updateMatrixWorld(); assert.equal(c.x(), 3);
  c.f.split(); c.f.rest(true); assert.equal(c.f.parked, false);
});

test('the finish is wired into this version of three.js\'s physical shader', () => {
  const m = kitted(new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1 }), [finish(new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.9 }))], [new THREE.Color(1, 0, 0), new THREE.Color(0, 1, 0)]);
  const s = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  m.onBeforeCompile(s);
  assert.deepEqual(s.uniforms.uKitPar.value[0].toArray(), [0.3, 0.9, 0, 0]);
  for (const v of ['vKitPar.x', 'vKitPar.y', 'vKitPar.z', 'vKitPar.w', 'vKitGlow']) assert.ok(s.fragmentShader.includes(v), v);
});

let failed = 0;
for (const [name, fn] of tests) try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message); }
console.log(`${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
