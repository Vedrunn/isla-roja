// The silent kill: crouched behind somebody who has not seen him, R held and the left mouse button, and Calvin takes him down with the machete.
//
// There are four of them (KILLS), taken in turn at random, never the same twice running, and only one there is room for where the man stands.
// Each is two Blender clips on one clock (tools/people/anim/clips_stealth.py, clips_stealth2.py): his, and the other man's. Both are laid down at one spot, the ground the other man stands on,
// so a hand that lies on a mouth in Blender lies on it here. In order:
//   approach  the other man stops, Calvin goes the last steps in his crouch to the place behind him where the clip begins (never put there at once)
//   kill      the clips play. The way of the clip (curves rootx, rootz) places him, from the spot, not from where he was a frame ago; nothing adds up to an error
//   and out   he is in his crouch again; from `free` on the first key the player touches gives him back
// People differ in size: the clip's hands go with the other man's neck (fit), and Calvin's legs make up the difference.
// Whatever happens on the way (he is shot dead, a car, a new game) goes through stop(), which leaves both men in a state the rest of the game knows.
import * as THREE from 'three';
import { clip } from './clips.js';
import { capture, Performance } from './calvinacts.js';
import { circleContacts, lineOfSight, raycast } from './world.js';
import { smallClear } from './camera.js';
import { carPush } from './player.js';
import { limbTo } from './footlock.js';
import { LegRoom } from './legroom.js';
import { B } from './rig.js';
import { ground } from './ground.js';
import { surface } from './fx.js';
import { LOOKS } from './looks.js';
import { Input } from './input.js';
import { angleWrap, clamp, dist } from './util.js';

// his: Calvin's clip, theirs: the other man's; lie: where the other man comes to lie, from .. to (x to his left, z ahead of him, m, from the ground he stood on);
// back: from this second on Calvin's right fist holds him up from behind; legs: it needs calves the blade can get at, not a skirt down to them; hair: not for this kind of it (his arm goes round the head, or his hand to the collar).
const KILLS = [
  { his: 'STEALTH_Takedown', lie: [0, -0.9, 0, 0.6], back: 1.15 },     // the throat, standing, and laid down on his back
  { his: 'STEALTH_Takedown_B', lie: [-1.05, 0.1, 0.1, 0], legs: true, hair: 'afro' },  // the legs from under him, the neck, over on his side
  { his: 'STEALTH_Takedown_C', lie: [0, -1.35, 0, 0.35] },             // pulled over backwards, the throat on the ground
  { his: 'STEALTH_Takedown_D', lie: [0, -0.1, 0, 1.65], hair: 'long' },  // the blow from above, and let down on his face
].map((k) => ({ ...k, theirs: k.his + '_Victim' }));
const REACH = 2.3, NEAR = 0.45;      // how far from the man's back it can begin (m)
const BEHIND = 0.5;                  // cos of the angle off his back, seen from him: 60° to either side
const BUFFER = 0.35;                 // s: a click a moment too early still counts, while he is crouched and R is held
const PACE = 1.4;                    // m/s: the last steps, on average
const STEP = 0.24, SLOPE = 0.13;     // m: the most the ground may rise or fall over the place, and from the one's feet to the other's
const VIEW = 0.72, VIEW_RATE = 2.4;  // the camera comes round this far off his back (rad), if the player leaves it alone
const UP = 1, DOWN = 0.15;           // how much of a difference in height his body takes up, his arms the rest (lower down his knee would come into a skirt)
const LONG = 0.45;                   // m: a skirt whose hem hangs lower than this is over the calves
const PALM = 0.012;                  // m: the hand that holds him lies this much further off him than in the clip
const ENDS = [[B.LeftThigh, B.LeftShin, B.LeftFoot], [B.RightThigh, B.RightShin, B.RightFoot], [B.LeftUpperArm, B.LeftForearm, B.LeftHand], [B.RightUpperArm, B.RightForearm, B.RightHand]];
const tmp = [], _n = new THREE.Vector3(), _t = new THREE.Vector3(), _t2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion();
const _f = ENDS.map(() => ({ at: new THREE.Vector3(), q: new THREE.Quaternion() }));
const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const MOVES = ['forward', 'back', 'left', 'right'], ACTS = ['fire', 'aim', 'jump', 'crouch', 'interact', 'wheel', 'reload'];

