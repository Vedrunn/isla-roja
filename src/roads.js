// Roads: the asphalt of every street and highway, laid as one surface that never overlaps itself, and the paint on it.
// - The asphalt is a scanned texture (Poly Haven "asphalt_02", CC0): its colour, a normal map made from its 16-bit height scan, and a
//   packed map (R cavity occlusion, G roughness, B height), baked to 2K from the 4K originals (assets/road/).
// - It is mapped in world space (TILE metres a repeat), so every street, junction and highway is one continuous surface, and it is
//   hex-tiled (after Mikkelsen, "Practical Real-Time Hex-Tiling", JCGT 2022): each hex cell, about a repeat across, takes the scan at its
//   own offset, laid along the street (the scan's long cracks follow the road, as on a real one) give or take a few degrees, and
//   neighbouring cells blend where they meet, so the repeat never shows. On top, a large-scale tone variation: older, greyer stretches and
//   fresher, blacker patches.
// - Streets: a ribbon along each edge of the road graph, trimmed where the crossing street begins, and one polygon filling each junction
//   or bend. Nothing is drawn twice, so no two surfaces fight over the same pixels (the old ribbons ran through every junction, under a
//   disc, at almost the same height, each with its own texture mapping).
// - Wear across a street, from a per-vertex attribute (offset from the middle, half width, weight): grime in the gutters, darker polished
//   wheel paths and an oil line down each lane. It fades out inside the junctions.
// - Paint: lane and edge lines, the avenues' yellow lines and the zebra crossings, as thin quads 5 mm over the asphalt that take its relief
//   and are worn through in its low spots.
import * as THREE from 'three';
import { wettable } from './atmosphere.js';
import { wearTexture } from './surfaces.js';

export const ROAD_Y = 0.004;          // the street surface, just over Havana's flat ground (fx.js lays skid marks and stains at +12..16 mm)
export const PAINT_Y = ROAD_Y + 0.005; // road paint
export const TILE = 2.5;              // metres of road one repeat of the scan covers (its stones are then their real size)
const CELL = 500;                     // streets are merged into meshes per 500 m square, so the camera skips the ones behind it

/**
 * Hex tiling reads every map three times a pixel, once for each corner of the triangle it lies in, all with the dearest filtering: the road alone was
 * a third of the time a slow graphics card spent on a frame. But the blend is sharp: over most of the ground one corner covers the others. A corner whose
 * share is below this part of the largest one's is not read. (Shared by the asphalt, its paint and the setts of the pavements.)
 */
export const HEX_CUT = { value: 0.01 };
export const setHexQuality = (level) => { HEX_CUT.value = { low: 0.25, medium: 0.03, high: 0.01 }[level] ?? 0.004; };

// ---------------------------------------------------------------- textures
const BASE = 'assets/road/';
const U = {
  uDiff: { value: null }, uNor: { value: null }, uArm: { value: null }, uWearMap: { value: null },
  // x hex cells per repeat, y blend sharpness, z normal strength, w large-scale variation
  uHex: { value: new THREE.Vector4(0.85, 6, 1.0, 1.0) },
  uHexCut: HEX_CUT,
};

/** Loads the asphalt maps (once). Await before building any road. */
export function loadRoadTextures() {
  if (loadRoadTextures.p) return loadRoadTextures.p;
  const L = new THREE.TextureLoader();
  const load = (name, srgb) => L.loadAsync(BASE + name).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 16;
    return t;
  });
  return (loadRoadTextures.p = Promise.all([load('asphalt_02_diff.jpg', true), load('asphalt_02_nor.jpg', false), load('asphalt_02_arm.jpg', false)])
    .then(([diff, nor, arm]) => { U.uDiff.value = diff; U.uNor.value = nor; U.uArm.value = arm; U.uWearMap.value = wearTexture(); return U; }));
}

