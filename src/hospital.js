// The Hospital Universitario General Calixto García, in Vedado (tools/buildings/hospitalbuilding.py and export_hospitalbuilding.py make its mesh, a hero
// building herobuildings.js draws, and its plan, hospitalmodels.js). It stands on a terrace over the street: the great stair up from the
// pavement to the portico, the ambulances' ramp beside it, the pavilions round their court. This puts it on its lot (nmworld.js findSite
// chose the middle of it), gives the feet and the wheels their ground on the terrace, the stair and the ramp, paves the strip between
// its wall and the street's pavement, and lays its lawns, lamps and planting.
import * as THREE from 'three';
import { MODELS } from './herobuildings.js';
import { HOSPITAL } from './hospitalmodels.js';
import { sidewalkMaterial, paveBox } from './sidewalks.js';
import { lawnMaterial } from './grass.js';
import { LEAD } from './stairs.js';

const RISER = 0.04;                       // the ramp's steps (metres): a car rolls up them
const INSIDE = 0.2, DIM = [0.4, 0.4, 0.4];   // a lamp under a roof, against a street lamp
const APRON = 0.165;                      // the paving in front of the wall, over the ground (the street's pavement is at 0.15)

/**
 * `lot`: the site findSite chose ({ cx, cz, a, c, s; local +z towards the street }); `road(x, z)`: how far that is from the edge of the
 * nearest road. Returns { s: the whole lot as a site, site: the hero site, top, decks, bulbs, apron, lawns, plants, spot, wake }.
 */
