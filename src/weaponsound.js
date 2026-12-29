// The weapons' own sounds: seven weapons, 209 sounds, made and picked by ear in the weapon library (WEAPON_AUDIO), turned into assets/audio/weapons by
// tools/weaponsounds/convert.py. audio.js calls in here for every shot, reload, draw, dry fire and cut, and falls back on its synthesized ones while a file is not there.
//
//   a shot        four things at once: the shot, dry; the echo of the place he stands in (a street, a room, a hangar, open country, the car's window); the bolt or the
//                 slide; and the case, which is heard when the one that flew out of the gun comes down (weaponrig.js Props), on whatever it comes down on
//   a burst       the rounds are put on the audio clock exactly a round apart, not on the frames; the echo is heard with the first and the last of them
//   reloading     each sound at its own moment of the animation (RELOAD), in the game's time: broken off, the rest is not heard
//   other people  their shots in 3D from where they stand, late by the way through the air, a different recording near by, further off and far away (RANGE), into the
//                 street's echo; a soldier's round that misses cracks past, and what misses is heard where it strikes
//   hits          a round of his into a wall, the ground or the sea, after its flight there and the way of the sound back. (Cars: carhits.js, impactsound.js)
//   carrying      the sling, the magazine and the blade with every step: barely there, as the steps themselves
//   how loud      as in life: a shot is far louder than anything a hand does to a gun. LEVEL sets them all against the rest of the game, SHOT how loud and how deep the shots are,
//                 QUIET how far each kind of handling is under what the files hold (dB)
import { clamp } from './util.js';
import { soundFiles } from './soundfiles.js';
import { raycast } from './world.js';
import { ground } from './ground.js';
import { airy } from './impactsound.js';
import { inShop } from './shops.js';

const DIR = 'assets/audio/weapons/', AIR = 343, rnd = (a, b) => a + Math.random() * (b - a), db = (x) => 10 ** (x / 20);
/** The game's weapons in the library. */
export const CODE = { pistol: 'BER', revolver: 'C96', smg: 'TOM', shotgun: 'REM', rifle: 'AK47', sniper: 'K98', machete: 'MCH' };
/** All of it, against the rest of the mix. At 1 each file is as loud as it was approved, but for SHOT and QUIET. (Measured: levels() in tests/weaponsound-harness.js.) */
export const LEVEL = 1;
/** The shots, his and other people's. gain (dB); echo: what the street gives back (dB); top: where they are pressed together rather than clipped, against full scale; and by gun: rate: its pitch, 1 as recorded;
 *  low: its lows, below 170 Hz or `under` (dB); add: louder by (dB); echo: its echo by itself (dB); high: its highs, above 3000 Hz or `over` (dB: without them it is a shot in another room); box: the middle, round 750 Hz (dB); grit: how early its peaks are roughened (1 a little); punch: the weight of a bigger gun's shot under it from the first moment (whose, its pitch, only what is below so many Hz, dB); body, if it has one: the same shot under it an octave down with only what is below `deep` Hz left, the push in the chest (dB; too much of it and the crack is lost). */
