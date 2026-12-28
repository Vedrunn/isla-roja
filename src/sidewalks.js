// Sidewalks: the pavement of every block, laid in the scanned setts of Poly Haven's CC0 "cobblestone_embedded_asphalt" (granite setts set
// in tar: colour, a normal map made from its 16-bit height scan, and a packed R cavity / G roughness / B height map, baked from the 4K
// originals into assets/sidewalk/), edged by granite kerbs whose corners curve round onto the next street.
// - Each block is a slab: a kerb ring following a rounded rectangle (its corners rounded where they meet two streets, the radius different
//   from block to block), a bevelled top edge down to the road, a small step down to the paving inside, and the paving itself. The
//   asphalt fills the corners the curves leave free (roads.js).
// - The setts are laid along the block's own streets (or at 90 or 45 degrees to them) and hex-tiled like the asphalt, each cell turned
//   a quarter turn its own way and blended through the stones, so the scan's repeat never shows.
// - No two blocks are alike: the stone (the scan's own brown, grey granite, red, sandy limestone, dark basalt), how dark the tar between
//   them is, how much the stones differ one from the next, the size of the setts, the laying angle, and the wear (moss and grime in the
//   joints, dust) are picked per block, deterministically from where it stands, with each district's own leanings.
import * as THREE from 'three';
import { wettable } from './atmosphere.js';
import { wearTexture, surfaceMaps } from './surfaces.js';
import { HEX_CUT } from './roads.js';

export const WALK_Y = 0.15;   // the paving's top
export const KERB_Y = 0.18;   // the kerb's top
export const KERB_W = 0.35;   // the kerb's width
const TILE = 1.5;             // metres of pavement one repeat of the scan covers (setts about 13 cm across)
const KERB_STONE = 0.9;       // length of one kerb stone

// ---------------------------------------------------------------- textures and materials
const U = {
  uSDiff: { value: null }, uSNor: { value: null }, uSArm: { value: null }, uWearMap: { value: null },
  uHexCut: HEX_CUT,
  uSHex: { value: new THREE.Vector4(0.7, 10, 1.0, 0) }, // x hex cells per repeat, y blend sharpness, z normal strength
  // the stones: 0 the scan's own (kept), then grey granite, red, sandy limestone, dark basalt (linear colours of an average stone)
  uPal: { value: ['#7a6450', '#7d7c78', '#8c5a48', '#a89878', '#4a4846'].map((c) => new THREE.Color(c)) },
};

/** Loads the sett maps (once). Await before building any block. */
export function loadSidewalkTextures() {
  if (loadSidewalkTextures.p) return loadSidewalkTextures.p;
  const L = new THREE.TextureLoader();
  const load = (name, srgb) => L.loadAsync(`assets/sidewalk/${name}`).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 16;
    return t;
  });
  return (loadSidewalkTextures.p = Promise.all([load('cobble_diff.jpg', true), load('cobble_nor.jpg', false), load('cobble_arm.jpg', false)])
    .then(([d, n, a]) => { U.uSDiff.value = d; U.uSNor.value = n; U.uSArm.value = a; U.uWearMap.value = wearTexture(); return U; }));
}

