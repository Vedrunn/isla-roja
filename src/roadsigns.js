// Road signs, as the street lamps are: instanced, one mesh for each kind of plate in each 200 m square, and every sign a post that a car or a man on foot can
// bend or knock over (postphysics.js, the same spring and the same fall as a lamp's; the collision boxes are the lamps' kind, tagged `sign`).
// - A sign is one instance: a galvanised pole, two clamps and brackets, and a pressed aluminium plate (a rim, a raised face, a bare back), all in one template per
//   plate shape (rect, oct, tri, dia, pent, disc). Each instance carries what makes it its own: the plate's size and height up the pole, and the cell of the
//   atlas (signfaces.js) its face is painted in; the vertex shader fits the template to them, so a PARE and a one-way arrow are the same draw call's worth of work.
// - Sheeting: the faces are retroreflective. At night, light from a headlight (the player's spot light, the cars' beams in lampfield.js) is thrown back
//   towards whoever looks from near the lamp, so a sign blazes up ahead of a car while the dark side of the same plate stays dark.
// - A street-name blade can ride on top of another sign's pole (`top`), and a few signs are the big green boards at the edge of a quarter.
// nmroads.js / signplan.js decide where they stand; this builds them. SIGN_HITS.hit (set by buildSigns) is what car.js and player.js call.
import * as THREE from 'three';
import { view, Culled, tileMode } from './viewcull.js';
import { SHADOW, shadowReach } from './shadows.js';
import { loadRadius } from './streaming.js';
import { makeAtlas, makeNameAtlas, SIGNS, BOTTOM, NAME_PLATE, TOWN_PLATE, SPEEDS } from './signfaces.js';
import { lampLit, CAR_N } from './lampfield.js';
import { postPose, startFall, shudder, swinging, fall } from './postphysics.js';

export { SPEEDS };
/** A car hitting a sign faster than this (m/s, into it) knocks it over; a man on foot, faster than SIGN_DOWN_FOOT. Slower knocks bend it. */
export const SIGN_DOWN = 4.5, SIGN_DOWN_FOOT = 1.8;
/** Where car.js and player.js report a hit: hit(sign index, push x, push z, speed, onFoot); set by buildSigns. */
export const SIGN_HITS = { hit: null };

const TILE = 200, POLE_R = 0.03, PLATE_T = 0.004, PLATE_Z = 0.047, BEVEL = 0.0035, INSET = 0.011, POLE_SIDES = 10, HEIGHT = 3;
const SHAPES = ['rect', 'oct', 'tri', 'dia', 'pent', 'disc'];

// ---------------------------------------------------------------- the templates
const CORNER = { rect: [0.03, 4], oct: [0.014, 3], tri: [0.05, 5], dia: [0.045, 5], pent: [0.03, 4], disc: [0, 0] };
function basePoly(shape, w, h) {
  const a = w / 2, b = h / 2;
  switch (shape) {
    case 'rect': return [[a, -b], [a, b], [-a, b], [-a, -b]];
    case 'oct': { const R = a / Math.cos(Math.PI / 8); return Array.from({ length: 8 }, (_, i) => [Math.cos(Math.PI / 8 + (i * Math.PI) / 4) * R, Math.sin(Math.PI / 8 + (i * Math.PI) / 4) * R]); }
    case 'tri': return [[-a, b], [a, b], [0, -b]];
    case 'dia': return [[0, -b], [a, 0], [0, b], [-a, 0]];
    case 'pent': return [[-a, -b], [a, -b], [a, 0.22 * h], [0, b], [-a, 0.22 * h]];
    default: return Array.from({ length: 32 }, (_, i) => [Math.cos((i * Math.PI) / 16) * a, Math.sin((i * Math.PI) / 16) * b]);
  }
}
function outline(shape, w, h) {
  let pts = basePoly(shape, w, h); const [cut, steps] = CORNER[shape];
  if (pts.reduce((s, p, i) => s + (pts[(i + 1) % pts.length][0] - p[0]) * (pts[(i + 1) % pts.length][1] + p[1]), 0) > 0) pts = pts.reverse();   // (counter-clockwise, seen from the front)
  if (!cut) return pts;
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const P = pts[(i + n - 1) % n], V = pts[i], N = pts[(i + 1) % n];
    const l1 = Math.hypot(P[0] - V[0], P[1] - V[1]), l2 = Math.hypot(N[0] - V[0], N[1] - V[1]), c = Math.min(cut, 0.45 * l1, 0.45 * l2);
    const A = [V[0] + ((P[0] - V[0]) / l1) * c, V[1] + ((P[1] - V[1]) / l1) * c], B = [V[0] + ((N[0] - V[0]) / l2) * c, V[1] + ((N[1] - V[1]) / l2) * c];
    for (let s = 0; s <= steps; s++) { const t = s / steps, u = 1 - t; out.push([u * u * A[0] + 2 * t * u * V[0] + t * t * B[0], u * u * A[1] + 2 * t * u * V[1] + t * t * B[1]]); }
  }
  return out;
}

