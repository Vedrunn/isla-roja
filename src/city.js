// City meshes. Facades use tile textures whose alpha marks "wall" (tinted per building) vs "detail"
// (shutters, glass, iron, stone — keeps its own colour), so one texture serves every pastel building.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DISTRICTS, SIDEWALK, Grid, toWorld, COAST, LAND, WORLD, P } from './world.js';
import { rng, pick } from './util.js';
import { surfaceMaps, wearTexture } from './surfaces.js';
import { crown, canopy, foliageMaterial, foliageTexture } from './foliage.js';
import { wettable } from './atmosphere.js';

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
const MEDIAN_H = 0.16; // the Prado's palm island: low enough to drive over
const V3 = THREE.Vector3;

// ---------------------------------------------------------------- facade tiles (1 bay × 1 floor)
// The tile is drawn in 128 × 128 units; `res` is its size in pixels (the shop windows use more, for the rooms behind the glass).
// The alpha channel of the result tells the shader what each pixel is: 255 wall (tinted per building), 128 detail (keeps its colour),
// 40 the room behind a shop window (lit from within at night).
function facade(draw, res = 128) {
  const S = 128, W = res, k = W / S, c = document.createElement('canvas'), m = document.createElement('canvas'), n = document.createElement('canvas');
  c.width = c.height = m.width = m.height = n.width = n.height = W;
  const C = c.getContext('2d'), K = m.getContext('2d'), I = n.getContext('2d');
  K.fillStyle = '#000'; K.fillRect(0, 0, W, W); I.fillStyle = '#000'; I.fillRect(0, 0, W, W);
  C.scale(k, k); K.scale(k, k); I.scale(k, k);
  const det = (color, f) => { C.fillStyle = color; f(C); K.fillStyle = '#fff'; f(K); I.fillStyle = '#000'; f(I); };
  const inter = (color, f) => { C.fillStyle = color; f(C); K.fillStyle = '#fff'; f(K); I.fillStyle = '#fff'; f(I); };
  // weathered plaster (tinted)
  C.fillStyle = '#f3efe6'; C.fillRect(0, 0, S, S);
  for (let i = 0; i < 1400; i++) { const v = (185 + Math.random() * 70) | 0; C.fillStyle = `rgba(${v},${v - 4},${v - 10},.28)`; C.fillRect(Math.random() * S, Math.random() * S, 2, 2); }
  for (let i = 0; i < 5; i++) { C.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '120,105,90'},.12)`; C.beginPath(); C.ellipse(Math.random() * S, Math.random() * S, 6 + Math.random() * 14, 4 + Math.random() * 10, 0, 0, 7); C.fill(); }
  const grime = C.createLinearGradient(0, 96, 0, 128); grime.addColorStop(0, 'rgba(90,75,60,0)'); grime.addColorStop(1, 'rgba(90,75,60,.22)');
  C.fillStyle = grime; C.fillRect(0, 96, S, 32);
  C.fillStyle = '#ddd7ca'; C.fillRect(0, 0, S, 4);
  draw(C, det, S, inter);
  // streaks under sills
  for (let i = 0; i < 4; i++) { const x = 30 + Math.random() * 68, g = C.createLinearGradient(0, 112, 0, 128); g.addColorStop(0, 'rgba(70,60,50,.18)'); g.addColorStop(1, 'rgba(70,60,50,0)'); C.fillStyle = g; C.fillRect(x, 112, 3 + Math.random() * 4, 16); }
  const a = C.getImageData(0, 0, W, W).data, b = K.getImageData(0, 0, W, W).data, q = I.getImageData(0, 0, W, W).data, out = new Uint8Array(W * W * 4);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const si = (y * W + x) * 4, di = ((W - 1 - y) * W + x) * 4;
    out[di] = a[si]; out[di + 1] = a[si + 1]; out[di + 2] = a[si + 2]; out[di + 3] = q[si] > 127 ? 40 : b[si] > 127 ? 128 : 255;
  }
  const t = new THREE.DataTexture(out, W, W, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const darker = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

// ---------------------------------------------------------------- what is behind the shop windows
// Each shopfront tile has a little room painted behind its glass (shelves, a counter, people, lamps). Everything drawn with `inter`
// is marked in the alpha channel, so the shader can light those rooms from within after dark.
const rnd = (a) => a[(Math.random() * a.length) | 0];
const GOODS = ['#c8102e', '#e8c35a', '#2f6f6a', '#efe3c6', '#b5701c', '#3f6f9a', '#8fb04a', '#d98c8c'];
const BOTTLES = ['#b5701c', '#3f7a4a', '#cfe0dc', '#a3281f', '#6b4a22', '#e0c36a'];
const vgrad = (g, x, y, w, h, a0, a1) => { const k = g.createLinearGradient(0, y, 0, y + h); k.addColorStop(0, a0); k.addColorStop(1, a1); g.fillStyle = k; g.fillRect(x, y, w, h); };
const glowAt = (g, x, y, r, a = 0.5) => { const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, `rgba(255,218,150,${a})`); k.addColorStop(1, 'rgba(255,218,150,0)'); g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2); };
const circle = (x, y, r) => (g) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const rect = (x, y, w, h) => (g) => g.fillRect(x, y, w, h);
/** A person seen from the chest up behind a counter or a window: shirt, head and a hat. */
function person(inter, x, y, shirt, hat) {
  inter(shirt, (g) => { g.beginPath(); g.moveTo(x - 7, y + 14); g.quadraticCurveTo(x - 7, y + 1, x, y + 1); g.quadraticCurveTo(x + 7, y + 1, x + 7, y + 14); g.fill(); });
  inter(rnd(['#8a5a3a', '#6b4128', '#c79a72', '#4a2e1c']), circle(x, y - 3.5, 4));
  if (hat) inter(hat, (g) => { g.fillRect(x - 5.5, y - 6.2, 11, 1.4); g.fillRect(x - 3.2, y - 9.5, 6.4, 3.5); });
}
/** A pendant lamp: its cord, shade and bulb (the glow is added afterwards by `finishPane`). */
function pendant(inter, lights, x, top, y, shade) {
  inter('#17110c', rect(x - 0.4, top, 0.8, y - top - 2));
  if (shade) inter(shade, (g) => { g.beginPath(); g.moveTo(x - 5, y + 1); g.lineTo(x + 5, y + 1); g.lineTo(x + 1.8, y - 3.5); g.lineTo(x - 1.8, y - 3.5); g.closePath(); g.fill(); });
  inter('#fff2c2', circle(x, y + 1.2, 2.2));
  lights.push([x, y + 1]);
}
/** The shading that makes a painted room look like a room seen through glass: dark ceiling and floor, light pools, reflections. */
function finishPane(C, P, lights, clip) {
  C.save(); C.beginPath(); if (clip) clip(C); else C.rect(P.x, P.y, P.w, P.h); C.clip();
  vgrad(C, P.x, P.y, P.w, P.h * 0.4, 'rgba(0,0,0,.55)', 'rgba(0,0,0,0)');
  vgrad(C, P.x, P.y + P.h * 0.62, P.w, P.h * 0.38, 'rgba(0,0,0,0)', 'rgba(0,0,0,.4)');
  C.fillStyle = 'rgba(0,0,0,.18)'; C.fillRect(P.x, P.y, P.w, P.h);
  for (const [lx, ly] of lights) glowAt(C, lx, ly, 22, 0.4);
  C.fillStyle = 'rgba(255,255,255,.06)';
  for (const [dx, wd] of [[8, 9], [30, 5]]) { C.beginPath(); C.moveTo(P.x + dx, P.y + P.h); C.lineTo(P.x + dx + wd, P.y + P.h); C.lineTo(P.x + dx + wd + P.h * 0.45, P.y); C.lineTo(P.x + dx + P.h * 0.45, P.y); C.fill(); }
  C.restore();
}
/** Shelves of tins, boxes or bottles. */
function shelves(inter, x, y, w, rows, gap, goods, bottles) {
  for (let row = 0; row < rows; row++) {
    const sy = y + row * gap;
    inter('#2a2016', rect(x, sy, w, 1.4));
    for (let ix = x + 1; ix < x + w - 3;) {
      const iw = bottles ? 2.4 : 3 + Math.random() * 3, ih = bottles ? 6.5 : 4 + Math.random() * 4;
      if (bottles) { inter(rnd(goods), rect(ix, sy - ih, iw, ih)); inter('#1d1a14', rect(ix + 0.7, sy - ih - 2.4, 1, 2.4)); } else inter(rnd(goods), rect(ix, sy - ih, iw, ih));
      ix += iw + (bottles ? 0.9 : 0.6);
    }
  }
}
/** The three kinds of ground-floor room behind a wide shop window (x 10..118, y 50..100), with the door in the middle. */
function shopRoom(kind, inter, lights, P) {
  const { x, y, w, h } = P, fy = y + h * 0.7;
  if (kind === 'bodega') {
    inter('#6a5640', rect(x, y, w, fy - y)); inter('#2f2519', rect(x, fy, w, y + h - fy));
    shelves(inter, x + 2, y + 11, 40, 3, 11, GOODS); shelves(inter, x + 66, y + 11, 40, 3, 11, GOODS);
    person(inter, x + 24, y + 22, '#e4ded0', '#d6c08a');
    inter('#7a5234', rect(x + 2, y + 34, 46, 16)); inter('#a57a4c', rect(x + 2, y + 34, 46, 2));
    inter('#2b2b2b', rect(x + 8, y + 29, 7, 5)); inter('#d9d4c6', circle(x + 11.5, y + 29, 3)); // the scales
    inter('#a8845a', rect(x + 74, y + 36, 14, 14)); inter('#8a6a44', rect(x + 74, y + 41, 14, 1.2)); inter('#a8845a', rect(x + 90, y + 40, 12, 10));
    inter('#cdb88c', (g) => { g.beginPath(); g.ellipse(x + 100, y + 44, 7, 6, 0, 0, 7); g.fill(); });
    pendant(inter, lights, x + 30, y, y + 7); pendant(inter, lights, x + 86, y, y + 7);
  } else if (kind === 'bar') {
    inter('#3a2c27', rect(x, y, w, fy - y)); inter('#241b18', rect(x, fy, w, y + h - fy));
    inter('#8fa6a8', rect(x + 4, y + 8, 36, 14)); inter('#a9c0c0', (g) => { g.beginPath(); g.moveTo(x + 8, y + 22); g.lineTo(x + 20, y + 8); g.lineTo(x + 28, y + 8); g.lineTo(x + 16, y + 22); g.fill(); });
    shelves(inter, x + 4, y + 26, 40, 1, 0, BOTTLES, true); shelves(inter, x + 70, y + 14, 36, 2, 13, BOTTLES, true);
    person(inter, x + 30, y + 22, '#f1ede2', null);
    inter('#6b4228', rect(x, y + 33, 50, 17)); inter('#93603a', rect(x, y + 33, 50, 2.2));
    for (const sx of [x + 6, x + 22, x + 38]) { inter('#c8102e', rect(sx - 4, y + 29, 8, 2.4)); inter('#17110c', rect(sx - 0.5, y + 32, 1, 18)); } // stools
    for (const tx of [x + 74, x + 98]) { inter('#8a6a44', (g) => { g.beginPath(); g.ellipse(tx, y + 38, 8, 2.6, 0, 0, 7); g.fill(); }); inter('#17110c', rect(tx - 0.5, y + 38, 1, 11)); inter('#b0201c', rect(tx - 5, y + 34, 2, 2)); }
    person(inter, x + 76, y + 24, '#3f6f9a', '#e8dfc8');
    pendant(inter, lights, x + 28, y, y + 6, '#c8102e'); pendant(inter, lights, x + 78, y, y + 6, '#c8102e'); pendant(inter, lights, x + 100, y, y + 8, '#c8102e');
  } else { // barbería
    inter('#a9bfc2', rect(x, y, w, fy - y));
    for (let cx = x; cx < x + w; cx += 12) inter(Math.floor((cx - x) / 12) % 2 ? '#2a2a2a' : '#e9e4d6', rect(cx, fy, 12, 6)), inter(Math.floor((cx - x) / 12) % 2 ? '#e9e4d6' : '#2a2a2a', rect(cx, fy + 6, 12, 6));
    inter('#e9e4d6', rect(x, y + h - 8, w, 8));
    for (const mx of [x + 6, x + 72]) { inter('#6b4a22', rect(mx, y + 6, 30, 22)); inter('#b8cdd0', rect(mx + 2, y + 8, 26, 18)); inter('#d8e8e8', (g) => { g.beginPath(); g.moveTo(mx + 4, y + 26); g.lineTo(mx + 12, y + 8); g.lineTo(mx + 17, y + 8); g.lineTo(mx + 9, y + 26); g.fill(); }); }
    inter('#e9e4d6', rect(x + 5, y + 31, 34, 2.4)); for (let bx = x + 8; bx < x + 36; bx += 5) inter(rnd(['#3f6f9a', '#c8102e', '#e8c35a']), rect(bx, y + 27, 2.4, 4)); // jars on the shelf
    for (const cx of [x + 20, x + 88]) {
      person(inter, cx, y + 17, '#cfd3d4', null);       // the customer in the chair, caped
      inter('#a3281f', rect(cx - 9, y + 27, 18, 12)); inter('#7a1c15', rect(cx - 9, y + 27, 3, 20)); inter('#7a1c15', rect(cx + 6, y + 27, 3, 20)); inter('#bfc2c2', rect(cx - 1.5, y + 39, 3, 9));
    }
    person(inter, x + 54, y + 20, '#f4f0e6', '#2a2a2a');  // the barber at his post
    pendant(inter, lights, x + 36, y, y + 6); pendant(inter, lights, x + 78, y, y + 6);
  }
}
/** The awning shopfront: wide window either side of a door, a stall riser under it. */
function awningShop(kind) {
  return facade((C, det, S, inter) => {
    const P = { x: 10, y: 50, w: 108, h: 50 }, lights = [];
    det('#d9d4c6', rect(6, 44, 116, 70));
    det('#1f2629', rect(10, 48, 108, 62));
    shopRoom(kind, inter, lights, P);
    finishPane(C, P, lights);
    det('#3b2a1c', rect(10, 48, 108, 2.4)); det('#4a3a2a', rect(10, 100, 108, 10)); det('#2f2218', rect(10, 100, 108, 1.2));
    for (const gx of [32, 98]) det('#3b2a1c', rect(gx - 0.8, 50, 1.6, 50));
    det('#3b2a1c', rect(54, 52, 22, 62));
    const D = { x: 58, y: 56, w: 14, h: 30 }, dl = [];
    inter('#8a6a44', rect(D.x, D.y, D.w, D.h)); inter('#5b4a35', rect(D.x, D.y + 14, D.w, D.h - 14)); inter('#e8c35a', circle(D.x + 7, D.y + 17, 2.2)); dl.push([D.x + 7, D.y + 17]);
    finishPane(C, D, dl);
    det('#241810', rect(D.x + D.w / 2 - 0.6, D.y, 1.2, D.h)); det('#241810', rect(D.x, D.y + 14, D.w, 1.2));
    const awn = Math.random() < 0.5 ? '#c8102e' : '#2f6f6a';
    for (let i = 0; i < 8; i++) det(i % 2 ? awn : '#efe3c6', (g) => { g.fillRect(i * 16, 22, 16, 18); g.fillRect(i * 16 + 2, 40, 12, 4); });
    det('#cfc5b0', rect(0, 114, 128, 14));
  }, 256);
}
/** The arched shopfront: a lit fanlight over a double door whose upper panels are glazed. */
function archShop(kind) {
  return facade((C, det, S, inter) => {
    det('#cfc5b0', rect(0, 114, 128, 14));
    det('#e5dbc4', (g) => { g.fillRect(24, 52, 80, 62); g.beginPath(); g.arc(64, 52, 40, Math.PI, 0); g.fill(); });
    // the fanlight over the door
    const arch = (g) => { g.moveTo(32, 54); g.arc(64, 54, 32, Math.PI, 0); g.closePath(); };
    det('#1d2427', (g) => { g.beginPath(); arch(g); g.fill(); });
    const lights = [], P = { x: 32, y: 22, w: 64, h: 32 };
    const wall = kind === 'green' ? '#40604a' : '#7a5a36';
    inter(wall, (g) => { g.beginPath(); arch(g); g.fill(); });
    if (kind === 'green') {
      for (const [fx, fy] of [[40, 40], [82, 42]]) { inter('#c9a24c', rect(fx, fy, 9, 7)); inter('#6d8f9a', rect(fx + 1, fy + 1, 7, 5)); }
      for (const lx of [56, 72]) pendant(inter, lights, lx, 24, 34);
    } else {
      shelves(inter, 38, 52, 52, 1, 0, BOTTLES, true);
      for (const lx of [53, 75]) pendant(inter, lights, lx, 24, 36, '#c8102e');
    }
    finishPane(C, P, lights, (g) => { arch(g); });
    det('#e5dbc4', (g) => { for (const x of [47, 63, 79]) g.fillRect(x, 24, 2, 30); });
    det('#5e3f27', rect(32, 54, 64, 60));
    // the glazed upper panels of the door leaves: a glimpse of the shop
    for (const gx of [36, 68]) {
      const G = { x: gx, y: 58, w: 24, h: 26 }, gl = [];
      inter(kind === 'green' ? '#4a6a52' : '#8a6a44', rect(G.x, G.y, G.w, G.h));
      inter('#2b2118', rect(G.x, G.y + 18, G.w, 8));
      if (kind === 'green') { inter('#c9a24c', rect(G.x + 4, G.y + 5, 8, 6)); person(inter, G.x + 17, G.y + 15, '#e4ded0', '#d6c08a'); } else { shelves(inter, G.x + 1, G.y + 12, 22, 1, 0, GOODS); person(inter, G.x + 12, G.y + 19, '#3f6f9a', null); }
      inter('#fff2c2', circle(G.x + 5, G.y + 3, 1.8)); gl.push([G.x + 5, G.y + 3]);
      finishPane(C, G, gl);
      det('#3f2919', (g) => { g.fillRect(G.x + G.w / 2 - 0.6, G.y, 1.2, G.h); g.fillRect(G.x, G.y + 12, G.w, 1.2); g.fillRect(G.x - 1.5, G.y - 1.5, G.w + 3, 1.5); g.fillRect(G.x - 1.5, G.y + G.h, G.w + 3, 1.5); g.fillRect(G.x - 1.5, G.y, 1.5, G.h); g.fillRect(G.x + G.w, G.y, 1.5, G.h); });
    }
    det('#3f2919', (g) => { g.fillRect(63, 54, 2, 60); for (const [x, y] of [[36, 90], [68, 90]]) { g.fillRect(x, y, 24, 1.5); g.fillRect(x, y + 20, 24, 1.5); g.fillRect(x, y, 1.5, 20); g.fillRect(x + 23, y, 1.5, 20); } });
  }, 256);
}
/** The hotel or office lobby: a long glass front onto a hall with a desk, plants and lamps. */
function lobbyShop(kind) {
  return facade((C, det, S, inter) => {
    const P = { x: 18, y: 33, w: 92, h: 79 }, lights = [], fy = 82;
    det('#1f2629', rect(18, 30, 92, 84));
    inter(kind === 'hall' ? '#b7a98c' : '#8aa09a', rect(P.x, P.y, P.w, fy - P.y)); inter('#7d776b', rect(P.x, fy, P.w, P.y + P.h - fy));
    for (let x = P.x; x < P.x + P.w; x += 11) inter('#a29c8e', rect(x, fy + 14, 5.5, 5.5)), inter('#a29c8e', rect(x + 5.5, fy + 19.5, 5.5, 5.5));
    inter('#6b4a22', rect(P.x + 30, 60, 32, 24)); inter('#93603a', rect(P.x + 30, 60, 32, 2.4)); inter('#e9e4d6', rect(P.x + 34, 54, 24, 4)); // reception desk and a sign
    person(inter, P.x + 46, 50, kind === 'hall' ? '#2a3a5a' : '#e4ded0', null);
    for (const px of [P.x + 6, P.x + 78]) { inter('#6b4a22', rect(px, 78, 9, 8)); for (const [a, b, r] of [[-3, 70, 5], [4, 66, 6], [1, 72, 5]]) inter('#2f6f3a', (g) => { g.beginPath(); g.ellipse(px + 4.5 + a, b, r, 8, 0, 0, 7); g.fill(); }); }
    pendant(inter, lights, P.x + 22, P.y, 46, '#e8c35a'); pendant(inter, lights, P.x + 70, P.y, 46, '#e8c35a'); pendant(inter, lights, P.x + 46, P.y, 38);
    finishPane(C, P, lights);
    det('#c9c6bd', (g) => { for (const x of [18, 41, 64, 87, 108]) g.fillRect(x, 30, 2.5, 84); g.fillRect(18, 30, 92, 3); g.fillRect(18, 88, 92, 1.5); });
    det('#bdb6a6', rect(0, 114, 128, 14));
  }, 256);
}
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
  // the shopfronts come in several kinds (what is behind the glass differs); a building picks one by where it stands
  TEX.shopArch = archShop('warm'); TEX.shopArch2 = archShop('green');
  TEX.shopAwning = awningShop('bodega'); TEX.shopAwning2 = awningShop('bar'); TEX.shopAwning3 = awningShop('barber');
  TEX.lobby = lobbyShop('hall'); TEX.lobby2 = lobbyShop('office');
}
const SHOP_KINDS = { shopArch: ['shopArch', 'shopArch2'], shopAwning: ['shopAwning', 'shopAwning2', 'shopAwning3'], lobby: ['lobby', 'lobby2'] };
/** Which kind of shopfront the building at (x, z) has: the same every time, whatever the order things are built in. */
function shopKind(gr, x, z) {
  const list = SHOP_KINDS[gr]; if (!list) return gr;
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return list[Math.floor((s - Math.floor(s)) * list.length)];
}
/** 0 by day, 1 at night: the day/night clock drives it, and the facades light some of their windows with it. */
export const NIGHT = { value: 0 };
const WEAR = { value: null }; // the weathering noise (surfaces.js), shared by every facade
/** Height of a facade texel for its relief: the rooms behind shop glass sit deep, everything else by brightness (dark openings sink). */
const facadeHeight = (r, g, b, a) => (a === 40 ? 0.08 : r * 0.2126 + g * 0.7152 + b * 0.0722);
/** A facade material. `ground`: a ground-floor kind (shops, lobbies): its tiles are one storey from the pavement up, so it gets splash grime at the foot. */
function tinted(map, ground = false) {
  const { normalMap } = surfaceMaps(map, { normal: 2.5, base: 128, soften: 1, height: facadeHeight });
  WEAR.value ??= wearTexture();
  const m = new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: 0.92 });
  if (ground) m.defines = { FACADE_GROUND: '' };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = NIGHT; sh.uniforms.uWear = WEAR;
    sh.fragmentShader = 'uniform float uNight;\nuniform sampler2D uWear;\n' + sh.fragmentShader
      // the glass is found from a blurred copy of the texture (a mip level): dark, and no speckle to make the panes flicker
      .replace('#include <map_fragment>', `vec4 fTex = texture2D( map, vMapUv ); diffuseColor.rgb *= fTex.rgb;
        float fLum = dot( textureLod( map, vMapUv, 2.0 ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) );`)
      // alpha: 1 wall (tinted), 0.5 detail, 0.16 the room behind a shop window (see facade())
      .replace('#include <color_fragment>', `float fMask = smoothstep( 0.62, 0.9, fTex.a );
        float fRoom = 1.0 - smoothstep( 0.2, 0.4, fTex.a );
        float fGlass = ( 1.0 - smoothstep( 0.022, 0.05, fLum ) ) * ( 1.0 - fRoom ) * ( 1.0 - fMask );
        diffuseColor.rgb = mix( fTex.rgb, diffuseColor.rgb * vColor, fMask );
        // weathering, on the street faces only (roofs and blank sides have a single texture coordinate, so no derivative): blotches of grime over
        // a few bays and floors, rain streaks, splash grime at the foot of the shops, and bare grey plaster where the paint has peeled off
        vec2 fd = fwidth( vMapUv );
        float fFace = step( 1e-6, fd.x + fd.y );
        vec3 fW = texture2D( uWear, vMapUv * vec2( 0.31, 0.137 ) ).rgb;
        float fStreak = texture2D( uWear, vMapUv * vec2( 1.73, 0.19 ) ).g;
        float fDirt = smoothstep( 0.45, 0.95, fW.r ) * 0.22 + smoothstep( 0.55, 1.0, fStreak ) * 0.16;
        #ifdef FACADE_GROUND
          fDirt += ( 1.0 - smoothstep( 0.0, 0.3, fract( vMapUv.y ) ) ) * 0.25;
        #endif
        fDirt *= fFace;
        // peeling: small ragged patches (about half a metre), mostly inside the dirty blotches, with a dark rim of lifted paint round them
        float fP = texture2D( uWear, vMapUv * vec2( 0.83, 0.71 ) ).b * 0.65 + fW.r * 0.45;
        float fPeel = smoothstep( 0.86, 0.88, fP ) * fMask * fFace;
        diffuseColor.rgb *= 1.0 - smoothstep( 0.8, 0.86, fP ) * ( 1.0 - fPeel ) * 0.18 * fMask * fFace;
        diffuseColor.rgb = mix( diffuseColor.rgb, fTex.rgb * vec3( 0.6, 0.57, 0.52 ), fPeel );
        diffuseColor.rgb *= 1.0 - fDirt * ( 0.45 + 0.55 * fMask ) * ( 1.0 - fGlass );`)
      // plaster matt, painted wood and iron satin, glass smooth (it mirrors the sky); the shop rooms are seen through glass too
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix( 0.6, roughness, fMask );
        roughnessFactor = mix( roughnessFactor, 0.05, max( fGlass, fRoom * 0.9 ) );
        roughnessFactor = min( 1.0, roughnessFactor + fDirt * 0.15 * ( 1.0 - fGlass ) );`)
      // at night some rooms have the light on. Which tiles is a hash of the tile alone: the building's own offset in the texture coordinates
      // makes every wall different, and nothing that varies smoothly (vertex colour, position) goes into it, so it cannot turn into static
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if ( fMask < 0.5 ) {
          vec2 tileId = floor( vMapUv + 0.0005 );
          float lit = fract( sin( dot( tileId, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
          float warm = fract( lit * 7.13 );
          // the rooms behind the shop windows: a little light by day, and most of the shops are lit after dark
          float shopLit = lit < 0.82 ? 1.0 : 0.0;
          totalEmissiveRadiance += fRoom * fTex.rgb * ( 0.08 + uNight * shopLit * 1.25 );
          if ( uNight > 0.01 && lit < 0.34 ) totalEmissiveRadiance += fGlass * uNight * mix( vec3( 1.0, 0.62, 0.28 ), vec3( 1.0, 0.86, 0.55 ), warm ) * 1.1;
        }`);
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
/** A shop sign with neon tubes round its border and letters (the letters are painted in the tube's colour by day), lit after dark by NIGHT. */
function neonSign(text, bg, tube, w = 512, h = 160) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.strokeStyle = tube; g.shadowColor = tube; g.shadowBlur = 12; g.lineWidth = 5; g.strokeRect(10, 10, w - 20, h - 20);
  g.font = `700 ${Math.round(h * 0.5)}px Oswald, Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 4; g.strokeText(text, w / 2, h / 2 + 4);
  const glow = new THREE.CanvasTexture(c); glow.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: signTex(text, bg, tube, w, h), emissive: '#ffffff', emissiveMap: glow, emissiveIntensity: 6, roughness: 0.4, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = NIGHT;
    sh.fragmentShader = 'uniform float uNight;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= 0.04 + uNight;');
  };
  return m;
}

