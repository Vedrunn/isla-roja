// The police officers on foot (src/policeai.js) in the running game, in the police test area (src/policelab.js), stepped fast and not drawn. In the browser console, on a freshly loaded page:
//   const T = await (await import('/tests/wanted-harness.js')).boot();
//   await (await import('/tests/police-ai.test.mjs')).run(T)          (or run(T, 'warning') for the ones whose name has that word)
import { WARNING } from '../src/policeconfig.js';
import { angleWrap } from '../src/util.js';

const ok = (v, what) => { if (!v) throw new Error(what); };
const same = (a, b, what) => ok(Object.is(a, b), `${what}: expected ${b}, got ${a}`);

const tests = {
  'warning: he stands still with his gun down: nobody shoots, and he is arrested': (T, L) => { L.start(2); L.arm(); const t = T.run(25, () => L.G.state === 'play'); same(L.shots.length, 0, 'shots'); same(L.said[0], '¡ALTO! ¡BAJE EL ARMA!', 'the shout'); same(L.G.state, 'result', `after ${t} s`); same(L.G.lastReason, 'arrest', 'reason'); },
  'warning: each stands with his gun on him for as long as it says, and they shout once': (T, L) => {
    L.start(2); const at = L.men.map(() => null), moved = L.men.map(() => 0); let was = L.men.map((o) => [o.x, o.z]);
    T.run(4, (t) => { L.men.forEach((o, i) => { if (o.warnT > 0) { at[i] ??= [t, t]; at[i][1] = t; moved[i] += Math.hypot(o.x - was[i][0], o.z - was[i][1]); ok(o.mesh.gun.visible || !o.mesh.human.mesh.visible, 'the gun is out'); ok(o.aimT >= 0, 'aiming'); } }); was = L.men.map((o) => [o.x, o.z]); });
    at.forEach((a, i) => { ok(a, `officer ${i} warned`); ok(Math.abs(a[1] - a[0] - WARNING.aim) < 0.15, `officer ${i}: ${(a[1] - a[0]).toFixed(2)} s`); ok(moved[i] < 0.1, `officer ${i} moved ${moved[i].toFixed(2)} m`); }); same(L.said.length, 1, `shouts (${L.said})`);
  },
  'warning: he runs: they shoot, but not before he has had time to stop': (T, L) => { L.start(2); const t = L.until(8, () => { L.go(5.6); return L.shots.length > 0; }); same(L.ai.fight, 'ran', 'why'); ok(t > WARNING.runGrace && t < WARNING.runGrace + 2.5, `first shot after ${t} s`); },
  'warning: he stops, then bolts: they shoot': (T, L) => { L.start(2); T.run(2); same(L.shots.length, 0, 'while he stood'); const t = L.until(5, () => { L.go(5.6); return L.shots.length > 0; }); ok(t < 1.5, `after ${t} s`); },
  'warning: he aims at one of them: they shoot': (T, L) => { L.start(2); L.arm(); T.run(1); same(L.ai.fight, null, 'before'); L.until(3, () => { L.aim(L.men[1]); return L.shots.length > 0; }); same(L.ai.fight, 'aimed', 'why'); ok(L.shots.length > 0, 'shots'); },
  'warning: his gun raised, but at nobody: they do not shoot': (T, L) => { L.start(2); L.arm(); const P = L.G.player; T.run(3, () => { const a = L.men.map((o) => Math.atan2(o.x - P.x, o.z - P.z)); let best = 0, room = 0; for (let i = 0; i < 36; i++) { const y = i * Math.PI / 18, r = Math.min(...a.map((b) => Math.abs(angleWrap(b - y)))); if (r > room) { room = r; best = y; } } L.aim(null, best); }); same(L.ai.fight, null, 'a reason'); same(L.shots.length, 0, 'shots'); },
  'warning: he shoots: they shoot back at once': (T, L) => { L.start(2); L.arm(); T.run(0.6); L.G.combat.alarm(); const t = L.until(3, () => L.shots.length > 0); same(L.ai.fight !== null, true, 'a fight'); ok(t < 1.6, `after ${t} s`); },
  'warning: with one star he runs, and they run after him without shooting': (T, L) => { L.start(1); T.run(5, () => L.go(3.6)); same(L.said.length > 0, true, 'a shout'); same(L.shots.length, 0, 'shots'); same(L.G.wanted.level, 1, 'stars'); },
  'warning: one star, a gun in his hand but lowered: an arrest, not a second star': (T, L) => { L.start(1); L.arm(); let most = 1; T.run(25, () => { most = Math.max(most, L.G.wanted.level); return L.G.state === 'play'; }); same(most, 1, 'stars'); same(L.G.lastReason, 'arrest', 'reason'); },
  'warning: after a fight he puts his gun away and stands still: they stop shooting and arrest him': (T, L) => { L.start(2); L.arm(); T.run(0.6); L.G.combat.alarm(); T.run(3); ok(L.shots.length > 0, 'a fight'); L.arm(false); T.run(WARNING.giveUp + 0.3); same(L.ai.fight, null, 'over'); const n = L.shots.length; T.run(25, () => L.G.state === 'play'); same(L.shots.length, n, 'no more shots'); same(L.G.lastReason, 'arrest', 'reason'); },
  'warning: a lowered gun is not enough once he has fired it': (T, L) => { L.start(2); L.arm(); T.run(0.6); L.G.combat.alarm(); T.run(5); same(L.ai.fight !== null, true, 'still a fight'); },
  'warning: lost after he only ran, found again: they shout again': (T, L) => { L.start(2); L.until(6, () => { L.go(5.6); return L.ai.fight; }); L.stop(); same(L.ai.fight, 'ran', 'why'); L.blind(5); same(L.G.wanted.state, 'search', 'lost'); same(L.ai.fight, null, 'forgotten'); const n = L.said.length; T.run(6, () => L.said.length === n); ok(L.said.length > n, 'a new shout'); },
  'warning: in a car: he is told to stop it; standing there he is arrested': (T, L) => { L.start(2); L.drive(); T.run(25, () => L.G.state === 'play'); same(L.said[0], '¡PARE EL CARRO!', 'the shout'); same(L.shots.length, 0, 'shots'); same(L.G.lastReason, 'arrest', 'reason'); },
  'warning: in a car: he drives off: they shoot': (T, L) => { L.start(2); L.drive(); T.run(1.2); same(L.shots.length, 0, 'before'); L.until(5, () => { L.go(9); return L.shots.length > 0; }); same(L.ai.fight, 'ran', 'why'); ok(L.shots.length > 0, 'shots'); },
  'warning: soldiers do not shout, and shoot as they always did': (T, L) => { L.start(2); const at = L.men.map((o) => [o.x, o.z]); L.O.clear(); L.men = at.map(([x, z]) => L.O.add(x, z, { mode: 'chase', aware: 1, soldier: true })); const army = Object.getOwnPropertyDescriptor(L.G.wanted.response, 'army'); L.G.wanted.response.army = [0, 0, 0]; try { T.run(5); } finally { Object.defineProperty(L.G.wanted.response, 'army', army); } same(L.said.length, 0, 'shouts'); ok(L.shots.length > 0, 'shots'); },
};

