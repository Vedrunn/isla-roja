// The sounds of things being hit and falling, placed in the world: road signs, street lamps, people going down, fists. The files are in assets/audio/impacts
// (made by tools/impactsounds/convert.py from the ImpactAudio library; impacts.json lists the pieces and how loud each is), and what bullets and the machete do to cars in
// assets/audio/hits (tools/impactsounds/hits.py, from the weapon library). audio.js owns the mixer: signs and
// lamps play into its 'ambient' bus, bodies and blows into 'weapon'.
//
//   how hard     every sound is told the speed of the impact (m/s) and gets its loudness from it (SCALE: 22 dB for ten times the speed, as real ones do);
//                a soft one is duller as well, since it takes a hard, short contact to ring the highs
//   when         a post that is knocked over is heard being hit, and its landing is heard when it lands (postphysics.js), as fast as its far end came down. A man's
//                fall the same: his body is heard at the 'land' moments of his clip
//   where        head-related 3D (a PannerNode per sound: left and right, front and back, above and below), kept in place while the camera turns and moves
//   how far      the same law of distance as the cars (carsound.js), the highs taken by the air, the sound late by its way through it (340 m/s), and quieter and dull
//                behind a building or from inside a car
//   how loud     QUIET: 14 % below the game's other sounds (the user's wish, 2026-12-27). SCALE holds the level of the sound each of these took the place of
import { clamp } from './util.js';
import { soundFiles } from './soundfiles.js';
import { raycast } from './world.js';

const DIR = 'assets/audio/impacts/', HITS = 'assets/audio/hits/', HEAR = 75, VOICES = 18, AIR = 343;
/** 14 % quieter than the other sounds of the game. */
export const QUIET = 0.86;
/** No single sound peaks higher than this (a gunshot next to him is 1): the thinnest of them would have to, to be as loud as their force asks. */
const PEAK = 1.15;
/** [LUFS, at so many m/s, never louder than]. The levels are those of the synthesized punch, thud, signCrash and lampCrash (audio.js) that these replaced. */
export const SCALE = {
  blow: [-25, 8, -20], fall: [-23.5, 3.5, -17], signHit: [-26, 5, -20], signDown: [-19.3, 8, -14.5], signLand: [-19.3, 9, -15.5],
  hitMetal: [-26, 8, -21], hitGlass: [-26, 8, -21], hitBlade: [-25, 8, -21],
  lampHit: [-24.5, 9, -20], lampDown: [-14.3, 13, -11], lampLand: [-14.3, 11, -11.5], scrape: [-26, 8, -20], settle: [-40, 1, -36],
};
/** How loud an impact of this kind at `v` m/s is, before QUIET (LUFS, near by). */
export function loudness(kind, v) { const [ref, at, top] = SCALE[kind]; return Math.min(top, ref + 22 * Math.log10(Math.max(0.05, v) / at)); }
/** What is left of a sound `d` metres away (5 m is where the camera is behind him; nearer than that it grows a little). */
export function fade(d) { return d > 5 ? (7 / (d + 2)) * clamp((HEAR * 1.6 - d) / (HEAR * 0.6), 0, 1) : Math.min(1.4, (5 / Math.max(0.5, d)) ** 0.35); }
/** How much of the highs gets through `d` metres of air (Hz). */
export const airy = (d) => Math.min(20000, 1600 + 20000 * Math.exp(-Math.max(0, d - 4) / 38));
const rnd = (a, b) => a + Math.random() * (b - a), db = (x) => 10 ** (x / 20);

const keysOf = (j) => Object.entries(j).flatMap(([n, e]) => Object.keys(e).map((p) => `${n}_${p}`));
const impactLists = () => Promise.all([[DIR, 'impacts.json'], [HITS, 'hits.json']].map(async ([dir, f]) => [dir, await soundFiles.json(dir + f)]));
/** The files of these sounds, every one of them wanted from the first moment (audio.js preloadSounds). */
export const impactFiles = async () => (await impactLists()).flatMap(([dir, j]) => keysOf(j).map((k) => `${dir}${k}.ogg`));

