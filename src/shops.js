// The shops one can walk into: the two of Los Arcos (building06), the bodega and the watchmaker's. The rooms are modelled in the building
// (tools/buildings/building06.py); here are their walls and furniture to bump into, their floors to stand on, the way up to each door from
// the pavement (on a sloping street the floor lies above it: stone steps, walked as a ramp so nothing jumps), and a shut plank door in
// front of the shops that stay closed: where the street is too steep for the steps, where the hill behind comes up through the floor, or where
// the next building's back leans into the room (streetfronts.js lets the backs of a row overlap where the street bends).
//
// All in the building's own frame: x along the street from its left end, y back from the front, heights over the building's own (s.y).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Grid } from './world.js';
import { Culled } from './viewcull.js';

const FLOOR = 0.14, SILL = 0.32;            // the floor's height, and how far the doorstep stands out from the front
const RISER = 0.19, TREAD = 0.28, STEPS = 6;   // the steps: a riser at most, a tread's depth, and at most so many risers (reaching 1.72 m over the 3 m pavement)
const CLEAR = 0.8;                          // m: a passage narrower than this is closed (the player is 0.7 m wide and would shake between its sides)
const CEIL = 4.4, TRANSOM = 2.6;            // the underside of the ceiling's beams, and of the bar over a door
const DOOR = 0.2;                           // how far back from the front a shut door stands

/**
 * walls: solid to the top of the building. overhead: what one walks under, from this height up. rooms: each shop's door (its middle and width), its
 * floor [x0, x1, y0, y1], all it takes up (block: solid while the shop is shut), its things [x0, x1, y0, y1, height], and gaps: passages
 * [x0, x1, y0, y1, width, height, 'x' or 'y' (the way the width runs)] closed when the building is drawn so narrow or shallow that they are too tight.
 */
export const SHOPS = {
  building06: {
    depth: 6.8,
    walls: [[0, 16.8, 6.8, 12], [0, 0.42, 0, 6.8], [7.08, 7.52, 0, 6.8], [16.5, 16.8, 0, 6.8]],
    rooms: [
      { name: 'bodega', door: [1.75, 1.8], floor: [0.42, 7.08, 0.6, 6.8], block: [0.42, 7.08, 0, 6.8],
        front: [[0.42, 0.85], [2.65, 7.08]],
        things: [[0.42, 7.08, 6.42, 6.8, 3.5],                                    // the shelves
          [1.4, 6.42, 3.56, 4.2, 1.14],                                           // the counter
          [0.55, 1.19, 1.75, 2.25, 0.9], [5.65, 7.08, 1.4, 2.7, 0.9],             // the sacks
          [3.15, 4.0, 1.03, 1.47, 0.9], [4.0, 6.5, 0.6, 1.57, 1.1],               // a chair, the window display
          [0.42, 1.78, 5.74, 6.42, 1.0], [2.64, 3.0, 4.2, 4.7, 0.8],              // the barrels, the stool
          [4.08, 4.56, 5.55, 6.42, 1.0], [5.15, 7.08, 4.95, 6.42, 0.9]],          // the ladder, the crates
        gaps: [[0.42, 1.4, 3.56, 4.2, 0.98, 1.14, 'x'], [6.42, 7.08, 3.56, 4.2, 0, 1.14, 'x'], [5.65, 7.08, 2.7, 3.56, 0, 0.9, 'y'],
          [5.15, 7.08, 4.2, 4.95, 0, 0.9, 'y'], [4.08, 5.15, 4.2, 5.55, 1.35, 1.0, 'y'], [2.64, 4.08, 4.7, 6.42, 1.72, 0.9, 'y']] },
      { name: 'watchmaker', door: [8.95, 1.9], floor: [7.52, 16.5, 0.6, 6.8], block: [7.52, 16.5, 0, 6.8],
        front: [[7.52, 8.0], [9.9, 16.5]],
        // the cross wall either side of the arch into the workshop; the counter runs across in front of it, from wall to wall with the two tall clocks
        things: [[7.52, 11.36, 4.3, 4.65, 4.4], [13.86, 16.5, 4.3, 4.65, 4.4],
          [7.52, 16.5, 3.27, 3.83, 1.1], [7.52, 8.12, 3.78, 4.3, 2.2], [15.77, 16.5, 3.72, 4.3, 2.35],
          [11.17, 12.73, 0.6, 1.88, 1.1], [13.97, 15.53, 0.6, 1.88, 1.1],         // the display cases, to the front wall
          [9.78, 10.22, 2.43, 2.87, 0.9], [15.53, 16.5, 0.6, 1.4, 0.9]],          // the chairs
        gaps: [[9.78, 10.22, 2.87, 3.27, 0, 0.9, 'y'], [11.17, 12.73, 1.88, 3.27, 1.39, 1.1, 'y'], [13.97, 15.53, 1.88, 3.27, 1.39, 1.1, 'y']] },
    ],
  },
};

