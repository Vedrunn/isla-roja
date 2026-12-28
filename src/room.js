// A room the camera can be in (the bank's hall): from inside it, what is outside shows only through its doors and windows, so whatever cannot
// be seen through one of them is left out. viewcull.js asks `sees` for the things it culls (buildings, cars, people, trees); graphics.js
// has `hide` take the still meshes nothing else culls (the Capitolio, the ground, the roads) out of the frame. No sun comes in to speak of:
// indoors the figures cast no shadows.
import * as THREE from 'three';

const SMALL = 3;      // m: a ball no bigger than this that reaches into the room is in it
const NEAR = 0.1;     // m: the camera this far inside the walls before the room counts (in a doorway everything is drawn)
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Room {
  /** `local(x, z)` → [u, v] in the room's own frame, `rect` [u0, u1, v0, v1] its walls' inner faces there, `floor` and `ceil` (world y);
   *  `openings`: each its four corners [x, y, z] in the world, in order round it. */
  constructor({ local, rect, floor, ceil, openings }) {
    this.local = local; this.rect = rect; this.floor = floor; this.ceil = ceil; this.openings = openings;
    this.planes = []; this.still = null; this.figures = []; this._c = new THREE.Vector3(); this._box = new THREE.Box3(); this._p = new THREE.Vector3();
  }
  /** Is the camera (at `eye`) in the room? Then what it sees out through each opening is worked out: planes, four sides and the wall.
   *  `frustum` (the camera's), if given: an opening out of the picture shows nothing. */
  enter(eye, frustum = null) {
    const [u, v] = this.local(eye.x, eye.z), [u0, u1, v0, v1] = this.rect;
    if (u < u0 + NEAR || u > u1 - NEAR || v < v0 + NEAR || v > v1 - NEAR || eye.y < this.floor || eye.y > this.ceil) { this.still = null; return false; }
    const e = [eye.x, eye.y, eye.z];
    const open = frustum ? this.openings.filter((q) => { this._box.makeEmpty(); for (const c of q) this._box.expandByPoint(this._p.set(c[0], c[1], c[2])); return frustum.intersectsBox(this._box); }) : this.openings;
    this.planes = open.map((q) => {
      const mid = [0, 1, 2].map((i) => (q[0][i] + q[1][i] + q[2][i] + q[3][i]) / 4);
      const plane = (n, at, towards) => { const k = Math.hypot(...n) || 1, s = dot(n, sub(towards, at)) < 0 ? -1 / k : 1 / k; return [n[0] * s, n[1] * s, n[2] * s, -dot(n, at) * s]; };
      const sides = q.map((c, i) => plane(cross(sub(c, e), sub(q[(i + 1) % 4], e)), e, mid));
      const wall = plane(cross(sub(q[1], q[0]), sub(q[3], q[0])), q[0], [2 * mid[0] - e[0], 2 * mid[1] - e[1], 2 * mid[2] - e[2]]);   // (only what is beyond the wall)
      return [...sides, wall];
    });
    return true;
  }
  /** Is (x, z) within its walls? */
  holds(x, z) { const [u, v] = this.local(x, z), [u0, u1, v0, v1] = this.rect; return u > u0 && u < u1 && v > v0 && v < v1; }
  /** May any of a ball of radius r round (x, y, z) be seen? */
  sees(x, y, z, r) {
    if (this.holds(x, z)) return true;
    const [u, v] = this.local(x, z), [u0, u1, v0, v1] = this.rect;
    if (r <= SMALL && u > u0 - r && u < u1 + r && v > v0 - r && v < v1 + r && y + r > this.floor && y - r < this.ceil) return true;
    return this.planes.some((P) => P.every(([a, b, c, d]) => a * x + b * y + c * z + d >= -r));
  }
  /** Hides the still meshes that cannot be seen and takes the figures' shadows away, for one frame: returns what puts it all back. */
  hide(scene) {
    if (!this.still) {
      this.still = []; this.figures = [];
      scene.traverse((o) => { if (o.isSkinnedMesh) this.figures.push(o); else if (o.isMesh && !o.isInstancedMesh) this.still.push(o); });
    }
    const dim = this.figures.filter((o) => o.castShadow);
    for (const o of dim) o.castShadow = false;
    const out = [], c = this._c;
    for (const o of this.still) {
      if (!o.visible || !o.frustumCulled) continue;
      const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      const m = o.matrixWorld.elements;
      c.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld);
      const k = Math.sqrt(Math.max(m[0] * m[0] + m[1] * m[1] + m[2] * m[2], m[4] * m[4] + m[5] * m[5] + m[6] * m[6], m[8] * m[8] + m[9] * m[9] + m[10] * m[10]));
      if (!this.sees(c.x, c.y, c.z, g.boundingSphere.radius * k)) { o.visible = false; out.push(o); }
    }
    return () => { for (const o of out) o.visible = true; for (const o of dim) o.castShadow = true; };
  }
}
