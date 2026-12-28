// The 30 stages of damage, and what goes when (Vehicle Damage Manager).
//
// There are no 30 cars. A car has zones (front, rear, left, right, roof), and each zone's stage is read off the energy its metal has taken so far (structure.js stageOf): stage 13 is what is left
// of a side that has taken as much as one solid blow at 9.4 m/s, or as several softer ones that add up to it. The zones are independent, so any mixture can stand on one car. What a stage
// looks like is not stored either: the dents are the crushed strips themselves, and each part of the car breaks when the metal it is fixed to is crushed past what it stands (RULES below), so
// two cars at stage 13 look different if one hit a wall and the other a post. The table says in words what each stage comes to; tests/crashlab.html shows them.
import { FRONT, REAR, LEFT, RIGHT, stageOf, speedOf, equivalent } from './structure.js';

export const STAGES = [
  'as new',
  'a scuff', 'light scratches', 'scratches through the paint', 'paint chipped to the primer', 'a patch of paint gone, small dings',                                                                 // 1-5   minor: nothing bent
  'deep scratches, bumper marked', 'a shallow dent', 'panel creased, paint flaking along the crease', 'a lamp broken', 'windscreen cracked, a panel edge lifted',                                      // 6-10  moderate
  'bonnet or boot lid sprung', 'bumper working loose', 'radiator leaking, wing creased', 'side window gone, mirror gone', 'both lamps gone, bare metal at the corners',                                // 11-15 heavy
  'bumper hanging', 'windscreen gone', 'side windows gone from the shock', 'bumper torn off', 'door off its latch',                                                                                    // 16-20 severe
  'grille gone', 'wing buckled against the tyre', 'steering knocked out of true', 'tyre burst on the struck side', 'bonnet, boot lid or door gone',                                                    // 21-25 extreme
  'engine dead', 'wheel torn off', 'frame bent at that end', 'nothing left straight ahead of the cabin', 'a wreck',                                                                                    // 26-30 critical
];
export const TIER = (s) => (s < 1 ? 'none' : s <= 5 ? 'minor' : s <= 10 ? 'moderate' : s <= 15 ? 'heavy' : s <= 20 ? 'severe' : s <= 25 ? 'extreme' : 'critical');
export const ZONES = ['front', 'rear', 'left', 'right', 'roof'];

/** The stage (0..30, with fractions) of a zone of a car's structure. */
export function zoneStage(S, zone) { return stageOf(equivalent(zone === 4 ? S.roofE * 2.5 : S.faces[zone].J, S.mass)); }
/** All five, and the car's own: the worst of them, and a little for each of the others. */
export function stagesOf(S) {
  const z = [0, 1, 2, 3, 4].map((i) => zoneStage(S, i)), top = Math.max(...z), rest = z.reduce((a, b) => a + b, 0) - top; return { front: z[0], rear: z[1], left: z[2], right: z[3], roof: z[4], overall: Math.min(30, top + rest * 0.12) };
}
/** Crush a zone to `stage` as if by one blow: flat on, or with the weight of it at `u` (m along the face) if `u` is given, `wide` metres of it. (The laboratory, and the game's own prepared wrecks.) */
export function setStage(S, zone, stage, u = null, wide = 0.6) {
  const v = speedOf(stage), E = (S.mass * v * v) / 2; if (zone === 4) { while (S.roofE * 2.5 < E) { let any = 0; const h = S.roof[4] + 0.01; for (let z = 0; z < 4; z++) for (let x = 0; x < 3; x++) any += S.crushRoof(x, z, h * (x === 1 ? 1 : 0.9)); if (!any) break; } return; }
  const F = S.faces[zone], b = S.ke, spring = (F.A * F.A) / (2 * b) * (u === null ? F.half * 2 : wide); for (let n = 0; n < 800 && F.E < E - spring; n++) { let d = 0; for (let i = 0; i < F.n; i++) { const w = u === null ? 1 : Math.abs(F.u[i] - u) < wide / 2 ? 1 : 0; if (w) d += F.crush(i, Math.max(F.C[i], F.peak() - 0.01) + 0.004); } F.drape(); if (!d) break; } if (F.J < E) { const J = E - F.J; F.J = E; let n = 0; for (let i = 0; i < F.n; i++) if (u === null || Math.abs(F.u[i] - u) < wide / 2 + F.w / 2) n++; for (let i = 0; i < F.n; i++) if (u === null || Math.abs(F.u[i] - u) < wide / 2 + F.w / 2) F.bruise(i, J / n); } S.touch();
}

