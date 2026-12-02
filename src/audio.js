// Synthesized sound: engine, tyre screech, crash, siren, and a layered gunshot with a quiet echo. No assets.
//
// Guns are built from three layers, each shaped per weapon (see GUNS):
//   crack  - a short burst of high-passed noise: the sharp "snap" of the muzzle
//   boom   - a sine that drops in pitch, with a little noise through a low-pass: the body of the shot
//   tail   - a longer, darker rush of noise: the report rolling away
// Everything also goes to a "room" bus: a soft slap-back echo plus a generated reverb, both kept quiet.
const GUNS = {
  //            crack: [highpass Hz, level, length s]   boom: [start Hz, end Hz, level, length s]   tail: [lowpass Hz, level, length s]   echo = how much goes to the room
  pistol:   { crack: [1800, 0.50, 0.050], boom: [190, 70, 0.42, 0.13], tail: [2600, 0.16, 0.20], echo: 0.9, pitch: 1.00 },
  revolver: { crack: [1200, 0.58, 0.065], boom: [140, 48, 0.62, 0.22], tail: [1900, 0.22, 0.34], echo: 1.1, pitch: 0.92 },
  smg:      { crack: [2400, 0.40, 0.040], boom: [230, 90, 0.30, 0.09], tail: [3000, 0.12, 0.14], echo: 0.7, pitch: 1.12 },
  shotgun:  { crack: [700, 0.62, 0.095], boom: [105, 34, 0.85, 0.34], tail: [1500, 0.30, 0.48], echo: 1.3, pitch: 0.78 },
  rifle:    { crack: [1500, 0.60, 0.070], boom: [170, 58, 0.50, 0.17], tail: [2200, 0.20, 0.30], echo: 1.0, pitch: 0.96 },
  sniper:   { crack: [900, 0.80, 0.100], boom: [115, 30, 0.82, 0.42], tail: [1300, 0.30, 0.70], echo: 1.5, pitch: 0.80 },
  boom:     { crack: [300, 0.30, 0.100], boom: [90, 26, 1.00, 0.70], tail: [800, 0.50, 1.10], echo: 1.6, pitch: 0.55 }, // explosions and tank shells
};
const GUN_VOLUME = 0.55; // the whole gun mix sits below the engine and the city

export class Sound {
  init() {
    if (location.search.includes('mute')) return; // silent test runs
    if (this.ctx) { this.ctx.resume(); return; }
    const C = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.out = C.createGain(); this.out.gain.value = 0.5; this.out.connect(C.destination);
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
    this.o1.connect(this.ef); this.o2.connect(g2).connect(this.ef); this.ef.connect(this.eg).connect(this.out);
    this.o1.start(); this.o2.start();
    // screech
    const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 5;
    this.sg = C.createGain(); this.sg.gain.value = 0; noiseSrc().connect(bp).connect(this.sg).connect(this.out);
    // siren
    this.so = C.createOscillator(); this.so.type = 'triangle'; this.sir = C.createGain(); this.sir.gain.value = 0;
    this.so.connect(this.sir).connect(this.out); this.so.start();
    // city murmur
    const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
    this.murmur = C.createGain(); this.murmur.gain.value = 0.06; noiseSrc().connect(lp).connect(this.murmur).connect(this.out);
    this.buildRoom(C);
  }