/**
 * One plate shape with its pole and fittings as a geometry. Per vertex: position (for the plate: its place in the plate's own unit box, +-0.5, and its depth in metres;
 * for the pole: x, z in metres and y 1 at the top, scaled to the pole's height), normal, uv (the steel's cell for everything but the face), and aGeo = (part, ox, oy):
 * part 0 the pole, 1 the face (its uv is worked out in the shader from the plate's own coordinates), 2 the rest of the plate and the fittings; (ox, oy) the vertex's
 * offset in metres from the plate's unit-box position (the rounding of a corner, the rim), which must not stretch when the plate is drawn bigger or smaller.
 */
function template(shape, w, h, metal) {
  const P = [], N = [], U = [], G = [], I = [];
  const vert = (ax, ay, z, nx, ny, nz, u, v, part, ox = 0, oy = 0) => { P.push(ax, ay, z); N.push(nx, ny, nz); U.push(u, v); G.push(part, ox, oy); return P.length / 3 - 1; };
  const [bu, bv, bdu, bdv] = metal.back, [pu, pv, pdu, pdv] = metal.pole;
  const bk = (ax, ay) => [bu + (ax + 0.5) * bdu, bv + (ay + 0.5) * bdv];
  // ---- the plate
  const out = outline(shape, w, h), n = out.length, rect = shape === 'rect';
  const cx = out.reduce((s, p) => s + p[0], 0) / n, cy = out.reduce((s, p) => s + p[1], 0) / n;
  const nrm = out.map((p, i) => { const a = out[(i + n - 1) % n], b = out[(i + 1) % n], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1; return [ty / l, -tx / l]; });
  const place = (p, inward) => {   // a point of the outline (moved `inward` metres towards the middle): [anchor x, anchor y, offset x, offset y]
    let dx = cx - p[0], dy = cy - p[1], l = Math.hypot(dx, dy) || 1;
    if (rect) { const sx = p[0] >= 0 ? 0.5 : -0.5, sy = p[1] >= 0 ? 0.5 : -0.5; dx = -sx; dy = -sy; l = Math.hypot(dx, dy); return [sx, sy, p[0] - sx * w + (dx / l) * inward, p[1] - sy * h + (dy / l) * inward]; }
    return [(p[0] + (dx / l) * inward) / w, (p[1] + (dy / l) * inward) / h, 0, 0];
  };
  const zf = PLATE_Z + PLATE_T / 2, zb = zf - BEVEL, zk = PLATE_Z - PLATE_T / 2;
  const inn = out.map((p) => place(p, INSET)), outr = out.map((p) => place(p, 0));
  // the face: a fan over the inner outline
  const fc = vert(0, 0, zf, 0, 0, 1, 0, 0, 1);
  const fi = inn.map((q) => vert(q[0], q[1], zf, 0, 0, 1, 0, 0, 1, q[2], q[3]));
  for (let i = 0; i < n; i++) I.push(fc, fi[i], fi[(i + 1) % n]);
  // the rim: a bevel from the face's edge down to the plate's edge (it carries the face's own colour)
  const bi = inn.map((q, i) => vert(q[0], q[1], zf, nrm[i][0] * 0.6, nrm[i][1] * 0.6, 0.8, 0, 0, 1, q[2], q[3]));
  const bo = outr.map((q, i) => vert(q[0], q[1], zb, nrm[i][0] * 0.6, nrm[i][1] * 0.6, 0.8, 0, 0, 1, q[2], q[3]));
  for (let i = 0, j = 1; i < n; i++, j = (i + 1) % n) I.push(bi[i], bo[i], bo[j], bi[i], bo[j], bi[j]);
  // the edge: a wall of bare aluminium
  const wo = outr.map((q, i) => { const [u, v] = bk(q[0], q[1]); return vert(q[0], q[1], zb, nrm[i][0], nrm[i][1], 0, u, v, 2, q[2], q[3]); });
  const wi = outr.map((q, i) => { const [u, v] = bk(q[0], q[1]); return vert(q[0], q[1], zk, nrm[i][0], nrm[i][1], 0, u, v, 2, q[2], q[3]); });
  for (let i = 0, j = 1; i < n; i++, j = (i + 1) % n) I.push(wo[i], wi[i], wi[j], wo[i], wi[j], wo[j]);
  // the back
  const [kcu, kcv] = bk(0, 0), kc = vert(0, 0, zk, 0, 0, -1, kcu, kcv, 2);
  const kr = outr.map((q) => { const [u, v] = bk(q[0], q[1]); return vert(q[0], q[1], zk, 0, 0, -1, u, v, 2, q[2], q[3]); });
  for (let i = 0; i < n; i++) I.push(kc, kr[(i + 1) % n], kr[i]);
  // ---- the fittings: two clamps round the pole and two brackets to the back of the plate, at +-0.3 of the plate's height
  const box = (ay, x0, x1, y0, y1, z0, z1) => {
    const f = (nx, ny, nz, c) => { const q = c.map(([x, y, z]) => { const [u, v] = [pu + (x * 3 + 0.5) * pdu, pv + 0.5 * pdv]; return vert(0, ay, z, nx, ny, nz, u, v, 2, x, y); }); I.push(q[0], q[1], q[2], q[0], q[2], q[3]); };
    f(0, 0, 1, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]); f(0, 0, -1, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
    f(1, 0, 0, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]); f(-1, 0, 0, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
    f(0, 1, 0, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]); f(0, -1, 0, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
  };
  for (const ay of [-0.3, 0.3]) { box(ay, -0.038, 0.038, -0.014, 0.014, -0.038, 0.038); box(ay, -0.022, 0.022, -0.009, 0.009, 0.03, PLATE_Z - PLATE_T / 2); }
  // ---- the pole: a tube from 30 cm under the pavement to y = 1 (the instance's pole height), with a flat cap
  const ring = (y) => Array.from({ length: POLE_SIDES + 1 }, (_, k) => { const a = (k / POLE_SIDES) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return vert(c * POLE_R, y, s * POLE_R, c, 0, s, pu + (k / POLE_SIDES) * pdu, pv + (y < 0 ? 0 : 1) * pdv, 0, 0, 0); });
  const lo = ring(-0.3), hi = ring(1);
  for (let k = 0; k < POLE_SIDES; k++) I.push(lo[k], hi[k], hi[k + 1], lo[k], hi[k + 1], lo[k + 1]);
  const cap = vert(0, 1, 0, 0, 1, 0, pu + pdu / 2, pv + pdv, 0), capR = Array.from({ length: POLE_SIDES + 1 }, (_, k) => { const a = (k / POLE_SIDES) * Math.PI * 2; return vert(Math.cos(a) * POLE_R, 1, Math.sin(a) * POLE_R, 0, 1, 0, pu + pdu / 2, pv + pdv, 0); });
  for (let k = 0; k < POLE_SIDES; k++) I.push(cap, capR[k + 1], capR[k]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aGeo', new THREE.Float32BufferAttribute(G, 3));
  g.setIndex(I);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.4, 0), 3.45);   // (a lying pole reaches 3.2 m; under 3.5, so that shadows.js does not count a sign among the big casters)
  return g;
}

