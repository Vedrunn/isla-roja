// Run: node tests/occlusion.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Occluders } from '../src/occlusion.js';

const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000); cam.position.set(0, 1.7, 0); // eye height, looking down -z
const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const make = (...walls) => { const o = new Occluders(); for (const w of walls) o.add(...w); o.begin(cam); return o; };
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const wall = [rect(-10, 10, -24, -20), 0, 10]; // 20 m wide, 4 m deep, 10 m high, its front face 20 m ahead

test('a ball straight behind a wall is hidden', () => assert.equal(make(wall).hidden(0, 2, -40, 1), true));
test('a ball in front of the wall is not', () => assert.equal(make(wall).hidden(0, 2, -10, 1), false));
test('a ball beside the wall is not', () => assert.equal(make(wall).hidden(25, 2, -40, 1), false));
test('a ball above the wall is not', () => assert.equal(make(wall).hidden(0, 30, -40, 1), false));
test('a ball straddling the wall\'s edge is not (conservative)', () => assert.equal(make(wall).hidden(19, 2, -40, 1), false));
test('a ball too close to the camera is never hidden', () => assert.equal(make(wall).hidden(0, 2, -1.5, 0.5), false));
test('a ball behind the camera is not hidden', () => assert.equal(make(wall).hidden(0, 2, 40, 1), false));
test('no occluders: nothing hidden', () => assert.equal(make().hidden(0, 2, -40, 1), false));
test('disabled: nothing hidden', () => { const o = make(wall); o.enabled = false; o.begin(cam); assert.equal(o.hidden(0, 2, -40, 1), false); });
test('camera inside a building: nothing hidden', () => assert.equal(make([rect(-5, 5, -5, 5), 0, 10]).hidden(0, 2, -40, 1), false));
test('a long side wall running past the camera still hides what is behind it (near-plane clipping)', () => {
  const o = make([rect(3, 7, -50, 30), 0, 10]);
  assert.equal(o.hidden(10, 2, -20, 1), true);
  assert.equal(o.hidden(-10, 2, -20, 1), false);
});
test('a lower wall hides a low ball but not one over its top', () => {
  const o = make([rect(-10, 10, -24, -20), 0, 3]);
  assert.equal(o.hidden(0, 0.5, -40, 0.5), true);
  assert.equal(o.hidden(0, 12, -40, 0.5), false);
});
test('the inset shrinks the wall: a ball near its edge is not hidden', () => {
  const o = new Occluders(); o.add(...wall, 3); o.begin(cam);
  assert.equal(make(wall).hidden(14, 2, -40, 1), true);   // (without the inset the wall covers it)
  assert.equal(o.hidden(14, 2, -40, 1), false);
});
test('stats count the tests and the hidden', () => {
  const o = make(wall); o.hidden(0, 2, -40, 1); o.hidden(0, 2, -10, 1);
  assert.equal(o.stats.tests, 2); assert.equal(o.stats.hidden, 1);
});

test('property: a ball called hidden has every sampled point behind a block (random scenes)', () => {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let hiddenCount = 0;
  for (let scene = 0; scene < 200; scene++) {
    const c = new THREE.PerspectiveCamera(40 + rnd() * 50, 1 + rnd(), 0.1, 1000);
    c.position.set(rnd() * 20 - 10, 1.5 + rnd() * 20, rnd() * 20 - 10); c.rotation.set((rnd() - 0.7) * 0.5, rnd() * 6.28, 0, 'YXZ');
    const o = new Occluders(), boxes = [];
    for (let i = 0; i < 12; i++) {
      const x = rnd() * 120 - 60, z = rnd() * 120 - 60, w = 4 + rnd() * 20, d = 4 + rnd() * 14, h = 3 + rnd() * 25;
      if (Math.abs(x - c.position.x) < w && Math.abs(z - c.position.z) < d) continue; // (not one the camera is inside)
      o.add(rect(x - w / 2, x + w / 2, z - d / 2, z + d / 2), 0, h); boxes.push(new THREE.Box3(new THREE.Vector3(x - w / 2, 0, z - d / 2), new THREE.Vector3(x + w / 2, h, z + d / 2)));
    }
    o.begin(c); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    for (let t = 0; t < 60; t++) {
      const x = rnd() * 200 - 100, y = rnd() * 15, z = rnd() * 200 - 100, r = 0.5 + rnd() * 4;
      if (!o.hidden(x, y, z, r)) continue;
      hiddenCount++;
      for (let k = 0; k < 40; k++) { // a point on the ball: the ray to it from the eye meets a block first
        const q = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(r * rnd() ** (1 / 3)).add(new THREE.Vector3(x, y, z));
        const dir = q.clone().sub(c.position), len = dir.length(), ray = new THREE.Ray(c.position.clone(), dir.normalize()), hit = new THREE.Vector3();
        const frame = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
        if (!frame.containsPoint(q)) continue; // (off the picture: nobody sees it)
        assert.ok(boxes.some((b) => ray.intersectBox(b, hit) && hit.distanceTo(c.position) < len), `scene ${scene}: a visible point of a hidden ball`);
      }
    }
  }
  console.log('     (hidden balls checked:', hiddenCount + ')');
  assert.ok(hiddenCount > 50, `the property was tested on only ${hiddenCount} hidden balls`);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', e.message.split('\n')[0]); }
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
