// Foliage: palm crowns made of real fronds and broadleaf canopies made of leaf cards, both alpha-tested (cut out by the texture, no
// sorting), lit as one rounded crown, and moved by the wind in the vertex shader. Textures are painted on canvases at start-up.
// - crown(): fronds arching out of the top of a palm trunk and drooping, each a strip folded into a shallow V along its rib.
// - canopy(): leaf cards round an ellipsoid (trees, the flamboyán's wide flat crown).
// - foliageMaterial(): the shared material; WIND is its uniform (strength, time, direction): atmosphere.js turns it up in a storm.
// Everything is placed in local space round the trunk's axis (x = z = 0), for InstancedMesh: one draw per kind for the whole city.
import * as THREE from 'three';

const DEG = Math.PI / 180;
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Wind for every foliage material: x strength (0.35 a breeze, 1 a squall), y time in seconds, zw the direction it blows towards. */
export const WIND = { value: new THREE.Vector4(0.35, 0, 0.8, -0.6) };
/** Advance the wind's clock (called once a frame). */
export function tickWind(dt) { WIND.value.y += dt; }

// ---------------------------------------------------------------- textures
const textures = new Map();
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const GREENS = ['#3c6a2a', '#4a7a2e', '#577f33', '#3f7030', '#62883a'];
const FROND_GREENS = ['#2c5222', '#355e25', '#3f6828', '#315a24', '#4a7230']; // palm fronds: deeper, waxier greens than the broadleaf trees

/** A palm frond seen flat: the rib along the middle (u = 0 at the trunk, 1 at the tip), leaflets slanting out to both sides. */
function frondTexture(tired) {
  const rand = seeded(tired ? 21 : 11);
  return canvasTexture(512, 128, (g, W, H) => {
    g.lineCap = 'round';
    for (let x = 14; x < W - 8; x += 5.5) {
      const s = x / W, L = 8 + 54 * Math.pow(Math.sin(Math.PI * Math.min(1, s * 1.05 + 0.04)), 0.7);
      for (const side of [-1, 1]) {
        const col = tired && rand() < 0.35 ? '#8a8640' : FROND_GREENS[(rand() * FROND_GREENS.length) | 0];
        const ex = x + L * (0.55 + rand() * 0.15), ey = H / 2 + side * L * (0.9 + rand() * 0.1), droop = side * L * 0.15;
        g.strokeStyle = col; g.lineWidth = 3.2 - s * 1.4;
        g.beginPath(); g.moveTo(x, H / 2); g.quadraticCurveTo(x + L * 0.2, H / 2 + side * L * 0.6, ex, ey - droop); g.stroke();
      }
    }
    g.strokeStyle = '#7d7a3e'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W - 6, H / 2); g.stroke(); // the rib
  });
}

