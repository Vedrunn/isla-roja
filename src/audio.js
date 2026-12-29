// Synthesized sound: engine, tyre screech, crash, siren and the guns. No assets.
// (People, road signs and street lamps being hit and falling have recorded-style sounds of their own, placed in the world: impactsound.js.)
// (The weapons have sounds of their own too, weaponsound.js. Explosions and tank shells are made here.)
// (What is made here of a gun, the machete, a sign or a lamp is the old sound of it: heard only if the recording cannot be had at all, `recorded` below, and never while it is on its way.
//  The recordings are fetched while the menu is up, preloadSounds, and are there when PLAY is pressed.)
// (The cars have sounds of their own, carsound.js, doors and crashes too: the engine made here is the motorbikes' and the tank's alone.)
//
// A real gunshot is, in this order:
//   crack    - the muzzle snap and, for rifles, the bullet's own supersonic crack: a few thousandths of a second of bright noise
//   blast    - the burst of gas: noise whose brightness falls fast, over a few hundredths of a second
//   thump    - the low pressure wave: a short sine falling in pitch, felt more than heard
//   rumble   - the dark, rolling tail as the report fades into the street
// The four are summed and driven through a soft clipper (a loud bang is a clipped one), then played back as a ready-made
// sample. Every weapon has its own recipe (GUNS) and three slightly different takes, so a burst never sounds like a loop.
// Around the sample: a soft, smeared echo off the buildings that melts into a dark tail (one impulse response, quiet next to the
// shot), the casing dropping and bouncing on the pavement, and for the shotgun and the sniper rifle the pump and the bolt.
import { CarSounds, carFiles } from './carsound.js';
import { ImpactSounds, impactFiles } from './impactsound.js';
import { WeaponSounds, weaponFiles, CODE } from './weaponsound.js';
import { bankFiles } from './bankaudio.js';
import { soundFiles } from './soundfiles.js';
const GUNS = {
  // crack: [highpass Hz, length s, level]   blast: [lowpass Hz at the start, at the end, length s, level]   thump: [Hz at the start, at the end, length s, level]
  // rumble: [lowpass Hz, length s, level]   drive: how hard the clipper is hit   len: sample length s   gain: loudness   echo: send to the room   pan: stereo-ish spread is not used
  pistol:   { crack: [2200, 0.0022, 1.00], blast: [6500, 900, 0.030, 0.95], thump: [200, 75, 0.045, 0.45], rumble: [520, 0.13, 0.24], drive: 2.1, len: 1.0, gain: 0.80, echo: 0.9, casing: 'brass', action: null },
  revolver: { crack: [2100, 0.0030, 1.10], blast: [6400, 800, 0.042, 1.02], thump: [165, 56, 0.062, 0.56], rumble: [470, 0.20, 0.30], drive: 2.4, len: 1.2, gain: 0.90, echo: 1.05, casing: 'brass', action: null }, // (the Mauser C96: a small, very fast round)
  smg:      { crack: [1900, 0.0022, 0.95], blast: [5200, 820, 0.026, 0.95], thump: [165, 62, 0.040, 0.42], rumble: [480, 0.10, 0.20], drive: 2.0, len: 0.8, gain: 0.72, echo: 0.7, casing: 'brass', action: 'clack' },
  shotgun:  { crack: [1000, 0.0050, 0.80], blast: [4400, 420, 0.062, 1.25], thump: [115, 40, 0.060, 0.80], rumble: [390, 0.30, 0.40], drive: 3.0, len: 1.7, gain: 1.00, echo: 1.3, casing: 'hull', action: 'pump' },
  rifle:    { crack: [2600, 0.0030, 1.25], blast: [7000, 1100, 0.040, 1.00], thump: [145, 56, 0.058, 0.56], rumble: [620, 0.27, 0.30], drive: 2.8, len: 1.3, gain: 0.98, echo: 1.0, casing: 'brass', action: 'clack' },
  sniper:   { crack: [1900, 0.0042, 1.35], blast: [6500, 520, 0.050, 1.15], thump: [105, 33, 0.070, 0.85], rumble: [340, 0.40, 0.42], drive: 3.2, len: 2.3, gain: 1.00, echo: 1.5, casing: 'brass', action: 'bolt' },
  boom:     { crack: [500, 0.0120, 0.50], blast: [2600, 200, 0.200, 1.10], thump: [78, 26, 0.320, 1.25], rumble: [260, 0.95, 0.85], drive: 2.6, len: 2.8, gain: 1.00, echo: 1.6, casing: null, action: null }, // explosions and tank shells
};
const GUN_VOLUME = 0.55; // the whole gun mix sits below the engine and the city
const TAU = Math.PI * 2;

/**
 * One take of a gunshot as a mono sample (Float32Array, peak about `GUNS[kind].gain`). `take` seeds the noise so every take differs.
 * Exported so the sound can be measured in tests.
 */
export function renderShot(sampleRate, kind, take = 1) {
  const P = GUNS[kind] || GUNS.pistol, sr = sampleRate, n = Math.floor(sr * P.len), out = new Float32Array(n);
  let s = ((take + 1) * 2654435761 + kind.length * 97) >>> 0 || 1;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const j = () => 0.88 + rnd() * 0.24;                                  // each take is a little different
  const [chp, cTau, cAmp] = P.crack, [bf0, bf1, bTau, bAmp] = P.blast, [tf0, tf1, tTau, tAmp] = P.thump, [rf, rTau, rAmp] = P.rumble;
  const cT = cTau * j(), bT = bTau * j(), tT = tTau * j(), rT = rTau * j(), fStart = bf0 * j(), tStart = tf0 * j();
  const aHP = 1 - Math.exp((-TAU * chp) / sr), aRum = 1 - Math.exp((-TAU * rf) / sr), nyq = sr / 2;
  // every envelope is a running product (e *= decay) instead of an exp() per sample; the slow things are updated every few samples
  const decay = (tau) => Math.exp(-1 / (sr * tau)), dCr = decay(cT), dBl = decay(bT), dTh = decay(tT), dRu = decay(rT), dFc = decay(bT * 0.6), dTf = decay(tT * 0.5), dCk = decay(0.03);
  let hp = 0, la = 0, lb = 0, rum = 0, rum2 = 0, ph = 0, peak = 0, eCr = 1, eBl = 1, eTh = 1, eRu = 1, eFc = 1, eTf = 1, eCk = 1, a = 0.5, comp = 1, roll = 1;
  const rumK = Math.sqrt(nyq / Math.max(120, rf)) * 0.5 * rAmp, ramp = Math.floor(sr * 0.0008), ramp2 = Math.floor(sr * 0.00012);
  for (let i = 0; i < n; i++) {
    const w = rnd() * 2 - 1, w2 = rnd() * 2 - 1;
    hp += (w - hp) * aHP;                                                // crack: noise with the lows taken out
    const crack = (w - hp) * eCr * cAmp; eCr *= dCr;
    const fc = bf1 + (fStart - bf1) * eFc; eFc *= dFc;                   // blast: two poles of low-pass whose cutoff falls with time
    if ((i & 7) === 0) { a = 1 - Math.exp((-TAU * fc) / sr); comp = Math.sqrt(nyq / Math.max(300, fc)) * 1.15; }
    if ((i & 63) === 0) { const t = i / sr; roll = 0.75 + 0.25 * Math.sin(t * 38 + take * 2.3) * Math.sin(t * 17 + take); }
    la += (w - la) * a; lb += (la - lb) * a;
    const blast = lb * comp * eBl * bAmp; eBl *= dBl;
    const f = tf1 + (tStart - tf1) * eTf; eTf *= dTf;                    // thump: a sine whose pitch falls
    ph += (TAU * f) / sr;
    const thump = Math.sin(ph) * eTh * tAmp * (i < ramp ? i / ramp : 1); eTh *= dTh;
    rum += (w2 - rum) * aRum; rum2 += (rum - rum2) * aRum;               // rumble: dark noise that rolls and fades
    const rumble = rum2 * rumK * eRu * roll; eRu *= dRu;
    const crackle = rnd() < 0.004 * eCk * eCk ? (rnd() * 2 - 1) * 1.6 * eCk : 0; eCk *= dCk;  // sparse snaps in the blast
    const mix = crack + blast + thump + rumble + crackle;
    const y = Math.tanh(P.drive * mix) * (i < ramp2 ? i / ramp2 : 1);
    out[i] = y; const m = y < 0 ? -y : y; if (m > peak) peak = m;
  }
  const k = (0.95 * P.gain) / (peak || 1), fade = Math.floor(sr * 0.04);  // level to the weapon's loudness, and a fade so the end never clicks
  for (let i = 0; i < n; i++) out[i] *= k * (i > n - fade ? (n - i) / fade : 1);
  return out;
}

