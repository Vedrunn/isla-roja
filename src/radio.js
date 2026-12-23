// The car radio: in a car (not on a motorbike, not in the tank) T, or D-pad right, turns the dial. Four music stations and Radio Minuto,
// which gives the time and the news; fires and downpours break into any station. The music is synthesized here from the songs of
// radiosongs.js and the patterns of radiomusic.js; the words come from radionews.js, shown on screen and spoken from the recordings in
// assets/audio/radio (neural voices, made by tools/radio/voices.py), through the same little speaker as the music.
import { STATIONS, stationAfter } from './radiomusic.js';
import { songEvents } from './radiosongs.js';
import { Newsroom, IDENTS, songIntro, clipName } from './radionews.js';
import { quarterAt, hudName } from './districts.js';

const KEY = 'isla.radio2';  // (2: everybody starts on Radio Sesenta once)
const AHEAD = 0.3;      // s: notes are booked this far ahead, so a slow frame leaves no hole
const LEVEL = 0.5;      // the whole radio sits under the engine and the guns
const BULLETIN = 22;    // s between Radio Minuto's bulletins
const VOICE = 'assets/audio/radio/';
const CSS = `#radio{position:fixed;left:50%;bottom:24%;transform:translateX(-50%);max-width:min(640px,80vw);text-align:center;pointer-events:none;z-index:5;
  font:15px/1.4 Georgia,serif;color:#efe3c6;text-shadow:0 1px 3px #000,0 0 8px rgba(0,0,0,.7);opacity:0;transition:opacity .4s}
#radio.on{opacity:1}#radio b{display:block;font:600 13px/1.6 system-ui,sans-serif;letter-spacing:.18em;color:#d8b46a}.hud-off #radio{display:none}`;

export class Radio {
  constructor(G) {
    this.g = G; this.news = new Newsroom();
    let saved = null; try { saved = localStorage.getItem(KEY); } catch { /* no storage: the first station */ }
    this.id = STATIONS.some((s) => s.id === saved) ? saved : 'sesenta';
    this.song = 0;
    this.clips = new Map(); this.voices = []; this.turnNo = 0; // recordings fetched, those sounding, and which speech is current
    this.on = false;          // playing now: in a car with a radio, a station chosen
    this.inCar = false; this.step = 0; this.next = 0; this.nextBulletin = 0; this.quietUntil = 0; this.hideAt = 0; this.look = 0;
    if (typeof document !== 'undefined') {
      const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
      this.el = document.createElement('div'); this.el.id = 'radio'; this.el.setAttribute('aria-live', 'polite'); document.body.append(this.el);
    }
  }

  /** A car with a radio: not a motorbike, not the tank; not while dying. */
  get car() { const c = this.g.player?.inCar; return c && !c.spec.bike && c.model !== 'tank' && !this.g.dying && c.health > 0 ? c : null; }

  /** Each frame of play; `turn`: the radio key was pressed; `skip`: the next-song key. */
  update(turn, skip) {
    const S = this.g.sound, C = S?.ctx, car = this.car, now = performance.now() / 1000;
    if (now - this.look > 0.5) { this.look = now; this.watch(now); }
    if (car && turn) { this.id = stationAfter(this.id); try { localStorage.setItem(KEY, this.id); } catch { /* not kept */ } this.tune(now); }
    else if (car && !this.inCar && this.id !== 'off') this.tune(now);
    else if (car && skip) this.nextSong(now);
    this.inCar = !!car;
    const st = STATIONS.find((s) => s.id === this.id), on = !!car && !!(st.play || st.songs);
    if (this.on && !on) this.stop();
    this.on = on;
    if (this.el && now > this.hideAt) this.el.classList.remove('on');
    if (!on) return;
    const fresh = now > this.quietUntil ? this.news.breaking(now) : null;
    if (fresh) this.say('NEWS FLASH', [fresh], now);
    else if (st.id === 'news' && now > this.nextBulletin) this.say(st.name, this.news.bulletin(this.state()), now);
    if (!C || !this.wire()) return;
    const t = C.currentTime;
    this.level.gain.setTargetAtTime(LEVEL, t, 0.08);
    this.music.gain.setTargetAtTime(now < this.quietUntil ? 0.22 : 1, t, 0.15); // (the music ducks under the newsreader)
    if (this.next < t) this.next = t + 0.05;
    while (this.next < t + AHEAD) this.tick(st, now);
  }

