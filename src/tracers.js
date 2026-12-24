// Bullet trails. A round is not a line drawn from the gun to the target: it is a short, hot streak (a bullet seen through one frame's motion blur)
// that leaves the muzzle and runs out to where the round stops at the bullet's own speed, then is gone. Behind it hangs a faint wake, the air it
// went through, which thins away from the muzzle outward over a fifth of a second.
//
// Every streak is a few camera-facing quads in one shared buffer (one draw call for all of them), rebuilt each frame once the camera is placed:
// - a thickness in metres, but never under MIN_PX on screen (thinner, a far streak would sparkle as it crosses pixel rows); widened, it is
//   dimmed by as much, so a distant one reads as faint, not as a thick line;
// - soft across (a texture with a hot core and warm edges) and along (it comes out of nothing at the tail, is brightest just behind the head);
// - gone where it is right at the lens (first person, the scope), and faded with the fog, since it is added light and fog would light it up.
// The arrival is held to MAX_TRAVEL at most, because the game settles the hit on the frame of the shot: the spark at the far end must not come
// before the bullet that made it.
import * as THREE from 'three';

/** How a trail looks: speed m/s, width m, alpha (brightness of the streak), streak s (its length, in time at its speed), wake (the wake's alpha), wakeLife s. */
export const TRACER_DEFAULTS = { speed: 600, width: 0.013, alpha: 0.55, streak: 0.012, wake: 0.09, wakeLife: 0.2, warm: 0.5 };
const MAX = 192;            // trails at once
const QUADS = MAX * 3;      // a streak is two quads, its wake one
const MIN_PX = 1.5;         // narrowest a streak is drawn (device pixels)
const GLOW = 2.6;           // brightness of the hot core (HDR: above 1 it reads against a sunlit wall and blooms a touch)
const MAX_TRAVEL = 0.09;    // longest a round takes to arrive (s)
const MIN_STREAK = 1.2, MAX_STREAK = 9; // streak length limits (m)

function trailTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 2;
  const g = c.getContext('2d'), img = g.createImageData(64, 2);
  for (let x = 0; x < 64; x++) {
    const t = (x + 0.5) / 32 - 1, core = Math.exp(-t * t * 26), body = Math.exp(-t * t * 5.5);
    for (let y = 0; y < 2; y++) { // (white-hot in the middle, warm at the edges, nothing at the very edge)
      const i = (y * 64 + x) * 4;
      img.data[i] = 255; img.data[i + 1] = Math.round(255 * (0.78 + 0.22 * core)); img.data[i + 2] = Math.round(255 * (0.5 + 0.48 * core));
      img.data[i + 3] = Math.round(255 * Math.min(1, body * (1 - Math.abs(t) ** 6)));
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  return tex;
}

const _side = new THREE.Vector3(), _to = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

export class Tracers {
  constructor(scene) {
    this.scene = scene; this.list = [];
    const geo = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(QUADS * 12); this.col = new Float32Array(QUADS * 16);
    const uv = new Float32Array(QUADS * 8), idx = new Uint16Array(QUADS * 6);
    for (let q = 0; q < QUADS; q++) {
      uv.set([0, 0, 1, 0, 0, 1, 1, 1], q * 8);
      const v = q * 4; idx.set([v, v + 2, v + 1, v + 2, v + 3, v + 1], q * 6);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({ map: trailTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true });
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'tracers';
    scene.add(this.mesh);
  }

  /** A round from `from` to `to` (world points; copied). `look`: TRACER_DEFAULTS and the gun's own. */
  add(from, to, look = TRACER_DEFAULTS) {
    const len = from.distanceTo(to); if (len < 0.05) return;
    if (this.list.length >= MAX) this.list.shift();
    const speed = Math.max(look.speed, len / MAX_TRAVEL);
    this.list.push({
      from: from.clone(), dir: _to.subVectors(to, from).divideScalar(len).clone(), len, speed, t: 0, drawn: false,
      L: Math.min(MAX_STREAK, Math.max(MIN_STREAK, look.speed * look.streak), len * 0.7), // (the streak is as long as the true bullet would blur)
      width: look.width, alpha: look.alpha, wake: look.wake, wakeLife: look.wakeLife, warm: look.warm ?? 0.5,
    });
  }
  clear() { this.list.length = 0; this.geo.setDrawRange(0, 0); }

  /** Age the trails by dt and build them for `camera` (call once the camera has been placed for the frame). fog: the scene's (linear) fog. */
  update(dt, camera, pxHeight, fog) {
    const cam = camera.position, kPx = MIN_PX * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / Math.max(1, pxHeight);
    this.cam = cam; this.kPx = kPx; this.fog = fog; this.q = 0;
    let keep = 0;
    for (const r of this.list) {
      r.t += dt;
      if (!r.drawn) r.t = Math.min(r.t, (r.len + r.L * 0.4) / r.speed); // (a long frame, or a short shot: its first frame still shows the streak, reaching the impact)
      const run = r.speed * r.t, head = Math.min(r.len, run), tail = Math.min(r.len, Math.max(0, run - r.L));
      const streakOn = tail < r.len || !r.drawn, wakeEnd = r.len / r.speed + r.wakeLife;
      if (!streakOn && r.t > wakeEnd) continue;  // done
      this.list[keep++] = r;
      if (streakOn) { // the streak: nothing at its tail, brightest just behind the head, a softer head (the blur of a moving point)
        const mid = Math.max(tail, head - Math.min(r.L * 0.18, (head - tail) * 0.5));
        this.seg(r, tail, mid, 0, 1, 1, 1);
        this.seg(r, mid, head, 1, 0.45, 1, 0.8);
        r.drawn = true;
      }
      if (r.wake > 0 && tail > 0.01) { // the wake: from the muzzle to the streak's tail, fading from the oldest end
        const fade = (x) => Math.max(0, 1 - (r.t - x / r.speed) / r.wakeLife), x0 = Math.max(0, r.speed * (r.t - r.wakeLife));
        if (x0 < tail) this.seg(r, x0, tail, fade(x0) * r.wake, fade(tail) * r.wake, 0.6, 0.6, true);
      }
    }
    this.list.length = keep;
    this.geo.setDrawRange(0, this.q * 6);
    if (this.q) { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true; }
  }

  /** One quad of round r, from x0 to x1 metres along it, with alpha a0 .. a1 (times r.alpha unless `raw`) and width scales w0, w1. */
  seg(r, x0, x1, a0, a1, w0, w1, raw = false) {
    if (x1 - x0 < 1e-3 || this.q >= QUADS) return;
    const A = _a.copy(r.from).addScaledVector(r.dir, x0), B = _b.copy(r.from).addScaledVector(r.dir, x1);
    const q = this.q++, P = this.pos, C = this.col;
    const k = raw ? 1 : r.alpha;
    this.edge(r, A, a0 * k, w0, P, C, q * 4);
    this.edge(r, B, a1 * k, w1, P, C, q * 4 + 2);
  }
  /** The two corners of a quad at point X (vertices i, i + 1). */
  edge(r, X, alpha, wScale, P, C, i) {
    const cam = this.cam, d = X.distanceTo(cam);
    _side.subVectors(X, cam).cross(r.dir); // across the trail, square to the view
    const sl = _side.length();
    if (sl < 1e-6) { _side.set(r.dir.z, 0, -r.dir.x); if (_side.lengthSq() < 1e-8) _side.set(1, 0, 0); else _side.normalize(); } else _side.divideScalar(sl);
    const want = r.width * wScale, min = this.kPx * d, w = Math.max(want, min);
    let a = alpha * Math.sqrt(Math.min(1, want / w));                                       // (widened to a pixel: dimmed to match, a little less than its share, as the eye sees a thin bright line)
    a *= smooth(0.5, 2.2, d);                                                                 // (not across the lens)
    if (this.fog?.isFog) a *= 1 - smooth(this.fog.near * 0.6, this.fog.far, d);                    // (fades into the haze)
    const h = w * 0.5, j = i * 3, c = i * 4, warm = r.warm;
    const R = GLOW, G = GLOW * (0.9 - 0.12 * warm), Bc = GLOW * (0.78 - 0.3 * warm);                              // (a warm white: brass and burning powder, not a laser)
    P[j] = X.x - _side.x * h; P[j + 1] = X.y - _side.y * h; P[j + 2] = X.z - _side.z * h;
    P[j + 3] = X.x + _side.x * h; P[j + 4] = X.y + _side.y * h; P[j + 5] = X.z + _side.z * h;
    C[c] = C[c + 4] = R; C[c + 1] = C[c + 5] = G; C[c + 2] = C[c + 6] = Bc; C[c + 3] = C[c + 7] = a;
  }
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