export const SHOT = { gain: 4.5, echo: -6, top: 1.7, deep: 300, gun: {
  pistol: { rate: 0.92, low: 2.5, body: -4, high: 1, grit: 0.5, punch: ['sniper', 1.12, 1400, 0], add: 3, echo: -2.5 }, revolver: { rate: 0.93, low: 2.5, body: -5, add: 1.4, echo: -0.85 }, sniper: { rate: 0.93, low: 1.95, body: -4.55, add: 5 }, rifle: { rate: 0.97, low: 1, body: -11 },
  smg: { rate: 1.08, low: -15.1, under: 400, box: -4, high: 8.5, add: 9, echo: -2.48 }, shotgun: { rate: 1.06, low: -9, under: 340, add: 8, echo: -2.48 }, heli: { rate: 1.1, low: -14, under: 380, add: 4 },   // (heli: the helicopters' gun, the Thompson's shot)
} };
/** Everything a hand does, under what the files hold (dB). */
export const QUIET = { walk: -13, run: -13, crouch: -14, away: -13, draw: -11, aim: -10, guard: -8, turn: -10, scope: -6, reload: -5, dry: -4, act: -3, after: -4, case: -4, mag: -7, swing: -3 };
// The numbers of each gun's sounds. shot: near by, further off, far away; echo: street, indoors, open country, out of a car; act: the bolt or slide with the shot; rattle: the magazine under fire;
// open: it stays open after the last round; hit: concrete, earth, water
const GUN = {
  sniper:   { shot: ['015', '016', '017'], echo: ['018', '019', '020'], cases: ['021', '022'], dry: '013', hit: ['025', '026', '028'], speed: 760, wet: 1.5 },
  revolver: { shot: ['016', '017', '018'], echo: ['019', '020', '021', '022'], act: '008', open: '009', cases: ['023', '024'], dry: '015', hit: ['028', '029'], speed: 400, wet: 1.05 },
  smg:      { shot: ['016', '017', '018'], echo: ['019', '020', '021', '022'], act: '008', rattle: '009', cases: ['023', '024'], dry: '015', hit: ['028', '029'], speed: 285, wet: 0.7 },
  rifle:    { shot: ['015', '016', '017'], echo: ['019', '020', '021'], act: '008', rattle: '009B', cases: ['023', '024'], dry: '014', hit: ['028', '029'], speed: 715, wet: 1 },
  shotgun:  { shot: ['015', '016', '017'], echo: ['018', '019', '020'], cases: ['022', '023'], dry: '014', hit: ['026', '027', '029'], speed: 350, wet: 1.3 },
  pistol:   { shot: ['016', '017', '018'], echo: ['019', '020', '021', '022'], act: '008', open: '009', cases: ['023', '024'], dry: '015', hit: ['028', '029'], speed: 300, wet: 0.9 },
};
/** From how far off a shot is the one recorded for further away, and from how far the one for far away (m). */
export const RANGE = { sniper: [60, 300], revolver: [50, 200], smg: [50, 200], rifle: [30, 200], shotgun: [30, 200], pistol: [15, 150] };
/** After the shot: [seconds, sound, only if]. */
const AFTER = {
  sniper: [[0.23, '008', (o) => !o.reloads]],                                       // (with the last round the reload's own hand opens it)
  shotgun: [[0.19, '008'], [0.43, '009', (o) => o.left > 0], [0.43, '010', (o) => !o.left]],
};
/** Reloading: [seconds, sound, only if]. With the animations in weaponrig.js, at the lengths in combat.js WEAPONS (`of`: the length these moments are for). */
const RELOAD = {
  sniper: { of: 2.6, at: [[0.11, '009'], [0.78, '010'], [1, '011'], [1.37, '011'], [1.73, '011'], [1.98, '012']] },
  revolver: { of: 2.3, at: [[0.17, '010', (o) => !o.empty], [0.656, '011'], [1.083, '012'], [1.222, '013', null, (o) => (o.need > 7 ? 'ten' : o.need > 4 ? 'about six' : 'about three')], [1.738, '014']] },
  smg: { of: 2.1, at: [[0.276, '010'], [0.802, '011'], [1.314, '012'], [1.639, '013'], [1.85, '014', (o) => o.empty]] },
  rifle: { of: 1.9, at: [[0.283, '010'], [0.75, '011'], [1.22, '012'], [1.63, '013', (o) => o.empty]] },
  shotgun: { of: 2.4, at: [[0.22, '011', (o) => !o.empty], ...[0.582, 1.012, 1.442, 1.872].map((t) => [t, '012', (o) => !o.empty]), [0.7, '011', (o) => o.empty], ...[1.012, 1.282, 1.562, 1.842].map((t) => [t, '012', (o) => o.empty]), [2.07, '008', (o) => o.empty], [2.2, '009', (o) => o.empty]] },
  pistol: { of: 1.1, at: [[0.08, '010'], [0.29, '011'], [0.6, '012'], [0.735, '013'], [0.84, '014', (o) => o.empty]] },
};
/** How many of a kind may sound at once, and what happens to one too many: 'old' the oldest makes room, 'no' it is not started, 'low' the quietest makes room. */
const GROUP = { shot: [8, 'old'], body: [5, 'old'], echo: [4, 'old'], act: [6, 'old'], hit: [8, 'low'], casing: [4, 'no'], swing: [2, 'old'], foley: [4, 'no'] };

/** What other people's guns need: the police's Beretta, the soldiers' AK-47, the helicopters' gun; and the Kar98k's shot, the punch under the Beretta's (SHOT). */
const OTHERS = [...['pistol', 'rifle', 'smg'].map((id) => [id, [...GUN[id].shot, ...GUN[id].hit]]), ['rifle', ['018B', '022']], ['sniper', ['015']]];
const fileOf = (code, take) => `${DIR}${code.replace('-', '_')}_${take}.ogg`;
/** The sounds of a weapon (or those numbers of it): what is heard when it fires comes first. */
function codes(index, id, nums) {
  if (nums) return nums.map((n) => `${CODE[id]}-${n}`); const g = GUN[id], first = g ? [...g.shot, ...g.echo, g.act].filter(Boolean) : [];
  return [...new Set([...first.map((n) => `${CODE[id]}-${n}`), ...Object.keys(index).filter((c) => c.startsWith(`${CODE[id]}-`))])];
}
/** The files of the weapons' sounds: { first: those of the guns he has (`ids`), the machete's and other people's; rest } (audio.js preloadSounds). */
export async function weaponFiles(ids) {
  const index = await soundFiles.json(`${DIR}weapons.json`), first = new Set(), files = (code) => (index[code]?.t || []).map((_, i) => fileOf(code, i + 1));
  for (const [id, nums] of [...ids.filter((id) => CODE[id]).map((id) => [id, null]), ...OTHERS]) for (const code of codes(index, id, nums)) for (const f of files(code)) first.add(f);
  return { first: [...first], rest: Object.keys(index).flatMap(files).filter((f) => !first.has(f)) };
}

