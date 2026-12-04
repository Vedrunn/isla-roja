// Voices for Isla Roja. Real speech, no audio files needed:
//
//   speech    the browser's own text-to-speech voices (Web Speech API). Every speaker gets a voice of their own, picked from the ones
//             installed on the player's computer, with its own pitch and speed; lines in Spanish use a Spanish voice when there is one.
//   radio     a squelch "kshh" at the start and the end of a radio transmission, so it sounds like a walkie-talkie being keyed.
//   morse     a line can be sent as beeps instead (encrypted comms), through a small AM-radio filter.
//   clips     give a line `clip: 'audio/handler_01.ogg'` and the recording is played instead of the text-to-speech, through the same
//             radio filter (band-pass and soft-clip distortion). Without the file, the text-to-speech is used.
//
// The sound effects here end in the game's master output (Sound.out), so the K key (mute) silences them. The speech itself is played
// by the browser, so it follows K by being skipped (and cut off) whenever the game is muted. `Voice.level` is the separate voice volume
// (0..1, the Dialogue slider of the settings; V steps it through OFF · LOW · MEDIUM · HIGH), kept by prefs.js.
import { clamp } from './util.js';

export const STEPS = ['OFF', 'LOW', 'MEDIUM', 'HIGH'];
const LEVELS = [0, 0.4, 0.75, 1];
const MORSE = { a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.' };

const hasSpeech = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
const SPANISH = /[¡¿ñáéíóú]|\b(dios|alto|corran|cuidado|fuego|disparos|pistola|policía|animal|cúbranse)\b/i;
const softClip = (k) => { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i * 2) / n - 1; c[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); } return c; };

/** When each character of `text` is reached, in seconds from the start, at `cps` characters a second (pauses after punctuation). */
export function timeline(text, cps) {
  const times = new Array(text.length), step = 1 / cps; let t = 0;
  for (let i = 0; i < text.length; i++) {
    times[i] = t;
    const ch = text[i];
    t += step * (ch === ',' || ch === ';' ? 4 : '.!?:'.includes(ch) ? 7 : ch === '—' || ch === '-' ? 2 : 1);
  }
  return { times, duration: t };
}