// The machete, as ready-made samples too. Through the air: noise in a band whose pitch and loudness follow the speed of the blade (up, the peak as the point comes
// round, and away lower), a darker rush under it and a thin whistle off the edge. Into somebody: the edge (a click), the slice (bright noise that tears), the
// weight of it (a falling thump), something wet, and the steel, which rings for a moment in the hand: the modes of a bar.
// peak: when the loudest moment comes (s)   body / air / whistle: [Hz at rest, Hz at full speed, level]   thump: [Hz at the start, at the end, length s, level]
const BLADES = {
  swish:     { len: 0.36, peak: 0.17, rise: 0.052, fall: 0.060, body: [240, 620, 0.55], air: [900, 3000, 1.0], whistle: [1500, 4300, 0.35], flutter: 0.12, gain: 0.30, echo: 0.10 },
  swishHard: { len: 0.66, peak: 0.36, rise: 0.095, fall: 0.085, body: [130, 400, 1.0], air: [520, 2000, 1.0], whistle: [1000, 2900, 0.30], flutter: 0.25, gain: 0.38, echo: 0.16 },
  slash:     { len: 0.42, cut: 0.050, thump: [330, 78, 0.048, 0.62], wet: 0.60, bone: 0, ring: [1240, 0.10, 0.085], drive: 1.9, gain: 0.34, echo: 0.12 },
  slashHard: { len: 0.62, cut: 0.065, thump: [270, 56, 0.080, 0.80], wet: 0.95, bone: 3, ring: [1030, 0.15, 0.10], drive: 2.4, gain: 0.43, echo: 0.20 },
  unsheathe: { len: 0.75, drag: 0.24, ring: [1380, 0.22, 0.30], gain: 0.26, echo: 0.14 },
};
const BAR = [[1, 1, 1], [2.757, 0.62, 0.6], [5.404, 0.36, 0.36], [8.933, 0.18, 0.2]];     // a free steel bar: how its overtones lie, how loud they are, how long they last

/** One take of a machete sound as a mono sample (Float32Array, peak `BLADES[kind].gain`). Exported so it can be measured in tests. */
export function renderBlade(sampleRate, kind, take = 1) {
  const P = BLADES[kind], sr = sampleRate, n = Math.floor(sr * P.len), out = new Float32Array(n);
  let s = ((take + 3) * 2654435761 + kind.length * 131) >>> 0 || 1, peak = 0;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }, j = (k) => 1 - k + rnd() * 2 * k;
  const band = (q) => { // a band-pass that may be swept while it runs (zero-delay state variable filter)
    let a = 0, b = 0; return (x, f) => { const g = Math.tan(Math.PI * Math.min(f, sr * 0.45) / sr), h = 1 / (1 + g * (g + 1 / q)), v = (g * (x - b) + a) * h, w = b + g * v; a = 2 * v - a; b = 2 * w - b; return v / q; };
  };
  if (P.peak) {
    const body = band(0.9), air = band(1.5), thin = band(9), tone = j(0.06), bend = j(0.1), ph = rnd() * TAU; let fl = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, d = t - P.peak, v = Math.exp(-0.5 * (d / (d < 0 ? P.rise * bend : P.fall)) ** 2), x = rnd() * 2 - 1;        // v: how fast the blade goes, 0..1
      fl += (rnd() * 2 - 1 - fl) * 0.004;                                                                                               // (the air tears off it unevenly)
      const low = d > 0 ? 1 - 0.22 * Math.min(1, d / P.fall / 2) : 1, hz = (b) => (b[0] + (b[1] - b[0]) * v) * low * tone;                // (going away from you it drops)
      const y = body(x, hz(P.body)) * P.body[2] * v ** 1.5 * 2.2 + air(x, hz(P.air)) * P.air[2] * v ** 2 * 1.6 + thin(x, hz(P.whistle) * (1 + 0.01 * Math.sin(t * 70 + ph))) * P.whistle[2] * v ** 3 * 3.2;
      out[i] = y * (1 + P.flutter * fl * 14);
    }
  } else {
    const slice = band(0.8), slice2 = band(1.6), wet = band(1.1), leather = band(2.4), tone = j(0.05), click = band(0.7); let ph = 0, grain = 0, gr = 0, drag = 0;
    const bones = Array.from({ length: P.bone || 0 }, (_, i) => 0.006 + i * 0.011 * j(0.4)), modes = BAR.map(([m, a, d]) => ({ w: TAU * P.ring[0] * m * tone * j(0.006) / sr, a: a * j(0.25), d: P.ring[1] * d, p: rnd() * TAU }));
    const start = P.drag || 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, x = rnd() * 2 - 1; let y = 0;
      if (P.drag) { // out of the belt: steel dragged over leather, catching a little, faster and brighter to the end
        const u = t / P.drag; drag += (90 + 170 * u) / sr; if (drag > 1) { drag -= 1; gr = 0.55 + rnd() * 0.45; }
        if (u < 1.12) y += leather(x, 1900 + 4200 * u * u) * Math.min(1, u * 5) * Math.max(0, 1 - Math.max(0, u - 1) / 0.12) * (0.45 + 0.75 * u) * (1 - 0.5 * drag * gr) * 1.5;
      } else {
        y += click(x, 4200) * Math.exp(-t / 0.0022) * 1.5;                                                                         // the edge
        if (rnd() < 0.02) grain = 0.4 + rnd() * 0.6; grain *= 0.9965;
        y += slice(x, 900 + 2900 * Math.exp(-t / (P.cut * 0.7))) * Math.exp(-t / P.cut) * (0.6 + 0.6 * grain) * 1.7;                  // the slice
        y += slice2(x, 430) * Math.exp(-t / (P.cut * 1.1)) * 3.2;                                                                       // the thwack
        const [f0, f1, len, lv] = P.thump; ph += TAU * (f1 + (f0 - f1) * Math.exp(-t / (len * 0.45))) / sr; y += Math.sin(ph) * Math.min(1, t / 0.0015) * Math.exp(-t / len) * lv;   // the weight
        if (t > 0.02) { if (rnd() < 70 / sr * Math.exp(-t / 0.12) * 4) gr = 0.5 + rnd(); gr *= 1 - 130 / sr; y += wet(x * gr, 520 + 900 * gr) * Math.exp(-t / 0.11) * P.wet * 2.4; }            // something wet
        for (const b of bones) if (t >= b) y += Math.sin((t - b) * TAU * 1750 * tone) * Math.exp(-(t - b) / 0.0035) * 0.35;         // bone
      }
      if (t >= start) { const r = t - start; for (const m of modes) y += Math.sin(m.w * (i - start * sr) + m.p) * m.a * Math.exp(-r / m.d) * P.ring[2] * Math.min(1, r / 0.001); }            // the steel
      out[i] = P.drive ? Math.tanh(y * P.drive) : y;
    }
  }
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  const k = P.gain / (peak || 1), fade = Math.floor(sr * 0.03), ramp = Math.floor(sr * 0.0004);
  for (let i = 0; i < n; i++) out[i] *= k * Math.min(1, i / ramp) * (i > n - fade ? (n - i) / fade : 1);
  return out;
}