export class ImpactSounds {
  constructor(sound) {
    this.sound = sound; this.C = sound.ctx; this.index = null; this.buffers = new Map(); this.voices = []; this.last = {}; this.memo = new WeakMap(); this.lying = []; this.big = -99; this.G = null; this.scan = 0;
    this.eye = { x: 0, y: 1.6, z: 0, r: [1, 0, 0], u: [0, 1, 0], b: [0, 0, 1] };
    const warm = this.C.createPanner(); warm.panningModel = 'HRTF'; warm.connect(sound.bus.ambient);                     // (the browser fetches its ears the first time one is made)
    this.lost = false;                                                                                                  // (a file that cannot be had: then, and only then, audio.js makes the old synthesized one)
    impactLists().then((lists) => Promise.all(lists.map(async ([dir, j]) => { this.index = Object.assign(this.index || {}, j); await Promise.all(keysOf(j).map((k) => this.load(k, dir))); })))
      .catch((e) => { this.lost = true; console.warn('impact sounds: could not load', e?.message || e); });                 // (all of it, at once: 1.7 MB, and a hit cannot wait for its sound)
  }
  load(key, dir = DIR) {
    const url = `${dir}${key}.ogg`, there = soundFiles.peek(url); if (there) { this.buffers.set(key, there); return null; }
    return soundFiles.buffer(url).then((b) => { this.buffers.set(key, b); }, () => { this.lost = true; });
  }
  /** Are these sounds there? (If not, audio.js makes the old synthesized one.) */
  has(...names) { return names.every((n) => this.buffers.has(n)); }