export class Voice {
  /** `sound` is the game's Sound object: it supplies the AudioContext (`ctx`), the master gain (`out`) and a white-noise buffer (`noise`). */
  constructor(sound) {
    this.s = sound; this.chain = null; this.lastClick = -1; this.clips = new Map(); this.level = 0.75; this.list = []; this.speaking = 0;
    if (hasSpeech()) {
      const load = () => { this.list = speechSynthesis.getVoices(); };
      load(); speechSynthesis.addEventListener?.('voiceschanged', load);
    }
  }
  get ctx() { return this.s.ctx; }
  get on() { return this.level > 0; }
  /** The nearest of the four steps (OFF · LOW · MEDIUM · HIGH) to the level. */
  get step() { let b = 0; LEVELS.forEach((l, i) => { if (Math.abs(l - this.level) < Math.abs(LEVELS[b] - this.level)) b = i; }); return b; }
  /** Can anything be heard? Not when the voice is off, the game is muted (K) or has no sound at all (?mute). */
  get audible() { return this.on && !!this.s.ctx && !!this.s.out && this.s.out.gain.value > 0; }
  setStep(n) {
    this.setLevel(LEVELS[((n % LEVELS.length) + LEVELS.length) % LEVELS.length]);
    return this.step;
  }
  /** The dialogue volume, 0..1. */
  setLevel(v) {
    this.level = clamp(v, 0, 1);
    if (this.chain) this.chain.master.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.03);
    if (!this.on) this.cancel();
  }
  cycle() { return this.setStep(this.step + 1); }

  /** The radio chain (an AM set's narrow band, a little overdrive), made when first needed: the AudioContext only exists after the first key press. */
  build() {
    if (this.chain) return this.chain;
    const C = this.ctx; if (!C || !this.s.out) return null;
    const node = (type, freq, q = 0.7) => { const f = C.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };
    const master = C.createGain(); master.gain.value = this.level; master.connect(this.s.out);
    const radio = C.createGain(), drive = C.createGain(), shaper = C.createWaveShaper(), post = C.createGain();
    drive.gain.value = 2.8; shaper.curve = softClip(12); shaper.oversample = '2x'; post.gain.value = 0.3;
    const hp = node('highpass', 420), bp = node('bandpass', 1650, 0.6), lp = node('lowpass', 3300, 0.9);
    radio.connect(hp); hp.connect(bp); bp.connect(lp); lp.connect(drive); drive.connect(shaper); shaper.connect(post); post.connect(master);
    return (this.chain = { master, radio });
  }
  /** A gain stage for one transmission, so that it can be cut off (pause, or a more urgent line cutting in). */
  bus(seconds) {
    const b = this.ctx.createGain(); b.connect(this.build().radio);
    (this.tx ??= new Set()).add(b); setTimeout(() => { this.tx.delete(b); b.disconnect(); }, (seconds + 1.5) * 1000);
    return b;
  }
  /** Silence everything that is being said right now (speech, beeps, recordings). */
  cancel() {
    if (hasSpeech() && (this.speaking || speechSynthesis.speaking || speechSynthesis.pending)) { try { speechSynthesis.cancel(); } catch { /* fine */ } }
    this.speaking = 0;
    if (!this.tx || !this.ctx) return;
    const t = this.ctx.currentTime;
    for (const b of this.tx) { b.gain.cancelScheduledValues(t); b.gain.setTargetAtTime(0, t, 0.015); setTimeout(() => b.disconnect(), 250); }
    this.tx.clear();
  }

  /** A white-noise burst through a filter: the squelch of a radio, the clack of a typewriter key. */
  noiseBurst(t, { freq, q = 1, length, level }) {
    const C = this.ctx, noise = this.s.noise; if (!noise || !this.build()) return;
    const s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain();
    s.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    s.connect(f); f.connect(g); g.connect(this.chain.master); s.start(t, Math.random() * 1.5); s.stop(t + length + 0.03);
  }
  /** The break of the squelch when a radio is keyed (open) and released (close). */
  squelch(open) {
    if (!this.audible || !this.build()) return;
    this.noiseBurst(this.ctx.currentTime + 0.01, { freq: open ? 2600 : 2200, q: 0.5, length: open ? 0.07 : 0.12, level: open ? 0.2 : 0.18 });
  }
  /** A mechanical key / radio click. Throttled, so a fast burst of letters does not become a buzz. */
  click(loud = 1) {
    if (!this.audible || !this.build()) return;
    const now = this.ctx.currentTime; if (now - this.lastClick < 0.05) return;
    this.lastClick = now;
    this.noiseBurst(now, { freq: 1700 + Math.random() * 1700, q: 2.2, length: 0.022, level: 0.2 * loud });
  }

  // ---------------------------------------------------------------- real speech
  /** The installed voice for a speaker. `slot` (a number per speaker) spreads the speakers over the available voices. */
  voiceFor(lang, slot = 0) {
    const all = this.list.length ? this.list : (this.list = speechSynthesis.getVoices());
    const base = lang.slice(0, 2), mine = all.filter((v) => v.lang && v.lang.toLowerCase().startsWith(base));
    if (!mine.length) return null;
    const local = mine.filter((v) => v.localService); // local voices start at once and give word timing
    const pool = local.length >= 2 ? local : mine;
    return pool[slot % pool.length];
  }
  /**
   * Say `text` out loud. who: { slot, pitch, rate }. Returns false when speech is not available (then only the subtitle shows).
   * kind 'radio' adds the squelch. gain: 0..1, for far-away shouts. onend is called when the voice is done (or could not start).
   */
  talk(text, { slot = 0, pitch = 1, rate = 1, kind = 'radio', gain = 1, onend } = {}) {
    if (!hasSpeech() || !this.audible) return false;
    const u = new SpeechSynthesisUtterance(text.replace(/\s+/g, ' '));
    u.lang = SPANISH.test(text) ? 'es-ES' : 'en-US';
    const v = this.voiceFor(u.lang, slot); if (v) { u.voice = v; u.lang = v.lang; }
    u.pitch = clamp(pitch, 0.1, 2); u.rate = clamp(rate, 0.5, 1.6); u.volume = clamp(this.level * gain * (this.s.volume ?? 1), 0, 1); // (the browser plays speech itself: the master volume is applied here)
    const radio = kind === 'radio', id = ++this.speaking;
    let finished = false;
    const done = () => { if (finished) return; finished = true; this.speaking = Math.max(0, this.speaking - 1); if (radio) this.squelch(false); onend?.(); };
    u.onstart = () => { if (radio) this.squelch(true); };
    u.onend = done; u.onerror = done;
    try { speechSynthesis.speak(u); } catch { done(); return false; }
    setTimeout(done, Math.max(6000, text.length * 160)); // never leave a line waiting if the browser never reports the end
    return id > 0;
  }

  // ---------------------------------------------------------------- morse and recorded clips (optional)
  /** Send `text` as morse (the first few letters only: it is a flourish, not a transmission). Returns the length in seconds. */
  morse(text, { limit = 5, dot = 0.05, freq = 720 } = {}) {
    const C = this.ctx; if (!this.audible || !this.build()) return 0;
    const dest = this.bus(8), osc = C.createOscillator(), env = C.createGain();
    osc.type = 'sine'; osc.frequency.value = freq; env.gain.value = 0; osc.connect(env); env.connect(dest);
    let t = C.currentTime + 0.06; const t0 = t; let letters = 0;
    for (const ch of text.toLowerCase()) {
      const code = MORSE[ch]; if (!code) { t += dot * 3; continue; }
      if (++letters > limit) break;
      for (const sym of code) {
        const len = sym === '.' ? dot : dot * 3;
        env.gain.setTargetAtTime(0.5, t, 0.004); env.gain.setTargetAtTime(0, t + len, 0.004); t += len + dot;
      }
      t += dot * 2;
    }
    osc.start(t0); osc.stop(t + 0.1);
    return t - t0;
  }
  /** Fetch and decode a voice file ahead of time. Resolves to its length in seconds, or 0 when it is missing or cannot be decoded. */
  preload(url) {
    const have = this.clips.get(url); if (have) return have.then((b) => (b ? b.duration : 0));
    const C = this.ctx; if (!C) return Promise.resolve(0);
    const job = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing')))).then((a) => C.decodeAudioData(a)).catch(() => null);
    this.clips.set(url, job);
    return job.then((b) => (b ? b.duration : 0));
  }
  /** Play a preloaded recording through the radio filter, with the squelch. Returns its length (0: not available). */
  async clip(url, { gain = 1 } = {}) {
    if (!this.audible || !this.build()) return 0;
    await this.preload(url);
    const buf = await this.clips.get(url); if (!buf) return 0;
    const C = this.ctx, src = C.createBufferSource(), g = C.createGain();
    src.buffer = buf; g.gain.value = gain; src.connect(g); g.connect(this.bus(buf.duration)); src.start(C.currentTime + 0.06);
    this.squelch(true); setTimeout(() => this.squelch(false), buf.duration * 1000 + 100);
    return buf.duration;
  }
}