export class WeaponSounds {
  constructor(sound) {
    this.sound = sound; this.C = sound.ctx; this.index = null; this.buffers = new Map(); this.asked = new Set(); this.lost = false; this.voices = []; this.last = {}; this.due = []; this.G = null;
    this.burst = null; this.was = { aim: false, guard: false, heading: 0, turnT: 0 }; this.spot = { t: -9, x: 0, z: 0, kind: 'street' }; this.dt = 1 / 60; this.passT = -9; this.log = null;
    this.ready = soundFiles.json(`${DIR}weapons.json`).then((j) => { this.index = j; this.others(); }).catch((e) => { this.lost = true; console.warn('weapon sounds: could not load', e?.message || e); });
  }

  // ---------------------------------------------------------------- the files
  /** What other people's guns need: the police's Beretta, the soldiers' AK-47, the helicopters' gun. */
  others() { for (const [id, nums] of OTHERS) this.want(id, nums); }
  /** Load a weapon's sounds (all of them, or those numbers): those that are there already at once. */
  want(id, nums = null) {
    if (!this.index || !CODE[id]) return;
    for (const code of codes(this.index, id, nums)) {
      if (!this.index[code] || this.asked.has(code)) continue; this.asked.add(code);
      this.index[code].t.forEach((_, i) => { const url = fileOf(code, i + 1), key = `${code}/${i + 1}`, there = soundFiles.peek(url); if (there) this.buffers.set(key, there); else soundFiles.buffer(url).then((b) => this.buffers.set(key, b), () => { this.lost = true; }); });
    }
  }
  /** Is this sound there, every take of it? */
  has(code) { const e = this.index?.[code]; if (!e) return false; if (e.ok) return true; return (e.ok = e.t.every((_, i) => this.buffers.has(`${code}/${i + 1}`))); }
  /** Are all the sounds of a weapon there? (If not, the synthesized ones are heard; but a shot only needs its own recording: fired.) */
  got(id) { const c = CODE[id]; if (!this.index || !c) return false; if ((this.full ??= {})[id]) return true; return (this.full[id] = Object.keys(this.index).filter((k) => k.startsWith(`${c}-`)).every((k) => this.has(k))); }
  /** One of its takes, of those meant for `k` if it has such, and not one of the last two (of a few: not the last). */
  pick(code, k = null) {
    const e = this.index[code], fit = e.t.map((t, i) => i + 1).filter((i) => !e.t[i - 1].k || !k || e.t[i - 1].k.startsWith(k)), all = fit.length ? fit : e.t.map((t, i) => i + 1), key = `${code}|${k || ''}`, last = (this.last[key] ??= []);
    const keep = all.length > 3 ? 2 : all.length > 1 ? 1 : 0, free = all.filter((i) => !last.slice(-keep || last.length).includes(i) || !keep), i = free[(Math.random() * free.length) | 0]; last.push(i); if (last.length > 2) last.shift(); return i;
  }

