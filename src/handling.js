// Vehicle handling data, in the parameter names and meanings of GTA V's handling.meta. Every machine in the game is tuned here and only
// here: the solver (vehphys.js) reads nothing else about how a car drives. Pure data and arithmetic, no three.js, no DOM, so the headless
// checks (tests/vehicle-sim.js) can load it in Node or a bare browser page.
//
// Units, where handling.meta leaves them loose:
//   fMass                     kg
//   fInitialDragCoeff         handling.meta scale (≈ 4 sports … 15 bus); aero deceleration = fInitialDragCoeff · AIR_K · v²  (m/s²)
//   fDownforceModifier        extra tyre load at top speed, as a fraction of the static load (× (v / vmax)²)
//   vecCentreOfMassOffset     metres; y forward of the wheelbase centre, z up from the default CoG height (CG_HEIGHT)
//   vecInertiaMultiplier      x pitch, y roll, z yaw: multipliers on the box inertia of the body (x and y slow the body's pitch and roll springs)
//   fInitialDriveForce        g; × DRIVE_K is the drive acceleration in first gear, higher gears scale by their ratio
//   fInitialDriveMaxFlatVel   km/h, as in handling.meta: the top speed on the flat (reached through drag and the rev-limiter taper)
//   fDriveInertia             how fast the engine revs, 0.1 (heavy flywheel) … 2.0 (bike)
//   fClutchChangeRateScale*   1.0 = CLUTCH_TIME seconds of torque cut per shift, 2.0 = half that
//   fBrakeForce               g of foot-brake deceleration (before the tyres' limit)
//   fBrakeBiasFront           share of the foot brake on the front axle, 0..1
//   fHandBrakeForce           g the locked rear axle pulls against the motion
//   fSteeringLock             degrees of front-wheel lock at walking pace
//   fTractionCurveMax / Min   peak / sliding grip; × TRACTION_K is the friction coefficient μ
//   fTractionCurveLateral     degrees of slip angle at peak grip (the curve rises to it, then falls towards Min)
//   fTractionSpringDeltaMax   metres the contact patch may be dragged sideways in one tick before it breaks away
//   fLowSpeedTractionLossMult launch wheelspin: low-speed longitudinal grip × 1 / (1 + this), tapering back to 1 by LAUNCH_SPEED
//   fPowerSlide               (not in handling.meta) how much of the driven axle's cornering grip full throttle may take, 0..1: 0 never steps
//                             out under power, 0.3 swings its tail when provoked
//   fTractionBiasFront        0.5 = even; front grip × 2·bias, rear × 2·(1 − bias)
//   fTractionLossMult         how much an off-asphalt surface's grip loss bites: μ × (1 − (1 − surface.grip) · this)
//   fSuspension*, fAntiRoll*  the visual suspension and the body's pitch and roll, and how the load moves across the axles
//   fSuspensionBiasFront      share of the suspension stiffness at the front: the stiffer end compresses less for the same pitch
//   fRollCentreHeight*        metres; the body rolls about these, so the lever is the CoG height above their mean (higher: less roll)

export const FIXED_DT = 1 / 60;   // the physics tick
export const MAX_FRAME_DT = 0.05; // a slow frame never asks for more than this much simulated time
export const G = 9.81;

