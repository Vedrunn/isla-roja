// What Calvin does with his body in the bank, as sequences in time: walking to the thing, bending to it, his hand on the handle, the
// drawer coming out with it, each handful lifted out and let into the bag, the bag drawn from behind him, set down and taken up, the
// vault's door pushed shut.
// Each sequence is a generator stepped once a frame; it moves the man (position and the pose asked of bankrig.js), the things
// (bankprops.js, moneybag.js) and the sounds (bankaudio.js) together, so none of them can get ahead of the others. Money moves in
// heist.js only at the instant it is seen to: a bundle leaves its place when his fingers close on it, and counts as in the bag when it
// lands there. Moving, shooting or aiming breaks off; dying, being arrested or getting into a car drops it at once.
import * as THREE from 'three';
import { newPose, applyPose, palmAt } from './bankrig.js';
import { fingerPose, newFingers } from './handshapes.js';
import { bundleMesh, NOTE } from './bankprops.js';
import { B } from './rig.js';
import { BANK } from './bankmodels.js';
import { BAG } from './bagmesh.js';
import { RULES } from './heist.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const jerk = (u) => u * u * u * (u * (u * 6 - 15) + 10);   // (starts and ends at rest, as a limb does)
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const rnd = (a, b) => a + Math.random() * (b - a);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
const smooth = (u) => { const v = clamp(u); return v * v * (3 - 2 * v); };
const HAND_SPEED = 3.3;
const HURRY = 1.25;         // taking the money, his hands and body go this much faster than at anything else (his feet do not: walk())      // m/s: no hand is moved faster than this (over and above the body that carries it)
/** How long a hand takes over `d` m: at its quickest it does 3 m/s (a man in a hurry). */
const reachTime = (d, least = 0.23) => clamp((1.875 * d) / 3, least, 0.6);
/** How a bundle sits in a hand: across the palm, flat to it. */
const HOLD = [1, -1].map((side) => {
  const x = new THREE.Vector3(0, 0, 1), y = new THREE.Vector3(-side, 0, 0), z = new THREE.Vector3().crossVectors(x, y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
});
export const DRAWER_TIME = 0.55;
export const SWUNG = 1.75;   // how far the vault's door goes round (rad)
const TAU = Math.PI * 2;
// ---- the combination: right to 4, left to 18, right to 61 (the dial's angle at each stop), each so long; then across to the wheel
const STOPS = [0, TAU * (0.04 - 2), TAU * (0.18 - 1), TAU * (0.61 - 2)], STOP_TIME = 1.05, DIALLED = STOP_TIME * 3, ACROSS = 0.95;
// ---- the wheel: so many pulls, each so long and so far round (rad), with the hands on it for this much of it
const PULLS = 3, PULL = (RULES.HOLD.wheel - DIALLED - ACROSS) / PULLS, TURN = 1.0, GRIP = 0.66;

export class Acts {
  /** `bank`: its G, heist, W(x, y), top, heading(dx, dy), lot, sounds; `bag`, `props` once they are there. */
  constructor(bank) {
    this.bank = bank; this.pose = newPose(); this.gen = null; this.name = ''; this.dt = 0; this.wantOut = false; this.speed = 0;
    this.held = { L: null, R: null };   // bundles in his hands: { mesh, k (how far it has settled into the grip), from, q }
    this.falling = [];                  // bundles let go, on their way down into the bag
    this.wheel = { k: 0, t: 0, done: 0, beat: 0, loop: null }; this.dialing = null;
    this.carryW = 0; this.lean = 0;
    this.fingers = { L: newFingers(), R: newFingers() }; this.time = 0;
    this.stepping = 0;                  // (walking up to the vault's dial: how long he has been at it)
    this.was = { L: { on: false, pos: new THREE.Vector3(), base: new THREE.Vector3() }, R: { on: false, pos: new THREE.Vector3(), base: new THREE.Vector3() } };
  }

  get G() { return this.bank.G; }
  get busy() { return !!this.gen || this.wheel.k > 0.05; }
  get tempo() { return this.name === 'collect' ? HURRY : 1; }

  run(name, gen) {
    if (this.gen) return false;
    this.gen = gen; this.name = name; this.wantOut = false; this.speed = 0;
    const p = this.G.player; p.crouching = false; p.vx = p.vz = 0;
    return true;
  }

  /** At once: death, arrest, a car, a new game. What is in his hands goes back where it was. */
  abort() {
    this.gen = null; this.name = ''; this.pose = newPose(); this.speed = 0; this.G.player.placed = false; this.G.player.busy = false;
    this.dropHands(); this.bank.heist.putBack(); this.bank.syncMoney();
    for (const f of this.falling) this.G.scene.remove(f.mesh);
    this.falling = [];
    this.wheel.k = 0; this.wheel.loop?.stop(); this.wheel.loop = null; this.dialing = null; this.stepping = 0;
    this.was.L.on = this.was.R.on = false;
    for (const b of this.bank.bags || []) { b.from = null; b.zip = 0; b.unfold = 1; }
    this.bank.hauling = false; this.fingers.L.w = this.fingers.R.w = 0;
    if (this.bank.heist.open && this.bank.door && this.bank.swing < 1) this.bank.opening = true;   // (let go of half way, the door goes on by itself)
    for (const l of this.bank.loops || []) l.stop();
    this.bank.loops = []; this.bank.hinges = null;
  }
  dropHands() { for (const s of ['L', 'R']) if (this.held[s]) { this.G.scene.remove(this.held[s].mesh); this.held[s] = null; } }

  // ---------------------------------------------------------------- a frame
  update(dt, input) {
    this.dt = dt;
    this.fall(dt);
    if (!this.gen) return;
    const p = this.G.player;
    if (this.G.dying || p.inCar || this.G.combat.health <= 0 || this.G.combat.react || this.G.combat.takedown?.on) { this.abort(); return; }   // (knocked about, he drops what he is at)
    if (input && (Math.hypot(input.axis('right', 'left'), input.axis('back', 'forward')) > 0.5 || input.hit('jump') || input.raw('fire') || input.raw('aim'))) this.wantOut = true;
    p.busy = true; p.placed = true; p.vx = p.vz = 0; p.speed = 0; p.crouch = 0; p.crouching = false;
    const r = this.gen.next();
    p.sync();
    if (r.done) { this.gen = null; this.name = ''; p.busy = false; p.placed = false; p.speed = 0; }
  }

  /** Bundles in the air: down into the bag, and only then counted. */
  fall(dt) {
    for (const f of this.falling) {
      f.t += (dt * this.tempo) / f.time;
      const u = Math.min(1, f.t), bag = this.bank.bag;
      bag.slot(f.i, _a);
      f.mesh.position.lerpVectors(f.from, _a, u); f.mesh.position.y = f.from.y + (_a.y - f.from.y) * u * u;
      f.mesh.quaternion.slerp(_q.copy(bag.group.quaternion), Math.min(1, dt * 9));
      if (f.t >= 1) {
        this.G.scene.remove(f.mesh);
        if (this.bank.heist.stow()) { this.bank.sounds.play('bundle_drop', _a, { rate: 1.08 - 0.28 * this.bank.heist.fill }); }
        this.bank.syncMoney();
      }
    }
    this.falling = this.falling.filter((f) => f.t < 1);
  }

  /** After the animation has posed him (combat.js): the pose laid over it, and what is in his hands put there. */
  apply(human, dt) {
    const bag = this.bank.bag, h = this.pose.hands.L;
    const sling = this.bank.bags.find((b) => b.from && (b.state === 'hand' || b.state === 'back'));   // (on its way to his back or off it)
    const idle = !this.gen && this.wheel.k < 0.05;
    // carrying, and nothing else going on: the left arm holds the bag a little clear of his leg
    const carry = !sling && bag?.state === 'hand' && idle;
    if (carry) this.carryW = Math.max(this.carryW, h.w);   // (an arm that already holds it goes on holding)
    this.carryW += ((carry ? 1 : 0) - this.carryW) * ease(9, dt);
    // a hand with nothing left to do goes back to his side
    if (idle && !sling) for (const s of ['L', 'R']) { const q = this.pose.hands[s]; if (s === 'R' || this.carryW <= 0.01) q.w = Math.max(0, q.w - dt * 4); }
    if (sling) this.slingHand(human, sling);
    else if (idle && this.carryW > 0.01) {
      palmAt(human, 1, _a);
      const yaw = human.group.rotation.y, side = 0.075 + 0.05 * bag.group.visible;
      _a.x += Math.cos(yaw) * side; _a.z -= Math.sin(yaw) * side; _a.y += 0.01;
      if (h.w < 0.01) h.pos.copy(_a); else h.pos.lerp(_a, ease(30, dt));
      h.dir.set(0, -1, 0); h.palm.set(-Math.cos(yaw), 0, Math.sin(yaw)); h.w = this.carryW; h.grip = 1; h.shape = 'hook';
    }
    this.limit(dt);
    this.pose.rest = this.gen ? clamp((this.pose.drop - 0.08) / 0.16) : 0;
    // (what he has on him bends him a little, and pulls him over from the arm that has a bag in it)
    const heist = this.bank.heist, free = !this.gen && this.wheel.k < 0.05 && !this.G.combat.aiming;
    this.lean += ((free ? heist.weight : 0) - this.lean) * ease(4, dt);
    if (this.lean > 0.01) {
      const bend = this.pose.bend, side = this.pose.side;
      this.pose.bend += this.lean * 0.065; this.pose.side -= this.carryW * 0.02 * heist.fill;
      applyPose(human, this.pose, dt);
      this.pose.bend = bend; this.pose.side = side;
    } else applyPose(human, this.pose, dt);
    // ---- the fingers
    this.time += dt;
    for (const [s, seed] of [['L', 1], ['R', 2]]) { const q = this.pose.hands[s], f = fingerPose(this.fingers[s], q.shape, q.grip, dt, this.time, seed); f.w = clamp(q.w * 1.4); }
    human.fingers = this.fingers;
    // ---- what is in them
    for (const [s, side, i] of [['L', 1, 0], ['R', -1, 1]]) {
      const held = this.held[s]; if (!held) continue;
      const bone = human.list[side > 0 ? B.LeftHand : B.RightHand];
      bone.updateWorldMatrix(true, false); bone.getWorldQuaternion(_q);
      palmAt(human, side, _a).add(_b.set(-side, 0, 0).applyQuaternion(_q).multiplyScalar(0.022));
      _q.multiply(HOLD[i]);
      held.k = Math.min(1, held.k + dt / 0.12);
      held.mesh.position.lerpVectors(held.from, _a, jerk(held.k)); held.mesh.quaternion.slerpQuaternions(held.q, _q, jerk(held.k));
    }
  }

  /** The left hand takes the bag up past his shoulder on its way to his back, or fetches it from there. */
  slingHand(human, bag) {
    const h = this.pose.hands.L, p = this.G.player, e = bag.blend, toBack = bag.state === 'back';
    const chest = human.list[B.Chest]; chest.updateWorldMatrix(true, false);
    const shoulder = chest.localToWorld(new THREE.Vector3(0.32, 0.12, 0.12));
    const l = this.left(new THREE.Vector3()), down = new THREE.Vector3(p.x + l.x * 0.31, this.floor() + 0.83, p.z + l.z * 0.31);
    if (h.w < 0.02) palmAt(human, 1, h.pos);
    if (toBack) h.pos.lerpVectors(down, shoulder, smooth(e / 0.5));
    else h.pos.lerpVectors(shoulder, down, smooth((e - 0.45) / 0.55));
    h.dir.set(0, -1, 0); h.palm.copy(l).negate(); h.grip = 1; h.shape = 'hook';
    h.w = toBack ? 1 - smooth((e - 0.65) / 0.35) : Math.max(h.w, smooth(e / 0.3));
    if (!toBack) this.carryW = h.w;
  }

  /** No hand jumps: from where it was a frame ago it goes only so far, over and above the body that carries it. */
  limit(dt) {
    const at = this.G.player.mesh.position;
    for (const s of ['L', 'R']) {
      const q = this.pose.hands[s], was = this.was[s];
      if (was.on) q.w = clamp(q.w, was.w - 3.2 * dt, was.w + 3.2 * dt);   // (nor is an arm thrown from where it hangs to where it is wanted)
      else q.w = Math.min(q.w, 3.2 * dt);
      if (was.on && was.w > 0.02 && q.w > 0.02) {
        const carried = _a.copy(at).sub(was.base), d = _b.copy(q.pos).sub(was.pos).sub(carried), most = HAND_SPEED * this.tempo * dt, n = d.length();
        if (n > most) q.pos.copy(was.pos).add(carried).addScaledVector(d, most / n);
      }
      was.pos.copy(q.pos); was.base.copy(at); was.w = q.w; was.on = q.w > 0.001;
    }
  }

  // ---------------------------------------------------------------- the pieces the sequences are made of
  /** His body has gone from (x, z, heading) to where it is: the hands' places go with it, and empty ones are let fall. */
  carryHands(x, z, heading) {
    const p = this.G.player, a = turn(heading, p.heading), c = Math.cos(a), s = Math.sin(a);
    for (const k of ['L', 'R']) {
      const q = this.pose.hands[k]; if (q.w <= 0) continue;
      const dx = q.pos.x - x, dz = q.pos.z - z;
      q.pos.x = p.x + dx * c + dz * s; q.pos.z = p.z + dz * c - dx * s;
      if (!this.held[k]) q.w = Math.max(0, q.w - this.dt / 0.3);
    }
  }
  *wait(t) { while (t > 0) { t -= this.dt; yield; } }

  /**
   * Over `dur` s, from as he is to `to`: { drop, back, bend, twist, side, look: () => point, L: hand, R: hand, each: (u) => {} }. A hand:
   * { at: () => point, dir: () => vector, palm: () => vector, grip, w (0: let it go back to the walk), arc (m, up, on the way) }. The
   * points are asked for every frame, so a hand follows what moves.
   */
  *move(dur, to) {
    const P = this.pose, human = this.G.player.human, from = { drop: P.drop, back: P.back, bend: P.bend, twist: P.twist, side: P.side, lookW: P.lookW, look: P.look.clone() };
    const hands = [];
    for (const [s, side] of [['L', 1], ['R', -1]]) {
      const t = to[s]; if (!t) continue;
      const h = P.hands[s];
      if (t.shape) h.shape = t.shape;
      if (h.w < 0.02) {   // (from where the hand is, as it is turned)
        palmAt(human, side, h.pos);
        const bone = human.list[side > 0 ? B.LeftHand : B.RightHand];
        bone.getWorldQuaternion(_q); h.dir.set(0, -1, 0).applyQuaternion(_q); h.palm.set(-side, 0, 0).applyQuaternion(_q); h.grip = 0;
      }
      hands.push({ h, t, pos: h.pos.clone(), dir: h.dir.clone(), palm: h.palm.clone(), grip: h.grip, w: h.w });
    }
    let u = 0;
    while (u < 1) {
      u = Math.min(1, u + (this.dt * this.tempo) / Math.max(0.02, dur));
      const e = jerk(u);
      to.each?.(e, u);
      for (const k of ['drop', 'back', 'bend', 'twist', 'side']) if (to[k] !== undefined) P[k] = from[k] + (to[k] - from[k]) * e;
      if (to.look) { _a.copy(to.look()); if (from.lookW < 0.02) from.look.copy(_a); P.look.lerpVectors(from.look, _a, e); P.lookW = from.lookW + (1 - from.lookW) * e; }
      else if (to.lookW === 0) P.lookW = from.lookW * (1 - e);
      for (const { h, t, pos, dir, palm, grip, w } of hands) {
        if (t.at) { h.pos.lerpVectors(pos, t.at(), e); h.pos.y += (t.arc || 0) * Math.sin(Math.PI * u); }
        if (t.dir) h.dir.lerpVectors(dir, t.dir(), e).normalize();
        if (t.palm) h.palm.lerpVectors(palm, t.palm(), e).normalize();
        h.grip = grip + ((t.grip ?? h.grip) - grip) * e;
        const tw = t.w ?? 1; h.w = w + (tw - w) * (tw > w ? Math.min(1, e * 1.5) : e);
      }
      yield;
    }
  }

  /** Walks him to (x, z) in the world and turns him to `heading`. Stepping back (less than 0.6 m behind him) he keeps facing as he is. */
  *walk(x, z, heading, speed = 1.35) {
    const p = this.G.player;
    let stuck = 0, best = Infinity, since = 0;
    for (;;) {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d < best - 0.008) { best = d; since = 0; }
      if (d < 0.02 || this.wantOut || (stuck += this.dt) > 4 || (since += this.dt) > 0.3) break;   // (as near as the furniture lets him)
      const x0 = p.x, z0 = p.z, h0 = p.heading;
      const dir = Math.atan2(dx, dz), backwards = d < 0.6 && Math.cos(dir - p.heading) < -0.2;
      const face = backwards || d < 0.3 ? heading : dir;
      p.heading += clamp(turn(p.heading, face) * ease(10, this.dt), -4.8 * this.dt, 4.8 * this.dt);
      this.speed += (Math.min(speed, Math.max(0.2, d * 2.6)) - this.speed) * ease(9, this.dt);
      const s = Math.min(d, this.speed * this.dt);
      p.x += (dx / d) * s; p.z += (dz / d) * s; p.speed = this.speed; p.moveSign = Math.cos(dir - p.heading) < -0.3 ? -1 : 1;
      this.carryHands(x0, z0, h0);
      yield;
    }
    this.speed = 0; p.moveSign = 1;
    let t = 0;
    while (Math.abs(turn(p.heading, heading)) > 0.02 && !this.wantOut && (t += this.dt) < 1.5) {
      const h0 = p.heading;
      p.heading += clamp(turn(p.heading, heading) * ease(9, this.dt), -4.5 * this.dt, 4.5 * this.dt);
      p.speed = Math.abs(turn(p.heading, heading)) > 0.25 ? 0.5 : 0;   // (he steps round, not swivels)
      this.carryHands(p.x, p.z, h0);
      yield;
    }
    p.speed = 0;
  }

  // ---- places
  point(x, y, z, out = new THREE.Vector3()) { const [X, Z] = this.bank.W(x, y); return out.set(X, this.bank.top + z, Z); }
  dirOf(dx, dy, out = new THREE.Vector3()) { const h = this.bank.heading(dx, dy); return out.set(Math.sin(h), 0, Math.cos(h)); }
  forward(out = new THREE.Vector3()) { const h = this.G.player.heading; return out.set(Math.sin(h), 0, Math.cos(h)); }
  left(out = new THREE.Vector3()) { const h = this.G.player.heading; return out.set(Math.cos(h), 0, -Math.sin(h)); }
  floor() { const p = this.G.player; return p.mesh.position.y + p.human.motion.lift; }

  /** How far he has to go down and lean to have a hand at `at`: { drop, back, bend, twist }. */
  bodyFor(at) {
    const p = this.G.player, f = this.forward(_a), l = this.left(_b), dx = at.x - p.x, dz = at.z - p.z;
    const fwd = dx * f.x + dz * f.z, side = dx * l.x + dz * l.z, h = at.y - this.floor();
    const low = clamp((1.05 - h) / 0.8), far = clamp((Math.hypot(fwd, side) - 0.36) / 0.34);
    return {
      drop: low * 0.34 + far * 0.05, bend: clamp(low * 0.6 + far * 0.56, 0, 1.05), back: low * 0.2 - far * (1 - low) * 0.07,
      twist: clamp(Math.atan2(side, Math.max(0.15, fwd)) * 0.62, -0.75, 0.75),
    };
  }
  /** A hand reaching to `at()` from above, fingers pointing on from him and down. */
  down(at, side, grip = 0.3, shape = 'pinch') {
    return {
      at, grip, shape,
      dir: () => { const t = at(), p = this.G.player; return new THREE.Vector3(t.x - p.x, 0, t.z - p.z).normalize().multiplyScalar(0.75).addScaledVector(DOWN, 0.65).normalize(); },
      palm: () => new THREE.Vector3(0, -1, 0),
    };
  }
  /** Stands up straight, both hands back to the walk. */
  *rise(dur = 0.45) { yield* this.move(dur, { drop: 0, back: 0, bend: 0, twist: 0, side: 0, lookW: 0, L: { w: 0, grip: 0 }, R: { w: 0, grip: 0 } }); }

  // ---------------------------------------------------------------- the bag
  /** The folded bag out from behind him: the left hand round to the small of his back, and it comes away with it. */
  *draw() {
    const bag = this.bank.bag, p = this.G.player;
    const behind = () => { const f = this.forward(_a), l = this.left(_b); return new THREE.Vector3(p.x + l.x * 0.22 - f.x * 0.17, this.floor() + 0.98, p.z + l.z * 0.22 - f.z * 0.17); };
    const hand = { at: behind, dir: () => DOWN, palm: () => this.forward(), grip: 0, shape: 'hook' };
    yield* this.move(0.34, { drop: 0, back: 0, bend: 0.08, twist: 0.28, L: hand, R: { w: 0 } });
    yield* this.move(0.08, { L: { ...hand, grip: 1 } });
    bag.draw(); this.bank.sounds.play('cloth', behind()); this.bank.changed();
  }

  /** Sets his bag down on the floor at `spot` (world), drawing it out first if it is still folded away. */
  *setBag(spot) {
    const bag = this.bank.bag;
    if (bag.state === 'floor') return;
    if (bag.state === 'stowed') yield* this.draw();
    if (bag.state === 'back') { bag.turnTo('hand'); this.bank.sounds.play('cloth', bag.group.position); }
    while (bag.from) yield;
    const floor = this.floor(), h = bag.mesh.height();
    const low = new THREE.Vector3(spot.x, floor + h + BAG.STRAP - 0.035, spot.z), lower = new THREE.Vector3(spot.x, floor + h + 0.05, spot.z);
    const body = this.bodyFor(lower), hand = { at: () => low, dir: () => DOWN, palm: () => this.left().negate(), grip: 1, shape: 'hook' };
    yield* this.move(rnd(0.3, 0.33), { ...body, look: () => lower, L: hand, R: { w: 0 } });
    this.bank.sounds.play('bag_down', spot, { gain: 0.6 + 0.6 * this.bank.heist.fill, rate: 1.08 - 0.22 * this.bank.heist.fill });
    yield* this.move(0.08, { L: { ...hand, at: () => lower } });
    // let go: it stays where it is, and its handles fall
    bag.place(bag.group.position.x, floor, bag.group.position.z, bag.yaw); bag.lift = 1; bag.unfold = 1;
    this.bank.changed();
    yield* this.move(0.06, { L: { at: () => _a.copy(lower).addScaledVector(UP, 0.08), grip: 0 } });
  }

  /** Takes hold of the bag (he must be beside it) and lifts it. `open`: as it is, without zipping it. */
  *takeBag(open = false) {
    const bag = this.bank.bag; if (bag.state !== 'floor') return;
    const grip = bag.gripPoint(new THREE.Vector3()), floor = this.floor();
    if (!open && bag.zip > 0.02) yield* this.zip(0);
    const hand = { at: () => grip, dir: () => DOWN, palm: () => this.left().negate(), grip: 0.1, shape: 'hook' };
    yield* this.move(open ? 0.24 : rnd(0.3, 0.34), { ...this.bodyFor(grip), look: () => grip, L: { ...hand, arc: 0.05 }, R: { w: 0 } });
    yield* this.move(open ? 0.05 : 0.07, { L: { ...hand, grip: 1 } });
    bag.state = 'hand'; bag.was = null; bag.lift = 0.3;
    this.bank.sounds.play('bag_lift', grip, { rate: 1.08 - 0.2 * this.bank.heist.fill });
    this.bank.changed();
    // up with it: the heavier, the slower, and the more he leans against it
    const heavy = this.bank.heist.fill, up = new THREE.Vector3(), p = this.G.player;
    const hang = () => { const l = this.left(_a); return up.set(p.x + l.x * 0.31, floor + 0.83 - heavy * 0.03, p.z + l.z * 0.31); };
    // (going on to the next one he does not stand up to his full height)
    yield* this.move((open ? 0.18 : 0.26) + heavy * (open ? 0.1 : 0.16), { drop: open ? 0.08 : 0, back: 0, bend: open ? 0.18 : heavy * 0.1, twist: 0, side: -heavy * 0.035, lookW: 0, L: { at: hang, dir: () => DOWN, grip: 1, arc: -0.03 } });
    if (!open) yield* this.move(0.07, { bend: 0, side: 0 });
  }

  /** Beside the bag (it on his left, a little ahead), from wherever he is. */
  *toBag() {
    const bag = this.bank.bag, p = this.G.player;
    let dx = bag.group.position.x - p.x, dz = bag.group.position.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.05) { dx = Math.sin(p.heading); dz = Math.cos(p.heading); d = 1; }
    dx /= d; dz /= d;
    const heading = Math.atan2(dx, dz), lx = Math.cos(heading), lz = -Math.sin(heading);
    yield* this.walk(bag.group.position.x - dx * 0.2 - lx * 0.33, bag.group.position.z - dz * 0.2 - lz * 0.33, heading);
  }

  /** Runs the zip open (1) or shut (0); he must be bent over it. */
  *zip(to) {
    const bag = this.bank.bag; if (Math.abs(bag.zip - to) < 0.02) return;
    const from = bag.zip, at = new THREE.Vector3();
    const tab = () => bag.zipPoint(bag.zip, at);
    yield* this.move(0.2, { ...this.bodyFor(bag.zipPoint(from, at)), look: tab, L: { w: 0, grip: 0 }, R: this.down(tab, -1, 1) });
    this.bank.sounds.play('zip', tab(), { rate: to > from ? 1 : 0.92 });
    yield* this.move(0.2, { R: this.down(tab, -1, 1), each: (e) => { bag.zip = from + (to - from) * e; } });
    bag.zip = to;
  }

  // ---------------------------------------------------------------- drawers
  /** His right hand on the drawer's bar, and the drawer goes to `to` with it; he steps back or in as it comes. `stand(out)`: where he stands with it so far out. */
  *slide(drawer, to, stand, wood = false) {
    const from = drawer.out, sounds = this.bank.sounds, p = this.G.player, grab = new THREE.Vector3();
    const bar = () => drawer.handle(grab);
    const out = new THREE.Vector3().copy(drawer.axis).applyQuaternion(this.bank.props.root.quaternion);   // (the way it comes, in the world)
    const pulling = to > from;
    const hand = pulling
      ? { at: bar, dir: () => new THREE.Vector3().copy(out).multiplyScalar(-0.85).addScaledVector(DOWN, 0.25).normalize(), palm: () => new THREE.Vector3(0, -1, 0).addScaledVector(out, -0.2), grip: 1, shape: 'hook' }
      : { at: () => bar().addScaledVector(out, 0.03), dir: () => new THREE.Vector3().copy(out).multiplyScalar(-0.45).addScaledVector(UP, 0.9).normalize(), palm: () => new THREE.Vector3().copy(out).negate(), grip: 1, shape: 'flat' };
    yield* this.move(rnd(0.26, 0.3), { ...this.bodyFor(bar()), look: bar, R: { ...hand, grip: 0, arc: 0.04 } });
    if (pulling) { yield* this.move(0.08, { R: hand }); sounds.play('handle', bar()); }
    const [x0, z0] = [p.x, p.z], [x1, z1] = stand(to), loop = sounds.loop(wood ? 'slide_wood' : 'slide', bar());
    this.bank.loops.push(loop);
    let last = from;
    const dur = DRAWER_TIME * Math.max(0.35, Math.abs(to - from)) * rnd(0.92, 1.1);
    let u = 0;
    while (u < 1) {
      u = Math.min(1, u + (this.dt * this.tempo) / dur);
      // pulled: it breaks free, runs, and checks at the end of its runners; pushed: it gathers speed and hits home
      const e = pulling ? jerk(u) : Math.pow(u, 1.7);
      drawer.set(from + (to - from) * e);
      const speed = Math.abs(drawer.out - last) / Math.max(1e-3, this.dt) * dur / 1.6; last = drawer.out;
      loop.drive(speed, bar());
      const px = p.x, pz = p.z; p.x = x0 + (x1 - x0) * e; p.z = z0 + (z1 - z0) * e;
      const v = Math.hypot(p.x - px, p.z - pz) / Math.max(1e-3, this.dt);
      p.speed = v > 0.12 ? v : 0; p.moveSign = pulling ? -1 : 1;
      this.pose.hands.R.pos.copy(hand.at()); this.pose.look.copy(bar());
      const b = this.bodyFor(bar()), k = ease(9, this.dt);
      for (const n of ['drop', 'back', 'bend', 'twist']) this.pose[n] += (b[n] - this.pose[n]) * k;
      yield;
    }
    drawer.set(to); loop.stop(); this.bank.loops.splice(this.bank.loops.indexOf(loop), 1); p.speed = 0; p.moveSign = 1;
    sounds.play(pulling ? (wood ? 'stop_wood' : 'stop_open') : wood ? 'shut_wood' : 'shut', bar());
    this.bank.changed();
    // (the shock of the end goes up his arm)
    const jolt = this.pose.bend;
    yield* this.move(0.08, { bend: jolt + (pulling ? -0.03 : 0.045) });
    yield* this.move(0.09, { bend: jolt, R: { grip: 0 } });
    yield* this.move(0.11, { R: { w: 0 } });   // (and the hand comes away: it does not stay reaching for where the bar was)
  }

  // ---------------------------------------------------------------- taking the money
  /** `l`: the thing at hand { kind: 'sack' | 'stack' | 'box', i, stand: [x, y], face: [dx, dy] }. There, bag out and open, both hands at
   *  once until it is empty, on to the next of its kind with the bag still open, and at the end zipped and up. */
  *collect(l) {
    const bank = this.bank, heist = bank.heist, p = this.G.player;
    const has = (b) => b.state === 'hand' || b.state === 'back' || b.state === 'stowed';
    const place = (q) => {
      const [X, Z] = bank.W(...q.stand), f = this.dirOf(...q.face), lf = new THREE.Vector3(f.z, 0, -f.x);
      const ahead = { sack: 0.2, stack: 0.02, box: 0.12 }[q.kind];   // (the bag to his left, and clear of the furniture before him)
      return { X, Z, heading: bank.heading(...q.face), spot: new THREE.Vector3(X + lf.x * 0.42 + f.x * ahead, 0, Z + lf.z * 0.42 + f.z * ahead) };
    };
    // ---- which bag: the one in his hand if it has room, else the other, on him or lying near
    const near = (b, to) => b.state === 'floor' && Math.hypot(b.group.position.x - to.X, b.group.position.z - to.Z) < 2.6;
    const room = (q) => { const to = place(q); return [heist.active, ...bank.bags.keys()].find((i) => heist.fits(q.kind, i) && (has(bank.bags[i]) || near(bank.bags[i], to))); };
    const first = room(l); if (first === undefined) return;
    yield* this.swapTo(first);
    let bag = bank.bag, to = place(l);
    if (bag.state === 'floor' && Math.hypot(bag.group.position.x - to.spot.x, bag.group.position.z - to.spot.z) > 0.22) yield* this.pickUp();
    yield* this.walk(to.X, to.Z, to.heading, 2.8);
    if (this.wantOut) return yield* this.rise(0.3);
    yield* this.setBag(to.spot);
    if (this.wantOut) return yield* this.rise(0.35);
    yield* this.zip(1);
    for (;;) {
      if (this.wantOut) break;
      this.pose.hipsMax = l.kind === 'stack' ? 0.08 : 0.3;   // (at the table his legs stay out from under it)
      const drawer = l.kind === 'box' ? bank.props.drawers[l.i] : null, sack = l.kind === 'sack' ? bank.props.sacks[l.i] : null;
      const heap = drawer ? drawer.heap : sack ? sack.heap : bank.props.stacks[l.i];
      const stand = l.stand, standAt = (out) => bank.W(stand[0] - out * 0.2, stand[1]);
      if (drawer && drawer.out < 0.99) yield* this.slide(drawer, 1, standAt);
      if (sack && sack.open < 0.99) yield* this.untie(sack, l.i);
      while (!this.wantOut && heist.wad(l.kind, l.i)) { yield* this.pick(heap, l); yield* this.put(); }
      if (this.wantOut) break;
      if (heist.has(l.kind, l.i)) {   // this bag is full and there is more: shut it, sling it, and out with the other
        const next = bank.bags.findIndex((b, i) => i !== heist.active && heist.fits(l.kind, i) && has(b));
        if (next < 0) break;
        this.G.hud.toast('THAT ONE IS FULL', '', false, true);
        yield* this.zip(0);
        yield* this.takeBag();
        yield* this.swapTo(next);
        bag = bank.bag;
        yield* this.setBag(to.spot);
        yield* this.zip(1);
        continue;
      }
      // emptied: on to the next of its kind that is close by, the open bag in his hand
      const far = (q) => Math.hypot(q.stand[0] - l.stand[0], q.stand[1] - l.stand[1]);
      const nextOne = bank.loot.filter((q) => q.kind === l.kind && heist.has(q.kind, q.i) && far(q) < 3).sort((a, b) => far(a) - far(b))[0];
      if (!nextOne || !heist.fits(nextOne.kind)) break;
      yield* this.takeBag(true);
      l = nextOne; to = place(l);
      yield* this.walk(to.X, to.Z, to.heading, 2.8);
      if (this.wantOut) break;
      yield* this.setBag(to.spot);
      if (bag.zip < 0.98) yield* this.zip(1);
    }
    if (this.wantOut) { yield* this.put(); return yield* this.rise(0.35); }
    // ---- zipped and up
    yield* this.zip(0);
    yield* this.takeBag();
    if (heist.has(l.kind, l.i)) this.G.hud.toast('BOTH BAGS ARE FULL', '', false, true);
  }

  /** A handful in each hand, both at once, out of the heap. */
  *pick(heap, l) {
    const bank = this.bank, heist = bank.heist, p = this.G.player;
    const tops = [];
    for (let i = heap.count - 1; i >= 0 && tops.length < 2; i -= RULES.WAD) { const at = new THREE.Vector3(); tops.push({ at, yaw: heap.world(i, at) }); }
    if (!tops.length) return;
    // the left hand has the one to the left: the arms do not cross
    const lf = this.left(new THREE.Vector3()), leftness = (t) => (t.at.x - p.x) * lf.x + (t.at.z - p.z) * lf.z;
    tops.sort((a, b) => leftness(b) - leftness(a));
    const hands = tops.length === 2 ? [['L', 1, tops[0]], ['R', -1, tops[1]]] : [leftness(tops[0]) > 0 ? ['L', 1, tops[0]] : ['R', -1, tops[0]]];
    if (hands.length === 2 && tops[0].at.distanceTo(tops[1].at) < 0.11) tops[0].at.addScaledVector(lf, 0.05), tops[1].at.addScaledVector(lf, -0.05);   // (side by side, not one inside the other)
    const mid = tops.reduce((v, t) => v.add(t.at), new THREE.Vector3()).divideScalar(tops.length);
    const reach = {};
    let d = 0;
    for (const [s, side, t] of hands) {
      t.over = t.at.clone().addScaledVector(UP, 0.024);
      reach[s] = { ...this.down(() => t.over, side, 0.1, 'bundle'), arc: 0.08 };
      d = Math.max(d, palmAt(p.human, side, _a).distanceTo(t.over));
    }
    yield* this.move(reachTime(d), { ...this.bodyFor(mid), look: () => mid, ...(hands.length === 1 ? { [hands[0][0] === 'L' ? 'R' : 'L']: { w: 0 } } : null), ...reach });
    yield* this.move(0.05, Object.fromEntries(hands.map(([s]) => [s, { grip: 1 }])));
    let got = 0;
    for (const [s, , t] of hands) {
      const n = heist.wad(l.kind, l.i);
      if (!n || !heist.take(l.kind, l.i)) continue;
      const mesh = bundleMesh(RULES.UNIT[l.kind]);
      for (let k = 1; k < n; k++) { const under = bundleMesh(RULES.UNIT[l.kind]); under.position.set(rnd(-0.008, 0.008), -k * NOTE.H, rnd(-0.008, 0.008)); under.rotation.y = rnd(-0.08, 0.08); mesh.add(under); }
      mesh.position.copy(t.at); mesh.quaternion.setFromAxisAngle(UP, t.yaw); this.G.scene.add(mesh);
      this.held[s] = { mesh, k: 0, from: t.at.clone(), q: mesh.quaternion.clone() };
      got++;
    }
    if (!got) return;
    bank.syncMoney();
    bank.sounds.play(l.kind === 'sack' ? 'sack' : 'bundle_pick', mid, l.kind === 'sack' ? { gain: 0.6 } : {});
    if (l.kind === 'sack') bank.sounds.play('bundle_pick', mid);
    // up clear of the rest
    const f = this.forward(new THREE.Vector3());
    const up = Object.fromEntries(hands.map(([s, , t]) => { const to = t.over.clone().addScaledVector(UP, 0.11).addScaledVector(f, -0.08); return [s, { at: () => to, grip: 1 }]; }));
    yield* this.move(0.09, up);
  }

  /** What is in his hands into the bag, together. */
  *put() {
    const bank = this.bank, bag = bank.bag, p = this.G.player;
    const full = ['L', 'R'].filter((s) => this.held[s]);
    if (!full.length) return;
    const mouth = bag.mouth(new THREE.Vector3()), over = mouth.clone().addScaledVector(UP, 0.14), l = this.left(new THREE.Vector3());
    const to = { ...this.bodyFor(over), look: () => mouth };
    let d = 0;
    for (const s of full) {
      const side = s === 'L' ? 1 : -1, target = over.clone().addScaledVector(l, side * 0.075);
      to[s] = { ...this.down(() => target, side, 1, 'bundle'), arc: 0.07 };
      d = Math.max(d, palmAt(p.human, side, _a).distanceTo(target));
    }
    yield* this.move(reachTime(d), to);
    for (const s of full) {
      const held = this.held[s];
      this.held[s] = null;
      this.falling.push({ mesh: held.mesh, from: held.mesh.position.clone(), i: bag.count + this.falling.length * RULES.WAD, t: 0, time: 0.17 });
    }
    yield* this.move(0.05, Object.fromEntries(full.map((s) => [s, { grip: 0.1 }])));
  }

  /** Unties a payroll sack and rolls its neck open: both hands. */
  *untie(sack, i) {
    const bank = this.bank, neck = sack.neck(new THREE.Vector3()), p = this.G.player;
    const hand = (side, lift = 0) => {
      const at = new THREE.Vector3();
      return { at: () => { const a = Math.atan2(p.x - neck.x, p.z - neck.z) + side * 0.9; sack.rim(a, at); at.y += lift; return at; }, dir: () => new THREE.Vector3(neck.x - at.x, -0.25, neck.z - at.z).normalize(), palm: () => new THREE.Vector3(0, -1, 0), grip: 0.6, shape: 'wrap' };
    };
    yield* this.move(0.26, { ...this.bodyFor(neck), look: () => neck, L: hand(1, 0.03), R: hand(-1, 0.03) });
    bank.sounds.play('twine', neck);
    const t = neck.clone().addScaledVector(this.left(_a), -0.09).addScaledVector(UP, 0.07);   // (a tug at the knot)
    yield* this.move(0.1, { R: { at: () => t, grip: 1, shape: 'pinch' } });
    yield* this.move(0.08, { R: hand(-1, 0.02) });
    bank.sounds.play('sack', neck);
    const n = bank.heist.left('sack', i);
    yield* this.move(0.22, { L: hand(1), R: hand(-1), each: (e) => sack.shape(n, e) });
    sack.shape(n, 1); bank.changed();
  }

  // ---------------------------------------------------------------- the manager's desk
  *searchDesk() {
    const bank = this.bank, drawer = bank.props.desk, p = this.G.player, [x, y] = [drawer.base.x, -drawer.base.z];
    const stand = (out) => bank.W(x, 18.05 + out * 0.24);
    yield* this.walk(...stand(0), bank.heading(0, -1));
    if (this.wantOut) return;
    if (drawer.out < 0.99) yield* this.slide(drawer, 1, stand, true);
    const at = new THREE.Vector3();
    const paper = () => { drawer.paper.updateWorldMatrix(true, false); return at.setFromMatrixPosition(drawer.paper.matrixWorld); };
    yield* this.move(0.5, { ...this.bodyFor(paper()), look: paper, L: this.down(paper, 1, 0.55) });
    yield* this.wait(0.15);
    bank.sounds.play('slip', at);
    const reading = () => { const f = this.forward(_a); return new THREE.Vector3(p.x + f.x * 0.33, this.floor() + 1.17, p.z + f.z * 0.33); };
    const slip = drawer.paper, home = { parent: slip.parent, p: slip.position.clone(), q: slip.quaternion.clone() };
    this.G.scene.attach(slip);
    const follow = () => { palmAt(p.human, 1, slip.position); slip.position.addScaledVector(UP, 0.02); slip.rotation.set(0.9, p.heading + Math.PI, 0, 'YXZ'); };
    yield* this.move(0.6, { drop: 0.02, back: 0, bend: 0.1, twist: 0, look: reading, L: { at: reading, dir: () => this.left().negate().addScaledVector(UP, 0.3), palm: () => this.forward().negate().addScaledVector(UP, 0.8), grip: 1, shape: 'pinch' }, each: follow });
    bank.learn('LA COMBINACIÓN · 4 · 18 · 61', 'Pencilled on a slip in the top drawer');
    for (let t = 0; t < 1.1 && !this.wantOut; t += this.dt) { follow(); yield; }
    yield* this.move(0.55, { ...this.bodyFor(home.parent.localToWorld(home.p.clone())), L: { at: () => home.parent.localToWorld(home.p.clone()), dir: () => DOWN.clone().addScaledVector(this.forward(), 1), palm: () => DOWN }, each: follow });
    home.parent.add(slip); slip.position.copy(home.p); slip.quaternion.copy(home.q);
    bank.sounds.play('slip', paper(), { gain: 0.6 });
    yield* this.move(0.25, { L: { w: 0, grip: 0 } });
    if (!this.wantOut) yield* this.slide(drawer, 0, stand, true);
    yield* this.rise(0.5);
  }

  /** A drawer left open is shut. */
  *shutDrawer(l) {
    const bank = this.bank, drawer = l.kind === 'desk' ? bank.props.desk : bank.props.drawers[l.i];
    const stand = l.kind === 'desk' ? (out) => bank.W(drawer.base.x, 18.05 + out * 0.24) : (out) => bank.W(l.stand[0] - out * 0.2, l.stand[1]);
    yield* this.walk(...stand(drawer.out), bank.heading(...l.face));
    if (this.wantOut) return;
    yield* this.slide(drawer, 0, stand, l.kind === 'desk');
    yield* this.rise(0.45);
  }

  /** Makes bag `i` the one in his hand (or the one he is about to take up or draw out): the one that was goes on his back. */
  *swapTo(i) {
    const bank = this.bank, heist = bank.heist; if (i === heist.active) return;
    const old = bank.bag, next = bank.bags[i];
    heist.active = i;
    if (old.state === 'hand') {
      old.turnTo('back', bank.bags.some((b) => b !== old && b.state === 'back') ? -1 : 1); bank.sounds.play('cloth', old.group.position);
      yield* this.move(0.2, { drop: 0, back: 0, twist: 0, bend: 0.08 });
      while (old.from) yield;
    }
    if (next.state === 'back') { next.turnTo('hand'); bank.sounds.play('cloth', next.group.position); while (next.from) yield; }
  }
  *pickUp(i = this.bank.heist.active) {
    yield* this.swapTo(i);
    yield* this.toBag();
    if (this.wantOut) return;
    yield* this.takeBag();
  }
  /** Sets the bag down where he stands, ahead and to the left. */
  *putDown() {
    const p = this.G.player, f = this.forward(new THREE.Vector3()), l = this.left(new THREE.Vector3());
    yield* this.setBag(new THREE.Vector3(p.x + l.x * 0.36 + f.x * 0.2, 0, p.z + l.z * 0.36 + f.z * 0.2));
    yield* this.rise(0.55);
  }

  // ---------------------------------------------------------------- the vault's door
  /** His shoulder to it: it goes round on its hinges and he walks with it, then the wheel throws the bolts. */
  /** The door's own frame in the world: a point of it, the way its face looks, and the heading of a man facing that face. */
  leaf() {
    const door = this.bank.door;
    const local = (x, y, z, out = new THREE.Vector3()) => { door.updateMatrixWorld(true); return door.localToWorld(out.set(x, y, z)); };
    const normal = () => new THREE.Vector3(0, 0, 1).applyQuaternion(door.getWorldQuaternion(_q));
    const along = () => new THREE.Vector3(1, 0, 0).applyQuaternion(door.getWorldQuaternion(_q));
    const facing = () => { const n = normal(); return Math.atan2(-n.x, -n.z); };
    return { local, normal, along, facing };
  }
  /** Hands set where their points are now (they have hold of something that moves). */
  keepHands(hands) {
    for (const k of Object.keys(hands)) { const h = this.pose.hands[k], t = hands[k]; h.grip = t.grip; h.shape = t.shape || h.shape; h.pos.copy(t.at()); h.dir.copy(t.dir()); h.palm.copy(t.palm()); }
  }
  /** His feet going with a door: to (x, z), facing `heading`, walking forwards or back as that takes him. */
  follow(at, heading) {
    const p = this.G.player, dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz);
    p.x = at.x; p.z = at.z; p.heading += turn(p.heading, heading) * ease(10, this.dt);
    p.speed = Math.min(1.4, d / Math.max(1e-3, this.dt)); p.moveSign = dx * Math.sin(p.heading) + dz * Math.cos(p.heading) < 0 ? -1 : 1;
  }

  // ---------------------------------------------------------------- the vault's door
  /** The bolts are drawn: both hands on the grab bar at its free edge, his weight back until it breaks loose, then walking back with it;
   *  half way round he lets go, and it carries on by itself. */
  *haulDoor() {
    const bank = this.bank, sounds = bank.sounds, p = this.G.player, L = this.leaf(), bar = BANK.DOOR_W + 0.04 - 0.13;
    const spot = () => L.local(bar + 0.12, 0, 0.93);   // (square to the grab bar, at a bent arm's length: he steps back as it comes)
    while (bank.bags.some((b) => b.from)) yield;
    const s = spot();
    yield* this.walk(s.x, s.z, L.facing(), 1.2);
    const grip = (y) => ({ at: () => L.local(bar, y, 0.415), dir: () => L.along().negate(), palm: () => L.normal().negate(), grip: 1, shape: 'wrap' });
    const hands = { L: grip(1.34), R: grip(1.06) }, handle = () => L.local(bar, 1.2, 0.38);
    yield* this.move(0.55, { bend: 0.14, drop: 0.02, twist: 0, back: 0, look: handle, ...hands });
    sounds.play('seal', handle());
    // the strain: it does not want to come
    yield* this.move(1.1, { bend: 0.08, drop: 0.07, back: 0.09, each: (e) => { bank.setSwing((0.035 * e * e * e) / SWUNG); this.keepHands(hands); this.follow(spot(), L.facing()); } });
    let a = bank.swing * SWUNG, w = 0.1;
    while (a < 0.6 && !this.wantOut) {   // (further round, and the counter would be at his back)
      w += (0.36 - w) * ease(0.9, this.dt); a += w * this.dt;   // (no faster than a man can walk backwards with it)
      bank.setSwing(a / SWUNG); bank.groan(w);
      this.follow(spot(), L.facing());
      this.keepHands(hands); this.pose.look.copy(handle());
      this.pose.back += (0.025 - this.pose.back) * ease(2, this.dt); this.pose.drop += (0.03 - this.pose.drop) * ease(2, this.dt);
      yield;
    }
    // a last heave, and let go: its weight does the rest
    bank.hauling = false; bank.coast = w + 0.08; p.speed = 0; p.moveSign = 1;
    yield* this.move(0.25, { bend: 0.03, drop: 0, back: 0, twist: 0, L: { w: 0, grip: 0 }, R: { w: 0, grip: 0 } });
    const [x, z] = bank.W(BANK.HINGE[0] + 2.35, BANK.HINGE[1] - 1.55);   // (out of the way of its swing)
    this.wantOut = false;
    yield* this.walk(x, z, bank.heading(-0.8, 0.6), 1.5);
    yield* this.rise(0.4);
  }

  /** Shuts it: drawn round by its end until there is room in front of it, then both hands on its face and shoved home, and the wheel
   *  turned back to throw the bolts. */
  *closeVault() {
    const bank = this.bank, sounds = bank.sounds, p = this.G.player, L = this.leaf(), edge = BANK.DOOR_W + 0.04;
    // (the counter leaves no room beyond the door's end: he takes it by the edge from the vault's side of it)
    // (square to the door's inner face, at its end: he walks straight back with it, and his feet stay out of it)
    const beside = () => L.local(1.66, 0, -0.68), square = () => L.facing() + Math.PI;
    while (bank.bags.some((b) => b.from)) yield;
    const s = beside();
    yield* this.walk(s.x, s.z, square());
    if (this.wantOut) return;
    const end = (y) => ({ at: () => L.local(edge + 0.015, y, -0.07), dir: () => L.normal(), palm: () => L.along().negate(), grip: 1, shape: 'hook' });
    const pull = { L: end(1.3), R: end(1.02) }, look = () => L.local(edge, 1.2, 0);
    yield* this.move(0.55, { bend: 0.18, drop: 0.05, look, ...pull });
    bank.hauling = true; bank.opening = false;
    let a = bank.swing * SWUNG, w = 0.05;
    while (a > 0.6) {
      w += (0.6 - w) * ease(1.6, this.dt); a = Math.max(0.6, a - w * this.dt);
      bank.setSwing(a / SWUNG); bank.groan(w);
      this.follow(beside(), square());
      this.keepHands(pull); this.pose.look.copy(look()); this.pose.back += (0.1 - this.pose.back) * ease(3, this.dt);
      yield;
    }
    bank.stopGroan(); p.speed = 0; p.moveSign = 1;
    // round the end of it to its face
    yield* this.move(0.3, { bend: 0.04, drop: 0, back: 0, L: { w: 0, grip: 0 }, R: { w: 0, grip: 0 } });
    const front = () => L.local(1.62, 0, 0.92);
    for (const [x, y] of [[2.15, -1.18], [1.65, -1.68]]) { const [X, Z] = bank.W(BANK.HINGE[0] + x, BANK.HINGE[1] + y); yield* this.walk(X, Z, L.facing(), 1.3); }
    yield* this.walk(front().x, front().z, L.facing(), 1.2);
    const hand = (x, y, z) => ({ at: () => L.local(x, y, z), dir: () => new THREE.Vector3(0, 1, 0).addScaledVector(L.normal(), -0.15).normalize(), palm: () => L.normal().negate(), grip: 1, shape: 'flat' });
    const hands = { L: hand(1.5, 1.3, 0.27), R: hand(1.72, 1.12, 0.43) };   // (his left flat on the face outside the wheel, his right on the grab bar)
    yield* this.move(0.5, { bend: 0.34, drop: 0.08, back: 0.1, look: () => L.local(1.35, 1.2, 0.3), ...hands });
    const from = bank.swing;
    let u = 0;
    while (u < 1) {
      u = Math.min(1, u + this.dt / 2.2);
      const e = u * u * (2.2 - 1.2 * u);   // (slow to get going: it is heavy; still moving as it meets its frame)
      bank.setSwing(from * (1 - e)); bank.groan(Math.sin(Math.PI * Math.min(0.95, u)) * 0.7);
      this.follow(front(), L.facing()); this.keepHands(hands);
      this.pose.look.copy(L.local(1.35, 1.2, 0.3));
      this.pose.bend = 0.34 + 0.12 * Math.sin(Math.PI * Math.min(1, u * 2.2));
      yield;
    }
    p.speed = 0; p.moveSign = 1; bank.stopGroan(); bank.hauling = false;
    sounds.play('boom', L.local(0.9, 1.2, 0.2));
    bank.shutVault();
    yield* this.move(0.14, { bend: 0.5 });
    yield* this.move(0.35, { bend: 0.1, drop: 0, back: 0, L: { w: 0 }, R: { w: 0 } });
    // the wheel, a turn back: the bolts go home
    const rim = (a) => L.local(BANK.HUB[0] + Math.cos(a) * 0.4, BANK.HUB[1] + Math.sin(a) * 0.4, 0.42);
    const hub = () => L.local(BANK.HUB[0], BANK.HUB[1], 0.4);
    const h0 = L.local(BANK.HUB[0], 0, 0.84);
    yield* this.walk(h0.x, h0.z, bank.heading(0, 1));
    const hold = (a) => ({ at: () => rim(a), dir: () => hub().sub(rim(a)).normalize(), palm: () => L.normal().negate(), grip: 0.95, shape: 'wrap' });
    yield* this.move(0.45, { bend: 0.16, look: hub, L: hold(2.5), R: hold(0.4) });
    const w0 = bank.wheelAngle;
    sounds.play('gears', hub(), { gain: 0.8 });
    yield* this.move(1, { L: hold(1.3), R: hold(-0.8), each: (e) => { bank.setWheel(w0 + e * 2.4); bank.setBolts(1 - e); } });
    sounds.play('bolts', hub());
    bank.setDial(0);
    yield* this.rise(0.5);
  }

  /** The dial: the right hand on its knob turning it a wrist's worth at a time, letting go and taking it again; the left hand flat on
   *  the door. It moves only while he has hold of it. */
  dialStep(W, L, u, away) {
    const bank = this.bank, P = this.pose, i = Math.min(2, Math.floor(u / STOP_TIME)), x = clamp((u / STOP_TIME - i - 0.06) / 0.84);
    this.dialing = i;
    const from = STOPS[i], by = STOPS[i + 1] - from, n = Math.max(1, Math.ceil(Math.abs(by) / 2.6));
    const g = Math.min(n - 1, Math.floor(x * n)), f = x >= 1 ? 1 : x * n - g, turning = f < 0.7, q = jerk(turning ? f / 0.7 : (f - 0.7) / 0.3);
    const angle = from + (by * (g + (turning ? q : 1))) / n;
    const marks = Math.floor(angle / (TAU / 25));
    if (marks !== W.mark) { if (W.mark !== undefined && u > 0.2) bank.sounds.play('dial_tick', L.local(BANK.DIAL[0], BANK.DIAL[1], 0.35, _a)); W.mark = marks; }
    if (x >= 1 && W.stop !== i) { W.stop = i; bank.sounds.play('tumbler', L.local(BANK.DIAL[0], BANK.DIAL[1], 0.3, _a)); }
    if (x < 0.5) W.stop = null;
    bank.setDial(angle);
    // the wrist: with the dial while he has it, back again with the fingers opened
    const roll = Math.sign(by) * (turning ? -0.7 + 1.4 * q : 0.7 - 1.4 * q), normal = L.normal();
    const palm = DOWN.clone().applyAxisAngle(normal, roll), reach = away < 0.3 ? jerk(clamp(u / 0.45)) : 0;
    const knob = L.local(BANK.DIAL[0], BANK.DIAL[1], 0.335);
    const R = P.hands.R, Lh = P.hands.L;
    R.pos.copy(knob).addScaledVector(palm, -(turning ? 0.036 : 0.06)).addScaledVector(normal, 0.012).addScaledVector(L.along(), 0.012);
    R.dir.copy(normal).multiplyScalar(-0.75).addScaledVector(L.along(), -0.6).addScaledVector(UP, 0.22).normalize();   // (in line with the forearm that comes up to it)
    R.palm.copy(palm); R.w = reach; R.grip = turning ? 1 : 0.25; R.shape = 'knob';
    Lh.w = Math.max(0, Lh.w - this.dt * 4);   // (his left arm hangs: a dial is turned with one hand)
    P.bend = 0.07 * reach; P.drop = 0; P.back = 0; P.twist = -0.05 * reach; P.side = 0;
    P.look.copy(knob); P.lookW = reach;
  }

  // ---------------------------------------------------------------- the dial and the wheel (the use key held: bank.js)
  /** `held`: the key is down, `u` for how long he has been at it (s). The three numbers on the dial, then across to the wheel, hand over
   *  hand round its rim, and the bolts coming back out of the frame as it goes round. */
  turnWheel(dt, held, u) {
    const W = this.wheel, bank = this.bank, p = this.G.player, door = bank.door;
    if (!held && bank.boltsDrawn > 0 && !bank.heist.open && !this.gen) bank.setBolts(Math.max(0, bank.boltsDrawn - dt * 3));   // (let go of, the bolts drop back)
    this.dialing = null;
    if (!held && W.k <= 0) { if (this.stepping) { this.stepping = 0; p.busy = false; p.placed = false; p.speed = 0; } return; }
    if (!door) return;
    const L = this.leaf(), local = L.local, dialing = u < DIALLED;
    // first he walks up to it, and if a bag is in his hand it goes on his back
    if (held) {
      const s = dialing ? local(BANK.DIAL[0] - 0.14, 0, 0.82) : local(BANK.HUB[0], 0, 0.84), h = bank.heading(0, 1);
      const dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz), far = W.k <= 0 && (d > 0.04 || Math.abs(turn(p.heading, h)) > 0.1);
      const step = Math.min(d, Math.min(1.3, Math.max(0.3, d * 4)) * dt);
      if (d > 1e-4) { p.x += (dx / d) * step; p.z += (dz / d) * step; }
      const face = far && d > 0.5 ? Math.atan2(dx, dz) : h;
      p.heading += clamp(turn(p.heading, face) * ease(10, dt), -4.8 * dt, 4.8 * dt); p.vx = p.vz = 0;
      p.speed = d > 0.04 ? Math.min(W.k > 0 ? 0.55 : 1.3, step / Math.max(1e-3, dt)) : far ? 0.5 : 0;   // (from dial to wheel: a short step, not a stride) p.moveSign = dx * Math.sin(p.heading) + dz * Math.cos(p.heading) < -0.3 * d ? -1 : 1;
      p.busy = true; p.placed = true; p.sync();
      this.stepping += dt;
      if (W.k <= 0 && this.stepping < 3 && (far || bank.bags.some((b) => b.state === 'hand' || b.from))) return;
    }
    W.k = clamp(W.k + (held ? dt / 0.4 : -dt / 0.3));
    if (held) {
      if (dialing) this.dialStep(W, L, u, 0);
      else if (W.k > 0.85 && u >= DIALLED + ACROSS) {
        // (the wheel goes round only as far as, and as fast as, his hands take it)
        const n = clamp((u - DIALLED - ACROSS) / PULL, 0, PULLS), done = Math.min(PULLS, Math.floor(n) + jerk(clamp((n % 1) / GRIP)));
        const v = Math.abs(done - W.done) * TURN / Math.max(1e-3, dt);
        bank.setWheel(bank.wheelAngle - (done - W.done) * TURN); W.done = done; W.t += dt;
        bank.setBolts(done / PULLS);
        const home = Math.floor(bank.boltsDrawn * 9.99);
        if (home > (W.home ?? 0)) bank.sounds.play('tumbler', local(1.6, 1.1, 0.2, _a), { rate: 0.55 + 0.02 * home, gain: 1.3 });
        W.home = home;
        if (v > 0.4 && (W.beat -= dt) <= 0) { W.beat = rnd(0.16, 0.24); bank.sounds.play('ratchet', local(BANK.HUB[0], BANK.HUB[1], 0.4, _a)); }
        if (u > RULES.HOLD.wheel - 0.75 && !W.thrown) { W.thrown = true; bank.sounds.play('bolts', local(1.5, 1.2, 0.3, _a)); }
        W.loop ||= bank.sounds.loop('gears', local(BANK.HUB[0], BANK.HUB[1], 0.3, _a));
        W.loop.drive(v / 2.4, _a);
      }
      if (u < DIALLED + ACROSS) { W.thrown = false; W.done = 0; }
    } else if (W.loop) { W.loop.stop(); W.loop = null; }
    if (W.k <= 0) { this.pose = newPose(); this.stepping = 0; p.busy = false; p.placed = false; p.speed = 0; return; }
    if (dialing) return;
    const P = this.pose, e = jerk(W.k);
    // a hand at each side of the rim: they take it round together as far as arms go, open, come back and take it again
    const c = clamp((u - DIALLED - ACROSS) / PULL, 0, PULLS) % 1, pull = u >= RULES.HOLD.wheel - 0.05 ? 1 : c;
    const turning = u > DIALLED + ACROSS && pull < GRIP, back = u > DIALLED + ACROSS && !turning;
    const q = turning ? jerk(pull / GRIP) : back ? 1 - jerk((pull - GRIP) / (1 - GRIP)) : 0;
    const off = back ? Math.sin((Math.PI * (pull - GRIP)) / (1 - GRIP)) : 0;
    // coming from the dial: his hand off it, a step across, and only then both hands up to the rim
    const across = clamp((u - DIALLED) / ACROSS), on = jerk(clamp((across - 0.45) / 0.55));
    for (const [s, base] of [['L', Math.PI], ['R', 0]]) {
      const a = base + TURN / 2 - TURN * q, h = P.hands[s];
      if (across < 0.45) { h.w = Math.min(h.w, e * (1 - jerk(across / 0.45))); continue; }   // (as it was, let fall)
      local(BANK.HUB[0] + Math.cos(a) * 0.4, BANK.HUB[1] + Math.sin(a) * 0.4, 0.43 + off * 0.05, h.pos);
      h.dir.set(0, 0, -1).applyQuaternion(door.getWorldQuaternion(_q)).addScaledVector(UP, 0.25).normalize();   // (the forearm comes straight at the rim)
      h.palm.copy(L.along()).multiplyScalar(s === 'L' ? 1 : -1);
      h.w = e * on; h.grip = back ? 0.2 : 1; h.shape = 'wrap';
    }
    // his weight goes over with it, a little: no more than that
    const lean = (q - 0.5) * (turning || back ? 1 : 0);
    P.bend = e * 0.1 * on; P.drop = e * 0.02 * on; P.back = e * 0.02 * on; P.twist = e * 0.07 * lean; P.side = e * 0.05 * lean;
    local(BANK.HUB[0], BANK.HUB[1], 0.4, P.look); P.lookW = e;
  }
}