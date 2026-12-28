// Cars that break. What a crash does to a car was worked out beforehand in Blender (tools/vehicles/crash): for each model, its body shell driven into a wall nose first and
// tail first and struck in each flank by another car, and each of its windows broken into shards that fall over the car and onto the road by Blender's rigid body simulation. Here:
//   - dents: how deep each strip of the car is crushed is worked out as it crashes (physics/structure.js, contact.js); the simulated crashes give the crumpled shape that depth has (physics/deform.js),
//     and the car's own meshes are bent by it, once per change: copies of their positions and normals, for that car alone. Nothing is added to a frame or to the shadows.
//   - what is fixed to the crushed metal gives: lamps, bumpers, the bonnet, doors, wheels (physics/stages.js says when, physics/parts.js how they come away).
//   - glass: a window's glass is taken out of the car's mesh and its shards, at the same spot, are played along the paths Blender gave them, 15 pictures a second, blended.
//     Those that end up on the road keep the car's speed from the moment it broke and stay behind; the rest lie on the car. A windscreen is laminated: it crazes first.
//   - lamps on a side that has been stove in are dark.
// Bullets, fists, boots and blades (carhits.js) do their part here as well: each leaves a mark where it landed (physics/marks.js), and what it has done to a window, a lamp or a panel adds up.
// assets/cars/crash.bin.gz (0.9 MB) is fetched after the game has started; until it is there cars crash without marks.
import * as THREE from 'three';
import { engineBay, fetchEngine, prepare } from './physics/engines.js';
import { surface } from './fx.js';
import { FRONT, REAR, LEFT, RIGHT, Structure } from './physics/structure.js';
import { GRID, synthetic, compose, bender, folds, stiff, push, bendInto, movedAt, scarred } from './physics/deform.js';
import { RULES, partState, lampsOf, wheelsOf, stagesOf } from './physics/stages.js';
import { KIND, Marks, restOf, starred } from './physics/marks.js';
import { sortShape } from './physics/hits.js';
import { PARTS, partition, lift, bay, Loose, throwWheel, twoSided } from './physics/parts.js';

const ALIAS = { police: 'sedan' };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
let DATA = null, loading = null;

/** Reads the packed file (tools/vehicles/crash/pack.py): { grid, cars: { model: { lo, hi, dents: [side * 2 + step], windows } } }. */
export function parseCrash(buf) {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n, U = new Uint8Array(buf), S = new Int8Array(buf);
  const words = (at, count) => { const o = new Int16Array(count); for (let i = 0; i < count; i++) o[i] = U[base + at + i] | (U[base + at + count + i] << 8); return o; };
  const [nx, ny, nz] = head.grid, N = nx * ny * nz;
  for (const car of Object.values(head.cars)) {
    car.dents = car.dents.map(([at, scale]) => ({ scale, q: S.subarray(base + at, base + at + N * 3) }));
    for (const w of Object.values(car.windows)) {
      const X = words(w.X, w.n * w.frames * 3), P = new Float32Array(X.length);
      for (let s = 0, i = 0; s < w.n; s++) for (let f = 0; f < w.frames; f++) for (let a = 0; a < 3; a++, i++) P[i] = X[i] * 0.0005 + (f ? P[i - 3] : 0);
      const Q = S.subarray(base + w.Q, base + w.Q + w.n * w.frames * 4), V = words(w.V, w.verts * 3), B = (at, c) => U.subarray(base + at, base + at + c);
      Object.assign(w, { P, Q4: Q, shape: V, nv: B(w.nv, w.n), nf: B(w.nf, w.n), tri: B(w.F, w.tris * 3), falls: Uint8Array.from({ length: w.n }, (_, s) => (P[(s * w.frames + w.frames - 1) * 3 + 1] < 0.12 ? 1 : 0)) });
    }
  }
  return head;
}
export function loadCrash() {
  return (loading ??= fetch(new URL('../assets/cars/crash.bin.gz', import.meta.url)).then(async (r) => {
    if (!r.ok) throw new Error(r.status);
    let b = await r.arrayBuffer(); const h = new Uint8Array(b, 0, 2);
    if (h[0] === 0x1f && h[1] === 0x8b) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();   // (some servers unpack it on the way)
    DATA = parseCrash(b); warm(); return DATA;
  }).catch((e) => { console.warn('crash data:', e); return null; }));
}

const floats = (a) => { if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) return a.array; const o = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { o[i * 3] = a.getX(i); o[i * 3 + 1] = a.getY(i); o[i * 3 + 2] = a.getZ(i); } return o; };

// ---------------------------------------------------------------- shards
let shardMat = null;
/** The shards' one material: clear faces, bright edges (the opacity is in the vertices). Built with the wreck's programs while the game loads (carkit.js looseMeshes). */
export function shardMaterial() { return (shardMat ??= starred(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.2, depthWrite: false }))); }
/** What a mesh of shards needs besides its places: the colours, white at the broken edge. Only for the look of the programs too: any geometry with these will do. */
export function shardProbe() { const g = new THREE.BoxGeometry(0.01, 0.01, 0.01); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(24 * 4).fill(0.5), 4)); return new THREE.Mesh(g, shardMaterial()); }

