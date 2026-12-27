// The things Calvin does that take him somewhere: the falls, getting up, jumping out of a car, pulling a driver out, getting in and out. Each is a Blender clip
// (clips.js) laid down at a spot: the body goes where the clip goes. A Performance is a row of such clips, one after the other, with the joins blended; deaths.js
// plays it in place of its own keyframes when the man is Calvin and the clips are there.
import * as THREE from 'three';
import { B } from './rig.js';
import { clip, newFrame, copyFrame, mixFrame, mirrorFrame } from './clips.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const Y = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4();
export const SEAT_Y = 0.61;           // how high the hips are in the seat of the car the clips were made in (tools/people/anim/clips_car.py)

/** Which clip plays one of the falls of deaths.js. */
const CLIP = {
  topple: 'fall_topple', clutch: 'fall_clutch', sit: 'fall_sit', headshot: 'fall_headshot', spin: 'fall_spin', gut: 'fall_gut', plant: 'fall_plant', crumple: 'fall_crumple',
  fly: 'fall_fly', car: 'fall_car', tumble: 'fall_tumble', carBail: 'bail', rideDive: 'ride_over', rideTumble: 'ride_over', rideSide: 'ride_side', rideBack: 'ride_back', rideSlump: 'ride_slump',
  carExit: 'exit', carEnter: 'enter', jackA: 'jack_a', jackB: 'jack_b', jackDead: 'jack_dead', mount: 'mount', dismount: 'dismount', unseat: 'unseat',
};
/** How much faster than they were made the calm ones are played: getting in and out and pulling a driver out should look right, but not keep the player waiting. */
const PACE = { carEnter: 1.5, carExit: 1.5, jackA: 1.5, jackB: 1.5, jackDead: 1.75, mount: 1.45, dismount: 1.45, unseat: 1.4 };
const RISE = 1.35, LIE = 0.5;          // the same for getting up after a fall, and how much of the time on the ground is left
/** Does this person play clips, and is there one for this fall? */
export const performs = (human, name) => human.look === 'calvin' && !!CLIP[name] && !!clip(CLIP[name]);

/** The way a lying body points (from the hips to the head), as a heading. */
function axis(f) { _q.fromArray(f.q, 0); _v.copy(Y).applyQuaternion(_q); return Math.atan2(_v.x, _v.z); }
/** The way he faces, as a heading (a man lying down: the way he would face standing up over his feet). */
export function facing(f) {
  _q.fromArray(f.q, 0); _v.set(0, 0, 1).applyQuaternion(_q);
  if (Math.hypot(_v.x, _v.z) < 0.35) { const up = _v.y; _v.copy(Y).applyQuaternion(_q).multiplyScalar(up > 0 ? -1 : 1); }
  return Math.atan2(_v.x, _v.z);
}

/** Put a frame at [x, z, yaw] (on the same ground). */
function lay(f, at) {
  if (!at) return f;
  const [x, z, w] = at, s = Math.sin(w), c = Math.cos(w), hx = f.hips[0], hz = f.hips[2];
  f.hips[0] = x + c * hx + s * hz; f.hips[2] = z - s * hx + c * hz;
  _q.fromArray(f.q, 0).premultiply(_p.setFromAxisAngle(Y, w)).toArray(f.q, 0);
  return f;
}

/** The pose a person is in right now, as a frame in the space of a spot (x, y, z, heading) on the ground. */
export function capture(human, x, y, z, heading, out = newFrame()) {
  const { list, group } = human;
  group.updateWorldMatrix(true, false); list[0].updateWorldMatrix(true, false);
  _m.makeRotationY(heading).setPosition(x, y, z).invert(); _n.multiplyMatrices(_m, list[0].matrixWorld); _n.decompose(_v, _p, _s);
  for (let b = 1; b < 21; b++) list[b].quaternion.toArray(out.q, b * 4);
  _p.toArray(out.q, 0); out.hips[0] = _v.x; out.hips[1] = _v.y; out.hips[2] = _v.z; out.k = _s.y;
  if (human.frame) { out.f.set(human.frame.f); out.jaw = human.frame.jaw; } else out.f.fill(0.35);
  return out;
}

const _a = newFrame(), _b = newFrame();

const SADDLE_Y = 0.9;      // (clips_bike.py: his hips on the motorbike it was made on)

