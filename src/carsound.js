// The cars' own sounds: assets/audio/cars (made by tools/carsounds/convert.py from the VintageCarAudio library; cars.json lists what there is).
// audio.js owns the mixer; this plays into its 'vehicle' bus.
//
//   the engine    two ladders of loops, pulling (Engine_Load) and dragged round with the throttle shut (Engine_Coast), one loop every few hundred
//                 rpm. The two loops either side of the engine's speed are blended and pitched to it, and the two ladders are blended by the throttle.
//                 From outside: the tailpipe (Exh) and the engine bay (Eng). From the driver's seat (first person): Int, in stereo.
//   two engines   a V8 for the American cars and the trucks, a four for the Volga, the Soviet saloon and the compact. The motorbikes and the tank
//                 keep the synthesized engine: the library has nothing for them.
//   round it      sliding tyres (never the road going by: no hiss), gears, doors, crashes, damage, the horn, Calvin's steps
//   the others    the four nearest cars that are being driven have an engine of their own, placed, dulled by distance and with Doppler
//
// Files are fetched when they are first wanted (want()), so a car that is never damaged never loads its damage.
import { clamp } from './util.js';
import { soundFiles } from './soundfiles.js';
import { WET } from './atmosphere.js';
import { ground } from './ground.js';

const DIR = 'assets/audio/cars/', VOICES = 4, HEAR = 75;
const FOUR = new Set(['soviet', 'compact', 'volga']);
const IDLE = { V8: 640, I4: 900 };                       // the idle loops' speeds
// The tyres squeal for one thing only (the user's wish, 2026-12-24): braking with the handbrake (SPACE), for as long as it is held. Never for the
// ordinary brake, a turn, pulling away or the traffic. How loud: well under the engine, but there to be heard (at 0.06 and 0.09 it was not).
const SQUEAL = { slide: 0.15, handbrake: 0.1 };
// ...and so for changing gear (the lever, the clutch, the box and the clunk behind it).
const SHIFT = 0.25;
// Calvin's own steps, on whatever he walks: barely there.
const STEPS = 0.1;
// The steam hissing out of the radiator of a badly damaged car: 85 % off.
const HISS = 0.15;
// The whine of the reverse gear: 65 % off what it was (0.6).
const REVERSE = 0.21;
// A crash by its force (m/s into a wall for a car of 1500 kg): how loud it is [m/s, LUFS], and which of the five sizes is heard up to which force.
// Real ones spread over more than 20 dB from a parking knock to a wreck; all other sounds here are set against the engine, about -21 under load.
const CRASH = { loud: [[2, -35], [4, -28.5], [6, -24], [9, -19.5], [13, -15.5], [18, -12], [25, -9.5]], sizes: [[4.2, 'Crash_1_Tap'], [7.8, 'Crash_2_Bump'], [12.5, 'Crash_3_Hit'], [19, 'Crash_4_Hard'], [1e9, 'Crash_5_Wreck']] };
const DRIVE = { V8: 2200, I4: 2800 }, HILL = { V8: 2300, I4: 3300 };
const rnd = (a, b) => a + Math.random() * (b - a);
const engineOf = (c) => (c.spec.bike || c.spec.tank || c.spec.tracked ? null : FOUR.has(c.model) ? 'I4' : 'V8');
const bodyOf = (c) => (FOUR.has(c.model) ? 'EU' : 'US');

/** A place sounds come from: everything put into `in` is panned, dulled and turned down together. Holds its running loops by name. */
class Spot {
  constructor(S) {
    const C = S.C; this.S = S; this.in = C.createGain(); this.lp = C.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000; this.lp.Q.value = 0.5;
    this.pan = C.createStereoPanner(); this.in.connect(this.lp).connect(this.pan).connect(S.under); this.loops = new Map(); this.asked = new Map(); this.doppler = 1;
  }
  /** At (x, z) in the world, or, with no place, all round the listener (the car he sits in). */
  at(x, z, vx = 0, vz = 0) {
    const t = this.S.C.currentTime, L = this.S.ear;
    if (x === undefined) { this.in.gain.setTargetAtTime(1, t, 0.05); this.lp.frequency.setTargetAtTime(20000, t, 0.05); this.pan.pan.setTargetAtTime(0, t, 0.05); this.doppler = 1; return; }
    const p = this.S.heard(x, z);
    this.in.gain.setTargetAtTime(p.gain, t, 0.05); this.lp.frequency.setTargetAtTime(p.lp, t, 0.05); this.pan.pan.setTargetAtTime(p.pan, t, 0.05);
    const dx = (x - L.x) / p.d, dz = (z - L.z) / p.d; this.doppler = clamp(340 / (340 + (vx - L.vx) * dx + (vz - L.vz) * dz), 0.8, 1.25);
  }
  /** Ask for a loop this frame, at a gain and a playback rate. Asked twice, the two add up as power does. */
  loop(name, view, gain, rate = 1) {
    if (!(gain > 0.003)) return;
    const key = `${name}|${view}`, a = this.asked.get(key);
    if (a) a[0] = Math.hypot(a[0], gain); else this.asked.set(key, [gain, rate * this.doppler, name, view]);
  }
  /** After the asking: what was asked for plays, what was not fades out and stops. */
  settle(tau = 0.045) {
    const S = this.S, C = S.C, t = C.currentTime;
    for (const [key, L] of this.loops) if (!this.asked.has(key)) { L.g.gain.setTargetAtTime(0, t, tau); L.src.stop(t + tau * 7); this.loops.delete(key); }
    for (const [key, [gain, rate, name, view]] of this.asked) {
      let L = this.loops.get(key);
      if (!L) {
        const b = S.buffer(name, view); if (!b) continue;
        const e = S.index[name][view], pad = S.pad, src = C.createBufferSource(), g = C.createGain();
        src.buffer = b; src.loop = true; src.loopStart = pad; src.loopEnd = pad + e.len; src.playbackRate.value = rate; g.gain.value = 0;
        src.connect(g).connect(this.in); src.start(t, pad + Math.random() * e.len); this.loops.set(key, (L = { src, g }));
      }
      L.g.gain.setTargetAtTime(gain, t, tau); L.src.playbackRate.setTargetAtTime(rate, t, 0.03);
    }
    this.asked.clear();
  }
  silence() { this.asked.clear(); this.settle(0.06); }
}