const THICK = 0.0045, ROAD_LIFE = 45, CAR_LIFE = 16, MOST = 14;
/** What every such mesh of a window shares, made the first time: { list: which vertices are each shard's, local, localN: them about its middle, colors, index }. */
function cut(w, falls) {
  const list = [], start = []; let v0 = 0, t0 = 0, nv = 0, nt = 0;
  for (let s = 0; s < w.n; s++) { start.push([v0, t0]); v0 += w.nv[s]; t0 += w.nf[s]; }
  for (let s = 0; s < w.n; s++) if (falls === null || !!w.falls[s] === falls) {
    const [a, b] = start[s], F = w.tri.subarray(b * 3, (b + w.nf[s]) * 3), edges = new Set(); for (let i = 0; i < F.length; i += 3) for (let e = 0; e < 3; e++) edges.add(F[i + e] * 256 + F[i + (e + 1) % 3]);
    const rim = [...edges].filter((k) => !edges.has((k & 255) * 256 + (k >> 8))).map((k) => [k >> 8, k & 255]);
    list.push({ s, a, F, rim, v: nv, n: w.nv[s] }); nv += w.nv[s] * 2 + rim.length * 4; nt += w.nf[s] * 2 + rim.length * 2;
  }
  const local = new Float32Array(nv * 3), localN = new Float32Array(nv * 3), col = new Float32Array(nv * 4), I = nv > 65535 ? new Uint32Array(nt * 3) : new Uint16Array(nt * 3), [nx, ny, nz] = w.normal; let ix = 0;
  const put = (v, x, y, z, a, b, c, edge) => { local.set([x, y, z], v * 3); localN.set([a, b, c], v * 3); col.set(edge ? [0.86, 1, 0.96, 0.85] : [0.55, 0.72, 0.68, 0.34], v * 4); };
  for (const k of list) {
    const at = (i, d) => [0, 1, 2].map((c) => w.shape[(k.a + i) * 3 + c] * 1e-4 - w.normal[c] * d);
    for (let i = 0; i < k.n; i++) { put(k.v + i, ...at(i, 0), nx, ny, nz, false); put(k.v + k.n + i, ...at(i, THICK), -nx, -ny, -nz, false); }
    for (let i = 0; i < k.F.length; i += 3) { I.set([k.F[i] + k.v, k.F[i + 1] + k.v, k.F[i + 2] + k.v, k.F[i] + k.v + k.n, k.F[i + 2] + k.v + k.n, k.F[i + 1] + k.v + k.n], ix); ix += 6; }
    let v = k.v + k.n * 2;
    for (const [a, b] of k.rim) {
      const p = at(a, 0), q = at(b, 0), d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], m = [d[1] * nz - d[2] * ny, d[2] * nx - d[0] * nz, d[0] * ny - d[1] * nx], l = Math.hypot(...m) || 1;
      put(v, ...p, m[0] / l, m[1] / l, m[2] / l, true); put(v + 1, ...q, m[0] / l, m[1] / l, m[2] / l, true); put(v + 2, ...at(a, THICK), m[0] / l, m[1] / l, m[2] / l, true); put(v + 3, ...at(b, THICK), m[0] / l, m[1] / l, m[2] / l, true);
      I.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], ix); ix += 6; v += 4;
    }
    k.total = v - k.v;
  }
  return { nv, list, local, localN, colors: new THREE.BufferAttribute(col, 4), index: new THREE.BufferAttribute(I, 1) };
}
/** The shards of one window that go the same way (`falls`: to the road; else they stay on the car): one mesh, moved here. */
class Shards {
  constructor(w, falls) {
    const c = ((w.cuts ??= {})[falls] ??= cut(w, falls)), nv = c.nv; this.w = w; this.list = c.list; this.local = c.local; this.localN = c.localN;
    const g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage); this.nor = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('color', c.colors); g.setIndex(c.index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 6);
    this.mesh = new THREE.Mesh(g, shardMaterial()); this.mesh.name = 'glass shards'; this.mesh.renderOrder = 2; this.pose(0);
  }
  /** `t` seconds after it broke; `size` lets them dwindle at the end; `craze` tilts each a little in its place: a window that has cracked and not fallen. */
  pose(t, size = 1, craze = 0) {
    const w = this.w, L = w.frames - 1, f = Math.min(L, t * 15), i = Math.min(L - 1, f | 0), k = f - i, P = this.pos.array, N = this.nor.array, A = this.local, B = this.localN;
    for (const { s, v, total } of this.list) {
      const p = (s * w.frames + i) * 3, q = (s * w.frames + i) * 4, X = w.P, Q = w.Q4;
      const x = X[p] + (X[p + 3] - X[p]) * k, y = X[p + 1] + (X[p + 4] - X[p + 1]) * k, z = X[p + 2] + (X[p + 5] - X[p + 2]) * k;
      let a = Q[q] + (Q[q + 4] - Q[q]) * k, b = Q[q + 1] + (Q[q + 5] - Q[q + 1]) * k, c = Q[q + 2] + (Q[q + 6] - Q[q + 2]) * k, d = Q[q + 3] + (Q[q + 7] - Q[q + 3]) * k;
      if (craze) { a += Math.sin(s * 12.9) * craze; b += Math.sin(s * 7.3) * craze; c += Math.sin(s * 4.7) * craze; }
      const l = 1 / (Math.hypot(a, b, c, d) || 1); a *= l; b *= l; c *= l; d *= l;
      const m0 = 1 - 2 * (b * b + c * c), m1 = 2 * (a * b - c * d), m2 = 2 * (a * c + b * d), m3 = 2 * (a * b + c * d), m4 = 1 - 2 * (a * a + c * c), m5 = 2 * (b * c - a * d), m6 = 2 * (a * c - b * d), m7 = 2 * (b * c + a * d), m8 = 1 - 2 * (a * a + b * b);
      for (let o = v * 3, e = (v + total) * 3; o < e; o += 3) {
        const r = A[o] * size, g = A[o + 1] * size, h = A[o + 2] * size, u = B[o], j = B[o + 1], n = B[o + 2];
        P[o] = x + m0 * r + m1 * g + m2 * h; P[o + 1] = y + m3 * r + m4 * g + m5 * h; P[o + 2] = z + m6 * r + m7 * g + m8 * h;
        N[o] = m0 * u + m1 * j + m2 * n; N[o + 1] = m3 * u + m4 * j + m5 * n; N[o + 2] = m6 * u + m7 * j + m8 * n;
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }
  /** It is crazed, not fallen: the holes in it stay where they are. */
  dress(marks) { const c = this.w.cuts[null], g = this.mesh.geometry; if (!c.rest) { const o = new Shards(this.w, null); c.rest = new THREE.BufferAttribute(o.pos.array.slice(), 3); o.free(); } g.setAttribute('rest', c.rest); g.setAttribute('hurt', marks.attr); }
  free() { this.mesh.removeFromParent(); const g = this.mesh.geometry; g.deleteAttribute('color'); g.deleteAttribute('rest'); g.deleteAttribute('hurt'); g.setIndex(null); g.dispose(); }   // (not what it shares)
}

/** Gets the first crash ready while nothing else is going on, a car at a time: its shards cut, and the bending run once on made-up metal, so that the browser has compiled it. */
function warm() {
  const cars = Object.entries(DATA.cars), idle = globalThis.requestIdleCallback ?? ((f) => setTimeout(f, 200)), n = 1500, F = new Float32Array(GRID[0] * GRID[1] * GRID[2] * 3), P = new Float32Array(n * 3), N = new Float32Array(n * 3).fill(0.577);
  const next = () => {
    const got = cars.pop(); if (!got) return; const c = got[1];
    for (const w of Object.values(c.windows)) for (const f of [true, false]) (w.cuts ??= {})[f] ??= cut(w, f);
    for (let i = 0; i < P.length; i++) P[i] = c.lo[i % 3] + Math.random() * (c.hi[i % 3] - c.lo[i % 3]);
    const S = new Structure({ len: 5.4, wid: 2, mass: 1600 }, 'sedan'); for (const f of S.faces) for (let i = 0; i < f.n; i++) f.crush(i, 0.3); S.crushRoof(1, 1, 0.1);
    compose(c, c.lo, c.hi, S, F, { z0: -1, z1: 0.7, belt: 1, top: 1.5, hx: 0.75 }); bendInto(folds(bender(F, c.lo, c.hi), c.lo, c.hi, 7), P, N, new Float32Array(n * 3), new Float32Array(n * 3), [0, 0, 0], new Float32Array(n), new Uint8Array(n).fill(1), S);
    idle(next);
  };
  idle(next);
}

// ---------------------------------------------------------------- one car's damage
const WHO = new WeakMap();   // a piece of glass as it was made (shared by every car of the model) -> which window each of its triangles is in
const STIFF = new WeakMap();   // (a mesh -> its hard parts: deform.js stiff())
const falling = [], queue = new Set(), M = new THREE.Matrix4(), V = new THREE.Vector3(), PUSH = [0, 0, 0], BENT = [0, 0, 0, 0];
const marked = new Set(), unseen = (m) => !m.owner || m.owner.car.offView, TOUGH = { hood: 900, trunk: 800, bumper: 520, grille: 420, mirror: 60, door: 620, exhaust: 160 };
let clock = 0, bends = 0, bendMs = 0, glassAt = null, tornAt = null;
/** `fn(level, x, z)` is told when glass breaks (main.js: the sound). */
export function onGlass(fn) { glassAt = fn; }
/** `fn(what, car, x, y, z)`: a lamp broken, a panel sprung or torn off, a wheel gone, a radiator burst, in the world (physics/crashfx.js). */
export function onTorn(fn) { tornAt = fn; }
const PANES = { left: LEFT, right: RIGHT };

/**
 * What crashes have done to one car (the Vehicle Damage Manager). How deep the metal is crushed is the structure's business (car.frame, physics/structure.js), and it only ever goes deeper; here
 * is what follows: the bent meshes (physics/deform.js), broken windows and lamps, panels loose or gone (physics/parts.js), wheels bent or torn off, a burst radiator, a dead engine.
 */
export class Damage {
  /** The damage of `car`, or null where there is nothing to work it out from (bikes, the simulated crashes not here yet). */
  static of(car) {
    if (car.damage) return car.damage; if (car.spec.bike || (car.wreck && !DATA?.cars[ALIAS[car.model] || car.model])) return null;
    const d = DATA?.cars[ALIAS[car.model] || car.model]; if (!d && (!DATA || PARTS[car.model]?.hood)) return null;
    return (car.damage = new Damage(car, d || synthetic(car.spec, TOPS[car.model] || 1.75)));
  }
  constructor(car, data) {
    this.car = car; this.data = data; this.windows = data.windows; this.defs = PARTS[car.model] || {}; this.state = {}; this.loose = new Map(); this.lamps = [false, false, false, false]; this.torn = [false, false, false, false]; this.leak = false;
    this.marks = null; this.harm = {}; this.touched = false;   // (what weapons have left on it; how much each window and panel has had from them; is there anything to be seen of it all?)
    this.gone = new Map(); this.shots = {}; this.pieces = []; this.F = null; this.rev = 0; this.at = -1; this.depth = 0; this.since = 0; this.luck = {}; for (const n of Object.keys(RULES)) this.luck[n] = 0.8 + Math.random() * 0.45; this.seed = 1 + Math.floor(Math.random() * 2e9); this.glassK = 0.85 + Math.random() * 0.4;
    const s = car.spec, big = !data.windows.windscreen, top = Math.min(data.hi[1], TOPS[car.model] || 1.6); this.cabin = { z0: big ? -s.len * 0.3 : -1.05, z1: big ? s.len * 0.25 : 0.72, belt: big ? top * 0.6 : 1.0, top, hx: s.wid * 0.38 };
    if (car.fusion) car.fusion.onSplit = () => { this.gather(); this.bend(true); };
    car.interior?.hold(() => { this.gather(); this.rev++; this.bend(true); });   // (its seats, dashboard and linings go with the metal: interiors.js)
    this.gather(); fetchEngine(car.model);
  }
  /** The meshes that bend, each with its shape as it was made and where it stands on the car. (The wheels, the steering wheel and the driver are left alone.) */
  gather() {
    const car = this.car, lod = car.body.children.find((o) => o.isLOD && o.levels.length), had = new Map(this.pieces.map((p) => [p.mesh, p])), out = [], boxes = Object.fromEntries(Object.entries(this.defs).filter(([, d]) => d.box)), any = Object.keys(boxes).length > 0;
    const skip = new Set([car.helm?.pivot, car.seat, ...car.squash]);
    const walk = (o, m, far, door) => {
      if (skip.has(o) || o.isSprite || o.name === 'glass shards' || o.name.startsWith('loose ') || o.isInstancedMesh) return;
      const isDoor = o === car.door?.pivot, own = isDoor ? m.clone().multiply(M.makeTranslation(o.position.x, o.position.y, o.position.z)) : (had.get(o)?.baked && had.get(o).bent ? 0 : o.updateMatrix(), m.clone().multiply(o.matrix));   // (the door as if it were shut. A piece laid out in the car's frame, put(), has its place already: its own would have it somewhere else)
      if (o.isMesh) out.push(had.get(o) || this.piece(o, own, far, door || isDoor, any ? boxes : null));
      for (const c of o.children) walk(c, own, far, door || isDoor);
    };
    const I = new THREE.Matrix4();
    if (lod) { for (const c of lod.levels[0].object.children) walk(c, I, false, false); for (const c of lod.levels[1].object.children) walk(c, I, true, false); } else for (const c of car.body.children) walk(c, I, false, false);
    for (const c of car.body.children) if (!c.isLOD && lod) walk(c, I, false, false);          // (what is bolted on beside the body: a light bar, a push bar)
    for (const p of this.pieces) if (!out.some((q) => q.mesh === p.mesh)) out.push(p);   // (one taken off for now, carfuse.js split: it may come back)
    this.pieces = out;
  }
  piece(o, own, far, door, boxes) {
    const mat = Array.isArray(o.material) ? o.material[0] : o.material, p = { mesh: o, orig: o.geometry, src: o.geometry, far, m: own, door, glass: mat.transparent && mat.opacity < 0.9, tag: null }, e = own.elements; p.plain = Math.abs(e[0] - 1) + Math.abs(e[5] - 1) + Math.abs(e[10] - 1) < 1e-4;
    for (const [name, d] of Object.entries(this.defs)) if (d.names?.test(o.name) && (!d.side || Math.sign(e[12] || o.geometry.attributes.position.getX(0)) === d.side)) p.tag = name;
    if (o.userData.cabin) { const names = Object.keys(this.defs).filter((n) => n.startsWith('doorR') && this.defs[n].box); p.cab = true; if (o.userData.axis) p.plain = false; else if (!door && names.length) p.names = ['', ...names]; p.full = p.src.index.array; p.part = null; p.names ??= null; return p; }
    if (!p.plain && !p.tag && !far && this.data.made && o.children.length === 0) { // built up of many small meshes, each in a frame of its own (the trucks, the simply built cars): laid out in the car's frame, in sheets small enough to fold
      o.updateMatrix(); p.src = sheets(o.geometry, own); p.baked = new THREE.Matrix4().copy(own).multiply(M.copy(o.matrix).invert()).invert(); p.m = new THREE.Matrix4(); p.plain = true;
    }
    if (boxes && p.plain && !p.glass && !door && !p.baked) p.src = partition(o.geometry, far ? { ...boxes, ...this.wheelBoxes() } : boxes, own, mat, `${this.car.model}|${far}`);
    p.full = p.src.index?.array || Uint32Array.from({ length: p.src.attributes.position.count }, (_, i) => i); p.part = p.src.userData.part || null; p.names = p.src.userData.names || null;
    const kit = p.src.attributes.kit?.array, n = p.src.attributes.position.count, painted = mat.isMeshPhysicalMaterial || mat.name === 'paint' || (p.baked && mat.metalness < 0.3); if (!p.glass && painted) { p.paint = new Uint8Array(n).fill(1); if (kit) for (let i = 0; i < n; i++) p.paint[i] = far ? 1 : kit[i] < 2 ? 1 : 0; if (!mat.isMeshPhysicalMaterial) scarred(mat); }
    return p;
  }
  /** Where the far model's wheels are: it is one mesh, and one of them may have to go. */
  wheelBoxes() { const s = this.car.spec, o = {}; this.car.squash.forEach((q, i) => { const p = q.parent, x = p.position.x, z = p.position.z, r = s.wheelR + 0.03; o[`wheel${i}`] = { box: [Math.min(x - 0.2, x + 0.2), Math.max(x - 0.2, x + 0.2), -0.1, r * 1.75, z - r, z + r] }; }); return o; }
  /** More of its metal has been crushed: looked at in updateDamage(). */
  crushing() { this.touched = true; this.since = 0; queue.add(this); }
  /** The stage of each of its zones, 0..30 (physics/stages.js), and of the whole car. */
  get stages() { return stagesOf(this.car.frame); }

  // ---- what gives
  /** Everything that the crush so far has broken. */
  judge() {
    const car = this.car, S = car.frame; if (this.judged === S.rev) return; this.judged = S.rev; const z = stagesOf(S), k = this.glassK;
    for (const name of Object.keys(this.defs)) { const was = this.state[name] || 0; if (was === 2 || name === 'doorL') continue; const s = partState(S, name, this.luck[name] || 1); if (s > was) this.part(name, this.defs[name].hang || s === 2 ? s : 0); }
    if (car.door && !car.door.off) { const s = partState(S, 'doorL', this.luck.doorL); if (s > (this.state.doorL || 0)) this.part('doorL', s); }
    const L = lampsOf(S); for (let i = 0; i < 4; i++) if (L[i] && !this.lamps[i]) { this.lamps[i] = true; this.rev++; this.say('lamp', (i % 2 ? -1 : 1) * car.spec.wid * 0.36, 0.75, (i < 2 ? 1 : -1) * (car.spec.len / 2 - 0.1)); }
    wheelsOf(S, car.spec, BENT); for (let i = 0; i < 4; i++) { const b = BENT[i]; if (b > car.bent[i]) car.bent[i] = Math.min(1, b); if (b > 0.62 && !this.torn[i] && car.flatTo[i] < 1 && car.puncture(i)) this.say('tyre', (i % 2 ? -1 : 1) * 0.9, 0.3, (i < 2 ? 1 : -1) * car.spec.wheelbase / 2); if (b > 1.02 * k) this.wheel(i); }
    // the glass: the windscreen crazes, and goes if it was hard; the others go at once or not at all
    const roof = Math.max(...S.roof); if (z.front > 10 * k || roof > 0.05 || Math.max(z.left, z.right) > 14 * k) this.craze('windscreen'); if (z.front > 17 * k || roof > 0.16) this.shatter('windscreen');
    if (S.faces[REAR].peak(-0.7, 0.7) > 0.13 * k || z.rear > 16 * k || roof > 0.14) this.shatter('rear');
    for (const n of Object.keys(this.windows)) { const f = PANES[n.replace(/\d/, '')]; if (f === undefined || this.gone.get(n) === 'gone') continue; const w = this.windows[n], at = (w.zc ??= mid(w)); if (S.faces[f].peak(at - 0.45, at + 0.45) > 0.04 * k || Math.max(z.front, z.rear) > (18 + at) * k || roof > 0.1 * k) this.shatter(n); }
    if (!this.leak && (S.faces[FRONT].peak(-0.45, 0.45) > 0.075 * k)) { this.leak = true; car.leak = 1; this.say('radiator', 0, 0.6, car.spec.len / 2 - 0.4); }
    if (z.front >= 26 && !car.engineDead) { car.engineDead = true; this.say('engine', 0, 0.8, car.spec.len / 2 - 0.9); }
  }
  say(what, x, y, z) { if (!tornAt) return; const c = this.car, s = Math.sin(c.heading), k = Math.cos(c.heading), wx = c.x + x * k + z * s, wz = c.z - x * s + z * k; tornAt(what, c, wx, surface.car(wx, wz) + y, wz); }
  /** Panel `name` comes loose (1) or away (2). */
  part(name, state) {
    if (!state || (this.state[name] || 0) >= state) return; this.touched = true; const was = this.state[name] || 0, car = this.car; this.state[name] = state; if (this.at !== car.frame.rev || this.left) this.bend(true);   // (what flies off has the shape the blow gave it)
    const def = name === 'doorL' ? { kg: 30, hang: null } : this.defs[name];
    if (name === 'doorL' && state === 1) { car.door.sprung = true; this.say('sprung', car.spec.wid / 2, 0.8, 0.2); return; }
    if (!this.loose.has(name)) {
      const meshes = [], box = new THREE.Box3(), mid = def.box ? [0, 1, 2].map((a) => { const lo = def.box[a * 2], hi = def.box[a * 2 + 1]; return (lo + hi) / 2; }) : [0, 0, 0];
      if (!def.box) { for (const p of this.pieces) if (name === 'doorL' ? p.door && !p.far : p.tag === name) { p.src.computeBoundingBox(); box.union(p.src.boundingBox.clone().applyMatrix4(p.m)); } if (!box.isEmpty()) box.getCenter(V).toArray(mid); }
      for (const p of this.pieces) {
        if (p.far || p.glass || !p.mesh.parent || (p.cab && (!p.mesh.visible && p.mesh !== car.interior.flap || (p.mesh === car.interior.flap && car.interior.apart?.parts.some((m) => m.visible))))) continue; if (p.cab && p.names) this.linings(p); const id = name === 'doorL' ? (p.door ? 0 : -1) : p.tag === name ? 0 : p.names ? p.names.indexOf(name) : -1; if (id < 0 || (id === 0 && !p.tag && name !== 'doorL')) continue;
        let g; if (p.tag) { g = p.orig.clone().applyMatrix4(p.m); g.translate(-mid[0], -mid[1], -mid[2]); if (id === 0) p.mesh.visible = false; } else g = lift(p.bent || p.src, p.full, id ? p.part : null, id, p.m, mid);
        if (g) { const m = new THREE.Mesh(g, name === 'doorL' ? p.mesh.material : twoSided(p.mesh.material)); m.castShadow = true; meshes.push({ mesh: m, p }); }
      }
      if (!meshes.length) return; const l = new Loose(car, name, def, meshes, mid); this.near().add(l.pivot); this.loose.set(name, l); if (name === 'doorL') { car.door.off = true; car.door.pivot.visible = false; }
      if (name === 'hood' || name === 'trunk') this.inside(); this.rev++; this.indices();
    }
    const l = this.loose.get(name), at = l.mid; if (name.startsWith('door')) this.side(name === 'doorL' ? 'left' : 'right', 1);
    if (state === 1) { this.say('sprung', ...at); l.swing(0.001, 0, 0, 0); if (name === 'hood' || name === 'trunk') l.w = Math.sign(def.hang.to) * (1.5 + Math.random() * 3); }
    else { // off it goes, the way the blow threw it: back out of the dent, and up a little
      const f = at[2] > 1.4 ? 2 : at[2] < -1.4 ? -2 : 0, sd = Math.abs(at[0]) > 0.6 ? Math.sign(at[0]) : 0, v = Math.min(4, 1 + car.speed * 0.12); PUSH[0] = sd * v + (Math.random() - 0.5) * 1.5; PUSH[1] = name === 'hood' ? 3 + Math.random() * 2 : 0.8 + Math.random() * 1.4; PUSH[2] = Math.sign(f) * v * 0.6; this.say('torn', ...at); if (car.offView) { l.off = true; l.free(); } else l.leave(PUSH); this.loose.delete(name);
    }
    void was;
  }
  /** The engine and the boot, for when their lids are open or gone. */
  inside() {
    if (!this.engine && (this.state.hood || 0) > 0) { // the engine the car had (engines.js); until it has arrived, the plain one
      const e = engineBay(this.car.model); this.waits = e === null; if (e) { this.engine = e; this.car.wreck?.char?.(e); this.near().add(e); if (this.bay && this.bayWith) { const b = this.bay; b.removeFromParent(); this.pieces = this.pieces.filter((p) => p.mesh !== b); this.bay = null; } }
    }
    if (this.bay) return; this.bayWith = !this.engine && !!this.defs.hood; const defs = this.engine || !(this.state.hood > 0) ? { ...this.defs, hood: undefined } : this.defs; if (!defs.hood && !defs.trunk?.box) return; if (!defs.hood && !(this.state.trunk > 0)) return;
    const body = this.pieces.find((p) => !p.far && p.src.attributes.kit && p.mesh.parent && !p.door) || this.pieces.find((p) => !p.far && p.src.attributes.kit), g = bay(this.car.model, defs, this.car.spec); if (!g || !body) return;
    const m = new THREE.Mesh(g, body.mesh.material); m.castShadow = false; m.receiveShadow = true; this.bay = m; this.near().add(m); this.pieces.push({ mesh: m, orig: g, src: g, full: Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i), part: null, names: null, far: false, m: new THREE.Matrix4(), plain: true, paint: null, bay: true });
  }
  /** Wheel `i` is torn off. */
  wheel(i, push = null) {
    const car = this.car; if (this.torn[i] || car.squash.length !== 4) return; this.touched = this.torn[i] = true; car.lost[i] = true; car.flatTo[i] = 1; car.flat[i] = 1; const side = i % 2 ? -1 : 1; if (!car.offView) throwWheel(car, i, push || [side * (1.5 + Math.random() * 2), 1 + Math.random() * 1.5, 0]); car.squash[i].visible = false; this.rev++; this.say('wheel', side * 0.9, 0.35, (i < 2 ? 1 : -1) * car.spec.wheelbase / 2);
  }
  /** One more mark on it (physics/marks.js add(): { k, p, n, d, r, l, s, q }, on the car as it was made). */
  mark(m) {
    if (!this.marks) {
      const s = this.car.spec, { lo, hi } = this.data, w = s.wid / 2 + 0.08, l = s.len / 2 + 0.12; this.marks = new Marks({ lo: [Math.min(lo[0], -w), 0, Math.min(lo[2], -l)], hi: [Math.max(hi[0], w), Math.max(hi[1], TOPS[this.car.model] || 1.6), Math.max(hi[2], l)] });
      this.marks.owner = this; this.touched = true; this.rev++; for (const c of Object.values(this.crazed || {})) c.dress(this.marks); marked.add(this);
    }
    this.marks.settle(clock, unseen); queue.add(this); return this.marks.add(m);
  }
  floats(a) { return floats(a); }
  /** Which window each triangle of a glass mesh is in: those of the simulated crashes by their names, the trucks' and the simple cars' one number for each sheet. */
  panes(p) {
    if (p.who) return p.who; const e = p.m.elements, P = p.P0 ??= floats(p.src.attributes.position); let who = WHO.get(p.orig); if (who) return (p.who = who);
    who = Object.keys(this.windows).length ? this.whose(p.full, P, e) : sheetsOf(p.full, P, `${p.mesh.name || 'pane'}${p.mesh.id}`); WHO.set(p.orig, who); return (p.who = who);
  }
  /** A window has had `harm` more (100: what it takes to break toughened glass). A windscreen is laminated: it stars, then crazes all over, and only then falls in. Returns 'star', 'crazed', 'gone' or 'whole'. */
  pane(name, harm) {
    if (this.gone.get(name) === 'gone') return 'gone'; const h = (this.harm[name] = (this.harm[name] || 0) + harm);
    if (name === 'windscreen') { if (h >= 440 * this.glassK) { this.shatter(name); return 'gone'; } if (h >= 230 * this.glassK) { this.craze(name); return 'crazed'; } return 'star'; }
    if (h < 100) return 'whole'; if (this.windows[name]) this.shatter(name); else { this.touched = true; this.gone.set(name, 'gone'); this.rev++; queue.add(this); this.tell(0.7); } return 'gone';
  }
  /** Lamp `i` (0, 1 front, 2, 3 rear; odd ones on the right) is smashed. False if it was. */
  smash(i) { if (this.lamps[i]) return false; this.touched = this.lamps[i] = true; this.rev++; queue.add(this); this.say('lamp', (i % 2 ? -1 : 1) * this.car.spec.wid * 0.36, 0.75, (i < 2 ? 1 : -1) * (this.car.spec.len / 2 - 0.1)); return true; }
  /** A panel has had `harm` more from weapons and boots: it weakens (the next crash has it off sooner), and past what its catches and hinges take it gives. */
  wear(name, harm) {
    if (!name || !(name in RULES)) return; const h = (this.harm[name] = (this.harm[name] || 0) + harm), t = TOUGH[name.replace(/[LRFR]+$/, '')] || 700; this.luck[name] = Math.max(0.55, (this.luck[name] || 1) - harm / 2500);
    const was = this.state[name] || 0; if (name === 'doorL') { if (h > t && !was) this.part(name, 1); return; } if (was < 1 && h > t && this.defs[name]?.hang) this.part(name, 1); else if (was < 2 && h > t * (this.defs[name]?.hang ? 1.9 : 1)) this.part(name, 2);
  }
  /** A round into what is behind the grille. */
  hole() { if (this.leak) return; this.leak = true; this.car.leak = 1; this.say('radiator', 0, 0.6, this.car.spec.len / 2 - 0.4); }
  side(name, chance) { for (const w of Object.keys(this.windows)) if (w.startsWith(name) && Math.random() < chance) this.shatter(w); }
  craze(name) {
    const w = this.windows[name]; if (!w || this.gone.has(name) || this.car.wreck) return;
    this.touched = true; const s = new Shards(w, null); s.pose(0, 1, 1.1); if (this.marks) s.dress(this.marks); this.gone.set(name, 'crazed'); (this.crazed ??= {})[name] = s; this.near().add(s.mesh); this.crazeAt = -1; queue.add(this); this.rev++; this.tell(0.45);
  }
  near() { return this.car.body.children.find((o) => o.isLOD && o.levels.length)?.levels[0].object || this.car.body; }
  shatter(name) {
    const w = this.windows[name], car = this.car; if (!w || this.gone.get(name) === 'gone') return; this.touched = true;
    this.crazed?.[name]?.free(); if (this.crazed) delete this.crazed[name]; if (name === 'windscreen') this.marks?.drop((m) => m.k === KIND.star || m.k === KIND.line);
    this.gone.set(name, 'gone'); this.rev++; if (car.group.parent && !car.offView) {
      const road = new Shards(w, true), stay = new Shards(w, false); this.near().add(stay.mesh);
      car.group.updateMatrixWorld(true); road.mesh.matrixAutoUpdate = false; road.mesh.matrix.copy(car.group.matrixWorld); road.mesh.matrixWorldNeedsUpdate = true; car.group.parent.add(road.mesh);
      falling.push({ road, stay, car, t: 0, vx: car.vx * 0.9, vz: car.vz * 0.9, y: surface.car(car.x, car.z), x: car.x, z: car.z }); while (falling.length > MOST) drop(falling.shift());
    }
    queue.add(this); this.tell(w.n > 80 ? 1 : 0.7);
  }
  shatterAll() { for (const n of Object.keys(this.windows)) this.shatter(n); }
  tell(level) { glassAt?.(level, this.car.x, this.car.z, this.car); }

  // ---- what it looks like
  /** Does it look much different from how it is drawn? (3 cm more crushed, or something broken; or nothing has happened for a moment and it is still not quite right.) */
  behind(dt) { this.since += dt; const S = this.car.frame; if (this.at === S.rev && this.drawn === this.rev) return false; let d = S.roof.reduce((a, b) => a + b, 0); for (const f of S.faces) for (let i = 0; i < f.n; i++) d += f.C[i] * (f.id < 2 ? 1 : 1.6); if (Math.abs(d - this.depth) > 0.05 || this.drawn !== this.rev || this.since > 0.12) { this.depth = d; return true; } return false; }
  /** Puts the damage on the meshes: 6 ms of it a frame at the most, and on from there the next (a truck is two hundred pieces). `force`: all of it now. */
  bend(force = false) {
    const S = this.car.frame, t0 = performance.now();
    if (this.at !== S.rev) { this.at = S.rev; this.F ??= new Float32Array(GRID[0] * GRID[1] * GRID[2] * 3); const { data } = this; this.any = compose(data, data.lo, data.hi, S, this.F, this.cabin); const cuts = this.B?.cuts; this.B = bender(this.F, data.lo, data.hi); this.B.cuts = cuts; folds(this.B, data.lo, data.hi, this.seed); this.rev++; }
    const n = this.pieces.length; if (this.putRev !== this.rev) { this.putRev = this.rev; this.left = n; }
    while (this.left > 0) { this.cur = ((this.cur ?? -1) + 1) % n; this.left--; this.put(this.pieces[this.cur]); if (!force && performance.now() - t0 > 6) break; }
    for (const l of this.loose.values()) { this.follow(l); this.dress(l); } this.axles(); this.glow(); this.crazeOn();
    if (!this.left) this.drawn = this.rev; bends++; bendMs = performance.now() - t0;
  }
  /** No glow from a smashed lamp. */
  glow() { const H = this.car.halo; if (H?.length === 4) for (let i = 0; i < 4; i++) if (this.lamps[(i & 1 ? 2 : 0) + (i < 2 ? 1 : 0)]) H[i].scale.setScalar(0); }   // (halos: right head, right tail, left head, left tail)
  /** A crazed windscreen is dragged along by the frame it sits in. */
  crazeOn() { const c = this.crazed; if (!c || !this.any) return; for (const [n, s] of Object.entries(c)) { const w = this.windows[n]; const [x, y, z] = movedAt(this.B, 0, 1.2, w.zc ??= mid(w)); s.mesh.position.set(x, y, z); } }
  /** The wheels go where the metal round them has pushed them: back, in, and out of true. */
  axles() {
    const q = this.car.squash, bent = this.car.bent; if (q?.length !== 4) return; const F = this.car.frame.faces, w = this.car.spec.wid * 0.38, zf = this.car.spec.wheelbase / 2;
    for (let i = 0; i < 4; i++) { const s = i % 2 ? -1 : 1, front = i < 2, end = front ? F[FRONT] : F[REAR], back = Math.min(0.09, Math.max(0, end.at(s * w) - 0.2) * 0.5), inn = Math.min(0.05, Math.max(0, F[s > 0 ? LEFT : RIGHT].at(front ? zf : -zf) - 0.08) * 0.5), u = q[i].userData; q[i].position.z = (u.z0 ??= q[i].position.z) + (front ? -back : back); q[i].position.x = (u.x0 ??= q[i].position.x) - s * inn; q[i].rotation.set(0, s * bent[i] * (front ? 0.2 : 0.09) * (i % 3 ? -1 : 1), s * bent[i] * 0.14); }
  }
  put(p) {
    if (p.cab && !p.mesh.visible) return;   // (the cabin's other level: when it is drawn, interiors.js says so)
    const g0 = p.src, any = this.any; let g = p.bent; if (p.tag && this.state[p.tag]) { p.mesh.visible = false; return; }
    if (!g) {
      if (!any && !this.gone.size && !Object.keys(this.state).length && !this.marks) return;
      g = p.bent = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g0.attributes)) g.setAttribute(n, a); g.setIndex(g0.index); for (const q of g0.groups) g.addGroup(q.start, q.count, q.materialIndex);
      g.boundingSphere = (g0.boundingSphere || (g0.computeBoundingSphere(), g0.boundingSphere)).clone(); g.boundingSphere.radius += 0.5; p.mesh.geometry = g; if (p.baked) { p.mesh.matrixAutoUpdate = false; p.mesh.matrix.copy(p.baked); p.mesh.matrixWorldNeedsUpdate = true; }
    }
    if (this.marks && !p.dressed && !p.cab) { p.dressed = true; g.setAttribute('rest', restOf(g0.attributes.position, p.m)); g.setAttribute('hurt', this.marks.attr); }   // (where each of its vertices was, and where the car's marks are)
    if (any && p.at !== this.at) {
      p.at = this.at; const e = p.m.elements;
      if (p.plain) {
        const P0 = (p.P0 ??= floats(g0.attributes.position)), N0 = (p.N0 ??= floats(g0.attributes.normal));
        if (!p.P) { p.P = new THREE.BufferAttribute(new Float32Array(P0.length), 3); p.N = new THREE.BufferAttribute(new Float32Array(N0.length), 3); g.setAttribute('position', p.P); g.setAttribute('normal', p.N); if (p.paint) { p.S = new THREE.BufferAttribute(new Float32Array(P0.length / 3), 1); g.setAttribute('scar', p.S); } }
        const kit0 = g0.attributes.kit, at = [e[12], e[13], e[14]]; if (kit0 && !p.far && !p.bay && !p.stiff) p.stiff = STIFF.get(g0) || (STIFF.set(g0, stiff(P0, kit0.array, p.full, at)), STIFF.get(g0));
        bendInto(this.B, P0, N0, p.P.array, p.N.array, at, p.S?.array || null, p.paint, this.car.frame, p.stiff?.rigid || null, p.stiff ? push(this.B, p.stiff.parts) : null, kit0 ? 0.8 : 0.42 /* (no telling the paint from the chrome: sparing with it) */); this.line(p, P0, p.P.array); p.P.needsUpdate = p.N.needsUpdate = true; if (p.S) p.S.needsUpdate = true;
      } else { const o = movedAt(this.B, e[12], e[13], e[14]); p.home ??= p.mesh.position.clone(); if (p.mesh.parent) p.mesh.position.copy(p.home).add(V.set(...o)); }   // (a badge or a sign goes with the metal it is fixed to)
    }
    const kit = g0.attributes.kit, L = this.lamps, lit = L[0] | (L[1] << 1) | (L[2] << 2) | (L[3] << 3);
    if (kit && lit && p.lit !== lit) {
      p.lit = lit; const K = p.K ??= new THREE.BufferAttribute(new Float32Array(kit.array), 1), C = p.C ??= new THREE.BufferAttribute(new Float32Array(g0.attributes.color.array), 3), P = g0.attributes.position;
      for (let i = 0; i < K.count; i++) { const k = kit.array[i], r = P.getX(i) < 0 ? 1 : 0; if ((k === 5 && L[r]) || (k === 6 && L[2 + r] && P.getZ(i) + p.m.elements[14] < 0)) { K.array[i] = 2; C.setXYZ(i, 0.035, 0.035, 0.04); } }
      g.setAttribute('kit', K); g.setAttribute('color', C); K.needsUpdate = C.needsUpdate = true;
    }
    this.sift(p);
  }
  /** Leaves out of a mesh what is no longer part of it: broken windows, panels that are loose or gone, the far model's lost wheels. */
  sift(p) {
    const broken = p.glass && this.gone.size > 0, away = p.names && (Object.keys(this.state).length || this.torn.some(Boolean)); if (!p.bent || (!broken && !away)) return; if (away && p.cab) this.linings(p);
    const key = `${this.gone.size}|${broken ? [...this.gone.keys()] : ''}|${away ? Object.entries(this.state).filter((s) => s[1]).map((s) => s[0]) : ''}|${away && p.far ? this.torn : ''}`; if (p.sifted === key) return; p.sifted = key;
    const I = p.full, keep = [], who = broken ? (p.who ??= WHO.get(p.orig) || this.panes(p)) : null, out = away ? p.names.map((n) => (n && ((this.state[n] || 0) > 0 && (n !== 'doorL') || (n.startsWith('wheel') && this.torn[+n[5]]))) ? 1 : 0) : null;
    for (let i = 0, t = 0; i < I.length; i += 3, t++) if (!(who && who[t] && this.gone.has(who[t])) && !(out && p.part && out[p.part[t]])) keep.push(I[i], I[i + 1], I[i + 2]);
    p.bent.setIndex(new THREE.BufferAttribute(new I.constructor(keep), 1)); if (p.glass) p.mesh.visible = keep.length > 0 && !this.car.wreck;
  }
  indices() { for (const p of this.pieces) { if (!p.bent && (p.names || p.glass)) this.put(p); else this.sift(p); } }
  /** A panel that hangs on the car is bent on with it. */
  follow(l) { for (const { mesh, p } of l.meshes) { const from = mesh.geometry.userData.from, P = p.P; if (!from || !P || l.at === this.at) continue; const A = mesh.geometry.attributes, e = p.m.elements, m = l.mid; for (let i = 0; i < from.length; i++) { const v = from[i]; A.position.setXYZ(i, P.getX(v) + e[12] - m[0], P.getY(v) + e[13] - m[1], P.getZ(v) + e[14] - m[2]); A.normal.setXYZ(i, p.N.getX(v), p.N.getY(v), p.N.getZ(v)); if (A.scar && p.S) A.scar.setX(i, p.S.getX(v)); } A.position.needsUpdate = A.normal.needsUpdate = true; if (A.scar) A.scar.needsUpdate = true; } l.at = this.at; }
  /** The marks on a panel that hangs on the car, or comes away: they go with it. */
  dress(l) {
    if (!this.marks || l.dressed) return; l.dressed = true;
    for (const { mesh, p } of l.meshes) {
      const g = mesh.geometry, from = g.userData.from, A = g.attributes.position; if (p.cab) continue; const R = new Float32Array(A.count * 3), S = from ? restOf(p.src.attributes.position, p.m) : null;
      for (let i = 0; i < A.count; i++) { if (S) { R[i * 3] = S.getX(from[i]); R[i * 3 + 1] = S.getY(from[i]); R[i * 3 + 2] = S.getZ(from[i]); } else { R[i * 3] = A.getX(i) + l.mid[0]; R[i * 3 + 1] = A.getY(i) + l.mid[1]; R[i * 3 + 2] = A.getZ(i) + l.mid[2]; } }
      g.setAttribute('rest', new THREE.BufferAttribute(R, 3)); g.setAttribute('hurt', this.marks.attr);
    }
  }
  /** The black lining behind the skin is made of far bigger triangles, which cannot follow its folds and would show through them: where the metal has moved, it is drawn in from it. */
  line(p, P0, P) {
    const kit = p.src.attributes.kit?.array, m = p.mesh.material; if (p.far || p.bay || (!kit && !(m.vertexColors && m.metalness < 0.5 && !m.transparent))) return;
    const e = p.m.elements;
    for (let i = 0, o = 0; o < P.length; i++, o += 3) {
      if (kit && kit[i] !== 2) continue;
      const d = Math.abs(P[o] - P0[o]) + Math.abs(P[o + 1] - P0[o + 1]) + Math.abs(P[o + 2] - P0[o + 2]); if (d < 0.015) continue;
      const x = (P0[o] + e[12]) * 0.6, y = P0[o + 1] + e[13] - 0.45, z = (P0[o + 2] + e[14]) * 0.35, k = Math.min(0.17, d * 1.1) / (Math.hypot(x, y, z) || 1); P[o] -= x * k; P[o + 1] -= y * k; P[o + 2] -= z * k;
    }
  }
  /** Which triangles of a cabin are the lining of a door that can come off (the driver's own is a piece by itself). */
  linings(p) {
    if (p.part) return; const I = p.full, P = p.P0 ??= floats(p.src.attributes.position), N = p.N0 ??= floats(p.src.attributes.normal), out = new Uint8Array(I.length / 3), list = p.names.slice(1).map((n) => this.defs[n].box);
    for (let i = 0, t = 0; i < I.length; i += 3, t++) { const c = (a) => (P[I[i] * 3 + a] + P[I[i + 1] * 3 + a] + P[I[i + 2] * 3 + a]) / 3, x = c(0); if (x > -0.6) continue; const y = c(1), z = c(2), k = list.findIndex((b) => y > b[2] && y < b[3] && z > b[4] && z < b[5] && (N[I[i] * 3] > 0.5 || (x < -0.69 && y > b[2] + 0.2))); /* (what faces inwards: not the end of the seat, nor the floor) */ if (k >= 0) out[t] = k + 1; }
    p.part = out;
  }
  /** Which window each triangle of the glass is in (null: a lamp's glass). */
  whose(I, A, e) {
    const out = [], names = Object.keys(this.windows), N = names.reduce((n, k) => n + this.windows[k].n, 0), X = new Float64Array(N * 3), W = new Uint8Array(N); let o = 0;   // (every shard's middle, in a row: this is looked through once for each triangle)
    names.forEach((k, j) => { const w = this.windows[k]; for (let s = 0; s < w.n; s++, o++) { const p = s * w.frames * 3; X[o * 3] = w.P[p]; X[o * 3 + 1] = w.P[p + 1]; X[o * 3 + 2] = w.P[p + 2]; W[o] = j; } });
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, x = (A[a] + A[b] + A[c]) / 3 + e[12], y = (A[a + 1] + A[b + 1] + A[c + 1]) / 3 + e[13], z = (A[a + 2] + A[b + 2] + A[c + 2]) / 3 + e[14]; let best = -1, at = 0.09;
      for (let s = 0, q = 0; s < N; s++, q += 3) { const u = X[q + 2] - z, v = u * u; if (v >= at) continue; const f = X[q] - x, g = X[q + 1] - y, d = v + f * f + g * g; if (d < at) { at = d; best = s; } }
      out.push(best < 0 ? null : names[W[best]]);
    }
    return out;
  }
  /** Loose panels swing, a sprung door flaps. (The car's own acceleration, in its frame, from the speed it had last time.) */
  swing(dt) {
    const c = this.car, s = Math.sin(c.heading), k = Math.cos(c.heading), lv = this.lv ??= [c.vx, c.vz], dvx = (c.vx - lv[0]) / dt, dvz = (c.vz - lv[1]) / dt, ax = clamp(dvx * k - dvz * s, -30, 30), az = clamp(dvx * s + dvz * k, -30, 30), v = c.vF; lv[0] = c.vx; lv[1] = c.vz;
    for (const [n, l] of this.loose) { const knock = l.swing(dt, ax, az, v); if (knock > 2.2 && c.speed > 1) { l.hits += knock; this.say('clack', ...l.mid); if (l.hits > 60 || (n === 'hood' && Math.abs(v) > 21 && Math.abs(l.a) > 0.9)) this.part(n, 2); } }
    const D = c.door; if (D?.sprung && !D.held && !D.off && !(D.target > 0)) { let f = (-ax * Math.cos(D.angle) - az * Math.sin(D.angle) - Math.sign(v) * 0.03 * v * v * Math.sin(D.angle)) * 1.3 - 0.9 * (D.flap || 0); if (c.speed < 0.5) f -= D.angle > 0.35 ? 0 : -0.6; D.flap = (D.flap || 0) + f * dt; D.angle += D.flap * dt; if (D.angle < 0) { D.angle = 0; D.flap *= -0.25; } else if (D.angle > D.max) { D.angle = D.max; D.flap *= -0.3; } D.pivot.rotation.y = -D.angle; }
  }
  /** Are its headlights smashed? */
  get dark() { return this.lamps[0] && this.lamps[1]; }
  /** As new. */
  mend() {
    const car = this.car; for (const l of this.loose.values()) l.free(); this.loose.clear(); if (this.bay) this.bay.removeFromParent(); this.engine?.removeFromParent();
    if (car.squash.length === 4) car.squash.forEach((q, i) => { const u = q.userData; if (u.z0 !== undefined) q.position.z = u.z0; if (u.x0 !== undefined) q.position.x = u.x0; q.rotation.set(0, 0, 0); q.visible = true; if (car.lost[i]) { car.flatTo[i] = car.flat[i] = 0; } });
    car.bent.fill(0); car.lost.fill(false); car.leak = 0; car.engineDead = false; if (car.door) { car.door.off = car.door.sprung = false; car.door.pivot.visible = true; if (!car.door.held && !(car.door.target > 0)) { car.door.angle = 0; car.door.pivot.rotation.y = 0; } }
    for (const p of this.pieces) { if (p.bent) { p.mesh.geometry = p.orig; loose(p.bent, p); } if ((p.glass || p.tag) && !p.mesh.visible) p.mesh.visible = true; if (p.home) p.mesh.position.copy(p.home); if (p.baked) { p.mesh.matrixAutoUpdate = true; p.mesh.updateMatrix(); } }
    car.interior?.hold(null); for (const s of Object.values(this.crazed || {})) s.free();
    for (const h of car.halo || []) if (h.scale.x === 0) h.scale.setScalar(h.position.z > 0 ? 1.15 : 0.6);
    for (let i = falling.length - 1; i >= 0; i--) if (falling[i].car === car) { falling[i].stay?.free(); falling[i].stay = null; }
    if (car.fusion) car.fusion.onSplit = null; queue.delete(this); this.marks?.free(); marked.delete(this); car.damage = null;
  }
}
const TOPS = { bus: 3.1, jeep: 2.35, truck: 2.35, armytruck: 2.35, soviet: 1.75, compact: 1.6, pickup: 1.9, volga: 1.66, chevy: 1.62, muscle: 1.32, sedan: 1.5, police: 1.5, coupe: 1.5, cabrio: 1.45, taxi: 1.45 };
/** For glass nobody has simulated: each sheet that hangs together is a pane of its own. */
function sheetsOf(I, P, name) {
  const up = new Map(), key = (v) => `${Math.round(P[v * 3] * 200)},${Math.round(P[v * 3 + 1] * 200)},${Math.round(P[v * 3 + 2] * 200)}`, find = (k) => { while (up.get(k) !== k) k = up.get(k); return k; }, K = Array.from(I, key);
  for (const k of K) if (!up.has(k)) up.set(k, k); for (let i = 0; i < K.length; i += 3) { const a = find(K[i]); up.set(find(K[i + 1]), a); up.set(find(K[i + 2]), a); }
  const ids = new Map(), out = []; for (let i = 0; i < K.length; i += 3) { const r = find(K[i]); if (!ids.has(r)) ids.set(r, `${name}:${ids.size}`); out.push(ids.get(r)); } return out;
}
/** Where a window is along the car (m from its middle). */
function mid(w) { let z = 0; for (let s = 0; s < w.n; s++) z += w.P[s * w.frames * 3 + 2]; return z / w.n; }
const cutUp = new WeakMap();
/** tessellated(), once for each shape and place: every truck is made of the same pieces. */
function sheets(geo, m) { let by = cutUp.get(geo); if (!by) cutUp.set(geo, (by = new Map())); const k = m.elements.map((v) => Math.round(v * 1e3)).join(); if (!by.has(k)) by.set(k, tessellated(geo, m)); return by.get(k); }
/** A box in sheets small enough to fold: its shape in the car's frame, no triangle longer than about 17 cm. */
function tessellated(geo, m) {
  let g = geo.clone().applyMatrix4(m); g.computeBoundingBox(); if (g.boundingBox.getSize(V).length() < 0.35) { if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); g.computeBoundingSphere(); return g; } const src = g.index, names = Object.keys(g.attributes), size = names.map((n) => g.attributes[n].itemSize), all = size.reduce((a, b) => a + b, 0), pos = size.slice(0, names.indexOf('position')).reduce((a, b) => a + b, 0), out = [];
  const far = (a, b) => Math.hypot(a[pos] - b[pos], a[pos + 1] - b[pos + 1], a[pos + 2] - b[pos + 2]), half = (a, b) => { const v = new Array(all); for (let c = 0; c < all; c++) v[c] = (a[c] + b[c]) / 2; return v; };   // (a vertex: all its numbers in a row)
  const split = (a, b, c, depth) => { const x = far(a, b), y = far(b, c), z = far(c, a), top = Math.max(x, y, z); if (top < 0.18 || depth > 12) { out.push(a, b, c); return; } if (x === top) { const q = half(a, b); split(a, q, c, depth + 1); split(q, b, c, depth + 1); } else if (y === top) { const q = half(b, c); split(b, q, a, depth + 1); split(q, c, a, depth + 1); } else { const q = half(c, a); split(c, q, b, depth + 1); split(q, a, b, depth + 1); } };
  const n = src ? src.count : g.attributes.position.count, vertex = (k) => { const i = src ? src.getX(k) : k, v = new Array(all); let o = 0; names.forEach((name, x) => { const a = g.attributes[name]; for (let c = 0; c < size[x]; c++) v[o++] = a.getComponent(i, c); }); return v; };
  for (let i = 0; i < n; i += 3) split(vertex(i), vertex(i + 1), vertex(i + 2), 0);
  const o = new THREE.BufferGeometry(); let at = 0; names.forEach((name, x) => { const w = size[x], A = new Float32Array(out.length * w); for (let i = 0; i < out.length; i++) for (let c = 0; c < w; c++) A[i * w + c] = out[i][at + c]; at += w; o.setAttribute(name, new THREE.BufferAttribute(A, w)); }); const I = new (out.length > 65535 ? Uint32Array : Uint16Array)(out.length); for (let i = 0; i < I.length; i++) I[i] = i; o.setIndex(new THREE.BufferAttribute(I, 1)); o.computeBoundingSphere(); return o;
}
/** Lets go of a bent copy without the buffers it shares with the shape it was made from. */
function loose(g, p) { for (const n of Object.keys(g.attributes)) if (![p.P, p.N, p.K, p.C, p.S].includes(g.attributes[n])) g.deleteAttribute(n); if (g.index === p.src.index) g.setIndex(null); g.dispose(); }
function drop(f) { f.road.free(); f.stay?.free(); }