// ---------------------------------------------------------------- materials
const DECL = 'attribute vec4 aSz;\nattribute vec4 aCell;\nattribute vec3 aGeo;\n';
// fits the template to the instance: the pole to its height; the plate to its size and its place on the pole
const FIT = `
  if ( aGeo.x < 0.5 ) { transformed.y = position.y >= 0.0 ? position.y * aSz.w : position.y; }
  else { transformed.xy = position.xy * aSz.xy + aGeo.yz; transformed.y += aSz.z; }`;
const FIT_UV = `
  if ( aGeo.x > 0.5 && aGeo.x < 1.5 ) vMapUv = aCell.xy + ( position.xy + aGeo.yz / aSz.xy + 0.5 ) * aCell.zw;`;
// light thrown straight back: the sheeting on the faces answers a headlight to whoever stands near it
const RETRO = `
  {
    vec3 retro = vec3( 0.0 );
    #if NUM_SPOT_LIGHTS > 0
    {
      vec3 vv = normalize( vViewPosition );
      for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
        SpotLight sl = spotLights[ i ];
        vec3 lv = sl.position + vViewPosition; float ld = length( lv ); vec3 l = lv / ld;
        float cone = smoothstep( sl.coneCos, sl.penumbraCos, dot( l, sl.direction ) );
        if ( cone <= 0.0 ) continue;
        retro += sl.color * cone * getDistanceAttenuation( ld, sl.distance, sl.decay ) * pow( max( dot( l, vv ), 0.0 ), 40.0 ) * max( dot( normal, l ), 0.0 );
      }
    }
    #endif
    if ( uLampOn > 0.001 ) {
      vec3 wv = normalize( cameraPosition - vLampW ), wn = inverseTransformDirection( normal, viewMatrix );
      for ( int i = 0; i < ${CAR_N}; i ++ ) {
        vec4 Cp = uCarP[ i ]; if ( Cp.w <= 0.0 ) continue;
        vec3 d = Cp.xyz - vLampW; float r2 = dot( d, d ); if ( r2 > 1296.0 ) continue;
        vec3 l = d * inversesqrt( r2 ); vec4 D = uCarD[ i ];
        float beam = smoothstep( D.w, D.w + 0.2, dot( - l, D.xyz ) ); if ( beam <= 0.0 ) continue;
        float cut = 1.0 - r2 / 1296.0;
        retro += uCarC * Cp.w * beam * pow( max( dot( l, wv ), 0.0 ), 40.0 ) * max( dot( wn, l ), 0.0 ) * cut * cut / max( r2, 5.0 ) * 0.3;
      }
    }
    totalEmissiveRadiance += retro * diffuseColor.rgb * ( RECIPROCAL_PI * 7.0 ) * vSheet;
  }`;
