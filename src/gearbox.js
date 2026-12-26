// The gearboxes: what each kind of car really had in 1970, and how it is changed. car.js has the engine and the road; here is everything
// between them. Pure data and arithmetic (no three.js), so tests/gearbox.test.mjs can drive it without the game.
//
// Three families, by `kind`:
//   'manual'  a clutch pedal and a lever (or a foot pedal on the bikes). A change is: off the gas and clutch down, the lever through neutral, clutch
//             up. Nothing drives the wheels until the clutch bites again, and what the engine turns too fast or too slow by then is a shove or a nod.
//   'auto'    a hydraulic automatic: a torque converter (it slips, and multiplies the pull from standstill), and changes that never let go of the
//             wheels: the pull sags and the revs slide down. When it changes up depends on how far down the pedal is; the floor kicks it down.
//   'semi'    the bus's Pneumocyclic: no clutch pedal, the driver picks the gear and air bands do the rest; a fluid coupling, no multiplication.
//
// The real cars had two to four long gears, and with their engines a driver waited seconds for each change: the user found it too much driving to
// reach a gear. So the cars and motorcycles have five close ones and the muscle car six, a short first, and early changes; how fast the car goes is
// still what it was (MODELS in car.js, `power`). What is left of the real boxes is their kind (a clutch or a converter), which of them is quick or
// slow to change, and the trucks', the bus's and the tank's own gears. Those (Warner T-98, SM420, Leyland Pneumocyclic) are the makers'; the shift
// times, the revs a driver changes at and the AMX-30's ratios are judged, and are the numbers to tune.

import { clamp } from './util.js';

