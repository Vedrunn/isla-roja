// The opening's music (intro.js): an original theme for Isla Roja, written for the game and synthesized here like all its sound.
//
// A slow bolero in A minor, 72.7 beats a minute: one bar is 3.3 s, so the bars fall where the opening's pictures do (style.css .ld-on).
//
//   bar 0   0-3.3 s     the stars: dark strings on A minor, swelling out of silence; a low thud as the set comes on (1.9 s); a
//                       reversed swell rushing into
//   bar 1   3.3-6.6 s   the picture on its bad signal: E7, and the band comes in: the habanera bass, the son clave (3-2), a shaker,
//                       the conga's open tones on four
//   bar 2   6.6 s       the signal locks: a deep boom, A minor, and the muted trumpet takes the tune
//   then    eight bars round and round (Am Dm E7 Am F Dm E7 Am): the tune, then a pass with only a piano under the band, then the tune
//
// It carries on into the main menu, much quieter (quiet()), and fades out when the game starts (stop()).

const BAR = 3.3, BEAT = BAR / 4;
const CHORDS = { Am: { pad: [57, 60, 64], root: 45 }, Dm: { pad: [57, 62, 65], root: 38 }, E7: { pad: [56, 59, 62, 64], root: 40 }, F: { pad: [57, 60, 65], root: 41 } };
const LOOP = ['Am', 'Dm', 'E7', 'Am', 'F', 'Dm', 'E7', 'Am'];
// the tune: [beat, length in beats, MIDI note], bar by bar of the loop
const TUNE = [
  [[1, 0.5, 76], [1.5, 0.5, 74], [2, 1, 72], [3, 0.5, 71], [3.5, 0.5, 72]],
  [[0, 2.5, 69], [3, 1, 74]],
  [[0, 0.75, 76], [0.75, 0.25, 74], [1, 0.5, 72], [1.5, 0.5, 71], [2, 2, 68]],
  [[0, 3, 69], [3, 0.5, 64], [3.5, 0.5, 69]],
  [[0, 0.75, 72], [0.75, 0.25, 69], [1, 0.5, 72], [1.5, 1.5, 77], [3, 1, 76]],
  [[0, 1.5, 74], [1.5, 0.5, 77], [2, 0.5, 76], [2.5, 0.5, 74], [3, 1, 72]],
  [[0, 1, 71], [1, 0.5, 74], [1.5, 0.5, 72], [2, 0.5, 71], [2.5, 1.5, 68]],
  [[0, 4, 69]],
];
// the habanera bass: [beat, length in beats, interval over the root]
const BASS = [[0, 0.7, 0], [0.75, 0.2, 0], [1, 0.45, 7], [1.5, 0.45, 12], [2, 0.7, 0], [2.75, 0.2, 0], [3, 0.45, 7], [3.5, 0.45, 12]];
const CLAVE = [[0, 1.5, 3], [1, 2]];                      // son clave, 3-2: the beats it plays on, in its two bars
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export class Theme {
  /** Starts the music on `C` at `t0` (audio time) into `dest`. */
  constructor(C, dest, t0) {
    this.C = C; this.t0 = t0; this.n = 0; this.next = t0;
    this.out = C.createGain(); this.out.connect(dest);
    const g = this.out.gain;
    g.setValueAtTime(0.0001, t0); g.exponentialRampToValueAtTime(0.1, t0 + 1); g.linearRampToValueAtTime(0.4, t0 + BAR); g.linearRampToValueAtTime(0.8, t0 + 2 * BAR); g.linearRampToValueAtTime(1, t0 + 4 * BAR);
    this.dry = C.createGain(); this.dry.connect(this.out);
    this.verbIn = C.createGain(); const verb = C.createConvolver(), wet = C.createGain();
    verb.buffer = this.impulse(2.8); wet.gain.value = 0.38; this.verbIn.connect(verb).connect(wet).connect(this.out);
    const sr = C.sampleRate, nb = C.createBuffer(1, sr * 2, sr), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    this.fill(C.currentTime + 10);
    if (typeof setInterval === 'function' && !(C instanceof OfflineAudioContext)) this.timer = setInterval(() => this.fill(this.C.currentTime + 10), 1500);
  }

  /** Quieter (the main menu has come in): to `level` of full over `seconds`. */
  quiet(seconds = 6, level = 0.26) {
    const g = this.out.gain, t = this.C.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(Math.max(0.0001, g.value), t); g.linearRampToValueAtTime(level, t + seconds);
  }
  /** Fade out over `seconds` and stop. */
  stop(seconds = 1.5) {
    clearInterval(this.timer); this.stopped = true;
    const g = this.out.gain, t = this.C.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + seconds);
    setTimeout(() => { try { this.out.disconnect(); } catch { /* gone */ } }, seconds * 1000 + 3000);
  }

  /** Writes the bars onto the audio clock up to `until`. */
  fill(until) {
    while (!this.stopped && this.next < until) { this.bar(this.n, this.next); this.n++; this.next += BAR; }
  }
  bar(i, t) {
    if (i === 0) {
      this.pad(CHORDS.Am.pad, t, 2.4);
      this.boom(t + 1.9, 0.45);
      this.riser(t + BAR - 1.5, 1.5);
      return;
    }
    const k = (i - 2 + 8) % 8, pass = Math.floor((i - 2) / 8), name = i === 1 ? 'E7' : LOOP[k], ch = CHORDS[name];
    this.pad(ch.pad, t, 0.9);
    this.bass(ch.root, t, i === 1 ? 0.55 : 1);
    this.clave(t, i % 2);
    this.shaker(t, i === 1 ? 0.5 : 1);
    this.conga(t);
    if (i === 1) return;
    if (k === 0 && pass === 0) this.boom(t, 1);
    if (pass % 2 === 0) for (const [b, len, m] of TUNE[k]) this.trumpet(t + b * BEAT, len * BEAT, m);
    else this.piano(ch.pad, t);
  }

  // ---------------------------------------------------------------- the instruments
  impulse(seconds) {
    const C = this.C, sr = C.sampleRate, n = Math.floor(sr * seconds), b = C.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2.6; }
    return b;
  }
  voice(gain, pan = 0, send = 0) {
    const C = this.C, g = C.createGain(), p = C.createStereoPanner();
    g.gain.value = 0; p.pan.value = pan; g.connect(p).connect(this.dry);
    if (send) { const s = C.createGain(); s.gain.value = send; p.connect(s).connect(this.verbIn); }
    return g;
  }
  // dark strings: two detuned saws a note, soft and slow, rolled off high
  pad(notes, t, attack) {
    const C = this.C, lp = C.createBiquadFilter(), g = this.voice(1, 0, 0.6), end = t + BAR + 1.3;
    lp.type = 'lowpass'; lp.frequency.value = 950; lp.Q.value = 0.4; lp.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + attack); g.gain.setValueAtTime(1, t + BAR); g.gain.linearRampToValueAtTime(0, end);
    for (const m of notes) for (const det of [-7, 7]) {
      const o = C.createOscillator(), a = C.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = det; a.gain.value = 0.016;
      o.connect(a).connect(lp); o.start(t); o.stop(end + 0.05);
    }
  }
  bass(root, t, level) {
    const C = this.C;
    for (const [b, len, iv] of BASS) {
      const at = t + b * BEAT, dur = len * BEAT, f = hz(root + iv), g = this.voice(1, 0, 0.12), lp = C.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 520; lp.connect(g);
      for (const [k, type, a] of [[1, 'sine', 0.2], [2, 'triangle', 0.045]]) { const o = C.createOscillator(), og = C.createGain(); o.type = type; o.frequency.value = f * k; og.gain.value = a * level; o.connect(og).connect(lp); o.start(at); o.stop(at + dur + 0.1); }
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + 0.008); g.gain.exponentialRampToValueAtTime(0.55, at + 0.16);
      g.gain.setValueAtTime(0.55, at + Math.max(0.17, dur - 0.05)); g.gain.linearRampToValueAtTime(0, at + dur + 0.06);
    }
  }
  clave(t, half) {
    for (const b of CLAVE[half]) {
      const at = t + b * BEAT, g = this.voice(1, 0.3, 0.25);
      for (const f of [2480, 1720]) { const o = this.C.createOscillator(); o.frequency.value = f; o.connect(g); o.start(at); o.stop(at + 0.09); }
      g.gain.setValueAtTime(0.045, at); g.gain.exponentialRampToValueAtTime(0.0005, at + 0.07);
    }
  }
  shaker(t, level) {
    const C = this.C;
    for (let s = 0; s < 16; s++) {
      const at = t + (s * BEAT) / 4, n = C.createBufferSource(), hp = C.createBiquadFilter(), g = this.voice(1, -0.3, 0.1);
      n.buffer = this.noiseBuf; hp.type = 'highpass'; hp.frequency.value = 5600; n.connect(hp).connect(g);
      const a = (s % 4 === 2 ? 0.016 : s % 2 ? 0.009 : 0.006) * level;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(a, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0003, at + 0.07);
      n.start(at, Math.random() * 1.5); n.stop(at + 0.08);
    }
  }
  // the conga's tumbao: a muted touch on one and three, the open tones on four and its "and"
  conga(t) {
    for (const [b, f, a, len] of [[0, 150, 0.03, 0.08], [2, 150, 0.03, 0.08], [3, 205, 0.09, 0.32], [3.5, 205, 0.08, 0.3]]) {
      const at = t + b * BEAT, o = this.C.createOscillator(), g = this.voice(1, -0.15, 0.2);
      o.frequency.setValueAtTime(f * 1.25, at); o.frequency.exponentialRampToValueAtTime(f, at + 0.04); o.connect(g);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(a, at + 0.005); g.gain.exponentialRampToValueAtTime(0.0005, at + len);
      o.start(at); o.stop(at + len + 0.02);
    }
  }
  boom(t, level) {
    const C = this.C, o = C.createOscillator(), g = this.voice(1, 0, 0.5), n = C.createBufferSource(), lp = C.createBiquadFilter(), ng = this.voice(1, 0, 0.4);
    o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(33, t + 1.2); o.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.38 * level, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + 2.2);
    n.buffer = this.noiseBuf; lp.type = 'lowpass'; lp.frequency.value = 220; n.connect(lp).connect(ng);
    ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(0.25 * level, t + 0.01); ng.gain.exponentialRampToValueAtTime(0.0005, t + 0.9);
    o.start(t); o.stop(t + 2.3); n.start(t); n.stop(t + 1);
  }
  // a cymbal played backwards: rising into the next downbeat and cut there
  riser(t, len) {
    const C = this.C, n = C.createBufferSource(), bp = C.createBiquadFilter(), g = this.voice(1, 0, 0.5);
    n.buffer = this.noiseBuf; n.loop = true; bp.type = 'bandpass'; bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(6000, t + len); n.connect(bp).connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + len - 0.02); g.gain.linearRampToValueAtTime(0, t + len);
    n.start(t); n.stop(t + len + 0.02);
  }
  // the muted trumpet: nasal and close, scooped up into each note, a slow vibrato on the long ones, a breath at the start
  trumpet(t, dur, m) {
    const C = this.C, f = hz(m), g = this.voice(1, 0.08, 0.55);
    const hp = C.createBiquadFilter(), pk = C.createBiquadFilter(), lp = C.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 380; pk.type = 'peaking'; pk.frequency.value = 1500; pk.Q.value = 1.4; pk.gain.value = 9;
    lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.8; hp.connect(pk).connect(lp).connect(g);
    const end = t + dur, vib = C.createOscillator(), depth = C.createGain();
    vib.frequency.value = 5.3; depth.gain.setValueAtTime(0, t); if (dur > 0.55) depth.gain.linearRampToValueAtTime(16, t + Math.min(dur, 1.6));
    vib.connect(depth); vib.start(t); vib.stop(end + 0.2);
    for (const [type, a, det] of [['sawtooth', 0.05, 0], ['square', 0.018, 4]]) {
      const o = C.createOscillator(), og = C.createGain(); o.type = type; o.frequency.value = f;
      o.detune.setValueAtTime(-45 + det, t); o.detune.linearRampToValueAtTime(det, t + 0.07); depth.connect(o.detune);
      og.gain.value = a; o.connect(og).connect(hp); o.start(t); o.stop(end + 0.2);
    }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.035); g.gain.linearRampToValueAtTime(0.8, t + 0.2);
    g.gain.setValueAtTime(0.8, Math.max(t + 0.21, end - 0.06)); g.gain.linearRampToValueAtTime(0, end + 0.1);
    const n = C.createBufferSource(), bp = C.createBiquadFilter(), ng = this.voice(1, 0.08, 0.3);
    n.buffer = this.noiseBuf; bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 2; n.connect(bp).connect(ng);
    ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(0.012, t + 0.015); ng.gain.exponentialRampToValueAtTime(0.0003, t + 0.12);
    n.start(t, Math.random()); n.stop(t + 0.13);
  }
  // the piano on the passes without the tune: the chord broken upwards, soft, ringing into the hall
  piano(notes, t) {
    const C = this.C, seq = [notes[0], notes[1], notes[2], notes[1], notes[0] + 12];
    [0, 0.5, 1.5, 2, 3].forEach((b, j) => {
      const at = t + b * BEAT, m = seq[j] + 12, g = this.voice(1, -0.2, 0.7);
      for (const [k, a] of [[1, 0.03], [2, 0.009], [3, 0.004]]) { const o = C.createOscillator(), og = C.createGain(); o.frequency.value = hz(m) * k; og.gain.value = a; o.connect(og).connect(g); o.start(at); o.stop(at + 1.8); }
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(1, at + 0.006); g.gain.exponentialRampToValueAtTime(0.002, at + 1.7);
    });
  }
}
