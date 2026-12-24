// Run: node tests/statics.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { freeze, freezeStatics, restWhile } from '../src/statics.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** The game's scene in small: a frozen group ('barrio') with a mesh in a group in it, and a car. */
const world = () => {
  const scene = new THREE.Scene(), top = new THREE.Group(), inner = new THREE.Group(), leaf = new THREE.Mesh(), car = new THREE.Group(), wheel = new THREE.Mesh();
  top.name = 'barrio'; top.position.x = 10; inner.position.x = 5; leaf.position.x = 1; top.add(inner); inner.add(leaf);
  car.name = 'car'; wheel.position.x = 2; car.add(wheel); scene.add(top, car);
  return { scene, top, inner, leaf, car, wheel };
};
const x = (o) => o.matrixWorld.elements[12];
/** How many times each object's own matrix is worked out while `fn` runs. */
const count = (objects, fn) => {
  let n = 0;
  for (const o of objects) { const f = o.updateMatrix; o.updateMatrix = function () { n++; f.call(this); }; }
  fn(); for (const o of objects) delete o.updateMatrix;
  return n;
};

test('frozen scenery is where it was put, all the way down', () => {
  const w = world(); freezeStatics(w.scene); w.scene.updateMatrixWorld();
  assert.deepEqual([x(w.top), x(w.inner), x(w.leaf)], [10, 15, 16]);
});
test('nothing in it is worked out again: not the object, nor anything below it', () => {
  const w = world(); freezeStatics(w.scene); w.scene.updateMatrixWorld();
  assert.equal(count([w.top, w.inner, w.leaf], () => { for (let i = 0; i < 3; i++) w.scene.updateMatrixWorld(); }), 0);
});
test('what is not scenery still moves every frame', () => {
  const w = world(); freezeStatics(w.scene); w.scene.updateMatrixWorld();
  w.car.position.x = 50; w.scene.updateMatrixWorld(); assert.equal(x(w.wheel), 52);
});
test('something added to it is in its place in the next frame drawn, with whatever is in it', () => {
  const w = world(); freezeStatics(w.scene); w.scene.updateMatrixWorld();
  const tile = new THREE.Group(), stone = new THREE.Mesh(); stone.position.x = 3; tile.add(stone); w.top.add(tile);
  tile.position.x = 7; // (placed after it was added, before the frame is drawn)
  w.scene.updateMatrixWorld(); assert.deepEqual([x(tile), x(stone)], [17, 20]);
});
test('so is something added deep inside it, or inside something that was itself added later', () => {
  const w = world(); freezeStatics(w.scene); w.scene.updateMatrixWorld();
  const a = new THREE.Group(), b = new THREE.Mesh(); a.position.x = 2; b.position.x = 4;
  w.inner.add(a); w.scene.updateMatrixWorld(); assert.equal(x(a), 17);
  a.add(b); w.scene.updateMatrixWorld(); assert.equal(x(b), 21);
});
test('after an addition it is left alone again', () => {
  const w = world(); freezeStatics(w.scene); w.scene.updateMatrixWorld();
  const a = new THREE.Group(); w.inner.add(a); w.scene.updateMatrixWorld();
  assert.equal(count([w.top, w.inner, w.leaf, a], () => w.scene.updateMatrixWorld()), 0);
});
test('it can still be told to work everything out', () => {
  const w = world(); freezeStatics(w.scene); w.scene.updateMatrixWorld();
  w.top.position.x = 100; w.scene.updateMatrixWorld(true); assert.equal(x(w.leaf), 106);
});
test('one object can be frozen by itself, at once, and freezing it twice does nothing', () => {
  const w = world(); freezeStatics(w.scene); w.scene.updateMatrixWorld();
  const tile = new THREE.Group(), stone = new THREE.Mesh(); stone.position.x = 3; tile.position.x = 4; tile.add(stone); w.scene.add(tile); // (shadows.js adds its tiles later)
  freeze(tile); assert.equal(x(stone), 7); freeze(tile);
  assert.equal(count([tile, stone], () => w.scene.updateMatrixWorld()), 0);
});
test('if the scene itself is moved, its scenery moves with it', () => {
  const w = world(); freezeStatics(w.scene); w.scene.updateMatrixWorld();
  w.scene.matrixAutoUpdate = true; w.scene.position.x = 1000; w.scene.updateMatrixWorld(); assert.equal(x(w.leaf), 1016);
});

test('the greenery, planted once, is frozen too', () => {
  const scene = new THREE.Scene(), g = new THREE.Group(), leaf = new THREE.Mesh(); g.name = 'greenery'; g.add(leaf); scene.add(g);
  freezeStatics(scene); scene.updateMatrixWorld(); assert.equal(count([g, leaf], () => scene.updateMatrixWorld()), 0);
});
test('a thing that is not drawn is not worked out, nor anything in it', () => {
  const w = world(); let hidden = true; restWhile(w.car, () => hidden); freezeStatics(w.scene);
  assert.equal(count([w.car, w.wheel], () => { w.scene.updateMatrixWorld(); w.scene.updateMatrixWorld(); }), 0);
});
test('drawn again, it is where it has got to meanwhile; and it can be told to work itself out though hidden', () => {
  const w = world(); let hidden = false; restWhile(w.car, () => hidden); freezeStatics(w.scene); w.scene.updateMatrixWorld();
  hidden = true; w.car.position.x = 30; w.scene.updateMatrixWorld(); assert.equal(x(w.wheel), 2);
  w.car.updateMatrixWorld(true); assert.equal(x(w.wheel), 32);
  w.car.position.x = 40; hidden = false; w.scene.updateMatrixWorld(); assert.equal(x(w.wheel), 42);
});

let failed = 0;
for (const [name, fn] of tests) try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message.split('\n')[0]); }
console.log(`${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