// up: seconds for a change up, [unhurried, foot down]; down: the same for a change down
// calm, hard: the revs a driver (or the governor) changes up at, on a light throttle and with the foot down
// fall: how fast the engine loses its revs with the clutch down (rpm a second); spin: its flywheel and all that turns with it (kg m²)
// launch: the revs the clutch is slipped at to pull away; crash: first has no synchromesh, so the game's driver leaves it alone on the move
// start: the gear to pull away in on the flat; eff: what the box and the converter lose; stall, tr: the converter's stall revs and multiplication
// sag: how much of the pull goes missing in the middle of an automatic change; axle: its final drive against the same car's with the manual box
export const BOXES = {
  // Chevrolet's three-speed, the lever on the steering column ("three on the tree"): a longer throw through the gate
  column3: { name: 'THREE ON THE TREE', short: '3-SPEED', kind: 'manual', ratios: [3.9, 2.5, 1.72, 1.27, 1.0], reverse: 2.94, up: [0.5, 0.34], down: [0.55, 0.4],
    calm: 2000, hard: 3500, fall: 1800, spin: 0.3, launch: 1500, crash: true },
  // the big sixes and pickups shift lower
  column3six: { name: 'THREE ON THE TREE', short: '3-SPEED', kind: 'manual', ratios: [3.9, 2.5, 1.72, 1.27, 1.0], reverse: 2.94, up: [0.55, 0.36], down: [0.6, 0.42],
    calm: 1800, hard: 3100, fall: 1700, spin: 0.32, launch: 1400, crash: true },
  // Chevrolet's automatic: a soft converter and soft changes
  powerglide: { name: 'POWERGLIDE', short: 'POWERGLIDE', kind: 'auto', ratios: [3.9, 2.5, 1.72, 1.27, 1.0], reverse: 1.82, axle: 0.946, up: [0.5, 0.42], down: [0.45, 0.36],
    calm: 1500, hard: 3500, fall: 1800, spin: 0.3, eff: 0.84, stall: 1650, tr: 2.1, sag: 0.3 },
  powerglide53: { name: 'POWERGLIDE', short: 'POWERGLIDE', kind: 'auto', ratios: [3.9, 2.5, 1.72, 1.27, 1.0], reverse: 1.82, axle: 0.9, up: [0.55, 0.46], down: [0.5, 0.4],
    calm: 1500, hard: 3100, fall: 1700, spin: 0.32, eff: 0.82, stall: 1600, tr: 2.2, sag: 0.35 },
  // the Muncie, on the floor: short throws
  muncie: { name: 'MUNCIE FOUR-SPEED', short: '4 ON THE FLOOR', kind: 'manual', ratios: [3.7, 2.5, 1.8, 1.38, 1.12, 0.9], reverse: 2.59, up: [0.4, 0.24], down: [0.45, 0.3],
    calm: 2300, hard: 4300, fall: 1900, spin: 0.28, launch: 1900 },
  // the big-block automatic: quick and firm
  turbo400: { name: 'TURBO HYDRA-MATIC', short: 'TURBO 400', kind: 'auto', ratios: [3.7, 2.5, 1.8, 1.38, 1.12, 0.9], reverse: 2.07, up: [0.45, 0.34], down: [0.42, 0.33],
    calm: 1700, hard: 4200, fall: 1900, spin: 0.28, eff: 0.88, stall: 2050, tr: 2.05, sag: 0.18, firm: 1.1 },
  // the Volga: on the column, unhurried
  gaz21: { name: 'VOLGA COLUMN THREE-SPEED', short: '3-SPEED', kind: 'manual', ratios: [3.9, 2.5, 1.72, 1.27, 1.0], reverse: 3.74, up: [0.55, 0.38], down: [0.6, 0.44],
    calm: 2100, hard: 3400, fall: 2000, spin: 0.22, launch: 2000, crash: true },
  // the Moskvitch: on the column, busier
  m408: { name: 'MOSKVITCH COLUMN FOUR-SPEED', short: '4-SPEED', kind: 'manual', ratios: [3.9, 2.5, 1.72, 1.27, 1.0], reverse: 4.71, up: [0.5, 0.36], down: [0.55, 0.4],
    calm: 2600, hard: 3900, fall: 2300, spin: 0.12, launch: 1800, crash: true },
  // the little Fiat: all synchronised, a light lever, revved hard
  fiat850: { name: 'FOUR-SPEED', short: '4 ON THE FLOOR', kind: 'manual', ratios: [3.9, 2.5, 1.72, 1.27, 1.0], reverse: 3.615, up: [0.42, 0.28], down: [0.46, 0.33],
    calm: 3100, hard: 4300, fall: 2800, spin: 0.08, launch: 2000 },
  // truck boxes: a crawler first nobody uses on the road, heavy gears, slow synchromesh
  sm420: { name: 'TRUCK FOUR-SPEED', short: '4-SPEED', kind: 'manual', ratios: [7.05, 3.58, 1.71, 1.0], reverse: 6.78, up: [1.3, 0.85], down: [1.5, 1.0],
    calm: 2000, hard: 3700, fall: 1700, spin: 0.34, launch: 1400, crash: true, start: 2 },
  t98: { name: 'WARNER T-98 TRUCK BOX', short: '4-SPEED', kind: 'manual', ratios: [6.4, 3.09, 1.69, 1.0], reverse: 7.82, up: [1.4, 0.9], down: [1.6, 1.05],
    calm: 2300, hard: 3800, fall: 1700, spin: 0.36, launch: 1500, crash: true, start: 2 },
  // the Leyland bus
  pneumocyclic: { name: 'PNEUMOCYCLIC', short: 'PNEUMOCYCLIC', kind: 'semi', ratios: [4.28, 2.43, 1.59, 1.0], reverse: 5.97, up: [0.95, 0.75], down: [0.8, 0.65],
    calm: 1400, hard: 1950, fall: 650, spin: 2.2, eff: 0.92, stall: 900, tr: 1, sag: 0.8, firm: 1.5 },
  // the AMX-30: five forward gears changed by hand, the clutch works itself; every change is a hole in the drive and then a lurch
  amx30: { name: 'FIVE-SPEED, SELF-ACTING CLUTCH', short: '5-SPEED', kind: 'manual', ratios: [7.8, 4.2, 2.45, 1.55, 1.0], reverse: 7.8, up: [1.3, 0.95], down: [1.4, 1.05],
    calm: 1600, hard: 2050, fall: 900, spin: 5, launch: 1500, start: 2 },
  // the motorcycles: one gear at each stroke of the foot, dog clutches, no synchromesh and no need of it
  harley: { name: 'FOOT SHIFT', short: '4-SPEED', kind: 'manual', foot: true, ratios: [3.5, 2.3, 1.63, 1.23, 1.0], reverse: 3.0, up: [0.42, 0.3], down: [0.44, 0.32],
    calm: 2700, hard: 4000, fall: 1700, spin: 0.09, launch: 1600 },
  triumph: { name: 'FOOT SHIFT', short: '4-SPEED', kind: 'manual', foot: true, ratios: [3.5, 2.3, 1.63, 1.23, 1.0], reverse: 2.44, up: [0.34, 0.2], down: [0.36, 0.24],
    calm: 3800, hard: 5200, fall: 3000, spin: 0.04, launch: 2300 },
};

