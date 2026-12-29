// The sounds of the bank, each in several takes that differ, played where the thing is. What is heard are CC0 recordings, cut and
// layered by tools/banksounds/make.py (assets/audio/bank; CREDITS.md there says what each is made of). Each also has a made-up
// version, worked out sample by sample here, which stands in until its file has loaded or if it cannot be: `banked`, a chime that
// tells him the money is in the account, is only that. `renderSound` is pure (node can write them to files); BankSounds plays them.
//   where     head-related 3D (a PannerNode per sound) as seen from the camera, quieter and duller with distance
//   rooms     the banking hall rings softly for about a second, the steel vault shorter and tighter; a sound heard through the walls from the
//             street, or out of the shut vault, comes small and dull
//   takes     never the same one twice running, and each a little different in pitch and loudness
//   motion    what slides or turns is a loop whose loudness and pitch follow how fast the thing is moving: no motion, no sound
import { soundFiles } from './soundfiles.js';

// ---------------------------------------------------------------- the workshop
const TAU = Math.PI * 2;
function rng(seed) { let s = (seed * 48271) % 2147483647 || 1; return () => (s = (s * 48271) % 2147483647) / 2147483647; }
const between = (r, a, b) => a + r() * (b - a);

/** A two-pole filter (RBJ) run over `x` in place. */
function filter(x, sr, type, f, q = 0.707) {
  const w = TAU * Math.min(f, sr * 0.45) / sr, a = Math.sin(w) / (2 * q), c = Math.cos(w);
  let b0, b1, b2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; } else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; } else { b0 = a; b1 = 0; b2 = -a; }
  const a0 = 1 + a, a1 = -2 * c, a2 = 1 - a;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}
/** A burst of filtered noise laid into `out` at `at` s: rises in `up`, dies away with time constant `tau`. */
function burst(out, sr, r, { at = 0, dur = 0.1, type = 'bp', f = 1000, q = 1, gain = 1, up = 0.002, tau = dur / 4 }) {
  const n = Math.floor(dur * sr), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = r() * 2 - 1;
  filter(x, sr, type, f, q);
  const i0 = Math.floor(at * sr);
  for (let i = 0; i < n && i0 + i < out.length; i++) {
    const t = i / sr, env = Math.min(1, t / up) * Math.exp(-Math.max(0, t - up) / tau) * Math.min(1, (n - i) / (0.004 * sr));
    out[i0 + i] += x[i] * env * gain;
  }
}
/** Struck things ring: [Hz, decay s, loudness] each, a little out from take to take. */
function ring(out, sr, r, at, modes, gain = 1, detune = 0.035) {
  const i0 = Math.floor(at * sr);
  for (const [f0, d, a] of modes) {
    const f = f0 * (1 + (r() * 2 - 1) * detune), ph = r() * TAU, n = Math.min(out.length - i0, Math.floor(d * 6 * sr)), k = a * gain * (0.8 + 0.4 * r());
    for (let i = 0; i < n; i++) out[i0 + i] += Math.sin(TAU * f * (i / sr) + ph * 0.1) * Math.exp(-i / sr / d) * k * Math.min(1, i / (0.0007 * sr));
  }
}
/** Paper: a crowd of tiny crisp grains. */
function rustle(out, sr, r, { at = 0, dur = 0.2, grains = 60, f = 4200, gain = 0.5 }) {
  const paper = new Float32Array(Math.ceil((dur + 0.03) * sr));
  for (let g = 0; g < grains; g++) {
    const u = r(), env = Math.sin(Math.PI * Math.min(0.98, u * 0.9 + 0.05));
    burst(paper, sr, r, { at: u * dur, dur: between(r, 0.004, 0.016), f: f * between(r, 0.6, 1.7), q: between(r, 0.8, 2.5), gain: gain * env * between(r, 0.3, 1) });
  }
  filter(paper, sr, 'hp', f * 0.25); filter(paper, sr, 'lp', Math.min(9500, f * 2));
  for (let i = 0, i0 = Math.floor(at * sr); i < paper.length && i0 + i < out.length; i++) out[i0 + i] += paper[i];
}
/** The ends of a loop meet: its tail is faded over its head. */
function seamless(x, sr, fade = 0.12) {
  const n = Math.floor(fade * sr), len = x.length - n, out = new Float32Array(len);
  out.set(x.subarray(0, len));
  for (let i = 0; i < n; i++) { const u = i / n; out[i] = x[i] * Math.sqrt(u) + x[len + i] * Math.sqrt(1 - u); }
  return out;
}
function level(x, peak) {
  let m = 0; for (const v of x) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / m;
  return x;
}

