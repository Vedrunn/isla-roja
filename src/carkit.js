// Shared assembly for the detailed cars: materials, geometry unpacking, two detail levels,
// police lamps and a driver. Each car module supplies only data.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LIVERIES } from './livery.js';
import { RIM } from './wheelgrip.js';
import { scarred } from './physics/deform.js';
import { starred } from './physics/marks.js';
import { Cabin, hasCabin, cabinProbe } from './interiors.js';
import { Fusion, finish, fuse, fuseWhole, kitted, setGlow, tagged } from './carfuse.js';

const FAR = 28; // metres from the camera where the simpler model takes over
const IMAGE_KEYS = ['plate', 'taxi', 'flag', 'policia', 'pnr', 'polplate']; // draw groups 10+

const std = (o) => new THREE.MeshStandardMaterial(o);

/** A small sky / ground gradient so the chrome has something to reflect (the game has no environment map). */
function reflection() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 32;
  const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 32);
  for (const [at, color] of [[0, '#7f9cc4'], [0.4, '#f3e2c4'], [0.5, '#fff2d8'], [0.55, '#8a775f'], [1, '#3b332b']]) grad.addColorStop(at, color);
  g.fillStyle = grad; g.fillRect(0, 0, 64, 32);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let env = null, common = null, sceneEnv = false;
const reflective = new Set(); // every material that reflects env
function shared() {
  if (common) return common;
  env = sceneEnv ? null : reflection();
  common = [ // draw groups 2..6
    std({ vertexColors: true, roughness: 0.55, metalness: 0.05, envMap: env, envMapIntensity: 0.1 }),
    std({ vertexColors: true, roughness: 0.16, metalness: 0.95, envMap: env, envMapIntensity: 1.15 }),
    std({ vertexColors: true, roughness: 0.05, metalness: 0.2, envMap: env, transparent: true, opacity: 0.26, depthWrite: false }),
    std({ vertexColors: true, roughness: 0.15, metalness: 0.2, emissive: '#fff0b0', emissiveIntensity: 0.45 }),
    std({ vertexColors: true, roughness: 0.2, metalness: 0.2, emissive: '#ff2020', emissiveIntensity: 0.35 }),
  ];
  for (const i of [0, 1]) scarred(common[i]); starred(common[2]);   // (what bullets and blows leave on them: physics/marks.js)
  setGlow(common[3], common[4]);
  return common;
}

/** The world has a real environment map now (sky.js sets scene.environment): the cars reflect the sky itself, not the painted gradient.
 *  A material with no envMap of its own takes scene.environment at scene.environmentIntensity, so day and night take care of themselves. */
export function useSceneEnv() {
  if (sceneEnv) return;
  sceneEnv = true; env = null;
  for (const m of [...(common || []).slice(0, 3), ...reflective, ...twins.map((t) => t[1])]) if (m.envMap) { m.envMap = null; m.needsUpdate = true; }
}

/** After dark: brighter headlights and tail lamps, and the chrome stops reflecting a daytime sky. k is 0 by day, 1 at night. */
export function setKitGlow(k) {
  if (!common) return;
  common[3].emissiveIntensity = 0.45 + 2.4 * k; common[4].emissiveIntensity = 0.35 + 1.1 * k;
  common[0].envMapIntensity = 0.1 * (1 - 0.9 * k); common[1].envMapIntensity = 1.15 * (1 - 0.88 * k); common[2].envMapIntensity = 1 - 0.9 * k;
  setGlow(common[3], common[4]); // (the fused meshes' lamps: carfuse.js)
  for (const [from, copy] of twins) { copy.envMapIntensity = from.envMapIntensity; copy.emissiveIntensity = from.emissiveIntensity; } // the doors' two-sided copies
}

const cache = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };
const paints = new Map(), pictures = new Map(), plates = new Map(), geometry = new Map();
/** Car paint: a colour coat under a clear coat that mirrors the sky (scene.environment), lit by the sky like the rest of the world.
 *  About a third of the colours are tired, brushed-on repaints: a duller, rougher clear coat. Which is a hash of the colour, so it never changes. */
const tired = (color) => { const s = Math.sin([...String(color)].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) * 12.9898) * 43758.5453; return s - Math.floor(s) < 0.33; };
const paint = (color) => cache(paints, color, () => {
  const old = tired(color);
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: old ? 0.62 : 0.45, metalness: 0.05, clearcoat: old ? 0.35 : 1, clearcoatRoughness: old ? 0.35 : 0.06, envMap: env, envMapIntensity: 1 });
  reflective.add(m); return scarred(m);
});

