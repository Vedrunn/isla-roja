// What bullets, fists, boots and blades leave on a car: a hole with the paint chipped off round it, a shallow dent, a cut through the paint, a star in the glass. Every mark is a few numbers
// (what it is, where on the car, how big, which way), and the car's own shader draws it into the paint, the chrome and the glass as they are lit: nothing is laid on top, so nothing can float over
// the metal, flicker against it or stick out past its edge, and there is not one draw call more.
//   where       in the frame of the car as it was MADE (attribute `rest`), so that a mark stays on its spot when the metal there is crushed later on, or the panel swings or comes off
//   which       one integer texture for all the cars, a slot each: a grid of cells over the car, each with the numbers of the marks that reach into it (16 at the most), and the marks themselves.
//               A pixel looks up its own cell and works out only those; a car without marks costs a comparison
//   how far     each line is as wide as the pixel at least and fades by what it covers; where a pixel is wider than most marks they are not looked up at all
//   changing    a new mark rewrites the few rows of the texture it is in (at most 130 KB, mostly 20), nothing else; nothing at all happens from frame to frame
import * as THREE from 'three';

export const KIND = { hole: 1, gouge: 2, dent: 3, slash: 4, scuff: 5, star: 6, line: 7, splat: 8 };
const W = 512, ROWS = 16, SLOTS = 32, NX = 16, NY = 12, NZ = 40, CELLS = NX * NY * NZ, INFO = (ROWS - 1) * W;   // a slot: 15 rows of cells, and a row with 254 marks of two texels and the grid's place
export const MOST = 254;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const data = new Uint32Array(W * ROWS * SLOTS * 4), F = new Float32Array(data.buffer), owners = new Array(SLOTS).fill(null);
export const atlas = new THREE.DataTexture(data, W, ROWS * SLOTS, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
atlas.internalFormat = 'RGBA32UI'; atlas.minFilter = atlas.magFilter = THREE.NearestFilter; atlas.generateMipmaps = false; atlas.unpackAlignment = 4; atlas.needsUpdate = true;
const dirty = new Map(); let sent = 0;   // (slot -> [first row, last row] to send)
const soil = (slot, a, b) => { const d = dirty.get(slot); if (!d) dirty.set(slot, [a, b]); else { if (a < d[0]) d[0] = a; if (b > d[1]) d[1] = b; } };
/** Sends what has changed to the graphics card: once a frame, before it is drawn (main.js). A renderer that has not used the texture yet gets all of it, by three.js. */
export function flushMarks(renderer) {
  if (!dirty.size) return; const p = renderer.properties.get(atlas), gl = renderer.getContext();
  if (p.__webglTexture === undefined || p.__version !== atlas.version) { atlas.needsUpdate = true; dirty.clear(); return; }
  renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D, p.__webglTexture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  for (const [slot, [a, b]] of dirty) { const row = slot * ROWS + a, n = b - a + 1; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, W, n, gl.RGBA_INTEGER, gl.UNSIGNED_INT, data, row * W * 4); sent += n * W * 16; }
  dirty.clear();
}
/** For a renderer that never calls flushMarks (the tests'): all of it, the plain way. */
export function flushAll() { if (dirty.size) { atlas.needsUpdate = true; dirty.clear(); } }

const half = THREE.DataUtils.toHalfFloat, sn = (v) => Math.round(clamp(v, -1, 1) * 32767) & 0xffff;
const oct = (v) => { let [x, y, z] = v; const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= l; y /= l; if (z < 0) { const a = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1), b = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = a; y = b; } return (sn(x) | (sn(y) << 16)) >>> 0; };
const b8 = (v) => Math.round(clamp(v, 0, 1) * 255);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** How far a mark reaches from its middle along each axis (m). */
function reach(m, out) {
  const r = m.k === KIND.hole || m.k === KIND.splat ? m.r * 5 : m.k === KIND.slash || m.k === KIND.line || m.k === KIND.gouge ? m.r * 4 + 0.008 : m.r;
  for (let a = 0; a < 3; a++) out[a] = r + Math.abs(m.d[a]) * (m.k === KIND.star ? 0 : m.l); return out;
}
const R3 = [0, 0, 0], spare = [];   // (spare: the numbers of cars that are gone, used again once no torn-off panel of theirs can still be lying about)