// ---------------------------------------------------------------- the sounds: [seconds, peak, make(out, sr, r), loop?]
const CLUNK = [[92, 0.09, 1], [187, 0.07, 0.8], [412, 0.06, 0.45], [980, 0.035, 0.3], [2350, 0.015, 0.16]];
export const SOUNDS = {
  // ---- the vault
  ratchet: [0.16, 0.5, (o, sr, r) => { burst(o, sr, r, { dur: 0.012, type: 'hp', f: 2500, gain: 0.9 }); ring(o, sr, r, 0.001, [[430, 0.02, 0.5], [1720, 0.014, 0.7], [3150, 0.008, 0.4]]); ring(o, sr, r, between(r, 0.028, 0.045), [[1400, 0.008, 0.25], [2600, 0.006, 0.2]]); }],
  gears: [1.62, 0.34, (o, sr, r) => {
    burst(o, sr, r, { dur: 1.62, f: 340, q: 1.1, gain: 1, up: 0.001, tau: 99 }); burst(o, sr, r, { dur: 1.62, type: 'lp', f: 130, gain: 2.4, up: 0.001, tau: 99 });
    for (let i = 0; i < o.length; i++) o[i] *= 0.55 + 0.45 * Math.pow(Math.abs(Math.sin((Math.PI * 13 * i) / sr)), 3);
    for (let t = 0.02; t < 1.6; t += between(r, 0.06, 0.1)) ring(o, sr, r, t, [[620, 0.012, 0.3], [1580, 0.008, 0.2]]);
    filter(o, sr, 'lp', 3600); filter(o, sr, 'lp', 3600);
  }, true],
  bolts: [1.5, 0.9, (o, sr, r) => {
    let t = 0.02;
    for (let i = 0; i < 4; i++) { burst(o, sr, r, { at: t, dur: 0.09, type: 'lp', f: 900, gain: 0.8 }); ring(o, sr, r, t, CLUNK, 0.7 + i * 0.08); burst(o, sr, r, { at: t - 0.015, dur: 0.02, f: 1900, gain: 0.3 }); t += between(r, 0.14, 0.19); }
    ring(o, sr, r, t + 0.06, [[48, 0.3, 1.2], [96, 0.22, 0.7], [263, 0.16, 0.3], [705, 0.12, 0.18]], 1.1);
  }],
  groan: [2.6, 0.42, (o, sr, r) => {
    burst(o, sr, r, { dur: 2.6, type: 'lp', f: 110, gain: 3.2, up: 0.001, tau: 99 });
    // the hinges: a slow stick and slip, its pitch wandering
    let ph = 0, f = 150;
    for (let i = 0; i < o.length; i++) {
      if (i % 64 === 0) f = Math.max(105, Math.min(240, f + (r() - 0.5) * 9));
      ph += f / sr; const saw = (ph % 1) * 2 - 1, am = 0.5 + 0.5 * Math.sin((TAU * 3.1 * i) / sr + Math.sin((TAU * 0.8 * i) / sr) * 2);
      o[i] += saw * 0.09 * am;
    }
    filter(o, sr, 'lp', 1100);
  }, true],
  boom: [1.8, 0.85, (o, sr, r) => { burst(o, sr, r, { dur: 0.25, type: 'lp', f: 420, gain: 1.4 }); ring(o, sr, r, 0, [[41, 0.42, 1], [67, 0.3, 0.8], [151, 0.2, 0.4], [388, 0.16, 0.2], [921, 0.09, 0.1]]); ring(o, sr, r, between(r, 0.11, 0.16), CLUNK, 0.25); }],
  dial_tick: [0.06, 0.22, (o, sr, r) => { burst(o, sr, r, { dur: 0.004, type: 'hp', f: 3200, gain: 0.7 }); ring(o, sr, r, 0, [[between(r, 2900, 3300), 0.006, 0.6], [5200, 0.003, 0.3], [1150, 0.008, 0.2]]); }],
  tumbler: [0.35, 0.45, (o, sr, r) => { burst(o, sr, r, { dur: 0.01, f: 2100, gain: 0.8 }); ring(o, sr, r, 0, [[610, 0.022, 0.8], [1480, 0.016, 0.5], [2900, 0.008, 0.3]]); const t = between(r, 0.05, 0.08); ring(o, sr, r, t, [[240, 0.04, 0.9], [770, 0.02, 0.35]]); burst(o, sr, r, { at: t, dur: 0.03, type: 'lp', f: 600, gain: 0.5 }); }],
  seal: [1.1, 0.6, (o, sr, r) => { burst(o, sr, r, { dur: 0.5, type: 'lp', f: 130, gain: 2.6, tau: 0.09 }); ring(o, sr, r, 0, [[38, 0.2, 1], [74, 0.12, 0.6], [196, 0.06, 0.25]]); burst(o, sr, r, { at: 0.08, dur: 0.95, f: 1500, q: 0.5, gain: 0.28, up: 0.25, tau: 0.26 }); ring(o, sr, r, between(r, 0.3, 0.45), [[880, 0.05, 0.14], [1330, 0.03, 0.09]]); }],
  // ---- drawers
  handle: [0.22, 0.3, (o, sr, r) => { ring(o, sr, r, 0, [[2450, 0.022, 0.6], [3920, 0.012, 0.3], [880, 0.02, 0.3]]); ring(o, sr, r, between(r, 0.05, 0.09), [[2100, 0.016, 0.35], [3400, 0.01, 0.2]]); burst(o, sr, r, { dur: 0.02, f: 3000, gain: 0.25 }); }],
  slide: [1.42, 0.4, (o, sr, r) => {
    burst(o, sr, r, { dur: 1.42, f: 1900, q: 0.9, gain: 0.5, up: 0.001, tau: 99 }); burst(o, sr, r, { dur: 1.42, type: 'lp', f: 260, gain: 1.6, up: 0.001, tau: 99 });
    for (let t = 0.01; t < 1.4; t += between(r, 0.022, 0.05)) ring(o, sr, r, t, [[between(r, 1500, 3600), 0.004, 0.25], [240, 0.008, 0.2]]);
    filter(o, sr, 'lp', 5200); filter(o, sr, 'lp', 6500);
  }, true],
  slide_wood: [1.42, 0.3, (o, sr, r) => {
    burst(o, sr, r, { dur: 1.42, f: 640, q: 0.8, gain: 0.8, up: 0.001, tau: 99 }); burst(o, sr, r, { dur: 1.42, type: 'lp', f: 210, gain: 1.8, up: 0.001, tau: 99 });
    for (let i = 0; i < o.length; i++) o[i] *= 0.75 + 0.25 * Math.sin((TAU * 27 * i) / sr + Math.sin((TAU * 3 * i) / sr) * 4);
    filter(o, sr, 'lp', 2400); filter(o, sr, 'lp', 3200);
  }, true],
  stop_open: [0.4, 0.5, (o, sr, r) => { burst(o, sr, r, { dur: 0.03, type: 'lp', f: 1500, gain: 0.7 }); ring(o, sr, r, 0, [[178, 0.04, 1], [510, 0.035, 0.6], [1320, 0.02, 0.35], [2840, 0.01, 0.2]]); }],
  shut: [0.6, 0.65, (o, sr, r) => {
    burst(o, sr, r, { dur: 0.05, type: 'lp', f: 1100, gain: 1 }); ring(o, sr, r, 0, [[121, 0.075, 1], [263, 0.055, 0.7], [690, 0.04, 0.4], [1710, 0.02, 0.22]]);
    const t = between(r, 0.055, 0.08); burst(o, sr, r, { at: t, dur: 0.012, type: 'hp', f: 2200, gain: 0.45 }); ring(o, sr, r, t, [[2250, 0.014, 0.35], [3600, 0.01, 0.2]]);
  }],
  stop_wood: [0.3, 0.35, (o, sr, r) => { burst(o, sr, r, { dur: 0.025, type: 'lp', f: 900, gain: 0.6 }); ring(o, sr, r, 0, [[196, 0.028, 1], [447, 0.02, 0.6], [913, 0.012, 0.25]]); }],
  shut_wood: [0.45, 0.5, (o, sr, r) => { burst(o, sr, r, { dur: 0.04, type: 'lp', f: 800, gain: 0.9 }); ring(o, sr, r, 0, [[132, 0.055, 1], [305, 0.038, 0.7], [655, 0.022, 0.35]]); ring(o, sr, r, between(r, 0.04, 0.06), [[1900, 0.008, 0.15]]); }],
  // ---- money and cloth
  bundle_pick: [0.34, 0.33, (o, sr, r) => { rustle(o, sr, r, { dur: 0.24, grains: 55, f: 4600 }); burst(o, sr, r, { at: 0.01, dur: 0.03, f: 1800, gain: 0.3 }); }],
  bundle_drop: [0.42, 0.45, (o, sr, r) => { burst(o, sr, r, { dur: 0.09, type: 'lp', f: 520, gain: 1.6, tau: 0.022 }); ring(o, sr, r, 0, [[96, 0.03, 0.5]]); rustle(o, sr, r, { at: 0.012, dur: 0.14, grains: 30, f: 3400, gain: 0.35 }); burst(o, sr, r, { at: 0.02, dur: 0.14, f: 900, q: 0.7, gain: 0.25, up: 0.03 }); }],
  riffle: [0.95, 0.3, (o, sr, r) => { let t = 0.03, step = 0.06; while (t < 0.85) { burst(o, sr, r, { at: t, dur: 0.02, f: between(r, 3400, 5600), q: 1.6, gain: between(r, 0.6, 1) }); step = Math.max(0.024, step * 0.92); t += step * between(r, 0.8, 1.2); } rustle(o, sr, r, { dur: 0.9, grains: 40, f: 2600, gain: 0.2 }); }],
  zip: [0.55, 0.36, (o, sr, r) => {
    let t = 0.01; while (t < 0.46) { const u = t / 0.46, speed = Math.sin(Math.PI * (0.12 + 0.76 * u)); burst(o, sr, r, { at: t, dur: 0.006, f: 2400 + 2600 * speed + between(r, -300, 300), q: 3, gain: 0.5 + 0.5 * speed }); t += 0.0042 + 0.008 * (1 - speed); }
    burst(o, sr, r, { dur: 0.5, f: 3200, q: 0.8, gain: 0.12, up: 0.1, tau: 0.3 }); ring(o, sr, r, 0.47, [[1900, 0.008, 0.4], [3100, 0.006, 0.25]]);
  }],
  bag_lift: [0.6, 0.34, (o, sr, r) => { burst(o, sr, r, { dur: 0.4, f: 720, q: 0.6, gain: 0.6, up: 0.12, tau: 0.12 }); rustle(o, sr, r, { at: 0.04, dur: 0.36, grains: 36, f: 1900, gain: 0.45 }); ring(o, sr, r, between(r, 0.16, 0.26), [[2300, 0.012, 0.18], [3500, 0.008, 0.12]]); ring(o, sr, r, 0.2, [[88, 0.05, 0.5]]); }],
  bag_down: [0.65, 0.55, (o, sr, r) => { burst(o, sr, r, { dur: 0.12, type: 'lp', f: 300, gain: 2, tau: 0.035 }); ring(o, sr, r, 0, [[62, 0.06, 1], [117, 0.035, 0.6]]); burst(o, sr, r, { at: 0.006, dur: 0.07, f: 1100, q: 0.7, gain: 0.5 }); rustle(o, sr, r, { at: 0.06, dur: 0.3, grains: 24, f: 1700, gain: 0.3 }); ring(o, sr, r, between(r, 0.1, 0.18), [[2100, 0.01, 0.14], [3300, 0.007, 0.1]]); }],
  cloth: [0.38, 0.2, (o, sr, r) => { burst(o, sr, r, { dur: 0.34, f: 1100, q: 0.6, gain: 0.7, up: 0.1, tau: 0.09 }); rustle(o, sr, r, { dur: 0.3, grains: 18, f: 2000, gain: 0.3 }); }],
  twine: [0.75, 0.3, (o, sr, r) => { burst(o, sr, r, { dur: 0.45, f: 2300, q: 2.2, gain: 0.5, up: 0.15, tau: 0.14 }); for (let t = 0.05; t < 0.4; t += between(r, 0.03, 0.07)) ring(o, sr, r, t, [[between(r, 500, 900), 0.006, 0.25]]); rustle(o, sr, r, { at: 0.4, dur: 0.3, grains: 30, f: 1500, gain: 0.55 }); }],
  sack: [0.55, 0.32, (o, sr, r) => { rustle(o, sr, r, { dur: 0.45, grains: 70, f: 1400, gain: 0.55 }); burst(o, sr, r, { dur: 0.4, f: 480, q: 0.7, gain: 0.5, up: 0.08, tau: 0.12 }); }],
  slip: [0.4, 0.2, (o, sr, r) => { rustle(o, sr, r, { dur: 0.3, grains: 26, f: 5200, gain: 0.5 }); }],
  // ---- the hall
  step: [0.3, 0.3, (o, sr, r) => { burst(o, sr, r, { dur: 0.018, f: 2300, q: 0.9, gain: 0.9 }); ring(o, sr, r, 0, [[160, 0.02, 0.6], [1150, 0.008, 0.35], [2650, 0.005, 0.2]]); const t = between(r, 0.075, 0.1); burst(o, sr, r, { at: t, dur: 0.03, f: 900, q: 0.7, gain: 0.3 }); }],
  typing: [1.6, 0.22, (o, sr, r) => { let t = 0.02; const n = 8 + Math.floor(r() * 8); for (let i = 0; i < n && t < 1.45; i++) { burst(o, sr, r, { at: t, dur: 0.012, f: between(r, 2200, 3600), q: 1.5, gain: 0.8 }); ring(o, sr, r, t, [[between(r, 700, 900), 0.008, 0.3], [180, 0.012, 0.3]]); t += between(r, 0.07, 0.17); } }],
  stamp: [0.7, 0.3, (o, sr, r) => { burst(o, sr, r, { dur: 0.04, type: 'lp', f: 700, gain: 1.2 }); ring(o, sr, r, 0, [[148, 0.03, 1], [330, 0.02, 0.5]]); const t = between(r, 0.3, 0.42); burst(o, sr, r, { at: t, dur: 0.04, type: 'lp', f: 900, gain: 0.6 }); ring(o, sr, r, t, [[165, 0.025, 0.6]]); }],
  relay: [0.3, 0.4, (o, sr, r) => { burst(o, sr, r, { dur: 0.01, type: 'hp', f: 1800, gain: 1 }); ring(o, sr, r, 0, [[780, 0.018, 0.7], [2100, 0.012, 0.4]]); ring(o, sr, r, 0.07, [[640, 0.02, 0.4]]); }],
  banked: [1.4, 0.34, (o, sr, r) => { burst(o, sr, r, { dur: 0.1, type: 'lp', f: 600, gain: 1, tau: 0.03 }); rustle(o, sr, r, { at: 0.03, dur: 0.35, grains: 45, f: 4000, gain: 0.35 }); ring(o, sr, r, 0.42, [[1318, 0.3, 0.45], [2637, 0.18, 0.2], [3951, 0.09, 0.1]], 1, 0.004); ring(o, sr, r, 0.56, [[1760, 0.34, 0.4], [3520, 0.16, 0.14]], 1, 0.004); }],
};
export const TAKES = 4;
/** The ones with no recording. */
export const MADE_UP = ['banked'];