/** The one material of a car in these two paints: every finish of it but the glass and the pictures (carfuse.js). */
const kitPaints = new Map();
const kitPaint = (c1, c2) => cache(kitPaints, `${c1}|${c2}`, () => {
  const [matte, chrome, , head, tail] = shared(), p1 = paint(c1), p2 = paint(c2);
  const m = kitted(new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, envMap: env, envMapIntensity: 1 }), [p1, p2, matte, chrome, null, head, tail].map((x) => x && finish(x)), [p1.color, p2.color]);
  reflective.add(m); return scarred(m);
});
/** One mesh in each of the materials that only a car taken apart is drawn with (Fusion.split): wreck.js builds their programs ahead of time, or the first step into a car in first person would wait for them. */
export function looseMeshes(geo) {
  const p = paint('#777777'), all = [...shared().filter((m) => !m.transparent), p, both(p)];
  return [...all.map((m) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = false; return o; }), ...cabinProbe(geo)];
}

/** 1970 paint, the way Mafia II shows it: the palettes in car.js are bright, so every body colour is pulled back to a dusty, slightly darker, warm tone.
 *  Saturation is roughly halved (greys, creams and blacks barely move), highlights come down, and a tenth of warm grey is mixed in. Hex in, hex out, cached. */
const vintaged = new Map();
export function vintage(hex, k = 1) { // k < 1 mutes further (walls, roofs)
  return cache(vintaged, hex + '|' + k, () => {
    const c = new THREE.Color(hex), o = {};
    c.getHSL(o, THREE.SRGBColorSpace);
    const s = Math.min(o.s, 0.1 + o.s * 0.42) * k;
    const l = o.l < 0.5 ? o.l * 0.92 : 0.46 + (o.l - 0.5) * 0.9;
    c.setHSL(o.h, s, l, THREE.SRGBColorSpace).lerp(WARM_GREY, 0.1);
    return '#' + c.getHexString();
  });
}
const WARM_GREY = new THREE.Color('#8b8070');

function texture(t) { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; return t; }
const picture = (url) => cache(pictures, url, () => scarred(std({ map: texture(new THREE.TextureLoader().load(url)), roughness: 0.5 })));

/** A made-up private plate, drawn once per number and reused. */
const plate = (n) => cache(plates, n, () => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#ecece4'; g.fillRect(0, 0, 256, 96);
  g.strokeStyle = '#1e1e1e'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 86);
  g.fillStyle = '#141414'; g.font = 'bold 52px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(`P ${100 + ((n * 137) % 899)} ${100 + ((n * 311) % 899)}`, 128, 52, 220);
  return scarred(std({ map: texture(new THREE.CanvasTexture(c)), roughness: 0.5 }));
});

/** A downloaded model (imported1970.js) keeps its author's texture, on draw groups 16 and up: one sheet per group, with a ready-recoloured copy of it per paint. */
const skins = new Map();
const skin = (data, n, k) => {
  const sheet = data.sheets[n], url = sheet.maps[k % sheet.maps.length];
  return cache(skins, url, () => {
    const load = (u, linear = false) => { const t = texture(new THREE.TextureLoader().load(u)); if (linear) t.colorSpace = THREE.NoColorSpace; return t; };
    const surface = sheet.surface ? load(sheet.surface, true) : null;
    const m = new THREE.MeshPhysicalMaterial({ map: load(url), roughnessMap: surface, metalnessMap: surface, roughness: surface ? 1 : sheet.roughness, metalness: surface ? 1 : sheet.metalness,
      clearcoat: sheet.coat, clearcoatRoughness: 0.1, envMap: env, envMapIntensity: 1 });
    if (sheet.normal) { m.normalMap = load(sheet.normal, true); m.normalScale.set(1, -1); }   // (the mesh has no tangents: turned as GLTFLoader turns it then)
    m.userData.coat = true; reflective.add(m); return scarred(m);
  });
};