/**
 * The recorded sounds, before the game needs them (main.js, as soon as the menu is up; the sound does not have to be on). Resolves when everything is there that can be heard in the first moments: the
 * blows and falls, the engines, doors and crashes, other people's guns and all of his own (`guns`: their ids). The rest is fetched after that, a little at a time, and only decoded when it is wanted.
 */
export async function preloadSounds(guns) {
  if (location.search.includes('mute')) return;
  const got = await Promise.allSettled([impactFiles(), weaponFiles([...guns, 'machete']), carFiles()]), [hits, arms, cars] = got.map((r) => r.value); for (const r of got) if (r.reason) console.warn('sounds: no list', r.reason);
  const all = [...(arms?.first || []), ...(hits || [])].map((u) => soundFiles.buffer(u, { level: 1 })).concat((cars?.first || []).map(([u, sr]) => soundFiles.buffer(u, { sr, level: 1 })));
  await Promise.allSettled(all); soundFiles.later([...(cars?.rest || []), ...(arms?.rest || []), ...bankFiles()]);
}

export class Sound {
  init() {
    if (location.search.includes('mute')) return; // silent test runs
    if (this.ctx) { this.ctx.resume(); return; }
    // (the opening, intro.js, may have made one already, at its key: the same one, so its sound carries on into the game's mixer)
    const C = (this.ctx = window.__intro?.ctx || new (window.AudioContext || window.webkitAudioContext)());
    // the mix: four category buses (the settings' volume sliders) ─► the master gain (volume, K's mute, the background mute)
    //          ─► a compressor (the dynamic range setting) ─► the last gain (its make-up gain and the mono fold-down) ─► the speakers
    this.out = C.createGain(); this.comp = C.createDynamicsCompressor(); this.fin = C.createGain();
    this.out.connect(this.comp).connect(this.fin).connect(C.destination);
    this.bus = {};
    for (const k of BUSES) { const b = (this.bus[k] = C.createGain()); b.gain.value = this.levels[k] ?? 1; b.connect(this.out); }
    this.applyGain(); this.setRange(this.range); this.setMono(this.mono); if (this.sink !== 'default') this.setSink(this.sink);
    const nb = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    const noiseSrc = () => { const s = C.createBufferSource(); s.buffer = nb; s.loop = true; s.start(); return s; };
    // engine
    this.o1 = C.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = C.createOscillator(); this.o2.type = 'square';
    this.ef = C.createBiquadFilter(); this.ef.type = 'lowpass'; this.ef.frequency.value = 500;
    this.eg = C.createGain(); this.eg.gain.value = 0;
    const g2 = C.createGain(); g2.gain.value = 0.35;
    this.o1.connect(this.ef); this.o2.connect(g2).connect(this.ef); this.ef.connect(this.eg).connect(this.bus.vehicle);
    this.o1.start(); this.o2.start();
    // screech
    const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 5;
    this.sg = C.createGain(); this.sg.gain.value = 0; noiseSrc().connect(bp).connect(this.sg).connect(this.bus.vehicle);
    // a flat tyre: the rim grinding on the road, a flap-flap once a turn of the wheel
    const rb = C.createBiquadFilter(); rb.type = 'bandpass'; rb.frequency.value = 950; rb.Q.value = 1.3;
    const am = C.createGain(); am.gain.value = 0.45; this.rimLfo = C.createOscillator(); this.rimLfo.type = 'sawtooth'; this.rimLfo.frequency.value = 4;
    const lg = C.createGain(); lg.gain.value = 0.55; this.rimLfo.connect(lg).connect(am.gain); this.rimLfo.start();
    this.rim = C.createGain(); this.rim.gain.value = 0; noiseSrc().connect(rb).connect(am).connect(this.rim).connect(this.bus.vehicle);
    // siren
    this.so = C.createOscillator(); this.so.type = 'triangle'; this.sir = C.createGain(); this.sir.gain.value = 0;
    this.so.connect(this.sir).connect(this.bus.ambient); this.so.start();
    // city murmur
    const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
    this.murmur = C.createGain(); this.murmur.gain.value = 0.06; this.street = C.createGain(); this.street.gain.value = 0; noiseSrc().connect(lp).connect(this.murmur).connect(this.street).connect(this.bus.ambient);   // (street: not under the menu, which has a city of its own: outdoors)
    this.buildRoom(C);
    this.cars = new CarSounds(this);
    this.impacts = new ImpactSounds(this);
    this.weapons = new WeaponSounds(this);
    setTimeout(() => this.warm(), 1500);
  }

  /** Is there a recording of this weapon, here or on its way? Then the old one made here is not heard. */
  recorded(id) { return !!CODE[id] && !!this.weapons && !this.weapons.lost; }
  /** He is in the street (main.js, every frame of the game itself): the murmur of the city is heard from here on. */
  outdoors() { if (this.ctx && !this.isOut) { this.isOut = true; this.street.gain.setTargetAtTime(1, this.ctx.currentTime, 0.5); } }