  // ---------------------------------------------------------------- the ear, and the sounds that are playing
  /** Once a frame, after the camera is placed. */
  update(dt, G, camera) {
    this.G = G; const e = camera.matrixWorld.elements, E = this.eye;
    E.x = e[12]; E.y = e[13]; E.z = e[14]; for (let i = 0; i < 3; i++) { E.r[i] = e[i]; E.u[i] = e[4 + i]; E.b[i] = e[8 + i]; }
    const now = this.C.currentTime;
    this.voices = this.voices.filter((v) => v.end > now); for (const v of this.voices) { if ((v.look -= dt) <= 0) this.behind(v); this.aim(v, 0.04); }
    if ((this.scan -= dt) <= 0) { this.scan = 0.06; this.dragged(G, now); }
  }
  /** Is there a building between it and the ear? */
  behind(v) { v.look = 0.2; const E = this.eye, g = this.G?.grid; v.wall = !!g && raycast(g, E.x, Math.max(E.y, 0.3), E.z, v.x, v.y + 0.4, v.z) < 0.96; }
  /** What one at (x, y, z) sounds like from here: { d, gain, lp }. */
  heard(o) { const E = this.eye, d = Math.hypot(o.x - E.x, o.y - E.y, o.z - E.z), inside = this.sound.cars?.ear.inside || 0; return { d, gain: fade(d) * (o.wall ? 0.42 : 1) * (1 - 0.4 * inside), lp: Math.min(airy(d), o.wall ? 1500 : 20000, 20000 - 18200 * inside) }; }
  /** Put a playing sound where it is, seen from the camera (tau 0: at once). */
  aim(v, tau) {
    const E = this.eye, t = this.C.currentTime, h = this.heard(v), set = (p, x) => (tau ? p.setTargetAtTime(x, t, tau) : p.setValueAtTime(x, t)), dx = v.x - E.x, dy = v.y - E.y, dz = v.z - E.z, k = Math.min(1, h.d / 2) / (h.d || 1);
    const at = (a) => (dx * a[0] + dy * a[1] + dz * a[2]) * k;                                                          // (close to the ear it comes from all round, not out of one side)
    set(v.near.gain, h.gain); set(v.lp.frequency, h.lp); set(v.pan.positionX, at(E.r)); set(v.pan.positionY, at(E.u)); set(v.pan.positionZ, at(E.b) - (1 - Math.min(1, h.d / 2)) - 0.001);
  }
  /**
   * Play `name` (a sound and its piece: 'BodyFall_Concrete_all') at o.x, o.y, o.z as loud as an impact of o.kind at o.v m/s. o: add (dB), rate, delay (s), lp (Hz, how
   * dull the thing itself is), send (into the street's echo). Returns the voice, true if it is too quiet to be heard, or null if the file is not there.
   */
  play(name, o) {
    const b = this.buffers.get(name), i = name.lastIndexOf('_'), e = this.index?.[name.slice(0, i)]?.[name.slice(i + 1)]; if (!b || !e) return null;
    const level = loudness(o.kind, o.v) + (o.add || 0), v = { name, x: o.x, y: o.y ?? 0.3, z: o.z, look: 0.2 }; this.behind(v);
    const h = this.heard(v), rough = level + 20 * Math.log10(h.gain + 1e-6); this.log?.({ name, kind: o.kind, v: o.v, level, d: h.d, wall: v.wall, heard: rough }); if (rough < -62) return true;
    if (this.voices.length >= VOICES) { const q = this.voices.reduce((m, w) => (w.rough < m.rough ? w : m)); if (q.rough > rough) return true; this.stop(q, 0.03); }
    const C = this.C, t = C.currentTime + (o.delay || 0) + h.d / AIR, metal = /^(sign|lamp|scrape)/.test(o.kind), hard = clamp((Math.max(0.05, o.v) / SCALE[o.kind][1]) ** 1.1, 0.12, 1.5);
    const src = C.createBufferSource(), g = C.createGain(), own = C.createBiquadFilter(), tilt = C.createBiquadFilter();
    src.buffer = b; src.playbackRate.value = (o.rate || 1) * rnd(0.965, 1.035); g.gain.value = Math.min(db(level - e.lufs) * QUIET, PEAK / e.peak);
    own.type = 'lowpass'; own.Q.value = 0.5; own.frequency.value = Math.min(o.lp || 20000, o.lp === 20000 ? 20000 : 19000 * hard + 900); tilt.type = 'highshelf'; tilt.frequency.value = 3200; tilt.gain.value = rnd(-1.5, 1.5);   // (no two alike)
    v.lp = C.createBiquadFilter(); v.lp.type = 'lowpass'; v.lp.Q.value = 0.5; v.near = C.createGain(); v.pan = C.createPanner(); v.pan.panningModel = 'HRTF'; v.pan.rolloffFactor = 0; v.pan.channelCount = 2;
    src.connect(own).connect(tilt).connect(g).connect(v.lp).connect(v.near).connect(v.pan).connect(this.sound.bus[metal ? 'ambient' : 'weapon']);
    const send = o.send ?? (metal ? 0.14 : 0.03); if (send) { const s = C.createGain(); s.gain.value = send; v.near.connect(s).connect(this.sound.room); }
    this.aim(v, 0); src.start(t); Object.assign(v, { src, g, rough, t0: t, end: t + b.duration / src.playbackRate.value + 0.05 }); this.voices.push(v); return v;
  }
  stop(v, fadeS = 0.1) { if (!v?.src || v.gone) return; v.gone = true; const t = this.C.currentTime; v.g.gain.setTargetAtTime(0, t, fadeS / 3); v.src.stop(t + fadeS * 1.5); v.end = t + fadeS * 1.5; }
  /** One of these, not the one it was the last time. */
  pick(what, list) { const l = list.length > 1 ? list.filter((n) => n !== this.last[what]) : list; return (this.last[what] = l[(Math.random() * l.length) | 0]); }