export class Takedown {
  constructor(combat) { this.c = combat; this.g = combat.g; this.s = null; this.want = 0; this.eat = false; this.n = 0; this.can = false; this.askT = 0; }
  /** Is he at it: out of the player's hands? */
  get on() { return !!this.s; }

  /** The keys (combat.controls, once a frame). True while he is out of the player's hands. */
  input(dt, I) {
    if (this.s) return true;
    const c = this.c, p = this.g.player;
    const held = p.crouching && !p.inCar && !c.wheelOpen && I.raw('reload');
    if (!I.raw('fire')) this.eat = false;
    if (held && I.hit('fire') && this.near()) { this.eat = true; this.want = BUFFER; }   // (with somebody there this click is not a shot, nor a swing: he meant to be silent)
    if (!held) this.want = 0;
    if (this.want > 0) { this.want -= dt; if (this.begin()) { this.want = 0; return true; } }
    return false;
  }

  /** Is there anybody on his feet within a step or two? */
  near() {
    const p = this.g.player, by = (q) => dist(p.x, p.z, q.x, q.z) < REACH + 0.8;
    return this.c.officers.list.some((o) => o.mode !== 'down' && by(o)) || this.g.peds.list.some((q) => q.b && !q.down && by(q));
  }
  /** The man it would be, or null: on his feet, his back to Calvin, unaware, with room round him. */
  find() {
    const g = this.g, p = g.player; let best = null;
    const kills = this.order(), look = (q, kind, human) => {
      const d = dist(p.x, p.z, q.x, q.z); if (d > REACH || d < NEAR || (best && d >= best.d) || !human?.group.visible) return;
      const dx = (p.x - q.x) / d, dz = (p.z - q.z) / d;
      if (-(dx * Math.sin(q.heading) + dz * Math.cos(q.heading)) < BEHIND) return;              // (seen from him, Calvin is behind)
      if (-(dx * Math.sin(p.heading) + dz * Math.cos(p.heading)) < 0.2) return;                 // (and Calvin faces him, more or less)
      if (!lineOfSight(g.grid, p.x, p.z, q.x, q.z)) return;
      const can = kills.filter((k) => this.suits(k, human.look) && this.room(q, k)), how = can.find((k) => this.alone(q, k)) || can[0];
      if (how) best = { q, kind, human, d, how };
    };
    for (const o of this.c.officers.list) if (!o.gone && !o.soldier && (!o.death || o.death.gone) && (o.mode === 'patrol' || o.mode === 'leave' || (o.mode === 'search' && !o.sees))) look(o, 'cop', o.mesh.human);
    for (const q of g.peds.list) if (q.b && !q.down && !(q.fleeT > 0) && (!q.death || q.death.gone)) look(q, 'ped', g.peds.crowd.near[q.i]);
    return best;
  }
  /** The kills in the order to try them: by chance, but those he has not done for a while sooner, and the one he did last only if there is room for no other. */
  order() {
    const rank = new Map(KILLS.map((k) => [k, k.n && k.n === this.n ? Infinity : (k.n || 0) + Math.random() * 2.5]));
    return KILLS.filter((k) => clip(k.his) && clip(k.theirs)).sort((a, b) => rank.get(a) - rank.get(b));
  }
  /** Is it one for somebody with these clothes and this hair? */
  suits(how, look) { const L = LOOKS[look]; return !(how.legs && L?.skirtSpec?.hem < LONG) && !(how.hair && L?.style === how.hair); }
  /** The ground a kill takes up, from where the man stands: Calvin's way through it, then the line the other man comes to lie along, points either side of it. [x, z, radius, most step] */
  needs(how) {
    if (how.spots) return how.spots;
    const k = clip(how.his), out = [], [ax, az, bx, bz] = how.lie, l = Math.hypot(bx - ax, bz - az), m = Math.ceil(l / 0.15), ux = ((bz - az) / l) * 0.2, uz = (-(bx - ax) / l) * 0.2;
    for (let t = 0; t <= k.dur; t += 0.2) out.push([k.curve('rootx', t), k.curve('rootz', t), 0.3, SLOPE]);                                     // (where Calvin stands: no kerb)
    for (let i = 0; i <= m; i++) for (const e of [-1, 1]) out.push([ax + ((bx - ax) * i) / m + ux * e, az + ((bz - az) * i) / m + uz * e, 0.25, STEP]);
    return (how.spots = out);
  }
  /** Nobody else stands or lies there. (If it is so for none of them it is done all the same.) */
  alone(q, how) {
    const s = Math.sin(q.heading), c = Math.cos(q.heading), by = [];
    for (const l of [this.g.peds.list, this.c.officers.list]) for (const o of l) if (o !== q && !o.gone && (o.b || l !== this.g.peds.list) && dist(o.x, o.z, q.x, q.z) < 3) by.push(o);
    return !by.length || this.needs(how).every(([x, z]) => by.every((o) => dist(o.x, o.z, q.x + c * x + s * z, q.z - s * x + c * z) > 0.5));
  }
  /** Nothing in the way of this kill: along the last steps, where Calvin goes in it and where the other man comes to lie, and the ground there is level. */
  room(q, how) {
    const g = this.g, p = g.player, s = Math.sin(q.heading), c = Math.cos(q.heading), y = surface.y(q.x, q.z), z0 = clip(how.his).curve('rootz', 0);
    const free = (x, z, r, most = STEP) => {
      if (Math.abs(surface.y(x, z) - y) > most || ground.blocked(x, z) || circleContacts(g.grid, x, z, r, tmp).length) return false;
      for (const car of g.cars) if (Math.abs(car.x - x) < car.spec.len && Math.abs(car.z - z) < car.spec.len && carPush(x, z, car, r)) return false;
      return true;
    };
    for (const [x, z, r, most] of this.needs(how)) if (!free(q.x + c * x + s * z, q.z - s * x + c * z, r, most)) return false;
    const tx = q.x + s * z0, tz = q.z + c * z0, n = Math.ceil(dist(p.x, p.z, tx, tz) / 0.3);
    for (let i = 1; i < n; i++) if (!free(p.x + ((tx - p.x) * i) / n, p.z + ((tz - p.z) * i) / n, 0.3)) return false;
    return true;
  }