// ---------------------------------------------------------------- shader
const GLSL_PARS = /* glsl */ `
uniform sampler2D uDiff, uNor, uArm, uWearMap;
uniform vec4 uHex;
uniform float uHexCut;
const float ROAD_TILE = ${TILE.toFixed(3)};

// a random pair per hex cell (integer hash: no sin(), so cells far from the origin stay random)
vec4 hexHash( ivec2 p ) {
  uvec2 q = uvec2( p + ivec2( 1048576 ) );
  uint n = ( q.x * 1597334673u ) ^ ( q.y * 3812015801u );
  n = ( n ^ ( n >> 16u ) ) * 2246822519u; n ^= n >> 13u;
  uint m = n * 1664525u + 1013904223u, k = m * 1664525u + 1013904223u, j = k * 1664525u + 1013904223u;
  return vec4( uvec4( n, m, k, j ) >> 8u ) / 16777216.0;
}

// The asphalt at a point (uv in repeats; dir2: the street's direction as a doubled angle, (cos 2θ, sin 2θ) with θ = atan(dx, dz), so a
// street and its reverse agree): colour, tangent-space normal, packed map (cavity, roughness, height).
// The point falls in a triangle of the hex lattice; each of its three corners samples the scan shifted its own way and laid along the
// street (the scan's cracks run up the picture, like the long cracks of a real road), give or take a few degrees and turned end for end
// at random; the three are blended by distance, sharpened towards the brighter stones (so the joins follow the aggregate, not a line).
void asphaltAt( vec2 uv, vec2 dir2, out vec3 col, out vec3 nrm, out vec3 arm ) {
  float th = 0.5 * atan( dir2.y, dir2.x );
  float sd = sin( th ), cd = cos( th );
  mat2 M = mat2( cd, sd, -sd, cd ); // takes the street's direction (sd, cd) to the scan's v axis
  vec2 st = uv * uHex.x;
  vec2 sk = vec2( st.x - 0.57735027 * st.y, 1.15470054 * st.y );
  ivec2 b = ivec2( floor( sk ) ); vec2 f = fract( sk );
  ivec2 v[3]; vec3 w;
  if ( f.x + f.y < 1.0 ) { v[0] = b; v[1] = b + ivec2( 1, 0 ); v[2] = b + ivec2( 0, 1 ); w = vec3( 1.0 - f.x - f.y, f.x, f.y ); }
  else { v[0] = b + ivec2( 1, 1 ); v[1] = b + ivec2( 1, 0 ); v[2] = b + ivec2( 0, 1 ); w = vec3( f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x ); }
  vec2 dx = dFdx( uv ), dy = dFdy( uv );
  vec3 c[3], n[3], a[3]; vec3 lw = vec3( 0.0 ), share = pow( max( w, vec3( 0.0 ) ), vec3( uHex.y ) );
  float least = max( share.x, max( share.y, share.z ) ) * uHexCut;
  for ( int i = 0; i < 3; i++ ) {
    if ( share[i] < least ) { share[i] = 0.0; c[i] = n[i] = a[i] = vec3( 0.0 ); continue; }   // (textureGrad: the reads below may stand in a branch)
    vec4 h = hexHash( v[i] );
    vec2 cen = vec2( float( v[i].x ) + 0.5 * float( v[i].y ), 0.8660254 * float( v[i].y ) ) / uHex.x;
    float an = ( h.x - 0.5 ) * 0.3 + ( h.y < 0.5 ? 3.14159265 : 0.0 ), cs = cos( an ), sn = sin( an );
    mat2 R = mat2( cs, sn, -sn, cs ) * M;
    vec2 p = R * ( uv - cen ) + h.zw;
    vec2 gx = R * dx, gy = R * dy;
    c[i] = textureGrad( uDiff, p, gx, gy ).rgb;
    n[i] = textureGrad( uNor, p, gx, gy ).xyz * 2.0 - 1.0;
    n[i].xy = n[i].xy * R; // back from the turned scan into the road's own frame
    a[i] = textureGrad( uArm, p, gx, gy ).rgb;
    lw[i] = dot( c[i], vec3( 0.2126, 0.7152, 0.0722 ) );
  }
  vec3 W = mix( vec3( 1.0 ), lw * 3.0, 0.6 ) * share;
  W /= W.x + W.y + W.z;
  col = c[0] * W.x + c[1] * W.y + c[2] * W.z;
  nrm = normalize( n[0] * W.x + n[1] * W.y + n[2] * W.z );
  arm = a[0] * W.x + a[1] * W.y + a[2] * W.z;
}

// The surface frame of a road for the normal map: the scan's u runs along world x, its v along world z, laid onto the surface normal.
mat3 roadFrame( vec3 N ) {
  vec3 T = ( viewMatrix * vec4( 1.0, 0.0, 0.0, 0.0 ) ).xyz, B = ( viewMatrix * vec4( 0.0, 0.0, 1.0, 0.0 ) ).xyz;
  T = normalize( T - N * dot( N, T ) ); B = normalize( B - N * dot( N, B ) );
  return mat3( T, B, N );
}
`;