  // ---------------------------------------------------------------- road signs and street lamps
  /** A road sign (roadsigns.js) is hit at `v` m/s, by a car or a man on foot; `down`: it goes over. S: { x, y, z, top }. */
  sign(S, v, down, foot) {
    if (!this.has('Sign_HeavyHit_all', 'SignPole_BendAndFall_break', 'StreetSign_FullDestruction_hit', 'StreetSign_Knockdown_hit')) return false;
    const low = { x: S.x, y: S.y + 0.7, z: S.z }, up = { x: S.x, y: S.y + S.top - 0.3, z: S.z };
    if (!down) { this.play('Sign_HeavyHit_all', { ...up, kind: 'signHit', v, lp: foot ? 5000 : 0 }); if (!foot && v > 2.4) this.play('SignPole_BendAndFall_bend', { ...low, kind: 'signHit', v, add: -7, delay: 0.03 }); return true; }
    const how = foot ? 'Knockdown' : v < 7.5 ? 'Bend' : 'Destruction'; this.memo.set(S, how);
    if (how === 'Knockdown') this.play('StreetSign_Knockdown_hit', { ...low, kind: 'signDown', v: v + 2 });               // (a running man weighs little, but the pole he takes down is the same)
    else if (how === 'Destruction') this.play('StreetSign_FullDestruction_hit', { ...low, kind: 'signDown', v });
    else { this.play('Sign_HeavyHit_all', { ...up, kind: 'signDown', v, add: -4 }); this.play('SignPole_BendAndFall_break', { ...low, kind: 'signDown', v, add: -4 }); }
    return true;
  }
  /** ...and has come down: `w` is how fast it turned about its foot (rad/s). */
  signLands(S, w) {
    const how = this.memo.get(S) || (this.has('SignPole_BendAndFall_land', 'MetalPole_HitsPavement_all') ? 'Bend' : null), f = S.fall, v = w * S.top, at = (k) => ({ x: S.x + f.dx * S.top * k, y: S.y + 0.1, z: S.z + f.dz * S.top * k }); this.lie(S, S.top, 1);
    if (!how) return false;
    const name = this.pick('sign', how === 'Destruction' ? ['StreetSign_FullDestruction_land', 'MetalPole_HitsPavement_all'] : how === 'Bend' ? ['SignPole_BendAndFall_land', 'MetalPole_HitsPavement_all'] : ['StreetSign_Knockdown_land', 'MetalPole_HitsPavement_all']);
    this.play(name, { ...at(0.6), kind: 'signLand', v });
    if (name.startsWith('MetalPole')) this.play('SignPlate_RattleAndSettle_all', { ...at(1), kind: 'signLand', v, add: -4, delay: 0.035 });   // (that one is the bare pole: the plate at its end rattles for itself)
    return true;
  }
  /** A street lamp (lamps.js) is hit by a car at `v` m/s; `down`: it goes over. */
  lamp(L, v, down) {
    if (!this.has('StreetLamp_KnockedOver_clang', 'StreetLamp_KnockedOver_hit', 'StreetLamp_FullDestruction_hit')) return false;
    const at = { x: L.x, y: L.y + 0.8, z: L.z };
    if (!down) { this.play('StreetLamp_KnockedOver_clang', { ...at, kind: 'lampHit', v }); return true; }
    const how = v > 15 ? 'Full' : 'Over'; this.memo.set(L, how);
    this.play(how === 'Full' ? 'StreetLamp_FullDestruction_hit' : 'StreetLamp_KnockedOver_hit', { ...at, kind: 'lampDown', v });
    if (how === 'Full') this.play('StreetLamp_KnockedOver_clang', { ...at, y: L.y + 2, kind: 'lampDown', v, add: -4, rate: 0.94 });             // (the whole post rings with a blow like that)
    return true;
  }
  lampLands(L, w, high) {
    const how = this.memo.get(L) || (this.has('StreetLamp_KnockedOver_land', 'LampPost_FallsOnConcrete_all') ? 'Over' : null), f = L.fall, v = w * high, at = (k) => ({ x: L.x + f.dx * high * k, y: L.y + 0.1, z: L.z + f.dz * high * k }); this.lie(L, high, 0.8);
    if (!how) return false;
    const name = how === 'Full' ? 'StreetLamp_FullDestruction_land' : this.pick('lamp', ['StreetLamp_KnockedOver_land', 'LampPost_FallsOnConcrete_all']);
    this.play(name, { ...at(0.6), kind: 'lampLand', v });
    if (how !== 'Full') this.play('LampLantern_GlassBreak_all', { ...at(1), kind: 'lampLand', v, add: -5 });                 // the lantern, where it comes down
    return true;
  }
  /** A post lies in the street: a car that goes over it drags it along. */
  lie(P, len, rate) { this.lying.push({ P, len, rate, t: this.C.currentTime + 0.25, car: null, voice: null }); if (this.lying.length > 24) this.lying.shift(); }
  dragged(G, now) {
    const E = this.eye;
    for (const q of this.lying) {
      const f = q.P.fall; if (!f || now < q.t || Math.abs(q.P.x - E.x) > 70 || Math.abs(q.P.z - E.z) > 70) continue;
      let by = null;
      for (const c of G.cars) if (Math.abs(c.x - q.P.x) < 9 && Math.abs(c.z - q.P.z) < 9 && c.speed > 2 && [0.35, 0.65, 0.95].some((k) => c.distTo(q.P.x + f.dx * q.len * k, q.P.z + f.dz * q.len * k) < 0.05)) { by = c; break; }
      if (by && !q.car) { q.voice = this.play('Metal_ScrapeAndClash_all', { x: q.P.x + f.dx * q.len * 0.6, y: q.P.y + 0.1, z: q.P.z + f.dz * q.len * 0.6, kind: 'scrape', v: by.speed, rate: q.rate }); q.off = 0; }
      else if (!by && q.voice?.src && !q.voice.gone && (q.off = (q.off || 0) + 0.06) > 0.4 && now - q.voice.t0 > 0.9) { this.stop(q.voice, 0.3); q.voice = null; q.t = now + 1; }
      q.car = by;
    }
  }

