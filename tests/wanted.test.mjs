// The rules of the wanted level (src/wanted.js), without the game: a pretend city with a few people in it.
// In the browser, with the game's page open:   (await import('/tests/wanted.test.mjs')).results
// (src/wanted.js needs three.js through world.js, so under Node this wants an import map for 'three'.)
import { Wanted, starsFor } from '../src/wanted.js';
import { STAR_AT, STAR_HOLD, CRIMES, RESPONSE, SEARCH, ARREST } from '../src/wantedconfig.js';

export const results = { passed: [], failed: [] };
const ok = (v, what) => { if (!v) throw new Error(what); };
const same = (a, b, what) => ok(Object.is(a, b), `${what}: expected ${b}, got ${a}`);
const test = (name, fn) => { try { fn(); results.passed.push(name); } catch (e) { results.failed.push(`${name}: ${e.message}`); } };

/** A city with nothing in the way. `cop` 20 m off looking at him and `ped` beside him, if asked for. */
function city({ cop = false, peds = 0 } = {}) {
  const g = {
    P: { x: 0, z: 0, heading: 0, vF: 0, speed: 0 }, playerPos: () => g.P, player: { inCar: null, crouching: false }, hidden: false, dying: null, settings: { suspicionK: 1 },
    combat: { armed: false, driveBy: false, officers: { list: [] } }, police: { cops: [] }, peds: { list: [] }, grid: { query: (x0, z0, x1, z1, out) => { out.length = 0; } }, sightLine: () => true,
  };
  const W = (g.wanted = new Wanted(g)); g.events = [];
  for (const e of ['level', 'state', 'call', 'silenced', 'tip', 'swap']) W.on(e, (d) => g.events.push([e, d]));
  if (cop) g.combat.officers.list.push({ x: 0, z: 20, mode: 'patrol', heading: Math.PI });
  for (let i = 0; i < peds; i++) g.peds.list.push({ b: {}, x: 3 + i, z: 0, down: false, life: 0 });
  /** So many seconds. The officers look; one who is `blind` does not see him. */
  g.run = (sec, each) => { for (let t = 0; t < sec; t += 1 / 30) { each?.(t); for (const o of g.combat.officers.list) if (!o.blind) W.look(o, 'officer', o.x, o.z, o.heading, g.P, 1 / 30, 1); W.update(1 / 30); } };
  g.blind = (v) => { for (const o of g.combat.officers.list) o.blind = v; };
  return g;
}

test('points and stars agree at every threshold', () => { for (let n = 1; n <= 5; n++) { same(starsFor(STAR_AT[n]), n, `at ${STAR_AT[n]}`); same(starsFor(STAR_AT[n] - 1), n - 1, `below ${STAR_AT[n]}`); } });

test('a crime nobody notices does not count, and is judged afresh next time', () => {
  const g = city(); same(g.wanted.crime('murder', { victim: {} }), 'unseen', 'murder'); same(g.wanted.crime('shots'), 'unseen', 'shots'); same(g.wanted.level, 0, 'stars');
  g.peds.list.push({ b: {}, x: 3, z: 0, down: false }); same(g.wanted.crime('shots'), 'called', 'the next shot');
});

test('a policeman who watches knows at once', () => { const g = city({ cop: true }); g.run(0.5); same(g.wanted.crime('carjack', { victim: {} }), 'known', 'carjacking'); same(g.wanted.level, 1, 'stars'); same(g.wanted.state, 'pursuit', 'state'); });

test('a bystander has to phone it in first', () => {
  const g = city({ peds: 2 }); same(g.wanted.crime('carjack', { victim: {} }), 'called', 'carjacking'); same(g.wanted.level, 0, 'before the call');
  g.run(CRIMES.carjack.call + 0.2); same(g.wanted.level, 1, 'after the call'); same(g.wanted.state, 'search', 'they know where, not where he is');
});

test('a call is cut off when every witness is knocked down', () => {
  const g = city({ peds: 2 }); g.wanted.crime('carjack', { victim: {} }); g.run(1); for (const p of g.peds.list) p.down = true; g.run(12);
  same(g.wanted.level, 0, 'stars'); ok(g.events.some((e) => e[0] === 'silenced'), 'silenced');
});
test('one witness left is enough', () => { const g = city({ peds: 2 }); g.wanted.crime('carjack', { victim: {} }); g.run(1); g.peds.list[0].down = true; g.run(12); same(g.events.some((e) => e[0] === 'level' && e[1].to === 1), true, 'reported'); });

test('one crime against one victim is counted once; a new person in the same figure is somebody else', () => {
  const g = city({ cop: true }); g.run(0.5); const v = { life: 0 }; g.wanted.crime('murder', { victim: v }); const p = g.wanted.points;
  for (let i = 0; i < 20; i++) same(g.wanted.crime('murder', { victim: v }), null, 'again'); same(g.wanted.points, p, 'points'); v.life++; same(g.wanted.crime('murder', { victim: v }), 'known', 'somebody else');
});