/** The marks on one car (`box`: { lo, hi }, its outside as it was made, m). `at`: where their numbers are in the texture, given to every mesh of the car as attribute `hurt`. */
export class Marks {
  constructor(box) {
    this.list = []; this.slot = -1; this.used = 0; this.attr = spare.length && performance.now() - spare[0].t > 150e3 ? spare.shift().a : new THREE.InstancedBufferAttribute(new Float32Array(1), 1); this.attr.setUsage(THREE.DynamicDrawUsage);
    this.lo = box.lo.map((v) => v - 0.12); this.cs = Math.max((box.hi[0] + 0.12 - this.lo[0]) / NX, (box.hi[1] + 0.12 - this.lo[1]) / NY, (box.hi[2] + 0.12 - this.lo[2]) / NZ);
  }
  get at() { return this.slot < 0 ? 0 : this.slot + 2; }
  /** A slot of the texture, written full (the car that has not been looked at for longest gives its own up; it gets one again when it is seen). */
  settle(now, out = null) {
    this.used = now; if (this.slot >= 0) return true;
    let s = owners.indexOf(null); if (s < 0) { let old = null; for (const o of owners) if ((!out || out(o)) && (!old || o.used < old.used)) old = o; if (!old) return false; s = old.slot; old.leave(); }
    owners[s] = this; this.slot = s; this.write(); this.attr.array[0] = this.at; this.attr.needsUpdate = true; return true;
  }
  leave() { if (this.slot < 0) return; owners[this.slot] = null; this.slot = -1; this.attr.array[0] = 0; this.attr.needsUpdate = true; }
  /** Every cell and mark of it, anew. */
  write() {
    const o = this.slot * ROWS * W * 4; data.fill(0, o, o + ROWS * W * 4); const i = o + (INFO + W - 2) * 4; F[i] = this.lo[0]; F[i + 1] = this.lo[1]; F[i + 2] = this.lo[2]; F[i + 3] = this.cs;
    for (let n = 0; n < this.list.length; n++) this.put(n); soil(this.slot, 0, ROWS - 1);
  }
  /** Mark `n` into the texture: its numbers, and its own number into every cell it reaches. */
  put(n) {
    if (this.slot < 0) return; const m = this.list[n], base = this.slot * ROWS * W * 4, o = base + (INFO + n * 2) * 4; soil(this.slot, ROWS - 1, ROWS - 1);
    F[o] = m.p[0]; F[o + 1] = m.p[1]; F[o + 2] = m.p[2]; data[o + 3] = 0;
    data[o + 4] = (half(m.r) | (half(m.l) << 16)) >>> 0; data[o + 5] = oct(m.n); data[o + 6] = oct(m.d); data[o + 7] = (m.k | (m.seed << 8) | (b8(m.s) << 16) | (b8(m.q) << 24)) >>> 0;
    const c = reach(m, R3), lo = this.lo, cs = this.cs, N = [NX, NY, NZ], a = [0, 0, 0], b = [0, 0, 0]; for (let k = 0; k < 3; k++) { a[k] = clamp(Math.floor((m.p[k] - c[k] - lo[k]) / cs), 0, N[k] - 1); b[k] = clamp(Math.floor((m.p[k] + c[k] - lo[k]) / cs), 0, N[k] - 1); }
    for (let y = a[1]; y <= b[1]; y++) for (let x = a[0]; x <= b[0]; x++) for (let z = a[2]; z <= b[2]; z++) { const i = z + NZ * (x + NX * y); if (this.enter(base + i * 4, n + 1)) { const row = (i / W) | 0; soil(this.slot, row, row); } }
  }
  enter(o, id) {
    let small = -1, size = Infinity;
    for (let k = 0; k < 16; k++) {
      const w = o + (k >> 2), s = (k & 3) * 8, is = (data[w] >>> s) & 255; if (is === id) return false; if (!is) { data[w] = (data[w] | (id << s)) >>> 0; return true; }
      const m = this.list[is - 1], v = (m.k === KIND.scuff ? 0.2 : 1) * (m.r + m.l * 0.2); if (v < size) { size = v; small = k; }
    }
    const m = this.list[id - 1]; if (m.k === KIND.scuff || m.r + m.l * 0.2 <= size) return false; const w = o + (small >> 2), s = (small & 3) * 8; data[w] = ((data[w] & ~(255 << s)) | (id << s)) >>> 0; return true;   // (a crowded spot: the least of them gives way)
  }
  /** How many marks reach into the cell at `p`. */
  crowd(p) { if (this.slot < 0) return 0; const c = p.map((v, a) => Math.floor((v - this.lo[a]) / this.cs)); if (c[0] < 0 || c[1] < 0 || c[2] < 0 || c[0] >= NX || c[1] >= NY || c[2] >= NZ) return 0; const o = (this.slot * ROWS * W + c[2] + NZ * (c[0] + NX * c[1])) * 4; let n = 0; for (let k = 0; k < 16; k++) if ((data[o + (k >> 2)] >>> ((k & 3) * 8)) & 255) n++; return n; }
  /** The nearest mark of kind `k` whose middle is within `r` of `p`, on a face that looks the same way as `n`. */
  near(k, p, r, n) { let best = null, at = r; for (const m of this.list) if (m.k === k && dot(m.n, n) > 0.6) { const d = Math.hypot(m.p[0] - p[0], m.p[1] - p[1], m.p[2] - p[2]); if (d < at) { at = d; best = m; } } return best; }
  /**
   * One more mark: { k: its KIND, p, n: the metal's outward normal, d: the way it runs (along the metal), r: how wide (m; of a hole its radius), l: half its length (m), s: 0..1 how bad, q: 0..1 (a
   * dent's depth in thirtieths of a metre, a hole's slant, a smear's darkness) }. Where there is one like it already that one grows instead: two holes that meet are one ragged hole, a second blow
   * deepens the dent, but by less each time. Returns the mark that is there now.
   */
  add(m) {
    m.d ??= [0, 0, 1]; m.l ??= 0; m.s ??= 0.5; m.q ??= 0; m.seed ??= (Math.random() * 255) | 0;
    { const k = dot(m.d, m.n); let x = m.d[0] - m.n[0] * k, y = m.d[1] - m.n[1] * k, z = m.d[2] - m.n[2] * k, l = Math.hypot(x, y, z); if (l < 1e-3) { x = m.n[1]; y = -m.n[0]; z = 0; l = Math.hypot(x, y); if (l < 1e-3) { x = 1; y = 0; l = 1; } } m.d = [x / l, y / l, z / l]; }   // (along the metal)
    let old = null, grow = null; const mix = (o, w) => { for (let a = 0; a < 3; a++) o.p[a] += (m.p[a] - o.p[a]) * w; };
    if (m.k === KIND.hole || m.k === KIND.splat) { const full = this.crowd(m.p) > 11; old = this.near(m.k, m.p, full ? 0.07 : m.r * 2.3, m.n); if (old) { grow = () => { mix(old, 0.35); old.r = Math.min(m.k === KIND.hole ? 0.034 : 0.02, Math.sqrt(old.r * old.r + m.r * m.r * (full ? 0.35 : 0.75))); old.s = Math.min(1, old.s + 0.22); old.q *= 0.7; }; } }
    else if (m.k === KIND.dent) { old = this.near(m.k, m.p, m.r * 0.7, m.n); if (old) grow = () => { mix(old, 0.25); const deep = m.cap ?? 0.7; if (old.q < deep) old.q = Math.min(deep, old.q + m.q * (1 - old.q / deep) * 0.6); old.r = Math.min(0.19, Math.max(old.r, m.r) * 1.02); old.s = Math.min(1, old.s + m.s * 0.4); }; }
    else if (m.k === KIND.scuff) { old = this.near(m.k, m.p, m.r * 0.5, m.n); if (old) grow = () => { old.s = Math.min(1, old.s + m.s * 0.35); old.q = Math.max(old.q, m.q); }; }
    if (old) { grow(); this.put(this.list.indexOf(old)); return old; }
    if (this.list.length >= MOST) { let i = this.list.findIndex((q) => q.k === KIND.scuff || q.k === KIND.line); if (i < 0) i = 0; this.list.splice(i, 1); this.list.push(m); if (this.slot >= 0) this.write(); return m; }   // (full: the oldest smear goes, or the oldest of all)
    this.list.push(m); this.put(this.list.length - 1); return m;
  }
  /** Takes the marks of glass that has fallen out with it. */
  drop(test) { const n = this.list.length; this.list = this.list.filter((m) => !test(m)); if (this.list.length !== n && this.slot >= 0) this.write(); }
  free() { this.leave(); this.list.length = 0; if (this.attr) spare.push({ a: this.attr, t: performance.now() }); this.attr = null; }
}
export const markStats = () => ({ slots: owners.filter(Boolean).length, marks: owners.reduce((n, o) => n + (o ? o.list.length : 0), 0), sent });

