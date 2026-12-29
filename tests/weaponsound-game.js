// What is heard of the weapons in the running game (src/weaponsound.js), without listening: the game is stepped by hand and every sound that is started is written down with the moment
// of the game it falls on. In the console, after PLAY:
//   const T = await import('/tests/weaponsound-game.js'); await T.ready(); T.weapon("pistol"); T.others()
import { Input } from '../src/input.js';
const G = window.G, W = G.sound.weapons, C = G.combat, held = new Set(), hits = new Set(), raw = Input.raw.bind(Input), hit = Input.hit.bind(Input), isHeld = Input.held.bind(Input);
Input.raw = (a) => held.has(a) || raw(a); Input.held = (a) => held.has(a) || isHeld(a); Input.hit = (a) => hits.has(a) || hit(a);
window.requestAnimationFrame = () => 1;   // (the game stands still but for step())
let clock = 0, out = []; W.log = (o) => out.push([+(clock + o.t - G.sound.ctx.currentTime).toFixed(2), o.code, o.take, o.k || '', Math.round(o.rough)]);
export const step = (s, dt = 1 / 60) => { for (let t = 0; t < s - 1e-6; t += dt) { G.advance(1, dt); clock += dt; hits.clear(); } };
export async function ready() { C.giveAll(999); G.advance(2); for (let i = 0; i < 80 && ![...W.asked].every((c) => W.has(c)); i++) await new Promise((r) => setTimeout(r, 500)); return W.buffers.size; }
/** Everything started while fn runs, from 0 s on, one line for each: "0.00 BER-016/3 -18". `free`: without the limits on how many at once (the game runs faster than the sound here). */
export function heard(fn, free = true) { const room = W.room; if (free) W.room = () => true; clock = 0; out = []; W.voices.length = 0; try { fn(); } finally { W.room = room; } return out.sort((a, b) => a[0] - b[0]).map(([t, c, i, k, l]) => `${t.toFixed(2)} ${c}/${i}${k ? ` (${k})` : ''} ${l}`); }
export const at = (x, z, h = 0) => { const p = G.player; p.x = x; p.z = z; p.heading = h; G.rig.yaw = h; p.sync(); W.spot.t = -9; step(0.3); return { ...W.place() }; };
const calm = () => { C.health = 100; G.wanted.clear?.(); };
/** One weapon: drawn, aimed, fired once or for `burst` s, reloaded. */
export function weapon(id, { clip = null, spare = 99, burst = 0, after = 1.4, aim = true } = {}) {
  const i = C.weaponIndex(id); calm(); if (C.index !== i) { C.select(i); step(1); } if (clip !== null) C.ammo[i].clip = clip; C.ammo[i].spare = spare; C.reloadT = 0; if (aim) held.add('aim'); step(0.8);
  const r = heard(() => { hits.add('fire'); held.add('fire'); step(burst || 1 / 60); held.delete('fire'); step(after); held.delete('aim'); step(1.6); }); held.clear(); return r;
}
export function reload(id, clip, spare = 99) { const i = C.weaponIndex(id); calm(); if (C.index !== i) C.select(i); step(1); C.reloadT = 0; C.ammo[i].clip = clip; C.ammo[i].spare = spare; return heard(() => { C.reload(); step(C.reloadLen + 0.7); }); }
const V = (x, y, z) => C.muzzle(null).clone().set(x, y, z);
/** Everything else: the dry gun, a reload cut short, the machete, other people's guns. */
export function others() {
  const r = {}, p = G.player, y = p.y || 0, i = C.weaponIndex('rifle'), m = C.weaponIndex('machete'); calm(); C.select(i); step(1);
  r.dry = heard(() => { C.ammo[i].clip = 0; C.ammo[i].spare = 0; hits.add('fire'); held.add('fire'); step(0.5); held.clear(); }); C.ammo[i].clip = 5; C.ammo[i].spare = 99; r.cutShort = heard(() => { C.reload(); step(0.9); C.select(C.weaponIndex('pistol')); step(2); });
  r.machete = heard(() => { C.select(m); step(1.2); }); r.combo = heard(() => { for (let k = 0; k < 4; k++) { hits.add('fire'); step(0.5); } step(1); }); r.heavy = heard(() => { hits.add('aim'); step(1.4); }); r.fists = heard(() => { C.select(0); step(1.2); });
  r.near = heard(() => { W.theirs('pistol', p.x + 8, y + 1.4, p.z); step(0.3); }); r.soldier = heard(() => { W.theirs('rifle', p.x + 60, y + 1.4, p.z); step(0.5); }); r.heli = heard(() => { W.theirs('smg', p.x + 40, y + 40, p.z); step(0.5); });
  r.missed = heard(() => { for (let k = 0; k < 5; k++) { W.missed('rifle', V(p.x + 30, y + 1.4, p.z), V(p.x - 1, y + 1.6, p.z + 0.6)); step(0.4); } }); r.dropped = heard(() => { W.dropped(p.x + 3, y, p.z); step(0.3); }); return r;
}
export { G, W, C, held, hits, Input, V };