/** One take of a sound, as samples at `sr`. */
export function renderSound(name, take = 0, sr = 44100) {
  const def = SOUNDS[name]; if (!def) throw new Error(`no such sound: ${name}`);
  const [seconds, peak, make, loop] = def;
  let out = new Float32Array(Math.ceil(seconds * sr));
  let seed = 977 + take * 131; for (const c of name) seed = (seed * 31 + c.charCodeAt(0)) % 2147483000;
  make(out, sr, rng(seed || 1));
  if (loop) out = seamless(out, sr);
  else { const n = Math.floor(0.008 * sr); for (let i = 0; i < n; i++) out[out.length - 1 - i] *= i / n; }
  return level(out, peak);
}

// ---------------------------------------------------------------- the rooms
/** The echo of a room: noise dying away in `rt` seconds, darkening, after a few hard early returns. */
function room(C, rt, early, dull) {
  const sr = C.sampleRate, len = Math.floor(rt * sr), ir = C.createBuffer(2, len, sr), r = rng(rt * 1000);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch); let low = 0;
    for (let i = 0; i < len; i++) { const t = i / sr; low += (r() * 2 - 1 - low) * Math.max(0.12, dull - t * 0.5); d[i] = low * Math.exp((-6.9 * t) / rt) * Math.min(1, t / 0.012) * 0.5; }
    for (const [at, a] of early) { const i = Math.floor(at * sr * (1 + ch * 0.07)); for (let k = 0; k < 40 && i + k < len; k++) d[i + k] += (r() * 2 - 1) * a * (1 - k / 40); }
  }
  return ir;
}