// ---------------------------------------------------------------- the drawing of them
export const MARK_UNIFORMS = { uMarks: { value: atlas } };
/** For the vertex shader. (`hurt` is the slot + 2: an attribute that a mesh does not have reads as 0, or as 1 where some other program has set it.) */
export const MARK_VERTEX = 'attribute vec3 rest; attribute float hurt;\nvarying vec3 vRest; flat varying float vHurt;\n';
export const MARK_VERTEX_MAIN = '\n  vRest = rest; vHurt = hurt;';
/** Common to the metal's and the glass's: the look-up of a pixel's cell, `each` run for every mark in it with p (from its middle), n, t, b (its frame), R, L, S, Q, seed. */
const loop = (each) => `
  int mb = (int(vHurt + 0.5) - 2) * ${ROWS}; vec4 mg = uintBitsToFloat(texelFetch(uMarks, ivec2(${W - 2}, mb + ${ROWS - 1}), 0));
  ivec3 mc = ivec3(floor((vRest - mg.xyz) / mg.w));
  if (all(greaterThanEqual(mc, ivec3(0))) && mc.x < ${NX} && mc.y < ${NY} && mc.z < ${NZ}) {
    int mi = mc.z + ${NZ} * (mc.x + ${NX} * mc.y); uvec4 ids = texelFetch(uMarks, ivec2(mi % ${W}, mb + mi / ${W}), 0);
    if (ids.x != 0u) for (int mk = 0; mk < 16; mk++) {
      uint id = (ids[mk >> 2] >> uint((mk & 3) * 8)) & 255u; if (id == 0u) break;
      int mj = int(id - 1u) * 2; vec3 p = vRest - uintBitsToFloat(texelFetch(uMarks, ivec2(mj, mb + ${ROWS - 1}), 0).xyz); uvec4 mq = texelFetch(uMarks, ivec2(mj + 1, mb + ${ROWS - 1}), 0);
      vec2 rl = unpackHalf2x16(mq.x); float R = rl.x, L = rl.y, seed = float((mq.w >> 8) & 255u), S = float((mq.w >> 16) & 255u) / 255.0, Q = float(mq.w >> 24) / 255.0; int kind = int(mq.w & 255u);
      vec3 n = markDir(mq.y), t = markDir(mq.z), b = cross(n, t); float up = dot(p, n), x = dot(p, t), y = dot(p, b);
${each}
    }
  }`;