/**
 * The patch shared by asphalt and paint. `paint`: the paint version (vertex colour over the asphalt's relief, worn through in the low spots).
 * Runs after atmosphere.js's wettable() patch, whose code it keeps after its own (wet roughness and puddles then act on this surface).
 */
function patch(sh, paint) {
  Object.assign(sh.uniforms, U);
  const vary = paint ? 'varying vec2 vPaint;\nvarying vec2 vDir;\n' : 'varying vec3 vRoad;\nvarying vec2 vDir;\n';
  sh.vertexShader = (paint ? 'attribute vec2 aPaint;\n' : 'attribute vec3 aRoad;\n') + 'attribute vec2 aDir;\n' + vary + sh.vertexShader
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${paint ? 'vPaint = aPaint;' : 'vRoad = aRoad;'}\nvDir = aDir;`);
  sh.fragmentShader = vary + GLSL_PARS + sh.fragmentShader
    .replace('#include <map_fragment>', `
      vec3 aCol, aNrm, aArm;
      asphaltAt( vWetW.xz / ROAD_TILE, vDir, aCol, aNrm, aArm );
      // large-scale variation: R big blotches (age and sun), B mid-sized patches (fresher tar laid over repairs)
      vec4 wBig = texture2D( uWearMap, vWetW.xz * 0.0137 ), wMid = texture2D( uWearMap, vWetW.xz * 0.031 + 0.37 );
      float grey = smoothstep( 0.55, 0.9, wBig.r ) * uHex.w, fresh = smoothstep( 0.76, 0.82, wMid.b ) * uHex.w;
      ${paint ? `
        // paint: worn through where the scan is low (between the stones, in the cracks), more so where the street is worn
        float wornK = 0.3 + 0.32 * wMid.g + 0.15 * grey;
        float edgeK = 1.0 - smoothstep( 0.0, 0.18, min( vPaint.x, 1.0 - vPaint.x ) ) * 0.6;
        if ( aArm.b < wornK * edgeK + 0.12 ) discard;
        diffuseColor.rgb = mix( vec3( 1.0 ), aCol * 2.6, 0.22 ) * mix( 0.72, 1.0, aArm.r );
        float aRough = mix( 0.62, 0.8, aArm.g );
      ` : `
        vec3 asphalt = aCol * ( 1.0 + ( wBig.r - 0.5 ) * 0.2 * uHex.w );
        // the scan is cracked all over: here it is, there it is smoother (a street is cracked in stretches, in patches), the cracks' dark and relief eased
        float crackAmt = 0.4 + 0.6 * smoothstep( 0.3, 0.7, wMid.g );
        asphalt *= 1.0 + ( 1.0 - aArm.r ) * 0.7 * ( 1.0 - crackAmt );
        asphalt = mix( asphalt, vec3( dot( asphalt, vec3( 0.3333 ) ) ) * 1.18, grey * 0.35 ); // sun-bleached, greyer stretches
        asphalt = mix( asphalt, asphalt * vec3( 0.8, 0.8, 0.82 ), fresh );                   // patched: blacker, fresher tar
        // across the street: grime in the gutters, polished wheel paths and an oil line down the middle of each lane
        float lat = abs( vRoad.x ), hw = max( vRoad.y, 0.5 ), k = clamp( vRoad.z, 0.0, 1.0 );
        float gutter = smoothstep( hw - 0.8, hw - 0.08, lat ) * k;
        float lanes = hw >= 5.5 ? 2.0 : 1.0, lw2 = hw / lanes, lc = ( min( floor( lat / lw2 ), lanes - 1.0 ) + 0.5 ) * lw2, dl = abs( lat - lc );
        float along = texture2D( uWearMap, vWetW.xz * 0.09 ).g;
        float wheel = ( 1.0 - smoothstep( 0.16, 0.42, abs( dl - 0.82 ) ) ) * k * ( 1.0 - gutter );
        float oil = ( 1.0 - smoothstep( 0.08, 0.5, dl ) ) * k * smoothstep( 0.25, 0.75, along ) * ( 1.0 - gutter );
        asphalt *= 1.0 - 0.13 * wheel - 0.16 * oil;
        asphalt = mix( asphalt, asphalt * vec3( 0.82, 0.76, 0.68 ) + vec3( 0.012, 0.009, 0.006 ), gutter * 0.85 );
        diffuseColor.rgb = asphalt;
        float aRough = aArm.g * ( 1.0 - 0.14 * wheel - 0.1 * oil - 0.05 * fresh ) + 0.08 * gutter;
        aArm.r = mix( aArm.r, 1.0, 0.35 * fresh );
      `}
    `)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( aRough, 0.04, 1.0 );')
    .replace('#include <normal_fragment_maps>', `
      { vec3 mapN = aNrm; mapN.xy *= uHex.z${paint ? ' * 0.7' : ' * ( 1.0 - 0.3 * fresh ) * mix( 0.55, 1.0, crackAmt )'}; normal = normalize( roadFrame( normal ) * mapN ); }`)
    .replace('#include <aomap_fragment>', `
      { float ao = mix( 1.0, aArm.r, 0.9 ); reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= mix( 1.0, ao, 0.6 ); }`);
}

const materials = {};
function make(paint) {
  const m = new THREE.MeshStandardMaterial(paint
    ? { vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }
    : { roughness: 1 });
  wettable(m, paint ? 0 : 1);
  const wet = m.onBeforeCompile, wetKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) { wet.call(this, sh, r); patch(sh, paint); };
  m.customProgramCacheKey = function () { return `${paint ? 'paint' : 'asphalt'}-v3|${wetKey.call(this)}`; };
  return m;
}
/** The asphalt (shared by every street and highway). */
export const asphaltMaterial = () => (materials.asphalt ||= make(false));
/** Road paint: vertex colours, over the asphalt's relief and worn through in places. */
export const paintMaterial = () => (materials.paint ||= make(true));

// ---------------------------------------------------------------- geometry helpers
/** A direction (dx, dz) as the doubled angle the shader takes: the same for a street and its reverse, and smooth to interpolate. */
const dir2 = (dx, dz) => { const l = Math.hypot(dx, dz) || 1, x = dx / l, z = dz / l; return [z * z - x * x, 2 * x * z]; };

/** Collects triangles with their road attributes, then hands out one BufferGeometry. */
class Builder {
  constructor() { this.pos = []; this.road = []; this.dir = []; this.idx = []; }
  /** A vertex: offset from the street's middle, half width, lane wear weight, direction (dir2). */
  vert(x, y, z, lat, hw, k, d) { this.pos.push(x, y, z); this.road.push(lat, hw, k); this.dir.push(d[0], d[1]); return this.pos.length / 3 - 1; }
  /** A triangle facing up (wound counter-clockwise seen from above, whichever order it was given in). */
  tri(a, b, c) {
    const P = this.pos, ax = P[a * 3], az = P[a * 3 + 2];
    const up = (P[b * 3 + 2] - az) * (P[c * 3] - ax) - (P[b * 3] - ax) * (P[c * 3 + 2] - az);
    if (Math.abs(up) < 1e-9) return;
    if (up > 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  geometry() {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aRoad', new THREE.Float32BufferAttribute(this.road, 3)); g.setAttribute('aDir', new THREE.Float32BufferAttribute(this.dir, 2));
    g.setIndex(this.idx); g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}

/** Convex hull of 2D points (Andrew's monotone chain), counter-clockwise; keeps each point's extra fields. */
function hull(pts) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.z - b.z);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-9) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 1e-9) hi.pop(); hi.push(q); }
  lo.pop(); hi.pop();
  return lo.concat(hi);
}

/** Meshes from builders keyed by cell, added to the scene. */
function addCells(scene, cells, material, name) {
  const out = [];
  for (const b of cells.values()) {
    const g = b.geometry(); if (!g) continue;
    const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.castShadow = false; m.name = name; m.matrixAutoUpdate = false;
    scene.add(m); out.push(m);
  }
  return out;
}
const cellKey = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

// ---------------------------------------------------------------- the streets
/**
 * The asphalt of every street of the road graph (the city and the towns): trimmed ribbons and junction polygons, merged per cell.
 * `skip(node)`: nodes left out (the highways' own nodes). Returns the meshes.
 */
export function buildStreets(scene, graph, { skip = (n) => n.rural } = {}) {
  const N = graph.nodes, cells = new Map();
  const builder = (x, z) => { const k = cellKey(x, z); let b = cells.get(k); if (!b) cells.set(k, (b = new Builder())); return b; };
  const dir = (n, to) => { const m = N[to], l = Math.hypot(m.x - n.x, m.z - n.z) || 1; return [(m.x - n.x) / l, (m.z - n.z) / l]; };
  const live = (n) => !skip(n) && n.adj.some((e) => !skip(N[e.to]));
  const edgesOf = (n) => n.adj.filter((e) => !skip(N[e.to]));

  // how far along each street its junction reaches: past every crossing street's ribbon, so the two never overlap
  const trim = new Map(), key = (a, b) => `${a}>${b}`;
  for (const n of N) {
    if (!live(n)) continue;
    const es = edgesOf(n);
    for (const e of es) {
      const [dx, dz] = dir(n, e.to), he = e.w / 2; let t = 0;
      if (es.length === 2) { // a bend (or a straight run): just enough to clear the inside of the bend
        const o = es[0] === e ? es[1] : es[0], [ox, oz] = dir(n, o.to), cos = -(dx * ox + dz * oz), turn = Math.acos(Math.max(-1, Math.min(1, cos)));
        t = Math.max(he, o.w / 2) * Math.tan(Math.min(turn, 2.6) / 2) + 0.25;
      } else if (es.length > 2) {
        for (const o of es) {
          if (o === e) continue;
          const [ox, oz] = dir(n, o.to), sin = Math.abs(dx * oz - dz * ox), cos = dx * ox + dz * oz;
          if (sin < 0.15 && cos < 0) continue; // the street carrying straight on
          t = Math.max(t, (o.w / 2 + he * Math.abs(cos)) / Math.max(sin, 0.25) + 0.3);
        }
      }
      trim.set(key(n.id, e.to), t);
    }
  }
  const RAMP = 4; // metres over which the lane wear fades in out of a junction
  const junction = (n) => edgesOf(n).length > 2;

  // the ribbons
  const ends = new Map(); // `${node}>${other}` -> the ribbon's end corners at that node (for the junction polygon)
  for (const [a, b, len0] of graph.edges) {
    const A = N[a], B = N[b];
    if (skip(A) || skip(B)) continue;
    const len = Math.hypot(B.x - A.x, B.z - A.z); if (len < 0.01) continue;
    const w = graph.width(a, b), hw = w / 2, dx = (B.x - A.x) / len, dz = (B.z - A.z) / len, px = -dz, pz = dx;
    let s0 = trim.get(key(a, b)) || 0, s1 = len - (trim.get(key(b, a)) || 0);
    if (s1 < s0) { const m = (s0 + len - s1) > 0 ? len * (s0 / (s0 + (len - s1))) : len / 2; s0 = s1 = m; }
    const ja = junction(A), jb = junction(B);
    const stops = [[s0, ja ? 0 : 1]];
    if (s1 - s0 > 0.01) {
      const r0 = ja ? Math.min(RAMP, (s1 - s0) / 2) : 0, r1 = jb ? Math.min(RAMP, (s1 - s0) / 2) : 0;
      if (r0 > 0.01) stops.push([s0 + r0, 1]);
      if (r1 > 0.01 && s1 - r1 > s0 + r0 + 0.01) stops.push([s1 - r1, 1]);
      stops.push([s1, jb ? 0 : 1]);
    }
    const bl = builder(A.x + dx * len / 2, A.z + dz * len / 2), d = dir2(dx, dz);
    let prev = null;
    for (const [s, k] of stops) {
      const cx = A.x + dx * s, cz = A.z + dz * s;
      const L = bl.vert(cx + px * hw, ROAD_Y, cz + pz * hw, hw, hw, k, d), R = bl.vert(cx - px * hw, ROAD_Y, cz - pz * hw, -hw, hw, k, d);
      if (prev) { bl.tri(prev[0], prev[1], R); bl.tri(prev[0], R, L); }
      prev = [L, R];
    }
    // the end corners, with the offset measured going out of the junction (so a bend's polygon has one consistent side)
    ends.set(key(a, b), [{ x: A.x + dx * s0 + px * hw, z: A.z + dz * s0 + pz * hw, lat: hw, hw, k: ja ? 0 : 1, d }, { x: A.x + dx * s0 - px * hw, z: A.z + dz * s0 - pz * hw, lat: -hw, hw, k: ja ? 0 : 1, d }]);
    ends.set(key(b, a), [{ x: A.x + dx * s1 - px * hw, z: A.z + dz * s1 - pz * hw, lat: hw, hw, k: jb ? 0 : 1, d }, { x: A.x + dx * s1 + px * hw, z: A.z + dz * s1 + pz * hw, lat: -hw, hw, k: jb ? 0 : 1, d }]);
  }

  // the junctions and bends: the convex hull of the ribbon ends round each node, fanned from its middle
  for (const n of N) {
    if (!live(n)) continue;
    const es = edgesOf(n); if (es.length < 2) continue;
    // the direction the scan is laid in: a gentle bend turns it from one street to the other, a junction or a sharp corner takes the
    // widest street's throughout (interpolating between two streets at right angles would leave no direction in the middle)
    const widest = es.reduce((p, e) => (e.w > p.w ? e : p)), [wx, wz] = dir(n, widest.to), main = dir2(wx, wz);
    let blend = false;
    if (es.length === 2) { const [ax, az] = dir(n, es[0].to), [bx, bz] = dir(n, es[1].to); blend = -(ax * bx + az * bz) > Math.cos((50 * Math.PI) / 180); }
    const pts = [];
    es.forEach((e, i) => {
      const c = ends.get(key(n.id, e.to)); if (!c) return;
      // a bend keeps the lane wear going: the far street's offsets are flipped so that both sides line up through the bend
      const flip = es.length === 2 && i === 1 ? -1 : 1;
      for (const q of c) pts.push({ ...q, lat: q.lat * flip, d: blend ? q.d : main });
    });
    if (pts.length < 3) continue;
    const H = hull([...pts, { x: n.x, z: n.z, lat: 0, hw: Math.max(...es.map((e) => e.w)) / 2, k: es.length > 2 ? 0 : 1, d: main }]);
    if (H.length < 3) continue;
    let cx = 0, cz = 0, dx = 0, dz = 0; for (const q of H) { cx += q.x; cz += q.z; dx += q.d[0]; dz += q.d[1]; } cx /= H.length; cz /= H.length;
    const bl = builder(n.x, n.z), k = es.length > 2 ? 0 : 1, dl = Math.hypot(dx, dz);
    const c = bl.vert(cx, ROAD_Y, cz, 0, H.reduce((s, q) => s + q.hw, 0) / H.length, k, dl > 1e-3 ? [dx / dl, dz / dl] : main);
    const ids = H.map((q) => bl.vert(q.x, ROAD_Y, q.z, q.lat, q.hw, k * q.k, q.d));
    for (let i = 0; i < ids.length; i++) bl.tri(c, ids[i], ids[(i + 1) % ids.length]);
  }
  return addCells(scene, cells, asphaltMaterial(), 'streets');
}

/**
 * Asphalt over the corners a kerb's curve leaves free (sidewalks.js): each `poly` is [corner, arc points...] in the world, fanned from the
 * corner, with `dir` [dx, dz] the street it lies along. A hair over the streets and drawn with a polygon offset, so where a corner meets a
 * junction's polygon the two never fight.
 */
export function buildFills(scene, polys) {
  const cells = new Map();
  for (const { pts, dir } of polys) {
    const k = cellKey(pts[0][0], pts[0][1]); let b = cells.get(k); if (!b) cells.set(k, (b = new Builder()));
    const d = dir2(dir[0], dir[1]), ids = pts.map(([x, z]) => b.vert(x, ROAD_Y + 0.001, z, 0, 1, 0, d));
    for (let i = 1; i < ids.length - 1; i++) b.tri(ids[0], ids[i], ids[i + 1]);
  }
  materials.fill ||= Object.assign(make(false), { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  return addCells(scene, cells, materials.fill, 'street corners');
}

// ---------------------------------------------------------------- paint
/**
 * Road paint from a list of flat quads [x, z, across, along, angle, colour] (angle: the direction "along" points, atan2(dx, dz)),
 * merged per cell. `y(x, z)`: the surface height under a point (default: the flat streets).
 */
export function buildPaint(scene, quads, y = () => PAINT_Y) {
  const cells = new Map(), C = new THREE.Color();
  for (const [x, z, across, along, ang, color] of quads) {
    const k = cellKey(x, z); let c = cells.get(k); if (!c) cells.set(k, (c = { pos: [], col: [], uv: [], dir: [], idx: [] }));
    const dx = Math.sin(ang), dz = Math.cos(ang), px = dz, pz = -dx, ha = across / 2, hl = along / 2, base = c.pos.length / 3, d = dir2(dx, dz);
    C.set(color); // (set() already gives the linear colour)
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const qx = x + px * (u - 0.5) * 2 * ha + dx * (v - 0.5) * 2 * hl, qz = z + pz * (u - 0.5) * 2 * ha + dz * (v - 0.5) * 2 * hl;
      c.pos.push(qx, y(qx, qz), qz); c.col.push(C.r, C.g, C.b); c.uv.push(u, v * along); c.dir.push(d[0], d[1]);
    }
    // wound to face up
    const up = ((c.pos[(base + 1) * 3 + 2] - c.pos[base * 3 + 2]) * (c.pos[(base + 2) * 3] - c.pos[base * 3]) - (c.pos[(base + 1) * 3] - c.pos[base * 3]) * (c.pos[(base + 2) * 3 + 2] - c.pos[base * 3 + 2])) > 0;
    if (up) c.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); else c.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  return paintMeshes(scene, cells);
}

/** Paint strips that follow a polyline on the ground: `strips` are lists of { pts: [[x, y, z]...], width, color }. */
export function buildPaintStrips(scene, strips) {
  const cells = new Map(), C = new THREE.Color();
  for (const { pts, width, color } of strips) {
    if (pts.length < 2) continue;
    const mid = pts[pts.length >> 1], k = cellKey(mid[0], mid[2]); let c = cells.get(k); if (!c) cells.set(k, (c = { pos: [], col: [], uv: [], dir: [], idx: [] }));
    C.set(color); // (set() already gives the linear colour)
    const base = c.pos.length / 3; let acc = 0;
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = -(b[2] - a[2]) / l, nz = (b[0] - a[0]) / l;
      const d = dir2(b[0] - a[0], b[2] - a[2]);
      if (i) acc += Math.hypot(p[0] - pts[i - 1][0], p[2] - pts[i - 1][2]);
      c.pos.push(p[0] + nx * width / 2, p[1], p[2] + nz * width / 2, p[0] - nx * width / 2, p[1], p[2] - nz * width / 2);
      c.col.push(C.r, C.g, C.b, C.r, C.g, C.b); c.uv.push(0, acc, 1, acc); c.dir.push(d[0], d[1], d[0], d[1]);
      if (i) {
        const q = base + i * 2; // (q-2, q-1) the previous pair: left, right
        const ax = c.pos[(q - 2) * 3], az = c.pos[(q - 2) * 3 + 2], up = ((c.pos[(q - 1) * 3 + 2] - az) * (c.pos[q * 3] - ax) - (c.pos[(q - 1) * 3] - ax) * (c.pos[q * 3 + 2] - az)) > 0;
        if (up) c.idx.push(q - 2, q - 1, q, q - 1, q + 1, q); else c.idx.push(q - 2, q, q - 1, q - 1, q, q + 1);
      }
    });
  }
  return paintMeshes(scene, cells);
}

function paintMeshes(scene, cells) {
  const out = [];
  for (const c of cells.values()) {
    if (!c.idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c.col, 3));
    g.setAttribute('aPaint', new THREE.Float32BufferAttribute(c.uv, 2)); g.setAttribute('aDir', new THREE.Float32BufferAttribute(c.dir, 2));
    g.setIndex(c.idx); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, paintMaterial()); m.receiveShadow = true; m.castShadow = false; m.name = 'paint'; m.matrixAutoUpdate = false;
    scene.add(m); out.push(m);
  }
  return out;
}

// ---------------------------------------------------------------- highways
/**
 * A highway ribbon over the land: `pts` the centre line, `yAt(x, z)` the surface height, `hw` half width, `k(i)` the lane wear weight at
 * point i (0 where it runs into a town or across another road). Returns the BufferGeometry (with the road attribute).
 */
export function highwayGeometry(pts, hw, yAt, k = () => 1) {
  const b = new Builder();
  let prev = null;
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
    const lx = p[0] + nx * hw, lz = p[1] + nz * hw, rx = p[0] - nx * hw, rz = p[1] - nz * hw, kk = k(i), d = dir2(dx, dz);
    const L = b.vert(lx, yAt(lx, lz), lz, hw, hw, kk, d), R = b.vert(rx, yAt(rx, rz), rz, -hw, hw, kk, d);
    if (prev) { b.tri(prev[0], prev[1], R); b.tri(prev[0], R, L); }
    prev = [L, R];
  });
  return b.geometry();
}
