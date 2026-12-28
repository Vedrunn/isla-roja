// What Calvin's fingers do on the things in the bank (bankacts.js asks by name, herorig.js turns the joints): a shape for each kind of hold,
// how far he has closed on it, the fingers not all at once, and never dead still.

/** Per hand: the thumb, then the forefinger to the little finger; three joints each, from the knuckle out (rad of curl).
 *  `opp`: how far the thumb is brought across towards the palm. `lead`: which fingers get there first. */
export const SHAPES = {
  // on the way to a thing: opened to take it
  open: { c: [0, 0.04, 0.05, 0.08, 0.12, 0.08, 0.12, 0.16, 0.1, 0.16, 0.2, 0.13, 0.2, 0.25, 0.16], opp: 0, lead: [0, 0, 0, 0, 0] },
  // flat against a door
  flat: { c: [-0.03, 0, 0, 0.01, 0.02, 0.02, 0.01, 0.02, 0.02, 0.03, 0.04, 0.03, 0.05, 0.07, 0.05], opp: -0.1, lead: [0, 0, 0, 0, 0] },
  // hooked through a handle: the weight on the fingers, the thumb loose over them
  hook: { c: [0.15, 0.35, 0.35, 0.75, 1.35, 0.8, 0.85, 1.45, 0.85, 0.85, 1.4, 0.8, 0.8, 1.3, 0.75], opp: 0.25, lead: [0.25, 0.04, 0, 0.06, 0.12] },
  // round a bar or the rim of the wheel, the thumb the other way round it
  wrap: { c: [0.3, 0.45, 0.4, 0.95, 1.15, 0.7, 1.05, 1.25, 0.75, 1.05, 1.25, 0.75, 1.0, 1.2, 0.7], opp: 0.55, lead: [0.2, 0.08, 0.02, 0, 0.05] },
  // a bundle of notes: the fingers flat under it, the thumb over
  bundle: { c: [0.2, 0.2, 0.15, 0.4, 0.45, 0.3, 0.45, 0.55, 0.35, 0.55, 0.65, 0.4, 0.7, 0.8, 0.5], opp: 0.75, lead: [0.14, 0, 0.03, 0.08, 0.13] },
  // thumb and forefinger: a zip's pull, a slip of paper, a knot
  pinch: { c: [0.25, 0.35, 0.35, 0.6, 0.8, 0.45, 0.75, 0.95, 0.6, 1.0, 1.2, 0.75, 1.15, 1.35, 0.85], opp: 0.7, lead: [0, 0, 0.1, 0.16, 0.22] },
  // all five round a knob, on their tips
  knob: { c: [0.2, 0.35, 0.3, 0.45, 0.75, 0.55, 0.55, 0.85, 0.55, 0.65, 0.95, 0.6, 0.8, 1.1, 0.7], opp: 0.65, lead: [0, 0, 0.04, 0.09, 0.15] },
};

const clamp = (v) => Math.max(0, Math.min(1, v));

/** The hand `into` { a: 15 angles, opp, w } moved on towards `shape` closed `close` of the way (0 open, 1 on it), at time `t`. */
export function fingerPose(into, shape, close, dt, t, seed) {
  const S = SHAPES[shape] || SHAPES.hook, O = SHAPES.open, k = 1 - Math.exp(-20 * dt);
  let thumb = 0;
  for (let n = 0; n < 5; n++) {
    const u = clamp(close * (1 + S.lead[n]) - S.lead[n]), idle = 0.03 * Math.sin(t * (1.3 + n * 0.47) + seed * 2.3 + n * 1.9) * (1 - 0.6 * u);
    if (n === 0) thumb = u;
    for (let j = 0; j < 3; j++) { const i = n * 3 + j; into.a[i] += (O.c[i] + (S.c[i] - O.c[i]) * u + idle - into.a[i]) * k; }
  }
  into.opp += (S.opp * thumb - into.opp) * k;
  return into;
}
export const newFingers = () => ({ a: Float32Array.from(SHAPES.open.c), opp: 0, w: 0 });
