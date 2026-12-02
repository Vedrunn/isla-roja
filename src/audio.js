// Tiny synthesized sound: engine, tyre screech, crash, siren. No assets.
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
    const ag = C.createGain(); ag.gain.value = 0.06; noiseSrc().connect(lp).connect(ag).connect(this.out);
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
  crash(strength) {
    if (!this.ctx) return;
    const C = this.ctx, s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain();
    s.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = 700;
    g.gain.setValueAtTime(Math.min(0.6, strength * 0.03), C.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, C.currentTime + 0.4);
    s.connect(f).connect(g).connect(this.out); s.start(); s.stop(C.currentTime + 0.5);
  }
}
