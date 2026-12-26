// Cars that break. What a crash does to a car was worked out beforehand in Blender (tools/vehicles/crash): for each model, its body shell driven into a wall nose first and
// tail first and struck in each flank by another car, and each of its windows broken into shards that fall over the car and onto the road by Blender's rigid body simulation. Here:
//   - dents: a blow deepens the crash on the side it came from. The four crashes, as deep as each has got, are added into one field (how far every spot of the car has moved), and
//     the car's own meshes are bent by it, once, when it is hit: copies of their positions and normals, for that car alone. Nothing is added to a frame, to the shaders or to the shadows.
//   - glass: a window's glass is taken out of the car's mesh and its shards, at the same spot, are played along the paths Blender gave them, 15 pictures a second, blended.
//     Those that end up on the road keep the car's speed from the moment it broke and stay behind; the rest lie on the car. A windscreen is laminated: it crazes first.
//   - lamps on a side that has been stove in are dark.
// assets/cars/crash.bin.gz (0.9 MB) is fetched after the game has started; until it is there cars crash without marks.
import * as THREE from 'three';
import { surface } from './fx.js';

const NOSE = 0, TAIL = 1, LEFT = 2, RIGHT = 3;
const ALIAS = { police: 'sedan', jeep: 'sedan', armytruck: 'sedan', truck: 'sedan' }, STRETCH = new Set(['jeep', 'armytruck', 'truck']);   // (the trucks are bent like the saloon, stretched to their size; their windows hold)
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

