// Trim: the carved and dressed stonework on the buildings (city.js decides where each piece goes): string courses and cornices in the
// profile of the sandstone scan's band, quoins, sills, plinths, brackets, keystones, balconettes with iron railings, shop awnings and the
// sun shades of Vedado; and the windows' louvered wooden shutters, with the shade and rust stains under the balconies. There are a few
// hundred thousand pieces, so each kind is one small unit shape drawn instanced: one InstancedMesh per kind in every 150 m cell, shown (and
// casting shadows) only within STONE.far of the camera; the shutters and stains in 50 m cells within STONE.near. Far away the buildings
// keep their walls, roof slabs and parapets, which are ordinary meshes, and the facade tiles' painted shutters.
import * as THREE from 'three';
import { PROFILE, PROFILE_LITE, STONE, SU, bandMaterial, dressedMaterial } from './stone.js';

const CELL = 150, CELL_NEAR = 50;
const STRIDE = 14; // a piece: x y z (its corner on the wall), turn, length, height, depth, r g b, stone layer, seed, mitre at start and end
export const KINDS = ['band', 'course', 'block', 'bracket', 'grille', 'awning', 'shutter', 'stain'];
const NEAR = new Set(['shutter', 'stain']); // drawn within STONE.near only (the shutters' painted copies on the facade tiles stand in further out)

// ---------------------------------------------------------------- unit shapes: x along the wall 0..1, y up 0..1, z out from the wall 0..1
function geometry(pos, nor, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3)); // white: the instance colour tints
  return g;
}
/** Triangles of a polygon in the (z, y) plane, as a cap at x = `x` facing `side` (-1 or 1). */
function cap(pts, x, side, pos, nor, uv) {
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([z, y]) => new THREE.Vector2(z, y)), []);
  for (const [a, b, c] of tris) {
    const A = pts[a], B = pts[b], C = pts[c];
    const cx = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); // the z × y cross: + means the triangle faces -x
    const order = (cx > 0) === (side < 0) ? [A, B, C] : [A, C, B];
    for (const [z, y] of order) { pos.push(x, y, z); nor.push(side, 0, 0); uv.push(x, y); }
  }
}
/** A run of a profile ([height, depth] bottom to top): its faces (smooth where the profile turns gently) and both end caps. */
function profileGeometry(prof) {
  const pos = [], nor = [], uv = [];
  const seg = [];
  for (let i = 0; i < prof.length - 1; i++) {
    const [v0, d0] = prof[i], [v1, d1] = prof[i + 1], dy = v1 - v0, dz = d1 - d0, l = Math.hypot(dy, dz);
    if (l < 1e-5) continue;
    seg.push({ a: [v0, d0], b: [v1, d1], n: [-dz / l, dy / l] }); // (y, z) of the outward normal
  }
  const smooth = (p, q) => { const c = p[0] * q[0] + p[1] * q[1]; if (c < Math.cos(0.7)) return null; const y = p[0] + q[0], z = p[1] + q[1], l = Math.hypot(y, z); return [y / l, z / l]; };
  seg.forEach((s, i) => {
    const na = (i > 0 && smooth(seg[i - 1].n, s.n)) || s.n, nb = (i < seg.length - 1 && smooth(s.n, seg[i + 1].n)) || s.n;
    const V = [[0, s.a, na], [1, s.a, na], [1, s.b, nb], [0, s.b, nb]];
    for (const k of [0, 1, 2, 0, 2, 3]) { const [x, [v, d], [ny, nz]] = V[k]; pos.push(x, v, d); nor.push(0, ny, nz); uv.push(x, v); }
  });
  const poly = prof.map(([v, d]) => [d, v]).filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-5);
  cap(poly, 0, -1, pos, nor, uv); cap(poly, 1, 1, pos, nor, uv);
  return geometry(pos, nor, uv);
}
/** A box against the wall (no back face). */
function boxGeometry() {
  const pos = [], nor = [], uv = [];
  const F = [ // corners (x, y, z) of each face, counter-clockwise from outside, and its normal
    [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0], [0, 1, 0]],
    [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [0, -1, 0]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0], [-1, 0, 0]],
    [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 0]]];
  for (const [a, b, c, d, n] of F) for (const p of [a, b, c, a, c, d]) { pos.push(...p); nor.push(...n); uv.push(p[0], p[1]); }
  return geometry(pos, nor, uv);
}
/** A console bracket seen from the side: flat on top, curving back into the wall underneath. */
function bracketGeometry() {
  const side = [[0, 1], [1, 1], [1, 0.84], [0.8, 0.68], [0.55, 0.5], [0.36, 0.3], [0.24, 0.12], [0.2, 0], [0, 0]]; // (z, y)
  const pos = [], nor = [], uv = [];
  for (let i = 0; i < side.length - 1; i++) {
    const [z0, y0] = side[i], [z1, y1] = side[i + 1], dz = z1 - z0, dy = y1 - y0, l = Math.hypot(dz, dy);
    if (z0 === 0 && z1 === 0) continue;
    let ny = dz / l, nz = -dy / l;            // clockwise round the outline: the outward side
    const quad = [[0, y0, z0], [1, y0, z0], [1, y1, z1], [0, y1, z1]];
    const e1 = [1, 0, 0], e2 = [quad[2][0] - quad[0][0], quad[2][1] - quad[0][1], quad[2][2] - quad[0][2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const order = cr[1] * ny + cr[2] * nz >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const k of order) { pos.push(...quad[k]); nor.push(0, ny, nz); uv.push(quad[k][0], quad[k][1]); }
  }
  cap(side, 0, -1, pos, nor, uv); cap(side, 1, 1, pos, nor, uv);
  return geometry(pos, nor, uv);
}
/** A flat panel (the iron railings): x along, y up, facing +z (drawn from both sides). */
function panelGeometry() {
  return geometry([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]);
}
/** Closed boxes into a list (x0..x1, y0..y1, z0..z1 in the unit cube), each vertex shaded k (the colour attribute: ambient occlusion). */
function boxInto(pos, nor, uv, col, x0, x1, y0, y1, z0, z1, k = 1) {
  const F = [
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
    [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]],
    [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]]];
  for (const [a, b, c, d, n] of F) for (const p of [a, b, c, a, c, d]) { pos.push(...p); nor.push(...n); uv.push(p[0] + p[2] * 0.3, p[1]); col.push(k, k, k); }
}
/**
 * A louvered wooden shutter leaf: two stiles, three rails and two panels of slanted slats (real slats: light falls between them and the
 * sky shows on their tops). x across the leaf from its hinge, y up, z its thickness. Drawn from both sides (a leaf folded back against
 * the wall shows its inner face).
 */