// ---------------------------------------------------------------- playing them
const HEAR = 45, bankFile = (name, take) => new URL(`../assets/audio/bank/${name}_${take}.ogg`, import.meta.url).href;
/** The files of the bank's sounds (audio.js preloadSounds). */
export const bankFiles = () => Object.keys(SOUNDS).filter((n) => !MADE_UP.includes(n)).flatMap((n) => Array.from({ length: TAKES }, (_, t) => bankFile(n, t)));
export class BankSounds {
  /** `sound`: the game's (audio.js); `zone(x, y, z)`: 'hall' | 'vault' | 'out'; `vaultOpen()`. */
  constructor(sound, zone, vaultOpen) {
    this.sound = sound; this.zone = zone; this.vaultOpen = vaultOpen;
    this.buffers = new Map(); this.last = {}; this.loops = new Set(); this.voices = []; this.log = [];
    this.eye = { x: 0, y: 0, z: 0, r: [1, 0, 0], u: [0, 1, 0], b: [0, 0, 1] };
    this.recorded = new Map(); this.loading = null;
  }
  get C() { return this.sound.ctx; }
  /** Fetches the recordings, once, as soon as there is something to decode them with. Returns when all are in (or have failed). */
  load() {
    if (this.loading || !this.C) return this.loading;
    const one = async (name, take) => {
      try {
        this.recorded.set(name + take, await soundFiles.buffer(bankFile(name, take)));
      } catch { /* (the made-up one stands in) */ }
    };
    const all = Object.keys(SOUNDS).filter((n) => !MADE_UP.includes(n)).flatMap((n) => Array.from({ length: TAKES }, (_, t) => one(n, t)));
    return (this.loading = Promise.all(all));
  }
  buffer(name, take) {
    const key = name + take; let b = this.recorded.get(key) || this.buffers.get(key);
    if (!b) {
      const data = renderSound(name, take, this.C.sampleRate);
      b = this.C.createBuffer(1, data.length, this.C.sampleRate); b.copyToChannel(data, 0); this.buffers.set(key, b);
    }
    return b;
  }
  rooms() {
    if (this.wet) return this.wet;
    const C = this.C, out = this.sound.bus?.ambient || this.sound.dst;
    const make = (ir, gain) => { const v = C.createConvolver(); v.normalize = false; v.buffer = ir; const g = C.createGain(); g.gain.value = gain; v.connect(g).connect(out); return v; };
    return (this.wet = { hall: make(room(C, 1.0, [[0.021, 0.3], [0.037, 0.2], [0.058, 0.14]], 0.55), 0.025), vault: make(room(C, 0.45, [[0.006, 0.45], [0.011, 0.35], [0.017, 0.25], [0.026, 0.18]], 0.8), 0.035) });
  }
  /** The nodes between a source and the ears, for something at `at`. */
  chain(at) {
    const C = this.C, out = this.sound.bus?.ambient || this.sound.dst;
    const lp = C.createBiquadFilter(), gain = C.createGain(), pan = C.createPanner(), send = C.createGain();
    lp.type = 'lowpass'; pan.panningModel = 'HRTF'; pan.rolloffFactor = 0;
    lp.connect(gain); gain.connect(pan).connect(out);
    const zone = this.zone(at.x, at.y, at.z);
    if (zone !== 'out') { gain.connect(send); send.connect(this.rooms()[zone]); }
    const v = { at: { x: at.x, y: at.y, z: at.z }, zone, lp, gain, pan, send, level: 1 };
    this.place(v, 0);
    return v;
  }
  place(v, tau) {
    const E = this.eye, C = this.C, t = C.currentTime, dx = v.at.x - E.x, dy = v.at.y - E.y, dz = v.at.z - E.z, d = Math.hypot(dx, dy, dz);
    const ear = this.zone(E.x, E.y, E.z);
    let g = (2.2 / (2.2 + Math.max(0, d - 1.6))) * Math.max(0, Math.min(1, (HEAR - d) / 12)), lp = Math.min(20000, 2500 + 17500 * Math.exp(-Math.max(0, d - 2) / 14));
    if (ear !== v.zone) {
      if (ear === 'out' || v.zone === 'out') { g *= 0.28; lp = Math.min(lp, 650); }        // through the walls
      else if (!this.vaultOpen()) { g *= 0.3; lp = Math.min(lp, 500); }                    // through the shut vault door
      else { g *= 0.8; lp = Math.min(lp, 6000); }
    }
    const k = Math.min(1, d / 1.5) / (d || 1), along = (a) => (dx * a[0] + dy * a[1] + dz * a[2]) * k;
    const set = (p, x) => (tau ? p.setTargetAtTime(x, t, tau) : p.setValueAtTime(x, t));
    set(v.gain.gain, g * v.level); set(v.lp.frequency, lp);
    set(v.pan.positionX, along(E.r)); set(v.pan.positionY, along(E.u)); set(v.pan.positionZ, along(E.b) - (1 - Math.min(1, d / 1.5)) - 0.001);
    v.heard = g;
  }
  /** One take at `at` ({x, y, z}). `o`: gain, rate, delay (s). */
  play(name, at, o = {}) {
    let take = Math.floor(Math.random() * TAKES); if (take === this.last[name]) take = (take + 1) % TAKES; this.last[name] = take;
    this.log.push({ name, take, t: performance.now() }); if (this.log.length > 400) this.log.shift();
    const C = this.C; if (!C) return;
    const v = this.chain(at); v.level = (o.gain ?? 1) * (0.86 + Math.random() * 0.28); this.place(v, 0);
    const src = C.createBufferSource(); src.buffer = this.buffer(name, take); src.playbackRate.value = (o.rate ?? 1) * (0.95 + Math.random() * 0.1);
    src.connect(v.lp); const t = C.currentTime + 0.005 + (o.delay || 0); src.start(t);
    v.end = t + src.buffer.duration / src.playbackRate.value + 0.1;
    this.voices.push(v);
    src.onended = () => { setTimeout(() => { v.gain.disconnect(); v.send.disconnect(); v.pan.disconnect(); }, 2000); };
  }
  /** A sound that lasts while something moves: call .drive(speed 0..1, at) every frame, .stop() when done. */
  loop(name, at, o = {}) {
    const self = this, C = this.C;
    this.log.push({ name, take: 'loop', t: performance.now() });
    if (!C) return { drive() {}, stop() {} };
    const v = this.chain(at); v.level = 0; this.place(v, 0);
    const src = C.createBufferSource(); src.buffer = this.buffer(name, Math.floor(Math.random() * TAKES)); src.loop = true; src.connect(v.lp); src.start(0, Math.random() * src.buffer.duration);
    const h = {
      v,
      drive(speed, where) {
        const s = Math.max(0, Math.min(1.3, speed)), t = C.currentTime;
        if (where) Object.assign(v.at, { x: where.x, y: where.y, z: where.z });
        v.level = Math.min(1, s * 1.5) * (o.gain ?? 1); self.place(v, 0.03);
        src.playbackRate.setTargetAtTime((o.rate ?? 1) * (0.72 + 0.4 * s), t, 0.04);
        v.gain.gain.setTargetAtTime(0, t + 0.25, 0.05);   // (no more frames: it falls quiet by itself)
      },
      stop() { v.gain.gain.cancelScheduledValues(C.currentTime); v.gain.gain.setTargetAtTime(0, C.currentTime, 0.03); src.stop(C.currentTime + 0.25); self.loops.delete(h); setTimeout(() => { v.gain.disconnect(); v.send.disconnect(); }, 2500); },
    };
    this.loops.add(h);
    return h;
  }
  /** Once a frame, from the camera. */
  update(camera) {
    const e = camera.matrixWorld.elements, E = this.eye;
    E.x = e[12]; E.y = e[13]; E.z = e[14]; for (let i = 0; i < 3; i++) { E.r[i] = e[i]; E.u[i] = e[4 + i]; E.b[i] = e[8 + i]; }
    const now = this.C?.currentTime; if (now === undefined) return;
    this.load();
    this.voices = this.voices.filter((v) => v.end > now);
    for (const v of this.voices) this.place(v, 0.04);
  }
  silence() { for (const h of [...this.loops]) h.stop(); }
}
