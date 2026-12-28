// Bullets, fists, boots and blades on the cars of the crash lab. In the console of /tests/crashlab.html: const D = await import('/tests/damagelab.js'); D.guns(LAB, 'sedan').
import * as THREE from 'three';
import { aimAt, shoot, strike, wheelHit, shootTyre, cutTyre } from '/src/carhits.js';

/** What the hits ask of the game, counted and otherwise left out. */
export function stub() {
  const n = {}, count = (k) => () => { n[k] = (n[k] || 0) + 1; };
  return { n, crashfx: { spall: count('spall'), rubber: count('rubber') }, sound: { impacts: { strike: count('strike'), blowCar: count('blowCar') } } };
}
/** A ray at a spot given in the car's own frame (x to its left, y up, z forward), from `from` (the way to it from the spot, same frame). */
export function ray(c, at, from) {
  c.group.updateMatrixWorld(true); const M = c.body.matrixWorld, a = new THREE.Vector3(...at).applyMatrix4(M), o = new THREE.Vector3(at[0] + from[0], at[1] + from[1], at[2] + from[2]).applyMatrix4(M), d = a.clone().sub(o).normalize(); return { o, d };
}
export function fire(g, c, at, from, gun = 'pistol', dmg = 34) { const { o, d } = ray(c, at, from), w = wheelHit(c, o, d, 60), on = aimAt(c, o, d, 60); if (w && (!on?.p || w.t < on.t)) return { tyre: shootTyre(g, c, { wheel: w.i, rim: w.rim, d, x: o.x + d.x * w.t, y: o.y + d.y * w.t, z: o.z + d.z * w.t }, gun), i: w.i, rim: w.rim }; if (on) shoot(g, on, gun, dmg, 8); return on; }
export function blow(g, c, at, from, id, way, len) { const { o, d } = ray(c, at, from), on = aimAt(c, o, d, 60, true); if (on) strike(g, on, id, way, len); return on; }
export const say = (on) => (on ? { t: +on.t?.toFixed?.(3), p: on.p?.map((v) => +v.toFixed(3)), n: on.n?.map((v) => +v.toFixed(2)), kit: on.kit, part: on.part, panes: on.panes?.map((q) => q.name), tyre: on.tyre, i: on.i, rim: on.rim } : on);
export { aimAt, shoot, strike, wheelHit, shootTyre, cutTyre };

