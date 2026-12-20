// Weapon recoil on the view: each shot throws the aim up (and a little to the side), the aim follows on a spring, and once the shooting stops it
// comes back to where it was, easing in and out. combat.js fires it (fire), main.js steps it each frame between the mouse and the camera (step).
//
// Two layers, both in radians of view (up > 0, right > 0):
//   target  where the shots have pushed the aim: `kick` (stays while he keeps firing, then recovers) plus `punch` (a short jolt every round that
//           fades in a tenth of a second whatever he does, so even a sustained burst has a beat to it).
//   view    follows the target on a critically damped spring (it starts without a jump and never overshoots), so the climb is a smooth rise, not a
//           step per round, and the return starts gently and settles without a wobble.
// Successive rounds of a burst build `heat`, which shapes the next one: the vertical kick grows over the first rounds and then gives way to a
// sideways wander (a man fighting the gun), and the climb is held under a soft ceiling, so a long burst is hard work but stays controllable.
// The sideways throw is a random walk with the gun's own lean, so no two bursts are the same but each gun has a recognisable character.
// Pulling the mouse against the climb is counted: what the player takes back himself is not taken back again by the recovery (no dive below
// the point he started from). The springs run in small fixed steps, so the feel is the same at any frame rate.
import { clamp } from './util.js';

/** A recoil profile's defaults (radians, seconds, rad/s). Each weapon in combat.js gives the ones it changes. */
export const RECOIL_DEFAULTS = {
  up: 0.012,      // vertical kick of the first round
  side: 0.004,    // the size of the sideways throw
  lean: 0,        // which way the sideways throw tends to go (-1 left .. 1 right)
  climb: 0,       // how much more the vertical kick grows over a burst (0.5: by half)
  peak: 4,        // round of a burst at which the vertical kick is strongest
  sustain: 1,     // what is left of the vertical kick deep into a long burst (a fraction of its peak)
  wander: 0.6,    // how much the sideways throw grows over a burst
  max: 0.1,       // soft ceiling on the climb the target can reach
  punch: 0.005,   // the short jolt each round adds on top (it fades by itself)
  attack: 42,     // stiffness of the view following the target (rad/s): higher is a sharper kick
  recover: 6,     // how fast the aim comes back once he stops (1/s)
  delay: 0.07,    // how long after the last round the recovery starts (s); never less than 1.35 rounds of an automatic
};
const PUNCH_FADE = 22;   // 1/s
const STEP = 1 / 240;    // spring step (s)

