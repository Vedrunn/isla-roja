// Measuring the impact sounds (src/impactsound.js) without listening: the game's own mixer code is run in an OfflineAudioContext and what comes out is weighed. In the
// console of the running game (the title screen will do):
//   const H = await import('/tests/impactsound-harness.js'); await H.table()
// trims(): what the panner's ears do to the loudness of each piece, for tools/impactsounds/ears.json (convert.py; first empty that file and convert)   table(): each impact by force and distance, next to the sound it replaced
import { Sound } from '../src/audio.js';
import { ImpactSounds, SCALE, QUIET, loudness } from '../src/impactsound.js';
const SR = 48000;
/** ITU-R BS.1770 loudness of the loudest `win` seconds (LUFS). */
export function lufs(b, win) {
  const n = b.length, q = [[1.53512485958697, -2.69169619, 1.19839281, -1.69065929, 0.73248077], [1, -2, 1, -1.99004745, 0.99007225]], e = new Float64Array(n + 1);
  for (let c = 0; c < b.numberOfChannels; c++) {
    let x = b.getChannelData(c);
    for (const [b0, b1, b2, a1, a2] of q) { const y = new Float64Array(n); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < n; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } x = y; }
    for (let i = 0; i < n; i++) e[i + 1] += x[i] * x[i];
  }
  for (let i = 1; i <= n; i++) e[i] += e[i - 1];
  const w = Math.round(win * SR); let m = 0; for (let i = 0; i + w <= n; i += 240) m = Math.max(m, e[i + w] - e[i]); return -0.691 + 10 * Math.log10(m / w + 1e-12);
}
let files = null;
/** Run `fn(sound, impacts)` against a mixer that renders to memory. The camera is at (0, 1.6, 0) and looks along -z; there are no buildings. */
export async function render(fn, { sec = 4, eye = {}, grid = null } = {}) {
  const C = new OfflineAudioContext(2, SR * sec, SR), S = Object.create(Sound.prototype); S.ctx = C; S.out = C.createGain(); S.out.connect(C.destination); S.bus = {};
  for (const k of ['vehicle', 'weapon', 'ambient', 'ui', 'radio']) { S.bus[k] = C.createGain(); S.bus[k].connect(S.out); }
  S.noise = C.createBuffer(1, SR * 2, SR); const d = S.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; S.buildRoom(C);
  const I = new ImpactSounds(S); S.impacts = I; I.lost = true;   // (or audio.js would keep the old ones, which these are weighed against, to itself)
  if (files) { I.index = files.index; I.buffers = files.buffers; } else { for (let i = 0; i < 400 && !(I.index && I.buffers.size === Object.values(I.index).reduce((a, e) => a + Object.keys(e).length, 0)); i++) await new Promise((r) => setTimeout(r, 25)); files = { index: I.index, buffers: I.buffers }; }
  Object.assign(I.eye, eye); I.G = { grid }; I.floor = () => I.on || 'road'; I.made = []; I.log = (o) => I.made.push(o);
  fn(S, I); const out = await C.startRendering(); out.made = I.made; return out;
}
const mean = async (n, f) => { const v = []; for (let i = 0; i < n; i++) v.push(await f()); return v.reduce((a, b) => a + b, 0) / n; };
/** How loud each piece comes out, straight ahead at 5 m, against what was asked for (dB): { piece: dB }. */
export async function trims() {
  await render(() => {}, { sec: 0.1 }); const out = {}, random = Math.random;
  const kind = (n) => (/^(StreetLamp|LampPost|LampLantern)/.test(n) ? 'lampLand' : /^(StreetSign|SignP|Sign_|MetalPole)/.test(n) ? 'signLand' : /^Metal_/.test(n) ? 'scrape' : /^(Body(Fall|Impact|Settle)|Knockdown|Stumble|Wall|HitAndCollapse_land)/.test(n) ? 'fall' : 'blow');
  for (const name of files.buffers.keys()) {
    const k = kind(name), v = SCALE[k][1], b = await render((S, I) => { Math.random = () => 0.5; try { I.play(name, { x: 0, y: 1.6, z: -5, kind: k, v, send: 0, add: -12 }); } finally { Math.random = random; } });   // (0.5: no change of colour or pitch; 12 dB down: clear of the peak limit)
    out[name] = +(lufs(b, k === 'fall' || k === 'blow' ? 0.2 : 0.4) - (loudness(k, v) - 12 + 20 * Math.log10(QUIET))).toFixed(1);
  }
  return out;
}
/** One impact next to the synthesized sound it replaced, both at the height of the ear and `d` metres ahead at the reference force: [what, old LUFS, new LUFS, new / old as a gain]. */
export async function against() {
  const at = { x: 0, y: 1.6, z: -5 }, S0 = (y) => ({ ...at, y, top: 2.7, fall: { dx: 0, dz: 0 } }), rows = [];
  for (const [what, old, now, win] of [
    ['punch', (S) => S.punch(true), (S, I) => I.blow({ ...at, id: 'cross', power: 0.81 }), 0.2], ['kick', (S) => S.punch(true), (S, I) => I.blow({ ...at, id: 'kick', power: 0.81 }), 0.2],
    ['fall, road', (S) => S.thud(1), (S, I) => I.land({}, { ...at, v: 3.5 }), 0.2], ['fall, pavement', (S) => S.thud(1), (S, I) => { I.on = 'hard'; I.land({}, { ...at, v: 3.5 }); }, 0.2],
    ['knocked on his back', (S) => S.thud(1), (S, I) => { const r = Math.random; Math.random = () => 0.5; I.on = 'hard'; I.land({}, { ...at, v: 3.5, back: true }); Math.random = r; }, 0.2],
    ['sign hit', (S) => S.signCrash(1, false), (S, I) => I.play('Sign_HeavyHit_all', { ...at, kind: 'signHit', v: 5 }), 0.4], ['sign down', (S) => S.signCrash(1, true), (S, I) => I.sign(S0(0.9), 8, true, false), 0.4],
    ['sign lands', (S) => S.signCrash(1, true), (S, I) => { const q = S0(1.5); I.memo.set(q, 'Destruction'); I.last.sign = 'MetalPole_HitsPavement_all'; I.signLands(q, 9 / 2.7); }, 0.4],
    ['lamp hit', (S) => S.lampCrash(1, false), (S, I) => I.lamp(S0(0.8), 9, false), 0.4], ['lamp down', (S) => S.lampCrash(1, true), (S, I) => I.lamp(S0(0.8), 13, true), 0.4],
    ['lamp lands', (S) => S.lampCrash(1, true), (S, I) => { const q = S0(1.5); I.memo.set(q, 'Full'); I.lampLands(q, 11 / 4, 4); }, 0.4],
  ]) { const a = await mean(3, async () => lufs(await render(old), win)), b = await mean(5, async () => lufs(await render(now), win)); rows.push([what, +a.toFixed(1), +b.toFixed(1), +(10 ** ((b - a) / 20)).toFixed(2)]); }
  return rows;
}
/** By force and by distance: LUFS and the peak. */
export async function table() {
  const out = [], one = async (label, fn, o) => { const b = await render(fn, o); let p = 0; for (let c = 0; c < 2; c++) for (const x of b.getChannelData(c)) p = Math.max(p, Math.abs(x)); out.push(`${label}: ${lufs(b, 0.3).toFixed(1)} LUFS, peak ${p.toFixed(2)}, ${b.made.map((m) => m.name).join(' + ')}`); };
  const post = (d, top) => ({ x: 0, y: 0, z: -d, top, fall: { dx: 1, dz: 0 } });
  for (const v of [2, 4, 6, 9, 14, 20]) await one(`sign at ${v} m/s`, (S, I) => I.sign(post(6, 2.7), v, v > 4.5, false));
  for (const v of [2, 5, 9, 11, 16, 25]) await one(`lamp at ${v} m/s`, (S, I) => I.lamp(post(6), v, v > 9.5));
  for (const v of [0.8, 2, 3.5, 4.5, 6, 9]) await one(`fall at ${v} m/s`, (S, I) => I.land({}, { x: 0, y: 0, z: -5, v }));
  for (const p of [0.45, 0.85, 1.25]) await one(`punch of ${p}`, (S, I) => I.blow({ x: 0, y: 1.4, z: -5, id: 'cross', power: p }));
  for (const d of [1, 3, 5, 10, 20, 40, 80, 110]) await one(`lamp comes down ${d} m away`, (S, I) => I.lamp(post(d), 13, true));
  return out;
}
/** Which side it is on: [left, right] in dB, for one straight ahead, to the right, behind, to the left. */
export async function sides() {
  const out = {}; for (const [k, x, z] of [['ahead', 0, -8], ['right', 8, 0], ['behind', 0, 8], ['left', -8, 0]]) { const b = await render((S, I) => I.play('Sign_HeavyHit_all', { x, y: 1.6, z, kind: 'signHit', v: 5 }), { sec: 2 }), r = (c) => { let s = 0; for (const v of b.getChannelData(c)) s += v * v; return +(10 * Math.log10(s / b.length)).toFixed(1); }; out[k] = [r(0), r(1)]; }
  return out;
}
