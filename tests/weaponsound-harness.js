// Measuring the weapons' sounds (src/weaponsound.js) without listening: the game's own mixer is run in an OfflineAudioContext and what comes out is weighed. In the console of the game
// (the title screen will do):
//   const H = await import('/tests/weaponsound-harness.js'); await H.table()
// against(): each gun's shot next to the synthesized one it replaced (LUFS), for LEVEL   ears(): what the panner adds straight ahead (dB)   peaks(): the loudest moment of a shot, a burst
// and a reload in each place (1 is full scale at the speakers with the master at 1)   burst(): when the rounds of a burst were started, at any frame rate   table(): all of it
import { Sound } from '../src/audio.js';
import { WeaponSounds, CODE, LEVEL } from '../src/weaponsound.js';
import { ground } from '../src/ground.js';
import { lufs } from './impactsound-harness.js';
const SR = 48000, IDS = ['pistol', 'revolver', 'smg', 'shotgun', 'rifle', 'sniper'], RATE = { pistol: 0.28, revolver: 0.55, smg: 0.085, shotgun: 0.85, rifle: 0.11, sniper: 1.1 }, RELOAD = { pistol: 1.1, revolver: 2.3, smg: 2.1, shotgun: 2.4, rifle: 1.9, sniper: 2.6 };
export const spec = (id) => ({ id, rate: RATE[id], auto: id === 'smg' || id === 'rifle' });
let files = null;
async function load() {
  if (files) return files; const S = { ctx: new OfflineAudioContext(2, SR, SR) }, W = new WeaponSounds(S); await W.ready; for (const id of Object.keys(CODE)) W.want(id);
  for (let i = 0; i < 1200 && (W.busy || W.queue.length); i++) await new Promise((r) => setTimeout(r, 50)); return (files = { index: W.index, buffers: W.buffers });
}
/** Run `fn(sound, weapons, step)` against a mixer that renders to memory; step(t, dt) goes on being called every `dt` s of the game. The ear is at (0, 1.6, 0) and looks along -z. */
export async function render(fn, { sec = 3, place = null, dt = 1 / 60, combat = {} } = {}) {
  await load(); const C = new OfflineAudioContext(2, SR * sec, SR), S = Object.create(Sound.prototype); S.ctx = C; S.out = C.createGain(); S.out.connect(C.destination); S.bus = {};
  for (const k of ['vehicle', 'weapon', 'ambient', 'ui', 'radio']) { S.bus[k] = C.createGain(); S.bus[k].connect(S.out); }
  S.noise = C.createBuffer(1, SR * 2, SR); const d = S.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; S.buildRoom(C); S.impacts = { eye: { x: 0, y: 1.6, z: 0, r: [1, 0, 0], u: [0, 1, 0], b: [0, 0, 1] } };
  const W = new WeaponSounds(S); W.index = files.index; W.buffers = files.buffers; W.queue.length = 0; if (fn.length > 1) S.weapons = W; W.made = []; W.log = (o) => W.made.push(o); if (place) W.place = () => place;
  const none = { weapon: { id: 'fists' }, owned: new Set(), melee: {}, reloadT: 0, shotT: 9, ...combat }, G = { grid: null, combat: none, player: { x: 0, z: 0, heading: 0 }, city: null }; W.G = G; let now = 0; const step = fn(S, W, G);
  for (let t = dt; t < sec - 0.01; t += dt) { const at = t; C.suspend(Math.ceil(at * SR / 128) * 128 / SR).then(() => { step?.(at, dt); W.update(dt, G); C.resume(); }); }
  const out = await C.startRendering(); out.made = W.made; return out;
}
const peak = (b) => { let p = 0; for (let c = 0; c < 2; c++) for (const x of b.getChannelData(c)) p = Math.max(p, Math.abs(x)); return p; }, mean = async (n, f) => { let s = 0; for (let i = 0; i < n; i++) s += await f(); return s / n; }, STREET = { kind: 'street', k: null };
export async function against() {
  const rows = []; for (const id of IDS) {
    const a = await mean(3, async () => lufs(await render((S) => { S.gunshot(id, 1); }, { sec: 2, dt: 1 }), 0.2)), b = await mean(4, async () => lufs(await render((S, W) => { W.fired(spec(id), { left: 5 }); }, { sec: 2, place: STREET }), 0.2)); rows.push([id, +a.toFixed(1), +b.toFixed(1), +(b - a).toFixed(1)]);
  } return rows;
}
export async function ears() {
  const rows = []; for (const code of ['BER-016', 'AK47-015', 'AK47-016', 'K98-025', 'K98-021']) {
    const o = { take: 1, pitch: 0, vary: 0, add: -10 }, a = lufs(await render((S, W) => { W.play(code, o); }, { sec: 1.5, dt: 1 }), 0.2), b = lufs(await render((S, W) => { W.play(code, { ...o, x: 0, y: 1.6, z: -3.9 }); }, { sec: 1.5, dt: 1 }), 0.2); rows.push([code, +(b - a).toFixed(1)]);
  } return rows;
}
export async function peaks() {
  const rows = []; for (const id of IDS) for (const place of [STREET, { kind: 'in', k: 'room' }, { kind: 'open', k: 'hills' }, { kind: 'car' }]) {
    const w = spec(id); let n = w.auto ? 12 : 1, cool = 0; const b = await render((S, W) => (t, dt) => { cool -= dt; if (n > 0 && cool <= 0) { const late = Math.min(dt, -cool); cool = w.rate + Math.max(cool, -dt); n--; W.fired(w, { left: n, reloads: false, late, car: place.kind === 'car' }); } }, { sec: 3, place }); rows.push([id, place.k || place.kind, +peak(b).toFixed(2)]);
  } return rows;
}
/** The times between the rounds of a long burst (ms) with the game at `fps`, its frames unsteady by `rough`. */
export async function burst(id = 'smg', fps = 60, rough = 0.3) {
  const w = spec(id); let cool = 0, n = 15; const b = await render((S, W) => (t, dt) => { cool -= dt; if (n > 0 && cool <= 0) { const late = Math.min(dt, Math.max(0, -cool)); cool = w.rate + Math.max(cool, -dt); n--; W.fired(w, { left: n, late }); } }, { sec: 3, place: STREET, dt: 1 / fps });
  const t = b.made.filter((q) => q.group === 'shot').map((q) => q.t), gaps = t.slice(1).map((x, i) => +((x - t[i]) * 1000).toFixed(1)); return { rounds: t.length, gaps, echoes: b.made.filter((q) => q.group === 'echo').map((q) => +(q.t - t[0]).toFixed(3)) };
}
/** What is heard in a reload and when (s): [code, take, s]. */
export async function reload(id, empty, need = 10) { const b = await render((S, W, G) => { G.combat.reloadT = 9; W.reload(id, RELOAD[id], { empty, need }); }, { sec: 3, place: STREET }); return b.made.map((q) => `${q.code}/${q.take}@${q.t.toFixed(2)}`); }
/** Somebody else's shot by how far off he is: [m, which, LUFS]. */
export async function far(id = 'pistol') { const rows = []; for (const d of [3, 10, 25, 45, 90, 180, 300, 450]) { const b = await render((S, W) => { W.theirs(id, 0, 1.6, -d); }, { sec: 4 }); rows.push([d, b.made[0]?.code, +b.made[0]?.t.toFixed(2), +lufs(b, 0.2).toFixed(1)]); } return rows; }
export async function table() { return { LEVEL, against: await against(), ears: await ears(), burst: await burst(), far: await far() }; }
/** How loud everything he does is (LUFS, the loudest 0.2 s, at the ear) and, of the shots, how much of it lies under 200 Hz (dB against the whole). */
export async function levels() {
  const r = { shot: {}, low: {}, hand: {} }, P = (speed, crouch = 0) => ({ speed, crouch });
  for (const id of IDS) {
    const b = await render((S, W) => { W.fired(spec(id), { left: 5 }); }, { sec: 2, place: STREET }), C = new OfflineAudioContext(2, b.length, SR), s = C.createBufferSource(); s.buffer = b; let n = s; for (const q of [0.54, 1.31]) { const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200; f.Q.value = 20 * Math.log10(q); n = n.connect(f); } n.connect(C.destination); s.start();
    const e = (x) => { let m = 0; for (let c = 0; c < 2; c++) for (const v of x.getChannelData(c)) m += v * v; return m; }; r.shot[id] = +lufs(b, 0.2).toFixed(1); r.low[id] = +(10 * Math.log10(e(await C.startRendering()) / e(b))).toFixed(1);
    const h = {}, one = async (fn) => +lufs(await render(fn, { sec: 3, place: STREET, combat: { weapon: { id } } }), 0.2).toFixed(1);
    h.walk = await one((S, W) => { W.step(P(1.6)); }); h.run = await one((S, W) => { W.step(P(5)); }); h.crouch = await one((S, W) => { W.step(P(1, 1)); }); h.swap = await one((S, W) => { W.swap(id, id === 'pistol' ? 'rifle' : 'pistol'); }); h.reload = await one((S, W, G) => { G.combat.reloadT = 9; W.reload(id, RELOAD[id], { empty: true, need: 9 }); }); r.hand[id] = h;
  }
  return r;
}
/** Any shot, one of its takes (average several, no two are alike): LUFS, its share under 200 Hz (dB) and where the middle of its spectrum lies (Hz). */
export async function tone(fn, sec = 2) {
  const b = await render(fn, { sec, place: STREET }), x = b.getChannelData(0), n = 16384; let p = 0; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > Math.abs(x[p])) p = i; const at = Math.max(0, p - 400); let all = 0, low = 0, sum = 0;
  for (let k = 4; k < 5400; k += 5) { let re = 0, im = 0; const w = (2 * Math.PI * k) / n; for (let i = 0; i < 8192 && at + i < x.length; i++) { const v = x[at + i] * (i < 200 ? i / 200 : 1 - i / 8192); re += v * Math.cos(w * i); im += v * Math.sin(w * i); } const e = re * re + im * im, f = (k * SR) / n; all += e; sum += e * f; if (f < 200) low += e; }
  return { lufs: +lufs(b, 0.2).toFixed(1), low: +(10 * Math.log10(low / all)).toFixed(1), mid: Math.round(sum / all) };
}
/** Where a sound lies: the share of each band (dB against the whole) in the 0.12 s from its start, how sharp it starts (peak over the mean of its first 60 ms, dB) and its loudness (LUFS). `fn(W, j)` plays it; the mean of n. */
export const BANDS = [0, 200, 400, 800, 1600, 3200, 6400, 16000];
export async function bands(fn, n = 6, sec = 0.8) {
  const sum = new Float64Array(BANDS.length - 1); let loud = 0, crest = 0; const keep = Math.random;
  for (let j = 0; j < n; j++) {
    let s = j * 7919 + 1; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; const b = await render((S, W) => { fn(W, j); }, { sec, place: STREET }); Math.random = keep; loud += lufs(b, 0.2) / n;
    const x = b.getChannelData(0); let at = 0; while (at < x.length && Math.abs(x[at]) < 0.02) at++; let p = 0, e = 0; for (let i = at; i < at + 2880; i++) { p = Math.max(p, Math.abs(x[i] || 0)); e += (x[i] || 0) ** 2; } crest += 20 * Math.log10(p / Math.sqrt(e / 2880)) / n;
    const N = 8192, re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < 5760; i++) re[i] = (x[at + i] || 0) * (i < 5000 ? 1 : (5760 - i) / 760);
    for (let i = 1, k = 0; i < N; i++) { let q = N >> 1; for (; k & q; q >>= 1) k ^= q; k ^= q; if (i < k) [re[i], re[k]] = [re[k], re[i]]; }
    for (let L = 2; L <= N; L <<= 1) for (let i = 0; i < N; i += L) for (let k = 0; k < L / 2; k++) { const a = (-2 * Math.PI * k) / L, c = Math.cos(a), d = Math.sin(a), u = i + k, v = u + L / 2, r = re[v] * c - im[v] * d, t = re[v] * d + im[v] * c; re[v] = re[u] - r; im[v] = im[u] - t; re[u] += r; im[u] += t; }
    const P = new Float64Array(sum.length); let all = 0; for (let k = 1; k < N / 2; k++) { const f = (k * SR) / N, w = BANDS.findIndex((q, i) => f >= q && f < BANDS[i + 1]); if (w < 0 || w >= P.length) continue; const q = re[k] ** 2 + im[k] ** 2; P[w] += q; all += q; } P.forEach((q, i) => { sum[i] += q / all / n; });
  }
  return { bands: [...sum].map((q) => +(10 * Math.log10(q)).toFixed(1)).join(' '), crest: +crest.toFixed(1), lufs: +loud.toFixed(1) };
}
/** How a sound comes and goes: its loudness (dB, full scale) in steps from its start; of the whole of it and, apart, of what is under 250 Hz. The mean of n. */
export async function shape(fn, n = 5, steps = [5, 15, 30, 50, 80, 120, 170, 250, 350], sec = 0.8) {
  const a = steps.map(() => 0), l = steps.map(() => 0);
  for (let j = 0; j < n; j++) {
    const b = await render((S, W) => { fn(W, j); }, { sec, place: STREET }), C = new OfflineAudioContext(1, b.length, SR), s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createBiquadFilter(); s.buffer = b; f.type = g.type = 'lowpass'; f.frequency.value = g.frequency.value = 250; f.Q.value = -5.3; g.Q.value = 2.3; s.connect(f).connect(g).connect(C.destination); s.start();
    const y = (await C.startRendering()).getChannelData(0), x = b.getChannelData(0); let at = 0; while (at < x.length && Math.abs(x[at]) < 0.02) at++; let from = 0;
    steps.forEach((ms, i) => { const p = at + Math.round(from * 48), q = at + ms * 48; let e = 0, h = 0; for (let k = p; k < q; k++) { e += x[k] ** 2; h += y[k] ** 2; } a[i] += e / (q - p) / n; l[i] += h / (q - p) / n; from = ms; });
  }
  const db = (v) => (10 * Math.log10(v + 1e-9)).toFixed(0); return `${a.map(db).join(' ')} | low ${l.map(db).join(' ')}`;
}