/** Scale factors from handling.meta's numbers to SI (see the header). */
export const K = {
  AIR_K: 1.2e-4,       // aero drag per unit of fInitialDragCoeff (1/m)
  DRIVE_K: 2.2,        // first-gear multiplier on fInitialDriveForce
  TRACTION_K: 0.45,    // fTractionCurveMax 2.0 → μ 0.9 (≈ 0.9 g of cornering)
  CG_HEIGHT: 0.55,     // default height of the centre of gravity (m)
  CLUTCH_TIME: 0.24,   // torque cut of one shift at scale 1.0 (s)
  LAUNCH_SPEED: 9,     // m/s by which the launch wheelspin factor is back to 1
  ROLLING: 0.15,       // rolling resistance on asphalt (m/s²)
  STOP_SPEED: 0.6,     // |vLong| below this counts as stopped (reverse may engage)
  REVERSE_HOLD: 0.18,  // s the brake must be held at a standstill before reverse engages
  REST_SPEED: 0.08, REST_HOLD: 0.5,    // below REST_SPEED with no throttle: rest damping, and a static hold good for slopes up to REST_HOLD (1 in 2)
  IDLE: 0.18,          // idle as a fraction of the redline
  STEER_IN: 7,         // keyboard steering ramp-in (1/s)
  STEER_OUT: 11,       // ramp back to centre / across (1/s)
  STEER_CALM: 30,      // m/s: … and by this speed the wheel is turned half as fast (no darting on the highway)
  STEER_FADE: 11,      // m/s: the lock is halved by this speed … (lock / (1 + v / STEER_FADE))
  SLIP_CAP: 0.8,       // … and on the move the front wheels go at most this share of the peak slip angle past the front axle's path
  COUNTER_ASSIST: 0.7, // how far the counter-steer assist turns the wheels towards a slide: the player steering into it …
  CASTOR: 0.9,         // … letting go of the wheel …
  HELD_ASSIST: 0.45,   // … or still holding it into the turn
  SWAY_DAMP: 4,        // how hard the body's swing is held to the bend of its path at speed (1/s)
  REVERSE_G: 0.5,      // backing up, the share of the tyres' grip full lock may ask for
  AI_ASSIST: 0.8,      // the same for AI drivers, who also get it without steering into the slide
};

/** Surface profiles. `grip` multiplies μ (through fTractionLossMult), rollingDrag the rolling resistance; jitter shakes the body (visual). */
export const SURFACES = {
  asphalt: { type: 'asphalt', grip: 1.0, rollingDrag: 1.0, jitter: 0 },
  cobblestone: { type: 'cobblestone', grip: 0.92, rollingDrag: 1.15, jitter: 1 },
  wet: { type: 'wet', grip: 0.74, rollingDrag: 1.05, jitter: 0 },
  dirt: { type: 'dirt', grip: 0.68, rollingDrag: 1.45, jitter: 0.5 },
};

// ---------------------------------------------------------------- presets
// The four archetypes the game is built round, then the rest of the garage as variations of them.
const BASE = {
  fMass: 1600, fInitialDragCoeff: 10, fDownforceModifier: 0,
  vecCentreOfMassOffset: { x: 0, y: 0, z: 0 }, vecInertiaMultiplier: { x: 1, y: 1, z: 1.3 },
  fDriveBiasFront: 0, nInitialDriveGears: 5, fInitialDriveForce: 0.28, fDriveInertia: 1.0,
  fClutchChangeRateScaleUpShift: 1.6, fClutchChangeRateScaleDownShift: 1.6, fInitialDriveMaxFlatVel: 150,
  fBrakeForce: 0.85, fBrakeBiasFront: 0.62, fHandBrakeForce: 0.7, fSteeringLock: 36,
  fTractionCurveMax: 2.15, fTractionCurveMin: 1.85, fTractionCurveLateral: 8.5, fTractionSpringDeltaMax: 0.17, fPowerSlide: 0.05,
  fLowSpeedTractionLossMult: 0.6, fTractionBiasFront: 0.48, fTractionLossMult: 1.0,
  fSuspensionForce: 2.0, fSuspensionCompDamp: 1.2, fSuspensionReboundDamp: 1.6, fSuspensionUpperLimit: 0.1, fSuspensionLowerLimit: -0.12,
  fSuspensionRaise: 0, fSuspensionBiasFront: 0.5, fAntiRollBarForce: 0.6, fAntiRollBarBiasFront: 0.55,
  fRollCentreHeightFront: 0.2, fRollCentreHeightRear: 0.2,
};
const preset = (o) => ({ ...BASE, ...o, vecCentreOfMassOffset: { ...BASE.vecCentreOfMassOffset, ...o.vecCentreOfMassOffset }, vecInertiaMultiplier: { ...BASE.vecInertiaMultiplier, ...o.vecInertiaMultiplier } });

