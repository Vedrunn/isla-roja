// City meshes. Facades use tile textures whose alpha marks "wall" (tinted per building) vs "detail"
// (shutters, glass, iron, stone — keeps its own colour), so one texture serves every pastel building.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DISTRICTS, SIDEWALK, SEAWALL_Z, computeBlocks, Grid } from './world.js';
import { rng, pick } from './util.js';

const PAL = {
  vieja: ['#e8a598', '#f2c46d', '#7fc8c0', '#e9d8a6', '#c97b63', '#9fc5a8', '#f0e2c8', '#d98c8c', '#86b3c9', '#e3b16f', '#b5d1a0', '#f4b183', '#d7c3e0'],
  habana: ['#d9b89a', '#c9a27e', '#a9c4b8', '#e2c9a0', '#c48f74', '#b7b39b', '#d6a3a0', '#9fb7c9', '#e8d2b0', '#c2cfa4'],
  vedado: ['#efe8d8', '#e6dcc3', '#d9d4c8', '#c9d6d3', '#f1e4cc', '#b8c4bb', '#e8d7c1', '#f3ead9'],
  centro: ['#c9a27e', '#b9b29d', '#d8c3a5', '#a7a492', '#c48f74', '#d4b483', '#9fb2a5'],
  puerto: ['#8a8d88', '#7a6a5a', '#9c8f7a', '#6f7a7d', '#8f7d66'],
};
export const MAP_TINT = { vieja: '#dfa48c', habana: '#d9b48c', vedado: '#c3c9a0', centro: '#cdb08f', puerto: '#aaa397' };
const PAVING = { vieja: '#d9c6a3', habana: '#d2c2a2', vedado: '#cfc9b8', centro: '#c9b99a', puerto: '#9d978c', plaza: '#e0d3b2', promenade: '#ddd2b6' };
const FLOOR_H = { vieja: 4.3, habana: 3.9, centro: 3.7, vedado: 3.3, puerto: 5 };
const UPPER = { vieja: ['green', 'blue', 'wood', 'green'], habana: ['green', 'blue', 'wood', 'deco'], centro: ['deco', 'wood', 'blue'], vedado: ['deco', 'modern', 'modern'], puerto: ['warehouse'] };
const GROUND = { vieja: ['shopArch', 'shopArch', 'shopAwning'], habana: ['shopArch', 'shopAwning'], centro: ['shopAwning', 'shopArch'], vedado: ['lobby'], puerto: ['warehouse'] };
const BAY = 4;
const V3 = THREE.Vector3;

