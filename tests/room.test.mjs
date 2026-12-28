import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// room.js takes three.js by its bare name (the page's import map): for node it is pointed at the copy in the repo
const three = pathToFileURL(join(import.meta.dirname, '..', 'vendor', 'three', 'three.module.js')).href;
const file = join(mkdtempSync(join(tmpdir(), 'room-')), 'room.mjs');
writeFileSync(file, readFileSync(join(import.meta.dirname, '..', 'src', 'room.js'), 'utf8').replace("from 'three'", `from '${three}'`));
const { Room } = await import(pathToFileURL(file));

// a room 10 x 10 m, 4 m high, with one window 2 m wide in the middle of its wall at z = 0 (looking towards -z)
const room = () => new Room({ local: (x, z) => [x, z], rect: [0, 10, 0, 10], floor: 0, ceil: 4, openings: [[[4, 1, 0], [6, 1, 0], [6, 3, 0], [4, 3, 0]]] });

test('the room counts only with the camera inside its walls', () => {
  assert.equal(room().enter({ x: 5, y: 2, z: 5 }), true);
  assert.equal(room().enter({ x: 5, y: 2, z: -3 }), false);
  assert.equal(room().enter({ x: 5, y: 9, z: 5 }), false);
});

test('outside, only what shows through the window', () => {
  const r = room(); r.enter({ x: 5, y: 2, z: 5 });
  assert.equal(r.sees(5, 2, -20, 1), true);       // straight out of the window
  assert.equal(r.sees(40, 2, -5, 3), false);      // far off to the side: behind the wall
  assert.equal(r.sees(5, 2, 40, 5), false);       // behind the camera, past the wall with no window
  assert.equal(r.sees(20, 2, -20, 15), true);     // big enough to reach into the view
});

test('a window out of the picture shows nothing', () => {
  const r = room(), away = { intersectsBox: () => false };
  r.enter({ x: 5, y: 2, z: 5 }, away);
  assert.equal(r.sees(5, 2, -20, 1), false);
});

test('what is in the room is always seen', () => {
  const r = room(); r.enter({ x: 5, y: 2, z: 5 });
  assert.equal(r.sees(9, 1, 9, 1), true);
  assert.equal(r.sees(5, 7, 5, 14), true);        // the bank itself, its middle above the ceiling
});