/** Decodes one packed mesh into [{ group, geo }]; geometry is shared by every car that uses it. */
function unpack(palette, base64) {
  return cache(geometry, base64, () => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)), d = new DataView(bytes.buffer);
    const colors = palette.map((hex) => new THREE.Color(hex)); // converted to linear space by three.js
    const out = []; let o = 1;
    for (let g = 0; g < bytes[0]; g++) {
      const group = d.getUint8(o), nv = d.getUint32(o + 1, true), ni = d.getUint32(o + 5, true), textured = group >= 10;
      const tinted = group >= 2 && !textured; // paint groups take their colour from the material
      o += 9;
      const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3);
      const col = tinted ? new Float32Array(nv * 3) : null, uv = textured ? new Float32Array(nv * 2) : null;
      for (let v = 0; v < nv; v++) {
        for (let k = 0; k < 3; k++) pos[v * 3 + k] = d.getInt16(o + k * 2, true) / 5000;
        for (let k = 0; k < 3; k++) nrm[v * 3 + k] = d.getInt8(o + 6 + k) / 127;
        if (col) colors[d.getUint8(o + 9)].toArray(col, v * 3);
        o += 10;
        if (uv) { uv[v * 2] = d.getUint16(o, true) / 65535; uv[v * 2 + 1] = d.getUint16(o + 2, true) / 65535; o += 4; }
      }
      const index = new Uint16Array(ni);
      for (let i = 0; i < ni; i++, o += 2) index[i] = d.getUint16(o, true);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(index, 1));
      out.push({ group, geo });
    }
    return out;
  });
}