function shutterGeometry() {
  const pos = [], nor = [], uv = [], col = [];
  boxInto(pos, nor, uv, col, 0, 0.11, 0, 1, 0, 1); boxInto(pos, nor, uv, col, 0.89, 1, 0, 1, 0, 1);            // stiles
  boxInto(pos, nor, uv, col, 0.11, 0.89, 0, 0.075, 0.05, 0.95); boxInto(pos, nor, uv, col, 0.11, 0.89, 0.47, 0.535, 0.05, 0.95); // rails
  boxInto(pos, nor, uv, col, 0.11, 0.89, 0.94, 1, 0.05, 0.95);
  const N = 15;
  for (const [ya, yb] of [[0.075, 0.47], [0.535, 0.94]]) {
    const p = (yb - ya) / N;
    for (let i = 0; i < N; i++) {
      // a slat: its top edge at the back, its bottom edge out at the front (it sheds the rain); the back edge in shadow
      const yf = ya + i * p, yt = Math.min(yb, ya + (i + 1.2) * p), zf = 0.85, zt = 0.18;
      const dy = yt - yf, dz = zt - zf, l = Math.hypot(dy, dz), ny = -dz / l, nz = dy / l;
      const Q = [[0.11, yf, zf, 1], [0.89, yf, zf, 1], [0.89, yt, zt, 0.42], [0.11, yt, zt, 0.42]];
      for (const k of [0, 1, 2, 0, 2, 3]) { const [x, y, z, c] = Q[k]; pos.push(x, y, z); nor.push(0, ny, nz); uv.push(x, y); col.push(c, c, c); }
    }
  }
  const g = geometry(pos, nor, uv);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
/** Painted wood (R: where the paint holds, 0 where it has flaked off to the grey wood; G: the grain). */
function woodTexture() {
  const W = 64, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = 'rgb(255,200,0)'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) { const v = 150 + Math.random() * 90; g.fillStyle = `rgb(255,${v | 0},0)`; g.fillRect(Math.random() * W, 0, 0.6 + Math.random() * 1.6, H); } // grain
  for (let i = 0; i < 34; i++) { // small chips and flakes along the grain, worst towards the foot of the leaf
    const y = H * Math.pow(Math.random(), 0.45), x = Math.random() * W, r = 0.5 + Math.random() * 1.4;
    g.fillStyle = `rgba(0,${(120 + Math.random() * 60) | 0},0,1)`; g.beginPath(); g.ellipse(x, y, r * 0.5, r * (1.5 + Math.random() * 3), 0, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t;
}
function shutterMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: woodTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.78 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uStNear = SU.uStNear;
    sh.vertexShader = 'attribute vec4 aStone;\nvarying vec2 vShUv;\nvarying float vShAo;\nvarying vec3 vShPaint;\n' + sh.vertexShader
      .replace('#include <color_vertex>', `#include <color_vertex>
        vShAo = color.r; vShPaint = vec3( 1.0 );
        #ifdef USE_INSTANCING_COLOR
          vShPaint = instanceColor.rgb;
        #endif
        vShUv = vec2( uv.x * 0.35 + aStone.y * 3.1, uv.y + aStone.y * 7.3 );`);
    // out at the edge of their reach they dissolve (a dither) as the facade's painted shutters come back in their place (city.js tinted())
    sh.fragmentShader = 'uniform float uStNear;\nvarying vec2 vShUv;\nvarying float vShAo;\nvarying vec3 vShPaint;\n' + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if ( 1.0 - smoothstep( uStNear * 0.85, uStNear, length( vViewPosition ) ) < fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) ) discard;`)
      .replace('#include <map_fragment>', 'vec4 wT = texture2D( map, vShUv );')
      // old paint, flaked in places to the silvered wood under it; the slats' backs in their own shadow
      .replace('#include <color_fragment>', `diffuseColor.rgb = mix( vec3( 0.13, 0.115, 0.1 ), vShPaint, smoothstep( 0.4, 0.6, wT.r ) ) * ( 0.8 + 0.2 * wT.g ) * vShAo;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( 0.95, 0.72, wT.r );');
  };
  m.customProgramCacheKey = () => 'shutter-v1';
  return m;
}
/** Under a balcony: its shade on the wall and the rust the rain has carried down from the iron (an RGBA decal, lit like the wall). */
function stainTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d');
  const k = g.createLinearGradient(0, 0, 0, 70); k.addColorStop(0, 'rgba(20,16,12,.62)'); k.addColorStop(0.35, 'rgba(20,16,12,.25)'); k.addColorStop(1, 'rgba(20,16,12,0)');
  g.fillStyle = k; g.fillRect(0, 0, 128, 70);
  for (let i = 0; i < 9; i++) {
    const x = 6 + Math.random() * 116, w = 1.5 + Math.random() * 4, len = 30 + Math.random() * 95;
    const s = g.createLinearGradient(0, 0, 0, len); s.addColorStop(0, 'rgba(96,52,24,.42)'); s.addColorStop(1, 'rgba(96,52,24,0)');
    g.fillStyle = s; g.fillRect(x, 0, w, len);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; return t;
}
function stainMaterial() {
  return new THREE.MeshStandardMaterial({ map: stainTexture(), transparent: true, depthWrite: false, roughness: 1,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
/** A shop awning: canvas sloping from the wall (top) to its front edge, and a valance hanging from that edge. */
function awningGeometry() {
  const F = 0.28, pos = [], nor = [], uv = [];
  const sl = Math.hypot(1 - F, 1), ny = 1 / sl, nz = (1 - F) / sl;
  for (const p of [[0, 1, 0], [0, F, 1], [1, F, 1], [0, 1, 0], [1, F, 1], [1, 1, 0]]) { pos.push(...p); nor.push(0, ny, nz); uv.push(p[0], p[1]); }
  for (const p of [[0, 0, 1], [1, 0, 1], [1, F, 1], [0, 0, 1], [1, F, 1], [0, F, 1]]) { pos.push(...p); nor.push(0, 0, 1); uv.push(p[0], p[1]); }
  return geometry(pos, nor, uv);
}

// ---------------------------------------------------------------- materials of their own
function grilleTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 128, 7); g.fillRect(0, 121, 128, 7); g.fillRect(0, 98, 128, 4);                // top rail, bottom rail, the lower rail
  for (let i = 0; i < 5; i++) g.fillRect(i * 25.6 + 11, 0, 4, 128);                             // bars, 12 cm apart
  g.lineWidth = 3; g.strokeStyle = '#fff';
  for (let i = 0; i < 5; i++) { const x = i * 25.6 + 13; g.beginPath(); g.ellipse(x - 6.4, 20, 5, 9, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(x + 6.4, 20, 5, 9, 0, 0, 7); g.stroke(); } // scrolls under the rail
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; return t;
}
/** The railing's texture repeats every 0.6 m along it whatever its length (the instance's x scale). */
const stretchUv = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
    #if defined( USE_INSTANCING ) && defined( USE_MAP )
      vMapUv.x *= length( instanceMatrix[ 0 ].xyz ) / 0.6;
    #endif`);
};
function grilleMaterials() {
  const map = grilleTexture();
  const m = new THREE.MeshStandardMaterial({ color: '#211f1c', alphaMap: map, map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.5 });
  m.onBeforeCompile = stretchUv; m.customProgramCacheKey = () => 'grille-v1';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
  depth.onBeforeCompile = stretchUv; depth.customProgramCacheKey = () => 'grille-depth-v1';
  // the shadow renderer works on a clone of it (alpha-tested materials): the clone keeps the stretched bars
  depth.clone = function () { const c = THREE.MeshDepthMaterial.prototype.clone.call(this); c.onBeforeCompile = stretchUv; c.customProgramCacheKey = this.customProgramCacheKey; return c; };
  return { m, depth };
}
function awningMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec2 vAwn;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vAwn = vec2( position.x, position.y );
      #ifdef USE_INSTANCING
        vAwn.x *= length( instanceMatrix[ 0 ].xyz );
      #endif`);
    // stripes 0.5 m wide, cream and the shop's colour, and a scalloped edge to the valance
    sh.fragmentShader = 'varying vec2 vAwn;\n' + sh.fragmentShader.replace('#include <color_fragment>', `
      if ( vAwn.y < 0.09 * ( 1.0 - abs( sin( vAwn.x * 12.566 ) ) ) ) discard;
      // sun-faded canvas: the colour gone pale and grey, the cream gone yellow, grime along the folds and the valance
      vec3 aC = mix( vColor, vec3( dot( vColor, vec3( 0.3, 0.59, 0.11 ) ) ), 0.35 ) * 0.85 + 0.04;
      diffuseColor.rgb *= mix( vec3( 0.78, 0.72, 0.58 ), aC, step( 0.5, fract( vAwn.x ) ) ) * ( 0.88 + 0.12 * sin( vAwn.x * 31.4 ) * sin( vAwn.y * 9.0 ) );`);
  };
  m.customProgramCacheKey = () => 'awning-v1';
  return m;
}