  // ---------------------------------------------------------------- playing one
  /** Room for one more of its kind? (`rough`: how loud it will be, dB.) */
  room(group, rough) {
    const [most, how] = GROUP[group], V = this.voices.filter((v) => v.group === group && !v.gone); if (V.length < most) return true; if (how === 'no') return false;
    const q = how === 'old' ? V.reduce((m, v) => (v.t0 < m.t0 ? v : m)) : V.reduce((m, v) => (v.rough < m.rough ? v : m)); if (how === 'low' && q.rough > rough) return false;
    this.stop(q, group === 'echo' ? 0.1 : 0.05); return true;
  }
  stop(v, s = 0.05) { if (!v?.src || v.gone) return; v.gone = true; const t = this.C.currentTime; v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, s / 3); try { v.src.stop(Math.max(t, v.t0) + s * 1.5); } catch { /* it had ended */ } }
  /**
   * Play a take of `code`. o: k (which takes), group, at (audio clock; now), from (s into the file), add (dB), pitch and vary (how much no two are alike: a share, dB), tag (stopTag); and x, y, z if it is heard from
   * a place in the world, else it is his own, at his ear, as it was approved. plain: only left and right (what drops at his feet: the ears' model takes the highs off it). wet: how much of it goes into the street's echo. Returns the voice, or null.
   */
  play(code, o = {}) {
    if (!this.has(code)) return null;
    const e = this.index[code], group = o.group || 'foley', C = this.C, now = C.currentTime, far = o.x !== undefined, v = { code, group, tag: o.tag, x: o.x, y: o.y, z: o.z, reach: o.reach || e.r, flat: o.flat, plain: o.plain, sky: o.sky }; let t = Math.max(o.at || 0, now + 0.002), h = null;
    if (far) { this.behind(v); h = this.heard(v); if (h.gain < 0.004) return null; if (!o.onTime) t += h.d / AIR; }
    const rough = e.u + (o.add || 0) + (h ? 20 * Math.log10(h.gain) : 0); if (rough < -66 || !this.room(group, rough)) return null;
    const i = o.take || this.pick(code, o.k), b = this.buffers.get(`${code}/${i}`), src = C.createBufferSource(), g = C.createGain(), pitch = o.pitch ?? 0.03, vary = o.vary ?? 1.5;
    src.buffer = b; src.playbackRate.value = (o.rate || 1) * (1 + rnd(-pitch, pitch)); const gain = LEVEL * db((o.add || 0) + rnd(-vary, vary)), from = o.from || 0;
    if (from > 0 || o.fade) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + (o.fade || 0.015)); } else g.gain.value = gain;
    const out = o.gun ? this.barrel(o.gun) : this.sound.bus.weapon; let end = g;
    if (o.lp) { const f = C.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.value = o.lp; src.connect(f).connect(g); } else src.connect(g);
    if (far) {
      v.lp = C.createBiquadFilter(); v.lp.type = 'lowpass'; v.lp.Q.value = 0.5; v.near = C.createGain(); v.pan = C.createPanner(); v.pan.panningModel = o.plain ? 'equalpower' : 'HRTF'; v.pan.rolloffFactor = 0;
      g.connect(v.lp).connect(v.near).connect(v.pan).connect(out); end = v.near; this.aim(v, 0, h);
    } else g.connect(out);
    const wet = (o.wet ?? 0) * e.s; if (wet > 0) { const s = C.createGain(); s.gain.value = wet; end.connect(s).connect(this.sound.room); }
    src.start(t, from); Object.assign(v, { src, g, rough, t0: t, end: t + (b.duration - from) / src.playbackRate.value + 0.05, take: i }); this.voices.push(v); this.log?.({ code, take: i, t, rough, d: h?.d, k: e.t[i - 1].k, group }); return v;
  }
  /** What every shot goes through on its way out: the lows of the gun, `id`; then for all of them louder, and the peaks pressed together softly where they would clip. */
  barrel(id) {
    const C = this.C, B = (this.barrels ??= {}); if (B[id]) return B[id];
    if (!this.press) {
      const g = (this.press = C.createGain()), f = C.createWaveShaper(), n = 8193, y = new Float32Array(n), W = 8; for (let i = 0; i < n; i++) y[i] = SHOT.top * Math.tanh((((i / (n - 1)) * 2 - 1) * W) / SHOT.top);
      f.curve = y; f.oversample = '2x'; g.gain.value = db(SHOT.gain) / W; g.connect(f).connect(this.sound.bus.weapon);
    }
    const S = SHOT.gun[id], f = (type, hz, gain, q = 0.7) => { const n = C.createBiquadFilter(); n.type = type; n.frequency.value = hz; n.gain.value = gain; n.Q.value = q; return n; }, low = (B[id] = f('lowshelf', S.under || 170, S.low)); let end = low;
    if (S.box) end = end.connect(f('peaking', 750, S.box)); if (S.high) end = end.connect(f('highshelf', S.over || 3000, S.high));
    if (S.grit) { const w = C.createWaveShaper(), n = 8193, y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = Math.tanh(((i / (n - 1)) * 2 - 1) * 4 * S.grit) / S.grit; w.curve = y; w.oversample = '2x'; const g = C.createGain(); g.gain.value = 0.25; end = end.connect(g).connect(w); }
    end.connect(this.press); return low;
  }
  /** A shot: the recording, and its body under it. `id`: whose (SHOT.gun). */
  bang(id, code, o) {
    const S = SHOT.gun[id]; if (S.add) o.add = (o.add || 0) + S.add; const v = this.play(code, { ...o, group: 'shot', pitch: 0.015, vary: 1, rate: S.rate, gun: id });
    if (v && S.body !== undefined) this.play(code, { ...o, group: 'body', take: v.take, pitch: 0.01, vary: 0.5, rate: S.rate / 2, lp: SHOT.deep, add: (o.add || 0) + S.body, wet: 0, gun: id });
    if (v && S.punch && code.endsWith(`-${GUN[id]?.shot[0]}`)) { const [from, rate, lp, add] = S.punch; this.play(`${CODE[from]}-${GUN[from].shot[0]}`, { ...o, group: 'body', pitch: 0.01, vary: 0.5, rate, lp, add: (o.add || 0) + add, wet: 0, gun: id }); } return v;
  }
  stopTag(tag, s = 0.05) { this.due = this.due.filter((q) => q.tag !== tag); for (const v of this.voices) if (v.tag === tag) this.stop(v, s); }
  /** In `t` seconds of the game's time: fn(how far into this frame, s). */
  later(t, tag, fn) { this.due.push({ t, tag, fn }); }

  // the ear is the camera, as for the hits and falls (impactsound.js)
  get eye() { return this.sound.impacts.eye; }
  behind(v) { v.look = 0.2; if (v.sky) return; const E = this.eye, g = this.G?.grid; v.wall = !!g && raycast(g, E.x, Math.max(E.y, 0.3), E.z, v.x, v.y + 0.3, v.z) < 0.96; }
  /** How it is heard from here. `flat`: a shot, whose loudness falls more slowly (law below); reach: from where on it is not heard at all. */
  heard(v) {
    const E = this.eye, d = Math.hypot(v.x - E.x, v.y - E.y, v.z - E.z), inside = this.sound.cars?.ear.inside || 0, end = clamp((v.reach - d) / (v.reach * 0.2), 0, 1);
    return { d, gain: (v.flat ? shotFade(d) : d > 5 ? 7 / (d + 2) : 1) * end * (v.wall ? 0.42 : 1) * (1 - 0.4 * inside), lp: Math.min(v.sky ? Math.max(8000, airy(d)) : airy(d), v.wall ? 1500 : 20000, 20000 - 18200 * inside) };
  }
  aim(v, tau, h = this.heard(v)) {
    const E = this.eye, t = this.C.currentTime, set = (p, x) => (tau ? p.setTargetAtTime(x, t, tau) : p.setValueAtTime(x, t)), dx = v.x - E.x, dy = v.y - E.y, dz = v.z - E.z, near = Math.min(1, h.d / 2), k = near / (h.d || 1), at = (a) => (dx * a[0] + dy * a[1] + dz * a[2]) * k;
    set(v.near.gain, h.gain * (v.plain ? 1.414 : 1)); set(v.lp.frequency, h.lp); set(v.pan.positionX, at(E.r)); set(v.pan.positionY, at(E.u)); set(v.pan.positionZ, at(E.b) - (1 - near) - 0.001);
  }

  // ---------------------------------------------------------------- where he is, and what is under a thing
  /** What the place he stands in does to a shot: { kind: 'street', 'in' or 'open', k: which of its takes }. */
  place() {
    const G = this.G, S = this.spot, P = G.player.inCar || G.player, now = this.C.currentTime; if (now - S.t < 1.5 && Math.hypot(P.x - S.x, P.z - S.z) < 3) return S;
    S.t = now; S.x = P.x; S.z = P.z; S.k = null; const y = ground.y(P.x, P.z) + (P.y || 0), hall = this.hall(P.x, P.z);
    if (G.bank?.indoors) { S.kind = 'in'; S.k = 'big room'; return S; }
    if (hall) { S.kind = 'in'; S.k = hall; return S; }
    if (inShop(P.x, P.z)) { S.kind = 'in'; S.k = 'room'; return S; }
    let walls = 0, near = 0, far = 0; const roof = raycast(G.grid, P.x, y + 1.9, P.z, P.x, y + 13, P.z) < 0.999;
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832, d = 85 * raycast(G.grid, P.x, y + 2.4, P.z, P.x + Math.sin(a) * 85, y + 2.4, P.z + Math.cos(a) * 85); if (d < 84.9) far++; if (d < 40) walls++; if (d < 14) near++; }
    if (roof && near >= 9) { S.kind = 'in'; S.k = near === 12 ? 'room' : 'big room'; return S; }
    if (walls >= 4 || far >= 6) { S.kind = 'street'; return S; }   // (the second: a wide avenue or a square, its houses throw the shot back too)
    S.kind = 'open'; let trees = 0, high = 0; for (const b of G.grid.query(P.x - 22, P.z - 22, P.x + 22, P.z + 22, [])) if (b.small && b.hx < 0.8 && b.hz < 0.8 && b.h - y > 4) trees++;
    for (let i = 0; i < 8; i++) high = Math.max(high, ground.y(P.x + Math.sin(i * 0.7854) * 110, P.z + Math.cos(i * 0.7854) * 110) - y);
    S.k = trees >= 7 ? 'forest' : high > 12 ? 'hills' : 'coast'; return S;
  }
  /** The hangar (x, z) is in: 'garage', 'hangar' or null (and onSite: it is on the lot of a building or in the hangars' yard, so on a floor or paving). */
  hall(x, z) {
    for (const [id, cx, cz, ux, uz, bx, bz, L, D] of this.lots ??= (this.G.city?.heroes?.sites || []).filter((s) => s.hero && s.corner && s.u).map((s) => { const h = s.hero, m = s.m || 1, [ux, uz] = s.u, [bx, bz] = s.b || [uz * m, -ux * m]; return [h.id, ...s.corner, ux, uz, bx, bz, h.LA * (h.k || 1), h.LB * (h.kz || 1)]; })) {
      const dx = x - cx, dz = z - cz, a = dx * ux + dz * uz, b = dx * bx + dz * bz; if (!(a > 0 && a < L && b > 0 && b < D)) continue;
      const n = /^building1([3-7])$/.exec(id); if (n) return n[1] === '3' ? 'garage' : 'hangar'; this.onSite = true;
    }
    return null;
  }
  /** What is under (x, z): 'hard', or 'grass', 'earth', 'sand', 'dry' (a track). */
  under(x, z) {
    const G = this.G, s = this.sound.cars; if (!G || !s) return 'hard'; const k = s.surface(G, x, z); if (k === 'Gravel') return 'dry'; if (k !== 'Off') return 'hard';
    this.onSite = false; if (this.hall(x, z) || this.onSite || inShop(x, z) || G.bank?.indoors) return 'hard';
    const y = ground.y(x, z); return y < 2.2 && [0, 1, 2, 3].some((i) => ground.y(x + [28, -28, 0, 0][i], z + [0, 0, 28, -28][i]) < -0.2) ? 'sand' : 'grass';
  }

  // ---------------------------------------------------------------- his own gun
  /** He fires. o: left (rounds left), reloads (he reloads at once), late (s: how long ago in this frame the round was due), car. False: not loaded, make the old sound. */
  fired(w, o) {
    const id = w.id, g = GUN[id]; if (!g || !this.has(`${CODE[id]}-${g.shot[0]}`)) { this.want(id); return false; }   // (its shot is enough: whatever else is still on its way is heard as soon as it is there)
    const c = CODE[id], now = this.C.currentTime, B = this.burst, on = B && B.id === id && w.auto && B.quiet < w.rate + 2.5 * this.dt, lag = Math.min(0.034, this.dt); let t = now + 0.002 + Math.max(0, lag - (o.late || 0));
    if (on) { const next = B.t + w.rate; t = Math.abs(next - t) < 0.03 ? Math.max(now + 0.002, next + (t - next) * 0.08) : t; }                                        // (a round after the last one, to the sample)
    else { this.lastEcho(); this.burst = { id, n: 0, rate: w.rate, auto: !!w.auto }; }
    const b = this.burst; b.n++; b.t = t; b.quiet = 0; const S = o.car ? { kind: 'car' } : this.place(); b.place = { kind: S.kind, k: S.k };
    this.bang(id, `${c}-${g.shot[0]}`, { at: t });
    if (g.act) this.play(`${c}-${!o.left && g.open ? g.open : g.act}`, { group: 'act', at: t, pitch: 0.015, vary: 1, add: QUIET.act, gun: id }); if (g.rattle) this.play(`${c}-${g.rattle}`, { group: 'foley', at: t, pitch: 0.02, add: QUIET.act });
    if (!w.auto || (b.n === 1 && S.kind !== 'open')) this.echo(id, t, 0, b.place);
    this.stopTag('after'); for (const [s, n, when] of AFTER[id] || []) if (!when || when(o)) this.later(s, 'after', (d) => this.play(`${c}-${n}`, { group: 'act', at: this.C.currentTime + d, pitch: 0.015, vary: 1, add: QUIET.after, tag: 'after' }));
    return true;
  }
  /** The echo of a shot of his that went off at `t`, from `from` seconds after it. */
  echo(id, t, from, S) {
    const e = GUN[id].echo, n = S.kind === 'car' ? e[3] || e[0] : S.kind === 'in' ? e[1] : S.kind === 'open' ? e[2] : e[0]; return this.play(`${CODE[id]}-${n}`, { group: 'echo', at: t + from, from, k: S.kind === 'car' ? null : S.k, pitch: 0, vary: 1, add: SHOT.echo + (SHOT.gun[id].add || 0) * 0.6 + (SHOT.gun[id].echo || 0), gun: id });
  }
  /** The burst is over: the echo of its last round (its first moments are under the shot itself). */
  lastEcho() { const b = this.burst; this.burst = null; if (!b?.auto || (b.n < 2 && b.place.kind !== 'open')) return; this.echo(b.id, b.t, Math.max(0, this.C.currentTime + 0.003 - b.t), b.place); }
  /** Nothing in the magazine and nothing to put in. */
  dry(id) { const g = GUN[id]; return !!g && !!this.play(`${CODE[id]}-${g.dry}`, { group: 'act', pitch: 0.015, vary: 1, add: QUIET.dry }); }
  /** He reloads, in `len` seconds. o: empty, need (how many rounds go in). */
  reload(id, len, o) {
    const R = RELOAD[id]; if (!R || !this.got(id)) return false; this.stopTag('reload'); if (id !== 'shotgun') this.stopTag('after');
    for (const [s, n, when, k] of R.at) if (!when || when(o)) this.later((s * len) / R.of, 'reload', (d) => this.play(`${CODE[id]}-${n}`, { group: 'act', at: this.C.currentTime + d, k: k?.(o), pitch: 0.015, vary: 1, add: QUIET.reload, tag: 'reload' }));
    return true;
  }
  /** Out of one hand and into the other: `was` is put away, `id` drawn (null: his fists). Hardly more than cloth: soft at the start, without the bright clicks, the one running into the other; going through several, only the last is drawn. */
  swap(was, id) {
    this.stopTag('reload'); this.stopTag('after'); this.stopTag('hand', 0.18); if (id) this.want(id); if ((was && !this.got(was)) || (id && !this.got(id))) return false;
    if (was) this.play(`${CODE[was]}-002`, { group: 'foley', add: QUIET.away, fade: 0.09, lp: 2200, tag: 'hand' }); if (id) this.later(was ? 0.16 : 0.05, 'hand', (d) => this.play(`${CODE[id]}-001`, { group: 'foley', at: this.C.currentTime + d, add: QUIET.draw, fade: 0.09, lp: 2800, tag: 'hand' })); this.was.aim = false; return true;
  }
  scope() { this.play('K98-014', { group: 'foley', vary: 1, add: QUIET.scope }); }
  /** Something that flew or fell out of his gun meets the ground for the first time (weaponrig.js Props). what: 'case', 'mag', 'strip'. */
  lands({ what, id, empty }, x, y, z) {
    const c = CODE[id], u = this.under(x, z), hard = u === 'hard', o = { group: what === 'case' ? 'casing' : 'foley', x, y, z, plain: true, wet: 0.05, add: what === 'case' ? QUIET.case : QUIET.mag };
    if (what === 'case') return this.play(`${c}-${GUN[id].cases[hard ? 0 : 1]}`, { ...o, k: { grass: this.spot.k === 'forest' ? 'long' : 'grass', dry: 'bare', sand: 'sand' }[u] });
    if (this.G.player.inCar || !['pistol', 'revolver', 'smg', 'rifle'].includes(id)) return null;
    return this.play(`${c}-025`, { ...o, group: 'act', k: !hard ? 'soft' : what === 'strip' ? 'hard' : empty ? 'empty' : 'rounds left' });
  }
  /** The rounds of one shot of his have met something that is no car and nobody: the first of them that did, from `from`. hit: { x, y, z }. */
  struck(id, hit, from, own = true) {
    const g = GUN[id]; if (!g || !this.G) return null; const gy = ground.y(hit.x, hit.z), wet = gy < -0.35 && hit.y < 0.3, floor = hit.y < gy + 0.12, u = wet ? 'water' : floor ? this.under(hit.x, hit.z) : 'wall', c = CODE[id]; if (wet && !g.hit[2]) return null;
    const n = u === 'water' ? g.hit[2] : u === 'wall' || u === 'hard' ? g.hit[0] : g.hit[1], fly = Math.hypot(hit.x - from.x, hit.y - from.y, hit.z - from.z) / g.speed;
    return this.play(`${c}-${n}`, { group: 'hit', x: hit.x, y: wet ? 0 : hit.y, z: hit.z, at: this.C.currentTime + fly, k: { grass: 'grass', earth: 'earth', sand: 'sand', dry: 'dry', wall: 'concrete', hard: 'concrete' }[u], wet: 0.12, add: own ? 0 : -2 });
  }

  // ---------------------------------------------------------------- other people's guns
  /** A shot of somebody else's at (x, y, z). sky: out of a helicopter: nothing between, no roof in the way and little of its highs lost, and the near recording for longer (the others are dull ones). False: not loaded. */
  theirs(id, x, y, z, sky = false) {
    const g = GUN[id]; if (!g || !g.shot.every((n) => this.has(`${CODE[id]}-${n}`))) return false; const E = this.eye, d = Math.hypot(x - E.x, y - E.y, z - E.z) * rnd(0.94, 1.06), [mid, far] = RANGE[id], n = d < (sky ? 160 : mid) ? 0 : d < far ? 1 : 2, near = this.index[`${CODE[id]}-${g.shot[0]}`], e = this.index[`${CODE[id]}-${g.shot[n]}`];
    this.bang(sky ? 'heli' : id, `${CODE[id]}-${g.shot[n]}`, { x, y, z, sky, flat: true, reach: near.r, add: near.u - e.u, wet: g.wet * (0.45 + Math.min(1, d / 70)) * 0.55 }); return true;
  }
  /** Somebody's round goes past him, from `from` through `to`, and strikes something behind. */
  missed(id, from, to) {
    const G = this.G; if (!G) return; const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, d = Math.hypot(dx, dy, dz) || 1, now = this.C.currentTime, L = Math.min(3, 90 / d);
    if (id === 'rifle' && d < RANGE.rifle[0] && now - this.passT > 0.1) { this.passT = now; this.play('AK47-018B', { group: 'hit', x: to.x, y: to.y, z: to.z, at: now + d / GUN.rifle.speed, onTime: true, wet: 0.1 }); }   // (from further off the crack is in the shot's own recording)
    const k = raycast(G.grid, from.x, from.y, from.z, from.x + dx * L, from.y + dy * L, from.z + dz * L); let t = k < 0.999 ? k * L : Infinity;
    for (let s = 1; s < Math.min(t, L); s += 1 / d) if (from.y + dy * s < ground.y(from.x + dx * s, from.z + dz * s)) { t = s; break; }
    if (t !== Infinity && t > 0.3) this.struck(id, { x: from.x + dx * t, y: from.y + dy * t, z: from.z + dz * t }, from, false);
  }
  /** A soldier goes down with his rifle in his hand, and it hits the ground. */
  dropped(x, y, z) { return this.play('AK47-022', { group: 'hit', x, y, z, k: this.under(x, z) === 'hard' ? 'hard' : 'soft', wet: 0.1 }); }

  // ---------------------------------------------------------------- the machete
  /** The blade through the air; it lands in `lead` seconds. id: the move; linked: straight after another cut. */
  swing(id, lead, linked) {
    if (!this.got('machete')) return false; const code = id === 'heavy' ? 'MCH-013' : id === 'chop' ? 'MCH-014' : linked ? 'MCH-015' : 'MCH-012', at = lead - 0.02 - this.index[code].m;
    return !!this.play(code, { group: 'swing', at: this.C.currentTime + Math.max(0, at), from: Math.max(0, -at), add: QUIET.swing, tag: 'swing' });
  }
  /** It lands in somebody. */
  cut(add = 0) { return this.got('machete') && !!this.play('MCH-024', { group: 'act', add }); }

  // ---------------------------------------------------------------- carrying it
  /** One of his feet comes down (carsound.js walk). */
  step(P) {
    const c = this.G?.combat, w = c?.weapon, code = w && CODE[w.id]; if (!code || !this.got(w.id) || c.reloadT > 0 || this.G.bank?.acting) return; const how = P.crouch > 0.5 ? 'crouch' : Math.abs(P.speed || 0) > 3.6 ? 'run' : 'walk', m = code === 'MCH' ? 3 : 0;
    this.play(`${code}-0${String({ walk: 5, run: 6, crouch: 7 }[how] + m).padStart(2, '0')}`, { group: 'foley', add: QUIET[how], lp: 5000 });
  }

  /** Once a frame, after the camera is placed (main.js), in the game's time. */
  update(dt, G) {
    this.G = G; if (!this.index) return; const now = this.C.currentTime, C = G.combat, w = C.weapon; if (dt > 0) this.dt += (dt - this.dt) * 0.2;
    if (this.guns !== C.owned.size) { this.guns = C.owned.size; const ids = Object.keys(CODE).filter((id) => id === 'machete' || C.owned.has(id)); ids.sort((a, b) => (b === w.id) - (a === w.id)); for (const id of ids) this.want(id); }
    this.voices = this.voices.filter((v) => v.end > now); for (const v of this.voices) if (v.pan) { if ((v.look -= dt) <= 0) this.behind(v); this.aim(v, 0.04); }
    if (C.reloadT <= 0 && this.reloading) this.stopTag('reload'); this.reloading = C.reloadT > 0; if (G.dying && this.due.length) this.due.length = 0;
    for (const q of [...this.due]) if ((q.t -= dt) <= 0) { this.due.splice(this.due.indexOf(q), 1); q.fn(Math.max(0, q.t + dt)); }
    if (this.burst && (this.burst.quiet += dt) > this.burst.rate + 1.6 * dt) this.lastEcho();
    // the gun coming up to the eye and down again; the blade into the guard; a quick turn with the blade out
    const W = this.was, P = G.player, aim = C.armed && (P.inCar ? !!C.driveBy : !!P.aiming) && !G.dying, code = CODE[w.id];
    if (aim !== W.aim) { if (C.armed && this.got(w.id) && C.reloadT <= 0 && !(aim && C.shotT < 0.08) && !G.dying) this.play(`${code}-00${aim ? 3 : 4}`, { group: 'foley', add: QUIET.aim, fade: 0.03, lp: 5000 }); W.aim = aim; }
    const guard = C.blade && !P.inCar && !!P.guard; if (guard !== W.guard) { if (C.blade && !C.melee.id && this.got('machete')) this.play(guard ? 'MCH-005' : 'MCH-006', { group: 'foley', add: QUIET.guard }); W.guard = guard; }
    W.turnT -= dt; const turn = Math.abs(Math.atan2(Math.sin(P.heading - W.heading), Math.cos(P.heading - W.heading))) / Math.max(dt, 1e-3); W.heading = P.heading; W.turn = (W.turn || 0) + (turn - (W.turn || 0)) * Math.min(1, dt * 14);
    if (C.blade && !P.inCar && !C.melee.id && W.turn > 6 && W.turnT <= 0 && this.got('machete')) { W.turnT = 1.2; this.play('MCH-011', { group: 'foley', add: QUIET.turn }); }
  }
}
/** What is left of a shot `d` metres off: his own is 1. (As the police's shots were against his: 0.7 beside him, falling away with the distance.) */
export const shotFade = (d) => 0.8 / (1 + d / 28);
