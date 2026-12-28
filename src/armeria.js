// The gun shop: La Armería, in Centro, after the user's two pictures (tools/buildings/building20.py models it, export20.py makes its mesh, a hero
// building herobuildings.js draws, and its plan, armeriamodels.js). Its doors stand open: one walks in off the pavement to the counter, where
// places.js sells. This puts it on its lot (nmworld.js findSite), levelled just above its highest ground, with a foundation under it and a ramp down to the
// pavement at the door, and stands the gunsmith behind the counter.
import { MODELS } from './herobuildings.js';
import { ARMERIA } from './armeriamodels.js';
import { createHuman } from './humans.js';
import { dist } from './util.js';

export { ARMERIA };
const INSIDE = 0.06, DIM = [0.3, 0.3, 0.3];   // a lamp in a room, against a street lamp; its halo and pool of light (as the police station's: station.js)
const RISER = 0.04;                          // the ramp's steps (metres)

/** Its place on the lot `s` (cx, cz, a, c, s, hw, hd; local +z towards the street) at the ground heights `hAt`: { site, boxes, foot, decks, s } as planStation's. */
export function planArmeria(s, hAt) {
  const h = MODELS[ARMERIA.id]; if (!h) return null;
  const hx = ARMERIA.LA / 2, hz = ARMERIA.LB / 2, zWalk = hz + 1.58;                 // (zWalk: the pavement's outer edge)
  const toW = (lx, lz) => [s.cx + lx * s.c + lz * s.s, s.cz - lx * s.s + lz * s.c], P = (x, y) => toW(x - hx, hz - y);
  let lo = Infinity, hi = -Infinity;
  for (let lx = -hx; lx <= hx + 0.01; lx += 1.5) for (let lz = -hz; lz <= zWalk; lz += 1.5) { const y = hAt(...toW(lx, lz)); lo = Math.min(lo, y); if (lz <= hz) hi = Math.max(hi, y); }
  const a = ARMERIA.DOOR[0] - hx - 0.3, b = ARMERIA.DOOR[1] - hx + 0.3, walk = hAt(...toW((a + b) / 2, zWalk + 0.4)) + 0.18;
  const top = Math.max(hi + 0.04, walk + 0.02), n = Math.max(1, Math.ceil((top - walk) / RISER)), d = 1.1 / n, ramps = [];   // (the ramp takes the outer 1.1 m: the doorstep and the doors' leaves stand level)
  for (let i = 1; i <= n; i++) ramps.push([a, zWalk - d * i, b, zWalk - d * (i - 1), walk + ((top - walk) * i) / n]);
  const flat = [[-hx, hz, a, zWalk, top], [a, hz, b, zWalk - 1.1, top], [b, hz, hx, zWalk, top]];
  const boxes = [[-hx + 0.04, -hz + 0.04, hx - 0.04, hz, top - 0.12], ...flat, ...ramps];
  const pad = ([x0, z0, x1, z1, y]) => { const [cx, cz] = toW((x0 + x1) / 2, (z0 + z1) / 2); return { pad: true, cx, cz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: s.a, c: s.c, s: s.s, y }; };
  const u = [s.c, -s.s], back = [-s.s, -s.c], at = (dx, dy) => Math.atan2(u[0] * dx + back[0] * dy, u[1] * dx + back[1] * dy);
  s.y = top;
  const spot = ([x, y]) => { const [X, Z] = P(x, y); return { x: X, z: Z }; };
  const [kx, ky, dx, dy] = ARMERIA.KEEPER;
  s.armeria = { y: top, keeper: { ...spot([kx, ky]), heading: at(dx, dy) }, buy: spot(ARMERIA.BUY), door: spot([(ARMERIA.DOOR[0] + ARMERIA.DOOR[1]) / 2, -0.9]) };
  s.bulbs = h.lights.map(([x, y, z]) => { const [X, Z] = P(x, y); return [X, Z, top + z, top, INSIDE, DIM]; });
  console.info('gun shop: at', s.cx.toFixed(1), s.cz.toFixed(1), 'height', top.toFixed(2), 'ramp', (top - walk).toFixed(2), 'm');
  return { s, top, boxes, foot: Math.min(lo, top - 1.2) - 0.5, site: { kind: 'hero', hero: { ...h, id: ARMERIA.id, look: 'cream' }, corner: P(0, 0), u, b: back, y: top, cx: s.cx, cz: s.cz },
    decks: [...ramps, [-hx, -hz, hx, hz + 0.01, top], ...flat].map(pad) };
}

const SEEN = 45;   // m: farther off nobody sees who is behind the counter
let man = null;
/** The gunsmith behind his counter: there while the player is near, looking up at whoever comes in. */
export function gunsmith(G, P, dt) {
  const s = G.city.sites?.shop?.armeria; if (!s) return;
  const d = dist(P.x, P.z, s.keeper.x, s.keeper.z);
  if (!man) {
    if (d > SEEN - 5) return;
    man = createHuman('gunsmith', 0); man.group.position.set(s.keeper.x, s.y, s.keeper.z); man.group.rotation.y = s.keeper.heading; man.turn = s.keeper.heading;
  }
  const here = d < SEEN; if (here !== !!man.group.parent) { if (here) G.scene.add(man.group); else man.group.removeFromParent(); }
  if (!here) return;
  // (he turns to a customer in the shop, as far as the counter lets him)
  const want = d < 7 ? Math.atan2(P.x - s.keeper.x, P.z - s.keeper.z) : s.keeper.heading, off = Math.atan2(Math.sin(want - s.keeper.heading), Math.cos(want - s.keeper.heading));
  const aim = s.keeper.heading + Math.max(-0.9, Math.min(0.9, off)); man.turn += (aim - man.turn) * Math.min(1, dt * 3); man.group.rotation.y = man.turn;
  man.update(dt, {});
}