  /** Is Calvin himself in a state to begin it? */
  get free() {
    const c = this.c, g = this.g, p = g.player;
    return !(this.s || g.dying || p.walk || p.inCar || g.aircraft?.pilot || p.y > 0 || p.vy > 0 || !p.crouching || p.crouch < 0.5 || c.react || c.melee.id || c.wheelOpen);
  }
  /** Could he do it here and now? For the line on the screen (main.js, once a frame); looked up ten times a second. */
  offer(dt) {
    if (!this.free) { this.askT = 0; return (this.can = false); }
    if ((this.askT -= dt) <= 0) { this.askT = 0.1; this.can = this.near() && !!this.find(); }
    return this.can;
  }
  begin() {
    const c = this.c, g = this.g, p = g.player;
    if (!this.free) return false;
    const t = this.find(); if (!t) return false;
    const { q } = t, h = q.heading, z0 = clip(t.how.his).curve('rootz', 0), to = { x: q.x + Math.sin(h) * z0, z: q.z + Math.cos(h) * z0 }, turn = angleWrap(h - p.heading), way = dist(p.x, p.z, to.x, to.z), size = t.kind === 'ped' ? q.scale || 1 : 1;
    this.s = {
      ...t, phase: 'approach', x: q.x, z: q.z, h, life: q.life, was: q.mode, t: 0, len: Math.max(c.index === c.weaponIndex('machete') ? 0.14 : 0.3, way / PACE, Math.abs(turn) / 4.5), from: { x: p.x, z: p.z, h: p.heading }, to, turn, way,
      gun: c.index, last: null, done: {}, size, off: Math.max(0, 1 - size) * 0.6, D: null,        // (off: this much further from somebody small, m: room for his knee)
    };
    t.how.n = ++this.n;
    const blade = c.weaponIndex('machete'); if (c.index !== blade) c.select(blade, true);
    c.melee.fightT = 0; c.aimT = 0; p.vx = p.vz = 0;
    if (g.rig.first) g.rig.mode = -1;                                                           // (seen from outside for as long as it lasts, main.js; a cut, not a ride out through his back)
    this.mine();
    return true;
  }
  /** What must hold in every frame of it, whatever else ran before. */
  mine() {
    const c = this.c, p = this.g.player;
    p.busy = true; p.crouching = true; p.aiming = false; p.guard = false; p.faceLock = 0;
    c.zoom = false; c.driveBy = false; c.scopeFov = 0; c.melee.block = false;
  }