  /** The "room": a quiet slap-back echo (two repeats that grow darker) plus a short generated reverb. Guns send into `this.room`. */
  buildRoom(C) {
    const room = (this.room = C.createGain());
    // slap-back echo: ~0.19 s, each repeat quieter and duller than the one before
    const delay = C.createDelay(1); delay.delayTime.value = 0.19;
    const tone = C.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 1700;
    const feedback = C.createGain(); feedback.gain.value = 0.34;
    const echoOut = C.createGain(); echoOut.gain.value = 0.28;
    room.connect(delay); delay.connect(tone); tone.connect(feedback); feedback.connect(delay); tone.connect(echoOut).connect(this.out);
    // reverb: an impulse of decaying noise, darker as it fades
    const len = Math.floor(C.sampleRate * 1.7), ir = C.createBuffer(2, len, C.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch); let lowpass = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len, k = 0.55 + 0.4 * t; // each sample leans on the one before: the tail loses its highs
        lowpass += (Math.random() * 2 - 1 - lowpass) * (1 - k);
        data[i] = lowpass * Math.pow(1 - t, 3.2) * 1.8;
      }
    }
    const verb = C.createConvolver(); verb.buffer = ir;
    const verbOut = C.createGain(); verbOut.gain.value = 0.2;
    room.connect(verb); verb.connect(verbOut).connect(this.out);
  }

  toggleMute() { if (this.out) this.out.gain.value = this.out.gain.value > 0 ? 0 : 0.5; return this.out?.gain.value === 0; }
  update(car, sirenLevel) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = car ? Math.abs(car.vF) : 0;
    const big = car && car.spec.len > 6;
    const rpm = car && car.health > 0 ? car.rpm / car.spec.redline : 0;
    const f = (big ? 22 : 32) + rpm * (big ? 60 : 105) + (car && car.limiter ? Math.sin(t * 90) * 8 : 0);
    this.o1.frequency.setTargetAtTime(f, t, 0.03); this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.ef.frequency.setTargetAtTime(250 + rpm * 1000 + (car ? car.throttle * 500 : 0), t, 0.05);
    this.eg.gain.setTargetAtTime(car && car.health > 0 ? 0.08 + car.throttle * 0.06 : 0, t, 0.1);
    this.sg.gain.setTargetAtTime(car && car.slip > 4 && v > 6 ? Math.min(0.12, (car.slip - 4) * 0.02) : 0, t, 0.05);
    this.so.frequency.setTargetAtTime(700 + Math.sin(t * 4) * 220, t, 0.02);
    this.sir.gain.setTargetAtTime(sirenLevel * 0.05, t, 0.2);
  }

  /** One short sound: a noise burst through a filter with a fast decay. `dest` defaults to the master output. */
  burst(t, { type = 'highpass', freq, level, length, to = freq, q = 0.7, dest, send = 0, offset = Math.random() }) {
    const C = this.ctx, s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain();
    s.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t); if (to !== freq) f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    s.connect(f).connect(g).connect(dest || this.out);
    if (send) { const r = C.createGain(); r.gain.value = send; g.connect(r).connect(this.room); }
    s.start(t, offset * 0.8); s.stop(t + length + 0.03);
  }
  /** A tone with a falling pitch: the body of a gunshot, a thump, a click. */
  tone(t, { type = 'sine', from, to, level, length, dest, send = 0 }) {
    const C = this.ctx, o = C.createOscillator(), g = C.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    o.connect(g).connect(dest || this.out);
    if (send) { const r = C.createGain(); r.gain.value = send; g.connect(r).connect(this.room); }
    o.start(t); o.stop(t + length + 0.03);
  }

  /**
   * A gunshot. `kind` is a weapon id (or 'boom'); `volume` is 0..1 and already includes distance, so far-off shots are
   * quieter and duller. Every shot gets slightly different pitch and crack so a long burst does not sound like a loop.
   */
  gunshot(kind = 'pistol', volume = 1) {
    if (!this.ctx || volume <= 0.02) return;
    const C = this.ctx, t = C.currentTime + 0.002, G = GUNS[kind] || GUNS.pistol;
    const v = Math.min(1, volume) * GUN_VOLUME, far = 1 - Math.min(1, volume), jitter = 0.94 + Math.random() * 0.12, p = G.pitch * jitter;
    const dull = C.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 16000 - far * 11000; // distance takes the highs away first
    dull.connect(this.out);
    const send = (G.echo * (0.45 + far * 0.9)) * 0.55; // far shots are mostly echo
    const [hp, cl, cLen] = G.crack, [b0, b1, bl, bLen] = G.boom, [tp, tl, tLen] = G.tail;
    this.burst(t, { type: 'highpass', freq: hp * jitter, level: cl * v, length: cLen, q: 0.9, dest: dull, send });
    this.tone(t, { type: 'sine', from: b0 * p, to: b1 * p, level: bl * v, length: bLen, dest: dull, send });
    this.burst(t, { type: 'lowpass', freq: 900 * p, to: 140, level: 0.35 * v * (bl + 0.3), length: bLen * 1.2, dest: dull, send });
    this.burst(t + 0.012, { type: 'lowpass', freq: tp * jitter, to: tp * 0.18, level: tl * v, length: tLen, q: 0.5, dest: dull, send: send * 1.3 });
    if (kind === 'shotgun' || kind === 'sniper' || kind === 'boom') this.tone(t, { type: 'triangle', from: 70 * p, to: 28, level: 0.28 * v, length: 0.5, dest: dull, send });
  }

  /** Reloading: magazine out, in, and the slide / bolt / pump, shaped per weapon. `duration` is how long the reload lasts. */
  reload(kind = 'pistol', duration = 1.5) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const click = (at, f = 1900, level = 0.11, len = 0.035) => this.burst(t + at, { type: 'bandpass', freq: f, level, length: len, q: 4, to: f * 0.7 });
    const clunk = (at, f = 260, level = 0.2) => this.tone(t + at, { type: 'triangle', from: f, to: f * 0.5, level, length: 0.07 });
    const d = Math.max(0.6, duration);
    if (kind === 'shotgun') { // shells go in one by one, then the pump
      const n = 4; for (let i = 0; i < n; i++) { click(0.1 + (i * (d - 0.9)) / n, 1500, 0.1); clunk(0.12 + (i * (d - 0.9)) / n, 210, 0.12); }
      clunk(d - 0.5, 170, 0.22); click(d - 0.5, 1200, 0.16, 0.06); clunk(d - 0.22, 150, 0.24); click(d - 0.2, 1000, 0.14, 0.06);
    } else if (kind === 'revolver') { // cylinder out, rounds in, cylinder shut
      click(0.1, 1400, 0.1, 0.05); for (let i = 0; i < 3; i++) click(0.35 + i * 0.22, 2100 - i * 150, 0.07, 0.025);
      clunk(d - 0.3, 220, 0.2); click(d - 0.3, 1700, 0.13, 0.05);
    } else if (kind === 'sniper') { // magazine, then a long bolt
      clunk(0.15, 280, 0.16); click(0.2, 1800, 0.1); clunk(d * 0.55, 300, 0.2); click(d * 0.55, 1900, 0.12);
      click(d - 0.7, 1300, 0.12, 0.08); clunk(d - 0.55, 190, 0.2); click(d - 0.3, 1100, 0.12, 0.07); clunk(d - 0.2, 220, 0.22);
    } else { // pistol, Tommy gun and AK: magazine out, magazine in, slide or bolt
      clunk(0.12, 300, 0.14); click(0.14, 1800, 0.09); clunk(d * 0.58, 330, 0.22); click(d * 0.58, 2100, 0.12);
      const bolt = kind === 'pistol' ? 1500 : 1200; click(d - 0.28, bolt, 0.15, 0.06); clunk(d - 0.22, 230, 0.2); click(d - 0.12, bolt * 1.3, 0.1, 0.03);
    }
  }
  /** Swapping to another gun: a short handling rattle. */
  draw() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, { type: 'bandpass', freq: 1500, level: 0.09, length: 0.05, q: 3, to: 900 });
    this.tone(t + 0.04, { type: 'triangle', from: 240, to: 140, level: 0.12, length: 0.07 });
  }
  /** A punch: a dull thud. */
  punch(hit) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, { type: 'lowpass', freq: hit ? 900 : 1800, to: 200, level: hit ? 0.35 : 0.1, length: hit ? 0.1 : 0.08, q: 0.6 });
    if (hit) this.tone(t, { type: 'sine', from: 140, to: 60, level: 0.3, length: 0.1 });
  }

  /** A bright two-note chime: a wanted star was added. */
  ding() {
    if (!this.ctx) return;
    const C = this.ctx, t = C.currentTime;
    for (const [freq, delay] of [[880, 0], [1320, 0.09]]) {
      const o = C.createOscillator(), g = C.createGain(); o.type = 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t + delay); g.gain.exponentialRampToValueAtTime(0.16, t + delay + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.35);
      o.connect(g).connect(this.out); o.start(t + delay); o.stop(t + delay + 0.4);
    }
  }
  /** A short tick when a shot lands; sharper for a headshot. */
  tick(head) {
    if (!this.ctx) return;
    const C = this.ctx, t = C.currentTime, o = C.createOscillator(), g = C.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(head ? 2600 : 1500, t); o.frequency.exponentialRampToValueAtTime(head ? 1400 : 900, t + 0.05);
    g.gain.setValueAtTime(head ? 0.12 : 0.07, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.08);
  }
  /** The dry click of an empty gun. */
  click() {
    if (!this.ctx) return;
    const C = this.ctx, t = C.currentTime, o = C.createOscillator(), g = C.createGain();
    o.type = 'square'; o.frequency.value = 420; g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.05);
  }
  /** A cash register: coins and a bell, for buying in the gun shop. */
  coin() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, { type: 'triangle', from: 1568, to: 1560, level: 0.12, length: 0.22 });
    this.tone(t + 0.07, { type: 'triangle', from: 2093, to: 2080, level: 0.1, length: 0.3 });
    this.burst(t, { type: 'bandpass', freq: 5200, level: 0.05, length: 0.05, q: 6 });
  }
  crash(strength) {
    if (!this.ctx) return;
    const C = this.ctx, s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = 700;
    g.gain.setValueAtTime(Math.min(0.6, strength * 0.03), C.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, C.currentTime + 0.4);
    s.connect(f).connect(g).connect(this.out); s.start(); s.stop(C.currentTime + 0.5);
  }
  /** Night is quieter in the street: the murmur follows the time of day. */
  setNight(k) { if (this.murmur) this.murmur.gain.setTargetAtTime(0.06 - 0.03 * k, this.ctx.currentTime, 1); }
}