  /** Make the gunshot samples a little at a time in the background, so the first shot of a weapon does not stall the game: those that can be heard. */
  warm() {
    const jobs = [...Object.keys(BLADES), ...Object.keys(GUNS)].filter((k) => k === 'boom' || !this.recorded(BLADES[k] ? 'machete' : k));
    const next = () => { const kind = jobs.shift(); if (!kind) return; this.shotTakes(kind); setTimeout(next, 60); };
    next();
  }
  /** The three takes of a weapon's shot (or of a machete sound) as audio buffers (made the first time they are needed). */
  shotTakes(kind) {
    const C = this.ctx;
    return ((this.shots ??= {})[kind] ??= [1, 2, 3].map((n) => { const d = (BLADES[kind] ? renderBlade : renderShot)(C.sampleRate, kind, n), b = C.createBuffer(1, d.length, C.sampleRate); b.copyToChannel(d, 0); return b; }));
  }

  /**
   * The "street": what a gunshot does between old buildings, as one impulse response. Real echoes in a street are not a clean
   * repeat of the shot: the first bounces off the nearest facades are soft, smeared by a few milliseconds and much duller than the
   * shot; they melt into a dense tail that loses its highs first (the air and the walls take them) and dies in about a second.
   * Guns send into `this.room`; the whole thing sits far below the shot.
   */
  buildRoom(C) {
    const room = (this.room = C.createGain()), sr = C.sampleRate, len = Math.floor(sr * 1.5), ir = C.createBuffer(2, len, sr);
    const bounces = [[0.047, 0.55], [0.086, 0.42], [0.133, 0.46], [0.196, 0.30], [0.271, 0.24], [0.352, 0.16]]; // [time s, level] off nearer and farther walls
    for (let ch = 0; ch < 2; ch++) { // two channels with different noise, so the room has some width
      const data = ir.getChannelData(ch); let tail = 0;
      for (let i = 0; i < len; i++) { // the tail: noise that fades (about 60 dB in a second) and darkens as it goes, and fades in rather than starting at once
        const t = i / sr, k = 0.5 + 0.46 * (1 - Math.exp(-t / 0.45)), rise = Math.min(1, Math.max(0, (t - 0.02) / 0.05));
        tail += (Math.random() * 2 - 1 - tail) * (1 - k);
        data[i] = tail * rise * Math.exp(-t * 6.9) * 1.5;
      }
      for (const [at, level] of bounces) { // each bounce: a short burst of duller noise (never a single click), darker the later it comes
        const n = Math.floor(sr * 0.009), start = Math.floor(at * sr * (1 + (ch ? 0.04 : 0))), a = 1 - Math.exp((-6.2832 * (3200 - at * 3200)) / sr); let lp = 0;
        for (let i = 0; i < n && start + i < len; i++) { lp += (Math.random() * 2 - 1 - lp) * a; data[start + i] += lp * Math.sin((Math.PI * i) / n) * level * 1.6; }
      }
    }
    const verb = C.createConvolver(); verb.normalize = false; verb.buffer = ir;
    const low = C.createBiquadFilter(); low.type = 'highpass'; low.frequency.value = 160; // a facade does not return the boom, only the crack
    const verbOut = C.createGain(); verbOut.gain.value = 0.0028; // the impulse response is not normalised, so this is its true level (about 12 dB under the old echo)
    room.connect(verb); verb.connect(low).connect(verbOut).connect(this.bus.weapon);
  }