  /** Once a frame, before the falls (deaths.js) and Calvin are posed: both read the time set here. */
  update(dt) {
    const s = this.s; if (!s) return;
    const g = this.g, p = g.player, q = s.q;
    if (g.dying || p.inCar || p.walk || q.gone) return this.stop();
    if (s.last && dist(p.x, p.z, s.last.x, s.last.z) > 0.3) return this.stop();                 // (a car has shoved him off)
    this.mine();
    if (s.phase === 'approach') this.approach(dt); else this.kill(dt);
    if (this.s) { p.sync(); s.last = { x: p.x, z: p.z }; this.view(dt); }
  }

  approach(dt) {
    const s = this.s, q = s.q, p = this.g.player;
    if (q.down || (s.kind === 'ped' ? q.life !== s.life || q.fleeT > 0 : q.mode === 'chase' || q.mode === 'down')) return this.stop();
    q.held = 0.2;                                                                              // (he stands still, ai.js and officers.js)
    s.t = Math.min(s.len, s.t + dt);
    const u = s.t / s.len, k = sm(u), x = s.from.x + (s.to.x - s.from.x) * k, z = s.from.z + (s.to.z - s.from.z) * k;
    p.heading = angleWrap(s.from.h + s.turn * k); p.x = x; p.z = z;
    p.speed = (s.way / s.len) * 6 * u * (1 - u);
    p.moveSign = (s.to.x - s.from.x) * Math.sin(p.heading) + (s.to.z - s.from.z) * Math.cos(p.heading) < 0 ? -1 : 1;
    if (s.t < s.len) return;
    s.phase = 'kill'; s.t = 0; p.speed = 0; p.moveSign = 1;
    this.take(); this.place();
  }
  /** The other man is handed to deaths.js, on this clock: from the pose he stands in. */
  take() {
    const s = this.s, q = s.q, h = s.human, g = this.g;
    const start = capture(h, s.x, surface.y(s.x, s.z), s.z, s.h); start.hips = start.hips.map((v) => v / s.size); start.k = 1;
    const plan = new Performance(start, 0.2); plan.add(s.how.theirs);
    h.mesh.visible = true; h.mesh.castShadow = true; if (s.kind === 'ped') h.setLevel(1);
    q.held = 0; q.hitInfo = null; q.down = true; q.downT = 45;
    if (s.kind === 'cop') { q.mode = 'down'; q.downT = 20; }
    s.D = q.death = g.deaths.start(h, { x: s.x, z: s.z, heading: s.h, lethal: true, plan, size: s.size, wound: 'Neck', dry: true, clock: () => s.t, info: { kind: 'melee', power: 0.6 } });
    this.c.react = { id: s.how.his, t: 0, dur: clip(s.how.his).dur, lock: true, held: true, fade: 0.22, fit: (human, up) => this.fit(human, up) };
  }
  /** Calvin over the ground: where the clip has him at this moment. */
  place() {
    const s = this.s, p = this.g.player, k = clip(s.how.his), a = Math.sin(s.h), b = Math.cos(s.h), x = k.curve('rootx', s.t), z = k.curve('rootz', s.t) - s.off * k.curve('hold', s.t);
    p.heading = s.h; p.x = s.x + b * x + a * z; p.z = s.z - a * x + b * z; p.crouch = k.curve('low', s.t);
    this.c.react.t = s.t;
  }
  kill(dt) {
    const s = this.s, g = this.g, k = clip(s.how.his), p = g.player;
    s.t = Math.min(k.dur, s.t + dt);
    this.place();
    for (const e of k.events) if (s.t >= e.t && !s.done[e.e]) {
      s.done[e.e] = true;
      if (e.e === 'slash') this.slash('RightShin', 0.4);                                         // (his legs first, where that is the way of it)
      if (e.e === 'hit') this.cut();
      if (e.e === 'release') s.D.clock = null;                                                 // (he lies there on his own time from here on)
    }
    if (s.t >= k.dur || (s.done.free && (MOVES.some((m) => Input.value(m) > 0.2) || ACTS.some((m) => Input.hit(m))))) this.finish();
    else p.speed = 0;
  }
  /** What is heard and seen of the blade at that place on him. */
  slash(bone, power) {
    const s = this.s, g = this.g;
    s.human.bones[bone].getWorldPosition(_n);
    g.sound.slash(false, power < 0.6 ? -5 : -2); Input.rumble(0.35, 0.25, 120);
    g.fx?.hit(_n.x, _n.y + (bone === 'Neck' ? 0.05 : -0.1), _n.z, { x: Math.sin(s.h), y: 0.1, z: Math.cos(s.h) }, power, false);
  }
  /** The blade bites. From here on he is dead, whatever becomes of Calvin. */
  cut() {
    const s = this.s, q = s.q, g = this.g, cop = s.kind === 'cop';
    q.hp = 0; if (!cop) q.dead = true;
    s.D.dry = false;
    this.slash('Neck', 0.8);
    g.places.drop(s.x, s.z, cop ? 25 : 8);
    g.wanted.crime(cop ? 'killPolice' : 'murder', { x: s.x, z: s.z, victim: q });               // (known only if somebody saw it: wanted.js)
  }