function signMaterial(map, key) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.4, metalness: 0.2 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = DECL + 'varying float vSheet;\n' + sh.vertexShader
      .replace('#include <uv_vertex>', '#include <uv_vertex>' + FIT_UV + '\n  vSheet = ( aGeo.x > 0.5 && aGeo.x < 1.5 ) ? 1.0 : 0.0;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + FIT);
    sh.fragmentShader = 'varying float vSheet;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>' + RETRO);
  };
  m.customProgramCacheKey = () => `roadsign-${key}-v1`;
  return lampLit(m);   // (the street lamps and the cars' headlights light it like the rest of the world, and its sheeting reads their uniforms)
}
let depthMat = null;
function depthMaterial() {   // the shadow of a sign: the same fit, or its pole would be a metre tall and its plate a unit square
  if (depthMat) return depthMat;
  depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depthMat.onBeforeCompile = (sh) => { sh.vertexShader = DECL + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + FIT); };
  depthMat.customProgramCacheKey = () => 'roadsign-depth-v1';
  return depthMat;
}

// ---------------------------------------------------------------- building
const M = new THREE.Matrix4(), C = new THREE.Color();
const rnd = (a, b) => a + Math.random() * (b - a);
const KIND_HEIGHT = (k) => SIGNS[k]?.h ?? TOWN_PLATE.h;

/**
 * Builds the signs. `list`: [{ x, y, z, nx, nz, kind, top?, text? }]: the foot (y the ground there), the unit vector the face looks along (towards the drivers
 * it is for), the kind (a key of SIGNS in signfaces.js, `town:NAME`, or 'name' with its `text`), and `top`: the name of a street whose blade rides on the pole above the
 * plate. `collide(x0, z0, x1, z1, h, small)` adds a collision box and returns it. Returns the signs object: signs, hit(i, dx, dz, speed, onFoot), update(dt, cam),
 * counts (by kind), and `sound` / `fx` to be filled in by the game.
 */