export class Performance {
  /** start: the pose he is in (a frame in the same space), or null when the first clip begins as he is. */
  constructor(start = null, fade = 0.16) { this.parts = []; this.end = 0; this.events = []; this.start = start; this.fade = fade; this.out = newFrame(); this.lift = 0; this.liftEnd = 0; this.lieEnd = Infinity; }

  /** Add a clip after what is there. o: { from, to (seconds of the clip), rate, mirror, at: [x, z, yaw], fade, hold (seconds it stays on its last frame) } */
  add(name, o = {}) {
    const c = typeof name === 'string' ? clip(name) : name, from = o.from || 0, to = Math.min(o.to ?? c.dur, c.dur), rate = o.rate || 1;
    const p = { c, t0: this.end, from, to, rate, mirror: !!o.mirror, at: o.at || null, fade: o.fade ?? 0.3, len: (to - from) / rate };
    this.parts.push(p); this.end = p.t0 + p.len + (o.hold || 0);
    for (const e of c.events) if (e.t >= from - 1e-3 && e.t <= to + 1e-3) this.events.push({ ...e, t: p.t0 + (e.t - from) / rate });
    return p;
  }
  /** When something happens along the performance (seconds), or `or`. */
  at(e, or = Infinity) { return this.events.find((x) => x.e === e)?.t ?? or; }
  part(t) { let i = this.parts.length - 1; while (i > 0 && t < this.parts[i].t0) i--; return i; }
  /** A curve of the clip that is playing. */
  curve(name, t, or = 0) { const p = this.parts[this.part(t)]; return p.c.curve(name, p.from + clamp((t - p.t0) * p.rate, 0, p.to - p.from), or); }
  pose(p, t, out) {
    p.c.sample(p.from + clamp((t - p.t0) * p.rate, 0, p.to - p.from), out);
    if (p.mirror) mirrorFrame(out);
    return lay(out, p.at);
  }
  /** The frame at `t` seconds, its hips relative to the spot. */
  sample(t) {
    const i = this.part(t), p = this.parts[i], o = this.out;
    this.pose(p, t, o);
    if (i > 0 && t - p.t0 < p.fade) mixFrame(o, this.pose(this.parts[i - 1], t, _a), 1 - sm((t - p.t0) / p.fade));
    if (this.lift && t < this.liftEnd) o.hips[1] += this.lift * (1 - sm(t / this.liftEnd));                      // (another seat than the one the clip was made in)
    const seat = this.seat && p.c.curves.seat ? p.c.curve('seat', p.from + clamp((t - p.t0) * p.rate, 0, p.to - p.from)) : 0;
    if (seat) o.hips[1] += this.seat * seat;
    if (this.shift && t < this.shift.len) { // (he did not start quite where the clip does: he makes up for it in the first steps)
      const k = 1 - sm(t / this.shift.len); o.hips[0] += this.shift.x * k; o.hips[2] += this.shift.z * k;
    }
    if (this.start && t < this.fade) mixFrame(o, this.start, 1 - sm(t / this.fade));
    return o;
  }
  /** Lying as he lies now, he gets up: the get-up is laid along his body. */
  rise(lie) {
    const p = this.parts[this.parts.length - 1], f = this.pose(p, p.t0 + p.len, _a), front = p.c.meta.face === 'front' || p.c.meta.face === 'side';
    const name = front ? 'getup_front' : 'getup_back', g = clip(name).sample(0, _b), w = wrap(axis(f) - axis(g)), s = Math.sin(w), c = Math.cos(w);
    this.end = p.t0 + p.len + lie; this.lieEnd = this.end;
    this.add(name, { at: [f.hips[0] - (c * g.hips[0] + s * g.hips[2]), f.hips[2] - (-s * g.hips[0] + c * g.hips[2]), w], fade: 0.45, rate: RISE });
  }
}