  /**
   * His hands to where they belong on this man: the clip was made with one 1.75 m tall, on level ground. Called by human.update with Calvin posed and his hips raised
   * by `up`. A hand goes to the same place on a man of another size, on the height he stands at; Calvin's body goes part of the way (UP, DOWN), his arms the rest, and his
   * feet stay where they are. By the clip's own curve `hold`, so none of it is there before he reaches out nor after he has let go.
   */
  fit(human, up) {
    this.reach(human, up);
    const s = this.s; if (s?.D && s.human) (s.legs ??= new LegRoom()).apart(human, s.human, s.t);      // (then his legs beside the other man's, not through them)
  }
  reach(human, up) {
    const s = this.s, w = s && s.D ? clip(s.how.his).curve('hold', s.t) : 0; if (w < 0.001) return;
    const { list, group } = human, V = s.human.group, base = group.position.y + up, k = s.size - 1, a = Math.sin(s.h), b = Math.cos(s.h);
    const move = (p, out) => out.set((p.x - V.position.x) * k, V.position.y - base + (p.y - base) * k, (p.z - V.position.z) * k).multiplyScalar(w);   // (from where the clip has it to where it is on him)
    group.updateMatrixWorld(true);
    ENDS.forEach(([, , i], n) => { _f[n].at.setFromMatrixPosition(list[i].matrixWorld); list[i].getWorldQuaternion(_f[n].q); });
    s.human.bones.Neck.getWorldPosition(_n); _n.y = base + (_n.y - V.position.y) / s.size; move(_n, _t);
    for (const n of [2, 3]) _f[n].at.add(move(_f[n].at, _n));
    // the flat of the hand lies on him, the fist against his back, not in them (faces and backs are not all as the one the clip was made on)
    const back = s.how.back ? 0.018 * w * sm((s.t - s.how.back) / 0.3) : 0;
    const out = s.off * w + back * 0.35; _f[2].at.x += a * out; _f[2].at.z += b * out; _f[2].at.addScaledVector(_t2.set(1, 0, 0).applyQuaternion(_f[2].q), PALM * w); _f[3].at.x += a * (s.off * w - back); _f[3].at.z += b * (s.off * w - back); _f[3].at.y -= back * 0.6;
    const hips = list[0]; _t.set(_t.x * 0.5, clamp(_t.y * (_t.y < 0 ? DOWN : UP), -0.07, 0.1), _t.z * 0.5);
    hips.position.add(_t.applyQuaternion(hips.parent.getWorldQuaternion(_q).invert())); group.updateMatrixWorld(true);
    ENDS.forEach(([u, l, i], n) => {
      limbTo(list, u, l, i, _f[n].at);
      const e = list[i]; e.parent.getWorldQuaternion(_p); e.quaternion.copy(_p.invert().multiply(_q.copy(_f[n].q))); e.updateMatrixWorld(true);
    });
  }