test('petty crime never leads past its cap', () => {
  const g = city({ cop: true }); g.run(0.5); for (let i = 0; i < 60; i++) { g.wanted.crime('hitPed', { victim: {} }); g.run(0.1); } same(g.wanted.level, CRIMES.hitPed.cap, 'stars');
  const p = g.wanted.points; g.wanted.crime('crash'); ok(g.wanted.points >= p, 'a lesser crime takes no points away');
});

test('every star up, from 1 to 5, by crimes; the top two take their time', () => {
  const g = city({ cop: true }); g.run(0.5); const at = {}; g.wanted.on('level', (e) => { at[e.to] = g.wanted.time; });
  g.wanted.crime('breakIn', { victim: {} }); same(g.wanted.level, 1, 'a car broken into');
  g.wanted.crime('assaultPolice', { victim: {} }); same(g.wanted.level, 2, 'an officer attacked');
  g.wanted.crime('destroyPolice', { victim: {} }); same(g.wanted.level, 3, 'a police car destroyed');
  for (let i = 0; i < 12; i++) g.wanted.crime('killPolice', { victim: {} }); same(g.wanted.level, 3, 'not two stars in one breath');
  g.run(40); same(g.wanted.level, 5, 'the end'); ok(at[4] - at[3] >= STAR_HOLD[4] - 0.05 && at[5] - at[4] >= STAR_HOLD[5] - 0.05, 'the time between');
});

test('stars never drop while they have him', () => { const g = city({ cop: true }); for (let n = 1; n <= 5; n++) { g.wanted.reset(); g.run(0.5); g.wanted.points = STAR_AT[n]; g.wanted.raise(n, ''); g.wanted.sighting(); g.run(90); same(g.wanted.level, n, `after 90 s at ${n}`); } });

test('out of sight: lost, searched for, and every star down from 5 to 0, one at a time', () => {
  const g = city({ cop: true }); g.run(0.5); g.wanted.points = STAR_AT[5]; g.wanted.raise(5, ''); g.wanted.sighting(); g.events.length = 0; g.blind(true); g.P.x = 60; let t = 0;
  while (g.wanted.level && t < 400) { g.run(0.5); t += 0.5; }
  same(g.events.filter((e) => e[0] === 'level').map((e) => `${e[1].from}${e[1].to}`).join(' '), '54 43 32 21 10', 'steps'); same(g.wanted.state, 'clear', 'state'); same(g.wanted.points, 0, 'points');
  const most = RESPONSE[5].lose + SEARCH.arriveMax + RESPONSE.reduce((n, r) => n + r.search, 0) + 5; ok(t <= most, `took ${t} s, at most ${most}`);
});

test('a star that has gone does not come back by itself', () => { const g = city({ cop: true }); g.run(0.5); g.wanted.points = 400; g.wanted.raise(5, ''); g.wanted.sighting(); g.blind(true); g.run(45); const n = g.wanted.level; ok(n > 0 && n < 5, `down to ${n}`); g.blind(false); g.run(20); same(g.wanted.state, 'pursuit', 'found'); same(g.wanted.level, n, 'stars'); });

test('found again: the search clock starts from the beginning next time', () => {
  const g = city({ cop: true }); g.run(0.5); g.wanted.raise(2, ''); g.wanted.points = 20; g.wanted.sighting(); g.blind(true); g.run(10); ok(g.wanted.clock < RESPONSE[2].search - 5, 'running'); g.blind(false); g.run(3); same(g.wanted.state, 'pursuit', 'found');
  g.blind(true); g.run(RESPONSE[2].lose + 0.2); same(g.wanted.state, 'search', 'lost'); ok(g.wanted.clock > RESPONSE[2].search - 1, 'wound up');
});

test('what they know is where he was, not where he is', () => { const g = city({ cop: true }); g.run(0.5); g.wanted.raise(4, ''); g.wanted.points = 130; g.wanted.sighting(); g.blind(true); g.P.x = 500; g.P.z = 500; g.run(10); ok(Math.hypot(g.wanted.known.x, g.wanted.known.z) < 5, `known ${g.wanted.known.x}`); });

test('a crime during a search brings the search to it', () => { const g = city({ peds: 1 }); g.wanted.raise(2, ''); g.wanted.points = 20; g.wanted.sighting(); g.run(5); g.P.x = 200; g.peds.list[0].x = 203; g.wanted.crime('murder', { x: 200, z: 0, victim: {} }); g.run(6); same(g.wanted.state, 'search', 'state'); ok(Math.abs(g.wanted.known.x - 200) < 1, 'where'); });

