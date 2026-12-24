// Calvin's animation clips, made in Blender (tools/people/anim: the keys, the .blend builder, the export) and read from assets/people/calvin.anim.bin.
// A clip is every frame (30 a second) of the 21 bones of rig.js (local turns; Calvin's rest turns are all the identity), where the hips are, the bend of
// his thirty finger joints, his jaw, and what the game needs to know along it: events (a foot comes down, a blow lands, the door is pulled) and
// curves (how far a door is open, how firmly a hand is tied to something). Clips of the 'people' rig are for the other man in a scene.
//
// A pose ("frame") is { q: 21 x (x y z w), hips: [x, y, z], f: 30 finger angles (left thumb to little finger, then the right), jaw, k (size) }.
import { RIG } from './rig.js';

const URL_ = new URL('../assets/people/calvin.anim.bin', import.meta.url).href, NB = RIG.length;
const clips = new Map();
let loading = null, FPS = 30;

/** Fetch the clips once. Resolves true when they are there; without them everybody moves the old way (posed in code). */
export function loadClips() {
  return (loading ??= fetch(URL_).then((r) => { if (!r.ok) throw new Error(`${URL_}: ${r.status}`); return r.arrayBuffer(); }).then(async (buf) => {
    const b = new Uint8Array(buf, 0, 2);
    if (b[0] === 0x1f && b[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const head = new DataView(buf);
    if (head.getUint32(0, true) !== 0x50494c43) throw new Error('not a CLIP file');   // "CLIP"
    const jl = head.getUint32(8, true), js = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, jl))), base = 12 + jl;
    FPS = js.fps;
    for (const [name, c] of Object.entries(js.clips)) clips.set(name, new Clip(name, c, buf, base));
    for (const [name, to] of Object.entries(js.aliases || {})) if (clips.has(to) && !clips.has(name)) clips.set(name, clips.get(to));   // library names (COMBAT_Idle -> guard)
    return true;
  }).catch((e) => { console.warn('animation clips missing: posing in code', e); return false; }));
}
/** A clip by name, or null (not loaded, or there is none). */
export const clip = (name) => clips.get(name) || null;
export const clipNames = () => [...clips.keys()];

export const newFrame = () => ({ q: new Float32Array(NB * 4).map((_, i) => (i % 4 === 3 ? 1 : 0)), hips: [0, 0.96, 0], f: new Float32Array(30), jaw: 0, k: 1 });
export function copyFrame(a, b) { a.q.set(b.q); a.f.set(b.f); a.hips[0] = b.hips[0]; a.hips[1] = b.hips[1]; a.hips[2] = b.hips[2]; a.jaw = b.jaw; a.k = b.k; return a; }

/** Nlerp one quaternion of `a` towards `b` (both flat arrays, at i and j). */
function turn(a, i, b, j, t) {
  const d = a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3], s = d < 0 ? -t : t, r = 1 - t;
  const x = a[i] * r + b[j] * s, y = a[i + 1] * r + b[j + 1] * s, z = a[i + 2] * r + b[j + 2] * s, w = a[i + 3] * r + b[j + 3] * s, l = Math.hypot(x, y, z, w) || 1;
  a[i] = x / l; a[i + 1] = y / l; a[i + 2] = z / l; a[i + 3] = w / l;
}
/** Blend frame `a` towards `b` by t; `mask` (21 weights) blends some bones more than others, and then the hips stay. */
export function mixFrame(a, b, t, mask = null) {
  if (t <= 0) return a;
  for (let i = 0; i < NB; i++) { const k = mask ? t * mask[i] : t; if (k > 0) turn(a.q, i * 4, b.q, i * 4, k); }
  const hl = mask ? t * mask[8] : t, hr = mask ? t * mask[12] : t;
  for (let i = 0; i < 30; i++) a.f[i] += (b.f[i] - a.f[i]) * (i < 15 ? hl : hr);
  if (!mask || mask[0] > 0) { const k = mask ? t * mask[0] : t; for (let i = 0; i < 3; i++) a.hips[i] += (b.hips[i] - a.hips[i]) * k; a.k += (b.k - a.k) * k; }
  a.jaw += (b.jaw - a.jaw) * (mask ? t * mask[4] : t);
  return a;
}