  // ---------------------------------------------------------------- on cars (carhits.js)
  /** A bullet or a blade meets `what` ('metal', 'sheet', 'glass') of a car at `at`: the sound of `from` (carhits.js ROUNDS snd, 'MCH'), `k` 0..1 how hard. Pellets and bursts: no more than one every 45 ms. */
  strike(what, from, at, k = 1, dull = false) {
    const now = this.C.currentTime, key = what === 'glass' ? 'g' : 'm'; if (now - (this.struck?.[key] ?? -9) < 0.045) return; (this.struck ??= {})[key] = now;
    const name = `${from}_Hit_${what === 'glass' ? 'Glass' : what === 'sheet' ? 'Sheet' : 'Metal'}`, e = this.index?.[name]; if (!e) return;
    this.play(`${name}_${this.pick(name, Object.keys(e))}`, { x: at.x, y: at.y, z: at.z, kind: from === 'MCH' ? 'hitBlade' : what === 'glass' ? 'hitGlass' : 'hitMetal', v: 8 * k, lp: dull ? 2600 : 0 });
  }

  // ---------------------------------------------------------------- blows
  /** A fist or a foot lands: at (x, y, z), `power` as in fist.js MOVES, `id` the move; `ko`: it puts him down for good; `up`: he takes it on his feet. */
  blow({ x, y, z, id = 'cross', power = 0.6, ko = false, up = false, info = null }) {
    if (!this.has('Punch_FaceImpact_all', 'BodyBlow_Heavy_all', 'HitAndCollapse_hit', 'CinematicImpact_Layered_all')) return false;
    const v = 4.6 + power * 4.2, o = { x, y, z, kind: 'blow', v }, body = id === 'kick' || id === 'roundhouse' || id === 'stomp' || id === 'hook_r', now = this.C.currentTime; let name = body ? 'BodyBlow_Heavy_all' : 'Punch_FaceImpact_all';
    if (ko && power >= 1 && now - this.big > 15) { name = 'CinematicImpact_Layered_all'; this.big = now; } else if (ko) name = 'HitAndCollapse_hit';   // (the big one is for a finisher, and rare)
    else if (up && power >= 0.85) { if (body) name = 'Knockback_Stagger_shove'; this.play('Knockback_Stagger_steps', { ...o, y: y - 1.3, v: v * 0.42, delay: 0.2 }); }
    this.play(name, o); if (ko && info) this.memo.set(info, 'ko'); return true;   // (info: what his fall is told of it, deaths.js)
  }
  /** He is knocked back on his heels (the player: combat.js). */
  stagger(x, y, z) { return !!this.play('Knockback_Stagger_steps', { x, y, z, kind: 'blow', v: 3, delay: 0.08 }); }
  /** A car hits somebody at `v` m/s. */
  runOver(x, y, z, v) { return !!this.play('BodyBlow_Heavy_all', { x, y: y + 0.8, z, kind: 'blow', v, rate: 0.93 }); }
  /** Somebody is thrown against a wall. */
  wall(key, x, y, z, v) {
    const now = this.C.currentTime, m = this.state(key); if (v < 1.2 || now - m.wall < 0.6) return true; m.wall = now;
    return !!this.play('WallCollision_Body_all', { x, y: y + 0.9, z, kind: 'fall', v });
  }