  /** Books one step of the station's music at this.next. */
  tick(st, now) {
    let song = st.songs?.[this.song % st.songs.length];
    if (song && this.step >= song.length) { // the next record: a breath, its name, and off it goes
      this.song++; this.step = 0; this.next += 1.4; song = st.songs[this.song % st.songs.length];
      if (now > this.quietUntil) { this.show(st.name, `♪ ${song.title}`, now, 4); this.speak([songIntro(song.title)]); }
    }
    const events = song ? songEvents(song, this.step) : st.play(this.step % 16, Math.floor(this.step / 16));
    for (const e of events) this.note(e, this.next + (e.at || 0));
    this.next += song ? 60 / song.bpm / song.div : 60 / st.bpm / 4; this.step++;
  }

  /** What the newsroom sees. */
  state() {
    const G = this.g, P = G.playerPos();
    const fire = G.cars.find((c) => c._fire && Math.hypot(c.x - P.x, c.z - P.z) < 90) || null;
    return { rain: G.gfx?.weather?.rain || 0, quarter: hudName(quarterAt(P.x, P.z)), fire, time: G.clock.text };
  }
  watch(now) { this.news.watch(this.state(), now); }

  /** The dial has moved, or the player has got in: the station's name, a crackle, and the new station from its first bar. */
  tune(now) {
    const st = STATIONS.find((s) => s.id === this.id);
    this.hush();
    if (st.songs) this.song = Math.floor(Math.random() * st.songs.length); // tune in on any of the records
    this.show(st.name, st.songs ? `${st.tag} · ♪ ${st.songs[this.song].title}` : st.tag, now, st.songs ? 4 : 2.6);
    this.step = 0; this.next = 0; this.nextBulletin = now + 6; this.quietUntil = now + 1.2;
    if (this.g.sound?.ctx && this.wire()) this.static(this.g.sound.ctx.currentTime, 0.28);
    const hello = st.songs ? songIntro(st.songs[this.song].title) : IDENTS[st.id];
    if (hello) this.speak([hello]);
  }

  /** The next record, at once (only Radio Sesenta plays records). */
  nextSong(now) {
    const st = STATIONS.find((s) => s.id === this.id); if (!st.songs) return;
    this.hush(); this.song = (this.song + 1) % st.songs.length; this.step = 0; this.next = 0; this.quietUntil = 0;
    this.show(st.name, `♪ ${st.songs[this.song].title}`, now, 4);
    if (this.g.sound?.ctx && this.wire()) { this.level.gain.cancelScheduledValues(0); this.music.disconnect(); this.music = this.g.sound.ctx.createGain(); this.music.connect(this.in); this.echoOut.disconnect(); this.echoOut.connect(this.music); this.static(this.g.sound.ctx.currentTime, 0.14); }
    this.speak([songIntro(st.songs[this.song].title)]);
  }

  say(head, lines, now) {
    const text = lines.join(' '), secs = Math.min(11, 3 + text.length / 16);
    this.show(head, text, now, secs);
    this.quietUntil = now + secs; this.nextBulletin = now + BULLETIN;
    this.speak(lines);
  }

  show(head, text, now, secs) {
    if (!this.el) return;
    const b = document.createElement('b'); b.textContent = head;
    this.el.replaceChildren(b, text); this.el.classList.add('on'); this.hideAt = now + secs;
  }

