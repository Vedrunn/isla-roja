// The sound of the title scene: the evening on the hill over Havana, in layers.
//
//   ambience  the sea breeze (gusting with the grass you see), the leaves rustling, the surf on the Malecón far below, the city's hum
//             (quieter as the night goes on), the crickets once it is dark
//   effects   the helicopter's rotor (placed where it hangs), the sirens of the patrol cars as they cross the city (placed on them,
//             with the delay, the dullness and the echo of a kilometre of air and streets), a blast now and then (heard seconds after
//             it is seen), and the menu's own sounds
//
// Every layer is a recording if one is listed in assets/audio/menu/manifest.json (see the README there for what each file should
// be), and otherwise the game's own kind of sound: synthesized here from noise and oscillators (the game has no audio files at all;
// audio.js makes its guns the same way). The synthesized layers are honest stand-ins, not field recordings.
//
// It all runs through the game's mixer (audio.js Sound): the master volume, the K mute and the background mute apply. Two levels of
// its own: menu ambience and menu effects (prefs.js menuAmb, menuFx). Nothing starts before the first click or key (the browser's
// rule); it fades in, follows the evening, and fades out when the game starts.

const MANIFEST = new URL('../../assets/audio/menu/manifest.json', import.meta.url).href;
const SPEED_OF_SOUND = 343;

/**
 * The menu's own sounds, played into `dest`: 'hover' (a soft tick and a high glint), 'select' (a low thump under a bell), 'back' (a lower,
 * shorter thump) and 'tick' (a dry click, for a value that changes). The main menu plays them through its soundscape (MenuAudio.ui); the
 * settings screen plays the same ones, through the soundscape when it is up and through the game's UI bus otherwise (settingsmenu.js).
 */
export function uiTone(C, dest, kind, noiseBuf) {
  const t = C.currentTime + 0.005, out = C.createGain(); out.connect(dest);
  const gain = (v) => { const g = C.createGain(); g.gain.value = v; return g; };
  const tone = (f0, f1, len, lvl, type = 'sine') => {
    const o = C.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = gain(0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lvl, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05);
  };
  const click = (f, lvl, len = 0.025) => {
    const n = C.createBufferSource(); n.buffer = noiseBuf; const bp = C.createBiquadFilter(), g = gain(0);
    bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 2.5;
    g.gain.setValueAtTime(lvl, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); n.connect(bp).connect(g).connect(out); n.start(t, Math.random()); n.stop(t + len + 0.02);
  };
  if (kind === 'hover') { click(3800, 0.05, 0.02); tone(1760, 1700, 0.09, 0.012); }
  else if (kind === 'select') { tone(110, 52, 0.35, 0.22); click(2200, 0.08, 0.04); tone(880, 870, 0.9, 0.018); tone(1318, 1310, 0.7, 0.01); }
  else if (kind === 'back') { tone(92, 60, 0.25, 0.14); click(1600, 0.05, 0.03); }
  else if (kind === 'tick') { click(5200, 0.035, 0.012); }
  setTimeout(() => out.disconnect(), 1500);
}

export class MenuAudio {
  constructor(sound) {
    this.sound = sound; this.on = false; this.levels = { amb: 1, fx: 1 }; this.files = {}; this.buffers = {};
    this.sirens = []; this.timers = [];
    this.ready = fetch(MANIFEST).then((r) => (r.ok ? r.json() : {})).then((m) => { this.files = m.layers || {}; }).catch(() => { this.files = {}; });
  }

  /** Build the soundscape (call from a click or a key press: the AudioContext is made by Sound.init then). */
  async start() {
    const S = this.sound; if (this.on || !S.ctx) return;
    this.on = true;
    const C = (this.C = S.ctx);
    if (C.state === 'suspended') C.resume().catch(() => {});
    await this.ready;
    await this.loadFiles();
    if (!this.on) return;
    this.master = C.createGain(); this.master.gain.value = 0; this.master.connect(S.out);
    this.amb = C.createGain(); this.fx = C.createGain(); this.amb.connect(this.master); this.fx.connect(this.master);
    this.setLevels(this.levels.amb, this.levels.fx);
    this.noiseBuf = this.makeNoise(4, 'white'); this.brownBuf = this.makeNoise(6, 'brown');
    this.verb = this.makeVerb(); this.verbIn = C.createGain(); this.verbIn.connect(this.verb); const vOut = C.createGain(); vOut.gain.value = 0.55; this.verb.connect(vOut).connect(this.amb);
    this.listener();
    this.buildWind(); this.buildLeaves(); this.buildSurf(); this.buildCity(); this.buildCrickets(); this.buildHeli();
    this.built = true;
    // the fade in: three and a half seconds from silence
    const t = C.currentTime; this.master.gain.setValueAtTime(0, t); this.master.gain.linearRampToValueAtTime(1, t + 3.5);
  }

