// Trim: the carved and dressed stonework on the buildings (city.js decides where each piece goes): string courses, cornices and window
// hoods in the profile of the sandstone scan's band, quoins, sills, plinths, brackets, keystones, balconettes with iron railings, shop
// awnings and the sun shades of Vedado. There are a few hundred thousand pieces, so each kind is one small unit shape drawn instanced:
// one InstancedMesh per kind in every 150 m cell, shown (and casting shadows) only within STONE.far of the camera. Far away the buildings
// keep their walls, roof slabs and parapets, which are ordinary meshes.
import * as THREE from 'three';
import { PROFILE, PROFILE_LITE, STONE, bandMaterial, dressedMaterial } from './stone.js';

const CELL = 150;
const STRIDE = 14; // a piece: x y z (its corner on the wall), turn, length, height, depth, r g b, stone layer, seed, mitre at start and end
export const KINDS = ['band', 'course', 'block', 'bracket', 'grille', 'awning'];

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
      diffuseColor.rgb *= mix( vec3( 0.86, 0.81, 0.69 ), vColor, step( 0.5, fract( vAwn.x ) ) );`);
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
      bracket: [bracketGeometry(), dressed], grille: [panelGeometry(), grille.m], awning: [awningGeometry(), awning] };
    const cells = new Map();
    for (const k of KINDS) {
      const r = this.rec[k];
      for (let i = 0; i < r.length; i += STRIDE) {
        const key = `${Math.floor(r[i] / CELL)},${Math.floor(r[i + 2] / CELL)}`;
        let c = cells.get(key); if (!c) cells.set(key, (c = { lists: {}, x: (Math.floor(r[i] / CELL) + 0.5) * CELL, z: (Math.floor(r[i + 2] / CELL) + 0.5) * CELL }));
        (c.lists[k] ??= []).push(i);
      }
    }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
    for (const c of cells.values()) {
      const group = new THREE.Group(); group.name = 'trim cell';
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
        mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
      scene.add(group);
      this.cells.push({ group, x: c.x, z: c.z });
    }
    for (const k of KINDS) this.rec[k] = null; // the records are in the meshes now
  }

  /** Each frame: only the cells near the camera are drawn (and cast shadows). */
  update(cam) {
    const far = STONE.far + CELL * 0.71, px = cam.position.x, pz = cam.position.z;
    for (const c of this.cells) c.group.visible = Math.hypot(c.x - px, c.z - pz) < far;
  }
}