// ---------------------------------------------------------------- the pieces
export class Trim {
  constructor() { this.rec = Object.fromEntries(KINDS.map((k) => [k, []])); this.cells = []; }

  /** Lengths of every list (to turn the pieces a block added into place afterwards). */
  mark() { return Object.fromEntries(KINDS.map((k) => [k, this.rec[k].length])); }

  /**
   * Adds a piece on a wall. E: the wall ({A: start [x, z], t: unit direction, n: outward normal}); from a0 to a1 metres along it, y0 to y1
   * high, d0 to d1 out from it. rgb: linear colour; layer: the stone; k0, k1: mitres (runs of the profile round a corner).
   */
  add(kind, E, a0, a1, y0, y1, d0, d1, rgb, layer = 0, seed = 0, k0 = 0, k1 = 0) {
    if (a1 - a0 < 1e-3 || y1 - y0 < 1e-3 || d1 - d0 < 1e-3) return;
    const [ax, az] = E.A, [tx, tz] = E.t, [nx, nz] = E.n;
    this.rec[kind].push(ax + tx * a0 + nx * d0, y0, az + tz * a0 + nz * d0, Math.atan2(-tz, tx), a1 - a0, y1 - y0, d1 - d0, rgb[0], rgb[1], rgb[2], layer, seed, k0, k1);
  }