  setLevels(amb, fx) {
    this.levels = { amb, fx };
    if (!this.amb) return;
    const t = this.C.currentTime;
    this.amb.gain.setTargetAtTime(amb, t, 0.05); this.fx.gain.setTargetAtTime(fx, t, 0.05);
  }

  // ---------------------------------------------------------------- recordings, when there are any
  async loadFiles() {
    const C = this.C, jobs = [];
    for (const [layer, list] of Object.entries(this.files)) {
      for (const name of [].concat(list)) {
        jobs.push(fetch(new URL(`../../assets/audio/menu/${name}`, import.meta.url).href).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(name))))
          .then((b) => C.decodeAudioData(b)).then((buf) => { (this.buffers[layer] ??= []).push(buf); })
          .catch((e) => console.warn('menu audio: could not load', name, e?.message || e)));
      }
    }
    await Promise.all(jobs);
  }
  /** A looping recording for a layer if there is one: the source node (already started), else null. */
  loop(layer, dest, gain = 1) {
    const b = this.buffers[layer]?.[0]; if (!b) return null;
    const s = this.C.createBufferSource(); s.buffer = b; s.loop = true;
    const g = this.C.createGain(); g.gain.value = gain; s.connect(g).connect(dest);
    s.start(this.C.currentTime, Math.random() * b.duration);
    this.keep(s); return g;
  }

  // ---------------------------------------------------------------- building blocks
  keep(node) { (this.nodes ??= []).push(node); return node; }
  makeNoise(seconds, kind) {
    const C = this.C, n = Math.floor(C.sampleRate * seconds), b = C.createBuffer(2, n, C.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let last = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
      // fade the seam so the loop never clicks
      const f = Math.floor(C.sampleRate * 0.05); for (let i = 0; i < f; i++) { const k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; }
    }
    return b;
  }
  noise(kind = 'white', rate = 1) {
    const s = this.C.createBufferSource(); s.buffer = kind === 'brown' ? this.brownBuf : this.noiseBuf; s.loop = true; s.playbackRate.value = rate;
    s.start(this.C.currentTime, Math.random() * 3); return this.keep(s);
  }
  filter(type, f, q = 0.7) { const b = this.C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  gain(v = 1) { const g = this.C.createGain(); g.gain.value = v; return g; }
  /** A slow random envelope (0..1) as a looping buffer, to drive a gain: `rate` changes a second, `spiky` sharpens it. */
  envelope(seconds, rate, spiky = 1, floor = 0) {
    const C = this.C, sr = 200, n = Math.floor(seconds * sr), b = C.createBuffer(1, n, 3000), d = b.getChannelData(0); // (200 points a second, stored at the lowest rate a buffer may have and played slower)
    let v = 0.5, target = 0.5;
    for (let i = 0; i < n; i++) { if (Math.random() < rate / sr) target = Math.random(); v += (target - v) * 0.02; d[i] = floor + (1 - floor) * Math.pow(Math.max(0, v), spiky); }
    const f = 40; for (let i = 0; i < f; i++) { const k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; }
    const s = C.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = sr / 3000; s.start(); return this.keep(s);
  }
  /** A gain whose level is `base` + a looping envelope × `depth`. */
  modulated(base, env, depth) { const g = this.gain(base), k = this.gain(depth); env.connect(k).connect(g.gain); return g; }
  makeVerb() {
    // a big, dark space: a kilometre of streets and the bay. Noise that fades over three seconds and loses its top as it goes
    const C = this.C, sr = C.sampleRate, n = Math.floor(sr * 3.2), b = C.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < n; i++) { const t = i / sr, k = 0.35 + 0.6 * (1 - Math.exp(-t / 0.7)); lp += (Math.random() * 2 - 1 - lp) * (1 - k); d[i] = lp * Math.exp(-t * 2.1) * Math.min(1, t / 0.08); }
    }
    const v = C.createConvolver(); v.normalize = true; v.buffer = b; return v;
  }
  listener() {
    const L = this.C.listener;
    if (L.forwardX) { L.forwardX.value = 0; L.forwardY.value = 0; L.forwardZ.value = -1; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else L.setOrientation?.(0, 0, -1, 0, 1, 0);
  }
  panner() {
    const p = this.C.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'linear'; p.rolloffFactor = 0; p.refDistance = 1; p.maxDistance = 1e6;
    return p;
  }
  place(p, x, y, z) { if (p.positionX) { const t = this.C.currentTime; p.positionX.setTargetAtTime(x, t, 0.05); p.positionY.setTargetAtTime(y, t, 0.05); p.positionZ.setTargetAtTime(z, t, 0.05); } else p.setPosition(x, y, z); }

  // ---------------------------------------------------------------- the layers
  buildWind() {
    this.windG = this.gain(0); this.windG.connect(this.amb);
    if (!this.loop('wind', this.windG)) {
      const body = this.noise('white', 1), bp = this.filter('bandpass', 520, 0.55); body.connect(bp).connect(this.windG);
      const low = this.noise('brown', 1), lp = this.filter('lowpass', 160), lg = this.gain(0.6); low.connect(lp).connect(lg).connect(this.windG);
      this.windBp = bp;
      // a thin whistle that only comes up in the strongest gusts
      const wh = this.noise('white', 0.9), wbp = this.filter('bandpass', 1150, 9); this.whistle = this.gain(0); wh.connect(wbp).connect(this.whistle).connect(this.windG);
    }
  }
  buildLeaves() {
    this.leafG = this.gain(0); this.leafG.connect(this.amb);
    if (!this.loop('leaves', this.leafG)) {
      for (const [pan, f] of [[0.55, 3200], [-0.45, 2400]]) { // the banana leaves on the right, the palms on the left
        const n = this.noise('white', 1), hp = this.filter('highpass', f, 0.5), pk = this.filter('peaking', f * 1.6, 1); pk.gain.value = 5;
        const g = this.modulated(0.0, this.envelope(7, 9, 2.2), 1), st = this.C.createStereoPanner(); st.pan.value = pan;
        n.connect(hp).connect(pk).connect(g).connect(st).connect(this.leafG);
      }
    }
  }
  buildSurf() {
    this.surfG = this.gain(0); this.surfG.connect(this.amb);
    if (!this.loop('surf', this.surfG)) {
      // the sea is a kilometre and a half away and below: no hiss left, only the long low wash of the swell on the wall
      const n = this.noise('white', 1), lp = this.filter('lowpass', 520, 0.4), lp2 = this.filter('lowpass', 900, 0.3);
      const swell = this.modulated(0.18, this.envelope(43, 0.16, 1.6), 0.9);
      n.connect(lp).connect(lp2).connect(swell).connect(this.surfG);
      const roar = this.noise('brown', 1), rl = this.filter('lowpass', 240); roar.connect(rl).connect(this.gain(0.5)).connect(this.surfG);
    }
  }
  buildCity() {
    this.cityG = this.gain(0); this.cityG.connect(this.amb);
    if (!this.loop('city', this.cityG)) {
      const rumble = this.noise('brown', 1), lp = this.filter('lowpass', 210, 0.5); rumble.connect(lp).connect(this.modulated(0.6, this.envelope(31, 0.3, 1), 0.4)).connect(this.cityG);
      const murmur = this.noise('white', 1), bp = this.filter('bandpass', 620, 0.8), lp2 = this.filter('lowpass', 1100); murmur.connect(bp).connect(lp2).connect(this.modulated(0.05, this.envelope(23, 0.8, 1.4), 0.12)).connect(this.cityG);
    }
    // now and then a car horn far down in the streets (honk, a pause, sometimes a second one)
    const horn = () => {
      if (!this.on) return;
      this.timers.push(setTimeout(horn, 9000 + Math.random() * 16000));
      if (this.buffers.horn) return this.oneShot('horn', this.cityG, 0.5, Math.random() * 1.6 - 0.8);
      const C = this.C, t = C.currentTime + 0.05, f = 330 + Math.random() * 120, out = this.gain(0), lp = this.filter('lowpass', 900), st = C.createStereoPanner();
      st.pan.value = Math.random() * 1.6 - 0.8; out.connect(lp).connect(st).connect(this.cityG); lp.connect(this.verbIn);
      for (const k of [1, 1.26]) { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * k; o.connect(out); o.start(t); o.stop(t + 1.4); }
      const g = out.gain, two = Math.random() < 0.5;
      g.setValueAtTime(0, t); g.linearRampToValueAtTime(0.018, t + 0.02); g.setValueAtTime(0.018, t + 0.32); g.linearRampToValueAtTime(0, t + 0.36);
      if (two) { g.linearRampToValueAtTime(0.018, t + 0.52); g.setValueAtTime(0.018, t + 0.9); g.linearRampToValueAtTime(0, t + 0.95); }
    };
    this.timers.push(setTimeout(horn, 6000));
  }
  buildCrickets() {
    this.cricketG = this.gain(0); this.cricketG.connect(this.amb);
    if (this.loop('night', this.cricketG)) return;
    const C = this.C;
    // a few crickets, each its own pitch and rhythm: bursts of pulses (the wings rubbing), a pause, again
    for (const [f, rate, pan, lvl] of [[4650, 2.3, -0.6, 1], [4930, 3.1, 0.35, 0.8], [4380, 1.7, 0.75, 0.6], [5200, 2.7, -0.2, 0.45]]) {
      const sr = 4000, period = 1 / rate, n = Math.floor(sr * period * 7), b = C.createBuffer(1, n, sr), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) {
        const t = i / sr, inChirp = (t % period) < period * 0.36;
        const pulse = Math.max(0, Math.sin(t * Math.PI * 2 * 32)) ** 3;
        d[i] = inChirp ? pulse * (0.7 + 0.3 * Math.sin(t * 3)) : 0;
      }
      const env = C.createBufferSource(); env.buffer = b; env.loop = true; env.start(C.currentTime + Math.random()); this.keep(env);
      const o = C.createOscillator(); o.frequency.value = f; o.start(); this.keep(o);
      const g = this.gain(0), st = C.createStereoPanner(); st.pan.value = pan;
      env.connect(g.gain); o.connect(g).connect(this.gain(0.05 * lvl)).connect(st).connect(this.cricketG);
    }
  }
  buildHeli() {
    const C = this.C;
    this.heliPan = this.panner(); this.heliAir = this.filter('lowpass', 2400, 0.5); this.heliG = this.gain(0);
    this.heliG.connect(this.heliAir).connect(this.heliPan).connect(this.fx);
    const send = this.gain(0.25); this.heliAir.connect(send).connect(this.verbIn);
    if (this.loop('helicopter', this.heliG)) return;
    // the main rotor's blade slap: dark noise chopped ~11 times a second by a sharp pulse, and its low thump
    const n = this.noise('brown', 1), bp = this.filter('lowpass', 520, 0.9), chop = this.gain(0.0);
    const real = new Float32Array(24), imag = new Float32Array(24); for (let k = 1; k < 24; k++) real[k] = Math.exp(-k * 0.11); // a narrow pulse
    this.rotor = C.createOscillator(); this.rotor.setPeriodicWave(C.createPeriodicWave(real, imag, { disableNormalization: false })); this.rotor.frequency.value = 10.8;
    const depth = this.gain(0.9); this.rotor.connect(depth).connect(chop.gain); this.rotor.start(); this.keep(this.rotor);
    n.connect(bp).connect(chop).connect(this.gain(1.6)).connect(this.heliG);
    const thump = C.createOscillator(); thump.type = 'sine'; thump.frequency.value = 10.8 * 4; const tg = this.gain(0); thump.connect(tg).connect(this.gain(0.35)).connect(this.heliG);
    this.rotor.connect(this.gain(0.6)).connect(tg.gain); thump.start(); this.keep(thump);
    this.thump = thump;
    // the tail rotor's buzz and the turbine's whine, high and thin
    const tail = C.createOscillator(); tail.type = 'sawtooth'; tail.frequency.value = 61; const tl = this.filter('bandpass', 260, 1.2); tail.connect(tl).connect(this.gain(0.05)).connect(this.heliG); tail.start(); this.keep(tail);
    const wh = C.createOscillator(); wh.type = 'sine'; wh.frequency.value = 2310; wh.connect(this.gain(0.006)).connect(this.heliG); wh.start(); this.keep(wh);
    this.tail = tail; this.whine = wh;
  }

  // ---------------------------------------------------------------- sirens and blasts
  siren(car) {
    const C = this.C, s = { car, on: false, next: 6 + Math.random() * 30, t: 0, kind: Math.random() < 0.5 ? 'wail' : 'yelp' };
    s.pan = this.panner(); s.air = this.filter('lowpass', 1400, 0.4); s.g = this.gain(0);
    s.g.connect(s.air).connect(s.pan).connect(this.amb);
    s.send = this.gain(0.9); s.air.connect(s.send).connect(this.verbIn);
    const file = this.buffers.siren?.[this.sirens.length % (this.buffers.siren?.length || 1)];
    if (file) { const src = C.createBufferSource(); src.buffer = file; src.loop = true; src.connect(s.g); src.start(); s.src = src; this.keep(src); }
    else { s.o = C.createOscillator(); s.o.type = 'sawtooth'; const sh = this.filter('bandpass', 900, 0.9); s.o.connect(sh).connect(s.g); s.o.start(); this.keep(s.o); }
    this.sirens.push(s);
    return s;
  }
  /** A blast in the city at `pos`, `dist` metres away: it arrives dist / 343 seconds after the flash. */
  boom(pos, dist) {
    if (!this.on) return;
    const C = this.C, delay = dist / SPEED_OF_SOUND;
    const src = C.createBufferSource();
    src.buffer = this.buffers.explosion?.[Math.floor(Math.random() * this.buffers.explosion.length)] || this.sound.shotTakes('boom')[Math.floor(Math.random() * 3)];
    src.playbackRate.value = 0.55 + Math.random() * 0.1; // further and bigger than a grenade: slower, lower
    const lp = this.filter('lowpass', Math.max(260, 1400 - dist * 0.7), 0.5), p = this.panner(), g = this.gain(Math.min(1.2, 420 / dist));
    this.place(p, pos.x - this.cam.x, pos.y - this.cam.y, pos.z - this.cam.z);
    src.connect(lp).connect(g).connect(p).connect(this.fx); const send = this.gain(1.6); g.connect(send).connect(this.verbIn);
    src.start(C.currentTime + delay);
    src.onended = () => { src.disconnect(); lp.disconnect(); g.disconnect(); p.disconnect(); send.disconnect(); };
  }
  oneShot(layer, dest, gain = 1, pan = 0) {
    const list = this.buffers[layer]; if (!list?.length || !this.C) return;
    const s = this.C.createBufferSource(); s.buffer = list[Math.floor(Math.random() * list.length)];
    const g = this.gain(gain), st = this.C.createStereoPanner(); st.pan.value = pan;
    s.connect(g).connect(st).connect(dest); s.start(); s.onended = () => { s.disconnect(); g.disconnect(); st.disconnect(); };
  }

  // ---------------------------------------------------------------- the menu's own sounds
  ui(kind) {
    if (!this.on || !this.fx) return;
    if (this.buffers[`ui_${kind}`]) return this.oneShot(`ui_${kind}`, this.fx, 0.7);
    uiTone(this.C, this.fx, kind, this.noiseBuf);
  }

  // ---------------------------------------------------------------- every frame
  update(dt, src) {
    if (!this.on || !this.built) return;
    const C = this.C, t = C.currentTime, ev = src.evening, cam = (this.cam = src.camera.position);
    const L = C.listener;
    if (L.forwardX) { const m = src.camera.matrixWorld.elements; L.forwardX.setTargetAtTime(-m[8], t, 0.1); L.forwardY.setTargetAtTime(-m[9], t, 0.1); L.forwardZ.setTargetAtTime(-m[10], t, 0.1); }
    const g = src.gust, w = src.wind, night = ev.night;
    // the breeze rises and falls with the gusts you see in the grass; a little stronger at night, when the land cools
    this.windG.gain.setTargetAtTime(0.05 + 0.16 * g * g + 0.05 * w + 0.02 * night, t, 0.4);
    this.windBp?.frequency.setTargetAtTime(380 + 420 * g, t, 0.5);
    this.whistle?.gain.setTargetAtTime(Math.max(0, g - 0.75) * 0.05, t, 0.6);
    this.leafG.gain.setTargetAtTime(0.012 + 0.05 * g * g, t, 0.3);
    this.surfG.gain.setTargetAtTime(0.06 + 0.02 * night, t, 2);
    this.cityG.gain.setTargetAtTime(0.11 * (1 - 0.5 * night), t, 2);
    this.cricketG.gain.setTargetAtTime(0.85 * night * night, t, 2.5);
    // the helicopter: where it is, how far (louder and brighter near), the rotor's speed drifting a little as it holds its place
    const h = src.heli, hx = h.x - cam.x, hy = h.y - cam.y, hz = h.z - cam.z, hd = Math.hypot(hx, hy, hz);
    this.place(this.heliPan, hx, hy, hz);
    this.heliG.gain.setTargetAtTime(Math.min(0.7, 38 / hd) * (0.9 + 0.1 * Math.sin(t * 0.7)), t, 0.3);
    this.heliAir.frequency.setTargetAtTime(Math.max(600, 4200 - hd * 12), t, 0.3);
    if (this.rotor) { const f = 10.8 + Math.sin(t * 0.31) * 0.25; this.rotor.frequency.setTargetAtTime(f, t, 0.3); this.thump.frequency.setTargetAtTime(f * 4, t, 0.3); }
    // sirens: each patrol car turns its siren on for a while and off again; heard from where it is, late and dull with distance
    if (!this.sirens.length) for (const car of src.police) this.siren(car);
    for (const s of this.sirens) {
      s.next -= dt;
      if (s.next < 0) { s.on = !s.on; s.next = s.on ? 18 + Math.random() * 26 : 25 + Math.random() * 60; }
      const c = s.car, dx = c.x - cam.x, dy = c.y - cam.y, dz = c.z - cam.z, d = Math.hypot(dx, dy, dz);
      this.place(s.pan, dx, dy, dz);
      const radial = (c.vx * dx + c.vz * dz) / Math.max(d, 1);              // going away: positive
      s.t += dt;
      if (s.o) {
        const sweep = s.kind === 'wail' ? 0.5 + 0.5 * Math.sin((s.t * Math.PI * 2) / 4.6) : (s.t * 3.2) % 1;
        const f = (620 + 560 * sweep) * SPEED_OF_SOUND / (SPEED_OF_SOUND + radial);
        s.o.frequency.setTargetAtTime(f, t, 0.03);
      } else if (s.src) s.src.playbackRate.setTargetAtTime(SPEED_OF_SOUND / (SPEED_OF_SOUND + radial), t, 0.1);
      s.g.gain.setTargetAtTime(s.on ? Math.min(0.09, 70 / d) : 0, t, s.on ? 1.5 : 2.5);
      s.air.frequency.setTargetAtTime(Math.max(350, 2600 - d * 1.2), t, 0.5);
    }
  }

  /** Fade everything out over `seconds` and take the graph down. */
  stop(seconds = 1.2) {
    if (!this.on) return;
    this.on = false;
    for (const id of this.timers) clearTimeout(id);
    const C = this.C; if (!this.master) return;
    const t = C.currentTime; this.master.gain.cancelScheduledValues(t); this.master.gain.setValueAtTime(this.master.gain.value, t); this.master.gain.linearRampToValueAtTime(0, t + seconds);
    setTimeout(() => {
      for (const n of this.nodes || []) { try { n.stop?.(); } catch { /* already stopped */ } try { n.disconnect(); } catch { /* gone */ } }
      try { this.master.disconnect(); } catch { /* gone */ }
      this.nodes = []; this.sirens = [];
    }, seconds * 1000 + 100);
  }
}
