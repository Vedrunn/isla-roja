// Occlusion culling: what is behind a wall is not drawn (viewcull.js asks `hidden` whenever it asks whether something is in view).
//
// A software depth buffer, small (128×72) and rebuilt each frame: the buildings' solid blocks (a footprint and a height: herobuildings.js adds
// them) near the camera are drawn into it, only the faces towards the camera, each texel keeping the distance of the nearest. A ball
// (a car, a person, a tree, a building) is hidden when its nearest point is farther than the buffer on every texel it could cover.
// Conservative, so that nothing that can be seen is ever left out:
// - the ball's rectangle on the screen is a texel wider on every side, and a little wider again off the axis (a ball is not round on a flat
//   picture); one texel the wall does not wholly cover, or one with no wall, shows it;
// - the blocks are drawn a little smaller than the buildings (`inset`) and no taller than their lowest house;
// - a ball close to the camera, or one with a very large rectangle, is always shown.
import * as THREE from 'three';

const NEAR = 0.3;       // m: the faces are cut off at this distance in front of the camera
const MIN_DEPTH = 2;    // m: a ball whose nearest point is closer than this is always shown
const MAX_TEXELS = 900; // a ball covering more texels than this is always shown (the test would cost more than it saves)

export class Occluders {
  constructor(W = 128, H = 72, range = 260) {
    this.W = W; this.H = H; this.range = range;
    this.z = new Float32Array(W * H);
    this.items = [];          // { n, x: Float64Array, z: Float64Array, y0, y1, cx, cy, cz, r, sign, stamp }
    this.cell = 128; this.grid = new Map(); this._stamp = 0; // coarse spatial hash so begin() only visits nearby blocks
    this.enabled = true;      // switch (G.view.occ.enabled in the console, ?occlusion=0)
    this.active = false;      // a frame has been drawn into the buffer: hidden() may say yes
    this.e = new THREE.Matrix4(); this.inv = this.e.elements; this.cam = new THREE.Vector3();
    this.kx = 1; this.ky = 1; this.tanH = 1; this.tanV = 1;
    this.stats = { occluders: 0, drawn: 0, tests: 0, hidden: 0 }; // (of the last frame)
    this._in = new Float64Array(3 * 16); this._out = new Float64Array(3 * 16); this._p = new Float64Array(3 * 16);
  }