const PARS = /* glsl */ `
uniform sampler2D uSDiff, uSNor, uSArm, uWearMap;
uniform vec4 uSHex;
uniform float uHexCut;
uniform vec3 uPal[ 5 ];
varying vec4 vPaveA, vPaveB;

vec4 sHash( ivec2 p ) {
  uvec2 q = uvec2( p + ivec2( 1048576 ) );
  uint n = ( q.x * 1597334673u ) ^ ( q.y * 3812015801u );
  n = ( n ^ ( n >> 16u ) ) * 2246822519u; n ^= n >> 13u;
  uint m = n * 1664525u + 1013904223u, k = m * 1664525u + 1013904223u, j = k * 1664525u + 1013904223u;
  return vec4( uvec4( n, m, k, j ) >> 8u ) / 16777216.0;
}

// The setts at a point (uv in repeats; salt: the block's own shuffle). Each corner of the hex triangle round the point takes the scan
// shifted and turned by a whole quarter turn (the rows of setts stay square to the kerb), blended through the brighter stones.
void settsAt( vec2 uv, ivec2 salt, out vec3 col, out vec3 nrm, out vec3 arm ) {
  vec2 st = uv * uSHex.x;
  vec2 sk = vec2( st.x - 0.57735027 * st.y, 1.15470054 * st.y );
  ivec2 b = ivec2( floor( sk ) ); vec2 f = fract( sk );
  ivec2 v[3]; vec3 w;
  if ( f.x + f.y < 1.0 ) { v[0] = b; v[1] = b + ivec2( 1, 0 ); v[2] = b + ivec2( 0, 1 ); w = vec3( 1.0 - f.x - f.y, f.x, f.y ); }
  else { v[0] = b + ivec2( 1, 1 ); v[1] = b + ivec2( 1, 0 ); v[2] = b + ivec2( 0, 1 ); w = vec3( f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x ); }
  vec2 dx = dFdx( uv ), dy = dFdy( uv );
  vec3 c[3], n[3], a[3]; vec3 lw = vec3( 0.0 ), share = pow( max( w, vec3( 0.0 ) ), vec3( uSHex.y ) );
  float least = max( share.x, max( share.y, share.z ) ) * uHexCut;
  for ( int i = 0; i < 3; i++ ) {
    if ( share[i] < least ) { share[i] = 0.0; c[i] = n[i] = a[i] = vec3( 0.0 ); continue; }   // (a corner that would not show is not read: roads.js)
    vec4 h = sHash( v[i] + salt );
    vec2 cen = vec2( float( v[i].x ) + 0.5 * float( v[i].y ), 0.8660254 * float( v[i].y ) ) / uSHex.x;
    float q = floor( h.x * 4.0 );
    mat2 R = q < 1.0 ? mat2( 1.0, 0.0, 0.0, 1.0 ) : q < 2.0 ? mat2( 0.0, 1.0, -1.0, 0.0 ) : q < 3.0 ? mat2( -1.0, 0.0, 0.0, -1.0 ) : mat2( 0.0, -1.0, 1.0, 0.0 );
    vec2 p = R * ( uv - cen ) + h.zw, gx = R * dx, gy = R * dy;
    c[i] = textureGrad( uSDiff, p, gx, gy ).rgb;
    n[i] = textureGrad( uSNor, p, gx, gy ).xyz * 2.0 - 1.0; n[i].xy = n[i].xy * R;
    a[i] = textureGrad( uSArm, p, gx, gy ).rgb;
    lw[i] = dot( c[i], vec3( 0.2126, 0.7152, 0.0722 ) ) + a[i].b * 0.15;
  }
  vec3 W = mix( vec3( 1.0 ), lw * 3.0, 0.7 ) * share;
  W /= W.x + W.y + W.z;
  col = c[0] * W.x + c[1] * W.y + c[2] * W.z;
  nrm = normalize( n[0] * W.x + n[1] * W.y + n[2] * W.z );
  arm = a[0] * W.x + a[1] * W.y + a[2] * W.z;
}
`;

function paveMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  wettable(m, 0.35);
  const wet = m.onBeforeCompile, wetKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) {
    wet.call(this, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec4 aPaveA, aPaveB;\nvarying vec4 vPaveA, vPaveB;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaveA = aPaveA; vPaveB = aPaveB;');
    sh.fragmentShader = PARS + sh.fragmentShader
      .replace('#include <map_fragment>', /* glsl */ `
        // the block's own frame: its centre, the laying angle, the size of the setts (aPaveA), and its looks (aPaveB: seed, stone, contrast, wear)
        float pA = vPaveA.z, pc = cos( pA ), ps = sin( pA );
        vec2 pd = vWetW.xz - vPaveA.xy;
        vec2 puv = vec2( pd.x * pc - pd.y * ps, pd.x * ps + pd.y * pc ) / ( ${TILE.toFixed(3)} * vPaveA.w ) + vPaveB.x * 17.0;
        ivec2 salt = ivec2( vPaveB.x * 4093.0, vPaveB.x * 7919.0 );
        vec3 aCol, aNrm, aArm;
        settsAt( puv, salt, aCol, aNrm, aArm );
        float pStone = smoothstep( 0.2, 0.32, aArm.b );                 // 1 on a sett, 0 in the tar between
        float pLum = dot( aCol, vec3( 0.2126, 0.7152, 0.0722 ) ), pK = vPaveB.z;
        int pi = int( vPaveB.y + 0.5 );
        vec3 stone = pi == 0 ? aCol : mix( aCol, uPal[ pi ] * ( pLum / 0.125 ), 0.85 );
        float pVar = texture2D( uWearMap, puv * 0.55 + vPaveB.x * 7.0 ).r - 0.5;   // one sett lighter, the next darker
        stone *= 1.0 + pVar * 0.4 * pK;
        vec3 tar = aCol * mix( 1.25, 0.62, clamp( ( pK - 0.6 ) / 0.8, 0.0, 1.0 ) ); // contrast: how dark the joints run
        // wear: moss and grime in the joints, dust over the stones
        float pGrime = vPaveB.w * smoothstep( 0.35, 0.75, texture2D( uWearMap, vWetW.xz * 0.11 + vPaveB.x ).b );
        tar = mix( tar, tar * vec3( 0.8, 0.77, 0.74 ), pGrime );   // (grime in the joints, no moss: nothing green grows on the setts)
        vec3 pCol = mix( tar, stone, pStone );
        pCol = mix( pCol, vec3( dot( pCol, vec3( 0.3333 ) ) ) * vec3( 1.08, 1.03, 0.94 ) * 1.1, vPaveB.w * 0.22 * pStone );
        diffuseColor.rgb = pCol;
        float aRough = clamp( aArm.g + 0.06 * pGrime, 0.05, 1.0 );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = aRough;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        { // the scan's frame in the world: u runs along the laying angle, v across it
          vec3 T = ( viewMatrix * vec4( pc, 0.0, - ps, 0.0 ) ).xyz, B = ( viewMatrix * vec4( ps, 0.0, pc, 0.0 ) ).xyz;
          T = normalize( T - normal * dot( normal, T ) ); B = normalize( B - normal * dot( normal, B ) );
          vec3 mapN = aNrm; mapN.xy *= uSHex.z; normal = normalize( mat3( T, B, normal ) * mapN );
        }`)
      .replace('#include <aomap_fragment>', '{ float ao = mix( 1.0, aArm.r, 0.9 ); reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= mix( 1.0, ao, 0.6 ); }');
  };
  m.customProgramCacheKey = function () { return `setts-v2|${wetKey.call(this)}`; };
  return m;
}