// The first crash or shot of a model has its panels to cut (parts.js), its triangles to sort (hits.js) and, for the trucks, its sheets to divide: some tenths of a second. Done ahead, a mesh at a time: while the
// menu is up (primeAhead), and for a model that turns up later in the browser's idle time, or, where there is none, in a few milliseconds now and then.
const primed = new Set(); let priming = null, longest = 0, slow = '', asked = false;
function prime(car) {
  if (primed.has(car.model) || priming || car.damage || car.wreck || car.spec.bike || !DATA) return; primed.add(car.model); const data = DATA.cars[ALIAS[car.model] || car.model] || synthetic(car.spec, TOPS[car.model] || 1.75);
  const d = Object.create(Damage.prototype), todo = []; Object.assign(d, { car, data, defs: PARTS[car.model] || {}, pieces: [], windows: data.windows }); d.piece = (...a) => { todo.push(a); return { mesh: a[0] }; }; d.gather(); delete d.piece; if (d.defs.hood || d.defs.trunk?.box) bay(car.model, d.defs, car.spec); fetchEngine(car.model); priming = { car, d, todo };
}
function primeMesh(d, p) {
  if (p && !p.far && !p.cab && p.full) { const P = (p.P0 ??= floats(p.src.attributes.position)); sortShape(p.full, P); restOf(p.src.attributes.position, p.m); if (p.glass) d.panes(p); }
  const m = p?.mesh?.material; if (m?.isMaterial && !m.transparent && m.side === THREE.FrontSide) prepare(p.mesh.geometry, twoSided(m));   // (a panel that has come off shows its back)
}
/** Some more of it, for `ms`. (Its car may be gone before it is done: the next of the model goes on where it was, for what is cut is kept with the shapes.) */
function primeOn(ms) {
  const t0 = performance.now(); let t = t0; while (priming && t - t0 < ms) {
    const { car, d, todo } = priming; if (!todo.length || car.damage) { priming = null; break; } if (!car.group.parent && !car.offView) { primed.delete(car.model); priming = null; break; }   // (out of view it is only put aside: main.js cullCars)
    const a = todo.pop(); try { primeMesh(d, d.piece(...a)); } catch (e) { priming = null; throw e; } const n = performance.now(); if (n - t > longest) { longest = n - t; slow = car.model; } t = n;
  }
}
/** The next model to get ready: that of the nearest car to `who`. */
function primeNext(cars, who) {
  let next = null, near = Infinity; for (const c of cars) if (!primed.has(c.model) && !c.spec.bike && !c.damage && !c.wreck) { const l = who ? (c.x - who.x) ** 2 + (c.z - who.z) ** 2 : 0; if (l < near) { near = l; next = c; } } if (next) prime(next);
}
/** Every model there is a car of, while `waiting()` (the menu is up). */
export function primeAhead(cars, waiting) { const next = () => { if (!waiting()) return; if (!priming) primeNext(cars(), null); primeOn(10); setTimeout(next, priming ? 8 : 200); }; next(); }