// Which box a car left the works with: the one there was, or a choice with its share.
export const FITTED = {
  taxi: [['column3', 65], ['powerglide', 35]], sedan: [['powerglide', 55], ['column3', 45]], coupe: [['column3', 55], ['powerglide', 45]], cabrio: [['powerglide', 65], ['column3', 35]],
  chevy: [['column3six', 60], ['powerglide53', 40]], muscle: [['muncie', 60], ['turbo400', 40]], police: [['column3', 1]], volga: [['gaz21', 1]], soviet: [['m408', 1]], compact: [['fiat850', 1]],
  pickup: [['column3six', 60], ['sm420', 40]], jeep: [['t98', 1]], truck: [['t98', 1]], armytruck: [['t98', 1]], bus: [['pneumocyclic', 1]], tank: [['amx30', 1]], chopper: [['harley', 1]], roadster: [['triumph', 1]],
};
/** The box of one car of this model (`roll`: 0..1, the luck of the draw). A model nobody has listed gets the three-speed. */
export function fit(model, roll = Math.random()) {
  const list = FITTED[model] || FITTED.sedan.slice(1), sum = list.reduce((n, [, w]) => n + w, 0);
  let t = roll * sum; for (const [id, w] of list) if ((t -= w) < 0) return BOXES[id];
  return BOXES[list[0][0]];
}

const WALK = 2.2;          // m/s (8 km/h): slower than this an unsynchronised first gear still goes in
const COUPLED = 0.88;      // the converter's speed ratio from which it no longer multiplies
const LEVER = 0.62;        // the share of a manual change that is clutch down and lever moving; the rest is the clutch coming up
const mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);

/**
 * One car's gearbox at work. `spec` is the car's (torque, redline, idle, wheelR, mass, top). It holds the gear and the change being made; the car
 * asks it each step for the pull at the wheels.
 */
export class Gearbox {
  constructor(box, spec) {
    this.box = box; this.s = spec;
    // geared so that the engine is at its redline in top at the car's top speed, as the car is specified; an automatic had a longer axle
    this.final = (((spec.redline * Math.PI) / 30) * spec.wheelR / (spec.top * box.ratios.at(-1))) * (box.axle ?? 1);
    this.reset();
  }
  reset() { this.gear = 1; this.from = 1; this.t = 0; this.len = 0; this.rpm = this.s.idle; this.pull = 1; this.shove = 0; this.hold = 0; this.limiter = false; }
  get gears() { return this.box.ratios.length; }
  get manual() { return this.box.kind !== 'auto'; }
  ratio(g) { return g > 0 ? this.box.ratios[g - 1] : g < 0 ? this.box.reverse : 0; }
  rpmIn(g, v) { return (Math.abs(v) / this.s.wheelR) * this.ratio(g) * this.final * (30 / Math.PI); }

  /** Begin a change into `to`; `foot`: how far down the throttle is (a hurried change is a quicker one). */
  begin(to, foot = 0, len = null) {
    if (to === this.gear) return;
    const b = this.box, k = clamp(foot, 0, 1);
    this.from = this.gear; this.gear = to;
    this.len = this.t = len ?? (Math.abs(to) > Math.abs(this.from) ? mix(b.up[0], b.up[1], k) : mix(b.down[0], b.down[1], k));
  }

  // ------------------------------------------------------------------ the driver's hand (E / Q)
  /** A gear up. Null, or why not: 'top', 'grind' (still rolling backwards). */
  up(v, foot = 0) {
    if (this.gear >= this.gears) return 'top';
    if (this.gear === -1 && v < -1.5) return 'grind';
    this.begin(this.gear + 1, foot); return null;
  }
  /** A gear down. Null, or why not: 'bottom', 'grind' (reverse, still rolling), 'over' (it would over-rev). */
  down(v, foot = 0) {
    const to = this.gear - 1;
    if (this.gear <= -1) return 'bottom';
    if (this.gear === 0 && v > 1.5) return 'grind';
    if (to >= 1 && this.rpmIn(to, v) > this.s.redline * 1.1) return 'over';
    this.begin(to, foot);
    return null;
  }