/** A cluster of leaves on a transparent card: lighter on top, darker underneath (the crown's own shade), optional flowers. */
function clusterTexture(flowers) {
  const rand = seeded(flowers ? 41 : 31);
  return canvasTexture(256, 256, (g, W) => {
    const R = W * 0.44;
    for (let i = 0; i < 170; i++) {
      const a = rand() * Math.PI * 2, r = R * Math.sqrt(rand()), x = W / 2 + Math.cos(a) * r, y = W / 2 + Math.sin(a) * r;
      const light = 1 - (y / W) * 0.55; // the top of the card catches the sky
      const base = new THREE.Color(GREENS[(rand() * GREENS.length) | 0]).multiplyScalar(0.75 + 0.45 * light);
      g.fillStyle = '#' + base.getHexString(); g.save(); g.translate(x, y); g.rotate(rand() * Math.PI);
      g.beginPath(); g.ellipse(0, 0, 9 + rand() * 6, 4 + rand() * 2.5, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
    if (flowers) for (let i = 0; i < 120; i++) {
      const a = rand() * Math.PI * 2, r = R * Math.sqrt(rand()), x = W / 2 + Math.cos(a) * r, y = W / 2 + Math.sin(a) * r * 0.9;
      g.fillStyle = ['#d2361f', '#e5562a', '#f07a2c', '#c22a1c'][(rand() * 4) | 0];
      g.beginPath(); g.arc(x, y, 3 + rand() * 4, 0, Math.PI * 2); g.fill();
    }
  });
}

/** 'frond', 'tired' (older, yellowing fronds), 'leaves' or 'flame' (the flamboyán: leaves and red flowers). Made once each. */
export function foliageTexture(kind) {
  if (!textures.has(kind)) textures.set(kind, kind === 'frond' || kind === 'tired' ? frondTexture(kind === 'tired') : clusterTexture(kind === 'flame'));
  return textures.get(kind);
}

// ---------------------------------------------------------------- geometry
function geometry(P, N, U, I) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeBoundingSphere();
  return g;
}

/**
 * A palm crown at height `y`: `fronds` fronds round the top at golden-angle steps, each rising at `rise` degrees and bending down by `droop`
 * along its length, plus a few young ones standing up in the middle. Normals point out of the crown, so it shades as one round head.
 */
export function crown({ y = 8, fronds = 12, young = 3, length = [3, 3.8], width = 1.5, rise = [12, 50], droop = [75, 115], seed = 3 } = {}) {
  const rand = seeded(seed), P = [], N = [], U = [], I = [], S = 8;
  const frond = (az, el0, bend, L, W) => {
    const dx = Math.cos(az), dz = Math.sin(az), sx = -dz, sz = dx, base = P.length / 3;
    let x = dx * 0.12, h = y, z = dz * 0.12;
    for (let i = 0; i <= S; i++) {
      const s = i / S, th = (el0 - bend * Math.pow(s, 1.4)) * DEG;
      if (i) { const ds = L / S; x += Math.cos(th) * dx * ds; z += Math.cos(th) * dz * ds; h += Math.sin(th) * ds; }
      const w = (W / 2) * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, 0.12 + s * 0.88)));
      for (const k of [-1, 0, 1]) { // left edge, rib, right edge: the leaflets slant up from the rib
        const px = x + sx * w * k, pz = z + sz * w * k, py = h + (k ? w * 0.4 : 0);
        const nl = Math.hypot(px, 1.1, pz);
        P.push(px, py, pz); N.push(px / nl, 1.1 / nl, pz / nl); U.push(s, (k + 1) / 2);
      }
      if (i) { const a = base + (i - 1) * 3, b = base + i * 3; I.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); }
    }
  };
  const r = (a) => a[0] + rand() * (a[1] - a[0]);
  for (let i = 0; i < fronds; i++) frond(i * 2.39996 + rand() * 0.3, r(rise), r(droop), r(length), width * (0.85 + rand() * 0.3));
  for (let i = 0; i < young; i++) frond(rand() * Math.PI * 2, 62 + rand() * 18, 25 + rand() * 20, length[0] * 0.65, width * 0.6);
  return geometry(P, N, U, I);
}

/**
 * Leaf cards round an ellipsoid at `center` (rx across, ry high): each card faces out from the middle at a random twist.
 * `lift` biases the cards upwards (a flat umbrella crown). Normals follow the ellipsoid, so the canopy shades as one volume.
 */
export function canopy({ center = [0, 4.5, 0], rx = 2.2, ry = 1.6, cards = 16, size = 2.4, lift = 0.25, seed = 5 } = {}) {
  const rand = seeded(seed), P = [], N = [], U = [], I = [], [cx, cy, cz] = center;
  const n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3();
  for (let c = 0; c < cards; c++) {
    n.set(rand() * 2 - 1, rand() * 2 - 1 + lift, rand() * 2 - 1).normalize();
    const px = cx + n.x * rx * 0.55, py = cy + n.y * ry * 0.55, pz = cz + n.z * rx * 0.55;
    t.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(n).normalize(); b.crossVectors(n, t);
    const base = P.length / 3, h = size / 2;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      q.set(px, py, pz).addScaledVector(t, (u - 0.5) * 2 * h).addScaledVector(b, (v - 0.5) * 2 * h);
      const ex = (q.x - cx) / rx, ey = (q.y - cy) / ry, ez = (q.z - cz) / rx, l = Math.hypot(ex, ey, ez) || 1;
      P.push(q.x, q.y, q.z); N.push(ex / l, ey / l, ez / l); U.push(u, v);
    }
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return geometry(P, N, U, I);
}

// ---------------------------------------------------------------- material
/** Alpha-tested, two-sided, wind-moved foliage. The back faces keep the crown's normals (no flip), so a crown is lit as one volume. */
export function foliageMaterial(map, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.8, ...o });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    sh.vertexShader = 'uniform vec4 uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      // the further from the trunk's axis (frond tips, a crown's rim), the more it moves; each tree has its own phase and gusts
      #ifdef USE_INSTANCING
        vec2 wP = instanceMatrix[ 3 ].xz;
      #else
        vec2 wP = vec2( 0.0 );
      #endif
      float wReach = length( position.xz );
      float wT = uWind.y + dot( wP, vec2( 0.13, 0.11 ) );
      float wK = uWind.x * ( 0.65 + 0.35 * sin( wT * 0.37 + wP.x * 0.02 ) ) * wReach * wReach * 0.02;
      transformed.y += sin( wT * 2.1 + position.x * 0.9 + position.z * 0.7 ) * wK * 0.6;
      transformed.xz += uWind.zw * wK * ( 0.6 + 0.4 * sin( wT * 1.3 + position.y ) );`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '// (no flip: both sides of a leaf take the crown\'s normal)'));
  };
  return m;
}
