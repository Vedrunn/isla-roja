// What the camera can see: the grass (grass.js), the hero buildings (herobuildings.js), the trees (nmworld.js), the traffic and the crowd
// (main.js, humans.js) leave out what is not in it, from the picture and from the updates that only serve the picture. Three.js already leaves
// out of a frame any mesh outside the view, but an instanced mesh is drawn whole or not at all, and it still works out where every part of
// every car is (thousands of matrices).
// - The view is widened by `pad` on every side: 3° for what is decided in the frame it is drawn in (nothing can pop in: the camera is the one
//   being drawn with), more for what is decided ahead (grass.js refills only after a turn).
// - Behind a wall: `view.occ` (occlusion.js, the main view only) says a ball is wholly behind the buildings' blocks; sphere() then says no, so
//   everything that asks (the cars, the crowd, the trees, the buildings) leaves it out like something out of view. Its shadow still counts (caster).
// - In view OR casting a shadow into it (caster): a building or a tree behind the camera may still darken the street in front of it. Its
//   shadow runs from it away from the light (the shadow cascades' direction, shadows.js) for as far as its height throws it; what neither it
//   nor its shadow reaches is not drawn at all, not even into the shadow maps.
import * as THREE from 'three';
import { occluders } from './occlusion.js';

const MAX_THROW = 260; // m: the longest shadow considered (shadows.js looks no further than that behind a cascade for its casters)

export class View {
  constructor(padDeg = 3) {
    this.pad = THREE.MathUtils.degToRad(padDeg);
    this.frustum = new THREE.Frustum(); this.cam = new THREE.PerspectiveCamera(); this.pos = new THREE.Vector3();
    this.occ = null;     // the depth buffer of what is behind a wall (occlusion.js), or none: then only the frustum counts
    this.rooms = []; this.room = null;   // the rooms the camera can be in (room.js: the bank), and the one it is in
    this.on = false;     // false: not set yet, or not a perspective camera; then everything counts as seen
    this.throwX = 0; this.throwZ = 0; this.shadows = false; // per metre of height, where a shadow falls (setLight)
    this._pv = new THREE.Matrix4(); this._inv = new THREE.Matrix4(); this._f = new Float64Array(24); // (the frustum's planes, flat: they are asked thousands of times a frame)
  }
  /** Takes the camera as it is now (its matrices are brought up to date); `far` (m) cuts it short, if given. */
  set(cam, far = 0) {
    cam.updateMatrixWorld();
    this.pos.setFromMatrixPosition(cam.matrixWorld);
    this.occ?.begin(cam);   // (from the camera itself, not the widened view)
    if (!cam.isPerspectiveCamera) { this.on = false; return this; }
    const v = THREE.MathUtils.degToRad(cam.fov) / 2, h = Math.atan(Math.tan(v) * cam.aspect);
    const v2 = Math.min(v + this.pad, 1.45), h2 = Math.min(h + this.pad, 1.45);
    const c = this.cam; c.fov = THREE.MathUtils.radToDeg(v2 * 2); c.aspect = Math.tan(h2) / Math.tan(v2); c.near = 0.05; c.far = far || cam.far; c.updateProjectionMatrix();
    this.frustum.setFromProjectionMatrix(this._pv.multiplyMatrices(c.projectionMatrix, this._inv.copy(cam.matrixWorld).invert()));
    for (let i = 0; i < 6; i++) { const p = this.frustum.planes[i], F = this._f, o = i * 4; F[o] = p.normal.x; F[o + 1] = p.normal.y; F[o + 2] = p.normal.z; F[o + 3] = p.constant; }
    this.room = this.rooms.find((room) => room.enter(this.pos, this.frustum)) || null;
    this.on = true; return this;
  }
  /** The direction the shadows are cast in (from the light towards the ground), or null: no shadows. */
  setLight(dir) {
    this.shadows = !!dir && dir.y < -0.02;
    if (this.shadows) { this.throwX = -dir.x / dir.y; this.throwZ = -dir.z / dir.y; }
    return this;
  }
  /** Is a ball of radius r round (x, y, z) in the view? */
  sphere(x, y, z, r) {
    if (!this.on) return true;
    const F = this._f;
    for (let o = 0; o < 24; o += 4) if (F[o] * x + F[o + 1] * y + F[o + 2] * z + F[o + 3] < -r) return false;
    return !(this.room && !this.room.sees(x, y, z, r)) && !(this.occ && this.occ.hidden(x, y, z, r));
  }
  /** Is a ball wholly inside the view (then all of what is in it is seen)? */
  inside(x, y, z, r) {
    if (!this.on) return true;
    if (this.room) return false;
    if (this.occ?.active && this.dist(x, z) < 400 + r) return false; // (near enough to hide something behind a wall: each one is tested)
    for (const p of this.frustum.planes) if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < r) return false;
    return true;
  }
  /** Is a Box3 in the view? */
  box(b) { return !this.on || this.frustum.intersectsBox(b); }
  /**
   * Is a ball of radius r round (x, y, z), standing `h` m above the ground at its top, in the view, or its shadow? (The shadow: the ball
   * swept down along the light for as far as h throws it, covered by a row of up to 8 balls; a ball is r plus half its stretch of the sweep.)
   */
  caster(x, y, z, r, h) {
    if (!this.on) return true;
    if (this.sphere(x, y, z, r)) return true;
    if (!this.shadows || h <= 0) return false;
    let dx = this.throwX * h, dy = -h, dz = this.throwZ * h; const L = Math.sqrt(dx * dx + dz * dz);
    if (L > MAX_THROW) { const k = MAX_THROW / L; dx *= k; dy *= k; dz *= k; }
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz), n = Math.min(8, Math.ceil(len / (2 * r))), R = r + len / (2 * n);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; if (this.sphere(x + dx * t, y + dy * t, z + dz * t, R)) return true; }
    return false;
  }
  /** caster() and sphere() for the ball kept at B[o..o+4] (x, y, z, r, h). (Handing five numbers from call to call makes five objects of them, for every tree on the map, every frame.) */
  casterAt(B, o) { return this.caster(B[o], B[o + 1], B[o + 2], B[o + 3], B[o + 4]); }
  sphereAt(B, o) {
    if (!this.on) return true;
    const F = this._f, x = B[o], y = B[o + 1], z = B[o + 2], r = -B[o + 3];
    for (let p = 0; p < 24; p += 4) if (F[p] * x + F[p + 1] * y + F[p + 2] * z + F[p + 3] < r) return false;
    return !(this.occ && this.occ.hidden(x, y, z, B[o + 3]));
  }
  /** How far (x, z) is from the camera, on the ground plane. */
  dist(x, z) { const dx = x - this.pos.x, dz = z - this.pos.z; return Math.sqrt(dx * dx + dz * dz); }
}

