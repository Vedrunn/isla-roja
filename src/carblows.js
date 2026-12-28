// Calvin hits a car. With nobody in reach in front of him his fists, boots and the machete go for the car he looks at: where he looks decides the spot, and the spot the blow (up at the doors and
// windows he punches, down at the sills, bumpers and wheels he kicks). He steps in to it, the hand or the foot is brought exactly to the metal (two-bone IK on top of the move's own animation), and what
// it does there is carhits.js strike(). The moves themselves are melee.js MOVES.
import * as THREE from 'three';
import { MOVES } from './melee.js';
import { BLOWS, aimAt, strike, cutTyre, wheelHit } from './carhits.js';
import { reachFoot, reachHand } from './humans.js';
import { clamp } from './util.js';

const HIGH = ['jab', 'cross', 'hook', 'hook_r', 'overhand'], LOW = ['kick', 'kick', 'roundhouse'], BLADE = ['slash', 'backslash', 'chop'], KICK = 0.68, FAR = 1.9;
/** How far from his middle the metal should be when the blow lands (m): an arm's length and a bit, a leg's, or the blade's end just in it. */
const REACH = { jab: 0.68, cross: 0.82, hook: 0.64, hook_r: 0.66, overhand: 0.78, uppercut: 0.62, kick: 0.98, roundhouse: 1, slash: 1.08, backslash: 1.08, chop: 1.1, heavy: 1.12 };
/** Which way each cut runs: to his left, up, forward. */
const WAYS = { slash: [0.86, -0.5, 0.1], backslash: [-0.94, 0.16, 0.1], chop: [0.12, -0.85, 0.55], heavy: [0.78, -0.62, 0.15] };
const LEN = { slash: 0.34, backslash: 0.32, chop: 0.24, heavy: 0.46 };
const ELBOW = { 1: new THREE.Vector3(0.75, -0.6, -0.1), '-1': new THREE.Vector3(-0.75, -0.6, -0.1) }, KNEE = new THREE.Vector3(-0.15, 0.6, 1), T = new THREE.Vector3(), F = new THREE.Vector3(), M = new THREE.Matrix4();
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class CarBlows {
  constructor(g) { this.g = g; this.at = null; this.n = 0; }
  /** The spot he would strike now: { car, on, wheel, x, y, z, d, yaw, low }, or null. `yaw`: the way he goes for it. */
  find(reach = FAR) {
    const p = this.g.player, rig = this.g.rig, off = Math.atan2(Math.sin(rig.yaw - p.heading), Math.cos(rig.yaw - p.heading)); if (p.y > 0.3 || p.inCar) return null;
    const y = clamp(1.36 - 0.95 * Math.tan(clamp(rig.pitch + 0.33, -0.3, 0.95)), 0.38, 1.45);
    return (Math.abs(off) < 2.2 ? this.look(rig.yaw, y, reach) : null) || this.look(p.heading, y, reach);
  }
  look(yaw, high, reach) {
    const g = this.g, p = g.player, base = p.mesh.position.y, sn = Math.sin(yaw), cs = Math.cos(yaw), blade = g.combat.blade, h = blade ? Math.max(high, 0.42) : high; let best = null;
    const ray = (o, d, max) => {
      for (const car of g.cars) {
        if (car === p.inCar || car.speed > 3 || car.rolling || car.spec.bike || Math.abs(car.x - p.x) > car.reach + 2 || Math.abs(car.z - p.z) > car.reach + 2) continue;
        const on = aimAt(car, o, d, max, true), wheel = wheelHit(car, o, d, max), t = Math.min(on ? (on.p ? on.t : on.panes[0]?.t ?? 9) : 9, wheel ? wheel.t : 9); if (t > max || (best && t >= best.t)) continue;
        const tyre = wheel && wheel.t <= t ? { i: wheel.i, rim: wheel.rim } : null; best = { car, on: tyre ? null : on, wheel: tyre, t, x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
      }
    };
    ray({ x: p.x, y: base + h, z: p.z }, { x: sn, y: 0, z: cs }, reach);
    for (const low of [h, h - 0.35]) if (!best || best.t > 1.25) { const dy = clamp(low - 1.36, -0.85, -0.2), l = Math.hypot(0.95, dy); ray({ x: p.x, y: base + 1.36, z: p.z }, { x: (sn * 0.95) / l, y: dy / l, z: (cs * 0.95) / l }, reach); }   // (over the bonnet: down on to it)
    if (!best) return null; best.yaw = yaw; best.d = Math.hypot(best.x - p.x, best.z - p.z); best.low = best.y - base < KICK; best.h = best.y - base; return best;
  }
  /** Which blow it will be. */
  move(t) { const blade = this.g.combat.blade, list = blade ? BLADE : t.low ? LOW : HIGH, id = list[this.n++ % list.length]; return blade && id === 'chop' && t.h < 0.7 ? 'slash' : id; }
  start(id, t) { this.at = t && id !== 'stomp' && BLOWS[id] ? t : null; this.k = 0; if (t) this.yaw = t.yaw; return this.at; }
  /** Is `bone` part of the arm or the leg he is hitting a car with? */
  striking(bone) { const m = this.g.combat.melee; if (!this.at || !m.id || m.target) return false; const [what, , side] = BLOWS[m.id] || []; return what === 'boot' ? /^Right(Shin|Foot|ToeBase)$/.test(bone) : what === 'fist' ? bone.startsWith(side > 0 ? 'Left' : 'Right') && /Forearm|Hand/.test(bone) : /^Right(Forearm|Hand)$/.test(bone); }
  /** The distance the blow wants, for ElbowRoom: { reach, y, fan }. */
  room(id) { return this.at ? { reach: REACH[id] ?? 0.9, y: clamp(this.at.h, 0.3, 1.05) } : null; }
  /** While the blow is on its way: a step in, and the spot kept up to date (he moves, the car may too). */
  step(dt, id, u) {
    const t = this.at, p = this.g.player, mv = MOVES[id]; if (!t) return; if (u >= mv.hit) return;
    const [s0, s1] = mv.step || [0, mv.hit], over = t.d - (REACH[id] ?? 0.9); if (over > 0.01 && u >= s0 && u < s1) { const s = Math.min(over, (((mv.lunge || 0) + 0.75) / ((s1 - s0) * mv.len)) * dt); p.x += Math.sin(t.yaw) * s; p.z += Math.cos(t.yaw) * s; }
    const now = this.look(this.yaw, t.h, FAR); if (now) this.at = now;
  }
  /** It lands. True if it met something. */
  land(id) {
    const g = this.g, t = this.at, mv = MOVES[id], [what, power] = BLOWS[id] || []; if (!t || !what || t.d > (REACH[id] ?? 0.9) + 0.3) { this.at = null; return false; }
    const car = t.car, sn = Math.sin(t.yaw), cs = Math.cos(t.yaw), dir = { x: sn, y: 0, z: cs }; let hit = null;
    if (t.wheel) { // a wheel
      if (what === 'blade' && !t.wheel.rim) { const did = cutTyre(g, car, t.wheel.i, t, dir, id); hit = 'tyre'; g.combat.tyreHurt(car, t.wheel.i, t, dir, did); }
      else { hit = 'wheel'; g.crashfx?.play?.('Pothole', t.x, t.z, (what === 'boot' ? 0.16 : 0.08) * power, { lp: 2200, rate: 1.1 }, 0.05); if (what === 'blade') g.crashfx?.spall(t, { x: -sn, y: 0.1, z: -cs }, 'blade', null, 0.7); }
    } else {
      let way = null; if (what === 'blade') { const w = WAYS[id] || WAYS.slash, q = [w[0] + (Math.random() - 0.5) * 0.24, w[1] + (Math.random() - 0.5) * 0.24, w[2]]; T.set(q[0] * cs + q[2] * sn, q[1], -q[0] * sn + q[2] * cs); T.transformDirection(M.copy(car.body.matrixWorld).invert()); way = [T.x, T.y, T.z]; }
      hit = strike(g, t.on, id, way, (LEN[id] || 0.3) * (0.85 + 0.3 * Math.random()));
    }
    if (!hit) { this.at = null; return false; }
    if (what === 'blade') g.combat.melee.stall = id === 'heavy' ? 0.085 : 0.045;                  // (it bites)
    g.rig.shake = Math.max(g.rig.shake, 0.05 + power * 0.09);
    if (car.police || car.army) { if (car.driver || car.crewed) g.wanted.crime('hitPoliceCar', { told: true }); } if (car.driver && car.driver !== 'player') g.aiw.emit('crash', car.x, car.z, car, 0.3); else if (what !== 'fist') g.aiw.emit('crash', t.x, t.z, car, 0.15);
    return true;
  }
  /** After he is posed: his fist or his boot on the metal as the blow lands, and off it again. */
  pose(human, id, u) {
    const t = this.at; if (!t || !id) return; const mv = MOVES[id], [what, , side] = BLOWS[id] || []; if (!what) return;
    const w = ss(mv.hit - 0.2, mv.hit, u) * (1 - ss(mv.hit + 0.08, mv.hit + 0.34, u)); if (w < 0.01) return; const p = this.g.player, base = p.mesh.position.y, sn = Math.sin(p.heading), cs = Math.cos(p.heading);
    if (what === 'blade') { // the arm comes down (or up) to the height of the spot, the blade as it swings
      const dy = clamp(t.h - Math.min(1.12, mv.room.y), -0.42, 0.15) * w; if (Math.abs(dy) < 0.01) return; const hand = human.bones.RightHand; human.group.updateMatrixWorld(true); F.setFromMatrixPosition(hand.matrixWorld); F.y += dy; reachHand(human, -1, F, ELBOW[-1], 1); return;
    }
    const from = what === 'fist' ? 1.36 : 0.92, dx = t.x - p.x - cs * side * 0.17, dz = t.z - p.z + sn * side * 0.17, dy = t.y - base - from, l = Math.hypot(dx, dy, dz) || 1, back = what === 'fist' ? 0.105 : 0.115;   // (the wrist, and the ankle, that far behind the knuckles and the sole)
    F.set(t.x - (dx / l) * back, t.y - (dy / l) * back, t.z - (dz / l) * back); if (what === 'fist') reachHand(human, side, F, ELBOW[side], w); else reachFoot(human, side, F, KNEE, w);
  }
}
