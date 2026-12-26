// Who is at the wheel, and who is on the pavement. A character bends the decisions (how fast, how close, how small a gap will do, how he takes a fright); it never
// switches off the braking distances and the look-out for others, which are the same for everybody (driver.js, pedestrians.js).
//
// speed: share of the limit he drives (this is Havana: a sign is a suggestion) · T: seconds he keeps behind the car in front · gap: metres when they stand · accel, brake: what he finds comfortable (m/s²) ·
// corner: sideways pull he takes a bend with (m/s²) · margin: seconds he wants to spare when he crosses somebody's way · dwell: seconds he stands at a STOP · react: seconds before he moves off
// polite: how likely he stops for people waiting at a crossing · bold: how readily he overtakes or changes lane · nerve: 0 freezes, 1 keeps his head · horn: how soon he hoots at Calvin (carsound.js)
export const DRIVERS = {
  calm:       { share: 24, speed: 1.05, T: 1.7,  gap: 2.6, accel: 1.7, brake: 2.0, corner: 2.1, margin: 1.5, dwell: 1.1, react: 0.7,  polite: 0.95, bold: 0.3,  nerve: 0.6,  horn: 0.2 },
  normal:     { share: 40, speed: 1.2, T: 1.35, gap: 2.2, accel: 2.1, brake: 2.4, corner: 2.5, margin: 1.0, dwell: 0.7, react: 0.5,  polite: 0.8,  bold: 0.5,  nerve: 0.5,  horn: 0.5 },
  assertive:  { share: 16, speed: 1.35, T: 1.1,  gap: 1.9, accel: 2.6, brake: 2.8, corner: 2.9, margin: 0.7, dwell: 0.45, react: 0.35, polite: 0.6,  bold: 0.8,  nerve: 0.7,  horn: 0.8 },
  aggressive: { share: 8,  speed: 1.55, T: 0.9,  gap: 1.6, accel: 3.2, brake: 3.3, corner: 3.4, margin: 0.45, dwell: 0.25, react: 0.25, polite: 0.35, bold: 1,    nerve: 0.85, horn: 1 },
  novice:     { share: 12, speed: 0.9,  T: 2.1,  gap: 3.0, accel: 1.4, brake: 1.8, corner: 1.8, margin: 2.0, dwell: 1.5, react: 1.0,  polite: 0.95, bold: 0.1,  nerve: 0.15, horn: 0.1 },
  pro:        { share: 0,  speed: 1.15,  T: 1.0,  gap: 2.2, accel: 3.4, brake: 3.6, corner: 3.6, margin: 0.6, dwell: 0.5, react: 0.2,  polite: 0.9,  bold: 0.9,  nerve: 1,    horn: 0 },
};
/** The same man in a hurry, with the siren on (the police and the army). */
export const SIREN = { accel: 5.8, brake: 5.6, corner: 6, T: 0.7, margin: 0.35, react: 0.05 };

// People on foot. pace: against an ordinary stroll (his age comes on top: pedestrians.js PACE) · margin: seconds he wants to spare in front of a car · nerve: as above · curious: goes to look
// rather than away · law: crosses at the crossings only · social: stops to talk
export const WALKERS = {
  careful:  { share: 26, pace: 0.92, margin: 2.4, nerve: 0.3,  curious: 0.2,  law: 1,    social: 0.5 },
  ordinary: { share: 38, pace: 1.0,  margin: 1.6, nerve: 0.45, curious: 0.5,  law: 0.9,  social: 0.5 },
  hurried:  { share: 16, pace: 1.22, margin: 0.9, nerve: 0.5,  curious: 0.15, law: 0.6,  social: 0.05 },
  idler:    { share: 12, pace: 0.8,  margin: 1.8, nerve: 0.5,  curious: 0.9,  law: 0.85, social: 0.9 },
  tough:    { share: 8,  pace: 1.05, margin: 0.8, nerve: 0.95, curious: 0.8,  law: 0.5,  social: 0.3 },
};
/** One of a table, by its shares; each comes out a little different from the next. */
export function someone(table, r = Math.random) {
  const keys = Object.keys(table); let t = r() * keys.reduce((n, k) => n + table[k].share, 0), kind = keys[0];
  for (const k of keys) if ((t -= table[k].share) < 0) { kind = k; break; }
  return vary(table, kind, r);
}
export function vary(table, kind, r = Math.random) { const o = { kind }; for (const [k, v] of Object.entries(table[kind])) if (k !== 'share') o[k] = v * (0.93 + r() * 0.14); return o; }
