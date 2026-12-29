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

const opened = (rnd) => { const h = new Heist(rnd); h.learn(); h.openVault(); return h; };
/** Every bundle of one source into the bag, a hand at a time. */
const empty = (h, kind, i) => { let n = 0; while (h.take(kind, i)) { n += h.hand.at(-1).n; h.stow(); } return n; };
/** All the money there is: in the vault, in his hands, in the bag. */
const total = (h) => h.total + h.hand.reduce((s, b) => s + b.v, 0) + Object.keys(h.stock).reduce((s, k) => s + h.stock[k] * RULES.UNIT[k.slice(0, -1)], 0);

test('the vault needs the combination, and gives each bundle once', () => {
  const h = new Heist(() => 0.5);
  assert.equal(h.openVault(), false);
  assert.equal(h.take('sack', 0), 0);
  h.learn();
  assert.equal(h.openVault(), true);
  assert.equal(empty(h, 'sack', 0), RULES.SACK / RULES.UNIT.sack);
  assert.equal(h.bag, RULES.SACK);
  assert.equal(h.take('sack', 0), 0);
  assert.equal(empty(h, 'stack', 1), RULES.STACK / RULES.UNIT.stack);
  assert.equal(empty(h, 'box', 2), h.boxes[2] / RULES.UNIT.box);
  assert.equal(h.bag, RULES.SACK + RULES.STACK + h.boxes[2]);
});

test('money is neither made nor lost between the vault, the hand and the bag', () => {
  let k = 0; const h = opened(() => ((k = (k + 0.37) % 1)));
  const all = total(h);
  assert.equal(h.take('stack', 0), 100 * RULES.WAD); assert.equal(h.take('stack', 0), 100 * Math.min(RULES.WAD, 8 - RULES.WAD), 'what is left of its eight');
  assert.equal(h.take('stack', 0), 0, 'two hands');
  assert.equal(total(h), all); assert.equal(h.bag, 0, 'nothing is in the bag until it lands there');
  h.stow(); assert.equal(h.bag, 100 * RULES.WAD); assert.equal(h.count, RULES.WAD); assert.equal(total(h), all);
  h.putBack(); assert.equal(h.left('stack', 0), 8 - RULES.WAD); assert.equal(total(h), all);
  const rest = () => { for (const s of Object.keys(h.stock)) empty(h, s.slice(0, -1), Number(s.slice(-1))); };
  rest(); h.active = 1; rest();
  assert.equal(h.total, all, 'two bags take the whole vault'); for (const b of h.bags) assert.ok(b.bag <= RULES.LIMIT);
  assert.equal(total(h), all);
});

test('a bag takes so much and no more; the next one takes the rest', () => {
  const h = opened(() => 0.9);
  for (let i = 0; i < RULES.SACKS; i++) empty(h, 'sack', i);
  assert.equal(h.bag, RULES.LIMIT); assert.equal(h.fill, 1);
  assert.equal(h.fits('sack'), false); assert.equal(h.take('stack', 0), 0);
  const still = () => [0, 1, 2, 3].reduce((n, i) => n + h.left('sack', i), 0);
  assert.equal(still(), (RULES.SACKS * RULES.SACK - RULES.LIMIT) / RULES.UNIT.sack, 'what did not fit is still in its sacks');
  h.active = 1; for (let i = 0; i < RULES.SACKS; i++) empty(h, 'sack', i);
  assert.equal(h.total, RULES.SACKS * RULES.SACK);
});

test('the more he carries the slower he goes, and a bag set down weighs nothing', () => {
  const h = opened();
  assert.equal(h.load, 1);
  h.held = true; const empty1 = h.load;
  assert.ok(empty1 < 1, 'the bag itself is something');
  empty(h, 'sack', 0); const some = h.load; assert.ok(some < empty1);
  empty(h, 'sack', 1); const more = h.load; assert.ok(more < some);
  h.bags[1].held = true; assert.ok(h.load < more, 'two bags');
  h.bags[0].held = h.bags[1].held = false; assert.equal(h.load, 1);
});

