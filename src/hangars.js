// The Almacenes del Puerto: five red-brick hangars round a walled yard, El Patio, in the middle of the Zona Industrial (after the user's
// photo of a row of gabled brick sheds with arched roller doors numbered over them). Three stand along the back of the yard, one down
// each side, their doors to the yard; a gateway in the front wall opens on the street. Through their open roller doors (on foot or at
// the wheel) each has a furnished inside of its own: a motor garage (building13), a sugar store (14), a rum bodega (15), a railway
// workshop (16), a boat shed (17). The streets of ruins close up round the yard on the other sides.
// Made by tools/buildings/hangar13.py and export13.py (the meshes, as hero buildings: herobuildings.js draws them; their solids and the
// yard's plan in hangarmodels.js). This puts the yard on its lot (nmworld.js findSite), levelled just above its highest ground, with a
// concrete foundation under it, the strip out to the pavement and a ramp at the gateway.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MODELS } from './herobuildings.js';
import { YARD } from './hangarmodels.js';

export { YARD };
const INSIDE = 0.3;      // a lamp inside a hangar, against a street lamp (s.bulbs below)
const RISER = 0.04;      // the ramp's steps at the gateway (metres): a car rolls up them

/**
 * The yard on the lot `s` (findSite: cx, cz, a, c, s, hw, hd; local +z towards the street) at the ground heights `hAt`. Returns the hero
 * sites (herobuildings.js buildHeroes: the yard and the five hangars), the decks (the ground under feet and wheels: the yard, the strip
 * and the ramp) and the foundation's boxes for buildYardGround; or null where the lot will not do.
 */