// the bones (and their other side) for turning a pose into its mirror image
const OTHER = RIG.map(([n]) => { const o = n.startsWith('Left') ? 'Right' + n.slice(4) : n.startsWith('Right') ? 'Left' + n.slice(5) : n; return RIG.findIndex(([m]) => m === o); });
const _q = new Float32Array(NB * 4), _f = new Float32Array(30);
/** The same pose seen in a mirror (left for right). */
export function mirrorFrame(a) {
  _q.set(a.q); _f.set(a.f);
  for (let i = 0; i < NB; i++) { const k = i * 4, o = OTHER[i] * 4; a.q[k] = _q[o]; a.q[k + 1] = -_q[o + 1]; a.q[k + 2] = -_q[o + 2]; a.q[k + 3] = _q[o + 3]; }
  for (let i = 0; i < 15; i++) { a.f[i] = _f[i + 15]; a.f[i + 15] = _f[i]; }
  a.hips[0] = -a.hips[0];
  return a;
}

class Clip {
  constructor(name, c, buf, base) {
    Object.assign(this, { name, n: c.n, loop: c.loop, dur: c.dur, rig: c.rig, events: c.events || [], curves: c.curves || {}, meta: c });
    this.rot = Object.entries(c.rot).map(([b, [off, n]]) => { const i = new Int16Array(buf, base + off, n * 4), a = new Float32Array(n * 4); for (let k = 0; k < a.length; k++) a[k] = i[k] / 32767; return { b: +b, n, a }; });
    this.hips = new Float32Array(buf, base + c.hips, c.n * 3);
    this.f = c.f ? { a: new Uint8Array(buf, base + c.f[0], c.f[1] * 30), n: c.f[1] } : null;
  }
  /** The pose at `t` seconds (a loop goes round, anything else stays on its last frame). */
  sample(t, out) {
    let x = this.loop ? ((t / this.dur) % 1 + 1) % 1 * (this.n - 1) : Math.min(Math.max(t, 0) / this.dur, 1) * (this.n - 1);
    const i = Math.min(x | 0, this.n - 2 < 0 ? 0 : this.n - 2), j = Math.min(i + 1, this.n - 1), u = x - i, q = out.q;
    for (let b = 0; b < NB; b++) { const k = b * 4; q[k] = q[k + 1] = q[k + 2] = 0; q[k + 3] = 1; }
    for (const r of this.rot) {
      const k = r.b * 4, a = r.a, p = r.n > 1 ? i * 4 : 0;
      q[k] = a[p]; q[k + 1] = a[p + 1]; q[k + 2] = a[p + 2]; q[k + 3] = a[p + 3];
      if (r.n > 1 && u > 0) turn(q, k, a, j * 4, u);
    }
    const h = this.hips; for (let c = 0; c < 3; c++) out.hips[c] = h[i * 3 + c] + (h[j * 3 + c] - h[i * 3 + c]) * u;
    if (this.f) { const F = this.f, p = F.n > 1 ? i * 30 : 0, r = F.n > 1 ? j * 30 : 0; for (let c = 0; c < 30; c++) out.f[c] = (F.a[p + c] + (F.a[r + c] - F.a[p + c]) * u) / 100 - 0.4; }
    const lin = (a) => a[i] + (a[j] - a[i]) * u;
    out.jaw = this.meta.jaw ? lin(this.meta.jaw) : 0; out.k = this.meta.k ? lin(this.meta.k) : 1;
    return out;
  }
  /** The value of a named curve at `t` seconds (a number, or `or` when the clip has no such curve). */
  curve(name, t, or = 0) {
    const c = this.curves[name]; if (!c) return or;
    const x = Math.min(Math.max(t, 0) * FPS, c.length - 1), i = x | 0, j = Math.min(i + 1, c.length - 1);
    return c[i][0] + (c[j][0] - c[i][0]) * (x - i);
  }
  /** When an event happens (seconds), or `or`. */
  at(name, or = Infinity) { return this.events.find((e) => e.e === name)?.t ?? or; }
}

/** Put a frame on a person's bones (the turns of the 21, and the hips at `hips`, or where the frame has them). */
export function poseBones(list, frame, hips = frame.hips) {
  for (let b = 0; b < NB; b++) list[b].quaternion.fromArray(frame.q, b * 4);
  list[0].position.set(hips[0], hips[1], hips[2]);
}