test('opening the vault sets off the alarm, whoever saw nothing', () => {
  const h = new Heist(); h.learn();
  assert.equal(h.alarm, false);
  h.openVault();
  assert.equal(h.alarm, true);
});

test('the money is his only when the bag is set down at home with nobody after him', () => {
  const h = opened(); h.held = true; empty(h, 'sack', 0);
  assert.equal(h.deliver(0, true), 0, 'still in his hand');
  h.held = false;
  assert.equal(h.deliver(3, true), 0);
  assert.equal(h.deliver(0, false), 0);
  assert.equal(h.deliver(0, true), RULES.SACK);
  assert.equal(h.bag, 0); assert.equal(h.count, 0);
  assert.equal(h.deliver(0, true), 0, 'once');
});

test('arrest takes the bag he carries, not one he has left somewhere', () => {
  const h = opened(); h.held = true; empty(h, 'sack', 1); h.take('sack', 2);
  assert.equal(h.lose(), RULES.SACK);
  assert.equal(h.bag, 0); assert.equal(h.hand.length, 0); assert.equal(h.left('sack', 2), 10);
  empty(h, 'sack', 2); h.held = false;
  assert.equal(h.lose(), 0); assert.equal(h.bag, RULES.SACK);
});

test('the vault is filled again later, never while he is near; the bag keeps what is in it', () => {
  const h = opened(); empty(h, 'sack', 0);
  assert.equal(h.tick(RULES.RESTOCK + 1, false), false);
  assert.equal(h.tick(1, true), true);
  assert.equal(h.open, false); assert.equal(h.combo, false); assert.equal(h.alarm, false);
  assert.equal(h.left('sack', 0), 10); assert.equal(h.bag, RULES.SACK);
});

test('each bag is delivered by itself, and arrest takes only what is on him', () => {
  const h = opened(); empty(h, 'sack', 0); h.active = 1; h.held = true; empty(h, 'sack', 1);
  assert.equal(h.lose(), RULES.SACK); assert.equal(h.bags[0].bag, RULES.SACK); assert.equal(h.bags[1].bag, 0);
  assert.equal(h.deliver(0, true, 0), RULES.SACK); assert.equal(h.total, 0);
});

test('a game saved with the one bag still opens', () => {
  const h = new Heist(); h.restore({ bag: 500, count: 2, held: true, combo: true, open: true });
  assert.equal(h.bags[0].bag, 500); assert.equal(h.bags[0].held, true); assert.equal(h.bags[1].bag, 0);
});

test('a saved game brings everything back, and nonsense in one is ignored', () => {
  const h = opened(() => 0.9); h.held = true; empty(h, 'box', 0); h.take('stack', 2);
  const data = JSON.parse(JSON.stringify(h.save()));
  const g = new Heist(() => 0.1); g.restore(data);
  assert.equal(g.bag, h.bag); assert.equal(g.count, h.count); assert.equal(g.held, true); assert.equal(g.open, true);
  assert.deepEqual(g.boxes, h.boxes); assert.equal(g.left('box', 0), 0);
  assert.equal(g.left('stack', 2), 8, 'what was in his hand is back in its place');
  const bad = new Heist(() => 0.5); bad.restore({ bags: [{ bag: -5, count: 1e9 }], active: 7, stock: { sack0: 999 }, boxes: ['a'] });
  assert.equal(bad.active, 0);
  assert.equal(bad.bag, 0); assert.equal(bad.left('sack', 0), 10);
});

test('his two bags take $20,000, and the vault at its fullest is no more than that', () => {
  assert.equal(RULES.BAGS * RULES.LIMIT, 20000);
  const h = opened(() => 0.999);
  const most = RULES.SACKS * RULES.SACK + RULES.STACKS * RULES.STACK + h.boxes.reduce((s, v) => s + v, 0);
  assert.ok(most <= 20000 && most >= 19000, String(most));
});