/** The view of the frame being drawn: main.js sets it (and the light) each frame once the camera is placed, before anything is culled. */
export const view = new View(3);
view.occ = occluders;
if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('occlusion') === '0') occluders.enabled = false; // ?occlusion=0: off

// Parking: something out of view is taken out of the scene, so that three.js neither draws it (nor its shadow) nor works out its parts'
// matrices (hiding it does not spare that: the scene's matrix update goes through hidden things too), and put back where it was when it is seen.
const parked = new Map(); // object -> the parent it was taken from
/** Takes `obj` out of its parent until unpark. */
export function park(obj) { if (parked.has(obj) || !obj.parent) return; parked.set(obj, obj.parent); obj.parent.remove(obj); }
/** Puts a parked `obj` back. */
export function unpark(obj) { const p = parked.get(obj); if (!p) return; parked.delete(obj); p.add(obj); }
/** Forgets a parked `obj` (it is being thrown away). */
export function forget(obj) { parked.delete(obj); }
// Hidden: an instanced mesh with no copies drawn still costs three.js a draw call (its program, its uniforms) for nothing, so it is hidden;
// so is something left out by hiding it (a helicopter: main.js), where taking it out of the scene would get in the way of its own code.
const shown = new Set();
/** Shows `obj` or hides it. (Whatever calls this owns obj's visibility.) */
export function showIf(obj, seen) { shown.add(obj); obj.visible = seen; }
/** Hides instanced mesh `m` while its count is 0. */
export function showCount(m) { showIf(m, m.count > 0); }

/** Runs fn with everything parked put back and everything hidden here shown for the while (graphics.js: the shader programs are built for all of it ahead of time). */
export function withParked(fn) {
  const all = [...parked]; for (const [o, p] of all) p.add(o);
  const vis = [...shown].map((o) => [o, o.visible]); for (const o of shown) o.visible = true;
  try { return fn(); } finally { for (const [o, p] of all) p.remove(o); for (const [o, v] of vis) o.visible = v; }
}

/**
 * Instanced meshes whose copies are left out one by one: `meshes` all draw the same list of copies (the parts of one kind of tree), `balls`
 * gives each copy's [x, y, z, r, h] (h: its top above the ground), `attrs` names the per-copy attributes of their geometries (besides the
 * matrix and the colour). cull() packs the copies in view (or whose shadow is) at the front of each mesh's buffers, and sends the graphics
 * card only what changed. The copies of many map tiles can share one set, so that the whole map is one draw: put them tile after tile and
 * say what each tile's run is worth (cullRuns).
 */
