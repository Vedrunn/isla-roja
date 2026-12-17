// The opening (index.html #loading): before and while the city is built, on the loading screen.
//
//   0  black; a star fades in in the middle and twinkles, alone (any key or click goes on: the browser lets sound start only then)
//   1  the key: four more stars come out of it one by one, each with a small chime; a streak of light, and an old television set
//      comes on behind them; the stars drift up into the picture's sky and fade into it (the title is the main menu's own)
//   2  the picture, on the bad reception of an old set: the colours slipping
//      apart, a ghost, the vertical hold rolling, bands torn sideways, dropouts, snow, hum bars; it gets better step by step and
//      locks: the key art itself, clean. The camera settles in; the fog, the searchlight, the police lights and the gunfire come up;
//      and the main menu's own sounds rise from nothing: the breeze, the leaves, the surf, the city, the helicopter, the sirens,
//      the shots a moment after each flash
//   all the while: the game's own theme (theme.js), quiet with the stars, building with the picture, its tune from the lock
//   then loading.js, once the city is built too, pulls back into the main menu, which takes this soundscape over as it is, and the
//   music goes on under the menu, much quieter, until the game starts.
//
// All the timing is CSS (style.css "loading", the .ld-on stages) and the audio clock, both started by the key: the page's own thread is
// busy building the city most of this time, and neither needs it. The sound is synthesized, like all the game's sound.
import { MenuAudio } from './title/audio.js';
import { Theme } from './theme.js';

const Q = new URLSearchParams(location.search);
const SILENT = Q.has('mute');                               // (silent test runs: the opening runs at once, without waiting for a key)
const FIVE = 1.4;                                          // seconds from the key to the five stars flying together (style.css .ld-on)
const STAGE2 = 1.8;                                        // ... and from then to the picture coming in
const FX = 5.6;                                            // ... and to its effects (fog, police lights, gunfire)
const END = 7.6;                                           // ... and to the end of the opening
// the gunfire on the picture: [style.css animation, its period s, its own delay s, flashes in the period (fractions), place across]
const SHOTS = [[6.1, 1.3, [0.604, 0.626], 0.08], [7.3, 3.1, [0.604, 0.62, 0.638], 0.59], [8.9, 5.2, [0.604, 0.626], -0.09], [10.7, 0.4, [0.604, 0.62, 0.638], 0.74]];
const W = 1672, H = 941;                                   // the key art, in its own pixels
const BANDS = [[118, 46], [402, 34], [640, 52], [826, 38]]; // the bands the bad signal tears sideways (top, height)

const root = document.getElementById('loading');
let resolveDone;
const intro = (window.__intro = { done: new Promise((r) => { resolveDone = r; }), ctx: null, out: null, menuAudio: null, adopted: false, fadeOut, toGame, musicOff });

// ---------------------------------------------------------------- the signal: the picture, as the bad reception shows it
const canvas = (w, h, cls) => { const c = document.createElement('canvas'); c.width = w; c.height = h; if (cls) c.className = cls; return c; };

