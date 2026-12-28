// The cabins of the cars: dashboards, seats, doors, wheels and all, a different one in every model. They are built in Blender (tools/interiors), fitted to
// each car's own body, and come as assets/interiors/<car>.bin.gz with up to three levels:
//   0  everything, in pieces (cabin, driver's door, steering wheel, needles), for whoever sits in it, stands at its open door or looks in from beside it
//   1  the same cabin drawn plainer, one mesh, up to where the car itself changes to its far model (whose windows are opaque)
//   2  seats and dashboard only, for the cars without a roof beyond that
// One material per trim: its shader looks the surface (leatherette, cloth, chrome, wood ...) up in a texture array by a number in the corner, and its colour in a
// table of the trim's own, so a whole cabin is one draw call. How much of the sky each corner sees through the windows was worked out in Blender too: the
// world's own light is dimmed by it, or a closed car would be as bright inside as out.
import * as THREE from 'three';

const DIR = new URL('../assets/interiors/', import.meta.url).href;
export const CABINS = ['sedan', 'coupe', 'cabrio', 'taxi', 'muscle', 'volga', 'chevy', 'police', 'm715'];
const NEAR = 7.5, HANDS = 11;                     // metres: up to where everything is drawn; up to where an open door still shows it
const SLOTS = 25, MIRROR = 24, METAL = [1, 10, 11], DIALS = 31;
const cabins = new Map(), GLOW = { value: 0 }, FILL = { value: 0 }, SHEETS = { surf: { value: null }, bump: { value: null }, dials: { value: null } };
let loading = null, blank = null;

const unzip = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2); return h[0] === 0x1f && h[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b; };

/** Everything the cabins need, once. A car made before it is there has none (the game waits for it while loading). */
export function loadInteriors() {
  return (loading ??= Promise.all([surfaces(), dials(), ...CABINS.map((n) => unzip(`${DIR}${n}.bin.gz`).then((b) => cabins.set(n, new Shape(b))).catch((e) => console.warn('no cabin for', n, e.message)))]));
}
async function dials() { const t = await new THREE.TextureLoader().loadAsync(DIR + 'dials.webp'); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; SHEETS.dials.value = t; }

/** The two texture arrays: colour + roughness (BC3) and slope (BC5), with all their smaller sizes. */
async function surfaces() {
  const buf = await unzip(DIR + 'surfaces.bin.gz'), d = new DataView(buf), size = d.getUint16(4, true), layers = d.getUint16(6, true), levels = d.getUint16(8, true); let o = 10;
  const gl = document.createElement('canvas').getContext('webgl2'), packed = !!gl?.getExtension('WEBGL_compressed_texture_s3tc') && !!gl?.getExtension('EXT_texture_compression_rgtc'); gl?.getExtension('WEBGL_lose_context')?.loseContext();
  const read = (format, loose) => {
    const mips = []; for (let m = 0, s = size; m < levels; m++, s >>= 1) { const n = Math.max(1, s >> 2) ** 2 * 16 * layers; mips.push({ data: new Uint8Array(buf, o, n), width: s, height: s }); o += n; }
    let t;
    if (packed) { t = new THREE.CompressedArrayTexture(mips, size, size, layers, format, THREE.UnsignedByteType); t.minFilter = THREE.LinearMipmapLinearFilter; }
    else { t = new THREE.DataArrayTexture(unblock(mips[1], layers, loose), size >> 1, size >> 1, layers); t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; }   // (a card without these formats: unpacked, at half size)
    t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t;
  };
  SHEETS.surf.value = read(THREE.RGBA_S3TC_DXT5_Format, true); SHEETS.bump.value = read(THREE.RED_GREEN_RGTC2_Format, false);
}
function unblock({ data, width: s }, layers, colour) {
  const out = new Uint8Array(s * s * 4 * layers), n = s >> 2, v = new Float32Array(8), rgb = [];
  const ramp = (p) => { const a = data[p], b = data[p + 1]; v[0] = a; v[1] = b; for (let i = 1; i < 7; i++) v[i + 1] = ((7 - i) * a + i * b) / 7; };
  const step = (p, i) => { const bit = 16 + i * 3, w = data[p + (bit >> 3)] | ((data[p + (bit >> 3) + 1] ?? 0) << 8); return v[(w >> (bit & 7)) & 7]; };
  for (let l = 0, p = 0; l < layers; l++) for (let by = 0; by < n; by++) for (let bx = 0; bx < n; bx++, p += 16) {
    const at = (i) => (l * s * s + (by * 4 + (i >> 2)) * s + bx * 4 + (i & 3)) * 4;
    ramp(p); for (let i = 0; i < 16; i++) { const k = step(p, i); if (colour) out[at(i) + 3] = k; else { out[at(i)] = k; out[at(i) + 3] = 255; } }
    if (!colour) { ramp(p + 8); for (let i = 0; i < 16; i++) out[at(i) + 1] = step(p + 8, i); continue; }
    for (const [j, q] of [[0, p + 8], [1, p + 10]]) { const c = data[q] | (data[q + 1] << 8); rgb[j] = [((c >> 11) * 255) / 31, (((c >> 5) & 63) * 255) / 63, ((c & 31) * 255) / 31]; }
    rgb[2] = rgb[0].map((x, k) => (2 * x + rgb[1][k]) / 3); rgb[3] = rgb[0].map((x, k) => (x + 2 * rgb[1][k]) / 3);
    for (let i = 0; i < 16; i++) { const c = rgb[(data[p + 12 + (i >> 2)] >> ((i & 3) * 2)) & 3]; for (let k = 0; k < 3; k++) out[at(i) + k] = c[k]; }
  }
  return out;
}