export const HANDLING = {
  // 1. The Cuban-American land yacht: two tonnes on soft springs. Wallows and rolls, the tail wanders out under power and lets go on a lift-off.
  LANDYACHT: preset({
    fMass: 1780, fInitialDragCoeff: 11.5, vecCentreOfMassOffset: { y: 0.05, z: 0.08 }, vecInertiaMultiplier: { x: 1.3, y: 1.4, z: 1.35 },
    fDriveBiasFront: 0, nInitialDriveGears: 5, fInitialDriveForce: 0.24, fDriveInertia: 0.7, fClutchChangeRateScaleUpShift: 1.3, fClutchChangeRateScaleDownShift: 1.3,
    fInitialDriveMaxFlatVel: 158, fBrakeForce: 0.78, fBrakeBiasFront: 0.62, fHandBrakeForce: 0.65, fSteeringLock: 38,
    fTractionCurveMax: 2.1, fTractionCurveMin: 1.8, fTractionCurveLateral: 8.5, fTractionSpringDeltaMax: 0.17, fPowerSlide: 0.08, fLowSpeedTractionLossMult: 0.7,
    fTractionBiasFront: 0.475, fTractionLossMult: 1.1,
    fSuspensionForce: 1.4, fSuspensionCompDamp: 0.8, fSuspensionReboundDamp: 1.0, fSuspensionUpperLimit: 0.14, fSuspensionLowerLimit: -0.16,
    fAntiRollBarForce: 0.25, fAntiRollBarBiasFront: 0.6, fRollCentreHeightFront: 0.12, fRollCentreHeightRear: 0.18,
  }),
  // 2. The tuned muscle coupé: a big V8 in a light body on skinny rear tyres. Lights them up off the line and oversteers on the throttle.
  MUSCLE: preset({
    fMass: 1560, fInitialDragCoeff: 9, vecCentreOfMassOffset: { y: 0.12, z: 0 }, vecInertiaMultiplier: { x: 1.1, y: 1.1, z: 1.25 },
    fDriveBiasFront: 0, nInitialDriveGears: 6, fInitialDriveForce: 0.36, fDriveInertia: 1.1, fClutchChangeRateScaleUpShift: 2.2, fClutchChangeRateScaleDownShift: 2.0,
    fInitialDriveMaxFlatVel: 190, fBrakeForce: 0.9, fBrakeBiasFront: 0.6, fHandBrakeForce: 0.8, fSteeringLock: 37,
    fTractionCurveMax: 2.3, fTractionCurveMin: 1.9, fTractionCurveLateral: 8.5, fTractionSpringDeltaMax: 0.18, fPowerSlide: 0.25, fLowSpeedTractionLossMult: 1.4,
    fTractionBiasFront: 0.47, fTractionLossMult: 1.15,
    fSuspensionForce: 2.2, fSuspensionCompDamp: 1.3, fSuspensionReboundDamp: 1.7, fSuspensionUpperLimit: 0.09, fSuspensionLowerLimit: -0.11,
    fAntiRollBarForce: 0.55, fAntiRollBarBiasFront: 0.45, fRollCentreHeightFront: 0.18, fRollCentreHeightRear: 0.22,
  }),
  // 3. The Havana police interceptor: heavy-duty springs, fat anti-roll bars and a planted rear. Predictable flat out, hard to spin in a chase.
  POLICE: preset({
    fMass: 1720, fInitialDragCoeff: 10, vecCentreOfMassOffset: { y: 0.02, z: -0.06 }, vecInertiaMultiplier: { x: 1.2, y: 1.2, z: 1.35 },
    fDriveBiasFront: 0, nInitialDriveGears: 5, fInitialDriveForce: 0.31, fDriveInertia: 0.9, fClutchChangeRateScaleUpShift: 1.9, fClutchChangeRateScaleDownShift: 1.9,
    fInitialDriveMaxFlatVel: 165, fBrakeForce: 0.95, fBrakeBiasFront: 0.6, fHandBrakeForce: 0.7, fSteeringLock: 36,
    fTractionCurveMax: 2.4, fTractionCurveMin: 2.1, fTractionCurveLateral: 8, fTractionSpringDeltaMax: 0.18, fPowerSlide: 0.03, fLowSpeedTractionLossMult: 0.4,
    fTractionBiasFront: 0.46, fTractionLossMult: 0.9,
    fSuspensionForce: 2.8, fSuspensionCompDamp: 1.6, fSuspensionReboundDamp: 2.1, fSuspensionUpperLimit: 0.08, fSuspensionLowerLimit: -0.1,
    fAntiRollBarForce: 1.3, fAntiRollBarBiasFront: 0.55, fRollCentreHeightFront: 0.24, fRollCentreHeightRear: 0.26,
  }),
  // 4. The compact city car / getaway hatch: light, short, front-driven. Darts into a corner and gathers itself up again when it slides.
  COMPACT: preset({
    fMass: 880, fInitialDragCoeff: 8.5, vecCentreOfMassOffset: { y: 0.15, z: -0.05 }, vecInertiaMultiplier: { x: 1.0, y: 1.0, z: 1.3 },
    fDriveBiasFront: 1, nInitialDriveGears: 4, fInitialDriveForce: 0.26, fDriveInertia: 1.4, fClutchChangeRateScaleUpShift: 2.4, fClutchChangeRateScaleDownShift: 2.4,
    fInitialDriveMaxFlatVel: 125, fBrakeForce: 0.9, fBrakeBiasFront: 0.65, fHandBrakeForce: 0.75, fSteeringLock: 40,
    fTractionCurveMax: 2.3, fTractionCurveMin: 2.0, fTractionCurveLateral: 8, fTractionSpringDeltaMax: 0.17, fPowerSlide: 0.4, fLowSpeedTractionLossMult: 0.3,
    fTractionBiasFront: 0.46, fTractionLossMult: 1.0,
    fSuspensionForce: 2.4, fSuspensionCompDamp: 1.4, fSuspensionReboundDamp: 1.8, fSuspensionUpperLimit: 0.09, fSuspensionLowerLimit: -0.1,
    fAntiRollBarForce: 0.7, fAntiRollBarBiasFront: 0.5, fRollCentreHeightFront: 0.15, fRollCentreHeightRear: 0.2,
  }),
};
// the rest of the garage: variations on the four
const from = (base, o) => preset({ ...HANDLING[base], ...o, vecCentreOfMassOffset: { ...HANDLING[base].vecCentreOfMassOffset, ...o.vecCentreOfMassOffset }, vecInertiaMultiplier: { ...HANDLING[base].vecInertiaMultiplier, ...o.vecInertiaMultiplier } });
Object.assign(HANDLING, {
  TAXI: from('LANDYACHT', { fMass: 1700, fInitialDriveForce: 0.26, fInitialDriveMaxFlatVel: 150, fTractionCurveMax: 2.15, fAntiRollBarForce: 0.35 }),
  CABRIO: from('LANDYACHT', { fMass: 1660, fInitialDragCoeff: 12.5, fInitialDriveMaxFlatVel: 155, vecInertiaMultiplier: { y: 1.2, z: 1.3 } }),
  COUPE: from('LANDYACHT', { fMass: 1540, fInitialDriveForce: 0.3, fInitialDriveMaxFlatVel: 168, fTractionCurveMax: 2.2, fTractionCurveMin: 1.85, fSuspensionForce: 1.7, fAntiRollBarForce: 0.4, vecInertiaMultiplier: { z: 1.3 } }),
  SOVIET: from('COMPACT', { fMass: 1420, fDriveBiasFront: 0, nInitialDriveGears: 4, fInitialDriveForce: 0.22, fInitialDriveMaxFlatVel: 130, fTractionCurveMax: 2.15, fTractionCurveMin: 1.85, fPowerSlide: 0.05, fSteeringLock: 36, fSuspensionForce: 1.8 }),
  PICKUP: from('LANDYACHT', { fMass: 1850, fInitialDragCoeff: 13, fInitialDriveForce: 0.25, fInitialDriveMaxFlatVel: 135, vecCentreOfMassOffset: { y: 0.3, z: 0.15 }, fTractionBiasFront: 0.47 }),
  JEEP: from('COMPACT', { fMass: 1500, fDriveBiasFront: 0.5, nInitialDriveGears: 4, fInitialDragCoeff: 14, fInitialDriveForce: 0.24, fInitialDriveMaxFlatVel: 105, fTractionLossMult: 0.55, fSuspensionForce: 1.6, vecCentreOfMassOffset: { z: 0.2 } }),
  BUS: from('LANDYACHT', { fMass: 9000, fInitialDragCoeff: 22, nInitialDriveGears: 4, fInitialDriveForce: 0.16, fDriveInertia: 0.35, fInitialDriveMaxFlatVel: 82, fBrakeForce: 0.6, fSteeringLock: 40,
    fTractionCurveMax: 1.6, fTractionCurveMin: 1.4, vecInertiaMultiplier: { z: 1.7 }, vecCentreOfMassOffset: { z: 0.5 }, fClutchChangeRateScaleUpShift: 0.8, fClutchChangeRateScaleDownShift: 0.8 }),
  TRUCK: from('LANDYACHT', { fMass: 6500, fInitialDragCoeff: 20, nInitialDriveGears: 4, fInitialDriveForce: 0.17, fDriveInertia: 0.4, fInitialDriveMaxFlatVel: 88, fBrakeForce: 0.65,
    fTractionCurveMax: 1.7, fTractionCurveMin: 1.45, vecInertiaMultiplier: { z: 1.6 }, vecCentreOfMassOffset: { z: 0.45 }, fClutchChangeRateScaleUpShift: 0.9, fClutchChangeRateScaleDownShift: 0.9 }),
  TANK: from('POLICE', { fMass: 30000, fInitialDragCoeff: 26, nInitialDriveGears: 3, fInitialDriveForce: 0.2, fDriveInertia: 0.3, fInitialDriveMaxFlatVel: 58, fDriveBiasFront: 0.5,
    fBrakeForce: 0.75, fSteeringLock: 40, fTractionCurveMax: 2.2, fTractionCurveMin: 2.0, fTractionLossMult: 0.3, vecInertiaMultiplier: { z: 2.2 }, fLowSpeedTractionLossMult: 0 }),
  // motorcycles: single-track, quick to rev and to turn, the rear is the drive wheel
  CHOPPER: from('MUSCLE', { fMass: 330, fInitialDragCoeff: 5, nInitialDriveGears: 4, fInitialDriveForce: 0.3, fDriveInertia: 1.8, fInitialDriveMaxFlatVel: 140,
    fBrakeForce: 0.9, fBrakeBiasFront: 0.6, fHandBrakeForce: 0.5, fSteeringLock: 30, fTractionCurveMax: 2.3, fTractionCurveMin: 1.95, fTractionCurveLateral: 8.5, fPowerSlide: 0.05,
    fLowSpeedTractionLossMult: 0.5, fTractionBiasFront: 0.47, vecInertiaMultiplier: { z: 1.6 }, vecCentreOfMassOffset: { y: 0, z: 0.1 } }),
  ROADSTER: from('MUSCLE', { fMass: 280, fInitialDragCoeff: 4.5, nInitialDriveGears: 4, fInitialDriveForce: 0.32, fDriveInertia: 2.0, fInitialDriveMaxFlatVel: 155,
    fBrakeForce: 0.95, fBrakeBiasFront: 0.62, fHandBrakeForce: 0.5, fSteeringLock: 30, fTractionCurveMax: 2.35, fTractionCurveMin: 2.0, fTractionCurveLateral: 8.5, fPowerSlide: 0.05,
    fLowSpeedTractionLossMult: 0.45, fTractionBiasFront: 0.47, vecInertiaMultiplier: { z: 1.6 }, vecCentreOfMassOffset: { y: 0, z: 0.05 } }),
});
HANDLING.ARMYTRUCK = from('TRUCK', { fInitialDriveForce: 0.18, fDriveBiasFront: 0.5, fTractionLossMult: 0.5, fInitialDriveMaxFlatVel: 92 });