/** The picture as the menu shows it: the key art with its searchlight and its painted title taken out. */
function picture(img, beam, notitle) {
  const c = canvas(W, H), g = c.getContext('2d');
  g.drawImage(img, 0, 0, W, H); g.drawImage(beam, 300, 176, 360, 384); g.drawImage(notitle, 30, 590, 810, 315);
  return c;
}
/** Its red, green and blue apart, each a layer (added back together, they are the picture again). */
function channels(src) {
  const d = src.getContext('2d').getImageData(0, 0, W, H).data;
  return ['ld-cr', 'ld-cg', 'ld-cb'].map((cls, ch) => {
    const c = canvas(W, H, `ld-ch ${cls}`), g = c.getContext('2d'), im = g.createImageData(W, H), o = im.data;
    for (let i = 0; i < d.length; i += 4) { o[i + ch] = d[i + ch]; o[i + 3] = d[i + 3]; }
    g.putImageData(im, 0, 0);
    return c;
  });
}
/** The bands of it that get torn. */
function bands(src) {
  return BANDS.map(([top, h], i) => {
    const c = canvas(W, h, `ld-tear ld-tear${i + 1}`);
    c.getContext('2d').drawImage(src, 0, top, W, h, 0, 0, W, h);
    c.style.top = `${(top / H) * 100}%`; c.style.height = `${(h / H) * 100}%`;
    return c;
  });
}
async function buildSignal() {
  const imgs = ['.ld-img', '.ld-nobeam', '.ld-notitle'].map((s) => root.querySelector(s));
  try { await Promise.all(imgs.map((i) => i.decode())); } catch { return; }   // (no picture: it comes in clean, from the black)
  const pic = picture(...imgs);
  const ghost = (src) => { const c = canvas(W, H, 'ld-ghost'); c.getContext('2d').drawImage(src, 0, 0); return c; };   // (a second, later path)
  root.querySelector('.ld-sig').append(...channels(pic), ghost(pic), ...bands(pic));
}
/** The snow: grey noise, a little smeared along the lines the way a set draws it. */
function snow() {
  const c = root.querySelector('.ld-snow'), g = c.getContext('2d'), im = g.createImageData(c.width, c.height), d = im.data;
  let last = 128;
  for (let i = 0; i < d.length; i += 4) {
    const v = (last = last * 0.35 + Math.random() * 255 * 0.65);
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
}
snow();
const signal = buildSignal();

// ---------------------------------------------------------------- the key
function begin(e) {
  if (e && e.type === 'keydown' && (e.repeat || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key))) return;
  if (e) { e.preventDefault(); e.stopImmediatePropagation(); }   // (the game does not see this key: the menu would act on it)
  removeEventListener('keydown', begin, true); removeEventListener('pointerdown', begin, true);
  signal.then(() => {
    root.classList.add('ld-on');
    if (!SILENT) sound();
    setTimeout(resolveDone, (FIVE + END) * 1000);
  });
}
if (SILENT || Q.has('skipintro')) begin(null);
else { addEventListener('keydown', begin, true); addEventListener('pointerdown', begin, true); }