/** A dressed granite kerb stone, one per repeat along u (joints at the ends), speckled; tinted per block by vertex colour. */
function kerbTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#b4ada3'; g.fillRect(0, 0, 512, 128);
  let s = 77; const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9000; i++) { const v = rand(); g.fillStyle = v < 0.45 ? `rgba(60,55,52,${0.25 + rand() * 0.35})` : v < 0.8 ? `rgba(235,230,222,${0.3 + rand() * 0.3})` : `rgba(140,110,95,${0.3 + rand() * 0.3})`; g.fillRect(rand() * 512, rand() * 128, 1 + rand() * 2.5, 1 + rand() * 2.5); }
  for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(70,62,55,${0.05 + rand() * 0.08})`; g.beginPath(); g.ellipse(rand() * 512, rand() * 128, 20 + rand() * 60, 8 + rand() * 20, 0, 0, 7); g.fill(); } // weathering
  // road grime at the foot (v = 0 is the canvas's bottom row: the texture is flipped on upload)
  const grd = g.createLinearGradient(0, 128, 0, 0); grd.addColorStop(0, 'rgba(40,36,30,0.4)'); grd.addColorStop(0.3, 'rgba(40,36,30,0.12)'); grd.addColorStop(0.45, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 128);
  g.fillStyle = 'rgba(30,28,25,0.85)'; g.fillRect(0, 0, 3, 128); g.fillRect(509, 0, 3, 128); // the joint between two stones
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const mats = {};
/** The sett paving (shared by every block). */
export const sidewalkMaterial = () => (mats.pave ||= paveMaterial());
/** The granite kerbs. */
export function kerbMaterial() {
  if (mats.kerb) return mats.kerb;
  const map = kerbTexture(), { normalMap } = surfaceMaps(map, { normal: 3, soften: 1 });
  return (mats.kerb = wettable(new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: 0.72 }), 0));
}

// ---------------------------------------------------------------- what each block looks like
/** Deterministic random numbers from a block's position. */
function rng(x, z) {
  let s = (Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(z * 10) | 0, 19349663) ^ 0x2545f491) | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// each district's leanings for the stone: [scan's own, grey granite, red, sandy limestone, dark basalt]
const STONES = { vieja: [4, 1.5, 2, 2.5, 0.5], habana: [3, 3, 2, 1, 1.5], centro: [3, 2.5, 2, 1, 2], vedado: [2.5, 4.5, 0.5, 2, 1], puerto: [1, 3, 0, 0, 4], plaza: [4, 1, 1, 4, 0] };
const KERBS = ['#d8d4cc', '#cfc7bb', '#bdb7ae', '#e0d6c4', '#a9a49c'];

/**
 * The looks of a block's pavement: { a: laying angle (world), tile: sett size factor, seed, stone, contrast, wear, kerb: colour, radius }.
 * `style` is the district style (or 'plaza'); (cx, cz, angle) the block's centre and turn.
 */
export function paveLook(cx, cz, angle, style) {
  const r = rng(cx, cz), w = STONES[style] || STONES.centro;
  let pick = r() * w.reduce((s, v) => s + v, 0), stone = 0;
  for (let i = 0; i < w.length; i++) { pick -= w[i]; if (pick <= 0) { stone = i; break; } }
  const lay = r(), turn = lay < 0.55 ? 0 : lay < 0.85 ? Math.PI / 2 : Math.PI / 4; // square to the kerb, across it, or on the diagonal
  return {
    a: angle + turn, tile: 0.8 + r() * 0.45, seed: r(), stone, contrast: 0.6 + r() * 0.8, wear: Math.pow(r(), 1.5),
    kerb: KERBS[(r() * KERBS.length) | 0], radius: 1.5 + r() * 0.95,
  };
}

// ---------------------------------------------------------------- geometry (in a block's own frame)
/**
 * The outline of a rounded rectangle, counter-clockwise seen from above (x right, z down the page): points with outward normals and the
 * distance along the outline. `radii`: the corners (x0,z0), (x1,z0), (x1,z1), (x0,z1); each at least the kerb's width.
 */
function outline(x0, z0, x1, z1, radii, seg = 10) {
  const pts = [], C = [[x0, z0, Math.PI], [x1, z0, 1.5 * Math.PI], [x1, z1, 0], [x0, z1, 0.5 * Math.PI]];
  C.forEach(([x, z, a0], i) => {
    const r = radii[i], cx = x + (i === 0 || i === 3 ? r : -r), cz = z + (i < 2 ? r : -r);
    for (let k = 0; k <= seg; k++) { const t = a0 + (k / seg) * (Math.PI / 2), nx = Math.cos(t), nz = Math.sin(t); pts.push({ x: cx + nx * r, z: cz + nz * r, nx, nz }); }
  });
  let s = 0; pts.forEach((p, i) => { if (i) s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); p.s = s; });
  pts.total = s + Math.hypot(pts[0].x - pts.at(-1).x, pts[0].z - pts.at(-1).z);
  return pts;
}

// the kerb's cross-section, from the road side in: [inward distance, height, normal across (+ out), normal up]; null splits a hard edge
const PROFILE = [[0, -0.03, 1, 0], [0, 0.135, 1, 0], null, [0, 0.135, 1, 0.15], [0.012, 0.166, 0.75, 0.66], [0.035, 0.178, 0.3, 0.95], [0.07, KERB_Y, 0, 1],
  null, [0.07, KERB_Y, 0, 1], [KERB_W, KERB_Y, 0, 1], null, [KERB_W, KERB_Y, -1, 0], [KERB_W, WALK_Y - 0.005, -1, 0]];

class Buf {
  constructor() { this.P = []; this.N = []; this.U = []; this.C = []; this.A = []; this.B = []; this.I = []; }
  get n() { return this.P.length / 3; }
}

// v across the kerb: 0 at its foot on the road, 1 where it meets the paving (one pass of the texture, grime at the foot)
const PROFILE_V = (() => {
  const pts = PROFILE.filter(Boolean), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return new Map(pts.map((p, i) => [p, cum[i] / cum.at(-1)]));
})();

/** Kerb along outline points (closed loop or open run), into buffer `k` with the kerb's colour. */
function kerbAlong(k, pts, closed, color) {
  const strips = []; let cur = [];
  for (const p of PROFILE) { if (p) cur.push(p); else { strips.push(cur); cur = []; } }
  strips.push(cur);
  const count = closed ? pts.length + 1 : pts.length;
  for (const strip of strips) {
    const base = k.n;
    for (let i = 0; i < count; i++) {
      const p = pts[i % pts.length], s = i === pts.length ? pts.total : p.s;
      strip.forEach((q) => {
        const [d, y, nOut, nUp] = q;
        k.P.push(p.x - p.nx * d, y, p.z - p.nz * d);
        const l = Math.hypot(nOut, nUp) || 1; k.N.push((p.nx * nOut) / l, nUp / l, (p.nz * nOut) / l);
        k.U.push(s / KERB_STONE, PROFILE_V.get(q)); k.C.push(color.r, color.g, color.b);
      });
    }
    const m = strip.length;
    for (let i = 0; i < count - 1; i++) for (let j = 0; j < m - 1; j++) {
      const a = base + i * m + j, b = a + m;
      // wound to face out of the kerb: checked against the vertex normal
      const ax = k.P[a * 3], ay = k.P[a * 3 + 1], az = k.P[a * 3 + 2];
      const e1 = [k.P[b * 3] - ax, k.P[b * 3 + 1] - ay, k.P[b * 3 + 2] - az], e2 = [k.P[(a + 1) * 3] - ax, k.P[(a + 1) * 3 + 1] - ay, k.P[(a + 1) * 3 + 2] - az];
      const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
      const nx = k.N[a * 3] + k.N[(a + 1) * 3], ny = k.N[a * 3 + 1] + k.N[(a + 1) * 3 + 1], nz = k.N[a * 3 + 2] + k.N[(a + 1) * 3 + 2];
      if (cx * nx + cy * ny + cz * nz >= 0) k.I.push(a, b, a + 1, a + 1, b, b + 1); else k.I.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
}

/** Paving: a flat polygon (convex, counter-clockwise or not) at height y, into buffer `w` with the block's looks. */
function paveFlat(w, poly, y, A, B) {
  const base = w.n; let cx = 0, cz = 0;
  for (const [x, z] of poly) { cx += x; cz += z; }
  cx /= poly.length; cz /= poly.length;
  const put = (x, z) => { w.P.push(x, y, z); w.N.push(0, 1, 0); w.A.push(...A); w.B.push(...B); };
  put(cx, cz); for (const [x, z] of poly) put(x, z);
  for (let i = 0; i < poly.length; i++) {
    const a = base + 1 + i, b = base + 1 + ((i + 1) % poly.length);
    const up = (w.P[b * 3 + 2] - w.P[base * 3 + 2]) * (w.P[a * 3] - w.P[base * 3]) - (w.P[b * 3] - w.P[base * 3]) * (w.P[a * 3 + 2] - w.P[base * 3 + 2]);
    if (up > 0) w.I.push(base, b, a); else w.I.push(base, a, b);
  }
}

function toGeometry(b, walk) {
  if (!b.I.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.N, 3));
  if (walk) { g.setAttribute('aPaveA', new THREE.Float32BufferAttribute(b.A, 4)); g.setAttribute('aPaveB', new THREE.Float32BufferAttribute(b.B, 4)); }
  else { g.setAttribute('uv', new THREE.Float32BufferAttribute(b.U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.C, 3)); }
  g.setIndex(b.I);
  return g;
}
const attrsOf = (look, cx, cz) => [[cx, cz, look.a, look.tile], [look.seed, look.stone, look.contrast, look.wear]];

/**
 * A block's sidewalk in its own frame (x0..x1, z0..z1 the block's edge at the road): a kerb ring round a rounded rectangle and the sett
 * paving inside it. `radii`: the four corners (x0,z0), (x1,z0), (x1,z1), (x0,z1). `look` from paveLook(), (cx, cz) the block's centre in
 * the world. Returns { walk, kerb } geometries (walk in sidewalkMaterial, kerb in kerbMaterial) and the corner outlines (for the asphalt).
 */
export function sidewalkSlab(x0, z0, x1, z1, radii, look, cx, cz) {
  const k = new Buf(), w = new Buf(), color = new THREE.Color(look.kerb);
  const out = outline(x0, z0, x1, z1, radii);
  kerbAlong(k, out, true, color);
  const [A, B] = attrsOf(look, cx, cz);
  paveFlat(w, out.map((p) => [p.x - p.nx * KERB_W, p.z - p.nz * KERB_W]), WALK_Y, A, B);
  // the corners the curves leave free, for the asphalt: the corner point and the arc round it
  const seg = 10, corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((c, i) => [c, ...out.slice(i * (seg + 1), (i + 1) * (seg + 1)).map((p) => [p.x, p.z])]);
  return { walk: toGeometry(w, true), kerb: toGeometry(k, false), corners: corners.filter((_, i) => radii[i] > 0.6) };
}

/** A straight kerb along the edge z = zEdge (x0..x1) facing +z (the promenade along the Malecón), and the paving behind it. */
export function promenadeSlab(x0, z0, x1, zEdge, look, cx, cz) {
  const k = new Buf(), w = new Buf(), color = new THREE.Color(look.kerb);
  const pts = [{ x: x1, z: zEdge, nx: 0, nz: 1, s: 0 }, { x: x0, z: zEdge, nx: 0, nz: 1, s: x1 - x0 }];
  kerbAlong(k, pts, false, color);
  const [A, B] = attrsOf(look, cx, cz);
  paveFlat(w, [[x0, z0], [x1, z0], [x1, zEdge - KERB_W], [x0, zEdge - KERB_W]], WALK_Y, A, B);
  return { walk: toGeometry(w, true), kerb: toGeometry(k, false) };
}

/** Paving laid over uneven ground (the parks' walks): `quads` of four points [x, y, z], one normal up for all. */
export function paveCloth(quads, look, cx, cz) {
  const w = new Buf(), [A, B] = attrsOf(look, cx, cz);
  for (const q of quads) {
    const base = w.n;
    for (const p of q) { w.P.push(...p); w.N.push(0, 1, 0); w.A.push(...A); w.B.push(...B); }
    const up = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]);
    if (up > 0) w.I.push(base, base + 1, base + 2, base, base + 2, base + 3); else w.I.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  return toGeometry(w, true);
}

/** A raised strip of paving (a park path): a box whose faces all take the setts. */
export function paveBox(x0, z0, x1, z1, y0, y1, look, cx, cz) {
  const w = new Buf(), [A, B] = attrsOf(look, cx, cz);
  paveFlat(w, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y1, A, B);
  for (const [ax, az, bx, bz, nx, nz] of [[x0, z0, x1, z0, 0, -1], [x1, z0, x1, z1, 1, 0], [x1, z1, x0, z1, 0, 1], [x0, z1, x0, z0, -1, 0]]) {
    const base = w.n;
    for (const [x, y, z] of [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]]) { w.P.push(x, y, z); w.N.push(nx, 0, nz); w.A.push(...A); w.B.push(...B); }
    // the triangle (a0, b0, b1) faces along (-dz, 0, dx): keep it if that is outwards, else turn both round
    if (-(bz - az) * nx + (bx - ax) * nz > 0) w.I.push(base, base + 1, base + 2, base, base + 2, base + 3); else w.I.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  return toGeometry(w, true);
}
