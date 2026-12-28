// A stair to walk on. Its ground (ground.y: the body, the camera, the wheels) is a slope through the middle of the treads, so that nobody is
// jerked up a riser at a time or falls off every edge on the way down; the feet are put on the treads themselves (fx.js surface, anim.js).
// d: the stair's deck { cx, cz, c, s (its turn), hx, hz, y (the top tread), n (treads), tread, rise, foot }, its foot at local +z; foot: the
// pavement's height at its two ends (local -x and +x: a pavement falls along the street, the steps do not). The pad begins
// half a tread before the first riser, where the slope leaves the pavement.
const NOSE = 0.035;   // a tread stands out over its riser by this much

/** The deck of a stair of `n` treads: `lead` metres before its first riser belong to it. */
export const LEAD = 0.5;
const along = (d, lz) => d.hz - lz - d.tread * LEAD;                              // how far past the first riser

const footY = (d, lx) => d.foot[0] + (d.foot[1] - d.foot[0]) * Math.min(1, Math.max(0, (lx / d.hx + 1) / 2));

/** The slope's height at the deck's own (lx, lz). */
export function slopeY(d, lx, lz) {
  const k = along(d, lz) / d.tread - 0.5 - (d.n - 1);                            // treads from the middle of the top one
  if (k < 1 - d.n) { const f = footY(d, lx); return f + (d.y - (d.n - 1) * d.rise - f) * Math.max(0, k + d.n); }   // (from the pavement onto the first)
  return d.y + Math.min(0, k) * d.rise;
}
/** The height of the tread there. */
export function treadY(d, lx, lz) {
  const i = Math.floor((along(d, lz) + NOSE) / d.tread);
  return i < 0 ? footY(d, lx) : d.y - Math.max(0, d.n - 1 - i) * d.rise;
}
const HIT = { deck: null, tread: 0, over: 0, ux: 0, uz: 0, at: 0 };
/** The stair at (x, z), or null: { tread (height of the tread), over (that over the slope), ux, uz (the way up), at (0..1 across the tread, from its edge), deck }. A shared object. */
export function stairIn(list, x, z) {
  for (const d of list) {
    const dx = x - d.cx, dz = z - d.cz, lx = dx * d.c - dz * d.s, lz = dx * d.s + dz * d.c;
    if (Math.abs(lz) > d.hz || Math.abs(lx) > d.hx) continue;
    const a = (along(d, lz) + NOSE) / d.tread;
    HIT.deck = d; HIT.tread = treadY(d, lx, lz); HIT.over = HIT.tread - slopeY(d, lx, lz); HIT.ux = -d.s; HIT.uz = -d.c; HIT.at = a - Math.floor(a);
    return HIT;
  }
  return null;
}