// ---- the floors, for the ground hook (nmworld.js deckAt): a grid of their own, asked for every foot and wheel
const floors = new Grid(16), stoops = new Grid(16), shopSquare = new Uint8Array(256 * 256);   // (squares of 16 m, 2 km each way from the middle; outside it the grid is asked)
/** The height of the shop floor, the doorstep or the steps at (x, z); null anywhere else. */
export function shopFloor(x, z) {
  // (asked thousands of times a frame, nearly always far from any shop: the squares of the grid that hold a floor are marked in a flat table)
  const u = Math.floor(x / 16) + 128, v = Math.floor(z / 16) + 128; if (u >= 0 && u < 256 && v >= 0 && v < 256 && !shopSquare[v * 256 + u]) return null;
  const f = floors.pointIn(x, z); if (!f) return null;
  return f.run ? f.y0 + (f.y - f.y0) * upSteps(f, x, z) : f.y;
}
const upSteps = (f, x, z) => Math.max(0, Math.min(1, ((x - f.ox) * f.bx + (z - f.oz) * f.bz) / f.run));   // (the steps: from the pavement, 0, up to the doorstep, 1)
/** How far what is drawn there lies above shopFloor: nothing, but at the foot of the steps still the pavement's own height over the land, so that stepping onto them is no jump. */
export function shopLift(x, z) {
  const f = floors.pointIn(x, z); return f?.run ? f.lift * (1 - upSteps(f, x, z)) : 0;
}
/** A room of a building that stands on its own lot (the gun shop: armeria.js), under a roof as the shops are. site: its corner and the way its front (u) and its depth (b) run; at the height y. */
export function addRoom({ corner, u, b }, [x0, x1, y0, y1], y) {
  const x = (x0 + x1) / 2, d = (y0 + y1) / 2, cx = corner[0] + u[0] * x + b[0] * d, cz = corner[1] + u[1] * x + b[1] * d;
  floors.add({ cx, cz, hx: (x1 - x0) / 2, hz: (y1 - y0) / 2, a: -Math.atan2(u[1], u[0]), h: 0, y, room: true });
  markSquares(cx, cz, Math.hypot(x1 - x0, y1 - y0) / 2);
}
/** Marks the squares of the flat table that a floor within `r` of (x, z) can lie in. */
function markSquares(x, z, r) {
  for (let i = Math.floor((x - r) / 16) + 128; i <= Math.floor((x + r) / 16) + 128; i++) for (let j = Math.floor((z - r) / 16) + 128; j <= Math.floor((z + r) / 16) + 128; j++) if (i >= 0 && i < 256 && j >= 0 && j < 256) shopSquare[j * 256 + i] = 1;
}
/** Is (x, z) under a shop's roof? */
export function inShop(x, z) { return !!floors.pointIn(x, z)?.room; }
/** The people walking by along the wall swing out round a door's steps and back in again: writes where one at (x, z) goes instead into `out`, or returns false. */
export function roundSteps(x, z, out) {
  const s = stoops.pointIn(x, z); if (!s) return false;
  const dx = x - s.cx, dz = z - s.cz, off = -(dx * s.bx + dz * s.bz), along = Math.abs(dx * s.bz - dz * s.bx);
  const t = Math.max(0, Math.min(1, (s.wide - along) / (s.wide - s.flat))), want = s.reach * t * t * (3 - 2 * t);
  if (off >= want || off < -0.2) return false;
  out[0] = x - s.bx * (want - off); out[1] = z - s.bz * (want - off); return true;
}

const plans = [];   // (what buildShopfronts draws)
export const shopStats = { open: 0, shut: 0, list: [] };

/**
 * One building's shops. `at(x, y)`: its frame to the world, `y`: its height, k and kz: how much it is drawn out along and back from the street,
 * hAt: the height of the land, `walk`: how far the pavement is drawn above it, `built(x, z)`: is another building there? Returns { boxes: [[x0, x1, y0, y1, height or null]], air: [[x0, x1, y0, y1, from]],
 * low: [...] } for herobuildings.js to make solid: `air` is over one's head (only shots, the camera, cars and helicopters meet it).
 */