/** The performance for one of the falls (deaths.js). o: its options; d: the death; from: the pose he is in, over his spot and facing as the fall does. */
export function perform(name, o, d, from) {
  const id = CLIP[name], c = clip(id), seated = name === 'carBail' || name === 'carExit', ride = name.startsWith('ride') || name === 'dismount', board = !!c.curves.door || name === 'mount' || name === 'dismount' || name === 'unseat';
  const P = new Performance(seated || ride ? null : from, board ? 0.18 : 0.15);
  const mirror = board ? false : name === 'rideSide' || name === 'rideSlump' ? o.side > 0 : Math.random() < 0.5;
  P.add(id, { from: o.from, rate: PACE[name] || 0.93 + Math.random() * 0.15, mirror });
  if (board && name !== 'dismount') {
    const made = name === 'mount' ? SADDLE_Y : SEAT_Y; P.seat = (o.seatY ?? o.hips ?? made) - made;
    if (from && !seated) { // from where he stands to where the clip begins
      const f = P.pose(P.parts[0], 0, _b); P.shift = { x: from.hips[0] - f.hips[0], z: from.hips[2] - f.hips[2], len: 0.36 }; P.start = from;
    }
  }
  if (name === 'carBail' || name.startsWith('ride')) { const f = P.pose(P.parts[0], 0, _b); P.lift = (o.hips ?? f.hips[1]) - f.hips[1]; P.liftEnd = P.at('land', 0.5); P.seat = 0; }
  if (name === 'dismount') { const f = P.pose(P.parts[0], 0, _b); P.lift = (o.hips ?? f.hips[1]) - f.hips[1]; P.liftEnd = P.at('off', 0.8); }
  P.pace = P.parts[0].rate; P.exit = (c.meta.exit || 0) / P.pace; P.calm = board && name !== 'carBail'; P.board = board;
  if (!d.lethal && !P.calm) P.rise((o.lie ?? 2) * LIE);
  return P;
}

/** Finished off where he is (from = his pose now): on his feet his knees go; half down he drops the rest of the way; on the ground he only goes limp. */
export function collapse(from) {
  const up = from.hips[1] > 0.55, P = new Performance(from, up ? 0.22 : 0.5);
  _q.fromArray(from.q, 0); const onBack = _v.set(0, 0, 1).applyQuaternion(_q).y > 0;
  if (up) { const c = clip('fall_crumple'), w = facing(from); P.add(c, { from: 0.14, at: [0, 0, w] }); const f = P.pose(P.parts[0], 0, _b); P.parts[0].at = [from.hips[0] - f.hips[0], from.hips[2] - f.hips[2], w]; return P; }
  const c = clip(onBack ? 'fall_topple' : 'fall_crumple'), g = c.sample(c.dur, _b), w = wrap(axis(from) - axis(g)), s = Math.sin(w), k = Math.cos(w);
  P.add(c, { from: c.dur - 0.5, at: [from.hips[0] - (k * g.hips[0] + s * g.hips[2]), from.hips[2] - (-s * g.hips[0] + k * g.hips[2]), w] });
  if (from.hips[1] > 0.22) P.events.push({ t: 0.3, e: 'land', s: 0.5 });
  return P;
}

/** Up from the ground, from exactly how he lies (`from`, a capture()): the get-up of the side he is on, laid along his body. For anybody, not only Calvin. */
export function arise(from) {
  _q.fromArray(from.q, 0); const name = _v.set(0, 0, 1).applyQuaternion(_q).y > 0 ? 'getup_back' : 'getup_front', c = clip(name); if (!c) return null; const P = new Performance(from, 0.55), g = c.sample(0, _b), w = wrap(axis(from) - axis(g)), s = Math.sin(w), k = Math.cos(w);
  P.add(name, { at: [from.hips[0] - (k * g.hips[0] + s * g.hips[2]), from.hips[2] - (-s * g.hips[0] + k * g.hips[2]), w], rate: 1.15 }); P.lieEnd = 0; P.exit = 0; P.events.length = 0; return P;
}

/** The end of a performance as a pose over the spot where he stands then, facing ahead: calvinmove.js goes on from it. */
export function standing(f, out = newFrame()) {
  copyFrame(out, f); const w = facing(f);
  _q.fromArray(out.q, 0).premultiply(_p.setFromAxisAngle(Y, -w)).toArray(out.q, 0);
  out.hips[0] = out.hips[2] = 0; return out;
}
/** Where a clip has his hips at a moment ('start', 'end', an event or seconds), and which way he faces: [x, z, heading] in the clip's own space. */
export function spot(name, when = 'start') {
  const c = clip(name), t = when === 'start' ? 0 : when === 'end' ? c.dur : typeof when === 'number' ? when : c.at(when, 0), f = c.sample(t, newFrame());
  return [f.hips[0], f.hips[2], facing(f)];
}