  /** The camera comes round to where the two of them can be seen, slowly, and only while the player leaves the mouse alone. (Who plays in first person sees this from outside, main.js, and has the view back behind his eyes for the end.) */
  view(dt) {
    const s = this.s, r = this.g.rig, out = !!s.done.release; if (r.idle < 0.35 || (out && !r.first)) return;
    s.ease = Math.min(1, (s.ease || 0) + dt * 2);
    const rel = angleWrap(r.yaw - s.h);
    if (!s.side) { s.side = rel < -0.15 ? -1 : 1; if (this.sight(s.side) < 2 && this.sight(-s.side) > this.sight(s.side) + 0.5) s.side = -s.side; }   // (the side he looks from, unless a wall or a post is close on it)
    r.yaw = angleWrap(r.yaw + angleWrap((out ? 0 : s.side * VIEW) - rel) * (1 - Math.exp(-VIEW_RATE * (out ? 2.5 : 1) * dt)) * s.ease);
    r.pitch += (0.1 - r.pitch) * (1 - Math.exp(-VIEW_RATE * dt)) * s.ease;
  }

  /** How far back the camera can stand on that side (m). */
  sight(side) {
    const { x, z, h } = this.s, a = h + side * VIEW, ux = -Math.sin(a), uz = -Math.cos(a), y = surface.y(x, z) + 1.4, g = this.g.grid, far = 3.5;
    return Math.min(raycast(g, x, y, z, x + ux * far, y, z + uz * far) * far, smallClear(g, x, z, ux, uz, far));
  }
  /** Hurt while he is at it: before he has hold of the man it is off; after that he goes through with it. */
  hurt() { if (this.s?.phase === 'approach') this.stop(); }

  /** Everything back as it was. */
  over() {
    const s = this.s, c = this.c, p = this.g.player;
    this.s = null; this.want = 0; this.eat = Input.raw('fire');                                 // (the button still down from it is not the next blow)
    if (c.react?.held) c.react = null;
    p.busy = false; p.speed = 0; p.vx = p.vz = 0; p.moveSign = 1;
    s.q.held = 0; if (s.D) s.D.clock = null;
    if (this.g.rig.first) this.g.rig.mode = -1;                                                 // (and back to his eyes the same way)
    return s;
  }
  finish() {
    const s = this.over(), c = this.c;
    if (s.gun !== c.index) c.select(s.gun);
    this.g.player.sync();
  }
  /** It is off. The other man: not touched yet, he goes on; in Calvin's hands, he tears himself loose, falls and runs; cut, he goes down. `clear`: the game starts anew. */
  stop(clear = false) {
    if (!this.s) return;
    const s = this.over(), c = this.c, g = this.g, { q, D } = s, cop = s.kind === 'cop';
    if (!clear && !g.dying && s.gun !== c.index) c.select(s.gun);
    if (!D || D.gone || s.done.hit) return;
    if (!(s.done.grab || s.done.slash) || clear) {
      D.release(); q.death = null; q.down = false; if (cop) q.mode = s.was; else if (!clear) q.fleeT = 3;
      if (!cop) { q.fvx = Math.sin(s.h); q.fvz = Math.cos(s.h); }
      return;
    }
    D.quit();
    q.death = g.deaths.start(s.human, { x: s.x, z: s.z, heading: s.h, lethal: false, lie: 1.5, info: { kind: 'melee', power: 0.4, dx: Math.sin(s.h), dz: Math.cos(s.h) } });
    q.downT = q.death.eta() + 0.3; if (cop) { q.rises = true; q.mode = 'down'; } else q.dead = false;
  }
}