  // ---------------------------------------------------------------- falls
  state(key) { let m = this.memo.get(key); if (!m) this.memo.set(key, (m = { t: -9, v: 0, wall: -9, steps: false })); return m; }
  /** What somebody lies on: 'hard' (a pavement, a floor), 'road' or 'soft' (earth and grass). */
  floor(x, z) { const s = this.sound.cars, G = this.G; if (!s || !G) return 'road'; const k = s.surface(G, x, z); return k === 'Cobble' ? 'hard' : k === 'Asphalt' || k === 'WetAsphalt' ? 'road' : 'soft'; }
  /** He loses his footing and will hit the ground in `T` s (deaths.js, for the falls that stagger): the steps, ending as he lands (feet only: far under the landing). */
  stumble(key, x, y, z, T) { const b = this.buffers.get('Stumble_AndFall_steps'); if (!b || T < 0.3) return; const m = this.state(key), late = T - b.duration; if (late < -0.35) return; m.steps = true; this.play('Stumble_AndFall_steps', { x, y, z, kind: 'fall', v: 1.2, lp: 20000, delay: Math.max(0, late) }); }
  /**
   * Part of him hits the ground at `v` m/s. `slide`: how fast he goes on along it (m/s); `last`: nothing more of the fall is to come; `dead`; `back`: flat on his back. One body is one sound: the
   * smaller landings of a fall (a knee, an arm) are only heard by themselves, or well after the big one.
   */
  land(key, { x, y = 0, z, v, slide = 0, last = false, dead = false, back = false, info = null }) {
    if (!this.has('BodyFall_Concrete_all', 'BodyFall_Concrete_slap', 'BodyFall_Asphalt_all', 'BodyImpact_HeavyPavement_all', 'Stumble_AndFall_land', 'HitAndCollapse_land', 'BodySettle_ClothMovement_all', 'BodySettle_ClothMovement_soft')) return false;
    const m = this.state(key), now = this.C.currentTime, on = this.floor(x, z), soft = on === 'soft', o = { x, y: y + 0.2, z, kind: 'fall', v, lp: soft ? 1700 : 0, add: soft ? -4 : 0 };
    if (!(now - m.t < (m.flat ? 0.75 : 0.34) && v < m.v * 1.35)) {                                                          // (flat: his back and arms are in that sound already)
      if (now - m.t < 0.34) this.stop(m.voice, 0.05);
      let name;
      if (v < 1.5) name = 'BodySettle_ClothMovement_soft';                                                                // laid down, or let down: cloth and a hand, no thump
      else if (v < 2.5 || (m.v > v && now - m.t < 1.2)) { name = 'BodyFall_Concrete_slap'; if (m.v > v) o.add -= 4; }          // a knee, an elbow, an arm
      else if (v > 4.8) name = 'BodyImpact_HeavyPavement_all';                                                            // thrown
      else if (info && this.memo.get(info) === 'ko') { name = 'HitAndCollapse_land'; this.memo.delete(info); } else if (m.steps) { name = 'Stumble_AndFall_land'; m.steps = false; }
      else name = on === 'hard' ? 'BodyFall_Concrete_all' : 'BodyFall_Asphalt_all';
      if (back && /^BodyFall_(Concrete|Asphalt)_all$/.test(name) && this.has('Knockdown_GroundHit_all') && Math.random() < 0.65) { name = 'Knockdown_GroundHit_all'; if (on !== 'hard') o.lp = o.lp || 9000; }   // knocked off his feet: mostly this one, and a road is rougher and duller than a slab
      m.flat = name.startsWith('Knockdown');
      if (name === 'BodyFall_Concrete_slap' && on !== 'hard') o.lp = Math.min(o.lp || 20000, 6500);
      const p = this.play(name, o); m.voice = p?.src ? p : null; m.t = now; m.v = v;
      if (name.startsWith('BodyImpact') && slide > 2.5 && !soft) this.play('BodyFall_Asphalt_all', { ...o, v: Math.min(3.5, slide * 0.45), delay: 0.16 });          // ...and skids along the road
    }
    if (last && v >= 1.5) this.play(dead ? 'BodySettle_ClothMovement_soft' : 'BodySettle_ClothMovement_all', { ...o, kind: 'settle', v: 1, delay: rnd(0.55, 0.9), lp: 9000, add: 0 });   // the coat and the arms come to rest, hardly heard
    return true;
  }
}