const spread = (a, k) => { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] / k; return o; };
/** One car's cabin as it comes from its file. */
class Shape {
  constructor(buf) {
    const d = new DataView(buf), n = d.getUint32(4, true); Object.assign(this, JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)))); this.buf = buf; this.o = 8 + n; this.made = new Map(); this.read = new Map();
  }
  part(lod, name) {
    const id = `${lod}|${name}`; if (this.read.has(id)) return this.read.get(id); const q = this.lods[lod][name], b = this.buf, o = this.o, p = new Int16Array(b, o + q.p, q.nv * 3), m = new Int8Array(b, o + q.n, q.nv * 3), t = new Int16Array(b, o + q.t, q.nv * 2);
    const out = { pos: spread(p, 8000), nor: spread(m, 127), uv: spread(t, 1024), cab: new Uint8Array(b, o + q.c, q.nv * 4), idx: new Uint16Array(b, o + q.i, q.ni) }; if (!lod) this.read.set(id, out); return out;
  }
  /** A piece as geometry, or (name null) all of them in one, each where it stands ('-door': all but the driver's door). `shift`: the frame it hangs in. */
  geo(lod, name = null, shift = null) {
    const key = `${lod}|${name}|${shift || ''}`; if (this.made.has(key)) return this.made.get(key); const less = name?.[0] === '-' ? name.slice(1) : null; if (less) name = null;
    const names = name ? [name] : Object.keys(this.lods[lod]).filter((k) => k !== less), parts = names.map((k) => [k, this.part(lod, k)]), nv = parts.reduce((a, [, q]) => a + q.pos.length / 3, 0), ni = parts.reduce((a, [, q]) => a + q.idx.length, 0);
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), cab = new Uint8Array(nv * 4), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, i = 0;
    for (const [k, q] of parts) {
      pos.set(q.pos, v * 3); nor.set(q.nor, v * 3); uv.set(q.uv, v * 2); cab.set(q.cab, v * 4); for (let j = 0; j < q.idx.length; j++) idx[i + j] = q.idx[j] + v;
      const at = !name && k === 'wheel' ? this.helm : shift && [-shift[0], -shift[1], -shift[2]]; if (at) for (let j = v; j < v + q.pos.length / 3; j++) { pos[j * 3] += at[0]; pos[j * 3 + 1] += at[1]; pos[j * 3 + 2] += at[2]; }
      v += q.pos.length / 3; i += q.idx.length; if (!lod) this.read.delete(`0|${k}`);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('cab', new THREE.BufferAttribute(cab, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); this.made.set(key, g); return g;
  }
  /** What a fire leaves of it: seats, dashboard, wheel and floor. The linings of the roof and the sides are burned away (and would come out through the buckled metal: wreck.js). */
  char() {
    if (this.burnt) return this.burnt; const g = this.geo(1, '-door'), P = g.attributes.position.array, I = g.index.array, keep = [], top = this.eye - 0.28;
    for (let i = 0; i < I.length; i += 3) { let x = 0, y = 0; for (let k = 0; k < 3; k++) { x = Math.max(x, Math.abs(P[I[i + k] * 3])); y = Math.max(y, P[I[i + k] * 3 + 1]); } if (x < 0.66 && y < top) keep.push(I[i], I[i + 1], I[i + 2]); }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); o.setAttribute('normal', g.attributes.normal); o.setIndex(keep); o.boundingSphere = g.boundingSphere; return (this.burnt = o);
  }
}