/** A place on the outside of a car: `side` 1 left, -1 right; the ray comes in from there. */
const r = (a, b) => a + Math.random() * (b - a);
/** Something of everything on one car, close up; six pictures. */
export function all(L, g, model, o) {
  L.clear(); const c = L.car(model, 0, 0, 0, 0, o), s = c.spec, X = s.wid / 2, Z = s.len / 2;
  for (let i = 0; i < 5; i++) fire(g, c, [X, r(0.55, 0.8), r(-0.4, 0.8)], [4, 0.5, r(-1, 1)], 'pistol'); for (let i = 0; i < 6; i++) fire(g, c, [X, 0.66 + r(-0.03, 0.03), 0.25 + r(-0.03, 0.03)], [4, 0.4, 0], 'rifle');
  for (let i = 0; i < 4; i++) blow(g, c, [X, 0.62, -0.25 + i * 0.01], [1.5, 0.1, 0], 'kick'); blow(g, c, [X, 0.85, -0.05], [1.5, 0.2, 0], 'overhand');
  blow(g, c, [X, 0.8, 1.3], [1.5, 0.4, 0], 'slash', [0, -0.2, 0.95], 0.4); blow(g, c, [X, 0.78, 1.2], [1.5, 0.4, 0], 'heavy', [0, -0.7, 0.7], 0.3); blow(g, c, [0.3, 1, Z - 0.7], [0, 1.5, 0.8], 'chop', [1, 0, 0.2], 0.3); blow(g, c, [0.35, 1, Z - 0.9], [0, 1.5, 0.8], 'heavy', [1, 0, -0.3], 0.4);
  fire(g, c, [0.3, 1.15, 0.75], [0.3, 0.6, 4], 'rifle'); fire(g, c, [-0.2, 1.2, 0.72], [0.3, 0.6, 4], 'pistol'); for (let i = 0; i < 6; i++) fire(g, c, [r(-0.6, 0.6), r(0.45, 0.9), Z], [r(-1, 1), 0.4, 4], 'smg');
  fire(g, c, [X, s.wheelR * 1.6, s.wheelbase / 2], [4, 0, 0], 'pistol'); L.run(0.2);
  L.shot([{ at: [X, 0.7, 0.2], from: [2.2, 0.6, 1.2], fov: 36 }, { at: [X, 0.68, 0.1], from: [1, 0.25, -0.9], fov: 34 }, { at: [X, 0.75, 1.3], from: [1.3, 0.5, 0.6], fov: 34 }, { at: [0.3, 0.95, Z - 0.8], from: [0.5, 1, 1.1], fov: 38 }, { at: [0, 1.2, 0.6], from: [0.3, 0.5, 2.4], fov: 36 }, { at: [0, 0.65, Z], from: [0.8, 0.5, 2.2], fov: 44 }], 640, 460, 3);
  return c;
}
/** One front tyre from whole to nothing: full, half empty, flat, torn, bare; and a car driven on flats. */
export function tyresOf(L, g, model = 'sedan', o) {
  L.clear(); const V = [], set = [[0, 0], [0.5, 0], [1, 0], [1, 0.45], [1, 1]];
  set.forEach(([f, k], n) => { const c = L.car(model, n * 6, 0, 0, 0, o); c.prepTyre(0); c.flatTo[0] = c.flat[0] = f; c.rag[0] = k; L.run(0); V.push(c); }); L.run(0.6);
  L.shot(V.flatMap((c) => [{ at: [c.x + 0.9, 0.4, c.spec.wheelbase / 2], from: [1.7, 0.25, 0.5], fov: 36 }]).concat([{ at: [24, 0.6, 0], from: [4.5, 0.9, 5], fov: 36 }]), 480, 360, 3); return V;
}
/** What things stand: a windscreen, side windows, lamps, a door, a bumper; and a car shot at and then driven into a wall. */
export function limits(L, g) {
  const out = {}, A = []; L.clear();
  { const c = L.car('sedan', 0, 0, 0), log = []; for (let i = 0; i < 14; i++) { fire(g, c, [r(-0.5, 0.5), r(1.1, 1.25), 0.75], [r(-0.5, 0.5), 0.5, 4], 'pistol'); L.run(0.02); log.push(c.damage?.gone.get('windscreen') || (c.damage ? 'whole' : '-')); } out.windscreen = log.join(' '); A.push(c); }
  { const c = L.car('sedan', 5, 0, 0), log = []; for (let i = 0; i < 5; i++) { const on = blow(g, c, [0.7, 1.2, 0.45], [1.5, 0.1, 0], 'cross'), n = on?.panes?.[0]?.name; log.push(`${n}:${c.damage?.gone.get(n) || 'whole'}`); } out.fistOnWindow = log.join(' ');
    out.lamps = []; for (const [x, z] of [[0.75, 2.6], [-0.75, 2.6], [0.75, -2.6]]) for (const y of [0.55, 0.65, 0.75, 0.85]) { fire(g, c, [x, y, z], [0, 0.1, z > 0 ? 4 : -4]); out.lamps.push(c.damage.lamps.map(Number).join('')); } A.push(c); }
  { const c = L.car('sedan', 10, 0, 0); let n = 0; while (!(c.damage?.state.doorL) && n < 80) { blow(g, c, [0.95, 0.6, 0.1], [1.5, 0.1, 0], 'kick'); n++; } out.kicksToSpringADoor = n; n = 0; while ((c.damage?.state.bumperF || 0) < 2 && n < 90) { fire(g, c, [r(-0.6, 0.6), 0.5, 2.6], [0, 0.2, 4], 'rifle'); n++; } out.rifleRoundsToDropABumper = n; out.state = { ...c.damage.state }; A.push(c); }
  { const c = L.car('sedan', 15, 0, 0, 14, { driver: 'x' }); for (let i = 0; i < 12; i++) fire(g, c, [r(-0.7, 0.7), r(0.6, 0.9), 2.6], [0, 0.3, 4]); L.wall(15, 8, 3, 0.5); out.marksBefore = c.damage.marks.list.length; L.run(1.6); out.crash = { ...c.damage.state }; out.marksAfter = c.damage.marks.list.length; A.push(c); }
  L.shot([{ at: [0, 1, 0.8], from: [0.8, 0.8, 3], fov: 36 }, { at: [5, 0.9, 0], from: [3.4, 0.8, 2.6], fov: 40 }, { at: [10, 0.8, 1.6], from: [2.4, 0.9, 3.4], fov: 40 }, { at: [A[3].x, 0.8, A[3].z + 1.5], from: [2.6, 1.2, 2.6], fov: 40 }], 640, 460, 2); return out;
}
/** What the marks cost the graphics card: a door full of them over the whole picture, with and without, in turns (ms a picture). */
export function cost(L, g, turns = [0, 1, 1, 0, 0, 1, 1, 0]) {
  L.clear(); const c = L.car('coupe', 0, 0, 0), gl = L.renderer.getContext(), px = new Uint8Array(4), view = [{ at: [0.9, 0.7, 0.2], from: [1.6, 0.5, 0.6], fov: 40 }]; for (let i = 0; i < 100; i++) fire(g, c, [0.95, 0.5 + Math.random() * 0.35, Math.random() * 1.4 - 0.6], [4, 0.3, 0], i % 2 ? 'rifle' : 'pistol'); L.run(0.05);
  const M = c.damage.marks, wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), out = { marks: M.list.length, with: [], without: [] }; L.shot(view, 1280, 800, 1); wait();
  for (const on of turns) { M.attr.array[0] = on ? M.at : 0; M.attr.needsUpdate = true; L.shot(view, 1280, 800, 1); wait(); const t = performance.now(); for (let i = 0; i < 25; i++) L.shot(view, 1280, 800, 1); wait(); out[on ? 'with' : 'without'].push(+((performance.now() - t) / 25).toFixed(2)); } M.attr.array[0] = M.at; M.attr.needsUpdate = true; return out;
}
