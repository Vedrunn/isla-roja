// What the camera can see, a little widened: the grass (grass.js), the traffic and the crowd (main.js, humans.js) leave out what is not in
// it, from the picture and from the updates that only serve the picture. Three.js already leaves out of a frame any mesh outside the view,
// but it still works out where every part of every car is (thousands of matrices), and an instanced mesh is drawn whole or not at all.
// The view is widened by `pad` on every side (10°): something just off the edge is kept, so a turn does not show it popping in.
import * as THREE from 'three';

export class View {
  constructor(padDeg = 10) {
    this.pad = THREE.MathUtils.degToRad(padDeg);
    this.frustum = new THREE.Frustum(); this.cam = new THREE.PerspectiveCamera(); this.pos = new THREE.Vector3();
    this.on = false; // false: not set yet, or not a perspective camera; then everything counts as seen
    this._pv = new THREE.Matrix4(); this._inv = new THREE.Matrix4(); this._s = new THREE.Sphere();
  }
  /** Takes the camera as it is now (its matrices are brought up to date); `far` (m) cuts it short, if given. */
  set(cam, far = 0) {
    cam.updateMatrixWorld();
    this.pos.setFromMatrixPosition(cam.matrixWorld);
    if (!cam.isPerspectiveCamera) { this.on = false; return this; }
    const v = THREE.MathUtils.degToRad(cam.fov) / 2, h = Math.atan(Math.tan(v) * cam.aspect);
    const v2 = Math.min(v + this.pad, 1.45), h2 = Math.min(h + this.pad, 1.45);
    const c = this.cam; c.fov = THREE.MathUtils.radToDeg(v2 * 2); c.aspect = Math.tan(h2) / Math.tan(v2); c.near = 0.05; c.far = far || cam.far; c.updateProjectionMatrix();
    this.frustum.setFromProjectionMatrix(this._pv.multiplyMatrices(c.projectionMatrix, this._inv.copy(cam.matrixWorld).invert()));
    this.on = true; return this;
  }
  /** Is a ball of radius r round (x, y, z) in the widened view? */
  sphere(x, y, z, r) { if (!this.on) return true; this._s.center.set(x, y, z); this._s.radius = r; return this.frustum.intersectsSphere(this._s); }
  /** Is a Box3 in the widened view? */
  box(b) { return !this.on || this.frustum.intersectsBox(b); }
  /** How far (x, z) is from the camera, on the ground plane. */
  dist(x, z) { return Math.hypot(x - this.pos.x, z - this.pos.z); }
}

/** The view of the frame being drawn: main.js sets it each frame once the camera is placed. */
export const view = new View(10);

// Parking: something out of view is taken out of the scene, so that three.js neither draws it (nor its shadow) nor works out its parts'
// matrices (hiding it does not spare that: the scene's matrix update goes through hidden things too), and put back where it was when it is seen.
const parked = new Map(); // object -> the parent it was taken from
/** Takes `obj` out of its parent until unpark. */
export function park(obj) { if (parked.has(obj) || !obj.parent) return; parked.set(obj, obj.parent); obj.parent.remove(obj); }
/** Puts a parked `obj` back. */
export function unpark(obj) { const p = parked.get(obj); if (!p) return; parked.delete(obj); p.add(obj); }
/** Forgets a parked `obj` (it is being thrown away). */
export function forget(obj) { parked.delete(obj); }
/** Runs fn with everything parked put back for the while (graphics.js: the shader programs are built for all of it ahead of time). */
export function withParked(fn) {
  const all = [...parked]; for (const [o, p] of all) p.add(o);
  try { return fn(); } finally { for (const [o, p] of all) p.remove(o); }
}
