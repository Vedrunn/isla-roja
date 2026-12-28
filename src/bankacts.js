// What Calvin does with his body in the bank, as sequences in time: walking to the thing, bending to it, his hand on the handle, the
// drawer coming out with it, each bundle lifted out and let into the bag, the bag set down and taken up, the vault's door pushed shut.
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
import { RULES } from './heist.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const jerk = (u) => u * u * u * (u * (u * 6 - 15) + 10);   // (starts and ends at rest, as a limb does)
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const rnd = (a, b) => a + Math.random() * (b - a);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
/** How a bundle sits in a hand: across the palm, flat to it. */
const HOLD = [1, -1].map((side) => {
  const x = new THREE.Vector3(0, 0, 1), y = new THREE.Vector3(-side, 0, 0), z = new THREE.Vector3().crossVectors(x, y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
});
export const DRAWER_TIME = 0.95;
export const SWUNG = 1.75;   // how far the vault's door goes round (rad)
const TAU = Math.PI * 2;
// ---- the combination: right to 4, left to 18, right to 61 (the dial's angle at each stop), each so long; then across to the wheel
const STOPS = [0, TAU * (0.04 - 2), TAU * (0.18 - 1), TAU * (0.61 - 2)], STOP_TIME = 1.25, DIALLED = STOP_TIME * 3, ACROSS = 0.6;

export class Acts {
  /** `bank`: its G, heist, W(x, y), top, heading(dx, dy), lot, sounds; `bag`, `props` once they are there. */
  constructor(bank) {
    this.bank = bank; this.pose = newPose(); this.gen = null; this.name = ''; this.dt = 0; this.wantOut = false; this.speed = 0;
    this.held = { L: null, R: null };   // bundles in his hands: { mesh, k (how far it has settled into the grip), from, q }
    this.falling = [];                  // bundles let go, on their way down into the bag
    this.wheel = { k: 0, t: 0, spin: 0, beat: 0, loop: null }; this.dialing = null;
    this.carryW = 0; this.lean = 0;
    this.fingers = { L: newFingers(), R: newFingers() }; this.time = 0;
  }

  get G() { return this.bank.G; }
  get busy() { return !!this.gen || this.wheel.k > 0.05; }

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
    this.wheel.k = 0; this.wheel.loop?.stop(); this.wheel.loop = null; this.dialing = null;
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
      f.t += dt / f.time;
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
    // carrying, and nothing else going on: the left arm holds the bag a little clear of his leg
    const carry = bag?.state === 'hand' && !this.gen && this.wheel.k < 0.05;
    if (carry) this.carryW = Math.max(this.carryW, h.w);   // (an arm that already holds it goes on holding)
    this.carryW += ((carry ? 1 : 0) - this.carryW) * ease(9, dt);
    if (!this.gen && this.wheel.k < 0.05) {
      if (this.carryW > 0.01) {
        palmAt(human, 1, _a);
        const yaw = human.group.rotation.y, side = 0.075 + 0.05 * bag.group.visible;
        _a.x += Math.cos(yaw) * side; _a.z -= Math.sin(yaw) * side; _a.y += 0.01;
        if (h.w < 0.01) h.pos.copy(_a); else h.pos.lerp(_a, ease(30, dt));
        h.dir.set(0, -1, 0); h.palm.set(-Math.cos(yaw), 0, Math.sin(yaw)); h.w = this.carryW; h.grip = 1; h.shape = 'hook';
      } else { h.w = 0; h.grip = 0; }
    }
    this.pose.rest = this.gen ? clamp((this.pose.drop - 0.08) / 0.16) : 0;
    // (what he has on him bends him a little, and pulls him over from the arm that has a bag in it)
    const heist = this.bank.heist, free = !this.gen && this.wheel.k < 0.05 && !this.G.combat.aiming;
    this.lean += ((free ? heist.weight : 0) - this.lean) * ease(4, dt);
    if (this.lean > 0.01) {
      const bend = this.pose.bend, side = this.pose.side;
      this.pose.bend += this.lean * 0.065; this.pose.side -= this.carryW * 0.02 * heist.fill;
      applyPose(human, this.pose);
      this.pose.bend = bend; this.pose.side = side;
    } else applyPose(human, this.pose);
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

  // ---------------------------------------------------------------- the pieces the sequences are made of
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
      u = Math.min(1, u + this.dt / Math.max(0.02, dur));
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
    let stuck = 0;
    for (;;) {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.02 || this.wantOut || (stuck += this.dt) > 4) break;
      const dir = Math.atan2(dx, dz), backwards = d < 0.6 && Math.cos(dir - p.heading) < -0.2;
      const face = backwards || d < 0.3 ? heading : dir;
      p.heading += clamp(turn(p.heading, face) * ease(10, this.dt), -7 * this.dt, 7 * this.dt);
      this.speed += (Math.min(speed, Math.max(0.3, d * 3.2)) - this.speed) * ease(9, this.dt);
      const s = Math.min(d, this.speed * this.dt);
      p.x += (dx / d) * s; p.z += (dz / d) * s; p.speed = this.speed; p.moveSign = Math.cos(dir - p.heading) < -0.3 ? -1 : 1;
      yield;
    }
    this.speed = 0; p.moveSign = 1;
    let t = 0;
    while (Math.abs(turn(p.heading, heading)) > 0.02 && !this.wantOut && (t += this.dt) < 1.5) { p.heading += clamp(turn(p.heading, heading) * ease(9, this.dt), -4.5 * this.dt, 4.5 * this.dt); yield; }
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
  *rise(dur = 0.55) { yield* this.move(dur, { drop: 0, back: 0, bend: 0, twist: 0, side: 0, lookW: 0, L: { w: 0, grip: 0 }, R: { w: 0, grip: 0 } }); }

  // ---------------------------------------------------------------- the bag
  /** Sets the bag he carries down on the floor at `spot` (world), its length along `yaw`. */
  *setBag(spot) {
    const bag = this.bank.bag; if (bag.state !== 'hand' && bag.state !== 'back') return;
    const floor = this.floor();
    if (bag.state === 'back') { bag.turnTo('hand'); this.bank.sounds.play('cloth', bag.group.position); yield* this.wait(0.42); }
    const low = new THREE.Vector3(spot.x, floor + bag.drop - 0.035, spot.z), lower = new THREE.Vector3(spot.x, floor + bag.mesh.height() + 0.05, spot.z);
    const body = this.bodyFor(lower), hand = { at: () => low, dir: () => DOWN, palm: () => this.left().negate(), grip: 1, shape: 'hook' };
    yield* this.move(rnd(0.5, 0.6), { ...body, look: () => lower, L: hand });
    this.bank.sounds.play('bag_down', spot, { gain: 0.6 + 0.6 * this.bank.heist.fill, rate: 1.08 - 0.22 * this.bank.heist.fill });
    yield* this.move(0.2, { L: { ...hand, at: () => lower } });
    // let go: it stays where it is, and its handles fall
    bag.place(bag.group.position.x, floor, bag.group.position.z, bag.yaw); bag.lift = 1;
    this.bank.changed();
    yield* this.move(0.18, { L: { at: () => _a.copy(lower).addScaledVector(UP, 0.08), grip: 0 } });
    yield* this.move(0.22, { L: { w: 0, grip: 0 } });   // (the hand comes away: it has nothing to do)
  }

  /** Takes hold of the bag (he must be beside it) and lifts it. */
  *takeBag() {
    const bag = this.bank.bag; if (bag.state !== 'floor') return;
    const grip = bag.gripPoint(new THREE.Vector3()), floor = this.floor();
    if (bag.zip > 0.02) yield* this.zip(0);
    const hand = { at: () => grip, dir: () => DOWN, palm: () => this.left().negate(), grip: 0.1, shape: 'hook' };
    yield* this.move(rnd(0.5, 0.62), { ...this.bodyFor(grip), look: () => grip, L: { ...hand, arc: 0.05 } });
    yield* this.move(0.14, { L: { ...hand, grip: 1 } });
    bag.state = 'hand'; bag.was = null; bag.lift = 0.3;
    this.bank.sounds.play('bag_lift', grip, { rate: 1.08 - 0.2 * this.bank.heist.fill });
    this.bank.changed();
    // up with it: the heavier, the slower, and the more he leans against it
    const heavy = this.bank.heist.fill, up = new THREE.Vector3(), p = this.G.player;
    const hang = () => { const l = this.left(_a); return up.set(p.x + l.x * 0.31, floor + 0.83 - heavy * 0.03, p.z + l.z * 0.31); };
    yield* this.move(0.55 + heavy * 0.35, { drop: 0, back: 0, bend: heavy * 0.1, twist: 0, side: -heavy * 0.035, lookW: 0, L: { at: hang, dir: () => DOWN, grip: 1, arc: -0.03 } });
    yield* this.move(0.2, { bend: 0, side: 0 });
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
    yield* this.move(0.36, { ...this.bodyFor(bag.zipPoint(from, at)), look: tab, L: { w: 0, grip: 0 }, R: this.down(tab, -1, 1) });
    this.bank.sounds.play('zip', tab(), { rate: to > from ? 1 : 0.92 });
    yield* this.move(0.46, { R: this.down(tab, -1, 1), each: (e) => { bag.zip = from + (to - from) * e; } });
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
    yield* this.move(rnd(0.46, 0.56), { ...this.bodyFor(bar()), look: bar, R: { ...hand, grip: 0, arc: 0.04 } });
    if (pulling) { yield* this.move(0.13, { R: hand }); sounds.play('handle', bar()); }
    yield* this.wait(rnd(0.05, 0.14));
    const [x0, z0] = [p.x, p.z], [x1, z1] = stand(to), loop = sounds.loop(wood ? 'slide_wood' : 'slide', bar());
    this.bank.loops.push(loop);
    let last = from;
    const dur = DRAWER_TIME * Math.max(0.35, Math.abs(to - from)) * rnd(0.92, 1.1);
    let u = 0;
    while (u < 1) {
      u = Math.min(1, u + this.dt / dur);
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
    yield* this.move(0.16, { bend: jolt, R: { grip: 0 } });
  }

  // ---------------------------------------------------------------- taking the money
  /** `l`: the thing at hand { kind: 'sack' | 'stack' | 'box', i, stand: [x, y], face: [dx, dy] }. The whole of it: there, bag down and open, bundle by bundle, shut and up. */
  *collect(l) {
    const bank = this.bank, heist = bank.heist, p = this.G.player;
    const [X, Z] = bank.W(...l.stand), heading = bank.heading(...l.face);
    const f = this.dirOf(...l.face), lf = new THREE.Vector3(f.z, 0, -f.x);
    // ---- which bag: the one in his hand if it has room, else the other, on his back or lying near
    const has = (b) => b.state === 'hand' || b.state === 'back';
    const near = (b) => b.state === 'floor' && Math.hypot(b.group.position.x - X, b.group.position.z - Z) < 2.6;
    const room = () => [heist.active, ...bank.bags.keys()].find((i) => heist.fits(l.kind, i) && (has(bank.bags[i]) || near(bank.bags[i])));
    const first = room(); if (first === undefined) return;
    yield* this.swapTo(first);
    let bag = bank.bag;
    // ---- there, and the bag down beside him (if it is not there already)
    const spot = new THREE.Vector3(X + lf.x * 0.44 + f.x * 0.08, 0, Z + lf.z * 0.44 + f.z * 0.08);
    if (bag.state === 'floor' && Math.hypot(bag.group.position.x - spot.x, bag.group.position.z - spot.z) > 0.22) yield* this.pickUp();
    yield* this.walk(X, Z, heading);
    if (this.wantOut) return yield* this.rise(0.3);
    yield* this.setBag(spot);
    if (this.wantOut) return yield* this.rise(0.35);
    yield* this.zip(1);
    if (this.wantOut) return yield* this.rise(0.35);
    const drawer = l.kind === 'box' ? bank.props.drawers[l.i] : null, sack = l.kind === 'sack' ? bank.props.sacks[l.i] : null;
    const heap = drawer ? drawer.heap : sack ? sack.heap : bank.props.stacks[l.i];
    const standAt = (out) => bank.W(l.stand[0] - out * 0.2, l.stand[1]);
    // ---- the thing opened
    if (drawer && drawer.out < 0.99) yield* this.slide(drawer, 1, standAt);
    if (sack && sack.open < 0.99) yield* this.untie(sack, l.i);
    // ---- bundle by bundle, two hands at a time
    let round = 0;
    for (;;) {
      while (!this.wantOut && heist.wad(l.kind, l.i)) {
        for (const s of round % 4 === 3 ? ['R', 'L'] : ['L', 'R']) {
          if (this.wantOut || !heist.wad(l.kind, l.i) || this.held[s]) continue;
          yield* this.pick(s, heap, l);
        }
        yield* this.put();
        round++;
        if (round % 3 === 0 && !this.wantOut) yield* this.move(rnd(0.25, 0.45), { bend: this.pose.bend * 0.75, look: () => this.dirOf(...l.face, _b).multiplyScalar(0.7).add(_a.set(p.x, this.floor() + 0.8, p.z)), L: { w: 0 }, R: { w: 0 } });   // (a breath, a look at what is left)
      }
      // this bag is full and there is more: shut it, sling it, and set the other down in its place
      if (this.wantOut || !heist.has(l.kind, l.i)) break;
      const next = bank.bags.findIndex((b, i) => i !== heist.active && heist.fits(l.kind, i) && has(b));
      if (next < 0) break;
      this.G.hud.toast('THAT ONE IS FULL', '', false, true);
      yield* this.zip(0);
      yield* this.takeBag();
      yield* this.swapTo(next);
      bag = bank.bag;
      yield* this.setBag(spot);
      yield* this.zip(1);
      if (this.wantOut) return yield* this.rise(0.35);
    }
    if (this.wantOut) { yield* this.put(); return yield* this.rise(0.35); }
    // ---- shut, zipped, and up
    if (drawer) yield* this.slide(drawer, 0, standAt);
    bag.zipPoint(bag.zip, _a);
    yield* this.zip(0);
    yield* this.takeBag();
    if (heist.has(l.kind, l.i)) this.G.hud.toast(bank.bags.every(has) ? 'BOTH BAGS ARE FULL' : 'THE BAG IS FULL', '', false, true);
  }

  /** One bundle out of the heap into hand `s`. */
  *pick(s, heap, l) {
    const bank = this.bank, heist = bank.heist, side = s === 'L' ? 1 : -1;
    const i = heap.count - 1; if (i < 0) return;
    const at = new THREE.Vector3(), yaw = heap.world(i, at), over = at.clone().addScaledVector(UP, 0.024 + rnd(-0.004, 0.004));
    over.x += rnd(-0.01, 0.01); over.z += rnd(-0.01, 0.01);
    yield* this.move(rnd(0.4, 0.55), { ...this.bodyFor(over), look: () => at, [s]: { ...this.down(() => over, side, 0.1, 'bundle'), arc: 0.08 } });
    yield* this.move(0.14, { [s]: { grip: 1 } });
    const n = heist.wad(l.kind, l.i);
    if (!heist.take(l.kind, l.i)) return;
    const mesh = bundleMesh(RULES.UNIT[l.kind]);
    for (let k = 1; k < n; k++) { const under = bundleMesh(RULES.UNIT[l.kind]); under.position.set(rnd(-0.008, 0.008), -k * NOTE.H, rnd(-0.008, 0.008)); under.rotation.y = rnd(-0.08, 0.08); mesh.add(under); }
    mesh.position.copy(at); mesh.quaternion.setFromAxisAngle(UP, yaw); this.G.scene.add(mesh);
    this.held[s] = { mesh, k: 0, from: at.clone(), q: mesh.quaternion.clone() };
    bank.syncMoney();
    bank.sounds.play(l.kind === 'sack' ? 'sack' : 'bundle_pick', at, l.kind === 'sack' ? { gain: 0.6 } : {});
    if (l.kind === 'sack') bank.sounds.play('bundle_pick', at);
    // up clear of the rest, and in to him while the other hand goes out: nothing is held at the end of a straight arm
    const p = this.G.player, f = this.forward(new THREE.Vector3()), lf = this.left(new THREE.Vector3());
    const lift = over.clone().addScaledVector(UP, 0.09).addScaledVector(f, -0.06);
    yield* this.move(rnd(0.16, 0.22), { [s]: { at: () => lift, grip: 1 } });
    const near = new THREE.Vector3(p.x + f.x * 0.27 + lf.x * side * 0.2, this.floor() + 1.02, p.z + f.z * 0.27 + lf.z * side * 0.2);
    yield* this.move(rnd(0.22, 0.3), { bend: this.pose.bend * 0.55, drop: this.pose.drop * 0.6, [s]: { at: () => near, dir: () => f, palm: () => DOWN, grip: 1 } });
  }

  /** What is in his hands into the bag, one after the other. */
  *put() {
    const bank = this.bank, bag = bank.bag, p = this.G.player;
    const first = ['L', 'R'].filter((s) => this.held[s]);
    if (!first.length) return;
    const thumb = Math.random() < 0.2 && this.held.R;   // (now and then he thumbs through one: is it what it says?)
    if (thumb) {
      const chest = () => { const f = this.forward(_a), l = this.left(_b); return new THREE.Vector3(p.x + f.x * 0.34 - l.x * 0.05, this.floor() + 1.02, p.z + f.z * 0.34 - l.z * 0.05); };
      yield* this.move(0.4, { drop: 0.05, bend: 0.14, back: 0.03, twist: 0.1, look: chest, R: { at: chest, dir: () => this.left().multiplyScalar(0.8).addScaledVector(UP, 0.2), palm: () => new THREE.Vector3(0, 1, 0), grip: 1, shape: 'bundle' } });
      bank.sounds.play('riffle', chest());
      yield* this.wait(0.55);
    }
    const mouth = bag.mouth(new THREE.Vector3()), over = mouth.clone().addScaledVector(UP, 0.15);
    const body = this.bodyFor(over);
    for (const [n, s] of first.entries()) {
      const side = s === 'L' ? 1 : -1, l = this.left(new THREE.Vector3()), target = over.clone().addScaledVector(l, side * 0.05);
      const to = { ...body, look: () => mouth, [s]: { ...this.down(() => target, side, 1, 'bundle'), arc: 0.09 } };
      const other = first[n + 1];
      if (other) { const wait = over.clone().addScaledVector(l, -side * 0.14).addScaledVector(UP, 0.16); to[other] = { at: () => wait, grip: 1 }; }
      yield* this.move(n ? rnd(0.24, 0.32) : rnd(0.45, 0.6), to);
      const held = this.held[s];
      this.held[s] = null;
      this.falling.push({ mesh: held.mesh, from: held.mesh.position.clone(), i: bag.count + this.falling.length * RULES.WAD, t: 0, time: 0.17 });
      yield* this.move(0.12, { [s]: { grip: 0.1 } });
    }
    yield* this.wait(0.08);
  }

  /** Unties a payroll sack and rolls its neck open: both hands. */
  *untie(sack, i) {
    const bank = this.bank, neck = sack.neck(new THREE.Vector3()), p = this.G.player;
    const hand = (side, lift = 0) => {
      const at = new THREE.Vector3();
      return { at: () => { const a = Math.atan2(p.x - neck.x, p.z - neck.z) + side * 0.9; sack.rim(a, at); at.y += lift; return at; }, dir: () => new THREE.Vector3(neck.x - at.x, -0.25, neck.z - at.z).normalize(), palm: () => new THREE.Vector3(0, -1, 0), grip: 0.6, shape: 'wrap' };
    };
    yield* this.move(0.55, { ...this.bodyFor(neck), look: () => neck, L: hand(1, 0.03), R: hand(-1, 0.03) });
    bank.sounds.play('twine', neck);
    for (let k = 0; k < 2; k++) {   // (two tugs at the knot)
      const t = neck.clone().addScaledVector(this.left(_a), -0.09).addScaledVector(UP, 0.07);
      yield* this.move(0.2, { R: { at: () => t, grip: 1, shape: 'pinch' } });
      yield* this.move(0.2, { R: hand(-1, 0.02) });
    }
    bank.sounds.play('sack', neck);
    const n = bank.heist.left('sack', i);
    yield* this.move(0.6, { L: hand(1), R: hand(-1), each: (e) => sack.shape(n, e) });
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

  /** Makes bag `i` the one in his hand (or the one he is about to take up): the one that was goes on his back. */
  *swapTo(i) {
    const bank = this.bank, heist = bank.heist; if (i === heist.active) return;
    const old = bank.bag, next = bank.bags[i];
    heist.active = i;
    let moved = false;
    if (old.state === 'hand') { old.turnTo('back', 1); bank.sounds.play('cloth', old.group.position); moved = true; }
    if (next.state === 'back') { next.turnTo('hand'); bank.sounds.play('cloth', next.group.position, { delay: 0.12 }); moved = true; }
    if (moved) yield* this.move(0.45, { twist: 0, bend: 0.08 });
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
    const spot = () => L.local(1.98, 0, 0.6);   // (beside the bar's end, clear of the counter behind him)
    const s = spot();
    yield* this.walk(s.x, s.z, L.facing(), 1.2);
    const grip = (y) => ({ at: () => L.local(bar, y, 0.415), dir: () => L.along().negate(), palm: () => L.normal().negate(), grip: 1, shape: 'wrap' });
    const hands = { L: grip(1.34), R: grip(1.06) }, handle = () => L.local(bar, 1.2, 0.38);
    yield* this.move(0.55, { bend: 0.2, drop: 0.05, twist: 0.3, back: 0, look: handle, ...hands });
    sounds.play('seal', handle());
    // the strain: it does not want to come
    yield* this.move(0.85, { bend: 0.06, drop: 0.16, back: 0.14, each: (e) => { bank.setSwing((0.035 * e * e) / SWUNG); this.keepHands(hands); this.follow(spot(), L.facing()); } });
    let a = bank.swing * SWUNG, w = 0.1;
    while (a < 0.8 && !this.wantOut) {
      w += (0.62 - w) * ease(1.5, this.dt); a += w * this.dt;
      bank.setSwing(a / SWUNG); bank.groan(w);
      this.follow(spot(), L.facing());
      this.keepHands(hands); this.pose.look.copy(handle());
      this.pose.back += (0.05 - this.pose.back) * ease(2, this.dt); this.pose.drop += (0.08 - this.pose.drop) * ease(2, this.dt);
      yield;
    }
    // a last heave, and let go: its weight does the rest
    bank.hauling = false; bank.coast = w + 0.12; p.speed = 0; p.moveSign = 1;
    yield* this.move(0.3, { bend: 0.04, drop: 0.02, back: 0, twist: 0.1, L: { w: 0, grip: 0 }, R: { w: 0, grip: 0 } });
    const [x, z] = bank.W(BANK.HINGE[0] + 2.65, BANK.HINGE[1] - 1.45);
    this.wantOut = false;
    yield* this.walk(x, z, bank.heading(-0.75, 0.65), 1.2);
    yield* this.rise(0.4);
  }

  /** Shuts it: drawn round by its end until there is room in front of it, then both hands on its face and shoved home, and the wheel
   *  turned back to throw the bolts. */
  *closeVault() {
    const bank = this.bank, sounds = bank.sounds, p = this.G.player, L = this.leaf(), edge = BANK.DOOR_W + 0.04;
    // (the counter leaves no room beyond the door's end: he takes it by the edge from the vault's side of it)
    const beside = () => L.local(1.64, 0, -0.55), toEnd = (at) => { const e = L.local(edge, 0, 0); return Math.atan2(e.x - at.x, e.z - at.z); };
    const s = beside();
    yield* this.walk(s.x, s.z, toEnd(s));
    if (this.wantOut) return;
    const end = (y) => ({ at: () => L.local(edge + 0.015, y, -0.07), dir: () => L.normal(), palm: () => L.along().negate(), grip: 1, shape: 'hook' });
    const pull = { L: end(1.3), R: end(1.02) }, look = () => L.local(edge, 1.2, 0);
    yield* this.move(0.55, { bend: 0.18, drop: 0.05, look, ...pull });
    bank.hauling = true; bank.opening = false;
    let a = bank.swing * SWUNG, w = 0.05;
    while (a > 0.6) {
      w += (0.6 - w) * ease(1.6, this.dt); a = Math.max(0.6, a - w * this.dt);
      bank.setSwing(a / SWUNG); bank.groan(w);
      const at = beside();
      this.follow(at, toEnd(at));
      this.keepHands(pull); this.pose.look.copy(look()); this.pose.back += (0.1 - this.pose.back) * ease(3, this.dt);
      yield;
    }
    bank.stopGroan(); p.speed = 0; p.moveSign = 1;
    // round the end of it to its face
    yield* this.move(0.3, { bend: 0.04, drop: 0, back: 0, L: { w: 0, grip: 0 }, R: { w: 0, grip: 0 } });
    const front = () => L.local(1.45, 0, 0.82);
    for (const [x, y] of [[2.15, -1.18], [1.65, -1.68]]) { const [X, Z] = bank.W(BANK.HINGE[0] + x, BANK.HINGE[1] + y); yield* this.walk(X, Z, L.facing(), 1.3); }
    yield* this.walk(front().x, front().z, L.facing(), 1.2);
    const hand = (x) => ({ at: () => L.local(x, 1.18, 0.27), dir: () => new THREE.Vector3(0, 1, 0).addScaledVector(L.normal(), -0.15).normalize(), palm: () => L.normal().negate(), grip: 1, shape: 'flat' });
    const hands = { L: hand(1.5), R: hand(1.12) };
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
    const h0 = L.local(BANK.HUB[0], 0, 0.86);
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
    L.local(BANK.DIAL[0] - 0.2, 1.08, 0.262, Lh.pos);
    Lh.dir.set(0, 1, 0); Lh.palm.copy(normal).negate(); Lh.w = reach; Lh.grip = 1; Lh.shape = 'flat';
    P.bend = 0.2 * reach + 0.015 * Math.sin(u * 2.2); P.drop = 0.06 * reach; P.back = 0.04 * reach; P.twist = -0.08 * reach; P.side = 0;
    P.look.copy(knob); P.lookW = reach;
  }

  // ---------------------------------------------------------------- the dial and the wheel (the use key held: bank.js)
  /** `held`: the key is down, `u` for how long he has been at it (s). The three numbers on the dial, then across to the wheel, hand over
   *  hand round its rim, and the bolts coming back out of the frame as it goes round. */
  turnWheel(dt, held, u) {
    const W = this.wheel, bank = this.bank, p = this.G.player, door = bank.door;
    if (!held && bank.boltsDrawn > 0 && !bank.heist.open && !this.gen) bank.setBolts(Math.max(0, bank.boltsDrawn - dt * 3));   // (let go of, the bolts drop back)
    this.dialing = null;
    if (!held && W.k <= 0) return;
    W.k = clamp(W.k + (held ? dt / 0.4 : -dt / 0.3));
    if (!door) return;
    const L = this.leaf(), local = L.local, dialing = u < DIALLED;
    if (held) {
      const s = dialing ? local(BANK.DIAL[0] - 0.15, 0, 0.8) : local(BANK.HUB[0], 0, 0.86);
      const h = bank.heading(0, 1), k = ease(dialing ? 7 : 6, dt);
      const d = Math.hypot(s.x - p.x, s.z - p.z), px = p.x, pz = p.z;
      p.x += (s.x - p.x) * k; p.z += (s.z - p.z) * k; p.heading += turn(p.heading, h) * k; p.vx = p.vz = 0;
      p.speed = d > 0.06 ? Math.min(1.4, Math.hypot(p.x - px, p.z - pz) / Math.max(1e-3, dt)) : 0; p.busy = true; p.placed = true;
      p.sync();
      if (dialing) this.dialStep(W, L, u, d);
      else if (W.k > 0.85 && u >= DIALLED + ACROSS) {
        const v = 2.4 * (0.75 + 0.25 * Math.sin(W.t * 4.7));
        W.spin += v * dt; bank.setWheel(bank.wheelAngle - v * dt); W.t += dt;
        bank.setBolts(clamp((u - DIALLED - ACROSS) / (RULES.HOLD.wheel - DIALLED - ACROSS)));
        if ((W.beat -= dt) <= 0) { W.beat = rnd(0.16, 0.24); bank.sounds.play('ratchet', local(BANK.HUB[0], BANK.HUB[1], 0.4, _a)); }
        if (u > RULES.HOLD.wheel - 0.75 && !W.thrown) { W.thrown = true; bank.sounds.play('bolts', local(1.5, 1.2, 0.3, _a)); }
        W.loop ||= bank.sounds.loop('gears', local(BANK.HUB[0], BANK.HUB[1], 0.3, _a));
        W.loop.drive(v / 2.4, _a);
      }
      if (u < DIALLED + ACROSS) W.thrown = false;
    } else if (W.loop) { W.loop.stop(); W.loop = null; }
    if (W.k <= 0) { this.pose = newPose(); p.busy = false; p.placed = false; return; }
    if (dialing) return;
    const P = this.pose, e = jerk(W.k);
    // hand over hand: each holds the rim and draws it round, then lets go and reaches back for the next hold
    for (const [s, base, off] of [['L', 2.55, 0], ['R', 0.6, 0.5]]) {
      const ph = (W.t * 0.85 + off) % 1, holding = ph < 0.66, q = holding ? ph / 0.66 : jerk((ph - 0.66) / 0.34);
      const a = base + (holding ? 0.55 - 1.1 * q : -0.55 + 1.1 * q), h = P.hands[s];
      local(BANK.HUB[0] + Math.cos(a) * 0.4, BANK.HUB[1] + Math.sin(a) * 0.4, 0.42 + (holding ? 0 : Math.sin(Math.PI * q) * 0.09), h.pos);
      local(BANK.HUB[0], BANK.HUB[1], 0.4, _b); h.dir.copy(_b).sub(h.pos).normalize();
      h.palm.set(0, 0, -1).applyQuaternion(door.getWorldQuaternion(_q));
      h.w = e; h.grip = holding ? 1 : 0.15; h.shape = 'wrap';
    }
    const sway = Math.sin(W.t * 0.85 * Math.PI * 4);
    P.bend = e * (0.17 + 0.05 * sway); P.drop = e * (0.07 + 0.025 * sway); P.back = e * 0.06; P.twist = e * 0.13 * Math.sin(W.t * 0.85 * Math.PI * 2); P.side = e * 0.03 * Math.sin(W.t * 0.85 * Math.PI * 2);
    local(BANK.HUB[0], BANK.HUB[1], 0.4, P.look); P.lookW = e;
  }
}