export function planHospital(lot, hAt, road, SIDEWALK) {
  const h = MODELS[HOSPITAL.id]; if (!h) return null;
  const { LA, LB, ORIGIN: [ox, oz], STAIR, NSTEP, TREAD, RISER: STEP, RAMP, RAMP_Y, RAMP_RISE, LAWNS, PLANTS } = HOSPITAL;
  const toW = (lx, lz) => [lot.cx + lx * lot.c + lz * lot.s, lot.cz - lx * lot.s + lz * lot.c];
  const P = (x, y) => toW(x - ox, oz - y);                     // the model's frame (x along the front, y back from it) to the world
  // the terrace: the stair's foot on the pavement, and never under the ground it covers
  let hi = -Infinity;
  for (let x = 0; x <= LA; x += 2) for (let y = 0; y <= LB; y += 2) hi = Math.max(hi, hAt(...P(x, y)));
  const walkAt = (x) => hAt(...P(x, -1.9)) + 0.18, sm = (STAIR[0] + STAIR[1]) / 2;
  const foot = walkAt(sm), top = Math.max(foot + NSTEP * STEP - 0.02, hi + 0.04);
  if (top - foot > NSTEP * STEP + 0.2) console.warn('hospital: the stair stops', (top - foot - NSTEP * STEP).toFixed(2), 'm short of the pavement');

  // ---- the ground: the terrace (round the stair and the ramp), the stair (a slope for the body, treads for the feet: stairs.js), the ramp's steps
  const pad = (x0, x1, y0, y1, y) => { const [cx, cz] = P((x0 + x1) / 2, (y0 + y1) / 2); return { pad: true, cx, cz, hx: (x1 - x0) / 2, hz: (y1 - y0) / 2, a: lot.a, c: lot.c, s: lot.s, y }; };
  const decks = [], land = NSTEP * TREAD, [s0, s1] = STAIR, [r0, r1] = RAMP;
  const stair = { ...pad(s0, s1, -LEAD * TREAD, land, top), stair: true, n: NSTEP, tread: TREAD, rise: STEP, foot: null }; decks.push(stair);
  const n = Math.ceil(RAMP_RISE / RISER), d = RAMP_Y / n;
  for (let i = 0; i < n; i++) decks.push(pad(r0, r1, i * d, (i + 1) * d, top - RAMP_RISE * (1 - (i + 1) / n)));
  for (const [x0, x1] of [[0, s0], [s1, r0], [r1, LA]]) decks.push(pad(x0, x1, 0, land, top));
  decks.push(pad(0, r0, land, RAMP_Y, top), pad(r1, LA, land, RAMP_Y, top), pad(0, LA, RAMP_Y, LB, top));

  // ---- the strip between the wall and the street's pavement, a metre at a time out to where that begins
  const apron = [];
  for (let lx = -ox; lx < LA - ox - 0.01; lx += 1) {
    let lz = oz + 0.5;
    while (lz < oz + 7 && road(...toW(lx + 0.5, lz)) > SIDEWALK - 1.3) lz += 0.25;   // (well into its band: its cut edge wanders by up to a metre)
    const z1 = lz >= oz + 7 ? oz + 1.6 : lz;
    apron.push({ x0: lx, x1: lx + 1, z0: oz, z1, y: hAt(...toW(lx + 0.5, (oz + z1) / 2)) + APRON });
  }
  for (const q of apron) { const [cx, cz] = toW((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2); decks.push({ pad: true, cx, cz, hx: 0.505, hz: (q.z1 - q.z0) / 2, a: lot.a, c: lot.c, s: lot.s, y: q.y }); }   // (a hair over their joints)
  { const at = (x) => apron.find((q) => q.x0 <= x - ox && q.x1 > x - ox).y; stair.foot = [at(s0 + 0.5), at(s1 - 0.5)]; }

  const u = [lot.c, -lot.s], b = [-lot.s, -lot.c], mid = toW(LA / 2 - ox, oz - LB / 2);
  const s = { ...lot, cx: mid[0], cz: mid[1], hw: LA / 2, hd: LB / 2, y: top };
  // the lamps: the ones by the street light its pavement, the ones under a roof are dim
  const bulbs = h.lights.map(([x, y, z]) => {
    const [X, Z] = P(x, y), under = (x > 26 && x < 32 && y > 16.5 && y < 28) || (y > 53 && y < 56 && x > 13 && x < 45);
    return [X, Z, top + z, y < 0.2 ? walkAt(x) : top, under ? INSIDE : 0.55, under ? DIM : null];
  });
  const lawns = LAWNS.map(([x0, x1, y0, y1]) => { const [cx, cz] = P((x0 + x1) / 2, (y0 + y1) / 2); return { cx, cz, hx: (x1 - x0) / 2, hz: (y1 - y0) / 2, a: lot.a, y: top + 0.05 }; });
  const plants = PLANTS.map(([kind, x, y, k]) => [kind, ...P(x, y), k, top]);
  const spot = P(STAIR[0] + 0.6, 9.6), wake = P(STAIR[0] + 3, 8.6);   // (off to the side: the marker does not stand over the portico)
  console.info('hospital: at', s.cx.toFixed(1), s.cz.toFixed(1), 'terrace', top.toFixed(2), 'stair', (top - foot).toFixed(2), 'ramp', (top - walkAt((r0 + r1) / 2)).toFixed(2), 'm');
  return { s, top, decks, bulbs, apron, lawns, plants, lot, spot, wake: { x: wake[0], z: wake[1], heading: lot.a },
    site: { kind: 'hero', hero: { ...h, id: HOSPITAL.id, look: 'cream' }, corner: P(0, 0), u, b, y: top, cx: s.cx, cz: s.cz } };
}

/** The paving in front of the wall (`quarter`: the look of the street's own pavement there, nmroads.js PAVINGS) and the lawns (the
 *  game's grass; grass.js adds its blades to them). */
export function buildHospitalGrounds(scene, plan, grass, quarter) {
  const { lot } = plan, look = { ...quarter, a: lot.a }, paving = sidewalkMaterial();   // (laid square to the kerb, as the pavement is)
  for (const q of plan.apron) {
    const g = paveBox(q.x0, q.z0, q.x1, q.z1, q.y - 0.6, q.y, look, lot.cx, lot.cz); if (!g) continue;
    const m = new THREE.Mesh(g.rotateY(lot.a).translate(lot.cx, 0, lot.cz), paving);
    m.receiveShadow = true; m.name = 'hospital paving'; scene.add(m);
  }
  const lawn = lawnMaterial();
  for (const L of plan.lawns) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L.hx * 2, L.hz * 2).rotateX(-Math.PI / 2), lawn);
    m.position.set(L.cx, L.y, L.cz); m.rotation.y = L.a; m.receiveShadow = true; m.name = 'hospital lawn'; scene.add(m);
    grass?.addLawn({ ...L });
  }
}