export function planYard(s, hAt) {
  const { YX, YY, GATE } = YARD, hx = YX / 2, hz = YY / 2;
  const toW = (lx, lz) => [s.cx + lx * s.c + lz * s.s, s.cz - lx * s.s + lz * s.c];
  const P = (x, y) => toW(x - hx, hz - y);                          // the yard's frame (x along the front, y back from it) to the world
  const D = ([dx, dy]) => [dx * s.c - dy * s.s, -dx * s.s - dy * s.c];   // (a direction in the yard to the world)
  const zWalk = hz + 1.5 + 0.08;                                     // (the pavement's outer edge: findSite leaves 1.5 m to it)
  let lo = Infinity, hi = -Infinity;
  for (let lx = -hx; lx <= hx + 0.01; lx += 3) for (let lz = -hz; lz <= zWalk + 0.01; lz += 3) {
    const h = hAt(...toW(lx, lz)); lo = Math.min(lo, h); if (lz <= hz) hi = Math.max(hi, h);
  }
  const gm = (GATE[0] + GATE[1]) / 2 - hx, walk = hAt(...toW(gm, zWalk + 0.4)) + 0.18;   // the pavement's top at the gateway
  const top = Math.max(hi + 0.04, walk + 0.02);
  s.y = top;
  // the strip between the front wall and the pavement: level with the yard either side of the gateway, a ramp in it
  const g0 = GATE[0] - hx, g1 = GATE[1] - hx, boxes = [[-hx + 0.04, -hz + 0.04, hx - 0.04, hz, top - 0.12]], decks = [];
  boxes.push([-hx, hz, g0, zWalk, top], [g1, hz, hx, zWalk, top]);
  const rise = top - walk, n = Math.max(0, Math.ceil(rise / RISER)), depth = (zWalk - hz) / Math.max(n, 1);
  for (let i = 1; i <= n; i++) {          // from the pavement up, a tread at a time
    const y = walk + (rise * i) / n, z1 = zWalk - depth * (i - 1), z0 = i === n ? hz : z1 - depth;
    boxes.push([g0, z0, g1, z1, y]); decks.push([g0, z0, g1, z1, y]);
  }
  if (!n) boxes.push([g0, hz, g1, zWalk, top]);
  const pad = ([x0, z0, x1, z1, y]) => { const [cx, cz] = toW((x0 + x1) / 2, (z0 + z1) / 2); return { pad: true, cx, cz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: s.a, c: s.c, s: s.s, y }; };
  // the hero sites: the yard (x along the front from its left end, depth back from it) and each hangar on its place in the yard
  const site = (id, [ox, oy], ax, dp) => {
    const h = MODELS[id]; if (!h) return null;
    const corner = P(ox, oy), u = D(ax), b = D(dp);
    const cx = corner[0] + (u[0] * h.LA + b[0] * h.LB) / 2, cz = corner[1] + (u[1] * h.LA + b[1] * h.LB) / 2;
    return { kind: 'hero', hero: { ...h, id, look: 'cream' }, corner, u, b, y: top, cx, cz };
  };
  const sites = [site(YARD.id, [0, 0], [1, 0], [0, 1]), ...Object.entries(YARD.place).map(([id, [o, ax, dp]]) => site(id, o, ax, dp))].filter(Boolean);
  if (sites.length < 6) console.warn('hangars: models missing,', sites.length, 'of 6');
  // the game's own cars where the models park them (main.js puts them there): the model's frame (x along u, y along b) to the world,
  // the heading of each nose (car.js: atan2 of its direction's x and z)
  s.cars = [];
  for (const st of sites) for (const [model, x, y, yaw, state, colors] of st.hero.cars || []) {
    const [u, b] = [st.u, st.b], dx = u[0] * Math.cos(yaw) + b[0] * Math.sin(yaw), dz = u[1] * Math.cos(yaw) + b[1] * Math.sin(yaw);
    s.cars.push({ model, state, colors, x: st.corner[0] + u[0] * x + b[0] * y, z: st.corner[1] + u[1] * x + b[1] * y, heading: Math.atan2(dx, dz) });
  }
  // the lamps' bulbs (the hangars' pendants and flood lights, the yard's poles and work lights) in the world: [x, z, y], as the street lamps'
  // (a pole's heads, a column's pair of lamps back to back, one bulb each: the game lights only the nearest few for real, so heads a
  // hand apart would take them all and leave the rest of the yard dark)
  s.bulbs = [];
  const near = [];
  for (const st of sites) for (const [x, y, z] of st.hero.lights || []) {
    const w = [st.corner[0] + st.u[0] * x + st.b[0] * y, st.corner[1] + st.u[1] * x + st.b[1] * y, st.y + z], inside = !st.hero.noMap;   // (noMap: the yard)
    const g = near.find(g => g.inside === inside && Math.hypot(g.p[0] / g.n - w[0], g.p[1] / g.n - w[1]) < 2.2 && Math.abs(g.p[2] / g.n - w[2]) < 2);
    if (g) { g.p[0] += w[0]; g.p[1] += w[1]; g.p[2] += w[2]; g.n++; } else near.push({ p: w, n: 1, inside });
  }
  // each [x, z, y, the floor under it, its strength]: high on a pole a flood lights the paving as a street lamp lights the street (light
  // falls off with the square of the height), and a pole's flood (a fitting of two heads or more) far brighter than a lantern. Not the
  // pairs of floods on the hangars' columns, 4 m up. And inside a hangar a lamp is a fraction of a street lamp: there are some twenty
  // of them in one hall, and the game's lamps light all round, through nothing, so at full strength they washed the walls and the roof
  // with light the shaded pendants and the floods, aimed down, never throw there (the pools on the floor are their own decals)
  for (const g of near) {
    const [x, z, y] = g.p.map(v => v / g.n), h = Math.max(1, y - top);
    s.bulbs.push([x, z, y, top, g.inside ? INSIDE : Math.min(3, Math.max(1, (h / 4.5) ** 2)) * (g.n > 1 && h > 6 ? 2.5 : 1)]);
  }
  console.info('hangars: the yard at', s.cx.toFixed(1), s.cz.toFixed(1), 'height', top.toFixed(2), 'gateway ramp', (top - walk).toFixed(2), 'm,', s.cars.length, 'cars,', s.bulbs.length, 'lamps');
  return { s, top, rise, sites, boxes, foot: Math.min(lo, top - 1.2) - 0.5,
    decks: [...decks.map(pad), pad([-hx, -hz, hx, hz + 0.01, top]), pad([-hx, hz, hx, zWalk, top])] };
}

/** The foundation under the yard and the strip and ramp out to the pavement: old concrete, darker where it is damp near the ground. */
export function buildYardGround(scene, plan, name = 'hangar yard ground', concrete = null) {   // (concrete: a map to lay on it, { diff, nor, mean, tile })
  const { s, boxes, foot } = plan, top = new THREE.Color('#77736b'), side = new THREE.Color('#6e6a62'), damp = side.clone().multiplyScalar(0.6), parts = [];
  for (const [x0, z0, x1, z1, y] of boxes) {
    const g = new THREE.BoxGeometry(x1 - x0, y - foot, z1 - z0).translate((x0 + x1) / 2, (y + foot) / 2, (z0 + z1) / 2);
    const p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      if (nr.getY(i) > 0.5) c.copy(top); else c.copy(side).lerp(damp, THREE.MathUtils.clamp((y - p.getY(i)) / 1.2, 0, 1));
      if (concrete) { const k = 1 / concrete.tile, up = nr.getY(i) > 0.5; uv.setXY(i, (Math.abs(nr.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) * k, (up ? p.getZ(i) : p.getY(i)) * k); }
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, ...(concrete && { map: concrete.diff, normalMap: concrete.nor, color: new THREE.Color().setScalar(1.45 / concrete.mean) }) }));
  m.position.set(s.cx, 0, s.cz); m.rotation.y = s.a; m.receiveShadow = true; m.castShadow = false;
  m.name = name; m.userData.at = [s.cx, s.cz];
  scene.add(m);
  return m;
}
