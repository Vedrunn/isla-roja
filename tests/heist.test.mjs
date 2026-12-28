import test from 'node:test';
import assert from 'node:assert/strict';
import { Heist, RULES, isDay } from '../src/heist.js';

const calm = { inside: true, behind: false, gun: false, seen: false, day: true };
const run = (h, secs, s, dt = 0.1) => { const out = []; for (let t = 0; t < secs; t += dt) { const e = h.watch(dt, { ...calm, ...s }); if (e) out.push(e); } return out; };

test('banking hours', () => {
  assert.equal(isDay(8), true); assert.equal(isDay(17.9), true);
  assert.equal(isDay(7.9), false); assert.equal(isDay(18), false); assert.equal(isDay(2), false);
});

test('an unarmed man in the hall is nobody\'s business', () => {
  const h = new Heist();
  assert.deepEqual(run(h, 120, {}), []);
  assert.equal(h.alarm, false);
});

test('behind the counter by day: warned, then the alarm, once', () => {
  const h = new Heist();
  assert.deepEqual(run(h, 8, { behind: true }), ['warn', 'alarm']);
});

test('stepping back in time: no alarm', () => {
  const h = new Heist();
  assert.deepEqual(run(h, 1.5, { behind: true }), ['warn']);
  run(h, 5, {});
  assert.equal(h.alarm, false); assert.equal(h.warn, 0);
});

test('a gun drawn by day counts down to the alarm, holstering or not', () => {
  const h = new Heist();
  assert.deepEqual(run(h, 10, { gun: true }), ['warn']);
  assert.ok(Math.abs(h.countdown - (RULES.DRAWN - 10)) < 0.2);
  run(h, 10, {});                          // (put away: they have seen it all the same, the count waits)
  assert.deepEqual(run(h, RULES.DRAWN, { gun: true }), ['alarm']);
});

test('by night only what the guard sees', () => {
  const h = new Heist();
  assert.deepEqual(run(h, 30, { day: false, behind: true, gun: true }), []);
  assert.deepEqual(run(h, 5, { day: false, behind: true, seen: true }), ['warn', 'alarm']);
});

test('the vault needs the combination, and gives each thing once', () => {
  const h = new Heist(() => 0.5);
  assert.equal(h.openVault(), false);
  assert.equal(h.take('sack', 0), 0);
  h.learn();
  assert.equal(h.openVault(), true);
  assert.equal(h.take('sack', 0), RULES.SACK);
  assert.equal(h.take('sack', 0), 0);
  assert.equal(h.take('stack', 1), RULES.STACK);
  assert.ok(h.take('box', 2) > 0);
  assert.equal(h.sacks, 1);
  assert.ok(Math.abs(h.load - (1 - RULES.SLOW)) < 1e-9);
});

test('opening the vault sets off the alarm, whoever saw nothing', () => {
  const h = new Heist(); h.learn();
  assert.equal(h.alarm, false);
  h.openVault();
  assert.equal(h.alarm, true);
});

test('the money is his only clean and at home', () => {
  const h = new Heist(); h.learn(); h.openVault(); h.take('sack', 0);
  assert.equal(h.deliver(3, true), 0);
  assert.equal(h.deliver(0, false), 0);
  assert.equal(h.deliver(0, true), RULES.SACK);
  assert.equal(h.bag, 0); assert.equal(h.load, 1);
});

test('arrest loses the bag', () => {
  const h = new Heist(); h.learn(); h.openVault(); h.take('sack', 1); h.take('sack', 2);
  assert.equal(h.lose(), 2 * RULES.SACK);
  assert.equal(h.deliver(0, true), 0);
});

test('the vault is filled again later, never while he is near or still carrying', () => {
  const h = new Heist(); h.learn(); h.openVault(); h.take('sack', 0); h.trip();
  assert.equal(h.tick(RULES.RESTOCK + 1, true), false);   // still carrying
  h.lose();
  assert.equal(h.tick(1, false), false);                  // near
  assert.equal(h.tick(1, true), true);
  assert.equal(h.open, false); assert.equal(h.combo, false); assert.equal(h.alarm, false);
  assert.equal(h.has('sack', 0), true);
});