  /** Master volume 0..1 (the settings screen), the K key's mute and the background mute; they only meet in the output gain. */
  volume = 1; muted = false; away = false; bgMute = true;
  levels = {}; range = 'wide'; mono = false; sink = 'default';
  /** Where a one-shot sound goes: the bus of the sound being made (see ROUTES below), else the master. */
  get dst() { return this.to || this.out; }
  setVolume(v) { this.volume = Math.max(0, Math.min(1, v)); this.applyGain(); }
  applyGain() { if (this.out) this.out.gain.setTargetAtTime(this.muted || (this.away && this.bgMute) ? 0 : 0.5 * this.volume, this.ctx.currentTime, 0.015); }
  /** A category's volume, 0..1: 'vehicle', 'weapon', 'ambient', 'ui' or 'radio'. */
  setBus(k, v) { this.levels[k] = Math.max(0, Math.min(1, v)); this.bus?.[k]?.gain.setTargetAtTime(this.levels[k], this.ctx.currentTime, 0.015); }
  /** The dynamic range: 'wide' leaves the mix alone, 'standard' evens it out, 'night' squeezes it hard (with make-up gain so it is not quieter). */
  setRange(r) {
    this.range = r; const c = this.comp; if (!c) return;
    const [thr, knee, ratio, att, rel, make] = r === 'night' ? [-42, 6, 12, 0.003, 0.25, 2.1] : r === 'standard' ? [-26, 12, 3.5, 0.006, 0.3, 1.35] : [0, 0, 1, 0.003, 0.25, 1];
    c.threshold.value = thr; c.knee.value = knee; c.ratio.value = ratio; c.attack.value = att; c.release.value = rel; this.fin.gain.value = make;
  }
  /** Mono: both channels folded into one (the last gain node downmixes its input). */
  setMono(on) {
    this.mono = !!on; const f = this.fin; if (!f) return;
    f.channelCount = on ? 1 : 2; f.channelCountMode = on ? 'explicit' : 'max'; f.channelInterpretation = 'speakers';
  }
  /** The output device (AudioContext.setSinkId, where the browser has it). */
  setSink(id) {
    this.sink = id || 'default';
    try { this.ctx?.setSinkId?.(this.sink === 'default' ? '' : this.sink)?.catch?.(() => {}); } catch { /* not supported */ }
  }
  /** The tab went to the background (or came back). */
  setAway(away) { this.away = away; if (this.ctx) this.applyGain(); }
  toggleMute() { this.muted = !this.muted; this.applyGain(); return this.muted || this.volume === 0; }
  update(car, sirenLevel) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = car ? Math.abs(car.vF) : 0;
    const own = !!car && !!this.cars?.covers(car);                                    // (this car has its own sounds: carsound.js)
    const big = car && car.spec.len > 6;
    const rpm = car && car.health > 0 ? car.rpm / car.spec.redline : 0;
    const f = (big ? 22 : 32) + rpm * (big ? 60 : 105) + (car && car.limiter ? Math.sin(t * 90) * 8 : 0);
    this.o1.frequency.setTargetAtTime(f, t, 0.03); this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.ef.frequency.setTargetAtTime(250 + rpm * 1000 + (car ? car.throttle * 500 : 0), t, 0.05);
    this.eg.gain.setTargetAtTime(car && !own && car.health > 0 ? 0.08 + car.throttle * 0.06 : 0, t, 0.1);
    this.sg.gain.setTargetAtTime(car && !own && car.slip > 4 && v > 6 ? Math.min(0.12, (car.slip - 4) * 0.02) : 0, t, 0.05);
    this.so.frequency.setTargetAtTime(700 + Math.sin(t * 4) * 220, t, 0.02);
    this.sir.gain.setTargetAtTime(sirenLevel * 0.05, t, 0.2);
    const fl = car && !own ? car.flatMax || 0 : 0;                                            // a flat tyre rattles round on its rim
    this.rim.gain.setTargetAtTime(fl > 0.3 && v > 1.5 ? Math.min(0.12, 0.03 + v * 0.0035) * fl : 0, t, 0.06);
    if (car) this.rimLfo.frequency.setTargetAtTime(Math.max(1, v / (6.283 * car.spec.wheelR)), t, 0.05);
  }

  /** A tyre bursting under a bullet: the crack, the bang of the casing, the rubber slapping, and the air hissing out. `volume` is 0..1 and already includes distance. */
  tyrePop(volume = 1) {
    if (!this.ctx || volume <= 0.03) return;
    const t = this.ctx.currentTime + 0.002, v = Math.min(1, volume);
    this.burst(t, { type: 'bandpass', freq: 3000, to: 800, level: 0.55 * v, length: 0.06, q: 0.8, send: 0.1 });                  // the crack
    this.burst(t, { type: 'lowpass', freq: 1500, to: 150, level: 0.6 * v, length: 0.22, q: 0.6, send: 0.12 });                   // the bang
    this.tone(t, { type: 'sine', from: 160, to: 42, level: 0.5 * v, length: 0.17 });                                            // the thump in the wheel arch
    this.burst(t + 0.035, { type: 'bandpass', freq: 1100, to: 380, level: 0.22 * v, length: 0.12, q: 2 });                       // the loose rubber
    this.burst(t + 0.02, { type: 'highpass', freq: 5400, to: 2600, level: 0.16 * v, length: 1.5, q: 0.5, offset: 0 });            // air rushing out
    this.burst(t + 0.02, { type: 'bandpass', freq: 3600, to: 1700, level: 0.1 * v, length: 1.1, q: 1.2, offset: 0 });
  }

  /** One short sound: a noise burst through a filter with a fast decay. `dest` defaults to the master output. */
  burst(t, { type = 'highpass', freq, level, length, to = freq, q = 0.7, dest, send = 0, offset = Math.random() }) {
    const C = this.ctx, s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain();
    s.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t); if (to !== freq) f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    s.connect(f).connect(g).connect(dest || this.dst);
    if (send) { const r = C.createGain(); r.gain.value = send; g.connect(r).connect(this.room); }
    s.start(t, offset * 0.8); s.stop(t + length + 0.03);
  }
  /** A tone with a falling pitch: the body of a gunshot, a thump, a click. */
  tone(t, { type = 'sine', from, to, level, length, dest, send = 0 }) {
    const C = this.ctx, o = C.createOscillator(), g = C.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    o.connect(g).connect(dest || this.dst);
    if (send) { const r = C.createGain(); r.gain.value = send; g.connect(r).connect(this.room); }
    o.start(t); o.stop(t + length + 0.03);
  }

  /**
   * A gunshot. `kind` is a weapon id (or 'boom'); `volume` is 0..1 and already includes distance, so far-off shots are
   * quieter and duller. Every shot gets slightly different pitch and crack so a long burst does not sound like a loop.
   * `own`: his own ({ w, left, reloads, late, car }: weaponsound.js fired); `at`: somebody else's, where he stands ({ x, y, z, sky: in a helicopter }).
   */
  gunshot(kind = 'pistol', volume = 1, { own, at } = {}) {
    if (!this.ctx) return; if (own ? this.weapons?.fired(own.w, own) : at && this.weapons?.theirs(kind, at.x, at.y, at.z, at.sky)) return; if (volume <= 0.02 || this.recorded(kind)) return;
    const C = this.ctx, t = C.currentTime + 0.002, G = GUNS[kind] || GUNS.pistol;
    const takes = this.shotTakes(kind); // normally ready already (see warm)
    const near = Math.min(1, volume), far = 1 - near, v = near * GUN_VOLUME;
    const src = C.createBufferSource(), g = C.createGain(), dull = C.createBiquadFilter();
    src.buffer = takes[Math.floor(Math.random() * takes.length)]; src.playbackRate.value = 0.97 + Math.random() * 0.06;
    g.gain.value = v; dull.type = 'lowpass'; dull.frequency.value = 17000 - far * 12500; // distance takes the highs away first
    src.connect(g).connect(dull).connect(this.dst);
    const send = C.createGain(); send.gain.value = G.echo * (0.45 + far * 1.0) * 0.55; g.connect(send).connect(this.room); // far shots are mostly echo
    src.start(t);
    if (near > 0.45) this.gunExtras(G, t, near); // the brass on the road, the pump, the bolt: only for shots you are close to
  }

  /** One empty casing landing on the ground: a click, a very short ring of three inharmonic modes (a tiny brass tube), and the tap of the pavement. */
  tink(at, f, level, ring = 0.03) {
    this.burst(at, { type: 'highpass', freq: 2600, level: level * 0.7, length: 0.004 });
    for (const [m, a, d] of [[1, 1, 1], [1.62, 0.55, 0.7], [2.41, 0.3, 0.5]]) this.tone(at, { type: 'sine', from: f * m, to: f * m * 0.995, level: level * a, length: ring * d });
    this.burst(at, { type: 'bandpass', freq: 950, level: level * 0.35, length: 0.012, q: 1.2 });
  }
  /** A shotgun hull landing: a hollow, dull knock. */
  knock(at, f, level) {
    this.tone(at, { type: 'sine', from: f, to: f * 0.62, level, length: 0.05 });
    this.burst(at, { type: 'bandpass', freq: f * 2.2, level: level * 0.5, length: 0.018, q: 1.5 });
  }

  /** The little sounds after a shot: a casing dropping on the pavement, the slide or bolt, the pump of a shotgun, the bolt of a sniper rifle. */
  gunExtras(G, t, near) {
    const r = Math.random, l = near * near;
    if (G.casing === 'brass') { // brass falls for a third of a second, hits, and bounces on a few times, each hop shorter and softer than the one before
      let at = t + 0.32 + r() * 0.16, gap = 0.09 + r() * 0.03, level = 0.008 * l;
      const f = 4300 + r() * 1700;
      for (let b = 0; b < 4; b++) { this.tink(at, f * (1 + (r() - 0.5) * 0.1), level, 0.03 - b * 0.004); at += gap; gap *= 0.56; level *= 0.5; }
    } else if (G.casing === 'hull') { // a shotgun hull: a dull knock and a smaller one
      const at = t + 0.34 + r() * 0.2, f = 480 + r() * 140;
      this.knock(at, f, 0.011 * l); this.knock(at + 0.085, f * 0.9, 0.005 * l); this.knock(at + 0.14, f * 0.85, 0.002 * l);
    }
    const clunk = (at, f, level) => this.tone(at, { type: 'triangle', from: f, to: f * 0.5, level: level * l, length: 0.06 });
    const snap = (at, f, level, len = 0.03) => this.burst(at, { type: 'bandpass', freq: f, level: level * l, length: len, q: 4, to: f * 0.7 });
    if (G.action === 'clack') { clunk(t + 0.012, 170, 0.05); snap(t + 0.012, 1500, 0.04); }       // bolt or slide going back and forward
    if (G.action === 'pump') {                                                                    // chk-chk
      clunk(t + 0.33, 140, 0.18); snap(t + 0.33, 1100, 0.12, 0.05); clunk(t + 0.58, 120, 0.2); snap(t + 0.58, 900, 0.12, 0.05); // (timed with the shotgun's fire() in weaponrig.js)
    }
    if (G.action === 'bolt') {                                                                    // lift, back, forward, down
      snap(t + 0.75, 1300, 0.1, 0.05); clunk(t + 0.82, 190, 0.12); clunk(t + 1.05, 210, 0.14); snap(t + 1.05, 1000, 0.1, 0.05); snap(t + 1.25, 1600, 0.08);
    }
  }

  /**
   * Reloading, timed to the animation in weaponrig.js (every moment below is a fraction of the reload): the magazine release and the magazine landing,
   * the hand at the belt, the magazine seating, the slap, and the slide, bolt, charging handle or pump. `empty` says the gun was dry (the slide is racked).
   */
  reload(kind = 'pistol', duration = 1.5, empty = true, need = 10) {
    if (!this.ctx || this.weapons?.reload(kind, duration, { empty, need }) || this.recorded(kind)) return;
    const t = this.ctx.currentTime, d = Math.max(0.6, duration), r = Math.random;
    const click = (u, f = 1900, level = 0.11, len = 0.035) => this.burst(t + u * d, { type: 'bandpass', freq: f, level, length: len, q: 4, to: f * 0.7 });
    const clunk = (u, f = 260, level = 0.2) => this.tone(t + u * d, { type: 'triangle', from: f, to: f * 0.5, level, length: 0.07 });
    const cloth = (u, level = 0.05) => this.burst(t + u * d, { type: 'lowpass', freq: 900, to: 400, level, length: 0.09, q: 0.5 });   // a hand at the belt
    const land = (u, level = 0.09) => { clunk(u + 0.2 / d, 190, level); this.tink(t + u * d + 0.2, 3800 + r() * 800, level * 0.12, 0.02); };  // something dropped lands
    if (kind === 'pistol') {
      click(0.16, 1500, 0.1); land(0.16); cloth(0.3); click(0.34, 1300, 0.05, 0.03);
      clunk(0.6, 330, 0.2); click(0.61, 2100, 0.12); click(0.7, 1700, 0.08, 0.03);
      if (empty) { click(0.85, 1500, 0.15, 0.06); clunk(0.86, 240, 0.12); clunk(0.9, 230, 0.22); click(0.9, 1900, 0.14, 0.04); }
    } else if (kind === 'smg') { // (timed with tommyReload in weaponrig.js) catch, drum slides out and falls, the belt, a new one brought up, slid in and slapped; cocked only when empty
      click(0.16, 1100, 0.11, 0.05); clunk(0.27, 200, 0.14); land(0.29, 0.12); cloth(0.42); click(0.46, 1200, 0.05, 0.03);
      click(0.62, 1500, 0.07, 0.03); clunk(0.755, 280, 0.24); click(0.76, 1600, 0.12); click(0.8, 1300, 0.08, 0.03);
      if (empty) { click(0.885, 1200, 0.06, 0.02); click(0.905, 1200, 0.15, 0.06); clunk(0.92, 220, 0.14); clunk(0.945, 230, 0.26); click(0.945, 1700, 0.14, 0.05); }
    } else if (kind === 'rifle') { // (timed with akReload in weaponrig.js) paddle, magazine out and falling, belt, the new one hooked and rocked home; cocked only when empty
      click(0.17, 1200, 0.12, 0.05); clunk(0.27, 210, 0.12); land(0.29, 0.13); cloth(0.44); click(0.47, 1300, 0.05, 0.03);
      click(0.66, 1500, 0.1, 0.03); clunk(0.76, 310, 0.24); click(0.765, 1800, 0.12);
      if (empty) { click(0.877, 1300, 0.06, 0.02); click(0.9, 1100, 0.15, 0.06); clunk(0.915, 200, 0.14); clunk(0.952, 220, 0.26); click(0.952, 1500, 0.14, 0.05); }
    } else if (kind === 'revolver') { // the Mauser (timed with MR in weaponrig.js): the bolt drawn back if there were rounds left, the belt, the clip into its guides, ten rounds pressed down, the strip pulled out and the bolt flying shut
      if (!empty) { click(0.1, 1400, 0.09, 0.04); clunk(0.17, 230, 0.16); click(0.17, 1700, 0.11, 0.04); }
      cloth(0.32); this.tink(t + 0.34 * d, 3400, 0.01, 0.03); clunk(0.505, 320, 0.13); click(0.51, 2200, 0.11, 0.03);
      for (let i = 0; i < 9; i++) click(0.56 + i * 0.0155, 1500 + i * 70 + r() * 120, 0.075, 0.022);
      clunk(0.7, 210, 0.14); click(0.76, 2500, 0.06, 0.03); clunk(0.808, 240, 0.25); click(0.81, 1800, 0.16, 0.05); this.tink(t + 0.84 * d + 0.45, 4300 + r() * 500, 0.012, 0.03);
    } else if (kind === 'shotgun') { // a handful of shells from the belt, in one by one; an empty gun is pumped
      cloth(empty ? 0.32 : 0.12); for (let i = 0; i < 4; i++) { const b = empty ? 0.47 + i * 0.115 : 0.29 + i * 0.18; click(b, 1500, 0.1); clunk(b + 0.005, 210, 0.13); } // (timed with RR in weaponrig.js)
      if (empty) { click(0.915, 1200, 0.16, 0.06); clunk(0.92, 170, 0.22); click(0.955, 1000, 0.14, 0.06); clunk(0.96, 150, 0.26); }
    } else if (kind === 'sniper') { // bolt up and back, the case, rounds in, bolt forward and down
      click(0.11, 1300, 0.1, 0.05); clunk(0.2, 190, 0.18); click(0.22, 1500, 0.12, 0.06);
      this.tink(t + 0.27 * d + 0.2, 4600, 0.012, 0.03);
      for (let i = 0; i < 3; i++) { if (!i) cloth(0.32, 0.05); click(0.42 + i * 0.14, 1900, 0.09, 0.03); }
      clunk(0.84, 210, 0.22); click(0.85, 1100, 0.13, 0.07); click(0.92, 1600, 0.1, 0.04); clunk(0.93, 220, 0.2);
    }
  }
  /** From the weapon `was` to the weapon `id` (null: his fists). */
  swap(was, id) { if (!this.ctx || this.weapons?.swap(was, id) || !id || this.recorded(id)) return; if (id === 'machete') this.unsheathe(); else this.draw(); }
  /** Swapping to another gun: a short handling rattle. */
  draw() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, { type: 'bandpass', freq: 1500, level: 0.09, length: 0.05, q: 3, to: 900 });
    this.tone(t + 0.04, { type: 'triangle', from: 240, to: 140, level: 0.12, length: 0.07 });
  }
  /** A punch: a dull thud. (One that lands is impactsound.js's `blow`; this is the one through the air, and the stand-in until the files are there.) */
  punch(hit) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, { type: 'lowpass', freq: hit ? 900 : 1800, to: 200, level: hit ? 0.35 : 0.1, length: hit ? 0.1 : 0.08, q: 0.6 });
    if (hit) this.tone(t, { type: 'sine', from: 140, to: 60, level: 0.3, length: 0.1 });
  }

  /** One of the machete's samples, never the same take twice running, from `at` seconds on (a peak that comes sooner than the sample has it: the start is left out). */
  blade(kind, at = 0, rate = 1) {
    if (!this.ctx) return;
    const C = this.ctx, takes = this.shotTakes(kind), last = (this.lastTake ??= {}), i = (last[kind] = ((last[kind] ?? -1) + 1 + Math.floor(Math.random() * 2)) % takes.length);
    const src = C.createBufferSource(), g = C.createGain(), send = C.createGain(), t = C.currentTime + Math.max(0, at), skip = Math.max(0, -at) * rate;
    src.buffer = takes[i]; src.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    g.gain.setValueAtTime(skip ? 0.0001 : 1, t); if (skip) g.gain.linearRampToValueAtTime(1, t + 0.02);
    send.gain.value = BLADES[kind].echo; src.connect(g).connect(this.dst); g.connect(send).connect(this.room);
    src.start(t, skip);
  }
  /** The machete through the air; `lead` is how long until the blow lands (s): the blade is fastest just before. */
  swish(lead = 0.2, hard = false, id = 'slash', linked = false) { if (this.weapons?.swing(id, lead, linked) || this.recorded('machete')) return; const k = hard ? 'swishHard' : 'swish'; this.blade(k, lead - 0.03 - BLADES[k].peak); }
  /** The machete lands in somebody. */
  slash(hard = false, add = 0) { if (!this.weapons?.cut(add) && !this.recorded('machete')) this.blade(hard ? 'slashHard' : 'slash'); }
  /** The machete out of the belt: steel dragged over leather, and the blade rings as it comes free. */
  unsheathe() { this.blade('unsheathe'); }

  /** A wanted star was added: a low brass stab with a bright edge, higher and fuller with every star. */
  wantedUp(level = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, f = 196 * 2 ** ((level - 1) / 6);
    this.tone(t, { type: 'sawtooth', from: f, to: f * 0.995, level: 0.09, length: 0.32 });
    this.tone(t, { type: 'triangle', from: f * 3, to: f * 2.98, level: 0.1, length: 0.4 });
    this.tone(t + 0.1, { type: 'triangle', from: f * 4, to: f * 3.98, level: 0.09, length: 0.45 });
    if (level >= 3) this.tone(t, { type: 'sine', from: 98, to: 46, level: 0.26, length: 0.5 });
  }
  /** They have lost sight of you: one soft note that falls. */
  wantedLost() { if (this.ctx) this.tone(this.ctx.currentTime, { type: 'triangle', from: 520, to: 390, level: 0.07, length: 0.35 }); }
  /** A star went out. */
  wantedDown() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(t, { type: 'triangle', from: 660, to: 655, level: 0.07, length: 0.25 }); this.tone(t + 0.12, { type: 'triangle', from: 494, to: 490, level: 0.07, length: 0.4 }); }
  /** The last one did: it is over. */
  wantedClear() { if (!this.ctx) return; const t = this.ctx.currentTime; [392, 494, 587].forEach((f, i) => this.tone(t + i * 0.13, { type: 'triangle', from: f, to: f, level: 0.08, length: 0.55 })); }

  /** A bright two-note chime: something good (wounds treated, a cheat, a helicopter down). */
  ding() {
    if (!this.ctx) return;
    const C = this.ctx, t = C.currentTime;
    for (const [freq, delay] of [[880, 0], [1320, 0.09]]) {
      const o = C.createOscillator(), g = C.createGain(); o.type = 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t + delay); g.gain.exponentialRampToValueAtTime(0.16, t + delay + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.35);
      o.connect(g).connect(this.dst); o.start(t + delay); o.stop(t + delay + 0.4);
    }
  }
  /** The dry click of an empty gun. */
  click(id) {
    if (!this.ctx || this.weapons?.dry(id) || this.recorded(id)) return;
    const t = this.ctx.currentTime; // a hammer falling on an empty chamber: a dry metal tick with a little body
    this.burst(t, { type: 'bandpass', freq: 2600, level: 0.13, length: 0.018, q: 3.5, to: 1700 });
    this.tone(t, { type: 'triangle', from: 380, to: 190, level: 0.07, length: 0.035 });
    this.burst(t + 0.05, { type: 'bandpass', freq: 1500, level: 0.04, length: 0.02, q: 4 });
  }
  /** A cash register: coins and a bell, for buying in the gun shop. */
  coin() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, { type: 'triangle', from: 1568, to: 1560, level: 0.12, length: 0.22 });
    this.tone(t + 0.07, { type: 'triangle', from: 2093, to: 2080, level: 0.1, length: 0.3 });
    this.burst(t, { type: 'bandpass', freq: 5200, level: 0.05, length: 0.05, q: 6 });
  }
  crash(strength, car) { if (this.ctx && car) this.cars?.crash(car, strength); }
  /** A dull thump (`s` is how hard, 0..1.5): a car coming down on its springs, a bullet into a body on the ground. (Somebody falling is impactsound.js's `land`.) */
  thud(s = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = Math.min(1, 0.35 + s * 0.45);
    this.tone(t, { type: 'sine', from: 110, to: 42, level: 0.34 * k, length: 0.2 });
    this.burst(t, { type: 'lowpass', freq: 1100, to: 220, level: 0.22 * k, length: 0.14, q: 0.5 });
    this.burst(t + 0.05, { type: 'bandpass', freq: 2400, level: 0.05 * k, length: 0.12, q: 0.8 });
  }
  /** A heartbeat (the low-health warning): two soft thumps. `k` 0..1 is how close to death. */
  heartbeat(k = 0.5) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = 0.22 + k * 0.2;
    this.tone(t, { type: 'sine', from: 78, to: 44, level: v, length: 0.16 });
    this.tone(t + 0.19, { type: 'sine', from: 70, to: 40, level: v * 0.72, length: 0.14 });
  }
  /** A car door: `open` with a latch click and a creak, otherwise a solid slam. */
  door(open = true, force = 1, car = null) { if (this.ctx && car) this.cars?.door(car, open, force); }
  /** Night is quieter in the street: the murmur follows the time of day. */
  /**
   * The hum of a failing street lamp near you (lamps.js), `level` 0..1 with the distance in it: the 120 Hz buzz of a magnetic ballast on
   * Cuba's 60 Hz mains, a little brighter in its harmonics, and a faint fizz. Kept very quiet; made the first time it is needed.
   */
  lampHum(level) {
    if (!this.ctx) return;
    if (!this.hum) {
      const C = this.ctx, g = (this.hum = C.createGain()); g.gain.value = 0;
      const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 120;
      const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 360; bp.Q.value = 0.9;
      const o2 = C.createOscillator(); o2.type = 'sine'; o2.frequency.value = 240; const g2 = C.createGain(); g2.gain.value = 0.35;
      const fz = C.createBufferSource(); fz.buffer = this.noise; fz.loop = true; const hp = C.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4500; const g3 = C.createGain(); g3.gain.value = 0.12;
      o.connect(bp).connect(g); o2.connect(g2).connect(g); fz.connect(hp).connect(g3).connect(g); g.connect(this.dst);
      o.start(); o2.start(); fz.start();
    }
    this.hum.gain.setTargetAtTime(Math.min(1, level) * 0.03, this.ctx.currentTime, 0.05);
  }
  /** The tick of a street lamp striking on again, `level` 0..1 with the distance in it. */
  lampTick(level) {
    if (!this.ctx || level <= 0.01) return;
    const t = this.ctx.currentTime + 0.001;
    this.burst(t, { type: 'highpass', freq: 2600, level: 0.05 * level, length: 0.02, q: 0.6 });
    this.tone(t, { type: 'square', from: 1700, to: 900, level: 0.012 * level, length: 0.012 });
  }
  /** A car's window going (`level` 0..1, with the distance in it): the crack, a wash of bright splinters, and the pieces tinkling down for a second after. */
  glassBreak(level) {
    if (!this.ctx || level <= 0.02 || this.ctx.currentTime - (this._glassT ?? -1) < 0.03) return;
    const t = (this._glassT = this.ctx.currentTime) + 0.002, v = Math.min(1, level);
    this.burst(t, { type: 'bandpass', freq: 2100, to: 1200, level: 0.34 * v, length: 0.05, q: 0.7 });
    this.burst(t + 0.004, { type: 'highpass', freq: 6200, to: 3400, level: 0.3 * v, length: 0.3, send: 0.12 });
    this.burst(t + 0.09, { type: 'highpass', freq: 5200, to: 6800, level: 0.12 * v, length: 0.55, send: 0.15 });
    for (let i = 0; i < 7 + 17 * v; i++) { const d = 0.05 + Math.random() ** 1.6 * 1.1; this.tink(t + d, 2600 + Math.random() * 4800, 0.055 * v * (1.15 - d) * Math.random(), 0.015 + Math.random() * 0.03); }
  }
  /** (Only if impactsound.js cannot have its files.) A car hitting a street lamp: a dull knock on the iron post, or (`down`) the clang of it falling and the lantern's glass breaking. */
  lampCrash(level, down) {
    if (!this.ctx || level <= 0.02 || (this.impacts && !this.impacts.lost)) return;
    const t = this.ctx.currentTime + 0.002, v = Math.min(1, level);
    if (!down) { this.tone(t, { from: 190, to: 120, level: 0.25 * v, length: 0.25 }); this.tone(t, { from: 470, to: 430, level: 0.08 * v, length: 0.5 }); return; }
    for (const [f, l, len] of [[212, 0.32, 1.4], [563, 0.16, 1.1], [1017, 0.08, 0.8], [1630, 0.05, 0.5]]) this.tone(t, { from: f, to: f * 0.97, level: l * v, length: len, send: 0.2 }); // cast iron rings, inharmonic
    this.burst(t, { type: 'lowpass', freq: 900, to: 120, level: 0.4 * v, length: 0.3 });                                                 // the thud
    this.burst(t + 0.01, { type: 'highpass', freq: 5200, to: 3000, level: 0.22 * v, length: 0.35, send: 0.15 });                          // the glass
    for (let i = 0; i < 9; i++) this.tink(t + 0.03 + Math.random() * 0.4, 2800 + Math.random() * 3500, 0.05 * v * Math.random(), 0.02);  // shards
  }

  /**
   * (Only if impactsound.js cannot have its files.) A car or a man hitting a road sign (roadsigns.js), `level` 0..1 with the distance in it: the hollow ring of the steel pole and the shiver of the plate, or
   * (`down`) the pole going over: a bright clang, the thud of it on the pavement, and the plate rattling as it settles.
   */
  signCrash(level, down) {
    if (!this.ctx || level <= 0.02 || (this.impacts && !this.impacts.lost)) return;
    const t = this.ctx.currentTime + 0.002, v = Math.min(1, level);
    if (!down) {
      this.tone(t, { type: 'triangle', from: 340, to: 300, level: 0.17 * v, length: 0.55 }); this.tone(t, { from: 910, to: 850, level: 0.05 * v, length: 0.4 });
      this.burst(t, { type: 'bandpass', freq: 2600, level: 0.07 * v, length: 0.09, q: 3 }); return;
    }
    for (const [f, l, len] of [[262, 0.2, 1.0], [705, 0.11, 0.7], [1290, 0.06, 0.5]]) this.tone(t, { from: f, to: f * 0.98, level: l * v, length: len, send: 0.15 });   // thin steel rings
    this.burst(t, { type: 'lowpass', freq: 1100, to: 150, level: 0.3 * v, length: 0.2 });                                                                          // the thud
    this.burst(t, { type: 'highpass', freq: 4200, to: 2600, level: 0.14 * v, length: 0.2, send: 0.1 });                                                             // the plate's clatter
    for (let i = 0; i < 7; i++) this.tink(t + 0.06 + i * 0.07 + Math.random() * 0.05, 1800 + Math.random() * 2600, 0.06 * v * Math.random(), 0.03);                // and settling
  }

  setNight(k) { if (this.murmur) this.murmur.gain.setTargetAtTime(0.06 - 0.03 * k, this.ctx.currentTime, 1); }
}

// Which volume slider each sound answers to: while one of these is being made, its one-shot nodes go to that bus (Sound.dst).
const BUSES = ['vehicle', 'weapon', 'ambient', 'ui', 'radio']; // ('radio': radio.js plays into it)
const ROUTES = {
  vehicle: ['tyrePop', 'crash', 'door'],
  weapon: ['gunshot', 'reload', 'swap', 'draw', 'punch', 'swish', 'slash', 'unsheathe', 'click', 'thud'],
  ambient: ['lampHum', 'lampTick', 'lampCrash', 'signCrash'],
  ui: ['ding', 'coin', 'heartbeat', 'wantedUp', 'wantedDown', 'wantedLost', 'wantedClear'],
};
for (const [bus, names] of Object.entries(ROUTES)) {
  for (const name of names) {
    const fn = Sound.prototype[name];
    Sound.prototype[name] = function routed(...args) {
      const prev = this.to; this.to = this.bus?.[bus] || null;
      try { return fn.apply(this, args); } finally { this.to = prev; }
    };
  }
}