/** What must be there from the first moment: [names, views]. Getting in and out, the engines, and what is heard from afar must not come late. */
const FIRST = [[/^(Engine_(Idle_(V8|I4)$|Load|Coast))/, ['Exh']], [/^(Door_(Open|Close)|Crash|Scrape_Wall_Short|Approach_Footstep|Horn_US_(Tap|Long))/, ['Ext']], [/^(Seat_SitDown|Key_Turn|Starter|Engine_(Start_Warm|Shutdown|Stall))/, ['Ext', 'Int']], [/^(Crash|Door_Close)/, ['Dist']]];
/** The files of the cars' sounds: { first: [[address, rate]...], rest: [address...] } (audio.js preloadSounds). */
export async function carFiles() {
  const { sounds } = await soundFiles.json(`${DIR}cars.json`), first = [], rest = [];
  for (const [name, v] of Object.entries(sounds)) for (const [w, e] of Object.entries(v)) { const now = FIRST.some(([re, views]) => views.includes(w) && re.test(name)); for (let i = 1; i <= e.n; i++) { const url = `${DIR}${name}_${w}_${i}.ogg`; if (now) first.push([url, e.sr]); else rest.push(url); } }
  return { first, rest };
}

export class CarSounds {
  constructor(sound) {
    this.sound = sound; this.C = sound.ctx; this.index = null; this.buffers = new Map(); this.lastTake = {};
    this.out = this.C.createGain(); this.out.gain.value = 0; this.out.connect(sound.bus.vehicle);
    this.under = this.C.createGain(); this.under.connect(this.out);   // (everything that runs on: a heavy crash pushes it down for a moment)
    this.ear = { x: 0, z: 0, vx: 0, vz: 0, rx: 1, rz: 0, inside: 0 };
    this.me = new Spot(this); this.voices = Array.from({ length: VOICES }, () => ({ spot: new Spot(this), car: null })); this.fires = [0, 1].map(() => ({ spot: new Spot(this), car: null }));
    this.car = null; this.fp = 0; this.steps = [true, true]; this.honkT = 0; this.scan = 0;
    soundFiles.json(`${DIR}cars.json`).then((j) => {
      this.pad = j.pad; this.index = j.sounds; this.ladders();
      for (const [re, views] of FIRST) this.want(re, views);
    }).catch((e) => console.warn('car sounds: could not load', e?.message || e));
  }

  // ---------------------------------------------------------------- files
  /** Load everything whose name matches, from these views, in the background. */
  want(re, views) { for (const [name, v] of Object.entries(this.index || {})) if (re.test(name)) for (const w of views) if (v[w]) for (let i = 1; i <= v[w].n; i++) this.buffer(name, w, i); }
  /** One file's sound, or null while it is on its way (asking is what fetches it). */
  buffer(name, view, take = 1) {
    const e = this.index?.[name]?.[view]; if (!e) return null;
    const key = `${name}_${view}_${take}`, b = this.buffers.get(key);
    if (b !== undefined) return b;
    const url = `${DIR}${key}.ogg`, there = soundFiles.peek(url); if (there) { this.buffers.set(key, there); return there; }
    this.buffers.set(key, null); soundFiles.buffer(url, { sr: e.sr }).then((s) => this.buffers.set(key, s)).catch(() => {}); return null;   // (decoded at the file's own rate: the engine loops are 24 kHz, and would take twice the memory at the mixer's; one that is not there is said in soundfiles.js)
  }
  has(name, view) { return !!this.buffer(name, view); }
  /** The engines' loops in order of speed, the idle at the bottom of both ladders: { V8: { load: [[rpm, name]...], coast }, I4 }. */
  ladders() {
    this.L = {};
    for (const k of ['V8', 'I4']) {
      const rungs = (kind) => Object.keys(this.index).filter((n) => n.startsWith(`Engine_${kind}_${k}_`)).map((n) => [parseInt(n.split('_').pop(), 10), n]).sort((a, b) => a[0] - b[0]);
      this.L[k] = { load: [[IDLE[k], 'idle'], ...rungs('Load')], coast: [[IDLE[k], 'idle'], ...rungs('Coast')] };
    }
  }