  /**
   * Adds a block: `poly` its footprint [[x, z], ...] (convex, either way round), standing from y0 to y1. It is drawn `inset` m smaller
   * all round (each corner moved towards the middle).
   */
  add(poly, y0, y1, inset = 0) {
    const n = poly.length; let mx = 0, mz = 0;
    for (const [x, z] of poly) { mx += x / n; mz += z / n; }
    const x = new Float64Array(n), z = new Float64Array(n); let area = 0, r = 0;
    for (let i = 0; i < n; i++) {
      const dx = mx - poly[i][0], dz = mz - poly[i][1], d = Math.hypot(dx, dz) || 1, k = Math.min(inset, d * 0.4) / d;
      x[i] = poly[i][0] + dx * k; z[i] = poly[i][1] + dz * k;
    }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += x[i] * z[j] - x[j] * z[i]; r = Math.max(r, Math.hypot(x[i] - mx, z[i] - mz)); }
    if (y1 <= y0 || Math.abs(area) < 1e-6) return;
    const it = { n, x, z, y0, y1, cx: mx, cy: (y0 + y1) / 2, cz: mz, r: Math.hypot(r, (y1 - y0) / 2), sign: area > 0 ? 1 : -1, stamp: 0 };
    this.items.push(it);
    const C = this.cell, x0 = Math.floor((mx - it.r) / C), x1 = Math.floor((mx + it.r) / C), z0 = Math.floor((mz - it.r) / C), z1 = Math.floor((mz + it.r) / C);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const k = i * 65536 + j; let bucket = this.grid.get(k); if (!bucket) this.grid.set(k, (bucket = [])); bucket.push(it);
    }
  }

  /** Draws this frame's blocks into the buffer, as the camera sees them. */
  begin(cam) {
    const s = this.stats; s.occluders = s.drawn = s.tests = s.hidden = 0;
    this.active = false;
    if (!this.enabled || !cam.isPerspectiveCamera || !this.items.length) return;
    cam.updateMatrixWorld(); this.e.copy(cam.matrixWorld).invert();
    this.cam.setFromMatrixPosition(cam.matrixWorld);
    const v = THREE.MathUtils.degToRad(cam.fov) / 2;
    this.tanV = Math.tan(v); this.tanH = this.tanV * cam.aspect;
    this.kx = (0.5 * this.W) / this.tanH; this.ky = (0.5 * this.H) / this.tanV;
    this.z.fill(Infinity);
    const e = this.inv, px = this.cam.x, pz = this.cam.z, R = this.range, fx = Math.sqrt(1 + this.tanH * this.tanH);
    const C = this.cell, gx0 = Math.floor((px - R) / C), gx1 = Math.floor((px + R) / C), gz0 = Math.floor((pz - R) / C), gz1 = Math.floor((pz + R) / C);
    const stamp = ++this._stamp;
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const bucket = this.grid.get(gx * 65536 + gz); if (!bucket) continue;
      for (let b = 0; b < bucket.length; b++) {
        const it = bucket[b];
        if (it.stamp === stamp) continue;
        it.stamp = stamp;
        const dx = it.cx - px, dz = it.cz - pz, reach = R + it.r;
        if (dx * dx + dz * dz > reach * reach) continue;
        s.occluders++;
        const d = -(e[2] * it.cx + e[6] * it.cy + e[10] * it.cz + e[14]);
        if (d < -it.r) continue;
        const xv = e[0] * it.cx + e[4] * it.cy + e[8] * it.cz + e[12];
        if (Math.abs(xv) - it.r * fx > this.tanH * d) continue;
        s.drawn++; this.block(it);
      }
    }
    this.active = true;
  }

  /** The faces of one block towards the camera. */
  block(it) {
    const { n, x, z, y0, y1 } = it, px = this.cam.x, py = this.cam.y, pz = this.cam.z, v = this._in;
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1, dx = x[j] - x[i], dz = z[j] - z[i];
      // the outward normal is (dz, -dx) for a footprint going one way round, the opposite for the other
      if (((px - x[i]) * dz - (pz - z[i]) * dx) * it.sign <= 0) continue;
      this.toView(x[i], y0, z[i], v, 0); this.toView(x[j], y0, z[j], v, 3); this.toView(x[j], y1, z[j], v, 6); this.toView(x[i], y1, z[i], v, 9);
      this.fill(4);
    }
    if (py > y1) { for (let i = 0; i < n; i++) this.toView(x[i], y1, z[i], v, i * 3); this.fill(n); }
  }

  toView(x, y, z, a, o) {
    const e = this.inv;
    a[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; a[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; a[o + 2] = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
  }

  /** The polygon of `n` corners in this._in (view x, y, distance ahead): cut at the near plane, projected, and drawn as a fan of triangles. */
  fill(n) {
    let a = this._in, b = this._out, m = 0;
    for (let i = 0; i < n; i++) { // (Sutherland-Hodgman against distance = NEAR)
      const j = i + 1 === n ? 0 : i + 1, ia = i * 3, ja = j * 3, ei = a[ia + 2] - NEAR, ej = a[ja + 2] - NEAR;
      if (ei >= 0) { b[m * 3] = a[ia]; b[m * 3 + 1] = a[ia + 1]; b[m * 3 + 2] = a[ia + 2]; m++; }
      if ((ei >= 0) !== (ej >= 0)) { const t = ei / (ei - ej); b[m * 3] = a[ia] + (a[ja] - a[ia]) * t; b[m * 3 + 1] = a[ia + 1] + (a[ja + 1] - a[ia + 1]) * t; b[m * 3 + 2] = NEAR; m++; }
    }
    if (m < 3) return;
    const p = this._p, hW = this.W / 2, hH = this.H / 2;
    for (let i = 0; i < m; i++) { const d = b[i * 3 + 2]; p[i * 3] = hW + (b[i * 3] / d) * this.kx; p[i * 3 + 1] = hH - (b[i * 3 + 1] / d) * this.ky; p[i * 3 + 2] = 1 / d; }
    for (let i = 1; i + 1 < m; i++) this.tri(0, i, i + 1);
  }

  /** One triangle (corners a, b, c of this._p: texel x, texel y, 1 / distance): each texel whose middle it covers keeps the nearer distance. */
  tri(a, b, c) {
    const p = this._p, W = this.W, H = this.H, z = this.z;
    const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2], bx = p[b * 3], by = p[b * 3 + 1], bz = p[b * 3 + 2], cx = p[c * 3], cy = p[c * 3 + 1], cz = p[c * 3 + 2];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) return;
    const inv = 1 / area;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      const qy = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const qx = x + 0.5;
        const w0 = ((cx - bx) * (qy - by) - (cy - by) * (qx - bx)) * inv;
        const w1 = ((ax - cx) * (qy - cy) - (ay - cy) * (qx - cx)) * inv;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const d = 1 / (w0 * az + w1 * bz + w2 * cz), k = y * W + x;
        if (d < z[k]) z[k] = d;
      }
    }
  }

  /** Is a ball of radius r round (x, y, z) wholly behind the blocks drawn this frame (so that none of it can be seen)? */
  hidden(x, y, z, r) {
    if (!this.active) return false;
    const e = this.inv, s = this.stats; s.tests++;
    const d = -(e[2] * x + e[6] * y + e[10] * z + e[14]), zn = d - r;
    if (zn < MIN_DEPTH) return false;
    const tx = (e[0] * x + e[4] * y + e[8] * z + e[12]) / d, ty = (e[1] * x + e[5] * y + e[9] * z + e[13]) / d;
    const k = (r / Math.sqrt(d * d - r * r)) * (1 + tx * tx + ty * ty), W = this.W, H = this.H;
    const x0 = Math.max(0, Math.floor(W / 2 + (tx - k) * this.kx) - 1), x1 = Math.min(W - 1, Math.ceil(W / 2 + (tx + k) * this.kx) + 1);
    const y0 = Math.max(0, Math.floor(H / 2 - (ty + k) * this.ky) - 1), y1 = Math.min(H - 1, Math.ceil(H / 2 - (ty - k) * this.ky) + 1);
    if (x1 < x0 || y1 < y0 || (x1 - x0 + 1) * (y1 - y0 + 1) > MAX_TEXELS) return false;
    const buf = this.z;
    for (let j = y0; j <= y1; j++) for (let i = x0, o = j * W; i <= x1; i++) if (buf[o + i] >= zn) return false;
    s.hidden++;
    return true;
  }
}

/** The blocks of the island's buildings, and the picture's depth buffer (herobuildings.js fills it; viewcull.js's `view` asks it). */
export const occluders = new Occluders();
