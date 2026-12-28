// The sound of a 1970 electric alarm bell: a hammer beating a steel gong two dozen times a second, one second of it, made to loop.
// (Its own file, with nothing in it but the arithmetic, so that it can be rendered and listened to outside the game: bankfx.js plays it.)

export const STRIKES = 24;                       // blows a second
const F0 = 760;                                  // Hz: a gong some 25 cm across
// the gong's own tones: [times F0, how loud, seconds to die away]; the first two a hair apart, which makes it waver as struck metal does
const MODES = [[1, 1, 0.3], [1.007, 0.7, 0.34], [2.32, 0.8, 0.2], [3.87, 0.6, 0.11], [5.41, 0.4, 0.07], [8.1, 0.2, 0.035]];

export function renderBell(sr) {
  const d = new Float32Array(sr);                // (one second; what rings past its end comes in again at its start: no seam)
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < STRIKES; k++) {
    const at = Math.round((k / STRIKES + (rnd() - 0.5) * 0.004) * sr) + sr, hit = 0.75 + rnd() * 0.5;   // (no two blows quite alike)
    for (const [ratio, level, fade] of MODES) {
      const w = (2 * Math.PI * F0 * ratio) / sr, keep = Math.exp(-1 / (fade * sr));
      for (let i = 0, a = hit * level, n = Math.round(fade * 6 * sr); i < n; i++, a *= keep) d[(at + i) % sr] += a * Math.sin(w * i);
    }
    for (let i = 0, n = Math.round(0.0025 * sr); i < n; i++) d[(at + i) % sr] += hit * 1.4 * (rnd() * 2 - 1) * (1 - i / n);   // (the hammer's click)
  }
  let peak = 0;
  for (const v of d) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < d.length; i++) d[i] *= 0.9 / peak;
  return d;
}