// ---------------------------------------------------------------- the material
const swap = (src, from, to) => { if (!src.includes(from)) throw new Error(`interiors: "${from}" is not in this version's shader`); return src.replace(from, to); };
const mats = new Map();
const HEAD = `precision highp sampler2DArray;
uniform sampler2DArray uSurf, uBump; uniform sampler2D uDials; uniform float uGlow, uFill;
varying vec3 vTint; varying vec2 vCabUv; varying vec2 vLight; flat varying int vLayer; flat varying int vSlot;
`;
/** The one material of a cabin in these colours. */
function cabinMaterial(name, trim, c1, c2) {
  const key = `${name}|${trim}|${c1}|${c2}`; if (mats.has(key)) return mats.get(key);
  const S = cabins.get(name), T = S.trims[trim], table = S.slots.map((s) => {
    const own = { chrome: '#cfccc2', rubber: '#24221f', black: '#151413', lit: '#ffffff', print: '#ffffff', metal: '#a9a69b', red: '#c4361f', under: '#0f0e0d', mirror: '#e4e6e6' }, hex = T[s] ?? own[s] ?? '#808080';
    return new THREE.Color(hex === 'paint1' || s === 'paint1' ? c1 : hex === 'paint2' || s === 'paint2' ? c2 : hex);
  });
  while (table.length < SLOTS) table.push(new THREE.Color(0.5, 0.5, 0.5));
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); m.name = 'cabin'; m.userData.cabin = true;
  const tint = { value: table.map((c) => new THREE.Vector3(c.r, c.g, c.b)) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTint: tint, uSurf: SHEETS.surf, uBump: SHEETS.bump, uDials: SHEETS.dials, uGlow: GLOW, uFill: FILL });
    s.vertexShader = `attribute vec4 cab;\nuniform vec3 uTint[${SLOTS}];\nvarying vec3 vTint; varying vec2 vCabUv; varying vec2 vLight; flat varying int vLayer; flat varying int vSlot;\n` + swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
  vLayer = int(cab.x + 0.5); vSlot = int(cab.y + 0.5); vTint = uTint[vSlot]; vLight = cab.zw / 255.0; vCabUv = vLayer == ${DIALS} ? uv / 16.0 : uv;`);
    let f = s.fragmentShader;
    f = swap(f, '#include <map_fragment>', `vec4 cabT; vec2 cabN = vec2(0.0); bool cabDial = vLayer == ${DIALS};
  vec2 cabX = dFdx(vCabUv), cabY = dFdy(vCabUv);
  if (cabDial) { cabT = vec4(textureGrad(uDials, vCabUv, cabX, cabY).rgb, vSlot == 15 ? 0.16 : 0.62); diffuseColor.rgb = cabT.rgb; }
  else { cabT = textureGrad(uSurf, vec3(vCabUv, float(vLayer)), cabX, cabY); diffuseColor.rgb = vTint * cabT.rgb * 2.0; cabN = textureGrad(uBump, vec3(vCabUv, float(vLayer)), cabX, cabY).rg * 2.0 - 1.0; }`);
    f = swap(f, '#include <roughnessmap_fragment>', `float roughnessFactor = cabT.a; if (vSlot == ${MIRROR}) { roughnessFactor = 0.04; cabN = vec2(0.0); diffuseColor.rgb = vTint; }`);
    f = swap(f, '#include <metalnessmap_fragment>', `float metalnessFactor = !cabDial && (${METAL.map((l) => `vLayer == ${l}`).join(' || ')}) ? 0.92 : vSlot == ${MIRROR} ? 1.0 : 0.0;`);
    f = swap(f, '#include <normal_fragment_maps>', `if (!cabDial && dot(cabN, cabN) > 0.0) {
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), q1p = cross(q1, normal), q0p = cross(normal, q0);
    vec3 T = q1p * cabX.x + q0p * cabY.x, B = q1p * cabX.y + q0p * cabY.y; float det = max(dot(T, T), dot(B, B)), k = det == 0.0 ? 0.0 : inversesqrt(det);
    normal = normalize(T * (cabN.x * k) + B * (cabN.y * k) + normal * sqrt(max(0.0, 1.0 - dot(cabN, cabN))));
  }`);
    f = swap(f, 'vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vec3(0.0);');
    f = swap(f, '#include <aomap_fragment>', `float cabAo = vLight.x, cabSky = vLight.y; if (vSlot == ${MIRROR}) cabAo = cabSky = 1.0;
  float direct = smoothstep(0.0, 0.10, cabSky);                                 // (nothing outside lights a corner that no window can see)
  reflectedLight.directDiffuse *= mix(0.12, 1.0, direct); reflectedLight.directSpecular *= direct;
  float room = cabAo * (cabSky * 1.6 + 0.62);                                    // the sky through the windows, and what the cabin itself throws back
  reflectedLight.indirectDiffuse *= min(room, 1.0); reflectedLight.indirectSpecular *= min(cabAo * (cabSky * 1.7 + 0.42), 1.0);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor * 0.6) * uFill * (0.4 + 0.6 * cabAo);
  if (vSlot == 15) totalEmissiveRadiance += cabT.rgb * uGlow * vec3(1.0, 0.86, 0.62);`);
    s.fragmentShader = HEAD + f;
  };
  m.customProgramCacheKey = () => 'cabin'; mats.set(key, m); return m;
}
/** After dark the dials are lit (k 0..1), in every car whose lamps are on. */
export function setInteriorGlow(k) { GLOW.value = 0.9 * k; FILL.value = 0.010 * k; }

// ---------------------------------------------------------------- in a car
const _v = new THREE.Vector3();
const trimOf = (S, c1, c2) => { let h = 7; for (const ch of c1 + c2) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return (h >>> 3) % S.trims.length; };
export class Cabin {
  /** `lod`: the car's CarLOD, `fusion`: its meshes joined (carfuse.js), `door`, `helm`: as makeCar has them; `body`: what the needles and the merged cabin hang from. */
  constructor(name, { lod, fusion, door, helm, body }, c1, c2) {
    const S = cabins.get(name); this.shape = S; this.name = name; this.lod = lod; this.door = door; this.helm = helm; this.apart = null; this.level = -1; this.hidden = false;
    S.helm ??= helm ? helm.pivot.position.toArray() : [0, 0, 0]; this.flap = null; this.cut = false; this.burnt = null; this.held = null;
    this.material = cabinMaterial(name, trimOf(S, c1, c2), c1, c2); this.group = new THREE.Group(); this.group.name = 'cabin'; body.add(this.group);
    this.one = this.mesh(S.geo(1), this.group); this.fusion = fusion; this.airy = S.lods.length > 2; this.one.castShadow = this.airy;   // (without a roof over them the seats throw their shadow on the road)
  }
  mesh(geo, parent) { const m = new THREE.Mesh(geo, this.material); m.name = 'cabin'; m.castShadow = !!this.airy; m.receiveShadow = true; m.userData.cabin = true; parent.add(m); return m; }
  /** The pieces that move, made the first time somebody comes close enough to see them move. */
  open() {
    if (this.apart) return this.apart; const S = this.shape, d = this.door, a = this.apart = { parts: [], needles: {} };
    for (const name of Object.keys(S.lods[0])) {
      if (name === 'wheel') a.parts.push(this.mesh(S.geo(0, name), this.helm ? this.helm.spin : this.group));
      else if (name === 'door') a.parts.push(d ? this.mesh(S.geo(0, name, [d.x, 0, d.z]), d.pivot) : this.mesh(S.geo(0, name), this.group));
      else if (name.startsWith('n:')) { const n = S.needles[name.slice(2)], m = this.mesh(S.geo(0, name, n.at), this.group); m.position.fromArray(n.at); m.userData.axis = new THREE.Vector3(...n.axis); m.userData.n = n; m.castShadow = false; a.needles[name.slice(2)] = m; a.parts.push(m); }
      else a.parts.push(this.mesh(S.geo(0, name), this.group));
    }
    for (const m of a.parts) m.updateWorldMatrix(true, false); return a;
  }
  /** Which level is drawn: called when the car's own level is chosen (carkit.js CarLOD), with the camera of the frame. */
  update(camera) {
    if (this.burnt) return; const D = this.door, ajar = !!D && (D.off || D.angle > 0.004);
    const d = _v.setFromMatrixPosition(camera.matrixWorld).distanceTo(_v2.setFromMatrixPosition(this.lod.matrixWorld)), far = this.lod.getCurrentLevel() !== 0, S = this.shape, k = this.level === 0 ? 1.08 : 1;
    const moving = ajar || (this.helm && Math.abs(this.helm.angle) > 0.01), level = far ? (S.lods.length > 2 ? 2 : 3) : d < (moving ? HANDS : NEAR) * k ? 0 : 1;
    if (level === 0) { this.open(); this.fusion?.wake(); }
    if (level !== this.level) { this.level = level; if (this.apart) for (const m of this.apart.parts) m.visible = level === 0; this.one.visible = level === 1 || level === 2; if (this.one.visible && !this.held) this.shape_(ajar); if (level === 0) this.held?.(); }
    else if (level === 1 && !this.held && ajar !== this.cut) this.shape_(ajar);
    if (this.flap) this.flap.visible = level === 1 && this.cut;
  }
  /** The plainer cabin in one piece or, with the driver's door open, in two. */
  shape_(ajar) {
    const S = this.shape; this.cut = ajar && this.level === 1 && !!S.lods[1].door; if (this.cut) this.leaf(); this.one.geometry = S.geo(this.level === 2 ? 2 : 1, this.cut ? '-door' : null);
  }
  leaf() { const d = this.door; if (!this.flap && d && this.shape.lods[1].door) { this.flap = this.mesh(this.shape.geo(1, 'door', [d.x, 0, d.z]), d.pivot); this.flap.visible = false; } return this.flap; }
  /** A crashed car's cabin is bent with it (cardamage.js): from now on it keeps the shapes it has. `seen` is called when more of it is drawn than before. (null: as new again) */
  hold(seen) { if (this.burnt) return; if (!seen) { this.held = null; this.level = -1; return; } if (!this.held) { this.leaf(); this.cut = !!this.flap; this.one.geometry = this.shape.geo(1, this.cut ? '-door' : null); } this.held = seen; }
  /** Burned out: what is left of it, in `material`. */
  burn(material) {
    this.shape.eye ??= this.eye ?? 1.5; this.level = 3; for (const m of [this.one, this.flap, ...(this.apart?.parts || [])]) m?.removeFromParent();
    const m = this.burnt = new THREE.Mesh(this.shape.char(), material); m.castShadow = false; m.receiveShadow = true; m.name = 'cabin'; this.group.add(m); return m;
  }
  /** The needles, for the car somebody drives: mph (or km/h), engine speed 0..1, fuel 0..1. */
  gauges(speed, rpm, fuel) {
    const n = this.apart?.needles; if (!n || this.level !== 0) return;
    for (const [k, v] of [['speed', speed], ['rpm', rpm], ['fuel', fuel]]) { const m = n[k]; if (!m) continue; const q = m.userData.n; m.quaternion.setFromAxisAngle(m.userData.axis, -q.sweep * THREE.MathUtils.clamp(v / (k === 'speed' ? q.max : 1), 0, 1.02)); }
  }
}
const _v2 = new THREE.Vector3();
/** Something in the cabins' material that is in no scene, for building its program while the game loads (wreck.js warmWrecks). */
export function cabinProbe(geo) { const n = cabins.keys().next().value; return n ? [new THREE.Mesh(geo, cabinMaterial(n, 0, '#777777', '#777777'))] : []; }
/** The pieces of the detailed cabins, laid out one at a time while nothing else is going on: they are wanted the moment you walk up to a car. */
export function readyCabins() {
  const idle = globalThis.requestIdleCallback ?? ((f) => setTimeout(f, 120)), todo = []; for (const S of cabins.values()) for (const [l, L] of S.lods.entries()) for (const k of Object.keys(L)) if (!l) todo.push([S, k]);
  const next = () => { const q = todo.pop(); if (!q) return; q[0].part(0, q[1]); idle(next); }; idle(next);
}
export const hasCabin = (name) => cabins.has(name);