// ---------------------------------------------------------------- bending
/** One field out of the four crashes, each `amt` deep (0..1). `focus`: how narrow the blow was (a post: 1) and where across that side. Into `out`, 3 numbers a point. */
export function compose(car, grid, amt, focus, out) {
  const [nx, ny, nz] = grid, N = nx * ny * nz; out.fill(0);
  for (let z = 0; z < 4; z++) {
    const a = amt[z]; if (a <= 0.001) continue;
    const half = car.dents[z * 2], full = car.dents[z * 2 + 1], kh = (a < 0.5 ? a * 2 : 2 - a * 2) * half.scale, kf = (a < 0.5 ? 0 : a * 2 - 1) * full.scale, [narrow, u] = focus[z];
    for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let l = 0; l < nx; l++, i++) {
      const across = z < 2 ? car.lo[0] + ((car.hi[0] - car.lo[0]) * l) / (nx - 1) : car.lo[2] + ((car.hi[2] - car.lo[2]) * k) / (nz - 1), d = (across - u) / (z < 2 ? 0.42 : 0.7);
      const w = narrow ? 1 + narrow * (1.25 * Math.exp(-d * d) - 1) : 1;
      for (let c = 0; c < 3; c++) out[i * 3 + c] += (half.q[c * N + i] * kh + full.q[c * N + i] * kf) * w;
    }
  }
  return out;
}
const S = new Float64Array(3);
/** How far the spot (x, y, z) has moved, into S. */
function sample(B, x, y, z) {
  const { F, grid: [nx, ny, nz], lo, k } = B;
  let u = (x - lo[0]) * k[0], v = (y - lo[1]) * k[1], w = (z - lo[2]) * k[2];
  u = u < 0 ? 0 : u > nx - 1.001 ? nx - 1.001 : u; v = v < 0 ? 0 : v > ny - 1.001 ? ny - 1.001 : v; w = w < 0 ? 0 : w > nz - 1.001 ? nz - 1.001 : w;
  const i = u | 0, j = v | 0, l = w | 0; u -= i; v -= j; w -= l;
  const a = (l * ny * nx + j * nx + i) * 3, dy = nx * 3, dz = ny * nx * 3;
  for (let c = 0; c < 3; c++) {
    const p = a + c, q = p + dz;
    const f0 = F[p] + (F[p + 3] - F[p]) * u, f1 = F[p + dy] + (F[p + dy + 3] - F[p + dy]) * u, g0 = F[q] + (F[q + 3] - F[q]) * u, g1 = F[q + dy] + (F[q + dy + 3] - F[q + dy]) * u;
    const f = f0 + (f1 - f0) * v; S[c] = f + (g0 + (g1 - g0) * v - f) * w;
  }
}
/** Sheet metal does not bend smoothly: small sharp creases on top, deepest where it moved most. (All that lies at a spot creases the same way, or the lining would come through the paint.) */
const tri = (t) => { t -= Math.floor(t); return t < 0.5 ? t * 4 - 1 : 3 - t * 4; };
function moved(B, x, y, z) {
  sample(B, x, y, z);
  const m = Math.min(0.35, Math.abs(S[0]) + Math.abs(S[1]) + Math.abs(S[2]));
  if (m > 0.01) { const c = m * 0.05 * (tri(x * 2.3 + y * 1.1 + z * 1.7) + tri(x * -1.9 + y * 2.9 + z * 2.6 + 0.3) + 0.6 * tri(x * 5.1 - y * 3.7 + z * 4.3)); S[0] += 0.6 * c; S[1] += 0.7 * c; S[2] += 0.4 * c; }
}
const E = 0.045;
/** Bends the vertices P with normals N (both changed); `at` where the piece's own frame starts on the car. */
export function bendInto(B, P0, N0, P, N, at) {
  const n = P0.length / 3;
  for (let i = 0, o = 0; i < n; i++, o += 3) {
    const x = P0[o] + at[0], y = P0[o + 1] + at[1], z = P0[o + 2] + at[2], a = N0[o], b = N0[o + 1], c = N0[o + 2];
    moved(B, x, y, z); const X = S[0], Y = S[1], Z = S[2];
    if (Math.abs(X) + Math.abs(Y) + Math.abs(Z) < 0.002) { P[o] = P0[o]; P[o + 1] = P0[o + 1]; P[o + 2] = P0[o + 2]; N[o] = a; N[o + 1] = b; N[o + 2] = c; continue; }
    P[o] = P0[o] + X; P[o + 1] = P0[o + 1] + Y; P[o + 2] = P0[o + 2] + Z;
    // the normal turns with the metal round it (the cofactors of the movement's slope)
    moved(B, x + E, y, z); const ax = 1 + (S[0] - X) / E, ay = (S[1] - Y) / E, az = (S[2] - Z) / E;
    moved(B, x, y + E, z); const bx = (S[0] - X) / E, by = 1 + (S[1] - Y) / E, bz = (S[2] - Z) / E;
    moved(B, x, y, z + E); const cx = (S[0] - X) / E, cy = (S[1] - Y) / E, cz = 1 + (S[2] - Z) / E;
    let u = a * (by * cz - bz * cy) + b * (cy * az - cz * ay) + c * (ay * bz - az * by), v = a * (bz * cx - bx * cz) + b * (cz * ax - cx * az) + c * (az * bx - ax * bz), w = a * (bx * cy - by * cx) + b * (cx * ay - cy * ax) + c * (ax * by - ay * bx);
    const det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx), l = Math.hypot(u, v, w) * (det < 0 ? -1 : 1);
    if (Math.abs(l) > 1e-6) { N[o] = u / l; N[o + 1] = v / l; N[o + 2] = w / l; } else { N[o] = a; N[o + 1] = b; N[o + 2] = c; }
  }
}
const floats = (a) => { if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) return a.array; const o = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { o[i * 3] = a.getX(i); o[i * 3 + 1] = a.getY(i); o[i * 3 + 2] = a.getZ(i); } return o; };

// ---------------------------------------------------------------- shards
let shardMat = null;
/** The shards' one material: clear faces, bright edges (the opacity is in the vertices). Built with the wreck's programs while the game loads (carkit.js looseMeshes). */
export function shardMaterial() { return (shardMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.2, depthWrite: false })); }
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
  free() { this.mesh.removeFromParent(); const g = this.mesh.geometry; g.deleteAttribute('color'); g.setIndex(null); g.dispose(); }   // (not what it shares)
}

/** Gets the first crash ready while nothing else is going on, a car at a time: its shards cut, and the bending run once on made-up metal, so that the browser has compiled it. */
function warm() {
  const cars = Object.values(DATA.cars), idle = globalThis.requestIdleCallback ?? ((f) => setTimeout(f, 200)), n = 1500, F = new Float32Array(DATA.grid[0] * DATA.grid[1] * DATA.grid[2] * 3), P = new Float32Array(n * 3), N = new Float32Array(n * 3).fill(0.577);
  const next = () => {
    const c = cars.pop(); if (!c) return;
    for (const w of Object.values(c.windows)) for (const f of [true, false]) (w.cuts ??= {})[f] ??= cut(w, f);
    for (let i = 0; i < P.length; i++) P[i] = c.lo[i % 3] + Math.random() * (c.hi[i % 3] - c.lo[i % 3]);
    compose(c, DATA.grid, [0.7, 0.7, 0.7, 0.7], [[0, 0], [0, 0], [0, 0], [0, 0]], F); bendInto({ F, grid: DATA.grid, lo: c.lo, k: DATA.grid.map((g, a) => (g - 1) / (c.hi[a] - c.lo[a])) }, P, N, new Float32Array(n * 3), new Float32Array(n * 3), [0, 0, 0]);
    idle(next);
  };
  idle(next);
}

