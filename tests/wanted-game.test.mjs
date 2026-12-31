// The wanted system in the running game: real people, cars, bullets and blasts, stepped fast and not drawn. In the browser console, on a freshly loaded page:
//   const T = await (await import('/tests/wanted-harness.js')).boot();
//   await (await import('/tests/wanted-game.test.mjs')).run(T)          (or run(T, 'hideout') for the ones whose name has that word)
import { apply } from '../src/ballistics.js';
import { lineOfSight } from '../src/world.js';
import { HIDEOUTS } from '../src/hideouts.js';

const ok = (v, what) => { if (!v) throw new Error(what); };
const same = (a, b, what) => ok(Object.is(a, b), `${what}: expected ${b}, got ${a}`);
const SPOT = 973;                                     // a crossing in the middle of the old town

const out = [];                                       // remarks
const tests = {
  'a shotgun blast on an officer is one attack, not one per pellet': (T, G, W) => {
    const o = T.officer(8); T.run(0.6); const p0 = W.points;
    for (let i = 0; i < 8; i++) apply(G, G.combat, { kind: 'officer', target: o, x: o.x, y: 1.3, z: o.z, d: { x: 0, y: 0, z: 1 } }, 4);
    same(W.points - p0, 20, 'points (the two stars it brings at once)'); same(W.level, 2, 'stars'); same(W.lethal, true, 'they may shoot back');
  },
  'an army shell that kills people is not his crime': (T, G, W) => { const p = T.ped(); G.response.explode(p.x + 1, 0, p.z, 9, 90); ok(p.dead, 'the man is dead'); T.run(20); same(W.level, 0, 'stars'); },
  'his own shell is': (T, G, W) => { T.officer(12); T.run(0.5); const p = T.ped(); G.response.explode(p.x + 1, 0, p.z, 9, 90, null, true); T.run(20); ok(W.level >= 2, `stars ${W.level}`); },
  'a patrol car blown up by him: it goes off the list, three stars, and another is sent': (T, G, W) => {
    T.run(4); const u = G.police.cops[0], c = u.car; T.put(c.x + 25, c.z); T.run(0.2); G.response.explode(c.x, 0, c.z, 9, 400, null, true); T.run(20);
    ok(!G.police.cops.some((v) => v.car === c), 'off the list'); same(c.siren, false, 'siren'); ok(W.points >= 60, `points ${W.points}`); same(W.level >= 3, true, `stars ${W.level}`); ok(G.police.cars >= 4, `cars ${G.police.cars}`);
  },
  'ten crimes in one frame': (T, G, W) => { T.officer(8); T.run(0.5); for (let i = 0; i < 10; i++) { W.crime('murder', { victim: {} }); W.crime('shots'); W.crime('carjack', { victim: {} }); } same(W.level, 3, 'three stars at once, and no more'); T.run(0.1); same(document.querySelectorAll('#stars .on').length, 3, 'on the screen'); },
  'a hideout is no use in full view, and works once they have lost him': (T, G, W) => {
    const h = HIDEOUTS[1]; T.put(h.x, h.z); const o = T.officer(6); T.run(1.5); T.level(2); W.violent = false; for (let i = 0; i < 30; i++) { G.combat.officers.list.forEach((q) => { if (q !== o) q.sees = false; }); T.run(0.05); }
    same(G.hidden, false, 'hidden in view'); same(W.level, 2, 'stars'); G.combat.officers.clear(); for (const u of [...G.police.cops]) G.removeAI(u.car);
    const t = T.run(40, () => { G.combat.officers.clear(); return W.level > 0; }); same(W.level, 0, 'stars at the end'); ok(t > 5 && t < 25, `took ${t} s`);
  },
  'a car changed out of sight shortens the search; in sight they know the new one': async (T, G, W) => {
    await T.drive(SPOT, 0); T.stop(); T.run(0.5); T.level(2); T.alone(6); same(W.state, 'search', 'state'); const k = W.clock, b = G.cars.find((c) => c !== G.player.inCar && !c.driver && !c.spec.bike);
    G.player.inCar.driver = null; G.player.inCar = b; b.driver = 'player'; W.swap(b); ok(W.clock < k, 'the clock'); same(W.level, 2, 'no star is lost'); ok(W.known.car !== b, 'they look for the old one');
    W.sighting(); same(W.known.car, b, 'seen in it'); b.driver = null; G.player.inCar = null;
  },
  'he gets away: every star goes, one after another, and patrols go back to their beat': (T, G, W) => {
    T.level(5); const seen = []; const t = T.alone(170, () => { if (seen.at(-1) !== W.level) seen.push(W.level); return W.level > 0; }); same(seen.join(''), '543210', 'stars'); ok(t < 160, `took ${t} s`); T.run(4);
    ok(G.police.cops.every((u) => u.state === 'patrol' && !u.car.siren), 'patrols'); ok(G.combat.officers.list.every((o) => o.mode === 'patrol' || o.mode === 'leave' || o.mode === 'down'), 'officers'); same(document.querySelectorAll('#stars .on').length, 0, 'on the screen');
  },
  'an arrest: held, taken in, and a clean sheet': (T, G, W) => { T.god = false; T.officer(6); T.run(0.5); T.level(1); const t = T.run(25, () => G.state === 'play'); same(G.state, 'result', `state after ${t} s`); same(G.lastReason, 'arrest', 'reason'); T.settle(); same(W.level, 0, 'stars'); same(G.state, 'play', 'state'); },
  'he dies with four stars: he wakes up with none, and nobody is after him': (T, G, W) => { T.god = false; T.level(4); T.run(1); G.combat.hurt(500); T.run(12, () => G.state === 'play'); same(G.lastReason, 'killed', 'reason'); T.settle(); T.run(5); same(W.level, 0, 'stars'); same(G.police.cops.filter((u) => u.state !== 'patrol').length, 0, 'units'); },
  'no mission starts while they are after him': (T, G, W) => { const m = G.missions.next; if (!m) return; T.put(...m.start); T.level(1); T.run(0.1); T.key('Enter'); same(G.state, 'play', 'state'); same(!!G.missions.active, false, 'mission'); },
  'helicopters and the army come, and go home again': (T, G, W) => {
    T.level(5); let most = 0, army = 0; T.run(35, () => { W.sighting(); W.holdT = 0;   // (he stands still, and would be arrested: policeai.js)
      most = Math.max(most, G.response.helis.filter((h) => h.mode !== 'leave' && h.mode !== 'wreck' && h.mode !== 'gone').length); army = Math.max(army, G.police.cops.filter((u) => u.car.army).length); });
    same(most, T.cfg.RESPONSE[5].helis, 'helicopters'); ok(army >= 4, `army vehicles ${army}`); W.reset('test'); G.combat.officers.clear(); T.run(45); same(G.response.helis.length, 0, 'helicopters left');
    const left = () => G.police.cops.filter((u) => u.car.army), t = T.run(90, () => left().length > 0); out.push(`the last army vehicle was gone after ${Math.round(45 + t)} s`);   // (they drive off, and are taken away where he cannot see it)
    ok(!left().length, `army left: ${left().map((u) => `${u.car.armyKind} ${Math.round(Math.hypot(u.car.x - G.player.x, u.car.z - G.player.z))} m off, ${u.car.speed.toFixed(1)} m/s, still ${Math.round(u.driver.stillT)} s, wait ${u.driver.waitT.toFixed(0)}, health ${Math.round(u.car.health)}`).join('; ')}`);
  },
  'far away: the units he left behind are taken off, and new ones come from where he was last seen': (T, G, W) => { T.level(3); T.run(8); const old = G.police.cops.map((u) => u.car); T.put(-1110, 215); T.run(3); ok(old.every((c) => !G.police.cops.some((u) => u.car === c)), 'old units'); same(W.level, 3, 'stars'); ok(W.state === 'search', W.state); },
  'the screen and the state agree while everything changes at once': (T, G, W) => { for (let i = 0; i < 150; i++) { const n = (i * 7) % 6; if (n) { W.reset('x'); T.level(n); } else W.reset('x'); G.advance(1, 1 / 30); same(document.querySelectorAll('#stars .on').length, W.level, `step ${i}`); } },
};