  /** A line's recording, fetched and decoded once; null if there is none (the words are still shown). */
  clip(line) {
    let p = this.clips.get(line);
    if (!p) {
      p = fetch(`${VOICE}${clipName(line)}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
        .then((bytes) => this.g.sound.ctx.decodeAudioData(bytes)).catch(() => { this.clips.delete(line); return null; });
      this.clips.set(line, p);
    }
    return p;
  }

  /** The lines, one after another, over the music (which stays ducked until the last is done). Whatever was being said stops. */
  async speak(lines) {
    this.hush();
    if (!this.g.sound?.ctx || !this.wire()) return;
    const turn = this.turnNo, buffers = await Promise.all(lines.map((line) => this.clip(line)));
    if (turn !== this.turnNo || !this.on) return; // (the dial has moved on while it was coming)
    const C = this.g.sound.ctx, now = performance.now() / 1000;
    let at = C.currentTime + 0.3;
    for (const buffer of buffers) {
      if (!buffer) continue;
      const s = C.createBufferSource(); s.buffer = buffer; s.connect(this.mic); s.start(at); this.voices.push(s);
      at += buffer.duration + 0.2;
    }
    if (!this.voices.length) return;
    const until = now + at - C.currentTime;
    this.quietUntil = Math.max(this.quietUntil, until); this.hideAt = Math.max(this.hideAt, until);
    this.el?.classList.add('on');
  }
  hush() {
    this.turnNo++;
    for (const s of this.voices) s.stop();
    this.voices = [];
  }

  stop() {
    this.hush(); this.quietUntil = 0;
    this.el?.classList.remove('on');
    if (this.level) this.level.gain.setTargetAtTime(0, this.g.sound.ctx.currentTime, 0.04);
  }
  /** Play has stopped (pause, map, a menu): silence until update is called again. */
  pause() { if (!this.on) return; this.stop(); this.on = false; }

  // ---------------------------------------------------------------- the sound
  /** The radio's own chain into the mixer (made once): a car speaker, without the deepest bass or the top, and the studio's echo. */
  wire() {
    if (this.in) return true;
    const S = this.g.sound, C = S.ctx; if (!C || !S.bus?.radio) return false;
    this.in = C.createGain(); this.music = C.createGain(); this.music.connect(this.in);
    const lo = C.createBiquadFilter(); lo.type = 'highpass'; lo.frequency.value = 80;
    const hi = C.createBiquadFilter(); hi.type = 'lowpass'; hi.frequency.value = 7000;
    this.level = C.createGain(); this.level.gain.value = 0;
    this.in.connect(lo).connect(hi).connect(this.level).connect(S.bus.radio);
    // the echo: a second and a bit of fading noise, what a sixties studio's chamber does to a sound
    const n = Math.floor(C.sampleRate * 1.3), ir = C.createBuffer(2, n, C.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; }
    const room = C.createConvolver(); room.buffer = ir;
    this.echo = C.createGain(); this.echo.gain.value = 0.5; this.echo.connect(room).connect(this.music); this.echoOut = room;
    this.strings = new Map();
    // the announcer's microphone: the chest tones off, the level evened out, as a broadcast is
    this.mic = C.createGain(); this.mic.gain.value = 1.5;
    const thin = C.createBiquadFilter(); thin.type = 'highpass'; thin.frequency.value = 150;
    const near = C.createBiquadFilter(); near.type = 'peaking'; near.frequency.value = 2600; near.gain.value = 3;
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3;
    this.mic.connect(thin).connect(near).connect(comp).connect(this.in);
    return true;
  }

  /** A gain that rises, then dies away; `hold`: keeps its level until the end instead (winds, organ, voices). `wet`: how much of it goes to the echo. */
  env(t, v, len, attack = 0.004, dest = this.music, hold = false, wet = 0) {
    const C = this.g.sound.ctx, g = C.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + attack);
    if (hold) g.gain.setValueAtTime(v, t + Math.max(attack, len * 0.85));
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + len);
    g.connect(dest);
    if (wet) { const w = C.createGain(); w.gain.value = wet; g.connect(w).connect(this.echo); }
    return g;
  }

  tone(t, { type = 'sine', f, to = f, len, v, attack, dest, filter, vibrato = 0, hold, wet }) {
    const C = this.g.sound.ctx, o = C.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len);
    let tail = o;
    if (filter) { const b = C.createBiquadFilter(); b.type = filter[0]; b.frequency.setValueAtTime(filter[1], t); b.frequency.exponentialRampToValueAtTime(filter[2], t + len); b.Q.value = filter[3] || 0.7; tail.connect(b); tail = b; }
    if (vibrato) { const l = C.createOscillator(), a = C.createGain(); l.frequency.value = 5.6; a.gain.value = f * vibrato; l.connect(a).connect(o.frequency); l.start(t + 0.12); l.stop(t + len + 0.1); }
    tail.connect(this.env(t, v, len, attack, dest, hold, wet)); o.start(t); o.stop(t + len + 0.1);
  }

  hit(t, { type = 'highpass', f, q = 1, len, v, dest, wet }) {
    const C = this.g.sound.ctx, s = C.createBufferSource(), b = C.createBiquadFilter();
    s.buffer = this.g.sound.noise; b.type = type; b.frequency.value = f; b.Q.value = q;
    s.connect(b).connect(this.env(t, v, len, 0.002, dest, false, wet)); s.start(t, Math.random()); s.stop(t + len + 0.05);
  }

  /** A plucked string (Karplus and Strong: a burst of noise going round a delay one period long), made once for each pitch. `soft`: a duller pick. */
  pluck(t, f, len, v, { soft = 0.2, wet = 0, filter } = {}) {
    const C = this.g.sound.ctx, rate = C.sampleRate, period = Math.max(2, Math.round(rate / f - 0.5)), key = `${period},${soft}`;
    let buf = this.strings.get(key);
    if (!buf) {
      buf = C.createBuffer(1, Math.floor(rate * 1.8), rate);
      const d = buf.getChannelData(0); let prev = 0, sum = 0;
      for (let i = 0; i < period; i++) { prev += (Math.random() * 2 - 1 - prev) * (1 - soft); d[i] = prev; sum += prev; }
      for (let i = 0; i < period; i++) d[i] -= sum / period;
      const keep = Math.min(0.9995, 0.996 + 2 / rate * period);
      for (let i = period; i < d.length; i++) d[i] = keep * 0.5 * (d[i - period] + d[i - period + 1]);
      this.strings.set(key, buf);
    }
    const s = C.createBufferSource(); s.buffer = buf; s.playbackRate.value = f * (period + 0.5) / rate; // (the delay is a whole number of samples: the rest of the tuning is here)
    let tail = s;
    if (filter) { const b = C.createBiquadFilter(); b.type = filter[0]; b.frequency.value = filter[1]; b.Q.value = filter[2] || 0.7; tail.connect(b); tail = b; }
    tail.connect(this.env(t, v, len, 0.002, this.music, true, wet)); s.start(t); s.stop(t + Math.min(1.75, len + 0.08));
  }

  /** The hiss and whistle between two stations. */
  static(t, len) {
    this.hit(t, { type: 'bandpass', f: 1800, q: 0.6, len, v: 0.5, dest: this.in });
    this.tone(t, { f: 2600, to: 600, len: len * 0.8, v: 0.08, dest: this.in });
  }

  note(e, t) {
    const { i, f, len = 0.2, v } = e;
    switch (i) {
      case 'bass': this.tone(t, { type: 'triangle', f, len, v: v * 0.9 }); this.tone(t, { f: f * 2, len: len * 0.5, v: v * 0.25 }); break;
      case 'ebass': this.tone(t, { type: 'triangle', f, len, v, hold: true }); this.tone(t, { type: 'sawtooth', f, len: len * 0.6, v: v * 0.3, filter: ['lowpass', 900, 200] }); break;
      case 'tres': this.pluck(t, f, len * 2.5, v * 0.8, { soft: 0.05, wet: 0.15 }); this.pluck(t + 0.006, f * 1.004, len * 2.5, v * 0.5, { soft: 0.05 }); break;
      case 'guitar': this.pluck(t, f, len * 1.6, v * 1.1, { soft: 0.55, wet: 0.25 }); break;
      case 'rhythm': this.pluck(t, f, len, v * 1.3, { soft: 0.25, wet: 0.2 }); break;
      case 'surf': this.pluck(t, f, len, v * 1.2, { soft: 0.02, wet: 0.7, filter: ['peaking', 2200, 0.8] }); this.tone(t, { type: 'sawtooth', f: f * 1.003, len, v: v * 0.16, filter: ['lowpass', 3000, 1200], wet: 0.4 }); break;
      case 'piano': this.tone(t, { type: 'triangle', f, len: len * 1.5, v, wet: 0.2 }); this.tone(t, { f: f * 2.001, len, v: v * 0.35 }); this.tone(t, { f: f * 3.003, len: len * 0.4, v: v * 0.15 }); break;
      case 'organ': this.tone(t, { type: 'square', f, len, v: v * 0.5, attack: 0.012, vibrato: 0.012, hold: true, filter: ['lowpass', 2600, 2600], wet: 0.3 }); this.tone(t, { f: f * 2, len, v: v * 0.45, attack: 0.012, vibrato: 0.012, hold: true }); this.tone(t, { f: f / 2, len, v: v * 0.3, hold: true }); break;
      case 'sax': for (const d of [1, 0.995]) this.tone(t, { type: 'sawtooth', f: f * d, len, v: v * 0.45, attack: 0.025, vibrato: 0.014, hold: true, filter: ['lowpass', 900, 2000, 3], wet: 0.25 }); break;
      case 'brass': for (const d of [1, 1.006, 0.5]) this.tone(t, { type: 'sawtooth', f: f * d, len, v: v * (d < 1 ? 0.25 : 0.4), attack: 0.02, vibrato: 0.008, hold: true, filter: ['lowpass', 700, 3200, 1.5], wet: 0.25 }); break;
      case 'trumpet': this.tone(t, { type: 'sawtooth', f, len, v: v * 0.55, attack: 0.03, vibrato: 0.012, filter: ['lowpass', 1200, 2600, 2], wet: 0.3 }); break;
      case 'croon': this.tone(t, { type: 'triangle', f, len, v, attack: 0.07, vibrato: 0.018, hold: true, wet: 0.5 }); this.tone(t, { f: f * 2, len, v: v * 0.18, attack: 0.12, vibrato: 0.018, hold: true }); break;
      case 'ooh': for (const d of [1, 1.004]) this.tone(t, { type: 'sawtooth', f: f * d, len, v: v * 0.6, attack: 0.12, vibrato: 0.012, hold: true, filter: ['bandpass', 600, 700, 3], wet: 0.6 }); break;
      case 'voice': for (const [form, k] of [[700, 1], [1150, 0.6]]) this.tone(t, { type: 'sawtooth', f, len, v: v * k, attack: 0.04, vibrato: 0.015, filter: ['bandpass', form, form, 6], wet: 0.35 }); break;
      case 'kick': this.tone(t, { f: 150, to: 45, len: 0.16, v }); break;
      case 'snare': this.hit(t, { type: 'bandpass', f: 2200, q: 0.7, len: 0.13, v, wet: 0.25 }); this.tone(t, { type: 'triangle', f: 210, to: 150, len: 0.08, v: v * 0.5 }); break;
      case 'clap': for (const d of [0, 0.012, 0.024]) this.hit(t + d, { type: 'bandpass', f: 1300, q: 1.1, len: 0.06, v: v * 0.6, wet: 0.3 }); break;
      case 'hat': this.hit(t, { f: 7500, len: 0.035, v }); break;
      case 'tamb': this.hit(t, { type: 'bandpass', f: 8000, q: 2, len: 0.09, v }); break;
      case 'crash': this.hit(t, { f: 4500, len: 1.1, v, wet: 0.2 }); break;
      case 'cowbell': for (const hz of [560, 845]) this.tone(t, { type: 'square', f: hz, len: 0.11, v: v * 0.4, filter: ['bandpass', 800, 800, 2] }); break;
      case 'clave': this.tone(t, { f: 2450, len: 0.05, v: v * 0.6, wet: 0.2 }); break;
      case 'stick': this.tone(t, { type: 'square', f: 1150, len: 0.025, v: v * 0.3 }); break;
      case 'conga': case 'bongo': this.tone(t, { f: f * 1.5, to: f, len, v, wet: 0.15 }); this.hit(t, { type: 'bandpass', f: f * 6, q: 1.2, len: 0.02, v: v * 0.5 }); break;
      case 'slap': this.hit(t, { type: 'bandpass', f: 1400, q: 1.5, len: 0.07, v }); break;
      case 'maraca': this.hit(t, { f: 6500, len: 0.05, v }); break;
      case 'tick': this.hit(t, { type: 'bandpass', f: 3200, q: 4, len: 0.018, v }); break;
      case 'pip': this.tone(t, { f, len, v }); break;
    }
  }
}