// ---------------------------------------------------------------- one car's damage
const WHO = new WeakMap();   // a piece of glass as it was made (shared by every car of the model) -> which window each of its triangles is in
const falling = [], queue = new Set(), M = new THREE.Matrix4(), V = new THREE.Vector3();
let bends = 0, glassAt = null;
/** `fn(level, x, z)` is told when glass breaks (main.js: the sound). */
export function onGlass(fn) { glassAt = fn; }

export class Damage {
  /** The damage of `car`, or null where there is nothing to work it out from (bikes, the tank, the box-built cars, the file not here yet). */
  static of(car) {
    if (car.damage) return car.damage;
    const d = DATA?.cars[ALIAS[car.model] || car.model]; if (!d || car.spec.bike || car.spec.tank || (STRETCH.has(car.model) && car.wreck)) return null;
    return (car.damage = new Damage(car, d));
  }
  constructor(car, data) {
    this.car = car; this.data = data; this.amt = [0, 0, 0, 0]; this.shown = [0, 0, 0, 0]; this.focus = [[0, 0], [0, 0], [0, 0], [0, 0]]; this.windows = STRETCH.has(car.model) ? {} : data.windows;
    this.gone = new Map(); this.shots = {}; this.pieces = []; this.F = null; this.rev = 0;
    if (car.fusion) car.fusion.onSplit = () => { this.gather(); this.bend(true); };
    this.gather();
  }
  /** The meshes that bend, each with its shape as it was made and where it stands on the car. (The wheels, the steering wheel and the driver are left alone.) */
  gather() {
    const car = this.car, lod = car.body.children.find((o) => o.isLOD), had = new Map(this.pieces.map((p) => [p.mesh, p])), out = [];
    const walk = (o, m, far) => {
      if (o === car.helm?.pivot || o === car.seat || o.isSprite || o.name === 'glass shards') return;
      const own = o === car.door?.pivot ? m.clone().multiply(M.makeTranslation(o.position.x, o.position.y, o.position.z)) : (o.updateMatrix(), m.clone().multiply(o.matrix));   // (the door as if it were shut)
      if (o.isMesh) { const q = had.get(o); out.push(q || { mesh: o, orig: o.geometry, far, m: own, glass: !Array.isArray(o.material) && o.material.transparent && o.material.opacity < 0.9 }); }
      for (const c of o.children) walk(c, own, far);
    };
    const I = new THREE.Matrix4();
    if (lod) { for (const c of lod.levels[0].object.children) walk(c, I, false); for (const c of lod.levels[1].object.children) walk(c, I, true); } else for (const c of car.body.children) walk(c, I, false);
    for (const p of this.pieces) if (!out.some((q) => q.mesh === p.mesh)) out.push(p);   // (one taken off for now, carfuse.js split: it may come back)
    this.pieces = out;
  }
  /** Struck: `v` how hard (m/s), coming from (lx, lz) in the car's frame (a unit vector towards what it hit), `off` how far towards the nose, `narrow` a post or a tree. */
  blow(v, lx, lz, off, narrow = false) {
    if (v < 2.5) return;
    const a = clamp((v - 2) / 16, 0.03, 1), r = this.car.spec.r, L = this.car.spec.len, add = (z, k, u) => {
      if (k < 0.03) return;
      k = Math.min(1, k); const was = this.amt[z], f = this.focus[z]; this.amt[z] = Math.min(z === NOSE ? 0.8 : 1, was + k * (1 - 0.55 * was)); const part = k / (was + k); f[0] += ((narrow ? 1 : 0) - f[0]) * part; f[1] += (u - f[1]) * part; queue.add(this);
    };
    const f2 = lz * lz, s2 = lx * lx, along = off + lz * r, end = Math.abs(along) / (L / 2);
    if (f2 > 0.2) add(lz > 0 ? NOSE : TAIL, a * f2, lx * r);
    else add(along > 0 ? NOSE : TAIL, a * s2 * clamp((end - 0.5) * 1.3, 0, 0.5), lx * r);                       // (a blow on the wing takes the corner with it)
    add(lx > 0 ? LEFT : RIGHT, a * s2 * (end > 0.6 ? 0.7 : 1.3), clamp(along, -L * 0.3, L * 0.3));
    // the glass: the windscreen crazes, and goes if it was hard; the others go at once or not at all
    if (f2 > 0.4 && lz > 0) { if (v > 12.5) this.shatter('windscreen'); else if (v > 7) this.craze('windscreen'); if (v > 17) { this.side('left', 0.6); this.side('right', 0.6); } }
    if (f2 > 0.4 && lz < 0 && v > 8) this.shatter('rear');
    if (s2 > 0.4 && v > 5.5) { this.side(lx > 0 ? 'left' : 'right', 1); if (v > 13) this.craze('windscreen'); }
  }
  /** Shot at from (x, z), wherever the bullet went: now and then a window on that side goes. */
  fired(x, z) {
    if (Math.random() > 0.22) return;
    const c = this.car, dx = x - c.x, dz = z - c.z, l = Math.hypot(dx, dz) || 1, h = c.heading, lx = (dx * Math.cos(h) - dz * Math.sin(h)) / l, lz = (dx * Math.sin(h) + dz * Math.cos(h)) / l;
    const o = { x: lx * 3 + (Math.random() - 0.5) * 0.9, y: 1.25, z: lz * 3 + (Math.random() - 0.5) * 1.6 }; this.shot(o, { x: -lx, y: 0, z: -lz });
  }
  side(name, chance) { for (const w of Object.keys(this.windows)) if (w.startsWith(name) && Math.random() < chance) this.shatter(w); }
  /** A bullet through the glasshouse, from o along d (the car's frame): the window it goes in by. True if it found one. */
  shot(o, d) {
    let best = null, at = Infinity;
    for (const [name, w] of Object.entries(this.windows)) if (this.gone.get(name) !== 'gone') for (let s = 0; s < w.n; s++) {
      const p = s * w.frames * 3, x = w.P[p] - o.x, y = w.P[p + 1] - o.y, z = w.P[p + 2] - o.z, t = x * d.x + y * d.y + z * d.z; if (t < 0 || t > at) continue;
      if (Math.hypot(x - d.x * t, y - d.y * t, z - d.z * t) < 0.13) { at = t; best = name; }
    }
    if (!best) return false;
    if (best === 'windscreen') { this.craze(best); this.shots[best] = (this.shots[best] || 0) + 1; if (this.shots[best] >= 4) this.shatter(best); } else this.shatter(best);
    return true;
  }
  craze(name) {
    const w = this.windows[name]; if (!w || this.gone.has(name) || this.car.wreck) return;
    const s = new Shards(w, null); s.pose(0, 1, 1.1); this.gone.set(name, 'crazed'); (this.crazed ??= {})[name] = s; this.near().add(s.mesh); queue.add(this); this.tell(0.45);
  }
  near() { return this.car.body.children.find((o) => o.isLOD)?.levels[0].object || this.car.body; }
  shatter(name) {
    const w = this.windows[name], car = this.car; if (!w || this.gone.get(name) === 'gone') return;
    this.crazed?.[name]?.free(); if (this.crazed) delete this.crazed[name];
    this.gone.set(name, 'gone'); if (car.group.parent && !car.offView) {
      const road = new Shards(w, true), stay = new Shards(w, false); this.near().add(stay.mesh);
      car.group.updateMatrixWorld(true); road.mesh.matrixAutoUpdate = false; road.mesh.matrix.copy(car.group.matrixWorld); road.mesh.matrixWorldNeedsUpdate = true; car.group.parent.add(road.mesh);
      falling.push({ road, stay, car, t: 0, vx: car.vx * 0.9, vz: car.vz * 0.9, y: surface.car(car.x, car.z), x: car.x, z: car.z }); while (falling.length > MOST) drop(falling.shift());
    }
    queue.add(this); this.tell(w.n > 80 ? 1 : 0.7);
  }
  shatterAll() { for (const n of Object.keys(this.windows)) this.shatter(n); }
  tell(level) { glassAt?.(level, this.car.x, this.car.z, this.car); }
  /** Puts the damage on the meshes. `now`: at once, all of it that shows already (a window gone, a piece swapped); else a step deeper, for a blow that takes a few frames to go in. */
  bend(now = false) {
    let more = false; const { data, shown } = this;
    if (!now) for (let z = 0; z < 4; z++) {
      const d = this.amt[z] - shown[z]; if (d === 0) continue;
      if (d > 0.4) { shown[z] += d * 0.55; more = true; } else shown[z] = this.amt[z];
      this.rev = (this.rev || 0) + 1;
    }
    const any = shown.some((a) => a > 0.001), grid = DATA.grid;
    if (any && this.at !== this.rev) {
      this.at = this.rev; this.F ??= new Float32Array(grid[0] * grid[1] * grid[2] * 3); compose(data, grid, shown, this.focus, this.F); const s = this.car.spec, big = STRETCH.has(this.car.model);
      const lo = big ? [-s.wid / 2, 0.15, -s.len / 2] : data.lo, hi = big ? [s.wid / 2, 2, s.len / 2] : data.hi; this.B = { F: this.F, grid, lo, k: grid.map((n, a) => (n - 1) / (hi[a] - lo[a])) };
    }
    const lamps = [shown[NOSE] > 0.28, shown[TAIL] > 0.28], H = this.car.halo;
    for (const p of this.pieces) if (!p.far || !more) this.put(p, any, lamps);
    this.axles(shown[NOSE] * 0.24, shown[TAIL] * 0.14);
    if (H?.length === 4) for (let i = 0; i < 4; i++) if (lamps[i & 1]) H[i].scale.setScalar(0);                  // (head, tail, head, tail: no glow from a smashed lamp)
    bends++; return more;
  }
  /** A hard blow on the nose or the tail pushes that axle in with it. */
  axles(front, rear) { const q = this.car.squash; if (q?.length === 4) for (let i = 0; i < 4; i++) q[i].position.z = (q[i].userData.z0 ??= q[i].position.z) + (i < 2 ? -front : rear); }
  put(p, any, lamps) {
    const g0 = p.orig, broken = p.glass && this.gone.size > 0; if (!any && !broken) return;
    let g = p.bent;
    if (!g) {
      g = p.bent = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(g0.attributes)) g.setAttribute(n, a); g.setIndex(g0.index); for (const q of g0.groups) g.addGroup(q.start, q.count, q.materialIndex);
      g.boundingSphere = (g0.boundingSphere || (g0.computeBoundingSphere(), g0.boundingSphere)).clone(); g.boundingSphere.radius += 0.4; p.mesh.geometry = g;
    }
    if (any && p.rev !== this.rev) {
      p.rev = this.rev; const e = p.m.elements, plain = Math.abs(e[0] - 1) + Math.abs(e[5] - 1) + Math.abs(e[10] - 1) < 1e-4;
      if (plain) {
        const P0 = (p.P0 ??= floats(g0.attributes.position)), N0 = (p.N0 ??= floats(g0.attributes.normal));
        if (!p.P) { p.P = new THREE.BufferAttribute(new Float32Array(P0.length), 3); p.N = new THREE.BufferAttribute(new Float32Array(N0.length), 3); g.setAttribute('position', p.P); g.setAttribute('normal', p.N); }
        bendInto(this.B, P0, N0, p.P.array, p.N.array, [e[12], e[13], e[14]]); this.line(p, P0, p.P.array); p.P.needsUpdate = p.N.needsUpdate = true;
      } else { sample(this.B, e[12], e[13], e[14]); p.home ??= p.mesh.position.clone(); if (p.mesh.parent) p.mesh.position.copy(p.home).add(V.set(S[0], S[1], S[2])); }   // (a badge or a sign goes with the metal it is fixed to)
      const kit = g0.attributes.kit;
      if (kit && (lamps[0] || lamps[1])) {
        const K = p.K ??= new THREE.BufferAttribute(new Float32Array(kit.array), 1), C = p.C ??= new THREE.BufferAttribute(new Float32Array(g0.attributes.color.array), 3), z0 = p.m.elements[14];
        for (let i = 0; i < K.count; i++) if ((kit.array[i] === 5 && lamps[0]) || (kit.array[i] === 6 && lamps[1] && g0.attributes.position.getZ(i) + z0 < 0)) { K.array[i] = 2; C.setXYZ(i, 0.035, 0.035, 0.04); }
        g.setAttribute('kit', K); g.setAttribute('color', C); K.needsUpdate = C.needsUpdate = true;
      }
    }
    if (broken) {
      const I = g0.index.array, keep = [], e = p.m.elements, A = p.P0 ??= floats(g0.attributes.position), who = (p.who ??= WHO.get(g0) || (WHO.set(g0, this.whose(I, A, e)), WHO.get(g0)));
      for (let i = 0; i < who.length; i++) if (!who[i] || !this.gone.has(who[i])) keep.push(I[i * 3], I[i * 3 + 1], I[i * 3 + 2]);
      if (p.left !== keep.length) { p.left = keep.length; g.setIndex(new THREE.BufferAttribute(new I.constructor(keep), 1)); p.mesh.visible = keep.length > 0 && !this.car.wreck; }
    }
  }
  /** The black lining behind the skin is made of far bigger triangles, which cannot follow its folds and would show through them: where the metal has moved, it is drawn in from it. */
  line(p, P0, P) {
    const kit = p.orig.attributes.kit?.array, m = p.mesh.material; if (p.far || (!kit && !(m.vertexColors && m.metalness < 0.5 && !m.transparent))) return;
    const e = p.m.elements;
    for (let i = 0, o = 0; o < P.length; i++, o += 3) {
      if (kit && kit[i] !== 2) continue;
      const d = Math.abs(P[o] - P0[o]) + Math.abs(P[o + 1] - P0[o + 1]) + Math.abs(P[o + 2] - P0[o + 2]); if (d < 0.015) continue;
      const x = (P0[o] + e[12]) * 0.6, y = P0[o + 1] + e[13] - 0.45, z = (P0[o + 2] + e[14]) * 0.35, k = Math.min(0.17, d * 1.1) / (Math.hypot(x, y, z) || 1); P[o] -= x * k; P[o + 1] -= y * k; P[o + 2] -= z * k;
    }
  }
  /** Which window each triangle of the glass is in (null: a lamp's glass). */
  whose(I, A, e) {
    const out = [];
    for (let i = 0; i < I.length; i += 3) {
      const c = [0, 1, 2].map((a) => (A[I[i] * 3 + a] + A[I[i + 1] * 3 + a] + A[I[i + 2] * 3 + a]) / 3 + e[12 + a]); let best = null, at = 0.3;
      for (const [name, w] of Object.entries(this.windows)) for (let s = 0; s < w.n; s++) { const p = s * w.frames * 3, d = Math.hypot(w.P[p] - c[0], w.P[p + 1] - c[1], w.P[p + 2] - c[2]); if (d < at) { at = d; best = name; } }
      out.push(best);
    }
    return out;
  }
  /** Are its headlights smashed? */
  get dark() { return this.shown[NOSE] > 0.28; }
  /** As new. */
  mend() {
    this.axles(0, 0);
    for (const p of this.pieces) { if (p.bent) { p.mesh.geometry = p.orig; if (p.glass) p.mesh.visible = true; loose(p.bent, p); } if (p.home) p.mesh.position.copy(p.home); }
    for (const s of Object.values(this.crazed || {})) s.free();
    for (const h of this.car.halo || []) if (h.scale.x === 0) h.scale.setScalar(h.position.z > 0 ? 1.15 : 0.6);
    for (let i = falling.length - 1; i >= 0; i--) if (falling[i].car === this.car) { falling[i].stay?.free(); falling[i].stay = null; }
    if (this.car.fusion) this.car.fusion.onSplit = null; queue.delete(this); this.car.damage = null;
  }
}
/** Lets go of a bent copy without the buffers it shares with the shape it was made from. */
function loose(g, p) { for (const n of Object.keys(g.attributes)) if (![p.P, p.N, p.K, p.C].includes(g.attributes[n])) g.deleteAttribute(n); if (g.index === p.orig.index) g.setIndex(null); g.dispose(); }
function drop(f) { f.road.free(); f.stay?.free(); }

/** Once a frame: at most one car is bent a step further (the player's first), and the shards fall. */
export function updateDamage(dt, mine = null) {
  if (queue.size) {
    let d = mine?.damage && queue.has(mine.damage) ? mine.damage : null; if (!d) for (const q of queue) if (!q.car.offView) { d = q; break; }
    if (d && !d.bend()) queue.delete(d);
  }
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
export const damageStats = () => ({ bends, falling: falling.length, queue: queue.size, ready: !!DATA });