/** Where each front and rear lamp is across the car, and each wheel along it: [face, u]. */
const LAMP_U = 0.72;
/**
 * What gives, and when. For each part, how much the metal at its mountings is crushed (m), from the strips: it comes loose past `loose`, is gone past `off`. `k` is the car's own luck with that
 * part, 0.8..1.25: no two are put together alike. `stage`s are of the zone the part is on: a car hit time and again loses its parts even if no single dent is deep.
 */
export const RULES = {
  bumperF: { at: (S) => Math.max(S.faces[FRONT].peak(-9, -0.4), S.faces[FRONT].peak(0.4, 9)) * 0.75 + S.faces[FRONT].mean() * 0.25, zone: FRONT, loose: 0.055, off: 0.16, stage: [12, 19] },
  grille: { at: (S) => S.faces[FRONT].peak(-0.5, 0.5), zone: FRONT, loose: 9, off: 0.18, stage: [99, 21] },
  hood: { at: (S) => S.faces[FRONT].peak(-0.7, 0.7), zone: FRONT, loose: 0.06, off: 0.24, stage: [11, 25] },
  bumperR: { at: (S) => Math.max(S.faces[REAR].peak(-9, -0.4), S.faces[REAR].peak(0.4, 9)) * 0.75 + S.faces[REAR].mean() * 0.25, zone: REAR, loose: 0.055, off: 0.16, stage: [12, 19] },
  trunk: { at: (S) => S.faces[REAR].peak(-0.7, 0.7), zone: REAR, loose: 0.06, off: 0.24, stage: [11, 25] },
  exhaust: { at: (S) => S.faces[REAR].peak(-0.9, 0.9), zone: REAR, loose: 0.05, off: 0.15, stage: [11, 18] },
  mirrorL: { at: (S) => S.faces[LEFT].peak(0.2, 1.1), zone: LEFT, loose: 9, off: 0.02, stage: [99, 14] }, mirrorR: { at: (S) => S.faces[RIGHT].peak(0.2, 1.1), zone: RIGHT, loose: 9, off: 0.02, stage: [99, 14] },
  doorL: { at: (S) => S.faces[LEFT].peak(-0.5, 0.95), zone: LEFT, loose: 0.075, off: 0.14, stage: [20, 25] }, doorR: { at: (S) => S.faces[RIGHT].peak(-0.5, 0.95), zone: RIGHT, loose: 0.075, off: 0.14, stage: [20, 25] }, doorRR: { at: (S) => S.faces[RIGHT].peak(-1, 0), zone: RIGHT, loose: 0.075, off: 0.14, stage: [20, 25] },
};
/** 0 fixed, 1 loose, 2 gone. */
export function partState(S, name, k) { const r = RULES[name]; if (!r) return 0; const c = r.at(S) / k, s = zoneStage(S, r.zone) / (0.75 + 0.25 * k); return c > r.off || s > r.stage[1] ? 2 : c > r.loose || s > r.stage[0] ? 1 : 0; }
/** Which lamps are broken: [front left, front right, rear left, rear right]. */
export function lampsOf(S) { const F = S.faces[FRONT], R = S.faces[REAR], hw = F.half * LAMP_U, m = [F.at(hw) > 0.022, F.at(-hw) > 0.022, R.at(hw) > 0.024, R.at(-hw) > 0.024]; if (S.faces[LEFT].C.at(-1) > 0.04) m[0] = true; if (S.faces[RIGHT].C.at(-1) > 0.04) m[1] = true; if (S.faces[LEFT].C[0] > 0.045) m[2] = true; if (S.faces[RIGHT].C[0] > 0.045) m[3] = true; return m; }
/** How badly each wheel has been knocked about, front left, front right, rear left, rear right: 0 true, 1 torn off. From the crush of the wing in front of it (or behind it) and beside it. */
export function wheelsOf(S, spec, out) {
  const F = S.faces[FRONT], R = S.faces[REAR], w = spec.wid * 0.38, zf = spec.wheelbase / 2, free = 0.14; const side = (f, z) => Math.max(0, S.faces[f].peak(z - 0.35, z + 0.35) - 0.035) / 0.13, end = (f, u) => Math.max(0, f.at(u) - free) / 0.2;
  out[0] = side(LEFT, zf) + end(F, w); out[1] = side(RIGHT, zf) + end(F, -w); out[2] = side(LEFT, -zf) + end(R, w); out[3] = side(RIGHT, -zf) + end(R, -w); return out;
}