  // ------------------------------------------------------------------ the driver who shifts for himself, and the governor of an automatic
  /** The revs it changes up at, by the throttle. */
  upAt(foot) { const b = this.box; return Math.min(mix(b.calm, b.hard, clamp(foot, 0, 1) ** 1.5), this.s.redline * 0.95); }
  /** The gear to pull away in: a truck's crawler first is for hills and loads. */
  first(slope) { return slope > 0.07 ? 1 : this.box.start ?? 1; }

  /** Picks the gear. `foot`, `brake`: the pedals (0..1); `slope`: rise over run ahead; `stay`: never into reverse. */
  auto(v, foot, brake, slope, stay, dt) {
    if (this.t > 0) return;
    const b = this.box, still = Math.abs(v) < 0.6;
    if (this.gear === 0) this.begin(1, 1, 0.2);
    if (this.gear === -1) { if (foot > 0 && still) this.begin(this.first(slope), 1, 0.3); return; }
    if (brake > 0 && foot === 0 && still && !stay) { this.begin(-1, 1, 0.3); return; }
    if (still) { const g = this.first(slope); if (this.gear !== g) this.begin(g, 0.5, 0.25); return; }
    const rpm = this.rpmIn(this.gear, v), at = this.upAt(foot);
    if (this.gear < this.gears && rpm > at) {
      // (off the gas a driver leaves the lever where it is; the governor of an automatic lets it go up)
      if (foot < 0.02 && b.kind !== 'auto' && rpm < b.hard) return;
      this.hold = 0; this.begin(this.gear + 1, foot); return;
    }
    const low = v < WALK || !b.crash ? 1 : 2;
    if (this.gear <= Math.max(low, slope > 0.07 ? 1 : b.start ?? 1)) return;
    // slowed so far that the gear below is wanted: the point lies well under the one it came up at, so that it never hunts. A driver
    // who is braking leaves it in gear until he needs to pull again, and then takes the right one straight away.
    const lug = (g) => b.calm * 0.72 * (b.ratios[g - 1] / b.ratios[g - 2]), floor = Math.max(low, b.kind === 'auto' ? 1 : this.first(slope));
    let g = this.gear;
    if (b.kind === 'auto' || foot > 0.05) while (g > floor && this.rpmIn(g, v) < lug(g)) g--;
    // the foot down: a gear lower if that leaves it room to rev (kickdown; a driver thinks about it a little longer)
    const room = b.kind === 'auto' ? 0.85 : b.ratios[g - 2] / b.ratios[g - 1] < 1.5 ? 0.8 : 0.6;   // (gears far apart, as in the trucks, would go back and forth)
    if (g === this.gear && foot > 0.9 && g > floor && this.rpmIn(g - 1, v) < b.hard * room) { if ((this.hold += dt) > 0.35) g--; } else this.hold = 0;
    if (g !== this.gear) { this.hold = 0; this.begin(g, foot); }
  }