export function openShops(id, { at, y, k, kz, b, hAt, walk, built }) {
  const S = SHOPS[id]; if (!S) return null;
  const boxes = [...S.walls], air = [], low = [], top = y + FLOOR;
  for (const R of S.rooms) {
    const [cx, w] = R.door, half = w / 2 + 0.1, [fx0, fx1, fy0, fy1] = R.floor;
    // how far down the pavement is, where the steps would end; how high the land comes under the floor
    let n = 1, reach = SILL / kz + 0.3 / kz, foot = top, rise = 0;
    for (let i = 0; i < 4; i++) {
      foot = hAt(...at(cx, -reach)) + walk; rise = top - foot;
      n = Math.max(1, Math.ceil(rise / RISER)); reach = (SILL + Math.max(0.3, (n - 1) * TREAD)) / kz;
    }
    let land = -Infinity;
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) land = Math.max(land, hAt(...at(fx0 + ((fx1 - fx0) * i) / 6, 0.3 + ((fy1 - 0.3) * j) / 6)));
    let into = false;     // (round the ends and the back of the room, as far as one sees)
    for (let i = 0; i <= 20 && !into; i++) into = built(...at(fx0 + 0.03, 0.2 + i * 0.31)) || built(...at(fx1 - 0.03, 0.2 + i * 0.31)) || built(...at(fx0 + ((fx1 - fx0) * i) / 20, 6.4));
    const open = n <= STEPS && rise > -0.05 && land < top + 0.05 && !into, door = at(cx, 0), c = at(cx + 1, 0), u = [(c[0] - door[0]) / k, (c[1] - door[1]) / k];
    shopStats[open ? 'open' : 'shut']++;
    shopStats.list.push({ id, name: R.name, open, door, out: [-b[0], -b[1]], at, k, kz, rise, n, y, land: land - top, into });
    if (!open) { boxes.push(R.block); plans.push({ kind: 'door', p: door, u, b, y: top, w: (w - 0.18) * k }); continue; }
    for (const [x0, x1] of R.front) boxes.push([x0, x1, 0, 0.6]);
    air.push([cx - w / 2, cx + w / 2, 0, 0.6, TRANSOM], [fx0, fx1, 0.6, S.depth, CEIL]);
    for (const t of R.things) low.push(t);
    for (const [x0, x1, y0, y1, gap, h, way] of R.gaps) if (gap * (way === 'x' ? k : kz) < CLEAR) low.push([x0, x1, y0, y1, h]);
    // ---- underfoot: the room, the doorway with the doorstep, the steps
    const sill = SILL / kz, run = (reach - sill) * kz, pad = (x0, x1, y0, y1, more) => {
      const [px, pz] = at((x0 + x1) / 2, (y0 + y1) / 2);
      floors.add({ cx: px, cz: pz, hx: ((x1 - x0) / 2) * k, hz: ((y1 - y0) / 2) * kz, a: -Math.atan2(u[1], u[0]), h: 0, y: top, ...more });
      markSquares(px, pz, Math.hypot(((x1 - x0) / 2) * k, ((y1 - y0) / 2) * kz));
    };
    pad(fx0, fx1, fy0, fy1, { room: true });
    pad(cx - w / 2, cx + w / 2, 0, fy0 + 0.02, { room: true });
    pad(cx - half, cx + half, -sill, 0.02);
    const o = at(cx, -reach);
    pad(cx - half, cx + half, -reach, -sill + 0.01, { run, y0: foot - walk, lift: walk, ox: o[0], oz: o[1], bx: b[0], bz: b[1] });
    if (rise > 0.3) {   // more than one step: up and down by the front only, and nothing on wheels
      const t = 0.08 / k;
      for (const sx of [cx - half, cx + half - t]) low.push([sx, sx + t, -reach + TREAD / kz, 0, 0.1]);
      air.push([cx - half, cx + half, -reach, 0, 0.05, 0.1]);
      const flat = half * k + 0.4;
      stoops.add({ cx: door[0], cz: door[1], hx: flat + 2.2, hz: 2.4, a: -Math.atan2(u[1], u[0]), h: 0, bx: b[0], bz: b[1], reach: reach * kz + 0.35, flat, wide: flat + 2.2 });
    }
    if (n > 1) plans.push({ kind: 'steps', n, p: door, u, b, y: foot, rise: rise * ((n - 1) / n), w: half * 2 * k });
  }
  return { boxes, air, low };
}