test('changing cars: seen, they know the new one; unseen, the search is cut once and no star is lost', () => {
  const g = city({ cop: true }), a = {}, b = {}, c = {}; g.player.inCar = a; g.run(0.5); g.wanted.raise(2, ''); g.wanted.points = 20; g.wanted.sighting(); g.player.inCar = b; g.wanted.swap(b); same(g.wanted.known.car, b, 'seen');
  g.blind(true); g.run(4); const k = g.wanted.clock; g.player.inCar = c; g.wanted.swap(c); ok(Math.abs(g.wanted.clock - k * SEARCH.swapCut) < 0.01, 'cut'); g.player.inCar = a; g.wanted.swap(a); ok(Math.abs(g.wanted.clock - k * SEARCH.swapCut) < 0.01, 'only once'); same(g.wanted.level, 2, 'stars');
});

test('a hideout works out of sight, and quicker', () => { const g = city({ cop: true }); g.run(0.5); g.wanted.raise(2, ''); g.wanted.points = 20; g.wanted.sighting(); g.blind(true); g.run(3); g.hidden = true; g.run(RESPONSE[2].search / SEARCH.hideRate + RESPONSE[1].search / SEARCH.hideRate + 1); same(g.wanted.level, 0, 'stars'); });

test('an arrest takes a moment of standing still, and a gun in his hand puts an end to talking', () => {
  const g = city({ cop: true }), o = g.combat.officers.list[0]; o.z = 2; g.run(0.5); g.wanted.raise(1, ''); g.wanted.points = 1; g.wanted.sighting();
  const hold = () => g.wanted.arrestBy(o, 2, ARREST.foot, g.P); g.run(ARREST.time - 0.5, hold); same(g.wanted.arrested, false, 'not yet'); g.P.speed = 5; g.run(0.2, hold); g.P.speed = 0; g.run(ARREST.time - 0.5, hold); same(g.wanted.arrested, false, 'he broke loose'); g.run(1, hold); same(g.wanted.arrested, true, 'arrested');
  g.combat.armed = true; g.run(0.1, hold); same(g.wanted.arrested, false, 'armed'); g.run(ARREST.resist + 0.3, hold); same(g.wanted.level, 2, 'resisting'); same(g.wanted.lethal, true, 'they may shoot');
});

test('nobody is shot at for a theft', () => { const g = city({ cop: true }); g.run(0.5); for (let i = 0; i < 9; i++) g.wanted.crime('carjack', { victim: {} }); same(g.wanted.level, 2, 'stars'); same(g.wanted.lethal, false, 'lethal'); });
test('an officer nobody saw die is missed later', () => { const g = city(); same(g.wanted.crime('killPolice', { victim: {} }), 'missed', 'at first'); same(g.wanted.level, 0, 'stars'); g.run(CRIMES.killPolice.missed + 0.2); ok(g.wanted.level >= 2, 'later'); });
test('reckless driving: only in front of the police, and never more than one star', () => {
  const g = city(); g.run(20, () => g.wanted.driving(1 / 30, { speed: 40 })); same(g.wanted.level, 0, 'nobody about');
  const h = city({ cop: true }); h.run(60, () => h.wanted.driving(1 / 30, { speed: 40 })); same(h.wanted.level, 1, 'watched');
});
test('a reset clears everything and says so once', () => { const g = city({ cop: true, peds: 1 }); g.run(0.5); g.wanted.crime('killPolice', { victim: {} }); g.events.length = 0; g.wanted.reset('death'); same(g.wanted.level, 0, 'stars'); same(g.wanted.state, 'clear', 'state'); same(g.wanted.calls.length, 0, 'calls'); same(g.events.filter((e) => e[0] === 'level').length, 1, 'events'); g.run(5); same(g.wanted.level, 0, 'later'); });
test('a dead man commits no crimes', () => { const g = city({ cop: true }); g.run(0.5); g.dying = {}; same(g.wanted.crime('murder', { victim: {} }), null, 'murder'); same(g.wanted.level, 0, 'stars'); });
test('the state always fits the stars, whatever happens', () => {
  const g = city({ cop: true, peds: 3 }), kinds = Object.keys(CRIMES); let seed = 7; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); let last = 0; g.wanted.on('level', (e) => { same(e.from, last, 'an unbroken chain'); last = e.to; });
  for (let i = 0; i < 4000; i++) {
    if (R() < 0.06) g.wanted.crime(kinds[(R() * kinds.length) | 0], { victim: {} }); if (R() < 0.05) g.blind(R() < 0.8); if (R() < 0.01) g.hidden = !g.hidden; if (R() < 0.01) g.wanted.swap({}); if (R() < 0.002) g.wanted.reset('x'); g.run(0.2);
    const W = g.wanted; ok(W.level >= 0 && W.level <= 5 && Number.isInteger(W.level), `level ${W.level}`); same(W.state === 'clear', W.level === 0, `state ${W.state} at ${W.level}`); same(last, W.level, 'events'); ok(W.points >= (W.level ? STAR_AT[W.level] : 0) || !W.level, `points ${W.points} at ${W.level}`); ok(Number.isFinite(W.clock) && Number.isFinite(W.known.x), 'numbers');
  }
});