  // ------------------------------------------------------------------ the engine to the wheels
  /**
   * One step. `v`: the road speed (m/s, forwards positive); `gas`: the throttle, 0..1, already the right way round for reverse; `torque(x)`: the engine's curve.
   * Returns the acceleration at the wheels (m/s²), before the tyres' limit; the revs are in `rpm`.
   */
  step(dt, v, gas, torque, brakeK) {
    const b = this.box, s = this.s, auto = b.kind !== 'manual', was = this.t;
    if (this.t > 0) this.t = Math.max(0, this.t - dt);
    const u = this.len > 0 ? 1 - this.t / this.len : 1, busy = was > 0;       // 0..1 through the change
    this.pull = 1; this.shove = 0;
    let R = this.ratio(this.gear);
    if (R === 0) { this.pull = 0; this.limiter = false; this.rev(s.idle + gas * (s.redline - s.idle), 5, dt); return 0; }

    if (auto && busy && this.from > 0 && this.gear > 0) R = mix(this.ratio(this.from), R, ease(clamp((u - 0.25) / 0.6, 0, 1)));   // the bands take over: from one ratio to the other, without letting go
    const G = R * this.final, wheel = (Math.abs(v) / s.wheelR) * G * (30 / Math.PI), dir = this.gear > 0 ? 1 : -1;
    const feel = (rev) => gas * s.torque * (s.power ?? 1) * torque(Math.min(rev, s.redline) / s.redline);
    let T, locked = true;

    if (auto) {
      // the fluid: at rest the engine runs up to the stall speed, and the slower the wheels against it the more it multiplies
      const S = s.idle + Math.sqrt(gas) * (b.stall - s.idle), slip = wheel * (1 + 0.03 * gas), want = gas > 0.02 ? Math.cbrt(S ** 3 + slip ** 3) : Math.max(s.idle, wheel * 0.97);
      this.rev(want, busy ? 14 : 9, dt);
      const ratio = clamp(wheel / Math.max(this.rpm, 1), 0, 1);
      T = feel(this.rpm) * (1 + (b.tr - 1) * clamp(1 - ratio / COUPLED, 0, 1)) * b.eff;
      if (busy && this.from > 0 && this.gear > 0) { this.pull = 1 - b.sag * Math.sin(Math.PI * clamp(u / 0.9, 0, 1)); T *= this.pull; if (b.firm && u > 0.85) this.shove = b.firm * gas * 0.5; }
      else if (busy) { this.pull = 0; T = 0; }
      locked = ratio > COUPLED;
    } else if (busy && u < LEVER) {
      // clutch down. Going up the box the revs die away until they suit the next gear; coming down, a foot on the gas brings them up to it
      const down = this.gear > 0 && this.gear < this.from, want = Math.max(wheel, s.idle);
      if (down && gas > 0.3) this.rpm = Math.min(want, this.rpm + b.fall * 2.2 * dt);
      else this.rpm = Math.max(this.rpm > want ? want : s.idle, this.rpm - b.fall * dt);
      this.pull = 0; this.limiter = false; return 0;
    } else {
      // the clutch slips to pull away, and if the car is nearly stopped in a gear too high for it; else engine and wheels are one
      const g0 = Math.abs(this.gear) <= (b.start ?? 1), S = g0 ? s.idle + Math.min(1, gas * 1.4) * (b.launch - s.idle) : s.idle;
      locked = wheel >= S;
      if (busy) {
        const k = clamp((u - LEVER) / (1 - LEVER), 0, 1), to = Math.max(wheel, S), old = this.rpm;
        this.rpm += (to - this.rpm) * (1 - Math.exp(-(6 + 40 * k) * dt)); this.pull = k;
        if (locked) this.shove = this.jolt(old - this.rpm, G, dt);              // what the flywheel had too much of goes into the car, or the other way
      } else if (locked) { const gap = this.rpm - wheel; if (was <= 0 && Math.abs(gap) > 1) this.rpm = wheel + gap * Math.exp(-30 * dt); else this.rpm = wheel; }
      else this.rev(S, 10, dt);
      T = feel(this.rpm) * this.pull;
      if (!g0) T *= clamp(wheel / (s.idle * 1.6), 0.35, 1);                     // it labours, and pulls like it
    }
    this.limiter = this.rpm >= s.redline;
    if (this.limiter) T = 0;
    const heavy = s.mass * (1 + (locked && !busy ? (b.spin * G * G) / (s.mass * s.wheelR * s.wheelR) : 0));   // (in a low gear much of the effort goes into spinning the engine up)
    let a = (dir * T * G) / s.wheelR / heavy;
    if (gas === 0 && !busy && locked && Math.abs(v) > 0.05) a -= Math.sign(v) * Math.min(1, this.rpm / s.redline) * brakeK * (auto ? 0.7 : 1) * s.torque * G / s.wheelR / heavy;
    return a + dir * this.shove;
  }
  rev(to, rate, dt) { this.rpm += (to - this.rpm) * (1 - Math.exp(-rate * dt)); }
  /** The shove (m/s²) of an engine giving up `d` rpm to the wheels in one step: no more than a clutch or the tyres will pass. */
  jolt(d, G, dt) { return dt > 0 ? clamp((this.box.spin * d * (Math.PI / 30) * G) / (this.s.wheelR * this.s.mass) / dt, -3, 3) : 0; }
}