// ---------------------------------------------------------------- facade tiles (1 bay × 1 floor)
function facade(draw) {
  const S = 128, c = document.createElement('canvas'), m = document.createElement('canvas');
  c.width = c.height = m.width = m.height = S;
  const C = c.getContext('2d'), K = m.getContext('2d');
  K.fillStyle = '#000'; K.fillRect(0, 0, S, S);
  const det = (color, f) => { C.fillStyle = color; f(C); K.fillStyle = '#fff'; f(K); };
  // weathered plaster (tinted)
  C.fillStyle = '#f3efe6'; C.fillRect(0, 0, S, S);
  for (let i = 0; i < 1400; i++) { const v = (185 + Math.random() * 70) | 0; C.fillStyle = `rgba(${v},${v - 4},${v - 10},.28)`; C.fillRect(Math.random() * S, Math.random() * S, 2, 2); }
  for (let i = 0; i < 5; i++) { C.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '120,105,90'},.12)`; C.beginPath(); C.ellipse(Math.random() * S, Math.random() * S, 6 + Math.random() * 14, 4 + Math.random() * 10, 0, 0, 7); C.fill(); }
  const grime = C.createLinearGradient(0, 96, 0, 128); grime.addColorStop(0, 'rgba(90,75,60,0)'); grime.addColorStop(1, 'rgba(90,75,60,.22)');
  C.fillStyle = grime; C.fillRect(0, 96, S, 32);
  C.fillStyle = '#ddd7ca'; C.fillRect(0, 0, S, 4);
  draw(C, det, S);
  // streaks under sills
  for (let i = 0; i < 4; i++) { const x = 30 + Math.random() * 68, g = C.createLinearGradient(0, 112, 0, 128); g.addColorStop(0, 'rgba(70,60,50,.18)'); g.addColorStop(1, 'rgba(70,60,50,0)'); C.fillStyle = g; C.fillRect(x, 112, 3 + Math.random() * 4, 16); }
  const a = C.getImageData(0, 0, S, S).data, b = K.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const si = (y * S + x) * 4, di = ((S - 1 - y) * S + x) * 4;
    out[di] = a[si]; out[di + 1] = a[si + 1]; out[di + 2] = a[si + 2]; out[di + 3] = b[si] > 127 ? 128 : 255;
  }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const darker = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
function colonial(shutter, arch, closed) {
  return facade((C, det) => {
    const x0 = 38, x1 = 90, y0 = 18, y1 = 110, cx = 64, r = (x1 - x0) / 2;
    const opening = (g, inset = 0) => {
      g.beginPath();
      if (arch) { g.moveTo(x0 + inset, y1); g.lineTo(x0 + inset, y0 + r); g.arc(cx, y0 + r, r - inset, Math.PI, 0); g.lineTo(x1 - inset, y1); }
      else g.rect(x0 + inset, y0 + inset, x1 - x0 - 2 * inset, y1 - y0 - inset);
      g.closePath(); g.fill();
    };
    det('#e6dcc4', (g) => { g.save(); g.translate(0, 0); g.beginPath(); g.fillRect(x0 - 6, arch ? y0 + r : y0 - 7, x1 - x0 + 12, y1 - (arch ? y0 + r : y0 - 7)); if (arch) { g.arc(cx, y0 + r, r + 6, Math.PI, 0); g.fill(); } g.restore(); });
    det('#1c2326', (g) => opening(g));
    const sh = darker(shutter, 0.7);
    if (closed) {
      det(shutter, (g) => opening(g, 2));
      det(sh, (g) => { for (let y = (arch ? y0 + r : y0) + 4; y < y1 - 2; y += 4) g.fillRect(x0 + 3, y, x1 - x0 - 6, 1.4); g.fillRect(cx - 1, y0 + 6, 2, y1 - y0 - 6); });
    } else {
      det(shutter, (g) => { g.fillRect(x0 - 16, y0 + 6, 14, y1 - y0 - 6); g.fillRect(x1 + 2, y0 + 6, 14, y1 - y0 - 6); });
      det(sh, (g) => { for (let y = y0 + 10; y < y1 - 2; y += 4) { g.fillRect(x0 - 14, y, 10, 1.3); g.fillRect(x1 + 4, y, 10, 1.3); } });
      det('#4c5a5e', (g) => { g.fillRect(cx - 1, y0 + 8, 2, y1 - y0 - 8); g.fillRect(x0 + 2, 60, x1 - x0 - 4, 2); });
    }
    det('#d8cfba', (g) => g.fillRect(x0 - 12, 108, x1 - x0 + 24, 5));                     // balcony slab
    det('#23201c', (g) => { g.fillRect(x0 - 11, 86, x1 - x0 + 22, 2.5); g.fillRect(x0 - 11, 104, x1 - x0 + 22, 2); for (let x = x0 - 10; x < x1 + 11; x += 4) g.fillRect(x, 86, 1.3, 20); });
  });
}
const TEX = {};
function buildTextures() {
  TEX.green = colonial('#4f8a5c', true, false);
  TEX.blue = colonial('#4a7ea8', false, false);
  TEX.wood = colonial('#7a5234', false, true);
  TEX.deco = facade((C, det) => {
    C.fillStyle = 'rgba(0,0,0,.07)'; C.fillRect(0, 0, 12, 128); C.fillRect(116, 0, 12, 128);
    C.fillStyle = 'rgba(0,0,0,.08)'; C.fillRect(0, 12, 128, 2); C.fillRect(0, 17, 128, 2);
    det('#efece4', (g) => g.fillRect(32, 28, 64, 74));
    det('#1f2629', (g) => g.fillRect(38, 34, 52, 62));
    det('#efece4', (g) => { g.fillRect(63, 34, 2, 62); g.fillRect(38, 56, 52, 2); });
    det('#ded8ca', (g) => g.fillRect(28, 102, 72, 5));
  });
  TEX.modern = facade((C, det) => {
    det('#232a2d', (g) => g.fillRect(0, 36, 128, 62));
    det('#8f9999', (g) => { for (let x = 0; x < 128; x += 32) g.fillRect(x, 36, 3, 62); g.fillRect(0, 66, 128, 2); });
    det('#d4d2cb', (g) => { g.fillRect(0, 98, 128, 9); for (let x = 6; x < 128; x += 16) g.fillRect(x, 28, 3, 79); });
  });
  TEX.warehouse = facade((C, det) => {
    for (let x = 0; x < 128; x += 6) { C.fillStyle = (x / 6) % 2 ? 'rgba(0,0,0,.09)' : 'rgba(255,255,255,.1)'; C.fillRect(x, 0, 3, 128); }
    for (let i = 0; i < 4; i++) { C.fillStyle = 'rgba(130,70,35,.16)'; C.fillRect(Math.random() * 120, 20, 4 + Math.random() * 6, 108); }
    det('#2a3033', (g) => g.fillRect(12, 10, 104, 18));
    det('#7c8584', (g) => { for (let x = 12; x < 117; x += 13) g.fillRect(x, 10, 2, 18); });
  });
  TEX.shopArch = facade((C, det) => {
    det('#cfc5b0', (g) => g.fillRect(0, 114, 128, 14));
    det('#e5dbc4', (g) => { g.fillRect(24, 52, 80, 62); g.beginPath(); g.arc(64, 52, 40, Math.PI, 0); g.fill(); });
    det('#1d2427', (g) => { g.beginPath(); g.arc(64, 54, 32, Math.PI, 0); g.closePath(); g.fill(); });
    det('#e5dbc4', (g) => { for (const x of [47, 63, 79]) g.fillRect(x, 24, 2, 30); });
    det('#5e3f27', (g) => g.fillRect(32, 54, 64, 60));
    det('#3f2919', (g) => { g.fillRect(63, 54, 2, 60); for (const [x, y] of [[36, 60], [68, 60], [36, 86], [68, 86]]) { g.fillRect(x, y, 24, 1.5); g.fillRect(x, y + 20, 24, 1.5); g.fillRect(x, y, 1.5, 20); g.fillRect(x + 23, y, 1.5, 20); } });
  });
  TEX.shopAwning = facade((C, det) => {
    det('#d9d4c6', (g) => g.fillRect(6, 44, 116, 70));
    det('#1f2629', (g) => g.fillRect(10, 48, 116 - 8, 62));
    det('#3b2a1c', (g) => g.fillRect(54, 52, 22, 62));
    const awn = Math.random() < 0.5 ? '#c8102e' : '#2f6f6a';
    for (let i = 0; i < 8; i++) det(i % 2 ? awn : '#efe3c6', (g) => { g.fillRect(i * 16, 22, 16, 18); g.fillRect(i * 16 + 2, 40, 12, 4); });
    det('#cfc5b0', (g) => g.fillRect(0, 114, 128, 14));
  });
  TEX.lobby = facade((C, det) => {
    det('#1f2629', (g) => g.fillRect(18, 30, 92, 84));
    det('#c9c6bd', (g) => { for (const x of [18, 41, 64, 87, 108]) g.fillRect(x, 30, 2.5, 84); g.fillRect(18, 30, 92, 3); });
    det('#bdb6a6', (g) => g.fillRect(0, 114, 128, 14));
  });
}
function tinted(map) {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.92 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', 'vec4 fTex = texture2D( map, vMapUv ); diffuseColor.rgb *= fTex.rgb;')
      .replace('#include <color_fragment>', 'float fMask = smoothstep( 0.62, 0.9, fTex.a ); diffuseColor.rgb = mix( fTex.rgb, diffuseColor.rgb * vColor, fMask );');
  };
  return m;
}

// ---------------------------------------------------------------- other textures
function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const speckle = (g, n, s, a, lo, hi, sz = 2) => { for (let i = 0; i < n; i++) { const v = (lo + Math.random() * (hi - lo)) | 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; g.fillRect(Math.random() * s, Math.random() * s, sz, sz); } };
const asphaltTex = () => canvasTex(256, (g, s) => {
  g.fillStyle = '#7a7770'; g.fillRect(0, 0, s, s); speckle(g, 7000, s, 0.35, 55, 160, 1.5);
  for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(35,33,30,${0.06 + Math.random() * 0.1})`; g.beginPath(); g.ellipse(Math.random() * s, Math.random() * s, 10 + Math.random() * 40, 6 + Math.random() * 25, Math.random() * 3, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(25,23,20,.4)'; g.lineWidth = 1;
  for (let i = 0; i < 6; i++) { g.beginPath(); let x = Math.random() * s, y = Math.random() * s; g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (Math.random() - 0.5) * 34; y += (Math.random() - 0.5) * 34; g.lineTo(x, y); } g.stroke(); }
});
const cobbleTex = () => canvasTex(256, (g, s) => {
  g.fillStyle = '#4e4840'; g.fillRect(0, 0, s, s);
  for (let row = 0; row < 16; row++) for (let col = -1; col < 9; col++) {
    const x = col * 32 + (row % 2) * 16 + (Math.random() - 0.5) * 3, y = row * 16 + (Math.random() - 0.5) * 2, v = (125 + Math.random() * 45) | 0;
    g.fillStyle = `rgb(${v},${v - 6},${v - 16})`; g.beginPath(); g.roundRect(x + 1.5, y + 1.5, 29, 13, 5); g.fill();
    g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + 4, y + 3, 20, 3);
  }
  speckle(g, 2000, s, 0.2, 60, 200, 1.5);
});
const pavingTex = () => canvasTex(128, (g, s) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, s, s); speckle(g, 1400, s, 0.25, 175, 255);
  g.strokeStyle = 'rgba(90,80,70,.35)'; g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, s); g.moveTo(0, i * 32); g.lineTo(s, i * 32); g.stroke(); }
  for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(80,70,60,.12)'; g.fillRect(((Math.random() * 4) | 0) * 32, ((Math.random() * 4) | 0) * 32, 32, 32); }
});
const grassTex = () => canvasTex(128, (g, s) => {
  g.fillStyle = '#6f8f45'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${(60 + Math.random() * 70) | 0},${(100 + Math.random() * 70) | 0},${(30 + Math.random() * 40) | 0},.5)`; g.fillRect(Math.random() * s, Math.random() * s, 1.5, 3); }
  for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(150,130,80,.15)'; g.beginPath(); g.ellipse(Math.random() * s, Math.random() * s, 8 + Math.random() * 14, 5 + Math.random() * 8, 0, 0, 7); g.fill(); }
});
const waterTex = () => canvasTex(256, (g, s) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(150,200,210,${0.15 + Math.random() * 0.3})`; g.fillRect(Math.random() * s, Math.random() * s, 8 + Math.random() * 30, 1.5); }
  for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(Math.random() * s, Math.random() * s, 4 + Math.random() * 10, 1); }
});
function signTex(text, bg = '#c8102e', fg = '#efe3c6', w = 512, h = 160) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = fg; g.font = `700 ${Math.round(h * 0.5)}px Oswald, Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- geometry helpers
const FACE_BIT = [1, 2, 0, 0, 4, 8]; // +x, -x, +y, -y, +z, -z
/** Box with per-face colour (walls / blank sides / roof) and UVs: 'flat', 'tile' (top) or 'facade' (bays × floors on `faces`). */
function box(x0, z0, x1, z1, y0, y1, color, o = {}) {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const uv = g.attributes.uv, faces = o.faces ?? 15;
  const wall = new THREE.Color(color), side = new THREE.Color(o.side || color), roof = new THREE.Color(o.roof || color);
  const arr = new Float32Array(72);
  for (let f = 0; f < 6; f++) {
    const facadeFace = o.uv === 'facade' && FACE_BIT[f] && faces & FACE_BIT[f];
    const col = f === 2 ? roof : o.uv === 'facade' && !facadeFace && f !== 3 ? side : wall;
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b;
      if (facadeFace) {
        const span = f < 2 ? d : w;
        uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(span / BAY)), uv.getY(i) * Math.max(1, Math.round(h / o.fh)));
      } else if (o.uv === 'tile' && f === 2) uv.setXY(i, (uv.getX(i) * w) / (o.tile || 2), (uv.getY(i) * d) / (o.tile || 2));
      else uv.setXY(i, 0.02, 0.97);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
function colorize(g, color) {
  g = g.index ? g.toNonIndexed() : g;
  const col = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2).fill(0.02), 2));
  else g.attributes.uv.array.fill(0.02);
  return g;
}
const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const M4 = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0) =>
  new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), ry), new V3(sx, sy, sz));
function cuts(r, a, b, mn, mx) {
  const c = [a]; let p = a;
  for (;;) { const rem = b - p; if (rem <= mx) break; let s = mn + r() * (mx - mn); if (rem - s < mn) s = rem / 2; p += s; c.push(p); }
  c.push(b); return c;
}

// ---------------------------------------------------------------- build
export function buildCity(scene, grid, graph) {
  const r = rng(1970);
  buildTextures();
  const blocks = computeBlocks();
  const walls = Object.fromEntries(Object.keys(TEX).map((k) => [k, []]));
  const plain = [], paved = [], grass = [];
  const inst = { tree: [], palm: [], lamp: [], tank: [], white: [], yellow: [], crate: [], column: [], gutter: [], patch: [], manhole: [], tlight: [] };
  const buildings = [], labels = [], trees = [], signs = [];
  const sidewalks = new Grid(24);

  const collide = (x0, z0, x1, z1, h, small = false) => grid.add({ x0, z0, x1, z1, h, small });
  const solid = (x0, z0, x1, z1, y0, y1, color, hit = true) => { plain.push(box(x0, z0, x1, z1, y0, y1, color)); if (hit) collide(x0, z0, x1, z1, y1); };

  /** A building: ground floor (shopfront texture) + upper floors, party walls blank, optional arcade on the south/north face. */
  const addB = (o) => {
    const { x0, z0, x1, z1, h, color, style } = o, fh = FLOOR_H[style], faces = o.faces ?? 15;
    const side = shade(color, 0.86), roof = o.roof || '#9b968c';
    const up = o.up || pick(r, UPPER[style]), gr = o.ground || pick(r, GROUND[style]);
    let gz0 = z0, gz1 = z1;
    if (o.arcade === 's') gz1 = z1 - 2.4; if (o.arcade === 'n') gz0 = z0 + 2.4;
    const groundTop = Math.min(h, fh);
    walls[gr].push(box(x0, gz0, x1, gz1, 0, groundTop, shade(color, 0.9), { uv: 'facade', fh: groundTop, faces, side, roof }));
    if (h > fh + 0.5) walls[up].push(box(x0, z0, x1, z1, fh, h, color, { uv: 'facade', fh, faces, side, roof }));
    else if (o.arcade) plain.push(box(x0, z0, x1, z1, groundTop - 0.4, groundTop, color));
    if (o.arcade) {
      const zc = o.arcade === 's' ? z1 - 0.35 : z0 + 0.35;
      for (let x = x0 + 0.5; x <= x1 - 0.4; x += Math.max(2.8, (x1 - x0 - 1) / Math.max(1, Math.round((x1 - x0 - 1) / 3.2)))) {
        inst.column.push([x, zc, fh]); collide(x - 0.25, zc - 0.25, x + 0.25, zc + 0.25, fh, true);
      }
    }
    if (o.cornice !== false) plain.push(box(x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, h - 0.15, h + 0.35, shade(color, 0.82)));
    if (o.tileRoof) {
      const w = x1 - x0, d = z1 - z0;
      plain.push(colorize(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(w / Math.SQRT2 + 0.4, 2.2, d / Math.SQRT2 + 0.4).translate((x0 + x1) / 2, h + 0.35 + 1.1, (z0 + z1) / 2), '#b3593b'));
    } else if (o.parapet) {
      const p = 0.25, c = shade(color, 0.92);
      for (const [a, b, c2, d] of [[x0, z0, x1, z0 + p], [x0, z1 - p, x1, z1], [x0, z0, x0 + p, z1], [x1 - p, z0, x1, z1]]) plain.push(box(a, b, c2, d, h + 0.35, h + 1.1, c));
    }
    collide(x0, gz0, x1, gz1, h + 0.4);
    buildings.push({ x0, z0, x1, z1, style, h });
    return { fh };
  };
  const balconies = (x0, x1, zFace, out, floors, fh, color) => {
    if (x1 - x0 < 4.5) return;
    for (let f = 1; f < floors; f++) {
      const y = f * fh + 0.05, za = out > 0 ? zFace : zFace - 0.75, zb = out > 0 ? zFace + 0.75 : zFace;
      plain.push(box(x0 + 0.5, za, x1 - 0.5, zb, y, y + 0.16, shade(color, 0.78)));
      const zr = out > 0 ? zFace + 0.7 : zFace - 0.75;
      plain.push(box(x0 + 0.5, zr, x1 - 0.5, zr + 0.05, y + 0.16, y + 1.05, '#26231f'));
    }
  };
  const maybeSign = (x0, x1, zFace, out, fh) => {
    if (signs.length > 70 || r() > 0.08) return;
    signs.push({ x: (x0 + x1) / 2 + (r() - 0.5) * (x1 - x0 - 2), z: zFace + out * 0.9, y: fh - 0.7 });
  };

  // -------------------------------------------------- blocks
  for (const bl of blocks) {
    const open = bl.kind === 'plaza' || bl.kind === 'monument';
    const pave = open ? PAVING.plaza : PAVING[bl.style] || PAVING.vedado;
    const k = 0.35;
    const kerbs = bl.kind === 'promenade' ? [[bl.x0, bl.z1 - k, bl.x1, bl.z1]]
      : [[bl.x0, bl.z0, bl.x1, bl.z0 + k], [bl.x0, bl.z1 - k, bl.x1, bl.z1], [bl.x0, bl.z0 + k, bl.x0 + k, bl.z1 - k], [bl.x1 - k, bl.z0 + k, bl.x1, bl.z1 - k]];
    for (const [a, b, c, d] of kerbs) plain.push(box(a, b, c, d, 0, 0.18, '#a29b8e'));
    paved.push(box(bl.x0 + (bl.kind === 'promenade' ? 0 : k), bl.z0 + (bl.kind === 'promenade' ? 0 : k), bl.x1 - (bl.kind === 'promenade' ? 0 : k), bl.z1 - k, 0, 0.15, pave, { uv: 'tile' }));
    // gutters on the road side of each kerb
    const gw = 0.5;
    if (bl.kind !== 'promenade') { inst.gutter.push([(bl.x0 + bl.x1) / 2, bl.z0 - gw / 2, bl.x1 - bl.x0, gw], [bl.x0 - gw / 2, (bl.z0 + bl.z1) / 2, gw, bl.z1 - bl.z0], [bl.x1 + gw / 2, (bl.z0 + bl.z1) / 2, gw, bl.z1 - bl.z0]); }
    inst.gutter.push([(bl.x0 + bl.x1) / 2, bl.z1 + gw / 2, bl.x1 - bl.x0, gw]);
    if (bl.style !== 'puerto') sidewalks.add(bl);
    const R = { x0: bl.x0 + SIDEWALK, z0: bl.z0 + SIDEWALK, x1: bl.x1 - SIDEWALK, z1: bl.z1 - SIDEWALK };
    const cx = (bl.x0 + bl.x1) / 2, cz = (bl.z0 + bl.z1) / 2;

    if (bl.kind === 'promenade') {
      for (let x = bl.x0 + 11; x < bl.x1; x += 22) { inst.lamp.push([x, bl.z1 - 0.7, 0]); collide(x - 0.15, bl.z1 - 0.85, x + 0.15, bl.z1 - 0.55, 5, true); }
      continue;
    }
    if (bl.kind === 'park') {
      grass.push(box(R.x0 - 1, R.z0 - 1, R.x1 + 1, R.z1 + 1, 0.15, 0.2, '#ffffff', { uv: 'tile', tile: 6 }));
      paved.push(box(cx - 1.2, R.z0 - 1, cx + 1.2, R.z1 + 1, 0.15, 0.22, pave, { uv: 'tile' }));
      paved.push(box(R.x0 - 1, cz - 1.2, R.x1 + 1, cz + 1.2, 0.15, 0.22, pave, { uv: 'tile' }));
      solid(cx - 1.4, cz - 1.4, cx + 1.4, cz + 1.4, 0, 1.8, '#d8d0bd'); solid(cx - 0.4, cz - 0.4, cx + 0.4, cz + 0.4, 1.8, 3.6, '#6f6a5e');
      for (let t = 0; t < 10; t++) {
        const x = R.x0 + r() * (R.x1 - R.x0), z = R.z0 + r() * (R.z1 - R.z0);
        if (Math.abs(x - cx) < 2.5 || Math.abs(z - cz) < 2.5) continue;
        (bl.style === 'vieja' && r() < 0.5 ? inst.palm : inst.tree).push([x, z, 0.9 + r() * 0.5]);
      }
      labels.push({ text: bl.style === 'vieja' ? 'PARQUE CENTRAL' : 'PARQUE', x: cx, z: cz, kind: 'poi' });
      continue;
    }
    if (bl.kind === 'plaza') {
      if (bl.style === 'vieja') {
        plain.push(colorize(new THREE.CylinderGeometry(3, 3.2, 0.8, 16).translate(cx, 0.4, cz), '#d9cfb8'));
        plain.push(colorize(new THREE.CylinderGeometry(0.5, 0.7, 2.8, 8).translate(cx, 1.4, cz), '#cfc3a8'));
        collide(cx - 3, cz - 3, cx + 3, cz + 3, 0.9);
        for (const [x, z] of [[R.x0 + 1, R.z0 + 1], [R.x1 - 1, R.z0 + 1], [R.x0 + 1, R.z1 - 1], [R.x1 - 1, R.z1 - 1]]) inst.palm.push([x, z]);
        labels.push({ text: 'PLAZA VIEJA', x: cx, z: cz, kind: 'poi' });
      } else for (let i = 0; i < 4; i++) inst.palm.push([R.x0 + 2 + r() * (R.x1 - R.x0 - 4), R.z0 + 2 + r() * (R.z1 - R.z0 - 4)]);
      continue;
    }
    if (bl.kind === 'monument') {
      solid(cx - 7, cz - 7, cx + 7, cz + 7, 0, 1.2, '#d8d0bd'); solid(cx - 4, cz - 4, cx + 4, cz + 4, 1.2, 3, '#cfc6b1');
      plain.push(colorize(new THREE.CylinderGeometry(0.9, 2.4, 46, 4).rotateY(Math.PI / 4).translate(cx, 26, cz), '#e4dccb'));
      labels.push({ text: 'PLAZA DE LA REVOLUCIÓN', x: cx + 20, z: cz + 20, kind: 'poi' });
      continue;
    }
    if (bl.kind === 'tower') {
      addB({ x0: cx - 15, z0: cz - 18, x1: cx + 15, z1: cz + 18, h: 8, color: '#d9d2c2', style: 'vedado', ground: 'lobby', up: 'modern' });
      addB({ x0: cx - 11, z0: cz - 9, x1: cx + 11, z1: cz + 9, h: 72, color: '#ebe6da', style: 'vedado', ground: 'lobby', up: 'modern' });
      plain.push(box(cx - 8, cz - 9.2, cx + 8, cz - 9.1, 64, 70, '#c8102e'));
      labels.push({ text: 'HOTEL', x: cx, z: cz, kind: 'poi' });
      continue;
    }
    if (bl.kind === 'warehouse') {
      addB({ x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, h: 10, color: '#a99d84', style: 'puerto' });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 2.5), new THREE.MeshStandardMaterial({ map: signTex('ALMACÉN Nº 7') }));
      m.position.set(R.x1 + 0.05, 7, cz); m.rotation.y = Math.PI / 2; scene.add(m);
      labels.push({ text: 'WAREHOUSE 7', x: cx, z: cz, kind: 'poi' });
      continue;
    }
    if (bl.kind === 'capitol') {
      addB({ x0: R.x0, z0: R.z0 + 2, x1: R.x1, z1: R.z1 - 2, h: 13, color: '#e6dfcd', style: 'centro', up: 'deco', ground: 'shopArch', cornice: true });
      for (let z = R.z0 + 4; z < R.z1 - 4; z += 2.2) plain.push(colorize(new THREE.CylinderGeometry(0.4, 0.45, 10, 10).translate(R.x0 - 0.8, 5.2, z), '#efe9da'));
      solid(R.x0 - 2.2, R.z0 + 2, R.x0, R.z1 - 2, 0, 0.8, '#d9d2c0');
      plain.push(box(R.x0 - 1.4, R.z0 + 3, R.x0, R.z1 - 3, 10.2, 11, '#e6dfcd'));
      const dx = (R.x0 + R.x1) / 2;
      plain.push(colorize(new THREE.CylinderGeometry(5, 5, 6, 24).translate(dx, 16, cz), '#e6dfcd'));
      plain.push(colorize(new THREE.SphereGeometry(5.6, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).translate(dx, 19, cz), '#d8d4c8'));
      plain.push(colorize(new THREE.CylinderGeometry(0.9, 1.1, 4, 10).translate(dx, 26.5, cz), '#e6dfcd'));
      labels.push({ text: 'CAPITOLIO', x: cx, z: cz, kind: 'poi' });
      continue;
    }
    if (bl.kind === 'cathedral') {
      const stone = '#cdb991';
      addB({ x0: R.x0 + 2, z0: R.z0, x1: R.x1 - 2, z1: R.z1 - 4, h: 16, color: stone, style: 'vieja', up: 'wood', ground: 'shopArch' });
      addB({ x0: R.x0, z0: R.z1 - 5, x1: R.x0 + 4.5, z1: R.z1, h: 26, color: stone, style: 'vieja', up: 'green', ground: 'shopArch' });
      addB({ x0: R.x1 - 4.5, z0: R.z1 - 5, x1: R.x1, z1: R.z1, h: 26, color: stone, style: 'vieja', up: 'green', ground: 'shopArch' });
      plain.push(box(R.x0 + 4.5, R.z1 - 1, R.x1 - 4.5, R.z1, 16, 20, shade(stone, 0.95)));
      for (const x of [R.x0 + 2.25, R.x1 - 2.25]) plain.push(colorize(new THREE.ConeGeometry(2.6, 5, 4).rotateY(Math.PI / 4).translate(x, 29, R.z1 - 2.5), shade(stone, 0.85)));
      labels.push({ text: 'CATEDRAL', x: cx, z: cz, kind: 'poi' });
      continue;
    }

    if (bl.style === 'vieja' || bl.style === 'centro' || bl.style === 'habana') {
      const st = bl.style, depth = R.z1 - R.z0, fh = FLOOR_H[st];
      const zc = depth > 14 ? R.z0 + depth / 2 + (r() - 0.5) * 2 : R.z1;
      const rows = depth > 14 ? [[R.z0, zc], [zc, R.z1]] : [[R.z0, R.z1]];
      const mn = st === 'vieja' ? 5 : st === 'habana' ? 5.5 : 7, mx = st === 'vieja' ? 9 : st === 'habana' ? 10 : 12;
      for (const [za, zb] of rows) {
        const c = cuts(r, R.x0, R.x1, mn, mx);
        for (let i = 0; i < c.length - 1; i++) {
          const x0 = c[i], x1 = c[i + 1];
          const floors = st === 'vieja' ? 2 + ((r() * 3) | 0) : st === 'habana' ? 3 + ((r() * 3) | 0) : 2 + ((r() * 4) | 0);
          const h = floors * fh + 0.6, color = pick(r, PAL[st]);
          const north = za === R.z0, south = zb === R.z1;
          const faces = (x1 === R.x1 ? 1 : 0) | (x0 === R.x0 ? 2 : 0) | (south ? 4 : 0) | (north ? 8 : 0);
          // arcades (portales) along the wider streets of Centro Habana and Cerro
          let arcade = null;
          if (st !== 'vieja' && floors >= 2) { if (south && bl.rw.s >= 11) arcade = 's'; else if (north && bl.rw.n >= 11 && r() < 0.7) arcade = 'n'; }
          const tileRoof = floors <= 2 && r() < 0.35;
          addB({ x0, z0: za, x1, z1: zb, h, color, style: st, faces, arcade, tileRoof, parapet: !tileRoof && r() < 0.6 });
          const up = floors >= 2;
          if (up && r() < 0.55) {
            if (north && arcade !== 'n') balconies(x0, x1, za, -1, floors, fh, color);
            if (south && arcade !== 's') balconies(x0, x1, zb, 1, floors, fh, color);
          }
          if (south && !arcade) maybeSign(x0, x1, zb, 1, fh); else if (north && !arcade) maybeSign(x0, x1, za, -1, fh);
          if (!tileRoof) {
            if (r() < 0.45) inst.tank.push([x0 + 1.2 + r() * Math.max(0.1, x1 - x0 - 2.4), h + 0.35, za + 1.2 + r() * Math.max(0.1, zb - za - 2.4)]);
            if (floors >= 3 && r() < 0.3 && x1 - x0 > 5) { const hx = x0 + 1 + r() * (x1 - x0 - 4); plain.push(box(hx, za + 1, hx + 2.6, za + 3.4, h + 0.35, h + 2.8, shade(color, 0.8))); }
          }
        }
      }
    } else if (bl.style === 'vedado') {
      const hw = (R.x1 - R.x0) / 2, hd = (R.z1 - R.z0) / 2, villas = r() < 0.35;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const x0 = R.x0 + i * hw, z0 = R.z0 + j * hd;
        if (r() < 0.2) { for (let t = 0; t < 3; t++) inst.tree.push([x0 + 3 + r() * (hw - 6), z0 + 3 + r() * (hd - 6), 0.9 + r() * 0.5]); continue; }
        const s = villas ? 3 + r() * 1.5 : 1.5 + r() * 2;
        const floors = villas ? 2 + ((r() * 2) | 0) : 3 + ((r() * 7) | 0);
        const color = pick(r, PAL.vedado), bx0 = x0 + s, bz0 = z0 + s, bx1 = x0 + hw - s, bz1 = z0 + hd - s;
        if (villas) {
          addB({ x0: bx0, z0: bz0, x1: bx1, z1: bz1, h: floors * 3.6 + 0.6, color, style: 'vedado', up: 'deco', ground: 'shopArch', parapet: true });
          // neoclassical porch with columns facing the street
          const front = j === 1 ? bz1 : bz0, out = j === 1 ? 1 : -1;
          for (let x = bx0 + 1; x <= bx1 - 1; x += (bx1 - bx0 - 2) / 3) { const z = front + out * 2; plain.push(colorize(new THREE.CylinderGeometry(0.25, 0.3, 3.6, 10).translate(x, 1.8, z), '#f2eee4')); collide(x - 0.25, z - 0.25, x + 0.25, z + 0.25, 3.6, true); }
          plain.push(box(bx0 + 0.5, Math.min(front, front + out * 2.4), bx1 - 0.5, Math.max(front, front + out * 2.4), 3.6, 4.0, '#f2eee4'));
          inst.tree.push([x0 + 1.5, z0 + 1.5, 0.8]);
        } else {
          addB({ x0: bx0, z0: bz0, x1: bx1, z1: bz1, h: floors * FLOOR_H.vedado + 0.6, color, style: 'vedado', parapet: true });
        }
      }
      if (villas) {
        const W = '#ece5d3', t = 0.3, g = 2, mx = (R.x0 + R.x1) / 2, mz = (R.z0 + R.z1) / 2;
        for (const [a, b, c, d] of [
          [R.x0, R.z0, mx - g, R.z0 + t], [mx + g, R.z0, R.x1, R.z0 + t], [R.x0, R.z1 - t, mx - g, R.z1], [mx + g, R.z1 - t, R.x1, R.z1],
          [R.x0, R.z0, R.x0 + t, mz - g], [R.x0, mz + g, R.x0 + t, R.z1], [R.x1 - t, R.z0, R.x1, mz - g], [R.x1 - t, mz + g, R.x1, R.z1]]) solid(a, b, c, d, 0, 1.1, W);
      }
    } else if (bl.style === 'puerto') {
      const x0 = bl.x0 + 5, z0 = bl.z0 + 5, x1 = bl.x1 - 5, z1 = bl.z1 - 5, h = 9 + r() * 3, col = pick(r, PAL.puerto);
      addB({ x0, z0, x1, z1, h, color: col, style: 'puerto', cornice: false });
      plain.push(colorize(new THREE.CylinderGeometry(1, 1, x1 - x0, 3, 1).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 1.6, (z1 - z0) / 2 / 0.866).translate((x0 + x1) / 2, h + 0.8, (z0 + z1) / 2), shade(col, 0.75)));
      for (let n = 0; n < 5; n++) {
        const cx2 = r() < 0.5 ? bl.x0 + 2.5 : bl.x1 - 2.5, cz2 = bl.z0 + 6 + r() * (bl.z1 - bl.z0 - 12), hh = 1 + ((r() * 3) | 0);
        inst.crate.push([cx2, cz2, hh]); collide(cx2 - 1, cz2 - 1, cx2 + 1, cz2 + 1, hh * 1.2);
      }
    }
  }

  // -------------------------------------------------- roads: markings, lamps, trees, Prado median, patches, lights
  const N = graph.nodes;
  const horizEdge = (a, b) => Math.abs(N[a].z - N[b].z) < 0.5;
  const crossW = (id, horiz) => { let w = 0; for (const e of N[id].adj) if (horizEdge(id, e.to) !== horiz) w = Math.max(w, e.w); return w; };
  const lampAt = (x, z, toX, toZ) => { inst.lamp.push([x, z, Math.atan2(toX, toZ)]); collide(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 5, true); };
  const inVieja = (x, z) => x > 79 && x < 290 && z > -231 && z < 52;
  for (const [a, b, len] of graph.edges) {
    const A = N[a], B = N[b], w = graph.width(a, b), horiz = horizEdge(a, b);
    const dx = (B.x - A.x) / len, dz = (B.z - A.z) / len, px = -dz, pz = dx;
    const s0 = crossW(a, horiz) / 2, s1 = len - crossW(b, horiz) / 2;
    const at = (s, o) => [A.x + dx * s + px * o, A.z + dz * s + pz * o];
    const strip = (list, s, o, along, across) => { const [x, z] = at(s, o); list.push(horiz ? [x, z, along, across] : [x, z, across, along]); };
    const prado = !horiz && Math.abs(A.x - 70) < 0.5;
    // wear: patches and manholes on every street
    for (let n = 0; n < 1 + ((r() * 2.5) | 0); n++) { const [x, z] = at(s0 + 2 + r() * Math.max(1, s1 - s0 - 4), (r() - 0.5) * (w - 2)); inst.patch.push([x, z, 1.2 + r() * 3, 0.8 + r() * 2.2, r() * 3, inVieja(x, z)]); }
    if (r() < 0.6) { const [x, z] = at(s0 + 3 + r() * Math.max(1, s1 - s0 - 6), (r() < 0.5 ? -1 : 1) * w * 0.22); inst.manhole.push([x, z]); }
    if (w >= 11) {
      for (const sc of [s0 + 1.8, s1 - 1.8]) for (let o = -w / 2 + 0.9; o <= w / 2 - 0.9; o += 1.1) strip(inst.white, sc, o, 2.6, 0.55);
      if (prado) {
        const m0 = s0 + 4, m1 = s1 - 4;
        if (m1 > m0) {
          const [x0, z0] = at(m0, -2), [x1, z1] = at(m1, 2);
          paved.push(box(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), 0, 0.3, '#ddd0b0', { uv: 'tile' }));
          collide(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), 0.35, true);
          for (let s = m0 + 3; s < m1 - 2; s += 9) { const [x, z] = at(s, 0); inst.palm.push([x, z]); }
          for (let s = m0 + 7.5; s < m1 - 2; s += 18) { const [x, z] = at(s, 0.9); lampAt(x, z, px, pz); }
        }
      } else if (w >= 16) for (const o of [-0.18, 0.18]) strip(inst.yellow, (s0 + s1) / 2, o, Math.max(0, s1 - s0 - 8), 0.12);
      else for (let s = s0 + 5; s < s1 - 5; s += 7) strip(inst.white, s + 1.5, 0, 3, 0.15);
      const vedado = Math.max(A.x, B.x) <= -81.5 && Math.min(A.z, B.z) > -215;
      const malecon = horiz && Math.abs(A.z + 223) < 0.5;
      for (const side of [-1, 1]) {
        if (prado || (malecon && side < 0 === dx > 0)) continue;
        const o = side * (w / 2 + 0.6);
        for (let s = s0 + 6; s < s1 - 4; s += 24) { const [x, z] = at(s, o); lampAt(x, z, -px * side, -pz * side); }
        if (vedado) for (let s = s0 + 12; s < s1 - 4; s += 12) { if ((s - s0 - 6) % 24 < 3) continue; const [x, z] = at(s, side * (w / 2 + 1.1)); inst.tree.push([x, z, 0.85 + r() * 0.4]); }
      }
    } else if (w >= 8) {
      for (let s = s0 + 4; s < s1 - 4; s += 7) strip(inst.white, s + 1.5, 0, 2, 0.12);
    }
  }
  // traffic lights where two wide streets cross
  for (const n of N) {
    let wh = 0, wv = 0;
    for (const e of n.adj) { if (horizEdge(n.id, e.to)) wh = Math.max(wh, e.w); else wv = Math.max(wv, e.w); }
    if (wh < 11 || wv < 11) continue;
    for (const s of [1, -1]) {
      const x = n.x + s * (wv / 2 + 0.8), z = n.z + s * (wh / 2 + 0.8);
      inst.tlight.push([x, z, s > 0 ? Math.PI : 0]); collide(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 4, true);
    }
  }

  // -------------------------------------------------- sea wall, harbour, pier, ferry, Morro
  solid(-312, SEAWALL_Z - 1.6, 296, SEAWALL_Z, -1.5, 1.0, '#ddd3bb');
  solid(296, SEAWALL_Z, 297.6, 142, -1.5, 0.5, '#a39c8c');
  solid(296, 158, 297.6, 262, -1.5, 0.5, '#a39c8c');
  paved.push(box(296, 142, 345, 158, -1.5, 0.02, '#9c8a6c', { uv: 'tile' }));
  solid(296, 141, 345, 142, 0, 0.6, '#6d604c'); solid(296, 158, 345, 159, 0, 0.6, '#6d604c'); solid(345, 141, 346.5, 159, 0, 0.6, '#6d604c');
  solid(300, 162, 342, 178, -1, 3.5, '#e8e2d4'); solid(306, 163.5, 334, 176.5, 3.5, 7.5, '#f2efe6'); solid(310, 164, 330, 176, 7.5, 8.2, '#c8102e', false);
  plain.push(colorize(new THREE.CylinderGeometry(1.4, 1.6, 5, 12).translate(326, 10, 170), '#c8102e'));
  labels.push({ text: 'FERRY', x: 322, z: 150, kind: 'poi' });
  for (const z of [90, 215]) {
    for (const [x, zz] of [[291, z - 3], [295, z - 3], [291, z + 3], [295, z + 3]]) solid(x - 0.4, zz - 0.4, x + 0.4, zz + 0.4, 0, 16, '#c9772e');
    solid(290, z - 3.5, 296, z + 3.5, 16, 18, '#c9772e', false);
    solid(296, z - 0.6, 326, z + 0.6, 17, 18.2, '#c9772e', false);
    solid(282, z - 1.2, 290, z + 1.2, 16, 18.5, '#7a5a3a', false);
  }
  solid(320, -330, 460, -214, -1.5, 2, '#8c7f66', false);
  solid(328, -300, 400, -276, 2, 10, '#b59f7a', false);
  solid(326, -270, 336, -214, 2, 7, '#b59f7a', false);
  plain.push(colorize(new THREE.CylinderGeometry(2, 2.6, 26, 12).translate(345, 15, -292), '#e9e1cf'));
  plain.push(colorize(new THREE.CylinderGeometry(2.2, 2.2, 3, 12).translate(345, 29.5, -292), '#2b2b2b'));
  labels.push({ text: 'EL MORRO', x: 380, z: -260, kind: 'poi' });
  grid.add({ x0: -330, z0: -240, x1: -310, z1: 290, h: 30, small: true });
  grid.add({ x0: -330, z0: 260, x1: 300, z1: 290, h: 30, small: true });
  for (let x = -305; x < 290; x += 7) inst.tree.push([x, 259 + r() * 2, 1 + r() * 0.5]);
  for (let z = -220; z < 258; z += 7) inst.tree.push([-304 - r() * 3, z, 1 + r() * 0.5]);

  // -------------------------------------------------- merged meshes
  const add = (geos, material, cast = true) => {
    if (!geos.length) return;
    const m = new THREE.Mesh(mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g))), material);
    m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m;
  };
  for (const [k, list] of Object.entries(walls)) add(list, tinted(TEX[k]));
  add(plain, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  add(paved, new THREE.MeshStandardMaterial({ map: pavingTex(), vertexColors: true, roughness: 1 }), false);
  add(grass, new THREE.MeshStandardMaterial({ map: grassTex(), vertexColors: true, roughness: 1 }), false);

  // -------------------------------------------------- instanced details
  const instanced = (geo, material, mats, shadow = true) => {
    if (!mats.length) return null;
    const m = new THREE.InstancedMesh(geo, material, mats.length);
    mats.forEach((mx, i) => m.setMatrixAt(i, mx)); m.castShadow = shadow; m.receiveShadow = !shadow; scene.add(m); return m;
  };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const decal = (c, f = -2, o = {}) => std(c, { polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f, roughness: 0.95, ...o });
  instanced(flat, decal('#4e4b45', -1), inst.gutter.map(([x, z, sx, sz]) => M4(x, 0.012, z, sx, 1, sz)), false);
  const patches = instanced(flat, decal('#ffffff', -1.5), inst.patch.map(([x, z, sx, sz, ry]) => M4(x, 0.014, z, sx, 1, sz, ry)), false);
  if (patches) { const c = new THREE.Color(); inst.patch.forEach((p, i) => patches.setColorAt(i, c.set(p[5] ? '#6a655c' : '#57544e'))); }
  instanced(new THREE.CircleGeometry(0.45, 14).rotateX(-Math.PI / 2), decal('#34322e', -3, { metalness: 0.6, roughness: 0.5 }), inst.manhole.map(([x, z]) => M4(x, 0.016, z)), false);
  instanced(flat, decal('#ebe5d2'), inst.white.map(([x, z, sx, sz]) => M4(x, 0.025, z, sx, 1, sz)), false);
  instanced(flat, decal('#d9b54a'), inst.yellow.map(([x, z, sx, sz]) => M4(x, 0.025, z, sx, 1, sz)), false);
  // trees and palms
  const treeM = inst.tree.map(([x, z, s = 1]) => { trees.push([x, z]); collide(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 4, true); return M4(x, 0, z, s, s, s, r() * 6); });
  instanced(new THREE.CylinderGeometry(0.16, 0.26, 3, 6).translate(0, 1.5, 0), std('#6b4f36'), treeM);
  instanced(new THREE.IcosahedronGeometry(2.1, 0).translate(0, 4.3, 0), std('#4f6e36', { flatShading: true }), treeM);
  instanced(new THREE.IcosahedronGeometry(1.4, 0).translate(0.9, 5.4, 0.4), std('#5f7f40', { flatShading: true }), treeM);
  const palmM = inst.palm.map(([x, z]) => { trees.push([x, z]); collide(x - 0.25, z - 0.25, x + 0.25, z + 0.25, 4, true); const s = 0.9 + r() * 0.35; return M4(x, 0, z, s, s, s, r() * 6); });
  instanced(new THREE.CylinderGeometry(0.16, 0.24, 8, 6).translate(0, 4, 0), std('#8a7458'), palmM);
  instanced(new THREE.ConeGeometry(2.8, 1.4, 7, 1, true).translate(0, 7.8, 0), std('#4e7a35', { flatShading: true, side: THREE.DoubleSide }), palmM);
  // lamps
  const lampM = inst.lamp.map(([x, z, ry, y = 0]) => M4(x, y, z, 1, 1, 1, ry));
  instanced(new THREE.CylinderGeometry(0.07, 0.11, 5, 6).translate(0, 2.5, 0), std('#2d2f2c', { metalness: 0.5 }), lampM);
  instanced(new THREE.BoxGeometry(0.08, 0.08, 0.9).translate(0, 4.95, 0.4), std('#2d2f2c', { metalness: 0.5 }), lampM);
  instanced(new THREE.BoxGeometry(0.34, 0.4, 0.34).translate(0, 4.75, 0.85), std('#fff1c4', { emissive: '#ffd27a', emissiveIntensity: 0.35 }), lampM, false);
  // traffic lights
  const tlM = inst.tlight.map(([x, z, ry]) => M4(x, 0, z, 1, 1, 1, ry));
  instanced(new THREE.CylinderGeometry(0.08, 0.1, 3.4, 6).translate(0, 1.7, 0), std('#2b2d2a', { metalness: 0.4 }), tlM);
  instanced(new THREE.BoxGeometry(0.4, 1.1, 0.35).translate(0, 3.6, 0), std('#1f211f'), tlM);
  instanced(new THREE.SphereGeometry(0.11, 8, 6).translate(0, 3.95, 0.19), std('#ff3b2a', { emissive: '#ff2a1a', emissiveIntensity: 1.2 }), tlM, false);
  instanced(new THREE.SphereGeometry(0.11, 8, 6).translate(0, 3.25, 0.19), std('#2bd16a', { emissive: '#1fb85a', emissiveIntensity: 0.6 }), tlM, false);
  // arcade columns
  instanced(new THREE.CylinderGeometry(0.22, 0.27, 1, 10).translate(0, 0.5, 0), std('#ece5d3'), inst.column.map(([x, z, h]) => M4(x, 0, z, 1, h, 1)));
  // rooftop water tanks
  const tankM = inst.tank.map(([x, y, z]) => M4(x, y, z));
  instanced(new THREE.CylinderGeometry(0.65, 0.65, 1.2, 10).translate(0, 1.15, 0), std('#3a3d3f'), tankM);
  instanced(new THREE.BoxGeometry(1.1, 0.55, 1.1).translate(0, 0.27, 0), std('#6f6a60'), tankM);
  instanced(new THREE.BoxGeometry(2, 1.2, 2).translate(0, 0.6, 0), std('#9a7a4c'), inst.crate.map(([x, z, h]) => M4(x, 0, z, 1, h, 1)));
  // hanging shop signs
  const WORDS = [['BODEGA', '#c8102e'], ['FARMACIA', '#2f6f6a'], ['CAFÉ', '#3b2a1c'], ['BARBERÍA', '#1f4f9a'], ['PANADERÍA', '#b5701c'], ['LIBRERÍA', '#596037'], ['C.D.R.', '#c8102e']];
  const signMats = WORDS.map(([w, c]) => new THREE.MeshStandardMaterial({ map: signTex(w, c), side: THREE.DoubleSide }));
  const signGeo = new THREE.PlaneGeometry(1.7, 0.55);
  signs.forEach((s, i) => { const m = new THREE.Mesh(signGeo, signMats[i % signMats.length]); m.position.set(s.x, s.y, s.z); m.rotation.y = Math.PI / 2; scene.add(m); });

  // -------------------------------------------------- ground, cobbles, water, sky
  const asphalt = asphaltTex(); asphalt.repeat.set(80, 66);
  const gGeo = new THREE.PlaneGeometry(640, 530, 80, 66), gp = gGeo.attributes.position, gc = [];
  for (let i = 0; i < gp.count; i++) { const x = gp.getX(i), y = gp.getY(i); const v = 0.92 + 0.06 * Math.sin(x * 0.043 + 1.3) * Math.cos(y * 0.061) + 0.04 * Math.sin(x * 0.17 + y * 0.11) + (r() - 0.5) * 0.04; gc.push(v, v, v * 0.98); }
  gGeo.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
  const ground = new THREE.Mesh(gGeo, new THREE.MeshStandardMaterial({ map: asphalt, color: '#77736c', vertexColors: true, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(-15, 0, 28); ground.receiveShadow = true; scene.add(ground);
  const cob = cobbleTex(); cob.repeat.set(211 / 3, 283 / 3);
  const cobbles = new THREE.Mesh(new THREE.PlaneGeometry(211, 283), new THREE.MeshStandardMaterial({ map: cob, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -0.5 }));
  cobbles.rotation.x = -Math.PI / 2; cobbles.position.set(79 + 211 / 2, 0.004, -231 + 283 / 2); cobbles.receiveShadow = true; scene.add(cobbles);

  const wt = waterTex(); wt.repeat.set(60, 30);
  const waterMat = new THREE.MeshStandardMaterial({ color: '#2f8a92', map: wt, roughness: 0.25, metalness: 0.15 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(2400, 1000), waterMat); sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.6, SEAWALL_Z - 1.6 - 500);
  const bay = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1400), waterMat); bay.rotation.x = -Math.PI / 2; bay.position.set(797, -0.6, 400);
  scene.add(sea, bay);
  const foamMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false });
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(610, 2.5).rotateX(-Math.PI / 2), foamMat); foam.position.set(-8, -0.5, SEAWALL_Z - 3); scene.add(foam);

  const skyGeo = new THREE.SphereGeometry(1000, 32, 16), sc = [], top = new THREE.Color('#5e93b8'), hor = new THREE.Color('#f2d1a0'), low = new THREE.Color('#e6c79a');
  const sp = skyGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) { const y = sp.getY(i) / 1000, c = y > 0 ? hor.clone().lerp(top, Math.pow(y, 0.6)) : low; sc.push(c.r, c.g, c.b); }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1; scene.add(sky);
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(38, 32), new THREE.MeshBasicMaterial({ color: '#fff3d0', fog: false }));
  scene.add(sunDisc);
  const sunDir = new V3(-0.55, 0.35, 0.45).normalize();

  for (const d of DISTRICTS) labels.push({ text: d.name, x: (d.xs[0].p + d.xs.at(-1).p) / 2, z: (d.zs[0].p + d.zs.at(-1).p) / 2, kind: 'district' });
  labels.push({ text: 'MALECÓN', x: -120, z: -245, kind: 'water' }, { text: 'STRAITS OF FLORIDA', x: 0, z: -265, kind: 'water' }, { text: 'HARBOUR', x: 345, z: 60, kind: 'water' }, { text: 'PRADO', x: 66, z: -120, kind: 'street' });

  let t = 0;
  function update(dt, cam) {
    t += dt;
    wt.offset.x += dt * 0.004; wt.offset.y += dt * 0.002;
    foamMat.opacity = 0.25 + Math.sin(t * 1.3) * 0.15;
    sky.position.copy(cam.position);
    sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900); sunDisc.lookAt(cam.position);
  }
  return { blocks, buildings, sidewalks, labels, trees, update };
}
