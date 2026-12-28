// Does anything a car knocks over go through it? Real lamps, signs and street furniture of the town, struck at several speeds, dead centre and with a corner; the deepest any of it has been inside the car
// while it fell and when it lay still. On a freshly loaded page: const P = await (await import('/tests/posts.js')).boot(); await P.all()
import { boot as bootCrash } from './crash-game.js';
import { pushOut, FLOOR } from '/src/physics/hull.js';
import * as THREE from 'three';
const f = (v, n = 2) => v.toFixed(n);
export async function boot() {
  const C = window.C?.G ? window.C : await bootCrash(), G = C.G, V = new THREE.Vector3(), O = {}, P = { C, used: new Set() }; let now = null;
  const { ground } = await import('/src/ground.js'), { surface } = await import('/src/fx.js'); P.sets = { lamps: G.city.streetLamps.lamps, signs: G.city.signs.signs };
  /** A standing post with a free run-up of 14 m and room behind it: [post, heading]. */
  P.find = (list) => { const H = G.grid, near = []; for (const L of list) { if (P.used.has(L) || L.fall || L.box.cx > 1e6) continue; for (let k = 0; k < 16; k++) { const h = (k / 16) * Math.PI * 2, s = Math.sin(h), c = Math.cos(h); let ok = true; for (let d = -14; d <= 20 && ok; d += 1) { const x = L.x + s * d, z = L.z + c * d; if (ground.blocked(x, z) || Math.abs(ground.y(x, z) - L.y) > 0.5) ok = false; H.query(x - 1.6, z - 1.6, x + 1.6, z + 1.6, near); for (const b of near) if (b !== L.box && !(b.felled > 0)) ok = false; } if (ok) { P.used.add(L); return [L, h]; } } } return null; };
  /** How deep the post is in the car, at its own spots (closer together than the ones it is simulated with). */
  P.depth = (L, c) => { const B = L.fall?.body; if (!B) return 0; let m = 0; for (let i = 0; i < B.pts.length; i++) for (const k of [0, 0.5]) { V.copy(B.pts[i].l); if (k && B.pts[i + 1]) V.lerp(B.pts[i + 1].l, k); V.applyQuaternion(B.q).add(B.p); if (pushOut(c, 0, V.x, V.y, V.z, 0.01, true, O, B.L.fall.a > 1.35 ? FLOOR : undefined)) m = Math.max(m, O.deep); } return m; };
  P.sunk = (L) => { const B = L.fall?.body; if (!B) return 0; let m = 0; for (const s of B.pts) { V.copy(s.l).applyQuaternion(B.q).add(B.p); m = Math.max(m, surface.y(V.x, V.z) - V.y); } return m; };
  P.loose = (b, c) => { let m = 0; for (const r of G.bodies.spots(b)) if (pushOut(c, 0, b.p.x + r.x, b.p.y + r.y, b.p.z + r.z, 0, true, O)) m = Math.max(m, O.deep); return m; };
  P.post = async (kind, v, side = 0, model = 'sedan', brake = false) => {
    const got = P.find(P.sets[kind]); if (!got) return `no free ${kind}`; const [L, h] = got, s = Math.sin(h), k = Math.cos(h); C.empty(); const x = L.x - s * (3 + v * 0.35) + k * side, z = L.z - k * (3 + v * 0.35) - s * side; C.T.put(x - s * 2, z - k * 2);
    const c = C.car(model, 0, 0, 0, 0); c.x = x; c.z = z; c.heading = h; C.drive(c, v); let most = 0, deepT = 0, n = 0, sunk = 0, last = 0, still = null; now = { L, c }; const top = L.top ?? 4;
    const r = await C.run(5, (t) => { if (!L.fall && t < 1.5) { c.vx = s * v; c.vz = k * v; } else if (brake || t > 2) { c.brake = 1; } last = P.depth(L, c); if (last > most) { most = last; deepT = t; } if (last > 0.05) n++; sunk = Math.max(sunk, P.sunk(L)); if (!still && L.fall?.body.asleep) still = t; }); void r;
    const B = L.fall?.body, flew = B ? Math.hypot(L.x - (x + s * (3 + v * 0.35) - k * side), L.z - (z + k * (3 + v * 0.35) + s * side)) : 0;
    return `${kind} at ${v}, ${side} m off centre, ${model}: ${L.fall ? `down (${f(L.fall.a * 57.3, 0)}°, foot carried ${f(flew, 1)} m, ${still ? `still at ${f(still, 1)} s` : 'moving'})` : 'stands'}, deepest in the car ${f(most)} m at ${f(deepT, 1)} s, ${n} frames over 5 cm, at the end ${f(last)}; in the ground ${f(sunk)}; car ends at ${f(c.speed, 1)} m/s${top ? '' : ''}`;
  };
  P.prop = async (kind, v, side = 0, model = 'sedan') => { C.empty(); G.props.mend(); G.bodies.clear(); const [x, z] = C.at(80, side), p = G.props.put(kind, x, z, 0.4, 0, true); G.advance(20); const c = C.car(model, 80 - 3 - v * 0.35, 0, 0, v); C.drive(c, v); let most = 0, n = 0, last = 0, at = 0; await C.run(4, (t) => { if (!p.gone && t < 1.5) { c.vx = Math.sin(c.heading) * v; c.vz = Math.cos(c.heading) * v; } else if (t > 2) c.brake = 1; last = 0; for (const b of G.bodies.list) last = Math.max(last, P.loose(b, c)); if (last > most) { most = last; at = t; } if (last > 0.05) n++; }); return `${kind} at ${v}, ${side} m off centre: ${p.gone ? 'gone' : 'stands'}, deepest ${f(most)} m at ${f(at, 1)} s, ${n} frames over 5 cm, at the end ${f(last)}`; };
  P.now = () => now; P.guard = async (list) => { const out = []; for (const [fn, ...a] of list) { try { out.push(await P[fn](...a)); } catch (e) { out.push(`${fn} ${a}: ${e.stack.split('\n').slice(0, 4).join(' | ')}`); } } if (C.T.errors.length) out.push('errors: ' + [...new Set(C.T.errors)].slice(0, 4).join(' ; ')); return out.join('\n'); };
  P.all = () => P.guard([['post', 'lamps', 11], ['post', 'lamps', 18], ['post', 'lamps', 28], ['post', 'lamps', 18, 0.7], ['post', 'lamps', 12, 0, 'sedan', true], ['post', 'signs', 6], ['post', 'signs', 12], ['post', 'signs', 25, 0.5], ['prop', 'hydrant', 10], ['prop', 'hydrant', 20, 0.6], ['prop', 'bench', 12], ['prop', 'drum', 15], ['prop', 'crate', 15], ['prop', 'bin', 15]]);
  return (window.P = P);
}
/** Pictures of one blow, from the side: await pictures(P, 'post', 'lamps', 18). */
export async function pictures(P, times, from, fn, ...a) { let cx = 0, cy = 0, cz = 0; P.C.film(times, () => { const n = P.now(); if (n) { cx = n.c.x; cz = n.c.z; cy = (n.c.group?.position.y ?? 0) + 1.2; } return [cx, cy, cz]; }, from, 430, 290, 3); return P[fn](...a); }
/** Pictures of the water: a car at `v` takes a hydrant away; or, with `stop`, comes to stand on the stump. */
export async function fountain(P, times = [0.5, 0.9, 1.6, 3, 5, 9], from = [5.2, 1.3, 1.8], v = 12, stop = false) {
  const { C } = P, G = C.G; C.empty(); G.props.mend(); G.bodies.clear(); const [x, z] = C.at(80, 0), p = G.props.put('hydrant', x, z, 0.4, 0, true), y = p.y; G.advance(20); C.film(times, () => [x, y + 1.35, z], from, 430, 400, 2); const c = C.car('sedan', 80 - 3 - v * 0.35, 0.3, 0, v); C.drive(c, v);
  await C.run(times.at(-1) + 0.2, (t) => { if (!p.gone && t < 1.5) { c.vx = Math.sin(c.heading) * v; c.vz = Math.cos(c.heading) * v; } else if (stop) { const s = (x - c.x) * Math.sin(c.heading) + (z - c.z) * Math.cos(c.heading); if (s < 0.4) { c.vx = c.vz = 0; c.brake = 1; c.handbrake = true; } } }); return `${G.props.water.p.length} pieces of water, gone ${p.gone}`;
}