/** Which handling line each model in car.js MODELS drives with. */
export const HANDLING_FOR = {
  sedan: 'LANDYACHT', taxi: 'TAXI', cabrio: 'CABRIO', coupe: 'COUPE', muscle: 'MUSCLE', police: 'POLICE', compact: 'COMPACT', soviet: 'SOVIET',
  pickup: 'PICKUP', jeep: 'JEEP', bus: 'BUS', truck: 'TRUCK', armytruck: 'ARMYTRUCK', tank: 'TANK', chopper: 'CHOPPER', roadster: 'ROADSTER',
};

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The engine's torque against normalised rpm (0..1 of the redline): fat in the middle, softer at idle and near the top. */
export const torqueCurve = (r) => Math.min(1, Math.max(0.55, 1 - 2.2 * (r - 0.55) * (r - 0.55)));

/**
 * The numbers the solver uses, worked out once per handling line and body (len, wid, wheelbase, track in metres): gear ratios and speeds,
 * axle positions, inertia, drag and the top-gear power reserve. Cached on the handling object per body size.
 */
export function derive(h, body) {
  const len = body.len ?? 4.8, wid = body.wid ?? 1.9, wb = body.wheelbase ?? len * 0.6, track = body.track ?? (body.bike ? 0.1 : wid * 0.84);
  const vmax = h.fInitialDriveMaxFlatVel / 3.6, n = Math.max(1, h.nInitialDriveGears | 0);
  // gear ratios relative to top (= 1): geometric from first, which is wider apart the more gears there are
  const r1 = 1 + 0.55 * (n - 1), ratios = new Float64Array(n), vGear = new Float64Array(n);
  for (let i = 0; i < n; i++) { ratios[i] = n === 1 ? 1 : Math.pow(r1, (n - 1 - i) / (n - 1)); vGear[i] = (vmax / ratios[i]) * 1.02; } // (the redline in top gear sits just past vmax)
  const lf = Math.max(0.15 * wb, wb / 2 - h.vecCentreOfMassOffset.y), lr = wb - lf;
  const cgH = Math.max(0.2, K.CG_HEIGHT + (body.bike ? 0.1 : 0) + h.vecCentreOfMassOffset.z + h.fSuspensionRaise);
  const Izz = (h.fMass * (len * len + wid * wid)) / 12 * 0.6 * h.vecInertiaMultiplier.z;
  const a1 = h.fInitialDriveForce * G * K.DRIVE_K;   // drive acceleration in first gear at full torque
  const drag = (v) => h.fInitialDragCoeff * K.AIR_K * v * v + K.ROLLING;
  // the engine always has the power to reach its rated top speed on the flat: top gear's pull is topped up if drag would stop it short
  const want = 1.25 * drag(0.97 * vmax), have = (a1 / ratios[0]) * torqueCurve(0.95);
  const topBoost = Math.max(1, want / Math.max(1e-6, have));
  return { len, wid, wb, track, lf, lr, cgH, Izz, vmax, n, ratios, vGear, a1, topBoost, bike: !!body.bike, tracked: !!body.tracked, pivot: body.pivot ?? 0.95,
    peak: (h.fTractionCurveLateral * Math.PI) / 180, lock: (h.fSteeringLock * Math.PI) / 180, mu: h.fTractionCurveMax * K.TRACTION_K, muMin: h.fTractionCurveMin * K.TRACTION_K };
}

/**
 * The lateral traction curve: grip (0..1 of fTractionCurveMax) against |slip angle| / peak angle x. Rises from 0 to 1 at x = 1 with zero slope
 * there, then eases down to minRatio (fTractionCurveMin / Max) by x = 2. Continuous and smooth everywhere: no step.
 */
export function tractionCurve(x, minRatio) {
  if (x <= 1) { const u = 1 - x; return 1 - u * u * u; }
  return 1 + (minRatio - 1) * smooth(1, 2, x);
}

/** μ multiplier of a surface for a handling line: asphalt 1, others lose (1 − grip) × fTractionLossMult. */
export const surfaceGrip = (h, s) => Math.max(0.15, 1 - (1 - (s?.grip ?? 1)) * h.fTractionLossMult);