/** Once a frame: what has been crushed is looked at, at most one car is bent (the player's first; two if there is time), loose panels swing, and the shards fall. */
export function updateDamage(dt, mine = null, cars = null, who = null) {
  if (queue.size) {
    const first = mine?.damage && queue.has(mine.damage) ? mine.damage : null, t0 = performance.now(); let ms = 0;
    for (const d of first ? [first, ...queue] : [...queue]) { d.judge(); ms = performance.now() - t0; if (ms > 6) break; }   // (in a pile-up the others' turn comes in the next frames)
    for (const d of first ? [first, ...queue] : [...queue]) { if (d.car.offView) continue; if (d.behind(d === first && ms ? 0 : dt)) { if (ms > 7) continue; d.bend(); ms += bendMs; } else if (d.since > 0.3 && d.judged === d.car.frame.rev && d.at === d.car.frame.rev && d.drawn === d.rev) queue.delete(d); }
  }
  clock += dt; for (const d of marked) if (d.marks.slot < 0 && !d.car.offView) d.marks.settle(clock, unseen); else if (!d.car.offView) d.marks.used = clock;
  if (cars && !priming) primeNext(cars, who); if (priming && !asked) { asked = true; (globalThis.requestIdleCallback ?? ((f) => setTimeout(f, 60)))((l) => { asked = false; primeOn(l?.didTimeout ? 3 : 6); }, { timeout: 120 }); }   // (also what the menu left half done)
  if (cars) for (const c of cars) if (c.damage?.waits && !c.wreck && !c.offView) c.damage.inside();
  if (cars && dt > 0) for (const c of cars) if (c.damage && !c.offView && (c.damage.loose.size || c.door?.sprung)) c.damage.swing(dt);
  for (let i = falling.length - 1; i >= 0; i--) {
    const f = falling[i], end = (f.road.w.frames - 1) / 15, was = f.t; f.t += dt;
    if (f.t > ROAD_LIFE + 1) { drop(f); falling.splice(i, 1); continue; }
    const k = Math.exp(-f.t * 2.4), e = f.road.mesh.matrix.elements, dx = f.vx * k * dt, dz = f.vz * k * dt;                  // they skid on with the speed the car had
    if (f.t < 2.6) { f.x += dx; f.z += dz; const y = surface.car(f.x, f.z); e[12] += dx; e[14] += dz; e[13] += clamp(y - f.y, -0.05, 0.05); f.y += clamp(y - f.y, -0.05, 0.05); f.road.mesh.matrixWorldNeedsUpdate = true; }
    if (was < end) { f.road.pose(f.t); f.stay?.pose(f.t); }
    else if (f.t > ROAD_LIFE) f.road.pose(end, 1 - (f.t - ROAD_LIFE));
    if (f.stay && f.t > CAR_LIFE) { if (f.t > CAR_LIFE + 1) { f.stay.free(); f.stay = null; } else f.stay.pose(end, 1 - (f.t - CAR_LIFE)); }
  }
}
export const damageStats = () => ({ bends, bendMs: +bendMs.toFixed(1), falling: falling.length, queue: queue.size, ready: !!DATA, primed: primed.size, longest: +longest.toFixed(1), slow });