const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Recoil {
  constructor() { this.reset(); }
  reset() {
    this.p = RECOIL_DEFAULTS;
    this.kick = { u: 0, s: 0 }; this.punch = { u: 0, s: 0 };   // the target's two layers
    this.view = { u: 0, s: 0, vu: 0, vs: 0 };                  // where the view is, and how fast it moves
    this.applied = { u: 0, s: 0 };                             // how much of `view` is in the camera now (less, where the pitch limit cut it)
    this.left = null;                                          // the camera's pitch and yaw as the last step left them (to tell the player's own moves)
    this.heat = 0; this.since = 99; this.rate = 0.3; this.walk = 0;
  }
  /** The view's recoil, 0..1-ish (how far up the aim is thrown now): for the crosshair and the arms. */
  get amount() { return clamp(this.view.u / (this.p.max || 0.1), 0, 1.5); }

  /**
   * A round goes off. `p`: the weapon's profile (RECOIL_DEFAULTS and its own), `rate`: seconds between its rounds, `auto`: an automatic, and
   * `scale`: how steady he is (braced, crouched, from a car ...).
   */
  fire(p, rate, auto, scale = 1) {
    if (p !== this.p) { this.p = p; if (this.since > 0.5) this.heat = 0; }
    this.rate = rate; this.auto = auto;
    const h = this.heat, r = () => Math.random() * 2 - 1;
    // vertical: grows to its peak over the first rounds, then eases off to `sustain` of it; held under the soft ceiling
    const grow = 1 + p.climb * ss(0, p.peak, h), fade = 1 - (1 - p.sustain) * ss(p.peak, p.peak + 8, h);
    const room = Math.max(0.06, 1 - (this.kick.u / p.max) ** 2);
    const up = p.up * grow * fade * (0.86 + Math.random() * 0.28) * room * scale;
    // sideways: a random walk that leans the gun's way, wider as the burst goes on, and pulled in as it nears its own ceiling
    this.walk = clamp(this.walk * 0.55 + (p.lean * 0.45 + r() * 0.75) * 0.6, -1, 1);
    const sMax = p.max * 0.55, toward = Math.sign(this.walk) === Math.sign(this.kick.s) ? Math.max(0.08, 1 - (this.kick.s / sMax) ** 2) : 1;
    const side = p.side * (0.55 + p.wander * ss(1, 9, h)) * this.walk * toward * scale;
    this.kick.u += up; this.kick.s += side;
    this.punch.u += p.punch * (0.8 + Math.random() * 0.4) * scale; this.punch.s += p.punch * 0.35 * r() * scale;
    this.heat = h + 1; this.since = 0;
  }

  /**
   * One frame, after the mouse has turned the camera and before the camera is placed: move `rig` (its pitch: down > 0, its yaw: left > 0)
   * by however much the recoil has moved since the last frame.
   */
  step(dt, rig) {
    const p = this.p, k = this.kick, pu = this.punch, v = this.view, ap = this.applied;
    // what the player did with the mouse since the last step: a pull against the recoil takes it out of the recoil
    if (this.left) {
      const dDown = rig.pitch - this.left.pitch, dLeft = wrap(rig.yaw - this.left.yaw);
      if (dDown > 0 && ap.u > 0) this.absorb('u', Math.min(dDown, ap.u));
      if (dLeft > 0 && ap.s > 0) this.absorb('s', Math.min(dLeft, ap.s));
      else if (dLeft < 0 && ap.s < 0) this.absorb('s', Math.max(dLeft, ap.s));
    }
    this.since += dt;
    // burst heat cools once the rounds stop coming at the gun's own rate
    if (this.since > this.rate * 1.5) this.heat = Math.max(0, this.heat - dt * 6);
    // the kick recovers after a moment, as an exponential (the spring after it rounds off its start); the punch always fades
    const delay = Math.max(p.delay, this.auto ? this.rate * 1.35 : 0);
    if (this.since > delay) { const e = Math.exp(-p.recover * Math.min(dt, this.since - delay)); k.u *= e; k.s *= e; }
    const ep = Math.exp(-PUNCH_FADE * dt); pu.u *= ep; pu.s *= ep;
    if (Math.abs(k.u) < 1e-5 && Math.abs(k.s) < 1e-5) k.u = k.s = 0;
    if (Math.abs(pu.u) < 1e-5 && Math.abs(pu.s) < 1e-5) pu.u = pu.s = 0;
    // the view follows the target on a critically damped spring, in small steps
    const tu = k.u + pu.u, ts = k.s + pu.s, w = p.attack, n = Math.min(60, Math.max(1, Math.ceil(dt / STEP))), hs = dt / n;
    for (let i = 0; i < n; i++) {
      v.vu += (w * w * (tu - v.u) - 2 * w * v.vu) * hs; v.u += v.vu * hs;
      v.vs += (w * w * (ts - v.s) - 2 * w * v.vs) * hs; v.s += v.vs * hs;
    }
    if (tu === 0 && ts === 0 && Math.abs(v.u) < 2e-5 && Math.abs(v.s) < 2e-5 && Math.abs(v.vu) < 1e-3 && Math.abs(v.vs) < 1e-3) v.u = v.s = v.vu = v.vs = 0;
    if (v.u < 0 && tu >= 0) { v.u = 0; v.vu = Math.max(0, v.vu); } // (it comes back to the line it left, not past it)
    // move the camera by the change (the pitch has limits: what they cut is not in the camera, and does not come back out of it)
    const before = rig.pitch;
    rig.pitch = clamp(rig.pitch - (v.u - ap.u), -1.05, 1);
    ap.u += before - rig.pitch;
    rig.yaw = wrap(rig.yaw - (v.s - ap.s)); ap.s = v.s;
    (this.left ??= { pitch: 0, yaw: 0 }).pitch = rig.pitch; this.left.yaw = rig.yaw;
  }

  /** Take `d` (radians, of the sign of the recoil) out of the recoil on axis `a` ('u' or 's'): the player has pulled it back himself. */
  absorb(a, d) {
    const v = this.view;
    this.applied[a] -= d; v[a] -= d;
    let left = d;                                   // out of the punch first, then the kick: the target must not ask for it again
    for (const L of [this.punch, this.kick]) { const take = Math.sign(left) === Math.sign(L[a]) ? (Math.abs(L[a]) < Math.abs(left) ? L[a] : left) : 0; L[a] -= take; left -= take; }
  }
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