export function buildSigns(scene, list, collide) {
  const towns = [...new Set(list.filter((s) => s.kind.startsWith('town:')).map((s) => s.kind.slice(5)))];
  const names = [...new Set(list.flatMap((s) => (s.kind === 'name' ? [s.text] : s.top ? [s.top] : [])))];
  const faces = makeAtlas(towns), nameAtlas = makeNameAtlas(names);
  if (names.length > nameAtlas.capacity) console.warn('roadsigns: more street names than room for their plates', names.length, nameAtlas.capacity);
  const mats = { face: signMaterial(faces.texture, 'face'), name: signMaterial(nameAtlas.texture, 'name') };
  const geos = {}; for (const sh of SHAPES) { const k = Object.values(SIGNS).find((s) => s.shape === sh); geos[sh] = template(sh, k.w, k.h, faces.metal); }
  geos.town = geos.rect;   // (a rect plate's rounding does not depend on its size)
  geos.name = template('rect', NAME_PLATE.w, NAME_PLATE.h, nameAtlas.metal);   // (the blades' steel is in their own atlas)

  // every sign's own state (a post, postphysics.js) and its plates
  const counts = {}, tiles = new Map(), signs = [];
  const group = (s) => (s.kind === 'name' ? 'name' : s.kind.startsWith('town:') ? 'town' : SIGNS[s.kind].shape);
  const entries = [];   // [tile key, group, sign, plate]
  list.forEach((s, i) => {
    const S = { i, x: s.x, y: s.y, z: s.z, ry: Math.atan2(s.nx, s.nz) + rnd(-0.05, 0.05), kind: s.kind, tx: 0, tz: 0, vx: 0, vz: 0, bx: 0, bz: 0, fall: null, parts: [], broken: false };
    counts[s.kind] = (counts[s.kind] || 0) + 1;
    const own = s.kind === 'name' ? { w: NAME_PLATE.w, h: NAME_PLATE.h, uv: nameAtlas.uv.get(s.text), bottom: 2.3 } : s.kind.startsWith('town:') ? { w: TOWN_PLATE.w, h: TOWN_PLATE.h, uv: faces.uv[s.kind], bottom: 1.8 }
      : { w: SIGNS[s.kind].w, h: SIGNS[s.kind].h, uv: faces.uv[s.kind], bottom: BOTTOM };
    const plates = [{ ...own, cy: own.bottom + own.h / 2, mat: s.kind === 'name' ? 'name' : 'face', g: group(s) }];
    let top = own.bottom + own.h + 0.1;
    if (s.top && nameAtlas.uv.get(s.top)) { const b = own.bottom + own.h + 0.03; plates.push({ w: NAME_PLATE.w, h: NAME_PLATE.h, uv: nameAtlas.uv.get(s.top), cy: b + NAME_PLATE.h / 2, mat: 'name', g: 'name', pole: 0 }); top = b + NAME_PLATE.h + 0.1; counts['name (on a pole)'] = (counts['name (on a pole)'] || 0) + 1; }
    plates[0].pole = top; S.top = top;
    S.shape = Array.from({ length: Math.ceil(top / 0.2) + 1 }, (_, k, n = Math.ceil(top / 0.2)) => [0, (top * k) / n, 0, POLE_R + 0.005]);   // (where it can touch things: the pole, and the plates' edges)
    for (const q of plates) for (const x of [-0.5, 0, 0.5]) for (const y of [-0.5, 0, 0.5]) if (x) S.shape.push([x * q.w, q.cy + y * q.h, PLATE_Z, 0.012]);
    for (const p of plates) { const key = `${Math.floor(s.x / TILE)},${Math.floor(s.z / TILE)}|${p.g}`; (tiles.get(key) || tiles.set(key, []).get(key)).push([S, p]); }
    S.box = collide(s.x - 0.09, s.z - 0.09, s.x + 0.09, s.z + 0.09, top, true); S.box.sign = i;
    signs.push(S);
  });
  // One mesh for each shape of plate, for the whole island (a handful of draw calls, not one for every square and shape), the squares' signs
  // standing in it square after square; each frame the ones in view are packed at its front (viewcull.js cullRuns). A second mesh of each
  // holds the ones whose shadows can fall into the view, and only the shadow maps draw it (shadows.js: layer SHADOW).
  const meshes = [], pools = [], squares = new Map(), shapes = new Map();
  // (in a group of their own, not loose in the scene: shadows.js cuts a city-wide mesh that casts and lies there into tiles of its own)
  const root = new THREE.Group(); root.name = 'road signs'; scene.add(root);
  for (const [key, items] of tiles) { const [tk, g] = key.split('|'); (shapes.get(g) || shapes.set(g, []).get(g)).push([tk, items]); }
  for (const [g, groups] of shapes) {
    const all = [], runs = [];
    for (const [tk, items] of groups) {
      let sq = squares.get(tk);
      if (!sq) { const [tx, tz] = tk.split(',').map(Number); squares.set(tk, (sq = { x: (tx + 0.5) * TILE, z: (tz + 0.5) * TILE, items: [], seen: false, near: false })); }
      runs.push({ sq, from: all.length, to: all.length + items.length, mode: 0 }); all.push(...items); sq.items.push(...items.map(([S]) => ((S.sq = sq), S)));
    }
    const n = all.length, sz = new Float32Array(n * 4), cell = new Float32Array(n * 4), colour = [];
    all.forEach(([S, p], k) => {
      sz.set([p.w, p.h, p.cy, p.pole], k * 4); cell.set(p.uv, k * 4);
      const v = rnd(0.8, 1), w = rnd(0, 0.06); colour.push([v, v - w * 0.5, v - w]);   // (this sign's age: a little greyer or yellower, some fainter than others)
    });
    const make = () => {
      const geo = new THREE.BufferGeometry();
      for (const a of ['position', 'normal', 'uv', 'aGeo']) geo.setAttribute(a, geos[g].attributes[a]);
      geo.setIndex(geos[g].index); geo.boundingSphere = geos[g].boundingSphere;
      geo.setAttribute('aSz', new THREE.InstancedBufferAttribute(sz.slice(), 4)); geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell.slice(), 4));
      const mesh = new THREE.InstancedMesh(geo, g === 'name' ? mats.name : mats.face, n);
      mesh.customDepthMaterial = depthMaterial(); mesh.name = 'road signs'; mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false;
      all.forEach(([S], k) => { mesh.setMatrixAt(k, postPose(S, M)); mesh.setColorAt(k, C.setRGB(...colour[k])); });
      root.add(mesh); meshes.push(mesh); return mesh;
    };
    const seen = make(), shade = make(); shade.layers.set(SHADOW);
    // each copy's ball: the pole and its plates, upright or fallen over
    const balls = all.map(([S]) => [S.x, S.y + S.top / 2, S.z, S.top * 1.2 + 0.8, S.top]);
    const pool = { runs, seen: new Culled([seen], balls, ['aSz', 'aCell']), shade: new Culled([shade], balls, ['aSz', 'aCell']) };
    all.forEach(([S], k) => S.parts.push({ pool, k }));
    pools.push(pool);
  }
  // each square's ball round all of its signs'
  for (const sq of squares.values()) {
    let y0 = Infinity, y1 = -Infinity, r = 0, h = 0;
    for (const S of sq.items) { const br = S.top * 1.2 + 0.8, y = S.y + S.top / 2; y0 = Math.min(y0, y - br); y1 = Math.max(y1, y + br); r = Math.max(r, Math.hypot(S.x - sq.x, S.z - sq.z) + br); h = Math.max(h, S.top); }
    sq.ball = [sq.x, (y0 + y1) / 2, sq.z, Math.hypot(r, (y1 - y0) / 2), h];
  }
  /** Of each mesh, only the signs to be drawn (and those whose shadows are): every frame, as the camera turns. */
  const cull = () => {
    const reach = shadowReach();
    for (const sq of squares.values()) sq.mode = sq.seen || sq.near ? tileMode(view, ...sq.ball) : 0;
    for (const P of pools) {
      for (const r of P.runs) r.mode = r.sq.seen ? r.sq.mode : 0;
      P.seen.cullRuns(P.runs, view, Infinity, !reach); P.seen.meshes[0].castShadow = !reach;   // (no cascades: they cast into the one shadow map themselves)
      for (const r of P.runs) r.mode = r.sq.near ? r.sq.mode : 0;
      P.shade.cullRuns(P.runs, view, reach);
    }
  };

  const active = new Set(), fallen = [];   // signs moving (shuddering or falling); all that are down
  let pick = 0, down = 0;
  const camDist = (S) => (api.cam ? Math.hypot(S.x - api.cam.position.x, S.z - api.cam.position.z) : 1e9);
  const write = (S) => { postPose(S, M); for (const { pool, k } of S.parts) { pool.seen.setAt(k, M); pool.shade.setAt(k, M); } };   // (drawn at the next cull)
  function sparks(S, n) {
    const fx = api.fx; if (!fx?.drops) return;
    const f = S.fall, a = f ? f.a : 0, top = f ? [S.x + f.dx * Math.sin(a) * S.top, S.y + Math.cos(a) * S.top, S.z + f.dz * Math.sin(a) * S.top] : [S.x, S.y + S.top, S.z];
    for (let k = 0; k < n; k++) fx.drops.emit({ x: top[0], y: top[1], z: top[2], vx: rnd(-2, 2), vy: rnd(0.4, 2.6), vz: rnd(-2, 2), life: rnd(0.2, 0.5), s0: 0.03, s1: 0.008, a: 1, r: 1, g: rnd(0.75, 0.95), b: 0.6, grav: 9.8, drag: 0.3, kind: 2, spin: 0 });
  }
  const api = {
    signs, meshes, counts, sound: null, fx: null, cam: null,
    /** A knock on sign i, pushed towards (dx, dz) by a blow of `speed` m/s (a car, or `onFoot` a man): it springs back bent, or goes over and stays down. */
    hit(i, dx, dz, speed, onFoot = false, by = null) {
      const S = signs[i]; if (!S || S.fall || speed < 0.8) return;
      const now = performance.now(); if (now - (S.last || 0) < 180) return; S.last = now;   // (a man leaning on a post is one knock, not sixty)
      const l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, s = api.sound, near = s ? Math.max(0, 1 - camDist(S) / 60) : 0;
      if (speed > (onFoot ? SIGN_DOWN_FOOT : SIGN_DOWN) || Math.hypot(S.bx + ux * 0.05, S.bz + uz * 0.05) > 0.34) { // knocked over: it breaks off or is bent over at its foot, and crashes down (physics/poles.js)
        startFall(S, ux, uz, speed * 0.07 + 0.3, { kg: 14, com: S.top * 0.56, len: S.top, points: S.shape, firm: speed > 9 ? 0 : 2.5 }, by); fallen.push(S); S.broken = true; S.box.cx = S.box.cz = 1e7;   // (nothing stands there any more)
        if (s && !s.impacts?.sign(S, speed, true, onFoot) && near > 0) s.signCrash?.(near, true);
        sparks(S, 5);
      } else { // bent: it rings, and leans a little further for good
        const b = Math.min(0.16, speed * 0.03); S.bx += ux * b; S.bz += uz * b; S.vx += ux * speed * 0.06; S.vz += uz * speed * 0.06;
        if (s && !s.impacts?.sign(S, speed, false, onFoot) && near > 0) s.signCrash?.(near * Math.min(1, speed / 5), false);
      }
      active.add(S);
    },
    update(dt, cam) {
      api.cam = cam;
      // only the squares near the player are drawn (as streaming.js does the roads), and only those very near cast a shadow
      if ((pick -= dt) <= 0) {
        pick = 0.25;
        const R = loadRadius(), px = cam.position.x, pz = cam.position.z;
        for (const sq of squares.values()) { const d = Math.hypot(sq.x - px, sq.z - pz) - TILE * 0.75; sq.seen = !R || d < R + 35; sq.near = d < 90; }
      }
      for (const S of fallen) if (!active.has(S) && S.fall.body.disturbed()) active.add(S);   // (one that lay there, and a car has run into it)
      for (const S of active) {
        let moved = false;
        if (S.fall) {
          const ev = fall(S, dt), p = S.fall.body.p; for (const { pool, k } of S.parts) { const b = pool.seen.balls[k], t = S.sq.ball; b[0] = p.x; b[1] = p.y; b[2] = p.z; t[3] = Math.max(t[3], Math.hypot(p.x - t[0], p.y - t[1], p.z - t[2]) + b[3]); }
          if (ev === 'bounce') { const s = api.sound, near = Math.max(0, 1 - camDist(S) / 60); if (s && !s.impacts?.signLands(S, S.fall.hit) && near > 0) s.signCrash?.(near, true); sparks(S, 8); }
          moved = true;
          if (ev === 'rest') active.delete(S);
        } else if (swinging(S)) { shudder(S, dt); moved = true; }
        if (moved) write(S);
        if (!S.fall && !swinging(S)) active.delete(S);
      }
      cull();
    },
  };
  SIGN_HITS.hit = api.hit;
  return api;
}