// ---------------------------------------------------------------- the sound
let C, out;
function saved() {
  try { return JSON.parse(localStorage.getItem('islaRoja.settings.v2'))?.values || {}; } catch { return {}; }
}
function sound() {
  const v = saved(), vol = Number.isFinite(v.volMaster) ? v.volMaster / 100 : 1;
  try { C = intro.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  C.resume().catch(() => {});
  out = intro.out = C.createGain(); out.gain.value = 0.5 * vol; out.connect(C.destination);   // (the level the game's own mixer gives)
  const t0 = C.currentTime + 0.05;
  intro.theme = new Theme(C, out, t0);                                        // the music (theme.js), from the key
  // the main menu's soundscape, built now and silent, rising once the picture comes in
  const shim = { ctx: C, get out() { return intro.gameOut || out; } };   // (the game's mixer, once the menu has taken it over)
  const m = (intro.menuAudio = new MenuAudio(shim));
  m.setLevels(Number.isFinite(v.menuAmb) ? v.menuAmb / 100 : 0.8, Number.isFinite(v.menuFx) ? v.menuFx / 100 : 0.8);
  m.start().then(() => {
    if (!m.master) return;
    const g = m.master.gain, now = C.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(0, now); g.setValueAtTime(0, t0 + FIVE + STAGE2);
    g.linearRampToValueAtTime(0.12, t0 + FIVE + STAGE2 + 2.5); g.setTargetAtTime(1, t0 + FIVE + STAGE2 + 2.5, 3.2);
    follow();
  });
  // the shots, each a moment after its flash (sound is slower than light: the city is a kilometre and more away)
  const shotBus = (intro.shotBus = C.createGain()); shotBus.gain.value = 0; shotBus.connect(out);
  shotBus.gain.setValueAtTime(0, t0 + FIVE + FX); shotBus.gain.linearRampToValueAtTime(1, t0 + FIVE + FX + 4);
  stars(t0);
  const echo = C.createDelay(1), fb = C.createGain(), elp = C.createBiquadFilter();
  echo.delayTime.value = 0.34; fb.gain.value = 0.32; elp.type = 'lowpass'; elp.frequency.value = 1100;
  echo.connect(elp).connect(fb).connect(echo); elp.connect(shotBus);
  let shotsTo = t0;
  const moreShots = () => {
    const until = C.currentTime + 40;
    for (const [period, delay, flashes, pan] of SHOTS) {
      for (let n = 0; ; n++) {
        const base = t0 + FIVE + FX + delay + n * period;
        if (base > until) break;
        for (const f of flashes) { const t = base + f * period + 0.9 + Math.random() * 0.15; if (t > shotsTo && t <= until) gunshot(C, t, pan, shotBus, echo); }
      }
    }
    shotsTo = until;
  };
  moreShots(); intro.shotTimer = setInterval(moreShots, 15000);
}

// the stars: a small bright chime as each comes out of the first (higher each time: notes of the theme's A minor)
function stars(t0) {
  const bus = C.createGain(); bus.gain.value = 0.5; bus.connect(out);
  [0.22, 0.44, 0.66, 0.88].forEach((at, i) => {
    const t = t0 + at + 0.05, f = [1318.5, 1568, 1760, 2093][i];
    for (const [k, a, len] of [[1, 0.05, 1.6], [2.76, 0.012, 0.6], [5.4, 0.006, 0.3]]) {
      const o = C.createOscillator(), g = C.createGain(); o.frequency.value = f * k;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(bus); o.start(t); o.stop(t + len + 0.05);
    }
  });
}

// the menu's soundscape before the menu is there: the scene's helicopter, patrol cars and breeze, as the menu will have them
function follow() {
  const m = intro.menuAudio;
  const cam = { position: { x: 0, y: 0, z: 0 }, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
  const src = { heli: { x: -55, y: 24, z: -70 }, police: [{ x: -700, y: -130, z: -900, vx: 14, vz: 0 }, { x: 300, y: -130, z: -1300, vx: -11, vz: 2 }, { x: 900, y: -130, z: -700, vx: -9, vz: -3 }],
    gust: 0, wind: 0.5, evening: { night: 0 }, camera: cam };
  let last = performance.now();
  const step = (now) => {
    if (intro.adopted || !m.on) return;
    const dt = Math.min(0.25, (now - last) / 1000); last = now;
    const s = now / 1000;
    src.gust = Math.max(0, 0.35 + 0.35 * Math.sin(s * 0.37) * Math.sin(s * 0.13 + 1));
    for (const c of src.police) { c.x += c.vx * dt; c.z += c.vz * dt; if (c.x > 1100) c.x = -1100; if (c.x < -1100) c.x = 1100; }
    m.update(dt, src);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Into the game's mixer (the main menu has taken the opening's sound over): its volume, the K mute and the background mute apply now,
 *  and the music goes on, much quieter. */
function toGame(dest) {
  if (!out) return;
  try { out.disconnect(); } catch { /* not connected */ }
  out.gain.value = 1; out.connect(dest);                                        // (the game's mixer has the 0.5 x volume of its own)
  intro.theme?.quiet(6);
}
/** The music off (the game starts). */
function musicOff(seconds = 1.2) { intro.theme?.stop(seconds); }

/** The opening's own sound off (the main menu has taken its soundscape over): the loading screen's gunfire fades out over `seconds`. */
function fadeOut(seconds = 2) {
  clearInterval(intro.shotTimer);
  if (!intro.shotBus) return;
  const g = intro.shotBus.gain, t = C.currentTime;
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + seconds);
}

// a shot far off in the streets: the crack, the body, the echo off the blocks
let noiseBuf;
function noise(C) {
  if (noiseBuf) return noiseBuf;
  noiseBuf = C.createBuffer(1, C.sampleRate * 2, C.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
function gunshot(C, t, pan, bus, echo) {
  const n = C.createBufferSource(); n.buffer = noise(C);
  const crack = C.createBiquadFilter(); crack.type = 'bandpass'; crack.frequency.value = 1500 + Math.random() * 500; crack.Q.value = 0.8;
  const body = C.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 260;
  const g1 = C.createGain(), g2 = C.createGain(), p = C.createStereoPanner(), lvl = 0.05 + Math.random() * 0.03;
  p.pan.value = pan;
  g1.gain.setValueAtTime(0, t); g1.gain.linearRampToValueAtTime(lvl, t + 0.002); g1.gain.exponentialRampToValueAtTime(0.0005, t + 0.12);
  g2.gain.setValueAtTime(0, t); g2.gain.linearRampToValueAtTime(lvl * 2.2, t + 0.004); g2.gain.exponentialRampToValueAtTime(0.0005, t + 0.3);
  n.connect(crack).connect(g1).connect(p); n.connect(body).connect(g2).connect(p);
  p.connect(bus); p.connect(echo);
  n.start(t, Math.random()); n.stop(t + 0.4);
}