/** `only`: the scenarios with this in their name; `part` of `of`: every so-manieth one, to share them out over several tabs. */
export async function run(T, only = '', part = 0, of = 1) {
  const G = T.G, W = G.wanted, res = { passed: [], failed: [], notes: out };
  T.officer = (d) => { // one who stands `d` metres off, looking at him, with nothing in the way
    const P = G.playerPos();
    for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d; if (!G.grid.pointIn(x, z) && lineOfSight(G.grid, x, z, P.x, P.z)) return G.combat.officers.add(x, z, { heading: a + Math.PI }); }
    throw new Error('nowhere to stand');
  };
  T.ped = () => { const P = G.playerPos(), p = G.peds.list.filter((q) => q.b && !q.down).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0]; T.put(p.x + 15, p.z); return p; };
  /** So many seconds in which no policeman gets near enough to see him. */
  T.alone = (sec, each) => T.run(sec, (t) => { for (const u of G.police.cops) { u.sees = false; u.lookT = 1; } for (const o of G.combat.officers.list) { o.sees = false; o.lookT = 1; } for (const h of G.response.helis) { h.sees = false; h.lookT = 1; } return each?.(t); });
  T.key = (code) => { dispatchEvent(new KeyboardEvent('keydown', { code, key: code })); G.advance(1, 1 / 30); dispatchEvent(new KeyboardEvent('keyup', { code, key: code })); G.advance(1, 1 / 30); };
  T.settle = () => { for (let i = 0; i < 5 && G.state === 'result'; i++) T.key('Enter'); };
  for (const [name, fn] of Object.entries(tests).filter((_, i) => i % of === part)) {
    if (!name.includes(only)) continue;
    try { T.stop(); T.god = true; T.settle(); if (G.player.inCar) { G.player.inCar.driver = null; G.player.inCar = null; } T.put(G.graph.nodes[SPOT].x, G.graph.nodes[SPOT].z); T.clear(); T.run(0.5); await fn(T, G, W); res.passed.push(name); } catch (e) { res.failed.push(`${name}: ${e.message} | ${T.log.slice(-6).join('; ')}`); }
    await new Promise((r) => setTimeout(r, 0));
  }
  T.clear(); res.errors = T.errors;
  return (window.__wanted = res);
}