  // ---------------------------------------------------------------- one-shots
  /** What a sound at (x, z) is like from here: how loud, how dull, how far to the side. */
  heard(x, z) {
    const L = this.ear, dx = x - L.x, dz = z - L.z, d = Math.max(0.5, Math.hypot(dx, dz)), far = clamp((HEAR * 1.6 - d) / (HEAR * 0.6), 0, 1);
    return { d, gain: (7 / (7 + Math.max(0, d - 5))) * far * (1 - 0.4 * L.inside), lp: Math.min(1600 + 17000 * Math.exp(-d / 38), 20000 - 18200 * L.inside), pan: clamp(((dx * L.rx + dz * L.rz) / d) * Math.min(1, d / 5), -1, 1) * 0.8 };
  }
  /**
   * Play one take of a sound, never the same one twice running. o: view, gain, rate, delay (s), x and z (a place in the world), take, lp (Hz: no brighter than this).
   * Returns { stop(fade), end } or null if it is not loaded yet.
   */
  play(name, o = {}) {
    const views = this.index?.[name]; if (!views) return null;
    let view = o.view || 'Ext'; if (!views[view]) view = views.Ext ? 'Ext' : views.Exh ? 'Exh' : 'Int';
    const n = views[view].n, id = name + view; let i = o.take ?? 1 + Math.floor(Math.random() * n);
    if (!o.take && n > 1 && i === this.lastTake[id]) i = (i % n) + 1;
    const b = this.buffer(name, view, i); if (!b) return null;
    this.lastTake[id] = i;
    const C = this.C, t = C.currentTime + (o.delay || 0), src = C.createBufferSource(), g = C.createGain(), rate = o.rate ?? rnd(0.98, 1.02); let out = g;
    src.buffer = b; src.playbackRate.value = rate; g.gain.value = o.gain ?? 1; src.connect(g);
    if (o.x !== undefined) {
      const p = this.heard(o.x, o.z), lp = C.createBiquadFilter(), pan = C.createStereoPanner(); if (p.gain < 0.004) return null;
      lp.type = 'lowpass'; lp.frequency.value = Math.min(o.lp ?? 20000, view === 'Dist' ? 20000 : p.lp); pan.pan.value = p.pan; g.gain.value *= p.gain; out = g.connect(lp).connect(pan);
    } else if (o.lp < 19000) { const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp; out = g.connect(lp); }
    out.connect(this.out); src.start(t);
    return { take: i, t0: t, end: t + b.duration / rate, stop: (fade = 0.1) => { const now = C.currentTime; g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, fade / 3); src.stop(now + fade * 2); } };
  }
  /** A sound of a car: round the listener if he sits in it, else where it is. */
  from(car, name, o = {}) { return car === this.car ? this.play(name, { view: this.fp > 0.5 ? 'Int' : 'Ext', ...o }) : this.play(name, { ...o, x: car.x, z: car.z }); }

  // ---------------------------------------------------------------- what audio.js hands over
  /** Does this car's engine sound from here (or does audio.js go on synthesizing it)? */
  covers(car) { return !!(car && engineOf(car)); }
  /** A door is opened, or falls shut (force 0..1). */
  door(car, open, force = 0.7) {
    const how = force < 0.45 ? 'Soft' : force > 0.9 ? 'Slam' : 'Normal', d = Math.hypot(car.x - this.ear.x, car.z - this.ear.z), body = bodyOf(car);
    if (open) return d < 45 && !!this.from(car, `Door_Open_${body}`, { gain: 0.8 });
    if (d > 30 && this.index?.Door_Close_Normal_US?.Dist) return !!this.play('Door_Close_Normal_US', { view: 'Dist', x: car.x, z: car.z, gain: 2 });
    return !!this.from(car, `Door_Close_${how}_${body}`, { gain: 0.8 });
  }
  /** A collision at `s` m/s (across the surfaces): everything about its sound follows from its force. */
  crash(car, s) {
    const now = this.C.currentTime, o = car.impactKind === 'car' ? car.impactWith : null, m = o ? (car.mass * o.mass) / (car.mass + o.mass) : car.mass;
    const f = s * clamp(m ** 0.35, 0.6, 1.6);   // (two cars share the blow between them; a lorry brings more to it, a motorbike less)
    // the noise of a crash covers the lesser knocks that follow while the car grinds to a halt; a harder one is always heard
    const last = car._crashF || 0, since = now - (car._crashT ?? -9); if (since < 0.09 || f < last * Math.exp(-Math.max(0, since - 0.15) / 0.45)) return true;
    const mine = car === this.car, d = mine ? 0 : Math.hypot(car.x - this.ear.x, car.z - this.ear.z), inside = mine && this.fp > 0.5, at = mine ? {} : { x: car.x, z: car.z };
    const L = CRASH.loud; let i = 1; while (i < L.length - 1 && f > L[i][0]) i++; const [a, la] = L[i - 1], [b, lb] = L[i], k = clamp(Math.log(f / a) / Math.log(b / a), 0, 1), loud = la + (lb - la) * k;
    const size = f * rnd(0.94, 1.06), name = CRASH.sizes.find(([to]) => size < to)[1], far = d > 60 && !!this.index?.[name]?.Dist, view = far ? 'Dist' : inside ? 'Int' : 'Ext';
    const shot = (n, v, dB, extra) => { const e = this.index?.[n]?.[v]; return e && this.play(n, { ...at, view: v, gain: 10 ** ((dB - e.lufs) / 20), ...extra }); };
    // a light touch is dull and a hard one bright, within a size as well as from one to the next; heavier cars sound a little lower
    const p = shot(name, view, loud + (inside ? -1.5 : far ? 8 : 0), { lp: far ? 20000 : clamp(1900 * (f / 3) ** 1.35, 1900, 20000), rate: clamp(car.mass ** -0.1, 0.84, 1.12) * rnd(0.95, 1.05) });
    if (!p) return false;
    car._crashT = now; car._crashF = f;
    if (!far && f > 3.5) { const add = inside ? { lp: 2200 } : {}; if (car.struck === 'post') shot('Crash_Pole', 'Ext', loud - 5 - (inside ? 6 : 0), add); else if (car.struck === 'wall' && !o) shot('Crash_Stone', 'Ext', loud - 6 - (inside ? 8 : 0), add); }
    if (mine && f > 8) { const g = this.under.gain, dip = clamp(1.25 - f * 0.045, 0.3, 0.9); g.cancelScheduledValues(now); g.setTargetAtTime(dip, now, 0.012); g.setTargetAtTime(1, now + 0.12 + f * 0.012, 0.35); }
    if (s > 13 && engineOf(car) === 'V8' && Math.random() < 0.3) this.state(car).hole = true;   // (the silencer is torn off)
    return true;
  }

  // ---------------------------------------------------------------- an engine
  /** What is remembered about a car: is its engine running, how warm, its smoothed speed and throttle. */
  state(c) { return (c._snd ??= { run: false, on: 0, rpm: c.spec.idle, load: 0, offAt: -1e9, coldTill: 0, gear: c.gear, thr: 0, hard: 0, health: c.health, surf: 'Asphalt', surfT: 0, worn: Math.random() < 0.25, hole: false, start: null }); }
  /** How far down each pedal is, whichever way the car is going (backing up, the brake key is the throttle). */
  pedals(c) { const back = c.gear === -1 && (c.auto || c.driver === 'player'); return back ? [c.brake, c.throttle] : [c.throttle, c.brake]; }
  /** One car's engine into `spot`. `views`: [[view, gain]...]. */
  engine(spot, c, st, views, dt) {
    const k = engineOf(c); if (!k) return;
    const idle = IDLE[k], ease = (r) => 1 - Math.exp(-r * dt); let [thr] = this.pedals(c);
    if (c.health <= 0) thr = 0; else thr *= c.pull;   // (off the gas while the clutch is down; an automatic only eases)
    if (c.limiter) thr *= Math.sin(this.C.currentTime * 75) > 0 ? 1 : 0.25;
    st.load += (thr - st.load) * ease(14);
    const g = c.rpm, rpm = g < 1300 ? idle + ((g - c.spec.idle) / (1300 - c.spec.idle)) * (1300 - idle) : g; // (the game idles every car at 800)
    st.rpm += (Math.max(idle * 0.8, rpm) - st.rpm) * ease(18);
    const on = st.on; if (on < 0.004) return;
    const r = st.rpm, hurt = clamp((45 - c.health) / 15, 0, 1), slope = st.slope || 0, strain = clamp((slope - 0.05) / 0.07, 0, 1) * st.load, low = k === 'V8' ? 1000 : 1300, lug = c.gear > 1 && c.shiftT <= 0 && r < low ? clamp((low - r) / 300, 0, 1) * st.load : 0;
    const a = Math.sin((st.load * Math.PI) / 2), b = Math.cos((st.load * Math.PI) / 2), ok = Math.cos((Math.max(hurt, strain * 0.8, lug * 0.8) * Math.PI) / 2), cold = this.C.currentTime < st.coldTill;
    const idleName = cold ? `Engine_Idle_Cold_${k}` : k === 'V8' && (st.worn || c.health < 65) ? 'Engine_Idle_Worn_V8' : `Engine_Idle_${k}`;
    for (const [view, vol] of views) {
      const G = vol * on; if (G < 0.004) continue;
      for (const [ladder, w] of [[this.L[k].load, a], [this.L[k].coast, b]]) {
        let i = 0; while (i < ladder.length - 2 && ladder[i + 1][0] < r) i++;
        const [r0, n0] = ladder[i], [r1, n1] = ladder[i + 1], u = clamp((r - r0) / (r1 - r0), 0, 1);
        for (const [base, name, x] of [[r0, n0, Math.cos((u * Math.PI) / 2)], [r1, n1, Math.sin((u * Math.PI) / 2)]]) spot.loop(name === 'idle' ? idleName : name, view, G * ok * w * x, clamp(r / base, 0.5, 1.6));
      }
      const V = view === 'Eng' ? null : view;                                          // (the damaged and labouring engines are at the pipe and in the cabin)
      if (V && hurt > 0) { const u = clamp((r - 1100) / 700, 0, 1), h = Math.sin((hurt * Math.PI) / 2) * G; spot.loop(`Damaged_Idle_Misfire_${k}`, V, h * Math.cos((u * Math.PI) / 2), clamp(r / idle, 0.7, 1.6)); spot.loop(`Damaged_Drive_Misfire_${k}`, V, h * Math.sin((u * Math.PI) / 2) * (0.45 + 0.55 * st.load), clamp(r / DRIVE[k], 0.55, 1.7)); }
      if (V && strain > 0.02 && !hurt) spot.loop(`Engine_HillClimb_${k}`, V, Math.sin(strain * 0.8 * 1.57) * G, clamp(r / HILL[k], 0.6, 1.5));
      if (V && lug > 0.02 && !hurt) spot.loop(`Engine_Lug_${k}`, V, Math.sin(lug * 0.8 * 1.57) * G, clamp(r / (k === 'V8' ? 780 : 1000), 0.8, 1.6));
      if (V && st.hole && k === 'V8') { const W = view === 'Int' ? 'Int' : 'Ext', u = clamp((r - 1000) / 900, 0, 1); spot.loop('Damaged_Exhaust_Hole_V8_Idle', W, G * 0.5 * Math.cos(u * 1.57), clamp(r / idle, 0.8, 1.6)); spot.loop('Damaged_Exhaust_Hole_V8_Drive', W, G * 0.5 * Math.sin(u * 1.57) * (0.35 + 0.65 * st.load), clamp(r / 2600, 0.6, 1.7)); }
    }
  }
  /** Three loops made at three speeds (km/h), the two nearest blended. */
  bySpeed(spot, names, view, kmh, gain) {
    const at = names.map((n) => this.index[n]?.[view]?.kmh); if (at.some((x) => !x)) return;
    let i = 0; while (i < at.length - 2 && at[i + 1] < kmh) i++;
    const u = clamp((kmh - at[i]) / (at[i + 1] - at[i]), 0, 1), low = clamp(kmh / at[0], 0, 1);
    spot.loop(names[i], view, gain * low * Math.cos(u * 1.57), clamp(kmh / at[i], 0.7, 1.35)); spot.loop(names[i + 1], view, gain * Math.sin(u * 1.57), clamp(kmh / at[i + 1], 0.7, 1.35));
  }

  // ---------------------------------------------------------------- the road
  /** Every road as short pieces in a 40 m grid: [ax, az, bx, bz, half width, is it a dirt track]. */
  roads(G) {
    const H = (this.hash = new Map()), put = (ax, az, bx, bz, w, dirt) => {
      const s = [ax, az, bx, bz, w / 2 + 1.5, dirt];
      for (let i = Math.floor((Math.min(ax, bx) - s[4]) / 40); i <= Math.floor((Math.max(ax, bx) + s[4]) / 40); i++) for (let j = Math.floor((Math.min(az, bz) - s[4]) / 40); j <= Math.floor((Math.max(az, bz) + s[4]) / 40); j++) { const k = i * 4096 + j; (H.get(k) || H.set(k, []).get(k)).push(s); }
    };
    for (const r of G.city.roads || []) put(r.ax, r.az, r.bx, r.bz, r.w, false);
    for (const r of G.island?.roads || []) for (let i = 1; i < (r.pts || []).length; i++) put(r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1], r.w, r.surface === 'dirt');
  }
  /** What is under (x, z): 'Cobble' (the pavements' setts), 'Gravel' (a dirt track), 'Off' (open country), else the street, 'Asphalt' or 'WetAsphalt'. */
  surface(G, x, z) {
    if (G.city.sidewalks?.pointIn(x, z)) return 'Cobble';
    if (!this.hash) this.roads(G);
    let road = false, dirt = false;
    for (const [ax, az, bx, bz, w, d] of this.hash.get(Math.floor(x / 40) * 4096 + Math.floor(z / 40)) || []) {
      const dx = bx - ax, dz = bz - az, u = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), q = (x - ax - dx * u) ** 2 + (z - az - dz * u) ** 2;
      if (q < w * w) { if (d) dirt = true; else road = true; }
    }
    if (dirt && !road) return 'Gravel';
    return !road ? 'Off' : WET.x > 0.3 ? 'WetAsphalt' : 'Asphalt';
  }
  /** Wheels on the road: rolling, sliding, braking, a flat. The same for him and for the others, with `me` the finer parts too. */
  tyres(spot, c, st, view, gain, me) {
    const sp = c.speed, v = Math.abs(c.vF), kmh = sp * 3.6, S = st.surf, off = S === 'Off', loose = off || S === 'Gravel', [thr, brk] = this.pedals(c);
    // (the tyres rolling on the road are not heard: it was a hiss that grew with the speed, and the user wants none, 2026-12-24)
    if (c.spec.tracked) return;
    // sliding (the same signs as the smoke and the skid marks: fx.js)
    const held = c.handbrake && c.driver && sp > 4, k = held ? Math.max(sp > 6 ? 0.6 : 0, clamp((c.slip - 2.4) / 3.2, 0, 1) * clamp(sp / 4, 0, 1)) : 0;   // (only while the handbrake is on)
    const spin = c.wheelspin > 0.2 && thr > 0.5 ? clamp(c.wheelspin, 0, 1) : 0, fade = this.C.currentTime < (st.oneShot || 0) ? 0.35 : 1, q = SQUEAL.slide;
    if (loose) spot.loop(off ? 'Tyre_Skid_Dirt' : 'Tyre_Skid_Gravel', view, Math.max(k * q, spin * 0.7) * gain);
    else if (S === 'WetAsphalt') spot.loop('Tyre_Skid_Wet', view, k * q * gain * 0.8 * fade);
    else {
      const h = clamp((k - 0.45) / 0.5, 0, 1); spot.loop('Tyre_Skid_Asphalt_Light', view, Math.min(1, k * 2.2) * Math.cos(h * 1.57) * q * gain * 0.9 * fade, 0.92 + clamp(sp / 40, 0, 0.18)); spot.loop('Tyre_Skid_Asphalt_Heavy', view, Math.sin(h * 1.57) * q * gain * 0.7 * fade, 0.92 + clamp(sp / 40, 0, 0.18));
    }
    if (c.flatMax > 0.3 && sp > 1) { spot.loop('Tyre_Flat_Flap', view, c.flatMax * clamp(sp / 6, 0, 1) * gain, clamp(kmh / 35, 0.4, 2)); spot.loop('Wheel_Rim_Grind', view, c.flatMax * clamp((sp - 6) / 10, 0, 1) * gain * 0.8, clamp(0.8 + sp / 60, 0.8, 1.25)); }
    if (c.rub) { st.rub = c.rub; st.rubK = 1; } else st.rubK = (st.rubK || 0) * 0.8;       // (a scrape skips along the wall: held over the gaps)
    const rub = st.rub; if (rub && st.rubK > 0.05 && rub.v > 1.5) spot.loop(rub.car ? 'Scrape_Metal' : 'Scrape_Wall', view, clamp(rub.v / 9, 0.1, 1) * st.rubK * gain * (rub.car ? 0.7 : 1), clamp(0.85 + rub.v / 50, 0.85, 1.2));
  }

  // ---------------------------------------------------------------- his car
  /** Calvin is at the wheel. An engine that was already running stays running; one that was off is started. */
  enter(G, c) {
    const st = this.state(c), k = engineOf(c), now = this.C.currentTime; this.car = c; this.enterT = now; st.gear = c.gear; st.health = c.health; st.drove = 0;
    this.play('Seat_SitDown', { view: this.view, gain: 0.8 });
    if (k) { this.want(new RegExp(`^(Engine_(Load|Coast|Idle).*${k}|Damaged_Idle_Misfire_${k})`), ['Exh', 'Eng', 'Int']); this.want(/^(Cabin|Road|Brake|Axle|Reverse|Tyre|Shift|Clutch|Driveline|Exhaust|Crash|Pothole|Key|Horn|Handbrake|Scrape|Throttle|Radio|Choke|Seat|Wheel_Grip|Engine_Cooling|Engine_Dieseling)/, ['Exh', 'Ext', 'Int']); }
    if (!k || c.health <= 0) return;
    if (st.run) { st.on = Math.max(st.on, 0.5); return; }
    st.run = true; st.on = 0;
    const V = this.view, long = now - st.offAt > 90, inside = { view: 'Int', gain: this.fp > 0.5 ? 1 : 0.5 };
    this.play('Key_Turn_On', inside); this.play('Key_Turn_Start', { ...inside, delay: 0.22 });
    if (k === 'V8') { // (there is no start of the V8 to play: the starter goes in, and the engine is there)
      this.play('Starter_Solenoid_Engage', { delay: 0.3, gain: 0.8 }); this.play('Starter_Disengage', { delay: 0.42, gain: 0.7 }); st.start = { t0: now + 0.3, fire: 0.25, ready: 0.25, shot: null }; return;
    }
    const cold = long && Math.random() < 0.3, sick = c.health < 40, name = sick ? 'Engine_Fail_CatchAndDie_I4' : cold ? 'Engine_Start_Cold_I4' : 'Engine_Start_Warm_I4', shot = this.play(name, { view: V, delay: 0.3, rate: 1, gain: 0.9 }), e = this.index[name]?.[V], i = (shot?.take || 1) - 1;
    if (cold) { this.play('Choke_Pull', { ...inside, delay: 0.05 }); st.coldTill = now + 28; st.choke = true; }
    st.start = shot ? { t0: now + 0.3, fire: sick ? 1 : Math.min(cold ? 0.9 : 1.2, (e?.FirstFire?.[i] ?? 0.7) + 0.15), ready: sick ? shot.end - now - 0.5 : e?.IdleReady?.[i] ?? 4, shot } : { t0: now, fire: 0.3, ready: 0.3, shot: null };
  }
  /** He has left it: the key is turned off (or, jumping out on the move, it rolls on and stalls). */
  leave(c) {
    const st = this.state(c), k = engineOf(c); this.car = null; st.start?.shot?.stop(0.15); st.start = null; this.left = c;
    if (!k || !st.run || c.health <= 0) return;
    if (c.speed > 3) { st.stall = true; return; }
    this.off(c, st, st.hard > 0.75 && k === 'V8' && Math.random() < 0.35 ? 'Engine_Dieseling_V8' : `Engine_Shutdown_${k}`); this.play('Key_Turn_Off', { view: 'Int', gain: 0.45 });
  }
  off(c, st, name) { const now = this.C.currentTime; st.run = false; st.on = 0; st.offAt = now; st.tick = st.drove > 20 ? now + rnd(3, 6) : 0; st.ticks = 0; this.from(c, name, { rate: 1, gain: 0.9 }); }

  /** The things that happen as he drives: gears, pedals, lifting off, kerbs, puddles, damage. */
  events(G, c, st, dt) {
    const now = this.C.currentTime, V = this.view, k = engineOf(c), [thr, brk] = this.pedals(c), v = Math.abs(c.vF), inn = this.fp > 0.5 ? 1 : 0.35, lifted = st.thr > 0.6 && thr < 0.15, press = st.thr < 0.1 && thr > 0.4;
    const every = (key, s) => { if (now < (st[key] || 0)) return false; st[key] = now + s; return true; };
    st.drove += dt * (v > 2 ? 1 : 0); st.hard += (st.load * (st.rpm / c.spec.redline) - st.hard) * (1 - Math.exp(-dt / 12));
    if (k && c.gear !== st.gear) {
      const from = st.gear, to = c.gear; st.gear = to;
      if (now - this.enterT > 0.6) {
        const B = c.box, kind = B.box.kind;                                                          // (the sounds keep time with the change: gearbox.js)
        if (kind === 'auto') {
          if (to === -1) this.play('Shift_Auto_ParkToReverse', { view: V, gain: 0.8 * SHIFT }); else if (from === -1) this.play('Shift_Auto_ReverseToDrive', { view: V, gain: 0.8 * SHIFT });
          else if (from > 0) this.play('Shift_Auto_KickThrough', { gain: inn * SHIFT * (to < from ? 1 : B.box.firm ? 0.7 : 0.4) });
        } else if (kind === 'semi') {                                                                  // (the bus: the lever's click, the air, and the nudge as the band takes hold)
          this.play('Shift_Manual_Neutral', { gain: inn * SHIFT }); this.play('Brake_Servo_Hiss', { gain: 0.7 * inn, delay: 0.08 }); this.play('Driveline_Clunk', { view: V, gain: 0.6 * SHIFT, delay: B.t * 0.85 });
        } else {
          this.play('Clutch_Pedal_Down', { gain: inn * SHIFT }); this.play(`Shift_Manual_${to === -1 ? 'Reverse' : to === 0 ? 'Neutral' : ['1st', '2nd', '3rd', '4th'][to > 4 ? (to % 2 ? 2 : 3) : to - 1]}`, { gain: inn * SHIFT, delay: B.t * 0.25 });
          this.play('Clutch_Pedal_Up', { gain: inn * SHIFT, delay: B.t * 0.6 }); if (to && st.load > 0.4) this.play('Driveline_Clunk', { view: V, gain: 0.6 * SHIFT, delay: B.t * 0.72 });
        }
      }
    }
    if (k && press && v < 8 && v > 0.4 && every('clunkT', 3)) this.play('Driveline_Clunk', { view: V, gain: 0.5 * SHIFT });
    if (k && lifted) {
      if (this.fp > 0.5) this.play('Throttle_LiftOff_Settle', { gain: 0.8 });
      if (st.rpm > c.spec.redline * 0.6 && every('popT', 1.5)) {
        const inside = this.fp > 0.5 ? 0.3 : 0.8; for (let i = 0, n = 1 + Math.floor(Math.random() * 3), t = 0.12; i < n; i++, t += rnd(0.08, 0.35)) this.play('Exhaust_Overrun_Pop', { view: 'Exh', gain: inside * rnd(0.6, 1), delay: t });
        if (Math.random() < (c.health < 60 ? 0.35 : 0.06)) this.play('Exhaust_Backfire', { view: 'Exh', gain: inside, delay: rnd(0.2, 0.5) });
      }
    }
    if (!c.spec.bike && !c.spec.tracked) {
      if (c.handbrake && !st.hb && v > 6 && st.surf === 'Asphalt' && every('slideT', 2.5)) { st.slide = this.play('Handbrake_Slide', { view: V, gain: SQUEAL.handbrake }); st.oneShot = now + 1.7; }
      if (!c.handbrake && st.slide) { if (now < st.slide.end) st.slide.stop(0.15); st.slide = null; }   // (let go of: the squeal goes with it)
      if (brk > 0.35 && st.brk < 0.1 && this.fp > 0.5) this.play('Brake_Servo_Hiss', { gain: 0.8 });
      if ((st.surf === 'Cobble') !== (st.was === 'Cobble') && st.was && v > 2.5 && every('kerbT', 0.45)) this.play('Pothole', { view: V, gain: clamp(0.25 + v / 22, 0.3, 0.9) });   // (up or down a kerb)
      if (st.surf === 'WetAsphalt' && WET.x > 0.55 && v > 6 && every('puddleT', rnd(5, 14))) this.play('Road_Puddle', { view: V, gain: clamp(v / 22, 0.3, 0.9) });
      if ((st.surf === 'Gravel' || st.surf === 'Off') && v > 0.4 && st.v <= 0.4 && every('rollT', 4)) this.play('Road_Start_Roll_Gravel', { view: V, gain: 0.7 });
      st.was = st.surf;
    }
    if (this.fp > 0.5) {
      if (every('seatT', rnd(9, 26))) this.play('Seat_Shift_Small', { gain: 0.9 });
      if (Math.sign(c.steer) !== Math.sign(st.steer || 0) && Math.abs(c.steer) > 0.05 && every('gripT', rnd(2, 6))) this.play('Wheel_Grip', { gain: 0.9 });
    }
    if (st.choke && now > st.coldTill - 4) { st.choke = false; this.play('Choke_Push', { gain: inn }); }
    // damage
    if (k) {
      if (c.health < 60 && !st.fetched) { st.fetched = true; this.want(new RegExp(`^(Damaged.*${k}|Engine_(Fail|Stall).*|Engine_Idle_Worn|Engine_Fire|Radiator|Electrical)`), ['Exh', 'Ext', 'Int']); }
      if (c.health < 35 && st.health >= 35 && c.health > 0) this.from(c, 'Radiator_Burst', { gain: 0.7 * HISS });
      if (c.health > 0 && c.health < 25 && every('sparkT', rnd(3, 9))) this.play('Electrical_Spark', { gain: 0.8 });
      if (c.health <= 0 && st.health > 0) { st.start?.shot?.stop(0.05); st.start = null; this.off(c, st, k === 'V8' && st.rpm > 1800 ? 'Damaged_Seize_V8' : `Engine_Stall_UnderLoad_${k}`); }
      else if (c.health <= 0 && thr > 0.5 && !c.burned && now - st.offAt > 3 && every('crankT', 5)) this.play(k === 'I4' && Math.random() < 0.6 ? 'Engine_Fail_CrankNoFire_I4' : 'Engine_Fail_SolenoidClicks', { view: V, gain: 0.8 });
    }
    st.health = c.health; st.thr = thr; st.brk = brk; st.hb = c.handbrake; st.v = v; st.steer = c.steer;
  }

  // ---------------------------------------------------------------- every frame
  get view() { return this.fp > 0.5 ? 'Int' : 'Ext'; }
  /** Only the game itself is heard: not the menus, the map, a shop. Called every frame, whatever is on the screen. */
  awake(on) { if (on !== this.isOn) { this.isOn = on; this.out.gain.setTargetAtTime(on ? 0.85 : 0, this.C.currentTime, 0.06); } }

  update(dt, G, camera) {
    if (!this.index || !(dt > 0)) return;
    const now = this.C.currentTime, E = this.ear, m = camera.matrixWorld.elements, P = G.player, car = P.inCar || null, me = this.me, first = !!car?.fpv, open = car?.model === 'cabrio' || car?.spec.bike;
    const pv = car || { vx: P.vx || 0, vz: P.vz || 0 }; E.x = m[12]; E.z = m[14]; E.vx = pv.vx; E.vz = pv.vz; { const l = Math.hypot(m[0], m[2]) || 1; E.rx = m[0] / l; E.rz = m[2] / l; }
    if (car !== this.car) { if (this.car) this.leave(this.car); this.fp = first ? 1 : 0; if (car) this.enter(G, car); }
    this.fp += ((first ? 1 : 0) - this.fp) * (1 - Math.exp(-9 * dt)); E.inside = open ? 0 : this.fp;

    // his own car
    if (car) {
      if (car.impact > 2 && car.impact <= 4) this.crash(car, car.impact);   // (a touch: main.js calls crash() for anything harder)
      const st = this.state(car), k = engineOf(car), fp = this.fp, out = Math.cos(fp * 1.57), inn = Math.sin(fp * 1.57), V = this.view, kmh = car.speed * 3.6;
      if ((st.surfT -= dt) <= 0) { st.surfT = 0.1; st.surf = this.surface(G, car.x, car.z); const L = 4, f = [Math.sin(car.heading), Math.cos(car.heading)], y = (q) => ground.y(car.x + f[0] * q, car.z + f[1] * q); st.slope = ((y(L) - y(-L)) / (2 * L)) * (car.vF < 0 ? -1 : 1); }
      const S = st.start;
      if (S) { const t = now - S.t0, [thr] = this.pedals(car); if (t >= S.ready || (thr > 0.1 && t >= S.fire)) { S.shot?.stop(0.35); st.start = null; } }
      if (k) st.on += ((st.run && !st.start && car.health > 0 ? 1 : 0) - st.on) * (1 - Math.exp(-dt / 0.09));
      this.events(G, car, st, dt);
      me.at();
      // standing still with the engine idling, the driver hears the whole cabin: a finished bed takes over from the engine's own loop
      const rest = first && k && car.speed < 0.4 && st.load < 0.05 && !st.hole && car.health > 45 && this.has(`Cabin_Ambience_${k}_Parked`, 'Int'); st.rest = (st.rest || 0) + ((rest ? 1 : 0) - (st.rest || 0)) * (1 - Math.exp(-4 * dt));
      this.engine(me, car, st, [['Exh', 0.85 * out], ['Eng', 0.5 * out], ['Int', inn * Math.cos(st.rest * 1.57)]], dt);
      if (k) me.loop(`Cabin_Ambience_${k}_Parked`, 'Int', inn * Math.sin(st.rest * 1.57) * st.on * 1.25);
      if (first && !open && k) me.loop('Cabin_RoomTone_Parked', 'Int', 0.8 * inn);
      this.tyres(me, car, st, V, 0.9, true);
      if (k && car.gear === -1 && kmh > 0.6) this.bySpeed(me, ['Reverse_Whine_05kmh', 'Reverse_Whine_10kmh', 'Reverse_Whine_18kmh'], V, kmh, REVERSE);
      if (k && first && car.gear !== -1 && kmh > 8) for (const [n, w] of [['Drive', Math.sin(st.load * 1.57)], ['Coast', Math.cos(st.load * 1.57)]]) this.bySpeed(me, ['030', '060', '100'].map((s) => `Axle_Whine_${n}_${s}kmh`), 'Int', kmh, 0.9 * w * inn);
      if (k && car.health > 0 && car.health < 35) me.loop('Radiator_Steam', 'Ext', clamp((35 - car.health) / 20, 0.2, 0.8) * (first ? 0.4 : 1) * HISS);
      if (k && !G.dying && G.input.held('horn')) me.loop('Horn_US_Hold', V, 0.6);
    }
    me.settle();

    // the car he has just left: rolling on without him till it stalls, then ticking as it cools
    const L = this.left;
    if (L && L !== car) {
      const st = this.state(L), k = engineOf(L);
      if (st.stall && (L.speed < 1.2 || L.health <= 0)) { st.stall = false; this.off(L, st, `Engine_Stall_UnderLoad_${k}`); }
      if (st.tick && now > st.tick) { this.play('Engine_Cooling_Tick', { x: L.x, z: L.z, gain: 1.4 }); st.tick = ++st.ticks > 26 ? 0 : now + rnd(0.5, 1.4) * (1 + st.ticks * 0.22); }
      if (L.driver || !G.cars.includes(L)) this.left = null;
    }
    this.traffic(G, car, dt);
    if (!car) this.walk(G, P, dt);
    for (const c of G.cars) c.rub = null;                                                 // (said again by the next step that scrapes: car.js)
  }

  /** The cars near him that are being driven (or whose driver has just been pulled out), the wrecks that burn, the horns, other people's crashes. */
  traffic(G, car, dt) {
    const E = this.ear, now = this.C.currentTime, near = [], burning = [];
    for (const c of G.cars) {
      const d = Math.hypot(c.x - E.x, c.z - E.z); if (d > HEAR * 2.2) continue;
      if (c !== car && c.impact > 2.5 && c.impactWith !== car && !(c.impactWith?._crashT > now - 0.1)) this.crash(c, c.impact);
      if (c.health <= 0 && c._fire && (!c.burned || (c.wreck?.age ?? 0) < 26)) burning.push([d, c]);
      if (c === car || !engineOf(c)) continue;
      const st = this.state(c), ai = !!c.driver;
      if (ai && c.health > 0) st.run = true; if (st.run && c.health <= 0) st.run = false;
      if (st.run && d < HEAR) near.push([d - (this.voices.some((v) => v.car === c) ? 6 : 0), c, st]);   // (one that has a voice keeps it unless another is clearly nearer)
    }
    near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, VOICES);
    for (const v of this.voices) if (v.car && !near.some((n) => n[1] === v.car)) { v.car = null; v.spot.silence(); }
    for (const [, c, st] of near) {
      const v = this.voices.find((q) => q.car === c) || this.voices.find((q) => !q.car); if (!v) continue;
      if (v.car !== c) { v.car = c; st.on = 0; }
      if ((st.surfT -= dt) <= 0) { st.surfT = 0.5; st.surf = this.surface(G, c.x, c.z); }
      st.on += (1 - st.on) * (1 - Math.exp(-dt / 0.15)); v.spot.at(c.x, c.z, c.vx, c.vz);
      this.engine(v.spot, c, st, [['Exh', 0.8]], dt); this.tyres(v.spot, c, st, 'Ext', 0.8, false); v.spot.settle(0.07);
    }
    burning.sort((a, b) => a[0] - b[0]);
    for (const f of this.fires) if (f.car && !burning.slice(0, 2).some((b) => b[1] === f.car)) { f.car = null; f.spot.silence(); }
    for (const [, c] of burning.slice(0, 2)) {
      const f = this.fires.find((q) => q.car === c) || this.fires.find((q) => !q.car); if (!f) continue;
      f.car = c; f.spot.at(c.x, c.z); f.spot.loop('Engine_Fire', 'Ext', c.burned ? clamp((26 - (c.wreck?.age ?? 0)) / 18, 0, 1) * 1.3 : clamp((c.burnT || 0) / 4, 0.15, 1.2)); f.spot.settle(0.2);
    }
    // a driver who is held up by Calvin, on foot or in his car, leans on the horn
    if ((this.honkT -= dt) > 0) return;
    for (const a of G.ais) {
      const c = a.car, st = c._snd; if (!st || c.police || c.army || c.spec.bike || c.health <= 0) continue;
      const held = Math.abs(c.vF) < 1.5 && a.blocker && (a.blocker === G.player || a.blocker === car); st.wait = held ? (st.wait || 0) + dt : 0;
      if (st.wait > 3.2 - 2.4 * (a.P?.horn ?? 0.5) && now > (st.honk || 0) && this.play(Math.random() < 0.65 ? 'Horn_US_Tap' : 'Horn_US_Long', { x: c.x, z: c.z, gain: 0.7, rate: 0.94 + ((c.id ?? c.x * 7) % 10) * 0.012 })) { st.honk = now + rnd(6, 15); this.honkT = 2.5; break; }
    }
  }

  /** Calvin's own steps: one as each foot comes down, on the street and the pavement, or on a track. */
  walk(G, P, dt) {
    const M = P.human?.moves; if (!M?.down || P.walk || G.dying || G.aircraft?.pilot) { this.steps = [true, true]; return; }
    if ((this.scan -= dt) <= 0) { this.scan = 0.25; this.ground = this.surface(G, P.x, P.z); }
    for (let i = 0; i < 2; i++) {
      if (M.gaited && M.down[i] && !this.steps[i] && !(P.y > 0.15)) { this.sound.weapons?.step(P); const g = clamp(0.3 + Math.abs(P.speed || 0) * 0.13, 0.3, 1) * (P.crouch > 0.5 ? 0.3 : 1); if (this.ground !== 'Off' && !G.bank?.step(g)) this.play(`Approach_Footstep_${this.ground === 'Gravel' ? 'Gravel' : 'Asphalt'}`, { gain: g * STEPS, rate: rnd(0.96, 1.04) }); }
      this.steps[i] = !M.gaited || M.down[i];
    }
  }
}
