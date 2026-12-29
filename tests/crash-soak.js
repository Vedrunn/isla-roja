// Crash after crash after crash, with the sound on, through death and the hospital and out again: does the game ever stop, does he ever leave his car, is anything left behind? On a freshly loaded page:
//   const S = await (await import('/tests/crash-soak.js')).boot(); await S.run(60); S.report()
// Every step goes through the game's own loop. What the live game would have lost to an exception (the rest of the frame and its picture) is caught here with its stack.
import { boot as bootCrash } from './crash-game.js';
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
const pick = (l) => l[(Math.random() * l.length) | 0], rnd = (a, b) => a + Math.random() * (b - a), PI = Math.PI;
const CARS = ['sedan', 'coupe', 'cabrio', 'muscle', 'volga', 'chevy', 'roadster', 'taxi', 'jeep', 'compact', 'soviet', 'police'];

export async function boot({ sound = true, draw = 0 } = {}) {
  const C = window.C?.G ? window.C : await bootCrash(), G = C.G, { MODELS } = await import('/src/car.js'), models = CARS.filter((m) => MODELS[m]), bikes = Object.keys(MODELS).filter((m) => MODELS[m].bike), mid = C.road.l * 0.5;
  if (sound && !G.sound.ctx) { delete G.sound.init; G.sound.init(); await Promise.race([G.sound.ready, new Promise((r) => setTimeout(r, 20000))]); }
  const S = { C, G, errors: new Map(), runs: 0, deaths: 0, out: [], stuck: [], bad: [], worst: [], left: [], draw, steps: 0, faults: 0 };
  const cam = G.gfx.camera, real = C.T.real.render, key = (code) => { for (const e of ['keydown', 'keyup']) { dispatchEvent(new KeyboardEvent(e, { code, key: code })); S.step(1 / 60, 'key'); } };
  /** One frame of the game. False: it threw. */
  S.step = (dt, what) => {
    const t = performance.now(), show = S.draw && S.steps % S.draw === 0; let ok = true; S.steps++; if (show) G.gfx.render = real; else G.gfx.render = () => {};
    try { G.advance(1, dt); } catch (e) { ok = false; const k = (e.stack || String(e)).split('\n').slice(0, 4).join(' | '), q = S.errors.get(k); if (q) q.n++; else S.errors.set(k, { n: 1, what }); }
    let f = 0; for (const [k, n] of G.faults || []) { f += n; const q = S.errors.get(k); if (q) q.n = n; else S.errors.set(k, { n, what }); } if (f > S.faults) ok = false; S.faults = f;   // (what main.js play() caught: a frame lost all the same)
    const ms = performance.now() - t; if (!show && ms > 60) S.worst.push([what, Math.round(ms)]); return ok;
  };
  const finite = () => { const p = G.player, h = p.human; return [p.x, p.z, p.y, p.heading, ...cam.position.toArray(), cam.quaternion.w, ...h.group.position.toArray(), h.list[0].position.x, h.list[8].quaternion.w].every(Number.isFinite) && G.cars.every((c) => Number.isFinite(c.x + c.z + c.vx + c.vz + c.yaw + c.heading + c.health)); };
  /** Is he where his state says he is? In the car: the figure within a metre and a half of the seat. */
  const astray = () => { const p = G.player, c = p.inCar; if (!c) return null; if (c.driver !== 'player') return `at the wheel, but the wheel is ${c.driver}'s`; if (!G.cars.includes(c)) return 'in a car that is gone'; if (!G.driveby.shown) return null; const g = p.human.group.position, d = Math.hypot(g.x - c.x, g.z - c.z); return d > c.spec.len / 2 + 0.6 ? `drawn ${d.toFixed(1)} m from his car` : null; };
  const SCENES = {
    wall: (m, v) => { C.wall(mid + 14); return C.drive(C.car(m, mid - 8, 0, 0, v), v); },
    slant: (m, v) => { C.wall(mid + 14); return C.drive(C.car(m, mid - 8, rnd(-2, 2), rnd(-0.7, 0.7), v), v); },
    headon: (m, v) => { C.car(pick(models), mid + 22, rnd(-1, 1), PI, rnd(5, 30), true); return C.drive(C.car(m, mid - 14, 0, 0, v), v); },
    tbone: (m, v) => { const me = C.drive(C.car(m, mid, 0, PI / 2, 4), 4); C.car(pick(['jeep', 'sedan', 'volga']), mid - 6 - v * 0.25, rnd(-1, 1), 0, v, true); return me; },
    pileup: (m, v) => { for (let i = 0; i < 4; i++) C.car(pick(models), mid + 8 + i * 6, rnd(-1.5, 1.5), rnd(-0.4, 0.4), 0, true); C.wall(mid + 40); return C.drive(C.car(m, mid - 12, 0, 0, v), v); },
    roll: (m, v) => { const me = C.drive(C.car(m, mid, 0, PI / 2, rnd(0, 8)), 0); C.car('jeep', mid - 8, rnd(-0.6, 0.6), 0, v); return me; },
    bike: (m, v) => { const b = pick(bikes); C.wall(mid + 14); return C.drive(C.car(b, mid - 8, 0, rnd(-0.3, 0.3), Math.min(v, 45)), Math.min(v, 45)); },
  };
  S.scenes = SCENES;
  /** One crash. o: scene, model, v, hp (his health before it), aim (leaning out with the gun), fp (first person), burn (the car catches fire). */
  S.one = async (o) => {
    const p = G.player, what = `${o.scene} ${o.model} ${o.v.toFixed(0)} hp${o.hp}${o.aim ? ' aim' : ''}${o.fp ? ' fp' : ''}${o.burn ? ' burn' : ''}`; S.runs++; let t = 0, died = false, threw = 0, hop = 0, sick = 0;
    if (G.state !== 'play') G.setState('play'); C.empty(); G.combat.health = o.hp; const me = SCENES[o.scene](o.model, o.v); G.combat.health = o.hp; if (!!G.rig.first !== !!o.fp) G.settings.toggleCamera?.(); if (o.burn) { me.health = Math.min(me.health, 20); }
    let lx = G.playerPos().x, lz = G.playerPos().z, outAt = null; const steer = rnd(-1, 1);
    for (let i = 0; t < (o.burn ? 16 : 8); i++) {
      const dt = o.dt ? o.dt() : 1 / 60; if (t < 0.4 && p.inCar === me) { me.steer = steer * 0.3; } if (o.aim) G.driveby.update(0, true, { recoil: 0, reloading: false });
      if (!S.step(dt, what)) threw++; t += dt; if (!finite() && !sick) { sick = t; S.bad.push(`${what} at ${t.toFixed(2)}`); }
      const P = G.playerPos(), d = Math.hypot(P.x - lx, P.z - lz); if (G.state === 'play') hop = Math.max(hop, d - Math.max(P.speed || 0, 45) * dt * 1.6); lx = P.x; lz = P.z;
      const a = G.state === 'play' && astray(); if (a) S.bad.push(`${what}: ${a}`);
      if (!me.spec.bike && outAt === null && p.inCar !== me && G.state === 'play') { outAt = t; S.out.push(`${what}: out of the car at ${t.toFixed(2)} s, ${G.dying ? (G.dying.death?.phys ? 'thrown' : G.dying.death?.name) : 'on foot'}${me.burned ? ', it blew up' : ''}`); }
      if (G.state === 'result') { died = true; break; } if (i % 40 === 39) await breathe();
    }
    for (let i = 0; i < 260 && !died && G.combat.health <= 0; i++) { if (!S.step(1 / 60, what)) threw++; died = G.state === 'result'; }   // (he died at the very end of it: it has to run its course)
    if (hop > 3) S.bad.push(`${what}: he jumped ${hop.toFixed(1)} m in a frame`);
    if (threw) S.stuck.push(`${what}: ${threw} frames lost`);
    if (!died && G.combat.health <= 0) { S.stuck.push(`${what}: dead, and nothing came of it`); }
    if (died) { S.deaths++; for (let i = 0; i < 8 && G.state === 'result'; i++) key('Enter'); for (let i = 0; i < 20; i++) S.step(1 / 60, `${what} (after)`); if (!finite()) S.stuck.push(`${what}: numbers still bad after the hospital`); if (G.state !== 'play' || G.dying || G.combat.health < 99 || p.inCar || !p.human.group.visible) S.stuck.push(`${what}: after death state ${G.state}, dying ${!!G.dying}, hp ${G.combat.health}, car ${!!p.inCar}, seen ${p.human.group.visible}`); const x = p.x, z = p.z; dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' })); for (let i = 0; i < 40; i++) S.step(1 / 60, `${what} (walk)`); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w' })); if (Math.hypot(p.x - x, p.z - z) < 0.3) S.stuck.push(`${what}: cannot walk after it`); }
    S.last = `${what}: ${died ? 'died' : `lives, ${G.combat.health.toFixed(0)}`}`;
  };
  S.run = async (n, only = null) => {
    const kinds = only || Object.keys(SCENES); for (let i = 0; i < n; i++) { const o = { scene: kinds[i % kinds.length], model: pick(models), v: pick([8, 16, 25, 34, 45, 60, 85]) * rnd(0.9, 1.1), hp: pick([100, 100, 40, 8]), aim: Math.random() < 0.15, fp: Math.random() < 0.3, burn: Math.random() < 0.12 }; if (Math.random() < 0.5) { const r = Math.random; o.dt = () => 0.004 + r() * 0.04; } await S.one(o); await breathe(); }
    S.done = true; return S.report();
  };
  S.weigh = () => ({ scene: (() => { let n = 0; G.scene.traverse(() => n++); return n; })(), geometries: G.renderer.info.memory.geometries, textures: G.renderer.info.memory.textures, programs: G.renderer.info.programs?.length, cars: G.cars.length, bodies: G.bodies.list.length, riders: G.riders.list.length, deaths: G.deaths.list.length, voices: G.sound.impacts?.voices.length, heap: Math.round((performance.memory?.usedJSHeapSize || 0) / 1e6) });
  S.report = () => ({ runs: S.runs, deaths: S.deaths, errors: [...S.errors].map(([k, q]) => `${q.n}× (${q.what}) ${k}`), stuck: S.stuck, bad: [...new Set(S.bad)].slice(0, 20), out: S.out, worst: S.worst.sort((a, b) => b[1] - a[1]).slice(0, 8), last: S.last });
  return (window.S = S);
}