// ================================================================ what is drawn: the steps, the shut doors
const paint = (g, r, gr, b) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.set([r, gr, b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
/** A box with the stone's 2 m map laid on every face in metres (`s`: where on the map it starts). */
function block(x0, x1, y0, y1, z0, z1, s = 0) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), p = g.attributes.position, m = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i);
    if (Math.abs(m.getY(i)) > 0.5) uv.setXY(i, X / 2 + s, Z / 2 + s); else if (Math.abs(m.getX(i)) > 0.5) uv.setXY(i, Z / 2 + s, Y / 2 + s); else uv.setXY(i, X / 2 + s, Y / 2 + s);
  }
  return g;
}
/** The steps under a doorstep 1 m wide: n - 1 treads of worn stone, each with a nosing; z out from the wall, the top one level with the doorstep's foot. */
function stepsGeometry(n, h) {
  const parts = [];
  for (let i = 0; i < n - 1; i++) {      // (i: from the top one down)
    const top = h * (n - 1 - i), z1 = SILL + (i + 1) * TREAD, tone = 0.94 + 0.1 * ((i * 7 + n * 3) % 5) / 5;
    parts.push(paint(block(-0.5, 0.5, -0.7, top - 0.055, 0, z1 - 0.03, i * 0.37), 0.36 * tone, 0.3 * tone, 0.21 * tone));
    parts.push(paint(block(-0.505, 0.505, top - 0.055, top, i ? 0 : 0.02, z1, i * 0.53 + 0.2), 0.47 * tone, 0.41 * tone, 0.31 * tone));
  }
  return mergeGeometries(parts);
}
/** A shut door of upright planks on two battens, 1 m wide and as high as the door's opening, with an iron latch. */
function doorGeometry() {
  const parts = [], H = TRANSOM - FLOOR + 0.02, N = 8;
  for (let i = 0; i < N; i++) {
    const t = 0.82 + 0.3 * ((i * 5 + 2) % 7) / 7;
    parts.push(paint(block(-0.5 + i / N + 0.004, -0.5 + (i + 1) / N - 0.004, 0.02, H, -0.02, 0.02 + 0.004 * (i % 2)), 0.105 * t, 0.058 * t, 0.03 * t));
  }
  parts.push(paint(block(-0.5, 0.5, 0, H, -0.03, -0.015), 0.012, 0.008, 0.006));
  for (const y of [0.32, H / 2, H - 0.42]) parts.push(paint(block(-0.485, 0.485, y, y + 0.15, 0.02, 0.055), 0.085, 0.046, 0.024));
  parts.push(paint(block(-0.004, 0.004, 0.02, H, 0.022, 0.03), 0.01, 0.008, 0.006));
  parts.push(paint(block(-0.09, 0.11, 1.02, 1.07, 0.03, 0.05), 0.02, 0.02, 0.022), paint(block(0.05, 0.1, 0.94, 1.04, 0.05, 0.075), 0.03, 0.028, 0.026));
  return mergeGeometries(parts);
}

let sets = null;
/** Draws the steps and the shut doors of every shop planned so far. `stone`: the dressed stone's material (herobuildings.js). */
export function buildShopfronts(root, stone) {
  const X = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(), M = new THREE.Matrix4(), S = new THREE.Vector3();
  const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }); wood.name = 'shop door';
  sets = [];
  const make = (geometry, material, list, place, name) => {
    if (!list.length) return;
    const m = new THREE.InstancedMesh(geometry, material, list.length); m.name = name; m.castShadow = m.receiveShadow = true; m.frustumCulled = false;
    const balls = list.map((q, i) => {
      Z.set(-q.b[0], 0, -q.b[1]); X.crossVectors(Y, Z).normalize();        // (out from the wall; the width to the side that keeps it right-handed)
      const [x, y, z] = place(q); m.setMatrixAt(i, M.makeBasis(X, Y, Z).scale(S.set(q.w, q.kind === 'steps' ? q.rise / ((q.n - 1) * RISER) : 1, 1)).setPosition(x, y, z));
      return [x + Z.x * 0.6, y + 1, z + Z.z * 0.6, 2.4, 3];
    });
    root.add(m); sets.push(new Culled([m], balls));
  };
  for (let n = 2; n <= STEPS; n++) make(stepsGeometry(n, RISER), stone, plans.filter((q) => q.kind === 'steps' && q.n === n), (q) => [q.p[0], q.y, q.p[1]], 'shop steps ' + n);
  make(doorGeometry(), wood, plans.filter((q) => q.kind === 'door'), (q) => [q.p[0] + q.b[0] * DOOR, q.y, q.p[1] + q.b[1] * DOOR], 'shop door');
  plans.length = 0;
  console.info(`shops: ${shopStats.open} open, ${shopStats.shut} shut`);
}
/** Each frame: only the ones in view and near. */
export function updateShopfronts(cam, view) {
  if (!sets) return;
  const p = cam.position, near = { caster: (x, y, z, r, h) => (x - p.x) ** 2 + (z - p.z) ** 2 < 32400 && view.caster(x, y, z, r, h) };
  for (const s of sets) s.cull(near, -1);
}