const SHIRTS = ['#7d93a8', '#a85f4c', '#6f8a63', '#c9a24f', '#5b5f73', '#b7b2a6'];
const cloth = new Map(), boxes = new Map();
/** The driver, visible whenever someone is at the wheel. The player is Calvin in his old yellowed shirt. */
export function driverFigure({ x, y, z, hat }) {
  const g = new THREE.Group(), clothes = [];
  const mat = (color) => cache(cloth, color, () => std({ color, roughness: 0.8 }));
  const own = mat('#a89a72'), other = mat(SHIRTS[(Math.random() * SHIRTS.length) | 0]), shirt = own;
  // geometry and materials are shared: traffic is created and removed all the time
  const add = (w, h, d, px, py, pz, material, tilt = 0) => {
    const m = new THREE.Mesh(cache(boxes, `${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), material);
    m.position.set(px, py, pz); m.rotation.x = tilt; m.castShadow = true; g.add(m);
    if (material === shirt) clothes.push(m);
  };
  add(0.46, 0.56, 0.26, x, y, z - 0.02, shirt, -0.12);
  add(0.27, 0.27, 0.27, x, y + 0.43, z - 0.04, mat('#d8a47e'));
  if (hat) {
    add(0.44, 0.04, 0.44, x, y + 0.58, z - 0.04, mat('#e6d7a8'));
    add(0.27, 0.13, 0.27, x, y + 0.65, z - 0.04, mat('#e6d7a8'));
  } else add(0.29, 0.06, 0.29, x, y + 0.58, z - 0.05, mat('#2b211c'));
  for (const side of [0.2, -0.2]) add(0.1, 0.1, 0.46, x + side, y + 0.08, z + 0.22, shirt, -0.08);
  g.userData.dress = (isPlayer) => { for (const m of clothes) m.material = isPlayer ? own : other; };
  g.visible = false;
  return g;
}

// ---------------------------------------------------------------- the driver's door
// The driver's door is cut out of the car's own close-up mesh (panel, window, handle, lettering: every triangle inside the door's box) and hung on a hinge
// at its front edge, so it swings open for real and the hole it leaves shows the car's own interior. The far model keeps the door painted on.
let doorHint = null;
/** car.js says which door the next makeCar() should carve: { x0, zf, zr, y0, top, max } in car coordinates (+x is the driver's side). */
export function useDoor(spec) { doorHint = spec; }

const carved = new Map(), twoSided = new Map(), twins = [];
/**
 * From the driver's seat in first person (the roof, the pillars and the door tops of a closed car are seen from inside). The body is one
 * shell with its outside facing out, so from inside its roof was not drawn at all and the sky showed through it: while the player looks
 * out from the car the paint is swapped for its two-sided twin (the inside is painted too, as it was on the real ones).
 */
export function cabinView(car, on) {
  if (!car.body || car.cabin === on || car.wreck) return; // (a wreck has been taken apart and burnt: wreck.js)
  car.cabin = on;
  car.fusion?.split('body', on);
  const lod = car.body.children[0]; if (!lod) return;
  const coats = new Set(paints.values());
  lod.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    if (o.userData.shell === undefined) o.userData.shell = coats.has(o.material) || o.material.userData.coat ? o.material : null;
    if (o.userData.shell) o.material = on ? both(o.userData.shell) : o.userData.shell;
  });
}

/** A copy of a material that is drawn from both sides: the inside of an open door is painted too. */
function both(material) {
  if (!twoSided.has(material)) { const m = material.clone(); m.side = THREE.DoubleSide; m.onBeforeCompile = material.onBeforeCompile; m.customProgramCacheKey = material.customProgramCacheKey; twoSided.set(material, m); twins.push([material, m]); }   // (a livery's shader goes with the copy)
  return twoSided.get(material);
}
/** Splits a convex polygon (vertices are flat arrays: position first) by the plane coordinate[axis] = value into [at or below, above]. */
function clipPoly(poly, axis, value) {
  const lo = [], hi = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = a[axis] - value, db = b[axis] - value;
    (da <= 0 ? lo : hi).push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db), m = a.map((v, k) => v + (b[k] - v) * t); lo.push(m); hi.push(m); }
  }
  return [lo, hi];
}
/** One draw group's geometry rebuilt from whole triangles `tris` (original vertex numbers) and clipped pieces `polys`; `compact` drops unused vertices. */
function assemble(geo, tris, polys, compact, shift) {
  const names = Object.keys(geo.attributes), sizes = names.map((n) => geo.attributes[n].itemSize);
  let order = null, count = geo.attributes.position.count;
  if (compact) {
    const map = new Map(); order = [];
    tris = tris.map((v) => { if (!map.has(v)) { map.set(v, order.length); order.push(v); } return map.get(v); });
    count = order.length;
  }
  const extra = [], index = tris.slice();
  for (const poly of polys) { const base = count + extra.length; extra.push(...poly); for (let i = 1; i < poly.length - 1; i++) index.push(base, base + i, base + i + 1); }
  const out = new THREE.BufferGeometry(), total = count + extra.length;
  names.forEach((name, a) => {
    const size = sizes[a], src = geo.attributes[name].array, off = sizes.slice(0, a).reduce((p, q) => p + q, 0), arr = new Float32Array(total * size);
    for (let j = 0; j < count; j++) { const v = order ? order[j] : j; for (let k = 0; k < size; k++) arr[j * size + k] = src[v * size + k]; }
    extra.forEach((v, j) => { for (let k = 0; k < size; k++) arr[(count + j) * size + k] = v[off + k]; });
    if (shift && name === 'position') for (let j = 0; j < total; j++) { arr[j * 3] -= shift[0]; arr[j * 3 + 2] -= shift[2]; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  });
  out.setIndex(index);
  return out;
}
/**
 * Splits the close-up mesh into the body (with a hole where the door was) and the door, whose vertices are relative to its hinge. Triangles that cross
 * the door's edges are cut exactly along them, so the door and the hole have clean outlines.
 */
function carve(palette, packed, s) {
  return cache(carved, packed, () => {
    const parts = unpack(palette, packed), planes = [[2, s.zf, 0], [2, s.zr, 1], [1, s.y0, 1], [1, s.top, 0]]; // keep: z<=zf, z>zr, y>y0, y<=top
    let xh = 0;
    const cut = parts.map(({ geo }) => {
      const names = Object.keys(geo.attributes), sizes = names.map((n) => geo.attributes[n].itemSize);
      const vertex = (i) => { const v = []; names.forEach((n, a) => { for (let k = 0; k < sizes[a]; k++) v.push(geo.attributes[n].array[i * sizes[a] + k]); }); return v; };
      const P = geo.attributes.position, I = geo.index.array, rest = [], take = [], restPoly = [], takePoly = [];
      for (let i = 0; i < I.length; i += 3) {
        const a = I[i], b = I[i + 1], c = I[i + 2], tri = [a, b, c];
        const xs = tri.map((v) => P.getX(v)), ys = tri.map((v) => P.getY(v)), zs = tri.map((v) => P.getZ(v));
        const [x0, x1, y0, y1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys), Math.min(...zs), Math.max(...zs)];
        if (x0 <= s.x0 || z1 <= s.zr || z0 > s.zf || y1 <= s.y0 || y0 > s.top) { rest.push(a, b, c); continue; } // nowhere near the door
        if (z0 > s.zr && z1 <= s.zf && y0 > s.y0 && y1 <= s.top) { take.push(a, b, c); xh = Math.max(xh, x1); continue; } // wholly in the door
        let pieces = [[vertex(a), vertex(b), vertex(c)]];
        for (const [axis, value, keepAbove] of planes) { // clip against each edge of the door, the outside bits going back to the body
          const next = [];
          for (const poly of pieces) {
            const [lo, hi] = clipPoly(poly, axis, value), [inn, out] = keepAbove ? [hi, lo] : [lo, hi];
            if (out.length >= 3) restPoly.push(out);
            if (inn.length >= 3) next.push(inn);
          }
          pieces = next;
        }
        for (const poly of pieces) { takePoly.push(poly); for (const v of poly) xh = Math.max(xh, v[0]); }
      }
      return { rest, take, restPoly, takePoly };
    });
    xh -= 0.005; // the hinge pin sits in the outer skin, so the front edge stays against the wing as the door swings
    const body = [], door = [];
    parts.forEach(({ group, geo }, n) => {
      const c = cut[n];
      body.push({ group, geo: assemble(geo, c.rest, c.restPoly, false, null) });
      if (c.take.length || c.takePoly.length) door.push({ group, geo: assemble(geo, c.take, c.takePoly, true, [xh, 0, s.zf]) });
    });
    return { body, door, xh };
  });
}

// ---------------------------------------------------------------- the steering wheel
// The wheel is part of the modelled body, so it could not turn. Every triangle that lies wholly inside the sphere round the wheel is taken out of the
// close-up body into a mesh of its own, hung on a pivot at the hub, and turned about the column with the front tyres (car.js helm). The models are
// not touched: this is done to a copy, when the car is built. Where each wheel is was read off the meshes: its centre in car coordinates, the outer
// radius of its rim and how far its plane leans back from upright (rad); keyed by where the driver sits.
const WHEELS = {
  '0.42,0.96,0': { x: 0.42, y: 1.015, z: 0.38, R: 0.208, tilt: 0.48 },          // the taxi and the convertible
  '0.42,0.86,-0.02': { x: 0.42, y: 1.0135, z: 0.3585, R: 0.208, tilt: 0.48 },   // the coupe and the sedan
  '0.38,0.7,-0.13': { x: 0.3765, y: 0.9235, z: 0.2885, R: 0.18, tilt: 0.436 },  // the muscle car
  '0.38,0.84,0.04': { x: 0.3765, y: 0.9635, z: 0.4585, R: 0.18, tilt: 0.436 },  // the police car
  '0.41,0.95,0.33': { x: 0.408, y: 1.139, z: 0.734, R: 0.196, tilt: 0.54 },      // the Volga (imported1970.js)
  '0.44,0.93,0.14': { x: 0.44, y: 1.08, z: 0.54, R: 0.215, tilt: 0.45 },         // the '53 Chevrolet
};
const TUBE = 0.015;   // the rim's tube: its centre line runs this far inside the outer radius
const ROUND = 0.02;   // what lies further out than this inside that centre line is the rim
const wheelCut = new Map();
/** The rims are modelled with eight to sixteen corners, and the hands that close on them (atwheel.js) need a round one: the rim's triangles give way to a smooth ring of the same colour. */
function roundRim(geo, w) {
  const P = geo.attributes.position, I = geo.index.array, Rc = w.R - TUBE, sn = Math.sin(w.tilt), cs = Math.cos(w.tilt), keep = [], gone = new Set();
  const out = (v) => Math.hypot(P.getX(v), P.getY(v) * cs + P.getZ(v) * sn) > Rc - ROUND;
  for (let i = 0; i < I.length; i += 3) if (out(I[i]) && out(I[i + 1]) && out(I[i + 2])) gone.add(I[i]).add(I[i + 1]).add(I[i + 2]); else keep.push(I[i], I[i + 1], I[i + 2]);
  if (gone.size < 24) return geo;
  const rest = assemble(geo, keep, [], true, null), ring = new THREE.TorusGeometry(Rc, RIM.tube, 12, 72).rotateX(w.tilt), n = ring.attributes.position.count;
  for (const [name, a] of Object.entries(rest.attributes)) if (name !== 'position' && name !== 'normal') { // (the middle of what the old rim had)
    const src = geo.attributes[name], mid = new Array(a.itemSize).fill(0), from = name === 'uv' ? [gone.values().next().value] : gone;   // (a textured rim takes one of its own spots on the sheet: an average would land anywhere on it)
    for (const v of from) for (let k = 0; k < a.itemSize; k++) mid[k] += src.array[v * a.itemSize + k] / (from.size ?? from.length);
    ring.setAttribute(name, new THREE.BufferAttribute(Float32Array.from({ length: n * a.itemSize }, (_, i) => mid[i % a.itemSize]), a.itemSize));
  }
  for (const name of Object.keys(ring.attributes)) if (!rest.attributes[name]) ring.deleteAttribute(name);
  return mergeGeometries([rest, ring], false);
}
/** The parts split into what stays on the body and the wheel (its vertices relative to the hub). */
function splitWheel(parts, w, key) {
  return cache(wheelCut, key, () => {
    const rest = [], wheel = [], r2 = (w.R + 0.012) ** 2;
    for (const { group, geo } of parts) {
      const P = geo.attributes.position, I = geo.index.array, inn = [], out = [];
      const inside = (v) => { const dx = P.getX(v) - w.x, dy = P.getY(v) - w.y, dz = P.getZ(v) - w.z; return dx * dx + dy * dy + dz * dz <= r2; };
      for (let i = 0; i < I.length; i += 3) (inside(I[i]) && inside(I[i + 1]) && inside(I[i + 2]) ? inn : out).push(I[i], I[i + 1], I[i + 2]);
      if (!inn.length) { rest.push({ group, geo }); continue; }
      rest.push({ group, geo: assemble(geo, out, [], false, null) });
      const g = assemble(geo, inn, [], true, [w.x, 0, w.z]); g.translate(0, -w.y, 0); wheel.push({ group, geo: roundRim(g, w) });
    }
    return { rest, wheel };
  });
}

// ---------------------------------------------------------------- the far model
// One mesh per car past FAR: the far body and the four far wheels merged, every part's colour in its vertices (paint from the car's two colours,
// glass darkened as it reads from a distance). Head and tail lamps (they glow at night) and pictures (plates, signs) stay separate meshes.
const KEPT_APART = (group) => group === 5 || group === 6 || group >= 10;
const farGeos = new WeakMap(), F_M = new THREE.Matrix4(), F_Q = new THREE.Quaternion(), F_V = new THREE.Vector3(), F_S = new THREE.Vector3(), F_UP = new THREE.Vector3(0, 1, 0);
let farMat = null;
/** The far model's one material, lamps included: the paint, trim and darkened glass share one finish (farMaterial's), the lamps have their own and glow at night. */
let farKit = null;
const farKitMaterial = () => {
  if (!farKit) {
    const [, , , head, tail] = shared(), f = finish(farMaterial());
    farKit = kitted(new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, envMap: env, envMapIntensity: 1 }), [f, f, f, f, f, finish(head), finish(tail)], null);
    reflective.add(farKit); scarred(farKit);
  }
  return farKit;
};
const farMaterial = () => {
  if (!farMat) { // between the polished and the tired paints (see paint())
    farMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.08, clearcoat: 0.75, clearcoatRoughness: 0.14, envMap: env, envMapIntensity: 1 });
    reflective.add(farMat); scarred(farMat);
  }
  return farMat;
};
/** `lamps`: with the head and tail lamps, for farKitMaterial; without, for farMaterial (a wreck's lamps burn out their own way). */
function farShape(data, c1, c2, livery = null, lamps = true) {
  let byPaint = farGeos.get(data);
  if (!byPaint) farGeos.set(data, (byPaint = new Map()));
  return cache(byPaint, c1 + '|' + c2 + '|' + livery + '|' + lamps, () => {
    const out = [], paintRGB = [new THREE.Color(c1), new THREE.Color(c2)], lv = livery ? LIVERIES[livery] : null;
    const add = ({ group, geo }, matrix) => {
      const lamp = group === 5 || group === 6;
      if (KEPT_APART(group) && !(lamp && lamps)) return;
      const n = geo.attributes.position.count, col = new Float32Array(n * 3), g = new THREE.BufferGeometry();
      if (group < 2) for (let i = 0; i < n; i++) paintRGB[group].toArray(col, i * 3);
      else { col.set(geo.attributes.color.array); if (group === 4) for (let i = 0; i < col.length; i++) col[i] *= 0.2; }
      if (group === 0 && lv) {   // (the far model has the livery's white in its vertex colours)
        const P = geo.attributes.position, N = geo.attributes.normal, w = new THREE.Color();
        for (let i = 0; i < n; i++) { const hex = lv.far(P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i)); if (hex) w.set(hex).toArray(col, i * 3); }
      }
      g.setAttribute('position', geo.attributes.position.clone()); g.setAttribute('normal', geo.attributes.normal.clone());
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(Array.from(geo.index.array));
      if (matrix) g.applyMatrix4(matrix);
      out.push(lamps ? tagged(g, lamp ? group : 0) : g);
    };
    for (const part of unpack(data.palette, data.far)) add(part, null);
    for (const [x, z] of [[data.hubX, data.axleF], [-data.hubX, data.axleF], [data.hubX, data.axleR], [-data.hubX, data.axleR]]) {
      F_M.compose(F_V.set(x, data.hubY, z), F_Q.setFromAxisAngle(F_UP, x > 0 ? Math.PI : 0), F_S.set(z < 0 ? data.rearWidth : 1, 1, 1)); // as the wheel's pivot and flip
      for (const part of unpack(data.palette, data.farWheel)) add(part, F_M);
    }
    const geo = mergeGeometries(out, false); geo.computeBoundingSphere(); return geo;
  });
}
/** The body's detail levels; the near wheels follow the body's level, so a wheel is never shown twice or missing at the switch. A parked car's near
 *  level is `whole`, everything in one mesh (carfuse.js), in place of the body and the wheels. */
class CarLOD extends THREE.LOD {
  constructor() { super(); this.wheels = []; this.whole = null; this.parked = false; this.cabin = null; }
  update(camera) {
    super.update(camera);
    this.cabin?.update(camera);   // (first: a parked car somebody comes close to is a car in pieces again)
    const near = this.getCurrentLevel() === 0, parked = this.parked && !!this.whole;
    if (this.whole) this.whole.visible = near && parked;
    if (parked) this.levels[0].object.visible = false;
    for (const w of this.wheels) w.visible = near && !parked;
  }
}
const wholes = new WeakMap(); // a car's data -> its parked shape (carfuse.js fuseWhole)

/** Same shape as the box-car builders in car.js: { group, body, wheels, pivots, lights, seat, door }, and `fusion`: its meshes joined into one per piece (carfuse.js). */
export function makeCar(data, c1, c2, o = null) {
  const sheetPaint = data.paints ? Math.max(0, data.paints.findIndex(([a, b]) => a === c1 && b === c2)) : 0;   // which recoloured copy of a downloaded model's texture
  c1 = vintage(c1); c2 = vintage(c2);
  const [matte, chrome, glass, head, tail] = shared();
  const number = data.randomPlate ? plate((Math.random() * 24) | 0) : null;
  const spec = doorHint; doorHint = null;
  let door = null;
  const lv = o?.livery ? LIVERIES[o.livery] : null;   // a paint scheme painted on the body (livery.js)
  const materialFor = (group, off) => {
    if (group === 0) return lv ? cache(paints, `${o.livery}|${c1}|${off || 0}`, () => { const m = lv.paint(paint(c1), off); reflective.add(m); return scarred(m); }) : paint(c1);
    if (group === 1) return paint(c2);
    if (group === 10 && number) return number;
    if (group >= 16) return skin(data, group - 16, sheetPaint);
    if (group >= 10) return picture(data.images[IMAGE_KEYS[group - 10]]);
    return [matte, chrome, glass, head, tail][group - 2];
  };
  const wheelAt = data.driver ? WHEELS[`${data.driver.x},${data.driver.y},${data.driver.z}`] : null;
  let helm = null;
  const group = new THREE.Group(), body = new THREE.Group();
  const fusion = new Fusion(group), one = kitPaint(c1, c2), same = (m) => m, all = [];   // (all: every piece and where it stands, for the parked shape)
  const standing = (parts, x, y, z, both = false) => all.push({ parts, both, matrix: new THREE.Matrix4().makeTranslation(x, y, z) });
  const mesh = (parent, { group, geo }, material) => { const m = new THREE.Mesh(geo, material); m.castShadow = group !== 4 && group !== 10 && group !== 15; parent?.add(m); return m; }; // (not the glass, nor the number plates: they lie flat on the body)
  /** The parts of one piece of the car (`at`: see Fusion) into `parent`: one mesh for all that can be, and the rest. `side`: the material to use for a material (the door's are two-sided); `off`: where the piece's own frame starts. */
  const piece = (at, parent, parts, side = same, off = undefined) => {
    const f = fuse(parts, !lv);
    for (const part of f.rest) mesh(parent, part, side(materialFor(part.group, off)));
    if (!f.geo) return;
    const m = new THREE.Mesh(f.geo, side(one)); m.castShadow = true; parent.add(m);
    fusion.add(at, parent, m, () => f.take.map((part) => mesh(null, part, side(materialFor(part.group, off)))));
  };
  const meshes = (at, packed, cut = null, w = null) => {
    const g = new THREE.Group();
    const cutOut = cut ? carve(data.palette, packed, cut) : null;
    let parts = cutOut ? cutOut.body : unpack(data.palette, packed);
    if (w) { // the steering wheel, on a pivot at its hub that turns about the column: leaning back by `tilt`, its top away from the driver
      const s = splitWheel(parts, w, packed + (cut ? 'c' : 'u')), pivot = new THREE.Group(), spin = new THREE.Group();
      parts = s.rest; pivot.position.set(w.x, w.y, w.z); pivot.add(spin); g.add(pivot);
      piece('helm', spin, s.wheel); standing(s.wheel, w.x, w.y, w.z);
      const sn = Math.sin(w.tilt), cs = Math.cos(w.tilt);
      helm = { pivot, spin, Rc: w.R - TUBE, u: new THREE.Vector3(0, cs, sn), n: new THREE.Vector3(0, -sn, cs), angle: 0,
        turn(a) { this.angle = a; spin.quaternion.setFromAxisAngle(this.n, a); spin.updateMatrix(); } };
    }
    piece(at, g, parts); if (at === 'body') standing(parts, 0, 0, 0);
    if (!cut) return g;
    const { door: panel, xh } = cutOut;
    // the door: hinged at its front edge, swinging outwards (negative turn about the vertical axis)
    const pivot = new THREE.Group(); pivot.position.set(xh, 0, cut.zf); g.add(pivot);
    piece('door', pivot, panel, both, [xh, 0, cut.zf]); standing(panel, xh, 0, cut.zf, true);   // (the door's meshes are in its own frame: the hinge is where it starts)
    // (no stand-in cabin behind the hole: through it you see the car's own seats, dashboard and far door card, like in the real thing. The brown box that
    // used to be drawn there showed up through every window.)
    door = { pivot, max: cut.max, angle: 0, vel: 0, target: 0, hold: 0, x: xh, z: cut.zf, len: cut.zf - cut.zr, y0: cut.y0, top: cut.top };
    return g;
  };
  // past FAR the car is one merged mesh (wheels and lamps included) plus its pictures: ~2 draws
  const lod = new CarLOD(), far = new THREE.Group(), whole = new THREE.Mesh(farShape(data, c1, c2, o?.livery), farKitMaterial());
  whole.castShadow = true; far.add(whole);
  const farParts = unpack(data.palette, data.far), lamp = (part) => part.group === 5 || part.group === 6;
  for (const part of farParts) if (part.group >= 10) far.add(new THREE.Mesh(part.geo, materialFor(part.group)));
  fusion.add('far', far, whole, () => {
    const m = new THREE.Mesh(farShape(data, c1, c2, o?.livery, false), farMaterial()); m.castShadow = true;
    return [m, ...farParts.filter(lamp).map((part) => new THREE.Mesh(part.geo, materialFor(part.group)))];
  });
  const nearBody = meshes('body', data.body, spec, wheelAt); lod.addLevel(nearBody, 0); lod.addLevel(far, FAR, 0.08);

  group.add(body);
  body.add(lod);
  const seat = driverFigure(data.driver); body.add(seat);
  const inside = o?.cabin || data.cabin; if (hasCabin(inside)) lod.cabin = new Cabin(inside, { lod, fusion, door, helm, body }, c1, c2);   // (interiors.js)

  const lights = []; // roof lamps: left red, right blue; each car flashes its own
  if (data.lamps) [['#c61a1a', '#ff0000'], ['#1c46c8', '#0044ff']].forEach(([color, glow], i) => {
    const material = std({ color, emissive: glow, emissiveIntensity: 0, roughness: 0.2, metalness: 0.2, envMap: env, envMapIntensity: 0.5 });
    const m = new THREE.Mesh(unpack(data.palette, data.lamps[i])[0].geo, material);
    m.castShadow = true; body.add(m); lights.push(m);
  });

  const wheels = [], pivots = [];
  // +X is the car's left side; the stored wheel faces -X (right side), so left wheels are turned round
  for (const [x, z] of [[data.hubX, data.axleF], [-data.hubX, data.axleF], [data.hubX, data.axleR], [-data.hubX, data.axleR]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, data.hubY, z); group.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin);
    const flip = new THREE.Group(); flip.rotation.y = x > 0 ? Math.PI : 0; flip.scale.x = z < 0 ? data.rearWidth : 1; spin.add(flip);
    const near = meshes(wheels.length, data.wheel); flip.add(near); lod.wheels.push(near); // hidden while the far model (which has its own wheels) is shown
    all.push({ parts: unpack(data.palette, data.wheel), both: false, matrix: new THREE.Matrix4().compose(pivot.position, flip.quaternion, flip.scale) });
    wheels.push(spin);
    if (z > 0) pivots.push(pivot);
  }
  fusion.lod = lod;
  if (!lv) fusion.build = () => {
    if (!wholes.has(data)) wholes.set(data, fuseWhole(all));
    const s = wholes.get(data), g = new THREE.Group();
    if (s.geo) mesh(g, { group: 0, geo: s.geo }, one);
    for (const p of s.panes) mesh(g, { group: 4, geo: p.geo }, glass).applyMatrix4(p.matrix);
    for (const part of s.rest) mesh(g, part, materialFor(part.group));
    return g;
  };
  return { group, body, wheels, pivots, lights, seat, door, helm, fusion, interior: lod.cabin };
}