  /** Moves the pieces added since `mark` from a block's own frame into the world (toWorld: its function; a: its turn). */
  place(mark, toWorld, a) {
    for (const k of KINDS) {
      const r = this.rec[k];
      for (let i = mark[k]; i < r.length; i += STRIDE) { const [x, z] = toWorld(r[i], r[i + 2]); r[i] = x; r[i + 2] = z; r[i + 3] += a; }
    }
  }

  get count() { return KINDS.reduce((s, k) => s + this.rec[k].length / STRIDE, 0); }

  /** Builds the instanced meshes, cell by cell. */
  build(scene) {
    const band = bandMaterial(), dressed = dressedMaterial(), grille = grilleMaterials(), awning = awningMaterial();
    const shapes = { band: [profileGeometry(PROFILE), band], course: [profileGeometry(PROFILE_LITE), band], block: [boxGeometry(), dressed],
      bracket: [bracketGeometry(), dressed], grille: [panelGeometry(), grille.m], awning: [awningGeometry(), awning],
      shutter: [shutterGeometry(), shutterMaterial()], stain: [panelGeometry(), stainMaterial()] };
    const cells = new Map();
    for (const k of KINDS) {
      const r = this.rec[k], near = NEAR.has(k), size = near ? CELL_NEAR : CELL;
      for (let i = 0; i < r.length; i += STRIDE) {
        const ix = Math.floor(r[i] / size), iz = Math.floor(r[i + 2] / size), key = `${near ? 'n' : 'f'}${ix},${iz}`;
        let c = cells.get(key); if (!c) cells.set(key, (c = { lists: {}, near, size, x: (ix + 0.5) * size, z: (iz + 0.5) * size }));
        (c.lists[k] ??= []).push(i);
      }
    }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
    for (const c of cells.values()) {
      const group = new THREE.Group(); group.name = c.near ? 'trim cell near' : 'trim cell';
      for (const [k, list] of Object.entries(c.lists)) {
        const [base, mat] = shapes[k], r = this.rec[k];
        const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(base.attributes)) g.setAttribute(n, a);
        const st = new Float32Array(list.length * 4);
        const mesh = new THREE.InstancedMesh(g, mat, list.length);
        list.forEach((i, j) => {
          P.set(r[i], r[i + 1], r[i + 2]); Q.setFromAxisAngle(UP, r[i + 3]); S.set(r[i + 4], r[i + 5], r[i + 6]);
          mesh.setMatrixAt(j, M.compose(P, Q, S));
          mesh.setColorAt(j, C.setRGB(r[i + 7], r[i + 8], r[i + 9]));
          st[j * 4] = r[i + 10]; st[j * 4 + 1] = r[i + 11]; st[j * 4 + 2] = r[i + 12]; st[j * 4 + 3] = r[i + 13];
        });
        g.setAttribute('aStone', new THREE.InstancedBufferAttribute(st, 4));
        if (k === 'grille') mesh.customDepthMaterial = grille.depth;
        mesh.castShadow = k !== 'stain'; mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
      scene.add(group);
      this.cells.push({ group, near: c.near, reach: c.size * 0.71, x: c.x, z: c.z });
    }
    for (const k of KINDS) this.rec[k] = null; // the records are in the meshes now
  }

  /** Each frame: only the cells near the camera are drawn (and cast shadows); the shutters and stains, in smaller cells, nearer still.
   *  A cell is drawn when any of it is within reach (its centre within reach plus half its diagonal). */
  update(cam) {
    const px = cam.position.x, pz = cam.position.z;
    for (const c of this.cells) c.group.visible = Math.hypot(c.x - px, c.z - pz) < (c.near ? STONE.near : STONE.far) + c.reach;
  }
}