// ---------------------------------------------------------------- geometry helpers
const FACE_BIT = [1, 2, 0, 0, 4, 8]; // +x, -x, +y, -y, +z, -z
/** A whole number of tiles to shift a wall's texture by (invisible, the tiles repeat), so that every wall and floor numbers its tiles differently:
 *  the shader decides from the tile number which windows are lit at night. */
function tileShift(a, b, c) {
  const h = (s) => { const v = Math.sin(s) * 43758.5453; return Math.floor((v - Math.floor(v)) * 97); };
  return [h(a * 12.9898 + b * 78.233 + c * 37.719), h(a * 93.989 + b * 67.345 + c * 11.135)];
}
/** Box with per-face colour (walls / blank sides / roof) and UVs: 'flat', 'tile' (top) or 'facade' (bays × floors on `faces`). */
function box(x0, z0, x1, z1, y0, y1, color, o = {}) {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const uv = g.attributes.uv, faces = o.faces ?? 15;
  const wall = new THREE.Color(color), side = new THREE.Color(o.side || color), roof = new THREE.Color(o.roof || color);
  const arr = new Float32Array(72), pos = g.attributes.position, cy = (y0 + y1) / 2;
  for (let f = 0; f < 6; f++) {
    const facadeFace = o.uv === 'facade' && FACE_BIT[f] && faces & FACE_BIT[f];
    const col = f === 2 ? roof : o.uv === 'facade' && !facadeFace && f !== 3 ? side : wall;
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k, ao = o.ao && f !== 2 && f !== 3 && pos.getY(i) < cy ? o.ao : 1;
      arr[i * 3] = col.r * ao; arr[i * 3 + 1] = col.g * ao; arr[i * 3 + 2] = col.b * ao;
      if (facadeFace) {
        const span = f < 2 ? d : w, [ou, ov] = tileShift(x0 + f * 1.7, z0, y0);
        uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(span / BAY)) + ou, uv.getY(i) * Math.max(1, Math.round(h / o.fh)) + ov);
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

function centroid(pts) { let x = 0, z = 0; for (const p of pts) { x += p[0]; z += p[1]; } return [x / pts.length, z / pts.length]; }
/** Grow a convex polygon outward by d (mitred corners). */
function offsetPoly(pts, d) {
  const n = pts.length, [cx, cz] = centroid(pts);
  const nrm = pts.map((p, i) => {
    const q = pts[(i + 1) % n]; let nx = q[1] - p[1], nz = -(q[0] - p[0]); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    if (nx * ((p[0] + q[0]) / 2 - cx) + nz * ((p[1] + q[1]) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
    return [nx, nz];
  });
  return pts.map((p, i) => { const a = nrm[(i - 1 + n) % n], b = nrm[i], k = d / (1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k]; });
}
/** Extruded footprint: side walls (facade UVs on chosen edges, AO at the base) and a triangulated roof cap. */
function prism(pts, y0, y1, color, o = {}) {
  const pos = [], nor = [], uv = [], col = [], n = pts.length, h = y1 - y0, [cx, cz] = centroid(pts);
  const wall = new THREE.Color(color), side = new THREE.Color(o.side || color), roof = new THREE.Color(o.roof || color), ao = o.ao ?? 1;
  const push = (x, y, z, nx, ny, nz, u, v, c, k = 1) => { pos.push(x, y, z); nor.push(nx, ny, nz); uv.push(u, v); col.push(c.r * k, c.g * k, c.b * k); };
  for (let i = 0; i < n; i++) {
    let a = pts[i], b = pts[(i + 1) % n];
    const ex = b[0] - a[0], ez = b[1] - a[1], len = Math.hypot(ex, ez);
    if (len < 1e-3) continue;
    let nx = ez / len, nz = -ex / len;
    if (nx * ((a[0] + b[0]) / 2 - cx) + nz * ((a[1] + b[1]) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
    if (nx * -ez + nz * ex < 0) [a, b] = [b, a];                       // keep triangles front-facing outward
    const fac = o.uv === 'facade' && o.facade ? o.facade(a, b) : false;
    const U = Math.max(1, Math.round(len / BAY)), V = Math.max(1, Math.round(h / (o.fh || 3.6)));
    const c = o.uv === 'facade' && !fac ? side : wall;
    const [ou, ov] = tileShift(a[0] + b[0], a[1] + b[1], y0);
    const P = [[a, y0, 0, 0, ao], [b, y0, U, 0, ao], [b, y1, U, V, 1], [a, y1, 0, V, 1]];
    for (const q of [0, 1, 2, 0, 2, 3]) { const [pt, y, u, v, k] = P[q]; push(pt[0], y, pt[1], nx, 0, nz, fac ? u + ou : 0.02, fac ? v + ov : 0.97, c, k); }
  }
  for (let [i0, i1, i2] of THREE.ShapeUtils.triangulateShape(pts.map((q) => new THREE.Vector2(q[0], q[1])), [])) {
    const A = pts[i0], B = pts[i1], C = pts[i2];
    if ((B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]) < 0) [i1, i2] = [i2, i1];
    for (const i of [i0, i1, i2]) push(pts[i][0], y1, pts[i][1], 0, 1, 0, 0.02, 0.97, roof);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
const rotRect = (cx, cz, w, d, a) => { const c = Math.cos(a), s = Math.sin(a); return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, z]) => [cx + x * c - z * s, cz + x * s + z * c]); };
/** Rectangle with chamfered corners (Havana's "ochavas"). */
function chamfer(x0, z0, x1, z1, k, c = 2.2) {
  const p = [];
  if (k.nw) p.push([x0, z0 + c], [x0 + c, z0]); else p.push([x0, z0]);
  if (k.ne) p.push([x1 - c, z0], [x1, z0 + c]); else p.push([x1, z0]);
  if (k.se) p.push([x1, z1 - c], [x1 - c, z1]); else p.push([x1, z1]);
  if (k.sw) p.push([x0 + c, z1], [x0, z1 - c]); else p.push([x0, z1]);
  return p;
}
function gradTex(radial) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = radial ? g.createRadialGradient(32, 32, 0, 32, 32, 32) : g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, '#fff'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function muralTex(lines) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 640; const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  lines.forEach((l, i) => {
    g.font = `700 ${i === lines.length - 1 ? 150 : 110}px Oswald, Impact, sans-serif`;
    const y = 150 + i * 170;
    g.lineWidth = 16; g.strokeStyle = '#1c1c1a'; g.strokeText(l, 512, y);
    g.lineWidth = 6; g.strokeStyle = '#4a4a46'; g.strokeText(l, 512, y);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function billboardTex(text, bg, fg) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 400; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 400);
  g.fillStyle = fg; g.globalAlpha = 0.12; for (let i = 0; i < 24; i++) g.fillRect(i * 46, 0, 20, 400); g.globalAlpha = 1;
  g.strokeStyle = fg; g.lineWidth = 12; g.strokeRect(18, 18, 988, 364);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = 140; g.font = `700 ${size}px Oswald, Impact, sans-serif`;
  while (g.measureText(text).width > 900 && size > 40) { size -= 6; g.font = `700 ${size}px Oswald, Impact, sans-serif`; }
  g.fillText(text, 512, 210);
  g.font = '700 46px Oswald, sans-serif'; g.fillText('★  1970  ★', 512, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------------------------------------------------------------- build
export function buildCity(scene, grid, graph, layout, opts = {}) {
  const r = rng(1970);
  buildTextures();
  const blocks = layout.blocks;
  const walls = Object.fromEntries(Object.keys(TEX).map((k) => [k, []]));
  const plain = [], paved = [], grass = [];
  const inst = { tree: [], palm: [], flam: [], royal: [], lamp: [], tank: [], white: [], yellow: [], crate: [], column: [], gutter: [], patch: [], manhole: [], tlight: [],
    ao: [], cloth: [], pole: [], bench: [], rock: [] };
  const wires = [], extras = [];
  const buildings = [], labels = [], trees = [], signs = [];
  const sidewalks = new Grid(24);

  let F = null; // the frame (centre and turn) of the block being built: its code works in local coordinates
  const collide = (x0, z0, x1, z1, h, small = false) => {
    if (!F) return grid.add({ x0, z0, x1, z1, h, small });
    const [cx, cz] = toWorld(F, (x0 + x1) / 2, (z0 + z1) / 2);
    return grid.add({ cx, cz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, a: F.a, h, small });
  };
  const solid = (x0, z0, x1, z1, y0, y1, color, hit = true) => { plain.push(box(x0, z0, x1, z1, y0, y1, color)); if (hit) collide(x0, z0, x1, z1, y1); };

  // dark gradient strips on the pavement along street-facing walls (cheap ambient occlusion)
  const aoStrip = (x0, z0, x1, z1, faces, w = 1.4) => {
    if (faces & 4) inst.ao.push([(x0 + x1) / 2, z1 + w / 2, x1 - x0, w, 0]);
    if (faces & 8) inst.ao.push([(x0 + x1) / 2, z0 - w / 2, x1 - x0, w, Math.PI]);
    if (faces & 2) inst.ao.push([x0 - w / 2, (z0 + z1) / 2, z1 - z0, w, -Math.PI / 2]);
    if (faces & 1) inst.ao.push([x1 + w / 2, (z0 + z1) / 2, z1 - z0, w, Math.PI / 2]);
  };
  const edgeFacade = (faces, x0, z0, x1, z1) => (a, b) => {
    const e = 0.01;
    if (Math.abs(a[1] - b[1]) < e) return Math.abs(a[1] - z0) < e ? !!(faces & 8) : Math.abs(a[1] - z1) < e ? !!(faces & 4) : false;
    if (Math.abs(a[0] - b[0]) < e) return Math.abs(a[0] - x0) < e ? !!(faces & 2) : Math.abs(a[0] - x1) < e ? !!(faces & 1) : false;
    return true; // chamfers and angled walls are always street-facing
  };

  /** A building: ground floor (shopfront texture) + upper floors, party walls blank, optional arcade or footprint polygon. */
  const addB = (o) => {
    let { x0, z0, x1, z1 } = o;
    const { h, color, style, poly } = o, fh = FLOOR_H[style], faces = o.faces ?? 15;
    if (poly && x0 === undefined) { x0 = Math.min(...poly.map((q) => q[0])); x1 = Math.max(...poly.map((q) => q[0])); z0 = Math.min(...poly.map((q) => q[1])); z1 = Math.max(...poly.map((q) => q[1])); }
    const side = shade(color, 0.86), roof = o.roof || '#9b968c';
    const up = o.up || pick(r, UPPER[style]), gr = shopKind(o.ground || pick(r, GROUND[style]), x0, z0);
    let gz0 = z0, gz1 = z1;
    if (o.arcade === 's') gz1 = z1 - 2.4;
    if (o.arcade === 'n') gz0 = z0 + 2.4;
    const groundTop = Math.min(h, fh), floors = Math.round(h / fh);
    if (poly) {
      const facade = o.allFacade ? () => true : edgeFacade(faces, x0, z0, x1, z1);
      walls[gr].push(prism(poly, 0, groundTop, shade(color, 0.9), { uv: 'facade', fh: groundTop, facade, side, roof, ao: 0.62 }));
      if (h > fh + 0.5) walls[up].push(prism(poly, fh, h, color, { uv: 'facade', fh, facade, side, roof }));
      if (o.cornice !== false) plain.push(prism(offsetPoly(poly, 0.3), h - 0.15, h + 0.35, shade(color, 0.82)));
      if (o.bands) for (let f = 1; f < floors; f++) plain.push(prism(offsetPoly(poly, 0.12), f * fh - 0.1, f * fh + 0.08, shade(color, 0.9)));
    } else {
      walls[gr].push(box(x0, gz0, x1, gz1, 0, groundTop, shade(color, 0.9), { uv: 'facade', fh: groundTop, faces, side, roof, ao: 0.62 }));
      if (h > fh + 0.5) walls[up].push(box(x0, z0, x1, z1, fh, h, color, { uv: 'facade', fh, faces, side, roof }));
      else if (o.arcade) plain.push(box(x0, z0, x1, z1, groundTop - 0.4, groundTop, color));
      if (o.arcade) {
        const zc = o.arcade === 's' ? z1 - 0.35 : z0 + 0.35;
        for (let x = x0 + 0.5; x <= x1 - 0.4; x += Math.max(2.8, (x1 - x0 - 1) / Math.max(1, Math.round((x1 - x0 - 1) / 3.2)))) {
          inst.column.push([x, zc, fh]); collide(x - 0.25, zc - 0.25, x + 0.25, zc + 0.25, fh, true);
        }
      }
      if (o.cornice !== false) plain.push(box(x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, h - 0.15, h + 0.35, shade(color, 0.82)));
      if (o.bands) for (let f = 1; f < floors; f++) plain.push(box(x0 - 0.12, z0 - 0.12, x1 + 0.12, z1 + 0.12, f * fh - 0.1, f * fh + 0.08, shade(color, 0.9)));
      if (o.tileRoof) {
        const w = x1 - x0, d = z1 - z0;
        plain.push(colorize(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(w / Math.SQRT2 + 0.4, 2.2, d / Math.SQRT2 + 0.4).translate((x0 + x1) / 2, h + 0.35 + 1.1, (z0 + z1) / 2), '#b3593b'));
      } else if (o.parapet) {
        const p = 0.25, c = shade(color, 0.92);
        for (const [a, b, c2, d] of [[x0, z0, x1, z0 + p], [x0, z1 - p, x1, z1], [x0, z0, x0 + p, z1], [x1 - p, z0, x1, z1]]) plain.push(box(a, b, c2, d, h + 0.35, h + 1.1, c));
      }
    }
    if (o.aoStrip !== false) aoStrip(x0, gz0, x1, gz1, faces);
    collide(x0, gz0, x1, gz1, h + 0.4);
    buildings.push({ x0, z0, x1, z1, style, h, poly });
    return { fh };
  };
  const laundry = (x, y, z, alongX) => {
    if (r() > 0.12) return;
    for (let i = 0; i < 3 + ((r() * 2) | 0); i++) inst.cloth.push([x + (alongX ? (i - 1.5) * 0.7 : 0), y, z + (alongX ? 0 : (i - 1.5) * 0.7), alongX ? 0 : Math.PI / 2]);
  };
  const balconies = (x0, x1, zFace, out, floors, fh, color) => {
    if (x1 - x0 < 4.5) return;
    for (let f = 1; f < floors; f++) {
      const y = f * fh + 0.05, za = out > 0 ? zFace : zFace - 0.75, zb = out > 0 ? zFace + 0.75 : zFace;
      plain.push(box(x0 + 0.5, za, x1 - 0.5, zb, y, y + 0.16, shade(color, 0.78)));
      const zr = out > 0 ? zFace + 0.7 : zFace - 0.75;
      plain.push(box(x0 + 0.5, zr, x1 - 0.5, zr + 0.05, y + 0.16, y + 1.05, '#26231f'));
      laundry((x0 + x1) / 2, y + 0.65, zFace + out * 0.82, true);
    }
  };
  const balconiesX = (z0, z1, xFace, out, floors, fh, color) => {
    if (z1 - z0 < 4.5) return;
    for (let f = 1; f < floors; f++) {
      const y = f * fh + 0.05, xa = out > 0 ? xFace : xFace - 0.75, xb = out > 0 ? xFace + 0.75 : xFace;
      plain.push(box(xa, z0 + 0.5, xb, z1 - 0.5, y, y + 0.16, shade(color, 0.78)));
      const xr = out > 0 ? xFace + 0.7 : xFace - 0.75;
      plain.push(box(xr, z0 + 0.5, xr + 0.05, z1 - 0.5, y + 0.16, y + 1.05, '#26231f'));
      laundry(xFace + out * 0.82, y + 0.65, (z0 + z1) / 2, false);
    }
  };
  /** Timber props shoring up a crumbling facade. */
  const props = (a0, a1, face, out, axis) => {
    for (const t of [0.3, 0.7]) {
      const g = new THREE.BoxGeometry(0.22, 4.6, 0.22), along = a0 + (a1 - a0) * t;
      if (axis === 'z') g.rotateX(-out * 0.42).translate(along, 2.1, face + out * 0.95);
      else g.rotateZ(out * 0.42).translate(face + out * 0.95, 2.1, along);
      plain.push(colorize(g, '#6b5136'));
    }
  };
  const maybeSign = (x0, x1, zFace, out, fh) => {
    if (signs.length > 70 || r() > 0.08) return;
    signs.push({ x: (x0 + x1) / 2 + (r() - 0.5) * (x1 - x0 - 2), z: zFace + out * 0.9, y: fh - 0.7 });
  };
  const benchAt = (x, z, fx, fz, y = 0.16) => inst.bench.push([x, z, Math.atan2(-fx, -fz), y]);

  // -------------------------------------------------- blocks
  const buildBlock = (bl) => {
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
    const R = { x0: bl.x0 + SIDEWALK, z0: bl.z0 + SIDEWALK, x1: bl.x1 - SIDEWALK, z1: bl.z1 - SIDEWALK };
    const cx = (bl.x0 + bl.x1) / 2, cz = (bl.z0 + bl.z1) / 2;

    if (bl.kind === 'promenade') {
      for (let x = bl.x0 + 11; x < bl.x1; x += 22) { inst.lamp.push([x, bl.z1 - 0.7, 0]); collide(x - 0.15, bl.z1 - 0.85, x + 0.15, bl.z1 - 0.55, 5, true); }
      for (let x = bl.x0 + 4; x < bl.x1 - 2; x += 22) benchAt(x, SEAWALL_Z + 1.1, 0, -1);
      return;
    }
    if (bl.kind === 'park') {
      grass.push(box(R.x0 - 1, R.z0 - 1, R.x1 + 1, R.z1 + 1, 0.15, 0.2, '#ffffff', { uv: 'tile', tile: 6 }));
      paved.push(box(cx - 1.2, R.z0 - 1, cx + 1.2, R.z1 + 1, 0.15, 0.22, pave, { uv: 'tile' }));
      paved.push(box(R.x0 - 1, cz - 1.2, R.x1 + 1, cz + 1.2, 0.15, 0.22, pave, { uv: 'tile' }));
      solid(cx - 1.4, cz - 1.4, cx + 1.4, cz + 1.4, 0, 1.8, '#d8d0bd'); solid(cx - 0.4, cz - 0.4, cx + 0.4, cz + 0.4, 1.8, 3.6, '#6f6a5e');
      const armas = bl.id === 'vieja:6,1';
      if (armas) for (let t = 0; t <= 1; t += 0.25) for (const [x, z] of [[R.x0 + (R.x1 - R.x0) * t, R.z0 - 0.5], [R.x0 + (R.x1 - R.x0) * t, R.z1 + 0.5], [R.x0 - 0.5, R.z0 + (R.z1 - R.z0) * t], [R.x1 + 0.5, R.z0 + (R.z1 - R.z0) * t]]) if (t > 0 && t < 1 || x === R.x0 - 0.5) inst.royal.push([x, z, 0.9]);
      for (let t = 0; t < 12; t++) {
        const x = R.x0 + r() * (R.x1 - R.x0), z = R.z0 + r() * (R.z1 - R.z0);
        if (Math.abs(x - cx) < 2.5 || Math.abs(z - cz) < 2.5) continue;
        const k = r();
        (armas ? inst.royal : bl.style === 'vieja' ? (k < 0.5 ? inst.palm : inst.tree) : k < 0.3 ? inst.flam : k < 0.45 ? inst.royal : inst.tree).push([x, z, 0.9 + r() * 0.4]);
      }
      benchAt(cx + 5, cz - 1.9, 0, 1, 0.2); benchAt(cx - 5, cz + 1.9, 0, -1, 0.2); benchAt(cx - 1.9, cz - 5, 1, 0, 0.2); benchAt(cx + 1.9, cz + 5, -1, 0, 0.2);
      labels.push({ text: bl.id === 'vieja:0,10' ? 'PARQUE CENTRAL' : armas ? 'PLAZA DE ARMAS' : 'PARQUE', x: cx, z: cz, kind: 'poi' });
      return;
    }
    if (bl.kind === 'hospital' || bl.kind === 'gunshop' || bl.kind === 'cemetery' || bl.kind === 'university') return; // built by places.js and havana.js
    if (bl.kind === 'plaza') {
      if (bl.style === 'vieja') {
        plain.push(colorize(new THREE.CylinderGeometry(3, 3.2, 0.8, 16).translate(cx, 0.4, cz), '#d9cfb8'));
        plain.push(colorize(new THREE.CylinderGeometry(0.5, 0.7, 2.8, 8).translate(cx, 1.4, cz), '#cfc3a8'));
        collide(cx - 3, cz - 3, cx + 3, cz + 3, 0.9);
        for (const [x, z] of [[R.x0 + 1, R.z0 + 1], [R.x1 - 1, R.z0 + 1], [R.x0 + 1, R.z1 - 1], [R.x1 - 1, R.z1 - 1]]) inst.palm.push([x, z]);
        labels.push({ text: 'PLAZA VIEJA', x: cx, z: cz, kind: 'poi' });
      } else for (let i = 0; i < 4; i++) inst.palm.push([R.x0 + 2 + r() * (R.x1 - R.x0 - 4), R.z0 + 2 + r() * (R.z1 - R.z0 - 4)]);
      return;
    }
    if (bl.kind === 'monument') {
      solid(cx - 7, cz - 7, cx + 7, cz + 7, 0, 1.2, '#d8d0bd'); solid(cx - 4, cz - 4, cx + 4, cz + 4, 1.2, 3, '#cfc6b1');
      plain.push(colorize(new THREE.CylinderGeometry(0.9, 2.4, 46, 4).rotateY(Math.PI / 4).translate(cx, 26, cz), '#e4dccb'));
      labels.push({ text: 'PLAZA DE LA REVOLUCIÓN', x: cx + 20, z: cz + 20, kind: 'poi' });
      return;
    }
    if (bl.kind === 'tower') {
      addB({ x0: cx - 15, z0: cz - 18, x1: cx + 15, z1: cz + 18, h: 8, color: '#d9d2c2', style: 'vedado', ground: 'lobby', up: 'modern' });
      addB({ x0: cx - 11, z0: cz - 9, x1: cx + 11, z1: cz + 9, h: 72, color: '#ebe6da', style: 'vedado', ground: 'lobby', up: 'modern' });
      plain.push(box(cx - 8, cz - 9.2, cx + 8, cz - 9.1, 64, 70, '#c8102e'));
      labels.push({ text: 'HOTEL', x: cx, z: cz, kind: 'poi' });
      return;
    }
    if (bl.kind === 'warehouse') {
      addB({ x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, h: 10, color: '#a99d84', style: 'puerto' });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 2.5), new THREE.MeshStandardMaterial({ map: signTex('ALMACÉN Nº 7') }));
      m.position.set(R.x1 + 0.05, 7, cz); m.rotation.y = Math.PI / 2; scene.add(m);
      labels.push({ text: 'WAREHOUSE 7', x: cx, z: cz, kind: 'poi' });
      return;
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
      return;
    }
    if (bl.kind === 'cathedral') {
      const stone = '#cdb991';
      addB({ x0: R.x0 + 2, z0: R.z0, x1: R.x1 - 2, z1: R.z1 - 4, h: 16, color: stone, style: 'vieja', up: 'wood', ground: 'shopArch' });
      addB({ x0: R.x0, z0: R.z1 - 5, x1: R.x0 + 4.5, z1: R.z1, h: 26, color: stone, style: 'vieja', up: 'green', ground: 'shopArch' });
      addB({ x0: R.x1 - 4.5, z0: R.z1 - 5, x1: R.x1, z1: R.z1, h: 26, color: stone, style: 'vieja', up: 'green', ground: 'shopArch' });
      plain.push(box(R.x0 + 4.5, R.z1 - 1, R.x1 - 4.5, R.z1, 16, 20, shade(stone, 0.95)));
      for (const x of [R.x0 + 2.25, R.x1 - 2.25]) plain.push(colorize(new THREE.ConeGeometry(2.6, 5, 4).rotateY(Math.PI / 4).translate(x, 29, R.z1 - 2.5), shade(stone, 0.85)));
      labels.push({ text: 'CATEDRAL', x: cx, z: cz, kind: 'poi' });
      return;
    }

    if (bl.kind === 'nacional') {
      grass.push(box(R.x0, R.z0, R.x1, R.z1, 0.15, 0.2, '#ffffff', { uv: 'tile', tile: 6 }));
      const c = '#e8dcbd', mx = (R.x0 + R.x1) / 2, fz = cz - 3;
      addB({ x0: mx - 13, z0: fz, x1: mx + 13, z1: fz + 9, h: 24, color: c, style: 'habana', up: 'blue', ground: 'shopArch', bands: true, parapet: true });
      addB({ x0: mx - 13, z0: fz + 9, x1: mx - 6, z1: R.z1 - 1.5, h: 20, color: c, style: 'habana', up: 'blue', ground: 'shopArch', bands: true });
      addB({ x0: mx + 6, z0: fz + 9, x1: mx + 13, z1: R.z1 - 1.5, h: 20, color: c, style: 'habana', up: 'blue', ground: 'shopArch', bands: true });
      for (const tx of [mx - 11.5, mx + 7]) {
        addB({ x0: tx, z0: fz - 1, x1: tx + 4.5, z1: fz + 3.5, h: 32, color: shade(c, 0.97), style: 'habana', up: 'green', ground: 'shopArch', cornice: true, aoStrip: false });
        plain.push(colorize(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(4.5 / Math.SQRT2 + 0.5, 3.4, 4.5 / Math.SQRT2 + 0.5).translate(tx + 2.25, 32.35 + 1.7, fz + 1.25), '#b3593b'));
      }
      for (let x = R.x0 + 2; x <= R.x1 - 2; x += 5) inst.royal.push([x, R.z0 + 2, 1]);
      for (const x of [R.x0 + 2, R.x1 - 2]) for (let z = R.z0 + 7; z < R.z1 - 2; z += 6) inst.royal.push([x, z, 1]);
      labels.push({ text: 'HOTEL NACIONAL', x: cx, z: cz, kind: 'poi' });
      return;
    }
    if (bl.kind === 'focsa') {
      addB({ x0: cx - 16, z0: cz - 11, x1: cx + 16, z1: cz + 11, h: 6.6, color: '#d9d4c6', style: 'vedado', up: 'modern', ground: 'lobby', parapet: true });
      for (const [ox, a] of [[-5, 0.5], [5, -0.5]]) addB({ poly: rotRect(cx + ox, cz, 26, 9, a), h: 56, color: '#ebe7dd', style: 'vedado', up: 'modern', ground: 'lobby', allFacade: true, aoStrip: false });
      labels.push({ text: 'FOCSA', x: cx, z: cz + 14, kind: 'poi' });
      return;
    }
    if (bl.kind === 'ministry') {
      const x0 = R.x0 + 2, x1 = R.x0 + 13;
      addB({ x0, z0: R.z0 + 3, x1, z1: R.z1 - 3, h: 28, color: '#d8d3c6', style: 'vedado', up: 'modern', ground: 'lobby', parapet: true });
      const mural = new THREE.Mesh(new THREE.PlaneGeometry(29, 18), new THREE.MeshBasicMaterial({ map: muralTex(['HASTA LA', 'VICTORIA', 'SIEMPRE']), transparent: true, depthWrite: false }));
      mural.position.set(x0 - 0.08, 15.5, cz); mural.rotation.y = -Math.PI / 2; extras.push(mural);
      for (let z = R.z0 + 3; z < R.z1 - 2; z += 7) inst.royal.push([R.x1 - 3, z, 0.95]);
      labels.push({ text: 'MINISTERIO', x: cx, z: cz, kind: 'poi' });
      return;
    }
    if (bl.kind === 'teatro') {
      const c = '#ebe4d2', h = 19;
      addB({ x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, h, color: c, style: 'habana', up: 'green', ground: 'shopArch', bands: true, parapet: true });
      for (const [x, z] of [[R.x0, R.z0], [R.x1, R.z0], [R.x0, R.z1], [R.x1, R.z1]]) {
        plain.push(colorize(new THREE.CylinderGeometry(1.7, 1.7, 6, 14).translate(x, h + 3, z), c));
        plain.push(colorize(new THREE.SphereGeometry(1.9, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, h + 6, z), '#cfc8b6'));
        plain.push(colorize(new THREE.ConeGeometry(0.25, 2.2, 8).translate(x, h + 8.4, z), '#3a3a36'));
      }
      labels.push({ text: 'GRAN TEATRO', x: cx, z: cz, kind: 'poi' });
      return;
    }
    if (bl.kind === 'fuerza') {
      const stone = '#b9a47c', x0 = R.x0 + 1.2, x1 = R.x1 - 1.2, z0 = R.z0 + 1.2, z1 = R.z1 - 1.2, t = 1.6, h = 6;
      const moat = new THREE.Mesh(new THREE.PlaneGeometry(R.x1 - R.x0, R.z1 - R.z0).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2f6f6a', roughness: 0.3 }));
      moat.position.set(cx, 0.17, cz); extras.push(moat);
      for (const [a, b, c2, d] of [[x0, z0, x1, z0 + t], [x0, z1 - t, x1, z1], [x0, z0, x0 + t, z1], [x1 - t, z0, x1, z1]]) solid(a, b, c2, d, 0, h, stone);
      for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) solid(x - 1.8, z - 1.8, x + 1.8, z + 1.8, 0, h + 0.6, shade(stone, 0.95));
      paved.push(box(x0 + t, z0 + t, x1 - t, z1 - t, 0.15, 0.3, '#cdbf9f', { uv: 'tile' }));
      plain.push(colorize(new THREE.CylinderGeometry(1.5, 1.7, 14, 12).translate(x1 - 3, 7, z0 + 3), stone));
      plain.push(colorize(new THREE.ConeGeometry(1.8, 2.4, 12).translate(x1 - 3, 15.2, z0 + 3), '#8a3d2a'));
      labels.push({ text: 'REAL FUERZA', x: cx, z: cz, kind: 'poi' });
      return;
    }
    if (bl.kind === 'bacardi') {
      const c = '#d9a77a';
      addB({ x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, h: 17, color: c, style: 'centro', up: 'deco', ground: 'lobby', bands: true });
      addB({ x0: R.x0 + 2.5, z0: R.z0 + 2.5, x1: R.x1 - 2.5, z1: R.z1 - 2.5, h: 29, color: shade(c, 0.96), style: 'centro', up: 'deco', ground: 'lobby', aoStrip: false });
      addB({ x0: R.x0 + 4.5, z0: R.z0 + 4.5, x1: R.x1 - 4.5, z1: R.z1 - 4.5, h: 37, color: '#c98f62', style: 'centro', up: 'deco', ground: 'lobby', aoStrip: false });
      plain.push(colorize(new THREE.ConeGeometry(0.9, 4, 8).translate(cx, 39.4, cz), '#2f2b26'));
      labels.push({ text: 'EDIFICIO BACARDÍ', x: cx, z: cz, kind: 'poi' });
      return;
    }

    if (bl.style === 'vieja' || bl.style === 'centro' || bl.style === 'habana') {
      const st = bl.style, fh = FLOOR_H[st], W = R.x1 - R.x0, D = R.z1 - R.z0;
      const mn = st === 'vieja' ? 5 : st === 'habana' ? 5.5 : 7, mx = st === 'vieja' ? 9 : st === 'habana' ? 10 : 12;
      const chamf = st !== 'vieja';
      /** One lot. face = the main street side ('n','s','w','e'). */
      const lot = (x0, z0, x1, z1, faces, corner, face) => {
        let floors = st === 'vieja' ? 2 + ((r() * 3) | 0) : st === 'habana' ? 3 + ((r() * 3) | 0) : 2 + ((r() * 4) | 0);
        let color = pick(r, PAL[st]);
        const ruin = r() < 0.07;
        if (ruin) { floors = Math.max(2, floors - 1); color = '#' + new THREE.Color(color).lerp(new THREE.Color('#8a8072'), 0.55).multiplyScalar(0.8).getHexString(); }
        if (bl.low) floors = 1 + ((r() * 2) | 0); // a small town: one or two floors
        const anyCorner = corner.nw || corner.ne || corner.sw || corner.se;
        if (anyCorner && !ruin && st !== 'vieja' && r() < 0.5) floors++;           // corners often stand a floor taller
        const h = floors * fh + 0.6;
        let arcade = null;
        if (st !== 'vieja' && floors >= 2 && !ruin) { if (face === 's' && bl.rw.s >= 11) arcade = 's'; else if (face === 'n' && bl.rw.n >= 11 && r() < 0.7) arcade = 'n'; }
        const poly = chamf && anyCorner && !arcade && x1 - x0 > 5 && z1 - z0 > 5 ? chamfer(x0, z0, x1, z1, corner) : null;
        const tileRoof = !ruin && !poly && floors <= 2 && r() < (bl.low ? 0.92 : 0.35);
        addB({ x0, z0, x1, z1, h, color, style: st, faces, arcade, tileRoof, poly, parapet: !ruin && !tileRoof && r() < 0.6, cornice: !ruin, bands: !ruin && floors >= 2 });
        const out = face === 's' || face === 'e' ? 1 : -1;
        if (face === 'n' || face === 's') {
          const zf = face === 's' ? z1 : z0;
          if (floors >= 2 && arcade !== face && r() < 0.55) balconies(x0, x1, zf, out, floors, fh, color);
          if (!arcade) maybeSign(x0, x1, zf, out, fh);
          if (ruin) props(x0, x1, zf, out, 'z');
        } else {
          const xf = face === 'e' ? x1 : x0;
          if (floors >= 2 && r() < 0.5) balconiesX(z0, z1, xf, out, floors, fh, color);
          if (ruin) props(z0, z1, xf, out, 'x');
        }
        if (!tileRoof && !ruin) {
          if (r() < 0.45) inst.tank.push([x0 + 1.2 + r() * Math.max(0.1, x1 - x0 - 2.4), h + 0.35, z0 + 1.2 + r() * Math.max(0.1, z1 - z0 - 2.4)]);
          if (floors >= 3 && r() < 0.3 && x1 - x0 > 5 && z1 - z0 > 4) { const hx = x0 + 1 + r() * (x1 - x0 - 4); plain.push(box(hx, z0 + 1, hx + 2.6, z0 + 3.4, h + 0.35, h + 2.8, shade(color, 0.8))); }
        }
      };
      if (W >= 13 && D >= 13) {
        // perimeter block around an inner patio
        let dN = 4.8 + r() * 1.6, dS = 4.8 + r() * 1.6, dW = 4.2 + r() * 1.2, dE = 4.2 + r() * 1.2;
        if (D - dN - dS < 2.5) dN = dS = (D - 2.5) / 2;
        if (W - dW - dE < 2.5) dW = dE = (W - 2.5) / 2;
        for (const [za, zb, north] of [[R.z0, R.z0 + dN, true], [R.z1 - dS, R.z1, false]]) {
          const c = cuts(r, R.x0, R.x1, mn, mx);
          for (let i = 0; i < c.length - 1; i++) {
            const first = i === 0, last = i === c.length - 2;
            lot(c[i], za, c[i + 1], zb, (last ? 1 : 0) | (first ? 2 : 0) | (north ? 8 : 4), { nw: north && first, ne: north && last, sw: !north && first, se: !north && last }, north ? 'n' : 's');
          }
        }
        for (const [xa, xb, west] of [[R.x0, R.x0 + dW, true], [R.x1 - dE, R.x1, false]]) {
          const c = cuts(r, R.z0 + dN, R.z1 - dS, mn, mx);
          for (let i = 0; i < c.length - 1; i++) lot(xa, c[i], xb, c[i + 1], west ? 2 : 1, {}, west ? 'w' : 'e');
        }
        if (r() < 0.4) inst.tree.push([(R.x0 + dW + R.x1 - dE) / 2, (R.z0 + dN + R.z1 - dS) / 2, 0.7]);
      } else {
        const zc = D > 14 ? R.z0 + D / 2 + (r() - 0.5) * 2 : R.z1;
        const rows = D > 14 ? [[R.z0, zc], [zc, R.z1]] : [[R.z0, R.z1]];
        for (const [za, zb] of rows) {
          const c = cuts(r, R.x0, R.x1, mn, mx);
          for (let i = 0; i < c.length - 1; i++) {
            const north = za === R.z0, south = zb === R.z1, first = i === 0, last = i === c.length - 2;
            const faces = (last ? 1 : 0) | (first ? 2 : 0) | (south ? 4 : 0) | (north ? 8 : 0);
            lot(c[i], za, c[i + 1], zb, faces, { nw: north && first, ne: north && last, sw: south && first, se: south && last }, south ? 's' : 'n');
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
  };

  // Every block is built in its own local frame (origin at its centre, axes along its streets); then everything
  // it made is turned and moved into place, so a block can face any way.
  const MATRIX = new THREE.Matrix4();
  const lens = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.length]));
  const rot = { lamp: 2, ao: 4, bench: 2, cloth: 3 }; // instance records whose angle is at this index
  for (const b of blocks) {
    F = b;
    const snap = { plain: plain.length, paved: paved.length, grass: grass.length, walls: lens(walls), inst: lens(inst), buildings: buildings.length, labels: labels.length, signs: signs.length, extras: extras.length, scene: scene.children.length };
    buildBlock({ ...b, x0: -b.hw, x1: b.hw, z0: -b.hd, z1: b.hd });
    MATRIX.makeRotationY(b.a).setPosition(b.cx, 0, b.cz);
    for (const g of plain.slice(snap.plain)) g.applyMatrix4(MATRIX);
    for (const g of paved.slice(snap.paved)) g.applyMatrix4(MATRIX);
    for (const g of grass.slice(snap.grass)) g.applyMatrix4(MATRIX);
    for (const [k, list] of Object.entries(walls)) for (const g of list.slice(snap.walls[k])) g.applyMatrix4(MATRIX);
    for (const [k, list] of Object.entries(inst)) for (const e of list.slice(snap.inst[k])) {
      const iz = k === 'tank' ? 2 : k === 'cloth' ? 2 : 1;
      const [x, z] = toWorld(b, e[0], e[iz]); e[0] = x; e[iz] = z;
      if (k in rot) e[rot[k]] += b.a; else if (k === 'gutter') e[4] = b.a;
    }
    for (const e of buildings.slice(snap.buildings)) {
      const poly = (e.poly || [[e.x0, e.z0], [e.x1, e.z0], [e.x1, e.z1], [e.x0, e.z1]]).map(([x, z]) => toWorld(b, x, z));
      e.poly = poly; e.x0 = Math.min(...poly.map((p) => p[0])); e.x1 = Math.max(...poly.map((p) => p[0])); e.z0 = Math.min(...poly.map((p) => p[1])); e.z1 = Math.max(...poly.map((p) => p[1]));
    }
    for (const e of labels.slice(snap.labels)) { const [x, z] = toWorld(b, e.x, e.z); e.x = x; e.z = z; }
    for (const e of signs.slice(snap.signs)) { const [x, z] = toWorld(b, e.x, e.z); e.x = x; e.z = z; e.a = b.a; }
    for (const o of extras.slice(snap.extras)) o.applyMatrix4(MATRIX);
    for (const o of scene.children.slice(snap.scene)) o.applyMatrix4(MATRIX);
    if (b.style !== 'puerto') sidewalks.add({ cx: b.cx, cz: b.cz, hx: b.hw, hz: b.hd, a: b.a, h: 0 });
  }
  F = null;

  // -------------------------------------------------- roads: markings, lamps, trees, Prado median, patches, lights
  const N = graph.nodes;
  const horizEdge = (a, b) => Math.abs(N[a].z - N[b].z) < 0.5;
  const crossW = (id, horiz) => { let w = 0; for (const e of N[id].adj) if (horizEdge(id, e.to) !== horiz) w = Math.max(w, e.w); return w; };
  const lampAt = (x, z, toX, toZ) => { inst.lamp.push([x, z, Math.atan2(toX, toZ)]); collide(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 5, true); };
  const inVieja = (x, z) => x > 79 && x < 290 && z > -231 && z < 52;
  const wire = (p, q, ya, yb, sag) => {
    const n = 8; let last = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, pt = [p[0] + (q[0] - p[0]) * t, ya + (yb - ya) * t - sag * 4 * t * (1 - t), p[1] + (q[1] - p[1]) * t];
      if (last) wires.push(...last, ...pt);
      last = pt;
    }
  };
  const SLOGANS = [['¡LOS DIEZ MILLONES VAN!', '#c8102e', '#efe3c6'], ['¡VENCEREMOS!', '#efe3c6', '#c8102e'], ['PATRIA O MUERTE', '#1c1a16', '#efe3c6'],
    ['ZAFRA 1970 · ¡A CUMPLIR!', '#2f6f6a', '#efe3c6'], ['EN CADA CUADRA UN COMITÉ', '#c8102e', '#efe3c6']];
  let sloganI = 0;
  const groupAt = (x, z, fx, fz, key) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(fx, fz); g.userData[key] = true; extras.push(g); return g; };
  const meshIn = (g, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const metal = new THREE.MeshStandardMaterial({ color: '#3a3d3a', roughness: 0.6, metalness: 0.4 });
  const busStop = (x, z, fx, fz) => {
    const g = groupAt(x, z, fx, fz, 'stop');
    for (const px2 of [-1.5, 1.5]) for (const pz2 of [-0.6, 0.6]) meshIn(g, new THREE.CylinderGeometry(0.05, 0.05, 2.5, 6), metal, px2, 1.4, pz2);
    meshIn(g, new THREE.BoxGeometry(3.4, 0.1, 1.7), new THREE.MeshStandardMaterial({ color: '#c8102e' }), 0, 2.65, 0);
    meshIn(g, new THREE.BoxGeometry(3.2, 1.6, 0.05), new THREE.MeshStandardMaterial({ color: '#9fb3b0', transparent: true, opacity: 0.55 }), 0, 1.3, -0.62);
    meshIn(g, new THREE.BoxGeometry(2.6, 0.08, 0.45), new THREE.MeshStandardMaterial({ color: '#8b6a43' }), 0, 0.5, -0.35);
    const sign = meshIn(g, new THREE.PlaneGeometry(1.1, 0.4), new THREE.MeshStandardMaterial({ map: signTex('PARADA', '#1f4f9a'), side: THREE.DoubleSide }), 1.95, 2.3, 0.2);
    sign.rotation.y = Math.PI / 2;
    meshIn(g, new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), metal, 1.95, 1.3, 0.2);
    collide(x - 1.7, z - 1.7, x + 1.7, z + 1.7, 2.6, true);
  };
  const phoneBooth = (x, z, fx, fz) => {
    const g = groupAt(x, z, fx, fz, 'booth');
    meshIn(g, new THREE.BoxGeometry(0.9, 2.2, 0.9), new THREE.MeshStandardMaterial({ color: '#3f6f9a' }), 0, 1.1, 0);
    meshIn(g, new THREE.BoxGeometry(0.7, 1.3, 0.92), new THREE.MeshStandardMaterial({ color: '#203038', roughness: 0.2 }), 0, 1.25, 0.01);
    meshIn(g, new THREE.BoxGeometry(0.95, 0.25, 0.95), new THREE.MeshStandardMaterial({ color: '#efe3c6', emissive: '#efe3c6', emissiveIntensity: 0.2 }), 0, 2.3, 0);
    collide(x - 0.5, z - 0.5, x + 0.5, z + 0.5, 2.4, true);
  };
  const billboard = (x, z, fx, fz) => {
    const [text, bg, fg] = SLOGANS[sloganI++ % SLOGANS.length];
    const g = groupAt(x, z, fx, fz, 'billboard');
    for (const px2 of [-3, 3]) meshIn(g, new THREE.CylinderGeometry(0.14, 0.16, 6.2, 8), metal, px2, 3.1, -0.15);
    meshIn(g, new THREE.BoxGeometry(9.2, 3.8, 0.2), new THREE.MeshStandardMaterial({ color: '#3a3936' }), 0, 4.6, -0.12);
    meshIn(g, new THREE.PlaneGeometry(9, 3.6), new THREE.MeshStandardMaterial({ map: billboardTex(text, bg, fg) }), 0, 4.6, 0.0);
    collide(x - 3.3, z - 0.4, x + 3.3, z + 0.4, 2, true);
  };
  // Roads: a ribbon of asphalt (cobbles in the old town) along every street of the plan and a disc at every junction,
  // with markings, medians, lamps, trees and wires placed along each street whatever way it runs.
  const ribbons = { asphalt: [], cobble: [] }, mouth = (id, other) => {
    // how far along this street the junction reaches: the crossing street's half width, more when it crosses at a slant
    const n = N[id], o = N[other], ox = o.x - n.x, oz = o.z - n.z, ol = Math.hypot(ox, oz) || 1; let m = 0;
    for (const e of n.adj) {
      if (e.to === other) continue;
      const E = N[e.to], ex = E.x - n.x, ez = E.z - n.z, sin = Math.abs(ox * ez - oz * ex) / (ol * (Math.hypot(ex, ez) || 1));
      if (sin < 0.15) continue; // the street carrying straight on
      m = Math.max(m, e.w / 2 / Math.max(sin, 0.35) + 0.5);
    }
    return m;
  };
  for (const edgeRef of graph.edges) {
    const [a, b, len] = edgeRef;
    const A = N[a], B = N[b], st = graph.street(a, b) || {}, w = graph.width(a, b);
    const dx = (B.x - A.x) / len, dz = (B.z - A.z) / len, px = -dz, pz = dx, ang = Math.atan2(dx, dz);
    const s0 = Math.max(mouth(a, b), 2), s1 = len - Math.max(mouth(b, a), 2);
    const at = (s, o) => [A.x + dx * s + px * o, A.z + dz * s + pz * o];
    const strip = (list, s, o, across, along) => { const [x, z] = at(s, o); list.push([x, z, across, along, ang]); };
    (st.style === 'vieja' ? ribbons.cobble : ribbons.asphalt).push([A.x, A.z, B.x, B.z, w, len]);
    // wear: patches and manholes on every street
    for (let n = 0; n < 1 + ((r() * 2.5) | 0); n++) { const [x, z] = at(s0 + 2 + r() * Math.max(1, s1 - s0 - 4), (r() - 0.5) * (w - 2)); inst.patch.push([x, z, 1.2 + r() * 3, 0.8 + r() * 2.2, r() * 3, inVieja(x, z)]); }
    if (r() < 0.6) { const [x, z] = at(s0 + 3 + r() * Math.max(1, s1 - s0 - 6), (r() < 0.5 ? -1 : 1) * w * 0.22); inst.manhole.push([x, z]); }
    if (w >= 11) {
      for (let o = -w / 2 + 0.9; o <= w / 2 - 0.9; o += 1.1) {
        if (N[a].adj.length > 2) strip(inst.white, s0 + 1.8, o, 0.55, 2.6);
        if (N[b].adj.length > 2) strip(inst.white, s1 - 1.8, o, 0.55, 2.6);
      }
      if (st.median) {
        const m0 = s0 + 4, m1 = s1 - 4;
        if (m1 > m0) {
          const [mx, mz] = at((m0 + m1) / 2, 0), ml = m1 - m0;
          // A low, chamfered island you can drive straight over: no collision box at all, so cars, bikes and people cross it anywhere
          // (the palms, lamps and benches on it are still solid). Its ends are tapered as well, so it never stops in a square-cut block at a crossing.
          const slab = new THREE.BoxGeometry(4, MEDIAN_H, ml, 1, 1, 6), ip = slab.attributes.position;
          for (let i = 0; i < ip.count; i++) {
            const top = ip.getY(i) > 0, end = Math.abs(ip.getZ(i)) > ml / 2 - 0.01;
            if (top) ip.setX(i, ip.getX(i) * 0.7);
            if (end) { ip.setX(i, ip.getX(i) * 0.82); if (top) ip.setY(i, ip.getY(i) - MEDIAN_H * 0.55); }
          }
          slab.computeVertexNormals();
          plain.push(colorize(slab.rotateY(ang).translate(mx, MEDIAN_H / 2, mz), '#ddd0b0'));
          for (let s = m0 + 3; s < m1 - 2; s += 9) { const [x, z] = at(s, 0); inst.palm.push([x, z]); }
          for (let s = m0 + 7.5; s < m1 - 2; s += 18) { const [x, z] = at(s, 0.9); lampAt(x, z, px, pz); }
          for (let s = m0 + 12; s < m1 - 2; s += 18) { const [x, z] = at(s, -1.2); benchAt(x, z, px, pz, MEDIAN_H); }
        }
      } else if (w >= 16) for (const o of [-0.18, 0.18]) strip(inst.yellow, (s0 + s1) / 2, o, 0.12, Math.max(0, s1 - s0 - 8));
      else for (let s = s0 + 5; s < s1 - 5; s += 7) strip(inst.white, s + 1.5, 0, 0.15, 3);
      for (const side of [-1, 1]) {
        if (st.median || (st.malecon && (side < 0) === (dx > 0))) continue; // the sea side of the Malecón has no lamps
        const o = side * (w / 2 + 0.6);
        for (let s = s0 + 9; s < s1 - 7; s += 24) { const [x, z] = at(s, o); lampAt(x, z, -px * side, -pz * side); }
        if (st.style === 'vedado') for (let s = s0 + 12; s < s1 - 4; s += 12) { if ((s - s0 - 6) % 24 < 3) continue; const [x, z] = at(s, side * (w / 2 + 1.1)); (r() < 0.25 ? inst.flam : inst.tree).push([x, z, 0.85 + r() * 0.4]); }
      }
    } else if (w >= 8) {
      for (let s = s0 + 4; s < s1 - 4; s += 7) strip(inst.white, s + 1.5, 0, 0.12, 2);
    }
    // wooden utility poles and sagging overhead wires along the narrow streets
    const mxE = (A.x + B.x) / 2, mzE = (A.z + B.z) / 2;
    if (w < 11 && st.style !== 'vedado' && st.style !== 'puerto' && !(mxE > 176 && mzE > 60)) {
      const side = (a + b) % 2 ? 1 : -1, o = side * (w / 2 + 0.45);
      let prev = null;
      for (let s = s0 + 7; s <= s1 - 6; s += 20) {
        const [x, z] = at(s, o);
        inst.pole.push([x, z, Math.atan2(-pz, px)]); collide(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 7, true);
        if (prev) for (const k of [-0.55, 0.55]) wire([prev[0] + px * k, prev[1] + pz * k], [x + px * k, z + pz * k], 7.05, 7.05, 0.55);
        if (r() < 0.3) { const [x2, z2] = at(s, -side * (w / 2 + 2.6)); wire([x, z], [x2, z2], 6.9, 5.6, 0.25); }
        prev = [x, z];
      }
    }
    // street furniture on the wide streets
    if (w >= 11 && !st.median && !st.malecon && s1 - s0 > 20) {
      const ei = graph.edges.indexOf(edgeRef);
      const place = (side, fn) => { const s = (s0 + s1) / 2 + (side > 0 ? 3 : -3), [x, z] = at(s, side * (w / 2 + 1.5)); fn(x, z, -px * side, -pz * side); };
      if (ei % 9 === 0 && extras.filter((e) => e.userData.stop).length < 12) place(1, busStop);
      if (ei % 11 === 4 && extras.filter((e) => e.userData.booth).length < 14) place(-1, phoneBooth);
      if (ei % 13 === 7 && mxE < 70 && extras.filter((e) => e.userData.billboard).length < 10) place(1, billboard);
    }
  }
  // traffic lights where two wide streets cross: on two opposite corners, clear of both streets
  for (const n of N) {
    const wide = n.adj.filter((e) => e.w >= 11);
    if (wide.length < 2 || n.adj.length < 3) continue;
    const dir = (e) => { const E = N[e.to], l = Math.hypot(E.x - n.x, E.z - n.z); return [(E.x - n.x) / l, (E.z - n.z) / l]; };
    let best = null, bs = 0.4; // the two wide streets that cross most squarely
    for (let i = 0; i < wide.length; i++) for (let j = i + 1; j < wide.length; j++) {
      const d1 = dir(wide[i]), d2 = dir(wide[j]), sin = Math.abs(d1[0] * d2[1] - d1[1] * d2[0]);
      if (sin > bs) { bs = sin; best = [wide[i], wide[j], d1, d2]; }
    }
    if (!best) continue;
    const [e1, e2, d1, d2] = best;
    for (const s of [1, -1]) {
      const x = n.x + s * (d1[0] * (e2.w / 2 + 0.8) / bs + d2[0] * (e1.w / 2 + 0.8) / bs), z = n.z + s * (d1[1] * (e2.w / 2 + 0.8) / bs + d2[1] * (e1.w / 2 + 0.8) / bs);
      inst.tlight.push([x, z, Math.atan2(n.x - x, n.z - z)]); collide(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 4, true);
    }
  }  {
    // the ribbons themselves
    const asphalt = asphaltTex(), cobble = cobbleTex();
    // relief and shine (surfaces.js): rough: [the highest points, the lowest]. Asphalt: grit and sunken cracks; cobbles: rounded stones with polished tops, rough joints
    const RELIEF = new Map([[asphalt, { normal: 3, soften: 1, rough: [0.93, 0.78] }], [cobble, { normal: 7, soften: 2, rough: [0.55, 1] }]]);
    const make = (list, map, discs) => {
      const pos = [], uv = [], idx = [];
      list.forEach(([x0, z0, x1, z1, w, len], i) => {
        const dx = (x1 - x0) / len, dz = (z1 - z0) / len, nx = (-dz * w) / 2, nz = (dx * w) / 2, e = 0.4;
        const ax = x0 - dx * e, az = z0 - dz * e, bx = x1 + dx * e, bz = z1 + dz * e, v = (len + 2 * e) / 8, u = w / 8;
        pos.push(ax - nx, 0.018, az - nz, ax + nx, 0.018, az + nz, bx + nx, 0.018, bz + nz, bx - nx, 0.018, bz - nz);
        uv.push(0, 0, u, 0, u, v, 0, v); idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const { normalMap, roughnessMap } = surfaceMaps(map, RELIEF.get(map));
      const m = new THREE.Mesh(mergeGeometries([g, ...discs]), wettable(new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 1));
      m.receiveShadow = true; scene.add(m);
    };
    const discs = { asphalt: [], cobble: [] };
    for (const n of N) {
      if (n.adj.length < 2 || n.rural) continue;
      const old = n.adj.every((e) => (graph.street(n.id, e.to) || {}).style === 'vieja'), R = Math.max(...n.adj.map((e) => e.w)) / 2 + 0.3;
      const d = new THREE.CircleGeometry(R, 20); d.rotateX(-Math.PI / 2); d.translate(n.x, 0.0185, n.z);
      const uvs = d.attributes.uv, p = d.attributes.position; for (let i = 0; i < uvs.count; i++) uvs.setXY(i, (p.getX(i) - n.x) / 8, (p.getZ(i) - n.z) / 8);
      (old ? discs.cobble : discs.asphalt).push(d);
    }
    if (ribbons.asphalt.length) make(ribbons.asphalt, asphalt, discs.asphalt);
    if (ribbons.cobble.length) make(ribbons.cobble, cobble, discs.cobble);
  }

  // -------------------------------------------------- the shore: sea wall along the coast, piers, the ferry, ships
  /** A box laid from (ax, az) to (bx, bz), `inset` metres towards the land (the right-hand side of the walk). */
  const laid = (ax, az, bx, bz, width, y0, y1, color, hit = true, inset = 0) => {
    const len = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / len, dz = (bz - az) / len, a = Math.atan2(dx, dz);
    const cx = (ax + bx) / 2 - dz * inset, cz = (az + bz) / 2 + dx * inset;
    plain.push(colorize(new THREE.BoxGeometry(width, y1 - y0, len).rotateY(a).translate(cx, (y0 + y1) / 2, cz), color));
    if (hit) grid.add({ cx, cz, hx: width / 2, hz: len / 2, a, h: y1 });
  };
  const PIERS = [[103, 10], [152, 10], [187, 34]]; // z of each pier and how wide it is
  const atPier = (x, z) => x > 130 && PIERS.some(([pz, pw]) => Math.abs(z - pz) < pw / 2 + 1);
  for (let i = 0; i < COAST.length - 1; i++) {
    const [ax, az] = COAST[i], [bx, bz] = COAST[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 8));
    for (let k = 0; k < n; k++) { // short pieces, so the wall can have gaps where the piers start
      const x0 = ax + ((bx - ax) * k) / n, z0 = az + ((bz - az) * k) / n, x1 = ax + ((bx - ax) * (k + 1)) / n, z1 = az + ((bz - az) * (k + 1)) / n;
      if (atPier((x0 + x1) / 2, (z0 + z1) / 2)) continue;
      laid(x0, z0, x1 + (x1 - x0) * 0.02, z1 + (z1 - z0) * 0.02, 1.6, -1.5, 1.0, '#ddd3bb', true, 0.8);
    }
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    for (let s = 0; s < len; s += 3) inst.rock.push([ax + dx * s + dz * (2.1 + r() * 2.4), az + dz * s - dx * (2.1 + r() * 2.4), 0.7 + r() * 1.1]);
  }
  // the avenue's billboards face the street
  for (const i of [1, 3, 5, 8]) { const [ax, az] = COAST[i], [bx, bz] = COAST[i + 1], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l; billboard(ax - dz * 3.4, az + dx * 3.4, -dz, dx); }
  // piers into the harbour: the ferry's, and two with freighters moored between them
  for (const [pz, pw] of PIERS) {
    const x0 = P(582, 0)[0], x1 = pz === 187 ? x0 + 62 : x0 + 52;
    paved.push(box(x0, pz - pw / 2, x1, pz + pw / 2, -1.5, 0.02, '#9c8a6c', { uv: 'tile' }));
    solid(x0, pz - pw / 2 - 0.8, x1, pz - pw / 2, 0, 0.6, '#6d604c'); solid(x0, pz + pw / 2, x1, pz + pw / 2 + 0.8, 0, 0.6, '#6d604c'); solid(x1, pz - pw / 2 - 0.8, x1 + 0.8, pz + pw / 2 + 0.8, 0, 0.6, '#6d604c');
  }
  { // the ferry terminal on the north half of the biggest pier; the south half is the way to the boat
    const x0 = P(582, 0)[0], z = 187;
    solid(x0 + 6, z - 16, x0 + 40, z - 4, -1, 3.5, '#e8e2d4'); solid(x0 + 10, z - 15, x0 + 36, z - 5, 3.5, 7.5, '#f2efe6'); solid(x0 + 14, z - 14.5, x0 + 32, z - 5.5, 7.5, 8.2, '#c8102e', false);
    plain.push(colorize(new THREE.CylinderGeometry(1.4, 1.6, 5, 12).translate(x0 + 23, 10, z - 10), '#c8102e'));
    labels.push({ text: 'FERRY', x: x0 + 40, z: z + 8, kind: 'poi' });
  }  for (const [z0, z1, hull] of [[112, 146, '#3b2a2a']]) { // a freighter between the two piers
    const x0 = P(582, 0)[0] + 12, x1 = x0 + 13;
    solid(x0, z0, x1, z1, -1.5, 3, hull, false);
    solid(x0 - 0.02, z0 - 0.02, x1 + 0.02, z1 + 0.02, -0.7, -0.1, '#8f2a22', false);
    solid(x0 + 1.2, z0 + 1.5, x1 - 1.2, z0 + 11, 3, 9.5, '#eeeae0', false);
    solid(x0 + 2.2, z0 + 3, x1 - 2.2, z0 + 9, 9.5, 11.6, '#eeeae0', false);
    plain.push(colorize(new THREE.CylinderGeometry(1.2, 1.3, 4.5, 12).translate((x0 + x1) / 2, 13.6, z0 + 6), '#c8a21c'));
    plain.push(colorize(new THREE.CylinderGeometry(1.25, 1.25, 0.9, 12).translate((x0 + x1) / 2, 16.2, z0 + 6), '#1c1c1a'));
    for (const zm of [z0 + 20, z0 + 30]) solid((x0 + x1) / 2 - 0.25, zm - 0.25, (x0 + x1) / 2 + 0.25, zm + 0.25, 3, 15, '#c9c3b4', false);
  }
  // the edges of the map: nobody drives off into the next sheet
  if (!opts.island) { // on the island the roads simply carry on
    grid.add({ x0: WORLD.x0 - 40, z0: -400, x1: WORLD.x0, z1: 340, h: 30, small: true });
    grid.add({ x0: WORLD.x0, z0: WORLD.z1, x1: 480, z1: WORLD.z1 + 40, h: 30, small: true });
  }

  // -------------------------------------------------- merged meshes
  const add = (geos, material, cast = true) => {
    if (!geos.length) return;
    const cells = new Map(); // one mesh per ~700 m cell: the towns far across the island are skipped by the camera
    for (const g of geos) {
      g.computeBoundingBox(); const b = g.boundingBox, key = `${Math.floor((b.min.x + b.max.x) / 1400)},${Math.floor((b.min.z + b.max.z) / 1400)}`;
      (cells.get(key) || cells.set(key, []).get(key)).push(g.index ? g.toNonIndexed() : g);
    }
    let last = null;
    for (const list of cells.values()) {
      const m = new THREE.Mesh(mergeGeometries(list), material);
      m.castShadow = cast; m.receiveShadow = true; scene.add(m); last = m;
    }
    return last;
  };
  for (const [k, list] of Object.entries(walls)) add(list, tinted(TEX[k], k.startsWith('shop') || k.startsWith('lobby')));
  add(plain, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  const paving = pavingTex(), slabs = surfaceMaps(paving, { normal: 3, soften: 1, rough: [0.8, 1] }); // pavement slabs: sunken joints
  add(paved, wettable(new THREE.MeshStandardMaterial({ map: paving, normalMap: slabs.normalMap, roughnessMap: slabs.roughnessMap, vertexColors: true, roughness: 1 }), 0.35), false);
  add(grass, new THREE.MeshStandardMaterial({ map: grassTex(), vertexColors: true, roughness: 1 }), false);

  // -------------------------------------------------- instanced details
  const instanced = (geo, material, mats, shadow = true) => {
    if (!mats.length) return null;
    const m = new THREE.InstancedMesh(geo, material, mats.length);
    mats.forEach((mx, i) => m.setMatrixAt(i, mx)); m.castShadow = shadow; m.receiveShadow = !shadow; scene.add(m); return m;
  };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  // (road paint and patches get wet with the street they lie on, without puddles of their own)
  const decal = (c, f = -2, o = {}) => wettable(std(c, { polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f, roughness: 0.95, ...o }), 0);
  instanced(flat, decal('#4e4b45', -1), inst.gutter.map(([x, z, sx, sz, ry]) => M4(x, 0.012, z, sx, 1, sz, ry)), false);
  const patches = instanced(flat, decal('#ffffff', -1.5), inst.patch.map(([x, z, sx, sz, ry]) => M4(x, 0.014, z, sx, 1, sz, ry)), false);
  if (patches) { const c = new THREE.Color(); inst.patch.forEach((p, i) => patches.setColorAt(i, c.set(p[5] ? '#6a655c' : '#57544e'))); }
  instanced(new THREE.CircleGeometry(0.45, 14).rotateX(-Math.PI / 2), decal('#34322e', -3, { metalness: 0.6, roughness: 0.5 }), inst.manhole.map(([x, z]) => M4(x, 0.016, z)), false);
  instanced(flat, decal('#ebe5d2'), inst.white.map(([x, z, sx, sz, ry]) => M4(x, 0.025, z, sx, 1, sz, ry)), false);
  instanced(flat, decal('#d9b54a'), inst.yellow.map(([x, z, sx, sz, ry]) => M4(x, 0.025, z, sx, 1, sz, ry)), false);
  // contact shadows: pavement strips along walls, blobs under trees
  const blobMat = (map, opacity) => new THREE.MeshBasicMaterial({ color: '#000000', alphaMap: map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  instanced(flat, blobMat(gradTex(false), 0.42), inst.ao.map(([x, z, sx, sz, ry]) => M4(x, 0.158, z, sx, 1, sz, ry)), false);
  const blobs = [...inst.tree, ...inst.palm, ...inst.flam, ...inst.royal].map(([x, z, s = 1]) => { const k = 2.6 * s; return M4(x, sidewalks.pointIn(x, z) ? 0.21 : 0.02, z, k, 1, k); });
  instanced(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), blobMat(gradTex(true), 0.4), blobs, false);
  // trees and palms
  const treeM = inst.tree.map(([x, z, s = 1]) => { trees.push([x, z]); collide(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 4, true); return M4(x, 0, z, s, s, s, r() * 6); });
  // (foliage.js: leaf cards and fronds, alpha-tested, moved by the wind; a dark core inside each canopy so it never looks hollow)
  instanced(new THREE.CylinderGeometry(0.16, 0.26, 3, 6).translate(0, 1.5, 0), std('#6b4f36'), treeM);
  instanced(new THREE.IcosahedronGeometry(1.1, 0).scale(1.1, 0.85, 1.1).translate(0.3, 4.5, 0.1), std('#3d5a2c'), treeM);
  instanced(canopy({ center: [0.3, 4.6, 0.1], rx: 2.5, ry: 1.9, cards: 26, size: 2.4, seed: 5 }), foliageMaterial(foliageTexture('leaves')), treeM);
  const palmM = inst.palm.map(([x, z]) => { trees.push([x, z]); collide(x - 0.25, z - 0.25, x + 0.25, z + 0.25, 4, true); const s = 0.9 + r() * 0.35; return M4(x, 0, z, s, s, s, r() * 6); });
  instanced(new THREE.CylinderGeometry(0.16, 0.24, 8, 6).translate(0, 4, 0), std('#8a7458'), palmM);
  instanced(crown({ y: 7.9, fronds: 12, young: 3, length: [2.8, 3.5], width: 1.4, seed: 3 }), foliageMaterial(foliageTexture('frond')), palmM);
  instanced(crown({ y: 7.6, fronds: 4, young: 0, length: [2.2, 2.6], width: 1.1, rise: [-20, -5], droop: [40, 60], seed: 9 }), foliageMaterial(foliageTexture('tired')), palmM); // old fronds hanging down
  // flamboyán: wide, flat, flame-red canopy
  const flamM = inst.flam.map(([x, z, s = 1]) => { trees.push([x, z]); collide(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 4, true); return M4(x, 0, z, s, s, s, r() * 6); });
  instanced(new THREE.CylinderGeometry(0.18, 0.3, 3.4, 6).translate(0, 1.7, 0), std('#5e4632'), flamM);
  instanced(new THREE.SphereGeometry(1, 8, 5).scale(1.9, 0.38, 1.9).translate(0.2, 4.45, -0.1), std('#3f4a24'), flamM);
  instanced(canopy({ center: [0.2, 4.5, -0.1], rx: 3.2, ry: 0.8, cards: 30, size: 2.6, lift: 0.7, seed: 7 }), foliageMaterial(foliageTexture('flame')), flamM);
  // royal palms: tall pale trunks, green crownshaft, a big crown of long fronds
  const royalM = inst.royal.map(([x, z, s = 1]) => { trees.push([x, z]); collide(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 6, true); return M4(x, 0, z, s, s, s, r() * 6); });
  instanced(new THREE.CylinderGeometry(0.2, 0.32, 13, 8).translate(0, 6.5, 0), std('#cfc8b8'), royalM);
  instanced(new THREE.CylinderGeometry(0.24, 0.22, 1.6, 8).translate(0, 13.8, 0), std('#6f8f45'), royalM);
  instanced(crown({ y: 14.5, fronds: 14, young: 3, length: [3.6, 4.4], width: 1.7, rise: [18, 58], droop: [70, 110], seed: 4 }), foliageMaterial(foliageTexture('frond')), royalM);
  // utility poles and overhead wires
  const poleM = inst.pole.map(([x, z, ry]) => M4(x, 0, z, 1, 1, 1, ry));
  instanced(new THREE.CylinderGeometry(0.11, 0.15, 7.6, 7).translate(0, 3.8, 0), std('#5b4632'), poleM);
  instanced(new THREE.BoxGeometry(1.5, 0.1, 0.1).translate(0, 7.1, 0), std('#4a3a2a'), poleM);
  if (wires.length) {
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#1d1d1b' })));
  }
  // benches
  const benchM = inst.bench.map(([x, z, ry, y]) => M4(x, y, z, 1, 1, 1, ry));
  instanced(new THREE.BoxGeometry(1.7, 0.08, 0.45).translate(0, 0.45, 0), std('#8b6a43'), benchM);
  instanced(new THREE.BoxGeometry(1.7, 0.42, 0.06).translate(0, 0.78, 0.22), std('#8b6a43'), benchM);
  instanced(new THREE.BoxGeometry(1.5, 0.45, 0.4).translate(0, 0.22, 0).scale(1, 1, 0.2), std('#2d2f2c', { metalness: 0.5 }), benchM);
  // laundry
  const cloth = instanced(new THREE.PlaneGeometry(0.5, 0.7), std('#ffffff', { side: THREE.DoubleSide }), inst.cloth.map(([x, y, z, ry]) => M4(x, y, z, 1, 1, 1, ry)), false);
  if (cloth) { const c = new THREE.Color(), CL = ['#f2efe6', '#c8102e', '#3f6f9a', '#e8c35a', '#8fd0b8', '#e88aa0', '#ffffff']; inst.cloth.forEach((_, i) => cloth.setColorAt(i, c.set(CL[i % CL.length]))); }
  // rocks along the sea wall
  const rockM = inst.rock.map(([x, z, s]) => new THREE.Matrix4().compose(new V3(x, -0.85, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), new V3(s * 1.3, s * 0.8, s)));
  instanced(new THREE.DodecahedronGeometry(1, 0), std('#6a6358', { flatShading: true }), rockM);
  for (const e of extras) scene.add(e);
  // lamps
  const lampM = inst.lamp.map(([x, z, ry, y = 0]) => M4(x, y, z, 1, 1, 1, ry));
  instanced(new THREE.CylinderGeometry(0.07, 0.11, 5, 6).translate(0, 2.5, 0), std('#2d2f2c', { metalness: 0.5 }), lampM);
  instanced(new THREE.BoxGeometry(0.08, 0.08, 0.9).translate(0, 4.95, 0.4), std('#2d2f2c', { metalness: 0.5 }), lampM);
  instanced(new THREE.ConeGeometry(0.34, 0.22, 8).translate(0, 5.02, 0.85), std('#2d2f2c', { metalness: 0.5 }), lampM);
  const lampHead = instanced(new THREE.BoxGeometry(0.34, 0.4, 0.34).translate(0, 4.75, 0.85), std('#fff1c4', { emissive: '#ffd27a', emissiveIntensity: 0.35 }), lampM, false);
  // after dark every street lamp lights up: a halo round the bulb and a warm pool of light on the street under it (lampGlow, driven by the clock)
  let lampGlow = () => {};
  if (inst.lamp.length) {
    const gc = document.createElement('canvas'); gc.width = gc.height = 128;
    const gx = gc.getContext('2d'), grad = gx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [s, a] of [[0, 1], [0.22, 0.6], [0.55, 0.16], [1, 0]]) grad.addColorStop(s, `rgba(255,255,255,${a})`);
    gx.fillStyle = grad; gx.fillRect(0, 0, 128, 128);
    const glowMap = new THREE.CanvasTexture(gc); glowMap.colorSpace = THREE.SRGBColorSpace;
    const bulbs = inst.lamp.map(([x, z, ry, y = 0]) => [x + Math.sin(ry) * 0.85, y, z + Math.cos(ry) * 0.85]);
    const poolMat = new THREE.MeshBasicMaterial({ map: glowMap, color: '#ffc470', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMat, bulbs.length);
    bulbs.forEach(([x, y, z], i) => pools.setMatrixAt(i, M4(x, y + 0.3, z, 17, 1, 17)));
    pools.frustumCulled = false; pools.renderOrder = 3; pools.visible = false; scene.add(pools);
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs.flatMap(([x, y, z]) => [x, y + 4.7, z]), 3));
    const haloMat = new THREE.PointsMaterial({ map: glowMap, color: '#ffd08a', size: 3.4, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const halos = new THREE.Points(hg, haloMat); halos.frustumCulled = false; halos.renderOrder = 3; halos.visible = false; scene.add(halos);
    lampGlow = (v) => { poolMat.opacity = 0.62 * v; haloMat.opacity = 0.95 * v; pools.visible = halos.visible = v > 0.02; };
  }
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
  // the pharmacy and the café keep their neon (sparse: by 1970 most of the old signs were painted boards, and much of the neon was dark)
  const WORDS = [['BODEGA', '#c8102e'], ['FARMACIA', '#1d3533', '#5dffb4'], ['CAFÉ', '#2a1d14', '#ff5c8a'], ['BARBERÍA', '#1f4f9a'], ['PANADERÍA', '#b5701c'], ['LIBRERÍA', '#596037'], ['C.D.R.', '#c8102e']];
  const signMats = WORDS.map(([w, c, neon]) => (neon ? neonSign(w, c, neon) : new THREE.MeshStandardMaterial({ map: signTex(w, c), side: THREE.DoubleSide })));
  const signGeo = new THREE.PlaneGeometry(1.7, 0.55);
  signs.forEach((s, i) => { const m = new THREE.Mesh(signGeo, signMats[i % signMats.length]); m.position.set(s.x, s.y, s.z); m.rotation.y = Math.PI / 2 + (s.a || 0); scene.add(m); });

  // -------------------------------------------------- ground, cobbles, water, sky
  const land = grassTex(); land.repeat.set(1, 1); // the ground between the streets: grass and dust
  const gGeo = new THREE.ShapeGeometry(new THREE.Shape(LAND.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2);
  const gu = gGeo.attributes.uv, gq = gGeo.attributes.position; for (let i = 0; i < gu.count; i++) gu.setXY(i, gq.getX(i) / 8, gq.getZ(i) / 8);
  const ground = new THREE.Mesh(gGeo, new THREE.MeshStandardMaterial({ map: land, color: '#a39d7c', roughness: 1 }));
  ground.receiveShadow = true; scene.add(ground);

  const wt = waterTex(); wt.repeat.set(60, 30);
  const waterMat = new THREE.MeshStandardMaterial({ color: '#2f8a92', map: wt, roughness: 0.25, metalness: 0.15 });
  if (!opts.island) { const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), waterMat); sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.6, 0); scene.add(sea); } // the island has its own sea
  const foamMat = { opacity: 0 };

  const skyGeo = new THREE.SphereGeometry(1000, 32, 16), sc = [], top = new THREE.Color('#5e93b8'), hor = new THREE.Color('#f2d1a0'), low = new THREE.Color('#e6c79a');
  const sp = skyGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) { const y = sp.getY(i) / 1000, c = y > 0 ? hor.clone().lerp(top, Math.pow(y, 0.6)) : low; sc.push(c.r, c.g, c.b); }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1; scene.add(sky);
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(38, 32), new THREE.MeshBasicMaterial({ color: '#fff3d0', fog: false }));
  scene.add(sunDisc);
  const sunDir = new V3(-0.55, 0.35, 0.45).normalize(); // the day/night clock moves this every frame

  for (const d of layout.districts || DISTRICTS) { const c = d.poly.reduce((s, p) => [s[0] + p[0] / d.poly.length, s[1] + p[1] / d.poly.length], [0, 0]); labels.push({ text: d.name, x: c[0], z: c[1], kind: 'district' }); }

  const spray = [];
  let t = 0;
  function update(dt, cam) {
    t += dt;
    for (const s of spray) {
      s.t += dt;
      if (s.t > s.life) {
        s.m.visible = false;
        if (nearSea && Math.random() < dt * 1.2) {
          s.t = 0; s.life = 1.1 + Math.random() * 0.7; s.m.visible = true;
          s.m.position.set(Math.max(-300, Math.min(290, cam.position.x + (Math.random() - 0.5) * 160)), 0.6, SEAWALL_Z - 1.9);
        }
        continue;
      }
      const k = s.t / s.life;
      s.m.position.y = 0.6 + k * 3.2; s.m.scale.setScalar(1 + k * 3.5);
      s.m.material.opacity = 0.55 * (1 - k) * Math.min(1, k * 6);
      s.m.lookAt(cam.position);
    }
    wt.offset.x += dt * 0.004; wt.offset.y += dt * 0.002;
    foamMat.opacity = 0.25 + Math.sin(t * 1.3) * 0.15;
    sky.position.copy(cam.position);
    sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900); sunDisc.lookAt(cam.position);
  }
  const roads = graph.edges.map(([a, b]) => { const A = graph.nodes[a], B = graph.nodes[b], st = graph.street(a, b) || {}; return { ax: A.x, az: A.z, bx: B.x, bz: B.z, w: graph.width(a, b), style: st.style }; });
  // what the day/night clock needs: the sky dome, the sun, the street lamps (their positions and glowing bulbs)
  const lamps = inst.lamp.map(([x, z, ry]) => [x + Math.sin(ry) * 0.85, z + Math.cos(ry) * 0.85]); // the bulb hangs out over the street
  return { blocks, buildings, sidewalks, labels, trees, update, roads, sky, sunDisc, sunDir, lamps, lampMat: lampHead ? lampHead.material : null, lampGlow };
}