export async function run(T, only = '', part = 0, of = 1) {
  const G = T.G, lab = await import('../src/policelab.js'), res = { passed: [], failed: [], errors: T.errors }, O = G.combat.officers, L = { G, O, ai: O.ai, shots: [], said: [], men: [] };
  const area = lab.start(G), fire = O.fire, toast = G.hud.toast, lab2 = { t: 0 };
  O.fire = function (o, ...r) { L.shots.push([lab2.t, o]); return fire.call(this, o, ...r); };
  G.hud.toast = function (es, ...r) { if (es[0] === '¡') L.said.push(es); return toast.call(this, es, ...r); };
  /** The test area afresh, with `stars`. */
  L.start = (stars) => { L.settle(); area.mode = stars === 2 ? 0 : 1; area.restart(); L.men = area.men; L.shots.length = L.said.length = 0; T.god = true; L.way = null; };
  L.settle = () => { for (let i = 0; i < 5 && G.state === 'result'; i++) { dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter' })); G.advance(1, 1 / 30); dispatchEvent(new KeyboardEvent('keyup', { code: 'Enter', key: 'Enter' })); G.advance(1, 1 / 30); } };
  /** Steps until `fn` says true (or stops saying so), at most `sec` seconds; how long it took. */
  L.until = (sec, fn) => T.run(sec, () => { const r = fn(); return !r; });
  L.arm = (on = true) => { G.combat.select(on ? G.combat.weaponIndex('pistol') : 0); };
  /** He points his gun at `o`, or towards `yaw`. */
  L.aim = (o, yaw = 0) => { const p = G.player; G.combat.aimT = 1.2; G.rig.yaw = o ? Math.atan2(o.x - p.x, o.z - p.z) : yaw; };
  /** He goes at `v` m/s, back and forth along the street he looks down (the keys are not pressed here: his speed is set, as the police see it). */
  L.go = (v) => { const p = G.player; p.speed = v; const f = G.playerPos; L.real ??= f; G.playerPos = () => ({ ...L.real(), speed: v }); };
  /** He sits at the wheel of the patrol car nearest to him. */
  L.drive = () => { const c = area.cars[2]; c.driver = 'player'; G.player.inCar = c; };
  L.stop = () => { if (L.real) G.playerPos = L.real; L.real = null; };
  /** Nobody can see him for `sec` seconds. */
  L.blind = (sec) => T.run(sec, () => { for (const o of O.list) { o.sees = false; o.lookT = 1; } });
  for (const [name, fn] of Object.entries(tests).filter((_, i) => i % of === part)) {
    if (!name.includes(only)) continue;
    try { await fn(T, L); res.passed.push(name); } catch (e) { res.failed.push(`${name}: ${e.message}`); }
    L.stop(); await new Promise((r) => setTimeout(r, 0));
  }
  O.fire = fire; G.hud.toast = toast; return (window.__police = res);
}