const DECODE = `
uniform highp usampler2D uMarks; varying vec3 vRest; flat varying float vHurt;
vec3 markDir(uint u) { vec2 e = unpackSnorm2x16(u); vec3 v = vec3(e, 1.0 - abs(e.x) - abs(e.y)); if (v.z < 0.0) v.xy = (1.0 - abs(v.yx)) * vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0); return normalize(v); }
float markLine(float d, float w, float px) { return clamp((w - d) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / px); }   // how much of a pixel px wide a line of half width w covers, d from its middle
`;
/** Metal: fills mkHole (seen right through: black), mkBare (bare steel), mkPrime (the paint's undercoat, showing at the edge), mkDull (rubbed), mkDark (rubber or lead on it), mkSlope (how the metal's height changes, along the car's axes). */
export const MARK_METAL = DECODE + `
float mkHole = 0.0, mkBare = 0.0, mkPrime = 0.0, mkDull = 0.0, mkDark = 0.0; vec3 mkSlope = vec3(0.0);
float markNoise(vec2 p) { vec2 i = floor(p), w = fract(p); w *= w * (3.0 - 2.0 * w); vec4 h = fract(sin(i.x * 127.1 + i.y * 311.7 + vec4(0.0, 127.1, 311.7, 438.8)) * 43758.5453); return mix(mix(h.x, h.y, w.x), mix(h.z, h.w, w.x), w.y); }
void metalMarks(float px) {${loop(`
      // (three looks at the noise for every mark, whatever kind it is, each kind choosing where: written out in every branch they made the shader take three times as long to build)
      float r = length(vec2(x, y)), u = x / max(L, 1e-4), run = sqrt(max(0.0, 1.0 - u * u)); vec2 q1, q2, q3 = vec2(0.0); bool round = kind == ${KIND.hole} || kind == ${KIND.splat}, line = kind == ${KIND.gouge} || kind == ${KIND.slash};
      if (round ? r > R * 5.0 : line ? abs(u) > 1.05 || abs(y) > R * 4.0 + 0.008 : r > max(R, L)) continue;   // (most of the marks of a cell are not at this pixel)
      if (round) { q1 = vec2(x, y) / R * 0.8; q2 = vec2(x, y) * 210.0; }
      else if (kind == ${KIND.gouge}) { q1 = vec2(x * 160.0, 0.0); q2 = vec2(x, y) * 240.0; }
      else if (kind == ${KIND.dent}) { q1 = vec2(x, y) * 11.0; q2 = vec2(x, y) * 46.0; q3 = vec2(x, y) * 130.0; }
      else if (kind == ${KIND.slash}) { q1 = vec2(x * 70.0, 0.0); q2 = vec2(x, y) * 210.0; q3 = vec2(x * 14.0, 0.0); }
      else { q1 = vec2(x * 22.0, y * 190.0); q2 = vec2(x, y) * 60.0; }
      float n1 = markNoise(q1 + seed * 3.7), n2 = markNoise(q2 + seed * 1.3), n3 = markNoise(q3 + seed * 2.1);
      if (round) {
        if (abs(up) > 0.02 + R || r > R * 5.0) continue;
        float slant = 1.0 + Q * 2.0, e = length(vec2(x / slant, y)), rag = n1 - 0.5, e1 = e * (1.0 + (0.3 + 0.75 * S) * rag), w = R * 2.6;
        float chipR = R * (1.75 + 0.55 * S + 1.7 * n2), chip = markLine(e, chipR, px), near = min(1.0, R * 1.6 / px);
        if (kind == ${KIND.hole}) mkHole = max(mkHole, markLine(e1, R, px));
        else { mkDark = max(mkDark, markLine(e1, R * 2.1, px) * 0.75 * (0.6 + 0.4 * rag)); }
        mkBare = max(mkBare, chip); mkPrime = max(mkPrime, chip * smoothstep(chipR * 0.74, chipR * 0.95, e));
        vec3 way = (t * x + b * y) / max(r, 1e-5); float g = 2.0 * (0.42 * R) * r / (w * w) * exp(-r * r / (w * w));
        if (kind == ${KIND.hole}) g += (0.75 + rag) * (1.0 - smoothstep(R, R * 1.75, e1)); else g += 0.55 * smoothstep(R * 0.2, R * 0.8, e1) * (1.0 - smoothstep(R * 0.8, R * 1.3, e1));
        mkSlope += way * g * near;
      } else if (kind == ${KIND.gouge}) {
        if (abs(up) > 0.03 || abs(x) > L * 1.05) continue;
        float w = R * run * (0.75 + 0.5 * n1), d = abs(y), in1 = markLine(d, w, px);
        mkBare = max(mkBare, markLine(d, w * (1.5 + 1.3 * n2), px)); mkPrime = max(mkPrime, mkBare * (1.0 - in1) * 0.7);
        mkHole = max(mkHole, in1 * smoothstep(0.2, 0.55, u) * smoothstep(0.35, 0.6, S)); mkSlope += b * sign(y) * 0.6 * in1 * smoothstep(0.0, 0.5, d / max(w, 1e-5)) * min(1.0, R * 2.0 / px);
      } else if (kind == ${KIND.dent}) {
        if (abs(up) > 0.03 + R * 0.5 || r > R) continue;
        float k = r / R * (1.0 + 0.36 * (n1 - 0.5)); if (k > 1.0) continue;
        float f = 1.0 - k * k, deep = Q / 30.0, c = y / R + 0.25 * (x / R) * (x / R) - 0.06, near = min(1.0, R * 0.5 / px), fold = exp(-abs(c) * 13.0);   // (a bowl with a crease across it: sheet folds, it does not flow)
        mkSlope += ((t * x + b * y) / max(r, 1e-5) * 4.0 * deep * k * f / R - b * sign(c) * deep * 0.3 * 13.0 / R * fold * f) * near;
        float crack = n2 * 0.55 + n3 * 0.45, on = f * exp(-abs(c) * (7.0 - 4.0 * S)), flake = smoothstep(0.02, 0.05, on * S - crack * 0.72);
        mkBare = max(mkBare, flake * near); mkPrime = max(mkPrime, flake * near * (1.0 - smoothstep(0.05, 0.14, on * S - crack * 0.72))); mkDull = max(mkDull, f * S * 0.5);
      } else if (kind == ${KIND.slash}) {
        if (abs(up) > 0.035 || abs(x) > L) continue;
        run *= smoothstep(-1.0, -0.86, u); float w = R * run * (0.65 + 0.7 * n1);
        float d = abs(y + (n3 - 0.5) * 0.006 + (fract(seed * 0.137) - 0.5) * 0.09 * L * u * u), core = markLine(d, w, px), edge = markLine(d, w * (1.12 + 1.25 * n2 * S), px);
        mkBare = max(mkBare, max(core, edge)); mkPrime = max(mkPrime, edge * (1.0 - core) * 0.6); mkHole = max(mkHole, markLine(d, w * 0.3, px) * smoothstep(0.62, 0.8, S) * smoothstep(0.35, 0.7, run) * 0.9);
        mkSlope += b * sign(y) * (0.45 + 0.5 * S) * markLine(d, w * 1.7, px) * min(1.0, R * 2.5 / px);
      } else if (kind == ${KIND.scuff}) {
        if (abs(up) > 0.03 + R * 0.4) continue;
        float k = length(vec2(x / max(R, L), y / R)); if (k > 1.0) continue;
        float m = (1.0 - k * k) * smoothstep(0.62 - 0.45 * S, 0.92 - 0.3 * S, n1 * 0.6 + n2 * 0.4 + (1.0 - k) * 0.25);
        mkDull = max(mkDull, m * (0.4 + 0.6 * S)); mkDark = max(mkDark, m * Q * S);
      }`)}
}
`;
/** Glass: mkCrack (white with cracks), mkGap (a hole). It has a hash of its own. */
export const MARK_GLASS = DECODE + `
float mkCrack = 0.0, mkGap = 0.0;
float paneHash(float a) { return fract(sin(a * 91.345) * 47453.5453); }
void glassMarks(float px) {${loop(`
      float r = length(vec2(x, y));
      if (kind == ${KIND.star}) {
        if (abs(up) > 0.06 || r > L) continue;
        float rays = 9.0 + floor(mod(seed, 6.0)), th = atan(y, x) / 6.2831853 * rays + rays, c = floor(th + 0.5), h = paneHash(mod(c, rays) + seed * 7.1), h2 = paneHash(mod(c, rays) * 3.3 + seed);
        float a = (c + (h - 0.5) * 0.55 - rays) / rays * 6.2831853, wob = (paneHash(floor(r * 60.0) + h * 40.0) - 0.5) * 0.05, d = abs(sin(atan(y, x) - a + wob * smoothstep(0.0, 0.05, r))) * r, len = L * (0.3 + 0.7 * h2) * (0.55 + 0.45 * S);
        mkCrack = max(mkCrack, markLine(d, 0.0011 * (1.25 - r / L), px) * (1.0 - smoothstep(len * 0.8, len, r)) * 0.85);
        for (int i = 1; i < 4; i++) { float at = R * (1.6 + float(i * i) * (1.2 + 0.5 * h)), side = abs(r * cos(atan(y, x) - a) - at); if (paneHash(c + float(i) * 13.0 + seed) < 0.72 - 0.16 * float(i) + 0.25 * S) mkCrack = max(mkCrack, markLine(side, 0.0008, px) * 0.7 * step(at, len)); }
        float crush = R * (1.5 + 1.3 * paneHash(c + seed * 0.3)); mkCrack = max(mkCrack, (1.0 - smoothstep(crush * 0.75, crush * 1.15 + px, r)) * 0.95); mkGap = max(mkGap, markLine(r, R * 0.62, px));
      } else if (kind == ${KIND.line}) {
        if (abs(up) > 0.05 || abs(x) > L) continue; float u = x / L; mkCrack = max(mkCrack, markLine(abs(y + 0.004 * sin(x * 40.0 + seed)), R * sqrt(max(0.0, 1.0 - u * u)), px) * (0.4 + 0.5 * S));
      }`)}
}
`;
const swap = (src, from, to) => { if (!src.includes(from)) throw new Error(`marks: "${from}" is not in this version's shader`); return src.replace(from, to); };
const done = new WeakSet();
/** Makes a car's glass (or the shards of a crazed pane) show the stars and scratches on it. */
export function starred(m) {
  if (done.has(m)) return m; done.add(m); const was = m.onBeforeCompile, base = m.customProgramCacheKey();
  m.onBeforeCompile = function (s, r) {
    was?.call(this, s, r); Object.assign(s.uniforms, MARK_UNIFORMS);
    s.vertexShader = MARK_VERTEX + swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>${MARK_VERTEX_MAIN}`);
    s.fragmentShader = MARK_GLASS + swap(s.fragmentShader, '#include <normal_fragment_begin>', `if (vHurt > 1.5) {
    float px = max(1e-5, length(fwidth(vRest)) * 0.7); if (px < 0.05) glassMarks(px);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.86, 0.85), mkCrack); diffuseColor.a = mix(mix(diffuseColor.a, 0.9, mkCrack), 0.0, mkGap); roughnessFactor = mix(roughnessFactor, 0.55, mkCrack); metalnessFactor *= 1.0 - mkCrack;
  }
  #include <normal_fragment_begin>`);
  };
  m.customProgramCacheKey = () => base + '|star'; return m;
}
/** Where every vertex of a piece was on the car as it was made: `attr`, its positions, moved by `m` (a Matrix4). One buffer for all the cars of a model. */
const RESTS = new WeakMap();
export function restOf(attr, m) {
  const e = m.elements, still = Math.abs(e[0] - 1) + Math.abs(e[5] - 1) + Math.abs(e[10] - 1) + Math.abs(e[12]) + Math.abs(e[13]) + Math.abs(e[14]) < 1e-6; if (still && attr.itemSize === 3 && !attr.isInterleavedBufferAttribute) return attr;
  let by = RESTS.get(attr); if (!by) RESTS.set(attr, (by = new Map())); const key = e.map((v) => Math.round(v * 2e3)).join(); let a = by.get(key);
  if (!a) { const n = attr.count, A = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const x = attr.getX(i), y = attr.getY(i), z = attr.getZ(i); A[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; A[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; A[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } by.set(key, (a = new THREE.BufferAttribute(A, 3))); }
  return a;
}
