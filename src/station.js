// The police station: La Comandancia, in Centro, after the real one at Cuba and Chacón (tools/buildings/building19.py and export19.py
// make its mesh, a hero building herobuildings.js draws, and its plan, stationmodels.js). One walks in under the arch: the hall with the duty
// desk, the cells, the office, and through it the yard with the patrol cars. This puts it on its lot (nmworld.js findSite), levelled just
// above its highest ground, with a foundation under it and ramps down to the pavement at the arch and at the yard's gate, and posts its men.
import { MODELS } from './herobuildings.js';
import { STATION } from './stationmodels.js';

export { STATION };
const INSIDE = 0.2;      // a lamp in a room, against a street lamp
const BLUE = [0.16, 0.24, 0.6], DIM = [0.4, 0.4, 0.4];   // the halo and the pool of light: of the two blue lanterns at the arch, of a lamp in a room (they hang close together)
const RISER = 0.04;      // the ramps' steps (metres): a car rolls up them

/** Its place on the lot `s` (cx, cz, a, c, s, hw, hd; local +z towards the street) at the ground heights `hAt`: { site, boxes, foot, decks, s } as planYard's. */
export function planStation(s, hAt) {
  const h = MODELS[STATION.id]; if (!h) return null;
  const hx = STATION.LA / 2, hz = STATION.LB / 2, zWalk = hz + 1.58;                 // (zWalk: the pavement's outer edge)
  const toW = (lx, lz) => [s.cx + lx * s.c + lz * s.s, s.cz - lx * s.s + lz * s.c], P = (x, y) => toW(x - hx, hz - y);
  let lo = Infinity, hi = -Infinity;
  for (let lx = -hx; lx <= hx + 0.01; lx += 2) for (let lz = -hz; lz <= zWalk; lz += 2) { const y = hAt(...toW(lx, lz)); lo = Math.min(lo, y); if (lz <= hz) hi = Math.max(hi, y); }
  // the ways in: [from, to, how far its floor comes out, the pavement's height there]
  const ways = [[...STATION.DOOR, STATION.SILL], [...STATION.GATE, 0]].map(([a, b, out]) => [a - hx, b - hx, out, hAt(...toW((a + b) / 2 - hx, zWalk + 0.4)) + 0.18]);
  const top = Math.max(hi + 0.04, ...ways.map((w) => w[3] + 0.02)), boxes = [[-hx + 0.04, -hz + 0.04, hx - 0.04, hz, top - 0.12]], ramps = [];
  let from = -hx;
  for (const [x0, x1, out, walk] of ways) {
    boxes.push([from, hz, x0, zWalk, top]); from = x1;
    const n = Math.max(1, Math.ceil((top - walk) / RISER)), z0 = hz + out, d = (zWalk - z0) / n;
    if (out) boxes.push([x0, hz, x1, z0, top]);
    for (let i = 1; i <= n; i++) ramps.push([x0, zWalk - d * i, x1, zWalk - d * (i - 1), walk + ((top - walk) * i) / n]);
  }
  boxes.push([from, hz, hx, zWalk, top], ...ramps);
  const pad = ([x0, z0, x1, z1, y]) => { const [cx, cz] = toW((x0 + x1) / 2, (z0 + z1) / 2); return { pad: true, cx, cz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: s.a, c: s.c, s: s.s, y }; };
  const u = [s.c, -s.s], b = [-s.s, -s.c], at = (dx, dy) => Math.atan2(u[0] * dx + b[0] * dy, u[1] * dx + b[1] * dy);
  s.y = top;
  s.cars = h.cars.map(([model, x, y, yaw]) => { const [X, Z] = P(x, y); return { model, x: X, z: Z, heading: at(Math.cos(yaw), Math.sin(yaw)) }; });
  s.posts = STATION.POSTS.map(([x, y, dx, dy]) => { const [X, Z] = P(x, y); return { x: X, z: Z, heading: at(dx, dy), near: y > 0 ? ROOMS : NEAR }; });
  s.bulbs = h.lights.map(([x, y, z]) => { const [X, Z] = P(x, y); const room = x > 0 && x < STATION.W && y > 0 && y < STATION.D, arch = y < 0; return [X, Z, top + z, top, room ? INSIDE : arch ? 0.07 : 0.8, room ? DIM : arch ? BLUE : null]; });
  console.info('station: at', s.cx.toFixed(1), s.cz.toFixed(1), 'height', top.toFixed(2), 'ramps', ways.map((w) => (top - w[3]).toFixed(2)).join(' and '), 'm');
  return { s, top, boxes, foot: Math.min(lo, top - 1.2) - 0.5, site: { kind: 'hero', hero: { ...h, id: STATION.id, look: 'cream' }, corner: P(0, 0), u, b, y: top, cx: s.cx, cz: s.cz },
    decks: [...ramps, [-hx, -hz, hx, hz + 0.01, top], ...boxes.filter((q) => q[1] >= hz && q[4] === top)].map(pad) };
}

const NEAR = 140, ROOMS = 55, SHY = 45;   // a post is manned while the player is this near (one in the rooms or the yard: nearer); and never filled again in front of him
let t = 0;
/** Keeps a man on each of the station's posts (officers.js: one with no beat holds his post). One who went after somebody, or fell, is relieved once nobody sees it. */
export function stationGuards(G, P, dt) {
  const s = G.city.sites?.station; if (!s || (t -= dt) > 0) return; t = 1;
  const O = G.combat.officers, d = Math.hypot(P.x - s.cx, P.z - s.cz);
  for (const p of s.posts) {
    const here = p.man && !p.man.gone && p.man.mode === 'patrol';
    if (here && d > p.near + 15) { O.remove(p.man); p.man = null; }   // (gone with the distance, as the passers-by; his post filled when the player is back)
    if (d > p.near || G.wanted.level) { if (d > NEAR + 30) p.man = null; continue; }
    if (p.man && !p.man.gone && O.list.includes(p.man)) continue;
    if (p.man && (Math.hypot(P.x - p.x, P.z - p.z) < SHY || !G.unseen(p.x, p.z))) continue;
    p.man = O.add(p.x, p.z, { heading: p.heading, post: true });
  }
}