export class Culled {
  constructor(meshes, balls, attrs = []) {
    this.meshes = meshes; this.n = balls.length; this.flat = new Float64Array(this.n * 5); this.balls = balls.map((b, i) => { this.flat.set(b, i * 5); return this.flat.subarray(i * 5, i * 5 + 5); }); // (one after another in one array: balls[i] is a window onto it)
    this.full = meshes.map((m) => m.instanceMatrix.array.slice());
    this.colors = meshes.map((m) => (m.instanceColor ? m.instanceColor.array.slice() : null));
    this.extra = meshes.map((m) => attrs.map((name) => { const a = m.geometry.attributes[name]; return { a, full: a.array.slice() }; }));
    this.list = new Int32Array(this.n); this.prev = new Int32Array(this.n); this.count = this.n; this.prevCount = this.n;
    for (let i = 0; i < this.n; i++) this.prev[i] = i;
  }
  /** Copy i moved (or changed colour): `m` its matrix, `c` its colour (or null); it is packed again at the next cull. */
  setAt(i, m, c = null) {
    for (let k = 0; k < this.meshes.length; k++) { m.toArray(this.full[k], i * 16); if (c && this.colors[k]) c.toArray(this.colors[k], i * 3); }
    this.prevCount = -1;
  }
  /** `mode`: 1 all of them, 0 none, else each one tested. */
  cull(v = view, mode = -1) {
    let c = 0;
    if (mode === 1) for (let i = 0; i < this.n; i++) this.list[c++] = i;
    else if (mode !== 0) for (let i = 0; i < this.n; i++) { const B = this.flat, o = i * 5; if (v.caster(B[o], B[o + 1], B[o + 2], B[o + 3], B[o + 4])) this.list[c++] = i; }
    this.pack(c);
  }
  /** `runs`: [{ from, to, mode }], the copies from..to-1 and what to do with them (mode as cull's). `within` (m): only those that near the
   *  camera, on the ground plane (the shadows' copies: the cascades reach no further). `shadows` false: only what is itself in view (copies
   *  whose shadows another set draws). */
  cullRuns(runs, v = view, within = Infinity, shadows = true) {
    let c = 0; const B = this.flat, list = this.list, px = v.pos.x, pz = v.pos.z, far = within < Infinity;
    if (within > 0) for (let q = 0; q < runs.length; q++) {
      const { from, to, mode } = runs[q]; if (mode === 0) continue;
      for (let i = from, o = from * 5; i < to; i++, o += 5) {
        if (far) { const dx = B[o] - px, dz = B[o + 2] - pz, R = within + B[o + 3]; if (dx * dx + dz * dz > R * R) continue; }
        if (mode === 1 || (shadows ? v.casterAt(B, o) : v.sphereAt(B, o))) list[c++] = i;
      }
    }
    this.pack(c);
  }
  /** Puts the first `c` copies of the list into the meshes, if they are not there already. */
  pack(c) {
    let same = c === this.prevCount;
    for (let j = 0; same && j < c; j++) same = this.list[j] === this.prev[j];
    if (same) return;
    this.meshes.forEach((m, k) => {
      const A = m.instanceMatrix.array, F = this.full[k], C = this.colors[k], CA = m.instanceColor?.array;
      for (let j = 0; j < c; j++) { const i = this.list[j]; for (let e = 0; e < 16; e++) A[j * 16 + e] = F[i * 16 + e]; if (C) { CA[j * 3] = C[i * 3]; CA[j * 3 + 1] = C[i * 3 + 1]; CA[j * 3 + 2] = C[i * 3 + 2]; } }
      for (const { a, full } of this.extra[k]) { const z = a.itemSize; for (let j = 0; j < c; j++) { const i = this.list[j]; for (let e = 0; e < z; e++) a.array[j * z + e] = full[i * z + e]; } }
      m.count = c; showCount(m);
      if (c) {
        m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, c * 16); m.instanceMatrix.needsUpdate = true;
        if (CA) { m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, c * 3); m.instanceColor.needsUpdate = true; }
        for (const { a } of this.extra[k]) { a.clearUpdateRanges(); a.addUpdateRange(0, c * a.itemSize); a.needsUpdate = true; }
      }
    });
    this.prev.set(this.list.subarray(0, c)); this.prevCount = c;
  }
}

/** A tile whose copies all lie within a ball round (x, y, z) of radius r, standing up to h m: 0 nowhere near the view (nor its shadows),
 *  1 wholly inside it, -1 cut through by its edge (Culled's modes). */
export function tileMode(v, x, y, z, r, h) { return !v.caster(x, y, z, r, h) ? 0 : v.inside(x, y, z, r) ? 1 : -1; }

/** A tile of copies (Culled sets, all within one ball): only the tile the edge of the view cuts through is gone through one copy at a time. */
export function cullTile(sets, x, y, z, r, h, v = view) {
  const mode = tileMode(v, x, y, z, r, h);
  for (const s of sets) s.cull(v, mode);
}
